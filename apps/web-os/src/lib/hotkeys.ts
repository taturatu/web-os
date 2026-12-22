import { useEffect, useState } from "react";

/**
 * Custom shell hotkeys (feature batch B-4).
 *
 * The built-in assignments (components/ShellHotkeys: Ctrl+K /
 * Alt+Space for Spotlight, Alt+V clipboard, Ctrl+Alt+L lock,
 * Esc×3 panic, Alt+arrows/Q/W/A/S/Enter/0 window snapping) stay
 * exactly as they are. This module only stores USER-ADDED
 * bindings — one new key — and the shell executes them alongside
 * the built-ins. A binding launches an app or runs a routine
 * (A-1), which makes it a second front door for routines.
 *
 * Combos are stored in a canonical form built from
 * KeyboardEvent.code: modifiers in Ctrl+Alt+Shift+Meta order,
 * then the code ("Ctrl+Shift+KeyR"). Display formatting lives
 * here too so Settings and the reference app agree.
 */

export type HotkeyAction =
  | { type: "app"; appId: string }
  | { type: "routine"; routineId: string };

export interface HotkeyBinding {
  id: string;
  combo: string;
  action: HotkeyAction;
}

export const HOTKEYS_KEY = "webos.hotkeys.v1";

const listeners = new Set<() => void>();

/** Canonical combos already taken by the shell itself. */
export const BUILTIN_COMBOS: ReadonlySet<string> = new Set([
  "Ctrl+KeyK",
  "Meta+KeyK",
  "Alt+Space",
  "Alt+KeyV",
  "Ctrl+Alt+KeyL",
  // Keyboard snapping (ShellHotkeys' SnapHotkeys).
  "Alt+ArrowLeft",
  "Alt+ArrowRight",
  "Alt+ArrowUp",
  "Alt+ArrowDown",
  "Alt+KeyQ",
  "Alt+KeyW",
  "Alt+KeyA",
  "Alt+KeyS",
  "Alt+Enter",
  "Alt+Digit0",
]);

const MODIFIER_CODES = new Set([
  "ControlLeft",
  "ControlRight",
  "AltLeft",
  "AltRight",
  "ShiftLeft",
  "ShiftRight",
  "MetaLeft",
  "MetaRight",
]);

/** Build the canonical combo for a keydown, or null when the
 *  press is a bare modifier / Escape (Esc cancels captures). */
export function comboFromEvent(e: KeyboardEvent): string | null {
  if (MODIFIER_CODES.has(e.code)) return null;
  if (e.code === "Escape") return null;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (e.metaKey) parts.push("Meta");
  parts.push(e.code);
  return parts.join("+");
}

/** Human-readable form: "Ctrl+Shift+KeyR" → "Ctrl + Shift + R". */
export function formatCombo(combo: string): string {
  return combo
    .split("+")
    .map((part) => {
      if (part.startsWith("Key")) return part.slice(3);
      if (part.startsWith("Digit")) return part.slice(5);
      switch (part) {
        case "ArrowLeft":
          return "←";
        case "ArrowRight":
          return "→";
        case "ArrowUp":
          return "↑";
        case "ArrowDown":
          return "↓";
        case "Space":
          return "Space";
        case "Enter":
          return "Enter";
        default:
          return part;
      }
    })
    .join(" + ");
}

function validBinding(b: unknown): b is HotkeyBinding {
  if (!b || typeof b !== "object") return false;
  const r = b as HotkeyBinding;
  if (typeof r.id !== "string" || typeof r.combo !== "string") return false;
  if (!r.action || typeof r.action !== "object") return false;
  if (r.action.type === "app") return typeof r.action.appId === "string";
  if (r.action.type === "routine") return typeof r.action.routineId === "string";
  return false;
}

export function loadHotkeys(): HotkeyBinding[] {
  try {
    const raw = localStorage.getItem(HOTKEYS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) return parsed.filter(validBinding);
    }
  } catch {
    /* ignore */
  }
  return [];
}

function save(list: HotkeyBinding[]): void {
  try {
    localStorage.setItem(HOTKEYS_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
  listeners.forEach((fn) => fn());
}

export function newHotkeyId(): string {
  return `hk-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function addHotkey(binding: HotkeyBinding): void {
  save([...loadHotkeys(), binding]);
}

export function removeHotkey(id: string): void {
  save(loadHotkeys().filter((b) => b.id !== id));
}

export function useHotkeys(): HotkeyBinding[] {
  const [list, setList] = useState<HotkeyBinding[]>(() => loadHotkeys());
  useEffect(() => {
    const fn = () => setList(loadHotkeys());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return list;
}

/** Why a combo cannot be used, or null when it is free.
 *  `ignoreId` excludes one existing binding (the one being
 *  edited / re-checked). */
export function hotkeyConflict(
  combo: string,
  bindings: HotkeyBinding[],
  ignoreId?: string,
): "builtin" | "custom" | null {
  if (BUILTIN_COMBOS.has(combo)) return "builtin";
  if (bindings.some((b) => b.combo === combo && b.id !== ignoreId)) return "custom";
  return null;
}
