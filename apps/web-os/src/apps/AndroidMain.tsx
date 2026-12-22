import { useCallback, useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { t } from "../lib/i18n";
import "./i18n/AndroidApp";
/**
 * Android app: a REAL Android 17 (LineageOS 24) running in the
 * browser, provided by the external wasmdroid service
 * (https://wasmdroid.dev, open source — MIT; built on unkernel,
 * the same kernel-to-Wasm family as the Linux app).
 *
 * Why an embed, and why this exact iframe shape (all measured
 * 2026-12-08, see the progress log):
 *  - Self-hosting wasmdroid was rejected: the upstream repo does
 *    not ship the built Android image (~900 MB), the Android
 *    kernel bundle, or the pre-booted snapshot sets ("made with
 *    test tools that are not in this repo yet"), so there is
 *    nothing reproducible to host; our own Linux host runs the
 *    stock unkernel kernel, not the Android variant (binder /
 *    BPF / touch + the virgl GL stack).
 *  - wasmdroid.dev sends Cross-Origin-Resource-Policy:
 *    same-origin, and the Web OS shell sends COEP:
 *    credentialless — a plain iframe is therefore blocked by the
 *    browser (ERR_BLOCKED_BY_RESPONSE, measured). A
 *    `credentialless` iframe loads it, and the
 *    allow="cross-origin-isolated" delegation (the same token the
 *    Linux host uses) gives the framed page SharedArrayBuffer,
 *    which wasmdroid requires for its 4-CPU boot: with the token
 *    the page passes its own capability checks, without it the
 *    page refuses with a "shared memory needs a cross-origin
 *    isolated page" message (both measured).
 *  - Trade-off of credentialless: the framed origin's storage
 *    (OPFS — where wasmdroid keeps the ~620 MB first-run download
 *    and the phone's data) lives in an ephemeral partition, so
 *    after a browser restart the download may have to happen
 *    again. The start screen says so, and offers "open in a new
 *    tab" for the fully persistent top-level experience.
 *
 * Open to everyone (2026-12-12, owner decision): the former
 * lib/rx launch gate was removed, so the frame mounts for any
 * user, like the Linux app.
 */

const WASMDROID_URL = "https://wasmdroid.dev/";

export default function AndroidMain() {
  const [phase, setPhase] = useState<"info" | "running">("info");
  const [mountKey, setMountKey] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  // The credentialless attribute must be present before the frame
  // starts navigating, so the src is only assigned here, after the
  // attribute is set — never as a JSX attribute.
  useEffect(() => {
    const el = iframeRef.current;
    if (!el || phase !== "running") return;
    el.setAttribute("credentialless", "");
    el.src = WASMDROID_URL;
  }, [phase, mountKey]);

  const start = useCallback(() => setPhase("running"), []);
  const reload = useCallback(() => setMountKey((k) => k + 1), []);
  const backToInfo = useCallback(() => setPhase("info"), []);

  return (
    <div className="relative flex h-full flex-col bg-slate-950 text-slate-200">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2 bg-slate-900 px-3 py-2 text-sm">
        <span className="inline-flex items-center gap-1 font-medium"><LucideGlyph name="bot" size={14} /> Android</span>
        <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-300">
          wasmdroid
        </span>
        <span className="min-w-0 flex-1 truncate text-[11px] text-slate-400">
          {phase === "running"
            ? t("外部サービス wasmdroid.dev を表示しています")
            : t("停止中")}
        </span>
        {phase === "running" ? (
          <>
            <button
              onClick={reload}
              className="rounded bg-sky-700 px-3 py-1 text-xs text-slate-100 hover:bg-sky-600"
            >
              {t("再読み込み")}
            </button>
            <button
              onClick={backToInfo}
              className="rounded bg-slate-700 px-3 py-1 text-xs text-slate-100 hover:bg-slate-600"
            >
              {t("説明")}
            </button>
          </>
        ) : null}
        <a
          href={WASMDROID_URL}
          target="_blank"
          rel="noreferrer"
          className="rounded bg-slate-700 px-3 py-1 text-xs text-slate-100 hover:bg-slate-600"
        >
          {t("新しいタブで開く")}
        </a>
      </div>

      {/* framed service / info screen */}
      <div className="relative min-h-0 flex-1">
        {phase === "running" ? (
          <iframe
            key={mountKey}
            ref={iframeRef}
            title="Android (wasmdroid)"
            // Delegates cross-origin isolation to the framed
            // document (see the header comment): wasmdroid sends
            // its own COOP/COEP, but Chrome only makes a
            // cross-origin iframe cross-origin isolated — and thus
            // SharedArrayBuffer available — when the embedder
            // grants it via this allow token.
            allow="cross-origin-isolated"
            className="absolute inset-0 h-full w-full border-0"
          />
        ) : (
          <div className="absolute inset-0 overflow-y-auto bg-slate-950/95 p-4">
            <div className="mx-auto max-w-xl">
              <h2 className="text-base font-semibold">{t("Android について")}</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                {t(
                  "本物の Android 17（LineageOS 24）がブラウザの中でそのまま動きます。外部サービス wasmdroid.dev の画面をこのウィンドウに表示する仕組みで、Android 本体は端末上のブラウザの中で実行されます（クラウドのスマホではありません）。APK ファイルを Android の画面へドラッグ＆ドロップすると、そのままインストールして実行できます。",
                )}
              </p>

              <h3 className="mt-4 text-xs font-bold text-slate-300">{t("使う前に（大事な制限）")}</h3>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[11px] leading-relaxed text-slate-400">
                <li>
                  {t(
                    "初回は約620MBをダウンロードします（提供元 wasmdroid.dev から）。2回目以降は端末内に保持されますが、この表示方法の都合で、ブラウザを再起動すると再ダウンロードになる場合があります。しっかり使いたいときは「新しいタブで開く」から直接開くのがおすすめです。",
                  )}
                </li>
                <li>{t("タブのメモリを約3GB使います。メモリに余裕のある端末で使ってください。")}</li>
                <li>
                  {t(
                    "対応ブラウザは PC の Chrome / Edge と、Android の Chrome です。iPhone / iPad では動きません。",
                  )}
                </li>
                <li>{t("実行できるのは arm64 用の APK だけです。")}</li>
                <li>
                  {t(
                    "Android の中からのインターネットは提供元のプロキシ経由です（Web のポートのみ・速度制限あり）。最初に提供元側の認証（CAPTCHA）が出ることがあります。",
                  )}
                </li>
                <li>
                  {t(
                    "このサービスは Web OS の外部のものです。提供元の都合で予告なく止まったり変わったりすることがあります。",
                  )}
                </li>
              </ul>

              <button
                onClick={start}
                className="mt-5 w-full rounded bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-500"
              >
                {t("Android を起動")}
              </button>

              <p className="mt-4 text-[10px] leading-relaxed text-slate-500">
                {t(
                  "wasmdroid はオープンソース（MIT ライセンス）のプロジェクトで、Linux カーネルを WebAssembly 化した unkernel の上で Android を動かしています。Android イメージには LineageOS と F-Droid のアプリが含まれ、それぞれのライセンスに従います。",
                )}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
