import { useEffect, useRef } from "react";
import { liveWallpaperOf, type LiveWallpaperDef } from "../lib/liveWallpaper";
import { isPowerSave, subscribeBattery } from "../lib/power";
import { useOsSettings } from "../lib/settings";

/**
 * Live wallpaper renderer (Wave 8, expanded 2026-12-28): one Canvas,
 * lightweight scenes drawn with plain 2D canvas — no libraries, no
 * images.
 *
 *  - flow       — flowing gradient blobs
 *  - particles  — drifting particles
 *  - waves      — layered sine waves
 *  - cursor     — particles that follow the mouse / finger
 *  - daynight   — a sky whose colours follow the time of day
 *  - visualizer — an audio-waveform-style equalizer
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

function mixHex(a: string, b: string, k: number): string {
  const [r1, g1, b1] = hexRgb(a);
  const [r2, g2, b2] = hexRgb(b);
  const t = Math.min(1, Math.max(0, k));
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const bl = Math.round(b1 + (b2 - b1) * t);
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  tw: number;
}

interface PointerState {
  x: number;
  y: number;
  active: boolean;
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

/* ---- day / night sky ------------------------------------------------ */

const SKY_KEYS: { h: number; top: string; bottom: string }[] = [
  { h: 0, top: "#020617", bottom: "#0f172a" },
  { h: 5, top: "#1e1b4b", bottom: "#7c3aed" },
  { h: 7, top: "#f97316", bottom: "#fde68a" },
  { h: 12, top: "#0ea5e9", bottom: "#bae6fd" },
  { h: 17, top: "#f59e0b", bottom: "#fb923c" },
  { h: 19, top: "#4c1d95", bottom: "#1e1b4b" },
  { h: 21, top: "#020617", bottom: "#0f172a" },
  { h: 24, top: "#020617", bottom: "#0f172a" },
];

function skyAt(hour: number): { top: string; bottom: string } {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 0; i < SKY_KEYS.length - 1; i++) {
    const a = SKY_KEYS[i];
    const b = SKY_KEYS[i + 1];
    if (h >= a.h && h <= b.h) {
      const k = b.h === a.h ? 0 : (h - a.h) / (b.h - a.h);
      return { top: mixHex(a.top, b.top, k), bottom: mixHex(a.bottom, b.bottom, k) };
    }
  }
  return SKY_KEYS[0];
}

function drawDayNight(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeMs: number,
  particles: Particle[],
): void {
  const now = new Date();
  const hour = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
  const sky = skyAt(hour);
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, sky.top);
  grad.addColorStop(1, sky.bottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Stars: visible in the dark hours, twinkling.
  const nightness = hour < 5.5 || hour > 19 ? 1 : hour < 7 ? (7 - hour) / 1.5 : hour < 21 ? (hour - 19) / 2 : 1;
  const starAlpha = Math.max(0, Math.min(1, nightness));
  if (starAlpha > 0.05) {
    const t = timeMs / 1000;
    for (let i = 0; i < Math.min(particles.length, 90); i++) {
      const p = particles[i];
      const x = (p.tw * 137.5) % 1 < 0 ? 0 : ((p.x / Math.max(1, w)) * w + 0.5) % w;
      const y = ((p.y / Math.max(1, h)) * h * 0.62) % Math.max(1, h * 0.62);
      const tw = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 1.3 + p.tw * 5));
      ctx.beginPath();
      ctx.arc(x, y, p.r * 0.55 + 0.4, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${0.75 * starAlpha * tw})`;
      ctx.fill();
    }
  }

  // Sun (6–18) / moon (18–6) arc.
  const isDay = hour >= 6 && hour <= 18;
  const p = isDay ? (hour - 6) / 12 : ((hour < 6 ? hour + 6 : hour - 18) / 12);
  const cx = w * (0.08 + 0.84 * p);
  const cy = h * (0.82 - Math.sin(p * Math.PI) * 0.62);
  const rad = Math.max(10, Math.min(w, h) * 0.075);
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad * 4.5);
  if (isDay) {
    glow.addColorStop(0, "rgba(255,236,170,0.9)");
    glow.addColorStop(0.35, "rgba(253,186,116,0.35)");
    glow.addColorStop(1, "rgba(253,186,116,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(cx - rad * 4.5, cy - rad * 4.5, rad * 9, rad * 9);
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fillStyle = "#fde68a";
    ctx.fill();
  } else {
    glow.addColorStop(0, "rgba(224,242,254,0.55)");
    glow.addColorStop(1, "rgba(224,242,254,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(cx - rad * 4.5, cy - rad * 4.5, rad * 9, rad * 9);
    ctx.beginPath();
    ctx.arc(cx, cy, rad * 0.8, 0, Math.PI * 2);
    ctx.fillStyle = "#f1f5f9";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + rad * 0.32, cy - rad * 0.22, rad * 0.72, 0, Math.PI * 2);
    ctx.fillStyle = sky.top;
    ctx.fill();
  }
}

/* ---- audio-waveform-style visualizer -------------------------------- */

function drawVisualizer(
  ctx: CanvasRenderingContext2D,
  def: LiveWallpaperDef,
  w: number,
  h: number,
  t: number,
): void {
  const [base, mid, bright] = def.colors;
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, base);
  bg.addColorStop(1, "#05010d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const bars = 48;
  const gap = Math.max(1, w / bars / 4);
  const barW = Math.max(1.5, w / bars - gap);
  const midY = h * 0.58;
  const maxH = h * 0.42;

  ctx.save();
  for (let i = 0; i < bars; i++) {
    const x = (i / bars) * w;
    const n1 = Math.sin(i * 0.37 + t * 1.7);
    const n2 = Math.sin(i * 0.91 - t * 2.4);
    const n3 = Math.sin(i * 0.17 + t * 0.9 + Math.sin(t * 0.4) * 2);
    const energy = 0.18 + 0.32 * Math.abs(n1) + 0.2 * Math.abs(n2) + 0.18 * Math.abs(n3);
    const centerBoost = 1 - Math.abs(i / (bars - 1) - 0.5) * 0.7;
    const bh = Math.max(2, maxH * energy * centerBoost);
    const g = ctx.createLinearGradient(0, midY - bh, 0, midY + bh);
    g.addColorStop(0, rgba(bright, 0.95));
    g.addColorStop(0.5, rgba(mid, 0.75));
    g.addColorStop(1, rgba(bright, 0.25));
    ctx.fillStyle = g;
    ctx.shadowColor = rgba(bright, 0.6);
    ctx.shadowBlur = 12;
    ctx.fillRect(x, midY - bh, barW, bh * 2);
    // reflection
    ctx.shadowBlur = 0;
    const rg = ctx.createLinearGradient(0, midY, 0, midY + bh * 1.6);
    rg.addColorStop(0, rgba(mid, 0.22));
    rg.addColorStop(1, rgba(mid, 0));
    ctx.fillStyle = rg;
    ctx.fillRect(x, midY, barW, bh * 1.6);
  }
  ctx.restore();

  // smooth waveform line across the middle
  ctx.beginPath();
  for (let x = 0; x <= w; x += Math.max(2, w / 240)) {
    const u = x / Math.max(1, w);
    const y =
      midY +
      Math.sin(u * Math.PI * 10 + t * 3.1) * h * 0.035 * (0.6 + 0.4 * Math.sin(t * 1.2)) +
      Math.sin(u * Math.PI * 23 - t * 4.2) * h * 0.016;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = rgba(bright, 0.55);
  ctx.lineWidth = Math.max(1, h / 280);
  ctx.stroke();
}

/* ---- pointer-following particles ----------------------------------- */

function drawCursorParticles(
  ctx: CanvasRenderingContext2D,
  def: LiveWallpaperDef,
  w: number,
  h: number,
  t: number,
  particles: Particle[],
  pointer: PointerState,
): void {
  const [base, mid, bright] = def.colors;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Auto-drift when the pointer has not moved yet (e.g. previews).
  const px = pointer.active ? pointer.x : w * (0.5 + 0.22 * Math.sin(t * 0.35));
  const py = pointer.active ? pointer.y : h * (0.5 + 0.18 * Math.cos(t * 0.27));
  const scale = Math.max(w, h) / 1000;

  const glow = ctx.createRadialGradient(px, py, 0, px, py, 220 * scale + 60);
  glow.addColorStop(0, rgba(bright, 0.32));
  glow.addColorStop(0.4, rgba(mid, 0.2));
  glow.addColorStop(1, rgba(mid, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(px - 300 * scale, py - 300 * scale, 600 * scale, 600 * scale);

  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const orbit = (36 + (i % 9) * 26) * scale;
    const ang = t * (0.3 + (i % 5) * 0.08) + p.tw;
    const x = px + Math.cos(ang) * orbit + Math.sin(t * 0.7 + p.tw * 2) * 14 * scale;
    const y = py + Math.sin(ang * 1.13) * orbit * 0.7 + Math.cos(t * 0.5 + p.tw) * 14 * scale;
    const tw = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 2 + p.tw * 3));
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(x, y);
    ctx.strokeStyle = rgba(bright, 0.1 * tw);
    ctx.lineWidth = Math.max(0.5, 0.8 * scale);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, (p.r * 0.9 + 0.4) * scale, 0, Math.PI * 2);
    ctx.fillStyle = rgba(bright, 0.65 * tw);
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";

  // pointer core
  ctx.beginPath();
  ctx.arc(px, py, Math.max(2, 4.5 * scale), 0, Math.PI * 2);
  ctx.fillStyle = rgba(bright, 0.9);
  ctx.fill();
}

function drawScene(
  ctx: CanvasRenderingContext2D,
  def: LiveWallpaperDef,
  w: number,
  h: number,
  timeMs: number,
  particles: Particle[],
  pointer: PointerState,
): void {
  const t = timeMs / 1000;
  const [base, mid, bright] = def.colors;

  if (def.kind === "daynight") {
    drawDayNight(ctx, w, h, timeMs, particles);
    return;
  }
  if (def.kind === "visualizer") {
    drawVisualizer(ctx, def, w, h, t);
    return;
  }
  if (def.kind === "cursor") {
    drawCursorParticles(ctx, def, w, h, t, particles, pointer);
    return;
  }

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
      const y = h * (0.5 + 0.34 * Math.cos(t * b.fy * Math.PI * 2 + b.py));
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
  const pointerRef = useRef<PointerState>({ x: 0, y: 0, active: false });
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
      particles = makeParticles(w, h, preview ? 36 : Math.min(120, Math.round((w * h) / 14000)));
      pointerRef.current = preview
        ? { x: w * 0.5, y: h * 0.55, active: true }
        : { x: w * 0.5, y: h * 0.5, active: false };
      drawScene(ctx, def, w, h, performance.now(), particles, pointerRef.current);
    };
    resize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);
    window.addEventListener("resize", resize);

    // Interactive wallpapers: track the pointer in backing-store coords.
    const setPointer = (clientX: number, clientY: number) => {
      if (preview) return;
      const rect = canvas.getBoundingClientRect();
      const sx = w / Math.max(1, rect.width);
      const sy = h / Math.max(1, rect.height);
      pointerRef.current = {
        x: (clientX - rect.left) * sx,
        y: (clientY - rect.top) * sy,
        active: true,
      };
    };
    const onPointerMove = (e: PointerEvent) => setPointer(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (touch) setPointer(touch.clientX, touch.clientY);
    };
    const interactive = !preview && def.kind === "cursor";
    if (interactive) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("touchmove", onTouchMove, { passive: true });
    }

    const prefersReduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Static mode: one frame only, no loop at all.
    if (reduceMotion || prefersReduced) {
      return () => {
        ro?.disconnect();
        window.removeEventListener("resize", resize);
        if (interactive) {
          window.removeEventListener("pointermove", onPointerMove);
          window.removeEventListener("touchmove", onTouchMove);
        }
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
      drawScene(ctx, def, w, h, now, particles, pointerRef.current);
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
      if (interactive) {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("touchmove", onTouchMove);
      }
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
