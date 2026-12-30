// Unit tests for the external-site browsing allowance + browse pass
// (2026-12-30). Run with:
//   cd apps/web-os && node --test tests/browsePass.test.mjs
// The TS module is bundled with esbuild (already in the workspace
// node_modules) into a temp file and imported as ESM.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "webos-browsepass-"));
const outFile = path.join(outDir, "browsePass.mjs");
await build({
  entryPoints: [path.join(root, "src/lib/browsePass.ts")],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: outFile,
  logLevel: "silent",
});
const bp = await import(pathToFileURL(outFile).href);

class MemoryStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
  clear() {
    this.map.clear();
  }
}

function resetStorage() {
  globalThis.localStorage = new MemoryStorage();
}

const HOUR = 3600 * 1000;
const T0 = 1_800_000_000_000;

// ① Exempt domains (search engines, learning/dev, Web OS own/hub) are
// never counted against the free allowance.
test("1. exempt domains are not counted", () => {
  resetStorage();
  const urls = [
    "https://www.google.com/search?q=test",
    "https://www.google.co.jp/search?q=test",
    "https://search.yahoo.co.jp/search?p=test",
    "https://www.yahoo.com/",
    "https://www.bing.com/search?q=test",
    "https://duckduckgo.com/?q=test",
    "https://html.duckduckgo.com/html/?q=test",
    "https://search.brave.com/search?q=test",
    "https://ja.wikipedia.org/wiki/Test",
    "https://scratch.mit.edu/projects/1",
    "https://qiita.com/items/1",
    "https://zenn.dev/articles/1",
    "https://github.com/taturatu/web-os",
    "https://www.nhk.or.jp/news/",
    "https://quizlet.com/jp/1",
    "https://kahoot.it/",
    "https://web-os-8z3.pages.dev/",
    "https://tatu777.f5.si/",
    "https://taturatu.github.io/web-os/",
    "https://web-os-tatu.web.app/",
    "https://stage-nine-psi.vercel.app/",
    "https://web-os-relay.tatukoba115.workers.dev/",
    "about:newtab",
  ];
  for (const url of urls) {
    const d = bp.consumeBrowseAccess(url, T0);
    assert.equal(d.allowed, true, `should allow ${url}`);
    assert.ok(
      d.reason === "exempt" || d.reason === "non-http",
      `expected exempt/non-http for ${url}, got ${d.reason}`,
    );
  }
  assert.equal(bp.loadBrowsePass().sites.length, 0);
});

// ② Several pages / subdomains of one domain count as ONE site.
test("2. same domain multiple pages count as one site", () => {
  resetStorage();
  assert.equal(bp.consumeBrowseAccess("https://example.com/a", T0).allowed, true);
  assert.equal(bp.consumeBrowseAccess("https://www.example.com/b?x=1", T0).allowed, true);
  assert.equal(bp.consumeBrowseAccess("https://news.example.com/c", T0).allowed, true);
  const st = bp.loadBrowsePass();
  assert.equal(st.sites.length, 1);
  assert.equal(st.sites[0], "example.com");
  // Two-label ccTLD domains stay distinct.
  bp.consumeBrowseAccess("https://a.co.jp/", T0);
  bp.consumeBrowseAccess("https://b.co.jp/", T0);
  assert.equal(bp.loadBrowsePass().sites.length, 3);
});

// ③ Five unique sites pass free.
test("3. up to 5 unique sites are allowed without a pass", () => {
  resetStorage();
  for (let i = 1; i <= 5; i++) {
    const d = bp.consumeBrowseAccess(`https://site${i}.com/page-${i}`, T0);
    assert.equal(d.allowed, true, `site${i} should pass`);
    assert.equal(d.reason, "free-slot");
  }
  assert.equal(bp.loadBrowsePass().sites.length, 5);
});

// ④ The 6th unique site requires the pass; counted sites stay free.
test("4. 6th unique site is gated and asks for the pass", () => {
  resetStorage();
  for (let i = 1; i <= 5; i++) bp.consumeBrowseAccess(`https://site${i}.com/`, T0);
  const sixth = bp.consumeBrowseAccess("https://site6.com/", T0);
  assert.equal(sixth.allowed, false);
  assert.equal(sixth.reason, "gated");
  assert.equal(sixth.site, "site6.com");
  assert.equal(bp.consumeBrowseAccess("https://site7.com/", T0).allowed, false);
  // Revisiting one of the five counted sites is still allowed.
  assert.equal(bp.consumeBrowseAccess("https://site1.com/other", T0).allowed, true);
  // Exempt sites still pass while gated.
  assert.equal(bp.consumeBrowseAccess("https://www.google.com/", T0).allowed, true);
  assert.equal(bp.loadBrowsePass().sites.length, 5);
  assert.equal(bp.wouldBlockBrowse("https://site6.com/", bp.loadBrowsePass(), T0), true);
});

// ⑤ First ad-gate pass = 168 h (1 week); UI wording never mentions the
// shorter later duration or a "second time onward" rule.
test("5. first pass is 168h and UI wording has no hidden schedule", () => {
  resetStorage();
  for (let i = 1; i <= 5; i++) bp.consumeBrowseAccess(`https://site${i}.com/`, T0);
  const next = bp.grantBrowsePassFromAdGate(T0);
  assert.equal(next.passes, 1);
  assert.equal(next.exp, T0 + 168 * HOUR);
  assert.equal(bp.isBrowsePassActive(next, T0 + 168 * HOUR - 1), true);
  assert.equal(bp.isBrowsePassActive(next, T0 + 168 * HOUR + 1), false);
  // Once active, the 6th site passes through the pass.
  const viaPass = bp.consumeBrowseAccess("https://site6.com/", T0 + 1000);
  assert.equal(viaPass.allowed, true);
  assert.equal(viaPass.reason, "pass");
  // Gated again after expiry (the pass used the slot without adding it
  // to the free list).
  const afterExpiry = bp.consumeBrowseAccess("https://site6.com/", T0 + 168 * HOUR + 1);
  assert.equal(afterExpiry.allowed, false);
  assert.equal(afterExpiry.reason, "gated");

  // Wording check on the visible UI + i18n dictionary.
  const uiFiles = [
    path.join(root, "src/apps/BrowsePassGate.tsx"),
    path.join(root, "src/lib/i18n/browsePass.ts"),
  ];
  const uiText = uiFiles.map((f) => fs.readFileSync(f, "utf8")).join("\n");
  assert.equal(uiText.includes("48時間"), false);
  assert.equal(uiText.includes("2回目以降"), false);
  assert.equal(/48\s*(hours?|h\b)/i.test(uiText), false);
  assert.equal(/second time|2nd time/i.test(uiText), false);
});

// ⑥ Second and later ad-gate passes = 48 h, and an active pass is
// never shortened by another pass.
test("6. second pass is 48h and never shortens an active pass", () => {
  resetStorage();
  const first = bp.grantBrowsePassFromAdGate(T0);
  assert.equal(first.exp, T0 + 168 * HOUR);
  // While the first (longer) pass is still active, another ad pass must
  // not shorten the expiry.
  const early = bp.grantBrowsePassFromAdGate(T0 + 10 * HOUR);
  assert.equal(early.passes, 2);
  assert.equal(early.exp >= first.exp, true);
  // After the first pass expired, the next pass lasts 48 h.
  resetStorage();
  bp.grantBrowsePassFromAdGate(T0);
  const t1 = T0 + 168 * HOUR + 1000;
  const second = bp.grantBrowsePassFromAdGate(t1);
  assert.equal(second.passes, 2);
  assert.equal(second.exp, t1 + 48 * HOUR);
  assert.equal(bp.isBrowsePassActive(second, t1 + 48 * HOUR - 1), true);
  assert.equal(bp.isBrowsePassActive(second, t1 + 48 * HOUR + 1), false);
});

// ⑦ Pro entitlement is untouched: own slot only, no Pro token or
// ad-gate slot writes, and Pro verification never reads the pass.
test("7. browse pass is separate from Pro", () => {
  resetStorage();
  for (let i = 1; i <= 5; i++) bp.consumeBrowseAccess(`https://s${i}.com/`, T0);
  bp.grantBrowsePassFromAdGate(T0);
  bp.consumeBrowseAccess("https://s6.com/", T0 + 1000);
  assert.equal(bp.isBrowsePassActive(bp.loadBrowsePass(), T0 + 1000), true);
  assert.equal(globalThis.localStorage.getItem("webos.sys.rx.v1"), null);
  assert.equal(globalThis.localStorage.getItem("webos.sys.rx.adgate.v1"), null);
  assert.equal(globalThis.localStorage.getItem("webos.sys.rx.localpass.v1"), null);
  assert.ok(globalThis.localStorage.getItem(bp.BROWSE_PASS_STORAGE_KEY));
  assert.notEqual(bp.BROWSE_PASS_STORAGE_KEY, "webos.sys.rx.v1");
  assert.notEqual(bp.BROWSE_PASS_STORAGE_KEY, "webos.sys.rx.adgate.v1");

  // Static guarantee: the Pro verifier and isRxNow never consult the pass.
  const rxSrc = fs.readFileSync(path.join(root, "src/lib/rx.ts"), "utf8");
  const verifyStart = rxSrc.indexOf("export async function verifyRxToken");
  const verifyEnd = rxSrc.indexOf("export async function verifyAdGatePassToken");
  assert.ok(verifyStart >= 0 && verifyEnd > verifyStart);
  const verifyBlock = rxSrc.slice(verifyStart, verifyEnd);
  assert.equal(/browsePass|BROWSE_PASS|browse_pass/i.test(verifyBlock), false);
  const rxNowStart = rxSrc.indexOf("export function isRxNow");
  const rxNowEnd = rxSrc.indexOf("export function getRxState");
  assert.ok(rxNowStart >= 0 && rxNowEnd > rxNowStart);
  const rxNowBlock = rxSrc.slice(rxNowStart, rxNowEnd);
  assert.equal(/browsePass|BROWSE_PASS|browse_pass/i.test(rxNowBlock), false);

  // The browse-pass module itself never imports rx or writes its slots.
  const bpSrc = fs.readFileSync(path.join(root, "src/lib/browsePass.ts"), "utf8");
  assert.equal(/from\s+["']\.\/rx["']/.test(bpSrc), false);
  assert.equal(bpSrc.includes("webos.sys.rx.v1"), false);
  assert.equal(bpSrc.includes("webos.sys.rx.adgate.v1"), false);
});
