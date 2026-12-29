import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal, AppHeader, Tabs, Switch, SEL } from "./shared";
import { postNotification } from "../../lib/notify";
import { trackShareClick } from "../../lib/activityAnalytics";
import { saveBlob } from "../../lib/download";
import { vfsFileBlob, vfsFileSize } from "../../lib/vfs";
import { hasVfsDrag, resolveVfsDropFile, vfsFileKind } from "../../lib/vfsDrop";
import { useOpenWith } from "../../lib/openWith";
import { useOpenLocal } from "../../lib/localFs";
import type { ShareContent } from "../../lib/share";
import ShareSheet from "../../components/ShareSheet";

import { t } from "../../lib/i18n";
import "../i18n/pack-media2";
import { I18nText } from "../../components/I18nText";
function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

interface MediaItem {
  name: string;
  size: number;
  url: string;
}

/** Hook: keeps a playlist of object URLs and revokes them all on replace/unmount. */
function useObjectUrls() {
  const [items, setItems] = useState<MediaItem[]>([]);
  const itemsRef = useRef<MediaItem[]>([]);
  itemsRef.current = items;
  const load = (files: FileList | File[]) => {
    itemsRef.current.forEach((i) => URL.revokeObjectURL(i.url));
    const next = Array.from(files).map((f) => ({
      name: f.name,
      size: f.size,
      url: URL.createObjectURL(f),
    }));
    setItems(next);
    return next;
  };
  const append = (files: FileList | File[]) => {
    const extra = Array.from(files).map((f) => ({
      name: f.name,
      size: f.size,
      url: URL.createObjectURL(f),
    }));
    const next = [...itemsRef.current, ...extra];
    setItems(next);
    return next;
  };
  const removeAt = (i: number) => {
    const target = itemsRef.current[i];
    if (target) URL.revokeObjectURL(target.url);
    const next = itemsRef.current.filter((_, j) => j !== i);
    setItems(next);
    return next;
  };
  /** Replace order/content without revoking URLs (e.g. sorting). */
  const replaceAll = (next: MediaItem[]) => setItems(next);
  /** Replace the whole list with pre-built items (e.g. a VFS image
   *  opened by drag & drop), revoking the previous URLs. */
  const loadItems = (next: MediaItem[]) => {
    itemsRef.current.forEach((i) => URL.revokeObjectURL(i.url));
    setItems(next);
    return next;
  };
  useEffect(
    () => () => {
      itemsRef.current.forEach((i) => URL.revokeObjectURL(i.url));
    },
    [],
  );
  return { items, load, append, removeAt, replaceAll, loadItems };
}

function fmtSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function fmtDur(sec: number): string {
  if (!Number.isFinite(sec)) return "―";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/* ================= 画像ビューア ================= */

export function ImgViewApp() {
  const { items, load, append, removeAt, replaceAll, loadItems } = useObjectUrls();
  const [idx, setIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState(true);
  const [rot, setRot] = useState(0);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const [slideshow, setSlideshow] = useState(false);
  const [slideSec, setSlideSec] = useLocal("webos.imgview.slideSec", 3);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [bright, setBright] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturate, setSaturate] = useState(100);
  const [favorites, setFavorites] = useLocal<string[]>("webos.imgview.favorites", []);
  const [favOnly, setFavOnly] = useState(false);
  const [sortMode, setSortMode] = useState("none");
  const [grid, setGrid] = useState(false);
  const [bg, setBg] = useLocal("webos.imgview.bg", "dark");
  const [dragOver, setDragOver] = useState(false);
  const [msg, setMsg] = useState("");

  const keyOf = (it: MediaItem) => `${it.name}|${it.size}`;
  const current = items[idx];
  const viewList = items
    .map((it, i) => ({ it, i }))
    .filter((v) => !favOnly || favorites.includes(keyOf(v.it)));
  const viewPos = Math.max(0, viewList.findIndex((v) => v.i === idx));

  const resetView = () => {
    setZoom(1);
    setRot(0);
    setFit(true);
    setNatural(null);
    setFlipH(false);
    setFlipV(false);
    setBright(100);
    setContrast(100);
    setSaturate(100);
  };
  const open = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Snapshot first: clearing the input empties the live FileList.
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    if (files.length === 0) return;
    load(files);
    setIdx(0);
    setFavOnly(false);
    setSortMode("none");
    setGrid(false);
    resetView();
  };
  const addMore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    if (files.length === 0) return;
    append(files);
    setMsg(t("画像を追加しました"));
  };
  const dropFiles = (files: FileList | File[]) => {
    const imgs = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (imgs.length === 0) return;
    if (items.length === 0) {
      load(imgs);
      setIdx(0);
      resetView();
    } else {
      append(imgs);
      setMsg(t("画像を追加しました"));
    }
  };
  // File association (Wave 8, lib/openWith): an image opened
  // from the 仮想ファイル app lands here, exactly like the
  // VFS drag & drop landing below.
  useOpenWith("imgview", ["image"], (file) => {
    loadItems([
      { name: file.name, size: vfsFileSize(file), url: URL.createObjectURL(vfsFileBlob(file)) },
    ]);
    setIdx(0);
    setFavOnly(false);
    setGrid(false);
    resetView();
  });

  // Wave 9 (lib/localFs): an image opened from the mounted local
  // folder lands here the same way — the real File is read
  // through the handle and shown from an object URL (no VFS copy).
  useOpenLocal("imgview", ["image"], ({ name, file }) => {
    loadItems([{ name, size: file.size, url: URL.createObjectURL(file) }]);
    setIdx(0);
    setFavOnly(false);
    setGrid(false);
    resetView();
  });

  // Share sheet (Wave 8, lib/share): share the current image.
  const [shareContent, setShareContent] = useState<ShareContent | null>(null);
  const shareCurrent = async () => {
    if (!current) return;
    try {
      const blob = await (await fetch(current.url)).blob();
      setShareContent({ title: current.name, fileName: current.name, imageBlob: blob });
    } catch {
      setMsg(t("読み込みに失敗しました"));
    }
  };

  const go = (d: number) => {
    if (viewList.length === 0) return;
    const next = viewList[(viewPos + d + viewList.length) % viewList.length];
    setIdx(next.i);
    resetView();
  };
  const jumpTo = (i: number) => {
    setIdx(i);
    resetView();
  };
  useEffect(() => {
    if (!slideshow || viewList.length < 2) return;
    const id = window.setInterval(() => go(1), slideSec * 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slideshow, viewList.length, slideSec, viewPos]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (items.length === 0) return;
      const tag = (e.target as HTMLElement | null)?.tagName ?? "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "Home") { if (viewList[0]) jumpTo(viewList[0].i); }
      else if (e.key === "End") { const last = viewList[viewList.length - 1]; if (last) jumpTo(last.i); }
      else if (e.key === "+") { setFit(false); setZoom((z) => Math.min(8, +(z * 1.25).toFixed(2))); }
      else if (e.key === "-") { setFit(false); setZoom((z) => Math.max(0.1, +(z / 1.25).toFixed(2))); }
      else if (e.key === "r" || e.key === "R") setRot((r) => (r + 90) % 360);
      else if (e.key === "f" || e.key === "F") { setFit((f) => !f); setZoom(1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length, viewList.length, viewPos]);

  const toggleFav = () => {
    if (!current) return;
    const k = keyOf(current);
    setFavorites((f) => (f.includes(k) ? f.filter((x) => x !== k) : [...f, k]));
  };
  const applySort = (mode: string) => {
    setSortMode(mode);
    if (mode === "none" || !current) return;
    const sorted = [...items];
    if (mode === "nameAsc") sorted.sort((a, b) => a.name.localeCompare(b.name, "ja"));
    else if (mode === "nameDesc") sorted.sort((a, b) => b.name.localeCompare(a.name, "ja"));
    else if (mode === "sizeAsc") sorted.sort((a, b) => a.size - b.size);
    else if (mode === "sizeDesc") sorted.sort((a, b) => b.size - a.size);
    else if (mode === "favFirst") sorted.sort((a, b) => Number(favorites.includes(keyOf(b))) - Number(favorites.includes(keyOf(a))));
    replaceAll(sorted);
    setIdx(sorted.findIndex((it) => it.url === current.url));
  };
  const removeCurrent = () => {
    if (!current) return;
    const next = removeAt(idx);
    setIdx(Math.max(0, Math.min(idx, next.length - 1)));
    resetView();
  };
  const downloadCurrent = () => {
    if (!current) return;
    fetch(current.url)
      .then((r) => r.blob())
      .then((blob) => {
        saveBlob(blob, current.name);
        setMsg(t("画像を保存しました"));
      })
      .catch(() => setMsg(t("保存に失敗しました")));
  };
  /** Copy the current image to the clipboard, converting to PNG
   *  first (clipboard image writes only accept PNG reliably). */
  const copyCurrent = async () => {
    if (!current) return;
    try {
      const blob = await (await fetch(current.url)).blob();
      let png: Blob = blob;
      if (blob.type !== "image/png") {
        const bmp = await createImageBitmap(blob);
        const canvas = document.createElement("canvas");
        canvas.width = bmp.width;
        canvas.height = bmp.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("no 2d context");
        ctx.drawImage(bmp, 0, 0);
        bmp.close();
        png = await new Promise<Blob>((res, rej) =>
          canvas.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), "image/png"),
        );
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      setMsg(t("画像をコピーしました"));
    } catch {
      setMsg(t("クリップボードへのコピーに失敗しました"));
    }
  };
  const fullscreen = () => {
    const el = rootRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  };
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const isFav = current ? favorites.includes(keyOf(current)) : false;
  const bgCls = bg === "light" ? "bg-slate-200" : bg === "check" ? "bg-slate-700" : "bg-slate-950/70";
  const bgStyle: React.CSSProperties =
    bg === "check"
      ? { backgroundImage: "conic-gradient(#64748b 25%, #475569 0 50%, #64748b 0 75%, #475569 0)", backgroundSize: "24px 24px" }
      : {};

  return (
    <div
      ref={rootRef}
      className={ROOT}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        // VFS drag & drop (Wave 5): an image dragged from the
        // 仮想ファイル app opens here; anything else keeps the
        // real-file drop below.
        if (hasVfsDrag(e)) {
          void resolveVfsDropFile(e).then((f) => {
            if (!f || vfsFileKind(f) !== "image") return;
            loadItems([
              { name: f.name, size: vfsFileSize(f), url: URL.createObjectURL(vfsFileBlob(f)) },
            ]);
            setIdx(0);
            setFavOnly(false);
            setGrid(false);
            resetView();
          });
          return;
        }
        dropFiles(e.dataTransfer.files);
      }}
    >
      <AppHeader title={t("画像ビューア")} />
      {dragOver && <div className="rounded-xl bg-sky-900/60 px-3 py-2 text-sm text-sky-100">{t("ここに画像を離すと開きます")}</div>}
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
        <button className={BTN} onClick={() => inputRef.current?.click()}>
          {t("画像を開く（複数可）")}</button>
        <input ref={inputRef} type="file" accept="image/*" multiple className="hidden" onChange={open} />
        <button className={BTN2} onClick={() => addRef.current?.click()} disabled={items.length === 0}>
          {t("追加で開く")}</button>
        <input ref={addRef} type="file" accept="image/*" multiple className="hidden" onChange={addMore} />
        <button className={BTN2} onClick={() => void shareCurrent()} disabled={items.length === 0}>
          {t("共有")}</button>
        {items.length > 0 && (
          <span className="rounded-full bg-slate-100 dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300">
            {viewPos + 1} / {viewList.length}{favOnly ? t("（お気に入りのみ）") : ""} ・ {t("全{count}枚", { count: items.length })} ・ {t("合計")} {fmtSize(items.reduce((a, it) => a + it.size, 0))}
          </span>
        )}
        <label className={`${LBL} ml-auto`}>
          {t("並び替え")}
          <select className={SEL} value={sortMode} onChange={(e) => applySort(e.target.value)}>
            <option value="none">{t("開いた順")}</option>
            <option value="nameAsc">{t("名前順（昇順）")}</option>
            <option value="nameDesc">{t("名前順（降順）")}</option>
            <option value="sizeAsc">{t("サイズが小さい順")}</option>
            <option value="sizeDesc">{t("サイズが大きい順")}</option>
            <option value="favFirst">{t("お気に入りを先頭")}</option>
          </select>
        </label>
        <label className={LBL}>
          {t("背景")}
          <select className={SEL} value={bg} onChange={(e) => setBg(e.target.value)}>
            <option value="dark">{t("暗い")}</option>
            <option value="light">{t("明るい")}</option>
            <option value="check">{t("市松模様（透過確認）")}</option>
          </select>
        </label>
      </div>
      {msg && <div className="rounded-xl bg-emerald-900/50 px-3 py-2 text-sm text-emerald-100">{msg}</div>}
      {!current ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("画像ファイルを選ぶか、このウィンドウへドラッグ＆ドロップすると表示されます。")}</p>
      ) : (
        <>
          {grid ? (
            <div className="grid flex-1 grid-cols-3 gap-2 overflow-auto sm:grid-cols-4">
              {viewList.map((v) => (
                <button
                  key={v.it.url}
                  className={`relative overflow-hidden rounded-xl ring-2 ${v.i === idx ? "ring-sky-400" : "ring-transparent"}`}
                  onClick={() => { jumpTo(v.i); setGrid(false); }}
                >
                  <img src={v.it.url} alt={v.it.name} className="h-24 w-full object-cover" />
                  <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1 py-0.5 text-left text-[11px] text-white">{v.it.name}</span>
                  {favorites.includes(keyOf(v.it)) && <span className="absolute right-1 top-1 text-amber-300"><LucideGlyph name="star" size={12} /></span>}
                </button>
              ))}
            </div>
          ) : (
            <div className={`flex min-h-40 flex-1 items-center justify-center overflow-auto rounded-xl p-2 ${bgCls}`} style={bgStyle}>
              <img
                key={current.url}
                src={current.url}
                alt={current.name}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  setNatural({ w: img.naturalWidth, h: img.naturalHeight });
                }}
                className={fit ? "max-h-full max-w-full object-contain" : ""}
                style={{
                  transform: `rotate(${rot}deg) scale(${(fit ? 1 : zoom) * (flipH ? -1 : 1)}, ${(fit ? 1 : zoom) * (flipV ? -1 : 1)})`,
                  transformOrigin: "center",
                  filter: `brightness(${bright}%) contrast(${contrast}%) saturate(${saturate}%)`,
                }}
              />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 text-sm">
            <button className={BTN2} onClick={() => go(-1)} disabled={viewList.length < 2}>
              {<I18nText jp={"前"} />}</button>
            <button className={BTN2} onClick={() => go(1)} disabled={viewList.length < 2}>
              {<I18nText jp={"次"} />}</button>
            <button
              className={BTN2}
              onClick={() => {
                setFit(false);
                setZoom((z) => Math.min(8, +(z * 1.25).toFixed(2)));
              }}
            >
              {t("拡大")}</button>
            <button
              className={BTN2}
              onClick={() => {
                setFit(false);
                setZoom((z) => Math.max(0.1, +(z / 1.25).toFixed(2)));
              }}
            >
              {t("縮小")}</button>
            <input
              type="range"
              min={0.1}
              max={8}
              step={0.05}
              value={fit ? 1 : zoom}
              onChange={(e) => {
                setFit(false);
                setZoom(Number(e.target.value));
              }}
              className="w-28 accent-sky-500"
              aria-label={t("ズーム")}
            />
            <span className="text-xs text-slate-500 dark:text-slate-400">{fit ? t("フィット") : `${Math.round(zoom * 100)}%`}</span>
            <button className={BTN2} onClick={() => setRot((r) => (r + 90) % 360)}>
              {t("⟳ 90°回転")}</button>
            <button className={BTN2} onClick={() => setFlipH((v) => !v)}>
              {t("左右反転")}</button>
            <button className={BTN2} onClick={() => setFlipV((v) => !v)}>
              {t("上下反転")}</button>
            <button
              className={BTN2}
              onClick={() => {
                setFit((f) => !f);
                setZoom(1);
              }}
            >
              {fit ? t("実寸表示") : t("フィット表示")}
            </button>
            <button className={isFav ? BTN : BTN2} onClick={toggleFav}>
              {isFav ? <I18nText jp={"お気に入り済み"} /> : <I18nText jp={"お気に入り"} />}</button>
            <button className={BTN2} onClick={downloadCurrent}>
              {t("この画像を保存")}</button>
            <button className={BTN2} onClick={() => void copyCurrent()}>
              {t("コピー")}</button>
            <button className={BTN2} onClick={fullscreen}>
              {t("全画面")}</button>
            <button className={BTN2} onClick={() => setGrid((g) => !g)}>
              {grid ? t("1枚表示に戻る") : t("一覧表示")}</button>
            <button className={BTN2} onClick={removeCurrent}>
              {t("この画像を外す")}</button>
          </div>
          <div className="flex flex-wrap items-end gap-3 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 text-sm">
            <button className={slideshow ? BTN : BTN2} disabled={viewList.length < 2} onClick={() => setSlideshow((s) => !s)}>
              {slideshow ? <I18nText jp={"スライドショー停止"} /> : <I18nText jp={"スライドショー"} />}
            </button>
            <label className={LBL}>
              {t("スライドショーの間隔")}
              <select className={SEL} value={slideSec} onChange={(e) => setSlideSec(Number(e.target.value))}>
                {[1, 2, 3, 5, 10].map((s) => (
                  <option key={s} value={s}>{s}{t("秒")}</option>
                ))}
              </select>
            </label>
            <button className={favOnly ? BTN : BTN2} onClick={() => {
              if (!favOnly) {
                const first = items.findIndex((it) => favorites.includes(keyOf(it)));
                if (first >= 0) jumpTo(first);
              }
              setFavOnly((v) => !v);
            }}>
              {t("お気に入りのみ表示")}</button>
            <label className={LBL}>
              {t("明るさ")} {bright}%
              <input type="range" min={30} max={200} value={bright} onChange={(e) => setBright(Number(e.target.value))} className="w-24 accent-sky-500" />
            </label>
            <label className={LBL}>
              {t("コントラスト")} {contrast}%
              <input type="range" min={30} max={200} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="w-24 accent-sky-500" />
            </label>
            <label className={LBL}>
              {t("鮮やかさ")} {saturate}%
              <input type="range" min={0} max={300} value={saturate} onChange={(e) => setSaturate(Number(e.target.value))} className="w-24 accent-sky-500" />
            </label>
            <button className={BTN2} onClick={() => { setBright(100); setContrast(100); setSaturate(100); }}>
              {t("画質調整をリセット")}</button>
          </div>
          <div className="rounded-xl bg-slate-100 dark:bg-slate-800/60 px-3 py-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-100">{current.name}</span>
            {" / "}{fmtSize(current.size)}
            {natural && (
              <>
                {" / "}{natural.w} × {natural.h} px
                {" / "}{t("アスペクト比")} {natural.w / gcd(natural.w, natural.h)}:{natural.h / gcd(natural.w, natural.h)}
                {" / "}{((natural.w * natural.h) / 1000000).toFixed(2)} MP
                {" / "}{natural.w > natural.h ? t("横長") : natural.w < natural.h ? t("縦長") : t("正方形")}
              </>
            )}
            <span className="text-slate-500">{" "}{t("キー操作：←→ 移動、＋− 拡大縮小、R 回転、F フィット切替")}</span>
          </div>
          {items.length > 1 && !grid && (
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {items.map((it, i) => (
                <button
                  key={it.url}
                  className={`relative shrink-0 overflow-hidden rounded-lg ring-2 ${i === idx ? "ring-sky-400" : "ring-transparent opacity-70 hover:opacity-100"}`}
                  onClick={() => jumpTo(i)}
                  title={it.name}
                >
                  <img src={it.url} alt={it.name} className="h-14 w-20 object-cover" />
                  {favorites.includes(keyOf(it)) && <span className="absolute right-0.5 top-0.5 text-xs text-amber-300"><LucideGlyph name="star" size={11} /></span>}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {shareContent && (
        <ShareSheet content={shareContent} onClose={() => setShareContent(null)} />
      )}
    </div>
  );
}

/* Fine playback-rate control shared by the video / audio
 * players: a 0.25–4x slider in 0.05 steps plus preset chips.
 * The value itself is applied via playbackRate by the callers
 * and persisted through their useLocal keys. */
function RateControl({
  rate,
  setRate,
}: {
  rate: number;
  setRate: (r: number) => void;
}) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <input
        type="range"
        min={0.25}
        max={4}
        step={0.05}
        value={rate}
        onChange={(e) => setRate(Number(e.target.value))}
        aria-label={t("再生速度")}
        className="w-28 accent-sky-500"
      />
      <span className="text-xs font-semibold tabular-nums">
        {rate.toFixed(2)}
        {t("倍")}
      </span>
      {[0.5, 1, 1.25, 1.5, 2].map((r) => (
        <button
          key={r}
          type="button"
          onClick={() => setRate(r)}
          className={rate === r ? BTN : BTN2}
        >
          {r}
          {t("倍")}
        </button>
      ))}
    </span>
  );
}

/* ================= 動画プレイヤー ================= */

export function VideoPlayerApp() {
  const { items, load, append, removeAt, replaceAll } = useObjectUrls();
  const [idx, setIdx] = useState(0);
  const [rate, setRate] = useLocal("webos.videoplayer.rate", 1);
  const [loop, setLoop] = useLocal("webos.videoplayer.loop", false);
  const [meta, setMeta] = useState<{ w: number; h: number; dur: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLInputElement>(null);
  const subRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const [volume, setVolume] = useLocal("webos.videoplayer.volume", 1);
  const [muted, setMuted] = useLocal("webos.videoplayer.muted", false);
  const [autoNext, setAutoNext] = useLocal("webos.videoplayer.autoNext", true);
  const [shuffle, setShuffle] = useLocal("webos.videoplayer.shuffle", false);
  const [positions, setPositions] = useLocal<Record<string, number>>("webos.videoplayer.positions", {});
  const [bookmarks, setBookmarks] = useLocal<Record<string, { time: number; label: string }[]>>("webos.videoplayer.bookmarks", {});
  const [history, setHistory] = useLocal<{ name: string; date: string }[]>("webos.videoplayer.history", []);
  const [cur, setCur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ab, setAb] = useState<{ a: number | null; b: number | null }>({ a: null, b: null });
  const [subUrl, setSubUrl] = useState<string | null>(null);
  const [subName, setSubName] = useState("");
  const [bmLabel, setBmLabel] = useState("");
  const [msg, setMsg] = useState("");
  const lastSaveRef = useRef(0);

  const current = items[idx];
  const keyOf = (it: MediaItem) => `${it.name}|${it.size}`;
  const curKey = current ? keyOf(current) : "";
  const curBookmarks = curKey ? bookmarks[curKey] ?? [] : [];

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = rate;
  }, [rate, idx]);
  useEffect(() => {
    const v = videoRef.current;
    if (v) { v.volume = volume; v.muted = muted; }
  }, [volume, muted, idx]);

  const stamp = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  const noteHistory = (files: MediaItem[]) => {
    setHistory((h) => {
      const added = files.map((f) => ({ name: f.name, date: stamp() }));
      const merged = [...added, ...h.filter((x) => !added.some((a) => a.name === x.name))];
      return merged.slice(0, 20);
    });
  };
  const open = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Snapshot first: clearing the input empties the live FileList.
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    if (files.length === 0) return;
    const next = load(files);
    noteHistory(next);
    setIdx(0);
    setMeta(null);
    setError(null);
    setAb({ a: null, b: null });
    setCur(0);
  };
  const addMore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    if (files.length === 0) return;
    const before = items.length;
    const next = append(files);
    noteHistory(next.slice(before));
    setMsg(t("動画を追加しました"));
  };

  const savePosition = (tsec: number) => {
    if (!curKey) return;
    setPositions((p) => ({ ...p, [curKey]: Math.floor(tsec) }));
  };
  const onTimeUpdate = () => {
    const v = videoRef.current;
    if (!v) return;
    setCur(v.currentTime);
    if (ab.a !== null && ab.b !== null && v.currentTime >= ab.b) v.currentTime = ab.a;
    const nowMs = Date.now();
    if (nowMs - lastSaveRef.current > 5000) {
      lastSaveRef.current = nowMs;
      savePosition(v.currentTime);
    }
  };
  const nextIndex = (): number | null => {
    if (items.length === 0) return null;
    if (shuffle && items.length > 1) {
      let n = idx;
      while (n === idx) n = Math.floor(Math.random() * items.length);
      return n;
    }
    return idx + 1 < items.length ? idx + 1 : null;
  };
  const goTo = (i: number) => {
    setIdx(i);
    setMeta(null);
    setError(null);
    setAb({ a: null, b: null });
    setCur(0);
  };
  const onEnded = () => {
    setPlaying(false);
    if (curKey) setPositions((p) => { const n = { ...p }; delete n[curKey]; return n; });
    if (loop) return; // native loop handles replay
    if (!autoNext) return;
    const n = nextIndex();
    if (n !== null) goTo(n);
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play();
    else v.pause();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const v = videoRef.current;
      if (!v || items.length === 0) return;
      const tag = (e.target as HTMLElement | null)?.tagName ?? "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === " ") { e.preventDefault(); togglePlay(); }
      else if (e.key === "ArrowRight") v.currentTime = Math.min(v.duration || 0, v.currentTime + 5);
      else if (e.key === "ArrowLeft") v.currentTime = Math.max(0, v.currentTime - 5);
      else if (e.key === "ArrowUp") { e.preventDefault(); setVolume(Math.min(1, +(volume + 0.1).toFixed(2))); }
      else if (e.key === "ArrowDown") { e.preventDefault(); setVolume(Math.max(0, +(volume - 0.1).toFixed(2))); }
      else if (e.key === "m" || e.key === "M") setMuted((m) => !m);
      else if (e.key === "f" || e.key === "F") fullscreen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length, volume]);

  const fullscreen = () => {
    const el = wrapRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  };
  const screenshot = () => {
    const v = videoRef.current;
    if (!v || !meta) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(v, 0, 0);
    canvas.toBlob((blob) => {
      if (blob) {
        saveBlob(blob, `${current?.name ?? "video"}-${Math.floor(cur)}.png`);
        setMsg(t("静止画を保存しました"));
      }
    }, "image/png");
  };
  const stepFrame = (dir: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.pause();
    v.currentTime = Math.max(0, v.currentTime + dir / 30);
  };
  const loadSubtitle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    void f.text().then((text) => {
      let vtt = text;
      if (f.name.toLowerCase().endsWith(".srt") || !text.trimStart().startsWith("WEBVTT")) {
        vtt = "WEBVTT\n\n" + text.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
      }
      if (subUrl) URL.revokeObjectURL(subUrl);
      const url = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
      setSubUrl(url);
      setSubName(f.name);
      setMsg(t("字幕を読み込みました"));
    });
  };
  const addBookmark = () => {
    if (!curKey) return;
    const entry = { time: Math.floor(cur), label: bmLabel.trim() || fmtDur(cur) };
    setBookmarks((b) => ({ ...b, [curKey]: [...(b[curKey] ?? []), entry].sort((x, y) => x.time - y.time) }));
    setBmLabel("");
  };
  const removeItem = (i: number) => {
    const next = removeAt(i);
    if (i < idx) setIdx(idx - 1);
    else if (i === idx) { setIdx(Math.max(0, Math.min(idx, next.length - 1))); setMeta(null); setCur(0); }
  };
  const sortPlaylist = (mode: string) => {
    if (!current) return;
    const sorted = [...items];
    if (mode === "nameAsc") sorted.sort((a, b) => a.name.localeCompare(b.name, "ja"));
    else if (mode === "nameDesc") sorted.sort((a, b) => b.name.localeCompare(a.name, "ja"));
    else if (mode === "sizeAsc") sorted.sort((a, b) => a.size - b.size);
    else if (mode === "sizeDesc") sorted.sort((a, b) => b.size - a.size);
    else return;
    replaceAll(sorted);
    setIdx(sorted.findIndex((it) => it.url === current.url));
  };

  const pip = async () => {
    const v = videoRef.current;
    if (!v) return;
    try {
      const anyDoc = document as unknown as { pictureInPictureEnabled?: boolean };
      if (!anyDoc.pictureInPictureEnabled) {
        setError(t("このブラウザはピクチャーインピクチャーに対応していません"));
        return;
      }
      await v.requestPictureInPicture();
      setError(null);
    } catch (err) {
      setError(t("PiP を開始できませんでした: {msg}", { "msg": errMsg(err) }));
    }
  };

  return (
    <div className={ROOT}>
      <AppHeader title={t("動画プレイヤー")} />
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
        <button className={BTN} onClick={() => inputRef.current?.click()}>
          {t("動画を開く（複数可）")}</button>
        <input ref={inputRef} type="file" accept="video/*" multiple className="hidden" onChange={open} />
        <button className={BTN2} onClick={() => addRef.current?.click()} disabled={items.length === 0}>
          {t("追加で開く")}</button>
        <input ref={addRef} type="file" accept="video/*" multiple className="hidden" onChange={addMore} />
        {items.length > 0 && (
          <span className="rounded-full bg-slate-100 dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300">
            {idx + 1} / {items.length}
          </span>
        )}
        <button className={BTN2} onClick={() => subRef.current?.click()} disabled={!current}>
          {t("字幕ファイル（.srt/.vtt）")}</button>
        <input ref={subRef} type="file" accept=".srt,.vtt" className="hidden" onChange={loadSubtitle} />
        {subName && <span className="text-xs text-slate-500 dark:text-slate-400">{t("字幕：")}{subName}</span>}
      </div>
      {error && <div className="rounded-xl bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {msg && <div className="rounded-xl bg-emerald-900/50 px-3 py-2 text-sm text-emerald-100">{msg}</div>}
      {!current ? (
        <>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("動画ファイルを選ぶとプレイリストになります。")}</p>
          {history.length > 0 && (
            <div className="flex flex-col gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">{t("最近開いた動画")}</span>
                <button className={BTN2} onClick={() => setHistory([])}>{t("履歴を消す")}</button>
              </div>
              {history.map((h, i) => (
                <div key={`${h.name}-${i}`} className="flex gap-2 text-sm text-slate-600 dark:text-slate-300">
                  <span className="text-xs text-slate-500">{h.date}</span>
                  <span className="truncate">{h.name}</span>
                </div>
              ))}
              <p className="text-xs text-slate-500">{t("ファイル本体は保存されません。もう一度開くときに選び直してください。")}</p>
            </div>
          )}
        </>
      ) : (
        <>
          <div ref={wrapRef} className="rounded-xl bg-black">
            <video
              key={current.url + (subUrl ?? "")}
              ref={videoRef}
              src={current.url}
              controls
              loop={loop}
              className="max-h-[50vh] w-full rounded-xl bg-black"
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                v.playbackRate = rate;
                v.volume = volume;
                v.muted = muted;
                setMeta({ w: v.videoWidth, h: v.videoHeight, dur: v.duration });
                const saved = curKey ? positions[curKey] : undefined;
                if (saved && saved > 5 && saved < v.duration - 5) {
                  v.currentTime = saved;
                  setMsg(t("前回の続きから再生します"));
                }
                const track = v.textTracks?.[0];
                if (track) track.mode = "showing";
              }}
              onTimeUpdate={onTimeUpdate}
              onPlay={() => setPlaying(true)}
              onPause={() => { setPlaying(false); if (videoRef.current) savePosition(videoRef.current.currentTime); }}
              onEnded={onEnded}
              onError={() => setError(t("この動画は再生できませんでした（形式が未対応の可能性があります）"))}
            >
              {subUrl && <track kind="subtitles" src={subUrl} srcLang="ja" label={subName} default />}
            </video>
          </div>
          <div className="flex flex-col gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
            <div className="flex items-center gap-2 text-sm">
              <button className={BTN} onClick={togglePlay}>{playing ? <I18nText jp={"一時停止"} /> : <I18nText jp={"再生"} />}</button>
              <span className="font-mono text-xs text-slate-600 dark:text-slate-300">{fmtDur(cur)} / {fmtDur(meta?.dur ?? NaN)}</span>
              <input
                type="range"
                min={0}
                max={meta?.dur || 0}
                step={0.1}
                value={cur}
                onChange={(e) => { if (videoRef.current) videoRef.current.currentTime = Number(e.target.value); }}
                className="min-w-24 flex-1 accent-sky-500"
                aria-label={t("シーク")}
              />
              <button className={BTN2} onClick={() => stepFrame(-1)}>{<I18nText jp={"コマ戻し"} />}</button>
              <button className={BTN2} onClick={() => stepFrame(1)}>{<I18nText jp={"コマ送り"} />}</button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <label className={LBL}>
                {t("音量")} {Math.round(volume * 100)}%
                <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))} className="w-24 accent-sky-500" />
              </label>
              <button className={muted ? BTN : BTN2} onClick={() => setMuted((m) => !m)}>
                {muted ? <I18nText jp={"ミュート中"} /> : <I18nText jp={"ミュート"} />}</button>
              <label className={LBL}>
                {t("再生速度")}
                <RateControl rate={rate} setRate={setRate} />
              </label>
              <button className={BTN2} onClick={() => void pip()}>
                {t("PiP（小窓再生）")}</button>
              <button className={BTN2} onClick={fullscreen}>
                {t("全画面")}</button>
              <button className={BTN2} onClick={screenshot}>
                {t("静止画を保存")}</button>
              <button className={BTN2} onClick={() => { if (videoRef.current) videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10); }}>
                {<I18nText jp={"10秒戻る"} />}</button>
              <button className={BTN2} onClick={() => { if (videoRef.current) videoRef.current.currentTime += 10; }}>
                {<I18nText jp={"10秒進む"} />}</button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <label className="flex items-center gap-1.5">
                <Switch checked={loop} onChange={(v) => setLoop(v)} />
                {t("ループ再生")}</label>
              <label className="flex items-center gap-1.5">
                <Switch checked={autoNext} onChange={(v) => setAutoNext(v)} />
                {t("終わったら次の動画へ")}</label>
              <label className="flex items-center gap-1.5">
                <Switch checked={shuffle} onChange={(v) => setShuffle(v)} />
                {t("シャッフル再生")}</label>
              <span className="mx-1 h-5 w-px bg-slate-700" />
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("ABリピート")}</span>
              <button className={BTN2} onClick={() => setAb((s) => ({ ...s, a: Math.floor(cur) }))}>
                {t("A点")} {ab.a !== null ? fmtDur(ab.a) : "―"}</button>
              <button className={BTN2} onClick={() => setAb((s) => ({ ...s, b: Math.floor(cur) }))}>
                {t("B点")} {ab.b !== null ? fmtDur(ab.b) : "―"}</button>
              <button className={BTN2} onClick={() => setAb({ a: null, b: null })} disabled={ab.a === null && ab.b === null}>
                {t("AB解除")}</button>
              {meta && (
                <span className="ml-auto text-xs text-slate-500 dark:text-slate-400">
                  {meta.w} × {meta.h} {t("/ 長さ")}{fmtDur(meta.dur)} / {fmtSize(current.size)}
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{t("ブックマーク")}</span>
              <input className={`${IN} min-w-28 flex-1`} value={bmLabel} onChange={(e) => setBmLabel(e.target.value)} placeholder={t("ラベル（任意）")} aria-label={t("ラベル")} />
              <button className={BTN2} onClick={addBookmark}>{t("現在位置を追加")}</button>
            </div>
            {curBookmarks.length === 0 ? (
              <p className="text-xs text-slate-500">{t("この動画のブックマークはまだありません。")}</p>
            ) : (
              curBookmarks.map((b, i) => (
                <div key={`${b.time}-${i}`} className="flex items-center gap-2 text-sm">
                  <button className={BTN2} onClick={() => { if (videoRef.current) videoRef.current.currentTime = b.time; }}>
                    {fmtDur(b.time)}</button>
                  <span className="flex-1 truncate">{b.label}</span>
                  <button className="text-rose-400" aria-label={t("削除")} onClick={() => setBookmarks((all) => ({ ...all, [curKey]: (all[curKey] ?? []).filter((_, j) => j !== i) }))}><LucideGlyph name="x" size={13} /></button>
                </div>
              ))
            )}
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{t("プレイリスト")}</span>
              <span className="rounded-full bg-slate-100 dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300">
                {t("合計")} {fmtSize(items.reduce((a, it) => a + it.size, 0))}</span>
              <button className={BTN2} onClick={() => { load([]); setIdx(0); setMeta(null); }}>{t("すべて外す")}</button>
              <label className={`${LBL} ml-auto`}>
                {t("並び替え")}
                <select className={SEL} defaultValue="" onChange={(e) => sortPlaylist(e.target.value)}>
                  <option value="">{t("選んで並び替え")}</option>
                  <option value="nameAsc">{t("名前順（昇順）")}</option>
                  <option value="nameDesc">{t("名前順（降順）")}</option>
                  <option value="sizeAsc">{t("サイズが小さい順")}</option>
                  <option value="sizeDesc">{t("サイズが大きい順")}</option>
                </select>
              </label>
            </div>
            {items.map((it, i) => (
              <div
                key={it.url}
                className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${
                  i === idx ? "bg-sky-900/60 text-white" : "bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300"
                }`}
              >
                <button className="min-w-0 flex-1 truncate text-left" onClick={() => goTo(i)}>
                  {i === idx ? "▶ " : ""}{it.name} <span className="text-xs text-slate-500 dark:text-slate-400">{fmtSize(it.size)}</span>
                  {positions[keyOf(it)] ? <span className="ml-1 text-xs text-amber-300">{t("途中まで再生済み")}</span> : null}
                </button>
                <button className="shrink-0 text-rose-400" aria-label={t("{name}を外す", { name: it.name })} onClick={() => removeItem(i)}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-500">{t("キー操作：スペース 再生/停止、←→ 5秒移動、↑↓ 音量、M ミュート、F 全画面")}</p>
        </>
      )}
    </div>
  );
}

/* ================= オーディオプレイヤー ================= */

export function AudioPlayerApp() {
  const { items, load, append, removeAt, replaceAll } = useObjectUrls();
  const [idx, setIdx] = useState(0);
  const [rate, setRate] = useLocal("webos.audioplayer.rate", 1);
  const [repeatAll, setRepeatAll] = useLocal("webos.audioplayer.repeatAll", false);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLInputElement>(null);

  const [repeatOne, setRepeatOne] = useLocal("webos.audioplayer.repeatOne", false);
  const [shuffle, setShuffle] = useLocal("webos.audioplayer.shuffle", false);
  const [volume, setVolume] = useLocal("webos.audioplayer.volume", 1);
  const [muted, setMuted] = useLocal("webos.audioplayer.muted", false);
  const [positions, setPositions] = useLocal<Record<string, number>>("webos.audioplayer.positions", {});
  const [favorites, setFavorites] = useLocal<string[]>("webos.audioplayer.favorites", []);
  const [playCounts, setPlayCounts] = useLocal<Record<string, number>>("webos.audioplayer.playCounts", {});
  const [history, setHistory] = useLocal<{ name: string; date: string }[]>("webos.audioplayer.history", []);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);
  const [totalDur, setTotalDur] = useState<number | null>(null);
  const [sleepMin, setSleepMin] = useState(0);
  const [sleepLeft, setSleepLeft] = useState(0);
  const sleepEndRef = useRef<number | null>(null);
  const lastSaveRef = useRef(0);
  const [msg, setMsg] = useState("");

  const current = items[idx];
  const keyOf = (it: MediaItem) => `${it.name}|${it.size}`;
  const curKey = current ? keyOf(current) : "";

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate, idx]);
  useEffect(() => {
    const a = audioRef.current;
    if (a) { a.volume = volume; a.muted = muted; }
  }, [volume, muted, idx]);

  // Total playlist duration, probed from metadata of each file.
  useEffect(() => {
    if (items.length === 0) { setTotalDur(null); return; }
    let cancelled = false;
    let sum = 0;
    let done = 0;
    const probes = items.map((it) => {
      const a = new Audio();
      a.preload = "metadata";
      a.src = it.url;
      a.onloadedmetadata = () => {
        if (Number.isFinite(a.duration)) sum += a.duration;
        done += 1;
        if (!cancelled && done === items.length) setTotalDur(sum);
      };
      a.onerror = () => {
        done += 1;
        if (!cancelled && done === items.length) setTotalDur(sum);
      };
      return a;
    });
    return () => { cancelled = true; probes.forEach((p) => { p.src = ""; }); };
  }, [items]);

  // Sleep timer countdown.
  useEffect(() => {
    if (sleepEndRef.current === null) return;
    const id = window.setInterval(() => {
      if (sleepEndRef.current === null) return;
      const left = Math.max(0, Math.round((sleepEndRef.current - Date.now()) / 1000));
      setSleepLeft(left);
      if (left <= 0) {
        audioRef.current?.pause();
        sleepEndRef.current = null;
        setSleepMin(0);
        setMsg(t("スリープタイマーで停止しました"));
        window.clearInterval(id);
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [sleepMin]);

  const stamp = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  const noteHistory = (files: MediaItem[]) => {
    setHistory((h) => {
      const added = files.map((f) => ({ name: f.name, date: stamp() }));
      return [...added, ...h.filter((x) => !added.some((a) => a.name === x.name))].slice(0, 20);
    });
  };
  const open = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Snapshot first: clearing the input empties the live FileList.
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    if (files.length === 0) return;
    const next = load(files);
    noteHistory(next);
    setIdx(0);
    setError(null);
    setCur(0);
  };
  const addMore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    if (files.length === 0) return;
    const before = items.length;
    const next = append(files);
    noteHistory(next.slice(before));
    setMsg(t("音声を追加しました"));
  };
  const goTo = (i: number) => {
    setIdx(i);
    setError(null);
    setCur(0);
  };
  const nextTrack = (auto = false) => {
    if (items.length === 0) return;
    if (auto && shuffle && items.length > 1) {
      let n = idx;
      while (n === idx) n = Math.floor(Math.random() * items.length);
      goTo(n);
      return;
    }
    if (idx + 1 < items.length) goTo(idx + 1);
    else if (repeatAll) goTo(0);
  };
  const prevTrack = () => {
    const a = audioRef.current;
    if (a && a.currentTime > 3) { a.currentTime = 0; return; }
    if (idx > 0) goTo(idx - 1);
  };
  const onEnded = () => {
    setPlaying(false);
    if (curKey) setPositions((p) => { const n = { ...p }; delete n[curKey]; return n; });
    const a = audioRef.current;
    if (repeatOne && a) { a.currentTime = 0; void a.play(); return; }
    nextTrack(true);
  };
  const togglePlay = () => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) void a.play();
    else a.pause();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const a = audioRef.current;
      if (!a || items.length === 0) return;
      const tag = (e.target as HTMLElement | null)?.tagName ?? "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === " ") { e.preventDefault(); togglePlay(); }
      else if (e.key === "ArrowRight") a.currentTime = Math.min(a.duration || 0, a.currentTime + 5);
      else if (e.key === "ArrowLeft") a.currentTime = Math.max(0, a.currentTime - 5);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length, idx]);
  const startSleep = (min: number) => {
    setSleepMin(min);
    if (min <= 0) { sleepEndRef.current = null; setSleepLeft(0); return; }
    sleepEndRef.current = Date.now() + min * 60000;
    setSleepLeft(min * 60);
    setMsg(t("スリープタイマーを設定しました"));
  };
  const sortPlaylist = (mode: string) => {
    if (!current) return;
    const sorted = [...items];
    if (mode === "nameAsc") sorted.sort((a, b) => a.name.localeCompare(b.name, "ja"));
    else if (mode === "sizeDesc") sorted.sort((a, b) => b.size - a.size);
    else if (mode === "favFirst") sorted.sort((a, b) => Number(favorites.includes(keyOf(b))) - Number(favorites.includes(keyOf(a))));
    else return;
    replaceAll(sorted);
    setIdx(sorted.findIndex((it) => it.url === current.url));
  };
  /** Move one playlist row up/down, keeping the current track selected. */
  const moveItem = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    replaceAll(next);
    if (idx === i) setIdx(j);
    else if (idx === j) setIdx(i);
  };
  const downloadCurrent = () => {
    if (!current) return;
    fetch(current.url)
      .then((r) => r.blob())
      .then((blob) => { saveBlob(blob, current.name); setMsg(t("音声を保存しました")); })
      .catch(() => setMsg(t("保存に失敗しました")));
  };
  const isFav = current ? favorites.includes(curKey) : false;

  return (
    <div className={ROOT}>
      <AppHeader title={t("オーディオプレイヤー")} />
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
        <button className={BTN} onClick={() => inputRef.current?.click()}>
          {t("音声を開く（複数可）")}</button>
        <input ref={inputRef} type="file" accept="audio/*" multiple className="hidden" onChange={open} />
        <button className={BTN2} onClick={() => addRef.current?.click()} disabled={items.length === 0}>
          {t("追加で開く")}</button>
        <input ref={addRef} type="file" accept="audio/*" multiple className="hidden" onChange={addMore} />
        {items.length > 0 && (
          <span className="rounded-full bg-slate-100 dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300">
            {idx + 1} / {items.length}{totalDur !== null ? ` ・ ${t("合計")} ${fmtDur(totalDur)}` : ""}
          </span>
        )}
        <label className={`${LBL} ml-auto`}>
          {t("並び替え")}
          <select className={SEL} defaultValue="" onChange={(e) => sortPlaylist(e.target.value)}>
            <option value="">{t("選んで並び替え")}</option>
            <option value="nameAsc">{t("名前順（昇順）")}</option>
            <option value="sizeDesc">{t("サイズが大きい順")}</option>
            <option value="favFirst">{t("お気に入りを先頭")}</option>
          </select>
        </label>
      </div>
      {error && <div className="rounded-xl bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {msg && <div className="rounded-xl bg-emerald-900/50 px-3 py-2 text-sm text-emerald-100">{msg}</div>}
      {!current ? (
        <>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("音声ファイルを選ぶとプレイリストになります。")}</p>
          {history.length > 0 && (
            <div className="flex flex-col gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">{t("最近開いた音声")}</span>
                <button className={BTN2} onClick={() => setHistory([])}>{t("履歴を消す")}</button>
              </div>
              {history.map((h, i) => (
                <div key={`${h.name}-${i}`} className="flex gap-2 text-sm text-slate-600 dark:text-slate-300">
                  <span className="text-xs text-slate-500">{h.date}</span>
                  <span className="truncate">{h.name}</span>
                </div>
              ))}
              <p className="text-xs text-slate-500">{t("ファイル本体は保存されません。もう一度開くときに選び直してください。")}</p>
            </div>
          )}
        </>
      ) : (
        <>
          <div className={`rounded-xl px-3 py-3 ${playing ? "bg-sky-900/60" : "bg-slate-100 dark:bg-slate-800/60"}`}>
            <div className="text-xs text-slate-500 dark:text-slate-400">{playing ? <I18nText jp={"再生中"} /> : t("現在のトラック")}</div>
            <div className="mt-0.5 truncate text-base font-semibold">{current.name}</div>
            <div className="mt-1 flex flex-wrap gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{fmtSize(current.size)}</span>
              {dur > 0 && <span>{fmtDur(dur)}</span>}
              {(playCounts[curKey] ?? 0) > 0 && <span>{t("再生{count}回", { count: playCounts[curKey] ?? 0 })}</span>}
              {positions[curKey] ? <span className="text-amber-300">{t("途中まで再生済み")}</span> : null}
            </div>
          </div>
          <audio
            key={current.url}
            ref={audioRef}
            src={current.url}
            controls
            className="w-full"
            onPlay={() => {
              setPlaying(true);
              if (curKey) setPlayCounts((c) => ({ ...c, [curKey]: (c[curKey] ?? 0) + 1 }));
            }}
            onPause={() => {
              setPlaying(false);
              if (audioRef.current && curKey) setPositions((p) => ({ ...p, [curKey]: Math.floor(audioRef.current!.currentTime) }));
            }}
            onEnded={onEnded}
            onTimeUpdate={() => {
              const a = audioRef.current;
              if (!a) return;
              setCur(a.currentTime);
              const nowMs = Date.now();
              if (nowMs - lastSaveRef.current > 5000 && curKey) {
                lastSaveRef.current = nowMs;
                setPositions((p) => ({ ...p, [curKey]: Math.floor(a.currentTime) }));
              }
            }}
            onLoadedMetadata={(e) => {
              const a = e.currentTarget;
              a.playbackRate = rate;
              a.volume = volume;
              a.muted = muted;
              setDur(a.duration);
              const saved = curKey ? positions[curKey] : undefined;
              if (saved && saved > 5 && saved < a.duration - 5) {
                a.currentTime = saved;
                setMsg(t("前回の続きから再生します"));
              }
            }}
            onError={() => setError(t("この音声は再生できませんでした（形式が未対応の可能性があります）"))}
          />
          <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
            <div className="flex items-center gap-2 text-sm">
              <button className={BTN2} onClick={prevTrack} disabled={items.length < 2 && cur < 3}>{<I18nText jp={"前へ"} icon="skip-back" />}</button>
              <button className={BTN} onClick={togglePlay}>{playing ? <I18nText jp={"一時停止"} /> : <I18nText jp={"再生"} />}</button>
              <button className={BTN2} onClick={() => nextTrack(false)} disabled={items.length < 2}>{<I18nText jp={"次へ"} icon="skip-forward" />}</button>
              <span className="font-mono text-xs text-slate-600 dark:text-slate-300">{fmtDur(cur)} / {fmtDur(dur || NaN)}</span>
              <input
                type="range"
                min={0}
                max={dur || 0}
                step={0.1}
                value={cur}
                onChange={(e) => { if (audioRef.current) audioRef.current.currentTime = Number(e.target.value); }}
                className="min-w-24 flex-1 accent-sky-500"
                aria-label={t("シーク")}
              />
              <button className={BTN2} onClick={() => { if (audioRef.current) audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 10); }}>
                {<I18nText jp={"10秒戻る"} />}</button>
              <button className={BTN2} onClick={() => { if (audioRef.current) audioRef.current.currentTime += 10; }}>
                {<I18nText jp={"10秒進む"} />}</button>
            </div>
            <div className="flex flex-wrap items-end gap-3 text-sm">
              <label className={LBL}>
                {t("音量")} {Math.round(volume * 100)}%
                <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))} className="w-24 accent-sky-500" />
              </label>
              <button className={muted ? BTN : BTN2} onClick={() => setMuted((m) => !m)}>
                {muted ? <I18nText jp={"ミュート中"} /> : <I18nText jp={"ミュート"} />}</button>
              <label className={LBL}>
                {t("再生速度")}
                <RateControl rate={rate} setRate={setRate} />
              </label>
              <label className={LBL}>
                {t("スリープタイマー")}
                <select className={SEL} value={sleepMin} onChange={(e) => startSleep(Number(e.target.value))}>
                  <option value={0}>{t("なし")}</option>
                  {[5, 10, 20, 30, 60].map((m) => (
                    <option key={m} value={m}>{m}{t("分後")}</option>
                  ))}
                </select>
              </label>
              {sleepMin > 0 && <span className="pb-1.5 text-xs text-amber-300">{t("停止まであと")} {fmtDur(sleepLeft)}</span>}
              <button className={isFav ? BTN : BTN2} onClick={() => { if (curKey) setFavorites((f) => (f.includes(curKey) ? f.filter((x) => x !== curKey) : [...f, curKey])); }}>
                {isFav ? <I18nText jp={"お気に入り済み"} /> : <I18nText jp={"お気に入り"} />}</button>
              <button className={BTN2} onClick={downloadCurrent}>{t("この音声を保存")}</button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("リピート")}</span>
              <button className={!repeatAll && !repeatOne ? BTN : BTN2} onClick={() => { setRepeatAll(false); setRepeatOne(false); }}>
                {t("なし")}</button>
              <button className={repeatAll ? BTN : BTN2} onClick={() => { setRepeatAll(true); setRepeatOne(false); }}>
                {t("全曲リピート")}</button>
              <button className={repeatOne ? BTN : BTN2} onClick={() => { setRepeatOne(true); setRepeatAll(false); }}>
                {t("1曲リピート")}</button>
              <label className="ml-2 flex items-center gap-1.5">
                <Switch checked={shuffle} onChange={(v) => setShuffle(v)} />
                {t("シャッフル再生")}</label>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">{t("プレイリスト")}</span>
              <button className={BTN2} onClick={() => { load([]); setIdx(0); }}>{t("すべて外す")}</button>
            </div>
            {items.map((it, i) => {
              const k = keyOf(it);
              return (
                <div
                  key={it.url}
                  className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${
                    i === idx
                      ? playing
                        ? "bg-sky-700 font-semibold text-white"
                        : "bg-sky-900/60 text-white"
                      : "bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  <button className="min-w-0 flex-1 truncate text-left" onClick={() => goTo(i)}>
                    {i === idx && playing ? "▶ " : ""}{it.name}{" "}
                    <span className="text-xs text-slate-500 dark:text-slate-400">{fmtSize(it.size)}</span>
                    {(playCounts[k] ?? 0) > 0 && <span className="ml-1 text-xs text-slate-500 dark:text-slate-400">{t("再生{count}回", { count: playCounts[k] ?? 0 })}</span>}
                  </button>
                  <button
                    className="shrink-0 text-slate-400 hover:text-sky-300 disabled:opacity-30"
                    aria-label={t("{name}を上へ", { name: it.name })}
                    disabled={i === 0}
                    onClick={() => moveItem(i, -1)}
                  ><LucideGlyph name="chevron-up" size={14} /></button>
                  <button
                    className="shrink-0 text-slate-400 hover:text-sky-300 disabled:opacity-30"
                    aria-label={t("{name}を下へ", { name: it.name })}
                    disabled={i === items.length - 1}
                    onClick={() => moveItem(i, 1)}
                  ><LucideGlyph name="chevron-down" size={14} /></button>
                  <button
                    className={`shrink-0 ${favorites.includes(k) ? "text-amber-300" : "text-slate-500 hover:text-amber-300"}`}
                    aria-label={t("{name}のお気に入りを切り替え", { name: it.name })}
                    title={t("お気に入り")}
                    onClick={() => setFavorites((f) => (f.includes(k) ? f.filter((x) => x !== k) : [...f, k]))}
                  >{<LucideGlyph name="star" size={14} color={(favorites.includes(k)) ? "#f59e0b" : "#cbd5e1"} />}</button>
                  <button
                    className="shrink-0 text-rose-400"
                    aria-label={t("{name}を外す", { name: it.name })}
                    onClick={() => {
                      const next = removeAt(i);
                      if (i < idx) setIdx(idx - 1);
                      else if (i === idx) setIdx(Math.max(0, Math.min(idx, next.length - 1)));
                    }}
                  ><LucideGlyph name="x" size={13} /></button>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-slate-500">{t("キー操作：スペース 再生/停止、←→ 5秒移動")}</p>
        </>
      )}
    </div>
  );
}

/* ================= PDFビューア ================= */

interface PdfMetaInfo {
  title?: string;
  author?: string;
  creator?: string;
  producer?: string;
  created?: string;
}
interface PdfBookmark {
  page: number;
  label: string;
}
interface PdfHistoryItem {
  name: string;
  size: number;
  date: string;
}

/** Decode a PDF literal-string body (escapes already captured without parens). */
function pdfLiteralDecode(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\" && i + 1 < s.length) {
      const n = s[++i];
      if (n === "n") out += "\n";
      else if (n === "r") out += "\r";
      else if (n === "t") out += "\t";
      else if (n === "b") out += "\b";
      else if (n === "f") out += "\f";
      else if (n >= "0" && n <= "7") {
        let oct = n;
        while (i + 1 < s.length && oct.length < 3 && s[i + 1] >= "0" && s[i + 1] <= "7") oct += s[++i];
        out += String.fromCharCode(parseInt(oct, 8));
      } else if (n !== "\n") out += n;
    } else out += c;
  }
  // UTF-16BE with BOM (þÿ in latin1) -> real text
  if (out.length >= 2 && out.charCodeAt(0) === 0xfe && out.charCodeAt(1) === 0xff) {
    const bytes = new Uint8Array((out.length - 2) * 1);
    const arr: number[] = [];
    for (let i = 2; i < out.length; i++) arr.push(out.charCodeAt(i) & 0xff);
    void bytes;
    try {
      return new TextDecoder("utf-16be").decode(new Uint8Array(arr));
    } catch {
      return out;
    }
  }
  return out;
}

function pdfHexDecode(hex: string): string {
  const clean = hex.replace(/\s+/g, "");
  const arr: number[] = [];
  for (let i = 0; i + 1 < clean.length; i += 2) arr.push(parseInt(clean.slice(i, i + 2), 16));
  if (arr.length >= 2 && arr[0] === 0xfe && arr[1] === 0xff) {
    try {
      return new TextDecoder("utf-16be").decode(new Uint8Array(arr.slice(2)));
    } catch {
      /* fall through */
    }
  }
  return arr.map((b) => String.fromCharCode(b)).join("");
}

/** Rough page count: largest /Count in the Pages tree, else /Type /Page objects. */
function pdfPageCount(raw: string): number | null {
  let max = 0;
  const re = /\/Count\s+(\d+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const n = Number(m[1]);
    if (n > max && n < 100000) max = n;
  }
  if (max > 0) return max;
  const pages = raw.match(/\/Type\s*\/Page[^s]/g);
  return pages && pages.length > 0 ? pages.length : null;
}

function pdfMeta(raw: string): PdfMetaInfo {
  const meta: PdfMetaInfo = {};
  const grab = (key: string): string | undefined => {
    const lit = new RegExp(`/${key}\\s*\\(((?:\\\\.|[^\\\\()])*)\\)`).exec(raw);
    if (lit) return pdfLiteralDecode(lit[1]).trim() || undefined;
    const hex = new RegExp(`/${key}\\s*<([0-9A-Fa-f\\s]+)>`).exec(raw);
    if (hex) return pdfHexDecode(hex[1]).trim() || undefined;
    return undefined;
  };
  meta.title = grab("Title");
  meta.author = grab("Author");
  meta.creator = grab("Creator");
  meta.producer = grab("Producer");
  const cd = grab("CreationDate");
  if (cd) {
    const dm = /^D:(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?/.exec(cd);
    meta.created = dm ? `${dm[1]}-${dm[2]}-${dm[3]}` : cd;
  }
  return meta;
}

async function pdfInflate(data: Uint8Array): Promise<string | null> {
  try {
    const DS = (window as unknown as { DecompressionStream?: new (format: string) => TransformStream<Uint8Array, Uint8Array> }).DecompressionStream;
    if (!DS) return null;
    const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DS("deflate"));
    const buf = await new Response(stream).arrayBuffer();
    return new TextDecoder("latin1").decode(buf);
  } catch {
    return null;
  }
}

function pdfTextFromContent(content: string): string {
  const lines: string[] = [];
  const tjRe = /\(((?:\\.|[^\\()])*)\)\s*(?:Tj|')/g;
  let m: RegExpExecArray | null;
  while ((m = tjRe.exec(content))) lines.push(pdfLiteralDecode(m[1]));
  const tjArrRe = /\[((?:[^\[\]]|\((?:\\.|[^\\()])*\))*)\]\s*TJ/g;
  while ((m = tjArrRe.exec(content))) {
    const inner = m[1];
    const parts: string[] = [];
    const litRe = /\(((?:\\.|[^\\()])*)\)/g;
    let lm: RegExpExecArray | null;
    while ((lm = litRe.exec(inner))) parts.push(pdfLiteralDecode(lm[1]));
    if (parts.length > 0) lines.push(parts.join(""));
  }
  const hexRe = /<([0-9A-Fa-f]{4,})>\s*Tj/g;
  while ((m = hexRe.exec(content))) lines.push(pdfHexDecode(m[1]));
  return lines.join("\n");
}

async function pdfExtractText(buf: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buf);
  const raw = new TextDecoder("latin1").decode(bytes);
  const chunks: string[] = [];
  const streamRe = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  let guard = 0;
  while ((m = streamRe.exec(raw)) && guard < 60) {
    guard += 1;
    const start = m.index + m[0].length;
    const end = raw.indexOf("endstream", start);
    if (end < 0) break;
    streamRe.lastIndex = end + 9;
    const data = bytes.slice(start, end);
    const inflated = await pdfInflate(data);
    const content = inflated ?? new TextDecoder("latin1").decode(data);
    if (content.includes("BT") || content.includes("Tj") || content.includes("TJ")) {
      const txt = pdfTextFromContent(content);
      if (txt.trim()) chunks.push(txt);
    }
  }
  return chunks.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function PdfViewApp() {
  const [file, setFile] = useState<MediaItem | null>(null);
  const [wide, setWide] = useLocal("webos.pdfview.wide", false);
  const [dragOver, setDragOver] = useState(false);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [meta, setMeta] = useState<PdfMetaInfo | null>(null);
  const [lastMod, setLastMod] = useState<string>("");
  const [zoomSel, setZoomSel] = useLocal("webos.pdfview.zoom", "page-width");
  const [bookmarks, setBookmarks] = useLocal<Record<string, PdfBookmark[]>>("webos.pdfview.bookmarks", {});
  const [positions, setPositions] = useLocal<Record<string, number>>("webos.pdfview.positions", {});
  const [history, setHistory] = useLocal<PdfHistoryItem[]>("webos.pdfview.history", []);
  const [bmLabel, setBmLabel] = useState("");
  const [pageInput, setPageInput] = useState("");
  const [text, setText] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [query, setQuery] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState<string | null>(null);
  const urlRef = useRef<string | null>(null);
  const bufRef = useRef<ArrayBuffer | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const fileKey = file ? `${file.name}|${file.size}` : "";
  const fileBookmarks = fileKey ? bookmarks[fileKey] ?? [] : [];

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  const stamp = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };

  const goPage = (p: number) => {
    const max = pageCount ?? 9999;
    const next = Math.max(1, Math.min(max, Math.floor(p) || 1));
    setPage(next);
    if (fileKey) setPositions((prev) => ({ ...prev, [fileKey]: next }));
  };

  /** Remove one history entry together with its saved reading
   *  position and bookmarks, so no orphaned state is left behind. */
  const removeHistory = (h: PdfHistoryItem) => {
    const key = `${h.name}|${h.size}`;
    setHistory((prev) => prev.filter((x) => !(x.name === h.name && x.size === h.size)));
    setPositions((prev) => { const n = { ...prev }; delete n[key]; return n; });
    setBookmarks((prev) => { const n = { ...prev }; delete n[key]; return n; });
  };

  const openFile = (f: File) => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    const url = URL.createObjectURL(f);
    urlRef.current = url;
    bufRef.current = null;
    const item = { name: f.name, size: f.size, url };
    setFile(item);
    setText(null);
    setQuery("");
    setMsg("");
    setError(null);
    setMeta(null);
    setPageCount(null);
    const key = `${f.name}|${f.size}`;
    const saved = positions[key];
    setPage(saved && saved > 1 ? saved : 1);
    if (saved && saved > 1) setMsg(t("前回の続きのページを開きました"));
    const d = new Date(f.lastModified);
    setLastMod(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
    setHistory((h) => [{ name: f.name, size: f.size, date: stamp() }, ...h.filter((x) => !(x.name === f.name && x.size === f.size))].slice(0, 20));
    void f.arrayBuffer().then((buf) => {
      bufRef.current = buf;
      const raw = new TextDecoder("latin1").decode(new Uint8Array(buf.slice(0, 2 * 1024 * 1024)));
      setMeta(pdfMeta(raw));
      setPageCount(pdfPageCount(raw));
    }).catch(() => { /* info panel just stays empty */ });
  };

  const open = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    openFile(f);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!file) return;
      const tag = (e.target as HTMLElement | null)?.tagName ?? "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight" || e.key === "PageDown") goPage(page + 1);
      else if (e.key === "ArrowLeft" || e.key === "PageUp") goPage(page - 1);
      else if (e.key === "Home") goPage(1);
      else if (e.key === "End" && pageCount) goPage(pageCount);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, page, pageCount, fileKey]);

  const fullscreen = () => {
    const el = wrapRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  };

  const downloadCopy = () => {
    if (!file) return;
    fetch(file.url)
      .then((r) => r.blob())
      .then((blob) => { saveBlob(blob, file.name); setMsg(t("PDFを保存しました")); })
      .catch(() => setError(t("保存に失敗しました")));
  };

  const printPdf = () => {
    if (!file) return;
    const iframe = document.createElement("iframe");
    iframe.style.display = "none";
    iframe.src = file.url;
    iframe.onload = () => {
      window.setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {
          setError(t("印刷を開始できませんでした。「新しいタブで開く」から印刷してください。"));
        }
        window.setTimeout(() => iframe.remove(), 1000);
      }, 500);
    };
    document.body.appendChild(iframe);
  };

  const extractText = async () => {
    if (!bufRef.current) {
      // Buffer may not be ready if the file was just opened; re-read from the blob URL.
      if (!file) return;
      try {
        bufRef.current = await (await fetch(file.url)).arrayBuffer();
      } catch {
        setError(t("テキスト抽出に失敗しました"));
        return;
      }
    }
    setExtracting(true);
    setError(null);
    try {
      const txt = await pdfExtractText(bufRef.current);
      setText(txt);
      if (!txt) setMsg(t("テキストが見つかりませんでした（画像だけのPDFの可能性があります）"));
    } catch {
      setError(t("テキスト抽出に失敗しました"));
    } finally {
      setExtracting(false);
    }
  };

  const addBookmark = () => {
    if (!fileKey) return;
    const entry = { page, label: bmLabel.trim() || t("ページ {page}", { page }) };
    setBookmarks((b) => ({ ...b, [fileKey]: [...(b[fileKey] ?? []), entry].sort((x, y) => x.page - y.page) }));
    setBmLabel("");
    setMsg(t("しおりを追加しました"));
  };

  const copyText = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setMsg(t("テキストをコピーしました"));
    } catch {
      setError(t("クリップボードへのコピーに失敗しました"));
    }
  };

  const queryCount = query && text ? text.split(query).length - 1 : 0;
  const zoomParam = zoomSel === "page-width" ? "page-width" : zoomSel === "page-fit" ? "page-fit" : zoomSel;
  const hasMeta = meta && (meta.title || meta.author || meta.creator || meta.producer || meta.created);

  return (
    <div
      className={ROOT}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) openFile(f);
      }}
    >
      <AppHeader title={t("PDFビューア")} />
      {dragOver && <div className="rounded-xl bg-sky-900/60 px-3 py-2 text-sm text-sky-100">{t("ここに PDF を離すと開きます")}</div>}
      {error && <div className="rounded-xl bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {msg && <div className="rounded-xl bg-emerald-900/50 px-3 py-2 text-sm text-emerald-100">{msg}</div>}
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
        <button className={BTN} onClick={() => inputRef.current?.click()}>
          {t("PDF を開く")}</button>
        <input ref={inputRef} type="file" accept=".pdf,application/pdf" className="hidden" onChange={open} />
        {file && (
          <>
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-100">{file.name}</span>
            <span className="rounded-full bg-slate-100 dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300">{fmtSize(file.size)}</span>
            {pageCount !== null && <span className="rounded-full bg-slate-100 dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300">{t("全{count}ページ", { count: pageCount })}</span>}
            <a className={BTN2} href={file.url} target="_blank" rel="noreferrer">
              {t("新しいタブで開く")}</a>
            <button className={BTN2} onClick={downloadCopy}>{t("保存する")}</button>
            <button className={BTN2} onClick={printPdf}>{t("印刷")}</button>
            <button className={BTN2} onClick={fullscreen}>{t("全画面")}</button>
          </>
        )}
      </div>
      {!file ? (
        <>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("PDF ファイルを選ぶか、このウィンドウへドラッグ＆ドロップすると表示されます。")}</p>
          <p className="text-xs text-slate-500">
            {t("表示にはブラウザ内蔵の PDF ビューアを使います。表示できない環境では「新しいタブで開く」をお試しください。")}</p>
          {history.length > 0 && (
            <div className="flex flex-col gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">{t("最近開いたPDF")}</span>
                <button className={BTN2} onClick={() => setHistory([])}>{t("履歴を消す")}</button>
              </div>
              {history.map((h, i) => (
                <div key={`${h.name}-${h.size}-${i}`} className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                  <span className="text-xs text-slate-500">{h.date}</span>
                  <span className="min-w-0 flex-1 truncate">{h.name}</span>
                  <span className="text-xs text-slate-500">{fmtSize(h.size)}</span>
                  {positions[`${h.name}|${h.size}`] ? (
                    <span className="text-xs text-amber-300">{t("{page}ページまで読んだ", { page: positions[`${h.name}|${h.size}`] ?? 0 })}</span>
                  ) : null}
                  <button
                    className="shrink-0 text-rose-400"
                    aria-label={t("削除")}
                    onClick={() => removeHistory(h)}
                  ><LucideGlyph name="x" size={13} /></button>
                </div>
              ))}
              <p className="text-xs text-slate-500">{t("ファイル本体は保存されません。もう一度開くときに選び直してください。")}</p>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 text-sm">
            <button className={BTN2} onClick={() => goPage(page - 1)} disabled={page <= 1}>{<I18nText jp={"前のページ"} />}</button>
            <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
              {page}{pageCount !== null ? ` / ${pageCount}` : ""} {t("ページ")}
            </span>
            <button className={BTN2} onClick={() => goPage(page + 1)} disabled={pageCount !== null && page >= pageCount}>{<I18nText jp={"次のページ"} />}</button>
            <form
              className="flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                const n = Number(pageInput);
                if (Number.isFinite(n) && n >= 1) goPage(n);
                setPageInput("");
              }}
            >
              <input className={`${IN} w-20`} value={pageInput} onChange={(e) => setPageInput(e.target.value)} inputMode="numeric" placeholder={t("ページ番号")} aria-label={t("ページ番号")} />
              <button className={BTN2} type="submit">{t("移動")}</button>
            </form>
            <label className={LBL}>
              {t("拡大・表示")}
              <select className={SEL} value={zoomSel} onChange={(e) => setZoomSel(e.target.value)}>
                <option value="page-width">{t("幅に合わせる")}</option>
                <option value="page-fit">{t("ページ全体")}</option>
                {["50", "75", "100", "125", "150", "200"].map((z) => (
                  <option key={z} value={z}>{z}%</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5">
              <Switch checked={wide} onChange={(v) => setWide(v)} />
              {t("ワイド表示（横スクロール）")}
            </label>
          </div>
          <div ref={wrapRef} className="min-h-96 flex-1 overflow-auto rounded-xl bg-slate-100 dark:bg-slate-900 ring-1 ring-slate-300 dark:ring-slate-700">
            <object
              key={`${file.url}-${page}-${zoomParam}`}
              data={`${file.url}#page=${page}&zoom=${zoomParam}`}
              type="application/pdf"
              className="block w-full rounded-xl bg-slate-100 dark:bg-slate-900"
              style={wide ? { width: "180%", height: "100%", minHeight: 384 } : { height: "100%", minHeight: 384 }}
            >
              <p className="p-3 text-sm text-slate-600 dark:text-slate-300">
                {t("このブラウザでは PDF を埋め込み表示できません。「新しいタブで開く」をお使いください。")}</p>
            </object>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 text-sm">
              <span className="font-semibold">{t("文書情報")}</span>
              <div className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                <div>{t("ファイル名")}：{file.name}</div>
                <div>{t("サイズ")}：{fmtSize(file.size)}{lastMod ? ` ・ ${t("更新日")} ${lastMod}` : ""}</div>
                {pageCount !== null && <div>{t("ページ数")}：{pageCount}</div>}
                {hasMeta ? (
                  <>
                    {meta?.title && <div>{t("タイトル")}：{meta.title}</div>}
                    {meta?.author && <div>{t("作成者")}：{meta.author}</div>}
                    {meta?.creator && <div>{t("作成ソフト")}：{meta.creator}</div>}
                    {meta?.producer && <div>{t("PDF変換ソフト")}：{meta.producer}</div>}
                    {meta?.created && <div>{t("作成日")}：{meta.created}</div>}
                  </>
                ) : (
                  <div className="text-slate-500">{t("埋め込みメタデータはありません")}</div>
                )}
              </div>
            </div>
            <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{t("しおり")}</span>
                <input className={`${IN} min-w-24 flex-1`} value={bmLabel} onChange={(e) => setBmLabel(e.target.value)} placeholder={t("ラベル（任意）")} aria-label={t("ラベル")} />
                <button className={BTN2} onClick={addBookmark}>{t("現在のページを追加")}</button>
              </div>
              {fileBookmarks.length === 0 ? (
                <p className="text-xs text-slate-500">{t("このPDFのしおりはまだありません。")}</p>
              ) : (
                fileBookmarks.map((b, i) => (
                  <div key={`${b.page}-${i}`} className="flex items-center gap-2">
                    <button className={BTN2} onClick={() => goPage(b.page)}>{b.page} {t("ページ")}</button>
                    <span className="min-w-0 flex-1 truncate">{b.label}</span>
                    <button
                      className="text-rose-400"
                      aria-label={t("削除")}
                      onClick={() => setBookmarks((all) => ({ ...all, [fileKey]: (all[fileKey] ?? []).filter((_, j) => j !== i) }))}
                    ><LucideGlyph name="x" size={13} /></button>
                  </div>
                ))
              )}
            </div>
          </div>
          <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{t("テキスト抽出")}</span>
              <button className={BTN2} onClick={() => void extractText()} disabled={extracting}>
                {extracting ? t("抽出中…") : t("テキストを取り出す")}</button>
              {text !== null && text !== "" && (
                <>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{t("{count}文字", { count: text.length })}</span>
                  <button className={BTN2} onClick={() => void copyText()}>{t("テキストをコピー")}</button>
                  <button className={BTN2} onClick={() => { saveBlob(new Blob([text], { type: "text/plain" }), `${file.name}.txt`); setMsg(t("テキストを保存しました")); }}>
                    {t("テキストを保存")}</button>
                  <input className={`${IN} min-w-24 flex-1`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("テキスト内を検索")} aria-label={t("テキスト内を検索")} />
                  {query && <span className="text-xs text-amber-300">{t("{count}件ヒット", { count: queryCount })}</span>}
                </>
              )}
            </div>
            {text !== null && (
              text === "" ? (
                <p className="text-xs text-slate-500">{t("テキストが見つかりませんでした（画像だけのPDFの可能性があります）")}</p>
              ) : (
                <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-100 dark:bg-slate-900 p-3 text-xs leading-relaxed text-slate-200">{text}</pre>
              )
            )}
            <p className="text-xs text-slate-500">{t("キー操作：←→ ページ移動、Home 最初、End 最後")}</p>
          </div>
        </>
      )}
    </div>
  );
}

/* ================= QRリーダー ================= */

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<{ rawValue?: string; format?: string }[]>;
}
interface BarcodeDetectorCtor {
  new (opts?: { formats?: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

interface QrParsed {
  kind: "url" | "wifi" | "email" | "tel" | "sms" | "geo" | "text";
  rows: { label: string; value: string }[];
  href?: string;
  extraCopy?: { label: string; value: string };
}

function parseQrValue(value: string): QrParsed {
  const v = value.trim();
  if (/^https?:\/\/\S+$/i.test(v)) {
    return { kind: "url", rows: [{ label: t("URL"), value: v }], href: v };
  }
  if (/^WIFI:/i.test(v)) {
    const field = (key: string): string => {
      const m = new RegExp(`(?:^|;)${key}:((?:\\\\.|[^;\\\\])*)`).exec(v.slice(5));
      return m ? m[1].replace(/\\(.)/g, "$1") : "";
    };
    const rows: { label: string; value: string }[] = [];
    const ssid = field("S");
    const pass = field("P");
    const sec = field("T");
    if (ssid) rows.push({ label: t("ネットワーク名（SSID）"), value: ssid });
    if (sec) rows.push({ label: t("セキュリティ"), value: sec });
    if (pass) rows.push({ label: t("パスワード"), value: pass });
    return { kind: "wifi", rows, extraCopy: pass ? { label: t("パスワードだけコピー"), value: pass } : undefined };
  }
  if (/^mailto:/i.test(v) || /^MATMSG:/i.test(v)) {
    const addr = v.replace(/^mailto:/i, "").replace(/^MATMSG:TO:/i, "").split(/[?;]/)[0];
    return { kind: "email", rows: [{ label: t("メールアドレス"), value: addr }], href: `mailto:${addr}` };
  }
  if (/^tel:/i.test(v)) {
    const num = v.slice(4);
    return { kind: "tel", rows: [{ label: t("電話番号"), value: num }], href: v };
  }
  if (/^(sms|smsto):/i.test(v)) {
    const num = v.replace(/^(sms|smsto):/i, "").split(/[:?]/)[0];
    return { kind: "sms", rows: [{ label: t("SMS宛先"), value: num }] };
  }
  if (/^geo:/i.test(v)) {
    const coords = v.slice(4).split(/[?;]/)[0];
    return { kind: "geo", rows: [{ label: t("位置情報"), value: coords }], href: `https://maps.google.com/?q=${encodeURIComponent(coords)}` };
  }
  return { kind: "text", rows: [{ label: t("テキスト"), value: v }] };
}

function qrKindLabel(kind: QrParsed["kind"]): string {
  switch (kind) {
    case "url": return t("URL");
    case "wifi": return t("Wi-Fi");
    case "email": return t("メール");
    case "tel": return t("電話");
    case "sms": return "SMS";
    case "geo": return t("位置情報");
    default: return t("テキスト");
  }
}

export function QrScanApp() {
  const supported = typeof window !== "undefined" && "BarcodeDetector" in window;
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [history, setHistory] = useLocal<string[]>("webos.qrscan.history", []);
  const [favorites, setFavorites] = useLocal<string[]>("webos.qrscan.favorites", []);
  const [continuous, setContinuous] = useLocal("webos.qrscan.continuous", true);
  const [soundOn, setSoundOn] = useLocal("webos.qrscan.sound", true);
  const [facing, setFacing] = useLocal("webos.qrscan.facing", "environment");
  const [copied, setCopied] = useState<string | null>(null);
  const [formats, setFormats] = useState<string[]>([]);
  const [scanCount, setScanCount] = useState(0);
  const [histQuery, setHistQuery] = useState("");
  const [favOnly, setFavOnly] = useState(false);
  const [manual, setManual] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [torchOk, setTorchOk] = useState(false);
  const [imgPreview, setImgPreview] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const imgRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<string | null>(null);
  resultRef.current = result;
  const continuousRef = useRef(continuous);
  continuousRef.current = continuous;
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;

  const stopCamera = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setScanning(false);
    setTorchOn(false);
    setTorchOk(false);
  };

  useEffect(() => stopCamera, []);
  useEffect(
    () => () => {
      if (imgPreview) URL.revokeObjectURL(imgPreview);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useEffect(() => {
    if (!supported) return;
    const Ctor = (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector;
    if (typeof Ctor.getSupportedFormats === "function") {
      void Ctor.getSupportedFormats().then(setFormats).catch(() => { /* ignore */ });
    }
  }, [supported]);

  const beepOk = () => {
    if (!soundRef.current) return;
    try {
      const ctx = new AudioContext();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = 1320;
      g.gain.setValueAtTime(0.12, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.16);
      window.setTimeout(() => void ctx.close().catch(() => { /* ignore */ }), 300);
    } catch {
      /* audio unavailable */
    }
  };

  const addResult = (value: string) => {
    if (resultRef.current === value && scanning) return;
    setResult(value);
    setScanCount((c) => c + 1);
    setHistory((h) => (h[0] === value ? h : [value, ...h].slice(0, 30)));
    beepOk();
    try {
      navigator.vibrate?.(80);
    } catch {
      /* ignore */
    }
    if (!continuousRef.current) stopCamera();
  };

  const startCamera = async (face: string = facing) => {
    setError(null);
    if (!supported) {
      setError(t("このブラウザは QR コード読み取り（BarcodeDetector API）に対応していません。"));
      return;
    }
    try {
      const Ctor = (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector;
      const detector = new Ctor({ formats: ["qr_code"] });
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: face },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      video.srcObject = stream;
      await video.play();
      setScanning(true);
      const track = stream.getVideoTracks()[0];
      try {
        const caps = (track as unknown as { getCapabilities?: () => { torch?: boolean } }).getCapabilities?.();
        setTorchOk(!!caps?.torch);
      } catch {
        setTorchOk(false);
      }
      timerRef.current = window.setInterval(() => {
        void (async () => {
          try {
            if (!videoRef.current || videoRef.current.readyState < 2) return;
            const codes = await detector.detect(videoRef.current);
            const hit = codes.find((c) => c.rawValue);
            if (hit?.rawValue) addResult(hit.rawValue);
          } catch {
            /* frame not ready etc. */
          }
        })();
      }, 400);
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      if (name === "NotAllowedError") {
        setError(t("カメラの使用が許可されませんでした。ブラウザの設定でカメラを許可してください。"));
      } else if (name === "NotFoundError" || name === "OverconstrainedError") {
        setError(t("使えるカメラが見つかりませんでした。"));
      } else {
        setError(t("カメラを起動できませんでした: {msg}", { "msg": errMsg(e) }));
      }
      stopCamera();
    }
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await (track as unknown as { applyConstraints: (c: unknown) => Promise<void> }).applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      setError(t("ライトを切り替えできませんでした"));
    }
  };

  const switchFacing = () => {
    const next = facing === "environment" ? "user" : "environment";
    setFacing(next);
    if (scanning) {
      stopCamera();
      window.setTimeout(() => void startCamera(next), 80);
    }
  };

  const detectFromFile = async (f: File) => {
    setError(null);
    if (imgPreview) URL.revokeObjectURL(imgPreview);
    setImgPreview(URL.createObjectURL(f));
    if (!supported) {
      setError(t("このブラウザは QR コード読み取り（BarcodeDetector API）に対応していません。"));
      return;
    }
    try {
      const Ctor = (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector;
      const detector = new Ctor({ formats: ["qr_code"] });
      const bitmap = await createImageBitmap(f);
      try {
        let codes = await detector.detect(bitmap);
        let hit = codes.find((c) => c.rawValue);
        if (!hit) {
          // Retry at half scale: large photos sometimes fail detection at full size.
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.floor(bitmap.width / 2));
          canvas.height = Math.max(1, Math.floor(bitmap.height / 2));
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            codes = await detector.detect(canvas as unknown as ImageBitmapSource);
            hit = codes.find((c) => c.rawValue);
          }
        }
        if (hit?.rawValue) {
          addResult(hit.rawValue);
        } else {
          setError(t("画像から QR コードが見つかりませんでした。"));
        }
      } finally {
        bitmap.close();
      }
    } catch (err) {
      setError(t("画像の読み取りに失敗しました: {msg}", { "msg": errMsg(err) }));
    }
  };

  const fromImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    void detectFromFile(f);
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      window.setTimeout(() => setCopied((c) => (c === text ? null : c)), 1500);
    } catch {
      setError(t("クリップボードへのコピーに失敗しました"));
    }
  };

  const shareResult = async (text: string) => {
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ text });
        trackShareClick("native_share");
      } else {
        await copy(text);
      }
    } catch {
      /* user cancelled share */
    }
  };

  const exportHistory = () => {
    const body = history.join("\n");
    saveBlob(new Blob([body], { type: "text/plain" }), "qr-history.txt");
  };

  const parsed = result ? parseQrValue(result) : null;
  const shownHistory = history.filter(
    (h) => (!favOnly || favorites.includes(h)) && (histQuery === "" || h.toLowerCase().includes(histQuery.toLowerCase())),
  );

  return (
    <div
      className={ROOT}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f && f.type.startsWith("image/")) void detectFromFile(f);
      }}
    >
      <AppHeader title={t("QRリーダー")} />
      {!supported && (
        <div className="rounded-xl bg-amber-900/60 px-3 py-2 text-sm text-amber-100">
          {t("このブラウザは QR コード読み取り（BarcodeDetector API）に対応していません。カメラ・画像からの自動読み取りは使えませんが、履歴の管理とテキストの手動解析は使えます。")}
        </div>
      )}
      {supported && formats.length > 0 && (
        <p className="text-xs text-slate-500">{t("対応形式")}：{formats.join(", ")}</p>
      )}
      {dragOver && <div className="rounded-xl bg-sky-900/60 px-3 py-2 text-sm text-sky-100">{t("ここに画像を離すと読み取ります")}</div>}
      {error && <div className="rounded-xl bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      <div className="relative overflow-hidden rounded-xl bg-black ring-1 ring-slate-300 dark:ring-slate-700">
        <video ref={videoRef} playsInline muted className="max-h-[45vh] w-full" />
        {scanning && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-44 w-44 max-w-[70%] rounded-2xl border-2 border-dashed border-emerald-300/80" />
          </div>
        )}
        {!scanning && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            {t("カメラは停止中です")}</div>
        )}
        {scanning && (
          <span className="absolute left-2 top-2 rounded-full bg-red-600/90 px-2.5 py-1 text-xs font-semibold text-white">
            {t("読み取り中")} ・ {t("{count}件検出", { count: scanCount })}</span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
        {scanning ? (
          <button className="rounded-lg bg-red-700 px-3 py-1.5 text-sm text-white" onClick={stopCamera}>
            {t("カメラを止める")}</button>
        ) : (
          <button className={BTN} onClick={() => void startCamera()} disabled={!supported}>
            {t("カメラで読み取る")}</button>
        )}
        <button className={BTN2} onClick={() => imgRef.current?.click()}>
          {t("画像から読み取る")}</button>
        <input ref={imgRef} type="file" accept="image/*" className="hidden" onChange={fromImage} />
        <button className={BTN2} onClick={switchFacing}>
          {facing === "environment" ? t("外カメラ") : t("内カメラ")}{t("に切替")}</button>
        {scanning && torchOk && (
          <button className={torchOn ? BTN : BTN2} onClick={() => void toggleTorch()}>
            {t("ライト")}{torchOn ? t("オン") : t("オフ")}</button>
        )}
        <label className="flex items-center gap-1.5 text-sm">
          <Switch checked={continuous} onChange={(v) => setContinuous(v)} />
          {t("連続読み取り")}</label>
        <label className="flex items-center gap-1.5 text-sm">
          <Switch checked={soundOn} onChange={(v) => setSoundOn(v)} />
          {t("検出音")}</label>
      </div>
      {imgPreview && (
        <div className="flex items-center gap-3 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
          <img src={imgPreview} alt={t("読み取り対象の画像")} className="h-20 w-20 rounded-lg object-cover" />
          <p className="text-xs text-slate-500 dark:text-slate-400">{t("この画像から読み取りを試しました。写りが小さい・暗い場合は、拡大した画像でもう一度お試しください。")}</p>
        </div>
      )}
      {result && parsed && (
        <div className="flex flex-col gap-2 rounded-xl bg-emerald-900/40 p-3 ring-1 ring-emerald-700/50">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-emerald-300">{t("読み取り結果")}</span>
            <span className="rounded-full bg-emerald-800 px-2.5 py-0.5 text-xs font-semibold text-emerald-100">{qrKindLabel(parsed.kind)}</span>
            <span className="text-xs text-emerald-300/70">{t("{count}文字", { count: result.length })}</span>
            <button
              className={`${BTN2} ml-auto`}
              onClick={() => setFavorites((f) => (f.includes(result) ? f.filter((x) => x !== result) : [...f, result]))}
            >
              {favorites.includes(result) ? <I18nText jp={"お気に入り済み"} /> : <I18nText jp={"お気に入り"} />}
            </button>
          </div>
          {parsed.rows.map((row, i) => (
            <div key={i} className="flex flex-col gap-0.5">
              <span className="text-[11px] text-emerald-300/80">{row.label}</span>
              <span className="break-all text-sm text-emerald-50">{row.value}</span>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={() => void copy(result)}>
              {copied === result ? <I18nText jp={"コピーしました"} /> : t("コピー")}
            </button>
            {parsed.extraCopy && (
              <button className={BTN2} onClick={() => void copy(parsed.extraCopy!.value)}>
                {copied === parsed.extraCopy.value ? <I18nText jp={"コピーしました"} /> : parsed.extraCopy.label}
              </button>
            )}
            {parsed.href && (
              <a className={BTN} href={parsed.href} target={parsed.kind === "url" || parsed.kind === "geo" ? "_blank" : undefined} rel="noreferrer">
                {parsed.kind === "geo" ? t("地図で開く") : parsed.kind === "email" ? t("メールを作成") : parsed.kind === "tel" ? t("電話をかける") : t("リンクを開く")}
              </a>
            )}
            <button className={BTN2} onClick={() => void shareResult(result)}>{t("共有")}</button>
          </div>
        </div>
      )}
      <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
        <span className="text-sm font-semibold">{t("テキストを手動で解析")}</span>
        <div className="flex flex-wrap gap-2">
          <input
            className={`${IN} min-w-40 flex-1`}
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder={t("URLやWi-Fi情報などを貼り付け")}
            aria-label={t("テキストを手動で解析")}
          />
          <button
            className={BTN2}
            disabled={manual.trim() === ""}
            onClick={() => {
              addResult(manual.trim());
              setManual("");
            }}
          >
            {t("解析する")}</button>
        </div>
        <p className="text-xs text-slate-500">{t("貼り付けたテキストの種類（URL・Wi-Fi・電話など）を判定して、開く・コピーなどの操作を表示します。")}</p>
      </div>
      {history.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">{t("履歴")}</span>
            <span className="rounded-full bg-slate-100 dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300">{history.length}{t("件")}</span>
            <input className={`${IN} min-w-28 flex-1`} value={histQuery} onChange={(e) => setHistQuery(e.target.value)} placeholder={t("履歴を検索")} aria-label={t("履歴を検索")} />
            <button className={favOnly ? BTN : BTN2} onClick={() => setFavOnly((v) => !v)}>{t("お気に入りのみ")}</button>
            <button className={BTN2} onClick={exportHistory}>{t("履歴を書き出す")}</button>
            <button className={BTN2} onClick={() => { setHistory([]); setFavorites([]); }}>{t("履歴を消す")}</button>
          </div>
          {shownHistory.length === 0 ? (
            <p className="text-xs text-slate-500">{t("条件に合う履歴がありません。")}</p>
          ) : (
            shownHistory.map((h, i) => {
              const p = parseQrValue(h);
              return (
                <div key={`${h}-${i}`} className="flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1.5 text-sm">
                  <span className="shrink-0 rounded-full bg-slate-700 px-2 py-0.5 text-[11px] text-slate-200">{qrKindLabel(p.kind)}</span>
                  <button className="min-w-0 flex-1 break-all text-left" onClick={() => setResult(h)}>{h}</button>
                  <button
                    className="shrink-0 text-amber-300"
                    aria-label={t("お気に入り")}
                    onClick={() => setFavorites((f) => (f.includes(h) ? f.filter((x) => x !== h) : [...f, h]))}
                  >
                    {<LucideGlyph name="star" size={14} color={(favorites.includes(h)) ? "#f59e0b" : "#cbd5e1"} />}
                  </button>
                  <button className={BTN2} onClick={() => void copy(h)}>
                    {copied === h ? "✓" : t("コピー")}
                  </button>
                  <button
                    className="shrink-0 text-rose-400"
                    aria-label={t("削除")}
                    onClick={() => setHistory((all) => all.filter((x) => x !== h))}
                  ><LucideGlyph name="x" size={13} /></button>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

/* ================= 画面レコーダー ================= */

interface ScreenRecording {
  id: number;
  url: string;
  size: number;
  dur: number;
  mime: string;
  date: string;
  name: string;
}

const REC_MIME_CANDIDATES = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];

export function ScreenRecApp() {
  const hasDisplay = typeof navigator !== "undefined" && !!navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === "function";
  const hasRecorder = typeof MediaRecorder !== "undefined";
  const supported = hasDisplay && hasRecorder;
  const mimeSupport = REC_MIME_CANDIDATES.map((m) => ({
    mime: m,
    ok: hasRecorder && typeof MediaRecorder.isTypeSupported === "function" ? MediaRecorder.isTypeSupported(m) : false,
  }));
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [recSize, setRecSize] = useState(0);
  const [countdown, setCountdown] = useState(0);
  const [withMic, setWithMic] = useLocal("webos.screenrec.withMic", false);
  const [sysAudio, setSysAudio] = useLocal("webos.screenrec.sysAudio", false);
  const [quality, setQuality] = useLocal("webos.screenrec.quality", "source");
  const [fps, setFps] = useLocal("webos.screenrec.fps", 30);
  const [maxMin, setMaxMin] = useLocal("webos.screenrec.maxMin", 0);
  const [useCountdown, setUseCountdown] = useLocal("webos.screenrec.countdown", false);
  const [prefix, setPrefix] = useLocal("webos.screenrec.prefix", "screen-rec");
  const [micNote, setMicNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recordings, setRecordings] = useState<ScreenRecording[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editName, setEditName] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [usedMime, setUsedMime] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamsRef = useRef<MediaStream[]>([]);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const urlsRef = useRef<string[]>([]);
  const t0Ref = useRef(0);
  const pausedTotalRef = useRef(0);
  const pauseStartRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterRef = useRef<number | null>(null);
  const maxMinRef = useRef(maxMin);
  maxMinRef.current = maxMin;

  const selected = recordings.find((r) => r.id === selectedId) ?? recordings[0] ?? null;

  const cleanupStreams = () => {
    streamsRef.current.forEach((s) => s.getTracks().forEach((tr) => tr.stop()));
    streamsRef.current = [];
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (meterRef.current !== null) {
      window.clearInterval(meterRef.current);
      meterRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => { /* ignore */ });
      audioCtxRef.current = null;
    }
    setMicLevel(0);
  };

  useEffect(
    () => () => {
      cleanupStreams();
      urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          /* ignore */
        }
      }
    },
    [],
  );

  const currentElapsed = () => {
    const now = Date.now();
    const pausedNow = pauseStartRef.current !== null ? now - pauseStartRef.current : 0;
    return Math.max(0, Math.floor((now - t0Ref.current - pausedTotalRef.current - pausedNow) / 1000));
  };

  const beginRecording = async () => {
    setError(null);
    setMicNote(null);
    try {
      const videoConstraints: MediaTrackConstraints = { frameRate: { ideal: fps } };
      if (quality === "1080") {
        videoConstraints.width = { ideal: 1920 };
        videoConstraints.height = { ideal: 1080 };
      } else if (quality === "720") {
        videoConstraints.width = { ideal: 1280 };
        videoConstraints.height = { ideal: 720 };
      } else if (quality === "480") {
        videoConstraints.width = { ideal: 854 };
        videoConstraints.height = { ideal: 480 };
      }
      const display = await navigator.mediaDevices.getDisplayMedia({ video: videoConstraints, audio: sysAudio });
      streamsRef.current = [display];
      const tracks: MediaStreamTrack[] = [...display.getVideoTracks()];
      const hasSysAudio = display.getAudioTracks().length > 0;
      tracks.push(...display.getAudioTracks());
      if (sysAudio) {
        setMicNote(hasSysAudio ? t("画面の音声も一緒に録音しています") : t("画面の音声は共有元に含まれなかったため、映像のみで録画しています"));
      }
      if (withMic) {
        try {
          const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
          streamsRef.current.push(mic);
          tracks.push(...mic.getAudioTracks());
          setMicNote((prev) => (prev ? `${prev}／${t("マイク音声も一緒に録音しています")}` : t("マイク音声も一緒に録音しています")));
          try {
            const ctx = new AudioContext();
            audioCtxRef.current = ctx;
            const src = ctx.createMediaStreamSource(mic);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            src.connect(analyser);
            const data = new Uint8Array(analyser.frequencyBinCount);
            meterRef.current = window.setInterval(() => {
              analyser.getByteTimeDomainData(data);
              let sum = 0;
              for (let i = 0; i < data.length; i++) {
                const d = (data[i] - 128) / 128;
                sum += d * d;
              }
              setMicLevel(Math.min(1, Math.sqrt(sum / data.length) * 3));
            }, 150);
          } catch {
            /* meter is optional */
          }
        } catch {
          setMicNote((prev) => prev ?? t("マイクを取得できなかったため、映像のみで録画しています"));
        }
      }
      const combined = new MediaStream(tracks);
      chunksRef.current = [];
      setRecSize(0);
      const mime = mimeSupport.find((m) => m.ok)?.mime ?? "";
      const rec = mime ? new MediaRecorder(combined, { mimeType: mime }) : new MediaRecorder(combined);
      setUsedMime(rec.mimeType || mime || "video/webm");
      recorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          chunksRef.current.push(ev.data);
          setRecSize(chunksRef.current.reduce((a, c) => a + c.size, 0));
        }
      };
      rec.onstop = () => {
        const dur = elapsedRef.current;
        cleanupStreams();
        setRecording(false);
        setPaused(false);
        const type = rec.mimeType || "video/webm";
        const blob = new Blob(chunksRef.current, { type });
        if (blob.size === 0) return;
        const url = URL.createObjectURL(blob);
        urlsRef.current.push(url);
        const ext = type.includes("mp4") ? "mp4" : "webm";
        const d = new Date();
        const item: ScreenRecording = {
          id: d.getTime(),
          url,
          size: blob.size,
          dur,
          mime: type,
          date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
          name: `${prefix || "screen-rec"}-${d.toISOString().replace(/[:.]/g, "-")}.${ext}`,
        };
        setRecordings((rs) => [item, ...rs]);
        setSelectedId(item.id);
        postNotification(t("画面レコーダー"), t("録画が完了しました"), `${ext.toUpperCase()} ${fmtSize(blob.size)}`);
      };
      display.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
      });
      rec.start(500);
      setRecording(true);
      setPaused(false);
      setElapsed(0);
      elapsedRef.current = 0;
      pausedTotalRef.current = 0;
      pauseStartRef.current = null;
      t0Ref.current = Date.now();
      timerRef.current = window.setInterval(() => {
        const el = currentElapsed();
        elapsedRef.current = el;
        setElapsed(el);
        if (maxMinRef.current > 0 && el >= maxMinRef.current * 60) {
          if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
        }
      }, 500);
    } catch (e) {
      cleanupStreams();
      setRecording(false);
      if (e instanceof DOMException && e.name === "NotAllowedError") {
        setError(t("画面共有がキャンセルされたか、許可されませんでした。"));
      } else {
        setError(t("録画を開始できませんでした: {msg}", { "msg": errMsg(e) }));
      }
    }
  };

  const start = async () => {
    if (!supported) return;
    if (useCountdown) {
      for (let c = 3; c >= 1; c--) {
        setCountdown(c);
        await new Promise((r) => window.setTimeout(r, 1000));
      }
      setCountdown(0);
    }
    await beginRecording();
  };

  const stop = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
  };

  const togglePause = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === "recording") {
      rec.pause();
      pauseStartRef.current = Date.now();
      setPaused(true);
    } else if (rec.state === "paused") {
      rec.resume();
      if (pauseStartRef.current !== null) {
        pausedTotalRef.current += Date.now() - pauseStartRef.current;
        pauseStartRef.current = null;
      }
      setPaused(false);
    }
  };

  const downloadRecording = (item: ScreenRecording) => {
    fetch(item.url)
      .then((r) => r.blob())
      .then((blob) => saveBlob(blob, item.name))
      .catch((e) => setError(t("ダウンロードに失敗しました: {msg}", { "msg": errMsg(e) })));
  };

  const removeRecording = (item: ScreenRecording) => {
    URL.revokeObjectURL(item.url);
    urlsRef.current = urlsRef.current.filter((u) => u !== item.url);
    setRecordings((rs) => rs.filter((r) => r.id !== item.id));
    if (selectedId === item.id) { setSelectedId(null); setEditName(null); }
  };

  const clearRecordings = () => {
    recordings.forEach((r) => URL.revokeObjectURL(r.url));
    urlsRef.current = [];
    setRecordings([]);
    setSelectedId(null);
    setEditName(null);
  };

  /** Rename a recording (base name only; the extension is kept).
   *  The name is what downloads and snapshots are saved as. */
  const renameRecording = (item: ScreenRecording) => {
    if (editName === null) return;
    const ext = item.name.match(/\.[^.]+$/)?.[0] ?? "";
    const base = editName.trim().replace(/[\\/:*?"<>|]/g, "_");
    setEditName(null);
    if (!base) return;
    setRecordings((rs) => rs.map((r) => (r.id === item.id ? { ...r, name: `${base}${ext}` } : r)));
  };

  const snapshotRecording = (item: ScreenRecording) => {
    const video = document.createElement("video");
    video.muted = true;
    video.src = item.url;
    video.onloadeddata = () => {
      video.currentTime = Math.min(1, (video.duration || 2) / 2);
    };
    video.onseeked = () => {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, 0, 0);
      canvas.toBlob((blob) => {
        if (blob) {
          saveBlob(blob, item.name.replace(/\.(webm|mp4)$/i, "") + ".png");
          setMicNote(t("静止画を保存しました"));
        }
        video.removeAttribute("src");
      }, "image/png");
    };
    video.onerror = () => setError(t("静止画の切り出しに失敗しました"));
  };

  const totalSize = recordings.reduce((a, r) => a + r.size, 0);

  return (
    <div className={ROOT}>
      <AppHeader title={t("画面レコーダー")} />
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {t("画面（またはウィンドウ／タブ）を動画として録画します。録画データはこの端末の中だけで処理されます。")}</p>
      {!supported && (
        <div className="rounded-xl bg-red-900/60 px-4 py-3 text-sm font-semibold text-red-100">
          {t("このブラウザは画面録画（getDisplayMedia / MediaRecorder）に対応していません。")}
        </div>
      )}
      <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
        <span className="text-sm font-semibold">{t("対応状況")}</span>
        <div className="flex flex-wrap gap-1.5">
          <span className={`rounded-full px-2.5 py-1 text-xs ${hasDisplay ? "bg-emerald-900/70 text-emerald-100" : "bg-red-900/70 text-red-100"}`}>
            {hasDisplay ? "✓" : "✗"} {t("画面共有")}</span>
          <span className={`rounded-full px-2.5 py-1 text-xs ${hasRecorder ? "bg-emerald-900/70 text-emerald-100" : "bg-red-900/70 text-red-100"}`}>
            {hasRecorder ? "✓" : "✗"} MediaRecorder</span>
          {mimeSupport.map((m) => (
            <span key={m.mime} className={`rounded-full px-2.5 py-1 text-xs ${m.ok ? "bg-emerald-900/70 text-emerald-100" : "bg-slate-100 dark:bg-slate-900 text-slate-500"}`}>
              {m.ok ? "✓" : "✗"} {m.mime}</span>
          ))}
        </div>
        {!supported && <p className="text-xs text-slate-500 dark:text-slate-400">{t("対応ブラウザ（PCのChromeなど）で開くと録画できます。下の設定や録画リストの確認はこの環境でもできます。")}</p>}
      </div>
      {error && <div className="rounded-xl bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {micNote && <div className="rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm text-slate-200">{micNote}</div>}
      <div className={`flex flex-col gap-3 rounded-xl p-4 ring-1 ${recording ? "bg-red-950/60 ring-red-800/60" : "bg-slate-100 dark:bg-slate-800/60 ring-slate-300 dark:ring-slate-700/50"}`}>
        <div className="flex flex-wrap items-center gap-3">
          <span className={`h-3.5 w-3.5 rounded-full ${recording ? (paused ? "bg-amber-400" : "animate-pulse bg-red-500") : "bg-slate-500"}`} />
          <span className="font-mono text-3xl font-bold tabular-nums">{fmtDur(elapsed)}</span>
          <span className="text-sm font-semibold">
            {countdown > 0 ? t("開始まで {count} 秒", { count: countdown }) : recording ? (paused ? t("一時停止中") : t("● 録画中")) : t("停止中")}
          </span>
          {recording && (
            <span className="rounded-full bg-slate-100 dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300">
              {fmtSize(recSize)}{usedMime ? ` ・ ${usedMime}` : ""}</span>
          )}
          {recording && maxMin > 0 && (
            <span className="rounded-full bg-slate-100 dark:bg-slate-900 px-2.5 py-1 text-xs text-amber-300">
              {t("自動停止まであと")} {fmtDur(Math.max(0, maxMin * 60 - elapsed))}</span>
          )}
        </div>
        {recording && withMic && (
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span>{t("マイク音量")}</span>
            <div className="h-2.5 min-w-24 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-900">
              <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${Math.round(micLevel * 100)}%` }} />
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {recording ? (
            <>
              <button className={BTN2} onClick={togglePause}>
                {paused ? t("再開") : t("一時停止")}</button>
              <button className="rounded-lg bg-red-700 px-3 py-1.5 text-sm text-white" onClick={stop}>
                {t("停止")}</button>
            </>
          ) : (
            <button className={BTN} onClick={() => void start()} disabled={!supported || countdown > 0}>
              {t("録画を開始")}</button>
          )}
        </div>
      </div>
      <div className="grid gap-3 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 sm:grid-cols-2">
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={withMic} disabled={recording} onChange={(v) => setWithMic(v)} />
          {t("マイク音声も一緒に録音する")}</label>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={sysAudio} disabled={recording} onChange={(v) => setSysAudio(v)} />
          {t("画面の音声も録音する（タブ共有時）")}</label>
        <label className={LBL}>
          {t("解像度")}
          <select className={SEL} value={quality} disabled={recording} onChange={(e) => setQuality(e.target.value)}>
            <option value="source">{t("共有元のまま")}</option>
            <option value="1080">{t("最大1080p")}</option>
            <option value="720">{t("最大720p")}</option>
            <option value="480">{t("最大480p")}</option>
          </select>
        </label>
        <label className={LBL}>
          {t("フレームレート")}
          <select className={SEL} value={fps} disabled={recording} onChange={(e) => setFps(Number(e.target.value))}>
            {[15, 30, 60].map((f) => (
              <option key={f} value={f}>{f} fps</option>
            ))}
          </select>
        </label>
        <label className={LBL}>
          {t("自動停止")}
          <select className={SEL} value={maxMin} disabled={recording} onChange={(e) => setMaxMin(Number(e.target.value))}>
            <option value={0}>{t("なし")}</option>
            {[1, 5, 10, 30].map((m) => (
              <option key={m} value={m}>{m}{t("分で停止")}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={useCountdown} disabled={recording} onChange={(v) => setUseCountdown(v)} />
          {t("開始前に3秒カウントダウン")}</label>
        <label className={LBL}>
          {t("ファイル名の接頭辞")}
          <input className={IN} value={prefix} disabled={recording} onChange={(e) => setPrefix(e.target.value)} aria-label={t("ファイル名の接頭辞")} />
        </label>
      </div>
      {recordings.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">{t("録画リスト")}</span>
            <span className="rounded-full bg-slate-100 dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300">
              {recordings.length}{t("件")} ・ {t("合計")} {fmtSize(totalSize)}</span>
            <button className={BTN2} onClick={clearRecordings}>{t("すべて消す")}</button>
            <span className="text-xs text-slate-500">{t("録画はこの画面を開いている間だけ保持されます")}</span>
          </div>
          {selected && (
            <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
              <video key={selected.url} src={selected.url} controls className="max-h-[45vh] w-full rounded-xl bg-black" />
              <div className="flex flex-wrap items-center gap-2 text-sm">
                {editName !== null ? (
                  <form
                    className="flex min-w-0 flex-1 items-center gap-2"
                    onSubmit={(e) => { e.preventDefault(); renameRecording(selected); }}
                  >
                    <input
                      className={`${IN} min-w-0 flex-1`}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      aria-label={t("名前を変更")}
                      autoFocus
                    />
                    <button className={BTN} type="submit">{t("保存")}</button>
                    <button className={BTN2} type="button" onClick={() => setEditName(null)}>{t("キャンセル")}</button>
                  </form>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate font-medium">{selected.name}</span>
                    <button className={BTN2} onClick={() => setEditName(selected.name.replace(/\.[^.]+$/, ""))}>
                      {t("名前を変更")}</button>
                  </>
                )}
                <span className="text-xs text-slate-500 dark:text-slate-400">{selected.date} ・ {fmtDur(selected.dur)} ・ {fmtSize(selected.size)}</span>
                <button className={BTN} onClick={() => downloadRecording(selected)}>
                  {t("ダウンロード")}</button>
                <button className={BTN2} onClick={() => snapshotRecording(selected)}>
                  {t("静止画を切り出す")}</button>
                <button className={BTN2} onClick={() => removeRecording(selected)}>
                  {t("この録画を消す")}</button>
              </div>
            </div>
          )}
          <div className="flex flex-col gap-1">
            {recordings.map((r) => (
              <div
                key={r.id}
                className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${selected && r.id === selected.id ? "bg-sky-900/60 text-white" : "bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300"}`}
              >
                <button className="min-w-0 flex-1 truncate text-left" onClick={() => { setSelectedId(r.id); setEditName(null); }}>
                  {r.name} <span className="text-xs text-slate-500 dark:text-slate-400">{fmtDur(r.dur)} ・ {fmtSize(r.size)}</span>
                </button>
                <button className={BTN2} onClick={() => downloadRecording(r)}>{t("保存")}</button>
                <button className="shrink-0 text-rose-400" aria-label={t("削除")} onClick={() => removeRecording(r)}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
