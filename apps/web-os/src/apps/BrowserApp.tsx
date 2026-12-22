/**
 * Shell-side wrapper for the web browser. The implementation lives
 * in BrowserMain and is loaded lazily on purpose: the browser's
 * restricted-route support pulls in modules that must only ship in
 * the encrypted chunks, never in the plaintext shell closure.
 * The shell-safe constants SetupWizard needs are re-exported from
 * browserShared (no entitlement code in that module).
 */
import { Suspense, lazy } from "react";

export {
  SEARCH_ENGINES,
  loadSearchEngine,
  normalizeInput,
  START_PAGE_URL,
  type SearchEngineId,
} from "./browserShared";

const BrowserMain = lazy(() => import("./BrowserMain"));

export default function BrowserApp() {
  return (
    <Suspense
      fallback={
        <div
          className="flex h-full items-center justify-center bg-[#dee1e6]"
          role="status"
          aria-label="ブラウザを読み込み中"
        >
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-400 border-t-transparent" />
        </div>
      }
    >
      <BrowserMain />
    </Suspense>
  );
}
