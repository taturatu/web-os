import { useCallback, useEffect, useRef, useState } from "react";
import { usePhoneLayout } from "../lib/phoneLayout";

// Weather via Open-Meteo (no API key required). The location is
// selectable: presets + free-text search through the Open-Meteo
// Geocoding API, persisted in localStorage. Default: Kurume, Fukuoka.

interface Place {
  name: string;
  latitude: number;
  longitude: number;
  timezone: string;
  admin1?: string;
  country?: string;
}

const PLACE_KEY = "webos.weatherPlace";

const PRESETS: Place[] = [
  { name: "久留米", latitude: 33.319, longitude: 130.508, timezone: "Asia/Tokyo", admin1: "福岡県" },
  { name: "福岡", latitude: 33.590, longitude: 130.402, timezone: "Asia/Tokyo", admin1: "福岡県" },
  { name: "東京", latitude: 35.676, longitude: 139.650, timezone: "Asia/Tokyo", admin1: "東京都" },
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

function placeLabel(p: Place): string {
  return [p.name, p.admin1, p.country].filter(Boolean).join(" · ");
}

interface WeatherData {
  current: { temperature_2m: number; weather_code: number; wind_speed_10m: number; relative_humidity_2m: number };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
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

function describe(code: number): string {
  if (code === 0) return "快晴";
  if (code <= 2) return "晴れ時々曇り";
  if (code === 3) return "曇り";
  if (code === 45 || code === 48) return "霧";
  if (code >= 51 && code <= 57) return "霧雨";
  if (code >= 61 && code <= 67) return "雨";
  if (code >= 71 && code <= 77) return "雪";
  if (code >= 80 && code <= 82) return "にわか雨";
  if (code >= 85 && code <= 86) return "雪";
  if (code >= 95) return "雷雨";
  return "—";
}

export default function WeatherApp() {
  const phone = usePhoneLayout();
  const [place, setPlace] = useState<Place>(() => loadPlace());
  const [data, setData] = useState<WeatherData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState("");
  const [candidates, setCandidates] = useState<Place[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchSeq = useRef(0);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    const tz = encodeURIComponent(place.timezone || "Asia/Tokyo");
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
      `&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=${tz}&forecast_days=7`;
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<WeatherData>;
      })
      .then(setData)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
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
        if (places.length === 0) setSearchError("候補が見つかりませんでした");
      })
      .catch((e: unknown) => {
        if (searchSeq.current !== seq) return;
        setSearchError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (searchSeq.current === seq) setSearching(false);
      });
  };

  return (
    <div className="h-full overflow-y-auto bg-gradient-to-b from-sky-900 to-slate-900 p-5 text-slate-100">
      <h1 className="text-lg font-bold">🌤️ {place.name}の天気</h1>
      <p className="mb-3 text-xs text-slate-400">
        {placeLabel(place)} · Open-Meteo API（キー不要）
      </p>

      {/* location picker */}
      <div className="mb-4 rounded-2xl bg-white/5 p-3">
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
              {p.name}
            </button>
          ))}
        </div>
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
            placeholder="地名で検索（例：Kyoto、横浜、London）"
            className="min-w-0 flex-1 rounded-full bg-slate-900/70 px-3 py-1.5 text-sm text-white outline-none ring-sky-500 placeholder:text-slate-500 focus:ring-2"
          />
          <button
            type="submit"
            disabled={searching || !query.trim()}
            className="rounded-full bg-sky-600 px-3 py-1.5 text-sm hover:bg-sky-500 disabled:opacity-40"
          >
            {searching ? "検索中…" : "検索"}
          </button>
        </form>
        {searchError && <p className="mt-2 text-xs text-amber-300">{searchError}</p>}
        {candidates && candidates.length > 0 && (
          <ul className="mt-2 divide-y divide-white/5 overflow-hidden rounded-xl bg-slate-900/60">
            {candidates.map((c, i) => (
              <li key={`${c.latitude},${c.longitude},${i}`}>
                <button
                  onClick={() => choose(c)}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-white/10"
                >
                  <span>{placeLabel(c)}</span>
                  <span className="text-xs text-slate-400">
                    {c.latitude.toFixed(2)}, {c.longitude.toFixed(2)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {loading && <p className="text-sm text-slate-300">取得中…</p>}
      {error && (
        <div className="rounded-xl bg-red-500/15 p-4 text-sm">
          <p className="font-medium text-red-200">天気を取得できませんでした</p>
          <p className="mt-1 text-red-300/80">{error}（ネットワーク接続を確認してください）</p>
          <button className="mt-3 rounded bg-white/10 px-3 py-1.5 hover:bg-white/20" onClick={load}>
            再試行
          </button>
        </div>
      )}

      {data && !loading && (
        <>
          <div className="mb-4 flex items-end gap-4 rounded-2xl bg-white/10 p-5">
            <span className="text-6xl font-light">{Math.round(data.current.temperature_2m)}°</span>
            <div className="pb-2 text-sm leading-relaxed">
              <div className="text-base font-medium">{describe(data.current.weather_code)}</div>
              <div className="text-slate-300">湿度 {data.current.relative_humidity_2m}% · 風速 {data.current.wind_speed_10m} km/h</div>
            </div>
          </div>
          <div className={`grid gap-1 text-center text-xs ${phone ? "grid-cols-4" : "grid-cols-7"}`}>
            {data.daily.time.map((t, i) => (
              <div key={t} className="rounded-lg bg-white/5 px-1 py-2">
                <div className="text-slate-400">
                  {new Date(t + "T00:00:00").toLocaleDateString("ja-JP", { weekday: "short" })}
                </div>
                <div className="my-1 font-medium">{describe(data.daily.weather_code[i])}</div>
                <div>
                  <span className="text-red-300">{Math.round(data.daily.temperature_2m_max[i])}°</span>{" "}
                  <span className="text-sky-300">{Math.round(data.daily.temperature_2m_min[i])}°</span>
                </div>
              </div>
            ))}
          </div>
          <button className="mt-4 rounded bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20" onClick={load}>
            更新
          </button>
        </>
      )}
    </div>
  );
}
