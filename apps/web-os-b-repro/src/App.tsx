import { useCallback, useEffect, useRef, useState } from "react";
import { WindowManagerProvider } from "./wm/WindowManager";
import Desktop from "./components/Desktop";
import BootSplash from "./components/BootSplash";
import LockScreen from "./components/LockScreen";
import SetupWizard from "./components/SetupWizard";
import { ShellErrorBoundary } from "./components/ShellErrorBoundary";
import { isUnlockedForSession } from "./lib/users";
import { needsOobe, OOBE_REQUEST_EVENT } from "./lib/oobe";
import { initAttachmentDownloadHandler } from "./lib/attachmentDownloads";
import { initStoragePersistence } from "./lib/storagePersist";

type Phase = "boot" | "oobe" | "lock" | "ready";

/**
 * Shell gate: boot splash → (first-run setup wizard, brand-new
 * devices only) → (lock screen if the active user has a password) →
 * desktop.
 *
 * - The desktop is not mounted at all until the first unlock, so locked
 *   app content never reaches the DOM at startup.
 * - A manual lock (lib/users lockNow) keeps the desktop mounted but
 *   visibility-hidden under the lock screen, preserving open windows.
 * - The wrapper div MUST keep h-full: Desktop is h-full itself, and
 *   against an auto-height parent it collapses to 0 (all its children
 *   are absolutely positioned) and overflow-hidden clips everything —
 *   that was the "white screen after the boot animation" bug.
 * - The splash hands off in two steps: onDone mounts the desktop /
 *   lock screen underneath, then the splash fades out above it and is
 *   unmounted by a timer that does not depend on the splash's own
 *   animation loop. A hard failsafe also forces the handoff if the
 *   splash never reports done (e.g. rAF throttled in a background tab).
 */
export default function App() {
  // The boot splash always plays (~10s, not skippable, no settings
  // toggle) before the lock screen / desktop.
  const [phase, setPhase] = useState<Phase>("boot");
  const [everReady, setEverReady] = useState(false);
  const [splashLeaving, setSplashLeaving] = useState(false);
  const [oobeRerun, setOobeRerun] = useState(false);
  const leaveTimer = useRef<number | null>(null);

  useEffect(() => {
    if (phase === "ready") setEverReady(true);
  }, [phase]);

  useEffect(() => {
    const onLockRequest = () => setPhase("lock");
    window.addEventListener("webos-lock-request", onLockRequest);
    return () => window.removeEventListener("webos-lock-request", onLockRequest);
  }, []);

  // Attachment downloads inside proxied pages (SW tag attach-nav1):
  // the SW reroutes them here so they land in the user's folder + VFS
  // instead of Chrome's own download manager. Registered once at the
  // shell root so it covers every proxied frame (Browser, services).
  useEffect(() => {
    initAttachmentDownloadHandler();
  }, []);

  // Storage persistence: everything the OS keeps (settings, users,
  // VFS, offline cache) lives in browser storage, which is
  // best-effort until the browser grants persistence. Ask once at
  // boot; the Settings app shows the state and can ask again from a
  // user gesture. A denial changes nothing about how the OS runs.
  useEffect(() => {
    initStoragePersistence();
  }, []);

  // Settings-app re-run entry for the setup wizard. Only meaningful
  // once the desktop is up; the wizard then overlays it (the desktop
  // stays mounted underneath, like a manual re-lock).
  useEffect(() => {
    if (phase !== "ready") return;
    const onOobeRequest = () => setOobeRerun(true);
    window.addEventListener(OOBE_REQUEST_EVENT, onOobeRequest);
    return () => window.removeEventListener(OOBE_REQUEST_EVENT, onOobeRequest);
  }, [phase]);

  const gateAfterSetup = useCallback(() => {
    setPhase(isUnlockedForSession() ? "ready" : "lock");
  }, []);

  const afterBoot = useCallback(() => {
    // First run ever (lib/oobe): the setup wizard comes before the
    // lock/desktop gate. Existing users never take this branch.
    if (needsOobe()) {
      setPhase("oobe");
    } else {
      setPhase(isUnlockedForSession() ? "ready" : "lock");
    }
    // Fade the splash out above the freshly mounted desktop / lock
    // screen, then unmount it. The timer lives here (not in the
    // splash) so the handoff completes even if the splash's own
    // animation machinery stalls.
    setSplashLeaving(true);
    if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(() => setSplashLeaving(false), 700);
  }, []);

  // Failsafe: never let the boot phase outlive the splash by much.
  // The splash runs ~10s; this only fires if its animation loop
  // stalled entirely (e.g. rAF throttled in a background tab).
  useEffect(() => {
    if (phase !== "boot") return;
    const t = window.setTimeout(afterBoot, 13000);
    return () => window.clearTimeout(t);
  }, [phase, afterBoot]);

  useEffect(
    () => () => {
      if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
    },
    [],
  );

  const locked = phase === "lock";
  const showSplash = phase === "boot" || splashLeaving;

  return (
    <WindowManagerProvider>
      {everReady && (
        <div
          className="h-full"
          style={locked ? { visibility: "hidden" } : undefined}
          aria-hidden={locked || undefined}
        >
          {/* Shell-level boundary: a render throw in the desktop /
              taskbar / window frames must not unmount the whole root
              into a silent white page. */}
          <ShellErrorBoundary>
            <Desktop />
          </ShellErrorBoundary>
        </div>
      )}
      {showSplash && <BootSplash onDone={afterBoot} leaving={splashLeaving} />}
      {phase === "oobe" && <SetupWizard mode="first" onComplete={gateAfterSetup} />}
      {oobeRerun && phase === "ready" && (
        <SetupWizard mode="rerun" onComplete={() => setOobeRerun(false)} />
      )}
      {locked && <LockScreen onUnlocked={() => setPhase("ready")} />}
      {/* No update toast (2026-11-26): OS updates apply silently in
          the background (lib/swUpdate keeps the SW fresh, lib/
          appUpdates polls the build manifest); app-level updates
          surface only inside the App Store. Nothing here asks the
          user to reload, ever. */}
    </WindowManagerProvider>
  );
}
