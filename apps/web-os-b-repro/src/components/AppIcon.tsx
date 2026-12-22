import type { CSSProperties } from "react";
import { APP_LUCIDE, GENRE_LUCIDE, SERVICE_ICON_IDS, tileGradient } from "../lib/appIconData";
import { appById } from "../apps/registry";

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
        ...maskStyle(`/icons/lucide/${name}.svg`),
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
  const base = "relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden shadow-sm ring-1 ring-black/15";
  const style: CSSProperties = { width: size, height: size, borderRadius: TILE_RADIUS };

  if (SERVICE_ICON_IDS.has(appId)) {
    return (
      <span className={`${base} bg-white ${className}`} style={style}>
        <img
          src={`/icons/apps/${appId}.png`}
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
            ...maskStyle(`/icons/lucide/${glyph}.svg`),
          }}
        />
      </span>
    );
  }

  // Unknown id (e.g. a window whose app left the registry): emoji fallback.
  const emoji = fallback ?? appById(appId).icon;
  return (
    <span
      className={`${base} bg-white/10 ${className}`}
      style={{ ...style, fontSize: Math.round(size * 0.55), lineHeight: 1 }}
    >
      {emoji}
    </span>
  );
}
