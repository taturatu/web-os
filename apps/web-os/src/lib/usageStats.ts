/**
 * Usage streaks & stats (2026-12-18, C-3): a small daily record —
 * consecutive-day streak, boot counts, and a per-day snapshot of
 * how much local data Web OS holds — kept in ONE new key
 * (webos.usageStats.v1). The achievements store
 * (webos.achievements.v1) is deliberately untouched; this module
 * only ADDS the habit layer next to it. Shown in the 実績 app and
 * in the "連続記録" desktop widget.
 */
import { useEffect, useRef, useState } from "react";
import { listCurrentUserKeys } from "./users";

const KEY = "webos.usageStats.v1";
const EVENT = "webos-usage-stats-changed";
/** Per-day snapshots kept for the trend view (older days drop). */
const KEEP_DAYS = 90;

export interface UsageDay {
  boots: number;
  bytes: number;
}

export interface UsageStats {
  days: Record<string, UsageDay>;
  totalBoots: number;
  currentStreak: number;
  longestStreak: number;
  /** Local date (yyyy-mm-dd) of the most recent recorded visit. */
  lastDate: string;
}

const EMPTY: UsageStats = {
  days: {},
  totalBoots: 0,
  currentStreak: 0,
  longestStreak: 0,
  lastDate: "",
};

export function dateKeyOf(d: Date): string {
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function load(): UsageStats {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as UsageStats;
      if (
        p &&
        typeof p.days === "object" &&
        typeof p.totalBoots === "number" &&
        typeof p.currentStreak === "number"
      ) {
        return { ...EMPTY, ...p };
      }
    }
  } catch {
    /* ignore */
  }
  return { ...EMPTY, days: {} };
}

function save(s: UsageStats): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function usageStats(): UsageStats {
  return load();
}

/** Approximate bytes the current user's local data occupies
 * (keys + values, UTF-16 — how localStorage quota is counted). */
export function localDataBytes(): number {
  let total = 0;
  try {
    for (const k of listCurrentUserKeys()) {
      total += (k.length + (localStorage.getItem(k)?.length ?? 0)) * 2;
    }
  } catch {
    /* ignore */
  }
  return total;
}

/**
 * Record one visit (one shell mount) at `now`. Same-day repeats
 * only bump the counters; a visit on the day after the last one
 * extends the streak; anything later restarts it at 1. Exported
 * pure-ish (storage aside) so the streak math is unit-testable.
 */
export function recordUsageVisit(now: Date = new Date()): UsageStats {
  const s = load();
  const today = dateKeyOf(now);
  const bytes = localDataBytes();
  s.totalBoots += 1;
  if (s.lastDate === today) {
    const day = s.days[today] ?? { boots: 0, bytes };
    day.boots += 1;
    day.bytes = bytes;
    s.days[today] = day;
  } else {
    const yesterday = dateKeyOf(
      new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1),
    );
    s.currentStreak = s.lastDate === yesterday ? s.currentStreak + 1 : 1;
    s.longestStreak = Math.max(s.longestStreak, s.currentStreak);
    s.days[today] = { boots: 1, bytes };
    s.lastDate = today;
  }
  const keys = Object.keys(s.days).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) {
    delete s.days[k];
  }
  save(s);
  return s;
}

/** Shell hook: record this page load once. Mount next to
 * useAchievementTracker on the desktop. */
export function useUsageStatsTracker(): void {
  const doneRef = useRef(false);
  useEffect(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    recordUsageVisit();
  }, []);
}

/** Reactive stats for the 実績 app and the streak widget. */
export function useUsageStats(): UsageStats {
  const [state, setState] = useState<UsageStats>(() => load());
  useEffect(() => {
    const fn = () => setState(load());
    window.addEventListener(EVENT, fn);
    return () => window.removeEventListener(EVENT, fn);
  }, []);
  return state;
}
