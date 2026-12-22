import { useEffect, useRef, useState } from "react";
import { BTN, BTN2, H, IN, ROOT, useLocal } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";

function useImageLoader() {
  const [src, setSrc] = useState<string>("");
  const [loadErr, setLoadErr] = useState("");
  const urlRef = useRef("");
  const load = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) { setLoadErr("画像ファイルを選んでください"); return; }
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    const url = URL.createObjectURL(f);
    urlRef.current = url;
    setLoadErr("");
    setSrc(url);
  };
  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);
  return { src, load, loadErr };
}
const FILEIN = "text-sm text-slate-300 file:mr-2 file:rounded file:bg-slate-700 file:px-3 file:py-1.5 file:text-slate-100";

/* ---------------- 画像フィルター ---------------- */
const FILTERS: Record<string, string> = {
  "なし": "none", "モノクロ": "grayscale(1)", "セピア": "sepia(0.8)", "鮮やか": "saturate(1.8)",
  "ぼかし": "blur(3px)", "反転": "invert(1)", "レトロ": "sepia(0.5) contrast(1.2) brightness(0.9)", "クール": "hue-rotate(40deg) saturate(1.3)",
};
export function ImgFilterApp() {
  const { src, load, loadErr } = useImageLoader();
  const [filter, setFilter] = useState("none");
  const [msg, setMsg] = useState("");
  const imgRef = useRef<HTMLImageElement>(null);
  const save = () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth) { setMsg("画像の読み込みが終わってから保存してください"); return; }
    const cv = document.createElement("canvas");
    cv.width = img.naturalWidth;
    cv.height = img.naturalHeight;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.filter = filter;
    ctx.drawImage(img, 0, 0);
    const a = document.createElement("a");
    a.download = "filtered.png";
    a.href = cv.toDataURL("image/png");
    a.click();
    setMsg("保存しました（filtered.png）");
  };
  return (
    <div className={ROOT}>
      <div className={H}>🖼️ 画像フィルター</div>
      <input type="file" accept="image/*" className={FILEIN} onChange={(e) => load(e.target.files?.[0])} />
      {loadErr && <div className="text-sm text-rose-300">{loadErr}</div>}
      <div className="flex flex-wrap gap-1">
        {Object.entries(FILTERS).map(([name, f]) => (
          <button key={name} className={filter === f ? BTN : BTN2} onClick={() => setFilter(f)}>{name}</button>
        ))}
      </div>
      {src ? (
        <>
          <img ref={imgRef} src={src} alt="対象画像" className="max-h-80 max-w-full rounded object-contain" style={{ filter }} />
          <button className={BTN} onClick={save}>フィルターを適用して保存</button>
          {msg && <div className="text-sm text-emerald-300">{msg}</div>}
        </>
      ) : <p className="text-slate-400">画像を選んでください（端末内で処理され、アップロードされません）</p>}
    </div>
  );
}

/* ---------------- 画像リサイズ・圧縮 ---------------- */
export function ImgResizeApp() {
  const { src, load, loadErr } = useImageLoader();
  const [scale, setScale] = useState(50);
  const [quality, setQuality] = useState(80);
  const [info, setInfo] = useState("");
  const [origSize, setOrigSize] = useState(0);
  const imgRef = useRef<HTMLImageElement>(null);
  const convert = () => {
    const img = imgRef.current;
    if (!img) return;
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round((img.naturalWidth * scale) / 100));
    cv.height = Math.max(1, Math.round((img.naturalHeight * scale) / 100));
    cv.getContext("2d")?.drawImage(img, 0, 0, cv.width, cv.height);
    cv.toBlob((blob) => {
      if (!blob) { setInfo("変換に失敗しました"); return; }
      setInfo(`変換後：${cv.width}×${cv.height}／${(blob.size / 1024).toFixed(1)} KB（元 ${(origSize / 1024).toFixed(1)} KB）`);
      const a = document.createElement("a");
      a.download = "resized.jpg";
      const dl = URL.createObjectURL(blob);
      a.href = dl;
      a.click();
      setTimeout(() => URL.revokeObjectURL(dl), 5000);
    }, "image/jpeg", quality / 100);
  };
  return (
    <div className={ROOT}>
      <div className={H}>📐 画像リサイズ・圧縮</div>
      <input type="file" accept="image/*" className={FILEIN} onChange={(e) => { setOrigSize(e.target.files?.[0]?.size ?? 0); load(e.target.files?.[0]); }} />
      {loadErr && <div className="text-sm text-rose-300">{loadErr}</div>}
      <label className="flex flex-col gap-1 text-xs text-slate-400">大きさ：{scale}%<input type="range" min={5} max={100} value={scale} onChange={(e) => setScale(parseInt(e.target.value))} /></label>
      <label className="flex flex-col gap-1 text-xs text-slate-400">JPEG画質：{quality}<input type="range" min={10} max={100} value={quality} onChange={(e) => setQuality(parseInt(e.target.value))} /></label>
      {src && <><img ref={imgRef} src={src} alt="対象" className="max-h-64 max-w-full rounded object-contain" /><button className={BTN} onClick={convert}>変換してダウンロード</button></>}
      {info && <div className="text-sm text-emerald-300">{info}</div>}
    </div>
  );
}

/* ---------------- 画像形式変換 ---------------- */
export function ImgConvertApp() {
  const { src, load, loadErr } = useImageLoader();
  const [fmt, setFmt] = useState("image/png");
  const [msg, setMsg] = useState("");
  const imgRef = useRef<HTMLImageElement>(null);
  const convert = () => {
    const img = imgRef.current;
    if (!img) return;
    const cv = document.createElement("canvas");
    cv.width = img.naturalWidth;
    cv.height = img.naturalHeight;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    if (fmt === "image/jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height); }
    ctx.drawImage(img, 0, 0);
    const dataUrl = cv.toDataURL(fmt, 0.92);
    if (!dataUrl.startsWith(`data:${fmt}`)) { setMsg("このブラウザではその形式に変換できませんでした"); return; }
    const a = document.createElement("a");
    a.download = `converted.${fmt.split("/")[1]}`;
    a.href = dataUrl;
    a.click();
    setMsg(`保存しました（converted.${fmt.split("/")[1]}）`);
  };
  return (
    <div className={ROOT}>
      <div className={H}>🔄 画像形式変換（PNG / JPEG / WebP）</div>
      <input type="file" accept="image/*" className={FILEIN} onChange={(e) => load(e.target.files?.[0])} />
      {loadErr && <div className="text-sm text-rose-300">{loadErr}</div>}
      <div className="flex gap-1">
        {[["image/png", "PNG"], ["image/jpeg", "JPEG"], ["image/webp", "WebP"]].map(([f, name]) => (
          <button key={f} className={fmt === f ? BTN : BTN2} onClick={() => setFmt(f)}>{name}</button>
        ))}
      </div>
      {src && <><img ref={imgRef} src={src} alt="対象" className="max-h-64 max-w-full rounded object-contain" /><button className={BTN} onClick={convert}>変換してダウンロード</button></>}
      {msg && <div className="text-sm text-emerald-300">{msg}</div>}
    </div>
  );
}

/* ---------------- ドット絵エディタ ---------------- */
export function PixelArtApp() {
  const phone = usePhoneLayout();
  const SIZE = 16;
  const [grid, setGrid] = useLocal<string[]>("webos.pixelart.grid", Array(SIZE * SIZE).fill("#1e293b"));
  const [color, setColor] = useState("#38bdf8");
  const [drawing, setDrawing] = useState(false);
  const [msg, setMsg] = useState("");
  const gridRef = useRef<HTMLDivElement>(null);
  const paintAt = (e: React.PointerEvent) => {
    const el = gridRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = Math.floor(((e.clientX - rect.left) / rect.width) * SIZE);
    const cy = Math.floor(((e.clientY - rect.top) / rect.height) * SIZE);
    if (cx >= 0 && cx < SIZE && cy >= 0 && cy < SIZE) paint(cy * SIZE + cx);
  };
  const PALETTE = ["#38bdf8", "#fb7185", "#fbbf24", "#34d399", "#a78bfa", "#f8fafc", "#1e293b", "#f97316", "#84cc16", "#ec4899"];
  const paint = (i: number) => setGrid((p) => p.map((c, j) => (j === i ? color : c)));
  const save = () => {
    const cv = document.createElement("canvas");
    cv.width = SIZE * 16;
    cv.height = SIZE * 16;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    grid.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect((i % SIZE) * 16, Math.floor(i / SIZE) * 16, 16, 16);
    });
    const a = document.createElement("a");
    a.download = "pixelart.png";
    a.href = cv.toDataURL("image/png");
    a.click();
    setMsg("保存しました（pixelart.png）。下書きは自動保存されます");
  };
  return (
    <div className={ROOT}>
      <div className={H}>👾 ドット絵エディタ（16×16）</div>
      <div className="flex flex-wrap items-center gap-1">
        {PALETTE.map((c) => (
          <button key={c} onClick={() => setColor(c)} className={`${phone ? "h-10 w-10" : "h-7 w-7"} rounded ring-2 ${color === c ? "ring-white" : "ring-transparent"}`} style={{ background: c }} />
        ))}
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-8 w-10 rounded bg-slate-800" />
        <button className={BTN2} onClick={() => setGrid(Array(SIZE * SIZE).fill("#1e293b"))}>クリア</button>
        <button className={BTN} onClick={save}>PNG保存</button>
      </div>
      <div ref={gridRef} className="grid w-full max-w-[352px] touch-none gap-0 border border-slate-600" style={{ gridTemplateColumns: `repeat(${SIZE}, 1fr)` }}
        onPointerDown={(e) => { setDrawing(true); paintAt(e); }}
        onPointerMove={(e) => { if (drawing) paintAt(e); }}
        onPointerUp={() => setDrawing(false)} onPointerLeave={() => setDrawing(false)} onPointerCancel={() => setDrawing(false)}>
        {grid.map((c, i) => (
          <div key={i} className="aspect-square w-full" style={{ background: c }} />
        ))}
      </div>
      {msg && <div className="text-sm text-emerald-300">{msg}</div>}
      <p className="text-xs text-slate-500">ドラッグで連続描画できます。</p>
    </div>
  );
}

/* ---------------- 画像カラーピッカー ---------------- */
export function ImgColorPickApp() {
  const { src, load, loadErr } = useImageLoader();
  const [picked, setPicked] = useState<{ hex: string; rgb: string } | null>(null);
  const [copyMsg, setCopyMsg] = useState("");
  const imgRef = useRef<HTMLImageElement>(null);
  const pick = (e: React.MouseEvent) => {
    const img = imgRef.current;
    if (!img) return;
    const rect = img.getBoundingClientRect();
    // object-contain の余白（レターボックス）を除いた実表示領域で座標を変換する
    const scale = Math.min(rect.width / img.naturalWidth, rect.height / img.naturalHeight);
    const dispW = img.naturalWidth * scale, dispH = img.naturalHeight * scale;
    const ox = rect.left + (rect.width - dispW) / 2, oy = rect.top + (rect.height - dispH) / 2;
    const x = Math.floor((e.clientX - ox) / scale);
    const y = Math.floor((e.clientY - oy) / scale);
    if (x < 0 || y < 0 || x >= img.naturalWidth || y >= img.naturalHeight) return;
    const cv = document.createElement("canvas");
    cv.width = img.naturalWidth;
    cv.height = img.naturalHeight;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0);
    const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
    const hex = "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
    setPicked({ hex, rgb: `rgb(${r}, ${g}, ${b})` });
  };
  return (
    <div className={ROOT}>
      <div className={H}>🎯 画像カラーピッカー</div>
      <input type="file" accept="image/*" className={FILEIN} onChange={(e) => load(e.target.files?.[0])} />
      {loadErr && <div className="text-sm text-rose-300">{loadErr}</div>}
      {src && <img ref={imgRef} src={src} alt="対象" className="max-h-80 max-w-full cursor-crosshair rounded object-contain" onClick={pick} />}
      {picked && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="h-10 w-10 rounded ring-1 ring-slate-500" style={{ background: picked.hex }} />
          <span className="font-mono">{picked.hex}</span>
          <span className="font-mono text-slate-400">{picked.rgb}</span>
          <button className={BTN2} onClick={async () => { try { await navigator.clipboard.writeText(picked.hex); setCopyMsg("コピーしました"); } catch { setCopyMsg("コピーに失敗しました（ブラウザの権限を確認してください）"); } }}>HEXコピー</button>
          {copyMsg && <span className="text-sm text-emerald-300">{copyMsg}</span>}
        </div>
      )}
      {!src && <p className="text-slate-400">画像を選んで、色を取りたい場所をクリックしてください。</p>}
    </div>
  );
}

/* ---------------- コラージュ ---------------- */
export function CollageApp() {
  const [urls, setUrls] = useState<string[]>([]);
  const [cols, setCols] = useState(2);
  const [msg, setMsg] = useState("");
  const clear = () => { urls.forEach((u) => URL.revokeObjectURL(u)); setUrls([]); };
  const add = (files: FileList | null) => {
    if (!files) return;
    setUrls((p) => [...p, ...[...files].map((f) => URL.createObjectURL(f))].slice(0, 9));
  };
  const save = async () => {
    const cell = 400;
    const rows = Math.ceil(urls.length / cols);
    const cv = document.createElement("canvas");
    cv.width = cols * cell;
    cv.height = rows * cell;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, cv.width, cv.height);
    try {
    for (let i = 0; i < urls.length; i++) {
      const img = new Image();
      img.src = urls[i];
      await img.decode();
      const s = Math.max(cell / img.naturalWidth, cell / img.naturalHeight);
      const w = img.naturalWidth * s, h = img.naturalHeight * s;
      const x = (i % cols) * cell, y = Math.floor(i / cols) * cell;
      ctx.drawImage(img, x + (cell - w) / 2, y + (cell - h) / 2, w, h);
    }
    const a = document.createElement("a");
    a.download = "collage.png";
    a.href = cv.toDataURL("image/png");
    a.click();
    setMsg("保存しました（collage.png）");
    } catch { setMsg("画像の読み込みに失敗して合成できませんでした"); }
  };
  return (
    <div className={ROOT}>
      <div className={H}>🧩 コラージュ作成</div>
      <div className="flex flex-wrap items-end gap-2">
        <input type="file" accept="image/*" multiple className={FILEIN} onChange={(e) => add(e.target.files)} />
        <label className="flex flex-col gap-1 text-xs text-slate-400">列数<select className={IN} value={cols} onChange={(e) => setCols(parseInt(e.target.value))}>{[2, 3].map((n) => <option key={n} value={n}>{n}列</option>)}</select></label>
        <button className={BTN2} onClick={clear}>クリア</button>
      </div>
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {urls.map((u, i) => <img key={i} src={u} alt="" className="aspect-square w-full rounded object-cover" />)}
      </div>
      {urls.length === 0 && <p className="text-slate-400">画像を選んでください（最大9枚まで追加できます）</p>}
      {urls.length > 0 && <button className={BTN} onClick={save}>1枚に合成して保存</button>}
      {msg && <div className="text-sm text-emerald-300">{msg}</div>}
    </div>
  );
}
