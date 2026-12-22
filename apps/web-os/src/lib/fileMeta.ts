import { useEffect, useState } from "react";

/**
 * ファイルのタグと色ラベル (Wave 11): a sidecar ledger for VFS
 * file metadata. The VFS record itself is NOT extended — tags and
 * labels live in one per-user localStorage map keyed by file id,
 * so existing stored files (and their vault sealing) are
 * untouched. Deleting a file leaves a harmless orphan entry that
 * is pruned the next time the map is written after a list pass.
 */

export interface FileMeta {
  tags: string[];
  /** Color label id (see FILE_LABELS) or null. */
  label: string | null;
}

export interface FileLabelDef {
  id: string;
  /** Label name — always shown as text next to the color. */
  name: string;
  /** Swatch / chip background. */
  color: string;
  /** Chip text color with enough contrast on `color`. */
  onColor: string;
}

export const FILE_LABELS: FileLabelDef[] = [
  { id: "red", name: "赤", color: "#e5484d", onColor: "#ffffff" },
  { id: "orange", name: "オレンジ", color: "#f76b15", onColor: "#ffffff" },
  { id: "yellow", name: "黄色", color: "#ffd60a", onColor: "#3a2e00" },
  { id: "green", name: "緑", color: "#30a46c", onColor: "#ffffff" },
  { id: "blue", name: "青", color: "#0091ff", onColor: "#ffffff" },
  { id: "purple", name: "紫", color: "#8e4ec6", onColor: "#ffffff" },
  { id: "gray", name: "グレー", color: "#8b8d98", onColor: "#ffffff" },
];

export function labelDef(id: string | null | undefined): FileLabelDef | null {
  if (!id) return null;
  return FILE_LABELS.find((l) => l.id === id) ?? null;
}

export const MAX_TAGS_PER_FILE = 8;
export const MAX_TAG_CHARS = 16;

const KEY = "webos.vfs.meta.v1";
type MetaMap = Record<string, FileMeta>;

const listeners = new Set<() => void>();
function notify(): void {
  listeners.forEach((fn) => fn());
}

export function loadFileMetaMap(): MetaMap {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as MetaMap;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: MetaMap = {};
    for (const [id, m] of Object.entries(parsed)) {
      if (!m || typeof m !== "object") continue;
      out[id] = {
        tags: Array.isArray(m.tags)
          ? m.tags.filter((x): x is string => typeof x === "string").slice(0, MAX_TAGS_PER_FILE)
          : [],
        label: typeof m.label === "string" && labelDef(m.label) ? m.label : null,
      };
    }
    return out;
  } catch {
    return {};
  }
}

function save(map: MetaMap): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
  notify();
}

export function fileMetaOf(map: MetaMap, fileId: string): FileMeta {
  return map[fileId] ?? { tags: [], label: null };
}

/** Normalize a tag candidate; returns null when unusable. */
export function cleanTag(raw: string): string | null {
  const tag = raw.trim().replace(/\s+/g, " ");
  if (!tag || tag.length > MAX_TAG_CHARS) return null;
  return tag;
}

export function setFileTags(fileId: string, tags: string[]): void {
  const map = loadFileMetaMap();
  const cleaned: string[] = [];
  for (const raw of tags) {
    const tag = cleanTag(raw);
    if (tag && !cleaned.includes(tag)) cleaned.push(tag);
    if (cleaned.length >= MAX_TAGS_PER_FILE) break;
  }
  const cur = fileMetaOf(map, fileId);
  if (cleaned.length === 0 && !cur.label) delete map[fileId];
  else map[fileId] = { tags: cleaned, label: cur.label };
  save(map);
}

export function setFileLabel(fileId: string, label: string | null): void {
  const map = loadFileMetaMap();
  const cur = fileMetaOf(map, fileId);
  const next = label && labelDef(label) ? label : null;
  if (cur.tags.length === 0 && !next) delete map[fileId];
  else map[fileId] = { tags: cur.tags, label: next };
  save(map);
}

/** Drop ledger entries for files that no longer exist. */
export function pruneFileMeta(liveIds: Set<string>): void {
  const map = loadFileMetaMap();
  let changed = false;
  for (const id of Object.keys(map)) {
    if (!liveIds.has(id)) {
      delete map[id];
      changed = true;
    }
  }
  if (changed) save(map);
}

export function useFileMetaMap(): MetaMap {
  const [map, setMap] = useState<MetaMap>(() => loadFileMetaMap());
  useEffect(() => {
    const fn = () => setMap(loadFileMetaMap());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return map;
}
