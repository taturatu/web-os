// Unit tests for perf-client5 (2026-12-30):
//   - proxy-host probe policy (lightweight probe / search-only text probe /
//     relaxed interval after readyState complete / same-document de-dupe)
//   - Browser tab-history cap and debounced session saver
// Run with:
//   cd apps/web-os && node --test tests/perf5.test.mjs
// Both TS modules are pure (no DOM), bundled with esbuild into a temp
// dir and imported as ESM — same pattern as tests/browsePass.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "webos-perf5-"));
async function bundle(rel) {
  const outFile = path.join(outDir, path.basename(rel).replace(/\.ts$/, ".mjs"));
  await build({
    entryPoints: [path.join(root, rel)],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: outFile,
    logLevel: "silent",
  });
  return import(pathToFileURL(outFile).href);
}

const probe = await bundle("src/proxy-host/probePolicy.ts");
const session = await bundle("src/apps/browserSessionPolicy.ts");

test("isSearchEngineUrl: search-engine hosts only (mirrors botWall.ts)", () => {
  for (const u of [
    "https://www.google.com/search?q=x",
    "https://google.co.jp/search?q=x",
    "https://www.google.com.au/",
    "https://google.de/",
    "https://www.bing.com/search?q=x",
    "https://bing.com/",
    "https://duckduckgo.com/?q=x",
    "https://www.duckduckgo.com/?q=x",
    "https://html.duckduckgo.com/html/?q=x",
  ]) {
    assert.equal(probe.isSearchEngineUrl(u), true, u);
  }
  for (const u of [
    null,
    "",
    "not a url",
    "https://www.youtube.com/",
    "https://wikipedia.org/wiki/Google",
    "https://notgoogle.com/",
    "https://google.com.evil.example/",
    "https://bing.com.attacker.example/",
    "https://duckduckgo.com.example/",
    "https://example.com/?q=google.com",
  ]) {
    assert.equal(probe.isSearchEngineUrl(u), false, String(u));
  }
});

test("wantBodyTextProbe: body text only for search hosts or non-searchOnly apps", () => {
  const on = (realUrl, opts = {}) =>
    probe.wantBodyTextProbe({
      probeTextCount: 5,
      searchOnly: true,
      realUrl,
      ...opts,
    });
  // Browser (searchOnly): innerText only on search-engine hosts
  assert.equal(on("https://www.google.com/search?q=a"), true);
  assert.equal(on("https://www.bing.com/search?q=a"), true);
  assert.equal(on("https://html.duckduckgo.com/html/?q=a"), true);
  assert.equal(on("https://www.youtube.com/"), false);
  assert.equal(on("https://ja.wikipedia.org/wiki/foo"), false);
  assert.equal(on(null), false);
  // No configured texts at all -> never reads body text
  assert.equal(on("https://www.google.com/", { probeTextCount: 0 }), false);
  // Legacy apps (searchOnly false) keep text probing on their own host
  assert.equal(on("https://muse.ai/", { searchOnly: false }), true);
  assert.equal(on("https://game.example/", { probeTextCount: 1, searchOnly: false }), true);
  assert.equal(on("https://game.example/", { probeTextCount: 0, searchOnly: false }), false);
});

test("nextProbeDelayMs: fast while loading, 6-10s once complete", () => {
  // fast cadence while the document is still loading
  assert.equal(probe.nextProbeDelayMs(2000, "loading"), 2000);
  assert.equal(probe.nextProbeDelayMs(3000, "interactive"), 3000);
  assert.equal(probe.nextProbeDelayMs(300, "loading"), 500); // floor
  // relaxed after complete (5-10 s window; 6 s baseline)
  assert.equal(probe.nextProbeDelayMs(2000, "complete"), 6000);
  assert.equal(probe.nextProbeDelayMs(3000, "complete"), 6000);
  assert.equal(probe.nextProbeDelayMs(8000, "complete"), 8000);
  assert.equal(probe.nextProbeDelayMs(20000, "complete"), 10000); // cap
  // bad base falls back to 2000
  assert.equal(probe.nextProbeDelayMs(NaN, "loading"), 2000);
});

test("isBackToBackProbe: skips a second probe of the same doc within 300ms", () => {
  assert.equal(probe.isBackToBackProbe(1000, 900, 3, 3), true);
  assert.equal(probe.isBackToBackProbe(1000, 900, 4, 3), false); // new document
  assert.equal(probe.isBackToBackProbe(1000, 650, 3, 3), false); // 350ms gap
  assert.equal(probe.isBackToBackProbe(1000, 0, 0, -1), false); // first probe
});

test("pushHistoryEntry: drops forward stack and caps at 300 entries", () => {
  // normal push
  let p = session.pushHistoryEntry(["a", "b", "c"], 0, "x");
  assert.deepEqual(p.history, ["a", "x"]);
  assert.equal(p.index, 1);
  // exactly at the cap: oldest entry falls off
  const full = Array.from({ length: session.TAB_HISTORY_LIMIT }, (_, i) => `u${i}`);
  p = session.pushHistoryEntry(full, full.length - 1, "new");
  assert.equal(p.history.length, session.TAB_HISTORY_LIMIT);
  assert.equal(p.history[0], "u1");
  assert.equal(p.history[p.history.length - 1], "new");
  assert.equal(p.index, session.TAB_HISTORY_LIMIT - 1);
  // below the cap: untouched length
  const short = Array.from({ length: 10 }, (_, i) => `s${i}`);
  p = session.pushHistoryEntry(short, 9, "z");
  assert.equal(p.history.length, 11);
  assert.equal(p.index, 10);
});

test("capHistoryPair: trims oversized persisted histories by oldest entries", () => {
  const big = Array.from({ length: 400 }, (_, i) => `u${i}`);
  let c = session.capHistoryPair(big, 399);
  assert.equal(c.history.length, 300);
  assert.equal(c.history[0], "u100");
  assert.equal(c.index, 299);
  // index pointing before the cut clamps to 0
  c = session.capHistoryPair(big, 10);
  assert.equal(c.index, 0);
  // in-range stays identical
  const small = ["a", "b"];
  c = session.capHistoryPair(small, 1);
  assert.equal(c.history, small);
  assert.equal(c.index, 1);
});

test("createDebouncedSaver: collapses bursts into one save, flush saves now", () => {
  // manual fake timers
  let nextId = 1;
  const timers = new Map();
  const fake = {
    set(fn, ms) {
      const id = nextId++;
      timers.set(id, { fn, ms });
      return id;
    },
    clear(id) {
      timers.delete(id);
    },
  };
  const saved = [];
  const saver = session.createDebouncedSaver((v) => saved.push(v), 600, fake);

  // three rapid changes -> one pending timer with the latest value
  saver.schedule("a");
  saver.schedule("ab");
  saver.schedule("abc");
  assert.equal(timers.size, 1);
  assert.equal(saver.hasPending(), true);
  assert.deepEqual(saved, []);
  // fire the timer
  const [entry] = [...timers.values()];
  assert.equal(entry.ms, 600);
  timers.clear();
  entry.fn();
  assert.deepEqual(saved, ["abc"]);
  assert.equal(saver.hasPending(), false);

  // flush saves immediately and cancels the timer
  saver.schedule("x");
  saver.flush();
  assert.deepEqual(saved, ["abc", "x"]);
  assert.equal(timers.size, 0);
  // flushing with nothing pending is a no-op
  saver.flush();
  assert.deepEqual(saved, ["abc", "x"]);
});
