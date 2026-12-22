import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, join, relative, sep } from "node:path";
import { APPS } from "./src/apps/registry";
import { DYNAMIC_APPS, appVersion } from "./src/apps/appVersions";
import { APP_PACK } from "./src/apps/packMap";
import { WHATS_NEW } from "./src/apps/whatsnew";

// COOP/COEP credentialless is required so that:
//  - crossOriginIsolated is available for v86's faster paths / SharedArrayBuffer
//  - cross-origin subresources used by the Ultraviolet proxy still load
//    (require-corp would break proxied content; credentialless is the
//    documented middle ground — same policy as public/_headers for Pages).
const isolationHeaders = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "credentialless",
  "Cross-Origin-Resource-Policy": "cross-origin",
};

/* ------------------------------------------------------------------
 * Release plumbing (2026-11-26): app-manifest.json + asset retention.
 *
 * app-manifest.json — written into every build output. It carries the
 * build id, every app's version (src/apps/appVersions.ts), the chunk
 * file of each dynamic pack (for the version-aware in-tab app loader,
 * lib/appUpdates.ts), and the What's New notes (src/apps/whatsnew.ts).
 * Running tabs poll it to learn about updates silently.
 *
 * Asset retention — measured root cause of "after an update some
 * apps won't open and the tab force-reloads": a tab running build N
 * lazy-loads pack chunks by build N's hashed names, but the NEXT
 * deployment no longer serves some of those names (Cloudflare Pages
 * falls back to index.html for missing asset paths, so the import
 * fails). To make old tabs immortal, every build output is merged
 * with the asset files of the previous builds (kept in
 * .retained/<outDir>/ next to the app): the new deployment therefore
 * serves the union of recent builds' assets, and a long-lived tab
 * can keep loading its own chunks forever. Retention window: the
 * last RETAIN_BUILDS builds; older files are pruned from the archive.
 * ------------------------------------------------------------------ */
const RETAIN_BUILDS = 6;

interface ViteManifestEntry {
  file: string;
  imports?: string[];
}

function webosReleasePlugin(): Plugin {
  let outDir = "";
  return {
    name: "webos-release",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    // closeBundle (not writeBundle): writeBundle can fire while other
    // chunks are still being flushed; closeBundle runs once, after the
    // whole output is on disk.
    closeBundle() {
      if (!outDir) return;
      const appRoot = process.cwd();
      const outAssets = join(outDir, "assets");
      if (!existsSync(outAssets)) return;

      // Snapshot THIS build's own asset files before any merging.
      const ownFiles = readdirSync(outAssets).filter((f) => f.endsWith(".js") || f.endsWith(".css"));

      /* ---- asset retention: restore previous builds' assets ---- */
      const archiveDir = join(appRoot, ".retained", basename(outDir));
      const archAssets = join(archiveDir, "assets");
      mkdirSync(archAssets, { recursive: true });
      for (const f of readdirSync(archAssets)) {
        const dest = join(outAssets, f);
        if (!existsSync(dest)) copyFileSync(join(archAssets, f), dest);
      }
      // Archive this build's files, then prune to the retention window.
      for (const f of ownFiles) {
        const src = join(outAssets, f);
        const dest = join(archAssets, f);
        if (!existsSync(dest)) copyFileSync(src, dest);
      }
      const buildsPath = join(archiveDir, "builds.json");
      let builds: string[][] = [];
      try {
        const parsed = JSON.parse(readFileSync(buildsPath, "utf8")) as unknown;
        if (Array.isArray(parsed)) {
          builds = parsed.filter((b): b is string[] => Array.isArray(b));
        }
      } catch {
        /* first run */
      }
      builds.push(ownFiles);
      builds = builds.slice(-RETAIN_BUILDS);
      writeFileSync(buildsPath, JSON.stringify(builds));
      const keep = new Set(builds.flat());
      for (const f of readdirSync(archAssets)) {
        if (!keep.has(f)) rmSync(join(archAssets, f), { force: true });
      }

      /* ---- app-manifest.json ---- */
      try {
        const vm = JSON.parse(
          readFileSync(join(outDir, ".vite", "manifest.json"), "utf8"),
        ) as Record<string, ViteManifestEntry>;
        const indexEntry = vm["index.html"];
        const closure = (key: string, seen = new Set<string>()): string[] => {
          const entry = vm[key];
          if (!entry || seen.has(key)) return [];
          seen.add(key);
          const files = [entry.file];
          for (const imp of entry.imports ?? []) files.push(...closure(imp, seen));
          return files;
        };
        const packs: Record<string, { file: string; imports: string[] }> = {};
        for (const dyn of Object.values(DYNAMIC_APPS)) {
          if (packs[dyn.pack]) continue;
          const key = Object.keys(vm).find((k) => k.endsWith(`apps/packs/${dyn.pack}.tsx`));
          if (!key) continue;
          const files = closure(key);
          packs[dyn.pack] = { file: vm[key].file, imports: files.filter((f) => f !== vm[key].file) };
        }
        const apps: Record<string, { version: string }> = {};
        for (const app of APPS) apps[app.id] = { version: appVersion(app.id) };

        /* ---- measured per-app sizes (bytes on disk, no estimates) ----
         * An app's size = the total bytes of its lazy pack's chunk
         * closure MINUS the chunks the OS shell (index entry) already
         * loads — i.e. what opening the app actually costs. Apps that
         * live in the main bundle itself get 0 ("bundled with the OS").
         * These numbers replaced the store's old pseudo sizes
         * (lib/installFlow's fakeSizeMB), which were pure invention. */
        const sizeOf = (rel: string): number => {
          try {
            return statSync(join(outDir, rel)).size;
          } catch {
            return 0;
          }
        };
        const shellFiles = new Set(indexEntry ? closure("index.html") : []);
        const packBytes = new Map<string, number>();
        const packBytesOf = (pack: string): number => {
          const hit = packBytes.get(pack);
          if (hit !== undefined) return hit;
          let total = 0;
          const key = Object.keys(vm).find((k) => k.endsWith(`apps/packs/${pack}.tsx`));
          if (key) {
            for (const f of closure(key)) {
              if (!shellFiles.has(f)) total += sizeOf(f);
            }
          } else if (packs[pack]) {
            // Dynamic pack whose entry key did not match: fall back to
            // the packs record computed above (file + imports).
            for (const f of [packs[pack].file, ...packs[pack].imports]) {
              if (!shellFiles.has(f)) total += sizeOf(f);
            }
          }
          packBytes.set(pack, total);
          return total;
        };
        const appSizes: Record<string, number> = {};
        for (const app of APPS) {
          const dyn = DYNAMIC_APPS[app.id];
          if (dyn) appSizes[app.id] = packBytesOf(dyn.pack);
          else if (APP_PACK[app.id]) appSizes[app.id] = packBytesOf(APP_PACK[app.id]);
          else appSizes[app.id] = 0;
        }

        /* ---- downloadable file list (offline cache / background
         * download): every file this deployment serves except the
         * decorative wallpaper images (public/images, ~56 MB — those
         * are runtime-cached on first use instead), the build's own
         * metadata, and sw.js (the browser fetches SW scripts outside
         * the SW fetch handler, so listing it would be a no-op). ---- */
        const files: string[] = [];
        const walk = (dir: string): void => {
          for (const ent of readdirSync(dir, { withFileTypes: true })) {
            const full = join(dir, ent.name);
            if (ent.isDirectory()) {
              walk(full);
              continue;
            }
            const rel = relative(outDir, full).split(sep).join("/");
            if (rel.startsWith("images/") || rel.startsWith(".vite/")) continue;
            if (rel === "app-manifest.json" || rel === "_headers" || rel === "sw.js") continue;
            files.push(rel);
          }
        };
        walk(outDir);
        files.sort();

        const manifest = {
          buildId: indexEntry?.file ?? "unknown",
          builtAt: new Date().toISOString(),
          apps,
          packs,
          appSizes,
          files,
          whatsnew: WHATS_NEW,
        };
        writeFileSync(join(outDir, "app-manifest.json"), JSON.stringify(manifest, null, 1));
      } catch (err) {
        // The manifest powers store updates; failing the whole build
        // over it would block unrelated fixes, so warn loudly instead.
        console.warn("[webos-release] app-manifest.json generation failed:", err);
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), webosReleasePlugin()],
  server: {
    port: 5173,
    headers: isolationHeaders,
  },
  preview: {
    port: 5173,
    headers: isolationHeaders,
  },
  build: {
    target: "es2022",
    // v86 + xterm are large; keep the warning threshold realistic.
    chunkSizeWarningLimit: 4096,
    // Emit .vite/manifest.json so the release plugin can map dynamic
    // packs to their chunk files for /app-manifest.json.
    manifest: true,
  },
});
