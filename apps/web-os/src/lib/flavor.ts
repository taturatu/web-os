/**
 * Build-flavor detection for catalogue-level differences between the
 * main build and the Cloudflare-only build (VITE_WISP_ONLY=cloudflare,
 * deployed to iexp6066q94yj0cwbmnrtltay.pages.dev).
 *
 * Why not reuse WISP_ONLY from lib/wisp? vite.config.ts imports the
 * app registry in a Node context (where import.meta.env is undefined)
 * to generate the release manifest, and lib/wisp evaluates env reads
 * at module top level — importing it from the registry/services would
 * crash config loading. This module reads the flag defensively
 * instead: the direct import.meta.env access is the canonical Vite
 * pattern (statically replaced in client builds), the try/catch
 * absorbs the Node-context TypeError, and the process.env fallback
 * keeps config-time detection consistent with the env the vite
 * build itself receives (deploy-cf.sh sets VITE_WISP_ONLY in the
 * process environment).
 */
let viteWispOnly: string | undefined;
try {
  viteWispOnly = import.meta.env.VITE_WISP_ONLY;
} catch {
  viteWispOnly = undefined;
}

const nodeWispOnly = (
  globalThis as {
    process?: { env?: Record<string, string | undefined> };
  }
).process?.env?.VITE_WISP_ONLY;

/** True only in the Cloudflare-only build. */
export const IS_CF_FLAVOR = (viteWispOnly ?? nodeWispOnly) === "cloudflare";

/* ------------------------------------------------------------------
 * Lite flavor (2026-11-28, user request): a separate build for
 * low-spec devices / slow networks, deployed to its own Pages
 * project (ty0sz5mlwa3s6402p1shyuqtq.pages.dev) with VITE_FLAVOR=lite. Same
 * defensive read pattern as the Wisp flag above: the client build
 * gets the statically replaced import.meta.env value, the Node
 * config context falls back to process.env (deploy-lite.sh sets
 * VITE_FLAVOR in the process environment). The lite build differs
 * from the main build ONLY where IS_LITE_FLAVOR gates it (app
 * catalogue, default installs, bundle stubs, pruned assets) — the
 * main and CF builds are unaffected.
 * ------------------------------------------------------------------ */
let viteFlavor: string | undefined;
try {
  viteFlavor = import.meta.env.VITE_FLAVOR;
} catch {
  viteFlavor = undefined;
}

const nodeFlavor = (
  globalThis as {
    process?: { env?: Record<string, string | undefined> };
  }
).process?.env?.VITE_FLAVOR;

const flavorValue = viteFlavor ?? nodeFlavor;

/**
 * True in the Lite builds — both the original Lite edition
 * (VITE_FLAVOR=lite) and the Lite Direct edition below
 * (VITE_FLAVOR=litedirect), which shares Lite's catalogue /
 * bundle / asset pruning exactly and differs only in its network
 * routes. Catalogue-level gating keys off this flag, so the
 * Direct edition inherits every Lite difference.
 */
export const IS_LITE_FLAVOR =
  flavorValue === "lite" || flavorValue === "litedirect";

/* ------------------------------------------------------------------
 * InstaBox-only flavor (2026-11-28, user request): a separate build
 * whose network routes are pinned to the self-hosted route — self-hosted is a
 * cloud InstaBox instance running the Wisp server that is already
 * the main build's primary endpoint. Deployed to its own Pages
 * project (qbr7z6h9vvop1415ojbox6k8k.pages.dev — a random,
 * unguessable subdomain since 2026-11-28, formerly web-os-home)
 * with VITE_FLAVOR=instabox.
 * In this build:
 *  - the primary Wisp slot resolves to self-hosted (via a bridge Worker —
 *    the new shell origin cannot be added to self-hosted's own Origin
 *    allowlist, and self-hosted must not be modified);
 *  - the fallback slot is this flavor's Cloudflare Wisp worker
 *    (web-os-wisp-homecf), engaged only when the self-hosted handshake
 *    fails — owner decision 2026-12-02, superseding the 2026-11-28
 *    "no Cloudflare fallback" pinning now that self-hosted runs a
 *    planned-suspend schedule. As everywhere else, the addresses
 *    themselves arrive in the gate issuer's endpoint map; no
 *    endpoint address ships in the bundle;
 *  - the native-TLS proxy relay (Cloudflare Worker /fetch, /browse)
 *    is disabled: proxied traffic rides Wisp for every host. The
 *    relay's DATA routes (gate issuance, /feedback, /activity,
 *    /visit/stats, /feedback/inbox) are used like every other flavor
 *    since 2026-12-31 — feedback, ratings and automatic error
 *    reports from this build reach the relay directly.
 * The main, CF and Lite builds never set the flag and are
 * unaffected. Design record: web-os-renovation-progress-20261126.md.
 * ------------------------------------------------------------------ */

/** True only in the InstaBox-only build. */
export const IS_INSTABOX_FLAVOR = flavorValue === "instabox";

/* ------------------------------------------------------------------
 * Lite Direct flavor (2026-11-28, user request): a SECOND lite
 * edition, deployed to its own Pages project
 * (i8simgsy86wsncnng61o2v8pj.pages.dev) with VITE_FLAVOR=litedirect. The
 * original Lite edition stays exactly as it is; this edition is
 * the same lightweight build (IS_LITE_FLAVOR is true, so the
 * catalogue, stubs and pruning are identical) with ONE difference:
 * its Wisp routes never pass through the home connection. Both
 * endpoint slots are pinned to a dedicated twin bridge Worker
 * (web-os-wisp-litedirect) whose upstream is self-hosted's direct-only
 * Wisp server (port 3002), so proxied traffic exits from the
 * InstaBox server's own IP — never via the tablet/home exit that
 * the shared port-3001 server prefers, and there is no fallback
 * route that could land on the home side. The native-TLS relay
 * stays enabled (it terminates at Cloudflare, not at the home
 * connection), so app functionality matches the Lite edition.
 * ------------------------------------------------------------------ */

/** True only in the Lite Direct build. */
export const IS_LITE_DIRECT_FLAVOR = flavorValue === "litedirect";

/* ------------------------------------------------------------------
 * ChromeOS-dedicated flavor (2026-12-09, user instruction: "make
 * the Chromebook mode a separate site"). A dedicated build deployed
 * to its own Pages project (1ld6dxueab30cuj7zw0x67d8a.pages.dev)
 * with VITE_FLAVOR=chromeos that boots straight into what the other
 * editions reach through Chromebook mode: lib/chromebookMode's
 * isChromebookMode() is build-pinned ON in this flavor, so the CB
 * profile (webos.cb.* stores, chromeos theme + desktop shell
 * invariant, CHROMEBOOK_DEFAULT_APP_IDS) is the ONLY profile this
 * edition has — there is no mode flag to flip and no normal profile
 * to fall back to, which structurally removes the mode-toggle /
 * shellMode-poisoning failure class the mode had in the main
 * edition. Everything else follows the MAIN edition's posture
 * (owner-aligned design decision, recorded 2026-12-09): the entry
 * password gate (IS_HOME_ROUTE_FLAVOR is true for this flavor),
 * the main Wisp bridge pair from the gate issuer's endpoint map
 * (residential exit, Pro claim rules unchanged), and per-edition
 * manifest/chunk encryption under this edition's OWN keys
 * (manifest_enc_key_chromeos / chunk_enc_key_chromeos).
 * ------------------------------------------------------------------ */

/** True only in the ChromeOS-dedicated build. */
export const IS_CHROMEOS_FLAVOR = flavorValue === "chromeos";

/**
 * True only in the MAIN build (web-os-8z3.pages.dev): the one build
 * that sets neither VITE_FLAVOR (lite / litedirect / instabox) nor
 * VITE_WISP_ONLY (cloudflare).
 */
export const IS_MAIN_FLAVOR = flavorValue === undefined && !IS_CF_FLAVOR;

/**
 * True in the builds whose traffic routes through the home
 * connection (the self-hosted route whose exit is the home transix shared
 * IP): main and the original Lite. False in the builds that never
 * touch the home route: CF, Lite Direct, and the InstaBox-only
 * build — that build's Wisp is pinned to self-hosted's direct-only server
 * (port 3002) with no route that can land on the home side
 * (structurally verified 2026-11-29), so it is a public edition
 * and is NOT gated. This grouping decides the entry password gate
 * (lib/entryGate): home-route builds are gated, the others are
 * not. (The noindex rule was split off this grouping on
 * 2026-11-29: it now covers only main and the original Lite, and
 * the InstaBox-only build is indexable like CF and Lite Direct.)
 */
export const IS_HOME_ROUTE_FLAVOR =
  !IS_CF_FLAVOR && flavorValue !== "litedirect" && flavorValue !== "instabox";
