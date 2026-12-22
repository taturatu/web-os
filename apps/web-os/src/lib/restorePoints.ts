import { useCallback, useEffect, useState } from "react";
import {
  getActiveUserId,
  isGuestSession,
  listCurrentUserKeys,
} from "./users";
import { vfsExportRaw, vfsImportRaw, type VfsRawDump } from "./vfs";

/**
 * 復元ポイント (Wave 11): generational snapshots of this user's
 * on-device data — the settings/apps localStorage namespace plus
 * the VFS stores — kept in a dedicated IndexedDB database.
 *
 * Line-drawing (by design, not by accident):
 * - Account credentials are NEVER captured: the user registry is
 *   global (not namespaced) so it is outside the capture set by
 *   construction, and namespaced keys that smell like auth
 *   material (vault key material, lockout counters, WebAuthn
 *   records) are excluded by name below.
 * - Vault-sealed data is captured in its sealed form only. A
 *   restore point never decrypts anything.
 * - Restoring first takes a fresh point of the CURRENT state
 *   ("復元前の控え"), so a restore is itself undoable.
 * - Guests get no points at all (their namespace is wiped on
 *   exit anyway).
 */

export interface RestorePoint {
  id: string;
  at: number;
  auto: boolean;
  label: string;
  /** Serialized size of the payload, in characters. */
  size: number;
  /** True when the VFS part had to be left out (size cap). */
  partial?: boolean;
  ls: Record<string, string>;
  vfs?: VfsRawDump;
}

export type RestorePointMeta = Omit<RestorePoint, "ls" | "vfs">;

export const MAX_RESTORE_POINTS = 5;
/** Per-point payload ceiling (characters of serialized data). */
const POINT_MAX_CHARS = 8_000_000;
const LAST_AUTO_KEY = "webos.restorepoints.lastauto.v1";

const DB_NAME = () => `webos-restorepoints-${getActiveUserId()}`;
const STORE = "points";

/** Namespaced keys that must never enter a restore point. */
function isExcludedKey(key: string): boolean {
  if (key.startsWith("webos.sys.")) return true;
  if (key.startsWith("webos.restorepoints.")) return true;
  if (key.startsWith("webos.vault")) return true; // vault key material / config
  if (key.includes("lockout")) return true;
  if (key.includes("webauthn")) return true;
  if (key.includes("password")) return true;
  if (key.includes("credential")) return true;
  // Screen-keyboard learned words (W11-10): what the user typed is
  // theirs alone — it never leaves the device, not even into a
  // restore point.
  if (key.startsWith("webos.kbdlearn")) return true;
  return false;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME(), 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
        req.onsuccess = () => {
          db.close();
          resolve(req.result);
        };
        req.onerror = () => {
          db.close();
          reject(req.error);
        };
      }),
  );
}

function validPoint(p: unknown): p is RestorePoint {
  if (!p || typeof p !== "object") return false;
  const r = p as RestorePoint;
  return (
    typeof r.id === "string" &&
    typeof r.at === "number" &&
    typeof r.label === "string" &&
    !!r.ls &&
    typeof r.ls === "object" &&
    !Array.isArray(r.ls)
  );
}

async function listRaw(): Promise<RestorePoint[]> {
  const all = await tx<RestorePoint[]>("readonly", (s) =>
    s.getAll() as IDBRequest<RestorePoint[]>,
  );
  return all.filter(validPoint).sort((a, b) => b.at - a.at);
}

export async function listRestorePoints(): Promise<RestorePointMeta[]> {
  const all = await listRaw();
  return all.map(({ ls: _ls, vfs: _vfs, ...meta }) => meta);
}

function newPointId(): string {
  return `rp-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/** Capture the current state as a new restore point. */
export async function createRestorePoint(
  label: string,
  auto: boolean,
): Promise<RestorePointMeta> {
  const ls: Record<string, string> = {};
  for (const key of listCurrentUserKeys()) {
    if (isExcludedKey(key)) continue;
    const value = localStorage.getItem(key);
    if (value !== null) ls[key] = value;
  }
  let vfs: VfsRawDump | undefined;
  let partial = false;
  try {
    vfs = await vfsExportRaw();
  } catch {
    vfs = undefined;
    partial = true;
  }
  let size = JSON.stringify(ls).length + (vfs ? JSON.stringify(vfs).length : 0);
  if (vfs && size > POINT_MAX_CHARS) {
    // Shed the VFS part first — settings/app data is the smaller,
    // more valuable half; the point is marked partial honestly.
    vfs = undefined;
    partial = true;
    size = JSON.stringify(ls).length;
  }
  if (size > POINT_MAX_CHARS) {
    throw new Error("データが大きすぎて復元ポイントを作れませんでした");
  }
  const point: RestorePoint = {
    id: newPointId(),
    at: Date.now(),
    auto,
    label,
    size,
    ...(partial ? { partial: true } : {}),
    ls,
    ...(vfs ? { vfs } : {}),
  };
  await tx("readwrite", (s) => s.put(point));
  // Prune to the newest MAX_RESTORE_POINTS.
  const all = await listRaw();
  for (const old of all.slice(MAX_RESTORE_POINTS)) {
    await tx("readwrite", (s) => s.delete(old.id));
  }
  const { ls: _ls, vfs: _vfs, ...meta } = point;
  return meta;
}

export async function deleteRestorePoint(id: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(id));
}

/** Fetch one point WITH its payload (diff / export callers —
 *  B-3). The payload stays sealed exactly as captured; this
 *  never decrypts anything. */
export async function getRestorePoint(id: string): Promise<RestorePoint | null> {
  const all = await listRaw();
  return all.find((p) => p.id === id) ?? null;
}

/**
 * Restore a point. A fresh point of the current state is taken
 * first ("復元前の控え"); then the namespace is rewritten to the
 * snapshot (excluded keys are left untouched on both sides), the
 * VFS is replaced when the point carries one, and the page
 * reloads so every module cache re-initialises.
 */
export async function applyRestorePoint(id: string): Promise<void> {
  const all = await listRaw();
  const point = all.find((p) => p.id === id);
  if (!point) throw new Error("その復元ポイントはもう残っていません");
  await createRestorePoint("復元前の控え", false);
  for (const key of listCurrentUserKeys()) {
    if (isExcludedKey(key)) continue;
    if (!(key in point.ls)) {
      try {
        localStorage.removeItem(key);
      } catch {
        /* ignore */
      }
    }
  }
  for (const [key, value] of Object.entries(point.ls)) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  }
  if (point.vfs) {
    await vfsImportRaw(point.vfs);
  }
  window.location.reload();
}

function sameLocalDay(a: number, b: number): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

/** Once-a-day automatic point, taken when the desktop mounts.
 *  Quiet no-op for guests, repeat days, and oversize data. */
export async function maybeAutoRestorePoint(): Promise<void> {
  try {
    if (isGuestSession()) return;
    const raw = localStorage.getItem(LAST_AUTO_KEY);
    const last = raw ? Number(raw) : 0;
    if (last && sameLocalDay(last, Date.now())) return;
    await createRestorePoint("自動の控え", true);
    try {
      localStorage.setItem(LAST_AUTO_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
  } catch {
    /* automatic points must never disturb a boot */
  }
}

export function useRestorePoints(): {
  points: RestorePointMeta[];
  refresh: () => Promise<void>;
} {
  const [points, setPoints] = useState<RestorePointMeta[]>([]);
  const refresh = useCallback(async () => {
    try {
      setPoints(await listRestorePoints());
    } catch {
      setPoints([]);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return { points, refresh };
}
