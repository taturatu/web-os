/**
 * Live wallpapers (Wave 8, expanded 2026-12-28): lightweight
 * Canvas-animated wallpapers.
 *
 * A live wallpaper is selected exactly like a static preset — its id
 * lives in OsSettings.wallpaperId — so every existing flow keeps
 * working unchanged:
 *  - picking one goes through updateSettings({ wallpaperId }), which
 *    drops any custom wallpaperImage, exactly like a preset pick;
 *  - the Wave 6 theme-default linkage reads any id that is not a
 *    theme default as a manual pick (wallpaperLooksCustomized), so
 *    choosing a live wallpaper latches the linkage off, same as any
 *    other manual wallpaper change;
 *  - theme packs carry the id (lib/themePack accepts these ids).
 *
 * Rendering lives in components/LiveWallpaper; this module is the
 * dependency-free catalogue so settings-adjacent code (themePack
 * validation) can import it without cycles.
 *
 * 2026-12-28 additions (interactive wallpapers):
 *  - "cursor"     — particles that follow the mouse / finger.
 *  - "daynight"   — a sky whose colours follow the current time of day.
 *  - "visualizer" — an audio-waveform-style equalizer animation.
 */

export type LiveWallpaperKind =
  | "flow"
  | "particles"
  | "waves"
  | "cursor"
  | "daynight"
  | "visualizer";

export interface LiveWallpaperDef {
  /** Stored in OsSettings.wallpaperId. The "live-" prefix keeps the
   *  namespace collision-free with the static WALLPAPERS presets. */
  id: string;
  /** Japanese source string, translated via t() at render time. */
  name: string;
  kind: LiveWallpaperKind;
  /** [deep base, mid tone, bright accent] hex colours. */
  colors: [string, string, string];
}

export const LIVE_WALLPAPERS: LiveWallpaperDef[] = [
  {
    id: "live-flow",
    name: "流れるグラデーション",
    kind: "flow",
    colors: ["#0b1030", "#155e75", "#7c3aed"],
  },
  {
    id: "live-particles",
    name: "漂う粒子",
    kind: "particles",
    colors: ["#050914", "#1e3a5f", "#7dd3fc"],
  },
  {
    id: "live-waves",
    name: "ゆらぐ波",
    kind: "waves",
    colors: ["#04202e", "#0e7490", "#22d3ee"],
  },
  {
    id: "live-cursor",
    name: "追従パーティクル",
    kind: "cursor",
    colors: ["#060b1a", "#2563eb", "#a5f3fc"],
  },
  {
    id: "live-daynight",
    name: "時間で変わる空",
    kind: "daynight",
    colors: ["#0b1a33", "#f59e0b", "#7dd3fc"],
  },
  {
    id: "live-visualizer",
    name: "波形ビジュアライザー",
    kind: "visualizer",
    colors: ["#070312", "#7c3aed", "#22d3ee"],
  },
];

export function isLiveWallpaperId(v: unknown): v is string {
  return typeof v === "string" && LIVE_WALLPAPERS.some((w) => w.id === v);
}

export function liveWallpaperOf(id: string): LiveWallpaperDef | null {
  return LIVE_WALLPAPERS.find((w) => w.id === id) ?? null;
}
