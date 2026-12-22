/**
 * Lite flavor stub (2026-11-28): in the lite build, vite.lite.config.ts
 * aliases the heavyweight bundled apps (LinuxApp / AndroidApp / DevStudioApp /
 * MusicStudioApp) to this module so their code — and everything only
 * they pull in, like xterm and the v86 loader — never enters the lite
 * bundle. The apps are also excluded from the lite catalogue
 * (apps/registry.ts LITE_EXCLUDED_IDS), so this component is never
 * actually rendered; it exists so the imports in Desktop.tsx still
 * resolve to a valid component. The main and CF builds never see
 * this file in their bundles (the alias exists only in the lite
 * config).
 */
export default function LiteStubApp() {
  return (
    <div className="flex h-full items-center justify-center p-6 text-center text-sm text-slate-300">
      このアプリは軽量版（Web OS Lite）には含まれていません。通常版の Web OS で利用できます。
    </div>
  );
}
