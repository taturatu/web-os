import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";

import { t } from "../lib/i18n";
import "./i18n/VideoEditorApp";
import { I18nText } from "../components/I18nText";

/**
 * Short-video timeline editor — Wave 5 (2026-12-13).
 *
 * Loads video files, trims each clip (start/end), concatenates clips on
 * one canvas (letterboxed to a common output size), burns in telops
 * (text overlays with their own time window / position / size / colour),
 * applies a global playback speed (0.5/1/1.5/2x), optionally mixes a BGM
 * audio file, previews the exact edit on the canvas, and exports the
 * result as WebM via canvas.captureStream + MediaRecorder. Everything
 * runs locally in the browser; failures (unsupported codec, no
 * MediaRecorder, undecodable file) surface a visible reason instead of
 * failing silently.
 */

type Clip = {
  id: string;
  name: string;
  url: string;
  duration: number;
  width: number;
  height: number;
  trimStart: number;
  trimEnd: number;
  thumb: string | null;
};

type TelopPos = "top" | "middle" | "bottom";

type Telop = {
  id: string;
  text: string;
  start: number;
  end: number;
  pos: TelopPos;
  /** Font size as a fraction of the output height (0.04–0.2). */
  size: number;
  color: string;
};

type Settings = { speed: number; bgmVolume: number; telops: Telop[]; loop: boolean };

const LS_KEY = "webos.videoeditor.settings.v1";
const SPEEDS = [0.5, 1, 1.5, 2];

let uidCounter = 0;
function uid(): string {
  uidCounter += 1;
  return `${Date.now().toString(36)}-${uidCounter}`;
}

function fmt(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0.0";
  return sec.toFixed(1);
}

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Settings>;
      return {
        speed: typeof parsed.speed === "number" && SPEEDS.includes(parsed.speed) ? parsed.speed : 1,
        bgmVolume: typeof parsed.bgmVolume === "number" ? Math.min(1, Math.max(0, parsed.bgmVolume)) : 0.7,
        telops: Array.isArray(parsed.telops) ? (parsed.telops as Telop[]) : [],
        loop: parsed.loop === true,
      };
    }
  } catch {
    /* corrupted settings — fall back to defaults */
  }
  return { speed: 1, bgmVolume: 0.7, telops: [], loop: false };
}

/** Read duration / dimensions of a video file, rejecting with a reason. */
function probeVideo(url: string): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    const cleanup = () => {
      v.removeAttribute("src");
      v.load();
    };
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("timeout"));
    }, 15000);
    v.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      reject(new Error("decode"));
    };
    v.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const out = { duration: v.duration, width: v.videoWidth, height: v.videoHeight };
      cleanup();
      if (!Number.isFinite(out.duration) || out.duration <= 0 || out.width === 0) {
        reject(new Error("decode"));
        return;
      }
      resolve(out);
    };
    v.src = url;
  });
}

/** Grab a thumbnail frame (JPEG data URL) from a video file. */
function grabThumb(url: string, duration: number): Promise<string | null> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.preload = "auto";
    v.muted = true;
    v.playsInline = true;
    const done = (val: string | null) => {
      v.removeAttribute("src");
      v.load();
      resolve(val);
    };
    const timer = window.setTimeout(() => done(null), 8000);
    v.onerror = () => {
      window.clearTimeout(timer);
      done(null);
    };
    v.onloadeddata = () => {
      try {
        v.currentTime = Math.min(0.5, duration / 2);
      } catch {
        window.clearTimeout(timer);
        done(null);
      }
    };
    v.onseeked = () => {
      window.clearTimeout(timer);
      try {
        const c = document.createElement("canvas");
        const scale = 160 / Math.max(1, v.videoWidth);
        c.width = 160;
        c.height = Math.max(1, Math.round(v.videoHeight * scale));
        const ctx = c.getContext("2d");
        if (!ctx) {
          done(null);
          return;
        }
        ctx.drawImage(v, 0, 0, c.width, c.height);
        done(c.toDataURL("image/jpeg", 0.7));
      } catch {
        done(null);
      }
    };
    v.src = url;
  });
}

export default function VideoEditorApp() {
  const [clips, setClips] = useState<Clip[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [initial] = useState<Settings>(loadSettings);
  const [speed, setSpeed] = useState<number>(initial.speed);
  const [bgmVolume, setBgmVolume] = useState<number>(initial.bgmVolume);
  const [telops, setTelops] = useState<Telop[]>(initial.telops);
  const [loop, setLoop] = useState<boolean>(initial.loop);
  const [bgmName, setBgmName] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [playhead, setPlayhead] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultSize, setResultSize] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const bgmRef = useRef<HTMLInputElement>(null);
  const stopFlagRef = useRef(false);
  const loopRef = useRef(initial.loop);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaSrcRef = useRef<MediaElementAudioSourceNode | null>(null);
  const bgmBufferRef = useRef<AudioBuffer | null>(null);
  const bgmSourcesRef = useRef<AudioBufferSourceNode[]>([]);

  const selected = clips.find((c) => c.id === selectedId) ?? null;

  const outSize = useMemo(() => {
    let w = 640;
    let h = 360;
    for (const c of clips) {
      w = Math.max(w, c.width);
      h = Math.max(h, c.height);
    }
    const scale = Math.min(1, 1280 / w, 720 / h);
    return {
      width: Math.max(2, Math.round((w * scale) / 2) * 2),
      height: Math.max(2, Math.round((h * scale) / 2) * 2),
    };
  }, [clips]);

  const clipLen = useCallback((c: Clip) => Math.max(0, c.trimEnd - c.trimStart) / speed, [speed]);
  const totalDuration = useMemo(() => clips.reduce((s, c) => s + clipLen(c), 0), [clips, clipLen]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({ speed, bgmVolume, telops, loop } satisfies Settings));
    } catch {
      /* storage full/unavailable — settings just won't persist */
    }
  }, [speed, bgmVolume, telops, loop]);

  useEffect(() => {
    return () => {
      stopFlagRef.current = true;
      // Duplicated clips share one object URL — revoke each URL once.
      [...new Set(clips.map((c) => c.url))].forEach((u) => URL.revokeObjectURL(u));
      if (resultUrl) URL.revokeObjectURL(resultUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ensureAudio = useCallback((): AudioContext | null => {
    try {
      if (!audioCtxRef.current) {
        const AC: typeof AudioContext | undefined = window.AudioContext;
        if (!AC) return null;
        audioCtxRef.current = new AC();
      }
      if (audioCtxRef.current.state === "suspended") void audioCtxRef.current.resume();
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const addFiles = async (files: FileList | null) => {
    if (!files) return;
    setError(null);
    for (const file of Array.from(files)) {
      const url = URL.createObjectURL(file);
      try {
        const meta = await probeVideo(url);
        const thumb = await grabThumb(url, meta.duration);
        const clip: Clip = {
          id: uid(),
          name: file.name,
          url,
          duration: meta.duration,
          width: meta.width,
          height: meta.height,
          trimStart: 0,
          trimEnd: meta.duration,
          thumb,
        };
        setClips((prev) => [...prev, clip]);
        setSelectedId((prev) => prev ?? clip.id);
      } catch {
        URL.revokeObjectURL(url);
        setError(t("読み込めない動画がありました（対応していないコーデックの可能性があります）: {name}", { name: file.name }));
      }
    }
  };

  const addBgm = async (file: File | null) => {
    if (!file) return;
    setError(null);
    const ctx = ensureAudio();
    if (!ctx) {
      setError(t("この環境では音声を処理できません（Web Audio 非対応）"));
      return;
    }
    try {
      const buf = await ctx.decodeAudioData(await file.arrayBuffer());
      bgmBufferRef.current = buf;
      setBgmName(file.name);
    } catch {
      setError(t("BGMファイルを読み込めませんでした（対応していない音声形式の可能性があります）"));
    }
  };

  const updateClip = (id: string, patch: Partial<Clip>) =>
    setClips((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  const moveClip = (id: string, dir: -1 | 1) =>
    setClips((prev) => {
      const i = prev.findIndex((c) => c.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(i, 1);
      next.splice(j, 0, item);
      return next;
    });

  const removeClip = (id: string) => {
    setClips((prev) => {
      const target = prev.find((c) => c.id === id);
      // Only revoke when no surviving (duplicated) clip shares the URL.
      if (target && !prev.some((c) => c.id !== id && c.url === target.url)) URL.revokeObjectURL(target.url);
      return prev.filter((c) => c.id !== id);
    });
    setSelectedId((prev) => (prev === id ? null : prev));
  };

  /** Insert a copy of a clip right after it (same source URL, own trim). */
  const duplicateClip = (id: string) => {
    const newId = uid();
    setClips((prev) => {
      const i = prev.findIndex((c) => c.id === id);
      if (i < 0) return prev;
      const next = [...prev];
      next.splice(i + 1, 0, { ...prev[i], id: newId });
      return next;
    });
    setSelectedId(newId);
  };

  const drawFrame = useCallback(
    (ctx2d: CanvasRenderingContext2D, video: HTMLVideoElement, globalTime: number) => {
      const { width: W, height: H } = outSize;
      ctx2d.fillStyle = "#000000";
      ctx2d.fillRect(0, 0, W, H);
      if (video.videoWidth > 0) {
        const scale = Math.min(W / video.videoWidth, H / video.videoHeight);
        const dw = video.videoWidth * scale;
        const dh = video.videoHeight * scale;
        ctx2d.drawImage(video, (W - dw) / 2, (H - dh) / 2, dw, dh);
      }
      for (const tp of telops) {
        if (globalTime < tp.start || globalTime > tp.end || !tp.text) continue;
        const fontPx = Math.max(10, Math.round(H * tp.size));
        ctx2d.font = `bold ${fontPx}px sans-serif`;
        ctx2d.textAlign = "center";
        ctx2d.textBaseline = "middle";
        const y = tp.pos === "top" ? H * 0.1 : tp.pos === "middle" ? H * 0.5 : H * 0.9;
        ctx2d.lineWidth = Math.max(2, fontPx / 8);
        ctx2d.strokeStyle = "rgba(0,0,0,0.75)";
        ctx2d.strokeText(tp.text, W / 2, y);
        ctx2d.fillStyle = tp.color;
        ctx2d.fillText(tp.text, W / 2, y);
      }
    },
    [outSize, telops],
  );

  /**
   * Shared playback engine for preview and export. Plays the clips in
   * order on the canvas (trim + speed applied) and reports progress.
   * Resolves true when it ran to the end, false when stopped early.
   */
  const runEngine = useCallback(
    async (onTick: (globalTime: number) => void, startAt = 0): Promise<boolean> => {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      if (!canvas || !video || clips.length === 0) return false;
      canvas.width = outSize.width;
      canvas.height = outSize.height;
      const ctx2d = canvas.getContext("2d");
      if (!ctx2d) return false;
      stopFlagRef.current = false;
      let offset = 0;
      for (const clip of clips) {
        if (stopFlagRef.current) return false;
        const len = clipLen(clip);
        // Seek support: skip clips that end at or before the start point.
        if (offset + len <= startAt + 0.001) {
          offset += len;
          continue;
        }
        const intoClip = Math.max(0, startAt - offset);
        video.src = clip.url;
        video.playbackRate = speed;
        await new Promise<void>((resolve) => {
          const onMeta = () => {
            video.removeEventListener("loadedmetadata", onMeta);
            resolve();
          };
          video.addEventListener("loadedmetadata", onMeta);
        });
        if (stopFlagRef.current) return false;
        video.currentTime = clip.trimStart + intoClip * speed;
        await new Promise<void>((resolve) => {
          const onSeek = () => {
            video.removeEventListener("seeked", onSeek);
            resolve();
          };
          video.addEventListener("seeked", onSeek);
        });
        video.playbackRate = speed;
        try {
          await video.play();
        } catch {
          return false;
        }
        const finished = await new Promise<boolean>((resolve) => {
          const tick = () => {
            if (stopFlagRef.current) {
              resolve(false);
              return;
            }
            const gt = offset + Math.max(0, (video.currentTime - clip.trimStart) / speed);
            drawFrame(ctx2d, video, gt);
            onTick(gt);
            if (video.currentTime >= clip.trimEnd - 0.03 || video.ended) {
              resolve(true);
              return;
            }
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
        video.pause();
        offset += len;
        if (!finished) return false;
      }
      return true;
    },
    [clips, clipLen, drawFrame, outSize, speed],
  );

  const stopBgm = useCallback(() => {
    for (const src of bgmSourcesRef.current) {
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
    }
    bgmSourcesRef.current = [];
  }, []);

  const startBgm = useCallback(
    (ctx: AudioContext, dest: AudioNode) => {
      const buf = bgmBufferRef.current;
      if (!buf) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = bgmVolume;
      src.connect(gain);
      gain.connect(dest);
      src.start(0);
      bgmSourcesRef.current.push(src);
    },
    [bgmVolume],
  );

  const stopPlayback = () => {
    stopFlagRef.current = true;
    videoRef.current?.pause();
    stopBgm();
    setPlaying(false);
  };

  const preview = async (startAt = 0) => {
    if (playing) {
      stopPlayback();
      return;
    }
    setError(null);
    setResultUrl(null);
    const ctx = ensureAudio();
    // Route the preview video's audio through Web Audio so the BGM can
    // be mixed in; if Web Audio is unavailable the video plays muted
    // video-only and we say so instead of pretending.
    if (ctx && videoRef.current && !mediaSrcRef.current) {
      try {
        mediaSrcRef.current = ctx.createMediaElementSource(videoRef.current);
        mediaSrcRef.current.connect(ctx.destination);
      } catch {
        mediaSrcRef.current = null;
      }
    }
    if (ctx) startBgm(ctx, ctx.destination);
    setPlaying(true);
    let ok = await runEngine((gt) => setPlayhead(gt), startAt);
    // Loop preview: restart from the beginning until the user stops.
    // (BGM sources already loop, so they simply keep playing.)
    while (ok && loopRef.current && !stopFlagRef.current) {
      setPlayhead(0);
      ok = await runEngine((gt) => setPlayhead(gt), 0);
    }
    stopBgm();
    setPlaying(false);
    if (!ok && !stopFlagRef.current) setError(t("プレビュー再生を開始できませんでした"));
  };

  const exportWebm = async () => {
    setError(null);
    if (typeof MediaRecorder === "undefined") {
      setError(t("このブラウザは MediaRecorder に対応していないため書き出せません"));
      return;
    }
    const mime = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((m) =>
      MediaRecorder.isTypeSupported(m),
    );
    if (!mime) {
      setError(t("このブラウザは WebM の録画に対応していないため書き出せません"));
      return;
    }
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const ctx = ensureAudio();
    if (!ctx) {
      setError(t("この環境では音声を処理できません（Web Audio 非対応）"));
      return;
    }
    // Build the export audio graph once: video element -> stream dest.
    let streamDest: MediaStreamAudioDestinationNode;
    try {
      streamDest = ctx.createMediaStreamDestination();
      if (!mediaSrcRef.current) {
        mediaSrcRef.current = ctx.createMediaElementSource(video);
        mediaSrcRef.current.connect(ctx.destination);
      }
      mediaSrcRef.current.connect(streamDest);
    } catch {
      setError(t("音声トラックの準備に失敗したため書き出せません"));
      return;
    }
    startBgm(ctx, streamDest);
    if (bgmBufferRef.current) startBgm(ctx, ctx.destination);

    const stream = canvas.captureStream(30);
    for (const track of streamDest.stream.getAudioTracks()) stream.addTrack(track);
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5_000_000 });
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });

    setExporting(true);
    setProgress(0);
    setResultUrl(null);
    recorder.start(250);
    const ok = await runEngine((gt) => {
      setPlayhead(gt);
      setProgress(totalDuration > 0 ? Math.min(100, (gt / totalDuration) * 100) : 0);
    });
    stopBgm();
    try {
      recorder.stop();
    } catch {
      /* already stopped */
    }
    await stopped;
    setExporting(false);
    try {
      mediaSrcRef.current?.disconnect(streamDest);
    } catch {
      /* not connected */
    }
    if (!ok) {
      setError(t("書き出しを中止しました"));
      return;
    }
    const blob = new Blob(chunks, { type: "video/webm" });
    if (blob.size === 0) {
      setError(t("書き出しに失敗しました（録画データが空でした）"));
      return;
    }
    setResultUrl(URL.createObjectURL(blob));
    setResultSize(blob.size);
    setProgress(100);
  };

  const addTelop = () => {
    const start = Math.max(0, playhead);
    setTelops((prev) => [
      ...prev,
      {
        id: uid(),
        text: t("テロップ"),
        start: Math.round(start * 10) / 10,
        end: Math.round((start + 3) * 10) / 10,
        pos: "bottom",
        size: 0.08,
        color: "#ffffff",
      },
    ]);
  };

  const updateTelop = (id: string, patch: Partial<Telop>) =>
    setTelops((prev) => prev.map((tp) => (tp.id === id ? { ...tp, ...patch } : tp)));

  const btnCls =
    "rounded-lg bg-indigo-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-600 disabled:cursor-not-allowed disabled:opacity-40";
  const subBtnCls =
    "rounded-lg border border-slate-300 px-2.5 py-1 text-sm hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-600 dark:hover:bg-white/10";
  const cardCls = "rounded-xl border border-black/10 bg-white/70 p-3 dark:border-white/10 dark:bg-white/5";
  const inputCls =
    "w-20 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-sm dark:border-slate-600 dark:bg-slate-800";

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto bg-slate-50 p-4 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      <header>
        <h1 className="text-lg font-bold">{<I18nText jp={"ショート動画編集"} />}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t("動画をつないで、トリム・テロップ・速度・BGMを付けて WebM で書き出します。処理はすべてこの端末の中で行います。")}
        </p>
      </header>

      {error && (
        <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btnCls} onClick={() => fileRef.current?.click()}>
          {t("動画ファイルを追加")}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="video/*"
          multiple
          className="hidden"
          onChange={(e) => {
            void addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <button type="button" className={subBtnCls} onClick={() => bgmRef.current?.click()}>
          {t("BGMを追加")}
        </button>
        <input
          ref={bgmRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            void addBgm(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
        {bgmName && <span className="text-sm text-slate-500 dark:text-slate-400">BGM: {bgmName}</span>}
        {bgmName && (
          <label className="flex items-center gap-1 text-sm">
            {t("BGM音量")}
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={bgmVolume}
              onChange={(e) => setBgmVolume(Number(e.target.value))}
            />
          </label>
        )}
        <label className="flex items-center gap-1 text-sm">
          {t("再生速度")}
          <select
            className="rounded border border-slate-300 bg-white px-1.5 py-0.5 dark:border-slate-600 dark:bg-slate-800"
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
          >
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s}x
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className={cardCls}>
        <canvas ref={canvasRef} width={outSize.width} height={outSize.height} className="mx-auto w-full max-w-xl rounded bg-black" />
        <video ref={videoRef} className="hidden" playsInline crossOrigin="anonymous" />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" className={btnCls} disabled={clips.length === 0 || exporting} onClick={() => void preview()}>
            {playing ? t("停止") : t("プレビュー再生")}
          </button>
          <button type="button" className={btnCls} disabled={clips.length === 0 || playing || exporting} onClick={() => void exportWebm()}>
            {t("WebMで書き出し")}
          </button>
          <span className="text-sm text-slate-500 dark:text-slate-400">
            {t("合計")}: {fmt(totalDuration)} {t("秒")} / {outSize.width}×{outSize.height}
          </span>
          <span className="text-sm tabular-nums text-slate-500 dark:text-slate-400">
            {t("現在位置")}: {fmt(playhead)} / {fmt(totalDuration)} {t("秒")}
          </span>
          <label className="flex items-center gap-1 text-sm">
            <input
              type="checkbox"
              checked={loop}
              onChange={(e) => {
                setLoop(e.target.checked);
                loopRef.current = e.target.checked;
              }}
            />
            {t("ループ再生")}
          </label>
          {exporting && (
            <span className="flex min-w-40 flex-1 items-center gap-2">
              <span className="h-2 flex-1 overflow-hidden rounded bg-slate-200 dark:bg-slate-700">
                <span className="block h-full bg-indigo-500" style={{ width: `${progress}%` }} />
              </span>
              <span className="text-sm">{Math.floor(progress)}%</span>
            </span>
          )}
        </div>
        {exporting && (
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("書き出しは実時間で録画するため、動画の長さだけ時間がかかります。")}</p>
        )}
        {resultUrl && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <a href={resultUrl} download="webos-video.webm" className={btnCls}>
              {t("書き出した動画をダウンロード")} ({(resultSize / 1024 / 1024).toFixed(2)} MB)
            </a>
            <video src={resultUrl} controls className="max-h-40 rounded" />
          </div>
        )}
        {/* Timeline blocks */}
        {clips.length > 0 && (
          <div className="relative mt-3 flex h-9 w-full overflow-hidden rounded bg-slate-200 dark:bg-slate-800">
            {clips.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedId(c.id)}
                className={`h-full truncate border-r border-white/40 px-1 text-xs text-white ${c.id === selectedId ? "bg-indigo-500" : "bg-slate-400"}`}
                style={{ width: `${totalDuration > 0 ? (clipLen(c) / totalDuration) * 100 : 0}%` }}
                title={c.name}
              >
                {c.name}
              </button>
            ))}
            <span
              className="pointer-events-none absolute top-0 h-full w-0.5 bg-red-500"
              style={{ left: `${totalDuration > 0 ? (playhead / totalDuration) * 100 : 0}%` }}
            />
          </div>
        )}
        {clips.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label className="flex min-w-40 flex-1 items-center gap-2 text-sm">
              {t("再生位置")}
              <input
                type="range"
                min={0}
                max={Math.max(0, totalDuration)}
                step={0.1}
                value={Math.min(playhead, totalDuration)}
                disabled={playing || exporting}
                onChange={(e) => setPlayhead(Number(e.target.value))}
                className="flex-1"
              />
              <span className="tabular-nums">{fmt(playhead)}</span>
            </label>
            <button
              type="button"
              className={subBtnCls}
              disabled={playing || exporting || totalDuration <= 0}
              onClick={() => void preview(playhead)}
            >
              {t("ここから再生")}
            </button>
          </div>
        )}
      </div>

      <section className={cardCls}>
        <h2 className="mb-2 font-semibold">{t("クリップ一覧")}</h2>
        {clips.length === 0 && (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("クリップがまだありません。動画ファイルを追加してください。")}</p>
        )}
        <div className="flex flex-col gap-2">
          {clips.map((c) => (
            <div
              key={c.id}
              className={`flex flex-wrap items-center gap-2 rounded-lg border p-2 ${c.id === selectedId ? "border-indigo-400" : "border-slate-200 dark:border-slate-700"}`}
            >
              {c.thumb ? (
                <img src={c.thumb} alt={c.name} className="h-10 w-16 rounded object-cover" />
              ) : (
                <span className="flex h-10 w-16 items-center justify-center rounded bg-slate-300 text-xs dark:bg-slate-700"><LucideGlyph name="play" size={14} /></span>
              )}
              <button type="button" className="min-w-0 flex-1 truncate text-left text-sm font-medium" onClick={() => setSelectedId(c.id)}>
                {c.name}
                <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">
                  {c.width}×{c.height} / {fmt(c.duration)} {t("秒")}
                </span>
              </button>
              <button type="button" className={subBtnCls} onClick={() => moveClip(c.id, -1)}>
                <LucideGlyph name="chevron-up" size={13} />
              </button>
              <button type="button" className={subBtnCls} onClick={() => moveClip(c.id, 1)}>
                <LucideGlyph name="chevron-down" size={13} />
              </button>
              <button type="button" className={subBtnCls} onClick={() => duplicateClip(c.id)}>
                {t("複製")}
              </button>
              <button type="button" className={subBtnCls} onClick={() => removeClip(c.id)}>
                {t("削除")}
              </button>
            </div>
          ))}
        </div>
        {selected && (
          <div className="mt-3 flex flex-col gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
            <span className="text-sm font-medium">
              {t("トリム")}: {selected.name}
            </span>
            <label className="flex flex-wrap items-center gap-2 text-sm">
              {t("開始（秒）")}
              <input
                type="range"
                min={0}
                max={selected.duration}
                step={0.1}
                value={selected.trimStart}
                onChange={(e) => updateClip(selected.id, { trimStart: Math.min(Number(e.target.value), selected.trimEnd) })}
                className="flex-1"
              />
              <input
                type="number"
                className={inputCls}
                min={0}
                max={selected.duration}
                step={0.1}
                value={selected.trimStart}
                onChange={(e) => updateClip(selected.id, { trimStart: Math.max(0, Math.min(Number(e.target.value) || 0, selected.trimEnd)) })}
              />
            </label>
            <label className="flex flex-wrap items-center gap-2 text-sm">
              {t("終了（秒）")}
              <input
                type="range"
                min={0}
                max={selected.duration}
                step={0.1}
                value={selected.trimEnd}
                onChange={(e) => updateClip(selected.id, { trimEnd: Math.max(Number(e.target.value), selected.trimStart) })}
                className="flex-1"
              />
              <input
                type="number"
                className={inputCls}
                min={0}
                max={selected.duration}
                step={0.1}
                value={selected.trimEnd}
                onChange={(e) => updateClip(selected.id, { trimEnd: Math.min(selected.duration, Math.max(Number(e.target.value) || 0, selected.trimStart)) })}
              />
            </label>
            <span className="text-sm text-slate-500 dark:text-slate-400">
              {t("使用する長さ")}: {fmt(clipLen(selected))} {t("秒")}
            </span>
          </div>
        )}
      </section>

      <section className={cardCls}>
        <div className="mb-2 flex items-center gap-2">
          <h2 className="font-semibold">{t("テロップ")}</h2>
          <button type="button" className={subBtnCls} disabled={clips.length === 0} onClick={addTelop}>
            {t("テロップを追加")}
          </button>
        </div>
        {telops.length === 0 && (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("テロップはまだありません。")}</p>
        )}
        <div className="flex flex-col gap-2">
          {telops.map((tp) => (
            <div key={tp.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2 dark:border-slate-700">
              <input
                type="text"
                value={tp.text}
                onChange={(e) => updateTelop(tp.id, { text: e.target.value })}
                className="min-w-32 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-800"
              />
              <label className="flex items-center gap-1 text-sm">
                {t("開始（秒）")}
                <input type="number" className={inputCls} min={0} step={0.1} value={tp.start} onChange={(e) => updateTelop(tp.id, { start: Math.max(0, Number(e.target.value) || 0) })} />
              </label>
              <label className="flex items-center gap-1 text-sm">
                {t("終了（秒）")}
                <input type="number" className={inputCls} min={0} step={0.1} value={tp.end} onChange={(e) => updateTelop(tp.id, { end: Math.max(tp.start, Number(e.target.value) || 0) })} />
              </label>
              <select
                value={tp.pos}
                onChange={(e) => updateTelop(tp.id, { pos: e.target.value as TelopPos })}
                className="rounded border border-slate-300 bg-white px-1.5 py-1 text-sm dark:border-slate-600 dark:bg-slate-800"
              >
                <option value="top">{t("上")}</option>
                <option value="middle">{t("中央")}</option>
                <option value="bottom">{t("下")}</option>
              </select>
              <label className="flex items-center gap-1 text-sm">
                {t("サイズ")}
                <input type="range" min={0.04} max={0.2} step={0.01} value={tp.size} onChange={(e) => updateTelop(tp.id, { size: Number(e.target.value) })} />
              </label>
              <input type="color" value={tp.color} onChange={(e) => updateTelop(tp.id, { color: e.target.value })} className="h-8 w-10" />
              <button type="button" className={subBtnCls} onClick={() => setTelops((prev) => prev.filter((x) => x.id !== tp.id))}>
                {t("削除")}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
