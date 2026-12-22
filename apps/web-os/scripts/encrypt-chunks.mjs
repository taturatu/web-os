#!/usr/bin/env node
/**
 * Encrypt an edition's non-shell JS chunks in a built dist
 * (2026-12-01, owner instruction "scope B" — originally the MAIN
 * flavor only; extended to every flavor on 2026-12-03 by the
 * encryption re-audit, fix A6).
 *
 * The manifest encryption (encrypt-manifest.mjs) hides the
 * catalogue / What's New metadata, but the app code itself still
 * shipped as public plaintext chunks. This step closes that:
 * every JS chunk belonging to THIS build —
 * except the shell closure that must boot before the entry gate
 * (the entry bundle and its static imports, which include the
 * gate UI itself) — is rewritten in place as
 *
 *   "WOSENC03" (8-byte magic) ‖ genId (4) ‖ iv (12) ‖
 *   AES-256-GCM ciphertext ‖ tag
 *   where the plaintext is the gzip-compressed chunk (Wave 2,
 *   2026-12-12). The SW inflates after decrypting. WOSENC01 files
 *   (uncompressed) and WOSENC02 files (gzip, no genId) remain
 *   readable by the SW during migration.
 *
 * Per-build key rotation (2026-12-13, Wave 7): genId is the
 * generation identifier of the key used here — the first 4 bytes
 * of SHA-256 over the raw key bytes. The chunk key rotates per
 * build (tools/pages-deploy/rotate-chunk-keys.mjs moves the
 * current key to the previous-generation slot and mints a fresh
 * one); the relay hands out the current + previous generations
 * with the same ids, and the SW keeps both and picks by genId,
 * so chunks retained from the previous build stay decryptable
 * for exactly one rotation, then age out.
 *
 * under the key named by the third argument (an entry of
 * ~/workspace/api-keys.json; `main_chunk_enc_key` for the main
 * edition, `chunk_enc_key_<flavor>` for the others — each edition
 * has its OWN chunk key, like its manifest key).
 * File names do not change, so the manifest's `files` list, the
 * background download and the update machinery are unaffected.
 * The service worker (public/sw.js) recognises the magic prefix
 * and decrypts responses as they pass through, before they enter
 * the shell cache; the key reaches the SW via the relay
 * (POST /manifest-key → lib/manifestFetch) under the edition's
 * own check — the entry-gate unlock token on gated editions, a
 * proof of work on the ungated ones (obfuscation grade there by
 * design). A device without the key can download the chunks
 * but cannot execute them.
 *
 * Scope notes:
 *  - THIS build's own files (the manifest `files` list) are
 *    encrypted under the current key (above).
 *  - Retained chunks from the previous build merged into the dist
 *    by the release plugin are encrypted too (2026-12-15,
 *    encryption full audit): the plugin archives each build's
 *    PRE-encryption output, so retained files used to be merged
 *    back and shipped as PLAINTEXT — a public archive of the
 *    previous build's full app code next to the encrypted current
 *    one. They are now encrypted under the PREVIOUS generation
 *    key (`<keyName>_prev`): a tab still running the previous
 *    build holds both generations its era served (current +
 *    previous), so its retained chunks stay decryptable, and the
 *    genId stamp tells its SW which key to use. Files older than
 *    the previous build are pruned by the retention window
 *    (RETAIN_BUILDS = 2 in vite.config.ts) and never reach the
 *    dist. After encrypting, the encrypted bytes are also written
 *    back over the retention archive's copies, so the archive
 *    itself stops holding plaintext for everything this script
 *    encrypted.
 *  - The shell closure stays plaintext BY NECESSITY: it contains
 *    the entry gate and must run before any key can exist on the
 *    device. App implementations live in the (encrypted) packs.
 *
 * Fails hard when the key is missing, the Vite manifest is
 * missing, or there is nothing to encrypt — shipping plaintext
 * chunks silently would defeat the point. Idempotent: files
 * already carrying the magic are skipped.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import { basename, dirname, join, resolve } from "node:path";
import os from "node:os";

const distDir = process.argv[2] || "dist";
const keyName = process.argv[3] || "main_chunk_enc_key";
const MAGIC = Buffer.from("WOSENC03", "ascii");
const MAGIC_V2 = Buffer.from("WOSENC02", "ascii");
const MAGIC_V1 = Buffer.from("WOSENC01", "ascii");
const keysPath = process.env.WEBOS_API_KEYS || join(os.homedir(), "workspace/api-keys.json");

let keys;
try {
  keys = JSON.parse(readFileSync(keysPath, "utf8"));
} catch (err) {
  console.error(`encrypt-chunks: cannot read key store ${keysPath}: ${err.message}`);
  process.exit(1);
}
const keyB64 = keys[keyName];
if (typeof keyB64 !== "string" || keyB64.length === 0) {
  console.error(`encrypt-chunks: ${keyName} missing in ${keysPath} — refusing to ship plaintext chunks`);
  process.exit(1);
}
const key = Buffer.from(keyB64, "base64");
if (key.length !== 32) {
  console.error(`encrypt-chunks: ${keyName} must decode to 32 bytes (got ${key.length})`);
  process.exit(1);
}
/* Generation identifier stamped into every WOSENC03 header: the
 * first 4 bytes of SHA-256 over the raw key bytes. A fingerprint
 * of the key, not key material — the relay reports the same id
 * next to each generation it hands out and the SW matches on it. */
const genId = createHash("sha256").update(key).digest().subarray(0, 4);
const genIdHex = genId.toString("hex");

const manifestPath = join(distDir, "app-manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const files = Array.isArray(manifest.files) ? manifest.files : [];
if (files.length === 0) {
  console.error("encrypt-chunks: app-manifest.json has no files list — refusing to ship");
  process.exit(1);
}

/* Shell closure = the entry's static-import closure, computed from
 * the Vite manifest exactly like the release plugin in
 * vite.config.ts computes it for app sizes. */
const vmPath = join(distDir, ".vite", "manifest.json");
if (!existsSync(vmPath)) {
  console.error(`encrypt-chunks: ${vmPath} missing — cannot compute the shell closure`);
  process.exit(1);
}
const vm = JSON.parse(readFileSync(vmPath, "utf8"));
const closure = (entryKey, seen = new Set()) => {
  const entry = vm[entryKey];
  if (!entry || seen.has(entryKey)) return [];
  seen.add(entryKey);
  const out = [entry.file];
  for (const imp of entry.imports ?? []) out.push(...closure(imp, seen));
  return out;
};
const shellFiles = new Set(closure("index.html"));
if (shellFiles.size === 0) {
  console.error("encrypt-chunks: empty shell closure — refusing to ship");
  process.exit(1);
}

const hasMagic = (data) =>
  data.length > MAGIC.length &&
  (data.subarray(0, MAGIC.length).equals(MAGIC) ||
    data.subarray(0, MAGIC.length).equals(MAGIC_V2) ||
    data.subarray(0, MAGIC.length).equals(MAGIC_V1));

const encryptBytes = (data, encKey, encGenId) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encKey, iv);
  const gz = gzipSync(data, { level: 9 });
  const ct = Buffer.concat([cipher.update(gz), cipher.final()]);
  return Buffer.concat([MAGIC, encGenId, iv, ct, cipher.getAuthTag()]);
};

/* Files this run encrypted (or found encrypted) — their bytes are
 * mirrored back into the retention archive below. */
const touched = [];

let encrypted = 0;
let already = 0;
let plainBytes = 0;
for (const rel of files) {
  if (!rel.startsWith("assets/") || !rel.endsWith(".js")) continue;
  if (shellFiles.has(rel)) continue;
  const p = join(distDir, rel);
  const data = readFileSync(p);
  if (hasMagic(data)) {
    already++;
    touched.push(rel);
    continue;
  }
  writeFileSync(p, encryptBytes(data, key, genId));
  encrypted++;
  plainBytes += data.length;
  touched.push(rel);
}
if (encrypted + already === 0) {
  console.error("encrypt-chunks: no target chunks found — refusing to ship");
  process.exit(1);
}

/* ---- retained chunks from the previous build (2026-12-15) ----
 * The release plugin merged the retention archive into dist/assets
 * before this script ran. Anything there that is NOT one of this
 * build's manifest files is a previous build's chunk, restored from
 * the archive's PRE-encryption snapshot — i.e. plaintext. Encrypt
 * those under the previous-generation key (see the header note):
 * tabs still running that build hold both of its era's generations
 * and pick by the stamped genId. Without a `_prev` entry (a store
 * that has never rotated) the current key is used instead — those
 * same tabs hold it as their era's current generation. */
const prevKeyName = `${keyName}_prev`;
let retainedKey = key;
let retainedGenId = genId;
let retainedGenIdHex = genIdHex;
if (typeof keys[prevKeyName] === "string" && keys[prevKeyName].length > 0) {
  retainedKey = Buffer.from(keys[prevKeyName], "base64");
  if (retainedKey.length !== 32) {
    console.error(
      `encrypt-chunks: ${prevKeyName} must decode to 32 bytes (got ${retainedKey.length}) — refusing to ship retained chunks unprotected`,
    );
    process.exit(1);
  }
  retainedGenId = createHash("sha256").update(retainedKey).digest().subarray(0, 4);
  retainedGenIdHex = retainedGenId.toString("hex");
}
const ownSet = new Set(files);
let retainedEncrypted = 0;
let retainedAlready = 0;
let retainedBytes = 0;
const assetsDir = join(distDir, "assets");
for (const name of readdirSync(assetsDir)) {
  if (!name.endsWith(".js")) continue;
  const rel = `assets/${name}`;
  if (ownSet.has(rel)) continue;
  const p = join(assetsDir, name);
  const data = readFileSync(p);
  if (hasMagic(data)) {
    retainedAlready++;
    touched.push(rel);
    continue;
  }
  writeFileSync(p, encryptBytes(data, retainedKey, retainedGenId));
  retainedEncrypted++;
  retainedBytes += data.length;
  touched.push(rel);
}

/* ---- mirror the encrypted bytes back into the retention archive ----
 * The plugin archived this build's plaintext output during the
 * build, and the retained files above came from the archive in the
 * first place. Overwriting the archive copies with the encrypted
 * dist bytes means the archive no longer holds a plaintext copy of
 * anything this script encrypted, and the next build's merge starts
 * from ciphertext. Archive layout (vite.config.ts):
 * <appRoot>/.retained/<outDir basename>/assets. */
let archiveSynced = 0;
const archiveAssets = join(
  dirname(resolve(distDir)),
  ".retained",
  basename(resolve(distDir)),
  "assets",
);
if (existsSync(archiveAssets)) {
  for (const rel of touched) {
    const archPath = join(archiveAssets, basename(rel));
    if (existsSync(archPath)) {
      writeFileSync(archPath, readFileSync(join(distDir, rel)));
      archiveSynced++;
    }
  }
}

const shellJs = [...shellFiles].filter((f) => f.endsWith(".js")).length;
console.log(
  `encrypt-chunks: encrypted ${encrypted} chunks (${plainBytes} plaintext bytes), ` +
    `${already} already encrypted, shell closure kept plaintext (${shellJs} js files) ` +
    `for build ${manifest.buildId} (key generation ${genIdHex}); ` +
    `retained: ${retainedEncrypted} encrypted under previous generation ${retainedGenIdHex} ` +
    `(${retainedBytes} plaintext bytes), ${retainedAlready} already encrypted; ` +
    `archive copies synced: ${archiveSynced}`,
);
