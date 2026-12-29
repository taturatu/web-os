import { getActiveUserId } from "./users";
import {
  isLegacyV1Envelope,
  vaultDecrypt,
  vaultDecryptForMigration,
  vaultEnabled,
  vaultEncrypt,
  vaultUnlocked,
} from "./dataVault";

import { t as tr } from "./i18n";
import { trackFileAction } from "./activityAnalytics";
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
  /**
   * Data-vault encryption (2026-12-13): 1 when `content` holds a
   * vault envelope instead of the payload itself. Set at rest only —
   * reads through vfsList/vfsGet decrypt transparently and clear it.
   */
  enc?: 1;
  /**
   * Read-side only (never stored): the record is encrypted and the
   * vault is locked, so `content` was returned empty. Apps show a
   * lock affordance instead of the content.
   */
  locked?: boolean;
}

const FILES_STORE = "files";
const TRASH_STORE = "trash";
const VERSIONS_STORE = "versions";
const DB_VERSION = 3;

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
      if (!db.objectStoreNames.contains(VERSIONS_STORE)) {
        db.createObjectStore(VERSIONS_STORE, { keyPath: "id" });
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

/* ---------- data-vault sealing (2026-12-13) ---------- */
/**
 * When the data vault is enabled, file contents are stored as vault
 * envelopes (see lib/dataVault). Writes while the vault is locked
 * are refused — silently storing plaintext would defeat the feature.
 * Reads of an encrypted record while locked return the metadata
 * with empty content and `locked: true`.
 */
async function sealContent(content: string): Promise<{ content: string; enc?: 1 }> {
  if (!vaultEnabled()) return { content };
  if (!vaultUnlocked()) throw new Error(tr("データ暗号化がロックされています"));
  return { content: await vaultEncrypt(content, "vfs"), enc: 1 };
}

async function unsealRecord<T extends { content: string; enc?: 1; locked?: boolean }>(rec: T): Promise<T> {
  if (!rec.enc) return rec;
  if (!vaultUnlocked()) return { ...rec, content: "", locked: true };
  try {
    return { ...rec, content: await vaultDecrypt(rec.content, "vfs"), enc: undefined };
  } catch {
    return { ...rec, content: "", locked: true };
  }
}

export async function vfsList(): Promise<VFile[]> {
  const all = await tx<VFile[]>(FILES_STORE, "readonly", (s) => s.getAll() as IDBRequest<VFile[]>);
  const unsealed = await Promise.all(all.map((f) => unsealRecord(f)));
  return unsealed.sort((a, b) => a.folder.localeCompare(b.folder) || a.name.localeCompare(b.name));
}

export async function vfsPut(file: VFile): Promise<void> {
  const { locked: _locked, enc: _enc, ...rest } = file;
  // 版の履歴 (Wave 11): before a text file's content is replaced,
  // keep the previous content as a restorable version. Best-effort
  // — a failure here must never block the save itself.
  if (!file.encoding) {
    try {
      await captureVersion(file.id, file.content);
    } catch {
      /* version capture is an insurance, not a gate */
    }
  }
  const sealed = await sealContent(file.content);
  await tx(FILES_STORE, "readwrite", (s) => s.put({ ...rest, ...sealed }));
  trackFileAction("save");
}

export async function vfsGet(id: string): Promise<VFile | undefined> {
  const rec = await tx<VFile | undefined>(FILES_STORE, "readonly", (s) => s.get(id) as IDBRequest<VFile | undefined>);
  return rec ? unsealRecord(rec) : rec;
}

export async function vfsDelete(id: string): Promise<void> {
  await tx(FILES_STORE, "readwrite", (s) => s.delete(id));
  trackFileAction("delete");
  // The file's version history goes with it.
  try {
    const versions = await tx<VFileVersion[]>(VERSIONS_STORE, "readonly", (s) =>
      s.getAll() as IDBRequest<VFileVersion[]>,
    );
    for (const v of versions) {
      if (v.fileId === id) {
        await tx(VERSIONS_STORE, "readwrite", (s) => s.delete(v.id));
      }
    }
  } catch {
    /* best effort */
  }
}

/* ---------- 版の履歴 (Wave 11) ----------
 * Previous contents of text files, kept in their own store.
 * Records hold the content in its STORED form (a vault envelope
 * when the data vault is on), so a version can be written back
 * verbatim without decrypting anything; reads for preview unseal
 * transparently, exactly like file reads. At most MAX_VERSIONS
 * per file; oversized contents are not versioned. */
export interface VFileVersion {
  id: string;
  fileId: string;
  at: number;
  /** File name at the time the version was taken. */
  name: string;
  content: string;
  enc?: 1;
  encoding?: "base64";
  mime?: string;
  /** Read-side only: sealed and the vault is locked. */
  locked?: boolean;
}

export const MAX_FILE_VERSIONS = 10;
const VERSION_MAX_CHARS = 1_000_000;

function newVersionId(): string {
  return `v-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

async function listVersionsRaw(fileId: string): Promise<VFileVersion[]> {
  const all = await tx<VFileVersion[]>(VERSIONS_STORE, "readonly", (s) =>
    s.getAll() as IDBRequest<VFileVersion[]>,
  );
  return all
    .filter((v) => v.fileId === fileId)
    .sort((a, b) => b.at - a.at);
}

/** Keep the currently-stored content of `fileId` as a version,
 *  unless it is identical to the incoming `nextContent` (plain
 *  text form) or too large to be worth versioning. */
async function captureVersion(fileId: string, nextContent: string): Promise<void> {
  const prev = await tx<VFile | undefined>(FILES_STORE, "readonly", (s) =>
    s.get(fileId) as IDBRequest<VFile | undefined>,
  );
  if (!prev || prev.encoding) return;
  const prevPlain = prev.enc ? (await unsealRecord(prev)).content : prev.content;
  if (prev.enc && prevPlain === "" && !vaultUnlocked()) return;
  if (prevPlain === nextContent) return;
  if (prevPlain.length > VERSION_MAX_CHARS) return;
  const version: VFileVersion = {
    id: newVersionId(),
    fileId,
    at: Date.now(),
    name: prev.name,
    content: prev.content,
    ...(prev.enc ? { enc: prev.enc } : {}),
    ...(prev.mime ? { mime: prev.mime } : {}),
  };
  await tx(VERSIONS_STORE, "readwrite", (s) => s.put(version));
  const kept = await listVersionsRaw(fileId);
  for (const old of kept.slice(MAX_FILE_VERSIONS)) {
    await tx(VERSIONS_STORE, "readwrite", (s) => s.delete(old.id));
  }
}

/** Versions of a file, newest first, content unsealed for preview
 *  when the vault allows it (locked versions report `locked`). */
export async function vfsListVersions(fileId: string): Promise<VFileVersion[]> {
  const raw = await listVersionsRaw(fileId);
  return Promise.all(raw.map((v) => unsealRecord(v)));
}

/**
 * Restore a version's content into the file. The current content
 * is captured as a version first, so a restore is itself
 * undoable. Name / folder of the file are left as they are now.
 */
export async function vfsRestoreVersion(fileId: string, versionId: string): Promise<void> {
  const versions = await listVersionsRaw(fileId);
  const version = versions.find((v) => v.id === versionId);
  if (!version) throw new Error(tr("その版はもう残っていません"));
  const current = await tx<VFile | undefined>(FILES_STORE, "readonly", (s) =>
    s.get(fileId) as IDBRequest<VFile | undefined>,
  );
  if (!current) throw new Error(tr("ファイルが見つかりません"));
  // Capture the current content as a version before replacing
  // it (the marker never equals real content, so the capture
  // always fires when the content differs from the target).
  try {
    await captureVersion(fileId, " __restore__");
  } catch {
    /* best effort */
  }
  const restored: VFile = { ...current, content: version.content, updatedAt: Date.now() };
  delete restored.locked;
  if (version.enc) restored.enc = version.enc;
  else delete restored.enc;
  if (version.encoding) restored.encoding = version.encoding;
  else delete restored.encoding;
  if (version.mime) restored.mime = version.mime;
  else delete restored.mime;
  await tx(FILES_STORE, "readwrite", (s) => s.put(restored));
  trackFileAction("restore");
}

/* ---------- raw dump / restore (復元ポイント, Wave 11) ----------
 * Whole-store export and import in STORED form (vault envelopes
 * stay sealed). Used by lib/restorePoints to carry the VFS inside
 * a restore point without ever decrypting file contents. */
export interface VfsRawDump {
  files: VFile[];
  trash: TrashItem[];
}

export async function vfsExportRaw(): Promise<VfsRawDump> {
  const files = await tx<VFile[]>(FILES_STORE, "readonly", (s) => s.getAll() as IDBRequest<VFile[]>);
  const trash = await tx<TrashItem[]>(TRASH_STORE, "readonly", (s) => s.getAll() as IDBRequest<TrashItem[]>);
  trackFileAction("export");
  return { files, trash };
}

export async function vfsImportRaw(dump: VfsRawDump): Promise<void> {
  await tx(FILES_STORE, "readwrite", (s) => s.clear());
  for (const f of dump.files) {
    await tx(FILES_STORE, "readwrite", (s) => s.put(f));
  }
  await tx(TRASH_STORE, "readwrite", (s) => s.clear());
  for (const i of dump.trash) {
    await tx(TRASH_STORE, "readwrite", (s) => s.put(i));
  }
  notifyTrashChanged();
  trackFileAction("import");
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
  /** Same meaning as on VFile (vault envelope at rest). */
  enc?: 1;
  /** Read-side only (never stored): encrypted and the vault is locked. */
  locked?: boolean;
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
  const all = await trashListFromDb();
  return Promise.all(all.map((i) => unsealRecord(i)));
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
  trackFileAction("trash_clear");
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
            ...(file.enc ? { enc: file.enc } : {}),
          });
          files.delete(id);
        }
      };
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error ?? new Error(tr("ゴミ箱への移動に失敗しました")));
      t.onabort = () => reject(t.error ?? new Error(tr("ゴミ箱への移動が中断されました")));
    });
  } finally {
    db.close();
  }
  notifyTrashChanged();
  trackFileAction("trash");
}

/* ---------- data-vault migration helpers (2026-12-13) ---------- */
/** Encrypt every stored file/trash content in place. The vault must be unlocked. */
export async function vfsEncryptAll(): Promise<void> {
  if (!vaultUnlocked()) throw new Error("vault: locked");
  const files = await tx<VFile[]>(FILES_STORE, "readonly", (s) => s.getAll() as IDBRequest<VFile[]>);
  for (const f of files) {
    if (f.enc) continue;
    const content = await vaultEncrypt(f.content, "vfs");
    await tx(FILES_STORE, "readwrite", (s) => s.put({ ...f, content, enc: 1 as const }));
  }
  const trash = await trashListFromDb();
  for (const i of trash) {
    if (i.enc) continue;
    const content = await vaultEncrypt(i.content, "vfs");
    await tx(TRASH_STORE, "readwrite", (s) => s.put({ ...i, content, enc: 1 as const }));
  }
  trackFileAction("encrypt");
}

/** Decrypt every stored file/trash content back to plaintext. The vault must be unlocked. */
export async function vfsDecryptAll(): Promise<void> {
  if (!vaultUnlocked()) throw new Error("vault: locked");
  const files = await tx<VFile[]>(FILES_STORE, "readonly", (s) => s.getAll() as IDBRequest<VFile[]>);
  for (const f of files) {
    if (!f.enc) continue;
    const { enc: _enc, locked: _locked, ...rest } = f;
    const content = await vaultDecrypt(f.content, "vfs");
    await tx(FILES_STORE, "readwrite", (s) => s.put({ ...rest, content }));
  }
  const trash = await trashListFromDb();
  for (const i of trash) {
    if (!i.enc) continue;
    const { enc: _enc, locked: _locked, ...rest } = i;
    const content = await vaultDecrypt(i.content, "vfs");
    await tx(TRASH_STORE, "readwrite", (s) => s.put({ ...rest, content }));
  }
  trackFileAction("decrypt");
}

/**
 * v1→v2 envelope migration for file/trash contents (2026-12-15,
 * encryption full audit). Records sealed before AAD existed hold
 * v1 envelopes; the normal read path (unsealRecord → vaultDecrypt)
 * refuses those now, so this routine — run right after a vault
 * unlock via lib/vaultLifecycle — rewrites each one as a v2
 * envelope through the migration-only decrypt. Best-effort per
 * record: a record that fails stays v1 and reads as locked, never
 * as plaintext.
 */
export async function vfsMigrateLegacyVaultEnvelopes(): Promise<void> {
  if (!vaultUnlocked()) return;
  const files = await tx<VFile[]>(FILES_STORE, "readonly", (s) => s.getAll() as IDBRequest<VFile[]>);
  for (const f of files) {
    if (!f.enc || !isLegacyV1Envelope(f.content)) continue;
    try {
      const plain = await vaultDecryptForMigration(f.content, "vfs");
      const content = await vaultEncrypt(plain, "vfs");
      await tx(FILES_STORE, "readwrite", (s) => s.put({ ...f, content, enc: 1 as const }));
    } catch {
      /* best effort per record */
    }
  }
  const trash = await trashListFromDb();
  for (const i of trash) {
    if (!i.enc || !isLegacyV1Envelope(i.content)) continue;
    try {
      const plain = await vaultDecryptForMigration(i.content, "vfs");
      const content = await vaultEncrypt(plain, "vfs");
      await tx(TRASH_STORE, "readwrite", (s) => s.put({ ...i, content, enc: 1 as const }));
    } catch {
      /* best effort per record */
    }
  }
}

/** Delete this user's whole VFS database (the forgot-passphrase wipe path). */
export async function vfsWipeDb(): Promise<void> {
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(dbName());
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}
