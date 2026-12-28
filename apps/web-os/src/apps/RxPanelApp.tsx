/**
 * Shell-side wrapper for the standalone Pro unlock window. The
 * implementation lives in RxPanelHost and is loaded lazily on
 * purpose: the unlock panel pulls in entitlement modules that
 * must only ship in the encrypted chunks, never in the plaintext
 * shell closure (same reasoning as OchaApp).
 *
 * The load goes through LazyRetryApp (app-load-retry2, 2026-12-28)
 * instead of React.lazy: a failed chunk load used to be cached on
 * the module-level lazy object forever, so reopening the window kept
 * failing until a full page reload.
 */
import LazyRetryApp from "../components/LazyRetryApp";

const loadRxPanelHost = () => import("./RxPanelHost");

export default function RxPanelApp() {
  return (
    <LazyRetryApp
      load={loadRxPanelHost}
      exportName="default"
      label="rxpanel-app-load"
      errorClassName="bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200"
      fallback={
        <div className="flex h-full items-center justify-center bg-slate-50 dark:bg-slate-900">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-500 border-t-transparent" />
        </div>
      }
    />
  );
}
