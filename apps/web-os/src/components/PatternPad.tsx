import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Android-style pattern pad (3x3 or 4x4). The user drags across dots;
 * when the pointer is released the dot sequence is reported via
 * onComplete. Jumping over an unvisited intermediate dot inserts it
 * automatically, like the platform pattern locks do. Used both for
 * enrollment (settings) and for unlock (lock screen) — the pad itself
 * knows nothing about storage or verification.
 */
export interface PatternPadProps {
  size: 3 | 4;
  /** Called with the dot indices (row-major) when the gesture ends. */
  onComplete: (dots: number[]) => void;
  /** Increment to clear the current drawing (e.g. after a failed try). */
  resetSignal?: number;
  /** Visual state: error draws the trail in red. */
  state?: "idle" | "error" | "success";
  disabled?: boolean;
}

const VIEW = 300;

export default function PatternPad({
  size,
  onComplete,
  resetSignal = 0,
  state = "idle",
  disabled = false,
}: PatternPadProps) {
  const [selected, setSelected] = useState<number[]>([]);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const drawingRef = useRef(false);
  const selectedRef = useRef<number[]>([]);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const cell = VIEW / size;
  const center = useCallback(
    (idx: number) => {
      const row = Math.floor(idx / size);
      const col = idx % size;
      return { x: (col + 0.5) * cell, y: (row + 0.5) * cell };
    },
    [cell, size],
  );

  const setSel = (next: number[]) => {
    selectedRef.current = next;
    setSelected(next);
  };

  useEffect(() => {
    setSel([]);
    setPointer(null);
    drawingRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetSignal, size]);

  const toViewPoint = (e: React.PointerEvent): { x: number; y: number } => {
    const rect = svgRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * VIEW,
      y: ((e.clientY - rect.top) / rect.height) * VIEW,
    };
  };

  /** Nearest dot within the hit radius, or -1. */
  const hitDot = (p: { x: number; y: number }): number => {
    let best = -1;
    let bestDist = cell * 0.42;
    for (let i = 0; i < size * size; i++) {
      const c = center(i);
      const d = Math.hypot(p.x - c.x, p.y - c.y);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  };

  /** Intermediate dot between a and b on a straight grid line, if any. */
  const intermediate = (a: number, b: number): number => {
    const ar = Math.floor(a / size);
    const ac = a % size;
    const br = Math.floor(b / size);
    const bc = b % size;
    const dr = br - ar;
    const dc = bc - ac;
    if ((dr !== 0 || dc !== 0) && dr % 2 === 0 && dc % 2 === 0) {
      const mr = ar + dr / 2;
      const mc = ac + dc / 2;
      if (mr >= 0 && mr < size && mc >= 0 && mc < size) return mr * size + mc;
    }
    return -1;
  };

  const extendTo = (dot: number) => {
    const cur = selectedRef.current;
    if (dot < 0 || cur.includes(dot)) return;
    if (cur.length > 0) {
      const mid = intermediate(cur[cur.length - 1], dot);
      if (mid >= 0 && !cur.includes(mid)) {
        setSel([...cur, mid, dot]);
        return;
      }
    }
    setSel([...cur, dot]);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (disabled) return;
    e.preventDefault();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const p = toViewPoint(e);
    drawingRef.current = true;
    setSel([]);
    setPointer(p);
    extendTo(hitDot(p));
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drawingRef.current || disabled) return;
    const p = toViewPoint(e);
    setPointer(p);
    extendTo(hitDot(p));
  };
  const finish = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    setPointer(null);
    const dots = selectedRef.current;
    if (dots.length > 0) onComplete(dots);
  };

  const trailColor =
    state === "error" ? "#f87171" : state === "success" ? "#4ade80" : "#38bdf8";
  const points = selected.map((idx) => center(idx));
  const linePoints = [...points];
  if (pointer && points.length > 0 && state === "idle") linePoints.push(pointer);

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      className="aspect-square w-full touch-none select-none"
      role="img"
      aria-label="pattern"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onPointerLeave={() => {
        if (!drawingRef.current) setPointer(null);
      }}
    >
      {linePoints.length > 1 && (
        <polyline
          points={linePoints.map((p) => `${p.x},${p.y}`).join(" ")}
          fill="none"
          stroke={trailColor}
          strokeWidth={6}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.85}
        />
      )}
      {Array.from({ length: size * size }, (_, i) => {
        const c = center(i);
        const active = selected.includes(i);
        return (
          <g key={i}>
            <circle cx={c.x} cy={c.y} r={cell * 0.3} fill="transparent" />
            <circle
              cx={c.x}
              cy={c.y}
              r={active ? 13 : 9}
              fill={active ? trailColor : "rgba(255,255,255,0.12)"}
              stroke={active ? trailColor : "rgba(255,255,255,0.45)"}
              strokeWidth={2}
            />
          </g>
        );
      })}
    </svg>
  );
}
