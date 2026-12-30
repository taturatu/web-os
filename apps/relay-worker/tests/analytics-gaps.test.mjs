// Unit tests for the 2026-12-30 "analytics gaps" relay aggregation
// (apps/relay-worker/src/index.js):
//   - actSanitizeContext / actSanitizeBoot / actSanitizeProxy /
//     actSanitizeGate / actSanitizeErrs whitelists
//   - readActivityStats: langs / devices / screens / browsers / oses / refs /
//     proStates / browsePassSessions / boot / proxy / gate / errors /
//     appOpenSessions / funnels (share + ad-gate → Pro + search).
//
// Run with:  node --test apps/relay-worker/tests/analytics-gaps.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  actSanitizeBoot,
  actSanitizeContext,
  actSanitizeErrs,
  actSanitizeGate,
  actSanitizeProxy,
  readActivityStats,
} from "../src/index.js";

function fakeKv(records) {
  const store = new Map(records.map((r, i) => [`act/${1000 + i}-x`, JSON.stringify(r)]));
  return {
    async list({ prefix }) {
      return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) };
    },
    async get(name) {
      return store.get(name) ?? null;
    },
  };
}

test("sanitizers: whitelists reject garbage, keep valid label.", () => {
  const ctx = actSanitizeContext({
    lang: "ja",
    dev: "desktop",
    scr: "xlarge",
    br: "Chrome",
    os: "Windows",
    ref: "external",
    refd: "news.example.com",
    ent: "pro",
    bp: 1,
  });
  assert.deepEqual(ctx, {
    lang: "ja",
    dev: "desktop",
    scr: "xlarge",
    br: "Chrome",
    os: "Windows",
    ref: "external",
    refd: "news.example.com",
    ent: "pro",
    bp: 1,
  });
  assert.deepEqual(actSanitizeContext({ dev: "toaster", os: "<script>", ref: "Bad Ref!", lang: "JA!" }), {});
  assert.equal("refd" in actSanitizeContext({ ref: "direct", refd: "x.com" }), false);

  const boot = actSanitizeBoot({ ok: false, stage: "cache", stages: ["cache", "nope", "network"], ms: 2345 });
  assert.deepEqual(boot, { ok: false, stage: "cache", stages: ["cache", "network"], ms: 2345 });
  assert.deepEqual(actSanitizeBoot({ ok: true }), { ok: true });

  const px = actSanitizeProxy({
    ep: "fallback",
    eng: "libcurl",
    mode: "auto",
    ok: true,
    ms: 1234,
    hok: false,
    hms: 900,
    legs: { wisp: 3, hedge: 2, evil: 9 },
    fails: 1,
    reselect: 1,
  });
  assert.deepEqual(px, {
    ep: "fallback",
    eng: "libcurl",
    mode: "auto",
    ok: true,
    ms: 1234,
    hok: false,
    hms: 900,
    legs: { wisp: 3, hedge: 2 },
    fails: 1,
    reselect: 1,
  });
  assert.equal(actSanitizeProxy({ ep: "evil", eng: "x" }), null);

  assert.deepEqual(actSanitizeGate({ ok: 1, fail: 1, ms: 1200, n: 2, retry: 1, stage: "issue" }), {
    ok: 1,
    fail: 1,
    ms: 1200,
    n: 2,
    retry: 1,
    stage: "issue",
  });
  assert.equal(actSanitizeGate({ ok: 0, fail: 0, n: 0, retry: 0, ms: 0 }), null);

  assert.deepEqual(actSanitizeErrs({ chunk_load: 2, "bad key!": 5, zero: 0 }), { chunk_load: 2 });
  assert.equal(actSanitizeErrs([]), null);
});

test("aggregation: context / boot / proxy / gate / errors / funnels per session", async () => {
  const records = [
    // sid A: Chrome desktop xlarge, ja, direct, pro; boot ok; proxy primary libcurl ok
    {
      ts: 1000,
      sid: "sid-aaaa-0001",
      flavor: "main",
      lang: "ja",
      dev: "desktop",
      scr: "xlarge",
      br: "Chrome",
      os: "Windows",
      ref: "direct",
      ent: "pro",
      bp: 1,
      activeMs: 5000,
      wallMs: 6000,
      boot: { ok: true, ms: 1200 },
      proxy: { ep: "primary", eng: "libcurl", mode: "auto", ok: true, ms: 800, hok: true, hms: 1500, legs: { wisp: 10, hedge: 1 } },
      gate: { ok: 2, fail: 0, ms: 1000, n: 2, retry: 0 },
      events: [
        { t: "app_open", appId: "browser" },
        { t: "share_click", appId: "friend_copy" },
        { t: "share_done", appId: "friend_copy" },
        { t: "ad_gate_intro", appId: "show" },
        { t: "ad_gate_open", appId: "tier1" },
        { t: "ad_gate_pass", appId: "pass" },
        { t: "pro_activate", appId: "claim" },
        { t: "spotlight_search", appId: "app" },
        { t: "web_search", appId: "duckduckgo" },
        { t: "boot_result", appId: "ok" },
      ],
    },
    // sid A second batch: context change (macOS → latest wins), proxy leg adds, gate retry, errors
    {
      ts: 2000,
      sid: "sid-aaaa-0001",
      flavor: "main",
      os: "macOS",
      ent: "pro",
      activeMs: 3000,
      wallMs: 9000,
      boot: { ok: true, ms: 1300 },
      proxy: { ep: "primary", eng: "libcurl", mode: "auto", legs: { browse: 2 }, fails: 1, reselect: 1 },
      gate: { ok: 0, fail: 0, ms: 0, n: 0, retry: 1 },
      errs: { chunk_load: 2 },
      events: [],
    },
    // sid B: mobile / Android / small; boot fail cache+network; proxy fallback epoxy; adgate only
    {
      ts: 3000,
      sid: "sid-bbbb-0002",
      flavor: "cf",
      lang: "en",
      dev: "mobile",
      scr: "small",
      br: "Chrome",
      os: "Android",
      ref: "hub-f5si",
      ent: "adgate",
      activeMs: 4000,
      wallMs: 5000,
      boot: { ok: false, stage: "cache", stages: ["cache", "network"], ms: 9000 },
      proxy: { ep: "fallback", eng: "epoxy", mode: "wisp", ok: false, ms: 6000, hok: false, hms: 7000 },
      gate: { ok: 0, fail: 1, ms: 2500, n: 1, retry: 0, stage: "issue" },
      errs: { unhandledrejection: 1, chunk_load: 1 },
      events: [
        { t: "app_open", appId: "music" },
        { t: "ad_gate_intro", appId: "cancel" },
        { t: "app_load_fail", appId: "MusicApp" },
      ],
    },
    // sid C: old client (no new fields) must not break anything
    {
      ts: 4000,
      sid: "sid-cccc-0003",
      flavor: "main",
      activeMs: 2000,
      wallMs: 2000,
      events: [{ t: "app_open", appId: "browser" }],
    },
  ];

  const s = await readActivityStats(fakeKv(records));
  assert.equal(s.sessions, 3);
  assert.deepEqual(s.langs, { ja: 1, en: 1 });
  assert.deepEqual(s.devices, { desktop: 1, mobile: 1 });
  assert.deepEqual(s.screens, { xlarge: 1, small: 1 });
  assert.deepEqual(s.browsers, { Chrome: 2 });
  assert.deepEqual(s.oses, { macOS: 1, Android: 1 });
  assert.deepEqual(s.refs, { direct: 1, "hub-f5si": 1 });
  assert.deepEqual(s.proStates, { pro: 1, adgate: 1 });
  assert.equal(s.browsePassSessions, 1);

  assert.equal(s.boot.sessions, 2);
  assert.equal(s.boot.ok, 1);
  assert.equal(s.boot.fail, 1);
  assert.equal(s.boot.avgMs, Math.round((1300 + 9000) / 2));
  assert.deepEqual(s.boot.deferred, { cache: 1, network: 1 });

  assert.deepEqual(s.proxy.endpoints, { primary: 1, fallback: 1 });
  assert.deepEqual(s.proxy.engines, { libcurl: 1, epoxy: 1 });
  assert.deepEqual(s.proxy.modes, { auto: 1, wisp: 1 });
  assert.equal(s.proxy.initOk, 1);
  assert.equal(s.proxy.initFail, 1);
  assert.equal(s.proxy.avgInitMs, Math.round((800 + 6000) / 2));
  assert.equal(s.proxy.hostOk, 1);
  assert.equal(s.proxy.hostFail, 1);
  assert.equal(s.proxy.avgHostMs, Math.round((1500 + 7000) / 2));
  assert.deepEqual(s.proxy.legs, { wisp: 10, hedge: 1, browse: 2 });
  assert.equal(s.proxy.fails, 1);
  assert.equal(s.proxy.reselect, 1);

  assert.equal(s.gate.ok, 2);
  assert.equal(s.gate.fail, 1);
  assert.equal(s.gate.retry, 1);
  assert.equal(s.gate.sessions, 2);
  assert.equal(s.gate.okSessions, 1);
  assert.equal(s.gate.failSessions, 1);
  assert.equal(s.gate.avgMs, Math.round((1000 + 2500) / 3));
  assert.deepEqual(s.gate.failStages, { issue: 1 });

  assert.deepEqual(s.errors, { chunk_load: 3, unhandledrejection: 1 });
  assert.deepEqual(s.appOpenSessions, { browser: 2, music: 1 });

  assert.deepEqual(s.funnels.adGate, { intro: 2, open: 1, pass: 1, invalid: 0, claim: 1 });
  assert.deepEqual(s.funnels.share, { click: 1, done: 1 });
  assert.deepEqual(s.funnels.search, { spotlight: 1, web: 1 });
  assert.equal(s.funnels.boot.ok, 1);

  // Existing fields still intact.
  assert.equal(s.byApp.app_load_fail.MusicApp, 1);
  assert.equal(s.byApp.web_search.duckduckgo, 1);
  assert.equal(s.actions.app_open, 3);
});
