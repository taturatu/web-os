import { useEffect, useRef, useState } from "react";

import { t } from "../lib/i18n";
import "./i18n/MediaConvertApp";
import { I18nText } from "../components/I18nText";

/**
 * メディア変換スタジオ (Media Convert Studio) — Wave 4 (2026-12-13).
 *
 * Converts media entirely with built-in browser APIs — no external
 * libraries and no uploads:
 *  - Images: Canvas re-encode to PNG/JPEG/WebP with optional resize
 *    (width, aspect kept) and quality; batch queue supported.
 *  - Audio: Web Audio decode -> 16bit PCM WAV export with trim.
 *  - Video: metadata display, still-frame capture to PNG/JPEG, and
 *    audio-only extraction to WAV when the browser can decode it.
 * Settings persist under webos.mediaconvert.* in localStorage.
 */

type Tab = "image" | "audio" | "video";
type ImgFormat = "image/png" | "image/jpeg" | "image/webp";

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function baseName(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(0, i) : name;
}

function useLocal<T>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw !== null ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = (v: T) => {
    setValue(v);
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {
      /* storage full/unavailable — keep in-memory value */
    }
  };
  return [value, set];
}

/** Encode a slice of an AudioBuffer as 16bit PCM WAV. */
function audioBufferToWav(buffer: AudioBuffer, startSec: number, endSec: number): Blob {
  const sr = buffer.sampleRate;
  const channels = Math.min(2, buffer.numberOfChannels);
  const start = Math.max(0, Math.floor(startSec * sr));
  const end = Math.min(buffer.length, Math.floor(endSec * sr));
  const frames = Math.max(0, end - start);
  const dataSize = frames * channels * 2;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  const chans: Float32Array[] = [];
  for (let c = 0; c < channels; c++) chans.push(buffer.getChannelData(c));
  let off = 44;
  for (let i = start; i < end; i++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, chans[c][i]));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
  }
  return new Blob([ab], { type: "audio/wav" });
}

async function decodeFile(file: File): Promise<AudioBuffer> {
  const Ctx: typeof AudioContext | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) throw new Error("no-audiocontext");
  const ctx = new Ctx();
  try {
    return await ctx.decodeAudioData(await file.arrayBuffer());
  } finally {
    void ctx.close().catch(() => undefined);
  }
}

function download(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
}

/* ---------------- 画像 ---------------- */

interface ImgItem {
  id: number;
  file: File;
  previewUrl: string;
  width: number;
  height: number;
  loadError: boolean;
  outUrl: string | null;
  outSize: number | null;
  outName: string;
  outWidth: number;
  outHeight: number;
  convertError: boolean;
}

let imgIdSeq = 0;

function ImagesTab() {
  const [items, setItems] = useState<ImgItem[]>([]);
  const [format, setFormat] = useLocal<ImgFormat>("webos.mediaconvert.imgFormat", "image/png");
  const [width, setWidth] = useLocal<number>("webos.mediaconvert.imgWidth", 0);
  const [quality, setQuality] = useLocal<number>("webos.mediaconvert.imgQuality", 0.92);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef<ImgItem[]>([]);
  itemsRef.current = items;

  useEffect(
    () => () => {
      itemsRef.current.forEach((it) => {
        URL.revokeObjectURL(it.previewUrl);
        if (it.outUrl) URL.revokeObjectURL(it.outUrl);
      });
    },
    []
  );

  const addFiles = (files: FileList | File[]) => {
    Array.from(files)
      .filter((f) => f.type.startsWith("image/"))
      .forEach((file) => {
        const url = URL.createObjectURL(file);
        const id = ++imgIdSeq;
        const item: ImgItem = {
          id, file, previewUrl: url, width: 0, height: 0, loadError: false,
          outUrl: null, outSize: null, outName: "", outWidth: 0, outHeight: 0, convertError: false,
        };
        setItems((p) => [...p, item]);
        const img = new Image();
        img.onload = () =>
          setItems((p) => p.map((x) => (x.id === id ? { ...x, width: img.naturalWidth, height: img.naturalHeight } : x)));
        img.onerror = () =>
          setItems((p) => p.map((x) => (x.id === id ? { ...x, loadError: true } : x)));
        img.src = url;
      });
  };

  const convertOne = (item: ImgItem) => {
    const img = new Image();
    img.onload = () => {
      try {
        const targetW = width > 0 && width !== img.naturalWidth ? width : img.naturalWidth;
        const scale = targetW / img.naturalWidth;
        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("no-2d");
        if (format === "image/jpeg") {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              setItems((p) => p.map((x) => (x.id === item.id ? { ...x, convertError: true } : x)));
              return;
            }
            const outUrl = URL.createObjectURL(blob);
            const outW = canvas.width;
            const outH = canvas.height;
            setItems((p) =>
              p.map((x) => {
                if (x.id !== item.id) return x;
                if (x.outUrl) URL.revokeObjectURL(x.outUrl);
                return { ...x, outUrl, outSize: blob.size, outName: `${baseName(item.file.name)}.${EXT[format]}`, outWidth: outW, outHeight: outH, convertError: false };
              })
            );
          },
          format,
          quality
        );
      } catch {
        setItems((p) => p.map((x) => (x.id === item.id ? { ...x, convertError: true } : x)));
      }
    };
    img.onerror = () =>
      setItems((p) => p.map((x) => (x.id === item.id ? { ...x, convertError: true } : x)));
    img.src = item.previewUrl;
  };

  const clearAll = () => {
    items.forEach((it) => {
      URL.revokeObjectURL(it.previewUrl);
      if (it.outUrl) URL.revokeObjectURL(it.outUrl);
    });
    setItems([]);
  };

  const removeItem = (item: ImgItem) => {
    URL.revokeObjectURL(item.previewUrl);
    if (item.outUrl) URL.revokeObjectURL(item.outUrl);
    setItems((p) => p.filter((x) => x.id !== item.id));
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles(e.dataTransfer.files); }}
        onClick={() => inputRef.current?.click()}
        className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center text-sm ${
          dragOver
            ? "border-sky-500 bg-sky-50 dark:bg-sky-950"
            : "border-slate-300 bg-white/60 dark:border-slate-600 dark:bg-white/5"
        }`}
      >
        <div className="font-medium">{t("ここにファイルをドロップ、またはクリックして選択")}</div>
        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("対応形式はブラウザが読み込めるものに限ります")}</div>
        <input ref={inputRef} type="file" accept="image/*" multiple className="hidden"
          onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">
          {t("出力形式")}
          <select value={format} onChange={(e) => setFormat(e.target.value as ImgFormat)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">
            <option value="image/png">PNG</option>
            <option value="image/jpeg">JPEG</option>
            <option value="image/webp">WebP</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">
          {t("幅（px、0で元のサイズ）")}
          <input type="number" min={0} value={width} onChange={(e) => setWidth(Math.max(0, parseInt(e.target.value) || 0))}
            className="w-32 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" />
        </label>
        {format !== "image/png" && (
          <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">
            {t("品質")} {Math.round(quality * 100)}%
            <input type="range" min={10} max={100} value={Math.round(quality * 100)}
              onChange={(e) => setQuality(parseInt(e.target.value) / 100)} />
          </label>
        )}
        {items.length > 0 && (
          <div className="flex gap-2">
            <button type="button" onClick={() => items.forEach(convertOne)}
              className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-500">
              {t("すべて変換")}
            </button>
            <button type="button" onClick={clearAll}
              className="rounded-lg bg-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-slate-600">
              {t("クリア")}
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3">
        {items.map((it) => (
          <div key={it.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-black/10 bg-white/70 p-3 dark:border-white/10 dark:bg-white/5">
            <img src={it.previewUrl} alt={it.file.name} className="h-16 w-16 rounded object-cover" />
            <div className="min-w-0 flex-1 text-sm">
              <div className="truncate font-medium">{it.file.name}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {it.width > 0 ? `${it.width}×${it.height} · ` : ""}{t("変換前")} {fmtSize(it.file.size)}
                {it.outSize !== null && (
                  <>
                    {" "}· {t("変換後")} {it.outWidth > 0 ? `${it.outWidth}×${it.outHeight} · ` : ""}{fmtSize(it.outSize)}
                    {it.file.size > 0 && (
                      <span className={it.outSize < it.file.size ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}>
                        {" "}({it.outSize < it.file.size ? "−" : "+"}{Math.abs(Math.round((1 - it.outSize / it.file.size) * 100))}%)
                      </span>
                    )}
                  </>
                )}
              </div>
              {it.loadError && <div className="text-xs text-rose-500">{t("読み込みに失敗しました")}</div>}
              {it.convertError && <div className="text-xs text-rose-500">{t("変換に失敗しました")}</div>}
            </div>
            <button type="button" onClick={() => convertOne(it)}
              className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-500">
              {t("変換")}
            </button>
            {it.outUrl && (
              <button type="button" onClick={() => download(it.outUrl!, it.outName)}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500">
                {t("ダウンロード")}
              </button>
            )}
            <button type="button" onClick={() => removeItem(it)}
              className="rounded-lg bg-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-slate-600">
              {t("削除")}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- 音声 ---------------- */

function AudioTab() {
  const [fileName, setFileName] = useState("");
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [error, setError] = useState(false);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [outUrl, setOutUrl] = useState<string | null>(null);
  const [outSize, setOutSize] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const outUrlRef = useRef<string | null>(null);
  outUrlRef.current = outUrl;

  useEffect(() => () => { if (outUrlRef.current) URL.revokeObjectURL(outUrlRef.current); }, []);

  const load = async (file: File) => {
    setFileName(file.name);
    setDecoding(true);
    setError(false);
    setBuffer(null);
    if (outUrl) { URL.revokeObjectURL(outUrl); setOutUrl(null); setOutSize(null); }
    try {
      const buf = await decodeFile(file);
      setBuffer(buf);
      setTrimStart(0);
      setTrimEnd(Math.floor(buf.duration * 100) / 100);
    } catch {
      setError(true);
    } finally {
      setDecoding(false);
    }
  };

  const exportWav = () => {
    if (!buffer) return;
    const end = trimEnd > trimStart ? trimEnd : buffer.duration;
    const blob = audioBufferToWav(buffer, trimStart, end);
    if (outUrl) URL.revokeObjectURL(outUrl);
    setOutUrl(URL.createObjectURL(blob));
    setOutSize(blob.size);
  };

  const numCls =
    "w-28 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100";

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) void load(f); }}
        onClick={() => inputRef.current?.click()}
        className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center text-sm ${
          dragOver
            ? "border-sky-500 bg-sky-50 dark:bg-sky-950"
            : "border-slate-300 bg-white/60 dark:border-slate-600 dark:bg-white/5"
        }`}
      >
        <div className="font-medium">{fileName || t("ここにファイルをドロップ、またはクリックして選択")}</div>
        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("対応形式はブラウザが読み込めるものに限ります")}</div>
        <input ref={inputRef} type="file" accept="audio/*" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ""; }} />
      </div>

      {decoding && <p className="text-sm text-slate-500 dark:text-slate-400">{t("デコード中…")}</p>}
      {error && <p className="text-sm text-rose-500">{t("デコードに失敗しました。ブラウザが対応していない形式の可能性があります。")}</p>}

      {buffer && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-4 text-sm">
            <span>{t("長さ")}: {buffer.duration.toFixed(2)}{t("秒")}</span>
            <span>{t("チャンネル")}: {buffer.numberOfChannels}</span>
            <span>{t("サンプルレート")}: {buffer.sampleRate} Hz</span>
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">
              {t("開始（秒）")}
              <input type="number" min={0} step={0.1} value={trimStart} className={numCls}
                onChange={(e) => setTrimStart(Math.max(0, parseFloat(e.target.value) || 0))} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">
              {t("終了（秒）")}
              <input type="number" min={0} step={0.1} value={trimEnd} className={numCls}
                onChange={(e) => setTrimEnd(Math.max(0, parseFloat(e.target.value) || 0))} />
            </label>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {t("書き出し範囲")}: {trimStart.toFixed(2)}{t("秒")} 〜 {(trimEnd > trimStart ? trimEnd : buffer.duration).toFixed(2)}{t("秒")}
              {trimEnd <= trimStart && <>（{t("終了が開始以下のため末尾まで")}）</>}
            </span>
            <button type="button" onClick={exportWav}
              className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-500">
              {t("WAVで書き出す")}
            </button>
            {outUrl && (
              <button type="button" onClick={() => download(outUrl, `${baseName(fileName)}.wav`)}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500">
                {t("ダウンロード")}{outSize !== null ? ` (${fmtSize(outSize)})` : ""}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- 動画 ---------------- */

function VideoTab() {
  const [file, setFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ duration: number; w: number; h: number } | null>(null);
  const [atTime, setAtTime] = useState(0);
  const [frameFormat, setFrameFormat] = useState<ImgFormat>("image/png");
  const [frameUrl, setFrameUrl] = useState<string | null>(null);
  const [frameName, setFrameName] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState(false);
  const [audioOutUrl, setAudioOutUrl] = useState<string | null>(null);
  const [audioOutSize, setAudioOutSize] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const urlsRef = useRef<{ video: string | null; frame: string | null; audio: string | null }>({
    video: null, frame: null, audio: null,
  });
  urlsRef.current = { video: videoUrl, frame: frameUrl, audio: audioOutUrl };

  useEffect(
    () => () => {
      const u = urlsRef.current;
      if (u.video) URL.revokeObjectURL(u.video);
      if (u.frame) URL.revokeObjectURL(u.frame);
      if (u.audio) URL.revokeObjectURL(u.audio);
    },
    []
  );

  const load = (f: File) => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    if (frameUrl) { URL.revokeObjectURL(frameUrl); setFrameUrl(null); }
    if (audioOutUrl) { URL.revokeObjectURL(audioOutUrl); setAudioOutUrl(null); setAudioOutSize(null); }
    setFile(f);
    setMeta(null);
    setAtTime(0);
    setExtractError(false);
    setVideoUrl(URL.createObjectURL(f));
  };

  const captureFrame = () => {
    const video = videoRef.current;
    if (!video || !file) return;
    const doCapture = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(video, 0, 0);
        canvas.toBlob((blob) => {
          if (!blob) return;
          if (frameUrl) URL.revokeObjectURL(frameUrl);
          setFrameUrl(URL.createObjectURL(blob));
          setFrameName(`${baseName(file.name)}-${atTime.toFixed(1)}s.${EXT[frameFormat]}`);
        }, frameFormat, 0.92);
      } catch {
        /* frame not drawable yet */
      }
    };
    if (Math.abs(video.currentTime - atTime) < 0.05) {
      doCapture();
    } else {
      const onSeeked = () => {
        video.removeEventListener("seeked", onSeeked);
        doCapture();
      };
      video.addEventListener("seeked", onSeeked);
      video.currentTime = Math.min(atTime, Math.max(0, (meta?.duration ?? atTime) - 0.05));
    }
  };

  const extractAudio = async () => {
    if (!file) return;
    setExtracting(true);
    setExtractError(false);
    try {
      const buf = await decodeFile(file);
      const blob = audioBufferToWav(buf, 0, buf.duration);
      if (audioOutUrl) URL.revokeObjectURL(audioOutUrl);
      setAudioOutUrl(URL.createObjectURL(blob));
      setAudioOutSize(blob.size);
    } catch {
      setExtractError(true);
    } finally {
      setExtracting(false);
    }
  };

  const numCls =
    "w-28 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100";

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) load(f); }}
        onClick={() => inputRef.current?.click()}
        className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center text-sm ${
          dragOver
            ? "border-sky-500 bg-sky-50 dark:bg-sky-950"
            : "border-slate-300 bg-white/60 dark:border-slate-600 dark:bg-white/5"
        }`}
      >
        <div className="font-medium">{file ? file.name : t("ここにファイルをドロップ、またはクリックして選択")}</div>
        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("対応形式はブラウザが読み込めるものに限ります")}</div>
        <input ref={inputRef} type="file" accept="video/*" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f); e.target.value = ""; }} />
      </div>

      {videoUrl && (
        <div className="flex flex-col gap-4">
          <video ref={videoRef} src={videoUrl} controls className="max-h-64 w-full rounded-xl bg-black"
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              setMeta({ duration: v.duration, w: v.videoWidth, h: v.videoHeight });
            }} />
          {meta && (
            <div className="flex flex-wrap gap-4 text-sm">
              <span>{t("長さ")}: {meta.duration.toFixed(2)}{t("秒")}</span>
              <span>{t("解像度")}: {meta.w}×{meta.h}</span>
              {file && <span>{fmtSize(file.size)}</span>}
            </div>
          )}
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">
              {t("切り出す時刻（秒）")}
              <input type="number" min={0} step={0.1} value={atTime} className={numCls}
                onChange={(e) => setAtTime(Math.max(0, parseFloat(e.target.value) || 0))} />
            </label>
            <button type="button"
              onClick={() => { const v = videoRef.current; if (v) setAtTime(Math.floor(v.currentTime * 10) / 10); }}
              className="rounded-lg bg-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-slate-600">
              {t("再生中の位置を使う")}
            </button>
            <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">
              {t("出力形式")}
              <select value={frameFormat} onChange={(e) => setFrameFormat(e.target.value as ImgFormat)}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">
                <option value="image/png">PNG</option>
                <option value="image/jpeg">JPEG</option>
              </select>
            </label>
            <button type="button" onClick={captureFrame}
              className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-500">
              {t("フレームを切り出す")}
            </button>
            {frameUrl && (
              <button type="button" onClick={() => download(frameUrl, frameName)}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500">
                {t("ダウンロード")}
              </button>
            )}
          </div>
          {frameUrl && <img src={frameUrl} alt={frameName} className="max-h-48 rounded-xl object-contain" />}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void extractAudio()} disabled={extracting}
              className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50">
              {extracting ? t("デコード中…") : t("音声だけをWAVで取り出す")}
            </button>
            {audioOutUrl && file && (
              <button type="button" onClick={() => download(audioOutUrl, `${baseName(file.name)}.wav`)}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500">
                {t("ダウンロード")}{audioOutSize !== null ? ` (${fmtSize(audioOutSize)})` : ""}
              </button>
            )}
          </div>
          {extractError && (
            <p className="text-sm text-rose-500">{t("音声の取り出しに失敗しました。この動画の音声はブラウザでデコードできませんでした。")}</p>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- ルート ---------------- */

export default function MediaConvertApp() {
  const [tab, setTab] = useLocal<Tab>("webos.mediaconvert.tab", "image");
  const tabs: { id: Tab; label: string }[] = [
    { id: "image", label: t("画像") },
    { id: "audio", label: t("音声") },
    { id: "video", label: t("動画") },
  ];
  return (
    <div className="h-full overflow-y-auto bg-slate-50 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto flex max-w-3xl flex-col gap-4 p-5">
        <header>
          <h1 className="text-xl font-bold">{<I18nText jp={"メディア変換スタジオ"} />}</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {t("ブラウザ標準機能だけで画像・音声・動画を変換します。ファイルは外部に送信されません。")}
          </p>
        </header>
        <div className="flex gap-2">
          {tabs.map((tb) => (
            <button key={tb.id} type="button" onClick={() => setTab(tb.id)}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium ${
                tab === tb.id
                  ? "bg-sky-600 text-white"
                  : "bg-slate-200 text-slate-700 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              }`}>
              {tb.label}
            </button>
          ))}
        </div>
        {tab === "image" && <ImagesTab />}
        {tab === "audio" && <AudioTab />}
        {tab === "video" && <VideoTab />}
      </div>
    </div>
  );
}
