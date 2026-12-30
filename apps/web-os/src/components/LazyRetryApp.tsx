/**
 * Retry-capable lazy host for the shell-side app wrappers
 * (app-load-retry2, 2026-12-28).
 *
 * The six shell wrappers (BrowserApp, LinuxApp, AndroidApp, OchaApp,
 * RxPanelApp, ServiceApp) used `React.lazy(() => import("./XxxMain"))`
 * created once at module top level. React.lazy caches the loader's
 * rejection on that lazy object FOREVER: one failed chunk load
 * (network flap, SW 504 "offline: asset not cached", a swallowed
 * vite:preloadError that resolved `undefined` and made the export
 * read throw) and every later open of the app reused the same dead
 * lazy object — until a full page reload. Closing and reopening the
 * window never helped.
 *
 * This host keeps no failure state at module level. Every window
 * open (a fresh mount) and every press of 再試行 starts a new managed
 * load through lib/loadRetry (bounded in-place retries with backoff,
 * SW shell-cache eviction of the failed chunk, and a manifest poll),
 * so the app heals on the next open once the transient failure is
 * gone. If every attempt fails, the window shows a plain failure
 * note with 再試行 / ページを再読み込み (never raw error text) and
 * hands the exhausted failure to lib/chunkRecovery — the same
 * escalation the pack hosts in Desktop.tsx use.
 *
 * Shell-safe: imports only react, lib/loadRetry (already in the
 * shell closure via Desktop), lib/chunkRecovery, lib/i18n and
 * AppIcon. The app implementation itself stays a lazy chunk.
 */
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { loadPackComponent } from "../lib/loadRetry";
import { reportChunkFailure } from "../lib/chunkRecovery";
import { t } from "../lib/i18n";
import { LucideGlyph } from "./AppIcon";

export interface LazyRetryAppProps {
  /** Loads the implementation module (a lazy dynamic import). */
  load: () => Promise<Record<string, unknown>>;
  /** Named export of the component (default: "default"). */
  exportName?: string;
  /** Props handed to the loaded component (e.g. ServiceApp's service). */
  componentProps?: Record<string, unknown>;
  /** Shown while the implementation chunk is on its way. */
  fallback: ReactNode;
  /** Background/text classes of the failure panel (matches the app's look). */
  errorClassName?: string;
  /** Source label used in chunk-recovery logs. */
  label?: string;
}

export default function LazyRetryApp({
  load,
  exportName = "default",
  componentProps,
  fallback,
  errorClassName = "bg-slate-950 text-slate-200",
  label = "lazy-app-load",
}: LazyRetryAppProps) {
  const [Comp, setComp] = useState<ComponentType<Record<string, unknown>> | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    loadPackComponent(load, exportName, label)
      .then((c) => {
        if (alive) setComp(() => c as ComponentType<Record<string, unknown>>);
      })
      .catch(() => {
        if (!alive) return;
        setFailed(true);
        // The managed retries are exhausted. Escalate like the pack
        // hosts do: chunkRecovery reloads once / shows its banner,
        // and this window's 再試行 stays available for a later try.
        reportChunkFailure(label);
      });
    return () => {
      alive = false;
    };
  }, [load, exportName, attempt, label]);

  if (Comp) {
    return <Comp {...(componentProps ?? {})} />;
  }
  if (failed) {
    return (
      <div
        className={`flex h-full flex-col items-center justify-center gap-3 px-6 text-center ${errorClassName}`}
      >
        <div className="text-3xl">
          <LucideGlyph name="triangle-alert" size={30} />
        </div>
        <div className="text-sm font-medium">{t("アプリの読み込みに失敗しました")}</div>
        <p className="max-w-sm text-xs leading-relaxed opacity-75">
          {t("一時的な読み込みエラーの可能性があります。再試行してください。")}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            className="rounded bg-sky-600 px-3 py-1.5 text-sm text-white hover:bg-sky-500"
            onClick={() => {
              setComp(null);
              setFailed(false);
              setAttempt((a) => a + 1);
            }}
          >
            {t("再試行")}
          </button>
          <button
            type="button"
            className="rounded bg-slate-700 px-3 py-1.5 text-sm text-slate-100 hover:bg-slate-600"
            onClick={() => window.location.reload()}
          >
            {t("ページを再読み込み")}
          </button>
        </div>
      </div>
    );
  }
  return <>{fallback}</>;
}
