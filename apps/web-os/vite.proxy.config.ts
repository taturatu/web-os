import { cpSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { gateManualChunks, gateObfuscatePlugin } from "./gate-obfuscate.mjs";

// Standalone build for the proxy host page (origin isolation,
// 2026-11-27). The output (dist-proxy/) is deployed to the dedicated
// Pages project "md6txy9qhkk6ygsna74zkik6s" (https://md6txy9qhkk6ygsna74zkik6s.pages.dev) —
// never mixed into the shell builds. It shares the app's public/
// directory (Ultraviolet, Bare-Mux, transports, sw.js) so the proxy
// stack is byte-identical to the one the shell used to host; the
// deploy script prunes the parts the proxy origin does not need
// (images, v86) and swaps in proxy-host.headers as _headers.

const appDir = path.dirname(fileURLToPath(import.meta.url));

/**
 * Copies the unkernel runtime assets (linux-assets/, prepared by
 * scripts/prepare-linux-assets.mjs) into dist-proxy/linux/. They are
 * served ONLY by this origin: the shell builds must not carry the
 * ~95 MB of kernel + distro images. The .cache subdirectory (the
 * pristine release images the parts were split from) is excluded.
 */
function linuxAssetsPlugin(): Plugin {
  return {
    name: "webos-linux-assets",
    apply: "build",
    closeBundle() {
      const src = path.join(appDir, "linux-assets");
      if (!existsSync(path.join(src, "unkernel.wasm"))) {
        throw new Error(
          "linux-assets/ is missing — run `node scripts/prepare-linux-assets.mjs` first",
        );
      }
      cpSync(src, path.join(appDir, "dist-proxy", "linux"), {
        recursive: true,
        filter: (p) => !p.includes(`${path.sep}.cache`),
      });
    },
  };
}

export default defineConfig({
  plugins: [gateObfuscatePlugin(), linuxAssetsPlugin()],
  build: {
    target: "es2022",
    outDir: "dist-proxy",
    emptyOutDir: true,
    chunkSizeWarningLimit: 4096,
    rollupOptions: {
      input: { "proxy-host": "proxy-host.html", "linux-host": "linux-host.html" },
      output: {
        // Same gate-module split as the shell builds: the host
        // mints its own gate tokens, so its copy of the issuance
        // module is obfuscated identically.
        manualChunks: gateManualChunks,
      },
    },
  },
});
