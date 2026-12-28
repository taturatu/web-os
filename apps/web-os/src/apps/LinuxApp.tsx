/**
 * Shell-side wrapper for the Linux app. The implementation lives
 * in LinuxMain and is loaded lazily on purpose: its entitlement
 * check pulls in modules that must only ship in the encrypted
 * chunks, never in the plaintext shell closure.
 *
 * The load goes through LazyRetryApp (app-load-retry2, 2026-12-28)
 * instead of React.lazy: a failed chunk load used to be cached on
 * the module-level lazy object forever, so reopening the app kept
 * failing until a full page reload.
 */
import LazyRetryApp from "../components/LazyRetryApp";

const loadLinuxMain = () => import("./LinuxMain");

export default function LinuxApp() {
  return (
    <LazyRetryApp
      load={loadLinuxMain}
      exportName="default"
      label="linux-app-load"
      fallback={
        <div className="flex h-full items-center justify-center bg-slate-950">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-500 border-t-transparent" />
        </div>
      }
    />
  );
}
