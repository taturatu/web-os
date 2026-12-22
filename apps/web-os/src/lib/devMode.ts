/**
 * Developer mode (2026-11-29, owner request).
 *
 * By default the OS never shows how it works under the hood: no
 * route / circuit labels, no data-source names, no diagnostics
 * panels and no raw error text. Failures surface as one short,
 * plain-language note instead. Developer mode brings all of that
 * detail back.
 *
 * Rules:
 *  - It can only be switched on from the Settings app of the MAIN
 *    build (web-os-8z3.pages.dev). The other flavors do not get the
 *    input at all, and `isDevMode()` hard-gates on IS_MAIN_FLAVOR so
 *    a stray localStorage flag can never unlock details elsewhere.
 *  - The password is checked against its SHA-256 hash only; the
 *    password itself is never stored in the codebase.
 *  - The on/off state persists in localStorage (per device), so it
 *    survives reloads without re-entering the password.
 *
 * Node-context safety: vite.config.ts loads parts of the tree in
 * Node, so every storage / crypto access below is guarded and the
 * module performs no DOM work at import time.
 */
import { useSyncExternalStore } from "react";
import { IS_MAIN_FLAVOR } from "./flavor";

const STORAGE_KEY = "webos.devMode.v1";

/** SHA-256 (hex) of the developer-mode password. */
const DEV_PASSWORD_SHA256 =
  "3e590adf9bea65a8dc58e1f62c4c70bc94031d71a2c35d4284abd3530c56902f";

const listeners = new Set<() => void>();

function readFlag(): boolean {
  try {
    return (
      typeof localStorage !== "undefined" &&
      localStorage.getItem(STORAGE_KEY) === "1"
    );
  } catch {
    return false;
  }
}

let flag = readFlag();

function notify(): void {
  for (const l of [...listeners]) l();
}

/**
 * True when developer details may be shown: main build only, with
 * the mode switched on on this device. Every "show the mechanism"
 * surface in the apps keys off this (directly or via useDevMode).
 */
export function isDevMode(): boolean {
  return IS_MAIN_FLAVOR && flag;
}

/** React binding for isDevMode(); re-renders on toggle. */
export function useDevMode(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => isDevMode(),
    () => false,
  );
}

export function setDevMode(on: boolean): void {
  flag = on;
  try {
    localStorage.setItem(STORAGE_KEY, on ? "1" : "0");
  } catch {
    /* storage unavailable — the in-memory flag still applies */
  }
  notify();
}

/**
 * Check a candidate password against the stored SHA-256 hash and,
 * on a match, switch developer mode on. Returns whether it matched.
 */
export async function tryEnableDevMode(password: string): Promise<boolean> {
  try {
    const data = new TextEncoder().encode(password);
    const digest = await crypto.subtle.digest("SHA-256", data);
    const hex = [...new Uint8Array(digest)]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    let diff = hex.length ^ DEV_PASSWORD_SHA256.length;
    for (let i = 0; i < hex.length; i++) {
      diff |= hex.charCodeAt(i) ^ DEV_PASSWORD_SHA256.charCodeAt(i);
    }
    if (diff !== 0) return false;
    setDevMode(true);
    return true;
  } catch {
    return false;
  }
}
