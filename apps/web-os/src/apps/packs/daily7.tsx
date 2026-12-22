import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily7";
import { I18nText } from "../../components/I18nText";

/* ---------- daily7 共通の小さな部品（daily6 と同型） ---------- */
const SECT = "text-xs font-semibold tracking-wide text-slate-400";
const ACC: Record<string, { chip: string; grad: string; bar: string }> = {
  sky: { chip: "bg-sky-500/15 text-sky-300 ring-sky-400/40", grad: "from-sky-500/20", bar: "bg-sky-500" },
  emerald: { chip: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/40", grad: "from-emerald-500/20", bar: "bg-emerald-500" },
  amber: { chip: "bg-amber-500/15 text-amber-300 ring-amber-400/40", grad: "from-amber-500/20", bar: "bg-amber-500" },
  rose: { chip: "bg-rose-500/15 text-rose-300 ring-rose-400/40", grad: "from-rose-500/20", bar: "bg-rose-500" },
  violet: { chip: "bg-violet-500/15 text-violet-300 ring-violet-400/40", grad: "from-violet-500/20", bar: "bg-violet-500" },
};
function Head({ icon, title, sub, acc }: { icon: string; title: string; sub: string; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return (
    <div className="flex items-center gap-3">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-xl ring-1 ${a.chip}`}><NamedIcon name={icon} size={20} /></div>
      <div className="min-w-0">
        <div className={H}>{title}</div>
        <div className="truncate text-xs text-slate-400">{sub}</div>
      </div>
    </div>
  );
}
function Kpi({ k, v, acc, onClick, active }: { k: string; v: string; acc: string; onClick?: () => void; active?: boolean }) {
  const a = ACC[acc] ?? ACC.sky;
  const cls = `rounded-2xl bg-gradient-to-br ${a.grad} to-transparent bg-slate-800/60 p-3 ${active ? "ring-2 ring-white/60" : "ring-1 ring-slate-600"}`;
  const inner = (
    <>
      <div className="text-[11px] text-slate-400">{k}</div>
      <div className="mt-0.5 break-all font-mono text-lg font-semibold leading-tight">{v}</div>
    </>
  );
  if (onClick) return <button type="button" aria-pressed={!!active} onClick={onClick} className={`${cls} text-left transition active:scale-[0.98]`}>{inner}</button>;
  return <div className={cls}>{inner}</div>;
}
function CopyBtn({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      className={BTN2}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        } catch { /* clipboard unavailable */ }
      }}
    >
      {ok ? <I18nText jp={"コピーしました"} /> : label}
    </button>
  );
}
function todayStr(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function csvCell(v: unknown): string {
  return `"${String(v ?? "").replaceAll('"', '""')}"`;
}
function downloadTextFile(filename: string, text: string) {
  try {
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { /* download unavailable */ }
}
function daysUntil(dateStr: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return null;
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / 86400000);
}
function addDaysStr(dateStr: string, delta: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return dateStr;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/* ---------------- 備蓄管理 ---------------- */
export interface StockItem {
  id: number; name: string; category: string; qty: number; unit: string;
  expiry: string; place: string; lowAt: number;
}
const STOCK_CATS = ["食品", "飲料", "日用品", "医薬品", "防災用品", "その他"];
export function StockpileApp() {
  const [items, setItems] = useLocal<StockItem[]>("webos.stockpile.items.v1", []);
  const [name, setName] = useState("");
  const [category, setCategory] = useState(STOCK_CATS[0]);
  const [qty, setQty] = useState("1");
  const [unit, setUnit] = useState("個");
  const [expiry, setExpiry] = useState("");
  const [place, setPlace] = useState("");
  const [lowAt, setLowAt] = useState("1");
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [placeFilter, setPlaceFilter] = useState("");
  const [unitFilter, setUnitFilter] = useState("");
  const [onlyAlert, setOnlyAlert] = useState(false);
  const [onlySoon3, setOnlySoon3] = useState(false);
  const [onlySoon7, setOnlySoon7] = useState(false);
  const [onlyOut, setOnlyOut] = useState(false);
  const [onlyLow, setOnlyLow] = useState(false);
  const [onlyNoExpiry, setOnlyNoExpiry] = useState(false);
  const [onlyExpired, setOnlyExpired] = useState(false);
  const [onlyNoPlace, setOnlyNoPlace] = useState(false);
  const [onlyTodayExpiry, setOnlyTodayExpiry] = useState(false);
  const [onlyTomorrow, setOnlyTomorrow] = useState(false);
  const [onlySoon30, setOnlySoon30] = useState(false);
  const [keepStockForm, setKeepStockForm] = useState(false);
  const [editingStockId, setEditingStockId] = useState<number | null>(null);
  const [deletedStock, setDeletedStock] = useState<StockItem[]>([]);
  const [showAllStock, setShowAllStock] = useState(false);
  const stockFormRef = useRef<HTMLDivElement | null>(null);
  const [sort, setSort] = useLocal<"expiry" | "qty" | "name" | "newest" | "qtyDesc" | "oldest">("webos.stockpile.sort.v1", "expiry");

  const enriched = useMemo(() => items.map((it) => ({ ...it, remain: it.expiry ? daysUntil(it.expiry) : null })), [items]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = enriched.filter((it) =>
      (!catFilter || it.category === catFilter) &&
      (!placeFilter || it.place === placeFilter) &&
      (!unitFilter || it.unit === unitFilter) &&
      (!onlyAlert || (it.remain !== null && it.remain <= 30) || it.qty <= it.lowAt) &&
      (!onlySoon3 || (it.remain !== null && it.remain >= 0 && it.remain <= 3)) &&
      (!onlySoon7 || (it.remain !== null && it.remain >= 0 && it.remain <= 7)) &&
      (!onlySoon30 || (it.remain !== null && it.remain >= 0 && it.remain <= 30)) &&
      (!onlyOut || it.qty === 0) &&
      (!onlyLow || it.qty <= it.lowAt) &&
      (!onlyNoExpiry || it.remain === null) &&
      (!onlyExpired || (it.remain !== null && it.remain < 0)) &&
      (!onlyNoPlace || it.place.trim() === "") &&
      (!onlyTodayExpiry || it.remain === 0) &&
      (!onlyTomorrow || (it.remain !== null && it.remain >= 0 && it.remain <= 1)) &&
      (!q || it.name.toLowerCase().includes(q) || it.place.toLowerCase().includes(q) || it.category.toLowerCase().includes(q)));
    if (sort === "expiry") return [...list].sort((a, b) => (a.remain ?? Infinity) - (b.remain ?? Infinity));
    if (sort === "qty") return [...list].sort((a, b) => a.qty - b.qty);
    if (sort === "qtyDesc") return [...list].sort((a, b) => b.qty - a.qty);
    if (sort === "newest") return [...list].sort((a, b) => b.id - a.id);
    if (sort === "oldest") return [...list].sort((a, b) => a.id - b.id);
    return [...list].sort((a, b) => a.name.localeCompare(b.name, "ja"));
  }, [enriched, query, catFilter, placeFilter, unitFilter, onlyAlert, onlySoon3, onlySoon7, onlyOut, onlyLow, onlyNoExpiry, onlyExpired, onlyNoPlace, onlyTodayExpiry, onlyTomorrow, onlySoon30, sort]);
  const names = useMemo(() => [...new Set(items.map((it) => it.name).filter((n) => n.trim() !== ""))].sort((a, b) => a.localeCompare(b, "ja")), [items]);
  const places = useMemo(() => [...new Set(items.map((it) => it.place).filter((p) => p.trim() !== ""))].sort((a, b) => a.localeCompare(b, "ja")), [items]);
  const units = useMemo(() => [...new Set(items.map((it) => it.unit).filter((u) => u.trim() !== ""))].sort((a, b) => a.localeCompare(b, "ja")), [items]);
  const expired = enriched.filter((it) => it.remain !== null && it.remain < 0);
  const todayExpiry = enriched.filter((it) => it.remain === 0);
  const tomorrowExpiry = enriched.filter((it) => it.remain !== null && it.remain >= 0 && it.remain <= 1);
  const outOfStock = enriched.filter((it) => it.qty === 0);
  const noPlace = enriched.filter((it) => it.place.trim() === "");
  const noExpiry = enriched.filter((it) => it.remain === null);
  const soon = enriched.filter((it) => it.remain !== null && it.remain >= 0 && it.remain <= 30);
  const low = enriched.filter((it) => it.qty <= it.lowAt);
  const catTotals = useMemo(() => {
    const map = new Map<string, { count: number; qty: number }>();
    for (const it of items) {
      const cur = map.get(it.category) ?? { count: 0, qty: 0 };
      cur.count += 1;
      cur.qty += it.qty;
      map.set(it.category, cur);
    }
    return [...map.entries()].sort((a, b) => b[1].qty - a[1].qty);
  }, [items]);
  const placeTotals = useMemo(() => {
    const map = new Map<string, { count: number; qty: number }>();
    for (const it of items) {
      const p = it.place.trim();
      if (p === "") continue;
      const cur = map.get(p) ?? { count: 0, qty: 0 };
      cur.count += 1;
      cur.qty += it.qty;
      map.set(p, cur);
    }
    return [...map.entries()].sort((a, b) => b[1].qty - a[1].qty);
  }, [items]);
  const unitTotals = useMemo(() => {
    const map = new Map<string, { count: number; qty: number }>();
    for (const it of items) {
      const u = it.unit.trim();
      if (u === "") continue;
      const cur = map.get(u) ?? { count: 0, qty: 0 };
      cur.count += 1;
      cur.qty += it.qty;
      map.set(u, cur);
    }
    return [...map.entries()].sort((a, b) => b[1].qty - a[1].qty);
  }, [items]);

  const resetStockFilters = () => {
    setQuery(""); setCatFilter(""); setPlaceFilter(""); setUnitFilter("");
    setOnlyAlert(false); setOnlySoon3(false); setOnlySoon7(false); setOnlyOut(false); setOnlyLow(false);
    setOnlyNoExpiry(false); setOnlyExpired(false); setOnlyNoPlace(false); setOnlyTodayExpiry(false); setOnlyTomorrow(false); setOnlySoon30(false);
  };
  const resetStockForm = () => { setEditingStockId(null); setName(""); setPlace(""); setExpiry(""); };
  const deleteStockItems = (targets: StockItem[]) => {
    if (targets.length === 0) return;
    const ids = new Set(targets.map((it) => it.id));
    if (editingStockId !== null && ids.has(editingStockId)) resetStockForm();
    setDeletedStock(targets.map((it) => ({ ...it })));
    setItems((p) => p.filter((it) => !ids.has(it.id)));
  };
  const undoDeleteStock = () => {
    if (deletedStock.length === 0) return;
    setItems((p) => [...p, ...deletedStock.filter((d) => !p.some((x) => x.id === d.id))]);
    setDeletedStock([]);
  };
  const add = () => {
    const q = parseFloat(qty);
    const lowN = parseFloat(lowAt);
    if (!name.trim() || !Number.isFinite(q) || q < 0) return;
    const item: StockItem = {
      id: editingStockId ?? Date.now(), name: name.trim(), category, qty: q, unit: unit.trim() || "個",
      expiry, place: place.trim(), lowAt: Number.isFinite(lowN) && lowN >= 0 ? lowN : 1,
    };
    setItems((p) => (editingStockId !== null ? p.map((it) => (it.id === editingStockId ? item : it)) : [...p, item]));
    if (editingStockId !== null) resetStockForm();
    else if (keepStockForm) setName("");
    else resetStockForm();
  };
  const startStockEdit = (it: StockItem) => {
    setEditingStockId(it.id);
    setName(it.name);
    setCategory(it.category);
    setQty(String(it.qty));
    setUnit(it.unit);
    setExpiry(it.expiry);
    setPlace(it.place);
    setLowAt(String(it.lowAt));
    stockFormRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const bump = (id: number, delta: number) =>
    setItems((p) => p.map((it) => (it.id === id ? { ...it, qty: Math.max(0, Math.round((it.qty + delta) * 100) / 100) } : it)));
  const bumpLowAt = (id: number, delta: number) =>
    setItems((p) => p.map((it) => (it.id === id ? { ...it, lowAt: Math.max(0, Math.round((it.lowAt + delta) * 100) / 100) } : it)));
  const nextStockCategory = (cat: string) => STOCK_CATS[(STOCK_CATS.indexOf(cat) + 1) % STOCK_CATS.length];
  const cycleStockCategory = (id: number) =>
    setItems((p) => p.map((it) => (it.id === id ? { ...it, category: nextStockCategory(it.category) } : it)));
  const nextStockUnit = (u: string) => (units.length > 0 ? units[(units.indexOf(u) + 1) % units.length] : u);
  const cycleStockUnit = (id: number) =>
    setItems((p) => p.map((it) => (it.id === id ? { ...it, unit: nextStockUnit(it.unit) } : it)));
  const duplicateStock = (it: StockItem) =>
    setItems((p) => [...p, { ...it, id: Math.max(0, ...p.map((x) => x.id)) + 1 }]);
  const duplicateShownStock = () => {
    const ids = new Set(shown.map((it) => it.id));
    const sources = items.filter((it) => ids.has(it.id));
    if (sources.length === 0) return;
    setItems((p) => {
      let nextId = Math.max(0, ...p.map((x) => x.id));
      const copies = sources.map((it) => ({ ...it, id: ++nextId }));
      return [...p, ...copies];
    });
  };
  const extendExpiry = (it: StockItem, days: number) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(it.expiry);
    if (!m) return;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days);
    const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    setItems((p) => p.map((x) => (x.id === it.id ? { ...x, expiry: next } : x)));
  };
  const extendAllExpired = (days: number) => {
    setItems((p) => p.map((it) => {
      if (!it.expiry || (daysUntil(it.expiry) ?? 0) >= 0) return it;
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(it.expiry);
      if (!m) return it;
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days);
      const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return { ...it, expiry: next };
    }));
  };
  const soon7 = enriched.filter((it) => it.remain !== null && it.remain >= 0 && it.remain <= 7);
  const extendAllSoon7 = (days: number) => {
    setItems((p) => p.map((it) => {
      if (!it.expiry) return it;
      const remain = daysUntil(it.expiry);
      if (remain === null || remain < 0 || remain > 7) return it;
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(it.expiry);
      if (!m) return it;
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days);
      const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return { ...it, expiry: next };
    }));
  };
  const restockLow = () => {
    setItems((p) => p.map((it) => (it.qty <= it.lowAt ? { ...it, qty: Math.round((it.qty + 1) * 100) / 100 } : it)));
  };
  const restockShown = () => {
    const ids = new Set(shown.map((it) => it.id));
    setItems((p) => p.map((it) => (ids.has(it.id) ? { ...it, qty: Math.round((it.qty + 1) * 100) / 100 } : it)));
  };
  const consumeShown = () => {
    const ids = new Set(shown.map((it) => it.id));
    setItems((p) => p.map((it) => (ids.has(it.id) ? { ...it, qty: Math.max(0, Math.round((it.qty - 1) * 100) / 100) } : it)));
  };
  const zeroShownQty = () => {
    const ids = new Set(shown.map((it) => it.id));
    setItems((p) => p.map((it) => (ids.has(it.id) ? { ...it, qty: 0 } : it)));
  };
  const assignPlaceToShown = () => {
    const p = place.trim();
    if (p === "") return;
    const ids = new Set(shown.map((it) => it.id));
    setItems((prev) => prev.map((it) => (ids.has(it.id) ? { ...it, place: p } : it)));
  };
  const assignCategoryToShown = () => {
    const ids = new Set(shown.map((it) => it.id));
    setItems((prev) => prev.map((it) => (ids.has(it.id) ? { ...it, category } : it)));
  };
  const assignUnitToShown = () => {
    const u = unit.trim();
    if (u === "") return;
    const ids = new Set(shown.map((it) => it.id));
    setItems((prev) => prev.map((it) => (ids.has(it.id) ? { ...it, unit: u } : it)));
  };
  const assignLowAtToShown = () => {
    const n = parseFloat(lowAt);
    if (!Number.isFinite(n) || n < 0) return;
    const ids = new Set(shown.map((it) => it.id));
    setItems((prev) => prev.map((it) => (ids.has(it.id) ? { ...it, lowAt: n } : it)));
  };
  const shownWithExpiry = shown.filter((it) => it.expiry !== "");
  const extendShownExpiry = (days: number) => {
    const ids = new Set(shownWithExpiry.map((it) => it.id));
    setItems((p) => p.map((it) => {
      if (!ids.has(it.id) || !it.expiry) return it;
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(it.expiry);
      if (!m) return it;
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days);
      const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return { ...it, expiry: next };
    }));
  };
  const clearExpiryForExpired = () => {
    setItems((p) => p.map((it) => (it.expiry && (daysUntil(it.expiry) ?? 0) < 0 ? { ...it, expiry: "" } : it)));
  };
  const setExpiryForNoExpiry = (days: number) => {
    const next = todayStr(days);
    setItems((p) => p.map((it) => (it.expiry === "" ? { ...it, expiry: next } : it)));
  };
  const extendAllSoon30 = (days: number) => {
    setItems((p) => p.map((it) => {
      if (!it.expiry) return it;
      const remain = daysUntil(it.expiry);
      if (remain === null || remain < 0 || remain > 30) return it;
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(it.expiry);
      if (!m) return it;
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days);
      const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return { ...it, expiry: next };
    }));
  };
  const shoppingMemo = [...new Map([...expired, ...low].map((it) => [it.id, it])).values()]
    .map((it) => `・${it.name}（${it.qty}${it.unit}${it.remain !== null && it.remain < 0 ? "／期限切れ" : "／残りわずか"}）`).join("\n");
  const shownShoppingMemo = shown
    .filter((it) => (it.remain !== null && it.remain < 0) || it.qty <= it.lowAt)
    .map((it) => `・${it.name}（${it.qty}${it.unit}${it.remain !== null && it.remain < 0 ? "／期限切れ" : "／残りわずか"}）`).join("\n");
  const csv = [
    "name,category,qty,unit,expiry,remainingDays,place,lowAt",
    ...enriched.map((it) => [it.name, it.category, it.qty, it.unit, it.expiry, it.remain ?? "", it.place, it.lowAt].map(csvCell).join(",")),
  ].join("\n");
  const shownCsv = [
    "name,category,qty,unit,expiry,remainingDays,place,lowAt",
    ...shown.map((it) => [it.name, it.category, it.qty, it.unit, it.expiry, it.remain ?? "", it.place, it.lowAt].map(csvCell).join(",")),
  ].join("\n");
  const shownText = shown
    .map((it) => `・${it.name}（${it.category}／${it.qty}${it.unit}${it.place ? `／${it.place}` : ""}${it.expiry ? `／${t("期限")} ${it.expiry.replaceAll("-", "/")}${it.remain !== null ? `・${t("残り")} ${it.remain}${t("日")}` : ""}` : `／${t("期限なし")}`}）`)
    .join("\n");
  const allText = enriched
    .map((it) => `・${it.name}（${it.category}／${it.qty}${it.unit}${it.place ? `／${it.place}` : ""}${it.expiry ? `／${t("期限")} ${it.expiry.replaceAll("-", "/")}${it.remain !== null ? `・${t("残り")} ${it.remain}${t("日")}` : ""}` : `／${t("期限なし")}`}）`)
    .join("\n");
  const dupNameItems = useMemo(() => {
    const n = name.trim();
    if (n === "") return [];
    return items.filter((it) => it.name === n && it.id !== editingStockId);
  }, [items, name, editingStockId]);
  const dupNameQty = Math.round(dupNameItems.reduce((s, it) => s + it.qty, 0) * 100) / 100;
  const visibleStock = showAllStock ? shown : shown.slice(0, 100);
  const shownQtyTotal = Math.round(shown.reduce((s, it) => s + it.qty, 0) * 100) / 100;
  const shownExpiredCount = shown.filter((it) => it.remain !== null && it.remain < 0).length;
  const shownLowCount = shown.filter((it) => it.qty <= it.lowAt).length;
  const shownSoonCount = shown.filter((it) => it.remain !== null && it.remain >= 0 && it.remain <= 30).length;

  return (
    <div className={ROOT}>
      <Head icon="package" title={t("備蓄管理")} sub={t("賞味期限と残量を管理して期限切れ・不足を警告")} acc="amber" />
      <p className="text-xs text-slate-400">{t("食品や日用品の在庫を、カテゴリ・数量・賞味期限・保管場所つきで登録します。期限切れと30日以内の品目、残量が少ない品目を警告し、不足分は買い物メモとしてコピーできます。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-4 gap-2">
        <Kpi k={t("登録品目")} v={`${items.length}${t("件")}`} acc="amber" onClick={resetStockFilters} />
        <Kpi k={t("期限切れ")} v={`${expired.length}${t("件")}`} acc="amber" onClick={expired.length > 0 ? () => setOnlyExpired((v) => !v) : undefined} active={onlyExpired} />
        <Kpi k={t("30日以内")} v={`${soon.length}${t("件")}`} acc="amber" onClick={soon.length > 0 ? () => setOnlySoon30((v) => !v) : undefined} active={onlySoon30} />
        <Kpi k={t("残りわずか")} v={`${low.length}${t("件")}`} acc="amber" onClick={low.length > 0 ? () => setOnlyLow((v) => !v) : undefined} active={onlyLow} />
      </div>
      <div className="flex flex-wrap gap-2">
        <input className={`${IN} min-w-32 flex-1`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("品目名・保管場所・カテゴリで検索")} />
        {query.trim() !== "" && (
          <span className="self-end">
            <button type="button" className={BTN2} aria-label="検索をクリア" onClick={() => setQuery("")}><LucideGlyph name="x" size={13} /></button>
          </span>
        )}
        <label className={LBL}>{t("カテゴリ")}
          <select className={`${IN} w-32`} value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
            <option value="">{t("すべて")}</option>
            {STOCK_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        {places.length > 0 && (
          <label className={LBL}>{t("保管場所")}
            <select className={`${IN} w-36`} value={placeFilter} onChange={(e) => setPlaceFilter(e.target.value)}>
              <option value="">{t("すべて")}</option>
              {places.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
        )}
        <label className={LBL}>{t("並び順")}
          <select className={`${IN} w-36`} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="expiry">{t("期限が近い順")}</option>
            <option value="qty">{t("残量が少ない順")}</option>
            <option value="qtyDesc">{t("残量が多い順")}</option>
            <option value="newest">{t("新しい順")}</option>
            <option value="oldest">{t("古い順")}</option>
            <option value="name">{t("名前順")}</option>
          </select>
        </label>
        <span className="self-end">
          <button className={onlyAlert ? BTN : BTN2} aria-pressed={onlyAlert} onClick={() => setOnlyAlert((v) => !v)}><LucideGlyph name="triangle-alert" size={13} /> {t("要対応のみ")}</button>
        </span>
        <span className="self-end">
          <button className={onlySoon3 ? BTN : BTN2} aria-pressed={onlySoon3} onClick={() => setOnlySoon3((v) => !v)}><LucideGlyph name="triangle-alert" size={13} /> 3{t("日")}{t("以内")}</button>
        </span>
        <span className="self-end">
          <button className={onlySoon7 ? BTN : BTN2} aria-pressed={onlySoon7} onClick={() => setOnlySoon7((v) => !v)}><LucideGlyph name="triangle-alert" size={13} /> 7{t("日")}{t("以内")}</button>
        </span>
        {soon.length > 0 && (
          <span className="self-end">
            <button className={onlySoon30 ? BTN : BTN2} aria-pressed={onlySoon30} onClick={() => setOnlySoon30((v) => !v)}><LucideGlyph name="triangle-alert" size={13} /> 30{t("日")}{t("以内")}のみ（{soon.length}{t("件")}）</button>
          </span>
        )}
        {outOfStock.length > 0 && (
          <span className="self-end">
            <button className={onlyOut ? BTN : BTN2} aria-pressed={onlyOut} onClick={() => setOnlyOut((v) => !v)}>{t("在庫切れのみ")}（{outOfStock.length}{t("件")}）</button>
          </span>
        )}
        {low.length > 0 && (
          <span className="self-end">
            <button className={onlyLow ? BTN : BTN2} aria-pressed={onlyLow} onClick={() => setOnlyLow((v) => !v)}>{t("残りわずか")}のみ（{low.length}{t("件")}）</button>
          </span>
        )}
        {noExpiry.length > 0 && (
          <span className="self-end">
            <button className={onlyNoExpiry ? BTN : BTN2} aria-pressed={onlyNoExpiry} onClick={() => setOnlyNoExpiry((v) => !v)}>{t("期限なし")}のみ（{noExpiry.length}{t("件")}）</button>
          </span>
        )}
        {noPlace.length > 0 && (
          <span className="self-end">
            <button className={onlyNoPlace ? BTN : BTN2} aria-pressed={onlyNoPlace} onClick={() => setOnlyNoPlace((v) => !v)}>{t("保管場所")}なしのみ（{noPlace.length}{t("件")}）</button>
          </span>
        )}
        {expired.length > 0 && (
          <span className="self-end">
            <button className={onlyExpired ? BTN : BTN2} aria-pressed={onlyExpired} onClick={() => setOnlyExpired((v) => !v)}>{t("期限切れ")}のみ（{expired.length}{t("件")}）</button>
          </span>
        )}
        {todayExpiry.length > 0 && (
          <span className="self-end">
            <button className={onlyTodayExpiry ? BTN : BTN2} aria-pressed={onlyTodayExpiry} onClick={() => setOnlyTodayExpiry((v) => !v)}><LucideGlyph name="alarm-clock" size={13} /> {t("今日")}・{t("期限")}のみ（{todayExpiry.length}{t("件")}）</button>
          </span>
        )}
        {tomorrowExpiry.length > 0 && (
          <span className="self-end">
            <button className={onlyTomorrow ? BTN : BTN2} aria-pressed={onlyTomorrow} onClick={() => setOnlyTomorrow((v) => !v)}><LucideGlyph name="alarm-clock" size={13} /> {t("明日")}まで（{tomorrowExpiry.length}{t("件")}）</button>
          </span>
        )}
        {(query.trim() !== "" || catFilter !== "" || placeFilter !== "" || unitFilter !== "" || onlyAlert || onlySoon3 || onlySoon7 || onlyOut || onlyLow || onlyNoExpiry || onlyExpired || onlyNoPlace || onlyTodayExpiry || onlyTomorrow || onlySoon30) && (
          <>
            <span className="self-end text-xs text-slate-400">{shown.length}{t("件")} / {items.length}{t("件")}</span>
            <span className="self-end">
              <button className={BTN2} onClick={resetStockFilters}>{t("リセット")}</button>
            </span>
          </>
        )}
        {items.length > 0 && <span className="self-end"><CopyBtn text={csv} label={t("CSVでコピー")} /></span>}
        {items.length > 0 && <span className="self-end"><CopyBtn text={allText} label={t("すべてをコピー")} /></span>}
        {items.length > 0 && <span className="self-end"><button className={BTN2} onClick={() => downloadTextFile(`stockpile-${todayStr()}.csv`, "\uFEFF" + csv)}><LucideGlyph name="download" size={13} /> {t("CSVをダウンロード")}</button></span>}
        {shown.length > 0 && shown.length < items.length && <span className="self-end"><CopyBtn text={shownCsv} label={t("表示中をCSVでコピー")} /></span>}
        {shown.length > 0 && shown.length < items.length && <span className="self-end"><button className={BTN2} onClick={() => downloadTextFile(`stockpile-shown-${todayStr()}.csv`, "\uFEFF" + shownCsv)}><LucideGlyph name="download" size={13} /> {t("表示中をCSVでダウンロード")}</button></span>}
        {shown.length > 0 && shown.length < items.length && <span className="self-end"><CopyBtn text={shownText} label={t("表示中をコピー")} /></span>}
        {shown.length > 0 && shown.length < items.length && (
          <span className="self-end">
            <button className={BTN2} onClick={restockShown}><LucideGlyph name="plus" size={13} /> {t("表示中")} +1（{shown.length}{t("件")}）</button>
          </span>
        )}
        {shown.length > 0 && shown.length < items.length && shown.some((it) => it.qty > 0) && (
          <span className="self-end">
            <button className={BTN2} onClick={consumeShown}>− {t("表示中")} -1（{shown.length}{t("件")}）</button>
          </span>
        )}
        {shown.length > 0 && shown.length < items.length && shown.some((it) => it.qty > 0) && (
          <span className="self-end">
            <button className={BTN2} aria-label={`${t("表示中")}の数量を0にする`} onClick={zeroShownQty}>→0 {t("表示中")}（{shown.length}{t("件")}）</button>
          </span>
        )}
        {shown.length > 0 && shown.length < items.length && place.trim() !== "" && shown.some((it) => it.place !== place.trim()) && (
          <span className="self-end">
            <button className={BTN2} aria-label={`${t("表示中")}の${t("保管場所")}を${place.trim()}に変更`} onClick={assignPlaceToShown}><LucideGlyph name="map-pin" size={13} /> {t("表示中")} {t("保管場所")}→{place.trim()}（{shown.length}{t("件")}）</button>
          </span>
        )}
        {shown.length > 0 && shown.length < items.length && shown.some((it) => it.category !== category) && (
          <span className="self-end">
            <button className={BTN2} aria-label={`${t("表示中")}の${t("カテゴリ")}を${category}に変更`} onClick={assignCategoryToShown}>🏷 {t("表示中")} {t("カテゴリ")}→{category}（{shown.length}{t("件")}）</button>
          </span>
        )}
        {shown.length > 0 && shown.length < items.length && unit.trim() !== "" && shown.some((it) => it.unit !== unit.trim()) && (
          <span className="self-end">
            <button className={BTN2} aria-label={`${t("表示中")}の${t("単位")}を${unit.trim()}に変更`} onClick={assignUnitToShown}><LucideGlyph name="scale" size={13} /> {t("表示中")} {t("単位")}→{unit.trim()}（{shown.length}{t("件")}）</button>
          </span>
        )}
        {shown.length > 0 && shown.length < items.length && Number.isFinite(parseFloat(lowAt)) && parseFloat(lowAt) >= 0 && shown.some((it) => it.lowAt !== parseFloat(lowAt)) && (
          <span className="self-end">
            <button className={BTN2} aria-label={`${t("表示中")}の${t("これ以下で警告")}を${lowAt}に変更`} onClick={assignLowAtToShown}><LucideGlyph name="triangle-alert" size={13} /> {t("表示中")} {t("これ以下で警告")}→{lowAt}（{shown.length}{t("件")}）</button>
          </span>
        )}
        {shown.length > 0 && shown.length < items.length && (
          <span className="self-end">
            <button className={BTN2} aria-label={`${t("表示中")}を複製`} onClick={duplicateShownStock}><LucideGlyph name="copy" size={13} /> {t("表示中")} {t("複製")}（{shown.length}{t("件")}）</button>
          </span>
        )}
        {shown.length > 0 && shown.length < items.length && (
          <span className="self-end">
            <button className={BTN2} onClick={() => deleteStockItems(shown)}><LucideGlyph name="x" size={13} /> {t("表示中")}（{shown.length}{t("件")}）</button>
          </span>
        )}
        {shownWithExpiry.length > 0 && shown.length < items.length && (
          <span className="self-end">
            <button className={BTN2} onClick={() => extendShownExpiry(30)}><LucideGlyph name="rotate-cw" size={13} /> {t("表示中")} {t("期限")} +30{t("日")}（{shownWithExpiry.length}{t("件")}）</button>
          </span>
        )}
        {shoppingMemo && <span className="self-end"><CopyBtn text={shoppingMemo} label={t("買い物メモをコピー")} /></span>}
        {shownShoppingMemo && shownShoppingMemo !== shoppingMemo && <span className="self-end"><CopyBtn text={shownShoppingMemo} label={t("表示中を買い物メモでコピー")} /></span>}
        {expired.length > 0 && (
          <span className="self-end">
            <button className={BTN2} onClick={() => extendAllExpired(30)}><LucideGlyph name="rotate-cw" size={13} /> {t("期限切れ")} +30{t("日")}（{expired.length}{t("件")}）</button>
          </span>
        )}
        {soon7.length > 0 && (
          <span className="self-end">
            <button className={BTN2} onClick={() => extendAllSoon7(30)}><LucideGlyph name="rotate-cw" size={13} /> 7{t("日")}{t("以内")} +30{t("日")}（{soon7.length}{t("件")}）</button>
          </span>
        )}
        {soon.length > 0 && (
          <span className="self-end">
            <button className={BTN2} onClick={() => extendAllSoon30(30)}><LucideGlyph name="rotate-cw" size={13} /> 30{t("日")}{t("以内")} +30{t("日")}（{soon.length}{t("件")}）</button>
          </span>
        )}
        {low.length > 0 && (
          <span className="self-end">
            <button className={BTN2} onClick={restockLow}><LucideGlyph name="plus" size={13} /> {t("残りわずか")} +1（{low.length}{t("件")}）</button>
          </span>
        )}
        {expired.length > 0 && (
          <span className="self-end">
            <button className={BTN2} onClick={clearExpiryForExpired}><LucideGlyph name="x" size={13} /> {t("期限切れ")}→{t("期限なし")}（{expired.length}{t("件")}）</button>
          </span>
        )}
        {noExpiry.length > 0 && (
          <span className="self-end">
            <button className={BTN2} onClick={() => setExpiryForNoExpiry(365)}><LucideGlyph name="rotate-cw" size={13} /> {t("期限なし")}→ +365{t("日")}（{noExpiry.length}{t("件")}）</button>
          </span>
        )}
        {expired.length > 0 && (
          <span className="self-end">
            <button className={BTN2} onClick={() => deleteStockItems(expired)}><LucideGlyph name="x" size={13} /> {t("期限切れ")}（{expired.length}{t("件")}）</button>
          </span>
        )}
        {outOfStock.length > 0 && (
          <span className="self-end">
            <button className={BTN2} onClick={() => deleteStockItems(outOfStock)}><LucideGlyph name="x" size={13} /> {t("数量")} 0（{outOfStock.length}{t("件")}）</button>
          </span>
        )}
      </div>
      {deletedStock.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">{deletedStock.length}{t("件")}</span>
          <button type="button" className={BTN2} onClick={undoDeleteStock}><LucideGlyph name="undo-2" size={13} /> {t("元に戻す")}</button>
          <button type="button" className={BTN2} aria-label="取り消しを消す" onClick={() => setDeletedStock([])}><LucideGlyph name="x" size={13} /></button>
        </div>
      )}
      {shown.length > 0 && shown.length < items.length && (
        <p className="text-xs text-slate-400">{t("表示中")}：{shown.length}{t("品目")} ／ {t("合計")} {shownQtyTotal} ／ {t("期限切れ")} {shownExpiredCount}{t("件")} ／ {t("残りわずか")} {shownLowCount}{t("件")} ／ 30{t("日")}{t("以内")} {shownSoonCount}{t("件")}</p>
      )}
      <div className="flex flex-col gap-1">
        {shown.length === 0 && <p className="text-sm text-slate-400">{items.length === 0 ? t("まだ品目が登録されていません。") : t("条件に合う品目がありません。")}</p>}
        {visibleStock.map((it) => {
          const state = it.remain !== null && it.remain < 0 ? "expired" : it.remain !== null && it.remain <= 30 ? "soon" : it.qty <= it.lowAt ? "low" : "ok";
          return (
            <div key={it.id} className={`flex flex-wrap items-center gap-2 rounded-2xl px-3 py-2 ring-1 ${editingStockId === it.id ? "bg-sky-500/10 ring-sky-400/60" : state === "expired" ? "bg-rose-500/10 ring-rose-500/50" : state === "soon" || state === "low" ? "bg-amber-500/10 ring-amber-500/50" : "bg-slate-800/60 ring-slate-700"}`}>
              <span className="min-w-24 flex-1">{it.name}
                <span className="block text-xs text-slate-400">{it.category}{it.place ? ` ／ ${it.place}` : ""}{it.expiry ? ` ／ ${t("期限")} ${it.expiry.replaceAll("-", "/")}${it.remain !== null && it.remain > 30 ? `・${t("残り")} ${it.remain}${t("日")}` : ""}` : ` ／ ${t("期限なし")}`}</span>
              </span>
              {editingStockId === it.id && <span className="text-xs font-semibold text-sky-300"><LucideGlyph name="pencil" size={12} /> {t("編集")}</span>}
              {state === "expired" && <span className="text-sm font-semibold text-rose-300"><LucideGlyph name="triangle-alert" size={13} /> {t("期限切れ")}（{-it.remain!}{t("日経過")}）</span>}
              {state === "soon" && <span className="text-sm font-semibold text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> {t("残り")} {it.remain}{t("日")}</span>}
              {state === "low" && <span className="text-sm font-semibold text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> {t("残りわずか")}</span>}
              <span className="flex items-center gap-1">
                <button className={BTN2} aria-label={`${it.name}を減らす`} onClick={() => bump(it.id, -1)}>−</button>
                <span className="min-w-14 text-center font-mono text-sm">{it.qty}{it.unit}</span>
                <button className={BTN2} aria-label={`${it.name}を増やす`} onClick={() => bump(it.id, 1)}>＋</button>
              </span>
              {it.qty < it.lowAt && <button className={BTN2} aria-label={`${it.name}を${t("これ以下で警告")}まで補充`} onClick={() => setItems((p) => p.map((x) => (x.id === it.id ? { ...x, qty: x.lowAt } : x)))}><LucideGlyph name="triangle-alert" size={12} />→{it.lowAt}{it.unit}</button>}
              <span className="flex items-center gap-1">
                <button className={BTN2} aria-label={`${it.name}の${t("これ以下で警告")}を1下げる`} onClick={() => bumpLowAt(it.id, -1)}>−</button>
                <span className="text-xs text-slate-400"><LucideGlyph name="triangle-alert" size={12} />{it.lowAt}</span>
                <button className={BTN2} aria-label={`${it.name}の${t("これ以下で警告")}を1上げる`} onClick={() => bumpLowAt(it.id, 1)}>＋</button>
              </span>
              {it.qty > 0 && <button className={BTN2} aria-label={`${it.name}の数量を0にする`} title={t("数量")} onClick={() => setItems((p) => p.map((x) => (x.id === it.id ? { ...x, qty: 0 } : x)))}>→0</button>}
              {it.expiry && <button className={BTN2} aria-label={`${it.name}の期限を7日短縮`} title={t("賞味期限")} onClick={() => extendExpiry(it, -7)}>-7{t("日")}</button>}
              {it.expiry && <button className={BTN2} aria-label={`${it.name}の期限を7日延長`} title={t("賞味期限")} onClick={() => extendExpiry(it, 7)}>+7{t("日")}</button>}
              {it.expiry && <button className={BTN2} aria-label={`${it.name}の期限を30日延長`} title={t("賞味期限")} onClick={() => extendExpiry(it, 30)}>+30{t("日")}</button>}
              {it.expiry && <button className={BTN2} aria-label={`${it.name}の期限をなしにする`} onClick={() => setItems((p) => p.map((x) => (x.id === it.id ? { ...x, expiry: "" } : x)))}>{t("期限なし")}</button>}
              {!it.expiry && <button className={BTN2} aria-label={`${it.name}の期限を365日後に設定`} title={t("賞味期限")} onClick={() => setItems((p) => p.map((x) => (x.id === it.id ? { ...x, expiry: todayStr(365) } : x)))}>+365{t("日")}</button>}
              <button className={BTN2} aria-label={`${it.name}の${t("カテゴリ")}を${nextStockCategory(it.category)}に変更`} onClick={() => cycleStockCategory(it.id)}>{t("カテゴリ")}→{nextStockCategory(it.category)}</button>
              {units.length > 1 && <button className={BTN2} aria-label={`${it.name}の${t("単位")}を${nextStockUnit(it.unit)}に変更`} onClick={() => cycleStockUnit(it.id)}>{t("単位")}→{nextStockUnit(it.unit)}</button>}
              {it.place.trim() !== "" && <button className={BTN2} aria-label={`${it.name}の${t("保管場所")}を消す`} onClick={() => setItems((p) => p.map((x) => (x.id === it.id ? { ...x, place: "" } : x)))}><LucideGlyph name="x" size={13} /> {t("保管場所")}</button>}
              <button className={BTN2} onClick={() => startStockEdit(it)}>{t("編集")}</button>
              <button className={BTN2} aria-label={`${it.name}を複製`} onClick={() => duplicateStock(it)}>{t("複製")}</button>
              <CopyBtn text={`・${it.name}（${it.category}／${it.qty}${it.unit}${it.place ? `／${it.place}` : ""}${it.expiry ? `／${t("期限")} ${it.expiry.replaceAll("-", "/")}${it.remain !== null ? `・${t("残り")} ${it.remain}${t("日")}` : ""}` : `／${t("期限なし")}`}）`} label={t("コピー")} />
              <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${it.name}を削除`} onClick={() => deleteStockItems([it])}><LucideGlyph name="x" size={13} /></button>
            </div>
          );
        })}
        {shown.length > 100 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">{visibleStock.length}{t("件")} / {shown.length}{t("件")}</span>
            <button type="button" className={BTN2} aria-pressed={showAllStock} onClick={() => setShowAllStock((v) => !v)}>{showAllStock ? t("100件まで表示") : t("すべて表示")}</button>
          </div>
        )}
      </div>
      {catTotals.length > 0 && (
        <div>
          <div className={SECT}>{t("カテゴリ別集計")}</div>
          <div className="mt-1 flex flex-col gap-1">
            {catTotals.map(([cat, tot]) => (
              <button
                key={cat}
                type="button"
                aria-pressed={catFilter === cat}
                onClick={() => setCatFilter((p) => (p === cat ? "" : cat))}
                className={`flex w-full flex-wrap items-center gap-2 rounded-xl px-3 py-1.5 text-left ring-1 ${catFilter === cat ? "bg-amber-500/15 ring-amber-400/60" : "bg-slate-800/60 ring-slate-700"} transition active:scale-[0.98]`}
              >
                <span className="flex-1 text-sm">{cat}</span>
                <span className="font-mono text-sm">{tot.count}{t("品目")} ／ {t("合計")} {tot.qty}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {placeTotals.length > 0 && (
        <div>
          <div className={SECT}>{t("保管場所別集計")}</div>
          <div className="mt-1 flex flex-col gap-1">
            {placeTotals.map(([place, tot]) => (
              <button
                key={place}
                type="button"
                aria-pressed={placeFilter === place}
                onClick={() => setPlaceFilter((p) => (p === place ? "" : place))}
                className={`flex w-full flex-wrap items-center gap-2 rounded-xl px-3 py-1.5 text-left ring-1 ${placeFilter === place ? "bg-amber-500/15 ring-amber-400/60" : "bg-slate-800/60 ring-slate-700"} transition active:scale-[0.98]`}
              >
                <span className="flex-1 text-sm">{place}</span>
                <span className="font-mono text-sm">{tot.count}{t("品目")} ／ {t("合計")} {tot.qty}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {unitTotals.length > 1 && (
        <div>
          <div className={SECT}>{t("単位別集計")}</div>
          <div className="mt-1 flex flex-col gap-1">
            {unitTotals.map(([unit, tot]) => (
              <button
                key={unit}
                type="button"
                aria-pressed={unitFilter === unit}
                onClick={() => setUnitFilter((p) => (p === unit ? "" : unit))}
                className={`flex w-full flex-wrap items-center gap-2 rounded-xl px-3 py-1.5 text-left ring-1 ${unitFilter === unit ? "bg-amber-500/15 ring-amber-400/60" : "bg-slate-800/60 ring-slate-700"} transition active:scale-[0.98]`}
              >
                <span className="flex-1 text-sm">{unit}</span>
                <span className="font-mono text-sm">{tot.count}{t("品目")} ／ {t("合計")} {tot.qty}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div ref={stockFormRef} className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{editingStockId !== null ? t("記録を編集") : t("品目を追加")}</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <input className={`${IN} min-w-32 flex-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("品目名（例：米）")} onKeyDown={(e) => e.key === "Enter" && add()} list="stockpile-names" />
          <datalist id="stockpile-names">
            {names.map((n) => <option key={n} value={n} />)}
          </datalist>
          <label className={LBL}>{t("カテゴリ")}
            <select className={`${IN} w-32`} value={category} onChange={(e) => setCategory(e.target.value)}>
              {STOCK_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("数量")}
            <input className={`${IN} w-24 font-mono`} type="number" min="0" step="0.5" value={qty} onChange={(e) => setQty(e.target.value)} />
          </label>
          <span className="flex items-end gap-1">
            {[1, 2, 3, 5, 10].map((n) => (
              <button key={n} type="button" className={qty === String(n) ? BTN : BTN2} aria-pressed={qty === String(n)} onClick={() => setQty(String(n))}>{n}</button>
            ))}
          </span>
          <label className={LBL}>{t("単位")}
            <input className={`${IN} w-20`} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder={t("個")} list="stockpile-units" />
          </label>
          <datalist id="stockpile-units">
            {units.map((u) => <option key={u} value={u} />)}
          </datalist>
          <label className={LBL}>{t("賞味期限")}
            <input className={`${IN} w-40 font-mono`} type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
          </label>
          <span className="flex items-end gap-1">
            <button type="button" className={expiry === "" ? BTN : BTN2} aria-pressed={expiry === ""} onClick={() => setExpiry("")}>{t("期限なし")}</button>
            <button type="button" className={expiry === todayStr() ? BTN : BTN2} aria-pressed={expiry === todayStr()} onClick={() => setExpiry(todayStr())}>{t("今日")}</button>
            <button type="button" className={expiry === todayStr(1) ? BTN : BTN2} aria-pressed={expiry === todayStr(1)} onClick={() => setExpiry(todayStr(1))}>{t("明日")}</button>
            {[30, 90, 180, 365].map((n) => (
              <button key={n} type="button" className={BTN2} onClick={() => setExpiry(todayStr(n))}>+{n}{t("日")}</button>
            ))}
          </span>
          {expiry !== "" && (daysUntil(expiry) ?? 0) < 0 && <span className="self-end text-sm font-semibold text-rose-300"><LucideGlyph name="triangle-alert" size={13} /> {t("期限切れ")}（{-(daysUntil(expiry) ?? 0)}{t("日経過")}）</span>}
          <input className={`${IN} min-w-28 flex-1`} value={place} onChange={(e) => setPlace(e.target.value)} placeholder={t("保管場所（例：キッチン棚）")} onKeyDown={(e) => e.key === "Enter" && add()} list="stockpile-places" />
          <datalist id="stockpile-places">
            {places.map((p) => <option key={p} value={p} />)}
          </datalist>
          <label className={LBL}>{t("これ以下で警告")}
            <input className={`${IN} w-24 font-mono`} type="number" min="0" step="0.5" value={lowAt} onChange={(e) => setLowAt(e.target.value)} />
          </label>
          <button className={`${BTN} self-end`} onClick={add}>{editingStockId !== null ? t("保存") : t("追加")}</button>
          {editingStockId !== null && <button className={`${BTN2} self-end`} onClick={resetStockForm}>{t("キャンセル")}</button>}
          {editingStockId === null && (
            <label className="flex items-center gap-1 self-end text-xs text-slate-400">
              <input type="checkbox" checked={keepStockForm} onChange={(e) => setKeepStockForm(e.target.checked)} />
              {t("連続追加")}（{t("カテゴリ")}・{t("保管場所")}・{t("賞味期限")}を保持）
            </label>
          )}
        </div>
        {dupNameItems.length > 0 && (
          <button type="button" className="mt-2 block text-left text-xs font-semibold text-amber-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setQuery(name.trim())}>
            <LucideGlyph name="triangle-alert" size={13} /> {t("同名の品目が既にあります")}：{name.trim()}（{dupNameItems.length}{t("件")} ／ {t("合計")} {dupNameQty}）
          </button>
        )}
      </div>
    </div>
  );
}

/* ---------------- 育児記録 ---------------- */
export type BabyKind = "breast" | "milk" | "diaper" | "sleep" | "temp";
export interface BabyEntry {
  id: number; at: string; kind: BabyKind;
  side?: string; minutes?: number; ml?: number; diaper?: string; temp?: number; memo: string;
}
const BABY_KIND_LABEL: Record<BabyKind, string> = { breast: "授乳", milk: "ミルク", diaper: "おむつ", sleep: "睡眠", temp: "体温" };
function nowLocal(): string {
  const d = new Date();
  return `${todayStr()}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function minutesAgoLocal(mins: number): string {
  const d = new Date(Date.now() - mins * 60000);
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `${date}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function fmtElapsed(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(min / 60);
  return h > 0 ? `${h}時間${min % 60}分` : `${min}分`;
}
export function BabylogApp() {
  const [entries, setEntries] = useLocal<BabyEntry[]>("webos.babylog.entries.v1", []);
  const [kind, setKind] = useState<BabyKind>("breast");
  const [at, setAt] = useState(nowLocal());
  const [side, setSide] = useState("左");
  const [minutes, setMinutes] = useState("10");
  const [ml, setMl] = useState("100");
  const [diaper, setDiaper] = useState("おしっこ");
  const [temp, setTemp] = useState("36.8");
  const [memo, setMemo] = useState("");
  const [kindFilter, setKindFilter] = useState<BabyKind | "">("");
  const [babyQuery, setBabyQuery] = useState("");
  const [todayOnly, setTodayOnly] = useState(false);
  const [yesterdayOnly, setYesterdayOnly] = useState(false);
  const [babyWeekOnly, setBabyWeekOnly] = useState(false);
  const [babyMonthOnly, setBabyMonthOnly] = useState(false);
  const [last24hOnly, setLast24hOnly] = useState(false);
  const [last7dOnly, setLast7dOnly] = useState(false);
  const [last30dOnly, setLast30dOnly] = useState(false);
  const [babyLastWeekOnly, setBabyLastWeekOnly] = useState(false);
  const [onlyFever, setOnlyFever] = useState(false);
  const [onlyPoop, setOnlyPoop] = useState(false);
  const [onlyMemoBaby, setOnlyMemoBaby] = useState(false);
  const [onlyNoMemoBaby, setOnlyNoMemoBaby] = useState(false);
  const [babyDateFilter, setBabyDateFilter] = useState("");
  const [showAllBaby, setShowAllBaby] = useState(false);
  const [babySort, setBabySort] = useLocal<"newest" | "oldest">("webos.babylog.sort.v1", "newest");
  const [quickBack, setQuickBack] = useState(0);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deletedEntries, setDeletedEntries] = useState<BabyEntry[]>([]);
  const babyFormRef = useRef<HTMLDivElement | null>(null);
  const undoDeleteEntries = () => {
    if (deletedEntries.length === 0) return;
    setEntries((p) => [...p, ...deletedEntries.filter((d) => !p.some((x) => x.id === d.id))]);
    setDeletedEntries([]);
  };
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((v) => v + 1), 60000);
    return () => clearInterval(id);
  }, []);

  const sortedDesc = useMemo(() => [...entries].sort((a, b) => b.at.localeCompare(a.at)), [entries]);
  const sorted = useMemo(
    () => (babySort === "newest" ? sortedDesc : [...entries].sort((a, b) => a.at.localeCompare(b.at))),
    [entries, sortedDesc, babySort],
  );
  const kindCounts = useMemo(() => {
    const map = new Map<BabyKind, number>();
    for (const e of entries) map.set(e.kind, (map.get(e.kind) ?? 0) + 1);
    return map;
  }, [entries]);
  const todays = useMemo(() => entries.filter((e) => e.at.startsWith(todayStr())), [entries]);
  const yesterdays = useMemo(() => entries.filter((e) => e.at.startsWith(todayStr(-1))), [entries]);
  const yesterdaySummary = useMemo(() => ({
    breast: yesterdays.filter((e) => e.kind === "breast").length,
    milkMl: yesterdays.filter((e) => e.kind === "milk").reduce((s, e) => s + (e.ml ?? 0), 0),
    diaper: yesterdays.filter((e) => e.kind === "diaper").length,
    sleepMin: yesterdays.filter((e) => e.kind === "sleep").reduce((s, e) => s + (e.minutes ?? 0), 0),
  }), [yesterdays]);
  const shownEntries = useMemo(
    () => sorted.filter((e) => {
      if (kindFilter && e.kind !== kindFilter) return false;
      if (babyDateFilter && !e.at.startsWith(babyDateFilter)) return false;
      if (todayOnly && !e.at.startsWith(todayStr())) return false;
      if (yesterdayOnly && !e.at.startsWith(todayStr(-1))) return false;
      if (babyWeekOnly && !(e.at.slice(0, 10) >= mondayOf(todayStr()) && e.at.slice(0, 10) <= todayStr())) return false;
      if (babyMonthOnly && !e.at.startsWith(todayStr().slice(0, 7))) return false;
      if (last24hOnly && e.at < minutesAgoLocal(1440)) return false;
      if (last7dOnly && !(e.at.slice(0, 10) >= todayStr(-6) && e.at.slice(0, 10) <= todayStr())) return false;
      if (last30dOnly && !(e.at.slice(0, 10) >= todayStr(-29) && e.at.slice(0, 10) <= todayStr())) return false;
      if (babyLastWeekOnly && !(e.at.slice(0, 10) >= mondayOf(todayStr(-7)) && e.at.slice(0, 10) < mondayOf(todayStr()))) return false;
      if (onlyFever && !(e.kind === "temp" && (e.temp ?? 0) >= 37.5)) return false;
      if (onlyPoop && !(e.kind === "diaper" && (e.diaper === "うんち" || e.diaper === "両方"))) return false;
      if (onlyMemoBaby && e.memo.trim() === "") return false;
      if (onlyNoMemoBaby && e.memo.trim() !== "") return false;
      const q = babyQuery.trim().toLowerCase();
      if (q && ![e.memo, BABY_KIND_LABEL[e.kind], e.side ?? "", e.diaper ?? ""].join(" ").toLowerCase().includes(q)) return false;
      return true;
    }),
    [sorted, kindFilter, babyDateFilter, todayOnly, yesterdayOnly, babyWeekOnly, babyMonthOnly, last24hOnly, last7dOnly, last30dOnly, babyLastWeekOnly, onlyFever, onlyPoop, onlyMemoBaby, onlyNoMemoBaby, babyQuery],
  );
  const last24hEntries = useMemo(() => entries.filter((e) => e.at >= minutesAgoLocal(1440)), [entries]);
  const last24hCount = last24hEntries.length;
  const last7dCount = useMemo(() => entries.filter((e) => e.at.slice(0, 10) >= todayStr(-6) && e.at.slice(0, 10) <= todayStr()).length, [entries]);
  const last7dEntries = useMemo(() => entries.filter((e) => e.at.slice(0, 10) >= todayStr(-6) && e.at.slice(0, 10) <= todayStr()), [entries]);
  const last7dSummary = useMemo(() => ({
    breast: last7dEntries.filter((e) => e.kind === "breast").length,
    milkMl: last7dEntries.filter((e) => e.kind === "milk").reduce((s, e) => s + (e.ml ?? 0), 0),
    diaper: last7dEntries.filter((e) => e.kind === "diaper").length,
    sleepMin: last7dEntries.filter((e) => e.kind === "sleep").reduce((s, e) => s + (e.minutes ?? 0), 0),
  }), [last7dEntries]);
  const last30dCount = useMemo(() => entries.filter((e) => e.at.slice(0, 10) >= todayStr(-29) && e.at.slice(0, 10) <= todayStr()).length, [entries]);
  const last30dEntries = useMemo(() => entries.filter((e) => e.at.slice(0, 10) >= todayStr(-29) && e.at.slice(0, 10) <= todayStr()), [entries]);
  const last30dSummary = useMemo(() => ({
    breast: last30dEntries.filter((e) => e.kind === "breast").length,
    milkMl: last30dEntries.filter((e) => e.kind === "milk").reduce((s, e) => s + (e.ml ?? 0), 0),
    diaper: last30dEntries.filter((e) => e.kind === "diaper").length,
    sleepMin: last30dEntries.filter((e) => e.kind === "sleep").reduce((s, e) => s + (e.minutes ?? 0), 0),
  }), [last30dEntries]);
  const last24hSummary = useMemo(() => ({
    breast: last24hEntries.filter((e) => e.kind === "breast").length,
    milkMl: last24hEntries.filter((e) => e.kind === "milk").reduce((s, e) => s + (e.ml ?? 0), 0),
    diaper: last24hEntries.filter((e) => e.kind === "diaper").length,
    sleepMin: last24hEntries.filter((e) => e.kind === "sleep").reduce((s, e) => s + (e.minutes ?? 0), 0),
  }), [last24hEntries]);
  const babyLastWeekCount = useMemo(() => entries.filter((e) => e.at.slice(0, 10) >= mondayOf(todayStr(-7)) && e.at.slice(0, 10) < mondayOf(todayStr())).length, [entries]);
  const babyLastWeekEntries = useMemo(() => entries.filter((e) => e.at.slice(0, 10) >= mondayOf(todayStr(-7)) && e.at.slice(0, 10) < mondayOf(todayStr())), [entries]);
  const babyLastWeekSummary = useMemo(() => ({
    breast: babyLastWeekEntries.filter((e) => e.kind === "breast").length,
    milkMl: babyLastWeekEntries.filter((e) => e.kind === "milk").reduce((s, e) => s + (e.ml ?? 0), 0),
    diaper: babyLastWeekEntries.filter((e) => e.kind === "diaper").length,
    sleepMin: babyLastWeekEntries.filter((e) => e.kind === "sleep").reduce((s, e) => s + (e.minutes ?? 0), 0),
  }), [babyLastWeekEntries]);
  const babyWeekCount = useMemo(() => entries.filter((e) => e.at.slice(0, 10) >= mondayOf(todayStr()) && e.at.slice(0, 10) <= todayStr()).length, [entries]);
  const babyWeekEntries = useMemo(() => entries.filter((e) => e.at.slice(0, 10) >= mondayOf(todayStr()) && e.at.slice(0, 10) <= todayStr()), [entries]);
  const babyWeekSummary = useMemo(() => ({
    breast: babyWeekEntries.filter((e) => e.kind === "breast").length,
    milkMl: babyWeekEntries.filter((e) => e.kind === "milk").reduce((s, e) => s + (e.ml ?? 0), 0),
    diaper: babyWeekEntries.filter((e) => e.kind === "diaper").length,
    sleepMin: babyWeekEntries.filter((e) => e.kind === "sleep").reduce((s, e) => s + (e.minutes ?? 0), 0),
  }), [babyWeekEntries]);
  const babyMonthCount = useMemo(() => entries.filter((e) => e.at.startsWith(todayStr().slice(0, 7))).length, [entries]);
  const babyMonthEntries = useMemo(() => entries.filter((e) => e.at.startsWith(todayStr().slice(0, 7))), [entries]);
  const babyMonthSummary = useMemo(() => ({
    breast: babyMonthEntries.filter((e) => e.kind === "breast").length,
    milkMl: babyMonthEntries.filter((e) => e.kind === "milk").reduce((s, e) => s + (e.ml ?? 0), 0),
    diaper: babyMonthEntries.filter((e) => e.kind === "diaper").length,
    sleepMin: babyMonthEntries.filter((e) => e.kind === "sleep").reduce((s, e) => s + (e.minutes ?? 0), 0),
  }), [babyMonthEntries]);
  const summary = useMemo(() => ({
    breast: todays.filter((e) => e.kind === "breast").length,
    milkMl: todays.filter((e) => e.kind === "milk").reduce((s, e) => s + (e.ml ?? 0), 0),
    milkCount: todays.filter((e) => e.kind === "milk").length,
    diaper: todays.filter((e) => e.kind === "diaper").length,
    sleepMin: todays.filter((e) => e.kind === "sleep").reduce((s, e) => s + (e.minutes ?? 0), 0),
    sleepCount: todays.filter((e) => e.kind === "sleep").length,
  }), [todays]);
  const lastFeed = useMemo(() => {
    const feeds = entries.filter((e) => e.kind === "breast" || e.kind === "milk").sort((a, b) => b.at.localeCompare(a.at));
    return feeds[0] ?? null;
  }, [entries]);
  const lastFeedElapsed = lastFeed ? fmtElapsed(Date.now() - new Date(lastFeed.at).getTime()) : null;
  const lastDiaper = useMemo(() => sortedDesc.find((e) => e.kind === "diaper") ?? null, [sortedDesc]);
  const lastDiaperElapsed = lastDiaper ? fmtElapsed(Date.now() - new Date(lastDiaper.at).getTime()) : null;
  const breastBreakdown = useMemo(() => ({
    left: todays.filter((e) => e.kind === "breast" && e.side === "左").length,
    right: todays.filter((e) => e.kind === "breast" && e.side === "右").length,
    both: todays.filter((e) => e.kind === "breast" && e.side === "両方").length,
    minutes: todays.filter((e) => e.kind === "breast").reduce((s, e) => s + (e.minutes ?? 0), 0),
  }), [todays]);
  const diaperBreakdown = useMemo(() => ({
    pee: todays.filter((e) => e.kind === "diaper" && e.diaper === "おしっこ").length,
    poop: todays.filter((e) => e.kind === "diaper" && e.diaper === "うんち").length,
    both: todays.filter((e) => e.kind === "diaper" && e.diaper === "両方").length,
  }), [todays]);
  const todayFeedIntervalMin = useMemo(() => {
    const times = todays
      .filter((e) => e.kind === "breast" || e.kind === "milk")
      .map((e) => new Date(e.at).getTime())
      .filter((v) => Number.isFinite(v))
      .sort((a, b) => a - b);
    if (times.length < 2) return null;
    let total = 0;
    for (let i = 1; i < times.length; i++) total += times[i] - times[i - 1];
    return Math.round(total / (times.length - 1) / 60000);
  }, [todays]);
  const lastSleep = useMemo(() => sortedDesc.find((e) => e.kind === "sleep") ?? null, [sortedDesc]);
  const lastSleepElapsed = lastSleep ? fmtElapsed(Date.now() - new Date(lastSleep.at).getTime()) : null;
  const feverCount = useMemo(() => entries.filter((e) => e.kind === "temp" && (e.temp ?? 0) >= 37.5).length, [entries]);
  const poopCount = useMemo(() => entries.filter((e) => e.kind === "diaper" && (e.diaper === "うんち" || e.diaper === "両方")).length, [entries]);
  const babyMemoCount = useMemo(() => entries.filter((e) => e.memo.trim() !== "").length, [entries]);
  const babyNoMemoCount = useMemo(() => entries.filter((e) => e.memo.trim() === "").length, [entries]);
  const todayTemps = useMemo(() => todays.filter((e) => e.kind === "temp" && e.temp !== undefined), [todays]);
  const todayMaxTemp = todayTemps.length > 0 ? Math.max(...todayTemps.map((e) => e.temp!)) : null;
  const todayMinTemp = todayTemps.length > 0 ? Math.min(...todayTemps.map((e) => e.temp!)) : null;
  const todayAvgTemp = todayTemps.length > 0 ? todayTemps.reduce((s, e) => s + e.temp!, 0) / todayTemps.length : null;
  const lastTemp = useMemo(() => sortedDesc.find((e) => e.kind === "temp") ?? null, [sortedDesc]);
  const lastTempElapsed = lastTemp ? fmtElapsed(Date.now() - new Date(lastTemp.at).getTime()) : null;
  const lastBreast = useMemo(() => sortedDesc.find((e) => e.kind === "breast") ?? null, [sortedDesc]);
  const nextBreastSide = lastBreast?.side === "左" ? "右" : lastBreast?.side === "右" ? "左" : null;

  const resetForm = () => { setEditingId(null); setAt(nowLocal()); setMemo(""); };
  const save = () => {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(at)) return;
    const base: BabyEntry = { id: editingId ?? Date.now(), at, kind, memo: memo.trim() };
    if (kind === "breast") { base.side = side; base.minutes = Math.max(0, parseInt(minutes, 10) || 0); }
    if (kind === "milk") base.ml = Math.max(0, parseInt(ml, 10) || 0);
    if (kind === "diaper") base.diaper = diaper;
    if (kind === "sleep") base.minutes = Math.max(0, parseInt(minutes, 10) || 0);
    if (kind === "temp") {
      const tv = parseFloat(temp);
      if (!Number.isFinite(tv)) return;
      base.temp = tv;
    }
    setEntries((p) => (editingId !== null ? p.map((e) => (e.id === editingId ? base : e)) : [...p, base]));
    resetForm();
  };
  const repeatEntry = (e: BabyEntry) =>
    setEntries((p) => [...p, { ...e, id: Math.max(0, ...p.map((x) => x.id)) + 1, at: nowLocal() }]);
  const duplicateEntrySameTime = (e: BabyEntry) =>
    setEntries((p) => [...p, { ...e, id: Math.max(0, ...p.map((x) => x.id)) + 1 }]);
  const quickAt = () => (quickBack > 0 ? minutesAgoLocal(quickBack) : nowLocal());
  const quickAtLabel = quickBack > 0 ? `${quickBack}分前の時刻` : "今の時刻";
  const quickDiaper = (d: string) =>
    setEntries((p) => [...p, { id: Math.max(0, ...p.map((x) => x.id)) + 1, at: quickAt(), kind: "diaper" as BabyKind, diaper: d, memo: "" }]);
  const quickMilk = () =>
    setEntries((p) => [...p, { id: Math.max(0, ...p.map((x) => x.id)) + 1, at: quickAt(), kind: "milk" as BabyKind, ml: Math.max(0, parseInt(ml, 10) || 0), memo: "" }]);
  const quickBreast = () =>
    setEntries((p) => [...p, { id: Math.max(0, ...p.map((x) => x.id)) + 1, at: quickAt(), kind: "breast" as BabyKind, side, minutes: Math.max(0, parseInt(minutes, 10) || 0), memo: "" }]);
  const quickBreastSide = (s: string) =>
    setEntries((p) => [...p, { id: Math.max(0, ...p.map((x) => x.id)) + 1, at: quickAt(), kind: "breast" as BabyKind, side: s, minutes: Math.max(0, parseInt(minutes, 10) || 0), memo: "" }]);
  const quickSleep = () =>
    setEntries((p) => [...p, { id: Math.max(0, ...p.map((x) => x.id)) + 1, at: quickAt(), kind: "sleep" as BabyKind, minutes: Math.max(0, parseInt(minutes, 10) || 0), memo: "" }]);
  const quickTemp = () => {
    const tv = parseFloat(temp);
    if (!Number.isFinite(tv)) return;
    setEntries((p) => [...p, { id: Math.max(0, ...p.map((x) => x.id)) + 1, at: quickAt(), kind: "temp" as BabyKind, temp: tv, memo: "" }]);
  };
  const bumpEntryValue = (id: number, delta: number) =>
    setEntries((p) => p.map((e) => {
      if (e.id !== id) return e;
      if (e.kind === "milk") return { ...e, ml: Math.max(0, (e.ml ?? 0) + delta) };
      if (e.kind === "breast" || e.kind === "sleep") return { ...e, minutes: Math.max(0, (e.minutes ?? 0) + delta) };
      return e;
    }));
  const bumpEntryTemp = (id: number, delta: number) =>
    setEntries((p) => p.map((e) => (e.id === id && e.kind === "temp" && e.temp !== undefined ? { ...e, temp: Math.round((e.temp + delta) * 10) / 10 } : e)));
  const cycleDiaper = (id: number) =>
    setEntries((p) => p.map((e) => {
      if (e.id !== id || e.kind !== "diaper") return e;
      const order = ["おしっこ", "うんち", "両方"];
      const next = order[(order.indexOf(e.diaper ?? "おしっこ") + 1) % order.length];
      return { ...e, diaper: next };
    }));
  const cycleBreastSide = (id: number) =>
    setEntries((p) => p.map((e) => {
      if (e.id !== id || e.kind !== "breast") return e;
      const order = ["左", "右", "両方"];
      const next = order[(order.indexOf(e.side ?? "左") + 1) % order.length];
      return { ...e, side: next };
    }));
  const shiftEntryTime = (id: number, deltaMin: number) =>
    setEntries((p) => p.map((e) => {
      if (e.id !== id) return e;
      const d = new Date(e.at);
      if (Number.isNaN(d.getTime())) return e;
      d.setMinutes(d.getMinutes() + deltaMin);
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return { ...e, at: `${date}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` };
    }));
  const clearMemoForShown = () => {
    const ids = new Set(shownEntries.filter((e) => e.memo.trim() !== "").map((e) => e.id));
    if (ids.size === 0) return;
    setEntries((p) => p.map((e) => (ids.has(e.id) ? { ...e, memo: "" } : e)));
  };
  const repeatShownEntries = () => {
    if (shownEntries.length === 0) return;
    const atNow = nowLocal();
    setEntries((p) => {
      let nextId = Math.max(0, ...p.map((x) => x.id));
      const copies = shownEntries.map((e) => ({ ...e, id: ++nextId, at: atNow }));
      return [...p, ...copies];
    });
  };
  const shiftShownEntriesTime = (deltaMin: number) => {
    const ids = new Set(shownEntries.map((e) => e.id));
    setEntries((p) => p.map((e) => {
      if (!ids.has(e.id)) return e;
      const d = new Date(e.at);
      if (Number.isNaN(d.getTime())) return e;
      d.setMinutes(d.getMinutes() + deltaMin);
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return { ...e, at: `${date}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` };
    }));
  };
  const startEdit = (e: BabyEntry) => {
    setEditingId(e.id);
    setKind(e.kind);
    setAt(e.at);
    setMemo(e.memo);
    if (e.side) setSide(e.side);
    if (e.minutes !== undefined) setMinutes(String(e.minutes));
    if (e.ml !== undefined) setMl(String(e.ml));
    if (e.diaper) setDiaper(e.diaper);
    if (e.temp !== undefined) setTemp(String(e.temp));
    babyFormRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const describe = (e: BabyEntry): string => {
    if (e.kind === "breast") return `${t("授乳")}（${e.side ?? ""}・${e.minutes ?? 0}${t("分")}）`;
    if (e.kind === "milk") return `${t("ミルク")} ${e.ml ?? 0}ml`;
    if (e.kind === "diaper") return `${t("おむつ")}（${e.diaper ?? ""}）`;
    if (e.kind === "sleep") return `${t("睡眠")} ${e.minutes ?? 0}${t("分")}`;
    return `${t("体温")} ${e.temp ?? ""}℃`;
  };
  const csv = [
    "datetime,kind,detail,memo",
    ...sorted.map((e) => [e.at.replace("T", " "), BABY_KIND_LABEL[e.kind], describe(e).replace(/[（）]/g, ""), e.memo].map(csvCell).join(",")),
  ].join("\n");
  const shownCsv = [
    "datetime,kind,detail,memo",
    ...shownEntries.map((e) => [e.at.replace("T", " "), BABY_KIND_LABEL[e.kind], describe(e).replace(/[（）]/g, ""), e.memo].map(csvCell).join(",")),
  ].join("\n");
  const shownText = shownEntries
    .map((e) => `${e.at.slice(5).replace("-", "/").replace("T", " ")} ${describe(e)}${e.memo ? ` ${e.memo}` : ""}`)
    .join("\n");
  const todaySummaryText = `${t("今日")}（${todayStr().replaceAll("-", "/")}）：${t("授乳")} ${summary.breast}${t("回")} ／ ${t("ミルク")} ${summary.milkMl}ml ／ ${t("おむつ")} ${summary.diaper}${t("回")} ／ ${t("睡眠")} ${fmtElapsed(summary.sleepMin * 60000)}${todayMaxTemp !== null ? ` ／ ${t("体温")} ${t("最高")} ${todayMaxTemp.toFixed(1)}℃` : ""}`;
  const shownSummary = useMemo(() => {
    const shownTemps = shownEntries.filter((e) => e.kind === "temp" && e.temp !== undefined);
    return {
      breast: shownEntries.filter((e) => e.kind === "breast").length,
      milkMl: shownEntries.filter((e) => e.kind === "milk").reduce((s, e) => s + (e.ml ?? 0), 0),
      diaper: shownEntries.filter((e) => e.kind === "diaper").length,
      sleepMin: shownEntries.filter((e) => e.kind === "sleep").reduce((s, e) => s + (e.minutes ?? 0), 0),
      temp: shownEntries.filter((e) => e.kind === "temp").length,
      maxTemp: shownTemps.length > 0 ? Math.max(...shownTemps.map((e) => e.temp!)) : null,
    };
  }, [shownEntries]);
  const shownSummaryText = `${t("表示中")}（${shownEntries.length}${t("件")}）：${t("授乳")} ${shownSummary.breast}${t("回")} ／ ${t("ミルク")} ${shownSummary.milkMl}ml ／ ${t("おむつ")} ${shownSummary.diaper}${t("回")} ／ ${t("睡眠")} ${fmtElapsed(shownSummary.sleepMin * 60000)} ／ ${t("体温")} ${shownSummary.temp}${t("回")}${shownSummary.maxTemp !== null ? ` ／ ${t("最高")} ${shownSummary.maxTemp.toFixed(1)}℃` : ""}`;
  const visibleEntries = showAllBaby ? shownEntries : shownEntries.slice(0, 100);

  return (
    <div className={ROOT}>
      <Head icon="baby" title={t("育児記録")} sub={t("授乳・ミルク・おむつ・睡眠・体温を時刻つきで記録")} acc="rose" />
      <p className="text-xs text-slate-400">{t("授乳（左右・時間）、ミルク（ml）、おむつ、睡眠、体温を時刻つきで記録します。今日の集計と、最後の授乳からの経過時間を表示します。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-4 gap-2">
        <Kpi k={t("今日の授乳")} v={`${summary.breast}${t("回")}`} acc="rose" />
        <Kpi k={t("今日のミルク")} v={`${summary.milkMl}ml`} acc="rose" />
        <Kpi k={t("今日のおむつ")} v={`${summary.diaper}${t("回")}`} acc="rose" />
        <Kpi k={t("今日の睡眠")} v={fmtElapsed(summary.sleepMin * 60000)} acc="rose" />
      </div>
      {yesterdays.length > 0 && (
        <button
          type="button"
          className="block text-left text-xs text-slate-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20"
          aria-pressed={yesterdayOnly}
          onClick={() => { setYesterdayOnly((v) => !v); setTodayOnly(false); setBabyWeekOnly(false); setBabyMonthOnly(false); setLast24hOnly(false); setBabyLastWeekOnly(false); }}
        >
          {t("昨日")}：{t("授乳")} {yesterdaySummary.breast}{t("回")} ／ {t("ミルク")} {yesterdaySummary.milkMl}ml ／ {t("おむつ")} {yesterdaySummary.diaper}{t("回")} ／ {t("睡眠")} {fmtElapsed(yesterdaySummary.sleepMin * 60000)}（{t("今日")}：{t("授乳")} {summary.breast}{t("回")} ／ {t("ミルク")} {summary.milkMl}ml ／ {t("おむつ")} {summary.diaper}{t("回")} ／ {t("睡眠")} {fmtElapsed(summary.sleepMin * 60000)}）
        </button>
      )}
      {summary.diaper > 0 && (
        <p className="text-xs text-slate-400">{t("今日")}・{t("おむつ")}：{t("おしっこ")} {diaperBreakdown.pee}{t("回")} ／ {t("うんち")} {diaperBreakdown.poop}{t("回")} ／ {t("両方")} {diaperBreakdown.both}{t("回")}</p>
      )}
      {summary.breast > 0 && (
        <p className="text-xs text-slate-400">{t("今日")}・{t("授乳")}：{t("左")} {breastBreakdown.left}{t("回")} ／ {t("右")} {breastBreakdown.right}{t("回")} ／ {t("両方")} {breastBreakdown.both}{t("回")} ／ {t("合計")} {breastBreakdown.minutes}{t("分")}</p>
      )}
      {summary.milkCount > 0 && (
        <p className="text-xs text-slate-400">{t("今日")}・{t("ミルク")}：{summary.milkCount}{t("回")} ／ {t("合計")} {summary.milkMl}ml ／ {t("1回平均")} {Math.round(summary.milkMl / summary.milkCount)}ml</p>
      )}
      {summary.sleepCount > 0 && (
        <p className="text-xs text-slate-400">{t("今日")}・{t("睡眠")}：{summary.sleepCount}{t("回")} ／ {t("合計")} {fmtElapsed(summary.sleepMin * 60000)} ／ {t("1回平均")} {fmtElapsed(Math.round(summary.sleepMin / summary.sleepCount) * 60000)}</p>
      )}
      {todayFeedIntervalMin !== null && (
        <p className="text-xs text-slate-400">{t("今日")}・{t("授乳")}／{t("ミルク")}：{t("間隔")} {t("1回平均")} {fmtElapsed(todayFeedIntervalMin * 60000)}</p>
      )}
      {todayMaxTemp !== null && (
        <p className="text-xs text-slate-400">{t("今日")}・{t("体温")}：{todayTemps.length}{t("回")} ／ {t("最高")} {todayMaxTemp.toFixed(1)}℃ ／ {t("最低")} {todayMinTemp!.toFixed(1)}℃ ／ {t("平均")} {todayAvgTemp!.toFixed(1)}℃{todayMaxTemp >= 37.5 && <span className="ml-2 font-semibold text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> 37.5℃{t("以上")}</span>}</p>
      )}
      {last24hEntries.length > 0 && (
        <button
          type="button"
          className="block text-left text-xs text-slate-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20"
          aria-pressed={last24hOnly}
          onClick={() => { setLast24hOnly((v) => !v); setTodayOnly(false); setYesterdayOnly(false); setBabyWeekOnly(false); setBabyMonthOnly(false); setBabyLastWeekOnly(false); }}
        >
          {t("直近24時間")}：{t("授乳")} {last24hSummary.breast}{t("回")} ／ {t("ミルク")} {last24hSummary.milkMl}ml ／ {t("おむつ")} {last24hSummary.diaper}{t("回")} ／ {t("睡眠")} {fmtElapsed(last24hSummary.sleepMin * 60000)}
        </button>
      )}
      {last7dEntries.length > 0 && (
        <button
          type="button"
          className="block text-left text-xs text-slate-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20"
          aria-pressed={last7dOnly}
          onClick={() => { setLast7dOnly((v) => !v); setTodayOnly(false); setYesterdayOnly(false); setBabyWeekOnly(false); setBabyMonthOnly(false); setLast24hOnly(false); setBabyLastWeekOnly(false); }}
        >
          {t("直近7日")}：{t("授乳")} {last7dSummary.breast}{t("回")} ／ {t("ミルク")} {last7dSummary.milkMl}ml ／ {t("おむつ")} {last7dSummary.diaper}{t("回")} ／ {t("睡眠")} {fmtElapsed(last7dSummary.sleepMin * 60000)}
        </button>
      )}
      {last30dEntries.length > 0 && (
        <button
          type="button"
          className="block text-left text-xs text-slate-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20"
          aria-pressed={last30dOnly}
          onClick={() => { setLast30dOnly((v) => !v); setTodayOnly(false); setYesterdayOnly(false); setBabyWeekOnly(false); setBabyMonthOnly(false); setLast24hOnly(false); setLast7dOnly(false); setBabyLastWeekOnly(false); }}
        >
          {t("直近30日")}：{t("授乳")} {last30dSummary.breast}{t("回")} ／ {t("ミルク")} {last30dSummary.milkMl}ml ／ {t("おむつ")} {last30dSummary.diaper}{t("回")} ／ {t("睡眠")} {fmtElapsed(last30dSummary.sleepMin * 60000)}
        </button>
      )}
      {babyWeekEntries.length > 0 && (
        <button
          type="button"
          className="block text-left text-xs text-slate-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20"
          aria-pressed={babyWeekOnly}
          onClick={() => { setBabyWeekOnly((v) => !v); setTodayOnly(false); setYesterdayOnly(false); setBabyMonthOnly(false); setLast24hOnly(false); setBabyLastWeekOnly(false); }}
        >
          {t("今週")}：{t("授乳")} {babyWeekSummary.breast}{t("回")} ／ {t("ミルク")} {babyWeekSummary.milkMl}ml ／ {t("おむつ")} {babyWeekSummary.diaper}{t("回")} ／ {t("睡眠")} {fmtElapsed(babyWeekSummary.sleepMin * 60000)}
        </button>
      )}
      {babyLastWeekEntries.length > 0 && (
        <button
          type="button"
          className="block text-left text-xs text-slate-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20"
          aria-pressed={babyLastWeekOnly}
          onClick={() => { setBabyLastWeekOnly((v) => !v); setTodayOnly(false); setYesterdayOnly(false); setBabyWeekOnly(false); setBabyMonthOnly(false); setLast24hOnly(false); }}
        >
          {t("先週")}：{t("授乳")} {babyLastWeekSummary.breast}{t("回")} ／ {t("ミルク")} {babyLastWeekSummary.milkMl}ml ／ {t("おむつ")} {babyLastWeekSummary.diaper}{t("回")} ／ {t("睡眠")} {fmtElapsed(babyLastWeekSummary.sleepMin * 60000)}
        </button>
      )}
      {babyMonthEntries.length > 0 && (
        <button
          type="button"
          className="block text-left text-xs text-slate-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20"
          aria-pressed={babyMonthOnly}
          onClick={() => { setBabyMonthOnly((v) => !v); setTodayOnly(false); setYesterdayOnly(false); setBabyWeekOnly(false); setLast24hOnly(false); setBabyLastWeekOnly(false); }}
        >
          {t("今月")}：{t("授乳")} {babyMonthSummary.breast}{t("回")} ／ {t("ミルク")} {babyMonthSummary.milkMl}ml ／ {t("おむつ")} {babyMonthSummary.diaper}{t("回")} ／ {t("睡眠")} {fmtElapsed(babyMonthSummary.sleepMin * 60000)}
        </button>
      )}
      <div className={`rounded-2xl p-3 ring-1 ${lastFeed ? "bg-rose-500/10 ring-rose-500/40" : "bg-slate-800/60 ring-slate-700"}`}>
        <span className="text-sm">{t("最後の授乳から")}：<b className="font-mono">{lastFeedElapsed ?? "—"}</b>
          {lastFeed && <span className="ml-2 text-xs text-slate-400">{lastFeed.at.slice(5).replace("-", "/").replace("T", " ")}（{describe(lastFeed)}）</span>}
          {lastFeed && <span className="ml-3"><button type="button" className={BTN2} aria-label={`${describe(lastFeed)}を今の時刻で再記録`} onClick={() => repeatEntry(lastFeed)}><LucideGlyph name="rotate-ccw" size={13} /> {describe(lastFeed)}を{t("今")}で{t("追加")}</button></span>}
        </span>
        {lastDiaper && (
          <span className="mt-1 block text-sm">{t("最後のおむつから")}：<b className="font-mono">{lastDiaperElapsed}</b>
            <span className="ml-2 text-xs text-slate-400">{lastDiaper.at.slice(5).replace("-", "/").replace("T", " ")}（{describe(lastDiaper)}）</span>
            <span className="ml-3"><button type="button" className={BTN2} aria-label={`${describe(lastDiaper)}を今の時刻で再記録`} onClick={() => repeatEntry(lastDiaper)}><LucideGlyph name="rotate-ccw" size={13} /> {describe(lastDiaper)}を{t("今")}で{t("追加")}</button></span>
          </span>
        )}
        {lastSleep && (
          <span className="mt-1 block text-sm">{t("最後の睡眠から")}：<b className="font-mono">{lastSleepElapsed}</b>
            <span className="ml-2 text-xs text-slate-400">{lastSleep.at.slice(5).replace("-", "/").replace("T", " ")}（{describe(lastSleep)}）</span>
            <span className="ml-3"><button type="button" className={BTN2} aria-label={`${describe(lastSleep)}を今の時刻で再記録`} onClick={() => repeatEntry(lastSleep)}><LucideGlyph name="rotate-ccw" size={13} /> {describe(lastSleep)}を{t("今")}で{t("追加")}</button></span>
          </span>
        )}
        {lastTemp && (
          <span className="mt-1 block text-sm">{t("最後の体温から")}：<b className="font-mono">{lastTempElapsed}</b>
            <span className="ml-2 text-xs text-slate-400">{lastTemp.at.slice(5).replace("-", "/").replace("T", " ")}（{describe(lastTemp)}）</span>
            {lastTemp.temp !== undefined && lastTemp.temp >= 37.5 && <span className="ml-2 text-sm font-semibold text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> 37.5℃{t("以上")}</span>}
            <span className="ml-3"><button type="button" className={BTN2} aria-label={`${describe(lastTemp)}を今の時刻で再記録`} onClick={() => repeatEntry(lastTemp)}><LucideGlyph name="rotate-ccw" size={13} /> {describe(lastTemp)}を{t("今")}で{t("追加")}</button></span>
          </span>
        )}
        {entries.length > 0 && <span className="ml-3"><CopyBtn text={csv} label={t("CSVでコピー")} /></span>}
        {todays.length > 0 && <span className="ml-3"><CopyBtn text={todaySummaryText} label={t("今日の集計をコピー")} /></span>}
        {entries.length > 0 && <span className="ml-3"><button className={BTN2} onClick={() => downloadTextFile(`babylog-${todayStr()}.csv`, "\uFEFF" + csv)}><LucideGlyph name="download" size={13} /> {t("CSVをダウンロード")}</button></span>}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span className={SECT}><LucideGlyph name="clock" size={13} /> {t("クイック記録")}</span>
        {[0, 15, 30].map((n) => (
          <button key={n} type="button" className={quickBack === n ? BTN : BTN2} aria-pressed={quickBack === n} aria-label={n === 0 ? "今の時刻で記録" : `${n}分前の時刻で記録`} onClick={() => setQuickBack(n)}>{n === 0 ? t("今") : `-${n}${t("分")}`}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span className={SECT}>{t("おむつ")}</span>
        {["おしっこ", "うんち", "両方"].map((d) => (
          <button key={d} type="button" className={BTN2} aria-label={`${t("おむつ")}（${d}）を${quickAtLabel}で記録`} onClick={() => quickDiaper(d)}><LucideGlyph name="plus" size={13} /> {t(d)}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span className={SECT}>{t("ミルク")}</span>
        <button type="button" className={BTN2} aria-label={`${t("ミルク")}を${quickAtLabel}で記録`} onClick={quickMilk}>＋ {Math.max(0, parseInt(ml, 10) || 0)}ml</button>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span className={SECT}>{t("授乳")}</span>
        <button type="button" className={BTN2} aria-label={`${t("授乳")}を${quickAtLabel}で記録`} onClick={quickBreast}><LucideGlyph name="plus" size={13} /> {t(side)}・{Math.max(0, parseInt(minutes, 10) || 0)}{t("分")}</button>
        {nextBreastSide && <button type="button" className={BTN2} aria-label={`${t("次は")}${t(nextBreastSide)}で${t("授乳")}を${quickAtLabel}で記録`} onClick={() => quickBreastSide(nextBreastSide)}><LucideGlyph name="plus" size={13} /> {t("次は")}{t(nextBreastSide)}・{Math.max(0, parseInt(minutes, 10) || 0)}{t("分")}</button>}
        <span className={SECT}>{t("睡眠")}</span>
        <button type="button" className={BTN2} aria-label={`${t("睡眠")}を${quickAtLabel}で記録`} onClick={quickSleep}>＋ {Math.max(0, parseInt(minutes, 10) || 0)}{t("分")}</button>
        <span className={SECT}>{t("体温")}</span>
        <button type="button" className={BTN2} aria-label={`${t("体温")}を${quickAtLabel}で記録`} onClick={quickTemp}>＋ {temp}℃</button>
      </div>
      <div ref={babyFormRef} className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{editingId !== null ? t("記録を編集") : t("記録を追加")}</div>
        <div className="mt-2 flex flex-wrap gap-1">
          {(Object.keys(BABY_KIND_LABEL) as BabyKind[]).map((k) => (
            <button key={k} className={kind === k ? BTN : BTN2} onClick={() => setKind(k)}>{BABY_KIND_LABEL[k]}</button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <label className={LBL}>{t("日時")}
            <input className={`${IN} w-52 font-mono`} type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
          </label>
          <span className="flex items-end gap-1">
            <button type="button" className={BTN2} onClick={() => setAt(nowLocal())}><LucideGlyph name="clock" size={13} /> {t("今")}</button>
            {[15, 30, 60].map((n) => (
              <button key={n} type="button" className={BTN2} aria-label={`${n}分前の時刻にする`} onClick={() => setAt(minutesAgoLocal(n))}>-{n}{t("分")}</button>
            ))}
          </span>
          {at > nowLocal() && <span className="self-end text-sm font-semibold text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> {t("未来の日時です")}</span>}
          {kind === "breast" && (
            <>
              <label className={LBL}>{t("左右")}
                <select className={`${IN} w-24`} value={side} onChange={(e) => setSide(e.target.value)}>
                  <option value="左">{t("左")}</option>
                  <option value="右">{t("右")}</option>
                  <option value="両方">{t("両方")}</option>
                </select>
              </label>
              <label className={LBL}>{t("時間（分）")}
                <input className={`${IN} w-24 font-mono`} type="number" min="0" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
              </label>
              <span className="flex items-end gap-1">
                {[5, 10, 15, 20].map((n) => (
                  <button key={n} type="button" className={minutes === String(n) ? BTN : BTN2} aria-pressed={minutes === String(n)} onClick={() => setMinutes(String(n))}>{n}{t("分")}</button>
                ))}
              </span>
            </>
          )}
          {kind === "milk" && (
            <>
              <label className={LBL}>{t("量（ml）")}
                <input className={`${IN} w-24 font-mono`} type="number" min="0" value={ml} onChange={(e) => setMl(e.target.value)} />
              </label>
              <span className="flex items-end gap-1">
                {[60, 80, 100, 120, 160].map((n) => (
                  <button key={n} type="button" className={ml === String(n) ? BTN : BTN2} aria-pressed={ml === String(n)} onClick={() => setMl(String(n))}>{n}ml</button>
                ))}
              </span>
            </>
          )}
          {kind === "diaper" && (
            <label className={LBL}>{t("種類")}
              <select className={`${IN} w-28`} value={diaper} onChange={(e) => setDiaper(e.target.value)}>
                <option value="おしっこ">{t("おしっこ")}</option>
                <option value="うんち">{t("うんち")}</option>
                <option value="両方">{t("両方")}</option>
              </select>
            </label>
          )}
          {kind === "sleep" && (
            <>
              <label className={LBL}>{t("睡眠時間（分）")}
                <input className={`${IN} w-28 font-mono`} type="number" min="0" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
              </label>
              <span className="flex items-end gap-1">
                {[30, 60, 90, 120].map((n) => (
                  <button key={n} type="button" className={minutes === String(n) ? BTN : BTN2} aria-pressed={minutes === String(n)} onClick={() => setMinutes(String(n))}>{n}{t("分")}</button>
                ))}
              </span>
            </>
          )}
          {kind === "temp" && (
            <>
              <label className={LBL}>{t("体温（℃）")}
                <input className={`${IN} w-24 font-mono`} type="number" step="0.1" value={temp} onChange={(e) => setTemp(e.target.value)} />
              </label>
              <span className="flex items-end gap-1">
                {[36.5, 37, 37.5, 38].map((n) => (
                  <button key={n} type="button" className={temp === n.toFixed(1) ? BTN : BTN2} aria-pressed={temp === n.toFixed(1)} onClick={() => setTemp(n.toFixed(1))}>{n.toFixed(1)}</button>
                ))}
              </span>
              {Number.isFinite(parseFloat(temp)) && parseFloat(temp) >= 37.5 && <span className="self-end text-sm font-semibold text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> 37.5℃{t("以上")}</span>}
            </>
          )}
          <input className={`${IN} min-w-28 flex-1`} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t("メモ")} onKeyDown={(e) => e.key === "Enter" && save()} />
          <button className={`${BTN} self-end`} onClick={save}>{editingId !== null ? t("保存") : t("追加")}</button>
          {editingId !== null && <button className={`${BTN2} self-end`} onClick={resetForm}>{t("キャンセル")}</button>}
        </div>
      </div>
      {entries.length > 0 && (
        <div className="flex flex-wrap gap-1">
          <input className={`${IN} min-w-32 flex-1`} value={babyQuery} onChange={(e) => setBabyQuery(e.target.value)} placeholder={t("メモ・種類で検索")} />
          {babyQuery.trim() !== "" && <button type="button" className={BTN2} aria-label="検索をクリア" onClick={() => setBabyQuery("")}><LucideGlyph name="x" size={13} /></button>}
          <button type="button" className={BTN2} aria-pressed={babySort === "oldest"} onClick={() => setBabySort((v) => (v === "newest" ? "oldest" : "newest"))}>{babySort === "newest" ? `↓ ${t("新しい順")}` : `↑ ${t("古い順")}`}</button>
          <button className={kindFilter === "" && babyDateFilter === "" && !todayOnly && !yesterdayOnly && !babyWeekOnly && !babyMonthOnly && !last24hOnly && !last7dOnly && !last30dOnly && !babyLastWeekOnly && !onlyFever && !onlyPoop && !onlyMemoBaby && !onlyNoMemoBaby && babyQuery.trim() === "" ? BTN : BTN2} onClick={() => { setKindFilter(""); setBabyDateFilter(""); setTodayOnly(false); setYesterdayOnly(false); setBabyWeekOnly(false); setBabyMonthOnly(false); setLast24hOnly(false); setLast7dOnly(false); setLast30dOnly(false); setBabyLastWeekOnly(false); setOnlyFever(false); setOnlyPoop(false); setOnlyMemoBaby(false); setOnlyNoMemoBaby(false); setBabyQuery(""); }}>{t("すべて")}（{entries.length}）</button>
          {(Object.keys(BABY_KIND_LABEL) as BabyKind[]).map((k) => (
            <button key={k} className={kindFilter === k ? BTN : BTN2} aria-pressed={kindFilter === k} onClick={() => setKindFilter((p) => (p === k ? "" : k))}>{BABY_KIND_LABEL[k]}（{kindCounts.get(k) ?? 0}）</button>
          ))}
          <button className={todayOnly ? BTN : BTN2} aria-pressed={todayOnly} onClick={() => { setTodayOnly((v) => !v); setYesterdayOnly(false); setBabyWeekOnly(false); setBabyMonthOnly(false); setLast24hOnly(false); setBabyLastWeekOnly(false); }}>{t("今日")}（{todays.length}）</button>
          <button className={yesterdayOnly ? BTN : BTN2} aria-pressed={yesterdayOnly} onClick={() => { setYesterdayOnly((v) => !v); setTodayOnly(false); setBabyWeekOnly(false); setBabyMonthOnly(false); setLast24hOnly(false); setBabyLastWeekOnly(false); }}>{t("昨日")}（{yesterdays.length}）</button>
          <button className={babyWeekOnly ? BTN : BTN2} aria-pressed={babyWeekOnly} onClick={() => { setBabyWeekOnly((v) => !v); setTodayOnly(false); setYesterdayOnly(false); setBabyMonthOnly(false); setLast24hOnly(false); setBabyLastWeekOnly(false); }}>{t("今週")}（{babyWeekCount}）</button>
          {babyLastWeekCount > 0 && <button className={babyLastWeekOnly ? BTN : BTN2} aria-pressed={babyLastWeekOnly} onClick={() => { setBabyLastWeekOnly((v) => !v); setTodayOnly(false); setYesterdayOnly(false); setBabyWeekOnly(false); setBabyMonthOnly(false); setLast24hOnly(false); }}>{t("先週")}（{babyLastWeekCount}）</button>}
          <button className={babyMonthOnly ? BTN : BTN2} aria-pressed={babyMonthOnly} onClick={() => { setBabyMonthOnly((v) => !v); setTodayOnly(false); setYesterdayOnly(false); setBabyWeekOnly(false); setLast24hOnly(false); setBabyLastWeekOnly(false); }}>{t("今月")}（{babyMonthCount}）</button>
          <button className={last24hOnly ? BTN : BTN2} aria-pressed={last24hOnly} onClick={() => { setLast24hOnly((v) => !v); setTodayOnly(false); setYesterdayOnly(false); setBabyWeekOnly(false); setBabyMonthOnly(false); setBabyLastWeekOnly(false); }}><LucideGlyph name="clock" size={13} /> 24{t("時間")}（{last24hCount}）</button>
          {last7dCount > 0 && <button className={last7dOnly ? BTN : BTN2} aria-pressed={last7dOnly} onClick={() => setLast7dOnly((v) => !v)}>{t("直近7日")}のみ（{last7dCount}{t("件")}）</button>}
          {last30dCount > 0 && <button className={last30dOnly ? BTN : BTN2} aria-pressed={last30dOnly} onClick={() => setLast30dOnly((v) => !v)}>{t("直近30日")}のみ（{last30dCount}{t("件")}）</button>}
          {feverCount > 0 && <button className={onlyFever ? BTN : BTN2} aria-pressed={onlyFever} onClick={() => setOnlyFever((v) => !v)}>{t("体温")} 37.5℃{t("以上")}のみ（{feverCount}{t("件")}）</button>}
          {poopCount > 0 && <button className={onlyPoop ? BTN : BTN2} aria-pressed={onlyPoop} onClick={() => setOnlyPoop((v) => !v)}>{t("うんち")}のみ（{poopCount}{t("件")}）</button>}
          {babyMemoCount > 0 && <button className={onlyMemoBaby ? BTN : BTN2} aria-pressed={onlyMemoBaby} onClick={() => { setOnlyMemoBaby((v) => !v); setOnlyNoMemoBaby(false); }}>{t("メモ")}ありのみ（{babyMemoCount}{t("件")}）</button>}
          {babyNoMemoCount > 0 && babyMemoCount > 0 && <button className={onlyNoMemoBaby ? BTN : BTN2} aria-pressed={onlyNoMemoBaby} onClick={() => { setOnlyNoMemoBaby((v) => !v); setOnlyMemoBaby(false); }}>{t("メモ")}なしのみ（{babyNoMemoCount}{t("件")}）</button>}
          {(kindFilter !== "" || babyDateFilter !== "" || todayOnly || yesterdayOnly || babyWeekOnly || babyMonthOnly || last24hOnly || last7dOnly || last30dOnly || babyLastWeekOnly || onlyFever || onlyPoop || onlyMemoBaby || onlyNoMemoBaby || babyQuery.trim() !== "") && <span className="self-center text-xs text-slate-400">{shownEntries.length}{t("件")} / {entries.length}{t("件")}</span>}
          {shownEntries.length > 0 && shownEntries.length < entries.length && <CopyBtn text={shownCsv} label={t("表示中をCSVでコピー")} />}
          {shownEntries.length > 0 && shownEntries.length < entries.length && <button className={BTN2} onClick={() => downloadTextFile(`babylog-shown-${todayStr()}.csv`, "\uFEFF" + shownCsv)}><LucideGlyph name="download" size={13} /> {t("表示中をCSVでダウンロード")}</button>}
          {shownEntries.length > 0 && shownEntries.length < entries.length && <CopyBtn text={shownText} label={t("表示中をコピー")} />}
          {shownEntries.length > 0 && shownEntries.length < entries.length && (
            <button className={BTN2} aria-label={`${t("表示中")}の時刻を15分前にずらす`} onClick={() => shiftShownEntriesTime(-15)}>− {t("表示中")} -15{t("分")}（{shownEntries.length}{t("件")}）</button>
          )}
          {shownEntries.length > 0 && shownEntries.length < entries.length && (
            <button className={BTN2} aria-label={`${t("表示中")}の時刻を15分後にずらす`} onClick={() => shiftShownEntriesTime(15)}><LucideGlyph name="plus" size={13} /> {t("表示中")} +15{t("分")}（{shownEntries.length}{t("件")}）</button>
          )}
          {shownEntries.length > 0 && shownEntries.length < entries.length && (
            <button className={BTN2} aria-label={`${t("表示中")}を今の時刻で再記録`} onClick={repeatShownEntries}><LucideGlyph name="rotate-ccw" size={13} /> {t("表示中")} {t("今")}で{t("追加")}（{shownEntries.length}{t("件")}）</button>
          )}
          {shownEntries.length > 0 && shownEntries.length < entries.length && (
            <button className={BTN2} onClick={() => { const ids = new Set(shownEntries.map((e) => e.id)); if (editingId !== null && ids.has(editingId)) resetForm(); setDeletedEntries(shownEntries); setEntries((p) => p.filter((e) => !ids.has(e.id))); }}><LucideGlyph name="x" size={13} /> {t("表示中")}（{shownEntries.length}{t("件")}）</button>
          )}
          {shownEntries.length > 0 && shownEntries.length < entries.length && shownEntries.some((e) => e.memo.trim() !== "") && (
            <button className={BTN2} aria-label={`${t("表示中")}の${t("メモ")}を消す`} onClick={clearMemoForShown}><LucideGlyph name="x" size={13} /> {t("表示中")} {t("メモ")}（{shownEntries.filter((e) => e.memo.trim() !== "").length}{t("件")}）</button>
          )}
        </div>
      )}
      {babyDateFilter && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">{t("日付")}：<span className="font-mono">{babyDateFilter.replaceAll("-", "/")}</span></span>
          <button type="button" className={BTN2} aria-label={`${t("日付")}を1日前にずらす`} onClick={() => setBabyDateFilter((p) => addDaysStr(p, -1))}>-1{t("日")}</button>
          <button type="button" className={BTN2} aria-label={`${t("日付")}を1日後にずらす`} onClick={() => setBabyDateFilter((p) => addDaysStr(p, 1))}>+1{t("日")}</button>
          <button className={BTN2} onClick={() => setBabyDateFilter("")}>{t("すべて")}</button>
        </div>
      )}
      {shownEntries.length > 0 && shownEntries.length < entries.length && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-slate-400">{t("表示中")}：{t("授乳")} {shownSummary.breast}{t("回")} ／ {t("ミルク")} {shownSummary.milkMl}ml ／ {t("おむつ")} {shownSummary.diaper}{t("回")} ／ {t("睡眠")} {fmtElapsed(shownSummary.sleepMin * 60000)} ／ {t("体温")} {shownSummary.temp}{t("回")}{shownSummary.maxTemp !== null && <> ／ {t("最高")} {shownSummary.maxTemp.toFixed(1)}℃</>}</p>
          <CopyBtn text={shownSummaryText} label={t("表示中の集計をコピー")} />
        </div>
      )}
      {deletedEntries.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">{deletedEntries.length}{t("件")}</span>
          <button type="button" className={BTN2} onClick={undoDeleteEntries}><LucideGlyph name="undo-2" size={13} /> {t("元に戻す")}</button>
          <button type="button" className={BTN2} aria-label="取り消しを消す" onClick={() => setDeletedEntries([])}><LucideGlyph name="x" size={13} /></button>
        </div>
      )}
      <div className="flex flex-col gap-1">
        {shownEntries.length === 0 && <p className="text-sm text-slate-400">{entries.length === 0 ? t("まだ記録がありません。") : t("条件に合う記録がありません。")}</p>}
        {visibleEntries.map((e) => {
          const isFuture = e.at > nowLocal();
          return (
          <div key={e.id} className={`flex flex-wrap items-center gap-2 rounded-xl px-3 py-1.5 ring-1 ${e.kind === "temp" && (e.temp ?? 0) >= 37.5 ? "bg-rose-500/10 ring-rose-500/50" : editingId === e.id ? "bg-sky-500/10 ring-sky-400/60" : isFuture ? "bg-amber-500/10 ring-amber-500/50" : "bg-slate-800/60 ring-slate-700"}`}>
            <button type="button" className="font-mono text-xs text-slate-400 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-pressed={babyDateFilter === e.at.slice(0, 10)} aria-label={`${e.at.slice(0, 10).replaceAll("-", "/")}で絞り込む`} onClick={() => setBabyDateFilter((p) => (p === e.at.slice(0, 10) ? "" : e.at.slice(0, 10)))}>{e.at.slice(5).replace("-", "/").replace("T", " ")}</button>
            <span className="flex-1 text-sm">{describe(e)}{e.memo ? <span className="block text-xs text-slate-400">{e.memo}</span> : null}</span>
            {editingId === e.id && <span className="text-xs font-semibold text-sky-300"><LucideGlyph name="pencil" size={12} /> {t("編集")}</span>}
            {isFuture && <span className="text-sm font-semibold text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> {t("未来の日時です")}</span>}
            {e.kind === "temp" && (e.temp ?? 0) >= 37.5 && <span className="text-sm font-semibold text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> 37.5℃{t("以上")}</span>}
            {e.kind === "milk" && <button className={BTN2} aria-label={`${describe(e)}から20ml減らす`} onClick={() => bumpEntryValue(e.id, -20)}>-20ml</button>}
            {e.kind === "milk" && <button className={BTN2} aria-label={`${describe(e)}に20ml追加`} onClick={() => bumpEntryValue(e.id, 20)}>+20ml</button>}
            {(e.kind === "breast" || e.kind === "sleep") && <button className={BTN2} aria-label={`${describe(e)}から5分減らす`} onClick={() => bumpEntryValue(e.id, -5)}>-5{t("分")}</button>}
            {(e.kind === "breast" || e.kind === "sleep") && <button className={BTN2} aria-label={`${describe(e)}に5分追加`} onClick={() => bumpEntryValue(e.id, 5)}>+5{t("分")}</button>}
            {e.kind === "diaper" && <button className={BTN2} aria-label={`${describe(e)}の種類を変更`} onClick={() => cycleDiaper(e.id)}>{t("種類")}→{e.diaper === "おしっこ" ? t("うんち") : e.diaper === "うんち" ? t("両方") : t("おしっこ")}</button>}
            {e.kind === "breast" && <button className={BTN2} aria-label={`${describe(e)}の左右を変更`} onClick={() => cycleBreastSide(e.id)}>{t("左右")}→{e.side === "左" ? t("右") : e.side === "右" ? t("両方") : t("左")}</button>}
            {e.kind === "temp" && e.temp !== undefined && <button className={BTN2} aria-label={`${describe(e)}から0.1℃下げる`} onClick={() => bumpEntryTemp(e.id, -0.1)}>-0.1℃</button>}
            {e.kind === "temp" && e.temp !== undefined && <button className={BTN2} aria-label={`${describe(e)}に0.1℃上げる`} onClick={() => bumpEntryTemp(e.id, 0.1)}>+0.1℃</button>}
            {e.memo.trim() !== "" && <button className={BTN2} aria-label={`${describe(e)}の${t("メモ")}を消す`} onClick={() => setEntries((p) => p.map((x) => (x.id === e.id ? { ...x, memo: "" } : x)))}><LucideGlyph name="x" size={13} /> {t("メモ")}</button>}
            <button className={BTN2} aria-label={`${describe(e)}の時刻を15分前にずらす`} onClick={() => shiftEntryTime(e.id, -15)}>-15{t("分")}</button>
            <button className={BTN2} aria-label={`${describe(e)}の時刻を15分後にずらす`} onClick={() => shiftEntryTime(e.id, 15)}>+15{t("分")}</button>
            <button className={BTN2} aria-label={`${describe(e)}の時刻を今に更新`} onClick={() => setEntries((p) => p.map((x) => (x.id === e.id ? { ...x, at: nowLocal() } : x)))}><LucideGlyph name="clock" size={13} /> {t("今")}</button>
            <button className={BTN2} aria-label={`${describe(e)}を今の時刻で再記録`} onClick={() => repeatEntry(e)}><LucideGlyph name="rotate-ccw" size={13} /> {t("追加")}</button>
            <button className={BTN2} aria-label={`${describe(e)}を同じ時刻で複製`} onClick={() => duplicateEntrySameTime(e)}>{t("複製")}</button>
            <button className={BTN2} onClick={() => startEdit(e)}>{t("編集")}</button>
            <CopyBtn text={`${e.at.slice(0, 10).replaceAll("-", "/")} ${e.at.slice(11)} ${describe(e)}${e.memo ? ` ${e.memo}` : ""}`} label={t("コピー")} />
            <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={t("記録を削除")} onClick={() => { setDeletedEntries([e]); setEntries((p) => p.filter((x) => x.id !== e.id)); }}><LucideGlyph name="x" size={13} /></button>
          </div>
          );
        })}
        {shownEntries.length > 100 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">{visibleEntries.length}{t("件")} / {shownEntries.length}{t("件")}</span>
            <button type="button" className={BTN2} aria-pressed={showAllBaby} onClick={() => setShowAllBaby((v) => !v)}>{showAllBaby ? t("100件まで表示") : t("すべて表示")}</button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- 学習記録 ---------------- */
export interface StudyEntry { id: number; date: string; subject: string; minutes: number; memo: string }
function fmtStudyMin(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}時間${m > 0 ? `${m}分` : ""}` : `${m}分`;
}
function fmtTimer(sec: number): string {
  return `${Math.floor(sec / 3600)}:${String(Math.floor(sec / 60) % 60).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
}
function mondayOf(dateStr: string): string {
  const [y, mo, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, mo - 1, d);
  const dow = (dt.getDay() + 6) % 7; // 月曜=0
  dt.setDate(dt.getDate() - dow);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}
export function StudylogApp() {
  const [entries, setEntries] = useLocal<StudyEntry[]>("webos.studylog.entries.v1", []);
  const [goal, setGoal] = useLocal<number>("webos.studylog.goal.v1", 600);
  const [date, setDate] = useState(todayStr());
  const [subject, setSubject] = useState("");
  const [minutes, setMinutes] = useState("30");
  const [memo, setMemo] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [studyQuery, setStudyQuery] = useState("");
  const [weekOnly, setWeekOnly] = useState(false);
  const [last7Only, setLast7Only] = useState(false);
  const [lastWeekOnly, setLastWeekOnly] = useState(false);
  const [last30Only, setLast30Only] = useState(false);
  const [studyTodayOnly, setStudyTodayOnly] = useState(false);
  const [studyYesterdayOnly, setStudyYesterdayOnly] = useState(false);
  const [monthOnly, setMonthOnly] = useState(false);
  const [lastMonthOnly, setLastMonthOnly] = useState(false);
  const [longOnly, setLongOnly] = useState(false);
  const [shortOnly, setShortOnly] = useState(false);
  const [memoOnly, setMemoOnly] = useState(false);
  const [noMemoOnly, setNoMemoOnly] = useState(false);
  const [showAllStudy, setShowAllStudy] = useState(false);
  const [deletedStudy, setDeletedStudy] = useState<StudyEntry[]>([]);
  const studyFormRef = useRef<HTMLDivElement | null>(null);
  const [studySort, setStudySort] = useLocal<"newest" | "oldest" | "longest" | "shortest">("webos.studylog.sort.v1", "newest");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [timerState, setTimerState] = useLocal<{ base: number; startedAt: number | null }>("webos.studylog.timer.v1", { base: 0, startedAt: null });
  const timerBase = timerState.base;
  const timerStartedAt = timerState.startedAt;
  const setTimerBase = (base: number) => setTimerState((p) => ({ ...p, base }));
  const setTimerStartedAt = (startedAt: number | null) => setTimerState((p) => ({ ...p, startedAt }));
  const [, setTimerTick] = useState(0);
  useEffect(() => {
    if (timerStartedAt === null) return;
    const id = setInterval(() => setTimerTick((v) => v + 1), 1000);
    return () => clearInterval(id);
  }, [timerStartedAt]);
  const timerSeconds = timerBase + (timerStartedAt !== null ? Math.max(0, Math.floor((Date.now() - timerStartedAt) / 1000)) : 0);
  const pauseTimer = () => { setTimerBase(timerSeconds); setTimerStartedAt(null); };
  const addTimerMinutes = (mins: number) => {
    setTimerBase(Math.max(0, timerSeconds + mins * 60));
    if (timerStartedAt !== null) setTimerStartedAt(Date.now());
  };
  const resetTimer = () => { setTimerBase(0); setTimerStartedAt(null); };
  const applyTimer = () => {
    setMinutes(String(Math.max(1, Math.round(timerSeconds / 60))));
    resetTimer();
  };
  const recordTimer = () => {
    if (editingId !== null || !subject.trim()) return;
    const entry: StudyEntry = {
      id: Date.now(), date, subject: subject.trim(),
      minutes: Math.max(1, Math.round(timerSeconds / 60)), memo: memo.trim(),
    };
    setEntries((p) => [...p, entry]);
    resetTimer();
    setMemo("");
  };

  const sumOn = (d: string) => entries.filter((e) => e.date === d).reduce((s, e) => s + e.minutes, 0);
  const todayTotal = sumOn(todayStr());
  const yesterdayTotal = sumOn(todayStr(-1));
  const weekStart = mondayOf(todayStr());
  const weekTotal = useMemo(() => entries.filter((e) => e.date >= weekStart && e.date <= todayStr()).reduce((s, e) => s + e.minutes, 0), [entries, weekStart]);
  const lastWeekTotal = useMemo(() => entries.filter((e) => e.date >= mondayOf(todayStr(-7)) && e.date < weekStart).reduce((s, e) => s + e.minutes, 0), [entries, weekStart]);
  const monthTotal = useMemo(() => entries.filter((e) => e.date.startsWith(todayStr().slice(0, 7))).reduce((s, e) => s + e.minutes, 0), [entries]);
  const lastMonthPrefix = useMemo(() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }, []);
  const lastMonthTotal = useMemo(() => entries.filter((e) => e.date.startsWith(lastMonthPrefix)).reduce((s, e) => s + e.minutes, 0), [entries, lastMonthPrefix]);
  const totalAll = useMemo(() => entries.reduce((s, e) => s + e.minutes, 0), [entries]);
  const weekDailyAvg = useMemo(() => {
    const elapsedDays = ((new Date().getDay() + 6) % 7) + 1; // 月曜=1 … 日曜=7（経過日数）
    return Math.round(weekTotal / elapsedDays);
  }, [weekTotal]);
  const monthDailyAvg = useMemo(() => Math.round(monthTotal / new Date().getDate()), [monthTotal]);
  const goalPct = goal > 0 ? Math.min(100, Math.round((weekTotal / goal) * 100)) : 0;
  const remainingDaysInWeek = 7 - (((new Date().getDay() + 6) % 7) + 1) + 1; // 今日を含む今週の残り日数
  const dailyPace = goal > weekTotal && remainingDaysInWeek > 0 ? Math.ceil((goal - weekTotal) / remainingDaysInWeek) : 0;
  const streak = useMemo(() => {
    const days = new Set(entries.map((e) => e.date));
    let count = 0;
    let offset = days.has(todayStr()) ? 0 : 1; // 今日が未記録なら昨日から数える
    while (days.has(todayStr(-offset))) { count++; offset++; }
    return count;
  }, [entries]);
  const longestStreak = useMemo(() => {
    const days = [...new Set(entries.map((e) => e.date))].sort();
    let best = 0;
    let run = 0;
    let prev: string | null = null;
    for (const d of days) {
      if (prev !== null) {
        const [py, pm, pd] = prev.split("-").map(Number);
        const [cy, cm, cd] = d.split("-").map(Number);
        const diff = Math.round((new Date(cy, cm - 1, cd).getTime() - new Date(py, pm - 1, pd).getTime()) / 86400000);
        run = diff === 1 ? run + 1 : 1;
      } else {
        run = 1;
      }
      if (run > best) best = run;
      prev = d;
    }
    return best;
  }, [entries]);
  const subjectTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entries) map.set(e.subject, (map.get(e.subject) ?? 0) + e.minutes);
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [entries]);
  const subjectCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entries) map.set(e.subject, (map.get(e.subject) ?? 0) + 1);
    return map;
  }, [entries]);
  const week7 = useMemo(() => Array.from({ length: 7 }, (_, ix) => {
    const d = todayStr(ix - 6);
    return { date: d, total: sumOn(d) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [entries]);
  const maxBar = Math.max(...week7.map((d) => d.total), 1);
  const week7Total = week7.reduce((s, d) => s + d.total, 0);
  const bestDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entries) map.set(e.date, (map.get(e.date) ?? 0) + e.minutes);
    let best: { date: string; total: number } | null = null;
    for (const [d, total] of map) if (total > 0 && (best === null || total > best.total)) best = { date: d, total };
    return best;
  }, [entries]);

  const resetStudyForm = () => { setEditingId(null); setMemo(""); };
  const deleteStudyEntries = (targets: StudyEntry[]) => {
    if (targets.length === 0) return;
    const ids = new Set(targets.map((e) => e.id));
    if (editingId !== null && ids.has(editingId)) resetStudyForm();
    setDeletedStudy(targets.map((e) => ({ ...e })));
    setEntries((p) => p.filter((e) => !ids.has(e.id)));
  };
  const undoDeleteStudy = () => {
    if (deletedStudy.length === 0) return;
    setEntries((p) => [...p, ...deletedStudy.filter((d) => !p.some((x) => x.id === d.id))]);
    setDeletedStudy([]);
  };
  const add = () => {
    const min = parseInt(minutes, 10);
    if (!subject.trim() || !Number.isFinite(min) || min <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const entry: StudyEntry = { id: editingId ?? Date.now(), date, subject: subject.trim(), minutes: min, memo: memo.trim() };
    setEntries((p) => (editingId !== null ? p.map((e) => (e.id === editingId ? entry : e)) : [...p, entry]));
    resetStudyForm();
  };
  const startStudyEdit = (e: StudyEntry) => {
    setEditingId(e.id);
    setDate(e.date);
    setSubject(e.subject);
    setMinutes(String(e.minutes));
    setMemo(e.memo);
    studyFormRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const duplicateStudy = (e: StudyEntry) =>
    setEntries((p) => [...p, { ...e, id: Math.max(0, ...p.map((x) => x.id)) + 1, date: todayStr() }]);
  const bumpStudy = (id: number, delta: number) =>
    setEntries((p) => p.map((e) => (e.id === id ? { ...e, minutes: Math.max(0, e.minutes + delta) } : e)));
  const moveStudyToToday = (id: number) =>
    setEntries((p) => p.map((e) => (e.id === id ? { ...e, date: todayStr() } : e)));
  const shiftStudyDate = (id: number, deltaDays: number) =>
    setEntries((p) => p.map((e) => {
      if (e.id !== id) return e;
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.date);
      if (!m) return e;
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays);
      return { ...e, date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` };
    }));
  const csv = [
    "date,subject,minutes,memo",
    ...[...entries].sort((a, b) => a.date.localeCompare(b.date)).map((e) => [e.date, e.subject, e.minutes, e.memo].map(csvCell).join(",")),
  ].join("\n");
  const filteredStudy = useMemo(() => [...entries]
    .sort((a, b) => {
      if (studySort === "longest") return b.minutes - a.minutes || b.date.localeCompare(a.date) || b.id - a.id;
      if (studySort === "shortest") return a.minutes - b.minutes || b.date.localeCompare(a.date) || b.id - a.id;
      return studySort === "newest" ? b.date.localeCompare(a.date) || b.id - a.id : a.date.localeCompare(b.date) || a.id - b.id;
    })
    .filter((e) => {
      if (subjectFilter && e.subject !== subjectFilter) return false;
      if (dateFilter && e.date !== dateFilter) return false;
      if (weekOnly && !(e.date >= weekStart && e.date <= todayStr())) return false;
      if (last7Only && !(e.date >= todayStr(-6) && e.date <= todayStr())) return false;
      if (last30Only && !(e.date >= todayStr(-29) && e.date <= todayStr())) return false;
      if (lastWeekOnly && !(e.date >= mondayOf(todayStr(-7)) && e.date < weekStart)) return false;
      if (studyTodayOnly && e.date !== todayStr()) return false;
      if (studyYesterdayOnly && e.date !== todayStr(-1)) return false;
      if (monthOnly && !e.date.startsWith(todayStr().slice(0, 7))) return false;
      if (lastMonthOnly && !e.date.startsWith(lastMonthPrefix)) return false;
      if (longOnly && e.minutes < 60) return false;
      if (shortOnly && e.minutes >= 30) return false;
      if (memoOnly && e.memo.trim() === "") return false;
      if (noMemoOnly && e.memo.trim() !== "") return false;
      const q = studyQuery.trim().toLowerCase();
      if (q && !`${e.subject} ${e.memo}`.toLowerCase().includes(q)) return false;
      return true;
    }), [entries, subjectFilter, dateFilter, studyQuery, weekOnly, last7Only, last30Only, lastWeekOnly, studyTodayOnly, studyYesterdayOnly, monthOnly, lastMonthOnly, longOnly, shortOnly, memoOnly, noMemoOnly, lastMonthPrefix, weekStart, studySort]);
  const shownStudyCsv = [
    "date,subject,minutes,memo",
    ...filteredStudy.map((e) => [e.date, e.subject, e.minutes, e.memo].map(csvCell).join(",")),
  ].join("\n");
  const shownStudyText = filteredStudy
    .map((e) => `${e.date.replaceAll("-", "/")} ${e.subject} ${fmtStudyMin(e.minutes)}${e.memo ? ` ${e.memo}` : ""}`)
    .join("\n");
  const filteredStudyTotal = useMemo(() => filteredStudy.reduce((s, e) => s + e.minutes, 0), [filteredStudy]);
  const shownSubjectTotals = useMemo(() => {
    const map = new Map<string, { total: number; count: number }>();
    for (const e of filteredStudy) {
      const cur = map.get(e.subject) ?? { total: 0, count: 0 };
      cur.total += e.minutes;
      cur.count += 1;
      map.set(e.subject, cur);
    }
    return [...map.entries()].sort((a, b) => b[1].total - a[1].total);
  }, [filteredStudy]);
  const shownDateTotals = useMemo(() => {
    const map = new Map<string, { total: number; count: number }>();
    for (const e of filteredStudy) {
      const cur = map.get(e.date) ?? { total: 0, count: 0 };
      cur.total += e.minutes;
      cur.count += 1;
      map.set(e.date, cur);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [filteredStudy]);
  const recent = showAllStudy ? filteredStudy : filteredStudy.slice(0, 30);
  const weekEntryCount = useMemo(() => entries.filter((e) => e.date >= weekStart && e.date <= todayStr()).length, [entries, weekStart]);
  const last7EntryCount = useMemo(() => entries.filter((e) => e.date >= todayStr(-6) && e.date <= todayStr()).length, [entries]);
  const last30EntryCount = useMemo(() => entries.filter((e) => e.date >= todayStr(-29) && e.date <= todayStr()).length, [entries]);
  const lastWeekEntryCount = useMemo(() => entries.filter((e) => e.date >= mondayOf(todayStr(-7)) && e.date < weekStart).length, [entries, weekStart]);
  const last30Total = useMemo(() => entries.filter((e) => e.date >= todayStr(-29) && e.date <= todayStr()).reduce((s, e) => s + e.minutes, 0), [entries]);
  const prev7Total = useMemo(() => entries.filter((e) => e.date >= todayStr(-13) && e.date <= todayStr(-7)).reduce((s, e) => s + e.minutes, 0), [entries]);
  const prev7EntryCount = useMemo(() => entries.filter((e) => e.date >= todayStr(-13) && e.date <= todayStr(-7)).length, [entries]);
  const studyTodayCount = useMemo(() => entries.filter((e) => e.date === todayStr()).length, [entries]);
  const studyYesterdayCount = useMemo(() => entries.filter((e) => e.date === todayStr(-1)).length, [entries]);
  const monthEntryCount = useMemo(() => entries.filter((e) => e.date.startsWith(todayStr().slice(0, 7))).length, [entries]);
  const lastMonthEntryCount = useMemo(() => entries.filter((e) => e.date.startsWith(lastMonthPrefix)).length, [entries, lastMonthPrefix]);
  const longEntryCount = useMemo(() => entries.filter((e) => e.minutes >= 60).length, [entries]);
  const shortEntryCount = useMemo(() => entries.filter((e) => e.minutes < 30).length, [entries]);
  const memoEntryCount = useMemo(() => entries.filter((e) => e.memo.trim() !== "").length, [entries]);
  const noMemoEntryCount = useMemo(() => entries.filter((e) => e.memo.trim() === "").length, [entries]);
  const studySummaryText = `${t("今日")}：${fmtStudyMin(todayTotal)} ／ ${t("今週")}：${fmtStudyMin(weekTotal)} ／ ${t("今月")}：${fmtStudyMin(monthTotal)} ／ ${t("連続学習")}：${streak}${t("日")} ／ ${t("合計")}：${fmtStudyMin(totalAll)} ／ ${t("週間目標の達成率")}：${goalPct}%`;

  return (
    <div className={ROOT}>
      <Head icon="book-open" title={t("学習記録")} sub={t("科目ごとの学習時間を記録して目標達成をチェック")} acc="violet" />
      <p className="text-xs text-slate-400">{t("科目と日付ごとに学習時間（分）を記録します。今日・今週・今月の合計、週間目標の達成率、連続学習日数、科目別の累計と直近7日のグラフを表示します。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-4 gap-2">
        <Kpi k={t("今日")} v={fmtStudyMin(todayTotal)} acc="violet" />
        <Kpi k={t("今週")} v={fmtStudyMin(weekTotal)} acc="violet" />
        <Kpi k={t("今月")} v={fmtStudyMin(monthTotal)} acc="violet" />
        <Kpi k={t("連続学習")} v={`${streak}${t("日")}`} acc="violet" />
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className="flex flex-wrap items-center gap-2">
          <div className={SECT}>{t("週間目標の達成率")}</div>
          <span className="font-mono text-sm">{weekTotal} / {goal} {t("分")}（{goalPct}%）</span>
          {goal > 0 && weekTotal < goal && <span className="text-sm font-semibold text-violet-300">{t("残り")} {fmtStudyMin(goal - weekTotal)}</span>}
          <label className="ml-auto flex items-center gap-1 text-xs text-slate-400">{t("週間目標（分）")}
            <input className={`${IN} w-24 font-mono`} type="number" min="0" value={goal} onChange={(e) => setGoal(Math.max(0, parseInt(e.target.value, 10) || 0))} />
          </label>
          <span className="flex items-center gap-1">
            {[300, 600, 900, 1200].map((n) => (
              <button key={n} type="button" className={goal === n ? BTN : BTN2} aria-pressed={goal === n} aria-label={`${t("週間目標（分）")} ${n}`} onClick={() => setGoal(n)}>{fmtStudyMin(n)}</button>
            ))}
          </span>
        </div>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-900/70 ring-1 ring-slate-700">
          <div className="h-full bg-violet-500 transition-all" style={{ width: `${goalPct}%` }} />
        </div>
        {goal > 0 && weekTotal >= goal && <div className="mt-1 text-sm font-semibold text-emerald-300"><LucideGlyph name="party-popper" size={13} /> {t("今週の目標を達成しました")}</div>}
        {dailyPace > 0 && (
          <div className="mt-1 text-xs text-slate-400">{t("残り")} {remainingDaysInWeek}{t("日")} ／ {t("1日あたり")} {fmtStudyMin(dailyPace)}</div>
        )}
        {entries.length > 0 && (
          <div className="mt-2"><CopyBtn text={studySummaryText} label={t("集計をコピー")} /></div>
        )}
        {entries.length > 0 && (
          <button
            type="button"
            className="mt-1 block text-left text-xs text-slate-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20"
            aria-pressed={lastWeekOnly}
            onClick={() => setLastWeekOnly((v) => !v)}
          >
            {t("先週")}：{fmtStudyMin(lastWeekTotal)}（{t("今週")} {weekTotal - lastWeekTotal >= 0 ? "+" : "−"}{fmtStudyMin(Math.abs(weekTotal - lastWeekTotal))}）
          </button>
        )}
        {lastMonthEntryCount > 0 && (
          <button
            type="button"
            className="mt-1 block text-left text-xs text-slate-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20"
            aria-pressed={lastMonthOnly}
            onClick={() => setLastMonthOnly((v) => !v)}
          >
            {t("先月")}：{fmtStudyMin(lastMonthTotal)}（{t("今月")} {monthTotal - lastMonthTotal >= 0 ? "+" : "−"}{fmtStudyMin(Math.abs(monthTotal - lastMonthTotal))}）
          </button>
        )}
        {entries.length > 0 && (
          <button
            type="button"
            className="mt-1 block text-left text-xs text-slate-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20"
            aria-pressed={dateFilter === todayStr(-1)}
            onClick={() => setDateFilter((p) => (p === todayStr(-1) ? "" : todayStr(-1)))}
          >
            {t("昨日")}：{fmtStudyMin(yesterdayTotal)}（{t("今日")} {todayTotal - yesterdayTotal >= 0 ? "+" : "−"}{fmtStudyMin(Math.abs(todayTotal - yesterdayTotal))}）
          </button>
        )}
        {entries.length > 0 && (
          <div className="mt-1 text-xs text-slate-400">{t("合計")}：{fmtStudyMin(totalAll)} ／ {t("今週")}・{t("1日平均")}：{fmtStudyMin(weekDailyAvg)} ／ {t("今月")}・{t("1日平均")}：{fmtStudyMin(monthDailyAvg)}</div>
        )}
        {entries.length > 0 && (
          <div className="mt-1 text-xs text-slate-400">{t("最長連続")}：{longestStreak}{t("日")} ／ {t("連続学習")}：{streak}{t("日")}</div>
        )}
        {last30EntryCount > 0 && (
          <button
            type="button"
            className="mt-1 block text-left text-xs text-slate-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20"
            aria-pressed={last30Only}
            onClick={() => setLast30Only((v) => !v)}
          >
            {t("直近30日")}：{t("合計")} {fmtStudyMin(last30Total)} ／ {t("1日平均")} {fmtStudyMin(Math.round(last30Total / 30))} ／ {last30EntryCount}{t("件")}
          </button>
        )}
        {(last7EntryCount > 0 || prev7EntryCount > 0) && (
          <button
            type="button"
            className="mt-1 block text-left text-xs text-slate-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20"
            aria-pressed={last7Only}
            onClick={() => setLast7Only((v) => !v)}
          >
            {t("直近7日")}：{t("合計")} {fmtStudyMin(week7Total)} ／ {t("前の7日間")} {fmtStudyMin(prev7Total)}（{week7Total - prev7Total >= 0 ? "+" : "−"}{fmtStudyMin(Math.abs(week7Total - prev7Total))}）
          </button>
        )}
        {bestDay && (
          <div className="mt-1">
            <button
              type="button"
              className={BTN2}
              aria-pressed={dateFilter === bestDay.date}
              onClick={() => setDateFilter((p) => (p === bestDay.date ? "" : bestDay.date))}
            >
              {t("ベスト日")}：{bestDay.date.replaceAll("-", "/")} ・ {fmtStudyMin(bestDay.total)}
            </button>
          </div>
        )}
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("直近7日の推移")}</div>
        <svg viewBox="0 0 280 100" className="mt-1 w-full" role="img" aria-label={t("直近7日の推移")}>
          {week7.map((d, ix) => {
            const h = (d.total / maxBar) * 78;
            const x = 14 + ix * 38;
            const selected = dateFilter === d.date;
            return (
              <g
                key={d.date}
                style={{ cursor: "pointer" }}
                role="button"
                aria-label={`${d.date} ${d.total}${t("分")}`}
                onClick={() => setDateFilter((p) => (p === d.date ? "" : d.date))}
              >
                <rect x={x} y={88 - h} width="24" height={Math.max(h, 2)} rx="3" fill={selected ? "#c4b5fd" : "#8b5cf6"} />
                {d.total > 0 && <text x={x + 12} y={84 - h} textAnchor="middle" fontSize="8" fill="#c4b5fd">{d.total}</text>}
                <text x={x + 12} y="99" textAnchor="middle" fontSize="8" fill={selected ? "#c4b5fd" : "#94a3b8"}>{d.date.slice(5).replace("-", "/")}</text>
              </g>
            );
          })}
        </svg>
        {week7Total > 0 && (
          <div className="mt-1 text-xs text-slate-400">{t("直近7日")}：{t("合計")} {fmtStudyMin(week7Total)} ／ {t("1日平均")} {fmtStudyMin(Math.round(week7Total / 7))}</div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <span className={SECT}><LucideGlyph name="timer" size={13} /> {t("タイマー")}</span>
        <span className="font-mono text-xl font-semibold">{fmtTimer(timerSeconds)}</span>
        {timerStartedAt === null ? (
          <button type="button" className={BTN} onClick={() => setTimerStartedAt(Date.now())}>{timerBase > 0 ? t("再開") : t("開始")}</button>
        ) : (
          <button type="button" className={BTN} onClick={pauseTimer}>{t("一時停止")}</button>
        )}
        <span className="flex items-center gap-1">
          {timerSeconds > 0 && <button type="button" className={BTN2} aria-label={`${t("タイマー")}から5分引く`} onClick={() => addTimerMinutes(-5)}>-5{t("分")}</button>}
          {[5, 10].map((n) => (
            <button key={n} type="button" className={BTN2} aria-label={`${t("タイマー")}に${n}分追加`} onClick={() => addTimerMinutes(n)}>+{n}{t("分")}</button>
          ))}
        </span>
        {timerSeconds > 0 && <button type="button" className={BTN2} onClick={applyTimer}>→ {Math.max(1, Math.round(timerSeconds / 60))}{t("分")}を{t("時間（分）")}に反映</button>}
        {timerSeconds >= 60 && editingId === null && subject.trim() !== "" && <button type="button" className={BTN2} onClick={recordTimer}><LucideGlyph name="timer" size={13} /> {t("学習を記録")}（{Math.max(1, Math.round(timerSeconds / 60))}{t("分")}）</button>}
        {(timerSeconds > 0 || timerStartedAt !== null) && <button type="button" className={BTN2} onClick={resetTimer}>{t("リセット")}</button>}
      </div>
      <div ref={studyFormRef} className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{editingId !== null ? t("記録を編集") : t("学習を記録")}</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <label className={LBL}>{t("日付")}
            <input className={`${IN} w-40 font-mono`} type="date" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} />
          </label>
          <span className="flex items-end gap-1">
            <button type="button" className={date === todayStr() ? BTN : BTN2} aria-pressed={date === todayStr()} onClick={() => setDate(todayStr())}>{t("今日")}</button>
            <button type="button" className={date === todayStr(-1) ? BTN : BTN2} aria-pressed={date === todayStr(-1)} onClick={() => setDate(todayStr(-1))}>{t("昨日")}</button>
          </span>
          <input className={`${IN} min-w-28 flex-1`} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={t("科目（例：数学）")} onKeyDown={(e) => e.key === "Enter" && add()} list="studylog-subjects" />
          <datalist id="studylog-subjects">
            {subjectTotals.map(([s]) => <option key={s} value={s} />)}
          </datalist>
          {subjectTotals.length > 0 && (
            <span className="flex items-end gap-1">
              {subjectTotals.slice(0, 5).map(([s]) => (
                <button key={s} type="button" className={subject === s ? BTN : BTN2} aria-pressed={subject === s} onClick={() => setSubject(s)}>{s}</button>
              ))}
            </span>
          )}
          <label className={LBL}>{t("時間（分）")}
            <input className={`${IN} w-24 font-mono`} type="number" min="0" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </label>
          <span className="flex items-end gap-1">
            {[15, 30, 45, 60, 90].map((n) => (
              <button key={n} type="button" className={minutes === String(n) ? BTN : BTN2} aria-pressed={minutes === String(n)} onClick={() => setMinutes(String(n))}>{n}{t("分")}</button>
            ))}
          </span>
          <span className="flex items-end gap-1">
            {[15, 30, 60].map((n) => (
              <button key={n} type="button" className={BTN2} onClick={() => setMinutes(String(Math.max(0, (parseInt(minutes, 10) || 0) + n)))}>+{n}{t("分")}</button>
            ))}
          </span>
          <input className={`${IN} min-w-28 flex-1`} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t("メモ")} onKeyDown={(e) => e.key === "Enter" && add()} />
          <button className={`${BTN} self-end`} onClick={add}>{editingId !== null ? t("保存") : t("追加")}</button>
          {editingId !== null && <button className={`${BTN2} self-end`} onClick={resetStudyForm}>{t("キャンセル")}</button>}
        </div>
      </div>
      {subjectTotals.length > 0 && (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <div className={SECT}>{t("科目別の累計")}</div>
            <span className="ml-auto flex gap-1"><CopyBtn text={csv} label={t("CSVでコピー")} /><button className={BTN2} onClick={() => downloadTextFile(`studylog-${todayStr()}.csv`, "\uFEFF" + csv)}><LucideGlyph name="download" size={13} /> {t("CSVをダウンロード")}</button></span>
          </div>
          <div className="mt-1 flex flex-col gap-1">
            {subjectTotals.map(([s, total]) => (
              <button
                key={s}
                type="button"
                aria-pressed={subjectFilter === s}
                onClick={() => setSubjectFilter((p) => (p === s ? "" : s))}
                className={`flex w-full flex-wrap items-center gap-2 rounded-xl px-3 py-1.5 text-left ring-1 ${subjectFilter === s ? "bg-violet-500/15 ring-violet-400/60" : "bg-slate-800/60 ring-slate-700"} transition active:scale-[0.98]`}
              >
                <span className="flex-1 text-sm">{s}</span>
                <span className="font-mono text-sm">{fmtStudyMin(total)} ／ {totalAll > 0 ? Math.round((total / totalAll) * 100) : 0}% ／ {subjectCounts.get(s) ?? 0}{t("件")} ／ {t("1回平均")} {fmtStudyMin(Math.round(total / Math.max(1, subjectCounts.get(s) ?? 0)))}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {subjectTotals.length > 1 && (
        <div className="flex flex-wrap gap-1">
          <button className={subjectFilter === "" ? BTN : BTN2} onClick={() => setSubjectFilter("")}>{t("すべて")}</button>
          {subjectTotals.map(([s]) => (
            <button key={s} className={subjectFilter === s ? BTN : BTN2} onClick={() => setSubjectFilter(s)}>{s}</button>
          ))}
        </div>
      )}
      {dateFilter && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">{t("日付")}：<span className="font-mono">{dateFilter.replaceAll("-", "/")}</span></span>
          <button type="button" className={BTN2} aria-label={`${t("日付")}を1日前にずらす`} onClick={() => setDateFilter((p) => addDaysStr(p, -1))}>-1{t("日")}</button>
          <button type="button" className={BTN2} aria-label={`${t("日付")}を1日後にずらす`} onClick={() => setDateFilter((p) => addDaysStr(p, 1))}>+1{t("日")}</button>
          <button className={BTN2} onClick={() => setDateFilter("")}>{t("すべて")}</button>
        </div>
      )}
      {entries.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${IN} min-w-32 flex-1`} value={studyQuery} onChange={(e) => setStudyQuery(e.target.value)} placeholder={t("科目・メモで検索")} />
          {studyQuery.trim() !== "" && <button type="button" className={BTN2} aria-label="検索をクリア" onClick={() => setStudyQuery("")}><LucideGlyph name="x" size={13} /></button>}
          <label className={LBL}>{t("並び順")}
            <select className={`${IN} w-36`} value={studySort} onChange={(e) => setStudySort(e.target.value as typeof studySort)}>
              <option value="newest">{t("新しい順")}</option>
              <option value="oldest">{t("古い順")}</option>
              <option value="longest">{t("時間が長い順")}</option>
              <option value="shortest">{t("時間が短い順")}</option>
            </select>
          </label>
          <button className={weekOnly ? BTN : BTN2} aria-pressed={weekOnly} onClick={() => setWeekOnly((v) => !v)}>{t("今週")}のみ（{weekEntryCount}{t("件")}）</button>
          {last7EntryCount > 0 && <button className={last7Only ? BTN : BTN2} aria-pressed={last7Only} onClick={() => setLast7Only((v) => !v)}>{t("直近7日")}のみ（{last7EntryCount}{t("件")}）</button>}
          {last30EntryCount > 0 && <button className={last30Only ? BTN : BTN2} aria-pressed={last30Only} onClick={() => setLast30Only((v) => !v)}>{t("直近30日")}のみ（{last30EntryCount}{t("件")}）</button>}
          {lastWeekEntryCount > 0 && <button className={lastWeekOnly ? BTN : BTN2} aria-pressed={lastWeekOnly} onClick={() => setLastWeekOnly((v) => !v)}>{t("先週")}のみ（{lastWeekEntryCount}{t("件")}）</button>}
          <button className={studyTodayOnly ? BTN : BTN2} aria-pressed={studyTodayOnly} onClick={() => setStudyTodayOnly((v) => !v)}>{t("今日")}のみ（{studyTodayCount}{t("件")}）</button>
          {studyYesterdayCount > 0 && <button className={studyYesterdayOnly ? BTN : BTN2} aria-pressed={studyYesterdayOnly} onClick={() => setStudyYesterdayOnly((v) => !v)}>{t("昨日")}のみ（{studyYesterdayCount}{t("件")}）</button>}
          <button className={monthOnly ? BTN : BTN2} aria-pressed={monthOnly} onClick={() => setMonthOnly((v) => !v)}>{t("今月")}のみ（{monthEntryCount}{t("件")}）</button>
          {lastMonthEntryCount > 0 && <button className={lastMonthOnly ? BTN : BTN2} aria-pressed={lastMonthOnly} onClick={() => setLastMonthOnly((v) => !v)}>{t("先月")}のみ（{lastMonthEntryCount}{t("件")}）</button>}
          {longEntryCount > 0 && <button className={longOnly ? BTN : BTN2} aria-pressed={longOnly} onClick={() => setLongOnly((v) => !v)}>60{t("分")}{t("以上")}のみ（{longEntryCount}{t("件")}）</button>}
          {shortEntryCount > 0 && <button className={shortOnly ? BTN : BTN2} aria-pressed={shortOnly} onClick={() => setShortOnly((v) => !v)}>30{t("分")}{t("未満")}のみ（{shortEntryCount}{t("件")}）</button>}
          {memoEntryCount > 0 && <button className={memoOnly ? BTN : BTN2} aria-pressed={memoOnly} onClick={() => { setMemoOnly((v) => !v); setNoMemoOnly(false); }}>{t("メモ")}ありのみ（{memoEntryCount}{t("件")}）</button>}
          {noMemoEntryCount > 0 && memoEntryCount > 0 && <button className={noMemoOnly ? BTN : BTN2} aria-pressed={noMemoOnly} onClick={() => { setNoMemoOnly((v) => !v); setMemoOnly(false); }}>{t("メモ")}なしのみ（{noMemoEntryCount}{t("件")}）</button>}
          {(subjectFilter !== "" || dateFilter !== "" || studyQuery.trim() !== "" || weekOnly || last7Only || last30Only || lastWeekOnly || studyTodayOnly || studyYesterdayOnly || monthOnly || lastMonthOnly || longOnly || shortOnly || memoOnly || noMemoOnly) && (
            <>
              <span className="text-xs text-slate-400">{recent.length}{t("件")} / {entries.length}{t("件")}</span>
              <button className={BTN2} onClick={() => { setSubjectFilter(""); setDateFilter(""); setStudyQuery(""); setWeekOnly(false); setLast7Only(false); setLast30Only(false); setLastWeekOnly(false); setStudyTodayOnly(false); setStudyYesterdayOnly(false); setMonthOnly(false); setLastMonthOnly(false); setLongOnly(false); setShortOnly(false); setMemoOnly(false); setNoMemoOnly(false); }}>{t("リセット")}</button>
            </>
          )}
          {filteredStudy.length > 0 && filteredStudy.length < entries.length && <span className="text-xs text-slate-400">{t("表示中")}：{t("合計")} {fmtStudyMin(filteredStudyTotal)} ／ {t("1回平均")} {fmtStudyMin(Math.round(filteredStudyTotal / filteredStudy.length))}</span>}
          {filteredStudy.length > 0 && filteredStudy.length < entries.length && shownSubjectTotals.length > 1 && (
            <span className="flex basis-full flex-wrap gap-1">
              {shownSubjectTotals.map(([s, tot]) => (
                <button key={s} type="button" className={BTN2} aria-pressed={subjectFilter === s} aria-label={`${s}で絞り込む`} onClick={() => setSubjectFilter((p) => (p === s ? "" : s))}>{s}：{fmtStudyMin(tot.total)}（{tot.count}{t("件")}）</button>
              ))}
            </span>
          )}
          {filteredStudy.length > 0 && filteredStudy.length < entries.length && shownDateTotals.length > 1 && (
            <span className="flex basis-full flex-wrap gap-1">
              {shownDateTotals.map(([d, tot]) => (
                <button key={d} type="button" className={BTN2} aria-pressed={dateFilter === d} aria-label={`${d.replaceAll("-", "/")}で絞り込む`} onClick={() => setDateFilter((p) => (p === d ? "" : d))}>{d.replaceAll("-", "/")}：{fmtStudyMin(tot.total)}（{tot.count}{t("件")}）</button>
              ))}
            </span>
          )}
          {filteredStudy.length > 0 && filteredStudy.length < entries.length && <CopyBtn text={shownStudyCsv} label={t("表示中をCSVでコピー")} />}
          {filteredStudy.length > 0 && filteredStudy.length < entries.length && <button className={BTN2} onClick={() => downloadTextFile(`studylog-shown-${todayStr()}.csv`, "\uFEFF" + shownStudyCsv)}><LucideGlyph name="download" size={13} /> {t("表示中をCSVでダウンロード")}</button>}
          {filteredStudy.length > 0 && filteredStudy.length < entries.length && <CopyBtn text={shownStudyText} label={t("表示中をコピー")} />}
          {filteredStudy.length > 0 && filteredStudy.length < entries.length && <button className={BTN2} onClick={() => { const ids = new Set(filteredStudy.map((e) => e.id)); setEntries((p) => p.map((e) => (ids.has(e.id) ? { ...e, minutes: e.minutes + 15 } : e))); }}><LucideGlyph name="plus" size={13} /> {t("表示中")} +15{t("分")}（{filteredStudy.length}{t("件")}）</button>}
          {filteredStudy.length > 0 && filteredStudy.length < entries.length && filteredStudy.some((e) => e.minutes > 0) && <button className={BTN2} onClick={() => { const ids = new Set(filteredStudy.map((e) => e.id)); setEntries((p) => p.map((e) => (ids.has(e.id) ? { ...e, minutes: Math.max(0, e.minutes - 15) } : e))); }}>− {t("表示中")} -15{t("分")}（{filteredStudy.length}{t("件")}）</button>}
          {filteredStudy.length > 0 && filteredStudy.length < entries.length && <button className={BTN2} aria-label={`${t("表示中")}の日付を1日前にずらす`} onClick={() => { const ids = new Set(filteredStudy.map((e) => e.id)); setEntries((p) => p.map((e) => (ids.has(e.id) ? { ...e, date: addDaysStr(e.date, -1) } : e))); }}>− {t("表示中")} {t("日付")} -1{t("日")}（{filteredStudy.length}{t("件")}）</button>}
          {filteredStudy.length > 0 && filteredStudy.length < entries.length && <button className={BTN2} aria-label={`${t("表示中")}の日付を1日後にずらす`} onClick={() => { const ids = new Set(filteredStudy.map((e) => e.id)); setEntries((p) => p.map((e) => (ids.has(e.id) ? { ...e, date: addDaysStr(e.date, 1) } : e))); }}><LucideGlyph name="plus" size={13} /> {t("表示中")} {t("日付")} +1{t("日")}（{filteredStudy.length}{t("件")}）</button>}
          {filteredStudy.length > 0 && filteredStudy.length < entries.length && subject.trim() !== "" && filteredStudy.some((e) => e.subject !== subject.trim()) && <button className={BTN2} aria-label={`${t("表示中")}の${t("科目")}を${subject.trim()}に変更`} onClick={() => { const s = subject.trim(); const ids = new Set(filteredStudy.map((e) => e.id)); setEntries((p) => p.map((e) => (ids.has(e.id) ? { ...e, subject: s } : e))); }}><LucideGlyph name="pencil" size={12} /> {t("表示中")} {t("科目")}→{subject.trim()}（{filteredStudy.length}{t("件")}）</button>}
          {filteredStudy.length > 0 && filteredStudy.length < entries.length && filteredStudy.some((e) => e.date !== todayStr()) && <button className={BTN2} aria-label={`${t("表示中")}の日付を今日に移動`} onClick={() => { const ids = new Set(filteredStudy.map((e) => e.id)); setEntries((p) => p.map((e) => (ids.has(e.id) ? { ...e, date: todayStr() } : e))); }}><LucideGlyph name="calendar-days" size={13} /> {t("表示中")} {t("今日")}へ（{filteredStudy.length}{t("件")}）</button>}
          {filteredStudy.length > 0 && filteredStudy.length < entries.length && <button className={BTN2} aria-label={`${t("表示中")}を今日の日付で複製`} onClick={() => { let nextId = Math.max(0, ...entries.map((e) => e.id)); const copies = filteredStudy.map((e) => ({ ...e, id: ++nextId, date: todayStr() })); setEntries((p) => [...p, ...copies]); }}><LucideGlyph name="copy" size={13} /> {t("表示中")} {t("今日")}で{t("複製")}（{filteredStudy.length}{t("件")}）</button>}
          {filteredStudy.length > 0 && filteredStudy.length < entries.length && filteredStudy.some((e) => e.memo.trim() !== "") && <button className={BTN2} aria-label={`${t("表示中")}の${t("メモ")}を消す`} onClick={() => { const ids = new Set(filteredStudy.map((e) => e.id)); setEntries((p) => p.map((e) => (ids.has(e.id) ? { ...e, memo: "" } : e))); }}><LucideGlyph name="x" size={13} /> {t("表示中")} {t("メモ")}（{filteredStudy.filter((e) => e.memo.trim() !== "").length}{t("件")}）</button>}
          {filteredStudy.length > 0 && filteredStudy.length < entries.length && <button className={BTN2} onClick={() => deleteStudyEntries(filteredStudy)}><LucideGlyph name="x" size={13} /> {t("表示中")}（{filteredStudy.length}{t("件")}）</button>}
        </div>
      )}
      {deletedStudy.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">{deletedStudy.length}{t("件")}</span>
          <button type="button" className={BTN2} onClick={undoDeleteStudy}><LucideGlyph name="undo-2" size={13} /> {t("元に戻す")}</button>
          <button type="button" className={BTN2} aria-label="取り消しを消す" onClick={() => setDeletedStudy([])}><LucideGlyph name="x" size={13} /></button>
        </div>
      )}
      <div className="flex flex-col gap-1">
        {recent.length === 0 && <p className="text-sm text-slate-400">{entries.length === 0 ? t("まだ記録がありません。") : t("条件に合う記録がありません。")}</p>}
        {recent.map((e) => (
          <div key={e.id} className={`flex flex-wrap items-center gap-2 rounded-xl px-3 py-1.5 ring-1 ${e.date > todayStr() ? "bg-amber-500/10 ring-amber-500/50" : editingId === e.id ? "bg-sky-500/10 ring-sky-400/60" : "bg-slate-800/60 ring-slate-700"}`}>
            <button type="button" className="font-mono text-xs text-slate-400 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-pressed={dateFilter === e.date} aria-label={`${e.date.replaceAll("-", "/")}で絞り込む`} onClick={() => setDateFilter((p) => (p === e.date ? "" : e.date))}>{e.date.replaceAll("-", "/")}</button>
            <span className="flex-1 text-sm"><button type="button" className="underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-pressed={subjectFilter === e.subject} aria-label={`${e.subject}で絞り込む`} onClick={() => setSubjectFilter((p) => (p === e.subject ? "" : e.subject))}>{e.subject}</button>{e.memo ? <span className="block text-xs text-slate-400">{e.memo}</span> : null}</span>
            <span className="font-mono text-sm">{fmtStudyMin(e.minutes)}</span>
            {editingId === e.id && <span className="text-xs font-semibold text-sky-300"><LucideGlyph name="pencil" size={12} /> {t("編集")}</span>}
            {e.date > todayStr() && <span className="text-sm font-semibold text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> {t("未来の日時です")}</span>}
            <button className={BTN2} aria-label={`${e.subject}の日付を1日前にずらす`} onClick={() => shiftStudyDate(e.id, -1)}>-1{t("日")}</button>
            <button className={BTN2} aria-label={`${e.subject}の日付を1日後にずらす`} onClick={() => shiftStudyDate(e.id, 1)}>+1{t("日")}</button>
            {e.date !== todayStr() && <button className={BTN2} aria-label={`${e.subject}の日付を今日に移動`} onClick={() => moveStudyToToday(e.id)}>{t("今日")}へ</button>}
            <button className={BTN2} aria-label={`${e.subject}から15分減らす`} onClick={() => bumpStudy(e.id, -15)}>-15{t("分")}</button>
            <button className={BTN2} aria-label={`${e.subject}に15分追加`} onClick={() => bumpStudy(e.id, 15)}>+15{t("分")}</button>
            {e.minutes > 0 && <button className={BTN2} aria-label={`${e.subject}の時間を2倍にする`} onClick={() => setEntries((p) => p.map((x) => (x.id === e.id ? { ...x, minutes: x.minutes * 2 } : x)))}>×2</button>}
            {e.minutes >= 2 && <button className={BTN2} aria-label={`${e.subject}の時間を半分にする`} onClick={() => setEntries((p) => p.map((x) => (x.id === e.id ? { ...x, minutes: Math.max(1, Math.floor(x.minutes / 2)) } : x)))}>÷2</button>}
            {e.memo.trim() !== "" && <button className={BTN2} aria-label={`${e.subject}の${t("メモ")}を消す`} onClick={() => setEntries((p) => p.map((x) => (x.id === e.id ? { ...x, memo: "" } : x)))}><LucideGlyph name="x" size={13} /> {t("メモ")}</button>}
            <button className={BTN2} aria-label={`${e.subject}を今日の日付で複製`} onClick={() => duplicateStudy(e)}>{t("複製")}</button>
            <button className={BTN2} onClick={() => startStudyEdit(e)}>{t("編集")}</button>
            <CopyBtn text={`${e.date.replaceAll("-", "/")} ${e.subject} ${fmtStudyMin(e.minutes)}${e.memo ? ` ${e.memo}` : ""}`} label={t("コピー")} />
            <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${e.subject}を削除`} onClick={() => deleteStudyEntries([e])}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        {filteredStudy.length > 30 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">{recent.length}{t("件")} / {filteredStudy.length}{t("件")}</span>
            <button type="button" className={BTN2} aria-pressed={showAllStudy} onClick={() => setShowAllStudy((v) => !v)}>{showAllStudy ? t("30件まで表示") : t("すべて表示")}</button>
          </div>
        )}
      </div>
    </div>
  );
}
