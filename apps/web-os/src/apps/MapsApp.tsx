import { useCallback, useMemo, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { usePhoneLayout } from "../lib/phoneLayout";
import { t } from "../lib/i18n";
import "./i18n/MapsApp";
import { I18nText } from "../components/I18nText";

/**
 * Google Maps — keyless embed app (2026-11-28, graduated from the
 * proxy wrapper at the user's request: "キー待ち組を、登録なしで
 * できるように").
 *
 * What is possible WITHOUT any registration (measured 2026-11-28):
 * the classic no-key embed form (maps.google.com/maps?q=…&output=
 * embed, and saddr/daddr for routes) needs no API key and no billing
 * account; it redirects to the public maps embed document and renders
 * a fully pannable / zoomable map with place search and routes.
 *
 * What is NOT possible without registration (stays "APIキー待ち"):
 * the Maps JavaScript API (custom markers, Street View integration,
 * Places autocomplete) requires an API key with a billing account.
 * This app uses only the keyless embed and says so in its header.
 *
 * The shell is served with COEP: credentialless, so the iframe opts
 * into credentialless mode via a ref callback that sets the attribute
 * BEFORE assigning src (the established YouTube / TikTok pattern).
 *
 * B11 renovation (2026-12-01): tabbed layout (map / favourites /
 * history) with favourite places and routes, travel-mode and
 * map-type switches, a zoom level setting, "show where I am" via
 * the browser's geolocation, origin/destination swap, per-place
 * memos, landmark quick buttons, history filter + delete, a link
 * copy action and last-view restore — all parameters of the same
 * keyless embed, plus on-device bookkeeping.
 */

type Mode = "place" | "route";
type Tab = "map" | "favs" | "history";
type Travel = "d" | "w" | "b" | "r";
type MapType = "m" | "k" | "h" | "p";

interface FavPlace {
  label: string;
  kind: "place" | "route";
  from?: string;
  to?: string;
  memo?: string;
}

const HISTORY_KEY = "webos.maps.history.v1";
const FAVS_KEY = "webos.maps.favs.v1";
const LAST_KEY = "webos.maps.last.v1";

const LANDMARKS = ["東京駅", "大阪城", "福岡空港", "札幌駅", "名古屋城", "京都駅", "久留米駅"];

function loadHistory(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as string[];
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string" && x) : [];
  } catch {
    return [];
  }
}
function loadFavs(): FavPlace[] {
  try {
    const raw = localStorage.getItem(FAVS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as FavPlace[];
    return Array.isArray(arr) ? arr.filter((x) => x && x.label) : [];
  } catch {
    return [];
  }
}
function saveJson(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage full/blocked: convenience data only */
  }
}

export default function MapsApp() {
  const phone = usePhoneLayout();
  const [mode, setMode] = useState<Mode>("place");
  const [tab, setTab] = useState<Tab>("map");
  const [query, setQuery] = useState("久留米駅");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [travel, setTravel] = useState<Travel>("d");
  const [mapType, setMapType] = useState<MapType>("m");
  const [zoom, setZoom] = useState(14);
  const [src, setSrc] = useState(() => {
    try {
      const last = localStorage.getItem(LAST_KEY);
      if (last) return last;
    } catch {
      /* ignore */
    }
    return `https://maps.google.com/maps?q=${encodeURIComponent("久留米駅")}&z=14&output=embed`;
  });
  const [external, setExternal] = useState(
    "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("久留米駅"),
  );
  const [history, setHistory] = useState<string[]>(loadHistory);
  const [favs, setFavs] = useState<FavPlace[]>(loadFavs);
  const [histFilter, setHistFilter] = useState("");
  const [copied, setCopied] = useState(false);
  const [geoError, setGeoError] = useState("");
  const [memoInput, setMemoInput] = useState("");

  const remember = useCallback((label: string) => {
    setHistory((prev) => {
      const next = [label, ...prev.filter((x) => x !== label)].slice(0, 30);
      saveJson(HISTORY_KEY, next);
      return next;
    });
  }, []);

  const applySrc = useCallback((url: string, ext: string) => {
    setSrc(url);
    setExternal(ext);
    saveJson(LAST_KEY, url);
  }, []);

  const showPlace = useCallback(
    (q: string, opts?: { type?: MapType; zoom?: number }) => {
      const queryText = q.trim();
      if (!queryText) return;
      const ty = opts?.type ?? mapType;
      const z = opts?.zoom ?? zoom;
      applySrc(
        `https://maps.google.com/maps?q=${encodeURIComponent(queryText)}&z=${z}&t=${ty}&output=embed`,
        "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(queryText),
      );
      remember(queryText);
    },
    [applySrc, mapType, remember, zoom],
  );

  const showRoute = useCallback(
    (a0?: string, b0?: string, tv?: Travel) => {
      const a = (a0 ?? from).trim();
      const b = (b0 ?? to).trim();
      if (!a || !b) return;
      const modeFlag = tv ?? travel;
      applySrc(
        `https://maps.google.com/maps?saddr=${encodeURIComponent(a)}&daddr=${encodeURIComponent(b)}&dirflg=${modeFlag}&output=embed`,
        `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(a)}&destination=${encodeURIComponent(b)}`,
      );
      remember(`${a} → ${b}`);
    },
    [applySrc, from, remember, to, travel],
  );

  const showCurrentLocation = useCallback(() => {
    setGeoError("");
    if (!navigator.geolocation) {
      setGeoError(t("この端末では現在地を取得できませんでした。"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const q = `${pos.coords.latitude},${pos.coords.longitude}`;
        setMode("place");
        setQuery(q);
        applySrc(
          `https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=16&output=embed`,
          `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`,
        );
        remember(t("現在地"));
      },
      () => setGeoError(t("現在地を取得できませんでした。位置情報の許可を確認してください。")),
      { timeout: 10000 },
    );
  }, [applySrc, remember]);

  const currentFav: FavPlace | null =
    mode === "place"
      ? { label: query.trim(), kind: "place" }
      : { label: `${from.trim()} → ${to.trim()}`, kind: "route", from: from.trim(), to: to.trim() };
  const isCurrentFav =
    !!currentFav &&
    currentFav.label.length > 0 &&
    favs.some((f) => f.label === currentFav.label && f.kind === currentFav.kind);

  const toggleCurrentFav = useCallback(() => {
    if (!currentFav || !currentFav.label || currentFav.label === " → ") return;
    setFavs((prev) => {
      const has = prev.some((f) => f.label === currentFav.label && f.kind === currentFav.kind);
      const next = has
        ? prev.filter((f) => !(f.label === currentFav.label && f.kind === currentFav.kind))
        : [{ ...currentFav, memo: memoInput || undefined }, ...prev];
      saveJson(FAVS_KEY, next);
      return next;
    });
  }, [currentFav, memoInput]);

  const openFav = useCallback(
    (f: FavPlace) => {
      setTab("map");
      if (f.kind === "route" && f.from && f.to) {
        setMode("route");
        setFrom(f.from);
        setTo(f.to);
        showRoute(f.from, f.to);
      } else {
        setMode("place");
        setQuery(f.label);
        showPlace(f.label);
      }
    },
    [showPlace, showRoute],
  );

  const openHistoryEntry = useCallback(
    (h: string) => {
      setTab("map");
      if (h.includes(" → ")) {
        const [a, b] = h.split(" → ");
        setMode("route");
        setFrom(a);
        setTo(b);
        showRoute(a, b);
      } else {
        setMode("place");
        setQuery(h);
        showPlace(h);
      }
    },
    [showPlace, showRoute],
  );

  const filteredHistory = useMemo(
    () => history.filter((h) => !histFilter || h.includes(histFilter)),
    [histFilter, history],
  );

  // Input suggestions for the place / origin / destination fields:
  // favourite places first, then plain (non-route) history entries,
  // then the built-in landmarks. Native <datalist> keeps this keyless.
  const suggestions = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const push = (s: string) => {
      const v = s.trim();
      if (v && !seen.has(v)) {
        seen.add(v);
        out.push(v);
      }
    };
    favs.filter((f) => f.kind === "place").forEach((f) => push(f.label));
    history.filter((h) => !h.includes(" → ")).forEach(push);
    LANDMARKS.forEach(push);
    return out.slice(0, 40);
  }, [favs, history]);

  // Route mode: fill the origin from the browser's geolocation, and
  // show the route right away when a destination is already entered.
  const useCurrentLocationAsOrigin = useCallback(() => {
    setGeoError("");
    if (!navigator.geolocation) {
      setGeoError(t("この端末では現在地を取得できませんでした。"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const q = `${pos.coords.latitude},${pos.coords.longitude}`;
        setFrom(q);
        if (to.trim()) showRoute(q, to.trim());
      },
      () => setGeoError(t("現在地を取得できませんでした。位置情報の許可を確認してください。")),
      { timeout: 10000 },
    );
  }, [showRoute, to]);

  // Promote a history entry straight into favourites (place or route).
  const favFromHistory = useCallback(
    (h: string) => {
      const entry: FavPlace = h.includes(" → ")
        ? (() => {
            const [a, b] = h.split(" → ");
            return { label: h, kind: "route" as const, from: a, to: b };
          })()
        : { label: h, kind: "place" as const };
      setFavs((prev) => {
        if (prev.some((f) => f.label === entry.label && f.kind === entry.kind)) return prev;
        const next = [entry, ...prev];
        saveJson(FAVS_KEY, next);
        return next;
      });
    },
    [],
  );
  const isHistoryFav = useCallback(
    (h: string) =>
      favs.some(
        (f) => f.label === h && f.kind === (h.includes(" → ") ? "route" : "place"),
      ),
    [favs],
  );

  const travelOptions: { id: Travel; label: string }[] = [
    { id: "d", label: t("車") },
    { id: "w", label: t("徒歩") },
    { id: "b", label: t("自転車") },
    { id: "r", label: t("電車・バス") },
  ];
  const typeOptions: { id: MapType; label: string }[] = [
    { id: "m", label: t("地図") },
    { id: "k", label: t("航空写真") },
    { id: "h", label: t("航空写真＋ラベル") },
    { id: "p", label: t("地形") },
  ];
  const tabs: { id: Tab; label: string }[] = [
    { id: "map", label: t("地図") },
    { id: "favs", label: t("お気に入り") },
    { id: "history", label: t("履歴") },
  ];

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-800 dark:text-slate-100">
      <div className="border-b border-slate-200 dark:border-slate-800 px-3 py-2">
        <div className="flex items-center gap-2">
          <LucideGlyph name="map" size={16} />
          <span className="text-sm font-semibold">{t("Google マップ")}</span>
          <span className="rounded-full bg-sky-900/70 px-2 py-0.5 text-[11px] text-sky-200">
            {t("キーなし埋め込み地図")}
          </span>
          <span className="flex-1" />
          <div className="flex gap-1">
            {tabs.map((x) => (
              <button
                key={x.id}
                onClick={() => setTab(x.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] ${
                  tab === x.id ? "bg-sky-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-700"
                }`}
              >
                {x.label}
              </button>
            ))}
          </div>
        </div>
        {tab === "map" && (
          <>
            <div className="mt-2 flex items-center gap-2">
              <div className="flex overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 text-xs">
                <button
                  onClick={() => setMode("place")}
                  className={`px-3 py-1.5 ${mode === "place" ? "bg-sky-600 text-white" : "text-slate-600 dark:text-slate-300"}`}
                >
                  {t("場所")}
                </button>
                <button
                  onClick={() => setMode("route")}
                  className={`px-3 py-1.5 ${mode === "route" ? "bg-sky-600 text-white" : "text-slate-600 dark:text-slate-300"}`}
                >
                  {t("経路")}
                </button>
              </div>
              <button
                onClick={showCurrentLocation}
                className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-700"
              >
                {t("現在地を表示")}
              </button>
              <button
                onClick={toggleCurrentFav}
                className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-700"
              >
                {isCurrentFav ? <I18nText jp={"お気に入り済み"} /> : <I18nText jp={"お気に入り"} />}
              </button>
            </div>
            {geoError && <p className="mt-1.5 text-xs text-red-300">{geoError}</p>}
            <datalist id="maps-suggestions">
              {suggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
            {mode === "place" ? (
              <>
                <div className={`mt-2 flex gap-2 ${phone ? "flex-col" : "flex-row"}`}>
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") showPlace(query);
                    }}
                    list="maps-suggestions"
                    placeholder={t("場所・住所・駅名を入力")}
                    aria-label={t("場所・住所・駅名を入力")}
                    className="min-w-0 flex-1 rounded-full bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none ring-sky-600 focus:ring-2"
                  />
                  <button
                    onClick={() => showPlace(query)}
                    className="rounded-full bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500"
                  >
                    {t("表示する")}
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-slate-500">{t("地図の種類")}</span>
                  {typeOptions.map((o) => (
                    <button
                      key={o.id}
                      onClick={() => {
                        setMapType(o.id);
                        showPlace(query, { type: o.id });
                      }}
                      className={`rounded-full px-2.5 py-1 ${mapType === o.id ? "bg-sky-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-700"}`}
                    >
                      {o.label}
                    </button>
                  ))}
                  <span className="ml-2 text-slate-500">{t("拡大")}</span>
                  <input
                    type="range"
                    min={5}
                    max={20}
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                    onMouseUp={() => showPlace(query)}
                    onTouchEnd={() => showPlace(query)}
                    aria-label={t("拡大")}
                    className="w-24 accent-sky-500"
                  />
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {LANDMARKS.map((lm) => (
                    <button
                      key={lm}
                      onClick={() => {
                        setQuery(lm);
                        showPlace(lm);
                      }}
                      className="rounded-full bg-slate-50 dark:bg-slate-900 px-2.5 py-1 text-[11px] text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800"
                    >
                      {lm}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className={`mt-2 flex gap-2 ${phone ? "flex-col" : "flex-row"}`}>
                  <input
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                    list="maps-suggestions"
                    placeholder={t("出発地")}
                    aria-label={t("出発地")}
                    className="min-w-0 flex-1 rounded-full bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none ring-sky-600 focus:ring-2"
                  />
                  <button
                    onClick={() => {
                      const a = from;
                      setFrom(to);
                      setTo(a);
                    }}
                    className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-700"
                    title={t("出発地と目的地を入れ替える")}
                  >
                    <LucideGlyph name="arrow-right-left" size={14} />
                  </button>
                  <input
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") showRoute();
                    }}
                    list="maps-suggestions"
                    placeholder={t("目的地")}
                    aria-label={t("目的地")}
                    className="min-w-0 flex-1 rounded-full bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none ring-sky-600 focus:ring-2"
                  />
                  <button
                    onClick={() => showRoute()}
                    className="rounded-full bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500"
                  >
                    {t("経路を表示")}
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-slate-500">{t("移動手段")}</span>
                  {travelOptions.map((o) => (
                    <button
                      key={o.id}
                      onClick={() => {
                        setTravel(o.id);
                        showRoute(undefined, undefined, o.id);
                      }}
                      className={`rounded-full px-2.5 py-1 ${travel === o.id ? "bg-sky-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-700"}`}
                    >
                      {o.label}
                    </button>
                  ))}
                  <button
                    onClick={useCurrentLocationAsOrigin}
                    className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-600 dark:text-slate-300 hover:bg-slate-700"
                  >
                    {t("現在地を出発地に")}
                  </button>
                </div>
              </>
            )}
            <input
              value={memoInput}
              onChange={(e) => setMemoInput(e.target.value)}
              placeholder={t("この場所・経路のメモ（お気に入り保存時に一緒に保存）")}
              aria-label={t("この場所・経路のメモ（お気に入り保存時に一緒に保存）")}
              className="mt-2 w-full rounded-full bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none ring-sky-600 focus:ring-2"
            />
          </>
        )}
      </div>

      {tab === "map" && (
        <>
          <div className="relative min-h-0 flex-1 bg-slate-50 dark:bg-slate-900">
            <iframe
              key={src}
              ref={(el) => {
                if (!el) return;
                // COEP: credentialless shell — set the attribute BEFORE
                // assigning src, never as a JSX prop (YouTube pattern).
                el.setAttribute("credentialless", "");
                if (el.getAttribute("src") !== src) el.src = src;
              }}
              title="Google Maps embed"
              className="absolute inset-0 h-full w-full"
              allow="geolocation; fullscreen"
              allowFullScreen
            />
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-slate-200 dark:border-slate-800 px-3 py-1.5">
            <button
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(external)
                  .then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1500);
                  })
                  .catch(() => {});
              }}
              className="text-[11px] text-slate-500 dark:text-slate-400 underline hover:text-slate-700 dark:text-slate-200"
            >
              {copied ? t("コピーしました") : t("リンクをコピー")}
            </button>
            <a
              href={external}
              target="_blank"
              rel="noreferrer"
              className="text-[11px] text-slate-500 dark:text-slate-400 underline hover:text-slate-700 dark:text-slate-200"
            >
              {t("Google マップで開く")}
            </a>
          </div>
        </>
      )}

      {tab === "favs" && (
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {favs.length === 0 && (
            <p className="text-sm text-slate-500">{t("お気に入りはまだありません。")}</p>
          )}
          {favs.map((f, i) => (
            <div key={`${f.label}-${i}`} className="flex items-center gap-2 rounded-2xl bg-slate-50 dark:bg-slate-900 px-3 py-2">
              <button onClick={() => openFav(f)} className="min-w-0 flex-1 text-left">
                <span className="block truncate text-sm text-slate-800 dark:text-slate-100">{f.label}</span>
                <span className="block text-[11px] text-slate-500">
                  {f.kind === "route" ? t("経路") : t("場所")}
                  {f.memo ? ` ・ ${f.memo}` : ""}
                </span>
              </button>
              <button
                onClick={() => {
                  const next = favs.filter((_, j) => j !== i);
                  setFavs(next);
                  saveJson(FAVS_KEY, next);
                }}
                className="shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-700"
                title={t("削除")}
              >
                <LucideGlyph name="x" size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === "history" && (
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          <div className="flex items-center gap-2">
            <input
              value={histFilter}
              onChange={(e) => setHistFilter(e.target.value)}
              placeholder={t("履歴を絞り込む")}
              aria-label={t("履歴を絞り込む")}
              className="min-w-0 flex-1 rounded-full bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none ring-sky-600 focus:ring-2"
            />
            <button
              onClick={() => {
                setHistory([]);
                saveJson(HISTORY_KEY, []);
              }}
              className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-700"
            >
              {t("履歴をすべて消す")}
            </button>
          </div>
          {filteredHistory.length === 0 && (
            <p className="text-sm text-slate-500">{t("履歴はまだありません。")}</p>
          )}
          {filteredHistory.map((h) => (
            <div key={h} className="flex items-center gap-2 rounded-2xl bg-slate-50 dark:bg-slate-900 px-3 py-2">
              <button
                onClick={() => openHistoryEntry(h)}
                className="min-w-0 flex-1 truncate text-left text-sm text-slate-800 dark:text-slate-100"
                title={h}
              >
                {h}
              </button>
              <button
                onClick={() => favFromHistory(h)}
                disabled={isHistoryFav(h)}
                className="shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-700 disabled:opacity-50"
                title={t("お気に入りに追加")}
              >
                {<LucideGlyph name="star" size={16} color={isHistoryFav(h) ? "#f59e0b" : "#94a3b8"} />}
              </button>
              <button
                onClick={() => {
                  const next = history.filter((x) => x !== h);
                  setHistory(next);
                  saveJson(HISTORY_KEY, next);
                }}
                className="shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-700"
                title={t("履歴から削除")}
              >
                <LucideGlyph name="x" size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
