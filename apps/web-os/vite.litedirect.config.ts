import { defineConfig, mergeConfig, type Plugin } from "vite";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import liteConfig from "./vite.lite.config";

/**
 * Lite Direct flavor build (2026-11-28, user request): a second
 * lite edition, deployed to its own Pages project
 * (i8simgsy86wsncnng61o2v8pj.pages.dev) from dist-lite-direct. Built with
 * VITE_FLAVOR=litedirect (deploy-lite-direct.sh).
 *
 * This is the Lite build with exactly two differences, both layered
 * on top of vite.lite.config.ts WITHOUT touching the lite build:
 *
 *  1. Output directory — dist-lite-direct instead of dist-lite, so
 *     the two lite editions never overwrite each other.
 *  2. Identity — the lite prune plugin (which runs first; plugin
 *     order is array order) stamps the output as "Web OS Lite";
 *     the plugin below restamps it as "Web OS Lite Direct" and
 *     records flavor "litedirect" in app-manifest.json, so the
 *     edition is distinguishable on a device and in update checks.
 *
 * Everything else — the bundle stubs, the v86 asset pruning, the
 * catalogue gating (lib/flavor.ts treats "litedirect" as a lite
 * flavor) — is inherited from the lite configuration unchanged.
 * The network-route difference lives in src (lib/wisp.ts /
 * lib/proxyBridge.ts), not in this config.
 */

function liteDirectIdentityPlugin(): Plugin {
  let outDir = "";
  return {
    name: "webos-lite-direct-identity",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      if (!outDir) return;

      const manifestPath = join(outDir, "app-manifest.json");
      if (existsSync(manifestPath)) {
        try {
          const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
            flavor?: string;
          };
          manifest.flavor = "litedirect";
          writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
        } catch (err) {
          console.warn("[webos-lite-direct] app-manifest.json rewrite failed:", err);
        }
      }

      const pwaPath = join(outDir, "manifest.webmanifest");
      if (existsSync(pwaPath)) {
        try {
          const pwa = JSON.parse(readFileSync(pwaPath, "utf8")) as Record<string, unknown>;
          pwa.name = "Web OS Lite Direct";
          pwa.short_name = "Web OS Lite Direct";
          writeFileSync(pwaPath, JSON.stringify(pwa, null, 1));
        } catch (err) {
          console.warn("[webos-lite-direct] manifest.webmanifest rewrite failed:", err);
        }
      }

      const indexPath = join(outDir, "index.html");
      if (existsSync(indexPath)) {
        const html = readFileSync(indexPath, "utf8")
          .replace("<title>Web OS Lite</title>", "<title>Web OS Lite Direct</title>")
          .replace(
            'name="apple-mobile-web-app-title" content="Web OS Lite"',
            'name="apple-mobile-web-app-title" content="Web OS Lite Direct"',
          );
        writeFileSync(indexPath, html);
      }
    },
  };
}

export default defineConfig(
  mergeConfig(liteConfig as Record<string, unknown>, {
    build: {
      outDir: "dist-lite-direct",
    },
    plugins: [liteDirectIdentityPlugin()],
  }),
);
