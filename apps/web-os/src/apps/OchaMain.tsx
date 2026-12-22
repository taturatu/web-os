import { useCallback, useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { getTransportEngine, hasManualEngineChoice, type TransportEngine } from "../lib/proxy";
import { useDevMode } from "../lib/devMode";
import ProxyFrame, { type ProxyFrameHandle, type ProxyProbe } from "../components/ProxyFrame";
import ProxyProgressBar from "../components/ProxyProgress";

import { t } from "../lib/i18n";
import { usePro } from "../lib/rx";
import { RxUnlockPanel } from "./RxPanel";
import "./i18n/OchaApp";
import { I18nText } from "../components/I18nText";
/**
 * Muse (旧「おちゃに話す」) — implementation (the shell-side
 * OchaApp wrapper lazy-loads this module; see the gate wrapper at
 * the bottom of this file). The user's Muse (https://muse.ai),
 * i.e. a direct line to おちゃ (the assistant who maintains this OS),
 * opened INSIDE this Web OS window through the Ultraviolet/Wisp proxy
 * (the same stack the Browser app and the Scratch app use).
 * The display name was renamed to "Muse" on 2026-12-05; internal
 * storage keys (webos.ocha.*), the "ocha" bridge name and component
 * names are unchanged so saved data survives the rename.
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
 *    "Authentication is unavailable". The refusal comes from Meta's
 *    edge (proxy-status headers), i.e. it depends on the egress
 *    route, not on the UV rewriting — the request itself arrives
 *    well-formed. When that message is detected a notice explains
 *    the situation and the small "↗ 通常タブ" link remains as the
 *    last resort.
 *
 * Residential-line pinning (2026-12-05): muse.ai traffic is pinned
 * server-side (in self-hosted's Wisp stack) to the residential egress
 * (the tablet exit / home IP); while that egress is down the server
 * refuses the stream outright, on every route including the CF
 * fallback. Because switching routes would defeat the pin, this app
 * NO LONGER heals on failure: no refreshTransport() re-probe and no
 * 90 s watchdog engine switch (a manual engine choice, when the user
 * made one, is still honoured as before). Instead, a failed load
 * (Ultraviolet error page, or no login page within ~60 s) surfaces a
 * "home connection offline" banner with a retry button that simply
 * remounts on the SAME route.
 *
 * Since the origin isolation (2026-11-27) the muse.ai document lives
 * on the proxy origin inside a ProxyFrame; the watch below runs on
 * host probe events (selector/text matches computed on the host)
 * instead of same-origin document reads. The logic is unchanged.
 */
const MUSE_URL = "https://muse.ai/";
/** Engine that last reached the muse.ai login page successfully. */
const ENGINE_KEY = "webos.ochaEngine";
const LOGIN_SELECTOR = 'input[placeholder*="Mobile number or email"]';
const LOGIN_TEXT = "Log in or create an account";
const AUTH_DEAD_TEXT = "Authentication is unavailable";

/* B11 companion panel (shell-side only; the proxy watch below is
 * untouched): request templates, a session memo, zoom, focus mode,
 * a session timer and an on-device open log. */
const TPL_KEY = "webos.ocha.templates.v1";
const MEMO_KEY = "webos.ocha.memo.v1";
const ZOOM_KEY = "webos.ocha.zoom.v1";
const USAGE_KEY = "webos.ocha.usage.v1";
const PRESET_TEMPLATES: string[] = [
  "今日の予定を教えて",
  "明日の天気は？",
  "新しいアプリを作って",
  "Web OSを改善して",
  "今日のニュースをまとめて",
];
function loadOchaTemplates(): string[] {
  try {
    const raw = localStorage.getItem(TPL_KEY);
    if (!raw) return [];
    const v = JSON.parse(raw) as string[];
    return Array.isArray(v) ? v.filter((x) => typeof x === "string" && x) : [];
  } catch {
    return [];
  }
}

type ProxyState = "starting" | "ready" | "error";

function OchaImpl() {
  const dev = useDevMode();
  const [proxyState, setProxyState] = useState<ProxyState>("starting");
  const [proxyError, setProxyError] = useState("");
  const [mountKey, setMountKey] = useState(0);
  const [booted, setBooted] = useState(false);
  const [slow, setSlow] = useState(false);
  /** Auth bootstrap refused by Meta's edge ("Authentication is
   * unavailable") on the pinned residential route. */
  const [authBlocked, setAuthBlocked] = useState(false);
  /** Load failure attributed to the pinned residential egress being
   * offline (UV error page, or no login page within ~60 s). Only set
   * once the failure is settled — while a load is still in flight the
   * ordinary loading UI shows instead. Cleared if a later probe does
   * reach the login page, and by the banner's retry (same-route
   * remount). */
  const [homeOffline, setHomeOffline] = useState(false);
  const frameRef = useRef<ProxyFrameHandle>(null);
  /** Consecutive polls with the login page present and NO auth error.
   * The auth bootstrap resolves a few seconds AFTER the form first
   * paints, so "booted" alone must not stop the watch — only a stable,
   * auth-free page (or a settled auth-blocked one) may. */
  const settleRef = useRef(0);
  const bootedRef = useRef(false);
  /** Engine explicitly applied by this app (remembered-path only;
   * there is no watchdog engine switch anymore — see file header). */
  const appliedEngineRef = useRef<TransportEngine | null>(null);
  const startedAtRef = useRef(Date.now());
  /** Watch deadline (240 s) reached — stop reacting to probes. */
  const stoppedRef = useRef(false);

  const [initialEngine] = useState<TransportEngine>(() => {
    try {
      const remembered = localStorage.getItem(ENGINE_KEY) as TransportEngine | null;
      if (!hasManualEngineChoice() && remembered && remembered !== getTransportEngine()) {
        appliedEngineRef.current = remembered;
        return remembered;
      }
    } catch { /* ignore */ }
    return getTransportEngine();
  });

  /* ---- B11 companion-panel state ---- */
  const [panel, setPanel] = useState<"none" | "templates" | "memo">("none");
  const [templates, setTemplates] = useState<string[]>(loadOchaTemplates);
  const [tplInput, setTplInput] = useState("");
  const [tplFilter, setTplFilter] = useState("");
  const [memo, setMemo] = useState<string>(() => {
    try {
      return localStorage.getItem(MEMO_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [zoom, setZoom] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem(ZOOM_KEY));
      return v === 0.75 || v === 1.25 ? v : 1;
    } catch {
      return 1;
    }
  });
  const [focus, setFocus] = useState(false);
  const [copiedTpl, setCopiedTpl] = useState("");
  const [sessionSec, setSessionSec] = useState(0);
  const [usageLog, setUsageLog] = useState<number[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(USAGE_KEY) ?? "[]") as number[];
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    setUsageLog((prev) => {
      const next = [Date.now(), ...prev].slice(0, 20);
      try {
        localStorage.setItem(USAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    const id = window.setInterval(() => setSessionSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const copyTpl = useCallback((text: string) => {
    void navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setCopiedTpl(text);
        window.setTimeout(() => setCopiedTpl(""), 1500);
      })
      .catch(() => {});
  }, []);
  const addTpl = useCallback(() => {
    const v = tplInput.trim();
    if (!v) return;
    setTemplates((prev) => {
      const next = [v, ...prev.filter((x) => x !== v)].slice(0, 50);
      try {
        localStorage.setItem(TPL_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    setTplInput("");
  }, [tplInput]);
  const exportMemo = useCallback(() => {
    const blob = new Blob([memo], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "ocha-memo.txt";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, [memo]);
  const allTpls = [...templates, ...PRESET_TEMPLATES.filter((p) => !templates.includes(p))];
  const shownTpls = allTpls.filter((x) => !tplFilter || x.includes(tplFilter));

  const retryProxy = useCallback(() => {
    settleRef.current = 0;
    appliedEngineRef.current = null;
    bootedRef.current = false;
    stoppedRef.current = false;
    startedAtRef.current = Date.now();
    setBooted(false);
    setAuthBlocked(false);
    setHomeOffline(false);
    setProxyState("starting");
    setProxyError("");
    setMountKey((k) => k + 1);
  }, []);

  /** Remount on the SAME route/engine (no transport re-probe, no
   * engine switch): the residential pin stays exactly as it was. */
  const reload = useCallback(() => {
    settleRef.current = 0;
    bootedRef.current = false;
    stoppedRef.current = false;
    startedAtRef.current = Date.now();
    setBooted(false);
    setAuthBlocked(false);
    setHomeOffline(false);
    setSlow(false);
    setMountKey((k) => k + 1);
  }, []);

  // The muse.ai watch (see the file header): login-page detection
  // and Ultraviolet error detection — driven by host probes. There
  // is deliberately NO route healing here anymore: muse.ai is
  // pinned to the residential egress server-side, so a failure is
  // surfaced as "home connection offline" instead of switching the
  // transport endpoint or the engine.
  const handleProbe = useCallback(
    (probe: ProxyProbe) => {
      if (stoppedRef.current) return;
      if (Date.now() - startedAtRef.current > 240000) {
        stoppedRef.current = true;
        return;
      }
      // Ultraviolet error page: with the residential pin, a stream
      // that cannot be established means the residential egress is
      // down (the server refuses muse.ai streams while it is). Do
      // NOT refreshTransport() / remount onto another route — just
      // settle into the offline banner; retry is a manual, same-
      // route remount.
      if (probe.hasErrorTrace) {
        setHomeOffline(true);
        stoppedRef.current = true;
        return;
      }
      // Login page (or beyond) reached: the identifier field is the
      // landing/login milestone; any substantial Muse page counts.
      const hasLoginField = !!probe.selectors[LOGIN_SELECTOR];
      const hasAppText = !!probe.texts[LOGIN_TEXT] || probe.textLen > 1200;
      if (hasLoginField || (probe.readyState === "complete" && hasAppText)) {
        bootedRef.current = true;
        setBooted(true);
        setHomeOffline(false);
        if (appliedEngineRef.current) {
          try { localStorage.setItem(ENGINE_KEY, appliedEngineRef.current); } catch { /* ignore */ }
        }
        // "Authentication is unavailable": Meta's edge refused the
        // auth bootstrap even via the pinned residential route.
        // Surface it as-is (no route heal — see file header).
        if (probe.texts[AUTH_DEAD_TEXT]) {
          settleRef.current = 0;
          setAuthBlocked(true);
          stoppedRef.current = true;
          return;
        }
        // Auth-free login page, but the bootstrap call lands a few
        // seconds after first paint — only stop watching after the
        // page has stayed clean for ~6 polls (≈18s).
        settleRef.current += 1;
        if (settleRef.current >= 6) {
          setAuthBlocked(false);
          stoppedRef.current = true;
        }
        return;
      }
      settleRef.current = 0;
      // No watchdog engine switch: switching engines/routes would
      // defeat the residential pin. A load that never reaches the
      // login page is settled by the 60 s offline timer below.
    },
    [],
  );

  // Offline deadline: if the login page has not been reached within
  // 60 s of this mount (and the proxy itself is not in its own error
  // state, which has a dedicated screen), the load is treated as
  // failed — under the residential pin that means the residential
  // egress is offline. Until the deadline the ordinary loading UI
  // shows, so "still connecting" and "offline" are never conflated.
  // Probes keep running after the banner appears, so a late-arriving
  // login page still clears it (see handleProbe).
  useEffect(() => {
    if (booted || homeOffline || proxyState === "error") return;
    const id = window.setTimeout(() => setHomeOffline(true), 60000);
    return () => window.clearTimeout(id);
  }, [booted, homeOffline, proxyState, mountKey]);

  useEffect(() => {
    if (proxyState !== "ready" || booted) return;
    setSlow(false);
    const t = window.setTimeout(() => setSlow(true), 30000);
    return () => window.clearTimeout(t);
  }, [proxyState, booted, mountKey]);

  return (
    <div className="relative flex h-full flex-col bg-slate-50 dark:bg-slate-900">
      {!focus && (
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
        <span className="text-sm">🍵</span>
        <span className="font-semibold text-slate-800 dark:text-slate-100">{t("Muse")}</span>
        <span className="hidden text-slate-500 dark:text-slate-400 md:inline">
          {dev
            ? t("（muse.ai / プロキシ経由でこのウィンドウ内に表示）")
            : t("（このウィンドウ内に表示）")}</span>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] ${booted ? "bg-emerald-900/70 text-emerald-200" : homeOffline ? "bg-rose-900/70 text-rose-200" : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"}`}
        >
          {booted ? t("接続できています") : homeOffline ? t("住宅回線オフライン") : t("接続中…")}
        </span>
        <span className="flex-1" />
        <button
          className={`rounded px-2 py-1 text-slate-800 dark:text-slate-100 ${panel === "templates" ? "bg-emerald-600 hover:bg-emerald-500" : "bg-slate-700 hover:bg-slate-600"}`}
          onClick={() => setPanel((p) => (p === "templates" ? "none" : "templates"))}
        >
          {t("お願いテンプレート")}</button>
        <button
          className={`rounded px-2 py-1 text-slate-800 dark:text-slate-100 ${panel === "memo" ? "bg-emerald-600 hover:bg-emerald-500" : "bg-slate-700 hover:bg-slate-600"}`}
          onClick={() => setPanel((p) => (p === "memo" ? "none" : "memo"))}
        >
          {t("話題メモ")}</button>
        <select
          value={String(zoom)}
          onChange={(e) => {
            const v = Number(e.target.value);
            setZoom(v);
            try {
              localStorage.setItem(ZOOM_KEY, String(v));
            } catch {
              /* ignore */
            }
          }}
          className="rounded bg-slate-700 px-1.5 py-1 text-slate-800 dark:text-slate-100"
          aria-label={t("表示の拡大")}
        >
          <option value="0.75">75%</option>
          <option value="1">100%</option>
          <option value="1.25">125%</option>
        </select>
        <button
          className="rounded bg-slate-700 px-2 py-1 text-slate-800 dark:text-slate-100 hover:bg-slate-600"
          onClick={() => setFocus(true)}
          title={t("上のバーを隠して画面を広く使う")}
        >
          {t("集中モード")}</button>
        <button
          className="rounded bg-slate-700 px-2 py-1 text-slate-800 dark:text-slate-100 hover:bg-slate-600"
          onClick={reload}
          title={t("muse.ai を再読み込み")}
        >
          {t("↻ 再読み込み")}</button>
        <button
          className="rounded bg-slate-700 px-2 py-1 text-slate-800 dark:text-slate-100 hover:bg-slate-600"
          onClick={() => window.open(MUSE_URL, "_blank", "noopener")}
          title={t("どうしても開けない場合の最終手段：muse.ai を通常のブラウザタブで開く（プロキシ外で開くため、住宅回線固定の対象外）")}
        >
          {<I18nText jp={"通常タブ"} />}</button>
      </div>
      )}
      {focus && (
        <button
          className="absolute right-2 top-2 z-30 rounded-full bg-slate-900/85 px-3 py-1 text-xs text-slate-800 dark:text-slate-100 shadow hover:bg-slate-100 dark:bg-slate-800"
          onClick={() => setFocus(false)}
        >
          {t("バーを表示")}</button>
      )}
      {panel === "templates" && !focus && (
        <div className="max-h-64 overflow-y-auto border-b border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-700 dark:text-slate-200">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={tplFilter}
              onChange={(e) => setTplFilter(e.target.value)}
              placeholder={t("テンプレートを検索")}
              aria-label={t("テンプレートを検索")}
              className="min-w-0 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none ring-emerald-600 focus:ring-2"
            />
            <input
              value={tplInput}
              onChange={(e) => setTplInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") addTpl();
              }}
              placeholder={t("新しいテンプレート")}
              aria-label={t("新しいテンプレート")}
              className="min-w-0 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none ring-emerald-600 focus:ring-2"
            />
            <button
              onClick={addTpl}
              className="rounded-full bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-500"
            >
              {t("追加")}</button>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            {t("タップでコピーして、チャットの入力欄に貼り付けて使います。")}</p>
          <div className="mt-1.5 space-y-1.5">
            {shownTpls.map((x) => (
              <div key={x} className="flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2">
                <button
                  className="min-w-0 flex-1 truncate text-left hover:text-emerald-300"
                  onClick={() => copyTpl(x)}
                  title={x}
                >
                  {copiedTpl === x ? t("コピーしました") : x}
                </button>
                {templates.includes(x) && (
                  <button
                    className="shrink-0 rounded bg-slate-700 px-1.5 py-0.5 text-slate-600 dark:text-slate-300 hover:bg-slate-600"
                    onClick={() => {
                      setTemplates((prev) => {
                        const next = prev.filter((y) => y !== x);
                        try {
                          localStorage.setItem(TPL_KEY, JSON.stringify(next));
                        } catch {
                          /* ignore */
                        }
                        return next;
                      });
                    }}
                    title={t("削除")}
                  >
                    <LucideGlyph name="x" size={14} />
                  </button>
                )}
              </div>
            ))}
            {shownTpls.length === 0 && (
              <p className="text-slate-500">{t("テンプレートがありません。")}</p>
            )}
          </div>
        </div>
      )}
      {panel === "memo" && !focus && (
        <div className="border-b border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-700 dark:text-slate-200">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-600 dark:text-slate-300">{t("話題メモ")}</span>
            <span className="text-[11px] text-slate-500">
              {t("このセッション：")} {Math.floor(sessionSec / 60)} {t("分")} {sessionSec % 60} {t("秒")}
              {usageLog.length > 1 && ` ・ ${t("前回開いた日時：")} ${new Date(usageLog[1]).toLocaleString()}`}
            </span>
            <span className="flex-1" />
            <button
              onClick={exportMemo}
              className="rounded bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-700"
            >
              {t("メモを書き出す")}</button>
          </div>
          <textarea
            value={memo}
            onChange={(e) => {
              setMemo(e.target.value);
              try {
                localStorage.setItem(MEMO_KEY, e.target.value);
              } catch {
                /* ignore */
              }
            }}
            className="h-24 w-full resize-none rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-sm text-slate-800 dark:text-slate-100 outline-none ring-emerald-600 focus:ring-2"
            placeholder={t("話したいことの下書き")}
            aria-label={t("話したいことの下書き")}
          />
        </div>
      )}
      {authBlocked && (
        <div className="border-b border-amber-700/60 bg-amber-900/40 px-3 py-1.5 text-xs leading-relaxed text-amber-200">
          {dev
            ? <I18nText jp={"ログイン画面は表示できていますが、住宅回線経由でも認証サーバが ログイン開始を拒否しています（Authentication is unavailable）。 時間をおいて [[icon:refresh-cw]] 再読み込みするか、右上の「[[icon:arrow-up-right]] 通常タブ」をお試しください。"} />
            : <I18nText jp={"ログインを始められませんでした。時間をおいて [[icon:refresh-cw]] 再読み込みするか、右上の「[[icon:arrow-up-right]] 通常タブ」をお試しください。"} />}</div>
      )}
      {homeOffline && !booted && (
        <div className="flex flex-wrap items-center gap-2 border-b border-rose-700/60 bg-rose-900/40 px-3 py-1.5 text-xs leading-relaxed text-rose-200">
          <span className="min-w-0 flex-1">
            {dev
              ? t("Muse は住宅回線に固定されています。住宅回線がオフラインのため、プロキシ経由では muse.ai に接続できません。住宅回線が復帰したら「再試行」を押してください。")
              : t("Muse は住宅回線に固定されています。住宅回線がオフラインのため接続できません。復帰したら「再試行」を押してください。")}
          </span>
          <button
            className="shrink-0 rounded bg-rose-700 px-2.5 py-1 font-medium text-white hover:bg-rose-600"
            onClick={reload}
          >
            {t("再試行")}</button>
        </div>
      )}
      <div className="relative flex-1">
        {proxyState === "error" ? (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-50 dark:bg-slate-900 px-6 text-center text-slate-600 dark:text-slate-300">
            <div className="text-4xl">🍵</div>
            <div className="text-sm">
              {dev ? t("プロキシの初期化に失敗しました。") : t("読み込みに失敗しました。")}{dev && proxyError && (
                <span className="mt-1 block text-xs text-slate-500">{proxyError}</span>
              )}
            </div>
            <button
              className="rounded bg-emerald-600 px-3 py-1.5 text-sm text-white hover:bg-emerald-500"
              onClick={retryProxy}
            >
              {t("再試行")}</button>
            <button
              className="text-xs text-slate-500 dark:text-slate-400 underline hover:text-slate-700 dark:text-slate-200"
              onClick={() => window.open(MUSE_URL, "_blank", "noopener")}
            >
              {t("muse.ai を通常タブで開く")}</button>
          </div>
        ) : (
          <>
            {!booted && !homeOffline && (
              <>
                <ProxyProgressBar />
                <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex max-w-[88%] flex-col items-start gap-1.5">
                  <div className="flex items-center gap-2 rounded-full bg-slate-900/85 py-1.5 pl-2.5 pr-3 text-slate-700 dark:text-slate-200 shadow-lg">
                    <span className="text-base leading-none">🍵</span>
                    <span className="text-xs">
                      {proxyState === "starting"
                        ? dev
                          ? t("プロキシを準備中…")
                          : t("読み込み中…")
                        : t("muse.ai を読み込み中…")}
                    </span>
                  </div>
                  {slow && proxyState === "ready" && (
                    <div className="max-w-sm rounded-xl bg-slate-900/85 px-3 py-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 shadow-lg">
                      {dev
                        ? t("プロキシ経由では読み込みに時間がかかることがあります。そのままお待ちください。")
                        : t("読み込みに時間がかかることがあります。そのままお待ちください。")}
                    </div>
                  )}
                </div>
              </>
            )}
            <div
              className="h-full w-full"
              style={{
                transform: zoom !== 1 ? `scale(${zoom})` : undefined,
                transformOrigin: "top left",
                width: zoom !== 1 ? `${100 / zoom}%` : undefined,
                height: zoom !== 1 ? `${100 / zoom}%` : undefined,
              }}
            >
            <ProxyFrame
              key={mountKey}
              ref={frameRef}
              initialUrl={MUSE_URL}
              initialEngine={initialEngine}
              bridge="ocha"
              probeSelectors={[LOGIN_SELECTOR]}
              probeTexts={[LOGIN_TEXT, AUTH_DEAD_TEXT]}
              probeIntervalMs={3000}
              allow="autoplay; fullscreen; clipboard-write; microphone; camera"
              title="Muse (muse.ai)"
              className="h-full w-full border-0"
              onState={(phase, error) => {
                setProxyState(phase);
                if (error) setProxyError(error);
                if (phase === "ready") startedAtRef.current = Date.now();
              }}
              onProbe={handleProbe}
            />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Restricted app (lib/rx, 2026-12-07 owner instruction): the Muse
 * app is Pro-only, gated exactly like the Linux app. The app body
 * (OchaImpl above — ProxyFrame, probes, the whole connection stack)
 * is only mounted for entitled users; without the entitlement the
 * window shows only the gate screen with the unlock panel. `ready`
 * gates the loading state so an entitled user never sees the gate
 * flash before verification settles. The residential pinning itself
 * is unchanged and applies as before once the app is open.
 */
export default function OchaMain() {
  const { pro, ready } = usePro();
  const [gatePanelOpen, setGatePanelOpen] = useState(false);
  if (!ready) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-50 text-sm text-slate-500 dark:bg-slate-900 dark:text-slate-400">
        {t("読み込み中…")}
      </div>
    );
  }
  if (!pro) {
    return (
      <div className="flex h-full flex-col items-center gap-3 overflow-y-auto bg-slate-50 px-6 py-10 text-center text-slate-700 dark:bg-slate-900 dark:text-slate-200">
        <span className="text-3xl">🍵</span>
        <p className="text-sm">{t("Muse は現在制限されています")}</p>
        {gatePanelOpen ? (
          <div className="w-full max-w-md text-left">
            <RxUnlockPanel />
          </div>
        ) : (
          <button
            onClick={() => setGatePanelOpen(true)}
            className="rounded bg-slate-700 px-4 py-2 text-sm text-slate-100 hover:bg-slate-600"
          >
            {t("制限を解除する")}
          </button>
        )}
      </div>
    );
  }
  return <OchaImpl />;
}
