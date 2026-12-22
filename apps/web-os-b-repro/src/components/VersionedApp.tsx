import { useEffect, useRef, useState, type ComponentType } from "react";
import { installedVersionOf } from "../lib/installedApps";
import { latestVersionOf, loadDynamicComponent, updateModeOf } from "../lib/appUpdates";

/**
 * Renders a dynamic app (see DYNAMIC_APPS in apps/appVersions.ts) at
 * the version the user's update settings call for:
 *
 *  - auto (default): the newest known version.
 *  - manual: the version recorded at install / last applied update.
 *
 * The version is captured when the window mounts and never swapped
 * mid-session: if an update lands while the app is open, the open
 * window keeps running its code untouched and the NEXT open uses the
 * new version. No page reload is involved either way — the loader
 * resolves the pack chunk for the wanted version from the build
 * manifest history (old chunks remain available because deployments
 * retain previous builds' assets).
 */
export default function VersionedApp({ appId }: { appId: string }) {
  const targetRef = useRef<string | null>(null);
  if (targetRef.current === null) {
    targetRef.current =
      updateModeOf(appId) === "manual" ? installedVersionOf(appId) : latestVersionOf(appId);
  }
  const [Comp, setComp] = useState<ComponentType | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setComp(null);
    setError(null);
    loadDynamicComponent(appId, targetRef.current as string)
      .then((c) => {
        if (alive) setComp(() => c);
      })
      .catch((e) => {
        if (alive) setError(e);
      });
    return () => {
      alive = false;
    };
  }, [appId, attempt]);

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-slate-950 px-6 text-center text-sm text-slate-300">
        <p>アプリの読み込みに失敗しました{error instanceof Error && error.message ? `（${error.message}）` : ""}</p>
        <button
          className="rounded bg-slate-700 px-4 py-2 text-slate-100 hover:bg-slate-600"
          onClick={() => setAttempt((a) => a + 1)}
        >
          再試行
        </button>
      </div>
    );
  }
  if (!Comp) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-950 text-sm text-slate-300">
        読み込み中…
      </div>
    );
  }
  return <Comp />;
}
