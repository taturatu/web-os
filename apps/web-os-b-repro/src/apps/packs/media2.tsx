import { useEffect, useRef, useState } from "react";
import { BTN, BTN2, H, IN, LBL, ROOT } from "./shared";
import { postNotification } from "../../lib/notify";
import { saveBlob } from "../../lib/download";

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
  useEffect(
    () => () => {
      itemsRef.current.forEach((i) => URL.revokeObjectURL(i.url));
    },
    [],
  );
  return { items, load };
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
  const { items, load } = useObjectUrls();
  const [idx, setIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState(true);
  const [rot, setRot] = useState(0);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const current = items[idx];
  const open = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    e.target.value = "";
    if (!files || files.length === 0) return;
    load(files);
    setIdx(0);
    setZoom(1);
    setRot(0);
    setFit(true);
    setNatural(null);
  };
  const go = (d: number) => {
    if (items.length === 0) return;
    setIdx((i) => (i + d + items.length) % items.length);
    setZoom(1);
    setRot(0);
    setNatural(null);
  };

  return (
    <div className={ROOT}>
      <div className={H}>🖼️ 画像ビューア</div>
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN} onClick={() => inputRef.current?.click()}>
          画像を開く（複数可）
        </button>
        <input ref={inputRef} type="file" accept="image/*" multiple className="hidden" onChange={open} />
        {items.length > 0 && (
          <span className="text-sm text-slate-300">
            {idx + 1} / {items.length}
          </span>
        )}
      </div>
      {!current ? (
        <p className="text-sm text-slate-400">画像ファイルを選ぶとここに表示されます。</p>
      ) : (
        <>
          <div className="flex min-h-40 flex-1 items-center justify-center overflow-auto rounded bg-slate-950/70 p-2">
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
                transform: `scale(${fit ? 1 : zoom}) rotate(${rot}deg)`,
                transformOrigin: "center",
              }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <button className={BTN2} onClick={() => go(-1)} disabled={items.length < 2}>
              ◀ 前
            </button>
            <button className={BTN2} onClick={() => go(1)} disabled={items.length < 2}>
              次 ▶
            </button>
            <button
              className={BTN2}
              onClick={() => {
                setFit(false);
                setZoom((z) => Math.min(8, +(z * 1.25).toFixed(2)));
              }}
            >
              拡大
            </button>
            <button
              className={BTN2}
              onClick={() => {
                setFit(false);
                setZoom((z) => Math.max(0.1, +(z / 1.25).toFixed(2)));
              }}
            >
              縮小
            </button>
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
              aria-label="ズーム"
            />
            <span className="text-xs text-slate-400">{fit ? "フィット" : `${Math.round(zoom * 100)}%`}</span>
            <button className={BTN2} onClick={() => setRot((r) => (r + 90) % 360)}>
              ⟳ 90°回転
            </button>
            <button
              className={BTN2}
              onClick={() => {
                setFit((f) => !f);
                setZoom(1);
              }}
            >
              {fit ? "実寸表示" : "フィット表示"}
            </button>
          </div>
          <p className="text-xs text-slate-400">
            {current.name} / {fmtSize(current.size)}
            {natural ? ` / ${natural.w} × ${natural.h} px` : ""}
          </p>
          {items.length > 1 && (
            <div className="flex flex-wrap gap-1">
              {items.map((it, i) => (
                <button
                  key={it.url}
                  className={`max-w-40 truncate rounded px-2 py-1 text-xs ${
                    i === idx ? "bg-sky-700 text-white" : "bg-slate-800 text-slate-300"
                  }`}
                  onClick={() => {
                    setIdx(i);
                    setZoom(1);
                    setRot(0);
                    setNatural(null);
                  }}
                >
                  {it.name}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ================= 動画プレイヤー ================= */

export function VideoPlayerApp() {
  const { items, load } = useObjectUrls();
  const [idx, setIdx] = useState(0);
  const [rate, setRate] = useState(1);
  const [meta, setMeta] = useState<{ w: number; h: number; dur: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const current = items[idx];
  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = rate;
  }, [rate, idx]);

  const open = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    e.target.value = "";
    if (!files || files.length === 0) return;
    load(files);
    setIdx(0);
    setMeta(null);
    setError(null);
  };

  const pip = async () => {
    const v = videoRef.current;
    if (!v) return;
    try {
      const anyDoc = document as unknown as { pictureInPictureEnabled?: boolean };
      if (!anyDoc.pictureInPictureEnabled) {
        setError("このブラウザはピクチャーインピクチャーに対応していません");
        return;
      }
      await v.requestPictureInPicture();
      setError(null);
    } catch (err) {
      setError(`PiP を開始できませんでした: ${errMsg(err)}`);
    }
  };

  return (
    <div className={ROOT}>
      <div className={H}>🎬 動画プレイヤー</div>
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN} onClick={() => inputRef.current?.click()}>
          動画を開く（複数可）
        </button>
        <input ref={inputRef} type="file" accept="video/*" multiple className="hidden" onChange={open} />
      </div>
      {error && <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {!current ? (
        <p className="text-sm text-slate-400">動画ファイルを選ぶとプレイリストになります。</p>
      ) : (
        <>
          <video
            key={current.url}
            ref={videoRef}
            src={current.url}
            controls
            className="max-h-[50vh] w-full rounded bg-black"
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              v.playbackRate = rate;
              setMeta({ w: v.videoWidth, h: v.videoHeight, dur: v.duration });
            }}
            onError={() => setError("この動画は再生できませんでした（形式が未対応の可能性があります）")}
          />
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label className={LBL}>
              再生速度
              <select className={IN} value={rate} onChange={(e) => setRate(Number(e.target.value))}>
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => (
                  <option key={r} value={r}>
                    {r}倍
                  </option>
                ))}
              </select>
            </label>
            <button className={BTN2} onClick={() => void pip()}>
              PiP（小窓再生）
            </button>
            {meta && (
              <span className="text-xs text-slate-400">
                {meta.w} × {meta.h} / 長さ {fmtDur(meta.dur)} / {fmtSize(current.size)}
              </span>
            )}
          </div>
          <div className="flex flex-col gap-1">
            {items.map((it, i) => (
              <button
                key={it.url}
                className={`truncate rounded px-2 py-1.5 text-left text-sm ${
                  i === idx ? "bg-sky-900/60 text-white" : "bg-slate-800/60 text-slate-300"
                }`}
                onClick={() => {
                  setIdx(i);
                  setMeta(null);
                  setError(null);
                }}
              >
                {i === idx ? "▶ " : ""}
                {it.name} <span className="text-xs text-slate-400">{fmtSize(it.size)}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ================= オーディオプレイヤー ================= */

export function AudioPlayerApp() {
  const { items, load } = useObjectUrls();
  const [idx, setIdx] = useState(0);
  const [rate, setRate] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const current = items[idx];
  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate, idx]);

  const open = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    e.target.value = "";
    if (!files || files.length === 0) return;
    load(files);
    setIdx(0);
    setError(null);
  };

  return (
    <div className={ROOT}>
      <div className={H}>🎵 オーディオプレイヤー</div>
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN} onClick={() => inputRef.current?.click()}>
          音声を開く（複数可）
        </button>
        <input ref={inputRef} type="file" accept="audio/*" multiple className="hidden" onChange={open} />
      </div>
      {error && <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {!current ? (
        <p className="text-sm text-slate-400">音声ファイルを選ぶとプレイリストになります。</p>
      ) : (
        <>
          <div className={`rounded px-3 py-2 text-sm ${playing ? "bg-sky-900/60" : "bg-slate-800/60"}`}>
            {playing ? "▶ 再生中: " : "現在のトラック: "}
            <b>{current.name}</b> <span className="text-xs text-slate-400">{fmtSize(current.size)}</span>
          </div>
          <audio
            key={current.url}
            ref={audioRef}
            src={current.url}
            controls
            className="w-full"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => {
              setPlaying(false);
              if (idx + 1 < items.length) setIdx(idx + 1);
            }}
            onLoadedMetadata={(e) => {
              e.currentTarget.playbackRate = rate;
            }}
            onError={() => setError("この音声は再生できませんでした（形式が未対応の可能性があります）")}
          />
          <label className={`${LBL} max-w-40`}>
            再生速度
            <select className={IN} value={rate} onChange={(e) => setRate(Number(e.target.value))}>
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => (
                <option key={r} value={r}>
                  {r}倍
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-col gap-1">
            {items.map((it, i) => (
              <button
                key={it.url}
                className={`truncate rounded px-2 py-1.5 text-left text-sm ${
                  i === idx
                    ? playing
                      ? "bg-sky-700 font-semibold text-white"
                      : "bg-sky-900/60 text-white"
                    : "bg-slate-800/60 text-slate-300"
                }`}
                onClick={() => {
                  setIdx(i);
                  setError(null);
                }}
              >
                {i === idx && playing ? "▶ " : ""}
                {it.name} <span className="text-xs text-slate-400">{fmtSize(it.size)}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ================= PDFビューア ================= */

export function PdfViewApp() {
  const [file, setFile] = useState<MediaItem | null>(null);
  const urlRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  const open = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    const url = URL.createObjectURL(f);
    urlRef.current = url;
    setFile({ name: f.name, size: f.size, url });
  };

  return (
    <div className={ROOT}>
      <div className={H}>📄 PDFビューア</div>
      <p className="text-xs text-slate-400">
        表示にはブラウザ内蔵の PDF ビューアを使います。表示できない環境では「新しいタブで開く」をお試しください。
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN} onClick={() => inputRef.current?.click()}>
          PDF を開く
        </button>
        <input ref={inputRef} type="file" accept=".pdf,application/pdf" className="hidden" onChange={open} />
        {file && (
          <>
            <span className="text-sm text-slate-300">
              {file.name}（{fmtSize(file.size)}）
            </span>
            <a className={BTN2} href={file.url} target="_blank" rel="noreferrer">
              新しいタブで開く
            </a>
          </>
        )}
      </div>
      {!file ? (
        <p className="text-sm text-slate-400">PDF ファイルを選ぶとここに表示されます。</p>
      ) : (
        <object data={file.url} type="application/pdf" className="min-h-96 w-full flex-1 rounded bg-slate-900">
          <p className="p-3 text-sm text-slate-300">
            このブラウザでは PDF を埋め込み表示できません。「新しいタブで開く」をお使いください。
          </p>
        </object>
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

export function QrScanApp() {
  const supported = typeof window !== "undefined" && "BarcodeDetector" in window;
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const imgRef = useRef<HTMLInputElement>(null);

  const stopCamera = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setScanning(false);
  };

  useEffect(() => stopCamera, []);

  const addResult = (value: string) => {
    setResult(value);
    setHistory((h) => (h[0] === value ? h : [value, ...h].slice(0, 30)));
  };

  const startCamera = async () => {
    setError(null);
    try {
      const Ctor = (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector;
      const detector = new Ctor({ formats: ["qr_code"] });
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      video.srcObject = stream;
      await video.play();
      setScanning(true);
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
        setError("カメラの使用が許可されませんでした。ブラウザの設定でカメラを許可してください。");
      } else if (name === "NotFoundError" || name === "OverconstrainedError") {
        setError("使えるカメラが見つかりませんでした。");
      } else {
        setError(`カメラを起動できませんでした: ${errMsg(e)}`);
      }
      stopCamera();
    }
  };

  const fromImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setError(null);
    try {
      const Ctor = (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector;
      const detector = new Ctor({ formats: ["qr_code"] });
      const bitmap = await createImageBitmap(f);
      try {
        const codes = await detector.detect(bitmap);
        const hit = codes.find((c) => c.rawValue);
        if (hit?.rawValue) {
          addResult(hit.rawValue);
        } else {
          setError("画像から QR コードが見つかりませんでした。");
        }
      } finally {
        bitmap.close();
      }
    } catch (err) {
      setError(`画像の読み取りに失敗しました: ${errMsg(err)}`);
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      window.setTimeout(() => setCopied((c) => (c === text ? null : c)), 1500);
    } catch {
      setError("クリップボードへのコピーに失敗しました");
    }
  };

  if (!supported) {
    return (
      <div className={ROOT}>
        <div className={H}>📷 QRリーダー</div>
        <div className="rounded bg-red-900/60 px-4 py-3 text-base font-semibold text-red-100">
          このブラウザは QR コード読み取り（BarcodeDetector API）に対応していません。
        </div>
        <p className="text-sm text-slate-300">
          対応ブラウザ（Android の Chrome など）で開くと、カメラと画像の両方から QR コードを読み取れます。この環境ではカメラも起動しません。
        </p>
      </div>
    );
  }

  return (
    <div className={ROOT}>
      <div className={H}>📷 QRリーダー</div>
      {error && <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      <div className="relative overflow-hidden rounded bg-black">
        <video ref={videoRef} playsInline muted className="max-h-[45vh] w-full" />
        {!scanning && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-400">
            カメラは停止中です
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {scanning ? (
          <button className="rounded bg-red-700 px-3 py-1.5 text-sm text-white" onClick={stopCamera}>
            カメラを止める
          </button>
        ) : (
          <button className={BTN} onClick={() => void startCamera()}>
            カメラで読み取る
          </button>
        )}
        <button className={BTN2} onClick={() => imgRef.current?.click()}>
          画像から読み取る
        </button>
        <input ref={imgRef} type="file" accept="image/*" className="hidden" onChange={(e) => void fromImage(e)} />
      </div>
      {result && (
        <div className="flex flex-col gap-1 rounded bg-emerald-900/50 px-3 py-2">
          <span className="text-xs text-emerald-300">読み取り結果</span>
          <span className="break-all text-sm text-emerald-50">{result}</span>
          <div>
            <button className={BTN2} onClick={() => void copy(result)}>
              {copied === result ? "コピーしました ✓" : "コピー"}
            </button>
          </div>
        </div>
      )}
      {history.length > 0 && (
        <div className="flex flex-col gap-1">
          <div className="text-sm font-semibold">履歴</div>
          {history.map((h, i) => (
            <div key={`${h}-${i}`} className="flex items-center gap-2 rounded bg-slate-800/60 px-2 py-1.5 text-sm">
              <span className="min-w-0 flex-1 break-all">{h}</span>
              <button className={BTN2} onClick={() => void copy(h)}>
                {copied === h ? "✓" : "コピー"}
              </button>
            </div>
          ))}
          <button className={BTN2} onClick={() => setHistory([])}>
            履歴を消す
          </button>
        </div>
      )}
    </div>
  );
}

/* ================= 画面レコーダー ================= */

export function ScreenRecApp() {
  const supported =
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices &&
    typeof navigator.mediaDevices.getDisplayMedia === "function" &&
    typeof MediaRecorder !== "undefined";
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [withMic, setWithMic] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamsRef = useRef<MediaStream[]>([]);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const previewRef = useRef<string | null>(null);

  const cleanupStreams = () => {
    streamsRef.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    streamsRef.current = [];
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(
    () => () => {
      cleanupStreams();
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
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

  const start = async () => {
    setError(null);
    setMicNote(null);
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      streamsRef.current = [display];
      const tracks: MediaStreamTrack[] = [...display.getVideoTracks()];
      if (withMic) {
        try {
          const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
          streamsRef.current.push(mic);
          tracks.push(...mic.getAudioTracks());
          setMicNote("マイク音声も一緒に録音しています");
        } catch {
          setMicNote("マイクを取得できなかったため、映像のみで録画しています");
        }
      }
      const combined = new MediaStream(tracks);
      chunksRef.current = [];
      const rec = new MediaRecorder(combined, { mimeType: "video/webm" });
      recorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        cleanupStreams();
        setRecording(false);
        const blob = new Blob(chunksRef.current, { type: "video/webm" });
        if (previewRef.current) URL.revokeObjectURL(previewRef.current);
        const url = URL.createObjectURL(blob);
        previewRef.current = url;
        setPreviewUrl(url);
        postNotification("画面レコーダー", "録画が完了しました", `WebM ${fmtSize(blob.size)}`);
      };
      display.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
      });
      rec.start(500);
      setRecording(true);
      setElapsed(0);
      const t0 = Date.now();
      timerRef.current = window.setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 500);
    } catch (e) {
      cleanupStreams();
      if (e instanceof DOMException && e.name === "NotAllowedError") {
        setError("画面共有がキャンセルされたか、許可されませんでした。");
      } else {
        setError(`録画を開始できませんでした: ${errMsg(e)}`);
      }
    }
  };

  const stop = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
  };

  const downloadPreview = () => {
    if (!previewUrl) return;
    fetch(previewUrl)
      .then((r) => r.blob())
      .then((blob) => saveBlob(blob, `screen-rec-${new Date().toISOString().replace(/[:.]/g, "-")}.webm`))
      .catch((e) => setError(`ダウンロードに失敗しました: ${errMsg(e)}`));
  };

  if (!supported) {
    return (
      <div className={ROOT}>
        <div className={H}>⏺️ 画面レコーダー</div>
        <div className="rounded bg-red-900/60 px-4 py-3 text-base font-semibold text-red-100">
          このブラウザは画面録画（getDisplayMedia / MediaRecorder）に対応していません。
        </div>
      </div>
    );
  }

  return (
    <div className={ROOT}>
      <div className={H}>⏺️ 画面レコーダー</div>
      <p className="text-sm text-slate-300">
        画面（またはウィンドウ／タブ）を WebM 動画として録画します。録画データはこの端末の中だけで処理されます。
      </p>
      {error && <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {micNote && <div className="rounded bg-slate-800 px-3 py-2 text-sm text-slate-200">{micNote}</div>}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={withMic}
          disabled={recording}
          onChange={(e) => setWithMic(e.target.checked)}
          className="h-4 w-4 accent-sky-500"
        />
        マイク音声も一緒に録音する
      </label>
      <div className="flex flex-wrap items-center gap-2">
        {recording ? (
          <>
            <span className="text-sm font-semibold text-red-300">● 録画中 {fmtDur(elapsed)}</span>
            <button className="rounded bg-red-700 px-3 py-1.5 text-sm text-white" onClick={stop}>
              停止
            </button>
          </>
        ) : (
          <button className={BTN} onClick={() => void start()}>
            録画を開始
          </button>
        )}
      </div>
      {previewUrl && !recording && (
        <div className="flex flex-col gap-2">
          <div className="text-sm font-semibold">プレビュー</div>
          <video src={previewUrl} controls className="max-h-[45vh] w-full rounded bg-black" />
          <div>
            <button className={BTN} onClick={downloadPreview}>
              WebM をダウンロード
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
