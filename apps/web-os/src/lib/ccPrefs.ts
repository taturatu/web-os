import { useEffect, useState } from "react";

/**
 * Control Center preferences (2026-12-08, iPadOS fidelity pass).
 *
 * Two real, shell-wide controls that the iPadOS Control Center
 * drives and that have no home in OsSettings (which is owned by
 * the settings/theme workstream):
 *
 *  - brightness: 0.35..1, rendered as a dimming overlay above the
 *    windows (Desktop mounts it), exactly the effect a web shell
 *    can honestly produce — the whole UI really does get darker.
 *  - doNotDisturb （集中モード / Focus): while on, notification
 *    toasts are suppressed (notifications still arrive in the
 *    store and stay readable in Notification Center; only the
 *    pop-up is muted, like the real Focus).
 *
 * Persisted in localStorage like the other small module stores.
 */

const KEY = "webos.ccprefs.v1";

export interface CcPrefs {
  brightness: number;
  doNotDisturb: boolean;
}

const DEFAULTS: CcPrefs = { brightness: 1, doNotDisturb: false };

function load(): CcPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<CcPrefs>;
    return {
      brightness:
        typeof parsed.brightness === "number"
          ? Math.min(1, Math.max(0.35, parsed.brightness))
          : DEFAULTS.brightness,
      doNotDisturb: parsed.doNotDisturb === true,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

let state: CcPrefs = load();
const listeners = new Set<() => void>();

export function getCcPrefs(): CcPrefs {
  return state;
}

export function updateCcPrefs(patch: Partial<CcPrefs>): void {
  state = { ...state, ...patch };
  if (typeof state.brightness === "number") {
    state.brightness = Math.min(1, Math.max(0.35, state.brightness));
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage full/blocked — the in-memory value still applies */
  }
  listeners.forEach((fn) => fn());
}

export function useCcPrefs(): CcPrefs {
  const [prefs, setPrefs] = useState(state);
  useEffect(() => {
    const fn = () => setPrefs(state);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return prefs;
}
