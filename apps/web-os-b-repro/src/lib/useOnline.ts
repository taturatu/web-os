import { useEffect, useState } from "react";

/**
 * Online/offline state for the shell. Module-level so every consumer
 * (store, prompt logic, …) sees the same value; driven by the
 * browser's online/offline events, seeded from navigator.onLine.
 */

let online = typeof navigator !== "undefined" ? navigator.onLine : true;
const listeners = new Set<() => void>();
let wired = false;

function emit(): void {
  for (const fn of listeners) fn();
}

function wire(): void {
  if (wired || typeof window === "undefined") return;
  wired = true;
  window.addEventListener("online", () => {
    online = true;
    emit();
  });
  window.addEventListener("offline", () => {
    online = false;
    emit();
  });
}

export function isOnlineNow(): boolean {
  wire();
  return online;
}

export function useOnlineStatus(): boolean {
  const [value, setValue] = useState<boolean>(() => isOnlineNow());
  useEffect(() => {
    wire();
    const fn = () => setValue(online);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return value;
}
