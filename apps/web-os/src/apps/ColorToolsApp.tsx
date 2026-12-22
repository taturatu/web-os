import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";

import { t } from "../lib/i18n";
import "./i18n/ColorToolsApp";
import { I18nText } from "../components/I18nText";
/** Color tools: pick a color, convert HEX/RGB/HSL, build palettes, check contrast. */

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHex(r: number, g: number, b: number): string {
  return "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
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

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  return { h: Math.round(h), s: Math.round((max === 0 ? 0 : d / max) * 100), v: Math.round(max * 100) };
}

function rgbToCmyk(r: number, g: number, b: number): { c: number; m: number; y: number; k: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const k = 1 - Math.max(rn, gn, bn);
  if (k === 1) return { c: 0, m: 0, y: 0, k: 100 };
  return {
    c: Math.round(((1 - rn - k) / (1 - k)) * 100),
    m: Math.round(((1 - gn - k) / (1 - k)) * 100),
    y: Math.round(((1 - bn - k) / (1 - k)) * 100),
    k: Math.round(k * 100),
  };
}

function luminance(r: number, g: number, b: number): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrastRatio(a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }): number {
  const la = luminance(a.r, a.g, a.b);
  const lb = luminance(b.r, b.g, b.b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const NAMED: { name: string; hex: string }[] = [
  { name: "black", hex: "#000000" }, { name: "white", hex: "#ffffff" }, { name: "red", hex: "#ff0000" },
  { name: "orange", hex: "#ffa500" }, { name: "yellow", hex: "#ffff00" }, { name: "lime", hex: "#00ff00" },
  { name: "green", hex: "#008000" }, { name: "teal", hex: "#008080" }, { name: "cyan", hex: "#00ffff" },
  { name: "skyblue", hex: "#87ceeb" }, { name: "blue", hex: "#0000ff" }, { name: "navy", hex: "#000080" },
  { name: "purple", hex: "#800080" }, { name: "magenta", hex: "#ff00ff" }, { name: "pink", hex: "#ffc0cb" },
  { name: "brown", hex: "#a52a2a" }, { name: "gray", hex: "#808080" }, { name: "silver", hex: "#c0c0c0" },
  { name: "gold", hex: "#ffd700" }, { name: "salmon", hex: "#fa8072" }, { name: "khaki", hex: "#f0e68c" },
  { name: "indigo", hex: "#4b0082" }, { name: "violet", hex: "#ee82ee" }, { name: "crimson", hex: "#dc143c" },
];

// Simple color-vision deficiency simulation matrices (Machado-style approximations).
const CVD: Record<string, number[][]> = {
  protanopia: [[0.567, 0.433, 0], [0.558, 0.442, 0], [0, 0.242, 0.758]],
  deuteranopia: [[0.625, 0.375, 0], [0.7, 0.3, 0], [0, 0.3, 0.7]],
  tritanopia: [[0.95, 0.05, 0], [0, 0.433, 0.567], [0, 0.475, 0.525]],
  achromatopsia: [[0.299, 0.587, 0.114], [0.299, 0.587, 0.114], [0.299, 0.587, 0.114]],
};

function applyMatrix(rgb: { r: number; g: number; b: number }, m: number[][]): { r: number; g: number; b: number } {
  return {
    r: rgb.r * m[0][0] + rgb.g * m[0][1] + rgb.b * m[0][2],
    g: rgb.r * m[1][0] + rgb.g * m[1][1] + rgb.b * m[1][2],
    b: rgb.r * m[2][0] + rgb.g * m[2][1] + rgb.b * m[2][2],
  };
}

export default function ColorToolsApp() {
  const [hex, setHex] = useState(() => {
    try { return localStorage.getItem("webos.colortools.hex") ?? "#0ea5e9"; } catch { return "#0ea5e9"; }
  });
  const [alpha, setAlpha] = useState(100);
  const [favorites, setFavorites] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("webos.colortools.favorites") ?? "[]") as string[]; } catch { return []; }
  });
  const [history, setHistory] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("webos.colortools.history") ?? "[]") as unknown;
      return Array.isArray(saved) ? saved.filter((x): x is string => typeof x === "string" && hexToRgb(x) !== null).slice(0, 12) : [];
    } catch { return []; }
  });
  const [gradTo, setGradTo] = useState("#f59e0b");
  const [gradSteps, setGradSteps] = useState(5);
  const [pairBg, setPairBg] = useState("#ffffff");
  const [cvdKind, setCvdKind] = useState("deuteranopia");
  const [imageColors, setImageColors] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const imgRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    try { localStorage.setItem("webos.colortools.hex", hex); } catch { /* ignore */ }
  }, [hex]);
  useEffect(() => {
    try { localStorage.setItem("webos.colortools.favorites", JSON.stringify(favorites)); } catch { /* ignore */ }
  }, [favorites]);
  useEffect(() => {
    try { localStorage.setItem("webos.colortools.history", JSON.stringify(history)); } catch { /* ignore */ }
  }, [history]);
  const parsedHex = hexToRgb(hex);
  const rgb = parsedHex ?? { r: 14, g: 165, b: 233 };
  const hexValid = parsedHex !== null;
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
  const cmyk = rgbToCmyk(rgb.r, rgb.g, rgb.b);
  const currentHex = rgbToHex(rgb.r, rgb.g, rgb.b);

  const setRgb = (next: { r: number; g: number; b: number }) => {
    const h = rgbToHex(next.r, next.g, next.b);
    setHex(h);
    setHistory((hist) => [h, ...hist.filter((x) => x !== h)].slice(0, 12));
  };

  const palette = useMemo(() => {
    const steps = [-40, -25, -12, 0, 14, 28, 44];
    return steps.map((dl) => {
      const c = hslToRgb(hsl.h, hsl.s, Math.max(2, Math.min(98, hsl.l + dl)));
      return rgbToHex(c.r, c.g, c.b);
    });
  }, [hsl.h, hsl.s, hsl.l]);

  const saturationPalette = useMemo(() => {
    const steps = [15, 30, 45, 60, 75, 90, 100];
    return steps.map((s) => {
      const c = hslToRgb(hsl.h, s, hsl.l);
      return rgbToHex(c.r, c.g, c.b);
    });
  }, [hsl.h, hsl.l]);

  const harmonies = useMemo(() => {
    const mk = (dh: number, ds = 0, dl = 0) => {
      const c = hslToRgb((hsl.h + dh + 360) % 360, Math.max(0, Math.min(100, hsl.s + ds)), Math.max(2, Math.min(98, hsl.l + dl)));
      return rgbToHex(c.r, c.g, c.b);
    };
    return {
      complementary: [currentHex, mk(180)],
      analogous: [mk(-30), currentHex, mk(30)],
      triadic: [currentHex, mk(120), mk(240)],
      split: [currentHex, mk(150), mk(210)],
      tetradic: [currentHex, mk(90), mk(180), mk(270)],
      mono: [mk(0, 0, -20), currentHex, mk(0, 0, 20)],
    };
  }, [hsl, currentHex]);

  const gradient = useMemo(() => {
    const a = hexToRgb(currentHex) ?? rgb;
    const b = hexToRgb(gradTo) ?? { r: 245, g: 158, b: 11 };
    const out: string[] = [];
    for (let i = 0; i < gradSteps; i++) {
      const f = gradSteps === 1 ? 0 : i / (gradSteps - 1);
      out.push(rgbToHex(a.r + (b.r - a.r) * f, a.g + (b.g - a.g) * f, a.b + (b.b - a.b) * f));
    }
    return out;
  }, [currentHex, gradTo, gradSteps, rgb]);

  const pairBgRgb = hexToRgb(pairBg) ?? { r: 255, g: 255, b: 255 };
  const pairRatio = contrastRatio(rgb, pairBgRgb);

  const fixContrast = () => {
    // Move lightness away from the background until ratio >= 4.5 (or give up at the edge).
    const bgL = rgbToHsl(pairBgRgb.r, pairBgRgb.g, pairBgRgb.b).l;
    const dir = hsl.l >= bgL ? 1 : -1;
    for (let l = hsl.l; l >= 0 && l <= 100; l += dir * 2) {
      const c = hslToRgb(hsl.h, hsl.s, l);
      if (contrastRatio(c, pairBgRgb) >= 4.5) { setRgb(c); setNotice(t("コントラスト比4.5以上になるよう調整しました")); return; }
    }
    setNotice(t("この色相では4.5以上に調整できませんでした"));
  };

  const nearestNamed = useMemo(() => {
    let best = NAMED[0];
    let bestD = Infinity;
    for (const n of NAMED) {
      const c = hexToRgb(n.hex);
      if (!c) continue;
      const d = (c.r - rgb.r) ** 2 + (c.g - rgb.g) ** 2 + (c.b - rgb.b) ** 2;
      if (d < bestD) { bestD = d; best = n; }
    }
    return best;
  }, [rgb]);

  const cvdColor = useMemo(() => {
    const m = CVD[cvdKind];
    if (!m) return currentHex;
    const c = applyMatrix(rgb, m);
    return rgbToHex(c.r, c.g, c.b);
  }, [cvdKind, rgb, currentHex]);

  const contrastWhite = useMemo(() => (1.05 / (luminance(rgb.r, rgb.g, rgb.b) + 0.05)).toFixed(2), [rgb]);
  const contrastBlack = useMemo(() => ((luminance(rgb.r, rgb.g, rgb.b) + 0.05) / 0.05).toFixed(2), [rgb]);

  const copy = (text: string, msg?: string) => {
    const done = () => setNotice(msg ?? t("コピーしました: {text}", { "text": text.length > 40 ? `${text.slice(0, 40)}…` : text }));
    const fallback = () => {
      // Clipboard API is unavailable in some embedded/insecure contexts; fall back to a temp textarea.
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (ok) done(); else setNotice(t("コピーできませんでした"));
      } catch { setNotice(t("コピーできませんでした")); }
    };
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else {
      fallback();
    }
  };

  const randomColor = () => {
    const buf = new Uint32Array(3);
    crypto.getRandomValues(buf);
    setRgb({ r: buf[0] % 256, g: buf[1] % 256, b: buf[2] % 256 });
  };

  const pickFromScreen = async () => {
    const ED = (window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
    if (!ED) { setNotice(t("この環境ではスポイトが使えません")); return; }
    try {
      const res = await new ED().open();
      setHex(res.sRGBHex);
      setHistory((hist) => [res.sRGBHex, ...hist.filter((x) => x !== res.sRGBHex)].slice(0, 12));
    } catch { /* cancelled */ }
  };

  const extractFromImage = (file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const W = 64, H = 64;
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, W, H);
      URL.revokeObjectURL(url);
      const data = ctx.getImageData(0, 0, W, H).data;
      const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();
      let tr = 0, tg = 0, tb = 0, n = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        tr += r; tg += g; tb += b; n++;
        const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
        const cur = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
        cur.count++; cur.r += r; cur.g += g; cur.b += b;
        buckets.set(key, cur);
      }
      const top = [...buckets.values()].sort((a, b) => b.count - a.count).slice(0, 5)
        .map((bk) => rgbToHex(bk.r / bk.count, bk.g / bk.count, bk.b / bk.count));
      const avg = rgbToHex(tr / n, tg / n, tb / n);
      setImageColors([avg, ...top.filter((c) => c !== avg)]);
    };
    img.src = url;
  };

  const exportCss = () => {
    const css = `:root {\n  --color-main: ${currentHex.toUpperCase()};\n${palette.map((p, i) => `  --color-shade-${i + 1}: ${p.toUpperCase()};`).join("\n")}\n}`;
    copy(css, t("CSS変数をコピーしました"));
  };

  // Tone palette: mix the current color toward mid gray (grayish tones).
  const tonePalette = useMemo(() => {
    return [0, 20, 40, 60, 80].map((p) => {
      const f = p / 100;
      return rgbToHex(rgb.r + (128 - rgb.r) * f, rgb.g + (128 - rgb.g) * f, rgb.b + (128 - rgb.b) * f);
    });
  }, [rgb]);

  // Whole-palette color-vision simulation (the single-color CVD above
  // only previews one swatch; this applies each deficiency to the
  // full lightness palette at once).
  const cvdPalette = useMemo(() => {
    return Object.entries(CVD).map(([kind, m]) => ({
      kind,
      colors: palette.map((p) => {
        const c = hexToRgb(p) ?? rgb;
        const s = applyMatrix(c, m);
        return rgbToHex(s.r, s.g, s.b);
      }),
    }));
  }, [palette, rgb]);

  const exportAs = (fmt: "tailwind" | "scss" | "json" | "android") => {
    const names = palette.map((_, i) => `shade${i + 1}`);
    if (fmt === "tailwind") {
      copy(`colors: {\n  main: '${currentHex}',\n${palette.map((p, i) => `  ${names[i]}: '${p}',`).join("\n")}\n}`, t("Tailwind形式でコピーしました"));
    } else if (fmt === "scss") {
      copy(`$color-main: ${currentHex};\n${palette.map((p, i) => `$color-${names[i]}: ${p};`).join("\n")}`, t("SCSS形式でコピーしました"));
    } else if (fmt === "json") {
      copy(JSON.stringify({ main: currentHex, shades: Object.fromEntries(palette.map((p, i) => [names[i], p])) }, null, 2), t("JSON形式でコピーしました"));
    } else {
      copy(`<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="color_main">${currentHex}</color>\n${palette.map((p, i) => `    <color name="color_${names[i]}">${p}</color>`).join("\n")}\n</resources>`, t("Android XML形式でコピーしました"));
    }
  };

  const row = (label: string, value: string) => (
    <button
      onClick={() => copy(value)}
      className="flex w-full items-center justify-between rounded-lg bg-slate-50 dark:bg-slate-900 px-3 py-2 text-left hover:bg-slate-100 dark:bg-slate-800"
      title={t("クリックでコピー")}
    >
      <span className="text-xs text-slate-500 dark:text-slate-400">{label}</span>
      <span className="font-mono text-sm">{value}</span>
    </button>
  );

  const sliderRow = (label: string, value: number, max: number, onChange: (v: number) => void, track: string) => (
    <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
      <span className="w-8 shrink-0">{label}</span>
      <input type="range" min={0} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="min-w-0 flex-1" style={{ accentColor: track }} />
      <input
        type="number" min={0} max={max} value={value}
        onChange={(e) => onChange(Math.max(0, Math.min(max, Number(e.target.value) || 0)))}
        className="w-14 shrink-0 rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-1 text-right font-mono text-xs text-white outline-none"
      />
    </label>
  );

  const swatchRow = (colors: string[]) => (
    <div className="flex overflow-hidden rounded-lg ring-1 ring-white/15">
      {colors.map((p, i) => (
        <button key={`${p}-${i}`} onClick={() => { setHex(p); copy(p.toUpperCase()); }} className="h-10 flex-1" style={{ background: p }} title={p.toUpperCase()} />
      ))}
    </div>
  );

  const sectionCls = "rounded-2xl bg-slate-100 dark:bg-slate-900/60 p-3 ring-1 ring-white/10";
  const alphaHex = Math.round((alpha / 100) * 255).toString(16).padStart(2, "0");

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto bg-slate-950 p-4 text-slate-800 dark:text-slate-100">
      <div>
        <h1 className="text-base font-semibold">{t("カラーツール")}</h1>
        <p className="text-[11px] text-slate-500">{t("色を選ぶと、変換・パレット・配色チェックがまとめてできます")}</p>
      </div>

      <div className={sectionCls}>
        <div className="flex items-center gap-3">
          <input
            type="color"
            value={currentHex}
            onChange={(e) => setHex(e.target.value)}
            className="h-14 w-16 shrink-0 cursor-pointer rounded-lg bg-slate-100 dark:bg-slate-800 p-1"
          />
          <div className="min-w-0 flex-1">
            <input
              value={hex}
              onChange={(e) => setHex(e.target.value)}
              spellCheck={false}
              className={`w-full rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2 font-mono text-sm uppercase outline-none ring-2 ${hexValid ? "ring-transparent focus:ring-sky-500" : "ring-red-500"}`}
            />
            <p className="mt-1 text-[11px] text-slate-500">
              {hexValid ? t("カラーピッカーかHEX入力で色を選べます") : t("HEXの形式が正しくありません（例: #0ea5e9）")}
            </p>
          </div>
          <div className="h-14 w-14 shrink-0 rounded-lg ring-1 ring-white/20" style={{ background: currentHex, opacity: alpha / 100 }} />
        </div>
        <div className="mt-3 flex flex-col gap-2">
          {sliderRow("R", rgb.r, 255, (v) => setRgb({ ...rgb, r: v }), "#ef4444")}
          {sliderRow("G", rgb.g, 255, (v) => setRgb({ ...rgb, g: v }), "#22c55e")}
          {sliderRow("B", rgb.b, 255, (v) => setRgb({ ...rgb, b: v }), "#3b82f6")}
        </div>
        <div className="mt-2 flex flex-col gap-2">
          {sliderRow("H", hsl.h, 360, (v) => { const c = hslToRgb(v, hsl.s, hsl.l); setRgb(c); }, "#f59e0b")}
          {sliderRow("S", hsl.s, 100, (v) => { const c = hslToRgb(hsl.h, v, hsl.l); setRgb(c); }, "#f59e0b")}
          {sliderRow("L", hsl.l, 100, (v) => { const c = hslToRgb(hsl.h, hsl.s, v); setRgb(c); }, "#f59e0b")}
          {sliderRow("A", alpha, 100, (v) => setAlpha(v), "#94a3b8")}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={randomColor} className="rounded-full bg-white/10 px-3.5 py-1.5 text-xs hover:bg-white/20">{<I18nText jp={"ランダムな色"} />}</button>
          <button onClick={() => void pickFromScreen()} className="rounded-full bg-white/10 px-3.5 py-1.5 text-xs hover:bg-white/20">{t("画面からスポイト")}</button>
          <button onClick={() => imgRef.current?.click()} className="rounded-full bg-white/10 px-3.5 py-1.5 text-xs hover:bg-white/20">{t("画像から色を抽出")}</button>
          <input ref={imgRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) extractFromImage(f); e.target.value = ""; }} />
        </div>
        {imageColors.length > 0 && (
          <div className="mt-2">
            <div className="mb-1 text-[11px] text-slate-500">{t("抽出した色（先頭は平均色）")}</div>
            {swatchRow(imageColors)}
          </div>
        )}
        {notice && <p className="mt-2 text-xs text-emerald-300">{notice}</p>}
      </div>

      <div className="space-y-1.5">
        {row("HEX", currentHex.toUpperCase())}
        {row("HEX8", `${currentHex.toUpperCase()}${alphaHex.toUpperCase()}`)}
        {row("RGB", `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`)}
        {row("RGBA", `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${(alpha / 100).toFixed(2)})`)}
        {row("HSL", `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`)}
        {row("HSV", `hsv(${hsv.h}, ${hsv.s}%, ${hsv.v}%)`)}
        {row("CMYK", `cmyk(${cmyk.c}%, ${cmyk.m}%, ${cmyk.y}%, ${cmyk.k}%)`)}
        {row(t("近い色の名前"), nearestNamed.name)}
      </div>

      <div className={sectionCls}>
        <div className="mb-1.5 flex items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("お気に入りの色")}</span>
          <button
            onClick={() => setFavorites((f) => [currentHex, ...f.filter((x) => x !== currentHex)].slice(0, 12))}
            className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] hover:bg-white/20"
          >
            {<I18nText jp={"現在の色を追加"} />}</button>
        </div>
        {favorites.length === 0 ? (
          <p className="text-[11px] text-slate-600">{t("まだありません。よく使う色を登録しておけます。")}</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {favorites.map((f) => (
              <span key={f} className="flex items-center overflow-hidden rounded-lg ring-1 ring-white/15">
                <button onClick={() => setHex(f)} className="flex items-center gap-1.5 py-1 pr-2 pl-1" title={f.toUpperCase()}>
                  <span className="h-5 w-5 rounded" style={{ background: f }} />
                  <span className="font-mono text-[11px]">{f.toUpperCase()}</span>
                </button>
                <button
                  onClick={() => setFavorites((x) => x.filter((y) => y !== f))}
                  className="px-1.5 text-slate-500 hover:text-red-300"
                  aria-label={t("{f} をお気に入りから削除", { "f": f })}
                >
                  <LucideGlyph name="x" size={14} />
                </button>
              </span>
            ))}
          </div>
        )}
        {history.length > 0 && (
          <div className="mt-3">
            <div className="mb-1 flex items-center gap-2">
              <span className="text-[11px] text-slate-500">{t("最近使った色")}</span>
              <button
                onClick={() => setHistory([])}
                className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] hover:bg-white/20"
              >
                {t("履歴をクリア")}</button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {history.map((h) => (
                <button key={h} onClick={() => setHex(h)} className="h-7 w-7 rounded-md ring-1 ring-white/20" style={{ background: h }} title={h.toUpperCase()} />
              ))}
            </div>
          </div>
        )}
      </div>

      <div className={sectionCls}>
        <div className="mb-1.5 text-xs text-slate-500 dark:text-slate-400">{t("明暗パレット（クリックでコピー）")}</div>
        {swatchRow(palette)}
        <div className="mt-2 mb-1.5 text-xs text-slate-500 dark:text-slate-400">{t("彩度パレット")}</div>
        {swatchRow(saturationPalette)}
        <div className="mt-2 mb-1.5 text-xs text-slate-500 dark:text-slate-400">{t("トーン（グレイッシュ）")}</div>
        {swatchRow(tonePalette)}
        <button onClick={exportCss} className="mt-3 rounded-full bg-white/10 px-3.5 py-1.5 text-xs hover:bg-white/20">{t("パレットをCSS変数でコピー")}</button>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-slate-500">{t("書き出し形式")}</span>
          <button onClick={() => exportAs("tailwind")} className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] hover:bg-white/20">Tailwind</button>
          <button onClick={() => exportAs("scss")} className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] hover:bg-white/20">SCSS</button>
          <button onClick={() => exportAs("json")} className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] hover:bg-white/20">JSON</button>
          <button onClick={() => exportAs("android")} className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] hover:bg-white/20">Android XML</button>
        </div>
      </div>

      <div className={sectionCls}>
        <div className="mb-2 text-xs text-slate-500 dark:text-slate-400">{t("配色パターン")}</div>
        <div className="flex flex-col gap-2.5">
          {([
            ["complementary", t("補色")],
            ["analogous", t("類似色")],
            ["triadic", t("三色配色")],
            ["split", t("分裂補色")],
            ["tetradic", t("四色配色")],
            ["mono", t("単色（明暗）")],
          ] as const).map(([key, label]) => (
            <div key={key}>
              <div className="mb-1 text-[11px] text-slate-500">{label}</div>
              {swatchRow(harmonies[key])}
            </div>
          ))}
        </div>
      </div>

      <div className={sectionCls}>
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>{t("グラデーション")}</span>
          <input type="color" value={gradTo} onChange={(e) => setGradTo(e.target.value)} className="h-8 w-12 cursor-pointer rounded-md bg-slate-100 dark:bg-slate-800 p-0.5" />
          <label className="flex items-center gap-1.5">
            {t("段数")}
            <select value={gradSteps} onChange={(e) => setGradSteps(Number(e.target.value))} className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm text-white outline-none">
              {[3, 5, 7, 9].map((n) => (<option key={n} value={n}>{n}</option>))}
            </select>
          </label>
          <button
            onClick={() => copy(`background: linear-gradient(90deg, ${gradient.join(", ")});`, t("グラデーションCSSをコピーしました"))}
            className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-white/20"
          >
            {t("CSSをコピー")}</button>
        </div>
        <div className="h-12 rounded-lg ring-1 ring-white/15" style={{ background: `linear-gradient(90deg, ${gradient.join(", ")})` }} />
        <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500">
          <span>{currentHex.toUpperCase()}</span>
          <span>{gradTo.toUpperCase()}</span>
        </div>
      </div>

      <div className={sectionCls}>
        <div className="mb-2 text-xs text-slate-500 dark:text-slate-400">{t("文字色と背景色のコントラスト")}</div>
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>{t("背景色")}</span>
          <input type="color" value={pairBg} onChange={(e) => setPairBg(e.target.value)} className="h-8 w-12 cursor-pointer rounded-md bg-slate-100 dark:bg-slate-800 p-0.5" />
          <input value={pairBg} onChange={(e) => setPairBg(e.target.value)} className="w-24 rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-1 font-mono text-xs uppercase text-white outline-none" spellCheck={false} />
          <button onClick={fixContrast} className="rounded-full bg-sky-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-sky-500">{t("読みやすく自動調整")}</button>
        </div>
        <div className="rounded-lg px-3 py-3 text-center" style={{ background: pairBg, color: currentHex }}>
          <div className="text-sm font-semibold">{t("サンプルテキスト")}</div>
          <div className="text-[11px] opacity-80">{t("コントラスト比")} {pairRatio.toFixed(2)}:1</div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
          <span className={`rounded-full px-2.5 py-1 ${pairRatio >= 4.5 ? "bg-emerald-600/30 text-emerald-200" : "bg-red-600/30 text-red-200"}`}>AA {t("通常文字")} {pairRatio >= 4.5 ? "✓" : "✗"}</span>
          <span className={`rounded-full px-2.5 py-1 ${pairRatio >= 3 ? "bg-emerald-600/30 text-emerald-200" : "bg-red-600/30 text-red-200"}`}>AA {t("大きな文字")} {pairRatio >= 3 ? "✓" : "✗"}</span>
          <span className={`rounded-full px-2.5 py-1 ${pairRatio >= 7 ? "bg-emerald-600/30 text-emerald-200" : "bg-red-600/30 text-red-200"}`}>AAA {t("通常文字")} {pairRatio >= 7 ? "✓" : "✗"}</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-xl bg-white px-3 py-2.5" style={{ color: currentHex }}>
          <div className="text-sm font-semibold">{t("白背景にこの色")}</div>
          <div className="text-[11px] opacity-70">{t("コントラスト比")}{contrastWhite}:1</div>
        </div>
        <div className="rounded-xl bg-black px-3 py-2.5 ring-1 ring-white/15" style={{ color: currentHex }}>
          <div className="text-sm font-semibold">{t("黒背景にこの色")}</div>
          <div className="text-[11px] opacity-70">{t("コントラスト比")}{contrastBlack}:1</div>
        </div>
      </div>

      <div className={sectionCls}>
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>{t("色覚シミュレーション")}</span>
          <select value={cvdKind} onChange={(e) => setCvdKind(e.target.value)} className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm text-white outline-none">
            <option value="protanopia">{t("1型（赤）")}</option>
            <option value="deuteranopia">{t("2型（緑）")}</option>
            <option value="tritanopia">{t("3型（青）")}</option>
            <option value="achromatopsia">{t("全色覚")}</option>
          </select>
        </div>
        <div className="flex items-center gap-3">
          <div className="h-12 flex-1 rounded-lg ring-1 ring-white/15" style={{ background: currentHex }} />
          <span className="text-slate-500">→</span>
          <button onClick={() => copy(cvdColor.toUpperCase())} className="h-12 flex-1 rounded-lg ring-1 ring-white/15" style={{ background: cvdColor }} title={cvdColor.toUpperCase()} />
        </div>
        <p className="mt-1 text-[11px] text-slate-500">{t("右がシミュレーション後の見え方です")}</p>
        <div className="mt-3">
          <div className="mb-1.5 text-[11px] text-slate-500">{t("パレット全体の色覚シミュレーション")}</div>
          <div className="flex flex-col gap-2">
            {cvdPalette.map(({ kind, colors }) => (
              <div key={kind}>
                <div className="mb-1 text-[11px] text-slate-500">{kind === "protanopia" ? t("1型（赤）") : kind === "deuteranopia" ? t("2型（緑）") : kind === "tritanopia" ? t("3型（青）") : t("全色覚")}</div>
                {swatchRow(colors)}
              </div>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">{t("明暗パレットが各色覚でどう見えるかを表示します")}</p>
        </div>
      </div>

      <p className="text-[11px] text-slate-600">{t("WCAGでは通常テキストに 4.5:1 以上のコントラスト比が推奨されます。")}</p>
    </div>
  );
}
