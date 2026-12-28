/**
 * Shell-side wrapper for the Muse app. The implementation lives
 * in OchaMain and is loaded lazily on purpose: its entitlement
 * check pulls in modules that must only ship in the encrypted
 * chunks, never in the plaintext shell closure.
 *
 * The load goes through LazyRetryApp (app-load-retry2, 2026-12-28)
 * instead of React.lazy: a failed chunk load used to be cached on
 * the module-level lazy object forever, so reopening the app kept
 * failing until a full page reload.
 */
import LazyRetryApp from "../components/LazyRetryApp";

const loadOchaMain = () => import("./OchaMain");

export default function OchaApp() {
  return (
    <LazyRetryApp
      load={loadOchaMain}
      exportName="default"
      label="ocha-app-load"
      errorClassName="bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200"
      fallback={
        <div className="flex h-full items-center justify-center bg-slate-50 dark:bg-slate-900">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-500 border-t-transparent" />
        </div>
      }
    />
  );
}
