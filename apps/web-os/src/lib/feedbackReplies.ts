/**
 * Feedback reply notifications (2026-12-31): the owner can reply
 * 「直したよ！」 to a feedback/rating record from the developer
 * panel; on the sender device's next access the reply shows as an
 * OS notification (badge + card in the notification centre).
 * Identity is dh = SHA-256(deviceId); the raw deviceId never leaves
 * the device. Seen reply ids are remembered locally.
 *
 * The deviceId is the same persistent id lib/proxyGate maintains
 * ("webos.sys.deviceId.v1", 32 lowercase hex chars) — the format
 * must match proxyGate's validation, otherwise proxyGate would
 * replace the id and the dh stored with a feedback note would no
 * longer match the dh presented when fetching replies.
 */
import { gateFetch, relayEndpoint } from "./proxyGate";
import { postNotification } from "./notify";

const DEVICE_KEY = "webos.sys.deviceId.v1";
const SEEN_KEY = "webos.feedback.repliesSeen.v1";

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
    let v: string | null = null;
    try {
      v = localStorage.getItem(DEVICE_KEY);
    } catch {
      v = null;
    }
    if (typeof v !== "string" || !/^[0-9a-f]{32}$/.test(v)) {
      v = sessionDeviceId ?? randomDeviceIdHex();
      try {
        localStorage.setItem(DEVICE_KEY, v);
      } catch {
        /* storage write refused: keep the session id below */
      }
    }
    sessionDeviceId = v;
    return v;
  } catch {
    if (!sessionDeviceId) sessionDeviceId = randomDeviceIdHex();
    return sessionDeviceId;
  }
}

export async function deviceHash(): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(rawDeviceId()),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function checkFeedbackReplies(): Promise<number> {
  try {
    const dh = await deviceHash();
    const res = await gateFetch(relayEndpoint("/feedback/replies"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ dh }),
    });
    if (!res.ok) return 0;
    const data = (await res.json()) as {
      replies?: Array<{ id: string; text: string; ts: number }>;
    };
    let seen = new Set<string>();
    try {
      const parsed = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
      if (Array.isArray(parsed)) {
        seen = new Set(parsed.filter((x): x is string => typeof x === "string"));
      }
    } catch {
      /* corrupted seen list: start fresh */
    }
    let fresh = 0;
    for (const r of data.replies ?? []) {
      if (!r || typeof r.id !== "string" || typeof r.text !== "string") continue;
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      fresh++;
      postNotification("フィードバック", "直したよ！", r.text, undefined, {
        appId: "feedback",
      });
    }
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-100)));
    } catch {
      /* storage refused: replies may re-notify next access */
    }
    return fresh;
  } catch {
    return 0;
  }
}
