import { useMemo, useState } from "react";

/** Color tools: pick a color, convert HEX/RGB/HSL, build a palette, check contrast. */

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHex(r: number, g: number, b: number): string {
  return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: Math.round(l * 100) };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
  else if (max === gn) h = ((bn - rn) / d + 2) * 60;
  else h = ((rn - gn) / d + 4) * 60;
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const sn = s / 100, ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let rgb = [0, 0, 0];
  if (h < 60) rgb = [c, x, 0];
  else if (h < 120) rgb = [x, c, 0];
  else if (h < 180) rgb = [0, c, x];
  else if (h < 240) rgb = [0, x, c];
  else if (h < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return {
    r: Math.round((rgb[0] + m) * 255),
    g: Math.round((rgb[1] + m) * 255),
    b: Math.round((rgb[2] + m) * 255),
  };
}

function luminance(r: number, g: number, b: number): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export default function ColorToolsApp() {
  const [hex, setHex] = useState("#0ea5e9");
  const rgb = hexToRgb(hex) ?? { r: 14, g: 165, b: 233 };
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);

  const palette = useMemo(() => {
    const steps = [-40, -25, -12, 0, 14, 28, 44];
    return steps.map((dl) => {
      const c = hslToRgb(hsl.h, hsl.s, Math.max(2, Math.min(98, hsl.l + dl)));
      return rgbToHex(c.r, c.g, c.b);
    });
  }, [hsl.h, hsl.s, hsl.l]);

  const contrastWhite = useMemo(() => {
    const l = luminance(rgb.r, rgb.g, rgb.b);
    return (1.05 / (l + 0.05)).toFixed(2);
  }, [rgb]);
  const contrastBlack = useMemo(() => {
    const l = luminance(rgb.r, rgb.g, rgb.b);
    return ((l + 0.05) / 0.05).toFixed(2);
  }, [rgb]);

  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => undefined);
  };

  const row = (label: string, value: string) => (
    <button
      onClick={() => copy(value)}
      className="flex w-full items-center justify-between rounded-lg bg-slate-900 px-3 py-2 text-left hover:bg-slate-800"
      title="クリックでコピー"
    >
      <span className="text-xs text-slate-400">{label}</span>
      <span className="font-mono text-sm">{value}</span>
    </button>
  );

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto bg-slate-950 p-4 text-slate-100">
      <div className="flex items-center gap-3">
        <input
          type="color"
          value={rgbToHex(rgb.r, rgb.g, rgb.b)}
          onChange={(e) => setHex(e.target.value)}
          className="h-14 w-16 shrink-0 cursor-pointer rounded-lg bg-slate-800 p-1"
        />
        <div className="min-w-0 flex-1">
          <input
            value={hex}
            onChange={(e) => setHex(e.target.value)}
            spellCheck={false}
            className="w-full rounded-lg bg-slate-800 px-3 py-2 font-mono text-sm uppercase outline-none ring-sky-500 focus:ring-2"
          />
          <p className="mt-1 text-[11px] text-slate-500">カラーピッカーかHEX入力で色を選べます</p>
        </div>
        <div className="h-14 w-14 shrink-0 rounded-lg ring-1 ring-white/20" style={{ background: rgbToHex(rgb.r, rgb.g, rgb.b) }} />
      </div>

      <div className="space-y-1.5">
        {row("HEX", rgbToHex(rgb.r, rgb.g, rgb.b).toUpperCase())}
        {row("RGB", `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`)}
        {row("HSL", `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`)}
      </div>

      <div>
        <div className="mb-1.5 text-xs text-slate-400">明暗パレット（クリックでコピー）</div>
        <div className="flex overflow-hidden rounded-lg ring-1 ring-white/15">
          {palette.map((p) => (
            <button
              key={p}
              onClick={() => { setHex(p); copy(p); }}
              className="h-12 flex-1"
              style={{ background: p }}
              title={p.toUpperCase()}
            />
          ))}
        </div>
        <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500">
          <span>{palette[0].toUpperCase()}</span>
          <span>{palette[palette.length - 1].toUpperCase()}</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-lg bg-white px-3 py-2.5" style={{ color: rgbToHex(rgb.r, rgb.g, rgb.b) }}>
          <div className="text-sm font-semibold">白背景にこの色</div>
          <div className="text-[11px] opacity-70">コントラスト比 {contrastWhite}:1</div>
        </div>
        <div className="rounded-lg bg-black px-3 py-2.5 ring-1 ring-white/15" style={{ color: rgbToHex(rgb.r, rgb.g, rgb.b) }}>
          <div className="text-sm font-semibold">黒背景にこの色</div>
          <div className="text-[11px] opacity-70">コントラスト比 {contrastBlack}:1</div>
        </div>
      </div>
      <p className="text-[11px] text-slate-600">WCAGでは通常テキストに 4.5:1 以上のコントラスト比が推奨されます。</p>
    </div>
  );
}
