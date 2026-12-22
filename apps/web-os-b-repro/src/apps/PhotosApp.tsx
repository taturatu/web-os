import { useCallback, useEffect, useState } from "react";
import { usePhoneLayout } from "../lib/phoneLayout";

/**
 * Photos — a REAL photo viewer (2026-11-26 upgrade): instead of
 * canvas-generated sample scenes, it browses real photographs from
 * picsum.photos (Lorem Picsum; photos sourced from Unsplash). The
 * list API is keyless with CORS `*` (measured 2026-11-26); images
 * are served by the picsum CDN in arbitrary sizes. Photographer
 * credit is shown for the selected photo. The old canvas scenes are
 * gone — on a network error the app says so and offers retry.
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
  const [photos, setPhotos] = useState<PicsumPhoto[]>([]);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [endReached, setEndReached] = useState(false);

  const loadPage = useCallback(async (p: number, replace: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetchT(`${LIST}?page=${p}&limit=${PAGE_SIZE}`);
      if (!res.ok) throw new Error(`picsum ${res.status}`);
      const data = (await res.json()) as PicsumPhoto[];
      if (data.length < PAGE_SIZE) setEndReached(true);
      setPhotos((prev) => {
        const next = replace ? data : [...prev, ...data.filter((d) => !prev.some((x) => x.id === d.id))];
        return next;
      });
      if (replace) setSelected(0);
    } catch {
      setError("写真を読み込めませんでした（通信エラー）。");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void loadPage(1, true);
  }, [loadPage]);

  const current = photos[selected];
  const shuffle = () => {
    if (photos.length < 2) return;
    let i = Math.floor(Math.random() * photos.length);
    if (i === selected) i = (i + 1) % photos.length;
    setSelected(i);
    setZoom(1);
  };

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100">
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black/50">
        {current ? (
          <img
            src={`https://picsum.photos/id/${current.id}/1000/700`}
            alt={`Photo by ${current.author}`}
            className="max-h-full max-w-full object-contain transition-transform"
            style={{ transform: `scale(${zoom})` }}
          />
        ) : busy ? (
          <span className="text-sm text-slate-500">読み込み中…</span>
        ) : (
          <span className="text-sm text-slate-500">写真がありません</span>
        )}
        {current && (
          <span className="absolute left-3 top-3 max-w-[80%] truncate rounded bg-black/60 px-2 py-1 text-xs">
            📷 {current.author}（{current.width}×{current.height}）
          </span>
        )}
        {error && (
          <div className="absolute inset-x-3 top-3 rounded-lg border border-red-900/60 bg-red-950/90 px-4 py-3 text-center text-sm text-red-200">
            {error}
            <button
              className="ml-2 rounded bg-slate-700 px-3 py-1 text-slate-100 hover:bg-slate-600"
              onClick={() => void loadPage(page, photos.length === 0)}
            >
              再試行
            </button>
          </div>
        )}
      </div>
      <div className="flex items-center gap-2 border-t border-white/10 p-2">
        <div className="flex flex-1 gap-2 overflow-x-auto">
          {photos.map((p, i) => (
            <button
              key={p.id}
              className={`shrink-0 overflow-hidden rounded ring-2 ${i === selected ? "ring-sky-400" : "ring-transparent"}`}
              onClick={() => { setSelected(i); setZoom(1); }}
            >
              <img src={`https://picsum.photos/id/${p.id}/200/120`} alt={p.author} className="h-12 w-[4.5rem] object-cover" loading="lazy" />
            </button>
          ))}
          {!endReached && (
            <button
              className="flex h-12 w-[4.5rem] shrink-0 items-center justify-center rounded bg-white/10 text-xs text-slate-200 hover:bg-white/20"
              disabled={busy}
              onClick={() => { const n = page + 1; setPage(n); void loadPage(n, false); }}
            >
              {busy ? "…" : "もっと見る"}
            </button>
          )}
        </div>
        <div className={`flex shrink-0 items-center gap-1 ${phone ? "flex-col" : ""}`}>
          <button className="rounded bg-white/10 px-2 py-1 hover:bg-white/20" onClick={shuffle} title="ランダムな写真へ">🎲</button>
          <button className="rounded bg-white/10 px-2 py-1 hover:bg-white/20" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}>−</button>
          <span className="w-12 text-center font-mono text-xs">{Math.round(zoom * 100)}%</span>
          <button className="rounded bg-white/10 px-2 py-1 hover:bg-white/20" onClick={() => setZoom((z) => Math.min(3, z + 0.25))}>＋</button>
        </div>
      </div>
      <p className="px-3 pb-2 text-[11px] text-slate-500">
        写真は picsum.photos（Lorem Picsum、Unsplash の写真）から取得しています。カメラアプリで撮った写真はあちらに表示されます。
      </p>
    </div>
  );
}
