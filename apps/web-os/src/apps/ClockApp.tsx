import { useEffect, useRef, useState } from "react";

import { t } from "../lib/i18n";
import { shellThemeOf, useOsSettings } from "../lib/settings";
import { useChromebookMode } from "../lib/chromebookMode";
import {
  GoogleClockDress,
  GnomeClockDress,
  IosClockDress,
  IpadClockDress,
  MacClockDress,
  WinClockDress,
  type ClockModel,
} from "./ClockDress";
import "./i18n/ClockApp";

interface Alarm { id: number; time: string; on: boolean; label: string }

function fmt(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = String(Math.floor(total / 60)).padStart(2, "0");
  const s = String(total % 60).padStart(2, "0");
  const cs = String(Math.floor((ms % 1000) / 10)).padStart(2, "0");
  return `${m}:${s}.${cs}`;
}

function beepLoop(times = 5) {
  try {
    const ctx = new AudioContext();
    for (let i = 0; i < times; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      osc.type = "sine";
      const at = ctx.currentTime + i * 0.7;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.18, at + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.55);
    }
    setTimeout(() => void ctx.close(), times * 700 + 800);
  } catch { /* audio unavailable */ }
}

function warekiOf(d: Date): string {
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
  const eras: { name: string; y: number; m: number; d: number }[] = [
    { name: "令和", y: 2019, m: 5, d: 1 }, { name: "平成", y: 1989, m: 1, d: 8 },
    { name: "昭和", y: 1926, m: 12, d: 25 }, { name: "大正", y: 1912, m: 7, d: 30 }, { name: "明治", y: 1868, m: 1, d: 25 },
  ];
  for (const e of eras) {
    if (y > e.y || (y === e.y && (m > e.m || (m === e.m && day >= e.d)))) {
      const n = y - e.y + 1;
      return t("{era}{year}年", { "era": t(e.name), "year": n === 1 ? t("元") : String(n) });
    }
  }
  return "";
}

function loadAlarms(): Alarm[] {
  try {
    const raw = localStorage.getItem("webos.clock.alarms.v2");
    if (raw) return JSON.parse(raw) as Alarm[];
    const old = JSON.parse(localStorage.getItem("webos.clock.alarm.v1") || "{}") as { time?: string; on?: boolean };
    if (old.time) return [{ id: 1, time: old.time, on: !!old.on, label: "" }];
  } catch { /* ignore */ }
  return [{ id: 1, time: "07:00", on: false, label: "" }];
}

export default function ClockApp() {
  const [now, setNow] = useState(() => new Date());
  const [analog, setAnalog] = useState(false);
  const [showSec, setShowSec] = useState(true);

  // stopwatch
  const [swElapsed, setSwElapsed] = useState(0);
  const [swRunning, setSwRunning] = useState(false);
  const [laps, setLaps] = useState<number[]>([]);
  const swStart = useRef(0);

  // timer (endAt-based)
  const [tH, setTH] = useState(0);
  const [tM, setTM] = useState(5);
  const [tS, setTS] = useState(0);
  const [timerLeftMs, setTimerLeftMs] = useState<number | null>(null);
  const [timerTotalMs, setTimerTotalMs] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerDone, setTimerDone] = useState(false);
  const timerEndAt = useRef(0);
  const timerFired = useRef(false);

  // alarms
  const [alarms, setAlarms] = useState<Alarm[]>(loadAlarms);
  const [newAlarmTime, setNewAlarmTime] = useState("07:00");
  const [newAlarmLabel, setNewAlarmLabel] = useState("");
  const [firedId, setFiredId] = useState<number | null>(null);
  const firedDateRef = useRef("");
  useEffect(() => {
    try { localStorage.setItem("webos.clock.alarms.v2", JSON.stringify(alarms)); } catch { /* ignore */ }
  }, [alarms]);

  useEffect(() => {
    const t = setInterval(() => {
      const d = new Date();
      setNow(d);
      if (swRunning) setSwElapsed(Date.now() - swStart.current);
      if (timerRunning) {
        const left = timerEndAt.current - Date.now();
        if (left <= 0) {
          setTimerLeftMs(0);
          setTimerRunning(false);
          if (!timerFired.current) {
            timerFired.current = true;
            setTimerDone(true);
            beepLoop(5);
          }
        } else {
          setTimerLeftMs(left);
        }
      }
      const cur = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      const todayKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      for (const a of alarms) {
        if (a.on && a.time === cur && d.getSeconds() < 2 && firedDateRef.current !== `${todayKey}-${a.id}`) {
          firedDateRef.current = `${todayKey}-${a.id}`;
          setFiredId(a.id);
          beepLoop(6);
        }
      }
    }, 200);
    return () => clearInterval(t);
  }, [swRunning, timerRunning, alarms]);

  const startTimer = () => {
    const total = ((tH * 60 + tM) * 60 + tS) * 1000;
    if (total <= 0) return;
    timerFired.current = false;
    setTimerDone(false);
    setTimerTotalMs(total);
    setTimerLeftMs(total);
    timerEndAt.current = Date.now() + total;
    setTimerRunning(true);
  };
  const toggleTimer = () => {
    if (timerRunning) {
      setTimerLeftMs(Math.max(0, timerEndAt.current - Date.now()));
      setTimerRunning(false);
    } else if (timerLeftMs !== null && timerLeftMs > 0) {
      timerEndAt.current = Date.now() + timerLeftMs;
      setTimerRunning(true);
    }
  };
  const cancelTimer = () => {
    setTimerRunning(false);
    setTimerLeftMs(null);
    setTimerDone(false);
  };

  const lapDeltas = laps.map((lap, i) => (i + 1 < laps.length ? lap - laps[i + 1] : lap));
  const fastest = lapDeltas.length ? Math.min(...lapDeltas) : null;
  const slowest = lapDeltas.length ? Math.max(...lapDeltas) : null;
  const avgLap = lapDeltas.length ? lapDeltas.reduce((s, v) => s + v, 0) / lapDeltas.length : null;

  /* ---------- per-OS clock dresses (2026-12-09) ----------
   * All state and behaviour stays here; apps/ClockDress.tsx only
   * presents it in each shell theme's real Clock app layout. */
  const osSettings = useOsSettings();
  const theme = shellThemeOf(osSettings);
  const cbMode = useChromebookMode();

  const model: ClockModel = {
    now,
    wareki: warekiOf(now),
    analog,
    onToggleAnalog: () => setAnalog((v) => !v),
    showSec,
    onSetShowSec: setShowSec,
    // Display alarms in time order regardless of the order they were
    // added. Safe to sort only here: every Dress operation on alarms
    // (toggle / edit / delete) is id-based via onSetAlarms, which still
    // receives the raw stored array.
    alarms: [...alarms].sort((a, b) => a.time.localeCompare(b.time) || a.id - b.id),
    onSetAlarms: (fn) => setAlarms(fn),
    newAlarmTime,
    onSetNewAlarmTime: setNewAlarmTime,
    newAlarmLabel,
    onSetNewAlarmLabel: setNewAlarmLabel,
    onAddAlarm: () => setAlarms((p) => [...p, { id: Date.now(), time: newAlarmTime, on: true, label: newAlarmLabel }]),
    firedId,
    onStopFired: () => setFiredId(null),
    swElapsed,
    swRunning,
    onToggleSw: () => {
      if (swRunning) {
        setSwRunning(false);
      } else {
        swStart.current = Date.now() - swElapsed;
        setSwRunning(true);
      }
    },
    onLap: () => setLaps((ls) => [swElapsed, ...ls].slice(0, 50)),
    onResetSw: () => {
      setSwRunning(false);
      setSwElapsed(0);
      setLaps([]);
    },
    onCopyLaps: () => {
      try {
        void navigator.clipboard.writeText(
          // Chronological, with each lap's split delta in parentheses
          // after the cumulative time (lapDeltas[i] belongs to laps[i]).
          laps.map((lap, i) => `${t("ラップ")}${laps.length - i}: ${fmt(lap)} (+${fmt(lapDeltas[i])})`).reverse().join("\n"),
        );
      } catch { /* ignore */ }
    },
    laps,
    lapDeltas,
    fastest,
    slowest,
    avgLap,
    tH,
    tM,
    tS,
    onSetTH: setTH,
    onSetTM: setTM,
    onSetTS: setTS,
    timerLeftMs,
    timerTotalMs,
    timerRunning,
    timerDone,
    onStartTimer: startTimer,
    onToggleTimer: toggleTimer,
    onCancelTimer: cancelTimer,
    onPreset: (minutes) => {
      // Normalize into hours/minutes: the 60-minute preset used to put
      // 60 in the minute field, whose input range caps at 59.
      setTH(Math.floor(minutes / 60));
      setTM(minutes % 60);
      setTS(0);
    },
    fmt,
  };

  if (cbMode || theme === "chromeos" || theme === "androidtab") return <GoogleClockDress m={model} wide />;
  if (theme === "android") return <GoogleClockDress m={model} wide={false} />;
  if (theme === "iphone") return <IosClockDress m={model} />;
  if (theme === "ios") return <IpadClockDress m={model} />;
  if (theme === "macos") return <MacClockDress m={model} />;
  if (theme === "ubuntu") return <GnomeClockDress m={model} />;
  return <WinClockDress m={model} />;
}
