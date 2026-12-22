import { useMemo, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";

import { t } from "../lib/i18n";
import { useWindowManager } from "../wm/WindowManager";
import { appById, appTitle } from "./registry";
import "./i18n/UnitConverterApp";
import "../lib/i18n/wave6";
/** Unit converter: length / weight / temperature / speed / area / volume / data / pressure / energy / time / angle + custom units. */

interface UnitDef {
  id: string;
  label: string;
  /** Multiply a value in this unit by `toBase` to get the category base unit. */
  toBase: number;
  custom?: boolean;
}

interface Category {
  id: string;
  label: string;
  units: UnitDef[];
  convert?: (value: number, from: string, to: string) => number;
  /** Wave 6 hub additions (radix / colour codes): conversions that
   *  are text-in / text-out and cannot ride the numeric flow. */
  textConvert?: (input: string, from: string, to: string) => string | null;
}

/* ---- Wave 6: radix conversion (BigInt, so long hex stays exact) ---- */
function parseBigIntBase(s: string, base: number): bigint | null {
  const digits = "0123456789abcdefghijklmnopqrstuvwxyz";
  let str = s.trim().toLowerCase();
  if (!str) return null;
  let neg = false;
  if (str.startsWith("-")) { neg = true; str = str.slice(1); }
  if (!str) return null;
  let n = 0n;
  for (const ch of str) {
    const v = digits.indexOf(ch);
    if (v < 0 || v >= base) return null;
    n = n * BigInt(base) + BigInt(v);
  }
  return neg ? -n : n;
}
function radixConvert(input: string, from: string, to: string): string | null {
  const n = parseBigIntBase(input, Number(from));
  if (n === null) return null;
  const out = n.toString(Number(to));
  return Number(to) === 16 ? out.toUpperCase() : out;
}

/* ---- Wave 6: colour-code conversion (HEX / RGB / HSL) ---- */
function parseColor(input: string, from: string): [number, number, number] | null {
  const s = input.trim();
  if (from === "hex") {
    const m = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(s);
    if (!m) return null;
    let h = m[1];
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  if (from === "rgb") {
    const m = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(s) ?? /^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})$/.exec(s);
    if (!m) return null;
    const rgb: [number, number, number] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return rgb.every((v) => v <= 255) ? rgb : null;
  }
  const m = /^hsl\(\s*(\d{1,3})\s*,\s*(\d{1,3})%\s*,\s*(\d{1,3})%\s*\)$/i.exec(s) ?? /^(\d{1,3})\s*,\s*(\d{1,3})%?\s*,\s*(\d{1,3})%?$/ .exec(s);
  if (!m) return null;
  const h = Number(m[1]) % 360, sat = Number(m[2]) / 100, li = Number(m[3]) / 100;
  if (sat > 1 || li > 1) return null;
  const c = (1 - Math.abs(2 * li - 1)) * sat;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const mm = li - c / 2;
  const seg = Math.floor(h / 60) % 6;
  const base: [number, number, number] =
    seg === 0 ? [c, x, 0] : seg === 1 ? [x, c, 0] : seg === 2 ? [0, c, x] : seg === 3 ? [0, x, c] : seg === 4 ? [x, 0, c] : [c, 0, x];
  return [Math.round((base[0] + mm) * 255), Math.round((base[1] + mm) * 255), Math.round((base[2] + mm) * 255)];
}
function colorConvert(input: string, from: string, to: string): string | null {
  const rgb = parseColor(input, from);
  if (!rgb) return null;
  const [r, g, b] = rgb;
  if (to === "hex") return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  if (to === "rgb") return `rgb(${r}, ${g}, ${b})`;
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const li = (max + min) / 2;
  const d = max - min;
  const sat = d === 0 ? 0 : li > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  return `hsl(${Math.round(h)}, ${Math.round(sat * 100)}%, ${Math.round(li * 100)}%)`;
}

interface HistoryEntry {
  id: number;
  catId: string;
  from: string;
  to: string;
  input: string;
  result: string;
}

interface FavoriteEntry {
  id: number;
  catId: string;
  from: string;
  to: string;
}

interface CustomUnit {
  id: string;
  catId: string;
  label: string;
  toBase: number;
}

const BASE_CATEGORIES: Category[] = [
  {
    id: "length",
    label: "長さ",
    units: [
      { id: "mm", label: "ミリメートル (mm)", toBase: 0.001 },
      { id: "cm", label: "センチメートル (cm)", toBase: 0.01 },
      { id: "m", label: "メートル (m)", toBase: 1 },
      { id: "km", label: "キロメートル (km)", toBase: 1000 },
      { id: "in", label: "インチ (in)", toBase: 0.0254 },
      { id: "ft", label: "フィート (ft)", toBase: 0.3048 },
      { id: "yd", label: "ヤード (yd)", toBase: 0.9144 },
      { id: "mi", label: "マイル (mi)", toBase: 1609.344 },
    ],
  },
  {
    id: "weight",
    label: "重さ",
    units: [
      { id: "mg", label: "ミリグラム (mg)", toBase: 0.001 },
      { id: "g", label: "グラム (g)", toBase: 1 },
      { id: "kg", label: "キログラム (kg)", toBase: 1000 },
      { id: "t", label: "トン (t)", toBase: 1_000_000 },
      { id: "oz", label: "オンス (oz)", toBase: 28.349523125 },
      { id: "lb", label: "ポンド (lb)", toBase: 453.59237 },
    ],
  },
  {
    id: "temperature",
    label: "温度",
    units: [
      { id: "c", label: "摂氏 (°C)", toBase: 1 },
      { id: "f", label: "華氏 (°F)", toBase: 1 },
      { id: "k", label: "ケルビン (K)", toBase: 1 },
    ],
    convert: (v, from, to) => {
      const c = from === "c" ? v : from === "f" ? ((v - 32) * 5) / 9 : v - 273.15;
      return to === "c" ? c : to === "f" ? (c * 9) / 5 + 32 : c + 273.15;
    },
  },
  {
    id: "speed",
    label: "速さ",
    units: [
      { id: "ms", label: "メートル毎秒 (m/s)", toBase: 1 },
      { id: "kmh", label: "キロメートル毎時 (km/h)", toBase: 1 / 3.6 },
      { id: "mph", label: "マイル毎時 (mph)", toBase: 0.44704 },
      { id: "kn", label: "ノット (kn)", toBase: 0.514444 },
    ],
  },
  {
    id: "area",
    label: "面積",
    units: [
      { id: "m2", label: "平方メートル (㎡)", toBase: 1 },
      { id: "tsubo", label: "坪", toBase: 3.305785 },
      { id: "a", label: "アール (a)", toBase: 100 },
      { id: "ha", label: "ヘクタール (ha)", toBase: 10000 },
      { id: "km2", label: "平方キロメートル (㎢)", toBase: 1_000_000 },
      { id: "ft2", label: "平方フィート (ft²)", toBase: 0.09290304 },
      { id: "acre", label: "エーカー (acre)", toBase: 4046.8564224 },
    ],
  },
  {
    id: "volume",
    label: "体積",
    units: [
      { id: "ml", label: "ミリリットル (mL)", toBase: 0.001 },
      { id: "l", label: "リットル (L)", toBase: 1 },
      { id: "go", label: "合", toBase: 0.18039 },
      { id: "sho", label: "升", toBase: 1.8039 },
      { id: "m3", label: "立方メートル (㎥)", toBase: 1000 },
      { id: "gal", label: "ガロン (US gal)", toBase: 3.785411784 },
      { id: "cup", label: "カップ (200mL)", toBase: 0.2 },
    ],
  },
  {
    id: "data",
    label: "データ量",
    units: [
      { id: "b", label: "バイト (B)", toBase: 1 },
      { id: "kb", label: "キロバイト (KB)", toBase: 1024 },
      { id: "mb", label: "メガバイト (MB)", toBase: 1024 ** 2 },
      { id: "gb", label: "ギガバイト (GB)", toBase: 1024 ** 3 },
      { id: "tb", label: "テラバイト (TB)", toBase: 1024 ** 4 },
      { id: "kib", label: "キロビット (Kbit)", toBase: 1024 / 8 },
      { id: "mbit", label: "メガビット (Mbit)", toBase: 1024 ** 2 / 8 },
    ],
  },
  {
    id: "pressure",
    label: "圧力",
    units: [
      { id: "pa", label: "パスカル (Pa)", toBase: 1 },
      { id: "hpa", label: "ヘクトパスカル (hPa)", toBase: 100 },
      { id: "kpa", label: "キロパスカル (kPa)", toBase: 1000 },
      { id: "bar", label: "バール (bar)", toBase: 100000 },
      { id: "atm", label: "気圧 (atm)", toBase: 101325 },
      { id: "mmhg", label: "水銀柱ミリメートル (mmHg)", toBase: 133.322387415 },
    ],
  },
  {
    id: "energy",
    label: "エネルギー",
    units: [
      { id: "j", label: "ジュール (J)", toBase: 1 },
      { id: "kj", label: "キロジュール (kJ)", toBase: 1000 },
      { id: "cal", label: "カロリー (cal)", toBase: 4.184 },
      { id: "kcal", label: "キロカロリー (kcal)", toBase: 4184 },
      { id: "kwh", label: "キロワット時 (kWh)", toBase: 3_600_000 },
      { id: "ev", label: "電子ボルト (eV)", toBase: 1.602176634e-19 },
    ],
  },
  {
    id: "time",
    label: "時間",
    units: [
      { id: "ms", label: "ミリ秒 (ms)", toBase: 0.001 },
      { id: "s", label: "秒 (s)", toBase: 1 },
      { id: "min", label: "分 (min)", toBase: 60 },
      { id: "h", label: "時間 (h)", toBase: 3600 },
      { id: "day", label: "日 (d)", toBase: 86400 },
      { id: "week", label: "週 (week)", toBase: 604800 },
      { id: "year", label: "年 (year)", toBase: 31557600 },
    ],
  },
  {
    id: "angle",
    label: "角度",
    units: [
      { id: "deg", label: "度 (°)", toBase: 1 },
      { id: "rad", label: "ラジアン (rad)", toBase: 180 / Math.PI },
      { id: "grad", label: "グラード (grad)", toBase: 0.9 },
      { id: "rev", label: "回転 (rev)", toBase: 360 },
    ],
  },
  {
    id: "force",
    label: "力",
    units: [
      { id: "n", label: "ニュートン (N)", toBase: 1 },
      { id: "kn", label: "キロニュートン (kN)", toBase: 1000 },
      { id: "kgf", label: "キログラム重 (kgf)", toBase: 9.80665 },
      { id: "lbf", label: "ポンド重 (lbf)", toBase: 4.4482216152605 },
      { id: "dyn", label: "ダイン (dyn)", toBase: 1e-5 },
    ],
  },
  {
    id: "power",
    label: "仕事率",
    units: [
      { id: "w", label: "ワット (W)", toBase: 1 },
      { id: "kw", label: "キロワット (kW)", toBase: 1000 },
      { id: "hp", label: "馬力 (hp)", toBase: 745.699872 },
      { id: "ps", label: "仏馬力 (PS)", toBase: 735.49875 },
      { id: "btuh", label: "BTU毎時 (BTU/h)", toBase: 0.29307107 },
    ],
  },
  {
    id: "torque",
    label: "トルク",
    units: [
      { id: "nm", label: "ニュートンメートル (N·m)", toBase: 1 },
      { id: "kgfm", label: "キログラムメートル (kgf·m)", toBase: 9.80665 },
      { id: "lbfft", label: "ポンドフィート (lbf·ft)", toBase: 1.3558179483314004 },
      { id: "lbfin", label: "ポンドインチ (lbf·in)", toBase: 0.1129848290276167 },
    ],
  },
  {
    id: "fuel",
    label: "燃費",
    units: [
      { id: "kml", label: "キロメートル毎リットル (km/L)", toBase: 1 },
      { id: "l100", label: "100キロメートルあたりリットル (L/100km)", toBase: 1 },
      { id: "mpgus", label: "マイル毎ガロン (US mpg)", toBase: 1 },
      { id: "mpguk", label: "マイル毎ガロン (UK mpg)", toBase: 1 },
    ],
    // Fuel economy is reciprocal for L/100km, so convert via km/L.
    convert: (v, from, to) => {
      const toKml = (x: number, u: string) =>
        u === "kml" ? x : u === "l100" ? 100 / x : u === "mpgus" ? x * 0.425143707 : x * 0.354006;
      const fromKml = (x: number, u: string) =>
        u === "kml" ? x : u === "l100" ? 100 / x : u === "mpgus" ? x / 0.425143707 : x / 0.354006;
      return fromKml(toKml(v, from), to);
    },
  },
  {
    id: "radix",
    label: "進数",
    units: [
      { id: "2", label: "2進数 (bin)", toBase: 2 },
      { id: "8", label: "8進数 (oct)", toBase: 8 },
      { id: "10", label: "10進数 (dec)", toBase: 10 },
      { id: "16", label: "16進数 (hex)", toBase: 16 },
    ],
    textConvert: radixConvert,
  },
  {
    id: "color",
    label: "色コード",
    units: [
      { id: "hex", label: "HEX (#RRGGBB)", toBase: 1 },
      { id: "rgb", label: "RGB (r, g, b)", toBase: 1 },
      { id: "hsl", label: "HSL (h, s%, l%)", toBase: 1 },
    ],
    textConvert: colorConvert,
  },
];

interface Preset {
  label: string;
  catId: string;
  from: string;
  to: string;
  value: string;
}

const PRESETS: Preset[] = [
  { label: "身長 170cm", catId: "length", from: "cm", to: "ft", value: "170" },
  { label: "体重 65kg", catId: "weight", from: "kg", to: "lb", value: "65" },
  { label: "気温 25℃", catId: "temperature", from: "c", to: "f", value: "25" },
  { label: "車の速さ 100km/h", catId: "speed", from: "kmh", to: "mph", value: "100" },
  { label: "牛乳 500mL", catId: "volume", from: "ml", to: "cup", value: "500" },
  { label: "ファイル 2GB", catId: "data", from: "gb", to: "mb", value: "2" },
  { label: "土地 10坪", catId: "area", from: "tsubo", to: "m2", value: "10" },
  { label: "東京〜大阪 約500km", catId: "length", from: "km", to: "mi", value: "500" },
  { label: "車 150PS", catId: "power", from: "ps", to: "kw", value: "150" },
  { label: "握力 50kgf", catId: "force", from: "kgf", to: "n", value: "50" },
];

const STORAGE_KEY = "webos.unitconverter.v1";

function fmt(n: number, decimals = -1): string {
  if (!Number.isFinite(n)) return "—";
  if (n !== 0 && (Math.abs(n) >= 1e12 || Math.abs(n) < 1e-6)) return n.toExponential(6);
  if (decimals >= 0) return n.toFixed(decimals);
  return String(Math.round(n * 1e10) / 1e10);
}

function convertVal(cat: Category, v: number, from: string, to: string): number | null {
  if (cat.convert) return cat.convert(v, from, to);
  const fu = cat.units.find((u) => u.id === from);
  const tu = cat.units.find((u) => u.id === to);
  if (!fu || !tu) return null;
  return (v * fu.toBase) / tu.toBase;
}

interface SavedState {
  catId?: string;
  from?: string;
  to?: string;
  input?: string;
  decimals?: number;
  history?: HistoryEntry[];
  favorites?: FavoriteEntry[];
  customUnits?: CustomUnit[];
}

export default function UnitConverterApp() {
  const wm = useWindowManager();
  const openTool = (id: string) => {
    const app = appById(id);
    wm.openWindow(app.id, appTitle(app), app.icon);
  };
  const [savedState] = useState<SavedState>(() => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") as SavedState; } catch { return {}; }
  });
  const [catId, setCatId] = useState(savedState.catId || "length");
  const [from, setFrom] = useState(savedState.from || "m");
  const [to, setTo] = useState(savedState.to || "cm");
  const [input, setInput] = useState(savedState.input || "1");
  const [decimals, setDecimals] = useState(typeof savedState.decimals === "number" ? savedState.decimals : -1);
  const [history, setHistory] = useState<HistoryEntry[]>(Array.isArray(savedState.history) ? savedState.history : []);
  const [favorites, setFavorites] = useState<FavoriteEntry[]>(Array.isArray(savedState.favorites) ? savedState.favorites : []);
  const [customUnits, setCustomUnits] = useState<CustomUnit[]>(Array.isArray(savedState.customUnits) ? savedState.customUnits : []);
  const [query, setQuery] = useState("");
  const [customName, setCustomName] = useState("");
  const [customFactor, setCustomFactor] = useState("");
  const [notice, setNotice] = useState("");

  const categories = useMemo<Category[]>(
    () =>
      BASE_CATEGORIES.map((c) => ({
        ...c,
        units: [
          ...c.units,
          ...customUnits
            .filter((u) => u.catId === c.id)
            .map((u) => ({ id: u.id, label: u.label, toBase: u.toBase, custom: true })),
        ],
      })),
    [customUnits],
  );

  const cat = categories.find((c) => c.id === catId) ?? categories[0];
  const effFrom = cat.units.some((u) => u.id === from) ? from : cat.units[0].id;
  const effTo = cat.units.some((u) => u.id === to) ? to : cat.units[Math.min(1, cat.units.length - 1)].id;
  const fromUnit = cat.units.find((u) => u.id === effFrom);
  const toUnit = cat.units.find((u) => u.id === effTo);

  const persist = (patch: Partial<SavedState>) => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ catId, from: effFrom, to: effTo, input, decimals, history, favorites, customUnits, ...patch }),
      );
    } catch { /* ignore */ }
  };

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 1800);
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      flash(t("コピーしました"));
    } catch {
      flash(t("コピーできませんでした"));
    }
  };

  const num = parseFloat(input);
  const result = Number.isNaN(num) ? null : convertVal(cat, num, effFrom, effTo);
  const reverse = Number.isNaN(num) ? null : convertVal(cat, num, effTo, effFrom);
  const rate = cat.convert ? null : convertVal(cat, 1, effFrom, effTo);
  // Wave 6 text categories (radix / colour): string in, string out.
  const textResult = cat.textConvert ? cat.textConvert(input, effFrom, effTo) : null;
  const resultText = cat.textConvert ? textResult : result === null ? null : fmt(result, decimals);

  const pickCategory = (id: string) => {
    const c = categories.find((x) => x.id === id) ?? categories[0];
    const nf = c.units[0].id;
    const nt = c.units[Math.min(1, c.units.length - 1)].id;
    setCatId(id);
    setFrom(nf);
    setTo(nt);
    persist({ catId: id, from: nf, to: nt });
  };

  const applyCombo = (cId: string, f: string, tt: string, value?: string) => {
    setCatId(cId);
    setFrom(f);
    setTo(tt);
    if (value !== undefined) setInput(value);
    persist({ catId: cId, from: f, to: tt, ...(value !== undefined ? { input: value } : {}) });
  };

  const isFav = favorites.some((f) => f.catId === catId && f.from === effFrom && f.to === effTo);
  const toggleFavorite = () => {
    if (isFav) {
      const next = favorites.filter((f) => !(f.catId === catId && f.from === effFrom && f.to === effTo));
      setFavorites(next);
      persist({ favorites: next });
    } else {
      const next = [{ id: Date.now(), catId, from: effFrom, to: effTo }, ...favorites].slice(0, 20);
      setFavorites(next);
      persist({ favorites: next });
    }
  };

  const recordHistory = () => {
    if (resultText === null) return;
    const entry: HistoryEntry = {
      id: Date.now(),
      catId,
      from: effFrom,
      to: effTo,
      input,
      result: resultText,
    };
    const next = [entry, ...history.filter((h) => !(h.catId === entry.catId && h.from === entry.from && h.to === entry.to && h.input === entry.input))].slice(0, 30);
    setHistory(next);
    persist({ history: next });
    flash(t("保存しました"));
  };

  const adjust = (fn: (v: number) => number) => {
    const v = parseFloat(input);
    if (Number.isNaN(v)) return;
    const next = String(Math.round(fn(v) * 1e10) / 1e10);
    setInput(next);
    persist({ input: next });
  };

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const out: { cat: Category; unit: UnitDef }[] = [];
    for (const c of categories) {
      for (const u of c.units) {
        if (u.label.toLowerCase().includes(q) || t(u.label).toLowerCase().includes(q) || u.id.toLowerCase().includes(q)) out.push({ cat: c, unit: u });
      }
    }
    return out.slice(0, 12);
  }, [query, categories]);

  const addCustomUnit = () => {
    const name = customName.trim();
    const factor = parseFloat(customFactor);
    if (!name || Number.isNaN(factor) || factor <= 0 || cat.convert || cat.textConvert) return;
    const unit: CustomUnit = { id: `custom-${Date.now()}`, catId, label: name, toBase: factor };
    const next = [...customUnits, unit];
    setCustomUnits(next);
    persist({ customUnits: next });
    setCustomName("");
    setCustomFactor("");
    flash(t("保存しました"));
  };

  const removeCustomUnit = (id: string) => {
    const next = customUnits.filter((u) => u.id !== id);
    setCustomUnits(next);
    persist({ customUnits: next });
  };

  // Data labels hold the Japanese source key; translate at render time
  // (module-scope t() would freeze the language at import).
  const unitLabel = (cId: string, unitId: string) => {
    const l = categories.find((c) => c.id === cId)?.units.find((u) => u.id === unitId)?.label;
    return l ? t(l) : unitId;
  };
  const catLabel = (cId: string) => {
    const l = categories.find((c) => c.id === cId)?.label;
    return l ? t(l) : cId;
  };

  const selectCls =
    "w-full rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2.5 text-sm outline-none ring-sky-500 focus:ring-2";
  const sectionCls = "rounded-2xl bg-slate-50 dark:bg-slate-900 p-4";
  const sectionTitleCls = "mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400";
  const chipBtn =
    "rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20";

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto bg-slate-950 p-4 text-slate-800 dark:text-slate-100">
      {/* Wave 6 hub: deep tools for the two text categories live in
          their own apps — link out instead of duplicating them. */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("関連ツール")}</span>
        <button onClick={() => openTool("mathtools")} className={chipBtn}>{t("進数変換を開く")}</button>
        <button onClick={() => openTool("colortools")} className={chipBtn}>{t("カラーツールを開く")}</button>
      </div>

      {/* Category chips */}
      <div className="flex flex-wrap gap-1.5">
        {categories.map((c) => (
          <button
            key={c.id}
            onClick={() => pickCategory(c.id)}
            className={`rounded-2xl px-3.5 py-2 text-sm ${
              c.id === catId ? "bg-sky-600 font-semibold text-white" : "bg-white/10 hover:bg-white/20"
            }`}
          >
            {t(c.label)}
            <span className="ml-1.5 text-[10px] opacity-70">{c.units.length}</span>
          </button>
        ))}
      </div>

      {/* Hero result */}
      <div className="rounded-3xl border border-sky-400/20 bg-gradient-to-br from-sky-600/25 via-slate-900 to-slate-900 p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-sky-300">{t("結果")}</div>
          <div className="flex gap-1.5">
            <button onClick={() => resultText !== null && copyText(`${resultText} ${toUnit ? t(toUnit.label) : ""}`)} className={chipBtn}>
              {t("結果をコピー")}
            </button>
            <button
              onClick={() => {
                if (resultText === null) return;
                // Chain: feed the result back in as the new input, with the
                // old target unit becoming the new source unit.
                setInput(resultText);
                setFrom(effTo);
                persist({ input: resultText, from: effTo });
                flash(t("結果を入力にセットしました"));
              }}
              className={chipBtn}
            >
              {t("結果を入力にする")}
            </button>
            <button onClick={recordHistory} className={chipBtn}>{t("履歴に記録")}</button>
            <button
              onClick={toggleFavorite}
              className={`rounded-full px-3 py-1.5 text-xs ${isFav ? "bg-amber-400 font-semibold text-slate-900" : "bg-white/10 hover:bg-white/20"}`}
              title={t("お気に入りに追加")}
            >
              <LucideGlyph name="star" size={14} color={isFav ? "#f59e0b" : "#94a3b8"} />
            </button>
          </div>
        </div>
        <div className="mt-2 break-all text-4xl font-bold tabular-nums sm:text-5xl">
          {resultText === null ? "—" : resultText}
          <span className="ml-2 text-base font-normal text-slate-600 dark:text-slate-300">{toUnit ? t(toUnit.label) : ""}</span>
        </div>
        <div className="mt-2 text-sm text-slate-600 dark:text-slate-300 tabular-nums">
          {input || "—"} {fromUnit ? t(fromUnit.label) : ""} → {resultText === null ? "—" : resultText} {toUnit ? t(toUnit.label) : ""}
        </div>
        {!cat.textConvert && reverse !== null && (
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {t("逆方向")}: {input || "—"} {toUnit ? t(toUnit.label) : ""} = {fmt(reverse, decimals)} {fromUnit ? t(fromUnit.label) : ""}
          </div>
        )}
        {!cat.textConvert && rate !== null && (
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {t("換算レート")}: 1 {fromUnit ? t(fromUnit.label) : ""} = {fmt(rate, decimals)} {toUnit ? t(toUnit.label) : ""}
          </div>
        )}
        {notice && <div className="mt-2 text-xs font-semibold text-emerald-300">{notice}</div>}
      </div>

      {/* Input + quick adjust */}
      <div className={sectionCls}>
        <span className="mb-1 block text-xs text-slate-500 dark:text-slate-400">{t("値")}</span>
        <input
          value={input}
          onChange={(e) => { setInput(e.target.value); persist({ input: e.target.value }); }}
          inputMode="decimal"
          className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-3 text-center text-2xl font-semibold tabular-nums outline-none ring-sky-500 focus:ring-2"
        />
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button onClick={() => adjust((v) => v / 2)} className={chipBtn}>÷2</button>
          <button onClick={() => adjust((v) => v * 2)} className={chipBtn}>×2</button>
          <button onClick={() => adjust((v) => v - 1)} className={chipBtn}>−1</button>
          <button onClick={() => adjust((v) => v + 1)} className={chipBtn}>+1</button>
          <button onClick={() => adjust((v) => -v)} className={chipBtn}>+/−</button>
          {!cat.textConvert && (
            <>
              <button onClick={() => adjust((v) => v * 0.9)} className={chipBtn}>−10%</button>
              <button onClick={() => adjust((v) => v * 1.1)} className={chipBtn}>+10%</button>
            </>
          )}
          <button onClick={() => { setInput(""); persist({ input: "" }); }} className={chipBtn}>{t("クリア")}</button>
        </div>
      </div>

      {/* From / To */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
        <label className="block">
          <span className="mb-1 block text-xs text-slate-500 dark:text-slate-400">{t("変換元")}</span>
          <select value={effFrom} onChange={(e) => { setFrom(e.target.value); persist({ from: e.target.value }); }} className={selectCls}>
            {cat.units.map((u) => (
              <option key={u.id} value={u.id}>{t(u.label)}</option>
            ))}
          </select>
        </label>
        <button
          onClick={() => { setFrom(effTo); setTo(effFrom); persist({ from: effTo, to: effFrom }); }}
          className="mb-0.5 rounded-full bg-sky-600 px-3.5 py-2.5 text-base text-white hover:bg-sky-500"
          title={t("入れ替え")}
        >
          <LucideGlyph name="arrow-right-left" size={15} />
        </button>
        <label className="block">
          <span className="mb-1 block text-xs text-slate-500 dark:text-slate-400">{t("変換先")}</span>
          <select value={effTo} onChange={(e) => { setTo(e.target.value); persist({ to: e.target.value }); }} className={selectCls}>
            {cat.units.map((u) => (
              <option key={u.id} value={u.id}>{t(u.label)}</option>
            ))}
          </select>
        </label>
      </div>

      {/* Search + decimals */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className={sectionCls}>
          <div className={sectionTitleCls}>{t("単位検索")}</div>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("単位名で検索")}
            className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2"
          />
          {query.trim() && (
            <div className="mt-2 space-y-1">
              {searchResults.length === 0 && <div className="text-xs text-slate-500 dark:text-slate-400">{t("見つかりませんでした")}</div>}
              {searchResults.map(({ cat: c, unit: u }) => (
                <button
                  key={`${c.id}-${u.id}`}
                  onClick={() => {
                    const tt = c.units.find((x) => x.id !== u.id)?.id ?? u.id;
                    applyCombo(c.id, u.id, tt);
                    setQuery("");
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-xs hover:bg-white/10"
                >
                  <span>{t(u.label)}</span>
                  <span className="text-slate-500 dark:text-slate-400">{t(c.label)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className={sectionCls}>
          <div className={sectionTitleCls}>{t("小数桁")}</div>
          <div className="flex flex-wrap gap-1.5">
            {[-1, 0, 2, 4, 6, 8, 10].map((d) => (
              <button
                key={d}
                onClick={() => { setDecimals(d); persist({ decimals: d }); }}
                className={`rounded-full px-3 py-1.5 text-xs ${decimals === d ? "bg-sky-600 font-semibold text-white" : "bg-white/10 hover:bg-white/20"}`}
              >
                {d === -1 ? t("自動") : d}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Presets */}
      <div className={sectionCls}>
        <div className={sectionTitleCls}>{t("プリセット")}</div>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button key={p.label} onClick={() => applyCombo(p.catId, p.from, p.to, p.value)} className={chipBtn}>
              {t(p.label)}
            </button>
          ))}
        </div>
      </div>

      {/* Favorites */}
      <div className={sectionCls}>
        <div className={sectionTitleCls}>{t("お気に入り")}</div>
        {favorites.length === 0 ? (
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("お気に入りはまだありません")}</div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {favorites.map((f) => (
              <span key={f.id} className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 py-1.5 pl-3 pr-1.5 text-xs">
                <button onClick={() => applyCombo(f.catId, f.from, f.to)}>
                  {catLabel(f.catId)}: {unitLabel(f.catId, f.from)} → {unitLabel(f.catId, f.to)}
                </button>
                <button
                  onClick={() => { const next = favorites.filter((x) => x.id !== f.id); setFavorites(next); persist({ favorites: next }); }}
                  className="rounded-full bg-white/10 px-1.5 hover:bg-white/20"
                  title={t("削除")}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* All units grid */}
      <div className={sectionCls}>
        <div className={sectionTitleCls}>{t("このカテゴリの全単位")}</div>
        <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
          {cat.units.map((u) => {
            const val = cat.textConvert
              ? cat.textConvert(input, effFrom, u.id)
              : Number.isNaN(num) ? null : (() => { const n = convertVal(cat, num, effFrom, u.id); return n === null ? null : fmt(n, decimals); })();
            return (
              <div
                key={u.id}
                className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm tabular-nums ${
                  u.id === effTo ? "bg-sky-600/25 ring-1 ring-sky-400/50" : "bg-white/5"
                }`}
              >
                <button
                  className="min-w-0 flex-1 text-left"
                  onClick={() => { setTo(u.id); persist({ to: u.id }); }}
                  title={t("変換先に設定")}
                >
                  <span className="block truncate text-slate-600 dark:text-slate-300">{t(u.label)}</span>
                  {u.custom && <span className="text-[10px] text-amber-300">{t("カスタム")}</span>}
                </button>
                <span className="shrink-0 font-semibold">{val === null ? "—" : val}</span>
                <button
                  onClick={() => val !== null && copyText(`${val} ${t(u.label)}`)}
                  className="shrink-0 rounded-full bg-white/10 px-2 py-1 text-[10px] hover:bg-white/20"
                >
                  {t("コピー")}
                </button>
                {u.custom && (
                  <button
                    onClick={() => removeCustomUnit(u.id)}
                    className="shrink-0 rounded-full bg-white/10 px-2 py-1 text-[10px] hover:bg-white/20"
                    title={t("削除")}
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Conversion table for the current pair (numeric categories only) */}
      {!cat.textConvert && (
      <div className={sectionCls}>
        <div className={sectionTitleCls}>{t("換算表")}</div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[1, 2, 5, 10, 20, 50, 100, 1000].map((v) => {
            const cv = convertVal(cat, v, effFrom, effTo);
            return (
              <button
                key={v}
                onClick={() => { const s = String(v); setInput(s); persist({ input: s }); }}
                className="rounded-xl bg-white/5 px-3 py-2 text-left text-xs tabular-nums hover:bg-white/10"
                title={t("入力にセット")}
              >
                <span className="block text-slate-500 dark:text-slate-400">{v} {fromUnit ? t(fromUnit.label) : ""}</span>
                <span className="font-semibold">= {cv === null ? "—" : fmt(cv, decimals)} {toUnit ? t(toUnit.label) : ""}</span>
              </button>
            );
          })}
        </div>
      </div>
      )}

      {/* Custom unit */}
      <div className={sectionCls}>
        <div className={sectionTitleCls}>{t("カスタム単位")}</div>
        {cat.convert || cat.textConvert ? (
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("このカテゴリにはカスタム単位を追加できません")}</div>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="block flex-1">
              <span className="mb-1 block text-xs text-slate-500 dark:text-slate-400">{t("名前")}</span>
              <input
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2"
              />
            </label>
            <label className="block flex-1">
              <span className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
                {t("1単位あたりの基準値")}（{(() => { const b = cat.units.find((u) => u.toBase === 1); return b ? t(b.label) : ""; })()}）
              </span>
              <input
                value={customFactor}
                onChange={(e) => setCustomFactor(e.target.value)}
                inputMode="decimal"
                placeholder="0.001"
                className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2"
              />
            </label>
            <button onClick={addCustomUnit} className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500">
              {t("追加")}
            </button>
          </div>
        )}
      </div>

      {/* History */}
      <div className={sectionCls}>
        <div className="mb-3 flex items-center justify-between">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t("履歴")}</div>
          {history.length > 0 && (
            <span className="flex gap-1.5">
              <button
                onClick={() =>
                  copyText(
                    [
                      "category,from,to,input,result",
                      ...history.map(
                        (h) =>
                          [catLabel(h.catId), unitLabel(h.catId, h.from), unitLabel(h.catId, h.to), h.input, h.result]
                            .map((c) => `"${String(c).replaceAll('"', '""')}"`)
                            .join(","),
                      ),
                    ].join("\n"),
                  )
                }
                className={chipBtn}
              >
                {t("履歴をCSVでコピー")}
              </button>
              <button onClick={() => { setHistory([]); persist({ history: [] }); }} className={chipBtn}>{t("クリア")}</button>
            </span>
          )}
        </div>
        {history.length === 0 ? (
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("履歴はまだありません")}</div>
        ) : (
          <ul className="space-y-1.5">
            {history.map((h) => (
              <li key={h.id} className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2 text-xs tabular-nums">
                <button
                  className="min-w-0 flex-1 truncate text-left"
                  onClick={() => applyCombo(h.catId, h.from, h.to, h.input)}
                >
                  <span className="text-slate-500 dark:text-slate-400">{catLabel(h.catId)}: </span>
                  {h.input} {unitLabel(h.catId, h.from)} = {h.result} {unitLabel(h.catId, h.to)}
                </button>
                <button
                  onClick={() => copyText(`${h.input} ${unitLabel(h.catId, h.from)} = ${h.result} ${unitLabel(h.catId, h.to)}`)}
                  className="shrink-0 rounded-full bg-white/10 px-2 py-1 text-[10px] hover:bg-white/20"
                >
                  {t("コピー")}
                </button>
                <button
                  onClick={() => { const next = history.filter((x) => x.id !== h.id); setHistory(next); persist({ history: next }); }}
                  className="shrink-0 rounded-full bg-white/10 px-2 py-1 text-[10px] hover:bg-white/20"
                  title={t("削除")}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
