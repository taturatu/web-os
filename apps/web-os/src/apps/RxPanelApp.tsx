/**
 * Shell-side wrapper for the standalone Pro unlock window. The
 * implementation lives in RxPanelHost and is loaded lazily on
 * purpose: the unlock panel pulls in entitlement modules that
 * must only ship in the encrypted chunks, never in the plaintext
 * shell closure (same reasoning as OchaApp).
 */
import { Suspense, lazy } from "react";

const RxPanelHost = lazy(() => import("./RxPanelHost"));

export default function RxPanelApp() {
  return (
    <Suspense
      fallback={
        <div className="flex h-full items-center justify-center bg-slate-50 dark:bg-slate-900">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-500 border-t-transparent" />
        </div>
      }
    >
      <RxPanelHost />
    </Suspense>
  );
}
