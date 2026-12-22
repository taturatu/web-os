import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { newFileId, vfsPut } from "../lib/vfs";
import { usePhoneLayout } from "../lib/phoneLayout";
import { useChromebookMode } from "../lib/chromebookMode";

import { t } from "../lib/i18n";
import "./i18n/CameraApp";
import { I18nText } from "../components/I18nText";
/**
 * Camera (1.1, 2026-11-26): front/back switching (facingMode), live
 * resolution readout, and shots can be saved into the virtual file
 * system (仮想ファイル, 写真フォルダ) in addition to downloading.
 * Where getUserMedia is unavailable the app says so, as before.
 *
 * 1.4 (B06 renovation): self-timer (3s/10s with countdown), burst
 * mode, mirror toggle, live filters (mono / sepia / invert) applied
 * to captures, a rule-of-thirds grid overlay, digital zoom that
 * crops captures, capture resolution choice, a lightbox viewer,
 * per-shot delete + delete-all with a counter, and persisted
 * settings (webos.camera.settings.v1). Toolbar became a rounded
 * control bar under a framed preview.
 *
 * Cycle-3 additions: capture aspect ratio (16:9 / 4:3 / 1:1 center
 * crop, persisted), a cancel button for the self-timer countdown,
 * and lightbox prev/next navigation with keyboard support
 * (Esc / arrow keys) plus a position counter.
 */

type Facing = "user" | "environment";
type FilterId = "none" | "mono" | "sepia" | "invert";
type QualityId = "sd" | "hd" | "fhd";
type AspectId = "free" | "16:9" | "4:3" | "1:1";

interface Shot {
  src: string;
  ts: number;
}

interface CamSettings {
  mirror: boolean;
  filter: FilterId;
  timerSec: number;
  burst: boolean;
  grid: boolean;
  quality: QualityId;
  aspect: AspectId;
}

const SET_KEY = "webos.camera.settings.v1";
const FILTER_CSS: Record<FilterId, string> = {
  none: "none",
  mono: "grayscale(1)",
  sepia: "sepia(0.8)",
  invert: "invert(1)",
};
const QUALITY: Record<QualityId, { w: number; h: number }> = {
  sd: { w: 640, h: 480 },
  hd: { w: 1280, h: 720 },
  fhd: { w: 1920, h: 1080 },
};
const ASPECT_RATIO: Record<Exclude<AspectId, "free">, number> = {
  "16:9": 16 / 9,
  "4:3": 4 / 3,
  "1:1": 1,
};

function loadSettings(): CamSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(SET_KEY) || "{}") as Partial<CamSettings>;
    return {
      mirror: !!raw.mirror,
      filter: (["none", "mono", "sepia", "invert"] as FilterId[]).includes(raw.filter as FilterId) ? (raw.filter as FilterId) : "none",
      timerSec: [0, 3, 10].includes(raw.timerSec ?? 0) ? (raw.timerSec as number) : 0,
      burst: !!raw.burst,
      grid: !!raw.grid,
      quality: (["sd", "hd", "fhd"] as QualityId[]).includes(raw.quality as QualityId) ? (raw.quality as QualityId) : "hd",
      aspect: (["free", "16:9", "4:3", "1:1"] as AspectId[]).includes(raw.aspect as AspectId) ? (raw.aspect as AspectId) : "free",
    };
  } catch {
    return { mirror: false, filter: "none", timerSec: 0, burst: false, grid: false, quality: "hd", aspect: "free" };
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result ?? "");
      resolve(s.slice(s.indexOf(",") + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export default function CameraApp() {
  const phone = usePhoneLayout();
  const cb = useChromebookMode();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timersRef = useRef<number[]>([]);
  const [state, setState] = useState<"idle" | "on" | "denied" | "unsupported">("idle");
  const [message, setMessage] = useState("");
  const [shots, setShots] = useState<Shot[]>([]);
  const [facing, setFacing] = useState<Facing>("user");
  const [resolution, setResolution] = useState("");
  const [saveMsg, setSaveMsg] = useState("");
  const [settings, setSettings] = useState<CamSettings>(loadSettings);
  const [zoom, setZoom] = useState(1);
  const [countdown, setCountdown] = useState(0);
  const [flash, setFlash] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);

  useEffect(() => {
    try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
  }, [settings]);
  const upd = (patch: Partial<CamSettings>) => setSettings((s) => ({ ...s, ...patch }));

  const startWith = async (mode: Facing, quality: QualityId = settings.quality) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setState("unsupported");
      setMessage(t("このブラウザ/環境ではカメラAPI（getUserMedia）が使えません。HTTPS + Chrome で開いてください。"));
      return;
    }
    try {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      const q = QUALITY[quality];
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode, width: { ideal: q.w }, height: { ideal: q.h } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        const v = videoRef.current;
        setResolution(v.videoWidth ? `${v.videoWidth} × ${v.videoHeight}` : "");
      }
      setState("on");
      setMessage("");
    } catch (e) {
      setState("denied");
      setMessage(
        t("カメラを開始できませんでした: {msg}。ブラウザの許可設定を確認してください。", { "msg": e instanceof Error ? e.message : String(e) }),
      );
    }
  };

  const start = () => void startWith(facing);

  const flip = () => {
    const next: Facing = facing === "user" ? "environment" : "user";
    setFacing(next);
    if (state === "on") void startWith(next);
  };

  const changeQuality = (q: QualityId) => {
    upd({ quality: q });
    if (state === "on") void startWith(facing, q);
  };

  const stop = () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setState("idle");
    setResolution("");
  };

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    timersRef.current.forEach((id) => window.clearTimeout(id));
  }, []);

  const captureOnce = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    // Digital zoom crops the center of the frame.
    let sw = vw / zoom;
    let sh = vh / zoom;
    // Aspect ratio crops the zoomed frame further, still centered.
    if (settings.aspect !== "free") {
      const target = ASPECT_RATIO[settings.aspect];
      if (sw / sh > target) sw = sh * target;
      else sh = sw / target;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(sw);
    canvas.height = Math.round(sh);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.filter = FILTER_CSS[settings.filter];
    if (settings.mirror) {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
    setShots((s) => [{ src: canvas.toDataURL("image/png"), ts: Date.now() }, ...s].slice(0, 24));
    setSaveMsg("");
    setFlash(true);
    window.setTimeout(() => setFlash(false), 180);
  };

  const shoot = () => {
    if (countdown > 0) return;
    const run = () => {
      captureOnce();
      if (settings.burst) {
        timersRef.current.push(window.setTimeout(captureOnce, 450));
        timersRef.current.push(window.setTimeout(captureOnce, 900));
      }
    };
    if (settings.timerSec > 0) {
      setCountdown(settings.timerSec);
      for (let s = settings.timerSec - 1; s >= 1; s--) {
        timersRef.current.push(window.setTimeout(() => setCountdown(s), (settings.timerSec - s) * 1000));
      }
      timersRef.current.push(window.setTimeout(() => { setCountdown(0); run(); }, settings.timerSec * 1000));
    } else {
      run();
    }
  };

  // Cancel a pending self-timer countdown (and any queued burst shots).
  const cancelTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setCountdown(0);
  };

  // Lightbox keyboard navigation: Esc closes, arrows move between shots.
  useEffect(() => {
    if (lightbox === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightbox(null);
      else if (e.key === "ArrowLeft") setLightbox((i) => (i === null ? i : Math.max(0, i - 1)));
      else if (e.key === "ArrowRight") setLightbox((i) => (i === null ? i : Math.min(shots.length - 1, i + 1)));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox, shots.length]);

  const saveToVfs = async (dataUrl: string, index: number) => {
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const base64 = await blobToBase64(blob);
      const stamp = new Date();
      const name = `photo-${stamp.getFullYear()}${String(stamp.getMonth() + 1).padStart(2, "0")}${String(stamp.getDate()).padStart(2, "0")}-${String(stamp.getHours()).padStart(2, "0")}${String(stamp.getMinutes()).padStart(2, "0")}${String(stamp.getSeconds()).padStart(2, "0")}-${index + 1}.png`;
      await vfsPut({
        id: newFileId(),
        name,
        folder: t("写真"),
        content: base64,
        encoding: "base64",
        mime: "image/png",
        updatedAt: Date.now(),
      });
      setSaveMsg(t("「仮想ファイル」の写真フォルダに {name} を保存しました", { "name": name }));
    } catch {
      setSaveMsg(t("仮想ファイルへの保存に失敗しました"));
    }
  };

  const toggleBtn = (on: boolean, label: string, onClick: () => void) => (
    <button
      className={
        cb
          ? `rounded-full px-3 py-1.5 text-xs ring-1 ${on ? "bg-white font-semibold text-black ring-white" : "bg-white/10 text-white ring-white/30 hover:bg-white/20"}`
          : `rounded-full px-3 py-1.5 text-xs ${on ? "bg-sky-600 font-semibold" : "bg-white/10 hover:bg-white/20"}`
      }
      onClick={onClick}
    >
      {label}</button>
  );
  const cbSelect = cb
    ? "rounded-full bg-white/10 px-2.5 py-1 text-xs text-white ring-1 ring-white/30 outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
    : "rounded-lg bg-slate-100 dark:bg-slate-800 px-1.5 py-1 text-xs text-slate-800 dark:text-slate-100 outline-none focus-visible:ring-2 focus-visible:ring-sky-500";
  const cbLabel = cb ? "flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300" : "flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400";

  return (
    <div className={cb ? "flex h-full flex-col bg-black text-white" : "flex h-full flex-col bg-slate-950 text-slate-800 dark:text-slate-100"}>
      <div className={cb ? "relative m-2 min-h-0 flex-1 overflow-hidden rounded-3xl bg-black ring-1 ring-white/20" : "relative m-2 min-h-0 flex-1 overflow-hidden rounded-2xl bg-black ring-1 ring-white/10"}>
        <video
          ref={videoRef}
          className="h-full w-full object-contain"
          style={{
            transform: `scaleX(${settings.mirror ? -1 : 1}) scale(${zoom})`,
            filter: FILTER_CSS[settings.filter],
          }}
          playsInline
          muted
        />
        {state === "on" && settings.grid && (
          <div className="pointer-events-none absolute inset-0">
            <div className="absolute inset-y-0 left-1/3 w-px bg-white/40" />
            <div className="absolute inset-y-0 left-2/3 w-px bg-white/40" />
            <div className="absolute inset-x-0 top-1/3 h-px bg-white/40" />
            <div className="absolute inset-x-0 top-2/3 h-px bg-white/40" />
          </div>
        )}
        {flash && <div className="pointer-events-none absolute inset-0 bg-white/80" />}
        {countdown > 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="rounded-full bg-black/60 px-8 py-4 text-6xl font-bold">{countdown}</span>
          </div>
        )}
        {state !== "on" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <LucideGlyph name="camera" size={48} />
            <p className={cb ? "max-w-md text-sm text-slate-600 dark:text-slate-300" : "max-w-md text-sm text-slate-500 dark:text-slate-400"}>
              {message || t("「カメラを開始」を押すとプレビューが出ます。映像はこの端末内だけで処理され、送信されません。")}
            </p>
            <button className={cb ? "rounded-full bg-[#1a73e8] px-6 py-2.5 font-medium text-white shadow-lg hover:bg-[#1765cc]" : "rounded-full bg-sky-600 px-5 py-2 font-medium hover:bg-sky-500"} onClick={start}>
              {t("カメラを開始")}</button>
          </div>
        )}
        {state === "on" && resolution && (
          <span className={cb ? "absolute right-3 top-3 rounded-full bg-black/60 px-3 py-1 font-mono text-xs text-white ring-1 ring-white/25" : "absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 font-mono text-xs text-slate-700 dark:text-slate-200"}>
            {resolution}{t("・")}{facing === "user" ? t("前面") : t("背面")}
          </span>
        )}
      </div>

      {state === "on" && (
        <>
          <div className="flex flex-wrap items-center gap-1.5 px-3 pb-1">
            <label className={cbLabel}>
              {t("タイマー")}
              <select
                value={settings.timerSec}
                onChange={(e) => upd({ timerSec: Number(e.target.value) })}
                className={cbSelect}
              >
                <option value={0}>{t("オフ")}</option>
                <option value={3}>{t("3秒")}</option>
                <option value={10}>{t("10秒")}</option>
              </select>
            </label>
            {toggleBtn(settings.burst, t("連写（3枚）"), () => upd({ burst: !settings.burst }))}
            {toggleBtn(settings.mirror, t("ミラー反転"), () => upd({ mirror: !settings.mirror }))}
            {toggleBtn(settings.grid, t("グリッド線"), () => upd({ grid: !settings.grid }))}
            <label className={cbLabel}>
              {t("フィルター")}
              <select
                value={settings.filter}
                onChange={(e) => upd({ filter: e.target.value as FilterId })}
                className={cbSelect}
              >
                <option value="none">{t("なし")}</option>
                <option value="mono">{t("モノクロ")}</option>
                <option value="sepia">{t("セピア")}</option>
                <option value="invert">{t("色反転")}</option>
              </select>
            </label>
            <label className={cbLabel}>
              {t("解像度")}
              <select
                value={settings.quality}
                onChange={(e) => changeQuality(e.target.value as QualityId)}
                className={cbSelect}
              >
                <option value="sd">{t("SD（640×480）")}</option>
                <option value="hd">{t("HD（1280×720）")}</option>
                <option value="fhd">{t("FHD（1920×1080）")}</option>
              </select>
            </label>
            <label className={cbLabel}>
              {t("アスペクト比")}
              <select
                value={settings.aspect}
                onChange={(e) => upd({ aspect: e.target.value as AspectId })}
                className={cbSelect}
              >
                <option value="free">{t("フリー")}</option>
                <option value="16:9">16:9</option>
                <option value="4:3">4:3</option>
                <option value="1:1">1:1</option>
              </select>
            </label>
            <label className={cbLabel}>
              {t("ズーム")}
              <input type="range" min={1} max={3} step={0.1} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-20" />
              <span className="w-8 font-mono">{zoom.toFixed(1)}x</span>
            </label>
          </div>
          <div className="flex items-center gap-2 px-3 py-2">
            <button className={cb ? "flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-white text-2xl text-black shadow-[0_0_0_4px_black,0_0_0_6px_white] hover:bg-slate-200 disabled:opacity-50" : "rounded-full bg-white px-5 py-2 font-medium text-black hover:bg-slate-200 disabled:opacity-50"} onClick={shoot} disabled={countdown > 0}>
              {<I18nText jp={"撮影"} />}</button>
            <button className={cb ? "rounded-full bg-white/10 px-4 py-2 text-sm text-white ring-1 ring-white/30 hover:bg-white/20" : "rounded-full bg-white/10 px-4 py-2 text-sm hover:bg-white/20"} onClick={flip}>
              <span className="inline-flex items-center gap-1"><LucideGlyph name="refresh-cw" size={13} /> {facing === "user" ? t("背面に切替") : t("前面に切替")}</span>
            </button>
            {countdown > 0 && (
              <button className={cb ? "rounded-full bg-red-500/80 px-4 py-2 text-sm text-white hover:bg-red-500" : "rounded-full bg-red-600/80 px-4 py-2 text-sm hover:bg-red-500"} onClick={cancelTimers}>
                {t("タイマーをキャンセル")}</button>
            )}
            <button className={cb ? "rounded-full bg-white/10 px-4 py-2 text-sm text-white ring-1 ring-white/30 hover:bg-white/20" : "rounded-full bg-white/10 px-4 py-2 text-sm hover:bg-white/20"} onClick={stop}>
              {t("停止")}</button>
            <span className={cb ? "ml-auto text-xs text-slate-500 dark:text-slate-400" : "ml-auto text-xs text-slate-500"}>{t("撮影 {count} 枚", { "count": shots.length })}</span>
          </div>
        </>
      )}
      {saveMsg && <p className={cb ? "border-t border-white/15 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200" : "border-t border-white/10 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300"}>{saveMsg}</p>}
      {shots.length > 0 && (
        <div className={cb ? "border-t border-white/15 bg-black" : "border-t border-white/10"}>
          <div className="flex items-center gap-2 px-3 pt-2">
            <span className={cb ? "text-xs font-semibold text-white" : "text-xs font-semibold text-slate-600 dark:text-slate-300"}>{t("撮影した写真")}</span>
            <button className={cb ? "ml-auto rounded-full bg-white/10 px-3 py-1 text-xs text-white ring-1 ring-white/30 hover:bg-white/20" : "ml-auto rounded-full bg-red-900/70 px-3 py-1 text-xs hover:bg-red-800"} onClick={() => setShots([])}>
              {t("すべて削除")}</button>
          </div>
          <div className="flex gap-2 overflow-x-auto p-2">
            {shots.map((s, i) => (
              <div key={s.ts + "-" + i} className="flex shrink-0 flex-col items-center gap-1">
                <button onClick={() => setLightbox(i)} title={t("クリックで拡大")}>
                  <img src={s.src} alt={t("撮影 {num}", { "num": i + 1 })} className={cb ? "h-16 w-auto rounded-xl ring-1 ring-white/25" : "h-16 w-auto rounded-lg"} />
                </button>
                <span className={cb ? "text-xs text-slate-500 dark:text-slate-400" : "text-xs text-slate-500"}>
                  {new Date(s.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                </span>
                <div className="flex gap-1">
                  <a href={s.src} download={`webos-photo-${i + 1}.png`} className={cb ? "rounded-full bg-white/10 inline-flex min-h-10 items-center px-2.5 py-2 text-xs focus-visible:ring-2 text-white ring-1 ring-white/30 hover:bg-white/20" : "rounded-full bg-white/10 inline-flex min-h-10 items-center px-2.5 py-2 text-xs focus-visible:ring-2 hover:bg-white/20"} title={t("クリックでダウンロード")}>
                    {<I18nText jp={"保存"} icon="download" />}</a>
                  <button className={cb ? "rounded-full bg-[#1a73e8] inline-flex min-h-10 items-center px-2.5 py-2 text-xs focus-visible:ring-2 text-white hover:bg-[#1765cc]" : "rounded-full bg-sky-600/80 inline-flex min-h-10 items-center px-2.5 py-2 text-xs focus-visible:ring-2 hover:bg-sky-500"} onClick={() => void saveToVfs(s.src, i)}>
                    {t("仮想FSに保存")}</button>
                  <button className={cb ? "rounded-full bg-white/10 inline-flex min-h-10 items-center px-2.5 py-2 text-xs focus-visible:ring-2 text-white ring-1 ring-white/30 hover:bg-white/20" : "rounded-full bg-red-900/70 inline-flex min-h-10 items-center px-2.5 py-2 text-xs focus-visible:ring-2 hover:bg-red-800"} onClick={() => setShots((prev) => prev.filter((_, j) => j !== i))}>
                    {t("削除")}</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {lightbox !== null && shots[lightbox] && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/90 p-4" role="button" tabIndex={0} aria-label={t("閉じる")} onClick={() => setLightbox(null)} onKeyDown={(e) => { if (e.key === "Escape" || e.key === "Enter" || e.key === " ") { e.preventDefault(); setLightbox(null); } }}>
          <img src={shots[lightbox].src} alt={t("拡大表示")} className="max-h-[80%] max-w-full rounded-xl object-contain" />
          <span className="text-xs text-white/80">{t("{current} / {total} 枚目", { "current": lightbox + 1, "total": shots.length })}</span>
          <div className="flex gap-2" role="presentation" onClick={(e) => e.stopPropagation()}>
            <button className={cb ? "rounded-full bg-white/15 px-4 py-1.5 text-xs text-white ring-1 ring-white/30 hover:bg-white/25 disabled:opacity-40" : "rounded-full bg-white/15 px-4 py-1.5 text-xs hover:bg-white/25 disabled:opacity-40"} onClick={() => setLightbox((i) => (i === null ? i : Math.max(0, i - 1)))} disabled={lightbox <= 0}>
              {<I18nText jp={"前へ"} />}</button>
            <button className={cb ? "rounded-full bg-white/15 px-4 py-1.5 text-xs text-white ring-1 ring-white/30 hover:bg-white/25 disabled:opacity-40" : "rounded-full bg-white/15 px-4 py-1.5 text-xs hover:bg-white/25 disabled:opacity-40"} onClick={() => setLightbox((i) => (i === null ? i : Math.min(shots.length - 1, i + 1)))} disabled={lightbox >= shots.length - 1}>
              {<I18nText jp={"次へ"} />}</button>
            <a href={shots[lightbox].src} download={`webos-photo-${lightbox + 1}.png`} className={cb ? "rounded-full bg-white/15 px-4 py-1.5 text-xs text-white ring-1 ring-white/30 hover:bg-white/25" : "rounded-full bg-white/15 px-4 py-1.5 text-xs hover:bg-white/25"}>
              {<I18nText jp={"保存"} icon="download" />}</a>
            <button className={cb ? "rounded-full bg-white/15 px-4 py-1.5 text-xs text-white ring-1 ring-white/30 hover:bg-white/25" : "rounded-full bg-white/15 px-4 py-1.5 text-xs hover:bg-white/25"} onClick={() => setLightbox(null)}>
              {t("閉じる")}</button>
          </div>
        </div>
      )}
      {phone && state === "on" && <p className={cb ? "px-3 pb-2 text-xs text-slate-500" : "px-3 pb-2 text-xs text-slate-600"}>{t("設定はこの端末に保存されます")}</p>}
    </div>
  );
}
