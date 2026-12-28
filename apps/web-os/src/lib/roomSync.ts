import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { gzipSync, gunzipSync, strFromU8, strToU8 } from "fflate";

/**
 * Realtime rooms without a backend (2026-12-28): same-room tabs on one
 * browser talk over BroadcastChannel (with a localStorage `storage`
 * event fallback for engines without it). Different devices can carry
 * the current room state across in the share URL's hash
 * (`?room=code#rstate=<gzip+base64url>`), which is free and needs no
 * server.
 *
 * Room code: `?room=<code>` in the address bar; validated and kept in
 * sessionStorage so it survives the deep-link stripping of other
 * parameters and page reloads. Every outgoing envelope is
 * `{ from, payload }`; messages from this tab are ignored on receive.
 *
 * Usage (Othello / Whiteboard):
 *   const { send, peers, roomUrl } = useRoomChannel(room, (msg) => {...});
 *   send({ type: "move", idx });
 */

const ROOM_SESSION_KEY = "webos.room.v1";
const ROOM_CODE_RE = /^[A-Za-z0-9_-]{2,24}$/;
const SNAPSHOT_HASH_PREFIX = "rstate=";
const MAX_SNAPSHOT_CHARS = 9_000;
const HB_MS = 2500;
const PEER_TTL_MS = 7500;

export function isValidRoomCode(v: unknown): v is string {
  return typeof v === "string" && ROOM_CODE_RE.test(v);
}

export function randomRoomCode(prefix = "r"): string {
  const rand = Math.floor(Math.random() * 36 ** 5)
    .toString(36)
    .padStart(5, "0");
  return `${prefix}${rand}`.slice(0, 12);
}

/** Read `?room=<code>` (and fall back to the session value/details). */
export function captureRoomFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const room = params.get("room");
    if (isValidRoomCode(room)) {
      try {
        sessionStorage.setItem(ROOM_SESSION_KEY, room);
      } catch {
        /* ignore */
      }
      return room;
    }
    const stored = sessionStorage.getItem(ROOM_SESSION_KEY);
    return isValidRoomCode(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function getRoomCode(): string | null {
  try {
    const v = sessionStorage.getItem(ROOM_SESSION_KEY);
    return isValidRoomCode(v) ? v : null;
  } catch {
    return null;
  }
}

/** Save (or clear) the active room code; keeps the URL's ?room in sync. */
export function setRoomCode(code: string | null): void {
  try {
    if (code && isValidRoomCode(code)) sessionStorage.setItem(ROOM_SESSION_KEY, code);
    else sessionStorage.removeItem(ROOM_SESSION_KEY);
  } catch {
    /* ignore */
  }
  try {
    const url = new URL(window.location.href);
    if (code && isValidRoomCode(code)) url.searchParams.set("room", code);
    else url.searchParams.delete("room");
    url.hash = "";
    window.history.replaceState(null, "", url.toString());
  } catch {
    /* ignore */
  }
}

export function buildRoomUrl(code: string): string {
  try {
    const url = new URL(window.location.href);
    url.search = "";
    url.searchParams.set("room", code);
    url.hash = "";
    return url.toString();
  } catch {
    return `${window.location.origin}${window.location.pathname}?room=${code}`;
  }
}

/* ---- state snapshot (gzip + base64url, same trick as mini apps) ---- */

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function encodeRoomState(state: unknown): string | null {
  try {
    const json = JSON.stringify(state);
    if (!json || json.length > 400_000) return null;
    const packed = bytesToBase64Url(gzipSync(strToU8(json)));
    if (packed.length > 12_000) return null;
    return packed;
  } catch {
    return null;
  }
}

export function decodeRoomState<T>(packed: string | null): T | null {
  if (!packed || packed.length > 12_000) return null;
  try {
    const json = strFromU8(gunzipSync(base64UrlToBytes(packed)));
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

/** URL carrying the room code AND a snapshot of the current state. */
export function buildRoomSnapshotUrl(code: string, state: unknown): string | null {
  const packed = encodeRoomState(state);
  if (!packed) return null;
  try {
    const url = new URL(buildRoomUrl(code));
    url.hash = `${SNAPSHOT_HASH_PREFIX}${packed}`;
    const full = url.toString();
    return full.length > MAX_SNAPSHOT_CHARS + 400 ? null : full;
  } catch {
    return null;
  }
}

/** Read `#rstate=` from the address bar and strip it (one-shot). */
export function takeRoomSnapshotFromHash<T>(): T | null {
  try {
    const raw = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : window.location.hash;
    if (!raw.startsWith(SNAPSHOT_HASH_PREFIX)) return null;
    const packed = raw.slice(SNAPSHOT_HASH_PREFIX.length);
    const state = decodeRoomState<T>(packed);
    const url = new URL(window.location.href);
    url.hash = "";
    window.history.replaceState(null, "", url.toString());
    return state;
  } catch {
    return null;
  }
}

/* ---- channel hook -------------------------------------------------- */

interface Envelope<T> {
  from: string;
  payload: T | null;
  hb?: boolean;
}

export function useRoomChannel<T = unknown>(
  code: string | null,
  onMessage: (msg: T) => void,
): { send: (msg: T) => void; peers: number; roomUrl: string | null; supported: boolean } {
  const handlerRef = useRef(onMessage);
  handlerRef.current = onMessage;
  const meId = useRef(`p${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`);
  const [peers, setPeers] = useState(0);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const supported =
    typeof window !== "undefined" &&
    (typeof BroadcastChannel !== "undefined" || typeof localStorage !== "undefined");
  const seenRef = useRef<Map<string, number>>(new Map());
  const codeRef = useRef(code);
  codeRef.current = code;

  useEffect(() => {
    if (!code) {
      setPeers(0);
      return;
    }
    const seen = seenRef.current;
    seen.clear();
    const prune = () => {
      const now = Date.now();
      for (const [id, at] of seen) if (now - at > PEER_TTL_MS) seen.delete(id);
      setPeers(seen.size);
    };
    const handleEnvelope = (env: Envelope<T> | null) => {
      if (!env || typeof env !== "object" || env.from === meId.current) return;
      seen.set(env.from, Date.now());
      setPeers(seen.size);
      if (!env.hb && env.payload !== null && env.payload !== undefined) {
        handlerRef.current(env.payload);
      }
    };

    let bc: BroadcastChannel | null = null;
    const onStorage = (e: StorageEvent) => {
      if (!e.key || !e.key.includes(`webos.room.${code}.msg`)) return;
      if (!e.newValue) return;
      try {
        handleEnvelope(JSON.parse(e.newValue) as Envelope<T>);
      } catch {
        /* ignore malformed */
      }
    };
    if (typeof BroadcastChannel !== "undefined") {
      try {
        bc = new BroadcastChannel(`webos-room-${code}`);
        bc.onmessage = (ev) => handleEnvelope(ev.data as Envelope<T>);
        bcRef.current = bc;
      } catch {
        bc = null;
        bcRef.current = null;
      }
    }
    if (!bc) window.addEventListener("storage", onStorage);

    const sendEnvelope = (env: Envelope<T>) => {
      if (bc) {
        try {
          bc.postMessage(env);
        } catch {
          /* ignore */
        }
      } else {
        try {
          localStorage.setItem(`webos.room.${code}.msg`, JSON.stringify(env));
        } catch {
          /* ignore */
        }
      }
    };
    const hbTimer = window.setInterval(() => {
      sendEnvelope({ from: meId.current, payload: null, hb: true });
      prune();
    }, HB_MS);
    // Announce ourselves right away.
    sendEnvelope({ from: meId.current, payload: null, hb: true });

    return () => {
      window.clearInterval(hbTimer);
      if (bc) {
        try {
          bc.close();
        } catch {
          /* ignore */
        }
      } else {
        window.removeEventListener("storage", onStorage);
      }
      bcRef.current = null;
    };
  }, [code]);

  const send = useCallback(
    (msg: T) => {
      const c = codeRef.current;
      if (!c) return;
      const env: Envelope<T> = { from: meId.current, payload: msg };
      if (bcRef.current) {
        try {
          bcRef.current.postMessage(env);
          return;
        } catch {
          /* fall through to storage */
        }
      }
      try {
        localStorage.setItem(`webos.room.${c}.msg`, JSON.stringify(env));
      } catch {
        /* ignore */
      }
    },
    [],
  );

  const roomUrl = useMemo(() => (code ? buildRoomUrl(code) : null), [code]);
  return { send, peers, roomUrl, supported };
}
