import { useEffect, useState } from "react";
import {
  createRestorePoint,
  getRestorePoint,
  type RestorePoint,
} from "./restorePoints";
import { isGuestSession } from "./users";
import { createZip } from "./zip";
import { saveDownloadedBlob, type SaveOutcome } from "./download";

/**
 * Restore-point scheduling & export (feature batch B-3).
 *
 * The capture machinery itself (lib/restorePoints: sealed
 * payloads, 5 generations, size cap) is untouched. This module
 * only adds, on the caller side:
 *  - a weekly auto-point the user can switch on, checked when
 *    the desktop mounts (same "while the OS is open" model as
 *    the daily auto point),
 *  - a per-key size diff between two points,
 *  - export of one point as a zip (JSON payload, still sealed)
 *    through the shared download path — the mounted folder when
 *    one is configured, a normal download otherwise.
 *
 * Storage: one new key for the schedule switch + last run.
 */

const KEY = "webos.backupSchedule.v1";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export interface BackupSchedule {
  enabled: boolean;
  lastRunAt: number;
}

const DEFAULTS: BackupSchedule = { enabled: false, lastRunAt: 0 };
const listeners = new Set<() => void>();

export function loadBackupSchedule(): BackupSchedule {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BackupSchedule>;
      return {
        enabled: parsed.enabled === true,
        lastRunAt: typeof parsed.lastRunAt === "number" ? parsed.lastRunAt : 0,
      };
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULTS };
}

function save(schedule: BackupSchedule): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(schedule));
  } catch {
    /* ignore */
  }
  listeners.forEach((fn) => fn());
}

export function setBackupScheduleEnabled(enabled: boolean): void {
  save({ ...loadBackupSchedule(), enabled });
}

export function useBackupSchedule(): BackupSchedule {
  const [schedule, setSchedule] = useState<BackupSchedule>(() => loadBackupSchedule());
  useEffect(() => {
    const fn = () => setSchedule(loadBackupSchedule());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return schedule;
}

/** Weekly automatic point, checked at desktop mount. Quiet
 *  no-op when disabled, for guests, inside the week, or when
 *  the capture itself declines (oversize etc.). */
export async function maybeWeeklyRestorePoint(): Promise<void> {
  try {
    if (isGuestSession()) return;
    const schedule = loadBackupSchedule();
    if (!schedule.enabled) return;
    if (schedule.lastRunAt && Date.now() - schedule.lastRunAt < WEEK_MS) return;
    await createRestorePoint("週次の控え", true);
    save({ ...loadBackupSchedule(), lastRunAt: Date.now() });
  } catch {
    /* automatic points must never disturb a boot */
  }
}

/* ---------------- Diff ---------------- */

export interface RestorePointDiffEntry {
  key: string;
  /** Serialized size in characters on the "before" side (0 when absent). */
  before: number;
  /** Serialized size in characters on the "after" side (0 when absent). */
  after: number;
}

export interface RestorePointDiff {
  added: RestorePointDiffEntry[];
  removed: RestorePointDiffEntry[];
  changed: RestorePointDiffEntry[];
}

/** Compare two points key by key (localStorage payload sizes;
 *  the VFS part is compared as a whole, as one pseudo-key). */
export function diffRestorePoints(
  older: RestorePoint,
  newer: RestorePoint,
): RestorePointDiff {
  const sizes = (p: RestorePoint): Map<string, number> => {
    const map = new Map<string, number>();
    for (const [k, v] of Object.entries(p.ls)) map.set(k, v.length);
    if (p.vfs) map.set("(仮想ファイル)", JSON.stringify(p.vfs).length);
    return map;
  };
  const a = sizes(older);
  const b = sizes(newer);
  const added: RestorePointDiffEntry[] = [];
  const removed: RestorePointDiffEntry[] = [];
  const changed: RestorePointDiffEntry[] = [];
  for (const [k, size] of b) {
    if (!a.has(k)) added.push({ key: k, before: 0, after: size });
    else if (a.get(k) !== size) {
      changed.push({ key: k, before: a.get(k) ?? 0, after: size });
    }
  }
  for (const [k, size] of a) {
    if (!b.has(k)) removed.push({ key: k, before: size, after: 0 });
  }
  const byDelta = (x: RestorePointDiffEntry, y: RestorePointDiffEntry) =>
    Math.abs(y.after - y.before) - Math.abs(x.after - x.before);
  added.sort(byDelta);
  removed.sort(byDelta);
  changed.sort(byDelta);
  return { added, removed, changed };
}

/* ---------------- Export ---------------- */

/** Export one point as a zip holding its (still sealed) JSON
 *  payload, through the shared save path: the configured
 *  download folder when there is one, a normal download
 *  otherwise, plus the usual VFS mirror. */
export async function exportRestorePoint(id: string): Promise<SaveOutcome> {
  const point = await getRestorePoint(id);
  if (!point) throw new Error("その復元ポイントはもう残っていません");
  const payload = {
    kind: "webos-restore-point",
    version: 1,
    exportedAt: new Date().toISOString(),
    point,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const zip = await createZip([{ name: "restore-point.json", data: bytes }]);
  const stamp = new Date(point.at);
  const pad = (n: number) => String(n).padStart(2, "0");
  const name = `restore-point-${stamp.getFullYear()}${pad(stamp.getMonth() + 1)}${pad(stamp.getDate())}-${pad(stamp.getHours())}${pad(stamp.getMinutes())}.zip`;
  return saveDownloadedBlob(zip, name, { requestPermission: true });
}
