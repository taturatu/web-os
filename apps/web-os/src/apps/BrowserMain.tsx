import { useCallback, useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import {
  applyTransportEngine,
  browsePathAvailable,
  clearManualEngineChoice,
  getPathMode,
  getRememberedEngine,
  getTransportEngine,
  hasManualEngineChoice,
  refreshTransport,
  rememberEngineForHost,
  setPathMode as setPathModePref,
  setTransportEngine,
  type PathMode,
  type TransportEngine,
} from "../lib/proxy";
import {
  formatBytes,
  prepareDownloadDirPermission,
  resolveDownloadTarget,
  saveDownloadedBlob,
  saveProxiedDownload,
  type SaveOutcome,
} from "../lib/download";
import {
  ensureDirWritePermission,
  fsAccessSupported,
  loadDownloadDirHandle,
  pickAndSaveDownloadDir,
} from "../lib/fsHandles";
import { WISP_ONLY } from "../lib/wisp";
import { useDevMode } from "../lib/devMode";
import { useChromebookMode } from "../lib/chromebookMode";
import { usePhoneLayout } from "../lib/phoneLayout";
import { shellThemeOf, useOsSettings } from "../lib/settings";
import { browserBrandName } from "./registry";
import { appVersion } from "./appVersions";
import ProxyFrame, {
  type ProxyEndpointInfo,
  type ProxyFrameHandle,
  type ProxyNav,
  type ProxyProbe,
} from "../components/ProxyFrame";
import {
  BROWSER_OPEN_URL_EVENT,
  takePendingBrowserUrl,
} from "../lib/browserIntent";
import {
  isPinnedSite,
  loadPinnedSites,
  pinSite,
  subscribePinnedSites,
  unpinSite,
  type PinnedSite,
} from "../lib/pinnedSites";
import { isRxNow, useRx } from "../lib/rx";
import { trackUrlOpen, trackWebSearch } from "../lib/activityAnalytics";
import { RxUnlockPanel } from "./RxPanel";
import { BrowsePassGate } from "./BrowsePassGate";
import { consumeBrowseAccess, wouldBlockBrowse } from "../lib/browsePass";
import { useBrowsePass } from "../lib/useBrowsePass";
import "../lib/i18n/browsePass";
import SurvivorReplaceView, { isYohalandUrl } from "./SurvivorReplace";
import ProxyProgressBar from "../components/ProxyProgress";

import {
  BOT_WALL_PROBE_TEXTS,
  botWallEngineId,
  detectBotWall,
  extractSearchQuery,
  type BotWallKind,
} from "../lib/botWall";
import { t as tr } from "../lib/i18n";
import "./i18n/BrowserApp";
import { ENGINE_STORAGE_KEY, SEARCH_ENGINES, loadSearchEngine, normalizeInput, searchEngineIdOfUrl, START_PAGE_URL, type SearchEngineId } from "./browserShared";
import { I18nText } from "../components/I18nText";
import {
  SESSION_SAVE_DEBOUNCE_MS,
  capHistoryPair,
  createDebouncedSaver,
  pushHistoryEntry,
  type DebouncedSaver,
} from "./browserSessionPolicy";
interface DownloadRecord {
  id: number;
  filename: string;
  size: number;
  time: string;
  url: string;
  /** Where the file actually landed (shared folder name, or the fallback). */
  dest: string;
  status: "done" | "error";
  error?: string;
}

type DownloadStatus =
  | { kind: "idle" }
  | { kind: "working"; url: string; loaded: number; total: number | null }
  | { kind: "done"; filename: string; size: number; dest: string }
  | { kind: "error"; message: string };

/**
 * One in-flight download shown in the download panel (Wave 3).
 * `loaded` is null when the pipeline cannot report byte progress
 * (blob saves: the bytes already exist in memory and only the save
 * step runs) — the panel then shows an indeterminate state instead
 * of a fabricated percentage. URL downloads report real bytes via
 * saveProxiedDownload's onProgress.
 */
interface ActiveDownload {
  id: number;
  /** Display label: target URL for fetches, filename for blob saves. */
  label: string;
  loaded: number | null;
  total: number | null;
}

/**
 * UV error texts that mean the bare-mux transport layer itself is dead
 * (not just one request): the mux worker lost its transport ("there
 * are no bare clients") or — in the dedicated-worker fallback used on
 * Android — the service worker could not obtain a single valid
 * MessagePort from any client ("All clients returned an invalid
 * MessagePort"). Engine switching cannot help either case: both
 * engines share the same mux worker and port supply. The only cure is
 * rebuilding the page-side machinery, i.e. a full Web OS reload.
 * (The signature itself is matched on the proxy host, which reports
 * it as probe.portDeath — see src/proxy-host/main.ts.)
 */
const PORT_DEATH_RELOAD_KEY = "webos.portDeathReloadLog";
const PORT_DEATH_RELOAD_WINDOW_MS = 10 * 60 * 1000;

/**
 * Allow ONE automatic full-page reload per 10 minutes for a
 * transport-death episode (sessionStorage survives the reload, so a
 * state that even a reload cannot fix falls through to the manual
 * recovery banner instead of looping).
 */
function tryGuardedPortDeathReload(): boolean {
  try {
    const now = Date.now();
    const raw = sessionStorage.getItem(PORT_DEATH_RELOAD_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    const stamps = Array.isArray(parsed) ? parsed.filter((t) => typeof t === "number") : [];
    const recent = stamps.filter((t) => now - t < PORT_DEATH_RELOAD_WINDOW_MS);
    if (recent.length >= 1) return false;
    recent.push(now);
    sessionStorage.setItem(PORT_DEATH_RELOAD_KEY, JSON.stringify(recent));
    return true;
  } catch {
    return false; // no storage → never reload unguarded
  }
}

/**
 * Last-resort recovery: reload the page AND drop the service worker
 * registration first. A plain reload keeps the incumbent SW alive —
 * including its bare-mux MessagePort cache, which is exactly the
 * component that wedges in the "invalid MessagePort" state (and the
 * one most likely to be build-mixed after a day of deploys: old page
 * + new SW or vice versa). Unregistering makes the reloaded page
 * register a virgin SW that re-requests a fresh port from the
 * current build's responder.
 */
function resetServiceWorkerAndReload(resetProxyHost?: () => void): void {
  // The component that actually wedges in the port-death scenarios
  // this recovery exists for is the PROXY service worker on the
  // separated origin (PROXY_ORIGIN) — dropping only this shell's own
  // registration leaves it in place across the reload (review
  // 2026-12-13). Ask the proxy host to unregister its SW and reload
  // itself first; the host's reset is fire-and-forget postMessage,
  // and its registration is gone before this page comes back.
  try {
    resetProxyHost?.();
  } catch {
    /* host unreachable — the shell-side reset below still applies */
  }
  // The reload must never wait on the SW: in exactly the state this
  // recovery exists for, the SW is wedged (e.g. a proxied fetch that
  // never settles on a dead MessagePort) and unregister() can block
  // until it idles — which may be never. Race it: if the unregister
  // lands within 3 s we get the full reset; otherwise reload anyway
  // (a plain reload still rebuilds the page-side machinery).
  const reload = () => window.location.reload();
  const timer = window.setTimeout(reload, 3000);
  void (async () => {
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration("/");
        if (reg) await reg.unregister();
      }
    } catch {
      /* reload regardless */
    }
    window.clearTimeout(timer);
    window.setTimeout(reload, 250);
  })();
}

/** Human label for where a download was saved, from the save outcome. */
function destLabel(outcome: SaveOutcome): string {
  let base: string;
  if (outcome.method === "folder") {
    base = `📁 ${outcome.dirName}`;
  } else {
    switch (outcome.reason) {
      case "no-dir":
        base = tr("通常のダウンロード（保存先フォルダ未設定）");
        break;
      case "no-permission":
        base = tr("通常のダウンロード（フォルダの書き込み権限なし）");
        break;
      case "write-failed":
        base = tr("通常のダウンロード（フォルダへの書き込みに失敗）");
        break;
      case "unsupported":
        base = tr("通常のダウンロード（このブラウザはフォルダ保存未対応）");
        break;
    }
  }
  if (outcome.vfs.imported) return tr("{base} ＋ 仮想ファイル「ダウンロード」にも保存", { "base": base });
  if (!outcome.vfs.imported && outcome.vfs.reason === "too-large") {
    return tr("{base}（サイズが大きいため仮想ファイルには保存していません）", { "base": base });
  }
  if (outcome.vfs.quota) {
    return tr("{base}（仮想ファイルへは容量不足で保存できませんでした）", { "base": base });
  }
  return tr("{base}（仮想ファイルへの保存に失敗しました）", { "base": base });
}

interface Tab {
  id: number;
  /** history stack of real (un-proxied) URLs */
  history: string[];
  index: number;
  input: string;
  reloadKey: number;
  /** Page title reported by the iframe document ("" until first sync). */
  title: string;
  /**
   * The URL the iframe was last *commanded* to load (address bar, back /
   * forward, tab switch). In-page navigations update history/title/input
   * via sync but deliberately do NOT touch srcUrl, so React never rewrites
   * the iframe's src attribute for a page it is already showing (assigning
   * src — even to the same URL — would force a full reload).
   */
  srcUrl: string;
  /** Pinned tabs are narrower and cannot be closed until unpinned. */
  pinned?: boolean;
  /**
   * Private tabs are never written to the global history. Note the honest
   * limit: cookies/site data live at the shared proxy (UV) layer, so they
   * are NOT fully isolated from normal tabs — the UI says so.
   */
  private?: boolean;
}


export interface Bookmark {
  title: string;
  url: string;
}

const BOOKMARKS_STORAGE_KEY = "webos.bookmarks";

/**
 * URL of the seeded YouTube bookmark. Originally the mobile site
 * (m.youtube.com) because that was the one that opened through the
 * proxy. USER POLICY: once www.youtube.com became playable — verified
 * in production on 2026-11-25 — the seed switched to the desktop site
 * below. Changing this single constant is all a future switch needs.
 */
const DEFAULT_YOUTUBE_BOOKMARK_URL = "https://www.youtube.com/";

/** Seeded on first run only; once the user saves anything (even an empty list) their list wins. */
const DEFAULT_BOOKMARKS: Bookmark[] = [{ title: "YouTube", url: DEFAULT_YOUTUBE_BOOKMARK_URL }];

/**
 * One-time migration (user-approved 2026-11-25): profiles seeded before the
 * www.youtube.com switch still hold the old mobile seed. If — and only if —
 * the saved list is exactly the untouched old seed (a single YouTube entry
 * pointing at m.youtube.com, strict match on both title and URL), rewrite
 * its URL to the current seed and persist. Any customized list (added,
 * removed or edited entries) is left completely alone.
 */
const LEGACY_YOUTUBE_BOOKMARK_URL = "https://m.youtube.com/";

function migrateLegacySeed(list: Bookmark[]): Bookmark[] {
  if (
    list.length === 1 &&
    list[0].title === "YouTube" &&
    list[0].url === LEGACY_YOUTUBE_BOOKMARK_URL
  ) {
    const migrated: Bookmark[] = [{ title: list[0].title, url: DEFAULT_YOUTUBE_BOOKMARK_URL }];
    saveBookmarks(migrated);
    return migrated;
  }
  return list;
}

export function loadBookmarks(): Bookmark[] {
  try {
    const raw = localStorage.getItem(BOOKMARKS_STORAGE_KEY);
    if (raw === null) return [...DEFAULT_BOOKMARKS];
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return migrateLegacySeed(
        parsed.filter(
          (b): b is Bookmark =>
            typeof b === "object" &&
            b !== null &&
            typeof (b as Bookmark).url === "string" &&
            typeof (b as Bookmark).title === "string",
        ),
      );
    }
  } catch { /* corrupted storage — fall back to the seed */ }
  return [...DEFAULT_BOOKMARKS];
}

function saveBookmarks(list: Bookmark[]): void {
  try { localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(list)); } catch { /* ignore */ }
}

export interface HistoryEntry {
  url: string;
  title: string;
  /** Epoch ms of the visit. */
  time: number;
}

const HISTORY_STORAGE_KEY = "webos.browserHistory";
const HISTORY_LIMIT = 300;

export function loadHistoryEntries(): HistoryEntry[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) ?? "[]");
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (e): e is HistoryEntry =>
          typeof e === "object" &&
          e !== null &&
          typeof (e as HistoryEntry).url === "string" &&
          typeof (e as HistoryEntry).time === "number",
      );
    }
  } catch { /* corrupted storage */ }
  return [];
}

function saveHistoryEntries(list: HistoryEntry[]): void {
  try { localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(list)); } catch { /* ignore */ }
}

const HOMEPAGE_STORAGE_KEY = "webos.homepage";

export function loadHomepage(): string {
  try { return localStorage.getItem(HOMEPAGE_STORAGE_KEY) ?? ""; } catch { return ""; }
}

const ZOOM_STORAGE_KEY = "webos.browserZoom";

export function loadZoom(): number {
  try {
    const v = Number.parseFloat(localStorage.getItem(ZOOM_STORAGE_KEY) ?? "");
    if (Number.isFinite(v) && v >= 0.5 && v <= 2) return v;
  } catch { /* ignore */ }
  return 1;
}

export type ViewMode = "desktop" | "mobile";

const VIEW_MODE_STORAGE_KEY = "webos.viewMode";

export function loadViewMode(): ViewMode {
  try { return localStorage.getItem(VIEW_MODE_STORAGE_KEY) === "mobile" ? "mobile" : "desktop"; }
  catch { return "desktop"; }
}


let tabCounter = 0;
function newTab(url = START_PAGE_URL): Tab {
  return {
    id: ++tabCounter,
    history: [url],
    index: 0,
    input: url === START_PAGE_URL ? "" : url,
    reloadKey: 0,
    title: "",
    srcUrl: url,
  };
}

/* ------------------------------------------------------------------ *
 * Wave 3: session restore + recently-closed tabs.
 *
 * The open tab list (each tab's URL history stack + position and
 * title, plus which tab was active) is persisted to localStorage so
 * reopening the Browser restores the previous session. Only tab/URL
 * state is stored — the proxied page itself reloads from its URL.
 * Private tabs are NEVER persisted (their promise is that nothing
 * about them is recorded), neither in the session nor in the
 * recently-closed list.
 * ------------------------------------------------------------------ */

const SESSION_STORAGE_KEY = "webos.browser.session.v1";
const CLOSED_TABS_STORAGE_KEY = "webos.browser.closedTabs.v1";
const CLOSED_TABS_LIMIT = 10;

interface PersistedTab {
  history: string[];
  index: number;
  title: string;
  pinned?: boolean;
}

interface BrowserSession {
  tabs: PersistedTab[];
  /** Index into `tabs` (the persisted, non-private list). */
  activeIndex: number;
}

export interface ClosedTabRecord {
  history: string[];
  index: number;
  title: string;
  pinned?: boolean;
  closedAt: number;
}

function isPersistedTab(v: unknown): v is PersistedTab {
  if (typeof v !== "object" || v === null) return false;
  const t = v as PersistedTab;
  return (
    Array.isArray(t.history) &&
    t.history.length > 0 &&
    t.history.every((u) => typeof u === "string") &&
    typeof t.index === "number" &&
    t.index >= 0 &&
    t.index < t.history.length &&
    typeof t.title === "string"
  );
}

function tabFromPersisted(p: PersistedTab): Tab {
  const capped = capHistoryPair([...p.history], p.index);
  const url = capped.history[capped.index];
  return {
    id: ++tabCounter,
    history: capped.history,
    index: capped.index,
    input: url === START_PAGE_URL ? "" : url,
    reloadKey: 0,
    title: p.title,
    srcUrl: url,
    ...(p.pinned ? { pinned: true } : {}),
  };
}

/** Load the persisted session, or null when there is none / it is unusable. */
function loadBrowserSession(): { tabs: Tab[]; activeId: number } | null {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(SESSION_STORAGE_KEY) ?? "null",
    );
    if (typeof parsed !== "object" || parsed === null) return null;
    const s = parsed as BrowserSession;
    if (!Array.isArray(s.tabs)) return null;
    const persisted = s.tabs.filter(isPersistedTab);
    if (persisted.length === 0) return null;
    const tabs = persisted.map(tabFromPersisted);
    const activeIndex = Math.min(
      Math.max(0, typeof s.activeIndex === "number" ? s.activeIndex : 0),
      tabs.length - 1,
    );
    return { tabs, activeId: tabs[activeIndex].id };
  } catch {
    return null;
  }
}

function saveBrowserSession(tabs: Tab[], activeTabId: number): void {
  try {
    const visible = tabs.filter((t) => !t.private);
    if (visible.length === 0) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    const activeIndex = Math.max(
      0,
      visible.findIndex((t) => t.id === activeTabId),
    );
    const session: BrowserSession = {
      tabs: visible.map((t) => {
        const capped = capHistoryPair(t.history, t.index);
        return {
          history: capped.history,
          index: capped.index,
          title: t.title,
          ...(t.pinned ? { pinned: true } : {}),
        };
      }),
      activeIndex,
    };
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    /* storage unavailable — restore is best-effort */
  }
}

export function loadClosedTabs(): ClosedTabRecord[] {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(CLOSED_TABS_STORAGE_KEY) ?? "[]",
    );
    if (Array.isArray(parsed)) {
      return parsed
        .filter(
          (r): r is ClosedTabRecord =>
            typeof r === "object" &&
            r !== null &&
            isPersistedTab(r) &&
            typeof (r as ClosedTabRecord).closedAt === "number",
        )
        .slice(0, CLOSED_TABS_LIMIT);
    }
  } catch {
    /* corrupted storage */
  }
  return [];
}

function saveClosedTabs(list: ClosedTabRecord[]): void {
  try {
    localStorage.setItem(
      CLOSED_TABS_STORAGE_KEY,
      JSON.stringify(list.slice(0, CLOSED_TABS_LIMIT)),
    );
  } catch {
    /* ignore */
  }
}

/** Conventional favicon location for a page URL (may not exist —
 *  consumers fall back to a letter chip, as the tab strip does). */
function faviconUrlFor(url: string): string | undefined {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return undefined;
    return `${u.origin}/favicon.ico`;
  } catch {
    return undefined;
  }
}

/** Turn whatever the user typed into a real URL (or a search via the chosen engine). */
/** Hostname of an http(s) URL, or null for anything else (start page, about:, …). */
function hostOf(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.hostname : null;
  } catch {
    return null;
  }
}

/**
 * Restricted site routes (client-side gate, kept inside this
 * app on purpose): the YouTube and TikTok web sites may only be
 * opened through this browser by entitled users (lib/rx). The
 * relay enforces the same rule server-side; this stops the
 * navigation before the frame is ever handed the URL, and kills
 * in-page navigations onto these hosts the moment the host
 * reports them.
 */
function rxSiteGate(url: string): "youtube" | "tiktok" | null {
  const host = hostOf(url)?.toLowerCase();
  if (!host) return null;
  if (host === "youtu.be" || host === "youtube.com" || host.endsWith(".youtube.com")) return "youtube";
  if (host === "youtube-nocookie.com" || host.endsWith(".youtube-nocookie.com")) return "youtube";
  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) return "tiktok";
  return null;
}


/**
 * Material-style icons for the Chrome-like browser chrome (2.3).
 * Inline SVG (24px viewBox) so the tab strip / toolbar / menu read as
 * real Chrome rather than emoji glyphs.
 */
const ICON_PATHS = {
  back: "M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z",
  forward: "M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8-8-8z",
  reload:
    "M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z",
  home: "M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8h5z",
  star: "M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27z",
  starOutline:
    "M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.03 4.38.38-3.32 2.88 1 4.28L12 15.4z",
  moreVert:
    "M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z",
  download: "M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z",
  lock: "M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z",
  search:
    "M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z",
  close:
    "M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41z",
  add: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z",
  history:
    "M13 3c-4.97 0-9 4.03-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42C8.27 19.99 10.51 21 13 21c4.97 0 9-4.03 9-9s-4.03-9-9-9zm-1 5v5l4.25 2.52.77-1.28-3.52-2.09V8H12z",
  book: "M18 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 4h5v8l-2.5-1.5L6 12V4z",
} as const;

type IconName = keyof typeof ICON_PATHS;

function Icon({
  name,
  size = 18,
  className = "",
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

/** First letter of a URL's host, for tab / bookmark favicon chips. */
function hostLetter(url: string): string {
  const host = hostOf(url);
  return host ? host.replace(/^www\./, "").charAt(0).toUpperCase() : "•";
}

type QuickLink = { name: string; url: string };

function loadJsonList<T>(key: string): T[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "[]") as T[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const TRACKING_PARAMS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid", "dclid", "msclkid", "yclid", "mc_cid", "mc_eid", "_ga"];

/** B09: browser utility tools — standalone tools that sit beside the
 * existing engine/proxy path without touching it. New keys only:
 * webos.browser.quicklinks / webos.browser.searchlog / webos.browser.notes
 * Wave 6: no longer a permanent bar above the tab strip — the parent
 * mounts this panel only while its toolbar 🧰 popover is open, and
 * unmounting on close is what `onClose` drives. All tool state that
 * must survive a close lives in localStorage (as before); the
 * in-panel form state is per-open, matching the old behaviour where
 * the panel body only existed while expanded. */
function BrowserToolsPanel({ onClose }: { onClose: () => void }) {
  // Chromebook mode: light Chrome skin (white bar, #dadce0 rule) instead
  // of the dark-capable default chrome.
  const cb = useChromebookMode();
  const [tab, setTab] = useState<"url" | "text" | "conv" | "links" | "memo">("url");
  const [urlIn, setUrlIn] = useState("");
  const [urlOut, setUrlOut] = useState("");
  const [textIn, setTextIn] = useState("");
  const [textOut, setTextOut] = useState("");
  const [tsIn, setTsIn] = useState("");
  const [tsOut, setTsOut] = useState("");
  const [colorIn, setColorIn] = useState("#0284c7");
  const [pw, setPw] = useState("");
  const [links, setLinks] = useState<QuickLink[]>(() => loadJsonList<QuickLink>("webos.browser.quicklinks"));
  const [linkName, setLinkName] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [searchLog, setSearchLog] = useState<string[]>(() => loadJsonList<string>("webos.browser.searchlog"));
  const [searchIn, setSearchIn] = useState("");
  const [memo, setMemo] = useState(() => { try { return localStorage.getItem("webos.browser.notes") ?? ""; } catch { return ""; } });
  const [msg, setMsg] = useState("");

  const saveLinks = (next: QuickLink[]) => {
    setLinks(next);
    try { localStorage.setItem("webos.browser.quicklinks", JSON.stringify(next.slice(0, 100))); } catch { /* ignore */ }
  };
  const saveSearchLog = (next: string[]) => {
    setSearchLog(next);
    try { localStorage.setItem("webos.browser.searchlog", JSON.stringify(next.slice(0, 50))); } catch { /* ignore */ }
  };
  const copy = (s: string) => { void navigator.clipboard?.writeText(s); setMsg(tr("コピーしました")); };

  const analyzeUrl = () => {
    try {
      const u = new URL(urlIn.trim());
      const params = [...u.searchParams.entries()].map(([k, v]) => `${k} = ${v}`).join("\n") || tr("（なし）");
      setUrlOut(`${tr("プロトコル")}: ${u.protocol}\n${tr("ホスト")}: ${u.hostname}\n${tr("ポート")}: ${u.port || tr("（既定）")}\n${tr("パス")}: ${u.pathname}\n${tr("フラグメント")}: ${u.hash || tr("（なし）")}\n${tr("クエリ")}:\n${params}`);
    } catch {
      setUrlOut(tr("URLとして解釈できませんでした"));
    }
  };
  const cleanUrl = () => {
    try {
      const u = new URL(urlIn.trim());
      TRACKING_PARAMS.forEach((p) => u.searchParams.delete(p));
      setUrlOut(u.toString());
    } catch {
      setUrlOut(tr("URLとして解釈できませんでした"));
    }
  };

  const b64encode = () => {
    try {
      const bytes = new TextEncoder().encode(textIn);
      let bin = "";
      bytes.forEach((b) => { bin += String.fromCharCode(b); });
      setTextOut(btoa(bin));
    } catch { setTextOut(tr("変換に失敗しました")); }
  };
  const b64decode = () => {
    try {
      const bin = atob(textIn.trim());
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      setTextOut(new TextDecoder().decode(bytes));
    } catch { setTextOut(tr("変換に失敗しました")); }
  };
  const jsonFormat = () => {
    try {
      setTextOut(JSON.stringify(JSON.parse(textIn), null, 2));
    } catch (e) {
      setTextOut(`${tr("JSONとして解釈できませんでした")}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const textStats = `${tr("文字数")}: ${textIn.length} / ${tr("行数")}: ${textIn ? textIn.split("\n").length : 0} / ${tr("単語数")}: ${textIn.trim() ? textIn.trim().split(/\s+/).length : 0} / ${tr("バイト数")}: ${new TextEncoder().encode(textIn).length}`;

  const tsConvert = () => {
    const v = tsIn.trim();
    if (/^\d{10,13}$/.test(v)) {
      const ms = v.length === 10 ? Number(v) * 1000 : Number(v);
      setTsOut(new Date(ms).toLocaleString("ja-JP"));
    } else {
      const d = new Date(v);
      setTsOut(Number.isNaN(d.getTime()) ? tr("日付として解釈できませんでした") : `${tr("Unix秒")}: ${Math.floor(d.getTime() / 1000)} / ${tr("Unixミリ秒")}: ${d.getTime()}`);
    }
  };

  const hexToRgb = (() => {
    const m = colorIn.trim().match(/^#?([0-9a-f]{6})$/i);
    if (!m) return tr("16進数カラーとして解釈できませんでした");
    const n = parseInt(m[1], 16);
    return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
  })();

  const pwScore = (() => {
    let s = 0;
    if (pw.length >= 8) s += 1;
    if (pw.length >= 12) s += 1;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s += 1;
    if (/\d/.test(pw)) s += 1;
    if (/[^a-zA-Z0-9]/.test(pw)) s += 1;
    return s;
  })();

  const tabBtn = (id: typeof tab, label: string) => (
    <button type="button" onClick={() => setTab(id)} className={`rounded-full px-3 py-1 text-[11px] font-medium ${tab === id ? "bg-sky-600 text-white" : "bg-black/5 text-slate-600 hover:bg-black/10 dark:bg-white/10 dark:text-slate-200"}`}>{label}</button>
  );
  const actBtn = "rounded-full bg-sky-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-500";
  const subBtn = "rounded-full bg-black/5 px-3 py-1.5 text-[11px] text-slate-600 hover:bg-black/10 dark:bg-white/10 dark:text-slate-200";
  const inputCls = "min-w-0 flex-1 rounded-lg bg-white px-3 py-1.5 text-xs text-slate-800 outline-none ring-sky-500 focus:ring-2 dark:bg-white/10 dark:text-slate-100";
  const outCls = "mt-2 max-h-36 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-black/5 p-2 text-[11px] leading-relaxed text-slate-700 dark:bg-black/30 dark:text-slate-200";

  return (
    <div className={cb ? "bg-white p-3" : "bg-white p-3 dark:bg-[#35363a]"}>
      <div className="flex items-center gap-2">
        <span className="shrink-0 rounded-full bg-sky-600/15 px-3 py-1 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
          {<I18nText jp={"ブラウザツール"} />}
        </span>
        <span className="min-w-0 flex-1 truncate text-[11px] text-slate-500 dark:text-slate-400">{tr("URL解析・変換・クイックリンクなど、表示中のページとは別に使える道具箱です")}</span>
        {msg && <span className="shrink-0 text-[11px] text-emerald-600 dark:text-emerald-400">{msg}</span>}
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded-full p-1 text-slate-500 hover:bg-black/10 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-white/15 dark:hover:text-slate-100"
          title={tr("ツールを閉じる")}
          aria-label={tr("ツールを閉じる")}
        >
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="mt-2">
          <div className="flex flex-wrap gap-1.5">
            {tabBtn("url", tr("URL"))}
            {tabBtn("text", tr("テキスト"))}
            {tabBtn("conv", tr("変換"))}
            {tabBtn("links", tr("リンク集"))}
            {tabBtn("memo", tr("メモ"))}
          </div>

          {tab === "url" && (
            <div className="mt-3">
              <div className="flex flex-wrap gap-1.5">
                <input value={urlIn} onChange={(e) => setUrlIn(e.target.value)} placeholder="https://example.com/path?a=1&utm_source=x" className={inputCls} />
                <button type="button" className={actBtn} onClick={analyzeUrl}>{tr("解析する")}</button>
                <button type="button" className={subBtn} onClick={cleanUrl}>{tr("追跡パラメータを除去")}</button>
                <button type="button" className={subBtn} onClick={() => setUrlOut(encodeURIComponent(urlIn))}>{tr("URLエンコード")}</button>
                <button type="button" className={subBtn} onClick={() => { try { setUrlOut(decodeURIComponent(urlIn)); } catch { setUrlOut(tr("変換に失敗しました")); } }}>{tr("URLデコード")}</button>
                {urlOut && <button type="button" className={subBtn} onClick={() => copy(urlOut)}>{tr("結果をコピー")}</button>}
              </div>
              {urlOut && <pre className={outCls}>{urlOut}</pre>}
            </div>
          )}

          {tab === "text" && (
            <div className="mt-3">
              <textarea value={textIn} onChange={(e) => setTextIn(e.target.value)} rows={4} placeholder={tr("テキストやJSONを貼り付けてください")} className="w-full resize-y rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-800 outline-none ring-sky-500 focus:ring-2 dark:bg-white/10 dark:text-slate-100" />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{textStats}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button type="button" className={actBtn} onClick={jsonFormat}>{tr("JSONを整形")}</button>
                <button type="button" className={subBtn} onClick={b64encode}>{tr("Base64へ変換")}</button>
                <button type="button" className={subBtn} onClick={b64decode}>{tr("Base64から戻す")}</button>
                <button type="button" className={subBtn} onClick={() => setTextOut(textIn.toUpperCase())}>{tr("大文字化")}</button>
                <button type="button" className={subBtn} onClick={() => setTextOut(textIn.toLowerCase())}>{tr("小文字化")}</button>
                {textOut && <button type="button" className={subBtn} onClick={() => copy(textOut)}>{tr("結果をコピー")}</button>}
              </div>
              {textOut && <pre className={outCls}>{textOut}</pre>}
            </div>
          )}

          {tab === "conv" && (
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              <div className="rounded-lg bg-slate-50 p-2 dark:bg-white/5">
                <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{tr("日時とUnix時刻の変換")}</p>
                <div className="mt-1.5 flex gap-1.5">
                  <input value={tsIn} onChange={(e) => setTsIn(e.target.value)} placeholder="2026-01-01 / 1767225600" className={inputCls} />
                  <button type="button" className={actBtn} onClick={tsConvert}>{tr("変換")}</button>
                </div>
                {tsOut && <p className="mt-1.5 break-all text-[11px] text-slate-600 dark:text-slate-200">{tsOut}</p>}
              </div>
              <div className="rounded-lg bg-slate-50 p-2 dark:bg-white/5">
                <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{tr("色の変換（16進数からRGB）")}</p>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <input type="color" value={/^#[0-9a-f]{6}$/i.test(colorIn) ? colorIn : "#0284c7"} onChange={(e) => setColorIn(e.target.value)} className="h-8 w-10 shrink-0 cursor-pointer rounded bg-transparent" />
                  <input value={colorIn} onChange={(e) => setColorIn(e.target.value)} className={inputCls} />
                </div>
                <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-200">{colorIn.toUpperCase()} → {hexToRgb}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-2 dark:bg-white/5">
                <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{tr("パスワード強度チェック（保存しません）")}</p>
                <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={tr("チェックしたい文字列")} className={`${inputCls} mt-1.5 w-full`} />
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                  <div className={`h-full rounded-full ${pwScore <= 2 ? "bg-rose-400" : pwScore <= 3 ? "bg-amber-400" : "bg-emerald-400"}`} style={{ width: `${(pwScore / 5) * 100}%` }} />
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{tr("強度 {score} / 5（長さ・大小英字・数字・記号で判定）", { score: pwScore })}</p>
              </div>
            </div>
          )}

          {tab === "links" && (
            <div className="mt-3">
              <div className="flex flex-wrap gap-1.5">
                <input value={linkName} onChange={(e) => setLinkName(e.target.value)} placeholder={tr("名前")} className="w-32 rounded-lg bg-white px-3 py-1.5 text-xs text-slate-800 outline-none ring-sky-500 focus:ring-2 dark:bg-white/10 dark:text-slate-100" />
                <input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://…" className={inputCls} />
                <button type="button" className={actBtn} onClick={() => {
                  const url = linkUrl.trim();
                  if (!url) return;
                  saveLinks([{ name: linkName.trim() || url, url }, ...links]);
                  setLinkName("");
                  setLinkUrl("");
                }}>{tr("クイックリンクに追加")}</button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <input value={searchIn} onChange={(e) => setSearchIn(e.target.value)} placeholder={tr("検索した言葉を記録")} className="w-48 rounded-lg bg-white px-3 py-1.5 text-xs text-slate-800 outline-none ring-sky-500 focus:ring-2 dark:bg-white/10 dark:text-slate-100" />
                <button type="button" className={subBtn} onClick={() => { const q = searchIn.trim(); if (!q) return; saveSearchLog([q, ...searchLog.filter((x) => x !== q)]); setSearchIn(""); }}>{tr("検索ログに保存")}</button>
              </div>
              {links.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {links.slice(0, 20).map((l, i) => (
                    <li key={`${l.url}-${i}`} className="flex items-center gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-[11px] dark:bg-white/5">
                      <span className="font-semibold text-slate-700 dark:text-slate-100">{l.name}</span>
                      <span className="min-w-0 flex-1 truncate text-slate-500 dark:text-slate-400">{l.url}</span>
                      <button type="button" className={subBtn} onClick={() => copy(l.url)}>{tr("コピー")}</button>
                      <button type="button" className={subBtn} onClick={() => saveLinks(links.filter((_, j) => j !== i))}>{tr("削除")}</button>
                    </li>
                  ))}
                </ul>
              )}
              {searchLog.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {searchLog.slice(0, 20).map((q) => (
                    <button key={q} type="button" className={subBtn} onClick={() => copy(q)} title={tr("タップでコピー")}>{q}</button>
                  ))}
                  <button type="button" className={subBtn} onClick={() => saveSearchLog([])}>{tr("検索ログを全削除")}</button>
                </div>
              )}
            </div>
          )}

          {tab === "memo" && (
            <div className="mt-3">
              <textarea value={memo} onChange={(e) => { setMemo(e.target.value); try { localStorage.setItem("webos.browser.notes", e.target.value); } catch { /* ignore */ } }} rows={4} placeholder={tr("調べ物メモ（自動保存）")} className="w-full resize-y rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-800 outline-none ring-sky-500 focus:ring-2 dark:bg-white/10 dark:text-slate-100" />
              <div className="mt-1.5 flex gap-1.5">
                <button type="button" className={subBtn} onClick={() => copy(memo)}>{tr("メモをコピー")}</button>
                <button type="button" className={subBtn} onClick={() => { setMemo(""); try { localStorage.removeItem("webos.browser.notes"); } catch { /* ignore */ } }}>{tr("メモを消す")}</button>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">{memo.length} {tr("文字")}</span>
              </div>
            </div>
          )}
      </div>
    </div>
  );
}

export default function BrowserApp() {
  // Phone layout: single-row toolbar (back / forward / reload / URL /
  // menu); everything else moves into the ⋯ menu (mobile-Chrome style).
  const phone = usePhoneLayout();
  // Chromebook mode (2026-12-02): when ON, the browser chrome switches
  // to the real ChromeOS Google Chrome light skin — white toolbar,
  // #dee1e6 tab strip, white active tab, #f0f4f9 pill omnibox.
  // When OFF every class string below is exactly the pre-mode one.
  const cb = useChromebookMode();
  // Browser brand skin (2026-12-08, owner instruction): the browser
  // wears the active OS's own browser — name (registry), icon
  // (AppIcon) and toolbar dress. Chrome keeps the existing Chrome
  // dress (light in CB mode, dark otherwise); Safari centres a
  // rounded-rectangle address field on a light bar; Edge uses a
  // light bar with a squared omnibox; Firefox a squared field on
  // its own grey. All controls stay present and functional in
  // every skin — only the dress changes.
  const osSettings = useOsSettings();
  const brandTheme = shellThemeOf(osSettings);
  const skin: "chrome" | "safari" | "edge" | "firefox" = cb
    ? "chrome"
    : brandTheme === "chromeos" || brandTheme === "android" || brandTheme === "androidtab"
      ? "chrome"
      : brandTheme === "ios" || brandTheme === "iphone" || brandTheme === "macos"
        ? "safari"
        : brandTheme === "ubuntu"
          ? "firefox"
          : "edge";
  const toolbarCls =
    skin === "safari"
      ? "relative flex items-center gap-1 bg-[#f6f6f6] px-2 py-1.5 dark:bg-[#2c2c2e]"
      : skin === "edge"
        ? "relative flex items-center gap-1 bg-[#f3f3f3] px-2 py-1.5 dark:bg-[#202020]"
        : skin === "firefox"
          ? "relative flex items-center gap-1 bg-[#f0f0f4] px-2 py-1.5 dark:bg-[#1c1b22]"
          : cb
            ? "relative flex items-center gap-1 bg-white px-2 py-1.5"
            : "relative flex items-center gap-1 bg-white px-2 py-1.5 dark:bg-[#35363a]";
  const omniboxCls =
    skin === "safari"
      ? "mx-auto flex min-w-0 w-full max-w-3xl flex-1 items-center gap-1.5 rounded-lg bg-[#e4e4e7] py-0.5 pl-3 pr-1 text-center transition focus-within:bg-white focus-within:shadow-md dark:bg-[#3a3a3c] dark:focus-within:bg-[#2c2c2e]"
      : skin === "edge"
        ? "flex min-w-0 flex-1 items-center gap-1.5 rounded-md bg-white py-0.5 pl-3 pr-1 shadow-sm ring-1 ring-black/10 transition focus-within:ring-2 focus-within:ring-[#0078d4]/60 dark:bg-[#28292c] dark:ring-white/10"
        : skin === "firefox"
          ? "flex min-w-0 flex-1 items-center gap-1.5 rounded-md bg-white py-0.5 pl-3 pr-1 shadow-sm ring-1 ring-black/10 transition focus-within:ring-2 focus-within:ring-[#0060df]/60 dark:bg-[#2b2a33] dark:ring-white/10"
          : cb
            ? "flex min-w-0 flex-1 items-center gap-1.5 rounded-full bg-[#f0f4f9] py-0.5 pl-3 pr-1 transition focus-within:bg-white focus-within:shadow-[0_1px_6px_rgba(32,33,36,0.28)] focus-within:ring-2 focus-within:ring-[#0b57d0]/50"
            : "flex min-w-0 flex-1 items-center gap-1.5 rounded-full bg-[#f1f3f4] py-0.5 pl-3 pr-1 transition focus-within:bg-white focus-within:shadow-md dark:bg-[#28292c] dark:focus-within:bg-[#202124]";
  // Status display (2026-12-02, user request): outside developer
  // mode the status bubble / placeholder stay plain — "✅ 準備完了"
  // only, a plain one-liner on the backup route, no endpoint URLs,
  // no engine/transport names, no raw error text. Developer mode
  // (main build only, lib/devMode) keeps the detailed readout.
  const dev = useDevMode();
  // Wave 3 session restore: reopen the tabs that were open when the
  // Browser was last closed (see loadBrowserSession). No saved
  // session → the historical first-run behaviour below.
  const [restoredSession] = useState(loadBrowserSession);
  const [tabs, setTabs] = useState<Tab[]>(
    () => restoredSession?.tabs ?? [newTab(loadHomepage() || START_PAGE_URL)],
  );
  const [activeTabId, setActiveTabId] = useState<number>(
    restoredSession?.activeId ?? tabs[0].id,
  );
  /** Recently closed tabs (newest first, persisted, max 10). */
  const [closedTabs, setClosedTabs] = useState<ClosedTabRecord[]>(() => loadClosedTabs());
  /** Desktop-pinned sites (lib/pinnedSites), kept in sync via its event. */
  const [pinnedSites, setPinnedSites] = useState<PinnedSite[]>(() => loadPinnedSites());
  /**
   * Engagement latch for keyboard shortcuts (the Breakout pattern):
   * true only while the pointer/focus is inside THIS browser window,
   * so Ctrl+Shift+T never steals keys from another app.
   */
  const engagedRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  /** Tab-strip drag reorder state (pointer based). */
  const stripRef = useRef<HTMLDivElement>(null);
  const dragTabRef = useRef<{ id: number; startX: number; moved: boolean } | null>(null);
  const suppressTabClickRef = useRef(false);
  const [draggingTabId, setDraggingTabId] = useState<number | null>(null);
  // Tab split view: id of the tab shown in the right-hand pane
  // alongside the active tab, or null when split is off.
  const [splitTabId, setSplitTabId] = useState<number | null>(null);
  // Split-pane error recovery (2.17): the split frame's probes run
  // the same UV-error recovery sequence as the main frame's (until
  // 2.16 the split frame's onProbe was a no-op, so a proxied load
  // failure in the pane — e.g. the reload that follows the pane's
  // "activate" button — sat on the UV error page forever).
  // splitStuck turns true when the sequence is exhausted; the pane
  // then shows a manual reload banner.
  const [splitStuck, setSplitStuck] = useState(false);
  const lastSplitErrorEvalRef = useRef<{ epoch: number; at: number }>({ epoch: -1, at: 0 });
  // Restricted site routes (rxSiteGate): the URL whose opening
  // was refused, while the block screen is up for it.
  const { pro: rxPro, ready: rxReady } = useRx();
  const [rxBlockedUrl, setRxBlockedUrl] = useState<string | null>(null);
  const [rxPanelOpen, setRxPanelOpen] = useState(false);
  // External-site browsing pass (2026-12-30): free on 5 unique sites,
  // then the inline BrowsePassGate card asks for the ad-gate pass.
  // Entirely separate from the Pro entitlement above.
  const browsePass = useBrowsePass();
  const [browseBlockedUrl, setBrowseBlockedUrl] = useState<string | null>(null);
  // Yohaland replacement (SurvivorReplace): per tab|URL opt-outs
  // where the user explicitly asked for the original site via the
  // replacement screen's 「元のサイトを開く」 button. Keyed by
  // `${tabId}|${url}` so a fresh navigation to the site replaces
  // again, while back/forward onto the bypassed entry keeps the
  // original for that entry.
  const [yohalandBypass, setYohalandBypass] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const [proxyState, setProxyState] = useState<"starting" | "ready" | "error">("starting");
  const [proxyError, setProxyError] = useState<string>("");
  const [engine, setEngine] = useState<SearchEngineId>(() => loadSearchEngine());
  const [transport, setTransportState] = useState<TransportEngine>(() => getTransportEngine());
  // Manual engine lock (2026-11-26): true while the user has pinned
  // an engine in the toolbar select. While locked, no automatic
  // switching (align / fallback / memory rewrite) may occur — see
  // lib/proxy.ts hasManualEngineChoice.
  const [manualEngine, setManualEngine] = useState<boolean>(() => hasManualEngineChoice());
  // Origin isolation (2026-11-27): the browsing proxy lives on the
  // proxy origin inside a ProxyFrame host; the endpoint the HOST is
  // connected through is reported back via its engine events.
  const [endpointInfo, setEndpointInfo] = useState<ProxyEndpointInfo | null>(null);
  const [switchingTransport, setSwitchingTransport] = useState(false);
  // Path mode (2026-12-08): which route proxied HTTP requests take
  // — Wisp, the Wisp-independent browsing relay, or automatic
  // failover between them. Owned by lib/proxy (persisted); the host
  // is commanded through the frame handle like the engine.
  const [pathMode, setPathModeState] = useState<PathMode>(() => getPathMode());
  const [switchingPath, setSwitchingPath] = useState(false);
  const [transportMsg, setTransportMsg] = useState<string>("");
  const [startQuery, setStartQuery] = useState("");
  const [dlOpen, setDlOpen] = useState(false);
  const [dlUrl, setDlUrl] = useState("");
  const [dlStatus, setDlStatus] = useState<DownloadStatus>({ kind: "idle" });
  const [dlHistory, setDlHistory] = useState<DownloadRecord[]>([]);
  /** Downloads currently in flight (real progress where the pipeline reports it). */
  const [activeDownloads, setActiveDownloads] = useState<ActiveDownload[]>([]);
  /** Name of the shared save folder (from IndexedDB), null when unset. */
  const [dlDirName, setDlDirName] = useState<string | null>(null);
  const [dlDirWritable, setDlDirWritable] = useState(false);
  /**
   * True when the active tab's document has been stuck in "loading" for
   * over 45 s. Proxied pages can stall indefinitely when a subresource
   * request never completes inside the transport (the service worker now
   * errors such requests out, but belt-and-braces: surface it in the UI
   * with a way out instead of leaving a silent white page).
   */
  const [loadStuck, setLoadStuck] = useState(false);
  /**
   * The active tab's document is still loading (latest host probe
   * said readyState "loading", or a fresh navigation just started).
   * Drives only the thin progress bar at the top of the page view —
   * since the 2026-12-03 load-feel rework the page itself is shown
   * progressively and never covered while it loads.
   */
  const [pageLoading, setPageLoading] = useState(false);
  // True while the active tab shows a UV error page and the automatic
  // recovery sequence (heal → engine fallback) is exhausted. Without
  // this the dead transport leaves Ultraviolet's raw error page on
  // screen forever ("there are no bare clients") with no way forward
  // but a manual reload the user has no reason to try.
  const [transportStuck, setTransportStuck] = useState(false);
  /**
   * The active tab's page is a search engine's bot wall (lib/botWall)
   * — the engine's own risk check answered instead of results. Not a
   * proxy failure: the banner explains it in plain words and offers
   * a reload or the same search in another engine. Dismissal is
   * remembered per document (navEpoch) so the banner does not nag
   * about the same wall, but a fresh wall document re-offers it.
   */
  const [botWall, setBotWall] = useState<BotWallKind | null>(null);
  const botWallDismissedRef = useRef<{ epoch: number; kind: BotWallKind } | null>(null);
  const forceReconnectAttemptsRef = useRef(0);
  const loadSinceRef = useRef(0);
  /** The ProxyFrame showing the active tab (origin-isolated host). */
  const proxyFrameRef = useRef<ProxyFrameHandle>(null);
  /** Bumped to force a fresh host page (Retry / hard resets). */
  const [frameMountKey, setFrameMountKey] = useState(0);
  /** Latest probe reported by the host for the active tab's page. */
  const lastProbeRef = useRef<ProxyProbe | null>(null);
  /** Pacing for error-probe evaluation (see handleHostProbe). */
  const lastErrorEvalRef = useRef<{ epoch: number; at: number }>({ epoch: -1, at: 0 });
  const dlCounter = useRef(0);

  /** Re-read the shared download folder from IndexedDB (set by the File Manager or the picker below). */
  const refreshDlDir = useCallback(async () => {
    if (!fsAccessSupported) return;
    const dir = await loadDownloadDirHandle();
    setDlDirName(dir ? dir.name : null);
    setDlDirWritable(dir ? await ensureDirWritePermission(dir, false) : false);
  }, []);

  useEffect(() => {
    void refreshDlDir();
  }, [refreshDlDir]);

  // Wave 3: persist the tab session (tabs + active tab) so the next
  // Browser launch restores it. Private tabs are filtered out inside
  // saveBrowserSession. perf-client5 (2026-12-30): the write is debounced
  // (bursts of tab/title changes collapse into one JSON.stringify) and
  // flushed when the page goes away, so a change just before closing
  // the window is not lost.
  const sessionSaverRef = useRef<DebouncedSaver<{ tabs: Tab[]; activeTabId: number }> | null>(null);
  if (!sessionSaverRef.current) {
    sessionSaverRef.current = createDebouncedSaver(
      (pending) => saveBrowserSession(pending.tabs, pending.activeTabId),
      SESSION_SAVE_DEBOUNCE_MS,
      {
        set: (fn, ms) => window.setTimeout(fn, ms),
        clear: (id) => window.clearTimeout(id),
      },
    );
  }
  useEffect(() => {
    sessionSaverRef.current?.schedule({ tabs, activeTabId });
  }, [tabs, activeTabId]);
  useEffect(() => {
    const flush = () => sessionSaverRef.current?.flush();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  // Wave 3: keep this window's pinned-sites view in sync with
  // lib/pinnedSites (the ⋮ menu's pin toggle reads from this).
  useEffect(() => subscribePinnedSites(setPinnedSites), []);

  /** "Choose save folder" — picker runs in this click's user gesture, then the handle is shared via IndexedDB. */
  const chooseDlDir = async () => {
    try {
      const dir = await pickAndSaveDownloadDir();
      setDlDirName(dir.name);
      setDlDirWritable(await ensureDirWritePermission(dir, false));
      setDlStatus({ kind: "idle" });
    } catch {
      // Picker cancelled — leave the previous state untouched.
    }
  };

  const changeEngine = (id: SearchEngineId) => {
    setEngine(id);
    try { localStorage.setItem(ENGINE_STORAGE_KEY, id); } catch { /* ignore */ }
  };
  const inputRef = useRef<HTMLInputElement>(null);

  /** Bumped on every (re)start so the "starting" watchdog gets a fresh window per attempt. */
  const [startEpoch, setStartEpoch] = useState(0);

  // Origin isolation: proxyState follows the ProxyFrame HOST's phase
  // (onState below) — the host owns the browsing proxy (UV service
  // worker + transport on the proxy origin). The shell-side initProxy
  // (download transport only) is NOT run at launch anymore
  // (perf-client1, 2026-12-30): it used to load a second UV bundle +
  // Bare-Mux worker + libcurl WASM on the shell origin beside the
  // host's at every Browser launch. lib/download.ts lazy-inits it on
  // the first proxied download instead.
  const retryProxy = useCallback(() => {
    setProxyState("starting");
    setProxyError("");
    setStartEpoch((n) => n + 1);
    setFrameMountKey((k) => k + 1);
  }, []);

  /** Last time the transport was re-applied for healing (ms epoch). */
  const healRef = useRef(0);
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;
  /** Mirrors for use inside interval/timeout callbacks. */
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const transportRef = useRef(transport);
  transportRef.current = transport;
  const proxyReadyRef = useRef(false);
  proxyReadyRef.current = proxyState === "ready";

  /**
   * Per-navigation recovery state for the heal → engine-fallback
   * sequence, keyed by `${tabId}|${url}`:
   *  1. heal: rebuild the transport (fresh engine session) and retry
   *     the SAME engine — fixes dropped Wisp sockets and libcurl.js
   *     sessions that degrade after a hung/aborted request starts
   *     failing every subsequent request.
   *  2. fallback: if the page still fails right after a heal, switch
   *     to the OTHER engine and retry; on success the host is
   *     remembered (lib/proxy.ts) so it opens on that engine directly
   *     next time.
   */
  interface NavRecovery {
    healedAt: number;
    fallbackTried: boolean;
    /** The error carried a transport-death signature (see TRANSPORT_DEATH_RE). */
    portDeath?: boolean;
  }
  const navRecoveryRef = useRef<Map<string, NavRecovery>>(new Map());
  /** Serializes automatic engine switches (domain memory / fallback). */
  const autoSwitchRef = useRef(false);
  /** Latest handleLoadStuck, called from the loading watchdog interval. */
  const stuckRecoveryRef = useRef<() => boolean>(() => false);

  // Epoxy does not reconnect a dropped Wisp WebSocket: after the tab has
  // been backgrounded (mobile browsers freeze/suspend aggressively, and the
  // box on the other end suspends too), the registered transport is a dead
  // shell and fetches fail with "MuxTaskEnded". Re-apply the transport when
  // the OS window becomes visible again, throttled to once per 30s.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - healRef.current < 30000) return;
      healRef.current = now;
      // Heal both transports: the host's (browsing) and the shell's
      // (downloads share the same failure mode).
      void proxyFrameRef.current?.refreshTransport().catch(() => {
        /* a later navigation's error-page heal will retry */
      });
      void refreshTransport().catch(() => {
        /* a later navigation's error-page heal will retry */
      });
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  /**
   * "starting" watchdog. If proxy init neither resolves nor rejects
   * (a service-worker / mux-worker state the internal timeouts did not
   * anticipate), the toolbar used to sit in "starting" forever with the
   * engine select disabled and no way out — the silent half of the
   * 2026-11-25 incident. Retry once automatically per session; if the
   * second attempt also stalls, surface the error state, whose Retry
   * button is the visible way out.
   */
  const startWatchdogRef = useRef(0);
  useEffect(() => {
    if (proxyState !== "starting") return;
    const timer = window.setTimeout(() => {
      if (startWatchdogRef.current < 1) {
        startWatchdogRef.current += 1;
        retryProxy();
      } else {
        setProxyError(
          tr("プロキシの起動がタイムアウトしました。「再試行」でもう一度試してください。"),
        );
        setProxyState("error");
      }
    }, 60000);
    return () => window.clearTimeout(timer);
  }, [proxyState, startEpoch, retryProxy]);

  /**
   * Engine-switch latch watchdog. changeTransport / switchAppliedEngine
   * hold `switchingTransport` while the transport is re-applied; the
   * apply is timeout-bounded in lib/proxy.ts, but as a last resort a
   * switch that still has not finished after 150 s releases the latch
   * and says so, instead of leaving the select disabled in silence.
   */
  useEffect(() => {
    if (!switchingTransport) return;
    const timer = window.setTimeout(() => {
      setSwitchingTransport(false);
      setTransportMsg(
        tr("エンジン切替がタイムアウトしました。もう一度お試しください。"),
      );
    }, 150000);
    return () => window.clearTimeout(timer);
  }, [switchingTransport]);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const currentUrl = activeTab ? activeTab.history[activeTab.index] : "";
  // Yohaland replacement is render-derived from the tab's standing
  // URL, so every entry route (address bar, bookmarks, history,
  // restored session, in-page navigation reported by the host)
  // lands on the cheat screen without each navigation function
  // needing its own interception.
  const yohalandKey = activeTab ? `${activeTab.id}|${currentUrl}` : "";
  const yohalandActive =
    !!activeTab && isYohalandUrl(currentUrl) && !yohalandBypass.has(yohalandKey);
  const bypassYohaland = useCallback((key: string) => {
    setYohalandBypass((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }, []);
  const openOriginalYohaland = useCallback(() => {
    bypassYohaland(yohalandKey);
  }, [bypassYohaland, yohalandKey]);
  // Does the active tab give the (single, persistent) proxy frame a
  // real URL? False for the start page and for gated URLs (rx /
  // browse allowance / Yohaland) whose initialUrl is "".
  const activeFrameTarget =
    activeTab &&
    !(
      activeTab.srcUrl === START_PAGE_URL ||
      yohalandActive ||
      (rxSiteGate(activeTab.srcUrl) != null && !rxPro) ||
      (!browsePass.active && wouldBlockBrowse(activeTab.srcUrl, browsePass.state))
    )
      ? activeTab.srcUrl
      : "";
  /**
   * The URL the persistent frame is allowed to show. While empty (start
   * page / gated URL) the frame may still display the previous tab's
   * page hidden — its nav/probe messages must not be attributed to
   * this tab.
   */
  const frameHasTargetRef = useRef(false);
  frameHasTargetRef.current = activeFrameTarget !== "";
  // Split pane tab (raw): only a real, distinct tab counts; the
  // integrity effect below repairs splitTabId when it stops pointing
  // at one. The mobile-view suppression is applied where viewMode is
  // in scope (splitPaneTab, after the extras state below).
  const splitTab =
    splitTabId != null
      ? (tabs.find((t) => t.id === splitTabId && t.id !== activeTabId) ?? null)
      : null;

  const [bookmarks, setBookmarks] = useState<Bookmark[]>(() => loadBookmarks());
  const currentBookmarked = !!currentUrl && bookmarks.some((b) => b.url === currentUrl);

  /** Star button: add the current page, or remove it when already bookmarked. */
  const toggleBookmark = () => {
    if (!currentUrl || currentUrl === START_PAGE_URL) return;
    setBookmarks((list) => {
      const next = list.some((b) => b.url === currentUrl)
        ? list.filter((b) => b.url !== currentUrl)
        : [
            ...list,
            {
              title: activeTab?.title || currentUrl.replace(/^https?:\/\//, ""),
              url: currentUrl,
            },
          ];
      saveBookmarks(next);
      return next;
    });
  };

  const removeBookmark = (url: string) => {
    setBookmarks((list) => {
      const next = list.filter((b) => b.url !== url);
      saveBookmarks(next);
      return next;
    });
  };

  /* ---------------- browser extras (history / find / zoom / view / reader) ---------------- */

  const [historyEntries, setHistoryEntries] = useState<HistoryEntry[]>(() => loadHistoryEntries());
  const [historyOpen, setHistoryOpen] = useState(false);
  /** Free-text filter for the history panel (title + URL match). */
  const [historyQuery, setHistoryQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  /** Wave 6: BrowserToolsPanel is a toolbar popover, not a resident bar. */
  const [toolsOpen, setToolsOpen] = useState(false);
  const [tabMenuId, setTabMenuId] = useState<number | null>(null);
  const [homepage, setHomepage] = useState<string>(() => loadHomepage());
  const [homepageDraft, setHomepageDraft] = useState("");
  const [zoom, setZoom] = useState<number>(() => loadZoom());
  const [viewMode, setViewMode] = useState<ViewMode>(() => loadViewMode());
  // Effective split pane: mobile view mode never splits (the two
  // panes would be crushed), so the pane simply does not render.
  const splitPaneTab = viewMode === "mobile" ? null : splitTab;
  const isSplit = splitPaneTab != null;
  const splitYohalandUrl = splitPaneTab
    ? splitPaneTab.history[splitPaneTab.index]
    : "";
  const splitYohalandActive =
    !!splitPaneTab &&
    isYohalandUrl(splitYohalandUrl) &&
    !yohalandBypass.has(`${splitPaneTab.id}|${splitYohalandUrl}`);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [findMsg, setFindMsg] = useState("");
  const [reader, setReader] = useState<{ title: string; text: string } | null>(null);
  const [shotMsg, setShotMsg] = useState("");

  const changeZoom = (next: number) => {
    const clamped = Math.min(2, Math.max(0.5, Math.round(next * 10) / 10));
    setZoom(clamped);
    try { localStorage.setItem(ZOOM_STORAGE_KEY, String(clamped)); } catch { /* ignore */ }
  };

  const changeViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    try { localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode); } catch { /* ignore */ }
  };

  const applyHomepage = (raw: string) => {
    const value = raw.trim();
    const url = value ? normalizeInput(value, engine) : "";
    setHomepage(url);
    setHomepageDraft("");
    try {
      if (url) localStorage.setItem(HOMEPAGE_STORAGE_KEY, url);
      else localStorage.removeItem(HOMEPAGE_STORAGE_KEY);
    } catch { /* ignore */ }
  };

  const goHome = () => {
    if (homepage) navigate(homepage);
    else {
      expectingRef.current.add(activeTabId);
      updateTab(activeTabId, (t) => {
        const pushed = pushHistoryEntry(t.history, t.index, START_PAGE_URL);
        return {
          ...t,
          history: pushed.history,
          index: pushed.index,
          input: "",
          title: "",
          srcUrl: START_PAGE_URL,
        };
      });
    }
  };

  // Record settled navigations into the global history. Private tabs are
  // excluded; consecutive duplicates only refresh the title.
  const activeTabPrivate = activeTab?.private ?? false;
  const activeTabTitle = activeTab?.title ?? "";
  useEffect(() => {
    if (!currentUrl || currentUrl === START_PAGE_URL || activeTabPrivate) return;
    if (!/^https?:\/\//.test(currentUrl)) return;
    setHistoryEntries((list) => {
      let next: HistoryEntry[];
      if (list[0]?.url === currentUrl) {
        if (!activeTabTitle || list[0].title === activeTabTitle) return list;
        next = [{ ...list[0], title: activeTabTitle }, ...list.slice(1)];
      } else {
        next = [
          { url: currentUrl, title: activeTabTitle || currentUrl, time: Date.now() },
          ...list,
        ].slice(0, HISTORY_LIMIT);
      }
      saveHistoryEntries(next);
      return next;
    });
  }, [currentUrl, activeTabTitle, activeTabPrivate]);

  const clearHistory = () => {
    setHistoryEntries([]);
    saveHistoryEntries([]);
  };

  /**
   * Find in the proxied page. The page lives on the proxy origin, so
   * the host runs window.find() there and reports the result.
   */
  const runFind = (backwards: boolean) => {
    const q = findQuery.trim();
    if (!q) return;
    const frame = proxyFrameRef.current;
    if (!frame) {
      setFindMsg(tr("このページでは検索できません"));
      return;
    }
    void frame
      .find(q, backwards)
      .then((found) => setFindMsg(found ? "" : tr("見つかりませんでした")))
      .catch(() => setFindMsg(tr("このページでは検索できません")));
  };

  /**
   * Reader mode: the host strips the proxied document down to its
   * main text (same heuristic as before — prefer <article>/<main>,
   * drop chrome elements, then take innerText) and returns it.
   */
  const openReader = () => {
    setMenuOpen(false);
    const frame = proxyFrameRef.current;
    if (!frame) {
      setReader({ title: activeTab?.title || tr("リーダーモード"), text: tr("ページを読み取れませんでした。") });
      return;
    }
    void frame
      .reader()
      .then((r) => {
        if (!r) {
          setReader({ title: activeTab?.title || tr("リーダーモード"), text: tr("ページを読み取れませんでした。") });
          return;
        }
        setReader({
          title: r.title || activeTab?.title || tr("リーダーモード"),
          text: r.text || tr("本文を抽出できませんでした。"),
        });
      })
      .catch(() => {
        setReader({ title: activeTab?.title || tr("リーダーモード"), text: tr("ページを読み取れませんでした。") });
      });
  };

  /**
   * Screenshot the proxied page: the host serializes its document
   * into an SVG foreignObject and rasterizes it to a PNG Blob there;
   * the save below runs the normal pipeline from this document.
   * Images loaded from external URLs often do NOT render inside an
   * SVG image — the UI note says so.
   */
  const captureScreenshot = async () => {
    setMenuOpen(false);
    // Same gesture-freshness concern as downloads: the render below is
    // async, so secure the save-folder permission up front.
    void prepareDownloadDirPermission();
    const frame = proxyFrameRef.current;
    if (!frame) {
      setShotMsg(tr("スクリーンショットを撮れませんでした"));
      return;
    }
    try {
      const blob = await frame.screenshot();
      if (!blob) throw new Error("empty screenshot");
      const stamp = new Date()
        .toISOString()
        .replace(/[:.]/g, "-")
        .replace("T", "_")
        .slice(0, 19);
      const filename = `screenshot-${stamp}.png`;
      const outcome = await saveDownloadedBlob(blob, filename, {
        requestPermission: true,
      });
      const dest = destLabel(outcome);
      setShotMsg(tr("スクリーンショットを保存しました（{dest}）", { "dest": dest }));
      setDlHistory((h) => [
        {
          id: ++dlCounter.current,
          filename,
          size: blob.size,
          time: new Date().toLocaleTimeString(),
          url: currentUrl,
          dest,
          status: "done" as const,
        },
        ...h,
      ]);
      void refreshDlDir();
    } catch {
      setShotMsg(tr("スクリーンショットを撮れませんでした"));
    }
  };

  const updateTab = useCallback((id: number, fn: (t: Tab) => Tab) => {
    setTabs((ts) => ts.map((t) => (t.id === id ? fn(t) : t)));
  }, []);

  /**
   * Reload a tab's page. The main ProxyFrame is a single persistent
   * frame (perf-client1, 2026-12-30) — no longer remounted by a
   * reloadKey — so for the active tab the reload is an in-place
   * "reload" command to the host (ProxyFrame.reloadFrame): the host's
   * own boot (SW + transport + gate) is kept and only the inner page
   * reloads. The reloadKey bump still runs: it resets the load
   * watchdog and remounts a split-pane frame (whose key still
   * includes reloadKey).
   */
  const reloadTab = useCallback(
    (tabId: number) => {
      updateTab(tabId, (t) => ({ ...t, reloadKey: t.reloadKey + 1 }));
      if (tabId === activeTabIdRef.current) {
        const tab = tabsRef.current.find((t) => t.id === tabId);
        if (tab && tab.srcUrl && tab.srcUrl !== START_PAGE_URL) {
          proxyFrameRef.current?.reloadFrame();
        }
      }
    },
    [updateTab],
  );

  /**
   * Tabs whose next iframe load was commanded by us (address bar, back /
   * forward, reload, tab switch). For those loads, a URL that differs from
   * the history entry (e.g. a redirect) REPLACES the entry; loads we did
   * not command are in-page navigations and PUSH a new entry.
   */
  const expectingRef = useRef<Set<number>>(new Set());
  /** True while the user is editing the address bar (sync must not clobber). */
  const inputFocusedRef = useRef(false);

  /**
   * Address-bar draft (perf-client5, 2026-12-30): while the user
   * types, the omnibox edits only this local string — the active tab's
   * stored `input` (and with it the whole `tabs` state → Browser
   * re-render → session save) is written on commit (Enter / blur /
   * clear), not on every keystroke.
   */
  const activeTabInput = activeTab?.input ?? "";
  const [inputDraft, setInputDraft] = useState<string>(activeTabInput);
  /** True once the draft diverges from the tab's stored input. */
  const inputDirtyRef = useRef(false);
  const draftTabIdRef = useRef(activeTabId);
  useEffect(() => {
    // A tab switch always drops an unfinished edit (the new tab's own
    // input takes over). Within the same tab, leave the draft alone
    // while the user is mid-edit; otherwise mirror the stored input
    // (navigation, back/forward, host nav sync).
    const tabChanged = draftTabIdRef.current !== activeTabId;
    draftTabIdRef.current = activeTabId;
    if (tabChanged) inputDirtyRef.current = false;
    if (!tabChanged && inputFocusedRef.current && inputDirtyRef.current) return;
    setInputDraft(activeTabInput);
  }, [activeTabId, activeTabInput]);
  /** Commit a typed value into the active tab's stored input. */
  const commitInputValue = useCallback(
    (value: string) => {
      inputDirtyRef.current = false;
      updateTab(activeTabIdRef.current, (t) => (t.input === value ? t : { ...t, input: value }));
    },
    [updateTab],
  );

  /**
   * Switch the APPLIED engine without changing the user's persisted
   * global preference (lib/proxy.ts applyTransportEngine). Used by the
   * per-domain memory and the automatic fallback. Optionally reloads a
   * tab so it retries on the new engine. Returns false (and restores
   * the previous engine) when the new engine fails to start.
   */
  const switchAppliedEngine = useCallback(
    async (next: TransportEngine, reloadTabId?: number): Promise<boolean> => {
      const prev = transportRef.current;
      if (next === prev) {
        if (reloadTabId != null) {
          expectingRef.current.add(reloadTabId);
          reloadTab(reloadTabId);
        }
        return true;
      }
      if (autoSwitchRef.current) return false;
      autoSwitchRef.current = true;
      setSwitchingTransport(true);
      try {
        // The browsing transport lives in the host now: command it
        // first, then mirror to the shell transport (downloads).
        await proxyFrameRef.current?.setEngine(next);
        await applyTransportEngine(next);
        setTransportState(next);
        if (reloadTabId != null) {
          expectingRef.current.add(reloadTabId);
          reloadTab(reloadTabId);
        }
        return true;
      } catch {
        try {
          await proxyFrameRef.current?.setEngine(prev);
          await applyTransportEngine(prev);
        } catch {
          /* the status line / next navigation will surface the failure */
        }
        return false;
      } finally {
        autoSwitchRef.current = false;
        setSwitchingTransport(false);
      }
    },
    [reloadTab],
  );

  /**
   * Advance the recovery sequence for one navigation (see
   * navRecoveryRef): heal first, engine fallback second. Returns true
   * when an action was taken and the tab is being retried; false when
   * the sequence is exhausted or an action is already in flight.
   */
  const advanceRecovery = useCallback(
    (tabId: number, url: string, portDeath = false): boolean => {
      // Manual engine lock (engine-lock1): while the user has pinned
      // an engine by hand, NO automatic recovery runs at all — no
      // heal, no fallback, no memory rewrite, and no escalation to a
      // guarded full-page reload. The failed page simply stays on the
      // pinned engine and the manual recovery banner takes over
      // (callers treat a false return as "exhausted").
      if (hasManualEngineChoice()) return false;
      const key = `${tabId}|${url}`;
      const now = Date.now();
      const rec = navRecoveryRef.current.get(key) ?? {
        healedAt: 0,
        fallbackTried: false,
      };
      if (portDeath) rec.portDeath = true;
      // No time-based re-entry guard is needed: each step flips state
      // (healedAt / fallbackTried), so consecutive error loads walk the
      // sequence forward exactly once per step and then stop.
      if (!rec.healedAt || now - rec.healedAt > 60000) {
        rec.healedAt = now;
        navRecoveryRef.current.set(key, rec);
        healRef.current = now;
        // Heal the HOST's transport (the browsing path); the shell
        // transport is refreshed alongside for downloads.
        const heal = proxyFrameRef.current
          ? proxyFrameRef.current.refreshTransport()
          : refreshTransport();
        void heal
          .then(() => {
            void refreshTransport().catch(() => {});
            expectingRef.current.add(tabId);
            reloadTab(tabId);
          })
          .catch(() => {
            /* stay on the error page; the user can reload manually */
          });
        return true;
      }
      if (rec.portDeath) {
        // Transport-death signature: the mux worker / MessagePort
        // supply itself is broken, so switching engines (same worker,
        // same ports) is pointless. Escalate to ONE guarded full-page
        // reload, which rebuilds the dedicated worker, the SW port
        // responder and the transport from the current deployment —
        // and re-checks the service worker on the way. If even that
        // already happened within the guard window, report exhaustion
        // so the manual recovery banner takes over.
        navRecoveryRef.current.set(key, rec);
        if (!tryGuardedPortDeathReload()) return false;
        setTransportMsg(tr("接続基盤が壊れているため、Web OS を再読み込みして復旧します…"));
        resetServiceWorkerAndReload(() => proxyFrameRef.current?.resetHost());
        return true;
      }
      if (!rec.fallbackTried) {
        rec.fallbackTried = true;
        navRecoveryRef.current.set(key, rec);
        // Manual engine lock: the user pinned this engine by hand, so
        // the automatic fallback to the other engine is forbidden —
        // fall through to the final step (guarded reload) instead.
        // Heal above (same-engine rebuild) is not a switch and stays.
        if (!hasManualEngineChoice()) {
          const other: TransportEngine = transportRef.current === "libcurl" ? "epoxy" : "libcurl";
          setTransportMsg(
            tr("このページは {engine} に切り替えて再試行しています…", { "engine": other === "libcurl" ? "Libcurl" : "Epoxy" }),
          );
          void switchAppliedEngine(other, tabId);
          return true;
        }
      }
      // Final step for every episode: ONE guarded last-resort reload
      // that also drops the SW registration. This covers wedges that
      // never render a readable error page — a load that hangs forever
      // on a dead SW port reaches this step via the stuck-load
      // watchdog (handleLoadStuck) instead of sitting there silently.
      navRecoveryRef.current.set(key, rec);
      if (!tryGuardedPortDeathReload()) return false;
      setTransportMsg(tr("復旧のため Web OS を再読み込みします…"));
      resetServiceWorkerAndReload(() => proxyFrameRef.current?.resetHost());
      return true;
    },
    [reloadTab, switchAppliedEngine],
  );

  /**
   * Run `act` (a tab-state change that starts a load of `url`) after
   * aligning the applied engine with the per-domain memory for url's
   * host, when a memory exists. Without a memory the action runs
   * immediately on the current engine.
   */
  const alignEngineThen = useCallback(
    (url: string, act: () => void) => {
      const host = hostOf(url);
      const remembered = host ? getRememberedEngine(host) : null;
      if (remembered && remembered !== transportRef.current && proxyReadyRef.current) {
        void switchAppliedEngine(remembered).then(act, act);
      } else {
        act();
      }
    },
    [switchAppliedEngine],
  );

  // External-site browsing allowance: count a new unique site (up to
  // five) or refuse when the allowance is used up and no pass is held.
  // The refusal opens the inline BrowsePassGate card (not a modal).
  const allowBrowse = useCallback((url: string): boolean => {
    const decision = consumeBrowseAccess(url);
    if (!decision.allowed) {
      setBrowseBlockedUrl(url);
      return false;
    }
    setBrowseBlockedUrl(null);
    return true;
  }, []);

  const navigate = useCallback(
    (raw: string) => {
      const url = normalizeInput(raw, engine);
      // Restricted site route: refuse before the tab (and the
      // frame behind it) is ever pointed at the URL.
      if (rxSiteGate(url) && !isRxNow()) {
        setRxBlockedUrl(url);
        return;
      }
      if (!allowBrowse(url)) return;
      // Anonymous activity analytics: hostname only, never path/query.
      trackUrlOpen(url);
      // Web search executed (engine id only — never the query text).
      const searchEng = searchEngineIdOfUrl(url);
      if (searchEng) trackWebSearch(searchEng);
      alignEngineThen(url, () => {
        expectingRef.current.add(activeTabId);
        updateTab(activeTabId, (t) => {
          const pushed = pushHistoryEntry(t.history, t.index, url);
          return {
            ...t,
            history: pushed.history,
            index: pushed.index,
            input: url,
            title: "",
            srcUrl: url,
          };
        });
      });
    },
    [activeTabId, updateTab, engine, alignEngineThen, allowBrowse],
  );

  const goBack = () => {
    const target = activeTab && activeTab.index > 0 ? activeTab.history[activeTab.index - 1] : null;
    if (!target) return;
    if (rxSiteGate(target) && !isRxNow()) {
      setRxBlockedUrl(target);
      return;
    }
    if (!allowBrowse(target)) return;
    alignEngineThen(target, () => {
      expectingRef.current.add(activeTabId);
      updateTab(activeTabId, (t) =>
        t.index > 0
          ? { ...t, index: t.index - 1, input: t.history[t.index - 1], srcUrl: t.history[t.index - 1] }
          : t,
      );
    });
  };
  const goForward = () => {
    const target =
      activeTab && activeTab.index < activeTab.history.length - 1
        ? activeTab.history[activeTab.index + 1]
        : null;
    if (!target) return;
    if (rxSiteGate(target) && !isRxNow()) {
      setRxBlockedUrl(target);
      return;
    }
    if (!allowBrowse(target)) return;
    alignEngineThen(target, () => {
      expectingRef.current.add(activeTabId);
      updateTab(activeTabId, (t) =>
        t.index < t.history.length - 1
          ? {
              ...t,
              index: t.index + 1,
              input: t.history[t.index + 1],
              srcUrl: t.history[t.index + 1],
            }
          : t,
      );
    });
  };
  const reload = () => {
    expectingRef.current.add(activeTabId);
    reloadTab(activeTabId);
  };

  /**
   * MANUAL proxy engine switch (the toolbar select). libcurl's real
   * curl HTTP/2 stack can open YouTube, which epoxy's hyper stack
   * cannot, so libcurl is the default; the manual choice persists in
   * localStorage (lib/proxy.ts) as the global preference and the
   * transport is re-applied through the same mechanism as the
   * MuxTaskEnded self-heal. On failure we fall back to the previous
   * engine rather than leaving a dead transport. Automatic per-domain
   * switching (switchAppliedEngine) does NOT touch this preference.
   */
  const changeTransport = async (next: TransportEngine | "auto") => {
    if (next === "auto") {
      // Release the manual lock: back to automatic selection
      // (per-host memory + fallback), applied engine returns to the
      // default (libcurl).
      if (!manualEngine || switchingTransport) return;
      setSwitchingTransport(true);
      setTransportMsg("");
      try {
        clearManualEngineChoice();
        setManualEngine(false);
        await applyTransportEngine("libcurl");
        await proxyFrameRef.current?.setEngine("libcurl");
        setTransportState("libcurl");
        setTransportMsg(tr("エンジン選択を「自動」に戻しました（サイトごとに最適なエンジンへ自動で切り替わります）"));
        if (currentUrl && currentUrl !== START_PAGE_URL) reload();
      } catch {
        setTransportMsg(tr("自動に戻す処理に失敗しました。もう一度お試しください。"));
      } finally {
        setSwitchingTransport(false);
      }
      return;
    }
    if (switchingTransport) return;
    if (next === transport && manualEngine) return;
    const prev = transport;
    setSwitchingTransport(true);
    setTransportMsg("");
    try {
      await setTransportEngine(next);
      await proxyFrameRef.current?.setEngine(next);
      setTransportState(next);
      setManualEngine(true);
      setTransportMsg(
        tr("エンジンを {engine} に固定しました（自動では切り替わりません）", { "engine": next === "libcurl" ? "Libcurl" : "Epoxy" }),
      );
      if (currentUrl && currentUrl !== START_PAGE_URL) reload();
    } catch {
      try {
        await setTransportEngine(prev);
        await proxyFrameRef.current?.setEngine(prev);
      } catch {
        /* the status line / next navigation will surface the failure */
      }
      setTransportState(prev);
      setManualEngine(true);
      setTransportMsg(
        next === "libcurl"
          ? tr("Libcurl エンジンの起動に失敗したため、Epoxy に戻しました。")
          : tr("Epoxy エンジンの起動に失敗したため、Libcurl に戻しました。"),
      );
    } finally {
      setSwitchingTransport(false);
    }
  };

  /**
   * Path mode switch (the menu's 「通信経路」 select, 2026-12-08).
   * Persists the preference in lib/proxy, re-applies the shell
   * transport, commands the browsing host, and reloads the current
   * page on the new route. On failure the previous mode is restored
   * so the browser is never left on a half-applied route.
   */
  const changePathMode = async (next: PathMode) => {
    if (next === pathMode || switchingPath || switchingTransport) return;
    const prev = pathMode;
    setSwitchingPath(true);
    setTransportMsg("");
    try {
      await setPathModePref(next);
      await proxyFrameRef.current?.setPathMode(next);
      setPathModeState(next);
      setTransportMsg(
        next === "relay"
          ? tr("🔀 経路をリレー（サーバ取得）に切り替えました")
          : next === "wisp"
            ? tr("🔒 経路を Wisp に固定しました")
            : tr("🔀 経路を「自動」にしました（Wisp が使えないときはリレー経路へ自動で切り替わります）"),
      );
      if (currentUrl && currentUrl !== START_PAGE_URL) reload();
    } catch {
      try {
        await setPathModePref(prev);
        await proxyFrameRef.current?.setPathMode(prev);
      } catch {
        /* the status line / next navigation will surface the failure */
      }
      setPathModeState(prev);
      setTransportMsg(tr("⚠️ 経路の切り替えに失敗したため、元の経路に戻しました。"));
    } finally {
      setSwitchingPath(false);
    }
  };

  /**
   * Sync tab state from the host's navigation reports. The proxied
   * page lives on the proxy origin, so the shell can no longer read
   * its location directly — the host watches it there (load events,
   * a location poll for SPA pushState, popstate/hashchange) and
   * reports every settled URL here. This is how link clicks,
   * redirects and in-page history navigations become visible to the
   * address bar, the tab title and the back/forward buttons.
   *
   * nav.commanded: the load was commanded by us — a differing URL is
   *   a redirect target and replaces the current history entry.
   * otherwise: in-page navigation — append a new history entry
   *   (truncating the forward stack), like a real browser.
   */
  const lastNavTrackRef = useRef<{ url: string; at: number }>({ url: "", at: 0 });
  const handleHostNav = useCallback((nav: ProxyNav) => {
    const real = nav.realUrl;
    if (!real) return;
    // Persistent frame: while the active tab is on the start page (or a
    // gated URL with no frame target), the frame may still show the
    // previous tab's page hidden — its nav reports belong to no visible
    // tab and must not land in this tab's history.
    if (!frameHasTargetRef.current) return;
    // Restricted site route reached by an in-page navigation:
    // the page has already loaded inside the host, so reset the
    // host to unload it at once, refuse the history entry, and
    // put the block screen up instead.
    if (rxSiteGate(real) && !isRxNow()) {
      setRxBlockedUrl(real);
      proxyFrameRef.current?.resetHost();
      return;
    }
    // External-site browsing allowance reached by an in-page
    // navigation / redirect: unload the frame and show the gate card.
    if (!allowBrowse(real)) {
      proxyFrameRef.current?.resetHost();
      return;
    }
    const title = nav.title;
    const tabId = activeTabIdRef.current;
    // Activity analytics: a new page loaded in the frame (link click,
    // redirect, address bar). Hostname only; repeated same-URL events
    // inside 4 s are collapsed here (the tracker also throttles hosts).
    {
      const nowNav = Date.now();
      const last = lastNavTrackRef.current;
      if (real !== last.url || nowNav - last.at > 4000) {
        lastNavTrackRef.current = { url: real, at: nowNav };
        trackUrlOpen(real);
      }
    }
    setTabs((ts) =>
      ts.map((t) => {
        if (t.id !== tabId) return t;
        let next = t;
        if (title && title !== t.title) next = { ...next, title };
        if (real === t.history[t.index]) {
          // Same URL — only the address bar text may need healing (e.g.
          // after a reload), and only when the user isn't typing in it.
          if (!inputFocusedRef.current && next.input !== real && real !== START_PAGE_URL) {
            next = { ...next, input: real };
          }
          return next;
        }
        if (nav.commanded) {
          const history = [...t.history];
          history[t.index] = real;
          next = { ...next, history };
        } else {
          const pushed = pushHistoryEntry(t.history, t.index, real);
          next = { ...next, history: pushed.history, index: pushed.index };
        }
        if (!inputFocusedRef.current) next = { ...next, input: real };
        return next;
      }),
    );
  }, [allowBrowse]);

  /**
   * Split-pane counterpart of handleHostNav. handleHostNav is bound
   * to the ACTIVE tab (activeTabIdRef), so the split pane gets its
   * own handler that applies the same history rules to the split
   * tab only: a commanded load replaces the current entry, an
   * in-page navigation pushes a new one, and rx-gated URLs are
   * never recorded (the pane has no block screen of its own).
   */
  const handleSplitNav = useCallback(
    (nav: ProxyNav) => {
      const real = nav.realUrl;
      if (!real) return;
      if (rxSiteGate(real) != null && !isRxNow()) return;
      if (!allowBrowse(real)) return;
      const targetId = splitTabId;
      if (targetId == null) return;
      const title = nav.title;
      setTabs((ts) =>
        ts.map((t) => {
          if (t.id !== targetId) return t;
          let next = t;
          if (title && title !== t.title) next = { ...next, title };
          if (real === t.history[t.index]) {
            if (next.input !== real && real !== START_PAGE_URL) {
              next = { ...next, input: real };
            }
            return next;
          }
          if (nav.commanded) {
            const history = [...t.history];
            history[t.index] = real;
            next = { ...next, history };
          } else {
            const pushed = pushHistoryEntry(t.history, t.index, real);
            next = { ...next, history: pushed.history, index: pushed.index };
          }
          next = { ...next, input: real };
          return next;
        }),
      );
    },
    [splitTabId, allowBrowse],
  );

  /**
   * Watchdog recovery for a load stuck in "loading" for over 45 s. A
   * page that already shows real content is usable — leave it alone and
   * let the banner offer a manual reload. An EMPTY stuck page runs the
   * same heal → engine-fallback sequence as the UV error page.
   * Returns true when a recovery action was taken (the reload it
   * triggers resets the watchdog clock via the reloadKey effect).
   */
  const handleLoadStuck = useCallback((): boolean => {
    const tabId = activeTabIdRef.current;
    const tab = tabsRef.current.find((t) => t.id === tabId);
    const url = tab?.history[tab.index];
    if (!url || !/^https?:\/\//.test(url)) return false;
    // Content evidence comes from the host's latest probe (the shell
    // cannot read the cross-origin document anymore).
    const probe = lastProbeRef.current;
    const textLen = probe?.textLen ?? 0;
    const title = probe?.title ?? "";
    if (textLen > 50 || title) return false;
    return advanceRecovery(tabId, url);
  }, [advanceRecovery]);
  stuckRecoveryRef.current = handleLoadStuck;

  /**
   * A navigation settled with real content rendered. When this
   * navigation went through recovery, or the host's remembered engine
   * disagrees with the engine that just demonstrably rendered the
   * page, update the per-domain memory to the applied engine and
   * clear the navigation's recovery state. (Was computed from the
   * iframe document; the host's probe supplies the same evidence.)
   */
  const noteNavSuccess = useCallback((real: string, title: string, textLen: number) => {
    const host = hostOf(real);
    if (!host) return;
    if (!title && textLen === 0) return; // nothing rendered — not a success signal
    const tabId = activeTabIdRef.current;
    const tab = tabsRef.current.find((t) => t.id === tabId);
    const navUrl = tab?.history[tab.index];
    const key = navUrl ? `${tabId}|${navUrl}` : null;
    const rec = key ? navRecoveryRef.current.get(key) : undefined;
    const remembered = getRememberedEngine(host);
    if (rec || (remembered && remembered !== transportRef.current)) {
      rememberEngineForHost(host, transportRef.current);
    }
    if (rec && key) {
      navRecoveryRef.current.delete(key);
      setTransportMsg("");
    }
  }, []);

  /**
   * Error-page evaluation on host probes. UV error detection used to
   * run on the iframe load event plus a 20 s rescan (once the
   * recovery sequence was exhausted no further load events arrived —
   * the "there are no bare clients" dead end). The host probes the
   * page continuously, so evaluation is probe-driven, paced by
   * navigation epoch (a fresh document = a fresh chance to advance
   * the sequence) with a 15 s re-check so the heal step's 60 s
   * re-arm still lets a stuck tab retry on its own; while the
   * sequence is exhausted the transportStuck banner offers a manual
   * reconnect (and, on a second attempt, a full Web OS reload).
   */
  const evaluateErrorProbe = useCallback(
    (probe: ProxyProbe) => {
      if (!probe.isUvError) {
        setTransportStuck(false);
        forceReconnectAttemptsRef.current = 0;
        return;
      }
      const now = Date.now();
      const last = lastErrorEvalRef.current;
      if (probe.navEpoch === last.epoch && now - last.at < 15000) return;
      lastErrorEvalRef.current = { epoch: probe.navEpoch, at: now };
      const tabId = activeTabIdRef.current;
      const tab = tabsRef.current.find((t) => t.id === tabId);
      const url = tab?.history[tab.index];
      if (!url || !/^https?:\/\//.test(url)) return;
      setTransportStuck(!advanceRecovery(tabId, url, probe.portDeath));
    },
    [advanceRecovery],
  );

  /**
   * Bot-wall evaluation on host probes (lib/botWall): a search
   * engine's bot check is not an error the recovery sequence can
   * heal, so it gets its own plain-language banner instead. Runs on
   * every probe — the wall can also arrive as an in-page redirect
   * after a normal-looking navigation.
   */
  const evaluateBotWallProbe = useCallback((probe: ProxyProbe) => {
    const kind = detectBotWall(probe);
    if (!kind) {
      setBotWall(null);
      const d = botWallDismissedRef.current;
      if (d && d.epoch !== probe.navEpoch) botWallDismissedRef.current = null;
      return;
    }
    const d = botWallDismissedRef.current;
    if (d && d.epoch === probe.navEpoch && d.kind === kind) return;
    setBotWall(kind);
  }, []);

  /** Host probe fan-out: stash for the watchdogs, error evaluation,
   *  and the success bookkeeping. */
  const handleHostProbe = useCallback(
    (probe: ProxyProbe) => {
      // Same persistent-frame guard as handleHostNav: probes from the
      // hidden previous page must not drive the start-page tab's state.
      if (!frameHasTargetRef.current) {
        lastProbeRef.current = null;
        setPageLoading(false);
        return;
      }
      lastProbeRef.current = probe;
      setPageLoading(probe.readyState === "loading");
      evaluateErrorProbe(probe);
      evaluateBotWallProbe(probe);
      const tabId = activeTabIdRef.current;
      const tab = tabsRef.current.find((t) => t.id === tabId);
      const navUrl = tab?.history[tab.index];
      if (navUrl && /^https?:\/\//.test(navUrl) && !probe.isUvError) {
        noteNavSuccess(navUrl, probe.title, probe.textLen);
      }
    },
    [evaluateErrorProbe, evaluateBotWallProbe, noteNavSuccess],
  );

  /**
   * Split-pane counterpart of evaluateErrorProbe (2.17): a UV error
   * in the split pane runs the same recovery sequence, keyed to the
   * split tab. advanceRecovery's heal step refreshes the main
   * frame's transport and bumps the target tab's reloadKey — for
   * the split tab that remounts the split frame onto a fresh host,
   * which is the retry the pane needs. Exhaustion surfaces the
   * pane's manual reload banner instead of the main banner.
   */
  const handleSplitProbe = useCallback(
    (probe: ProxyProbe) => {
      if (!probe.isUvError) {
        setSplitStuck(false);
        return;
      }
      const now = Date.now();
      const last = lastSplitErrorEvalRef.current;
      if (probe.navEpoch === last.epoch && now - last.at < 15000) return;
      lastSplitErrorEvalRef.current = { epoch: probe.navEpoch, at: now };
      const targetId = splitTabId;
      if (targetId == null) return;
      const tab = tabsRef.current.find((t) => t.id === targetId);
      const url = tab?.history[tab.index];
      if (!url || !/^https?:\/\//.test(url)) return;
      setSplitStuck(!advanceRecovery(targetId, url, probe.portDeath));
    },
    [splitTabId, advanceRecovery],
  );

  /** Manual reload from the split pane's stuck banner: clears the
   *  tab's recovery record so the sequence can run again, then
   *  remounts the split frame. */
  const retrySplitPane = useCallback(() => {
    const targetId = splitTabId;
    if (targetId == null) return;
    const tab = tabsRef.current.find((t) => t.id === targetId);
    const url = tab?.history[tab.index];
    if (url) navRecoveryRef.current.delete(`${targetId}|${url}`);
    lastSplitErrorEvalRef.current = { epoch: -1, at: 0 };
    setSplitStuck(false);
    updateTab(targetId, (t) => ({ ...t, reloadKey: t.reloadKey + 1 }));
  }, [splitTabId, updateTab]);

  /** Dismiss the bot-wall banner for the current document only. */
  const dismissBotWall = useCallback(() => {
    if (botWall) {
      botWallDismissedRef.current = {
        epoch: lastProbeRef.current?.navEpoch ?? -1,
        kind: botWall,
      };
    }
    setBotWall(null);
  }, [botWall]);

  /** Reopen the walled search in another engine, same query. */
  const openSearchInEngine = useCallback(
    (engineId: SearchEngineId) => {
      if (!botWall) return;
      const q = extractSearchQuery(currentUrl, botWall);
      const eng = SEARCH_ENGINES.find((e) => e.id === engineId);
      if (!eng || !q) return;
      setBotWall(null);
      navigate(eng.buildUrl(q));
    },
    [botWall, currentUrl, navigate],
  );

  /** Manual reconnect from the transport-stuck banner. */
  const forceReconnect = useCallback(() => {
    forceReconnectAttemptsRef.current += 1;
    if (forceReconnectAttemptsRef.current >= 2) {
      // A tab-level heal already failed once: reload the whole OS and
      // drop the SW registration, so the mux worker, the SW port
      // supply and the transport are all rebuilt from scratch.
      resetServiceWorkerAndReload(() => proxyFrameRef.current?.resetHost());
      return;
    }
    const tabId = activeTabIdRef.current;
    const tab = tabsRef.current.find((t) => t.id === tabId);
    const url = tab?.history[tab.index];
    if (url) navRecoveryRef.current.delete(`${tabId}|${url}`);
    setTransportMsg(tr("transport を再接続しています…"));
    const heal = proxyFrameRef.current
      ? proxyFrameRef.current.refreshTransport()
      : refreshTransport();
    void heal
      .then(() => {
        expectingRef.current.add(tabId);
        reloadTab(tabId);
      })
      .catch(() => {
        setTransportMsg(tr("再接続できませんでした。もう一度押すと Web OS を再読み込みします。"));
      });
  }, [reloadTab]);

  // Loading watchdog: a new commanded load starts the clock; the poll
  // below flags the tab as stuck when its document is still "loading"
  // after 45 s (a stalled proxied request can otherwise sit on a white
  // page forever with no feedback at all). Before flagging, the stuck
  // handler gets a chance to heal / fall back to the other engine.
  const activeSrcUrl = activeTab?.srcUrl;
  const activeReloadKey = activeTab?.reloadKey;

  // Restricted site route as a tab's standing URL (e.g. a gated
  // homepage the first tab was created with): the frame is never
  // handed the URL (see initialUrl below) and the block screen
  // goes up once the entitlement check has settled.
  useEffect(() => {
    if (!rxReady || rxPro) return;
    if (activeSrcUrl && rxSiteGate(activeSrcUrl)) setRxBlockedUrl(activeSrcUrl);
  }, [rxReady, rxPro, activeSrcUrl]);

  // The block lifts the moment the entitlement arrives (the
  // unlock panel on the block screen can grant it in place):
  // proceed to the refused URL instead of leaving the screen up.
  useEffect(() => {
    if (rxPro && rxBlockedUrl) {
      const url = rxBlockedUrl;
      setRxBlockedUrl(null);
      setRxPanelOpen(false);
      navigate(url);
    }
  }, [rxPro, rxBlockedUrl, navigate]);

  // External-site browsing pass: a restored / standing tab URL over the
  // free allowance puts the inline gate card up once the pass state is
  // known (the frame is not handed the URL — see initialUrl below).
  useEffect(() => {
    if (browsePass.active) return;
    if (
      activeSrcUrl &&
      activeSrcUrl !== START_PAGE_URL &&
      wouldBlockBrowse(activeSrcUrl, browsePass.state)
    ) {
      setBrowseBlockedUrl(activeSrcUrl);
    }
  }, [activeSrcUrl, browsePass.active, browsePass.state]);

  // The moment the browsing pass becomes active (the ad-gate redirect
  // can land in another tab), lift the card and proceed to the URL.
  useEffect(() => {
    if (browsePass.active && browseBlockedUrl) {
      const url = browseBlockedUrl;
      setBrowseBlockedUrl(null);
      navigate(url);
    }
  }, [browsePass.active, browseBlockedUrl, navigate]);

  const dismissBrowseGate = () => {
    setBrowseBlockedUrl(null);
    // If the tab's standing URL itself is the gated one (restored
    // session), return to the start page; otherwise reload the page
    // the frame had before the refused navigation.
    if (activeTab && wouldBlockBrowse(activeTab.srcUrl, browsePass.state)) {
      goHome();
    } else {
      reload();
    }
  };
  useEffect(() => {
    loadSinceRef.current = Date.now();
    setLoadStuck(false);
    // A fresh navigation starts loading immediately; the host's
    // probes correct this within one probe interval.
    setPageLoading(!!activeSrcUrl && activeSrcUrl !== START_PAGE_URL);
    // A wall verdict belongs to the previous tab/document; the new
    // page's probes re-raise it within one probe interval if the new
    // page is walled too.
    setBotWall(null);
  }, [activeTabId, activeSrcUrl, activeReloadKey]);
  useEffect(() => {
    if (proxyState !== "ready") return;
    const timer = setInterval(() => {
      // The document's readyState comes from the host's probes now.
      const readyState = lastProbeRef.current?.readyState ?? null;
      if (readyState === "complete" || readyState === "interactive") {
        setLoadStuck(false);
        loadSinceRef.current = Date.now();
      } else if (readyState === "loading" && Date.now() - loadSinceRef.current > 45000) {
        if (!stuckRecoveryRef.current()) setLoadStuck(true);
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [proxyState]);

  /** Give up on a stuck load: return the active tab to the start page. */
  const stopLoading = useCallback(() => {
    setLoadStuck(false);
    loadSinceRef.current = Date.now();
    expectingRef.current.add(activeTabIdRef.current);
    updateTab(activeTabIdRef.current, (t) => {
      const pushed = pushHistoryEntry(t.history, t.index, START_PAGE_URL);
      return {
        ...t,
        history: pushed.history,
        index: pushed.index,
        input: "",
        title: "",
        srcUrl: START_PAGE_URL,
      };
    });
  }, [updateTab]);

  /**
   * Download a file through the proxy: fetch it as a Blob via the Bare-Mux
   * transport (fallback: service worker), then save it into the shared
   * folder picked in the File Manager (IndexedDB-persisted directory
   * handle, written via the File System Access API). When no folder is
   * configured or permission can't be obtained, fall back to a normal
   * <a download> save and say so in the panel/history.
   */
  const startDownload = useCallback(async (raw: string, cookie?: string) => {
    let target = raw.trim();
    if (!target) return;
    // dl-fix1: a pasted / copied proxied (/service/…) URL used to hang
    // the fetch forever. Decode it back to the real URL at the door,
    // or fail immediately with an explanation.
    try {
      target = resolveDownloadTarget(target);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setDlOpen(true);
      setDlStatus({ kind: "error", message });
      setDlHistory((h) => [
        {
          id: ++dlCounter.current,
          filename: target.split("/").pop() || target,
          size: 0,
          time: new Date().toLocaleTimeString(),
          url: target,
          dest: "",
          status: "error" as const,
          error: message,
        },
        ...h,
      ]);
      return;
    }
    if (!/^https?:\/\//i.test(target)) target = `https://${target}`;
    setDlOpen(true);
    setDlStatus({ kind: "working", url: target, loaded: 0, total: null });
    const dlId = ++dlCounter.current;
    setActiveDownloads((list) => [
      ...list,
      { id: dlId, label: target, loaded: 0, total: null },
    ]);
    // Secure the save-folder permission while this click's transient
    // activation lasts — the fetch below can take minutes, and by save
    // time the gesture would be gone (see prepareDownloadDirPermission).
    await prepareDownloadDirPermission();
    try {
      // dl-stream1: stream into the save folder when configured (no
      // size limit); requestPermission=true because a click's user
      // gesture lets a "prompt" permission be granted in place.
      const outcome = await saveProxiedDownload(target, {
        requestPermission: true,
        // dl-cookie1: cookies forwarded by the proxy host for
        // click-hook downloads (cookie-gated files).
        cookie,
        onProgress: (loaded, total) => {
          setDlStatus({ kind: "working", url: target, loaded, total });
          setActiveDownloads((list) =>
            list.map((d) => (d.id === dlId ? { ...d, loaded, total } : d)),
          );
        },
      });
      const dest = destLabel(outcome);
      setActiveDownloads((list) => list.filter((d) => d.id !== dlId));
      setDlStatus({ kind: "done", filename: outcome.filename, size: outcome.size, dest });
      setDlHistory((h) => [
        {
          id: ++dlCounter.current,
          filename: outcome.filename,
          size: outcome.size,
          time: new Date().toLocaleTimeString(),
          url: outcome.finalUrl,
          dest,
          status: "done" as const,
        },
        ...h,
      ]);
      void refreshDlDir();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setActiveDownloads((list) => list.filter((d) => d.id !== dlId));
      setDlStatus({ kind: "error", message });
      setDlHistory((h) => [
        {
          id: ++dlCounter.current,
          filename: target.split("/").pop() || target,
          size: 0,
          time: new Date().toLocaleTimeString(),
          url: target,
          dest: "",
          status: "error" as const,
          error: message,
        },
        ...h,
      ]);
    }
  }, [refreshDlDir]);

  /**
   * blob: download bridge (dl-fix1). A blob: URL only resolves inside
   * the realm that created it — the proxied page's realm — so the
   * host fetches it there and posts the Blob itself here; the normal
   * save pipeline (shared folder + VFS mirror) runs from this
   * document. Previously blob: links were passed through untouched
   * and landed as plain Chrome downloads (or nowhere).
   */
  const startBlobDownload = useCallback(
    async (name: string, blob: Blob) => {
      const filename = name || "download";
      setDlOpen(true);
      setDlStatus({ kind: "working", url: filename, loaded: 0, total: null });
      // Blob saves have no byte-progress callback (the bytes already
      // exist; only the save runs) — loaded stays null so the panel
      // shows an honest indeterminate state, never a fake %.
      const dlId = ++dlCounter.current;
      setActiveDownloads((list) => [
        ...list,
        { id: dlId, label: filename, loaded: null, total: blob.size },
      ]);
      await prepareDownloadDirPermission();
      try {
        const outcome = await saveDownloadedBlob(blob, filename, {
          requestPermission: true,
        });
        const dest = destLabel(outcome);
        setActiveDownloads((list) => list.filter((d) => d.id !== dlId));
        setDlStatus({ kind: "done", filename, size: blob.size, dest });
        setDlHistory((h) => [
          {
            id: ++dlCounter.current,
            filename,
            size: blob.size,
            time: new Date().toLocaleTimeString(),
            url: filename,
            dest,
            status: "done" as const,
          },
          ...h,
        ]);
        void refreshDlDir();
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setActiveDownloads((list) => list.filter((d) => d.id !== dlId));
        setDlStatus({ kind: "error", message });
        setDlHistory((h) => [
          {
            id: ++dlCounter.current,
            filename,
            size: 0,
            time: new Date().toLocaleTimeString(),
            url: filename,
            dest: "",
            status: "error" as const,
            error: message,
          },
          ...h,
        ]);
      }
    },
    [refreshDlDir],
  );

  const toggleDownloadPanel = () => {
    setDlOpen((open) => {
      if (!open) {
        if (currentUrl && currentUrl !== START_PAGE_URL) setDlUrl(currentUrl);
        void refreshDlDir();
      }
      return !open;
    });
  };

  /**
   * Host phase → the proxyState the whole UI keys off (was the
   * shell's own initProxy before the origin isolation). One
   * automatic host retry on init failure happens inside ProxyFrame
   * (shared by every proxied app), mirroring the resilience the
   * pre-isolation starting watchdog provided.
   */
  const handleHostState = useCallback(
    (phase: "starting" | "ready" | "error", error?: string) => {
      setProxyState(phase);
      if (error) setProxyError(error);
      if (phase === "ready") setProxyError("");
    },
    [],
  );

  /**
   * Host engine reports: the browsing transport's applied engine and
   * the Wisp endpoint it selected. The status bubble and the engine
   * select reflect the host's truth from here.
   */
  const handleHostEngine = useCallback(
    (engine: TransportEngine, endpoint: ProxyEndpointInfo) => {
      setTransportState(engine);
      if (endpoint && endpoint.url) setEndpointInfo(endpoint);
    },
    [],
  );

  const switchTab = (id: number) => {
    // Persistent frame (perf-client1, 2026-12-30): a tab switch navigates
    // the single host frame via the initialUrl prop change instead of
    // remounting it — align the applied engine with that tab's host
    // memory first.
    const tab = tabsRef.current.find((t) => t.id === id);
    const url = tab?.history[tab.index];
    const act = () => {
      expectingRef.current.add(id);
      setActiveTabId(id);
    };
    if (url) alignEngineThen(url, act);
    else act();
  };
  const addTab = () => {
    const t = newTab(homepage || START_PAGE_URL);
    setTabs((ts) => [...ts, t]);
    switchTab(t.id);
  };
  const addPrivateTab = () => {
    const t = { ...newTab(START_PAGE_URL), private: true };
    setTabs((ts) => [...ts, t]);
    switchTab(t.id);
    setMenuOpen(false);
  };
  /** Duplicate: same history stack and position, inserted right after the source tab. */
  const duplicateTab = (id: number) => {
    const src = tabs.find((t) => t.id === id);
    if (!src) return;
    const copy: Tab = {
      ...src,
      id: ++tabCounter,
      history: [...src.history],
      reloadKey: src.reloadKey + 1,
    };
    setTabs((ts) => {
      const at = ts.findIndex((t) => t.id === id);
      return [...ts.slice(0, at + 1), copy, ...ts.slice(at + 1)];
    });
    switchTab(copy.id);
    setTabMenuId(null);
  };
  const togglePinTab = (id: number) => {
    updateTab(id, (t) => ({ ...t, pinned: !t.pinned }));
    setTabMenuId(null);
  };
  const closeTab = (id: number) => {
    const target = tabs.find((t) => t.id === id);
    if (target?.pinned) return; // pinned tabs must be unpinned first
    // Wave 3: remember the closed tab (full history stack) so it can
    // be reopened with Ctrl+Shift+T / the ⋮ menu. Private tabs are
    // excluded — nothing about them is ever recorded.
    if (target && !target.private) {
      const record: ClosedTabRecord = {
        history: [...target.history],
        index: target.index,
        title: target.title,
        ...(target.pinned ? { pinned: true } : {}),
        closedAt: Date.now(),
      };
      setClosedTabs((list) => {
        const next = [record, ...list].slice(0, CLOSED_TABS_LIMIT);
        saveClosedTabs(next);
        return next;
      });
    }
    setTabs((ts) => {
      const next = ts.filter((t) => t.id !== id);
      if (next.length === 0) {
        const t = newTab(homepage || START_PAGE_URL);
        switchTab(t.id);
        return [t];
      }
      if (id === activeTabId) switchTab(next[next.length - 1].id);
      return next;
    });
  };

  /**
   * Reopen a closed tab (Wave 3): with no argument, the most
   * recently closed one; the ⋮ menu passes a specific record. The
   * tab comes back with its full history stack and position, right
   * after the active tab, and becomes active.
   */
  const reopenClosedTab = useCallback(
    (record?: ClosedTabRecord) => {
      const target = record ?? closedTabs[0];
      if (!target) return;
      setClosedTabs((list) => {
        const next = list.filter((r) => r !== target);
        saveClosedTabs(next);
        return next;
      });
      const t = tabFromPersisted(target);
      setTabs((ts) => {
        const at = ts.findIndex((x) => x.id === activeTabIdRef.current);
        return at >= 0
          ? [...ts.slice(0, at + 1), t, ...ts.slice(at + 1)]
          : [...ts, t];
      });
      switchTab(t.id);
    },
    // switchTab is re-created per render but only reads refs/state
    // setters; closedTabs is the real dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [closedTabs],
  );
  const reopenClosedTabRef = useRef(reopenClosedTab);
  reopenClosedTabRef.current = reopenClosedTab;
  // Refs for the keyboard-shortcut handler below (same pattern as
  // reopenClosedTabRef: the handler is registered once and always
  // calls the latest render's functions).
  const addTabRef = useRef(addTab);
  addTabRef.current = addTab;
  const closeTabRef = useRef(closeTab);
  closeTabRef.current = closeTab;

  /**
   * Open a URL in a NEW tab (browser intent, Wave 3): the URL goes
   * through the same normalisation as address-bar input (bare words
   * become searches) and the same rx site gate as navigate().
   */
  const openInNewTab = useCallback(
    (raw: string) => {
      const url = normalizeInput(raw, engine);
      if (!url || url === START_PAGE_URL) return;
      if (rxSiteGate(url) && !isRxNow()) {
        setRxBlockedUrl(url);
        return;
      }
      if (!allowBrowse(url)) return;
      const searchEng = searchEngineIdOfUrl(url);
      if (searchEng) trackWebSearch(searchEng);
      const t = newTab(url);
      setTabs((ts) => [...ts, t]);
      switchTab(t.id);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [engine],
  );

  // Browser intent consumption (lib/browserIntent): a URL handed in
  // before this window mounted is taken once here; while mounted,
  // the event opens each new request immediately (and clears the
  // pending slot so a later remount does not reopen it).
  useEffect(() => {
    const pending = takePendingBrowserUrl();
    if (pending) openInNewTab(pending);
    const onEvent = (e: Event) => {
      const url = (e as CustomEvent<string>).detail;
      takePendingBrowserUrl();
      if (typeof url === "string" && url) openInNewTab(url);
    };
    window.addEventListener(BROWSER_OPEN_URL_EVENT, onEvent);
    return () => window.removeEventListener(BROWSER_OPEN_URL_EVENT, onEvent);
  }, [openInNewTab]);

  // Keyboard shortcuts, scoped like Breakout's keys: the handler
  // only acts while this window is the engaged one (pointer/focus
  // inside it — see the root div's handlers), so it never steals
  // shortcuts from another app.
  //   Ctrl/Cmd+Shift+T — reopen the most recently closed tab
  //   Ctrl/Cmd+L       — focus the address bar (text selected)
  //   Ctrl/Cmd+T       — new tab
  //   Ctrl/Cmd+W       — close the active tab (pinned tabs are
  //                      spared by closeTab, as with the ✕ button;
  //                      note some hosts reserve Ctrl+W themselves
  //                      and never deliver it to the page)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!engagedRef.current) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (typeof e.key !== "string") return;
      const key = e.key.toLowerCase();
      if (e.shiftKey) {
        if (key !== "t") return;
        e.preventDefault();
        reopenClosedTabRef.current();
        return;
      }
      if (key === "l") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      } else if (key === "t") {
        e.preventDefault();
        addTabRef.current();
      } else if (key === "w") {
        e.preventDefault();
        closeTabRef.current(activeTabIdRef.current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /** ⋮ menu: pin/unpin the current page as a desktop site (Wave 3). */
  const currentSitePinned =
    !!currentUrl &&
    currentUrl !== START_PAGE_URL &&
    pinnedSites.some((s) => s.url === currentUrl);
  const togglePinCurrentSite = () => {
    if (!currentUrl || currentUrl === START_PAGE_URL) return;
    if (isPinnedSite(currentUrl)) {
      unpinSite(currentUrl);
    } else {
      pinSite({
        title: activeTab?.title || currentUrl.replace(/^https?:\/\//, ""),
        url: currentUrl,
        favicon: faviconUrlFor(currentUrl),
      });
    }
    setMenuOpen(false);
  };

  /* -------- tab drag reorder (pointer based, Wave 3) -------- */

  const onTabPointerDown = (e: React.PointerEvent, id: number) => {
    if (e.button !== 0) return;
    // The ▾ menu and ✕ close spans handle their own clicks.
    if ((e.target as HTMLElement).closest("[data-tab-nodrag]")) return;
    dragTabRef.current = { id, startX: e.clientX, moved: false };
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragTabRef.current;
      if (!drag) return;
      if (e.buttons === 0) {
        // Pointer was released outside the window (no pointerup
        // reached us) — end the drag instead of reordering on hover.
        dragTabRef.current = null;
        setDraggingTabId(null);
        return;
      }
      if (!drag.moved && Math.abs(e.clientX - drag.startX) < 6) return;
      if (!drag.moved) {
        drag.moved = true;
        suppressTabClickRef.current = true;
        setDraggingTabId(drag.id);
      }
      // Live reorder: find the tab whose midpoint the pointer has
      // crossed and move the dragged tab there (Chrome-style).
      const strip = stripRef.current;
      if (!strip) return;
      const els = Array.from(strip.querySelectorAll<HTMLElement>("[data-tab-id]"));
      let targetIndex = -1;
      for (let i = 0; i < els.length; i++) {
        const r = els[i].getBoundingClientRect();
        if (e.clientX >= r.left && e.clientX <= r.right) {
          targetIndex = e.clientX < r.left + r.width / 2 ? i : i + 1;
          break;
        }
      }
      if (targetIndex < 0) return;
      setTabs((ts) => {
        const from = ts.findIndex((t) => t.id === drag.id);
        if (from < 0) return ts;
        let to = targetIndex;
        if (to > from) to -= 1;
        if (to === from || to < 0 || to >= ts.length) return ts;
        const next = [...ts];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        return next;
      });
    };
    const onUp = () => {
      if (dragTabRef.current?.moved) {
        // The click that follows pointerup consumes the suppress
        // flag itself; this is only a stale-flag fallback.
        window.setTimeout(() => {
          suppressTabClickRef.current = false;
        }, 350);
      }
      dragTabRef.current = null;
      setDraggingTabId(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);

  /** Toggle the split view. Starting it picks the tab after the
   *  active one (or the first other tab); with no other tab it
   *  creates one without switching the active tab away. */
  const toggleSplit = () => {
    if (viewMode === "mobile") return;
    if (splitTabId != null) {
      setSplitTabId(null);
      return;
    }
    const others = tabs.filter((t) => t.id !== activeTabId);
    if (others.length > 0) {
      const idx = tabs.findIndex((t) => t.id === activeTabId);
      const next = idx >= 0 ? tabs[idx + 1] : undefined;
      setSplitTabId(next && next.id !== activeTabId ? next.id : others[0].id);
    } else {
      const t = newTab(homepage || START_PAGE_URL);
      setTabs((ts) => [...ts, t]);
      setSplitTabId(t.id);
    }
  };

  // Split integrity: if the split tab was closed (closeTab does not
  // know about the split) or became the active tab (e.g. via the
  // pane's "activate" button, which just calls switchTab), swap in
  // the first other tab — for the activate case that is the tab
  // that was active before, so the two panes swap sides — or end
  // the split when no other tab exists. Mobile view ends it too.
  useEffect(() => {
    if (splitTabId == null) return;
    if (viewMode === "mobile") {
      setSplitTabId(null);
      return;
    }
    const exists = tabs.some((t) => t.id === splitTabId);
    if (exists && splitTabId !== activeTabId) return;
    const others = tabs.filter((t) => t.id !== activeTabId);
    if (others.length > 0) setSplitTabId(others[0].id);
    else setSplitTabId(null);
  }, [splitTabId, activeTabId, tabs, viewMode]);

  // A different split tab (or split off) starts with a clean
  // error-recovery slate.
  useEffect(() => {
    setSplitStuck(false);
    lastSplitErrorEvalRef.current = { epoch: -1, at: 0 };
  }, [splitTabId]);

  const historyQueryNorm = historyQuery.trim().toLowerCase();
  const filteredHistory = historyQueryNorm
    ? historyEntries.filter((e) => `${e.title} ${e.url}`.toLowerCase().includes(historyQueryNorm))
    : historyEntries;

  const navBtn = cb
    ? "shrink-0 rounded-full p-2 text-[#5f6368] transition hover:bg-[#f0f4f9] active:bg-[#e8eaed] disabled:opacity-30"
    : "shrink-0 rounded-full p-2 text-slate-600 transition hover:bg-black/[0.06] disabled:opacity-30 dark:text-slate-300 dark:hover:bg-white/10";
  const menuItem = cb
    ? "flex w-full items-center gap-3 px-4 py-2 text-left text-[13px] text-[#202124] hover:bg-[#f0f4f9] disabled:opacity-40"
    : "flex w-full items-center gap-3 px-4 py-2 text-left text-[13px] text-slate-700 hover:bg-black/5 disabled:opacity-40 dark:text-slate-200 dark:hover:bg-white/10";
  const menuIcon = cb ? "shrink-0 text-[#5f6368]" : "shrink-0 text-slate-500 dark:text-slate-400";
  const menuDivider = cb ? "my-1.5 border-t border-[#e8eaed]" : "my-1.5 border-t border-black/[0.07] dark:border-white/10";
  const menuSelect = cb
    ? "min-w-0 flex-1 rounded-lg bg-[#f0f4f9] px-2 py-1.5 text-xs text-[#202124] outline-none ring-[#0b57d0] focus:ring-2"
    : "min-w-0 flex-1 rounded-lg bg-slate-100 px-2 py-1.5 text-xs text-slate-800 outline-none ring-sky-500 focus:ring-2 dark:bg-white/10 dark:text-slate-100";
  // Wave 6: the tab strip wears the same skin as the toolbar.
  // Safari — strip and toolbar share one flat surface (same bg, no
  // raised tab cards; the active tab is just a light-grey pill and
  // the omnibox above is centred — see omniboxCls).
  // Edge — modest top corners, the active tab carries a thin
  // #0078d4 top line over a pale highlight.
  // Firefox — Proton-style cards floated off the strip background
  // (fully rounded, soft shadow/ring, strip keeps bottom padding so
  // the cards never touch the toolbar).
  // Chrome — the pre-Wave-6 dress, unchanged.
  const stripCls =
    skin === "safari"
      ? "flex items-end gap-1 bg-[#f6f6f6] px-2 pt-1.5 dark:bg-[#2c2c2e]"
      : skin === "edge"
        ? "flex items-end gap-1 bg-[#d9e6f2] px-2 pt-2 dark:bg-[#191919]"
        : skin === "firefox"
          ? "flex items-end gap-1.5 bg-[#dedee3] px-2 pb-1.5 pt-2 dark:bg-[#23222b]"
          : cb
            ? "flex items-end gap-1 bg-[#dee1e6] px-2 pt-2"
            : "flex items-end gap-1 px-2 pt-2";
  const tabCls = (isActive: boolean): string =>
    skin === "safari"
      ? isActive
        ? "z-10 rounded-lg bg-[#e4e4e7] text-slate-800 dark:bg-[#48484a] dark:text-slate-100"
        : "rounded-lg text-slate-600 hover:bg-black/[0.04] dark:text-slate-400 dark:hover:bg-white/10"
      : skin === "edge"
        ? isActive
          ? "z-10 rounded-t-md bg-white text-slate-800 shadow-[inset_0_2px_0_0_#0078d4] dark:bg-[#202020] dark:text-slate-100"
          : "rounded-t-md text-slate-600 hover:bg-[#0078d4]/10 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10"
        : skin === "firefox"
          ? isActive
            ? "z-10 rounded-xl bg-white text-slate-800 shadow-md ring-1 ring-black/5 dark:bg-[#42414d] dark:text-slate-100 dark:ring-white/10"
            : "rounded-xl bg-white/50 text-slate-600 shadow-sm ring-1 ring-black/[0.03] hover:bg-white/80 dark:bg-white/[0.06] dark:text-slate-400 dark:ring-white/[0.06] dark:hover:bg-white/10"
          : cb
            ? isActive
              ? "z-10 rounded-t-[10px] bg-white text-[#202124]"
              : "rounded-t-[10px] text-[#3c4043] hover:bg-white/60"
            : isActive
              ? "z-10 rounded-t-xl bg-white text-slate-800 dark:bg-[#35363a] dark:text-slate-100"
              : "rounded-t-xl text-slate-600 hover:bg-black/[0.06] dark:text-slate-400 dark:hover:bg-white/10";

  return (
    <div
      ref={rootRef}
      className={cb ? "relative flex h-full flex-col bg-[#dee1e6]" : "relative flex h-full flex-col bg-[#dee1e6] dark:bg-[#202124]"}
      onPointerEnter={() => { engagedRef.current = true; }}
      onPointerLeave={() => {
        // Pointer left the window, but keyboard focus may still be
        // in the omnibox — stay engaged while it is.
        if (!rootRef.current?.contains(document.activeElement)) {
          engagedRef.current = false;
        }
      }}
      onFocus={() => { engagedRef.current = true; }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          engagedRef.current = false;
        }
      }}
    >
      {/* ===== tab strip (dress follows the OS's own browser skin) ===== */}
      <div ref={stripRef} className={stripCls}>
        {tabs.map((t) => {
          const isActive = t.id === activeTabId;
          const tabUrl = t.history[t.index];
          return (
            <div
              key={t.id}
              data-tab-id={t.id}
              className={`relative min-w-0 ${t.pinned ? "w-28 flex-none" : "max-w-56 flex-1 basis-40"} ${draggingTabId === t.id ? "opacity-60" : ""}`}
            >
              <button
                onPointerDown={(e) => onTabPointerDown(e, t.id)}
                onClick={() => {
                  if (suppressTabClickRef.current) {
                    suppressTabClickRef.current = false;
                    return;
                  }
                  switchTab(t.id);
                }}
                data-active={isActive ? "true" : undefined}
                onAuxClick={(e) => {
                  // Middle-click closes the tab (Chrome convention).
                  // Pinned tabs are spared, exactly like closeTab's
                  // own guard and the hidden ✕ on pinned tabs.
                  if (e.button === 1 && !t.pinned) {
                    e.preventDefault();
                    closeTab(t.id);
                  }
                }}
                className={`webos-chrome-tab group flex w-full cursor-grab items-center gap-2 py-2 pl-3 pr-1.5 text-xs active:cursor-grabbing ${tabCls(isActive)}`}
                title={t.title ? `${t.title}\n${tabUrl}` : tabUrl}
              >
                {t.private && <span title={tr("プライベートタブ")} className="inline-flex"><LucideGlyph name="sunglasses" size={12} /></span>}
                {t.pinned && <span title={tr("ピン留め中")}><LucideGlyph name="map-pin" size={12} /></span>}
                {!t.private &&
                  !t.pinned &&
                  (hostOf(tabUrl) ? (
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-400/30 text-[9px] font-bold text-slate-600 dark:bg-white/15 dark:text-slate-200">
                      {hostLetter(tabUrl)}
                    </span>
                  ) : (
                    <Icon name="search" size={14} className="shrink-0 text-slate-500 dark:text-slate-400" />
                  ))}
                <span className="min-w-0 flex-1 truncate text-left">
                  {t.title || tabUrl.replace(/^https?:\/\//, "")}
                </span>
                <span
                  data-tab-nodrag=""
                  className="rounded-full px-1 text-slate-500 dark:text-slate-400 opacity-0 hover:bg-black/10 group-hover:opacity-100 dark:hover:bg-white/15"
                  title={tr("タブのメニュー")}
                  onClick={(e) => {
                    e.stopPropagation();
                    setTabMenuId((cur) => (cur === t.id ? null : t.id));
                  }}
                >
                  ▾
                </span>
                {!t.pinned && (
                  <span
                    data-tab-nodrag=""
                    className="rounded-full p-0.5 text-slate-500 dark:text-slate-400 hover:bg-black/10 hover:text-slate-700 dark:hover:bg-white/15 dark:hover:text-slate-100"
                    title={tr("タブを閉じる")}
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(t.id);
                    }}
                  >
                    <Icon name="close" size={12} />
                  </span>
                )}
              </button>
              {tabMenuId === t.id && (
                <div className={cb ? "absolute left-0 top-full z-40 mt-1 w-44 overflow-hidden rounded-xl bg-white py-1.5 shadow-xl ring-1 ring-black/10" : "absolute left-0 top-full z-40 mt-1 w-44 overflow-hidden rounded-xl bg-white py-1.5 shadow-xl ring-1 ring-black/10 dark:bg-[#292a2d] dark:ring-white/10"}>
                  <button
                    className="block w-full px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-black/5 dark:text-slate-200 dark:hover:bg-white/10"
                    onClick={() => duplicateTab(t.id)}
                  >
                    {tr("⧉ タブを複製")}</button>
                  <button
                    className="block w-full px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-black/5 dark:text-slate-200 dark:hover:bg-white/10"
                    onClick={() => togglePinTab(t.id)}
                  >
                    {t.pinned ? <I18nText jp={"ピン留めを解除"} /> : <I18nText jp={"ピン留めする"} />}
                  </button>
                  <button
                    className="block w-full px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-black/5 disabled:opacity-40 dark:text-slate-200 dark:hover:bg-white/10"
                    disabled={!!t.pinned}
                    onClick={() => {
                      setTabMenuId(null);
                      closeTab(t.id);
                    }}
                  >
                    {<I18nText jp={"タブを閉じる"} />}{t.pinned ? tr("（ピン留め中は不可）") : ""}
                  </button>
                </div>
              )}
            </div>
          );
        })}
        <button
          onClick={addTab}
          className={cb ? "mb-0.5 shrink-0 rounded-full p-1.5 text-[#5f6368] hover:bg-black/[0.08]" : "mb-0.5 shrink-0 rounded-full p-1.5 text-slate-500 hover:bg-black/[0.06] dark:text-slate-400 dark:hover:bg-white/10"}
          title={tr("新しいタブ")}
          aria-label={tr("新しいタブ")}
        >
          <Icon name="add" size={17} />
        </button>
        <button
          onClick={addPrivateTab}
          className={cb ? "mb-0.5 shrink-0 rounded-full p-1.5 text-sm leading-none text-[#5f6368] hover:bg-black/[0.08]" : "mb-0.5 shrink-0 rounded-full p-1.5 text-sm leading-none text-slate-500 hover:bg-black/[0.06] dark:text-slate-400 dark:hover:bg-white/10"}
          title={tr("プライベートタブを開く（履歴に残りません）")}
          aria-label={tr("プライベートタブを開く")}
        >
          🕶
        </button>
      </div>

      {/* ===== toolbar (dress follows the OS's own browser) ===== */}
      <div className={toolbarCls}>
        <button
          onClick={goBack}
          disabled={!activeTab || activeTab.index === 0}
          className={navBtn}
          title={tr("戻る")}
          aria-label={tr("戻る")}
        >
          <Icon name="back" />
        </button>
        <button
          onClick={goForward}
          disabled={!activeTab || activeTab.index >= activeTab.history.length - 1}
          className={navBtn}
          title={tr("進む")}
          aria-label={tr("進む")}
        >
          <Icon name="forward" />
        </button>
        <button onClick={reload} className={navBtn} title={tr("再読み込み")} aria-label={tr("再読み込み")}>
          <Icon name="reload" />
        </button>
        {!phone && (
          <button
            onClick={goHome}
            className={navBtn}
            title={homepage ? tr("ホームページ: {homepage}", { "homepage": homepage }) : tr("ホーム（新しいタブ）")}
            aria-label={tr("ホーム")}
          >
            <Icon name="home" />
          </button>
        )}
        {!phone && viewMode !== "mobile" && (
          <button
            type="button"
            onClick={toggleSplit}
            aria-pressed={isSplit}
            className={`shrink-0 rounded-full px-2.5 py-1.5 text-[11px] font-medium transition ${
              isSplit
                ? "bg-sky-600 text-white hover:bg-sky-500"
                : cb
                  ? "text-[#5f6368] hover:bg-[#f0f4f9]"
                  : "text-slate-600 hover:bg-black/[0.06] dark:text-slate-300 dark:hover:bg-white/10"
            }`}
            title={isSplit ? tr("タブ分割を終了") : tr("タブ分割")}
            aria-label={tr("タブ分割")}
          >
            {tr("分割")}
          </button>
        )}
        {/* omnibox */}
        <form
          className={omniboxCls}
          onSubmit={(e) => {
            e.preventDefault();
            const value = inputDraft;
            inputDirtyRef.current = false;
            // One commit per submit (not per keystroke); navigate()
            // then writes the resolved URL into the tab's input.
            updateTab(activeTabId, (t) => (t.input === value ? t : { ...t, input: value }));
            navigate(value);
          }}
        >
          {currentUrl && currentUrl !== START_PAGE_URL ? (
            <Icon name="lock" size={14} className={cb ? "shrink-0 text-[#5f6368]" : "shrink-0 text-slate-500 dark:text-slate-400"} />
          ) : (
            <Icon name="search" size={15} className={cb ? "shrink-0 text-[#5f6368]" : "shrink-0 text-slate-500 dark:text-slate-400"} />
          )}
          <input
            ref={inputRef}
            value={inputDraft}
            onChange={(e) => {
              inputDirtyRef.current = true;
              setInputDraft(e.target.value);
            }}
            onFocus={(e) => {
              inputFocusedRef.current = true;
              inputDirtyRef.current = false;
              e.target.select();
            }}
            onKeyDown={(e) => {
              // Escape abandons the edit and restores the current
              // page's URL (Chrome omnibox behaviour), instead of
              // leaving a half-typed address in the bar.
              if (e.key === "Escape") {
                e.preventDefault();
                const restored = currentUrl === START_PAGE_URL ? "" : currentUrl;
                inputDirtyRef.current = false;
                setInputDraft(restored);
                updateTab(activeTabId, (t) => (t.input === restored ? t : { ...t, input: restored }));
                e.currentTarget.select();
              }
            }}
            onBlur={(e) => {
              inputFocusedRef.current = false;
              // Commit the draft once when focus leaves the omnibox.
              commitInputValue(e.currentTarget.value);
            }}
            placeholder={tr("検索するか、URL を入力してください")}
            className={cb ? "min-w-0 flex-1 bg-transparent py-1 text-sm text-[#202124] outline-none placeholder:text-[#5f6368]" : "min-w-0 flex-1 bg-transparent py-1 text-sm text-slate-900 outline-none placeholder:text-slate-500 dark:text-slate-100 dark:placeholder:text-slate-500"}
          />
          {inputDraft !== "" && (
            <button
              type="button"
              onClick={() => {
                inputDirtyRef.current = false;
                setInputDraft("");
                updateTab(activeTabId, (t) => (t.input === "" ? t : { ...t, input: "" }));
                inputRef.current?.focus();
              }}
              className={cb ? "shrink-0 rounded-full p-1 text-[#5f6368] hover:bg-black/[0.06]" : "shrink-0 rounded-full p-1 text-slate-500 hover:bg-black/[0.06] dark:text-slate-400 dark:hover:bg-white/10"}
              title={tr("入力をクリア")}
              aria-label={tr("入力をクリア")}
            >
              <Icon name="close" size={13} />
            </button>
          )}
          <button
            type="button"
            onClick={toggleBookmark}
            disabled={!currentUrl || currentUrl === START_PAGE_URL}
            className={cb ? "shrink-0 rounded-full p-1.5 hover:bg-black/[0.06] disabled:opacity-30" : "shrink-0 rounded-full p-1.5 hover:bg-black/[0.06] disabled:opacity-30 dark:hover:bg-white/10"}
            title={currentBookmarked ? tr("ブックマークを削除") : tr("このページをブックマーク")}
            aria-label={currentBookmarked ? tr("ブックマークを削除") : tr("このページをブックマーク")}
          >
            <Icon
              name={currentBookmarked ? "star" : "starOutline"}
              size={17}
              className={currentBookmarked ? "text-amber-500" : cb ? "text-[#5f6368]" : "text-slate-500 dark:text-slate-400"}
            />
          </button>
        </form>
        {/* proxy engine: compact pill select (engine-lock1 — manual pick = lock) */}
        {!phone && (
          <select
            value={manualEngine ? transport : "auto"}
            onChange={(e) => void changeTransport(e.target.value as TransportEngine | "auto")}
            disabled={switchingTransport || proxyState !== "ready"}
            className={cb ? "max-w-32 shrink-0 cursor-pointer rounded-full bg-transparent px-1.5 py-1.5 text-[11px] text-[#5f6368] outline-none hover:bg-[#f0f4f9] disabled:opacity-40" : "max-w-32 shrink-0 cursor-pointer rounded-full bg-transparent px-1.5 py-1.5 text-[11px] text-slate-500 outline-none hover:bg-black/5 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-white/10"}
            title={tr("Proxy engine — 「自動」ではサイトごとに合うエンジンを記憶して自動で切り替えます。エンジン名を選ぶとそのエンジンに固定され、自動では切り替わりません")}
            aria-label="Proxy engine"
          >
            <option value="auto">{tr("自動（おすすめ）")}</option>
            <option value="epoxy">{tr("Epoxy（固定）")}</option>
            <option value="libcurl">{tr("Libcurl（固定・YouTube可）")}</option>
          </select>
        )}
        <button
          onClick={toggleDownloadPanel}
          className={`shrink-0 rounded-full p-2 ${
            cb
              ? dlOpen
                ? "bg-[#e8f0fe] text-[#0b57d0]"
                : "text-[#5f6368] hover:bg-[#f0f4f9]"
              : dlOpen
                ? "bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300"
                : "text-slate-600 hover:bg-black/[0.06] dark:text-slate-300 dark:hover:bg-white/10"
          }`}
          title={tr("ダウンロード")}
          aria-label={tr("ダウンロード")}
        >
          <Icon name="download" />
        </button>
        <button
          type="button"
          onClick={() => { setToolsOpen((o) => !o); setMenuOpen(false); setHistoryOpen(false); }}
          aria-pressed={toolsOpen}
          className={`shrink-0 rounded-full p-2 text-[15px] leading-none ${
            cb
              ? toolsOpen
                ? "bg-[#e8f0fe] text-[#0b57d0]"
                : "text-[#5f6368] hover:bg-[#f0f4f9]"
              : toolsOpen
                ? "bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300"
                : "text-slate-600 hover:bg-black/[0.06] dark:text-slate-300 dark:hover:bg-white/10"
          }`}
          title={tr("ブラウザツール")}
          aria-label={tr("ブラウザツール")}
        >
          🧰
        </button>
        <button
          onClick={() => { setMenuOpen((o) => !o); setHistoryOpen(false); setToolsOpen(false); }}
          className={`shrink-0 rounded-full p-2 ${
            cb
              ? menuOpen
                ? "bg-[#e8f0fe] text-[#0b57d0]"
                : "text-[#5f6368] hover:bg-[#f0f4f9]"
              : menuOpen
                ? "bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300"
                : "text-slate-600 hover:bg-black/[0.06] dark:text-slate-300 dark:hover:bg-white/10"
          }`}
          title={tr("ブラウザメニュー")}
          aria-label={tr("ブラウザメニュー")}
        >
          <Icon name="moreVert" />
        </button>

        {/* ===== Chrome-style ⋮ dropdown menu ===== */}
        {menuOpen && (
          <div className={cb ? "absolute right-2 top-full z-50 mt-1 max-h-[70vh] w-[min(340px,calc(100vw-1rem))] overflow-y-auto rounded-2xl bg-white py-2 shadow-2xl ring-1 ring-black/10" : "absolute right-2 top-full z-50 mt-1 max-h-[70vh] w-[min(340px,calc(100vw-1rem))] overflow-y-auto rounded-2xl bg-white py-2 shadow-2xl ring-1 ring-black/10 dark:bg-[#292a2d] dark:ring-white/10"}>
            <button
              className={menuItem}
              onClick={() => { addTab(); setMenuOpen(false); }}
            >
              <Icon name="add" size={17} className={menuIcon} />
              {tr("新しいタブ")}</button>
            <button className={menuItem} onClick={addPrivateTab}>
              <span className="w-[17px] shrink-0 text-center text-[13px]">🕶</span>
              {tr("プライベートタブを開く")}</button>
            <button
              className={menuItem}
              onClick={() => { setMenuOpen(false); goHome(); }}
            >
              <Icon name="home" size={17} className={menuIcon} />
              {tr("ホームへ")}</button>
            <button
              className={menuItem}
              disabled={!currentUrl || currentUrl === START_PAGE_URL}
              onClick={() => { toggleBookmark(); setMenuOpen(false); }}
            >
              <Icon
                name={currentBookmarked ? "star" : "starOutline"}
                size={17}
                className={currentBookmarked ? "shrink-0 text-amber-500" : menuIcon}
              />
              {currentBookmarked ? tr("ブックマークを削除") : tr("このページをブックマーク")}
            </button>
            <button
              className={menuItem}
              disabled={!currentUrl || currentUrl === START_PAGE_URL}
              onClick={togglePinCurrentSite}
            >
              <span className="flex w-[17px] shrink-0 items-center justify-center"><LucideGlyph name="map-pin" size={13} /></span>
              {currentSitePinned
                ? tr("デスクトップのピン留めを解除")
                : tr("デスクトップにピン留め")}
            </button>
            <div className={menuDivider} />
            <button
              className={menuItem}
              disabled={closedTabs.length === 0}
              onClick={() => { reopenClosedTab(); setMenuOpen(false); }}
            >
              <Icon name="history" size={17} className={menuIcon} />
              {tr("閉じたタブを開き直す")}</button>
            {closedTabs.length > 0 && (
              <div className="px-2 pb-1">
                {closedTabs.map((r) => {
                  const url = r.history[r.index];
                  return (
                    <button
                      key={r.closedAt}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[11px] text-slate-500 hover:bg-black/5 dark:text-slate-400 dark:hover:bg-white/10"
                      title={url}
                      onClick={() => { reopenClosedTab(r); setMenuOpen(false); }}
                    >
                      <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-slate-400/30 text-[8px] font-bold text-slate-600 dark:bg-white/15 dark:text-slate-200">
                        {hostLetter(url)}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {r.title || url.replace(/^https?:\/\//, "")}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            <div className={menuDivider} />
            <button
              className={menuItem}
              onClick={() => { setMenuOpen(false); setHistoryOpen(true); }}
            >
              <Icon name="history" size={17} className={menuIcon} />
              {tr("履歴")}</button>
            <button
              className={menuItem}
              onClick={() => { setMenuOpen(false); toggleDownloadPanel(); }}
            >
              <Icon name="download" size={17} className={menuIcon} />
              {tr("ダウンロード")}</button>
            <button
              className={menuItem}
              onClick={() => { setMenuOpen(false); setToolsOpen(true); }}
            >
              <span className="w-[17px] shrink-0 text-center text-[13px]">🧰</span>
              {<I18nText jp={"ブラウザツール"} />}</button>
            <button
              className={menuItem}
              onClick={() => { setMenuOpen(false); setFindOpen(true); }}
            >
              <Icon name="search" size={17} className={menuIcon} />
              {tr("ページ内検索")}</button>
            <button className={menuItem} onClick={openReader}>
              <Icon name="book" size={17} className={menuIcon} />
              {tr("リーダーモード")}</button>
            <button className={menuItem} onClick={() => void captureScreenshot()}>
              <span className="flex w-[17px] shrink-0 items-center justify-center"><LucideGlyph name="camera" size={13} /></span>
              {tr("ページのスクリーンショット")}</button>
            {shotMsg && (
              <p className="px-4 py-1 text-[11px] text-slate-500 dark:text-slate-400">{shotMsg}</p>
            )}
            <div className={menuDivider} />
            <div className="flex items-center gap-2 px-4 py-1.5 text-[13px] text-slate-700 dark:text-slate-200">
              <span className="flex-1">{tr("ズーム")}</span>
              <button className="rounded-full px-2.5 py-1 hover:bg-black/5 dark:hover:bg-white/10" onClick={() => changeZoom(zoom - 0.1)}>−</button>
              <span className="w-11 text-center text-xs">{Math.round(zoom * 100)}%</span>
              <button className="rounded-full px-2.5 py-1 hover:bg-black/5 dark:hover:bg-white/10" onClick={() => changeZoom(zoom + 0.1)}>＋</button>
              <button className="rounded-full px-2.5 py-1 text-xs hover:bg-black/5 dark:hover:bg-white/10" onClick={() => changeZoom(1)}>{tr("リセット")}</button>
            </div>
            <div className={menuDivider} />
            <label className="flex items-center gap-3 px-4 py-1.5 text-[13px] text-slate-700 dark:text-slate-200">
              <span className="w-24 shrink-0">{tr("検索エンジン")}</span>
              <select
                value={engine}
                onChange={(e) => changeEngine(e.target.value as SearchEngineId)}
                className={menuSelect}
                title={SEARCH_ENGINES.find((e) => e.id === engine)?.note ?? "Search engine"}
                aria-label="Search engine"
              >
                {SEARCH_ENGINES.map((e) => (
                  <option key={e.id} value={e.id}>{e.label}</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-3 px-4 py-1.5 text-[13px] text-slate-700 dark:text-slate-200">
              <span className="w-24 shrink-0">{tr("プロキシエンジン")}</span>
              <select
                value={manualEngine ? transport : "auto"}
                onChange={(e) => void changeTransport(e.target.value as TransportEngine | "auto")}
                disabled={switchingTransport || proxyState !== "ready"}
                className={`${menuSelect} disabled:opacity-40`}
                aria-label="Proxy engine"
              >
                <option value="auto">{tr("自動（おすすめ）")}</option>
                <option value="epoxy">{tr("Epoxy（固定）")}</option>
                <option value="libcurl">{tr("Libcurl（固定・YouTube可）")}</option>
              </select>
            </label>
            {manualEngine && (
              <p className="px-4 pb-1 text-[11px] text-slate-500 dark:text-slate-400">
                {<I18nText jp={"エンジンは固定中です（自動では切り替わりません）。「自動」に戻すと自動切替が再開します。"} />}</p>
            )}
            {browsePathAvailable() && (
              <>
                <label className="flex items-center gap-3 px-4 py-1.5 text-[13px] text-slate-700 dark:text-slate-200">
                  <span className="w-24 shrink-0">{tr("通信経路")}</span>
                  <select
                    value={pathMode}
                    onChange={(e) => void changePathMode(e.target.value as PathMode)}
                    disabled={switchingPath || switchingTransport || proxyState !== "ready"}
                    className={`${menuSelect} disabled:opacity-40`}
                    title={tr("通信経路 — 「自動」では通常は Wisp を使い、使えないときはリレー経路（サーバがページを取得）へ自動で切り替わります。「リレー」では常にリレー経路を使います")}
                    aria-label="Path mode"
                  >
                    <option value="auto">{tr("自動（おすすめ）")}</option>
                    <option value="wisp">{tr("Wisp（固定）")}</option>
                    <option value="relay">{tr("リレー（サーバ取得）")}</option>
                  </select>
                </label>
                {pathMode === "relay" && (
                  <p className="px-4 pb-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {tr("ℹ️ リレー経路では、WebSocket が必要なサイトや一部のサイトが開けない場合があります。")}</p>
                )}
                {pathMode === "auto" && (
                  <p className="px-4 pb-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {tr("ℹ️ Wisp が使えないときは、自動でリレー経路（サーバ取得）に切り替わります。")}</p>
                )}
              </>
            )}
            <div className="flex items-center gap-3 px-4 py-1.5 text-[13px] text-slate-700 dark:text-slate-200">
              <span className="w-24 shrink-0">{tr("表示モード")}</span>
              <div className="flex gap-1">
                <button
                  className={`rounded-full px-3 py-1 text-xs ${viewMode === "desktop" ? "bg-sky-600 text-white" : "bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15"}`}
                  onClick={() => changeViewMode("desktop")}
                >
                  {<I18nText jp={"PC表示"} />}</button>
                <button
                  className={`rounded-full px-3 py-1 text-xs ${viewMode === "mobile" ? "bg-sky-600 text-white" : "bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15"}`}
                  onClick={() => changeViewMode("mobile")}
                >
                  {<I18nText jp={"スマホ表示"} />}</button>
              </div>
            </div>
            <p className="px-4 pb-1 text-[11px] text-slate-500 dark:text-slate-400">
              {tr("※ 表示幅の切替です。User-Agent 自体はプロキシの仕組み上変更できません（UA 判定のサイトでは見た目が変わらない場合があります）。")}</p>
            <div className={menuDivider} />
            <form
              className="px-4 py-1.5"
              onSubmit={(e) => { e.preventDefault(); applyHomepage(homepageDraft); }}
            >
              <div className="mb-1.5 text-[13px] text-slate-700 dark:text-slate-200">{tr("ホームページ")}</div>
              <input
                value={homepageDraft}
                onChange={(e) => setHomepageDraft(e.target.value)}
                placeholder={homepage || tr("未設定（新しいタブ画面）")}
                className="w-full rounded-lg bg-slate-100 px-3 py-1.5 text-xs text-slate-800 outline-none ring-sky-500 placeholder:text-slate-500 dark:text-slate-400 focus:ring-2 dark:bg-white/10 dark:text-slate-100"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button type="submit" className="rounded-full bg-sky-600 px-3 py-1 text-xs text-white hover:bg-sky-500">{tr("設定")}</button>
                <button
                  type="button"
                  className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
                  onClick={() => { if (currentUrl && currentUrl !== START_PAGE_URL) applyHomepage(currentUrl); }}
                >
                  {tr("現在のページにする")}</button>
                {homepage && (
                  <button
                    type="button"
                    className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
                    onClick={() => applyHomepage("")}
                  >
                    {tr("解除")}</button>
                )}
              </div>
            </form>
            <div className={menuDivider} />
            <p className="px-4 py-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {browserBrandName()} {tr("バージョン")} {appVersion("browser")}
            </p>
          </div>
        )}

        {/* ===== Browser tools popover (Wave 6: 🧰 toolbar button / ⋮ menu) ===== */}
        {toolsOpen && (
          <div className={cb ? "absolute right-2 top-full z-50 mt-1 max-h-[75vh] w-[min(760px,calc(100vw-1rem))] overflow-y-auto rounded-2xl bg-white shadow-2xl ring-1 ring-black/10" : "absolute right-2 top-full z-50 mt-1 max-h-[75vh] w-[min(760px,calc(100vw-1rem))] overflow-y-auto rounded-2xl bg-white shadow-2xl ring-1 ring-black/10 dark:bg-[#35363a] dark:ring-white/10"}>
            <BrowserToolsPanel onClose={() => setToolsOpen(false)} />
          </div>
        )}
      </div>
      {engine === "google" && (
        <div className={cb ? "bg-white px-3 pb-1.5 text-[11px] text-amber-600" : "bg-white px-3 pb-1.5 text-[11px] text-amber-600 dark:bg-[#35363a] dark:text-amber-400"}>
          <span className="inline-flex items-center gap-1"><LucideGlyph name="triangle-alert" size={11} /> Google may show a CAPTCHA when used through the proxy.</span>
        </div>
      )}

      {/* bookmarks bar (Chrome style) */}
      {bookmarks.length > 0 && (
        <div className={cb ? "flex items-center gap-0.5 overflow-x-auto border-b border-[#dadce0] bg-white px-2 py-1" : "flex items-center gap-0.5 overflow-x-auto border-b border-black/10 bg-white px-2 py-1 dark:border-black/50 dark:bg-[#202124]"}>
          {bookmarks.map((b) => (
            <span
              key={b.url}
              className={cb ? "group flex shrink-0 items-center gap-1.5 rounded-full py-1 pl-2 pr-1 text-xs text-[#202124] hover:bg-[#f0f4f9]" : "group flex shrink-0 items-center gap-1.5 rounded-full py-1 pl-2 pr-1 text-xs text-slate-700 hover:bg-black/5 dark:text-slate-200 dark:hover:bg-white/10"}
            >
              <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-slate-400/30 text-[8px] font-bold text-slate-600 dark:bg-white/15 dark:text-slate-200">
                {hostLetter(b.url)}
              </span>
              <button
                onClick={() => navigate(b.url)}
                className="max-w-44 truncate"
                title={b.url}
              >
                {b.title}
              </button>
              <button
                onClick={() => removeBookmark(b.url)}
                className="rounded-full px-1 text-slate-500 opacity-0 hover:bg-black/10 hover:text-slate-600 group-hover:opacity-100 dark:text-slate-200 dark:hover:bg-white/15 dark:hover:text-slate-100"
                title={tr("このブックマークを削除")}
                aria-label={tr("{b.title} を削除", { "b.title": b.title })}
              >
                <LucideGlyph name="x" size={14} />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* private tab notice */}
      {activeTab?.private && (
        <div className="bg-violet-100 px-3 py-1.5 text-[11px] text-violet-700 dark:bg-violet-950 dark:text-violet-300">
          {tr("プライベートタブ — このタブの閲覧は履歴に残りません。 ただし Cookie 等のサイトデータはプロキシ（UV）の仕組み上、通常タブと完全には分離できません。")}</div>
      )}

      {/* history panel */}
      {historyOpen && (
        <div className={cb ? "max-h-72 overflow-y-auto border-b border-[#dadce0] bg-white px-3 py-2.5" : "max-h-72 overflow-y-auto border-b border-black/10 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-[#292a2d]"}>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{<I18nText jp={"履歴（新しい順）"} />}</span>
            <button
              className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-200 disabled:opacity-40 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
              disabled={historyEntries.length === 0}
              onClick={clearHistory}
            >
              {tr("履歴を消去")}</button>
          </div>
          {historyEntries.length > 0 && (
            <input
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setHistoryQuery("");
              }}
              placeholder={tr("履歴を検索（タイトル・URL）")}
              aria-label={tr("履歴を検索")}
              className="mb-1.5 w-full rounded-full bg-[#f1f3f4] px-3 py-1.5 text-xs text-slate-800 outline-none ring-sky-500 placeholder:text-slate-500 focus:ring-2 dark:bg-white/10 dark:text-slate-100"
            />
          )}
          {historyEntries.length === 0 ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{tr("履歴はまだありません（プライベートタブは記録されません）。")}</p>
          ) : filteredHistory.length === 0 ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{tr("「{q}」に一致する履歴はありません。", { q: historyQuery.trim() })}</p>
          ) : (
            <ul className="space-y-0.5">
              {filteredHistory.map((e, i) => (
                <li key={`${e.time}-${i}`} className="flex items-center gap-1">
                  <button
                    className="flex min-w-0 flex-1 items-baseline gap-2 rounded-lg px-2 py-1 text-left hover:bg-black/5 dark:hover:bg-white/5"
                    onClick={() => { setHistoryOpen(false); navigate(e.url); }}
                    title={e.url}
                  >
                    <span className="min-w-0 flex-1 truncate text-xs text-slate-700 dark:text-slate-200">{e.title || e.url}</span>
                    <span className="shrink-0 text-[10px] text-slate-500 dark:text-slate-400">
                      {new Date(e.time).toLocaleString()}
                    </span>
                  </button>
                  <button
                    className="shrink-0 rounded-full px-2 py-1 text-[10px] text-slate-500 hover:bg-black/5 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-100"
                    onClick={() => { setHistoryOpen(false); openInNewTab(e.url); }}
                    title={tr("新しいタブで開く")}
                    aria-label={tr("新しいタブで開く")}
                  >
                    <LucideGlyph name="external-link" size={11} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 border-t border-black/[0.07] pt-2 dark:border-white/5">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {tr("このタブの戻る/進む履歴（← → ボタン）:")}{activeTab ? tr("{page} / {activeTab.history.length} ページ", { "page": activeTab.index + 1, "activeTab.history.length": activeTab.history.length }) : "-"}
            </span>
            {activeTab && (
              <ul className="mt-1 space-y-0.5">
                {activeTab.history.map((u, i) => (
                  <li
                    key={i}
                    className={`truncate px-2 text-[11px] ${i === activeTab.index ? "text-sky-600 dark:text-sky-300" : "text-slate-500 dark:text-slate-400"}`}
                    title={u}
                  >
                    {i === activeTab.index ? <LucideGlyph name="play" size={9} /> : null} {u}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* download panel */}
      {dlOpen && (
        <div className={cb ? "max-h-56 overflow-y-auto border-b border-[#dadce0] bg-white px-3 py-2.5" : "max-h-56 overflow-y-auto border-b border-black/10 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-[#292a2d]"}>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void startDownload(dlUrl);
            }}
          >
            <input
              value={dlUrl}
              onChange={(e) => setDlUrl(e.target.value)}
              placeholder="File URL to download…"
              className="min-w-0 flex-1 rounded-full bg-[#f1f3f4] px-4 py-1.5 text-sm text-slate-900 outline-none ring-sky-500 placeholder:text-slate-500 dark:text-slate-400 focus:ring-2 dark:bg-white/10 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={dlStatus.kind === "working" || !dlUrl.trim()}
              className="shrink-0 rounded-full bg-sky-600 px-4 py-1.5 text-sm text-white hover:bg-sky-500 disabled:opacity-40"
            >
              <span className="inline-flex items-center gap-1"><LucideGlyph name="download" size={13} /> Download</span>
            </button>
          </form>

          {/* save destination (shared folder from the File Manager) */}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            {!fsAccessSupported ? (
              <span>{tr("保存先: 通常のダウンロード（このブラウザはフォルダ保存に未対応です）")}</span>
            ) : dlDirName ? (
              <>
                <span>
                  {tr("保存先フォルダ:")}<span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200"><LucideGlyph name="folder-open" size={12} /> {dlDirName}</span>
                  {dlDirWritable ? tr("（書き込み可）") : tr("（ダウンロード時に権限を確認します）")}
                </span>
                <button
                  onClick={() => void chooseDlDir()}
                  className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
                >
                  {tr("フォルダを変更")}</button>
              </>
            ) : (
              <>
                <span className="text-amber-600 dark:text-amber-400">
                  {<I18nText jp={"保存先フォルダが未設定です。ファイルマネージャーで選んだフォルダが保存先になります。"} />}</span>
                <button
                  onClick={() => void chooseDlDir()}
                  className="rounded-full bg-sky-600 px-2.5 py-0.5 text-white hover:bg-sky-500"
                >
                  {tr("保存先フォルダを選ぶ")}</button>
              </>
            )}
          </div>

          {/* in-progress downloads (Wave 3): real byte progress for
              URL downloads; blob saves have no progress callback, so
              they show an indeterminate "saving" state — never a
              fabricated percentage. */}
          {activeDownloads.length > 0 && (
            <div className="mt-2 space-y-1.5 border-t border-black/[0.07] pt-2 dark:border-white/5">
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {tr("進行中のダウンロード")}</div>
              {activeDownloads.map((d) => (
                <div key={d.id} className="text-[11px] text-slate-500 dark:text-slate-400">
                  <div className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate" title={d.label}>{d.label}</span>
                    <span className="shrink-0">
                      {d.loaded === null
                        ? tr("保存中…（{size}）", { size: d.total ? formatBytes(d.total) : "?" })
                        : d.total
                          ? `${formatBytes(d.loaded)} / ${formatBytes(d.total)}（${Math.min(100, Math.round((d.loaded / d.total) * 100))}%）`
                          : `${formatBytes(d.loaded)} ${tr("取得済み")}`}
                    </span>
                  </div>
                  {d.loaded !== null && d.total ? (
                    <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                      <div
                        className="h-full rounded-full bg-sky-500 transition-[width]"
                        style={{ width: `${Math.min(100, (d.loaded / d.total) * 100)}%` }}
                      />
                    </div>
                  ) : (
                    <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                      <div className="h-full w-1/3 animate-pulse rounded-full bg-sky-500/70" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* status + notes */}
          <div className="mt-1.5 text-[11px]">
            {dlStatus.kind === "working" && (
              <span className="text-slate-600 dark:text-slate-300">
                {<I18nText jp={"取得中…"} />}{dlStatus.url} — {formatBytes(dlStatus.loaded)}
                {dlStatus.total
                  ? ` / ${formatBytes(dlStatus.total)}（${Math.min(100, Math.round((dlStatus.loaded / dlStatus.total) * 100))}%）`
                  : ""}
              </span>
            )}
            {dlStatus.kind === "done" && (
              <span className="text-emerald-600 dark:text-emerald-400">
                <LucideGlyph name="check" size={12} /> {dlStatus.filename}（{formatBytes(dlStatus.size)}{tr("）を保存しました →")}{dlStatus.dest}
              </span>
            )}
            {dlStatus.kind === "error" && (
              <span className="text-red-600 dark:text-red-400">
                {<I18nText jp={"ダウンロード失敗:"} />}{dlStatus.message}
                <span className="block text-slate-500 dark:text-slate-400">
                  {tr("うまくいかない場合は、開いているページのエンジン（Epoxy／Libcurl）を切り替えてから再試行できます。")}</span>
              </span>
            )}
          </div>
          <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
            {tr("保存先フォルダを設定している場合はストリーミング保存のため、大きなファイルでもそのまま保存できます。 フォルダ未設定の場合はメモリ経由の保存になるため、数百MB級のファイルは失敗することがあります。")}</div>

          {/* session history: completed / failed downloads */}
          {dlHistory.length > 0 && (
            <>
              <div className="mt-2 border-t border-black/[0.07] pt-2 text-[11px] font-semibold text-slate-600 dark:border-white/5 dark:text-slate-300">
                {tr("完了したダウンロード")}</div>
              <ul className="mt-1 space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {dlHistory.map((h) =>
                h.status === "error" ? (
                  <li key={h.id} className="flex flex-wrap gap-x-2 text-red-600 dark:text-red-400" title={h.url}>
                    <span className="inline-flex items-center gap-1"><LucideGlyph name="x" size={12} color="#f87171" /> {h.filename}</span>
                    <span>{h.time}</span>
                    <span>{tr("失敗:")}{h.error}</span>
                  </li>
                ) : (
                  <li key={h.id} className="flex flex-wrap gap-x-2" title={h.url}>
                    <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200"><LucideGlyph name="check" size={12} color="#34d399" /> {h.filename}</span>
                    <span>{formatBytes(h.size)}</span>
                    <span>{h.time}</span>
                    <span>→ {h.dest}</span>
                  </li>
                ),
              )}
              </ul>
            </>
          )}
        </div>
      )}

      {/* stuck-load banner */}
      {loadStuck && proxyState === "ready" && currentUrl !== START_PAGE_URL && (
        <div className="flex flex-wrap items-center gap-2 bg-amber-100 px-3 py-1.5 text-[11px] text-amber-900 dark:bg-amber-500/15 dark:text-amber-300">
          <span>
            {tr("ページの読み込みが45秒以上止まっています。プロキシ側で応答がないリクエストがある可能性があります。")}</span>
          <button
            type="button"
            onClick={reload}
            className="rounded-full bg-amber-500/25 px-2.5 py-0.5 font-medium text-amber-900 hover:bg-amber-500/40 dark:text-amber-200"
          >
            {tr("再読み込み")}</button>
          <button
            type="button"
            onClick={stopLoading}
            className="rounded-full bg-black/[0.06] px-2.5 py-0.5 text-slate-700 hover:bg-black/10 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20"
          >
            {tr("読み込みを止める")}</button>
        </div>
      )}

      {/* transport-stuck banner: UV error page + exhausted recovery */}
      {transportStuck && proxyState === "ready" && currentUrl !== START_PAGE_URL && (
        <div className="flex flex-wrap items-center gap-2 bg-rose-100 px-3 py-1.5 text-[11px] text-rose-900 dark:bg-rose-500/15 dark:text-rose-300">
          <span>
            {tr("プロキシ接続（transport）が切れていて、ページを表示できません。自動回復を試しましたが復旧しませんでした。")}</span>
          <button
            type="button"
            onClick={forceReconnect}
            className="rounded-full bg-rose-500/25 px-2.5 py-0.5 font-medium text-rose-900 hover:bg-rose-500/40 dark:text-rose-200"
          >
            {tr("再接続する")}</button>
        </div>
      )}

      {/* bot-wall banner: a search engine's bot check answered
          instead of results (lib/botWall). Plain words outside
          developer mode; the detected wall kind shows only in dev. */}
      {botWall && proxyState === "ready" && currentUrl !== START_PAGE_URL && (
        <div className="flex flex-wrap items-center gap-2 bg-orange-100 px-3 py-1.5 text-[11px] text-orange-900 dark:bg-orange-500/15 dark:text-orange-300">
          <span>
            {tr("検索エンジン側の bot チェックに引っかかりました。時間をおくか、別の検索エンジンで開き直してください。")}
            {dev && <span className="ml-1 opacity-70">[bot wall: {botWall}]</span>}
          </span>
          {extractSearchQuery(currentUrl, botWall) &&
            SEARCH_ENGINES.filter((e) => e.id !== botWallEngineId(botWall)).map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => openSearchInEngine(e.id)}
                className="rounded-full bg-orange-500/25 px-2.5 py-0.5 font-medium text-orange-900 hover:bg-orange-500/40 dark:text-orange-200"
              >
                {tr("{engine} で開き直す", { engine: e.label })}
              </button>
            ))}
          <button
            type="button"
            onClick={reload}
            className="rounded-full bg-black/[0.06] px-2.5 py-0.5 text-slate-700 hover:bg-black/10 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20"
          >
            {tr("再読み込み")}
          </button>
          <button
            type="button"
            onClick={dismissBotWall}
            aria-label={tr("閉じる")}
            className="rounded-full px-1.5 py-0.5 text-slate-500 hover:bg-black/10 dark:text-slate-300 dark:hover:bg-white/20"
          >
            <LucideGlyph name="x" size={14} />
          </button>
        </div>
      )}

      {/* page view */}
      <div className="relative min-h-0 flex-1 bg-white dark:bg-[#202124]">
        {(proxyState === "starting" || (proxyState === "ready" && pageLoading)) &&
          currentUrl !== START_PAGE_URL && <ProxyProgressBar />}
        <div className="flex h-full min-h-0">
          <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Start page is not gated on proxyState (perf-client1): it
            renders at once while the persistent host boots behind it. */}
        {activeTab && currentUrl === START_PAGE_URL && (
          <div className={cb ? "flex h-full flex-col items-center justify-center gap-6 bg-white px-6" : "flex h-full flex-col items-center justify-center gap-6 bg-white px-6 dark:bg-[#202124]"}>
            <div className={cb ? "text-5xl font-medium tracking-tight text-[#202124]" : "text-5xl font-medium tracking-tight text-slate-700 dark:text-slate-100"}>
              {browserBrandName()}
            </div>
            <form
              className={cb ? "flex w-full max-w-xl items-center gap-2 rounded-full bg-white py-1.5 pl-5 pr-1.5 shadow-[0_1px_6px_rgba(32,33,36,0.28)] ring-1 ring-black/10 transition focus-within:shadow-[0_2px_8px_rgba(32,33,36,0.32)]" : "flex w-full max-w-xl items-center gap-2 rounded-full bg-white py-1.5 pl-5 pr-1.5 shadow-md ring-1 ring-black/10 transition focus-within:shadow-lg dark:bg-[#28292c] dark:ring-white/10"}
              onSubmit={(e) => { e.preventDefault(); navigate(startQuery); setStartQuery(""); }}
            >
              <Icon name="search" size={18} className="shrink-0 text-slate-500 dark:text-slate-400" />
              <input
                value={startQuery}
                onChange={(e) => setStartQuery(e.target.value)}
                placeholder={tr("検索するか、URL を入力してください")}
                className={cb ? "min-w-0 flex-1 bg-transparent py-1.5 text-sm text-[#202124] outline-none placeholder:text-[#5f6368]" : "min-w-0 flex-1 bg-transparent py-1.5 text-sm text-slate-800 outline-none placeholder:text-slate-500 dark:text-slate-100"}
              />
              <button type="submit" className={cb ? "shrink-0 rounded-full bg-[#0b57d0] px-4 py-2 text-sm text-white hover:bg-[#0842a0]" : "shrink-0 rounded-full bg-sky-600 px-4 py-2 text-sm text-white hover:bg-sky-500"}>{tr("検索")}</button>
            </form>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <select
                value={engine}
                onChange={(e) => changeEngine(e.target.value as SearchEngineId)}
                className={cb ? "rounded-full bg-white px-3 py-1.5 text-xs text-[#202124] shadow outline-none ring-[#0b57d0] focus:ring-2" : "rounded-full bg-white px-3 py-1.5 text-xs text-slate-700 shadow outline-none ring-sky-500 focus:ring-2 dark:bg-[#28292c] dark:text-slate-200"}
                title={SEARCH_ENGINES.find((e) => e.id === engine)?.note ?? "Search engine"}
                aria-label="Search engine"
              >
                {SEARCH_ENGINES.map((e) => (
                  <option key={e.id} value={e.id}>{e.label}</option>
                ))}
              </select>
              {engine === "google" && (
                <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-500"><LucideGlyph name="triangle-alert" size={11} /> Google may show a CAPTCHA when used through the proxy.</span>
              )}
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              {[
                ["DuckDuckGo", "https://html.duckduckgo.com/html/"],
                ["Brave Search", "https://search.brave.com/"],
                ["Bing", "https://www.bing.com/"],
                ["Wikipedia", "https://en.wikipedia.org/"],
              ].map(([label, url]) => (
                <button key={url} onClick={() => navigate(url)} className="group flex w-[76px] flex-col items-center gap-1.5">
                  <span className={cb ? "flex h-11 w-11 items-center justify-center rounded-full bg-[#f0f4f9] text-base font-semibold text-[#5f6368] transition group-hover:bg-[#e8eaed]" : "flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-base font-semibold text-slate-500 transition group-hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300 dark:group-hover:bg-white/15"}>
                    {label.charAt(0)}
                  </span>
                  <span className={cb ? "max-w-full truncate text-[11px] text-[#5f6368]" : "max-w-full truncate text-[11px] text-slate-500 dark:text-slate-400"}>{label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {activeTab && (
          <div
            className={
              viewMode === "mobile"
                ? "flex h-full items-stretch justify-center bg-slate-400/40"
                : "h-full"
            }
            style={
              activeTab.srcUrl === START_PAGE_URL || yohalandActive
                ? { display: "none" }
                : undefined
            }
          >
            {/*
              Origin isolation (2026-11-27): the proxied page is
              served from the proxy origin inside this host frame.
              There is deliberately NO sandbox attribute here — the
              separation comes from the origin boundary itself (the
              old same-origin iframe's sandbox could not provide it:
              UV content shared this origin by construction). All
              shell↔page interaction flows through ProxyFrame's
              validated postMessage channel.
              The frame is mounted from the start (hidden while the
              tab shows the start page, with no initial navigation):
              the host IS the proxy now, so proxyState only becomes
              "ready" once it has booted — gating its mount on
              "ready" would deadlock.
            */}
            {/*
              Instagram official-site form (2.9, 2026-12-02 — the
              form the Instagram app's "site" tab uses, brought to
              the Browser on the user's instruction): the frame now
              runs with autoHeal and the same `allow` permissions as
              the Instagram site tab, so a site opened here (the
              official Instagram site in particular) gets the same
              lifetime transport healing and media / camera / mic
              permissions that let a login complete there. The host
              applies autoHeal from this flag in every bridge mode
              (proxy-host runProbe checks config.autoHeal only), so
              browser mode gains the service mode's lifetime heal
              without giving up the browser bridge's own hooks
              (download clicks, find / reader / screenshot).
              Session retention: proxied login cookies live at the
              proxy origin (its service worker / cookie store is
              shared by every host frame), so a login survives tab
              switches. Since perf-client1 (2026-12-30) this single
              frame is persistent: a tab switch just navigates it to
              the new tab's URL instead of rebooting the host (the
              same proxy-side session holding the Instagram tab
              relies on).
            */}
            <ProxyFrame
              key={`main-${frameMountKey}`}
              ref={proxyFrameRef}
              initialUrl={activeFrameTarget}
              initialEngine={transport}
              bridge="browser"
              autoHeal
              allow="autoplay; fullscreen; clipboard-write; microphone; camera; encrypted-media"
              probeTexts={BOT_WALL_PROBE_TEXTS}
              probeIntervalMs={2000}
              probeTextOnSearchOnly
              title="browser"
              style={{
                zoom,
                ...(viewMode === "mobile"
                  ? { width: 390, maxWidth: "100%" }
                  : { width: "100%" }),
              } as React.CSSProperties}
              className={
                viewMode === "mobile"
                  ? "h-full border-0 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
                  : "h-full border-0"
              }
              onState={handleHostState}
              onNav={handleHostNav}
              onProbe={handleHostProbe}
              onEngine={handleHostEngine}
              onDownloadLink={(url, cookie) => {
                void startDownload(url, cookie);
              }}
              onDownloadBlob={(name, blob) => {
                void startBlobDownload(name, blob);
              }}
            />
          </div>
        )}
        {activeTab && yohalandActive && (
          <div className="h-full min-h-0">
            <SurvivorReplaceView
              originalUrl={currentUrl}
              onOpenOriginal={openOriginalYohaland}
            />
          </div>
        )}
          </div>
          {splitPaneTab && (
            <div className="flex min-w-0 flex-1 flex-col border-l border-black/10 bg-white dark:border-white/10 dark:bg-[#202124]">
              <div className="flex shrink-0 items-center gap-1.5 border-b border-black/10 bg-[#f1f3f4] px-2 py-1 dark:border-white/10 dark:bg-[#292a2d]">
                <span
                  className="min-w-0 flex-1 truncate text-[11px] font-medium text-slate-700 dark:text-slate-200"
                  title={splitPaneTab.history[splitPaneTab.index]}
                >
                  {splitPaneTab.title || splitPaneTab.history[splitPaneTab.index]}
                </span>
                <button
                  type="button"
                  onClick={() => switchTab(splitPaneTab.id)}
                  className="shrink-0 rounded-full bg-black/5 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-black/10 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
                >
                  {tr("アクティブにする")}
                </button>
                <button
                  type="button"
                  onClick={() => setSplitTabId(null)}
                  className="shrink-0 rounded-full bg-black/5 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-black/10 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
                >
                  {tr("分割を閉じる")}
                </button>
              </div>
              {splitStuck && (
                <div className="flex shrink-0 items-center gap-2 bg-amber-50 px-2 py-1 text-[11px] text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                  <span className="min-w-0 flex-1">{tr("⚠️ このペインの読み込みに失敗しました")}</span>
                  <button
                    type="button"
                    onClick={retrySplitPane}
                    className="shrink-0 rounded-full bg-amber-600/90 px-2.5 py-0.5 font-medium text-white hover:bg-amber-600"
                  >
                    {tr("再読み込み")}
                  </button>
                </div>
              )}
              <div className="relative min-h-0 flex-1">
                {splitYohalandActive ? (
                  <SurvivorReplaceView
                    originalUrl={splitYohalandUrl}
                    onOpenOriginal={() =>
                      bypassYohaland(`${splitPaneTab.id}|${splitYohalandUrl}`)
                    }
                  />
                ) : splitPaneTab.srcUrl === START_PAGE_URL ? (
                  <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                    {tr("スタートページ（分割表示では URL を開くと表示されます）")}
                  </div>
                ) : (
                  <ProxyFrame
                    key={`split-${splitPaneTab.id}-${splitPaneTab.reloadKey}`}
                    initialUrl={
                      rxSiteGate(splitPaneTab.srcUrl) != null && !rxPro ||
                      (!browsePass.active && wouldBlockBrowse(splitPaneTab.srcUrl, browsePass.state))
                        ? ""
                        : splitPaneTab.srcUrl
                    }
                    initialEngine={transport}
                    bridge="browser"
                    autoHeal
                    allow="autoplay; fullscreen; clipboard-write; microphone; camera; encrypted-media"
                    title="browser-split"
                    style={{ zoom, width: "100%" } as React.CSSProperties}
                    className="h-full border-0"
                    onState={() => {}}
                    onNav={handleSplitNav}
                    onProbe={handleSplitProbe}
                    onEngine={() => {}}
                    onDownloadLink={(url, cookie) => {
                      void startDownload(url, cookie);
                    }}
                    onDownloadBlob={(name, blob) => {
                      void startBlobDownload(name, blob);
                    }}
                  />
                )}
              </div>
            </div>
          )}
        </div>
        {rxBlockedUrl && !rxPro && (
          <div className="absolute inset-0 z-20 flex flex-col items-center gap-3 overflow-y-auto bg-slate-100 px-6 py-10 text-center dark:bg-[#202124]">
            <p className="text-sm text-slate-600 dark:text-slate-300">{tr("このサイトは現在開けません")}</p>
            {rxPanelOpen ? (
              <div className="w-full max-w-md text-left">
                <RxUnlockPanel />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setRxPanelOpen(true)}
                className="rounded-full bg-slate-800 px-5 py-2.5 text-sm text-white hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600"
              >
                {tr("制限を解除する")}</button>
            )}
            <button
              type="button"
              onClick={() => {
                setRxBlockedUrl(null);
                setRxPanelOpen(false);
              }}
              className="rounded-full px-4 py-2 text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            >
              {tr("閉じる")}</button>
          </div>
        )}
        {browseBlockedUrl && !browsePass.active && !rxBlockedUrl && (
          <BrowsePassGate url={browseBlockedUrl} onDismiss={dismissBrowseGate} />
        )}
        {reader && (
          <div className="absolute inset-0 z-20 overflow-y-auto bg-[#faf7f2]">
            <div className="mx-auto max-w-2xl px-5 py-6">
              <div className="mb-4 flex items-start justify-between gap-3">
                <h2 className="text-lg font-bold leading-snug text-slate-800">{reader.title}</h2>
                <button
                  onClick={() => setReader(null)}
                  className="shrink-0 rounded-full bg-slate-800 px-3 py-1.5 text-xs text-white hover:bg-slate-700"
                >
                  {<I18nText jp={"閉じる"} />}</button>
              </div>
              <div className="whitespace-pre-wrap text-[15px] leading-8 text-slate-700">
                {reader.text}
              </div>
            </div>
          </div>
        )}
        {/* find bar (Chrome style: floating card, top right) */}
        {findOpen && (
          <form
            className={cb ? "absolute right-3 top-3 z-30 flex w-80 max-w-[calc(100%-1.5rem)] items-center gap-1 rounded-xl bg-white px-2 py-1.5 shadow-xl ring-1 ring-black/10" : "absolute right-3 top-3 z-30 flex w-80 max-w-[calc(100%-1.5rem)] items-center gap-1 rounded-xl bg-white px-2 py-1.5 shadow-xl ring-1 ring-black/10 dark:bg-[#292a2d] dark:ring-white/10"}
            onSubmit={(e) => { e.preventDefault(); runFind(false); }}
          >
            <input
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              placeholder={tr("ページ内検索…")}
              autoFocus
              className={cb ? "min-w-0 flex-1 rounded-full bg-[#f0f4f9] px-3 py-1 text-xs text-[#202124] outline-none ring-[#0b57d0] placeholder:text-[#5f6368] focus:ring-2" : "min-w-0 flex-1 rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-800 outline-none ring-sky-500 placeholder:text-slate-500 focus:ring-2 dark:bg-white/10 dark:text-slate-100"}
            />
            {findMsg && <span className="shrink-0 text-[11px] text-amber-600 dark:text-amber-400">{findMsg}</span>}
            <button type="submit" className="shrink-0 rounded-full p-1.5 text-slate-500 hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10" title={tr("次を検索")}>
              <Icon name="forward" size={15} className="rotate-90" />
            </button>
            <button type="button" onClick={() => runFind(true)} className="shrink-0 rounded-full p-1.5 text-slate-500 hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10" title={tr("前を検索")}>
              <Icon name="forward" size={15} className="-rotate-90" />
            </button>
            <button
              type="button"
              onClick={() => { setFindOpen(false); setFindMsg(""); }}
              className="shrink-0 rounded-full p-1.5 text-slate-500 dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/10"
              title={tr("閉じる")}
            >
              <Icon name="close" size={14} />
            </button>
          </form>
        )}

        {/* status bubble (Chrome style: bottom-left overlay) */}
        <div className="absolute bottom-3 left-3 z-30 max-w-[min(620px,calc(100%-1.5rem))]">
          <div className="rounded-xl bg-[#202124]/95 px-3 py-1.5 text-[11px] leading-relaxed text-slate-300 shadow-lg">
            {proxyState === "starting" &&
              (dev ? "⏳ Starting proxy (service worker + Wisp transport)…" : tr("準備中…"))}
            {proxyState === "ready" &&
              (dev ? (
                <>
                  ✅ Proxy ready · Engine: {transport === "libcurl" ? "Libcurl" : "Epoxy"} · Wisp: {endpointInfo?.url ?? "…"}
                  {switchingTransport && tr(" · エンジン切替中…")}
                  {transportMsg && <span className="text-amber-300"> {transportMsg}</span>}
                  {WISP_ONLY === "cloudflare" ? (
                    <span className="mt-0.5 block font-medium text-sky-300">
                      {tr("このバージョンは Cloudflare Worker 専用です — Wisp は Cloudflare Worker のみを 使用します（通常経路 self-hosted には接続しません）。 制約：Cloudflare 配下のサイト（a-rchi-v.jp 等）は開けません／UDP は使えません。")}</span>
                  ) : (
                    endpointInfo?.id === "fallback" && (
                      <span className="mt-0.5 block font-medium text-amber-300">
                        {tr("予備経路（Cloudflare Worker）で接続中 — 通常経路が停止しています。 Cloudflare 配下のサイト（a-rchi-v.jp 等）はこの経路では開けません。")}</span>
                    )
                  )}
                  {pathMode === "relay" && (
                    <span className="mt-0.5 block font-medium text-sky-300">
                      {tr("🔀 リレー経路（/browse）で接続中 — HTTP はサーバ取得、WebSocket は Wisp のままです。")}</span>
                  )}
                </>
              ) : (
                <>
                  {<I18nText jp={"準備完了"} />}
                  {switchingTransport && tr(" · エンジン切替中…")}
                  {transportMsg && <span className="text-amber-300"> {transportMsg}</span>}
                  {(WISP_ONLY === "cloudflare" || endpointInfo?.id === "fallback") && (
                    <span className="mt-0.5 block font-medium text-amber-300">
                      {tr("予備経路で接続中のため、一部のサイトが開かない可能性があります")}</span>
                  )}
                  {pathMode === "relay" && (
                    <span className="mt-0.5 block font-medium text-sky-300">
                      {tr("リレー経路で接続中 — WebSocket が必要なサイトなど、一部開けないサイトがあります")}</span>
                  )}
                </>
              ))}
            {proxyState === "error" &&
              (dev ? (
                <span className="text-rose-300">
                  ⚠️ Proxy failed to start: {proxyError}{" "}
                  <button
                    type="button"
                    onClick={retryProxy}
                    className="rounded bg-rose-500/25 px-1.5 py-0.5 text-rose-200 underline hover:bg-rose-500/40"
                  >
                    Retry
                  </button>
                </span>
              ) : (
                <span className="text-rose-300">
                  {<I18nText jp={"接続できませんでした"} />}{" "}
                  <button
                    type="button"
                    onClick={retryProxy}
                    className="rounded bg-rose-500/25 px-1.5 py-0.5 text-rose-200 underline hover:bg-rose-500/40"
                  >
                    {tr("再試行")}
                  </button>
                </span>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
