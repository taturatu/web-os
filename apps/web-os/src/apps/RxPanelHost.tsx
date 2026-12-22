import { RxUnlockPanel } from "./RxPanel";

/**
 * Host window body for the standalone Pro unlock window (app id
 * "rxpanel", a hidden catalogue entry — see registry.ts). It
 * exists so shell routes that promise Pro activation land
 * DIRECTLY on the unlock panel: until 2026-12-16 the non-Pro
 * banner's "Pro を有効化" button opened the Muse app ("ocha"),
 * whose own gate screen hid this panel behind a second,
 * differently-labelled step ("制限を解除する") — which read to
 * users as "pressing Enable Pro jumps to the Muse app". The
 * Muse gate still hosts the panel for its own unlock path;
 * this window is the banner's dedicated route.
 */
export default function RxPanelHost() {
  return (
    <div className="h-full overflow-y-auto bg-slate-50 px-4 py-4 dark:bg-slate-900">
      <div className="mx-auto w-full max-w-md">
        <RxUnlockPanel />
      </div>
    </div>
  );
}
