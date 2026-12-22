import { useEffect, useMemo, useState } from "react";

import { t } from "../lib/i18n";
import { relayFetch, type RelayResponse } from "../lib/relayFetch";
import { gateFetch, relayEndpoint } from "../lib/proxyGate";
import { newFileId, vfsDelete, vfsGet, vfsPut } from "../lib/vfs";
import "./i18n/WebClipperApp";

/**
 * Web Clipper / page archiver (Web魚拓クリッパー) — Wave 5 (2026-12-13).
 *
 * Fetches a page through the Web OS relay (lib/relayFetch), inlines its
 * CSS and images as data URIs as far as they can be fetched, and saves
 * the result as a single self-contained HTML file in the VFS (with a
 * browser download option and an in-app preview). Archiving is about
 * preserving a page's *appearance*: <script> and other active content
 * are stripped, so interactive behaviour is intentionally NOT kept.
 *
 * Note on transports: relayFetch returns the body as text, which is
 * lossy for binary payloads and for non-UTF-8 pages. Sub-resources
 * (CSS / images) and the re-decode pass for legacy charsets therefore
 * use the very same relay protocol (same /fetch endpoint, same
 * framing, via lib/proxyGate) but read the body as bytes — see
 * relayFetchBytes below. The page HTML itself is always fetched with
 * relayFetch first, as specified.
 *
 * History metadata persists in localStorage under
 * webos.webclipper.history; the archived HTML itself lives in the VFS.
 */

const HISTORY_KEY = "webos.webclipper.history";
const VFS_FOLDER = "WebClip";
const MAX_REDIRECTS = 5;
const MAX_ASSETS = 60;
const MAX_ASSET_BYTES = 4 * 1024 * 1024;

interface ClipEntry {
  id: string; // VFS file id
  title: string;
  fileName: string;
  sourceUrl: string;
  savedAt: number;
  size: number;
  /** User-assigned tags (added later; older history entries have none). */
  tags?: string[];
}

type HistorySort = "newest" | "oldest" | "sizeDesc" | "title";

/** Normalise a comma/space separated tag draft into a deduped tag list. */
function parseTags(draft: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of draft.split(/[,、\s]+/)) {
    const tag = raw.trim().slice(0, 24);
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      out.push(tag);
    }
    if (out.length >= 8) break;
  }
  return out;
}

interface ClipStats {
  charset: string;
  charsetWarning: boolean;
  cssOk: number;
  cssNg: number;
  imgOk: number;
  imgNg: number;
  finalUrl: string;
  status: number;
}

interface CurrentClip {
  title: string;
  fileName: string;
  sourceUrl: string;
  html: string;
  stats: ClipStats;
  vfsId: string | null;
}

/* ---------- storage helpers ---------- */

function loadHistory(): ClipEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? (JSON.parse(raw) as ClipEntry[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHistory(entries: ClipEntry[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries));
  } catch {
    /* storage full/unavailable — history is best-effort */
  }
}

/* ---------- binary-safe relay fetch (same protocol as relayFetch) ---------- */

interface RelayBytesResponse {
  status: number;
  statusText: string;
  headers: Map<string, string>;
  bytes: Uint8Array;
}

function b64urlDecodeToString(s: string): string {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

async function relayFetchBytes(url: string, timeoutMs = 25000): Promise<RelayBytesResponse> {
  const meta = new TextEncoder().encode(
    JSON.stringify({ url, method: "GET", headers: [] as [string, string][] }),
  );
  const buf = new ArrayBuffer(4 + meta.length);
  const frame = new Uint8Array(buf);
  new DataView(buf).setUint32(0, meta.length);
  frame.set(meta, 4);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await gateFetch(relayEndpoint("/fetch"), {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: buf,
      signal: ctl.signal,
    });
    const metaHeader = res.headers.get("x-relay-meta");
    if (!res.ok || !metaHeader) {
      const err = res.headers.get("x-relay-error");
      throw new Error(`relay ${res.status}${err ? ` (${err})` : ""}`);
    }
    const parsed = JSON.parse(b64urlDecodeToString(metaHeader)) as {
      status: number;
      statusText?: string;
      headers?: [string, string][];
    };
    const headerMap = new Map<string, string>();
    for (const [k, v] of parsed.headers ?? []) {
      headerMap.set(String(k).toLowerCase(), String(v));
    }
    return {
      status: parsed.status,
      statusText: parsed.statusText ?? "",
      headers: headerMap,
      bytes: new Uint8Array(await res.arrayBuffer()),
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Fetch an asset through the relay, walking redirects; null on failure. */
async function fetchAssetBytes(
  url: string,
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  let current = url;
  for (let hop = 0; hop <= 3; hop++) {
    let res: RelayBytesResponse;
    try {
      res = await relayFetchBytes(current);
    } catch {
      return null;
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return null;
      try {
        current = new URL(loc, current).toString();
      } catch {
        return null;
      }
      continue;
    }
    if (res.status !== 200) return null;
    if (res.bytes.length > MAX_ASSET_BYTES) return null;
    return {
      bytes: res.bytes,
      contentType: (res.headers.get("content-type") ?? "").split(";")[0].trim(),
    };
  }
  return null;
}

/* ---------- encoding helpers ---------- */

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function bytesToDataUri(bytes: Uint8Array, mime: string): string {
  return `data:${mime || "application/octet-stream"};base64,${bytesToBase64(bytes)}`;
}

const EXT_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  avif: "image/avif",
  ico: "image/x-icon",
  bmp: "image/bmp",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
};

function mimeFromUrl(url: string, fallback: string): string {
  if (fallback) return fallback;
  const m = /\.([a-z0-9]+)(?:[?#]|$)/i.exec(url);
  return (m && EXT_MIME[m[1].toLowerCase()]) || "application/octet-stream";
}

function detectCharset(contentType: string, headText: string): string {
  const fromHeader = /charset\s*=\s*"?([\w-]+)"?/i.exec(contentType);
  if (fromHeader) return fromHeader[1].toLowerCase();
  const fromMeta = /<meta[^>]+charset\s*=\s*"?([\w-]+)"?/i.exec(headText.slice(0, 4096));
  if (fromMeta) return fromMeta[1].toLowerCase();
  return "utf-8";
}

function isUtf8Label(label: string): boolean {
  return ["utf-8", "utf8", "unicode-1-1-utf-8"].includes(label);
}

/* ---------- page processing ---------- */

function sanitizeFileName(title: string): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return `${cleaned || "page"}.html`;
}

const CSS_URL_RE = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;

/** Inline url(...) references inside a CSS text (images / fonts). */
async function inlineCssUrls(
  css: string,
  baseUrl: string,
  budget: { left: number },
  stats: { imgOk: number; imgNg: number },
): Promise<string> {
  const refs = new Set<string>();
  for (const m of css.matchAll(CSS_URL_RE)) {
    const ref = m[2].trim();
    if (ref && !ref.startsWith("data:") && !ref.startsWith("#")) refs.add(ref);
  }
  let out = css;
  for (const ref of refs) {
    if (budget.left <= 0) break;
    let abs: string;
    try {
      abs = new URL(ref, baseUrl).toString();
    } catch {
      continue;
    }
    budget.left--;
    const asset = await fetchAssetBytes(abs);
    if (asset) {
      out = out.split(ref).join(bytesToDataUri(asset.bytes, mimeFromUrl(abs, asset.contentType)));
      stats.imgOk++;
    } else {
      // Leave an absolute URL so the reference at least still resolves online.
      out = out.split(ref).join(abs);
      stats.imgNg++;
    }
  }
  return out;
}

async function buildArchive(
  htmlText: string,
  pageUrl: string,
): Promise<{ html: string; title: string; cssOk: number; cssNg: number; imgOk: number; imgNg: number }> {
  const doc = new DOMParser().parseFromString(htmlText, "text/html");
  const title = (doc.title || "").trim() || t("無題のページ");
  const stats = { imgOk: 0, imgNg: 0 };
  let cssOk = 0;
  let cssNg = 0;
  const budget = { left: MAX_ASSETS };

  // Active content is stripped: the archive preserves appearance only.
  doc
    .querySelectorAll("script, iframe, object, embed, base, link[rel='import']")
    .forEach((el) => el.remove());
  doc.querySelectorAll("*").forEach((el) => {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on")) el.removeAttribute(attr.name);
      if (
        (name === "href" || name === "src" || name === "xlink:href") &&
        attr.value.trim().toLowerCase().startsWith("javascript:")
      ) {
        el.removeAttribute(attr.name);
      }
    }
  });

  // Inline stylesheets: <link rel=stylesheet> -> <style>.
  const links = [...doc.querySelectorAll<HTMLLinkElement>("link[rel~='stylesheet'][href]")];
  for (const link of links) {
    let abs: string;
    try {
      abs = new URL(link.getAttribute("href")!, pageUrl).toString();
    } catch {
      cssNg++;
      link.remove();
      continue;
    }
    if (budget.left <= 0) {
      cssNg++;
      link.remove();
      continue;
    }
    budget.left--;
    const asset = await fetchAssetBytes(abs);
    if (asset) {
      const cssText = new TextDecoder("utf-8").decode(asset.bytes);
      const inlined = await inlineCssUrls(cssText, abs, budget, stats);
      const style = doc.createElement("style");
      style.textContent = inlined;
      link.replaceWith(style);
      cssOk++;
    } else {
      cssNg++;
      link.remove();
    }
  }

  // url(...) inside pre-existing <style> blocks resolves against the page.
  for (const style of [...doc.querySelectorAll("style")]) {
    if (style.textContent && style.textContent.includes("url(")) {
      style.textContent = await inlineCssUrls(style.textContent, pageUrl, budget, stats);
    }
  }

  // Inline images.
  const imgs = [...doc.querySelectorAll<HTMLImageElement>("img[src]")];
  for (const img of imgs) {
    const src = img.getAttribute("src")!;
    img.removeAttribute("srcset");
    img.removeAttribute("sizes");
    if (src.startsWith("data:")) continue;
    let abs: string;
    try {
      abs = new URL(src, pageUrl).toString();
    } catch {
      stats.imgNg++;
      continue;
    }
    if (budget.left <= 0) {
      img.setAttribute("src", abs);
      continue;
    }
    budget.left--;
    const asset = await fetchAssetBytes(abs);
    if (asset) {
      img.setAttribute("src", bytesToDataUri(asset.bytes, mimeFromUrl(abs, asset.contentType)));
      stats.imgOk++;
    } else {
      img.setAttribute("src", abs);
      stats.imgNg++;
    }
  }
  // <picture> sources would override the inlined <img>; drop their srcset.
  doc.querySelectorAll("source[srcset]").forEach((el) => el.removeAttribute("srcset"));

  // Remaining relative references (links etc.) become absolute.
  doc.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((a) => {
    const href = a.getAttribute("href")!;
    if (href.startsWith("#") || href.startsWith("data:") || href.startsWith("mailto:")) return;
    try {
      a.setAttribute("href", new URL(href, pageUrl).toString());
    } catch {
      /* leave as-is */
    }
  });

  // Normalise the charset declaration to UTF-8 (the archive is UTF-8 text).
  doc.querySelectorAll("meta[charset], meta[http-equiv='Content-Type']").forEach((el) => el.remove());
  const meta = doc.createElement("meta");
  meta.setAttribute("charset", "utf-8");
  doc.head.prepend(meta);

  const stamp = new Date().toISOString();
  const html =
    `<!DOCTYPE html>\n<!-- Web OS WebClipper archive of ${pageUrl} captured ${stamp}. ` +
    `Scripts were removed; this file preserves appearance only. -->\n` +
    doc.documentElement.outerHTML;
  return { html, title, cssOk, cssNg, imgOk: stats.imgOk, imgNg: stats.imgNg };
}

/* ---------- component ---------- */

const inputCls =
  "min-w-0 flex-1 rounded-lg border border-black/15 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-sky-500 dark:border-white/15 dark:bg-white/10 dark:text-slate-100";
const btnCls =
  "rounded-lg bg-sky-600 px-3 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50";
const subBtnCls =
  "rounded-lg bg-black/5 px-3 py-1.5 text-sm text-slate-700 hover:bg-black/10 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15";

export default function WebClipperApp() {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState<CurrentClip | null>(null);
  const [history, setHistory] = useState<ClipEntry[]>(() => loadHistory());
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<HistorySort>("newest");
  const [editingTagsId, setEditingTagsId] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState("");

  useEffect(() => {
    saveHistory(history);
  }, [history]);

  const visibleHistory = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? history.filter(
          (e) =>
            e.title.toLowerCase().includes(q) ||
            e.sourceUrl.toLowerCase().includes(q) ||
            (e.tags ?? []).some((tag) => tag.toLowerCase().includes(q)),
        )
      : [...history];
    switch (sort) {
      case "oldest":
        filtered.sort((a, b) => a.savedAt - b.savedAt);
        break;
      case "sizeDesc":
        filtered.sort((a, b) => b.size - a.size);
        break;
      case "title":
        filtered.sort((a, b) => a.title.localeCompare(b.title));
        break;
      default:
        filtered.sort((a, b) => b.savedAt - a.savedAt);
    }
    return filtered;
  }, [history, query, sort]);

  const totalSize = useMemo(() => history.reduce((sum, e) => sum + e.size, 0), [history]);

  const clip = async () => {
    const raw = url.trim();
    if (!raw || busy) return;
    let target: URL;
    try {
      target = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      if (target.protocol !== "http:" && target.protocol !== "https:") throw new Error("scheme");
    } catch {
      setError(t("取得に失敗しました: {reason}", { reason: t("URLの形式が正しくありません") }));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // Walk redirects ourselves: the relay does not follow them.
      let currentUrl = target.toString();
      let res: RelayResponse | null = null;
      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        res = await relayFetch(currentUrl);
        if (res.status >= 300 && res.status < 400) {
          const loc = res.headers.get("location");
          if (!loc) break;
          if (hop === MAX_REDIRECTS) {
            throw new Error(t("リダイレクトが多すぎて取得できませんでした"));
          }
          currentUrl = new URL(loc, currentUrl).toString();
          continue;
        }
        break;
      }
      if (!res) throw new Error(t("URLの形式が正しくありません"));
      if (res.status < 200 || res.status >= 300) {
        throw new Error(
          t("HTTP {status} {statusText}", { status: res.status, statusText: res.statusText }),
        );
      }
      const contentType = res.headers.get("content-type") ?? "";
      if (contentType && !/text\/html|application\/xhtml\+xml/i.test(contentType)) {
        throw new Error(
          t("取得した内容はHTMLではありませんでした（Content-Type: {type}）", { type: contentType }),
        );
      }

      // Charset: relayFetch decoded the body as UTF-8. If the page
      // declares a legacy encoding, re-fetch the bytes through the
      // same relay and decode with the declared charset instead.
      const charset = detectCharset(contentType, res.bodyText);
      let htmlText = res.bodyText;
      let charsetWarning = false;
      if (!isUtf8Label(charset)) {
        try {
          const bin = await relayFetchBytes(currentUrl);
          if (bin.status === 200) {
            htmlText = new TextDecoder(charset).decode(bin.bytes);
          }
        } catch {
          charsetWarning = true;
        }
      }

      const built = await buildArchive(htmlText, currentUrl);
      const fileName = sanitizeFileName(built.title);
      const id = newFileId();
      await vfsPut({
        id,
        name: fileName,
        folder: VFS_FOLDER,
        content: built.html,
        updatedAt: Date.now(),
      });
      const entry: ClipEntry = {
        id,
        title: built.title,
        fileName,
        sourceUrl: target.toString(),
        savedAt: Date.now(),
        size: new Blob([built.html]).size,
      };
      setHistory((prev) => [entry, ...prev].slice(0, 100));
      setCurrent({
        title: built.title,
        fileName,
        sourceUrl: target.toString(),
        html: built.html,
        vfsId: id,
        stats: {
          charset,
          charsetWarning,
          cssOk: built.cssOk,
          cssNg: built.cssNg,
          imgOk: built.imgOk,
          imgNg: built.imgNg,
          finalUrl: currentUrl,
          status: res.status,
        },
      });
    } catch (e) {
      setError(
        t("取得に失敗しました: {reason}", {
          reason: e instanceof Error ? e.message : String(e),
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const openEntry = async (entry: ClipEntry) => {
    setError(null);
    const file = await vfsGet(entry.id);
    if (!file || file.locked) {
      setError(t("保存したファイルがVFSに見つかりませんでした"));
      return;
    }
    setCurrent({
      title: entry.title,
      fileName: entry.fileName,
      sourceUrl: entry.sourceUrl,
      html: file.content,
      vfsId: entry.id,
      stats: {
        charset: "utf-8",
        charsetWarning: false,
        cssOk: 0,
        cssNg: 0,
        imgOk: 0,
        imgNg: 0,
        finalUrl: entry.sourceUrl,
        status: 200,
      },
    });
  };

  const deleteEntry = async (entry: ClipEntry) => {
    if (!window.confirm(t("この保存を削除しますか？"))) return;
    await vfsDelete(entry.id);
    setHistory((prev) => prev.filter((h) => h.id !== entry.id));
    if (current?.vfsId === entry.id) setCurrent(null);
  };

  /** Download an archived page straight from the history list. */
  const downloadEntry = async (entry: ClipEntry) => {
    setError(null);
    const file = await vfsGet(entry.id);
    if (!file || file.locked) {
      setError(t("保存したファイルがVFSに見つかりませんでした"));
      return;
    }
    const blob = new Blob([file.content], { type: "text/html;charset=utf-8" });
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objUrl;
    a.download = entry.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(objUrl), 4000);
  };

  const startEditTags = (entry: ClipEntry) => {
    setEditingTagsId(entry.id);
    setTagDraft((entry.tags ?? []).join(", "));
  };

  const saveTags = (entry: ClipEntry) => {
    const tags = parseTags(tagDraft);
    setHistory((prev) => prev.map((h) => (h.id === entry.id ? { ...h, tags } : h)));
    setEditingTagsId(null);
    setTagDraft("");
  };

  const downloadCurrent = () => {
    if (!current) return;
    const blob = new Blob([current.html], { type: "text/html;charset=utf-8" });
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objUrl;
    a.download = current.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(objUrl), 4000);
  };

  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <div className="flex flex-col gap-3 border-b border-black/10 p-4 dark:border-white/10">
        <div>
          <h1 className="text-lg font-bold">{t("Web魚拓クリッパー")}</h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {t("URLのページを取得し、CSSと画像を可能な範囲で取り込んだ単一HTMLファイルとして保存します。魚拓は見た目の保存が目的のため、スクリプトは除去されます。")}
          </p>
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void clip();
          }}
        >
          <input
            className={inputCls}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com/"
            aria-label={t("ページのURL")}
            inputMode="url"
          />
          <button type="submit" className={btnCls} disabled={busy || !url.trim()}>
            {busy ? t("取得中…") : t("取得する")}
          </button>
        </form>
        {error && (
          <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-300">
            {error}
          </p>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="max-h-56 shrink-0 overflow-y-auto border-b border-black/10 p-4 lg:max-h-none lg:w-72 lg:border-b-0 lg:border-r dark:border-white/10">
          <h2 className="text-sm font-semibold">{t("保存履歴")}</h2>
          {history.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{t("保存履歴はまだありません")}</p>
          ) : (
            <>
              <div className="mt-2 flex flex-col gap-2">
                <input
                  className={inputCls}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("タイトル・URL・タグで検索")}
                  aria-label={t("保存履歴を検索")}
                />
                <div className="flex items-center gap-2">
                  <label className="text-xs text-slate-500 dark:text-slate-400" htmlFor="webclipper-sort">
                    {t("並び替え")}
                  </label>
                  <select
                    id="webclipper-sort"
                    className="min-w-0 flex-1 rounded-lg border border-black/15 bg-white px-2 py-1.5 text-sm text-slate-800 outline-none focus:border-sky-500 dark:border-white/15 dark:bg-white/10 dark:text-slate-100"
                    value={sort}
                    onChange={(e) => setSort(e.target.value as HistorySort)}
                  >
                    <option value="newest">{t("新しい順")}</option>
                    <option value="oldest">{t("古い順")}</option>
                    <option value="sizeDesc">{t("サイズが大きい順")}</option>
                    <option value="title">{t("タイトル順")}</option>
                  </select>
                </div>
                <p className="text-xs text-slate-400">
                  {t("{shown}件 / 全{total}件（合計 {size} KB）", {
                    shown: visibleHistory.length,
                    total: history.length,
                    size: (totalSize / 1024).toFixed(1),
                  })}
                </p>
              </div>
              {visibleHistory.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                  {t("検索に一致する保存はありません")}
                </p>
              ) : (
                <ul className="mt-2 flex flex-col gap-2">
                  {visibleHistory.map((entry) => (
                    <li
                      key={entry.id}
                      className="rounded-lg border border-black/10 bg-white/70 p-2.5 dark:border-white/10 dark:bg-white/5"
                    >
                      <div className="truncate text-sm font-medium" title={entry.title}>
                        {entry.title}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400" title={entry.sourceUrl}>
                        {entry.sourceUrl}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-400">
                        {new Date(entry.savedAt).toLocaleString()} / {(entry.size / 1024).toFixed(1)} KB
                      </div>
                      {(entry.tags ?? []).length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {(entry.tags ?? []).map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              className="rounded-full bg-sky-500/10 px-2 py-0.5 text-xs text-sky-700 hover:bg-sky-500/20 dark:text-sky-300"
                              onClick={() => setQuery(tag)}
                              title={t("このタグで絞り込む")}
                            >
                              #{tag}
                            </button>
                          ))}
                        </div>
                      )}
                      {editingTagsId === entry.id ? (
                        <form
                          className="mt-2 flex gap-1.5"
                          onSubmit={(e) => {
                            e.preventDefault();
                            saveTags(entry);
                          }}
                        >
                          <input
                            className="min-w-0 flex-1 rounded-lg border border-black/15 bg-white px-2 py-1 text-xs text-slate-800 outline-none focus:border-sky-500 dark:border-white/15 dark:bg-white/10 dark:text-slate-100"
                            value={tagDraft}
                            onChange={(e) => setTagDraft(e.target.value)}
                            placeholder={t("タグ（カンマ区切り）")}
                            aria-label={t("タグ")}
                            autoFocus
                          />
                          <button type="submit" className={subBtnCls}>
                            {t("保存")}
                          </button>
                          <button
                            type="button"
                            className={subBtnCls}
                            onClick={() => {
                              setEditingTagsId(null);
                              setTagDraft("");
                            }}
                          >
                            {t("キャンセル")}
                          </button>
                        </form>
                      ) : null}
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button type="button" className={subBtnCls} onClick={() => void openEntry(entry)}>
                          {t("開く")}
                        </button>
                        <button type="button" className={subBtnCls} onClick={() => void downloadEntry(entry)}>
                          {t("ダウンロード")}
                        </button>
                        <button type="button" className={subBtnCls} onClick={() => startEditTags(entry)}>
                          {t("タグ")}
                        </button>
                        <button type="button" className={subBtnCls} onClick={() => void deleteEntry(entry)}>
                          {t("削除")}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </aside>

        <main className="flex min-h-0 flex-1 flex-col">
          {current ? (
            <>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-black/10 px-4 py-2 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
                <span className="font-medium text-slate-700 dark:text-slate-200">{current.title}</span>
                <span>
                  {t("ファイル名")}: {current.fileName}
                </span>
                <span>
                  {t("元のURL")}: {current.sourceUrl}
                </span>
                {current.stats.finalUrl !== current.sourceUrl && (
                  <span>
                    {t("最終URL")}: {current.stats.finalUrl}
                  </span>
                )}
                <span>{t("文字コード: {charset}", { charset: current.stats.charset })}</span>
                <span>
                  {t("CSS取り込み: {ok}件 / 失敗 {ng}件", { ok: current.stats.cssOk, ng: current.stats.cssNg })}
                </span>
                <span>
                  {t("画像取り込み: {ok}件 / 失敗 {ng}件", { ok: current.stats.imgOk, ng: current.stats.imgNg })}
                </span>
                <span className="text-emerald-600 dark:text-emerald-400">{t("VFSに保存しました")}</span>
                <button type="button" className={`${subBtnCls} ml-auto`} onClick={downloadCurrent}>
                  {t("ダウンロード")}
                </button>
              </div>
              {current.stats.charsetWarning && (
                <p className="bg-amber-500/10 px-4 py-1.5 text-xs text-amber-700 dark:text-amber-300">
                  {t("文字コード {charset} を解釈できなかったため、UTF-8として読みました。文字化けする場合があります", {
                    charset: current.stats.charset,
                  })}
                </p>
              )}
              <iframe
                title={t("プレビュー")}
                className="min-h-0 flex-1 border-0 bg-white"
                sandbox=""
                srcDoc={current.html}
              />
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center p-6 text-sm text-slate-400">
              {t("URLを入力して取得すると、ここにプレビューが表示されます")}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
