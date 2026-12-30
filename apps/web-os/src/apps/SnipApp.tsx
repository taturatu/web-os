import { useCallback, useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { newFileId, vfsPut } from "../lib/vfs";
import { t } from "../lib/i18n";

/**
 * スクショ (snipping tool, review #9 — entertainment priority).
 *
 * Flow: capture the screen/tab via getDisplayMedia (one frame),
 * drag-select a region to crop, then mark it up (pen / arrow /
 * mosaic) and export: copy to the system clipboard, save into the
 * VFS （仮想ファイル "スクリーンショット" folder, same base64
 * payload shape the Camera app uses), or download the PNG.
 */
type Stage = "idle" | "select" | "mark";
type Tool = "pen" | "arrow" | "mosaic";

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result);
      resolve(s.slice(s.indexOf(",") + 1));
    };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export default function SnipApp() {
  const [stage, setStage] = useState<Stage>("idle");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState("#ef4444");
  const [widthScale, setWidthScale] = useState(1);
  const [delaySec, setDelaySec] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const cancelCaptureRef = useRef(false);
  const fullRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const [sel, setSel] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const undoRef = useRef<ImageData[]>([]);
  const redoRef = useRef<ImageData[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);

  const capture = async () => {
    setError("");
    setMsg("");
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const video = document.createElement("video");
      video.srcObject = stream;
      await video.play();
      // Give the picker a beat to hand over a real frame.
      await new Promise((r) => setTimeout(r, 350));
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx || !canvas.width) throw new Error("no frame");
      ctx.drawImage(video, 0, 0);
      stream.getTracks().forEach((tr) => tr.stop());
      fullRef.current = canvas;
      setSel(null);
      setStage("select");
    } catch {
      setError(t("画面の取り込みがキャンセルされたか、対応していないブラウザです"));
    }
  };

  /** Delayed capture: count down (cancellable) before the picker opens. */
  const captureWithDelay = async () => {
    if (countdown !== null) {
      cancelCaptureRef.current = true;
      setCountdown(null);
      return;
    }
    if (delaySec <= 0) {
      await capture();
      return;
    }
    cancelCaptureRef.current = false;
    for (let left = delaySec; left > 0; left--) {
      setCountdown(left);
      await new Promise((r) => setTimeout(r, 1000));
      if (cancelCaptureRef.current) {
        setCountdown(null);
        return;
      }
    }
    setCountdown(null);
    await capture();
  };

  /** Map a pointer event on the view canvas to natural pixels. */
  const toNatural = (e: React.PointerEvent) => {
    const c = viewRef.current;
    if (!c) return { x: 0, y: 0 };
    const r = c.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * c.width,
      y: ((e.clientY - r.top) / r.height) * c.height,
    };
  };

  // (Re)draw the view canvas for the current stage.
  const drawView = useCallback(() => {
    const view = viewRef.current;
    const full = fullRef.current;
    if (!view || !full) return;
    const ctx = view.getContext("2d");
    if (!ctx) return;
    if (stage === "select") {
      view.width = full.width;
      view.height = full.height;
      ctx.drawImage(full, 0, 0);
      if (sel) {
        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.fillRect(0, 0, view.width, sel.y);
        ctx.fillRect(0, sel.y + sel.h, view.width, view.height - sel.y - sel.h);
        ctx.fillRect(0, sel.y, sel.x, sel.h);
        ctx.fillRect(sel.x + sel.w, sel.y, view.width - sel.x - sel.w, sel.h);
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = Math.max(2, view.width / 400);
        ctx.strokeRect(sel.x, sel.y, sel.w, sel.h);
      }
    }
  }, [stage, sel]);

  useEffect(() => {
    drawView();
  }, [drawView]);

  const crop = () => {
    const full = fullRef.current;
    if (!full || !sel || sel.w < 4 || sel.h < 4) return;
    const out = document.createElement("canvas");
    out.width = Math.round(sel.w);
    out.height = Math.round(sel.h);
    const ctx = out.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(full, sel.x, sel.y, sel.w, sel.h, 0, 0, out.width, out.height);
    fullRef.current = out;
    undoRef.current = [];
    redoRef.current = [];
    setUndoCount(0);
    setRedoCount(0);
    setSel(null);
    setStage("mark");
    // The view canvas takes the cropped size on the next draw.
    requestAnimationFrame(() => {
      const view = viewRef.current;
      if (!view) return;
      view.width = out.width;
      view.height = out.height;
      view.getContext("2d")?.drawImage(out, 0, 0);
    });
  };

  const snapshot = (): ImageData | null => {
    const view = viewRef.current;
    const ctx = view?.getContext("2d");
    if (!view || !ctx) return null;
    return ctx.getImageData(0, 0, view.width, view.height);
  };

  const syncCounts = () => {
    setUndoCount(undoRef.current.length);
    setRedoCount(redoRef.current.length);
  };

  const pushUndo = () => {
    const snap = snapshot();
    if (!snap) return;
    undoRef.current.push(snap);
    if (undoRef.current.length > 20) undoRef.current.shift();
    // A fresh stroke invalidates the redo history.
    redoRef.current = [];
    syncCounts();
  };

  const undo = useCallback(() => {
    const view = viewRef.current;
    const ctx = view?.getContext("2d");
    const prev = undoRef.current[undoRef.current.length - 1];
    if (!view || !ctx || !prev) return;
    const current = snapshot();
    if (current) redoRef.current.push(current);
    undoRef.current.pop();
    ctx.putImageData(prev, 0, 0);
    syncCounts();
  }, []);

  const redo = useCallback(() => {
    const view = viewRef.current;
    const ctx = view?.getContext("2d");
    const next = redoRef.current[redoRef.current.length - 1];
    if (!view || !ctx || !next) return;
    const current = snapshot();
    if (current) undoRef.current.push(current);
    redoRef.current.pop();
    ctx.putImageData(next, 0, 0);
    syncCounts();
  }, []);

  // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y while marking up.
  useEffect(() => {
    if (stage !== "mark") return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (typeof e.key !== "string") return;
      const key = e.key.toLowerCase();
      if (key === "z" && e.shiftKey) {
        e.preventDefault();
        redo();
      } else if (key === "z") {
        e.preventDefault();
        undo();
      } else if (key === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stage, undo, redo]);

  const onPointerDown = (e: React.PointerEvent) => {
    const p = toNatural(e);
    dragRef.current = p;
    if (stage === "mark") pushUndo();
    if (stage === "mark" && tool === "pen") {
      const ctx = viewRef.current?.getContext("2d");
      if (ctx) {
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(2, (viewRef.current?.width ?? 300) / 220) * widthScale;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
      }
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const start = dragRef.current;
    if (!start) return;
    const p = toNatural(e);
    if (stage === "select") {
      setSel({
        x: Math.min(start.x, p.x),
        y: Math.min(start.y, p.y),
        w: Math.abs(p.x - start.x),
        h: Math.abs(p.y - start.y),
      });
    } else if (stage === "mark" && tool === "pen") {
      const ctx = viewRef.current?.getContext("2d");
      if (ctx) {
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const start = dragRef.current;
    dragRef.current = null;
    if (!start || stage !== "mark") return;
    const p = toNatural(e);
    const view = viewRef.current;
    const ctx = view?.getContext("2d");
    if (!view || !ctx) return;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(2, view.width / 220) * widthScale;
    ctx.lineCap = "round";
    if (tool === "arrow") {
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      const ang = Math.atan2(p.y - start.y, p.x - start.x);
      const head = Math.max(10, view.width / 60) * Math.max(1, widthScale);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - head * Math.cos(ang - 0.45), p.y - head * Math.sin(ang - 0.45));
      ctx.lineTo(p.x - head * Math.cos(ang + 0.45), p.y - head * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
    } else if (tool === "mosaic") {
      const x = Math.min(start.x, p.x);
      const y = Math.min(start.y, p.y);
      const w = Math.abs(p.x - start.x);
      const h = Math.abs(p.y - start.y);
      if (w < 4 || h < 4) return;
      const block = Math.max(6, Math.round(Math.min(w, h) / 8));
      const tmp = document.createElement("canvas");
      tmp.width = Math.max(1, Math.round(w / block));
      tmp.height = Math.max(1, Math.round(h / block));
      const tctx = tmp.getContext("2d");
      if (!tctx) return;
      tctx.drawImage(view, x, y, w, h, 0, 0, tmp.width, tmp.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tmp, 0, 0, tmp.width, tmp.height, x, y, w, h);
      ctx.imageSmoothingEnabled = true;
    }
  };

  const exportBlob = (): Promise<Blob | null> =>
    new Promise((resolve) => {
      viewRef.current?.toBlob((b) => resolve(b), "image/png");
    });

  const copyToClipboard = async () => {
    const blob = await exportBlob();
    if (!blob) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setMsg(t("クリップボードにコピーしました"));
    } catch {
      setError(t("クリップボードへのコピーに対応していないブラウザです"));
    }
  };

  const saveToVfs = async () => {
    const blob = await exportBlob();
    if (!blob) return;
    try {
      const base64 = await blobToBase64(blob);
      const d = new Date();
      const name = `screenshot-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}${String(d.getSeconds()).padStart(2, "0")}.png`;
      await vfsPut({
        id: newFileId(),
        name,
        folder: t("スクリーンショット"),
        content: base64,
        encoding: "base64",
        mime: "image/png",
        updatedAt: Date.now(),
      });
      setMsg(t("「仮想ファイル」に保存しました"));
    } catch {
      setError(t("保存に失敗しました"));
    }
  };

  const download = async () => {
    const blob = await exportBlob();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "webos-screenshot.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const toolBtn = (id: Tool, label: string) => (
    <button
      key={id}
      onClick={() => setTool(id)}
      className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
        tool === id
          ? "bg-sky-500 text-white"
          : "bg-slate-200 text-slate-700 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-200"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex h-full flex-col bg-slate-100 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      <header className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
        <h1 className="text-sm font-bold">{t("✂️ スクショ")}</h1>
        {stage === "idle" && (
          <>
            <button
              onClick={() => void captureWithDelay()}
              className="rounded-full bg-sky-500 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-sky-400"
            >
              {countdown !== null
                ? t("キャンセル（あと{秒}秒）", { 秒: countdown })
                : t("画面を取り込む")}
            </button>
            <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
              {t("遅延")}
              <select
                value={delaySec}
                disabled={countdown !== null}
                onChange={(e) => setDelaySec(Number(e.target.value))}
                className="rounded-full bg-slate-200 px-2 py-1.5 text-xs text-slate-700 disabled:opacity-40 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value={0}>{t("なし")}</option>
                <option value={3}>{t("3秒")}</option>
                <option value={5}>{t("5秒")}</option>
                <option value={10}>{t("10秒")}</option>
              </select>
            </label>
          </>
        )}
        {stage === "select" && (
          <>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {t("ドラッグで範囲を選んでください")}
            </span>
            <button
              onClick={crop}
              disabled={!sel}
              className="rounded-full bg-sky-500 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-sky-400 disabled:opacity-40"
            >
              {t("切り抜く")}
            </button>
          </>
        )}
        {stage === "mark" && (
          <>
            {toolBtn("pen", t("ペン"))}
            {toolBtn("arrow", t("➡️ 矢印"))}
            {toolBtn("mosaic", t("🔲 モザイク"))}
            <button
              onClick={undo}
              disabled={undoCount === 0}
              className="rounded-full bg-slate-200 px-3 py-1.5 text-xs text-slate-700 transition hover:bg-slate-300 disabled:opacity-40 dark:bg-slate-800 dark:text-slate-200"
            >
              {t("↩️ 戻す")}
            </button>
            <button
              onClick={redo}
              disabled={redoCount === 0}
              className="rounded-full bg-slate-200 px-3 py-1.5 text-xs text-slate-700 transition hover:bg-slate-300 disabled:opacity-40 dark:bg-slate-800 dark:text-slate-200"
            >
              {t("↪️ やり直し")}
            </button>
            {(tool === "pen" || tool === "arrow") && (
              <>
                <span className="mx-1 h-5 w-px bg-slate-300 dark:bg-slate-700" />
                <span className="flex items-center gap-1">
                  {["#ef4444", "#eab308", "#22c55e", "#3b82f6", "#111827", "#ffffff"].map((c) => (
                    <button
                      key={c}
                      onClick={() => setColor(c)}
                      aria-label={c}
                      className={`h-5 w-5 rounded-full border transition ${
                        color === c
                          ? "ring-2 ring-sky-500 ring-offset-1 dark:ring-offset-slate-950"
                          : "border-slate-300 dark:border-slate-600"
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="h-6 w-8 cursor-pointer rounded bg-transparent"
                    aria-label={t("色を選ぶ")}
                  />
                </span>
                <span className="flex items-center gap-1">
                  {[
                    { scale: 0.5, label: t("細") },
                    { scale: 1, label: t("中") },
                    { scale: 1.8, label: t("太") },
                  ].map((s) => (
                    <button
                      key={s.label}
                      onClick={() => setWidthScale(s.scale)}
                      className={`rounded-full px-2 py-1 text-xs transition ${
                        widthScale === s.scale
                          ? "bg-sky-500 text-white"
                          : "bg-slate-200 text-slate-700 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-200"
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </span>
              </>
            )}
            <span className="mx-1 h-5 w-px bg-slate-300 dark:bg-slate-700" />
            <button
              onClick={() => void copyToClipboard()}
              className="rounded-full bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-400"
            >
              {t("コピー")}
            </button>
            <button
              onClick={() => void saveToVfs()}
              className="rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-500"
            >
              {t("VFSに保存")}
            </button>
            <button
              onClick={() => void download()}
              className="rounded-full bg-slate-500 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-slate-400"
            >
              {t("ダウンロード")}
            </button>
          </>
        )}
        {stage !== "idle" && (
          <button
            onClick={() => {
              setStage("idle");
              setSel(null);
              fullRef.current = null;
              undoRef.current = [];
              redoRef.current = [];
              setUndoCount(0);
              setRedoCount(0);
            }}
            className="ml-auto rounded-full bg-slate-200 px-3 py-1.5 text-xs text-slate-700 transition hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-200"
          >
            {t("やり直す")}
          </button>
        )}
      </header>
      {error && (
        <p className="mx-4 mt-2 rounded-lg bg-red-100 px-3 py-2 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      )}
      {msg && (
        <p className="mx-4 mt-2 rounded-lg bg-emerald-100 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
          {msg}
        </p>
      )}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4">
        {stage === "idle" ? (
          <div className="max-w-md text-center text-sm leading-relaxed text-slate-500 dark:text-slate-400">
            {countdown !== null ? (
              <p className="text-6xl font-bold text-sky-500">{countdown}</p>
            ) : (
              <p className="flex justify-center"><LucideGlyph name="scissors" size={36} /></p>
            )}
            <p className="mt-3">
              {t("「画面を取り込む」を押すと、ブラウザの画面共有でタブやウィンドウを選べます。取り込んだ画像は範囲を切り抜いて、ペン・矢印・モザイクで注釈を付けてから保存できます。")}
            </p>
          </div>
        ) : (
          <canvas
            ref={viewRef}
            className="max-h-full max-w-full cursor-crosshair touch-none rounded-lg shadow-2xl"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
          />
        )}
      </div>
    </div>
  );
}
