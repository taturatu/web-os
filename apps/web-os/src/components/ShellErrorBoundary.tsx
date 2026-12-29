import { Component, type ReactNode } from "react";
import {
  hardRecoverFromChunkFailure,
  isChunkLoadError,
  reportChunkFailure,
} from "../lib/chunkRecovery";

import { reportCaughtError } from "../lib/errorReporting";
import { t } from "../lib/i18n";
import { LucideGlyph } from "./AppIcon";
/**
 * Top-level boundary around the whole shell (Desktop / PhoneShell).
 *
 * Before this existed, a render-time throw anywhere in the shell —
 * taskbar, start menu, window frame — unmounted the entire React root:
 * a silent white page, with even the UpdateToast gone (it lives in the
 * same tree). Now the failure is contained to a full-screen recovery
 * card with a reload button, and chunk-shaped errors are handed to the
 * central stale-tab recovery policy (lib/chunkRecovery), which reloads
 * onto the fresh build once instead of leaving the user on a corpse
 * tab. UpdateToast is rendered OUTSIDE this boundary (see App.tsx), so
 * update notifications keep working even while the shell is down.
 */
export class ShellErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("[webos] shell crashed:", error);
    reportCaughtError("shell", error, { kind: "react", extra: { appId: "desktop" } });
    if (isChunkLoadError(error)) reportChunkFailure("shell-error-boundary");
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-3 bg-slate-950 px-6 text-center text-slate-200">
          <div className="text-4xl"><LucideGlyph name="triangle-alert" size={36} /></div>
          <div className="text-base font-medium">
            {t("Web OS の表示でエラーが発生しました")}</div>
          <p className="max-w-md text-sm leading-relaxed text-slate-400">
            {t("更新でファイルが入れ替わったか、一時的な読み込みエラーの可能性があります。ページを再読み込みすると最新版で開き直せます（保存済みのデータは消えません）。")}</p>
          <button
            className="rounded bg-sky-600 px-4 py-2 text-sm text-white hover:bg-sky-500"
            onClick={() => {
              // Same poisoned-cache consideration as AppErrorBoundary.
              if (isChunkLoadError(this.state.error)) {
                void hardRecoverFromChunkFailure();
              } else {
                window.location.reload();
              }
            }}
          >
            {t("ページを再読み込み")}</button>
          <p className="max-w-md break-all text-xs text-slate-400">
            {String(this.state.error?.message || this.state.error)}
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}
