import type { CSSProperties } from "react";
import { withBase } from "../lib/base";
import { APP_LUCIDE, GENRE_LUCIDE, SERVICE_ICON_IDS, VALID_GLYPHS, tileGradient } from "../lib/appIconData";
import { appById } from "../apps/registry";
import { useCustomIcons } from "../lib/customIcons";
import { userAppIconOf } from "../lib/devProjects";
import { useChromebookMode } from "../lib/chromebookMode";
import { shellThemeOf, useOsSettings } from "../lib/settings";

/**
 * Chromebook-mode icon set (2026-12-02, owner feedback: "アイコンが
 * chromeでもないし…他も全部" — the CB profile's apps must carry the
 * real ChromeOS icons, not the Web OS glyph tiles). Faithful SVG
 * renditions of the ChromeOS app icons live in
 * public/icons/chromeos/<name>.svg and are used ONLY while
 * Chromebook mode is on; normal mode renders the usual tiles.
 * Keyed by registry app id.
 */
const CHROMEOS_ICONS: Record<string, string> = {
  browser: "browser.png",
  settings: "settings.png",
  files: "files.svg",
  photos: "photos.svg",
  notepad: "notepad.svg",
  calculator: "calculator.svg",
  keyboardshortcuts: "keyboard.svg",
  explore: "explore.svg",
  camera: "camera.svg",
  appstore: "appstore.svg",
};

/**
 * Owner-uploaded raster icons (2026-12-04): the Chrome and Settings
 * icons are the owner's own image files, used byte-for-byte — no
 * redraw, no re-encode. The fit below is display-side framing only
 * (centre the glyph in the icon box via overflow hidden + zoom /
 * object-position), so the glyph fills the box the way the drawn
 * icons do. The image files themselves are untouched.
 * - browser.png: the logo sits centred in a transparent frame at
 *   ~37% of the width, so it is zoomed to fill the box.
 * - settings.png: a small screenshot crop; the gear circle sits at
 *   ~(62%, 47%) of the frame, so it is centred and slightly zoomed
 *   to push the captured background corners out of the round clip.
 */
const UPLOAD_ICON_FIT: Record<string, CSSProperties> = {
  browser: { transform: "scale(2.45)" },
  settings: { objectPosition: "62% 47%", transform: "scale(1.09)" },
};

/**
 * The one way app icons are rendered (2026-11-25 emoji replacement).
 *
 * - Service apps: the service's official logo, bundled at
 *   /icons/apps/<id>.png, shown full-bleed in a rounded tile.
 * - Everything else: a Lucide glyph (white, via CSS mask over the
 *   bundled SVG) on a per-app colour-gradient tile.
 * - Unknown ids fall back to the registry emoji so nothing ever
 *   renders blank.
 *
 * Tiles use a 24% corner radius at every size so the launcher, dock,
 * taskbar, store and phone shell all read as one icon set.
 */

const TILE_RADIUS = "24%";

function maskStyle(url: string): CSSProperties {
  return {
    WebkitMaskImage: `url(${url})`,
    maskImage: `url(${url})`,
    WebkitMaskSize: "contain",
    maskSize: "contain",
    WebkitMaskRepeat: "no-repeat",
    maskRepeat: "no-repeat",
    WebkitMaskPosition: "center",
    maskPosition: "center",
  };
}

export function LucideGlyph({
  name,
  size,
  className = "",
  color = "currentColor",
}: {
  name: string;
  size: number;
  className?: string;
  color?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 ${className}`}
      style={{
        width: size,
        height: size,
        backgroundColor: color,
        ...maskStyle(withBase(`/icons/lucide/${name}.svg`)),
      }}
    />
  );
}

export function GenreIcon({
  genreId,
  size = 14,
  className = "",
}: {
  genreId: string;
  size?: number;
  className?: string;
}) {
  const name = GENRE_LUCIDE[genreId];
  if (!name) return null;
  return <LucideGlyph name={name} size={size} className={className} />;
}

/** Per-theme browser brand tile (see the "browser" branch in
 *  AppIcon). Drawn from CSS + the local Lucide set — no emoji. */
function BrowserBrandIcon({
  size,
  className,
  base,
  style,
}: {
  size: number;
  className: string;
  base: string;
  style: CSSProperties;
}) {
  const settings = useOsSettings();
  const theme = shellThemeOf(settings);
  const g = Math.round(size * 0.68);
  if (theme === "chromeos" || theme === "android" || theme === "androidtab") {
    // Chrome: tri-colour circle with the blue centre.
    const d = Math.round(size * 0.8);
    return (
      <span className={`${base} bg-white ${className}`} style={style}>
        <span
          aria-hidden="true"
          className="relative rounded-full"
          style={{
            width: d,
            height: d,
            background:
              "conic-gradient(from -28deg, #ea4335 0deg 118deg, #fbbc05 118deg 238deg, #34a853 238deg 360deg)",
          }}
        >
          <span
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#4285f4] ring-2 ring-white"
            style={{ width: "47%", height: "47%" }}
          />
        </span>
      </span>
    );
  }
  if (theme === "ubuntu") {
    // Firefox: orange gradient tile with the flame.
    return (
      <span
        className={`${base} ${className}`}
        style={{ ...style, background: "linear-gradient(135deg,#ffbd4f 0%,#ff7139 55%,#e22865 100%)" }}
      >
        <LucideGlyph name="flame" size={g} color="#ffffff" />
      </span>
    );
  }
  if (theme === "ios" || theme === "iphone" || theme === "macos") {
    // Safari: white tile, blue compass.
    return (
      <span className={`${base} bg-white ${className}`} style={style}>
        <LucideGlyph name="compass" size={Math.round(size * 0.74)} color="#0a84ff" />
      </span>
    );
  }
  // Microsoft Edge: teal wave.
  return (
    <span
      className={`${base} ${className}`}
      style={{ ...style, background: "linear-gradient(135deg,#37c6f4 0%,#0c88c0 55%,#0e9f6e 130%)" }}
    >
      <LucideGlyph name="waves" size={g} color="#ffffff" />
    </span>
  );
}

export default function AppIcon({
  appId,
  size = 48,
  className = "",
  fallback,
}: {
  appId: string;
  size?: number;
  className?: string;
  /** Emoji/text fallback for ids not in the registry (orphan windows). */
  fallback?: string;
}) {
  const base = "relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden";
  // Custom icons (2026-12-16): an image the user picked for this
  // app (lib/customIcons) wins over EVERY other icon rule —
  // Chromebook set, brand tiles, service logos, glyph tiles — on
  // every surface, because it is the user's explicit choice. The
  // image is stored centre-cropped square, so object-cover in the
  // rounded tile is the whole framing.
  const customIcons = useCustomIcons();
  const customIcon = customIcons[appId];
  // Wave 6 icon unification (2026-12-13): every tile — brand image,
  // glyph tile, user app, fallback — gets the SAME finish: an opaque
  // surface, a 1px edge, a soft drop shadow and a top highlight, so no
  // icon reads as disabled/greyed next to the others. (The old
  // fallback's translucent bg-white/10 was the main offender.)
  const style: CSSProperties = {
    width: size,
    height: size,
    borderRadius: TILE_RADIUS,
    boxShadow:
      "0 0 0 1px rgba(0,0,0,0.14), 0 1px 3px rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.38), inset 0 -10px 16px -12px rgba(0,0,0,0.35)",
  };

  // Chromebook mode: the CB profile's apps show the real ChromeOS
  // icons (circular, transparent surround — like on a real shelf /
  // launcher), ahead of every other icon rule.
  const cbMode = useChromebookMode();

  if (customIcon) {
    return (
      <span className={`${base} bg-white ${className}`} style={style}>
        <img
          src={customIcon}
          alt=""
          draggable={false}
          className="h-full w-full object-cover"
          loading="lazy"
        />
      </span>
    );
  }

  const cbIcon = cbMode ? CHROMEOS_ICONS[appId] : undefined;
  if (cbIcon) {
    const isUpload = cbIcon.endsWith(".png");
    return (
      <span
        className={`relative inline-flex shrink-0 select-none items-center justify-center ${isUpload ? "overflow-hidden rounded-full" : ""} ${className}`}
        style={{ width: size, height: size }}
      >
        <img
          src={withBase(`/icons/chromeos/${cbIcon}`)}
          alt=""
          draggable={false}
          className={isUpload ? "h-full w-full object-cover" : "h-full w-full object-contain drop-shadow-sm"}
          style={isUpload ? UPLOAD_ICON_FIT[appId] : undefined}
          loading="lazy"
        />
      </span>
    );
  }

  // NOTE (2026-12-04, owner direction): the owner's uploaded Chrome /
  // Settings images are for Chromebook mode ONLY (the CB branch above).
  // They briefly replaced the normal-mode tiles as well; the owner
  // ordered that reverted, so "browser" and "settings" deliberately
  // fall through to the usual Lucide glyph tiles below in normal mode.

  // Browser brand icon (2026-12-08, owner instruction): outside CB
  // mode the browser tile still wears the active OS's own browser
  // brand — Chrome's tri-colour circle on ChromeOS / Android,
  // Safari's compass on the Apple themes, Edge's wave on Windows,
  // Firefox's flame on Ubuntu — matching the per-theme name
  // (apps/registry browserBrandName).
  if (appId === "browser") {
    return <BrowserBrandIcon size={size} className={className} base={base} style={style} />;
  }

  if (SERVICE_ICON_IDS.has(appId)) {
    return (
      <span className={`${base} bg-white ${className}`} style={style}>
        <img
          src={withBase(`/icons/apps/${appId}.png`)}
          alt=""
          draggable={false}
          className="h-full w-full object-cover"
          loading="lazy"
        />
      </span>
    );
  }

  const glyph = APP_LUCIDE[appId];
  if (glyph) {
    const g = Math.round(size * 0.6);
    return (
      <span
        className={`${base} ${className}`}
        style={{ ...style, background: tileGradient(appId) }}
      >
        <span
          aria-hidden="true"
          style={{
            width: g,
            height: g,
            backgroundColor: "#fff",
            ...maskStyle(withBase(`/icons/lucide/${glyph}.svg`)),
          }}
        />
      </span>
    );
  }

  // User-made apps (Dev Studio): the project's chosen icon (the
  // owner's own pick, kept as-is) on a violet tile; when no icon was
  // chosen, the bundled puzzle glyph instead of a built-in emoji.
  if (appId.startsWith("userapp:")) {
    const emoji = userAppIconOf(appId) ?? fallback;
    if (emoji) {
      return (
        <span
          className={`${base} bg-gradient-to-br from-violet-500 to-fuchsia-600 ${className}`}
          style={{ ...style, fontSize: Math.round(size * 0.55), lineHeight: 1 }}
        >
          {emoji}
        </span>
      );
    }
    return (
      <span
        className={`${base} bg-gradient-to-br from-violet-500 to-fuchsia-600 ${className}`}
        style={style}
      >
        <LucideGlyph name="puzzle" size={Math.round(size * 0.6)} color="#fff" />
      </span>
    );
  }

  // Every registry app now names a bundled glyph in its icon field
  // (2026-12-16 emoji replacement): render that glyph on the same
  // opaque gradient tile the APP_LUCIDE apps use. Unknown ids and
  // legacy saved window state fall back to the generic app-window
  // glyph — never a translucent tile (Wave 6 unification) and never
  // a built-in emoji.
  const named = fallback ?? appById(appId).icon;
  const glyphName = named && VALID_GLYPHS.has(named) ? named : "app-window";
  const g = Math.round(size * 0.6);
  return (
    <span
      className={`${base} ${className}`}
      style={{ ...style, background: tileGradient(appId) }}
    >
      <span
        aria-hidden="true"
        style={{
          width: g,
          height: g,
          backgroundColor: "#fff",
          ...maskStyle(withBase(`/icons/lucide/${glyphName}.svg`)),
        }}
      />
    </span>
  );
}

/** Five-star rating rendered from the bundled star glyph (filled =
 *  amber, empty = muted), replacing "★★★☆☆" text strings. */
export function StarRating({
  score,
  size = 12,
  className = "",
}: {
  score: number;
  size?: number;
  className?: string;
}) {
  const n = Math.max(0, Math.min(5, Math.round(score)));
  return (
    <span className={`inline-flex items-center gap-px ${className}`} aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <LucideGlyph key={i} name="star" size={size} color={i < n ? "#f59e0b" : "#cbd5e1"} />
      ))}
    </span>
  );
}

/**
 * Renders an icon field that names a bundled glyph (registry apps,
 * genres, mode presets, services) as a Lucide glyph. Values that are
 * not glyph names (owner-entered text/emoji in editable fields) are
 * rendered as-is.
 */
export function NamedIcon({
  name,
  size,
  className = "",
  color = "currentColor",
}: {
  name: string;
  size: number;
  className?: string;
  color?: string;
}) {
  if (name && VALID_GLYPHS.has(name)) {
    return <LucideGlyph name={name} size={size} className={className} color={color} />;
  }
  return (
    <span aria-hidden="true" className={className} style={{ fontSize: size, lineHeight: 1 }}>
      {name}
    </span>
  );
}
