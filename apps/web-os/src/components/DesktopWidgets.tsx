import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { updateSettings, useLocalStorage, useOsSettings } from "../lib/settings";
import { modeStorageKey } from "../lib/chromebookMode";
import { useClock } from "../lib/useClock";
import { useOnlineStatus } from "../lib/useOnline";
import { useRecents } from "../lib/recents";
import { appById, appTitle } from "../apps/registry";
import { hintOfTheDay, markHintRead, useReadHints } from "../lib/hints";
import { useWindowManager } from "../wm/WindowManager";
import { t } from "../lib/i18n";
import AppIcon, { LucideGlyph } from "./AppIcon";
import {
  supporterBalance,
  useSupporterState,
} from "../lib/supporterRewards";
import { vfsList, vfsFileSize } from "../lib/vfs";
import { postNotification } from "../lib/notify";
import { relayFetch } from "../lib/relayFetch";
import { stashConciergeRequest } from "../lib/conciergeRequest";
import { useUsageStats } from "../lib/usageStats";

/**
 * Desktop widgets layer (Wave 3 shell feature, expanded
 * 2026-12-15): practical cards (clock, weather, sticky note,
 * system status, calendar, todo, world clock, countdown, timer,
 * battery, storage, supporter points, app shortcuts, photo
 * frame) and live-info cards (earthquakes, JMA warnings, life
 * indices, air quality, FX, crypto, news, departures, on-this-
 * day, moon & sun, next holiday, ISS) floating on the desktop,
 * above the wallpaper and below the windows.
 *
 * - Visibility is the OsSettings.desktopWidgets flag (Settings →
 *   lib/settings); on top of that, EVERY card carries its own ×
 *   (2026-12-13, owner request) which hides just that card via
 *   OsSettings.desktopWidgetHidden, and Settings' per-widget
 *   toggles (apps/SettingsApp AppearancePanel) bring it back.
 * - Every card is draggable by its header — in fact by any
 *   non-interactive part of the card; positions persist in
 *   localStorage (webos.desktopWidgets.layout.v1) through the
 *   shared useLocalStorage hook, so they survive reloads and ride
 *   the per-user storage namespacing like everything else.
 * - The sticky note edits in place and saves to
 *   webos.desktopWidgets.note.v1 on every change.
 * - Weather reuses the Weather app's source: Open-Meteo for the
 *   place the Weather app last selected (webos.weatherPlace),
 *   falling back to its Kurume preset.
 * - System status shows only values real device APIs report:
 *   Battery API (level / charging, live events), online status,
 *   storage estimate, CPU cores / device memory when exposed.
 *   Anything the browser does not expose is omitted, never faked.
 */

const LAYOUT_KEY = "webos.desktopWidgets.layout.v1";
const NOTE_KEY = "webos.desktopWidgets.note.v1";

/** All widget cards, in display order. Shared with the
 *  Settings per-widget toggles (apps/SettingsApp): every entry
 *  here automatically appears in the Appearance panel's
 *  per-widget checklist.
 *
 *  2026-12-15 expansion (owner: 「ウィジェット少なすぎ」+ live-info
 *  requests): practical widgets (calendar / todo / world clock /
 *  countdown / timer / battery / storage / supporter points /
 *  recent & top apps / photo frame) and live-info widgets
 *  (earthquakes / JMA warnings / life indices / air quality /
 *  FX / crypto / news / departures / on-this-day / moon & sun /
 *  next holiday / ISS). Live widgets fetch only from key-free
 *  public sources, cache the last good payload under
 *  webos.desktopWidgets.<id>.v1 and fall back to that cache —
 *  never to invented values.
 *
 *  Widgets in DEFAULT_OFF_WIDGETS start hidden: on first run
 *  they are seeded into settings.desktopWidgetHidden (once,
 *  guarded by webos.desktopWidgets.defaults.v1) so the normal
 *  Settings toggles and the card × stay the single mechanism.
 *  Only clock / calendar / todo / concierge start visible
 *  (2026-12-16, owner: first run must not bury the desktop in
 *  widgets; concierge added 2026-12-17, owner: AIコンシェルジュ
 *  はデフォルトで出す). The concierge widget is deliberately
 *  NOT in DEFAULT_OFF_WIDGETS, so profiles that already ran
 *  the seeding also get it by default: their hidden list simply
 *  never contained it. Hiding it (card × / Settings toggle)
 *  works through the same mechanism as every other card. */
export const DESKTOP_WIDGET_DEFS = [
  { id: "clock", label: "時計" },
  { id: "weather", label: "天気" },
  { id: "note", label: "付箋" },
  { id: "system", label: "システム" },
  { id: "perf", label: "FPS・メモリ" },
  { id: "hint", label: "使い方の種" },
  { id: "calendar", label: "カレンダー" },
  { id: "todo", label: "やること" },
  { id: "concierge", label: "AIコンシェルジュ" },
  { id: "worldclock", label: "世界時計" },
  { id: "countdown", label: "カウントダウン" },
  { id: "timer", label: "タイマー" },
  { id: "battery", label: "バッテリー" },
  { id: "storage", label: "ストレージ" },
  { id: "points", label: "サポーターポイント" },
  { id: "streak", label: "連続記録" },
  { id: "recent", label: "最近使ったアプリ" },
  { id: "topapps", label: "よく使うアプリ" },
  { id: "photo", label: "写真フレーム" },
  { id: "quake", label: "地震情報" },
  { id: "jma", label: "気象警報・注意報" },
  { id: "lifeindex", label: "生活指数" },
  { id: "airquality", label: "大気質" },
  { id: "fx", label: "為替" },
  { id: "crypto", label: "暗号資産" },
  { id: "news", label: "ニュース" },
  { id: "departures", label: "発車標" },
  { id: "onthisday", label: "今日は何の日" },
  { id: "moon", label: "月齢と日の出入り" },
  { id: "holiday", label: "次の祝日" },
  { id: "iss", label: "ISS の現在位置" },
] as const;

/** Widget ids that start hidden until the user enables them in
 *  Settings (Appearance → per-widget toggles). Everything except
 *  clock / calendar / todo / concierge: the first-run desktop
 *  shows just those four basics and the rest is opt-in
 *  (2026-12-16; concierge added to the visible set 2026-12-17). */
export const DEFAULT_OFF_WIDGETS: readonly string[] = [
  "weather",
  "note",
  "system",
  "perf",
  "hint",
  "worldclock",
  "countdown",
  "timer",
  "battery",
  "storage",
  "points",
  "streak",
  "recent",
  "topapps",
  "photo",
  "quake",
  "jma",
  "lifeindex",
  "airquality",
  "fx",
  "crypto",
  "news",
  "departures",
  "onthisday",
  "moon",
  "holiday",
  "iss",
];

const DEFAULTS_KEY = "webos.desktopWidgets.defaults.v1";

type Pos = { x: number; y: number };
type Layout = Record<string, Pos>;

const CARD_W = 264;

function defaultPos(id: string): Pos {
  const right = Math.max(8, window.innerWidth - CARD_W - 16);
  const mid = Math.max(8, window.innerWidth - CARD_W * 2 - 32);
  switch (id) {
    case "clock":
      return { x: right, y: 16 };
    case "weather":
      // The detailed weather card is tall (hourly + 7-day rows).
      return { x: right, y: 140 };
    case "system":
      return { x: right, y: 620 };
    case "note":
      return { x: mid, y: 16 };
    case "hint":
      return { x: mid, y: 240 };
    case "calendar":
      return { x: 16, y: 16 };
    case "todo":
      // Below the calendar card (month grid + selected-day list
      // runs ≈420px tall), not at a fixed 330 that overlapped it.
      return { x: 16, y: 452 };
    case "concierge":
      // Right column, below the clock card (≈130px tall). The
      // layer's de-overlap pass still re-measures real card
      // sizes and shifts this card if anything collides.
      return { x: right, y: 176 };
    case "quake":
      return { x: mid, y: 420 };
    default: {
      // Remaining widgets scatter over a loose grid so enabling
      // several at once does not stack them on one spot.
      const idx = DESKTOP_WIDGET_DEFS.findIndex((d) => d.id === id);
      const col = Math.max(0, idx) % 3;
      const row = Math.floor(Math.max(0, idx) / 3);
      return {
        x: Math.min(16 + col * (CARD_W + 16), Math.max(8, window.innerWidth - CARD_W - 8)),
        y: 16 + (row % 4) * 170,
      };
    }
  }
}

function WidgetCard({
  id,
  title,
  layout,
  autoPos,
  setLayout,
  onClose,
  children,
}: {
  id: string;
  title: string;
  layout: Layout;
  /** Session-only position computed by the layer's de-overlap
   *  pass for cards the user has never dragged. A saved layout
   *  position always wins over this. */
  autoPos?: Pos;
  setLayout: (v: Layout | ((p: Layout) => Layout)) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const pos = layout[id] ?? autoPos ?? defaultPos(id);
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);

  const onPointerDown = (e: React.PointerEvent) => {
    // Interactive elements inside the card (the note textarea, the
    // hide button) must not start a drag.
    if ((e.target as HTMLElement).closest("textarea,button,input,select,a")) return;
    dragRef.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
    const move = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const x = Math.min(
        Math.max(0, ev.clientX - d.dx),
        Math.max(0, window.innerWidth - 80),
      );
      const y = Math.min(
        Math.max(0, ev.clientY - d.dy),
        Math.max(0, window.innerHeight - 40),
      );
      setLayout((prev) => ({ ...prev, [id]: { x, y } }));
    };
    const up = () => {
      dragRef.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <section
      data-widget-id={id}
      className="pointer-events-auto absolute rounded-2xl bg-slate-900/70 text-slate-50 shadow-xl ring-1 ring-white/15 backdrop-blur-md"
      style={{ left: pos.x, top: pos.y, width: CARD_W }}
      aria-label={title}
      onPointerDown={onPointerDown}
    >
      <header className="flex cursor-move items-center gap-2 px-3.5 pt-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300 select-none">
        <span className="flex-1">{title}</span>
        <button
          className="rounded px-1 text-slate-400 hover:bg-white/10 hover:text-white"
          onClick={onClose}
          title={t("このウィジェットを消す")}
          aria-label={t("このウィジェットを消す")}
        >
          <LucideGlyph name="x" size={11} />
        </button>
      </header>
      <div className="px-3.5 pb-3.5 pt-1">{children}</div>
    </section>
  );
}

function ClockWidget() {
  const settings = useOsSettings();
  const now = useClock();
  const time = now.toLocaleTimeString(settings.lang === "ja" ? "ja-JP" : undefined, {
    hour: "2-digit",
    minute: "2-digit",
    ...(settings.showSeconds ? { second: "2-digit" as const } : {}),
    hour12: !settings.clock24h,
  });
  let date = "";
  try {
    date = new Intl.DateTimeFormat(settings.lang, {
      month: "long",
      day: "numeric",
      weekday: "long",
    }).format(now);
  } catch {
    date = `${now.getMonth() + 1}/${now.getDate()}`;
  }
  return (
    <div>
      <div className="text-4xl font-semibold tabular-nums leading-none">{time}</div>
      <div className="mt-1.5 text-sm text-slate-300">{date}</div>
    </div>
  );
}

/* Weather: same Open-Meteo request shape and WMO code
 * descriptions as apps/WeatherApp. */
function describeWeather(code: number): string {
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

function weatherPlace(): { name: string; latitude: number; longitude: number; timezone: string } {
  try {
    const raw = localStorage.getItem("webos.weatherPlace");
    if (raw) {
      const p = JSON.parse(raw) as {
        name?: string;
        latitude?: number;
        longitude?: number;
        timezone?: string;
      };
      if (typeof p.latitude === "number" && typeof p.longitude === "number" && p.name) {
        return {
          name: p.name,
          latitude: p.latitude,
          longitude: p.longitude,
          timezone: p.timezone || "Asia/Tokyo",
        };
      }
    }
  } catch {
    /* fall through to the Weather app's default preset */
  }
  return { name: "久留米", latitude: 33.319, longitude: 130.508, timezone: "Asia/Tokyo" };
}

/* ---------- shared live-data plumbing (2026-12-15) ----------
 * Every live widget goes through useRemoteData: the last good
 * payload is cached in localStorage under
 * webos.desktopWidgets.<id>.v1, shown immediately, refreshed on
 * the widget's TTL, and kept on screen (marked as previous data)
 * when a refresh fails. Nothing is ever fabricated: with no
 * cache and a failed fetch the widget says so and offers retry. */

interface RemoteBox<T> {
  data: T | null;
  at: number | null;
  failed: boolean;
  reload: () => void;
}

function useRemoteData<T>(
  id: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
): RemoteBox<T> {
  const cacheKey = `webos.desktopWidgets.${id}.v1`;
  const [box, setBox] = useState<{ data: T | null; at: number | null; failed: boolean }>(
    () => {
      try {
        const raw = localStorage.getItem(cacheKey);
        if (raw) {
          const p = JSON.parse(raw) as { at: number; data: T };
          if (typeof p.at === "number") return { data: p.data, at: p.at, failed: false };
        }
      } catch {
        /* no usable cache */
      }
      return { data: null, at: null, failed: false };
    },
  );
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const load = useCallback(() => {
    fetcherRef
      .current()
      .then((data) => {
        const at = Date.now();
        try {
          localStorage.setItem(cacheKey, JSON.stringify({ at, data }));
        } catch {
          /* cache is best-effort */
        }
        setBox({ data, at, failed: false });
      })
      .catch(() => setBox((b) => ({ ...b, failed: true })));
  }, [cacheKey]);

  useEffect(() => {
    let initialAt: number | null = null;
    try {
      const raw = localStorage.getItem(cacheKey);
      if (raw) initialAt = (JSON.parse(raw) as { at: number }).at;
    } catch {
      /* ignore */
    }
    if (initialAt === null || Date.now() - initialAt > ttlMs) load();
    const iv = window.setInterval(load, ttlMs);
    return () => window.clearInterval(iv);
  }, [cacheKey, ttlMs, load]);

  return { data: box.data, at: box.at, failed: box.failed, reload: load };
}

/** Shared fetch-failure block: honest message + a 40px retry. */
function RemoteError({ label, onRetry }: { label: string; onRetry: () => void }) {
  return (
    <div className="text-sm text-slate-200">
      <p>{label}</p>
      <button
        type="button"
        className="mt-1 min-h-10 rounded-lg px-3 text-sm text-sky-300 underline hover:bg-white/10 hover:text-sky-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
        onClick={onRetry}
      >
        {t("再試行")}
      </button>
    </div>
  );
}

/** Small note shown under live data that came from the cache. */
function StaleNote({ at }: { at: number | null }) {
  if (at === null) return null;
  const d = new Date(at);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return (
    <p className="mt-2 text-xs text-slate-300">
      {t("前回取得")} {hh}:{mm} {t("のデータ")}
    </p>
  );
}

/** Tappable row style shared by the list-style widgets: 40px+
 *  hit area, visible focus ring, hover / active states. */
const ROW_BTN =
  "flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-left hover:bg-white/10 active:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300";

/* ---------- detailed weather (replaces the simple card) ---------- */

interface WeatherFull {
  placeName: string;
  cur: { temp: number; apparent: number; humidity: number; code: number; wind: number };
  hours: { label: string; temp: number; code: number; pop: number | null }[];
  days: { label: string; code: number; max: number; min: number; pop: number | null }[];
}

const WEEK_JA = ["日", "月", "火", "水", "木", "金", "土"];

async function fetchWeatherFull(): Promise<WeatherFull> {
  const place = weatherPlace();
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
    `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m` +
    `&hourly=temperature_2m,weather_code,precipitation_probability` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
    `&timezone=${encodeURIComponent(place.timezone)}&forecast_days=7`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const d = (await r.json()) as {
    current: {
      temperature_2m: number;
      apparent_temperature: number;
      relative_humidity_2m: number;
      weather_code: number;
      wind_speed_10m: number;
    };
    hourly: {
      time: string[];
      temperature_2m: number[];
      weather_code: number[];
      precipitation_probability?: (number | null)[];
    };
    daily: {
      time: string[];
      weather_code: number[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_probability_max?: (number | null)[];
    };
  };
  // Next 6 hourly slots starting at the current hour.
  const nowMs = Date.now();
  let start = d.hourly.time.findIndex((s) => new Date(s).getTime() >= nowMs - 3600_000);
  if (start < 0) start = 0;
  const hours = d.hourly.time.slice(start, start + 6).map((s, k) => ({
    label: `${new Date(s).getHours()}${t("時")}`,
    temp: d.hourly.temperature_2m[start + k],
    code: d.hourly.weather_code[start + k],
    pop: d.hourly.precipitation_probability?.[start + k] ?? null,
  }));
  const days = d.daily.time.map((s, k) => {
    const dt = new Date(`${s}T00:00:00`);
    return {
      label:
        k === 0
          ? t("今日")
          : `${dt.getMonth() + 1}/${dt.getDate()} (${WEEK_JA[dt.getDay()]})`,
      code: d.daily.weather_code[k],
      max: d.daily.temperature_2m_max[k],
      min: d.daily.temperature_2m_min[k],
      pop: d.daily.precipitation_probability_max?.[k] ?? null,
    };
  });
  return {
    placeName: place.name,
    cur: {
      temp: d.current.temperature_2m,
      apparent: d.current.apparent_temperature,
      humidity: d.current.relative_humidity_2m,
      code: d.current.weather_code,
      wind: d.current.wind_speed_10m,
    },
    hours,
    days,
  };
}

function WeatherWidget() {
  const box = useRemoteData<WeatherFull>("weather", 30 * 60 * 1000, fetchWeatherFull);
  const data = box.data;
  if (!data) {
    if (box.failed)
      return <RemoteError label={t("天気を取得できませんでした")} onRetry={box.reload} />;
    return <p className="text-sm text-slate-300">{t("読み込み中…")}</p>;
  }
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span className="text-4xl font-semibold tabular-nums leading-none">
          {Math.round(data.cur.temp)}°
        </span>
        <span className="text-sm text-slate-200">{describeWeather(data.cur.code)}</span>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
        {t(data.placeName)} · {t("体感")} {Math.round(data.cur.apparent)}° · {t("湿度")}{" "}
        {Math.round(data.cur.humidity)}% · {t("風速")} {Math.round(data.cur.wind)} km/h
      </p>
      {data.hours.length > 0 && (
        <div className="mt-3 grid grid-cols-6 gap-1 border-t border-white/10 pt-2">
          {data.hours.map((h, i) => (
            <div key={i} className="text-center">
              <div className="text-xs text-slate-300">{h.label}</div>
              <div className="mt-0.5 text-sm font-medium tabular-nums">
                {Math.round(h.temp)}°
              </div>
              <div className="text-xs tabular-nums text-sky-300">
                {h.pop === null ? "—" : `${Math.round(h.pop)}%`}
              </div>
            </div>
          ))}
        </div>
      )}
      {data.days.length > 0 && (
        <ul className="mt-2 space-y-1 border-t border-white/10 pt-2">
          {data.days.map((dy, i) => (
            <li key={i} className="flex items-baseline gap-2 text-xs">
              <span className="w-16 shrink-0 text-slate-200">{dy.label}</span>
              <span className="flex-1 truncate text-slate-300">
                {describeWeather(dy.code)}
              </span>
              <span className="tabular-nums text-sky-300">
                {dy.pop === null ? "" : `${Math.round(dy.pop)}%`}
              </span>
              <span className="tabular-nums font-medium">
                {Math.round(dy.max)}°<span className="text-slate-300"> / {Math.round(dy.min)}°</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {box.failed && <StaleNote at={box.at} />}
    </div>
  );
}

function NoteWidget() {
  const [note, setNote] = useLocalStorage<string>(NOTE_KEY, "");
  return (
    <textarea
      value={note}
      onChange={(e) => setNote(e.target.value)}
      placeholder={t("ここにメモを書けます（自動保存）")}
      rows={5}
      className="w-full resize-none rounded-lg bg-amber-100/95 p-2 text-[13px] leading-relaxed text-slate-800 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-300"
      aria-label={t("付箋")}
    />
  );
}

interface BatteryLike {
  level: number;
  charging: boolean;
  addEventListener: (type: string, fn: () => void) => void;
  removeEventListener: (type: string, fn: () => void) => void;
}

function formatBytes(n: number): string {
  if (!isFinite(n) || n < 0) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
}

function SystemWidget() {
  const online = useOnlineStatus();
  const recents = useRecents();
  const [battery, setBattery] = useState<{ level: number; charging: boolean } | null>(null);
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);

  useEffect(() => {
    let bat: BatteryLike | null = null;
    let sync: (() => void) | null = null;
    let alive = true;
    const nav = navigator as unknown as { getBattery?: () => Promise<BatteryLike> };
    if (typeof nav.getBattery === "function") {
      nav
        .getBattery()
        .then((b) => {
          if (!alive) return;
          bat = b;
          sync = () => setBattery({ level: b.level, charging: b.charging });
          sync();
          b.addEventListener("levelchange", sync);
          b.addEventListener("chargingchange", sync);
        })
        .catch(() => {
          /* Battery API unavailable — the row is simply omitted */
        });
    }
    return () => {
      alive = false;
      if (bat && sync) {
        bat.removeEventListener("levelchange", sync);
        bat.removeEventListener("chargingchange", sync);
      }
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const load = () => {
      if (navigator.storage && typeof navigator.storage.estimate === "function") {
        navigator.storage
          .estimate()
          .then((est) => {
            if (alive && typeof est.usage === "number" && typeof est.quota === "number") {
              setStorage({ usage: est.usage, quota: est.quota });
            }
          })
          .catch(() => {
            /* estimate unavailable — row omitted */
          });
      }
    };
    load();
    const id = window.setInterval(load, 60000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  const navInfo = navigator as unknown as {
    hardwareConcurrency?: number;
    deviceMemory?: number;
  };

  const rows: { label: string; value: string }[] = [
    { label: t("接続"), value: online ? t("オンライン") : t("オフライン") },
  ];
  if (battery) {
    rows.push({
      label: t("バッテリー"),
      value: `${Math.round(battery.level * 100)}%${battery.charging ? ` · ${t("充電中")}` : ""}`,
    });
  }
  if (storage && storage.quota > 0) {
    rows.push({
      label: t("ストレージ"),
      value: `${formatBytes(storage.usage)} / ${formatBytes(storage.quota)}`,
    });
  }
  if (typeof navInfo.hardwareConcurrency === "number") {
    rows.push({ label: t("CPUコア"), value: String(navInfo.hardwareConcurrency) });
  }
  if (typeof navInfo.deviceMemory === "number") {
    rows.push({ label: t("メモリ"), value: `約 ${navInfo.deviceMemory} GB` });
  }
  // Wave 10 A4: the top-3 most-launched apps, from the recents
  // ledger (the full view lives in Settings).
  const topApps = [...recents]
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((r) => appById(r.appId))
    .filter((a) => !!a);
  if (topApps.length > 0) {
    rows.push({
      label: t("よく使うアプリ"),
      value: topApps.map((a) => appTitle(a)).join("・"),
    });
  }

  return (
    <dl className="space-y-1.5">
      {rows.map((r) => (
        <div key={r.label} className="flex items-baseline justify-between gap-3 text-[13px]">
          <dt className="text-slate-300">{r.label}</dt>
          <dd className="tabular-nums font-medium">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Wave 10 B10: today's 使い方の種 card in widget form. */
interface JsHeap {
  usedJSHeapSize: number;
  totalJSHeapSize: number;
  jsHeapSizeLimit: number;
}

/** Realtime FPS + JS heap usage (2026-12-28). FPS is measured from
 *  requestAnimationFrame; the heap comes from the Chromium-only
 *  performance.memory and is shown as "not available" elsewhere —
 *  never invented. */
function PerfWidget() {
  const [fps, setFps] = useState<number | null>(null);
  const [heap, setHeap] = useState<JsHeap | null>(null);
  const [supported, setSupported] = useState(false);
  const [cores] = useState<number | null>(
    typeof navigator !== "undefined" && typeof navigator.hardwareConcurrency === "number"
      ? navigator.hardwareConcurrency
      : null,
  );
  const [online, setOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));

  useEffect(() => {
    let frames = 0;
    let last = performance.now();
    let raf = 0;
    let stopped = false;
    const loop = (now: number) => {
      if (stopped) return;
      frames += 1;
      const dt = now - last;
      if (dt >= 500) {
        setFps(Math.round((frames * 1000) / dt));
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const perf = performance as Performance & { memory?: JsHeap };
    const memTimer = window.setInterval(() => {
      if (perf.memory) {
        setSupported(true);
        setHeap({
          usedJSHeapSize: perf.memory.usedJSHeapSize,
          totalJSHeapSize: perf.memory.totalJSHeapSize,
          jsHeapSizeLimit: perf.memory.jsHeapSizeLimit,
        });
      } else {
        setSupported(false);
      }
    }, 800);
    const onNet = () => setOnline(navigator.onLine);
    window.addEventListener("online", onNet);
    window.addEventListener("offline", onNet);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      window.clearInterval(memTimer);
      window.removeEventListener("online", onNet);
      window.removeEventListener("offline", onNet);
    };
  }, []);

  const heapPct = heap && heap.jsHeapSizeLimit > 0 ? Math.min(100, Math.round((heap.usedJSHeapSize / heap.jsHeapSizeLimit) * 100)) : 0;
  return (
    <div className="text-[13px]">
      <div className="flex items-baseline gap-2">
        <span className="font-mono text-3xl font-bold tabular-nums leading-none">
          {fps === null ? "—" : fps}
        </span>
        <span className="text-xs text-slate-300">FPS</span>
        <span className="ml-auto rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-slate-300">
          {online ? t("オンライン") : t("オフライン")}
        </span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-emerald-400 transition-all"
          style={{ width: `${Math.min(100, Math.round(((fps ?? 0) / 60) * 100))}%` }}
        />
      </div>
      <div className="mt-2.5 space-y-1 text-[11px] text-slate-300">
        {supported && heap ? (
          <>
            <div className="flex justify-between gap-2">
              <span>{t("JSメモリ使用量")}</span>
              <span className="font-mono tabular-nums">
                {formatBytes(heap.usedJSHeapSize)} / {formatBytes(heap.jsHeapSizeLimit)}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-sky-400 transition-all" style={{ width: `${heapPct}%` }} />
            </div>
          </>
        ) : (
          <p className="text-slate-400">
            {t("JSメモリ使用量はこのブラウザでは取得できません（FPSは実測値です）")}
          </p>
        )}
        {cores !== null && (
          <div className="flex justify-between gap-2 text-slate-400">
            <span>{t("CPUスレッド")}</span>
            <span className="font-mono">{cores}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function HintWidget() {
  const read = useReadHints();
  const wm = useWindowManager();
  const card = hintOfTheDay(read);
  const isRead = read.includes(card.id);
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-1.5 text-[13px] font-semibold"><LucideGlyph name="sprout" size={14} /> {card.title}</p>
      <p className="text-xs leading-relaxed text-slate-300">{card.body}</p>
      <div className="flex gap-1.5">
        {!isRead && (
          <button
            type="button"
            className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] hover:bg-white/20"
            onClick={() => markHintRead(card.id)}
          >
            {t("読んだ")}
          </button>
        )}
        <button
          type="button"
          className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] hover:bg-white/20"
          onClick={() => {
            const app = appById("hintseed");
            if (app) wm.openWindow(app.id, appTitle(app), app.icon);
          }}
        >
          {t("カードを全部見る")}
        </button>
      </div>
    </div>
  );
}

/* ================= practical widgets (2026-12-15) ================= */

/* ---------- calendar: month grid over the Calendar app's data ---------- */

type CalMemoMap = Record<string, { time: string; text: string }[]>;
interface CalRule {
  id: number;
  kind: "weekly" | "monthly";
  weekday: number;
  day: number;
  time: string;
  text: string;
}

function calKeyOf(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Same normalization as apps/CalendarApp (string → single memo). */
function normalizeCalMemos(raw: Record<string, unknown>): CalMemoMap {
  const out: CalMemoMap = {};
  for (const [k, v] of Object.entries(raw ?? {})) {
    if (typeof v === "string") {
      if (v.trim()) out[k] = [{ time: "", text: v }];
    } else if (Array.isArray(v)) {
      out[k] = v
        .filter(
          (x): x is { time: string; text: string } =>
            !!x && typeof (x as { text?: unknown }).text === "string",
        )
        .map((x) => ({ time: typeof x.time === "string" ? x.time : "", text: x.text }));
    }
  }
  return out;
}

function CalendarWidget() {
  const [rawMemos] = useLocalStorage<Record<string, unknown>>("webos.calendar.v1", {});
  const [rules] = useLocalStorage<CalRule[]>("webos.calendar.recurring.v1", []);
  const memos = useMemo(() => normalizeCalMemos(rawMemos), [rawMemos]);
  const today = new Date();
  const todayKey = calKeyOf(today.getFullYear(), today.getMonth(), today.getDate());
  const [view, setView] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [selected, setSelected] = useState(todayKey);

  const ruleHits = (date: Date): CalRule[] =>
    rules.filter((r) =>
      r.kind === "weekly" ? r.weekday === date.getDay() : r.day === date.getDate(),
    );
  const hasMark = (key: string, date: Date) =>
    (memos[key]?.length ?? 0) > 0 || ruleHits(date).length > 0;

  const firstDow = new Date(view.y, view.m, 1).getDay();
  const daysInMonth = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(view.y, view.m, d));

  const move = (dm: number) =>
    setView((v) => {
      const nd = new Date(v.y, v.m + dm, 1);
      return { y: nd.getFullYear(), m: nd.getMonth() };
    });

  const selDate = (() => {
    const [y, m, d] = selected.split("-").map(Number);
    return new Date(y, (m ?? 1) - 1, d ?? 1);
  })();
  const selItems = [
    ...(memos[selected] ?? []).map((i) => ({ time: i.time, text: i.text })),
    ...ruleHits(selDate).map((r) => ({ time: r.time, text: r.text })),
  ].slice(0, 4);

  const navBtn =
    "min-h-10 min-w-10 rounded-lg px-2 text-base text-slate-200 hover:bg-white/10 active:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300";

  return (
    <div>
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold">
          {view.y}
          {t("年")} {view.m + 1}
          {t("月")}
        </span>
        <span className="flex gap-1">
          <button type="button" className={navBtn} onClick={() => move(-1)} aria-label={t("前の月")}>
            ‹
          </button>
          <button
            type="button"
            className={navBtn}
            onClick={() => {
              setView({ y: today.getFullYear(), m: today.getMonth() });
              setSelected(todayKey);
            }}
            aria-label={t("今月へ")}
          >
            •
          </button>
          <button type="button" className={navBtn} onClick={() => move(1)} aria-label={t("次の月")}>
            ›
          </button>
        </span>
      </div>
      <div className="mt-1 grid grid-cols-7 text-center text-xs text-slate-300">
        {WEEK_JA.map((w, i) => (
          <div key={w} className={i === 0 ? "py-1 text-rose-300" : i === 6 ? "py-1 text-sky-300" : "py-1"}>
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((date, i) => {
          if (!date) return <div key={`e${i}`} />;
          const key = calKeyOf(date.getFullYear(), date.getMonth(), date.getDate());
          const isToday = key === todayKey;
          const isSel = key === selected;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setSelected(key)}
              aria-label={`${date.getMonth() + 1}/${date.getDate()}`}
              aria-pressed={isSel}
              className="flex min-h-10 flex-col items-center justify-center rounded-lg hover:bg-white/10 active:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
            >
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[13px] tabular-nums ${
                  isToday
                    ? "bg-sky-500 font-bold text-white"
                    : isSel
                      ? "bg-white/25 font-semibold text-white"
                      : "text-slate-100"
                }`}
              >
                {date.getDate()}
              </span>
              <span
                className={`mt-0.5 h-1 w-1 rounded-full ${hasMark(key, date) ? "bg-amber-300" : "bg-transparent"}`}
              />
            </button>
          );
        })}
      </div>
      <div className="mt-2 border-t border-white/10 pt-2">
        <p className="text-xs text-slate-300">
          {selDate.getMonth() + 1}/{selDate.getDate()} ({WEEK_JA[selDate.getDay()]})
          {selected === todayKey ? ` · ${t("今日")}` : ""}
        </p>
        {selItems.length === 0 ? (
          <p className="mt-0.5 text-[13px] text-slate-300">{t("予定はありません")}</p>
        ) : (
          <ul className="mt-0.5 space-y-0.5">
            {selItems.map((it, i) => (
              <li key={i} className="truncate text-[13px] text-slate-100">
                {it.time ? <span className="mr-1 tabular-nums text-slate-300">{it.time}</span> : null}
                {it.text}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ---------- todo: the Todo app's open items, checkable in place ---------- */

interface TodoItemW {
  id: number;
  text: string;
  done: boolean;
  createdAt: string;
  due?: string;
  priority?: string;
  completedAt?: string;
}

function TodoWidget() {
  const [items, setItems] = useLocalStorage<TodoItemW[]>("webos.todo.items", []);
  const wm = useWindowManager();
  const todayStr = new Date().toLocaleDateString("sv-SE");
  const active = items.filter((i) => !i.done);
  const prioRank = (p?: string) => (p === "high" ? 0 : p === "low" ? 2 : 1);
  const sorted = [...active].sort((a, b) => {
    const ad = a.due ?? "9999-99-99";
    const bd = b.due ?? "9999-99-99";
    if (ad !== bd) return ad < bd ? -1 : 1;
    if (prioRank(a.priority) !== prioRank(b.priority))
      return prioRank(a.priority) - prioRank(b.priority);
    return String(b.createdAt).localeCompare(String(a.createdAt));
  });
  const shownItems = sorted.slice(0, 5);
  const toggle = (id: number) =>
    setItems(
      items.map((i) =>
        i.id === id
          ? {
              ...i,
              done: !i.done,
              completedAt: !i.done ? new Date().toISOString() : undefined,
            }
          : i,
      ),
    );
  const openTodo = () => {
    const app = appById("todo");
    if (app) wm.openWindow(app.id, appTitle(app), app.icon);
  };
  return (
    <div>
      {shownItems.length === 0 ? (
        <p className="text-[13px] leading-relaxed text-slate-200">
          {t("未完了のやることはありません")}
        </p>
      ) : (
        <ul className="space-y-0.5">
          {shownItems.map((item) => {
            const overdue = !!item.due && item.due < todayStr;
            const dueToday = item.due === todayStr;
            return (
              <li key={item.id}>
                <button type="button" className={ROW_BTN} onClick={() => toggle(item.id)}>
                  <span
                    aria-hidden="true"
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-slate-300 text-xs text-transparent"
                  >
                    <LucideGlyph name="check" size={12} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13px] text-slate-100">
                    {item.text}
                  </span>
                  {item.due && (
                    <span
                      className={`shrink-0 text-xs tabular-nums ${overdue ? "font-semibold text-rose-300" : dueToday ? "font-semibold text-amber-300" : "text-slate-300"}`}
                    >
                      {overdue ? `${t("期限切れ")} ` : ""}
                      {item.due.slice(5).replace("-", "/")}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <span className="text-xs text-slate-300">
          {t("未完了")} {active.length} {t("件")}
        </span>
        <button
          type="button"
          onClick={openTodo}
          className="min-h-10 rounded-lg px-3 text-[13px] text-sky-300 hover:bg-white/10 active:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
        >
          {t("タスクリストを開く")}
        </button>
      </div>
    </div>
  );
}

/* ---------- world clock ---------- */

const WORLD_CITIES: { label: string; tz: string }[] = [
  { label: "東京", tz: "Asia/Tokyo" },
  { label: "上海", tz: "Asia/Shanghai" },
  { label: "ロンドン", tz: "Europe/London" },
  { label: "ニューヨーク", tz: "America/New_York" },
  { label: "ロサンゼルス", tz: "America/Los_Angeles" },
];

function WorldClockWidget() {
  const now = useClock();
  const localDay = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
  return (
    <ul className="space-y-1.5">
      {WORLD_CITIES.map((c) => {
        let time = "—";
        let dayLabel = "";
        try {
          time = new Intl.DateTimeFormat("ja-JP", {
            timeZone: c.tz,
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          }).format(now);
          const parts = new Intl.DateTimeFormat("ja-JP", {
            timeZone: c.tz,
            year: "numeric",
            month: "numeric",
            day: "numeric",
          }).formatToParts(now);
          const get = (ty: string) => Number(parts.find((p) => p.type === ty)?.value ?? 0);
          const dayNum = get("year") * 10000 + get("month") * 100 + get("day");
          dayLabel =
            dayNum === localDay ? t("今日") : dayNum > localDay ? t("明日") : t("昨日");
        } catch {
          /* unknown timezone — row shows a dash */
        }
        return (
          <li key={c.tz} className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className="text-slate-200">{t(c.label)}</span>
            <span className="tabular-nums">
              <span className="mr-2 text-xs text-slate-300">{dayLabel}</span>
              <span className="text-base font-medium">{time}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- countdown to a chosen date ---------- */

interface CountdownState {
  date: string;
  label: string;
}

function CountdownWidget() {
  const [cfg, setCfg] = useLocalStorage<CountdownState>(
    "webos.desktopWidgets.countdown.v1",
    { date: "", label: "" },
  );
  const [editing, setEditing] = useState(false);
  const [dDate, setDDate] = useState(cfg.date);
  const [dLabel, setDLabel] = useState(cfg.label);

  const today = new Date();
  const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let days: number | null = null;
  if (cfg.date) {
    const [y, m, d] = cfg.date.split("-").map(Number);
    if (y && m && d) {
      days = Math.round(
        (new Date(y, m - 1, d).getTime() - todayMid.getTime()) / 86400000,
      );
    }
  }

  if (editing) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setCfg({ date: dDate, label: dLabel.trim() });
          setEditing(false);
        }}
        className="space-y-2"
      >
        <label className="block">
          <span className="text-xs text-slate-300">{t("目標日")}</span>
          <input
            type="date"
            value={dDate}
            onChange={(e) => setDDate(e.target.value)}
            className="mt-0.5 min-h-10 w-full rounded-lg bg-white/10 px-2 text-base text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
          />
        </label>
        <label className="block">
          <span className="text-xs text-slate-300">{t("名前")}</span>
          <input
            type="text"
            value={dLabel}
            onChange={(e) => setDLabel(e.target.value)}
            placeholder={t("例：旅行")}
            className="mt-0.5 min-h-10 w-full rounded-lg bg-white/10 px-2 text-base text-white placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
          />
        </label>
        <div className="flex gap-2">
          <button
            type="submit"
            className="min-h-10 flex-1 rounded-lg bg-sky-600 px-3 text-sm font-medium text-white hover:bg-sky-500 active:bg-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
          >
            {t("保存")}
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="min-h-10 flex-1 rounded-lg bg-white/10 px-3 text-sm text-slate-100 hover:bg-white/20 active:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
          >
            {t("キャンセル")}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div>
      {days === null ? (
        <p className="text-[13px] leading-relaxed text-slate-200">
          {t("目標日を設定すると、残り日数をここに表示します")}
        </p>
      ) : (
        <>
          <p className="truncate text-[13px] text-slate-200">
            {cfg.label || t("目標日")}（{cfg.date.replaceAll("-", "/")}）
          </p>
          {days > 0 ? (
            <p className="mt-1 text-3xl font-semibold leading-tight">
              {t("あと")} <span className="tabular-nums">{days}</span> {t("日")}
            </p>
          ) : days === 0 ? (
            <p className="mt-1 text-3xl font-semibold leading-tight">{t("今日です")}</p>
          ) : (
            <p className="mt-1 text-3xl font-semibold leading-tight">
              <span className="tabular-nums">{-days}</span> {t("日過ぎました")}
            </p>
          )}
        </>
      )}
      <button
        type="button"
        onClick={() => {
          setDDate(cfg.date);
          setDLabel(cfg.label);
          setEditing(true);
        }}
        className="mt-2 min-h-10 rounded-lg px-3 text-[13px] text-sky-300 hover:bg-white/10 active:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
      >
        {cfg.date ? t("目標日を変更") : t("目標日を設定")}
      </button>
    </div>
  );
}

/* ---------- stopwatch / timer ---------- */

function fmtSw(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const tenth = Math.floor((ms % 1000) / 100);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${tenth}`;
}
function fmtTm(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function TimerWidget() {
  const [mode, setMode] = useState<"sw" | "tm">("sw");
  // stopwatch
  const [swMs, setSwMs] = useState(0);
  const [swRun, setSwRun] = useState(false);
  const swRef = useRef({ start: 0, acc: 0 });
  useEffect(() => {
    if (!swRun) return;
    const iv = window.setInterval(
      () => setSwMs(swRef.current.acc + (Date.now() - swRef.current.start)),
      100,
    );
    return () => window.clearInterval(iv);
  }, [swRun]);
  const swToggle = () => {
    if (swRun) {
      swRef.current.acc += Date.now() - swRef.current.start;
      setSwMs(swRef.current.acc);
      setSwRun(false);
    } else {
      swRef.current.start = Date.now();
      setSwRun(true);
    }
  };
  const swReset = () => {
    setSwRun(false);
    swRef.current = { start: 0, acc: 0 };
    setSwMs(0);
  };
  // countdown timer
  const [tmMin, setTmMin] = useState("5");
  const [tmLeft, setTmLeft] = useState<number | null>(null);
  const [tmDone, setTmDone] = useState(false);
  const tmEndRef = useRef(0);
  useEffect(() => {
    if (tmLeft === null || tmDone) return;
    const iv = window.setInterval(() => {
      const left = Math.max(0, Math.round((tmEndRef.current - Date.now()) / 1000));
      setTmLeft(left);
      if (left <= 0) {
        window.clearInterval(iv);
        setTmDone(true);
        postNotification("clock", t("タイマー"), t("時間になりました"));
      }
    }, 250);
    return () => window.clearInterval(iv);
  }, [tmLeft !== null, tmDone]); // eslint-disable-line react-hooks/exhaustive-deps
  const tmStart = () => {
    const min = Math.min(999, Math.max(1, Math.floor(Number(tmMin) || 0)));
    if (min <= 0) return;
    tmEndRef.current = Date.now() + min * 60 * 1000;
    setTmLeft(min * 60);
    setTmDone(false);
  };
  const tmCancel = () => {
    setTmLeft(null);
    setTmDone(false);
  };

  const tabBtn = (active: boolean) =>
    `min-h-10 flex-1 rounded-lg px-2 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 ${
      active
        ? "bg-white/20 font-semibold text-white"
        : "text-slate-300 hover:bg-white/10 active:bg-white/20"
    }`;
  const actBtn =
    "min-h-10 flex-1 rounded-lg bg-white/10 px-3 text-sm text-slate-100 hover:bg-white/20 active:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300";

  return (
    <div>
      <div className="flex gap-1" role="tablist" aria-label={t("タイマーの種類")}>
        <button type="button" role="tab" aria-selected={mode === "sw"} className={tabBtn(mode === "sw")} onClick={() => setMode("sw")}>
          {t("ストップウォッチ")}
        </button>
        <button type="button" role="tab" aria-selected={mode === "tm"} className={tabBtn(mode === "tm")} onClick={() => setMode("tm")}>
          {t("タイマー")}
        </button>
      </div>
      {mode === "sw" ? (
        <div className="mt-2">
          <p className="text-center text-3xl font-semibold tabular-nums leading-tight">
            {fmtSw(swMs)}
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" className={actBtn} onClick={swToggle}>
              {swRun ? t("ストップ") : t("スタート")}
            </button>
            <button type="button" className={actBtn} onClick={swReset}>
              {t("リセット")}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2">
          {tmLeft === null ? (
            <div className="flex items-center gap-2">
              <label className="flex flex-1 items-center gap-2">
                <span className="sr-only">{t("分数")}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={tmMin}
                  onChange={(e) => setTmMin(e.target.value.replace(/[^0-9]/g, ""))}
                  className="min-h-10 w-full rounded-lg bg-white/10 px-2 text-center text-base tabular-nums text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
                />
                <span className="text-sm text-slate-200">{t("分")}</span>
              </label>
              <button type="button" className={actBtn} onClick={tmStart}>
                {t("スタート")}
              </button>
            </div>
          ) : (
            <div>
              <p
                className={`text-center text-3xl font-semibold tabular-nums leading-tight ${tmDone ? "text-amber-300" : ""}`}
                role={tmDone ? "alert" : undefined}
              >
                {tmDone ? t("時間です") : fmtTm(tmLeft)}
              </p>
              <div className="mt-2 flex gap-2">
                <button type="button" className={actBtn} onClick={tmCancel}>
                  {tmDone ? t("閉じる") : t("キャンセル")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- battery (standalone, larger than the system row) ---------- */

function BatteryWidget() {
  const [bat, setBat] = useState<{ level: number; charging: boolean } | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let b: BatteryLike | null = null;
    let sync: (() => void) | null = null;
    let alive = true;
    const nav = navigator as unknown as { getBattery?: () => Promise<BatteryLike> };
    if (typeof nav.getBattery !== "function") {
      setUnavailable(true);
      return;
    }
    nav
      .getBattery()
      .then((got) => {
        if (!alive) return;
        b = got;
        sync = () => setBat({ level: got.level, charging: got.charging });
        sync();
        got.addEventListener("levelchange", sync);
        got.addEventListener("chargingchange", sync);
      })
      .catch(() => {
        if (alive) setUnavailable(true);
      });
    return () => {
      alive = false;
      if (b && sync) {
        b.removeEventListener("levelchange", sync);
        b.removeEventListener("chargingchange", sync);
      }
    };
  }, []);

  if (unavailable) {
    return (
      <p className="text-[13px] leading-relaxed text-slate-200">
        {t("この環境ではバッテリー情報を取得できません")}
      </p>
    );
  }
  if (!bat) return <p className="text-sm text-slate-300">{t("読み込み中…")}</p>;
  const pct = Math.round(bat.level * 100);
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span className="text-4xl font-semibold tabular-nums leading-none">{pct}%</span>
        <span className="text-sm text-slate-200">
          {bat.charging ? <span className="inline-flex items-center gap-1"><LucideGlyph name="zap" size={13} /> {t("充電中")}</span> : t("放電中")}
        </span>
      </div>
      <div
        className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-white/15"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t("バッテリー残量")}
      >
        <div
          className={`h-full rounded-full ${pct <= 20 ? "bg-rose-400" : pct <= 50 ? "bg-amber-300" : "bg-emerald-400"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

/* ---------- storage: VFS usage + origin estimate ---------- */

function StorageWidget() {
  const [vfs, setVfs] = useState<{ count: number; bytes: number } | null>(null);
  const [est, setEst] = useState<{ usage: number; quota: number } | null>(null);
  useEffect(() => {
    let alive = true;
    vfsList()
      .then((files) => {
        if (!alive) return;
        setVfs({
          count: files.length,
          bytes: files.reduce((s, f) => s + vfsFileSize(f), 0),
        });
      })
      .catch(() => {
        if (alive) setVfs({ count: 0, bytes: 0 });
      });
    if (navigator.storage && typeof navigator.storage.estimate === "function") {
      navigator.storage
        .estimate()
        .then((e) => {
          if (alive && typeof e.usage === "number" && typeof e.quota === "number")
            setEst({ usage: e.usage, quota: e.quota });
        })
        .catch(() => {
          /* estimate unavailable — VFS rows still show */
        });
    }
    return () => {
      alive = false;
    };
  }, []);
  return (
    <dl className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <dt className="text-slate-300">{t("ファイル数")}</dt>
        <dd className="tabular-nums font-medium">
          {vfs === null ? "…" : `${vfs.count} ${t("件")}`}
        </dd>
      </div>
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <dt className="text-slate-300">{t("ファイル容量")}</dt>
        <dd className="tabular-nums font-medium">
          {vfs === null ? "…" : formatBytes(vfs.bytes)}
        </dd>
      </div>
      {est && est.quota > 0 && (
        <>
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <dt className="text-slate-300">{t("全体の使用量")}</dt>
            <dd className="tabular-nums font-medium">
              {formatBytes(est.usage)} / {formatBytes(est.quota)}
            </dd>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-sky-400"
              style={{ width: `${Math.min(100, (est.usage / est.quota) * 100)}%` }}
            />
          </div>
        </>
      )}
    </dl>
  );
}

/* ---------- supporter points ---------- */

/** Usage streak widget (2026-12-18, C-3): consecutive days,
 * boot totals and stored-data size from lib/usageStats. */
function StreakWidget() {
  const stats = useUsageStats();
  const today = stats.days[stats.lastDate];
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span className="text-4xl font-semibold tabular-nums leading-none">
          {stats.currentStreak}
        </span>
        <span className="text-sm text-slate-200">{t("日連続")}</span>
      </div>
      <dl className="mt-2 space-y-1.5">
        <div className="flex items-baseline justify-between gap-3 text-[13px]">
          <dt className="text-slate-300">{t("最長記録")}</dt>
          <dd className="tabular-nums font-medium">
            {stats.longestStreak} {t("日")}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 text-[13px]">
          <dt className="text-slate-300">{t("累計の起動回数")}</dt>
          <dd className="tabular-nums font-medium">
            {stats.totalBoots} {t("回")}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 text-[13px]">
          <dt className="text-slate-300">{t("保存データの量")}</dt>
          <dd className="tabular-nums font-medium">
            {today ? formatBytes(today.bytes) : "—"}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function PointsWidget() {
  const state = useSupporterState();
  const wm = useWindowManager();
  const balance = supporterBalance(state);
  const openSupport = () => {
    const app = appById("support");
    if (app) wm.openWindow(app.id, appTitle(app), app.icon);
  };
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span className="text-4xl font-semibold tabular-nums leading-none">
          {balance.toLocaleString()}
        </span>
        <span className="text-sm text-slate-200">pt</span>
      </div>
      <dl className="mt-2 space-y-1.5">
        <div className="flex items-baseline justify-between gap-3 text-[13px]">
          <dt className="text-slate-300">{t("累積")}</dt>
          <dd className="tabular-nums font-medium">{state.score.toLocaleString()} pt</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 text-[13px]">
          <dt className="text-slate-300">{t("広告ゲート通過")}</dt>
          <dd className="tabular-nums font-medium">
            {state.passes} {t("回")}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 text-[13px]">
          <dt className="text-slate-300">{t("解放した壁紙")}</dt>
          <dd className="tabular-nums font-medium">
            {state.wallpapers.length} {t("種")}
          </dd>
        </div>
      </dl>
      <button
        type="button"
        onClick={openSupport}
        className="mt-2 min-h-10 rounded-lg px-3 text-[13px] text-sky-300 hover:bg-white/10 active:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
      >
        {t("応援・寄付で交換する")}
      </button>
    </div>
  );
}

/* ---------- recent / top apps (launch ledger shortcuts) ---------- */

function AppRowsWidget({ mode }: { mode: "recent" | "top" }) {
  const recents = useRecents();
  const wm = useWindowManager();
  const entries = [...recents]
    .sort((a, b) => (mode === "recent" ? b.last - a.last : b.count - a.count))
    .slice(0, 6)
    .map((r) => ({ entry: r, app: appById(r.appId) }))
    .filter((x) => !!x.app);
  if (entries.length === 0) {
    return (
      <p className="text-[13px] leading-relaxed text-slate-200">
        {t("まだアプリを開いていません")}
      </p>
    );
  }
  return (
    <ul className="space-y-0.5">
      {entries.map(({ entry, app }) => (
        <li key={entry.appId}>
          <button
            type="button"
            className={ROW_BTN}
            onClick={() => app && wm.openWindow(app.id, appTitle(app), app.icon)}
          >
            <AppIcon appId={entry.appId} size={28} />
            <span className="min-w-0 flex-1 truncate text-[13px] text-slate-100">
              {app ? appTitle(app) : entry.appId}
            </span>
            {mode === "top" && (
              <span className="shrink-0 text-xs tabular-nums text-slate-300">
                {entry.count} {t("回")}
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ---------- photo frame: slideshow of VFS images ---------- */

interface PhotoSlide {
  id: string;
  name: string;
  url: string;
}

function PhotoWidget() {
  const [slides, setSlides] = useState<PhotoSlide[] | null>(null);
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    let alive = true;
    vfsList()
      .then((files) => {
        if (!alive) return;
        const imgs = files
          .filter(
            (f) =>
              f.encoding === "base64" &&
              typeof f.mime === "string" &&
              f.mime.startsWith("image/") &&
              !f.locked &&
              f.content.length > 0 &&
              f.content.length < 3_500_000,
          )
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .slice(0, 12)
          .map((f) => ({
            id: f.id,
            name: f.name,
            url: `data:${f.mime};base64,${f.content}`,
          }));
        setSlides(imgs);
      })
      .catch(() => {
        if (alive) setSlides([]);
      });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (!slides || slides.length < 2) return;
    const iv = window.setInterval(
      () => setIdx((i) => (i + 1) % slides.length),
      6000,
    );
    return () => window.clearInterval(iv);
  }, [slides]);

  if (slides === null) return <p className="text-sm text-slate-300">{t("読み込み中…")}</p>;
  if (slides.length === 0) {
    return (
      <p className="text-[13px] leading-relaxed text-slate-200">
        {t("表示できる画像がありません。ファイルに画像を保存すると、ここでスライド表示します")}
      </p>
    );
  }
  const cur = slides[Math.min(idx, slides.length - 1)];
  const navBtn =
    "min-h-10 min-w-10 rounded-lg px-2 text-base text-slate-200 hover:bg-white/10 active:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300";
  return (
    <figure>
      <img
        src={cur.url}
        alt={cur.name}
        className="h-36 w-full rounded-lg object-cover outline outline-1 -outline-offset-1 outline-white/10"
        draggable={false}
      />
      <figcaption className="mt-1.5 flex items-center justify-between gap-2">
        <span className="min-w-0 flex-1 truncate text-xs text-slate-300">{cur.name}</span>
        {slides.length > 1 && (
          <span className="flex shrink-0 gap-1">
            <button
              type="button"
              className={navBtn}
              aria-label={t("前の写真")}
              onClick={() => setIdx((i) => (i - 1 + slides.length) % slides.length)}
            >
              ‹
            </button>
            <button
              type="button"
              className={navBtn}
              aria-label={t("次の写真")}
              onClick={() => setIdx((i) => (i + 1) % slides.length)}
            >
              ›
            </button>
          </span>
        )}
      </figcaption>
    </figure>
  );
}

/* ================= live-info widgets (2026-12-15) ================= */

/* ---------- earthquakes: P2P地震情報 (key-free, JMA-sourced) ---------- */

interface QuakeItem {
  scale: number;
  place: string;
  mag: number | null;
  time: string;
}

function quakeScaleLabel(scale: number): string {
  switch (scale) {
    case 10: return "1";
    case 20: return "2";
    case 30: return "3";
    case 40: return "4";
    case 45: return "5弱";
    case 50: return "5強";
    case 55: return "6弱";
    case 60: return "6強";
    case 70: return "7";
    default: return "—";
  }
}

async function fetchQuakes(): Promise<QuakeItem[]> {
  const r = await fetch("https://api.p2pquake.net/v2/history?codes=551&limit=5");
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const arr = (await r.json()) as {
    earthquake?: {
      maxScale?: number;
      time?: string;
      hypocenter?: { name?: string; magnitude?: number };
    };
  }[];
  const items = arr
    .filter((x) => !!x.earthquake)
    .map((x) => ({
      scale: x.earthquake?.maxScale ?? -1,
      place: x.earthquake?.hypocenter?.name ?? "",
      mag:
        typeof x.earthquake?.hypocenter?.magnitude === "number"
          ? x.earthquake.hypocenter.magnitude
          : null,
      time: x.earthquake?.time ?? "",
    }))
    .filter((q) => q.scale > 0 && q.place);
  if (items.length === 0) throw new Error("no quake data");
  return items;
}

function QuakeWidget() {
  const box = useRemoteData<QuakeItem[]>("quake", 15 * 60 * 1000, fetchQuakes);
  if (!box.data) {
    if (box.failed)
      return <RemoteError label={t("地震情報を取得できませんでした")} onRetry={box.reload} />;
    return <p className="text-sm text-slate-300">{t("読み込み中…")}</p>;
  }
  return (
    <div>
      <ul className="space-y-1.5">
        {box.data.map((q, i) => (
          <li key={i} className="flex items-center gap-2.5">
            <span
              className={`flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg bg-white/10 leading-none ${
                q.scale >= 50
                  ? "text-rose-300"
                  : q.scale >= 45
                    ? "text-orange-300"
                    : q.scale >= 30
                      ? "text-amber-300"
                      : "text-slate-100"
              }`}
            >
              <span className="text-[10px]">{t("震度")}</span>
              <span className="text-base font-bold">{quakeScaleLabel(q.scale)}</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-slate-100">
                {q.place}
              </span>
              <span className="block text-xs tabular-nums text-slate-300">
                {q.time.slice(5, 16)}
                {q.mag !== null ? ` · M${q.mag.toFixed(1)}` : ""}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {box.failed && <StaleNote at={box.at} />}
    </div>
  );
}

/* ---------- JMA warnings for the weather place's prefecture ---------- */

/** [name, warning-file code (= JIS code + "0000"), lat, lon]. */
const PREFECTURES: { name: string; code: string; lat: number; lon: number }[] = [
  { name: "北海道", code: "010000", lat: 43.06, lon: 141.35 },
  { name: "青森県", code: "020000", lat: 40.82, lon: 140.74 },
  { name: "岩手県", code: "030000", lat: 39.7, lon: 141.15 },
  { name: "宮城県", code: "040000", lat: 38.27, lon: 140.87 },
  { name: "秋田県", code: "050000", lat: 39.72, lon: 140.1 },
  { name: "山形県", code: "060000", lat: 38.24, lon: 140.36 },
  { name: "福島県", code: "070000", lat: 37.75, lon: 140.47 },
  { name: "茨城県", code: "080000", lat: 36.34, lon: 140.45 },
  { name: "栃木県", code: "090000", lat: 36.57, lon: 139.88 },
  { name: "群馬県", code: "100000", lat: 36.39, lon: 139.06 },
  { name: "埼玉県", code: "110000", lat: 35.86, lon: 139.65 },
  { name: "千葉県", code: "120000", lat: 35.61, lon: 140.12 },
  { name: "東京都", code: "130000", lat: 35.69, lon: 139.69 },
  { name: "神奈川県", code: "140000", lat: 35.45, lon: 139.64 },
  { name: "新潟県", code: "150000", lat: 37.9, lon: 139.06 },
  { name: "富山県", code: "160000", lat: 36.7, lon: 137.21 },
  { name: "石川県", code: "170000", lat: 36.59, lon: 136.63 },
  { name: "福井県", code: "180000", lat: 36.07, lon: 136.22 },
  { name: "山梨県", code: "190000", lat: 35.66, lon: 138.57 },
  { name: "長野県", code: "200000", lat: 36.65, lon: 138.18 },
  { name: "岐阜県", code: "210000", lat: 35.39, lon: 136.72 },
  { name: "静岡県", code: "220000", lat: 34.98, lon: 138.38 },
  { name: "愛知県", code: "230000", lat: 35.18, lon: 136.91 },
  { name: "三重県", code: "240000", lat: 34.73, lon: 136.51 },
  { name: "滋賀県", code: "250000", lat: 35.0, lon: 135.87 },
  { name: "京都府", code: "260000", lat: 35.02, lon: 135.76 },
  { name: "大阪府", code: "270000", lat: 34.69, lon: 135.5 },
  { name: "兵庫県", code: "280000", lat: 34.69, lon: 135.18 },
  { name: "奈良県", code: "290000", lat: 34.69, lon: 135.83 },
  { name: "和歌山県", code: "300000", lat: 34.23, lon: 135.17 },
  { name: "鳥取県", code: "310000", lat: 35.5, lon: 134.24 },
  { name: "島根県", code: "320000", lat: 35.47, lon: 133.05 },
  { name: "岡山県", code: "330000", lat: 34.66, lon: 133.92 },
  { name: "広島県", code: "340000", lat: 34.4, lon: 132.46 },
  { name: "山口県", code: "350000", lat: 34.19, lon: 131.47 },
  { name: "徳島県", code: "360000", lat: 34.07, lon: 134.56 },
  { name: "香川県", code: "370000", lat: 34.34, lon: 134.04 },
  { name: "愛媛県", code: "380000", lat: 33.84, lon: 132.77 },
  { name: "高知県", code: "390000", lat: 33.55, lon: 133.53 },
  { name: "福岡県", code: "400000", lat: 33.61, lon: 130.42 },
  { name: "佐賀県", code: "410000", lat: 33.25, lon: 130.3 },
  { name: "長崎県", code: "420000", lat: 32.74, lon: 129.87 },
  { name: "熊本県", code: "430000", lat: 32.79, lon: 130.74 },
  { name: "大分県", code: "440000", lat: 33.24, lon: 131.61 },
  { name: "宮崎県", code: "450000", lat: 31.91, lon: 131.42 },
  { name: "鹿児島県", code: "460000", lat: 31.59, lon: 130.56 },
  { name: "沖縄県", code: "470000", lat: 26.21, lon: 127.68 },
];

interface JmaWarningData {
  pref: string;
  headline: string;
  activeAreas: number;
  reportAt: string;
}

async function fetchJmaWarnings(): Promise<JmaWarningData> {
  const place = weatherPlace();
  let best = PREFECTURES[0];
  let bd = Infinity;
  for (const p of PREFECTURES) {
    const d = (p.lat - place.latitude) ** 2 + (p.lon - place.longitude) ** 2;
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  // Hokkaido's warnings are published per sub-prefecture file;
  // try the known candidates until one answers.
  const codes =
    best.code === "010000"
      ? ["160100", "160200", "160300", "110000", "010000"]
      : [best.code];
  let json: {
    headlineText?: string;
    reportDatetime?: string;
    areaTypes?: { areas?: { warnings?: { code?: string }[] }[] }[];
  } | null = null;
  for (const c of codes) {
    const r = await fetch(`https://www.jma.go.jp/bosai/warning/data/warning/${c}.json`);
    if (r.ok) {
      json = await r.json();
      break;
    }
  }
  if (!json) throw new Error("jma warnings unavailable");
  const areas = json.areaTypes?.[0]?.areas ?? [];
  const activeAreas = areas.filter((a) =>
    (a.warnings ?? []).some((w) => typeof w.code === "string"),
  ).length;
  return {
    pref: best.name,
    headline: json.headlineText ?? "",
    activeAreas,
    reportAt: json.reportDatetime ?? "",
  };
}

function JmaWarningWidget() {
  const box = useRemoteData<JmaWarningData>("jma", 30 * 60 * 1000, fetchJmaWarnings);
  if (!box.data) {
    if (box.failed)
      return <RemoteError label={t("警報・注意報を取得できませんでした")} onRetry={box.reload} />;
    return <p className="text-sm text-slate-300">{t("読み込み中…")}</p>;
  }
  const d = box.data;
  return (
    <div>
      {d.activeAreas === 0 ? (
        <p className="text-[13px] leading-relaxed text-slate-200">
          {t(d.pref)}
          {t("に警報・注意報は発表されていません")}
        </p>
      ) : (
        <>
          <p className="text-[13px] font-semibold leading-relaxed text-amber-300">
            <span className="inline-flex items-center gap-1"><LucideGlyph name="triangle-alert" size={13} /> {t(d.pref)} — {d.activeAreas} {t("地域で発表中")}</span>
          </p>
          {d.headline && (
            <p className="mt-1 text-[13px] leading-relaxed text-slate-100">{d.headline}</p>
          )}
        </>
      )}
      {d.reportAt && (
        <p className="mt-1.5 text-xs tabular-nums text-slate-300">
          {d.reportAt.slice(0, 10)} {d.reportAt.slice(11, 16)} {t("発表")}
        </p>
      )}
      {box.failed && <StaleNote at={box.at} />}
    </div>
  );
}

/* ---------- life indices: local heuristics over Open-Meteo data ---------- */

interface LifeIndexData {
  laundry: string;
  umbrella: string;
  clothing: string;
  uvLabel: string;
  uvAdvice: string;
}

async function fetchLifeIndex(): Promise<LifeIndexData> {
  const place = weatherPlace();
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
    `&current=relative_humidity_2m` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,wind_speed_10m_max` +
    `&timezone=${encodeURIComponent(place.timezone)}&forecast_days=1`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const d = (await r.json()) as {
    current: { relative_humidity_2m: number };
    daily: {
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_probability_max?: (number | null)[];
      uv_index_max: number[];
      wind_speed_10m_max: number[];
    };
  };
  const pop = d.daily.precipitation_probability_max?.[0] ?? 0;
  const humidity = d.current.relative_humidity_2m;
  const wind = d.daily.wind_speed_10m_max[0] ?? 0;
  const tMax = d.daily.temperature_2m_max[0];
  const tMin = d.daily.temperature_2m_min[0];
  const uv = d.daily.uv_index_max[0] ?? 0;

  let laundryScore = 100 - pop * 0.8 - Math.max(0, humidity - 55) * 1.1 + (wind >= 3 ? 6 : 0);
  laundryScore = Math.max(0, Math.min(100, laundryScore));
  const laundry =
    laundryScore >= 80
      ? t("よく乾く")
      : laundryScore >= 60
        ? t("乾く")
        : laundryScore >= 40
          ? t("やや乾きにくい")
          : laundryScore >= 20
            ? t("乾きにくい")
            : t("外干しは避けたい");
  const umbrella =
    pop >= 70
      ? t("傘は必須")
      : pop >= 40
        ? t("傘があると安心")
        : pop >= 20
          ? t("折りたたみ傘があると安心")
          : t("傘は不要");
  let clothing =
    tMax >= 30
      ? t("半袖で過ごせる")
      : tMax >= 25
        ? t("半袖＋薄い羽織り")
        : tMax >= 20
          ? t("長袖シャツ")
          : tMax >= 16
            ? t("薄手のジャケット")
            : tMax >= 11
              ? t("コート")
              : t("厚手のコート");
  if (tMax - tMin >= 8) clothing += `（${t("朝晩は冷える")}）`;
  const uvLabel =
    uv < 3 ? t("弱い") : uv < 6 ? t("中程度") : uv < 8 ? t("強い") : uv < 11 ? t("非常に強い") : t("危険");
  const uvAdvice = uv >= 6 ? t("帽子と日焼け止めを") : uv >= 3 ? t("日焼け止めを") : "";
  return { laundry, umbrella, clothing, uvLabel, uvAdvice };
}

function LifeIndexWidget() {
  const box = useRemoteData<LifeIndexData>("lifeindex", 30 * 60 * 1000, fetchLifeIndex);
  if (!box.data) {
    if (box.failed)
      return <RemoteError label={t("生活指数を取得できませんでした")} onRetry={box.reload} />;
    return <p className="text-sm text-slate-300">{t("読み込み中…")}</p>;
  }
  const d = box.data;
  const rows: { label: string; value: string }[] = [
    { label: t("洗濯"), value: d.laundry },
    { label: t("傘"), value: d.umbrella },
    { label: t("服装"), value: d.clothing },
    { label: "UV", value: d.uvAdvice ? `${d.uvLabel}（${d.uvAdvice}）` : d.uvLabel },
  ];
  return (
    <div>
      <dl className="space-y-1.5">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between gap-3 text-[13px]">
            <dt className="shrink-0 text-slate-300">{r.label}</dt>
            <dd className="text-right font-medium">{r.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1.5 text-xs text-slate-300">{t("天気データからの目安です")}</p>
      {box.failed && <StaleNote at={box.at} />}
    </div>
  );
}

/* ---------- air quality: Open-Meteo Air Quality (key-free) ---------- */

interface AqData {
  pm25: number;
  pm10: number;
  aqi: number;
}

async function fetchAirQuality(): Promise<AqData> {
  const place = weatherPlace();
  const url =
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${place.latitude}&longitude=${place.longitude}` +
    `&current=pm2_5,pm10,us_aqi&forecast_days=1`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const d = (await r.json()) as {
    current: { pm2_5: number; pm10: number; us_aqi: number };
  };
  return { pm25: d.current.pm2_5, pm10: d.current.pm10, aqi: d.current.us_aqi };
}

function AirQualityWidget() {
  const box = useRemoteData<AqData>("airquality", 30 * 60 * 1000, fetchAirQuality);
  if (!box.data) {
    if (box.failed)
      return <RemoteError label={t("大気質を取得できませんでした")} onRetry={box.reload} />;
    return <p className="text-sm text-slate-300">{t("読み込み中…")}</p>;
  }
  const d = box.data;
  const band =
    d.aqi <= 50
      ? { label: t("良い"), cls: "text-emerald-300" }
      : d.aqi <= 100
        ? { label: t("普通"), cls: "text-slate-100" }
        : d.aqi <= 150
          ? { label: t("やや注意"), cls: "text-amber-300" }
          : { label: t("注意"), cls: "text-rose-300" };
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span className="text-3xl font-semibold tabular-nums leading-none">
          {Math.round(d.aqi)}
        </span>
        <span className={`text-sm font-medium ${band.cls}`}>{band.label}</span>
        <span className="text-xs text-slate-300">AQI</span>
      </div>
      <dl className="mt-2 space-y-1.5">
        <div className="flex items-baseline justify-between gap-3 text-[13px]">
          <dt className="text-slate-300">PM2.5</dt>
          <dd className="tabular-nums font-medium">{d.pm25.toFixed(1)} µg/m³</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 text-[13px]">
          <dt className="text-slate-300">PM10</dt>
          <dd className="tabular-nums font-medium">{d.pm10.toFixed(1)} µg/m³</dd>
        </div>
      </dl>
      {box.failed && <StaleNote at={box.at} />}
    </div>
  );
}

/* ---------- FX: same key-free routes as the currency app ---------- */

interface FxData {
  usd: number;
  eur: number;
  gbp: number;
  date: string;
}

async function fetchFx(): Promise<FxData> {
  try {
    const r = await fetch("https://open.er-api.com/v6/latest/USD");
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = (await r.json()) as {
      rates: Record<string, number>;
      time_last_update_utc?: string;
    };
    if (!j.rates?.JPY) throw new Error("rates missing");
    return {
      usd: j.rates.JPY,
      eur: j.rates.JPY / j.rates.EUR,
      gbp: j.rates.JPY / j.rates.GBP,
      date: (j.time_last_update_utc ?? "").slice(0, 16),
    };
  } catch {
    const r = await fetch("https://api.frankfurter.dev/v1/latest?base=USD");
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = (await r.json()) as { rates: Record<string, number>; date?: string };
    if (!j.rates?.JPY) throw new Error("rates missing");
    return {
      usd: j.rates.JPY,
      eur: j.rates.JPY / j.rates.EUR,
      gbp: j.rates.JPY / j.rates.GBP,
      date: j.date ?? "",
    };
  }
}

function FxWidget() {
  const box = useRemoteData<FxData>("fx", 60 * 60 * 1000, fetchFx);
  if (!box.data) {
    if (box.failed)
      return <RemoteError label={t("為替を取得できませんでした")} onRetry={box.reload} />;
    return <p className="text-sm text-slate-300">{t("読み込み中…")}</p>;
  }
  const d = box.data;
  const rows: { label: string; value: number }[] = [
    { label: t("ドル円"), value: d.usd },
    { label: t("ユーロ円"), value: d.eur },
    { label: t("ポンド円"), value: d.gbp },
  ];
  return (
    <div>
      <dl className="space-y-1.5">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between gap-3 text-[13px]">
            <dt className="text-slate-300">{r.label}</dt>
            <dd className="tabular-nums text-base font-medium">¥{r.value.toFixed(2)}</dd>
          </div>
        ))}
      </dl>
      {d.date && <p className="mt-1.5 text-xs text-slate-300">{d.date}</p>}
      {box.failed && <StaleNote at={box.at} />}
    </div>
  );
}

/* ---------- crypto prices: CoinGecko free tier (no key) ---------- */

interface CryptoData {
  btc: number;
  btcCh: number;
  eth: number;
  ethCh: number;
}

async function fetchCrypto(): Promise<CryptoData> {
  const r = await fetch(
    "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=jpy&include_24hr_change=true",
  );
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = (await r.json()) as {
    bitcoin: { jpy: number; jpy_24h_change: number };
    ethereum: { jpy: number; jpy_24h_change: number };
  };
  return {
    btc: j.bitcoin.jpy,
    btcCh: j.bitcoin.jpy_24h_change,
    eth: j.ethereum.jpy,
    ethCh: j.ethereum.jpy_24h_change,
  };
}

function CryptoWidget() {
  const box = useRemoteData<CryptoData>("crypto", 30 * 60 * 1000, fetchCrypto);
  if (!box.data) {
    if (box.failed)
      return <RemoteError label={t("価格を取得できませんでした")} onRetry={box.reload} />;
    return <p className="text-sm text-slate-300">{t("読み込み中…")}</p>;
  }
  const d = box.data;
  const rows: { label: string; price: number; ch: number }[] = [
    { label: "BTC", price: d.btc, ch: d.btcCh },
    { label: "ETH", price: d.eth, ch: d.ethCh },
  ];
  return (
    <div>
      <dl className="space-y-1.5">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between gap-3 text-[13px]">
            <dt className="font-medium text-slate-200">{r.label}</dt>
            <dd className="tabular-nums">
              <span className="font-medium">¥{Math.round(r.price).toLocaleString()}</span>{" "}
              <span className={r.ch >= 0 ? "text-emerald-300" : "text-rose-300"}>
                {r.ch >= 0 ? "▲" : "▼"} {Math.abs(r.ch).toFixed(1)}%
              </span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-1.5 text-xs text-slate-300">{t("24時間の変動")} · CoinGecko</p>
      {box.failed && <StaleNote at={box.at} />}
    </div>
  );
}

/* ---------- news: RSS app cache, else NHK via the relay ---------- */

interface NewsItem {
  title: string;
  date: string;
  source: string;
}

async function fetchNews(): Promise<NewsItem[]> {
  try {
    const feeds = JSON.parse(localStorage.getItem("webos.rss.feeds") ?? "[]") as {
      id: string;
      title: string;
    }[];
    const arts = JSON.parse(localStorage.getItem("webos.rss.articles") ?? "[]") as {
      title: string;
      date: string;
      feedId: string;
    }[];
    if (Array.isArray(arts) && arts.length > 0) {
      const nameOf = (id: string) => feeds.find((f) => f.id === id)?.title ?? "RSS";
      return [...arts]
        .sort((a, b) => String(b.date).localeCompare(String(a.date)))
        .slice(0, 5)
        .map((a) => ({ title: a.title, date: a.date, source: nameOf(a.feedId) }));
    }
  } catch {
    /* fall through to the NHK fetch */
  }
  const res = await relayFetch("https://www.nhk.or.jp/rss/news/cat0.xml");
  if (res.status !== 200) throw new Error(`rss HTTP ${res.status}`);
  const doc = new DOMParser().parseFromString(res.bodyText, "text/xml");
  const items = [...doc.querySelectorAll("item")]
    .slice(0, 5)
    .map((it) => ({
      title: it.querySelector("title")?.textContent ?? "",
      date: it.querySelector("pubDate")?.textContent ?? "",
      source: "NHKニュース",
    }))
    .filter((i) => i.title);
  if (items.length === 0) throw new Error("rss empty");
  return items;
}

function fmtNewsDate(s: string): string {
  const d = new Date(s);
  if (isNaN(d.getTime())) return "";
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function NewsWidget() {
  const box = useRemoteData<NewsItem[]>("news", 30 * 60 * 1000, fetchNews);
  const wm = useWindowManager();
  const openRss = () => {
    const app = appById("rss");
    if (app) wm.openWindow(app.id, appTitle(app), app.icon);
  };
  if (!box.data) {
    if (box.failed)
      return <RemoteError label={t("ニュースを取得できませんでした")} onRetry={box.reload} />;
    return <p className="text-sm text-slate-300">{t("読み込み中…")}</p>;
  }
  return (
    <div>
      <ul className="space-y-0.5">
        {box.data.map((n, i) => (
          <li key={i}>
            <button type="button" className={ROW_BTN} onClick={openRss}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] text-slate-100">{n.title}</span>
                <span className="block text-xs tabular-nums text-slate-300">
                  {n.source}
                  {fmtNewsDate(n.date) ? ` · ${fmtNewsDate(n.date)}` : ""}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {box.failed && <StaleNote at={box.at} />}
    </div>
  );
}

/* ---------- departures: next trains from the 発車ボード data ---------- */

interface DepItem {
  id: number;
  time: string;
  line: string;
  dest: string;
  memo: string;
  fav?: boolean;
}

const DEP_DEFAULTS: DepItem[] = [
  { id: 1, time: "07:42", line: "西鉄天神大牟田線", dest: "福岡（天神）行き", memo: "西鉄久留米駅から" },
  { id: 2, time: "08:05", line: "JR鹿児島本線", dest: "博多行き", memo: "JR久留米駅から" },
];

function DeparturesWidget() {
  const [items] = useLocalStorage<DepItem[]>("webos.departures.items", DEP_DEFAULTS);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const iv = window.setInterval(() => setNow(new Date()), 20000);
    return () => window.clearInterval(iv);
  }, []);
  const upcoming = items
    .map((item) => {
      const m = /^(\d{1,2}):(\d{2})$/.exec(item.time.trim());
      if (!m) return null;
      const cand = new Date(now);
      cand.setHours(Number(m[1]), Number(m[2]), 0, 0);
      if (cand.getTime() <= now.getTime()) cand.setDate(cand.getDate() + 1);
      return { item, remainMin: Math.ceil((cand.getTime() - now.getTime()) / 60000) };
    })
    .filter((x): x is { item: DepItem; remainMin: number } => !!x)
    .sort((a, b) => a.remainMin - b.remainMin)
    .slice(0, 3);
  if (upcoming.length === 0) {
    return (
      <p className="text-[13px] leading-relaxed text-slate-200">
        {t("発車ボードに登録がありません")}
      </p>
    );
  }
  return (
    <ul className="space-y-1.5">
      {upcoming.map(({ item, remainMin }) => (
        <li key={item.id} className="flex items-baseline gap-2.5">
          <span className="text-lg font-semibold tabular-nums leading-none">{item.time}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] text-slate-100">
              {item.line}
              {item.dest ? ` · ${item.dest}` : ""}
            </span>
            <span className="block text-xs text-slate-300">
              {remainMin <= 1
                ? t("まもなく")
                : remainMin < 60
                  ? `${t("あと")} ${remainMin} ${t("分")}`
                  : `${t("あと")} ${Math.floor(remainMin / 60)} ${t("時間")} ${remainMin % 60} ${t("分")}`}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ---------- on this day: Japanese Wikipedia date article ---------- */

interface OnThisDayData {
  dayKey: string;
  lines: string[];
}

function stripWikiMarkup(s: string): string {
  return s
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, "")
    .replace(/<ref[^>]*\/>/g, "")
    .replace(/\{\{[^{}]*\}\}/g, "")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/\[https?:\/\/\S+ ([^\]]*)\]/g, "$1")
    .replace(/'''?/g, "")
    .replace(/<[^>]+>/g, "")
    .trim();
}

async function fetchOnThisDay(): Promise<OnThisDayData> {
  const now = new Date();
  const title = `${now.getMonth() + 1}月${now.getDate()}日`;
  const base = "https://ja.wikipedia.org/w/api.php";
  const secRes = await fetch(
    `${base}?action=parse&page=${encodeURIComponent(title)}&prop=sections&format=json&origin=*`,
  );
  if (!secRes.ok) throw new Error(`HTTP ${secRes.status}`);
  const secJson = (await secRes.json()) as {
    parse?: { sections?: { line: string; index: string }[] };
  };
  const wanted = (secJson.parse?.sections ?? [])
    .filter((s) => s.line === "できごと" || s.line === "記念日・年中行事")
    .slice(0, 2);
  const lines: string[] = [];
  for (const s of wanted) {
    const r = await fetch(
      `${base}?action=parse&page=${encodeURIComponent(title)}&prop=wikitext&section=${s.index}&format=json&origin=*`,
    );
    if (!r.ok) continue;
    const j = (await r.json()) as { parse?: { wikitext?: { "*": string } } };
    const wt = j.parse?.wikitext?.["*"] ?? "";
    for (const raw of wt.split("\n")) {
      const line = raw.trim();
      if (!line.startsWith("*") || line.startsWith("**")) continue;
      const text = stripWikiMarkup(line.replace(/^\*+\s*/, ""));
      if (text) lines.push(text.slice(0, 80));
      if (lines.length >= 5) break;
    }
    if (lines.length >= 5) break;
  }
  if (lines.length === 0) throw new Error("no entries");
  return { dayKey: title, lines };
}

function OnThisDayWidget() {
  const box = useRemoteData<OnThisDayData>("onthisday", 60 * 60 * 1000, fetchOnThisDay);
  const now = new Date();
  const todayTitle = `${now.getMonth() + 1}月${now.getDate()}日`;
  // A cache from a previous day must not be shown as today's.
  const data = box.data && box.data.dayKey === todayTitle ? box.data : null;
  useEffect(() => {
    if (box.data && box.data.dayKey !== todayTitle) box.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box.data?.dayKey]);
  if (!data) {
    if (box.failed && !box.data)
      return <RemoteError label={t("今日は何の日を取得できませんでした")} onRetry={box.reload} />;
    return <p className="text-sm text-slate-300">{t("読み込み中…")}</p>;
  }
  return (
    <div>
      <p className="text-sm font-semibold">{todayTitle}</p>
      <ul className="mt-1 space-y-1">
        {data.lines.map((line, i) => (
          <li key={i} className="text-[13px] leading-relaxed text-slate-100">
            ・{line}
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs text-slate-300">Wikipedia</p>
    </div>
  );
}

/* ---------- moon age + sunrise / sunset (pure local calculation) ---------- */

function moonAgeOf(date: Date): number {
  const synodic = 29.530588853;
  const epochDays = Date.UTC(2000, 0, 6, 18, 14) / 86400000;
  const age = (date.getTime() / 86400000 - epochDays) % synodic;
  return age < 0 ? age + synodic : age;
}

function moonPhaseName(age: number): string {
  if (age < 1.84) return t("新月");
  if (age < 5.53) return t("三日月");
  if (age < 9.22) return t("上弦の月");
  if (age < 12.91) return t("十三夜");
  if (age < 16.61) return t("満月");
  if (age < 20.3) return t("居待月");
  if (age < 23.99) return t("下弦の月");
  if (age < 27.68) return t("有明月");
  return t("新月");
}

/** NOAA solar approximation. Returns UTC minutes from midnight. */
function sunTimeUtcMinutes(
  lat: number,
  lon: number,
  date: Date,
  sunrise: boolean,
): number | null {
  const rad = Math.PI / 180;
  const start = new Date(date.getFullYear(), 0, 0);
  const n = Math.floor((date.getTime() - start.getTime()) / 86400000);
  const lngHour = lon / 15;
  const t = n + ((sunrise ? 6 : 18) - lngHour) / 24;
  const m = 0.9856 * t - 3.289;
  let l = m + 1.916 * Math.sin(m * rad) + 0.02 * Math.sin(2 * m * rad) + 282.634;
  l = ((l % 360) + 360) % 360;
  let ra = Math.atan(0.91764 * Math.tan(l * rad)) / rad;
  ra = ((ra % 360) + 360) % 360;
  ra += Math.floor(l / 90) * 90 - Math.floor(ra / 90) * 90;
  ra /= 15;
  const sinDec = 0.39782 * Math.sin(l * rad);
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosH =
    (Math.cos(90.833 * rad) - sinDec * Math.sin(lat * rad)) /
    (cosDec * Math.cos(lat * rad));
  if (cosH > 1 || cosH < -1) return null;
  let h = (sunrise ? 360 - Math.acos(cosH) / rad : Math.acos(cosH) / rad) / 15;
  const tt = h + ra - 0.06571 * t - 6.622;
  let ut = (tt - lngHour) % 24;
  if (ut < 0) ut += 24;
  return ut * 60;
}

function MoonWidget() {
  const place = weatherPlace();
  const now = new Date();
  const age = moonAgeOf(now);
  const illum = Math.round(((1 - Math.cos((2 * Math.PI * age) / 29.530588853)) / 2) * 100);
  const fmtSun = (mins: number | null): string => {
    if (mins === null) return "—";
    const d = new Date(
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), 0, mins),
    );
    try {
      return new Intl.DateTimeFormat("ja-JP", {
        timeZone: place.timezone,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(d);
    } catch {
      return "—";
    }
  };
  const rise = sunTimeUtcMinutes(place.latitude, place.longitude, now, true);
  const set = sunTimeUtcMinutes(place.latitude, place.longitude, now, false);
  const dayLen =
    rise !== null && set !== null
      ? `${Math.floor((set - rise) / 60)}${t("時間")}${Math.round((set - rise) % 60)}${t("分")}`
      : "—";
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span className="text-3xl font-semibold leading-none">{moonPhaseName(age)}</span>
        <span className="text-sm tabular-nums text-slate-200">
          {t("月齢")} {age.toFixed(1)} · {illum}%
        </span>
      </div>
      <dl className="mt-2 space-y-1.5">
        <div className="flex items-baseline justify-between gap-3 text-[13px]">
          <dt className="text-slate-300">{t("日の出")}</dt>
          <dd className="tabular-nums font-medium">{fmtSun(rise)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 text-[13px]">
          <dt className="text-slate-300">{t("日の入り")}</dt>
          <dd className="tabular-nums font-medium">{fmtSun(set)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 text-[13px]">
          <dt className="text-slate-300">{t("昼の長さ")}</dt>
          <dd className="tabular-nums font-medium">{dayLen}</dd>
        </div>
      </dl>
      <p className="mt-1.5 text-xs text-slate-300">
        {t(place.name)} · {t("計算による目安です")}
      </p>
    </div>
  );
}

/* ---------- next Japanese holiday (rules implemented locally) ---------- */

interface HolidayInfo {
  name: string;
  date: Date;
}

function jpHolidays(year: number): HolidayInfo[] {
  const mk = (m: number, d: number, name: string) => ({
    date: new Date(year, m - 1, d),
    name,
  });
  const nthMonday = (m: number, n: number, name: string) => {
    const first = new Date(year, m - 1, 1);
    const offset = (8 - first.getDay()) % 7; // days until first Monday
    return { date: new Date(year, m - 1, 1 + offset + (n - 1) * 7), name };
  };
  const base: HolidayInfo[] = [
    mk(1, 1, "元日"),
    nthMonday(1, 2, "成人の日"),
    mk(2, 11, "建国記念の日"),
    mk(2, 23, "天皇誕生日"),
    mk(
      3,
      Math.floor(20.8431 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4)),
      "春分の日",
    ),
    mk(4, 29, "昭和の日"),
    mk(5, 3, "憲法記念日"),
    mk(5, 4, "みどりの日"),
    mk(5, 5, "こどもの日"),
    nthMonday(7, 3, "海の日"),
    mk(8, 11, "山の日"),
    nthMonday(9, 3, "敬老の日"),
    mk(
      9,
      Math.floor(23.2488 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4)),
      "秋分の日",
    ),
    nthMonday(10, 2, "スポーツの日"),
    mk(11, 3, "文化の日"),
    mk(11, 23, "勤労感謝の日"),
  ];
  base.sort((a, b) => a.date.getTime() - b.date.getTime());
  // 国民の休日: a non-Sunday day sandwiched between two holidays.
  const extra: HolidayInfo[] = [];
  for (let i = 0; i + 1 < base.length; i++) {
    const gap =
      (base[i + 1].date.getTime() - base[i].date.getTime()) / 86400000;
    if (gap === 2) {
      const mid = new Date(base[i].date.getTime() + 86400000);
      if (mid.getDay() !== 0) extra.push({ date: mid, name: "国民の休日" });
    }
  }
  const all = [...base, ...extra].sort((a, b) => a.date.getTime() - b.date.getTime());
  // 振替休日: a holiday on Sunday moves to the next free weekday.
  const result = [...all];
  for (const h of all) {
    if (h.date.getDay() === 0) {
      const sub = new Date(h.date.getTime() + 86400000);
      while (
        result.some(
          (x) =>
            x.date.getFullYear() === sub.getFullYear() &&
            x.date.getMonth() === sub.getMonth() &&
            x.date.getDate() === sub.getDate(),
        )
      ) {
        sub.setDate(sub.getDate() + 1);
      }
      result.push({ date: sub, name: "振替休日" });
    }
  }
  return result.sort((a, b) => a.date.getTime() - b.date.getTime());
}

function HolidayWidget() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const all = [...jpHolidays(today.getFullYear()), ...jpHolidays(today.getFullYear() + 1)];
  const next = all.find((h) => h.date.getTime() >= today.getTime());
  if (!next) return <p className="text-sm text-slate-300">{t("読み込み中…")}</p>;
  const days = Math.round((next.date.getTime() - today.getTime()) / 86400000);
  return (
    <div>
      <p className="text-xl font-semibold leading-snug">{t(next.name)}</p>
      <p className="mt-1 text-[13px] tabular-nums text-slate-200">
        {next.date.getMonth() + 1}
        {t("月")}
        {next.date.getDate()}
        {t("日")} ({WEEK_JA[next.date.getDay()]})
      </p>
      <p className="mt-1 text-[13px] text-slate-300">
        {days === 0 ? t("今日が祝日です") : `${t("あと")} ${days} ${t("日")}`}
      </p>
    </div>
  );
}

/* ---------- ISS position (playful extra, wheretheiss.at) ---------- */

interface IssData {
  lat: number;
  lon: number;
  alt: number;
  vel: number;
}

async function fetchIss(): Promise<IssData> {
  const r = await fetch("https://api.wheretheiss.at/v1/satellites/25544");
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = (await r.json()) as {
    latitude: number;
    longitude: number;
    altitude: number;
    velocity: number;
  };
  return { lat: j.latitude, lon: j.longitude, alt: j.altitude, vel: j.velocity };
}

function IssWidget() {
  const box = useRemoteData<IssData>("iss", 30 * 1000, fetchIss);
  if (!box.data) {
    if (box.failed)
      return <RemoteError label={t("ISS の位置を取得できませんでした")} onRetry={box.reload} />;
    return <p className="text-sm text-slate-300">{t("読み込み中…")}</p>;
  }
  const d = box.data;
  const rows: { label: string; value: string }[] = [
    { label: t("緯度"), value: d.lat.toFixed(2) },
    { label: t("経度"), value: d.lon.toFixed(2) },
    { label: t("高度"), value: `${Math.round(d.alt).toLocaleString()} km` },
    { label: t("速度"), value: `${Math.round(d.vel).toLocaleString()} km/h` },
  ];
  return (
    <div>
      <dl className="space-y-1.5">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between gap-3 text-[13px]">
            <dt className="text-slate-300">{r.label}</dt>
            <dd className="tabular-nums font-medium">{r.value}</dd>
          </div>
        ))}
      </dl>
      {box.failed && <StaleNote at={box.at} />}
    </div>
  );
}

/* ---------- AI concierge: ask from the desktop ---------- */

/** Mini front-end for the AI concierge app: type a request (or
 *  tap a quick chip) and the request is handed to the concierge
 *  app, which opens and actually runs it through the same intent
 *  engine (lib/concierge). The hand-off is the stash + event in
 *  lib/conciergeRequest; the widget itself executes nothing, so
 *  every safety rule of the app applies unchanged. Chips are
 *  limited to requests the engine verifiably handles. */
function ConciergeWidget() {
  const wm = useWindowManager();
  const [text, setText] = useState("");
  const submit = (raw: string) => {
    const q = raw.trim();
    if (!q) return;
    stashConciergeRequest(q);
    const app = appById("aiconcierge");
    if (app) wm.openWindow(app.id, appTitle(app), app.icon);
    setText("");
  };
  const chips = [t("電卓を開いて"), t("ダークモードにして"), t("今何時？")];
  return (
    <div>
      <form
        className="flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          submit(text);
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("やりたいことを書いて")}
          aria-label={t("AIコンシェルジュへの頼み事")}
          className="min-w-0 flex-1 rounded-full bg-white/10 px-3 py-1.5 text-[13px] text-slate-50 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400"
        />
        <button
          type="submit"
          className="shrink-0 rounded-full bg-sky-500 px-3 py-1.5 text-[13px] font-bold text-white transition hover:bg-sky-400"
        >
          {t("頼む")}
        </button>
      </form>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {chips.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => submit(c)}
            className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-slate-100 ring-1 ring-white/15 transition hover:bg-white/20"
          >
            {c}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Widget id → view component. Every id in DESKTOP_WIDGET_DEFS
 *  must have an entry here (checked at module load in dev). */
const WIDGET_VIEWS: Record<string, () => ReactNode> = {
  clock: ClockWidget,
  weather: WeatherWidget,
  note: NoteWidget,
  system: SystemWidget,
  perf: PerfWidget,
  hint: HintWidget,
  calendar: CalendarWidget,
  todo: TodoWidget,
  concierge: ConciergeWidget,
  worldclock: WorldClockWidget,
  countdown: CountdownWidget,
  timer: TimerWidget,
  battery: BatteryWidget,
  storage: StorageWidget,
  points: PointsWidget,
  streak: StreakWidget,
  recent: () => <AppRowsWidget mode="recent" />,
  topapps: () => <AppRowsWidget mode="top" />,
  photo: PhotoWidget,
  quake: QuakeWidget,
  jma: JmaWarningWidget,
  lifeindex: LifeIndexWidget,
  airquality: AirQualityWidget,
  fx: FxWidget,
  crypto: CryptoWidget,
  news: NewsWidget,
  departures: DeparturesWidget,
  onthisday: OnThisDayWidget,
  moon: MoonWidget,
  holiday: HolidayWidget,
  iss: IssWidget,
};

function WidgetLayer() {
  const settings = useOsSettings();
  const [layout, setLayout] = useLocalStorage<Layout>(LAYOUT_KEY, {});
  const hidden = settings.desktopWidgetHidden ?? [];
  const layerRef = useRef<HTMLDivElement | null>(null);
  // Session-only de-overlapped positions for cards that have no
  // user-saved position. Never persisted: every mount recomputes
  // them from the real card sizes, and a drag (which writes the
  // saved layout) permanently takes the card out of this system.
  const [autoPos, setAutoPos] = useState<Layout>({});

  // One-time seeding (2026-12-15): widgets that start OFF are
  // written into desktopWidgetHidden once, so from then on the
  // ordinary mechanism (card × / Settings toggles) is the only
  // state. Guarded by a localStorage flag; runs inside an effect
  // to avoid updating settings during render.
  //
  // The guard flag is resolved through modeStorageKey
  // (2026-12-16): settings live in per-mode profiles (normal /
  // Chromebook mode), but the raw flag was shared, so a profile
  // first entered by switching modes never seeded — its empty
  // hidden list showed all 28 cards at once. Each profile now
  // seeds exactly once, the first time IT renders the desktop.
  // The merge only ever ADDS default-off ids: cards the user
  // hid themselves stay hidden, and once seeded the flag keeps
  // the user's own toggles untouched in both profiles.
  useEffect(() => {
    try {
      const flagKey = modeStorageKey(DEFAULTS_KEY);
      if (localStorage.getItem(flagKey)) return;
      localStorage.setItem(flagKey, "1");
      const cur = settings.desktopWidgetHidden ?? [];
      const missing = DEFAULT_OFF_WIDGETS.filter((id) => !cur.includes(id));
      if (missing.length > 0) {
        updateSettings({ desktopWidgetHidden: [...cur, ...missing] });
      }
      // Light first-run pointer (notification centre, no modal):
      // the rest of the widgets live in Settings → Appearance.
      postNotification(
        "settings",
        t("デスクトップウィジェット"),
        t("ウィジェットは設定の「外観」から追加できます"),
      );
    } catch {
      /* storage unavailable — widgets simply all show */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shownIds = DESKTOP_WIDGET_DEFS.filter((def) => !hidden.includes(def.id))
    .map((def) => def.id)
    .join(",");

  // De-overlap pass (2026-12-16): cards without a user-saved
  // position are measured after render; any card that intersects
  // an already-placed card is moved below it (next column when
  // the layer runs out of vertical room). User-dragged cards are
  // obstacles, never moved. Re-runs when the visible set changes,
  // when a card's size changes (live widgets grow once their
  // data lands) and on viewport resize.
  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    let raf = 0;
    const runPass = () => {
      const layerRect = layer.getBoundingClientRect();
      if (layerRect.width === 0 || layerRect.height === 0) return;
      const els = Array.from(
        layer.querySelectorAll<HTMLElement>("section[data-widget-id]"),
      );
      type Rect = { x: number; y: number; w: number; h: number };
      const placed: Rect[] = [];
      const next: Layout = {};
      for (const el of els) {
        const id = el.dataset.widgetId ?? "";
        const r = el.getBoundingClientRect();
        const w = r.width;
        const h = r.height;
        const curX = r.left - layerRect.left;
        const curY = r.top - layerRect.top;
        if (layout[id]) {
          placed.push({ x: curX, y: curY, w, h });
          continue;
        }
        let x = curX;
        let y = curY;
        const startX = x;
        for (let tries = 0; tries < 60; tries++) {
          const hit = placed.find(
            (p) => x < p.x + p.w && p.x < x + w && y < p.y + p.h && p.y < y + h,
          );
          if (!hit) break;
          y = hit.y + hit.h + 12;
          if (y + h > layerRect.height - 4) {
            // Column full: try the next column, then give up by
            // clamping to the bottom of the first column.
            x += CARD_W + 16;
            y = 16;
            if (x + w > layerRect.width - 4) {
              x = startX;
              y = Math.max(4, layerRect.height - h - 4);
              break;
            }
          }
        }
        next[id] = { x: Math.round(x), y: Math.round(y) };
        placed.push({ x, y, w, h });
      }
      setAutoPos((prev) =>
        JSON.stringify(prev) === JSON.stringify(next) ? prev : next,
      );
    };
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(runPass);
    };
    schedule();
    const ro = new ResizeObserver(schedule);
    layer
      .querySelectorAll("section[data-widget-id]")
      .forEach((el) => ro.observe(el));
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", schedule);
    };
    // layout is read for the obstacle test; a fresh drag writes
    // layout and the ResizeObserver / resize paths re-run anyway.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownIds]);

  const close = (id: string) => {
    if (!hidden.includes(id)) {
      updateSettings({ desktopWidgetHidden: [...hidden, id] });
    }
  };
  const shown = (id: string) => !hidden.includes(id);
  return (
    <div ref={layerRef} data-tour="widgets" className="pointer-events-none absolute inset-0 z-[5]">
      {DESKTOP_WIDGET_DEFS.filter((def) => shown(def.id)).map((def) => {
        const View = WIDGET_VIEWS[def.id];
        if (!View) return null;
        return (
          <WidgetCard
            key={def.id}
            id={def.id}
            title={t(def.label)}
            layout={layout}
            autoPos={autoPos[def.id]}
            setLayout={setLayout}
            onClose={() => close(def.id)}
          >
            <View />
          </WidgetCard>
        );
      })}
    </div>
  );
}

export default function DesktopWidgets() {
  const settings = useOsSettings();
  if (!settings.desktopWidgets) return null;
  return <WidgetLayer />;
}
