/**
 * Desktop free icon placement (Wave 9).
 *
 * The PC desktop normally flows its icons through the theme grid
 * (Windows top-left columns, macOS top-right columns, Ubuntu clear
 * of the dock…). With "自動整列" (auto-arrange) turned OFF in the
 * desktop context menu, an icon the user drags is lifted out of
 * that flow and pinned at the dropped position; icons the user
 * never touched keep flowing in the grid exactly as before, so a
 * theme's native layout is only ever overridden per-icon, by hand.
 *
 * Positions are stored per icon key (`app:<id>` / `file:<vfsId>` /
 * `site:<id>` / `trash`) as offsets from the desktop's top-left.
 * Both keys live in plain localStorage, which lib/users namespaces
 * per user transparently — so the layout is per-user (and a guest
 * session's layout is wiped with the guest namespace, like
 * everything else). Rendering clamps every stored position into
 * the current viewport, so a layout saved on a big screen can
 * never strand an icon off-screen on a small one.
 */
export interface IconPos {
  x: number;
  y: number;
}

const POS_KEY = "webos.desktop.freePos.v1";
const ARRANGE_KEY = "webos.desktop.autoArrange.v1";

export type IconPosMap = Record<string, IconPos>;

export function loadIconPositions(): IconPosMap {
  try {
    const raw = localStorage.getItem(POS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: IconPosMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const p = v as { x?: unknown; y?: unknown } | null;
      if (p && typeof p.x === "number" && typeof p.y === "number" &&
          Number.isFinite(p.x) && Number.isFinite(p.y)) {
        out[k] = { x: p.x, y: p.y };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveIconPositions(map: IconPosMap): void {
  try {
    localStorage.setItem(POS_KEY, JSON.stringify(map));
  } catch {
    /* storage unavailable: placement becomes session-only */
  }
}

/** Auto-arrange defaults to OFF (2026-12-13, owner request: the
 *  desktop icons must be draggable out of the box — with the old
 *  ON default a drag visibly did nothing until the user found the
 *  context-menu toggle). Icons without a stored free position
 *  still flow through the theme grid, so the classic layout is
 *  unchanged until something is actually dragged; only a stored
 *  "1" (the desktop context-menu toggle) locks the grid back on. */
export function loadAutoArrange(): boolean {
  try {
    return localStorage.getItem(ARRANGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveAutoArrange(on: boolean): void {
  try {
    localStorage.setItem(ARRANGE_KEY, on ? "1" : "0");
  } catch {
    /* storage unavailable: session-only */
  }
}

/**
 * Repair a stored position map whose icons have piled onto the
 * same spot (field report 2026-12-14: "デスクトップが壊滅的" —
 * a cluster of free icons all rendered on top of each other in
 * the middle of the desktop, unreadable and unclickable).
 * Positions that overlap an already-placed icon are moved to
 * the first free slot of the classic column-flow grid. Icons
 * that do not overlap anything keep their exact stored
 * position. Returns the SAME map reference when nothing had to
 * move, so callers can cheaply detect the no-op case.
 *
 * `blocked` carries the rendered positions of the grid-flow
 * icons (measured by the caller): a free icon dropped onto a
 * grid icon's cell is just as unreadable as two free icons on
 * one spot, and the first version of this repair missed exactly
 * that case — it only compared free icons against each other,
 * so piles sitting on top of grid icons (the left column and
 * the middle of the 2026-12-14 screenshot) survived the repair.
 * The overlap tolerance is 2px, not the original 12: with a
 * 96px cell, a 12px tolerance let tiles keep eating up to 12px
 * into each other and left their (wider than the cell) labels
 * colliding, which still read as "broken" in the field.
 */
export function deoverlapIconPositions(
  map: IconPosMap,
  containerW: number,
  containerH: number,
  cellW: number,
  cellH: number,
  blocked: IconPos[] = [],
): IconPosMap {
  if (containerW <= 0 || containerH <= 0 || cellW <= 0 || cellH <= 0) {
    return map;
  }
  const placed: IconPos[] = [...blocked];
  const overlaps = (p: IconPos) =>
    placed.some(
      (q) =>
        Math.abs(q.x - p.x) < cellW - 2 && Math.abs(q.y - p.y) < cellH - 2,
    );
  let changed = false;
  const out: IconPosMap = {};
  for (const [key, raw] of Object.entries(map)) {
    let pos = clampIconPos(raw, containerW, containerH, cellW, cellH);
    if (overlaps(pos)) {
      // First free slot of the column-flow grid (columns grow
      // rightward, rows top-to-bottom within a column, matching
      // the classic desktop grid's geometry).
      let slot: IconPos | null = null;
      outer: for (let x = 8; x + cellW <= containerW; x += cellW) {
        for (let y = 8; y + cellH <= containerH; y += cellH) {
          const cand = { x, y };
          if (!overlaps(cand)) {
            slot = cand;
            break outer;
          }
        }
      }
      if (slot) {
        pos = slot;
        changed = true;
      }
    }
    placed.push(pos);
    out[key] = pos;
  }
  return changed ? out : map;
}

/** Clamp a stored/dragged position so the icon cell (w×h) stays
 *  fully inside a container of the given size. */
export function clampIconPos(
  pos: IconPos,
  containerW: number,
  containerH: number,
  cellW: number,
  cellH: number,
): IconPos {
  const maxX = Math.max(0, containerW - cellW);
  const maxY = Math.max(0, containerH - cellH);
  return {
    x: Math.min(Math.max(0, pos.x), maxX),
    y: Math.min(Math.max(0, pos.y), maxY),
  };
}
