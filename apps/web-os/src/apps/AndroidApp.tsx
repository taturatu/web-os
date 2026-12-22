/**
 * Shell-side wrapper for the Android app. The implementation lives
 * in AndroidMain and is loaded lazily on purpose: its entitlement
 * check pulls in modules that must only ship in the encrypted
 * chunks, never in the plaintext shell closure (same pattern as
 * LinuxApp).
 */
import { Suspense, lazy } from "react";

const AndroidMain = lazy(() => import("./AndroidMain"));

export default function AndroidApp() {
  return (
    <Suspense
      fallback={
        <div className="flex h-full items-center justify-center bg-slate-950">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-500 border-t-transparent" />
        </div>
      }
    >
      <AndroidMain />
    </Suspense>
  );
}
