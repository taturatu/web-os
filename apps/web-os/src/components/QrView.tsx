import { useEffect, useRef } from "react";
import qrcode from "qrcode-generator";

/**
 * Minimal QR renderer (Wave 12): draws `text` as a QR code on a
 * canvas, using the same qrcode-generator library as the QR
 * code app. Callers are expected to check capacity first (see
 * lib/fileLink's fileLinkQrInfo) and explain + offer the
 * alternative when the text cannot fit; if encoding still
 * fails here, the canvas simply stays blank.
 */
export default function QrView({ text, size = 176 }: { text: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    try {
      const qr = qrcode(0, "M");
      qr.addData(text);
      qr.make();
      const count = qr.getModuleCount();
      const quiet = 2;
      const modules = count + quiet * 2;
      const scale = Math.max(1, Math.floor(size / modules));
      const px = modules * scale;
      canvas.width = px;
      canvas.height = px;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, px, px);
      ctx.fillStyle = "#000000";
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
          }
        }
      }
    } catch {
      /* overflow: leave the canvas blank; the caller explains */
    }
  }, [text, size]);
  return (
    <canvas
      ref={ref}
      style={{ width: size, height: size }}
      role="img"
      aria-label="QRコード"
      className="rounded-lg bg-white p-1 ring-1 ring-black/10"
    />
  );
}
