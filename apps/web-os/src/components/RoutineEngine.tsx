import { useEffect, useRef } from "react";
import { useWindowManager } from "../wm/WindowManager";
import { APPS, appTitle } from "../apps/registry";
import { applyMode, getModesState, type ModeAppLaunch } from "../lib/modes";
import { postNotification } from "../lib/notify";
import {
  startRoutineScheduler,
  subscribeRoutineRuns,
  type Routine,
  type RoutineRunCause,
} from "../lib/routines";
import { updateSettings, WALLPAPERS } from "../lib/settings";
import { t } from "../lib/i18n";

/**
 * Routine engine (2026-12-18, A-1): the shell-side executor for
 * lib/routines. Mounted once by the Desktop; it starts the
 * scheduler and runs each requested routine's steps in order,
 * using only the existing parts — the window manager for app
 * launches and desk switches, lib/modes for presets, the normal
 * settings path for wallpapers, lib/notify for notifications.
 *
 * App launches are staggered (700 ms, the startup-apps rhythm)
 * so a routine reads as one deliberate sweep, not a pile-up.
 */

const STEP_GAP_MS = 350;
const APP_STAGGER_MS = 700;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function useRoutineEngine(): void {
  const wm = useWindowManager();
  const wmRef = useRef(wm);
  wmRef.current = wm;
  const runningRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    startRoutineScheduler();
  }, []);

  useEffect(() => {
    const execute = async (routine: Routine, cause: RoutineRunCause) => {
      if (runningRef.current.has(routine.id)) return;
      runningRef.current.add(routine.id);
      try {
        const launch = (app: ModeAppLaunch) => {
          const m = wmRef.current;
          const existing = m.windows.find((w) => w.appId === app.appId);
          if (existing) m.taskbarActivate(existing.id);
          else m.openWindow(app.appId, app.title, app.icon);
        };
        const resolveApp = (appId: string): ModeAppLaunch | null => {
          const def = APPS.find((a) => a.id === appId);
          return def ? { appId: def.id, title: appTitle(def), icon: def.icon } : null;
        };
        let firstApp = true;
        for (const step of routine.steps) {
          switch (step.type) {
            case "openApp": {
              const target = resolveApp(step.appId);
              if (target) {
                if (!firstApp) await sleep(APP_STAGGER_MS);
                firstApp = false;
                launch(target);
              }
              break;
            }
            case "mode": {
              const preset = getModesState().presets.find((p) => p.id === step.presetId);
              if (preset) applyMode(preset, launch, resolveApp);
              break;
            }
            case "desk": {
              const m = wmRef.current;
              const desk = m.desks[step.deskIndex];
              if (desk && desk.id !== m.activeDeskId) m.switchDesk(desk.id);
              break;
            }
            case "wallpaper": {
              if (WALLPAPERS.some((w) => w.id === step.wallpaperId)) {
                updateSettings({ wallpaperId: step.wallpaperId });
              }
              break;
            }
            case "notify": {
              postNotification(
                t("ルーチン"),
                step.title || routine.name,
                step.body,
              );
              break;
            }
            case "wait": {
              await sleep(Math.min(300, Math.max(0, step.seconds)) * 1000);
              break;
            }
          }
          await sleep(STEP_GAP_MS);
        }
        if (cause === "schedule") {
          postNotification(
            t("ルーチン"),
            t("「{name}」を実行しました", { name: routine.name }),
            "",
          );
        }
      } finally {
        runningRef.current.delete(routine.id);
      }
    };
    return subscribeRoutineRuns((routine, cause) => {
      void execute(routine, cause);
    });
  }, []);
}
