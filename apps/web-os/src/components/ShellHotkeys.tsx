import { useEffect, useRef, useState } from "react";
import Spotlight from "./Spotlight";
import ClipboardPanel from "./ClipboardPanel";
import { isUnlockedForSession, lockNow } from "../lib/users";
import { comboFromEvent, useHotkeys } from "../lib/hotkeys";
import { requestOpenApp } from "../lib/openWith";
import { requestRunRoutine } from "../lib/routines";
import { useWindowManager } from "../wm/WindowManager";
import { getSettings, keyboardSnapOf, shellThemeOf, type ShellTheme } from "../lib/settings";
import { useIsMobile } from "../lib/useIsMobile";

type SnapZone = "left" | "right" | "top" | "bottom" | "tl" | "tr" | "bl" | "br";

/** The tiling work area for a theme — the same insets WindowFrame
 *  uses for its drag snap, so keyboard and pointer tiling agree. */
function snapWorkArea(theme: ShellTheme) {
  return theme === "ubuntu"
    ? { x: 56, y: 32, w: window.innerWidth - 56, h: window.innerHeight - 32 }
    : theme === "androidtab"
      ? { x: 0, y: 28, w: window.innerWidth, h: window.innerHeight - 28 - 64 }
      : theme === "ios"
        ? { x: 0, y: 26, w: window.innerWidth, h: window.innerHeight - 26 - 88 }
        : { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight - 48 };
}

function snapRectForZone(zone: SnapZone, theme: ShellTheme) {
  const wa = snapWorkArea(theme);
  const hw = Math.floor(wa.w / 2);
  const hh = Math.floor(wa.h / 2);
  switch (zone) {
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
}

const SNAP_ZONE_KEYS: Record<string, SnapZone> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "top",
  ArrowDown: "bottom",
  KeyQ: "tl",
  KeyW: "tr",
  KeyA: "bl",
  KeyS: "br",
};

/**
 * Keyboard snapping (Wave 12): Alt+矢印 = halves, Alt+Q/W/A/S =
 * quarters, Alt+Enter = maximize / restore, Alt+0 = back to the
 * pre-snap floating rect. Care taken to never steal keys from
 * text entry (inputs, textareas, selects, contentEditable) or
 * from the phone shell, and Settings can turn the whole set off
 * (lib/settings keyboardSnap). Acts on the active window only.
 */
function SnapHotkeys({ disabled }: { disabled: boolean }) {
  const wm = useWindowManager();
  const isMobile = useIsMobile();
  const stateRef = useRef({ wm, disabled, isMobile });
  stateRef.current = { wm, disabled, isMobile };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { wm: m, disabled: dis, isMobile: mob } = stateRef.current;
      if (dis || mob || e.repeat) return;
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      if (!isUnlockedForSession()) return;
      const settings = getSettings();
      if (!keyboardSnapOf(settings)) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const win = m.windows.find((w) => w.id === m.activeId);
      if (!win || win.minimized) return;
      const theme = shellThemeOf(settings);
      if (theme === "iphone" || theme === "android") return;
      if (e.code === "Enter") {
        e.preventDefault();
        m.toggleMaximize(win.id);
        return;
      }
      if (e.code === "Digit0") {
        e.preventDefault();
        m.restoreSnapRect(win.id);
        return;
      }
      const zone = SNAP_ZONE_KEYS[e.code];
      if (!zone) return;
      e.preventDefault();
      // A maximized window un-maximizes first, then tiles (the
      // manager's functional updates apply in order, so the snap
      // sees the restored floating rect and remembers it).
      if (win.maximized) m.toggleMaximize(win.id);
      m.snapWindow(win.id, snapRectForZone(zone, theme));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return null;
}

/**
 * Shell-wide hotkeys (Wave 3), mounted once by Desktop so they
 * work over both the windowed desktop and the phone shell:
 *
 *  - Ctrl+K / Cmd+K and Alt+Space toggle Spotlight
 *    (components/Spotlight).
 *  - Alt+V toggles the clipboard history panel
 *    (components/ClipboardPanel).
 *  - Ctrl+Alt+L locks immediately through the same lockNow()
 *    path (2026-12-14). Deliberate three-key combo, so it may
 *    fire even while typing in an app — that is the point of an
 *    instant lock.
 *  - Panic key: pressing Escape three times within 900 ms locks
 *    the OS through the regular manual-lock path — lib/users'
 *    lockNow(), the same entry the Start menu / menu bar use,
 *    which drops the session unlock and asks App to show the
 *    LockScreen via the "webos-lock-request" event.
 *
 * Panic-key care: a single Esc (closing Spotlight, a menu, the
 * desks overview…) must never lock, so the detector needs three
 * DISTINCT presses (key repeat is ignored) inside a short sliding
 * window, and it resets after firing. Esc presses that merely
 * close one of these panels still count toward the triple — three
 * deliberate Esc taps in under a second is the gesture, whichever
 * surface the first one closed.
 *
 * Spotlight / clipboard only open while the session is unlocked:
 * the desktop stays mounted (visibility-hidden) under the lock
 * screen, and a search palette must never become reachable there.
 */
/** Open-Spotlight request event (2026-12-17): the macOS menu bar's
 *  Spotlight magnifier dispatches this; ShellHotkeys owns the open
 *  state, so shell chrome asks through the window instead of prop
 *  drilling. The same unlock gate as the keyboard shortcuts applies. */
export const SPOTLIGHT_OPEN_EVENT = "webos:open-spotlight";

export function requestSpotlight() {
  window.dispatchEvent(new CustomEvent(SPOTLIGHT_OPEN_EVENT));
}

/**
 * User-added hotkeys (B-4, lib/hotkeys): launch an app or run a
 * routine. The built-ins above keep their exact behaviour; these
 * are purely additive. Unlike the instant lock, custom bindings
 * never steal keys from text entry — typing into a field is
 * never a launch gesture.
 */
function CustomHotkeys() {
  const bindings = useHotkeys();
  const ref = useRef(bindings);
  ref.current = bindings;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (!isUnlockedForSession()) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const combo = comboFromEvent(e);
      if (!combo) return;
      const binding = ref.current.find((b) => b.combo === combo);
      if (!binding) return;
      e.preventDefault();
      if (binding.action.type === "app") {
        requestOpenApp(binding.action.appId);
      } else {
        requestRunRoutine(binding.action.routineId, "manual");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return null;
}

export default function ShellHotkeys() {
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [clipboardOpen, setClipboardOpen] = useState(false);
  const escTimesRef = useRef<number[]>([]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.repeat) {
        const now = performance.now();
        const recent = escTimesRef.current.filter((t) => now - t < 900);
        recent.push(now);
        if (recent.length >= 3) {
          escTimesRef.current = [];
          setSpotlightOpen(false);
          setClipboardOpen(false);
          lockNow();
          return;
        }
        escTimesRef.current = recent;
      }
      if (e.repeat) return;

      if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        if (!isUnlockedForSession()) return;
        setClipboardOpen(false);
        setSpotlightOpen((o) => !o);
      } else if (e.altKey && (e.code === "Space" || e.key === " ")) {
        e.preventDefault();
        if (!isUnlockedForSession()) return;
        setClipboardOpen(false);
        setSpotlightOpen((o) => !o);
      } else if (e.ctrlKey && e.altKey && (e.key === "l" || e.key === "L")) {
        e.preventDefault();
        if (!isUnlockedForSession()) return;
        setSpotlightOpen(false);
        setClipboardOpen(false);
        lockNow();
      } else if (e.altKey && (e.key === "v" || e.key === "V")) {
        e.preventDefault();
        if (!isUnlockedForSession()) return;
        setSpotlightOpen(false);
        setClipboardOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    const onSpotlightRequest = () => {
      if (!isUnlockedForSession()) return;
      setClipboardOpen(false);
      setSpotlightOpen(true);
    };
    window.addEventListener(SPOTLIGHT_OPEN_EVENT, onSpotlightRequest);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(SPOTLIGHT_OPEN_EVENT, onSpotlightRequest);
    };
  }, []);

  return (
    <>
      {spotlightOpen && <Spotlight onClose={() => setSpotlightOpen(false)} />}
      {clipboardOpen && <ClipboardPanel onClose={() => setClipboardOpen(false)} />}
      <SnapHotkeys disabled={spotlightOpen || clipboardOpen} />
      <CustomHotkeys />
    </>
  );
}
