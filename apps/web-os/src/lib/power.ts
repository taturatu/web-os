import { useEffect, useState } from "react";

/**
 * Execution policy hub (2026-12-18, feature batch A-2): one place
 * for the three things that used to be re-implemented per app —
 *
 *  1. Battery state. LiveWallpaper, BatteryIndicator, the AI
 *     concierge and the system-info packs each called
 *     navigator.getBattery() and attached their own listeners.
 *     Here the BatteryManager is fetched ONCE and shared through
 *     subscribeBattery / useBatteryState / readBatteryOnce.
 *
 *  2. Window visibility. The window manager publishes, per window,
 *     whether it is visible / minimized / on another desk; this
 *     module folds that together with the tab's own visibility and
 *     hands apps a single opt-in signal (useAppVisible). An app
 *     that opts in pauses its timers / rAF loops while its window
 *     is hidden instead of burning cycles nobody can see.
 *
 *  3. The policy itself (one new storage key, webos.power.v1):
 *     whether hidden windows may be suspended at all, and whether
 *     a low battery counts as power-save. Apps whose whole point
 *     is to keep running (the Linux / Android VMs, the browser,
 *     the remote desktop, the emulator) are EXEMPT: their
 *     effective visibility is always "visible", so opting in can
 *     never pause them.
 *
 * Nothing here touches auth, charging, encryption, the relay or
 * Web Push — it is a purely local execution policy.
 */

/* ------------------------------------------------------------------ */
/* Battery (single shared subscription)                                */
/* ------------------------------------------------------------------ */

export interface BatteryState {
  level: number; // 0..1
  charging: boolean;
  /** Seconds; may be Infinity when the browser cannot estimate. */
  dischargingTime: number;
  chargingTime: number;
}

interface BatteryManagerLike {
  level: number;
  charging: boolean;
  dischargingTime: number;
  chargingTime: number;
  addEventListener: (type: string, fn: () => void) => void;
  removeEventListener: (type: string, fn: () => void) => void;
}

let batteryState: BatteryState | null = null;
let batteryStarted = false;
const batteryListeners = new Set<() => void>();

function emitBattery(): void {
  batteryListeners.forEach((fn) => fn());
}

function ensureBattery(): void {
  if (batteryStarted) return;
  batteryStarted = true;
  const nav = navigator as Navigator & {
    getBattery?: () => Promise<BatteryManagerLike>;
  };
  if (typeof nav.getBattery !== "function") return;
  nav
    .getBattery()
    .then((mgr) => {
      const update = () => {
        batteryState = {
          level: mgr.level,
          charging: mgr.charging,
          dischargingTime: mgr.dischargingTime,
          chargingTime: mgr.chargingTime,
        };
        emitBattery();
      };
      update();
      mgr.addEventListener("levelchange", update);
      mgr.addEventListener("chargingchange", update);
      mgr.addEventListener("dischargingtimechange", update);
      mgr.addEventListener("chargingtimechange", update);
    })
    .catch(() => {
      /* API present but refused: state stays null, never faked */
    });
}

/** Subscribe to shared battery updates. Starts the (single)
 *  getBattery fetch on first use. Returns an unsubscribe fn. */
export function subscribeBattery(fn: () => void): () => void {
  ensureBattery();
  batteryListeners.add(fn);
  return () => {
    batteryListeners.delete(fn);
  };
}

/** Last known battery state, or null when unavailable/unknown. */
export function getBatteryState(): BatteryState | null {
  ensureBattery();
  return batteryState;
}

/** React hook over the shared battery subscription. */
export function useBatteryState(): BatteryState | null {
  const [state, setState] = useState<BatteryState | null>(() => batteryState);
  useEffect(() => subscribeBattery(() => setState(batteryState)), []);
  return state;
}

/** One-shot read for info panels: resolves with the current state
 *  as soon as it is known (immediately when already known), or
 *  null after a short wait when the API is missing/refused. */
export function readBatteryOnce(timeoutMs = 1500): Promise<BatteryState | null> {
  ensureBattery();
  if (batteryState) return Promise.resolve(batteryState);
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: BatteryState | null) => {
      if (done) return;
      done = true;
      unsub();
      resolve(v);
    };
    const unsub = subscribeBattery(() => {
      if (batteryState) finish(batteryState);
    });
    window.setTimeout(() => finish(batteryState), timeoutMs);
  });
}

/* ------------------------------------------------------------------ */
/* Policy (one new key: webos.power.v1)                                */
/* ------------------------------------------------------------------ */

export interface PowerPolicy {
  /** Hidden windows (minimized / other desk / hidden tab) may be
   *  suspended: opt-in apps pause their timers while unseen. */
  suspendHidden: boolean;
  /** Battery at 20% or less and not charging counts as
   *  power-save (live wallpaper pauses, usePowerSave turns on). */
  batterySaver: boolean;
}

export const POWER_POLICY_KEY = "webos.power.v1";

const DEFAULT_POLICY: PowerPolicy = { suspendHidden: true, batterySaver: true };

let policy: PowerPolicy = (() => {
  try {
    const raw = localStorage.getItem(POWER_POLICY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PowerPolicy>;
      return {
        suspendHidden: parsed.suspendHidden !== false,
        batterySaver: parsed.batterySaver !== false,
      };
    }
  } catch {
    /* storage unavailable: defaults */
  }
  return { ...DEFAULT_POLICY };
})();

const policyListeners = new Set<() => void>();

export function getPowerPolicy(): PowerPolicy {
  return policy;
}

export function setPowerPolicy(patch: Partial<PowerPolicy>): void {
  policy = { ...policy, ...patch };
  try {
    localStorage.setItem(POWER_POLICY_KEY, JSON.stringify(policy));
  } catch {
    /* storage unavailable: keep the in-memory policy */
  }
  policyListeners.forEach((fn) => fn());
  visListeners.forEach((fn) => fn());
  appVisListeners.forEach((set) => set.forEach((fn) => fn()));
}

export function usePowerPolicy(): PowerPolicy {
  const [snap, setSnap] = useState(policy);
  useEffect(() => {
    const fn = () => setSnap(policy);
    policyListeners.add(fn);
    return () => {
      policyListeners.delete(fn);
    };
  }, []);
  return snap;
}

/** Power-save right now: the saver is enabled and the battery is
 *  low and not charging. False whenever the battery is unknown —
 *  never guessed. */
export function isPowerSave(): boolean {
  return (
    policy.batterySaver &&
    batteryState !== null &&
    !batteryState.charging &&
    batteryState.level <= 0.2
  );
}

export function usePowerSave(): boolean {
  const bat = useBatteryState();
  const pol = usePowerPolicy();
  return (
    pol.batterySaver && bat !== null && !bat.charging && bat.level <= 0.2
  );
}

/* ------------------------------------------------------------------ */
/* Window visibility (published by the window manager)                 */
/* ------------------------------------------------------------------ */

/** Apps that must never be suspended: their whole point is to
 *  keep running (VMs, the proxied browser, remote desktop). */
export const SUSPEND_EXEMPT_APP_IDS: ReadonlySet<string> = new Set([
  "linux",
  "android",
  "browser",
  "remote",
  "emulator",
]);

export function isSuspendExempt(appId: string): boolean {
  return SUSPEND_EXEMPT_APP_IDS.has(appId);
}

export type WindowVisState = "visible" | "minimized" | "otherdesk";

export interface WindowVisEntry {
  id: string;
  appId: string;
  state: WindowVisState;
}

let winEntries: WindowVisEntry[] = [];
let winSignature = "";
let pageVisible = typeof document === "undefined" || document.visibilityState !== "hidden";

const visListeners = new Set<() => void>();
const appVisListeners = new Map<string, Set<() => void>>();

function emitVisibility(): void {
  visListeners.forEach((fn) => fn());
  appVisListeners.forEach((set) => set.forEach((fn) => fn()));
}

/** Called by WindowManagerProvider whenever the window list, the
 *  active desk or minimization changes. Cheap: identical snapshots
 *  are dropped by signature. */
export function publishWindowVisibility(entries: WindowVisEntry[]): void {
  const sig = entries.map((e) => `${e.id}:${e.appId}:${e.state}`).join("|");
  if (sig === winSignature) return;
  winSignature = sig;
  winEntries = entries;
  emitVisibility();
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    const v = document.visibilityState !== "hidden";
    if (v === pageVisible) return;
    pageVisible = v;
    emitVisibility();
  });
}

/** Is the page tab itself visible? */
export function isPageVisible(): boolean {
  return pageVisible;
}

/** Raw visibility of an app's windows, ignoring policy: true when
 *  at least one of its windows is on the active desk, not
 *  minimized, and the tab is visible. An app with NO window open
 *  counts as not visible. */
export function appWindowsVisible(appId: string): boolean {
  if (!pageVisible) return false;
  return winEntries.some((e) => e.appId === appId && e.state === "visible");
}

export function appHasWindow(appId: string): boolean {
  return winEntries.some((e) => e.appId === appId);
}

/**
 * The opt-in signal: should this app keep running its timers?
 * True when the policy is off, when the app is exempt, or when
 * one of its windows is actually visible. Apps with no window
 * (desktop widgets etc.) always run.
 */
export function isAppEffectivelyVisible(appId: string): boolean {
  if (!policy.suspendHidden) return true;
  if (isSuspendExempt(appId)) return true;
  if (!appHasWindow(appId)) return true;
  return appWindowsVisible(appId);
}

/** Suspended right now: has a window, is not exempt, the policy
 *  allows suspension, and no window is visible. */
export function isAppSuspended(appId: string): boolean {
  if (!policy.suspendHidden) return false;
  if (isSuspendExempt(appId)) return false;
  if (!appHasWindow(appId)) return false;
  return !appWindowsVisible(appId);
}

export function subscribeAppVisibility(appId: string, fn: () => void): () => void {
  let set = appVisListeners.get(appId);
  if (!set) {
    set = new Set();
    appVisListeners.set(appId, set);
  }
  set.add(fn);
  return () => {
    set.delete(fn);
  };
}

/** React hook: the opt-in visibility signal for one app. */
export function useAppVisible(appId: string): boolean {
  const [visible, setVisible] = useState(() => isAppEffectivelyVisible(appId));
  useEffect(() => {
    const fn = () => setVisible(isAppEffectivelyVisible(appId));
    fn();
    return subscribeAppVisibility(appId, fn);
  }, [appId]);
  return visible;
}

/** Snapshot for the task manager / settings: every open window
 *  with its visibility state and suspension verdict. */
export interface VisibilitySnapshot {
  windows: { id: string; appId: string; state: WindowVisState | "tabhidden"; suspended: boolean; exempt: boolean }[];
  suspendedCount: number;
  pageVisible: boolean;
}

export function getVisibilitySnapshot(): VisibilitySnapshot {
  const windows = winEntries.map((e) => ({
    id: e.id,
    appId: e.appId,
    state: (!pageVisible ? "tabhidden" : e.state) as VisibilitySnapshot["windows"][number]["state"],
    suspended: isAppSuspended(e.appId),
    exempt: isSuspendExempt(e.appId),
  }));
  return {
    windows,
    suspendedCount: windows.filter((w) => w.suspended).length,
    pageVisible,
  };
}

export function useVisibilitySnapshot(): VisibilitySnapshot {
  const [snap, setSnap] = useState<VisibilitySnapshot>(() => getVisibilitySnapshot());
  useEffect(() => {
    const fn = () => setSnap(getVisibilitySnapshot());
    visListeners.add(fn);
    fn();
    return () => {
      visListeners.delete(fn);
    };
  }, []);
  return snap;
}
