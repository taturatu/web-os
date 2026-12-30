/**
 * External-site browsing allowance + browsing pass (owner decision 2026-12-30).
 *
 * The Browser's proxied external sites may be opened freely on up to
 * FIVE unique sites (registrable domains). Search engines, learning /
 * development sites and Web OS's own / hub domains never count.
 * Once the five free sites are used, opening one more external site
 * needs the browsing pass, which is unlocked by passing the ad gate
 * once (the signed ad-gate token that lands via ?rxpass= in lib/rx):
 *   - first pass  : 168 hours (1 week)
 *   - later passes: 48 hours
 * The shorter later duration is NOT announced in the UI (owner
 * instruction「かかないでね」); only remaining-time style display is
 * used. The rule lives here only.
 *
 * SEPARATE FROM PRO (hard rule): this module has its own device-level
 * storage slot (webos.sys.browsePass.v1) and NEVER touches the Pro
 * token slot, the ad-gate token slot, verifyRxToken() or isRxNow().
 * Passing an ad for the browsing pass grants no Pro entitlement.
 *
 * No genre-based blocking: every external site is treated the same.
 */

export const BROWSE_PASS_STORAGE_KEY = "webos.sys.browsePass.v1";
export const BROWSE_PASS_CHANGED_EVENT = "webos-browse-pass-changed";

/** Unique external sites that may be browsed without a pass. */
export const FREE_SITE_LIMIT = 5;
/** First ad-gate pass: 1 week (168 h). */
export const FIRST_PASS_HOURS = 168;
/** Subsequent ad-gate passes: 48 h. */
export const REPEAT_PASS_HOURS = 48;

const HOUR_MS = 3600_000;

export interface BrowsePassState {
  v: 1;
  /** Registrable-domain keys of the sites counted against the free allowance. */
  sites: string[];
  /** Ad-gate passes redeemed for the browsing pass (0 = none yet). */
  passes: number;
  /** Pass expiry (epoch ms); 0 when no pass is held. */
  exp: number;
}

export function defaultBrowsePassState(): BrowsePassState {
  return { v: 1, sites: [], passes: 0, exp: 0 };
}

export function parseBrowsePassState(raw: string | null): BrowsePassState {
  if (!raw) return defaultBrowsePassState();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return defaultBrowsePassState();
    const p = parsed as Partial<BrowsePassState>;
    const sites: string[] = [];
    if (Array.isArray(p.sites)) {
      for (const s of p.sites) {
        if (typeof s === "string" && s.length > 0 && !sites.includes(s)) sites.push(s);
      }
    }
    const passes =
      typeof p.passes === "number" && Number.isFinite(p.passes) && p.passes > 0
        ? Math.floor(p.passes)
        : 0;
    const exp =
      typeof p.exp === "number" && Number.isFinite(p.exp) && p.exp > 0 ? p.exp : 0;
    return { v: 1, sites, passes, exp };
  } catch {
    return defaultBrowsePassState();
  }
}

/* ---------------- storage (device-level webos.sys. key) ---------------- */

function storageGet(): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage.getItem(BROWSE_PASS_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storageSet(value: string): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(BROWSE_PASS_STORAGE_KEY, value);
  } catch {
    /* storage unavailable — the state simply does not persist */
  }
}

function emitChanged(): void {
  try {
    if (typeof window !== "undefined" && typeof CustomEvent === "function") {
      window.dispatchEvent(new CustomEvent(BROWSE_PASS_CHANGED_EVENT));
    }
  } catch {
    /* non-browser context */
  }
}

export function loadBrowsePass(): BrowsePassState {
  return parseBrowsePassState(storageGet());
}

export function saveBrowsePass(state: BrowsePassState): void {
  storageSet(JSON.stringify(state));
  emitChanged();
}

/* ---------------- host / site normalisation ---------------- */

function hostOfUrl(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Public-suffix-like two-label endings so that e.g. a.co.jp and b.co.jp
 * are two different sites, while a.example.com and example.com are one.
 */
const MULTI_PART_SUFFIXES = new Set([
  "co.jp", "ne.jp", "or.jp", "ac.jp", "go.jp", "ed.jp", "gr.jp", "lg.jp",
  "co.uk", "org.uk", "ac.uk", "gov.uk", "me.uk", "net.uk",
  "com.au", "net.au", "org.au", "edu.au", "gov.au",
  "com.cn", "net.cn", "org.cn", "gov.cn", "edu.cn",
  "co.kr", "or.kr", "go.kr", "ac.kr",
  "com.tw", "com.hk", "com.sg", "com.my", "com.vn", "com.ph", "com.id",
  "com.br", "com.mx", "com.ar", "com.co", "com.tr",
  "co.in", "co.nz", "co.za", "co.th", "co.il",
  "github.io", "pages.dev", "vercel.app", "web.app", "firebaseapp.com",
  "workers.dev",
]);

/** Registrable-domain key for one hostname ("www." stripped, eTLD+1 style). */
export function siteKeyOfHost(rawHost: string): string | null {
  let host = rawHost.trim().toLowerCase().replace(/\.+$/, "");
  if (!host || /\s/.test(host) || host.includes("/")) return null;
  if (host.startsWith("www.")) host = host.slice(4);
  if (!host) return null;
  if (host.startsWith("[") || /^[0-9.]+$/.test(host)) return host;
  const parts = host.split(".").filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length <= 2) return parts.join(".");
  const lastTwo = parts.slice(-2).join(".");
  if (MULTI_PART_SUFFIXES.has(lastTwo)) {
    return parts.slice(-3).join(".");
  }
  return lastTwo;
}

/* ---------------- exempt sites (never counted) ---------------- */

const EXEMPT_HOST_SUFFIXES = [
  // Search engines
  "google.com",
  "bing.com",
  "duckduckgo.com",
  "brave.com",
  "startpage.com",
  "ecosia.org",
  "qwant.com",
  "yandex.com",
  "yandex.ru",
  "yahoo.com",
  "yahoo.co.jp",
  // Learning / development
  "wikipedia.org",
  "wikimedia.org",
  "scratch.mit.edu",
  "qiita.com",
  "zenn.dev",
  "github.com",
  "github.io",
  "nhk.or.jp",
  "nhk.jp",
  "quizlet.com",
  "kahoot.com",
  "kahoot.it",
  "developer.mozilla.org",
  "stackoverflow.com",
  // Web OS own / hub domains (flavours, mirrors, relay, proxy host)
  "web-os-8z3.pages.dev",
  "iexp6066q94yj0cwbmnrtltay.pages.dev",
  "ty0sz5mlwa3s6402p1shyuqtq.pages.dev",
  "i8simgsy86wsncnng61o2v8pj.pages.dev",
  "qbr7z6h9vvop1415ojbox6k8k.pages.dev",
  "1ld6dxueab30cuj7zw0x67d8a.pages.dev",
  "934144ec86c3bfd60b6bb1c4f.pages.dev",
  "md6txy9qhkk6ygsna74zkik6s.pages.dev",
  "tatu777.pages.dev",
  "taturatu.github.io",
  "web-os-tatu.web.app",
  "web-os-tatu.firebaseapp.com",
  "stage-nine-psi.vercel.app",
  "tatu777.f5.si",
  "tatu777.duckdns.org",
  "tatu777.ndjp.net",
  "tatu777.us.ci",
  "tatu777.cc.cd",
  "tatu777.invite-to.me",
  "tatu777.eu1z.net",
  "tatu777.podu.dev",
  "tatu777.ddnsfree.com",
  "tatu777.mooo.com",
  "web-os-relay.tatukoba115.workers.dev",
  "web-os-relay-2.tatukoba115.workers.dev",
  "localhost",
  "127.0.0.1",
];

/** Google's country domains (google.co.jp, google.de, google.com.au, …). */
const GOOGLE_HOST_RE = /(^|\.)google\.(?:com|co\.[a-z]{2}|[a-z]{2,3}|com\.[a-z]{2})$/;

export function isExemptHost(rawHost: string): boolean {
  let host = rawHost.trim().toLowerCase().replace(/\.+$/, "");
  if (!host) return false;
  if (host.startsWith("www.")) host = host.slice(4);
  if (GOOGLE_HOST_RE.test(host)) return true;
  for (const suffix of EXEMPT_HOST_SUFFIXES) {
    if (host === suffix || host.endsWith("." + suffix)) return true;
  }
  return false;
}

export function isBrowseExemptUrl(rawUrl: string): boolean {
  const host = hostOfUrl(rawUrl);
  return host !== null && isExemptHost(host);
}

/* ---------------- access decision ---------------- */

export type BrowseAccessReason =
  | "non-http"
  | "exempt"
  | "pass"
  | "known-site"
  | "free-slot"
  | "gated";

export interface BrowseAccessDecision {
  allowed: boolean;
  reason: BrowseAccessReason;
  /** Registrable domain key of the target, when it is an external site. */
  site?: string;
  /** True when this decision consumed one of the free site slots. */
  counted?: boolean;
  /** State after the decision (caller persists it when `counted`). */
  state: BrowsePassState;
}

export function isBrowsePassActive(state: BrowsePassState, now = Date.now()): boolean {
  return state.exp > now;
}

export function getBrowsePassRemainingMs(
  state: BrowsePassState,
  now = Date.now(),
): number {
  return Math.max(0, state.exp - now);
}

/**
 * Pure decision for one URL. Does not touch storage; a free slot is
 * consumed in the returned state (counted: true) when appropriate.
 */
export function evaluateBrowseAccess(
  state: BrowsePassState,
  rawUrl: string,
  now = Date.now(),
): BrowseAccessDecision {
  const host = hostOfUrl(rawUrl);
  if (!host) return { allowed: true, reason: "non-http", state };
  if (isExemptHost(host)) return { allowed: true, reason: "exempt", state };
  const site = siteKeyOfHost(host);
  if (!site) return { allowed: true, reason: "non-http", state };
  if (isBrowsePassActive(state, now)) {
    return { allowed: true, reason: "pass", site, state };
  }
  if (state.sites.includes(site)) {
    return { allowed: true, reason: "known-site", site, state };
  }
  if (state.sites.length < FREE_SITE_LIMIT) {
    return {
      allowed: true,
      reason: "free-slot",
      site,
      counted: true,
      state: { ...state, sites: [...state.sites, site] },
    };
  }
  return { allowed: false, reason: "gated", site, state };
}

/** Non-mutating check used for render-time gating of restored URLs. */
export function wouldBlockBrowse(
  rawUrl: string,
  state: BrowsePassState = loadBrowsePass(),
  now = Date.now(),
): boolean {
  return !evaluateBrowseAccess(state, rawUrl, now).allowed;
}

/**
 * Evaluate a navigation against the current stored state and persist
 * a newly counted free site. Returns the decision (including the
 * updated state) for the caller.
 */
export function consumeBrowseAccess(
  rawUrl: string,
  now = Date.now(),
): BrowseAccessDecision {
  const before = loadBrowsePass();
  const decision = evaluateBrowseAccess(before, rawUrl, now);
  if (decision.counted) saveBrowsePass(decision.state);
  return decision;
}

/* ---------------- ad-gate → browsing pass ---------------- */

/**
 * Grant (or extend) the browsing pass after an ad-gate token was
 * verified by lib/rx. The first redeemed pass is 168 h; later ones are
 * 48 h. An already-held pass is never shortened:
 * new expiry = max(current expiry, now + duration).
 * This only writes the browsing-pass slot; Pro state is untouched.
 */
export function grantBrowsePassFromAdGate(now = Date.now()): BrowsePassState {
  const cur = loadBrowsePass();
  const hours = cur.passes === 0 ? FIRST_PASS_HOURS : REPEAT_PASS_HOURS;
  const exp = Math.max(cur.exp, now + hours * HOUR_MS);
  const next: BrowsePassState = { ...cur, passes: cur.passes + 1, exp };
  saveBrowsePass(next);
  return next;
}
