import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePhoneLayout } from "../lib/phoneLayout";
import { isDevMode } from "../lib/devMode";

import { t } from "../lib/i18n";
import { LucideGlyph, NamedIcon } from "../components/AppIcon";
import "./i18n/WeatherApp";
import { I18nText } from "../components/I18nText";
// Weather via Open-Meteo (no API key required). The location is
// selectable: presets + free-text search through the Open-Meteo
// Geocoding API, persisted in localStorage. Default: Kurume, Fukuoka.
// Extra state (favorites / history / units) lives in its own
// localStorage keys; the selected-place key and format are unchanged.

interface Place {
  name: string;
  latitude: number;
  longitude: number;
  timezone: string;
  admin1?: string;
  country?: string;
}

const PLACE_KEY = "webos.weatherPlace";
const FAVORITES_KEY = "webos.weather.favorites.v1";
const HISTORY_KEY = "webos.weather.history.v1";
const UNITS_KEY = "webos.weather.units.v1";

// NOTE: preset labels are raw Japanese keys, translated at render time.
// Calling t() at module scope would freeze the language at import time.
const PRESETS: Place[] = [
  { name: "久留米", latitude: 33.319, longitude: 130.508, timezone: "Asia/Tokyo", admin1: "福岡県" },
  { name: "福岡", latitude: 33.59, longitude: 130.402, timezone: "Asia/Tokyo", admin1: "福岡県" },
  { name: "東京", latitude: 35.676, longitude: 139.65, timezone: "Asia/Tokyo", admin1: "東京都" },
  { name: "大阪", latitude: 34.694, longitude: 135.502, timezone: "Asia/Tokyo", admin1: "大阪府" },
  { name: "札幌", latitude: 43.062, longitude: 141.354, timezone: "Asia/Tokyo", admin1: "北海道" },
  { name: "名古屋", latitude: 35.181, longitude: 136.906, timezone: "Asia/Tokyo", admin1: "愛知県" },
  { name: "那覇", latitude: 26.212, longitude: 127.681, timezone: "Asia/Tokyo", admin1: "沖縄県" },
];

function loadPlace(): Place {
  try {
    const raw = localStorage.getItem(PLACE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Place;
      if (typeof p.latitude === "number" && typeof p.longitude === "number" && p.name) return p;
    }
  } catch {
    /* fall through to default */
  }
  return PRESETS[0];
}

function loadPlaces(key: string): Place[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const arr = JSON.parse(raw) as Place[];
      if (Array.isArray(arr)) return arr.filter((p) => p && typeof p.latitude === "number" && typeof p.longitude === "number" && p.name);
    }
  } catch { /* ignore */ }
  return [];
}

function savePlaces(key: string, places: Place[]) {
  try { localStorage.setItem(key, JSON.stringify(places)); } catch { /* ignore */ }
}

function samePlace(a: Place, b: Place): boolean {
  return a.latitude === b.latitude && a.longitude === b.longitude;
}

function placeLabel(p: Place): string {
  return [p.name, p.admin1, p.country].filter(Boolean).join(" · ");
}

interface Units { temp: "c" | "f"; wind: "kmh" | "ms" }

function loadUnits(): Units {
  try {
    const raw = localStorage.getItem(UNITS_KEY);
    if (raw) {
      const u = JSON.parse(raw) as Units;
      if ((u.temp === "c" || u.temp === "f") && (u.wind === "kmh" || u.wind === "ms")) return u;
    }
  } catch { /* ignore */ }
  return { temp: "c", wind: "kmh" };
}

interface WeatherData {
  current: {
    temperature_2m: number;
    apparent_temperature?: number;
    weather_code: number;
    wind_speed_10m: number;
    wind_direction_10m?: number;
    pressure_msl?: number;
    relative_humidity_2m: number;
  };
  hourly?: {
    time: string[];
    temperature_2m: number[];
    precipitation_probability?: number[];
    precipitation?: number[];
    relative_humidity_2m?: number[];
    wind_speed_10m?: number[];
    weather_code?: number[];
  };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max?: number[];
    precipitation_sum?: number[];
    wind_speed_10m_max?: number[];
    uv_index_max?: number[];
    sunrise?: string[];
    sunset?: string[];
  };
}

interface GeocodingResult {
  results?: {
    name: string;
    latitude: number;
    longitude: number;
    timezone: string;
    admin1?: string;
    country?: string;
  }[];
}

/** Weather-code glyph (bundled Lucide names only; there is no
 *  cloud / snow glyph in the bundled set, so overcast and snow fall
 *  back to the nearest available glyph). */
function weatherGlyph(code: number): string {
  if (code === 0) return "sun";
  if (code <= 2) return "cloud-sun";
  if (code === 3) return "cloud-sun";
  if (code === 45 || code === 48) return "wind";
  if (code >= 95) return "zap";
  return "droplets";
}

function describe(code: number): string {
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

function windCompass(deg: number): string {
  const dirs = [t("北"), t("北東"), t("東"), t("南東"), t("南"), t("南西"), t("西"), t("北西")];
  return dirs[Math.round(deg / 45) % 8];
}

function clothingAdvice(maxC: number, minC: number): string {
  if (maxC >= 30) return t("半袖で十分です。熱中症に気をつけてください");
  if (maxC >= 25) return t("半袖に薄手の羽織りがおすすめです");
  if (maxC >= 20) return t("長袖シャツに薄手の上着がちょうどよいです");
  if (maxC >= 15) return t("上着が必要です。朝晩は冷えます");
  if (maxC >= 10) return t("厚手の上着やコートがおすすめです");
  if (minC < 0) return t("真冬の防寒が必要です。手袋やマフラーもどうぞ");
  return t("防寒着が必要です。暖かくしてお出かけください");
}

function laundryAdvice(prob: number | undefined, humidity: number): string {
  if (typeof prob === "number" && prob >= 60) return t("部屋干しがおすすめです");
  if (typeof prob === "number" && prob >= 30) return t("乾きにくいかもしれません。風通しのよい場所へ");
  if (humidity >= 75) return t("湿気が多く乾きにくいです");
  return t("外干し日和です");
}

/** Length of daylight between sunrise and sunset, e.g. "9時間42分". */
function daylightLength(sunrise?: string, sunset?: string): string | null {
  if (!sunrise || !sunset) return null;
  const mins = Math.round((new Date(sunset).getTime() - new Date(sunrise).getTime()) / 60000);
  if (!Number.isFinite(mins) || mins <= 0) return null;
  return `${Math.floor(mins / 60)}${t("時間")}${mins % 60}${t("分")}`;
}

function uvAdvice(uv: number | undefined): string {
  if (typeof uv !== "number") return "—";
  if (uv >= 8) return t("紫外線が非常に強いです。日焼け止めと帽子を");
  if (uv >= 6) return t("紫外線が強いです。日焼け止めをおすすめします");
  if (uv >= 3) return t("紫外線は中程度です");
  return t("紫外線は弱めです");
}

export default function WeatherApp() {
  const phone = usePhoneLayout();
  const [place, setPlace] = useState<Place>(() => loadPlace());
  const [data, setData] = useState<WeatherData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  const [query, setQuery] = useState("");
  const [candidates, setCandidates] = useState<Place[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchSeq = useRef(0);

  const [favorites, setFavorites] = useState<Place[]>(() => loadPlaces(FAVORITES_KEY));
  const [history, setHistory] = useState<Place[]>(() => loadPlaces(HISTORY_KEY));
  const [units, setUnits] = useState<Units>(() => loadUnits());
  const [selectedDay, setSelectedDay] = useState(0);
  const [hourlyDetail, setHourlyDetail] = useState(false);
  // Ticks once a minute so the "updated … ago" label stays honest while
  // the app is left open, instead of freezing at load time.
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    if (updatedAt === null) return;
    const id = setInterval(() => setNowTick(Date.now()), 60000);
    return () => clearInterval(id);
  }, [updatedAt]);
  const updatedAgoMin = updatedAt === null ? null : Math.max(0, Math.floor((nowTick - updatedAt) / 60000));
  const updatedAgoText =
    updatedAgoMin === null ? null
    : updatedAgoMin < 1 ? t("たった今更新")
    : updatedAgoMin < 60 ? t("{min}分前に更新", { min: updatedAgoMin })
    : t("{h}時間{min}分前に更新", { h: Math.floor(updatedAgoMin / 60), min: updatedAgoMin % 60 });

  const temp = useCallback((c: number) => (units.temp === "f" ? Math.round(c * 9 / 5 + 32) : Math.round(c)), [units.temp]);
  const tempUnit = units.temp === "f" ? "℉" : "℃";
  const wind = useCallback((kmh: number) => (units.wind === "ms" ? Math.round(kmh / 3.6 * 10) / 10 : Math.round(kmh)), [units.wind]);
  const windUnit = units.wind === "ms" ? "m/s" : "km/h";

  const changeUnits = (u: Units) => {
    setUnits(u);
    try { localStorage.setItem(UNITS_KEY, JSON.stringify(u)); } catch { /* ignore */ }
  };

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    const tz = encodeURIComponent(place.timezone || "Asia/Tokyo");
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,pressure_msl` +
      `&hourly=temperature_2m,precipitation_probability,precipitation,relative_humidity_2m,wind_speed_10m,weather_code` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,uv_index_max,sunrise,sunset&timezone=${tz}&forecast_days=7`;
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<WeatherData>;
      })
      .then((d) => { setData(d); setUpdatedAt(Date.now()); setSelectedDay(0); })
      .catch((e: unknown) => setError(isDevMode() ? (e instanceof Error ? e.message : String(e)) : ""))
      .finally(() => setLoading(false));
  }, [place]);

  useEffect(load, [load]);

  const choose = (p: Place) => {
    setPlace(p);
    setCandidates(null);
    setQuery("");
    setSearchError(null);
    try {
      localStorage.setItem(PLACE_KEY, JSON.stringify(p));
    } catch {
      /* storage unavailable — selection still applies to this session */
    }
    setHistory((h) => {
      const next = [p, ...h.filter((x) => !samePlace(x, p))].slice(0, 6);
      savePlaces(HISTORY_KEY, next);
      return next;
    });
  };

  const isFavorite = favorites.some((f) => samePlace(f, place));
  const toggleFavorite = () => {
    setFavorites((favs) => {
      const next = isFavorite ? favs.filter((f) => !samePlace(f, place)) : [place, ...favs].slice(0, 12);
      savePlaces(FAVORITES_KEY, next);
      return next;
    });
  };

  const search = () => {
    const q = query.trim();
    if (!q) return;
    const seq = ++searchSeq.current;
    setSearching(true);
    setSearchError(null);
    const url =
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}` +
      `&count=8&language=ja&format=json`;
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<GeocodingResult>;
      })
      .then((res) => {
        if (searchSeq.current !== seq) return;
        const places: Place[] = (res.results ?? []).map((r) => ({
          name: r.name,
          latitude: r.latitude,
          longitude: r.longitude,
          timezone: r.timezone,
          admin1: r.admin1,
          country: r.country,
        }));
        setCandidates(places);
        if (places.length === 0) setSearchError(t("候補が見つかりませんでした"));
      })
      .catch((e: unknown) => {
        if (searchSeq.current !== seq) return;
        setSearchError(isDevMode() ? (e instanceof Error ? e.message : String(e)) : t("検索に失敗しました"));
      })
      .finally(() => {
        if (searchSeq.current === seq) setSearching(false);
      });
  };

  // Next-24-hours slice, shared by the strip and the chart.
  const hourlySlice = useMemo(() => {
    if (!data?.hourly || data.hourly.time.length === 0) return null;
    const nowHour = new Date(); nowHour.setMinutes(0, 0, 0);
    const found = data.hourly.time.findIndex((h) => new Date(h).getTime() >= nowHour.getTime());
    // Bug fix: findIndex returns -1 when every entry is in the past;
    // the old code fell back to 0 and showed stale hours from midnight.
    const start = found === -1 ? Math.max(0, data.hourly.time.length - 24) : found;
    return { start, hours: data.hourly.time.slice(start, start + 24) };
  }, [data]);

  const chart = useMemo(() => {
    if (!hourlySlice || !data?.hourly) return null;
    const temps = hourlySlice.hours.map((_, k) => data.hourly!.temperature_2m[hourlySlice.start + k]);
    const min = Math.min(...temps);
    const max = Math.max(...temps);
    const span = Math.max(1, max - min);
    const W = 300, H = 72, PAD = 8;
    const pts = temps.map((v, i) => {
      const x = PAD + (i / Math.max(1, temps.length - 1)) * (W - PAD * 2);
      const y = H - PAD - ((v - min) / span) * (H - PAD * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ");
    return { pts, min, max };
  }, [hourlySlice, data]);

  const todayProb = data?.daily.precipitation_probability_max?.[0];
  const todayUv = data?.daily.uv_index_max?.[0];

  const sectionCls = "mb-4 rounded-3xl bg-white/5 p-4 ring-1 ring-white/10";
  const headingCls = "mb-2 text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400";

  return (
    <div className="h-full overflow-y-auto bg-gradient-to-b from-sky-900 to-slate-900 p-4 text-slate-800 dark:text-slate-100 sm:p-5">
      <div className="mx-auto max-w-2xl">
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <h1 className="flex items-center gap-1.5 text-lg font-bold"><LucideGlyph name="cloud-sun" size={20} /> {t(place.name)}{t("の天気")}</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {placeLabel(place)} {t("· Open-Meteo API（キー不要）")}</p>
          </div>
          <button
            onClick={toggleFavorite}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs ${isFavorite ? "bg-amber-400/90 font-semibold text-slate-900" : "bg-white/10 hover:bg-white/20"}`}
          >
            {isFavorite ? <I18nText jp={"お気に入り済み"} /> : <I18nText jp={"お気に入りに追加"} />}
          </button>
        </div>

        {/* location picker */}
        <section className={sectionCls}>
          <div className={headingCls}>{t("地点を選ぶ")}</div>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.name}
                onClick={() => choose(p)}
                className={`rounded-full px-3 py-1 text-xs ${
                  p.name === place.name && p.latitude === place.latitude
                    ? "bg-sky-500 text-white"
                    : "bg-white/10 hover:bg-white/20"
                }`}
              >
                {t(p.name)}
              </button>
            ))}
          </div>
          {favorites.length > 0 && (
            <div className="mb-2">
              <div className="mb-1 text-[11px] text-amber-300">{t("お気に入り地点")}</div>
              <div className="flex flex-wrap gap-1.5">
                {favorites.map((f) => (
                  <span key={`${f.latitude},${f.longitude}`} className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 py-1 pl-3 pr-1 text-xs">
                    <button onClick={() => choose(f)} className="hover:underline">{f.name}</button>
                    <button
                      onClick={() => setFavorites((favs) => { const next = favs.filter((x) => !samePlace(x, f)); savePlaces(FAVORITES_KEY, next); return next; })}
                      className="rounded-full px-1.5 text-amber-200 hover:bg-white/10"
                      title={t("お気に入りから外す")}
                    ><LucideGlyph name="x" size={12} /></button>
                  </span>
                ))}
              </div>
            </div>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              search();
            }}
          >
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("地名で検索（例：Kyoto、横浜、London）")}
              className="min-w-0 flex-1 rounded-full bg-slate-100 dark:bg-slate-900/70 px-3 py-1.5 text-sm text-slate-900 dark:text-white outline-none ring-sky-500 placeholder:text-slate-500 focus:ring-2"
            />
            <button
              type="submit"
              disabled={searching || !query.trim()}
              className="rounded-full bg-sky-600 px-3 py-1.5 text-sm hover:bg-sky-500 disabled:opacity-40"
            >
              {searching ? t("検索中…") : t("検索")}
            </button>
          </form>
          {searchError && <p className="mt-2 text-xs text-amber-300">{searchError}</p>}
          {candidates && candidates.length > 0 && (
            <ul className="mt-2 divide-y divide-white/5 overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-900/60">
              {candidates.map((c, i) => (
                <li key={`${c.latitude},${c.longitude},${i}`}>
                  <button
                    onClick={() => choose(c)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-white/10"
                  >
                    <span>{placeLabel(c)}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {c.latitude.toFixed(2)}, {c.longitude.toFixed(2)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {history.length > 0 && (
            <div className="mt-3">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">{t("最近選んだ地点")}</span>
                <button
                  onClick={() => { setHistory([]); savePlaces(HISTORY_KEY, []); }}
                  className="text-[11px] text-slate-500 hover:text-slate-600 dark:text-slate-300"
                >
                  {t("履歴を消す")}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {history.map((h) => (
                  <button
                    key={`${h.latitude},${h.longitude}`}
                    onClick={() => choose(h)}
                    className="rounded-full bg-white/5 px-3 py-1 text-xs text-slate-600 dark:text-slate-300 ring-1 ring-white/10 hover:bg-white/15"
                  >
                    {h.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">{t("単位")}</span>
            <div className="flex overflow-hidden rounded-full ring-1 ring-white/15">
              <button onClick={() => changeUnits({ ...units, temp: "c" })} className={`px-3 py-1 ${units.temp === "c" ? "bg-sky-500 text-white" : "bg-white/5"}`}>℃</button>
              <button onClick={() => changeUnits({ ...units, temp: "f" })} className={`px-3 py-1 ${units.temp === "f" ? "bg-sky-500 text-white" : "bg-white/5"}`}>℉</button>
            </div>
            <div className="flex overflow-hidden rounded-full ring-1 ring-white/15">
              <button onClick={() => changeUnits({ ...units, wind: "kmh" })} className={`px-3 py-1 ${units.wind === "kmh" ? "bg-sky-500 text-white" : "bg-white/5"}`}>km/h</button>
              <button onClick={() => changeUnits({ ...units, wind: "ms" })} className={`px-3 py-1 ${units.wind === "ms" ? "bg-sky-500 text-white" : "bg-white/5"}`}>m/s</button>
            </div>
            <button onClick={load} className="ml-auto rounded-full bg-white/10 px-3 py-1 hover:bg-white/20">
              <span className="inline-flex items-center gap-1"><LucideGlyph name="refresh-cw" size={12} /> {t("今すぐ更新")}</span>
            </button>
          </div>
        </section>

        {loading && <p className="text-sm text-slate-600 dark:text-slate-300">{t("取得中…")}</p>}
        {error !== null && (
          <div className="rounded-3xl bg-red-500/15 p-4 text-sm ring-1 ring-red-400/30">
            <p className="font-medium text-red-200">{t("天気を取得できませんでした")}</p>
            <p className="mt-1 text-red-300/80">{error ? `${error} ` : ""}{t("（ネットワーク接続を確認してください）")}</p>
            <button className="mt-3 rounded-full bg-white/10 px-3 py-1.5 hover:bg-white/20" onClick={load}>
              {t("再試行")}</button>
          </div>
        )}

        {data && !loading && (
          <>
            {/* summary card */}
            <section className="mb-4 rounded-3xl bg-gradient-to-br from-sky-500/30 to-white/10 p-5 ring-1 ring-white/15">
              <div className="flex flex-wrap items-end gap-4">
                <span className="text-6xl font-light">{temp(data.current.temperature_2m)}<span className="text-3xl">{tempUnit}</span></span>
                <div className="pb-1 text-sm leading-relaxed">
                  <div className="flex items-center gap-1.5 text-base font-medium"><NamedIcon name={weatherGlyph(data.current.weather_code)} size={18} />{describe(data.current.weather_code)}</div>
                  <div className="text-slate-700 dark:text-slate-200">
                    <span className="text-red-300">{t("最高")} {temp(data.daily.temperature_2m_max[0])}{tempUnit}</span>
                    {" / "}
                    <span className="text-sky-200">{t("最低")} {temp(data.daily.temperature_2m_min[0])}{tempUnit}</span>
                    {typeof todayProb === "number" && <span className="inline-flex items-center gap-0.5"> · <LucideGlyph name="droplets" size={12} />{Math.round(todayProb)}%</span>}
                  </div>
                  {typeof data.current.apparent_temperature === "number" && (
                    <div className="text-slate-600 dark:text-slate-300">{t("体感")} {temp(data.current.apparent_temperature)}{tempUnit}</div>
                  )}
                  {updatedAt && (
                    <div className={`text-xs ${updatedAgoMin !== null && updatedAgoMin >= 30 ? "font-medium text-amber-300" : "text-slate-600 dark:text-slate-300/80"}`}>
                      {t("最終更新")} {new Date(updatedAt).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })}
                      {updatedAgoText && <span>（{updatedAgoText}）</span>}
                      {updatedAgoMin !== null && updatedAgoMin >= 30 && <span> · {t("「今すぐ更新」で最新化できます")}</span>}
                    </div>
                  )}
                </div>
              </div>
              <p className="mt-3 rounded-2xl bg-slate-900/30 px-3 py-2 text-sm leading-relaxed">
                <span className="mr-1 font-semibold text-sky-200">{t("今日の要点")}</span>
                {clothingAdvice(data.daily.temperature_2m_max[0], data.daily.temperature_2m_min[0])}
                {typeof todayProb === "number" && todayProb >= 50 ? t("。雨の可能性が高いので傘を持って出かけましょう") : typeof todayProb === "number" && todayProb >= 30 ? t("。折りたたみ傘があると安心です") : t("。傘は必要なさそうです")}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <div className="rounded-2xl bg-slate-900/30 px-3 py-2">
                  <div className="text-slate-500 dark:text-slate-400">{t("湿度")}</div>
                  <div className="mt-0.5 text-sm font-medium">{data.current.relative_humidity_2m}%</div>
                </div>
                <div className="rounded-2xl bg-slate-900/30 px-3 py-2">
                  <div className="text-slate-500 dark:text-slate-400">{t("風")}</div>
                  <div className="mt-0.5 text-sm font-medium">
                    {typeof data.current.wind_direction_10m === "number" ? `${windCompass(data.current.wind_direction_10m)} ` : ""}{wind(data.current.wind_speed_10m)} {windUnit}
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-900/30 px-3 py-2">
                  <div className="text-slate-500 dark:text-slate-400">{t("気圧")}</div>
                  <div className="mt-0.5 text-sm font-medium">{typeof data.current.pressure_msl === "number" ? `${Math.round(data.current.pressure_msl)} hPa` : "—"}</div>
                </div>
                <div className="rounded-2xl bg-slate-900/30 px-3 py-2">
                  <div className="text-slate-500 dark:text-slate-400">{t("日の出・日の入り")}</div>
                  <div className="mt-0.5 text-sm font-medium">
                    {data.daily.sunrise?.[0] ? new Date(data.daily.sunrise[0]).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" }) : "—"}
                    {" / "}
                    {data.daily.sunset?.[0] ? new Date(data.daily.sunset[0]).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" }) : "—"}
                  </div>
                </div>
              </div>
            </section>

            {/* life indices */}
            <section className={sectionCls}>
              <div className={headingCls}>{t("生活指数")}</div>
              <div className="grid gap-2 text-sm sm:grid-cols-3">
                <div className="rounded-2xl bg-slate-900/40 p-3">
                  <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">👕 {t("服装")}</div>
                  {clothingAdvice(data.daily.temperature_2m_max[0], data.daily.temperature_2m_min[0])}
                </div>
                <div className="rounded-2xl bg-slate-900/40 p-3">
                  <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">🧺 {t("洗濯")}</div>
                  {laundryAdvice(todayProb, data.current.relative_humidity_2m)}
                </div>
                <div className="rounded-2xl bg-slate-900/40 p-3">
                  <div className="mb-1 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400"><LucideGlyph name="sun" size={12} /> {t("紫外線")}</div>
                  {uvAdvice(todayUv)}
                  {typeof todayUv === "number" && <span className="text-slate-500 dark:text-slate-400">（UV {Math.round(todayUv)}）</span>}
                </div>
              </div>
            </section>

            {/* hourly */}
            {hourlySlice && data.hourly && (
              <section className={sectionCls}>
                <div className="mb-2 flex items-center justify-between">
                  <div className={headingCls + " mb-0"}>{t("これからの24時間")}</div>
                  <button onClick={() => setHourlyDetail((v) => !v)} className="rounded-full bg-white/10 px-3 py-1 text-xs hover:bg-white/20">
                    {hourlyDetail ? t("気温と降水だけ表示") : t("風・湿度も表示")}
                  </button>
                </div>
                {chart && (
                  <div className="mb-2 rounded-2xl bg-slate-900/40 p-2">
                    <svg viewBox="0 0 300 72" className="w-full" role="img" aria-label={t("気温の推移グラフ")}>
                      <polyline points={chart.pts} fill="none" stroke="#7dd3fc" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                    </svg>
                    <div className="flex justify-between px-1 text-[10px] text-slate-500 dark:text-slate-400">
                      <span>{t("最高")} {temp(chart.max)}{tempUnit}</span>
                      <span>{t("最低")} {temp(chart.min)}{tempUnit}</span>
                    </div>
                  </div>
                )}
                <div className="flex gap-1 overflow-x-auto pb-1">
                  {hourlySlice.hours.map((h, k) => {
                    const i = hourlySlice.start + k;
                    const prob = data.hourly?.precipitation_probability?.[i];
                    const precip = data.hourly?.precipitation?.[i];
                    const hum = data.hourly?.relative_humidity_2m?.[i];
                    const ws = data.hourly?.wind_speed_10m?.[i];
                    return (
                      <div key={h} className="min-w-16 rounded-xl bg-slate-900/40 px-1 py-2 text-center text-xs">
                        <div className="text-slate-500 dark:text-slate-400">{new Date(h).getHours()}{t("時")}</div>
                        <div className="my-1 font-medium">{temp(data.hourly!.temperature_2m[i])}{tempUnit}</div>
                        <div className="text-sky-300">{typeof prob === "number" ? `${Math.round(prob)}%` : "―"}</div>
                        {typeof precip === "number" && precip > 0 && <div className="text-sky-200">{precip.toFixed(1)}mm</div>}
                        {hourlyDetail && typeof ws === "number" && <div className="text-slate-600 dark:text-slate-300">{t("風")} {wind(ws)}{windUnit}</div>}
                        {hourlyDetail && typeof hum === "number" && <div className="text-slate-600 dark:text-slate-300">{t("湿度")} {Math.round(hum)}%</div>}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* daily */}
            <section className={sectionCls}>
              <div className={headingCls}>{t("週間予報（タップで詳細）")}</div>
              <div className={`grid gap-1 text-center text-xs ${phone ? "grid-cols-4" : "grid-cols-7"}`}>
                {data.daily.time.map((day, i) => (
                  <button
                    key={day}
                    onClick={() => setSelectedDay(i)}
                    className={`rounded-xl px-1 py-2 ${selectedDay === i ? "bg-sky-500/40 ring-1 ring-sky-300" : "bg-slate-900/40 hover:bg-white/10"}`}
                  >
                    <div className="text-slate-600 dark:text-slate-300">
                      {new Date(day + "T00:00:00").toLocaleDateString("ja-JP", { weekday: "short" })}
                    </div>
                    <div className="my-1 flex items-center justify-center gap-1 font-medium"><NamedIcon name={weatherGlyph(data.daily.weather_code[i])} size={14} />{describe(data.daily.weather_code[i])}</div>
                    <div>
                      <span className="text-red-300">{temp(data.daily.temperature_2m_max[i])}°</span>{" "}
                      <span className="text-sky-300">{temp(data.daily.temperature_2m_min[i])}°</span>
                    </div>
                    {typeof data.daily.precipitation_probability_max?.[i] === "number" && (
                      <div className="mt-0.5 flex items-center justify-center gap-0.5 text-sky-300"><LucideGlyph name="droplets" size={11} />{Math.round(data.daily.precipitation_probability_max[i])}%</div>
                    )}
                  </button>
                ))}
              </div>
              <div className="mt-3 rounded-2xl bg-slate-900/40 p-3 text-sm">
                <div className="mb-1 font-medium">
                  {new Date(data.daily.time[selectedDay] + "T00:00:00").toLocaleDateString("ja-JP", { month: "long", day: "numeric", weekday: "short" })}
                  {" · "}<span className="inline-flex items-center gap-1"><NamedIcon name={weatherGlyph(data.daily.weather_code[selectedDay])} size={14} />{describe(data.daily.weather_code[selectedDay])}</span>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-3">
                  <span>{t("最高気温")} {temp(data.daily.temperature_2m_max[selectedDay])}{tempUnit}</span>
                  <span>{t("最低気温")} {temp(data.daily.temperature_2m_min[selectedDay])}{tempUnit}</span>
                  <span>{t("降水確率")} {typeof data.daily.precipitation_probability_max?.[selectedDay] === "number" ? `${Math.round(data.daily.precipitation_probability_max[selectedDay])}%` : "—"}</span>
                  <span>{t("降水量")} {typeof data.daily.precipitation_sum?.[selectedDay] === "number" ? `${data.daily.precipitation_sum[selectedDay].toFixed(1)} mm` : "—"}</span>
                  <span>{t("最大風速")} {typeof data.daily.wind_speed_10m_max?.[selectedDay] === "number" ? `${wind(data.daily.wind_speed_10m_max[selectedDay])} ${windUnit}` : "—"}</span>
                  <span>{t("紫外線指数")} {typeof data.daily.uv_index_max?.[selectedDay] === "number" ? Math.round(data.daily.uv_index_max[selectedDay]) : "—"}</span>
                  <span>{t("日の出")} {data.daily.sunrise?.[selectedDay] ? new Date(data.daily.sunrise[selectedDay]).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" }) : "—"}</span>
                  <span>{t("日の入り")} {data.daily.sunset?.[selectedDay] ? new Date(data.daily.sunset[selectedDay]).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" }) : "—"}</span>
                  <span>{t("日中の長さ")} {daylightLength(data.daily.sunrise?.[selectedDay], data.daily.sunset?.[selectedDay]) ?? "—"}</span>
                </div>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
