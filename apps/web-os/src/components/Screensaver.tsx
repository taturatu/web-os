import { useEffect, useRef, useState } from "react";
import { useOsSettings, WALLPAPERS } from "../lib/settings";
import { isUnlockedForSession } from "../lib/users";
import { needsOobe } from "../lib/oobe";

/**
 * Screensaver (review #9, entertainment priority 2026-12-13).
 *
 * After 3 minutes without input on the desktop, one of three
 * savers takes over the screen, rotating every 40 s:
 *   - "dvd":   the Web OS logo bouncing around the screen,
 *              changing colour at every wall (the DVD-logo gag);
 *   - "stars": a canvas starfield warp;
 *   - "clock": a big clock over a slow slideshow of the built-in
 *              wallpaper gradients.
 * Any pointer or key activity dismisses it. With the reduce-motion
 * accessibility setting on, only the static clock is shown.
 * It never runs over the lock screen or the setup wizard.
 */
const IDLE_MS = 3 * 60 * 1000;
const ROTATE_MS = 40 * 1000;
type Mode = "dvd" | "stars" | "clock";
const MODES: Mode[] = ["dvd", "stars", "clock"];

export default function Screensaver() {
  const settings = useOsSettings();
  const [active, setActive] = useState(false);
  const [modeIdx, setModeIdx] = useState(0);
  const lastInputRef = useRef(Date.now());

  useEffect(() => {
    const bump = () => {
      lastInputRef.current = Date.now();
      setActive((a) => {
        if (a) return false;
        return a;
      });
    };
    const onMove = () => {
      // Pointer MOVE alone only counts while the saver is off —
      // otherwise the slightest desk vibration would kill it; a
      // click or a key always dismisses.
      lastInputRef.current = Date.now();
    };
    window.addEventListener("pointerdown", bump, true);
    window.addEventListener("keydown", bump, true);
    window.addEventListener("wheel", bump, true);
    window.addEventListener("pointermove", onMove, true);
    const iv = window.setInterval(() => {
      if (!isUnlockedForSession() || needsOobe()) return;
      if (Date.now() - lastInputRef.current >= IDLE_MS) setActive(true);
    }, 5000);
    return () => {
      window.removeEventListener("pointerdown", bump, true);
      window.removeEventListener("keydown", bump, true);
      window.removeEventListener("wheel", bump, true);
      window.removeEventListener("pointermove", onMove, true);
      window.clearInterval(iv);
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const iv = window.setInterval(
      () => setModeIdx((i) => (i + 1) % MODES.length),
      ROTATE_MS,
    );
    return () => window.clearInterval(iv);
  }, [active]);

  if (!active) return null;
  const mode: Mode = settings.reduceMotion ? "clock" : MODES[modeIdx % MODES.length];
  return (
    <div
      className="fixed inset-0 z-[10006] cursor-none overflow-hidden bg-black"
      onPointerDown={() => setActive(false)}
      role="presentation"
      aria-hidden="true"
    >
      {mode === "dvd" && <DvdLogo />}
      {mode === "stars" && <Starfield />}
      {mode === "clock" && <ClockSlideshow />}
    </div>
  );
}

function DvdLogo() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let x = 60;
    let y = 40;
    let vx = 130;
    let vy = 97;
    let hue = 200;
    let last = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const el = ref.current;
      if (el) {
        const w = window.innerWidth - el.offsetWidth;
        const h = window.innerHeight - el.offsetHeight;
        x += vx * dt;
        y += vy * dt;
        if (x <= 0 || x >= w) {
          vx = -vx;
          x = Math.max(0, Math.min(w, x));
          hue = (hue + 47) % 360;
        }
        if (y <= 0 || y >= h) {
          vy = -vy;
          y = Math.max(0, Math.min(h, y));
          hue = (hue + 83) % 360;
        }
        el.style.transform = `translate(${x}px, ${y}px)`;
        el.style.background = `hsl(${hue} 80% 45%)`;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div
      ref={ref}
      className="absolute left-0 top-0 flex h-20 w-36 items-center justify-center rounded-2xl text-xl font-black tracking-wide text-white shadow-2xl"
    >
      Web OS
    </div>
  );
}

function Starfield() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const stars = Array.from({ length: 260 }, () => ({
      x: (Math.random() - 0.5) * canvas.width,
      y: (Math.random() - 0.5) * canvas.height,
      z: Math.random() * canvas.width,
    }));
    let raf = 0;
    const step = () => {
      const { width: w, height: h } = canvas;
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#fff";
      for (const s of stars) {
        s.z -= 6;
        if (s.z <= 1) {
          s.x = (Math.random() - 0.5) * w;
          s.y = (Math.random() - 0.5) * h;
          s.z = w;
        }
        const px = (s.x / s.z) * w + w / 2;
        const py = (s.y / s.z) * h + h / 2;
        const r = Math.max(0.4, (1 - s.z / w) * 2.4);
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="absolute inset-0 h-full w-full" />;
}

function ClockSlideshow() {
  const [now, setNow] = useState(() => new Date());
  const [wpIdx, setWpIdx] = useState(0);
  useEffect(() => {
    const iv = window.setInterval(() => setNow(new Date()), 1000);
    const wp = window.setInterval(
      () => setWpIdx((i) => (i + 1) % WALLPAPERS.length),
      12000,
    );
    return () => {
      window.clearInterval(iv);
      window.clearInterval(wp);
    };
  }, []);
  const wp = WALLPAPERS[wpIdx % WALLPAPERS.length];
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return (
    <div className={`absolute inset-0 ${wp.className} transition-[background] duration-1000`}>
      <div className="flex h-full flex-col items-center justify-center text-white [text-shadow:0_2px_18px_rgba(0,0,0,0.55)]">
        <p className="font-mono text-[18vw] font-thin leading-none sm:text-[9rem]">
          {hh}:{mm}
        </p>
        <p className="mt-2 text-lg opacity-90">
          {now.toLocaleDateString(undefined, {
            month: "long",
            day: "numeric",
            weekday: "long",
          })}
        </p>
      </div>
    </div>
  );
}
