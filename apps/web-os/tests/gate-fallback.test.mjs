// Unit tests for the replica-relay fallback in lib/proxyGate
// (2027-01-01): issuance and data fetches pinned to the primary
// relay host failed at the network layer on the owner's device
// while both relays were healthy. On a network error / timeout the
// client must re-issue against the replica relay (first host label
// + "-2", derived from ISSUER_BASE) and send data there; an HTTP
// refusal must NOT be retried around.
// Run with: cd apps/web-os && node --test tests/gate-fallback.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "webos-gatefb-"));
let bundleSeq = 0;
async function freshGate() {
  bundleSeq += 1;
  const outFile = path.join(outDir, `proxyGate-${bundleSeq}.mjs`);
  await build({
    entryPoints: [path.join(root, "src/lib/proxyGate.ts")],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: outFile,
    logLevel: "silent",
  });
  return import(pathToFileURL(outFile).href);
}

function installStorage() {
  const make = () => {
    const m = new Map();
    return {
      getItem: (k) => (m.has(k) ? m.get(k) : null),
      setItem: (k, v) => m.set(k, String(v)),
      removeItem: (k) => m.delete(k),
    };
  };
  globalThis.sessionStorage = make();
  globalThis.localStorage = make();
}

const CHALLENGE = {
  c: "test-challenge",
  rnd: "00112233445566778899aabbccddeeff",
  salt: "ffeeddccbbaa99887766554433221100",
  rounds: 0,
  diff: 0,
  sch: { a: 0, b: 0, p: 0 },
};
function jsonRes(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}
const isReplica = (url) => url.includes("-2.");
const isChallenge = (url) => url.endsWith("/challenge");
const isIssue = (url) => /\/(__token|x\/[^/]+)$/.test(url);

test("issuance falls back to replica on network error; data follows", async () => {
  installStorage();
  const seen = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    seen.push(u);
    if (!isReplica(u)) throw new TypeError("fetch failed");
    if (isChallenge(u)) return jsonRes(CHALLENGE);
    if (isIssue(u)) return jsonRes({ token: "tok-replica", exp: Date.now() + 600_000, endpoints: null });
    if (u.endsWith("/visit/stats")) return jsonRes({ ok: true });
    throw new Error(`unexpected ${u}`);
  };
  const gate = await freshGate();
  const res = await gate.gateFetch(gate.relayEndpoint("/visit/stats"), {
    method: "POST",
    body: "{}",
  });
  assert.equal(res.status, 200);
  assert.ok(seen.some((u) => isReplica(u) && u.endsWith("/visit/stats")), seen.join(","));
  // Active relay is remembered: later endpoints name the replica.
  assert.ok(gate.relayEndpoint("/visit/stats").includes("-2."));
});

test("data network error switches relay, re-issues, retries stats POST", async () => {
  installStorage();
  const seen = [];
  let primaryDataDown = true;
  globalThis.fetch = async (url) => {
    const u = String(url);
    seen.push(u);
    if (isChallenge(u)) return jsonRes(CHALLENGE);
    if (isIssue(u))
      return jsonRes({
        token: isReplica(u) ? "tok-replica" : "tok-primary",
        exp: Date.now() + 600_000,
        endpoints: null,
      });
    if (u.endsWith("/visit/stats")) {
      if (!isReplica(u) && primaryDataDown) throw new TypeError("fetch failed");
      return jsonRes({ ok: true });
    }
    throw new Error(`unexpected ${u}`);
  };
  const gate = await freshGate();
  await gate.ensureGate();
  assert.ok(!gate.relayEndpoint("/visit/stats").includes("-2."));
  const res = await gate.gateFetch(gate.relayEndpoint("/visit/stats"), {
    method: "POST",
    body: "{}",
  });
  assert.equal(res.status, 200);
  assert.ok(seen.some((u) => isReplica(u) && isIssue(u)), seen.join(","));
  assert.ok(seen.some((u) => isReplica(u) && u.endsWith("/visit/stats")), seen.join(","));
  primaryDataDown = false;
});

test("HTTP refusal on issuance is not retried on the replica", async () => {
  installStorage();
  const seen = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    seen.push(u);
    return jsonRes({ error: "forbidden" }, 403);
  };
  const gate = await freshGate();
  await assert.rejects(() => gate.ensureGate(), /HTTP 403/);
  assert.ok(seen.every((u) => !isReplica(u)), seen.join(","));
});
