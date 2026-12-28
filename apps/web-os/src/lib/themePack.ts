import {
  exclusiveWallpaperById,
  getSettings,
  isShellTheme,
  setShellTheme,
  shareWallpaperById,
  updateSettings,
  WALLPAPERS,
  type OsSettings,
} from "./settings";
import { isLiveWallpaperId } from "./liveWallpaper";

/**
 * Theme & sound packs (Wave 6): export the current appearance —
 * wallpaper (preset id and/or custom image), accent colour, shell
 * theme and the sfx on/off switch — as one small JSON document
 * that can be saved, shared and re-imported on any Web OS install.
 *
 * The pack is deliberately a SUBSET of OsSettings: language, pins
 * and accessibility choices stay personal and never travel.
 * Import validates every field and ignores anything unknown, so a
 * hand-edited or newer pack can never corrupt local settings.
 */

export interface ThemePack {
  kind: "webos-theme-pack";
  version: 1;
  wallpaperId: string;
  wallpaperImage?: string;
  accent: string;
  shellTheme: string;
  sfxEnabled: boolean;
  nightLight: boolean;
  clock24h: boolean;
  showSeconds: boolean;
}

export function buildThemePack(s: OsSettings = getSettings()): ThemePack {
  const pack: ThemePack = {
    kind: "webos-theme-pack",
    version: 1,
    wallpaperId: s.wallpaperId,
    accent: s.accent,
    shellTheme: s.shellTheme,
    sfxEnabled: s.sfxEnabled !== false,
    nightLight: !!s.nightLight,
    clock24h: !!s.clock24h,
    showSeconds: !!s.showSeconds,
  };
  // A custom wallpaper image can be several hundred KB of data URL;
  // it is included so a pack fully reproduces the look, and the
  // importer size-guards it (see parseThemePack).
  if (s.wallpaperImage) pack.wallpaperImage = s.wallpaperImage;
  return pack;
}

export function serializeThemePack(s: OsSettings = getSettings()): string {
  return JSON.stringify(buildThemePack(s), null, 2);
}

const MAX_PACK_CHARS = 4_000_000;
const MAX_IMAGE_CHARS = 3_500_000;

/** Parse + validate pack JSON. Returns null for anything that is
 *  not a usable pack (wrong kind, bad fields, oversized image). */
export function parseThemePack(text: string): ThemePack | null {
  if (!text || text.length > MAX_PACK_CHARS) return null;
  try {
    const raw = JSON.parse(text) as Partial<ThemePack>;
    if (raw.kind !== "webos-theme-pack") return null;
    if (typeof raw.accent !== "string" || !/^#[0-9a-fA-F]{6}$/.test(raw.accent)) return null;
    const wallpaperId =
      typeof raw.wallpaperId === "string" &&
      (WALLPAPERS.some((w) => w.id === raw.wallpaperId) ||
        exclusiveWallpaperById(raw.wallpaperId) !== null ||
        shareWallpaperById(raw.wallpaperId) !== null ||
        isLiveWallpaperId(raw.wallpaperId))
        ? raw.wallpaperId
        : WALLPAPERS[0].id;
    const pack: ThemePack = {
      kind: "webos-theme-pack",
      version: 1,
      wallpaperId,
      accent: raw.accent,
      shellTheme: isShellTheme(raw.shellTheme) ? raw.shellTheme : getSettings().shellTheme,
      sfxEnabled: raw.sfxEnabled !== false,
      nightLight: !!raw.nightLight,
      clock24h: raw.clock24h !== false,
      showSeconds: raw.showSeconds !== false,
    };
    if (
      typeof raw.wallpaperImage === "string" &&
      raw.wallpaperImage.startsWith("data:image/") &&
      raw.wallpaperImage.length <= MAX_IMAGE_CHARS
    ) {
      pack.wallpaperImage = raw.wallpaperImage;
    }
    return pack;
  } catch {
    return null;
  }
}

/**
 * Apply a pack. Appearance fields go through updateSettings; the
 * shell theme goes LAST through setShellTheme because picking the
 * ChromeOS theme (or leaving it) switches profiles and reloads —
 * everything else is already persisted by then.
 */
export function applyThemePack(pack: ThemePack): void {
  const patch: Partial<OsSettings> = {
    wallpaperId: pack.wallpaperId,
    accent: pack.accent,
    sfxEnabled: pack.sfxEnabled,
    nightLight: pack.nightLight,
    clock24h: pack.clock24h,
    showSeconds: pack.showSeconds,
  };
  if (pack.wallpaperImage) patch.wallpaperImage = pack.wallpaperImage;
  updateSettings(patch);
  // updateSettings drops wallpaperImage when a preset id is set
  // without an image; a pack WITH an image must keep it.
  if (pack.wallpaperImage && getSettings().wallpaperImage !== pack.wallpaperImage) {
    updateSettings({ wallpaperImage: pack.wallpaperImage });
  }
  if (isShellTheme(pack.shellTheme) && pack.shellTheme !== getSettings().shellTheme) {
    setShellTheme(pack.shellTheme);
  }
}

/* ---- Wave 8: short share codes ----------------------------------
 * The JSON pack is fine for files, but long to paste into a chat.
 * A share code packs the same fields (minus the custom wallpaper
 * IMAGE — a data URL would dwarf the code; the preset / live
 * wallpaper id still travels) into one Base64url string with a
 * "WOS8-" prefix, small enough to copy & paste anywhere. Decoding
 * goes through parseThemePack, so a code gets exactly the same
 * validation as a JSON pack. */

export const THEME_CODE_PREFIX = "WOS8-";
const MAX_CODE_CHARS = 20000;

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(code: string): string | null {
  try {
    const b64 = code.replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

/** Encode a pack (or the current appearance) as a share code. */
export function encodeThemePackCode(pack: ThemePack = buildThemePack()): string {
  const { wallpaperImage: _image, ...rest } = pack;
  void _image;
  return THEME_CODE_PREFIX + toBase64Url(JSON.stringify(rest));
}

/** Decode a share code back into a validated pack, or null. */
export function decodeThemePackCode(code: string): ThemePack | null {
  const trimmed = (code ?? "").trim();
  if (!trimmed.startsWith(THEME_CODE_PREFIX) || trimmed.length > MAX_CODE_CHARS) return null;
  const json = fromBase64Url(trimmed.slice(THEME_CODE_PREFIX.length));
  if (!json) return null;
  return parseThemePack(json);
}

/** Trigger a browser download of the current pack as JSON. */
export function downloadThemePack(): void {
  const blob = new Blob([serializeThemePack()], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "webos-theme-pack.json";
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
