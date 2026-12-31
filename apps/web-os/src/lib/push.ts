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

/* ------------------------------------------------------------------ *
 * Embedded-frame contexts (2026-12-30, owner report: "Google Apps
 * Script版は通知が許可できないから直して" — both ?shell=1 and the
 * normal /exec wrapper).
 *
 * Inside Google Apps Script the OS runs in an iframe:
 *   - ?shell=1: shell.html runs in the GAS sandbox (googleusercontent
 *     origin, window.__WOS_GAS__ set by the shell loader);
 *   - /exec: the GAS wrapper nests the normal edition's own origin
 *     (qbr7z…pages.dev) in a GAS iframe.
 * Chrome refuses Notification.requestPermission() in cross-origin
 * iframes (it answers "denied" without ever showing a prompt), and
 * a sandboxed frame has no push registration of its own, so asking
 * there can never succeed. Instead the notification UI opens the
 * same OS top-level on its own HTTPS origin with ?notify=1 (deep
 * link handled by lib/deepLink → the push card in ShellOverlays),
 * where the ordinary permission prompt + PushManager subscription
 * work. Nothing here pretends the permission was granted.
 * ------------------------------------------------------------------ */
export function pushInEmbeddedFrame(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    /* cross-origin parent: reading window.top throws */
    return true;
  }
}

/** Top-level origin where notifications can be permitted: the
 *  shell's extBase when running inside the Apps Script shell.html,
 *  otherwise this page's own origin; the main edition as last
 *  resort (never a script.google / googleusercontent origin). */
export function pushTopLevelOrigin(): string {
  try {
    const gas = (window as unknown as { __WOS_GAS__?: { extBase?: string } }).__WOS_GAS__;
    if (gas && typeof gas.extBase === "string" && /^https:\/\//.test(gas.extBase)) {
      return gas.extBase.replace(/\/+$/, "");
    }
    const host = window.location.hostname;
    if (
      /^https:\/\//.test(window.location.origin) &&
      !/(^|\.)(google|googleusercontent)\.com$/.test(host)
    ) {
      return window.location.origin;
    }
  } catch {
    /* fall through */
  }
  return "https://web-os-8z3.pages.dev";
}

/** URL of the top-level page that runs the notification permission
 *  flow (deep link ?notify=1). */
export function pushNotifyTabUrl(): string {
  return `${pushTopLevelOrigin()}/?notify=1`;
}

/** Window name of the notification-permission popup (2026-12-31
 *  owner request): a fixed name lets repeated clicks reuse the same
 *  small window instead of stacking new ones. */
export const PUSH_NOTIFY_WINDOW_NAME = "webos-notify";

/** Features of the notification-permission popup: a small floating
 *  window on desktop (phones open a tab regardless). `noopener=no`
 *  keeps window.opener on the ?notify=1 page so it knows it was
 *  opened as a popup and may close itself once the permission is
 *  settled (see ShellOverlays' PushPromptCard). */
export const PUSH_NOTIFY_POPUP_FEATURES =
  "popup,width=420,height=360,noopener=no";

/**
 * Open the top-level ?notify=1 page as a small popup window (2026-12-31
 * owner request: PC keeps the original screen and shows a small window
 * on top). Must be called from a click. Returns the opened window, or
 * null when the popup blocker refused it — callers then offer the
 * plain new-tab link fallback (pushNotifyTabUrl()).
 */
export function openPushNotifyPopup(): Window | null {
  try {
    return window.open(
      pushNotifyTabUrl(),
      PUSH_NOTIFY_WINDOW_NAME,
      PUSH_NOTIFY_POPUP_FEATURES,
    );
  } catch {
    return null;
  }
}

/** Boolean wrapper kept for existing callers. */
export function openPushNotifyTab(): boolean {
  return !!openPushNotifyPopup();
}

/* ------------------------------------------------------------------ *
 * Auto permission request on launch (2026-12-31 owner request:
 * 「起動したらブラウザの通知許可ポップアップが出るように」).
 *
 * Top-level page only (an embedded iframe cannot prompt — Chrome
 * answers "denied" without ever showing anything, see the
 * embedded-frame notes above) and only while the permission is still
 * "default": granted needs no ask, denied must not be asked again.
 *
 * Browsers may refuse Notification.requestPermission() without a user
 * gesture (it settles "default" immediately without showing anything),
 * so in that case the first real user gesture retries once
 * (pointerdown / keydown / touchstart, capture phase so no handler can
 * swallow it). When the launch prompt WAS actually shown (it took the
 * user time to answer) a dismissal is respected: the gesture fallback
 * is dropped and the normal in-OS card stays for later. After a grant
 * the shared subscription + relay registration tail runs so the
 * device is ready to receive pushes.
 * ------------------------------------------------------------------ */
export function shouldAutoRequestPushPermission(
  embedded: boolean,
  supported: boolean,
  permission: NotificationPermission | string | null | undefined,
): boolean {
  return !embedded && supported && permission === "default";
}

/** Below this many ms a "default" answer means the browser dropped
 *  the call silently (no prompt shown) instead of the user closing
 *  the prompt without choosing. */
const AUTO_REQUEST_BLOCKED_MS = 600;

let autoPushRequestArmed = false;

/** Reset the once-per-load guard (tests / hot reload). */
export function __resetAutoPushRequestForTests(): void {
  autoPushRequestArmed = false;
}

export function autoRequestPushPermissionOnBoot(): void {
  if (autoPushRequestArmed) return;
  let supported = false;
  let embedded = true;
  let permission: NotificationPermission = "denied";
  try {
    supported = pushSupported();
    embedded = pushInEmbeddedFrame();
    permission = Notification.permission;
  } catch {
    return;
  }
  if (!shouldAutoRequestPushPermission(embedded, supported, permission)) return;
  autoPushRequestArmed = true;

  let finished = false;
  let asking = false;
  const gestureEvents = ["pointerdown", "keydown", "touchstart"] as const;
  const dropGestureFallback = () => {
    for (const ev of gestureEvents) {
      window.removeEventListener(ev, onFirstGesture, true);
    }
  };
  const finish = () => {
    finished = true;
    dropGestureFallback();
  };
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  const ask = async (fromGesture: boolean): Promise<void> => {
    if (finished || asking) return;
    if (Notification.permission !== "default") {
      finish();
      return;
    }
    asking = true;
    const startedAt = now();
    let result: NotificationPermission = "default";
    try {
      result = await Notification.requestPermission();
    } catch {
      /* some browsers reject without a gesture; the gesture fallback retries */
    } finally {
      asking = false;
    }
    if (finished) return;
    if (result === "granted") {
      finish();
      notifyChanged();
      try {
        await ensureSubscriptionAndRegister();
      } catch (err) {
        recordPushError("subscribe", errDetail(err));
      }
      return;
    }
    if (result === "denied") {
      finish();
      notifyChanged();
      return;
    }
    // Still "default": a quick answer means the browser dropped the
    // call without showing a prompt (keep the gesture fallback); a
    // slow one means the user closed the prompt (stop asking).
    if (fromGesture || now() - startedAt >= AUTO_REQUEST_BLOCKED_MS) finish();
  };
  function onFirstGesture(): void {
    void ask(true);
  }
  for (const ev of gestureEvents) {
    window.addEventListener(ev, onFirstGesture, { capture: true, passive: true });
  }
  void ask(false);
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
