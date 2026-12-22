import { useEffect, useRef, useState } from "react";
import { usePhoneLayout } from "../lib/phoneLayout";

const COLORS = ["#ffffff", "#facc15", "#f97316", "#ef4444", "#ec4899", "#a855f7", "#3b82f6", "#22c55e", "#000000"];

export default function PaintApp() {
  const phone = usePhoneLayout();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [color, setColor] = useState("#3b82f6");
  const [size, setSize] = useState(4);
  const [eraser, setEraser] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }, []);

  const pos = (e: React.PointerEvent): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    const canvas = canvasRef.current!;
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const stroke = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const p = pos(e);
    ctx.strokeStyle = eraser ? "#ffffff" : color;
    ctx.lineWidth = eraser ? size * 3 : size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(last.current?.x ?? p.x, last.current?.y ?? p.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  };

  const clear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  const download = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "webos-paint.png";
    a.click();
  };

  return (
    <div className="flex h-full flex-col bg-slate-900 text-slate-100">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 p-2">
        <div className={`flex gap-1 ${phone ? "flex-wrap" : ""}`}>
          {COLORS.map((c) => (
            <button
              key={c}
              className={`${phone ? "h-11 w-11" : "h-7 w-7"} rounded-full ring-2 ${!eraser && color === c ? "ring-white" : "ring-white/20"}`}
              style={{ backgroundColor: c }}
              onClick={() => {
                setColor(c);
                setEraser(false);
              }}
              aria-label={c}
            />
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-400">
          太さ
          <input type="range" min={1} max={24} value={size} onChange={(e) => setSize(Number(e.target.value))} />
        </label>
        <button
          className={`rounded-lg px-3 py-1.5 text-sm ${eraser ? "bg-amber-600" : "bg-white/10 hover:bg-white/20"}`}
          onClick={() => setEraser((v) => !v)}
        >
          消しゴム
        </button>
        <button className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20" onClick={clear}>
          クリア
        </button>
        <button className="ml-auto rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium hover:bg-emerald-500" onClick={download}>
          PNGで保存
        </button>
      </div>
      <div className="min-h-0 flex-1 p-2">
        <canvas
          ref={canvasRef}
          width={960}
          height={600}
          className="h-full w-full touch-none rounded-lg bg-white"
          onPointerDown={(e) => {
            drawing.current = true;
            last.current = pos(e);
            e.currentTarget.setPointerCapture(e.pointerId);
            stroke(e);
          }}
          onPointerMove={stroke}
          onPointerUp={() => {
            drawing.current = false;
            last.current = null;
          }}
        />
      </div>
    </div>
  );
}
