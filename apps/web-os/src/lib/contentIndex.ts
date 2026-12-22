import { subscribeVault, vaultEnabled, vaultKvGet, vaultUnlocked } from "./dataVault";
import { vfsList } from "./vfs";
import { fileMetaOf, labelDef, loadFileMetaMap } from "./fileMeta";
import { normalizeCandidate, searchVariants } from "./searchNormalize";

/**
 * Content index for Spotlight (Wave 10 A1): notes (title + body),
 * todo items and VFS file names, searched alongside apps.
 * 2026-12-18 (A-3): the index is provider-based (see
 * ContentProvider below) and also covers browser history and
 * calendar events.
 *
 * Privacy shape, per the queue spec:
 *   - The index lives only in memory; nothing is persisted.
 *   - With the data vault OFF, notes are read from their plain
 *     localStorage store, bodies included.
 *   - With the vault ON and UNLOCKED, notes come from the vault KV
 *     store, bodies included.
 *   - With the vault ON and LOCKED, bodies are never searched: the
 *     index falls back to the titles it already holds in memory
 *     from when the vault was readable this session (on a cold
 *     start with a locked vault there is simply nothing to find —
 *     the titles themselves live inside the vault).
 *   - Guest sessions only ever see the guest's own stores, because
 *     localStorage is per-user namespaced and the vault KV is
 *     per-user too.
 *
 * The index builds incrementally: each source loads in its own
 * step (scheduled with setTimeout so opening Spotlight never does
 * one big synchronous scan), and subscribers are notified as each
 * step lands so results can appear progressively.
 */

export type ContentKind = "note" | "todo" | "file" | "history" | "event";

export interface ContentEntry {
  kind: ContentKind;
  /** Note id / todo id (stringified) / VFS file id /
   *  history URL / calendar date key ("YYYY-MM-DD"). */
  id: string;
  title: string;
  /** Searchable body text (notes only; empty when title-only). */
  body: string;
  /** Display sub-line: folder path for files, state for todos. */
  sub: string;
  updated: number;
}

/**
 * Index provider (2026-12-18, A-3): one loader per kind. The
 * built-in kinds (todo / note / file / history / event) are
 * registered below; a future kind plugs in through
 * registerContentProvider without touching the build loop.
 * Loaders read the owning app's store directly (the same
 * pattern notes and todos always used) and must never throw.
 */
export interface ContentProvider {
  kind: ContentKind;
  load: () => ContentEntry[] | Promise<ContentEntry[]>;
}

const providers: ContentProvider[] = [];

export function registerContentProvider(provider: ContentProvider): void {
  if (!providers.some((p) => p.kind === provider.kind)) {
    providers.push(provider);
  }
}

interface NoteShape {
  id: string;
  title: string;
  body: string;
  updated: number;
}
interface TodoShape {
  id: number;
  text: string;
  done: boolean;
}

let entries: ContentEntry[] = [];
let built = false;
let building = false;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((fn) => fn());
}

export function subscribeContentIndex(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function readPlainNotes(): NoteShape[] {
  try {
    const raw = localStorage.getItem("webos.notes.v1");
    if (!raw) return [];
    const parsed = JSON.parse(raw) as NoteShape[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readTodos(): TodoShape[] {
  try {
    const raw = localStorage.getItem("webos.todo.items");
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TodoShape[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function loadNoteEntries(): Promise<ContentEntry[]> {
  let notes: NoteShape[] = [];
  let withBody = true;
  if (!vaultEnabled()) {
    notes = readPlainNotes();
  } else if (vaultUnlocked()) {
    try {
      const raw = await vaultKvGet("notes.v1");
      notes = raw ? (JSON.parse(raw) as NoteShape[]) : [];
    } catch {
      notes = [];
    }
  } else {
    // Locked vault: keep whatever titles this session already saw.
    withBody = false;
    notes = entries
      .filter((e) => e.kind === "note")
      .map((e) => ({ id: e.id, title: e.title, body: "", updated: e.updated }));
  }
  return notes.map((n) => ({
    kind: "note" as const,
    id: n.id,
    title: n.title || "（無題）",
    body: withBody ? n.body ?? "" : "",
    sub: "メモ",
    updated: n.updated ?? 0,
  }));
}

function loadTodoEntries(): ContentEntry[] {
  return readTodos().map((td) => ({
    kind: "todo" as const,
    id: String(td.id),
    title: td.text,
    body: "",
    sub: td.done ? "やること（完了）" : "やること",
    updated: 0,
  }));
}

async function loadFileEntries(): Promise<ContentEntry[]> {
  try {
    const files = await vfsList();
    // Wave 11: file tags (lib/fileMeta) join the index so a tag
    // name finds its files; the label name is indexed too.
    const meta = loadFileMetaMap();
    return files.map((f) => {
      const m = fileMetaOf(meta, f.id);
      const label = labelDef(m.label);
      const tagText = [...m.tags, ...(label ? [label.name] : [])].join(" ");
      return {
        kind: "file" as const,
        id: f.id,
        title: f.name,
        body: tagText,
        sub: f.folder ? `ファイル / ${f.folder}` : "ファイル",
        updated: f.updatedAt ?? 0,
      };
    });
  } catch {
    return [];
  }
}

interface HistoryShape {
  url: string;
  title: string;
  time: number;
}

/** Browser history (A-3): the browser app's own store
 *  ("webos.browserHistory", most recent last — read newest
 *  first and capped so a long history cannot flood results). */
function loadHistoryEntries(): ContentEntry[] {
  try {
    const raw = localStorage.getItem("webos.browserHistory");
    if (!raw) return [];
    const parsed = JSON.parse(raw) as HistoryShape[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((h) => h && typeof h.url === "string" && typeof h.time === "number")
      .slice(-150)
      .reverse()
      .map((h) => {
        let host = "";
        try {
          host = new URL(h.url).hostname;
        } catch {
          host = "";
        }
        return {
          kind: "history" as const,
          id: h.url,
          title: h.title || h.url,
          body: h.url,
          sub: host ? `履歴 / ${host}` : "履歴",
          updated: h.time,
        };
      });
  } catch {
    return [];
  }
}

interface CalMemoItem {
  time: string;
  text: string;
}
interface CalRule {
  id: number;
  kind: "weekly" | "monthly";
  weekday: number;
  day: number;
  time: string;
  text: string;
}

function dateKeyOf(y: number, m0: number, d: number): string {
  return `${y}-${String(m0 + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function dateKeyTime(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return 0;
  return new Date(y, m - 1, d).getTime();
}

/** Calendar events (A-3): the calendar app's day memos
 *  ("webos.calendar.v1" — a date key maps to a plain string or
 *  to {time, text} items, exactly the shapes CalendarApp's
 *  normalizeMemos accepts) plus one entry per recurring rule,
 *  aimed at its next occurrence. */
function loadEventEntries(): ContentEntry[] {
  const out: ContentEntry[] = [];
  try {
    const raw = localStorage.getItem("webos.calendar.v1");
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === "object") {
        for (const [key, v] of Object.entries(parsed)) {
          const items: CalMemoItem[] = [];
          if (typeof v === "string") {
            if (v.trim()) items.push({ time: "", text: v });
          } else if (Array.isArray(v)) {
            for (const x of v) {
              const it = x as CalMemoItem;
              if (it && typeof it.text === "string") {
                items.push({ time: typeof it.time === "string" ? it.time : "", text: it.text });
              }
            }
          }
          for (const it of items) {
            out.push({
              kind: "event" as const,
              id: key,
              title: it.text,
              body: "",
              sub: it.time ? `予定 / ${key} ${it.time}` : `予定 / ${key}`,
              updated: dateKeyTime(key),
            });
          }
        }
      }
    }
  } catch {
    /* a broken calendar store contributes no events */
  }
  try {
    const raw = localStorage.getItem("webos.calendar.recurring.v1");
    if (raw) {
      const rules = JSON.parse(raw) as CalRule[];
      if (Array.isArray(rules)) {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        for (const r of rules) {
          if (!r || typeof r.text !== "string") continue;
          let key = "";
          let sub = "";
          if (r.kind === "weekly") {
            const add = (r.weekday - today.getDay() + 7) % 7;
            const d = new Date(today);
            d.setDate(d.getDate() + add);
            key = dateKeyOf(d.getFullYear(), d.getMonth(), d.getDate());
            sub = `予定（毎週）/ ${key}`;
          } else {
            let d = new Date(today.getFullYear(), today.getMonth(), r.day);
            if (d.getTime() < today.getTime()) {
              d = new Date(today.getFullYear(), today.getMonth() + 1, r.day);
            }
            key = dateKeyOf(d.getFullYear(), d.getMonth(), d.getDate());
            sub = `予定（毎月）/ ${key}`;
          }
          out.push({
            kind: "event" as const,
            id: key,
            title: r.text,
            body: "",
            sub: r.time ? `${sub} ${r.time}` : sub,
            updated: dateKeyTime(key),
          });
        }
      }
    }
  } catch {
    /* recurring rules are optional */
  }
  return out;
}

registerContentProvider({ kind: "todo", load: loadTodoEntries });
registerContentProvider({ kind: "note", load: loadNoteEntries });
registerContentProvider({ kind: "file", load: loadFileEntries });
registerContentProvider({ kind: "history", load: loadHistoryEntries });
registerContentProvider({ kind: "event", load: loadEventEntries });

function replaceKind(kind: ContentKind, next: ContentEntry[]): void {
  entries = [...entries.filter((e) => e.kind !== kind), ...next];
  notify();
}

/** Build (or rebuild) the index in steps — one step per
 *  registered provider, staggered so opening Spotlight never
 *  does one big synchronous scan. Safe to call repeatedly;
 *  concurrent calls collapse into one build. */
export function ensureContentIndex(): void {
  if (building) return;
  building = true;
  let remaining = providers.length;
  const done = () => {
    remaining -= 1;
    if (remaining <= 0) {
      built = true;
      building = false;
      notify();
    }
  };
  if (remaining === 0) {
    built = true;
    building = false;
    return;
  }
  providers.forEach((provider, i) => {
    window.setTimeout(() => {
      void (async () => {
        try {
          replaceKind(provider.kind, await provider.load());
        } catch {
          /* a failed source simply contributes nothing */
        } finally {
          done();
        }
      })();
    }, i * 30);
  });
}

export function contentIndexReady(): boolean {
  return built;
}

/** Invalidate so the next ensureContentIndex() rebuilds (data may
 *  have changed under us: vault lock state, storage writes). */
export function invalidateContentIndex(): void {
  built = false;
}

if (typeof window !== "undefined") {
  subscribeVault(() => invalidateContentIndex());
  window.addEventListener("storage", () => invalidateContentIndex());
}

/** A search hit with the excerpt around the first match. */
export interface ContentHit {
  entry: ContentEntry;
  /** Excerpt with ~20 chars of context on each side (body hits). */
  snippet: string | null;
}

function excerptAround(text: string, needle: string): string | null {
  const hay = normalizeCandidate(text);
  const idx = hay.indexOf(needle);
  if (idx < 0) return null;
  // The normalised text can differ in length from the original
  // (NFKC folds), so map the index proportionally — good enough for
  // an excerpt window.
  const ratio = text.length / Math.max(1, hay.length);
  const center = Math.floor(idx * ratio);
  const start = Math.max(0, center - 20);
  const end = Math.min(text.length, center + needle.length + 20);
  return `${start > 0 ? "…" : ""}${text.slice(start, end).replace(/\s+/g, " ")}${end < text.length ? "…" : ""}`;
}

export function searchContent(query: string, limit = 6): ContentHit[] {
  const variants = searchVariants(query);
  if (variants.length === 0) return [];
  const hits: ContentHit[] = [];
  for (const entry of entries) {
    const titleNorm = normalizeCandidate(entry.title);
    const titleHit = variants.some((v) => titleNorm.includes(v));
    let snippet: string | null = null;
    if (!titleHit && entry.body) {
      for (const v of variants) {
        snippet = excerptAround(entry.body, v);
        if (snippet) break;
      }
    }
    if (titleHit || snippet) hits.push({ entry, snippet });
    if (hits.length >= limit) break;
  }
  return hits;
}
