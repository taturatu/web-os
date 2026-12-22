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
import { importDownloadToVfs } from "../lib/download";
import { useIsMobile } from "../lib/useIsMobile";
import AppIcon from "../components/AppIcon";
import type { ServiceDef } from "./services";

/**
 * Generic "service app": a real web service (YouTube, X, Wikipedia, …)
 * opened INSIDE a Web OS window through the Ultraviolet/Wisp proxy —
 * the shared implementation behind every entry in services.ts, built
 * from the proven Scratch / おちゃに話す patterns:
 *
 *  - remembered engine: if a previous session learned the other
 *    transport engine reaches this service better, start there (the
 *    user's manual engine setting is not touched);
 *  - Ultraviolet error pages heal the transport automatically —
 *    during boot, and also later: a lifetime watch keeps checking for
 *    the UV error document after in-page navigations (a transport
 *    that dies mid-session otherwise strands the frame on it);
 *  - a 90s watchdog switches to the other engine once when the page
 *    never boots (degraded libcurl session / stalled chunks);
 *  - blob downloads inside the frame are handed to the top-level
 *    document (a download request for a proxy-wrapped blob URL would
 *    otherwise bypass the service worker and save an HTML error page),
 *    and mirrored into the VFS 「ダウンロード」 folder.
 *
 * Boot detection is per-service (selectors / text fragments from
 * services.ts) with a generic fallback: document complete with a
 * reasonable amount of text counts as rendered.
 */
export default function ServiceApp({ service }: { service: ServiceDef }) {
  const engineKey = `webos.serviceEngine.${service.id}`;
  // Phone layout (≤480px, shared useIsMobile foundation): services
  // with a dedicated smartphone site start from their mobile URL so
  // the phone shows the real mobile UI, not the desktop site squeezed
  // into a narrow frame. The choice is fixed at mount so rotating the
  // device does not reload a page the user is interacting with.
  const isMobile = useIsMobile();
  const [startUrl] = useState(() =>
    isMobile && service.mobileUrl ? service.mobileUrl : service.url,
  );
  const [proxyState, setProxyState] = useState<"starting" | "ready" | "error">("starting");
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
        try {
          const remembered = localStorage.getItem(engineKey) as TransportEngine | null;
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
  }, [engineKey]);

  useEffect(() => {
    startProxy();
  }, [startProxy]);

  // --- blob download bridge (same mechanism as the Scratch app) -----
  useEffect(() => {
    const w = window as unknown as {
      __webosServiceSave?: (blob: Blob, name: string) => void;
    };
    w.__webosServiceSave = (blob: Blob, name: string) => {
      const filename = name || "download";
      void importDownloadToVfs(blob, filename);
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
      delete w.__webosServiceSave;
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
          .then((blob) => {
            const parent = fw.parent as unknown as {
              __webosServiceSave?: (b: Blob, n: string) => void;
            };
            if (parent && typeof parent.__webosServiceSave === "function") {
              parent.__webosServiceSave(blob, name);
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

  // Watch the proxied document (same-origin, so readable): detect the
  // service booting, and detect Ultraviolet error pages so we can heal
  // the transport once automatically.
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
        if (doc.querySelector("#errorTrace") && !healedRef.current) {
          healedRef.current = true;
          void refreshTransport()
            .catch(() => {})
            .finally(() => setFrameKey((k) => k + 1));
          return;
        }
        const text = doc.body?.innerText ?? "";
        const bySelector = (service.bootSelectors ?? []).some((sel) => {
          try { return !!doc.querySelector(sel); } catch { return false; }
        });
        const byText = (service.bootText ?? []).some((t) => text.includes(t));
        const byGeneric =
          doc.readyState === "complete" && text.trim().length >= 150;
        if (bySelector || byText || byGeneric) {
          bootedRef.current = true;
          setBooted(true);
          if (appliedEngineRef.current) {
            try { localStorage.setItem(engineKey, appliedEngineRef.current); } catch { /* ignore */ }
          }
          window.clearInterval(iv);
          window.clearTimeout(slowTimer);
          return;
        }
      }
      // Watchdog: if the page has not booted in 90s on this engine,
      // switch to the other engine once and remount.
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
  }, [proxyState, frameKey, installDlBridge, service, engineKey]);

  // Lifetime transport-error watch. The boot watcher above stops at
  // boot (or its 240s deadline), but the Wisp transport can also die
  // LATER: measured on nicovideo, where the top page loaded fine and
  // an in-page live link then stranded the frame on Ultraviolet's
  // "there are no bare clients" page for good, because nothing was
  // watching anymore. Poll cheaply for the UV error document; when it
  // appears, heal the transport and reload the frame IN PLACE so the
  // user keeps the page they were on instead of being sent back to
  // the service's start URL. A 30s cooldown keeps a genuinely dead
  // page from heal-looping.
  const errorHealAtRef = useRef(0);
  useEffect(() => {
    if (proxyState !== "ready") return;
    const iv = window.setInterval(() => {
      const doc = iframeRef.current?.contentDocument;
      if (!doc || !doc.querySelector("#errorTrace")) return;
      const now = Date.now();
      if (now - errorHealAtRef.current < 30000) return;
      errorHealAtRef.current = now;
      void refreshTransport()
        .catch(() => {})
        .finally(() => {
          try {
            iframeRef.current?.contentWindow?.location.reload();
          } catch { /* frame is navigating or already gone */ }
        });
    }, 5000);
    return () => window.clearInterval(iv);
  }, [proxyState]);

  return (
    <div className="flex h-full flex-col bg-slate-900">
      <div className="flex items-center gap-2 border-b border-slate-700 px-3 py-1.5 text-xs text-slate-300">
        <AppIcon appId={service.id} size={17} />
        <span className="font-semibold text-slate-100">{service.title}</span>
        <span className="hidden text-slate-400 md:inline">（プロキシ経由）</span>
        {service.note && (
          <span className="hidden truncate text-slate-500 lg:inline">{service.note}</span>
        )}
        <span className="flex-1" />
        <button
          className="rounded bg-slate-700 px-2 py-1 text-slate-100 hover:bg-slate-600"
          onClick={reload}
          title="再読み込み"
        >
          ↻ 再読み込み
        </button>
        <button
          className="rounded bg-slate-700 px-2 py-1 text-slate-100 hover:bg-slate-600"
          onClick={() => window.open(service.url, "_blank", "noopener")}
          title="通常のブラウザタブで開く"
        >
          ↗ 公式サイト
        </button>
      </div>
      <div className="relative flex-1">
        {proxyState === "error" ? (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-900 px-6 text-center text-slate-300">
            <AppIcon appId={service.id} size={44} />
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
                <AppIcon appId={service.id} size={44} />
                <div className="text-sm">
                  {proxyState === "starting"
                    ? "プロキシを準備中…"
                    : `${service.title} を読み込み中…`}
                </div>
                {slow && proxyState === "ready" && (
                  <div className="max-w-sm px-4 text-center text-xs text-slate-400">
                    プロキシ経由では読み込みに時間がかかることがあります。そのままお待ちください。
                  </div>
                )}
              </div>
            )}
            {proxyState === "ready" && (
              <iframe
                key={frameKey}
                ref={iframeRef}
                src={proxiedUrl(startUrl)}
                title={service.title}
                className="h-full w-full border-0"
                allow="autoplay; fullscreen; clipboard-write; microphone; camera; encrypted-media"
                allowFullScreen
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
