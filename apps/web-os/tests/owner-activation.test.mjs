// Unit tests for the 2026-12-31 owner-certificate one-tap activation
// (Settings → 開発者): developer mode alone never issues the rx owner
// token (kind "o"); the shared OwnerActivation card shows its status
// and calls the same relay issuance path as RxPanel (claimRxOwner).
//
// Run with:  cd apps/web-os && node --test tests/owner-activation.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("OwnerActivation: shared card reuses claimRxOwner (no client-made token, no direct relay call)", () => {
  const src = read("src/components/OwnerActivation.tsx");
  assert.ok(src.includes('from "../lib/rx"'), "uses lib/rx");
  assert.ok(src.includes("claimRxOwner"), "calls the shared relay issuance function");
  assert.ok(src.includes("useRx()"), "reactive on the verified rx cache");
  assert.ok(src.includes('st.kind === "o"'), "owner cert is the kind \"o\" token");
  assert.ok(src.includes('t("取得済み")') && src.includes('t("未取得")'), "shows 取得済み / 未取得");
  assert.ok(src.includes('t("所有者として有効化（Pro・集計を解錠）")'), "one-tap activation label");
  // never mints a token or calls the relay route directly from the UI
  assert.equal(src.includes('"/rx/owner"'), false, "no direct relay route string in the UI");
  assert.equal(src.includes("apiPost("), false, "no direct POST from the UI");
  assert.equal(/\bfetch\s*\(/.test(src), false, "no direct fetch in the UI");
  // the owner account rule matches RxPanel (case-insensitive tachan5)
  assert.ok(src.includes('OWNER_ACCOUNT_ID = "tachan5"'));
  assert.ok(src.includes("toLowerCase()"));
  // not signed in as Tachan5 -> guide to the existing account screen
  assert.ok(src.includes('setPendingSettingsConcept("account")'), "opens Settings → アカウント");
  assert.ok(src.includes("Tachan5"), "names the owner account in the guidance");
});

test("DeveloperPanel (設定→開発者): owner status card + one-tap activation on notOwner", () => {
  const src = read("src/components/DeveloperPanel.tsx");
  assert.ok(
    src.includes('import { OwnerActivationCard, useOwnerCert } from "./OwnerActivation"'),
    "imports the shared card",
  );
  assert.ok(src.includes('<OwnerActivationCard variant="full"'), "full status card in the developer dashboard");
  const compact = src.match(/<OwnerActivationCard variant="compact"/g) ?? [];
  assert.ok(compact.length >= 2, "feedback + ratings notOwner states offer the same activation");
  assert.ok(
    src.includes('ownerCert.owner && state.kind === "notOwner"'),
    "auto-reloads the inbox once the owner token exists",
  );
});

test("VisitStatsPanel / ActivityPanel: notOwner states offer the same one-tap activation", () => {
  for (const rel of ["src/components/VisitStatsPanel.tsx", "src/components/ActivityPanel.tsx"]) {
    const src = read(rel);
    assert.ok(src.includes('from "./OwnerActivation"'), `${rel} imports the shared card`);
    assert.ok(src.includes('<OwnerActivationCard variant="compact"'), `${rel} renders the compact card`);
    assert.ok(
      src.includes('ownerCert.owner && state.kind === "notOwner"'),
      `${rel} retries the owner read after activation`,
    );
  }
});

test("OwnerActivation i18n: every Japanese key used by the card has a dictionary entry", () => {
  const dict = read("src/lib/i18n/developerPanel.ts");
  const comp = read("src/components/OwnerActivation.tsx");
  const keys = [...comp.matchAll(/\bt\(\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(keys.length >= 10, "card has translatable strings");
  for (const k of new Set(keys)) {
    assert.ok(dict.includes(JSON.stringify(k)), `dict has key: ${k}`);
  }
});

test("relay rules untouched: RxPanel still claims through the same owner path", () => {
  const rx = read("src/lib/rx.ts");
  assert.ok(rx.includes('apiPost("/rx/owner", {}, session.token)'), "claimRxOwner posts to /rx/owner with the session token");
  assert.ok(rx.includes('return isRxNow() && getRxState().kind === "o"'), "isRxOwner checks kind \"o\"");
  const rxPanel = read("src/apps/RxPanel.tsx");
  assert.ok(rxPanel.includes("claimRxOwner"), "RxPanel shares the same issuance function");
});
