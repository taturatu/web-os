import { useEffect, useRef, useState } from "react";
import { vfsGet, type VFile } from "./vfs";
import { appIdForVfsKind, vfsFileKind, type VfsFileKind } from "./vfsDrop";
import { postNotification } from "./notify";
import { t } from "./i18n";
import "./i18n/wave8";

/**
 * File association / "open with" (Wave 8): opening a VFS file
 * (double-click in the 仮想ファイル app) launches the app that
 * matches its kind — .md → Markdown, images → image viewer,
 * text → Notepad — with the file already loaded.
 *
 * The hand-off follows the OS's existing patterns:
 * - The request is stashed in sessionStorage (the same style as
 *   lib/deepLink and the mode-preset hand-off in lib/modes), so
 *   it survives the target app being opened by the window
 *   manager a moment later, and is consumed exactly once.
 * - A window event (`webos:open-with`) carries the request live:
 *   the Desktop listens and opens the target window; a target
 *   app that is ALREADY open listens too and loads the file
 *   immediately (useOpenWith below).
 * - The file itself is never copied into the stash — only its
 *   VFS id. The receiver resolves it through vfsGet, so vault
 *   sealing / locking applies exactly as everywhere else: a
 *   locked file surfaces a notification and never leaks content.
 */

export const OPEN_WITH_EVENT = "webos:open-with";
/** The Desktop listens for this to raise / open a window. */
export const OPEN_APP_EVENT = "webos:open-app";

/* ---------------- User default-app overrides (B-2) ----------------
 *
 * The built-in kind → app table (lib/vfsDrop appIdForVfsKind) is
 * the fallback; the user can pin a different app per kind in
 * Settings ("既定のアプリ"). Only kinds with a real receiver are
 * offered. Stored under its own key; the built-in table and the
 * hand-off keys keep their names and shapes.
 */

const PREFS_KEY = "webos.openWithPrefs.v1";

export type OpenWithPrefs = Partial<Record<VfsFileKind, string>>;

/** Apps that actually receive each kind (their useOpenWith
 *  accept lists), offered as choices in Settings. */
export const OPEN_WITH_CANDIDATES: Record<VfsFileKind, string[]> = {
  image: ["imgview"],
  markdown: ["markdown", "notepad"],
  text: ["notepad", "markdown"],
  other: [],
};

const prefsListeners = new Set<() => void>();

export function loadOpenWithPrefs(): OpenWithPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const out: OpenWithPrefs = {};
      for (const kind of ["image", "markdown", "text"] as VfsFileKind[]) {
        const v = parsed[kind];
        if (typeof v === "string" && OPEN_WITH_CANDIDATES[kind].includes(v)) {
          out[kind] = v;
        }
      }
      return out;
    }
  } catch {
    /* ignore */
  }
  return {};
}

export function setOpenWithPref(kind: VfsFileKind, appId: string | null): void {
  const next = { ...loadOpenWithPrefs() };
  if (appId) next[kind] = appId;
  else delete next[kind];
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  prefsListeners.forEach((fn) => fn());
}

export function useOpenWithPrefs(): OpenWithPrefs {
  const [prefs, setPrefs] = useState<OpenWithPrefs>(() => loadOpenWithPrefs());
  useEffect(() => {
    const fn = () => setPrefs(loadOpenWithPrefs());
    prefsListeners.add(fn);
    return () => {
      prefsListeners.delete(fn);
    };
  }, []);
  return prefs;
}

/** The app a kind opens in: the user's pin wins over the
 *  built-in table. */
export function resolveAppIdForKind(kind: VfsFileKind): string | null {
  return loadOpenWithPrefs()[kind] ?? appIdForVfsKind(kind);
}

const PENDING_KEY = "webos.openWith.v1";
const MAX_AGE_MS = 60_000;

interface PendingOpen {
  appId: string;
  fileId: string;
  at: number;
}

function stashPending(p: PendingOpen): void {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable: a live listener may still catch it */
  }
}

/** Take (consume) the pending open request for `appId`, if any
 *  and still fresh. Returns the VFS file id or null. */
export function takePendingOpen(appId: string): string | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PendingOpen;
    if (p.appId !== appId || typeof p.fileId !== "string") return null;
    sessionStorage.removeItem(PENDING_KEY);
    if (Date.now() - p.at > MAX_AGE_MS) return null;
    return p.fileId;
  } catch {
    return null;
  }
}

/** Ask the shell to open app `appId` (window manager listens). */
export function requestOpenApp(appId: string): void {
  window.dispatchEvent(new CustomEvent(OPEN_APP_EVENT, { detail: { appId } }));
}

/**
 * Open a VFS file in its associated app. Resolves the record
 * first so failures are reported HERE (missing file, vault
 * locked, no associated app) instead of opening an empty app.
 */
export async function openVfsFile(fileId: string): Promise<void> {
  let file: VFile | null = null;
  try {
    file = (await vfsGet(fileId)) ?? null;
  } catch {
    file = null;
  }
  if (!file) return;
  if (file.locked) {
    postNotification("Web OS", t("暗号化がロックされているためファイルを開けません"), file.name);
    return;
  }
  const appId = resolveAppIdForKind(vfsFileKind(file));
  if (!appId) {
    postNotification("Web OS", t("対応するアプリがありません"), file.name);
    return;
  }
  stashPending({ appId, fileId, at: Date.now() });
  window.dispatchEvent(
    new CustomEvent(OPEN_WITH_EVENT, { detail: { appId, fileId } }),
  );
  requestOpenApp(appId);
}

/**
 * Receiver hook for associated apps. Spread nothing — just call
 * it near the top of the app: on mount it consumes a pending
 * hand-off for this app, and while mounted it reacts live to
 * open-with requests aimed at this app. `accept` lists the file
 * kinds the app can actually load; anything else is ignored.
 * The handler receives the fully resolved (decrypted) VFile.
 */
export function useOpenWith(
  appId: string,
  accept: VfsFileKind[],
  onFile: (file: VFile, kind: VfsFileKind) => void,
): void {
  const acceptRef = useRef(accept);
  acceptRef.current = accept;
  const onFileRef = useRef(onFile);
  onFileRef.current = onFile;

  useEffect(() => {
    let alive = true;
    const deliver = async (fileId: string) => {
      try {
        const file = await vfsGet(fileId);
        if (!alive || !file) return;
        if (file.locked) {
          postNotification(
            "Web OS",
            t("暗号化がロックされているためファイルを開けません"),
            file.name,
          );
          return;
        }
        const kind = vfsFileKind(file);
        if (!acceptRef.current.includes(kind)) return;
        onFileRef.current(file, kind);
      } catch {
        /* unreadable file: nothing opens, same as a failed list */
      }
    };
    const pending = takePendingOpen(appId);
    if (pending) void deliver(pending);
    const onEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ appId?: string; fileId?: string }>).detail;
      if (!detail || detail.appId !== appId || typeof detail.fileId !== "string") return;
      // Consume the stash too, so a later remount does not
      // re-deliver the file this live event already handled.
      takePendingOpen(appId);
      void deliver(detail.fileId);
    };
    window.addEventListener(OPEN_WITH_EVENT, onEvent);
    return () => {
      alive = false;
      window.removeEventListener(OPEN_WITH_EVENT, onEvent);
    };
  }, [appId]);
}
