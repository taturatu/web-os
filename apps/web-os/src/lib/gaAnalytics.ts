/**
 * GA4 mirror of the anonymous activity analytics (2026-12-30, owner
 * request: send all Web OS actions, dwell time and referrer info to
 * Google Analytics 4 as events, PII-free).
 *
 * The self-hosted /activity analytics (lib/activityAnalytics.ts) stays
 * the source of truth. This module is an ADDITIVE mirror: it never
 * changes what /activity sends, and it never throws into the caller.
 *
 * Transport: window.gtag("event", name, params). The gtag bootstrap
 * (measurement ID, webos_boot) lives in the production index.html; this
 * file never hard-codes a tag id. When window.gtag is absent (dev, SSR,
 * Node config context, tests) every export is a silent no-op.
 *
 * Events mirrored:
 *   - all 25 activity actions as `webos_<type>` (e.g. webos_app_open)
 *   - `webos_dwell` { seconds } once per flush batch (accumulated
 *     active seconds since the previous GA dwell send)
 *   - `webos_app_dwell` { app_id, seconds } per app (accumulated active
 *     seconds since that app's previous GA dwell send)
 *   - the existing `webos_boot` from index.html is NOT touched
 *
 * Event parameters (only sanitized registry keys, hostnames and numbers):
 *   webos_flavour  edition derived from location.hostname
 *   theme          active shell theme id (win10, win11, macos, ubuntu,
 *                  chromeos, ios, iphone, android, androidtab, win95,
 *                  cyber) on EVERY event (2026-12-30) — set by
 *                  setGaTheme (lib/activityAnalytics setActivityTheme),
 *                  falls back to the webos.sys.theme.v1 mirror key.
 *   ref_flavour    referrer host mapped to the flavour table ("hub-f5si",
 *                  "hub-pages", ...), "external" for any other referrer
 *                  host, "direct" when there is no external referrer
 *   ref_domain     external referrer hostname only (sent only when
 *                  ref_flavour === "external"; hostname only, never a
 *                  full URL / path / query)
 *   prev_site      hostname of the last site opened in the Web OS
 *                  browser during this tab session (hostname only)
 *   action         activity type name (e.g. "app_open") on action events
 *   app_id         registry app id on app-linked actions
 *                  (app_open/app_close/app_minimize/window_focus/
 *                  game_play/app_download/video_view)
 *   host           target site hostname (url_open)
 *   kind           sub-kind: spotlight result kind, settings category,
 *                  file operation, AI kind, theme/skin/wallpaper id,
 *                  oobe/tour complete kind, entry gate show/pass,
 *                  oobe_step step|skip
 *   channel        share channel (share_click)
 *   tier_id        ad gate tier (ad_gate_open)
 *   step           numeric step index (oobe_step, tour_step)
 *   n              occurrence count represented by the event (>= 1)
 *   seconds        dwell seconds (webos_dwell / webos_app_dwell)
 *
 * Privacy: input text, search queries, URL paths/queries and file names
 * are never sent. app_id/host/kind/etc. are re-sanitized here (same
 * character allowlists as activityAnalytics) before reaching gtag.
 *
 * GA4 budget / throttling (GA4 stops collecting at 500 events/session):
 *   - hard self-cap per page load: 450 events (300 action events +
 *     150 dwell events); anything beyond is counted as dropped
 *   - high-frequency types (window_focus, file_action, spotlight_search,
 *     settings_change) coalesce same type+app_id+host occurrences inside
 *     a 5 s window into one event whose `n` is the summed count; the
 *     pending summary is emitted at the next flush even if no further
 *     event arrives, so sum(n) + dropped always equals occurrences seen
 *   - webos_dwell is sent at most once per flush, only when >= 15 s of
 *     active time accumulated (>= 1 s on a terminal flush)
 *   - webos_app_dwell per app only when >= 30 s accumulated (top 4 apps
 *     per flush; on a terminal flush >= 1 s, top 8)
 *
 * Nothing runs at import time and no browser global is touched until an
 * exported function is called (vite.config imports the module tree in
 * Node).
 */

export type GaActivityType =
  | "app_open"
  | "url_open"
  | "app_download"
  | "video_view"
  | "share_click"
  | "app_close"
  | "app_minimize"
  | "window_focus"
  | "spotlight_search"
  | "theme_change"
  | "skin_change"
  | "wallpaper_change"
  | "settings_change"
  | "file_action"
  | "ai_prompt"
  | "game_play"
  | "support_view"
  | "ad_gate_open"
  | "feedback_open"
  | "feedback_submit"
  | "oobe_step"
  | "oobe_complete"
  | "tour_step"
  | "tour_complete"
  | "entry_gate"
  // 2026-12-30 analytics gaps batch (boot / proxy / gate / search / share /
  // ad-gate / Pro / app-load / error classification).
  | "boot_result"
  | "gate_issue"
  | "proxy_ready"
  | "web_search"
  | "share_done"
  | "ad_gate_intro"
  | "ad_gate_pass"
  | "pro_activate"
  | "app_load_retry"
  | "app_load_fail"
  | "error";

const ACTIVITY_TYPES: readonly GaActivityType[] = [
  "app_open",
  "url_open",
  "app_download",
  "video_view",
  "share_click",
  "app_close",
  "app_minimize",
  "window_focus",
  "spotlight_search",
  "theme_change",
  "skin_change",
  "wallpaper_change",
  "settings_change",
  "file_action",
  "ai_prompt",
  "game_play",
  "support_view",
  "ad_gate_open",
  "feedback_open",
  "feedback_submit",
  "oobe_step",
  "oobe_complete",
  "tour_step",
  "tour_complete",
  "entry_gate",
  "boot_result",
  "gate_issue",
  "proxy_ready",
  "web_search",
  "share_done",
  "ad_gate_intro",
  "ad_gate_pass",
  "pro_activate",
  "app_load_retry",
  "app_load_fail",
  "error",
];

/** Actions whose appId is a registry app id and is sent as `app_id`. */
const APP_ID_TYPES: ReadonlySet<string> = new Set([
  "app_open",
  "app_close",
  "app_minimize",
  "window_focus",
  "game_play",
  "app_download",
  "video_view",
]);

/* ------------------------------ limits ------------------------------ */

// GA4 collects at most 500 events per session. Keep own margins.
const MAX_GA_TOTAL_EVENTS = 450;
const MAX_GA_ACTION_EVENTS = 300;
const MAX_GA_DWELL_EVENTS = 150;
const MAX_PARAM_VALUE_LEN = 100;

// High-frequency action types: same (type, app_id, host) occurrences within
// this window are folded into one event with n = summed count.
const COALESCE_WINDOW_MS: Record<string, number> = {
  window_focus: 5_000,
  file_action: 5_000,
  spotlight_search: 5_000,
  settings_change: 5_000,
  error: 5_000,
  web_search: 3_000,
};

// Dwell mirror thresholds (accumulated active time since the last GA send).
const GA_DWELL_MIN_MS = 15_000;
const GA_APP_DWELL_MIN_MS = 30_000;
const GA_TERMINAL_MIN_MS = 1_000;
const GA_APPS_PER_FLUSH = 4;
const GA_TERMINAL_APPS_PER_FLUSH = 8;

/** Public copy of the limits for diagnostics / tests. */
export const GA_MIRROR_LIMITS = {
  maxTotalEvents: MAX_GA_TOTAL_EVENTS,
  maxActionEvents: MAX_GA_ACTION_EVENTS,
  maxDwellEvents: MAX_GA_DWELL_EVENTS,
  coalesceWindowMs: COALESCE_WINDOW_MS,
  dwellMinMs: GA_DWELL_MIN_MS,
  appDwellMinMs: GA_APP_DWELL_MIN_MS,
  terminalMinMs: GA_TERMINAL_MIN_MS,
  appsPerFlush: GA_APPS_PER_FLUSH,
  terminalAppsPerFlush: GA_TERMINAL_APPS_PER_FLUSH,
} as const;

/* ------------------------------ storage keys ------------------------------ */

const REF_FLAVOUR_KEY = "webos.ga.refFlavour.v1"; // sessionStorage
const REF_DOMAIN_KEY = "webos.ga.refDomain.v1"; // sessionStorage
const PREV_SITE_KEY = "webos.ga.prevSite.v1"; // sessionStorage

/**
 * Hostname -> flavour table, same as the production index.html gtag
 * bootstrap (plus the extra hub aliases) so ref_flavour / webos_flavour
 * speak the same names in GA4.
 */
const FLAVOUR_BY_HOST: Record<string, string> = {
  "qbr7z6h9vvop1415ojbox6k8k.pages.dev": "home",
  "web-os-8z3.pages.dev": "main",
  "iexp6066q94yj0cwbmnrtltay.pages.dev": "cf",
  "ty0sz5mlwa3s6402p1shyuqtq.pages.dev": "lite",
  "i8simgsy86wsncnng61o2v8pj.pages.dev": "lite-direct",
  "1ld6dxueab30cuj7zw0x67d8a.pages.dev": "chromeos",
  "taturatu.github.io": "github-pages",
  "web-os-tatu.web.app": "firebase",
  "web-os-tatu.firebaseapp.com": "firebase",
  "stage-nine-psi.vercel.app": "vercel",
  "tatu777.f5.si": "hub-f5si",
  "tatu777.pages.dev": "hub-pages",
  "tatu777.duckdns.org": "hub-duckdns",
  "tatu777.ndjp.net": "hub-ndjp",
  "tatu777.ddnsfree.com": "hub-ddnsfree",
  "tatu777.us.ci": "hub-us-ci",
  "tatu777.cc.cd": "hub-cc-cd",
  "tatu777.podu.dev": "hub-podu-dev",
  "tatu777.invite-to.me": "hub-invite-to-me",
  "tatu777.eu1z.net": "hub-eu1z-net",
};

/* ------------------------------ sanitizers ------------------------------ */

function sanitizeAppKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().slice(0, 64);
  return /^[A-Za-z0-9_.:-]{1,64}$/.test(s) ? s : null;
}

function sanitizeHost(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let h = raw.trim().toLowerCase();
  if (h.startsWith("www.")) h = h.slice(4);
  if (!h || h.length > MAX_PARAM_VALUE_LEN) return null;
  return /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(h) ? h : null;
}

function isGaActivityType(t: string): t is GaActivityType {
  return (ACTIVITY_TYPES as readonly string[]).includes(t);
}

/* ------------------------------ environment ------------------------------ */

type GaParams = Record<string, string | number>;

function getGtag(): ((...args: unknown[]) => void) | null {
  try {
    const w =
      typeof window !== "undefined"
        ? (window as unknown as { gtag?: unknown })
        : undefined;
    return w && typeof w.gtag === "function"
      ? (w.gtag as (...args: unknown[]) => void)
      : null;
  } catch {
    return null;
  }
}

function hasGtag(): boolean {
  return getGtag() !== null;
}

function currentHostname(): string {
  try {
    if (typeof location !== "undefined" && location && typeof location.hostname === "string") {
      return location.hostname.toLowerCase().replace(/^www\./, "");
    }
  } catch {
    /* ignore */
  }
  return "";
}

function currentFlavour(): string {
  const h = currentHostname();
  if (!h) return "unknown";
  return FLAVOUR_BY_HOST[h] ?? (sanitizeHost(h) ?? h.slice(0, MAX_PARAM_VALUE_LEN));
}

/* ------------------------------ referrer / prev site ------------------------------ */

interface RefInfo {
  flavour: string;
  domain?: string;
}

let refInfoCache: RefInfo | null = null;

function resolveRefInfo(): RefInfo {
  if (refInfoCache) return refInfoCache;
  // Per tab session: keep the original entry referrer across reloads so a
  // reload does not overwrite "<hub>" with a self-referrer or "direct".
  try {
    const pf = sessionStorage.getItem(REF_FLAVOUR_KEY);
    const pd = sessionStorage.getItem(REF_DOMAIN_KEY);
    if (pf && /^[a-z0-9-]{1,32}$/.test(pf)) {
      const clean = pd ? sanitizeHost(pd) : null;
      refInfoCache = { flavour: pf, ...(clean ? { domain: clean } : {}) };
      return refInfoCache;
    }
  } catch {
    /* ignore */
  }

  let info: RefInfo = { flavour: "direct" };
  try {
    const raw =
      typeof document !== "undefined" && document && typeof document.referrer === "string"
        ? document.referrer
        : "";
    if (raw) {
      const u = new URL(raw);
      if (u.protocol === "http:" || u.protocol === "https:") {
        let h = u.hostname.toLowerCase();
        if (h.startsWith("www.")) h = h.slice(4);
        const self = currentHostname();
        if (h && h !== self) {
          const fl = FLAVOUR_BY_HOST[h];
          if (fl) {
            // Entry hub / another Web OS edition: the flavour name says where from.
            info = { flavour: fl };
          } else {
            // Any other external site: hostname only, never path/query.
            const clean = sanitizeHost(h);
            if (clean) info = { flavour: "external", domain: clean };
          }
        }
      }
    }
  } catch {
    info = { flavour: "direct" };
  }

  try {
    sessionStorage.setItem(REF_FLAVOUR_KEY, info.flavour);
    if (info.domain) sessionStorage.setItem(REF_DOMAIN_KEY, info.domain);
    else sessionStorage.removeItem(REF_DOMAIN_KEY);
  } catch {
    /* ignore */
  }
  refInfoCache = info;
  return info;
}

let prevSiteCache: string | null | undefined; // undefined = not loaded yet

function getPrevSite(): string | null {
  if (prevSiteCache !== undefined) return prevSiteCache;
  let v: string | null = null;
  try {
    const raw = sessionStorage.getItem(PREV_SITE_KEY);
    if (raw) v = sanitizeHost(raw);
  } catch {
    /* ignore */
  }
  prevSiteCache = v;
  return v;
}

function setPrevSite(host: string): void {
  const clean = sanitizeHost(host);
  if (!clean) return;
  prevSiteCache = clean;
  try {
    sessionStorage.setItem(PREV_SITE_KEY, clean);
  } catch {
    /* ignore */
  }
}

/* ------------------------------ theme ------------------------------ */

// Same key lib/settings mirrors the active shell theme into (read cache
// only; gaAnalytics must not import settings — settings → activityAnalytics
// → gaAnalytics would be a cycle). setGaTheme keeps it fresh on change.
const SHELL_THEME_MIRROR_KEY = "webos.sys.theme.v1";
let themeCache: string | null = null;

/** Record the active shell theme for every GA4 event (PII-free theme id). */
export function setGaTheme(raw: string): void {
  const t = sanitizeAppKey(raw);
  if (t) themeCache = t;
}

function currentTheme(): string {
  if (themeCache) return themeCache;
  try {
    if (typeof localStorage !== "undefined") {
      const t = sanitizeAppKey(localStorage.getItem(SHELL_THEME_MIRROR_KEY));
      if (t) {
        themeCache = t;
        return t;
      }
    }
  } catch {
    /* ignore */
  }
  return "win10";
}

/* ------------------------------ context (2026-12-30) ------------------------------ */

/**
 * Anonymous device/environment context sent both as GA4 event params
 * (device_class, screen_class, browser_class, os_class, lang,
 * pro_state, browse_pass) and as the /activity batch context fields.
 * Coarse classes only — never a raw UA string, screen pixel pair or id.
 */
export interface GaContext {
  lang: string;
  dev: string;
  scr: string;
  br: string;
  os: string;
  ent: string;
  bp: number;
}

function uaText(): string {
  try {
    return typeof navigator !== "undefined" && navigator ? navigator.userAgent || "" : "";
  } catch {
    return "";
  }
}

function deviceClassOf(ua: string): string {
  if (/iPad|Tablet/i.test(ua)) return "tablet";
  if (/Mobi|Android|iPhone/i.test(ua)) return "mobile";
  return "desktop";
}

function browserClassOf(ua: string): string {
  if (/Edg\//.test(ua)) return "Edge";
  if (/OPR\/|Opera/.test(ua)) return "Opera";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (/CriOS|Chrome\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return "other";
}

function osClassOf(ua: string): string {
  if (/CrOS/.test(ua)) return "ChromeOS";
  if (/Windows/.test(ua)) return "Windows";
  if (/Android/.test(ua)) return "Android";
  if (/iPhone|iPad|iPod/.test(ua)) return "iOS";
  if (/Mac OS X|Macintosh/.test(ua)) return "macOS";
  if (/Linux/.test(ua)) return "Linux";
  return "other";
}

function screenClassOf(): string {
  try {
    const s = typeof screen !== "undefined" ? screen : undefined;
    let w = s ? Math.max(Number(s.width) || 0, Number(s.height) || 0) : 0;
    if (!w && typeof window !== "undefined") {
      w = Math.max(Number(window.innerWidth) || 0, Number(window.innerHeight) || 0);
    }
    if (!w) return "";
    if (w < 768) return "small";
    if (w < 1280) return "medium";
    if (w < 1920) return "large";
    return "xlarge";
  } catch {
    return "";
  }
}

function langTagOf(): string {
  try {
    if (typeof localStorage !== "undefined") {
      const m = localStorage.getItem("webos.sys.lang.v1");
      if (typeof m === "string" && /^[a-z]{2}(-[A-Za-z]{2})?$/.test(m)) return m.toLowerCase();
    }
  } catch {
    /* ignore */
  }
  try {
    const dl = typeof document !== "undefined" && document.documentElement ? document.documentElement.lang : "";
    if (typeof dl === "string" && /^[a-z]{2}/i.test(dl)) return dl.slice(0, 2).toLowerCase();
  } catch {
    /* ignore */
  }
  try {
    const nl = typeof navigator !== "undefined" && navigator ? navigator.language : "";
    if (typeof nl === "string" && /^[a-z]{2}/i.test(nl)) return nl.slice(0, 2).toLowerCase();
  } catch {
    /* ignore */
  }
  return "unknown";
}

/** exp (epoch ms) inside a signed v1.<payload>.<sig> token, or null. */
function tokenExpMs(raw: string | null): number | null {
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length < 3 || parts[0] !== "v1") return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const pad = "=".repeat((4 - (b64.length % 4)) % 4);
    const json = atob(b64 + pad);
    const p = JSON.parse(json) as { exp?: unknown };
    if (p && typeof p.exp === "number" && Number.isFinite(p.exp)) {
      return p.exp < 1e12 ? p.exp * 1000 : p.exp;
    }
  } catch {
    /* unparseable: treat as unknown expiry */
  }
  return null;
}

/** Highest live device entitlement: pro | adgate | free. */
function entitlementState(): string {
  try {
    if (typeof localStorage !== "undefined") {
      const rx = localStorage.getItem("webos.sys.rx.v1");
      if (typeof rx === "string" && rx.length > 0) {
        const exp = tokenExpMs(rx);
        if (exp === null || exp > Date.now()) return "pro";
      }
      const ag = localStorage.getItem("webos.sys.rx.adgate.v1");
      if (typeof ag === "string" && ag.length > 0) {
        const exp = tokenExpMs(ag);
        if (exp === null || exp > Date.now()) return "adgate";
      }
    }
  } catch {
    /* ignore */
  }
  return "free";
}

function browsePassFlag(): number {
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem("webos.sys.browsePass.v1");
      if (raw) {
        const p = JSON.parse(raw) as { exp?: unknown };
        if (p && typeof p.exp === "number" && p.exp > Date.now()) return 1;
      }
    }
  } catch {
    /* ignore */
  }
  return 0;
}

let ctxCache: { at: number; ctx: GaContext } | null = null;

/** Current anonymous context snapshot (UA-derived classes cached 15 s). */
export function gaContextSnapshot(): GaContext {
  const now = Date.now();
  if (ctxCache && now - ctxCache.at < 15_000) {
    const c = ctxCache.ctx;
    return { ...c, ent: entitlementState(), bp: browsePassFlag() };
  }
  const ua = uaText();
  const ctx: GaContext = {
    lang: langTagOf(),
    dev: deviceClassOf(ua),
    scr: screenClassOf(),
    br: browserClassOf(ua),
    os: osClassOf(ua),
    ent: entitlementState(),
    bp: browsePassFlag(),
  };
  ctxCache = { at: now, ctx };
  return { ...ctx };
}

/** Entry referrer classification (same table as ref_flavour / ref_domain). */
export function gaReferrerInfo(): { flavour: string; domain?: string } {
  const r = resolveRefInfo();
  return { flavour: r.flavour, ...(r.domain ? { domain: r.domain } : {}) };
}

/* ------------------------------ state ------------------------------ */

let eventsSent = 0;
let actionEventsSent = 0;
let dwellEventsSent = 0;
let occurrencesSeen = 0;
let occurrencesSent = 0;
let occurrencesCoalesced = 0;
let occurrencesDropped = 0;
let dwellEventsDropped = 0;
let activeMsSent = 0;
const appMsSent: Record<string, number> = {};

interface PendingAggregate {
  type: GaActivityType;
  appId?: string;
  host?: string;
  count: number;
}

const pendingAgg = new Map<string, PendingAggregate>();
const lastSentAt = new Map<string, number>();

/* ------------------------------ params ------------------------------ */

function commonParams(): GaParams {
  const ref = resolveRefInfo();
  const ctx = gaContextSnapshot();
  const p: GaParams = {
    webos_flavour: currentFlavour(),
    theme: currentTheme(),
    ref_flavour: ref.flavour,
    lang: ctx.lang,
    device_class: ctx.dev,
    browser_class: ctx.br,
    os_class: ctx.os,
    pro_state: ctx.ent,
  };
  if (ref.domain) p.ref_domain = ref.domain;
  if (ctx.scr) p.screen_class = ctx.scr;
  if (ctx.bp) p.browse_pass = 1;
  const prev = getPrevSite();
  if (prev) p.prev_site = prev;
  return p;
}

function stepParams(type: GaActivityType, appId: string): GaParams {
  const p: GaParams = {};
  if (type === "oobe_step") {
    const m = /^(step|skip)_(\d{1,2})$/.exec(appId);
    if (m) {
      p.kind = m[1];
      p.step = Number(m[2]);
    }
  } else if (type === "tour_step") {
    const m = /^step_(\d{1,2})$/.exec(appId);
    if (m) p.step = Number(m[1]);
  }
  return p;
}

function actionParams(type: GaActivityType, appId?: string, host?: string): GaParams {
  const p: GaParams = { action: type };
  if (type === "url_open") {
    if (host) p.host = host; // hostname only (sanitized by caller)
    return p;
  }
  if (!appId) return p;
  if (APP_ID_TYPES.has(type)) {
    p.app_id = appId;
    return p;
  }
  switch (type) {
    case "spotlight_search":
    case "theme_change":
    case "skin_change":
    case "wallpaper_change":
    case "settings_change":
    case "file_action":
    case "ai_prompt":
    case "oobe_complete":
    case "tour_complete":
    case "entry_gate":
      p.kind = appId;
      return p;
    case "share_click":
    case "share_done":
      p.channel = appId;
      return p;
    case "ad_gate_open":
      p.tier_id = appId;
      return p;
    case "boot_result":
    case "gate_issue":
    case "proxy_ready":
    case "web_search":
    case "ad_gate_intro":
    case "ad_gate_pass":
    case "pro_activate":
    case "app_load_retry":
    case "app_load_fail":
    case "error":
      p.kind = appId;
      return p;
    case "oobe_step":
    case "tour_step":
      return stepParams(type, appId);
    default:
      return p;
  }
}

/* ------------------------------ send ------------------------------ */

function emitEvent(name: string, params: GaParams): boolean {
  const gtag = getGtag();
  if (!gtag) return false;
  try {
    gtag("event", name, params);
    eventsSent += 1;
    return true;
  } catch {
    return false;
  }
}

function sendActionEvent(
  type: GaActivityType,
  appId: string | undefined,
  host: string | undefined,
  count: number,
): boolean {
  if (actionEventsSent >= MAX_GA_ACTION_EVENTS || eventsSent >= MAX_GA_TOTAL_EVENTS) return false;
  const n = Math.max(1, Math.min(100_000, Math.round(count)));
  const params: GaParams = { ...actionParams(type, appId, host), ...commonParams(), n };
  const ok = emitEvent(`webos_${type}`, params);
  if (ok) {
    actionEventsSent += 1;
    occurrencesSent += n;
  }
  return ok;
}

function sendDwellEvent(
  name: "webos_dwell" | "webos_app_dwell",
  appId: string | undefined,
  seconds: number,
): boolean {
  if (dwellEventsSent >= MAX_GA_DWELL_EVENTS || eventsSent >= MAX_GA_TOTAL_EVENTS) return false;
  const params: GaParams = { ...commonParams(), seconds: Math.max(1, Math.round(seconds)) };
  if (appId) params.app_id = appId;
  const ok = emitEvent(name, params);
  if (ok) dwellEventsSent += 1;
  return ok;
}

function flushPendingAggregates(): void {
  if (pendingAgg.size === 0) return;
  try {
    const entries = [...pendingAgg.entries()].sort((a, b) => b[1].count - a[1].count);
    for (const [key, p] of entries) {
      const ok = sendActionEvent(p.type, p.appId, p.host, p.count);
      pendingAgg.delete(key);
      if (!ok) occurrencesDropped += p.count;
    }
  } catch {
    /* ignore */
  }
}

/* ------------------------------ public API ------------------------------ */

export interface GaMirrorEvent {
  t: string;
  appId?: string;
  host?: string;
  n?: number;
}

/**
 * Mirror one activity action (called from activityAnalytics.pushEvent for
 * every trackAction). Never throws; no-op when window.gtag is absent.
 */
export function mirrorActivityToGa(ev: GaMirrorEvent): void {
  if (!ev || typeof ev.t !== "string" || !isGaActivityType(ev.t)) return;
  try {
    const type = ev.t;
    const appId = sanitizeAppKey(ev.appId) ?? undefined;
    const host = sanitizeHost(ev.host) ?? undefined;

    if (!hasGtag()) {
      if (type === "url_open" && host) setPrevSite(host);
      return;
    }

    const rawN = typeof ev.n === "number" && Number.isFinite(ev.n) ? Math.round(ev.n) : 1;
    const count = Math.max(1, Math.min(1000, rawN));
    occurrencesSeen += count;

    const win = COALESCE_WINDOW_MS[type];
    if (win) {
      const key = `${type}|${appId ?? ""}|${host ?? ""}`;
      const now = Date.now();
      const prev = lastSentAt.get(key);
      if (prev !== undefined && now - prev < win) {
        const p = pendingAgg.get(key);
        if (p) p.count += count;
        else pendingAgg.set(key, { type, appId, host, count });
        occurrencesCoalesced += count;
        return;
      }
      const p = pendingAgg.get(key);
      let total = count;
      if (p) {
        total += p.count;
        pendingAgg.delete(key);
      }
      if (lastSentAt.size > 300) lastSentAt.clear();
      lastSentAt.set(key, now);
      if (!sendActionEvent(type, appId, host, total)) occurrencesDropped += total;
    } else {
      if (!sendActionEvent(type, appId, host, count)) occurrencesDropped += count;
    }

    // Remember the last site opened in the Web OS browser for subsequent
    // events (this url_open event itself reports the site before it).
    if (type === "url_open" && host) setPrevSite(host);
  } catch {
    /* never throw into the caller */
  }
}

/**
 * Mirror dwell time to GA (called from activityAnalytics.flush, including
 * the terminal flush on visibilitychange hidden / pagehide).
 * `totalActiveMsNow` and `appDwellNowMs` are the cumulative active ms of
 * this page load (same values the existing analytics module tracks).
 */
export function mirrorDwellToGa(
  totalActiveMsNow: number,
  appDwellNowMs: Record<string, number>,
  terminal = false,
): void {
  if (!hasGtag()) return;
  try {
    // Emit any coalesced action summaries accumulated since the last flush.
    flushPendingAggregates();

    const total =
      typeof totalActiveMsNow === "number" && Number.isFinite(totalActiveMsNow)
        ? Math.max(0, Math.round(totalActiveMsNow))
        : 0;
    const totalDelta = total - activeMsSent;
    const totalMin = terminal ? GA_TERMINAL_MIN_MS : GA_DWELL_MIN_MS;
    if (totalDelta >= totalMin) {
      const seconds = Math.max(1, Math.round(totalDelta / 1000));
      if (sendDwellEvent("webos_dwell", undefined, seconds)) activeMsSent = total;
      else dwellEventsDropped += 1;
    }

    const appMin = terminal ? GA_TERMINAL_MIN_MS : GA_APP_DWELL_MIN_MS;
    const candidates: Array<[string, number, number]> = [];
    if (appDwellNowMs && typeof appDwellNowMs === "object") {
      for (const [rawApp, rawMs] of Object.entries(appDwellNowMs)) {
        const app = sanitizeAppKey(rawApp);
        if (!app) continue;
        const ms = typeof rawMs === "number" && Number.isFinite(rawMs) ? Math.round(rawMs) : 0;
        const delta = ms - (appMsSent[app] ?? 0);
        if (delta >= appMin) candidates.push([app, delta, ms]);
      }
    }
    candidates.sort((a, b) => b[1] - a[1]);
    const maxApps = terminal ? GA_TERMINAL_APPS_PER_FLUSH : GA_APPS_PER_FLUSH;
    for (const [app, delta, msNow] of candidates.slice(0, maxApps)) {
      const seconds = Math.max(1, Math.round(delta / 1000));
      if (!sendDwellEvent("webos_app_dwell", app, seconds)) {
        dwellEventsDropped += 1;
        break;
      }
      appMsSent[app] = msNow;
    }
  } catch {
    /* never throw into the caller */
  }
}

export interface GaMirrorStats {
  gtagAvailable: boolean;
  eventsSent: number;
  actionEventsSent: number;
  dwellEventsSent: number;
  occurrencesSeen: number;
  occurrencesSent: number;
  occurrencesCoalesced: number;
  occurrencesDropped: number;
  pendingOccurrences: number;
  dwellEventsDropped: number;
  activeMsSent: number;
  appMsSent: Record<string, number>;
}

/** Diagnostics / test helper. */
export function gaMirrorState(): GaMirrorStats {
  let pendingOccurrences = 0;
  for (const p of pendingAgg.values()) pendingOccurrences += p.count;
  return {
    gtagAvailable: hasGtag(),
    eventsSent,
    actionEventsSent,
    dwellEventsSent,
    occurrencesSeen,
    occurrencesSent,
    occurrencesCoalesced,
    occurrencesDropped,
    pendingOccurrences,
    dwellEventsDropped,
    activeMsSent,
    appMsSent: { ...appMsSent },
  };
}
