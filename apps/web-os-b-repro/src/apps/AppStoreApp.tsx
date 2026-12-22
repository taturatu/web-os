import { useMemo, useState } from "react";
import { APPS, GENRES, genreDef, genreOf, type AppDef } from "./registry";
import { compareVersions } from "./appVersions";
import { PINNED_APPS, useInstalledApps } from "../lib/installedApps";
import { cancelInstall, startInstall, useInstallFlow } from "../lib/installFlow";
import { useAppUpdates } from "../lib/appUpdates";
import { useOnlineStatus } from "../lib/useOnline";
import { downloadBuildInBackground, downloadedBuildId, useBgDownload } from "../lib/bgDownload";
import { useWindowManager } from "../wm/WindowManager";
import AppIcon, { GenreIcon } from "../components/AppIcon";
import { openWhatsNewWindow } from "./WhatsNewApp";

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
  const flow = useInstallFlow();
  const updates = useAppUpdates();
  const online = useOnlineStatus();
  const bg = useBgDownload();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"all" | "installed">("all");
  const [genre, setGenre] = useState<string>("all");

  // A newer OS build exists on the server but this device has not
  // background-downloaded it yet — offer the same download the
  // back-online prompt offers (lib/bgDownload).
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
    () => APPS.filter((app) => app.id !== "appstore" && hasUpdate(app)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [installed, updates.manifest, flow.states],
  );

  const updateAll = () => {
    for (const app of updatable) {
      if (!flow.states.has(app.id)) startInstall(app.id, updates.latestVersionOf(app.id));
    }
  };

  // Base list after the tab + search filters (genre filter applied later so
  // the genre chips can show per-genre counts for the current view).
  const base = useMemo(() => {
    const q = query.trim().toLowerCase();
    return APPS.filter((app) => app.id !== "appstore")
      .filter((app) => tab === "all" || installed.includes(app.id))
      .filter(
        (app) =>
          !q ||
          app.title.toLowerCase().includes(q) ||
          app.description.toLowerCase().includes(q),
      );
  }, [query, tab, installed]);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const app of base) m.set(genreOf(app.id), (m.get(genreOf(app.id)) ?? 0) + 1);
    return m;
  }, [base]);

  const visibleGenres = useMemo(
    () => GENRES.filter((g) => (counts.get(g.id) ?? 0) > 0),
    [counts],
  );

  const sections = useMemo(() => {
    if (genre !== "all") {
      const items = base.filter((app) => genreOf(app.id) === genre);
      return items.length ? [{ def: genreDef(genre), items }] : [];
    }
    return visibleGenres
      .map((def) => ({ def, items: base.filter((app) => genreOf(app.id) === def.id) }))
      .filter((s) => s.items.length > 0);
  }, [base, genre, visibleGenres]);

  const totalShown = sections.reduce((n, s) => n + s.items.length, 0);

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
            <span className="truncate text-sm font-medium">{app.title}</span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/5 px-2 py-px text-[10px] text-slate-400">
              <GenreIcon genreId={g.id} size={11} /> {g.label}
            </span>
            <span className="shrink-0 text-[10px] tabular-nums text-slate-500">
              v{has ? installedVersion(app.id) : app.version}
            </span>
            {(() => {
              const size = updates.appSizeOf(app.id);
              if (size === undefined) return null;
              return (
                <span
                  className="shrink-0 text-[10px] tabular-nums text-slate-500"
                  title="ビルド時に実測した、このアプリの実際の容量です"
                >
                  {size === 0 ? "OS同梱" : formatBytes(size)}
                </span>
              );
            })()}
            {upd && (
              <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-px text-[10px] font-semibold text-amber-300">
                更新 v{latest} あり
              </span>
            )}
          </span>
          <span className="mt-0.5 line-clamp-2 text-xs leading-snug text-slate-400">
            {app.description}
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
                    <span className="mt-1 block text-[11px] tabular-nums text-slate-400">
                      {st.sizeMB > 0
                        ? `${(st.progress * st.sizeMB).toFixed(2)} MB / ${st.sizeMB.toFixed(2)} MB ・ ${Math.round(st.progress * 100)}%`
                        : `${Math.round(st.progress * 100)}%`}
                    </span>
                  </span>
                  <button
                    onClick={() => cancelInstall(app.id)}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs text-slate-300 hover:bg-white/20"
                    title="キャンセル"
                    aria-label="ダウンロードをキャンセル"
                  >
                    ✕
                  </button>
                </span>
              ) : (
                <span className="flex items-center gap-2 text-xs text-slate-300">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-sky-400" />
                  インストール中…
                </span>
              )
            ) : has ? (
              <>
                {upd && (
                  <button
                    onClick={() => startInstall(app.id, latest)}
                    disabled={!online}
                    title={online ? undefined : "オフラインでは更新できません"}
                    className="rounded-full bg-amber-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    更新
                  </button>
                )}
                <button
                  onClick={() => wm.openWindow(app.id, app.title, app.icon)}
                  className="rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-sky-300 hover:bg-white/20"
                >
                  開く
                </button>
                <button
                  onClick={() => uninstall(app.id)}
                  disabled={pinned}
                  className="rounded-full bg-white/5 px-3.5 py-1.5 text-xs text-red-300 hover:bg-red-500/20 disabled:opacity-40"
                  title={pinned ? "このアプリは削除できません" : "アンインストール"}
                >
                  削除
                </button>
                <button
                  onClick={() => updates.setMode(app.id, mode === "auto" ? "manual" : "auto")}
                  className={`ml-auto rounded-full px-2.5 py-2 text-[11px] ${
                    mode === "auto" ? "text-sky-300 hover:bg-white/10" : "text-amber-300 hover:bg-white/10"
                  }`}
                  title={
                    mode === "auto"
                      ? "自動更新：オン（更新は裏で静かに当たります）。タップで手動に切替"
                      : "手動更新：更新はここに残り、押した時だけ当たります。タップで自動に切替"
                  }
                >
                  {mode === "auto" ? "🔁 自動更新" : "✋ 手動更新"}
                </button>
              </>
            ) : (
              <button
                onClick={() => startInstall(app.id)}
                disabled={!online}
                title={online ? undefined : "オフラインではインストールできません"}
                className="rounded-full bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                入手
              </button>
            )}
          </span>
        </span>
      </li>
    );
  };

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100">
      <div className="border-b border-white/10 px-4 pb-3 pt-4">
        <div className="flex items-center gap-2 phone-wrap">
          <AppIcon appId="appstore" size={30} />
          <h1 className="text-lg font-semibold">App Store</h1>
          <span className="ml-auto text-xs text-slate-400">
            {installed.length} 個インストール済み / 全 {APPS.length} アプリ
          </span>
        </div>
        <div className="mt-3 flex gap-2 phone-stack">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="アプリを検索…"
            className="min-w-0 flex-1 rounded-full bg-slate-800 px-4 py-2 text-sm outline-none ring-sky-500 placeholder:text-slate-500 focus:ring-2"
          />
          <div className="flex shrink-0 overflow-hidden rounded-full bg-slate-800 text-xs">
            <button
              onClick={() => setTab("all")}
              className={`px-3 py-2 ${tab === "all" ? "bg-sky-600 text-white" : "text-slate-300"}`}
            >
              すべて
            </button>
            <button
              onClick={() => setTab("installed")}
              className={`px-3 py-2 ${tab === "installed" ? "bg-sky-600 text-white" : "text-slate-300"}`}
            >
              インストール済み
            </button>
          </div>
        </div>
        {updatable.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2 ring-1 ring-amber-500/30">
            <span className="text-xs font-semibold text-amber-200">
              🔄 更新が {updatable.length} 件あります
            </span>
            <span className="text-[11px] text-amber-200/70">
              {updatable.map((a) => a.title).join("、")}
            </span>
            <button
              onClick={updateAll}
              disabled={!online}
              title={online ? undefined : "オフラインでは更新できません"}
              className="ml-auto shrink-0 rounded-full bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              すべて更新
            </button>
          </div>
        )}
        {!online && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-slate-500/10 px-3 py-2 ring-1 ring-slate-400/30">
            <span className="text-xs font-semibold text-slate-200">
              📴 オフラインです
            </span>
            <span className="text-[11px] text-slate-400">
              アプリのインストール・更新はオンラインでお試しください。インストール済みのアプリはそのまま使えます。
            </span>
          </div>
        )}
        {buildPendingDownload && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-sky-500/10 px-3 py-2 ring-1 ring-sky-500/30">
            <span className="text-xs font-semibold text-sky-200">
              📥 新しいバージョンの Web OS があります
            </span>
            <span className="text-[11px] text-sky-200/70">
              {buildDownloading
                ? `ダウンロード中… ${bg.done} / ${bg.total} ファイル`
                : "ダウンロードしておくと、次回起動で新しいバージョンが当たります（オフラインでも使えるようになります）"}
            </span>
            <button
              onClick={() => updates.manifest && void downloadBuildInBackground(updates.manifest)}
              disabled={!online || buildDownloading}
              className="ml-auto shrink-0 rounded-full bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              バックグラウンドでダウンロード
            </button>
          </div>
        )}
        {/* genre filter chips */}
        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            onClick={() => setGenre("all")}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ${
              genre === "all" ? "bg-sky-600 text-white" : "bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            すべて <span className="opacity-70">{base.length}</span>
          </button>
          {visibleGenres.map((g) => (
            <button
              key={g.id}
              onClick={() => setGenre(genre === g.id ? "all" : g.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
                genre === g.id ? "bg-sky-600 text-white" : "bg-white/5 text-slate-300 hover:bg-white/10"
              }`}
            >
              <GenreIcon genreId={g.id} size={13} /> {g.label}{" "}
              <span className="opacity-70">{counts.get(g.id)}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {(updates.whatsNew.length > 0 || updates.history.some((m) => m.whatsnew)) && (
          <section className="mb-5">
            <h2 className="mb-2 flex items-center gap-2 px-0.5 text-sm font-semibold text-slate-200">
              ✨ 新機能
              <button
                onClick={() => openWhatsNewWindow(wm)}
                className="ml-auto rounded-full bg-sky-600/20 px-3 py-1 text-[11px] font-semibold text-sky-300 ring-1 ring-sky-500/40 hover:bg-sky-600/40"
              >
                大きく開く
              </button>
            </h2>
            {updates.whatsNew.length === 0 && (
              <p className="px-0.5 text-xs text-slate-500">
                新しい紹介はありません。「大きく開く」から過去の新機能紹介が見られます。
              </p>
            )}
            <div className="flex flex-col gap-2">
              {updates.whatsNew.map((wn) => (
                <div key={wn.buildId} className="relative rounded-2xl bg-sky-500/10 p-3 ring-1 ring-sky-500/25">
                  <div className="flex items-baseline gap-2 pr-8">
                    <span className="text-sm font-semibold text-sky-200">アップデート {wn.release}</span>
                  </div>
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs leading-relaxed text-slate-300">
                    {wn.notes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                  <button
                    onClick={() => updates.dismissWhatsNew(wn.buildId)}
                    className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-white/10 hover:text-slate-200"
                    aria-label="新機能紹介を閉じる"
                    title="閉じる"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
        {sections.map(({ def, items }) => (
          <section key={def.id} className="mb-5 last:mb-1">
            <h2 className="mb-2 flex items-center gap-2 px-0.5 text-sm font-semibold text-slate-200">
              <GenreIcon genreId={def.id} size={15} /> {def.label}
              <span className="text-xs font-normal text-slate-500">{items.length} 個</span>
            </h2>
            <ul className="grid grid-cols-1 gap-2 min-[560px]:grid-cols-2 2xl:grid-cols-3">
              {items.map(renderCard)}
            </ul>
          </section>
        ))}
        {totalShown === 0 && (
          <p className="px-4 py-8 text-center text-sm text-slate-500">
            該当するアプリがありません
          </p>
        )}
      </div>

      <div className="border-t border-white/10 px-4 py-2 text-[11px] text-slate-500">
        アンインストールしてもアプリのデータ（メモ・設定など）は消えません。再インストールすれば元に戻ります。
      </div>
    </div>
  );
}
