import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useWindowManager, type WindowState } from "../wm/WindowManager";
import {
  playGenieSlices,
  prepareSnapshot,
  type GenieRect,
} from "../lib/genie";
import { useIsMobile } from "../lib/useIsMobile";
import {
  minimizeAnimOf,
  shellThemeOf,
  useOsSettings,
  windowGlassOf,
  windowRadiusOf,
  windowShadowOf,
  windowShakeOf,
  type WindowShadow,
} from "../lib/settings";
import { useWorkspaceState, workspaceOf } from "../lib/workspaces";
import SnapLayoutMenu from "./SnapLayouts";
import { requestSnapAssist } from "./SnapAssist";
import AppIcon, { LucideGlyph } from "./AppIcon";

import { t } from "../lib/i18n";
import "../lib/i18n/wave5";
import { appById, appTitle } from "../apps/registry";

/** Wave 12 window-shadow presets (Settings → 外観 → 窓の見た目):
 *  the CSS for each of the four strengths the user can pick. */
const WINDOW_SHADOW_CSS: Record<WindowShadow, string> = {
  none: "none",
  soft: "0 10px 30px rgba(0,0,0,0.35)",
  standard: "0 24px 70px rgba(0,0,0,0.5)",
  strong: "0 34px 95px rgba(0,0,0,0.68)",
};
interface Props {
  win: WindowState;
  children: ReactNode;
}

export default function WindowFrame({ win, children }: Props) {
  const wm = useWindowManager();
  const settings = useOsSettings();
  const theme = shellThemeOf(settings);
  /** macOS / Ubuntu put the window controls on the left. */
  // macOS alone uses left traffic lights. Ubuntu used to share them,
  // but current GNOME/Yaru windows carry round monochrome caption
  // buttons (− □ ✕) on the RIGHT (review #7) — see the ubuntu branch
  // in the right-controls cluster below.
  const leftControls = theme === "macos";
  // Phone layout (≤480px): every window is full-screen above the taskbar —
  // no dragging, no resize handles, no maximize toggle needed.
  const isMobile = useIsMobile();
  /** iPadOS (2026-12-08 fidelity pass): a real iPad window has no
   *  title band at all — the red / yellow / green traffic lights
   *  float at the top-left of the window (red closes, yellow
   *  minimizes into the app icon, green toggles full screen), a
   *  long press on them opens the tiling menu (full screen /
   *  halves / quarters), and flicking the window to a screen edge
   *  tiles it. The owner flagged the missing three colours first
   *  ("まず3この色がない"), so this branch is deliberately
   *  separate from the macOS one it resembles. */
  const isIosDesktop = theme === "ios" && !isMobile;
  const [tileMenuOpen, setTileMenuOpen] = useState(false);
  const tilePressRef = useRef<{ timer: number | null; fired: boolean }>({
    timer: null,
    fired: false,
  });
  const startTilePress = () => {
    tilePressRef.current.fired = false;
    if (tilePressRef.current.timer) window.clearTimeout(tilePressRef.current.timer);
    tilePressRef.current.timer = window.setTimeout(() => {
      tilePressRef.current.fired = true;
      setTileMenuOpen(true);
    }, 480);
  };
  const clearTilePress = () => {
    if (tilePressRef.current.timer) window.clearTimeout(tilePressRef.current.timer);
    tilePressRef.current.timer = null;
  };
  /** True when the click trailing a long press must be swallowed. */
  const tileClickGuard = () => {
    if (!tilePressRef.current.fired) return false;
    tilePressRef.current.fired = false;
    return true;
  };
  /** Close the tile menu AND disarm the click guard (bug fix
   *  2026-12-08, found in production verification): the guard only
   *  exists for the click trailing the long-press pointerup, and
   *  while the menu is open that click can only land on the
   *  backdrop or the menu itself — never on a light. Leaving it
   *  armed after the menu closed made the user's NEXT light
   *  click (e.g. minimize) silently dead. */
  const closeTileMenu = () => {
    tilePressRef.current.fired = false;
    setTileMenuOpen(false);
  };
  useEffect(() => {
    if (!tileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeTileMenu();
        // Return keyboard focus to the light the menu belongs to,
        // so Escape does not drop the user back at the document.
        tileTriggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tileMenuOpen]);
  const sectionRef = useRef<HTMLElement | null>(null);
  // ---- Keyboard focus visibility (a11y pass): every window
  // control below shares these focus-visible styles. The ring is
  // INSET because the window section is overflow-hidden and its
  // caption buttons sit flush against the edges — an outset ring
  // or ring-offset would be clipped away exactly where the
  // buttons live. Mouse users never see it (focus-visible only).
  const focusRing =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-300";
  const menuItemFocus =
    "focus-visible:outline-none focus-visible:bg-white/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-300";
  /** Button that opened the window menu, for Escape focus return. */
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  /** iPadOS green light: the tile menu's long-press target, for
   *  Escape focus return. */
  const tileTriggerRef = useRef<HTMLButtonElement | null>(null);
  // ---- Window menu (Wave 5): always-on-top pin + per-window
  // opacity slider, opened from the title bar's menu button (and,
  // on iPadOS, from the same button floating at the header's right
  // end). State is per window instance; the values live on the
  // WindowState in the manager (pinned / opacity).
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        // Return keyboard focus to the menu button (see the tile
        // menu's Escape handler) instead of losing it to <body>.
        menuBtnRef.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      if (sectionRef.current && !sectionRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown, true);
    };
  }, [menuOpen]);
  const menuButton = (
    <button
      ref={menuBtnRef}
      className={`flex shrink-0 items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-white/15 ${focusRing} ${
        isIosDesktop ? "h-7 w-7 text-sm" : "mx-1 h-7 w-7 self-center text-base"
      }`}
      title={t("ウィンドウメニュー")}
      aria-label={t("ウィンドウメニュー")}
      aria-haspopup="true"
      aria-expanded={menuOpen}
      onClick={() => setMenuOpen((v) => !v)}
    >
      {win.pinned ? <LucideGlyph name="map-pin" size={15} /> : "⋯"}
    </button>
  );
  const windowMenu = menuOpen ? (
    <div style={{ backgroundColor: "var(--os-surface)", color: "var(--os-text)", borderColor: "var(--os-border)" }} className="absolute right-2 top-11 z-[9991] w-60 overflow-hidden rounded-2xl border py-1.5 text-sm shadow-2xl backdrop-blur-xl">
      <button
        className={`flex w-full items-center gap-2 px-4 py-2 text-left transition hover:bg-white/10 ${menuItemFocus}`}
        onClick={() => wm.setWindowPinned(win.id, !win.pinned)}
        aria-pressed={!!win.pinned}
      >
        <span aria-hidden><LucideGlyph name="map-pin" size={14} /></span>
        <span className="flex-1">{t("常に最前面")}</span>
        {win.pinned && <span aria-hidden><LucideGlyph name="check" size={13} /></span>}
      </button>
      <div className="mx-3 my-1 h-px bg-white/15" />
      <div className="px-4 py-2">
        <label
          className="flex items-center justify-between text-xs text-slate-300"
          htmlFor={`win-opacity-${win.id}`}
        >
          <span>{t("不透明度")}</span>
          <span className="tabular-nums">{Math.round((win.opacity ?? 1) * 100)}%</span>
        </label>
        <input
          id={`win-opacity-${win.id}`}
          type="range"
          min={50}
          max={100}
          step={1}
          value={Math.round((win.opacity ?? 1) * 100)}
          onChange={(e) => wm.setWindowOpacity(win.id, Number(e.target.value) / 100)}
          className={`mt-1.5 w-full rounded accent-sky-500 ${focusRing}`}
          aria-label={t("不透明度")}
        />
      </div>
    </div>
  ) : null;
  const dragRef = useRef<{
    mode: "move" | "resize-se" | "resize-e" | "resize-s";
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    /** Latest drag rect, applied straight to the DOM (see below). */
    cur: { x: number; y: number; w: number; h: number };
    /** macOS theme: the "picked up" lift (deeper shadow, slight
     *  scale) has been applied to the section element. */
    lifted?: boolean;
    /** macOS drag wobble: last pointer sample + smoothed horizontal
     *  velocity (px/ms) feeding the velocity tilt. */
    lastPX?: number;
    lastPT?: number;
    velX?: number;
    /** Wave 12 shake detection: current horizontal direction of
     *  the drag, the extreme x reached in that direction, and the
     *  timestamps of recent direction reversals. */
    shakeDir?: number;
    shakeExtreme?: number;
    shakeTimes?: number[];
  } | null>(null);
  /** Wave 12 shake: after a shake fires, ignore new shakes for
   *  the cooldown window (performance.now() timestamp). */
  const shakeCooldownRef = useRef(0);

  // ---- macOS window motion (2026-12-03) --------------------------
  // Enter zoom plays once on mount; the restore plays when a
  // minimized window comes back; the manager only supplies
  // `closing` / `minimizing` flags for the out-bound halves.
  // Minimize / restore use the real genie effect (lib/genie.ts):
  // the window is cloned, sliced into horizontal bands and warped
  // into the Dock icon. The CSS funnel classes from index.css
  // remain as the fallback for windows that cannot be cloned
  // faithfully (they contain an iframe / video, or the user
  // prefers reduced motion).
  const isMacDesktop = theme === "macos" && !isMobile;
  /** Wave 12: the user's minimize-animation choice. The macOS
   *  genie (and its CSS fallback classes) only runs for the theme
   *  default (null); a picked animation replaces it on every
   *  theme, and "none" / reduce-motion play nothing at all. */
  const minAnim = minimizeAnimOf(settings);
  const macGenie = isMacDesktop && minAnim === null;
  const [enterAnim, setEnterAnim] = useState(true);
  const [genieIn, setGenieIn] = useState(false);
  const [dragging, setDragging] = useState(false);
  /** True while the band genie owns this window's minimize /
   *  restore visuals: the real element is hidden behind the warp
   *  and the CSS funnel classes stay off. */
  const [genieCover, setGenieCover] = useState(false);
  const genieRunRef = useRef<{ dir: "out" | "in"; cancel: () => void } | null>(null);
  /** Direction of the band genie that currently owns the visuals. */
  const genieDirRef = useRef<"out" | "in" | null>(null);
  const prevMinimizedRef = useRef(win.minimized);
  useEffect(() => {
    const id = window.setTimeout(() => setEnterAnim(false), 230);
    return () => window.clearTimeout(id);
  }, []);

  /** Where the genie lands: this window's own Dock entry when it
   *  has one (orphan windows get a thumbnail button; regular apps
   *  their icon), else the middle of the Dock. */
  const dockTargetRect = (): GenieRect => {
    const el =
      document.querySelector<HTMLElement>(`[data-dock-win="${win.id}"]`) ??
      document.querySelector<HTMLElement>(`[data-dock-app="${win.appId}"]`);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0)
        return { x: r.x, y: r.y, width: r.width, height: r.height };
    }
    return {
      x: window.innerWidth / 2 - 22,
      y: window.innerHeight - 62,
      width: 44,
      height: 44,
    };
  };

  /** Cancel a running band genie and give the real element back.
   *  Used when the user raises the window mid-minimize, closes it,
   *  or minimizes it again mid-restore — the element must never be
   *  left hidden behind a warp that is no longer coming. */
  const stopCanvasGenie = () => {
    genieDirRef.current = null;
    genieRunRef.current?.cancel();
    genieRunRef.current = null;
    if (sectionRef.current) sectionRef.current.style.visibility = "";
    setGenieCover(false);
  };

  /**
   * Try to run the band genie for a minimize ("out") or restore
   * ("in"). Returns true when the band path has taken over (the
   * CSS fallback must stay off); false when this window cannot be
   * cloned faithfully and the caller should use the CSS classes.
   * Everything is synchronous (layout-effect time, before the
   * browser paints the state change): the clone is taken, the
   * real element hidden, and the warp started in the same frame,
   * so the visuals match the window the user actually saw and no
   * async step can strand a hidden element.
   */
  const startCanvasGenie = (dir: "out" | "in"): boolean => {
    const el = sectionRef.current;
    if (!el || genieDirRef.current) return false;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    // An iframe / video cannot be cloned with its content (the
    // clone would load a second, live copy); those windows keep
    // the live-element CSS funnel instead.
    if (el.querySelector("iframe, video")) return false;
    const prep = prepareSnapshot(el);
    if (!prep) return false;
    genieDirRef.current = dir;
    setGenieCover(true);
    el.style.visibility = "hidden";
    const handle = playGenieSlices({
      clone: prep.clone,
      sourceEl: el,
      from: prep.rect,
      to: dockTargetRect(),
      direction: dir,
      onDone: () => {
        genieDirRef.current = null;
        genieRunRef.current = null;
        if (sectionRef.current) sectionRef.current.style.visibility = "";
        setGenieCover(false);
      },
    });
    genieRunRef.current = { dir, cancel: handle.cancel };
    return true;
  };

  // Minimize: the manager raises `minimizing` for ~300 ms before
  // the window lands as minimized. Layout effect, so the snapshot
  // clone is taken before the minimizing frame paints.
  useLayoutEffect(() => {
    if (!macGenie || !win.minimizing) return;
    // A restore warp may still be running (minimize clicked from
    // the Dock mid-restore): stop it first, this run replaces it.
    if (genieDirRef.current === "in") stopCanvasGenie();
    startCanvasGenie("out");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [win.minimizing, macGenie]);

  // Restore: minimized flipped off — the window is back in layout
  // (display:flex) but not yet painted, so the clone sees the
  // restored geometry. Canvas first; CSS genie-in as the fallback.
  useLayoutEffect(() => {
    const was = prevMinimizedRef.current;
    prevMinimizedRef.current = win.minimized;
    if (was && !win.minimized && macGenie) {
      // Same replacement rule as the minimize side: a minimize
      // warp still in flight is stopped, this restore replaces it.
      if (genieDirRef.current === "out") stopCanvasGenie();
      if (startCanvasGenie("in")) return;
      setGenieIn(true);
      const id = window.setTimeout(() => setGenieIn(false), 290);
      return () => window.clearTimeout(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [win.minimized, macGenie]);

  // Safety net: a band genie whose window gets raised again
  // mid-minimize (manager clears `minimizing` without landing it
  // as minimized), starts closing, or unmounts is cancelled and
  // the real element restored.
  useEffect(() => {
    const dir = genieDirRef.current;
    if (!dir) return;
    if (win.closing || (dir === "out" && !win.minimizing && !win.minimized)) {
      stopCanvasGenie();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [win.minimizing, win.minimized, win.closing]);
  useEffect(() => {
    return () => {
      genieRunRef.current?.cancel();
      genieRunRef.current = null;
    };
  }, []);

  // ---- Non-macOS window motion (2026-12-03, theme fidelity
  // pass 2) ------------------------------------------------------
  // Same shape as the macOS block above, for the other desktop
  // themes: a per-theme enter class on mount, a restore class when
  // a minimized window comes back, and the manager's `minimizing`
  // flag drives the shrink-toward-the-bar out animation (classes
  // and --min-* direction vars in index.css / below).
  const motionDesktop = !isMacDesktop && !isMobile;
  const [enterAnim2, setEnterAnim2] = useState(true);
  const [restoreIn, setRestoreIn] = useState(false);
  const prevMinimized2Ref = useRef(win.minimized);
  useEffect(() => {
    const id = window.setTimeout(() => setEnterAnim2(false), 250);
    return () => window.clearTimeout(id);
  }, []);
  useEffect(() => {
    const was = prevMinimized2Ref.current;
    prevMinimized2Ref.current = win.minimized;
    if (was && !win.minimized && motionDesktop) {
      setRestoreIn(true);
      const id = window.setTimeout(() => setRestoreIn(false), 210);
      return () => window.clearTimeout(id);
    }
  }, [win.minimized, motionDesktop]);

  // ---- Ubuntu workspaces (2026-12-03, theme fidelity pass 3):
  // a window that lives on another workspace is not rendered
  // (GNOME shows one workspace at a time); it stays mounted and
  // hidden exactly like a minimized window, so app state survives
  // the switch. The assignment store lives in lib/workspaces.
  const wsState = useWorkspaceState();
  const onOtherWorkspace = theme === "ubuntu" && workspaceOf(win.id) !== wsState.current;

  // ---- iPadOS Stage Manager swap (2026-12-03): when a window
  // takes the stage (becomes active from the rail / Dock), it
  // rises and settles with the same motion as an un-minimize.
  const prevActiveIdRef = useRef(wm.activeId);
  useEffect(() => {
    const was = prevActiveIdRef.current;
    prevActiveIdRef.current = wm.activeId;
    if (
      theme === "ios" &&
      !isMobile &&
      wm.activeId === win.id &&
      was !== win.id &&
      !win.minimized
    ) {
      setRestoreIn(true);
      const id = window.setTimeout(() => setRestoreIn(false), 210);
      return () => window.clearTimeout(id);
    }
  }, [wm.activeId, win.id, theme, isMobile, win.minimized]);

  // ---- Win11 Snap Layouts (2026-12-03): hovering the maximize
  // button opens the layout gallery (SnapLayouts.tsx). Open and
  // close both get a small grace period so the pointer can travel
  // from the button down into the menu without it vanishing, and
  // a quick pass over the button on the way to Close pops nothing.
  const [snapMenuOpen, setSnapMenuOpen] = useState(false);
  const snapOpenTimer = useRef<number | null>(null);
  const snapCloseTimer = useRef<number | null>(null);
  /** Maximize button that owns the Snap Layouts menu, for
   *  Escape focus return (same pattern as the window menu). */
  const snapBtnRef = useRef<HTMLButtonElement | null>(null);
  // Snap Layouts: Escape closes the menu and returns focus to
  // the maximize button (mirrors the window-menu handler above).
  useEffect(() => {
    if (!snapMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (snapOpenTimer.current) window.clearTimeout(snapOpenTimer.current);
        if (snapCloseTimer.current) window.clearTimeout(snapCloseTimer.current);
        setSnapMenuOpen(false);
        snapBtnRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [snapMenuOpen]);
  const snapHoverIn = () => {
    if (snapCloseTimer.current) window.clearTimeout(snapCloseTimer.current);
    if (snapOpenTimer.current) window.clearTimeout(snapOpenTimer.current);
    snapOpenTimer.current = window.setTimeout(() => setSnapMenuOpen(true), 220);
  };
  const snapHoverOut = () => {
    if (snapOpenTimer.current) window.clearTimeout(snapOpenTimer.current);
    if (snapCloseTimer.current) window.clearTimeout(snapCloseTimer.current);
    snapCloseTimer.current = window.setTimeout(() => setSnapMenuOpen(false), 260);
  };
  useEffect(
    () => () => {
      if (snapOpenTimer.current) window.clearTimeout(snapOpenTimer.current);
      if (snapCloseTimer.current) window.clearTimeout(snapCloseTimer.current);
    },
    [],
  );
  /** Shrink direction for the minimize / restore keyframes:
   *  toward the theme's own bar or dock. */
  const minVars: CSSProperties =
    theme === "ubuntu"
      ? ({ "--min-x": "-30px", "--min-y": "0px", "--min-s": "0.92" } as CSSProperties)
      : theme === "chromeos"
        ? ({ "--min-x": "0px", "--min-y": "30px", "--min-s": "0.94" } as CSSProperties)
        : theme === "ios"
          ? ({ "--min-x": "0px", "--min-y": "10px", "--min-s": "0.9" } as CSSProperties)
          : ({ "--min-x": "0px", "--min-y": "30px", "--min-s": "0.9" } as CSSProperties);
  const openClass =
    theme === "win10"
      ? "shell-window-in-win10"
      : theme === "win11"
        ? "shell-window-in-win11"
        : theme === "ubuntu"
          ? "shell-window-in-ubuntu"
          : theme === "chromeos"
            ? "shell-window-in-chromeos"
            : theme === "ios"
              ? "shell-window-in-ios"
              : theme === "androidtab"
                ? "shell-window-in-androidtab"
                : theme === "win95"
                  ? "shell-window-in-win95"
                  : theme === "cyber"
                    ? "shell-window-in-cyber"
                    : "shell-window-in";

  /** Non-macOS drag feedback: once the pointer is really moving,
   *  deepen the window's shadow (written straight to the DOM like
   *  the drag itself; Windows / GNOME / ChromeOS do not scale the
   *  window, so unlike the macOS lift this is shadow only). */
  const applyDragShadow = (d: NonNullable<typeof dragRef.current>) => {
    const el = sectionRef.current;
    if (!el || d.lifted) return;
    d.lifted = true;
    el.style.transition = "box-shadow 160ms ease-out";
    // iPadOS: a black outline ring around the window while it is
    // being dragged (user request 2026-12-11), on top of the
    // deepened shadow every non-macOS theme gets.
    el.style.boxShadow = isIosDesktop
      ? "0 0 0 2px rgba(0,0,0,0.9), 0 34px 90px rgba(0,0,0,0.55)"
      : "0 34px 90px rgba(0,0,0,0.62)";
  };
  const clearDragShadow = (d: NonNullable<typeof dragRef.current>) => {
    const el = sectionRef.current;
    if (!el || !d.lifted) return;
    el.style.boxShadow = "";
    window.setTimeout(() => {
      if (!dragRef.current && sectionRef.current === el) el.style.transition = "";
    }, 200);
  };

  // ---- Edge snapping (2026-12-03; Wave 12 zone expansion) -----
  // Aero Snap / GNOME tiling / ChromeOS snap: drag a title bar to
  // the top edge to maximize, to a side edge to tile to that half.
  // Wave 12 adds the four corners (quarters) and the bottom edge
  // (bottom half) to the drop zones. The work area respects the
  // theme's bars (Ubuntu: top bar + left dock; the others: the
  // bottom bar).
  const snapEnabled =
    !isMobile &&
    (theme === "win10" ||
      theme === "win11" ||
      theme === "ubuntu" ||
      theme === "chromeos" ||
      theme === "androidtab" ||
      // iPadOS: flick a window to the left / right edge to tile
      // it, to the top edge for full screen (2026-12-08).
      theme === "ios");
  type SnapZone = "left" | "right" | "max" | "bottom" | "tl" | "tr" | "bl" | "br";
  const [snapHint, setSnapHint] = useState<SnapZone | null>(null);
  const snapWorkArea = () =>
    theme === "ubuntu"
      ? { x: 56, y: 32, w: window.innerWidth - 56, h: window.innerHeight - 32 }
      : theme === "androidtab"
        ? // Android Tablet split screen: halves between the
          // status bar and the taskbar.
          { x: 0, y: 28, w: window.innerWidth, h: window.innerHeight - 28 - 64 }
        : theme === "ios"
          ? // iPadOS tiling area: below the status bar, above
            // the Dock — the same insets a maximized window gets.
            { x: 0, y: 26, w: window.innerWidth, h: window.innerHeight - 26 - 88 }
          : { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight - 48 };
  /** iPadOS tiling-menu rects (halves and quarters of the work
   *  area), applied through the manager's snapWindow so the
   *  floating rect is remembered and restored on drag-away. */
  const iosTileRect = (kind: "left" | "right" | "top" | "bottom" | "tl" | "tr" | "bl" | "br") => {
    const wa = snapWorkArea();
    const hw = Math.floor(wa.w / 2);
    const hh = Math.floor(wa.h / 2);
    switch (kind) {
      case "left":
        return { x: wa.x, y: wa.y, width: hw, height: wa.h };
      case "right":
        return { x: wa.x + hw, y: wa.y, width: wa.w - hw, height: wa.h };
      case "top":
        return { x: wa.x, y: wa.y, width: wa.w, height: hh };
      case "bottom":
        return { x: wa.x, y: wa.y + hh, width: wa.w, height: wa.h - hh };
      case "tl":
        return { x: wa.x, y: wa.y, width: hw, height: hh };
      case "tr":
        return { x: wa.x + hw, y: wa.y, width: wa.w - hw, height: hh };
      case "bl":
        return { x: wa.x, y: wa.y + hh, width: hw, height: wa.h - hh };
      case "br":
        return { x: wa.x + hw, y: wa.y + hh, width: wa.w - hw, height: wa.h - hh };
    }
  };
  const snapRectFor = (zone: SnapZone) => {
    const wa = snapWorkArea();
    const hw = Math.floor(wa.w / 2);
    const hh = Math.floor(wa.h / 2);
    switch (zone) {
      case "max":
        return { x: wa.x, y: wa.y, width: wa.w, height: wa.h };
      case "left":
        return { x: wa.x, y: wa.y, width: hw, height: wa.h };
      case "right":
        return { x: wa.x + hw, y: wa.y, width: wa.w - hw, height: wa.h };
      case "bottom":
        return { x: wa.x, y: wa.y + hh, width: wa.w, height: wa.h - hh };
      case "tl":
        return { x: wa.x, y: wa.y, width: hw, height: hh };
      case "tr":
        return { x: wa.x + hw, y: wa.y, width: wa.w - hw, height: hh };
      case "bl":
        return { x: wa.x, y: wa.y + hh, width: hw, height: wa.h - hh };
      case "br":
        return { x: wa.x + hw, y: wa.y + hh, width: wa.w - hw, height: wa.h - hh };
    }
  };
  /** Drop zone at a pointer position: corners win over edges, so
   *  a drag into a corner tiles to the quarter instead of the
   *  half / maximize the bare edges would give. */
  const snapZoneAt = (cx: number, cy: number): SnapZone | null => {
    const E = 6;
    const l = cx <= E;
    const r = cx >= window.innerWidth - E;
    const t = cy <= E;
    const b = cy >= window.innerHeight - E;
    if (t && l) return "tl";
    if (t && r) return "tr";
    if (b && l) return "bl";
    if (b && r) return "br";
    if (t) return "max";
    if (l) return "left";
    if (r) return "right";
    if (b) return "bottom";
    return null;
  };

  /** macOS "picked up" feel while dragging: once the pointer has
   *  actually moved a few px, deepen the shadow and (for moves)
   *  scale the window a touch, written straight to the DOM like
   *  the drag itself so the pointer stays perfectly tracked. */
  const applyDragLift = (d: NonNullable<typeof dragRef.current>) => {
    const el = sectionRef.current;
    if (!el || d.lifted) return;
    d.lifted = true;
    el.style.transition = "transform 160ms ease-out, box-shadow 160ms ease-out";
    el.style.boxShadow = "0 38px 95px rgba(0,0,0,0.68)";
    if (d.mode === "move") el.style.transform = "scale(1.015)";
  };
  /** macOS drag wobble ("プルプル", user request 2026-12-03): while
   *  a move drag runs, tilt the window around a point just under
   *  the title bar, proportional to the smoothed horizontal pointer
   *  velocity — flick the window and it leans into the motion, shake
   *  it and it wobbles. Deliberately small (clamped to ±1° — the
   *  first cut at ±3° felt too strong on the user's real device,
   *  toned down the same day) and pure DOM writes like the drag
   *  itself, so tracking stays 1:1 with the pointer. A short
   *  transform transition low-passes the tilt, which is what makes
   *  it feel springy instead of rigid; the release settle in
   *  clearDragLift finishes the bounce. */
  const applyDragWobble = (d: NonNullable<typeof dragRef.current>, e: React.PointerEvent) => {
    const el = sectionRef.current;
    if (!el) return;
    const now = performance.now();
    if (d.lastPT != null && d.lastPX != null) {
      const dt = Math.max(1, now - d.lastPT);
      const vx = (e.clientX - d.lastPX) / dt;
      d.velX = (d.velX ?? 0) * 0.65 + vx * 0.35;
    }
    d.lastPX = e.clientX;
    d.lastPT = now;
    const tilt = Math.max(-1, Math.min(1, (d.velX ?? 0) * (4 / 3)));
    el.style.transition = "transform 110ms ease-out, box-shadow 160ms ease-out";
    el.style.transformOrigin = "50% 10%";
    el.style.transform = `scale(1.015) rotate(${tilt.toFixed(2)}deg)`;
  };
  const clearDragLift = (d: NonNullable<typeof dragRef.current>) => {
    const el = sectionRef.current;
    if (!el || !d.lifted) return;
    if (d.mode === "move") {
      // Spring settle: an overshooting ease brings the tilt / scale
      // back through zero and lets it bounce once, small, before it
      // rests — the tail of the wobble. Overshoot factor and
      // duration were reduced together with the ±1° tilt cap
      // (2026-12-03, "揺れすぎ" feedback): 1.65 → 1.25, 430 → 320ms.
      el.style.transition =
        "transform 320ms cubic-bezier(0.34, 1.25, 0.64, 1), box-shadow 300ms ease-out";
      el.style.transform = "";
      el.style.boxShadow = "";
      window.setTimeout(() => {
        if (!dragRef.current && sectionRef.current === el) {
          el.style.transition = "";
          el.style.transformOrigin = "";
        }
      }, 340);
      return;
    }
    el.style.transform = "";
    el.style.boxShadow = "";
    // Keep the transition until the settle has played, then drop
    // it so it cannot shadow the geometry transition class later.
    window.setTimeout(() => {
      if (!dragRef.current && sectionRef.current === el) el.style.transition = "";
    }, 200);
  };

  // Drag / resize rendering (shell audit 2026-11-28): pointermove
  // used to go through React state (wm.moveWindow / resizeWindow),
  // so EVERY move event re-rendered the whole desktop — all window
  // frames and every open app's render function — for the entire
  // drag (measured on this VM: ~29 ms average frame, p95 50 ms).
  // Now the move only writes the section element's style directly
  // (compositor-cheap, zero React renders) and the final rect is
  // committed to window state once, on pointer release.
  const applyDragToDom = (d: NonNullable<typeof dragRef.current>) => {
    const el = sectionRef.current;
    if (!el) return;
    if (d.mode === "move") {
      el.style.left = `${d.cur.x}px`;
      el.style.top = `${d.cur.y}px`;
    } else {
      el.style.width = `${d.cur.w}px`;
      el.style.height = `${d.cur.h}px`;
    }
  };

  const onPointerDownTitle = (e: React.PointerEvent) => {
    wm.focusWindow(win.id);
    if (isMobile || win.maximized || (e.target as HTMLElement).closest("button")) return;
    // Dragging a snapped window un-tiles it first: it returns to
    // its floating size and follows the pointer (Aero behaviour).
    if (snapEnabled && win.snapPrev) {
      const pw = win.snapPrev.width;
      const ph = win.snapPrev.height;
      const nx = Math.min(Math.max(e.clientX - pw / 2, -pw + 120), window.innerWidth - 80);
      const ny = Math.min(Math.max(e.clientY - 20, 0), window.innerHeight - 90);
      wm.restoreSnap(win.id, nx, ny);
      dragRef.current = {
        mode: "move",
        startX: e.clientX,
        startY: e.clientY,
        origX: nx,
        origY: ny,
        origW: pw,
        origH: ph,
        cur: { x: nx, y: ny, w: pw, h: ph },
      };
      const el = sectionRef.current;
      if (el) {
        el.style.left = `${nx}px`;
        el.style.top = `${ny}px`;
        el.style.width = `${pw}px`;
        el.style.height = `${ph}px`;
      }
      setDragging(true);
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }
    dragRef.current = {
      mode: "move",
      startX: e.clientX,
      startY: e.clientY,
      origX: win.x,
      origY: win.y,
      origW: win.width,
      origH: win.height,
      cur: { x: win.x, y: win.y, w: win.width, h: win.height },
    };
    setDragging(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  // Keyboard resizing (a11y pass): the pointer handles below are
  // focusable splitters, so a window can be resized without a
  // pointer at all. Arrow keys nudge by 16px, Shift+arrows by
  // 48px; the manager clamps to the same 320×200 minimum the
  // pointer path uses. Each handle only answers for its own axis
  // (the corner handle answers for both).
  const onResizeKeyDown =
    (mode: "resize-se" | "resize-e" | "resize-s") => (e: React.KeyboardEvent) => {
      const step = e.shiftKey ? 48 : 16;
      let dw = 0;
      let dh = 0;
      if (e.key === "ArrowRight") dw = step;
      else if (e.key === "ArrowLeft") dw = -step;
      else if (e.key === "ArrowDown") dh = step;
      else if (e.key === "ArrowUp") dh = -step;
      else return;
      if (mode === "resize-e") dh = 0;
      if (mode === "resize-s") dw = 0;
      if (dw === 0 && dh === 0) return;
      e.preventDefault();
      wm.resizeWindow(win.id, win.width + dw, win.height + dh);
    };
  const resizeHandleFocus =
    "focus-visible:outline-none focus-visible:bg-sky-400/50";

  const onPointerDownResize =
    (mode: "resize-se" | "resize-e" | "resize-s") => (e: React.PointerEvent) => {
      e.preventDefault();
      wm.focusWindow(win.id);
      if (win.maximized) return;
      dragRef.current = {
        mode,
        startX: e.clientX,
        startY: e.clientY,
        origX: win.x,
        origY: win.y,
        origW: win.width,
        origH: win.height,
        cur: { x: win.x, y: win.y, w: win.width, h: win.height },
      };
      setDragging(true);
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    };

  /** Wave 12 shake detection: feed a move drag's pointer x.
   *  A reversal counts when the pointer turns around after
   *  travelling at least 28px from the extreme it reached in the
   *  previous direction; three reversals inside 1.5 s minimize
   *  every other window on this window's desk, then a 1.5 s
   *  cooldown swallows further shakes. Deliberately strict — a
   *  slow wiggle or a single direction change never fires it. */
  const trackShake = (x: number, d: NonNullable<typeof dragRef.current>) => {
    const now = performance.now();
    if (now < shakeCooldownRef.current) return;
    if (d.shakeDir === undefined) {
      const dx = x - d.startX;
      if (Math.abs(dx) >= 10) {
        d.shakeDir = Math.sign(dx);
        d.shakeExtreme = x;
        d.shakeTimes = [];
      }
      return;
    }
    const extreme = d.shakeExtreme ?? x;
    if (Math.sign(x - extreme) === d.shakeDir) {
      d.shakeExtreme = x;
      return;
    }
    if (Math.abs(x - extreme) < 28) return;
    const times = (d.shakeTimes ?? []).filter((t) => now - t < 1500);
    times.push(now);
    d.shakeTimes = times;
    d.shakeDir = -d.shakeDir;
    d.shakeExtreme = x;
    if (times.length >= 3) {
      d.shakeTimes = [];
      shakeCooldownRef.current = now + 1500;
      wm.minimizeOthers(win.id);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (d.mode === "move") {
      d.cur.x = Math.min(Math.max(d.origX + dx, -d.origW + 120), window.innerWidth - 80);
      d.cur.y = Math.min(Math.max(d.origY + dy, 0), window.innerHeight - 90);
    } else if (d.mode === "resize-se") {
      d.cur.w = Math.max(320, d.origW + dx);
      d.cur.h = Math.max(200, d.origH + dy);
    } else if (d.mode === "resize-e") {
      d.cur.w = Math.max(320, d.origW + dx);
    } else if (d.mode === "resize-s") {
      d.cur.h = Math.max(200, d.origH + dy);
    }
    applyDragToDom(d);
    // Wave 12: title-bar shake (desktop shells only, and never
    // for a maximized window, which cannot be drag-moved anyway).
    if (d.mode === "move" && !isMobile && !win.maximized && windowShakeOf(settings)) {
      trackShake(e.clientX, d);
    }
    // macOS: once the drag is really moving, lift the window, then
    // keep the velocity wobble fed on every further move.
    if (isMacDesktop && !d.lifted) {
      const moved = Math.abs(e.clientX - d.startX) + Math.abs(e.clientY - d.startY);
      if (moved > 4) applyDragLift(d);
    }
    if (isMacDesktop && d.mode === "move" && d.lifted) applyDragWobble(d, e);
    // Other themes: deepen the shadow once the drag is moving,
    // and track the snap drop zone while a move drag runs.
    if (motionDesktop && d.mode === "move" && !d.lifted) {
      const moved = Math.abs(e.clientX - d.startX) + Math.abs(e.clientY - d.startY);
      if (moved > 4) applyDragShadow(d);
    }
    if (snapEnabled && d.mode === "move") {
      const hint = snapZoneAt(e.clientX, e.clientY);
      setSnapHint((prev) => (prev === hint ? prev : hint));
    }
  };

  const endDrag = (e?: React.PointerEvent) => {
    const d = dragRef.current;
    dragRef.current = null;
    setDragging(false);
    if (!d) return;
    if (isMacDesktop) clearDragLift(d);
    if (motionDesktop) clearDragShadow(d);
    // Commit the final rect once (single state update / render).
    if (d.mode === "move") {
      // Edge snap wins over the plain move commit: the drop zone
      // is read from the release point, like the real OSes.
      const zone = snapEnabled && e ? snapZoneAt(e.clientX, e.clientY) : null;
      setSnapHint(null);
      if (zone === "max") {
        wm.toggleMaximize(win.id);
      } else if (zone) {
        const rect = snapRectFor(zone);
        wm.snapWindow(win.id, rect);
        // Snap Assist (Win10 / Win11): offer the other windows
        // for the free half, like the real OSes (SnapAssist.tsx
        // itself no-ops outside the Windows themes). Only the
        // left / right halves have a "free half" to fill — the
        // Wave 12 quarters and bottom half skip the assist.
        if (zone === "left" || zone === "right") {
          requestSnapAssist(win.id, [rect, snapRectFor(zone === "left" ? "right" : "left")], rect);
        }
      } else if (d.cur.x !== d.origX || d.cur.y !== d.origY) {
        wm.moveWindow(win.id, d.cur.x, d.cur.y);
      }
    } else if (d.cur.w !== d.origW || d.cur.h !== d.origH) {
      wm.resizeWindow(win.id, d.cur.w, d.cur.h);
    }
  };

  // Minimized windows stay mounted (hidden) so app state — browser tabs,
  // a running v86 VM, scroll positions — survives a minimize/restore cycle.
  /** Win11 / ChromeOS caption buttons float as rounded pills
   *  instead of Win10's flush full-height cells. */
  const roundCap = (theme === "win11" || theme === "chromeos") && !isMobile;
  const radiusClass =
    theme === "win95"
      ? "rounded-none"
      : theme === "win10"
        ? "rounded-sm"
        : theme === "chromeos" || theme === "ios" || theme === "androidtab"
          ? "rounded-2xl"
          : theme === "ubuntu"
            ? "rounded-lg"
            : "rounded-xl";
  /** 2026-12-28 glass windows: translucent blurred surface (backdrop
   *  filter) when OsSettings.windowGlass is on and transparency is not
   *  reduced by accessibility settings. */
  const glassOn = windowGlassOf(settings) && !settings.reduceTransparency;
  const shadowClass =
    theme === "win11" || theme === "macos" || theme === "ios"
      ? "shadow-[0_24px_70px_rgba(0,0,0,0.5)]"
      : "shadow-2xl";
  /** Wave 12 window look: the user's shadow / radius choices
   *  override the theme's fixed values when set (null = theme
   *  default, the classes above). The shadow goes through the
   *  inline style so it can step aside while dragging — the drag
   *  code writes box-shadow straight to the DOM, and React
   *  restores this value when the drag state flips back off.
   *  Maximized windows and the phone shell always square the
   *  corners off, whatever the radius setting says. */
  const shadowSetting = windowShadowOf(settings);
  const radiusSetting = windowRadiusOf(settings);

  // Maximized windows must respect the theme's bars: macOS keeps
  // its menu bar (top) and dock (bottom) visible, Ubuntu keeps its
  // top bar and left dock visible. Other themes use the classic
  // full-width-above-the-bottom-bar geometry from the manager.
  const maximizedInsets: CSSProperties =
    win.maximized && !isMobile
      ? theme === "macos"
        ? { left: 0, top: 28, width: "100%", height: "calc(100% - 28px - 84px)" }
        : theme === "ios"
          ? // iPadOS: keep the status bar (top) and the Dock
            // (bottom) visible, Stage Manager style.
            { left: 0, top: 26, width: "100%", height: "calc(100% - 26px - 88px)" }
          : theme === "androidtab"
            ? // Android Tablet: keep the status bar (top) and the
              // taskbar (bottom) visible.
              { left: 0, top: 28, width: "100%", height: "calc(100% - 28px - 64px)" }
            : theme === "ubuntu"
          ? { left: 56, top: 32, width: "calc(100% - 56px)", height: "calc(100% - 32px)" }
          : {}
      : {};

  // Window motion classes (see index.css): close / minimize play
  // their out-bound animation while the manager keeps the window
  // mounted; restore and enter play theirs on the way in. The
  // geometry transition animates maximize / restore / snap — it
  // is dropped while dragging so the pointer is never chased.
  // macOS uses its own mac-window-* set; the other desktop themes
  // use the per-theme shell-window-in-* / shell-win-* classes.
  const macAnimClass = win.closing
    ? "mac-window-out"
    : win.minimizing
      ? genieCover
        ? ""
        : "mac-window-genie-out"
      : genieIn
        ? "mac-window-genie-in"
        : enterAnim
          ? "mac-window-in"
          : "";
  /** Wave 12: a picked minimize animation overrides the theme's
   *  own out-animation on every theme; "none" and reduce-motion
   *  suppress it entirely (the manager lands the window almost
   *  immediately in those cases, so nothing needs to play). */
  const noMinAnim = settings.reduceMotion || minAnim === "none";
  const pickedMinClass =
    win.minimizing && !noMinAnim && minAnim !== null
      ? `shell-win-out-${minAnim}`
      : null;
  const windowAnimClass =
    win.minimizing && noMinAnim
      ? ""
      : pickedMinClass
        ? pickedMinClass
        : isMacDesktop
          ? macAnimClass
          : win.minimizing
            ? "shell-win-out"
            : restoreIn
              ? "shell-win-restore"
              : enterAnim2
                ? openClass
                : "";
  const geometryClass =
    isMacDesktop && !dragging && !win.minimizing && !win.closing && !genieIn && !genieCover
      ? "mac-window-geometry"
      : motionDesktop && !dragging && !win.minimizing
        ? "shell-window-anim"
        : "";

  /** Title shown in the title bar, computed once and reused as
   *  the section's accessible name below: a named <section> is a
   *  region landmark, so screen-reader users can tell which
   *  window a control belongs to while tabbing through several
   *  open windows. */
  const titleDef = appById(win.appId);
  const displayTitle = titleDef ? appTitle(titleDef) : win.title;

  // Snap drop-zone preview (Aero's glass outline / GNOME's tinted
  // half / ChromeOS's rounded sheet), shown while a move drag is
  // held against an edge. Wave 12: the rect is mapped to real
  // left/top/width/height so the quarter and bottom-half zones
  // preview in their actual place too.
  const snapPreviewRect = snapHint ? snapRectFor(snapHint) : null;
  const snapPreview = snapPreviewRect ? (
    <div
      aria-hidden
      className={`pointer-events-none fixed ${
        theme === "ubuntu"
          ? "bg-[#e95420]/15 ring-2 ring-inset ring-[#e95420]/60"
          : theme === "chromeos" || theme === "androidtab" || theme === "ios"
            ? "rounded-2xl bg-white/10 ring-2 ring-inset ring-white/40"
            : "bg-white/15 ring-2 ring-inset ring-white/50"
      }`}
      style={{
        zIndex: 5,
        left: snapPreviewRect.x,
        top: snapPreviewRect.y,
        width: snapPreviewRect.width,
        height: snapPreviewRect.height,
      }}
    />
  ) : null;

  return (
    <>
      {snapPreview}
      <section
      ref={sectionRef}
      data-win-id={win.id}
      data-window-frame={theme}
      data-window-theme={theme}
      aria-label={displayTitle}
      className={`absolute flex-col overflow-hidden bg-slate-900/95 text-slate-100 ring-1 ring-white/20 backdrop-blur ${glassOn ? "os-window-glass" : ""} ${radiusClass} ${shadowClass} ${windowAnimClass} ${geometryClass}`}
      style={{
        display: win.minimized || onOtherWorkspace ? "none" : "flex",
        left: isMobile ? 0 : win.x,
        top: isMobile ? 0 : win.y,
        width: isMobile ? "100%" : win.width,
        // taskbar is h-12 (3rem) at every width
        height: isMobile ? "calc(100% - 3rem)" : win.height,
        zIndex: win.z,
        // Per-window opacity (Wave 5): the manager stores 0.5–1
        // on the window; undefined stays fully opaque.
        opacity: win.opacity ?? 1,
        borderRadius: isMobile || win.maximized ? 0 : (radiusSetting ?? undefined),
        boxShadow: shadowSetting
          ? dragging
            ? undefined
            : WINDOW_SHADOW_CSS[shadowSetting]
          : undefined,
        ...(motionDesktop ? minVars : {}),
        ...maximizedInsets,
      }}
      onPointerDown={() => wm.focusWindow(win.id)}
    >
      {isIosDesktop ? (
        <>
          {/* iPadOS window chrome (2026-12-08): no title band —
              the red / yellow / green traffic lights float at the
              top-left over the window's own surface and the rest
              of the strip is just the drag handle. A long press on
              the lights opens the tiling menu (full screen /
              halves / quarters), like the real iPadOS 26. */}
          <header
            className="relative flex h-10 shrink-0 touch-none select-none items-center px-3"
            onPointerDown={onPointerDownTitle}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onDoubleClick={() => wm.toggleMaximize(win.id)}
          >
            <div
              className="group flex shrink-0 items-center gap-0 py-1 pl-0.5 pr-2"
              onPointerDown={(e) => {
                e.stopPropagation();
                startTilePress();
              }}
              onPointerUp={clearTilePress}
              onPointerLeave={clearTilePress}
            >
              {/* Wave 7 hit-area pass: the visible dots stay 15px,
                  but each button is a 32px target (negative margins
                  keep the original 23px advance, so the trio's
                  layout is unchanged). */}
              <button
                className={`-mx-[4.5px] flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${focusRing}`}
                title={t("閉じる")}
                aria-label={t("閉じる")}
                onClick={() => {
                  if (tileClickGuard()) return;
                  wm.closeWindow(win.id);
                }}
              >
                <span className="flex h-[15px] w-[15px] items-center justify-center rounded-full bg-[#ff5f57] text-[9px] font-bold leading-none text-black/55 shadow-inner transition group-hover:brightness-110">
                  <span className="opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"><LucideGlyph name="x" size={8} /></span>
                </span>
              </button>
              <button
                className={`-mx-[4.5px] flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${focusRing}`}
                title={t("最小化")}
                aria-label={t("最小化")}
                onClick={() => {
                  if (tileClickGuard()) return;
                  wm.minimizeWindow(win.id);
                }}
              >
                <span className="flex h-[15px] w-[15px] items-center justify-center rounded-full bg-[#febc2e] text-[9px] font-bold leading-none text-black/55 shadow-inner transition group-hover:brightness-110">
                  <span className="opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">−</span>
                </span>
              </button>
              <button
                ref={tileTriggerRef}
                className={`-mx-[4.5px] flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${focusRing}`}
                title={win.maximized ? t("元に戻す") : t("フルスクリーン")}
                aria-label={win.maximized ? t("元に戻す") : t("フルスクリーン")}
                onClick={() => {
                  if (tileClickGuard()) return;
                  wm.toggleMaximize(win.id);
                }}
              >
                <span className="flex h-[15px] w-[15px] items-center justify-center rounded-full bg-[#28c840] text-[8px] font-bold leading-none text-black/55 shadow-inner transition group-hover:brightness-110">
                  <span className="opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">＋</span>
                </span>
              </button>
            </div>
            <div className="min-w-0 flex-1" />
            {menuButton}
          </header>
          {tileMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-[9990]"
                onPointerDown={closeTileMenu}
              />
              <div style={{ backgroundColor: "var(--os-surface)", color: "var(--os-text)", borderColor: "var(--os-border)" }} role="menu"
                aria-label={t("タイルメニュー")}
                className="absolute left-2 top-11 z-[9991] w-56 overflow-hidden rounded-2xl border py-1.5 text-sm shadow-2xl backdrop-blur-xl">
                <button
                  role="menuitem"
                  className={`block w-full px-4 py-2 text-left transition hover:bg-white/10 ${menuItemFocus}`}
                  onClick={() => {
                    closeTileMenu();
                    wm.toggleMaximize(win.id);
                  }}
                >
                  {win.maximized ? t("元のサイズに戻す") : t("フルスクリーンにする")}
                </button>
                <div className="mx-3 my-1 h-px bg-white/15" />
                {(
                  [
                    ["left", t("左半分にタイル")],
                    ["right", t("右半分にタイル")],
                    ["top", t("上半分にタイル")],
                    ["bottom", t("下半分にタイル")],
                  ] as const
                ).map(([kind, label]) => (
                  <button
                    key={kind}
                    role="menuitem"
                    className={`block w-full px-4 py-2 text-left transition hover:bg-white/10 ${menuItemFocus}`}
                    onClick={() => {
                      closeTileMenu();
                      wm.snapWindow(win.id, iosTileRect(kind));
                    }}
                  >
                    {label}
                  </button>
                ))}
                <div className="mx-3 my-1 h-px bg-white/15" />
                {(
                  [
                    ["tl", t("左上 1/4 にタイル")],
                    ["tr", t("右上 1/4 にタイル")],
                    ["bl", t("左下 1/4 にタイル")],
                    ["br", t("右下 1/4 にタイル")],
                  ] as const
                ).map(([kind, label]) => (
                  <button
                    key={kind}
                    role="menuitem"
                    className={`block w-full px-4 py-2 text-left transition hover:bg-white/10 ${menuItemFocus}`}
                    onClick={() => {
                      closeTileMenu();
                      wm.snapWindow(win.id, iosTileRect(kind));
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      ) : (
      <>
      {/* title bar — per shell theme: Win10 keeps the flat caption
          buttons flush at the top-right (close turns red on hover);
          Win11 / ChromeOS use rounded floating caption buttons;
          macOS uses traffic-light dots at the left whose glyphs
          appear on hover; Ubuntu (GNOME/Yaru) uses round monochrome
          caption buttons at the right. */}
      <header
        className={`flex shrink-0 select-none items-stretch ${
          theme === "macos"
            ? "bg-[#2e2e32]"
            : theme === "ubuntu"
              ? "bg-[#242424]"
              : theme === "chromeos"
                ? "bg-[#292a2d]"
                : theme === "win11"
                  ? "bg-slate-800/70"
                  : "bg-[#20262e]"
        } ${
          isMobile ? "h-12" : "h-10 cursor-grab touch-none active:cursor-grabbing"
        }`}
        onPointerDown={onPointerDownTitle}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={() => {
          if (!isMobile) wm.toggleMaximize(win.id);
        }}
      >
        {leftControls && !isMobile && (
          <div className="group flex shrink-0 items-center gap-0 pl-3 pr-1">
            {/* Wave 7 hit-area pass: visible dots stay 14px, the
                buttons are 32px targets (negative margins keep
                the original advance / spacing). */}
            <button
              className={`-mx-[4.5px] flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${focusRing}`}
              title={t("閉じる")}
              aria-label={t("閉じる")}
              onClick={() => wm.closeWindow(win.id)}
            >
              <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#ff5f57] text-[9px] font-bold leading-none text-black/55 shadow-inner transition group-hover:brightness-110">
                <span className="opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"><LucideGlyph name="x" size={8} /></span>
              </span>
            </button>
            <button
              className={`-mx-[4.5px] flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${focusRing}`}
              title={t("最小化")}
              aria-label={t("最小化")}
              onClick={() => wm.minimizeWindow(win.id)}
            >
              <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#febc2e] text-[9px] font-bold leading-none text-black/55 shadow-inner transition group-hover:brightness-110">
                <span className="opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">−</span>
              </span>
            </button>
            <button
              className={`-mx-[4.5px] flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${focusRing}`}
              title={win.maximized ? t("元に戻す") : t("最大化")}
              aria-label={win.maximized ? t("元に戻す") : t("最大化")}
              onClick={() => wm.toggleMaximize(win.id)}
            >
              <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#28c840] text-[8px] font-bold leading-none text-black/55 shadow-inner transition group-hover:brightness-110">
                <span className="opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">＋</span>
              </span>
            </button>
          </div>
        )}
        <div
          className={`flex min-w-0 flex-1 items-center gap-2 px-3 ${
            theme === "macos" && !isMobile ? "justify-center text-center" : ""
          }`}
        >
          {theme !== "macos" && <AppIcon appId={win.appId} size={19} fallback={win.icon} />}
          <span className="truncate text-sm font-medium">{displayTitle}</span>
        </div>
        {menuButton}
        {!leftControls && theme === "ubuntu" && (
          <div className="flex shrink-0 items-center gap-1.5 pr-3">
            <button
              className={`relative flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-[11px] leading-none text-slate-200 transition-colors after:absolute after:-inset-1 after:content-[''] hover:bg-white/25 ${focusRing}`}
              title={t("最小化")}
              aria-label={t("最小化")}
              onClick={() => wm.minimizeWindow(win.id)}
            >
              −
            </button>
            {!isMobile && (
              <button
                className={`relative flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-[10px] leading-none text-slate-200 transition-colors after:absolute after:-inset-1 after:content-[''] hover:bg-white/25 ${focusRing}`}
                title={win.maximized ? t("元に戻す") : t("最大化")}
                aria-label={win.maximized ? t("元に戻す") : t("最大化")}
                onClick={() => wm.toggleMaximize(win.id)}
              >
                {win.maximized ? <LucideGlyph name="copy" size={10} /> : <LucideGlyph name="square" size={10} />}
              </button>
            )}
            <button
              className={`relative flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-[11px] leading-none text-slate-200 transition-colors after:absolute after:-inset-1 after:content-[''] hover:bg-white/25 ${focusRing}`}
              title={t("閉じる")}
              aria-label={t("閉じる")}
              onClick={() => wm.closeWindow(win.id)}
            >
              <LucideGlyph name="x" size={11} />
            </button>
          </div>
        )}
        {!leftControls && theme !== "ubuntu" && (
        <div
          className={`flex shrink-0 ${
            (theme === "win11" || theme === "chromeos") && !isMobile
              ? "items-center gap-0.5 pr-1.5"
              : "items-stretch"
          }`}
        >
          <button
            className={`flex items-center justify-center text-slate-200 transition-colors hover:bg-white/15 ${focusRing} ${
              roundCap ? "h-8 w-10 rounded-full" : isMobile ? "w-12" : "w-11"
            }`}
            title={t("最小化")}
            aria-label={t("最小化")}
            onClick={() => wm.minimizeWindow(win.id)}
          >
            <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden="true">
              <rect x="0" y="4.5" width="10" height="1" fill="currentColor" />
            </svg>
          </button>
          {!isMobile && (
            <button
              ref={theme === "win11" ? snapBtnRef : undefined}
              className={`flex items-center justify-center text-slate-200 transition-colors hover:bg-white/15 ${focusRing} ${
                roundCap ? "h-8 w-10 rounded-full" : "w-11"
              }`}
              title={win.maximized ? t("元に戻す") : t("最大化")}
              aria-label={win.maximized ? t("元に戻す") : t("最大化")}
              aria-haspopup={theme === "win11" ? "true" : undefined}
              aria-expanded={theme === "win11" ? snapMenuOpen : undefined}
              onClick={() => wm.toggleMaximize(win.id)}
              onMouseEnter={theme === "win11" ? snapHoverIn : undefined}
              onMouseLeave={theme === "win11" ? snapHoverOut : undefined}
              onFocus={theme === "win11" ? snapHoverIn : undefined}
            >
              {win.maximized ? (
                <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden="true">
                  <g fill="none" stroke="currentColor" strokeWidth="1">
                    <rect x="2" y="0.5" width="7.5" height="7.5" />
                    <path d="M0.5 9.5 v-7 h2 M0.5 2.5 h-0" />
                    <rect x="0.5" y="2" width="7.5" height="7.5" fill="currentColor" />
                  </g>
                </svg>
              ) : (
                <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden="true">
                  <rect x="0.5" y="0.5" width="9" height="9" fill="none" stroke="currentColor" strokeWidth="1" />
                </svg>
              )}
            </button>
          )}
          <button
            className={`flex items-center justify-center text-slate-100 transition-colors hover:bg-[#e81123] ${focusRing} ${
              roundCap ? "h-8 w-10 rounded-full" : isMobile ? "w-12" : "w-11"
            }`}
            title={t("閉じる")}
            aria-label={t("閉じる")}
            onClick={() => wm.closeWindow(win.id)}
          >
            <svg viewBox="0 0 10 10" className="h-3 w-3" aria-hidden="true">
              <path d="M0.5 0.5 L9.5 9.5 M9.5 0.5 L0.5 9.5" stroke="currentColor" strokeWidth="1" />
            </svg>
          </button>
        </div>
        )}
      </header>
      </>
      )}

      {/* Wave 5 window menu (pin + opacity), opened from the
          title bar's menu button above. */}
      {windowMenu}

      {/* Win11 Snap Layouts gallery, hanging off the maximize
          button (see the hover bookkeeping above). */}
      {snapMenuOpen && theme === "win11" && !isMobile && (
        <SnapLayoutMenu
          win={win}
          onClose={() => setSnapMenuOpen(false)}
          onHoverIn={snapHoverIn}
          onHoverOut={snapHoverOut}
        />
      )}

      {/* content */}
      <div className="relative min-h-0 flex-1">{children}</div>

      {/* resize handles */}
      {!isMobile && !win.maximized && (
        <>
          <div
            className={`absolute right-0 top-10 h-[calc(100%-2.5rem)] w-1.5 cursor-ew-resize touch-none [@media(pointer:coarse)]:w-3.5 ${resizeHandleFocus}`}
            role="separator"
            aria-orientation="vertical"
            aria-label={t("右端で幅を変更")}
            title={t("右端で幅を変更")}
            aria-valuemin={320}
            aria-valuenow={win.width}
            tabIndex={0}
            onKeyDown={onResizeKeyDown("resize-e")}
            onPointerDown={onPointerDownResize("resize-e")}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          />
          <div
            className={`absolute bottom-0 left-0 h-1.5 w-[calc(100%-1rem)] cursor-ns-resize touch-none [@media(pointer:coarse)]:h-3.5 ${resizeHandleFocus}`}
            role="separator"
            aria-orientation="horizontal"
            aria-label={t("下端で高さを変更")}
            title={t("下端で高さを変更")}
            aria-valuemin={200}
            aria-valuenow={win.height}
            tabIndex={0}
            onKeyDown={onResizeKeyDown("resize-s")}
            onPointerDown={onPointerDownResize("resize-s")}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          />
          <div
            className={`absolute bottom-0 right-0 cursor-nwse-resize touch-none after:absolute after:-inset-1 after:content-[''] ${resizeHandleFocus} ${
              theme === "ios" ? "h-6 w-6" : "h-4 w-4"
            }`}
            role="separator"
            aria-label={t("右下でサイズを変更")}
            title={t("右下でサイズを変更")}
            aria-valuetext={`${win.width} × ${win.height}`}
            tabIndex={0}
            onKeyDown={onResizeKeyDown("resize-se")}
            onPointerDown={onPointerDownResize("resize-se")}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            {theme === "ios" ? (
              // iPadOS grab handle (2026-12-08): the small curved
              // grip arcs in the window's bottom-right corner.
              <svg viewBox="0 0 24 24" className="h-full w-full text-white/45">
                <path
                  d="M21.5 9 A12.5 12.5 0 0 1 9 21.5 M21.5 15.5 A6 6 0 0 1 15.5 21.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            ) : (
              <svg viewBox="0 0 16 16" className="h-full w-full text-white/40">
                <path d="M16 6 L6 16 M16 11 L11 16" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            )}
          </div>
        </>
      )}
      </section>
    </>
  );
}
