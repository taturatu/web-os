import { useEffect, useMemo, useRef, useState } from "react";
import { shellThemeOf, useLocalStorage, useOsSettings } from "../lib/settings";
import { useChromebookMode } from "../lib/chromebookMode";
import { SHOW_CALENDAR_DATE_EVENT, takePendingCalendarDate } from "../lib/contentIntent";
import {
  GnomeCalDress,
  GoogleCalDress,
  IosCalDress,
  IpadCalDress,
  MacCalDress,
  WinCalDress,
  type CalendarModel,
} from "./CalendarDress";

import { t } from "../lib/i18n";
import "./i18n/CalendarApp";
/**
 * Calendar: Japanese national holidays (rule-based), per-day memos,
 * and (B04) recurring memos, memo search/edit, month & week lists,
 * a holiday list, week-start toggle and adjacent-month filler days.
 * Keyboard: arrows move the selected day (left/right ±1, up/down ±7),
 * PageUp/PageDown move a month, "t" jumps back to today (ignored while
 * typing in a form field). The month list also expands recurring
 * rules into their occurrences for the viewed month.
 * Memos stay on webos.calendar.v1; recurring rules and the week
 * start live in new keys so existing data is untouched.
 */

const WEEK_RAW = ["日", "月", "火", "水", "木", "金", "土"];

function keyOf(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
function parseKey(k: string): { y: number; m: number; d: number } {
  const [y, m, d] = k.split("-").map(Number);
  return { y, m: m - 1, d };
}

/* ---------------- Japanese holidays ---------------- */

function nthMonday(y: number, m: number, n: number): number {
  const first = new Date(y, m, 1).getDay();
  const firstMonday = ((8 - first) % 7) + 1;
  return firstMonday + (n - 1) * 7;
}

function equinoxDay(y: number, spring: boolean): number {
  const tt = y - 1980;
  const base = spring ? 20.8431 : 23.2488;
  return Math.floor(base + 0.242194 * tt) - Math.floor(tt / 4);
}

/** Map of "YYYY-MM-DD" -> holiday name (raw JP; translated at display). */
function holidaysOfYear(y: number): Map<string, string> {
  const map = new Map<string, string>();
  const add = (m: number, d: number, name: string) => map.set(keyOf(y, m, d), name);
  add(0, 1, "元日");
  add(0, nthMonday(y, 0, 2), "成人の日");
  add(1, 11, "建国記念の日");
  add(1, 23, "天皇誕生日");
  add(2, equinoxDay(y, true), "春分の日");
  add(3, 29, "昭和の日");
  add(4, 3, "憲法記念日");
  add(4, 4, "みどりの日");
  add(4, 5, "こどもの日");
  add(6, nthMonday(y, 6, 3), "海の日");
  add(7, 11, "山の日");
  add(8, nthMonday(y, 8, 3), "敬老の日");
  add(8, equinoxDay(y, false), "秋分の日");
  add(9, nthMonday(y, 9, 2), "スポーツの日");
  add(10, 3, "文化の日");
  add(10, 23, "勤労感謝の日");

  const baseKeys = [...map.keys()].sort();
  for (const k of baseKeys) {
    const [yy, mm, dd] = k.split("-").map(Number);
    const date = new Date(yy, mm - 1, dd);
    if (date.getDay() !== 0) continue;
    const next = new Date(date);
    do {
      next.setDate(next.getDate() + 1);
    } while (map.has(keyOf(next.getFullYear(), next.getMonth(), next.getDate())));
    map.set(keyOf(next.getFullYear(), next.getMonth(), next.getDate()), "振替休日");
  }
  for (let m = 0; m < 12; m++) {
    const days = new Date(y, m + 1, 0).getDate();
    for (let d = 2; d < days; d++) {
      const k = keyOf(y, m, d);
      if (map.has(k)) continue;
      const dow = new Date(y, m, d).getDay();
      if (dow === 0 || dow === 6) continue;
      if (map.has(keyOf(y, m, d - 1)) && map.has(keyOf(y, m, d + 1))) {
        map.set(k, "国民の休日");
      }
    }
  }
  return map;
}

/* ---------------- memos ---------------- */

type MemoItem = { time: string; text: string };
type MemoMap = Record<string, MemoItem[]>;
type RecurRule = { id: number; kind: "weekly" | "monthly"; weekday: number; day: number; time: string; text: string };

function normalizeMemos(raw: Record<string, unknown>): MemoMap {
  const out: MemoMap = {};
  for (const [k, v] of Object.entries(raw ?? {})) {
    if (typeof v === "string") {
      if (v.trim()) out[k] = [{ time: "", text: v }];
    } else if (Array.isArray(v)) {
      out[k] = v
        .filter((x): x is MemoItem => !!x && typeof (x as MemoItem).text === "string")
        .map((x) => ({ time: typeof x.time === "string" ? x.time : "", text: x.text }));
    }
  }
  return out;
}

export default function CalendarApp() {
  const today = new Date();
  const todayKey = keyOf(today.getFullYear(), today.getMonth(), today.getDate());
  const [view, setView] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [selected, setSelected] = useState(todayKey);
  const [rawMemos, setRawMemos] = useLocalStorage<Record<string, unknown>>("webos.calendar.v1", {});
  const memos = useMemo(() => normalizeMemos(rawMemos), [rawMemos]);
  const [rules, setRules] = useLocalStorage<RecurRule[]>("webos.calendar.recurring.v1", []);
  const [weekStart, setWeekStart] = useLocalStorage<number>("webos.calendar.weekstart", 0);
  const [draftTime, setDraftTime] = useState("");
  const [draftText, setDraftText] = useState("");
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [recurKind, setRecurKind] = useState<"weekly" | "monthly">("weekly");
  const [copied, setCopied] = useState("");

  const holidays = useMemo(() => holidaysOfYear(view.y), [view.y]);
  const holidaysPrev = useMemo(() => holidaysOfYear(view.y - 1), [view.y]);
  const holidaysNext = useMemo(() => holidaysOfYear(view.y + 1), [view.y]);
  const holidayOf = (k: string) => {
    const { y } = parseKey(k);
    return (y === view.y ? holidays : y === view.y - 1 ? holidaysPrev : holidaysNext).get(k);
  };

  const recurringFor = (k: string): RecurRule[] => {
    const { y, m, d } = parseKey(k);
    const dow = new Date(y, m, d).getDay();
    return rules.filter((r) => (r.kind === "weekly" && r.weekday === dow) || (r.kind === "monthly" && r.day === d));
  };
  const hasAny = (k: string) => (memos[k]?.length ?? 0) > 0 || recurringFor(k).length > 0;

  const cells = useMemo(() => {
    const first = new Date(view.y, view.m, 1);
    const lead = (first.getDay() - weekStart + 7) % 7;
    const days = new Date(view.y, view.m + 1, 0).getDate();
    const prevDays = new Date(view.y, view.m, 0).getDate();
    const arr: { key: string; d: number; inMonth: boolean }[] = [];
    for (let i = lead - 1; i >= 0; i--) {
      const dt = new Date(view.y, view.m - 1, prevDays - i);
      arr.push({ key: keyOf(dt.getFullYear(), dt.getMonth(), dt.getDate()), d: prevDays - i, inMonth: false });
    }
    for (let d = 1; d <= days; d++) arr.push({ key: keyOf(view.y, view.m, d), d, inMonth: true });
    while (arr.length % 7 !== 0) {
      const dt = new Date(view.y, view.m + 1, arr.length - lead - days + 1);
      arr.push({ key: keyOf(dt.getFullYear(), dt.getMonth(), dt.getDate()), d: dt.getDate(), inMonth: false });
    }
    return arr;
  }, [view, weekStart]);

  const touchX = useRef<number | null>(null);

  const move = (delta: number) => {
    setView((v) => {
      const d = new Date(v.y, v.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  };
  const jumpTo = (k: string) => {
    const { y, m } = parseKey(k);
    setView({ y, m });
    setSelected(k);
  };

  /* Spotlight event jump (2026-12-18, A-3): when a search result
   * names a day, show it — pending value for a fresh mount,
   * event for an already-open calendar. */
  useEffect(() => {
    const pending = takePendingCalendarDate();
    if (pending) jumpTo(pending);
    const onEvt = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      if (key) jumpTo(key);
    };
    window.addEventListener(SHOW_CALENDAR_DATE_EVENT, onEvt);
    return () => window.removeEventListener(SHOW_CALENDAR_DATE_EVENT, onEvt);
    // jumpTo closes over stable state setters and module helpers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Keyboard navigation for the month view. Form fields keep their
   * native key behaviour (time input, selects, text entry), and any
   * modifier combo is left to the browser / OS. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el?.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const shiftDay = (days: number) => {
        const { y, m, d } = parseKey(selected);
        const dt = new Date(y, m, d + days);
        jumpTo(keyOf(dt.getFullYear(), dt.getMonth(), dt.getDate()));
      };
      switch (e.key) {
        case "ArrowLeft":
          e.preventDefault();
          shiftDay(-1);
          break;
        case "ArrowRight":
          e.preventDefault();
          shiftDay(1);
          break;
        case "ArrowUp":
          e.preventDefault();
          shiftDay(-7);
          break;
        case "ArrowDown":
          e.preventDefault();
          shiftDay(7);
          break;
        case "PageUp":
          e.preventDefault();
          move(-1);
          break;
        case "PageDown":
          e.preventDefault();
          move(1);
          break;
        case "t":
        case "T":
          jumpTo(todayKey);
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, todayKey]);

  const setDayMemos = (day: string, items: MemoItem[]) => {
    setRawMemos((m) => {
      const next = { ...(m as Record<string, unknown>), [day]: items };
      if (items.length === 0) delete next[day];
      return next;
    });
  };

  const addMemo = () => {
    const text = draftText.trim();
    if (!text) return;
    const cur = memos[selected] ?? [];
    let items: MemoItem[];
    if (editIdx !== null && cur[editIdx]) {
      items = cur.map((it, i) => (i === editIdx ? { time: draftTime, text } : it));
    } else {
      items = [...cur, { time: draftTime, text }];
    }
    items.sort((a, b) => ((a.time || "99") < (b.time || "99") ? -1 : 1));
    setDayMemos(selected, items);
    setDraftText("");
    setDraftTime("");
    setEditIdx(null);
  };

  const removeMemo = (idx: number) => {
    setDayMemos(selected, (memos[selected] ?? []).filter((_, i) => i !== idx));
    if (editIdx === idx) setEditIdx(null);
  };

  const copyDayTo = (dest: string) => {
    const items = memos[selected] ?? [];
    if (!items.length || !dest || dest === selected) return;
    setDayMemos(dest, [...(memos[dest] ?? []), ...items]);
    setCopied(t("コピーしました"));
  };
  const [copyDest, setCopyDest] = useState("");

  const addRule = () => {
    const text = draftText.trim();
    if (!text) return;
    const { y, m, d } = parseKey(selected);
    const dow = new Date(y, m, d).getDay();
    setRules((p) => [...p, { id: Date.now(), kind: recurKind, weekday: dow, day: d, time: draftTime, text }]);
    setDraftText("");
    setDraftTime("");
  };

  const searchResults = useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    const out: { key: string; item: MemoItem }[] = [];
    for (const [k, items] of Object.entries(memos)) {
      for (const item of items) if (item.text.includes(q)) out.push({ key: k, item });
    }
    return out.sort((a, b) => a.key.localeCompare(b.key)).slice(0, 30);
  }, [query, memos]);

  const monthMemos = useMemo(() => {
    const prefix = `${view.y}-${String(view.m + 1).padStart(2, "0")}`;
    const out: { key: string; item: MemoItem }[] = [];
    for (const [k, items] of Object.entries(memos)) {
      if (k.startsWith(prefix)) for (const item of items) out.push({ key: k, item });
    }
    // Expand recurring rules into this month's occurrences so the
    // month list (and its copy) matches what the week list shows.
    const daysInMonth = new Date(view.y, view.m + 1, 0).getDate();
    for (let d = 1; d <= daysInMonth; d++) {
      const k = keyOf(view.y, view.m, d);
      for (const r of recurringFor(k)) out.push({ key: k, item: { time: r.time, text: r.text } });
    }
    return out.sort((a, b) => a.key.localeCompare(b.key) || (a.item.time || "99").localeCompare(b.item.time || "99"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memos, view, rules]);

  const weekMemos = useMemo(() => {
    const { y, m, d } = parseKey(selected);
    const base = new Date(y, m, d);
    const start = new Date(base);
    start.setDate(base.getDate() - ((base.getDay() - weekStart + 7) % 7));
    const out: { key: string; items: MemoItem[]; rules: RecurRule[] }[] = [];
    for (let i = 0; i < 7; i++) {
      const dt = new Date(start);
      dt.setDate(start.getDate() + i);
      const k = keyOf(dt.getFullYear(), dt.getMonth(), dt.getDate());
      out.push({ key: k, items: memos[k] ?? [], rules: recurringFor(k) });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, memos, rules, weekStart]);

  const selectedHoliday = holidayOf(selected);
  const dayMemos = memos[selected] ?? [];
  const dayRules = recurringFor(selected);
  const weekLabels = [...WEEK_RAW.slice(weekStart), ...WEEK_RAW.slice(0, weekStart)];

  const copyMonth = () => {
    const text = monthMemos.map(({ key, item }) => `${key}${item.time ? ` ${item.time}` : ""} ${item.text}`).join("\n");
    try { void navigator.clipboard.writeText(text); setCopied(t("コピーしました")); } catch { setCopied(t("コピーに失敗しました")); }
  };

  /* ---------- per-OS calendar dresses (2026-12-09) ----------
   * All data and behaviour stays here; apps/CalendarDress.tsx
   * only presents it in each shell theme's real Calendar layout. */
  const osSettings = useOsSettings();
  const theme = shellThemeOf(osSettings);
  const cbMode = useChromebookMode();

  const model: CalendarModel = {
    view,
    todayKey,
    today,
    selected,
    cells,
    weekLabels,
    weekStart,
    onMove: move,
    onSetViewY: (y) => setView((v) => ({ ...v, y })),
    onSetViewM: (m) => setView((v) => ({ ...v, m })),
    onJumpTo: jumpTo,
    onSelectCell: (c) => {
      if (!c.inMonth) {
        const { y, m } = parseKey(c.key);
        setView({ y, m });
      }
      setSelected(c.key);
    },
    onToggleWeekStart: () => setWeekStart((w) => (w === 0 ? 1 : 0)),
    holidayOf,
    marks: (k) => ({ memo: (memos[k]?.length ?? 0) > 0, rule: recurringFor(k).length > 0 }),
    dayMemos,
    dayRules,
    selectedHoliday,
    draftTime,
    onSetDraftTime: setDraftTime,
    draftText,
    onSetDraftText: setDraftText,
    editIdx,
    onAddMemo: addMemo,
    onRemoveMemo: removeMemo,
    onStartEdit: (i) => {
      const item = (memos[selected] ?? [])[i];
      if (!item) return;
      setEditIdx(i);
      setDraftTime(item.time);
      setDraftText(item.text);
    },
    onCancelEdit: () => {
      setEditIdx(null);
      setDraftText("");
      setDraftTime("");
    },
    recurKind,
    onSetRecurKind: setRecurKind,
    onAddRule: addRule,
    onRemoveRule: (id) => setRules((p) => p.filter((x) => x.id !== id)),
    copyDest,
    onSetCopyDest: setCopyDest,
    onCopyDayTo: () => copyDayTo(copyDest),
    copied,
    query,
    onSetQuery: setQuery,
    searchResults,
    weekMemos,
    monthMemos,
    onCopyMonth: copyMonth,
    holidayEntries: [...holidays.entries()].sort(([a], [b]) => a.localeCompare(b)),
    onTouchStart: (x) => {
      touchX.current = x;
    },
    onTouchEnd: (x) => {
      if (touchX.current === null) return;
      const dx = x - touchX.current;
      touchX.current = null;
      if (Math.abs(dx) > 48) move(dx < 0 ? 1 : -1);
    },
  };

  if (cbMode || theme === "chromeos" || theme === "androidtab") return <GoogleCalDress m={model} wide />;
  if (theme === "android") return <GoogleCalDress m={model} wide={false} />;
  if (theme === "iphone") return <IosCalDress m={model} />;
  if (theme === "ios") return <IpadCalDress m={model} />;
  if (theme === "macos") return <MacCalDress m={model} />;
  if (theme === "ubuntu") return <GnomeCalDress m={model} />;
  return <WinCalDress m={model} />;
}
