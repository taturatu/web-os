import { useEffect, useState } from "react";
import { useWindowManager, type WindowState } from "../wm/WindowManager";
import { appById, appTitle } from "../apps/registry";
import { getSettings, shellThemeOf } from "../lib/settings";
import AppIcon from "./AppIcon";
import { t } from "../lib/i18n";

/**
 * Snap Assist (Windows 10 / 11, 2026-12-03 theme fidelity pass 3):
 * after a window is snapped into part of the screen — by edge drag
 * or from the Win11 Snap Layouts menu — Windows offers the other
 * open windows as thumbnails over the remaining space so one click
 * fills it. That offer is this overlay: it occupies the next free
 * zone of the layout the snap came from, lists the other windows,
 * and a click snaps the chosen one into the zone. Picking a window
 * for one zone advances to the next zone while zones and candidate
 * windows remain (the 3- and 4-zone layouts), exactly like the
 * real assist. Backdrop click / Esc / timeout dismisses it; it
 * never blocks the desktop for long.
 */

export interface SnapRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface AssistRequest {
  fromId: string;
  zones: SnapRect[];
  filled: SnapRect[];
  nonce: number;
}

let assistState: AssistRequest | null = null;
const assistListeners = new Set<() => void>();

function setAssist(next: AssistRequest | null) {
  assistState = next;
  assistListeners.forEach((fn) => fn());
}

export function closeSnapAssist() {
  if (assistState) setAssist(null);
}

function rectEq(a: SnapRect, b: SnapRect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/** Ask Snap Assist to offer fill windows for `zones`, of which
 *  `filledRect` was just taken by window `fromId`. No-ops outside
 *  the Windows themes (the other OSes have no such feature) and
 *  when there is nothing sensible to offer. */
export function requestSnapAssist(fromId: string, zones: SnapRect[], filledRect: SnapRect) {
  const theme = shellThemeOf(getSettings());
  if (theme !== "win10" && theme !== "win11") return;
  setAssist({ fromId, zones, filled: [filledRect], nonce: Date.now() });
}

function useSnapAssist(): AssistRequest | null {
  const [state, setState] = useState(assistState);
  useEffect(() => {
    const fn = () => setState(assistState);
    assistListeners.add(fn);
    return () => {
      assistListeners.delete(fn);
    };
  }, []);
  return state;
}

export default function SnapAssist() {
  const wm = useWindowManager();
  const assist = useSnapAssist();

  // Esc dismisses; the offer also expires on its own so it can
  // never linger over the desktop.
  useEffect(() => {
    if (!assist) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeSnapAssist();
    };
    window.addEventListener("keydown", onKey);
    const timer = window.setTimeout(() => closeSnapAssist(), 12000);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(timer);
    };
  }, [assist]);

  if (!assist) return null;

  const remaining = assist.zones.filter(
    (z) => !assist.filled.some((f) => rectEq(f, z)),
  );
  const zone = remaining[0];
  // Candidates: every other window except the ones already
  // sitting in a filled zone of this layout.
  const candidates = wm.windows.filter(
    (w) =>
      w.id !== assist.fromId &&
      !assist.filled.some(
        (f) => w.x === f.x && w.y === f.y && w.width === f.width && w.height === f.height,
      ),
  );
  if (!zone || candidates.length === 0) {
    // Nothing left to offer — close on the next tick (calling the
    // store setter during render is not allowed).
    window.setTimeout(() => closeSnapAssist(), 0);
    return null;
  }

  const pick = (w: WindowState) => {
    // A maximized window must be restored before it can tile (the
    // manager's snap path ignores maximized windows); restoring
    // first keeps its floating rect as the snap return point.
    if (w.maximized && w.prevRect) wm.toggleMaximize(w.id);
    wm.snapWindow(w.id, zone);
    const filled = [...assist.filled, zone];
    const stillOpen = assist.zones.some((z) => !filled.some((f) => rectEq(f, z)));
    if (stillOpen && wm.windows.length - 1 > filled.length) {
      setAssist({ ...assist, filled });
    } else {
      closeSnapAssist();
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[9440]"
        onClick={() => closeSnapAssist()}
        aria-hidden
      />
      <div
        className="shell-assist-in fixed z-[9450] max-w-[calc(100vw-1rem)] overflow-hidden rounded-lg bg-slate-900/85 shadow-2xl ring-1 ring-white/25 backdrop-blur-md"
        style={{
          left: Math.min(zone.x + 10, Math.max(0, window.innerWidth - 220)),
          top: zone.y + 10,
          width: Math.max(200, zone.width - 20),
          maxHeight: Math.max(160, zone.height - 20),
        }}
        role="dialog"
        aria-label={t("スナップアシスト")}
      >
        <p className="px-3 pb-1 pt-2.5 text-[11px] font-medium uppercase tracking-wide text-slate-300">
          {t("スナップアシスト")}
        </p>
        <div className="grid max-h-[calc(100%-2rem)] grid-cols-2 gap-1.5 overflow-y-auto p-2">
          {candidates.map((w) => {
            const def = appById(w.appId);
            const name = def ? appTitle(def) : w.title;
            return (
              <button
                key={w.id}
                className="flex items-center gap-2 rounded-md bg-white/10 px-2.5 py-2 text-left ring-1 ring-white/10 transition hover:bg-white/20 active:bg-white/20"
                onClick={() => pick(w)}
                title={name}
              >
                <AppIcon appId={w.appId} size={24} fallback={w.icon} />
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-slate-100">
                  {name}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
