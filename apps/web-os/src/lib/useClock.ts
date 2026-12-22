import { useEffect, useState } from "react";

/**
 * Shared wall clock for the shell (PhoneShell status bar, Taskbar,
 * LockScreen). Ticks aligned to second boundaries and resyncs the
 * moment the page becomes visible / focused again.
 *
 * Why not a plain setInterval: background tabs (especially Android
 * Chrome) throttle timers hard, so a 15s interval can fire a full
 * minute late after the user returns — the phone's own clock said
 * 15:40 while Web OS still showed 15:39 (user feedback
 * 2026-11-27, fb/1795761634007-0861ml7a). The displayed value
 * itself comes from the device clock (Date), so it is never
 * "wrong" — only stale. The resync on visibilitychange/focus
 * closes that gap, and the boundary alignment makes the minute
 * flip when the real one does.
 */
export function useClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: number | undefined;
    const schedule = () => {
      // Next tick just past the next second boundary.
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 10);
    };
    const tick = () => {
      setNow(new Date());
      schedule();
    };
    const resync = () => {
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(timer);
      tick();
    };
    schedule();
    document.addEventListener("visibilitychange", resync);
    window.addEventListener("focus", resync);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", resync);
      window.removeEventListener("focus", resync);
    };
  }, []);
  return now;
}
