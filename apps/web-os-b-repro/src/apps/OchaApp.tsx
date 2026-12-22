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

/**
 * おちゃに話す — the user's Muse (https://muse.ai), i.e. a direct line
 * to おちゃ (the assistant who maintains this OS), opened INSIDE this
 * Web OS window through the Ultraviolet/Wisp proxy (the same stack the
 * Browser app and the Scratch app use).
 *
 * This used to be a "open in a new tab" launcher, on the theory that
 * Muse's gateway WebSocket (wss://<uuid>.metaaivm.com) is unstable
 * through the proxy. The user rejected the launcher ("opening a new
 * window is pointless"), and re-measurement on 2026-11-25 (after the
 * cookie / worker / referer fixes) showed the premise needed revising:
 *
 *  - The muse.ai landing + login page loads through the proxy on both
 *    engines and both Web OS editions (title, login form with the
 *    "Mobile number or email" field, Continue button — all render,
 *    api.muse.ai calls return 200).
 *  - The gateway WebSocket is only opened AFTER login, so its proxied
 *    behaviour cannot be verified without the user's credentials;
 *    the login form is as far as automated checks can go.
 *  - One environment-dependent wrinkle: the auth bootstrap call
 *    (POST muse.ai/api/auth/native/restart) can be refused by Meta's
 *    edge with 403 {"error":"Forbidden"}, after which the page shows
 *    "Authentication is unavailable". Observed on the Cloudflare
 *    Worker fallback egress (while the primary box self-hosted was in a
 *    free-plan cooldown); the refusal comes from Meta's edge
 *    (proxy-status headers), i.e. it depends on the egress route, not
 *    on the UV rewriting — the request itself arrives well-formed.
 *    When that message is detected this app heals once via
 *    refreshTransport() (which re-probes the Wisp endpoint, so it
 *    picks the primary route back up when it returns) and reloads;
 *    if it persists, a notice explains the situation and the small
 *    "↗ 通常タブ" link remains as the last resort.
 */
const MUSE_URL = "https://muse.ai/";
/** Engine that last reached the muse.ai login page successfully. */
const ENGINE_KEY = "webos.ochaEngine";

type ProxyState = "starting" | "ready" | "error";

export default function OchaApp() {
  const [proxyState, setProxyState] = useState<ProxyState>("starting");
  const [proxyError, setProxyError] = useState("");
  const [frameKey, setFrameKey] = useState(0);
  const [booted, setBooted] = useState(false);
  const [slow, setSlow] = useState(false);
  /** Auth bootstrap refused by Meta's edge ("Authentication is
   * unavailable") even after the one automatic heal attempt. */
  const [authBlocked, setAuthBlocked] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const healedRef = useRef(false);
  const authHealedRef = useRef(false);
  /** Consecutive polls with the login page present and NO auth error.
   * The auth bootstrap resolves a few seconds AFTER the form first
   * paints, so "booted" alone must not stop the watch — only a stable,
   * auth-free page (or a settled auth-blocked one) may. */
  const settleRef = useRef(0);
  /** 0 = default engine, 1 = watchdog switched to the other engine. */
  const attemptRef = useRef(0);
  const bootedRef = useRef(false);
  /** Engine explicitly applied by this app (remembered-path or watchdog). */
  const appliedEngineRef = useRef<TransportEngine | null>(null);

  const startProxy = useCallback(() => {
    setProxyState("starting");
    initProxy()
      .then(async () => {
        // If a previous session learned the other engine reaches
        // muse.ai better, start there (does not touch the user's
        // manual engine setting — same split as the Scratch app).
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

  const retryProxy = useCallback(() => {
    resetProxyInit();
    healedRef.current = false;
    authHealedRef.current = false;
    settleRef.current = 0;
    attemptRef.current = 0;
    appliedEngineRef.current = null;
    bootedRef.current = false;
    setBooted(false);
    setAuthBlocked(false);
    startProxy();
  }, [startProxy]);

  const reload = useCallback(() => {
    healedRef.current = false;
    settleRef.current = 0;
    bootedRef.current = false;
    setBooted(false);
    setAuthBlocked(false);
    setSlow(false);
    setFrameKey((k) => k + 1);
  }, []);

  // Watch the proxied muse.ai document (same-origin, so readable):
  // detect the login page arriving, detect Ultraviolet error pages,
  // and detect the "Authentication is unavailable" state so we can
  // heal the route once automatically.
  useEffect(() => {
    if (proxyState !== "ready") return;
    setSlow(false);
    const slowTimer = window.setTimeout(() => setSlow(true), 30000);
    const startedAt = Date.now();
    const deadline = startedAt + 240000;
    const iv = window.setInterval(() => {
      const doc = iframeRef.current?.contentDocument;
      if (doc) {
        const text = doc.body?.innerText ?? "";
        // Ultraviolet error page: heal the transport once and remount.
        if (doc.querySelector("#errorTrace") && !healedRef.current) {
          healedRef.current = true;
          void refreshTransport()
            .catch(() => {})
            .finally(() => setFrameKey((k) => k + 1));
          return;
        }
        // Login page (or beyond) reached: the identifier field is the
        // landing/login milestone; any substantial Muse page counts.
        const hasLoginField = !!doc.querySelector(
          'input[placeholder*="Mobile number or email"]',
        );
        const hasAppText =
          text.includes("Log in or create an account") || text.length > 1200;
        if (hasLoginField || (doc.readyState === "complete" && hasAppText)) {
          bootedRef.current = true;
          setBooted(true);
          if (appliedEngineRef.current) {
            try { localStorage.setItem(ENGINE_KEY, appliedEngineRef.current); } catch { /* ignore */ }
          }
          // "Authentication is unavailable": Meta's edge refused the
          // auth bootstrap on this route. Heal once by re-probing the
          // Wisp endpoint (the primary route may have come back) and
          // reloading; if it is still there afterwards, surface it.
          if (text.includes("Authentication is unavailable")) {
            settleRef.current = 0;
            if (!authHealedRef.current) {
              authHealedRef.current = true;
              void refreshTransport()
                .catch(() => {})
                .finally(() => setFrameKey((k) => k + 1));
            } else {
              setAuthBlocked(true);
              window.clearInterval(iv);
              window.clearTimeout(slowTimer);
            }
            return;
          }
          // Auth-free login page, but the bootstrap call lands a few
          // seconds after first paint — only stop watching after the
          // page has stayed clean for ~6 polls (≈18s).
          settleRef.current += 1;
          if (settleRef.current >= 6) {
            setAuthBlocked(false);
            window.clearInterval(iv);
            window.clearTimeout(slowTimer);
          }
          return;
        }
        settleRef.current = 0;
      }
      // Watchdog: if muse.ai has not arrived in 90s on this engine
      // (degraded session / stalled chunks), switch to the other
      // engine once and remount.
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
  }, [proxyState, frameKey]);

  return (
    <div className="flex h-full flex-col bg-slate-900">
      <div className="flex items-center gap-2 border-b border-slate-700 px-3 py-1.5 text-xs text-slate-300">
        <span className="text-sm">🍵</span>
        <span className="font-semibold text-slate-100">おちゃに話す</span>
        <span className="hidden text-slate-400 md:inline">
          （muse.ai / プロキシ経由でこのウィンドウ内に表示）
        </span>
        <span className="flex-1" />
        <button
          className="rounded bg-slate-700 px-2 py-1 text-slate-100 hover:bg-slate-600"
          onClick={reload}
          title="muse.ai を再読み込み"
        >
          ↻ 再読み込み
        </button>
        <button
          className="rounded bg-slate-700 px-2 py-1 text-slate-100 hover:bg-slate-600"
          onClick={() => window.open(MUSE_URL, "_blank", "noopener")}
          title="どうしても開けない場合の最終手段：muse.ai を通常のブラウザタブで開く"
        >
          ↗ 通常タブ
        </button>
      </div>
      {authBlocked && (
        <div className="border-b border-amber-700/60 bg-amber-900/40 px-3 py-1.5 text-xs leading-relaxed text-amber-200">
          ログイン画面は表示できていますが、認証サーバが今の接続経路からの
          ログイン開始を拒否しています（Authentication is unavailable）。
          時間をおいて ↻ 再読み込みするか、右上の「↗ 通常タブ」をお試しください。
        </div>
      )}
      <div className="relative flex-1">
        {proxyState === "error" ? (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-900 px-6 text-center text-slate-300">
            <div className="text-4xl">🍵</div>
            <div className="text-sm">
              プロキシの初期化に失敗しました。
              {proxyError && (
                <span className="mt-1 block text-xs text-slate-500">{proxyError}</span>
              )}
            </div>
            <button
              className="rounded bg-emerald-600 px-3 py-1.5 text-sm text-white hover:bg-emerald-500"
              onClick={retryProxy}
            >
              再試行
            </button>
            <button
              className="text-xs text-slate-400 underline hover:text-slate-200"
              onClick={() => window.open(MUSE_URL, "_blank", "noopener")}
            >
              muse.ai を通常タブで開く
            </button>
          </div>
        ) : (
          <>
            {!booted && (
              <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-900/80 text-slate-300">
                <div className="text-4xl">🍵</div>
                <div className="text-sm">
                  {proxyState === "starting"
                    ? "プロキシを準備中…"
                    : "muse.ai を読み込み中…"}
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
                src={proxiedUrl(MUSE_URL)}
                title="Muse (muse.ai)"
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
