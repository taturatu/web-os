// Unit tests for the 2026-12-30 "analytics gaps" batch:
//   - session context (lang / device / screen / browser / os / entry ref /
//     Pro state / browse pass) in the /activity batch + GA4 common params
//   - boot outcome block (ok, deferred stages, ms) from trackBootOutcome
//   - proxy block (endpoint, engine, mode, init timings, relay legs, fails,
//     reselect)
//   - gate issuance block (ok/fail/retry/ms/stage) incl. the CustomEvent
//     "webos-gate-metric" bridge (proxyGate → activityAnalytics)
//   - classified error counts, search / share-done / ad-gate / Pro / app-load
//     action events, and the new local aggregate context counters.
//
// Run with:  cd apps/web-os && node --test tests/analytics-gaps.test.mjs
// The modules are bundled with esbuild (dev dependency) into a temp dir and
// imported as ESM, with a minimal browser-like global environment and a mock
// fetch that answers the gate challenge/issue and captures /activity bodies.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function mkStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
  };
}

const ls = mkStorage();
const ss = mkStorage();
const gacalls = [];
const winHandlers = {};
const intervals = [];

if (typeof globalThis.CustomEvent === "undefined") {
  globalThis.CustomEvent = class CustomEvent {
    constructor(type, init) {
      this.type = type;
      this.detail = init?.detail;
    }
  };
}

globalThis.localStorage = ls;
globalThis.sessionStorage = ss;
globalThis.location = { hostname: "web-os-8z3.pages.dev", href: "https://web-os-8z3.pages.dev/" };
globalThis.document = {
  visibilityState: "visible",
  referrer: "",
  documentElement: { lang: "ja" },
  addEventListener: () => {},
  removeEventListener: () => {},
};
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: {
    language: "ja-JP",
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  },
});
globalThis.screen = { width: 1920, height: 1080 };
globalThis.window = {
  addEventListener: (t, fn) => {
    (winHandlers[t] ??= []).push(fn);
  },
  removeEventListener: () => {},
  setInterval: (cb) => {
    intervals.push(cb);
    return intervals.length;
  },
  setTimeout: () => 1,
  clearInterval: () => {},
  dispatchEvent: (ev) => {
    for (const fn of winHandlers[ev.type] ?? []) fn(ev);
    return true;
  },
  gtag: (...args) => gacalls.push(args),
  innerWidth: 1920,
  innerHeight: 1080,
};

const activityBodies = [];
const gateIssueCalls = [];
globalThis.fetch = async (url, init) => {
  const u = String(url);
  const jsonRes = (obj, status = 200) =>
    new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });
  if (u.endsWith("/challenge")) {
    return jsonRes({ c: "x", rnd: "00", salt: "00", rounds: 1, diff: 0, sch: { a: 0, b: 0, p: 0 } });
  }
  if (u.endsWith("/__token") || /\/x\/[^/]+$/.test(u)) {
    gateIssueCalls.push(JSON.parse(init?.body ?? "{}"));
    return jsonRes({ token: "test-gate-token", exp: Date.now() + 30 * 60_000, endpoints: null });
  }
  if (u.includes("/activity")) {
    activityBodies.push(JSON.parse(init.body));
    return jsonRes({ ok: true });
  }
  return new Response("not found", { status: 404 });
};

// Device state: Pro token, browse pass, language mirror.
const b64url = (s) => Buffer.from(s).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
ls.setItem(
  "webos.sys.rx.v1",
  `v1.${b64url(JSON.stringify({ v: 1, rx: 1, k: "t", s: "tester", exp: Math.floor(Date.now() / 1000) + 3600 }))}.sig`,
);
ls.setItem("webos.sys.browsePass.v1", JSON.stringify({ v: 1, sites: [], passes: 1, exp: Date.now() + 3600_000 }));
ls.setItem("webos.sys.lang.v1", "ja");

const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "webos-analytics-gaps-"));
const entry = path.join(outDir, "entry.ts");
fs.writeFileSync(
  entry,
  [
    'export * from "' + path.join(root, "src/lib/activityAnalytics.ts").replace(/\\/g, "/") + '";',
    'export { gaContextSnapshot, gaReferrerInfo, gaMirrorState } from "' +
      path.join(root, "src/lib/gaAnalytics.ts").replace(/\\/g, "/") +
      '";',
  ].join("\n"),
);
const outFile = path.join(outDir, "analytics.mjs");
await build({
  entryPoints: [entry],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: outFile,
  logLevel: "silent",
});
const A = await import(pathToFileURL(outFile).href);

A.initActivityAnalytics();

test("context snapshot: lang / device / screen / browser / os / entry ref / Pro state / browse pass", () => {
  const st = A.activityTrackerState();
  assert.equal(st.ctx.lang, "ja");
  assert.equal(st.ctx.dev, "desktop");
  assert.equal(st.ctx.scr, "xlarge");
  assert.equal(st.ctx.br, "Chrome");
  assert.equal(st.ctx.os, "Windows");
  assert.equal(st.ctx.ref, "direct");
  assert.equal(st.ctx.ent, "pro");
  assert.equal(st.ctx.bp, 1);
  const ref = A.gaReferrerInfo();
  assert.equal(ref.flavour, "direct");
  const snap = A.gaContextSnapshot();
  assert.equal(snap.dev, "desktop");
  assert.equal(snap.ent, "pro");
});

test("trackers accumulate boot / proxy / gate / error state", () => {
  A.trackAction("app_open", { appId: "browser" });
  A.trackBootOutcome({ ok: false, stages: ["cache", "network"], ms: 2345 });
  A.trackProxySelection("fallback");
  A.trackProxyEngine("libcurl", "auto");
  A.trackProxyInitResult(true, 1234);
  A.trackProxyHostResult(true, 2100);
  A.trackProxyLeg("wisp", true, 3);
  A.trackProxyLeg("browse-hedge", true, 2);
  A.trackProxyLeg("browse", false, 1);
  A.trackProxyReselect();
  A.trackGateIssueResult({ ok: true, ms: 800 });
  A.trackGateIssueResult({ ok: false, ms: 400, stage: "issue" });
  A.trackGateIssueResult({ retry: true });
  // CustomEvent bridge used by lib/proxyGate.
  window.dispatchEvent(new CustomEvent("webos-gate-metric", { detail: { ok: true, ms: 500 } }));
  window.dispatchEvent(new CustomEvent("webos-gate-metric", { detail: { retry: true } }));
  A.trackErrorCategory("chunk_load");
  A.trackErrorCategory("chunk_load");
  A.trackShareDone("friend_copy");
  A.trackWebSearch("duckduckgo");
  A.trackAdGateIntro("show");
  A.trackAdGatePass("pass");
  A.trackProActivate("claim");
  A.trackAppLoad("fail", "MusicApp");
  A.trackAppLoad("retry", "MusicApp", 2);

  const st = A.activityTrackerState();
  assert.equal(st.bootPending, true);
  assert.equal(st.proxy.ep, "fallback");
  assert.equal(st.proxy.eng, "libcurl");
  assert.equal(st.proxy.mode, "auto");
  assert.deepEqual(st.proxy.legs, { wisp: 3, hedge: 2 });
  assert.equal(st.proxy.fails, 1);
  assert.equal(st.proxy.reselect, 1);
  assert.equal(st.gate.ok, 2);
  assert.equal(st.gate.fail, 1);
  assert.equal(st.gate.retry, 2);
  assert.equal(st.gate.n, 3);
  assert.equal(st.gate.stage, "issue");
  assert.equal(st.gate.ms, 800 + 400 + 500);
  assert.equal(st.errs.chunk_load, 2);

  const local = A.activityLocalSummary();
  assert.equal(local.actions.app_load_fail, 1);
  assert.equal(local.actions.web_search, 1);
  assert.equal(local.actions.share_done, 1);
  assert.equal(local.actions.ad_gate_pass, 1);
  assert.equal(local.actions.pro_activate, 1);
});

test("first /activity batch carries v3 context + boot/proxy/gate/errs blocks", async () => {
  await sleep(15);
  assert.ok(intervals.length >= 1, "flush interval registered");
  intervals[0]();
  await sleep(40);
  assert.equal(activityBodies.length, 1, "one /activity batch sent");
  const b = activityBodies[0];
  assert.equal(b.v, 3);
  assert.equal(b.lang, "ja");
  assert.equal(b.dev, "desktop");
  assert.equal(b.scr, "xlarge");
  assert.equal(b.br, "Chrome");
  assert.equal(b.os, "Windows");
  assert.equal(b.ref, "direct");
  assert.equal(b.ent, "pro");
  assert.equal(b.bp, 1);
  assert.deepEqual(b.boot, { ok: false, stage: "cache", stages: ["cache", "network"], ms: 2345 });
  assert.equal(b.proxy.ep, "fallback");
  assert.equal(b.proxy.eng, "libcurl");
  assert.equal(b.proxy.mode, "auto");
  assert.equal(b.proxy.ok, true);
  assert.equal(b.proxy.ms, 1234);
  assert.equal(b.proxy.hok, true);
  assert.equal(b.proxy.hms, 2100);
  assert.deepEqual(b.proxy.legs, { wisp: 3, hedge: 2 });
  assert.equal(b.proxy.fails, 1);
  assert.equal(b.proxy.reselect, 1);
  assert.deepEqual(b.gate, { ok: 2, fail: 1, ms: 1700, n: 3, retry: 2, stage: "issue" });
  assert.deepEqual(b.errs, { chunk_load: 2 });
  const types = new Set(b.events.map((e) => e.t));
  for (const t of [
    "app_open",
    "boot_result",
    "proxy_ready",
    "gate_issue",
    "error",
    "share_done",
    "web_search",
    "ad_gate_intro",
    "ad_gate_pass",
    "pro_activate",
    "app_load_fail",
    "app_load_retry",
  ]) {
    assert.ok(types.has(t), `event type ${t} in batch`);
  }
  const bootEv = b.events.find((e) => e.t === "boot_result");
  assert.equal(bootEv.appId, "fail_cache");
  const gateFails = b.events.filter((e) => e.t === "gate_issue" && e.appId.startsWith("fail_"));
  assert.equal(gateFails[0].appId, "fail_issue");
  const proxyEvs = b.events.filter((e) => e.t === "proxy_ready").map((e) => e.appId);
  assert.deepEqual(proxyEvs, ["shell_ok", "host_ok"]);
  // No raw message / query / token text anywhere in the payload.
  const raw = JSON.stringify(b);
  assert.ok(!raw.includes("test-gate-token"));
  assert.ok(!raw.includes("rx"));

  // Local context counters are written when the batch is built.
  const local = A.activityLocalSummary();
  assert.equal(local.context.lang.ja, 1);
  assert.equal(local.context.dev.desktop, 1);
  assert.equal(local.context.scr.xlarge, 1);
  assert.equal(local.context.br.Chrome, 1);
  assert.equal(local.context.os.Windows, 1);
  assert.equal(local.context.ref.direct, 1);
  assert.equal(local.context.ent.pro, 1);
});

test("second batch: pending counters cleared, persistent route labels kept", async () => {
  await sleep(15);
  intervals[0]();
  await sleep(40);
  assert.equal(activityBodies.length, 2);
  const b = activityBodies[1];
  assert.equal(b.boot, undefined);
  assert.equal(b.errs, undefined);
  assert.equal(b.proxy.ep, "fallback");
  assert.equal(b.proxy.eng, "libcurl");
  assert.equal(b.proxy.mode, "auto");
  assert.equal(b.proxy.ok, undefined);
  assert.equal(b.proxy.ms, undefined);
  assert.equal(b.proxy.legs, undefined);
  assert.equal(b.proxy.fails, undefined);
  assert.equal(b.proxy.reselect, undefined);
  // The gate issuance done for the first /activity send itself (ensureGate)
  // was reported through the CustomEvent bridge and lands in this batch.
  assert.equal(b.gate.ok, 1);
  assert.equal(b.gate.n, 1);
  assert.equal(b.gate.fail, 0);
  assert.equal(typeof b.gate.ms, "number");
  assert.ok(b.events.some((e) => e.t === "gate_issue" && e.appId === "ok"));

  // Third batch: no new gate issuance (cached token) → gate block gone too.
  await sleep(15);
  intervals[0]();
  await sleep(40);
  assert.equal(activityBodies.length, 3);
  const b3 = activityBodies[2];
  assert.equal(b3.gate, undefined);
  assert.equal(b3.langs, undefined);
  assert.equal(b3.lang, "ja");
});

test("GA4 mirror: new events + context common params", () => {
  const events = gacalls.map((c) => ({ name: c[1], params: c[2] }));
  const names = new Set(events.map((e) => e.name));
  for (const n of [
    "webos_boot_result",
    "webos_proxy_ready",
    "webos_gate_issue",
    "webos_web_search",
    "webos_share_done",
    "webos_ad_gate_intro",
    "webos_ad_gate_pass",
    "webos_pro_activate",
    "webos_app_load_retry",
    "webos_app_load_fail",
    "webos_error",
  ]) {
    assert.ok(names.has(n), `GA event ${n}`);
  }
  const ws = events.find((e) => e.name === "webos_web_search");
  assert.equal(ws.params.kind, "duckduckgo");
  assert.equal(ws.params.lang, "ja");
  assert.equal(ws.params.device_class, "desktop");
  assert.equal(ws.params.screen_class, "xlarge");
  assert.equal(ws.params.browser_class, "Chrome");
  assert.equal(ws.params.os_class, "Windows");
  assert.equal(ws.params.pro_state, "pro");
  assert.equal(ws.params.browse_pass, 1);
  const bootEv = events.find((e) => e.name === "webos_boot_result");
  assert.equal(bootEv.params.kind, "fail_cache");
  const err = events.find((e) => e.name === "webos_error");
  assert.equal(err.params.kind, "chunk_load");
});

test("free state without tokens is reported as ent=free, bp absent", () => {
  ls.removeItem("webos.sys.rx.v1");
  ls.removeItem("webos.sys.rx.adgate.v1");
  ls.removeItem("webos.sys.browsePass.v1");
  const st = A.activityTrackerState();
  assert.equal(st.ctx.ent, "free");
  assert.equal(st.ctx.bp, undefined);
  // ad-gate-only pass → ent=adgate (never pro)
  const ag = `v1.${b64url(JSON.stringify({ v: 1, rx: 0, k: "a", s: "adgate", exp: Math.floor(Date.now() / 1000) + 3600 }))}.sig`;
  ls.setItem("webos.sys.rx.adgate.v1", ag);
  assert.equal(A.activityTrackerState().ctx.ent, "adgate");
  ls.removeItem("webos.sys.rx.adgate.v1");
  A.stopActivityAnalyticsForTests();
});
