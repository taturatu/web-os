/**
 * macOS genie effect — the real warp, not a CSS approximation
 * (2026-12-03, user: "別にcssにこだわらんでもいい" — stop limiting
 * the implementation to what CSS can express).
 *
 * How it works: the window's DOM is cloned once, then sliced into
 * ~30 horizontal bands. Each band is a clipped strip holding its
 * own copy of the clone, offset so the strip shows its slice of
 * the window. A rAF loop warps the bands with the same math the
 * real genie has: every band travels toward the Dock icon rect
 * with a delay that grows toward the top of the window, so the
 * bottom edge lands first and the rest pours after it, pinching
 * inward as it goes — the lampshade / funnel silhouette. Restore
 * runs the same warp backwards.
 *
 * Why bands of live DOM instead of a WebGL texture warp (the
 * first implementation, replaced the same day): the bitmap for
 * the texture came from an SVG <foreignObject> rasterization,
 * and Chrome treats every canvas drawn from a foreignObject SVG
 * as TAINTED (measured on production 2026-12-03: even a trivial
 * text div on example.com taints; texImage2D then throws
 * "Tainted canvases may not be loaded"). A shader-precision link
 * failure on strict drivers (vertex highp vs fragment mediump
 * for a shared uniform) was the other silent killer. Bands of
 * cloned DOM have neither problem — no canvas, no WebGL, no
 * rasterization step — and they keep the window's real pixels
 * (text stays crisp, emoji render, live canvas contents are
 * carried over as images by prepareSnapshot).
 *
 * Anything that cannot be cloned faithfully (the window holds an
 * <iframe> or a <video> — a clone would load a second, live copy)
 * or where the user prefers reduced motion is the caller's cue
 * to fall back to the CSS funnel classes in index.css, which
 * remain the safety net. Accepted limits of the band approach:
 * band edges can stair-step by a pixel on the curved silhouette
 * (36 bands at ~14 px keep it subtle at 360 ms), and there is no
 * drop-shadow pass under the warp.
 */

export interface GenieRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapshotPrep {
  clone: HTMLElement;
  rect: GenieRect;
}

/**
 * Synchronously clone the window element for the warp. Must run
 * while the element is in its final geometry (for a restore,
 * after the un-minimized layout is committed), because the clone
 * is what the bands render while the live element stays hidden.
 *
 * Live <canvas> content does not survive cloning, so clone
 * canvases are swapped for <img> copies of the originals'
 * bitmaps here, while the originals are still readable.
 */
export function prepareSnapshot(el: HTMLElement): SnapshotPrep | null {
  const rect = el.getBoundingClientRect();
  if (rect.width < 40 || rect.height < 40) return null;
  const clone = el.cloneNode(true) as HTMLElement;
  const origCanvases = el.querySelectorAll("canvas");
  const cloneCanvases = clone.querySelectorAll("canvas");
  origCanvases.forEach((oc, i) => {
    const cc = cloneCanvases[i];
    if (!cc) return;
    try {
      const img = document.createElement("img");
      img.src = (oc as HTMLCanvasElement).toDataURL();
      img.className = cc.className;
      const style = cc.getAttribute("style");
      if (style) img.setAttribute("style", style);
      cc.replaceWith(img);
    } catch {
      /* tainted canvas: leave the blank clone canvas in place */
    }
  });
  return {
    clone,
    rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
  };
}

/**
 * Tidy a prepared clone for band rendering: the live element is
 * absolutely positioned inside the desktop and may carry drag
 * transforms or animation classes; a band copy wants it plain,
 * at the band box's origin, at its committed size.
 */
function tidyClone(clone: HTMLElement, w: number, h: number, sourceEl: HTMLElement): void {
  clone.removeAttribute("id");
  clone.style.left = "0px";
  clone.style.top = "0px";
  clone.style.width = `${w}px`;
  clone.style.height = `${h}px`;
  clone.style.margin = "0";
  clone.style.transform = "none";
  clone.style.transition = "none";
  clone.style.animation = "none";
  clone.style.visibility = "visible";
  clone.style.opacity = "1";
  clone.style.boxShadow = "none";
  clone.style.zIndex = "auto";
  for (const cls of [
    "mac-window-in",
    "mac-window-out",
    "mac-window-genie-in",
    "mac-window-genie-out",
    "mac-window-geometry",
    "shell-window-anim",
  ]) {
    clone.classList.remove(cls);
  }
  // Inherited text styling normally flows from <body>; pin the
  // inherited basics from the live element so band copies match.
  const cs = getComputedStyle(sourceEl);
  clone.style.fontFamily = cs.fontFamily;
  clone.style.fontSize = cs.fontSize;
  clone.style.color = cs.color;
  clone.style.lineHeight = cs.lineHeight;
}

export interface GenieSliceOptions {
  /** A prepared clone (prepareSnapshot) of the window element. */
  clone: HTMLElement;
  /** The live element the clone came from (for inherited styles). */
  sourceEl: HTMLElement;
  /** Window rect in viewport coordinates. */
  from: GenieRect;
  /** Dock icon rect in viewport coordinates. */
  to: GenieRect;
  direction: "out" | "in";
  duration?: number;
  onDone?: () => void;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Play the genie warp with horizontal bands of the cloned window.
 * Fully synchronous setup; the returned cancel() removes every
 * trace. onDone fires exactly once on natural completion, and
 * never on cancel. Any internal failure finishes immediately
 * (cleanup + onDone) rather than leaving a stuck overlay: the
 * caller hides the real element while the warp owns the visuals,
 * so a warp that neither completes nor cleans up would strand an
 * invisible window.
 */
export function playGenieSlices(opts: GenieSliceOptions): { cancel: () => void } {
  const { from, to, direction } = opts;
  const duration = opts.duration ?? (direction === "out" ? 360 : 340);
  let container: HTMLDivElement | null = null;
  let raf = 0;
  let timer = 0;
  let settled = false;

  const cleanup = () => {
    cancelAnimationFrame(raf);
    window.clearTimeout(timer);
    container?.remove();
    container = null;
  };
  const finish = () => {
    if (settled) return;
    settled = true;
    cleanup();
    opts.onDone?.();
  };
  const cancel = () => {
    if (settled) return;
    settled = true;
    cleanup();
  };

  try {
    const w = Math.round(from.width);
    const h = Math.round(from.height);
    const bands = Math.max(16, Math.min(40, Math.round(h / 14)));
    const bandH = h / bands;

    container = document.createElement("div");
    container.style.cssText =
      "position:fixed;left:0;top:0;width:100%;height:100%;" +
      "z-index:99990;pointer-events:none;overflow:hidden;";

    // Build the bands: each is a clipped strip whose inner copy
    // of the clone is shifted up by the band's offset.
    const bandEls: HTMLDivElement[] = [];
    for (let i = 0; i < bands; i++) {
      const band = document.createElement("div");
      band.style.cssText =
        "position:absolute;left:0;top:0;overflow:hidden;" +
        `width:${w}px;height:${Math.ceil(bandH) + 1}px;` +
        "transform-origin:0 0;will-change:transform;";
      const inner = opts.clone.cloneNode(true) as HTMLElement;
      tidyClone(inner, w, h, opts.sourceEl);
      inner.style.position = "absolute";
      inner.style.left = "0px";
      inner.style.top = `${-i * bandH}px`;
      band.appendChild(inner);
      container.appendChild(band);
      bandEls.push(band);
    }
    document.body.appendChild(container);

    // Per-edge warp: s is the vertical position within the window
    // (0 = top edge, 1 = bottom edge). An edge's travel progress
    // lags for the top of the window, so the bottom lands first.
    const edge = (s: number, p: number) => {
      const delay = (1 - s) * 0.45;
      const lp = smooth(clamp01((p - delay) / 0.55));
      const xl = mix(from.x, to.x, lp);
      const xr = mix(from.x + from.width, to.x + to.width, lp);
      const y = mix(from.y + s * from.height, to.y + s * to.height, lp);
      // Mid-flight pinch toward the target's center line.
      const pinch = Math.sin(Math.PI * lp) * 0.12 * s;
      const cx = to.x + to.width / 2;
      return { xl: xl + (cx - xl) * pinch, xr: xr + (cx - xr) * pinch, y };
    };

    const draw = (p: number) => {
      for (let i = 0; i < bands; i++) {
        const sT = i / bands;
        const sB = (i + 1) / bands;
        const sC = (i + 0.5) / bands;
        const top = edge(sT, p);
        const bot = edge(sB, p);
        const midL = edge(sC, p);
        const sx = Math.max(0.001, (midL.xr - midL.xl) / from.width);
        const sy = Math.max(0.001, (bot.y - top.y) / bandH);
        bandEls[i].style.transform =
          `translate(${top.xl}px, ${top.y}px) scale(${sx}, ${sy})`;
      }
      if (container) {
        container.style.opacity = String(1 - 0.85 * smooth(clamp01((p - 0.78) / 0.22)));
      }
    };

    const t0 = performance.now();
    const frame = (now: number) => {
      if (settled) return;
      try {
        const t = clamp01((now - t0) / duration);
        const p = direction === "out" ? Math.pow(t, 1.25) : Math.pow(1 - t, 1.6);
        draw(p);
        if (t < 1) {
          raf = requestAnimationFrame(frame);
        } else {
          finish();
        }
      } catch {
        finish();
      }
    };
    draw(direction === "out" ? 0 : 1);
    raf = requestAnimationFrame(frame);
    // Hard stop: if rAF stalls (hidden tab, throttled frame
    // loop), never leave the overlay — or the hidden real
    // element behind it — stuck.
    timer = window.setTimeout(finish, duration + 400);
  } catch {
    finish();
  }
  return { cancel };
}
