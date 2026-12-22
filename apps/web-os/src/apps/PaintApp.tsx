import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { usePhoneLayout } from "../lib/phoneLayout";
import { useVfsDrop } from "../lib/vfsDrop";
import { vfsFileBlob } from "../lib/vfs";

import { t } from "../lib/i18n";
import "./i18n/PaintApp";
import "../lib/i18n/wave6";
import { I18nText } from "../components/I18nText";
/**
 * Paint (1.3, B06 renovation): besides the freehand pen it now has
 * line / rectangle / ellipse shape tools with live preview, flood
 * fill, an eyedropper, marker & spray brushes, redo, a custom color
 * picker with recent colors, a changeable canvas background, image
 * file import, flip/rotate, a grid overlay, PNG/JPEG export choice
 * and a small works gallery persisted in localStorage.
 * Existing keys webos.paint.color / webos.paint.size are unchanged.
 * Cycle 3 additions: a text tool (click to stamp the typed text,
 * font size = width slider × 4), a filled-shape mode for rect /
 * ellipse, and per-layer duplication in the layer panel.
 */
const COLORS = ["#ffffff", "#facc15", "#f97316", "#ef4444", "#ec4899", "#a855f7", "#3b82f6", "#22c55e", "#000000"];
const GALLERY_KEY = "webos.paint.gallery.v1";
const RECENT_KEY = "webos.paint.recent-colors.v1";
const BG_KEY = "webos.paint.bg.v1";

type Tool = "pen" | "marker" | "spray" | "eraser" | "line" | "rect" | "ellipse" | "fill" | "picker" | "text";

/** Wave 6 layers: each layer is a transparent offscreen canvas;
 *  the visible canvas is the composite (bg + visible layers,
 *  bottom first). Undo snapshots are per-layer (tagged by id);
 *  structural layer ops clear the undo stacks. */
interface LayerMeta {
  id: number;
  name: string;
  visible: boolean;
}
interface LayerSnap {
  layerId: number;
  data: ImageData;
}
const MAX_LAYERS = 6;
const CANVAS_W = 960;
const CANVAS_H = 600;
function makeLayerCanvas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = CANVAS_W;
  c.height = CANVAS_H;
  return c;
}

interface GalleryItem {
  id: string;
  name: string;
  data: string;
  ts: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export default function PaintApp() {
  const phone = usePhoneLayout();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const shapeStart = useRef<{ x: number; y: number; snap: ImageData } | null>(null);
  const undoStack = useRef<LayerSnap[]>([]);
  const redoStack = useRef<LayerSnap[]>([]);
  const layerCanvases = useRef<HTMLCanvasElement[] | null>(null);
  if (layerCanvases.current === null) layerCanvases.current = [makeLayerCanvas()];
  const layerIdSeq = useRef(1);
  const [layerMeta, setLayerMeta] = useState<LayerMeta[]>([{ id: 1, name: "1", visible: true }]);
  const [activeLayer, setActiveLayer] = useState(0);
  const [showLayers, setShowLayers] = useState(false);
  const layerMetaRef = useRef(layerMeta);
  layerMetaRef.current = layerMeta;
  const activeLayerRef = useRef(activeLayer);
  activeLayerRef.current = activeLayer;
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [color, setColor] = useState(() => {
    try { return localStorage.getItem("webos.paint.color") ?? "#3b82f6"; } catch { return "#3b82f6"; }
  });
  const [size, setSize] = useState(() => {
    try { return Number(localStorage.getItem("webos.paint.size") ?? 4) || 4; } catch { return 4; }
  });
  const [tool, setTool] = useState<Tool>("pen");
  const [bg, setBg] = useState(() => {
    try { return localStorage.getItem(BG_KEY) ?? "#ffffff"; } catch { return "#ffffff"; }
  });
  const [recent, setRecent] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]") as string[]; } catch { return []; }
  });
  const [format, setFormat] = useState<"png" | "jpeg">("png");
  const [grid, setGrid] = useState(false);
  // Cycle 3: text tool input and filled-shape mode.
  const [textInput, setTextInput] = useState("");
  const [shapeFill, setShapeFill] = useState(false);
  const [gallery, setGallery] = useState<GalleryItem[]>(() => {
    try { return JSON.parse(localStorage.getItem(GALLERY_KEY) || "[]") as GalleryItem[]; } catch { return []; }
  });
  const [showGallery, setShowGallery] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem("webos.paint.color", color);
      localStorage.setItem("webos.paint.size", String(size));
    } catch { /* ignore */ }
  }, [color, size]);

  const rememberColor = (c: string) => {
    setRecent((prev) => {
      const next = [c, ...prev.filter((x) => x !== c)].slice(0, 8);
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };
  const pickColor = (c: string) => {
    setColor(c);
    rememberColor(c);
    if (tool === "eraser" || tool === "picker") setTool("pen");
  };

  /** Composite all visible layers over the background colour
   *  onto the visible canvas. */
  const composite = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const layers = layerCanvases.current ?? [];
    const meta = layerMetaRef.current;
    layers.forEach((lc, i) => {
      if (meta[i]?.visible) ctx.drawImage(lc, 0, 0);
    });
  };
  const compositeRef = useRef(composite);
  compositeRef.current = composite;
  // Re-composite when the background or layer visibility changes.
  useEffect(() => {
    compositeRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bg, layerMeta]);

  const activeLayerCanvas = (): HTMLCanvasElement | null =>
    (layerCanvases.current ?? [])[activeLayerRef.current] ?? null;
  const activeCtx = (): CanvasRenderingContext2D | null =>
    activeLayerCanvas()?.getContext("2d") ?? null;

  const layerSnapshot = (index: number): LayerSnap | null => {
    const lc = (layerCanvases.current ?? [])[index];
    const ctx = lc?.getContext("2d");
    if (!lc || !ctx) return null;
    try {
      return { layerId: layerMetaRef.current[index]?.id ?? -1, data: ctx.getImageData(0, 0, lc.width, lc.height) };
    } catch { return null; }
  };
  const snapshot = (): ImageData | null => layerSnapshot(activeLayerRef.current)?.data ?? null;
  const pushUndo = () => {
    const snap = layerSnapshot(activeLayerRef.current);
    if (!snap) return;
    undoStack.current.push(snap);
    if (undoStack.current.length > 20) undoStack.current.shift();
    redoStack.current = [];
    setCanUndo(true);
    setCanRedo(false);
  };
  const restoreSnap = (snap: LayerSnap): boolean => {
    const idx = layerMetaRef.current.findIndex((m) => m.id === snap.layerId);
    if (idx < 0) return false;
    const ctx = (layerCanvases.current ?? [])[idx]?.getContext("2d");
    if (!ctx) return false;
    ctx.putImageData(snap.data, 0, 0);
    compositeRef.current();
    return true;
  };
  const undo = () => {
    const prev = undoStack.current.pop();
    if (!prev) return;
    const cur = (() => {
      const idx = layerMetaRef.current.findIndex((m) => m.id === prev.layerId);
      return idx >= 0 ? layerSnapshot(idx) : null;
    })();
    if (!restoreSnap(prev)) { setCanUndo(undoStack.current.length > 0); return; }
    if (cur) redoStack.current.push(cur);
    setCanUndo(undoStack.current.length > 0);
    setCanRedo(redoStack.current.length > 0);
  };
  const redo = () => {
    const next = redoStack.current.pop();
    if (!next) return;
    const idx = layerMetaRef.current.findIndex((m) => m.id === next.layerId);
    const cur = idx >= 0 ? layerSnapshot(idx) : null;
    if (!restoreSnap(next)) { setCanRedo(redoStack.current.length > 0); return; }
    if (cur) undoStack.current.push(cur);
    setCanUndo(undoStack.current.length > 0);
    setCanRedo(redoStack.current.length > 0);
  };
  const clearUndo = () => {
    undoStack.current = [];
    redoStack.current = [];
    setCanUndo(false);
    setCanRedo(false);
  };

  // First paint: composite (background + the empty first layer).
  const bgInit = useRef(false);
  useEffect(() => {
    if (bgInit.current) return;
    bgInit.current = true;
    compositeRef.current();
  }, []);

  const applyBg = (c: string) => {
    setBg(c);
    try { localStorage.setItem(BG_KEY, c); } catch { /* ignore */ }
    // The bg lives under all layers; the [bg] effect re-composites.
  };

  const pos = (e: React.PointerEvent): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    const canvas = canvasRef.current!;
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const floodFill = (sx: number, sy: number, fillHex: string) => {
    const canvas = activeLayerCanvas();
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = img.data;
    const w = canvas.width;
    const h = canvas.height;
    const x0 = Math.floor(sx);
    const y0 = Math.floor(sy);
    if (x0 < 0 || y0 < 0 || x0 >= w || y0 >= h) return;
    const si = (y0 * w + x0) * 4;
    const [tr, tg, tb, ta] = [d[si], d[si + 1], d[si + 2], d[si + 3]];
    const [fr, fg, fb] = hexToRgb(fillHex);
    if (tr === fr && tg === fg && tb === fb && ta === 255) return;
    const tol = 32;
    const match = (i: number) =>
      Math.abs(d[i] - tr) <= tol && Math.abs(d[i + 1] - tg) <= tol && Math.abs(d[i + 2] - tb) <= tol && Math.abs(d[i + 3] - ta) <= tol;
    const stack: Array<[number, number]> = [[x0, y0]];
    const seen = new Uint8Array(w * h);
    while (stack.length) {
      const [x, y] = stack.pop()!;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const p = y * w + x;
      if (seen[p]) continue;
      seen[p] = 1;
      const i = p * 4;
      if (!match(i)) continue;
      d[i] = fr; d[i + 1] = fg; d[i + 2] = fb; d[i + 3] = 255;
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    ctx.putImageData(img, 0, 0);
    compositeRef.current();
  };

  const pickAt = (p: { x: number; y: number }) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    try {
      const d = ctx.getImageData(Math.floor(p.x), Math.floor(p.y), 1, 1).data;
      pickColor(rgbToHex(d[0], d[1], d[2]));
      setNotice(t("スポイトで色を取りました"));
    } catch { /* ignore */ }
  };

  const drawShape = (ctx: CanvasRenderingContext2D, from: { x: number; y: number }, to: { x: number; y: number }) => {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    if (tool === "line") {
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
    } else if (tool === "rect") {
      ctx.rect(from.x, from.y, to.x - from.x, to.y - from.y);
    } else {
      ctx.ellipse(
        (from.x + to.x) / 2, (from.y + to.y) / 2,
        Math.abs(to.x - from.x) / 2, Math.abs(to.y - from.y) / 2,
        0, 0, Math.PI * 2,
      );
    }
    // Filled-shape mode fills rect / ellipse; a line has no area
    // to fill, so it always strokes.
    if (shapeFill && tool !== "line") ctx.fill();
    else ctx.stroke();
  };

  /** Text tool: stamp the current text input onto the active
   *  layer at the clicked point. Font size follows the width
   *  slider (size × 4, minimum 12px). */
  const stampText = (p: { x: number; y: number }) => {
    const text = textInput.trim();
    if (!text) {
      setNotice(t("テキストを入力してください"));
      return;
    }
    const ctx = activeCtx();
    if (!ctx) return;
    pushUndo();
    const fontSize = Math.max(12, size * 4);
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.font = `bold ${fontSize}px sans-serif`;
    ctx.fillStyle = color;
    ctx.textBaseline = "top";
    ctx.fillText(text, p.x, p.y);
    ctx.restore();
    rememberColor(color);
    compositeRef.current();
  };

  const stroke = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    const canvas = activeLayerCanvas();
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const p = pos(e);
    if (tool === "line" || tool === "rect" || tool === "ellipse") {
      const st = shapeStart.current;
      if (!st) return;
      ctx.putImageData(st.snap, 0, 0);
      drawShape(ctx, { x: st.x, y: st.y }, p);
      compositeRef.current();
      return;
    }
    if (tool === "spray") {
      ctx.fillStyle = color;
      const r = size * 3;
      for (let i = 0; i < 24; i++) {
        const a = Math.random() * Math.PI * 2;
        const rr = Math.random() * r;
        ctx.fillRect(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr, 1.6, 1.6);
      }
      last.current = p;
      compositeRef.current();
      return;
    }
    ctx.globalAlpha = tool === "marker" ? 0.35 : 1;
    // The eraser now truly erases the active layer (destination-out),
    // revealing the layers / background below instead of painting bg.
    ctx.globalCompositeOperation = tool === "eraser" ? "destination-out" : "source-over";
    ctx.strokeStyle = tool === "eraser" ? "rgba(0,0,0,1)" : color;
    ctx.lineWidth = tool === "eraser" ? size * 3 : size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(last.current?.x ?? p.x, last.current?.y ?? p.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    last.current = p;
    compositeRef.current();
  };

  const clear = () => {
    pushUndo();
    const canvas = activeLayerCanvas();
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    compositeRef.current();
  };

  const transform = (mode: "flip" | "rotate") => {
    const canvas = activeLayerCanvas();
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    pushUndo();
    const tmp = document.createElement("canvas");
    tmp.width = canvas.width;
    tmp.height = canvas.height;
    tmp.getContext("2d")?.drawImage(canvas, 0, 0);
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (mode === "flip") {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(tmp, 0, 0);
    } else {
      // Rotate 90° clockwise, fitting the landscape canvas by scaling.
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(Math.PI / 2);
      ctx.scale(canvas.height / canvas.width, canvas.width / canvas.height);
      ctx.drawImage(tmp, -canvas.width / 2, -canvas.height / 2);
    }
    ctx.restore();
    compositeRef.current();
  };

  const download = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL(format === "png" ? "image/png" : "image/jpeg", 0.9);
    a.download = `webos-paint.${format === "png" ? "png" : "jpg"}`;
    a.click();
  };

  const saveToGallery = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const item: GalleryItem = {
      id: `${Date.now()}`,
      name: t("作品 {num}", { "num": gallery.length + 1 }),
      data: canvas.toDataURL("image/jpeg", 0.82),
      ts: Date.now(),
    };
    const next = [item, ...gallery].slice(0, 12);
    setGallery(next);
    try {
      localStorage.setItem(GALLERY_KEY, JSON.stringify(next));
      setNotice(t("ギャラリーに保存しました"));
    } catch {
      setNotice(t("保存容量がいっぱいで保存できませんでした"));
    }
  };

  const loadFromGallery = (item: GalleryItem) => {
    const canvas = activeLayerCanvas();
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    pushUndo();
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      compositeRef.current();
    };
    img.src = item.data;
    setShowGallery(false);
  };

  const deleteFromGallery = (id: string) => {
    const next = gallery.filter((g) => g.id !== id);
    setGallery(next);
    try { localStorage.setItem(GALLERY_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };

  const loadImageUrl = (url: string) => {
    const canvas = activeLayerCanvas();
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const img = new Image();
    img.onload = () => {
      pushUndo();
      const scale = Math.min(canvas.width / img.width, canvas.height / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
      compositeRef.current();
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  /* ---------------- Wave 6: layer operations ---------------- */
  const addLayer = () => {
    const layers = layerCanvases.current ?? [];
    if (layers.length >= MAX_LAYERS) return;
    const id = ++layerIdSeq.current;
    const at = activeLayerRef.current + 1;
    layers.splice(at, 0, makeLayerCanvas());
    setLayerMeta((prev) => {
      const next = [...prev];
      next.splice(at, 0, { id, name: String(id), visible: true });
      return next;
    });
    setActiveLayer(at);
    clearUndo();
  };
  const duplicateLayer = (index: number) => {
    const layers = layerCanvases.current ?? [];
    if (layers.length >= MAX_LAYERS || !layers[index]) return;
    const copy = makeLayerCanvas();
    copy.getContext("2d")?.drawImage(layers[index], 0, 0);
    const id = ++layerIdSeq.current;
    const at = index + 1;
    layers.splice(at, 0, copy);
    setLayerMeta((prev) => {
      const next = [...prev];
      next.splice(at, 0, { id, name: String(id), visible: true });
      return next;
    });
    setActiveLayer(at);
    clearUndo();
    compositeRef.current();
  };
  const deleteLayer = (index: number) => {
    const layers = layerCanvases.current ?? [];
    if (layers.length <= 1) {
      // The last layer is cleared instead of removed.
      const ctx = layers[0]?.getContext("2d");
      ctx?.clearRect(0, 0, CANVAS_W, CANVAS_H);
      compositeRef.current();
      return;
    }
    layers.splice(index, 1);
    setLayerMeta((prev) => prev.filter((_, i) => i !== index));
    setActiveLayer((a) => Math.max(0, Math.min(a, layers.length - 1)));
    clearUndo();
  };
  const moveLayer = (index: number, dir: 1 | -1) => {
    const layers = layerCanvases.current ?? [];
    const to = index + dir;
    if (to < 0 || to >= layers.length) return;
    [layers[index], layers[to]] = [layers[to], layers[index]];
    setLayerMeta((prev) => {
      const next = [...prev];
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });
    if (activeLayerRef.current === index) setActiveLayer(to);
    else if (activeLayerRef.current === to) setActiveLayer(index);
    compositeRef.current();
  };
  const toggleLayerVisible = (index: number) => {
    setLayerMeta((prev) => prev.map((m, i) => (i === index ? { ...m, visible: !m.visible } : m)));
  };
  const mergeDown = () => {
    const layers = layerCanvases.current ?? [];
    const from = activeLayerRef.current;
    if (from <= 0 || layers.length < 2) return;
    const belowCtx = layers[from - 1]?.getContext("2d");
    if (!belowCtx) return;
    belowCtx.drawImage(layers[from], 0, 0);
    layers.splice(from, 1);
    setLayerMeta((prev) => prev.filter((_, i) => i !== from));
    setActiveLayer(from - 1);
    clearUndo();
    compositeRef.current();
  };

  const openImageFile = (f: File) => {
    loadImageUrl(URL.createObjectURL(f));
  };

  // VFS drag & drop (Wave 5): an image file dragged from the
  // 仮想ファイル app onto this window is drawn onto the canvas,
  // exactly like the image import above.
  const vfsDrop = useVfsDrop(["image"], (file) => {
    loadImageUrl(URL.createObjectURL(vfsFileBlob(file)));
  });

  const toolBtn = (id: Tool, label: string) => (
    <button
      key={id}
      className={`rounded-full px-3 py-1.5 text-xs ${tool === id ? "bg-sky-600 font-semibold" : "bg-white/10 hover:bg-white/20"}`}
      onClick={() => setTool(id)}
    >
      {label}</button>
  );

  return (
    <div
      {...vfsDrop.handlers}
      className={`flex h-full flex-col bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100${vfsDrop.dragOver ? " ring-2 ring-inset ring-sky-400" : ""}`}
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 p-2">
        <div className={`flex gap-1 ${phone ? "flex-wrap" : ""}`}>
          {COLORS.map((c) => (
            <button
              key={c}
              className={`${phone ? "h-10 w-10" : "h-7 w-7"} rounded-full ring-2 ${tool !== "eraser" && color === c ? "ring-white" : "ring-white/20"}`}
              style={{ backgroundColor: c }}
              onClick={() => pickColor(c)}
              aria-label={c}
            />
          ))}
          <label className="relative h-7 w-7 cursor-pointer overflow-hidden rounded-full ring-2 ring-dashed ring-white/40" title={t("カスタムカラー")}>
            <input
              type="color"
              value={color}
              onChange={(e) => pickColor(e.target.value)}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
            <span className="flex h-full w-full items-center justify-center text-[10px]"><LucideGlyph name="palette" size={10} /></span>
          </label>
        </div>
        {recent.length > 0 && (
          <div className="flex items-center gap-1">
            <span className="text-[10px] text-slate-500">{t("最近の色")}</span>
            {recent.map((c) => (
              <button key={c} className="h-4 w-4 rounded-full ring-1 ring-white/30" style={{ backgroundColor: c }} onClick={() => pickColor(c)} aria-label={c} />
            ))}
          </div>
        )}
        <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          {t("太さ")}<input type="range" min={1} max={24} value={size} onChange={(e) => setSize(Number(e.target.value))} />
          <span className="w-6 font-mono">{size}</span>
        </label>
        <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          {t("背景")}
          <input type="color" value={bg} onChange={(e) => applyBg(e.target.value)} className="h-7 w-9 cursor-pointer rounded bg-transparent" />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/10 px-2 py-1.5">
        {toolBtn("pen", t("ペン"))}
        {toolBtn("marker", t("マーカー"))}
        {toolBtn("spray", t("スプレー"))}
        {toolBtn("eraser", t("消しゴム"))}
        {toolBtn("line", t("／ 直線"))}
        {toolBtn("rect", t("▭ 四角形"))}
        {toolBtn("ellipse", t("◯ 円"))}
        {toolBtn("fill", t("塗りつぶし"))}
        {toolBtn("picker", t("スポイト"))}
        {toolBtn("text", t("A テキスト"))}
        {(tool === "rect" || tool === "ellipse" || tool === "line") && (
          <button className={`rounded-full px-3 py-1.5 text-xs ${shapeFill ? "bg-sky-600 font-semibold" : "bg-white/10 hover:bg-white/20"}`} onClick={() => setShapeFill((v) => !v)}>
            {t("図形を塗りつぶす")}</button>
        )}
        {tool === "text" && (
          <input
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder={t("テキストを入力")}
            className="w-44 rounded-lg bg-slate-100 px-2 py-1.5 text-xs text-slate-800 outline-none dark:bg-slate-800 dark:text-slate-100"
          />
        )}
        <span className="mx-1 h-5 w-px bg-white/15" />
        <button className="rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20 disabled:opacity-40" onClick={undo} disabled={!canUndo}>
          {<I18nText jp={"元に戻す"} />}</button>
        <button className="rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20 disabled:opacity-40" onClick={redo} disabled={!canRedo}>
          {<I18nText jp={"やり直す"} />}</button>
        <button className="rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20" onClick={() => transform("flip")}>
          {t("⇋ 左右反転")}</button>
        <button className="rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20" onClick={() => transform("rotate")}>
          {t("↻ 90°回転")}</button>
        <button className={`rounded-full px-3 py-1.5 text-xs ${grid ? "bg-sky-600 font-semibold" : "bg-white/10 hover:bg-white/20"}`} onClick={() => setGrid((v) => !v)}>
          {t("▦ グリッド")}</button>
        <button className={`rounded-full px-3 py-1.5 text-xs ${showLayers ? "bg-sky-600 font-semibold" : "bg-white/10 hover:bg-white/20"}`} onClick={() => setShowLayers((v) => !v)}>
          {t("レイヤー")}（{layerMeta.length}）</button>
        <button className="rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20" onClick={clear}>
          {t("クリア")}</button>
        <span className="mx-1 h-5 w-px bg-white/15" />
        <button className="rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20" onClick={() => fileRef.current?.click()}>
          {<I18nText jp={"画像を開く"} />}</button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) openImageFile(f); e.target.value = ""; }} />
        <button className="rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20" onClick={saveToGallery}>
          {<I18nText jp={"ギャラリーに保存"} />}</button>
        <button className={`rounded-full px-3 py-1.5 text-xs ${showGallery ? "bg-sky-600 font-semibold" : "bg-white/10 hover:bg-white/20"}`} onClick={() => setShowGallery((v) => !v)}>
          {t("作品一覧")}</button>
        <span className="ml-auto flex items-center gap-1.5">
          <select value={format} onChange={(e) => setFormat(e.target.value as "png" | "jpeg")} className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-xs outline-none">
            <option value="png">PNG</option>
            <option value="jpeg">JPEG</option>
          </select>
          <button className="rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-medium hover:bg-emerald-500" onClick={download}>
            {t("保存する")}</button>
        </span>
      </div>
      {notice && <p className="border-b border-white/10 px-3 py-1 text-[11px] text-emerald-300">{notice}</p>}
      {showLayers && (
        <div className="border-b border-white/10 px-2 py-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{t("レイヤー")}</span>
            <button className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] hover:bg-white/20 disabled:opacity-40" onClick={addLayer} disabled={layerMeta.length >= MAX_LAYERS}>
              {t("レイヤーを追加")}</button>
            <button className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] hover:bg-white/20 disabled:opacity-40" onClick={mergeDown} disabled={activeLayer <= 0}>
              {t("上のレイヤーと統合")}</button>
          </div>
          <div className="mt-1.5 flex flex-col gap-1">
            {[...layerMeta].map((m, i) => ({ m, i })).reverse().map(({ m, i }) => (
              <div
                key={m.id}
                className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs ${i === activeLayer ? "bg-sky-600/25 ring-1 ring-sky-400/50" : "bg-white/5"}`}
              >
                <button
                  className="rounded px-1 hover:bg-white/15"
                  onClick={() => toggleLayerVisible(i)}
                  title={m.visible ? t("レイヤーを隠す") : t("レイヤーを表示")}
                  aria-label={m.visible ? t("レイヤーを隠す") : t("レイヤーを表示")}
                >
                  {m.visible ? "👁" : "🚫"}
                </button>
                <button className="min-w-0 flex-1 text-left" onClick={() => setActiveLayer(i)}>
                  {t("レイヤー{name}", { name: m.name })}
                  {i === activeLayer ? <span className="ml-1 text-[10px] text-sky-300">●</span> : null}
                </button>
                <button className="rounded px-1 hover:bg-white/15 disabled:opacity-30" onClick={() => duplicateLayer(i)} disabled={layerMeta.length >= MAX_LAYERS} title={t("レイヤーを複製")} aria-label={t("レイヤーを複製")}>⧉</button>
                <button className="flex min-h-10 min-w-10 items-center justify-center rounded px-1 hover:bg-white/15 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={() => moveLayer(i, 1)} disabled={i >= layerMeta.length - 1} aria-label={t("レイヤーを上へ移動")}>↑</button>
                <button className="flex min-h-10 min-w-10 items-center justify-center rounded px-1 hover:bg-white/15 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={() => moveLayer(i, -1)} disabled={i <= 0} aria-label={t("レイヤーを下へ移動")}>↓</button>
                <button className="flex min-h-10 min-w-10 items-center justify-center rounded px-1 text-rose-300 hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={() => deleteLayer(i)} aria-label={t("レイヤーを削除")}>✕</button>
              </div>
            ))}
          </div>
        </div>
      )}
      {showGallery && (
        <div className="flex gap-2 overflow-x-auto border-b border-white/10 p-2">
          {gallery.length === 0 && <p className="px-2 py-3 text-xs text-slate-500">{t("保存した作品はまだありません")}</p>}
          {gallery.map((g) => (
            <div key={g.id} className="flex shrink-0 flex-col items-center gap-1">
              <button onClick={() => loadFromGallery(g)} title={t("クリックで読み込む")}>
                <img src={g.data} alt={g.name} className="h-16 w-24 rounded-lg object-cover ring-1 ring-white/20" />
              </button>
              <span className="max-w-24 truncate text-[10px] text-slate-500 dark:text-slate-400">{g.name}</span>
              <button className="min-h-10 rounded-full bg-red-900/70 px-3 py-2 text-xs hover:bg-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={() => deleteFromGallery(g.id)}>
                {t("削除")}</button>
            </div>
          ))}
        </div>
      )}
      <div className="relative min-h-0 flex-1 p-2">
        <canvas
          ref={canvasRef}
          width={960}
          height={600}
          className="h-full w-full touch-none rounded-xl bg-white"
          onPointerDown={(e) => {
            const p = pos(e);
            if (tool === "picker") { pickAt(p); return; }
            if (tool === "text") { stampText(p); return; }
            if (tool === "fill") { pushUndo(); floodFill(p.x, p.y, color); rememberColor(color); return; }
            pushUndo();
            drawing.current = true;
            last.current = p;
            if (tool === "line" || tool === "rect" || tool === "ellipse") {
              const snap = snapshot();
              if (snap) shapeStart.current = { x: p.x, y: p.y, snap };
            }
            e.currentTarget.setPointerCapture(e.pointerId);
            stroke(e);
          }}
          onPointerMove={stroke}
          onPointerUp={() => {
            drawing.current = false;
            last.current = null;
            shapeStart.current = null;
          }}
        />
        {grid && (
          <div
            className="pointer-events-none absolute inset-2 rounded-xl"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(100,116,139,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(100,116,139,0.35) 1px, transparent 1px)",
              backgroundSize: "48px 48px",
            }}
          />
        )}
      </div>
    </div>
  );
}
