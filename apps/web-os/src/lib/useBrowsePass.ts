import { useEffect, useState } from "react";
import {
  BROWSE_PASS_CHANGED_EVENT,
  BROWSE_PASS_STORAGE_KEY,
  getBrowsePassRemainingMs,
  isBrowsePassActive,
  loadBrowsePass,
  type BrowsePassState,
} from "./browsePass";

export interface BrowsePassView {
  state: BrowsePassState;
  active: boolean;
  remainingMs: number;
}

/**
 * React view of the device-level browsing pass. Re-reads on the
 * module's own change event, on cross-tab storage events (the ad-gate
 * redirect lands in another tab on the same origin) and on window
 * focus, so the gate lifts as soon as the pass is stored.
 */
export function useBrowsePass(): BrowsePassView {
  const [state, setState] = useState<BrowsePassState>(() => loadBrowsePass());
  useEffect(() => {
    const refresh = () =>
      setState((prev) => {
        const next = loadBrowsePass();
        return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
      });
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === BROWSE_PASS_STORAGE_KEY) refresh();
    };
    window.addEventListener(BROWSE_PASS_CHANGED_EVENT, refresh);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", refresh);
    refresh();
    return () => {
      window.removeEventListener(BROWSE_PASS_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const now = Date.now();
  const active = isBrowsePassActive(state, now);
  return {
    state,
    active,
    remainingMs: active ? getBrowsePassRemainingMs(state, now) : 0,
  };
}
