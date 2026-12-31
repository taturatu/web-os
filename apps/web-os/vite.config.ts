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
import { fileURLToPath } from "node:url";
import { gateManualChunks, gateObfuscatePlugin } from "./gate-obfuscate.mjs";
import { APPS } from "./src/apps/registry";
import { DYNAMIC_APPS, appVersion } from "./src/apps/appVersions";
import { APP_PACK } from "./src/apps/packMap";
import { WHATS_NEW, WHATS_NEW_PUBLIC_NOTES } from "./src/apps/whatsnew";
import { WHATS_NEW_NOTES, WHATS_NEW_PAST } from "./src/apps/whatsnewData";

/* ------------------------------------------------------------------
 * Public-build detection at CONFIG time (2026-12-02, security fix).
 * The deploy scripts select the flavour through the process
 * environment (VITE_FLAVOR=lite|litedirect|instabox, or
 * VITE_WISP_ONLY=cloudflare for the CF edition); the main build
 * sets neither. lib/flavor.ts reads the same env for its
 * config-time fallback, so this matches the flavour the build
 * below will actually produce. Two release-plumbing behaviours key
 * off it, both in this file:
 *   1. whatsnewDataPlugin swaps the release-note DATA module for a
 *      generic-only stand-in in public builds, so the detailed
 *      notes never enter a public bundle (the 2026-12-02 audit
 *      found them readable in every public flavour's shell chunk
 *      despite the display simplification).
 *   2. The release plugin rounds the manifest's builtAt to the day
 *      and scrubs retained previous-generation chunks of the note
 *      strings (see webosReleasePlugin).
 * The main edition is untouched by the whatsnew swap (it keeps the
 * full notes), but since 2026-12-03 (encryption re-audit) the
 * builtAt day-rounding applies to it too: its manifest is readable
 * without the gate, so the exact build timestamp was observable
 * there as well.
 * ------------------------------------------------------------------ */
const IS_PUBLIC_BUILD =
  Boolean(process.env.VITE_FLAVOR) || process.env.VITE_WISP_ONLY === "cloudflare";

const WHATSNEW_DATA_PUBLIC = fileURLToPath(
  new URL("./src/apps/whatsnewData.public.ts", import.meta.url),
);

function whatsnewDataPlugin(): Plugin {
  return {
    name: "webos-whatsnew-data",
    enforce: "pre",
    apply: "build",
    resolveId(source, importer) {
      if (!IS_PUBLIC_BUILD) return null;
      if (
        source === "./whatsnewData" &&
        importer !== undefined &&
        importer.endsWith(join("apps", "whatsnew.ts"))
      ) {
        return WHATSNEW_DATA_PUBLIC;
      }
      return null;
    },
  };
}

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
 *
 * Retention window history: 6 builds until 2026-12-03. The
 * encryption re-audit (2026-12-03) found the archive had become a
 * public plaintext archive of every recent build's full code —
 * the main edition encrypts only its current build's chunks, and
 * the other editions shipped plaintext — so the window is now the
 * current build + the previous one: enough for open tabs and the
 * manual-update fallback, without keeping a readable history.
 * ------------------------------------------------------------------ */
const RETAIN_BUILDS = 2;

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
      // Single-source build stamp (HAR item 6, 2026-12-17): the
      // build DAY is computed once here and written into all four
      // places that carry a stamp — the manifest's builtAt (below),
      // index.html's build comment and sw.js's build line (whose
      // hand-maintained copies had drifted to 11-24 / 11-25 while
      // the manifest said 12-17). Only the date token is rewritten;
      // the human feature-tag suffixes are kept.
      const buildStamp = new Date().toISOString().slice(0, 10);
      for (const rel of ["index.html", "sw.js"]) {
        try {
          const p = join(outDir, rel);
          if (!existsSync(p)) continue;
          const src = readFileSync(p, "utf8");
          const stamped = src.replace(/(build:\s*)\d{4}-\d{2}-\d{2}/, `$1${buildStamp}`);
          if (stamped !== src) writeFileSync(p, stamped);
        } catch (err) {
          console.warn(`[webos-release] build stamp failed for ${rel}:`, err);
        }
      }
      const appRoot = process.cwd();
      const outAssets = join(outDir, "assets");
      if (!existsSync(outAssets)) return;

      // Snapshot THIS build's own asset files before any merging.
      const ownFiles = readdirSync(outAssets).filter((f) => f.endsWith(".js") || f.endsWith(".css"));

      // The fourth stamp carrier: main.tsx's console boot line
      // lives inside the compiled entry chunk, so the file loop
      // above cannot reach it (found by debug report v2 #13 —
      // the console still said 2026-11-26 after the other three
      // stamps were unified). Stamp any own chunk that carries
      // the boot line; the entry chunk is a shell chunk and is
      // not among the encrypted non-shell chunks.
      for (const f of ownFiles) {
        if (!f.endsWith(".js")) continue;
        try {
          const p = join(outAssets, f);
          const src = readFileSync(p, "utf8");
          if (!src.includes("web-os build:")) continue;
          const stamped = src.replace(/(build:\s*)\d{4}-\d{2}-\d{2}/, `$1${buildStamp}`);
          if (stamped !== src) writeFileSync(p, stamped);
        } catch (err) {
          console.warn(`[webos-release] build stamp failed for chunk ${f}:`, err);
        }
      }

      /* ---- asset retention: restore previous builds' assets ---- */
      const archiveDir = join(appRoot, ".retained", basename(outDir));
      const archAssets = join(archiveDir, "assets");
      mkdirSync(archAssets, { recursive: true });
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
      // Restore only the builds that stay inside the retention window
      // AFTER this build joins it (window = current + RETAIN_BUILDS-1
      // previous). Restoring the whole pre-prune archive shipped one
      // extra generation in every deployment (measured 2026-12-17:
      // dist carried current + 2 previous while the archive window
      // was already 2).
      const restoreKeep = new Set(builds.slice(-(RETAIN_BUILDS - 1)).flat());
      for (const f of readdirSync(archAssets)) {
        if (!restoreKeep.has(f)) continue;
        const dest = join(outAssets, f);
        if (!existsSync(dest)) copyFileSync(join(archAssets, f), dest);
      }
      // Archive this build's files, then prune to the retention window.
      for (const f of ownFiles) {
        const src = join(outAssets, f);
        const dest = join(archAssets, f);
        if (!existsSync(dest)) copyFileSync(src, dest);
      }
      builds.push(ownFiles);
      builds = builds.slice(-RETAIN_BUILDS);
      writeFileSync(buildsPath, JSON.stringify(builds));
      const keep = new Set(builds.flat());
      for (const f of readdirSync(archAssets)) {
        if (!keep.has(f)) rmSync(join(archAssets, f), { force: true });
      }

      /* ---- public builds: scrub release-note strings from the
       * shipped assets (2026-12-02, security fix) ----
       * The data swap (whatsnewDataPlugin above) keeps the detailed
       * notes out of THIS build's own chunks, but the retention
       * merge just restored previous builds' chunks — built before
       * the swap existed — into the output, and their shell chunks
       * still carry the note strings in plaintext. Replace every
       * known note string (current release + past table) with the
       * generic public line, in the output AND in the retention
       * archive, so the strings leave the shipped bytes entirely
       * and do not creep back on the next build's merge. The chunks
       * stay served (old tabs keep working); on public flavours the
       * notes were only ever displayed as the generic line anyway,
       * so nothing a user sees changes. Main build: skipped. */
      if (IS_PUBLIC_BUILD) {
        const detailedNotes = [
          ...WHATS_NEW_NOTES,
          ...Object.values(WHATS_NEW_PAST).flat(),
        ].filter((n) => n.length > 0);
        const genericNote = WHATS_NEW_PUBLIC_NOTES[0];
        const scrubFile = (file: string): void => {
          let text: string;
          try {
            text = readFileSync(file, "utf8");
          } catch {
            return;
          }
          let out = text;
          for (const note of detailedNotes) {
            if (out.includes(note)) out = out.split(note).join(genericNote);
          }
          if (out !== text) writeFileSync(file, out);
        };
        for (const dir of [outAssets, archAssets]) {
          for (const f of readdirSync(dir)) {
            if (f.endsWith(".js") || f.endsWith(".css")) scrubFile(join(dir, f));
          }
        }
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
        // Pack -> file closure for EVERY pack, not just the dynamic
        // apps': lib/appUpdates resolves dynamic-app versions from
        // this, and lib/installFlow (2026-12-01) warms a store
        // install's real code from it so installed apps open offline.
        const packs: Record<string, { file: string; imports: string[] }> = {};
        const allPackNames = new Set<string>([
          ...Object.values(DYNAMIC_APPS).map((d) => d.pack),
          ...Object.values(APP_PACK),
        ]);
        for (const pack of allPackNames) {
          if (packs[pack]) continue;
          const key = Object.keys(vm).find((k) => k.endsWith(`apps/packs/${pack}.tsx`));
          if (!key) continue;
          const files = closure(key);
          packs[pack] = { file: vm[key].file, imports: files.filter((f) => f !== vm[key].file) };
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
         * download): every file THIS build serves except the
         * decorative wallpaper images (public/images, ~56 MB — those
         * are runtime-cached on first use instead), the build's own
         * metadata, and sw.js (the browser fetches SW scripts outside
         * the SW fetch handler, so listing it would be a no-op).
         *
         * PERF (2026-11-28, feedback「全体的に重い」): assets/ files
         * restored by the retention merge above must NOT be listed.
         * The walk used to run over the merged output, so the list
         * carried up to RETAIN_BUILDS copies of every chunk (measured:
         * 178 asset files / 19.2 MB of old-build chunks on top of this
         * build's 27 files / 3.3 MB). lib/bgDownload fetches EVERY
         * listed file with 4 parallel workers when a new build lands,
         * so devices were downloading ~31 MB instead of ~12 MB and
         * saturating network/CPU right after each update. Old tabs do
         * not need this list: they fetch their own chunks by URL from
         * the retained deployment files, which stay deployed — they
         * are simply no longer part of a NEW build's download set. ---- */
        const ownAssetSet = new Set(ownFiles);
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
            if (rel.startsWith("assets/") && !ownAssetSet.has(basename(rel))) continue;
            files.push(rel);
          }
        };
        walk(outDir);
        // Canonical URLs (HAR item 8, 2026-12-17): Pages answers
        // "*.html" file URLs with a 308 to the canonical form
        // ("dir/index.html" → "dir/", "page.html" → "page"), so the
        // download list registers the canonical form directly and
        // the background sweep skips one redirect per asset. The
        // root "index.html" keeps its name: the download machinery
        // special-cases it (fetched last, as "/").
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          if (f === "index.html") continue;
          if (f.endsWith("/index.html")) files[i] = f.slice(0, -"index.html".length);
          else if (f.endsWith(".html")) files[i] = f.slice(0, -".html".length);
        }
        files.sort();

        const manifest = {
          buildId: indexEntry?.file ?? "unknown",
          // EVERY build publishes builtAt rounded to the DAY
          // (2026-12-02, security fix, for public builds; extended
          // to the main build on 2026-12-03 by the encryption
          // re-audit): the exact build timestamp told an outside
          // watcher precisely when each build was produced, and
          // the main edition's manifest is readable without the
          // entry gate, so its timestamp leaked the same way.
          // Nothing in the update machinery compares builtAt
          // (update detection keys off buildId); its only consumer
          // is the About page's display, which renders a date-only
          // value fine.
          builtAt: buildStamp,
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

/* ------------------------------------------------------------------
 * Deployment base (2026-12-31, hub sub-path build).
 *
 * Root-served editions keep base "/". The tatu777 hub serves the same
 * build under /webos/ on its own domain (reverse-proxy worker + an
 * asset copy at dist/webos/); a root-absolute asset URL or a root-
 * scoped service worker cannot work under a prefix, so the hub build
 * sets VITE_BASE=/webos/ and Vite emits every asset URL (including
 * the dynamic-import preload helper) under that prefix.
 *   VITE_FLAVOR=instabox VITE_BASE=/webos/ npx vite build --outDir dist-hub
 * Static files copied from public/ cannot see import.meta.env, so for
 * a non-root base the plugin below rewrites the few that carry paths:
 * manifest.webmanifest, uv/uv.config.js and _headers.
 * ------------------------------------------------------------------ */
function normalizeViteBase(raw: string | undefined): string {
  let b = (raw || "/").trim() || "/";
  if (!b.startsWith("/")) b = "/" + b;
  if (!b.endsWith("/")) b = b + "/";
  return b;
}
const DEPLOY_BASE = normalizeViteBase(process.env.VITE_BASE);

function subpathAssetsPlugin(base: string): Plugin {
  let outDir = "";
  return {
    name: "webos-subpath-assets",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      if (base === "/" || !outDir) return;
      const pref = (p: string) =>
        p.startsWith(base) ? p : base + p.replace(/^\//, "");
      // manifest.webmanifest: id / start_url / scope + icon & shortcut URLs
      try {
        const mp = join(outDir, "manifest.webmanifest");
        if (existsSync(mp)) {
          const m = JSON.parse(readFileSync(mp, "utf8")) as Record<string, unknown>;
          for (const k of ["id", "start_url", "scope"]) {
            if (typeof m[k] === "string") m[k] = pref(m[k] as string);
          }
          const fixIcons = (list: unknown) => {
            if (!Array.isArray(list)) return;
            for (const icon of list) {
              const it = icon as { src?: string };
              if (typeof it.src === "string" && it.src.startsWith("/")) it.src = pref(it.src);
            }
          };
          fixIcons(m.icons);
          for (const sc of Array.isArray(m.shortcuts) ? m.shortcuts : []) {
            const s = sc as { url?: string; icons?: unknown };
            if (typeof s.url === "string") s.url = pref(s.url);
            fixIcons(s.icons);
          }
          writeFileSync(mp, JSON.stringify(m, null, 2));
        }
      } catch (err) {
        console.warn("[webos-subpath] manifest.webmanifest rewrite failed:", err);
      }
      // uv/uv.config.js: prefix + handler/client/bundle/config/sw
      try {
        const up = join(outDir, "uv", "uv.config.js");
        if (existsSync(up)) {
          let src = readFileSync(up, "utf8");
          src = src.replace(
            /(\b(?:prefix|handler|client|bundle|config|sw)\s*:\s*")(\/[^"\n]*)(")/g,
            (_all, a: string, p: string, c: string) => `${a}${pref(p)}${c}`,
          );
          writeFileSync(up, src);
        }
      } catch (err) {
        console.warn("[webos-subpath] uv.config.js rewrite failed:", err);
      }
      // _headers: prefix page rule paths (Pages rule syntax is root-relative)
      try {
        const hp = join(outDir, "_headers");
        if (existsSync(hp)) {
          const lines = readFileSync(hp, "utf8").split("\n");
          const out = lines.map((line) => {
            if (line.startsWith("/")) return pref(line);
            if (/^\s*Service-Worker-Allowed:\s*\/\s*$/.test(line)) {
              return line.replace(/\/\s*$/, base);
            }
            return line;
          });
          writeFileSync(hp, out.join("\n"));
        }
      } catch (err) {
        console.warn("[webos-subpath] _headers rewrite failed:", err);
      }
    },
  };
}

export default defineConfig({
  base: DEPLOY_BASE,
  plugins: [
    react(),
    tailwindcss(),
    whatsnewDataPlugin(),
    webosReleasePlugin(),
    gateObfuscatePlugin(),
    subpathAssetsPlugin(DEPLOY_BASE),
  ],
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
    // Temporary (perf5 build verification): skip gzip-size reporting.
    reportCompressedSize: false,
    // v86 + xterm are large; keep the warning threshold realistic.
    chunkSizeWarningLimit: 4096,
    // Emit .vite/manifest.json so the release plugin can map dynamic
    // packs to their chunk files for /app-manifest.json.
    manifest: true,
    rollupOptions: {
      output: {
        // Split the proxy-gate issuance module into its own chunk
        // so gate-obfuscate.mjs can obfuscate exactly that module.
        manualChunks: gateManualChunks,
      },
    },
  },
});
