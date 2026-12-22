import { getActiveUserId } from "./users";

/**
 * Virtual file system backed by IndexedDB, one database per user
 * (`webos-vfs-<userId>`), so files are separated between users just like
 * localStorage data. Files are text-oriented (the 仮想ファイル / ゴミ箱 /
 * ZIPツール apps share this store); browser downloads mirrored in by
 * lib/download may instead hold a base64 binary payload (see `encoding`).
 *
 * The trash lives in the same per-user database (its own "trash" store),
 * NOT in localStorage: localStorage's ~5MB origin quota made trash moves
 * fail silently once storage filled up, and because the old code deleted
 * the original first, a failed trash write meant the file was gone for
 * good. In IndexedDB the move is a single transaction across both
 * stores — it either completes fully or aborts with the original file
 * untouched — and the quota is orders of magnitude larger.
 */
export interface VFile {
  id: string;
  name: string;
  folder: string;
  content: string;
  updatedAt: number;
  /**
   * "base64" when `content` holds a base64-encoded binary payload
   * (browser downloads mirrored into the VFS — see lib/download).
   * Absent means `content` is plain text, as created by the
   * 仮想ファイル / ZIPツール apps.
   */
  encoding?: "base64";
  /** MIME type of a binary payload (preview / export); absent for text. */
  mime?: string;
}

const FILES_STORE = "files";
const TRASH_STORE = "trash";
const DB_VERSION = 2;

function dbName(): string {
  return `webos-vfs-${getActiveUserId()}`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName(), DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FILES_STORE)) {
        db.createObjectStore(FILES_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(TRASH_STORE)) {
        db.createObjectStore(TRASH_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(
  store: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const req = run(t.objectStore(store));
        req.onsuccess = () => {
          db.close();
          resolve(req.result);
        };
        req.onerror = () => {
          db.close();
          reject(req.error);
        };
      }),
  );
}

export async function vfsList(): Promise<VFile[]> {
  const all = await tx<VFile[]>(FILES_STORE, "readonly", (s) => s.getAll() as IDBRequest<VFile[]>);
  return all.sort((a, b) => a.folder.localeCompare(b.folder) || a.name.localeCompare(b.name));
}

export async function vfsPut(file: VFile): Promise<void> {
  await tx(FILES_STORE, "readwrite", (s) => s.put(file));
}

export async function vfsGet(id: string): Promise<VFile | undefined> {
  return tx<VFile | undefined>(FILES_STORE, "readonly", (s) => s.get(id) as IDBRequest<VFile | undefined>);
}

export async function vfsDelete(id: string): Promise<void> {
  await tx(FILES_STORE, "readwrite", (s) => s.delete(id));
}

export function newFileId(): string {
  return `f-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

/* ---------- binary payloads (downloaded files stored as base64) ---------- */

type StoredPayload = { content: string; encoding?: "base64"; mime?: string };

/** Decoded byte size of a stored file (base64 content counts decoded). */
export function vfsFileSize(f: StoredPayload): number {
  if (f.encoding === "base64") {
    const pad = f.content.endsWith("==") ? 2 : f.content.endsWith("=") ? 1 : 0;
    return Math.max(0, Math.floor((f.content.length * 3) / 4) - pad);
  }
  return new Blob([f.content]).size;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** The file's payload as raw bytes (decodes base64 content). */
export function vfsFileBytes(f: StoredPayload): Uint8Array {
  if (f.encoding === "base64") return base64ToBytes(f.content);
  return new TextEncoder().encode(f.content);
}

/** The file as a Blob with its real MIME type (for preview / export). */
export function vfsFileBlob(f: StoredPayload): Blob {
  if (f.encoding === "base64") {
    return new Blob([vfsFileBytes(f) as BlobPart], {
      type: f.mime || "application/octet-stream",
    });
  }
  return new Blob([f.content], { type: "text/plain;charset=utf-8" });
}

/* ---------- trash (IndexedDB, same per-user DB; content kept so restore is exact) ---------- */
export interface TrashItem {
  id: string;
  name: string;
  folder: string;
  content: string;
  deletedAt: number;
  /** Same meaning as on VFile — carried through so restore is exact. */
  encoding?: "base64";
  mime?: string;
}

function notifyTrashChanged(): void {
  window.dispatchEvent(new CustomEvent("webos-trash-changed"));
}

async function trashListFromDb(): Promise<TrashItem[]> {
  const all = await tx<TrashItem[]>(TRASH_STORE, "readonly", (s) => s.getAll() as IDBRequest<TrashItem[]>);
  return all.sort((a, b) => b.deletedAt - a.deletedAt);
}

/* One-time migration of the legacy localStorage trash ("webos.trash").
 * localStorage keys are namespaced per user by lib/users, so the legacy
 * items read here always belong to the *current* user and land in that
 * user's database. Items are imported (deduplicated by id) and only then
 * is the legacy key removed, so nothing is lost if the import fails. */
const LEGACY_TRASH_KEY = "webos.trash";
let trashMigrated = false;
async function ensureTrashMigrated(): Promise<void> {
  if (trashMigrated) return;
  trashMigrated = true;
  let legacy: TrashItem[] = [];
  try {
    const raw = localStorage.getItem(LEGACY_TRASH_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        legacy = parsed.filter(
          (i): i is TrashItem =>
            !!i && typeof i === "object" && typeof (i as TrashItem).id === "string" &&
            typeof (i as TrashItem).name === "string" && typeof (i as TrashItem).content === "string",
        );
      }
    }
  } catch {
    /* unreadable legacy trash: leave the key alone and carry on */
    return;
  }
  if (legacy.length === 0) return;
  const existing = new Set((await trashListFromDb()).map((i) => i.id));
  for (const item of legacy) {
    if (!existing.has(item.id)) {
      await tx(TRASH_STORE, "readwrite", (s) => s.put(item));
    }
  }
  try {
    localStorage.removeItem(LEGACY_TRASH_KEY);
  } catch {
    /* ignore */
  }
  notifyTrashChanged();
}

export async function trashList(): Promise<TrashItem[]> {
  await ensureTrashMigrated();
  return trashListFromDb();
}

export async function trashRemove(id: string): Promise<void> {
  await ensureTrashMigrated();
  await tx(TRASH_STORE, "readwrite", (s) => s.delete(id));
  notifyTrashChanged();
}

export async function trashClear(): Promise<void> {
  await ensureTrashMigrated();
  await tx(TRASH_STORE, "readwrite", (s) => s.clear());
  notifyTrashChanged();
}

/**
 * Move a vfs file to trash atomically: the copy into the trash store and
 * the delete from the files store happen in ONE IndexedDB transaction.
 * If anything fails, the transaction aborts and the original file is
 * still exactly where it was — a failed move can never lose data. This
 * throws on failure so the caller can tell the user the move was
 * aborted and the file is intact.
 */
export async function vfsMoveToTrash(id: string): Promise<void> {
  await ensureTrashMigrated();
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction([FILES_STORE, TRASH_STORE], "readwrite");
      const files = t.objectStore(FILES_STORE);
      const trash = t.objectStore(TRASH_STORE);
      const getReq = files.get(id);
      getReq.onsuccess = () => {
        const file = getReq.result as VFile | undefined;
        if (file) {
          trash.put({
            id: file.id,
            name: file.name,
            folder: file.folder,
            content: file.content,
            deletedAt: Date.now(),
            ...(file.encoding ? { encoding: file.encoding } : {}),
            ...(file.mime ? { mime: file.mime } : {}),
          });
          files.delete(id);
        }
      };
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error ?? new Error("ゴミ箱への移動に失敗しました"));
      t.onabort = () => reject(t.error ?? new Error("ゴミ箱への移動が中断されました"));
    });
  } finally {
    db.close();
  }
  notifyTrashChanged();
}
