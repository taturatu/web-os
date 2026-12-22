import { useEffect, useRef, useState } from "react";
import qrcode from "qrcode-generator";

/** QR code generator: type text/URL, get a QR code, save it as PNG. */
export default function QrCodeApp() {
  const [text, setText] = useState("https://web-os-8z3.pages.dev/");
  const [error, setError] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    try {
      // typeNumber 0 = auto-detect the smallest version that fits.
      const qr = qrcode(0, "M");
      qr.addData(text || " ");
      qr.make();
      const count = qr.getModuleCount();
      const quiet = 4;
      const scale = Math.max(4, Math.floor(320 / (count + quiet * 2)));
      const size = (count + quiet * 2) * scale;
      canvas.width = size;
      canvas.height = size;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = "#000000";
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
          }
        }
      }
      setError("");
    } catch {
      setError("テキストが長すぎてQRコードに収まりません。短くしてください。");
    }
  }, [text]);

  const download = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "qrcode.png";
    a.click();
  };

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto bg-slate-950 p-4 text-slate-100">
      <label className="block">
        <span className="mb-1 block text-xs text-slate-400">テキスト / URL</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          className="w-full resize-none rounded-lg bg-slate-800 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2"
          placeholder="https://example.com"
        />
      </label>
      <div className="flex flex-1 flex-col items-center justify-center gap-3">
        <div className="rounded-xl bg-white p-2">
          <canvas ref={canvasRef} className="block h-auto max-w-[280px]" />
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button
          onClick={download}
          disabled={!!error}
          className="rounded-full bg-sky-600 px-5 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-40"
        >
          ⬇ PNGで保存
        </button>
        <p className="text-[11px] text-slate-500">誤り訂正レベル M・自動サイズ</p>
      </div>
    </div>
  );
}
