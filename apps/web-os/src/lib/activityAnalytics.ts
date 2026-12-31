/**
 * Activity analytics (2026-12-29, owner request): measure how long a
 * visit stays and what the visitor did — dwell time (wall + visible/
 * active time), per-app dwell, where the session left off (drop-off /
 * exit context), return interval (anonymous local timestamps only) and
 * action counts — with NO personal data.
 *
 * What is sent (POST <relay>/activity via gateFetch, batched):
 *   { v: 3, sid, flavor, theme, activeMs, wallMs,
 *     lang, dev, scr, br, os, ref, refd?, ent, bp?,   // 2026-12-30 context
 *     boot?: { ok, stage?, stages?, ms? },           // boot outcome/stages
 *     proxy?: { ep?, eng?, mode?, ok?, ms?, hok?, hms?, legs?, fails?, reselect? },
 *     gate?: { ok, fail, ms, n, retry, stage? },     // gate issuance counters
 *     errs?: { [category]: count },                  // classified errors
 *     events: [{ t: "app_open"|"url_open"|..., appId?, host?, n? }],
 *     ret?: { interval, bucket, visitCount },
 *     exit: { phase, app?, booted, bootMs, oobeStep?, entryGate? },
 *     appDwellMs?: { [appId]: ms } }
 *   - theme: the active shell theme id (win10, macos, cyber, …) set by
 *     setActivityTheme (Desktop calls it whenever the theme changes);
 *     the relay counts distinct sessions per theme so the owner panel
 *     can show テーマ別利用数. theme_change events still fire too.
 *   - sid: a random per-tab session id (sessionStorage, no device id,
 *     no cookie, no IP sent by the client; the relay does not store IP
 *     or UA for these records);
 *   - host: hostname only (www. stripped, query/path dropped);
 *   - appId: a registry app id / small fixed key (event kind, step key,
 *     settings category, …), never user text;
 *   - ret: computed only from anonymous localStorage timestamps
 *     (lastVisitAt / visitCount) — the interval bucket and visit count;
 *   - exit: the current phase/screen + last active app, whether the
 *     shell reached ready (booted) and how long boot took (bootMs);
 *   - appDwellMs: incremental active milliseconds per app since the
 *     last batch;
 *   - activeMs / wallMs / n: numbers only.
 *   No input text, no URL path/query, no file names/contents, no
 *   e-mail, no identifiers of a person.
 *
 * The same totals are also kept locally (webos.activity.local.v1,
 * per-user namespaced) so the owner panel can show this device's
 * summary even when the relay has not been extended yet.
 *
 * Privacy: the send is skipped unless origin+gate are accepted (the
 * same gateFetch as the rest of the shell). This module never throws
 * and does nothing at import time (vite.config loads the tree in Node).
 */
import { gateFetch, relayEndpoint } from "./proxyGate";
import {
  gaContextSnapshot,
  gaReferrerInfo,
  mirrorActivityToGa,
  mirrorDwellToGa,
  setGaTheme,
} from "./gaAnalytics";
import {
  IS_CF_FLAVOR,
  IS_CHROMEOS_FLAVOR,
  IS_INSTABOX_FLAVOR,
  IS_LITE_DIRECT_FLAVOR,
  IS_LITE_FLAVOR,
  IS_MAIN_FLAVOR,
} from "./flavor";

const ACTIVITY_URL = relayEndpoint("/activity");
const SID_KEY = "webos.activity.sid.v1"; // sessionStorage (per tab session)
const QUEUE_KEY = "webos.activity.queue.v1"; // sessionStorage outbox
const LOCAL_KEY = "webos.activity.local.v1"; // localStorage (per user)
const LAST_VISIT_KEY = "webos.activity.lastVisitAt.v1"; // localStorage (anonymous timestamp)
const VISIT_COUNT_KEY = "webos.activity.visitCount.v1"; // localStorage (anonymous count)
const VISIT_MARKED_KEY = "webos.activity.visitMarked.v1"; // sessionStorage
const RET_KEY = "webos.activity.ret.v1"; // sessionStorage (return info of this tab visit)
const RET_SENT_KEY = "webos.activity.retSent.v1"; // sessionStorage
const EXIT_COUNTED_KEY = "webos.activity.exitCounted.v1"; // sessionStorage
const DWELL_SEEN_KEY = "webos.activity.appDwellSeen.v1"; // sessionStorage
const OOBE_SEEN_KEY = "webos.activity.oobeSeen.v1"; // sessionStorage
const TOUR_SEEN_KEY = "webos.activity.tourSeen.v1"; // sessionStorage
const ENTRY_SEEN_KEY = "webos.activity.entrySeen.v1"; // sessionStorage
const THEME_SEEN_KEY = "webos.activity.themeSeen.v1"; // sessionStorage (themes used this tab session)
const THEME_KEY = "webos.activity.theme.v1"; // sessionStorage (active theme id)
const CTX_SEEN_KEY = "webos.activity.ctxSeen.v1"; // sessionStorage (context dims already counted this tab session)

// 2027-01-01 KV write quota: 30s -> 180s (terminal flush on hide/pagehide
// still sends the tail; dwell/action totals are unchanged, just coarser).
const FLUSH_INTERVAL_MS = 180_000;
const MAX_BATCH_EVENTS = 120;
const MAX_QUEUE_EVENTS = 400;
const MAX_LOCAL_DAYS = 31;
const MAX_HOST_REPEAT_MS = 4_000;
const MAX_BATCH_APPS = 24;

export type ActivityType =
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
  // 2026-12-30 analytics gaps batch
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

export interface ActivityEvent {
  t: ActivityType;
  appId?: string;
  host?: string;
  n?: number;
}

export type ReturnInterval = "first" | "lt1h" | "same_day" | "1to3d" | "4to7d" | "8to30d" | "31d_plus";

export interface ReturnInfo {
  interval: ReturnInterval;
  bucket: string;
  visitCount: number;
}

export interface ExitContext {
  phase: string;
  app?: string;
  booted: boolean;
  bootMs: number;
  oobeStep?: number;
  entryGate?: "locked" | "passed";
}

/**
 * Anonymous session context (2026-12-30): coarse device/environment
 * classes attached to every /activity batch. No raw UA, no screen
 * pixels, no identifiers — only fixed class labels.
 */
export interface ActivityContext {
  lang?: string;
  dev?: string;
  scr?: string;
  br?: string;
  os?: string;
  ref?: string;
  refd?: string;
  ent?: string;
  bp?: number;
}

/** Boot outcome: did boot complete without a deferred/failed stage, which
 *  stage (first) was deferred, and how long it took. */
export interface ActivityBootBlock {
  ok: boolean;
  stage?: string;
  stages?: string[];
  ms?: number;
}

/** Proxy path/route block (wisp endpoint chosen, engine, timings, relay legs). */
export interface ActivityProxyBlock {
  ep?: string;
  eng?: string;
  mode?: string;
  ok?: boolean;
  ms?: number;
  hok?: boolean;
  hms?: number;
  legs?: Record<string, number>;
  fails?: number;
  reselect?: number;
}

/** Gate issuance counters for one batch window. */
export interface ActivityGateBlock {
  ok: number;
  fail: number;
  ms: number;
  n: number;
  retry: number;
  stage?: string;
}

export interface LocalActivityDay {
  activeMs: number;
  actions: Partial<Record<ActivityType, number>>;
  apps: Record<string, number>;
  hosts: Record<string, number>;
}

export interface LocalActivitySummary {
  totalActiveMs: number;
  actions: Partial<Record<ActivityType, number>>;
  apps: Record<string, number>;
  hosts: Record<string, number>;
  /** Distinct tab sessions that used each shell theme (2026-12-30). */
  themes: Record<string, number>;
  /** theme_change events per theme id (2026-12-30). */
  themeChanges: Record<string, number>;
  days: Record<string, { activeMs: number; actions: number }>;
  exitPhases: Record<string, number>;
  exitApps: Record<string, number>;
  exitBeforeBoot: number;
  exitAfterBoot: number;
  avgBootMs: number;
  bootMsBuckets: { under1s: number; "1to3s": number; "3to10s": number; "10sPlus": number };
  returnIntervals: Record<string, number>;
  visitBuckets: Record<string, number>;
  appDwellMs: Record<string, number>;
  appDwellAvgMs: Record<string, number>;
  appDwellSessions: Record<string, number>;
  oobeFunnel: Record<string, number>;
  tourFunnel: Record<string, number>;
  oobeComplete: Record<string, number>;
  entryGate: { show: number; pass: number };
  /** Session context counts per dimension (lang/dev/scr/br/os/ref/ent). */
  context: Record<string, Record<string, number>>;
  updatedAt: number;
}

interface LocalStore {
  totalActiveMs: number;
  actions: Partial<Record<ActivityType, number>>;
  apps: Record<string, number>;
  hosts: Record<string, number>;
  themes: Record<string, number>;
  themeChanges: Record<string, number>;
  days: Record<string, LocalActivityDay>;
  exits: Record<string, number>;
  exitApps: Record<string, number>;
  exitBeforeBoot: number;
  exitAfterBoot: number;
  bootMsSum: number;
  bootMsCount: number;
  bootMsBuckets: { under1s: number; "1to3s": number; "3to10s": number; "10sPlus": number };
  returnIntervals: Record<string, number>;
  visitBuckets: Record<string, number>;
  appDwellMs: Record<string, number>;
  appSessions: Record<string, number>;
  oobeSteps: Record<string, number>;
  tourSteps: Record<string, number>;
  oobeComplete: Record<string, number>;
  entryGate: Record<string, number>;
  context: Record<string, Record<string, number>>;
  updatedAt: number;
}

function emptyLocal(): LocalStore {
  return {
    totalActiveMs: 0,
    actions: {},
    apps: {},
    hosts: {},
    themes: {},
    themeChanges: {},
    days: {},
    exits: {},
    exitApps: {},
    exitBeforeBoot: 0,
    exitAfterBoot: 0,
    bootMsSum: 0,
    bootMsCount: 0,
    bootMsBuckets: { under1s: 0, "1to3s": 0, "3to10s": 0, "10sPlus": 0 },
    returnIntervals: {},
    visitBuckets: {},
    appDwellMs: {},
    appSessions: {},
    oobeSteps: {},
    tourSteps: {},
    oobeComplete: {},
    entryGate: {},
    context: {},
    updatedAt: 0,
  };
}

const ACTIVITY_TYPES: ActivityType[] = [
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

const RETURN_INTERVALS: ReturnInterval[] = ["first", "lt1h", "same_day", "1to3d", "4to7d", "8to30d", "31d_plus"];

function sanitizeAppKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().slice(0, 64);
  return /^[A-Za-z0-9_.:-]{1,64}$/.test(s) ? s : null;
}

function sanitizePhase(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().slice(0, 48);
  return /^[A-Za-z0-9_.:-]{1,48}$/.test(s) ? s : null;
}

function sanitizeHost(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let h = raw.trim().toLowerCase();
  if (h.startsWith("www.")) h = h.slice(4);
  if (!h || h.length > 120) return null;
  return /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(h) ? h : null;
}

function dateKey(d = new Date()): string {
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function flavorLabel(): string {
  if (IS_MAIN_FLAVOR) return "main";
  if (IS_CF_FLAVOR) return "cf";
  if (IS_LITE_DIRECT_FLAVOR) return "litedirect";
  if (IS_LITE_FLAVOR) return "lite";
  if (IS_CHROMEOS_FLAVOR) return "chromeos";
  if (IS_INSTABOX_FLAVOR) return "home";
  return "other";
}

function numRecord(p: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (p && typeof p === "object" && !Array.isArray(p)) {
    for (const [k, v] of Object.entries(p as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v) && v > 0) out[k] = v;
    }
  }
  return out;
}

function ctxRecord(p: unknown): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  if (p && typeof p === "object" && !Array.isArray(p)) {
    for (const [dim, v] of Object.entries(p as Record<string, unknown>)) {
      const rec = numRecord(v);
      if (Object.keys(rec).length > 0) out[dim] = rec;
    }
  }
  return out;
}

/* ------------------------------- state ------------------------------- */

let started = false;
let sid: string | null = null;
let queue: ActivityEvent[] = [];
let activeAccumMs = 0; // finalized active ms before the current visible span
let activeSince: number | null = null;
let sentActiveMs = 0; // active ms already reported (or queued for reporting)
let localActiveRecordedMs = 0; // active ms already written to the local aggregate
let sessionStart = 0;
let loadStartedAt = 0;
let lastFlushAt = 0;
let relayDisabled = false;
let flushing = false;
let timer: number | null = null;
const lastHostSeen = new Map<string, number>();
const lastTrackedAt = new Map<string, number>();

// Active shell theme id (setActivityTheme) — reported with every batch.
let currentTheme: string | null = null;

// 2026-12-30 analytics gaps batch: pending boot outcome + proxy/gate/error
// counters. All plain anonymous numbers/labels; sent in the next batch.
let bootPending = false;
let bootBlock: ActivityBootBlock | null = null;
const proxyBlock: {
  ep?: string;
  eng?: string;
  mode?: string;
  ok?: boolean;
  ms?: number;
  hok?: boolean;
  hms?: number;
  legs: Record<string, number>;
  fails: number;
  reselect: number;
} = { legs: {}, fails: 0, reselect: 0 };
const gateBlock: ActivityGateBlock = { ok: 0, fail: 0, ms: 0, n: 0, retry: 0 };
const errBlock: Record<string, number> = {};

// Phase / exit context
let phase = "boot_splash";
let phaseLocked = true; // gate / oobe / lock / splash: active app must not overwrite
let activeApp: string | null = null;
let oobeStep: number | null = null;
let entryGateState: "locked" | "passed" | null = null;

// Boot timing
let booted = false;
let bootMs = 0;

// Per-app dwell (active + visible time)
let appDwell: Record<string, number> = {};
let appSpanSince: number | null = null;
let appDwellSent: Record<string, number> = {};
let localDwellRecorded: Record<string, number> = {};

// Return interval (anonymous local timestamps only)
let returnInfo: ReturnInfo | null = null;
let retPending = false;

function newId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    if (typeof crypto !== "undefined" && crypto.getRandomValues) {
      const b = crypto.getRandomValues(new Uint8Array(16));
      return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
    }
  } catch {
    /* ignore */
  }
  return `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

function getSid(): string {
  if (sid) return sid;
  try {
    const raw = sessionStorage.getItem(SID_KEY);
    if (raw && raw.length >= 8 && raw.length <= 64) {
      sid = raw;
      return sid;
    }
    sid = newId();
    sessionStorage.setItem(SID_KEY, sid);
  } catch {
    sid = newId();
  }
  return sid;
}

function saveQueue(): void {
  try {
    sessionStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-MAX_QUEUE_EVENTS)));
  } catch {
    /* ignore */
  }
}

function loadQueue(): void {
  try {
    const raw = sessionStorage.getItem(QUEUE_KEY);
    if (!raw) return;
    const p = JSON.parse(raw) as unknown;
    if (!Array.isArray(p)) return;
    queue = p
      .filter((e): e is ActivityEvent => !!e && typeof e === "object" && ACTIVITY_TYPES.includes((e as ActivityEvent).t as ActivityType))
      .slice(-MAX_QUEUE_EVENTS)
      .map((e) => ({
        t: e.t,
        ...(sanitizeAppKey(e.appId) ? { appId: sanitizeAppKey(e.appId)! } : {}),
        ...(sanitizeHost(e.host) ? { host: sanitizeHost(e.host)! } : {}),
        ...(typeof e.n === "number" && Number.isFinite(e.n) ? { n: Math.max(1, Math.min(1000, Math.round(e.n))) } : {}),
      }));
  } catch {
    queue = [];
  }
}

function isVisible(): boolean {
  try {
    return typeof document === "undefined" || document.visibilityState !== "hidden";
  } catch {
    return true;
  }
}

function finalizeAppSpan(now: number): void {
  if (activeApp && appSpanSince != null) {
    const ms = Math.max(0, now - appSpanSince);
    if (ms > 0 && ms <= 6 * 60 * 60 * 1000) {
      appDwell[activeApp] = (appDwell[activeApp] ?? 0) + ms;
    }
  }
  appSpanSince = null;
}

function syncClock(now = Date.now()): void {
  const vis = isVisible();
  if (vis) {
    if (activeSince == null) activeSince = now;
    if (activeApp && appSpanSince == null) appSpanSince = now;
  } else {
    if (activeSince != null) {
      activeAccumMs += Math.max(0, now - activeSince);
      activeSince = null;
    }
    if (appSpanSince != null) finalizeAppSpan(now);
  }
}

function currentActiveMs(now = Date.now()): number {
  return activeAccumMs + (activeSince != null ? Math.max(0, now - activeSince) : 0);
}

function currentAppDwellMap(now = Date.now()): Record<string, number> {
  const out: Record<string, number> = { ...appDwell };
  if (activeApp && appSpanSince != null && isVisible()) {
    const live = Math.max(0, now - appSpanSince);
    if (live > 0) out[activeApp] = (out[activeApp] ?? 0) + live;
  }
  return out;
}

function throttled(key: string, ms: number, now = Date.now()): boolean {
  const prev = lastTrackedAt.get(key);
  if (prev !== undefined && now - prev < ms) return false;
  lastTrackedAt.set(key, now);
  if (lastTrackedAt.size > 200) lastTrackedAt.clear();
  return true;
}

/* --------------------------- local aggregate --------------------------- */

function loadLocal(): LocalStore {
  const base = emptyLocal();
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return base;
    const p = JSON.parse(raw) as Partial<LocalStore> | null;
    if (!p || typeof p !== "object") return base;
    const buckets = (p.bootMsBuckets && typeof p.bootMsBuckets === "object"
      ? (p.bootMsBuckets as Partial<LocalStore["bootMsBuckets"]>)
      : {}) as Record<string, unknown>;
    return {
      totalActiveMs: typeof p.totalActiveMs === "number" && p.totalActiveMs >= 0 ? p.totalActiveMs : 0,
      actions: p.actions && typeof p.actions === "object" ? (p.actions as LocalStore["actions"]) : {},
      apps: p.apps && typeof p.apps === "object" ? (p.apps as Record<string, number>) : {},
      hosts: p.hosts && typeof p.hosts === "object" ? (p.hosts as Record<string, number>) : {},
      themes: numRecord(p.themes),
      themeChanges: numRecord(p.themeChanges),
      days: p.days && typeof p.days === "object" ? (p.days as Record<string, LocalActivityDay>) : {},
      exits: numRecord(p.exits),
      exitApps: numRecord(p.exitApps),
      exitBeforeBoot: typeof p.exitBeforeBoot === "number" && p.exitBeforeBoot >= 0 ? p.exitBeforeBoot : 0,
      exitAfterBoot: typeof p.exitAfterBoot === "number" && p.exitAfterBoot >= 0 ? p.exitAfterBoot : 0,
      bootMsSum: typeof p.bootMsSum === "number" && p.bootMsSum >= 0 ? p.bootMsSum : 0,
      bootMsCount: typeof p.bootMsCount === "number" && p.bootMsCount >= 0 ? p.bootMsCount : 0,
      bootMsBuckets: {
        under1s: typeof buckets.under1s === "number" ? buckets.under1s : 0,
        "1to3s": typeof buckets["1to3s"] === "number" ? buckets["1to3s"] : 0,
        "3to10s": typeof buckets["3to10s"] === "number" ? buckets["3to10s"] : 0,
        "10sPlus": typeof buckets["10sPlus"] === "number" ? buckets["10sPlus"] : 0,
      },
      returnIntervals: numRecord(p.returnIntervals),
      visitBuckets: numRecord(p.visitBuckets),
      appDwellMs: numRecord(p.appDwellMs),
      appSessions: numRecord(p.appSessions),
      oobeSteps: numRecord(p.oobeSteps),
      tourSteps: numRecord(p.tourSteps),
      oobeComplete: numRecord(p.oobeComplete),
      entryGate: numRecord(p.entryGate),
      context: ctxRecord(p.context),
      updatedAt: typeof p.updatedAt === "number" ? p.updatedAt : 0,
    };
  } catch {
    return base;
  }
}

function saveLocal(s: LocalStore): void {
  try {
    const keys = Object.keys(s.days).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - MAX_LOCAL_DAYS))) delete s.days[k];
    localStorage.setItem(LOCAL_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

function sessionSet(key: string): Set<string> {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return new Set();
    const p = JSON.parse(raw) as unknown;
    if (Array.isArray(p)) return new Set(p.filter((x): x is string => typeof x === "string"));
  } catch {
    /* ignore */
  }
  return new Set();
}

function sessionSetSave(key: string, set: Set<string>): void {
  try {
    sessionStorage.setItem(key, JSON.stringify([...set].slice(-400)));
  } catch {
    /* ignore */
  }
}

function localRecordEvents(events: ActivityEvent[]): void {
  if (events.length === 0) return;
  try {
    const s = loadLocal();
    const dayKey = dateKey();
    const day: LocalActivityDay =
      s.days[dayKey] ?? { activeMs: 0, actions: {}, apps: {}, hosts: {} };
    let dirty = false;
    for (const ev of events) {
      const n = ev.n ?? 1;
      day.actions[ev.t] = (day.actions[ev.t] ?? 0) + n;
      s.actions[ev.t] = (s.actions[ev.t] ?? 0) + n;
      if (ev.appId) {
        day.apps[ev.appId] = (day.apps[ev.appId] ?? 0) + n;
        s.apps[ev.appId] = (s.apps[ev.appId] ?? 0) + n;
      }
      if (ev.host) {
        day.hosts[ev.host] = (day.hosts[ev.host] ?? 0) + n;
        s.hosts[ev.host] = (s.hosts[ev.host] ?? 0) + n;
      }
      if (ev.t === "theme_change" && ev.appId) {
        s.themeChanges[ev.appId] = (s.themeChanges[ev.appId] ?? 0) + n;
      }
      // Funnel counters (local fallback mirrors the relay aggregation):
      // distinct per tab session so re-visits / back steps don't inflate.
      if (ev.t === "oobe_step" && ev.appId) {
        const seen = sessionSet(OOBE_SEEN_KEY);
        if (!seen.has(ev.appId)) {
          seen.add(ev.appId);
          sessionSetSave(OOBE_SEEN_KEY, seen);
          s.oobeSteps[ev.appId] = (s.oobeSteps[ev.appId] ?? 0) + 1;
          dirty = true;
        }
      } else if (ev.t === "tour_step" && ev.appId) {
        const seen = sessionSet(TOUR_SEEN_KEY);
        if (!seen.has(ev.appId)) {
          seen.add(ev.appId);
          sessionSetSave(TOUR_SEEN_KEY, seen);
          s.tourSteps[ev.appId] = (s.tourSteps[ev.appId] ?? 0) + 1;
          dirty = true;
        }
      } else if (ev.t === "oobe_complete") {
        const kind = ev.appId || "done";
        s.oobeComplete[kind] = (s.oobeComplete[kind] ?? 0) + n;
        dirty = true;
      } else if (ev.t === "entry_gate" && (ev.appId === "show" || ev.appId === "pass")) {
        const seen = sessionSet(ENTRY_SEEN_KEY);
        if (!seen.has(ev.appId)) {
          seen.add(ev.appId);
          sessionSetSave(ENTRY_SEEN_KEY, seen);
          s.entryGate[ev.appId] = (s.entryGate[ev.appId] ?? 0) + 1;
          dirty = true;
        }
      }
    }
    s.days[dayKey] = day;
    void dirty;
    s.updatedAt = Date.now();
    saveLocal(s);
  } catch {
    /* ignore */
  }
}

function localRecordActive(ms: number): void {
  if (!(ms > 0)) return;
  try {
    const s = loadLocal();
    const dayKey = dateKey();
    const day: LocalActivityDay =
      s.days[dayKey] ?? { activeMs: 0, actions: {}, apps: {}, hosts: {} };
    day.activeMs += Math.round(ms);
    s.days[dayKey] = day;
    s.totalActiveMs += Math.round(ms);
    s.updatedAt = Date.now();
    saveLocal(s);
  } catch {
    /* ignore */
  }
}

/** Theme usage: count distinct tab sessions per theme (local fallback). */
function localRecordTheme(theme: string): void {
  try {
    const seen = sessionSet(THEME_SEEN_KEY);
    if (seen.has(theme)) return;
    seen.add(theme);
    sessionSetSave(THEME_SEEN_KEY, seen);
    const s = loadLocal();
    s.themes[theme] = (s.themes[theme] ?? 0) + 1;
    s.updatedAt = Date.now();
    saveLocal(s);
  } catch {
    /* ignore */
  }
}

/** Session context counts (local fallback): once per dimension+value per tab session. */
function localRecordContext(dim: string, value: string | number | undefined): void {
  if (value === undefined || value === null || value === "") return;
  const val = String(value);
  if (!/^[A-Za-z0-9_.:-]{1,32}$/.test(val)) return;
  try {
    let seen: Record<string, string[]> = {};
    try {
      const raw = sessionStorage.getItem(CTX_SEEN_KEY);
      if (raw) {
        const p = JSON.parse(raw) as unknown;
        if (p && typeof p === "object" && !Array.isArray(p)) {
          for (const [k, v] of Object.entries(p as Record<string, unknown>)) {
            if (Array.isArray(v)) seen[k] = v.filter((x): x is string => typeof x === "string");
          }
        }
      }
    } catch {
      seen = {};
    }
    const arr = seen[dim] ?? [];
    if (arr.includes(val)) return;
    arr.push(val);
    seen[dim] = arr.slice(-16);
    try {
      sessionStorage.setItem(CTX_SEEN_KEY, JSON.stringify(seen));
    } catch {
      /* ignore */
    }
    const s = loadLocal();
    const bucket = (s.context[dim] ??= {});
    bucket[val] = (bucket[val] ?? 0) + 1;
    s.updatedAt = Date.now();
    saveLocal(s);
  } catch {
    /* ignore */
  }
}

function localRecordDwell(deltas: Record<string, number>): void {
  const apps = Object.keys(deltas);
  if (apps.length === 0) return;
  try {
    const s = loadLocal();
    const seen = sessionSet(DWELL_SEEN_KEY);
    let changed = false;
    for (const app of apps) {
      const ms = Math.round(deltas[app] ?? 0);
      if (ms <= 0) continue;
      s.appDwellMs[app] = (s.appDwellMs[app] ?? 0) + ms;
      changed = true;
      if (!seen.has(app)) {
        seen.add(app);
        s.appSessions[app] = (s.appSessions[app] ?? 0) + 1;
      }
    }
    if (changed) {
      sessionSetSave(DWELL_SEEN_KEY, seen);
      s.updatedAt = Date.now();
      saveLocal(s);
    }
  } catch {
    /* ignore */
  }
}

function localRecordReturn(info: ReturnInfo): void {
  try {
    const s = loadLocal();
    s.returnIntervals[info.interval] = (s.returnIntervals[info.interval] ?? 0) + 1;
    if (info.bucket) s.visitBuckets[info.bucket] = (s.visitBuckets[info.bucket] ?? 0) + 1;
    s.updatedAt = Date.now();
    saveLocal(s);
  } catch {
    /* ignore */
  }
}

function localRecordExit(): void {
  try {
    const ex = currentExit();
    const prev = sessionStorage.getItem(EXIT_COUNTED_KEY);
    if (prev === ex.phase) return;
    sessionStorage.setItem(EXIT_COUNTED_KEY, ex.phase);
    const s = loadLocal();
    s.exits[ex.phase] = (s.exits[ex.phase] ?? 0) + 1;
    if (ex.app) s.exitApps[ex.app] = (s.exitApps[ex.app] ?? 0) + 1;
    if (ex.booted) {
      s.exitAfterBoot += 1;
      if (ex.bootMs > 0) {
        s.bootMsSum += ex.bootMs;
        s.bootMsCount += 1;
        if (ex.bootMs < 1000) s.bootMsBuckets.under1s += 1;
        else if (ex.bootMs < 3000) s.bootMsBuckets["1to3s"] += 1;
        else if (ex.bootMs < 10000) s.bootMsBuckets["3to10s"] += 1;
        else s.bootMsBuckets["10sPlus"] += 1;
      }
    } else {
      s.exitBeforeBoot += 1;
    }
    s.updatedAt = Date.now();
    saveLocal(s);
  } catch {
    /* ignore */
  }
}

/** Local (this device / this user) activity summary for the owner panel. */
export function activityLocalSummary(): LocalActivitySummary {
  const s = loadLocal();
  const days: Record<string, { activeMs: number; actions: number }> = {};
  for (const [k, v] of Object.entries(s.days)) {
    let actions = 0;
    for (const n of Object.values(v.actions ?? {})) actions += typeof n === "number" ? n : 0;
    days[k] = { activeMs: typeof v.activeMs === "number" ? v.activeMs : 0, actions };
  }
  const appDwellAvgMs: Record<string, number> = {};
  for (const [app, ms] of Object.entries(s.appDwellMs)) {
    const n = s.appSessions[app] ?? 0;
    appDwellAvgMs[app] = n > 0 ? Math.round(ms / n) : 0;
  }
  const oobeFunnel: Record<string, number> = { ...s.oobeSteps };
  for (const ph of Object.keys(s.exits)) {
    const m = /^oobe_step_(\d+)$/.exec(ph);
    if (m) {
      const key = `step_${m[1]}`;
      if (!(key in oobeFunnel) || oobeFunnel[key] < s.exits[ph]) {
        // local exits are approximate: keep whichever is larger
        oobeFunnel[key] = Math.max(oobeFunnel[key] ?? 0, s.exits[ph]);
      }
    }
  }
  return {
    totalActiveMs: s.totalActiveMs,
    actions: s.actions,
    apps: s.apps,
    hosts: s.hosts,
    themes: s.themes,
    themeChanges: s.themeChanges,
    days,
    exitPhases: s.exits,
    exitApps: s.exitApps,
    exitBeforeBoot: s.exitBeforeBoot,
    exitAfterBoot: s.exitAfterBoot,
    avgBootMs: s.bootMsCount > 0 ? Math.round(s.bootMsSum / s.bootMsCount) : 0,
    bootMsBuckets: { ...s.bootMsBuckets },
    returnIntervals: s.returnIntervals,
    visitBuckets: s.visitBuckets,
    appDwellMs: s.appDwellMs,
    appDwellAvgMs,
    appDwellSessions: s.appSessions,
    oobeFunnel,
    tourFunnel: { ...s.tourSteps },
    oobeComplete: s.oobeComplete,
    entryGate: { show: s.entryGate.show ?? 0, pass: s.entryGate.pass ?? 0 },
    context: s.context,
    updatedAt: s.updatedAt,
  };
}

/* ------------------------------ tracking ------------------------------ */

function pushEvent(ev: ActivityEvent): void {
  // GA4 mirror (additive, never changes the /activity pipeline below).
  mirrorActivityToGa(ev);
  if (relayDisabled && queue.length >= MAX_QUEUE_EVENTS) return;
  queue.push(ev);
  if (queue.length > MAX_QUEUE_EVENTS) queue = queue.slice(-MAX_QUEUE_EVENTS);
  localRecordEvents([ev]);
  saveQueue();
}

/** Core entry: count one anonymous action. */
export function trackAction(
  type: ActivityType,
  opts?: { appId?: string; host?: string; n?: number },
): void {
  try {
    if (!ACTIVITY_TYPES.includes(type)) return;
    const ev: ActivityEvent = { t: type };
    const appId = sanitizeAppKey(opts?.appId);
    const host = sanitizeHost(opts?.host);
    if (appId) ev.appId = appId;
    if (host) ev.host = host;
    if (typeof opts?.n === "number" && Number.isFinite(opts.n)) {
      ev.n = Math.max(1, Math.min(1000, Math.round(opts.n)));
    }
    pushEvent(ev);
  } catch {
    /* never throw into the caller */
  }
}

export function trackAppOpen(appId: string): void {
  trackAction("app_open", { appId });
}

export function trackAppClose(appId: string): void {
  trackAction("app_close", { appId });
}

export function trackAppMinimize(appId: string): void {
  trackAction("app_minimize", { appId });
}

/** Window focus / app switch (throttled per app). */
export function trackWindowFocus(appId: string): void {
  try {
    const id = sanitizeAppKey(appId);
    if (!id) return;
    if (!throttled(`focus:${id}`, 250)) return;
    trackAction("window_focus", { appId: id });
  } catch {
    /* ignore */
  }
}

/** Browser / external site opened: hostname only (no path, no query). */
export function trackUrlOpen(rawUrl: string): void {
  try {
    if (!rawUrl) return;
    const base = typeof location !== "undefined" ? location.href : undefined;
    const u = new URL(rawUrl, base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return;
    let host = u.hostname.toLowerCase();
    if (host.startsWith("www.")) host = host.slice(4);
    const clean = sanitizeHost(host);
    if (!clean) return;
    const now = Date.now();
    const prev = lastHostSeen.get(clean);
    if (prev !== undefined && now - prev < MAX_HOST_REPEAT_MS) return;
    lastHostSeen.set(clean, now);
    if (lastHostSeen.size > 200) lastHostSeen.clear();
    trackAction("url_open", { host: clean });
  } catch {
    /* ignore malformed URLs */
  }
}

export function trackAppDownload(appId: string): void {
  trackAction("app_download", { appId });
}

export function trackVideoView(appId: string): void {
  trackAction("video_view", { appId });
}

/** Share button / invite link pressed. `channel` is a small fixed key. */
export function trackShareClick(channel = "share"): void {
  trackAction("share_click", { appId: channel });
}

/** Spotlight search executed. Only the kind of result is sent (never the query text). */
export function trackSpotlightSearch(kind: string): void {
  try {
    const k = sanitizeAppKey(kind) ?? "search";
    if (!throttled("spotlight", 300)) return;
    trackAction("spotlight_search", { appId: k });
  } catch {
    /* ignore */
  }
}

export function trackThemeChange(themeId: string): void {
  try {
    const id = sanitizeAppKey(themeId);
    if (!id || !throttled(`theme:${id}`, 400)) return;
    // Switch the reported theme first so the theme_change event (and
    // its GA4 mirror) already carries the new theme id.
    setActivityTheme(id);
    trackAction("theme_change", { appId: id });
  } catch {
    /* ignore */
  }
}

/**
 * Record the shell theme currently in use (2026-12-30). Called by the
 * desktop shell whenever the theme changes; every /activity batch then
 * carries `theme`, and the GA4 mirror adds `theme` to every event, so
 * the owner panel and GA4 can show usage per theme. Also counts the
 * theme once per tab session in the local aggregate.
 */
export function setActivityTheme(themeId: string): void {
  try {
    const id = sanitizeAppKey(themeId);
    if (!id) return;
    if (currentTheme === id) return;
    currentTheme = id;
    try {
      sessionStorage.setItem(THEME_KEY, id);
    } catch {
      /* ignore */
    }
    setGaTheme(id);
    localRecordTheme(id);
  } catch {
    /* ignore */
  }
}

export function trackSkinChange(skinId: string): void {
  try {
    const id = sanitizeAppKey(skinId);
    if (!id || !throttled(`skin:${id}`, 400)) return;
    trackAction("skin_change", { appId: id });
  } catch {
    /* ignore */
  }
}

export function trackWallpaperChange(wallpaperId: string): void {
  try {
    const id = sanitizeAppKey(wallpaperId);
    if (!id || !throttled(`wallpaper:${id}`, 400)) return;
    trackAction("wallpaper_change", { appId: id });
  } catch {
    /* ignore */
  }
}

export function trackSettingsChange(category: string): void {
  try {
    const cat = sanitizeAppKey(category);
    if (!cat || !throttled(`settings:${cat}`, 1500)) return;
    trackAction("settings_change", { appId: cat });
  } catch {
    /* ignore */
  }
}

/** VFS operation kind only (create/save/delete/trash/restore/import/export/encrypt/decrypt/wipe). */
export function trackFileAction(kind: string): void {
  try {
    const k = sanitizeAppKey(kind);
    if (!k || !throttled(`file:${k}`, 300)) return;
    trackAction("file_action", { appId: k });
  } catch {
    /* ignore */
  }
}

/** AI prompt sent (ochako / concierge / offline). The prompt text is never sent. */
export function trackAiPrompt(kind: string): void {
  try {
    const k = sanitizeAppKey(kind);
    if (!k || !throttled(`ai:${k}`, 500)) return;
    trackAction("ai_prompt", { appId: k });
  } catch {
    /* ignore */
  }
}

export function trackGamePlay(appId: string): void {
  try {
    const id = sanitizeAppKey(appId);
    if (!id || !throttled(`game:${id}`, 500)) return;
    trackAction("game_play", { appId: id });
  } catch {
    /* ignore */
  }
}

export function trackSupportView(): void {
  try {
    if (!throttled("support", 1500)) return;
    trackAction("support_view");
  } catch {
    /* ignore */
  }
}

/** Ad gate opened: tier id only. */
export function trackAdGateOpen(tierId: string): void {
  try {
    const id = sanitizeAppKey(tierId) ?? "gate";
    if (!throttled(`adgate:${id}`, 800)) return;
    trackAction("ad_gate_open", { appId: id });
  } catch {
    /* ignore */
  }
}

export function trackFeedbackOpen(): void {
  try {
    if (!throttled("feedback_open", 1000)) return;
    trackAction("feedback_open");
  } catch {
    /* ignore */
  }
}

export function trackFeedbackSubmit(): void {
  trackAction("feedback_submit");
}

/** OOBE step reached (0-based index). Also sets the current phase. */
export function trackOobeStep(step: number): void {
  try {
    const n = Math.max(0, Math.min(99, Math.round(step)));
    setActivityPhase(`oobe_step_${n}`);
    trackAction("oobe_step", { appId: `step_${n}` });
  } catch {
    /* ignore */
  }
}

export function trackOobeSkip(step: number): void {
  try {
    const n = Math.max(0, Math.min(99, Math.round(step)));
    trackAction("oobe_step", { appId: `skip_${n}` });
  } catch {
    /* ignore */
  }
}

export function trackOobeComplete(kind: "complete" | "quick" | "complete_rerun" | "quick_rerun"): void {
  trackAction("oobe_complete", { appId: kind });
}

export function trackTourStep(step: number): void {
  try {
    const n = Math.max(0, Math.min(99, Math.round(step)));
    trackAction("tour_step", { appId: `step_${n}` });
  } catch {
    /* ignore */
  }
}

export function trackTourComplete(kind: "done" | "skip" = "done"): void {
  trackAction("tour_complete", { appId: kind });
}

/** Entry password gate: shown / passed. */
export function trackEntryGate(event: "show" | "pass"): void {
  try {
    entryGateState = event === "pass" ? "passed" : "locked";
    trackAction("entry_gate", { appId: event });
  } catch {
    /* ignore */
  }
}

/* ------------------- 2026-12-30 analytics gaps batch ------------------- */

/** Boot outcome (lib/boot): completed without a deferred stage, or the
 *  stage(s) that timed out / failed. Reported once per boot attempt. */
export function trackBootOutcome(input: { ok: boolean; stage?: string; stages?: string[]; ms?: number }): void {
  try {
    const stages: string[] = [];
    if (Array.isArray(input.stages)) {
      for (const raw of input.stages) {
        const id = sanitizeAppKey(raw);
        if (id && !stages.includes(id)) stages.push(id);
        if (stages.length >= 12) break;
      }
    }
    const stage = sanitizeAppKey(input.stage ?? "") ?? stages[0] ?? null;
    const ms =
      typeof input.ms === "number" && Number.isFinite(input.ms) && input.ms >= 0
        ? Math.round(Math.min(input.ms, 60 * 60 * 1000))
        : undefined;
    bootBlock = {
      ok: input.ok === true,
      ...(stage ? { stage } : {}),
      ...(stages.length > 0 ? { stages } : {}),
      ...(ms !== undefined ? { ms } : {}),
    };
    bootPending = true;
    trackAction("boot_result", { appId: input.ok === true ? "ok" : `fail_${stage ?? "unknown"}` });
  } catch {
    /* ignore */
  }
}

/** Wisp endpoint selection result: "primary" | "fallback" | "same" | "none". */
export function trackProxySelection(endpoint: string): void {
  try {
    if (endpoint === "primary" || endpoint === "fallback" || endpoint === "same" || endpoint === "none") {
      proxyBlock.ep = endpoint;
    }
  } catch {
    /* ignore */
  }
}

/** A forced re-probe / transport re-apply (refreshTransport health heal). */
export function trackProxyReselect(): void {
  try {
    proxyBlock.reselect += 1;
  } catch {
    /* ignore */
  }
}

/** Transport engine + path mode actually applied. */
export function trackProxyEngine(engine: string, mode?: string): void {
  try {
    if (engine === "epoxy" || engine === "libcurl") proxyBlock.eng = engine;
    if (mode === "auto" || mode === "wisp" || mode === "relay") proxyBlock.mode = mode;
  } catch {
    /* ignore */
  }
}

/** Shell-side proxy init (lib/proxy initProxy) outcome + duration. */
export function trackProxyInitResult(ok: boolean, ms: number): void {
  try {
    proxyBlock.ok = ok === true;
    if (Number.isFinite(ms) && ms >= 0) proxyBlock.ms = Math.round(Math.min(ms, 120_000));
    trackAction("proxy_ready", { appId: ok ? "shell_ok" : "shell_fail" });
  } catch {
    /* ignore */
  }
}

/** Browsing proxy-host (ProxyFrame iframe) ready/error outcome + duration. */
export function trackProxyHostResult(ok: boolean, ms: number): void {
  try {
    proxyBlock.hok = ok === true;
    if (Number.isFinite(ms) && ms >= 0) proxyBlock.hms = Math.round(Math.min(ms, 120_000));
    trackAction("proxy_ready", { appId: ok ? "host_ok" : "host_fail" });
  } catch {
    /* ignore */
  }
}

/** Relay request leg outcome (aggregated only, never a host/URL).
 *  via: "wisp" | "browse" | "fetch" | "browse-hedge" (→ hedge). */
export function trackProxyLeg(via: string, ok: boolean, n = 1): void {
  try {
    const count = Math.max(1, Math.min(1000, Math.round(n)));
    if (!ok) {
      proxyBlock.fails += count;
      return;
    }
    const key =
      via === "browse-hedge" || via === "hedge"
        ? "hedge"
        : via === "wisp" || via === "browse" || via === "fetch"
          ? via
          : "other";
    proxyBlock.legs[key] = (proxyBlock.legs[key] ?? 0) + count;
  } catch {
    /* ignore */
  }
}

/** Gate issuance outcome (proxyGate → CustomEvent "webos-gate-metric"). */
export function trackGateIssueResult(input: { ok?: boolean; ms?: number; stage?: string; retry?: boolean }): void {
  try {
    if (input.retry === true) {
      gateBlock.retry += 1;
      return;
    }
    if (typeof input.ok !== "boolean") return;
    gateBlock.n += 1;
    if (input.ok) {
      gateBlock.ok += 1;
    } else {
      gateBlock.fail += 1;
      const st = sanitizeAppKey(input.stage ?? "other");
      if (st) gateBlock.stage = st;
    }
    if (typeof input.ms === "number" && Number.isFinite(input.ms) && input.ms >= 0) {
      gateBlock.ms += Math.min(Math.round(input.ms), 120_000);
    }
    trackAction("gate_issue", {
      appId: input.ok ? "ok" : `fail_${sanitizeAppKey(input.stage ?? "other") ?? "other"}`,
    });
  } catch {
    /* ignore */
  }
}

/** Classified error count (category key only — never a message). */
export function trackErrorCategory(rawCategory: string, n = 1): void {
  try {
    const cat = sanitizeAppKey(rawCategory) ?? "other";
    const count = Math.max(1, Math.min(100, Math.round(n)));
    errBlock[cat] = (errBlock[cat] ?? 0) + count;
    if (throttled(`err:${cat}`, 5000)) trackAction("error", { appId: cat });
  } catch {
    /* ignore */
  }
}

/** Share completed (action succeeded), channel key only. */
export function trackShareDone(channel = "share"): void {
  try {
    trackAction("share_done", { appId: sanitizeAppKey(channel) ?? "share" });
  } catch {
    /* ignore */
  }
}

/** Browser web search executed (engine id only — never the query). */
export function trackWebSearch(engineId: string): void {
  try {
    const id = sanitizeAppKey(engineId) ?? "other";
    if (!throttled(`wsearch:${id}`, 1500)) return;
    trackAction("web_search", { appId: id });
  } catch {
    /* ignore */
  }
}

/** Ad-gate intro modal stages: shown / proceed (locker opened) / cancel. */
export function trackAdGateIntro(kind: "show" | "proceed" | "cancel"): void {
  try {
    if (!throttled(`adgi:${kind}`, 800)) return;
    trackAction("ad_gate_intro", { appId: kind });
  } catch {
    /* ignore */
  }
}

/** Ad-gate pass landing result: accepted / invalid / already longer pass. */
export function trackAdGatePass(kind: "pass" | "invalid" | "dup"): void {
  try {
    trackAction("ad_gate_pass", { appId: kind });
  } catch {
    /* ignore */
  }
}

/** Pro activation: claim (ad-gate + Scratch task) | owner | localpass. */
export function trackProActivate(kind: "claim" | "owner" | "localpass"): void {
  try {
    if (!throttled(`pro:${kind}`, 1000)) return;
    trackAction("pro_activate", { appId: kind });
  } catch {
    /* ignore */
  }
}

/** Lazy app load: recovered after a retry (n = retries) or failed. */
export function trackAppLoad(kind: "retry" | "fail", appOrLabel?: string, retries = 1): void {
  try {
    const id = sanitizeAppKey(appOrLabel) ?? "app";
    if (kind === "retry") {
      trackAction("app_load_retry", { appId: id, n: Math.max(1, Math.min(10, Math.round(retries))) });
    } else {
      trackAction("app_load_fail", { appId: id });
    }
  } catch {
    /* ignore */
  }
}

/* --------------------------- phase & dwell --------------------------- */

/**
 * Current screen/phase: "boot_splash" | "entry_gate" | "oobe_step_N" |
 * "lock_screen" | "desktop_idle" | "app:<appId>". A non-locked phase is
 * immediately refined with the active app (setActivityActiveApp).
 */
export function setActivityPhase(rawPhase: string): void {
  try {
    const p = sanitizePhase(rawPhase);
    if (!p) return;
    if (p.startsWith("oobe_step_")) {
      phaseLocked = true;
      const n = Number(p.slice("oobe_step_".length));
      if (Number.isFinite(n)) oobeStep = Math.max(0, Math.min(99, Math.round(n)));
      phase = p;
    } else if (p === "entry_gate" || p === "lock_screen" || p === "boot_splash") {
      phaseLocked = true;
      phase = p;
    } else if (p === "desktop_idle" || p.startsWith("app:")) {
      phaseLocked = false;
      phase = activeApp ? `app:${activeApp}` : "desktop_idle";
    } else {
      phaseLocked = false;
      phase = p;
    }
  } catch {
    /* ignore */
  }
}

/** Track which app is currently active (focus) and accumulate its dwell. */
export function setActivityActiveApp(rawAppId: string | null): void {
  try {
    const id = rawAppId == null ? null : sanitizeAppKey(rawAppId);
    if (id === activeApp) {
      if (!phaseLocked) phase = activeApp ? `app:${activeApp}` : "desktop_idle";
      return;
    }
    const now = Date.now();
    syncClock(now);
    finalizeAppSpan(now);
    activeApp = id;
    if (activeApp && isVisible()) appSpanSince = now;
    if (!phaseLocked) phase = activeApp ? `app:${activeApp}` : "desktop_idle";
  } catch {
    /* ignore */
  }
}

/** Called when the shell becomes ready (desktop interactive). */
export function markActivityBootReady(): void {
  try {
    if (booted) return;
    booted = true;
    bootMs = Math.max(0, Date.now() - loadStartedAt);
    if (!phaseLocked && (phase === "boot_splash" || phase === "boot")) {
      phase = activeApp ? `app:${activeApp}` : "desktop_idle";
    }
  } catch {
    /* ignore */
  }
}

function currentExit(): ExitContext {
  const ex: ExitContext = { phase, booted, bootMs };
  if (activeApp) ex.app = activeApp;
  if (phase.startsWith("oobe_step_") && oobeStep != null) ex.oobeStep = oobeStep;
  if (entryGateState) ex.entryGate = entryGateState;
  return ex;
}

/* --------------------------- return interval --------------------------- */

function visitBucket(count: number): string {
  if (count <= 1) return "v1";
  if (count <= 3) return "v2_3";
  if (count <= 10) return "v4_10";
  if (count <= 30) return "v11_30";
  if (count <= 100) return "v31_100";
  return "v100_plus";
}

function computeReturnInterval(now: number, last: number): ReturnInterval {
  if (!(last > 0) || !(now > last)) return "first";
  const diff = now - last;
  if (diff < 3_600_000) return "lt1h";
  const dayDiff = Math.floor(diff / 86_400_000);
  if (dayDiff < 1) return "same_day";
  if (dayDiff <= 3) return "1to3d";
  if (dayDiff <= 7) return "4to7d";
  if (dayDiff <= 30) return "8to30d";
  return "31d_plus";
}

function initReturnVisit(): void {
  try {
    if (sessionStorage.getItem(VISIT_MARKED_KEY) === "1") {
      // Same tab session (reload): reuse the visit already counted.
      const raw = sessionStorage.getItem(RET_KEY);
      if (raw) {
        const p = JSON.parse(raw) as Partial<ReturnInfo> | null;
        if (p && typeof p.interval === "string" && RETURN_INTERVALS.includes(p.interval as ReturnInterval)) {
          returnInfo = {
            interval: p.interval as ReturnInterval,
            bucket: typeof p.bucket === "string" ? p.bucket : "",
            visitCount: typeof p.visitCount === "number" ? p.visitCount : 1,
          };
          retPending = sessionStorage.getItem(RET_SENT_KEY) !== "1";
        }
      }
      return;
    }
    const now = Date.now();
    let last = 0;
    try {
      const lastRaw = localStorage.getItem(LAST_VISIT_KEY);
      if (lastRaw) {
        const n = Number(lastRaw);
        if (Number.isFinite(n) && n > 0) last = n;
      }
    } catch {
      /* ignore */
    }
    let count = 1;
    try {
      const countRaw = localStorage.getItem(VISIT_COUNT_KEY);
      if (countRaw) {
        const n = Number(countRaw);
        if (Number.isFinite(n) && n > 0) count = Math.min(100_000, Math.round(n) + 1);
      }
    } catch {
      /* ignore */
    }
    returnInfo = { interval: computeReturnInterval(now, last), bucket: visitBucket(count), visitCount: count };
    retPending = true;
    try {
      localStorage.setItem(LAST_VISIT_KEY, String(now));
      localStorage.setItem(VISIT_COUNT_KEY, String(count));
    } catch {
      /* ignore */
    }
    try {
      sessionStorage.setItem(VISIT_MARKED_KEY, "1");
      sessionStorage.setItem(RET_KEY, JSON.stringify(returnInfo));
    } catch {
      /* ignore */
    }
    localRecordReturn(returnInfo);
  } catch {
    /* ignore */
  }
}

/* -------------------------------- flush -------------------------------- */

interface Batch {
  activeMs: number;
  events: ActivityEvent[];
  wallMs: number;
  theme?: string;
  ret?: ReturnInfo;
  exit: ExitContext;
  appDwellMs?: Record<string, number>;
  ctx?: ActivityContext;
  boot?: ActivityBootBlock;
  proxy?: ActivityProxyBlock;
  gate?: ActivityGateBlock;
  errs?: Record<string, number>;
}

function recordLocalActiveNow(now = Date.now()): void {
  try {
    syncClock(now);
    const total = currentActiveMs(now);
    const delta = total - localActiveRecordedMs;
    if (delta > 0) {
      localRecordActive(delta);
      localActiveRecordedMs = total;
    }
  } catch {
    /* ignore */
  }
}

function recordLocalDwellNow(now = Date.now()): void {
  try {
    const live = currentAppDwellMap(now);
    const deltas: Record<string, number> = {};
    for (const [app, ms] of Object.entries(live)) {
      const delta = Math.round(ms) - (localDwellRecorded[app] ?? 0);
      if (delta > 0) deltas[app] = delta;
    }
    if (Object.keys(deltas).length === 0) return;
    localRecordDwell(deltas);
    for (const [app, ms] of Object.entries(live)) localDwellRecorded[app] = Math.round(ms);
  } catch {
    /* ignore */
  }
}

function buildContext(): ActivityContext {
  const ctx: ActivityContext = {};
  try {
    const c = gaContextSnapshot();
    if (c.lang) ctx.lang = c.lang;
    if (c.dev) ctx.dev = c.dev;
    if (c.scr) ctx.scr = c.scr;
    if (c.br) ctx.br = c.br;
    if (c.os) ctx.os = c.os;
    if (c.ent) ctx.ent = c.ent;
    if (c.bp) ctx.bp = c.bp;
    const ref = gaReferrerInfo();
    if (ref.flavour) ctx.ref = ref.flavour;
    if (ref.flavour === "external" && ref.domain) ctx.refd = ref.domain;
  } catch {
    /* context is best-effort */
  }
  return ctx;
}

function hasProxyPending(): boolean {
  return (
    typeof proxyBlock.ok === "boolean" ||
    typeof proxyBlock.ms === "number" ||
    typeof proxyBlock.hok === "boolean" ||
    typeof proxyBlock.hms === "number" ||
    proxyBlock.fails > 0 ||
    proxyBlock.reselect > 0 ||
    Object.keys(proxyBlock.legs).length > 0
  );
}

/** Always includes the persistent route labels (ep/eng/mode) when known; the
 *  pending counters are cleared by takeProxyPending after the batch is fixed. */
function buildProxyBlock(): ActivityProxyBlock | null {
  const b: ActivityProxyBlock = {};
  let any = false;
  if (proxyBlock.ep) {
    b.ep = proxyBlock.ep;
    any = true;
  }
  if (proxyBlock.eng) {
    b.eng = proxyBlock.eng;
    any = true;
  }
  if (proxyBlock.mode) {
    b.mode = proxyBlock.mode;
    any = true;
  }
  if (typeof proxyBlock.ok === "boolean") {
    b.ok = proxyBlock.ok;
    any = true;
  }
  if (typeof proxyBlock.ms === "number") {
    b.ms = proxyBlock.ms;
    any = true;
  }
  if (typeof proxyBlock.hok === "boolean") {
    b.hok = proxyBlock.hok;
    any = true;
  }
  if (typeof proxyBlock.hms === "number") {
    b.hms = proxyBlock.hms;
    any = true;
  }
  if (Object.keys(proxyBlock.legs).length > 0) {
    b.legs = { ...proxyBlock.legs };
    any = true;
  }
  if (proxyBlock.fails > 0) {
    b.fails = proxyBlock.fails;
    any = true;
  }
  if (proxyBlock.reselect > 0) {
    b.reselect = proxyBlock.reselect;
    any = true;
  }
  return any ? b : null;
}

function takeProxyPending(): void {
  proxyBlock.ok = undefined;
  proxyBlock.ms = undefined;
  proxyBlock.hok = undefined;
  proxyBlock.hms = undefined;
  proxyBlock.legs = {};
  proxyBlock.fails = 0;
  proxyBlock.reselect = 0;
}

function restoreProxyPending(b: ActivityProxyBlock): void {
  if (typeof b.ok === "boolean" && typeof proxyBlock.ok !== "boolean") proxyBlock.ok = b.ok;
  if (typeof b.ms === "number" && typeof proxyBlock.ms !== "number") proxyBlock.ms = b.ms;
  if (typeof b.hok === "boolean" && typeof proxyBlock.hok !== "boolean") proxyBlock.hok = b.hok;
  if (typeof b.hms === "number" && typeof proxyBlock.hms !== "number") proxyBlock.hms = b.hms;
  if (b.legs) {
    for (const [k, v] of Object.entries(b.legs)) proxyBlock.legs[k] = (proxyBlock.legs[k] ?? 0) + v;
  }
  if (typeof b.fails === "number") proxyBlock.fails += b.fails;
  if (typeof b.reselect === "number") proxyBlock.reselect += b.reselect;
}

function hasGatePending(): boolean {
  return gateBlock.ok > 0 || gateBlock.fail > 0 || gateBlock.retry > 0;
}

function buildGateBlock(): ActivityGateBlock | null {
  if (!hasGatePending()) return null;
  const out: ActivityGateBlock = {
    ok: gateBlock.ok,
    fail: gateBlock.fail,
    ms: gateBlock.ms,
    n: gateBlock.n,
    retry: gateBlock.retry,
  };
  if (gateBlock.stage) out.stage = gateBlock.stage;
  return out;
}

function takeGatePending(): void {
  gateBlock.ok = 0;
  gateBlock.fail = 0;
  gateBlock.ms = 0;
  gateBlock.n = 0;
  gateBlock.retry = 0;
  gateBlock.stage = undefined;
}

function restoreGatePending(b: ActivityGateBlock): void {
  gateBlock.ok += b.ok;
  gateBlock.fail += b.fail;
  gateBlock.ms += b.ms;
  gateBlock.n += b.n;
  gateBlock.retry += b.retry;
  if (b.stage) gateBlock.stage = b.stage;
}

function hasErrPending(): boolean {
  return Object.keys(errBlock).length > 0;
}

function buildErrBlock(): Record<string, number> | null {
  const keys = Object.keys(errBlock);
  if (keys.length === 0) return null;
  return { ...errBlock };
}

function takeErrPending(): void {
  for (const k of Object.keys(errBlock)) delete errBlock[k];
}

function restoreErrPending(b: Record<string, number>): void {
  for (const [k, v] of Object.entries(b)) errBlock[k] = (errBlock[k] ?? 0) + v;
}

function takeBatch(): Batch | null {
  const now = Date.now();
  syncClock(now);
  const totalActive = currentActiveMs(now);
  const activeDelta = Math.max(0, Math.min(2 * 60 * 60 * 1000, totalActive - sentActiveMs));

  // Incremental per-app dwell (only apps with new ms, capped count).
  const liveDwell = currentAppDwellMap(now);
  const dwellEntries: [string, number][] = [];
  for (const [app, ms] of Object.entries(liveDwell)) {
    const delta = Math.round(ms) - (appDwellSent[app] ?? 0);
    if (delta > 0) dwellEntries.push([app, Math.min(delta, 6 * 60 * 60 * 1000)]);
  }
  dwellEntries.sort((a, b) => b[1] - a[1]);
  const dwellPick = dwellEntries.slice(0, MAX_BATCH_APPS);
  const appDwellMs: Record<string, number> = {};
  for (const [app, ms] of dwellPick) appDwellMs[app] = ms;
  const hasDwell = Object.keys(appDwellMs).length > 0;

  const includeRet = retPending && !!returnInfo;
  const hasBoot = bootPending && !!bootBlock;
  const hasProxy = hasProxyPending();
  const hasGate = hasGatePending();
  const hasErrs = hasErrPending();
  if (
    queue.length === 0 &&
    activeDelta <= 0 &&
    !hasDwell &&
    !includeRet &&
    !hasBoot &&
    !hasProxy &&
    !hasGate &&
    !hasErrs
  ) {
    return null;
  }

  const ctx = buildContext();
  for (const [dim, val] of Object.entries(ctx as Record<string, unknown>)) {
    localRecordContext(dim, val as string | number | undefined);
  }
  const bootOut = hasBoot ? bootBlock : null;
  const proxyOut = buildProxyBlock();
  const gateOut = buildGateBlock();
  const errOut = buildErrBlock();
  takeProxyPending();
  takeGatePending();
  takeErrPending();

  const events = queue.slice(0, MAX_BATCH_EVENTS);
  queue = queue.slice(events.length);
  saveQueue();
  sentActiveMs += activeDelta;
  for (const [app, ms] of Object.entries(appDwellMs)) {
    appDwellSent[app] = (appDwellSent[app] ?? 0) + ms;
  }
  const batch: Batch = {
    activeMs: Math.round(activeDelta),
    events,
    wallMs: Math.max(0, Math.min(12 * 60 * 60 * 1000, now - sessionStart)),
    ...(currentTheme ? { theme: currentTheme } : {}),
    exit: currentExit(),
    ...(includeRet && returnInfo ? { ret: returnInfo } : {}),
    ...(hasDwell ? { appDwellMs } : {}),
    ...(Object.keys(ctx).length > 0 ? { ctx } : {}),
    ...(bootOut ? { boot: bootOut } : {}),
    ...(proxyOut ? { proxy: proxyOut } : {}),
    ...(gateOut ? { gate: gateOut } : {}),
    ...(errOut ? { errs: errOut } : {}),
  };
  return batch;
}

function requeue(batch: Batch): void {
  if (batch.events.length > 0) {
    queue = [...batch.events, ...queue].slice(-MAX_QUEUE_EVENTS);
    saveQueue();
  }
  // give the active time / dwell back so the next successful flush reports it
  // (the local aggregate was already written and is NOT reverted)
  sentActiveMs = Math.max(0, sentActiveMs - batch.activeMs);
  if (batch.appDwellMs) {
    for (const [app, ms] of Object.entries(batch.appDwellMs)) {
      appDwellSent[app] = Math.max(0, (appDwellSent[app] ?? 0) - ms);
    }
  }
  if (batch.ret) retPending = true;
  if (batch.boot) bootPending = true;
  if (batch.proxy) restoreProxyPending(batch.proxy);
  if (batch.gate) restoreGatePending(batch.gate);
  if (batch.errs) restoreErrPending(batch.errs);
}

async function sendBatch(batch: Batch, keepalive: boolean): Promise<void> {
  const c = batch.ctx;
  const res = await gateFetch(ACTIVITY_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      v: 3,
      sid: getSid(),
      flavor: flavorLabel(),
      ...(batch.theme ? { theme: batch.theme } : {}),
      ...(c?.lang ? { lang: c.lang } : {}),
      ...(c?.dev ? { dev: c.dev } : {}),
      ...(c?.scr ? { scr: c.scr } : {}),
      ...(c?.br ? { br: c.br } : {}),
      ...(c?.os ? { os: c.os } : {}),
      ...(c?.ref ? { ref: c.ref } : {}),
      ...(c?.refd ? { refd: c.refd } : {}),
      ...(c?.ent ? { ent: c.ent } : {}),
      ...(c?.bp ? { bp: c.bp } : {}),
      activeMs: batch.activeMs,
      wallMs: batch.wallMs,
      events: batch.events,
      exit: batch.exit,
      ...(batch.ret ? { ret: batch.ret } : {}),
      ...(batch.appDwellMs ? { appDwellMs: batch.appDwellMs } : {}),
      ...(batch.boot ? { boot: batch.boot } : {}),
      ...(batch.proxy ? { proxy: batch.proxy } : {}),
      ...(batch.gate ? { gate: batch.gate } : {}),
      ...(batch.errs ? { errs: batch.errs } : {}),
    }),
    ...(keepalive ? { keepalive: true } : {}),
  });
  if (res.ok) return;
  // 404/405 = this relay build has no /activity route yet: stop sending
  // for the rest of the session (local aggregation keeps working).
  if (res.status === 404 || res.status === 405) {
    relayDisabled = true;
    return;
  }
  throw new Error(`activity http ${res.status}`);
}

function flush(keepalive = false, terminal = false): void {
  try {
    const now = Date.now();
    // Local aggregation is independent of the relay: always record
    // the active time / dwell first (also while the relay route is missing).
    recordLocalActiveNow(now);
    recordLocalDwellNow(now);
    // GA4 dwell mirror (additive, sent even when the relay is disabled or
    // a relay flush is in flight; one webos_dwell per flush batch).
    mirrorDwellToGa(currentActiveMs(now), currentAppDwellMap(now), terminal);
    if (terminal) localRecordExit();
    if (relayDisabled || flushing) return;
    const batch = takeBatch();
    if (!batch) return;
    flushing = true;
    void sendBatch(batch, keepalive)
      .then(() => {
        if (batch.ret) {
          retPending = false;
          try {
            sessionStorage.setItem(RET_SENT_KEY, "1");
          } catch {
            /* ignore */
          }
        }
        if (batch.boot) bootPending = false;
      })
      .catch(() => {
        requeue(batch);
      })
      .finally(() => {
        flushing = false;
        lastFlushAt = Date.now();
      });
  } catch {
    /* ignore */
  }
}

/** Start tracking (idempotent). Called once from main.tsx. */
export function initActivityAnalytics(): void {
  if (started || typeof window === "undefined" || typeof document === "undefined") return;
  started = true;
  sessionStart = Date.now();
  loadStartedAt = sessionStart;
  lastFlushAt = sessionStart;
  getSid();
  try {
    const savedTheme = sanitizeAppKey(sessionStorage.getItem(THEME_KEY));
    if (savedTheme) {
      currentTheme = savedTheme;
      setGaTheme(savedTheme);
    }
  } catch {
    /* ignore */
  }
  loadQueue();
  initReturnVisit();
  syncClock();

  // Gate issuance metrics from lib/proxyGate (that module cannot import
  // this one: this module already imports it). Dispatched as a window
  // CustomEvent "webos-gate-metric" with { ok, ms, stage } or { retry }.
  try {
    window.addEventListener("webos-gate-metric", (ev) => {
      try {
        const d = (ev as CustomEvent).detail as
          | { ok?: unknown; ms?: unknown; stage?: unknown; retry?: unknown }
          | null;
        if (!d || typeof d !== "object") return;
        if (d.retry === true) {
          trackGateIssueResult({ retry: true });
          return;
        }
        if (typeof d.ok === "boolean") {
          trackGateIssueResult({
            ok: d.ok,
            ms: typeof d.ms === "number" ? d.ms : undefined,
            stage: typeof d.stage === "string" ? d.stage : undefined,
          });
        }
      } catch {
        /* ignore */
      }
    });
  } catch {
    /* ignore */
  }

  document.addEventListener("visibilitychange", () => {
    try {
      syncClock();
      if (document.visibilityState === "hidden") {
        flush(true, true);
      }
    } catch {
      /* ignore */
    }
  });
  window.addEventListener("pagehide", () => {
    try {
      syncClock();
      flush(true, true);
    } catch {
      /* ignore */
    }
  });
  timer = window.setInterval(() => {
    try {
      syncClock();
      flush(false);
    } catch {
      /* ignore */
    }
  }, FLUSH_INTERVAL_MS);

  // First batch shortly after boot so early actions leave promptly.
  window.setTimeout(() => {
    try {
      syncClock();
      flush(false);
    } catch {
      /* ignore */
    }
  }, 8_000);
}

/** Test / diagnostics helper. */
export function activityTrackerState(): {
  queued: number;
  activeMs: number;
  relayDisabled: boolean;
  phase: string;
  activeApp: string | null;
  theme: string | null;
  booted: boolean;
  bootMs: number;
  bootPending: boolean;
  proxy: { ep?: string; eng?: string; mode?: string; legs: Record<string, number>; fails: number; reselect: number };
  gate: ActivityGateBlock;
  errs: Record<string, number>;
  ctx: ActivityContext;
} {
  return {
    queued: queue.length,
    activeMs: Math.round(currentActiveMs()),
    relayDisabled,
    phase,
    activeApp,
    theme: currentTheme,
    booted,
    bootMs,
    bootPending,
    proxy: {
      ...(proxyBlock.ep ? { ep: proxyBlock.ep } : {}),
      ...(proxyBlock.eng ? { eng: proxyBlock.eng } : {}),
      ...(proxyBlock.mode ? { mode: proxyBlock.mode } : {}),
      legs: { ...proxyBlock.legs },
      fails: proxyBlock.fails,
      reselect: proxyBlock.reselect,
    },
    gate: { ...gateBlock },
    errs: { ...errBlock },
    ctx: buildContext(),
  };
}

/** Stop the periodic timer (tests only; the shell never calls this). */
export function stopActivityAnalyticsForTests(): void {
  if (timer != null) {
    window.clearInterval(timer);
    timer = null;
  }
  started = false;
  void lastFlushAt;
}
