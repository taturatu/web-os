import { Component, type ReactNode } from "react";
import {
  hardRecoverFromChunkFailure,
  isChunkLoadError,
  reportChunkFailure,
} from "../lib/chunkRecovery";
import { isDevMode } from "../lib/devMode";

import { t } from "../lib/i18n";
import { LucideGlyph } from "./AppIcon";
/**
 * Per-app error boundary.
 *
 * Pack apps are loaded with React.lazy; if a chunk fetch fails (e.g. a
 * new deployment replaced the hashed assets while this tab was open),
 * the rejected import used to propagate all the way up and unmount the
 * ENTIRE OS to a blank white page. The same applied to any render-time
 * throw inside an app. This boundary confines the failure to the app's
 * own window and offers a full reload, which picks up the fresh assets.
 */
export class AppErrorBoundary extends Component<
  { appId: string; children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(`[webos] app "${this.props.appId}" crashed:`, error);
    // A stale-tab chunk failure heals best with a full reload onto the
    // fresh build — hand it to the central recovery policy (reloads
    // once, then escalates to a persistent banner instead of looping).
    // The fallback UI below stays as the last resort if the reload was
    // already spent.
    if (isChunkLoadError(error)) reportChunkFailure("app-error-boundary");
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-3 bg-slate-900 px-6 text-center text-slate-200">
          <div className="text-3xl"><LucideGlyph name="triangle-alert" size={30} /></div>
          <div className="text-sm font-medium">
            {t("アプリの読み込みに失敗しました")}</div>
          <p className="max-w-sm text-xs leading-relaxed text-slate-400">
            {t("更新でファイルが入れ替わったか、一時的な読み込みエラーの可能性があります。ページを再読み込みすると直ることがあります。")}</p>
          <button
            className="rounded bg-sky-600 px-3 py-1.5 text-sm text-white hover:bg-sky-500"
            onClick={() => {
              // A chunk-load failure can be a poisoned SW cache entry
              // that a plain reload replays forever (2026-12-14
              // incident); purge the shell/key caches before
              // reloading. Any other error keeps the plain reload.
              if (isChunkLoadError(this.state.error)) {
                void hardRecoverFromChunkFailure();
              } else {
                window.location.reload();
              }
            }}
          >
            {t("ページを再読み込み")}</button>
          {/* Raw error text is a developer-mode detail (lib/devMode
              policy: no mechanism/raw errors by default). */}
          {isDevMode() && (
            <p className="max-w-sm break-all text-xs text-slate-400">
              {String(this.state.error?.message || this.state.error)}
            </p>
          )}
        </div>
      );
    }
    return this.props.children;
  }
}
