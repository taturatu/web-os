import { useAppUpdates, type WhatsNewEntry } from "../lib/appUpdates";
import { useWindowManager } from "../wm/WindowManager";
import type { WhatsNew } from "./whatsnew";

type WindowManagerApi = ReturnType<typeof useWindowManager>;

/**
 * What's New — the post-update showcase window (2026-11-26).
 *
 * Replaces "easy to miss" as the primary surface for release notes:
 * when a silently-applied build lands, the shell auto-opens this
 * window once per build (lib/appUpdates checkLandedWhatsNew). It is
 * a showcase of an update that has ALREADY applied — never a reload
 * prompt. The App Store keeps its compact 「新機能」 section and can
 * reopen this window any time via the 大きく開く button.
 *
 * Content comes from the manifest history kept on the device (the
 * last few builds), newest first. Undismissed entries carry a NEW
 * badge; the 閉じる button dismisses them (the store section then
 * folds them away too) and closes the window.
 */

export function openWhatsNewWindow(wm: WindowManagerApi): void {
  const existing = [...wm.windows].reverse().find((w) => w.appId === "whatsnew");
  if (existing) {
    wm.focusWindow(existing.id);
    return;
  }
  wm.openWindow("whatsnew", "新機能紹介", "✨");
}

export default function WhatsNewApp() {
  const wm = useWindowManager();
  const updates = useAppUpdates();

  const entries: WhatsNewEntry[] = [];
  for (const m of updates.history) {
    if (m.whatsnew) entries.push({ buildId: m.buildId, ...(m.whatsnew as WhatsNew) });
  }
  const pendingIds = new Set(updates.whatsNew.map((w) => w.buildId));

  const close = () => {
    for (const wn of updates.whatsNew) updates.dismissWhatsNew(wn.buildId);
    const mine = [...wm.windows].reverse().find((w) => w.appId === "whatsnew");
    if (mine) wm.closeWindow(mine.id);
  };

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-2xl px-5 pb-6 pt-8 sm:px-8 sm:pt-10">
          {/* hero */}
          <div className="flex flex-col items-center text-center">
            <span className="flex h-20 w-20 items-center justify-center rounded-3xl bg-sky-500/15 text-5xl ring-1 ring-sky-400/30">
              ✨
            </span>
            <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-4xl">
              新機能が届きました
            </h1>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-400">
              Web OS が新しくなりました。追加・改善された内容を紹介します。
              このウィンドウは更新が当たった時に一度だけ開きます。
            </p>
          </div>

          {entries.length === 0 && (
            <p className="mt-10 text-center text-sm text-slate-500">
              まだ新機能紹介はありません。アップデートがあると、ここに表示されます。
            </p>
          )}

          {entries.map((wn) => (
            <section
              key={wn.buildId}
              className="mt-8 rounded-3xl bg-white/[0.04] p-5 ring-1 ring-white/10 sm:p-6"
            >
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-sky-200 sm:text-2xl">
                  アップデート {wn.release}
                </h2>
                {pendingIds.has(wn.buildId) && (
                  <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-[11px] font-bold text-slate-950">
                    NEW
                  </span>
                )}
              </div>
              <ul className="mt-4 space-y-3">
                {wn.notes.map((note, i) => (
                  <li key={i} className="flex gap-3">
                    <span aria-hidden="true" className="mt-0.5 shrink-0 text-lg leading-snug">
                      ✨
                    </span>
                    <span className="text-base leading-relaxed text-slate-200 sm:text-lg sm:leading-relaxed">
                      {note}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          <p className="mt-8 text-center text-xs leading-relaxed text-slate-500">
            過去の紹介は App Store の「✨ 新機能」からいつでも見られます。
          </p>
        </div>
      </div>

      <div className="border-t border-white/10 px-5 py-4">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-center">
          <button
            onClick={close}
            className="w-full rounded-full bg-sky-600 px-8 py-3.5 text-base font-semibold text-white hover:bg-sky-500 sm:w-auto sm:min-w-56"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
