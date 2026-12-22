/**
 * Shell-side wrapper for the Linux app. The implementation lives
 * in LinuxMain and is loaded lazily on purpose: its entitlement
 * check pulls in modules that must only ship in the encrypted
 * chunks, never in the plaintext shell closure.
 */
import { Suspense, lazy } from "react";

const LinuxMain = lazy(() => import("./LinuxMain"));

export default function LinuxApp() {
  return (
    <Suspense
      fallback={
        <div className="flex h-full items-center justify-center bg-slate-950">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-500 border-t-transparent" />
        </div>
      }
    >
      <LinuxMain />
    </Suspense>
  );
}
