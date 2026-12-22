import { useMemo, useRef } from "react";
import { useDevProjects } from "../lib/devProjects";
import { composeProjectHtml } from "../lib/devCompose";
import { useWebosBridgeHost } from "../lib/webosHost";

import { t } from "../lib/i18n";
import "./i18n/UserAppRunner";
/**
 * Runs a Dev Studio project as an installed app. The project runs
 * in a sandboxed iframe (scripts allowed, NO same-origin): the
 * app cannot reach the OS's storage or DOM, and the OS cannot be
 * broken by app code. The document is composed from the project
 * files exactly like the studio preview, minus the console
 * bridge. Live: editing the project in the studio updates the
 * running app on the next open (and via the projects subscription
 * while it is open).
 *
 * The composed document DOES carry the OS API bridge
 * (lib/devCompose.ts): inside the app, `window.webos` offers
 * toast / beep / per-app persistent data / getUser / openApp.
 * All calls arrive here as postMessage requests and are served
 * by lib/webosHost.ts, which only trusts messages whose source
 * is exactly this iframe's contentWindow and validates every
 * argument — the sandbox stays fully in force.
 */
export default function UserAppRunner({ projectId }: { projectId: string }) {
  const projects = useDevProjects();
  const project = projects.find((p) => p.id === projectId) ?? null;
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  useWebosBridgeHost(iframeRef, project);
  const srcDoc = useMemo(
    () => (project ? composeProjectHtml(project) : ""),
    [project],
  );

  if (!project) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-slate-900 px-6 text-center text-slate-300">
        <span className="text-4xl">🧩</span>
        <p className="text-sm font-semibold">{t("アプリが見つかりません")}</p>
        <p className="max-w-sm text-xs leading-relaxed text-slate-500">
          {t("このアプリのプロジェクトは削除されたか、登録が解除されています。開発スタジオでプロジェクトの状態を確認してください。")}</p>
      </div>
    );
  }

  return (
    <iframe
      ref={iframeRef}
      title={project.name}
      srcDoc={srcDoc}
      sandbox="allow-scripts allow-modals allow-forms allow-pointer-lock allow-presentation"
      className="h-full w-full border-0 bg-white"
    />
  );
}
