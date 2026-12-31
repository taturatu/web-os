// Unit tests for the deployment-base helpers (2026-12-31, hub sub-path fix):
//   lib/base.ts — withBase / assetPathFromMessage for the root-served
//   editions (BASE_URL "/") and the hub sub-path build ("/webos/").
// Run with:  cd apps/web-os && node --test tests/base.test.mjs
// The module reads import.meta.env.BASE_URL, so each variant is bundled
// with esbuild and the value is injected with `define`.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "webos-base-"));

async function loadWithBase(base, name) {
  const outFile = path.join(outDir, `${name}.mjs`);
  await build({
    entryPoints: [path.join(root, "src/lib/base.ts")],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: outFile,
    logLevel: "silent",
    define: { "import.meta.env.BASE_URL": JSON.stringify(base) },
  });
  return import(pathToFileURL(outFile).href);
}

test("root build: '/' base leaves paths untouched", async () => {
  const m = await loadWithBase("/", "base-root");
  assert.equal(m.BASE_URL, "/");
  assert.equal(m.BASE_PATH_NO_SLASH, "");
  assert.equal(m.withBase("/sw.js"), "/sw.js");
  assert.equal(m.withBase("assets/x.js"), "/assets/x.js");
  assert.equal(m.withBase("/app-manifest.json"), "/app-manifest.json");
  assert.equal(m.withBase("https://example.com/a.js"), "https://example.com/a.js");
  assert.equal(m.assetPathFromMessage('Failed to load https://h/assets/BrowserMain-x.js'), "/assets/BrowserMain-x.js");
});

test("hub build: '/webos/' base prefixes every same-origin path once", async () => {
  const m = await loadWithBase("/webos/", "base-hub");
  assert.equal(m.BASE_URL, "/webos/");
  assert.equal(m.BASE_PATH_NO_SLASH, "/webos");
  assert.equal(m.withBase("/sw.js"), "/webos/sw.js");
  assert.equal(m.withBase("assets/x.js"), "/webos/assets/x.js");
  assert.equal(m.withBase("/app-manifest.json"), "/webos/app-manifest.json");
  assert.equal(m.withBase("/webos/sw.js"), "/webos/sw.js"); // idempotent
  assert.equal(m.withBase("https://example.com/a.js"), "https://example.com/a.js");
  assert.equal(m.withBase(""), "/webos/");
  assert.equal(
    m.assetPathFromMessage('Failed to load https://tatu777.f5.si/webos/assets/BrowserMain-x.js'),
    "/webos/assets/BrowserMain-x.js",
  );
});

test("normalises a base given without slashes", async () => {
  const m = await loadWithBase("webos", "base-norm");
  assert.equal(m.BASE_URL, "/webos/");
  assert.equal(m.withBase("/icons/a.png"), "/webos/icons/a.png");
});
