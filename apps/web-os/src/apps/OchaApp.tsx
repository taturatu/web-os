/**
 * Shell-side wrapper for the Muse app. The implementation lives
 * in OchaMain and is loaded lazily on purpose: its entitlement
 * check pulls in modules that must only ship in the encrypted
 * chunks, never in the plaintext shell closure.
 */
import { Suspense, lazy } from "react";

const OchaMain = lazy(() => import("./OchaMain"));

export default function OchaApp() {
  return (
    <Suspense
      fallback={
        <div className="flex h-full items-center justify-center bg-slate-50 dark:bg-slate-900">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-500 border-t-transparent" />
        </div>
      }
    >
      <OchaMain />
    </Suspense>
  );
}
