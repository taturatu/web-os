import { useEffect, useState } from "react";

/** localStorage-backed state shared by the small utility apps. */
export function useLocal<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void] {
  const [val, setVal] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      /* storage full/blocked */
    }
  }, [key, val]);
  return [val, setVal as (v: T | ((p: T) => T)) => void];
}

export const IN =
  "rounded bg-slate-900 px-2 py-1.5 text-sm text-slate-100 outline-none ring-1 ring-slate-700 focus:ring-sky-500";
export const BTN =
  "rounded bg-sky-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-500 active:bg-sky-700";
export const BTN2 =
  "rounded bg-slate-700 px-3 py-1.5 text-sm text-slate-100 hover:bg-slate-600";
export const ROOT = "flex h-full flex-col gap-3 overflow-auto p-4 text-slate-100";
export const H = "text-base font-semibold";
export const LBL = "flex flex-col gap-1 text-xs text-slate-400";

export function yen(n: number): string {
  return "¥" + Math.round(n).toLocaleString("ja-JP");
}

let audioCtx: AudioContext | null = null;
export function beep(freq = 880, dur = 0.12, type: OscillatorType = "sine", gain = 0.15, when = 0) {
  try {
    audioCtx = audioCtx ?? new AudioContext();
    const t = audioCtx.currentTime + when;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  } catch {
    /* audio unavailable */
  }
}
export function getAudioCtx(): AudioContext {
  audioCtx = audioCtx ?? new AudioContext();
  return audioCtx;
}
