import { useCallback, useEffect, useRef, useState } from "react";

/**
 * おちゃこAI — the user's own self-built chat AI ("おちゃこ"), whose
 * canonical home is the public site https://taturatu.github.io/ochako-web/
 * (ONNX model tamasann/ochako-v3 on HuggingFace, inference fully in the
 * browser). The site sends no X-Frame-Options / CSP frame-ancestors
 * (verified 2026-11-25), so this app shows the real site inside a Web OS
 * window — the single source of truth stays on the public site, and
 * model updates there apply here automatically.
 *
 * Why the `credentialless` attribute: Web OS is served with
 * Cross-Origin-Embedder-Policy: credentialless (needed for v86's
 * crossOriginIsolated). Under COEP, a plain cross-origin iframe document
 * is blocked (net::ERR_BLOCKED_BY_RESPONSE — the subframe's missing
 * Cross-Origin-Resource-Policy "defaults to same-origin by COEP",
 * measured 2026-11-25). Marking the iframe `credentialless` makes
 * Chrome load it in a credentialless context, which is allowed.
 * Trade-off of that mode: the framed site's storage (cookies,
 * localStorage, Cache Storage) is ephemeral, so the site's
 * "save the model in the browser" option does not persist across
 * window opens — the model may download again next time. The
 * "↗ 公開サイト" button opens the full site in a normal tab where
 * saving works as designed.
 *
 * This file is only the wrapper (header + iframe); the chat UI and the
 * model are the public site's own implementation, not written here.
 */
const SITE_URL = "https://taturatu.github.io/ochako-web/";

export default function OchakoApp() {
  const [loaded, setLoaded] = useState(false);
  const [frameKey, setFrameKey] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // Set `credentialless` BEFORE assigning src: the attribute only takes
  // effect for navigations started after it is present.
  useEffect(() => {
    const f = iframeRef.current;
    if (!f) return;
    f.setAttribute("credentialless", "");
    f.src = SITE_URL;
  }, [frameKey]);

  const reload = useCallback(() => {
    setLoaded(false);
    setFrameKey((k) => k + 1);
  }, []);

  return (
    <div className="flex h-full flex-col bg-[#f7f5f2]">
      <div className="flex items-center gap-2 border-b border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300">
        <span className="text-sm">🤖</span>
        <span className="font-semibold text-slate-100">おちゃこAI</span>
        <span className="hidden text-slate-400 md:inline">
          （自作モデル / ブラウザ内で推論）
        </span>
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
          onClick={() => window.open(SITE_URL, "_blank", "noopener")}
          title="公開サイトを新しいタブで開く（モデルの保存はこちらが確実です）"
        >
          ↗ 公開サイト
        </button>
      </div>
      <div className="relative flex-1">
        {!loaded && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 text-slate-500">
            <div className="text-4xl">🤖</div>
            <div className="text-sm">おちゃこAIを読み込み中…</div>
            <div className="max-w-sm px-4 text-center text-xs text-slate-400">
              初回はモデルのダウンロードと読み込み方法の選択があります。そのままお待ちください。
            </div>
          </div>
        )}
        <iframe
          key={frameKey}
          ref={iframeRef}
          title="おちゃこAI（ブラウザ版）"
          className="h-full w-full border-0"
          onLoad={() => setLoaded(true)}
          allow="clipboard-write"
        />
      </div>
    </div>
  );
}
