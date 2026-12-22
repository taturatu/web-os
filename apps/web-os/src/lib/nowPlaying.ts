/**
 * Now-playing / mini player bus (review #9, entertainment priority
 * 2026-12-13).
 *
 * Apps that produce ongoing output (the Music app's audio, the
 * Pomodoro timer) publish their state here; the shell's MiniPlayer
 * renders it as a compact bar — a floating pill above the taskbar
 * on desktop themes, a Dynamic-Island-style black pill at the top
 * on the iPhone/iPad themes. Transport commands travel back over a
 * window event the owning app listens for, so the mini player
 * never touches the app's internals directly.
 */
import { useEffect, useState } from "react";

export interface NowPlaying {
  appId: string;
  kind: "music" | "timer";
  title: string;
  subtitle?: string;
  playing: boolean;
  /** Timer kind only: seconds remaining (display). */
  remainingSec?: number;
}

export const NOW_PLAYING_CMD_EVENT = "webos-nowplaying-cmd";

let current: NowPlaying | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((fn) => fn());
}

export function publishNowPlaying(next: NowPlaying | null): void {
  // A publisher may only clear/replace its own entry.
  if (next === null && current === null) return;
  current = next;
  emit();
}

export function clearNowPlaying(appId: string): void {
  if (current?.appId === appId) {
    current = null;
    emit();
  }
}

export function useNowPlaying(): NowPlaying | null {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((x) => x + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return current;
}

export type NowPlayingCommand = "toggle" | "stop";

export function sendNowPlayingCommand(appId: string, action: NowPlayingCommand): void {
  window.dispatchEvent(
    new CustomEvent(NOW_PLAYING_CMD_EVENT, { detail: { appId, action } }),
  );
}

/** Subscribe an owning app to commands addressed to it. */
export function onNowPlayingCommand(
  appId: string,
  handler: (action: NowPlayingCommand) => void,
): () => void {
  const fn = (e: Event) => {
    const d = (e as CustomEvent<{ appId: string; action: NowPlayingCommand }>).detail;
    if (d && d.appId === appId) handler(d.action);
  };
  window.addEventListener(NOW_PLAYING_CMD_EVENT, fn);
  return () => window.removeEventListener(NOW_PLAYING_CMD_EVENT, fn);
}
