/**
 * Automatic error reporting (2026-12-29, owner request): when an
 * uncaught error / unhandled promise rejection / React render crash
 * happens inside Web OS, send a short, privacy-masked description to
 * the developer through the SAME relay path the Feedback app uses
 * (POST <relay>/feedback, gateFetch with the usual x-proxy-token).
 *
 * The relay stores these like any other feedback note (appId
 * "system-error", body starting with "[自動エラー]"), so they show up
 * in the developer inbox (GET /feedback with the read key, and the
 * Settings → 開発者 → フィードバック tab on the owner device).
 *
 * Safety rails (all required):
 *  - no self-loop: the report path never re-enters the reporter; its
 *    own failures are swallowed (no unhandledrejection from us);
 *  - dedupe: the same error signature is sent at most once per
 *    DEDUPE_WINDOW_MS; repeats are counted locally only;
 *  - session cap: at most MAX_PER_SESSION reports per tab session
 *    (persisted in sessionStorage so a reload does not reset it);
 *  - masking: e-mail, phone numbers, URL query strings, Bearer/JWT/
 *    token-shaped values, key=value secrets and long base64/hex blobs
 *    are replaced before anything leaves the device; the body is
 *    truncated;
 *  - offline: nothing is sent while navigator.onLine === false;
 *  - InstaBox-only edition: the Feedback app disables sending there by
 *    design (the relay is not used by that edition), so this does too.
 *
 * Node-context safety: vite.config.ts loads parts of the tree in
 * Node, so every DOM/storage access is guarded and nothing happens
 * at import time.
 */
import { gateFetch, relayEndpoint } from "./proxyGate";
import { runningBuildId } from "./appUpdates";
import { IS_INSTABOX_FLAVOR } from "./flavor";
import { trackErrorCategory } from "./activityAnalytics";

const REPORT_PATH = "/feedback";
const SESSION_KEY = "webos.errReport.v1";
const MAX_PER_SESSION = 5;
const DEDUPE_WINDOW_MS = 3 * 60 * 1000;
const SEND_DELAY_MS = 700;
const MAX_TEXT = 1800;
const MAX_STACK = 1100;

export const ERROR_REPORT_APP_ID = "system-error";
export const ERROR_REPORT_PREFIX = "[自動エラー]";

interface Counters {
  sent: number;
  suppressed: number;
}

function readCounters(): Counters {
  try {
    const raw = typeof sessionStorage !== "undefined" ? sessionStorage.getItem(SESSION_KEY) : null;
    if (!raw) return { sent: 0, suppressed: 0 };
    const p = JSON.parse(raw) as Partial<Counters> | null;
    return {
      sent: typeof p?.sent === "number" && p.sent >= 0 ? Math.floor(p.sent) : 0,
      suppressed: typeof p?.suppressed === "number" && p.suppressed >= 0 ? Math.floor(p.suppressed) : 0,
    };
  } catch {
    return { sent: 0, suppressed: 0 };
  }
}

function writeCounters(c: Counters): void {
  try {
    if (typeof sessionStorage !== "undefined") sessionStorage.setItem(SESSION_KEY, JSON.stringify(c));
  } catch {
    /* storage unavailable — the in-memory guard still applies */
  }
}

/** Mask personal data / credentials before anything leaves the device. */
export function maskSensitive(input: string): string {
  let s = String(input ?? "");
  if (!s) return "";
  // inline images (data URLs)
  s = s.replace(/data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi, "[data]");
  // URL query strings (may carry tokens / codes)
  s = s.replace(/(https?:\/\/[^\s?#"'<>]+)\?[^\s"'<>)]*/gi, "$1?[redacted]");
  // e-mail addresses
  s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]");
  // Japanese / international phone numbers (separated or compact)
  s = s.replace(/(^|[^\d])(\+?81[-\s]?\d{1,4}[-\s]?\d{1,4}[-\s]?\d{3,4})\b/g, "$1[phone]");
  s = s.replace(/(^|[^\d])(0\d{1,4}-\d{1,4}-\d{3,4})\b/g, "$1[phone]");
  s = s.replace(/(^|[^\d])(0\d{9,10})\b/g, "$1[phone]");
  // JWTs
  s = s.replace(/\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{4,}\b/g, "[jwt]");
  // Authorization headers
  s = s.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, "$1 [redacted]");
  // token-ish headers
  s = s.replace(
    /\b(x-proxy-token|x-rx-token|x-gate-unlock|x-account-token|x-feedback-key)\b(\s*[:=]\s*)[^\s,;"']+/gi,
    "$1$2[redacted]",
  );
  // key=value / key: value secrets
  s = s.replace(
    /\b(token|password|passwd|passphrase|secret|apikey|api[_-]?key|pin|unlock|rxpass|ref|code)\b(\s*[:=]\s*)[^\s&,;"']+/gi,
    "$1$2[redacted]",
  );
  // long base64/hex-ish blobs (session ids, keys, hashes, chunk signatures)
  s = s.replace(/\b[A-Za-z0-9+/_-]{32,}={0,2}\b/g, "[token]");
  return s;
}

function errorParts(err: unknown): { name: string; message: string; stack: string } {
  if (err instanceof Error) {
    return {
      name: err.name || "Error",
      message: String(err.message || ""),
      stack: String(err.stack || ""),
    };
  }
  if (typeof err === "string") return { name: "Error", message: err, stack: "" };
  if (err && typeof err === "object") {
    const o = err as { name?: unknown; message?: unknown; stack?: unknown; reason?: unknown };
    if (typeof o.message === "string") {
      return {
        name: typeof o.name === "string" ? o.name : "Error",
        message: o.message,
        stack: typeof o.stack === "string" ? o.stack : "",
      };
    }
    if ("reason" in o) return errorParts(o.reason);
    try {
      return { name: "Error", message: JSON.stringify(err).slice(0, 500), stack: "" };
    } catch {
      return { name: "Error", message: String(err), stack: "" };
    }
  }
  return { name: "Error", message: String(err ?? ""), stack: "" };
}

function shouldIgnore(name: string, message: string): boolean {
  const hay = `${name} ${message}`.toLowerCase();
  if (!hay.trim()) return true;
  // our own report text must never bounce back into the reporter
  if (message.includes(ERROR_REPORT_PREFIX)) return true;
  // benign / user-initiated cancellations
  if (name === "AbortError" || hay.includes("the user aborted a request") || hay.includes("signal is aborted")) return true;
  if (name === "NotAllowedError") return true;
  if (hay.includes("resizeobserver loop")) return true;
  if (hay.includes("script error.")) return true;
  if (hay.includes("the play() request was interrupted")) return true;
  return false;
}

const seen = new Map<string, { last: number; count: number }>();
let installed = false;
let inFlight = 0;
let lastSentAt = 0;

function composeText(
  kind: string,
  source: string,
  name: string,
  message: string,
  stack: string,
  extra?: Record<string, string>,
): string {
  const build = runningBuildId() ?? "unknown";
  const lines: string[] = [
    `${ERROR_REPORT_PREFIX} ${kind}`,
    `message: ${name}: ${message}`.slice(0, 500),
    `source: ${source || "unknown"}`,
  ];
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v) lines.push(`${k}: ${String(v).slice(0, 120)}`);
    }
  }
  lines.push(`build: ${build}`, `at: ${new Date().toISOString()}`);
  if (stack) {
    const trimmed = stack.split("\n").slice(0, 12).join("\n");
    lines.push("stack:", trimmed.slice(0, MAX_STACK));
  }
  return maskSensitive(lines.join("\n")).slice(0, MAX_TEXT);
}

async function sendReport(text: string, buildId: string | null): Promise<void> {
  try {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    if (IS_INSTABOX_FLAVOR) return;
    const res = await gateFetch(relayEndpoint(REPORT_PATH), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        appId: ERROR_REPORT_APP_ID,
        kind: "error",
        text,
        ...(buildId ? { buildId } : {}),
        category: "bug",
        priority: "high",
      }),
      keepalive: true,
    });
    // Response body is not needed; a non-OK answer is simply dropped
    // (never retried, never reported — avoids any feedback loop).
    if (!res.ok) void res.text().catch(() => undefined);
  } catch {
    /* reporting must never throw or re-enter */
  }
}

export type ReportKind = "error" | "unhandledrejection" | "react" | "resource";

/**
 * Coarse error classification for the anonymous activity analytics
 * (2026-12-30 analytics gaps): a fixed category key only — the message
 * text and stack never leave this module for the analytics path.
 */
export function classifyError(kind: string, source: string, message: string): string {
  const hay = `${source} ${message}`.toLowerCase();
  if (kind === "react") return "react";
  if (kind === "resource") return "resource";
  if (hay.includes("dynamically imported") || hay.includes("importing a module") || hay.includes("chunkloaderror") || hay.includes("loading chunk") || hay.includes("failed to load chunk")) {
    return "chunk_load";
  }
  if (kind === "unhandledrejection") return "unhandledrejection";
  if (hay.includes("websocket") || hay.includes("wisp") || hay.includes("mux")) return "proxy_ws";
  if (hay.includes("gate") || hay.includes("issuance") || hay.includes("challenge")) return "gate";
  if (hay.includes("failed to fetch") || hay.includes("networkerror") || hay.includes("load failed") || hay.includes("network")) {
    return "network";
  }
  if (hay.includes("quota") || hay.includes("localstorage") || hay.includes("indexeddb") || hay.includes("storage")) {
    return "storage";
  }
  return kind === "error" ? "runtime" : "other";
}

/**
 * Report one uncaught error. Safe to call from anywhere (event
 * listeners, React error boundaries): never throws, never loops,
 * never sends more than MAX_PER_SESSION per session.
 */
export function reportCaughtError(
  source: string,
  err: unknown,
  opts?: { kind?: ReportKind; extra?: Record<string, string> },
): void {
  try {
    if (typeof window === "undefined") return;
    const kind = opts?.kind ?? "error";
    const { name, message, stack } = errorParts(err);
    if (shouldIgnore(name, message)) return;

    const now = Date.now();
    const signature = `${kind}|${source}|${name}|${message.slice(0, 160)}`;
    const prev = seen.get(signature);
    if (prev && now - prev.last < DEDUPE_WINDOW_MS) {
      prev.count += 1;
      const c = readCounters();
      c.suppressed += 1;
      writeCounters(c);
      return;
    }
    seen.set(signature, { last: now, count: 1 });
    if (seen.size > 200) {
      // keep the map bounded on long sessions
      for (const [k, v] of seen) {
        if (now - v.last > DEDUPE_WINDOW_MS) seen.delete(k);
      }
    }

    const counters = readCounters();
    if (counters.sent >= MAX_PER_SESSION) {
      counters.suppressed += 1;
      writeCounters(counters);
      return;
    }
    // Reserve the slot before the async send so a burst cannot exceed
    // the cap while earlier reports are still queued.
    counters.sent += 1;
    writeCounters(counters);
    // Anonymous error classification for the activity analytics (category
    // key only — the message/stack never go on this path).
    try {
      trackErrorCategory(classifyError(kind, source, message));
    } catch {
      /* analytics must never break reporting */
    }
    // Light pacing: at most one report per ~1.2 s so a cascade of
    // different errors still arrives in order.
    const wait = Math.max(SEND_DELAY_MS, lastSentAt + 1200 - now);
    lastSentAt = now + wait;
    const text = composeText(kind, source, name, message, stack, opts?.extra);
    const buildId = runningBuildId();
    inFlight += 1;
    window.setTimeout(() => {
      void sendReport(text, buildId)
        .catch(() => undefined)
        .finally(() => {
          inFlight = Math.max(0, inFlight - 1);
        });
    }, wait);
  } catch {
    /* never throw out of the reporter */
  }
}

/** Install the global listeners (idempotent). Called once from main.tsx. */
export function initErrorReporting(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;

  window.addEventListener("error", (event: ErrorEvent) => {
    try {
      // Resource load errors (img/script/link) are plain Events. Only
      // script failures are interesting enough to report (module /
      // chunk load failures); images/fonts are noise.
      if (!(event instanceof ErrorEvent) || (!event.error && !event.message)) {
        const target = (event as Event).target as HTMLElement | null;
        if (target && target.tagName === "SCRIPT") {
          const src = (target as HTMLScriptElement).src || "";
          reportCaughtError("window.resource", new Error(`script load failed: ${src}`), {
            kind: "resource",
            extra: { tag: "SCRIPT" },
          });
        }
        return;
      }
      const err = event.error ?? new Error(event.message || "unknown error");
      const pos = event.filename
        ? `${event.filename}:${event.lineno ?? 0}:${event.colno ?? 0}`
        : "";
      reportCaughtError("window.onerror", err, {
        kind: "error",
        extra: pos ? { at: pos.replace(/^https?:\/\/[^/]+\//, "/") } : undefined,
      });
    } catch {
      /* ignore */
    }
  });

  window.addEventListener("unhandledrejection", (event: PromiseRejectionEvent) => {
    try {
      reportCaughtError("unhandledrejection", event.reason, { kind: "unhandledrejection" });
    } catch {
      /* ignore */
    }
  });
}

/** Diagnostics for the developer panel / tests: counters so far. */
export function errorReportCounters(): Counters & { queued: number } {
  const c = readCounters();
  return { ...c, queued: inFlight };
}
