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
  /** Last time this user became active / unlocked (Wave 12):
   *  drives the recent-first order of the sign-in user list.
   *  Absent on records written before Wave 12 — ordering falls
   *  back to createdAt. */
  lastUsedAt?: number;
  pw?: { salt: string; hash: string; iter: number };
  /** Unlock pattern: PBKDF2 hash of the dot sequence (never the pattern itself). */
  pattern?: { salt: string; hash: string; iter: number; size: number };
  /** WebAuthn platform credential for biometric unlock (device biometrics). */
  webauthn?: { credentialId: string; publicKey: JsonWebKey; alg: number };
}

interface Registry {
  users: UserRecord[];
  activeId: string;
}

const REGISTRY_KEY = "webos.sys.users.v1";
export const GLOBAL_PREFIX = "webos.sys.";
const DEFAULT_USER_ID = "user-default";
const PBKDF2_ITER = 600_000; // unified with the data vault KEK (review #7). Stored records keep their own iter and verify with it, so existing passwords are unaffected.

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

/* ---------- guest mode (Wave 7, 2026-12-13) ---------- */
/**
 * A guest session is a throwaway profile that never touches a
 * real user's data:
 *
 * - The active "user" is the synthetic record below, which is
 *   NEVER added to the registry. Because every per-user store is
 *   keyed by getActiveUserId() — the localStorage namespace
 *   (`u/user-guest/…` via the storage patch), the VFS database
 *   (`webos-vfs-user-guest`), the settings blob inside that
 *   namespace — the guest gets a fully isolated namespace for
 *   free, and a normal user's VFS / notes / settings are never
 *   read or written while it is active.
 * - The data vault is keyed per user id in global storage
 *   (`webos.sys.vault.<userId>.v1`); the guest id has no vault
 *   meta, and lib/dataVault additionally refuses to enable or
 *   unlock a vault for the guest id, so a normal user's encrypted
 *   data cannot be reached from a guest session.
 * - The session flag lives in sessionStorage only. Ending the
 *   session (exitGuestMode, or switching to a real user) wipes
 *   the guest namespace and its VFS database. Closing the tab
 *   drops sessionStorage, so the next page load starts non-guest
 *   and wipes any guest leftovers at module init (see below) —
 *   nothing a guest did survives.
 * - A deep link with ?demo=1 (lib/deepLink) also starts a guest
 *   session: it is detected here, at module init, because this
 *   module is evaluated before the deep-link capture runs.
 */
export const GUEST_USER_ID = "user-guest";
const GUEST_SESSION_KEY = "webos.sys.guest.v1";
const GUEST_RECORD: UserRecord = {
  id: GUEST_USER_ID,
  name: "ゲスト",
  icon: "user",
  createdAt: 0,
};

function sessionFlagGet(): string | null {
  try {
    return sessionStorage.getItem(GUEST_SESSION_KEY);
  } catch {
    return null;
  }
}
function sessionFlagSet(): void {
  try {
    sessionStorage.setItem(GUEST_SESSION_KEY, "1");
  } catch {
    /* ignore */
  }
}
function sessionFlagClear(): void {
  try {
    sessionStorage.removeItem(GUEST_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

function detectGuestSession(): boolean {
  if (sessionFlagGet() === "1") return true;
  try {
    if (new URLSearchParams(window.location.search).get("demo") === "1") {
      sessionFlagSet();
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

let guestActive = detectGuestSession();

export function isGuestSession(): boolean {
  return guestActive;
}

export function getGuestRecord(): UserRecord {
  return GUEST_RECORD;
}

/** Erase everything the guest profile ever wrote (its localStorage
 *  namespace and its VFS database). Fire-and-forget for the DB. */
export function wipeGuestData(): void {
  for (const key of rawKeys()) {
    if (key.startsWith(`u/${GUEST_USER_ID}/`)) rawRemoveItem(key);
  }
  try {
    indexedDB.deleteDatabase(`webos-vfs-${GUEST_USER_ID}`);
  } catch {
    /* ignore */
  }
}

/** Enter a fresh guest session: wipe any previous guest data,
 *  set the session flag, and reload so every module-level cache
 *  re-initialises against the guest namespace (the same mechanism
 *  switchUser relies on). */
export function enterGuestMode(): void {
  wipeGuestData();
  sessionFlagSet();
  guestActive = true;
  location.reload();
}

/** End the guest session: its data is erased, then reload back
 *  into the previously active real user (which lands on the lock
 *  screen if that user has a credential, as any fresh load does). */
export function exitGuestMode(): void {
  sessionFlagClear();
  guestActive = false;
  wipeGuestData();
  location.reload();
}

/** Local part of leaving guest mode, for paths that reload anyway
 *  (switchUser): drop the flag and the data without reloading here. */
function leaveGuestSession(): void {
  sessionFlagClear();
  guestActive = false;
  wipeGuestData();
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
      { id: DEFAULT_USER_ID, name: "ユーザー", icon: "smile", createdAt: Date.now() },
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

// Guest-mode hygiene: a previous guest session whose tab was
// closed left its sessionStorage flag behind with the tab, so this
// load is not a guest session — erase whatever the guest wrote
// before anything can read it. In a live guest session the data
// is the session's own and is left alone.
if (!guestActive) wipeGuestData();

export function getUsers(): UserRecord[] {
  return registry.users;
}
export function getActiveUser(): UserRecord {
  if (guestActive) return GUEST_RECORD;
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
    icon: icon || "smile",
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

/** Record that a user was just used (became the active user /
 *  unlocked), for the recent-first ordering of the sign-in user
 *  list (Wave 12). Best-effort by design: ordering is a nicety,
 *  never worth failing a switch or an unlock over. */
function touchUserUsed(id: string): void {
  const u = registry.users.find((x) => x.id === id);
  if (!u) return;
  u.lastUsedAt = Date.now();
  saveRegistry(registry);
}

/** Users ordered most-recently-used first (Wave 12). Records
 *  that predate lastUsedAt fall back to their creation time, so
 *  the order is stable for profiles that never switch. */
export function sortUsersByRecent(users: UserRecord[]): UserRecord[] {
  return [...users].sort(
    (a, b) => (b.lastUsedAt ?? b.createdAt) - (a.lastUsedAt ?? a.createdAt),
  );
}

/** Set the active user and reload so every cache re-reads the new namespace. */
export function switchUser(id: string): void {
  // Switching to a real user out of a guest session ends the
  // session (and erases the guest data) first.
  const wasGuest = guestActive;
  if (wasGuest) leaveGuestSession();
  if (id === registry.activeId) {
    // Already the active user — but if we just left guest mode the
    // reload is still owed, or the shell would keep running on the
    // guest namespace it booted with. (wasGuest is captured before
    // leaveGuestSession, since that clears the flag.)
    if (wasGuest) location.reload();
    return;
  }
  registry = { ...registry, activeId: id };
  saveRegistry(registry);
  touchUserUsed(id);
  unlockedUserId = null;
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

async function verifyDerived(
  secret: string,
  rec: { salt: string; hash: string; iter: number },
): Promise<boolean> {
  const derived = await derive(secret, b64decode(rec.salt), rec.iter);
  const expected = b64decode(rec.hash);
  if (derived.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < derived.length; i++) diff |= derived[i] ^ expected[i];
  return diff === 0;
}

export async function verifyUserPassword(id: string, password: string): Promise<boolean> {
  const user = registry.users.find((u) => u.id === id);
  if (!user?.pw) return true;
  return verifyDerived(password, user.pw);
}

export function userHasPassword(id: string): boolean {
  return !!registry.users.find((u) => u.id === id)?.pw;
}

/* ---------- unlock pattern (PBKDF2-SHA256 over the dot sequence) ---------- */
/**
 * The pattern itself is never stored: only a salted PBKDF2 hash of the
 * dot sequence (same construction as the password). `size` (3 or 4) is
 * the grid dimension, kept in plain form so the lock screen knows
 * which grid to draw.
 */
function patternSecret(dots: number[], size: number): string {
  return `pattern:${size}:${dots.join("-")}`;
}

export async function setUserPattern(id: string, dots: number[], size: number): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(patternSecret(dots, size), salt, PBKDF2_ITER);
  const pattern = { salt: b64encode(salt), hash: b64encode(hash), iter: PBKDF2_ITER, size };
  registry = {
    ...registry,
    users: registry.users.map((u) => (u.id === id ? { ...u, pattern } : u)),
  };
  saveRegistry(registry);
  emitUsersChanged();
}

export function removeUserPattern(id: string): void {
  registry = {
    ...registry,
    users: registry.users.map((u) => {
      if (u.id !== id) return u;
      const { pattern: _pattern, ...rest } = u;
      return rest;
    }),
  };
  saveRegistry(registry);
  emitUsersChanged();
}

export async function verifyUserPattern(id: string, dots: number[]): Promise<boolean> {
  const user = registry.users.find((u) => u.id === id);
  if (!user?.pattern) return false;
  return verifyDerived(patternSecret(dots, user.pattern.size), user.pattern);
}

export function userHasPattern(id: string): boolean {
  return !!registry.users.find((u) => u.id === id)?.pattern;
}

export function userPatternSize(id: string): number {
  return registry.users.find((u) => u.id === id)?.pattern?.size ?? 3;
}

/* ---------- WebAuthn credential (biometric unlock) ---------- */
/**
 * Only the credential id and its public key are stored (both are
 * non-secret: the private key never leaves the device authenticator).
 * The assertion signature is verified against this public key in
 * lib/biometric.ts.
 */
export interface WebAuthnCredentialRecord {
  credentialId: string;
  publicKey: JsonWebKey;
  alg: number;
}

export function getUserWebAuthn(id: string): WebAuthnCredentialRecord | undefined {
  return registry.users.find((u) => u.id === id)?.webauthn;
}

export function setUserWebAuthn(id: string, cred: WebAuthnCredentialRecord): void {
  registry = {
    ...registry,
    users: registry.users.map((u) => (u.id === id ? { ...u, webauthn: cred } : u)),
  };
  saveRegistry(registry);
  emitUsersChanged();
}

export function removeUserWebAuthn(id: string): void {
  registry = {
    ...registry,
    users: registry.users.map((u) => {
      if (u.id !== id) return u;
      const { webauthn: _webauthn, ...rest } = u;
      return rest;
    }),
  };
  saveRegistry(registry);
  emitUsersChanged();
}

export function userHasWebAuthn(id: string): boolean {
  return !!registry.users.find((u) => u.id === id)?.webauthn;
}

/** True when the user has any lock credential (password / pattern / biometrics). */
export function userHasAnyLock(id: string): boolean {
  const u = registry.users.find((x) => x.id === id);
  return !!(u?.pw || u?.pattern || u?.webauthn);
}

/* ---------- lock state (this page load only) ---------- */
/**
 * The unlock state lives in a module variable — deliberately NOT
 * in any storage. It used to be a sessionStorage flag, which
 * turned out to be a lock bypass on phones (user report
 * 2026-11-27): mobile browsers restore sessionStorage when a
 * closed tab / PWA is relaunched (session restore), so a device
 * that had been unlocked once reopened straight to the desktop
 * without asking for the password, and a manual lock could be
 * undone the same way. A lock that must hold at every launch
 * cannot be recorded anywhere the browser can resurrect: with
 * the flag in memory only, every fresh page load — reload,
 * reopen, new tab, restored tab — starts locked when the active
 * user has any lock credential (password / pattern / biometrics),
 * and there is no stored token to delete
 * or restore as a shortcut in.
 */
let unlockedUserId: string | null = null;

export function isUnlockedForSession(): boolean {
  if (!userHasAnyLock(getActiveUserId())) return true;
  return unlockedUserId === getActiveUserId();
}
export function markUnlocked(): void {
  unlockedUserId = getActiveUserId();
  touchUserUsed(unlockedUserId);
}
/** Manual lock: drop the unlock and tell the shell to show the lock screen.
 *  Works whether or not the active user has a password: with no password
 *  the lock screen is a privacy shade that dismisses with a click / Enter
 *  (LockScreen renders a no-password variant), so the lock action is
 *  always available from the Start power flyout and the user apps. */
export function lockNow(): void {
  unlockedUserId = null;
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
 * Legit backups only ever carry current-user relative keys (the export
 * side lists them via listCurrentUserKeys), so anything that would pass
 * through namespacedKey unchanged — global `webos.sys.` keys (incl. the
 * user registry) or absolute `u/…` keys for another user — plus empty,
 * over-long, or control-character keys is refused at import time.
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
