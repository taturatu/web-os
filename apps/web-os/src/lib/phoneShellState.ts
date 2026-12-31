import { useEffect, useState } from "react";

/**
 * Smartphone-shell state (2026-12-31, M-2 handson fix).
 *
 * On the phone shell an opened app is a full-screen layer over the
 * same window manager — the fixed corner widgets rendered by the
 * desktop wrapper (QuickDock, the quick-rating card) sit ABOVE it and
 * covered the app's own bottom buttons (設定の永続化ボタン・開発者カード
 * 最下行・応援本文). PhoneShell publishes whether the phone shell is
 * mounted and whether a full-screen app is currently in front (in app
 * view, not on the home screen); those widgets hide while it is.
 *
 * A tiny module store (no React context) so the desktop wrapper's
 * widgets can read it without threading props through PhoneShell.
 */
let inApp = false;
let active = false;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* a listener must never break the shell */
    }
  });
}

export function setPhoneShellActive(v: boolean): void {
  if (active === v) return;
  active = v;
  emit();
}

export function setPhoneShellInApp(v: boolean): void {
  if (inApp === v) return;
  inApp = v;
  emit();
}

export function isPhoneShellActive(): boolean {
  return active;
}

export function isPhoneShellInApp(): boolean {
  return inApp;
}

function useStore<T>(read: () => T): T {
  const [v, setV] = useState<T>(() => read());
  useEffect(() => {
    const fn = () => setV(read());
    listeners.add(fn);
    // Re-read after subscribing (a change between render and effect).
    setV(read());
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return v;
}

export function usePhoneShellActive(): boolean {
  return useStore(isPhoneShellActive);
}

export function usePhoneShellInApp(): boolean {
  return useStore(isPhoneShellInApp);
}
