import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { LucideGlyph } from "../components/AppIcon";

import { t } from "../lib/i18n";
import "./i18n/WhiteboardApp";
import {
  buildRoomSnapshotUrl,
  buildRoomUrl,
  getRoomCode,
  randomRoomCode,
  setRoomCode,
  takeRoomSnapshotFromHash,
  useRoomChannel,
} from "../lib/roomSync";
import { markShareIssued } from "../lib/shareRewards";

/**
 * Infinite Whiteboard — Wave 4 (2026-12-13).
 *
 * A canvas-based infinite board: pan by dragging with the pan tool (or
 * while holding Space, or with the middle mouse button) and zoom with
 * the wheel (0.1x–4x, zooming toward the pointer). Tools: pen, line,
 * rectangle, ellipse, text and eraser, with color and stroke width.
 * Everything drawn is kept as vector data (strokes / shapes / texts),
 * auto-saved to localStorage (webos.whiteboard.*) and restored on the
 * next visit. Undo/redo stacks, view reset and PNG export (rendered
 * from the vector data at the elements' bounding box) are included.
 */

type Pt = { x: number; y: number };

type WbElement =
  | { id: string; kind: "stroke"; points: Pt[]; color: string; width: number }
  | { id: string; kind: "line" | "rect" | "ellipse" | "arrow"; x1: number; y1: number; x2: number; y2: number; color: string; width: number }
  | { id: string; kind: "text"; x: number; y: number; text: string; color: string; width: number };

type Tool = "pen" | "line" | "rect" | "ellipse" | "arrow" | "text" | "eraser" | "pan";
type View = { scale: number; tx: number; ty: number };
type GridStyle = "dots" | "lines" | "none";

const ELEMENTS_KEY = "webos.whiteboard.elements.v1";
const VIEW_KEY = "webos.whiteboard.view.v1";
const GRID_KEY = "webos.whiteboard.grid.v1";
const COLORS = ["#111827", "#ef4444", "#f97316", "#eab308", "#22c55e", "#3b82f6", "#a855f7", "#ec4899", "#f8fafc"];
const DEFAULT_VIEW: View = { scale: 1, tx: 0, ty: 0 };

function makeId(): string {
  return `e${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

function loadElements(): WbElement[] {
  try {
    const raw = localStorage.getItem(ELEMENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WbElement[];
    return Array.isArray(parsed) ? parsed.filter((e) => e && typeof e.id === "string" && typeof e.kind === "string") : [];
  } catch {
    return [];
  }
}

function loadGrid(): GridStyle {
  try {
    const raw = localStorage.getItem(GRID_KEY);
    if (raw === "lines" || raw === "none") return raw;
  } catch { /* fall through */ }
  return "dots";
}

function loadView(): View {
  try {
    const raw = localStorage.getItem(VIEW_KEY);
    if (!raw) return DEFAULT_VIEW;
    const v = JSON.parse(raw) as View;
    if (typeof v.scale === "number" && typeof v.tx === "number" && typeof v.ty === "number") {
      return { scale: Math.min(4, Math.max(0.1, v.scale)), tx: v.tx, ty: v.ty };
    }
  } catch { /* fall through */ }
  return DEFAULT_VIEW;
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const tt = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + tt * dx), p.y - (a.y + tt * dy));
}

/** Rough hit test used by the eraser. */
function hitsElement(el: WbElement, p: Pt): boolean {
  const pad = el.width / 2 + 8;
  if (el.kind === "stroke") {
    if (el.points.length === 1) return Math.hypot(p.x - el.points[0].x, p.y - el.points[0].y) <= pad;
    for (let i = 0; i + 1 < el.points.length; i++) {
      if (distToSegment(p, el.points[i], el.points[i + 1]) <= pad) return true;
    }
    return false;
  }
  if (el.kind === "text") {
    const w = el.text.length * el.width * 1.1;
    return p.x >= el.x - 4 && p.x <= el.x + w && p.y >= el.y - el.width && p.y <= el.y + el.width * 0.4;
  }
  if (el.kind === "line" || el.kind === "arrow") return distToSegment(p, { x: el.x1, y: el.y1 }, { x: el.x2, y: el.y2 }) <= pad;
  if (el.kind === "rect") {
    const corners: Array<[Pt, Pt]> = [
      [{ x: el.x1, y: el.y1 }, { x: el.x2, y: el.y1 }],
      [{ x: el.x2, y: el.y1 }, { x: el.x2, y: el.y2 }],
      [{ x: el.x2, y: el.y2 }, { x: el.x1, y: el.y2 }],
      [{ x: el.x1, y: el.y2 }, { x: el.x1, y: el.y1 }],
    ];
    if (corners.some(([a, b]) => distToSegment(p, a, b) <= pad)) return true;
    // interior counts too, so a click inside a big rect erases it
    const minX = Math.min(el.x1, el.x2), maxX = Math.max(el.x1, el.x2);
    const minY = Math.min(el.y1, el.y2), maxY = Math.max(el.y1, el.y2);
    return p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY;
  }
  // ellipse: normalized radius close to 1 (or inside)
  const cx = (el.x1 + el.x2) / 2;
  const cy = (el.y1 + el.y2) / 2;
  const rx = Math.abs(el.x2 - el.x1) / 2;
  const ry = Math.abs(el.y2 - el.y1) / 2;
  if (rx < 1 || ry < 1) return Math.hypot(p.x - cx, p.y - cy) <= pad;
  const v = ((p.x - cx) / rx) ** 2 + ((p.y - cy) / ry) ** 2;
  return v <= 1;
}

function drawElement(ctx: CanvasRenderingContext2D, el: WbElement) {
  ctx.strokeStyle = el.color;
  ctx.fillStyle = el.color;
  ctx.lineWidth = el.width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (el.kind === "stroke") {
    if (el.points.length === 0) return;
    ctx.beginPath();
    ctx.moveTo(el.points[0].x, el.points[0].y);
    for (let i = 1; i < el.points.length; i++) ctx.lineTo(el.points[i].x, el.points[i].y);
    if (el.points.length === 1) ctx.lineTo(el.points[0].x + 0.01, el.points[0].y + 0.01);
    ctx.stroke();
    return;
  }
  if (el.kind === "text") {
    ctx.font = `${el.width * 4}px sans-serif`;
    ctx.textBaseline = "alphabetic";
    ctx.fillText(el.text, el.x, el.y);
    return;
  }
  ctx.beginPath();
  if (el.kind === "line" || el.kind === "arrow") {
    ctx.moveTo(el.x1, el.y1);
    ctx.lineTo(el.x2, el.y2);
    if (el.kind === "arrow") {
      // arrowhead at (x2, y2), sized with the stroke width
      const ang = Math.atan2(el.y2 - el.y1, el.x2 - el.x1);
      const head = Math.max(10, el.width * 3.5);
      const spread = Math.PI / 7;
      ctx.moveTo(el.x2, el.y2);
      ctx.lineTo(el.x2 - head * Math.cos(ang - spread), el.y2 - head * Math.sin(ang - spread));
      ctx.moveTo(el.x2, el.y2);
      ctx.lineTo(el.x2 - head * Math.cos(ang + spread), el.y2 - head * Math.sin(ang + spread));
    }
  } else if (el.kind === "rect") {
    ctx.rect(el.x1, el.y1, el.x2 - el.x1, el.y2 - el.y1);
  } else {
    ctx.ellipse(
      (el.x1 + el.x2) / 2, (el.y1 + el.y2) / 2,
      Math.abs(el.x2 - el.x1) / 2, Math.abs(el.y2 - el.y1) / 2,
      0, 0, Math.PI * 2,
    );
  }
  ctx.stroke();
}

function elementBounds(el: WbElement): { minX: number; minY: number; maxX: number; maxY: number } {
  const pad = el.width;
  if (el.kind === "stroke") {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of el.points) {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    }
    return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
  }
  if (el.kind === "text") {
    return {
      minX: el.x - pad, minY: el.y - el.width * 4,
      maxX: el.x + el.text.length * el.width * 4 * 0.62 + pad, maxY: el.y + pad,
    };
  }
  return {
    minX: Math.min(el.x1, el.x2) - pad, minY: Math.min(el.y1, el.y2) - pad,
    maxX: Math.max(el.x1, el.x2) + pad, maxY: Math.max(el.y1, el.y2) + pad,
  };
}

export default function WhiteboardApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [elements, setElements] = useState<WbElement[]>(loadElements);
  const [view, setView] = useState<View>(loadView);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState("#3b82f6");
  const [width, setWidth] = useState(3);
  const [grid, setGrid] = useState<GridStyle>(loadGrid);
  const [spaceDown, setSpaceDown] = useState(false);
  const [notice, setNotice] = useState("");
  const [sizePx, setSizePx] = useState({ w: 300, h: 200 });
  const [room, setRoom] = useState<string | null>(() => getRoomCode());
  const [roomCopied, setRoomCopied] = useState(false);

  const undoRef = useRef<WbElement[][]>([]);
  const redoRef = useRef<WbElement[][]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const draftRef = useRef<WbElement | null>(null);
  const panRef = useRef<{ startX: number; startY: number; tx: number; ty: number } | null>(null);
  const drawingRef = useRef(false);
  const erasingRef = useRef(false);

  const elementsRef = useRef(elements);
  elementsRef.current = elements;
  const viewRef = useRef(view);
  viewRef.current = view;

  // Realtime collaborative room (2026-12-28, lib/roomSync): same-
  // browser tabs sync live over BroadcastChannel; another device can
  // import the drawing from the shared room URL's #rstate= snapshot.
  type WbRoomMsg = { type: "state" | "sync"; elements?: WbElement[] };
  const sendRef = useRef<(msg: WbRoomMsg) => void>(() => {});
  const roomRef = useRef<string | null>(room);
  roomRef.current = room;
  const { send: sendRoom, peers } = useRoomChannel<WbRoomMsg>(room, (msg) => {
    if (!room || !msg || typeof msg !== "object") return;
    if (msg.type === "sync") {
      sendRef.current({ type: "state", elements: elementsRef.current });
      return;
    }
    if (msg.type === "state" && Array.isArray(msg.elements)) {
      const seen = new Set<string>();
      const remote = msg.elements.filter((el) => {
        if (!el || typeof el.id !== "string" || seen.has(el.id)) return false;
        seen.add(el.id);
        return true;
      });
      setElements(remote);
    }
  });
  sendRef.current = sendRoom;

  const enterRoom = () => {
    const code = room ?? randomRoomCode("wb");
    setRoom(code);
    setRoomCode(code);
    setRoomCopied(false);
    setNotice(t("ルームに参加しました（同じブラウザの別タブとライブ同期します）"));
    window.setTimeout(() => sendRef.current({ type: "sync" }), 450);
  };
  const leaveRoom = () => {
    setRoom(null);
    setRoomCode(null);
    setNotice(t("ルームを退出しました"));
  };
  const copyRoomLink = () => {
    if (!room) return;
    const url = buildRoomSnapshotUrl(room, elements) ?? buildRoomUrl(room);
    markShareIssued();
    void navigator.clipboard?.writeText(url).then(() => {
      setRoomCopied(true);
      window.setTimeout(() => setRoomCopied(false), 1800);
    }).catch(() => {});
  };

  useEffect(() => {
    const snap = takeRoomSnapshotFromHash<WbElement[]>();
    if (Array.isArray(snap)) {
      const clean = snap.filter((el) => el && typeof el.id === "string" && typeof el.kind === "string");
      if (clean.length > 0) {
        setElements(clean);
        setNotice(t("共有リンクからボードを取り込みました"));
      }
    }
    if (roomRef.current) {
      window.setTimeout(() => sendRef.current({ type: "sync" }), 650);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- persistence ---------- */
  useEffect(() => {
    const timer = setTimeout(() => {
      try { localStorage.setItem(ELEMENTS_KEY, JSON.stringify(elements)); } catch { /* storage full */ }
    }, 300);
    return () => clearTimeout(timer);
  }, [elements]);

  useEffect(() => {
    const timer = setTimeout(() => {
      try { localStorage.setItem(VIEW_KEY, JSON.stringify(view)); } catch { /* ignore */ }
    }, 300);
    return () => clearTimeout(timer);
  }, [view]);

  useEffect(() => {
    try { localStorage.setItem(GRID_KEY, grid); } catch { /* ignore */ }
  }, [grid]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  /* ---------- canvas sizing ---------- */
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => {
      setSizePx({ w: Math.max(50, wrap.clientWidth), h: Math.max(50, wrap.clientHeight) });
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  /* ---------- rendering ---------- */
  const render = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const { w, h } = sizePx;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const dark = document.documentElement.classList.contains("dark");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = dark ? "#0f172a" : "#f8fafc";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // background grid (dots / lines / none): positions in screen space
    const v = viewRef.current;
    const step = 32;
    const offX = ((v.tx % (step * v.scale)) + step * v.scale) % (step * v.scale);
    const offY = ((v.ty % (step * v.scale)) + step * v.scale) % (step * v.scale);
    if (grid === "dots") {
      ctx.fillStyle = dark ? "rgba(148,163,184,0.35)" : "rgba(100,116,139,0.35)";
      ctx.beginPath();
      for (let sx = offX; sx < w; sx += step * v.scale) {
        for (let sy = offY; sy < h; sy += step * v.scale) {
          ctx.moveTo(sx * dpr + 1.2 * dpr, sy * dpr);
          ctx.arc(sx * dpr, sy * dpr, 1.2 * dpr, 0, Math.PI * 2);
        }
      }
      ctx.fill();
    } else if (grid === "lines") {
      ctx.strokeStyle = dark ? "rgba(148,163,184,0.22)" : "rgba(100,116,139,0.22)";
      ctx.lineWidth = dpr;
      ctx.beginPath();
      for (let sx = offX; sx < w; sx += step * v.scale) {
        ctx.moveTo(sx * dpr, 0);
        ctx.lineTo(sx * dpr, canvas.height);
      }
      for (let sy = offY; sy < h; sy += step * v.scale) {
        ctx.moveTo(0, sy * dpr);
        ctx.lineTo(canvas.width, sy * dpr);
      }
      ctx.stroke();
    }
    // elements
    ctx.setTransform(dpr * v.scale, 0, 0, dpr * v.scale, dpr * v.tx * v.scale, dpr * v.ty * v.scale);
    // NOTE: view.tx/ty are stored in world-translation units applied
    // after scaling: screen = (world + t) * scale.
    for (const el of elementsRef.current) drawElement(ctx, el);
    if (draftRef.current) drawElement(ctx, draftRef.current);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }, [sizePx, grid]);

  useEffect(() => { render(); }, [render, elements, view]);

  /* ---------- coordinate helpers ---------- */
  // screen (CSS px, canvas-relative) -> world: world = screen/scale - t
  const toWorld = (sx: number, sy: number): Pt => {
    const v = viewRef.current;
    return { x: sx / v.scale - v.tx, y: sy / v.scale - v.ty };
  };
  const eventPos = (e: React.PointerEvent): Pt => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return toWorld(e.clientX - rect.left, e.clientY - rect.top);
  };

  /* ---------- undo / redo ---------- */
  const commit = (next: WbElement[]) => {
    undoRef.current = [...undoRef.current.slice(-49), elementsRef.current];
    redoRef.current = [];
    setCanUndo(true);
    setCanRedo(false);
    setElements(next);
    if (room) sendRef.current({ type: "state", elements: next });
  };
  const undo = () => {
    const prev = undoRef.current.pop();
    if (!prev) return;
    redoRef.current.push(elementsRef.current);
    setElements(prev);
    setCanUndo(undoRef.current.length > 0);
    setCanRedo(true);
  };
  const redo = () => {
    const next = redoRef.current.pop();
    if (!next) return;
    undoRef.current.push(elementsRef.current);
    setElements(next);
    setCanUndo(true);
    setCanRedo(redoRef.current.length > 0);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typeof e.key !== "string") return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (e.code === "Space") {
        setSpaceDown(true);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpaceDown(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- pointer handling ---------- */
  const panning = tool === "pan" || spaceDown;

  const onPointerDown = (e: React.PointerEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    if (panning || e.button === 1) {
      panRef.current = { startX: sx, startY: sy, tx: viewRef.current.tx, ty: viewRef.current.ty };
      return;
    }
    if (e.button !== 0) return;
    const p = eventPos(e);
    if (tool === "text") {
      const text = window.prompt(t("テキストを入力してください"), "");
      if (text && text.trim()) {
        commit([...elementsRef.current, { id: makeId(), kind: "text", x: p.x, y: p.y, text: text.trim(), color, width }]);
      }
      return;
    }
    if (tool === "eraser") {
      erasingRef.current = true;
      const next = elementsRef.current.filter((el) => !hitsElement(el, p));
      if (next.length !== elementsRef.current.length) commit(next);
      return;
    }
    drawingRef.current = true;
    if (tool === "pen") {
      draftRef.current = { id: makeId(), kind: "stroke", points: [p], color, width };
    } else {
      draftRef.current = { id: makeId(), kind: tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y, color, width };
    }
    render();
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    if (panRef.current) {
      const v = viewRef.current;
      setView({
        scale: v.scale,
        tx: panRef.current.tx + (sx - panRef.current.startX) / v.scale,
        ty: panRef.current.ty + (sy - panRef.current.startY) / v.scale,
      });
      return;
    }
    const p = eventPos(e);
    if (erasingRef.current) {
      const next = elementsRef.current.filter((el) => !hitsElement(el, p));
      if (next.length !== elementsRef.current.length) {
        // continuous erase: keep a single undo entry per stroke is
        // approximated by committing each batch; good enough here.
        commit(next);
      }
      return;
    }
    if (!drawingRef.current || !draftRef.current) return;
    const d = draftRef.current;
    if (d.kind === "stroke") {
      const lastPt = d.points[d.points.length - 1];
      if (!lastPt || Math.hypot(p.x - lastPt.x, p.y - lastPt.y) > 0.5 / viewRef.current.scale) {
        d.points = [...d.points, p];
      }
    } else if (d.kind === "line" || d.kind === "rect" || d.kind === "ellipse" || d.kind === "arrow") {
      d.x2 = p.x;
      d.y2 = p.y;
    }
    render();
  };

  const onPointerUp = () => {
    panRef.current = null;
    erasingRef.current = false;
    if (drawingRef.current && draftRef.current) {
      const d = draftRef.current;
      const degenerate =
        (d.kind === "line" || d.kind === "rect" || d.kind === "ellipse" || d.kind === "arrow") &&
        Math.hypot(d.x2 - d.x1, d.y2 - d.y1) < 1;
      if (!degenerate) commit([...elementsRef.current, d]);
    }
    drawingRef.current = false;
    draftRef.current = null;
    render();
  };

  const onWheel = (e: React.WheelEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const v = viewRef.current;
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    const nextScale = Math.min(4, Math.max(0.1, v.scale * factor));
    if (nextScale === v.scale) return;
    // keep the world point under the pointer fixed:
    // world = screen/scale - t  =>  t' = screen/nextScale - world
    const world = { x: sx / v.scale - v.tx, y: sy / v.scale - v.ty };
    setView({ scale: nextScale, tx: sx / nextScale - world.x, ty: sy / nextScale - world.y });
  };

  /* ---------- zoom buttons / fit ---------- */
  // Zoom around the canvas centre (same maths as the wheel handler),
  // so touch devices without a wheel can zoom too.
  const zoomBy = (factor: number) => {
    const v = viewRef.current;
    const nextScale = Math.min(4, Math.max(0.1, v.scale * factor));
    if (nextScale === v.scale) return;
    const sx = sizePx.w / 2;
    const sy = sizePx.h / 2;
    const world = { x: sx / v.scale - v.tx, y: sy / v.scale - v.ty };
    setView({ scale: nextScale, tx: sx / nextScale - world.x, ty: sy / nextScale - world.y });
  };

  const fitToContent = () => {
    if (elementsRef.current.length === 0) {
      setView(DEFAULT_VIEW);
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const el of elementsRef.current) {
      const b = elementBounds(el);
      minX = Math.min(minX, b.minX); minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX); maxY = Math.max(maxY, b.maxY);
    }
    const pad = 32;
    const cw = Math.max(1, maxX - minX);
    const ch = Math.max(1, maxY - minY);
    const scale = Math.min(4, Math.max(0.1, Math.min(sizePx.w / (cw + pad * 2), sizePx.h / (ch + pad * 2))));
    // centre the content: screen centre should map to the bounds centre
    // world = screen/scale - t  =>  t = screen/scale - worldCentre
    setView({
      scale,
      tx: sizePx.w / 2 / scale - (minX + maxX) / 2,
      ty: sizePx.h / 2 / scale - (minY + maxY) / 2,
    });
  };

  /* ---------- export ---------- */
  const exportPng = () => {
    if (elements.length === 0) {
      setNotice(t("キャンバスは空です"));
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const el of elements) {
      const b = elementBounds(el);
      minX = Math.min(minX, b.minX); minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX); maxY = Math.max(maxY, b.maxY);
    }
    const pad = 24;
    const w = Math.max(1, Math.ceil(maxX - minX + pad * 2));
    const h = Math.max(1, Math.ceil(maxY - minY + pad * 2));
    const cv = document.createElement("canvas");
    const exportScale = Math.min(3, 4096 / Math.max(w, h));
    cv.width = Math.round(w * exportScale);
    cv.height = Math.round(h * exportScale);
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const dark = document.documentElement.classList.contains("dark");
    ctx.fillStyle = dark ? "#0f172a" : "#ffffff";
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.setTransform(exportScale, 0, 0, exportScale, (-minX + pad) * exportScale, (-minY + pad) * exportScale);
    for (const el of elements) drawElement(ctx, el);
    const a = document.createElement("a");
    a.href = cv.toDataURL("image/png");
    a.download = "whiteboard.png";
    a.click();
    setNotice(t("PNGを書き出しました"));
  };

  const clearAll = () => {
    if (elements.length === 0) return;
    if (!window.confirm(t("本当にすべて消しますか？"))) return;
    commit([]);
  };

  const toolBtn = (id: Tool, label: ReactNode) => (
    <button
      key={id}
      type="button"
      onClick={() => setTool(id)}
      className={`rounded-full px-3 py-1.5 text-xs ${tool === id ? "bg-sky-600 font-semibold text-white" : "bg-black/5 text-slate-700 hover:bg-black/10 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-black/10 px-2 py-1.5 dark:border-white/10">
        {toolBtn("pen", <span className="inline-flex items-center gap-1"><LucideGlyph name="pencil" size={12} /> {t("ペン")}</span>)}
        {toolBtn("line", `／ ${t("直線")}`)}
        {toolBtn("rect", <span className="inline-flex items-center gap-1"><LucideGlyph name="square" size={12} /> {t("四角形")}</span>)}
        {toolBtn("ellipse", <span className="inline-flex items-center gap-1"><LucideGlyph name="circle" size={12} /> {t("円")}</span>)}
        {toolBtn("arrow", `➜ ${t("矢印")}`)}
        {toolBtn("text", `T ${t("テキスト")}`)}
        {toolBtn("eraser", t("消しゴム"))}
        {toolBtn("pan", `✋ ${t("移動（パン）")}`)}
        <span className="mx-1 h-5 w-px bg-black/15 dark:bg-white/15" />
        <span className="flex items-center gap-1">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              onClick={() => { setColor(c); if (tool === "eraser") setTool("pen"); }}
              className={`h-6 w-6 rounded-full ring-2 ${color === c ? "ring-sky-500" : "ring-black/20 dark:ring-white/20"}`}
              style={{ backgroundColor: c }}
            />
          ))}
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-7 w-9 cursor-pointer rounded bg-transparent" aria-label={t("色")} />
        </span>
        <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          {t("太さ")}
          <input type="range" min={1} max={20} value={width} onChange={(e) => setWidth(Number(e.target.value))} className="w-20 accent-sky-500" />
          <span className="w-5 font-mono">{width}</span>
        </label>
        <span className="mx-1 h-5 w-px bg-black/15 dark:bg-white/15" />
        <button type="button" onClick={undo} disabled={!canUndo} className="rounded-full bg-black/5 px-3 py-1.5 text-xs hover:bg-black/10 disabled:opacity-40 dark:bg-white/10 dark:hover:bg-white/20"><span className="inline-flex items-center gap-1"><LucideGlyph name="undo-2" size={12} /> {t("元に戻す")}</span></button>
        <button type="button" onClick={redo} disabled={!canRedo} className="rounded-full bg-black/5 px-3 py-1.5 text-xs hover:bg-black/10 disabled:opacity-40 dark:bg-white/10 dark:hover:bg-white/20"><span className="inline-flex items-center gap-1"><LucideGlyph name="redo-2" size={12} /> {t("やり直す")}</span></button>
        <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          {t("格子")}
          <select value={grid} onChange={(e) => setGrid(e.target.value as GridStyle)} className="rounded-full bg-black/5 px-2 py-1.5 text-xs text-slate-700 dark:bg-white/10 dark:text-slate-200" aria-label={t("格子")}>
            <option value="dots">{t("ドット")}</option>
            <option value="lines">{t("線")}</option>
            <option value="none">{t("なし")}</option>
          </select>
        </label>
        <span className="flex items-center gap-1">
          <button type="button" onClick={() => zoomBy(1 / 1.25)} disabled={view.scale <= 0.1} className="rounded-full bg-black/5 px-2.5 py-1.5 text-xs hover:bg-black/10 disabled:opacity-40 dark:bg-white/10 dark:hover:bg-white/20" aria-label={t("ズームアウト")}>−</button>
          <span className="w-11 text-center font-mono text-xs">{Math.round(view.scale * 100)}%</span>
          <button type="button" onClick={() => zoomBy(1.25)} disabled={view.scale >= 4} className="rounded-full bg-black/5 px-2.5 py-1.5 text-xs hover:bg-black/10 disabled:opacity-40 dark:bg-white/10 dark:hover:bg-white/20" aria-label={t("ズームイン")}>＋</button>
          <button type="button" onClick={fitToContent} className="rounded-full bg-black/5 px-3 py-1.5 text-xs hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/20">{t("全体を表示")}</button>
        </span>
        <button type="button" onClick={() => setView(DEFAULT_VIEW)} className="rounded-full bg-black/5 px-3 py-1.5 text-xs hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/20">{t("表示をリセット")}</button>
        <button type="button" onClick={clearAll} className="rounded-full bg-black/5 px-3 py-1.5 text-xs hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/20">{t("すべて消す")}</button>
        <button type="button" onClick={exportPng} className="rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500">{t("PNGで書き出す")}</button>
        {!room ? (
          <button type="button" onClick={enterRoom} className="rounded-full bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500">{t("ルーム共同編集")}</button>
        ) : (
          <span className="flex flex-wrap items-center gap-1.5 rounded-full bg-violet-500/15 px-2.5 py-1 text-xs ring-1 ring-violet-400/40">
            <span className="text-slate-500 dark:text-slate-300">{t("ルーム")}:</span>
            <span className="font-mono text-[11px]">{room}</span>
            <span className="text-slate-500 dark:text-slate-400">{peers > 0 ? t("{n}人", { n: peers + 1 }) : t("1人")}</span>
            <button type="button" onClick={copyRoomLink} className="rounded-full bg-black/5 px-2 py-0.5 hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/20">
              {roomCopied ? t("コピーしました") : t("共有リンク")}</button>
            <button type="button" onClick={() => sendRoom({ type: "sync" })} className="rounded-full bg-black/5 px-2 py-0.5 hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/20">{t("同期")}</button>
            <button type="button" onClick={leaveRoom} className="rounded-full bg-black/5 px-2 py-0.5 hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/20">{t("退出")}</button>
          </span>
        )}
      </div>
      <div ref={wrapRef} className="relative min-h-0 flex-1">
        <canvas
          ref={canvasRef}
          style={{ width: sizePx.w, height: sizePx.h }}
          className={`block touch-none ${panning ? "cursor-grab" : tool === "eraser" ? "cursor-cell" : "cursor-crosshair"}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-black/10 px-3 py-1.5 text-[11px] text-slate-500 dark:border-white/10 dark:text-slate-400">
        <span>{t("要素数: {n}", { n: elements.length })}</span>
        <span>{t("倍率: {pct}%", { pct: Math.round(view.scale * 100) })}</span>
        <span className="hidden sm:inline">{t("ドラッグでパンを、ホイールでズームできます。スペースを押しながらでもパンをできます")}</span>
        <span className="ml-auto flex items-center gap-2">
          {notice && <span className="text-emerald-500 dark:text-emerald-300">{notice}</span>}
          <span>{t("自動保存済み")}</span>
        </span>
      </div>
    </div>
  );
}
