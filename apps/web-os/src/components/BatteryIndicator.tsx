import { t } from "../lib/i18n";
import { useBatteryState, type BatteryState } from "../lib/power";
import { LucideGlyph } from "./AppIcon";
/**
 * Real battery readout (Battery Status API), shared by the
 * desktop taskbar tray and the phone status bar.
 *
 * Honesty rule (same as the task manager's removed fake gauges):
 * when the API is unavailable — Firefox, Safari, or a refused
 * promise — the indicator renders NOTHING rather than inventing
 * a value. The phone status bar used to show a decorative 🔋
 * emoji; that is gone for the same reason.
 */

export type { BatteryState };

/** Shared battery hook — the actual subscription lives in
 *  lib/power (2026-12-18, A-2) so every consumer shares ONE
 *  getBattery fetch and one listener set. Kept under this name
 *  for the existing tray / panel consumers. */
export function useBattery(): BatteryState | null {
  return useBatteryState();
}

export default function BatteryIndicator({
  variant = "tray",
  iconOnly = false,
  tone = "onDark",
}: {
  variant?: "tray" | "statusbar";
  /** Hide the percentage text (ChromeOS shelf style: the tray
   *  shows the battery icon only; the % lives in quick settings). */
  iconOnly?: boolean;
  /** Surface the indicator sits on. Default "onDark" is the
   *  white-glyph look for dark bars; "onLight" swaps to dark
   *  glyphs for light surfaces (e.g. the androidtab shelf over
   *  the pastel wallpaper, debug report v2 #9). */
  tone?: "onDark" | "onLight";
}) {
  const bat = useBattery();
  if (!bat) return null;
  const pct = Math.round(bat.level * 100);
  const low = !bat.charging && bat.level <= 0.2;
  const onLight = tone === "onLight";
  const fill = bat.charging
    ? onLight
      ? "bg-emerald-500"
      : "bg-emerald-400"
    : low
      ? onLight
        ? "bg-red-500"
        : "bg-red-400"
      : onLight
        ? "bg-slate-600/85"
        : "bg-white/85";
  const label = bat.charging ? t("充電中 {pct}%", { "pct": pct }) : t("電池残量 {pct}%", { "pct": pct });
  const compact = variant === "statusbar";
  return (
    <div
      className={`flex items-center ${compact ? "gap-1" : iconOnly ? "" : "gap-1.5 px-1.5"}`}
      title={label}
      role="img"
      aria-label={label}
      data-battery-indicator={pct}
    >
      <span
        className={`relative inline-block shrink-0 rounded-[3px] ${onLight ? "border border-slate-500/70" : "border border-white/60"} ${
          compact ? "h-[10px] w-[20px]" : "h-[12px] w-[24px]"
        }`}
        aria-hidden="true"
      >
        <span className="absolute inset-[2px] overflow-hidden rounded-[1px]">
          <span
            className={`block h-full ${fill}`}
            style={{ width: `${pct}%` }}
          />
        </span>
        <span className={`absolute top-1/2 -right-[4px] h-[5px] w-[2px] -translate-y-1/2 rounded-r ${onLight ? "bg-slate-500/70" : "bg-white/60"}`} />
      </span>
      {!iconOnly && (
        <span
          className={`tabular-nums ${compact ? "text-[11px]" : onLight ? "text-[11px] text-slate-700" : "text-[11px] text-slate-200"}`}
        >
          {bat.charging ? <LucideGlyph name="zap" size={11} className="inline-block align-[-1px]" /> : ""}
          {pct}%
        </span>
      )}
    </div>
  );
}
