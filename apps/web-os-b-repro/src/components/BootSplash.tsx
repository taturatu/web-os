import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

/**
 * Boot sequence staged over ~10 seconds. The steps are indexed by
 * eased progress, so they stay in sync with the bar:
 *   phase 1 (0–25%)   logo assembles, title letters land one by one
 *   phase 2 (25–72%)  module-loading steps, denser particles, light band
 *   phase 3 (72–100%) logo locks into its final form with a light sweep,
 *                     then the welcome line closes the sequence
 */
const STEPS = [
  "システムを起動しています…",
  "カーネルを初期化中…",
  "ウィンドウマネージャを読み込み中…",
  "デバイスを初期化中…",
  "ネットワークを準備中…",
  "アプリを読み込み中…",
  "デスクトップを構築中…",
  "最終調整をしています…",
];
const DURATION = 10000;
const TITLE = "Web OS";

interface Particle {
  left: string;
  bottom: string;
  size: number;
  duration: string;
  delay: string;
  opacity: number;
}

/**
 * Boot splash shown on every OS startup (~10 seconds, fixed length).
 *
 * It cannot be skipped: no tap / click / key fast-forward, no skip
 * button, and there is no settings toggle anymore — the sequence always
 * plays in full. (The shell still keeps an internal failsafe timer that
 * forces the handoff if this component's animation loop ever stalls;
 * that is a safety net against a stuck boot, not a user skip.)
 *
 * Handoff contract: when the progress completes the splash calls
 * onDone() exactly once. The shell then mounts the desktop / lock
 * screen underneath and sets `leaving`, which fades this splash out
 * (opacity only) before unmounting it — so the visuals here never gate
 * the desktop itself.
 */
export default function BootSplash({
  onDone,
  leaving = false,
}: {
  onDone: () => void;
  leaving?: boolean;
}) {
  const [progress, setProgress] = useState(0);
  const doneRef = useRef(false);

  const particles = useMemo<Particle[]>(
    () =>
      Array.from({ length: 30 }, (_, i) => ({
        left: `${(i * 37 + 7) % 100}%`,
        bottom: `${(i * 23) % 45}%`,
        size: 2 + ((i * 7) % 3),
        duration: `${6 + ((i * 13) % 7)}s`,
        delay: `${-((i * 17) % 9)}s`,
        opacity: 0.25 + ((i * 11) % 10) / 18,
      })),
    [],
  );

  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    const finish = () => {
      if (!doneRef.current) {
        doneRef.current = true;
        onDone();
      }
    };
    const tick = () => {
      const t = Math.min(1, (performance.now() - start) / DURATION);
      // Near-linear with a gentle settle at the end, so the staged
      // steps spread evenly across the full 10 seconds.
      setProgress(Math.pow(t, 0.92));
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        finish();
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [onDone]);

  const phase = progress < 0.25 ? 1 : progress < 0.72 ? 2 : 3;
  const stepIndex = Math.min(STEPS.length - 1, Math.floor(progress * STEPS.length));
  const pct = Math.round(progress * 100);
  const showWelcome = progress >= 0.85;

  const panes = [
    { cls: "bg-gradient-to-br from-sky-300 to-sky-500", dx: "-26px", dy: "-22px", rot: "-24deg", delay: "0ms" },
    { cls: "bg-gradient-to-br from-cyan-300 to-cyan-500", dx: "26px", dy: "-22px", rot: "24deg", delay: "90ms" },
    { cls: "bg-gradient-to-br from-indigo-400 to-indigo-600", dx: "-26px", dy: "22px", rot: "24deg", delay: "180ms" },
    { cls: "bg-gradient-to-br from-violet-400 to-fuchsia-600", dx: "26px", dy: "22px", rot: "-24deg", delay: "270ms" },
  ];

  return (
    <div
      className={`fixed inset-0 z-[20000] flex flex-col items-center justify-center overflow-hidden bg-slate-950 text-slate-100 transition-opacity duration-500 select-none ${
        leaving ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      {/* aurora background: two large blurred blobs drifting slowly */}
      <div aria-hidden className="boot-drift-a pointer-events-none absolute -left-40 -top-40 h-[34rem] w-[34rem] rounded-full bg-sky-600/25 blur-3xl" />
      <div aria-hidden className="boot-drift-b pointer-events-none absolute -bottom-48 -right-32 h-[36rem] w-[36rem] rounded-full bg-fuchsia-600/20 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-b from-indigo-950/60 via-transparent to-slate-950/80" />

      {/* light band sweeping across the whole screen (from phase 2 on) */}
      {phase >= 2 && (
        <div
          aria-hidden
          className="boot-band pointer-events-none absolute inset-y-0 left-0 w-[35vw] bg-gradient-to-r from-transparent via-sky-200/10 to-transparent"
        />
      )}

      {/* rising particles */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {particles.map((p, i) => (
          <span
            key={i}
            className="boot-particle absolute rounded-full bg-sky-200"
            style={
              {
                left: p.left,
                bottom: p.bottom,
                width: p.size,
                height: p.size,
                "--po": p.opacity,
                animationDuration: p.duration,
                animationDelay: p.delay,
              } as CSSProperties
            }
          />
        ))}
      </div>

      {/* logo: four panes assemble into a window, glow breathes, rings
          expand outward; in the final phase it locks into place with a
          light sweep across the panes */}
      <div className="relative mb-6" aria-hidden>
        <span className="boot-ring pointer-events-none absolute left-1/2 top-1/2 h-24 w-24 rounded-full border border-sky-300/40" />
        <span
          className="boot-ring pointer-events-none absolute left-1/2 top-1/2 h-24 w-24 rounded-full border border-fuchsia-300/30"
          style={{ animationDelay: "1.4s" }}
        />
        <div className={`relative ${phase === 3 ? "boot-logo-final" : ""}`}>
          <div className="boot-glow absolute inset-0 -z-10 scale-150 rounded-full bg-sky-500/40 blur-2xl" />
          <div className="relative grid grid-cols-2 gap-2 overflow-hidden rounded-lg">
            {panes.map((p, i) => (
              <div
                key={i}
                className={`boot-pane h-11 w-11 rounded-lg shadow-lg ${p.cls}`}
                style={{ "--dx": p.dx, "--dy": p.dy, "--rot": p.rot, animationDelay: p.delay } as CSSProperties}
              />
            ))}
            {phase === 3 && (
              <span className="boot-logo-sweep pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/70 to-transparent" />
            )}
          </div>
        </div>
      </div>

      {/* title: letters land one by one over the assembled logo */}
      <h1 className="text-4xl font-bold">
        {TITLE.split("").map((ch, i) =>
          ch === " " ? (
            <span key={i} className="inline-block w-[0.35em]" />
          ) : (
            <span
              key={i}
              className="boot-letter inline-block bg-gradient-to-r from-sky-200 via-white to-fuchsia-200 bg-clip-text text-transparent"
              style={{ animationDelay: `${550 + i * 110}ms` }}
            >
              {ch}
            </span>
          ),
        )}
      </h1>
      <p className="boot-fade-in mt-2 text-xs tracking-widest text-slate-400" style={{ animationDelay: "1500ms" }}>
        ブラウザで動く OS
      </p>

      <div className="mt-12 w-72 max-w-[74vw]">
        <div className="relative h-2 overflow-hidden rounded-full bg-white/10 ring-1 ring-white/10">
          <div
            className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-fuchsia-400 shadow-[0_0_16px_rgba(56,189,248,0.65)] transition-[width] duration-100"
            style={{ width: `${pct}%` }}
          >
            <span aria-hidden className="boot-shimmer absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/60 to-transparent" />
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
          <span key={stepIndex} className="boot-step-in inline-block">
            {STEPS[stepIndex]}
          </span>
          <span className="font-mono tabular-nums">{pct}%</span>
        </div>
        {/* closing line for the final phase */}
        <div className="mt-6 flex h-6 items-start justify-center">
          {showWelcome && (
            <p className="boot-welcome bg-gradient-to-r from-sky-200 via-white to-fuchsia-200 bg-clip-text text-base font-semibold text-transparent">
              ようこそ Web OS へ
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
