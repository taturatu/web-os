import { useCallback, useEffect, useRef, useState } from "react";
import {
  applyTransportEngine,
  getTransportEngine,
  initProxy,
  proxiedUrl,
  refreshTransport,
  resetProxyInit,
  type TransportEngine,
} from "../lib/proxy";
import { importDownloadBytesToVfs, importDownloadToVfs } from "../lib/download";

/**
 * Scratch — the OFFICIAL Scratch editor (scratch.mit.edu), loaded
 * through the Web OS Ultraviolet/Wisp proxy (the same stack the
 * Browser app uses).
 *
 * Why the proxy: the official editor sends
 * `X-Frame-Options: SAMEORIGIN`, so it can never be framed directly.
 * Through the proxy the page is served from our own origin, the
 * framing block does not apply, and the full editor (block palette,
 * stage, sounds, costumes) runs inside this window.
 *
 * (A previous build embedded the third-party TurboWarp editor
 * instead; the user explicitly rejected that — this must be the real
 * Scratch.)
 *
 * Projects are NOT stored by Web OS and no Scratch account is used:
 * save/load via the editor's File menu （ファイル → コンピューターに
 * 保存する / 読み込む) as .sb3 files on the device.
 */
const EDITOR_URL = "https://scratch.mit.edu/projects/editor/";
/** Engine that last booted the editor successfully (either can be flaky
 * for this many-chunk app: libcurl sessions can degrade, epoxy is
 * HTTP/2-multiplexed but some hosts cut it). */
const ENGINE_KEY = "webos.scratchEngine";

type ProxyState = "starting" | "ready" | "error";

export default function ScratchApp() {
  const [proxyState, setProxyState] = useState<ProxyState>("starting");
  const [proxyError, setProxyError] = useState("");
  const [frameKey, setFrameKey] = useState(0);
  const [booted, setBooted] = useState(false);
  const [slow, setSlow] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const healedRef = useRef(false);
  /** 0 = default engine, 1 = watchdog switched to the other engine. */
  const attemptRef = useRef(0);
  const bootedRef = useRef(false);
  /** Engine explicitly applied by this app (remembered-path or watchdog). */
  const appliedEngineRef = useRef<TransportEngine | null>(null);

  const startProxy = useCallback(() => {
    setProxyState("starting");
    initProxy()
      .then(async () => {
        // If a previous session learned the other engine boots the
        // editor better, start there (does not touch the user's manual
        // engine setting — same split as the Browser app's fallback).
        try {
          const remembered = localStorage.getItem(ENGINE_KEY) as TransportEngine | null;
          if (remembered && remembered !== getTransportEngine()) {
            attemptRef.current = 1;
            appliedEngineRef.current = remembered;
            await applyTransportEngine(remembered);
          }
        } catch { /* ignore */ }
        setProxyState("ready");
      })
      .catch((err: unknown) => {
        setProxyState("error");
        setProxyError(err instanceof Error ? err.message : String(err));
      });
  }, []);

  useEffect(() => {
    startProxy();
  }, [startProxy]);

  // --- .sb3 save bridge -------------------------------------------------
  // Measured (2026-11-25): the editor's "Save to your computer" creates
  // a blob and clicks an <a download> for it. Fetching that blob URL
  // through the proxy works, but the browser's *download* request for
  // the proxy-wrapped blob URL bypasses the service worker entirely
  // and lands on the Pages SPA fallback — the user would get an HTML
  // file named "*.sb3". So the frame (same-origin with this app) is
  // patched to hand blob downloads to us: we fetch the blob inside the
  // frame (that path works) and re-issue the download from this
  // top-level document, where a blob download is handled natively.
  useEffect(() => {
    const w = window as unknown as {
      __webosScratchSave?: (blob: Blob, name: string, bytes?: Uint8Array) => void;
    };
    w.__webosScratchSave = (blob: Blob, name: string, bytes?: Uint8Array) => {
      const filename = name || "Scratch Project.sb3";
      // Mirror the project into the VFS 「ダウンロード」 folder too,
      // like every other browser download (never blocks the save).
      // The blob belongs to the proxied editor frame; reading a
      // cross-realm, service-worker-backed blob from this document can
      // stall indefinitely, so the frame-side bridge reads the bytes
      // itself and passes them along whenever it can.
      if (bytes && bytes.byteLength > 0) {
        void importDownloadBytesToVfs(bytes, filename, blob.type || undefined);
      } else {
        void importDownloadToVfs(blob, filename);
      }
      try {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      } catch { /* ignore */ }
    };
    return () => {
      delete w.__webosScratchSave;
    };
  }, []);

  const installDlBridge = useCallback(() => {
    try {
      const fw = iframeRef.current?.contentWindow as
        | (Window & { __webosDlBridge?: boolean })
        | null;
      if (!fw || fw.__webosDlBridge) return;
      const doc = fw.document;
      if (!doc || !doc.documentElement) return;
      fw.__webosDlBridge = true;
      const handle = (a: HTMLAnchorElement) => {
        const name = a.download || "download";
        const href = a.href;
        fw
          .fetch(href)
          .then((r) => r.blob())
          .then(async (blob) => {
            // Read the bytes HERE, in the frame that fetched them:
            // the parent document cannot reliably read this
            // cross-realm blob (its arrayBuffer() can stall), which
            // would silently lose the VFS mirror copy.
            let bytes: Uint8Array | undefined;
            try {
              bytes = new Uint8Array(await blob.arrayBuffer());
            } catch {
              /* parent falls back to reading the blob itself */
            }
            const parent = fw.parent as unknown as {
              __webosScratchSave?: (b: Blob, n: string, by?: Uint8Array) => void;
            };
            if (parent && typeof parent.__webosScratchSave === "function") {
              parent.__webosScratchSave(blob, name, bytes);
            }
          })
          .catch(() => {});
      };
      const proto = (fw as unknown as { HTMLAnchorElement: typeof HTMLAnchorElement })
        .HTMLAnchorElement.prototype;
      const origClick = proto.click;
      proto.click = function (this: HTMLAnchorElement) {
        if (this.download && this.href.startsWith("blob:")) {
          (this as unknown as { __webosDlAt?: number }).__webosDlAt = Date.now();
          handle(this);
          return;
        }
        return origClick.call(this);
      };
      doc.addEventListener(
        "click",
        (e) => {
          const t = e.target as HTMLElement | null;
          const a = t?.closest?.("a[download]") as HTMLAnchorElement | null;
          if (!a || !a.href.startsWith("blob:")) return;
          const at = (a as unknown as { __webosDlAt?: number }).__webosDlAt;
          if (at && Date.now() - at < 1000) return; // handled via .click()
          e.preventDefault();
          handle(a);
        },
        true,
      );
    } catch { /* frame not ready / cross-origin transition */ }
  }, []);

  const retryProxy = useCallback(() => {
    resetProxyInit();
    healedRef.current = false;
    attemptRef.current = 0;
    appliedEngineRef.current = null;
    bootedRef.current = false;
    setBooted(false);
    startProxy();
  }, [startProxy]);

  const reload = useCallback(() => {
    healedRef.current = false;
    bootedRef.current = false;
    setBooted(false);
    setSlow(false);
    setFrameKey((k) => k + 1);
  }, []);

  // Watch the proxied editor document (same-origin, so readable):
  // detect the editor GUI booting, and detect Ultraviolet error pages
  // so we can heal the transport once automatically.
  useEffect(() => {
    if (proxyState !== "ready") return;
    setSlow(false);
    const slowTimer = window.setTimeout(() => setSlow(true), 30000);
    const startedAt = Date.now();
    const deadline = startedAt + 240000;
    const iv = window.setInterval(() => {
      installDlBridge();
      const doc = iframeRef.current?.contentDocument;
      if (doc) {
        if (doc.querySelector("svg.blocklySvg") || doc.querySelector("canvas")) {
          bootedRef.current = true;
          setBooted(true);
          // Remember which engine actually booted the editor.
          if (appliedEngineRef.current) {
            try { localStorage.setItem(ENGINE_KEY, appliedEngineRef.current); } catch { /* ignore */ }
          }
          window.clearInterval(iv);
          window.clearTimeout(slowTimer);
          return;
        }
        if (doc.querySelector("#errorTrace") && !healedRef.current) {
          healedRef.current = true;
          void refreshTransport()
            .catch(() => {})
            .finally(() => setFrameKey((k) => k + 1));
          return;
        }
      }
      // Watchdog: the editor is ~100 requests; if it has not booted in
      // 90s on this engine (degraded session / stalled chunks), switch
      // to the other engine once and remount.
      if (!bootedRef.current && attemptRef.current === 0 && Date.now() - startedAt > 90000) {
        attemptRef.current = 1;
        const other: TransportEngine = getTransportEngine() === "libcurl" ? "epoxy" : "libcurl";
        appliedEngineRef.current = other;
        void applyTransportEngine(other)
          .catch(() => {})
          .finally(() => setFrameKey((k) => k + 1));
        return;
      }
      if (Date.now() > deadline) {
        window.clearInterval(iv);
        window.clearTimeout(slowTimer);
      }
    }, 3000);
    return () => {
      window.clearInterval(iv);
      window.clearTimeout(slowTimer);
    };
  }, [proxyState, frameKey, installDlBridge]);

  return (
    <div className="flex h-full flex-col bg-slate-900">
      <div className="flex items-center gap-2 border-b border-slate-700 px-3 py-1.5 text-xs text-slate-300">
        <span className="text-sm">🐱</span>
        <span className="font-semibold text-slate-100">Scratch</span>
        <span className="hidden text-slate-400 md:inline">
          （公式 Scratch エディタ / プロキシ経由）
        </span>
        <span className="flex-1" />
        <span className="hidden text-slate-500 lg:inline">
          保存はエディタの「ファイル → コンピューターに保存する」（.sb3）
        </span>
        <button
          className="rounded bg-slate-700 px-2 py-1 text-slate-100 hover:bg-slate-600"
          onClick={reload}
          title="エディタを再読み込み"
        >
          ↻ 再読み込み
        </button>
        <button
          className="rounded bg-slate-700 px-2 py-1 text-slate-100 hover:bg-slate-600"
          onClick={() => window.open(EDITOR_URL, "_blank", "noopener")}
          title="Scratch公式エディタを新しいタブで開く"
        >
          ↗ 公式サイト
        </button>
      </div>
      <div className="relative flex-1">
        {proxyState === "error" ? (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-900 px-6 text-center text-slate-300">
            <div className="text-4xl">🐱</div>
            <div className="text-sm">
              プロキシの初期化に失敗しました。
              {proxyError && (
                <span className="mt-1 block text-xs text-slate-500">{proxyError}</span>
              )}
            </div>
            <button
              className="rounded bg-sky-600 px-3 py-1.5 text-sm text-white hover:bg-sky-500"
              onClick={retryProxy}
            >
              再試行
            </button>
          </div>
        ) : (
          <>
            {!booted && (
              <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-900/80 text-slate-300">
                <div className="text-4xl">🐱</div>
                <div className="text-sm">
                  {proxyState === "starting"
                    ? "プロキシを準備中…"
                    : "Scratch エディタを読み込み中…"}
                </div>
                {slow && proxyState === "ready" && (
                  <div className="max-w-sm px-4 text-center text-xs text-slate-400">
                    エディタは大きいため、プロキシ経由では起動に1〜2分かかることがあります。そのままお待ちください。
                  </div>
                )}
              </div>
            )}
            {proxyState === "ready" && (
              <iframe
                key={frameKey}
                ref={iframeRef}
                src={proxiedUrl(EDITOR_URL)}
                title="Scratch (official editor)"
                className="h-full w-full border-0"
                allow="autoplay; fullscreen; clipboard-write; microphone; camera"
                allowFullScreen
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
