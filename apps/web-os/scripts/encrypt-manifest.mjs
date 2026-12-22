#!/usr/bin/env node
/**
 * Encrypt the metadata fields of a built app-manifest.json
 * (2026-12-01, owner instruction — originally MAIN flavor only;
 * extended to every flavor the same day, "scope B").
 *
 * Every edition's manifest is a public static file, and the main
 * edition's plaintext What's New notes + app/version map were
 * being harvested by a third party monitoring the site. This step
 * runs in each flavor's deploy after the build and before the
 * upload: it moves the metadata fields (apps, packs, appSizes,
 * whatsnew) into a single AES-256-GCM blob (`enc`, format "v1:" +
 * base64(iv ‖ ciphertext ‖ tag)).
 *
 * buildId / builtAt / files stay plaintext on purpose: the
 * update + offline machinery (lib/updatePrompt, lib/bgDownload,
 * the Settings offline section) reads them without any gate
 * state, and the file list is content-hashed asset paths only —
 * no display names, descriptions or notes.
 *
 * The key is an entry of ~/workspace/api-keys.json (same store
 * the relay's MANIFEST_KEY* secret bindings are uploaded from by
 * upload-relay.py), chosen by the optional third argument:
 *   node encrypt-manifest.mjs <distDir> [keyName]
 * with keyName defaulting to `manifest_enc_key` (main edition).
 * Each flavor has its OWN key (manifest_enc_key_lite / _cf /
 * _home / _litedirect). The key itself never ships: the relay
 * hands it only to clients that pass the edition-appropriate
 * check (entry-gate unlock token for the gated editions,
 * proof of work for the ungated ones), and the client stores it
 * on the device (lib/manifestFetch).
 *
 * Fails hard when the key is missing or there is nothing to
 * encrypt — shipping a plaintext manifest silently would defeat
 * the point. Idempotent: an already-encrypted manifest is left
 * untouched.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createCipheriv, randomBytes } from "node:crypto";
import { join } from "node:path";
import os from "node:os";

const distDir = process.argv[2] || "dist";
const manifestPath = join(distDir, "app-manifest.json");
const keysPath = process.env.WEBOS_API_KEYS || join(os.homedir(), "workspace/api-keys.json");

let keys;
try {
  keys = JSON.parse(readFileSync(keysPath, "utf8"));
} catch (err) {
  console.error(`encrypt-manifest: cannot read key store ${keysPath}: ${err.message}`);
  process.exit(1);
}
const keyName = process.argv[3] || "manifest_enc_key";
const keyB64 = keys[keyName];
if (typeof keyB64 !== "string" || keyB64.length === 0) {
  console.error(`encrypt-manifest: ${keyName} missing in ${keysPath} — refusing to ship a plaintext manifest`);
  process.exit(1);
}
const key = Buffer.from(keyB64, "base64");
if (key.length !== 32) {
  console.error(`encrypt-manifest: ${keyName} must decode to 32 bytes (got ${key.length})`);
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
if (typeof manifest.enc === "string" && manifest.enc.startsWith("v1:")) {
  console.log("encrypt-manifest: already encrypted, skipping");
  process.exit(0);
}

const secret = {};
for (const field of ["apps", "packs", "appSizes", "whatsnew"]) {
  if (manifest[field] !== undefined) {
    secret[field] = manifest[field];
    delete manifest[field];
  }
}
if (Object.keys(secret).length === 0) {
  console.error("encrypt-manifest: no metadata fields found to encrypt — refusing to ship");
  process.exit(1);
}

const iv = randomBytes(12);
const cipher = createCipheriv("aes-256-gcm", key, iv);
const ct = Buffer.concat([cipher.update(JSON.stringify(secret), "utf8"), cipher.final()]);
const blob = Buffer.concat([iv, ct, cipher.getAuthTag()]);
manifest.enc = "v1:" + blob.toString("base64");
writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
console.log(
  `encrypt-manifest: encrypted fields [${Object.keys(secret).join(", ")}] for build ${manifest.buildId}`,
);
