import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, ROOT, useLocal, AppHeader, Tabs, Switch, SEL } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";

import { t } from "../../lib/i18n";
import "../i18n/pack-image";
import { I18nText } from "../../components/I18nText";
function useImageLoader() {
  const [src, setSrc] = useState<string>("");
  const [loadErr, setLoadErr] = useState("");
  const urlRef = useRef("");
  const load = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) { setLoadErr(t("画像ファイルを選んでください")); return; }
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    const url = URL.createObjectURL(f);
    urlRef.current = url;
    setLoadErr("");
    setSrc(url);
  };
  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);
  return { src, load, loadErr };
}
const FILEIN = "text-sm text-slate-600 dark:text-slate-300 file:mr-2 file:rounded-lg file:bg-slate-200 dark:file:bg-slate-700 file:px-3 file:py-1.5 file:text-slate-700 dark:file:text-slate-100";

/* 共通の小物：角丸パネル／スライダー行／ダウンロード */
function Panel(props: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
      <div className="text-xs font-semibold tracking-wide text-slate-600 dark:text-slate-300">{props.title}</div>
      {props.children}
    </div>
  );
}
function SliderRow(props: { label: React.ReactNode; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">
      <span className="flex items-baseline justify-between"><span>{props.label}</span><span className="font-mono text-slate-200">{props.value}</span></span>
      <input type="range" min={props.min} max={props.max} step={props.step ?? 1} value={props.value} onChange={(e) => props.onChange(parseFloat(e.target.value))} className="w-full accent-sky-500" />
    </label>
  );
}
function downloadUrl(url: string, name: string) {
  const a = document.createElement("a");
  a.download = name;
  a.href = url;
  a.click();
}
function loadImgEl(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = url;
  });
}
const CHECKER = "repeating-conic-gradient(#334155 0% 25%, #1e293b 0% 50%) 0 0/16px 16px";

/* ---------------- 画像フィルター ---------------- */
const FILTERS: Record<string, string> = {
  "なし": "none", "モノクロ": "grayscale(1)", "セピア": "sepia(0.8)", "鮮やか": "saturate(1.8)",
  "ぼかし": "blur(3px)", "反転": "invert(1)", "レトロ": "sepia(0.5) contrast(1.2) brightness(0.9)", "クール": "hue-rotate(40deg) saturate(1.3)",
};
interface FSet { f: string; b: number; c: number; s: number; h: number; se: number; g: number; bl: number; inv: boolean }
const FSET_DEFAULT: FSet = { f: "none", b: 100, c: 100, s: 100, h: 0, se: 0, g: 0, bl: 0, inv: false };
export function ImgFilterApp() {
  const { src, load, loadErr } = useImageLoader();
  const [filter, setFilter] = useLocal("webos.imgfilter.filter", "none");
  const [bright, setBright] = useLocal("webos.imgfilter.bright", 100);
  const [contrast, setContrast] = useLocal("webos.imgfilter.contrast", 100);
  const [sat, setSat] = useLocal("webos.imgfilter.sat", 100);
  const [hue, setHue] = useLocal("webos.imgfilter.hue", 0);
  const [sepia, setSepia] = useLocal("webos.imgfilter.sepia", 0);
  const [gray, setGray] = useLocal("webos.imgfilter.gray", 0);
  const [blur, setBlur] = useLocal("webos.imgfilter.blur", 0);
  const [invert, setInvert] = useLocal("webos.imgfilter.invert", false);
  const [fmt, setFmt] = useLocal("webos.imgfilter.fmt", "image/png");
  const [quality, setQuality] = useLocal("webos.imgfilter.quality", 90);
  const [presets, setPresets] = useLocal<{ name: string; s: FSet }[]>("webos.imgfilter.presets", []);
  const [history, setHistory] = useLocal<{ label: string; s: FSet }[]>("webos.imgfilter.history", []);
  const [presetName, setPresetName] = useState("");
  const [zoom, setZoom] = useState(100);
  const [compare, setCompare] = useState(false);
  const [msg, setMsg] = useState("");
  const imgRef = useRef<HTMLImageElement>(null);
  const cur: FSet = { f: filter, b: bright, c: contrast, s: sat, h: hue, se: sepia, g: gray, bl: blur, inv: invert };
  const applySet = (s: FSet) => { setFilter(s.f); setBright(s.b); setContrast(s.c); setSat(s.s); setHue(s.h); setSepia(s.se); setGray(s.g); setBlur(s.bl); setInvert(s.inv); };
  const buildFilter = (s: FSet) => {
    const parts: string[] = [];
    if (s.f !== "none") parts.push(s.f);
    parts.push(`brightness(${s.b / 100})`, `contrast(${s.c / 100})`, `saturate(${s.s / 100})`);
    if (s.h) parts.push(`hue-rotate(${s.h}deg)`);
    if (s.se) parts.push(`sepia(${s.se / 100})`);
    if (s.g) parts.push(`grayscale(${s.g / 100})`);
    if (s.bl) parts.push(`blur(${s.bl}px)`);
    if (s.inv) parts.push("invert(1)");
    return parts.join(" ");
  };
  const fullFilter = buildFilter(cur);
  const save = () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth) { setMsg(t("画像の読み込みが終わってから保存してください")); return; }
    const cv = document.createElement("canvas");
    cv.width = img.naturalWidth;
    cv.height = img.naturalHeight;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    if (fmt === "image/jpeg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, cv.width, cv.height); }
    ctx.filter = fullFilter;
    ctx.drawImage(img, 0, 0);
    const ext = fmt === "image/png" ? "png" : fmt === "image/jpeg" ? "jpg" : "webp";
    downloadUrl(cv.toDataURL(fmt, quality / 100), `filtered.${ext}`);
    setHistory((hst) => [{ label: new Date().toLocaleTimeString(), s: cur }, ...hst].slice(0, 8));
    setMsg(t("保存しました（filtered.{ext}）", { ext }));
  };
  const copyCss = async () => {
    try { await navigator.clipboard.writeText(`filter: ${fullFilter};`); setMsg(t("コピーしました")); }
    catch { setMsg(t("コピーに失敗しました（ブラウザの権限を確認してください）")); }
  };
  const randomize = () => {
    const vals = Object.values(FILTERS);
    applySet({
      f: vals[Math.floor(Math.random() * vals.length)],
      b: 70 + Math.round(Math.random() * 60), c: 80 + Math.round(Math.random() * 60),
      s: 50 + Math.round(Math.random() * 150), h: Math.round(Math.random() * 360),
      se: Math.round(Math.random() * 60), g: Math.round(Math.random() * 40), bl: 0, inv: Math.random() < 0.2,
    });
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("画像フィルター")} />
      <input type="file" accept="image/*" className={FILEIN} onChange={(e) => load(e.target.files?.[0])} />
      {loadErr && <div className="text-sm text-rose-300">{loadErr}</div>}
      {src ? (
        <>
          <div className="overflow-auto rounded-2xl p-2 ring-1 ring-slate-300 dark:ring-slate-700" style={{ background: CHECKER }}>
            <img ref={imgRef} src={src} alt={t("対象画像")} className="mx-auto rounded-lg object-contain" style={{ filter: compare ? "none" : fullFilter, width: zoom === 100 ? undefined : `${zoom}%`, maxWidth: zoom === 100 ? "100%" : "none", maxHeight: zoom === 100 ? "20rem" : "none" }} />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("表示倍率")}</span>
            <Tabs value={String(zoom)} onChange={(v) => setZoom(Number(v))} items={[50, 100, 200].map((z) => ({ value: String(z), label: `${z}%` }))} />
            <button className={BTN2} onPointerDown={() => setCompare(true)} onPointerUp={() => setCompare(false)} onPointerLeave={() => setCompare(false)}>{t("押している間、元画像を表示")}</button>
          </div>
          <Panel title={t("プリセット")}>
            <div className="flex flex-wrap gap-1">
              <Tabs value={filter} onChange={(v) => setFilter(v as typeof filter)} items={Object.entries(FILTERS).map(([name, f]) => ({ value: f, label: name }))} />
              <button className={BTN2} onClick={randomize}>{<I18nText jp={"ランダム"} />}</button>
              <button className={BTN2} onClick={() => applySet(FSET_DEFAULT)}>{t("すべてリセット")}</button>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <input className={IN} placeholder={t("プリセット名")} value={presetName} onChange={(e) => setPresetName(e.target.value)} />
              <button className={BTN2} onClick={() => { if (!presetName.trim()) return; setPresets((p) => [...p.filter((x) => x.name !== presetName.trim()), { name: presetName.trim(), s: cur }]); setPresetName(""); setMsg(t("プリセットを保存しました")); }}>{t("今の設定を保存")}</button>
            </div>
            {presets.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {presets.map((p) => (
                  <span key={p.name} className="inline-flex items-center gap-1 rounded-full bg-slate-200 dark:bg-slate-700 py-0.5 pl-3 pr-1 text-xs text-slate-700 dark:text-slate-100">
                    <button onClick={() => applySet(p.s)}>{p.name}</button>
                    <button aria-label={t("削除")} className="rounded-full bg-slate-600 px-1.5" onClick={() => setPresets((q) => q.filter((x) => x.name !== p.name))}><LucideGlyph name="x" size={13} /></button>
                  </span>
                ))}
              </div>
            )}
          </Panel>
          <div className="grid gap-3 sm:grid-cols-2">
            <Panel title={t("基本調整")}>
              <SliderRow label={t("明るさ")} value={bright} min={30} max={200} onChange={setBright} />
              <SliderRow label={t("コントラスト")} value={contrast} min={30} max={200} onChange={setContrast} />
              <SliderRow label={t("彩度")} value={sat} min={0} max={300} onChange={setSat} />
              <SliderRow label={t("ぼかし（px）")} value={blur} min={0} max={10} onChange={setBlur} />
            </Panel>
            <Panel title={t("色調")}>
              <SliderRow label={t("色相回転（度）")} value={hue} min={0} max={360} onChange={setHue} />
              <SliderRow label={t("セピア")} value={sepia} min={0} max={100} onChange={setSepia} />
              <SliderRow label={t("モノクロ")} value={gray} min={0} max={100} onChange={setGray} />
              <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                <Switch checked={invert} onChange={(v) => setInvert(v)} />
                {t("色を反転する")}
              </label>
            </Panel>
          </div>
          <Panel title={t("書き出し")}>
            <div className="flex flex-wrap gap-1">
              <Tabs value={fmt} onChange={(v) => setFmt(v as typeof fmt)} items={[{ value: "image/png", label: "PNG" }, { value: "image/jpeg", label: "JPEG" }, { value: "image/webp", label: "WebP" }]} />
            </div>
            {fmt !== "image/png" && <SliderRow label={t("画質")} value={quality} min={10} max={100} onChange={setQuality} />}
            <div className="flex flex-wrap gap-1">
              <button className={BTN} onClick={save}>{t("フィルターを適用して保存")}</button>
              <button className={BTN2} onClick={copyCss}>{t("フィルターをCSSとしてコピー")}</button>
            </div>
            {msg && <div className="text-sm text-emerald-300">{msg}</div>}
          </Panel>
          {history.length > 0 && (
            <Panel title={t("適用履歴（クリックで再適用）")}>
              <div className="flex flex-wrap gap-1">
                {history.map((hst, i) => (
                  <span key={i} className="inline-flex items-center gap-1 rounded-full bg-slate-200 dark:bg-slate-700 py-0.5 pl-3 pr-1 text-xs text-slate-700 dark:text-slate-100">
                    <button onClick={() => applySet(hst.s)}>{hst.label}</button>
                    <button aria-label={t("削除")} className="rounded-full bg-slate-600 px-1.5" onClick={() => setHistory((q) => q.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
                  </span>
                ))}
              </div>
              <div>
                <button className={BTN2} onClick={() => setHistory([])}>{t("履歴を消す")}</button>
              </div>
            </Panel>
          )}
        </>
      ) : <p className="text-slate-500 dark:text-slate-400">{t("画像を選んでください（端末内で処理され、アップロードされません）")}</p>}
    </div>
  );
}

/* 一括変換用：選択中ファイルの一覧（名前・サイズ）と個別削除。
 * リサイズ／形式変換の両アプリで使う。 */
function BatchFileList(props: { files: File[]; onRemove: (i: number) => void }) {
  if (props.files.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1">
      {props.files.map((f, i) => (
        <li key={`${f.name}-${f.size}-${i}`} className="flex items-center gap-2 rounded-lg bg-white px-2 py-1 text-xs text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
          <span className="min-w-0 flex-1 truncate" title={f.name}>{i + 1}. {f.name}</span>
          <span className="shrink-0 font-mono">{(f.size / 1024).toFixed(1)} KB</span>
          <button type="button" aria-label={t("削除")} title={t("削除")} className="shrink-0 rounded-full bg-slate-200 px-1.5 py-0.5 text-slate-700 transition hover:bg-rose-200 hover:text-rose-700 dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-rose-900" onClick={() => props.onRemove(i)}><LucideGlyph name="x" size={13} /></button>
        </li>
      ))}
    </ul>
  );
}

/* ---------------- 画像リサイズ・圧縮 ---------------- */
export function ImgResizeApp() {
  const { src, load, loadErr } = useImageLoader();
  const [scale, setScale] = useLocal("webos.imgresize.scale", 50);
  const [quality, setQuality] = useLocal("webos.imgresize.quality", 80);
  const [mode, setMode] = useLocal("webos.imgresize.mode", "scale");
  const [lock, setLock] = useLocal("webos.imgresize.lock", true);
  const [fmt, setFmt] = useLocal("webos.imgresize.fmt", "image/jpeg");
  const [maxDim, setMaxDim] = useLocal("webos.imgresize.maxdim", 1280);
  const [fileName, setFileName] = useLocal("webos.imgresize.name", "resized");
  const [history, setHistory] = useLocal<string[]>("webos.imgresize.history", []);
  const [tw, setTw] = useState(0);
  const [th, setTh] = useState(0);
  const [lastEdit, setLastEdit] = useState<"w" | "h">("w");
  const [dims, setDims] = useState({ w: 0, h: 0 });
  const [estSize, setEstSize] = useState<number | null>(null);
  const [batch, setBatch] = useState<File[]>([]);
  const [info, setInfo] = useState("");
  const [origSize, setOrigSize] = useState(0);
  const imgRef = useRef<HTMLImageElement>(null);
  const target = (() => {
    const ow = dims.w, oh = dims.h;
    if (!ow || !oh) return { w: 0, h: 0 };
    if (mode === "px") {
      if (!lock) return { w: Math.max(1, tw || ow), h: Math.max(1, th || oh) };
      if (lastEdit === "w") { const w = Math.max(1, tw || ow); return { w, h: Math.max(1, Math.round((oh * w) / ow)) }; }
      const h = Math.max(1, th || oh); return { w: Math.max(1, Math.round((ow * h) / oh)), h };
    }
    if (mode === "max") {
      const m = Math.min(1, maxDim / Math.max(ow, oh));
      return { w: Math.max(1, Math.round(ow * m)), h: Math.max(1, Math.round(oh * m)) };
    }
    return { w: Math.max(1, Math.round((ow * scale) / 100)), h: Math.max(1, Math.round((oh * scale) / 100)) };
  })();
  const ext = fmt === "image/png" ? "png" : fmt === "image/jpeg" ? "jpg" : "webp";
  const renderBlob = (img: HTMLImageElement, w: number, h: number): Promise<Blob | null> =>
    new Promise((res) => {
      const cv = document.createElement("canvas");
      cv.width = w; cv.height = h;
      const ctx = cv.getContext("2d");
      if (!ctx) { res(null); return; }
      if (fmt === "image/jpeg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, h); }
      ctx.drawImage(img, 0, 0, w, h);
      cv.toBlob(res, fmt, quality / 100);
    });
  // 変換後サイズのリアルタイム推定
  useEffect(() => {
    const img = imgRef.current;
    if (!img || !target.w) { setEstSize(null); return; }
    let alive = true;
    renderBlob(img, target.w, target.h).then((b) => { if (alive) setEstSize(b ? b.size : null); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, target.w, target.h, fmt, quality]);
  const convert = async () => {
    const img = imgRef.current;
    if (!img || !target.w) return;
    const blob = await renderBlob(img, target.w, target.h);
    if (!blob) { setInfo(t("変換に失敗しました")); return; }
    const dl = URL.createObjectURL(blob);
    downloadUrl(dl, `${fileName || "resized"}.${ext}`);
    setTimeout(() => URL.revokeObjectURL(dl), 5000);
    const entry = `${target.w}×${target.h}／${(blob.size / 1024).toFixed(1)} KB`;
    setHistory((hst) => [entry, ...hst].slice(0, 10));
    setInfo(t("変換後：{w}×{h}／{sizeKB} KB（元 {origKB} KB）", { w: target.w, h: target.h, sizeKB: (blob.size / 1024).toFixed(1), origKB: (origSize / 1024).toFixed(1) }));
  };
  const convertBatch = async () => {
    let done = 0;
    for (const f of batch) {
      const url = URL.createObjectURL(f);
      try {
        const img = await loadImgEl(url);
        let w = img.naturalWidth, h = img.naturalHeight;
        if (mode === "px") { const nw = Math.max(1, tw || w); h = Math.max(1, Math.round((h * nw) / w)); w = nw; }
        else if (mode === "max") { const m = Math.min(1, maxDim / Math.max(w, h)); w = Math.max(1, Math.round(w * m)); h = Math.max(1, Math.round(h * m)); }
        else { w = Math.max(1, Math.round((w * scale) / 100)); h = Math.max(1, Math.round((h * scale) / 100)); }
        const blob = await renderBlob(img, w, h);
        if (blob) {
          const dl = URL.createObjectURL(blob);
          downloadUrl(dl, `${(fileName || "resized")}-${done + 1}.${ext}`);
          setTimeout(() => URL.revokeObjectURL(dl), 5000);
          done++;
        }
      } catch { /* 1枚失敗しても続行 */ }
      URL.revokeObjectURL(url);
      await new Promise((r) => setTimeout(r, 350));
    }
    setInfo(t("一括変換が終わりました（{n}枚）", { n: done }));
  };
  const reduction = estSize !== null && origSize > 0 ? Math.round((1 - estSize / origSize) * 100) : null;
  return (
    <div className={ROOT}>
      <AppHeader title={t("画像リサイズ・圧縮")} />
      <input type="file" accept="image/*" className={FILEIN} onChange={(e) => { const f = e.target.files?.[0]; setOrigSize(f?.size ?? 0); setBatch([]); load(f); }} />
      {loadErr && <div className="text-sm text-rose-300">{loadErr}</div>}
      {src && (
        <>
          <div className="overflow-hidden rounded-2xl ring-1 ring-slate-300 dark:ring-slate-700" style={{ background: CHECKER }}>
            <img ref={imgRef} src={src} alt={t("対象")} className="mx-auto max-h-64 object-contain"
              onLoad={(e) => { const im = e.currentTarget; setDims({ w: im.naturalWidth, h: im.naturalHeight }); setTw(im.naturalWidth); setTh(im.naturalHeight); }} />
          </div>
          {dims.w > 0 && <div className="text-xs text-slate-500 dark:text-slate-400">{t("元の画像：{w}×{h}／{kb} KB", { w: dims.w, h: dims.h, kb: (origSize / 1024).toFixed(1) })}</div>}
          <Panel title={t("サイズ指定")}>
            <div className="flex flex-wrap gap-1">
              <Tabs value={mode} onChange={(v) => setMode(v as typeof mode)} items={[{ value: "scale", label: t("割合（%）") }, { value: "px", label: t("ピクセル指定") }, { value: "max", label: t("最大辺の制限") }]} />
            </div>
            {mode === "scale" && <SliderRow label={t("大きさ")} value={scale} min={5} max={100} onChange={setScale} />}
            {mode === "max" && <SliderRow label={t("最大辺（px）")} value={maxDim} min={100} max={4000} step={10} onChange={setMaxDim} />}
            {mode === "px" && (
              <div className="flex flex-wrap items-end gap-2">
                <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">{t("幅（px）")}<input type="number" className={IN} value={tw || ""} min={1} onChange={(e) => { setTw(parseInt(e.target.value) || 0); setLastEdit("w"); }} /></label>
                <button type="button" className={`${BTN2} mb-0.5`} title={t("幅と高さを入れ替え")} aria-label={t("幅と高さを入れ替え")} onClick={() => { const w = tw || dims.w; const h = th || dims.h; setTw(h); setTh(w); setLastEdit(lastEdit === "w" ? "h" : "w"); }}><LucideGlyph name="arrow-right-left" size={14} /></button>
                <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">{t("高さ（px）")}<input type="number" className={IN} value={th || ""} min={1} onChange={(e) => { setTh(parseInt(e.target.value) || 0); setLastEdit("h"); }} /></label>
                <label className="flex items-center gap-2 pb-1 text-sm text-slate-600 dark:text-slate-300"><Switch checked={lock} onChange={(v) => setLock(v)} label={t("縦横比を固定")} />{t("縦横比を固定")}</label>
              </div>
            )}
            <div className="flex flex-wrap gap-1">
              <span className="py-1 text-xs text-slate-500 dark:text-slate-400">{t("プリセット：")}</span>
              {[1920, 1280, 800, 640].map((w) => <button key={w} className={BTN2} onClick={() => { setMode("px"); setTw(w); setLastEdit("w"); }}>{t("幅{n}px", { n: w })}</button>)}
              {[50, 25].map((s) => <button key={s} className={BTN2} onClick={() => { setMode("scale"); setScale(s); }}>{s}%</button>)}
            </div>
            {target.w > 0 && (
              <div className="text-sm text-slate-600 dark:text-slate-300">
                {t("変換後：{w}×{h}", { w: target.w, h: target.h })}
                {estSize !== null && <span className="text-slate-500 dark:text-slate-400"> ／ {t("推定 {kb} KB", { kb: (estSize / 1024).toFixed(1) })}</span>}
                {reduction !== null && <span className="text-emerald-300"> {t("（{pct}%小さくなります）", { pct: reduction })}</span>}
              </div>
            )}
          </Panel>
          <Panel title={t("書き出し")}>
            <div className="flex flex-wrap gap-1">
              <Tabs value={fmt} onChange={(v) => setFmt(v as typeof fmt)} items={[{ value: "image/png", label: "PNG" }, { value: "image/jpeg", label: "JPEG" }, { value: "image/webp", label: "WebP" }]} />
            </div>
            {fmt !== "image/png" && <SliderRow label={t("画質")} value={quality} min={10} max={100} onChange={setQuality} />}
            <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">{t("ファイル名")}<input className={IN} value={fileName} onChange={(e) => setFileName(e.target.value)} /></label>
            <button className={BTN} onClick={convert}>{t("変換してダウンロード")}</button>
            {info && <div className="text-sm text-emerald-300">{info}</div>}
          </Panel>
          <Panel title={t("一括変換")}>
            <input type="file" accept="image/*" multiple className={FILEIN} onClick={(e) => { e.currentTarget.value = ""; }} onChange={(e) => setBatch(e.target.files ? [...e.target.files] : [])} />
            <BatchFileList files={batch} onRemove={(i) => setBatch((p) => p.filter((_, j) => j !== i))} />
            {batch.length > 0 && <button className={BTN} onClick={convertBatch}>{t("{n}枚をまとめて変換", { n: batch.length })}</button>}
            <p className="text-xs text-slate-500">{t("上の設定で複数画像を1枚ずつダウンロードします。")}</p>
          </Panel>
          {history.length > 0 && (
            <Panel title={t("変換履歴")}>
              <ul className="list-inside list-disc text-sm text-slate-600 dark:text-slate-300">{history.map((hst, i) => <li key={i}>{hst}</li>)}</ul>
              <button className={BTN2} onClick={() => setHistory([])}>{t("履歴を消す")}</button>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}

/* ---------------- 画像形式変換 ---------------- */
export function ImgConvertApp() {
  const { src, load, loadErr } = useImageLoader();
  const [fmt, setFmt] = useLocal("webos.imgconvert.fmt", "image/png");
  const [quality, setQuality] = useLocal("webos.imgconvert.quality", 92);
  const [bg, setBg] = useLocal("webos.imgconvert.bg", "#ffffff");
  const [scalePct, setScalePct] = useLocal("webos.imgconvert.scale", 100);
  const [history, setHistory] = useLocal<string[]>("webos.imgconvert.history", []);
  const [msg, setMsg] = useState("");
  const [srcInfo, setSrcInfo] = useState<{ name: string; type: string; size: number; w: number; h: number } | null>(null);
  const [batch, setBatch] = useState<File[]>([]);
  const [drag, setDrag] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const ext = fmt === "image/png" ? "png" : fmt === "image/jpeg" ? "jpg" : "webp";
  const drawToCanvas = (img: HTMLImageElement) => {
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round((img.naturalWidth * scalePct) / 100));
    cv.height = Math.max(1, Math.round((img.naturalHeight * scalePct) / 100));
    const ctx = cv.getContext("2d");
    if (!ctx) return null;
    if (fmt === "image/jpeg") { ctx.fillStyle = bg; ctx.fillRect(0, 0, cv.width, cv.height); }
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    return cv;
  };
  const convert = () => {
    const img = imgRef.current;
    if (!img) return;
    const cv = drawToCanvas(img);
    if (!cv) return;
    const dataUrl = cv.toDataURL(fmt, quality / 100);
    if (!dataUrl.startsWith(`data:${fmt}`)) { setMsg(t("このブラウザではその形式に変換できませんでした")); return; }
    const base = srcInfo ? srcInfo.name.replace(/\.[^.]+$/, "") : "converted";
    downloadUrl(dataUrl, `${base}.${ext}`);
    const kb = Math.round(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4 / 1024);
    const entry = `${base}.${ext}／約 ${kb} KB`;
    setHistory((hst) => [entry, ...hst].slice(0, 10));
    if (srcInfo) setMsg(t("変換しました：元 {origKB} KB → 変換後 約 {kb} KB", { origKB: (srcInfo.size / 1024).toFixed(1), kb }));
    else setMsg(t("保存しました（converted.{ext}／約 {kb} KB）", { ext, kb }));
  };
  const copyToClipboard = async () => {
    const img = imgRef.current;
    if (!img) return;
    const cv = drawToCanvas(img);
    if (!cv) return;
    cv.toBlob(async (blob) => {
      if (!blob) { setMsg(t("コピーに失敗しました")); return; }
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        setMsg(t("画像をクリップボードにコピーしました"));
      } catch { setMsg(t("コピーに失敗しました（ブラウザの権限を確認してください）")); }
    }, "image/png");
  };
  const convertBatch = async () => {
    let done = 0;
    for (const f of batch) {
      const url = URL.createObjectURL(f);
      try {
        const img = await loadImgEl(url);
        const cv = drawToCanvas(img);
        if (cv) {
          const dataUrl = cv.toDataURL(fmt, quality / 100);
          if (dataUrl.startsWith(`data:${fmt}`)) { downloadUrl(dataUrl, `${f.name.replace(/\.[^.]+$/, "")}.${ext}`); done++; }
        }
      } catch { /* 続行 */ }
      URL.revokeObjectURL(url);
      await new Promise((r) => setTimeout(r, 350));
    }
    setMsg(t("一括変換が終わりました（{n}枚）", { n: done }));
  };
  const onFile = (f: File | undefined) => {
    if (!f) return;
    setSrcInfo({ name: f.name, type: f.type, size: f.size, w: 0, h: 0 });
    setBatch([]);
    load(f);
  };
  return (
    <div className={ROOT} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) onFile(f); }}>
      <AppHeader title={t("画像形式変換（PNG / JPEG / WebP）")} />
      <div className={`rounded-2xl p-2 ring-1 ${drag ? "bg-sky-900/40 ring-sky-400" : "ring-transparent"}`}>
        <input type="file" accept="image/*" className={FILEIN} onChange={(e) => onFile(e.target.files?.[0])} />
        <p className="mt-1 text-xs text-slate-500">{t("画像をここにドラッグ＆ドロップでも読み込めます")}</p>
      </div>
      {loadErr && <div className="text-sm text-rose-300">{loadErr}</div>}
      {src && (
        <>
          <div className="overflow-hidden rounded-2xl ring-1 ring-slate-300 dark:ring-slate-700" style={{ background: CHECKER }}>
            <img ref={imgRef} src={src} alt={t("対象")} className="mx-auto max-h-64 object-contain"
              onLoad={(e) => { const im = e.currentTarget; setSrcInfo((p) => (p ? { ...p, w: im.naturalWidth, h: im.naturalHeight } : p)); }} />
          </div>
          {srcInfo && (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {t("元の画像：{name}（{type}／{w}×{h}／{kb} KB）", { name: srcInfo.name, type: srcInfo.type || "?", w: srcInfo.w, h: srcInfo.h, kb: (srcInfo.size / 1024).toFixed(1) })}
            </div>
          )}
          <Panel title={t("変換設定")}>
            <div className="flex flex-wrap gap-1">
              <Tabs value={fmt} onChange={(v) => setFmt(v as typeof fmt)} items={[{ value: "image/png", label: "PNG" }, { value: "image/jpeg", label: "JPEG" }, { value: "image/webp", label: "WebP" }]} />
            </div>
            {fmt !== "image/png" && <SliderRow label={t("画質")} value={quality} min={10} max={100} onChange={setQuality} />}
            {fmt === "image/jpeg" && (
              <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                {t("透過部分の背景色")}
                <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="h-8 w-12 rounded bg-slate-100 dark:bg-slate-800" />
                <span className="font-mono text-xs">{bg}</span>
              </label>
            )}
            <SliderRow label={t("拡大・縮小（%）")} value={scalePct} min={10} max={200} onChange={setScalePct} />
            <div className="flex flex-wrap gap-1">
              <button className={BTN} onClick={convert}>{t("変換してダウンロード")}</button>
              <button className={BTN2} onClick={copyToClipboard}>{t("画像をコピー")}</button>
            </div>
            {msg && <div className="text-sm text-emerald-300">{msg}</div>}
          </Panel>
          <Panel title={t("一括変換")}>
            <input type="file" accept="image/*" multiple className={FILEIN} onClick={(e) => { e.currentTarget.value = ""; }} onChange={(e) => setBatch(e.target.files ? [...e.target.files] : [])} />
            <BatchFileList files={batch} onRemove={(i) => setBatch((p) => p.filter((_, j) => j !== i))} />
            {batch.length > 0 && <button className={BTN} onClick={convertBatch}>{t("{n}枚をまとめて変換", { n: batch.length })}</button>}
          </Panel>
          {history.length > 0 && (
            <Panel title={t("変換履歴")}>
              <ul className="list-inside list-disc text-sm text-slate-600 dark:text-slate-300">{history.map((hst, i) => <li key={i}>{hst}</li>)}</ul>
              <button className={BTN2} onClick={() => setHistory([])}>{t("履歴を消す")}</button>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}

/* ---------------- ドット絵エディタ ---------------- */
const PX_BG = "#1e293b";
const PX_TRANS = "transparent";
interface PxWork { size: number; cells: string[] }
export function PixelArtApp() {
  const phone = usePhoneLayout();
  const [size, setSize] = useLocal("webos.pixelart.size", 16);
  const [grid, setGrid] = useLocal<string[]>("webos.pixelart.grid", Array(16 * 16).fill(PX_BG));
  const [exportScale, setExportScale] = useLocal("webos.pixelart.exportscale", 16);
  const [works, setWorks] = useLocal<Record<string, PxWork>>("webos.pixelart.works", {});
  const [recent, setRecent] = useLocal<string[]>("webos.pixelart.recent", []);
  const [extraPalette, setExtraPalette] = useLocal<string[]>("webos.pixelart.palette", []);
  /* Animation (Wave 4, 2026-12-13): frames live in a NEW key so the
   * legacy single-grid data (webos.pixelart.grid / works) is untouched.
   * The active frame is mirrored into `grid` (and vice versa) so every
   * existing tool, transform and work-save keeps working as before. */
  const [frames, setFrames] = useLocal<string[][]>("webos.pixelart.frames.v1", [grid]);
  const [activeFrame, setActiveFrame] = useLocal("webos.pixelart.frameindex.v1", 0);
  const [onion, setOnion] = useLocal("webos.pixelart.onion.v1", false);
  const [animFps, setAnimFps] = useLocal("webos.pixelart.fps.v1", 6);
  const [playing, setPlaying] = useState(false);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [color, setColor] = useState("#38bdf8");
  const [tool, setTool] = useState<"pen" | "eraser" | "fill" | "picker">("pen");
  const [mirror, setMirror] = useState(false);
  const [gridLines, setGridLines] = useState(true);
  const [workName, setWorkName] = useState("");
  const [drawing, setDrawing] = useState(false);
  const [msg, setMsg] = useState("");
  const gridRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<string[][]>([]);
  const redoRef = useRef<string[][]>([]);
  const strokeStartRef = useRef<string[] | null>(null);
  const cells = grid.length === size * size ? grid : Array(size * size).fill(PX_BG);
  const safeFrames: string[][] =
    frames.length > 0 && frames.every((f) => Array.isArray(f) && f.length === size * size) ? frames : [cells];
  const active = Math.min(Math.max(0, activeFrame), safeFrames.length - 1);
  // Keep the active frame in sync with the (legacy) grid state: every
  // existing edit path writes through setGrid, this mirrors it into frames.
  useEffect(() => {
    setFrames((prev) => {
      const base = prev.length > 0 && prev.every((f) => Array.isArray(f) && f.length === size * size) ? prev : [cells];
      const idx = Math.min(Math.max(0, activeFrame), base.length - 1);
      const cur = base[idx];
      if (cur && cur.length === cells.length && cur.every((c, i) => c === cells[i])) return prev;
      const next = [...base];
      next[idx] = cells;
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cells, size]);
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(
      () => setPreviewIdx((p) => (p + 1) % Math.max(1, safeFrames.length)),
      Math.max(50, Math.round(1000 / Math.max(1, animFps))),
    );
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, animFps, safeFrames.length]);
  const switchFrame = (i: number) => {
    const f = safeFrames[i];
    if (!f) return;
    setActiveFrame(i);
    setGrid(f);
    setPreviewIdx(i);
  };
  const addFrame = () => {
    const blank = Array(size * size).fill(PX_BG) as string[];
    const next = [...safeFrames.slice(0, active + 1), blank, ...safeFrames.slice(active + 1)];
    setFrames(next);
    setActiveFrame(active + 1);
    setGrid(blank);
  };
  const duplicateFrame = () => {
    const copy = [...(safeFrames[active] ?? cells)];
    const next = [...safeFrames.slice(0, active + 1), copy, ...safeFrames.slice(active + 1)];
    setFrames(next);
    setActiveFrame(active + 1);
    setGrid(copy);
  };
  const deleteFrame = () => {
    if (safeFrames.length <= 1) return;
    const next = safeFrames.filter((_, i) => i !== active);
    const na = Math.min(active, next.length - 1);
    setFrames(next);
    setActiveFrame(na);
    setGrid(next[na]);
  };
  const moveFrame = (dir: -1 | 1) => {
    const j = active + dir;
    if (j < 0 || j >= safeFrames.length) return;
    const next = [...safeFrames];
    [next[active], next[j]] = [next[j], next[active]];
    setFrames(next);
    setActiveFrame(j);
    setPreviewIdx(j);
    // grid still holds the moved frame's cells, and the sync effect
    // mirrors it into frames[j], so the swap stays consistent.
  };
  const exportSpriteSheet = () => {
    const cv = document.createElement("canvas");
    cv.width = size * exportScale * safeFrames.length;
    cv.height = size * exportScale;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    safeFrames.forEach((frame, fi) => {
      frame.forEach((c, i) => {
        if (c === PX_TRANS) return;
        ctx.fillStyle = c;
        ctx.fillRect(fi * size * exportScale + (i % size) * exportScale, Math.floor(i / size) * exportScale, exportScale, exportScale);
      });
    });
    downloadUrl(cv.toDataURL("image/png"), "spritesheet.png");
    setMsg(t("スプライトシートを書き出しました（spritesheet.png）"));
  };
  const PALETTE = ["#38bdf8", "#fb7185", "#fbbf24", "#34d399", "#a78bfa", "#f8fafc", "#1e293b", "#f97316", "#84cc16", "#ec4899"];
  const pushHistory = (snap: string[]) => { historyRef.current = [...historyRef.current.slice(-29), snap]; redoRef.current = []; };
  const undo = () => { const prev = historyRef.current.pop(); if (prev) { redoRef.current.push(cells); setGrid(prev); } };
  const redo = () => { const nxt = redoRef.current.pop(); if (nxt) { historyRef.current.push(cells); setGrid(nxt); } };
  const endStroke = () => {
    if (strokeStartRef.current) { pushHistory(strokeStartRef.current); strokeStartRef.current = null; }
    setDrawing(false);
  };
  const applyAt = (i: number, base: string[]): string[] => {
    const paintOne = (arr: string[], j: number, v: string) => { arr[j] = v; };
    const out = [...base];
    const x = i % size;
    const targets = mirror ? [i, Math.floor(i / size) * size + (size - 1 - x)] : [i];
    if (tool === "fill") {
      let curArr = out;
      for (const j of targets) curArr = floodFillOn(curArr, j, curArr[j], color);
      return curArr;
    }
    const v = tool === "eraser" ? PX_TRANS : color;
    for (const j of targets) paintOne(out, j, v);
    return out;
  };
  const floodFillOn = (arr: string[], start: number, target: string, replacement: string): string[] => {
    if (target === replacement) return arr;
    const out = [...arr];
    const stack = [start];
    while (stack.length) {
      const i = stack.pop()!;
      if (out[i] !== target) continue;
      out[i] = replacement;
      const x = i % size, y = Math.floor(i / size);
      if (x > 0) stack.push(i - 1);
      if (x < size - 1) stack.push(i + 1);
      if (y > 0) stack.push(i - size);
      if (y < size - 1) stack.push(i + size);
    }
    return out;
  };
  const paint = (i: number) => {
    if (tool === "picker") {
      const c = cells[i];
      if (c && c !== PX_TRANS) { setColor(c); setTool("pen"); }
      return;
    }
    if (tool === "fill") { setGrid((p) => applyAt(i, p.length === size * size ? p : cells)); return; }
    setGrid((p) => applyAt(i, p.length === size * size ? p : cells));
    if (tool === "pen") setRecent((r) => [color, ...r.filter((x) => x !== color)].slice(0, 8));
  };
  const paintAt = (e: React.PointerEvent) => {
    const el = gridRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = Math.floor(((e.clientX - rect.left) / rect.width) * size);
    const cy = Math.floor(((e.clientY - rect.top) / rect.height) * size);
    if (cx >= 0 && cx < size && cy >= 0 && cy < size) paint(cy * size + cx);
  };
  const changeSize = (ns: number) => {
    if (ns === size) return;
    pushHistory(cells);
    const resizeFrame = (src: string[]): string[] => {
      const ng = Array(ns * ns).fill(PX_BG) as string[];
      for (let y = 0; y < ns; y++) for (let x = 0; x < ns; x++) {
        ng[y * ns + x] = src[Math.floor((y * size) / ns) * size + Math.floor((x * size) / ns)] ?? PX_BG;
      }
      return ng;
    };
    const ng = resizeFrame(cells);
    // Resize every animation frame the same way (Wave 4).
    setFrames(safeFrames.map((f) => resizeFrame(f)));
    setGrid(ng);
    setSize(ns);
  };
  const transform = (kind: "flipH" | "flipV" | "rot" | "invert") => {
    pushHistory(cells);
    const out = Array(size * size).fill(PX_BG);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const c = cells[y * size + x];
      if (kind === "flipH") out[y * size + (size - 1 - x)] = c;
      else if (kind === "flipV") out[(size - 1 - y) * size + x] = c;
      else if (kind === "rot") out[x * size + (size - 1 - y)] = c;
      else {
        if (c === PX_TRANS) { out[y * size + x] = c; continue; }
        const n = parseInt(c.slice(1), 16);
        const r = 255 - ((n >> 16) & 255), g = 255 - ((n >> 8) & 255), b = 255 - (n & 255);
        out[y * size + x] = "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
      }
    }
    setGrid(out);
  };
  const importImage = async (f: File | undefined) => {
    if (!f) return;
    const url = URL.createObjectURL(f);
    try {
      const img = await loadImgEl(url);
      const cv = document.createElement("canvas");
      cv.width = size; cv.height = size;
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      const s = Math.max(size / img.naturalWidth, size / img.naturalHeight);
      const w = img.naturalWidth * s, h = img.naturalHeight * s;
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      const data = ctx.getImageData(0, 0, size, size).data;
      pushHistory(cells);
      const ng: string[] = [];
      for (let i = 0; i < size * size; i++) {
        const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], a = data[i * 4 + 3];
        ng.push(a < 128 ? PX_TRANS : "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join(""));
      }
      setGrid(ng);
      setMsg(t("画像をドット絵に変換しました"));
    } catch { setMsg(t("画像の読み込みに失敗しました")); }
    URL.revokeObjectURL(url);
  };
  const save = () => {
    const cv = document.createElement("canvas");
    cv.width = size * exportScale;
    cv.height = size * exportScale;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    cells.forEach((c, i) => {
      if (c === PX_TRANS) return;
      ctx.fillStyle = c;
      ctx.fillRect((i % size) * exportScale, Math.floor(i / size) * exportScale, exportScale, exportScale);
    });
    downloadUrl(cv.toDataURL("image/png"), "pixelart.png");
    setMsg(t("保存しました（pixelart.png）。下書きは自動保存されます"));
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("ドット絵エディタ")} />
      <Panel title={t("キャンバス")}>
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("サイズ：")}</span>
          <Tabs value={String(size)} onChange={(v) => changeSize(Number(v))} items={[8, 16, 24, 32].map((n) => ({ value: String(n), label: `${n}×${n}` }))} />
          <label className="ml-2 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("書き出し倍率")}
            <select className={SEL} value={exportScale} onChange={(e) => setExportScale(parseInt(e.target.value))}>{[8, 16, 32].map((n) => <option key={n} value={n}>×{n}</option>)}</select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <label className="flex items-center gap-1"><Switch checked={mirror} onChange={(v) => setMirror(v)} label={t("左右対称に描く")} />{t("左右対称に描く")}</label>
          <label className="flex items-center gap-1"><Switch checked={gridLines} onChange={(v) => setGridLines(v)} label={t("マス目を表示")} />{t("マス目を表示")}</label>
        </div>
        <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">{t("画像からドット絵を作る")}
          <input type="file" accept="image/*" className={FILEIN} onChange={(e) => importImage(e.target.files?.[0])} />
        </label>
      </Panel>
      <div className="flex flex-wrap items-center gap-1">
        <Tabs value={tool} onChange={(v) => setTool(v as typeof tool)} items={[{ value: "pen", label: t("ペン") }, { value: "eraser", label: t("消しゴム（透過）") }, { value: "fill", label: t("塗りつぶし") }, { value: "picker", label: t("スポイト") }]} />
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {[...PALETTE, ...extraPalette].map((c) => (
          <button key={c} onClick={() => { setColor(c); if (tool === "eraser" || tool === "picker") setTool("pen"); }} className={`${phone ? "h-10 w-10" : "h-7 w-7"} rounded ring-2 ${color === c ? "ring-white" : "ring-transparent"}`} style={{ background: c }} />
        ))}
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-8 w-10 rounded bg-slate-100 dark:bg-slate-800" />
        <button className={BTN2} onClick={() => setExtraPalette((p) => (p.includes(color) ? p : [...p, color]))}>{t("色をパレットに追加")}</button>
      </div>
      {recent.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("最近使った色：")}</span>
          {recent.map((c) => <button key={c} onClick={() => setColor(c)} className="h-6 w-6 rounded ring-1 ring-slate-500" style={{ background: c }} />)}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <button className={BTN2} onClick={undo}>{<I18nText jp={"元に戻す"} />}</button>
        <button className={BTN2} onClick={redo}>{<I18nText jp={"やり直す"} />}</button>
        <button className={BTN2} onClick={() => { pushHistory(cells); setGrid(Array(size * size).fill(PX_BG)); }}>{t("クリア")}</button>
        <button className={BTN} onClick={save}>{t("PNG保存")}</button>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("変形：")}</span>
        <button className={BTN2} onClick={() => transform("flipH")}>{t("左右反転")}</button>
        <button className={BTN2} onClick={() => transform("flipV")}>{t("上下反転")}</button>
        <button className={BTN2} onClick={() => transform("rot")}>{t("90°回転")}</button>
        <button className={BTN2} onClick={() => transform("invert")}>{t("色を反転")}</button>
      </div>
      <div ref={gridRef} className={`grid w-full max-w-[352px] touch-none border border-slate-600 ${gridLines ? "gap-px bg-slate-600" : "gap-0"}`} style={{ gridTemplateColumns: `repeat(${size}, 1fr)` }}
        onPointerDown={(e) => { strokeStartRef.current = cells; setDrawing(true); paintAt(e); }}
        onPointerMove={(e) => { if (drawing) paintAt(e); }}
        onPointerUp={endStroke} onPointerLeave={endStroke} onPointerCancel={endStroke}>
        {cells.map((c, i) => {
          const prevC = onion && active > 0 ? safeFrames[active - 1]?.[i] : undefined;
          return (
            <div key={i} className="relative aspect-square w-full" style={c === PX_TRANS ? { background: CHECKER } : { background: c }}>
              {prevC && prevC !== c && prevC !== PX_TRANS && (
                <span className="pointer-events-none absolute inset-0" style={{ background: prevC, opacity: 0.35 }} />
              )}
            </div>
          );
        })}
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">
        {t("使用色 {colors} 色／透明 {trans} マス（全 {total} マス）", { colors: new Set(cells.filter((c) => c !== PX_TRANS)).size, trans: cells.filter((c) => c === PX_TRANS).length, total: cells.length })}
      </div>
      <Panel title={t("アニメーション")}>
        <div className="flex flex-wrap items-start gap-2">
          {safeFrames.map((frame, fi) => (
            <button key={fi} onClick={() => switchFrame(fi)} title={t("フレーム {n}", { n: fi + 1 })}
              className={`flex flex-col items-center gap-0.5 rounded-lg p-1 ring-2 ${fi === active ? "bg-sky-900/40 ring-sky-400" : "ring-transparent hover:ring-slate-500"}`}>
              <span className="grid w-12 border border-slate-600" style={{ gridTemplateColumns: `repeat(${size}, 1fr)` }}>
                {frame.map((c, i) => (
                  <span key={i} className="aspect-square w-full" style={c === PX_TRANS ? { background: CHECKER } : { background: c }} />
                ))}
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">{fi + 1}</span>
            </button>
          ))}
          <div className="flex flex-col items-center gap-0.5 p-1">
            <span className="grid w-12 border border-slate-600" style={{ gridTemplateColumns: `repeat(${size}, 1fr)` }}>
              {(safeFrames[playing ? previewIdx % safeFrames.length : active] ?? cells).map((c, i) => (
                <span key={i} className="aspect-square w-full" style={c === PX_TRANS ? { background: CHECKER } : { background: c }} />
              ))}
            </span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400">{t("プレビュー")}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button className={BTN2} onClick={addFrame}>{t("フレームを追加")}</button>
          <button className={BTN2} onClick={duplicateFrame}>{t("フレームを複製")}</button>
          <button className={BTN2} onClick={deleteFrame} disabled={safeFrames.length <= 1}>{t("フレームを削除")}</button>
          <button className={BTN2} onClick={() => moveFrame(-1)} disabled={active <= 0}>{t("前へ")}</button>
          <button className={BTN2} onClick={() => moveFrame(1)} disabled={active >= safeFrames.length - 1}>{t("後ろへ")}</button>
          <button className={BTN2} onClick={() => { if (!playing) setPreviewIdx(active); setPlaying((p) => !p); }}>{playing ? t("停止") : (<span className="inline-flex items-center gap-1"><LucideGlyph name="play" size={12} />{t("再生")}</span>)}</button>
          <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("速度（FPS）")}
            <select className={SEL} value={animFps} onChange={(e) => setAnimFps(parseInt(e.target.value))}>{[1, 2, 4, 6, 8, 12, 24].map((n) => <option key={n} value={n}>{n}</option>)}</select>
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <Switch checked={onion} onChange={(v) => setOnion(v)} label={t("オニオンスキン（前のフレームを薄く表示）")} />{t("オニオンスキン（前のフレームを薄く表示）")}
        </label>
        <div>
          <button className={BTN} onClick={exportSpriteSheet}>{t("スプライトシートを書き出す")}</button>
        </div>
      </Panel>
      <Panel title={t("作品の保存")}>
        <div className="flex flex-wrap items-center gap-1">
          <input className={IN} placeholder={t("作品名")} value={workName} onChange={(e) => setWorkName(e.target.value)} />
          <button className={BTN2} onClick={() => { if (!workName.trim()) return; setWorks((w) => ({ ...w, [workName.trim()]: { size, cells } })); setWorkName(""); setMsg(t("作品を保存しました")); }}>{t("保存する")}</button>
        </div>
        {Object.keys(works).length > 0 && (
          <div className="flex flex-wrap gap-1">
            {Object.entries(works).map(([name, w]) => (
              <span key={name} className="inline-flex items-center gap-1 rounded-full bg-slate-200 dark:bg-slate-700 py-0.5 pl-3 pr-1 text-xs text-slate-700 dark:text-slate-100">
                <button onClick={() => { pushHistory(cells); setSize(w.size); setGrid(w.cells); setFrames([w.cells]); setActiveFrame(0); }}>{name}（{w.size}×{w.size}）</button>
                <button aria-label={t("削除")} className="rounded-full bg-slate-600 px-1.5" onClick={() => setWorks((q) => { const n = { ...q }; delete n[name]; return n; })}><LucideGlyph name="x" size={13} /></button>
              </span>
            ))}
          </div>
        )}
      </Panel>
      {msg && <div className="text-sm text-emerald-300">{msg}</div>}
      <p className="text-xs text-slate-500">{t("ドラッグで連続描画できます。消しゴムで塗った部分は透明になります。")}</p>
    </div>
  );
}

/* ---------------- 画像カラーピッカー ---------------- */
interface RGB { r: number; g: number; b: number }
function rgbToHex({ r, g, b }: RGB) {
  return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
}
function rgbToHsl({ r, g, b }: RGB) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}
function hexToRgb(hex: string): RGB | null {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function shiftHue(c: RGB, deg: number): string {
  const hsl = rgbToHsl(c);
  const h = (((hsl.h + deg) % 360) + 360) % 360;
  const s = hsl.s / 100, l = hsl.l / 100;
  const ch = (1 - Math.abs(2 * l - 1)) * s;
  const x = ch * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - ch / 2;
  let rn = 0, gn = 0, bn = 0;
  if (h < 60) { rn = ch; gn = x; } else if (h < 120) { rn = x; gn = ch; }
  else if (h < 180) { gn = ch; bn = x; } else if (h < 240) { gn = x; bn = ch; }
  else if (h < 300) { rn = x; bn = ch; } else { rn = ch; bn = x; }
  return rgbToHex({ r: Math.round((rn + m) * 255), g: Math.round((gn + m) * 255), b: Math.round((bn + m) * 255) });
}
export function ImgColorPickApp() {
  const { src, load, loadErr } = useImageLoader();
  const [picked, setPicked] = useState<RGB | null>(null);
  const [marker, setMarker] = useState<{ fx: number; fy: number } | null>(null);
  const [history, setHistory] = useLocal<string[]>("webos.imgcolorpick.history", []);
  const [avgMode, setAvgMode] = useState(false);
  const [palette, setPalette] = useState<string[]>([]);
  const [hexInput, setHexInput] = useState("");
  const [hoverHex, setHoverHex] = useState("");
  const [copyMsg, setCopyMsg] = useState("");
  const imgRef = useRef<HTMLImageElement>(null);
  const loupeRef = useRef<HTMLCanvasElement>(null);
  const canvasCacheRef = useRef<HTMLCanvasElement | null>(null);
  const getCtx = () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth) return null;
    if (!canvasCacheRef.current) {
      const cv = document.createElement("canvas");
      cv.width = img.naturalWidth;
      cv.height = img.naturalHeight;
      const ctx = cv.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0);
      canvasCacheRef.current = cv;
    }
    return canvasCacheRef.current.getContext("2d");
  };
  const toNatural = (e: React.MouseEvent) => {
    const img = imgRef.current;
    if (!img) return null;
    const rect = img.getBoundingClientRect();
    const scale = Math.min(rect.width / img.naturalWidth, rect.height / img.naturalHeight);
    const dispW = img.naturalWidth * scale, dispH = img.naturalHeight * scale;
    const ox = rect.left + (rect.width - dispW) / 2, oy = rect.top + (rect.height - dispH) / 2;
    const x = Math.floor((e.clientX - ox) / scale);
    const y = Math.floor((e.clientY - oy) / scale);
    if (x < 0 || y < 0 || x >= img.naturalWidth || y >= img.naturalHeight) return null;
    return { x, y, fx: (e.clientX - rect.left) / rect.width, fy: (e.clientY - rect.top) / rect.height };
  };
  const sampleAt = (x: number, y: number): RGB | null => {
    const ctx = getCtx();
    const img = imgRef.current;
    if (!ctx || !img) return null;
    if (!avgMode) {
      const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
      return { r, g, b };
    }
    const x0 = Math.max(0, x - 2), y0 = Math.max(0, y - 2);
    const w = Math.min(5, img.naturalWidth - x0), h = Math.min(5, img.naturalHeight - y0);
    const data = ctx.getImageData(x0, y0, w, h).data;
    let r = 0, g = 0, b = 0;
    const n = w * h;
    for (let i = 0; i < n; i++) { r += data[i * 4]; g += data[i * 4 + 1]; b += data[i * 4 + 2]; }
    return { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) };
  };
  const pick = (e: React.MouseEvent) => {
    const pos = toNatural(e);
    if (!pos) return;
    const c = sampleAt(pos.x, pos.y);
    if (!c) return;
    setPicked(c);
    setMarker({ fx: pos.fx, fy: pos.fy });
    const hex = rgbToHex(c);
    setHistory((h) => [hex, ...h.filter((x) => x !== hex)].slice(0, 24));
  };
  const onHover = (e: React.MouseEvent) => {
    const pos = toNatural(e);
    const loupe = loupeRef.current;
    if (!pos || !loupe) { setHoverHex(""); return; }
    const c = sampleAt(pos.x, pos.y);
    setHoverHex(c ? rgbToHex(c) : "");
    const ctx = getCtx();
    const lctx = loupe.getContext("2d");
    if (!ctx || !lctx) return;
    const img = imgRef.current!;
    lctx.imageSmoothingEnabled = false;
    lctx.clearRect(0, 0, loupe.width, loupe.height);
    const x0 = Math.max(0, Math.min(img.naturalWidth - 9, pos.x - 4));
    const y0 = Math.max(0, Math.min(img.naturalHeight - 9, pos.y - 4));
    lctx.drawImage(canvasCacheRef.current!, x0, y0, 9, 9, 0, 0, loupe.width, loupe.height);
    lctx.strokeStyle = "#f43f5e";
    lctx.lineWidth = 2;
    lctx.strokeRect(loupe.width / 2 - loupe.width / 18, loupe.height / 2 - loupe.height / 18, loupe.width / 9, loupe.height / 9);
  };
  const extractPalette = () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth) return;
    const cv = document.createElement("canvas");
    cv.width = 64; cv.height = 64;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, 64, 64);
    const data = ctx.getImageData(0, 0, 64, 64).data;
    const counts = new Map<string, { n: number; r: number; g: number; b: number }>();
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      const key = `${data[i] >> 5}-${data[i + 1] >> 5}-${data[i + 2] >> 5}`;
      const e = counts.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      e.n++; e.r += data[i]; e.g += data[i + 1]; e.b += data[i + 2];
      counts.set(key, e);
    }
    const top = [...counts.values()].sort((a, b) => b.n - a.n).slice(0, 6)
      .map((e) => rgbToHex({ r: Math.round(e.r / e.n), g: Math.round(e.g / e.n), b: Math.round(e.b / e.n) }));
    setPalette(top);
  };
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (f) { canvasCacheRef.current = null; load(f); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const copyText = async (text: string, okMsg: string) => {
    try { await navigator.clipboard.writeText(text); setCopyMsg(okMsg); }
    catch { setCopyMsg(t("コピーに失敗しました（ブラウザの権限を確認してください）")); }
  };
  const selectHex = (hex: string) => {
    const c = hexToRgb(hex);
    if (c) { setPicked(c); setMarker(null); }
  };
  const hsl = picked ? rgbToHsl(picked) : null;
  const pickedHex = picked ? rgbToHex(picked) : "";
  return (
    <div className={ROOT} onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) { canvasCacheRef.current = null; load(f); } }}>
      <AppHeader title={t("画像カラーピッカー")} />
      <input type="file" accept="image/*" className={FILEIN} onChange={(e) => { canvasCacheRef.current = null; load(e.target.files?.[0]); }} />
      {loadErr && <div className="text-sm text-rose-300">{loadErr}</div>}
      {src && (
        <>
          <div className="flex flex-wrap items-start gap-3">
            <div className="relative inline-block max-w-full overflow-hidden rounded-2xl ring-1 ring-slate-300 dark:ring-slate-700" style={{ background: CHECKER }}>
              <img ref={imgRef} src={src} alt={t("対象")} className="block max-h-80 max-w-full cursor-crosshair object-contain"
                onClick={pick} onMouseMove={onHover} onMouseLeave={() => setHoverHex("")}
                onLoad={() => { canvasCacheRef.current = null; setPalette([]); setMarker(null); }} />
              {marker && <span className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-rose-400 bg-white/30" style={{ left: `${marker.fx * 100}%`, top: `${marker.fy * 100}%` }} />}
            </div>
            <div className="flex flex-col items-center gap-1">
              <canvas ref={loupeRef} width={90} height={90} className="rounded-xl bg-slate-800 ring-1 ring-slate-600" />
              <span className="font-mono text-xs text-slate-600 dark:text-slate-300">{hoverHex || "—"}</span>
              <span className="text-[10px] text-slate-500">{t("ルーペ（9×9）")}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <Switch checked={avgMode} onChange={(v) => setAvgMode(v)} />
              {t("周辺の平均色を取る（5×5）")}
            </label>
            <button className={BTN2} onClick={extractPalette}>{t("画像からパレットを抽出")}</button>
          </div>
          {palette.length > 0 && (
            <Panel title={t("よく使われている色")}>
              <div className="flex flex-wrap gap-1.5">
                {palette.map((hex) => (
                  <button key={hex} title={hex} onClick={() => selectHex(hex)} className="flex flex-col items-center gap-0.5">
                    <span className="h-9 w-9 rounded-lg ring-1 ring-slate-500" style={{ background: hex }} />
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">{hex}</span>
                  </button>
                ))}
              </div>
            </Panel>
          )}
        </>
      )}
      {picked && hsl && (
        <Panel title={t("選択中の色")}>
          <div className="flex flex-wrap items-center gap-3">
            <span className="h-12 w-12 rounded-xl ring-1 ring-slate-500" style={{ background: pickedHex }} />
            <div className="flex flex-col gap-1 font-mono text-sm">
              <span>{pickedHex} <button className={BTN2} onClick={() => copyText(pickedHex, t("コピーしました"))}>HEX</button></span>
              <span className="text-slate-600 dark:text-slate-300">rgb({picked.r}, {picked.g}, {picked.b}) <button className={BTN2} onClick={() => copyText(`rgb(${picked.r}, ${picked.g}, ${picked.b})`, t("コピーしました"))}>RGB</button></span>
              <span className="text-slate-600 dark:text-slate-300">hsl({hsl.h}, {hsl.s}%, {hsl.l}%) <button className={BTN2} onClick={() => copyText(`hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`, t("コピーしました"))}>HSL</button></span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("配色の提案：")}</span>
            {[{ label: t("補色"), hex: shiftHue(picked, 180) }, { label: t("類似色"), hex: shiftHue(picked, 30) }, { label: t("類似色"), hex: shiftHue(picked, -30) }].map((s, i) => (
              <button key={i} onClick={() => selectHex(s.hex)} className="flex items-center gap-1 rounded-full bg-slate-700 py-0.5 pl-1 pr-2 text-xs">
                <span className="h-5 w-5 rounded-full ring-1 ring-slate-500" style={{ background: s.hex }} />{s.label} {s.hex}
              </button>
            ))}
          </div>
          <button className={BTN2} onClick={() => setHistory((h) => h.filter((x) => x !== pickedHex))}>{t("この色を履歴から削除")}</button>
          {copyMsg && <span className="text-sm text-emerald-300">{copyMsg}</span>}
        </Panel>
      )}
      <Panel title={t("HEXコードから色を見る")}>
        <div className="flex flex-wrap items-center gap-2">
          <input className={IN} placeholder="#38BDF8" value={hexInput} onChange={(e) => setHexInput(e.target.value)} />
          <button className={BTN2} onClick={() => { const c = hexToRgb(hexInput); if (c) { setPicked(c); setMarker(null); } else setCopyMsg(t("HEXコードの形式が違います")); }}>{t("表示する")}</button>
          {copyMsg && <span className="text-sm text-rose-300">{copyMsg}</span>}
        </div>
      </Panel>
      {history.length > 0 && (
        <Panel title={t("最近取った色")}>
          <div className="flex flex-wrap items-center gap-1.5">
            {history.map((hex) => (
              <button key={hex} title={hex} onClick={() => selectHex(hex)} className="h-7 w-7 rounded ring-1 ring-slate-500" style={{ background: hex }} />
            ))}
          </div>
          <div className="flex flex-wrap gap-1">
            <button className={BTN2} onClick={() => copyText(history.map((h, i) => `--color-${i + 1}: ${h};`).join("\n"), t("コピーしました"))}>{t("CSS変数としてコピー")}</button>
            <button className={BTN2} onClick={() => setHistory([])}>{t("履歴を消す")}</button>
          </div>
        </Panel>
      )}
      {!src && <p className="text-slate-500 dark:text-slate-400">{t("画像を選んで、色を取りたい場所をクリックしてください。画像の貼り付け（Ctrl+V）やドラッグ＆ドロップでも読み込めます。")}</p>}
    </div>
  );
}

/* ---------------- コラージュ ---------------- */
export function CollageApp() {
  const [urls, setUrls] = useState<string[]>([]);
  const [rots, setRots] = useState<number[]>([]);
  const [cols, setCols] = useLocal("webos.collage.cols", 2);
  const [gap, setGap] = useLocal("webos.collage.gap", 4);
  const [bg, setBg] = useLocal("webos.collage.bg", "#0f172a");
  const [fit, setFit] = useLocal("webos.collage.fit", "cover");
  const [aspect, setAspect] = useLocal("webos.collage.aspect", "1");
  const [fmt, setFmt] = useLocal("webos.collage.fmt", "image/png");
  const [quality, setQuality] = useLocal("webos.collage.quality", 90);
  const [cellRes, setCellRes] = useLocal("webos.collage.res", 400);
  const [title, setTitle] = useState("");
  const [msg, setMsg] = useState("");
  const clear = () => { urls.forEach((u) => URL.revokeObjectURL(u)); setUrls([]); setRots([]); };
  const removeAt = (i: number) => {
    const u = urls[i];
    if (urls.filter((x) => x === u).length <= 1) URL.revokeObjectURL(u);
    setUrls((p) => p.filter((_, j) => j !== i));
    setRots((p) => p.filter((_, j) => j !== i));
  };
  const add = (files: FileList | File[] | null) => {
    if (!files) return;
    const imgs = [...files].filter((f) => f.type.startsWith("image/"));
    if (!imgs.length) return;
    const room = 9 - urls.length;
    const addUrls = imgs.slice(0, Math.max(0, room)).map((f) => URL.createObjectURL(f));
    setUrls((p) => [...p, ...addUrls]);
    setRots((p) => [...p, ...addUrls.map(() => 0)]);
  };
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= urls.length) return;
    const swap = <T,>(arr: T[]) => { const n = [...arr]; [n[i], n[j]] = [n[j], n[i]]; return n; };
    setUrls(swap);
    setRots(swap);
  };
  const shuffle = () => {
    const idx = urls.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    setUrls((p) => idx.map((i) => p[i]));
    setRots((p) => idx.map((i) => p[i]));
  };
  const save = async () => {
    const cellW = cellRes;
    const cellH = Math.round(cellRes / parseFloat(aspect));
    const rows = Math.ceil(urls.length / cols);
    const titleH = title.trim() ? 72 : 0;
    const cv = document.createElement("canvas");
    cv.width = cols * cellW + gap * (cols + 1);
    cv.height = rows * cellH + gap * (rows + 1) + titleH;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cv.width, cv.height);
    try {
      for (let i = 0; i < urls.length; i++) {
        const img = await loadImgEl(urls[i]);
        const x = gap + (i % cols) * (cellW + gap);
        const y = gap + Math.floor(i / cols) * (cellH + gap);
        const rot = ((rots[i] ?? 0) % 360) * (Math.PI / 180);
        const swapped = (rots[i] ?? 0) % 180 !== 0;
        const iw = swapped ? img.naturalHeight : img.naturalWidth;
        const ih = swapped ? img.naturalWidth : img.naturalHeight;
        const s = fit === "cover" ? Math.max(cellW / iw, cellH / ih) : Math.min(cellW / iw, cellH / ih);
        const w = img.naturalWidth * s, h = img.naturalHeight * s;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, cellW, cellH);
        ctx.clip();
        if (fit === "contain") { ctx.fillStyle = bg; ctx.fillRect(x, y, cellW, cellH); }
        ctx.translate(x + cellW / 2, y + cellH / 2);
        ctx.rotate(rot);
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
        ctx.restore();
      }
      if (titleH) {
        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.fillRect(0, cv.height - titleH, cv.width, titleH);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 30px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(title.trim(), cv.width / 2, cv.height - titleH / 2, cv.width - 32);
      }
      const ext = fmt === "image/png" ? "png" : "jpg";
      downloadUrl(cv.toDataURL(fmt, quality / 100), `collage.${ext}`);
      setMsg(t("保存しました（collage.{ext}）", { ext }));
    } catch { setMsg(t("画像の読み込みに失敗して合成できませんでした")); }
  };
  const ASPECTS: [string, string][] = [["1", "1:1"], ["1.333", "4:3"], ["1.778", "16:9"], ["0.75", "3:4"]];
  /* 書き出し後の完成サイズ（save() のキャンバス計算と同式） */
  const outCellH = Math.round(cellRes / parseFloat(aspect));
  const outRows = Math.ceil(urls.length / cols);
  const outW = cols * cellRes + gap * (cols + 1);
  const outH = outRows * outCellH + gap * (outRows + 1) + (title.trim() ? 72 : 0);
  return (
    <div className={ROOT} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add(e.dataTransfer.files); }}>
      <AppHeader title={t("コラージュ作成")} />
      <div className="flex flex-wrap items-end gap-2">
        <input type="file" accept="image/*" multiple className={FILEIN} onChange={(e) => add(e.target.files)} />
        <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">{t("列数")}<select className={SEL} value={cols} onChange={(e) => setCols(parseInt(e.target.value))}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}{t("列")}</option>)}</select></label>
        <button className={BTN2} onClick={shuffle} disabled={urls.length < 2}>{<I18nText jp={"シャッフル"} />}</button>
        <button className={BTN2} onClick={clear}>{t("クリア")}</button>
      </div>
      <p className="text-xs text-slate-500">{t("画像のドラッグ＆ドロップでも追加できます（最大9枚）")}</p>
      {urls.length > 0 && (
        <>
          <div className="grid rounded-2xl p-1 ring-1 ring-slate-300 dark:ring-slate-700" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gap, background: bg }}>
            {urls.map((u, i) => (
              <div key={`${u}-${i}`} className="group relative overflow-hidden rounded-lg" style={{ aspectRatio: aspect }}>
                <img src={u} alt="" className={`h-full w-full ${fit === "cover" ? "object-cover" : "object-contain"}`} style={{ transform: `rotate(${rots[i] ?? 0}deg)`, background: bg }} />
                <div className="absolute inset-x-0 bottom-0 flex justify-center gap-0.5 bg-black/60 p-0.5 opacity-0 transition group-hover:opacity-100">
                  <button title={t("前へ")} className="px-1.5 text-white" onClick={() => move(i, -1)}><LucideGlyph name="chevron-left" size={14} /></button>
                  <button title={t("後ろへ")} className="px-1.5 text-white" onClick={() => move(i, 1)}><LucideGlyph name="chevron-right" size={14} /></button>
                  <button title={t("90°回転")} className="px-1.5 text-white" onClick={() => setRots((p) => p.map((r, j) => (j === i ? (r + 90) % 360 : r)))}>⟳</button>
                  <button title={t("複製")} className="px-1.5 text-white" onClick={() => { if (urls.length < 9) { setUrls((p) => [...p, u]); setRots((p) => [...p, rots[i] ?? 0]); } }}><LucideGlyph name="copy" size={13} /></button>
                  <button title={t("この画像を外す")} className="px-1.5 text-white" onClick={() => removeAt(i)}><LucideGlyph name="x" size={13} /></button>
                </div>
                <span className="absolute left-1 top-1 rounded-full bg-black/60 px-1.5 text-[10px] text-white">{i + 1}</span>
              </div>
            ))}
          </div>
          <Panel title={t("レイアウト")}>
            <SliderRow label={t("余白（px）")} value={gap} min={0} max={40} onChange={setGap} />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("セルの形")}</span>
              <Tabs value={aspect} onChange={(v) => setAspect(v as typeof aspect)} items={ASPECTS.map(([v, name]) => ({ value: v, label: name }))} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("収め方")}</span>
              <Tabs value={fit} onChange={(v) => setFit(v as typeof fit)} items={[{ value: "cover", label: t("切り取って埋める") }, { value: "contain", label: t("全体を表示") }]} />
              <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">{t("背景色")}<input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="h-8 w-12 rounded bg-slate-100 dark:bg-slate-800" /></label>
            </div>
            <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">{t("タイトル文字（任意）")}<input className={IN} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("下部に大きく表示されます")} /></label>
          </Panel>
          <Panel title={t("書き出し")}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("形式")}</span>
              <Tabs value={fmt} onChange={(v) => setFmt(v as typeof fmt)} items={[{ value: "image/png", label: "PNG" }, { value: "image/jpeg", label: "JPEG" }]} />
              <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">{t("解像度")}</span>
              <Tabs value={String(cellRes)} onChange={(v) => setCellRes(Number(v))} items={[200, 400, 800].map((n) => ({ value: String(n), label: `${n}px` }))} />
            </div>
            {fmt === "image/jpeg" && <SliderRow label={t("画質")} value={quality} min={10} max={100} onChange={setQuality} />}
            <div className="text-sm text-slate-600 dark:text-slate-300">{urls.length} / 9 ・ {t("変換後：{w}×{h}", { w: outW, h: outH })}</div>
            <button className={BTN} onClick={save}>{t("1枚に合成して保存")}</button>
            {msg && <div className="text-sm text-emerald-300">{msg}</div>}
          </Panel>
        </>
      )}
      {urls.length === 0 && <p className="text-slate-500 dark:text-slate-400">{t("画像を選んでください（最大9枚まで追加できます）")}</p>}
    </div>
  );
}
