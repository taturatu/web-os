import { useEffect, useState } from "react";

/**
 * PWA install plumbing: captures `beforeinstallprompt` (which the browser
 * only fires when the app meets installability criteria) so the Settings
 * app / Start menu can offer an "アプリとしてインストール" button.
 */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
function notify() {
  listeners.forEach((fn) => fn());
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    deferred = null;
    notify();
  });
}

export type InstallState = "installed" | "available" | "unavailable";

export function getInstallState(): InstallState {
  if (
    installed ||
    (typeof window !== "undefined" &&
      (window.matchMedia("(display-mode: standalone)").matches ||
        (window.navigator as Navigator & { standalone?: boolean }).standalone))
  ) {
    return "installed";
  }
  return deferred ? "available" : "unavailable";
}

export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  if (!deferred) return "unavailable";
  await deferred.prompt();
  const choice = await deferred.userChoice;
  deferred = null;
  notify();
  return choice.outcome;
}

export function useInstallState(): InstallState {
  const [state, setState] = useState<InstallState>(() => getInstallState());
  useEffect(() => {
    const fn = () => setState(getInstallState());
    listeners.add(fn);
    fn();
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return state;
}
