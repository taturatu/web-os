import { Component, type ReactNode } from "react";
import { isChunkLoadError, reportChunkFailure } from "../lib/chunkRecovery";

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
          <div className="text-3xl">⚠️</div>
          <div className="text-sm font-medium">
            アプリの読み込みに失敗しました
          </div>
          <p className="max-w-sm text-xs leading-relaxed text-slate-400">
            更新でファイルが入れ替わったか、一時的な読み込みエラーの可能性があります。ページを再読み込みすると直ることがあります。
          </p>
          <button
            className="rounded bg-sky-600 px-3 py-1.5 text-sm text-white hover:bg-sky-500"
            onClick={() => window.location.reload()}
          >
            ページを再読み込み
          </button>
          <p className="max-w-sm break-all text-[10px] text-slate-500">
            {String(this.state.error?.message || this.state.error)}
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}
