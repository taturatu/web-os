import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

/**
 * Drag-to-reorder for the mobile home grids (components/PhoneShell
 * and the iPadOS / Android Tablet home grids in components/Desktop).
 *
 * The phone paradigms have no free placement — icons live in a
 * flow grid — so "move" there means what it means on iOS/Android:
 * pick an icon up, the others slide out of the way live, drop to
 * commit the new order. Dropping an app onto a FOLDER moves it
 * into that folder instead (the folder lights up while hovered).
 * The order itself is owned by the caller (PhoneShell's homeState /
 * homeFolders' store, both persisted to webos.phone.folders.v1);
 * this hook only translates pointer movement into order changes.
 *
 * Mechanics: pointerdown arms a candidate; once the pointer has
 * travelled ~10px the drag engages (onDragStart fires so the
 * caller can cancel its long-press tracker), and a floating clone
 * (rendered by the caller from `drag`) follows the pointer while
 * the source cell dims. Targets are found with elementFromPoint
 * over elements carrying [data-home-entry] ("app:<id>" /
 * "folder:<id>"). A completed drag suppresses the trailing click
 * via wasDrag(), exactly like the shells' long-press suppression.
 */
export interface HomeDragState {
  entry: string;
  x: number;
  y: number;
  /** Entry currently hovered (never the dragged entry itself). */
  overEntry: string | null;
  /** True while hovering a folder with an app: drop = move in. */
  overFolder: boolean;
}

interface HomeDragOpts {
  enabled: boolean;
  /** The grid's current full order (reconciled), read live. */
  order: () => string[];
  onReorder: (nextOrder: string[]) => void;
  onDropOnFolder?: (appId: string, folderId: string) => void;
  /** Fires once when a press turns into a drag (cancel long-press). */
  onDragStart?: () => void;
}

const ENGAGE_PX = 10;

export function useHomeDrag(opts: HomeDragOpts) {
  const [drag, setDrag] = useState<HomeDragState | null>(null);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const dragRef = useRef<HomeDragState | null>(null);
  const candRef = useRef<{ entry: string; startX: number; startY: number } | null>(null);
  const suppressRef = useRef(0);
  const listenersRef = useRef<{
    move: (e: PointerEvent) => void;
    up: (e: PointerEvent) => void;
  } | null>(null);

  const setDragBoth = (d: HomeDragState | null) => {
    dragRef.current = d;
    setDrag(d);
  };

  const detach = () => {
    const l = listenersRef.current;
    if (l) {
      window.removeEventListener("pointermove", l.move);
      window.removeEventListener("pointerup", l.up);
      window.removeEventListener("pointercancel", l.up);
      listenersRef.current = null;
    }
  };

  useEffect(() => detach, []);

  const start = (entry: string) => (e: ReactPointerEvent) => {
    const o = optsRef.current;
    if (!o.enabled || e.button !== 0) return;
    detach();
    candRef.current = { entry, startX: e.clientX, startY: e.clientY };

    const move = (ev: PointerEvent) => {
      const cand = candRef.current;
      if (!cand) return;
      const cur = optsRef.current;
      if (!dragRef.current) {
        if (Math.hypot(ev.clientX - cand.startX, ev.clientY - cand.startY) < ENGAGE_PX) return;
        cur.onDragStart?.();
        setDragBoth({
          entry: cand.entry,
          x: ev.clientX,
          y: ev.clientY,
          overEntry: null,
          overFolder: false,
        });
        return;
      }
      // Find the cell under the pointer (the clone is
      // pointer-events-none, so it never shadows the lookup).
      const el = document
        .elementFromPoint(ev.clientX, ev.clientY)
        ?.closest?.("[data-home-entry]") as HTMLElement | null;
      const over = el?.getAttribute("data-home-entry") ?? null;
      let overFolder = false;
      if (over && over !== cand.entry) {
        if (over.startsWith("folder:") && cand.entry.startsWith("app:")) {
          overFolder = true;
        } else if (el) {
          // Live reorder: the dragged entry takes the target's
          // slot (before/after by which half of the cell the
          // pointer is in — the grids flow left→right, top→bottom).
          const rect = el.getBoundingClientRect();
          const after = ev.clientX > rect.left + rect.width / 2;
          const order = cur.order().filter((x) => x !== cand.entry);
          let idx = order.indexOf(over);
          if (idx >= 0) {
            if (after) idx += 1;
            order.splice(idx, 0, cand.entry);
            const prev = cur.order();
            if (order.some((v, i) => v !== prev[i])) cur.onReorder(order);
          }
        }
      }
      setDragBoth({
        entry: cand.entry,
        x: ev.clientX,
        y: ev.clientY,
        overEntry: over && over !== cand.entry ? over : null,
        overFolder,
      });
    };

    const up = () => {
      detach();
      const d = dragRef.current;
      const cand = candRef.current;
      candRef.current = null;
      if (d && cand) {
        suppressRef.current = Date.now();
        if (d.overFolder && d.overEntry?.startsWith("folder:")) {
          optsRef.current.onDropOnFolder?.(
            cand.entry.slice(4),
            d.overEntry.slice(7),
          );
        }
      }
      setDragBoth(null);
    };

    listenersRef.current = { move, up };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  return {
    drag,
    start,
    /** True briefly after a real drag ended: swallow the click. */
    wasDrag: () => Date.now() - suppressRef.current < 500,
  };
}
