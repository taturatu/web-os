/**
 * Build plumbing for the proxy gate's non-public protocol
 * (2026-11-29, owner instruction).
 *
 * Two pieces, used by vite.config.ts (all shell flavors) and
 * vite.proxy.config.ts (the proxy host):
 *
 *  1. gateManualChunks — splits lib/proxyGate.ts (the token
 *     issuance module: challenge handling, the computation-family
 *     solver, token management) into its own chunk named "pg", so
 *     the obfuscation below can target exactly that module and
 *     nothing else. The rest of the codebase stays normally
 *     minified and maintainable.
 *
 *  2. gateObfuscatePlugin — strongly obfuscates ONLY that chunk in
 *     generateBundle (i.e. after Rollup + esbuild minification):
 *     string-array encoding (rc4), control-flow flattening, string
 *     splitting, number expressions. Deliberately conservative
 *     where the chunk meets the outside world: globals are NOT
 *     renamed (the chunk's exports are imported by name from other
 *     chunks), object keys are NOT transformed (the module speaks
 *     JSON to the issuer), and self-defending / debug-protection
 *     are off (they break under the shell's CSP and in iframes).
 */
import JavaScriptObfuscator from "javascript-obfuscator";

export function gateManualChunks(id) {
  if (id.includes("/src/lib/proxyGate")) return "pg";
  return undefined;
}

const OBFUSCATOR_OPTIONS = {
  compact: true,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.6,
  deadCodeInjection: false,
  stringArray: true,
  stringArrayEncoding: ["rc4"],
  stringArrayThreshold: 1,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 2,
  stringArrayWrappersChainedCalls: true,
  stringArrayWrappersParametersMaxCount: 4,
  stringArrayWrappersType: "function",
  splitStrings: true,
  splitStringsChunkLength: 5,
  numbersToExpressions: true,
  simplify: true,
  renameGlobals: false,
  renameProperties: false,
  transformObjectKeys: false,
  selfDefending: false,
  debugProtection: false,
  disableConsoleOutput: false,
  ignoreImports: true,
  identifierNamesGenerator: "hexadecimal",
  sourceMap: false,
};

export function gateObfuscatePlugin() {
  return {
    name: "webos-gate-obfuscate",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type !== "chunk") continue;
        // Manual chunks carry no facadeModuleId; match on the
        // chunk's module list instead.
        const moduleIds = Object.keys(item.modules || {});
        if (!moduleIds.some((id) => id.endsWith("src/lib/proxyGate.ts"))) continue;
        const result = JavaScriptObfuscator.obfuscate(item.code, OBFUSCATOR_OPTIONS);
        item.code = result.getObfuscatedCode();
      }
    },
  };
}
