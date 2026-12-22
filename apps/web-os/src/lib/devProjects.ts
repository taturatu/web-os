import { useEffect, useState } from "react";
import type { AppDef } from "../apps/registry";
import { modeStorageKey, modeStorageKeys } from "./chromebookMode";
import { namespacedKey } from "./users";

import { t } from "./i18n";
/**
 * Dev Studio projects — the store behind user-made apps.
 *
 * A project is a small bundle of text files (HTML/CSS/JS) kept in
 * localStorage. A project flagged `installed` also appears on the
 * desktop / Start menu / phone home as a normal app under the id
 * `userapp:<projectId>`; AppContent renders those ids with
 * UserAppRunner. Everything is device-local: projects survive
 * reloads because localStorage does, and nothing is uploaded.
 *
 * Chromebook mode (lib/chromebookMode): KEY below is a BASE key.
 * Every read/write resolves the active key through modeStorageKey()
 * — the CB-prefixed spelling while the mode is on — so user-made
 * apps belong to the profile that created them and never leak into
 * the other profile's desktop / launcher (2026-12-03 fix; before
 * this, the fixed key shared projects across both profiles).
 */

export interface DevFile {
  name: string;
  content: string;
}

export interface DevProject {
  id: string;
  name: string;
  icon: string;
  files: DevFile[];
  installed: boolean;
  updatedAt: number;
}

const KEY = "webos.devstudio.projects.v1";
const EVENT = "webos:devprojects-changed";
export const USERAPP_PREFIX = "userapp:";

/** The active profile's projects key (CB-prefixed in Chromebook mode). */
export function projectsStorageKey(): string {
  return modeStorageKey(KEY);
}

function validFile(f: unknown): f is DevFile {
  return (
    !!f &&
    typeof f === "object" &&
    typeof (f as DevFile).name === "string" &&
    typeof (f as DevFile).content === "string"
  );
}

function validProject(p: unknown): p is DevProject {
  return (
    !!p &&
    typeof p === "object" &&
    typeof (p as DevProject).id === "string" &&
    typeof (p as DevProject).name === "string" &&
    Array.isArray((p as DevProject).files) &&
    (p as DevProject).files.every(validFile)
  );
}

export function loadProjects(): DevProject[] {
  try {
    const raw = JSON.parse(localStorage.getItem(projectsStorageKey()) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter(validProject).map((p) => ({
      ...p,
      icon: typeof p.icon === "string" && p.icon ? p.icon : "",
      installed: !!p.installed,
      updatedAt: typeof p.updatedAt === "number" ? p.updatedAt : 0,
    }));
  } catch {
    return [];
  }
}

export function saveProjects(list: DevProject[]) {
  try {
    localStorage.setItem(projectsStorageKey(), JSON.stringify(list));
  } catch {
    /* quota: the studio surfaces the failure via its own save state */
  }
  notifyProjects();
}

export function notifyProjects() {
  try {
    window.dispatchEvent(new CustomEvent(EVENT));
  } catch {
    /* ignore */
  }
}

export function subscribeProjects(fn: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    // e.key is the physical (per-user namespaced) key; react to the
    // projects store of either profile spelling, like installedApps.
    if (e.key !== null && modeStorageKeys(KEY).some((k) => namespacedKey(k) === e.key)) fn();
  };
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", onStorage);
  };
}

export function useDevProjects(): DevProject[] {
  const [list, setList] = useState<DevProject[]>(() => loadProjects());
  useEffect(() => subscribeProjects(() => setList(loadProjects())), []);
  return list;
}

export function newProjectId(): string {
  return `p${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function projectById(id: string): DevProject | null {
  return loadProjects().find((p) => p.id === id) ?? null;
}

/** AppDef-shaped entries for every app-registered project. */
export function userAppDefs(projects: DevProject[]): AppDef[] {
  return projects
    .filter((p) => p.installed)
    .map((p) => ({
      id: `${USERAPP_PREFIX}${p.id}`,
      title: p.name,
      icon: p.icon,
      description: t("開発スタジオで作ったアプリ"),
      version: "1.0",
    }));
}

export function useUserAppDefs(): AppDef[] {
  return userAppDefs(useDevProjects());
}

/** Icon for a `userapp:` id, read synchronously (AppIcon renders
 *  outside hooks in some paths). Falls back to a puzzle piece. */
export function userAppIconOf(appId: string): string | null {
  if (!appId.startsWith(USERAPP_PREFIX)) return null;
  const p = projectById(appId.slice(USERAPP_PREFIX.length));
  return p ? p.icon : null;
}
