import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { usePhoneLayout } from "../lib/phoneLayout";
import { useChromebookMode } from "../lib/chromebookMode";

import { t } from "../lib/i18n";
import "./i18n/PhotosApp";
import { I18nText } from "../components/I18nText";
/**
 * Photos — a REAL photo viewer (2026-11-26 upgrade): instead of
 * canvas-generated sample scenes, it browses real photographs from
 * picsum.photos (Lorem Picsum; photos sourced from Unsplash). The
 * list API is keyless with CORS `*` (measured 2026-11-26); images
 * are served by the picsum CDN in arbitrary sizes. Photographer
 * credit is shown for the selected photo. The old canvas scenes are
 * gone — on a network error the app says so and offers retry.
 *
 * 2.2 (B06 renovation): favorites (persisted), favorites-only filter,
 * author search, slideshow with interval choice, grid view, display
 * size (quality) choice, grayscale / blur effects, download of the
 * original, a details panel, prev/next + keyboard navigation and
 * random-page loading. Layout moved to a rounded card stage with a
 * toolbar header and an info side panel.
 */

interface PicsumPhoto {
  id: string;
  author: string;
  width: number;
  height: number;
  url: string;
  download_url: string;
}

const LIST = "https://picsum.photos/v2/list";
const PAGE_SIZE = 24;
const FAV_KEY = "webos.photos.favorites.v1";
const SET_KEY = "webos.photos.settings.v1";

interface PhotoSettings {
  size: number;
  gray: boolean;
  blur: number;
  intervalSec: number;
}

function loadSettings(): PhotoSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(SET_KEY) || "{}") as Partial<PhotoSettings>;
    return {
      size: [600, 1000, 1600].includes(raw.size ?? 1000) ? (raw.size as number) : 1000,
      gray: !!raw.gray,
      blur: [0, 1, 2, 3, 5].includes(raw.blur ?? 0) ? (raw.blur as number) : 0,
      intervalSec: [2, 4, 8].includes(raw.intervalSec ?? 4) ? (raw.intervalSec as number) : 4,
    };
  } catch {
    return { size: 1000, gray: false, blur: 0, intervalSec: 4 };
  }
}

function loadFavorites(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(FAV_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Fetch with a hard timeout: a stalled connection must become the
 *  error + retry state, never an infinite spinner. */
async function fetchT(url: string, ms = 25000): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { signal: ctl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export default function PhotosApp() {
  const phone = usePhoneLayout();
  // Chromebook mode: ChromeOS "Gallery"-style light skin (white stage,
  // Google-blue accent, translucent light viewer bars). OFF keeps the
  // original dark classes verbatim — every className branches on `cb`.
  const cb = useChromebookMode();
  // Pill toggle button: active style differs per button in dark mode
  // (rose / sky / emerald), so the caller passes its dark active class;
  // in CB mode every active toggle is the light-blue #d3e3fd selection.
  const chip = (active: boolean, darkActive: string) =>
    cb
      ? `rounded-full px-3 py-1.5 text-xs ${active ? "bg-[#d3e3fd] font-semibold text-[#0b57d0]" : "bg-[#f0f4f9] text-[#3c4043] hover:bg-[#e8eaed]"}`
      : `rounded-full px-3 py-1.5 text-xs ${active ? darkActive : "bg-white/10 hover:bg-white/20"}`;
  const cbSelect = cb
    ? "rounded-lg bg-[#f0f4f9] px-1.5 py-1 text-xs text-[#202124] outline-none focus-visible:ring-2 focus-visible:ring-[#1a73e8]"
    : "rounded-lg bg-slate-100 dark:bg-slate-800 px-1.5 py-1 text-xs text-slate-800 dark:text-slate-100 outline-none focus-visible:ring-2 focus-visible:ring-sky-500";
  const cbLabel = cb
    ? "flex items-center gap-1 text-xs text-[#5f6368]"
    : "flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400";
  const cbPlainBtn = cb
    ? "rounded-full bg-[#f0f4f9] px-3 py-1.5 text-xs text-[#3c4043] hover:bg-[#e8eaed]"
    : "rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20";
  const [photos, setPhotos] = useState<PicsumPhoto[]>([]);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [endReached, setEndReached] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(loadFavorites);
  const [favOnly, setFavOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [settings, setSettings] = useState<PhotoSettings>(loadSettings);
  const [playing, setPlaying] = useState(false);
  const [grid, setGrid] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
  }, [settings]);

  const loadPage = useCallback(async (p: number, replace: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetchT(`${LIST}?page=${p}&limit=${PAGE_SIZE}`);
      if (!res.ok) throw new Error(`picsum ${res.status}`);
      const data = (await res.json()) as PicsumPhoto[];
      if (data.length < PAGE_SIZE) setEndReached(true);
      setPhotos((prev) => (replace ? data : [...prev, ...data.filter((d) => !prev.some((x) => x.id === d.id))]));
      if (replace) setSelectedId(data[0]?.id ?? null);
    } catch {
      setError(t("写真を読み込めませんでした（通信エラー）。"));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void loadPage(1, true);
  }, [loadPage]);

  const view = useMemo(() => {
    const q = query.trim().toLowerCase();
    return photos.filter((p) => {
      if (favOnly && !favorites.includes(p.id)) return false;
      if (q && !p.author.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [photos, favOnly, favorites, query]);

  const current = view.find((p) => p.id === selectedId) ?? view[0];
  const currentIdx = current ? view.findIndex((p) => p.id === current.id) : -1;

  const select = useCallback((id: string) => {
    setSelectedId(id);
    setZoom(1);
  }, []);

  const step = useCallback((d: number) => {
    if (view.length === 0) return;
    const i = currentIdx < 0 ? 0 : (currentIdx + d + view.length) % view.length;
    select(view[i].id);
  }, [view, currentIdx, select]);

  // Slideshow: advance inside the current (possibly filtered) view.
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => step(1), settings.intervalSec * 1000);
    return () => window.clearInterval(id);
  }, [playing, settings.intervalSec, step]);

  // Keyboard navigation on the stage.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!stageRef.current?.contains(document.activeElement) && document.activeElement !== document.body) return;
      if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "+" || e.key === "=") setZoom((z) => Math.min(3, z + 0.25));
      else if (e.key === "-") setZoom((z) => Math.max(0.5, z - 0.25));
      else if (e.key === "0") setZoom(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);

  const toggleFav = (id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try { localStorage.setItem(FAV_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  const shuffle = () => {
    if (view.length < 2) return;
    let i = Math.floor(Math.random() * view.length);
    if (view[i].id === current?.id) i = (i + 1) % view.length;
    select(view[i].id);
  };

  const loadRandomPage = () => {
    const p = 1 + Math.floor(Math.random() * 40);
    setPage(p);
    setEndReached(false);
    void loadPage(p, true);
  };

  const imgUrl = (p: PicsumPhoto, w: number, h: number) => {
    const params: string[] = [];
    if (settings.gray) params.push("grayscale");
    if (settings.blur > 0) params.push(`blur=${settings.blur}`);
    return `https://picsum.photos/id/${p.id}/${w}/${h}${params.length ? `?${params.join("&")}` : ""}`;
  };

  const isFav = current ? favorites.includes(current.id) : false;
  const [savingView, setSavingView] = useState(false);
  const [saveViewMsg, setSaveViewMsg] = useState("");

  // Download the photo at the currently selected display size/effects
  // (the "原寸" link stays as-is). picsum serves CORS *, so fetch->blob
  // gives a real download instead of opening a tab.
  const downloadCurrentView = async () => {
    if (!current || savingView) return;
    setSavingView(true);
    setSaveViewMsg("");
    try {
      const res = await fetch(imgUrl(current, settings.size, Math.round((settings.size * 7) / 10)));
      if (!res.ok) throw new Error(`picsum ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `photo-${current.id}-${settings.size}.jpg`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setSaveViewMsg(t("保存しました"));
    } catch {
      setSaveViewMsg(t("保存に失敗しました"));
    } finally {
      setSavingView(false);
    }
  };

  return (
    <div className={cb ? "flex h-full flex-col bg-[#f8f9fa] text-[#202124]" : "flex h-full flex-col bg-slate-950 text-slate-800 dark:text-slate-100"}>
      {/* Toolbar header */}
      <div className={cb ? "flex flex-wrap items-center gap-2 border-b border-[#dadce0] bg-white px-3 py-2.5" : "flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2"}>
        <span className="inline-flex items-center gap-1 text-sm font-semibold"><LucideGlyph name="image" size={14} /> {t("フォト")}</span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("作者名で検索")}
          className={cb ? "w-36 rounded-full bg-[#f0f4f9] px-3 py-1.5 text-xs text-[#202124] outline-none ring-[#1a73e8] placeholder:text-[#80868b] focus:ring-2" : "w-36 rounded-full bg-white/10 px-3 py-1.5 text-xs outline-none ring-sky-500 placeholder:text-slate-500 focus:ring-2"}
        />
        <button
          className={chip(favOnly, "bg-rose-600 font-semibold")}
          onClick={() => setFavOnly((v) => !v)}
        >
          {<I18nText jp={"お気に入りのみ"} icon="heart" />}</button>
        <button
          className={chip(grid, "bg-sky-600 font-semibold")}
          onClick={() => setGrid((v) => !v)}
        >
          {grid ? <I18nText jp={"大きく表示"} /> : t("▦ 一覧表示")}</button>
        <button
          className={chip(playing, "bg-emerald-600 font-semibold")}
          onClick={() => setPlaying((v) => !v)}
        >
          {playing ? <I18nText jp={"スライドショー停止"} /> : <I18nText jp={"スライドショー"} />}</button>
        <label className={cbLabel}>
          {t("間隔")}
          <select
            value={settings.intervalSec}
            onChange={(e) => setSettings((s) => ({ ...s, intervalSec: Number(e.target.value) }))}
            className={cbSelect}
          >
            {[2, 4, 8].map((n) => <option key={n} value={n}>{n}{t("秒")}</option>)}
          </select>
        </label>
        <label className={cbLabel}>
          {t("画質")}
          <select
            value={settings.size}
            onChange={(e) => setSettings((s) => ({ ...s, size: Number(e.target.value) }))}
            className={cbSelect}
          >
            <option value={600}>{t("軽量")}</option>
            <option value={1000}>{t("標準")}</option>
            <option value={1600}>{t("高画質")}</option>
          </select>
        </label>
        <button
          className={chip(settings.gray, "bg-sky-600 font-semibold")}
          onClick={() => setSettings((s) => ({ ...s, gray: !s.gray }))}
        >
          {t("モノクロ")}</button>
        <label className={cbLabel}>
          {t("ぼかし")}
          <select
            value={settings.blur}
            onChange={(e) => setSettings((s) => ({ ...s, blur: Number(e.target.value) }))}
            className={cbSelect}
          >
            {[0, 1, 2, 3, 5].map((n) => <option key={n} value={n}>{n === 0 ? t("なし") : n}</option>)}
          </select>
        </label>
        <button className={cbPlainBtn} onClick={loadRandomPage}>
          {<I18nText jp={"ランダムな写真集"} />}</button>
        <span className={cb ? "ml-auto text-xs text-[#5f6368]" : "ml-auto text-xs text-slate-500"}>
          {t("{count} 枚", { "count": view.length })}{favOnly || query ? t("（絞り込み中）") : ""}
        </span>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Stage */}
        <div ref={stageRef} tabIndex={0} className={cb ? "relative flex min-w-0 flex-1 items-center justify-center overflow-hidden bg-white outline-none" : "relative flex min-w-0 flex-1 items-center justify-center overflow-hidden bg-black/50 outline-none"}>
          {grid ? (
            <div className={cb ? "grid h-full w-full grid-cols-3 content-start gap-4 overflow-y-auto bg-white p-4 sm:grid-cols-4" : "grid h-full w-full grid-cols-3 content-start gap-2 overflow-y-auto p-3 sm:grid-cols-4"}>
              {view.map((p) => (
                <button
                  key={p.id}
                  className={cb ? `relative overflow-hidden rounded-2xl shadow-sm ring-2 ${current?.id === p.id ? "ring-[#1a73e8]" : "ring-transparent"}` : `relative overflow-hidden rounded-xl ring-2 ${current?.id === p.id ? "ring-sky-400" : "ring-transparent"}`}
                  onClick={() => { select(p.id); setGrid(false); }}
                >
                  <img src={imgUrl(p, 300, 200)} alt={p.author} className="aspect-[3/2] w-full object-cover" loading="lazy" />
                  {favorites.includes(p.id) && <span className={cb ? "absolute right-1 top-1 rounded bg-white/85 px-1 text-[10px] text-[#a50e0e]" : "absolute right-1 top-1 rounded bg-black/60 px-1 text-[10px]"}><LucideGlyph name="heart" size={10} color="#e11d48" /></span>}
                  <span className={cb ? "absolute inset-x-0 bottom-0 truncate bg-white/85 px-1.5 py-0.5 text-left text-[10px] text-[#202124]" : "absolute inset-x-0 bottom-0 truncate bg-black/60 px-1.5 py-0.5 text-left text-[10px]"}>{p.author}</span>
                </button>
              ))}
              {view.length === 0 && <p className={cb ? "col-span-full py-8 text-center text-sm text-[#5f6368]" : "col-span-full py-8 text-center text-sm text-slate-500"}>{t("条件に合う写真がありません")}</p>}
            </div>
          ) : current ? (
            <>
              <img
                src={imgUrl(current, settings.size, Math.round((settings.size * 7) / 10))}
                alt={`Photo by ${current.author}`}
                className={cb ? "max-h-full max-w-full rounded-2xl object-contain shadow-lg transition-transform" : "max-h-full max-w-full rounded-lg object-contain transition-transform"}
                style={{ transform: `scale(${zoom})` }}
              />
              <button
                className={cb ? "absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/85 px-3 py-2 text-lg text-[#202124] shadow-md ring-1 ring-[#dadce0] hover:bg-white" : "absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/60 px-3 py-2 text-lg hover:bg-black/80"}
                onClick={() => step(-1)}
                aria-label={t("前の写真")}
              >‹</button>
              <button
                className={cb ? "absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/85 px-3 py-2 text-lg text-[#202124] shadow-md ring-1 ring-[#dadce0] hover:bg-white" : "absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/60 px-3 py-2 text-lg hover:bg-black/80"}
                onClick={() => step(1)}
                aria-label={t("次の写真")}
              >›</button>
            </>
          ) : busy ? (
            <span className={cb ? "text-sm text-[#5f6368]" : "text-sm text-slate-500"}>{t("読み込み中…")}</span>
          ) : view.length === 0 && (favOnly || query.trim()) ? (
            <span className="flex flex-col items-center gap-2">
              <span className={cb ? "text-sm text-[#5f6368]" : "text-sm text-slate-500"}>{t("条件に合う写真がありません")}</span>
              <button
                className={cbPlainBtn}
                onClick={() => { setFavOnly(false); setQuery(""); }}
              >
                {t("絞り込みを解除")}</button>
            </span>
          ) : (
            <span className={cb ? "text-sm text-[#5f6368]" : "text-sm text-slate-500"}>{t("写真がありません")}</span>
          )}
          {!grid && current && (
            <span className={cb ? "absolute left-3 top-3 max-w-[80%] truncate rounded-full bg-white/85 px-3 py-1 text-xs text-[#202124] shadow-sm ring-1 ring-[#dadce0]" : "absolute left-3 top-3 max-w-[80%] truncate rounded-full bg-black/60 px-3 py-1 text-xs"}>
              <span className="inline-flex items-center gap-1"><LucideGlyph name="camera" size={12} /> {current.author}</span>（{current.width}×{current.height}）
            </span>
          )}
          {error && (
            <div className={cb ? "absolute inset-x-3 top-3 rounded-2xl border border-[#f2b8b5] bg-[#fce8e6] px-4 py-3 text-center text-sm text-[#a50e0e]" : "absolute inset-x-3 top-3 rounded-2xl border border-red-900/60 bg-red-950/90 px-4 py-3 text-center text-sm text-red-200"}>
              {error}
              <button
                className={cb ? "ml-2 rounded-full bg-white px-3 py-1 text-[#202124] ring-1 ring-[#dadce0] hover:bg-[#f0f4f9]" : "ml-2 rounded-full bg-slate-700 px-3 py-1 text-slate-800 dark:text-slate-100 hover:bg-slate-600"}
                onClick={() => void loadPage(page, photos.length === 0)}
              >
                {t("再試行")}</button>
            </div>
          )}
        </div>

        {/* Info side panel */}
        {showInfo && current && !phone && (
          <aside className={cb ? "w-60 shrink-0 space-y-2 overflow-y-auto border-l border-[#dadce0] bg-white p-3 text-xs text-[#3c4043]" : "w-60 shrink-0 space-y-2 overflow-y-auto border-l border-white/10 p-3 text-xs text-slate-600 dark:text-slate-300"}>
            <h3 className={cb ? "text-sm font-semibold text-[#202124]" : "text-sm font-semibold text-slate-800 dark:text-slate-100"}>{t("写真の詳細")}</h3>
            <p>{t("作者")}: {current.author}</p>
            <p>{t("写真ID")}: {current.id}</p>
            <p>{t("元の大きさ")}: {current.width} × {current.height}</p>
            <p>{t("お気に入り")}: {isFav ? t("登録済み") : t("未登録")}</p>
            <a href={current.url} target="_blank" rel="noreferrer" className={cb ? "block text-[#1a73e8] underline" : "block text-sky-400 underline"}>
              {t("出典ページ（Unsplash）を開く")}</a>
            <a href={current.download_url} target="_blank" rel="noreferrer" className={cb ? "block text-[#1a73e8] underline" : "block text-sky-400 underline"}>
              {t("原寸画像を開く")}</a>
          </aside>
        )}
      </div>

      {/* Action bar */}
      {current && !grid && (
        <div className={cb ? "flex flex-wrap items-center gap-2 border-t border-[#dadce0] bg-white/85 px-3 py-2" : "flex flex-wrap items-center gap-2 border-t border-white/10 px-3 py-2"}>
          <button
            className={chip(isFav, "bg-rose-600 font-semibold")}
            onClick={() => toggleFav(current.id)}
          >
            {isFav ? <I18nText jp={"お気に入り済み"} icon="heart" /> : <I18nText jp={"お気に入りに追加"} icon="heart" />}</button>
          <a
            href={current.download_url}
            target="_blank"
            rel="noreferrer"
            className={cbPlainBtn}
          >
            {<I18nText jp={"原寸をダウンロード"} />}</a>
          <button
            className={cbPlainBtn}
            disabled={savingView}
            onClick={() => void downloadCurrentView()}
          >
            {savingView ? t("保存中…") : t("⬇ 表示サイズで保存")}</button>
          {saveViewMsg && <span className={cb ? "text-xs text-[#5f6368]" : "text-xs text-slate-400"}>{saveViewMsg}</span>}
          <button
            className={chip(showInfo, "bg-sky-600 font-semibold")}
            onClick={() => setShowInfo((v) => !v)}
          >
            {<I18nText jp={"詳細"} />}</button>
          <span className={cb ? "text-xs text-[#5f6368]" : "text-xs text-slate-500"}>{currentIdx + 1} / {view.length}</span>
        </div>
      )}

      {/* Thumbnail strip */}
      <div className={cb ? "flex items-center gap-2 border-t border-[#dadce0] bg-white p-2" : "flex items-center gap-2 border-t border-white/10 p-2"}>
        <div className="flex flex-1 gap-2 overflow-x-auto">
          {view.map((p) => (
            <button
              key={p.id}
              className={cb ? `relative shrink-0 overflow-hidden rounded-lg ring-2 ${current?.id === p.id ? "ring-[#1a73e8]" : "ring-transparent"}` : `relative shrink-0 overflow-hidden rounded-lg ring-2 ${current?.id === p.id ? "ring-sky-400" : "ring-transparent"}`}
              onClick={() => select(p.id)}
            >
              <img src={imgUrl(p, 200, 120)} alt={p.author} className="h-12 w-[4.5rem] object-cover" loading="lazy" />
              {favorites.includes(p.id) && <span className={cb ? "absolute right-0.5 top-0.5 rounded bg-white/85 px-0.5 text-[9px] text-[#a50e0e]" : "absolute right-0.5 top-0.5 rounded bg-black/60 px-0.5 text-[9px]"}><LucideGlyph name="heart" size={10} color="#e11d48" /></span>}
            </button>
          ))}
          {!endReached && !favOnly && !query && (
            <button
              className={cb ? "flex h-12 w-[4.5rem] shrink-0 items-center justify-center rounded-lg bg-[#f0f4f9] text-xs text-[#202124] hover:bg-[#e8eaed]" : "flex h-12 w-[4.5rem] shrink-0 items-center justify-center rounded-lg bg-white/10 text-xs text-slate-700 dark:text-slate-200 hover:bg-white/20"}
              disabled={busy}
              onClick={() => { const n = page + 1; setPage(n); void loadPage(n, false); }}
            >
              {busy ? "…" : t("もっと見る")}
            </button>
          )}
        </div>
        <div className={`flex shrink-0 items-center gap-1 ${phone ? "flex-col" : ""}`}>
          <button className={cb ? "rounded-full bg-[#f0f4f9] px-2 py-1 text-[#202124] hover:bg-[#e8eaed]" : "rounded-full bg-white/10 px-2 py-1 hover:bg-white/20"} onClick={shuffle} title={t("ランダムな写真へ")}><LucideGlyph name="dices" size={14} /></button>
          <button className={cb ? "rounded-full bg-[#f0f4f9] px-2 py-1 text-[#202124] hover:bg-[#e8eaed]" : "rounded-full bg-white/10 px-2 py-1 hover:bg-white/20"} onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} title={t("縮小（-キー）")}>−</button>
          <button className="w-12 text-center font-mono text-xs" onClick={() => setZoom(1)} title={t("100%に戻す（0キー）")}>{Math.round(zoom * 100)}%</button>
          <button className={cb ? "rounded-full bg-[#f0f4f9] px-2 py-1 text-[#202124] hover:bg-[#e8eaed]" : "rounded-full bg-white/10 px-2 py-1 hover:bg-white/20"} onClick={() => setZoom((z) => Math.min(3, z + 0.25))} title={t("拡大（+キー）")}>＋</button>
        </div>
      </div>
      <p className={cb ? "bg-white px-3 pb-2 text-xs text-[#5f6368]" : "px-3 pb-2 text-xs text-slate-500"}>
        {t("写真は picsum.photos（Lorem Picsum、Unsplash の写真）から取得しています。カメラアプリで撮った写真はあちらに表示されます。")}</p>
    </div>
  );
}
