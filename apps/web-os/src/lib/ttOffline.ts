/**
 * ttOffline — on-device storage for TikTok videos the user chose
 * to keep for offline viewing (added 2026-12-01, TikTok 3.17).
 *
 * The feed itself only ever streams: play URLs are signed CDN
 * URLs and nothing persists the bytes. This module is the
 * missing half — an explicit "save for offline" action that
 * downloads the video file into IndexedDB so it can be played
 * back with no network at all.
 *
 * Byte-acquisition ladder (first success wins). Measured
 * 2026-12-01: TikTok's CDN sends no CORS headers at all, so a
 * plain browser fetch of a play URL is blocked, and a no-cors
 * fetch returns an empty blob — the browser alone cannot read
 * the bytes, which is why legs 2 and 3 exist:
 *   1. Direct fetch of the item's own play URL (kept in case a
 *      CDN host ever answers with CORS headers; fails fast).
 *   2. The relay Worker's /ttdl route: streams the file from
 *      the TikTok CDN to the app (host-restricted, gate-token
 *      protected). Tried on the item's play URL first, then on
 *      a fresh URL resolved by the keyless downloader circuit
 *      (lib/tiktokDl, siputzx) in case the play URL expired.
 *   3. The Cobalt tunnel circuit (lib/tiktokAlt): downloads the
 *      whole file through the tunnel as a Blob — the same path
 *      the backup feed circuit already plays through, so it is
 *      proven to deliver bytes to the browser.
 * A save that exhausts the ladder rejects, and the caller says
 * so honestly instead of pretending the video was stored.
 *
 * Storage: IndexedDB database "webos-tiktok-offline", store
 * "videos" keyed by video_id. Blobs live next to their metadata
 * in the same record; listing reads metadata by stripping the
 * blob field after the fact (records are per-video and small in
 * count — a user-curated list, not a cache).
 */

import { resolveTtDirect } from "./tiktokDl";
import { getTtBlobUrl, resolveTtTunnel } from "./tiktokAlt";
import { gateFetch, relayEndpoint } from "./proxyGate";

export interface TtOfflineMeta {
  id: string;
  title: string;
  cover: string;
  authorId: string;
  authorName: string;
  duration: number;
  savedAt: number;
  size: number;
}

interface TtOfflineRecord extends TtOfflineMeta {
  blob: Blob;
}

const DB_NAME = "webos-tiktok-offline";
const STORE = "videos";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("idb open failed"));
  });
}

function tx<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("idb tx failed"));
        t.oncomplete = () => db.close();
        t.onerror = () => reject(t.error ?? new Error("idb tx failed"));
      }),
  );
}

/** Metadata for every saved video, newest first. */
export async function listTtOffline(): Promise<TtOfflineMeta[]> {
  const all = await tx<TtOfflineRecord[]>("readonly", (s) => s.getAll());
  return all
    .map(({ blob: _blob, ...meta }) => meta)
    .sort((a, b) => b.savedAt - a.savedAt);
}

export async function isTtOfflineSaved(id: string): Promise<boolean> {
  const key = await tx<IDBValidKey | undefined>("readonly", (s) =>
    s.getKey(id),
  );
  return key !== undefined;
}

/** The stored bytes for one saved video, or null when absent. */
export async function getTtOfflineBlob(id: string): Promise<Blob | null> {
  const rec = await tx<TtOfflineRecord | undefined>("readonly", (s) =>
    s.get(id),
  );
  return rec?.blob ?? null;
}

export async function deleteTtOffline(id: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(id));
}

async function putTtOffline(rec: TtOfflineRecord): Promise<void> {
  await tx("readwrite", (s) => s.put(rec));
}

/** The minimal feed-item shape this module needs. */
export interface TtOfflineSource {
  video_id: string;
  title: string;
  cover: string;
  play: string;
  duration: number;
  author?: { unique_id?: string; nickname?: string };
  alt?: { pageUrl: string; direct?: boolean };
}

function pageUrlOf(v: TtOfflineSource): string {
  if (v.alt?.pageUrl) return v.alt.pageUrl;
  const author = v.author?.unique_id ?? "";
  return `https://www.tiktok.com/@${author}/video/${v.video_id}`;
}

/**
 * Pull the first http(s) URL out of pasted share text (share
 * sheets wrap the link in captions and trailing punctuation).
 */
export function extractTtUrl(raw: string): string {
  const found = raw.match(/https?:\/\/[^\s]+/);
  return (found ? found[0] : raw.trim()).replace(/[)）」』]+$/, "");
}

/** Author handle from a canonical TikTok page URL (/@name/video/<id>). */
export function ttAuthorFromPageUrl(pageUrl: string): string {
  const m = pageUrl.match(/@([A-Za-z0-9._]+)\/video\//);
  return m ? m[1] : "";
}

/**
 * Manual acquisition: build the download source for a URL the user
 * pasted. No play URL is known up front, so the ladder skips leg 1/2
 * and resolves the page URL itself (tiktokDl -> relay /ttdl, then
 * the Cobalt tunnel). Metadata is best-effort (oEmbed may be down).
 */
export function ttOfflineSourceFromUrl(args: {
  id: string;
  pageUrl: string;
  title?: string;
  cover?: string;
  authorName?: string;
}): TtOfflineSource {
  const authorId = ttAuthorFromPageUrl(args.pageUrl);
  const authorName = (args.authorName ?? "").trim() || authorId;
  return {
    video_id: args.id,
    title: (args.title ?? "").trim(),
    cover: args.cover ?? "",
    play: "",
    duration: 0,
    author: { unique_id: authorId, nickname: authorName },
    alt: { pageUrl: args.pageUrl },
  };
}

async function fetchBlob(url: string): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`fetch ${res.status}`);
  const blob = await res.blob();
  if (blob.size < 10000) throw new Error("suspiciously small file");
  return blob;
}

/** Stream one TikTok CDN file through the relay's /ttdl route. */
async function fetchViaRelay(url: string): Promise<Blob> {
  const res = await gateFetch(relayEndpoint("/ttdl"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url }),
  });
  if (!res.ok) throw new Error(`relay dl ${res.status}`);
  const blob = await res.blob();
  if (blob.size < 10000) throw new Error("suspiciously small file");
  return blob;
}

/**
 * Download one feed video's bytes and store them for offline
 * playback. Resolves with the stored metadata; rejects when no
 * acquisition leg delivered a usable file.
 */
export async function downloadTtOffline(
  v: TtOfflineSource,
): Promise<TtOfflineMeta> {
  let blob: Blob | null = null;
  // Leg 1: the item's own play URL (skipped for tunnel URLs —
  // those are fetch()-shaped already and belong to leg 3's
  // machinery; a blob: URL from an earlier resolve is dead by
  // now anyway).
  if (v.play && /^https:\/\//.test(v.play) && !v.alt) {
    try {
      blob = await fetchBlob(v.play);
    } catch {
      /* CORS or expired signature — try the next leg */
    }
  }
  const pageUrl = pageUrlOf(v);
  // Leg 2: the relay's binary route streams the CDN file to us
  // (the CDN itself is unreadable from the browser — see the
  // module comment). First on the item's own play URL; if that
  // signature has expired, on a fresh URL from the keyless
  // downloader circuit.
  if (!blob && v.play && /^https:\/\//.test(v.play) && !v.alt) {
    try {
      blob = await fetchViaRelay(v.play);
    } catch {
      /* stale URL or relay hiccup — try a fresh URL */
    }
  }
  if (!blob) {
    try {
      const media = await resolveTtDirect(pageUrl);
      try {
        blob = await fetchViaRelay(media.play);
      } catch (e) {
        // The second CDN source is an in-kind fallback for a stale
        // or blocked first choice (tiktokDl keeps both when present).
        if (!media.fallback) throw e;
        blob = await fetchViaRelay(media.fallback);
      }
    } catch {
      /* fall through to the tunnel */
    }
  }
  // Leg 3: Cobalt tunnel download (proven byte path).
  if (!blob) {
    const tunnel = await resolveTtTunnel(pageUrl);
    const objectUrl = await getTtBlobUrl(v.video_id, tunnel);
    try {
      blob = await fetchBlob(objectUrl);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }
  const meta: TtOfflineMeta = {
    id: v.video_id,
    title: v.title ?? "",
    cover: v.cover ?? "",
    authorId: v.author?.unique_id ?? "",
    authorName: v.author?.nickname ?? v.author?.unique_id ?? "",
    duration: v.duration ?? 0,
    savedAt: Date.now(),
    size: blob.size,
  };
  await putTtOffline({ ...meta, blob });
  return meta;
}
