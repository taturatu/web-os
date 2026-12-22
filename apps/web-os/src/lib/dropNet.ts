import { gateFetch, relayEndpoint } from "./proxyGate";
import { getCloudSession } from "./cloudSync";
import { getActiveUser, rawGetItem, rawSetItem } from "./users";

/**
 * AirDrop presence + signaling client (2026-12-16).
 *
 * The relay only brokers introductions: this device registers a
 * short-lived presence, devices signed into the same Web OS account
 * discover each other automatically, and WebRTC signals travel
 * through a per-device mailbox on the relay. File/text payloads
 * never touch the relay — once the data channel opens everything
 * is peer-to-peer (see apps/AirdropApp.tsx).
 *
 * For partners on a different account there is a room scope keyed
 * by a 5-digit numeric code ("合言葉"): the relay defends the
 * short code with a 10-minute room lifetime and join throttles.
 *
 * Identity: a random per-browser-profile device id, persisted in a
 * raw device-level key (like the cloud session). The display name
 * is the active local user's name plus a short suffix so two
 * devices of the same person can be told apart.
 */

export interface DropPeer {
  id: string;
  name: string;
  at: number;
}

export interface DropMessage {
  from: string;
  fromName?: string;
  kind: "offer" | "answer" | "decline" | "bye";
  payload: string;
  at: number;
}

const DEVICE_KEY = "webos.sys.airdrop.device.v1";

export function getDropDeviceId(): string {
  let id = rawGetItem(DEVICE_KEY);
  if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    id = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    rawSetItem(DEVICE_KEY, id);
  }
  return id;
}

export function getDropDeviceName(): string {
  const user = getActiveUser();
  const suffix = getDropDeviceId().slice(-4).toUpperCase();
  return `${user.name} の端末（${suffix}）`;
}

export class DropError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

async function dropPost(
  sub: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const session = getCloudSession();
  let res: Response;
  try {
    res = await gateFetch(relayEndpoint(`/drop/${sub}`), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(session ? { "x-account-token": session.token } : {}),
      },
      body: JSON.stringify({
        deviceId: getDropDeviceId(),
        name: getDropDeviceName(),
        ...body,
      }),
    });
  } catch {
    throw new DropError("network");
  }
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* non-JSON error body */
  }
  if (!res.ok) {
    throw new DropError(typeof data.error === "string" ? data.error : `http_${res.status}`);
  }
  return data;
}

/** Register this device's presence in a scope. The relay dedupes
 *  by read-check, so calling this when the record is still fresh
 *  costs no KV write. Presence then lives for its full TTL and
 *  expires naturally — polling never refreshes it. */
export async function dropHello(room?: string): Promise<void> {
  await dropPost("hello", room ? { room } : {});
}

export interface DropListResult {
  peers: DropPeer[];
  /** False when this device's own presence record is gone
   *  (expired). The caller re-registers with dropHello — that is
   *  the only presence write in steady state. */
  selfPresent: boolean;
}

/** Peers currently present in a scope. Read-only on the relay. */
export async function dropList(room?: string): Promise<DropListResult> {
  const data = await dropPost("list", room ? { room } : {});
  const peers = Array.isArray(data.peers) ? (data.peers as DropPeer[]) : [];
  return {
    peers: peers.filter((p) => p && typeof p.id === "string"),
    selfPresent: data.selfPresent !== false,
  };
}

/** Drain this device's signal mailbox in a scope. */
export async function dropPoll(room?: string): Promise<DropMessage[]> {
  const data = await dropPost("poll", room ? { room } : {});
  return Array.isArray(data.messages) ? (data.messages as DropMessage[]) : [];
}

export async function dropSignal(
  to: string,
  kind: DropMessage["kind"],
  payload: string,
  room?: string,
): Promise<void> {
  await dropPost("signal", { to, kind, payload, ...(room ? { room } : {}) });
}

/** Create a 5-digit room and join it as its first member. */
export async function dropRoomCreate(): Promise<string> {
  const data = await dropPost("room-create", {});
  if (typeof data.room !== "string") throw new DropError("room_unavailable");
  return data.room;
}

/** Join an existing room by its 5-digit code. */
export async function dropRoomJoin(code: string): Promise<void> {
  await dropPost("room-join", { room: code });
}

/** Remove this device's presence + mailbox in a scope (best effort). */
export async function dropLeave(room?: string): Promise<void> {
  try {
    await dropPost("leave", room ? { room } : {});
  } catch {
    /* presence expires on its own within 10 minutes */
  }
}
