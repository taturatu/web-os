import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { strFromU8, unzipSync, type Unzipped } from "fflate";

import { t } from "../lib/i18n";
import "./i18n/EbookApp";

/**
 * E-book & Comic Reader (電子書籍・漫画リーダー) — Wave 5 (2026-12-13).
 *
 * Imports EPUB / CBZ / ZIP-of-images files, keeps a bookshelf, and
 * reads them in-app:
 *  - EPUB: unzipped with fflate; container.xml -> OPF -> spine order.
 *    XHTML chapters are rendered as sanitised HTML (scripts and other
 *    active content removed, book CSS kept after a light filter),
 *    images are served from the archive as blob URLs, internal links
 *    jump between chapters, and both EPUB 3 nav and EPUB 2 NCX tables
 *    of contents are supported.
 *  - CBZ / image ZIP: pages in natural sort order, with single-page,
 *    two-page spread and vertical-scroll modes; keyboard and tap
 *    navigation.
 * Reading position (a bookmark per book), shelf metadata and reader
 * settings persist in localStorage under webos.ebook.*; the book
 * files themselves are Blobs in a dedicated IndexedDB database
 * (webos-ebook-library), since localStorage cannot hold them.
 * Unsupported or corrupt files surface the concrete reason.
 */

const LIBRARY_KEY = "webos.ebook.library";
const PROGRESS_KEY = "webos.ebook.progress";
const BOOKMARKS_KEY = "webos.ebook.bookmarks";
const SETTINGS_KEY = "webos.ebook.settings";
const DB_NAME = "webos-ebook-library";
const DB_STORE = "books";

type BookKind = "epub" | "cbz";
type ViewMode = "single" | "spread" | "scroll";

interface BookMeta {
  id: string;
  title: string;
  author: string;
  kind: BookKind;
  fileName: string;
  size: number;
  addedAt: number;
  /** Spine chapter count (EPUB) or page count (CBZ). */
  count: number;
}

interface Progress {
  index: number;
  at: number;
}

interface Settings {
  fontSize: number;
  /** EPUB line-height multiplier (1.4–2.6). */
  lineHeight: number;
  night: boolean;
  mode: ViewMode;
}

/** A user-placed bookmark (distinct from the automatic reading position). */
interface Bookmark {
  index: number;
  label: string;
  at: number;
}

type ShelfSort = "added" | "title" | "author" | "size";

interface TocEntry {
  label: string;
  chapterIndex: number;
}

interface EpubBook {
  kind: "epub";
  files: Unzipped;
  opfDir: string;
  chapters: string[]; // resolved zip paths, spine order
  toc: TocEntry[];
  coverPath: string | null;
}

interface CbzBook {
  kind: "cbz";
  files: Unzipped;
  pages: string[]; // resolved zip paths, natural order
}

type OpenBook = EpubBook | CbzBook;

/* ---------- localStorage helpers ---------- */

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable — shelf metadata is best-effort */
  }
}

/* ---------- IndexedDB book store ---------- */

function openBookDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(DB_STORE)) {
        req.result.createObjectStore(DB_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPutBook(id: string, blob: Blob): Promise<void> {
  const db = await openBookDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).put({ id, blob });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

async function idbGetBook(id: string): Promise<Blob | undefined> {
  const db = await openBookDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(DB_STORE, "readonly").objectStore(DB_STORE).get(id);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as { blob?: Blob } | undefined)?.blob);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

async function idbDeleteBook(id: string): Promise<void> {
  const db = await openBookDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

/* ---------- zip path helpers ---------- */

function findKey(files: Unzipped, suffix: string): string | undefined {
  const lower = suffix.toLowerCase();
  return Object.keys(files).find((k) => k.toLowerCase().endsWith(lower));
}

function dirOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i >= 0 ? path.slice(0, i + 1) : "";
}

/** Resolve `rel` against the directory of `basePath`, normalising . and ... */
function resolvePath(basePath: string, rel: string): string {
  const clean = rel.split("#")[0].split("?")[0];
  let decoded = clean;
  try {
    decoded = decodeURIComponent(clean);
  } catch {
    /* keep raw */
  }
  if (decoded.startsWith("/")) return decoded.slice(1);
  const parts = (dirOf(basePath) + decoded).split("/");
  const out: string[] = [];
  for (const part of parts) {
    if (part === "." || part === "") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

function lookupFile(files: Unzipped, path: string): Uint8Array | undefined {
  if (files[path]) return files[path];
  const lower = path.toLowerCase();
  const key = Object.keys(files).find((k) => k.toLowerCase() === lower);
  return key ? files[key] : undefined;
}

function naturalCompare(a: string, b: string): number {
  const ax = a.match(/(\d+|\D+)/g) ?? [];
  const bx = b.match(/(\d+|\D+)/g) ?? [];
  for (let i = 0; i < Math.max(ax.length, bx.length); i++) {
    if (ax[i] === undefined) return -1;
    if (bx[i] === undefined) return 1;
    const an = /^\d+$/.test(ax[i]) ? parseInt(ax[i], 10) : NaN;
    const bn = /^\d+$/.test(bx[i]) ? parseInt(bx[i], 10) : NaN;
    if (!Number.isNaN(an) && !Number.isNaN(bn)) {
      if (an !== bn) return an - bn;
    } else if (ax[i] !== bx[i]) {
      return ax[i] < bx[i] ? -1 : 1;
    }
  }
  return 0;
}

const IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "gif", "webp", "avif", "bmp"]);
const IMAGE_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
};

function isImagePath(path: string): boolean {
  if (path.startsWith("__MACOSX/")) return false;
  const base = path.split("/").pop() ?? "";
  if (base.startsWith(".")) return false;
  const ext = base.split(".").pop()?.toLowerCase() ?? "";
  return IMAGE_EXTS.has(ext);
}

/* ---------- EPUB parsing ---------- */

function parseXml(text: string): Document {
  return new DOMParser().parseFromString(text, "text/xml");
}

function parseEpub(files: Unzipped): { book: EpubBook; title: string; author: string } {
  const containerPath = findKey(files, "META-INF/container.xml");
  if (!containerPath) throw new Error(t("EPUBの構成ファイル container.xml が見つかりませんでした"));
  const container = parseXml(strFromU8(files[containerPath]));
  const rootfile = container.querySelector("rootfile");
  const opfPath = rootfile?.getAttribute("full-path");
  if (!opfPath || !files[opfPath]) throw new Error(t("EPUBの目次情報（OPF）が見つかりませんでした"));
  const opfDir = dirOf(opfPath);
  const opf = parseXml(strFromU8(files[opfPath]));

  const title = opf.querySelector("metadata > title")?.textContent?.trim() ?? "";
  const author = opf.querySelector("metadata > creator")?.textContent?.trim() ?? "";

  interface ManifestItem {
    href: string;
    mediaType: string;
    properties: string;
  }
  const manifest = new Map<string, ManifestItem>();
  opf.querySelectorAll("manifest > item").forEach((item) => {
    const id = item.getAttribute("id");
    const href = item.getAttribute("href");
    if (id && href) {
      manifest.set(id, {
        href: resolvePath(opfPath, href),
        mediaType: item.getAttribute("media-type") ?? "",
        properties: item.getAttribute("properties") ?? "",
      });
    }
  });

  const chapters: string[] = [];
  opf.querySelectorAll("spine > itemref").forEach((ref) => {
    const item = manifest.get(ref.getAttribute("idref") ?? "");
    if (item && /xhtml|html/i.test(item.mediaType)) chapters.push(item.href);
  });
  if (chapters.length === 0) throw new Error(t("表示できる本文がありませんでした"));
  const chapterIndexByPath = new Map(chapters.map((p, i) => [p.toLowerCase(), i]));

  // Cover: EPUB 3 properties="cover-image", else EPUB 2 <meta name="cover">.
  let coverPath: string | null = null;
  for (const item of manifest.values()) {
    if (item.properties.split(/\s+/).includes("cover-image")) coverPath = item.href;
  }
  if (!coverPath) {
    const coverId = opf.querySelector("metadata > meta[name='cover']")?.getAttribute("content");
    if (coverId && manifest.has(coverId)) coverPath = manifest.get(coverId)!.href;
  }

  // TOC: EPUB 3 nav document first, then EPUB 2 NCX.
  const toc: TocEntry[] = [];
  const navItem = [...manifest.values()].find((i) => i.properties.split(/\s+/).includes("nav"));
  if (navItem && files[navItem.href]) {
    const navDoc = new DOMParser().parseFromString(strFromU8(files[navItem.href]), "text/html");
    navDoc.querySelectorAll("nav a[href]").forEach((a) => {
      const target = resolvePath(navItem.href, a.getAttribute("href")!);
      const idx = chapterIndexByPath.get(target.toLowerCase());
      const label = (a.textContent ?? "").trim();
      if (idx !== undefined && label) toc.push({ label, chapterIndex: idx });
    });
  }
  if (toc.length === 0) {
    const spineEl = opf.querySelector("spine");
    const ncxId = spineEl?.getAttribute("toc");
    const ncxItem = ncxId ? manifest.get(ncxId) : [...manifest.values()].find((i) => i.mediaType.includes("ncx"));
    if (ncxItem && files[ncxItem.href]) {
      const ncx = parseXml(strFromU8(files[ncxItem.href]));
      ncx.querySelectorAll("navPoint").forEach((point) => {
        const src = point.querySelector("content")?.getAttribute("src");
        const label = point.querySelector("navLabel > text")?.textContent?.trim() ?? "";
        if (src && label) {
          const idx = chapterIndexByPath.get(resolvePath(ncxItem.href, src).toLowerCase());
          if (idx !== undefined) toc.push({ label, chapterIndex: idx });
        }
      });
    }
  }

  return { book: { kind: "epub", files, opfDir, chapters, toc, coverPath }, title, author };
}

function parseCbz(files: Unzipped): CbzBook {
  const pages = Object.keys(files).filter(isImagePath).sort(naturalCompare);
  if (pages.length === 0) throw new Error(t("画像ファイルが含まれていませんでした"));
  return { kind: "cbz", files, pages };
}

/** Detect the real kind from the archive contents (a .zip may be either). */
function parseArchive(files: Unzipped): { book: OpenBook; title: string; author: string } {
  if (findKey(files, "META-INF/container.xml")) {
    return parseEpub(files);
  }
  const cbz = parseCbz(files); // throws the "no images" reason when empty
  return { book: cbz, title: "", author: "" };
}

/* ---------- chapter rendering (EPUB) ---------- */

/** Light CSS filter: drop constructs that can run code or phone home. */
function sanitizeCss(css: string): string {
  return css
    .replace(/@import[^;]+;/gi, "")
    .replace(/expression\s*\([^)]*\)/gi, "")
    .replace(/javascript\s*:/gi, "")
    .replace(/behavior\s*:[^;]+;?/gi, "")
    .replace(/-moz-binding\s*:[^;]+;?/gi, "");
}

interface RenderedChapter {
  html: string;
  css: string;
}

function renderChapter(
  book: EpubBook,
  chapterPath: string,
  makeUrl: (path: string, mime: string) => string | null,
): RenderedChapter {
  const bytes = lookupFile(book.files, chapterPath);
  if (!bytes) return { html: "", css: "" };
  const doc = new DOMParser().parseFromString(strFromU8(bytes), "text/html");

  // Book stylesheets: <style> blocks plus linked CSS in the chapter head.
  const cssParts: string[] = [];
  doc.querySelectorAll("style").forEach((s) => {
    if (s.textContent) cssParts.push(s.textContent);
  });
  doc.querySelectorAll<HTMLLinkElement>("link[rel~='stylesheet'][href]").forEach((link) => {
    const cssPath = resolvePath(chapterPath, link.getAttribute("href")!);
    const cssBytes = lookupFile(book.files, cssPath);
    if (cssBytes) cssParts.push(strFromU8(cssBytes));
  });
  // Resolve url(...) in the CSS against the archive (fonts / images).
  const css = cssParts
    .map((part) =>
      sanitizeCss(part).replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (whole, _q: string, ref: string) => {
        const r = ref.trim();
        if (!r || r.startsWith("data:") || r.startsWith("#")) return whole;
        const assetPath = resolvePath(chapterPath, r);
        const ext = assetPath.split(".").pop()?.toLowerCase() ?? "";
        const url = makeUrl(assetPath, IMAGE_MIME[ext] ?? "application/octet-stream");
        return url ? `url("${url}")` : whole;
      }),
    )
    .join("\n");

  const body = doc.body;
  if (!body) return { html: "", css };
  body.querySelectorAll("script, iframe, object, embed, form, link, style, title").forEach((el) => el.remove());
  body.querySelectorAll("*").forEach((el) => {
    for (const attr of [...el.attributes]) {
      if (attr.name.toLowerCase().startsWith("on")) el.removeAttribute(attr.name);
    }
  });
  body.querySelectorAll<HTMLImageElement>("img[src]").forEach((img) => {
    const target = resolvePath(chapterPath, img.getAttribute("src")!);
    const ext = target.split(".").pop()?.toLowerCase() ?? "";
    const url = makeUrl(target, IMAGE_MIME[ext] ?? "image/jpeg");
    if (url) img.setAttribute("src", url);
    else img.removeAttribute("src");
    img.removeAttribute("srcset");
  });
  body.querySelectorAll("image").forEach((img) => {
    const href = img.getAttribute("xlink:href") ?? img.getAttribute("href");
    if (href) {
      const target = resolvePath(chapterPath, href);
      const url = makeUrl(target, "image/svg+xml");
      if (url) img.setAttribute("href", url);
    }
  });
  // Internal links become data-chapter jumps handled by the reader.
  body.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((a) => {
    const href = a.getAttribute("href")!;
    if (/^(https?:|mailto:|#)/i.test(href)) {
      if (href.startsWith("#")) a.removeAttribute("href");
      return;
    }
    const target = resolvePath(chapterPath, href);
    const idx = book.chapters.findIndex((p) => p.toLowerCase() === target.toLowerCase());
    if (idx >= 0) {
      a.setAttribute("data-chapter", String(idx));
      a.setAttribute("href", "#");
    } else {
      a.removeAttribute("href");
    }
  });
  return { html: body.innerHTML, css };
}

/* ---------- component ---------- */

const btnCls =
  "rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50";
const subBtnCls =
  "rounded-lg bg-black/5 px-3 py-1.5 text-sm text-slate-700 hover:bg-black/10 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15";
const modeBtnCls = (active: boolean) =>
  `rounded-lg px-3 py-1.5 text-sm ${active ? "bg-sky-600 font-medium text-white" : "bg-black/5 text-slate-700 hover:bg-black/10 dark:bg-white/10 dark:text-slate-200"}`;

let seq = 0;
const nextBookId = () => `b-${Date.now().toString(36)}-${seq++}`;

export default function EbookApp() {
  const [library, setLibrary] = useState<BookMeta[]>(() => loadJson(LIBRARY_KEY, []));
  const [progress, setProgress] = useState<Record<string, Progress>>(() => loadJson(PROGRESS_KEY, {}));
  const [settings, setSettings] = useState<Settings>(() => ({
    // Merge over defaults so settings saved before lineHeight existed
    // still get a sane value.
    fontSize: 17,
    lineHeight: 1.9,
    night: false,
    mode: "single" as ViewMode,
    ...loadJson<Partial<Settings>>(SETTINGS_KEY, {}),
  }));
  const [bookmarks, setBookmarks] = useState<Record<string, Bookmark[]>>(() =>
    loadJson(BOOKMARKS_KEY, {}),
  );
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [shelfQuery, setShelfQuery] = useState("");
  const [shelfSort, setShelfSort] = useState<ShelfSort>("added");
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [covers, setCovers] = useState<Record<string, string>>({});

  const [openMeta, setOpenMeta] = useState<BookMeta | null>(null);
  const [openBook, setOpenBook] = useState<OpenBook | null>(null);
  const [index, setIndex] = useState(0);
  const [tocOpen, setTocOpen] = useState(false);
  const [loadingBook, setLoadingBook] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);

  const revokeUrls = useCallback(() => {
    for (const u of objectUrlsRef.current) URL.revokeObjectURL(u);
    objectUrlsRef.current = [];
  }, []);

  const makeBlobUrl = useCallback(
    (book: OpenBook, path: string, mime: string): string | null => {
      const bytes = lookupFile(book.files, path);
      if (!bytes) return null;
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
      objectUrlsRef.current.push(url);
      // Bound the live blob URLs: older chapters'/pages' URLs are
      // revoked past a generous cap (revisiting a page re-creates its
      // URL on render). All URLs are revoked on book close / unmount.
      if (objectUrlsRef.current.length > 400) {
        const stale = objectUrlsRef.current.splice(0, objectUrlsRef.current.length - 400);
        for (const u of stale) URL.revokeObjectURL(u);
      }
      return url;
    },
    [],
  );

  useEffect(() => () => revokeUrls(), [revokeUrls]);

  /* ----- shelf covers (first page / EPUB cover), best-effort ----- */
  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    void (async () => {
      const next: Record<string, string> = {};
      for (const meta of library) {
        if (covers[meta.id]) continue;
        try {
          const blob = await idbGetBook(meta.id);
          if (!blob) continue;
          const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
          let coverPath: string | null = null;
          if (meta.kind === "epub") {
            coverPath = parseEpub(files).book.coverPath;
          } else {
            coverPath = parseCbz(files).pages[0] ?? null;
          }
          const bytes = coverPath ? lookupFile(files, coverPath) : undefined;
          if (bytes && !cancelled) {
            const ext = coverPath!.split(".").pop()?.toLowerCase() ?? "";
            const url = URL.createObjectURL(
              new Blob([bytes as BlobPart], { type: IMAGE_MIME[ext] ?? "image/jpeg" }),
            );
            urls.push(url);
            next[meta.id] = url;
          }
        } catch {
          /* a book whose cover cannot be read still opens from the shelf */
        }
      }
      if (!cancelled && Object.keys(next).length > 0) {
        setCovers((prev) => ({ ...prev, ...next }));
      }
    })();
    return () => {
      cancelled = true;
      for (const u of urls) URL.revokeObjectURL(u);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [library]);

  /* ----- import ----- */

  const importFile = async (file: File) => {
    setError(null);
    const lower = file.name.toLowerCase();
    if (!/\.(epub|cbz|zip)$/.test(lower)) {
      setError(t("対応していない形式です。対応形式は EPUB / CBZ / ZIP（画像入り）です。"));
      return;
    }
    setImporting(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
        throw new Error(t("ZIPの中に画像もEPUBの構成も見つかりませんでした"));
      }
      let files: Unzipped;
      try {
        files = unzipSync(bytes);
      } catch (e) {
        throw new Error(e instanceof Error ? e.message : String(e));
      }
      const parsed = parseArchive(files);
      const book = parsed.book;
      const id = nextBookId();
      await idbPutBook(id, file);
      const meta: BookMeta = {
        id,
        title: parsed.title || file.name.replace(/\.(epub|cbz|zip)$/i, ""),
        author: parsed.author || t("著者不明"),
        kind: book.kind,
        fileName: file.name,
        size: file.size,
        addedAt: Date.now(),
        count: book.kind === "epub" ? book.chapters.length : book.pages.length,
      };
      setLibrary((prev) => {
        const next = [meta, ...prev];
        saveJson(LIBRARY_KEY, next);
        return next;
      });
    } catch (e) {
      setError(
        t("本を追加できませんでした: {reason}", {
          reason: e instanceof Error ? e.message : String(e),
        }),
      );
    } finally {
      setImporting(false);
    }
  };

  const deleteBook = async (meta: BookMeta) => {
    if (!window.confirm(t("この本を削除しますか？"))) return;
    await idbDeleteBook(meta.id).catch(() => undefined);
    setLibrary((prev) => {
      const next = prev.filter((b) => b.id !== meta.id);
      saveJson(LIBRARY_KEY, next);
      return next;
    });
    setProgress((prev) => {
      const next = { ...prev };
      delete next[meta.id];
      saveJson(PROGRESS_KEY, next);
      return next;
    });
    setBookmarks((prev) => {
      const next = { ...prev };
      delete next[meta.id];
      saveJson(BOOKMARKS_KEY, next);
      return next;
    });
    if (covers[meta.id]) URL.revokeObjectURL(covers[meta.id]);
  };

  /* ----- open / close ----- */

  const openBookByMeta = async (meta: BookMeta, startIndex?: number) => {
    setError(null);
    setLoadingBook(true);
    try {
      const blob = await idbGetBook(meta.id);
      if (!blob) throw new Error(t("保存データが見つかりませんでした"));
      const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
      const parsed = parseArchive(files);
      revokeUrls();
      setOpenBook(parsed.book);
      setOpenMeta(meta);
      setIndex(startIndex ?? progress[meta.id]?.index ?? 0);
      setTocOpen(false);
      setBookmarksOpen(false);
    } catch (e) {
      setError(
        t("ファイルを開けませんでした: {reason}", {
          reason: e instanceof Error ? e.message : String(e),
        }),
      );
    } finally {
      setLoadingBook(false);
    }
  };

  const closeBook = () => {
    revokeUrls();
    setOpenBook(null);
    setOpenMeta(null);
    setTocOpen(false);
    setBookmarksOpen(false);
  };

  /* ----- user bookmarks (per book, persisted) ----- */
  const currentBookmarks = openMeta ? (bookmarks[openMeta.id] ?? []) : [];
  const hasBookmarkHere = currentBookmarks.some((b) => b.index === index);

  const toggleBookmarkHere = () => {
    if (!openMeta || !openBook) return;
    setBookmarks((prev) => {
      const list = prev[openMeta.id] ?? [];
      const nextList = list.some((b) => b.index === index)
        ? list.filter((b) => b.index !== index)
        : [
            ...list,
            {
              index,
              label:
                openBook.kind === "epub"
                  ? (openBook.toc.find((e) => e.chapterIndex === index)?.label ??
                    t("{current} / {total} 章", { current: index + 1, total: openBook.chapters.length }))
                  : t("{current} / {total} ページ", {
                      current: index + 1,
                      total: openBook.pages.length,
                    }),
              at: Date.now(),
            },
          ].sort((a, b) => a.index - b.index);
      const next = { ...prev, [openMeta.id]: nextList };
      saveJson(BOOKMARKS_KEY, next);
      return next;
    });
  };

  const removeBookmark = (bookmarkIndex: number) => {
    if (!openMeta) return;
    setBookmarks((prev) => {
      const next = {
        ...prev,
        [openMeta.id]: (prev[openMeta.id] ?? []).filter((b) => b.index !== bookmarkIndex),
      };
      saveJson(BOOKMARKS_KEY, next);
      return next;
    });
  };

  /* ----- shelf search / sort ----- */
  const visibleLibrary = useMemo(() => {
    const q = shelfQuery.trim().toLowerCase();
    const filtered = q
      ? library.filter(
          (b) => b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q),
        )
      : [...library];
    switch (shelfSort) {
      case "title":
        return filtered.sort((a, b) => a.title.localeCompare(b.title, "ja"));
      case "author":
        return filtered.sort((a, b) => a.author.localeCompare(b.author, "ja"));
      case "size":
        return filtered.sort((a, b) => b.size - a.size);
      default:
        return filtered.sort((a, b) => b.addedAt - a.addedAt);
    }
  }, [library, shelfQuery, shelfSort]);

  const total = openBook ? (openBook.kind === "epub" ? openBook.chapters.length : openBook.pages.length) : 0;

  const goTo = useCallback(
    (next: number) => {
      if (!openMeta || total === 0) return;
      const clamped = Math.max(0, Math.min(total - 1, next));
      setIndex(clamped);
      setProgress((prev) => {
        const updated = { ...prev, [openMeta.id]: { index: clamped, at: Date.now() } };
        saveJson(PROGRESS_KEY, updated);
        return updated;
      });
      if (scrollRef.current) {
        const pageEl =
          openBook?.kind === "cbz" && settings.mode === "scroll" ? pageRefs.current[clamped] : null;
        scrollRef.current.scrollTop = pageEl ? pageEl.offsetTop : 0;
      }
    },
    [openMeta, openBook, settings.mode, total],
  );

  const nextPage = useCallback(() => {
    const step = openBook?.kind === "cbz" && settings.mode === "spread" ? 2 : 1;
    goTo(index + step);
  }, [goTo, index, openBook, settings.mode]);

  const prevPage = useCallback(() => {
    const step = openBook?.kind === "cbz" && settings.mode === "spread" ? 2 : 1;
    goTo(index - step);
  }, [goTo, index, openBook, settings.mode]);

  /* ----- keyboard navigation ----- */
  useEffect(() => {
    if (!openBook) return;
    const onKey = (e: KeyboardEvent) => {
      if (settings.mode === "scroll" && openBook.kind === "cbz") return;
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        nextPage();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        prevPage();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openBook, nextPage, prevPage, settings.mode]);

  /* ----- EPUB chapter rendering ----- */
  const renderedChapter = useMemo<RenderedChapter | null>(() => {
    if (!openBook || openBook.kind !== "epub") return null;
    return renderChapter(openBook, openBook.chapters[index], (path, mime) =>
      makeBlobUrl(openBook, path, mime),
    );
  }, [openBook, index, makeBlobUrl]);

  /* ----- CBZ page URLs for the current view ----- */
  const cbzUrls = useMemo<(string | null)[]>(() => {
    if (!openBook || openBook.kind !== "cbz") return [];
    if (settings.mode === "scroll") {
      return openBook.pages.map((p) => {
        const ext = p.split(".").pop()?.toLowerCase() ?? "";
        return makeBlobUrl(openBook, p, IMAGE_MIME[ext] ?? "image/jpeg");
      });
    }
    const wanted = settings.mode === "spread" ? [index, index + 1] : [index];
    return wanted
      .filter((i) => i < openBook.pages.length)
      .map((i) => {
        const p = openBook.pages[i];
        const ext = p.split(".").pop()?.toLowerCase() ?? "";
        return makeBlobUrl(openBook, p, IMAGE_MIME[ext] ?? "image/jpeg");
      });
  }, [openBook, index, settings.mode, makeBlobUrl]);

  /* ----- scroll-mode position tracking (bookmark) ----- */
  const onScrollModeScroll = () => {
    if (!openMeta || !scrollRef.current) return;
    const top = scrollRef.current.scrollTop;
    let currentIdx = 0;
    pageRefs.current.forEach((el, i) => {
      if (el && el.offsetTop <= top + 48) currentIdx = i;
    });
    if (currentIdx !== index) {
      setIndex(currentIdx);
      setProgress((prev) => {
        const updated = { ...prev, [openMeta.id]: { index: currentIdx, at: Date.now() } };
        saveJson(PROGRESS_KEY, updated);
        return updated;
      });
    }
  };

  // In scroll mode, jump to the bookmarked page once after opening.
  useEffect(() => {
    if (openBook?.kind === "cbz" && settings.mode === "scroll" && index > 0) {
      const el = pageRefs.current[index];
      if (el && scrollRef.current) scrollRef.current.scrollTop = el.offsetTop;
    }
    // Only on book/mode change, not on every index update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openBook, settings.mode]);

  const updateSettings = (patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveJson(SETTINGS_KEY, next);
      return next;
    });
  };

  const onReaderTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (openBook?.kind === "cbz" && settings.mode === "scroll") return;
    if ((e.target as HTMLElement).closest("a, button, input")) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    if (x < 0.33) prevPage();
    else if (x > 0.66) nextPage();
  };

  const readerBg = settings.night ? "bg-neutral-900 text-neutral-200" : "bg-[#fdf8ee] text-slate-800";

  /* ================= shelf view ================= */
  if (!openBook) {
    return (
      <div className="flex h-full flex-col bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
        <div className="flex items-center gap-3 border-b border-black/10 p-4 dark:border-white/10">
          <h1 className="text-lg font-bold">{t("電子書籍・漫画リーダー")}</h1>
          <span className="text-xs text-slate-400">{t("しおりは自動で保存されます")}</span>
          <button
            type="button"
            className={`${btnCls} ml-auto`}
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
          >
            {importing ? t("読み込み中…") : t("本を追加")}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".epub,.cbz,.zip,application/epub+zip,application/zip"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void importFile(f);
            }}
          />
        </div>
        {library.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-black/10 px-4 py-2 dark:border-white/10">
            <input
              type="search"
              value={shelfQuery}
              onChange={(e) => setShelfQuery(e.target.value)}
              placeholder={t("タイトル・著者で検索")}
              aria-label={t("タイトル・著者で検索")}
              className="min-w-40 flex-1 rounded-lg border border-black/10 bg-white/70 px-3 py-1.5 text-sm dark:border-white/10 dark:bg-white/5"
            />
            <label className="flex items-center gap-1 text-xs">
              {t("並び替え")}
              <select
                value={shelfSort}
                onChange={(e) => setShelfSort(e.target.value as ShelfSort)}
                className="rounded-lg border border-black/10 bg-white/70 px-2 py-1.5 text-sm dark:border-white/10 dark:bg-white/5"
              >
                <option value="added">{t("追加が新しい順")}</option>
                <option value="title">{t("タイトル順")}</option>
                <option value="author">{t("著者順")}</option>
                <option value="size">{t("サイズが大きい順")}</option>
              </select>
            </label>
          </div>
        )}
        {error && (
          <p className="mx-4 mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-300">
            {error}
          </p>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {library.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t("本棚は空です。EPUB / CBZ / ZIP（画像入り）ファイルを追加してください。")}
            </p>
          ) : visibleLibrary.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t("該当する本がありません")}</p>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {visibleLibrary.map((meta) => (
                <li
                  key={meta.id}
                  className="flex flex-col rounded-xl border border-black/10 bg-white/70 p-3 dark:border-white/10 dark:bg-white/5"
                >
                  <button
                    type="button"
                    className="flex flex-1 flex-col items-start text-left"
                    onClick={() => void openBookByMeta(meta)}
                    disabled={loadingBook}
                  >
                    {covers[meta.id] ? (
                      <img
                        src={covers[meta.id]}
                        alt=""
                        className="mb-2 aspect-[3/4] w-full rounded object-cover"
                      />
                    ) : (
                      <div className="mb-2 flex aspect-[3/4] w-full items-center justify-center rounded bg-black/5 text-2xl dark:bg-white/10">
                        <LucideGlyph name={meta.kind === "epub" ? "book-open" : "folder-open"} size={15} />
                      </div>
                    )}
                    <span className="line-clamp-2 text-sm font-medium">{meta.title}</span>
                    <span className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{meta.author}</span>
                    <span className="mt-0.5 text-xs text-slate-400">
                      {meta.kind.toUpperCase()} / {meta.count}
                      {meta.kind === "epub" ? " chapters" : " pages"} /{" "}
                      {(meta.size / 1024 / 1024).toFixed(1)} MB
                    </span>
                    {(bookmarks[meta.id]?.length ?? 0) > 0 && (
                      <span className="mt-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-300">
                        🔖 {t("しおり {count} 件", { count: bookmarks[meta.id].length })}
                      </span>
                    )}
                    {progress[meta.id] && progress[meta.id].index > 0 && (
                      <span className="mt-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-xs text-sky-600 dark:text-sky-300">
                        {t("続きから")}:{" "}
                        {meta.kind === "epub"
                          ? t("{current} / {total} 章", {
                              current: progress[meta.id].index + 1,
                              total: meta.count,
                            })
                          : t("{current} / {total} ページ", {
                              current: progress[meta.id].index + 1,
                              total: meta.count,
                            })}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    className={`${subBtnCls} mt-2 self-start`}
                    onClick={() => void deleteBook(meta)}
                  >
                    {t("削除")}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  /* ================= reader view ================= */
  const isEpub = openBook.kind === "epub";
  const toc = isEpub ? openBook.toc : [];

  return (
    <div className={`flex h-full flex-col ${settings.night ? "bg-neutral-950 text-neutral-100" : "bg-slate-100 text-slate-800"}`}>
      <div className="flex flex-wrap items-center gap-2 border-b border-black/10 bg-white/70 px-3 py-2 dark:border-white/10 dark:bg-white/5">
        <button type="button" className={subBtnCls} onClick={closeBook}>
          {t("本棚に戻る")}
        </button>
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{openMeta?.title}</span>
        {isEpub && (
          <button type="button" className={subBtnCls} onClick={() => setTocOpen((v) => !v)}>
            {t("目次")}
          </button>
        )}
        <button
          type="button"
          className={subBtnCls}
          onClick={toggleBookmarkHere}
          aria-pressed={hasBookmarkHere}
          title={hasBookmarkHere ? t("しおりを外す") : t("しおりを追加")}
        >
          {hasBookmarkHere ? `🔖 ${t("しおりを外す")}` : `🔖 ${t("しおりを追加")}`}
        </button>
        <button
          type="button"
          className={subBtnCls}
          onClick={() => setBookmarksOpen((v) => !v)}
          aria-expanded={bookmarksOpen}
        >
          {t("しおり一覧")} ({currentBookmarks.length})
        </button>
        {!isEpub && (
          <div className="flex gap-1">
            <button type="button" className={modeBtnCls(settings.mode === "single")} onClick={() => updateSettings({ mode: "single" })}>
              {t("単ページ")}
            </button>
            <button type="button" className={modeBtnCls(settings.mode === "spread")} onClick={() => updateSettings({ mode: "spread" })}>
              {t("見開き")}
            </button>
            <button type="button" className={modeBtnCls(settings.mode === "scroll")} onClick={() => updateSettings({ mode: "scroll" })}>
              {t("縦スクロール")}
            </button>
          </div>
        )}
        {isEpub && (
          <label className="flex items-center gap-1 text-xs">
            {t("文字サイズ")}
            <input
              type="range"
              min={12}
              max={28}
              value={settings.fontSize}
              onChange={(e) => updateSettings({ fontSize: Number(e.target.value) })}
            />
            <span className="tabular-nums">{settings.fontSize}px</span>
          </label>
        )}
        {isEpub && (
          <label className="flex items-center gap-1 text-xs">
            {t("行間")}
            <input
              type="range"
              min={1.4}
              max={2.6}
              step={0.1}
              value={settings.lineHeight}
              onChange={(e) => updateSettings({ lineHeight: Number(e.target.value) })}
            />
            <span className="tabular-nums">{settings.lineHeight.toFixed(1)}</span>
          </label>
        )}
        <label className="flex items-center gap-1 text-xs">
          <input
            type="checkbox"
            checked={settings.night}
            onChange={(e) => updateSettings({ night: e.target.checked })}
          />
          {t("ナイトモード")}
        </label>
      </div>

      <div className="relative flex min-h-0 flex-1">
        {tocOpen && isEpub && (
          <aside className="absolute inset-y-0 left-0 z-10 w-64 overflow-y-auto border-r border-black/10 bg-white p-3 shadow-lg dark:border-white/10 dark:bg-slate-800">
            <h2 className="text-sm font-semibold">{t("目次")}</h2>
            {toc.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{t("目次はありません")}</p>
            ) : (
              <ul className="mt-2 flex flex-col">
                {toc.map((entry, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      className={`w-full rounded px-2 py-1.5 text-left text-sm hover:bg-black/5 dark:hover:bg-white/10 ${
                        entry.chapterIndex === index ? "font-semibold text-sky-600 dark:text-sky-300" : ""
                      }`}
                      onClick={() => {
                        goTo(entry.chapterIndex);
                        setTocOpen(false);
                      }}
                    >
                      {entry.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        )}

        {bookmarksOpen && (
          <aside className="absolute inset-y-0 right-0 z-10 w-64 overflow-y-auto border-l border-black/10 bg-white p-3 shadow-lg dark:border-white/10 dark:bg-slate-800">
            <h2 className="text-sm font-semibold">{t("しおり一覧")}</h2>
            {currentBookmarks.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{t("しおりはまだありません")}</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1">
                {currentBookmarks.map((b) => (
                  <li key={b.index} className="flex items-center gap-1">
                    <button
                      type="button"
                      className={`min-w-0 flex-1 truncate rounded px-2 py-1.5 text-left text-sm hover:bg-black/5 dark:hover:bg-white/10 ${
                        b.index === index ? "font-semibold text-sky-600 dark:text-sky-300" : ""
                      }`}
                      onClick={() => {
                        goTo(b.index);
                        setBookmarksOpen(false);
                      }}
                    >
                      🔖 {b.label}
                    </button>
                    <button
                      type="button"
                      className="rounded px-2 py-1 text-xs text-red-600 hover:bg-red-500/10 dark:text-red-300"
                      onClick={() => removeBookmark(b.index)}
                      aria-label={t("削除")}
                    >
                      {t("削除")}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        )}

        <div
          ref={scrollRef}
          className={`min-h-0 flex-1 overflow-y-auto ${readerBg}`}
          onClick={onReaderTap}
          onScroll={openBook.kind === "cbz" && settings.mode === "scroll" ? onScrollModeScroll : undefined}
        >
          {isEpub && renderedChapter ? (
            <div className="mx-auto max-w-2xl px-5 py-6" style={{ fontSize: settings.fontSize, lineHeight: settings.lineHeight }}>
              {renderedChapter.css && <style>{renderedChapter.css}</style>}
              <div
                className="[&_img]:mx-auto [&_img]:h-auto [&_img]:max-w-full"
                dangerouslySetInnerHTML={{ __html: renderedChapter.html }}
                onClick={(e) => {
                  const a = (e.target as HTMLElement).closest("a[data-chapter]");
                  if (a) {
                    e.preventDefault();
                    goTo(Number(a.getAttribute("data-chapter")));
                  }
                }}
              />
            </div>
          ) : openBook.kind === "cbz" && settings.mode === "scroll" ? (
            <div className="mx-auto flex max-w-3xl flex-col items-center">
              {cbzUrls.map((url, i) =>
                url ? (
                  <div
                    key={i}
                    ref={(el) => {
                      pageRefs.current[i] = el;
                    }}
                    className="w-full"
                  >
                    <img src={url} alt="" className="w-full" loading="lazy" />
                  </div>
                ) : null,
              )}
            </div>
          ) : openBook.kind === "cbz" ? (
            <div className="flex h-full items-center justify-center gap-2 p-3">
              {cbzUrls.map((url, i) =>
                url ? (
                  <img
                    key={i}
                    src={url}
                    alt=""
                    className={`min-h-0 object-contain ${settings.mode === "spread" ? "max-w-[49%]" : "max-w-full"} h-full`}
                  />
                ) : null,
              )}
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-black/10 bg-white/70 px-3 py-2 dark:border-white/10 dark:bg-white/5">
        <button type="button" className={subBtnCls} onClick={prevPage} disabled={index <= 0}>
          {t("前へ")}
        </button>
        <span className="flex-1 text-center text-sm text-slate-500 dark:text-slate-400">
          {isEpub
            ? t("{current} / {total} 章", { current: index + 1, total })
            : t("{current} / {total} ページ", { current: index + 1, total })}
          {total > 0 && (
            <span className="ml-2 tabular-nums">
              {t("読了率")} {Math.round(((index + 1) / total) * 100)}%
            </span>
          )}
        </span>
        <input
          type="range"
          min={0}
          max={Math.max(0, total - 1)}
          value={index}
          onChange={(e) => goTo(Number(e.target.value))}
          className="hidden w-40 sm:block"
          aria-label={isEpub ? t("{current} / {total} 章", { current: index + 1, total }) : t("{current} / {total} ページ", { current: index + 1, total })}
        />
        <button type="button" className={subBtnCls} onClick={nextPage} disabled={index >= total - 1}>
          {t("次へ")}
        </button>
      </div>
    </div>
  );
}
