import { modeStorageKey } from "./chromebookMode";

/**
 * Workspace session restore (Wave 8, 2026-12-13): persist the
 * window manager's layout so a reload lands back on the same
 * desktop — open apps, positions, sizes, z-order, minimized and
 * maximized state, desk assignment, pin and opacity.
 *
 * Storage: localStorage key "webos.session.windows.v1" through
 * the users-patched localStorage, i.e. namespaced per user like
 * every other app store, and additionally passed through
 * modeStorageKey so the Chromebook-mode profile keeps its own
 * layout (the same treatment lib/notify and the desk store get).
 * The guest profile is never written or read here — the callers
 * (components/Desktop) gate on lib/users isGuestSession().
 *
 * The data is a snapshot, not a journal: Desktop debounces saves
 * on every window change. Anything malformed is dropped entry by
 * entry (and wholesale when the blob is not an array), so a
 * corrupt save can never wedge the boot — the desktop simply
 * starts empty, exactly like before this feature existed.
 */

export interface SavedWindow {
  appId: string;
  title: string;
  icon: string;
  x: number;
  y: number;
  width: number;
  height: number;
  z: number;
  minimized: boolean;
  maximized: boolean;
  prevRect: { x: number; y: number; width: number; height: number } | null;
  snapPrev: { x: number; y: number; width: number; height: number } | null;
  deskId?: string;
  pinned?: boolean;
  opacity?: number;
}

export const SESSION_WINDOWS_KEY = "webos.session.windows.v1";
const MAX_WINDOWS = 40;

export function sessionWindowsStorageKey(): string {
  return modeStorageKey(SESSION_WINDOWS_KEY);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function validRect(v: unknown): { x: number; y: number; width: number; height: number } | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  if (!isFiniteNumber(r.x) || !isFiniteNumber(r.y) || !isFiniteNumber(r.width) || !isFiniteNumber(r.height)) {
    return null;
  }
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}

function validSavedWindow(v: unknown): SavedWindow | null {
  if (!v || typeof v !== "object") return null;
  const w = v as Record<string, unknown>;
  if (typeof w.appId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(w.appId)) return null;
  if (!isFiniteNumber(w.x) || !isFiniteNumber(w.y) || !isFiniteNumber(w.width) || !isFiniteNumber(w.height)) {
    return null;
  }
  if (w.width < 100 || w.height < 80) return null;
  const out: SavedWindow = {
    appId: w.appId,
    title: typeof w.title === "string" ? w.title.slice(0, 120) : w.appId,
    icon: typeof w.icon === "string" ? w.icon.slice(0, 16) : "app-window",
    x: w.x,
    y: w.y,
    width: w.width,
    height: w.height,
    z: isFiniteNumber(w.z) ? w.z : 10,
    minimized: w.minimized === true,
    maximized: w.maximized === true,
    prevRect: validRect(w.prevRect),
    snapPrev: validRect(w.snapPrev),
  };
  if (typeof w.deskId === "string" && w.deskId.length <= 32) out.deskId = w.deskId;
  if (w.pinned === true) out.pinned = true;
  if (isFiniteNumber(w.opacity)) out.opacity = Math.min(1, Math.max(0.5, w.opacity));
  return out;
}

/** Load and validate the saved layout. Never throws; a missing or
 *  broken save reads as an empty list (plain boot). */
export function loadSavedWindows(): SavedWindow[] {
  try {
    const raw = localStorage.getItem(sessionWindowsStorageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(validSavedWindow)
      .filter((w): w is SavedWindow => w !== null)
      .slice(0, MAX_WINDOWS);
  } catch {
    return [];
  }
}

/** Persist the layout (already-serializable window snapshots).
 *  An empty list erases the save, so closing every window means
 *  the next boot starts clean. */
export function saveWindows(windows: SavedWindow[]): void {
  try {
    if (windows.length === 0) {
      localStorage.removeItem(sessionWindowsStorageKey());
    } else {
      localStorage.setItem(
        sessionWindowsStorageKey(),
        JSON.stringify(windows.slice(0, MAX_WINDOWS)),
      );
    }
  } catch {
    /* storage full/blocked: the session simply will not restore */
  }
}

/** Erase the saved layout (Settings entry). */
export function clearSavedWindows(): void {
  try {
    localStorage.removeItem(sessionWindowsStorageKey());
  } catch {
    /* ignore */
  }
}
