import { useEffect, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal, AppHeader, Tabs, Switch, SEL } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily2";
import { I18nText } from "../../components/I18nText";

/* ---------------- 冷蔵庫・在庫メモ ---------------- */
export interface FridgeItem {
  id: number; name: string; qty: number; unit: string; expires: string; category: string;
  place?: string; note?: string; pinned?: boolean;
}
interface ConsumedRec { id: number; name: string; qty: number; unit: string; date: string; category?: string; place?: string }
const CATEGORIES = ["野菜", "肉・魚", "乳製品", "飲み物", "調味料", "冷凍", "その他"];
const PLACES = ["冷蔵", "冷凍庫", "常温"];
function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function daysLeft(expires: string): number | null {
  if (!expires) return null;
  const a = new Date(todayStr() + "T00:00:00").getTime();
  const b = new Date(expires + "T00:00:00").getTime();
  if (Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
}
function addDaysStr(base: string, days: number): string {
  const d = new Date((base || todayStr()) + "T00:00:00");
  if (Number.isNaN(d.getTime())) return base;
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function FridgeApp() {
  const [items, setItems] = useLocal<FridgeItem[]>("webos.fridge.items", [
    { id: 1, name: "牛乳", qty: 1, unit: "本", expires: todayStr(), category: "乳製品" },
    { id: 2, name: "卵", qty: 10, unit: "個", expires: todayStr(), category: "その他" },
  ]);
  const [consumed, setConsumed] = useLocal<ConsumedRec[]>("webos.fridge.consumed", []);
  const [name, setName] = useState("");
  const [qty, setQty] = useState("1");
  const [unit, setUnit] = useState("個");
  const [expires, setExpires] = useState(todayStr());
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [place, setPlace] = useState(PLACES[0]);
  const [note, setNote] = useState("");
  const [filter, setFilter] = useState<"all" | "soon" | "expired" | "low" | "nodate" | "today">("all");
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [placeFilter, setPlaceFilter] = useState("all");
  const [memoOnly, setMemoOnly] = useState(false);
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [sortMode, setSortMode] = useState<"expiry" | "name" | "qty" | "qtyDesc" | "new" | "old">("expiry");
  const [editId, setEditId] = useState<number | null>(null);
  const [eName, setEName] = useState("");
  const [eQty, setEQty] = useState("1");
  const [eUnit, setEUnit] = useState("個");
  const [eExpires, setEExpires] = useState("");
  const [eCategory, setECategory] = useState(CATEGORIES[0]);
  const [ePlace, setEPlace] = useState(PLACES[0]);
  const [eNote, setENote] = useState("");
  const [bulkCategory, setBulkCategory] = useState(CATEGORIES[0]);
  const [bulkPlace, setBulkPlace] = useState(PLACES[0]);
  const [bulkNote, setBulkNote] = useState("");
  const [bulkExpires, setBulkExpires] = useState(todayStr());
  const [showConsumed, setShowConsumed] = useState(false);
  const [showAllConsumed, setShowAllConsumed] = useState(false);
  const [consumedQuery, setConsumedQuery] = useState("");
  const [consumedDate, setConsumedDate] = useState("");
  const [consumedCat, setConsumedCat] = useState("all");
  const [consumedPlace, setConsumedPlace] = useState("all");
  const [consumedSort, setConsumedSort] = useState<"new" | "old" | "qtyDesc" | "name">("new");
  const [consumedWeekOnly, setConsumedWeekOnly] = useState(false);
  const [consumedCopied, setConsumedCopied] = useState("");
  const [copied, setCopied] = useState("");
  const [lastDeleted, setLastDeleted] = useState<FridgeItem | null>(null);
  const [lastDeletedConsumedId, setLastDeletedConsumedId] = useState<number | null>(null);
  const [lastDeletedConsumed, setLastDeletedConsumed] = useState<ConsumedRec | null>(null);
  const [compact, setCompact] = useLocal<boolean>("webos.fridge.compact", false);

  const CARD = "rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3";
  const sorted = [...items].sort((a, b) => {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
    if (sortMode === "new") return b.id - a.id;
    if (sortMode === "old") return a.id - b.id;
    if (sortMode === "name") return a.name.localeCompare(b.name, "ja");
    if (sortMode === "qty") return a.qty - b.qty;
    if (sortMode === "qtyDesc") return b.qty - a.qty || a.name.localeCompare(b.name, "ja");
    return (a.expires || "9999") < (b.expires || "9999") ? -1 : 1;
  });
  const visible = sorted.filter((i) => {
    const d = daysLeft(i.expires);
    if (filter === "soon" && !(d !== null && d >= 0 && d <= 3)) return false;
    if (filter === "expired" && !(d !== null && d < 0)) return false;
    if (filter === "low" && i.qty > 1) return false;
    if (filter === "nodate" && d !== null) return false;
    if (filter === "today" && d !== 0) return false;
    if (catFilter !== "all" && i.category !== catFilter) return false;
    if (placeFilter !== "all" && (i.place ?? "冷蔵") !== placeFilter) return false;
    if (memoOnly && !(i.note ?? "").trim()) return false;
    if (pinnedOnly && !i.pinned) return false;
    const q = query.trim().toLowerCase();
    if (q && !i.name.toLowerCase().includes(q) && !(i.note ?? "").toLowerCase().includes(q) && !i.category.toLowerCase().includes(q) && !(i.place ?? "冷蔵").toLowerCase().includes(q)) return false;
    return true;
  });
  const visibleQty = visible.reduce((s, i) => s + i.qty, 0);
  const isFiltering = filter !== "all" || query.trim() !== "" || catFilter !== "all" || placeFilter !== "all" || memoOnly || pinnedOnly;
  const memoCount = items.filter((i) => (i.note ?? "").trim() !== "").length;
  const pinnedCount = items.filter((i) => i.pinned).length;
  const togglePinned = (i: FridgeItem) =>
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, pinned: !x.pinned } : x));
  const expiredCount = items.filter((i) => { const d = daysLeft(i.expires); return d !== null && d < 0; }).length;
  const soonCount = items.filter((i) => { const d = daysLeft(i.expires); return d !== null && d >= 0 && d <= 3; }).length;
  const lowCount = items.filter((i) => i.qty <= 1).length;
  const noDateCount = items.filter((i) => daysLeft(i.expires) === null).length;
  const todayExpCount = items.filter((i) => daysLeft(i.expires) === 0).length;
  const zeroQtyCount = items.filter((i) => i.qty <= 0).length;
  const clearZeroQty = () => setItems((p) => p.filter((i) => i.qty > 0));
  const totalQty = items.reduce((s, i) => s + i.qty, 0);
  const categoryTotals = CATEGORIES
    .map((c) => ({
      name: c,
      count: items.filter((i) => i.category === c).length,
      qty: items.filter((i) => i.category === c).reduce((s, i) => s + i.qty, 0),
    }))
    .filter((c) => c.count > 0);
  const placeTotals = PLACES
    .map((p) => ({
      name: p,
      count: items.filter((i) => (i.place ?? "冷蔵") === p).length,
      qty: items.filter((i) => (i.place ?? "冷蔵") === p).reduce((s, i) => s + i.qty, 0),
    }))
    .filter((p) => p.count > 0);
  const nameTotals = [...new Set(items.map((i) => `${i.name}\u0000${i.unit}`))]
    .map((key) => {
      const list = items.filter((i) => `${i.name}\u0000${i.unit}` === key);
      return {
        name: list[0]?.name ?? "",
        unit: list[0]?.unit ?? "",
        count: list.length,
        qty: list.reduce((s, i) => s + i.qty, 0),
        earliest: list.map((i) => i.expires).filter(Boolean).sort()[0] ?? "",
      };
    })
    .filter((x) => x.count > 1)
    .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name, "ja"));
  const consumedWeekCount = consumed.filter((r) => r.date >= addDaysStr(todayStr(), -6) && r.date <= todayStr()).length;
  const consumedCats = [...new Set(consumed.map((r) => r.category).filter(Boolean))] as string[];
  const consumedPlaces = [...new Set(consumed.map((r) => r.place).filter(Boolean))] as string[];
  const filteredConsumed = consumed.filter((r) => {
    if (consumedWeekOnly && !(r.date >= addDaysStr(todayStr(), -6) && r.date <= todayStr())) return false;
    if (consumedDate && r.date !== consumedDate) return false;
    if (consumedCat !== "all" && r.category !== consumedCat) return false;
    if (consumedPlace !== "all" && (r.place ?? "冷蔵") !== consumedPlace) return false;
    const q = consumedQuery.trim().toLowerCase();
    return !q || r.name.toLowerCase().includes(q) || (r.category ?? "").toLowerCase().includes(q) || (r.place ?? "").toLowerCase().includes(q);
  });
  const consumedFiltering = consumedQuery.trim() !== "" || consumedDate !== "" || consumedCat !== "all" || consumedPlace !== "all" || consumedWeekOnly;
  const sortedConsumed = [...filteredConsumed].sort((a, b) => {
    if (consumedSort === "old") return a.date === b.date ? a.id - b.id : a.date < b.date ? -1 : 1;
    if (consumedSort === "qtyDesc") return b.qty - a.qty || (a.date < b.date ? 1 : -1);
    if (consumedSort === "name") return a.name.localeCompare(b.name, "ja") || (a.date < b.date ? 1 : -1);
    return a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1;
  });
  const consumedByName = [...new Set(filteredConsumed.map((r) => r.name))]
    .map((n) => ({
      name: n,
      qty: filteredConsumed.filter((r) => r.name === n).reduce((s, r) => s + r.qty, 0),
      unit: filteredConsumed.find((r) => r.name === n)?.unit ?? "",
      count: filteredConsumed.filter((r) => r.name === n).length,
      latest: filteredConsumed.find((r) => r.name === n)?.date ?? "",
      category: filteredConsumed.find((r) => r.name === n)?.category,
      place: filteredConsumed.find((r) => r.name === n)?.place,
    }))
    .sort((a, b) => b.qty - a.qty || b.count - a.count || a.name.localeCompare(b.name, "ja"));

  const mergeNameItems = (name: string, unit: string) => {
    const group = items.filter((i) => i.name === name && i.unit === unit);
    if (group.length < 2) return;
    const withExpiry = group.filter((i) => i.expires);
    const base = withExpiry.length > 0
      ? withExpiry.reduce((a, b) => (a.expires <= b.expires ? a : b))
      : group[0];
    const merged: FridgeItem = {
      ...base,
      qty: group.reduce((s, i) => s + i.qty, 0),
      note: base.note || group.find((i) => (i.note ?? "").trim() !== "")?.note || "",
    };
    const ids = new Set(group.map((i) => i.id));
    setItems((p) => p.flatMap((i) => (i.id === base.id ? [merged] : ids.has(i.id) ? [] : [i])));
    if (editId !== null && ids.has(editId) && editId !== base.id) setEditId(null);
    setCopied(t("重複をまとめる"));
  };

  const nameSuggestions = [...new Set([...items.map((i) => i.name), ...consumed.map((r) => r.name)])];
  const unitSuggestions = [...new Set([...items.map((i) => i.unit), ...consumed.map((r) => r.unit), "個", "本", "袋", "パック", "g", "ml"])];
  const handleNameInput = (v: string) => {
    setName(v);
    const key = v.trim();
    if (!key) return;
    const hit = items.find((i) => i.name === key);
    if (hit) {
      setUnit(hit.unit); setCategory(hit.category); setPlace(hit.place ?? "冷蔵");
      return;
    }
    const rec = consumed.find((r) => r.name === key);
    if (rec) setUnit(rec.unit);
  };

  const add = () => {
    if (!name.trim()) return;
    setItems((p) => [...p, { id: Date.now(), name: name.trim(), qty: Math.max(1, parseInt(qty) || 1), unit: unit.trim() || "個", expires, category, place, note: note.trim() }]);
    setName(""); setQty("1"); setNote("");
  };

  const restockCategory = (c?: string) => (c && CATEGORIES.includes(c) ? c : "その他");
  const restockPlace = (pl?: string) => (pl && PLACES.includes(pl) ? pl : "冷蔵");

  const usedUp = (i: FridgeItem) => {
    const recId = Date.now();
    setConsumed((p) => [{ id: recId, name: i.name, qty: i.qty, unit: i.unit, date: todayStr(), category: i.category, place: i.place ?? "冷蔵" }, ...p].slice(0, 100));
    setItems((p) => p.filter((x) => x.id !== i.id));
    setLastDeleted(i);
    setLastDeletedConsumedId(recId);
  };

  const useOne = (i: FridgeItem) => {
    const recId = Date.now();
    setConsumed((p) => [{ id: recId, name: i.name, qty: 1, unit: i.unit, date: todayStr(), category: i.category, place: i.place ?? "冷蔵" }, ...p].slice(0, 100));
    if (i.qty <= 1) {
      setItems((p) => p.filter((x) => x.id !== i.id));
      setLastDeleted(i);
      setLastDeletedConsumedId(recId);
    } else {
      setItems((p) => p.map((x) => x.id === i.id ? { ...x, qty: x.qty - 1 } : x));
    }
  };

  const restock = (r: ConsumedRec) => {
    // 再入庫時は元の期限が分からないため「期限なし」で入れる（今日を期限にすると入れた直後から期限警告が出てしまう）
    setItems((p) => [...p, { id: Date.now(), name: r.name, qty: Math.max(1, r.qty), unit: r.unit, expires: "", category: restockCategory(r.category), place: restockPlace(r.place) }]);
  };

  const copyConsumed = async () => {
    const text = [t("使い切った記録"), ...consumed.map((r) => `${r.date} ${r.name} ×${r.qty}${r.unit}`)].join("\n");
    try { await navigator.clipboard.writeText(text); setConsumedCopied(t("結果をコピーしました")); }
    catch { setConsumedCopied(t("コピーに失敗しました")); }
  };

  const copyFilteredConsumed = async () => {
    const text = [t("使い切った記録"), ...filteredConsumed.map((r) => `${r.date} ${r.name} ×${r.qty}${r.unit}`)].join("\n");
    try { await navigator.clipboard.writeText(text); setConsumedCopied(t("結果をコピーしました")); }
    catch { setConsumedCopied(t("コピーに失敗しました")); }
  };

  const downloadConsumedList = (list: ConsumedRec[]) => {
    const text = [t("使い切った記録"), ...list.map((r) => `${r.date} ${r.name} ×${r.qty}${r.unit}`)].join("\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "fridge-consumed.txt"; a.click();
    URL.revokeObjectURL(url);
    setConsumedCopied(t("結果を書き出しました"));
  };

  const downloadConsumed = () => downloadConsumedList(consumed);

  const downloadFilteredConsumed = () => downloadConsumedList(filteredConsumed);

  const buildConsumedByNameText = () => {
    const lines = consumedByName.map((x) => `・${x.name} ×${x.qty}${x.unit} (${x.count}${t("件")})`);
    return [t("品目別集計"), ...lines].join("\n");
  };

  const copyConsumedByName = async () => {
    try { await navigator.clipboard.writeText(buildConsumedByNameText()); setConsumedCopied(t("結果をコピーしました")); }
    catch { setConsumedCopied(t("コピーに失敗しました")); }
  };

  const downloadConsumedByName = () => {
    const blob = new Blob([buildConsumedByNameText()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "fridge-consumed-by-name.txt"; a.click();
    URL.revokeObjectURL(url);
    setConsumedCopied(t("結果を書き出しました"));
  };

  const downloadConsumedByNameCsv = () => {
    const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const rows: string[][] = [["name", "qty", "unit", "count", "latest", "category", "place"], ...consumedByName.map((x) => [x.name, String(x.qty), x.unit, String(x.count), x.latest, x.category ?? "", x.place ?? ""])];
    const blob = new Blob([rows.map((row) => row.map(esc).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "fridge-consumed-by-name.csv"; a.click();
    URL.revokeObjectURL(url);
    setConsumedCopied(t("CSVを書き出しました"));
  };

  const downloadConsumedCsv = () => {
    const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const list = consumedFiltering ? filteredConsumed : consumed;
    const lines = list.map((r) => [r.date, r.name, String(r.qty), r.unit, r.category ?? "", r.place ?? ""].map(esc).join(","));
    const blob = new Blob([["date,name,qty,unit,category,place", ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "fridge-consumed.csv"; a.click();
    URL.revokeObjectURL(url);
    setConsumedCopied(t("CSVを書き出しました"));
  };

  const importConsumedCsv = (file: File) => {
    void file.text().then((text) => {
      const base = Date.now();
      const added: ConsumedRec[] = [];
      parseCsvRows(text).forEach((cols, idx) => {
        if (idx === 0 && cols[0]?.trim().toLowerCase() === "date") return;
        const name = (cols[1] ?? "").trim();
        if (!name) return;
        const q = parseInt(cols[2] ?? "");
        const dt = (cols[0] ?? "").trim();
        added.push({
          id: base + idx + 1,
          date: /^\d{4}-\d{2}-\d{2}$/.test(dt) ? dt : todayStr(),
          name,
          qty: Number.isNaN(q) ? 1 : Math.max(0, q),
          unit: (cols[3] ?? "").trim() || "個",
          category: (cols[4] ?? "").trim() || undefined,
          place: (cols[5] ?? "").trim() || undefined,
        });
      });
      if (added.length === 0) { setConsumedCopied(t("読み込める行がありませんでした")); return; }
      setConsumed((p) => [...added, ...p].slice(0, 100));
      setShowConsumed(true);
      setConsumedCopied(`${t("CSVを読み込みました")} (${added.length}${t("件")})`);
    }).catch(() => setConsumedCopied(t("コピーに失敗しました")));
  };

  const restockByName = (x: { name: string; qty: number; unit: string; category?: string; place?: string }) => {
    setItems((p) => [...p, {
      id: Date.now(), name: x.name, qty: Math.max(1, x.qty), unit: x.unit,
      expires: "", category: restockCategory(x.category), place: restockPlace(x.place),
    }]);
    setConsumedCopied(t("再入庫する"));
  };

  const restockAll = () => {
    if (consumed.length === 0) return;
    const base = Date.now();
    setItems((p) => [...p, ...consumed.map((r, idx) => ({
      id: base + idx + 1, name: r.name, qty: Math.max(1, r.qty), unit: r.unit,
      expires: "", category: restockCategory(r.category), place: restockPlace(r.place),
    }))]);
  };

  const restockFilteredConsumed = () => {
    if (filteredConsumed.length === 0) return;
    const base = Date.now();
    setItems((p) => [...p, ...filteredConsumed.map((r, idx) => ({
      id: base + idx + 1, name: r.name, qty: Math.max(1, r.qty), unit: r.unit,
      expires: "", category: restockCategory(r.category), place: restockPlace(r.place),
    }))]);
    setConsumedCopied(t("再入庫する"));
  };

  const startEdit = (i: FridgeItem) => {
    setEditId(i.id); setEName(i.name); setEQty(String(i.qty)); setEUnit(i.unit);
    setEExpires(i.expires); setECategory(i.category); setEPlace(i.place ?? "冷蔵"); setENote(i.note ?? "");
  };
  const saveEdit = () => {
    if (editId === null || !eName.trim()) return;
    setItems((p) => p.map((x) => x.id === editId ? {
      ...x, name: eName.trim(), qty: Math.max(0, parseInt(eQty) || 0), unit: eUnit.trim() || "個",
      expires: eExpires, category: eCategory, place: ePlace, note: eNote.trim(),
    } : x));
    setEditId(null);
  };

  const extendExpiry = (i: FridgeItem, days: number) =>
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, expires: addDaysStr(x.expires, days) } : x));

  const duplicateItem = (i: FridgeItem) =>
    setItems((p) => [...p, { ...i, id: Date.now() }]);

  const duplicateVisible = () => {
    if (visible.length === 0) return;
    const base = Date.now();
    setItems((p) => [...p, ...visible.map((i, idx) => ({ ...i, id: base + idx + 1 }))]);
    setCopied(t("複製"));
  };

  const clearExpired = () =>
    setItems((p) => p.filter((i) => { const d = daysLeft(i.expires); return !(d !== null && d < 0); }));

  const consumeVisible = () => {
    if (visible.length === 0) return;
    const base = Date.now();
    const recs = visible.map((i, idx) => ({ id: base + idx + 1, name: i.name, qty: i.qty, unit: i.unit, date: todayStr(), category: i.category, place: i.place ?? "冷蔵" }));
    const ids = new Set(visible.map((i) => i.id));
    setConsumed((p) => [...recs, ...p].slice(0, 100));
    setItems((p) => p.filter((x) => !ids.has(x.id)));
    setCopied(t("使い切った"));
  };

  const extendSoonAll = () =>
    setItems((p) => p.map((i) => {
      const d = daysLeft(i.expires);
      return d !== null && d <= 3 ? { ...i, expires: addDaysStr(i.expires, 7) } : i;
    }));

  const extendVisibleExpiry = (days: number) => {
    if (visible.length === 0) return;
    const ids = new Set(visible.map((i) => i.id));
    setItems((p) => p.map((i) => ids.has(i.id) && i.expires ? { ...i, expires: addDaysStr(i.expires, days) } : i));
    setCopied(t("日付を設定しました"));
  };

  const applyBulkCategoryVisible = () => {
    if (visible.length === 0) return;
    const ids = new Set(visible.map((i) => i.id));
    setItems((p) => p.map((i) => ids.has(i.id) ? { ...i, category: bulkCategory } : i));
    setCopied(t("分類を設定しました"));
  };

  const applyBulkPlaceVisible = () => {
    if (visible.length === 0) return;
    const ids = new Set(visible.map((i) => i.id));
    setItems((p) => p.map((i) => ids.has(i.id) ? { ...i, place: bulkPlace } : i));
    setCopied(t("保管場所を設定しました"));
  };

  const applyBulkNoteVisible = () => {
    if (visible.length === 0 || bulkNote.trim() === "") return;
    const ids = new Set(visible.map((i) => i.id));
    setItems((p) => p.map((i) => ids.has(i.id) ? { ...i, note: bulkNote.trim() } : i));
    setCopied(t("メモを設定しました"));
    setBulkNote("");
  };

  const clearNoteVisible = () => {
    if (visible.length === 0) return;
    const ids = new Set(visible.map((i) => i.id));
    setItems((p) => p.map((i) => ids.has(i.id) ? { ...i, note: "" } : i));
    setCopied(t("メモを消しました"));
  };

  const clearExpiryVisible = () => {
    if (visible.length === 0) return;
    const ids = new Set(visible.map((i) => i.id));
    setItems((p) => p.map((i) => ids.has(i.id) ? { ...i, expires: "" } : i));
    setCopied(t("期限なし"));
  };

  const applyBulkExpiryVisible = () => {
    if (visible.length === 0 || bulkExpires === "") return;
    const ids = new Set(visible.map((i) => i.id));
    setItems((p) => p.map((i) => ids.has(i.id) ? { ...i, expires: bulkExpires } : i));
    setCopied(t("日付を設定しました"));
  };

  const incrementVisibleQty = () => {
    if (visible.length === 0) return;
    const ids = new Set(visible.map((i) => i.id));
    setItems((p) => p.map((i) => ids.has(i.id) ? { ...i, qty: i.qty + 1 } : i));
  };

  const decrementVisibleQty = () => {
    if (visible.length === 0) return;
    const ids = new Set(visible.map((i) => i.id));
    setItems((p) => p.map((i) => ids.has(i.id) ? { ...i, qty: Math.max(0, i.qty - 1) } : i));
  };

  const buildShortageText = () => {
    const targets = items.filter((i) => i.qty <= 1 || (daysLeft(i.expires) ?? 1) < 0);
    return targets.length
      ? targets.map((i) => `・${i.name} ×1${i.unit}`).join("\n")
      : t("不足している品目はありません");
  };

  const shortageText = async () => {
    try { await navigator.clipboard.writeText(buildShortageText()); setCopied(t("買い物メモをコピーしました")); }
    catch { setCopied(t("コピーに失敗しました")); }
  };

  const downloadShortage = () => {
    const blob = new Blob([buildShortageText()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "fridge-shopping.txt"; a.click();
    URL.revokeObjectURL(url);
    setCopied(t("結果を書き出しました"));
  };

  const buildVisibleListText = () => visible.length
    ? visible.map((i) => `・${i.name} ×${i.qty}${i.unit}（${t(i.category)}／${t(i.place ?? "冷蔵")}／${i.expires || t("期限なし")}${i.note ? `／📝 ${i.note}` : ""}）`).join("\n")
    : t("表示する品目がありません。");

  const copyVisibleList = async () => {
    try { await navigator.clipboard.writeText(buildVisibleListText()); setCopied(t("在庫リストをコピーしました")); }
    catch { setCopied(t("コピーに失敗しました")); }
  };

  const downloadVisibleList = () => {
    const blob = new Blob([buildVisibleListText()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "fridge-list.txt"; a.click();
    URL.revokeObjectURL(url);
    setCopied(t("結果を書き出しました"));
  };

  const exportCsv = () => {
    const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const targets = isFiltering ? visible : items;
    const lines = targets.map((i) => [i.name, String(i.qty), i.unit, i.expires, i.category, i.place ?? "", i.note ?? ""].map(esc).join(","));
    const blob = new Blob([["name,qty,unit,expires,category,place,note", ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "fridge.csv"; a.click();
    URL.revokeObjectURL(url);
    setCopied(t("CSVを書き出しました"));
  };

  const parseCsvRows = (text: string): string[][] => {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = "";
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else quoted = false;
        } else field += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") { row.push(field); field = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(field); field = "";
        rows.push(row); row = [];
      } else field += ch;
    }
    if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
    return rows;
  };

  const importCsv = (file: File) => {
    void file.text().then((text) => {
      const base = Date.now();
      const added: FridgeItem[] = [];
      parseCsvRows(text).forEach((cols, idx) => {
        if (idx === 0 && cols[0]?.trim().toLowerCase() === "name") return;
        const name = (cols[0] ?? "").trim();
        if (!name) return;
        const q = parseInt(cols[1] ?? "");
        const exp = (cols[3] ?? "").trim();
        added.push({
          id: base + idx + 1,
          name,
          qty: Number.isNaN(q) ? 1 : Math.max(0, q),
          unit: (cols[2] ?? "").trim() || "個",
          expires: /^\d{4}-\d{2}-\d{2}$/.test(exp) ? exp : "",
          category: CATEGORIES.includes((cols[4] ?? "").trim()) ? (cols[4] as string).trim() : "その他",
          place: PLACES.includes((cols[5] ?? "").trim()) ? (cols[5] as string).trim() : "冷蔵",
          note: (cols[6] ?? "").trim(),
        });
      });
      if (added.length === 0) { setCopied(t("読み込める行がありませんでした")); return; }
      setItems((p) => [...p, ...added]);
      setCopied(`${t("CSVを読み込みました")} (${added.length}${t("件")})`);
    }).catch(() => setCopied(t("コピーに失敗しました")));
  };

  return (
    <div className={ROOT}>
      <AppHeader title={t("冷蔵庫・在庫メモ")} />
      <p className="text-xs text-slate-500 dark:text-slate-400">{t("賞味期限が近い順に並びます。期限切れと3日以内を警告します。データはこの端末に保存されます。")}</p>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className={CARD}>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("品目数")}</div>
          <div className="text-2xl font-bold">{items.length}</div>
        </div>
        <div className={CARD}>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("総数量")}</div>
          <div className="text-2xl font-bold">{totalQty}</div>
        </div>
        <button
          className={`${CARD} text-left ${filter === "soon" ? "ring-2 ring-amber-400" : ""}`}
          onClick={() => setFilter(filter === "soon" ? "all" : "soon")}
          aria-pressed={filter === "soon"}
          title={t("3日以内")}
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("3日以内")}</div>
          <div className="text-2xl font-bold text-amber-300">{soonCount}</div>
        </button>
        <button
          className={`${CARD} text-left ${filter === "expired" ? "ring-2 ring-red-400" : ""}`}
          onClick={() => setFilter(filter === "expired" ? "all" : "expired")}
          aria-pressed={filter === "expired"}
          title={t("期限切れ")}
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("期限切れ")}</div>
          <div className="text-2xl font-bold text-red-300">{expiredCount}</div>
        </button>
      </div>

      {categoryTotals.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("分類")}:</span>
          {categoryTotals.map((c) => (
            <button
              key={c.name}
              className={catFilter === c.name ? BTN : BTN2}
              onClick={() => setCatFilter(catFilter === c.name ? "all" : c.name)}
            >
              {t(c.name)} {c.count}{t("品目")} / {c.qty}
            </button>
          ))}
        </div>
      )}

      {placeTotals.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("保管場所")}:</span>
          {placeTotals.map((p) => (
            <button
              key={p.name}
              className={placeFilter === p.name ? BTN : BTN2}
              onClick={() => setPlaceFilter(placeFilter === p.name ? "all" : p.name)}
              aria-pressed={placeFilter === p.name}
            >
              {t(p.name)} {p.count}{t("品目")} / {p.qty}
            </button>
          ))}
        </div>
      )}

      {nameTotals.length > 0 && (
        <div className={`${CARD} flex flex-col gap-1`}>
          <span className="text-sm font-semibold">{t("品目別集計")}</span>
          {nameTotals.map((x) => (
            <div key={`${x.name}-${x.unit}`} className="flex w-full flex-wrap items-center gap-2">
              <button
                className={`flex min-w-0 flex-1 flex-wrap items-center gap-2 rounded-lg px-1 py-0.5 text-left text-sm ${query.trim() === x.name ? "bg-sky-500/20 ring-1 ring-sky-400" : "hover:bg-slate-200/60 dark:hover:bg-slate-700/60"}`}
                onClick={() => setQuery(query.trim() === x.name ? "" : x.name)}
                aria-pressed={query.trim() === x.name}
                title={t("品目別集計")}
              >
                <span className="min-w-0 flex-1 truncate">{x.name}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">{x.earliest || t("期限なし")}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">{x.count}{t("件")}</span>
                <span className="font-semibold">×{x.qty}{x.unit}</span>
              </button>
              <button className={BTN2} onClick={() => mergeNameItems(x.name, x.unit)}>{t("重複をまとめる")} ({x.count})</button>
            </div>
          ))}
        </div>
      )}

      <div className={`${CARD} flex flex-col gap-2`}>
        <div className="flex flex-wrap gap-2">
          <input className={`${IN} min-w-32 flex-1`} value={name} onChange={(e) => handleNameInput(e.target.value)} placeholder={t("品名（例：豆腐）")} onKeyDown={(e) => e.key === "Enter" && add()} list="fridge-name-suggest" aria-label={t("品名")} />
          <datalist id="fridge-name-suggest">
            {nameSuggestions.map((n) => <option key={n} value={n} />)}
          </datalist>
          <input className={`${IN} w-20`} type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} aria-label={t("個数")} />
          <input className={`${IN} w-16`} value={unit} onChange={(e) => setUnit(e.target.value)} aria-label={t("単位")} list="fridge-unit-suggest" />
          <datalist id="fridge-unit-suggest">
            {unitSuggestions.map((u) => <option key={u} value={u} />)}
          </datalist>
          <input className={`${IN} w-40`} type="date" value={expires} onChange={(e) => setExpires(e.target.value)} aria-label={t("賞味期限")} />
          <select className={SEL} value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t("分類")}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}
          </select>
          <select className={SEL} value={place} onChange={(e) => setPlace(e.target.value)} aria-label={t("保管場所")}>
            {PLACES.map((p) => <option key={p} value={p}>{t(p)}</option>)}
          </select>
          <button className={BTN} onClick={add}>{t("追加")}</button>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>{t("個数")}:</span>
          {[1, 2, 3, 5, 10].map((n) => (
            <button key={n} className={qty === String(n) ? BTN : BTN2} onClick={() => setQty(String(n))} aria-pressed={qty === String(n)}>{n}</button>
          ))}
        </div>
        <input className={IN} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("メモ（例：開封済み）")} aria-label={t("メモ")} onKeyDown={(e) => e.key === "Enter" && add()} />
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>{t("賞味期限")}:</span>
          <button className={expires === todayStr() ? BTN : BTN2} onClick={() => setExpires(todayStr())} aria-pressed={expires === todayStr()}>{t("今日まで")}</button>
          <button className={expires === addDaysStr(todayStr(), 3) ? BTN : BTN2} onClick={() => setExpires(addDaysStr(todayStr(), 3))} aria-pressed={expires === addDaysStr(todayStr(), 3)}>+3{t("日")}</button>
          <button className={expires === addDaysStr(todayStr(), 7) ? BTN : BTN2} onClick={() => setExpires(addDaysStr(todayStr(), 7))} aria-pressed={expires === addDaysStr(todayStr(), 7)}>+7{t("日")}</button>
          <button className={expires === "" ? BTN : BTN2} onClick={() => setExpires("")} aria-pressed={expires === ""}>{t("期限なし")}</button>
        </div>
      </div>

      <div className={`${CARD} flex flex-col gap-2`}>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button className={filter === "all" ? BTN : BTN2} onClick={() => setFilter("all")}>{t("すべて")} ({items.length})</button>
          <button className={filter === "soon" ? BTN : BTN2} onClick={() => setFilter("soon")}>{t("3日以内")} ({soonCount})</button>
          <button className={filter === "today" ? BTN : BTN2} onClick={() => setFilter("today")} aria-pressed={filter === "today"}>{t("今日まで")} ({todayExpCount})</button>
          <button className={filter === "expired" ? BTN : BTN2} onClick={() => setFilter("expired")}>{t("期限切れ")} ({expiredCount})</button>
          <button className={filter === "low" ? BTN : BTN2} onClick={() => setFilter("low")}>{t("残りわずか")} ({lowCount})</button>
          <button className={filter === "nodate" ? BTN : BTN2} onClick={() => setFilter("nodate")} aria-pressed={filter === "nodate"}>{t("期限なし")} ({noDateCount})</button>
          {memoCount > 0 && <button className={memoOnly ? BTN : BTN2} onClick={() => setMemoOnly((v) => !v)} aria-pressed={memoOnly}>{t("メモ")} ({memoCount})</button>}
          {pinnedCount > 0 && <button className={pinnedOnly ? BTN : BTN2} onClick={() => setPinnedOnly((v) => !v)} aria-pressed={pinnedOnly}><LucideGlyph name="star" size={12} color="#f59e0b" /> {t("ピン留め")} ({pinnedCount})</button>}
          {expiredCount > 0 && <button className={BTN2} onClick={clearExpired}>{t("期限切れを削除")} ({expiredCount})</button>}
          {zeroQtyCount > 0 && <button className={BTN2} onClick={clearZeroQty}>{t("数量")}0{t("を削除")} ({zeroQtyCount})</button>}
          {isFiltering && visible.length > 0 && <button className={BTN2} onClick={consumeVisible}>{t("使い切った")} ({visible.length})</button>}
          {(soonCount + expiredCount) > 0 && <button className={BTN2} onClick={extendSoonAll}>{t("＋7日")} ({soonCount + expiredCount})</button>}
          {isFiltering && visible.some((i) => i.expires) && <button className={BTN2} onClick={() => extendVisibleExpiry(1)}>{t("＋1日")} ({visible.filter((i) => i.expires).length})</button>}
          {isFiltering && visible.some((i) => i.expires) && <button className={BTN2} onClick={() => extendVisibleExpiry(7)}>{t("＋7日")} ({visible.filter((i) => i.expires).length})</button>}
          {isFiltering && visible.some((i) => i.expires) && <button className={BTN2} onClick={clearExpiryVisible}>{t("期限なし")} ({visible.filter((i) => i.expires).length})</button>}
          {isFiltering && visible.length > 0 && (
            <>
              <select className={SEL} value={bulkCategory} onChange={(e) => setBulkCategory(e.target.value)} aria-label={t("分類")}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}
              </select>
              <button className={BTN2} onClick={applyBulkCategoryVisible}>{t("分類を設定")} ({visible.length})</button>
              <select className={SEL} value={bulkPlace} onChange={(e) => setBulkPlace(e.target.value)} aria-label={t("保管場所")}>
                {PLACES.map((p) => <option key={p} value={p}>{t(p)}</option>)}
              </select>
              <button className={BTN2} onClick={applyBulkPlaceVisible}>{t("保管場所を設定")} ({visible.length})</button>
              <input className={`${IN} w-40`} type="date" value={bulkExpires} onChange={(e) => setBulkExpires(e.target.value)} aria-label={t("賞味期限")} />
              <button className={BTN2} onClick={applyBulkExpiryVisible} disabled={bulkExpires === ""}>{t("日付を設定")} ({visible.length})</button>
              <button className={BTN2} onClick={incrementVisibleQty}>{t("数量")} ＋1 ({visible.length})</button>
              <button className={BTN2} onClick={decrementVisibleQty} disabled={visible.every((i) => i.qty <= 0)}>{t("数量")} −1 ({visible.length})</button>
              <button className={BTN2} onClick={duplicateVisible}>{t("複製")} ({visible.length})</button>
              <input className={`${IN} w-36`} value={bulkNote} onChange={(e) => setBulkNote(e.target.value)} placeholder={t("メモ")} aria-label={t("メモ")} />
              <button className={BTN2} onClick={applyBulkNoteVisible} disabled={bulkNote.trim() === ""}>{t("メモを設定")} ({visible.length})</button>
              {visible.some((i) => (i.note ?? "").trim() !== "") && (
                <button className={BTN2} onClick={clearNoteVisible}>{t("メモを消す")} ({visible.filter((i) => (i.note ?? "").trim() !== "").length})</button>
              )}
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${IN} min-w-28 flex-1`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("品名・メモで検索")} aria-label={t("検索")} onKeyDown={(e) => { if (e.key === "Escape" && query) { e.preventDefault(); setQuery(""); } }} />
          {query && <button className={BTN2} onClick={() => setQuery("")} aria-label={t("検索")}><LucideGlyph name="x" size={13} /></button>}
          <select className={SEL} value={catFilter} onChange={(e) => setCatFilter(e.target.value)} aria-label={t("分類")}>
            <option value="all">{t("すべての分類")}</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}
          </select>
          <select className={SEL} value={placeFilter} onChange={(e) => setPlaceFilter(e.target.value)} aria-label={t("保管場所")}>
            <option value="all">{t("すべての場所")}</option>
            {PLACES.map((p) => <option key={p} value={p}>{t(p)}</option>)}
          </select>
          <select className={SEL} value={sortMode} onChange={(e) => setSortMode(e.target.value as typeof sortMode)} aria-label={t("並び替え")}>
            <option value="expiry">{t("期限が近い順")}</option>
            <option value="name">{t("名前順")}</option>
            <option value="qty">{t("数量が少ない順")}</option>
            <option value="qtyDesc">{t("数量が多い順")}</option>
            <option value="new">{t("新しい順")}</option>
            <option value="old">{t("古い順")}</option>
          </select>
          <button className={compact ? BTN : BTN2} onClick={() => setCompact(!compact)} aria-pressed={compact}>{t("コンパクト表示")}</button>
          <button className={BTN2} onClick={() => void shortageText()}>{t("買い物メモを作る")}</button>
          <button className={BTN2} onClick={downloadShortage}>{t("買い物メモをダウンロード")}</button>
          <button className={BTN2} onClick={() => void copyVisibleList()}>{t("在庫リストをコピー")}</button>
          <button className={BTN2} onClick={downloadVisibleList}>{t("在庫リストをダウンロード")}</button>
          <button className={BTN2} onClick={exportCsv}>{t("CSV エクスポート")}</button>
          <label className={`${BTN2} cursor-pointer`}>
            {t("CSVインポート")}
            <input type="file" accept=".csv,text/csv" className="hidden" aria-label={t("CSVインポート")} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importCsv(f); }} />
          </label>
          {(filter !== "all" || query.trim() !== "" || catFilter !== "all" || placeFilter !== "all" || memoOnly || pinnedOnly) && (
            <button className={BTN2} onClick={() => { setFilter("all"); setQuery(""); setCatFilter("all"); setPlaceFilter("all"); setMemoOnly(false); setPinnedOnly(false); }}>{t("リセット")}</button>
          )}
          <span className="text-sm text-slate-500 dark:text-slate-400">{visible.length}{t("件")}</span>
          <span className="text-sm text-slate-500 dark:text-slate-400">{t("総数量")} {visibleQty}</span>
          {copied && <span className="text-sm text-emerald-300">{copied}</span>}
        </div>
      </div>

      <div className="flex flex-col gap-1">
        {lastDeleted && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 px-3 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate">{lastDeleted.name}</span>
            <button className={BTN2} onClick={() => { setItems((p) => [...p, lastDeleted]); if (lastDeletedConsumedId !== null) setConsumed((p) => p.filter((x) => x.id !== lastDeletedConsumedId)); setLastDeleted(null); setLastDeletedConsumedId(null); }}>{<I18nText jp={"元に戻す"} />}</button>
            <button className="text-rose-400" aria-label={t("{name}を削除", { name: lastDeleted.name })} onClick={() => { setLastDeleted(null); setLastDeletedConsumedId(null); }}><LucideGlyph name="x" size={13} /></button>
          </div>
        )}
        {visible.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("表示する品目がありません。")}</p>}
        {visible.map((i) => {
          const d = daysLeft(i.expires);
          const badge = d === null ? "" : d < 0 ? t("{days}日過ぎ", { days: -d }) : d === 0 ? t("今日まで") : t("あと{days}日", { days: d });
          const cls = d !== null && d < 0 ? "text-red-300" : d !== null && d <= 3 ? "text-amber-300" : "text-slate-500 dark:text-slate-400";
          return (
            <div key={i.id} className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex-1">
                  {i.name}
                  <button className={`ml-2 rounded bg-slate-700 px-1.5 py-0.5 text-[11px] text-slate-200 ${catFilter === i.category ? "ring-1 ring-sky-400" : ""}`} onClick={() => setCatFilter(catFilter === i.category ? "all" : i.category)} aria-pressed={catFilter === i.category} title={t("分類")}>{t(i.category)}</button>
                  <button className={`ml-1 rounded bg-slate-700 px-1.5 py-0.5 text-[11px] text-slate-200 ${placeFilter === (i.place ?? "冷蔵") ? "ring-1 ring-sky-400" : ""}`} onClick={() => setPlaceFilter(placeFilter === (i.place ?? "冷蔵") ? "all" : (i.place ?? "冷蔵"))} aria-pressed={placeFilter === (i.place ?? "冷蔵")} title={t("保管場所")}>{t(i.place ?? "冷蔵")}</button>
                  {i.qty <= 1 && <span className="ml-1 rounded bg-amber-900/70 px-1.5 py-0.5 text-[11px] text-amber-200">{t("残りわずか")}</span>}
                  {i.note && <span className="ml-2 text-xs text-slate-500 dark:text-slate-400"><LucideGlyph name="notebook-pen" size={11} /> {i.note}</span>}
                </span>
                <button className={BTN2} onClick={() => setItems((p) => p.map((x) => x.id === i.id ? { ...x, qty: Math.max(0, x.qty - 1) } : x))}>−</button>
                <span className="font-mono text-sm">{i.qty}{i.unit}</span>
                <button className={BTN2} onClick={() => setItems((p) => p.map((x) => x.id === i.id ? { ...x, qty: x.qty + 1 } : x))}>＋</button>
                <span className="text-xs text-slate-500 dark:text-slate-400">{i.expires || t("期限なし")}</span>
                <span className={`text-xs font-semibold ${cls}`}>{badge}</span>
                <button className={i.pinned ? BTN : BTN2} onClick={() => togglePinned(i)} aria-pressed={!!i.pinned} title={t("ピン留め")}>{<LucideGlyph name="star" size={14} color={(i.pinned) ? "#f59e0b" : "#cbd5e1"} />}</button>
                <button className={BTN2} onClick={() => startEdit(i)}>{t("編集")}</button>
                <button className={BTN2} onClick={() => duplicateItem(i)}>{t("複製")}</button>
                <button className={BTN2} onClick={() => useOne(i)}>{t("1つ使う")}</button>
                <button className="text-emerald-300" onClick={() => usedUp(i)}>{t("使い切った")}</button>
                <button className="text-rose-400" aria-label={t("{name}を削除", { name: i.name })} onClick={() => { setLastDeleted(i); setLastDeletedConsumedId(null); setItems((p) => p.filter((x) => x.id !== i.id)); }}><LucideGlyph name="x" size={13} /></button>
              </div>
              {!compact && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{t("期限を延ばす：")}</span>
                <button className={BTN2} onClick={() => extendExpiry(i, 1)}>{t("＋1日")}</button>
                <button className={BTN2} onClick={() => extendExpiry(i, 7)}>{t("＋7日")}</button>
                <button className={BTN2} onClick={() => setItems((p) => p.map((x) => x.id === i.id ? { ...x, expires: todayStr() } : x))} disabled={i.expires === todayStr()}>{t("今日まで")}</button>
                <button className={BTN2} onClick={() => setItems((p) => p.map((x) => x.id === i.id ? { ...x, expires: "" } : x))} disabled={!i.expires}>{t("期限なし")}</button>
              </div>
              )}
              {editId === i.id && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/50 p-2" onKeyDown={(ev) => { if (ev.key === "Enter") saveEdit(); if (ev.key === "Escape") setEditId(null); }}>
                  <input className={`${IN} min-w-24 flex-1`} value={eName} onChange={(e) => setEName(e.target.value)} aria-label={t("品名")} />
                  <input className={`${IN} w-20`} type="number" min={0} value={eQty} onChange={(e) => setEQty(e.target.value)} aria-label={t("個数")} />
                  <input className={`${IN} w-16`} value={eUnit} onChange={(e) => setEUnit(e.target.value)} aria-label={t("単位")} list="fridge-unit-suggest" />
                  <input className={`${IN} w-40`} type="date" value={eExpires} onChange={(e) => setEExpires(e.target.value)} aria-label={t("賞味期限")} />
                  <button className={eExpires === todayStr() ? BTN : BTN2} onClick={() => setEExpires(todayStr())} aria-pressed={eExpires === todayStr()}>{t("今日まで")}</button>
                  <button className={eExpires === addDaysStr(todayStr(), 3) ? BTN : BTN2} onClick={() => setEExpires(addDaysStr(todayStr(), 3))} aria-pressed={eExpires === addDaysStr(todayStr(), 3)}>+3{t("日")}</button>
                  <button className={eExpires === addDaysStr(todayStr(), 7) ? BTN : BTN2} onClick={() => setEExpires(addDaysStr(todayStr(), 7))} aria-pressed={eExpires === addDaysStr(todayStr(), 7)}>+7{t("日")}</button>
                  <button className={eExpires === "" ? BTN : BTN2} onClick={() => setEExpires("")} aria-pressed={eExpires === ""}>{t("期限なし")}</button>
                  <select className={SEL} value={eCategory} onChange={(e) => setECategory(e.target.value)} aria-label={t("分類")}>
                    {CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}
                  </select>
                  <select className={SEL} value={ePlace} onChange={(e) => setEPlace(e.target.value)} aria-label={t("保管場所")}>
                    {PLACES.map((p) => <option key={p} value={p}>{t(p)}</option>)}
                  </select>
                  <input className={`${IN} min-w-24 flex-1`} value={eNote} onChange={(e) => setENote(e.target.value)} placeholder={t("メモ")} aria-label={t("メモ")} />
                  <button className={BTN} onClick={saveEdit}>{t("保存")}</button>
                  <button className={BTN2} onClick={() => setEditId(null)}>{t("キャンセル")}</button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {(consumed.length > 0 || lastDeletedConsumed) && (
        <div className={`${CARD} flex flex-col gap-2`}>
          <div className="flex flex-wrap items-center gap-2">
            <button className="flex-1 text-left text-sm font-semibold" onClick={() => setShowConsumed((v) => !v)}>
              {t("使い切った記録")}（{consumed.length}）{showConsumed ? <LucideGlyph name="chevron-up" size={13} /> : <LucideGlyph name="chevron-down" size={13} />}
            </button>
            <button className={BTN2} onClick={restockAll}>{t("再入庫する")} ({consumed.length})</button>
            <button className={BTN2} onClick={() => void copyConsumed()}>{t("結果をコピー")}</button>
            <button className={BTN2} onClick={downloadConsumed}>{t("結果をダウンロード")}</button>
            <button className={BTN2} onClick={downloadConsumedCsv}>{t("CSVダウンロード")}</button>
            <label className={`${BTN2} cursor-pointer`}>
              {t("CSVインポート")}
              <input type="file" accept=".csv,text/csv" className="hidden" aria-label={t("CSVインポート")} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importConsumedCsv(f); }} />
            </label>
            {consumedCopied && <span className="text-sm text-emerald-300">{consumedCopied}</span>}
            <button className={BTN2} onClick={() => { setConsumed([]); setShowConsumed(false); }}>{t("履歴を消す")}</button>
          </div>
          {lastDeletedConsumed && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/50 px-2 py-1.5 text-sm">
              <span className="min-w-0 flex-1 truncate">{lastDeletedConsumed.name} ×{lastDeletedConsumed.qty}{lastDeletedConsumed.unit}</span>
              <button className={BTN2} onClick={() => { setConsumed((p) => [lastDeletedConsumed, ...p]); setLastDeletedConsumed(null); setShowConsumed(true); }}>{<I18nText jp={"元に戻す"} />}</button>
              <button className="text-rose-400" aria-label={t("{name}を削除", { name: lastDeletedConsumed.name })} onClick={() => setLastDeletedConsumed(null)}><LucideGlyph name="x" size={13} /></button>
            </div>
          )}
          {showConsumed && (
            <div className="flex flex-wrap items-center gap-2">
              <input className={`${IN} min-w-28 flex-1`} value={consumedQuery} onChange={(e) => { setConsumedQuery(e.target.value); setShowAllConsumed(false); }} placeholder={t("品名・メモで検索")} aria-label={t("検索")} onKeyDown={(e) => { if (e.key === "Escape" && consumedQuery) { e.preventDefault(); setConsumedQuery(""); setShowAllConsumed(false); } }} />
              {consumedQuery && <button className={BTN2} onClick={() => { setConsumedQuery(""); setShowAllConsumed(false); }} aria-label={t("検索")}><LucideGlyph name="x" size={13} /></button>}
              <input className={`${IN} w-40`} type="date" value={consumedDate} onChange={(e) => { setConsumedDate(e.target.value); setShowAllConsumed(false); }} aria-label={t("日付")} title={t("日付")} />
              <button className={consumedDate === todayStr() ? BTN : BTN2} onClick={() => { setConsumedDate(consumedDate === todayStr() ? "" : todayStr()); setShowAllConsumed(false); }} aria-pressed={consumedDate === todayStr()}>{t("今日")}</button>
              <button className={consumedDate === addDaysStr(todayStr(), -1) ? BTN : BTN2} onClick={() => { setConsumedDate(consumedDate === addDaysStr(todayStr(), -1) ? "" : addDaysStr(todayStr(), -1)); setShowAllConsumed(false); }} aria-pressed={consumedDate === addDaysStr(todayStr(), -1)}>{t("昨日")}</button>
              {consumedWeekCount > 0 && <button className={consumedWeekOnly ? BTN : BTN2} onClick={() => { setConsumedWeekOnly((v) => !v); setShowAllConsumed(false); }} aria-pressed={consumedWeekOnly}>{t("直近7日間")} ({consumedWeekCount})</button>}
              {consumedDate && (
                <>
                  <button className={BTN2} onClick={() => { setConsumedDate(addDaysStr(consumedDate, -1)); setShowAllConsumed(false); }} aria-label={t("日付")}>−1{t("日")}</button>
                  <button className={BTN2} onClick={() => { setConsumedDate(addDaysStr(consumedDate, 1)); setShowAllConsumed(false); }} aria-label={t("日付")}>{t("＋1日")}</button>
                </>
              )}
              {consumedCats.length > 0 && (
                <select className={SEL} value={consumedCat} onChange={(e) => { setConsumedCat(e.target.value); setShowAllConsumed(false); }} aria-label={t("分類")}>
                  <option value="all">{t("すべての分類")}</option>
                  {consumedCats.map((c) => <option key={c} value={c}>{t(c)}</option>)}
                </select>
              )}
              {consumedPlaces.length > 0 && (
                <select className={SEL} value={consumedPlace} onChange={(e) => { setConsumedPlace(e.target.value); setShowAllConsumed(false); }} aria-label={t("保管場所")}>
                  <option value="all">{t("すべての場所")}</option>
                  {consumedPlaces.map((p) => <option key={p} value={p}>{t(p)}</option>)}
                </select>
              )}
              <select className={SEL} value={consumedSort} onChange={(e) => { setConsumedSort(e.target.value as typeof consumedSort); setShowAllConsumed(false); }} aria-label={t("並び替え")}>
                <option value="new">{t("新しい順")}</option>
                <option value="old">{t("古い順")}</option>
                <option value="qtyDesc">{t("数量が多い順")}</option>
                <option value="name">{t("名前順")}</option>
              </select>
              <span className="text-sm text-slate-500 dark:text-slate-400">{filteredConsumed.length}{t("件")}</span>
              {consumedFiltering && filteredConsumed.length > 0 && <button className={BTN2} onClick={restockFilteredConsumed}>{t("再入庫する")} ({filteredConsumed.length})</button>}
              {consumedFiltering && filteredConsumed.length > 0 && <button className={BTN2} onClick={() => void copyFilteredConsumed()}>{t("結果をコピー")} ({filteredConsumed.length})</button>}
              {consumedFiltering && filteredConsumed.length > 0 && <button className={BTN2} onClick={downloadFilteredConsumed}>{t("結果をダウンロード")} ({filteredConsumed.length})</button>}
              {consumedFiltering && filteredConsumed.length > 0 && (
                <button
                  className={BTN2}
                  onClick={() => {
                    const ids = new Set(filteredConsumed.map((r) => r.id));
                    setConsumed((p) => p.filter((x) => !ids.has(x.id)));
                  }}
                >
                  {t("履歴を消す")} ({filteredConsumed.length})
                </button>
              )}
              {consumedFiltering && <button className={BTN2} onClick={() => { setConsumedQuery(""); setConsumedDate(""); setConsumedCat("all"); setConsumedPlace("all"); setConsumedWeekOnly(false); }}>{t("リセット")}</button>}
            </div>
          )}
          {showConsumed && filteredConsumed.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う記録がありません。")}</p>}
          {showConsumed && (showAllConsumed ? sortedConsumed : sortedConsumed.slice(0, 20)).map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/50 px-2 py-1.5 text-sm">
              <input className={`${IN} w-36`} type="date" value={r.date} onChange={(e) => { const v = e.target.value; if (v) setConsumed((p) => p.map((x) => x.id === r.id ? { ...x, date: v } : x)); }} aria-label={t("日付")} title={t("日付")} />
              <input key={`${r.id}-${r.name}`} className={`${IN} min-w-24 flex-1`} defaultValue={r.name} aria-label={t("品名")} title={t("品名")} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== r.name) setConsumed((p) => p.map((x) => x.id === r.id ? { ...x, name: v } : x)); else e.target.value = r.name; }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { (e.target as HTMLInputElement).value = r.name; (e.target as HTMLInputElement).blur(); } }} />
              <button className={BTN2} onClick={() => setConsumed((p) => p.map((x) => x.id === r.id ? { ...x, qty: Math.max(0, x.qty - 1) } : x))} disabled={r.qty <= 0} aria-label={t("個数")}>−</button>
              <span className="font-mono text-sm">×{r.qty}</span>
              <input key={`${r.id}-unit-${r.unit}`} className={`${IN} w-16`} defaultValue={r.unit} aria-label={t("単位")} title={t("単位")} list="fridge-unit-suggest" onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== r.unit) setConsumed((p) => p.map((x) => x.id === r.id ? { ...x, unit: v } : x)); else e.target.value = r.unit; }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { (e.target as HTMLInputElement).value = r.unit; (e.target as HTMLInputElement).blur(); } }} />
              <button className={BTN2} onClick={() => setConsumed((p) => p.map((x) => x.id === r.id ? { ...x, qty: x.qty + 1 } : x))} aria-label={t("個数")}>＋</button>
              <select className={SEL} value={r.category ?? ""} onChange={(e) => setConsumed((p) => p.map((x) => x.id === r.id ? { ...x, category: e.target.value } : x))} aria-label={t("分類")} title={t("分類")}>
                <option value="">{t("分類")}</option>
                {CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}
              </select>
              <select className={SEL} value={r.place ?? "冷蔵"} onChange={(e) => setConsumed((p) => p.map((x) => x.id === r.id ? { ...x, place: e.target.value } : x))} aria-label={t("保管場所")} title={t("保管場所")}>
                {PLACES.map((pl) => <option key={pl} value={pl}>{t(pl)}</option>)}
              </select>
              <button className={BTN2} onClick={() => restock(r)}>{t("再入庫する")}</button>
              <button className="text-rose-400" aria-label={t("{name}を削除", { name: r.name })} onClick={() => { setLastDeletedConsumed(r); setConsumed((p) => p.filter((x) => x.id !== r.id)); }}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
          {showConsumed && filteredConsumed.length > 20 && (
            <button className={BTN2} onClick={() => setShowAllConsumed((v) => !v)}>
              {showAllConsumed ? t("20件だけ表示") : t("すべて表示（{count}件）", { count: filteredConsumed.length })}
            </button>
          )}
          {showConsumed && consumedByName.length > 0 && (
            <div className="flex flex-col gap-1 rounded-lg bg-slate-100 dark:bg-slate-900/50 p-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex-1 text-sm font-semibold">{t("品目別集計")}</span>
                <button className={BTN2} onClick={() => void copyConsumedByName()}>{t("結果をコピー")}</button>
                <button className={BTN2} onClick={downloadConsumedByName}>{t("結果をダウンロード")}</button>
                <button className={BTN2} onClick={downloadConsumedByNameCsv}>{t("CSVダウンロード")}</button>
              </div>
              {consumedByName.map((x) => (
                <div key={x.name} className="flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                  <button
                    className={`min-w-0 flex-1 truncate rounded-lg px-1 py-0.5 text-left ${consumedQuery.trim() === x.name ? "bg-sky-500/20 ring-1 ring-sky-400" : "hover:bg-slate-200/60 dark:hover:bg-slate-700/60"}`}
                    onClick={() => { setConsumedQuery(consumedQuery.trim() === x.name ? "" : x.name); setShowAllConsumed(false); }}
                    aria-pressed={consumedQuery.trim() === x.name}
                    title={t("品目別集計")}
                  >{x.name}</button>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{x.latest.slice(5)}</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{x.count}{t("件")}</span>
                  <span className="font-semibold">×{x.qty}{x.unit}</span>
                  <button className={BTN2} onClick={() => restockByName(x)}>{t("再入庫する")}</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- トーナメント表 ---------------- */
interface Match { a: string; b: string; winner: string | null; scoreA?: string; scoreB?: string}
interface TourSnapshot { rounds: Match[][]; third: Match | null}
interface ChampRec { name: string; title: string; date: string}
export function TournamentApp() {
const [input, setInput] = useLocal("webos.tournament.names", "Aさん\nBさん\nCさん\nDさん");
const [rounds, setRounds] = useLocal<Match[][]>("webos.tournament.rounds", []);
const [title, setTitle] = useLocal("webos.tournament.title", "");
const [thirdPlace, setThirdPlace] = useLocal("webos.tournament.thirdPlace", false);
const [third, setThird] = useLocal<Match | null>("webos.tournament.third", null);
const [history, setHistory] = useLocal<ChampRec[]>("webos.tournament.history", []);
const [undoStack, setUndoStack] = useState<TourSnapshot[]>([]);
const [printView, setPrintView] = useState(false);
const [copied, setCopied] = useState("");
const [namesCopied, setNamesCopied] = useState("");
const [histCopied, setHistCopied] = useState("");
const [undecidedCopied, setUndecidedCopied] = useState("");
const [matchupsUndecidedOnly, setMatchupsUndecidedOnly] = useState(false);
const [histFilter, setHistFilter] = useState("");
const [lastDeletedHistory, setLastDeletedHistory] = useState<{ h: ChampRec; i: number } | null>(null);
const [histQuery, setHistQuery] = useState("");
const [histSort, setHistSort] = useState<"new" | "old" | "name">("new");
const [showAllHistory, setShowAllHistory] = useState(false);
const [newName, setNewName] = useState("");
const [nameQuery, setNameQuery] = useState("");
const [renameIdx, setRenameIdx] = useState<number | null>(null);
const [renameVal, setRenameVal] = useState("");
const [swapIdx, setSwapIdx] = useState<number | null>(null);
const names = input.split("\n").map((s) => s.trim()).filter(Boolean);
const dupNames = [...new Set(names.filter((n, i) => names.indexOf(n)!== i))];
const BYE = "（不戦勝）";

const snapshot = () => setUndoStack((s) => [...s.slice(-20), { rounds, third}]);
const undo = () => {
const prev = undoStack[undoStack.length - 1];
if (!prev) return;
setRounds(prev.rounds);
setThird(prev.third);
setUndoStack((s) => s.slice(0, -1));
};

const build = (list: string[]) => {
if (list.length < 2) return;
let size = 2; while (size < list.length) size *= 2;
const padded = [...list]; while (padded.length < size) padded.push(BYE);
const first: Match[] = [];
for (let i = 0; i < size; i += 2) {
const a = padded[i], b = padded[i + 1];
const winner = a === BYE? b: b === BYE? a: null;
first.push({ a, b, winner});
}
setRounds([first]);
setThird(null);
setUndoStack([]);
};
const shuffle = () => {
const list = [...names];
for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]];}
setInput(list.join("\n")); build(list);
};
const deriveThird = (kept: Match[][]) => {
if (!thirdPlace) { setThird(null); return;}
const semi = kept.find((round) => round.length === 2);
if (semi && semi.every((x) => x.winner)) {
const losers = semi.map((x) => (x.winner === x.a? x.b: x.a)).filter((x) => x!== BYE);
if (losers.length === 2) {
setThird((prev) => (prev && prev.a === losers[0] && prev.b === losers[1]? prev: { a: losers[0], b: losers[1], winner: null}));
return;
}
}
setThird(null);
};
const toggleThirdPlace = (v: boolean) => {
setThirdPlace(v);
if (!v) { setThird(null); return;}
const semi = rounds.find((round) => round.length === 2);
if (semi && semi.every((x) => x.winner)) {
const losers = semi.map((x) => (x.winner === x.a? x.b: x.a)).filter((x) => x!== BYE);
if (losers.length === 2) {
setThird((prev) => (prev && prev.a === losers[0] && prev.b === losers[1]? prev: { a: losers[0], b: losers[1], winner: null}));
}
}
};
const pick = (r: number, m: number, winner: string) => {
snapshot();
const next: Match[][] = rounds.map((round) => round.map((x) => ({...x})));
// rebuild downstream rounds from scratch after a change in an early round
// tapping the current winner again cancels that result (not for BYE matches, whose winner is automatic)
next[r][m].winner = next[r][m].winner === winner && next[r][m].a!== BYE && next[r][m].b!== BYE? null: winner;
// truncate rounds after r, then re-derive
const kept = next.slice(0, r + 1);
let cur = kept[kept.length - 1];
while (cur.every((x) => x.winner) && cur.length > 1) {
const winners = cur.map((x) => x.winner as string);
const nr: Match[] = [];
for (let i = 0; i < winners.length; i += 2) nr.push({ a: winners[i], b: winners[i + 1], winner: null});
kept.push(nr); cur = nr;
}
setRounds(kept);
deriveThird(kept);
const last = kept[kept.length - 1];
if (last && last.length === 1 && last[0].winner) {
const champ = last[0].winner;
setHistory((h) => (h[0] && h[0].name === champ && h[0].title === title? h: [{ name: champ, title, date: todayStr()},...h].slice(0, 30)));
}
};
const pickThird = (winner: string) => {
if (!third) return;
snapshot();
setThird({...third, winner: third.winner === winner? null: winner});
};
const setScore = (r: number, m: number, field: "scoreA" | "scoreB", val: string) => {
setRounds((prev) => prev.map((round, ri) => round.map((x, mi) => (ri === r && mi === m? {...x, [field]: val}: x))));
};
const setThirdScore = (field: "scoreA" | "scoreB", val: string) => {
setThird((prev) => (prev? {...prev, [field]: val}: prev));
};
const swapMatch = (r: number, m: number) => {
snapshot();
setRounds((prev) => prev.map((round, ri) => round.map((x, mi) => (ri === r && mi === m? {...x, a: x.b, b: x.a, scoreA: x.scoreB, scoreB: x.scoreA}: x))));
};
const swapThird = () => {
if (!third) return;
snapshot();
setThird({...third, a: third.b, b: third.a, scoreA: third.scoreB, scoreB: third.scoreA});
};
const clearScores = () => {
snapshot();
setRounds((prev) => prev.map((round) => round.map((m) => ({ ...m, scoreA: undefined, scoreB: undefined }))));
setThird((prev) => (prev ? { ...prev, scoreA: undefined, scoreB: undefined } : prev));
};
const hasScores = rounds.flat().some((m) => m.scoreA || m.scoreB) || !!(third && (third.scoreA || third.scoreB));
const scoreWinner = (m: Match): string | null => {
if (m.a === BYE || m.b === BYE) return null;
if ((m.scoreA ?? "") === "" || (m.scoreB ?? "") === "") return null;
const a = parseInt(m.scoreA as string);
const b = parseInt(m.scoreB as string);
if (Number.isNaN(a) || Number.isNaN(b) || a === b) return null;
return a > b ? m.a : m.b;
};
const resetWinners = () => {
if (rounds.length === 0) return;
snapshot();
const first = rounds[0].map((m) => ({
a: m.a, b: m.b,
winner: m.a === BYE? m.b: m.b === BYE? m.a: null,
}));
setRounds([first]);
setThird(null);
};
const moveName = (i: number, d: number) => {
const list = [...names];
const j = i + d;
if (j < 0 || j >= list.length) return;
[list[i], list[j]] = [list[j], list[i]];
setInput(list.join("\n"));
};
const removeName = (i: number) => { setSwapIdx(null); setInput(names.filter((_, j) => j!== i).join("\n")); };
const swapNameAt = (i: number) => {
if (swapIdx === null) { setSwapIdx(i); return;}
if (swapIdx === i) { setSwapIdx(null); return;}
const list = [...names];
[list[swapIdx], list[i]] = [list[i], list[swapIdx]];
setInput(list.join("\n"));
setSwapIdx(null);
};
const startRename = (i: number) => { setRenameIdx(i); setRenameVal(names[i]); };
const saveRename = () => {
if (renameIdx === null) return;
const next = renameVal.trim();
const old = names[renameIdx];
setRenameIdx(null);
if (!next || next === old) return;
setInput(names.map((n, j) => (j === renameIdx? next: n)).join("\n"));
// keep an already-built bracket consistent with the renamed participant
const swap = (v: string) => (v === old? next: v);
setRounds((prev) => prev.map((round) => round.map((m) => ({...m, a: swap(m.a), b: swap(m.b), winner: m.winner? swap(m.winner): null}))));
setThird((prev) => (prev? {...prev, a: swap(prev.a), b: swap(prev.b), winner: prev.winner? swap(prev.winner): null}: prev));
};
const addName = () => {
const n = newName.trim();
if (!n) return;
setInput([...names, n].join("\n"));
setNewName("");
};
const dedupeNames = () => setInput([...new Set(names)].join("\n"));
const sortNames = () => setInput([...names].sort((a, b) => a.localeCompare(b, "ja")).join("\n"));
const reverseNames = () => setInput([...names].reverse().join("\n"));
const shuffleNamesOnly = () => {
const list = [...names];
for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]];}
setInput(list.join("\n"));
};
const fillPreset = (n: number) => setInput(Array.from({ length: n}, (_, i) => `選手${i + 1}`).join("\n"));
const copyNames = async () => {
const text = names.map((n, i) => `#${i + 1} ${n}`).join("\n");
try { await navigator.clipboard.writeText(text); setNamesCopied(t("結果をコピーしました"));}
catch { setNamesCopied(t("コピーに失敗しました"));}
};
const downloadNames = () => {
const text = names.map((n, i) => `#${i + 1} ${n}`).join("\n");
const blob = new Blob([text], { type: "text/plain;charset=utf-8"});
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "tournament-names.txt"; a.click();
URL.revokeObjectURL(url);
setNamesCopied(t("結果を書き出しました"));
};
const importNames = (file: File) => {
void file.text().then((text) => {
const seen = new Set(names);
const added: string[] = [];
text.split(/\r?\n/).forEach((line) => {
const n = line.replace(/^#\d+\s*/, "").trim();
if (!n || seen.has(n)) return;
if (names.length + added.length >= 32) return;
seen.add(n);
added.push(n);
});
if (added.length === 0) { setNamesCopied(t("読み込める行がありませんでした")); return;}
setInput([...names, ...added].join("\n"));
setNamesCopied(`${t("追加")} (${added.length}${t("件")})`);
}).catch(() => setNamesCopied(t("コピーに失敗しました")));
};

const roundLabel = (round: Match[], r: number) => (round.length === 1? t("決勝"): `${r + 1}回戦`);
const scoreText = (m: Match) => (m.scoreA || m.scoreB? `（${m.scoreA || "0"} - ${m.scoreB || "0"}）`: "");
const buildResultText = () => {
const lines: string[] = [title? `🏆 ${title}`: t("トーナメント結果")];
rounds.forEach((round, r) => {
lines.push(``);
round.forEach((m) => {
lines.push(m.winner? `${m.a} vs ${m.b} → ${t("勝者")}：${m.winner}${scoreText(m)}`: `${m.a} vs ${m.b} → ${t("未決定")}`);
});
});
if (third) lines.push(``, third.winner? `${third.a} vs ${third.b} → ${t("勝者")}：${third.winner}${scoreText(third)}`: `${third.a} vs ${third.b} → ${t("未決定")}`);
if (champion) lines.push(`${t("優勝")}：${champion}`);
if (runnerUpName) lines.push(`${t("準優勝")}：${runnerUpName}`);
if (standings.length > 0) {
lines.push(``, t("勝数ランキング"));
standings.forEach((s, i) => lines.push(`${i + 1}${t("位")} ${s.name} ${s.wins}${t("勝")} ${s.losses}${t("敗")}`));
}
return lines.join("\n");
};
const copyResult = async () => {
try { await navigator.clipboard.writeText(buildResultText()); setCopied(t("結果をコピーしました"));}
catch { setCopied(t("コピーに失敗しました"));}
};
const copyHistory = async () => {
const text = [t("優勝履歴"), ...history.map((h) => `${h.date} 🏆 ${h.name}${h.title ? `（${h.title}）` : ""}`)].join("\n");
try { await navigator.clipboard.writeText(text); setHistCopied(t("結果をコピーしました"));}
catch { setHistCopied(t("コピーに失敗しました"));}
};
const copyFilteredHistory = async () => {
const text = [t("優勝履歴"), ...filteredHistory.map(({ h }) => `${h.date} 🏆 ${h.name}${h.title ? `（${h.title}）` : ""}`)].join("\n");
try { await navigator.clipboard.writeText(text); setHistCopied(t("結果をコピーしました"));}
catch { setHistCopied(t("コピーに失敗しました"));}
};
const downloadHistory = () => {
const text = [t("優勝履歴"), ...history.map((h) => `${h.date} 🏆 ${h.name}${h.title ? `（${h.title}）` : ""}`)].join("\n");
const blob = new Blob([text], { type: "text/plain;charset=utf-8"});
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "tournament-history.txt"; a.click();
URL.revokeObjectURL(url);
setHistCopied(t("結果を書き出しました"));
};
const downloadFilteredHistory = () => {
const text = [t("優勝履歴"), ...filteredHistory.map(({ h }) => `${h.date} 🏆 ${h.name}${h.title ? `（${h.title}）` : ""}`)].join("\n");
const blob = new Blob([text], { type: "text/plain;charset=utf-8"});
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "tournament-history.txt"; a.click();
URL.revokeObjectURL(url);
setHistCopied(t("結果を書き出しました"));
};
const downloadHistoryCsv = () => {
const esc = (v: string) => (/[",\n]/.test(v)? `"${v.replace(/"/g, '""')}"`: v);
const list = (histFilter || histQuery.trim() !== "") ? filteredHistory.map(({ h }) => h) : history;
const lines = list.map((h) => [h.date, h.name, h.title ?? ""].map(esc).join(","));
const blob = new Blob([["date,name,title", ...lines].join("\r\n")], { type: "text/csv;charset=utf-8"});
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "tournament-history.csv"; a.click();
URL.revokeObjectURL(url);
setHistCopied(t("CSVを書き出しました"));
};
const downloadResult = () => {
const blob = new Blob([buildResultText()], { type: "text/plain;charset=utf-8"});
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "tournament.txt"; a.click();
URL.revokeObjectURL(url);
setCopied(t("結果を書き出しました"));
};
const downloadResultCsv = () => {
const esc = (v: string) => (/[",\n]/.test(v)? `"${v.replace(/"/g, '""')}"`: v);
const rows: string[][] = [["round", "a", "b", "winner", "scoreA", "scoreB"]];
rounds.forEach((round, r) => {
round.forEach((m) => rows.push([roundLabel(round, r), m.a, m.b, m.winner ?? "", m.scoreA ?? "", m.scoreB ?? ""]));
});
if (third) rows.push([t("3位決定戦"), third.a, third.b, third.winner ?? "", third.scoreA ?? "", third.scoreB ?? ""]);
const blob = new Blob([rows.map((row) => row.map(esc).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8"});
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "tournament.csv"; a.click();
URL.revokeObjectURL(url);
setCopied(t("CSVを書き出しました"));
};
const buildUndecidedText = () => {
const lines: string[] = [t("未決定")];
rounds.forEach((round, r) => {
round.forEach((m) => {
if (!m.winner && m.a !== BYE && m.b !== BYE) lines.push(`${roundLabel(round, r)}：${m.a} vs ${m.b}`);
});
});
if (third && !third.winner) lines.push(`${t("3位決定戦")}：${third.a} vs ${third.b}`);
return lines.join("\n");
};
const copyUndecided = async () => {
try { await navigator.clipboard.writeText(buildUndecidedText()); setUndecidedCopied(t("結果をコピーしました"));}
catch { setUndecidedCopied(t("コピーに失敗しました"));}
};
const downloadUndecided = () => {
const blob = new Blob([buildUndecidedText()], { type: "text/plain;charset=utf-8"});
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "tournament-undecided.txt"; a.click();
URL.revokeObjectURL(url);
setUndecidedCopied(t("結果を書き出しました"));
};
const advanceRandom = (state: Match[][], r: number, m: number, winner: string): Match[][] => {
const next: Match[][] = state.map((round) => round.map((x) => ({...x})));
next[r][m].winner = winner;
const kept = next.slice(0, r + 1);
let cur = kept[kept.length - 1];
while (cur.every((x) => x.winner) && cur.length > 1) {
const winners = cur.map((x) => x.winner as string);
const nr: Match[] = [];
for (let i = 0; i < winners.length; i += 2) nr.push({ a: winners[i], b: winners[i + 1], winner: null});
kept.push(nr); cur = nr;
}
return kept;
};
const fillRandomAll = () => {
if (undecidedMatches.length === 0 && !(third && !third.winner)) return;
snapshot();
let cur = rounds;
for (let guard = 0; guard < 200; guard++) {
let found: { r: number; m: number; match: Match} | null = null;
cur.forEach((round, r) => round.forEach((match, m) => {
if (!found && !match.winner && match.a!== BYE && match.b!== BYE) found = { r, m, match};
}));
if (!found) break;
const f = found as { r: number; m: number; match: Match};
cur = advanceRandom(cur, f.r, f.m, Math.random() < 0.5? f.match.a: f.match.b);
}
setRounds(cur);
if (!thirdPlace) {
setThird(null);
} else if (third && !third.winner && third.a!== BYE && third.b!== BYE) {
setThird({...third, winner: Math.random() < 0.5? third.a: third.b});
} else {
const semi = cur.find((round) => round.length === 2);
if (semi && semi.every((x) => x.winner)) {
const losers = semi.map((x) => (x.winner === x.a? x.b: x.a)).filter((x) => x!== BYE);
if (losers.length === 2) {
const base = third && third.a === losers[0] && third.b === losers[1]? {...third}: { a: losers[0], b: losers[1], winner: null};
if (!base.winner) base.winner = Math.random() < 0.5? base.a: base.b;
setThird(base);
} else setThird(null);
} else if (!third) setThird(null);
}
const last = cur[cur.length - 1];
if (last && last.length === 1 && last[0].winner) {
const champ = last[0].winner;
setHistory((h) => (h[0] && h[0].name === champ && h[0].title === title? h: [{ name: champ, title, date: todayStr()},...h].slice(0, 30)));
}
};
const fillFromScores = () => {
let cur = rounds;
let changed = false;
for (let guard = 0; guard < 200; guard++) {
let found: { r: number; m: number; winner: string} | null = null;
cur.forEach((round, r) => round.forEach((match, m) => {
if (!found && !match.winner) {
const w = scoreWinner(match);
if (w) found = { r, m, winner: w};
}
}));
if (!found) break;
const f = found as { r: number; m: number; winner: string};
cur = advanceRandom(cur, f.r, f.m, f.winner);
changed = true;
}
let nextThird = third;
if (third && !third.winner) {
const w = scoreWinner(third);
if (w) { nextThird = {...third, winner: w}; changed = true;}
}
if (!changed) return;
snapshot();
setRounds(cur);
if (thirdPlace) {
if (nextThird && nextThird !== third) setThird(nextThird);
else deriveThird(cur);
} else setThird(null);
const last = cur[cur.length - 1];
if (last && last.length === 1 && last[0].winner) {
const champ = last[0].winner;
setHistory((h) => (h[0] && h[0].name === champ && h[0].title === title? h: [{ name: champ, title, date: todayStr()},...h].slice(0, 30)));
}
};

const finalRound = rounds[rounds.length - 1];
const champion = finalRound && finalRound.length === 1? finalRound[0].winner: null;
const runnerUp = champion && finalRound && finalRound.length === 1
? (champion === finalRound[0].a? finalRound[0].b: finalRound[0].a)
: null;
const runnerUpName = runnerUp && runnerUp !== BYE? runnerUp: null;
const allMatches = rounds.flat();
const decidedCount = allMatches.filter((m) => m.winner).length + (third?.winner? 1: 0);
const totalCount = allMatches.length + (third? 1: 0);
const progressPct = totalCount? Math.round((decidedCount / totalCount) * 100): 0;
const seedOf = (name: string) => names.indexOf(name) + 1;
const decidedMatches = [...allMatches, ...(third? [third]: [])].filter((m) => m.winner);
const standings = names
.map((n) => ({
name: n,
wins: decidedMatches.filter((m) => m.winner === n).length,
losses: decidedMatches.filter((m) => (m.a === n || m.b === n) && m.winner && m.winner !== n).length,
}))
.filter((s) => s.wins > 0 || s.losses > 0)
.sort((a, b) => b.wins - a.wins || a.losses - b.losses || seedOf(a.name) - seedOf(b.name));
const scoreMatches = [...allMatches, ...(third? [third]: [])];
const scoreTotals = names
.map((n) => {
const score = scoreMatches.reduce((s, m) => s + (m.a === n? parseInt(m.scoreA || "0") || 0: m.b === n? parseInt(m.scoreB || "0") || 0: 0), 0);
const conceded = scoreMatches.reduce((s, m) => s + (m.a === n? parseInt(m.scoreB || "0") || 0: m.b === n? parseInt(m.scoreA || "0") || 0: 0), 0);
return {
name: n,
score,
conceded,
diff: score - conceded,
played: scoreMatches.filter((m) => (m.a === n || m.b === n) && (m.scoreA || m.scoreB)).length,
};
})
.filter((s) => s.played > 0)
.sort((a, b) => b.score - a.score || b.diff - a.diff || seedOf(a.name) - seedOf(b.name));
const filteredHistory = history.map((h, i) => ({ h, i })).filter(({ h }) => {
if (histFilter && h.name !== histFilter) return false;
const q = histQuery.trim().toLowerCase();
if (q && !h.name.toLowerCase().includes(q) && !(h.title ?? "").toLowerCase().includes(q)) return false;
return true;
});
const sortedFilteredHistory = [...filteredHistory].sort((a, b) => {
if (histSort === "old") return b.i - a.i;
if (histSort === "name") return a.h.name.localeCompare(b.h.name, "ja") || a.i - b.i;
return a.i - b.i;
});
const filteredNames = names
.map((n, i) => ({ n, i }))
.filter(({ n }) => !nameQuery.trim() || n.toLowerCase().includes(nameQuery.trim().toLowerCase()));
const champStandings = [...new Set(history.map((h) => h.name))]
.map((n) => ({ name: n, count: history.filter((h) => h.name === n).length, latest: history.find((h) => h.name === n)?.date ?? "" }))
.sort((a, b) => b.count - a.count || (a.latest < b.latest ? 1 : -1));
const undecidedMatches = rounds.flatMap((round, r) =>
round.map((m, mi) => ({ m, r, mi })).filter((x) => !x.m.winner && x.m.a !== BYE && x.m.b !== BYE));
const nextUndecidedKey = undecidedMatches.length > 0? `${undecidedMatches[0].r}-${undecidedMatches[0].mi}`: null;
const nextIsThird = nextUndecidedKey === null && !!third && !third.winner;
const scrollToNextMatch = () => {
const id = nextUndecidedKey? `tour-match-${nextUndecidedKey}`: nextIsThird? "tour-match-third": null;
if (id) document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center"});
};
const copyStandings = async () => {
const text = [t("勝数ランキング"), ...standings.map((s, i) => `${i + 1}${t("位")} ${s.name} ${s.wins}${t("勝")} ${s.losses}${t("敗")}`)].join("\n");
try { await navigator.clipboard.writeText(text); setCopied(t("結果をコピーしました"));}
catch { setCopied(t("コピーに失敗しました"));}
};
const downloadStandings = () => {
const text = [t("勝数ランキング"), ...standings.map((s, i) => `${i + 1}${t("位")} ${s.name} ${s.wins}${t("勝")} ${s.losses}${t("敗")}`)].join("\n");
const blob = new Blob([text], { type: "text/plain;charset=utf-8"});
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "tournament-standings.txt"; a.click();
URL.revokeObjectURL(url);
setCopied(t("結果を書き出しました"));
};
const downloadStandingsCsv = () => {
const esc = (v: string) => (/[",\n]/.test(v)? `"${v.replace(/"/g, '""')}"`: v);
const rows: string[][] = [["rank", "name", "wins", "losses"], ...standings.map((s, i) => [String(i + 1), s.name, String(s.wins), String(s.losses)])];
const blob = new Blob([rows.map((row) => row.map(esc).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8"});
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "tournament-standings.csv"; a.click();
URL.revokeObjectURL(url);
setCopied(t("CSVを書き出しました"));
};
const buildScoreTotalsText = () => {
const lines = scoreTotals.map((s, i) => `${i + 1}${t("位")} ${s.name} ${s.score} / ${t("失点")} ${s.conceded} (${s.diff >= 0? "+": ""}${s.diff})`);
return [t("スコア"), ...lines].join("\n");
};
const copyScoreTotals = async () => {
try { await navigator.clipboard.writeText(buildScoreTotalsText()); setCopied(t("結果をコピーしました"));}
catch { setCopied(t("コピーに失敗しました"));}
};
const downloadScoreTotals = () => {
const blob = new Blob([buildScoreTotalsText()], { type: "text/plain;charset=utf-8"});
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "tournament-scores.txt"; a.click();
URL.revokeObjectURL(url);
setCopied(t("結果を書き出しました"));
};
const downloadScoreTotalsCsv = () => {
const esc = (v: string) => (/[",\n]/.test(v)? `"${v.replace(/"/g, '""')}"`: v);
const rows: string[][] = [["rank", "name", "score", "conceded", "diff", "played"], ...scoreTotals.map((s, i) => [String(i + 1), s.name, String(s.score), String(s.conceded), String(s.diff), String(s.played)])];
const blob = new Blob([rows.map((row) => row.map(esc).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8"});
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "tournament-scores.csv"; a.click();
URL.revokeObjectURL(url);
setCopied(t("CSVを書き出しました"));
};
const copyChampStandings = async () => {
const text = [t("優勝履歴"), ...champStandings.map((s, i) => `${i + 1}${t("位")} ${s.name} 🏆 ×${s.count}`)].join("\n");
try { await navigator.clipboard.writeText(text); setHistCopied(t("結果をコピーしました"));}
catch { setHistCopied(t("コピーに失敗しました"));}
};
const downloadChampStandings = () => {
const text = [t("優勝履歴"), ...champStandings.map((s, i) => `${i + 1}${t("位")} ${s.name} 🏆 ×${s.count}`)].join("\n");
const blob = new Blob([text], { type: "text/plain;charset=utf-8"});
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "tournament-champions.txt"; a.click();
URL.revokeObjectURL(url);
setHistCopied(t("結果を書き出しました"));
};
const downloadChampStandingsCsv = () => {
const esc = (v: string) => (/[",\n]/.test(v)? `"${v.replace(/"/g, '""')}"`: v);
const rows: string[][] = [["rank", "name", "championships", "latest"], ...champStandings.map((s, i) => [String(i + 1), s.name, String(s.count), s.latest])];
const blob = new Blob([rows.map((row) => row.map(esc).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8"});
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "tournament-champions.csv"; a.click();
URL.revokeObjectURL(url);
setHistCopied(t("CSVを書き出しました"));
};
const buildDecidedText = () => {
const lines: string[] = [t("試合結果一覧")];
rounds.forEach((round, r) => {
round.forEach((m) => {
if (m.winner) lines.push(`${roundLabel(round, r)}：${m.a} vs ${m.b} → ${m.winner}${scoreText(m)}`);
});
});
if (third?.winner) lines.push(`${t("3位決定戦")}：${third.a} vs ${third.b} → ${third.winner}${scoreText(third)}`);
return lines.join("\n");
};
const copyDecided = async () => {
try { await navigator.clipboard.writeText(buildDecidedText()); setCopied(t("結果をコピーしました"));}
catch { setCopied(t("コピーに失敗しました"));}
};
const downloadDecided = () => {
const blob = new Blob([buildDecidedText()], { type: "text/plain;charset=utf-8"});
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "tournament-results.txt"; a.click();
URL.revokeObjectURL(url);
setCopied(t("結果を書き出しました"));
};
const buildMatchupsText = () => {
const lines: string[] = [title? `🏆 ${title}`: t("トーナメント結果"), t("対戦カード")];
rounds.forEach((round, r) => {
round.forEach((m) => {
if (matchupsUndecidedOnly && m.winner) return;
lines.push(`${roundLabel(round, r)}：${m.a} vs ${m.b}`);
});
});
if (third && (!matchupsUndecidedOnly || !third.winner)) lines.push(`${t("3位決定戦")}：${third.a} vs ${third.b}`);
return lines.join("\n");
};
const copyMatchups = async () => {
try { await navigator.clipboard.writeText(buildMatchupsText()); setCopied(t("結果をコピーしました"));}
catch { setCopied(t("コピーに失敗しました"));}
};
const downloadMatchups = () => {
const blob = new Blob([buildMatchupsText()], { type: "text/plain;charset=utf-8"});
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "tournament-matchups.txt"; a.click();
URL.revokeObjectURL(url);
setCopied(t("結果を書き出しました"));
};
const buildPodiumText = () => {
const lines: string[] = [title? `🏆 ${title}`: t("トーナメント結果")];
if (champion) lines.push(`${t("優勝")}：${champion}`);
if (runnerUpName) lines.push(`${t("準優勝")}：${runnerUpName}`);
if (third?.winner) lines.push(`${t("3位")}：${third.winner}`);
return lines.join("\n");
};
const copyPodium = async () => {
try { await navigator.clipboard.writeText(buildPodiumText()); setCopied(t("結果をコピーしました"));}
catch { setCopied(t("コピーに失敗しました"));}
};
const downloadPodium = () => {
const blob = new Blob([buildPodiumText()], { type: "text/plain;charset=utf-8"});
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "tournament-podium.txt"; a.click();
URL.revokeObjectURL(url);
setCopied(t("結果を書き出しました"));
};
const cardCls = printView? "rounded-xl bg-white p-3 text-slate-900 ring-1 ring-slate-300": "rounded-xl bg-slate-100 dark:bg-slate-800 p-2";
const matchBtnCls = (m: Match, p: string) =>
`block w-full rounded-lg px-2 py-1.5 text-left text-sm ${m.winner === p? "bg-emerald-600 font-bold text-white": printView? "hover:bg-slate-200 disabled:opacity-40": "hover:bg-slate-700 disabled:opacity-40"}`;

return (
<div className={ROOT}>
<AppHeader title={t("トーナメント表")} />
<p className="text-xs text-slate-500 dark:text-slate-400">{t("参加者を1行に1人ずつ書いて表を作ります（2〜32人）。勝者をタップすると次の試合に進みます。")}</p>
<label className={LBL}>{t("大会名")}
<input className={IN} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("例：第3回 社内大会")} list="tournament-title-suggest" aria-label={t("大会名")} />
<datalist id="tournament-title-suggest">
{[...new Set(history.map((h) => h.title).filter(Boolean))].map((ttl) => <option key={ttl} value={ttl} />)}
</datalist>
</label>
<label className={LBL}>{t("参加者")}
<textarea className={`${IN} min-h-28 w-full`} value={input} onChange={(e) => setInput(e.target.value)} />
</label>
<div className="flex flex-wrap gap-2">
<input className={`${IN} min-w-32 flex-1`} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t("参加者")} aria-label={t("参加者")} onKeyDown={(e) => e.key === "Enter" && addName()} />
<button className={BTN2} onClick={addName} disabled={!newName.trim() || names.length >= 32}>{t("追加")}</button>
</div>
{dupNames.length > 0 && (
<div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-900/50 px-3 py-2 text-sm text-amber-100">
<span>{t("同じ名前が重複しています：")} {dupNames.join("、")}</span>
<button className={BTN2} onClick={dedupeNames}>{t("重複を除く")}</button>
</div>
)}
{names.length > 0 && (
<div className="flex flex-col gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
<div className="text-sm font-semibold">{t("参加者一覧（シード順）")}</div>
<div className="flex items-center gap-2">
<input className={`${IN} min-w-28 flex-1`} value={nameQuery} onChange={(e) => setNameQuery(e.target.value)} placeholder={t("検索")} aria-label={t("検索")} onKeyDown={(e) => { if (e.key === "Escape" && nameQuery) { e.preventDefault(); setNameQuery(""); } }} />
{nameQuery && <button className={BTN2} onClick={() => setNameQuery("")} aria-label={t("検索")}><LucideGlyph name="x" size={13} /></button>}
<span className="text-sm text-slate-500 dark:text-slate-400">{filteredNames.length}{t("件")}</span>
</div>
{swapIdx !== null && names[swapIdx] && <p className="text-sm font-semibold text-sky-400">{t("入れ替え")}：#{swapIdx + 1} {names[swapIdx]}</p>}
{filteredNames.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う記録がありません。")}</p>}
{filteredNames.map(({ n, i }) => (
<div key={`${n}-${i}`} className="flex items-center gap-2 text-sm">
<span className="w-10 shrink-0 rounded bg-slate-100 dark:bg-slate-900 px-1.5 py-0.5 text-center text-xs text-slate-600 dark:text-slate-300">#{i + 1}</span>
{renameIdx === i? (
<>
<input className={`${IN} min-w-24 flex-1`} value={renameVal} onChange={(e) => setRenameVal(e.target.value)} aria-label={t("参加者")} onKeyDown={(e) => { if (e.key === "Enter") saveRename(); if (e.key === "Escape") setRenameIdx(null); }} />
<button className={BTN} onClick={saveRename}>{t("保存")}</button>
<button className={BTN2} onClick={() => setRenameIdx(null)}>{t("キャンセル")}</button>
</>
): (
<>
<span className="min-w-0 flex-1 truncate">{n}</span>
{champion === n && <span className="shrink-0" title={t("優勝")}><LucideGlyph name="trophy" size={14} /></span>}
{(() => { const s = standings.find((x) => x.name === n); return s ? <span className="shrink-0 rounded bg-slate-700 px-1.5 py-0.5 text-[11px] text-slate-200">{s.wins}{t("勝")} {s.losses}{t("敗")}</span> : null; })()}
<button className={BTN2} onClick={() => startRename(i)}>{t("編集")}</button>
<button className={BTN2} onClick={() => moveName(i, -1)} disabled={i === 0} aria-label={t("上へ")}><LucideGlyph name="chevron-up" size={14} /></button>
<button className={BTN2} onClick={() => moveName(i, 1)} disabled={i === names.length - 1} aria-label={t("下へ")}><LucideGlyph name="chevron-down" size={14} /></button>
<button className={swapIdx === i? BTN: BTN2} onClick={() => swapNameAt(i)} aria-pressed={swapIdx === i}>{t("入れ替え")}</button>
<button className="text-rose-400" onClick={() => removeName(i)} aria-label={t("{name}を削除", { name: n})}><LucideGlyph name="x" size={13} /></button>
</>
)}
</div>
))}
<div className="mt-1 flex flex-wrap gap-2">
<button className={BTN2} onClick={sortNames} disabled={names.length < 2}>{t("名前順")}</button>
<button className={BTN2} onClick={shuffleNamesOnly} disabled={names.length < 2}>{t("シャッフル")}</button>
<button className={BTN2} onClick={reverseNames} disabled={names.length < 2}>{t("逆順にする")}</button>
<button className={BTN2} onClick={() => fillPreset(4)}>{t("サンプル4人")}</button>
<button className={BTN2} onClick={() => fillPreset(8)}>{t("サンプル8人")}</button>
<button className={BTN2} onClick={() => fillPreset(16)}>{t("サンプル16人")}</button>
<button className={BTN2} onClick={() => void copyNames()} disabled={names.length === 0}>{t("結果をコピー")}</button>
<button className={BTN2} onClick={downloadNames} disabled={names.length === 0}>{t("結果をダウンロード")}</button>
<label className={`${BTN2} cursor-pointer`}>
{t("ファイルから追加")}
<input type="file" accept=".txt,.csv,text/plain,text/csv" className="hidden" aria-label={t("ファイルから追加")} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importNames(f); }} />
</label>
<button className={BTN2} onClick={() => setInput("")} disabled={names.length === 0}>{t("全員削除")}</button>
{namesCopied && <span className="self-center text-sm text-emerald-300">{namesCopied}</span>}
</div>
</div>
)}
<div className="flex flex-wrap items-center gap-2">
<button className={BTN} onClick={() => build(names)} disabled={names.length < 2 || names.length > 32}>{t("表を作る")}</button>
<button className={BTN2} onClick={shuffle} disabled={names.length < 2 || names.length > 32}>{t("シャッフルして作る")}</button>
<button className={BTN2} onClick={() => { if (rounds.length > 0) snapshot(); setRounds([]); setThird(null);}} disabled={rounds.length === 0 && !third}>{t("リセット")}</button>
<button className={BTN2} onClick={resetWinners} disabled={rounds.length === 0}>{t("勝者だけリセット")}</button>
<button className={BTN2} onClick={clearScores} disabled={!hasScores}>{t("スコアを消す")}</button>
<button className={BTN2} onClick={undo} disabled={undoStack.length === 0}>{<I18nText jp={"元に戻す"} />}</button>
<label className="flex items-center gap-1.5 text-sm">
<Switch checked={thirdPlace} onChange={toggleThirdPlace} />
{t("3位決定戦を行う")}</label>
<span className="text-sm text-slate-500 dark:text-slate-400">{names.length}{t("人")}</span>
</div>
{rounds.length > 0 && (
<div className="rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
<div className="flex flex-wrap items-center gap-2 text-sm">
<span className="font-semibold">{t("進行状況")}</span>
<span>{decidedCount} / {totalCount} {t("試合決定")}</span>
<span className="text-slate-500 dark:text-slate-400">{progressPct}%</span>
<button className={printView? BTN: BTN2} onClick={() => setPrintView((v) =>!v)}>{t("印刷向け表示")}</button>
<button className={BTN2} onClick={scrollToNextMatch} disabled={!nextUndecidedKey && !nextIsThird}>{t("次の試合")}</button>
<button className={BTN2} onClick={() => void copyResult()}>{t("結果をコピー")}</button>
<button className={BTN2} onClick={downloadResult}>{t("結果をダウンロード")}</button>
<button className={BTN2} onClick={downloadResultCsv}>{t("CSVダウンロード")}</button>
{copied && <span className="text-emerald-300">{copied}</span>}
</div>
<div className="mt-2 h-2 overflow-hidden rounded bg-slate-100 dark:bg-slate-900">
<div className="h-full bg-emerald-500 transition-all" style={{ width: `${progressPct}%`}} />
</div>
</div>
)}
{champion && <div className="rounded-xl bg-amber-500/20 px-3 py-2 text-center text-lg font-bold text-amber-200"><LucideGlyph name="trophy" size={14} /> {t("優勝")}：{champion}{runnerUpName && <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">🥈 {t("準優勝")}：{runnerUpName}</div>}{third?.winner && <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">🥉 {t("3位")}：{third.winner}</div>}<div className="mt-1 flex flex-wrap justify-center gap-2 text-sm font-normal"><button className={BTN2} onClick={() => void copyPodium()}>{t("結果をコピー")}</button><button className={BTN2} onClick={downloadPodium}>{t("結果をダウンロード")}</button></div></div>}
{third && (
<div id="tour-match-third" className={`rounded-xl p-3 ${printView? "bg-white text-slate-900 ring-1 ring-slate-300": "bg-slate-100 dark:bg-slate-800/60"} ${nextIsThird? "ring-2 ring-sky-400": ""}`}>
<div className="mb-1 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">{t("3位決定戦")}{nextIsThird && <span className="ml-2 font-bold text-sky-400">{t("次の試合")}</span>}</div>
<div className="mx-auto max-w-64">
{[third.a, third.b].map((p, pi) => (
<div key={`${pi}-${p}`} className="flex items-center gap-1">
<button disabled={p === BYE} onClick={() => pickThird(p)} className={`${matchBtnCls(third, p)} flex-1`}>
{seedOf(p) > 0 && <span className="mr-1 text-xs opacity-70">#{seedOf(p)}</span>}{p}{third.winner === p ? <> <LucideGlyph name="check" size={12} /></> : ""}
</button>
{p !== BYE && third.a !== BYE && third.b !== BYE && (
<input
className={`${IN} w-14 shrink-0 text-center`}
type="number"
min={0}
value={pi === 0? third.scoreA ?? "": third.scoreB ?? ""}
onChange={(e) => setThirdScore(pi === 0? "scoreA": "scoreB", e.target.value)}
onKeyDown={(e) => { if (e.key === "Enter") { const w = scoreWinner(third); if (w && third.winner!== w) pickThird(w); } }}
aria-label={t("スコア")}
placeholder="0"
/>
)}
</div>
))}
</div>
{third.a !== BYE && third.b !== BYE && <div className="mt-1 text-center"><button className={BTN2} onClick={swapThird}>{t("逆順にする")}</button></div>}
{(() => { const w = scoreWinner(third); return w && third.winner !== w ? <div className="mt-1 text-center"><button className={BTN2} onClick={() => pickThird(w)}>{t("勝者")}：{w}（{t("スコア")}）</button></div> : null; })()}
{third.winner && <div className="mt-1 text-center text-sm font-semibold text-amber-500">🥉 {t("3位")}：{third.winner}</div>}
</div>
)}
<div className={`flex gap-4 overflow-x-auto pb-2 ${printView? "rounded-xl bg-white p-3": ""}`}>
{rounds.map((round, r) => (
<div key={r} className="flex min-w-48 flex-col gap-2">
<div className={`text-center text-xs ${printView? "text-slate-500": "text-slate-500 dark:text-slate-400"}`}>{roundLabel(round, r)}</div>
{round.map((m, mi) => (
<div key={mi} id={`tour-match-${r}-${mi}`} className={`${cardCls} ${nextUndecidedKey === `${r}-${mi}`? "ring-2 ring-sky-400": ""}`}>
{nextUndecidedKey === `${r}-${mi}` && <div className="mb-1 text-center text-[11px] font-bold text-sky-400">{t("次の試合")}</div>}
{[m.a, m.b].map((p, pi) => (
<div key={`${pi}-${p}`} className="flex items-center gap-1">
<button disabled={p === BYE} onClick={() => pick(r, mi, p)} className={`${matchBtnCls(m, p)} flex-1`}>
{r === 0 && seedOf(p) > 0 && <span className="mr-1 text-xs opacity-70">#{seedOf(p)}</span>}{p}{m.winner === p ? <> <LucideGlyph name="check" size={12} /></> : ""}
</button>
{p!== BYE && m.a!== BYE && m.b!== BYE && (
<input
className={`${IN} w-14 shrink-0 text-center`}
type="number"
min={0}
value={pi === 0? m.scoreA?? "": m.scoreB?? ""}
onChange={(e) => setScore(r, mi, pi === 0? "scoreA": "scoreB", e.target.value)}
onKeyDown={(e) => { if (e.key === "Enter") { const w = scoreWinner(m); if (w && m.winner!== w) pick(r, mi, w); } }}
aria-label={t("スコア")}
placeholder="0"
/>
)}
</div>
))}
{m.a !== BYE && m.b !== BYE && <button className={`${BTN2} mt-1 w-full`} onClick={() => swapMatch(r, mi)}>{t("逆順にする")}</button>}
{(() => { const w = scoreWinner(m); return w && m.winner !== w ? <button className={`${BTN2} mt-1 w-full`} onClick={() => pick(r, mi, w)}>{t("勝者")}：{w}（{t("スコア")}）</button> : null; })()}
</div>
))}
</div>
))}
</div>
{rounds.length > 0 && (
<div className="flex flex-col gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
<div className="flex flex-wrap items-center gap-2">
<span className="flex-1 text-sm font-semibold">{t("対戦カード")}</span>
<button className={matchupsUndecidedOnly? BTN: BTN2} onClick={() => setMatchupsUndecidedOnly((v) =>!v)} aria-pressed={matchupsUndecidedOnly}>{t("未決定")} ({undecidedMatches.length + (third && !third.winner? 1: 0)})</button>
<button className={BTN2} onClick={() => void copyMatchups()}>{t("結果をコピー")}</button>
<button className={BTN2} onClick={downloadMatchups}>{t("結果をダウンロード")}</button>
{copied && <span className="text-sm text-emerald-300">{copied}</span>}
</div>
{rounds.map((round, r) =>
round.map((m, mi) => ({ m, mi })).filter(({ m }) => !matchupsUndecidedOnly || !m.winner).map(({ m, mi }) => (
<button key={`${r}-${mi}`} className="block w-full rounded-lg px-1 py-0.5 text-left text-sm text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-700/60" onClick={() => document.getElementById(`tour-match-${r}-${mi}`)?.scrollIntoView({ behavior: "smooth", block: "center"})} title={t("次の試合")}>
<span className="text-slate-500">{roundLabel(round, r)}</span>：{m.a} vs {m.b}
</button>
)),
)}
{matchupsUndecidedOnly && undecidedMatches.length === 0 && !(third && !third.winner) && (
<p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う記録がありません。")}</p>
)}
{third && (!matchupsUndecidedOnly || !third.winner) && (
<button className="block w-full rounded-lg px-1 py-0.5 text-left text-sm text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-700/60" onClick={() => document.getElementById("tour-match-third")?.scrollIntoView({ behavior: "smooth", block: "center"})} title={t("次の試合")}>
<span className="text-slate-500">{t("3位決定戦")}</span>：{third.a} vs {third.b}
</button>
)}
</div>
)}
{allMatches.some((m) => m.winner) && (
<div className="flex flex-col gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
<div className="flex flex-wrap items-center gap-2">
<span className="flex-1 text-sm font-semibold">{t("試合結果一覧")}</span>
<button className={BTN2} onClick={() => void copyDecided()}>{t("結果をコピー")}</button>
<button className={BTN2} onClick={downloadDecided}>{t("結果をダウンロード")}</button>
{copied && <span className="text-sm text-emerald-300">{copied}</span>}
</div>
{rounds.map((round, r) =>
round.filter((m) => m.winner).map((m, mi) => (
<div key={`${r}-${mi}`} className="text-sm text-slate-600 dark:text-slate-300">
<span className="text-slate-500">{roundLabel(round, r)}</span>：{m.a} vs {m.b} → <b>{m.winner}</b>{scoreText(m)}
</div>
)),
)}
{third?.winner && (
<div className="text-sm text-slate-600 dark:text-slate-300">
<span className="text-slate-500">{t("3位決定戦")}</span>：{third.a} vs {third.b} → <b>{third.winner}</b>{scoreText(third)}
</div>
)}
</div>
)}
{(undecidedMatches.length > 0 || (third && !third.winner)) && (
<div className="flex flex-col gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
<div className="flex flex-wrap items-center gap-2">
<span className="text-sm font-semibold">{t("未決定")} ({undecidedMatches.length + (third && !third.winner ? 1 : 0)})</span>
<button className={BTN2} onClick={fillRandomAll}><LucideGlyph name="dices" size={14} /> {t("ランダムで決定")}</button>
<button className={BTN2} onClick={fillFromScores} disabled={!undecidedMatches.some(({ m }) => scoreWinner(m)) && !(third && !third.winner && scoreWinner(third))}>{t("スコアから勝者を決定")}</button>
<button className={BTN2} onClick={() => void copyUndecided()}>{t("結果をコピー")}</button>
<button className={BTN2} onClick={downloadUndecided}>{t("結果をダウンロード")}</button>
{undecidedCopied && <span className="text-sm text-emerald-300">{undecidedCopied}</span>}
</div>
{undecidedMatches.map(({ m, r, mi }) => (
<div key={`${r}-${mi}`} className="flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
<span className="text-slate-500">{roundLabel(rounds[r], r)}</span>：
<button className={BTN2} onClick={() => pick(r, mi, m.a)}>{m.a}</button>
<span>vs</span>
<button className={BTN2} onClick={() => pick(r, mi, m.b)}>{m.b}</button>
<button className={BTN2} onClick={() => pick(r, mi, Math.random() < 0.5 ? m.a : m.b)} aria-label={t("シャッフル")} title={t("シャッフル")}><LucideGlyph name="dices" size={15} /></button>
</div>
))}
{third && !third.winner && (
<div className="flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
<span className="text-slate-500">{t("3位決定戦")}</span>：
<button className={BTN2} onClick={() => { if (third) pickThird(third.a); }}>{third.a}</button>
<span>vs</span>
<button className={BTN2} onClick={() => { if (third) pickThird(third.b); }}>{third.b}</button>
<button className={BTN2} onClick={() => { if (third) pickThird(Math.random() < 0.5 ? third.a : third.b); }} aria-label={t("シャッフル")} title={t("シャッフル")}><LucideGlyph name="dices" size={15} /></button>
</div>
)}
</div>
)}
{standings.length > 0 && (
<div className="flex flex-col gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
<div className="flex flex-wrap items-center gap-2">
<span className="flex-1 text-sm font-semibold">{t("勝数ランキング")}</span>
<button className={BTN2} onClick={() => void copyStandings()}>{t("結果をコピー")}</button>
<button className={BTN2} onClick={downloadStandings}>{t("結果をダウンロード")}</button>
<button className={BTN2} onClick={downloadStandingsCsv}>{t("CSVダウンロード")}</button>
{copied && <span className="text-sm text-emerald-300">{copied}</span>}
</div>
{standings.map((s, i) => (
<div key={s.name} className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
<span className="w-8 shrink-0 text-slate-500">{i + 1}{t("位")}</span>
<span className="min-w-0 flex-1 truncate">{s.name}</span>
<span className="font-semibold">{s.wins}{t("勝")} {s.losses}{t("敗")}</span>
</div>
))}
</div>
)}
{scoreTotals.length > 0 && (
<div className="flex flex-col gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
<div className="flex flex-wrap items-center gap-2">
<span className="flex-1 text-sm font-semibold">{t("スコア")}</span>
<button className={BTN2} onClick={() => void copyScoreTotals()}>{t("結果をコピー")}</button>
<button className={BTN2} onClick={downloadScoreTotals}>{t("結果をダウンロード")}</button>
<button className={BTN2} onClick={downloadScoreTotalsCsv}>{t("CSVダウンロード")}</button>
{copied && <span className="text-sm text-emerald-300">{copied}</span>}
</div>
{scoreTotals.map((s, i) => (
<div key={s.name} className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
<span className="w-8 shrink-0 text-slate-500">{i + 1}{t("位")}</span>
<span className="min-w-0 flex-1 truncate">{s.name}</span>
<span className="text-xs text-slate-500 dark:text-slate-400">{t("失点")} {s.conceded}</span>
<span className={`text-xs font-semibold ${s.diff > 0? "text-emerald-400": s.diff < 0? "text-rose-400": "text-slate-500 dark:text-slate-400"}`}>{s.diff >= 0? "+": ""}{s.diff}</span>
<span className="font-semibold">{s.score}</span>
</div>
))}
</div>
)}
{lastDeletedHistory && (
<div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 px-3 py-2 text-sm">
<span className="min-w-0 flex-1 truncate"><LucideGlyph name="trophy" size={14} /> {lastDeletedHistory.h.name}{lastDeletedHistory.h.title && <span className="text-slate-500 dark:text-slate-400"> {lastDeletedHistory.h.title}</span>}</span>
<button className={BTN2} onClick={() => { const rec = lastDeletedHistory; setHistory((prev) => { const next = [...prev]; next.splice(Math.min(rec.i, next.length), 0, rec.h); return next; }); setLastDeletedHistory(null); }}>{<I18nText jp={"元に戻す"} />}</button>
<button className="text-rose-400" aria-label={t("{name}を削除", { name: lastDeletedHistory.h.name })} onClick={() => setLastDeletedHistory(null)}><LucideGlyph name="x" size={13} /></button>
</div>
)}
{history.length > 0 && (
<div className="flex flex-col gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
<div className="flex items-center gap-2">
<span className="text-sm font-semibold">{t("優勝履歴")}</span>
<input className={`${IN} min-w-28 flex-1`} value={histQuery} onChange={(e) => { setHistQuery(e.target.value); setShowAllHistory(false); }} placeholder={t("検索")} aria-label={t("検索")} onKeyDown={(e) => { if (e.key === "Escape" && histQuery) { e.preventDefault(); setHistQuery(""); setShowAllHistory(false); } }} />
{histQuery && <button className={BTN2} onClick={() => { setHistQuery(""); setShowAllHistory(false); }} aria-label={t("検索")}><LucideGlyph name="x" size={13} /></button>}
<select className={SEL} value={histSort} onChange={(e) => { setHistSort(e.target.value as typeof histSort); setShowAllHistory(false); }} aria-label={t("並び替え")}>
<option value="new">{t("新しい順")}</option>
<option value="old">{t("古い順")}</option>
<option value="name">{t("名前順")}</option>
</select>
<button className={BTN2} onClick={() => void copyHistory()}>{t("結果をコピー")}</button>
<button className={BTN2} onClick={downloadHistory}>{t("結果をダウンロード")}</button>
<button className={BTN2} onClick={downloadHistoryCsv}>{t("CSVダウンロード")}</button>
<button className={BTN2} onClick={() => { setHistory([]); setHistFilter(""); setHistQuery(""); }}>{t("履歴を消す")}</button>
{histCopied && <span className="text-sm text-emerald-300">{histCopied}</span>}
</div>
{(histFilter || histQuery.trim() !== "") && (
<div className="flex flex-wrap items-center gap-2 text-sm">
{histFilter
? <span className="text-slate-500 dark:text-slate-400">{t("優勝")}：{histFilter}（{filteredHistory.length}{t("件")}）</span>
: <span className="text-slate-500 dark:text-slate-400">{filteredHistory.length}{t("件")}</span>}
{filteredHistory.length > 0 && <button className={BTN2} onClick={() => void copyFilteredHistory()}>{t("結果をコピー")} ({filteredHistory.length})</button>}
{filteredHistory.length > 0 && <button className={BTN2} onClick={downloadFilteredHistory}>{t("結果をダウンロード")} ({filteredHistory.length})</button>}
{filteredHistory.length > 0 && (
<button
className={BTN2}
onClick={() => {
const ids = new Set(filteredHistory.map(({ i }) => i));
setHistory((prev) => prev.filter((_, j) => !ids.has(j)));
setHistCopied(t("履歴を消す"));
}}
>
{t("履歴を消す")} ({filteredHistory.length})
</button>
)}
<button className={BTN2} onClick={() => { setHistFilter(""); setHistQuery(""); }}>{t("リセット")}</button>
</div>
)}
{filteredHistory.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う記録がありません。")}</p>}
{(showAllHistory ? sortedFilteredHistory : sortedFilteredHistory.slice(0, 10)).map(({ h, i }) => (
<div key={`${h.date}-${h.name}-${i}`} className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
<input className={`${IN} w-36`} type="date" value={h.date} onChange={(e) => { const v = e.target.value; if (v) setHistory((prev) => prev.map((x, j) => (j === i ? { ...x, date: v } : x))); }} aria-label={t("日付")} title={t("日付")} />
<span><LucideGlyph name="trophy" size={13} /></span>
<input key={`${i}-name-${h.name}`} className={`${IN} w-36`} defaultValue={h.name} aria-label={t("参加者")} title={t("参加者")} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== h.name) setHistory((prev) => prev.map((x, j) => (j === i ? { ...x, name: v } : x))); else e.target.value = h.name; }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { (e.target as HTMLInputElement).value = h.name; (e.target as HTMLInputElement).blur(); } }} />
<input key={`${i}-${h.title}`} className={`${IN} min-w-24 flex-1`} defaultValue={h.title} placeholder={t("大会名")} aria-label={t("大会名")} title={t("大会名")} onBlur={(e) => { const v = e.target.value.trim(); if (v !== h.title) setHistory((prev) => prev.map((x, j) => (j === i ? { ...x, title: v } : x))); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { (e.target as HTMLInputElement).value = h.title; (e.target as HTMLInputElement).blur(); } }} />
<button className={BTN2} onClick={() => setHistory((prev) => { const next = [...prev]; next.splice(i, 0, { ...h, date: todayStr() }); return next; })}>{t("複製")}</button>
<button className="ml-auto text-rose-400" aria-label={t("{name}を削除", { name: h.name })} onClick={() => { setLastDeletedHistory({ h, i }); setHistory((prev) => prev.filter((_, j) => j !== i)); }}><LucideGlyph name="x" size={13} /></button>
</div>
))}
{filteredHistory.length > 10 && (
<button className={BTN2} onClick={() => setShowAllHistory((v) => !v)}>
{showAllHistory ? t("10件だけ表示") : t("すべて表示（{count}件）", { count: filteredHistory.length })}
</button>
)}
{champStandings.length > 0 && champStandings[0].count > 1 && (
<>
<div className="mt-1 flex flex-wrap items-center gap-2">
<span className="flex-1 text-sm font-semibold"><LucideGlyph name="trophy" size={14} /> {t("優勝")}</span>
<button className={BTN2} onClick={() => void copyChampStandings()}>{t("結果をコピー")}</button>
<button className={BTN2} onClick={downloadChampStandings}>{t("結果をダウンロード")}</button>
<button className={BTN2} onClick={downloadChampStandingsCsv}>{t("CSVダウンロード")}</button>
{histCopied && <span className="text-sm text-emerald-300">{histCopied}</span>}
</div>
{champStandings.map((s, i) => (
<button key={s.name} className={`flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-left text-sm text-slate-600 dark:text-slate-300 ${histFilter === s.name? "bg-amber-500/20 ring-1 ring-amber-400": "hover:bg-slate-200/60 dark:hover:bg-slate-700/60"}`} onClick={() => { setHistFilter(histFilter === s.name? "": s.name); setShowAllHistory(false); }} aria-pressed={histFilter === s.name} title={t("優勝履歴")}>
<span className="w-8 shrink-0 text-slate-500">{i + 1}{t("位")}</span>
<span className="min-w-0 flex-1 truncate">{s.name}</span>
<span className="font-semibold"><LucideGlyph name="trophy" size={13} /> ×{s.count}</span>
</button>
))}
</>
)}
</div>
)}
</div>
);
}

/* ---------------- 作業ログ ---------------- */
interface LogEntry { id: number; name: string; minutes: number; date: string; project?: string; memo?: string }
interface Running { name: string; startedAt: number; project?: string; memo?: string; pausedTotal?: number; pausedAt?: number | null }
function fmtMin(min: number): string {
  if (min < 60) return t("{min}分", { min: Math.round(min) });
  return t("{hours}時間{mins}分", { hours: Math.floor(min / 60), mins: Math.round(min % 60) });
}
export function WorkLogApp() {
  const [entries, setEntries] = useLocal<LogEntry[]>("webos.worklog.entries", []);
  const [running, setRunning] = useLocal<Running | null>("webos.worklog.running", null);
  const [goalMin, setGoalMin] = useLocal("webos.worklog.goalMin", 0);
  const [weekGoalMin, setWeekGoalMin] = useLocal("webos.worklog.weekGoalMin", 0);
  const [taskName, setTaskName] = useState("");
  const [taskProject, setTaskProject] = useState("");
  const [taskMemo, setTaskMemo] = useState("");
  const [manualName, setManualName] = useState("");
  const [manualMin, setManualMin] = useState("30");
  const [manualDate, setManualDate] = useState(todayStr());
  const [manualProject, setManualProject] = useState("");
  const [manualMemo, setManualMemo] = useState("");
  const [now, setNow] = useState(Date.now());
  const [copied, setCopied] = useState("");
  const [query, setQuery] = useState("");
  const [projFilter, setProjFilter] = useState("all");
  const [bulkProject, setBulkProject] = useState("");
  const [bulkName, setBulkName] = useState("");
  const [bulkMemo, setBulkMemo] = useState("");
  const [bulkMinutes, setBulkMinutes] = useState("30");
  const [bulkDate, setBulkDate] = useState(todayStr());
  const [dateFilter, setDateFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [weekdayFilter, setWeekdayFilter] = useState<number | null>(null);
  const [memoOnly, setMemoOnly] = useState(false);
  const [longOnly, setLongOnly] = useState(false);
  const [weekOnly, setWeekOnly] = useState(false);
  const [monthOnly, setMonthOnly] = useState(false);
  const [todayOnly, setTodayOnly] = useState(false);
  const [yesterdayOnly, setYesterdayOnly] = useState(false);
  const [sortMode, setSortMode] = useState<"new" | "old" | "long" | "short" | "name">("new");
  const [showAll, setShowAll] = useState(false);
  const [showAllTasks, setShowAllTasks] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [eName, setEName] = useState("");
  const [eMin, setEMin] = useState("30");
  const [eDate, setEDate] = useState(todayStr());
  const [eProject, setEProject] = useState("");
  const [eMemo, setEMemo] = useState("");
  const [lastDeletedEntry, setLastDeletedEntry] = useState<LogEntry | null>(null);
  const [daysRange, setDaysRange] = useState(7);

  const CARD = "rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3";
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);
  const today = todayStr();
  const elapsedMs = (r: Running, at: number) => Math.max(0, (r.pausedAt ?? at) - r.startedAt - (r.pausedTotal ?? 0));
  const fmtClock = (ms: number) => {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  };
  const isPaused = !!running && running.pausedAt != null;
  const todayTotal = entries.filter((e) => e.date === today).reduce((s, e) => s + e.minutes, 0) + (running ? elapsedMs(running, now) / 60000 : 0);

  const dateStrOf = (offsetDays: number) => {
    const d = new Date(); d.setDate(d.getDate() - offsetDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  // 計測中の作業の記録日は「開始した日」に帰属させる（日付をまたいで止めても開始日の合計・連続記録に入る）
  const startDateStr = (r: Running) => {
    const d = new Date(r.startedAt);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const weekTotal = entries.filter((e) => e.date >= dateStrOf(6) && e.date <= today).reduce((s, e) => s + e.minutes, 0);
  const monthPrefix = today.slice(0, 7);
  const monthTotal = entries.filter((e) => e.date.startsWith(monthPrefix)).reduce((s, e) => s + e.minutes, 0);
  const allTotal = entries.reduce((s, e) => s + e.minutes, 0);
  const activeDays = new Set(entries.map((e) => e.date)).size;
  const streakDays = (() => {
    const dateSet = new Set(entries.map((e) => e.date));
    let cursor = dateSet.has(today) ? 0 : 1;
    let streak = 0;
    while (dateSet.has(dateStrOf(cursor))) { streak++; cursor++; }
    return streak;
  })();
  const avgPerDay = activeDays ? allTotal / activeDays : 0;
  const goalPct = goalMin > 0 ? Math.min(100, Math.round((todayTotal / goalMin) * 100)) : 0;
  const weekGoalPct = weekGoalMin > 0 ? Math.min(100, Math.round((weekTotal / weekGoalMin) * 100)) : 0;

  const projects = [...new Set(entries.map((e) => e.project?.trim()).filter(Boolean))] as string[];
  const projectTotals = projects
    .map((p) => ({ name: p, total: entries.filter((e) => (e.project ?? "") === p).reduce((s, e) => s + e.minutes, 0), count: entries.filter((e) => (e.project ?? "") === p).length }))
    .sort((a, b) => b.total - a.total);
  const maxProj = Math.max(60, ...projectTotals.map((p) => p.total));
  const allTaskTotals = [...new Set(entries.map((e) => e.name))]
    .map((n) => ({
      name: n,
      total: entries.filter((e) => e.name === n).reduce((s, e) => s + e.minutes, 0),
      count: entries.filter((e) => e.name === n).length,
    }))
    .sort((a, b) => b.total - a.total);
  const taskTotals = allTaskTotals.slice(0, 10);
  const displayedTaskTotals = showAllTasks ? allTaskTotals : taskTotals;
  const maxTask = Math.max(60, ...taskTotals.map((x) => x.total));
  const monthTotals = [...new Set(entries.map((e) => e.date.slice(0, 7)))]
    .map((mo) => ({
      month: mo,
      total: entries.filter((e) => e.date.startsWith(mo)).reduce((s, e) => s + e.minutes, 0),
      count: entries.filter((e) => e.date.startsWith(mo)).length,
      days: new Set(entries.filter((e) => e.date.startsWith(mo)).map((e) => e.date)).size,
    }))
    .sort((a, b) => (a.month < b.month ? 1 : -1));
  const maxMonthTotal = Math.max(60, ...monthTotals.map((x) => x.total));
  const WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"];
  const weekdayTotals = [1, 2, 3, 4, 5, 6, 0]
    .map((wd) => {
      const list = entries.filter((e) => new Date(e.date + "T00:00:00").getDay() === wd);
      return {
        wd,
        label: WEEKDAY_LABELS[wd],
        total: list.reduce((s, e) => s + e.minutes, 0),
        count: list.length,
      };
    })
    .filter((x) => x.count > 0);
  const maxWeekdayTotal = Math.max(60, ...weekdayTotals.map((x) => x.total));
  const quickNames = [...new Set(entries.map((e) => e.name))]
    .map((n) => ({ n, count: entries.filter((e) => e.name === n).length }))
    .sort((a, b) => b.count - a.count)
    .map((x) => x.n)
    .slice(0, 6);
  const manualNameSuggestions = [...new Set(entries.map((e) => e.name))];
  const handleManualNameInput = (v: string) => {
    setManualName(v);
    const hit = entries.find((e) => e.name === v.trim());
    if (hit) { setManualProject(hit.project ?? ""); setManualMemo(hit.memo ?? ""); }
  };
  const handleTaskNameInput = (v: string) => {
    setTaskName(v);
    const hit = entries.find((e) => e.name === v.trim());
    if (hit) { setTaskProject(hit.project ?? ""); setTaskMemo(hit.memo ?? ""); }
  };

  const start = () => {
    if (taskName.trim() && !running) {
      setRunning({ name: taskName.trim(), project: taskProject.trim(), memo: taskMemo.trim(), startedAt: Date.now(), pausedTotal: 0, pausedAt: null });
      setNow(Date.now());
    }
  };
  const pause = () => {
    if (!running || running.pausedAt != null) return;
    setRunning({ ...running, pausedAt: Date.now() });
  };
  const resume = () => {
    if (!running || running.pausedAt == null) return;
    setRunning({ ...running, pausedTotal: (running.pausedTotal ?? 0) + (Date.now() - running.pausedAt), pausedAt: null });
    setNow(Date.now());
  };
  const stop = () => {
    if (!running) return;
    const minutes = Math.max(1, Math.round(elapsedMs(running, Date.now()) / 60000));
    setEntries((p) => [{ id: Date.now(), name: running.name, minutes, date: startDateStr(running), project: running.project ?? "", memo: running.memo ?? "" }, ...p]);
    setRunning(null); setTaskName(""); setTaskMemo("");
  };
  const discardRunning = () => {
    if (!running) return;
    setRunning(null); setTaskName(""); setTaskMemo("");
  };
  const splitRunning = () => {
    if (!running) return;
    const at = Date.now();
    const elapsed = elapsedMs(running, at);
    if (elapsed < 60000) return;
    const minutes = Math.max(1, Math.round(elapsed / 60000));
    setEntries((p) => [{ id: Date.now(), name: running.name, minutes, date: startDateStr(running), project: running.project ?? "", memo: running.memo ?? "" }, ...p]);
    if (running.pausedAt != null) {
      setRunning({ ...running, startedAt: running.pausedAt - (running.pausedTotal ?? 0) });
    } else {
      setRunning({ ...running, startedAt: at, pausedTotal: 0, pausedAt: null });
    }
    setNow(at);
  };
  const adjustRunning = (deltaMin: number) => {
    if (!running) return;
    const at = Date.now();
    const elapsed = elapsedMs(running, at);
    const newElapsed = Math.max(0, elapsed + deltaMin * 60000);
    setRunning({ ...running, startedAt: running.startedAt - (newElapsed - elapsed) });
    setNow(at);
  };
  const addManual = () => {
    if (!manualName.trim()) return;
    setEntries((p) => [{
      id: Date.now(), name: manualName.trim(), minutes: Math.max(1, parseInt(manualMin) || 1),
      date: manualDate || today, project: manualProject.trim(), memo: manualMemo.trim(),
    }, ...p]);
    setManualName(""); setManualMemo("");
  };
  const days: { date: string; total: number; count: number }[] = [];
  for (let i = 0; i < daysRange; i++) {
    const ds = dateStrOf(i);
    days.push({ date: ds, total: entries.filter((e) => e.date === ds).reduce((s, e) => s + e.minutes, 0), count: entries.filter((e) => e.date === ds).length });
  }
  const periodTotal = days.reduce((s, d) => s + d.total, 0);
  const periodCount = days.reduce((s, d) => s + d.count, 0);
  const csvEsc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const buildCsv = () => {
    const list = isFiltering ? visibleEntries : entries;
    return "date,task,project,minutes,memo\n" + list.map((e) => [e.date, e.name, e.project ?? "", String(e.minutes), e.memo ?? ""].map(csvEsc).join(",")).join("\n");
  };
  const copyCsv = async () => {
    try { await navigator.clipboard.writeText(buildCsv()); setCopied(t("CSVをコピーしました")); }
    catch { setCopied(t("コピーに失敗しました")); }
  };
  const downloadCsv = () => {
    const blob = new Blob([buildCsv()], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "worklog.csv"; a.click();
    URL.revokeObjectURL(url);
    setCopied(t("CSVを書き出しました"));
  };
  const parseCsvRows = (text: string): string[][] => {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = "";
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else quoted = false;
        } else field += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") { row.push(field); field = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(field); field = "";
        rows.push(row); row = [];
      } else field += ch;
    }
    if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
    return rows;
  };
  const importCsv = (file: File) => {
    void file.text().then((text) => {
      const base = Date.now();
      const added: LogEntry[] = [];
      parseCsvRows(text).forEach((cols, idx) => {
        if (idx === 0 && cols[0]?.trim().toLowerCase() === "date") return;
        const name = (cols[1] ?? "").trim();
        const mins = parseInt(cols[3] ?? "");
        if (!name || Number.isNaN(mins)) return;
        const dt = (cols[0] ?? "").trim();
        added.push({
          id: base + idx + 1,
          date: /^\d{4}-\d{2}-\d{2}$/.test(dt) ? dt : today,
          name,
          project: (cols[2] ?? "").trim(),
          minutes: Math.max(1, mins),
          memo: (cols[4] ?? "").trim(),
        });
      });
      if (added.length === 0) { setCopied(t("読み込める行がありませんでした")); return; }
      setEntries((p) => [...added, ...p]);
      setCopied(`${t("CSVを読み込みました")} (${added.length}${t("件")})`);
    }).catch(() => setCopied(t("コピーに失敗しました")));
  };
  const buildSummary = () => {
    const lines: string[] = [
      `${t("今日の合計")}: ${fmtMin(todayTotal)}`,
      `${t("今週の合計")}: ${fmtMin(weekTotal)}`,
      `${t("今月の合計")}: ${fmtMin(monthTotal)}`,
      `${t("全期間の合計")}: ${fmtMin(allTotal)}`,
    ];
    if (projectTotals.length > 0) {
      lines.push("", t("プロジェクト別集計"));
      projectTotals.forEach((p) => lines.push(`・${p.name}: ${fmtMin(p.total)}`));
    }
    if (displayedTaskTotals.length > 0) {
      lines.push("", t("作業名"));
      displayedTaskTotals.forEach((x) => lines.push(`・${x.name}: ${fmtMin(x.total)} (${x.count}${t("件")})`));
    }
    return lines.join("\n");
  };
  const buildProjectTotalsText = () => {
    const lines = projectTotals.map((p) => `・${p.name}: ${fmtMin(p.total)} (${entries.filter((e) => (e.project ?? "") === p.name).length}${t("件")})`);
    return [t("プロジェクト別集計"), ...lines].join("\n");
  };
  const copyProjectTotals = async () => {
    try { await navigator.clipboard.writeText(buildProjectTotalsText()); setCopied(t("結果をコピーしました")); }
    catch { setCopied(t("コピーに失敗しました")); }
  };
  const downloadProjectTotals = () => {
    const blob = new Blob([buildProjectTotalsText()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "worklog-projects.txt"; a.click();
    URL.revokeObjectURL(url);
    setCopied(t("結果を書き出しました"));
  };
  const buildTaskTotalsText = () => {
    const lines = displayedTaskTotals.map((x) => `・${x.name}: ${fmtMin(x.total)} (${x.count}${t("件")})`);
    return [t("作業名"), ...lines].join("\n");
  };
  const copyTaskTotals = async () => {
    try { await navigator.clipboard.writeText(buildTaskTotalsText()); setCopied(t("結果をコピーしました")); }
    catch { setCopied(t("コピーに失敗しました")); }
  };
  const downloadTaskTotals = () => {
    const blob = new Blob([buildTaskTotalsText()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "worklog-tasks.txt"; a.click();
    URL.revokeObjectURL(url);
    setCopied(t("結果を書き出しました"));
  };
  const buildMonthTotalsText = () => {
    const lines = monthTotals.map((x) => `・${x.month}: ${fmtMin(x.total)} (${x.count}${t("件")})`);
    return [t("月別集計"), ...lines].join("\n");
  };
  const copyMonthTotals = async () => {
    try { await navigator.clipboard.writeText(buildMonthTotalsText()); setCopied(t("結果をコピーしました")); }
    catch { setCopied(t("コピーに失敗しました")); }
  };
  const downloadMonthTotals = () => {
    const blob = new Blob([buildMonthTotalsText()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "worklog-months.txt"; a.click();
    URL.revokeObjectURL(url);
    setCopied(t("結果を書き出しました"));
  };
  const downloadMonthTotalsCsv = () => {
    const rows: string[][] = [["month", "minutes", "count", "days"], ...monthTotals.map((x) => [x.month, String(x.total), String(x.count), String(x.days)])];
    const blob = new Blob([rows.map((row) => row.map(csvEsc).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "worklog-months.csv"; a.click();
    URL.revokeObjectURL(url);
    setCopied(t("CSVを書き出しました"));
  };
  const buildWeekdayTotalsText = () => {
    const lines = weekdayTotals.map((x) => `・${x.label}: ${fmtMin(x.total)} (${x.count}${t("件")})`);
    return [t("曜日別集計"), ...lines].join("\n");
  };
  const copyWeekdayTotals = async () => {
    try { await navigator.clipboard.writeText(buildWeekdayTotalsText()); setCopied(t("結果をコピーしました")); }
    catch { setCopied(t("コピーに失敗しました")); }
  };
  const downloadWeekdayTotals = () => {
    const blob = new Blob([buildWeekdayTotalsText()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "worklog-weekdays.txt"; a.click();
    URL.revokeObjectURL(url);
    setCopied(t("結果を書き出しました"));
  };
  const downloadWeekdayTotalsCsv = () => {
    const rows: string[][] = [["weekday", "minutes", "count"], ...weekdayTotals.map((x) => [x.label, String(x.total), String(x.count)])];
    const blob = new Blob([rows.map((row) => row.map(csvEsc).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "worklog-weekdays.csv"; a.click();
    URL.revokeObjectURL(url);
    setCopied(t("CSVを書き出しました"));
  };
  const copySummary = async () => {
    try { await navigator.clipboard.writeText(buildSummary()); setCopied(t("結果をコピーしました")); }
    catch { setCopied(t("コピーに失敗しました")); }
  };
  const downloadSummary = () => {
    const blob = new Blob([buildSummary()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "worklog-summary.txt"; a.click();
    URL.revokeObjectURL(url);
    setCopied(t("結果を書き出しました"));
  };
  const buildVisibleEntriesText = () => {
    const lines = visibleEntries.map((e) => `${e.date} ${e.name}${e.project ? `（${e.project}）` : ""} ${fmtMin(e.minutes)}${e.memo ? ` 📝 ${e.memo}` : ""}`);
    return [`${visibleEntries.length}${t("件")} / ${fmtMin(visibleTotal)}`, ...lines].join("\n");
  };
  const buildWeekText = () => {
    const lines = [...days].reverse().map((d) => `${d.date} ${fmtMin(d.total)}`);
    const periodLabel = daysRange === 7 ? t("直近7日間") : t("直近{count}日間", { count: daysRange });
    return [periodLabel, ...lines, `${periodLabel}: ${fmtMin(periodTotal)} (${periodCount}${t("件")})`, `${t("1日平均")}: ${fmtMin(periodTotal / daysRange)}`, `${t("今週の合計")}: ${fmtMin(weekTotal)}`].join("\n");
  };
  const copyWeek = async () => {
    try { await navigator.clipboard.writeText(buildWeekText()); setCopied(t("結果をコピーしました")); }
    catch { setCopied(t("コピーに失敗しました")); }
  };
  const downloadWeek = () => {
    const blob = new Blob([buildWeekText()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "worklog-week.txt"; a.click();
    URL.revokeObjectURL(url);
    setCopied(t("結果を書き出しました"));
  };
  const copyVisibleEntries = async () => {
    try { await navigator.clipboard.writeText(buildVisibleEntriesText()); setCopied(t("結果をコピーしました")); }
    catch { setCopied(t("コピーに失敗しました")); }
  };
  const downloadVisibleEntries = () => {
    const blob = new Blob([buildVisibleEntriesText()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "worklog-entries.txt"; a.click();
    URL.revokeObjectURL(url);
    setCopied(t("結果を書き出しました"));
  };
  const startEdit = (e: LogEntry) => {
    setEditId(e.id); setEName(e.name); setEMin(String(e.minutes)); setEDate(e.date);
    setEProject(e.project ?? ""); setEMemo(e.memo ?? "");
  };
  const saveEdit = () => {
    if (editId === null || !eName.trim()) return;
    setEntries((p) => p.map((x) => x.id === editId ? {
      ...x, name: eName.trim(), minutes: Math.max(1, parseInt(eMin) || 1),
      date: eDate || x.date, project: eProject.trim(), memo: eMemo.trim(),
    } : x));
    setEditId(null);
  };
  const duplicateEntry = (e: LogEntry) =>
    setEntries((p) => [{ ...e, id: Date.now(), date: today }, ...p]);
  const adjustMinutes = (e: LogEntry, delta: number) =>
    setEntries((p) => p.map((x) => x.id === e.id ? { ...x, minutes: Math.max(1, x.minutes + delta) } : x));
  const restartEntry = (e: LogEntry) => {
    if (running) return;
    setRunning({ name: e.name, project: e.project ?? "", memo: e.memo ?? "", startedAt: Date.now(), pausedTotal: 0, pausedAt: null });
    setTaskMemo(e.memo ?? "");
    setNow(Date.now());
  };

  const memoCount = entries.filter((e) => (e.memo ?? "").trim() !== "").length;
  const longCount = entries.filter((e) => e.minutes >= 60).length;
  const weekCount = entries.filter((e) => e.date >= dateStrOf(6) && e.date <= today).length;
  const monthCount = entries.filter((e) => e.date.startsWith(monthPrefix)).length;
  const todayCount = entries.filter((e) => e.date === today).length;
  const yesterdayCount = entries.filter((e) => e.date === dateStrOf(1)).length;
  const visibleEntries = entries.filter((e) => {
    if (yesterdayOnly && e.date !== dateStrOf(1)) return false;
    if (dateFilter && e.date !== dateFilter) return false;
    if (monthFilter && !e.date.startsWith(monthFilter)) return false;
    if (weekdayFilter !== null && new Date(e.date + "T00:00:00").getDay() !== weekdayFilter) return false;
    if (memoOnly && (e.memo ?? "").trim() === "") return false;
    if (longOnly && e.minutes < 60) return false;
    if (weekOnly && !(e.date >= dateStrOf(6) && e.date <= today)) return false;
    if (monthOnly && !e.date.startsWith(monthPrefix)) return false;
    if (todayOnly && e.date !== today) return false;
    if (projFilter === "__none") { if ((e.project ?? "").trim() !== "") return false; }
    else if (projFilter !== "all" && (e.project ?? "") !== projFilter) return false;
    const q = query.trim().toLowerCase();
    if (q && !e.name.toLowerCase().includes(q) && !(e.memo ?? "").toLowerCase().includes(q) && !(e.project ?? "").toLowerCase().includes(q)) return false;
    return true;
  });
  const sortedEntries = [...visibleEntries].sort((a, b) => {
    if (sortMode === "old") return a.date === b.date ? a.id - b.id : a.date < b.date ? -1 : 1;
    if (sortMode === "long") return b.minutes - a.minutes;
    if (sortMode === "short") return a.minutes - b.minutes;
    if (sortMode === "name") return a.name.localeCompare(b.name, "ja") || (a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1);
    return a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1;
  });
  const shownEntries = showAll ? sortedEntries : sortedEntries.slice(0, 30);
  const visibleTotal = visibleEntries.reduce((s, e) => s + e.minutes, 0);
  const isFiltering = query.trim() !== "" || projFilter !== "all" || dateFilter !== "" || monthFilter !== "" || weekdayFilter !== null || memoOnly || longOnly || weekOnly || monthOnly || todayOnly || yesterdayOnly;
  const entryKey = (e: LogEntry) => `${e.date}\u0000${e.name}\u0000${e.project ?? ""}\u0000${e.memo ?? ""}`;
  const dupExtraCount = entries.length - new Set(entries.map(entryKey)).size;
  const mergeDuplicates = () => {
    if (dupExtraCount <= 0) return;
    const byKey = new Map<string, LogEntry>();
    const order: LogEntry[] = [];
    for (const e of entries) {
      const k = entryKey(e);
      const kept = byKey.get(k);
      if (kept) kept.minutes += e.minutes;
      else { const copy = { ...e }; byKey.set(k, copy); order.push(copy); }
    }
    setEntries(order);
    setEditId(null);
    setCopied(t("重複をまとめる"));
  };

  return (
    <div className={ROOT}>
      <AppHeader title={t("作業ログ")} />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button
          className={`${CARD} text-left ${todayOnly ? "ring-2 ring-sky-400" : ""}`}
          onClick={() => setTodayOnly((v) => !v)}
          aria-pressed={todayOnly}
          title={t("今日")}
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("今日の合計")}</div>
          <div className="text-xl font-bold">{fmtMin(todayTotal)}</div>
          {goalMin > 0 && (
            <>
              <div className="mt-1 h-2 overflow-hidden rounded bg-slate-100 dark:bg-slate-900">
                <div className="h-full bg-emerald-500" style={{ width: `${goalPct}%` }} />
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {todayTotal >= goalMin
                  ? t("目標達成！")
                  : t("目標まであと {rest}", { rest: fmtMin(goalMin - todayTotal) })}
              </div>
            </>
          )}
        </button>
        <button
          className={`${CARD} text-left ${weekOnly ? "ring-2 ring-sky-400" : ""}`}
          onClick={() => setWeekOnly((v) => !v)}
          aria-pressed={weekOnly}
          title={t("直近7日間")}
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("今週の合計")}</div>
          <div className="text-xl font-bold">{fmtMin(weekTotal)}</div>
          {weekGoalMin > 0 && (
            <>
              <div className="mt-1 h-2 overflow-hidden rounded bg-slate-100 dark:bg-slate-900">
                <div className="h-full bg-emerald-500" style={{ width: `${weekGoalPct}%` }} />
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {weekTotal >= weekGoalMin
                  ? t("目標達成！")
                  : t("目標まであと {rest}", { rest: fmtMin(weekGoalMin - weekTotal) })}
              </div>
            </>
          )}
        </button>
        <button
          className={`${CARD} text-left ${monthOnly ? "ring-2 ring-sky-400" : ""}`}
          onClick={() => setMonthOnly((v) => !v)}
          aria-pressed={monthOnly}
          title={t("今月")}
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("今月の合計")}</div>
          <div className="text-xl font-bold">{fmtMin(monthTotal)}</div>
        </button>
        <div className={CARD}>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("全期間の合計")}</div>
          <div className="text-xl font-bold">{fmtMin(allTotal)}</div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("記録日数")} {activeDays}{t("日")}／{t("1日平均")} {fmtMin(avgPerDay)}</div>
          {streakDays > 0 && <div className="mt-1 text-xs font-semibold text-emerald-300"><LucideGlyph name="flame" size={13} /> {t("連続記録")} {streakDays}{t("日")}</div>}
        </div>
      </div>

      <div className={`${CARD} flex flex-col gap-2`}>
        <div className="flex flex-wrap gap-2">
          <input className={`${IN} min-w-40 flex-1`} value={taskName} onChange={(e) => handleTaskNameInput(e.target.value)} placeholder={t("作業名（例：資料づくり）")} disabled={!!running} onKeyDown={(e) => e.key === "Enter" && start()} list="worklog-task-names" aria-label={t("作業名")} />
          <datalist id="worklog-task-names">
            {manualNameSuggestions.map((n) => <option key={n} value={n} />)}
          </datalist>
          <input className={`${IN} w-36`} value={taskProject} onChange={(e) => setTaskProject(e.target.value)} placeholder={t("プロジェクト（任意）")} disabled={!!running} list="worklog-projects" aria-label={t("プロジェクト")} />
          <datalist id="worklog-projects">
            {projects.map((p) => <option key={p} value={p} />)}
          </datalist>
          {!running ? <button className={BTN} onClick={start} disabled={!taskName.trim()}>{<I18nText jp={"開始"} />}</button>
            : isPaused ? <button className={BTN} onClick={resume}>{<I18nText jp={"再開"} />}</button>
            : <button className={BTN2} onClick={pause}>{<I18nText jp={"一時停止"} />}</button>}
          {running && <button className={BTN} onClick={stop}>{<I18nText jp={"終了して記録"} />}</button>}
          {running && <button className={BTN2} onClick={splitRunning} disabled={elapsedMs(running, now) < 60000}>{t("ここまで記録して継続")}</button>}
          {running && <button className={BTN2} onClick={discardRunning}>{t("記録せずに終了")}</button>}
        </div>
        <input className={IN} value={taskMemo} onChange={(e) => setTaskMemo(e.target.value)} placeholder={t("メモ（例：会議の続き）")} disabled={!!running} aria-label={t("メモ")} onKeyDown={(e) => e.key === "Enter" && start()} />
        {!running && quickNames.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("よく使う作業：")}</span>
            {quickNames.map((n) => (
              <button key={n} className={BTN2} onClick={() => { setTaskName(n); setTaskProject(entries.find((e) => e.name === n)?.project ?? ""); setTaskMemo(entries.find((e) => e.name === n)?.memo ?? ""); }}>{n}</button>
            ))}
          </div>
        )}
        <label className="flex flex-wrap items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          {t("1日の目標（分）")}
          <input
            className={`${IN} w-24`} type="number" min={0} value={goalMin || ""}
            placeholder={t("なし")}
            onChange={(e) => setGoalMin(Math.max(0, parseInt(e.target.value) || 0))}
            aria-label={t("1日の目標（分）")}
          />
          {goalMin > 0 && <span>{fmtMin(goalMin)}</span>}
        </label>
        <div className="flex flex-wrap items-center gap-2">
          {[60, 120, 180, 240, 300].map((m) => (
            <button key={m} className={goalMin === m ? BTN : BTN2} onClick={() => setGoalMin(m)} aria-pressed={goalMin === m}>{fmtMin(m)}</button>
          ))}
          {goalMin > 0 && <button className={BTN2} onClick={() => setGoalMin(0)}>{t("なし")}</button>}
        </div>
        <label className="flex flex-wrap items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          {t("1週間の目標（分）")}
          <input
            className={`${IN} w-24`} type="number" min={0} value={weekGoalMin || ""}
            placeholder={t("なし")}
            onChange={(e) => setWeekGoalMin(Math.max(0, parseInt(e.target.value) || 0))}
            aria-label={t("1週間の目標（分）")}
          />
          {weekGoalMin > 0 && <span>{fmtMin(weekGoalMin)}</span>}
        </label>
        <div className="flex flex-wrap items-center gap-2">
          {[300, 600, 900, 1200, 1500].map((m) => (
            <button key={m} className={weekGoalMin === m ? BTN : BTN2} onClick={() => setWeekGoalMin(m)} aria-pressed={weekGoalMin === m}>{fmtMin(m)}</button>
          ))}
          {weekGoalMin > 0 && <button className={BTN2} onClick={() => setWeekGoalMin(0)}>{t("なし")}</button>}
        </div>
      </div>

      {running && (
        <div className="rounded-xl bg-sky-500/15 px-3 py-2 text-center">
          <span className="font-semibold">{running.name}</span>
          {running.project && <span className="ml-2 rounded bg-slate-700 px-1.5 py-0.5 text-[11px] text-slate-200">{running.project}</span>}
          {running.memo && <span className="ml-2 text-sm text-slate-500 dark:text-slate-400"><LucideGlyph name="notebook-pen" size={12} /> {running.memo}</span>}
          　<span className="font-mono text-2xl">{fmtClock(elapsedMs(running, now))}</span>
          <span className="ml-2 text-sm text-slate-500 dark:text-slate-400">（{fmtMin(elapsedMs(running, now) / 60000)}）</span>
          {isPaused && <span className="ml-2 text-sm text-amber-300">{t("一時停止中")}</span>}
          <span className="ml-2 inline-flex gap-1 align-middle">
            <button className={BTN2} onClick={() => adjustRunning(-5)} disabled={elapsedMs(running, now) < 60000} aria-label={t("分数")}>−5分</button>
            <button className={BTN2} onClick={() => adjustRunning(5)} aria-label={t("分数")}>＋5分</button>
          </span>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <input className={`${IN} min-w-32 flex-1`} value={running.name} onChange={(e) => setRunning({ ...running, name: e.target.value })} placeholder={t("作業名")} aria-label={t("作業名")} />
            <input className={`${IN} w-36`} value={running.project ?? ""} onChange={(e) => setRunning({ ...running, project: e.target.value })} placeholder={t("プロジェクト（任意）")} list="worklog-projects" aria-label={t("プロジェクト")} />
            <input className={`${IN} min-w-32 flex-1`} value={running.memo ?? ""} onChange={(e) => setRunning({ ...running, memo: e.target.value })} placeholder={t("メモ")} aria-label={t("メモ")} />
          </div>
        </div>
      )}

      <div className={`${CARD} flex flex-col gap-1`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex-1 text-sm font-semibold">{daysRange === 7 ? t("直近7日間") : t("直近{count}日間", { count: daysRange })}</span>
          <span className="text-sm font-semibold">{fmtMin(periodTotal)}</span>
          <span className="text-sm text-slate-500 dark:text-slate-400">{periodCount}{t("件")}／{t("1日平均")} {fmtMin(periodTotal / daysRange)}</span>
          {[7, 14, 30].map((n) => (
            <button key={n} className={daysRange === n ? BTN : BTN2} onClick={() => setDaysRange(n)} aria-pressed={daysRange === n}>{n}{t("日")}</button>
          ))}
          <button className={BTN2} onClick={() => void copyWeek()}>{t("結果をコピー")}</button>
          <button className={BTN2} onClick={downloadWeek}>{t("結果をダウンロード")}</button>
          {copied && <span className="text-sm text-emerald-300">{copied}</span>}
        </div>
        {days.map((d) => (
          <button
            key={d.date}
            className={`flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-left text-sm ${dateFilter === d.date ? "bg-sky-500/20 ring-1 ring-sky-400" : "hover:bg-slate-200/60 dark:hover:bg-slate-700/60"}`}
            onClick={() => setDateFilter(dateFilter === d.date ? "" : d.date)}
            aria-pressed={dateFilter === d.date}
            title={t("日付")}
          >
            <span className="w-24 text-slate-500 dark:text-slate-400">{d.date.slice(5)}（{WEEKDAY_LABELS[new Date(d.date + "T00:00:00").getDay()]}）</span>
            <div className="h-3 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-slate-900"><div className="h-full bg-sky-500" style={{ width: `${Math.min(100, (d.total / Math.max(60, ...days.map((x) => x.total))) * 100)}%` }} /></div>
            <span className="w-16 text-right text-xs text-slate-500 dark:text-slate-400">{d.count}{t("件")}</span>
            <span className="w-24 text-right">{fmtMin(d.total)}</span>
          </button>
        ))}
      </div>

      {projectTotals.length > 0 && (
        <div className={`${CARD} flex flex-col gap-1`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex-1 text-sm font-semibold">{t("プロジェクト別集計")}</span>
            <button className={BTN2} onClick={() => void copyProjectTotals()}>{t("結果をコピー")}</button>
            <button className={BTN2} onClick={downloadProjectTotals}>{t("結果をダウンロード")}</button>
            {copied && <span className="text-sm text-emerald-300">{copied}</span>}
          </div>
          {projectTotals.map((p) => (
            <button
              key={p.name}
              className={`flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-left text-sm ${projFilter === p.name ? "bg-violet-500/20 ring-1 ring-violet-400" : "hover:bg-slate-200/60 dark:hover:bg-slate-700/60"}`}
              onClick={() => setProjFilter(projFilter === p.name ? "all" : p.name)}
              aria-pressed={projFilter === p.name}
              title={t("プロジェクト")}
            >
              <span className="w-28 truncate text-slate-600 dark:text-slate-300">{p.name}</span>
              <div className="h-3 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-slate-900"><div className="h-full bg-violet-500" style={{ width: `${Math.min(100, (p.total / maxProj) * 100)}%` }} /></div>
              <span className="w-16 text-right text-xs text-slate-500 dark:text-slate-400">{p.count}{t("件")}</span>
              <span className="w-24 text-right">{fmtMin(p.total)}</span>
            </button>
          ))}
        </div>
      )}

      {allTaskTotals.length > 0 && (
        <div className={`${CARD} flex flex-col gap-1`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex-1 text-sm font-semibold">{t("作業名")}</span>
            <button className={BTN2} onClick={() => void copyTaskTotals()}>{t("結果をコピー")}</button>
            <button className={BTN2} onClick={downloadTaskTotals}>{t("結果をダウンロード")}</button>
            {copied && <span className="text-sm text-emerald-300">{copied}</span>}
          </div>
          {displayedTaskTotals.map((x) => (
            <button
              key={x.name}
              className={`flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-left text-sm ${query.trim() === x.name ? "bg-sky-500/20 ring-1 ring-sky-400" : "hover:bg-slate-200/60 dark:hover:bg-slate-700/60"}`}
              onClick={() => setQuery(query.trim() === x.name ? "" : x.name)}
              aria-pressed={query.trim() === x.name}
              title={t("作業名")}
            >
              <span className="w-28 truncate text-slate-600 dark:text-slate-300">{x.name}</span>
              <div className="h-3 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-slate-900"><div className="h-full bg-sky-500" style={{ width: `${Math.min(100, (x.total / maxTask) * 100)}%` }} /></div>
              <span className="w-16 text-right text-xs text-slate-500 dark:text-slate-400">{x.count}{t("件")}</span>
              <span className="w-24 text-right">{fmtMin(x.total)}</span>
            </button>
          ))}
          {allTaskTotals.length > 10 && (
            <button className={BTN2} onClick={() => setShowAllTasks((v) => !v)}>
              {showAllTasks ? t("10件だけ表示") : t("すべて表示（{count}件）", { count: allTaskTotals.length })}
            </button>
          )}
        </div>
      )}

      {monthTotals.length > 0 && (
        <div className={`${CARD} flex flex-col gap-1`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex-1 text-sm font-semibold">{t("月別集計")}</span>
            <button className={BTN2} onClick={() => void copyMonthTotals()}>{t("結果をコピー")}</button>
            <button className={BTN2} onClick={downloadMonthTotals}>{t("結果をダウンロード")}</button>
            <button className={BTN2} onClick={downloadMonthTotalsCsv}>{t("CSVダウンロード")}</button>
            {copied && <span className="text-sm text-emerald-300">{copied}</span>}
          </div>
          {monthTotals.map((x) => (
            <button
              key={x.month}
              className={`flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-left text-sm ${monthFilter === x.month ? "bg-teal-500/20 ring-1 ring-teal-400" : "hover:bg-slate-200/60 dark:hover:bg-slate-700/60"}`}
              onClick={() => setMonthFilter(monthFilter === x.month ? "" : x.month)}
              aria-pressed={monthFilter === x.month}
              title={t("月別集計")}
            >
              <span className="w-20 shrink-0 text-slate-600 dark:text-slate-300">{x.month}</span>
              <div className="h-3 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-slate-900"><div className="h-full bg-teal-500" style={{ width: `${Math.min(100, (x.total / maxMonthTotal) * 100)}%` }} /></div>
              <span className="w-16 text-right text-xs text-slate-500 dark:text-slate-400">{x.days}{t("日")}</span>
              <span className="w-16 text-right text-xs text-slate-500 dark:text-slate-400">{x.count}{t("件")}</span>
              <span className="w-24 text-right">{fmtMin(x.total)}</span>
            </button>
          ))}
        </div>
      )}

      {weekdayTotals.length > 0 && (
        <div className={`${CARD} flex flex-col gap-1`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex-1 text-sm font-semibold">{t("曜日別集計")}</span>
            <button className={BTN2} onClick={() => void copyWeekdayTotals()}>{t("結果をコピー")}</button>
            <button className={BTN2} onClick={downloadWeekdayTotals}>{t("結果をダウンロード")}</button>
            <button className={BTN2} onClick={downloadWeekdayTotalsCsv}>{t("CSVダウンロード")}</button>
            {copied && <span className="text-sm text-emerald-300">{copied}</span>}
          </div>
          {weekdayTotals.map((x) => (
            <button
              key={x.wd}
              className={`flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-left text-sm ${weekdayFilter === x.wd ? "bg-orange-500/20 ring-1 ring-orange-400" : "hover:bg-slate-200/60 dark:hover:bg-slate-700/60"}`}
              onClick={() => setWeekdayFilter(weekdayFilter === x.wd ? null : x.wd)}
              aria-pressed={weekdayFilter === x.wd}
              title={t("曜日別集計")}
            >
              <span className="w-8 shrink-0 text-slate-600 dark:text-slate-300">{x.label}</span>
              <div className="h-3 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-slate-900"><div className="h-full bg-orange-500" style={{ width: `${Math.min(100, (x.total / maxWeekdayTotal) * 100)}%` }} /></div>
              <span className="w-16 text-right text-xs text-slate-500 dark:text-slate-400">{x.count}{t("件")}</span>
              <span className="w-24 text-right">{fmtMin(x.total)}</span>
            </button>
          ))}
        </div>
      )}

      <div className={`${CARD} flex flex-col gap-2`}>
        <div className="flex flex-wrap gap-2">
          <input className={`${IN} min-w-32 flex-1`} value={manualName} onChange={(e) => handleManualNameInput(e.target.value)} placeholder={t("手入力：作業名")} onKeyDown={(e) => e.key === "Enter" && addManual()} list="worklog-manual-names" aria-label={t("作業名")} />
          <datalist id="worklog-manual-names">
            {manualNameSuggestions.map((n) => <option key={n} value={n} />)}
          </datalist>
          <input className={`${IN} w-24`} type="number" min={1} value={manualMin} onChange={(e) => setManualMin(e.target.value)} aria-label={t("分数")} />
          <input className={`${IN} w-40`} type="date" value={manualDate} onChange={(e) => setManualDate(e.target.value)} aria-label={t("日付")} />
          <input className={`${IN} w-36`} value={manualProject} onChange={(e) => setManualProject(e.target.value)} placeholder={t("プロジェクト（任意）")} list="worklog-projects" aria-label={t("プロジェクト")} />
          <button className={BTN2} onClick={addManual}>{t("追加")}</button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[15, 30, 45, 60, 90, 120].map((m) => (
            <button key={m} className={manualMin === String(m) ? BTN : BTN2} onClick={() => setManualMin(String(m))} aria-pressed={manualMin === String(m)}>{fmtMin(m)}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>{t("日付")}:</span>
          <button className={manualDate === today ? BTN : BTN2} onClick={() => setManualDate(today)} aria-pressed={manualDate === today}>{t("今日")}</button>
          <button className={manualDate === dateStrOf(1) ? BTN : BTN2} onClick={() => setManualDate(dateStrOf(1))} aria-pressed={manualDate === dateStrOf(1)}>{t("昨日")}</button>
        </div>
        <input className={IN} value={manualMemo} onChange={(e) => setManualMemo(e.target.value)} placeholder={t("メモ（例：会議の続き）")} aria-label={t("メモ")} onKeyDown={(e) => e.key === "Enter" && addManual()} />
        <div className="flex flex-wrap items-center gap-2">
          <button className={BTN2} onClick={() => void copyCsv()}>{t("CSVコピー")}</button>
          <button className={BTN2} onClick={downloadCsv}>{t("CSVダウンロード")}</button>
          <label className={`${BTN2} cursor-pointer`}>
            {t("CSVインポート")}
            <input type="file" accept=".csv,text/csv" className="hidden" aria-label={t("CSVインポート")} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importCsv(f); }} />
          </label>
          <button className={BTN2} onClick={() => void copySummary()} disabled={entries.length === 0}>{t("結果をコピー")}</button>
          <button className={BTN2} onClick={downloadSummary} disabled={entries.length === 0}>{t("結果をダウンロード")}</button>
          {isFiltering && <span className="text-sm text-slate-500 dark:text-slate-400">{visibleEntries.length}{t("件")}</span>}
          {copied && <span className="text-sm text-emerald-300">{copied}</span>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input className={`${IN} min-w-28 flex-1`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("作業名・メモで検索")} aria-label={t("検索")} onKeyDown={(e) => { if (e.key === "Escape" && query) { e.preventDefault(); setQuery(""); } }} />
        {query && <button className={BTN2} onClick={() => setQuery("")} aria-label={t("検索")}><LucideGlyph name="x" size={13} /></button>}
        <select className={SEL} value={projFilter} onChange={(e) => setProjFilter(e.target.value)} aria-label={t("プロジェクト")}>
          <option value="all">{t("すべてのプロジェクト")}</option>
          <option value="__none">{t("プロジェクトなし")}</option>
          {projects.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        {memoCount > 0 && <button className={memoOnly ? BTN : BTN2} onClick={() => setMemoOnly((v) => !v)} aria-pressed={memoOnly}>{t("メモ")} ({memoCount})</button>}
        {longCount > 0 && <button className={longOnly ? BTN : BTN2} onClick={() => setLongOnly((v) => !v)} aria-pressed={longOnly}>{fmtMin(60)}{t("以上")} ({longCount})</button>}
        {weekCount > 0 && <button className={weekOnly ? BTN : BTN2} onClick={() => setWeekOnly((v) => !v)} aria-pressed={weekOnly}>{t("直近7日間")} ({weekCount})</button>}
        {monthCount > 0 && <button className={monthOnly ? BTN : BTN2} onClick={() => setMonthOnly((v) => !v)} aria-pressed={monthOnly}>{t("今月")} ({monthCount})</button>}
        {todayCount > 0 && <button className={todayOnly ? BTN : BTN2} onClick={() => setTodayOnly((v) => !v)} aria-pressed={todayOnly}>{t("今日")} ({todayCount})</button>}
        {yesterdayCount > 0 && <button className={yesterdayOnly ? BTN : BTN2} onClick={() => setYesterdayOnly((v) => !v)} aria-pressed={yesterdayOnly}>{t("昨日")} ({yesterdayCount})</button>}
        <select className={SEL} value={sortMode} onChange={(e) => setSortMode(e.target.value as typeof sortMode)} aria-label={t("並び替え")}>
          <option value="new">{t("新しい順")}</option>
          <option value="old">{t("古い順")}</option>
          <option value="long">{t("時間が長い順")}</option>
          <option value="short">{t("時間が短い順")}</option>
          <option value="name">{t("名前順")}</option>
        </select>
        <input
          className={`${IN} w-40`}
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          aria-label={t("日付")}
          title={t("日付")}
        />
        {dateFilter && (
          <button className={BTN} onClick={() => setDateFilter("")} aria-pressed="true">
            {dateFilter.slice(5)} <LucideGlyph name="x" size={12} />
          </button>
        )}
        {dateFilter && (
          <>
            <button className={BTN2} onClick={() => setDateFilter(addDaysStr(dateFilter, -1))} aria-label={t("日付")}>−1{t("日")}</button>
            <button className={BTN2} onClick={() => setDateFilter(addDaysStr(dateFilter, 1))} aria-label={t("日付")}>{t("＋1日")}</button>
          </>
        )}
        {isFiltering && (
          <button className={BTN2} onClick={() => { setQuery(""); setProjFilter("all"); setDateFilter(""); setMonthFilter(""); setWeekdayFilter(null); setMemoOnly(false); setLongOnly(false); setWeekOnly(false); setMonthOnly(false); setTodayOnly(false); setYesterdayOnly(false); }}>{t("リセット")}</button>
        )}
        {isFiltering && visibleEntries.length > 0 && (
          <button
            className={BTN2}
            onClick={() => {
              const ids = new Set(visibleEntries.map((e) => e.id));
              setEntries((p) => p.map((e) => ids.has(e.id) ? { ...e, minutes: Math.max(1, e.minutes - 15) } : e));
            }}
          >
            −15分 ({visibleEntries.length})
          </button>
        )}
        {isFiltering && visibleEntries.length > 0 && (
          <button
            className={BTN2}
            onClick={() => {
              const ids = new Set(visibleEntries.map((e) => e.id));
              setEntries((p) => p.map((e) => ids.has(e.id) ? { ...e, minutes: e.minutes + 15 } : e));
            }}
          >
            ＋15分 ({visibleEntries.length})
          </button>
        )}
        {isFiltering && visibleEntries.length > 0 && (
          <button className={BTN2} onClick={() => void copyVisibleEntries()}>
            {t("結果をコピー")} ({visibleEntries.length})
          </button>
        )}
        {isFiltering && visibleEntries.length > 0 && (
          <button className={BTN2} onClick={downloadVisibleEntries}>
            {t("結果をダウンロード")} ({visibleEntries.length})
          </button>
        )}
        {isFiltering && visibleEntries.length > 0 && (
          <>
            <input
              className={`${IN} w-36`}
              value={bulkProject}
              onChange={(e) => setBulkProject(e.target.value)}
              placeholder={t("プロジェクト（任意）")}
              list="worklog-projects"
              aria-label={t("プロジェクト")}
            />
            <button
              className={BTN2}
              disabled={bulkProject.trim() === ""}
              onClick={() => {
                const ids = new Set(visibleEntries.map((e) => e.id));
                setEntries((p) => p.map((e) => ids.has(e.id) ? { ...e, project: bulkProject.trim() } : e));
                setCopied(t("プロジェクトを設定しました"));
                setBulkProject("");
              }}
            >
              {t("プロジェクトを設定")} ({visibleEntries.length})
            </button>
          </>
        )}
        {isFiltering && visibleEntries.length > 0 && (
          <>
            <input
              className={`${IN} w-36`}
              value={bulkName}
              onChange={(e) => setBulkName(e.target.value)}
              placeholder={t("作業名")}
              aria-label={t("作業名")}
            />
            <button
              className={BTN2}
              disabled={bulkName.trim() === ""}
              onClick={() => {
                const ids = new Set(visibleEntries.map((e) => e.id));
                setEntries((p) => p.map((e) => ids.has(e.id) ? { ...e, name: bulkName.trim() } : e));
                setCopied(t("作業名を設定しました"));
                setBulkName("");
              }}
            >
              {t("作業名を設定")} ({visibleEntries.length})
            </button>
          </>
        )}
        {isFiltering && visibleEntries.length > 0 && (
          <>
            <input
              className={`${IN} w-36`}
              value={bulkMemo}
              onChange={(e) => setBulkMemo(e.target.value)}
              placeholder={t("メモ")}
              aria-label={t("メモ")}
            />
            <button
              className={BTN2}
              disabled={bulkMemo.trim() === ""}
              onClick={() => {
                const ids = new Set(visibleEntries.map((e) => e.id));
                setEntries((p) => p.map((e) => ids.has(e.id) ? { ...e, memo: bulkMemo.trim() } : e));
                setCopied(t("メモを設定しました"));
                setBulkMemo("");
              }}
            >
              {t("メモを設定")} ({visibleEntries.length})
            </button>
          </>
        )}
        {isFiltering && visibleEntries.length > 0 && visibleEntries.some((e) => (e.project ?? "").trim() !== "") && (
          <button
            className={BTN2}
            onClick={() => {
              const ids = new Set(visibleEntries.map((e) => e.id));
              setEntries((p) => p.map((e) => ids.has(e.id) ? { ...e, project: "" } : e));
              setCopied(t("プロジェクトを外しました"));
            }}
          >
            {t("プロジェクトを外す")} ({visibleEntries.length})
          </button>
        )}
        {isFiltering && visibleEntries.length > 0 && (
          <>
            <input
              className={`${IN} w-40`}
              type="date"
              value={bulkDate}
              onChange={(e) => setBulkDate(e.target.value)}
              aria-label={t("日付")}
            />
            <button
              className={BTN2}
              disabled={bulkDate === ""}
              onClick={() => {
                const ids = new Set(visibleEntries.map((e) => e.id));
                setEntries((p) => p.map((e) => ids.has(e.id) ? { ...e, date: bulkDate } : e));
                setCopied(t("日付を設定しました"));
              }}
            >
              {t("日付を設定")} ({visibleEntries.length})
            </button>
            <button
              className={BTN2}
              onClick={() => {
                const ids = new Set(visibleEntries.map((e) => e.id));
                setEntries((p) => p.map((e) => ids.has(e.id) ? { ...e, date: addDaysStr(e.date, -1) } : e));
                setCopied(t("日付を設定しました"));
              }}
            >
              −1{t("日")} ({visibleEntries.length})
            </button>
            <button
              className={BTN2}
              onClick={() => {
                const ids = new Set(visibleEntries.map((e) => e.id));
                setEntries((p) => p.map((e) => ids.has(e.id) ? { ...e, date: addDaysStr(e.date, 1) } : e));
                setCopied(t("日付を設定しました"));
              }}
            >
              {t("＋1日")} ({visibleEntries.length})
            </button>
          </>
        )}
        {isFiltering && visibleEntries.length > 0 && visibleEntries.some((e) => (e.memo ?? "").trim() !== "") && (
          <button
            className={BTN2}
            onClick={() => {
              const ids = new Set(visibleEntries.map((e) => e.id));
              setEntries((p) => p.map((e) => ids.has(e.id) ? { ...e, memo: "" } : e));
              setCopied(t("メモを消しました"));
            }}
          >
            {t("メモを消す")} ({visibleEntries.filter((e) => (e.memo ?? "").trim() !== "").length})
          </button>
        )}
        {isFiltering && visibleEntries.length > 0 && (
          <>
            <input
              className={`${IN} w-24`}
              type="number"
              min={1}
              value={bulkMinutes}
              onChange={(e) => setBulkMinutes(e.target.value)}
              aria-label={t("分数")}
            />
            <button
              className={BTN2}
              disabled={!(parseInt(bulkMinutes) >= 1)}
              onClick={() => {
                const mins = Math.max(1, parseInt(bulkMinutes) || 1);
                const ids = new Set(visibleEntries.map((e) => e.id));
                setEntries((p) => p.map((e) => ids.has(e.id) ? { ...e, minutes: mins } : e));
                setCopied(t("分数を設定しました"));
              }}
            >
              {t("分数を設定")} ({visibleEntries.length})
            </button>
          </>
        )}
        {isFiltering && visibleEntries.length > 0 && (
          <button
            className={BTN2}
            onClick={() => {
              const base = Date.now();
              const copies = visibleEntries.map((e, idx) => ({ ...e, id: base + idx + 1, date: today }));
              setEntries((p) => [...copies, ...p]);
            }}
          >
            {t("複製")} ({visibleEntries.length})
          </button>
        )}
        {isFiltering && visibleEntries.length > 0 && (
          <button
            className={BTN2}
            onClick={() => {
              const ids = new Set(visibleEntries.map((e) => e.id));
              setEntries((p) => p.filter((e) => !ids.has(e.id)));
              setEditId(null);
            }}
          >
            {t("履歴を消す")} ({visibleEntries.length})
          </button>
        )}
        {dupExtraCount > 0 && (
          <button className={BTN2} onClick={mergeDuplicates}>{t("重複をまとめる")} ({dupExtraCount})</button>
        )}
        <span className="text-sm text-slate-500 dark:text-slate-400">{visibleEntries.length}{t("件")}</span>
        {isFiltering && (
          <span className="text-sm text-slate-500 dark:text-slate-400">{fmtMin(visibleTotal)}</span>
        )}
        {visibleEntries.length > 30 && (
          <button className={BTN2} onClick={() => setShowAll((v) => !v)}>
            {showAll ? t("30件だけ表示") : t("すべて表示（{count}件）", { count: visibleEntries.length })}
          </button>
        )}
      </div>

      <div className="flex flex-col gap-1">
        {lastDeletedEntry && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 px-3 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate">{lastDeletedEntry.name}（{fmtMin(lastDeletedEntry.minutes)}）</span>
            <button className={BTN2} onClick={() => { setEntries((p) => [...p, lastDeletedEntry]); setLastDeletedEntry(null); }}>{<I18nText jp={"元に戻す"} />}</button>
            <button className="text-rose-400" aria-label={t("{name}を削除", { name: lastDeletedEntry.name })} onClick={() => setLastDeletedEntry(null)}><LucideGlyph name="x" size={13} /></button>
          </div>
        )}
        {shownEntries.map((e) => (
          <div key={e.id} className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 px-3 py-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-500 dark:text-slate-400">{e.date.slice(5)}（{WEEKDAY_LABELS[new Date(e.date + "T00:00:00").getDay()]}）</span>
              <span className="flex-1">
                {e.name}
                {e.project && <button className={`ml-2 rounded bg-slate-700 px-1.5 py-0.5 text-[11px] text-slate-200 ${projFilter === e.project ? "ring-1 ring-violet-400" : ""}`} onClick={() => setProjFilter(projFilter === e.project ? "all" : (e.project ?? "all"))} aria-pressed={projFilter === e.project} title={t("プロジェクト")}>{e.project}</button>}
                {e.memo && <span className="ml-2 text-xs text-slate-500 dark:text-slate-400"><LucideGlyph name="notebook-pen" size={11} /> {e.memo}</span>}
              </span>
              <button className={BTN2} onClick={() => adjustMinutes(e, -15)} disabled={e.minutes <= 1} aria-label={t("分数")}>−15分</button>
              <span>{fmtMin(e.minutes)}</span>
              <button className={BTN2} onClick={() => adjustMinutes(e, 15)} aria-label={t("分数")}>＋15分</button>
              <button className={BTN2} onClick={() => restartEntry(e)} disabled={!!running}>{<I18nText jp={"開始"} />}</button>
              <button className={BTN2} onClick={() => setEntries((p) => p.map((x) => x.id === e.id ? { ...x, date: addDaysStr(x.date, -1) } : x))} aria-label={t("日付")}>−1{t("日")}</button>
              <button className={BTN2} onClick={() => setEntries((p) => p.map((x) => x.id === e.id ? { ...x, date: addDaysStr(x.date, 1) } : x))} aria-label={t("日付")}>{t("＋1日")}</button>
              {e.date !== today && <button className={BTN2} onClick={() => setEntries((p) => p.map((x) => x.id === e.id ? { ...x, date: today } : x))} title={t("日付")}>{t("今日")}</button>}
              <button className={BTN2} onClick={() => startEdit(e)}>{t("編集")}</button>
              <button className={BTN2} onClick={() => duplicateEntry(e)}>{t("複製")}</button>
              <button className="text-rose-400" aria-label={t("{name}を削除", { name: e.name })} onClick={() => { setLastDeletedEntry(e); if (editId === e.id) setEditId(null); setEntries((p) => p.filter((x) => x.id !== e.id)); }}><LucideGlyph name="x" size={13} /></button>
            </div>
            {editId === e.id && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/50 p-2" onKeyDown={(ev) => { if (ev.key === "Enter") saveEdit(); if (ev.key === "Escape") setEditId(null); }}>
                <input className={`${IN} min-w-24 flex-1`} value={eName} onChange={(e) => setEName(e.target.value)} aria-label={t("作業名")} />
                <input className={`${IN} w-24`} type="number" min={1} value={eMin} onChange={(e) => setEMin(e.target.value)} aria-label={t("分数")} />
                {[15, 30, 45, 60, 90, 120].map((m) => (
                  <button key={m} className={eMin === String(m) ? BTN : BTN2} onClick={() => setEMin(String(m))} aria-pressed={eMin === String(m)}>{fmtMin(m)}</button>
                ))}
                <input className={`${IN} w-40`} type="date" value={eDate} onChange={(e) => setEDate(e.target.value)} aria-label={t("日付")} />
                <button className={eDate === today ? BTN : BTN2} onClick={() => setEDate(today)} aria-pressed={eDate === today}>{t("今日")}</button>
                <button className={eDate === dateStrOf(1) ? BTN : BTN2} onClick={() => setEDate(dateStrOf(1))} aria-pressed={eDate === dateStrOf(1)}>{t("昨日")}</button>
                <input className={`${IN} w-36`} value={eProject} onChange={(e) => setEProject(e.target.value)} placeholder={t("プロジェクト（任意）")} list="worklog-projects" aria-label={t("プロジェクト")} />
                <input className={`${IN} min-w-24 flex-1`} value={eMemo} onChange={(e) => setEMemo(e.target.value)} placeholder={t("メモ")} aria-label={t("メモ")} />
                <button className={BTN} onClick={saveEdit}>{t("保存")}</button>
                <button className={BTN2} onClick={() => setEditId(null)}>{t("キャンセル")}</button>
              </div>
            )}
          </div>
        ))}
        {entries.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("まだ記録がありません。")}</p>}
        {entries.length > 0 && visibleEntries.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う記録がありません。")}</p>}
      </div>
    </div>
  );
}
