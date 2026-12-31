/**
 * Update plumbing: make a fresh deployment actually reach users who keep
 * Web OS open for a long time (or whose browser resumes a frozen tab),
 * without anyone having to clear site data.
 *
 * Two mechanisms:
 *  1. Register the UV service worker up-front — not only when the Browser
 *     app first initialises the proxy — with `updateViaCache: "none"`,
 *     and re-check it on the same cadence as (2). SW-side fixes (e.g. the
 *     hang guard) then roll out even for users who never open Browser.
 *  2. Poll the served index.html with `cache: "no-store"` and compare the
 *     hashed main-bundle file name against the one this page is running.
 *     A mismatch means a newer build is live; subscribers (UpdateToast)
 *     offer a one-tap reload. index.html is served no-cache and assets
 *     are content-hashed, so that reload reliably lands on the new build.
 *     Nothing is force-reloaded: the user taps the button when ready, so
 *     in-progress work inside open windows is never thrown away.
 *  3. Watch `controllerchange`: sw.js does skipWaiting + clients.claim,
 *     so a deployed SW fix takes control of open tabs immediately — the
 *     page then runs OLD page JS against a NEW service worker (new UV
 *     bundle, new fetch handlers), a mixed state that caused silent
 *     breakage before anyone noticed. When the controller is swapped
 *     mid-session, check at once and notify subscribers even if the
 *     main bundle name is unchanged (an SW-only deploy still mixes
 *     versions), so the update reliably reaches the open tab instead of
 *     waiting for the next poll tick.
 */

import { BASE_URL, withBase } from "./base";

type Listener = (bundle: string) => void;

const listeners = new Set<Listener>();
let latestBundle: string | null = null;
let dismissedBundle: string | null = null;

/** Subscribe to "a newer build is live". Fires immediately if already known. */
export function onUpdateAvailable(fn: Listener): () => void {
  listeners.add(fn);
  if (latestBundle && latestBundle !== dismissedBundle) fn(latestBundle);
  return () => {
    listeners.delete(fn);
  };
}

/** Stop offering the currently-known update for this session. */
export function dismissUpdate(): void {
  dismissedBundle = latestBundle;
}

function runningBundle(): string | null {
  const el = document.querySelector('script[src*="/assets/index-"]');
  const src = el?.getAttribute("src") || "";
  const m = src.match(/index-[^/"]+\.js/);
  return m ? m[0] : null;
}

/** True until this device has landed its first build (the landed
 *  marker lib/appUpdates maintains). On a first-ever landing there
 *  is no previous build, so a served/running mismatch cannot be a
 *  version change — it is a cold-boot artefact (HAR item 2/6,
 *  2026-12-17) and must not raise an update notice. */
function isFirstLanding(): boolean {
  try {
    return !localStorage.getItem("webos.lastLandedBuild");
  } catch {
    return false;
  }
}

async function checkOnce(
  reg: ServiceWorkerRegistration | null,
  opts: { controllerChange?: boolean } = {},
): Promise<void> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  if (reg) {
    try {
      await reg.update();
    } catch {
      /* offline etc. — next tick retries */
    }
  }
  try {
    // Canonical "/" instead of "/index.html" (HAR item 8): the
    // latter 308-redirects on Pages; the served HTML is identical.
    const res = await fetch(withBase("/"), { cache: "no-store" });
    if (!res.ok) return;
    const html = await res.text();
    const m = html.match(/assets\/(index-[^"]+\.js)/);
    if (!m) return;
    const served = m[1];
    const running = runningBundle();
    if (isFirstLanding()) return;
    if (running && served !== running && served !== dismissedBundle) {
      latestBundle = served;
      for (const fn of listeners) fn(served);
      return;
    }
    // Controller swapped mid-session but the page bundle is current:
    // an SW-only deploy (e.g. a sw.js / UV fix) still leaves this page
    // running against a service worker it was not built with. Offer
    // the reload once per served bundle, same as a bundle update.
    if (
      opts.controllerChange &&
      running &&
      served === running &&
      served !== dismissedBundle &&
      latestBundle !== served
    ) {
      latestBundle = served;
      for (const fn of listeners) fn(served);
    }
  } catch {
    /* offline — next tick retries */
  }
}

let started = false;

export function initSwUpdates(): void {
  if (started || typeof window === "undefined") return;
  started = true;

  let reg: ServiceWorkerRegistration | null = null;
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .register(withBase("/sw.js"), { scope: BASE_URL, updateViaCache: "none" })
      .then((r) => {
        reg = r;
      })
      .catch((err) => console.warn("early SW registration failed", err));

    // Mid-session controller swap = a new service worker just took
    // over this tab (skipWaiting + clients.claim in sw.js). Only treat
    // it as an update when the page already HAD a controller — the
    // first-ever claim at install time is not an update. Throttle:
    // a claim storm must not fetch index.html in a loop.
    const hadController = !!navigator.serviceWorker.controller;
    let lastControllerCheck = 0;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController) return;
      const now = Date.now();
      if (now - lastControllerCheck < 30000) return;
      lastControllerCheck = now;
      void checkOnce(reg, { controllerChange: true });
    });
  }

  // First check shortly after startup — but NOT on a first-ever
  // landing (HAR item 2): there is no previous build to compare
  // against, and the check used to misfire during cold boot. Then
  // on a 30-minute interval (thinned from 3 minutes, HAR item 6)
  // while the tab is visible and online, and whenever the user
  // comes back to the tab (throttled).
  if (!isFirstLanding()) {
    window.setTimeout(() => void checkOnce(reg), 15000);
  }
  window.setInterval(() => {
    if (document.visibilityState === "visible" && navigator.onLine) void checkOnce(reg);
  }, 1800000);
  let lastVisCheck = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    const now = Date.now();
    if (now - lastVisCheck < 30000) return;
    lastVisCheck = now;
    void checkOnce(reg);
  });
}
