import { useState } from "react";
import { APPS, appById } from "../apps/registry";
import { useWindowManager } from "../wm/WindowManager";
import { useInstalledApps } from "../lib/installedApps";
import { useIsMobile } from "../lib/useIsMobile";
import { useOsSettings } from "../lib/settings";
import { getWispUrl } from "../lib/wisp";
import { lockNow, useUsers } from "../lib/users";
import AppIcon from "./AppIcon";

/**
 * Windows 10 style Start menu:
 *  - left rail: user at the top; settings / power at the bottom
 *  - middle: alphabetical app list (installed apps)
 *  - right: live-tile style pinned area
 * Power opens a small flyout (lock — always available, with or without
 * a password — user switch, reload) — the Win10 placement for
 * account/power actions.
 */
export default function StartMenu() {
  const wm = useWindowManager();
  const settings = useOsSettings();
  const { installed } = useInstalledApps();
  const { active } = useUsers();
  const isMobile = useIsMobile();
  const [powerOpen, setPowerOpen] = useState(false);
  if (!wm.startOpen) return null;

  const visibleApps = APPS.filter((a) => installed.includes(a.id));
  const tiles = settings.pinnedApps
    .map((id) => APPS.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => a !== undefined && installed.includes(a.id));
  const store = appById("appstore");
  const settingsApp = appById("settings");
  const usersApp = appById("users");

  const open = (id: string) => {
    const app = appById(id);
    wm.openWindow(app.id, app.title, app.icon);
  };

  const doLock = () => {
    wm.setStartOpen(false);
    lockNow();
  };

  const appList = (
    <ul className="min-h-0 flex-1 gap-0.5 overflow-y-auto p-2">
      {visibleApps.map((app) => (
        <li key={app.id}>
          <button
            className={`flex w-full items-center gap-3 rounded text-left hover:bg-white/10 ${
              isMobile ? "px-3 py-2.5" : "px-2.5 py-1.5"
            }`}
            onClick={() => open(app.id)}
          >
            <AppIcon appId={app.id} size={isMobile ? 38 : 30} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{app.title}</span>
              <span className="block truncate text-xs text-slate-400">{app.description}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );

  const tileGrid = (
    <div className={`grid gap-1.5 ${isMobile ? "grid-cols-4" : "grid-cols-3"}`}>
      {tiles.map((app) => (
        <button
          key={app.id}
          className="flex aspect-square flex-col items-start justify-between p-2 text-left text-white transition hover:brightness-125"
          style={{ backgroundColor: settings.accent }}
          onClick={() => open(app.id)}
          title={app.title}
        >
          <AppIcon appId={app.id} size={isMobile ? 30 : 36} />
          <span className="w-full truncate text-[11px] font-medium leading-tight">{app.title}</span>
        </button>
      ))}
      <button
        className="flex aspect-square flex-col items-start justify-between bg-slate-700 p-2 text-left text-white transition hover:brightness-125"
        onClick={() => open(store.id)}
        title={store.title}
      >
        <AppIcon appId={store.id} size={isMobile ? 30 : 36} />
        <span className="w-full truncate text-[11px] font-medium leading-tight">App Store</span>
      </button>
    </div>
  );

  const powerFlyout = powerOpen && (
    <div className="absolute bottom-14 left-12 z-10 w-52 overflow-hidden rounded-md bg-[#242b34] py-1 shadow-2xl ring-1 ring-white/20">
      <button className="block w-full px-4 py-2 text-left text-sm hover:bg-white/10" onClick={doLock}>
        🔒 ロック
      </button>
      <button
        className="block w-full px-4 py-2 text-left text-sm hover:bg-white/10"
        onClick={() => open(usersApp.id)}
      >
        👥 ユーザーを切り替え…
      </button>
      <button
        className="block w-full px-4 py-2 text-left text-sm hover:bg-white/10"
        onClick={() => window.location.reload()}
      >
        🔄 再読み込み
      </button>
    </div>
  );

  const rail = (
    <div className="flex w-12 shrink-0 flex-col items-center justify-between bg-black/25 py-2">
      <div className="flex flex-col items-center gap-1">
        <span
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-lg ring-1 ring-white/20"
          title={active.name}
        >
          {active.icon}
        </span>
        <span className="max-w-11 truncate px-0.5 text-[9px] text-slate-300">{active.name}</span>
      </div>
      <div className="relative flex flex-col items-center gap-1">
        <button
          className="flex h-10 w-10 items-center justify-center rounded hover:bg-white/10"
          onClick={() => open(settingsApp.id)}
          title="設定"
          aria-label="設定"
        >
          ⚙️
        </button>
        <button
          className={`flex h-10 w-10 items-center justify-center rounded hover:bg-white/10 ${powerOpen ? "bg-white/15" : ""}`}
          onClick={() => setPowerOpen((v) => !v)}
          title="電源"
          aria-label="電源"
        >
          ⏻
        </button>
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <div className="absolute inset-x-0 bottom-12 z-[9999] flex max-h-[calc(100%-3.5rem)] flex-col overflow-hidden bg-[#171c22]/98 text-slate-100 shadow-2xl ring-1 ring-white/20 backdrop-blur">
        <div className="relative flex min-h-0 flex-1">
          {rail}
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="border-b border-white/10 px-3 py-2">
              <p className="text-sm font-semibold">ピン留め</p>
            </div>
            <div className="max-h-44 overflow-y-auto p-2">{tileGrid}</div>
            <div className="border-y border-white/10 px-3 py-2">
              <p className="text-sm font-semibold">すべてのアプリ</p>
            </div>
            {appList}
          </div>
          {powerFlyout}
        </div>
        <div className="border-t border-white/10 px-4 py-1.5 text-[11px] text-slate-500">
          Wisp: {getWispUrl()}
        </div>
      </div>
    );
  }

  return (
    <div className="absolute bottom-12 left-0 z-[9999] flex max-h-[calc(100%-3.5rem)] w-[40rem] max-w-[calc(100vw-0.5rem)] flex-col overflow-hidden bg-[#171c22]/98 text-slate-100 shadow-2xl ring-1 ring-white/20 backdrop-blur">
      <div className="relative flex min-h-0" style={{ maxHeight: "34rem" }}>
        {rail}
        <div className="flex w-72 shrink-0 flex-col border-r border-white/10">
          <div className="px-3 pb-1 pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">すべてのアプリ</p>
          </div>
          {appList}
        </div>
        <div className="min-w-0 flex-1 overflow-y-auto p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">ピン留め</p>
          {tileGrid}
          <button
            className="mt-3 w-full rounded bg-white/5 px-3 py-2 text-left text-xs text-sky-300 ring-1 ring-white/10 hover:bg-white/10"
            onClick={() => open(store.id)}
          >
            🛍️ App Store でアプリを追加…
          </button>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            ユーザー: {active.icon} {active.name}
            <br />
            Wisp: {getWispUrl()}
          </p>
        </div>
        {powerFlyout}
      </div>
    </div>
  );
}
