import { useState } from "react";
import { useWindowManager, type WindowState } from "../wm/WindowManager";
import { requestSnapAssist, type SnapRect } from "./SnapAssist";
import { t } from "../lib/i18n";

/**
 * Snap Layouts (Windows 11, 2026-12-03 theme fidelity pass 3):
 * hovering the maximize button pops the layout gallery — the four
 * arrangements a landscape Windows 11 offers — and hovering a zone
 * inside a layout previews where this window would go; a click
 * snaps it there and hands over to Snap Assist for the rest of the
 * layout. Rendered by WindowFrame inside the window (below the
 * caption buttons), like the real popup which hangs off the button.
 */

export interface SnapLayout {
  id: string;
  zones: SnapRect[];
}

function workArea(): SnapRect {
  // Same work area the edge-snap code uses: full width, the
  // taskbar's 48px reserved at the bottom.
  return { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight - 48 };
}

export function snapLayouts(): SnapLayout[] {
  const wa = workArea();
  const half = Math.floor(wa.width / 2);
  const wide = Math.floor((wa.width * 2) / 3);
  const third = Math.floor(wa.width / 3);
  const halfH = Math.floor(wa.height / 2);
  return [
    {
      id: "halves",
      zones: [
        { x: wa.x, y: wa.y, width: half, height: wa.height },
        { x: wa.x + half, y: wa.y, width: wa.width - half, height: wa.height },
      ],
    },
    {
      id: "wide",
      zones: [
        { x: wa.x, y: wa.y, width: wide, height: wa.height },
        { x: wa.x + wide, y: wa.y, width: wa.width - wide, height: wa.height },
      ],
    },
    {
      id: "thirds",
      zones: [
        { x: wa.x, y: wa.y, width: third, height: wa.height },
        { x: wa.x + third, y: wa.y, width: third, height: wa.height },
        {
          x: wa.x + third * 2,
          y: wa.y,
          width: wa.width - third * 2,
          height: wa.height,
        },
      ],
    },
    {
      id: "quadrants",
      zones: [
        { x: wa.x, y: wa.y, width: half, height: halfH },
        { x: wa.x + half, y: wa.y, width: wa.width - half, height: halfH },
        { x: wa.x, y: wa.y + halfH, width: half, height: wa.height - halfH },
        {
          x: wa.x + half,
          y: wa.y + halfH,
          width: wa.width - half,
          height: wa.height - halfH,
        },
      ],
    },
  ];
}

interface Props {
  win: WindowState;
  onClose: () => void;
  /** Hover bookkeeping shared with the maximize button (moving
   *  between the button and this menu must not close it). */
  onHoverIn: () => void;
  onHoverOut: () => void;
}

export default function SnapLayoutMenu({ win, onClose, onHoverIn, onHoverOut }: Props) {
  const wm = useWindowManager();
  const [layouts] = useState<SnapLayout[]>(() => snapLayouts());
  const [hot, setHot] = useState<{ layout: number; zone: number } | null>(null);

  const pick = (layout: SnapLayout, zone: SnapRect) => {
    // A maximized window restores first so the snap remembers its
    // floating rect as the return point (the manager's snap path
    // ignores maximized windows).
    if (win.maximized && win.prevRect) wm.toggleMaximize(win.id);
    wm.snapWindow(win.id, zone);
    requestSnapAssist(win.id, layout.zones, zone);
    onClose();
  };

  return (
    <div
      className="shell-assist-in absolute right-2 top-11 z-50 flex max-w-[calc(100vw-1rem)] flex-wrap gap-2 rounded-lg bg-slate-800/95 p-2 shadow-2xl ring-1 ring-white/20 backdrop-blur-md"
      onMouseEnter={onHoverIn}
      onMouseLeave={onHoverOut}
      role="menu"
      aria-label={t("スナップレイアウト")}
    >
      {layouts.map((layout, li) => (
        <div key={layout.id} className="relative h-16 w-[5.5rem] shrink-0">
          {layout.zones.map((zone, zi) => {
            const wa = workArea();
            const isHot = hot?.layout === li && hot.zone === zi;
            return (
              <button
                key={zi}
                className={`absolute rounded-[3px] ring-1 transition ${
                  isHot
                    ? "bg-sky-400/80 ring-sky-200"
                    : "bg-white/15 ring-white/35 hover:bg-sky-400/50 active:bg-sky-400/80"
                }`}
                style={{
                  left: `${((zone.x - wa.x) / wa.width) * 100}%`,
                  top: `${((zone.y - wa.y) / wa.height) * 100}%`,
                  width: `${(zone.width / wa.width) * 100}%`,
                  height: `${(zone.height / wa.height) * 100}%`,
                }}
                onMouseEnter={() => setHot({ layout: li, zone: zi })}
                onMouseLeave={() => setHot((h) => (h?.layout === li && h?.zone === zi ? null : h))}
                onClick={() => pick(layout, zone)}
                title={t("ここにスナップ")}
                aria-label={t("ここにスナップ")}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
