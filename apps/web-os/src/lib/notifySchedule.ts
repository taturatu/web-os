import { useEffect, useState } from "react";
import { postNotification } from "./notify";

/**
 * Scheduled notifications (Wave 5, 2026-12-13): user reservations
 * that fire an OS notification (lib/notify's postNotification, so
 * they land in the notification centre and, when permitted, as a
 * real browser notification) at a chosen time.
 *
 * Honest limits: the timer lives in this tab's JS, so a reservation
 * can only fire while Web OS is open somewhere. A reservation whose
 * time passed while the OS was closed is delivered once, late, the
 * next time the scheduler runs (catch-up), and repeating ones roll
 * forward to their next future occurrence instead of bursting.
 *
 * Storage: localStorage "webos.notifications.scheduled.v1" through
 * the users-patched localStorage, i.e. namespaced per user like the
 * notification history itself.
 */
export type ScheduleRepeat = "none" | "daily" | "weekly";

export interface ScheduledNotification {
  id: string;
  app: string;
  title: string;
  body: string;
  /** Epoch ms of the next (or only) firing. */
  at: number;
  repeat: ScheduleRepeat;
  createdAt: number;
}

export const SCHEDULED_KEY = "webos.notifications.scheduled.v1";
const MAX = 50;
const listeners = new Set<() => void>();

export function loadScheduled(): ScheduledNotification[] {
  try {
    const raw = localStorage.getItem(SCHEDULED_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ScheduledNotification[];
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (s) =>
            !!s &&
            typeof s.id === "string" &&
            typeof s.title === "string" &&
            typeof s.at === "number",
        );
      }
    }
  } catch {
    /* ignore */
  }
  return [];
}

function save(list: ScheduledNotification[]): void {
  try {
    localStorage.setItem(SCHEDULED_KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    /* ignore */
  }
  listeners.forEach((fn) => fn());
  armTimer();
}

export function addScheduled(input: {
  app: string;
  title: string;
  body: string;
  at: number;
  repeat: ScheduleRepeat;
}): ScheduledNotification {
  const entry: ScheduledNotification = {
    id: `s-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    app: input.app,
    title: input.title,
    body: input.body,
    at: input.at,
    repeat: input.repeat,
    createdAt: Date.now(),
  };
  save([...loadScheduled(), entry].sort((a, b) => a.at - b.at));
  return entry;
}

export function removeScheduled(id: string): void {
  save(loadScheduled().filter((s) => s.id !== id));
}

export function useScheduled(): ScheduledNotification[] {
  const [list, setList] = useState<ScheduledNotification[]>(() => loadScheduled());
  useEffect(() => {
    const fn = () => setList(loadScheduled());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return list;
}

/* ---------- the timer ---------- */
let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;

function nextOccurrence(at: number, repeat: ScheduleRepeat, now: number): number | null {
  if (repeat === "none") return at > now ? at : null;
  const step = repeat === "daily" ? 86_400_000 : 7 * 86_400_000;
  let next = at;
  while (next <= now) next += step;
  return next;
}

/** Fire everything due, reschedule repeats, and arm the next timer. */
function tick(): void {
  const now = Date.now();
  const list = loadScheduled();
  const due = list.filter((s) => s.at <= now);
  if (due.length > 0) {
    const kept: ScheduledNotification[] = [];
    for (const s of list) {
      if (s.at > now) {
        kept.push(s);
        continue;
      }
      postNotification(s.app, s.title, s.body);
      const next = nextOccurrence(s.at, s.repeat, now);
      if (next !== null) kept.push({ ...s, at: next });
    }
    try {
      localStorage.setItem(SCHEDULED_KEY, JSON.stringify(kept.slice(0, MAX)));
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
  const list = loadScheduled();
  if (list.length === 0) return;
  const nextAt = Math.min(...list.map((s) => s.at));
  // setTimeout overflows past ~24.8 days; cap each arm at 1 hour and
  // simply re-check — cheap and always correct.
  const delay = Math.max(0, Math.min(nextAt - Date.now(), 3_600_000));
  timer = setTimeout(tick, delay);
}

/**
 * Start the scheduler (idempotent). Called by the notification
 * centre when it mounts; also delivers any overdue reservations
 * once as catch-up.
 */
export function startNotificationScheduler(): void {
  if (started) return;
  started = true;
  tick();
}
