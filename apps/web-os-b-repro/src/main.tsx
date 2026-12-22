import "./lib/users";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { initSwUpdates } from "./lib/swUpdate";
import { initChunkRecovery } from "./lib/chunkRecovery";
import { initAppUpdates } from "./lib/appUpdates";
import { initUpdatePrompt } from "./lib/updatePrompt";

// Build marker (also forces a fresh bundle hash when a Pages asset-store
// entry has to be superseded): 2026-11-26 whatsnew-window-offline1
console.info("web-os build: 2026-11-26 whatsnew-window-offline1");
import App from "./App";
import "./index.css";
import "./lib/pwa";

initSwUpdates();
initChunkRecovery();
initAppUpdates();
initUpdatePrompt();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
