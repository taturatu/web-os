import { useEffect, useRef, type RefObject } from "react";
import { useWindowManager } from "../wm/WindowManager";
import { APPS, appTitle, appTitleById } from "../apps/registry";
import { SERVICE_BY_ID } from "../apps/services";
import { loadInstalledApps } from "./installedApps";
import { postNotification } from "./notify";
import { getActiveUser } from "./users";
import {
  USERAPP_PREFIX,
  projectById,
  type DevProject,
} from "./devProjects";
import { WEBOS_BRIDGE_NS } from "./devCompose";

/**
 * Parent side of the OS API bridge for Dev Studio user apps.
 *
 * The app side (injected by lib/devCompose.ts) exposes
 * `window.webos` inside the sandboxed iframe and sends requests
 * as postMessage envelopes:
 *   { __webosBridge: "webos-bridge-v1", kind: "request",
 *     id: string, method: string, params: object }
 * The host answers with the same namespace:
 *   { __webosBridge: "webos-bridge-v1", kind: "response",
 *     id, ok: true, result } / { ..., ok: false, error }
 *
 * Security model — the iframe is untrusted, so:
 *  - a message is only handled when `event.source` is EXACTLY
 *    the iframe element's contentWindow the host was bound to;
 *  - the envelope shape, the method name (fixed whitelist) and
 *    every argument are validated before anything runs;
 *  - there is no eval / generic storage access: data reads and
 *    writes are confined to one per-project namespace
 *    (`webos.userapp.data.<projectId>.<key>`, itself inside the
 *    active user's namespaced storage), with a per-key size cap
 *    and a key-count cap;
 *  - openApp can only open apps that exist AND are installed
 *    (built-in / service apps) or registered (user apps);
 *  - toast text and beep parameters are length/range-clamped.
 * Error strings below are developer-facing (they reject the
 * app's Promise), not OS UI text.
 */

export const WEBOS_DATA_PREFIX = "webos.userapp.data.";
export const WEBOS_MAX_VALUE_BYTES = 100 * 1024;
export const WEBOS_MAX_KEYS = 100;
export const WEBOS_MAX_KEY_LENGTH = 128;
const WEBOS_TOAST_MAX = 300;
const KEY_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function dataPrefix(projectId: string): string {
  return `${WEBOS_DATA_PREFIX}${projectId}.`;
}

function validDataKey(key: unknown): key is string {
  return (
    typeof key === "string" &&
    key.length >= 1 &&
    key.length <= WEBOS_MAX_KEY_LENGTH &&
    KEY_RE.test(key)
  );
}

function projectDataKeys(projectId: string): string[] {
  const prefix = dataPrefix(projectId);
  const out: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) out.push(k);
    }
  } catch {
    /* storage unavailable */
  }
  return out;
}

/** Read one value from the project's private namespace (null when absent). */
export function readWebosData(projectId: string, key: string): unknown {
  try {
    const raw = localStorage.getItem(`${dataPrefix(projectId)}${key}`);
    if (raw === null) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/** Write one value into the project's private namespace.
 *  Throws an Error with a developer-facing message on bad keys,
 *  unserializable values, or when a size/count cap is exceeded. */
export function writeWebosData(projectId: string, key: string, value: unknown): void {
  if (!validDataKey(key)) {
    throw new Error(
      "webos.setData: key must be 1-128 chars of letters, digits, . _ - and start with a letter or digit",
    );
  }
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(value);
  } catch {
    serialized = undefined;
  }
  if (typeof serialized !== "string") {
    throw new Error("webos.setData: value is not JSON-serializable");
  }
  const bytes = new TextEncoder().encode(serialized).length;
  if (bytes > WEBOS_MAX_VALUE_BYTES) {
    throw new Error(
      `webos.setData: value too large (${bytes} bytes, max ${WEBOS_MAX_VALUE_BYTES})`,
    );
  }
  const fullKey = `${dataPrefix(projectId)}${key}`;
  let exists = false;
  try {
    exists = localStorage.getItem(fullKey) !== null;
  } catch {
    /* treated as new */
  }
  if (!exists && projectDataKeys(projectId).length >= WEBOS_MAX_KEYS) {
    throw new Error(`webos.setData: too many keys (max ${WEBOS_MAX_KEYS} per app)`);
  }
  try {
    localStorage.setItem(fullKey, serialized);
  } catch {
    throw new Error("webos.setData: storage is full or unavailable");
  }
}

/* ---------------- beep (parent-side WebAudio) ---------------- */

let audioCtx: AudioContext | null = null;
function playBeep(freq: number, ms: number): void {
  const AC =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AC) throw new Error("webos.beep: WebAudio is not available");
  audioCtx = audioCtx ?? new AC();
  void audioCtx.resume().catch(() => {
    /* a rejected resume still lets a scheduled tone try to play */
  });
  const dur = ms / 1000;
  const t = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.12, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function clampNumber(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v)
    ? Math.min(max, Math.max(min, v))
    : fallback;
}

/* ---------------- openApp target resolution ---------------- */

interface OpenTarget {
  appId: string;
  title: string;
  icon: string;
}

function resolveOpenTarget(appId: string): OpenTarget | null {
  if (appId.startsWith(USERAPP_PREFIX)) {
    const p = projectById(appId.slice(USERAPP_PREFIX.length));
    if (!p || !p.installed) return null;
    return { appId, title: p.name, icon: p.icon };
  }
  const builtin = APPS.find((a) => a.id === appId);
  const service = SERVICE_BY_ID[appId];
  if (!builtin && !service) return null;
  if (!loadInstalledApps().includes(appId)) return null;
  if (builtin) return { appId, title: appTitle(builtin), icon: builtin.icon };
  return {
    appId,
    title: appTitleById(service.id, service.title),
    icon: service.icon,
  };
}

/* ---------------- request handling ---------------- */

interface BridgeRequest {
  id: string;
  method: string;
  params: Record<string, unknown>;
}

function parseRequest(data: unknown): BridgeRequest | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.__webosBridge !== WEBOS_BRIDGE_NS || d.kind !== "request") return null;
  if (typeof d.id !== "string" || d.id.length === 0 || d.id.length > 80) return null;
  if (typeof d.method !== "string") return null;
  const params =
    d.params && typeof d.params === "object" && !Array.isArray(d.params)
      ? (d.params as Record<string, unknown>)
      : {};
  return { id: d.id, method: d.method, params };
}

type OpenFn = (appId: string) => OpenTarget | null;

function handleRequest(
  req: BridgeRequest,
  project: DevProject,
  openApp: OpenFn,
): unknown {
  const p = req.params;
  switch (req.method) {
    case "toast": {
      if (typeof p.message !== "string") {
        throw new Error("webos.toast: message must be a string");
      }
      const message = p.message.trim().slice(0, WEBOS_TOAST_MAX);
      if (!message) throw new Error("webos.toast: message is empty");
      postNotification(project.name, message, "");
      return true;
    }
    case "beep": {
      const freq = clampNumber(p.freq, 50, 12000, 880);
      const ms = clampNumber(p.ms, 10, 1000, 150);
      playBeep(freq, ms);
      return true;
    }
    case "getData": {
      const key = p.key;
      if (!validDataKey(key)) {
        throw new Error("webos.getData: invalid key");
      }
      return readWebosData(project.id, key);
    }
    case "setData": {
      const key = p.key;
      if (!validDataKey(key)) {
        throw new Error("webos.setData: invalid key");
      }
      writeWebosData(project.id, key, p.value);
      return true;
    }
    case "getUser": {
      return getActiveUser().name;
    }
    case "openApp": {
      if (typeof p.appId !== "string" || !p.appId) {
        throw new Error("webos.openApp: appId must be a non-empty string");
      }
      const target = openApp(p.appId);
      if (!target) {
        throw new Error(
          `webos.openApp: app not found or not installed: ${p.appId}`,
        );
      }
      return true;
    }
    default:
      throw new Error(`webos: unknown method: ${req.method}`);
  }
}

/**
 * Bind the OS API bridge host to one iframe (a UserAppRunner
 * window, or the Dev Studio preview). `project` may change over
 * time (live editing); the listener always uses the latest one.
 * openApp goes through the window manager: an already-open app
 * is focused, otherwise a new window is opened — the same path
 * the desktop / start menu / phone shell use.
 */
export function useWebosBridgeHost(
  iframeRef: RefObject<HTMLIFrameElement | null>,
  project: DevProject | null,
): void {
  const wm = useWindowManager();
  const projectRef = useRef(project);
  projectRef.current = project;
  const wmRef = useRef(wm);
  wmRef.current = wm;

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const win = iframeRef.current?.contentWindow;
      if (!win || e.source !== win) return;
      const proj = projectRef.current;
      if (!proj) return;
      const req = parseRequest(e.data);
      if (!req) return;
      const openApp: OpenFn = (appId) => {
        const target = resolveOpenTarget(appId);
        if (!target) return null;
        const mgr = wmRef.current;
        const existing = [...mgr.windows]
          .filter((w) => w.appId === target.appId)
          .sort((a, b) => b.z - a.z)[0];
        if (existing) mgr.focusWindow(existing.id);
        else mgr.openWindow(target.appId, target.title, target.icon);
        return target;
      };
      let response: Record<string, unknown>;
      try {
        const result = handleRequest(req, proj, openApp);
        response = {
          __webosBridge: WEBOS_BRIDGE_NS,
          kind: "response",
          id: req.id,
          ok: true,
          result: result ?? null,
        };
      } catch (err) {
        response = {
          __webosBridge: WEBOS_BRIDGE_NS,
          kind: "response",
          id: req.id,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
      try {
        win.postMessage(response, "*");
      } catch {
        /* the app window is gone */
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [iframeRef]);
}
