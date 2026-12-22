import { useEffect, useRef } from "react";
import {
  ensureDirWritePermission,
  fsAccessSupported,
  loadDownloadDirHandle,
} from "./fsHandles";
import { requestOpenApp } from "./openWith";
import { postNotification } from "./notify";
import { queueLinuxUpload } from "./linuxBridge";
import { t } from "./i18n";
import "./i18n/wave9";

/**
 * Shared local-folder layer (Wave 9): the folder the File Manager
 * mounts through the File System Access API (its directory handle
 * is persisted in IndexedDB by lib/fsHandles as the shared
 * "downloadDir") becomes readable/writable from ANY app through
 * this module, instead of only from inside the File Manager.
 *
 * Rules:
 * - Files are never copied into the VFS. Receivers get the real
 *   File (a Blob) read through the handle, in memory only.
 * - Permission follows the existing fsHandles pattern:
 *   queryPermission anywhere, requestPermission only from a user
 *   gesture (callers pass { request: true } from click handlers).
 * - Opening a file in another app mirrors lib/openWith (Wave 8):
 *   a sessionStorage stash consumed exactly once + a live window
 *   event, and only the folder-relative PATH travels — never the
 *   handle or the content. The receiver resolves the path back
 *   through this module (useOpenLocal below).
 */

export { fsAccessSupported };

export type LocalFileKind = "text" | "markdown" | "image" | "other";

export interface LocalEntry {
  /** Folder-relative path, "/" separated ("" never occurs). */
  path: string;
  name: string;
  kind: "file" | "directory";
  depth: number;
  size?: number;
  lastModified?: number;
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i;
const MD_EXT = /\.(md|markdown)$/i;
const TEXT_EXT =
  /\.(txt|md|markdown|json|csv|log|xml|html|css|js|mjs|ts|tsx|jsx|yml|yaml|toml|ini|sh|py|rb|go|rs|c|h|cpp|java)$/i;

/** Classify a mounted-folder file by name, mirroring
 *  lib/vfsDrop's vfsFileKind (image → markdown → text). */
export function localFileKind(name: string): LocalFileKind {
  if (IMAGE_EXT.test(name)) return "image";
  if (MD_EXT.test(name)) return "markdown";
  if (TEXT_EXT.test(name)) return "text";
  return "other";
}

/** The app a local file kind opens in. Text goes to the code
 *  editor (it edits and saves back through the handle); the
 *  other mappings match lib/vfsDrop's appIdForVfsKind. */
export function appIdForLocalKind(kind: LocalFileKind): string | null {
  switch (kind) {
    case "image":
      return "imgview";
    case "markdown":
      return "markdown";
    case "text":
      return "codeeditor";
    default:
      return null;
  }
}

/** The mounted (shared) directory handle, or null when no folder
 *  was ever picked. Handle persistence itself is lib/fsHandles'. */
export async function loadMountedDir(): Promise<FileSystemDirectoryHandle | null> {
  return loadDownloadDirHandle();
}

/**
 * Permission state of the mounted folder. With request=false this
 * only reports (safe anywhere); with request=true it may show the
 * browser prompt and therefore needs a user gesture. Returns
 * "none" when no folder is mounted.
 */
export async function mountedPermission(
  request: boolean,
): Promise<"none" | "granted" | "denied"> {
  const dir = await loadDownloadDirHandle();
  if (!dir) return "none";
  return (await ensureDirWritePermission(dir, request)) ? "granted" : "denied";
}

const MAX_ENTRIES = 600;
const MAX_DEPTH = 4;

async function collectInto(
  dir: FileSystemDirectoryHandle,
  prefix: string,
  depth: number,
  out: LocalEntry[],
): Promise<void> {
  if (out.length >= MAX_ENTRIES) return;
  const entries: Array<[string, FileSystemHandle]> = [];
  for await (const entry of dir.entries()) entries.push(entry);
  entries.sort((a, b) => {
    if (a[1].kind !== b[1].kind) return a[1].kind === "directory" ? -1 : 1;
    return a[0].localeCompare(b[0]);
  });
  for (const [name, handle] of entries) {
    if (out.length >= MAX_ENTRIES) return;
    const path = prefix ? `${prefix}/${name}` : name;
    if (handle.kind === "directory") {
      const dh = handle as unknown as FileSystemDirectoryHandle;
      out.push({ path, name, kind: "directory", depth });
      if (depth < MAX_DEPTH) await collectInto(dh, path, depth + 1, out);
    } else {
      const fh = handle as unknown as FileSystemFileHandle;
      let size: number | undefined;
      let lastModified: number | undefined;
      try {
        const f = await fh.getFile();
        size = f.size;
        lastModified = f.lastModified;
      } catch {
        /* metadata is best-effort */
      }
      out.push({ path, name, kind: "file", depth, size, lastModified });
    }
  }
}

/** Recursive listing of the mounted folder (directories first,
 *  depth-capped like the File Manager's own tree). Throws when no
 *  folder is mounted or permission is not granted. */
export async function listLocalEntries(): Promise<LocalEntry[]> {
  const dir = await loadDownloadDirHandle();
  if (!dir) throw new Error("no mounted folder");
  if (!(await ensureDirWritePermission(dir, false))) {
    throw new Error("permission not granted");
  }
  const out: LocalEntry[] = [];
  await collectInto(dir, "", 0, out);
  return out;
}

async function resolveFileHandle(
  dir: FileSystemDirectoryHandle,
  path: string,
): Promise<FileSystemFileHandle> {
  const parts = path.split("/").filter((p) => p.length > 0);
  if (parts.length === 0) throw new Error("empty path");
  let cur = dir;
  for (let i = 0; i < parts.length - 1; i++) {
    cur = await cur.getDirectoryHandle(parts[i]);
  }
  return cur.getFileHandle(parts[parts.length - 1]);
}

/**
 * Read one mounted file as a File (Blob) through its handle —
 * nothing is copied into the VFS. `request` may be true only from
 * a user gesture; it re-asks the folder permission when needed.
 */
export async function readLocalFile(
  path: string,
  request = false,
): Promise<File> {
  const dir = await loadDownloadDirHandle();
  if (!dir) throw new Error("no mounted folder");
  if (!(await ensureDirWritePermission(dir, request))) {
    throw new Error("permission not granted");
  }
  const fh = await resolveFileHandle(dir, path);
  return fh.getFile();
}

/** Read one mounted file as text. */
export async function readLocalText(path: string, request = false): Promise<string> {
  const file = await readLocalFile(path, request);
  return file.text();
}

/**
 * Write text back into a mounted file (create/overwrite through
 * the handle). Permission is re-requested when `request` is true
 * (user gesture) — the save buttons in the editor apps call it
 * from their click handlers.
 */
export async function writeLocalText(
  path: string,
  text: string,
  request = true,
): Promise<void> {
  const dir = await loadDownloadDirHandle();
  if (!dir) throw new Error("no mounted folder");
  if (!(await ensureDirWritePermission(dir, request))) {
    throw new Error("permission not granted");
  }
  const parts = path.split("/").filter((p) => p.length > 0);
  if (parts.length === 0) throw new Error("empty path");
  let cur = dir;
  for (let i = 0; i < parts.length - 1; i++) {
    cur = await cur.getDirectoryHandle(parts[i]);
  }
  const fh = await cur.getFileHandle(parts[parts.length - 1], { create: true });
  const writable = await fh.createWritable();
  try {
    await writable.write(text);
    await writable.close();
  } catch (err) {
    try {
      await writable.abort();
    } catch {
      /* ignore */
    }
    throw err;
  }
}

/* ---------- open-with hand-off (mirrors lib/openWith) ---------- */

export const OPEN_LOCAL_EVENT = "webos:open-local";
const PENDING_KEY = "webos.openLocal.v1";
const MAX_AGE_MS = 60_000;

interface PendingLocalOpen {
  appId: string;
  path: string;
  at: number;
}

function stashPending(p: PendingLocalOpen): void {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable: a live listener may still catch it */
  }
}

function takePendingLocal(appId: string): string | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PendingLocalOpen;
    if (p.appId !== appId || typeof p.path !== "string") return null;
    sessionStorage.removeItem(PENDING_KEY);
    if (Date.now() - p.at > MAX_AGE_MS) return null;
    return p.path;
  } catch {
    return null;
  }
}

/**
 * Open a mounted-folder file in its associated app. The caller
 * should already have secured read permission from its click
 * handler (mountedPermission(true)); failures are reported here
 * as notifications instead of opening an empty app.
 */
export async function openLocalFile(path: string): Promise<void> {
  const name = path.split("/").pop() ?? path;
  const appId = appIdForLocalKind(localFileKind(name));
  if (!appId) {
    postNotification("Web OS", t("対応するアプリがありません"), name);
    return;
  }
  if ((await mountedPermission(false)) !== "granted") {
    postNotification("Web OS", t("ローカルフォルダの権限が許可されませんでした"), name);
    return;
  }
  stashPending({ appId, path, at: Date.now() });
  window.dispatchEvent(
    new CustomEvent(OPEN_LOCAL_EVENT, { detail: { appId, path } }),
  );
  requestOpenApp(appId);
}

export interface LocalOpenFile {
  path: string;
  name: string;
  kind: LocalFileKind;
  /** The real file, read through the handle (in memory only). */
  file: File;
}

/**
 * Receiver hook for apps that can open mounted-folder files —
 * the local counterpart of lib/openWith's useOpenWith. On mount
 * it consumes a pending hand-off for this app; while mounted it
 * reacts live to open-local requests aimed at this app. The
 * handler receives the file already read through the handle.
 */
export function useOpenLocal(
  appId: string,
  accept: LocalFileKind[],
  onFile: (f: LocalOpenFile) => void,
): void {
  const acceptRef = useRef(accept);
  acceptRef.current = accept;
  const onFileRef = useRef(onFile);
  onFileRef.current = onFile;

  useEffect(() => {
    let alive = true;
    const deliver = async (path: string) => {
      const name = path.split("/").pop() ?? path;
      const kind = localFileKind(name);
      if (!acceptRef.current.includes(kind)) return;
      try {
        const file = await readLocalFile(path);
        if (!alive) return;
        onFileRef.current({ path, name, kind, file });
      } catch {
        if (alive) {
          postNotification("Web OS", t("ローカルファイルを開けませんでした"), name);
        }
      }
    };
    const pending = takePendingLocal(appId);
    if (pending) void deliver(pending);
    const onEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ appId?: string; path?: string }>).detail;
      if (!detail || detail.appId !== appId || typeof detail.path !== "string") return;
      takePendingLocal(appId);
      void deliver(detail.path);
    };
    window.addEventListener(OPEN_LOCAL_EVENT, onEvent);
    return () => {
      alive = false;
      window.removeEventListener(OPEN_LOCAL_EVENT, onEvent);
    };
  }, [appId]);
}

/* ---------- Linux bridge ---------- */

export const LINUX_UPLOAD_MAX_BYTES = 32 * 1024 * 1024;

/**
 * Send one mounted file to the Linux guest's ~/Downloads through
 * the existing upload channel (lib/linuxBridge queue). The Linux
 * app is raised/opened so the queued upload can flush once its
 * channel is up and the guest has booted; when Linux is already
 * running it flushes immediately. One-way transfer, like the
 * Linux app's own drag & drop — there is no shared directory.
 */
export async function sendLocalFileToLinux(path: string): Promise<void> {
  const name = path.split("/").pop() ?? path;
  let file: File;
  try {
    file = await readLocalFile(path);
  } catch (e) {
    postNotification(
      "Web OS",
      t("ローカルファイルの読み取りに失敗しました: {msg}", {
        msg: e instanceof Error ? e.message : String(e),
      }),
      name,
    );
    return;
  }
  if (file.size > LINUX_UPLOAD_MAX_BYTES) {
    postNotification("Web OS", t("ファイルが大きすぎてLinuxへ送れません（上限32MB）"), name);
    return;
  }
  queueLinuxUpload(name, await file.arrayBuffer());
  requestOpenApp("linux");
  postNotification("Web OS", t("「{name}」をLinuxのDownloadsへ送ります", { name }), name);
}
