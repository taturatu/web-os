import { useEffect, useState } from "react";
import { appById, appTitle } from "../apps/registry";
import { isPinnedApp, togglePinnedApp } from "../lib/pinnedApps";
import { requestIconPicker } from "../lib/customIcons";
import { useWindowManager } from "../wm/WindowManager";
import { t } from "../lib/i18n";
import { I18nText } from "./I18nText";

/**
 * Pin-menu host (Wave 10 A8): the right-click / long-press menu
 * for one app — "開く" and "ピン留め" toggle. Any surface that
 * lists apps (Start menu skins, desktop icons) calls
 * requestPinMenu(); this single host, mounted once in Desktop,
 * renders the menu so every skin shares the same behaviour.
 */

interface PinMenuReq {
  appId: string;
  x: number;
  y: number;
}

let current: PinMenuReq | null = null;
const listeners = new Set<() => void>();

export function requestPinMenu(appId: string, x: number, y: number): void {
  current = { appId, x, y };
  listeners.forEach((fn) => fn());
}

function closePinMenu(): void {
  current = null;
  listeners.forEach((fn) => fn());
}

export default function PinMenuHost() {
  const wm = useWindowManager();
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((n) => n + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);

  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePinMenu();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current]);

  if (!current) return null;
  const app = appById(current.appId);
  if (!app) return null;
  const pinned = isPinnedApp(current.appId);
  const req = current;
  return (
    <div
      className="fixed inset-0 z-[10060]"
      onClick={closePinMenu}
      onContextMenu={(e) => {
        e.preventDefault();
        closePinMenu();
      }}
    >
      <div
        className="os-panel absolute min-w-52 overflow-hidden rounded-xl py-1 shadow-2xl backdrop-blur-xl"
        style={{
          left: Math.min(req.x, window.innerWidth - 230),
          top: Math.min(req.y, window.innerHeight - 180),
        }}
        onClick={(e) => e.stopPropagation()}
        role="menu"
      >
        <button
          className="block w-full px-4 py-2 text-left text-sm transition hover:bg-white/10"
          role="menuitem"
          onClick={() => {
            wm.openWindow(app.id, appTitle(app), app.icon);
            wm.setStartOpen(false);
            closePinMenu();
          }}
        >
          {t("開く")}
        </button>
        <button
          className="block w-full px-4 py-2 text-left text-sm transition hover:bg-white/10"
          role="menuitem"
          onClick={() => {
            togglePinnedApp(app.id);
            closePinMenu();
          }}
        >
          {pinned ? t("ピン留めを外す") : <I18nText jp={"ピン留めする"} />}
        </button>
        <button
          className="block w-full px-4 py-2 text-left text-sm transition hover:bg-white/10"
          role="menuitem"
          onClick={() => {
            requestIconPicker(app.id);
            closePinMenu();
          }}
        >
          {t("アイコンを変更")}
        </button>
      </div>
    </div>
  );
}
