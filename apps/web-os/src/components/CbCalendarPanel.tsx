import { useEffect, useMemo, useState } from "react";
import { useOsSettings } from "../lib/settings";
import { t } from "../lib/i18n";
import { useWindowManager } from "../wm/WindowManager";
import { appById, appTitle } from "../apps/registry";
import "../lib/i18n/wave6";

/**
 * Chromebook-mode tray calendar (2026-12-04, AnuraOS / real
 * Chromebook fidelity pass). On the real shelf — and in AnuraOS —
 * the date segment of the tray is its own button that opens a
 * monthly calendar, separate from the time segment that opens
 * quick settings. Ours did not have that split: the whole tray
 * pill opened quick settings. This panel is the date side:
 * a month grid with the real today highlighted, month navigation,
 * and day selection. It is informational like the host OS's own
 * mini calendar — days do not pretend to open anything that is
 * not installed in the CB profile.
 *
 * Open state lives in a module store, same pattern as
 * ThemedPanel, so the Taskbar tray can toggle it without prop
 * drilling.
 *
 * Wave 6: the panel also carries the countdown section (below the
 * month grid, fed by the countdown app's storage) and the Win10
 * taskbar clock now opens it too — like the real Windows clock
 * flyout — not just the Chromebook shelf's date segment.
 */

let calOpenState = false;
const calListeners = new Set<() => void>();

function setCalOpen(next: boolean) {
  if (calOpenState === next) return;
  calOpenState = next;
  calListeners.forEach((fn) => fn());
}

export function toggleCbCalendar() {
  setCalOpen(!calOpenState);
}
export function closeCbCalendar() {
  setCalOpen(false);
}
export function useCbCalendarOpen(): boolean {
  const [open, setOpen] = useState(calOpenState);
  useEffect(() => {
    const fn = () => setOpen(calOpenState);
    calListeners.add(fn);
    return () => {
      calListeners.delete(fn);
    };
  }, []);
  return open;
}

/* Wave 6: countdowns under the mini calendar. Data comes from the
 * countdown app's own localStorage keys (webos.countdown.* — the
 * same keys packs/time.tsx CountdownApp writes via useLocal), so
 * the panel and the app never disagree. Read fresh on every open. */
interface CdItem {
  title: string;
  date: string;
  color?: string;
}
function readCountdowns(): CdItem[] {
  const out: CdItem[] = [];
  const seen = new Set<string>();
  const push = (title: unknown, date: unknown, color?: unknown) => {
    if (typeof title !== "string" || typeof date !== "string" || !title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const key = `${title}|${date}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ title, date, color: typeof color === "string" ? color : undefined });
  };
  try {
    const events = JSON.parse(localStorage.getItem("webos.countdown.events") ?? "[]") as Array<{
      title?: string;
      date?: string;
      color?: string;
      yearly?: boolean;
    }>;
    const todayMs = new Date().setHours(0, 0, 0, 0);
    for (const e of Array.isArray(events) ? events : []) {
      let date = e.date ?? "";
      if (e.yearly && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
        const d = new Date(`${date}T00:00:00`);
        while (!isNaN(d.getTime()) && d.getTime() < todayMs) d.setFullYear(d.getFullYear() + 1);
        if (!isNaN(d.getTime())) {
          date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        }
      }
      push(e.title, date, e.color);
    }
    push(
      JSON.parse(localStorage.getItem("webos.countdown.title") ?? "null"),
      JSON.parse(localStorage.getItem("webos.countdown.date") ?? "null"),
    );
  } catch {
    /* countdown data unreadable — the section just stays hidden */
  }
  const days = (date: string) =>
    Math.round((new Date(`${date}T00:00:00`).getTime() - new Date().setHours(0, 0, 0, 0)) / 86400000);
  return out
    .filter((c) => days(c.date) >= 0)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 5);
}

function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {dir === "left" ? <path d="M15 6l-6 6 6 6" /> : <path d="M9 6l6 6-6 6" />}
    </svg>
  );
}

export default function CbCalendarPanel() {
  const open = useCbCalendarOpen();
  const settings = useOsSettings();
  const wm = useWindowManager();
  // Re-read on every open so edits made in the countdown app show
  // up without a reload.
  const countdowns = useMemo(() => (open ? readCountdowns() : []), [open ]);
  const daysLeft = (date: string) =>
    Math.round((new Date(`${date}T00:00:00`).getTime() - new Date().setHours(0, 0, 0, 0)) / 86400000);
  const today = useMemo(() => {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth(), d: d.getDate() };
  }, [open ]);
  const [view, setView] = useState({ y: today.y, m: today.m });
  const [selected, setSelected] = useState<{ y: number; m: number; d: number }>(today);

  // Every open starts on the current month with today selected,
  // like the host OS.
  useEffect(() => {
    if (open) {
      setView({ y: today.y, m: today.m });
      setSelected(today);
    }
  }, [open, today]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open ]);

  const cells = useMemo(() => {
    const first = new Date(view.y, view.m, 1);
    const startOffset = first.getDay(); // Sunday-first, like ChromeOS (ja)
    const start = new Date(view.y, view.m, 1 - startOffset);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      return { y: d.getFullYear(), m: d.getMonth(), d: d.getDate() };
    });
  }, [view]);

  const weekdays = useMemo(() => {
    try {
      const fmt = new Intl.DateTimeFormat(settings.lang, { weekday: "narrow" });
      // 2023-01-01 was a Sunday.
      return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2023, 0, 1 + i)));
    } catch {
      return ["日", "月", "火", "水", "木", "金", "土"];
    }
  }, [settings.lang]);

  const monthLabel = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(settings.lang, { year: "numeric", month: "long" }).format(
        new Date(view.y, view.m, 1),
      );
    } catch {
      return `${view.y}年${view.m + 1}月`;
    }
  }, [view, settings.lang]);

  const selectedLabel = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(settings.lang, {
        year: "numeric",
        month: "long",
        day: "numeric",
        weekday: "long",
      }).format(new Date(selected.y, selected.m, selected.d));
    } catch {
      return `${selected.y}/${selected.m + 1}/${selected.d}`;
    }
  }, [selected, settings.lang]);

  if (!open) return null;

  const moveMonth = (delta: number) => {
    setView((v) => {
      const d = new Date(v.y, v.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  };

  return (
    <div className="fixed inset-0 z-[9998]" role="dialog" aria-label={t("カレンダー")}>
      <button
        className="absolute inset-0 cursor-default bg-transparent"
        aria-label={t("閉じる")}
        onClick={() => setCalOpen(false)}
      />
      <div className="shell-panel-in absolute bottom-14 right-2 w-[19rem] max-w-[calc(100vw-1rem)] rounded-3xl bg-[#202124]/97 p-4 text-slate-100 shadow-2xl ring-1 ring-white/10 backdrop-blur-xl">
        <div className="mb-2 flex items-center justify-between pl-1">
          <p className="text-sm font-medium">{monthLabel}</p>
          <div className="flex items-center gap-1">
            <button
              className="relative flex h-8 w-8 items-center justify-center rounded-full text-slate-300 transition after:absolute after:-inset-1 after:content-[''] hover:bg-white/10 hover:text-white active:bg-white/20"
              onClick={() => moveMonth(-1)}
              aria-label={t("前の月")}
            >
              <Chevron dir="left" />
            </button>
            <button
              className="relative flex h-8 w-8 items-center justify-center rounded-full text-slate-300 transition after:absolute after:-inset-1 after:content-[''] hover:bg-white/10 hover:text-white active:bg-white/20"
              onClick={() => moveMonth(1)}
              aria-label={t("次の月")}
            >
              <Chevron dir="right" />
            </button>
          </div>
        </div>
        <div className="grid grid-cols-7">
          {weekdays.map((w, i) => (
            <span key={i} className="py-1 text-center text-[11px] font-medium text-[#9aa0a6]">
              {w}
            </span>
          ))}
          {cells.map((c) => {
            const inMonth = c.m === view.m;
            const isToday = c.y === today.y && c.m === today.m && c.d === today.d;
            const isSel =
              c.y === selected.y && c.m === selected.m && c.d === selected.d;
            return (
              <button
                key={`${c.y}-${c.m}-${c.d}`}
                className="flex items-center justify-center py-0.5 transition active:scale-[0.97]"
                onClick={() => {
                  setSelected(c);
                  if (!inMonth) setView({ y: c.y, m: c.m });
                }}
                aria-label={`${c.y}/${c.m + 1}/${c.d}`}
                aria-pressed={isSel}
              >
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-full text-[13px] transition ${
                    isToday
                      ? "bg-[#8ab4f8] font-bold text-[#202124]"
                      : isSel
                        ? "ring-2 ring-[#8ab4f8]"
                        : "hover:bg-white/10"
                  } ${inMonth ? "text-slate-100" : "text-[#80868b]"}`}
                >
                  {c.d}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 border-t border-white/10 pl-1 pt-2.5 text-xs text-[#9aa0a6]">
          {selectedLabel}
        </p>
        {countdowns.length > 0 ? (
          <div className="mt-2 border-t border-white/10 pt-2.5">
            <p className="pl-1 text-xs font-medium text-[#9aa0a6]">{t("カウントダウン")}</p>
            <div className="mt-1 flex flex-col">
              {countdowns.map((c) => {
                const days = daysLeft(c.date);
                return (
                  <div key={`${c.title}|${c.date}`} className="flex items-center gap-2 rounded-lg px-1 py-1">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: c.color ?? "#38bdf8" }}
                    />
                    <span className="min-w-0 flex-1 truncate text-[13px]">{c.title}</span>
                    <span className="shrink-0 text-[11px] text-[#9aa0a6]">{c.date}</span>
                    <span className="shrink-0 text-[13px] font-semibold text-[#8ab4f8]">
                      {days === 0 ? t("今日が当日です") : t("あと{days}日", { days })}
                    </span>
                  </div>
                );
              })}
            </div>
            <button
              className="mt-1 rounded-full px-2 py-1 text-xs text-[#8ab4f8] transition hover:bg-white/10 active:bg-white/20"
              onClick={() => {
                const app = appById("countdown");
                wm.openWindow(app.id, appTitle(app), app.icon);
                setCalOpen(false);
              }}
            >
              {t("カウントダウンを開く")}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
