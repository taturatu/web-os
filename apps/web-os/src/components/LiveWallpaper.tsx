import { useEffect, useRef } from "react";
import { liveWallpaperOf, type LiveWallpaperDef } from "../lib/liveWallpaper";
import { isPowerSave, subscribeBattery } from "../lib/power";
import { useOsSettings } from "../lib/settings";

/**
 * Live wallpaper renderer (Wave 8): one Canvas, three lightweight
 * scenes (flowing gradient blobs / drifting particles / layered
 * waves), drawn with plain 2D canvas — no libraries, no images.
 *
 * Power & motion care (all automatic):
 *  - reduceMotion ON (or the OS prefers-reduced-motion): a single
 *    static frame is drawn and the loop never starts;
 *  - the tab being hidden (visibilitychange) pauses the loop;
 *  - battery at ≤20% and not charging (navigator.getBattery, where
 *    available) pauses the loop — this doubles as the power-saver
 *    hook, as OsSettings has no dedicated power-save switch;
 *  - the canvas backing store is capped (DPR ≤ 1.5 on the desktop,
 *    1 in previews, and a hard pixel ceiling) and the frame rate is
 *    throttled (~30fps desktop, ~20fps preview).
 *
 * `preview` renders the same scene small and cheap for the
 * wallpaper studio's picker tiles.
 */

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex: string, a: number): string {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  tw: number;
}

function makeParticles(w: number, h: number, count: number): Particle[] {
  return Array.from({ length: count }, (_, i) => ({
    x: Math.random() * w,
    y: Math.random() * h,
    vx: (Math.random() - 0.5) * 0.16,
    vy: -0.05 - Math.random() * 0.14,
    r: 0.8 + Math.random() * 2.2,
    tw: (i * 1.7) % (Math.PI * 2),
  }));
}

function drawScene(
  ctx: CanvasRenderingContext2D,
  def: LiveWallpaperDef,
  w: number,
  h: number,
  timeMs: number,
  particles: Particle[],
): void {
  const t = timeMs / 1000;
  const [base, mid, bright] = def.colors;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  if (def.kind === "flow") {
    // Three large soft blobs drifting on slow Lissajous paths over
    // the deep base; "lighter" blending keeps it luminous, not muddy.
    ctx.globalCompositeOperation = "lighter";
    const blobs: { c: string; fx: number; fy: number; px: number; py: number; r: number }[] = [
      { c: mid, fx: 0.021, fy: 0.017, px: 0, py: 2.1, r: 0.62 },
      { c: bright, fx: 0.016, fy: 0.026, px: 2.4, py: 0.6, r: 0.5 },
      { c: mid, fx: 0.027, fy: 0.013, px: 4.2, py: 4.0, r: 0.42 },
    ];
    for (const b of blobs) {
      const x = w * (0.5 + 0.34 * Math.sin(t * b.fx * Math.PI * 2 + b.px));
      const y = h * (0.5 + 0.34 * Math.cos(t * b.fy * Math.PI * 2 + b.py) * (h > 0 ? 1 : 1));
      const r = Math.max(w, h) * b.r;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba(b.c, 0.55));
      g.addColorStop(1, rgba(b.c, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = "source-over";
    return;
  }

  if (def.kind === "particles") {
    // Slow upward drift with a gentle sideways sway and twinkle.
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, rgba(mid, 0.35));
    grad.addColorStop(1, rgba(base, 0));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    for (const p of particles) {
      const twinkle = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.4 + p.tw));
      ctx.beginPath();
      ctx.arc(p.x + Math.sin(t * 0.5 + p.tw) * 6, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = rgba(bright, 0.75 * twinkle);
      ctx.fill();
    }
    return;
  }

  // waves: four translucent sine layers, lower = brighter, each
  // scrolling at its own speed.
  for (let layer = 0; layer < 4; layer++) {
    const amp = h * (0.035 + layer * 0.012);
    const baseY = h * (0.52 + layer * 0.11);
    const speed = 0.25 + layer * 0.13;
    const wl = w * (0.55 - layer * 0.07);
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) {
      const y =
        baseY +
        Math.sin((x / wl) * Math.PI * 2 + t * speed) * amp +
        Math.sin((x / (wl * 0.37)) * Math.PI * 2 - t * speed * 0.6) * amp * 0.35;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = rgba(layer % 2 === 0 ? mid : bright, 0.16 + layer * 0.07);
    ctx.fill();
  }
}

export default function LiveWallpaper({
  wallpaperId,
  preview = false,
  className = "",
}: {
  wallpaperId: string;
  preview?: boolean;
  className?: string;
}) {
  const settings = useOsSettings();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const def = liveWallpaperOf(wallpaperId);
  const reduceMotion = settings.reduceMotion;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !def) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dprCap = preview ? 1 : 1.5;
    const maxSide = preview ? 480 : 1600;
    let w = 0;
    let h = 0;
    let particles: Particle[] = [];
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      const scale = Math.min(1, maxSide / Math.max(rect.width, rect.height, 1));
      w = Math.max(2, Math.round(rect.width * dpr * scale));
      h = Math.max(2, Math.round(rect.height * dpr * scale));
      canvas.width = w;
      canvas.height = h;
      particles = makeParticles(w, h, preview ? 36 : Math.min(90, Math.round((w * h) / 16000)));
      drawScene(ctx, def, w, h, performance.now(), particles);
    };
    resize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);
    window.addEventListener("resize", resize);

    const prefersReduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Static mode: one frame only, no loop at all.
    if (reduceMotion || prefersReduced) {
      return () => {
        ro?.disconnect();
        window.removeEventListener("resize", resize);
      };
    }

    let raf = 0;
    let last = 0;
    let stopped = false;
    const frameInterval = 1000 / (preview ? 20 : 30);
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < frameInterval) return;
      last = now;
      // Advance particles here (drawScene only reads positions).
      if (def.kind === "particles") {
        for (const p of particles) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.y < -4) {
            p.y = h + 4;
            p.x = Math.random() * w;
          }
          if (p.x < -4) p.x = w + 4;
          if (p.x > w + 4) p.x = -4;
        }
      }
      drawScene(ctx, def, w, h, now, particles);
    };
    const start = () => {
      if (stopped || raf) return;
      raf = requestAnimationFrame(loop);
    };
    const pause = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };

    // Auto-pause: hidden tab or power-save (low battery). The
    // battery subscription is the shared one in lib/power
    // (2026-12-18, A-2) — this component no longer fetches its
    // own BatteryManager.
    const syncRunState = () => {
      if (document.hidden || isPowerSave()) pause();
      else start();
    };
    const onVis = () => syncRunState();
    document.addEventListener("visibilitychange", onVis);
    const unsubBattery = subscribeBattery(() => syncRunState());
    syncRunState();
    start();

    return () => {
      stopped = true;
      pause();
      ro?.disconnect();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
      unsubBattery();
    };
  }, [def, preview, reduceMotion]);

  if (!def) return null;
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    />
  );
}
