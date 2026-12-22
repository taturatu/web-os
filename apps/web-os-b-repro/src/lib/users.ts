import { useEffect, useState } from "react";

/**
 * Multi-user support for Web OS.
 *
 * Storage model
 * -------------
 * - A small *global* registry lives under raw localStorage keys prefixed
 *   "webos.sys." (user list, active user id). These keys are never
 *   namespaced.
 * - Every other localStorage key is transparently namespaced per user:
 *   Storage.prototype is patched (once, at module import — main.tsx imports
 *   this module first) so `localStorage.getItem("webos.settings.v1")`
 *   actually reads `u/<activeUserId>/webos.settings.v1`. That gives every
 *   app — settings, installed apps, notes, game scores, … — per-user data
 *   without touching their code.
 * - Switching users writes the new active id and reloads the page, so all
 *   module-level caches re-initialise against the new namespace.
 * - Legacy (pre-multi-user) keys are migrated into the default user's
 *   namespace on first run; the originals are left in place as a backup.
 *
 * NOT separated per user (honest limits):
 * - IndexedDB contents (v86 Linux snapshots "webos-v86", FS handles
 *   "webos-fs") are shared by all users. The virtual file system
 *   (lib/vfs.ts) uses a per-user database name, so it *is* separated.
 *
 * Passwords are never stored in plain text: PBKDF2-SHA256 (salted).
 */

export interface UserRecord {
  id: string;
  name: string;
  icon: string;
  createdAt: number;
  pw?: { salt: string; hash: string; iter: number };
}

interface Registry {
  users: UserRecord[];
  activeId: string;
}

const REGISTRY_KEY = "webos.sys.users.v1";
const SESSION_UNLOCK_KEY = "webos.sys.unlocked";
export const GLOBAL_PREFIX = "webos.sys.";
const DEFAULT_USER_ID = "user-default";
const PBKDF2_ITER = 100_000;

/* ---------- raw (unpatched) storage access ---------- */
const rawGet = Storage.prototype.getItem;
const rawSet = Storage.prototype.setItem;
const rawRemove = Storage.prototype.removeItem;
const rawKey = Storage.prototype.key;
const rawClear = Storage.prototype.clear;
const rawLength = Object.getOwnPropertyDescriptor(Storage.prototype, "length")?.get;

export function rawGetItem(key: string): string | null {
  try {
    return rawGet.call(localStorage, key);
  } catch {
    return null;
  }
}
export function rawSetItem(key: string, value: string): void {
  try {
    rawSet.call(localStorage, key, value);
  } catch {
    /* storage unavailable */
  }
}
export function rawRemoveItem(key: string): void {
  try {
    rawRemove.call(localStorage, key);
  } catch {
    /* ignore */
  }
}
export function rawKeys(): string[] {
  const out: string[] = [];
  try {
    const len = rawLength ? rawLength.call(localStorage) : localStorage.length;
    for (let i = 0; i < len; i++) {
      const k = rawKey.call(localStorage, i);
      if (k) out.push(k);
    }
  } catch {
    /* ignore */
  }
  return out;
}

/* ---------- registry ---------- */
function loadRegistry(): Registry {
  try {
    const raw = rawGetItem(REGISTRY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Registry;
      if (Array.isArray(parsed.users) && parsed.users.length > 0) {
        if (!parsed.users.some((u) => u.id === parsed.activeId)) {
          parsed.activeId = parsed.users[0].id;
        }
        return parsed;
      }
    }
  } catch {
    /* fall through to fresh registry */
  }
  const fresh: Registry = {
    users: [
      { id: DEFAULT_USER_ID, name: "ユーザー", icon: "😀", createdAt: Date.now() },
    ],
    activeId: DEFAULT_USER_ID,
  };
  // Decide "first run ever" BEFORE migrating: legacy keys are copied
  // INTO the u/ namespace, so afterwards the two cases (brand-new vs
  // legacy upgrade) would be indistinguishable.
  const hadNamespacedData = rawKeys().some((k) => k.startsWith("u/"));
  saveRegistry(fresh);
  const migrated = migrateLegacyKeys(DEFAULT_USER_ID);
  firstRunEver = !hadNamespacedData && migrated === 0;
  return fresh;
}

/** See the firstRunEver note above. False for every existing user. */
export function isFirstRunEver(): boolean {
  return firstRunEver;
}

function saveRegistry(reg: Registry): void {
  rawSetItem(REGISTRY_KEY, JSON.stringify(reg));
}

function migrateLegacyKeys(uid: string): number {
  // Copy every pre-multi-user key into the default user's namespace.
  // Originals are kept untouched as a backup.
  let copied = 0;
  for (const key of rawKeys()) {
    if (key.startsWith(GLOBAL_PREFIX) || key.startsWith("u/")) continue;
    const value = rawGetItem(key);
    if (value !== null) {
      rawSetItem(`u/${uid}/${key}`, value);
      copied++;
    }
  }
  return copied;
}

/**
 * True only when this page load created the user registry from
 * absolutely nothing: no stored registry, no per-user namespaced data
 * left over, and no legacy (pre-multi-user) keys to migrate. Captured
 * once, during loadRegistry() — i.e. before any other module gets a
 * chance to write storage — so the first-run setup wizard (lib/oobe)
 * can tell a brand-new visitor apart from an existing user whose
 * registry merely had to be rebuilt.
 */
let firstRunEver = false;

let registry: Registry = loadRegistry();

export function getUsers(): UserRecord[] {
  return registry.users;
}
export function getActiveUser(): UserRecord {
  return registry.users.find((u) => u.id === registry.activeId) ?? registry.users[0];
}
export function getActiveUserId(): string {
  return getActiveUser().id;
}

const listeners = new Set<() => void>();
function emitUsersChanged(): void {
  listeners.forEach((fn) => fn());
  window.dispatchEvent(new CustomEvent("webos-users-changed"));
}

export function useUsers(): { users: UserRecord[]; active: UserRecord } {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return { users: registry.users, active: getActiveUser() };
}

export function createUser(name: string, icon: string): UserRecord {
  const user: UserRecord = {
    id: `user-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    name: name.trim() || "ユーザー",
    icon: icon || "😀",
    createdAt: Date.now(),
  };
  registry = { ...registry, users: [...registry.users, user] };
  saveRegistry(registry);
  emitUsersChanged();
  return user;
}

export function renameUser(id: string, name: string, icon: string): void {
  registry = {
    ...registry,
    users: registry.users.map((u) =>
      u.id === id ? { ...u, name: name.trim() || u.name, icon: icon || u.icon } : u,
    ),
  };
  saveRegistry(registry);
  emitUsersChanged();
}

/** Remove a user and wipe their namespaced localStorage data + vfs DB. */
export function deleteUser(id: string): void {
  if (registry.users.length <= 1) return;
  for (const key of rawKeys()) {
    if (key.startsWith(`u/${id}/`)) rawRemoveItem(key);
  }
  try {
    indexedDB.deleteDatabase(`webos-vfs-${id}`);
  } catch {
    /* ignore */
  }
  registry = {
    users: registry.users.filter((u) => u.id !== id),
    activeId: registry.activeId === id ? registry.users.find((u) => u.id !== id)!.id : registry.activeId,
  };
  saveRegistry(registry);
  emitUsersChanged();
}

/** Set the active user and reload so every cache re-reads the new namespace. */
export function switchUser(id: string): void {
  if (id === registry.activeId) return;
  registry = { ...registry, activeId: id };
  saveRegistry(registry);
  try {
    sessionStorage.removeItem(SESSION_UNLOCK_KEY);
  } catch {
    /* ignore */
  }
  location.reload();
}

/* ---------- password (PBKDF2-SHA256, salted; never plain text) ---------- */
function b64encode(bytes: Uint8Array): string {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s);
}
function b64decode(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function derive(password: string, salt: Uint8Array, iter: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: iter, hash: "SHA-256" },
    key,
    256,
  );
  return new Uint8Array(bits);
}

export async function setUserPassword(id: string, password: string): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, PBKDF2_ITER);
  const pw = { salt: b64encode(salt), hash: b64encode(hash), iter: PBKDF2_ITER };
  registry = {
    ...registry,
    users: registry.users.map((u) => (u.id === id ? { ...u, pw } : u)),
  };
  saveRegistry(registry);
  emitUsersChanged();
}

export function removeUserPassword(id: string): void {
  registry = {
    ...registry,
    users: registry.users.map((u) => {
      if (u.id !== id) return u;
      const { pw: _pw, ...rest } = u;
      return rest;
    }),
  };
  saveRegistry(registry);
  emitUsersChanged();
}

export async function verifyUserPassword(id: string, password: string): Promise<boolean> {
  const user = registry.users.find((u) => u.id === id);
  if (!user?.pw) return true;
  const derived = await derive(password, b64decode(user.pw.salt), user.pw.iter);
  const expected = b64decode(user.pw.hash);
  if (derived.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < derived.length; i++) diff |= derived[i] ^ expected[i];
  return diff === 0;
}

export function userHasPassword(id: string): boolean {
  return !!registry.users.find((u) => u.id === id)?.pw;
}

/* ---------- lock state (per browser session) ---------- */
export function isUnlockedForSession(): boolean {
  if (!userHasPassword(getActiveUserId())) return true;
  try {
    return sessionStorage.getItem(SESSION_UNLOCK_KEY) === getActiveUserId();
  } catch {
    return false;
  }
}
export function markUnlocked(): void {
  try {
    sessionStorage.setItem(SESSION_UNLOCK_KEY, getActiveUserId());
  } catch {
    /* ignore */
  }
}
/** Manual lock: drop the session unlock and tell the shell to show the lock screen.
 *  Works whether or not the active user has a password: with no password
 *  the lock screen is a privacy shade that dismisses with a click / Enter
 *  (LockScreen renders a no-password variant), so the lock action is
 *  always available from the Start power flyout and the user apps. */
export function lockNow(): void {
  try {
    sessionStorage.removeItem(SESSION_UNLOCK_KEY);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent("webos-lock-request"));
}

/* ---------- factory reset (forgot-password rescue path) ---------- */
export async function factoryReset(): Promise<void> {
  try {
    rawClear.call(localStorage);
  } catch {
    /* ignore */
  }
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  const names = new Set<string>(["webos-v86", "webos-fs"]);
  try {
    const dbs = (await indexedDB.databases?.()) ?? [];
    dbs.forEach((d) => d.name && names.add(d.name));
  } catch {
    /* ignore */
  }
  await Promise.all(
    [...names].map(
      (name) =>
        new Promise<void>((resolve) => {
          const req = indexedDB.deleteDatabase(name);
          req.onsuccess = () => resolve();
          req.onerror = () => resolve();
          req.onblocked = () => resolve();
        }),
    ),
  );
  location.reload();
}

/* ---------- per-user namespacing patch ---------- */
/**
 * Keys an external backup file may restore (security fix, 2026-12-18).
 * Legit backups only ever carry current-user relative keys, so anything
 * that would pass through namespacedKey unchanged — global `webos.sys.`
 * keys (incl. the user registry) or absolute `u/…` keys for another
 * user — plus empty, over-long, or control-character keys is refused.
 */
export function isRestorableBackupKey(key: string): boolean {
  if (!key || key.length > 512) return false;
  if (key.startsWith(GLOBAL_PREFIX) || key.startsWith("u/")) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(key)) return false;
  return true;
}

export function namespacedKey(key: string): string {
  if (key.startsWith(GLOBAL_PREFIX) || key.startsWith("u/")) return key;
  return `u/${getActiveUserId()}/${key}`;
}
function prefix(): string {
  return `u/${getActiveUserId()}/`;
}
/** Stripped keys belonging to the current user (for storage/backup apps). */
export function listCurrentUserKeys(): string[] {
  const p = prefix();
  return rawKeys()
    .filter((k) => k.startsWith(p))
    .map((k) => k.slice(p.length));
}

let patched = false;
export function installUserStoragePatch(): void {
  if (patched) return;
  patched = true;
  const proto = Storage.prototype;
  proto.getItem = function (key: string) {
    return rawGet.call(this, this === localStorage ? namespacedKey(key) : key);
  };
  proto.setItem = function (key: string, value: string) {
    rawSet.call(this, this === localStorage ? namespacedKey(key) : key, value);
  };
  proto.removeItem = function (key: string) {
    rawRemove.call(this, this === localStorage ? namespacedKey(key) : key);
  };
  proto.clear = function () {
    if (this !== localStorage) {
      rawClear.call(this);
      return;
    }
    const p = prefix();
    for (const key of rawKeys()) {
      if (key.startsWith(p)) rawRemoveItem(key);
    }
  };
  proto.key = function (index: number) {
    if (this !== localStorage) return rawKey.call(this, index);
    const keys = listCurrentUserKeys();
    return index < keys.length ? keys[index] : null;
  };
  if (rawLength) {
    try {
      Object.defineProperty(proto, "length", {
        configurable: true,
        get(this: Storage) {
          if (this !== localStorage) return rawLength.call(this);
          return listCurrentUserKeys().length;
        },
      });
    } catch {
      /* length stays raw; nothing in the OS depends on it */
    }
  }
}

// Install immediately on module evaluation: main.tsx imports this module
// before anything else reads localStorage.
installUserStoragePatch();
