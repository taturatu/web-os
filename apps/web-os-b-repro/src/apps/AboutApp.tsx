import { getWispUrl } from "../lib/wisp";

export default function AboutApp() {
  return (
    <div className="h-full overflow-y-auto bg-slate-900 p-5 text-sm leading-relaxed text-slate-200">
      <h1 className="mb-2 text-xl font-bold">🪟 Web OS</h1>
      <p className="mb-3">
        A desktop environment that runs entirely in your browser, hosted on the
        Cloudflare free tier.
      </p>
      <ul className="mb-3 list-disc space-y-1 pl-5">
        <li>
          <strong>Web Browser</strong> — Ultraviolet service-worker proxy +
          Bare-Mux, with the Epoxy transport speaking the Wisp protocol to a
          Cloudflare Worker relay (<code>apps/wisp-worker</code>), so sites
          that normally refuse framing/CORS can be browsed.
        </li>
        <li>
          <strong>Linux</strong> — the v86 x86 emulator (WebAssembly) booting a
          minimal Buildroot Linux, with an xterm.js serial console and
          IndexedDB state snapshots.
        </li>
      </ul>
      <p className="text-slate-400">
        Wisp endpoint: <code className="break-all">{getWispUrl()}</code>
      </p>
      <p className="mt-2 text-slate-400">
        Cross-origin isolation:{" "}
        {typeof crossOriginIsolated !== "undefined" && crossOriginIsolated
          ? "enabled (crossOriginIsolated)"
          : "not active"}
      </p>
    </div>
  );
}
