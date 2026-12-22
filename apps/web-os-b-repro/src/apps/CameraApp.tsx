import { useEffect, useRef, useState } from "react";

export default function CameraApp() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [state, setState] = useState<"idle" | "on" | "denied" | "unsupported">("idle");
  const [message, setMessage] = useState("");
  const [shots, setShots] = useState<string[]>([]);

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setState("unsupported");
      setMessage("このブラウザ/環境ではカメラAPI（getUserMedia）が使えません。HTTPS + Chrome で開いてください。");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setState("on");
      setMessage("");
    } catch (e) {
      setState("denied");
      setMessage(
        `カメラを開始できませんでした: ${e instanceof Error ? e.message : String(e)}。ブラウザの許可設定を確認してください。`,
      );
    }
  };

  const stop = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setState("idle");
  };

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
  }, []);

  const shoot = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    setShots((s) => [canvas.toDataURL("image/png"), ...s].slice(0, 12));
  };

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100">
      <div className="relative min-h-0 flex-1 bg-black">
        <video ref={videoRef} className="h-full w-full object-contain" playsInline muted />
        {state !== "on" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <span className="text-5xl">📷</span>
            <p className="max-w-md text-sm text-slate-400">
              {message || "「カメラを開始」を押すとプレビューが出ます。映像はこの端末内だけで処理され、送信されません。"}
            </p>
            <button className="rounded-lg bg-sky-600 px-5 py-2 font-medium hover:bg-sky-500" onClick={start}>
              カメラを開始
            </button>
          </div>
        )}
      </div>
      {state === "on" && (
        <div className="flex items-center gap-2 border-t border-white/10 p-2">
          <button className="rounded-full bg-white px-5 py-2 font-medium text-black hover:bg-slate-200" onClick={shoot}>
            📸 撮影
          </button>
          <button className="rounded-lg bg-white/10 px-4 py-2 text-sm hover:bg-white/20" onClick={stop}>
            停止
          </button>
        </div>
      )}
      {shots.length > 0 && (
        <div className="flex gap-2 overflow-x-auto border-t border-white/10 p-2">
          {shots.map((s, i) => (
            <a key={i} href={s} download={`webos-photo-${i + 1}.png`} title="クリックでダウンロード">
              <img src={s} alt={`撮影 ${i + 1}`} className="h-16 w-auto rounded" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
