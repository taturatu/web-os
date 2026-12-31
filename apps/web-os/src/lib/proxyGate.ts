/**
 * Proxy gate client (2026-11-28, owner instruction: close the
 * tool-abuse gap in the Web OS proxy and stop publishing the proxy
 * endpoints in the bundle).
 *
 * Why this exists: the Wisp bridges / Wisp workers / native-TLS
 * relay used to gate on the Origin header alone. Origin is not a
 * credential — any script can send an allowlisted one (measured:
 * curl with a spoofed Origin pulled real data from the relay). On
 * top of that, every proxy endpoint address sat in the public JS
 * bundle in plain text, so the targets were advertised to anyone
 * who opened the site.
 *
 * The gate protocol (implemented server-side in apps/relay-worker)
 * is deliberately NOT specified anywhere readable (owner
 * instruction 2026-11-29): the issuance path rotates per deploy,
 * the challenge names one member of a server-chosen computation
 * family per round, and this module — the family's client half —
 * ships obfuscated. On the entry-gated editions the issuer also
 * demands the entry gate's unlock token, which this module
 * presents from device storage; a script without the entry
 * password cannot use the issuer for those editions at all.
 *
 * What a successful issuance returns: a signed access token
 * (30 min TTL; the issuance IP is recorded in the payload but
 * deliberately not enforced — CGN and egress rotation make the
 * apparent address change between requests for genuine clients,
 * measured) AND the endpoint map for this origin. The Wisp /
 * bridge / relay addresses exist ONLY inside that gated response
 * — the static bundle contains nothing but the issuer address
 * below and the current issuance path segment.
 *
 * Bridges and Wisp workers require the token on the WebSocket
 * upgrade (path segment /pt/<token>/ — see gateConnectUrl for why
 * it is not a query parameter); the relay requires it as an
 * "x-proxy-token" header on its data endpoints. No token (or an
 * expired one) is rejected even with a perfectly spoofed Origin.
 * Issuance is rate-limited per IP on the server side, and the
 * bridges keep their per-IP flow dampers.
 */

/** The token issuer — the ONLY proxy-related address in the bundle. */
export const ISSUER_BASE = "https://web-os-relay.example.workers.dev";

/* Replica issuer fallback (2027-01-01, owner report: the analytics
 * panel showed a network error while both relays answered fine from
 * elsewhere — the owner's device/network could not reach the primary
 * relay host at the network layer, and issuance + data fetches were
 * pinned to that one host with no fallback).
 *
 * The replica relay is the same Worker code/bindings under a second
 * name whose first host label carries a "-2" suffix. The alternate
 * base is DERIVED from ISSUER_BASE at runtime (toggle the suffix on
 * the first label) rather than written as a second literal, so the
 * deploy-time address substitution that rewrites ISSUER_BASE carries
 * the replica address with it and no real address is added here.
 * Fallback triggers only on network-layer failure / timeout of a
 * fetch (never on an HTTP answer, so gate/Pro refusals are not
 * retried around), and the working issuer is remembered for the tab
 * session so later calls start on the relay that answered. */
function alternateIssuerBase(base: string): string {
  const m = base.match(/^(https?:\/\/)([^./]+)(\..*)$/);
  if (!m) return base;
  const label = m[2].endsWith("-2") ? m[2].slice(0, -2) : `${m[2]}-2`;
  return `${m[1]}${label}${m[3]}`;
}
const ISSUER_BASE_ALT = alternateIssuerBase(ISSUER_BASE);
const ISSUER_CHOICE_KEY = "webos.gateIssuer.v1";
function isIssuerBase(v: unknown): v is string {
  return v === ISSUER_BASE || v === ISSUER_BASE_ALT;
}
function storedIssuerBase(): string {
  try {
    if (typeof sessionStorage === "undefined") return ISSUER_BASE;
    const v = sessionStorage.getItem(ISSUER_CHOICE_KEY);
    return isIssuerBase(v) ? v : ISSUER_BASE;
  } catch {
    return ISSUER_BASE;
  }
}
let activeIssuerBase: string = storedIssuerBase();
function rememberIssuerBase(base: string): void {
  activeIssuerBase = base;
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(ISSUER_CHOICE_KEY, base);
    }
  } catch {
    /* storage unavailable — the in-memory choice still applies */
  }
}
/** Tag a fetch rejection as network-layer (no HTTP answer arrived). */
function markNetworkError(err: unknown): unknown {
  try {
    (err as { gateNetwork?: boolean }).gateNetwork = true;
  } catch {
    /* non-object rejection — classification falls back to message */
  }
  return err;
}
function isNetworkError(err: unknown): boolean {
  return !!(err as { gateNetwork?: boolean } | null)?.gateNetwork;
}
/** Rewrite an issuer-based URL onto the currently active relay. */
function rewriteIssuerUrl(url: string): string {
  for (const base of [ISSUER_BASE, ISSUER_BASE_ALT]) {
    if (url === base || url.startsWith(`${base}/`)) {
      return activeIssuerBase + url.slice(base.length);
    }
  }
  return url;
}
function isIssuerUrl(url: string): boolean {
  return [ISSUER_BASE, ISSUER_BASE_ALT].some(
    (base) => url === base || url.startsWith(`${base}/`),
  );
}

/* The issuance path segment rotates on every deploy (the deploy
 * tooling exports VITE_GATE_SEGMENT; the relay accepts the current
 * and previous segments). Read defensively, in the same pattern as
 * lib/flavor: this module can be imported in a Node context while
 * vite.config loads the app registry, where import.meta.env is
 * undefined. The fallback is the retired fixed segment, kept only
 * so an unconfigured local dev build fails issuance loudly instead
 * of crashing module load. */
let viteGateSegment: string | undefined;
try {
  viteGateSegment = import.meta.env.VITE_GATE_SEGMENT;
} catch {
  viteGateSegment = undefined;
}
const nodeGateSegment = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env?.VITE_GATE_SEGMENT;
const GATE_SEGMENT = (viteGateSegment ?? nodeGateSegment) || "__token";

/** Issuance endpoint URLs for the current segment. The retired
 *  fixed segment keeps its historical path shape. */
function gateChallengeUrl(base: string): string {
  return GATE_SEGMENT === "__token"
    ? `${base}/__token/challenge`
    : `${base}/x/${GATE_SEGMENT}/challenge`;
}
function gateIssueUrl(base: string): string {
  return GATE_SEGMENT === "__token"
    ? `${base}/__token`
    : `${base}/x/${GATE_SEGMENT}`;
}

/* The entry gate's unlock token (lib/entryGate stores it under
 * this key after a successful password entry). On the gated
 * editions the issuer requires it; presenting it here is silent —
 * the device unlocked the entry gate once and is not asked again.
 * Read directly (not via lib/entryGate) to keep this module
 * self-contained for the bundle split in vite.config.ts. */
const UNLOCK_STORAGE_KEY = "webos.sys.entrygate.v1";
/* Header name as a plain literal + computed keys below, so the
 * build's string encoding covers it like every other string in
 * this module (a quoted object key would be left as-is). */
const UNLOCK_HEADER = "x-gate-unlock";
function storedUnlockToken(): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const v = localStorage.getItem(UNLOCK_STORAGE_KEY);
    if (typeof v !== "string" || v.length < 32) return null;
    // Dynamic unlock tokens (2026-12-13) carry an exp claim in
    // their sealed payload; an expired one is not presented (the
    // relay would refuse issuance anyway, and the entry gate
    // re-issues on the next boot). The signature is NOT checked
    // here — the relay verifies. Legacy static tokens have no
    // payload and are presented as before (migration).
    const dot = v.indexOf(".");
    if (dot > 0) {
      try {
        const b64 = v.slice(0, dot).replace(/-/g, "+").replace(/_/g, "/");
        const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
        let json = "";
        for (let i = 0; i < bin.length; i++) json += String.fromCharCode(bin.charCodeAt(i));
        const payload = JSON.parse(json) as { v?: unknown; exp?: unknown } | null;
        if (
          payload &&
          payload.v === 2 &&
          typeof payload.exp === "number" &&
          payload.exp <= Date.now()
        ) {
          return null;
        }
      } catch {
        /* unparseable — present it and let the relay decide */
      }
    }
    return v;
  } catch {
    return null;
  }
}

/* Device-held entitlement token (issued by the relay; the client
 * side of that mechanism lives outside this module). When one is
 * stored, issuance presents it so the relay can mark the gate
 * token accordingly. Read directly from storage, like the entry
 * unlock token above, to keep this module self-contained. */
const RX_STORAGE_KEY = "webos.sys.rx.v1";
const RX_HEADER = "x-rx-token";
function storedRxToken(): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const v = localStorage.getItem(RX_STORAGE_KEY);
    return typeof v === "string" && v.length >= 32 ? v : null;
  } catch {
    return null;
  }
}

/** Absolute URL of a relay data endpoint (host = the active issuer
 *  host; gateFetch rewrites captured URLs if the active relay
 *  switches after a network failure). */
export function relayEndpoint(path: string): string {
  const issuer = cached?.issuer;
  return (isIssuerBase(issuer) ? issuer : activeIssuerBase) + path;
}

export interface GateEndpoint {
  id: "primary" | "fallback";
  label: string;
  url: string;
}

export interface GateEndpoints {
  shell: { primary: GateEndpoint; fallback: GateEndpoint };
  host: { primary: GateEndpoint; fallback: GateEndpoint };
  /** Whether the relay data plane is enabled for this origin. */
  relay: boolean;
  /** Base URL of the Linux distro image Worker, delivered in
   *  this gated response (2026-12-08) so it appears in no shipped
   *  bundle; the shell hands it to the linux host at init. */
  linuxImg?: string;
}

interface GateState {
  token: string;
  /** Issuer base that minted this session (primary or replica). */
  issuer?: string;
  /** Epoch ms when the token stops being accepted. */
  exp: number;
  /** Null for origins that only need a token (the proxy host). */
  endpoints: GateEndpoints | null;
}

let cached: GateState | null = null;
let inFlight: Promise<GateState> | null = null;

/** Refresh this long before the token actually expires. */
const REFRESH_SKEW_MS = 120_000;

/* ------------------------------------------------------------------ */
/* session persistence (perf-gate1, 2026-12-17)                       */
/* ------------------------------------------------------------------ */

/**
 * The issued gate session is mirrored into sessionStorage so that a
 * reload inside the token's 30-minute lifetime does not re-run the
 * PoW grind (measured ≈1.6 s of CPU on a slow device, squarely in
 * the boot path). sessionStorage is tab-scoped and dies with the
 * tab; the token is short-lived and IP-bound, and the existing 401
 * path in gateFetch drops the stored copy and re-issues, so a stale
 * or foreign-IP token self-heals. The far longer-lived unlock token
 * already lives in localStorage, so this does not widen the
 * client's credential exposure in kind.
 */
const GATE_SESSION_KEY = "webos.gateSession.v1";

function persistGateState(state: GateState): void {
  try {
    sessionStorage.setItem(GATE_SESSION_KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable — the memory cache still applies */
  }
}

function storedGateState(): GateState | null {
  try {
    const raw = sessionStorage.getItem(GATE_SESSION_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as GateState | null;
    if (!v || typeof v.token !== "string" || typeof v.exp !== "number") return null;
    if (v.exp - Date.now() <= REFRESH_SKEW_MS) return null;
    const issuer = isIssuerBase(v.issuer) ? v.issuer : undefined;
    if (issuer) activeIssuerBase = issuer;
    return { token: v.token, exp: v.exp, endpoints: v.endpoints ?? null, issuer };
  } catch {
    return null;
  }
}

function clearStoredGateState(): void {
  try {
    sessionStorage.removeItem(GATE_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

if (!cached) cached = storedGateState();

/* ------------------------------------------------------------------ */
/* synchronous SHA-256 (the PoW grind needs tens of thousands of      */
/* hashes; SubtleCrypto's async API is far too slow for that loop)    */
/* ------------------------------------------------------------------ */

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

// Scratch state reused across calls (the function is synchronous,
// so there is no reentrancy hazard): the PoW grind calls this tens
// of thousands of times and per-call allocation dominated its cost.
const SHA256_W = new Int32Array(64);
const SHA256_BUF = new Uint8Array(256);
const SHA256_OUT = new Uint8Array(32);
const SHA256_H_INIT = new Int32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);
const SHA256_H = new Int32Array(8);
const SHA256_BUF_VIEW = new DataView(SHA256_BUF.buffer);
const SHA256_OUT_VIEW = new DataView(SHA256_OUT.buffer);

/**
 * Digest into the shared scratch (a fresh array only for oversized
 * inputs). The result is overwritten by the next call — callers
 * that keep the digest must copy it; sha256() below is the copying
 * variant. The PoW grind only inspects the digest in place, so it
 * uses this variant and pays no per-nonce copy.
 */
function sha256Digest(bytes: Uint8Array): Uint8Array {
  const H = SHA256_H;
  H.set(SHA256_H_INIT);
  const bitLen = bytes.length * 8;
  const paddedLen = (((bytes.length + 8) >> 6) + 1) << 6;
  const buf = paddedLen <= SHA256_BUF.length ? SHA256_BUF : new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  for (let i = bytes.length + 1; i < paddedLen; i++) buf[i] = 0;
  const view =
    buf === SHA256_BUF ? SHA256_BUF_VIEW : new DataView(buf.buffer, buf.byteOffset, paddedLen);
  view.setUint32(paddedLen - 4, bitLen >>> 0);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000));
  const w = SHA256_W;
  for (let block = 0; block < paddedLen; block += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getInt32(block + i * 4);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15];
      const y = w[i - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0;
      d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  const out = paddedLen <= SHA256_BUF.length ? SHA256_OUT : new Uint8Array(32);
  const ov = out === SHA256_OUT ? SHA256_OUT_VIEW : new DataView(out.buffer, out.byteOffset, 32);
  for (let i = 0; i < 8; i++) ov.setInt32(i * 4, H[i]);
  return out;
}

function sha256(bytes: Uint8Array): Uint8Array {
  // Copying variant: the seed chain keeps each digest across later
  // calls, so it cannot ride the shared scratch output.
  return sha256Digest(bytes).slice();
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function leadingZeroBits(bytes: Uint8Array): number {
  let n = 0;
  for (const b of bytes) {
    if (b === 0) {
      n += 8;
      continue;
    }
    let mask = 0x80;
    while (mask && (b & mask) === 0) {
      n += 1;
      mask >>= 1;
    }
    break;
  }
  return n;
}

interface Challenge {
  c: string;
  rnd: string;
  salt: string;
  rounds: number;
  diff: number;
  sch: { a: number; b: number; p: number };
}

/* The client half of the gate computation family. The challenge
 * names one member per stage by index; the tables are part of the
 * non-public protocol (this module ships obfuscated) and are
 * intentionally not described anywhere else. A sequence string is
 * read over a small token alphabet naming byte sources available
 * at that stage; "T" denotes the entry's own tag bytes. */
interface FamilyEntry {
  tag: string;
  seq: string;
}
const FAMILY_INIT: FamilyEntry[] = [
  { tag: "w2-ash", seq: "SRT" },
  { tag: "w2-birch", seq: "TSR" },
  { tag: "", seq: "RSR" },
  { tag: "w2-cedar", seq: "TR" },
];
const FAMILY_ITER: FamilyEntry[] = [
  { tag: "", seq: "SH" },
  { tag: "", seq: "HR" },
  { tag: "", seq: "HSR" },
  { tag: "w2-iota", seq: "SHT" },
];
const FAMILY_POW: FamilyEntry[] = [
  { tag: "", seq: "NCD" },
  { tag: "", seq: "DB" },
  { tag: "", seq: "DCNCS" },
  { tag: "", seq: "BD" },
];

const TE = new TextEncoder();
const COLON_BYTES = TE.encode(":");

function applySeq(
  entry: FamilyEntry,
  src: Partial<Record<string, Uint8Array>>,
): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const ch of entry.seq) {
    if (ch === "T") parts.push(TE.encode(entry.tag));
    else if (src[ch]) parts.push(src[ch] as Uint8Array);
  }
  return concatBytes(...parts);
}

/**
 * Solve one gate challenge: derive the seed, then grind the PoW.
 * Async on purpose: the grind can run tens of thousands of hashes,
 * and doing that in one synchronous block froze the whole UI for
 * seconds on low-end devices. Every 2000 iterations the solver
 * yields to the event loop so boot animations and input stay live.
 * The per-nonce scratch (BE bytes, nonce text) is allocated once,
 * outside the loop.
 */
async function solveChallenge(ch: Challenge): Promise<number> {
  const rnd = hexToBytes(ch.rnd);
  const salt = hexToBytes(ch.salt);
  let h = sha256(applySeq(FAMILY_INIT[ch.sch.a], { R: rnd, S: salt }));
  const iter = FAMILY_ITER[ch.sch.b];
  for (let i = 0; i < ch.rounds; i++) {
    h = sha256(applySeq(iter, { H: h, R: rnd, S: salt }));
    if (i > 0 && i % 2000 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  const seed = h;
  const pow = FAMILY_POW[ch.sch.p];
  const be = new Uint8Array(4);
  const beView = new DataView(be.buffer);
  const nonceText = new Uint8Array(16);
  for (let nonce = 0; ; nonce++) {
    beView.setUint32(0, nonce);
    const written = TE.encodeInto(String(nonce), nonceText).written;
    // Scratch digest is fine here: it is inspected immediately and
    // never kept across the next hash.
    const digest = sha256Digest(
      applySeq(pow, {
        D: seed,
        N: nonceText.subarray(0, written),
        B: be,
        S: salt,
        C: COLON_BYTES,
      }),
    );
    if (leadingZeroBits(digest) >= ch.diff) return nonce;
    if (nonce > 0 && nonce % 2000 === 0) await new Promise((r) => setTimeout(r, 0));
  }
}

/* ------------------------------------------------------------------ */
/* persistent device id -> SHA-256 hash (2026-12-30)                  */
/* ------------------------------------------------------------------ */

/* Owner white paper (2026-12-30): each device keeps a persistent
 * random id in localStorage; only its SHA-256 hex digest is sent to
 * the issuer, as body.dh on the issue POST. The raw id never leaves
 * the device, is never logged, and never enters a token. The relay
 * folds a keyed digest of dh ("did") into the signed gate token so
 * the Wisp bridges / workers keep counting one device across the
 * 30-minute token rotation. When storage is unavailable (private mode
 * / quota), a per-session random id is used instead — still hashed,
 * still never sent raw. Limitation: the id is per-origin, so a
 * different flavor origin counts as a different device. */
const DEVICE_ID_KEY = "webos.sys.deviceId.v1";
let sessionDeviceId: string | null = null;

function randomDeviceIdHex(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  let out = "";
  for (let i = 0; i < b.length; i++) out += b[i].toString(16).padStart(2, "0");
  return out;
}

function rawDeviceId(): string {
  try {
    if (typeof localStorage !== "undefined") {
      let v: string | null = null;
      try {
        v = localStorage.getItem(DEVICE_ID_KEY);
      } catch {
        v = null;
      }
      if (typeof v !== "string" || !/^[0-9a-f]{32}$/.test(v)) {
        v = randomDeviceIdHex();
        try {
          localStorage.setItem(DEVICE_ID_KEY, v);
        } catch {
          /* storage write refused: session fallback below is used next time */
        }
      }
      return v;
    }
  } catch {
    /* storage unavailable */
  }
  if (!sessionDeviceId) sessionDeviceId = randomDeviceIdHex();
  return sessionDeviceId;
}

function bytesToHexLower(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

/** SHA-256 hex digest of the persistent device id (64 lowercase hex).
 *  This is the only device value that is ever sent (issue body.dh). */
function deviceHashHex(): string {
  return bytesToHexLower(sha256(TE.encode(rawDeviceId())));
}

/* ------------------------------------------------------------------ */
/* gate session                                                       */
/* ------------------------------------------------------------------ */

/* Gate issuance metrics (2026-12-30 analytics gaps batch). This module
 * cannot import lib/activityAnalytics (that module imports this one), so
 * the outcome is dispatched as a window CustomEvent "webos-gate-metric"
 * ({ ok, ms, stage } or { retry: true }); lib/activityAnalytics listens
 * and aggregates the anonymous numbers (no token, no address is ever put
 * in the event). Fails silently when CustomEvent is unavailable. */
const GATE_METRIC_EVENT = "webos-gate-metric";
function reportGateMetric(detail: { ok?: boolean; ms?: number; stage?: string; retry?: boolean }): void {
  try {
    if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") return;
    if (typeof CustomEvent !== "function") return;
    window.dispatchEvent(new CustomEvent(GATE_METRIC_EVENT, { detail }));
  } catch {
    /* metrics only */
  }
}

async function fetchGateOnce(base: string, timeoutMs = 6000): Promise<GateState> {
  const startedAt = Date.now();
  const unlock = storedUnlockToken();
  const rx = storedRxToken();
  const authHeaders: Record<string, string> = {
    ...(unlock ? { [UNLOCK_HEADER]: unlock } : {}),
    ...(rx ? { [RX_HEADER]: rx } : {}),
  };
  // Per-candidate timeout (2026-12-30): an unanswered issuer address
  // used to stall issuance indefinitely; the first (remembered)
  // candidate gets the 6 s budget.
  const timedFetch = async (url: string, init: RequestInit): Promise<Response> => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: ctl.signal });
    } finally {
      clearTimeout(timer);
    }
  };
  let chRes: Response;
  try {
    chRes = await timedFetch(gateChallengeUrl(base), {
      method: "POST",
      headers: authHeaders,
    });
  } catch (err) {
    reportGateMetric({ ok: false, ms: Date.now() - startedAt, stage: "challenge" });
    throw markNetworkError(err);
  }
  if (!chRes.ok) {
    reportGateMetric({ ok: false, ms: Date.now() - startedAt, stage: "challenge" });
    throw new Error(`gate challenge failed: HTTP ${chRes.status}`);
  }
  const ch = (await chRes.json()) as Challenge;
  let nonce: number;
  try {
    nonce = await solveChallenge(ch);
  } catch (err) {
    reportGateMetric({ ok: false, ms: Date.now() - startedAt, stage: "solve" });
    throw err;
  }
  const dh = deviceHashHex();
  let res: Response;
  try {
    res = await timedFetch(gateIssueUrl(base), {
      method: "POST",
      headers: { "content-type": "application/json", ...authHeaders },
      // dh = SHA-256 hex of the persistent device id (never the raw id).
      body: JSON.stringify({ c: ch.c, nonce, dh }),
    });
  } catch (err) {
    reportGateMetric({ ok: false, ms: Date.now() - startedAt, stage: "issue" });
    throw markNetworkError(err);
  }
  if (!res.ok) {
    reportGateMetric({ ok: false, ms: Date.now() - startedAt, stage: "issue" });
    throw new Error(`gate issue failed: HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    token: string;
    exp: number;
    endpoints: GateEndpoints | null;
  };
  reportGateMetric({ ok: true, ms: Date.now() - startedAt });
  rememberIssuerBase(base);
  return { token: data.token, exp: data.exp, endpoints: data.endpoints, issuer: base };
}

async function fetchGate(): Promise<GateState> {
  // Primary first (or whichever relay answered last this session);
  // on a network-layer failure / timeout, re-issue against the
  // replica relay. An HTTP answer (403/404/5xx) is NOT retried on
  // the other relay — a refusal must stay a refusal.
  const bases = [activeIssuerBase, alternateIssuerBase(activeIssuerBase)];
  let lastErr: unknown = null;
  for (const base of bases) {
    const before = storedUnlockToken();
    try {
      return await fetchGateOnce(base);
    } catch (err) {
      lastErr = err;
      // Entry-gate race: an issuance attempted just before the user
      // finished unlocking the entry gate fails (403), but by the
      // time it comes back the unlock token is in storage. Retry
      // once when the stored token appeared or changed meanwhile.
      const after = storedUnlockToken();
      if (after && after !== before) {
        try {
          return await fetchGateOnce(base);
        } catch (err2) {
          lastErr = err2;
          if (!isNetworkError(err2)) throw err2;
          continue;
        }
      }
      if (!isNetworkError(err)) throw err;
    }
  }
  throw lastErr;
}

/**
 * Ensure a valid gate session (token + endpoint map) exists,
 * fetching a fresh one when missing or near expiry. Concurrent
 * callers share one in-flight issuance.
 */
export function ensureGate(opts?: { force?: boolean }): Promise<GateState> {
  const now = Date.now();
  if (!opts?.force && cached && cached.exp - now > REFRESH_SKEW_MS) {
    return Promise.resolve(cached);
  }
  if (inFlight) {
    if (!opts?.force) return inFlight;
    // A forced refresh must NOT join an issuance that started
    // before the caller changed the inputs — e.g. the entitlement
    // mirror landing in this origin's storage while the prestage
    // issuance was already grinding (2026-12-07): joining it would
    // mint the new session from the OLD inputs and the claim would
    // silently never reach the bridges. Chain a fresh issuance
    // behind the current flight instead; it reads the inputs as
    // they are when it starts.
    return inFlight.catch(() => undefined).then(() => ensureGate({ force: true }));
  }
  inFlight = fetchGate()
    .then((state) => {
      cached = state;
      persistGateState(state);
      return state;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/** The current access token, or null when no gate session exists. */
export function getGateToken(): string | null {
  if (!cached) return null;
  if (cached.exp - Date.now() <= 0) return null;
  return cached.token;
}

/** The endpoint map from the gate session (null before issuance,
 *  and null for token-only origins such as the proxy host). */
export function getGateEndpoints(): GateEndpoints | null {
  return cached?.endpoints ?? null;
}

/**
 * Attach the gate token to a WebSocket endpoint URL. The token
 * rides in the PATH (`.../wisp/pt/<token>/`), not the query: the
 * Wisp client libraries (libcurl / epoxy) reject any wisp URL
 * whose raw string does not end with a trailing slash, so a
 * `?pt=` suffix breaks every transport (measured in production:
 * "The Websocket URL must end with a trailing forward slash").
 * The bridges / Wisp Workers accept the token from either the
 * path segment or the ?pt= query parameter.
 */
export function gateConnectUrl(baseUrl: string): string {
  const token = getGateToken();
  if (!token) return baseUrl;
  const slash = baseUrl.endsWith("/") ? "" : "/";
  return `${baseUrl}${slash}pt/${encodeURIComponent(token)}/`;
}

/**
 * Fetch helper for relay data endpoints: attaches the gate token,
 * and on a 401 (expired / IP changed) refreshes the gate session
 * once and retries.
 */
export async function gateFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const attempt = async (): Promise<Response> => {
    await ensureGate();
    const headers = new Headers(init.headers ?? {});
    const token = getGateToken();
    if (token) headers.set("x-proxy-token", token);
    // URLs captured at module load name the primary relay; send the
    // request to whichever relay is currently active instead.
    return fetch(rewriteIssuerUrl(url), { ...init, headers });
  };
  let res: Response;
  try {
    res = await attempt();
  } catch (err) {
    // Network-layer failure on the data fetch (issuance already
    // falls back inside fetchGate, so a tagged issuance error here
    // means BOTH relays were unreachable — do not loop). Switch the
    // active relay, drop the session minted by the unreachable one,
    // and retry once on the replica when the request is safe to
    // repeat: idempotent methods and the read-only stats/inbox
    // POSTs. Other writes are not silently duplicated; they fail
    // this once and the next call starts on the working relay.
    const callerAborted = !!init.signal?.aborted;
    if (callerAborted || isNetworkError(err) || !isIssuerUrl(url)) throw err;
    rememberIssuerBase(alternateIssuerBase(activeIssuerBase));
    cached = null;
    clearStoredGateState();
    const method = (init.method ?? "GET").toUpperCase();
    const path = url.slice(url.indexOf("/", url.indexOf("://") + 3));
    const readOnlyPost = ["/visit/stats", "/activity/stats", "/feedback/inbox", "/feedback/replies"].some(
      (p) => path === p || path.startsWith(`${p}?`),
    );
    if (!(method === "GET" || method === "HEAD" || method === "OPTIONS" || readOnlyPost)) {
      throw err;
    }
    res = await attempt();
  }
  if (res.status === 401) {
    reportGateMetric({ retry: true });
    cached = null;
    clearStoredGateState();
    res = await attempt();
  }
  return res;
}
