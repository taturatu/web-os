import { useEffect, useMemo, useState } from "react";
import { shellThemeOf, useLocalStorage, useOsSettings } from "../lib/settings";
import { useRecents } from "../lib/recents";
import { appById, appTitle } from "../apps/registry";
import { useWindowManager } from "../wm/WindowManager";
import { t } from "../lib/i18n";
import AppIcon, { LucideGlyph } from "./AppIcon";

/**
 * Windows 11 Widgets board (2026-12-17, win11 theme only).
 *
 * The real Windows 11 taskbar carries a Widgets entry at its left
 * end (weather glyph + temperature) that opens a board sliding in
 * from the left edge with at-a-glance cards. This is that board,
 * built from the same real data the desktop widgets already use:
 * Open-Meteo weather for the Weather app's selected place, the
 * calendar's day memos (webos.calendar.v1 + recurring rules), the
 * Todo app's open items (checkable in place) and the RSS reader's
 * cached articles. Nothing is decorative: a card renders only when
 * its data source has something to show.
 *
 * Open state lives in a tiny module store (the ThemedPanel pattern)
 * so the Taskbar chip and this panel never need prop drilling.
 * Mounted once by ShellOverlays; renders only for the win11 theme.
 */

let widgetsOpenState = false;
const widgetsListeners = new Set<() => void>();

function setWidgetsOpen(next: boolean) {
  if (widgetsOpenState === next) return;
  widgetsOpenState = next;
  widgetsListeners.forEach((fn) => fn());
}

export function toggleWidgetsPanel() {
  setWidgetsOpen(!widgetsOpenState);
}

export function closeWidgetsPanel() {
  setWidgetsOpen(false);
}

export function useWidgetsPanelOpen(): boolean {
  const [open, setOpen] = useState(widgetsOpenState);
  useEffect(() => {
    const fn = () => setOpen(widgetsOpenState);
    widgetsListeners.add(fn);
    return () => {
      widgetsListeners.delete(fn);
    };
  }, []);
  return open;
}

/* ---------------- weather (shared with the taskbar chip) ---------------- */

export interface CurrentWeather {
  temp: number;
  code: number;
  label: string;
  glyph: string;
  hi: number;
  lo: number;
  place: string;
}

function weatherPlace(): { name: string; latitude: number; longitude: number } {
  try {
    const raw = localStorage.getItem("webos.weatherPlace");
    if (raw) {
      const p = JSON.parse(raw) as { name?: string; latitude?: number; longitude?: number };
      if (typeof p.latitude === "number" && typeof p.longitude === "number" && p.name) {
        return { name: p.name, latitude: p.latitude, longitude: p.longitude };
      }
    }
  } catch {
    /* fall through to the Weather app's default preset */
  }
  return { name: "久留米", latitude: 33.319, longitude: 130.508 };
}

export function weatherGlyphFor(code: number): string {
  if (code === 0) return "sun";
  if (code <= 2) return "cloud-sun";
  if (code === 3) return "cloud";
  if (code === 45 || code === 48) return "wind";
  if (code >= 71 && code <= 77) return "snowflake";
  if (code >= 80 && code <= 82) return "cloud-rain";
  if (code >= 85 && code <= 86) return "snowflake";
  if (code >= 95) return "zap";
  return "droplets";
}

export function weatherLabelFor(code: number): string {
  if (code === 0) return t("快晴");
  if (code <= 2) return t("晴れ時々曇り");
  if (code === 3) return t("曇り");
  if (code === 45 || code === 48) return t("霧");
  if (code >= 51 && code <= 57) return t("霧雨");
  if (code >= 61 && code <= 67) return t("雨");
  if (code >= 71 && code <= 77) return t("雪");
  if (code >= 80 && code <= 82) return t("にわか雨");
  if (code >= 85 && code <= 86) return t("雪");
  if (code >= 95) return t("雷雨");
  return "—";
}

const WEATHER_CACHE_KEY = "webos.widgetsWeather.v1";
const WEATHER_TTL_MS = 30 * 60 * 1000;
let weatherInFlight: Promise<CurrentWeather | null> | null = null;

async function fetchCurrentWeather(): Promise<CurrentWeather | null> {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (raw) {
      const cached = JSON.parse(raw) as { ts: number; data: CurrentWeather };
      if (Date.now() - cached.ts < WEATHER_TTL_MS) return cached.data;
    }
  } catch {
    /* refetch below */
  }
  if (!weatherInFlight) {
    weatherInFlight = (async () => {
      try {
        const place = weatherPlace();
        const url =
          `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
          `&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=Asia%2FTokyo&forecast_days=1`;
        const res = await fetch(url);
        if (!res.ok) return null;
        const j = (await res.json()) as {
          current?: { temperature_2m?: number; weather_code?: number };
          daily?: { temperature_2m_max?: number[]; temperature_2m_min?: number[] };
        };
        const temp = j.current?.temperature_2m;
        const code = j.current?.weather_code;
        if (typeof temp !== "number" || typeof code !== "number") return null;
        const data: CurrentWeather = {
          temp: Math.round(temp),
          code,
          label: weatherLabelFor(code),
          glyph: weatherGlyphFor(code),
          hi: Math.round(j.daily?.temperature_2m_max?.[0] ?? temp),
          lo: Math.round(j.daily?.temperature_2m_min?.[0] ?? temp),
          place: place.name,
        };
        try {
          localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
        } catch {
          /* cache is best-effort */
        }
        return data;
      } catch {
        return null;
      } finally {
        weatherInFlight = null;
      }
    })();
  }
  return weatherInFlight;
}

export function useCurrentWeather(enabled = true): CurrentWeather | null {
  const [wx, setWx] = useState<CurrentWeather | null>(() => {
    try {
      const raw = localStorage.getItem(WEATHER_CACHE_KEY);
      if (raw) return (JSON.parse(raw) as { data: CurrentWeather }).data;
    } catch {
      /* ignore */
    }
    return null;
  });
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void fetchCurrentWeather().then((d) => {
      if (alive && d) setWx(d);
    });
    return () => {
      alive = false;
    };
  }, [enabled]);
  return wx;
}

/* ---------------- cards ---------------- */

const cardClass =
  "rounded-2xl bg-white/[0.07] p-4 text-left ring-1 ring-white/10 transition hover:bg-white/[0.1]";

function WeatherCard({ wx, onOpen }: { wx: CurrentWeather | null; onOpen: () => void }) {
  if (!wx) return null;
  return (
    <button type="button" onClick={onOpen} className={`${cardClass} col-span-2`}>
      <span className="flex items-center justify-between">
        <span className="text-[13px] font-semibold text-slate-300">{wx.place}</span>
        <LucideGlyph name={wx.glyph} size={20} />
      </span>
      <span className="mt-1 flex items-end gap-2">
        <span className="text-4xl font-light leading-none">{wx.temp}°</span>
        <span className="pb-0.5 text-sm text-slate-300">{wx.label}</span>
      </span>
      <span className="mt-2 block text-xs text-slate-400">
        {t("最高")} {wx.hi}° · {t("最低")} {wx.lo}°
      </span>
    </button>
  );
}

interface CalRuleW {
  kind: string;
  weekday?: number;
  day?: number;
  time?: string;
  text: string;
}

function calKey(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function CalendarCard({ onOpen }: { onOpen: () => void }) {
  const [rawMemos] = useLocalStorage<Record<string, unknown>>("webos.calendar.v1", {});
  const [rules] = useLocalStorage<CalRuleW[]>("webos.calendar.recurring.v1", []);
  const today = new Date();
  const y = today.getFullYear();
  const m = today.getMonth();
  const memos = useMemo(() => {
    const out: Record<string, { time: string; text: string }[]> = {};
    for (const [k, v] of Object.entries(rawMemos ?? {})) {
      if (typeof v === "string") {
        if (v.trim()) out[k] = [{ time: "", text: v }];
      } else if (Array.isArray(v)) {
        out[k] = v
          .filter((x): x is { time: string; text: string } => !!x && typeof (x as { text?: unknown }).text === "string")
          .map((x) => ({ time: typeof x.time === "string" ? x.time : "", text: x.text }));
      }
    }
    return out;
  }, [rawMemos]);
  const ruleHits = (date: Date) =>
    rules.filter((r) => (r.kind === "weekly" ? r.weekday === date.getDay() : r.day === date.getDate()));
  const firstDow = new Date(y, m, 1).getDay();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(y, m, d));
  const todayItems = [
    ...(memos[calKey(y, m, today.getDate())] ?? []),
    ...ruleHits(today).map((r) => ({ time: r.time ?? "", text: r.text })),
  ].slice(0, 3);
  return (
    <div className={`${cardClass} col-span-2 sm:col-span-1`}>
      <button type="button" onClick={onOpen} className="w-full text-left">
        <span className="text-[13px] font-semibold text-slate-300">
          {y}
          {t("年")} {m + 1}
          {t("月")}
        </span>
        <span className="mt-2 grid grid-cols-7 gap-y-1 text-center text-[10px] leading-4 text-slate-300">
          {["日", "月", "火", "水", "木", "金", "土"].map((w) => (
            <span key={w} className="text-slate-500">{w}</span>
          ))}
          {cells.map((date, i) =>
            date === null ? (
              <span key={`b${i}`} />
            ) : (
              <span
                key={date.getDate()}
                className={`relative mx-auto flex h-4 w-4 items-center justify-center rounded-full ${
                  date.getDate() === today.getDate() ? "bg-sky-500 font-bold text-white" : ""
                }`}
              >
                {date.getDate()}
                {(memos[calKey(y, m, date.getDate())]?.length ?? 0) > 0 || ruleHits(date).length > 0 ? (
                  <span className="absolute -bottom-0.5 h-1 w-1 rounded-full bg-sky-300" />
                ) : null}
              </span>
            ),
          )}
        </span>
      </button>
      {todayItems.length > 0 && (
        <ul className="mt-2 space-y-1 border-t border-white/10 pt-2">
          {todayItems.map((item, i) => (
            <li key={i} className="truncate text-xs text-slate-200">
              {item.time && <span className="mr-1.5 text-slate-400">{item.time}</span>}
              {item.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface TodoItemW {
  id: number;
  text: string;
  done: boolean;
  due?: string;
}

function TodoCard({ onOpen }: { onOpen: () => void }) {
  const [items, setItems] = useLocalStorage<TodoItemW[]>("webos.todo.items", []);
  const active = items.filter((i) => !i.done).slice(0, 5);
  const toggle = (id: number) =>
    setItems(items.map((i) => (i.id === id ? { ...i, done: !i.done } : i)));
  return (
    <div className={`${cardClass} col-span-2 sm:col-span-1`}>
      <button type="button" onClick={onOpen} className="w-full text-left">
        <span className="text-[13px] font-semibold text-slate-300">{t("やること")}</span>
      </button>
      {active.length === 0 ? (
        <p className="mt-2 text-xs text-slate-400">{t("未完了のやることはありません")}</p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {active.map((item) => (
            <li key={item.id} className="flex items-center gap-2">
              <button
                type="button"
                aria-label={t("完了にする")}
                onClick={() => toggle(item.id)}
                className="flex shrink-0 items-center justify-center rounded border border-white/30 hover:bg-white/10"
                style={{ height: 18, width: 18 }}
              />
              <span className="min-w-0 flex-1 truncate text-xs text-slate-100">{item.text}</span>
              {item.due && <span className="shrink-0 text-[10px] text-slate-400">{item.due.slice(5)}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface NewsItemW {
  title: string;
  date: string;
  source: string;
}

function NewsCard() {
  const items = useMemo<NewsItemW[]>(() => {
    try {
      const feeds = JSON.parse(localStorage.getItem("webos.rss.feeds") ?? "[]") as { id: string; title: string }[];
      const arts = JSON.parse(localStorage.getItem("webos.rss.articles") ?? "[]") as {
        title: string;
        date: string;
        feedId: string;
      }[];
      if (!Array.isArray(arts) || arts.length === 0) return [];
      const nameOf = (id: string) => feeds.find((f) => f.id === id)?.title ?? "RSS";
      return [...arts]
        .sort((a, b) => String(b.date).localeCompare(String(a.date)))
        .slice(0, 4)
        .map((a) => ({ title: a.title, date: a.date, source: nameOf(a.feedId) }));
    } catch {
      return [];
    }
  }, []);
  if (items.length === 0) return null;
  return (
    <div className={`${cardClass} col-span-2`}>
      <span className="text-[13px] font-semibold text-slate-300">{t("ニュース")}</span>
      <ul className="mt-2 space-y-2">
        {items.map((item, i) => (
          <li key={i} className="min-w-0">
            <span className="block truncate text-[13px] text-slate-100">{item.title}</span>
            <span className="text-[11px] text-slate-400">{item.source}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RecentsCard({ onOpenApp }: { onOpenApp: (appId: string) => void }) {
  const recents = useRecents();
  const apps = recents
    .map((e) => appById(e.appId))
    .filter((a): a is NonNullable<typeof a> => a !== undefined)
    .slice(0, 6);
  if (apps.length === 0) return null;
  return (
    <div className={`${cardClass} col-span-2`}>
      <span className="text-[13px] font-semibold text-slate-300">{t("最近使ったアプリ")}</span>
      <div className="mt-2 grid grid-cols-6 gap-1">
        {apps.map((app) => (
          <button
            key={app.id}
            type="button"
            onClick={() => onOpenApp(app.id)}
            className="flex flex-col items-center gap-1 rounded-lg px-1 py-2 transition hover:bg-white/10"
            title={appTitle(app)}
          >
            <AppIcon appId={app.id} size={26} />
            <span className="w-full truncate text-center text-[10px] text-slate-200">{appTitle(app)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------------- the board ---------------- */

export default function WidgetsPanel() {
  const settings = useOsSettings();
  const open = useWidgetsPanelOpen();
  const wm = useWindowManager();
  const wx = useCurrentWeather();
  const [shown, setShown] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      const raf = requestAnimationFrame(() => setShown(true));
      return () => cancelAnimationFrame(raf);
    }
    setShown(false);
    const timer = setTimeout(() => setMounted(false), 280);
    return () => clearTimeout(timer);
  }, [open ]);

  if (shellThemeOf(settings) !== "win11" || !mounted) return null;

  const openApp = (appId: string) => {
    const app = appById(appId);
    if (app) wm.openWindow(app.id, appTitle(app), app.icon);
    closeWidgetsPanel();
  };
  const today = new Date();
  const weekday = ["日", "月", "火", "水", "木", "金", "土"][today.getDay()];

  return (
    <div className="fixed inset-0 z-[10003]" role="dialog" aria-label={t("ウィジェット")}>
      <button
        type="button"
        className={`absolute inset-0 bg-black/15 transition-opacity duration-200 ${shown ? "opacity-100" : "opacity-0"}`}
        aria-label={t("閉じる")}
        onClick={closeWidgetsPanel}
      />
      <div
        className="absolute bottom-12 left-0 top-0 flex w-[min(94vw,38rem)] flex-col overflow-hidden rounded-r-2xl bg-[#242424]/85 text-slate-100 shadow-[24px_0_70px_rgba(0,0,0,0.45)] ring-1 ring-white/15 backdrop-blur-2xl transition-transform duration-300 ease-out"
        style={{ transform: shown ? "translateX(0)" : "translateX(-103%)" }}
      >
        <div className="flex items-center gap-2 px-5 pb-1 pt-5">
          <p className="min-w-0 flex-1 truncate text-base font-bold">{t("ウィジェット")}</p>
          <span className="text-xs text-slate-400">
            {today.getMonth() + 1}
            {t("月")}
            {today.getDate()}
            {t("日")}({weekday})
          </span>
          <button
            type="button"
            onClick={closeWidgetsPanel}
            aria-label={t("閉じる")}
            className="flex h-8 w-8 items-center justify-center rounded-lg transition hover:bg-white/10"
          >
            <LucideGlyph name="x" size={15} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5 pt-2">
          <div className="grid grid-cols-2 gap-3">
            <WeatherCard wx={wx} onOpen={() => openApp("weather")} />
            <CalendarCard onOpen={() => openApp("calendar")} />
            <TodoCard onOpen={() => openApp("todo")} />
            <NewsCard />
            <RecentsCard onOpenApp={openApp} />
          </div>
        </div>
      </div>
    </div>
  );
}
