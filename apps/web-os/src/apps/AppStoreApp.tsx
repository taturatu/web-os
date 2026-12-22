import { useEffect, useMemo, useState } from "react";
import { APPS, HIDDEN_APPS, GENRES, appMatchesQuery, appTitle, appDescription, genreDef, genreOf, type AppDef } from "./registry";
import { useDevMode } from "../lib/devMode";
import { takePendingStoreDetail, takePendingStoreQuery } from "../lib/storeIntent";
import { compareVersions } from "./appVersions";
import { PINNED_APPS, useInstalledApps } from "../lib/installedApps";
import { cancelInstall, startInstall, useInstallFlow } from "../lib/installFlow";
import {
  cancelBulkDownload,
  dismissBulkDownload,
  startBulkDownload,
  useBulkDownload,
} from "../lib/bulkDownload";
import { isStorageLow, useStoragePersistInfo } from "../lib/storagePersist";
import { useAppUpdates } from "../lib/appUpdates";
import { useOnlineStatus } from "../lib/useOnline";
import { downloadBuildInBackground, downloadedBuildId, useBgDownload } from "../lib/bgDownload";
import { useOfflineReady } from "../lib/offlineReady";
import { postNotification } from "../lib/notify";
import { useChromebookMode } from "../lib/chromebookMode";
import { shellThemeOf, useOsSettings } from "../lib/settings";
import { useUsers } from "../lib/users";
import { useWindowManager } from "../wm/WindowManager";
import AppIcon, { GenreIcon, LucideGlyph } from "../components/AppIcon";
import { openWhatsNewWindow } from "./WhatsNewApp";
import {
  IosStore,
  IpadStore,
  MacStore,
  MsStore,
  PlayStore,
  UbuntuStore,
  type StoreModel,
} from "./StoreDress";

import { t } from "../lib/i18n";
import { I18nText } from "../components/I18nText";
/** Split a store search query into tokens (half- and full-width spaces). */
function queryTokens(q: string): string[] {
  return q
    .trim()
    .toLowerCase()
    .split(/[\s　]+/)
    .filter(Boolean);
}

/**
 * Store search: with a multi-word query every token must match (AND),
 * so "メモ 計算" finds apps matching both words instead of nothing —
 * the registry matcher treats its input as one literal needle.
 * Single-word behaviour is exactly the registry's.
 */
function appMatchesStoreQuery(app: AppDef, q: string): boolean {
  const tokens = queryTokens(q);
  if (tokens.length <= 1) return appMatchesQuery(app, q);
  return tokens.every((tok) => appMatchesQuery(app, tok));
}

/** How many query tokens hit the app's title — search relevance. */
function titleTokenHits(app: AppDef, tokens: string[]): number {
  const title = appTitle(app).toLowerCase();
  const raw = app.title.toLowerCase();
  return tokens.filter((tok) => title.includes(tok) || raw.includes(tok)).length;
}

/**
 * Full relevance score for search ordering: a title hit counts far
 * more than a description hit, but description hits now break the
 * tie between apps whose titles match equally — previously those
 * fell straight back to name order even when one app's description
 * matched every remaining query word and the other's matched none.
 */
function relevanceScore(app: AppDef, tokens: string[]): number {
  const desc = appDescription(app).toLowerCase();
  const descHits = tokens.filter((tok) => desc.includes(tok)).length;
  return titleTokenHits(app, tokens) * 10 + descHits;
}

/**
 * Size ordering: biggest measured app first. Apps whose size was
 * never measured (appSizeOf === undefined) sort AFTER every measured
 * app instead of being treated as 0 bytes — 0 is a real measured
 * value here (OS-bundled apps) and unmeasured apps used to bury
 * themselves among them. Ties fall back to name order.
 */
function compareBySize(a: AppDef, b: AppDef, sizeOf: (id: string) => number | undefined): number {
  const sa = sizeOf(a.id);
  const sb = sizeOf(b.id);
  if (sa === undefined && sb === undefined) return appTitle(a).localeCompare(appTitle(b), "ja");
  if (sa === undefined) return 1;
  if (sb === undefined) return -1;
  return sb - sa || appTitle(a).localeCompare(appTitle(b), "ja");
}

/** Human-readable form of a REAL measured byte size. */
function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

/**
 * App Store: the catalog of every app that ships with Web OS, organised by
 * genre. Installing adds the app to the desktop and Start menu; uninstalling
 * removes it (its data in localStorage is left untouched, so reinstalling
 * brings your notes/settings back).
 *
 * Updates (2026-11-26): apps carry versions (apps/appVersions.ts). The
 * store compares the newest known version (build manifest, polled by
 * lib/appUpdates) with the version recorded at install time and offers
 * an update in place. Each app's update mode is auto (default — the
 * update applies by itself, in-tab, no reload) or manual (the update
 * waits here until the user taps 更新）. The 「新機能」 section at the
 * top shows the What's New notes of recent builds (dismissible).
 */
export default function AppStoreApp() {
  const wm = useWindowManager();
  const { installed, isInstalled, installedVersion, uninstall } = useInstalledApps();
  // Developer mode surfaces the hidden apps in the catalogue too
  // (lib/supporterRewards bypass, 2026-12-15); normal mode keeps
  // the public catalogue exactly as before.
  const devMode = useDevMode();
  const catalogue = useMemo(
    () => (devMode ? [...APPS, ...HIDDEN_APPS] : APPS),
    [devMode],
  );
  const flow = useInstallFlow();
  const bulk = useBulkDownload();
  const storageInfo = useStoragePersistInfo();
  const updates = useAppUpdates();
  const online = useOnlineStatus();
  const bg = useBgDownload();
  // A query handed over from the taskbar search ("App Store で探す")
  // pre-fills the search once, on mount.
  const [query, setQuery] = useState(() => takePendingStoreQuery() ?? "");
  const [tab, setTab] = useState<"all" | "installed">("all");
  // Chromebook mode (2026-12-02): the store renders as a Google
  // Play-style store (see the cbMode branch at the bottom). The mode
  // flag only switches the presentation — all install/update logic
  // above is shared with the normal store.
  const cbMode = useChromebookMode();
  // Per-OS store dresses (2026-12-09): the store now wears each
  // shell theme's real store layout (apps/StoreDress.tsx) — App
  // Store on iPhone / iPad / Mac, Microsoft Store on Windows,
  // Google Play on ChromeOS / Android, App Center on Ubuntu. All
  // state and install/update logic stays here; the dresses only
  // present it. Chromebook mode forces the Play dress like before.
  const osSettings = useOsSettings();
  const storeTheme = shellThemeOf(osSettings);
  const { active: activeUser } = useUsers();
  const [genre, setGenre] = useState<string>("all");
  // App detail page (dresses): the app whose full page is open.
  // A pending store-detail intent (AI concierge routing an
  // uninstalled app here) opens that app's page on mount.
  const [detailId, setDetailId] = useState<string | null>(() => takePendingStoreDetail());
  // B09 additions — new keys only: webos.appstore.*
  const [favorites, setFavorites] = useState<string[]>(() => {
    try { const p = JSON.parse(localStorage.getItem("webos.appstore.favorites") ?? "[]") as string[]; return Array.isArray(p) ? p : []; } catch { return []; }
  });
  const [recent, setRecent] = useState<string[]>(() => {
    try { const p = JSON.parse(localStorage.getItem("webos.appstore.recent") ?? "[]") as string[]; return Array.isArray(p) ? p : []; } catch { return []; }
  });
  const [searchLog, setSearchLog] = useState<string[]>(() => {
    try { const p = JSON.parse(localStorage.getItem("webos.appstore.searchlog") ?? "[]") as string[]; return Array.isArray(p) ? p : []; } catch { return []; }
  });
  // Sort / density survive reopening the store, like favorites do.
  const [sort, setSort] = useState<"name" | "genre" | "size" | "version">(() => {
    try {
      const p = localStorage.getItem("webos.appstore.sort");
      return p === "genre" || p === "size" || p === "version" ? p : "name";
    } catch { return "name"; }
  });
  const [density, setDensity] = useState<"grid" | "list">(() => {
    try { return localStorage.getItem("webos.appstore.density") === "list" ? "list" : "grid"; } catch { return "grid"; }
  });
  const [favOnly, setFavOnly] = useState(false);
  const [updOnly, setUpdOnly] = useState(false);
  const [notInstalledOnly, setNotInstalledOnly] = useState(false);
  const [lucky, setLucky] = useState<AppDef | null>(null);
  // Offline-ready apps (lib/offlineReady): badge + count only for
  // apps whose code is provably stored on this device.
  const offlineReady = useOfflineReady(installed, updates.manifest?.buildId ?? null);
  // Result of the most recent uninstall, shown in-store (with the
  // freed size when it was really measured) and via OS notification.
  const [lastRemoved, setLastRemoved] = useState<{ title: string; bytes: number | null } | null>(null);

  const handleUninstall = (app: AppDef) => {
    // Capture the measured size BEFORE the ledger entry goes away.
    const size = updates.appSizeOf(app.id);
    const freed = size !== undefined && size > 0 ? size : null;
    uninstall(app.id);
    const title = appTitle(app);
    setLastRemoved({ title, bytes: freed });
    postNotification(
      "App Store",
      t("{app} を削除しました", { app: title }),
      freed !== null
        ? t("約{size}を解放しました", { size: formatBytes(freed) })
        : t("アンインストールしてもアプリのデータ（メモ・設定など）は消えません。再インストールすれば元に戻ります。"),
    );
  };

  const openSettings = () => {
    const settingsApp = APPS.find((a) => a.id === "settings");
    if (settingsApp) wm.openWindow(settingsApp.id, appTitle(settingsApp), settingsApp.icon);
  };

  useEffect(() => {
    try { localStorage.setItem("webos.appstore.favorites", JSON.stringify(favorites)); } catch { /* ignore */ }
  }, [favorites]);
  useEffect(() => {
    try { localStorage.setItem("webos.appstore.recent", JSON.stringify(recent.slice(0, 12))); } catch { /* ignore */ }
  }, [recent]);
  useEffect(() => {
    try { localStorage.setItem("webos.appstore.searchlog", JSON.stringify(searchLog.slice(0, 10))); } catch { /* ignore */ }
  }, [searchLog]);
  useEffect(() => {
    try { localStorage.setItem("webos.appstore.sort", sort); } catch { /* ignore */ }
  }, [sort]);
  useEffect(() => {
    try { localStorage.setItem("webos.appstore.density", density); } catch { /* ignore */ }
  }, [density]);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const timer = setTimeout(() => setSearchLog((l) => [q, ...l.filter((x) => x !== q)]), 1200);
    return () => clearTimeout(timer);
  }, [query]);

  const toggleFav = (id: string) =>
    setFavorites((f) => (f.includes(id) ? f.filter((x) => x !== id) : [id, ...f]));
  const recordRecent = (id: string) => setRecent((r) => [id, ...r.filter((x) => x !== id)]);

  const dailyPick = useMemo(() => {
    const pool = catalogue.filter((a) => a.id !== "appstore" && !installed.includes(a.id));
    if (pool.length === 0) return null;
    const day = Math.floor(Date.now() / 86400000);
    return pool[day % pool.length];
  }, [installed, catalogue]);

  const installedBytes = useMemo(
    () => installed.reduce((n, id) => n + (updates.appSizeOf(id) ?? 0), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [installed, updates.manifest],
  );

  // A newer OS build exists on the server but this device has not
  // background-downloaded it yet. lib/updatePrompt normally fetches
  // it automatically while online; this banner + button remain as
  // the manual fallback when the auto-fetch failed or has not run.
  const serverBuild = updates.manifest?.buildId ?? null;
  const runningBuild = updates.runningBuildId();
  const buildPendingDownload =
    !!serverBuild &&
    !!runningBuild &&
    serverBuild !== runningBuild &&
    downloadedBuildId() !== serverBuild &&
    !(bg.buildId === serverBuild && bg.status === "done");
  const buildDownloading = bg.status === "downloading" && bg.buildId === serverBuild;

  const hasUpdate = (app: AppDef): boolean =>
    isInstalled(app.id) &&
    compareVersions(updates.latestVersionOf(app.id), installedVersion(app.id)) > 0;

  const updatable = useMemo(
    () => catalogue.filter((app) => app.id !== "appstore" && hasUpdate(app)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [installed, updates.manifest, flow.states, catalogue],
  );

  const updateAll = () => {
    for (const app of updatable) {
      if (!flow.states.has(app.id)) startInstall(app.id, updates.latestVersionOf(app.id));
    }
  };

  // Bulk download (2026-12-15): every catalogue app not installed
  // yet. The run itself lives in lib/bulkDownload (same warm +
  // install route as a single install); here we only compute the
  // queue, its measured total size, and the storage caution.
  const bulkTargets = useMemo(
    () => catalogue.filter((app) => app.id !== "appstore" && !installed.includes(app.id)),
    [catalogue, installed],
  );
  const notInstalledBytes = useMemo(() => {
    let sum = 0;
    let any = false;
    for (const app of bulkTargets) {
      const s = updates.appSizeOf(app.id);
      if (s !== undefined) {
        sum += s;
        any = true;
      }
    }
    return any ? sum : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bulkTargets, updates.manifest]);
  const bulkCaution = useMemo(() => {
    if (bulkTargets.length === 0) return null;
    const { usage, quota } = storageInfo;
    if (notInstalledBytes !== null && usage !== null && quota !== null) {
      const free = quota - usage;
      if (notInstalledBytes > free) {
        return t("空き容量が不足する可能性があります（目安：必要な容量 約{need}／空き 約{free}）。入らなかった分は結果に表示されます。", {
          need: formatBytes(notInstalledBytes),
          free: formatBytes(Math.max(0, free)),
        });
      }
    }
    if (isStorageLow(storageInfo)) {
      return t("空き容量が少なくなっています。入らなかった分は結果に表示されます。");
    }
    return null;
  }, [bulkTargets.length, notInstalledBytes, storageInfo]);

  // Base list after the tab + search filters (genre filter applied later so
  // the genre chips can show per-genre counts for the current view).
  const base = useMemo(() => {
    return catalogue.filter((app) => app.id !== "appstore")
      .filter((app) => tab === "all" || installed.includes(app.id))
      .filter((app) => appMatchesStoreQuery(app, query));
  }, [query, tab, installed, catalogue]);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const app of base) m.set(genreOf(app.id), (m.get(genreOf(app.id)) ?? 0) + 1);
    return m;
  }, [base]);

  const visibleGenres = useMemo(
    () => GENRES.filter((g) => (counts.get(g.id) ?? 0) > 0),
    [counts],
  );

  const adjusted = useMemo(() => {
    let list = base
      .filter((app) => !favOnly || favorites.includes(app.id))
      .filter((app) => !updOnly || hasUpdate(app))
      .filter((app) => !notInstalledOnly || !installed.includes(app.id));
    const tokens = queryTokens(query);
    list = [...list].sort((a, b) => {
      // While searching (default name sort), the most relevant apps
      // come first (title hits, then description hits); ties fall
      // back to name order.
      if (tokens.length > 0 && sort === "name") {
        const d = relevanceScore(b, tokens) - relevanceScore(a, tokens);
        if (d !== 0) return d;
      }
      if (sort === "size") return compareBySize(a, b, (id) => updates.appSizeOf(id));
      if (sort === "version") return compareVersions(b.version, a.version);
      if (sort === "genre") return genreOf(a.id).localeCompare(genreOf(b.id)) || appTitle(a).localeCompare(appTitle(b), "ja");
      return appTitle(a).localeCompare(appTitle(b), "ja");
    });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, query, favOnly, updOnly, notInstalledOnly, favorites, sort, installed, updates.manifest]);

  const sections = useMemo(() => {
    if (genre !== "all") {
      const items = adjusted.filter((app) => genreOf(app.id) === genre);
      return items.length ? [{ def: genreDef(genre), items }] : [];
    }
    return visibleGenres
      .map((def) => ({ def, items: adjusted.filter((app) => genreOf(app.id) === def.id) }))
      .filter((s) => s.items.length > 0);
  }, [adjusted, genre, visibleGenres]);

  const totalShown = sections.reduce((n, s) => n + s.items.length, 0);

  // Dress catalogue: the same search + utility filters + sort as
  // `adjusted`, but without the tab / genre-chip filters — each
  // dress groups and pages the list in its own store's way.
  const dressApps = useMemo(() => {
    let list = catalogue.filter((app) => app.id !== "appstore")
      .filter((app) => appMatchesStoreQuery(app, query))
      .filter((app) => !favOnly || favorites.includes(app.id))
      .filter((app) => !updOnly || hasUpdate(app))
      .filter((app) => !notInstalledOnly || !installed.includes(app.id));
    const tokens = queryTokens(query);
    list = [...list].sort((a, b) => {
      if (tokens.length > 0 && sort === "name") {
        const d = relevanceScore(b, tokens) - relevanceScore(a, tokens);
        if (d !== 0) return d;
      }
      if (sort === "size") return compareBySize(a, b, (id) => updates.appSizeOf(id));
      if (sort === "version") return compareVersions(b.version, a.version);
      if (sort === "genre") return genreOf(a.id).localeCompare(genreOf(b.id)) || appTitle(a).localeCompare(appTitle(b), "ja");
      return appTitle(a).localeCompare(appTitle(b), "ja");
    });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, favOnly, updOnly, notInstalledOnly, favorites, sort, installed, updates.manifest, catalogue]);

  const detailApp = detailId ? (catalogue.find((a) => a.id === detailId) ?? null) : null;

  const storeModel: StoreModel = {
    brandName: (() => {
      const self = APPS.find((a) => a.id === "appstore");
      return self ? appTitle(self) : "App Store";
    })(),
    query,
    setQuery,
    online,
    apps: dressApps,
    dailyPick,
    updatable,
    installedIds: installed,
    totalApps: catalogue.length,
    isInstalled,
    installedVersion,
    hasUpdate,
    latestVersion: (id) => updates.latestVersionOf(id),
    sizeOf: (id) => updates.appSizeOf(id),
    modeOf: (id) => updates.modeOf(id),
    offlineReady,
    flowState: (id) => flow.states.get(id),
    favorites,
    recent,
    searchLog,
    installedBytes,
    favOnly,
    setFavOnly,
    updOnly,
    setUpdOnly,
    notInstalledOnly,
    setNotInstalledOnly,
    sort,
    setSort,
    install: (app) => startInstall(app.id),
    updateApp: (app) => startInstall(app.id, updates.latestVersionOf(app.id)),
    openApp: (app) => {
      recordRecent(app.id);
      wm.openWindow(app.id, appTitle(app), app.icon);
    },
    uninstallApp: (app) => {
      handleUninstall(app);
      setDetailId((d) => (d === app.id ? null : d));
    },
    cancelInstallApp: (app) => cancelInstall(app.id),
    updateAll,
    bulk,
    titleOf: (id) => {
      const a = catalogue.find((x) => x.id === id) ?? APPS.find((x) => x.id === id);
      return a ? appTitle(a) : id;
    },
    notInstalledCount: bulkTargets.length,
    notInstalledBytes,
    bulkCaution,
    startBulkDownload: () => {
      startBulkDownload(bulkTargets.map((a) => a.id));
    },
    cancelBulkDownload,
    retryBulkFailed: () => {
      startBulkDownload(bulk.failed.map((f) => f.id));
    },
    dismissBulk: dismissBulkDownload,
    toggleFav,
    toggleMode: (app) => updates.setMode(app.id, updates.modeOf(app.id) === "auto" ? "manual" : "auto"),
    detailApp,
    openDetail: (app) => setDetailId(app.id),
    closeDetail: () => setDetailId(null),
    buildPendingDownload,
    buildDownloading,
    bgDone: bg.done,
    bgTotal: bg.total,
    downloadBuild: () => {
      if (updates.manifest) void downloadBuildInBackground(updates.manifest);
    },
    lastRemoved,
    clearLastRemoved: () => setLastRemoved(null),
    offlineSaveHint: installed.length > 0 && offlineReady.size < installed.length,
    openSettings,
    userName: activeUser.name,
    userIcon: activeUser.icon,
  };

  const dressKind = cbMode
    ? "play"
    : storeTheme === "iphone"
      ? "ios"
      : storeTheme === "ios"
        ? "ipad"
        : storeTheme === "macos"
          ? "mac"
          : storeTheme === "win10" || storeTheme === "win11"
            ? "ms"
            : storeTheme === "ubuntu"
              ? "ubuntu"
              : "play";

  const renderCard = (app: AppDef) => {
    const has = isInstalled(app.id);
    const pinned = PINNED_APPS.includes(app.id);
    const g = genreDef(genreOf(app.id));
    const st = flow.states.get(app.id);
    const upd = hasUpdate(app);
    const latest = updates.latestVersionOf(app.id);
    const mode = updates.modeOf(app.id);
    return (
      <li
        key={app.id}
        className="flex gap-3 rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/5 transition hover:bg-white/[0.07]"
      >
        <AppIcon appId={app.id} size={48} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-baseline gap-2">
            <button
              onClick={() => toggleFav(app.id)}
              className={`shrink-0 rounded-full px-1 text-sm ${favorites.includes(app.id) ? "text-amber-300" : "text-slate-600 hover:text-amber-200"}`}
              title={favorites.includes(app.id) ? t("お気に入りから外す") : t("お気に入りに追加")}
              aria-label={t("お気に入り")}
            >
              {<LucideGlyph name="star" size={16} color={favorites.includes(app.id) ? "#f59e0b" : "#94a3b8"} />}
            </button>
            <span className="truncate text-sm font-medium">{appTitle(app)}</span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/5 px-2 py-px text-xs text-slate-500 dark:text-slate-400">
              <GenreIcon genreId={g.id} size={11} /> {t(g.label)}
            </span>
            <span className="shrink-0 text-xs tabular-nums text-slate-500">
              v{has ? installedVersion(app.id) : app.version}
            </span>
            {(() => {
              const size = updates.appSizeOf(app.id);
              if (size === undefined) return null;
              return (
                <span
                  className="shrink-0 text-xs tabular-nums text-slate-500"
                  title={t("ビルド時に実測した、このアプリの実際の容量です")}
                >
                  {size === 0 ? t("OS同梱") : formatBytes(size)}
                </span>
              );
            })()}
            {upd && (
              <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-px text-xs font-semibold text-amber-300">
                {t("更新 v")}{latest} {t("あり")}</span>
            )}
            {has && offlineReady.has(app.id) && (
              <span
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sky-500/20 px-2 py-px text-xs font-semibold text-sky-300"
                title={t("このアプリのコードは端末に保存済みで、オフラインでも開けます")}
              >
                <LucideGlyph name="hard-drive" size={12} /> {t("保存済み")}</span>
            )}
          </span>
          <span className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-slate-300">
            {appDescription(app)}
          </span>
          <span className="mt-2 flex flex-wrap items-center gap-1.5">
            {st ? (
              st.phase === "downloading" ? (
                <span className="flex w-full max-w-64 items-center gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block h-1.5 overflow-hidden rounded-full bg-white/10">
                      <span
                        className="block h-full rounded-full bg-sky-500 transition-[width] duration-100"
                        style={{ width: `${Math.round(st.progress * 100)}%` }}
                      />
                    </span>
                    <span className="mt-1 block text-xs tabular-nums text-slate-400">
                      {st.sizeMB > 0
                        ? t("{doneMB} MB / {sizeMB} MB ・ {percent}%", { "doneMB": (st.progress * st.sizeMB).toFixed(2), "sizeMB": st.sizeMB.toFixed(2), "percent": Math.round(st.progress * 100) })
                        : `${Math.round(st.progress * 100)}%`}
                    </span>
                  </span>
                  <button
                    onClick={() => cancelInstall(app.id)}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs text-slate-600 dark:text-slate-300 hover:bg-white/20"
                    title={t("キャンセル")}
                    aria-label={t("ダウンロードをキャンセル")}
                  >
                    <LucideGlyph name="x" size={14} />
                  </button>
                </span>
              ) : (
                <span className="flex items-center gap-2 text-xs text-slate-300">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-sky-400" />
                  {t("インストール中…")}</span>
              )
            ) : has ? (
              <>
                {upd && (
                  <button
                    onClick={() => startInstall(app.id, latest)}
                    disabled={!online}
                    title={online ? undefined : t("オフラインでは更新できません")}
                    className="rounded-full bg-amber-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {t("更新")}</button>
                )}
                <button
                  onClick={() => { recordRecent(app.id); wm.openWindow(app.id, appTitle(app), app.icon); }}
                  className="rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-sky-300 hover:bg-white/20"
                >
                  {t("開く")}</button>
                <button
                  onClick={() => handleUninstall(app)}
                  disabled={pinned}
                  className="rounded-full bg-white/5 px-3.5 py-1.5 text-xs text-red-300 hover:bg-red-500/20 disabled:opacity-40"
                  title={pinned ? t("このアプリは削除できません") : t("アンインストール")}
                >
                  {t("削除")}</button>
                <button
                  onClick={() => updates.setMode(app.id, mode === "auto" ? "manual" : "auto")}
                  className={`ml-auto rounded-full px-2.5 py-2 text-xs ${
                    mode === "auto" ? "text-sky-300 hover:bg-white/10" : "text-amber-300 hover:bg-white/10"
                  }`}
                  title={
                    mode === "auto"
                      ? t("自動更新：オン（更新は裏で静かに当たります）。タップで手動に切替")
                      : t("手動更新：更新はここに残り、押した時だけ当たります。タップで自動に切替")
                  }
                >
                  {mode === "auto" ? <I18nText jp={"自動更新"} /> : <I18nText jp={"手動更新"} />}
                </button>
              </>
            ) : (
              <button
                onClick={() => startInstall(app.id)}
                disabled={!online}
                title={online ? undefined : t("オフラインではインストールできません")}
                className="rounded-full bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {t("入手")}</button>
            )}
          </span>
        </span>
      </li>
    );
  };

  /* ---------- per-OS store dresses (2026-12-09) ---------- */
  if (dressKind === "ios") return <IosStore m={storeModel} />;
  if (dressKind === "ipad") return <IpadStore m={storeModel} />;
  if (dressKind === "mac") return <MacStore m={storeModel} />;
  if (dressKind === "ms") return <MsStore m={storeModel} />;
  if (dressKind === "ubuntu") return <UbuntuStore m={storeModel} />;
  if (dressKind === "play") {
    return <PlayStore m={storeModel} wide={storeTheme !== "android" || cbMode} />;
  }

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100">
      <div className="border-b border-white/10 px-4 pb-3 pt-4">
        <div className="flex items-center gap-2 phone-wrap">
          <AppIcon appId="appstore" size={30} />
          <h1 className="text-lg font-semibold">App Store</h1>
          <span className="ml-auto text-xs text-slate-400">
            {installed.length} {t("個インストール済み / 全")}{APPS.length} {t("アプリ")}</span>
        </div>
        <div className="mt-3 flex items-center gap-2 phone-stack">
          <label htmlFor="appstore-search" className="shrink-0 text-xs font-medium text-slate-300">
            {t("アプリ検索")}</label>
          <input
            id="appstore-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              // Esc clears the search in place instead of making the
              // user reach for the ✕ button (or select-all + delete).
              if (e.key === "Escape" && query) {
                e.preventDefault();
                setQuery("");
              }
            }}
            placeholder={t("アプリを検索…")}
            aria-label={t("アプリを検索")}
            className="min-w-0 flex-1 rounded-full bg-slate-100 px-4 py-2 text-sm text-slate-800 outline-none ring-sky-500 placeholder:text-slate-500 focus:ring-2 dark:bg-slate-800 dark:text-slate-100"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700"
              aria-label={t("検索をクリア")}
              title={t("検索をクリア")}
            >
              <LucideGlyph name="x" size={14} />
            </button>
          )}
          <div className="flex shrink-0 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 text-xs">
            <button
              onClick={() => setTab("all")}
              className={`px-3 py-2 ${tab === "all" ? "bg-sky-600 text-white" : "text-slate-300"}`}
            >
              {t("すべて")}</button>
            <button
              onClick={() => setTab("installed")}
              className={`px-3 py-2 ${tab === "installed" ? "bg-sky-600 text-white" : "text-slate-300"}`}
            >
              {t("インストール済み")}</button>
          </div>
        </div>
        {updatable.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2 ring-1 ring-amber-500/30">
            <span className="text-xs font-semibold text-amber-200">
              {<I18nText jp={"更新が"} />}{updatable.length} {t("件あります")}</span>
            <span className="text-xs text-amber-200/70">
              {updatable.map((a) => appTitle(a)).join("、")}
            </span>
            <button
              onClick={updateAll}
              disabled={!online}
              title={online ? undefined : t("オフラインでは更新できません")}
              className="ml-auto shrink-0 rounded-full bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t("すべて更新")}</button>
          </div>
        )}
        {!online && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-slate-500/10 px-3 py-2 ring-1 ring-slate-400/30">
            <span className="text-xs font-semibold text-slate-200">
              {<I18nText jp={"オフラインです"} />}</span>
            <span className="text-xs text-slate-400">
              {t("アプリのインストール・更新はオンラインでお試しください。インストール済みのアプリはそのまま使えます。")}</span>
          </div>
        )}
        {buildPendingDownload && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-sky-500/10 px-3 py-2 ring-1 ring-sky-500/30">
            <span className="text-xs font-semibold text-sky-200">
              {<I18nText jp={"新しいバージョンの Web OS があります"} />}</span>
            <span className="text-xs text-sky-200/70">
              {buildDownloading
                ? t("ダウンロード中… {bg.done} / {bg.total} ファイル", { "bg.done": bg.done, "bg.total": bg.total })
                : t("アップデートはオンライン時に自動でバックグラウンド取得されます。再起動すると反映します（オフラインでも使えるようになります）")}
            </span>
            <button
              onClick={() => updates.manifest && void downloadBuildInBackground(updates.manifest)}
              disabled={!online || buildDownloading}
              className="ml-auto shrink-0 rounded-full bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t("バックグラウンドでダウンロード")}</button>
          </div>
        )}
        {lastRemoved && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2 ring-1 ring-white/10">
            <span className="text-xs font-semibold text-slate-200">
              {t("{app} を削除しました", { app: lastRemoved.title })}
              {lastRemoved.bytes !== null && (
                <span className="text-emerald-300">（{t("約{size}を解放しました", { size: formatBytes(lastRemoved.bytes) })}）</span>
              )}
            </span>
            <button
              onClick={() => setLastRemoved(null)}
              className="ml-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs text-slate-600 dark:text-slate-300 hover:bg-white/20"
              title={t("閉じる")}
              aria-label={t("閉じる")}
            >
              <LucideGlyph name="x" size={14} />
            </button>
          </div>
        )}
        {installed.length > 0 && offlineReady.size < installed.length && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-2 ring-1 ring-emerald-500/30">
            <span className="text-xs font-semibold text-emerald-200">
              {t("オフラインで使うための保存")}</span>
            <span className="text-xs text-emerald-200/70">
              {t("全アプリをまとめてオフライン保存したい場合は、設定の「オフラインで使うための保存」から行えます。")}</span>
            <button
              onClick={openSettings}
              className="ml-auto shrink-0 rounded-full bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              {t("設定を開く")}</button>
          </div>
        )}
        {/* genre filter chips */}
        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            onClick={() => setGenre("all")}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ${
              genre === "all" ? "bg-sky-600 text-white" : "bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-white/10"
            }`}
          >
            {t("すべて")}<span className="opacity-70">{base.length}</span>
          </button>
          {visibleGenres.map((g) => (
            <button
              key={g.id}
              onClick={() => setGenre(genre === g.id ? "all" : g.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
                genre === g.id ? "bg-sky-600 text-white" : "bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-white/10"
              }`}
            >
              <GenreIcon genreId={g.id} size={13} /> {t(g.label)}{" "}
              <span className="opacity-70">{counts.get(g.id)}</span>
            </button>
          ))}
        </div>

        {/* B09: store utility bar — sort / density / filters / picks / stats */}
        <div className="mt-3 rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/10">
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="flex items-center gap-1 text-xs text-slate-400">
              {t("並び替え")}<select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-800 dark:text-slate-100 outline-none focus-visible:ring-2 focus-visible:ring-sky-500">
                <option value="name">{t("名前順")}</option>
                <option value="genre">{t("ジャンル順")}</option>
                <option value="size">{t("容量が大きい順")}</option>
                <option value="version">{t("バージョン順")}</option>
              </select>
            </label>
            <div className="flex overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 text-xs">
              <button onClick={() => setDensity("grid")} className={`px-2.5 py-1.5 ${density === "grid" ? "bg-sky-600 text-white" : "text-slate-300"}`}>{t("グリッド")}</button>
              <button onClick={() => setDensity("list")} className={`px-2.5 py-1.5 ${density === "list" ? "bg-sky-600 text-white" : "text-slate-300"}`}>{t("リスト")}</button>
            </div>
            <button onClick={() => setFavOnly((v) => !v)} className={`rounded-full px-3 py-1.5 text-xs font-medium ${favOnly ? "bg-amber-500 text-slate-950" : "bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-white/10"}`}>{<I18nText jp={"お気に入りのみ"} />}（{favorites.length}）</button>
            <button onClick={() => setUpdOnly((v) => !v)} className={`rounded-full px-3 py-1.5 text-xs font-medium ${updOnly ? "bg-amber-500 text-slate-950" : "bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-white/10"}`}>{t("更新ありのみ")}</button>
            <button onClick={() => setNotInstalledOnly((v) => !v)} className={`rounded-full px-3 py-1.5 text-xs font-medium ${notInstalledOnly ? "bg-sky-600 text-white" : "bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-white/10"}`}>{t("未入手のみ")}</button>
            <button onClick={() => {
              const pool = APPS.filter((a) => a.id !== "appstore" && !installed.includes(a.id));
              setLucky(pool.length ? pool[Math.floor(Math.random() * pool.length)] : null);
            }} className="rounded-full bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500">{<I18nText jp={"ランダムで1本選ぶ"} />}</button>
            <button onClick={() => {
              const text = installed.map((id) => { const a = APPS.find((x) => x.id === id); return a ? `${appTitle(a)}（${id}）v${installedVersion(id)}` : id; }).join("\n");
              void navigator.clipboard?.writeText(text);
            }} className="rounded-full bg-white/5 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-white/10">{t("入手済み一覧をコピー")}</button>
            <button onClick={() => {
              const text = installed.map((id) => { const a = APPS.find((x) => x.id === id); return a ? `${appTitle(a)}（${id}）v${installedVersion(id)}` : id; }).join("\n");
              const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
              const a = document.createElement("a");
              a.href = url;
              a.download = "webos-installed-apps.txt";
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 4000);
            }} className="rounded-full bg-white/5 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-white/10">{t("入手済み一覧を保存")}</button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-slate-400">
            {(query.trim() || favOnly || updOnly || notInstalledOnly || genre !== "all" || tab !== "all") && (
              <span className="rounded-full bg-violet-500/15 px-2.5 py-1 text-violet-200">{totalShown} {t("個")}</span>
            )}
            <span className="rounded-full bg-white/5 px-2.5 py-1">{t("入手済み合計容量（実測）")}: {installedBytes > 0 ? formatBytes(installedBytes) : t("未計測")}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-1 text-sky-200"><LucideGlyph name="hard-drive" size={12} /> {t("保存済み")}: {offlineReady.size} / {installed.length}</span>
            <span className="rounded-full bg-white/5 px-2.5 py-1">{t("入手率")}: {APPS.length > 0 ? Math.round((installed.length / APPS.length) * 100) : 0}%</span>
            {dailyPick && (
              <span className="rounded-full bg-sky-500/15 px-2.5 py-1 text-sky-200">
                {t("今日のおすすめ")}: {appTitle(dailyPick)}
                <button onClick={() => startInstall(dailyPick.id)} disabled={!online} className="ml-2 inline-flex min-h-10 items-center rounded-full bg-sky-600 px-3 py-2 font-semibold text-white disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-sky-300">{t("入手")}</button>
              </span>
            )}
            {lucky && (
              <span className="rounded-full bg-violet-500/15 px-2.5 py-1 text-violet-200">
                {t("ランダム選出")}: {appTitle(lucky)}
                <button onClick={() => startInstall(lucky.id)} disabled={!online} className="ml-2 inline-flex min-h-10 items-center rounded-full bg-violet-600 px-3 py-2 font-semibold text-white disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-violet-300">{t("入手")}</button>
              </span>
            )}
          </div>
          {recent.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500">{t("最近開いたアプリ")}</span>
              {recent.slice(0, 8).map((id) => {
                const a = APPS.find((x) => x.id === id);
                if (!a) return null;
                return (
                  <button key={id} onClick={() => wm.openWindow(a.id, appTitle(a), a.icon)} className="rounded-full bg-white/5 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-white/10">
                    {appTitle(a)}</button>
                );
              })}
              <button onClick={() => setRecent([])} className="rounded-full px-2 py-1 text-xs text-slate-500 hover:bg-white/10">{t("履歴を消す")}</button>
            </div>
          )}
          {searchLog.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500">{t("最近の検索")}</span>
              {searchLog.slice(0, 8).map((q) => (
                <button key={q} onClick={() => setQuery(q)} className="rounded-full bg-white/5 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-white/10">{q}</button>
              ))}
              <button onClick={() => setSearchLog([])} className="rounded-full px-2 py-1 text-xs text-slate-500 hover:bg-white/10">{t("検索履歴を消す")}</button>
            </div>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {/* While searching, the What's New section hides so the
            results are never buried under the update history
            (audit 2026-11-27). */}
        {!query.trim() && (updates.whatsNew.length > 0 || updates.history.some((m) => m.whatsnew)) && (
          <section className="mb-5">
            <h2 className="mb-2 flex items-center gap-2 px-0.5 text-sm font-semibold text-slate-200">
              {<I18nText jp={"新機能"} />}<button
                onClick={() => openWhatsNewWindow(wm)}
                className="ml-auto rounded-full bg-sky-600/20 px-3 py-1 text-xs font-semibold text-sky-300 ring-1 ring-sky-500/40 hover:bg-sky-600/40"
              >
                {t("大きく開く")}</button>
            </h2>
            {updates.whatsNew.length === 0 && (
              <p className="px-0.5 text-xs text-slate-500">
                {t("新しい紹介はありません。「大きく開く」から過去の新機能紹介が見られます。")}</p>
            )}
            <div className="flex flex-col gap-2">
              {updates.whatsNew.map((wn) => (
                <div key={wn.buildId} className="relative rounded-2xl bg-sky-500/10 p-3 ring-1 ring-sky-500/25">
                  <div className="flex items-baseline gap-2 pr-8">
                    <span className="text-sm font-semibold text-sky-200">{t("アップデート")}{wn.release}</span>
                  </div>
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs leading-relaxed text-slate-300">
                    {wn.notes.map((n, i) => (
                      <li key={i}>{t(n)}</li>
                    ))}
                  </ul>
                  <button
                    onClick={() => {
                      for (const id of wn.buildIds ?? [wn.buildId]) updates.dismissWhatsNew(id);
                    }}
                    className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full text-slate-500 dark:text-slate-400 hover:bg-white/10 hover:text-slate-700 dark:text-slate-200"
                    aria-label={t("新機能紹介を閉じる")}
                    title={t("閉じる")}
                  >
                    <LucideGlyph name="x" size={14} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
        {sections.map(({ def, items }) => (
          <section key={def.id} className="mb-5 last:mb-1">
            <h2 className="mb-2 flex items-center gap-2 px-0.5 text-sm font-semibold text-slate-200">
              <GenreIcon genreId={def.id} size={15} /> {t(def.label)}
              <span className="text-xs font-normal text-slate-500">{items.length} {t("個")}</span>
            </h2>
            <ul className={density === "grid" ? "grid grid-cols-1 gap-2 min-[560px]:grid-cols-2 2xl:grid-cols-3" : "grid grid-cols-1 gap-2"}>
              {items.map(renderCard)}
            </ul>
          </section>
        ))}
        {totalShown === 0 && (
          <div className="px-4 py-8 text-center">
            <p className="text-sm text-slate-500">{t("該当するアプリがありません")}</p>
            {(query.trim() || favOnly || updOnly || notInstalledOnly || genre !== "all" || tab !== "all") && (
              <button
                onClick={() => {
                  // One tap back to the full catalogue: clears the
                  // search AND every utility/genre/tab filter that
                  // could be hiding apps, instead of leaving the user
                  // to hunt down which toggle is still on.
                  setQuery("");
                  setFavOnly(false);
                  setUpdOnly(false);
                  setNotInstalledOnly(false);
                  setGenre("all");
                  setTab("all");
                }}
                className="mt-3 rounded-full bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
              >
                {query.trim() ? t("検索をクリア") : t("すべて")}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-white/10 px-4 py-2.5 text-xs leading-relaxed text-slate-400">
        {t("アンインストールしてもアプリのデータ（メモ・設定など）は消えません。再インストールすれば元に戻ります。")}</div>
    </div>
  );
}
