import { rawGetItem, rawSetItem } from "./users";

/**
 * First-visit guided tour (2026-12-28): a lightweight 3-step,
 * ~30-second highlight walkthrough shown once per device on first
 * desktop visit (skippable). Settings → デザイン has a "もう一度見る"
 * button that re-opens it via GUIDED_TOUR_EVENT.
 *
 * The completion flag is device-level ("webos.sys." prefix) so every
 * new user profile does not see the tour again on the same device.
 */

const KEY = "webos.sys.guidedTour.v1";
export const GUIDED_TOUR_EVENT = "webos-guided-tour-request";

export function isGuidedTourDone(): boolean {
  try {
    return rawGetItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function markGuidedTourDone(): void {
  try {
    rawSetItem(KEY, "1");
  } catch {
    /* ignore */
  }
}

export function needsGuidedTour(): boolean {
  return !isGuidedTourDone();
}

export function requestGuidedTour(): void {
  try {
    window.dispatchEvent(new CustomEvent(GUIDED_TOUR_EVENT));
  } catch {
    /* ignore */
  }
}
