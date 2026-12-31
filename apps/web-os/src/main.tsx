import "./lib/users";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { installDomGuard } from "./lib/domGuard";
import { initLang } from "./lib/i18n";
import "./lib/i18n/common";
import "./lib/i18n/shell";

// Protect React from browser-translation DOM rewrites (white-screen bug)
// and apply the saved language to <html lang/dir> before first render.
installDomGuard();
initLang();
import { initCloudSync } from "./lib/cloudSync";
import { initSwUpdates } from "./lib/swUpdate";
import { initChunkRecovery } from "./lib/chunkRecovery";
import { initErrorReporting } from "./lib/errorReporting";
import { initActivityAnalytics } from "./lib/activityAnalytics";
import { checkFeedbackReplies } from "./lib/feedbackReplies";
import { initAppUpdates } from "./lib/appUpdates";
import { initUpdatePrompt } from "./lib/updatePrompt";
import { runSafeModeCleanupIfRequested } from "./lib/safeMode";
import { captureDeepLink } from "./lib/deepLink";
import { captureShareRef } from "./lib/shareRewards";
import { captureRoomFromUrl } from "./lib/roomSync";

// Build marker (also forces a fresh bundle hash when a Pages asset-store
// entry has to be superseded): 2026-11-26 whatsnew-window-offline1
console.info("web-os build: 2026-11-26 whatsnew-window-offline1");
import App from "./App";
import "./index.css";
import "./lib/pwa";

// Safe-mode escape hatch (Wave 7): with `?safe=1`, the Service
// Worker registrations and Cache Storage caches are cleared
// BEFORE any init below can re-register the SW or read a cache,
// and only then does the normal startup run. Without the
// parameter the cleanup is a no-op and this sequence is exactly
// the historical one (the async wrapper only defers it by a
// microtask). User data (localStorage / IndexedDB) is never
// touched by the cleanup.
void (async () => {
  await runSafeModeCleanupIfRequested();

  // Deep links (Wave 7, lib/deepLink): capture ?theme / ?app /
  // ?demo into session storage and strip them from the URL before
  // the shell renders. The shell applies the theme at boot and the
  // desktop opens the app after OOBE / unlock. (?demo=1 itself is
  // acted on even earlier — lib/users reads it at module init to
  // start the guest session.)
  captureDeepLink();
  // Share-reward invite (?ref=...) and room code (?room=...) capture.
  captureShareRef();
  captureRoomFromUrl();

  initCloudSync();
  initSwUpdates();
  initChunkRecovery();
  initErrorReporting();
  initActivityAnalytics();
  initAppUpdates();
  initUpdatePrompt();
  // Owner replies to this device's feedback/ratings arrive as OS
  // notifications (lib/feedbackReplies); checked once, shortly
  // after boot so it never competes with startup.
  window.setTimeout(() => {
    void checkFeedbackReplies();
  }, 5000);

  // Idle prestage of the proxy stack (gate PoW + Wisp probe +
  // transport/WASM init) so the first browser open does not pay
  // the whole serial initialization. Dynamic import keeps this
  // module out of the boot path; prestage itself waits for idle.
  window.setTimeout(() => {
    void import("./lib/proxy")
      .then((m) => m.prestageProxy())
      .catch(() => undefined);
  }, 3000);

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
})();
