import { defineConfig, mergeConfig, type Plugin } from "vite";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import baseConfig from "./vite.config";

/**
 * Lite flavor build (2026-11-28, user request): a separate edition
 * for low-spec devices / slow networks, deployed to its own Pages
 * project (ty0sz5mlwa3s6402p1shyuqtq.pages.dev) from dist-lite. Built with
 * VITE_FLAVOR=lite (deploy-lite.sh), which gates the catalogue and
 * default-install differences in src (lib/flavor.ts IS_LITE_FLAVOR).
 *
 * This config layers the lite-only build differences on top of the
 * base config WITHOUT touching the base build:
 *
 *  1. Bundle stubs — the heavyweight bundled apps (Linux / Dev
 *     Studio / Music Studio) are aliased to a tiny stub component,
 *     so their code and their unique dependencies (xterm, the v86
 *     loader, their i18n dictionaries) never enter the lite bundle.
 *     They are catalogue-excluded in this flavor, so the stub is
 *     never rendered. Scratch stays a real (small) component import
 *     but is likewise catalogue-excluded.
 *  2. Asset pruning — the v86 payload is removed from the output:
 *     images/ (the 56 MB Alpine ISO chunks) and v86/ (the 4 MB
 *     emulator runtime). app-manifest.json's downloadable file list
 *     is rewritten to match, so the background offline download set
 *     shrinks by the same amount.
 *  3. Identity — the PWA manifest name and the page title become
 *     "Web OS Lite" so an installed lite edition is distinguishable
 *     from the normal one on a device.
 *
 * The prune plugin's closeBundle runs AFTER the base release
 * plugin's (plugin array order), i.e. after app-manifest.json has
 * been generated and the retention merge has run.
 */

const STUB = fileURLToPath(new URL("./src/apps/LiteStubApp.tsx", import.meta.url));

function litePrunePlugin(): Plugin {
  let outDir = "";
  return {
    name: "webos-lite-prune",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      if (!outDir) return;

      /* ---- prune the v86 payload ---- */
      for (const dir of ["images", "v86"]) {
        const target = join(outDir, dir);
        if (existsSync(target)) rmSync(target, { recursive: true, force: true });
      }

      /* ---- keep app-manifest.json's file list truthful ---- */
      const manifestPath = join(outDir, "app-manifest.json");
      if (existsSync(manifestPath)) {
        try {
          const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
            files?: string[];
            flavor?: string;
          };
          if (Array.isArray(manifest.files)) {
            manifest.files = manifest.files.filter(
              (f) => !f.startsWith("images/") && !f.startsWith("v86/"),
            );
          }
          manifest.flavor = "lite";
          writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
        } catch (err) {
          console.warn("[webos-lite] app-manifest.json rewrite failed:", err);
        }
      }

      /* ---- lite identity: PWA manifest + page title ---- */
      const pwaPath = join(outDir, "manifest.webmanifest");
      if (existsSync(pwaPath)) {
        try {
          const pwa = JSON.parse(readFileSync(pwaPath, "utf8")) as Record<string, unknown>;
          pwa.name = "Web OS Lite";
          pwa.short_name = "Web OS Lite";
          if (typeof pwa.description === "string") {
            pwa.description = pwa.description + "（軽量版）";
          }
          writeFileSync(pwaPath, JSON.stringify(pwa, null, 1));
        } catch (err) {
          console.warn("[webos-lite] manifest.webmanifest rewrite failed:", err);
        }
      }
      const indexPath = join(outDir, "index.html");
      if (existsSync(indexPath)) {
        const html = readFileSync(indexPath, "utf8")
          .replace("<title>Web OS</title>", "<title>Web OS Lite</title>")
          .replace(
            'name="apple-mobile-web-app-title" content="Web OS"',
            'name="apple-mobile-web-app-title" content="Web OS Lite"',
          );
        writeFileSync(indexPath, html);
      }
    },
  };
}

export default defineConfig(
  mergeConfig(baseConfig as Record<string, unknown>, {
    resolve: {
      alias: [
        {
          find: /^\.\.\/apps\/(LinuxApp|AndroidApp|DevStudioApp|MusicStudioApp)$/,
          replacement: STUB,
        },
      ],
    },
    build: {
      outDir: "dist-lite",
    },
    plugins: [litePrunePlugin()],
  }),
);
