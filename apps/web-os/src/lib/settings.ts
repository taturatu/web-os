import { useEffect, useState } from "react";
import { isFirstRunEver, namespacedKey } from "./users";
import {
  CHROMEBOOK_PINNED_APP_IDS,
  isChromebookMode,
  modeStorageKey,
  modeStorageKeys,
  setChromebookMode,
} from "./chromebookMode";
import type { Lang } from "./i18n";
import {
  trackSettingsChange,
  trackSkinChange,
  trackThemeChange,
  trackWallpaperChange,
} from "./activityAnalytics";

// OS-wide settings shared between the Settings app, Desktop and Taskbar.
// Storage: localStorage. Propagation: a window CustomEvent plus the
// cross-tab "storage" event, consumed through useOsSettings().

export interface WallpaperPreset {
  id: string;
  name: string;
  /** Tailwind gradient classes (literal strings so Tailwind keeps them). */
  className: string;
  glowA: string;
  glowB: string;
}

export const WALLPAPERS: WallpaperPreset[] = [
  {
    id: "midnight",
    name: "Midnight (既定)",
    className: "bg-gradient-to-br from-indigo-950 via-slate-900 to-sky-900",
    glowA: "bg-sky-500/20",
    glowB: "bg-fuchsia-500/10",
  },
  {
    id: "sunset",
    name: "Sunset",
    className: "bg-gradient-to-br from-rose-950 via-orange-900 to-amber-700",
    glowA: "bg-orange-400/25",
    glowB: "bg-pink-500/15",
  },
  {
    id: "forest",
    name: "Forest",
    className: "bg-gradient-to-br from-emerald-950 via-teal-900 to-green-800",
    glowA: "bg-emerald-400/20",
    glowB: "bg-lime-500/10",
  },
  {
    id: "sakura",
    name: "Sakura",
    className: "bg-gradient-to-br from-pink-900 via-rose-800 to-fuchsia-900",
    glowA: "bg-pink-300/25",
    glowB: "bg-rose-400/15",
  },
  {
    id: "mono",
    name: "Monochrome",
    className: "bg-gradient-to-br from-neutral-900 via-zinc-800 to-neutral-950",
    glowA: "bg-white/10",
    glowB: "bg-white/5",
  },
  {
    id: "ocean",
    name: "Deep Ocean",
    className: "bg-gradient-to-br from-blue-950 via-cyan-900 to-teal-950",
    glowA: "bg-cyan-400/20",
    glowB: "bg-blue-500/15",
  },
  {
    // Windows 10 "hero" light: deep blue with a bright window glow.
    id: "hero",
    name: "Hero Blue",
    className: "bg-gradient-to-br from-blue-950 via-blue-800 to-sky-600",
    glowA: "bg-sky-400/25",
    glowB: "bg-blue-300/15",
  },
  {
    // Windows 11 bloom: layered blue petals on a bright azure field.
    id: "bloom",
    name: "Bloom",
    className: "bg-gradient-to-br from-sky-600 via-blue-500 to-cyan-400",
    glowA: "bg-blue-300/30",
    glowB: "bg-cyan-200/20",
  },
  {
    // macOS-style wave: blue through violet into a warm orange edge.
    id: "macwave",
    name: "Mac Wave",
    className: "bg-gradient-to-br from-indigo-700 via-sky-500 to-orange-400",
    glowA: "bg-violet-400/25",
    glowB: "bg-orange-300/20",
  },
  {
    // Ubuntu aubergine: near-black plum deepening to purple.
    id: "plum",
    name: "Aubergine",
    className: "bg-gradient-to-br from-[#2c001e] via-[#5e2750] to-[#77216f]",
    glowA: "bg-[#e95420]/15",
    glowB: "bg-fuchsia-500/10",
  },
  {
    // Pale pastel curves, modelled on the stock ChromeOS wallpaper
    // (2026-12-02): a near-white base with two large, soft colour
    // fields supplied by the glow accents.
    id: "pastel",
    name: "Pastel",
    className: "bg-gradient-to-br from-sky-100 via-rose-50 to-cyan-100",
    glowA: "bg-rose-300/50",
    glowB: "bg-sky-300/50",
  },
  {
    // Retro Windows 95 desktop teal (2026-12-28 OS skins).
    id: "win95teal",
    name: "Win95 Teal",
    className: "bg-[#008080]",
    glowA: "bg-transparent",
    glowB: "bg-transparent",
  },
  {
    // Cyberpunk neon night (2026-12-28 OS skins).
    id: "cyberneon",
    name: "Cyber Neon",
    className: "bg-gradient-to-br from-[#0b0014] via-[#2a0b3d] to-[#04263a]",
    glowA: "bg-fuchsia-500/25",
    glowB: "bg-cyan-400/20",
  },
];

/**
 * Share-reward wallpapers (2026-12-28): unlocked when the user shares
 * an invite link from ShareSheet / the QR view (lib/shareRewards), or
 * when the OS is opened through a ?ref=... invite parameter. They are
 * kept separate from EXCLUSIVE_WALLPAPERS so the ad-gate support
 * unlock and the share reward never entangle.
 */
export const SHARE_WALLPAPERS: WallpaperPreset[] = [
  {
    id: "x-shareneon",
    name: "シェア特典ネオン（限定）",
    className: "bg-gradient-to-br from-[#12002b] via-[#7c1d6f] to-[#00d4ff]",
    glowA: "bg-fuchsia-400/25",
    glowB: "bg-cyan-300/20",
  },
  {
    id: "x-shareaurora",
    name: "シェア特典オーロラ（限定）",
    className: "bg-gradient-to-br from-[#03130f] via-[#0b4f6c] to-[#7c3aed]",
    glowA: "bg-emerald-300/25",
    glowB: "bg-violet-400/20",
  },
  {
    id: "x-sharegold",
    name: "シェア特典ゴールド（限定）",
    className: "bg-gradient-to-br from-[#1a1203] via-[#92400e] to-[#fbbf24]",
    glowA: "bg-amber-300/30",
    glowB: "bg-orange-400/20",
  },
];

export function shareWallpaperById(id: string): WallpaperPreset | null {
  return SHARE_WALLPAPERS.find((w) => w.id === id) ?? null;
}

/**
 * Supporter-exclusive wallpapers (2026-12-13): gradient art minted
 * only as ad-gate rewards (lib/supporterRewards). They are NOT in
 * WALLPAPERS, so the preset lists / theme defaults never offer
 * them; the wallpaper pickers append the ones this device has
 * unlocked (and show the rest locked, where the picker does that).
 * Unlocking is a permanent gift — it survives the 24 h pass.
 * All class strings are literals so Tailwind keeps them.
 */
export const EXCLUSIVE_WALLPAPERS: WallpaperPreset[] = [
  {
    id: "x-sakuranight",
    name: "夜桜ミッドナイト（限定）",
    className: "bg-gradient-to-br from-[#1b1035] via-[#3b1150] to-[#7a1f4d]",
    glowA: "bg-pink-400/25",
    glowB: "bg-fuchsia-400/15",
  },
  {
    id: "x-aurora",
    name: "オーロラカーテン（限定）",
    className: "bg-gradient-to-br from-[#02131f] via-[#063a4d] to-[#0b5e46]",
    glowA: "bg-emerald-300/25",
    glowB: "bg-sky-400/20",
  },
  {
    id: "x-goldenhour",
    name: "ゴールデンアワー（限定）",
    className: "bg-gradient-to-br from-[#2b1503] via-[#7c2d12] to-[#f59e0b]",
    glowA: "bg-amber-300/30",
    glowB: "bg-orange-400/20",
  },
  {
    id: "x-deepspace",
    name: "深宇宙ネビュラ（限定）",
    className: "bg-gradient-to-br from-[#050914] via-[#1e1b4b] to-[#4c1d95]",
    glowA: "bg-violet-400/25",
    glowB: "bg-cyan-400/15",
  },
  {
    id: "x-prism",
    name: "プリズムレイン（限定）",
    className: "bg-gradient-to-br from-rose-500 via-violet-600 to-sky-500",
    glowA: "bg-amber-300/25",
    glowB: "bg-emerald-300/20",
  },
  {
    id: "x-phantom",
    name: "黒曜ファントム（限定）",
    className: "bg-gradient-to-br from-black via-[#171717] to-[#262626]",
    glowA: "bg-amber-400/15",
    glowB: "bg-white/10",
  },
];

export function exclusiveWallpaperById(id: string): WallpaperPreset | null {
  return EXCLUSIVE_WALLPAPERS.find((w) => w.id === id) ?? null;
}

export type ShellMode = "desktop" | "phone";

/** Manual light / dark choice (Wave 7). "system" follows the
 *  browser's prefers-color-scheme; "light" / "dark" pin the OS
 *  colour scheme regardless of the host OS. App.tsx reflects the
 *  resolved scheme onto <html class="dark">, which is what
 *  Tailwind's dark: variant keys off (see index.css @custom-variant). */
export type ColorScheme = "system" | "light" | "dark";

export function isColorScheme(v: unknown): v is ColorScheme {
  return v === "system" || v === "light" || v === "dark";
}

export function colorSchemeOf(s: OsSettings): ColorScheme {
  return isColorScheme(s.colorScheme) ? s.colorScheme : "system";
}

/**
 * Desktop shell design / layout themes (2026-12-02, user request —
 * "かなり凝ってほしい"). Eight looks modelled on real OS shells:
 * Windows 10 (the original shell), Windows 11, macOS, Ubuntu,
 * ChromeOS, iPadOS, Android and Android Tablet (2026-12-03, owner
 * request — the phone-shaped Android theme had no tablet sibling).
 * The five desktop themes only change
 * the DESKTOP shell's chrome —
 * bar/dock placement, launcher style, window decorations, radii,
 * shadows and motion. The phone shell (shellMode "phone" or a
 * ≤480px viewport) is unaffected. Stored inside OsSettings, so it
 * persists per user and rides the existing cloud sync of the whole
 * settings object (lib/cloudSync collects OsSettings verbatim).
 * The two mobile themes are different in kind. Android: the theme
 * itself IS a mobile shell, so Desktop.tsx presents the phone-style
 * shell (home grid + full-screen apps) at any width while it is
 * active. iPadOS (id kept as "ios" for saved-settings compat): a
 * TABLET desktop design — at desktop widths it uses the windowed
 * shell with iPad styling (status bar, Dock, home grid), and only
 * phone widths get the phone shell. Android Tablet ("androidtab")
 * follows the same tablet split with Android manners: at desktop
 * widths the windowed shell wears a bottom taskbar (pinned apps +
 * app-list button), a wide home grid with an At a Glance date and
 * a tablet notification shade; phone widths get the Android phone
 * shell. The ≤480px phone rule is unchanged — a phone-width
 * viewport always gets a mobile shell, skinned by the active
 * mobile theme when there is one.
 */
export type ShellTheme = "win10" | "win11" | "macos" | "ubuntu" | "chromeos" | "ios" | "iphone" | "android" | "androidtab" | "win95" | "cyber";

/** OS skin shortcut ids (lib/osSkins): one-click look bundles. */
export type OsSkinId = "macos" | "win11" | "win95" | "cyber";

export interface ShellThemeDef {
  id: ShellTheme;
  /** Proper noun — shown as-is in every language. */
  name: string;
  /** One-line description (i18n key, Japanese source string). */
  description: string;
  /** Wallpaper preset whose mood matches this shell (lib/settings
   *  WALLPAPERS id). Offered — never forced — when the theme is
   *  picked: the Settings / wizard pickers apply it together with
   *  the theme only while the user is still on a default wallpaper
   *  flow; see the pickers for the exact rule. */
  wallpaperId: string;
}

export const SHELL_THEMES: ShellThemeDef[] = [
  { id: "win10", name: "Windows 10", description: "左スタート＋検索ボックス、下タスクバーとタイル", wallpaperId: "hero" },
  { id: "win11", name: "Windows 11", description: "中央寄せタスクバー、角丸とすりガラスのパネル", wallpaperId: "bloom" },
  { id: "macos", name: "macOS", description: "上メニューバーと下ドック、左上の信号機ボタン", wallpaperId: "macwave" },
  { id: "ubuntu", name: "Ubuntu", description: "上バーと左ドック、オレンジのアクセント", wallpaperId: "plum" },
  { id: "chromeos", name: "ChromeOS", description: "下シェルフと丸いランチャー、大きめの角丸", wallpaperId: "pastel" },
  { id: "ios", name: "iPadOS", description: "ステータスバーとドック、大きなアイコンのホーム画面", wallpaperId: "macwave" },
  { id: "iphone", name: "iOS", description: "iPhoneのホーム画面とドック、ジェスチャバーのスマホ表示", wallpaperId: "macwave" },
  { id: "android", name: "Android", description: "ホーム画面と検索ピル、アプリドロワー", wallpaperId: "forest" },
  { id: "androidtab", name: "Android Tablet", description: "下タスクバーと広いホーム画面、タブレット型の通知シェード", wallpaperId: "forest" },
  { id: "win95", name: "Windows 95", description: "レトロなWin95風。角なしグレーのウィンドウと青いタイトルバー", wallpaperId: "win95teal" },
  { id: "cyber", name: "Cyberpunk", description: "ネオンと走査線のサイバーパンク風。暗いガラス窓と発光する枠", wallpaperId: "cyberneon" },
];

export function isShellTheme(v: unknown): v is ShellTheme {
  return typeof v === "string" && SHELL_THEMES.some((t) => t.id === v);
}

/** The active shell theme of a settings object (win10 fallback). */
export function shellThemeOf(s: OsSettings): ShellTheme {
  return isShellTheme(s.shellTheme) ? s.shellTheme : "win10";
}

export interface OsSettings {
  wallpaperId: string;
  /** Custom wallpaper image (data URL) from the 壁紙スタジオ app; wins over wallpaperId. */
  wallpaperImage?: string;
  accent: string;
  clock24h: boolean;
  showSeconds: boolean;
  /** Warm night-light overlay across the whole OS. */
  nightLight: boolean;
  /**
   * Shell layout: "desktop" = Windows 10 style taskbar/Start/windows,
   * "phone" = smartphone style home grid + dock + full-screen apps.
   * Persisted like every other setting, so the choice survives reloads
   * (and is per-user via the namespaced settings key).
   */
  shellMode: ShellMode;
  /** Desktop shell design (see ShellTheme). Default "win10" — the
   *  shell existing users already know; nothing changes for them
   *  until they pick another design in Settings / the setup wizard. */
  shellTheme: ShellTheme;
  /** App ids pinned to the taskbar and shown as Start-menu tiles (Win10 style). */
  pinnedApps: string[];
  /** UI language (6 languages; mirrored to webos.sys.lang.v1 by lib/i18n). */
  lang: Lang;
  /** Accessibility: root font scale (1 = 100%). */
  fontScale: number;
  /** Accessibility: reduce motion. */
  reduceMotion: boolean;
  /** Accessibility: high contrast. */
  highContrast: boolean;
  /** Accessibility: reduce transparency. */
  reduceTransparency: boolean;
  /** Desktop widgets layer (Wave 3 shell): clock / weather / sticky
   *  note / system status cards floating on the desktop. On by
   *  default; positions and the note text live in their own
   *  localStorage keys (see components/DesktopWidgets). */
  desktopWidgets: boolean;
  /** Ids of desktop widget cards the user closed individually
   *  (the ✕ on each card, components/DesktopWidgets). Optional so
   *  settings blobs written before this field stay valid; absent
   *  means no card is hidden. Hidden cards are re-shown from
   *  Settings (AppearancePanel's per-widget toggles). */
  desktopWidgetHidden?: string[];
  /** System sound effects (Wave 6, lib/sfx): Web Audio synthesized
   *  UI sounds (notifications, trash emptying, window open/close…).
   *  On by default; toggled from the theme-pack section of the
   *  壁紙スタジオ app and carried inside theme packs
   *  (lib/themePack). */
  sfxEnabled: boolean;
  /** Desktop icon size (Wave 6 desktop context menu). Optional so
   *  settings blobs written before Wave 6 stay valid; absent means
   *  "medium", the pre-Wave-6 geometry. */
  desktopIconSize?: DesktopIconSize;
  /** Desktop icon presentation: square tiles vs the classic
   *  floating icons (see desktopStyleOf). Optional; absent means
   *  "tile". */
  desktopStyle?: DesktopStyle;
  /** macOS Dock auto-hide (2026-12-17): when on, the macOS theme's
   *  Dock slides away until the pointer reaches the bottom edge,
   *  like the real thing. Optional; absent means off, so existing
   *  users keep the always-visible Dock. */
  dockAutoHide?: boolean;
  /** Light / dark colour scheme choice (Wave 7). Optional so older
   *  blobs stay valid; absent means "system". */
  colorScheme?: ColorScheme;
  /** Hide guidance popups (Wave 7): when on, lib/popupQueue never
   *  shows its guidance cards (push opt-in / feedback / rating).
   *  Warnings (storage) are exempt — they are not guidance. */
  hidePopups: boolean;
  /** Screen auto-lock (Wave 7): minutes of inactivity in the ready
   *  shell before App drops to the lock screen via lib/users
   *  lockNow(). 0 = never. The lock itself uses the active user's
   *  existing password / pattern / biometrics (or the no-password
   *  privacy shade). Optional for older blobs; absent means 0. */
  autoLockMinutes?: number;
  /** Workspace session restore (Wave 8): when on, the window
   *  manager's layout is saved (lib/sessionRestore) and restored
   *  on the next desktop mount. Optional for older blobs; absent
   *  means ON — restoring the previous session is the feature's
   *  whole point, it never applies in guest mode, and the switch
   *  below turns it off for anyone who prefers a clean desktop. */
  restoreWindows?: boolean;
  /** Window shadow strength (Wave 12). Optional: absent means the
   *  shell theme's own shadow, exactly as before Wave 12. */
  windowShadow?: WindowShadow;
  /** Window corner radius in px, 0–32 (Wave 12). Optional: absent
   *  means the shell theme's own radius. Maximized windows and
   *  the phone shell always square the corners off, whatever this
   *  says (see windowRadiusOf). */
  windowRadius?: number;
  /** Minimize animation choice (Wave 12). Optional: absent means
   *  the shell theme's own animation (macOS genie / shrink toward
   *  the bar). "none" (and reduceMotion) lands the window without
   *  playing anything. */
  minimizeAnim?: MinimizeAnim;
  /** Shake the title bar to minimize the other windows (Wave 12).
   *  Optional; absent means ON. */
  windowShake?: boolean;
  /** Alt-key window snapping (Wave 12). Optional; absent means ON. */
  keyboardSnap?: boolean;
  /** Wallpaper blur in px, 0–20 (Wave 12): applied to the
   *  wallpaper layer only, never to icons / windows / widgets. */
  wallpaperBlur?: number;
  /** Wallpaper dimming in percent, 0–60 (Wave 12): same layer
   *  rule as the blur. */
  wallpaperDim?: number;
  /** Window glass effect (2026-12-28): translucent blurred window
   *  surfaces (backdrop-filter). Default ON; off restores the fully
   *  opaque pre-glass look. Optional for older blobs. */
  windowGlass?: boolean;
  /** Last OS skin bundle applied in one click (lib/osSkins). Optional:
   *  only remembers the selection for the UI highlight. */
  osSkin?: OsSkinId;
}

export type WindowShadow = "none" | "soft" | "standard" | "strong";

export function isWindowShadow(v: unknown): v is WindowShadow {
  return v === "none" || v === "soft" || v === "standard" || v === "strong";
}

/** The user's window-shadow choice, or null for the theme default.
 *  A stored value outside the allowlist (corrupt / hand-edited
 *  blob) reads as the theme default, never as a broken style. */
export function windowShadowOf(s: OsSettings): WindowShadow | null {
  return isWindowShadow(s.windowShadow) ? s.windowShadow : null;
}

/** Corner radius the user picked, clamped to 0–32 and rounded to
 *  the slider's 2px steps; null for the theme default. */
export function windowRadiusOf(s: OsSettings): number | null {
  if (typeof s.windowRadius !== "number" || !Number.isFinite(s.windowRadius)) return null;
  return Math.min(32, Math.max(0, Math.round(s.windowRadius / 2) * 2));
}

export type MinimizeAnim = "fade" | "scale" | "slide" | "none";

export function isMinimizeAnim(v: unknown): v is MinimizeAnim {
  return v === "fade" || v === "scale" || v === "slide" || v === "none";
}

/** The user's minimize-animation choice, or null for the theme's
 *  own animation. Corrupt values read as the theme default. */
export function minimizeAnimOf(s: OsSettings): MinimizeAnim | null {
  return isMinimizeAnim(s.minimizeAnim) ? s.minimizeAnim : null;
}

export function windowShakeOf(s: OsSettings): boolean {
  return s.windowShake !== false;
}

export function keyboardSnapOf(s: OsSettings): boolean {
  return s.keyboardSnap !== false;
}

function clampNum(v: unknown, min: number, max: number): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : 0;
}

export function wallpaperBlurOf(s: OsSettings): number {
  return clampNum(s.wallpaperBlur, 0, 20);
}

export function wallpaperDimOf(s: OsSettings): number {
  return clampNum(s.wallpaperDim, 0, 60);
}

/**
 * The CSS filter for the wallpaper layer (Wave 12): blur and/or
 * brightness, or undefined when both are at zero so the layer
 * renders exactly as before. Callers must apply this ONLY to the
 * wallpaper layer (which they oversize a little, so the blurred
 * edges never show) — icons, windows and widgets stay sharp.
 */
export function wallpaperFxFilter(s: OsSettings): string | undefined {
  const blur = wallpaperBlurOf(s);
  const dim = wallpaperDimOf(s);
  if (blur <= 0 && dim <= 0) return undefined;
  const parts: string[] = [];
  if (blur > 0) parts.push(`blur(${blur}px)`);
  if (dim > 0) parts.push(`brightness(${(1 - dim / 100).toFixed(2)})`);
  return parts.join(" ");
}

export function restoreWindowsOf(s: OsSettings): boolean {
  return s.restoreWindows !== false;
}

/** Window glass (backdrop blur) is on unless the user turned it off. */
export function windowGlassOf(s: OsSettings): boolean {
  return s.windowGlass !== false;
}

export function autoLockMinutesOf(s: OsSettings): number {
  return typeof s.autoLockMinutes === "number" && s.autoLockMinutes > 0
    ? s.autoLockMinutes
    : 0;
}

export type DesktopIconSize = "large" | "medium" | "small";

export function desktopIconSizeOf(s: OsSettings): DesktopIconSize {
  return s.desktopIconSize === "large" || s.desktopIconSize === "small"
    ? s.desktopIconSize
    : "medium";
}

/**
 * Desktop icon presentation (2026-12-16, owner request): "tile"
 * renders every desktop item as a square tile (icon + name inside
 * a themed face, on a strict grid); "icon" is the classic
 * floating icon + caption look. Optional so older blobs stay
 * valid; absent means "tile" — the tile grid is the default
 * desktop from now on.
 */
export type DesktopStyle = "tile" | "icon";

export function desktopStyleOf(s: OsSettings): DesktopStyle {
  return s.desktopStyle === "icon" ? "icon" : "tile";
}

/** Navigator-aware default language for first run. */
function detectDefaultLang(): Lang {
  const nav = (typeof navigator !== "undefined" ? navigator.language || "" : "").toLowerCase();
  if (nav.startsWith("zh")) return "zh";
  if (nav.startsWith("ar")) return "ar";
  if (nav.startsWith("it")) return "it";
  if (nav.startsWith("ru")) return "ru";
  if (nav.startsWith("en")) return "en";
  return "ja";
}

/** Default taskbar pins / Start tiles: the everyday basics. */
export const DEFAULT_PINNED_APPS: string[] = [
  "browser",
  "files",
  "terminal",
  "linux",
  "settings",
  "appstore",
];

export const DEFAULT_SETTINGS: OsSettings = {
  wallpaperId: "midnight",
  accent: "#0284c7",
  clock24h: true,
  showSeconds: true,
  nightLight: false,
  shellMode: "desktop",
  shellTheme: "win10",
  pinnedApps: DEFAULT_PINNED_APPS,
  lang: detectDefaultLang(),
  fontScale: 1,
  reduceMotion: false,
  highContrast: false,
  reduceTransparency: false,
  desktopWidgets: true,
  sfxEnabled: true,
  colorScheme: "system",
  hidePopups: false,
  autoLockMinutes: 0,
  restoreWindows: true,
  windowGlass: true,
};

export const SETTINGS_KEY = "webos.settings.v1";
const KEY = SETTINGS_KEY;
const EVENT = "webos-settings-changed";

/**
 * Chromebook mode (lib/chromebookMode): while the mode is on, the
 * settings profile lives under the CB-prefixed key and starts from
 * ChromeOS-flavoured defaults (pastel wallpaper, ChromeOS shell
 * theme, Chromebook shelf pins). The normal key is untouched, so
 * leaving the mode restores the normal profile verbatim. cloudSync
 * keeps collecting getSettings() as before — in CB mode that is the
 * CB profile, which is the intended sync target while the mode is on.
 */
export function settingsStorageKey(): string {
  return modeStorageKey(KEY);
}

const CB_DEFAULT_SETTINGS: OsSettings = {
  ...DEFAULT_SETTINGS,
  wallpaperId: "pastel",
  shellTheme: "chromeos",
  pinnedApps: CHROMEBOOK_PINNED_APP_IDS,
};

function defaults(): OsSettings {
  return isChromebookMode() ? { ...CB_DEFAULT_SETTINGS } : { ...DEFAULT_SETTINGS };
}

function load(): OsSettings {
  const base = defaults();
  try {
    const raw = localStorage.getItem(settingsStorageKey());
    if (!raw) return base;
    const merged = { ...base, ...(JSON.parse(raw) as Partial<OsSettings>) };
    // Chromebook-mode invariant (2026-12-07, owner bug report: the
    // CB desktop came up as the Android Tablet shell): while the
    // mode is on, the CB profile's theme IS chromeos by definition.
    // Generic settings writers that bypass setShellTheme's mode
    // linkage — the setup wizard's appearance picker and the cloud
    // sync apply path both call updateSettings directly — could
    // store another theme (e.g. androidtab) into the CB profile,
    // and nothing ever repaired it: entering the mode only flips
    // the flag, and the CB settings app offers no way back to
    // chromeos. Enforce the identity here, at the one point every
    // read passes through, and persist the repair so a poisoned
    // stored blob heals on first load.
    //
    // 2026-12-08 extension (owner report: STILL not the ChromeOS
    // shell after the 2026-12-07 fix, with a screenshot showing the
    // phone shell on a 1366px-wide viewport): the invariant above
    // covered shellTheme only, but Desktop renders the PhoneShell
    // at ANY width when shellMode is "phone", so a CB profile
    // carrying shellMode "phone" — reachable through the same
    // generic writers (a cloud-sync blob applied in CB mode carries
    // the whole settings object, shellMode included; the shell-mode
    // picker / QS tile / settings import are the other writers) —
    // kept the owner in the phone shell even with the theme healed.
    // Chromebook mode is a desktop shell by definition, so the
    // invariant covers shellMode too: pin it to "desktop".
    if (isChromebookMode() && (merged.shellTheme !== "chromeos" || merged.shellMode !== "desktop")) {
      merged.shellTheme = "chromeos";
      merged.shellMode = "desktop";
      try {
        localStorage.setItem(settingsStorageKey(), JSON.stringify(merged));
      } catch {
        /* storage unavailable: the in-memory value is still healed */
      }
    }
    mirrorShellTheme(merged.shellTheme);
    return merged;
  } catch {
    return base;
  }
}

/**
 * Device-level mirror of the active shell theme (webos.sys.theme.v1),
 * in the same spirit as the language mirror (webos.sys.lang.v1): it
 * lets node-safe, hook-free modules (apps/registry) brand surfaces
 * per theme — e.g. the browser app is "Chrome" under ChromeOS /
 * Android, "Safari" under the Apple themes, "Microsoft Edge" under
 * Windows, "Firefox" under Ubuntu (2026-12-08 owner instruction).
 * The settings blob itself is unchanged; this is a read cache only.
 */
export const SHELL_THEME_MIRROR_KEY = "webos.sys.theme.v1";
function mirrorShellTheme(theme: ShellTheme): void {
  try {
    localStorage.setItem(SHELL_THEME_MIRROR_KEY, theme);
  } catch {
    /* storage unavailable: branding falls back to the default */
  }
}

let current: OsSettings = load();

export function getSettings(): OsSettings {
  return current;
}

export function updateSettings(patch: Partial<OsSettings>): void {
  const prev = current;
  current = { ...current, ...patch };
  // Chromebook-mode invariant (see load()): a generic patch must
  // never move the CB profile off the chromeos theme, nor into the
  // phone shell (shellMode "phone" — the 2026-12-08 extension).
  // Theme changes go through setShellTheme, whose mode linkage
  // writes the pick into the NORMAL profile and exits the mode
  // instead.
  if (isChromebookMode()) {
    current.shellTheme = "chromeos";
    current.shellMode = "desktop";
  }
  // Choosing a preset wallpaper drops any custom wallpaper image.
  if (patch.wallpaperId !== undefined && patch.wallpaperImage === undefined) {
    delete current.wallpaperImage;
  }
  try {
    localStorage.setItem(settingsStorageKey(), JSON.stringify(current));
  } catch {
    /* storage full/blocked: keep in-memory value */
  }
  mirrorShellTheme(current.shellTheme);
  window.dispatchEvent(new CustomEvent<OsSettings>(EVENT, { detail: current }));
  reportSettingsChangeAnalytics(prev, current, patch);
}

/** Settings key -> analytics category (anonymous category key only, never values). */
const SETTINGS_ANALYTICS_CATEGORY: Record<string, string> = {
  wallpaperId: "appearance",
  wallpaperImage: "appearance",
  accent: "appearance",
  shellMode: "appearance",
  colorScheme: "appearance",
  windowGlass: "appearance",
  windowShadow: "appearance",
  windowRadius: "appearance",
  minimizeAnim: "appearance",
  windowShake: "appearance",
  wallpaperBlur: "appearance",
  wallpaperDim: "appearance",
  dockAutoHide: "appearance",
  desktopStyle: "appearance",
  desktopIconSize: "appearance",
  desktopWidgets: "appearance",
  desktopWidgetHidden: "appearance",
  fontScale: "display",
  reduceMotion: "display",
  highContrast: "display",
  reduceTransparency: "display",
  nightLight: "display",
  clock24h: "display",
  showSeconds: "display",
  lang: "language",
  sfxEnabled: "sound",
  pinnedApps: "taskbar",
  restoreWindows: "session",
  hidePopups: "session",
  autoLockMinutes: "security",
};

/** Anonymous analytics for settings changes (2026-12-29): category / theme / skin / wallpaper ids only. */
function reportSettingsChangeAnalytics(prev: OsSettings, next: OsSettings, patch: Partial<OsSettings>): void {
  try {
    const keys = Object.keys(patch).filter(
      (k) => (prev as unknown as Record<string, unknown>)[k] !== (next as unknown as Record<string, unknown>)[k],
    );
    if (keys.length === 0) return;
    if (prev.shellTheme !== next.shellTheme) trackThemeChange(String(next.shellTheme));
    if (prev.osSkin !== next.osSkin && next.osSkin) trackSkinChange(String(next.osSkin));
    if (prev.wallpaperId !== next.wallpaperId) {
      trackWallpaperChange(String(next.wallpaperId));
    } else if (prev.wallpaperImage !== next.wallpaperImage && next.wallpaperImage) {
      trackWallpaperChange("custom");
    }
    const cats = new Set<string>();
    for (const k of keys) {
      if (k === "shellTheme" || k === "osSkin" || k === "wallpaperId" || k === "wallpaperImage") continue;
      cats.add(SETTINGS_ANALYTICS_CATEGORY[k] ?? "other");
    }
    for (const c of cats) trackSettingsChange(c);
  } catch {
    /* analytics never breaks settings */
  }
}

export function wallpaperOf(s: OsSettings): WallpaperPreset {
  return (
    WALLPAPERS.find((w) => w.id === s.wallpaperId) ??
    exclusiveWallpaperById(s.wallpaperId) ??
    shareWallpaperById(s.wallpaperId) ??
    WALLPAPERS[0]
  );
}

/* ---- Wave 6: theme-default wallpaper linkage --------------------
 * Each shell theme has a default wallpaper (ShellThemeDef.wallpaperId,
 * re-pointed at host-OS-flavoured presets in Wave 6: Win11 bloom,
 * macOS blue-to-orange wave, Ubuntu aubergine, ChromeOS pastel…).
 * While the user has never picked a wallpaper themselves, switching
 * theme re-points the wallpaper at the new theme's default. Once
 * they HAVE picked one (preset or custom image), the linkage steps
 * aside permanently for that wallpaper: the link state below stores
 * the signature of the wallpaper the linkage last applied, and any
 * divergence from it is read as a manual pick. */
export const WALLPAPER_LINK_KEY = "webos.wallpaper.themeLink.v1";

/** Theme wallpaper defaults as they stood BEFORE Wave 6 — a stored
 *  wallpaper still equal to its theme's old default (or to the
 *  global "midnight" default) counts as "never picked" on the
 *  link state's first run. */
const LEGACY_THEME_WALLPAPER: Record<ShellTheme, string> = {
  win10: "midnight",
  win11: "ocean",
  macos: "sakura",
  ubuntu: "sunset",
  chromeos: "pastel",
  ios: "ocean",
  iphone: "ocean",
  android: "forest",
  androidtab: "forest",
  win95: "midnight",
  cyber: "midnight",
};

export function themeDefaultWallpaperId(theme: ShellTheme): string {
  return SHELL_THEMES.find((t) => t.id === theme)?.wallpaperId ?? "midnight";
}

export function wallpaperSignature(s: OsSettings): string {
  return `${s.wallpaperId}|${s.wallpaperImage ? s.wallpaperImage.length : 0}`;
}

export interface WallpaperLinkState {
  /** Signature of the wallpaper the linkage last applied (or last saw). */
  sig: string;
  /** True once the user has picked a wallpaper themselves. */
  customized: boolean;
}

export function loadWallpaperLinkState(): WallpaperLinkState | null {
  try {
    const raw = localStorage.getItem(WALLPAPER_LINK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WallpaperLinkState>;
    if (typeof parsed.sig !== "string") return null;
    return { sig: parsed.sig, customized: parsed.customized === true };
  } catch {
    return null;
  }
}

export function saveWallpaperLinkState(state: WallpaperLinkState): void {
  try {
    localStorage.setItem(WALLPAPER_LINK_KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable: linkage simply re-derives next mount */
  }
}

/** First-run judgement for the link state: has this profile ever
 *  picked a wallpaper itself? A custom image always counts; a preset
 *  counts unless it is the theme's pre-Wave-6 default or the global
 *  default (i.e. it can only have come from a default flow). */
export function wallpaperLooksCustomized(s: OsSettings, theme: ShellTheme): boolean {
  if (s.wallpaperImage) return true;
  return (
    s.wallpaperId !== LEGACY_THEME_WALLPAPER[theme] &&
    s.wallpaperId !== themeDefaultWallpaperId(theme) &&
    s.wallpaperId !== DEFAULT_SETTINGS.wallpaperId
  );
}

/* ---- Wave 6: curated initial desktop icons -----------------------
 * A brand-new profile starts with a small, curated desktop (the
 * everyday basics + representative SNS) instead of every installed
 * app; the rest stays one launcher / Start-menu open away. Existing
 * profiles are NEVER retro-fitted: the dedicated key below is only
 * ever written on a genuine first run ever (lib/users), and a
 * profile without the key keeps the legacy all-installed-apps
 * desktop verbatim. */
export const DESKTOP_INITIAL_ICONS_KEY = "webos.desktop.initialIcons.v1";

export const CURATED_DESKTOP_ICON_IDS: string[] = [
  "browser",
  "appstore",
  "linux",
  "android",
  "settings",
  "files",
  "notepad",
  "youtube",
  "x",
  "instagram",
  "tiktok",
  "bluesky",
];

/**
 * The curated initial icon list for this profile, or null for the
 * legacy all-apps desktop. Reads (and on a genuine first run,
 * seeds) DESKTOP_INITIAL_ICONS_KEY. The stored list is authoritative
 * once written, so later changes to CURATED_DESKTOP_ICON_IDS never
 * reshape a profile that already has one.
 */
export function resolveInitialDesktopIcons(): string[] | null {
  try {
    const raw = localStorage.getItem(DESKTOP_INITIAL_ICONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter((x): x is string => typeof x === "string");
      }
      return null;
    }
  } catch {
    return null;
  }
  if (!isFirstRunEver()) return null;
  try {
    localStorage.setItem(
      DESKTOP_INITIAL_ICONS_KEY,
      JSON.stringify(CURATED_DESKTOP_ICON_IDS),
    );
  } catch {
    /* storage unavailable: fall through with the in-memory list */
  }
  return [...CURATED_DESKTOP_ICON_IDS];
}

/**
 * Theme pick with Chromebook-mode linkage (2026-12-02, owner bug
 * report: "別のテーマを選んでも Chromebookモードが有効なまま残る").
 *
 * The rule, applied everywhere a shell theme is picked (Settings
 * design section; the setup wizard has its own mode step and applies
 * the flag at finish instead):
 *  - Picking the ChromeOS theme ENTERS Chromebook mode (the mode
 *    flag goes on and the page reloads into the CB profile, whose
 *    own theme is chromeos). The normal profile is left untouched —
 *    in particular its stored theme is NOT rewritten to chromeos,
 *    so the normal profile never claims a theme that implies a
 *    mode it is not in.
 *  - Picking any OTHER theme while Chromebook mode is on EXITS the
 *    mode: the picked theme is written into the NORMAL profile's
 *    stored settings (the profile the user is about to see — the
 *    in-memory `current` still belongs to the CB profile and must
 *    not be flushed over it), the flag goes off, and the page
 *    reloads into the normal profile showing that theme.
 *  - Otherwise it is a plain settings update.
 *
 * The mode flag has exactly three writers in the whole codebase —
 * the Settings toggle, this function, and the setup wizard's
 * finish — all of them explicit user actions. Nothing enables the
 * mode from UA sniffing, defaults or sync.
 */
export function setShellTheme(theme: ShellTheme): void {
  if (theme === "chromeos") {
    if (!isChromebookMode()) {
      setChromebookMode(true);
      location.reload();
    } else {
      updateSettings({ shellTheme: "chromeos" });
    }
    return;
  }
  if (isChromebookMode()) {
    writeNormalProfileTheme(theme);
    setChromebookMode(false);
    location.reload();
    return;
  }
  updateSettings({ shellTheme: theme });
}

/**
 * Copy the appearance the user just picked (wallpaper + accent)
 * into the Chromebook profile's stored settings, keeping the CB
 * profile's own identity (chromeos theme, Chromebook shelf pins).
 * Used by the setup wizard when it finishes INTO Chromebook mode:
 * the wizard edited the normal profile, but the user should land
 * in a CB profile that wears the wallpaper they chose, not a
 * surprise default. An existing CB profile keeps everything else
 * it already had.
 */
export function seedChromebookProfileAppearance(): void {
  try {
    const cbKey = modeStorageKeys(KEY)[1];
    const raw = localStorage.getItem(cbKey);
    const base: OsSettings = raw
      ? { ...CB_DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<OsSettings>) }
      : { ...CB_DEFAULT_SETTINGS };
    base.wallpaperId = current.wallpaperId;
    if (current.wallpaperImage) base.wallpaperImage = current.wallpaperImage;
    else delete base.wallpaperImage;
    base.accent = current.accent;
    base.shellTheme = "chromeos";
    // CB identity (see load()): the seeded profile is a desktop
    // shell, whatever the previous CB blob carried.
    base.shellMode = "desktop";
    localStorage.setItem(cbKey, JSON.stringify(base));
  } catch {
    /* storage unavailable: the CB profile keeps its defaults */
  }
}

/**
 * Write a shell theme into the NORMAL profile's stored settings,
 * whichever profile is currently active. The plain KEY always
 * addresses the normal profile: the CB prefix is applied explicitly
 * by settingsStorageKey()/modeStorageKey, never by the storage
 * layer itself, so localStorage[KEY] is the normal profile's blob
 * even while Chromebook mode is on.
 */
export function writeNormalProfileTheme(theme: ShellTheme): void {
  try {
    const raw = localStorage.getItem(KEY);
    const base: OsSettings = raw
      ? { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<OsSettings>) }
      : { ...DEFAULT_SETTINGS };
    base.shellTheme = theme;
    localStorage.setItem(KEY, JSON.stringify(base));
  } catch {
    /* storage unavailable: the reload still exits the mode */
  }
}

export function useOsSettings(): OsSettings {
  const [settings, setSettings] = useState<OsSettings>(() => getSettings());
  useEffect(() => {
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<OsSettings>).detail;
      setSettings(detail ? { ...detail } : load());
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && modeStorageKeys(KEY).some((k) => namespacedKey(k) === e.key)) {
        current = load();
        setSettings({ ...current });
      }
    };
    window.addEventListener(EVENT, onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(EVENT, onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return settings;
}

/** Small localStorage-backed state hook used by several apps. */
export function useLocalStorage<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw !== null ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = (next: T | ((prev: T) => T)) => {
    setValue((prev) => {
      const resolved = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
      try {
        localStorage.setItem(key, JSON.stringify(resolved));
      } catch {
        /* ignore */
      }
      return resolved;
    });
  };
  return [value, set] as const;
}
