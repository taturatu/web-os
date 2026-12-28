/**
 * Shell-side wrapper for the web browser. The implementation lives
 * in BrowserMain and is loaded lazily on purpose: the browser's
 * restricted-route support pulls in modules that must only ship in
 * the encrypted chunks, never in the plaintext shell closure.
 * The shell-safe constants SetupWizard needs are re-exported from
 * browserShared (no entitlement code in that module).
 *
 * The load goes through LazyRetryApp (app-load-retry2, 2026-12-28)
 * instead of React.lazy: a failed chunk load used to be cached on
 * the module-level lazy object forever, so reopening the browser
 * kept failing until a full page reload.
 */
import LazyRetryApp from "../components/LazyRetryApp";

export {
  SEARCH_ENGINES,
  loadSearchEngine,
  normalizeInput,
  START_PAGE_URL,
  type SearchEngineId,
} from "./browserShared";

const loadBrowserMain = () => import("./BrowserMain");

export default function BrowserApp() {
  return (
    <LazyRetryApp
      load={loadBrowserMain}
      exportName="default"
      label="browser-app-load"
      fallback={
        <div
          className="flex h-full items-center justify-center bg-[#dee1e6]"
          role="status"
          aria-label="ブラウザを読み込み中"
        >
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-400 border-t-transparent" />
        </div>
      }
    />
  );
}
