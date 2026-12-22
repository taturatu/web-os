import { defineConfig } from "vite";
import { gateManualChunks, gateObfuscatePlugin } from "./gate-obfuscate.mjs";

// Standalone build for the single-game proxy viewer
// (「浮気した夫に全部吐かせる」, 2026-12-11). The output
// (dist-uwaki/) is deployed to its own Pages project
// (934144ec86c3bfd60b6bb1c4f) by deploy-uwaki.sh. It shares the
// shell's gate issuance module (split into the pg chunk and
// obfuscated identically) so the page can mint its own gate
// session; public/ is NOT copied — this site serves nothing but
// its own page and bundle.
export default defineConfig({
  plugins: [gateObfuscatePlugin()],
  publicDir: false,
  build: {
    target: "es2022",
    outDir: "dist-uwaki",
    emptyOutDir: true,
    chunkSizeWarningLimit: 4096,
    rollupOptions: {
      input: { uwaki: "uwaki.html" },
      output: {
        manualChunks: gateManualChunks,
      },
    },
  },
});
