/**
 * Boot gateway base (2026-12-08, owner instruction: no operator-
 * identifying hostname readable in the shipped JS — "make it
 * readable only when called from specific domains, like the
 * proxy").
 *
 * The two bootstrap calls that must happen BEFORE any protected
 * channel exists — entry-gate password verification
 * (lib/entryGate) and manifest/chunk key delivery
 * (lib/manifestFetch) — used to address the relay Worker
 * directly, which put the relay's operator-identifying hostname
 * in the plain shell bundle for anyone to read. They now go to
 * this dedicated gateway instead: a neutrally named Pages project
 * whose server-side-only worker forwards the three bootstrap
 * routes to the relay, and only for callers whose Origin is one
 * of the Web OS editions. The relay's own address appears nowhere
 * in the shipped bundles after this change (the proxy gate's
 * issuer address remains inside its obfuscated chunk, as before).
 */
export const BOOT_BASE = "https://xgviuc5pse29wm7z1ii0jy2dyu.pages.dev";
