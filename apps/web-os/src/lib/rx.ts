import { useEffect, useState } from "react";
import { gateFetch, relayEndpoint } from "./proxyGate";
import { rawGetItem, rawSetItem, rawRemoveItem } from "./users";
import { getCloudSession } from "./cloudSync";
import { recordAdGatePass } from "./supporterRewards";
import { grantBrowsePassFromAdGate } from "./browsePass";
import { trackAdGatePass, trackProActivate } from "./activityAnalytics";
import { relayHttpError } from "./relayError";

/**
 * rx — device-local entitlement, verified on-device.
 *
 * The relay issues a signed token (Ed25519; the private key never
 * leaves the relay) once the unlock conditions are met. This
 * module is the client half: it verifies tokens against the
 * embedded relay public key (WebCrypto Ed25519) — a forged or
 * hand-edited token cannot verify, so editing localStorage cannot
 * grant the entitlement — stores the verified token under a RAW
 * "webos.sys." key (device-level, outside the per-local-user
 * namespace lib/users.ts patches onto localStorage), and keeps a
 * synchronous cache the gated apps consult.
 *
 * Token format: `v1.<payloadB64url>.<sigB64url>`, payload JSON
 * { v: 1, rx: 1, k: "t" | "o", s: sub, iat, exp } (iat/exp are
 * epoch seconds, JWT-style). Verification requires rx === 1, a
 * live exp, and a valid signature. The signature is checked
 * against several candidate signing inputs ("v1.<payload>",
 * "<payload>", the raw payload bytes) — every candidate binds the
 * exact payload bytes, so accepting any of them is still a full
 * Ed25519 check; this only removes ambiguity about which framing
 * the relay chose when signing.
 *
 * IMPORTANT (build layout): this module must only ever be
 * imported from app-side code (apps / packs). Shell modules
 * (main.tsx, Desktop, lib/cloudSync, lib/users, lib/proxyGate…)
 * must not import it — verification is lazy, driven by the first
 * app-side use via ensureRx().
 */

/** Relay public key (SPKI, base64). Public — safe to embed. */
export const RX_PUBLIC_KEY_SPKI_B64 =
  "MCowBQYDK2VwAyEAf3GUelxvH1k1qTV5eb3vtkInhHJYFadAh6F+ug5lfK0=";

const TOKEN_KEY = "webos.sys.rx.v1";
/** The ad-gate pass lives in its own device-level slot, never in the
 *  Pro token slot (owner decision 2026-12-30 「広告だけでは Pro に
 *  しない」). */
const ADGATE_KEY = "webos.sys.rx.adgate.v1";
export const RX_CHANGED_EVENT = "webos-rx-changed";

/**
 * Ad-gate locker tiers (Work.ink link lockers; originally
 * launched on LootLabs 2026-12-13, switched 2026-12-14).
 * The ONE place the locker addresses live: the unlock panel and
 * the support page both render their tier picker from this table.
 * Visitors pick a tier; each tier is a separate locker whose
 * destination is the relay's GET /rx/adgate, which mints the
 * 24 h token and redirects back here with ?rxpass=. A tier with
 * an empty url hides itself; when no tier has a URL, every
 * ad-gate entry point hides. New tiers are added by appending a
 * row here and rebuilding.
 *
 * The first row is the default: the "Web OS Pro 24h" locker,
 * pinned to a safety-leaning tier on the Work.ink side. Higher
 * tiers (caution: true) show an extra safety note next to the
 * open button when selected — see the panel / support page.
 */
export interface AdGateTier {
  id: string;
  /** Display name (Japanese source string, translated via t()). */
  name: string;
  /** One factual line describing the tier's character. */
  description: string;
  /** Locker URL; empty hides the tier. */
  url: string;
  /** Rendered with an "おすすめ" style emphasis as the default. */
  recommended?: boolean;
  /** Show the spin / look-alike-site safety note when selected. */
  caution?: boolean;
}

export const AD_GATE_TIERS: AdGateTier[] = [
  {
    // Linkvertise link pinned to a safety-leaning entry; its
    // destination is plain /rx/adgate.
    id: "safe",
    name: "安全（おすすめ）",
    description: "通常の動画広告が中心の、安全寄りのティアです。",
    url: "https://example.com/ad-gate/safe",
    recommended: true,
  },
  {
    // Destination: /rx/adgate?tier=gaming (the relay ignores the
    // query and issues the same 24 h token either way).
    id: "gaming",
    name: "ゲーム系",
    description: "ゲーム系のオファーが中心のティアです。",
    url: "https://example.com/ad-gate/gaming",
  },
  {
    // Destination: /rx/adgate?tier=profit.
    id: "profit",
    name: "高収益",
    description: "タスクの種類が多く、単価が高めのティアです。",
    url: "https://example.com/ad-gate/profit",
    caution: true,
  },
  {
    // Destination: /rx/adgate?tier=max.
    id: "max",
    name: "最大収益",
    description: "単価が最も高めのティアです。",
    url: "https://example.com/ad-gate/max",
    caution: true,
  },
];

/** Tiers that can actually be shown (URL filled in). */
export function visibleAdGateTiers(): AdGateTier[] {
  return AD_GATE_TIERS.filter((tier) => tier.url);
}

/* ---------------- base64 helpers ---------------- */

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64urlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  return b64ToBytes(padded);
}

function b64urlToString(s: string): string {
  return new TextDecoder().decode(b64urlToBytes(s));
}

/* ---------------- token verification ---------------- */

export interface RxTokenInfo {
  valid: boolean;
  /** Payload "k": "t" (tasks) or "o" (owner). */
  kind?: string;
  sub?: string;
  /** Entitlement expiry, epoch seconds (as carried in the payload). */
  exp?: number;
}

interface RxPayload {
  v?: number;
  rx?: number;
  k?: string;
  s?: string;
  iat?: number;
  exp?: number;
}

let keyPromise: Promise<CryptoKey> | null = null;
function rxPublicKey(): Promise<CryptoKey> {
  if (!keyPromise) {
    keyPromise = crypto.subtle.importKey(
      "spki",
      b64ToBytes(RX_PUBLIC_KEY_SPKI_B64) as BufferSource,
      { name: "Ed25519" },
      false,
      ["verify"],
    );
  }
  return keyPromise;
}

/** Normalise an epoch value that may be seconds or milliseconds. */
function expToMs(exp: number): number {
  return exp < 1e12 ? exp * 1000 : exp;
}

/** Signature + expiry core shared by the Pro-token verifier and the
 *  ad-gate pass verifier. Returns the payload when the signature is
 *  valid, v === 1 and the expiry is still ahead; otherwise null. */
async function verifyRxSignature(token: string): Promise<RxPayload | null> {
  try {
    if (typeof token !== "string") return null;
    const parts = token.split(".");
    if (parts.length !== 3 || parts[0] !== "v1") return null;
    const [, payloadB64, sigB64] = parts;
    const payload = JSON.parse(b64urlToString(payloadB64)) as RxPayload;
    if (!payload || payload.v !== 1) return null;
    if (typeof payload.exp !== "number" || expToMs(payload.exp) <= Date.now()) {
      return null;
    }
    const sig = b64urlToBytes(sigB64);
    const key = await rxPublicKey();
    const enc = new TextEncoder();
    const candidates: Uint8Array[] = [
      enc.encode(`v1.${payloadB64}`),
      enc.encode(payloadB64),
      b64urlToBytes(payloadB64),
    ];
    let ok = false;
    for (const data of candidates) {
      try {
        if (
          await crypto.subtle.verify(
            { name: "Ed25519" },
            key,
            sig as BufferSource,
            data as BufferSource,
          )
        ) {
          ok = true;
          break;
        }
      } catch {
        /* try the next framing */
      }
    }
    if (!ok) return null;
    return payload;
  } catch {
    return null;
  }
}

/** An ad-gate pass payload: kind "a", sub "adgate" (relay since
 *  2026-12-30, no rx flag), or the legacy kind "t" / sub "adgate"
 *  shape an older relay minted (rx 1, 24 h). Never a Pro token. */
function payloadIsAdGatePass(p: RxPayload): boolean {
  if (p.s !== "adgate") return false;
  return p.k === "a" || (p.k === "t" && p.rx === 1);
}

/** A Pro payload: rx 1 with kind "t" (completed Scratch task, sub =
 *  the Scratch name) or kind "o" (owner). An ad-gate pass is never
 *  one (owner decision 2026-12-30: 「広告だけでは Pro にしない」). */
function payloadIsPro(p: RxPayload): boolean {
  if (p.rx !== 1) return false;
  if (p.k !== "t" && p.k !== "o") return false;
  if (payloadIsAdGatePass(p)) return false;
  return true;
}

/**
 * Verify a PRO token (Scratch task / owner). An ad-gate pass token —
 * new kind "a" or legacy sub "adgate" — is refused here: passing
 * the ad gate alone is never Pro.
 */
export async function verifyRxToken(token: string): Promise<RxTokenInfo> {
  const payload = await verifyRxSignature(token);
  if (!payload || !payloadIsPro(payload)) return { valid: false };
  return {
    valid: true,
    kind: typeof payload.k === "string" ? payload.k : undefined,
    sub: typeof payload.s === "string" ? payload.s : undefined,
    exp: payload.exp,
  };
}

/**
 * Verify an AD-GATE PASS token (the relay's /rx/adgate 24-hour
 * token, landing here via ?rxpass=). Valid only as the ad-gate
 * proof for /rx/check and /rx/claim (x-rx-token); it never grants
 * Pro by itself.
 */
export async function verifyAdGatePassToken(token: string): Promise<RxTokenInfo> {
  const payload = await verifyRxSignature(token);
  if (!payload || !payloadIsAdGatePass(payload)) return { valid: false };
  return {
    valid: true,
    kind: typeof payload.k === "string" ? payload.k : undefined,
    sub: typeof payload.s === "string" ? payload.s : undefined,
    exp: payload.exp,
  };
}

/* ---------------- storage + cache ---------------- */

export function getRxToken(): string | null {
  const v = rawGetItem(TOKEN_KEY);
  return typeof v === "string" && v.length > 0 ? v : null;
}

interface RxCache {
  pro: boolean;
  ready: boolean;
  kind?: string;
  sub?: string;
  exp?: number;
}

let cache: RxCache = { pro: false, ready: false };

function setCache(next: RxCache): void {
  cache = next;
  try {
    window.dispatchEvent(new CustomEvent(RX_CHANGED_EVENT));
  } catch {
    /* non-browser context */
  }
}

/* Ad-gate pass cache (separate from the Pro cache above). */
let adGateCache: { token: string | null; exp?: number; ready: boolean } = {
  token: null,
  ready: false,
};

function setAdGateCache(next: { token: string | null; exp?: number; ready: boolean }): void {
  adGateCache = next;
  try {
    window.dispatchEvent(new CustomEvent(RX_CHANGED_EVENT));
  } catch {
    /* non-browser context */
  }
}

/**
 * Verify and store a token. Only a token whose signature, rx flag
 * and expiry all check out is saved; anything else is refused
 * (returns false) and the previous state is kept.
 */
export async function setRxToken(token: string): Promise<boolean> {
  const info = await verifyRxToken(token);
  if (!info.valid) return false;
  rawSetItem(TOKEN_KEY, token);
  setCache({ pro: true, ready: true, kind: info.kind, sub: info.sub, exp: info.exp });
  return true;
}

/** Drop the stored token on this device. */
export function clearRxToken(): void {
  rawRemoveItem(TOKEN_KEY);
  setCache({ pro: false, ready: true });
}

/* ---------------- local pass (point exchange, 2026-12-14) ---------------- */

/**
 * A device-local Pro pass, bought with supporter points in the
 * Support app's exchange (owner instruction: points must be
 * spendable). Unlike the relay tokens above it carries NO
 * signature — it is a plain expiry timestamp under a raw sys
 * key, granted and honoured entirely on this device. That is a
 * deliberate scope: the points themselves are device-local and
 * farmable by design, so the pass they buy is a local
 * convenience (it lifts the client-side gates: the daily watch
 * caps, the Pro banner, gated-app checks via isRxNow/useRx).
 * Relay-side checks that verify the signed token (e.g. the
 * /browse proxy's Pro requirement for youtube.com / tiktok.com)
 * are UNAFFECTED — the ad-gate / task / owner token flow is
 * exactly as before, and a local pass never shortens or
 * replaces a held token.
 */
const LOCAL_PASS_KEY = "webos.sys.rx.localpass.v1";

/** Local-pass expiry (epoch ms), 0 when none is stored. */
export function getLocalPassExp(): number {
  try {
    const raw = rawGetItem(LOCAL_PASS_KEY);
    if (!raw) return 0;
    const p = JSON.parse(raw) as { exp?: unknown };
    return typeof p.exp === "number" && p.exp > 0 ? p.exp : 0;
  } catch {
    return 0;
  }
}

export function localPassActive(): boolean {
  return getLocalPassExp() > Date.now();
}

/**
 * Grant (or extend) a local pass: the new expiry is
 * max(now, current expiry) + hours, so redeeming twice stacks.
 * Fires RX_CHANGED_EVENT so useRx() consumers update at once.
 * Returns the new expiry (epoch ms).
 */
export function grantLocalPass(hours = 24): number {
  const exp = Math.max(Date.now(), getLocalPassExp()) + hours * 3600_000;
  try {
    rawSetItem(LOCAL_PASS_KEY, JSON.stringify({ exp }));
  } catch {
    /* storage unavailable — the grant simply does not persist */
  }
  try {
    window.dispatchEvent(new CustomEvent(RX_CHANGED_EVENT));
  } catch {
    /* non-browser context */
  }
  // Analytics (2026-12-30): a local Pro pass was activated by point exchange.
  trackProActivate("localpass");
  return exp;
}

/* ---------------- ad-gate pass (?rxpass=) ---------------- */

let rxPassConsumed = false;
/**
 * Consume an ad-gate pass landing in the URL (the relay's
 * /rx/adgate redirect target). Runs once per page load, ahead of
 * the stored-token check in ensureRx():
 *   - the parameter is stripped from the URL first (history is
 *     rewritten without it, so the token never lingers in the
 *     address bar or a shared link);
 *   - the token is verified as an AD-GATE PASS (own verifier, not
 *     the Pro token verifier); an invalid one is ignored;
 *   - a valid one is stored in the ad-gate slot — UNLESS the device
 *     already holds an ad-gate pass that stays valid longer, which
 *     is never shortened;
 *   - each accepted pass records a supporter reward draw
 *     (lib/supporterRewards), which also arms the one-shot
 *     thank-you surprise in the shell.
 * It never changes the Pro token or the Pro state (owner decision
 * 2026-12-30 「広告だけでは Pro にしない」). Returns true when a
 * pass was accepted and stored.
 */
async function consumeRxPassParam(): Promise<boolean> {
  if (rxPassConsumed) return false;
  rxPassConsumed = true;
  let pass: string | null = null;
  try {
    const url = new URL(window.location.href);
    pass = url.searchParams.get("rxpass");
    if (!pass) return false;
    url.searchParams.delete("rxpass");
    window.history.replaceState(window.history.state, "", url.toString());
  } catch {
    return false;
  }
  const info = await verifyAdGatePassToken(pass);
  if (!info.valid) {
    trackAdGatePass("invalid");
    return false;
  }
  const existing = getAdGatePassToken();
  if (existing && existing !== pass) {
    const cur = await verifyAdGatePassToken(existing);
    if (
      cur.valid &&
      typeof cur.exp === "number" &&
      typeof info.exp === "number" &&
      expToMs(cur.exp) >= expToMs(info.exp)
    ) {
      // A longer-lived ad-gate pass is already held: the new pass is
      // honoured (reward below) but the stored pass is kept.
      recordAdGatePass();
      // The visitor did pass the ad gate: arm the external-site
      // browsing pass too (own storage slot; never touches Pro).
      grantBrowsePassFromAdGate();
      trackAdGatePass("dup");
      return false;
    }
  }
  if (rawGetItem(ADGATE_KEY) !== pass) {
    rawSetItem(ADGATE_KEY, pass);
  }
  setAdGateCache({ token: pass, exp: info.exp, ready: true });
  recordAdGatePass();
  // The visitor did pass the ad gate: arm the external-site browsing
  // pass too (own storage slot; never touches Pro).
  grantBrowsePassFromAdGate();
  // Ad-gate funnel (2026-12-30 analytics gaps): pass accepted.
  trackAdGatePass("pass");
  return true;
}

/** Load + verify the stored ad-gate pass once (settles the cache). */
async function settleAdGateCache(): Promise<void> {
  if (adGateCache.ready) return;
  const stored = rawGetItem(ADGATE_KEY);
  if (typeof stored !== "string" || stored.length === 0) {
    setAdGateCache({ token: null, ready: true });
    return;
  }
  const info = await verifyAdGatePassToken(stored);
  if (info.valid) {
    setAdGateCache({ token: stored, exp: info.exp, ready: true });
  } else {
    rawRemoveItem(ADGATE_KEY);
    setAdGateCache({ token: null, ready: true });
  }
}

let ensurePromise: Promise<boolean> | null = null;
/**
 * Lazy verification, driven by the first app-side use: consume an
 * ad-gate pass from the URL, settle the ad-gate cache, then verify
 * the stored Pro token once and settle the Pro cache. Resolves to the
 * current Pro state. Idempotent — later calls return the settled
 * cache (re-checking expiry).
 */
export function ensureRx(): Promise<boolean> {
  if (cache.ready) return Promise.resolve(isRxNow());
  if (ensurePromise) return ensurePromise;
  ensurePromise = (async () => {
    // An ad-gate pass in the URL is consumed first: it is stored as
    // an ad-gate pass only (never as Pro).
    await consumeRxPassParam();
    await settleAdGateCache();
    if (cache.ready) return isRxNow();
    const token = getRxToken();
    if (!token) {
      setCache({ pro: false, ready: true });
      return false;
    }
    const info = await verifyRxToken(token);
    if (info.valid) {
      setCache({ pro: true, ready: true, kind: info.kind, sub: info.sub, exp: info.exp });
      return isRxNow();
    }
    // Expired or invalid stored token (including a legacy 24-hour
    // ad-gate pass that an older build stored as Pro): drop it so
    // nothing keeps presenting a stale entitlement.
    rawRemoveItem(TOKEN_KEY);
    setCache({ pro: false, ready: true });
    return false;
  })();
  return ensurePromise;
}

/** Synchronous view of the verified cache. Before ensureRx()
 *  settles this is false — callers that must distinguish "not yet
 *  checked" should use useRx()'s ready flag. */
export function isRxNow(): boolean {
  // A live local pass (point exchange) counts on this device.
  if (localPassActive()) return true;
  // A cached entitlement whose expiry has passed since it was
  // verified is honoured no longer, even without re-verification.
  if (cache.pro && typeof cache.exp === "number" && expToMs(cache.exp) <= Date.now()) {
    return false;
  }
  return cache.pro;
}

/** Snapshot of the full cache (kind / sub / exp for display). */
export function getRxState(): RxCache {
  return { ...cache, pro: isRxNow() };
}

/**
 * The stored AD-GATE PASS token while it is live — the 24-hour token
 * the relay's /rx/adgate hands back after the ad locker. Null
 * otherwise (no pass, or an expired one). It is never the Pro token.
 *
 * Owner decision 2026-12-30 「広告だけでは Pro にしない」: Pro through
 * the Scratch task requires BOTH the ad-gate pass and the Scratch
 * task. The pass is what proves the ad gate to the relay: check /
 * claim send it in the x-rx-token header and the relay refuses a
 * claim without it.
 */
export function getAdGatePassToken(): string | null {
  if (!adGateCache.token) return null;
  if (typeof adGateCache.exp === "number" && expToMs(adGateCache.exp) <= Date.now()) return null;
  return adGateCache.token;
}

/** Expiry (epoch, as carried in the payload) of the live ad-gate
 *  pass, for display. Undefined when no live pass is held. */
export function getAdGatePassExp(): number | undefined {
  return getAdGatePassToken() ? adGateCache.exp : undefined;
}

/** True when this device holds a live ad-gate pass token. */
export function hasAdGatePass(): boolean {
  return getAdGatePassToken() !== null;
}

/** Drop the stored ad-gate pass (called once a successful claim has
 *  consumed it). Never touches the Pro token. */
export function clearAdGatePass(): void {
  rawRemoveItem(ADGATE_KEY);
  setAdGateCache({ token: null, ready: true });
}

/** Compatibility aliases: some gated apps were written against
 *  these names. They are the same functions, not a second state. */
export const isProNow = isRxNow;
export const usePro = useRx;

export function useRx(): { pro: boolean; ready: boolean } {
  const [state, setState] = useState<{ pro: boolean; ready: boolean }>(() => ({
    pro: isRxNow(),
    ready: cache.ready,
  }));
  useEffect(() => {
    const fn = () => setState({ pro: isRxNow(), ready: cache.ready });
    window.addEventListener(RX_CHANGED_EVENT, fn);
    // First app-side use drives the lazy verification.
    if (!cache.ready) void ensureRx().then(fn);
    return () => window.removeEventListener(RX_CHANGED_EVENT, fn);
  }, []);
  return state;
}

/* ---------------- daily watch counters (free tier) ---------------- */

export const RX_CAPS = { youtube: 10, tiktok: 30 } as const;
export type WatchApp = "youtube" | "tiktok";

function localDateString(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function watchKey(app: WatchApp): string {
  return `webos.watch.${app}.v1`;
}

export function watchCountToday(app: WatchApp): number {
  try {
    const raw = localStorage.getItem(watchKey(app));
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { date?: string; count?: number };
    if (parsed.date !== localDateString()) return 0;
    return typeof parsed.count === "number" && parsed.count > 0
      ? Math.floor(parsed.count)
      : 0;
  } catch {
    return 0;
  }
}

/** Free tier: today's count below the cap. Entitled: always true. */
export function canWatch(app: WatchApp): boolean {
  if (isRxNow()) return true;
  return watchCountToday(app) < RX_CAPS[app];
}

export function recordWatch(app: WatchApp): void {
  try {
    const today = localDateString();
    const next = watchCountToday(app) + 1;
    localStorage.setItem(watchKey(app), JSON.stringify({ date: today, count: next }));
  } catch {
    /* storage unavailable: the counter simply does not advance */
  }
}

/* ---------------- relay /rx/* calls ---------------- */

export interface RxConfig {
  taskUrl: string;
  scratchId: number;
  scratchAuthor: string;
  caps: { youtube: number; tiktok: number };
}

/** Spec defaults, used whenever the relay config cannot be read
 *  (offline, relay down) so the unlock panel still shows the real
 *  tasks. */
export const RX_CONFIG_FALLBACK: RxConfig = {
  taskUrl: "https://x.com/your-x-account/status/0000000000000000000",
  scratchId: 0,
  scratchAuthor: "YourOwnerName",
  caps: { youtube: RX_CAPS.youtube, tiktok: RX_CAPS.tiktok },
};

async function apiGet(path: string): Promise<Record<string, unknown>> {
  const res = await gateFetch(relayEndpoint(path), { method: "GET" });
  let json: Record<string, unknown> = {};
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    /* non-JSON body */
  }
  if (!res.ok) {
    throw relayHttpError(res.status, json);
  }
  return json;
}

async function apiPost(
  path: string,
  body: Record<string, unknown>,
  sessionToken?: string,
  extraHeaders?: Record<string, string>,
): Promise<Record<string, unknown>> {
  const res = await gateFetch(relayEndpoint(path), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(sessionToken ? { "x-account-token": sessionToken } : {}),
      ...(extraHeaders ?? {}),
    },
    body: JSON.stringify(body),
  });
  let json: Record<string, unknown> = {};
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    /* non-JSON body */
  }
  if (!res.ok) {
    throw relayHttpError(res.status, json);
  }
  return json;
}

function numOr(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : fallback;
}

/** GET /rx/config — the current task target and Scratch task
 *  parameters (relay-side editable). Falls back to the spec values
 *  on any failure. */
export async function fetchRxConfig(): Promise<RxConfig> {
  try {
    const res = await apiGet("/rx/config");
    const capsRaw = (res.caps ?? {}) as Record<string, unknown>;
    const idRaw = res.scratchId ?? res.scratchProjectId;
    const urlRaw = res.taskUrl ?? res.xTaskUrl;
    return {
      taskUrl:
        typeof urlRaw === "string" && urlRaw ? urlRaw : RX_CONFIG_FALLBACK.taskUrl,
      scratchId:
        typeof idRaw === "number"
          ? idRaw
          : typeof idRaw === "string" && /^\d+$/.test(idRaw)
            ? Number(idRaw)
            : RX_CONFIG_FALLBACK.scratchId,
      scratchAuthor:
        typeof res.scratchAuthor === "string" && res.scratchAuthor
          ? res.scratchAuthor
          : RX_CONFIG_FALLBACK.scratchAuthor,
      caps: {
        youtube: numOr(capsRaw.youtube, RX_CAPS.youtube),
        tiktok: numOr(capsRaw.tiktok, RX_CAPS.tiktok),
      },
    };
  } catch {
    return RX_CONFIG_FALLBACK;
  }
}

/* ---------------- one-time unlock codes (2026-12-13) ---------------- */

/**
 * POST /rx/code — ask the relay to issue a one-time unlock code
 * ("WOS-XXXX", 30-minute TTL, single use). The user posts the
 * code inside their X reply to the task post, or inside a
 * comment on the Scratch project; check/claim then match BOTH
 * the entered username as the post's author AND the code in its
 * text, so a code can only ever redeem for the account that
 * posted it.
 */
export async function issueRxCode(): Promise<{ code: string; exp: number }> {
  const res = await apiPost("/rx/code", {});
  const code = typeof res.code === "string" ? res.code : "";
  if (!code) throw new Error("no_code");
  const exp = typeof res.exp === "number" ? res.exp : 0;
  return { code, exp };
}

/** Relay-side state of a presented code, when it reports one:
 *  "ok" while the code is live, otherwise why it is dead. */
export type RxCodeState = "ok" | "missing" | "expired" | "used" | string;

function codeStateOf(res: Record<string, unknown>): RxCodeState | undefined {
  return typeof res.codeState === "string" ? res.codeState : undefined;
}

/** How many studios the Scratch task asks for when the relay does
 *  not report its own target (matches the production relay's
 *  PRO_SCRATCH_STUDIO_TARGET = 6, owner instruction 2026-12-29). */
export const SCRATCH_STUDIO_TARGET = 6;

export interface ScratchCheck {
  /** The project is in the user's Scratch favorites. */
  favorite: boolean;
  /** The love condition holds (see loveCheck for how it was judged). */
  love: boolean;
  /** How love was judged by the relay (e.g. the project's love
   *  count) — passed through verbatim for display; may be a
   *  boolean when the relay reports it that way. */
  loveCheck: unknown;
  /** How many studios containing the project the relay counted. */
  studios: number;
  /** How many studios the relay requires (gate condition), when it
   *  reports one; SCRATCH_STUDIO_TARGET when absent. */
  studioTarget?: number;
  /** Code flow: the user has a top-level comment on the project. */
  commented: boolean;
  /** Code flow: one of the user's comments carries the code. */
  codeFound: boolean;
  /** State of the presented code, when one was sent. */
  codeState?: RxCodeState;
  /** The relay saw a live ad-gate pass token with this check (sent
   *  as x-rx-token). Required together with the Scratch task. */
  adGate: boolean;
  /** True when the Scratch-side gate condition holds (2026-12-30:
   *  coded comment + favorite (star) + love (heart) + studio
   *  target). `adGate` is reported separately; a claim needs both. */
  ok: boolean;
}

/** POST /rx/check — ask the relay to verify a Scratch user's
 *  task state for the task project. With a one-time `code`, the
 *  relay looks for the user's comment carrying the code AND the
 *  favorite / love / studio state; without one it answers the
 *  legacy favorite / love / studio state. A live ad-gate pass
 *  token (getAdGatePassToken) rides along as x-rx-token so the
 *  relay can report `adGate` (owner rule 2026-12-30: Pro needs the
 *  ad gate AND the Scratch task).
 *  The relay answers with the per-task results nested
 *  ({ x, scratch, ok }) and the Scratch fields also spread at
 *  the top level; read the nested object when present. */
export async function checkScratch(
  scratchName: string,
  code?: string,
): Promise<ScratchCheck> {
  const name = scratchName.trim();
  const body: Record<string, unknown> = { scratchName: name, username: name };
  const trimmedCode = code?.trim();
  if (trimmedCode) body.code = trimmedCode;
  const adPass = getAdGatePassToken();
  const res = await apiPost(
    "/rx/check",
    body,
    undefined,
    adPass ? { "x-rx-token": adPass } : undefined,
  );
  const s =
    res.scratch && typeof res.scratch === "object"
      ? (res.scratch as Record<string, unknown>)
      : res;
  const studiosRaw = s.studios;
  const targetRaw = s.studioTarget;
  return {
    favorite: s.favorite === true,
    love: s.love === true,
    loveCheck: s.loveCheck,
    studios:
      typeof studiosRaw === "number"
        ? studiosRaw
        : Array.isArray(studiosRaw)
          ? studiosRaw.length
          : 0,
    studioTarget:
      typeof targetRaw === "number" && targetRaw > 0
        ? targetRaw
        : SCRATCH_STUDIO_TARGET,
    commented: s.commented === true,
    codeFound: s.codeFound === true,
    codeState: codeStateOf(res),
    adGate: res.adGate === true,
    ok: s.ok === true,
  };
}

/** The 2026-12-30 gate condition for the Scratch task: the coded
 *  comment, the favorite (star), the love (heart) and the studio
 *  target ALL hold. The relay enforces the same condition; this is
 *  the client-side check so the claim button never enables on a
 *  partial result. */
export function scratchTaskComplete(check: ScratchCheck | null): boolean {
  if (!check || !check.ok || !check.codeFound) return false;
  const target =
    typeof check.studioTarget === "number" && check.studioTarget > 0
      ? check.studioTarget
      : SCRATCH_STUDIO_TARGET;
  return check.favorite && check.love && check.studios >= target;
}

export interface XCheck {
  /** The relay found this username among the task post's reply
   *  authors (server-verified against the X data providers). */
  replied: boolean;
  /** Code flow: one of the user's replies carries the code. */
  codeFound: boolean;
  /** State of the presented code, when one was sent. */
  codeState?: RxCodeState;
  /** How the like was judged — the relay reports "unavailable":
   *  no data path it has can see who liked a post, so the like is
   *  a requested action but never a gate condition. */
  likeCheck: unknown;
  /** True when the X task counts as complete (code flow: a reply
   *  by the user carrying the code; legacy: the reply itself). */
  ok: boolean;
}

/** POST /rx/check — ask the relay to verify an X user's reply to
 *  the task post (with a one-time code: the reply must carry it). */
export async function checkX(xName: string, code?: string): Promise<XCheck> {
  const name = xName.trim().replace(/^@/, "");
  const body: Record<string, unknown> = { xName: name };
  const trimmedCode = code?.trim();
  if (trimmedCode) body.code = trimmedCode;
  const res = await apiPost("/rx/check", body);
  const x =
    res.x && typeof res.x === "object" ? (res.x as Record<string, unknown>) : {};
  return {
    replied: x.replied === true,
    codeFound: x.codeFound === true,
    codeState: codeStateOf(res),
    likeCheck: x.likeCheck,
    ok: x.ok === true,
  };
}

/**
 * POST /rx/claim — exchange the completed Scratch task plus the
 * one-time code for a signed token. Owner instruction 2026-12-30:
 * the claim ALSO needs the ad gate — the live ad-gate pass token
 * (getAdGatePassToken) is sent as x-rx-token and the relay refuses
 * a claim without it (error "adgate_required"). The relay
 * re-verifies the Scratch state itself, including the code inside
 * the user's own comment; a successful claim consumes the code.
 * On success the token is verified and stored.
 */
export async function claimRxTasks(names: {
  scratchName?: string;
  code: string;
}): Promise<{ token: string; exp: number }> {
  const body: Record<string, unknown> = {};
  const scratchName = names.scratchName?.trim();
  if (scratchName) {
    body.scratchName = scratchName;
    body.username = scratchName;
  }
  if (!body.scratchName) throw new Error("no_task_name");
  const code = names.code?.trim();
  if (!code) throw new Error("code_required");
  body.code = code;
  const adPass = getAdGatePassToken();
  const res = await apiPost(
    "/rx/claim",
    body,
    undefined,
    adPass ? { "x-rx-token": adPass } : undefined,
  );
  const token = typeof res.token === "string" ? res.token : "";
  if (!token) throw new Error("no_token");
  const saved = await setRxToken(token);
  if (!saved) throw new Error("token_verify_failed");
  // The ad-gate pass has served its purpose with this claim.
  clearAdGatePass();
  // Pro funnel (2026-12-30 analytics gaps): Pro activated via claim.
  trackProActivate("claim");
  const exp = typeof res.exp === "number" ? res.exp : (getRxState().exp ?? 0);
  return { token, exp };
}

/**
 * POST /rx/owner — the YourOwnerName cloud-account owner claims the
 * entitlement directly (no tasks). Sends the cloud session token
 * as the x-account-token header; on success the issued token is
 * verified and stored. Returns false on any failure (not logged
 * in, not the owner account, relay refusal, bad token).
 */
export async function claimRxOwner(): Promise<boolean> {
  try {
    const session = getCloudSession();
    if (!session) return false;
    const res = await apiPost("/rx/owner", {}, session.token);
    const token = typeof res.token === "string" ? res.token : "";
    if (!token) return false;
    const ok = await setRxToken(token);
    if (ok) trackProActivate("owner");
    return ok;
  } catch {
    return false;
  }
}

/* ---------------- feedback inbox (owner, developer page) ---------------- */

export interface FeedbackInboxItem {
  id: string;
  ts?: number;
  appId?: string;
  text?: string;
  /** bug / wish / slow / other (sent by the Feedback app since 2026-12-29) */
  category?: string;
  /** high / normal / low */
  priority?: string;
  buildId?: string;
  image?: string;
}

export interface FeedbackInboxRating {
  id: string;
  ts?: number;
  at?: number;
  appId?: string;
  score?: number;
  comment?: string;
  appVersion?: string;
}

export interface FeedbackInbox {
  items: FeedbackInboxItem[];
  ratings: FeedbackInboxRating[];
}

/** True when the verified entitlement on this device is the
 *  owner token (kind "o"). Call after ensureRx() has settled. */
export function isRxOwner(): boolean {
  return isRxNow() && getRxState().kind === "o";
}

/**
 * POST /feedback/inbox — read the user feedback / ratings inbox.
 * The relay authorises this with the rx owner token itself
 * (signature-verified server-side, kind "o" only), so the
 * operator read key never ships in the client. Throws on any
 * failure; a 403 surfaces as Error("not_owner").
 */
export async function fetchFeedbackInbox(): Promise<FeedbackInbox> {
  const token = getRxToken();
  if (!token) throw new Error("no_token");
  const res = await gateFetch(relayEndpoint("/feedback/inbox"), {
    method: "POST",
    headers: { "content-type": "application/json", "x-rx-token": token },
    body: "{}",
  });
  let json: Record<string, unknown> = {};
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    /* non-JSON body */
  }
  if (!res.ok) {
    throw relayHttpError(res.status, json);
  }
  return {
    items: Array.isArray(json.items) ? (json.items as FeedbackInboxItem[]) : [],
    ratings: Array.isArray(json.ratings) ? (json.ratings as FeedbackInboxRating[]) : [],
  };
}

/**
 * POST /feedback/reply — owner reply to one feedback/rating record
 * (2026-12-31). Same authorisation as fetchFeedbackInbox: the relay
 * verifies the rx owner token (kind "o") server-side. The reply is
 * stored against the record's dh and shown on the sender device as
 * an OS notification on its next access. Returns false on any
 * failure (including records sent before dh existed, which the
 * relay stores as undeliverable).
 */
export async function replyToFeedback(id: string, text: string): Promise<boolean> {
  const token = getRxToken();
  if (!token) return false;
  try {
    const res = await gateFetch(relayEndpoint("/feedback/reply"), {
      method: "POST",
      headers: { "content-type": "application/json", "x-rx-token": token },
      body: JSON.stringify({ id, text }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/* ---------------- visit stats (owner, developer page) ---------------- */

export interface VisitStatsSession {
  ts?: string | number;
  ip?: string;
  country?: string;
  region?: string;
  city?: string;
  org?: string;
  fl?: string;
  ua?: string;
  browser?: string;
  os?: string;
  ref?: string;
  c?: number;
}

export interface VisitStatsIp {
  ip: string;
  n: number;
  u: number;
}

export interface VisitStatsNewRepeat {
  new: number;
  repeat: number;
}

export interface VisitStats {
  uniqueVisitors: number;
  repeatVisitors: number;
  totalSessions: number;
  distribution: Record<string, number>;
  daily: Record<string, number>;
  flavors: Record<string, number>;
  hourly: Record<string, number>;
  recent: VisitStatsSession[];
  ips: VisitStatsIp[];
  countries: Record<string, number>;
  regions: Record<string, number>;
  refs: Record<string, number>;
  browsers: Record<string, number>;
  oses: Record<string, number>;
  langs: Record<string, number>;
  screens: Record<string, number>;
  orgs: Record<string, number>;
  newRepeat: Record<string, VisitStatsNewRepeat>;
}

/* ---------------- owner stats memo (2026-12-30 speed-up) ----------------
 * Opening Settings → 開発者 (re)mounts both owner panels, which used to
 * wait on the relay from scratch every time. A short in-memory memo
 * (per tab, never persisted to storage — the visit aggregate carries
 * IP addresses, so it stays in RAM only) lets a re-opened panel paint
 * at once with the last answer while the refresh runs in the
 * background. A stale memo is still shown as "last known" and the
 * panel's 更新 / load() always re-fetches. */
const STATS_MEMO_FRESH_MS = 45_000;
const STATS_MEMO_MAX_MS = 15 * 60_000;
const statsMemo: Record<string, { at: number; data: unknown }> = {};

function memoStats<T>(key: string, data: T): void {
  statsMemo[key] = { at: Date.now(), data };
}
/** Last visit-stats answer in this tab (null when none / too old). */
export function getMemoVisitStats(): VisitStats | null {
  const e = statsMemo.visit;
  if (!e || Date.now() - e.at > STATS_MEMO_MAX_MS) return null;
  return e.data as VisitStats;
}
/** Last activity-stats answer in this tab (null when none / too old). */
export function getMemoActivityStats(): ActivityStats | null {
  const e = statsMemo.activity;
  if (!e || Date.now() - e.at > STATS_MEMO_MAX_MS) return null;
  return e.data as ActivityStats;
}
/** True while the memo for this key is fresh (no background refresh needed). */
export function isStatsMemoFresh(key: "visit" | "activity"): boolean {
  const e = statsMemo[key];
  return !!e && Date.now() - e.at <= STATS_MEMO_FRESH_MS;
}

/**
 * POST /visit/stats — read the visit analytics summary.
 * Same owner-only path as the feedback inbox: the relay checks the
 * rx owner token (kind "o") itself, so the client never holds a
 * separate operator key and IP addresses only ever reach an owner
 * device. Throws on any failure (a 403 surfaces as "not_owner").
 * An optional AbortSignal lets the panel put a ceiling on the wait.
 */
export async function fetchVisitStats(signal?: AbortSignal): Promise<VisitStats> {
  const token = getRxToken();
  if (!token) throw new Error("no_token");
  const res = await gateFetch(relayEndpoint("/visit/stats"), {
    method: "POST",
    headers: { "content-type": "application/json", "x-rx-token": token },
    body: "{}",
    signal,
  });
  let json: Record<string, unknown> = {};
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    /* non-JSON body */
  }
  if (!res.ok) {
    throw relayHttpError(res.status, json);
  }
  const num = (v: unknown): number =>
    typeof v === "number" && Number.isFinite(v) ? v : 0;
  const rec = (v: unknown): Record<string, number> => {
    const out: Record<string, number> = {};
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        out[k] = num(val);
      }
    }
    return out;
  };
  const newRepeat = (v: unknown): Record<string, VisitStatsNewRepeat> => {
    const out: Record<string, VisitStatsNewRepeat> = {};
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        const row = val && typeof val === "object" ? (val as Record<string, unknown>) : {};
        out[k] = { new: num(row.new), repeat: num(row.repeat) };
      }
    }
    return out;
  };
  const stats: VisitStats = {
    uniqueVisitors: num(json.uniqueVisitors),
    repeatVisitors: num(json.repeatVisitors),
    totalSessions: num(json.totalSessions),
    distribution: rec(json.distribution),
    daily: rec(json.daily),
    flavors: rec(json.flavors),
    hourly: rec(json.hourly),
    recent: Array.isArray(json.recent) ? (json.recent as VisitStatsSession[]) : [],
    ips: Array.isArray(json.ips) ? (json.ips as VisitStatsIp[]) : [],
    countries: rec(json.countries),
    regions: rec(json.regions),
    refs: rec(json.refs),
    browsers: rec(json.browsers),
    oses: rec(json.oses),
    langs: rec(json.langs),
    screens: rec(json.screens),
    orgs: rec(json.orgs),
    newRepeat: newRepeat(json.newRepeat),
  };
  memoStats("visit", stats);
  return stats;
}

/* ---------------- activity analytics (owner, developer page) ---------------- */

export interface ActivityStatsDay {
  activeMs: number;
  actions: number;
  sessions: number;
}

export interface ActivityStats {
  sessions: number;
  batches: number;
  totalActiveMs: number;
  totalWallMs: number;
  avgActiveMs: number;
  medianActiveMs: number;
  distribution: { under1m: number; "1to3m": number; "3to10m": number; "10to30m": number; over30m: number };
  actions: Record<string, number>;
  byApp: Record<string, Record<string, number>>;
  byHost: Record<string, number>;
  daily: Record<string, ActivityStatsDay>;
  /* 2026-12-29 「解析全部入り」拡張 */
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
  /* 2026-12-30: theme usage — distinct sessions per shell theme id */
  themes: Record<string, number>;
  /* 2026-12-30 analytics gaps batch */
  langs: Record<string, number>;
  devices: Record<string, number>;
  screens: Record<string, number>;
  browsers: Record<string, number>;
  oses: Record<string, number>;
  refs: Record<string, number>;
  proStates: Record<string, number>;
  browsePassSessions: number;
  boot: {
    sessions: number;
    ok: number;
    fail: number;
    avgMs: number;
    deferred: Record<string, number>;
  };
  proxy: {
    endpoints: Record<string, number>;
    engines: Record<string, number>;
    modes: Record<string, number>;
    initOk: number;
    initFail: number;
    avgInitMs: number;
    hostOk: number;
    hostFail: number;
    avgHostMs: number;
    legs: Record<string, number>;
    fails: number;
    reselect: number;
  };
  gate: {
    ok: number;
    fail: number;
    retry: number;
    avgMs: number;
    sessions: number;
    okSessions: number;
    failSessions: number;
    failStages: Record<string, number>;
  };
  errors: Record<string, number>;
  appOpenSessions: Record<string, number>;
  funnels: {
    adGate: { intro: number; open: number; pass: number; invalid: number; claim: number };
    share: { click: number; done: number };
    boot: { ok: number };
    search: { spotlight: number; web: number };
  };
}

/**
 * POST /activity/stats — owner-only aggregation of the anonymous
 * dwell-time / action analytics (lib/activityAnalytics). Same gate as
 * /visit/stats and /feedback/inbox (gate token + rx owner token "o").
 * A relay that does not carry the /activity routes yet answers 404 and
 * this throws — the owner panel then falls back to the local summary.
 */
export async function fetchActivityStats(signal?: AbortSignal): Promise<ActivityStats> {
  const token = getRxToken();
  if (!token) throw new Error("no_token");
  const res = await gateFetch(relayEndpoint("/activity/stats"), {
    method: "POST",
    headers: { "content-type": "application/json", "x-rx-token": token },
    body: "{}",
    signal,
  });
  let json: Record<string, unknown> = {};
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    /* non-JSON body */
  }
  if (!res.ok) {
    throw relayHttpError(res.status, json);
  }
  const num = (v: unknown): number =>
    typeof v === "number" && Number.isFinite(v) ? v : 0;
  const rec = (v: unknown): Record<string, number> => {
    const out: Record<string, number> = {};
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = num(val);
    }
    return out;
  };
  const byApp: Record<string, Record<string, number>> = {};
  if (json.byApp && typeof json.byApp === "object" && !Array.isArray(json.byApp)) {
    for (const [t, v] of Object.entries(json.byApp as Record<string, unknown>)) {
      byApp[t] = rec(v);
    }
  }
  const daily: Record<string, ActivityStatsDay> = {};
  if (json.daily && typeof json.daily === "object" && !Array.isArray(json.daily)) {
    for (const [k, v] of Object.entries(json.daily as Record<string, unknown>)) {
      const row = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
      daily[k] = { activeMs: num(row.activeMs), actions: num(row.actions), sessions: num(row.sessions) };
    }
  }
  const dist = json.distribution && typeof json.distribution === "object"
    ? (json.distribution as Record<string, unknown>)
    : {};
  const bootBuckets = json.bootMsBuckets && typeof json.bootMsBuckets === "object"
    ? (json.bootMsBuckets as Record<string, unknown>)
    : {};
  const eg = json.entryGate && typeof json.entryGate === "object"
    ? (json.entryGate as Record<string, unknown>)
    : {};
  const obj = (v: unknown): Record<string, unknown> =>
    v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const bootRaw = obj(json.boot);
  const proxyRaw = obj(json.proxy);
  const gateRaw = obj(json.gate);
  const funnelsRaw = obj(json.funnels);
  const funAdGate = obj(funnelsRaw.adGate);
  const funShare = obj(funnelsRaw.share);
  const funBoot = obj(funnelsRaw.boot);
  const funSearch = obj(funnelsRaw.search);
  const stats: ActivityStats = {
    sessions: num(json.sessions),
    batches: num(json.batches),
    totalActiveMs: num(json.totalActiveMs),
    totalWallMs: num(json.totalWallMs),
    avgActiveMs: num(json.avgActiveMs),
    medianActiveMs: num(json.medianActiveMs),
    distribution: {
      under1m: num(dist.under1m),
      "1to3m": num(dist["1to3m"]),
      "3to10m": num(dist["3to10m"]),
      "10to30m": num(dist["10to30m"]),
      over30m: num(dist.over30m),
    },
    actions: rec(json.actions),
    byApp,
    byHost: rec(json.byHost),
    daily,
    exitPhases: rec(json.exitPhases),
    exitApps: rec(json.exitApps),
    exitBeforeBoot: num(json.exitBeforeBoot),
    exitAfterBoot: num(json.exitAfterBoot),
    avgBootMs: num(json.avgBootMs),
    bootMsBuckets: {
      under1s: num(bootBuckets.under1s),
      "1to3s": num(bootBuckets["1to3s"]),
      "3to10s": num(bootBuckets["3to10s"]),
      "10sPlus": num(bootBuckets["10sPlus"]),
    },
    returnIntervals: rec(json.returnIntervals),
    visitBuckets: rec(json.visitBuckets),
    appDwellMs: rec(json.appDwellMs),
    appDwellAvgMs: rec(json.appDwellAvgMs),
    appDwellSessions: rec(json.appDwellSessions),
    oobeFunnel: rec(json.oobeFunnel),
    tourFunnel: rec(json.tourFunnel),
    oobeComplete: rec(json.oobeComplete),
    entryGate: { show: num(eg.show), pass: num(eg.pass) },
    themes: rec(json.themes),
    langs: rec(json.langs),
    devices: rec(json.devices),
    screens: rec(json.screens),
    browsers: rec(json.browsers),
    oses: rec(json.oses),
    refs: rec(json.refs),
    proStates: rec(json.proStates),
    browsePassSessions: num(json.browsePassSessions),
    boot: {
      sessions: num(bootRaw.sessions),
      ok: num(bootRaw.ok),
      fail: num(bootRaw.fail),
      avgMs: num(bootRaw.avgMs),
      deferred: rec(bootRaw.deferred),
    },
    proxy: {
      endpoints: rec(proxyRaw.endpoints),
      engines: rec(proxyRaw.engines),
      modes: rec(proxyRaw.modes),
      initOk: num(proxyRaw.initOk),
      initFail: num(proxyRaw.initFail),
      avgInitMs: num(proxyRaw.avgInitMs),
      hostOk: num(proxyRaw.hostOk),
      hostFail: num(proxyRaw.hostFail),
      avgHostMs: num(proxyRaw.avgHostMs),
      legs: rec(proxyRaw.legs),
      fails: num(proxyRaw.fails),
      reselect: num(proxyRaw.reselect),
    },
    gate: {
      ok: num(gateRaw.ok),
      fail: num(gateRaw.fail),
      retry: num(gateRaw.retry),
      avgMs: num(gateRaw.avgMs),
      sessions: num(gateRaw.sessions),
      okSessions: num(gateRaw.okSessions),
      failSessions: num(gateRaw.failSessions),
      failStages: rec(gateRaw.failStages),
    },
    errors: rec(json.errors),
    appOpenSessions: rec(json.appOpenSessions),
    funnels: {
      adGate: {
        intro: num(funAdGate.intro),
        open: num(funAdGate.open),
        pass: num(funAdGate.pass),
        invalid: num(funAdGate.invalid),
        claim: num(funAdGate.claim),
      },
      share: { click: num(funShare.click), done: num(funShare.done) },
      boot: { ok: num(funBoot.ok) },
      search: { spotlight: num(funSearch.spotlight), web: num(funSearch.web) },
    },
  };
  memoStats("activity", stats);
  return stats;
}
