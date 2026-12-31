// Unit tests for the 2026-12-31 3-fix batch:
//  1) relay aggregate error reasons (lib/relayError.ts): HTTP status /
//     timeout / network / gate are classified instead of one generic
//     「未対応の可能性」 message.
//  2) developer mode / developer page in EVERY theme and EVERY flavor
//     (lib/devMode.ts no longer hard-gates on IS_MAIN_FLAVOR; every
//     Settings page set has the 開発者 page; no IS_MAIN_FLAVOR gate left
//     around DeveloperPanel/VisitStatsPanel).
//  3) feedback, ratings and automatic error reports are sent from the
//     public InstaBox/home build too (no IS_INSTABOX_FLAVOR early return
//     in FeedbackApp / ratingSync / errorReporting / DiscoverBar).
//
// Run with:  cd apps/web-os && node --test tests/dev-feedback.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "webos-fix3-"));

const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

async function bundleEntry(rel, name, define = {}) {
  const outFile = path.join(outDir, `${name}.mjs`);
  await build({
    entryPoints: [path.join(root, rel)],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: outFile,
    logLevel: "silent",
    define,
  });
  return import(pathToFileURL(outFile).href);
}

/* ---------------- 1) relay error classification ---------------- */

test("relayError: HTTP errors carry status-based codes", async () => {
  const m = await bundleEntry("src/lib/relayError.ts", "relayError");
  const e403 = m.relayHttpError(403, { error: "not_owner" });
  assert.equal(e403.code, "not_owner");
  assert.equal(e403.status, 403);
  assert.equal(e403.message, "not_owner");
  assert.equal(m.relayHttpError(401, {}).code, "unauthorized");
  assert.equal(m.relayHttpError(403, {}).code, "forbidden");
  assert.equal(m.relayHttpError(404, {}).code, "not_found");
  assert.equal(m.relayHttpError(429, {}).code, "rate_limited");
  assert.equal(m.relayHttpError(500, { error: "boom" }).code, "server");
  assert.equal(m.relayHttpError(500, { error: "boom" }).message, "boom");
});

test("relayError: classifyRelayError handles abort / network / gate / unknown", async () => {
  const m = await bundleEntry("src/lib/relayError.ts", "relayError2");
  const abort = Object.assign(new Error("The operation was aborted."), { name: "AbortError" });
  assert.equal(m.classifyRelayError(abort).code, "timeout");
  assert.equal(m.classifyRelayError(new Error("Failed to fetch")).code, "network");
  assert.equal(m.classifyRelayError(new Error("gate challenge failed: HTTP 403")).code, "gate");
  assert.equal(m.classifyRelayError(new Error("gate issue failed: HTTP 429")).code, "gate");
  assert.equal(m.classifyRelayError(new Error("no_token")).code, "not_owner");
  assert.equal(m.classifyRelayError(m.relayHttpError(503, {})).code, "server");
  assert.equal(m.classifyRelayError(new Error("odd")).code, "unknown");
});

test("relayError: headline names the actual failure", async () => {
  const m = await bundleEntry("src/lib/relayError.ts", "relayError3");
  const h = (info, kind) => m.relayErrorHeadline(info, kind);
  assert.match(h({ code: "timeout" }), /タイムアウト/);
  assert.match(h({ code: "not_owner" }), /オーナー権限/);
  assert.match(h({ code: "unauthorized" }), /401/);
  assert.match(h({ code: "not_found" }, "activity"), /404/);
  assert.match(h({ code: "server", status: 502 }), /502/);
  assert.match(h({ code: "network" }), /接続できません/);
  assert.match(h({ code: "not_found" }, "visit"), /訪問集計API/);
  assert.match(h({ code: "not_found" }, "feedback"), /フィードバック受信箱/);
  assert.doesNotMatch(h({ code: "unknown" }), /未対応の可能性/);
});

/* ---------------- 2) developer mode in every theme / flavor ---------------- */

test("devMode: unlocks on non-main flavors too (instabox / lite / cf / chromeos)", async () => {
  const prev = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => void store.set(k, String(v)),
    removeItem: (k) => void store.delete(k),
  };
  try {
    for (const flavor of ["instabox", "lite", "litedirect", "chromeos", "cloudflare", "main"]) {
      const define =
        flavor === "main"
          ? {}
          : flavor === "cloudflare"
            ? { "import.meta.env.VITE_WISP_ONLY": JSON.stringify("cloudflare") }
            : { "import.meta.env.VITE_FLAVOR": JSON.stringify(flavor) };
      const m = await bundleEntry("src/lib/devMode.ts", `devMode-${flavor}`, define);
      m.setDevMode(false);
      assert.equal(m.isDevMode(), false, `${flavor}: off by default`);
      m.setDevMode(true);
      assert.equal(m.isDevMode(), true, `${flavor}: setDevMode(true) shows dev mode`);
      m.setDevMode(false);
      assert.equal(m.isDevMode(), false, `${flavor}: can switch off again`);
    }
  } finally {
    globalThis.localStorage = prev;
  }
});

test("SettingsApp: every theme has a 開発者 page and no IS_MAIN_FLAVOR gate remains", () => {
  const src = read("src/apps/SettingsApp.tsx");
  assert.equal(src.includes("IS_MAIN_FLAVOR"), false, "no main-only gate left");
  for (const fn of ["winPages", "macPages", "iosPages", "androidPages", "ubuntuPages", "chromePages"]) {
    const start = src.indexOf(`function ${fn}(): SettingsPageDef[] {`);
    assert.ok(start >= 0, `${fn} exists`);
    const end = src.indexOf("\n}\n", start);
    const body = src.slice(start, end);
    assert.ok(body.includes('id: "developer"'), `${fn} has a developer page`);
    assert.ok(body.includes("DeveloperPanel"), `${fn} mounts DeveloperPanel`);
    assert.ok(body.includes("VisitStatsPanel"), `${fn} mounts VisitStatsPanel`);
  }
  assert.ok(src.includes("id: \"developer\""), "developer page id");
});

/* ---------------- 3) feedback path for the public InstaBox build ---------------- */

test("feedback / ratings / error reports: no IS_INSTABOX_FLAVOR early return", () => {
  for (const rel of [
    "src/apps/FeedbackApp.tsx",
    "src/lib/ratingSync.ts",
    "src/lib/errorReporting.ts",
  ]) {
    const src = read(rel);
    assert.equal(src.includes("IS_INSTABOX_FLAVOR"), false, `${rel} has no InstaBox guard`);
  }
  const fb = read("src/apps/FeedbackApp.tsx");
  assert.equal(fb.includes("この版ではフィードバックを送信できません"), false, "old blocked notice removed");
  assert.ok(fb.includes('relayEndpoint("/feedback")'), "feedback still posts to the relay /feedback route");
  assert.ok(fb.includes("gateFetch("), "feedback goes through gateFetch (gate token)");
  const rs = read("src/lib/ratingSync.ts");
  assert.ok(rs.includes('relayEndpoint("/feedback")'), "ratings post to /feedback");
  const er = read("src/lib/errorReporting.ts");
  assert.ok(er.includes('relayEndpoint(REPORT_PATH)') || er.includes('REPORT_PATH = "/feedback"'), "errors post to /feedback");
  const db = read("src/components/DiscoverBar.tsx");
  assert.equal(db.includes("IS_INSTABOX_FLAVOR"), false, "DiscoverBar not flavor-gated");
  assert.equal(db.includes("この版では送信できません"), false, "DiscoverBar tooltip no longer says unavailable");
});

test("owner panels show the relay error reason, not the old generic message", () => {
  const act = read("src/components/ActivityPanel.tsx");
  assert.equal(act.includes("未対応の可能性"), false, "old generic 未対応の可能性 message is gone");
  assert.ok(act.includes("relayErrorHeadline("), "ActivityPanel uses the classified headline");
  assert.ok(act.includes("classifyRelayError("), "ActivityPanel classifies the thrown error");
  const visit = read("src/components/VisitStatsPanel.tsx");
  assert.ok(visit.includes("relayErrorHeadline("), "VisitStatsPanel uses the classified headline");
  const dev = read("src/components/DeveloperPanel.tsx");
  assert.ok(dev.includes("relayErrorHeadline("), "DeveloperPanel inbox uses the classified headline");
  const rx = read("src/lib/rx.ts");
  assert.ok(rx.includes("relayHttpError(res.status, json)"), "lib/rx throws RelayHttpError with the HTTP status");
});
