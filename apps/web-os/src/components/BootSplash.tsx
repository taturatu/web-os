import { useEffect, useMemo, useState, type CSSProperties } from "react";

import { t } from "../lib/i18n";
import { LucideGlyph } from "./AppIcon";
import {
  bootProgress,
  getBootSteps,
  subscribeBoot,
  type BootStepState,
} from "../lib/boot";

/**
 * Boot splash — a REAL boot screen (2026-11-28, user request:
 * 「起動画面は、ガチの起動中にして」).
 *
 * The previous splash played a fixed ~10 s animation with fictional
 * steps. This one is driven by lib/boot: every row is an actual
 * initialization step of the shell (settings / session / apps /
 * storage / service worker / network / gate screen), the bar is the
 * fraction of steps settled, and the shell hands off the moment the
 * real work is done — fast on a warm device, slower on a cold one.
 * A step that times out is marked "deferred" (its work continues in
 * the background) instead of blocking the desktop.
 *
 * Handoff contract: the splash is purely a display. lib/boot's
 * sequence (started by App) decides when the gate screen mounts
 * underneath and when this splash fades out via `leaving`.
 */
const TITLE = "Web OS";

/** Step labels as literal t() calls (evaluated per render, so a
 *  language switch re-labels immediately, and the i18n census sees
 *  every key). lib/boot carries the same Japanese strings as data —
 *  those are the fallback for any step id not listed here. */
function stepLabel(id: string, fallback: string): string {
  switch (id) {
    case "core":
      return t("システムを起動しています…");
    case "settings":
      return t("設定を復元しています…");
    case "session":
      return t("ユーザー情報を確認しています…");
    case "apps":
      return t("アプリを読み込み中…");
    case "storage":
      return t("ストレージを確認しています…");
    case "cache":
      return t("オフラインキャッシュを確認しています…");
    case "network":
      return t("ネットワークを準備中…");
    case "desktop":
      return t("デスクトップを構築中…");
    default:
      return fallback;
  }
}

interface Particle {
  left: string;
  bottom: string;
  size: number;
  duration: string;
  delay: string;
  opacity: number;
}

export default function BootSplash({ leaving = false }: { leaving?: boolean }) {
  const [steps, setSteps] = useState<BootStepState[]>(() => getBootSteps());
  useEffect(() => subscribeBoot(() => setSteps(getBootSteps())), []);

  const particles = useMemo<Particle[]>(
    () =>
      // S3 #21: fewer particles on narrow screens (boot runs while
      // the device is busiest; 30 is the wide-screen count).
      Array.from(
        {
          length:
            typeof window !== "undefined" && window.innerWidth < 640
              ? 12
              : typeof window !== "undefined" && window.innerWidth < 1024
                ? 20
                : 30,
        },
        (_, i) => ({
          left: `${(i * 37 + 7) % 100}%`,
          bottom: `${(i * 23) % 45}%`,
          size: 2 + ((i * 7) % 3),
          duration: `${6 + ((i * 13) % 7)}s`,
          delay: `${-((i * 17) % 9)}s`,
          opacity: 0.25 + ((i * 11) % 10) / 18,
        }),
      ),
    [],
  );

  const progress = bootProgress();
  const phase = progress < 0.25 ? 1 : progress < 0.72 ? 2 : 3;
  const pct = Math.round(progress * 100);
  const showWelcome = progress >= 1;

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
              style={{ animationDelay: `${200 + i * 70}ms` }}
            >
              {ch}
            </span>
          ),
        )}
      </h1>
      <p className="boot-fade-in mt-2 text-xs tracking-widest text-slate-400" style={{ animationDelay: "800ms" }}>
        {t("ブラウザで動く OS")}</p>

      <div className="mt-10 w-80 max-w-[78vw]">
        <div className="relative h-2 overflow-hidden rounded-full bg-white/10 ring-1 ring-white/10">
          <div
            className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-fuchsia-400 shadow-[0_0_16px_rgba(56,189,248,0.65)] transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          >
            <span aria-hidden className="boot-shimmer absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/60 to-transparent" />
          </div>
        </div>
        <div className="mt-2 flex items-center justify-end text-xs text-slate-400">
          <span className="font-mono tabular-nums">{pct}%</span>
        </div>

        {/* the real boot log: one row per actual initialization step */}
        <ul className="mt-3 space-y-1.5" aria-live="polite">
          {steps.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-tight">
              {s.status === "done" && (
                <span aria-hidden className="flex w-4 shrink-0 items-center justify-center font-bold text-sky-300">
                  <LucideGlyph name="check" size={13} />
                </span>
              )}
              {s.status === "active" && (
                <span
                  aria-hidden
                  className="h-3 w-3 shrink-0 animate-spin rounded-full border border-sky-300/30 border-t-sky-200"
                />
              )}
              {s.status === "pending" && (
                <span aria-hidden className="w-4 shrink-0 text-center text-slate-400">
                  ·
                </span>
              )}
              {s.status === "deferred" && (
                <span aria-hidden className="w-4 shrink-0 text-center font-bold text-amber-300/90">
                  →
                </span>
              )}
              <span
                className={`whitespace-nowrap ${
                  s.status === "done"
                    ? "text-slate-300"
                    : s.status === "active"
                      ? "font-medium text-white"
                      : "text-slate-400"
                }`}
              >
                {stepLabel(s.id, s.label)}
              </span>
              {s.status === "deferred" && (
                <span className="basis-full whitespace-nowrap pl-6 text-slate-400">
                  （{t("バックグラウンドで継続します")}）
                </span>
              )}
            </li>
          ))}
        </ul>

        {/* closing line once every real step has settled */}
        <div className="mt-5 flex h-6 items-start justify-center">
          {showWelcome && (
            <p className="boot-welcome bg-gradient-to-r from-sky-200 via-white to-fuchsia-200 bg-clip-text text-base font-semibold text-transparent">
              {t("ようこそ Web OS へ")}</p>
          )}
        </div>
      </div>
    </div>
  );
}
