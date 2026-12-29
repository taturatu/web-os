/**
 * Activity analytics (2026-12-29, owner request): measure how long a
 * visit stays and what the visitor did — dwell time (wall + visible/
 * active time) and action counts — with NO personal data.
 *
 * What is sent (POST <relay>/activity via gateFetch, batched):
 *   { v: 1, sid, flavor, activeMs, wallMs,
 *     events: [{ t: "app_open"|"url_open"|"app_download"|"video_view"|"share_click",
 *                appId?, host?, n? }] }
 *   - sid: a random per-tab session id (sessionStorage, no device id,
 *     no cookie, no IP sent by the client; the relay does not store IP
 *     or UA for these records);
 *   - host: hostname only (www. stripped, query/path dropped);
 *   - appId: a registry app id (or channel name for share_click);
 *   - activeMs / wallMs / n: numbers only.
 *   No input text, no URL path/query, no e-mail, no identifiers.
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
const FLUSH_INTERVAL_MS = 30_000;
const MAX_BATCH_EVENTS = 120;
const MAX_QUEUE_EVENTS = 400;
const MAX_LOCAL_DAYS = 31;
const MAX_HOST_REPEAT_MS = 4_000;

export type ActivityType =
  | "app_open"
  | "url_open"
  | "app_download"
  | "video_view"
  | "share_click";

export interface ActivityEvent {
  t: ActivityType;
  appId?: string;
  host?: string;
  n?: number;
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
  days: Record<string, { activeMs: number; actions: number }>;
  updatedAt: number;
}

interface LocalStore {
  totalActiveMs: number;
  actions: Partial<Record<ActivityType, number>>;
  apps: Record<string, number>;
  hosts: Record<string, number>;
  days: Record<string, LocalActivityDay>;
  updatedAt: number;
}

const EMPTY_LOCAL: LocalStore = {
  totalActiveMs: 0,
  actions: {},
  apps: {},
  hosts: {},
  days: {},
  updatedAt: 0,
};

const ACTIVITY_TYPES: ActivityType[] = [
  "app_open",
  "url_open",
  "app_download",
  "video_view",
  "share_click",
];

function sanitizeAppKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().slice(0, 64);
  return /^[A-Za-z0-9_.:-]{1,64}$/.test(s) ? s : null;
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

/* ------------------------------- state ------------------------------- */

let started = false;
let sid: string | null = null;
let queue: ActivityEvent[] = [];
let activeAccumMs = 0; // finalized active ms before the current visible span
let activeSince: number | null = null;
let sentActiveMs = 0; // active ms already reported (or queued for reporting)
let localActiveRecordedMs = 0; // active ms already written to the local aggregate
let sessionStart = 0;
let lastFlushAt = 0;
let relayDisabled = false;
let flushing = false;
let timer: number | null = null;
const lastHostSeen = new Map<string, number>();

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

function syncClock(now = Date.now()): void {
  if (isVisible()) {
    if (activeSince == null) activeSince = now;
  } else if (activeSince != null) {
    activeAccumMs += Math.max(0, now - activeSince);
    activeSince = null;
  }
}

function currentActiveMs(now = Date.now()): number {
  return activeAccumMs + (activeSince != null ? Math.max(0, now - activeSince) : 0);
}

/* --------------------------- local aggregate --------------------------- */

function loadLocal(): LocalStore {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return { ...EMPTY_LOCAL };
    const p = JSON.parse(raw) as Partial<LocalStore> | null;
    if (!p || typeof p !== "object") return { ...EMPTY_LOCAL };
    return {
      totalActiveMs: typeof p.totalActiveMs === "number" && p.totalActiveMs >= 0 ? p.totalActiveMs : 0,
      actions: p.actions && typeof p.actions === "object" ? (p.actions as LocalStore["actions"]) : {},
      apps: p.apps && typeof p.apps === "object" ? (p.apps as Record<string, number>) : {},
      hosts: p.hosts && typeof p.hosts === "object" ? (p.hosts as Record<string, number>) : {},
      days: p.days && typeof p.days === "object" ? (p.days as Record<string, LocalActivityDay>) : {},
      updatedAt: typeof p.updatedAt === "number" ? p.updatedAt : 0,
    };
  } catch {
    return { ...EMPTY_LOCAL };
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

function localRecordEvents(events: ActivityEvent[]): void {
  if (events.length === 0) return;
  try {
    const s = loadLocal();
    const dayKey = dateKey();
    const day: LocalActivityDay =
      s.days[dayKey] ?? { activeMs: 0, actions: {}, apps: {}, hosts: {} };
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
    }
    s.days[dayKey] = day;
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

/** Local (this device / this user) activity summary for the owner panel. */
export function activityLocalSummary(): LocalActivitySummary {
  const s = loadLocal();
  const days: Record<string, { activeMs: number; actions: number }> = {};
  for (const [k, v] of Object.entries(s.days)) {
    let actions = 0;
    for (const n of Object.values(v.actions ?? {})) actions += typeof n === "number" ? n : 0;
    days[k] = { activeMs: typeof v.activeMs === "number" ? v.activeMs : 0, actions };
  }
  return {
    totalActiveMs: s.totalActiveMs,
    actions: s.actions,
    apps: s.apps,
    hosts: s.hosts,
    days,
    updatedAt: s.updatedAt,
  };
}

/* ------------------------------ tracking ------------------------------ */

function pushEvent(ev: ActivityEvent): void {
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

/* -------------------------------- flush -------------------------------- */

interface Batch {
  activeMs: number;
  events: ActivityEvent[];
  wallMs: number;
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

function takeBatch(): Batch | null {
  const now = Date.now();
  syncClock(now);
  const totalActive = currentActiveMs(now);
  const activeDelta = Math.max(0, Math.min(2 * 60 * 60 * 1000, totalActive - sentActiveMs));
  if (queue.length === 0 && activeDelta <= 0) return null;
  const events = queue.slice(0, MAX_BATCH_EVENTS);
  queue = queue.slice(events.length);
  saveQueue();
  sentActiveMs += activeDelta;
  return {
    activeMs: Math.round(activeDelta),
    events,
    wallMs: Math.max(0, Math.min(12 * 60 * 60 * 1000, now - sessionStart)),
  };
}

function requeue(batch: Batch): void {
  if (batch.events.length > 0) {
    queue = [...batch.events, ...queue].slice(-MAX_QUEUE_EVENTS);
    saveQueue();
  }
  // give the active time back so the next successful flush reports it
  // (the local aggregate was already written and is NOT reverted)
  sentActiveMs = Math.max(0, sentActiveMs - batch.activeMs);
}

async function sendBatch(batch: Batch, keepalive: boolean): Promise<void> {
  const res = await gateFetch(ACTIVITY_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      v: 1,
      sid: getSid(),
      flavor: flavorLabel(),
      activeMs: batch.activeMs,
      wallMs: batch.wallMs,
      events: batch.events,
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

function flush(keepalive = false): void {
  try {
    // Local aggregation is independent of the relay: always record
    // the active time first (also while the relay route is missing).
    recordLocalActiveNow();
    if (relayDisabled || flushing) return;
    const batch = takeBatch();
    if (!batch) return;
    flushing = true;
    void sendBatch(batch, keepalive)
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
  lastFlushAt = sessionStart;
  getSid();
  loadQueue();
  syncClock();

  document.addEventListener("visibilitychange", () => {
    try {
      syncClock();
      if (document.visibilityState === "hidden") {
        flush(true);
      }
    } catch {
      /* ignore */
    }
  });
  window.addEventListener("pagehide", () => {
    try {
      syncClock();
      flush(true);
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
export function activityTrackerState(): { queued: number; activeMs: number; relayDisabled: boolean } {
  return {
    queued: queue.length,
    activeMs: Math.round(currentActiveMs()),
    relayDisabled,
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
