/**
 * Shared File System Access directory handle, persisted in IndexedDB.
 *
 * The File Manager lets the user pick a real local folder (read/write).
 * That FileSystemDirectoryHandle is the Web OS "save here" folder: the
 * Browser downloads into it directly instead of Chrome's default Downloads
 * folder. Handles cannot go in localStorage, but they survive structured
 * clone, so they live in IndexedDB (db "webos-fs" — deliberately separate
 * from the v86 snapshot db "webos-v86").
 *
 * Permission note: a persisted handle comes back with permission "prompt"
 * after a browser restart. queryPermission() is always safe, but
 * requestPermission() only succeeds from a user gesture — callers that run
 * inside a click handler may pass { request: true }.
 */

const IDB_DB = "webos-fs";
const IDB_STORE = "handles";
const KEY_DOWNLOAD_DIR = "downloadDir";

export const fsAccessSupported =
  typeof window !== "undefined" && "showDirectoryPicker" in window;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
    });
  } finally {
    db.close();
  }
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  try {
    return await new Promise<T | null>((resolve, reject) => {
      const req = db.transaction(IDB_STORE, "readonly").objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB read failed"));
    });
  } finally {
    db.close();
  }
}

/** Persist the shared download directory (called by File Manager and by the Browser's "choose folder" button). */
export async function saveDownloadDirHandle(dir: FileSystemDirectoryHandle): Promise<void> {
  await idbSet(KEY_DOWNLOAD_DIR, dir);
}

/** Load the shared download directory, or null when none was ever picked. */
export async function loadDownloadDirHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const h = await idbGet<FileSystemDirectoryHandle>(KEY_DOWNLOAD_DIR);
    return h && h.kind === "directory" ? h : null;
  } catch {
    return null;
  }
}

/**
 * Make sure we may write into `dir`. With request=false this only reports
 * the current state (safe anywhere); with request=true it may show the
 * browser permission prompt (needs a user gesture).
 */
export async function ensureDirWritePermission(
  dir: FileSystemDirectoryHandle,
  request: boolean,
): Promise<boolean> {
  const opts = { mode: "readwrite" } as const;
  const handle = dir as unknown as FileSystemHandle;
  try {
    if ((await handle.queryPermission(opts)) === "granted") return true;
    if (!request) return false;
    return (await handle.requestPermission(opts)) === "granted";
  } catch {
    return false;
  }
}

export type DownloadDirPermissionState = "granted" | "prompt" | "denied";

export interface DownloadDirInfo {
  name: string;
  state: DownloadDirPermissionState;
}

/**
 * Current state of the shared download folder, or null when no
 * folder was ever picked (or the File System Access API is
 * unavailable). Never prompts — safe to poll (C-1 reconnect card).
 */
export async function downloadDirInfo(): Promise<DownloadDirInfo | null> {
  if (!fsAccessSupported) return null;
  const dir = await loadDownloadDirHandle();
  if (!dir) return null;
  try {
    const handle = dir as unknown as FileSystemHandle;
    const state = (await handle.queryPermission({
      mode: "readwrite",
    })) as DownloadDirPermissionState;
    return { name: dir.name, state };
  } catch {
    return null;
  }
}

/**
 * Reconnect the shared download folder after a browser restart:
 * the persisted handle comes back as "prompt", and only a user
 * gesture can raise it back to "granted" (the shell's reconnect
 * card calls this from its button's click handler). Returns true
 * when writes are allowed afterwards.
 */
export async function reconnectDownloadDir(): Promise<boolean> {
  const dir = await loadDownloadDirHandle();
  if (!dir) return false;
  return ensureDirWritePermission(dir, true);
}

/** Open the folder picker (read/write), persist the choice as the shared download dir, and return it. Throws AbortError on cancel. */
export async function pickAndSaveDownloadDir(): Promise<FileSystemDirectoryHandle> {
  const dir = await window.showDirectoryPicker({ mode: "readwrite" });
  await saveDownloadDirHandle(dir);
  return dir;
}

/** Write (create/overwrite) `filename` inside `dir` with the Blob's contents. */
export async function writeBlobToDir(
  dir: FileSystemDirectoryHandle,
  filename: string,
  blob: Blob,
): Promise<void> {
  const fh = await dir.getFileHandle(filename, { create: true });
  const writable = await fh.createWritable();
  try {
    await writable.write(blob);
    await writable.close();
  } catch (err) {
    try { await writable.abort(); } catch { /* ignore */ }
    throw err;
  }
}

/**
 * Open a writable stream for `filename` inside `dir` (create/overwrite).
 * The caller streams chunks in and must close() on success or abort()
 * on failure — used by the streaming download pipeline (dl-stream1) so
 * arbitrarily large files never sit in memory as a Blob.
 */
export async function openDirWritable(
  dir: FileSystemDirectoryHandle,
  filename: string,
): Promise<FileSystemWritableFileStream> {
  const fh = await dir.getFileHandle(filename, { create: true });
  return fh.createWritable();
}

/** Best-effort removal of a (partial) file inside `dir`. */
export async function removeDirEntry(
  dir: FileSystemDirectoryHandle,
  filename: string,
): Promise<void> {
  try {
    await dir.removeEntry(filename);
  } catch {
    /* already gone — nothing to clean up */
  }
}
