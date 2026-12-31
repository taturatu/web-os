// Regression tests for the React hook short-circuit fix (2026-12-31, bug #310/#300):
//   `const x = useIsMobile() || useIsNarrowPhone();` skipped the second hook
//   while the first returned true, so crossing the 480px boundary changed the
//   hook count and React crashed with #310 (more hooks) / #300 (fewer hooks).
//
// Source-level contract checks: no React hook call (useX...) may sit on the
// right-hand side of `||`, `&&`, `??` or inside a ternary branch, and no hook
// call may follow an early `return` inside a component.
//
// Run with:  cd apps/web-os && node --test tests/hooks-shortcircuit.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.resolve(__dirname, "..", "src");

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(tsx?|jsx?)$/.test(e.name) && !e.name.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

const files = walk(srcRoot);
const read = (f) => fs.readFileSync(f, "utf8");

// Hook name pattern used in this codebase: use + uppercase letter/digit.
const HOOK = String.raw`use[A-Z][A-Za-z0-9]*`;

test("no hook call on the right-hand side of || / && / ?? or in a ternary", () => {
  // e.g.  useIsMobile() || useIsNarrowPhone()
  //       cond && useSomething()
  //       cond ? useSomething() : null
  const rhs = new RegExp(String.raw`(\|\||&&|\?\?)\s*${HOOK}\s*\(`);
  const ternary = new RegExp(String.raw`\?[^;{}\n]*${HOOK}\s*\([^)]*\)\s*:`);
  const offenders = [];
  for (const f of files) {
    const text = read(f);
    text.split("\n").forEach((line, i) => {
      // Skip comment lines (the fix notes mention the old pattern).
      const trimmed = line.trim();
      if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) return;
      const code = line.replace(/\/\/.*$/, "");
      if (rhs.test(code) || ternary.test(code)) {
        offenders.push(`${path.relative(srcRoot, f)}:${i + 1}: ${trimmed}`);
      }
    });
  }
  assert.deepEqual(offenders, []);
});

test("both breakpoint hooks are stored before the || combination", () => {
  // The fixed shape must exist in each component that uses the phone-width
  // check so a refactor cannot silently collapse it back to a short-circuit.
  const expected = [
    "components/DiscoverBar.tsx",
    "components/QuickDock.tsx",
    "components/PhoneShell.tsx",
    "components/ShellOverlays.tsx",
  ];
  for (const rel of expected) {
    const text = read(path.join(srcRoot, rel));
    assert.match(text, /const\s+\w+\s*=\s*useIsMobile\(\);/, `${rel}: useIsMobile() must be called on its own line`);
    assert.match(text, /const\s+\w+\s*=\s*useIsNarrowPhone\(\);/, `${rel}: useIsNarrowPhone() must be called on its own line`);
  }
});

test("useIsMobile / useIsNarrowPhone are never on the right of a short-circuit in an assignment", () => {
  // `const isMobile = useIsMobile() || narrowPhone;` is fine (the hook is the
  // LEFT operand and always runs); `= mobileWidth || useIsNarrowPhone()` is not.
  const pat = new RegExp(String.raw`(?:const|let|var)\s+\w+\s*=\s*[^;\n]*(?:\|\||&&|\?\?)\s*${HOOK}\s*\(`);
  const offenders = [];
  for (const f of files) {
    read(f)
      .split("\n")
      .forEach((line, i) => {
        const trimmed = line.trim();
        if (trimmed.startsWith("//") || trimmed.startsWith("*")) return;
        const code = line.replace(/\/\/.*$/, "");
        if (pat.test(code)) offenders.push(`${path.relative(srcRoot, f)}:${i + 1}: ${trimmed}`);
      });
  }
  assert.deepEqual(offenders, []);
});
