import { useEffect, useRef, useState } from "react";
import qrcode from "qrcode-generator";
import { markShareIssued } from "../lib/shareRewards";
import { trackShareClick, trackShareDone } from "../lib/activityAnalytics";
import { t } from "../lib/i18n";

/**
 * Minimal QR renderer (Wave 12): draws `text` as a QR code on a
 * canvas, using the same qrcode-generator library as the QR
 * code app. Callers are expected to check capacity first (see
 * lib/fileLink's fileLinkQrInfo) and explain + offer the
 * alternative when the text cannot fit; if encoding still
 * fails here, the canvas simply stays blank.
 *
 * 2026-12-28: optional `invite` mode — renders a small
 * "リンクをコピー（共有特典つき）" button under the QR. Copying an
 * invite link from here issues a share and unlocks the limited
 * share-reward wallpapers (lib/shareRewards).
 */
export default function QrView({
  text,
  size = 176,
  invite = false,
}: {
  text: string;
  size?: number;
  invite?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [copied, setCopied] = useState(false);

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

  const canvas = (
    <canvas
      ref={ref}
      style={{ width: size, height: size }}
      role="img"
      aria-label="QRコード"
      className="rounded-lg bg-white p-1 ring-1 ring-black/10"
    />
  );

  if (!invite) return canvas;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable: the QR still works */
    }
    markShareIssued();
    trackShareClick("qr_invite");
    trackShareDone("qr_invite");
  };

  return (
    <div className="flex flex-col items-center gap-1.5">
      {canvas}
      <button
        type="button"
        onClick={() => void copy()}
        className="rounded-lg bg-sky-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-sky-500"
      >
        {copied ? t("コピーしました") : t("リンクをコピー（共有特典つき）")}
      </button>
    </div>
  );
}
