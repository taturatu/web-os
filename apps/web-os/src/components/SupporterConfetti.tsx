import { useEffect, useMemo, useState } from "react";
import type { RewardRarity } from "../lib/supporterRewards";
import { LucideGlyph } from "./AppIcon";

/**
 * Full-screen supporter confetti (2026-12-14, owner instruction
 * 「紙吹雪の演出は全画面にして」).
 *
 * A fixed, pointer-events-none overlay covering the whole
 * viewport: pieces rain from above the top edge to below the
 * bottom edge (the supporter-confetti-fall-full keyframes in
 * index.css), with sparkles scattered across the screen. The
 * scale — piece count, size, fall time — grows with the
 * reward's rarity, up to a gold storm for a legendary draw. It
 * lives for a few seconds and then unmounts itself; it never
 * blocks input. z-16000 sits above windows and the popup stack
 * but below the lock screen / setup wizard (z-19000+).
 *
 * Used by the shell's ad-gate thank-you burst
 * (ShellOverlays' AdThanksConfetti) and by the supporter room's
 * おみくじ result. `burstKey` re-keys the burst: a new key with
 * the component mounted replays it.
 */

const FX_BY_RARITY: Record<
  RewardRarity,
  { pieces: number; sparkles: number; palette: string[] }
> = {
  common: {
    pieces: 90,
    sparkles: 10,
    palette: ["#38bdf8", "#a5b4fc", "#f9a8d4", "#fde68a"],
  },
  rare: {
    pieces: 140,
    sparkles: 16,
    palette: ["#38bdf8", "#34d399", "#f9a8d4", "#fde68a", "#a5b4fc"],
  },
  epic: {
    pieces: 210,
    sparkles: 26,
    palette: ["#c084fc", "#38bdf8", "#f472b6", "#facc15", "#34d399"],
  },
  legendary: {
    pieces: 320,
    sparkles: 40,
    palette: ["#f59e0b", "#facc15", "#fde68a", "#f97316", "#fff7cc"],
  },
};

/** Longest piece lifetime (delay + duration) plus a margin. */
const BURST_MS = 6200;

export default function SupporterConfetti({
  rarity,
  burstKey,
}: {
  rarity: RewardRarity;
  burstKey: string | number;
}) {
  const [gone, setGone] = useState(false);

  useEffect(() => {
    setGone(false);
    const id = window.setTimeout(() => setGone(true), BURST_MS);
    return () => window.clearTimeout(id);
  }, [burstKey]);

  const fx = FX_BY_RARITY[rarity];
  const pieces = useMemo(() => {
    // Seeded by the burst key so a re-render never reshuffles.
    const seedText = `${burstKey}:${rarity}`;
    let seed = 2166136261;
    for (let i = 0; i < seedText.length; i++) {
      seed = (seed ^ seedText.charCodeAt(i)) * 16777619;
    }
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    return Array.from({ length: fx.pieces }, (_, i) => ({
      key: i,
      left: rnd() * 100,
      size: 6 + rnd() * 7,
      color: fx.palette[i % fx.palette.length],
      round: rnd() > 0.6,
      drift: Math.round((rnd() - 0.5) * 220),
      spin: Math.round(360 + rnd() * 900),
      dur: Math.round(2600 + rnd() * 2200),
      delay: Math.round(rnd() * 1100),
    }));
  }, [fx, rarity, burstKey]);

  if (gone) return null;
  return (
    <div
      className="pointer-events-none fixed inset-0 z-[16000] overflow-hidden"
      aria-hidden
    >
      {pieces.map((p) => (
        <span
          key={p.key}
          className="supporter-confetti-piece-full absolute top-0 block"
          style={
            {
              left: `${p.left}%`,
              width: p.size,
              height: p.size * (p.round ? 1 : 0.55),
              background: p.color,
              borderRadius: p.round ? "50%" : "1px",
              animationDelay: `${p.delay}ms`,
              "--drift": `${p.drift}px`,
              "--spin": `${p.spin}deg`,
              "--dur": `${p.dur}ms`,
            } as React.CSSProperties
          }
        />
      ))}
      {Array.from({ length: fx.sparkles }, (_, i) => (
        <span
          key={`s${i}`}
          className="supporter-sparkle-full absolute text-amber-300"
          style={{
            left: `${(i * 37 + 11) % 96}%`,
            top: `${(i * 29 + 7) % 88}%`,
            animationDelay: `${(i % 6) * 240}ms`,
          }}
        >
          <LucideGlyph name="sparkles" size={13 + (i % 4) * 5} />
        </span>
      ))}
    </div>
  );
}
