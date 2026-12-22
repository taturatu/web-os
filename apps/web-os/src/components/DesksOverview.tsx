import { useEffect, useState } from "react";
import { useWindowManager, MAX_DESKS, type DeskState, type WindowState } from "../wm/WindowManager";
import { appById, appTitle } from "../apps/registry";
import AppIcon, { LucideGlyph } from "./AppIcon";
import { useOsSettings, wallpaperFxFilter, wallpaperOf } from "../lib/settings";
import { useWallpaperChoices } from "../lib/supporterRewards";
import { t } from "../lib/i18n";

/**
 * Virtual-desks overview (2026-12-03 as a Chromebook-mode feature
 * — the owner pointed out a real Chromebook has Desks and the
 * shelf even shows the current desk's name; generalized to every
 * mode in Wave 3, 2026-12-12). Modelled on the real ChromeOS overview:
 * a dimmed screen with the desk cards across the top. Each card is a
 * live mini-map of that desk — window rectangles at their real
 * proportional geometry with the app's icon — not a screenshot, so
 * it is always current. Clicking a card travels to that desk; the ×
 * closes a desk (its windows move to the neighbouring desk, they are
 * never closed); the + card creates a desk (max MAX_DESKS, the real
 * ChromeOS cap). Window chips under a card can be dragged onto
 * another card to move that window there.
 */
export default function DesksOverview() {
  const wm = useWindowManager();
  const settings = useOsSettings();
  const wpChoices = useWallpaperChoices(true);
  const wpFx = wallpaperFxFilter(settings);
  const [dragWin, setDragWin] = useState<string | null>(null);
  const [dropDesk, setDropDesk] = useState<string | null>(null);

  useEffect(() => {
    if (!wm.desksOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") wm.setDesksOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [wm]);

  if (!wm.desksOpen) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const CARD_W = 232;
  const CARD_H = 132;

  const windowsOn = (deskId: string): WindowState[] =>
    wm.windows.filter((w) => (w.deskId ?? wm.desks[0]?.id) === deskId);

  /** Wave 12: a desk's effective wallpaper — its own preset when
   *  it has one, else the global wallpaper (custom image
   *  included). The card paints it as the thumbnail background,
   *  with the wallpaper blur / dim applied just like the real
   *  desktop. */
  const deskWallpaper = (desk: DeskState) =>
    desk.wallpaperId ? wallpaperOf({ ...settings, wallpaperId: desk.wallpaperId }) : wallpaperOf(settings);

  return (
    <div
      className="shell-overlay-in absolute inset-0 z-[9600] bg-slate-950/55 text-slate-100 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) wm.setDesksOpen(false);
      }}
      role="dialog"
      aria-label={t("デスク一覧")}
    >
      <div className="flex flex-wrap items-start justify-center gap-5 px-8 pt-12">
        {wm.desks.map((desk, deskIdx) => {
          const wins = windowsOn(desk.id);
          const isActive = desk.id === wm.activeDeskId;
          return (
            <div key={desk.id} className="flex w-[232px] flex-col items-center">
              <div
                className={`relative w-full overflow-hidden rounded-xl bg-gradient-to-br from-slate-700 to-slate-900 shadow-xl transition ${
                  isActive ? "ring-2 ring-sky-400" : "ring-1 ring-white/25 hover:ring-white/60"
                } ${dropDesk === desk.id ? "ring-2 ring-emerald-400" : ""}`}
                style={{ width: CARD_W, height: CARD_H }}
                onClick={() => {
                  wm.switchDesk(desk.id);
                  wm.setDesksOpen(false);
                }}
                onDragOver={(e) => {
                  if (dragWin) {
                    e.preventDefault();
                    setDropDesk(desk.id);
                  }
                }}
                onDragLeave={() => setDropDesk((d) => (d === desk.id ? null : d))}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragWin) wm.moveWindowToDesk(dragWin, desk.id);
                  setDragWin(null);
                  setDropDesk(null);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    wm.switchDesk(desk.id);
                    wm.setDesksOpen(false);
                  }
                }}
                aria-label={desk.name}
              >
                {/* Wave 12 thumbnail: the desk's effective
                    wallpaper fills the card; the window rectangles
                    below paint over it at their real geometry. */}
                <span
                  aria-hidden
                  className={`absolute inset-0 ${deskWallpaper(desk).className}`}
                  style={{
                    backgroundImage:
                      !desk.wallpaperId && settings.wallpaperImage
                        ? `url(${settings.wallpaperImage})`
                        : undefined,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                    filter: wpFx,
                  }}
                />
                {wins.map((w) => (
                  <span
                    key={w.id}
                    className={`absolute flex items-start justify-start rounded-[4px] bg-white/18 p-1 ring-1 ring-white/35 ${
                      w.minimized ? "opacity-45" : ""
                    }`}
                    style={{
                      left: `${(w.x / vw) * 100}%`,
                      top: `${(w.y / vh) * 100}%`,
                      width: `${Math.max(9, (w.width / vw) * 100)}%`,
                      height: `${Math.max(12, (w.height / vh) * 100)}%`,
                    }}
                  >
                    <AppIcon appId={w.appId} size={13} fallback={w.icon} />
                  </span>
                ))}
                {wm.desks.length > 1 && (
                  <button
                    className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-xs text-slate-200 transition after:absolute after:-inset-2 after:content-[''] hover:bg-[#e81123] hover:text-white active:scale-[0.97]"
                    onClick={(e) => {
                      e.stopPropagation();
                      wm.closeDesk(desk.id);
                    }}
                    title={t("デスクを閉じる")}
                    aria-label={t("デスクを閉じる")}
                  >
                    <LucideGlyph name="x" size={12} />
                  </button>
                )}
              </div>
              <span className={`mt-2 max-w-full truncate text-sm ${isActive ? "font-semibold text-white" : "text-slate-300"}`}>
                {desk.name}
              </span>
              <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                {t("壁紙")}
                <select
                  className="min-h-10 max-w-[168px] rounded-md bg-slate-800 px-2 text-xs text-slate-100 ring-1 ring-white/15"
                  value={desk.wallpaperId ?? ""}
                  onChange={(e) => wm.setDeskWallpaper(desk.id, e.target.value || null)}
                  aria-label={t("「{name}」の壁紙", { name: desk.name })}
                >
                  <option value="">{t("全体と同じ")}</option>
                  {wpChoices.map(({ preset, locked }) => (
                    <option key={preset.id} value={preset.id} disabled={locked}>
                      {locked ? t("限定壁紙（未解除）") : t(preset.name)}
                    </option>
                  ))}
                </select>
              </label>
              {wm.desks.length > 1 && (
                <div className="mt-1 flex items-center gap-1">
                  <button
                    type="button"
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-sm text-slate-200 ring-1 ring-white/15 transition hover:bg-white/20 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
                    onClick={() => wm.moveDesk(desk.id, -1)}
                    disabled={deskIdx === 0}
                    title={t("左へ移動")}
                    aria-label={t("「{name}」を左へ移動", { name: desk.name })}
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-sm text-slate-200 ring-1 ring-white/15 transition hover:bg-white/20 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
                    onClick={() => wm.moveDesk(desk.id, 1)}
                    disabled={deskIdx === wm.desks.length - 1}
                    title={t("右へ移動")}
                    aria-label={t("「{name}」を右へ移動", { name: desk.name })}
                  >
                    ▶
                  </button>
                </div>
              )}
              {wins.length > 0 && (
                <div className="mt-1.5 flex max-w-full flex-wrap justify-center gap-1">
                  {wins.map((w) => {
                    const def = appById(w.appId);
                    const name = def ? appTitle(def) : w.title;
                    return (
                      <span
                        key={w.id}
                        className={`flex cursor-grab items-center gap-1 rounded-full bg-white/10 py-0.5 pl-1 pr-2 ring-1 ring-white/15 transition hover:bg-white/20 ${
                          dragWin === w.id ? "opacity-40" : ""
                        }`}
                        draggable
                        onDragStart={(e) => {
                          setDragWin(w.id);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onDragEnd={() => {
                          setDragWin(null);
                          setDropDesk(null);
                        }}
                        title={name}
                      >
                        <AppIcon appId={w.appId} size={14} fallback={w.icon} />
                        <span className="max-w-24 truncate text-[10px] leading-tight">{name}</span>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
        <div className="flex w-[232px] flex-col items-center">
          <button
            className="flex w-full flex-col items-center justify-center gap-2 rounded-xl bg-white/5 text-slate-300 ring-1 ring-dashed ring-white/30 transition hover:bg-white/12 hover:text-white active:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
            style={{ width: CARD_W, height: CARD_H }}
            onClick={() => wm.createDesk()}
            disabled={wm.desks.length >= MAX_DESKS}
            title={t("新しいデスク")}
            aria-label={t("新しいデスク")}
          >
            <span className="text-3xl font-light leading-none">＋</span>
          </button>
          <span className="mt-2 text-sm text-slate-300">{t("新しいデスク")}</span>
        </div>
      </div>
      <p className="mt-8 text-center text-xs text-slate-400">
        {t("デスクを選ぶと切り替わります。ウィンドウのチップは別のデスクへドラッグできます。")}
      </p>
    </div>
  );
}
