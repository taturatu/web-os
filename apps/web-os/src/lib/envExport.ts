import { isRestorableBackupKey } from "./users";

/**
 * Environment export / import (2026-12-28): write the current user's
 * whole localStorage state — settings, wallpaper, notes, todos,
 * mini apps, whiteboard, installed-app ledger, etc. — to a single
 * JSON file and restore it later (or move it to another device).
 *
 * The store is read through the namespaced localStorage API (lib/users
 * patches Storage), so keys are already "current user relative" and
 * getItem/key/length only ever see this user's keys. On import every
 * key goes through isRestorableBackupKey() (same guard as the backup
 * app: no global webos.sys.* keys, no cross-user u/ keys, no control
 * characters), and the values are written back through the same
 * namespaced API — the importer's own profile receives them.
 *
 * VFS files in IndexedDB and Cache Storage bundles are not part of
 * localStorage and are intentionally not included.
 */

export const ENV_EXPORT_KIND = "webos-env-export";
export const ENV_EXPORT_VERSION = 1;
const MAX_FILE_CHARS = 20_000_000;
const MAX_ENTRY_CHARS = 8_000_000;

export interface EnvExportFile {
  kind: typeof ENV_EXPORT_KIND;
  version: typeof ENV_EXPORT_VERSION;
  exportedAt: number;
  entries: Record<string, string>;
}

export function buildEnvExport(): EnvExportFile {
  const entries: Record<string, string> = {};
  try {
    const len = localStorage.length;
    for (let i = 0; i < len; i++) {
      const key = localStorage.key(i);
      if (!key || !isRestorableBackupKey(key)) continue;
      let value: string | null = null;
      try {
        value = localStorage.getItem(key);
      } catch {
        value = null;
      }
      if (typeof value !== "string") continue;
      if (value.length > MAX_ENTRY_CHARS) continue;
      entries[key] = value;
    }
  } catch {
    /* storage unavailable */
  }
  return {
    kind: ENV_EXPORT_KIND,
    version: ENV_EXPORT_VERSION,
    exportedAt: Date.now(),
    entries,
  };
}

export function serializeEnvExport(): string {
  return JSON.stringify(buildEnvExport(), null, 2);
}

export function envExportStats(env: EnvExportFile): { keys: number; bytes: number } {
  let bytes = 0;
  for (const [k, v] of Object.entries(env.entries)) bytes += k.length + v.length;
  return { keys: Object.keys(env.entries).length, bytes };
}

/** Validate a parsed env file. Returns null when unusable. */
export function parseEnvExport(input: unknown, raw = false): EnvExportFile | null {
  let parsed: unknown = input;
  if (raw) {
    if (typeof input !== "string" || input.length > MAX_FILE_CHARS) return null;
    try {
      parsed = JSON.parse(input);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object") return null;
  const p = parsed as Partial<EnvExportFile>;
  if (p.kind !== ENV_EXPORT_KIND) return null;
  if (p.version !== ENV_EXPORT_VERSION) return null;
  if (!p.entries || typeof p.entries !== "object" || Array.isArray(p.entries)) return null;
  const entries: Record<string, string> = {};
  let total = 0;
  for (const [k, v] of Object.entries(p.entries as Record<string, unknown>)) {
    if (typeof v !== "string") continue;
    if (!isRestorableBackupKey(k)) continue;
    if (v.length > MAX_ENTRY_CHARS) continue;
    total += k.length + v.length;
    if (total > MAX_FILE_CHARS) return null;
    entries[k] = v;
  }
  if (Object.keys(entries).length === 0) return null;
  return {
    kind: ENV_EXPORT_KIND,
    version: ENV_EXPORT_VERSION,
    exportedAt: typeof p.exportedAt === "number" ? p.exportedAt : 0,
    entries,
  };
}

/** Restore entries into the current user's localStorage. */
export function applyEnvExport(env: EnvExportFile): { imported: number; failed: number } {
  let imported = 0;
  let failed = 0;
  for (const [k, v] of Object.entries(env.entries)) {
    if (!isRestorableBackupKey(k)) {
      failed += 1;
      continue;
    }
    try {
      localStorage.setItem(k, v);
      imported += 1;
    } catch {
      failed += 1;
    }
  }
  return { imported, failed };
}

export function downloadEnvExport(): EnvExportFile {
  const env = buildEnvExport();
  const text = JSON.stringify(env, null, 2);
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(
    d.getDate(),
  ).padStart(2, "0")}`;
  const a = document.createElement("a");
  a.href = url;
  a.download = `webos-env-${stamp}.json`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return env;
}
