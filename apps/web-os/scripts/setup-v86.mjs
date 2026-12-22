// Downloads the v86 BIOS images and a lightweight Linux ISO from the
// official v86 site (copy.sh). If a download fails (offline sandbox, etc.)
// the app falls back to loading the same files straight from the CDN at
// runtime — see src/apps/LinuxApp.tsx (ASSET_BASE logic).
import { createWriteStream, existsSync, mkdirSync, statSync } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const FILES = [
  { url: "https://copy.sh/v86/bios/seabios.bin", dest: "public/v86/seabios.bin" },
  { url: "https://copy.sh/v86/bios/vgabios.bin", dest: "public/v86/vgabios.bin" },
  // Buildroot-based minimal Linux ISO used by the official v86 examples.
  { url: "https://copy.sh/v86/images/linux.iso", dest: "public/images/linux.iso" },
];

let failed = 0;
for (const { url, dest } of FILES) {
  const out = path.join(appDir, dest);
  if (existsSync(out) && statSync(out).size > 0) {
    console.log(`[setup-v86] already present, skipping: ${dest}`);
    continue;
  }
  mkdirSync(path.dirname(out), { recursive: true });
  try {
    const res = await fetch(url);
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(out));
    console.log(`[setup-v86] downloaded ${url} -> ${dest} (${statSync(out).size} bytes)`);
  } catch (err) {
    failed++;
    console.warn(`[setup-v86] WARNING: failed to download ${url}: ${err.message}`);
    console.warn("[setup-v86] The app will fall back to the copy.sh CDN at runtime.");
  }
}
console.log(failed ? `[setup-v86] finished with ${failed} warning(s)` : "[setup-v86] all assets ready");
