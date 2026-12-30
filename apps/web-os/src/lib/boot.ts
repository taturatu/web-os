import { getSettings } from "./settings";
import { getActiveUser, isUnlockedForSession } from "./users";
import { loadInstalledApps } from "./installedApps";
import { bootManifestCheck, latestManifest } from "./appUpdates";
import { refreshStorageInfo } from "./storagePersist";
import { trackBootOutcome } from "./activityAnalytics";

/**
 * Real boot sequence (2026-11-28, user request: 「起動画面は、ガチの
 * 起動中にして」).
 *
 * Until now the splash played a fixed ~10 s animation whose steps
 * were fiction. The splash is now driven by the work the shell
 * actually performs while starting:
 *
 *   core     — first frame of the shell is on screen
 *   settings — OS settings restored (lib/settings)
 *   session  — user registry + session unlock state restored
 *   apps     — installed-app records + manifest history restored
 *   storage  — storage persistence / quota state read
 *   cache    — service worker registration is active (offline shell)
 *   network  — first app-manifest check (update state) over the wire
 *   desktop  — the gate screen (desktop / lock / setup) has mounted
 *
 * Steps run in order. A step that exceeds its budget (or fails) is
 * marked "deferred" and boot CONTINUES — a slow network must not
 * hold the desktop hostage; the underlying work keeps running in
 * the background under its own module's rules (e.g. lib/appUpdates
 * keeps polling). The sequence therefore takes as long as the real
 * work takes: fast on a warm device, longer on a cold one.
 *
 * A short minimum display (MIN_BOOT_MS) keeps the logo legible on
 * very fast devices; it is a floor, not a target — nothing waits
 * once the real steps are done past it.
 */

export type BootStepStatus = "pending" | "active" | "done" | "deferred";

export interface BootStepState {
  id: string;
  /** Japanese source string, rendered through t() by the splash. */
  label: string;
  status: BootStepStatus;
}

interface BootStepDef {
  id: string;
  label: string;
  timeoutMs: number;
  run: () => Promise<void> | void;
}

const MIN_BOOT_MS = 1000;

const nextFrame = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()));

let shellReadyResolve: (() => void) | null = null;
const shellReady = new Promise<void>((resolve) => {
  shellReadyResolve = resolve;
});

/** Called by the gate screens (Desktop / LockScreen / SetupWizard)
 *  from their mount effect: the shell is really on screen now. */
export function signalShellReady(): void {
  if (shellReadyResolve) {
    shellReadyResolve();
    shellReadyResolve = null;
  }
}

const STEP_DEFS: BootStepDef[] = [
  {
    id: "core",
    label: "システムを起動しています…",
    timeoutMs: 3000,
    run: () => nextFrame(),
  },
  {
    id: "settings",
    label: "設定を復元しています…",
    timeoutMs: 3000,
    run: () => {
      getSettings();
    },
  },
  {
    id: "session",
    label: "ユーザー情報を確認しています…",
    timeoutMs: 3000,
    run: () => {
      getActiveUser();
      isUnlockedForSession();
    },
  },
  {
    id: "apps",
    label: "アプリを読み込み中…",
    timeoutMs: 3000,
    run: () => {
      loadInstalledApps();
      latestManifest();
    },
  },
  {
    id: "storage",
    label: "ストレージを確認しています…",
    timeoutMs: 2000,
    run: async () => {
      await refreshStorageInfo();
    },
  },
  {
    id: "cache",
    label: "オフラインキャッシュを確認しています…",
    timeoutMs: 2500,
    run: async () => {
      if (!("serviceWorker" in navigator)) return;
      await navigator.serviceWorker.ready;
    },
  },
  {
    id: "network",
    label: "ネットワークを準備中…",
    timeoutMs: 3500,
    run: async () => {
      if (!navigator.onLine) throw new Error("offline");
      await bootManifestCheck();
    },
  },
  {
    id: "desktop",
    label: "デスクトップを構築中…",
    timeoutMs: 5000,
    run: () => shellReady,
  },
];

let steps: BootStepState[] = STEP_DEFS.map((d) => ({
  id: d.id,
  label: d.label,
  status: "pending" as BootStepStatus,
}));
let startedAt = 0;
let bootReported = false;

/** 2026-12-30 analytics gaps: report the boot outcome once (anonymous):
 *  whether every step settled and which stage(s) were deferred. */
function reportBootOutcome(): void {
  if (bootReported) return;
  bootReported = true;
  try {
    const deferred = steps.filter((s) => s.status === "deferred").map((s) => s.id);
    const ms = startedAt > 0 ? Math.max(0, Math.round(performance.now() - startedAt)) : undefined;
    trackBootOutcome({
      ok: deferred.length === 0,
      stages: deferred,
      ...(deferred[0] ? { stage: deferred[0] } : {}),
      ...(ms !== undefined ? { ms } : {}),
    });
  } catch {
    /* analytics must never break boot */
  }
}
let sequencePromise: { readyForGate: Promise<void>; complete: Promise<void> } | null = null;
let forceResolve: (() => void) | null = null;

const listeners = new Set<() => void>();
function emit(): void {
  for (const fn of listeners) fn();
}

export function getBootSteps(): BootStepState[] {
  return steps;
}

export function subscribeBoot(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Completed fraction in [0, 1]; deferred counts as completed (boot
 *  does not wait for it any longer). */
export function bootProgress(): number {
  if (steps.length === 0) return 1;
  const done = steps.filter((s) => s.status === "done" || s.status === "deferred").length;
  return done / steps.length;
}

function setStatus(id: string, status: BootStepStatus): void {
  steps = steps.map((s) => (s.id === id ? { ...s, status } : s));
  emit();
}

async function runStep(def: BootStepDef): Promise<void> {
  setStatus(def.id, "active");
  let timer: number | undefined;
  try {
    await Promise.race([
      Promise.resolve().then(() => def.run()),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error("boot step timeout")), def.timeoutMs);
      }),
    ]);
    setStatus(def.id, "done");
  } catch {
    // Timed out or failed: the work continues in the background
    // under its own module; boot moves on.
    setStatus(def.id, "deferred");
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

/**
 * Start the boot sequence (idempotent). `readyForGate` resolves
 * when every step except the final "desktop" step has settled —
 * the shell may then mount the gate screen underneath the splash.
 * `complete` resolves when the desktop step settles too (plus the
 * minimum display floor).
 */
export function startBootSequence(): { readyForGate: Promise<void>; complete: Promise<void> } {
  if (sequencePromise) return sequencePromise;
  startedAt = performance.now();
  let gateResolve: () => void = () => {};
  let completeResolve: () => void = () => {};
  const readyForGate = new Promise<void>((r) => (gateResolve = r));
  const complete = new Promise<void>((r) => (completeResolve = r));
  forceResolve = () => {
    gateResolve();
    completeResolve();
  };
  void (async () => {
    const main = STEP_DEFS.slice(0, -1);
    const last = STEP_DEFS[STEP_DEFS.length - 1];
    for (const def of main) await runStep(def);
    gateResolve();
    await runStep(last);
    const elapsed = performance.now() - startedAt;
    if (elapsed < MIN_BOOT_MS) {
      await new Promise((r) => setTimeout(r, MIN_BOOT_MS - elapsed));
    }
    reportBootOutcome();
    completeResolve();
  })();
  sequencePromise = { readyForGate, complete };
  return sequencePromise;
}

/** Safety net only (App.tsx hard failsafe): settle everything now
 *  and mark unsettled steps deferred, so a wedged step can never
 *  trap the user on the splash forever. */
export function forceBootComplete(): void {
  steps = steps.map((s) =>
    s.status === "pending" || s.status === "active"
      ? { ...s, status: "deferred" as BootStepStatus }
      : s,
  );
  reportBootOutcome();
  emit();
  signalShellReady();
  if (forceResolve) forceResolve();
}
