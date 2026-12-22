import { useEffect, useState } from "react";

/**
 * On-screen (software) keyboard support (Wave 7, 2026-12-13).
 *
 * On phones the software keyboard shrinks the *visual* viewport
 * but not the layout viewport, so fixed-height shells keep their
 * full height and whatever sits under the keyboard — the focused
 * input, the Linux terminal's prompt line — is hidden behind it.
 *
 * The common mechanism lives here, once, for the whole shell:
 *
 * - initSoftKeyboardSupport() (called once by App) tracks
 *   window.visualViewport. While the keyboard is up it publishes
 *   the visible height as the CSS variable --webos-vvh on <html>
 *   and sets data-soft-keyboard="1"; index.css then sizes #root
 *   to that height, so the desktop / phone shell (both h-full)
 *   reflow into the visible area instead of sliding under the
 *   keyboard.
 * - A capture-phase focusin listener scrolls the focused editable
 *   element into view (block: "nearest") once the keyboard has
 *   had a moment to open, and again whenever the visual viewport
 *   changes while an editable element keeps focus. That covers
 *   the surfaces the #root resize cannot move (fixed overlays
 *   such as the lock screen, nested scroll panes inside apps).
 * - Components that need the inset themselves (the Linux app,
 *   whose terminal lives in an iframe inside a fixed-size window)
 *   use useSoftKeyboardInset() / getSoftKeyboardInset() and the
 *   SOFT_KEYBOARD_EVENT.
 *
 * Desktop browsers report no meaningful inset (visual viewport ≈
 * layout viewport), so all of this stays inert there.
 */

export const SOFT_KEYBOARD_EVENT = "webos-soft-keyboard";

export interface SoftKeyboardState {
  /** True while a software keyboard is judged to be open. */
  open: boolean;
  /** Pixels of the layout viewport covered by the keyboard. */
  inset: number;
  /** Height of the visible (visual) viewport in px. */
  visibleHeight: number;
}

/** Below this overlap (px) the difference is browser chrome
 *  (collapsing URL bar etc.), not a keyboard. */
const KEYBOARD_MIN_INSET = 120;

let state: SoftKeyboardState = { open: false, inset: 0, visibleHeight: 0 };

export function getSoftKeyboardState(): SoftKeyboardState {
  return state;
}

export function getSoftKeyboardInset(): number {
  return state.open ? state.inset : 0;
}

function measure(): SoftKeyboardState {
  const vv = window.visualViewport;
  const layoutHeight = window.innerHeight;
  if (!vv) return { open: false, inset: 0, visibleHeight: layoutHeight };
  const inset = Math.max(0, layoutHeight - vv.height - vv.offsetTop);
  return {
    open: inset > KEYBOARD_MIN_INSET,
    inset,
    visibleHeight: vv.height,
  };
}

function isEditable(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = (el as HTMLInputElement).type;
    // Only text-entry inputs raise the keyboard; checkbox / range /
    // button-like inputs must not trigger scroll jumps.
    return !["checkbox", "radio", "range", "button", "submit", "reset", "file", "hidden", "image", "color"].includes(type);
  }
  return false;
}

let scrollTimer: number | null = null;

function scrollFocusedIntoViewSoon(): void {
  if (scrollTimer !== null) window.clearTimeout(scrollTimer);
  // Wait for the keyboard animation / the #root resize to settle;
  // scrolling against the pre-keyboard layout lands nowhere.
  scrollTimer = window.setTimeout(() => {
    scrollTimer = null;
    const el = document.activeElement;
    if (!isEditable(el)) return;
    try {
      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    } catch {
      el.scrollIntoView();
    }
  }, 320);
}

let installed = false;

/** Install the shell-wide keyboard tracking. Idempotent. */
export function initSoftKeyboardSupport(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const vv = window.visualViewport;
  const root = document.documentElement;

  const update = () => {
    const next = measure();
    const changed =
      next.open !== state.open ||
      Math.abs(next.inset - state.inset) > 1 ||
      Math.abs(next.visibleHeight - state.visibleHeight) > 1;
    state = next;
    if (next.open) {
      root.style.setProperty("--webos-vvh", `${next.visibleHeight}px`);
      root.dataset.softKeyboard = "1";
    } else {
      root.style.removeProperty("--webos-vvh");
      delete root.dataset.softKeyboard;
    }
    if (changed) {
      window.dispatchEvent(
        new CustomEvent<SoftKeyboardState>(SOFT_KEYBOARD_EVENT, { detail: { ...next } }),
      );
      // The visible area moved while something is being typed:
      // keep the focused field inside it.
      if (next.open && isEditable(document.activeElement)) {
        scrollFocusedIntoViewSoon();
      }
    }
  };

  update();
  vv?.addEventListener("resize", update);
  vv?.addEventListener("scroll", update);
  window.addEventListener("resize", update);
  window.addEventListener("orientationchange", update);
  document.addEventListener(
    "focusin",
    (e) => {
      if (isEditable(e.target as Element)) scrollFocusedIntoViewSoon();
    },
    true,
  );
}

/** React hook: the current keyboard inset in px (0 when closed). */
export function useSoftKeyboardInset(): number {
  const [inset, setInset] = useState<number>(() => getSoftKeyboardInset());
  useEffect(() => {
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<SoftKeyboardState>).detail;
      setInset(detail?.open ? detail.inset : 0);
    };
    window.addEventListener(SOFT_KEYBOARD_EVENT, onChange);
    setInset(getSoftKeyboardInset());
    return () => window.removeEventListener(SOFT_KEYBOARD_EVENT, onChange);
  }, []);
  return inset;
}
