import { gateFetch, relayEndpoint } from "./proxyGate";

/**
 * push — Web Push notifications (2026-12-13).
 *
 * The relay keeps the subscription registry and is the only
 * sender (operator-triggered broadcasts via its /push/send,
 * protected by a shared secret that never reaches the client).
 * This module is the client half:
 *
 *   - support detection (Notification + PushManager + SW);
 *   - enablePush(): Notification.requestPermission(), then
 *     PushManager.subscribe() with the VAPID public key below,
 *     then POST the subscription to the relay (/push/subscribe);
 *   - disablePush(): unsubscribe locally and tell the relay
 *     (/push/unsubscribe);
 *   - getPushState() for the settings toggle and the shell
 *     prompt card (components/ShellOverlays), which is shown on
 *     every launch until the permission is granted;
 *   - syncPushRegistration(): the idempotent repair path for a
 *     device whose permission stands granted but whose relay
 *     registration is missing (see the diagnostics section
 *     below); failures are recorded, never swallowed.
 *
 * The VAPID public key is public by design (the private half
 * lives only in the relay's secret bindings).
 */

export const PUSH_VAPID_PUBLIC_KEY =
  "BN3q1agR6upBL_RhMT28HbvR1eWbaa41POu235Qd8oB-c0whlf8H39_LmKD0llJDV_qqfPRHeGR7V2sivIkbS-E";

/** Legacy (pre-2026-12-15) record set when the user closed the
 *  shell's prompt card — under the old rule the card never came
 *  back for that device. The every-launch rule (2026-12-15
 *  owner decision) no longer consults it; preparePushPrompt()
 *  deletes it so no stale state contradicts the new rule. The
 *  constant stays only so the cleanup can name the key. */
export const PUSH_PROMPT_DISMISSED_KEY = "webos.push.promptDismissed.v1";

export const PUSH_CHANGED_EVENT = "webos-push-changed";

export type PushState =
  | "unsupported"
  | "default"
  | "granted"
  | "denied"
  | "subscribed";

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "Notification" in window &&
    "PushManager" in window &&
    "serviceWorker" in navigator
  );
}

function notifyChanged(): void {
  try {
    window.dispatchEvent(new CustomEvent(PUSH_CHANGED_EVENT));
  } catch {
    /* non-browser context */
  }
}

function b64urlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  return navigator.serviceWorker.ready;
}

/** Current state: "subscribed" only when permission is granted
 *  AND a live PushManager subscription exists on this browser. */
export async function getPushState(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission === "default") return "default";
  try {
    const reg = await registration();
    const sub = await reg.pushManager.getSubscription();
    return sub ? "subscribed" : "granted";
  } catch {
    return "granted";
  }
}

async function relayPost(
  path: string,
  body: Record<string, unknown>,
): Promise<{ ok: boolean; status: number }> {
  try {
    const res = await gateFetch(relayEndpoint(path), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

/* ------------------------------------------------------------------ *
 * Registration-sync diagnostics (2026-12-15, owner report:
 * "permission is granted on my device, yet the relay holds zero
 * subscriptions"). The old flow registered exactly once — inside
 * enablePush() — and swallowed every failure (subscribe errors,
 * relay 401/403/429, network), so a grant made in the browser's
 * own site settings, or a single failed POST, left the device
 * permanently unregistered while the Settings toggle (which only
 * reads the LOCAL PushManager state) could still look fine.
 *
 * The repair has two halves:
 *  - syncPushRegistration(): an idempotent re-sync — permission
 *    already granted ⇒ make sure a local subscription exists
 *    (subscribe if missing; allowed without a gesture once the
 *    permission stands) and POST it to the relay again (the relay
 *    keys subscriptions by endpoint hash, so re-posting is a
 *    no-op when nothing changed). Called at shell unlock (the
 *    push prompt card's timing effect) and when the Settings
 *    notification panel mounts, so a lost registration heals on
 *    its own instead of waiting for a toggle flip that may never
 *    come.
 *  - A persisted last-error record: failures are written to
 *    localStorage + console instead of vanishing, and the
 *    Settings panel surfaces the stage and detail.
 * ------------------------------------------------------------------ */

export type PushSyncStage = "subscribe" | "relay";

export interface PushSyncError {
  at: number;
  stage: PushSyncStage;
  detail: string;
}

const PUSH_LAST_ERROR_KEY = "webos.push.lastSyncError.v1";

function loadLastPushError(): PushSyncError | null {
  try {
    const raw = localStorage.getItem(PUSH_LAST_ERROR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PushSyncError;
    return parsed && typeof parsed.at === "number" ? parsed : null;
  } catch {
    return null;
  }
}

let lastPushError: PushSyncError | null = loadLastPushError();

export function getLastPushError(): PushSyncError | null {
  return lastPushError;
}

function recordPushError(stage: PushSyncStage, detail: string): void {
  lastPushError = { at: Date.now(), stage, detail };
  try {
    localStorage.setItem(PUSH_LAST_ERROR_KEY, JSON.stringify(lastPushError));
  } catch {
    /* storage blocked: the console line below still records it */
  }
  console.warn(`[webos] push registration failed (${stage}): ${detail}`);
}

function clearPushError(): void {
  lastPushError = null;
  try {
    localStorage.removeItem(PUSH_LAST_ERROR_KEY);
  } catch {
    /* ignore */
  }
}

function errDetail(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}` : String(err);
}

/**
 * Shared tail of enablePush() / syncPushRegistration(): with the
 * permission standing as granted, ensure a local subscription
 * exists and (re-)register it with the relay. Every failure is
 * recorded via recordPushError — nothing is swallowed silently.
 */
async function ensureSubscriptionAndRegister(): Promise<PushState> {
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: b64urlToBytes(PUSH_VAPID_PUBLIC_KEY) as BufferSource,
      });
    } catch (err) {
      recordPushError("subscribe", errDetail(err));
      return getPushState();
    }
  }
  const res = await relayPost("/push/subscribe", { subscription: sub.toJSON() });
  if (res.ok) {
    clearPushError();
  } else {
    recordPushError(
      "relay",
      res.status ? `HTTP ${res.status}` : "network error (no response)",
    );
  }
  const state = await getPushState();
  notifyChanged();
  return state;
}

let syncInFlight: Promise<PushState> | null = null;

/**
 * Re-sync the relay registration for a device whose notification
 * permission is ALREADY granted (no prompt is shown — this never
 * asks for permission). Safe to call repeatedly; concurrent calls
 * share one in-flight run, and the relay-side store is keyed by
 * endpoint so a redundant POST changes nothing. When the
 * permission is not granted this is a read-only no-op returning
 * the current state.
 */
export function syncPushRegistration(): Promise<PushState> {
  if (!pushSupported()) return Promise.resolve("unsupported");
  if (Notification.permission !== "granted") return getPushState();
  if (!syncInFlight) {
    syncInFlight = (async () => {
      try {
        return await ensureSubscriptionAndRegister();
      } catch (err) {
        recordPushError("subscribe", errDetail(err));
        return getPushState();
      } finally {
        syncInFlight = null;
      }
    })();
  }
  return syncInFlight;
}

/**
 * Ask for permission (must be called from a user gesture for
 * the browser to show the prompt), subscribe, and register the
 * subscription with the relay. Returns the resulting state.
 */
export async function enablePush(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  let permission = Notification.permission;
  if (permission === "default") {
    try {
      permission = await Notification.requestPermission();
    } catch {
      return getPushState();
    }
  }
  if (permission !== "granted") return getPushState();
  try {
    return await ensureSubscriptionAndRegister();
  } catch (err) {
    /* e.g. serviceWorker.ready rejected (no active SW): record
       it like every other registration failure instead of the
       old silent swallow, so the Settings panel can say why. */
    recordPushError("subscribe", errDetail(err));
    const state = await getPushState();
    notifyChanged();
    return state;
  }
}

/** Unsubscribe this browser and drop the relay's copy. The
 *  browser permission itself stays "granted" (only the user can
 *  reset it, in browser settings) — the settings toggle reflects
 *  the subscription, which is what actually delivers pushes. */
export async function disablePush(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  try {
    const reg = await registration();
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      const endpoint = sub.endpoint;
      await sub.unsubscribe().catch(() => false);
      const res = await relayPost("/push/unsubscribe", { endpoint });
      if (!res.ok) {
        recordPushError(
          "relay",
          res.status ? `HTTP ${res.status}` : "network error (no response)",
        );
      }
    }
  } catch {
    /* ignore: state read below reports what actually holds */
  }
  const state = await getPushState();
  notifyChanged();
  return state;
}

let pushPromptPrepared = false;

/**
 * One-time-per-load housekeeping for the every-launch rule
 * (2026-12-15): delete the legacy dismissed record left by the
 * pre-2026-12-15 one-time prompt, so the old record cannot be
 * misread by anything (including a downgrade) as still in
 * force. Safe to call repeatedly; only the first call per page
 * load touches storage.
 */
export function preparePushPrompt(): void {
  if (pushPromptPrepared) return;
  pushPromptPrepared = true;
  try {
    localStorage.removeItem(PUSH_PROMPT_DISMISSED_KEY);
  } catch {
    /* storage blocked: nothing recorded, nothing to clean */
  }
}
