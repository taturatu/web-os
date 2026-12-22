import { Fragment } from "react";
import { t, useLang } from "../lib/i18n";
import { I18N_ICON_MAP } from "../lib/i18n/iconMap";
import { LucideGlyph } from "./AppIcon";

// Renders a translated UI string together with its Lucide glyph, for
// strings whose dictionary key used to start (or end) with an emoji.
// The emoji themselves were removed from the dictionaries on
// 2026-12-16; the icon for each key lives in lib/i18n/iconMap, and
// strings that had an emoji in the middle carry an [[icon:name]]
// token instead, which is expanded to an inline glyph here.
// Plain t() call sites keep working everywhere else (attributes,
// logic, notifications) and simply show the emoji-free text.
const TOKEN_SPLIT = /\[\[icon:([a-z0-9-]+)\]\]/g;

export function I18nText({
  jp,
  params,
  icon,
  iconPos,
}: {
  jp: string;
  params?: Record<string, unknown>;
  icon?: string;
  iconPos?: "pre" | "post";
}) {
  useLang();
  const text = t(jp, params);
  if (text.includes("[[icon:")) {
    const parts = text.split(TOKEN_SPLIT);
    return (
      <>
        {parts.map((part, i) =>
          i % 2 === 1 ? (
            <LucideGlyph key={i} name={part} size={14} className="mx-[1px] align-[-2px]" />
          ) : (
            <Fragment key={i}>{part}</Fragment>
          ),
        )}
      </>
    );
  }
  const meta = I18N_ICON_MAP[jp];
  const glyph = icon ?? meta?.icon;
  if (!glyph) return <>{text}</>;
  const pos = iconPos ?? meta?.pos ?? "pre";
  const g = <LucideGlyph name={glyph} size={14} />;
  return (
    <span className="inline-flex items-center gap-1">
      {pos === "post" ? (
        <>
          {text}
          {g}
        </>
      ) : (
        <>
          {g}
          {text}
        </>
      )}
    </span>
  );
}
