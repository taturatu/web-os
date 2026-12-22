/**
 * Hidden achievements (review #9, entertainment priority 2026-12-13).
 *
 * A small trophy system: milestones unlock as the user explores
 * the OS (trying every theme, booting Linux, using it offline,
 * installing apps…). Unlocking posts an OS notification (which the
 * shell shows as a toast) and is recorded on-device. Progress that
 * spans sessions (themes seen, unlocked set) persists in
 * localStorage; per-session counters (distinct apps opened) live
 * in memory / sessionStorage.
 *
 * The tracker is a hook (useAchievementTracker) mounted once by
 * the desktop shell; the 実績 app renders the collection.
 */
import { useEffect, useRef } from "react";
import { postNotification } from "./notify";
import { shellThemeOf, useOsSettings, type ShellTheme } from "./settings";
import { useInstalledApps, DEFAULT_INSTALLED } from "./installedApps";
import { useWindowManager } from "../wm/WindowManager";

export interface AchievementDef {
  id: string;
  icon: string;
  title: string;
  desc: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: "first-boot", icon: "sparkles", title: "はじめの一歩", desc: "Web OS を起動した" },
  { id: "theme-master", icon: "palette", title: "着せ替えマスター", desc: "すべてのテーマ（9種類）を使ってみた" },
  { id: "linux-boot", icon: "square-terminal", title: "ペンギン使い", desc: "Linux を起動した" },
  { id: "android-boot", icon: "bot", title: "ロボット使い", desc: "Android を起動した" },
  { id: "app-collector", icon: "package", title: "コレクター", desc: "追加で10本のアプリをインストールした" },
  { id: "offline", icon: "power", title: "オフライン戦士", desc: "オフライン状態で Web OS を使った" },
  { id: "night-owl", icon: "moon", title: "夜更かしさん", desc: "深夜（0〜5時）に Web OS を使った" },
  { id: "multitasker", icon: "app-window", title: "マルチタスカー", desc: "同時に5つ以上のウィンドウを開いた" },
  { id: "explorer", icon: "compass", title: "探検家", desc: "1回の利用で10種類のアプリを開いた" },
  { id: "widget-fan", icon: "puzzle", title: "ウィジェット好き", desc: "デスクトップウィジェットを表示した" },
  { id: "crash-tourist", icon: "bomb", title: "クラッシュ観光客", desc: "隠しコマンドでフェイクのクラッシュ画面を見た" },
  { id: "ad-supporter", icon: "gift", title: "広告サポーター", desc: "広告を見て開発を応援した" },
];

const KEY = "webos.achievements.v1";
const SESSION_APPS_KEY = "webos.achievements.sessionApps.v1";
export const ALL_THEMES: ShellTheme[] = [
  "win10",
  "win11",
  "macos",
  "ubuntu",
  "chromeos",
  "ios",
  "iphone",
  "android",
  "androidtab",
];

interface AchState {
  unlocked: Record<string, number>;
  seenThemes: string[];
}

function load(): AchState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as AchState;
      if (p && typeof p.unlocked === "object" && Array.isArray(p.seenThemes)) return p;
    }
  } catch {
    /* ignore */
  }
  return { unlocked: {}, seenThemes: [] };
}

function save(s: AchState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent("webos-achievements-changed"));
}

export function achievementState(): AchState {
  return load();
}

export function unlockAchievement(id: string): void {
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def) return;
  const s = load();
  if (s.unlocked[id]) return;
  s.unlocked[id] = Date.now();
  save(s);
  postNotification("achievements", `実績解除：${def.title}`, def.desc, undefined, { appId: "achievements" });
}

function recordTheme(theme: ShellTheme): void {
  const s = load();
  if (!s.seenThemes.includes(theme)) {
    s.seenThemes = [...s.seenThemes, theme];
    save(s);
  }
  if (s.seenThemes.length >= ALL_THEMES.length) unlockAchievement("theme-master");
}

function sessionApps(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_APPS_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

function recordAppOpened(appId: string): void {
  const list = sessionApps();
  if (!list.includes(appId)) {
    list.push(appId);
    try {
      sessionStorage.setItem(SESSION_APPS_KEY, JSON.stringify(list));
    } catch {
      /* ignore */
    }
  }
  if (list.length >= 10) unlockAchievement("explorer");
  if (appId === "linux") unlockAchievement("linux-boot");
  if (appId === "android") unlockAchievement("android-boot");
}

/** Shell hook: call once from the desktop. Watches windows,
 * settings and installs and unlocks achievements as they happen. */
export function useAchievementTracker(): void {
  const wm = useWindowManager();
  const settings = useOsSettings();
  const { installed } = useInstalledApps();
  const bootedRef = useRef(false);

  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    unlockAchievement("first-boot");
    if (!navigator.onLine) unlockAchievement("offline");
    const h = new Date().getHours();
    if (h >= 0 && h < 5) unlockAchievement("night-owl");
    const onOffline = () => unlockAchievement("offline");
    window.addEventListener("offline", onOffline);
    return () => window.removeEventListener("offline", onOffline);
  }, []);

  useEffect(() => {
    recordTheme(shellThemeOf(settings));
  }, [settings]);

  useEffect(() => {
    if (settings.desktopWidgets) unlockAchievement("widget-fan");
  }, [settings.desktopWidgets]);

  useEffect(() => {
    const defaults = new Set(DEFAULT_INSTALLED);
    const extra = installed.filter((id) => !defaults.has(id)).length;
    if (extra >= 10) unlockAchievement("app-collector");
  }, [installed]);

  useEffect(() => {
    const open = wm.windows.filter((w) => !w.minimized);
    if (wm.windows.length >= 5) unlockAchievement("multitasker");
    for (const w of open) recordAppOpened(w.appId);
  }, [wm.windows]);
}

import { useState } from "react";

/** Reactive state for the 実績 app. */
export function useAchievements(): AchState {
  const [state, setState] = useState<AchState>(() => load());
  useEffect(() => {
    const fn = () => setState(load());
    window.addEventListener("webos-achievements-changed", fn);
    return () => window.removeEventListener("webos-achievements-changed", fn);
  }, []);
  return state;
}
