import { useEffect, useRef, useState } from "react";
import { useWindowManager } from "../wm/WindowManager";
import { appById, appTitle } from "../apps/registry";
import { shellThemeOf, useOsSettings } from "../lib/settings";
import { useInstalledApps } from "../lib/installedApps";
import { useRecents } from "../lib/recents";
import AppIcon, { LucideGlyph } from "./AppIcon";

import { t } from "../lib/i18n";
/**
 * Task View (Windows 10 / 11): a full-screen overview of every open
 * window — click a card to bring that window to the front, × closes
 * it. Real Windows has shipped this since Windows 10; the Web OS
 * Win10 taskbar had no way to see all windows at once (audit
 * 2026-12-03, theme fidelity pass 2).
 *
 * Open state lives in a tiny module store (the ThemedPanel pattern)
 * so the taskbar trigger and this overlay never need prop drilling.
 */

let overviewOpenState = false;
const overviewListeners = new Set<() => void>();

function setOverviewOpen(next: boolean) {
  if (overviewOpenState === next) return;
  overviewOpenState = next;
  overviewListeners.forEach((fn) => fn());
}

export function toggleWindowOverview() {
  setOverviewOpen(!overviewOpenState);
}
export function closeWindowOverview() {
  setOverviewOpen(false);
}
export function useWindowOverviewOpen(): boolean {
  const [open, setOpen] = useState(overviewOpenState);
  useEffect(() => {
    const fn = () => setOpen(overviewOpenState);
    overviewListeners.add(fn);
    return () => {
      overviewListeners.delete(fn);
    };
  }, []);
  return open;
}

/** "3分前" / "2時間前" / "昨日" style relative label for the
 *  timeline rows (same idiom as the Win11 Start recents). */
function relTime(ts: number): string {
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return t("たった今");
  if (min < 60) return `${min}${t("分前")}`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours}${t("時間前")}`;
  const days = Math.floor(hours / 24);
  return `${days}${t("日前")}`;
}

/**
 * Real window preview (Wave 6): a scaled clone of the window's
 * live DOM (WindowFrame stamps data-win-id on its section), so the
 * card shows the app's actual current surface instead of a generic
 * placeholder. Heavy/live media (iframe / video / canvas / audio)
 * are swapped for neutral blocks in the clone — cloning them would
 * reload streams and repaint canvases for no benefit. Minimized
 * and off-desk windows have no measurable layout, so they fall
 * back to the large app icon.
 */
function WindowPreview({
  winId,
  minimized,
  children,
}: {
  winId: string;
  minimized: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (minimized) return;
    const host = ref.current;
    if (!host) return;
    const orig = document.querySelector<HTMLElement>(
      `section[data-win-id="${winId}"]`,
    );
    if (!orig || orig.offsetWidth === 0 || orig.offsetHeight === 0) return;
    const clone = orig.cloneNode(true) as HTMLElement;
    clone
      .querySelectorAll("iframe, video, canvas, audio")
      .forEach((n) => {
        const el = n as HTMLElement;
        const ph = document.createElement("div");
        ph.style.cssText = `width:${el.offsetWidth}px;height:${el.offsetHeight}px;background:rgba(255,255,255,0.08);flex:none;`;
        el.replaceWith(ph);
      });
    clone.removeAttribute("id");
    clone.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
    const w = orig.offsetWidth;
    const h = orig.offsetHeight;
    const scale = Math.min(host.clientWidth / w, host.clientHeight / h);
    clone.style.cssText += `;position:absolute;left:0;top:0;width:${w}px;height:${h}px;transform:scale(${scale});transform-origin:top left;pointer-events:none;display:flex;z-index:1;margin:0;`;
    host.appendChild(clone);
    setReady(true);
    return () => {
      clone.remove();
    };
  }, [winId, minimized]);
  return (
    <div ref={ref} className="relative h-36 w-full overflow-hidden bg-black/40">
      {!ready && (
        <div className="absolute inset-0 flex items-center justify-center">
          {children}
        </div>
      )}
    </div>
  );
}

export default function WindowOverview() {
  const wm = useWindowManager();
  const open = useWindowOverviewOpen();
  const settings = useOsSettings();
  const { installed } = useInstalledApps();
  const recents = useRecents();
  const theme = shellThemeOf(settings);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeWindowOverview();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open ]);

  if (!open) return null;
  const wins = [...wm.windows].sort((a, b) => b.z - a.z);

  // Win10 Timeline (pass 3): below the window cards, the real
  // recents (lib/recents — recorded on every open) grouped by
  // day, exactly what Win10's Task View grew underneath the
  // window grid. Win11 keeps the plain grid (its Task View has
  // no timeline). Entries for uninstalled or unregistered apps
  // are dropped; activating a row focuses the live window when
  // one exists and reopens the app otherwise.
  const showTimeline = theme === "win10";
  const timeline = showTimeline
    ? recents.filter((r) => {
        const def = appById(r.appId);
        return def !== undefined && installed.includes(r.appId);
      })
    : [];
  const dayStart = (ts: number) => {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const todayStart = dayStart(Date.now());
  const groups: { label: string; entries: typeof timeline }[] = [
    { label: t("今日"), entries: timeline.filter((r) => dayStart(r.last) >= todayStart) },
    {
      label: t("昨日"),
      entries: timeline.filter((r) => dayStart(r.last) === todayStart - 86400000),
    },
    { label: t("それ以前"), entries: timeline.filter((r) => dayStart(r.last) < todayStart - 86400000) },
  ].filter((g) => g.entries.length > 0);
  const activateRecent = (appId: string) => {
    const def = appById(appId);
    if (!def) return;
    const live = [...wm.windows].filter((w) => w.appId === appId).sort((a, b) => b.z - a.z)[0];
    if (live) wm.focusWindow(live.id);
    else wm.openWindow(appId, appTitle(def), def.icon);
    closeWindowOverview();
  };

  return (
    <div
      className="shell-overlay-in absolute inset-0 z-[9600] flex flex-col bg-slate-950/70 text-slate-100 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeWindowOverview();
      }}
    >
      <p className="px-8 pb-1 pt-8 text-sm font-semibold uppercase tracking-wide text-slate-300">
        {t("タスクビュー")}
      </p>
      {/* Virtual desks entry (Wave 3: desks generalized beyond
          Chromebook mode). Opens the desks overview, where desks
          can be created, switched and closed. */}
      <div className="flex items-center gap-3 px-8 pb-2">
        <button
          className="rounded-full bg-white/10 px-3.5 py-1.5 text-[13px] font-medium text-slate-100 ring-1 ring-white/20 transition hover:bg-white/20 active:scale-95"
          onClick={() => {
            closeWindowOverview();
            wm.setDesksOpen(true);
          }}
        >
          {t("仮想デスクトップ")}
        </button>
        <span className="text-xs text-slate-400">
          {wm.desks.find((d) => d.id === wm.activeDeskId)?.name ?? ""} /{" "}
          {wm.desks.length}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {wins.length === 0 ? (
          <p className="px-8 pt-6 text-sm text-slate-400">{t("開いているアプリはありません")}</p>
        ) : (
          <div className="grid content-start gap-4 p-8 sm:grid-cols-2 lg:grid-cols-3">
            {wins.map((w, idx) => {
              const def = appById(w.appId);
              const name = def ? appTitle(def) : w.title;
              const isActive = wm.activeId === w.id && !w.minimized;
              return (
                <div
                  key={w.id}
                  className={`shell-tv-card-in group relative flex cursor-pointer flex-col overflow-hidden rounded-md bg-white/10 ring-1 transition hover:bg-white/20 active:bg-white/20 ${
                    isActive ? "ring-2 ring-sky-300" : "ring-white/15"
                  } ${w.minimized ? "opacity-60" : ""}`}
                  style={{ animationDelay: `${Math.min(idx, 11) * 45}ms` }}
                  onClick={() => {
                    wm.focusWindow(w.id);
                    closeWindowOverview();
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    // The nested close button handles its own keys;
                    // only activate when the card itself is the target.
                    if (e.target !== e.currentTarget) return;
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      wm.focusWindow(w.id);
                      closeWindowOverview();
                    }
                  }}
                  title={name}
                >
                  <WindowPreview winId={w.id} minimized={w.minimized}>
                    <AppIcon appId={w.appId} size={56} fallback={w.icon} />
                  </WindowPreview>
                  <span className="flex w-full items-center gap-3 p-3">
                    <AppIcon appId={w.appId} size={28} fallback={w.icon} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{name}</span>
                      {w.minimized && (
                        <span className="block text-xs text-slate-400">{t("最小化中")}</span>
                      )}
                    </span>
                    <button
                      className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-300 transition after:absolute after:-inset-1.5 after:content-[''] hover:bg-[#e81123] hover:text-white active:bg-[#e81123] active:text-white"
                      onClick={(e) => {
                        e.stopPropagation();
                        wm.closeWindow(w.id);
                      }}
                      title={t("閉じる")}
                      aria-label={t("閉じる")}
                    >
                      <LucideGlyph name="x" size={12} />
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        )}
        {showTimeline && groups.length > 0 && (
          <div className="px-8 pb-10">
            <p className="pb-2 text-sm font-semibold uppercase tracking-wide text-slate-300">
              {t("タイムライン")}
            </p>
            {groups.map((g) => (
              <div key={g.label} className="pt-3">
                <p className="pb-2 text-xs font-semibold text-slate-400">{g.label}</p>
                <div className="flex flex-col gap-1.5">
                  {g.entries.map((r) => {
                    const def = appById(r.appId);
                    if (!def) return null;
                    return (
                      <button
                        key={r.appId}
                        className="flex items-center gap-3 rounded-md bg-white/[0.06] px-3 py-2 text-left ring-1 ring-white/10 transition hover:bg-white/[0.14] active:bg-white/20"
                        onClick={() => activateRecent(r.appId)}
                        title={appTitle(def)}
                      >
                        <AppIcon appId={r.appId} size={26} />
                        <span className="min-w-0 flex-1 truncate text-sm">{appTitle(def)}</span>
                        <span className="shrink-0 text-xs text-slate-400">{relTime(r.last)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
