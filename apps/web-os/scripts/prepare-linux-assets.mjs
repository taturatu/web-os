// Prepares the unkernel runtime assets served ONLY by the proxy
// origin (dist-proxy/linux/):
//   - unkernel.wasm        copied out of the npm package (12.8 MB)
//   - distros/<name>/part-NNNN.bin
//                          the distro erofs images from the unkernel
//                          GitHub release that matches the installed
//                          npm package version, SHA-256-verified
//                          against the release's distros.json and
//                          split into 8 MiB parts (Cloudflare Pages
//                          rejects files over 25 MiB; Debian is
//                          77,791,232 bytes). The linux host page
//                          reassembles them through a range-reading
//                          BlockDevice (src/linux-host/partsDisk.ts).
//   - distros.json         the manifest the host page reads first
//   - licenses/            GPL-2.0 / MIT / THIRD-PARTY notices
//
// Run manually (and on every unkernel version bump):
//   node scripts/prepare-linux-assets.mjs
// Output lands in linux-assets/ next to this app (NOT public/: the
// shell builds must not carry ~95 MB of Linux images; the proxy
// build copies linux-assets/ into dist-proxy/linux/ — see
// vite.proxy.config.ts).
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outDir = path.join(appDir, "linux-assets");
const cacheDir = path.join(outDir, ".cache");
const PART_SIZE = 8 * 1024 * 1024;

function pkgRoot() {
  // npm workspaces hoists to the monorepo root; walk up from the app.
  let dir = appDir;
  for (let i = 0; i < 5; i++) {
    const candidate = path.join(dir, "node_modules", "unkernel", "package.json");
    if (existsSync(candidate)) return path.dirname(candidate);
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error("could not locate the installed unkernel package");
}

async function download(url, dest) {
  if (existsSync(dest)) {
    console.log(`[linux-assets] cached ${path.basename(dest)}`);
    return;
  }
  console.log(`[linux-assets] downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed: ${url} -> HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(dest, buf);
  console.log(`[linux-assets] saved ${path.basename(dest)} (${buf.byteLength} bytes)`);
}

function sha256(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

const root = pkgRoot();
const version = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;
const tag = `v${version}`;
const releaseBase = `https://github.com/pithings/unkernel/releases/download/${tag}`;
console.log(`[linux-assets] unkernel ${version} (release ${tag})`);

mkdirSync(cacheDir, { recursive: true });
mkdirSync(outDir, { recursive: true });

// --- kernel wasm + licenses (straight out of the npm package) ---
copyFileSync(path.join(root, "dist", "unkernel.wasm"), path.join(outDir, "unkernel.wasm"));
const licDir = path.join(outDir, "licenses");
mkdirSync(licDir, { recursive: true });
for (const f of ["LICENSE", "LICENSE-MIT", "THIRD-PARTY.md"]) {
  copyFileSync(path.join(root, f), path.join(licDir, f));
}
console.log("[linux-assets] unkernel.wasm + licenses copied");

// --- distro index from the matching release ---
const indexPath = path.join(cacheDir, "distros.json");
await download(`${releaseBase}/distros.json`, indexPath);
const index = JSON.parse(readFileSync(indexPath, "utf8"));

const manifest = { version: 1, sdk: version, partSize: PART_SIZE, distros: {} };
for (const entry of index.distros) {
  const imgPath = path.join(cacheDir, entry.file);
  await download(`${releaseBase}/${entry.file}`, imgPath);
  const img = readFileSync(imgPath);
  if (img.byteLength !== entry.size) {
    throw new Error(`${entry.file}: size mismatch ${img.byteLength} != ${entry.size}`);
  }
  const digest = sha256(img);
  if (digest !== entry.sha256) {
    throw new Error(`${entry.file}: sha256 mismatch ${digest} != ${entry.sha256}`);
  }
  console.log(`[linux-assets] ${entry.file}: sha256 verified (${entry.image})`);

  const dir = path.join(outDir, "distros", entry.name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const parts = [];
  for (let off = 0, i = 0; off < img.byteLength; off += PART_SIZE, i++) {
    const name = `part-${String(i).padStart(4, "0")}.bin`;
    writeFileSync(path.join(dir, name), img.subarray(off, Math.min(off + PART_SIZE, img.byteLength)));
    parts.push(name);
  }
  manifest.distros[entry.name] = {
    image: entry.image,
    size: entry.size,
    sha256: entry.sha256,
    parts,
  };
  console.log(`[linux-assets] ${entry.name}: ${parts.length} part(s) written`);
}

writeFileSync(path.join(outDir, "distros.json"), JSON.stringify(manifest, null, 2));
console.log("[linux-assets] distros.json written — done");
