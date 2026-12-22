/**
 * Read-only BlockDevice that reassembles a distro image served as
 * fixed-size part files.
 *
 * Why parts: Cloudflare Pages refuses files over 25 MiB, and the
 * Debian 13 image is 77,791,232 bytes. scripts/prepare-linux-assets.mjs
 * splits the (SHA-256-verified) release images into 8 MiB parts; this
 * device maps the kernel's block reads onto those parts, fetching a
 * part whole on first touch and keeping a small LRU of parts in
 * memory. The image bytes are exactly the release's — the manifest
 * carries the release's size and SHA-256 for reference.
 *
 * Used by the linux host page (src/linux-host/main.ts); the kernel
 * runs inline (page thread), which is the mode that accepts a
 * BlockDevice instance for `distro` (worker mode takes URL specs
 * only, and a split image has no single URL).
 */
import { F_RO, type BlockDevice } from "unkernel/web";

export interface DistroManifestEntry {
  /** Release image id, e.g. "debian-13.7-d52108f96c62d403". */
  image: string;
  size: number;
  sha256: string;
  parts: string[];
}

export interface DistrosManifest {
  version: number;
  sdk: string;
  partSize: number;
  distros: Record<string, DistroManifestEntry>;
}

const MAX_CACHED_PARTS = 8;

/** Per-attempt timeout for one part fetch. A fetch that neither
 * resolves nor errors (a stalled connection) would otherwise leave
 * the kernel's read — and with it the boot progress — hanging
 * forever; measured in the field at ~42–44 MB into the Debian
 * download. */
const PART_FETCH_TIMEOUT_MS = 45_000;
/** Total attempts per part before the fetch is given up. */
const PART_FETCH_MAX_ATTEMPTS = 4;

export class PartsDisk implements BlockDevice {
  readonly size: number;
  readonly readOnly = true;
  readonly flags = F_RO;
  readonly blockSize = 512;
  /** Bytes actually fetched over the network (for progress display). */
  fetchedBytes = 0;
  onPartFetched: ((fetchedBytes: number, totalBytes: number) => void) | null = null;

  private readonly baseUrl: string;
  private readonly entry: DistroManifestEntry;
  private readonly partSize: number;
  private readonly cache = new Map<number, Promise<Uint8Array>>();
  /** Parts already counted into fetchedBytes. The LRU holds fewer
   * parts than the image has, so evicted parts get re-fetched;
   * counting a part twice would push the progress past 100%. */
  private readonly fetchedParts = new Set<number>();

  constructor(baseUrl: string, entry: DistroManifestEntry, partSize: number) {
    this.baseUrl = baseUrl.replace(/\/?$/, "/");
    this.entry = entry;
    this.partSize = partSize;
    this.size = entry.size;
  }

  private part(index: number): Promise<Uint8Array> {
    const hit = this.cache.get(index);
    if (hit) {
      // Refresh LRU position.
      this.cache.delete(index);
      this.cache.set(index, hit);
      return hit;
    }
    const name = this.entry.parts[index];
    if (!name) return Promise.reject(new Error(`distro part ${index} out of range`));
    const pending = (async () => {
      const buf = await this.fetchPart(name);
      if (!this.fetchedParts.has(index)) {
        this.fetchedParts.add(index);
        this.fetchedBytes += buf.byteLength;
        this.onPartFetched?.(this.fetchedBytes, this.size);
      }
      return buf;
    })();
    this.cache.set(index, pending);
    if (this.cache.size > MAX_CACHED_PARTS) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined && oldest !== index) this.cache.delete(oldest);
    }
    // A failed fetch must not poison the cache.
    pending.catch(() => {
      if (this.cache.get(index) === pending) this.cache.delete(index);
    });
    return pending;
  }

  /**
   * Fetch one part with a per-attempt timeout and retries
   * (exponential backoff 1s → 2s → 4s). The abort signal covers the
   * body read too: the timer is only cleared once arrayBuffer() has
   * settled, so a connection that stalls mid-body is aborted the
   * same way as one that never answers. Bytes are counted by the
   * caller only after this resolves, so retries never double-count.
   * After the last attempt the error propagates, and part()'s
   * cache-cleanup keeps the failed part out of the cache.
   */
  private async fetchPart(name: string): Promise<Uint8Array> {
    let lastError: unknown;
    for (let attempt = 0; attempt < PART_FETCH_MAX_ATTEMPTS; attempt++) {
      if (attempt > 0) {
        const backoffMs = 1000 * 2 ** (attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), PART_FETCH_TIMEOUT_MS);
      try {
        const res = await fetch(`${this.baseUrl}${name}`, { signal: controller.signal });
        if (!res.ok) throw new Error(`distro part ${name}: HTTP ${res.status}`);
        return new Uint8Array(await res.arrayBuffer());
      } catch (err) {
        lastError = err;
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error(`distro part ${name}: fetch failed`);
  }

  /** Warm the first part (the boot region) ahead of the kernel start. */
  prefetchFirst(): void {
    void this.part(0).catch(() => undefined);
  }

  async read(off: number, views: Uint8Array[]): Promise<void> {
    let cursor = off;
    for (const view of views) {
      let written = 0;
      while (written < view.byteLength) {
        const partIndex = Math.floor(cursor / this.partSize);
        const inPart = cursor - partIndex * this.partSize;
        const part = await this.part(partIndex);
        const n = Math.min(part.byteLength - inPart, view.byteLength - written);
        if (n <= 0) throw new Error(`distro read past end at ${cursor}`);
        view.set(part.subarray(inPart, inPart + n), written);
        written += n;
        cursor += n;
      }
    }
  }

  write(): Promise<never> {
    return Promise.reject(new Error("distro disk is read-only"));
  }
}
