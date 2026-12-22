import { useMemo, useState } from "react";
import { APPS, GENRES, HIDDEN_APPS, appDescription, appTitle, genreDef, genreOf, type AppDef, type GenreDef } from "./registry";
import { PINNED_APPS } from "../lib/installedApps";
import { useRecents } from "../lib/recents";
import type { InstallPhase } from "../lib/installFlow";
import type { BulkSnapshot } from "../lib/bulkDownload";
import type { UpdateMode } from "../lib/appUpdates";
import AppIcon, { GenreIcon, LucideGlyph, NamedIcon } from "../components/AppIcon";
import { tileGradient } from "../lib/appIconData";
import { t } from "../lib/i18n";
import { I18nText } from "../components/I18nText";

/**
 * Per-OS store dresses (2026-12-09, owner feedback: "iOS のアプリ
 * ストアとか何も作り込んでない。他のも"). Until now the store wore
 * only two outfits — a Play-style dress for ChromeOS / Android and
 * one shared dark catalogue for every other theme — while the store
 * NAME already followed the OS. This module gives each shell theme
 * its real store's layout, built from the same live catalogue data
 * and the same install / update machinery (AppStoreApp owns all of
 * the state and hands it over as a StoreModel):
 *
 *   iphone     → App Store (iPhone): Today / ゲーム / App / 検索
 *                bottom tabs, big feature cards, GET pills.
 *   ios        → App Store (iPad): sidebar + wide content.
 *   macos      → Mac App Store: sidebar (発見/アーケード/作る/仕事/
 *                遊ぶ/開発/カテゴリ/アップデート) + hero + rows.
 *   win10/11   → Microsoft Store: left nav, hero, card rows.
 *   android / androidtab / chromeos → Google Play: phone wears the
 *                bottom-nav Play, tablet / ChromeOS the nav rail.
 *   ubuntu     → Ubuntu App Center: sidebar + cards, Yaru orange.
 *
 * Nothing here fabricates store data: no ratings, no screenshots,
 * no developer names — the catalogue only has titles, descriptions,
 * genres, versions and build-measured sizes, so the dresses are
 * composed from exactly those. Install / open / update / uninstall
 * are the real actions everywhere, and every dress keeps a manage /
 * library page carrying updates, the installed list and the store
 * utilities (sort, filters, recent, search history) so no existing
 * store function is lost by wearing a dress.
 */

export interface StoreSection {
  def: GenreDef;
  items: AppDef[];
}

export type StoreSort = "name" | "genre" | "size" | "version";

export interface StoreModel {
  brandName: string;
  query: string;
  setQuery: (q: string) => void;
  online: boolean;
  /** Search- and utility-filtered, sorted catalogue (no genre tab
   *  filter — dresses group it themselves). */
  apps: AppDef[];
  dailyPick: AppDef | null;
  updatable: AppDef[];
  installedIds: string[];
  totalApps: number;
  isInstalled: (id: string) => boolean;
  installedVersion: (id: string) => string;
  hasUpdate: (app: AppDef) => boolean;
  latestVersion: (id: string) => string;
  sizeOf: (id: string) => number | undefined;
  modeOf: (id: string) => UpdateMode;
  offlineReady: ReadonlySet<string>;
  flowState: (id: string) => InstallPhase | undefined;
  favorites: string[];
  recent: string[];
  searchLog: string[];
  installedBytes: number;
  favOnly: boolean;
  setFavOnly: (v: boolean) => void;
  updOnly: boolean;
  setUpdOnly: (v: boolean) => void;
  notInstalledOnly: boolean;
  setNotInstalledOnly: (v: boolean) => void;
  sort: StoreSort;
  setSort: (s: StoreSort) => void;
  install: (app: AppDef) => void;
  updateApp: (app: AppDef) => void;
  openApp: (app: AppDef) => void;
  uninstallApp: (app: AppDef) => void;
  cancelInstallApp: (app: AppDef) => void;
  updateAll: () => void;
  /** Bulk download (2026-12-15): run state from lib/bulkDownload,
   *  the not-installed queue stats, and its actions. */
  bulk: BulkSnapshot;
  titleOf: (id: string) => string;
  notInstalledCount: number;
  /** Measured total size of the not-installed apps; null when no
   *  size has been measured yet. */
  notInstalledBytes: number | null;
  /** Pre-run storage caution (Wave 7 storage figures), or null. */
  bulkCaution: string | null;
  startBulkDownload: () => void;
  cancelBulkDownload: () => void;
  retryBulkFailed: () => void;
  dismissBulk: () => void;
  toggleFav: (id: string) => void;
  toggleMode: (app: AppDef) => void;
  detailApp: AppDef | null;
  openDetail: (app: AppDef) => void;
  closeDetail: () => void;
  buildPendingDownload: boolean;
  buildDownloading: boolean;
  bgDone: number;
  bgTotal: number;
  downloadBuild: () => void;
  lastRemoved: { title: string; bytes: number | null } | null;
  clearLastRemoved: () => void;
  offlineSaveHint: boolean;
  openSettings: () => void;
  userName: string;
  userIcon: string;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

/** Group a flat app list into genre sections, in GENRES order. */
export function groupSections(apps: AppDef[]): StoreSection[] {
  return GENRES
    .map((def) => ({ def, items: apps.filter((a) => genreOf(a.id) === def.id) }))
    .filter((s) => s.items.length > 0);
}

function metaLine(m: StoreModel, app: AppDef): string {
  const size = m.sizeOf(app.id);
  const parts = [t(genreDef(genreOf(app.id)).label), `v${m.isInstalled(app.id) ? m.installedVersion(app.id) : app.version}`];
  if (size !== undefined && size > 0) parts.push(formatBytes(size));
  else if (size === 0) parts.push(t("OS同梱"));
  return parts.join(" ・ ");
}

/* ---------------- shared atoms ---------------- */

/** Circular download progress (App Store / Play row style). Tap = cancel. */
export function ProgressRing({
  progress,
  size = 30,
  color = "#0071e7",
  track = "rgba(120,120,128,0.25)",
  onCancel,
}: {
  progress: number;
  size?: number;
  color?: string;
  track?: string;
  onCancel: () => void;
}) {
  const r = (size - 4) / 2;
  const c = 2 * Math.PI * r;
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onCancel(); }}
      className="relative shrink-0 rounded-full"
      style={{ width: size, height: size }}
      title={t("キャンセル")}
      aria-label={t("ダウンロードをキャンセル")}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={2.5} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={2.5}
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - progress)}
        />
      </svg>
      <span className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-[2px]" style={{ background: color }} />
    </button>
  );
}

function Spinner({ color = "#0071e7" }: { color?: string }) {
  return (
    <span
      className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-transparent"
      style={{ borderTopColor: color, borderRightColor: color }}
    />
  );
}

export type ActionKind = "apple" | "play" | "ms" | "ubuntu";

/**
 * The one state machine every dress shares, skinned per store:
 * downloading → progress, installing → spinner, update → update
 * button, installed → open, otherwise → install/get.
 */
export function ActionButton({ m, app, kind }: { m: StoreModel; app: AppDef; kind: ActionKind }) {
  const st = m.flowState(app.id);
  const has = m.isInstalled(app.id);
  const upd = m.hasUpdate(app);
  if (st) {
    if (st.phase === "downloading") {
      if (kind === "apple") {
        return <ProgressRing progress={st.progress} onCancel={() => m.cancelInstallApp(app)} />;
      }
      return (
        <span className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <span className={`h-1.5 w-20 overflow-hidden rounded-full ${kind === "play" ? "bg-slate-200" : "bg-black/10"}`}>
            <span
              className="block h-full rounded-full transition-[width] duration-100"
              style={{ width: `${Math.round(st.progress * 100)}%`, background: kind === "play" ? "#01875f" : kind === "ubuntu" ? "#e95420" : "#0067c0" }}
            />
          </span>
          <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">{Math.round(st.progress * 100)}%</span>
          <button
            onClick={() => m.cancelInstallApp(app)}
            className="flex h-6 w-6 items-center justify-center rounded-full bg-black/5 text-xs text-slate-600 dark:text-slate-300 hover:bg-black/10"
            aria-label={t("ダウンロードをキャンセル")}
          >
            <LucideGlyph name="x" size={14} />
          </button>
        </span>
      );
    }
    return (
      <span className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <Spinner color={kind === "play" ? "#01875f" : kind === "ubuntu" ? "#e95420" : "#0071e7"} />
        {t("インストール中…")}
      </span>
    );
  }
  if (has && upd) {
    const cls =
      kind === "apple"
        ? "rounded-full bg-[#f0f0f5] dark:bg-slate-800 px-4 py-1.5 text-[13px] font-bold text-[#0071e7] hover:bg-[#e4e4ec]"
        : kind === "play"
          ? "rounded-full bg-[#01875f] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#017a55]"
          : kind === "ubuntu"
            ? "rounded-full bg-[#e95420] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#d64a1a]"
            : "rounded-md bg-[#0067c0] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#005da6]";
    return (
      <button
        onClick={(e) => { e.stopPropagation(); m.updateApp(app); }}
        disabled={!m.online}
        title={m.online ? undefined : t("オフラインでは更新できません")}
        className={`${cls} shrink-0 whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40`}
      >
        {kind === "apple" ? t("アップデート") : t("更新")}
      </button>
    );
  }
  if (has) {
    const cls =
      kind === "apple"
        ? "rounded-full px-3 py-1.5 text-[13px] font-bold text-[#0071e7] hover:bg-[#f0f0f5]"
        : kind === "play"
          ? "rounded-full px-4 py-1.5 text-xs font-semibold text-[#01875f] ring-1 ring-[#01875f]/50 hover:bg-[#01875f]/5"
          : kind === "ubuntu"
            ? "rounded-full px-4 py-1.5 text-xs font-semibold text-[#c74714] ring-1 ring-[#e95420]/50 hover:bg-[#e95420]/5"
            : "rounded-md px-4 py-1.5 text-xs font-semibold text-[#0067c0] ring-1 ring-[#0067c0]/40 hover:bg-[#0067c0]/5";
    return (
      <button onClick={(e) => { e.stopPropagation(); m.openApp(app); }} className={`${cls} shrink-0 whitespace-nowrap`}>
        {t("開く")}
      </button>
    );
  }
  const cls =
    kind === "apple"
      ? "rounded-full bg-[#f0f0f5] dark:bg-slate-800 px-5 py-1.5 text-[15px] font-bold tracking-wide text-[#0071e7] hover:bg-[#e4e4ec]"
      : kind === "play"
        ? "rounded-full bg-[#01875f] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#017a55]"
        : kind === "ubuntu"
          ? "rounded-full bg-[#e95420] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#d64a1a]"
          : "rounded-md bg-[#f0f0f0] px-4 py-1.5 text-xs font-semibold text-slate-800 ring-1 ring-black/10 hover:bg-[#e5e5e5]";
  return (
    <button
      onClick={(e) => { e.stopPropagation(); m.install(app); }}
      disabled={!m.online}
      title={m.online ? undefined : t("オフラインではインストールできません")}
      className={`${cls} shrink-0 whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40`}
    >
      {kind === "apple" ? t("入手") : kind === "ms" ? t("入手") : t("インストール")}
    </button>
  );
}

/** Avatar circle with the active user's own icon / initial. */
export function UserAvatar({ m, size = 34 }: { m: StoreModel; size?: number }) {
  const initial = (m.userName || "ユ").slice(0, 1);
  return (
    <span
      className="relative inline-flex shrink-0 select-none items-center justify-center rounded-full bg-gradient-to-br from-slate-400 to-slate-500 font-semibold text-white"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.45) }}
      title={m.userName}
      aria-label={m.userName}
    >
      {m.userIcon && m.userIcon !== "smile" ? <NamedIcon name={m.userIcon} size={Math.round(size * 0.55)} color="#ffffff" /> : initial}
      {m.updatable.length > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white ring-2 ring-white">
          {m.updatable.length}
        </span>
      )}
    </span>
  );
}

/* ---------------- rows & cards ---------------- */

/** App Store list row (Apple dresses): icon, title, subtitle, GET. */
export function AppleRow({ m, app, iconSize = 58 }: { m: StoreModel; app: AppDef; iconSize?: number }) {
  return (
    <div
      className="flex w-full cursor-pointer items-center gap-3 py-2.5 text-left"
      onClick={() => m.openDetail(app)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter") m.openDetail(app); }}
    >
      <AppIcon appId={app.id} size={iconSize} />
      <span className="flex min-w-0 flex-1 flex-col border-b border-black/[0.06] pb-2.5">
        <span className="flex items-baseline gap-2">
          <span className="truncate text-[15px] font-semibold leading-snug text-slate-900 dark:text-slate-100">{appTitle(app)}</span>
          {m.isInstalled(app.id) && m.offlineReady.has(app.id) && (
            <span className="shrink-0 rounded-full bg-sky-100 px-1.5 py-px text-[9px] font-semibold text-sky-700">{t("保存済み")}</span>
          )}
        </span>
        <span className="truncate text-[13px] text-slate-500 dark:text-slate-400">{metaLine(m, app)}</span>
        <span className="line-clamp-1 text-[13px] text-slate-400">{appDescription(app)}</span>
      </span>
      <span className="flex shrink-0 flex-col items-center gap-1">
        <ActionButton m={m} app={app} kind="apple" />
        {m.hasUpdate(app) && <span className="text-[10px] font-medium text-[#0071e7]">v{m.latestVersion(app.id)}</span>}
      </span>
    </div>
  );
}

/** Big feature card (Apple Today / Mac hero / MS hero / Ubuntu spotlight). */
export function FeatureCard({
  m,
  app,
  kind,
  kicker,
  height = "h-60",
}: {
  m: StoreModel;
  app: AppDef;
  kind: ActionKind;
  kicker?: string;
  height?: string;
}) {
  return (
    <div
      className={`relative w-full cursor-pointer overflow-hidden rounded-[24px] text-left shadow-sm ${height}`}
      style={{ background: tileGradient(app.id) }}
      onClick={() => m.openDetail(app)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter") m.openDetail(app); }}
    >
      <span className="absolute right-5 top-4 opacity-90">
        <AppIcon appId={app.id} size={92} />
      </span>
      <span className="absolute inset-x-0 bottom-0 flex flex-col gap-1 bg-gradient-to-t from-black/55 via-black/25 to-transparent p-5 pt-14">
        <span className="text-[11px] font-bold uppercase tracking-wider text-white/75">
          {kicker ?? t(genreDef(genreOf(app.id)).label)}
        </span>
        <span className="text-[22px] font-bold leading-tight text-white">{appTitle(app)}</span>
        <span className="line-clamp-2 max-w-[75%] text-[13px] leading-snug text-white/85">{appDescription(app)}</span>
        <span className="mt-2 flex items-center gap-3">
          <span className="shrink-0 whitespace-nowrap rounded-full bg-white/95 px-4 py-1.5 text-[13px] font-bold text-slate-900 shadow">
            {m.flowState(app.id)
              ? t("ダウンロード中…")
              : m.isInstalled(app.id)
                ? m.hasUpdate(app)
                  ? t("アップデートあり")
                  : t("インストール済み")
                : t("今すぐ入手")}
          </span>
          <span className="text-[11px] text-white/75">{metaLine(m, app)}</span>
        </span>
      </span>
    </div>
  );
}

/** Google Play list row (phone dress). */
export function PlayRow({ m, app }: { m: StoreModel; app: AppDef }) {
  const st = m.flowState(app.id);
  return (
    <div
      className="flex w-full cursor-pointer items-center gap-3.5 py-2 text-left"
      onClick={() => m.openDetail(app)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter") m.openDetail(app); }}
    >
      <AppIcon appId={app.id} size={52} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{appTitle(app)}</span>
        <span className="truncate text-xs text-slate-500 dark:text-slate-400">{metaLine(m, app)}</span>
        <span className="line-clamp-1 text-xs text-slate-400">{appDescription(app)}</span>
      </span>
      {st?.phase === "downloading" ? (
        <ProgressRing progress={st.progress} size={28} color="#01875f" onCancel={() => m.cancelInstallApp(app)} />
      ) : st ? (
        <Spinner color="#01875f" />
      ) : !m.isInstalled(app.id) ? (
        <button
          onClick={(e) => { e.stopPropagation(); m.install(app); }}
          disabled={!m.online}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#01875f] hover:bg-[#01875f]/10 disabled:opacity-40"
          title={t("インストール")}
          aria-label={t("インストール")}
        >
          <LucideGlyph name="circle-arrow-down" size={22} />
        </button>
      ) : m.hasUpdate(app) ? (
        <ActionButton m={m} app={app} kind="play" />
      ) : null}
    </div>
  );
}

/** Google Play card (tablet / ChromeOS horizontal rows). */
export function PlayCard({ m, app }: { m: StoreModel; app: AppDef }) {
  return (
    <div
      className="flex w-[168px] shrink-0 cursor-pointer flex-col rounded-2xl bg-white dark:bg-slate-800 p-3 shadow-sm ring-1 ring-slate-200 dark:ring-slate-700 transition hover:shadow"
      onClick={() => m.openDetail(app)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter") m.openDetail(app); }}
    >
      <AppIcon appId={app.id} size={56} />
      <span className="mt-2 line-clamp-2 min-h-10 text-sm font-medium leading-snug text-slate-900 dark:text-slate-100">{appTitle(app)}</span>
      <span className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">{metaLine(m, app)}</span>
      <span className="mt-1 line-clamp-2 min-h-8 text-[11px] leading-snug text-slate-500 dark:text-slate-400">{appDescription(app)}</span>
      <span className="mt-2">
        <ActionButton m={m} app={app} kind="play" />
      </span>
    </div>
  );
}

/** Microsoft Store card (home rows / apps & games grids). */
export function MsCard({ m, app, fluid = false }: { m: StoreModel; app: AppDef; fluid?: boolean }) {
  return (
    <div
      className={`flex ${fluid ? "w-full" : "w-[176px] shrink-0"} cursor-pointer flex-col overflow-hidden rounded-lg bg-white dark:bg-slate-800 shadow-sm ring-1 ring-black/[0.06] transition hover:shadow-md`}
      onClick={() => m.openDetail(app)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter") m.openDetail(app); }}
    >
      <span className="flex h-24 items-center justify-center" style={{ background: tileGradient(app.id) }}>
        <AppIcon appId={app.id} size={54} />
      </span>
      <span className="flex flex-1 flex-col p-3">
        <span className="line-clamp-2 min-h-9 text-[13px] font-semibold leading-snug text-slate-900 dark:text-slate-100">{appTitle(app)}</span>
        <span className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">{metaLine(m, app)}</span>
        <span className="mt-2">
          <ActionButton m={m} app={app} kind="ms" />
        </span>
      </span>
    </div>
  );
}

/** Ubuntu App Center card. */
export function UbuntuCard({ m, app }: { m: StoreModel; app: AppDef }) {
  return (
    <div
      className="flex cursor-pointer flex-wrap items-center gap-3 rounded-2xl bg-white dark:bg-slate-800 p-3.5 shadow-sm ring-1 ring-black/[0.05] transition hover:shadow"
      onClick={() => m.openDetail(app)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter") m.openDetail(app); }}
    >
      <AppIcon appId={app.id} size={48} />
      <span className="flex min-w-[7rem] flex-1 flex-col">
        <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{appTitle(app)}</span>
        <span className="truncate text-xs text-slate-500 dark:text-slate-400">{metaLine(m, app)}</span>
        <span className="line-clamp-1 text-xs text-slate-400">{appDescription(app)}</span>
      </span>
      <ActionButton m={m} app={app} kind="ubuntu" />
    </div>
  );
}

/* ---------------- notices & utilities ---------------- */

/** OS-level store notices (offline, uninstall result, OS build
 *  download, offline-save hint) — real Web OS functions that ride
 *  along in every dress so dressing up never drops them. */
/**
 * Bulk download panel (2026-12-15, owner request): install every
 * not-yet-installed catalogue app in one run. Lives at the end of
 * StoreNotices so every dress shows it. The run itself is
 * lib/bulkDownload (the single-install warm + record route, minus
 * the theatre); this panel only presents it — progress with an
 * aria-live readout, a cancel button, and an honest summary with a
 * retry-just-the-failures path.
 */
export function BulkDownloadPanel({ m }: { m: StoreModel }) {
  const b = m.bulk;
  const btn =
    "inline-flex min-h-10 shrink-0 items-center rounded-full px-4 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-40";
  if (b.running) {
    const pct = b.total > 0 ? Math.round((b.done / b.total) * 100) : 0;
    return (
      <div className="rounded-xl bg-sky-500/10 px-3 py-2.5 ring-1 ring-sky-500/30">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-2 text-xs font-semibold text-sky-800">
            <Spinner color="#0369a1" />
            {t("全アプリをダウンロード中")}
          </span>
          <span className="text-xs tabular-nums text-sky-800/80" aria-live="polite">
            {t("{done} / {total} 件完了", { done: b.done, total: b.total })}
            {b.currentId ? t(" ・ いま {app} を取得中", { app: m.titleOf(b.currentId) }) : ""}
          </span>
          <button
            onClick={m.cancelBulkDownload}
            className={`${btn} ml-auto bg-white/70 text-sky-900 ring-1 ring-sky-600/40 hover:bg-white`}
          >
            {t("キャンセル")}
          </button>
        </div>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-sky-600/15"
          role="progressbar"
          aria-label={t("全アプリダウンロードの進捗")}
          aria-valuemin={0}
          aria-valuemax={b.total}
          aria-valuenow={b.done}
        >
          <div
            className="h-full rounded-full bg-sky-600 transition-[width] duration-200"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    );
  }
  if (b.finished) {
    const failedNames = b.failed.map((f) => m.titleOf(f.id));
    const anyOffline = b.failed.some((f) => f.reason === "offline");
    return (
      <div
        className="rounded-xl bg-sky-500/10 px-3 py-2.5 ring-1 ring-sky-500/30"
        role="status"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-sky-900">
            {b.cancelled ? t("全アプリダウンロードをキャンセルしました") : t("全アプリのダウンロードが終わりました")}
          </span>
          <span className="text-xs tabular-nums text-sky-900/80">
            {t("成功 {ok} 件 ／ 失敗 {ng} 件", { ok: b.succeeded, ng: b.failed.length })}
            {b.cancelled && b.remaining > 0 ? t("（未処理 {rest} 件）", { rest: b.remaining }) : ""}
          </span>
        </div>
        {failedNames.length > 0 && (
          <p className="mt-1.5 max-h-24 overflow-y-auto text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
            {t("失敗したアプリ")}: {failedNames.join("、")}
            {anyOffline ? t("（一部は通信が切れたため失敗しました）") : ""}
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {b.failed.length > 0 && (
            <button
              onClick={m.retryBulkFailed}
              disabled={!m.online}
              title={m.online ? undefined : t("オフラインではインストールできません")}
              className={`${btn} bg-sky-600 text-white hover:bg-sky-500`}
            >
              {t("失敗した分を再試行")}
            </button>
          )}
          <button
            onClick={m.dismissBulk}
            className={`${btn} bg-white/70 text-sky-900 ring-1 ring-sky-600/40 hover:bg-white`}
          >
            {t("閉じる")}
          </button>
        </div>
      </div>
    );
  }
  if (m.notInstalledCount === 0) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-2 ring-1 ring-emerald-500/30">
        <span className="text-xs font-semibold text-emerald-800">{t("✓ すべてインストール済みです")}</span>
        <span className="text-[11px] text-emerald-800/75">
          {t("カタログのアプリはすべて入手済みです。")}
        </span>
      </div>
    );
  }
  return (
    <div className="rounded-xl bg-sky-500/10 px-3 py-2.5 ring-1 ring-sky-500/30">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-sky-900">{t("全アプリダウンロード")}</span>
        <span className="min-w-0 flex-1 text-[11px] leading-relaxed text-sky-900/75">
          {t("未インストールのアプリ {n} 件をまとめて入手します", { n: m.notInstalledCount })}
          {m.notInstalledBytes !== null && m.notInstalledBytes > 0
            ? t("（合計 約{size}）", { size: formatBytes(m.notInstalledBytes) })
            : ""}
        </span>
        <button
          onClick={m.startBulkDownload}
          disabled={!m.online}
          title={m.online ? undefined : t("オフラインではインストールできません")}
          className={`${btn} bg-sky-600 text-white hover:bg-sky-500`}
        >
          {t("全アプリダウンロード")}
        </button>
      </div>
      {m.bulkCaution && (
        <p className="mt-1.5 flex items-start gap-1 text-[11px] leading-relaxed text-amber-700"><LucideGlyph name="triangle-alert" size={12} /> {m.bulkCaution}</p>
      )}
    </div>
  );
}

export function StoreNotices({ m }: { m: StoreModel }) {
  return (
    <div className="flex flex-col gap-2">
      {!m.online && (
        <div className="rounded-xl bg-slate-500/10 px-3 py-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300 ring-1 ring-slate-400/25">
          <span className="font-semibold">{<I18nText jp={"オフラインです"} />}</span>{" "}
          {t("アプリのインストール・更新はオンラインでお試しください。インストール済みのアプリはそのまま使えます。")}
        </div>
      )}
      {m.updatable.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2 ring-1 ring-amber-500/30">
          <span className="text-xs font-semibold text-amber-700">
            {<I18nText jp={"更新が"} />}{m.updatable.length} {t("件あります")}
          </span>
          <span className="min-w-0 flex-1 truncate text-[11px] text-amber-700/80">
            {m.updatable.map((a) => appTitle(a)).join("、")}
          </span>
          <button
            onClick={m.updateAll}
            disabled={!m.online}
            className="shrink-0 rounded-full bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            {t("すべて更新")}
          </button>
        </div>
      )}
      {m.buildPendingDownload && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-sky-500/10 px-3 py-2 ring-1 ring-sky-500/30">
          <span className="text-xs font-semibold text-sky-700">{<I18nText jp={"新しいバージョンの Web OS があります"} />}</span>
          <span className="min-w-0 flex-1 text-[11px] text-sky-700/80">
            {m.buildDownloading
              ? t("ダウンロード中… {done} / {total} ファイル", { done: m.bgDone, total: m.bgTotal })
              : t("アップデートはオンライン時に自動でバックグラウンド取得されます。再起動すると反映します（オフラインでも使えるようになります）")}
          </span>
          <button
            onClick={m.downloadBuild}
            disabled={!m.online || m.buildDownloading}
            className="shrink-0 rounded-full bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            {t("バックグラウンドでダウンロード")}
          </button>
        </div>
      )}
      {m.lastRemoved && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-black/[0.04] px-3 py-2 ring-1 ring-black/10">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {t("{app} を削除しました", { app: m.lastRemoved.title })}
            {m.lastRemoved.bytes !== null && (
              <span className="text-emerald-600">（{t("約{size}を解放しました", { size: formatBytes(m.lastRemoved.bytes) })}）</span>
            )}
          </span>
          <button
            onClick={m.clearLastRemoved}
            className="ml-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-black/5 text-xs text-slate-500 dark:text-slate-400 hover:bg-black/10"
            aria-label={t("閉じる")}
          >
            <LucideGlyph name="x" size={14} />
          </button>
        </div>
      )}
      {m.offlineSaveHint && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-2 ring-1 ring-emerald-500/30">
          <span className="text-xs font-semibold text-emerald-700">{t("オフラインで使うための保存")}</span>
          <span className="min-w-0 flex-1 text-[11px] text-emerald-700/80">
            {t("全アプリをまとめてオフライン保存したい場合は、設定の「オフラインで使うための保存」から行えます。")}
          </span>
          <button
            onClick={m.openSettings}
            className="shrink-0 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            {t("設定を開く")}
          </button>
        </div>
      )}
      <BulkDownloadPanel m={m} />
      <UnusedAppsPanel m={m} />
    </div>
  );
}

/** Unused-apps cleanup (2026-12-17, owner request): installed
 *  apps that have not been launched for a while, from the real
 *  usage history (lib/recents). Never-launched installs count
 *  as unused ("未起動" — no install date is recorded anywhere,
 *  so no fake date is shown). Core apps (store / settings) and
 *  hidden apps are excluded. Uninstall goes through the store's
 *  own uninstallApp, so desktop / dock cleanup is identical to
 *  a normal uninstall. With no usage history at all, the panel
 *  says so honestly instead of listing every app as unused. */
const UNUSED_CORE_APPS = ["appstore", "settings"];
const HIDDEN_APP_IDS = new Set(HIDDEN_APPS.map((a) => a.id));

export function UnusedAppsPanel({ m }: { m: StoreModel }) {
  const recents = useRecents();
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(30);
  const [checked, setChecked] = useState<string[]>([]);
  const [confirmIds, setConfirmIds] = useState<string[] | null>(null);

  const candidates = useMemo(() => {
    if (recents.length === 0) return null;
    const lastById = new Map(recents.map((r) => [r.appId, r.last] as const));
    const now = Date.now();
    const out: { app: AppDef; last: number | null; daysSince: number }[] = [];
    for (const id of m.installedIds) {
      if (UNUSED_CORE_APPS.includes(id)) continue;
      if (PINNED_APPS.includes(id)) continue;
      if (HIDDEN_APP_IDS.has(id)) continue;
      const app = APPS.find((a) => a.id === id);
      if (!app) continue;
      const last = lastById.get(id);
      if (last === undefined) {
        out.push({ app, last: null, daysSince: Number.POSITIVE_INFINITY });
      } else {
        const d = Math.floor((now - last) / 86_400_000);
        if (d >= days) out.push({ app, last, daysSince: d });
      }
    }
    return out.sort((a, b) => (a.last ?? 0) - (b.last ?? 0));
  }, [recents, m.installedIds, days]);

  const candidateIds = candidates?.map((c) => c.app.id) ?? [];
  const effectiveChecked = checked.filter((id) => candidateIds.includes(id));

  const runUninstall = (ids: string[]) => {
    for (const id of ids) {
      const app = APPS.find((a) => a.id === id);
      if (app) m.uninstallApp(app);
    }
    setChecked([]);
    setConfirmIds(null);
  };

  return (
    <div className="rounded-xl bg-violet-500/10 px-3 py-2 ring-1 ring-violet-500/30">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-violet-700">
          {t("最近使っていないアプリ")}
        </span>
        <span className="text-[11px] text-violet-700/80">
          {candidates === null
            ? t("利用履歴がまだありません")
            : candidates.length === 0
              ? t("対象のアプリはありません")
              : t("{n} 件のアプリが候補です", { n: candidates.length })}
        </span>
        <button
          onClick={() => setOpen((v) => !v)}
          className="ml-auto shrink-0 rounded-full bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-500"
        >
          {open ? t("閉じる") : t("整理する")}
        </button>
      </div>
      {open && (
        <div className="mt-2">
          {candidates === null ? (
            <p className="text-[11px] leading-relaxed text-violet-700/80">
              {t("利用履歴がまだありません。アプリを使うと履歴がたまり、最近使っていないアプリがここに表示されます。")}
            </p>
          ) : (
            <>
              <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-violet-700/90">
                <span>{t("使っていない期間")}</span>
                {[30, 60, 90].map((d) => (
                  <button
                    key={d}
                    onClick={() => setDays(d)}
                    className={`rounded-full px-2.5 py-1 font-semibold ${
                      days === d
                        ? "bg-violet-600 text-white"
                        : "bg-violet-500/15 text-violet-700 hover:bg-violet-500/25"
                    }`}
                  >
                    {t("{d}日", { d })}
                  </button>
                ))}
                <span>{t("以上 ／ 未起動のアプリも含みます。設定とアプリストアは OS の中核のため対象外です。")}</span>
              </div>
              {candidates.length === 0 ? (
                <p className="text-[11px] text-violet-700/80">
                  {t("この期間で使っていないアプリはありません。")}
                </p>
              ) : (
                <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto pr-1">
                  {candidates.map(({ app, last, daysSince }) => (
                    <li
                      key={app.id}
                      className="flex items-center gap-2 rounded-lg bg-white/50 px-2 py-1.5"
                    >
                      <input
                        type="checkbox"
                        checked={effectiveChecked.includes(app.id)}
                        onChange={(e) =>
                          setChecked((prev) =>
                            e.target.checked
                              ? [...prev, app.id]
                              : prev.filter((x) => x !== app.id),
                          )
                        }
                        aria-label={appTitle(app)}
                        className="h-4 w-4 shrink-0 accent-violet-600"
                      />
                      <AppIcon appId={app.id} size={28} />
                      <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700 dark:text-slate-300">
                        {appTitle(app)}
                      </span>
                      <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                        {last === null
                          ? t("未起動")
                          : t("最終利用 {date}（{n}日前）", {
                              date: new Date(last).toLocaleDateString("ja-JP"),
                              n: daysSince,
                            })}
                      </span>
                      <button
                        onClick={() => setConfirmIds([app.id])}
                        className="shrink-0 rounded-full bg-red-500/15 px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-500/25"
                      >
                        {t("削除")}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {confirmIds ? (
                <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-red-500/10 px-2.5 py-2 ring-1 ring-red-500/30">
                  <span className="text-xs font-semibold text-red-700">
                    {t("{n} 件のアプリを削除します。よろしいですか？", { n: confirmIds.length })}
                  </span>
                  <button
                    onClick={() => runUninstall(confirmIds)}
                    className="rounded-full bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
                  >
                    {t("削除する")}
                  </button>
                  <button
                    onClick={() => setConfirmIds(null)}
                    className="rounded-full bg-black/5 px-3.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-black/10"
                  >
                    {t("やめる")}
                  </button>
                </div>
              ) : (
                candidates.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => setConfirmIds(effectiveChecked)}
                      disabled={effectiveChecked.length === 0}
                      className="rounded-full bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
                    >
                      {t("選択した {n} 件を削除", { n: effectiveChecked.length })}
                    </button>
                    <span className="text-[11px] text-violet-700/70">
                      {t("アンインストールしてもアプリのデータは消えません。再インストールすれば元に戻ります。")}
                    </span>
                  </div>
                )
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** The store utility set (sort / filters / random pick / list export /
 *  stats / recent / search history) — lives on each dress's manage or
 *  library page, exactly as functional as in the shared catalogue. */
export function StoreUtilities({ m }: { m: StoreModel }) {
  const [lucky, setLucky] = useState<AppDef | null>(null);
  const installedApps = useMemo(
    () => m.installedIds.map((id) => m.apps.find((a) => a.id === id) ?? null).filter((a): a is AppDef => !!a),
    [m.installedIds, m.apps],
  );
  const copyList = () => {
    const text = m.installedIds
      .map((id) => {
        const a = [...m.apps, ...(m.dailyPick ? [m.dailyPick] : [])].find((x) => x.id === id);
        return a ? `${appTitle(a)}（${id}）v${m.installedVersion(id)}` : id;
      })
      .join("\n");
    void navigator.clipboard?.writeText(text);
  };
  const saveList = () => {
    const text = m.installedIds
      .map((id) => {
        const a = m.apps.find((x) => x.id === id);
        return a ? `${appTitle(a)}（${id}）v${m.installedVersion(id)}` : id;
      })
      .join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "webos-installed-apps.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  const chip = (active: boolean) =>
    `rounded-full px-3 py-1.5 text-[11px] font-medium transition ${
      active ? "bg-slate-800 text-white" : "bg-black/[0.05] text-slate-600 dark:text-slate-300 hover:bg-black/10"
    }`;
  return (
    <section className="rounded-2xl bg-white dark:bg-slate-800 p-3.5 ring-1 ring-black/[0.06]">
      <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-200">{t("ストアのツール")}</h3>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <label className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
          {t("並び替え")}
          <select
            value={m.sort}
            onChange={(e) => m.setSort(e.target.value as StoreSort)}
            className="rounded-full bg-black/[0.05] px-2 py-1.5 text-xs text-slate-800 dark:text-slate-200 outline-none"
          >
            <option value="name">{t("名前順")}</option>
            <option value="genre">{t("ジャンル順")}</option>
            <option value="size">{t("容量が大きい順")}</option>
            <option value="version">{t("バージョン順")}</option>
          </select>
        </label>
        <button onClick={() => m.setFavOnly(!m.favOnly)} className={chip(m.favOnly)}>
          {<I18nText jp={"お気に入りのみ"} />}（{m.favorites.length}）
        </button>
        <button onClick={() => m.setUpdOnly(!m.updOnly)} className={chip(m.updOnly)}>
          {t("更新ありのみ")}
        </button>
        <button onClick={() => m.setNotInstalledOnly(!m.notInstalledOnly)} className={chip(m.notInstalledOnly)}>
          {t("未入手のみ")}
        </button>
        <button
          onClick={() => {
            const pool = m.apps.filter((a) => !m.isInstalled(a.id));
            setLucky(pool.length ? pool[Math.floor(Math.random() * pool.length)] : null);
          }}
          className="rounded-full bg-violet-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-violet-500"
        >
          {<I18nText jp={"ランダムで1本選ぶ"} />}
        </button>
        <button onClick={copyList} className={chip(false)}>
          {t("入手済み一覧をコピー")}
        </button>
        <button onClick={saveList} className={chip(false)}>
          {t("入手済み一覧を保存")}
        </button>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="rounded-full bg-black/[0.04] px-2.5 py-1">
          {t("入手済み合計容量（実測）")}: {m.installedBytes > 0 ? formatBytes(m.installedBytes) : t("未計測")}
        </span>
        <span className="rounded-full bg-sky-500/10 px-2.5 py-1 text-sky-700">
          {<I18nText jp={"保存済み"} icon="save" />}: {m.offlineReady.size} / {m.installedIds.length}
        </span>
        <span className="rounded-full bg-black/[0.04] px-2.5 py-1">
          {t("入手率")}: {m.totalApps > 0 ? Math.round((m.installedIds.length / m.totalApps) * 100) : 0}%
        </span>
        {m.dailyPick && (
          <span className="rounded-full bg-sky-500/10 px-2.5 py-1 text-sky-700">
            {t("今日のおすすめ")}: {appTitle(m.dailyPick)}
            <button
              onClick={() => m.install(m.dailyPick!)}
              disabled={!m.online}
              className="ml-2 rounded-full bg-sky-600 px-2 py-0.5 font-semibold text-white disabled:bg-slate-300 disabled:text-slate-500"
            >
              {t("入手")}
            </button>
          </span>
        )}
        {lucky && (
          <span className="rounded-full bg-violet-500/10 px-2.5 py-1 text-violet-700">
            {t("ランダム選出")}: {appTitle(lucky)}
            <button
              onClick={() => m.install(lucky)}
              disabled={!m.online || m.isInstalled(lucky.id)}
              className="ml-2 rounded-full bg-violet-600 px-2 py-0.5 font-semibold text-white disabled:opacity-40"
            >
              {t("入手")}
            </button>
          </span>
        )}
      </div>
      {m.recent.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">{t("最近開いたアプリ")}</span>
          {m.recent.slice(0, 8).map((id) => {
            const a = installedApps.find((x) => x.id === id) ?? m.apps.find((x) => x.id === id);
            if (!a) return null;
            return (
              <button
                key={id}
                onClick={() => m.openApp(a)}
                className="rounded-full bg-black/[0.05] px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-300 hover:bg-black/10"
              >
                {appTitle(a)}
              </button>
            );
          })}
        </div>
      )}
      {m.searchLog.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">{t("最近の検索")}</span>
          {m.searchLog.slice(0, 8).map((q) => (
            <button
              key={q}
              onClick={() => m.setQuery(q)}
              className="rounded-full bg-black/[0.05] px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-300 hover:bg-black/10"
            >
              {q}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/* ---------------- app detail ---------------- */

const DETAIL_PALETTES: Record<ActionKind, { bg: string; fg: string; sub: string; card: string; accent: string }> = {
  apple: { bg: "bg-white dark:bg-slate-900", fg: "text-slate-900 dark:text-slate-100", sub: "text-slate-500 dark:text-slate-400", card: "bg-[#f2f2f7] dark:bg-slate-800", accent: "#0071e7" },
  play: { bg: "bg-white dark:bg-slate-900", fg: "text-slate-900 dark:text-slate-100", sub: "text-slate-500 dark:text-slate-400", card: "bg-[#f0f4f9] dark:bg-slate-800", accent: "#01875f" },
  ms: { bg: "bg-[#f9f9f9] dark:bg-slate-900", fg: "text-slate-900 dark:text-slate-100", sub: "text-slate-500 dark:text-slate-400", card: "bg-white dark:bg-slate-800", accent: "#0067c0" },
  ubuntu: { bg: "bg-[#fafafa] dark:bg-slate-900", fg: "text-slate-900 dark:text-slate-100", sub: "text-slate-500 dark:text-slate-400", card: "bg-white dark:bg-slate-800", accent: "#e95420" },
};

/** Full app page, opened from any row/card in any dress: real data
 *  only (version, build-measured size, genre, offline state, update
 *  mode) and the full action set incl. uninstall and favourites. */
export function AppDetail({ m, app, kind }: { m: StoreModel; app: AppDef; kind: ActionKind }) {
  const p = DETAIL_PALETTES[kind];
  const has = m.isInstalled(app.id);
  const size = m.sizeOf(app.id);
  const mode = m.modeOf(app.id);
  const fav = m.favorites.includes(app.id);
  const g = genreDef(genreOf(app.id));
  return (
    <div className={`flex h-full flex-col ${p.bg} ${p.fg}`}>
      <div className="flex items-center gap-2 px-4 pt-3">
        <button
          onClick={m.closeDetail}
          className="flex items-center gap-1 rounded-full py-1.5 pl-1 pr-3 text-sm font-medium hover:bg-black/[0.04]"
          style={{ color: p.accent }}
        >
          <span aria-hidden="true" className="-mt-0.5 text-[22px] leading-none">‹</span>
          {m.brandName}
        </button>
        <button
          onClick={() => m.toggleFav(app.id)}
          className={`ml-auto rounded-full px-2 py-1.5 text-base ${fav ? "text-amber-400" : "text-slate-300 hover:text-amber-300"}`}
          title={fav ? t("お気に入りから外す") : t("お気に入りに追加")}
          aria-label={t("お気に入り")}
        >
          {<LucideGlyph name="star" size={16} color={fav ? "#f59e0b" : "#94a3b8"} />}
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
        <div className="mt-2 flex items-start gap-4">
          <AppIcon appId={app.id} size={104} />
          <div className="flex min-w-0 flex-1 flex-col">
            <h1 className="text-[22px] font-bold leading-tight">{appTitle(app)}</h1>
            <p className={`mt-0.5 flex items-center gap-1.5 text-sm ${p.sub}`}>
              <GenreIcon genreId={g.id} size={13} /> {t(g.label)}
            </p>
            <p className={`mt-0.5 text-[13px] ${p.sub}`}>
              v{has ? m.installedVersion(app.id) : app.version}
              {m.hasUpdate(app) && <span style={{ color: p.accent }}> ・ {t("更新 v")}{m.latestVersion(app.id)} {t("あり")}</span>}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <ActionButton m={m} app={app} kind={kind} />
              {has && (
                <button
                  onClick={() => m.uninstallApp(app)}
                  className="rounded-full px-3.5 py-1.5 text-xs font-medium text-red-500 hover:bg-red-500/10"
                >
                  {t("削除")}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className={`mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl ring-1 ring-black/[0.06] min-[560px]:grid-cols-4 ${p.card}`}>
          {[
            { label: t("バージョン"), value: `v${has ? m.installedVersion(app.id) : app.version}` },
            { label: t("容量（実測）"), value: size === undefined ? t("未計測") : size === 0 ? t("OS同梱") : formatBytes(size) },
            { label: t("ジャンル"), value: t(g.label) },
            { label: t("オフライン"), value: has && m.offlineReady.has(app.id) ? t("保存済み") : t("未保存") },
          ].map((cell) => (
            <div key={cell.label} className={`flex flex-col items-center gap-0.5 px-2 py-3 ${p.card}`}>
              <span className="text-[15px] font-semibold">{cell.value}</span>
              <span className={`text-[11px] ${p.sub}`}>{cell.label}</span>
            </div>
          ))}
        </div>

        <h2 className="mt-6 text-[15px] font-bold">{t("情報")}</h2>
        <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">{appDescription(app)}</p>

        {has && (
          <div className={`mt-6 flex flex-wrap items-center gap-2 rounded-2xl px-4 py-3 ring-1 ring-black/[0.06] ${p.card}`}>
            <span className="text-[13px] font-medium">{t("アップデート設定")}</span>
            <span className={`text-xs ${p.sub}`}>
              {mode === "auto"
                ? t("自動更新：オン（更新は裏で静かに当たります）")
                : t("手動更新：更新はストアに残り、押した時だけ当たります")}
            </span>
            <button
              onClick={() => m.toggleMode(app)}
              className="ml-auto rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-black/10 hover:bg-black/[0.04]"
              style={{ color: p.accent }}
            >
              {mode === "auto" ? t("手動に切り替え") : t("自動に切り替え")}
            </button>
          </div>
        )}
        <p className={`mt-6 text-xs leading-relaxed ${p.sub}`}>
          {t("アンインストールしてもアプリのデータ（メモ・設定など）は消えません。再インストールすれば元に戻ります。")}
        </p>
      </div>
    </div>
  );
}

/** Search results shared by every dress: the dress's own row style,
 *  grouped by genre, over the shared query. */
export function SearchResults({ m, kind }: { m: StoreModel; kind: ActionKind }) {
  const sections = groupSections(m.apps);
  if (sections.length === 0) {
    return <p className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">{t("該当するアプリがありません")}</p>;
  }
  return (
    <div className="flex flex-col gap-5">
      {sections.map(({ def, items }) => (
        <section key={def.id}>
          <h2 className="mb-1 flex items-center gap-2 text-[15px] font-semibold text-slate-800 dark:text-slate-200">
            <GenreIcon genreId={def.id} size={14} /> {t(def.label)}
            <span className="text-xs font-normal text-slate-400">{items.length} {t("個")}</span>
          </h2>
          {kind === "apple" && items.map((app) => <AppleRow key={app.id} m={m} app={app} />)}
          {kind === "play" && items.map((app) => <PlayRow key={app.id} m={m} app={app} />)}
          {(kind === "ms" || kind === "ubuntu") && (
            <div className="grid grid-cols-1 gap-2.5 min-[1500px]:grid-cols-2">
              {items.map((app) =>
                kind === "ms" ? <MsCard key={app.id} m={m} app={app} fluid /> : <UbuntuCard key={app.id} m={m} app={app} />,
              )}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

/* ---------------- iOS (iPhone) App Store ---------------- */

type AppleTab = "today" | "games" | "apps" | "search";

export function IosStore({ m }: { m: StoreModel }) {
  const [tab, setTab] = useState<AppleTab>("today");
  const [genre, setGenre] = useState<string>("all");
  if (m.detailApp) return <AppDetail m={m} app={m.detailApp} kind="apple" />;
  const sections = groupSections(m.apps);
  const games = m.apps.filter((a) => genreOf(a.id) === "game");
  const nonGames = m.apps.filter((a) => genreOf(a.id) !== "game");
  const searching = m.query.trim().length > 0;
  const today = new Date().toLocaleDateString("ja-JP", { month: "long", day: "numeric", weekday: "short" });
  const gamePick = games[0] ?? null;

  const tabs: { id: AppleTab; label: string; glyph: string }[] = [
    { id: "today", label: "Today", glyph: "layers" },
    { id: "games", label: t("ゲーム"), glyph: "rocket" },
    { id: "apps", label: "App", glyph: "layout-grid" },
    { id: "search", label: t("検索"), glyph: "search" },
  ];

  return (
    <div className="flex h-full flex-col bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
        {searching ? (
          <>
            <h1 className="pb-1 pt-5 text-[32px] font-bold tracking-tight">{t("検索")}</h1>
            <SearchBox m={m} autoFocus={false} />
            <div className="mt-3">
              <StoreNotices m={m} />
              <SearchResults m={m} kind="apple" />
            </div>
          </>
        ) : tab === "today" ? (
          <>
            <div className="flex items-end justify-between pb-1 pt-5">
              <div>
                <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-400">{today}</p>
                <h1 className="text-[32px] font-bold leading-tight tracking-tight">Today</h1>
              </div>
              <UserAvatar m={m} size={36} />
            </div>
            <StoreNotices m={m} />
            <div className="mt-3 flex flex-col gap-5">
              {m.dailyPick && <FeatureCard m={m} app={m.dailyPick} kind="apple" kicker={t("今日のおすすめ")} />}
              {gamePick && gamePick.id !== m.dailyPick?.id && (
                <FeatureCard m={m} app={gamePick} kind="apple" kicker={t("今すぐプレイ")} height="h-52" />
              )}
              {sections.map(({ def, items }) => (
                <section key={def.id}>
                  <h2 className="flex items-baseline gap-2 text-[20px] font-bold tracking-tight">
                    {t(def.label)}
                    <span className="text-[13px] font-normal text-slate-400">{items.length} {t("個")}</span>
                  </h2>
                  <div>
                    {items.slice(0, 4).map((app) => (
                      <AppleRow key={app.id} m={m} app={app} />
                    ))}
                  </div>
                  {items.length > 4 && (
                    <button
                      onClick={() => { setTab("apps"); setGenre(def.id); }}
                      className="mt-0.5 text-[13px] font-medium text-[#0071e7]"
                    >
                      {t("すべて表示")}
                    </button>
                  )}
                </section>
              ))}
              {sections.length === 0 && (
                <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t("該当するアプリがありません")}</p>
              )}
            </div>
          </>
        ) : tab === "games" ? (
          <>
            <div className="flex items-end justify-between pb-1 pt-5">
              <h1 className="text-[32px] font-bold tracking-tight">{t("ゲーム")}</h1>
              <UserAvatar m={m} size={36} />
            </div>
            <StoreNotices m={m} />
            <div className="mt-3 flex flex-col gap-5">
              {gamePick && <FeatureCard m={m} app={gamePick} kind="apple" kicker={t("今すぐプレイ")} />}
              <div>
                {games.map((app) => (
                  <AppleRow key={app.id} m={m} app={app} />
                ))}
              </div>
              {games.length === 0 && <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t("該当するアプリがありません")}</p>}
            </div>
          </>
        ) : tab === "apps" ? (
          <>
            <div className="flex items-end justify-between pb-1 pt-5">
              <h1 className="text-[32px] font-bold tracking-tight">App</h1>
              <UserAvatar m={m} size={36} />
            </div>
            <div className="mt-1 flex gap-1.5 overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                onClick={() => setGenre("all")}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${genre === "all" ? "bg-slate-900 text-white" : "bg-[#f0f0f5] dark:bg-slate-800 text-slate-700 dark:text-slate-300"}`}
              >
                {t("すべて")}
              </button>
              {GENRES.filter((g) => g.id !== "game").map((g) => (
                <button
                  key={g.id}
                  onClick={() => setGenre(genre === g.id ? "all" : g.id)}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${genre === g.id ? "bg-slate-900 text-white" : "bg-[#f0f0f5] dark:bg-slate-800 text-slate-700 dark:text-slate-300"}`}
                >
                  {t(g.label)}
                </button>
              ))}
            </div>
            <StoreNotices m={m} />
            <div className="mt-2">
              {(genre === "all" ? groupSections(nonGames) : groupSections(nonGames.filter((a) => genreOf(a.id) === genre))).map(
                ({ def, items }) => (
                  <section key={def.id} className="mb-3">
                    {genre === "all" && <h2 className="text-[20px] font-bold tracking-tight">{t(def.label)}</h2>}
                    <div>
                      {items.map((app) => (
                        <AppleRow key={app.id} m={m} app={app} />
                      ))}
                    </div>
                  </section>
                ),
              )}
              {nonGames.length === 0 && <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t("該当するアプリがありません")}</p>}
            </div>
          </>
        ) : (
          <>
            <h1 className="pb-1 pt-5 text-[32px] font-bold tracking-tight">{t("検索")}</h1>
            <SearchBox m={m} autoFocus />
            <h2 className="mb-1 mt-5 text-[20px] font-bold tracking-tight">{t("カテゴリを探す")}</h2>
            <div>
              {GENRES.map((g) => (
                <button
                  key={g.id}
                  onClick={() => { setTab("apps"); setGenre(g.id === "game" ? "all" : g.id); if (g.id === "game") setTab("games"); }}
                  className="flex w-full items-center gap-3 border-b border-black/[0.06] py-3 text-left"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#f0f0f5] dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    <GenreIcon genreId={g.id} size={17} />
                  </span>
                  <span className="flex-1 text-[15px] font-medium">{t(g.label)}</span>
                  <span className="text-lg text-slate-300">›</span>
                </button>
              ))}
            </div>
            {m.searchLog.length > 0 && (
              <>
                <h2 className="mb-1 mt-5 text-[20px] font-bold tracking-tight">{t("最近の検索")}</h2>
                <div className="flex flex-wrap gap-1.5">
                  {m.searchLog.slice(0, 8).map((q) => (
                    <button key={q} onClick={() => m.setQuery(q)} className="rounded-full bg-[#f0f0f5] dark:bg-slate-800 px-3 py-1.5 text-[13px] text-slate-700 dark:text-slate-300">
                      {q}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </div>
      <nav className="flex shrink-0 items-stretch justify-around border-t border-black/[0.08] bg-white/90 px-2 pb-1.5 pt-1.5 backdrop-blur">
        {tabs.map((tb) => (
          <button
            key={tb.id}
            onClick={() => setTab(tb.id)}
            className={`flex flex-col items-center gap-0.5 rounded-lg px-4 py-1 ${tab === tb.id && !searching ? "text-[#0071e7]" : "text-slate-400"}`}
            aria-pressed={tab === tb.id}
          >
            <LucideGlyph name={tb.glyph} size={24} />
            <span className="text-[10px] font-medium">{tb.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

function SearchBox({ m, autoFocus }: { m: StoreModel; autoFocus: boolean }) {
  return (
    <label className="flex items-center gap-2 rounded-xl bg-[#767680]/[0.12] px-3 py-2.5 text-slate-500 dark:text-slate-400 focus-within:ring-2 focus-within:ring-[#0071e7]/50">
      <LucideGlyph name="search" size={16} />
      <input
        value={m.query}
        onChange={(e) => m.setQuery(e.target.value)}
        placeholder={t("ゲーム、Appなどを検索")}
        aria-label={t("アプリを検索")}
        autoFocus={autoFocus}
        className="min-w-0 flex-1 bg-transparent text-[15px] text-slate-900 dark:text-slate-100 outline-none placeholder:text-slate-400"
      />
      {m.query && (
        <button onClick={() => m.setQuery("")} className="text-slate-400 hover:text-slate-600" aria-label={t("検索をクリア")}>
          <LucideGlyph name="x" size={14} />
        </button>
      )}
    </label>
  );
}

/* ---------------- iPadOS App Store ---------------- */

type IpadPage = "discover" | "games" | "apps" | "updates" | string; // string = genre id

export function IpadStore({ m }: { m: StoreModel }) {
  const [page, setPage] = useState<IpadPage>("discover");
  if (m.detailApp) return <AppDetail m={m} app={m.detailApp} kind="apple" />;
  const sections = groupSections(m.apps);
  const games = m.apps.filter((a) => genreOf(a.id) === "game");
  const searching = m.query.trim().length > 0;
  const navItem = (id: IpadPage, label: string, glyph: string, badge?: number) => (
    <button
      key={id}
      onClick={() => setPage(id)}
      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[14px] font-medium ${
        page === id && !searching ? "bg-[#0071e7]/10 text-[#0071e7]" : "text-slate-700 dark:text-slate-300 hover:bg-black/[0.04]"
      }`}
    >
      <LucideGlyph name={glyph} size={17} />
      <span className="min-w-0 flex-1 whitespace-nowrap">{label}</span>
      {badge !== undefined && badge > 0 && (
        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-slate-400/70 px-1.5 text-[11px] font-bold text-white">
          {badge}
        </span>
      )}
    </button>
  );
  const title =
    page === "discover" ? t("見つける") : page === "games" ? t("ゲーム") : page === "apps" ? "App" : page === "updates" ? t("アップデート") : t(genreDef(page).label);
  const pageApps =
    page === "games"
      ? games
      : page === "apps"
        ? m.apps.filter((a) => genreOf(a.id) !== "game")
        : page === "updates"
          ? m.updatable
          : page === "discover"
            ? m.apps
            : m.apps.filter((a) => genreOf(a.id) === page);
  return (
    <div className="flex h-full bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
      <aside className="flex w-[236px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-black/[0.06] bg-[#f5f5f7] dark:bg-slate-800 px-3 py-4">
        <SearchBox m={m} autoFocus={false} />
        <div className="mt-4 flex flex-col gap-0.5">
          {navItem("discover", t("見つける"), "sparkles")}
          {navItem("games", t("ゲーム"), "rocket")}
          {navItem("apps", "App", "layout-grid")}
          {navItem("updates", t("アップデート"), "circle-arrow-down", m.updatable.length)}
        </div>
        <p className="mb-1 ml-3 mt-5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{t("カテゴリ")}</p>
        <div className="flex flex-col gap-0.5">
          {GENRES.map((g) => (
            <button
              key={g.id}
              onClick={() => setPage(g.id)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[14px] font-medium ${
                page === g.id && !searching ? "bg-[#0071e7]/10 text-[#0071e7]" : "text-slate-700 dark:text-slate-300 hover:bg-black/[0.04]"
              }`}
            >
              <GenreIcon genreId={g.id} size={16} />
              <span className="flex-1">{t(g.label)}</span>
            </button>
          ))}
        </div>
        <div className="mt-auto flex items-center gap-2.5 px-2 pt-4">
          <UserAvatar m={m} size={32} />
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-semibold">{m.userName}</span>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
              {m.installedIds.length} {t("個インストール済み")}
            </span>
          </span>
        </div>
      </aside>
      <div className="min-w-0 flex-1 overflow-y-auto px-6 pb-5">
        <h1 className="pb-1 pt-5 text-[28px] font-bold tracking-tight">{searching ? t("検索") : title}</h1>
        <StoreNotices m={m} />
        {searching ? (
          <div className="mt-2">
            <SearchResults m={m} kind="apple" />
          </div>
        ) : page === "discover" ? (
          <div className="mt-3 flex flex-col gap-6">
            <div className="grid grid-cols-1 gap-4 min-[1500px]:grid-cols-2">
              {m.dailyPick && <FeatureCard m={m} app={m.dailyPick} kind="apple" kicker={t("今日のおすすめ")} height="h-52" />}
              {games[0] && games[0].id !== m.dailyPick?.id && (
                <FeatureCard m={m} app={games[0]} kind="apple" kicker={t("今すぐプレイ")} height="h-52" />
              )}
            </div>
            {sections.map(({ def, items }) => (
              <section key={def.id}>
                <h2 className="flex items-baseline gap-2 text-[20px] font-bold tracking-tight">
                  {t(def.label)}
                  <span className="text-[13px] font-normal text-slate-400">{items.length} {t("個")}</span>
                  <button onClick={() => setPage(def.id)} className="ml-auto text-[13px] font-medium text-[#0071e7]">
                    {t("すべて表示")}
                  </button>
                </h2>
                <div className="grid grid-cols-1 gap-x-8 min-[1500px]:grid-cols-2">
                  {items.slice(0, 4).map((app) => (
                    <AppleRow key={app.id} m={m} app={app} iconSize={52} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : page === "updates" ? (
          <div className="mt-2">
            {m.updatable.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t("アップデートはありません")}</p>
            ) : (
              m.updatable.map((app) => <AppleRow key={app.id} m={m} app={app} iconSize={52} />)
            )}
            <div className="mt-6">
              <StoreUtilities m={m} />
            </div>
          </div>
        ) : (
          <div className="mt-2 grid grid-cols-1 gap-x-8 min-[1500px]:grid-cols-2">
            {pageApps.map((app) => (
              <AppleRow key={app.id} m={m} app={app} iconSize={52} />
            ))}
            {pageApps.length === 0 && <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t("該当するアプリがありません")}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- Mac App Store ---------------- */

type MacPage = "discover" | "arcade" | "create" | "work" | "play" | "develop" | "categories" | "updates" | string;

const MAC_GROUPS: { id: string; label: string; glyph: string; genres: string[] }[] = [
  { id: "create", label: "作る", glyph: "paintbrush", genres: ["text", "image", "music", "dev"] },
  { id: "work", label: "仕事", glyph: "landmark", genres: ["calc", "money", "time"] },
  { id: "play", label: "遊ぶ", glyph: "gamepad-2", genres: ["game", "fun"] },
  { id: "develop", label: "開発", glyph: "code", genres: ["dev"] },
];

export function MacStore({ m }: { m: StoreModel }) {
  const [page, setPage] = useState<MacPage>("discover");
  if (m.detailApp) return <AppDetail m={m} app={m.detailApp} kind="apple" />;
  const sections = groupSections(m.apps);
  const searching = m.query.trim().length > 0;
  const group = MAC_GROUPS.find((g) => g.id === page);
  const pageApps =
    page === "arcade"
      ? m.apps.filter((a) => genreOf(a.id) === "game")
      : page === "updates"
        ? m.updatable
        : group
          ? m.apps.filter((a) => group.genres.includes(genreOf(a.id)))
          : page === "discover" || page === "categories"
            ? m.apps
            : m.apps.filter((a) => genreOf(a.id) === page);
  const title = searching
    ? t("検索")
    : page === "discover"
      ? t("発見")
      : page === "arcade"
        ? t("アーケード")
        : page === "categories"
          ? t("カテゴリ")
          : page === "updates"
            ? t("アップデート")
            : group
              ? t(group.label)
              : t(genreDef(page).label);
  const navItem = (id: MacPage, label: string, glyph: string, badge?: number) => (
    <button
      key={id}
      onClick={() => setPage(id)}
      className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-[7px] text-left text-[13px] font-medium ${
        page === id && !searching ? "bg-black/[0.07] text-slate-900 dark:text-slate-100" : "text-slate-600 dark:text-slate-300 hover:bg-black/[0.04]"
      }`}
    >
      <span style={{ color: "#0071e7" }}>
        <LucideGlyph name={glyph} size={16} />
      </span>
      <span className="min-w-0 flex-1 whitespace-nowrap">{label}</span>
      {badge !== undefined && badge > 0 && (
        <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-slate-400/80 px-1 text-[10px] font-bold text-white">
          {badge}
        </span>
      )}
    </button>
  );
  return (
    <div className="flex h-full bg-[#ececec] dark:bg-slate-900 text-slate-900 dark:text-slate-100">
      <aside className="flex w-[212px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-black/[0.08] bg-[#e8e8e8]/80 dark:bg-slate-800/80 px-3 py-3.5">
        <SearchBox m={m} autoFocus={false} />
        <div className="mt-3.5 flex flex-col gap-0.5">
          {navItem("discover", t("発見"), "sparkles")}
          {navItem("arcade", t("アーケード"), "gamepad-2")}
          {MAC_GROUPS.map((g) => navItem(g.id, t(g.label), g.glyph))}
          {navItem("categories", t("カテゴリ"), "layout-grid")}
          {navItem("updates", t("アップデート"), "circle-arrow-down", m.updatable.length)}
        </div>
        <div className="mt-auto flex items-center gap-2.5 px-1.5 pt-4">
          <UserAvatar m={m} size={30} />
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-semibold">{m.userName}</span>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
              {m.installedIds.length} {t("個インストール済み")}
            </span>
          </span>
        </div>
      </aside>
      <div className="min-w-0 flex-1 overflow-y-auto bg-white dark:bg-slate-800 px-6 pb-5">
        <h1 className="pb-1 pt-5 text-[26px] font-bold tracking-tight">{title}</h1>
        <StoreNotices m={m} />
        {searching ? (
          <div className="mt-2">
            <SearchResults m={m} kind="apple" />
          </div>
        ) : page === "discover" ? (
          <div className="mt-3 flex flex-col gap-6">
            {m.dailyPick && <FeatureCard m={m} app={m.dailyPick} kind="apple" kicker={t("今日のおすすめ")} height="h-56" />}
            {sections.map(({ def, items }) => (
              <section key={def.id}>
                <h2 className="flex items-baseline gap-2 border-t border-black/[0.06] pt-4 text-[19px] font-bold tracking-tight">
                  {t(def.label)}
                  <span className="text-[12px] font-normal text-slate-400">{items.length} {t("個")}</span>
                  <button onClick={() => setPage(def.id)} className="ml-auto text-[13px] font-medium text-[#0071e7]">
                    {t("すべて表示")}
                  </button>
                </h2>
                <div>
                  {items.slice(0, 3).map((app) => (
                    <AppleRow key={app.id} m={m} app={app} iconSize={50} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : page === "categories" ? (
          <div className="mt-3 grid grid-cols-2 gap-3 min-[900px]:grid-cols-3">
            {GENRES.map((g) => {
              const count = m.apps.filter((a) => genreOf(a.id) === g.id).length;
              if (count === 0) return null;
              return (
                <button
                  key={g.id}
                  onClick={() => setPage(g.id)}
                  className="flex items-center gap-3 rounded-2xl bg-[#f5f5f7] dark:bg-slate-800 p-4 text-left ring-1 ring-black/[0.04] transition hover:bg-[#eeeef1]"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white dark:bg-slate-800 text-[#0071e7] shadow-sm">
                    <GenreIcon genreId={g.id} size={20} />
                  </span>
                  <span>
                    <span className="block text-[14px] font-semibold">{t(g.label)}</span>
                    <span className="block text-[12px] text-slate-500 dark:text-slate-400">{count} {t("個の App")}</span>
                  </span>
                </button>
              );
            })}
          </div>
        ) : page === "updates" ? (
          <div className="mt-2">
            {m.updatable.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t("アップデートはありません")}</p>
            ) : (
              m.updatable.map((app) => <AppleRow key={app.id} m={m} app={app} iconSize={50} />)
            )}
            <div className="mt-6">
              <StoreUtilities m={m} />
            </div>
          </div>
        ) : (
          <div className="mt-2">
            {pageApps.map((app) => (
              <AppleRow key={app.id} m={m} app={app} iconSize={50} />
            ))}
            {pageApps.length === 0 && <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t("該当するアプリがありません")}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- Microsoft Store ---------------- */

type MsPage = "home" | "apps" | "games" | "library";

export function MsStore({ m }: { m: StoreModel }) {
  const [page, setPage] = useState<MsPage>("home");
  if (m.detailApp) return <AppDetail m={m} app={m.detailApp} kind="ms" />;
  const sections = groupSections(m.apps);
  const games = m.apps.filter((a) => genreOf(a.id) === "game");
  const nonGames = m.apps.filter((a) => genreOf(a.id) !== "game");
  const searching = m.query.trim().length > 0;
  const navItem = (id: MsPage, label: string, glyph: string, badge?: number) => (
    <button
      key={id}
      onClick={() => setPage(id)}
      className={`relative flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-[13px] ${
        page === id && !searching ? "bg-black/[0.05] font-semibold text-slate-900 dark:text-slate-100" : "text-slate-600 dark:text-slate-300 hover:bg-black/[0.03]"
      }`}
    >
      {page === id && !searching && <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-[#0067c0]" />}
      <LucideGlyph name={glyph} size={18} />
      <span className="min-w-0 flex-1 whitespace-nowrap">{label}</span>
      {badge !== undefined && badge > 0 && (
        <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#0067c0] px-1 text-[10px] font-bold text-white">
          {badge}
        </span>
      )}
    </button>
  );
  return (
    <div className="flex h-full bg-[#f3f3f3] dark:bg-slate-900 text-slate-900 dark:text-slate-100">
      <aside className="flex w-[212px] shrink-0 flex-col px-2.5 py-3">
        <div className="flex items-center gap-2 px-2 pb-3">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#0067c0] text-white">
            <LucideGlyph name="shopping-bag" size={16} />
          </span>
          <span className="text-[13px] font-semibold">Microsoft Store</span>
        </div>
        <div className="flex flex-col gap-0.5">
          {navItem("home", t("ホーム"), "house")}
          {navItem("apps", t("アプリ"), "layout-grid")}
          {navItem("games", t("ゲーム"), "gamepad-2")}
        </div>
        <div className="mt-auto flex flex-col gap-0.5">
          {navItem("library", t("ライブラリ"), "package", m.updatable.length)}
          <div className="flex items-center gap-2.5 px-2.5 pb-1 pt-3">
            <UserAvatar m={m} size={28} />
            <span className="min-w-0">
              <span className="block truncate text-[12px] font-semibold">{m.userName}</span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                {m.installedIds.length} {t("個インストール済み")}
              </span>
            </span>
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 px-5 pb-1 pt-3.5">
          <label className="mx-auto flex w-full max-w-md items-center gap-2 rounded-md bg-white dark:bg-slate-800 px-3 py-[7px] ring-1 ring-black/10 focus-within:ring-2 focus-within:ring-[#0067c0]">
            <input
              value={m.query}
              onChange={(e) => m.setQuery(e.target.value)}
              placeholder={t("アプリ、ゲームなどを検索")}
              aria-label={t("アプリを検索")}
              className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-slate-400"
            />
            <span className="text-slate-400">
              <LucideGlyph name="search" size={15} />
            </span>
          </label>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-2">
          <StoreNotices m={m} />
          {searching ? (
            <div className="mt-3">
              <SearchResults m={m} kind="ms" />
            </div>
          ) : page === "home" ? (
            <div className="mt-3 flex flex-col gap-6">
              {m.dailyPick && <FeatureCard m={m} app={m.dailyPick} kind="ms" kicker={t("注目のアプリ")} height="h-52" />}
              {sections.map(({ def, items }) => (
                <section key={def.id}>
                  <h2 className="mb-2 flex items-baseline gap-2 text-[15px] font-semibold">
                    {t(def.label)}
                    <span className="text-xs font-normal text-slate-400">{items.length} {t("個")}</span>
                  </h2>
                  <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:thin]">
                    {items.map((app) => (
                      <MsCard key={app.id} m={m} app={app} />
                    ))}
                  </div>
                </section>
              ))}
              {sections.length === 0 && <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t("該当するアプリがありません")}</p>}
            </div>
          ) : page === "library" ? (
            <div className="mt-2 flex flex-col gap-5">
              <section>
                <h2 className="mb-2 text-[15px] font-semibold">{t("ダウンロードと更新")}</h2>
                {m.updatable.length === 0 ? (
                  <p className="rounded-lg bg-white dark:bg-slate-800 px-4 py-3 text-[13px] text-slate-500 dark:text-slate-400 ring-1 ring-black/[0.05]">
                    {t("更新はありません。すべてのアプリが最新の状態です。")}
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {m.updatable.map((app) => (
                      <MsLibraryRow key={app.id} m={m} app={app} />
                    ))}
                  </div>
                )}
              </section>
              <section>
                <h2 className="mb-2 text-[15px] font-semibold">
                  {t("インストール済み")} <span className="text-xs font-normal text-slate-400">{m.installedIds.length} {t("個")}</span>
                </h2>
                <div className="flex flex-col gap-2">
                  {m.installedIds
                    .map((id) => m.apps.find((a) => a.id === id))
                    .filter((a): a is AppDef => !!a)
                    .map((app) => (
                      <MsLibraryRow key={app.id} m={m} app={app} />
                    ))}
                  {m.installedIds.length === 0 && (
                    <p className="rounded-lg bg-white dark:bg-slate-800 px-4 py-3 text-[13px] text-slate-500 dark:text-slate-400 ring-1 ring-black/[0.05]">
                      {t("まだ何もインストールされていません")}
                    </p>
                  )}
                </div>
              </section>
              <StoreUtilities m={m} />
            </div>
          ) : (
            <div className="mt-3">
              <h1 className="mb-3 text-xl font-semibold">{page === "games" ? t("ゲーム") : t("アプリ")}</h1>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-3">
                {(page === "games" ? games : nonGames).map((app) => (
                  <MsCard key={app.id} m={m} app={app} fluid />
                ))}
              </div>
              {(page === "games" ? games : nonGames).length === 0 && (
                <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t("該当するアプリがありません")}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MsLibraryRow({ m, app }: { m: StoreModel; app: AppDef }) {
  return (
    <div
      className="flex cursor-pointer items-center gap-3 rounded-lg bg-white dark:bg-slate-800 px-3.5 py-2.5 ring-1 ring-black/[0.05] transition hover:shadow-sm"
      onClick={() => m.openDetail(app)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter") m.openDetail(app); }}
    >
      <AppIcon appId={app.id} size={42} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[13px] font-semibold text-slate-900 dark:text-slate-100">{appTitle(app)}</span>
        <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
          {metaLine(m, app)}
          {m.hasUpdate(app) && <span className="text-[#0067c0]"> ・ {t("更新 v")}{m.latestVersion(app.id)} {t("あり")}</span>}
        </span>
      </span>
      <ActionButton m={m} app={app} kind="ms" />
      <button
        onClick={(e) => { e.stopPropagation(); m.uninstallApp(app); }}
        className="rounded-md px-2.5 py-1.5 text-[11px] text-slate-500 dark:text-slate-400 hover:bg-red-500/10 hover:text-red-500"
      >
        {t("削除")}
      </button>
    </div>
  );
}

/* ---------------- Google Play ---------------- */

type PlayTab = "games" | "apps" | "search" | "manage";

export function PlayStore({ m, wide }: { m: StoreModel; wide: boolean }) {
  const [tab, setTab] = useState<PlayTab>("apps");
  const [genre, setGenre] = useState<string>("all");
  if (m.detailApp) return <AppDetail m={m} app={m.detailApp} kind="play" />;
  const sections = groupSections(m.apps);
  const games = m.apps.filter((a) => genreOf(a.id) === "game");
  const nonGames = m.apps.filter((a) => genreOf(a.id) !== "game");
  const searching = m.query.trim().length > 0;

  const searchBar = (
    <div className="flex items-center gap-3">
      <label className="flex min-w-0 flex-1 items-center gap-2.5 rounded-full bg-[#f0f4f9] dark:bg-slate-800 px-4 py-2.5 ring-[#01875f] focus-within:ring-2">
        <span className="text-slate-500 dark:text-slate-400">
          <LucideGlyph name="search" size={17} />
        </span>
        <input
          value={m.query}
          onChange={(e) => m.setQuery(e.target.value)}
          placeholder={t("アプリやゲームを検索…")}
          aria-label={t("アプリを検索")}
          className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 outline-none placeholder:text-slate-500"
        />
        {m.query ? (
          <button onClick={() => m.setQuery("")} className="text-slate-500 dark:text-slate-400 hover:text-slate-700" aria-label={t("検索をクリア")}>
            <LucideGlyph name="x" size={14} />
          </button>
        ) : (
          <span className="text-slate-500 dark:text-slate-400">
            <LucideGlyph name="mic" size={16} />
          </span>
        )}
      </label>
      <UserAvatar m={m} size={32} />
    </div>
  );

  const chips = (
    <div className="flex gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <button
        onClick={() => setGenre("all")}
        className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium ${
          genre === "all" ? "bg-[#c2e7d7] text-[#01482f]" : "text-slate-600 dark:text-slate-300 ring-1 ring-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        }`}
      >
        {t("おすすめ")}
      </button>
      {GENRES.map((g) => (
        <button
          key={g.id}
          onClick={() => setGenre(genre === g.id ? "all" : g.id)}
          className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium ${
            genre === g.id ? "bg-[#c2e7d7] text-[#01482f]" : "text-slate-600 dark:text-slate-300 ring-1 ring-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          }`}
        >
          {t(g.label)}
        </button>
      ))}
    </div>
  );

  const managePage = (
    <div className="flex flex-col gap-5">
      <section>
        <h2 className="mb-1.5 flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
          {t("アプリとデバイスの管理")}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {m.installedIds.length} {t("個インストール済み / 全")}{m.totalApps} {t("アプリ")}
          {m.installedBytes > 0 && <> ・ {formatBytes(m.installedBytes)}</>}
        </p>
      </section>
      {m.updatable.length > 0 && (
        <section>
          <h3 className="mb-1 text-sm font-semibold text-slate-800 dark:text-slate-200">
            {t("アップデート")} <span className="text-xs font-normal text-slate-400">{m.updatable.length} {t("件")}</span>
          </h3>
          {m.updatable.map((app) => (
            <PlayRow key={app.id} m={m} app={app} />
          ))}
        </section>
      )}
      <section>
        <h3 className="mb-1 text-sm font-semibold text-slate-800 dark:text-slate-200">{t("インストール済み")}</h3>
        {m.installedIds
          .map((id) => m.apps.find((a) => a.id === id))
          .filter((a): a is AppDef => !!a)
          .map((app) => (
            <div key={app.id} className="flex items-center gap-1">
              <span className="min-w-0 flex-1">
                <PlayRow m={m} app={app} />
              </span>
              <button
                onClick={() => m.uninstallApp(app)}
                className="shrink-0 rounded-full px-2.5 py-1.5 text-[11px] text-slate-500 dark:text-slate-400 hover:bg-red-500/10 hover:text-red-500"
              >
                {t("削除")}
              </button>
            </div>
          ))}
        {m.installedIds.length === 0 && <p className="py-4 text-sm text-slate-500 dark:text-slate-400">{t("まだ何もインストールされていません")}</p>}
      </section>
      <StoreUtilities m={m} />
    </div>
  );

  const listContent = (apps: AppDef[]) =>
    genre === "all" ? (
      <div className="flex flex-col gap-5">
        {groupSections(apps).map(({ def, items }) => (
          <section key={def.id}>
            <h2 className="mb-1 flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              {t(def.label)}
              <span className="text-xs font-normal text-slate-400">{items.length} {t("個")}</span>
            </h2>
            {items.map((app) => (
              <PlayRow key={app.id} m={m} app={app} />
            ))}
          </section>
        ))}
        {apps.length === 0 && <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t("該当するアプリがありません")}</p>}
      </div>
    ) : (
      <div>
        {apps
          .filter((a) => genreOf(a.id) === genre)
          .map((app) => (
            <PlayRow key={app.id} m={m} app={app} />
          ))}
        {apps.filter((a) => genreOf(a.id) === genre).length === 0 && (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t("該当するアプリがありません")}</p>
        )}
      </div>
    );

  const cardContent = (apps: AppDef[]) => (
    <div className="flex flex-col gap-5">
      {(genre === "all" ? groupSections(apps) : groupSections(apps.filter((a) => genreOf(a.id) === genre))).map(({ def, items }) => (
        <section key={def.id}>
          <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
            {t(def.label)}
            <span className="text-xs font-normal text-slate-400">{items.length} {t("個")}</span>
          </h2>
          <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:thin]">
            {items.map((app) => (
              <PlayCard key={app.id} m={m} app={app} />
            ))}
          </div>
        </section>
      ))}
      {apps.length === 0 && <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t("該当するアプリがありません")}</p>}
    </div>
  );

  const body = searching ? (
    <SearchResults m={m} kind="play" />
  ) : tab === "manage" ? (
    managePage
  ) : tab === "search" ? (
    <div>
      <h2 className="mb-2 text-base font-semibold text-slate-900 dark:text-slate-100">{t("カテゴリ")}</h2>
      <div className="grid grid-cols-2 gap-2.5">
        {GENRES.map((g) => (
          <button
            key={g.id}
            onClick={() => { setGenre(g.id); setTab(g.id === "game" ? "games" : "apps"); }}
            className="flex items-center gap-2.5 rounded-2xl bg-[#f0f4f9] dark:bg-slate-800 px-3.5 py-3 text-left text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-[#e4ebf3]"
          >
            <GenreIcon genreId={g.id} size={16} />
            {t(g.label)}
          </button>
        ))}
      </div>
      {m.searchLog.length > 0 && (
        <>
          <h2 className="mb-1.5 mt-6 text-base font-semibold text-slate-900 dark:text-slate-100">{t("最近の検索")}</h2>
          <div className="flex flex-wrap gap-1.5">
            {m.searchLog.slice(0, 8).map((q) => (
              <button key={q} onClick={() => m.setQuery(q)} className="rounded-full bg-[#f0f4f9] dark:bg-slate-800 px-3 py-1.5 text-[13px] text-slate-700 dark:text-slate-300">
                {q}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  ) : wide ? (
    cardContent(tab === "games" ? games : nonGames)
  ) : (
    listContent(tab === "games" ? games : nonGames)
  );

  const navItems: { id: PlayTab; label: string; glyph: string }[] = [
    { id: "games", label: t("ゲーム"), glyph: "gamepad-2" },
    { id: "apps", label: t("アプリ"), glyph: "layout-grid" },
    { id: "search", label: t("検索"), glyph: "search" },
    { id: "manage", label: t("管理"), glyph: "package" },
  ];

  if (wide) {
    return (
      <div className="flex h-full bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
        <nav className="flex w-[76px] shrink-0 flex-col items-center gap-1 border-r border-slate-200/80 dark:border-slate-700/80 py-4">
          <span className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-[#01875f]/10 text-lg" aria-hidden="true">
            <LucideGlyph name="play" size={18} />
          </span>
          {navItems.map((n) => (
            <button
              key={n.id}
              onClick={() => setTab(n.id)}
              className="flex w-16 flex-col items-center gap-1 py-1.5"
              aria-pressed={tab === n.id}
            >
              <span
                className={`flex h-8 w-14 items-center justify-center rounded-full ${
                  tab === n.id && !searching ? "bg-[#c2e7d7] text-[#01482f]" : "text-slate-500 dark:text-slate-400"
                }`}
              >
                <LucideGlyph name={n.glyph} size={19} />
              </span>
              <span className={`text-[10px] font-medium ${tab === n.id && !searching ? "text-slate-900 dark:text-slate-100" : "text-slate-500 dark:text-slate-400"}`}>
                {n.label}
              </span>
            </button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="px-5 pb-1 pt-4">{searchBar}</div>
          {(tab === "apps" || tab === "games") && !searching && <div className="px-5 pt-2">{chips}</div>}
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
            <StoreNotices m={m} />
            <div className="mt-2">{body}</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
      <div className="px-4 pb-1 pt-4">{searchBar}</div>
      {(tab === "apps" || tab === "games") && !searching && <div className="px-4 pt-2">{chips}</div>}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <StoreNotices m={m} />
        <div className="mt-2">{body}</div>
      </div>
      <nav className="flex shrink-0 items-stretch justify-around border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5">
        {navItems.map((n) => (
          <button
            key={n.id}
            onClick={() => setTab(n.id)}
            className="flex flex-col items-center gap-0.5 px-3 py-1"
            aria-pressed={tab === n.id}
          >
            <span
              className={`flex h-7 w-12 items-center justify-center rounded-full ${
                tab === n.id && !searching ? "bg-[#c2e7d7] text-[#01482f]" : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <LucideGlyph name={n.glyph} size={18} />
            </span>
            <span className={`text-[10px] font-medium ${tab === n.id && !searching ? "text-slate-900 dark:text-slate-100" : "text-slate-500 dark:text-slate-400"}`}>
              {n.label}
            </span>
          </button>
        ))}
      </nav>
    </div>
  );
}

/* ---------------- Ubuntu App Center ---------------- */

type UbuntuPage = "explore" | "installed" | string; // string = genre id

export function UbuntuStore({ m }: { m: StoreModel }) {
  const [page, setPage] = useState<UbuntuPage>("explore");
  if (m.detailApp) return <AppDetail m={m} app={m.detailApp} kind="ubuntu" />;
  const sections = groupSections(m.apps);
  const searching = m.query.trim().length > 0;
  const pageApps = page === "explore" || page === "installed" ? m.apps : m.apps.filter((a) => genreOf(a.id) === page);
  const navItem = (id: UbuntuPage, label: string, glyph?: string, genreId?: string) => (
    <button
      key={id}
      onClick={() => setPage(id)}
      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13.5px] ${
        page === id && !searching ? "bg-[#e95420]/10 font-semibold text-[#c74714]" : "text-slate-700 dark:text-slate-300 hover:bg-black/[0.04]"
      }`}
    >
      {genreId ? <GenreIcon genreId={genreId} size={16} /> : glyph ? <LucideGlyph name={glyph} size={16} /> : null}
      <span className="min-w-0 flex-1 whitespace-nowrap">{label}</span>
      {id === "installed" && m.updatable.length > 0 && (
        <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#e95420] px-1 text-[10px] font-bold text-white">
          {m.updatable.length}
        </span>
      )}
    </button>
  );
  return (
    <div className="flex h-full bg-[#fafafa] dark:bg-slate-900 text-slate-900 dark:text-slate-100">
      <aside className="flex w-[224px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-black/[0.06] bg-[#f0f0f0] dark:bg-slate-800 px-3 py-4">
        <div className="flex items-center gap-2 px-2 pb-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-[#e95420] text-white">
            <LucideGlyph name="shopping-bag" size={17} />
          </span>
          <span className="text-[15px] font-bold">App Center</span>
        </div>
        {navItem("explore", t("探索"), "compass")}
        {navItem("installed", t("インストール済み"), "package")}
        <p className="mb-1 ml-3 mt-5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{t("カテゴリ")}</p>
        {GENRES.map((g) => navItem(g.id, t(g.label), undefined, g.id))}
        <div className="mt-auto flex items-center gap-2.5 px-2 pt-4">
          <UserAvatar m={m} size={30} />
          <span className="min-w-0">
            <span className="block truncate text-[12.5px] font-semibold">{m.userName}</span>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
              {m.installedIds.length} {t("個インストール済み")}
            </span>
          </span>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="px-5 pb-1 pt-4">
          <label className="flex max-w-md items-center gap-2 rounded-full bg-white dark:bg-slate-800 px-3.5 py-2 ring-1 ring-black/10 focus-within:ring-2 focus-within:ring-[#e95420]">
            <span className="text-slate-400">
              <LucideGlyph name="search" size={15} />
            </span>
            <input
              value={m.query}
              onChange={(e) => m.setQuery(e.target.value)}
              placeholder={t("アプリを検索…")}
              aria-label={t("アプリを検索")}
              className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-slate-400"
            />
            {m.query && (
              <button onClick={() => m.setQuery("")} className="text-slate-400 hover:text-slate-600" aria-label={t("検索をクリア")}>
                <LucideGlyph name="x" size={14} />
              </button>
            )}
          </label>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-2">
          <StoreNotices m={m} />
          {searching ? (
            <div className="mt-3">
              <SearchResults m={m} kind="ubuntu" />
            </div>
          ) : page === "installed" ? (
            <div className="mt-2 flex flex-col gap-5">
              {m.updatable.length > 0 && (
                <section>
                  <h2 className="mb-2 text-[15px] font-semibold">
                    {t("アップデート")} <span className="text-xs font-normal text-slate-400">{m.updatable.length} {t("件")}</span>
                  </h2>
                  <div className="grid grid-cols-1 gap-2.5 min-[1500px]:grid-cols-2">
                    {m.updatable.map((app) => (
                      <UbuntuCard key={app.id} m={m} app={app} />
                    ))}
                  </div>
                </section>
              )}
              <section>
                <h2 className="mb-2 text-[15px] font-semibold">
                  {t("インストール済み")} <span className="text-xs font-normal text-slate-400">{m.installedIds.length} {t("個")}</span>
                </h2>
                <div className="grid grid-cols-1 gap-2.5 min-[1500px]:grid-cols-2">
                  {m.installedIds
                    .map((id) => m.apps.find((a) => a.id === id))
                    .filter((a): a is AppDef => !!a)
                    .map((app) => (
                      <UbuntuCard key={app.id} m={m} app={app} />
                    ))}
                </div>
                {m.installedIds.length === 0 && <p className="py-4 text-sm text-slate-500 dark:text-slate-400">{t("まだ何もインストールされていません")}</p>}
              </section>
              <StoreUtilities m={m} />
            </div>
          ) : page === "explore" ? (
            <div className="mt-3 flex flex-col gap-6">
              {m.dailyPick && <FeatureCard m={m} app={m.dailyPick} kind="ubuntu" kicker={t("注目のアプリ")} height="h-48" />}
              {sections.map(({ def, items }) => (
                <section key={def.id}>
                  <h2 className="mb-2 flex items-center gap-2 text-[15px] font-semibold">
                    <GenreIcon genreId={def.id} size={15} /> {t(def.label)}
                    <span className="text-xs font-normal text-slate-400">{items.length} {t("個")}</span>
                    <button onClick={() => setPage(def.id)} className="ml-auto text-xs font-medium text-[#c74714]">
                      {t("すべて表示")}
                    </button>
                  </h2>
                  <div className="grid grid-cols-1 gap-2.5 min-[1500px]:grid-cols-2">
                    {items.slice(0, 4).map((app) => (
                      <UbuntuCard key={app.id} m={m} app={app} />
                    ))}
                  </div>
                </section>
              ))}
              {sections.length === 0 && <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t("該当するアプリがありません")}</p>}
            </div>
          ) : (
            <div className="mt-2">
              <h1 className="mb-3 text-lg font-bold">{t(genreDef(page).label)}</h1>
              <div className="grid grid-cols-1 gap-2.5 min-[1500px]:grid-cols-2">
                {pageApps.map((app) => (
                  <UbuntuCard key={app.id} m={m} app={app} />
                ))}
              </div>
              {pageApps.length === 0 && <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t("該当するアプリがありません")}</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
