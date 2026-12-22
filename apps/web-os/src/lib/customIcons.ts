import { useEffect, useState } from "react";
import { namespacedKey } from "./users";

/**
 * カスタムアイコン (owner request 2026-12-16): the user can put
 * their own image on any app's icon.
 *
 * Storage is a per-user map (`webos.customIcons.v1`, inside the
 * per-user localStorage namespace like every other desktop pref —
 * see lib/desktopVisibility) of appId → data URL. The image is
 * centre-cropped to a square and downscaled to 256px before it is
 * stored, so a handful of customised icons stays well inside the
 * localStorage quota. Like the other desktop prefs (hidden apps,
 * pin board) the map is device-local: cloud sync only carries the
 * profile + OsSettings (lib/cloudSync), so custom icons do not
 * ride it — the same treatment those prefs get.
 *
 * Rendering goes through components/AppIcon, which checks this
 * map before every other icon rule, so a custom image wins on
 * every surface that draws an AppIcon (desktop, dock / taskbar,
 * Start, Store, Spotlight, window chrome, phone shell).
 */

const KEY = "webos.customIcons.v1";

/** Stored icon edge length: icons render at ≤96px, so 256px keeps
 *  them crisp on retina without wasting quota. */
export const ICON_STORE_SIZE = 256;
/** PNG is preferred (transparency survives); past this length the
 *  image is re-encoded as JPEG to protect the storage quota. */
const PNG_MAX_LENGTH = 120_000;

export type CustomIconMap = Record<string, string>;

const listeners = new Set<() => void>();
function notify(): void {
  listeners.forEach((fn) => fn());
}

export function loadCustomIcons(): CustomIconMap {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: CustomIconMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string" && v.startsWith("data:image/")) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function save(map: CustomIconMap): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    return false;
  }
  notify();
  return true;
}

/** Set (or replace) the custom icon for one app. Returns false
 *  when the write failed (storage quota) so the caller can tell
 *  the user instead of silently dropping the pick. */
export function setCustomIcon(appId: string, dataUrl: string): boolean {
  return save({ ...loadCustomIcons(), [appId]: dataUrl });
}

export function clearCustomIcon(appId: string): void {
  const map = loadCustomIcons();
  if (!(appId in map)) return;
  delete map[appId];
  save(map);
}

export function clearAllCustomIcons(): void {
  save({});
}

export function useCustomIcons(): CustomIconMap {
  const [map, setMap] = useState<CustomIconMap>(() => loadCustomIcons());
  useEffect(() => {
    const fn = () => setMap(loadCustomIcons());
    listeners.add(fn);
    const onStorage = (e: StorageEvent) => {
      if (e.key === namespacedKey(KEY)) fn();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(fn);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return map;
}

/**
 * Turn an image blob into the stored icon form: centre-crop to a
 * square (the icon tile's shape), downscale to ICON_STORE_SIZE,
 * PNG when the result is small enough, JPEG (on white, so
 * transparent artwork does not turn black) when it is not.
 */
export async function processIconImage(source: Blob): Promise<string> {
  const bmp = await createImageBitmap(source);
  try {
    const side = Math.min(bmp.width, bmp.height);
    if (side <= 0) throw new Error("empty image");
    const sx = Math.floor((bmp.width - side) / 2);
    const sy = Math.floor((bmp.height - side) / 2);
    const canvas = document.createElement("canvas");
    canvas.width = ICON_STORE_SIZE;
    canvas.height = ICON_STORE_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas unavailable");
    ctx.drawImage(bmp, sx, sy, side, side, 0, 0, ICON_STORE_SIZE, ICON_STORE_SIZE);
    const png = canvas.toDataURL("image/png");
    if (png.length <= PNG_MAX_LENGTH) return png;
    const flat = document.createElement("canvas");
    flat.width = ICON_STORE_SIZE;
    flat.height = ICON_STORE_SIZE;
    const fctx = flat.getContext("2d");
    if (!fctx) return png;
    fctx.fillStyle = "#ffffff";
    fctx.fillRect(0, 0, ICON_STORE_SIZE, ICON_STORE_SIZE);
    fctx.drawImage(canvas, 0, 0);
    return flat.toDataURL("image/jpeg", 0.87);
  } finally {
    bmp.close();
  }
}

/* ---------- picker request store (mirrors components/PinMenu) -- */

let pickerAppId: string | null = null;
const pickerListeners = new Set<() => void>();

function emitPicker(): void {
  pickerListeners.forEach((fn) => fn());
}

/** Open the icon picker for one app. Any surface with an app
 *  context menu calls this; the single host
 *  (components/CustomIconPicker) renders the dialog. */
export function requestIconPicker(appId: string): void {
  pickerAppId = appId;
  emitPicker();
}

export function closeIconPicker(): void {
  if (pickerAppId === null) return;
  pickerAppId = null;
  emitPicker();
}

export function useIconPickerAppId(): string | null {
  const [id, setId] = useState<string | null>(() => pickerAppId);
  useEffect(() => {
    const fn = () => setId(pickerAppId);
    pickerListeners.add(fn);
    return () => {
      pickerListeners.delete(fn);
    };
  }, []);
  return id;
}
