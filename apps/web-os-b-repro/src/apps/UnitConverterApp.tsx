import { useMemo, useState } from "react";

/** Unit converter: length / weight / temperature / speed / data. */

interface UnitDef {
  id: string;
  label: string;
  /** Multiply a value in this unit by `toBase` to get the category base unit. */
  toBase: number;
}

interface Category {
  id: string;
  label: string;
  units: UnitDef[];
  convert?: (value: number, from: string, to: string) => number;
}

const linear = (units: UnitDef[]): Category["convert"] => undefined;

const CATEGORIES: Category[] = [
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
];
void linear;

function fmt(n: number): string {
  if (!Number.isFinite(n)) return "—";
  if (n !== 0 && (Math.abs(n) >= 1e12 || Math.abs(n) < 1e-6)) return n.toExponential(6);
  return String(Math.round(n * 1e10) / 1e10);
}

export default function UnitConverterApp() {
  const [catId, setCatId] = useState("length");
  const cat = CATEGORIES.find((c) => c.id === catId) ?? CATEGORIES[0];
  const [from, setFrom] = useState("m");
  const [to, setTo] = useState("cm");
  const [input, setInput] = useState("1");

  const result = useMemo(() => {
    const v = parseFloat(input);
    if (Number.isNaN(v)) return null;
    if (cat.convert) return cat.convert(v, from, to);
    const fu = cat.units.find((u) => u.id === from);
    const tu = cat.units.find((u) => u.id === to);
    if (!fu || !tu) return null;
    return (v * fu.toBase) / tu.toBase;
  }, [input, cat, from, to]);

  const pickCategory = (id: string) => {
    const c = CATEGORIES.find((x) => x.id === id) ?? CATEGORIES[0];
    setCatId(id);
    setFrom(c.units[0].id);
    setTo(c.units[Math.min(1, c.units.length - 1)].id);
  };

  const selectCls =
    "w-full rounded-lg bg-slate-800 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2";

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto bg-slate-950 p-4 text-slate-100">
      <div className="flex flex-wrap gap-1.5">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            onClick={() => pickCategory(c.id)}
            className={`rounded-full px-3.5 py-1.5 text-sm ${
              c.id === catId ? "bg-sky-600 text-white" : "bg-white/10 hover:bg-white/20"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
        <label className="block">
          <span className="mb-1 block text-xs text-slate-400">変換元</span>
          <select value={from} onChange={(e) => setFrom(e.target.value)} className={selectCls}>
            {cat.units.map((u) => (
              <option key={u.id} value={u.id}>{u.label}</option>
            ))}
          </select>
        </label>
        <button
          onClick={() => { setFrom(to); setTo(from); }}
          className="mb-0.5 rounded-full bg-white/10 px-3 py-2 text-sm hover:bg-white/20"
          title="入れ替え"
        >
          ⇄
        </button>
        <label className="block">
          <span className="mb-1 block text-xs text-slate-400">変換先</span>
          <select value={to} onChange={(e) => setTo(e.target.value)} className={selectCls}>
            {cat.units.map((u) => (
              <option key={u.id} value={u.id}>{u.label}</option>
            ))}
          </select>
        </label>
      </div>

      <label className="block">
        <span className="mb-1 block text-xs text-slate-400">値</span>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          inputMode="decimal"
          className="w-full rounded-lg bg-slate-800 px-3 py-2.5 text-lg outline-none ring-sky-500 focus:ring-2"
        />
      </label>

      <div className="rounded-xl bg-slate-900 px-4 py-3">
        <div className="text-xs text-slate-400">結果</div>
        <div className="mt-1 break-all text-2xl font-semibold tabular-nums">
          {result === null ? "—" : fmt(result)}
          <span className="ml-2 text-sm font-normal text-slate-400">
            {cat.units.find((u) => u.id === to)?.label}
          </span>
        </div>
      </div>

      <div className="rounded-xl bg-slate-900 px-4 py-3">
        <div className="mb-2 text-xs text-slate-400">このカテゴリの全単位</div>
        <ul className="space-y-1 text-sm tabular-nums">
          {cat.units.map((u) => {
            const v = parseFloat(input);
            const val = Number.isNaN(v)
              ? null
              : cat.convert
                ? cat.convert(v, from, u.id)
                : (v * (cat.units.find((x) => x.id === from)?.toBase ?? 1)) / u.toBase;
            return (
              <li key={u.id} className="flex justify-between gap-3">
                <span className="text-slate-400">{u.label}</span>
                <span>{val === null ? "—" : fmt(val)}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
