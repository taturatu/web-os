/**
 * Shell-side wrapper for the generic service-frame app. The
 * implementation lives in ServiceMain and is loaded lazily on
 * purpose: its restricted-route support pulls in modules that must
 * only ship in the encrypted chunks, never in the plaintext shell
 * closure.
 *
 * Loading UX (cycle-3 improvement, kept shell-safe — only react and
 * the shell-core i18n module are imported here):
 *  - The fallback names the service being opened (icon / title /
 *    description from the catalogue entry) instead of showing an
 *    anonymous spinner, so a slow chunk load still tells the user
 *    which app is on its way.
 *  - If the implementation chunk has not arrived after 15 s, the
 *    fallback additionally shows a slow-load note and a working
 *    reload button (a full page reload picks up fresh assets —
 *    the same recovery the per-app error boundary offers when a
 *    lazy chunk fails outright). Previously the spinner could sit
 *    forever with no way out short of closing the window.
 */
import { Suspense, lazy, useEffect, useState } from "react";
import { t } from "../lib/i18n";
import AppIcon from "../components/AppIcon";
import type { ServiceDef } from "./services";

const ServiceMain = lazy(() => import("./ServiceMain"));

/** Seconds without the ServiceMain chunk before the slow-load help appears. */
const SLOW_LOAD_MS = 15_000;

function ServiceLoadingFallback({ service }: { service: ServiceDef }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setSlow(true), SLOW_LOAD_MS);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <div
      className="flex h-full flex-col items-center justify-center gap-3 bg-slate-900 px-6 text-center"
      role="status"
      aria-live="polite"
      aria-label={t("アプリを読み込み中…")}
    >
      <div aria-hidden="true" className="flex items-center justify-center">
        <AppIcon appId={service.id} size={44} fallback={service.icon} />
      </div>
      <div className="flex items-center gap-2">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-500 border-t-transparent" />
        <span className="text-sm font-semibold text-slate-100">{service.title}</span>
      </div>
      {service.description && (
        <p className="max-w-sm text-xs leading-relaxed text-slate-400">{service.description}</p>
      )}
      <span className="text-xs text-slate-500">{t("アプリを読み込み中…")}</span>
      {slow && (
        <>
          <p className="max-w-sm text-[11px] leading-relaxed text-slate-400">
            {t("読み込みに時間がかかることがあります。そのままお待ちください。")}
          </p>
          <button
            type="button"
            className="rounded bg-sky-600 px-3 py-1.5 text-sm text-white hover:bg-sky-500"
            onClick={() => window.location.reload()}
          >
            {t("↻ 再読み込み")}
          </button>
        </>
      )}
    </div>
  );
}

export default function ServiceApp({ service }: { service: ServiceDef }) {
  return (
    <Suspense fallback={<ServiceLoadingFallback service={service} />}>
      <ServiceMain service={service} />
    </Suspense>
  );
}
