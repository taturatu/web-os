import { useEffect, useState } from "react";
import { postNotification } from "./notify";

/**
 * Routines (2026-12-18, feature batch A-1): named sequences of
 * steps the OS runs in order — at a set time while the OS is open,
 * or on demand. The OS already had every ingredient (environment
 * presets in lib/modes, staggered app launching in
 * lib/startupApps, desk/window operations in wm/WindowManager,
 * timed delivery in lib/notifySchedule); what was missing is the
 * sequencer, which is all this module adds.
 *
 * Steps are deliberately limited to the existing parts:
 *   openApp   — open (or focus) an app, staggered like startup
 *   mode      — apply an environment preset (lib/modes)
 *   desk      — switch the virtual desk by index
 *   wallpaper — change the wallpaper preset
 *   notify    — post a notification
 *   wait      — pause between steps
 * The actual window/settings work happens in the shell-side
 * engine (components/RoutineEngine), which subscribes through
 * subscribeRoutineRuns; this module owns the definitions, the
 * schedule and the run requests.
 *
 * Honest limits (same shape as lib/notifySchedule): the timer
 * lives in this tab, so a timed routine can only fire while Web
 * OS is open. A firing missed while the OS was closed is run
 * once, late, when the scheduler next starts (catch-up);
 * repeating routines then roll forward instead of bursting.
 *
 * Storage: ONE new key, localStorage "webos.routines.v1",
 * through the users-patched localStorage (namespaced per user).
 * No existing key's name or shape is changed.
 */

export type RoutineRepeat = "none" | "daily" | "weekly";

export type RoutineStep =
  | { type: "openApp"; appId: string }
  | { type: "mode"; presetId: string }
  | { type: "desk"; deskIndex: number }
  | { type: "wallpaper"; wallpaperId: string }
  | { type: "notify"; title: string; body: string }
  | { type: "wait"; seconds: number };

export interface Routine {
  id: string;
  name: string;
  /** Lucide glyph name shown on chips/cards. */
  icon: string;
  enabled: boolean;
  /** "HH:MM" local time; "" means manual-only. */
  time: string;
  repeat: RoutineRepeat;
  /** 0 = Sunday … 6 = Saturday (weekly only). */
  weekday: number;
  steps: RoutineStep[];
  /** Next scheduled firing (epoch ms); null when unscheduled. */
  nextAt: number | null;
  /** Last scheduled firing actually consumed (catch-up guard). */
  lastFiredAt: number | null;
  /** Last run of any kind (display only). */
  lastRunAt: number | null;
  createdAt: number;
}

export const ROUTINES_KEY = "webos.routines.v1";
const MAX_ROUTINES = 30;
const MAX_STEPS = 20;
const APP_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const listeners = new Set<() => void>();

function isStep(v: unknown): v is RoutineStep {
  if (!v || typeof v !== "object") return false;
  const s = v as Record<string, unknown>;
  switch (s.type) {
    case "openApp":
      return typeof s.appId === "string" && APP_ID_RE.test(s.appId);
    case "mode":
      return typeof s.presetId === "string" && s.presetId.length <= 64;
    case "desk":
      return typeof s.deskIndex === "number" && s.deskIndex >= 0 && s.deskIndex < 8;
    case "wallpaper":
      return typeof s.wallpaperId === "string" && s.wallpaperId.length <= 64;
    case "notify":
      return typeof s.title === "string" && typeof s.body === "string";
    case "wait":
      return typeof s.seconds === "number" && s.seconds >= 0 && s.seconds <= 300;
    default:
      return false;
  }
}

function isRoutine(v: unknown): v is Routine {
  if (!v || typeof v !== "object") return false;
  const r = v as Partial<Routine>;
  return (
    typeof r.id === "string" &&
    typeof r.name === "string" &&
    typeof r.enabled === "boolean" &&
    typeof r.time === "string" &&
    (r.time === "" || TIME_RE.test(r.time)) &&
    (r.repeat === "none" || r.repeat === "daily" || r.repeat === "weekly") &&
    Array.isArray(r.steps) &&
    r.steps.every(isStep)
  );
}

function sanitize(r: Routine): Routine {
  return {
    id: r.id,
    name: r.name.slice(0, 60) || "ルーチン",
    icon: typeof r.icon === "string" && r.icon ? r.icon.slice(0, 40) : "repeat",
    enabled: r.enabled,
    time: TIME_RE.test(r.time) ? r.time : "",
    repeat: r.repeat,
    weekday: typeof r.weekday === "number" ? Math.min(6, Math.max(0, Math.floor(r.weekday))) : 0,
    steps: r.steps.filter(isStep).slice(0, MAX_STEPS),
    nextAt: typeof r.nextAt === "number" ? r.nextAt : null,
    lastFiredAt: typeof r.lastFiredAt === "number" ? r.lastFiredAt : null,
    lastRunAt: typeof r.lastRunAt === "number" ? r.lastRunAt : null,
    createdAt: typeof r.createdAt === "number" ? r.createdAt : Date.now(),
  };
}

export function loadRoutines(): Routine[] {
  try {
    const raw = localStorage.getItem(ROUTINES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isRoutine).map(sanitize).slice(0, MAX_ROUTINES);
  } catch {
    return [];
  }
}

function save(list: Routine[]): void {
  try {
    localStorage.setItem(ROUTINES_KEY, JSON.stringify(list.slice(0, MAX_ROUTINES)));
  } catch {
    /* storage unavailable: routines stay session-only */
  }
  listeners.forEach((fn) => fn());
  armTimer();
}

export function useRoutines(): Routine[] {
  const [list, setList] = useState<Routine[]>(() => loadRoutines());
  useEffect(() => {
    const fn = () => setList(loadRoutines());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return list;
}

export function newRoutineId(): string {
  return `rt-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/** Insert or replace one routine; its schedule is recomputed.
 *  A brand-new routine — or one whose schedule fields changed —
 *  starts from its NEXT occurrence: creating a 7:00 routine at
 *  15:00 must not fire it on the spot. Catch-up is only for
 *  firings that were scheduled while the OS was closed. */
export function upsertRoutine(routine: Routine): void {
  const clean = sanitize(routine);
  const list = loadRoutines();
  const idx = list.findIndex((r) => r.id === clean.id);
  const prev = idx >= 0 ? list[idx] : null;
  const scheduleChanged =
    !prev ||
    prev.time !== clean.time ||
    prev.repeat !== clean.repeat ||
    prev.weekday !== clean.weekday ||
    prev.enabled !== clean.enabled;
  if (scheduleChanged) {
    clean.lastFiredAt = prevOccurrence(clean, Date.now());
  } else {
    clean.lastFiredAt = prev.lastFiredAt;
    clean.lastRunAt = prev.lastRunAt;
  }
  clean.nextAt = computeNextAt(clean, Date.now());
  if (idx >= 0) list[idx] = clean;
  else list.push(clean);
  save(list);
}

export function deleteRoutine(id: string): void {
  save(loadRoutines().filter((r) => r.id !== id));
}

export function setRoutineEnabled(id: string, enabled: boolean): void {
  const list = loadRoutines().map((r) => {
    if (r.id !== id) return r;
    const next = { ...r, enabled };
    next.nextAt = computeNextAt(next, Date.now());
    return next;
  });
  save(list);
}

/* ------------------------------------------------------------------ */
/* Schedule computation                                                */
/* ------------------------------------------------------------------ */

function timeParts(time: string): { h: number; m: number } | null {
  if (!TIME_RE.test(time)) return null;
  const [h, m] = time.split(":").map(Number);
  return { h, m };
}

function occurrenceOn(day: Date, h: number, m: number): number {
  const d = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, 0, 0);
  return d.getTime();
}

/** The most recent scheduled occurrence at or before `now`
 *  (null when the routine has no schedule). */
function prevOccurrence(r: Routine, now: number): number | null {
  const tp = timeParts(r.time);
  if (!tp || !r.enabled) return null;
  const today = new Date(now);
  if (r.repeat === "daily") {
    let t = occurrenceOn(today, tp.h, tp.m);
    if (t > now) t -= 86_400_000;
    return t;
  }
  if (r.repeat === "weekly") {
    // Walk back to the most recent matching weekday.
    for (let i = 0; i < 8; i++) {
      const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      if (day.getDay() !== r.weekday) continue;
      const t = occurrenceOn(day, tp.h, tp.m);
      if (t <= now) return t;
    }
    return null;
  }
  // "none": a single firing today at the set time.
  const t = occurrenceOn(today, tp.h, tp.m);
  return t <= now ? t : null;
}

/** The next occurrence strictly after `now`. */
function nextOccurrence(r: Routine, now: number): number | null {
  const tp = timeParts(r.time);
  if (!tp || !r.enabled) return null;
  const today = new Date(now);
  if (r.repeat === "daily") {
    let t = occurrenceOn(today, tp.h, tp.m);
    if (t <= now) t += 86_400_000;
    return t;
  }
  if (r.repeat === "weekly") {
    for (let i = 0; i < 8; i++) {
      const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
      if (day.getDay() !== r.weekday) continue;
      const t = occurrenceOn(day, tp.h, tp.m);
      if (t > now) return t;
    }
    return null;
  }
  const t = occurrenceOn(today, tp.h, tp.m);
  return t > now ? t : null;
}

/**
 * What the scheduler should aim at: a missed occurrence that has
 * not been consumed yet is due NOW (catch-up, fired once); the
 * routine then rolls to its next future occurrence.
 */
export function computeNextAt(r: Routine, now: number): number | null {
  if (!r.enabled || !r.time) return null;
  const prev = prevOccurrence(r, now);
  if (prev !== null && (r.lastFiredAt === null || r.lastFiredAt < prev)) {
    return prev;
  }
  return nextOccurrence(r, now);
}

/* ------------------------------------------------------------------ */
/* Run requests (executed by the shell-side engine)                    */
/* ------------------------------------------------------------------ */

export type RoutineRunCause = "schedule" | "manual";
const runListeners = new Set<(routine: Routine, cause: RoutineRunCause) => void>();

export function subscribeRoutineRuns(
  fn: (routine: Routine, cause: RoutineRunCause) => void,
): () => void {
  runListeners.add(fn);
  return () => {
    runListeners.delete(fn);
  };
}

function markRun(id: string, scheduled: boolean): void {
  const now = Date.now();
  const list = loadRoutines().map((r) => {
    if (r.id !== id) return r;
    const next: Routine = { ...r, lastRunAt: now };
    if (scheduled) {
      next.lastFiredAt = now;
      next.nextAt = computeNextAt(next, now);
    }
    return next;
  });
  save(list);
}

/** Ask the engine to run a routine now. Returns false when the
 *  routine does not exist. Scheduled firings are marked consumed
 *  by the scheduler itself, not here. */
export function requestRunRoutine(id: string, cause: RoutineRunCause = "manual"): boolean {
  const routine = loadRoutines().find((r) => r.id === id);
  if (!routine) return false;
  markRun(id, false);
  runListeners.forEach((fn) => fn(routine, cause));
  return true;
}

/* ------------------------------------------------------------------ */
/* The timer (same shape as lib/notifySchedule)                        */
/* ------------------------------------------------------------------ */

let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;

function tick(): void {
  const now = Date.now();
  const list = loadRoutines();
  let changed = false;
  for (const r of list) {
    const due = computeNextAt(r, now);
    if (due !== null && due <= now && r.enabled) {
      // Fire: hand the routine to the engine, mark the occurrence
      // consumed and roll forward.
      runListeners.forEach((fn) => fn(r, "schedule"));
      r.lastRunAt = now;
      r.lastFiredAt = now;
      r.nextAt = computeNextAt({ ...r, lastFiredAt: now }, now);
      changed = true;
    } else if (r.nextAt !== due) {
      r.nextAt = due;
      changed = true;
    }
  }
  if (changed) {
    try {
      localStorage.setItem(ROUTINES_KEY, JSON.stringify(list.slice(0, MAX_ROUTINES)));
    } catch {
      /* ignore */
    }
    listeners.forEach((fn) => fn());
  }
  armTimer();
}

function armTimer(): void {
  if (!started) return;
  if (timer) clearTimeout(timer);
  timer = null;
  const list = loadRoutines();
  const dues = list
    .map((r) => computeNextAt(r, Date.now()))
    .filter((v): v is number => v !== null);
  if (dues.length === 0) return;
  const nextAt = Math.min(...dues);
  // Cap each arm at 1 hour and re-check (setTimeout overflow
  // guard, same as the notification scheduler).
  const delay = Math.max(0, Math.min(nextAt - Date.now(), 3_600_000));
  timer = setTimeout(tick, delay);
}

/** Start the routine scheduler (idempotent). Called by the
 *  shell-side engine when the desktop mounts; also delivers any
 *  missed firing once as catch-up. */
export function startRoutineScheduler(): void {
  if (started) return;
  started = true;
  tick();
}
