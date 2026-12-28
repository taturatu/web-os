import {
  getSettings,
  saveWallpaperLinkState,
  setShellTheme,
  updateSettings,
  wallpaperSignature,
  type OsSkinId,
  type ShellTheme,
} from "./settings";

/**
 * OS skin bundles (2026-12-28): one-click appearance switch that
 * changes the shell theme, wallpaper, accent colour and glass effect
 * together, so the desktop (and the phone shell variant, if any)
 * changes its whole look in one tap.
 *
 *  - macos  — macOS 風 (上メニューバー + 下ドック, signal lights)
 *  - win11  — Windows 11 風 (中央タスクバー + すりガラス)
 *  - win95  — レトロ Win95 風 (グレー + 青タイトルバー + 角なし)
 *  - cyber  — サイバーパンク風 (ネオン + 走査線 + 暗いガラス)
 */

export interface OsSkinDef {
  id: OsSkinId;
  /** Display name (proper noun or translated short label). */
  name: string;
  /** One-line description (Japanese source string). */
  description: string;
  /** Japanese source string shown on the skin card. */
  tagline: string;
  theme: ShellTheme;
  wallpaperId: string;
  accent: string;
  /** Glass (backdrop blur) on window surfaces. */
  glass: boolean;
  /** Emoji/glyph for the skin card. */
  glyph: string;
}

export const OS_SKINS: OsSkinDef[] = [
  {
    id: "macos",
    name: "macOS 風",
    description: "上メニューバー＋下ドック、信号機ボタン、半透明ガラス",
    tagline: "macOS",
    theme: "macos",
    wallpaperId: "macwave",
    accent: "#0a84ff",
    glass: true,
    glyph: "🍎",
  },
  {
    id: "win11",
    name: "Windows 11 風",
    description: "中央寄せタスクバー、角丸とすりガラスのパネル",
    tagline: "Windows 11",
    theme: "win11",
    wallpaperId: "bloom",
    accent: "#2563eb",
    glass: true,
    glyph: "🪟",
  },
  {
    id: "win95",
    name: "レトロ Win95 風",
    description: "グレーの立体ボタン、青いタイトルバー、ティールの背景",
    tagline: "Windows 95",
    theme: "win95",
    wallpaperId: "win95teal",
    accent: "#000080",
    glass: false,
    glyph: "💾",
  },
  {
    id: "cyber",
    name: "サイバーパンク風",
    description: "ネオンの発光枠、暗いガラス窓、走査線のオーバーレイ",
    tagline: "Cyberpunk",
    theme: "cyber",
    wallpaperId: "cyberneon",
    accent: "#d946ef",
    glass: true,
    glyph: "🌆",
  },
];

export function isOsSkinId(v: unknown): v is OsSkinId {
  return typeof v === "string" && OS_SKINS.some((s) => s.id === v);
}

export function osSkinOf(id: OsSkinId): OsSkinDef {
  return OS_SKINS.find((s) => s.id === id) ?? OS_SKINS[0];
}

/** Find a skin by id, name, theme id or loose keyword ("レトロ", "サイバー"…). */
export function findOsSkin(query: string): OsSkinDef | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const exact = OS_SKINS.find(
    (s) => s.id === q || s.theme === q || s.name.toLowerCase() === q || s.tagline.toLowerCase() === q,
  );
  if (exact) return exact;
  if (q.includes("レトロ") || q.includes("95") || q.includes("win95")) return osSkinOf("win95");
  if (q.includes("サイバー") || q.includes("cyber") || q.includes("ネオン")) return osSkinOf("cyber");
  if (q.includes("win11") || q.includes("ウィンドウズ11") || q.includes("11")) return osSkinOf("win11");
  if (q.includes("mac") || q.includes("マック")) return osSkinOf("macos");
  return null;
}

/**
 * Apply a skin bundle: wallpaper + accent + glass + remembered skin id
 * are persisted first, then the shell theme goes through setShellTheme
 * (which honours the Chromebook-mode linkage and may reload — the
 * other fields are already stored by then).
 *
 * The wallpaper link state is latched to "customized" before the theme
 * change so Desktop's theme-default wallpaper linkage does not
 * overwrite the skin's own wallpaper.
 */
export function applyOsSkin(id: OsSkinId): void {
  const skin = osSkinOf(id);
  updateSettings({
    wallpaperId: skin.wallpaperId,
    accent: skin.accent,
    windowGlass: skin.glass,
    osSkin: skin.id,
  });
  try {
    saveWallpaperLinkState({
      sig: wallpaperSignature(getSettings()),
      customized: true,
    });
  } catch {
    /* best-effort: the wallpaper is already persisted */
  }
  setShellTheme(skin.theme);
}
