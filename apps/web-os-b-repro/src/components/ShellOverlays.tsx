import { useEffect, useRef } from "react";
import { markWhatsNewAutoOpened, onWhatsNewLanded } from "../lib/appUpdates";
import { acceptUpdatePrompt, closeUpdatePrompt, useUpdatePrompt } from "../lib/updatePrompt";
import { useBgDownload } from "../lib/bgDownload";
import { useWindowManager } from "../wm/WindowManager";
import { openWhatsNewWindow } from "../apps/WhatsNewApp";

/**
 * Shell-level overlays that live above the desktop / phone shell
 * (rendered by Desktop's wrapper, inside the window manager):
 *
 *  - WhatsNewAutoOpener: when lib/appUpdates reports that a new
 *    build has landed since the previous startup, open the What's
 *    New window once for that build and record the auto-open so it
 *    never repeats (however the window gets closed).
 *  - UpdatePromptDialog: the "back online — download in the
 *    background?" card from lib/updatePrompt. Accepting turns the
 *    card into a progress view; the download itself never blocks
 *    or reloads the session.
 */

export function WhatsNewAutoOpener() {
  const wm = useWindowManager();
  const wmRef = useRef(wm);
  wmRef.current = wm;
  useEffect(
    () =>
      onWhatsNewLanded((buildId) => {
        markWhatsNewAutoOpened(buildId);
        openWhatsNewWindow(wmRef.current);
      }),
    [],
  );
  return null;
}

export function UpdatePromptDialog() {
  const prompt = useUpdatePrompt();
  const bg = useBgDownload();
  if (!prompt) return null;

  const downloading = prompt.accepted && bg.buildId === prompt.buildId && bg.status === "downloading";
  const done = prompt.accepted && bg.buildId === prompt.buildId && bg.status === "done";
  const failed = prompt.accepted && bg.buildId === prompt.buildId && bg.status === "error";
  const pct = bg.total > 0 ? Math.min(100, Math.round((bg.done / bg.total) * 100)) : 0;

  return (
    <div className="fixed inset-0 z-[10002] flex items-end justify-center bg-black/50 p-4 sm:items-center">
      <div className="w-full max-w-md rounded-3xl bg-slate-900 p-6 text-slate-100 shadow-2xl ring-1 ring-white/15">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sky-500/15 text-2xl ring-1 ring-sky-400/30">
            📥
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-bold leading-snug">
              {done
                ? "ダウンロードが完了しました"
                : prompt.kind === "new-build"
                  ? "新しいバージョンがあります"
                  : "オフライン用データの不足分があります"}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-400">
              {done
                ? "次回起動した時に新しいバージョンが当たります。"
                : downloading
                  ? "バックグラウンドでダウンロードしています。このまま使い続けられます。"
                  : failed
                    ? "ダウンロードに失敗しました。接続を確認して、もう一度お試しください。"
                    : prompt.kind === "new-build"
                      ? "オンラインに戻りました。新しいバージョンをバックグラウンドでダウンロードしますか？ 今の作業はそのまま続けられます。"
                      : "オンラインに戻りました。オフラインでも使えるよう、不足分のデータをバックグラウンドでダウンロードしますか？"}
            </p>
          </div>
        </div>

        {(downloading || done) && (
          <div className="mt-4">
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-sky-500 transition-[width] duration-150"
                style={{ width: `${done ? 100 : pct}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs tabular-nums text-slate-400">
              {bg.done} / {bg.total} ファイル ・ {done ? 100 : pct}%
            </p>
          </div>
        )}

        <div className="mt-5 flex gap-2">
          {!prompt.accepted && !failed && (
            <>
              <button
                onClick={() => closeUpdatePrompt()}
                className="flex-1 rounded-full bg-white/10 px-4 py-3 text-sm font-semibold text-slate-200 hover:bg-white/20"
              >
                あとで
              </button>
              <button
                onClick={() => acceptUpdatePrompt()}
                className="flex-1 rounded-full bg-sky-600 px-4 py-3 text-sm font-semibold text-white hover:bg-sky-500"
              >
                ダウンロードする
              </button>
            </>
          )}
          {failed && (
            <>
              <button
                onClick={() => closeUpdatePrompt()}
                className="flex-1 rounded-full bg-white/10 px-4 py-3 text-sm font-semibold text-slate-200 hover:bg-white/20"
              >
                閉じる
              </button>
              <button
                onClick={() => acceptUpdatePrompt()}
                className="flex-1 rounded-full bg-sky-600 px-4 py-3 text-sm font-semibold text-white hover:bg-sky-500"
              >
                もう一度試す
              </button>
            </>
          )}
          {(downloading || done) && (
            <button
              onClick={() => closeUpdatePrompt()}
              className="flex-1 rounded-full bg-white/10 px-4 py-3 text-sm font-semibold text-slate-200 hover:bg-white/20"
            >
              {downloading ? "閉じる（裏で続行）" : "閉じる"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
