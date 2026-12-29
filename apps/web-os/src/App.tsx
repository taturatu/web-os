import { useCallback, useEffect, useRef, useState } from "react";
import { WindowManagerProvider } from "./wm/WindowManager";
import Desktop from "./components/Desktop";
import BootSplash from "./components/BootSplash";
import LockScreen from "./components/LockScreen";
import SetupWizard from "./components/SetupWizard";
import { ShellErrorBoundary } from "./components/ShellErrorBoundary";
import { isUnlockedForSession, lockNow } from "./lib/users";
import { needsOobe, OOBE_REQUEST_EVENT } from "./lib/oobe";
import { initAttachmentDownloadHandler } from "./lib/attachmentDownloads";
import { initStoragePersistence } from "./lib/storagePersist";
import { forceBootComplete, startBootSequence } from "./lib/boot";
import { useLang } from "./lib/i18n";
import EntryGate from "./components/EntryGate";
import { ENTRY_GATE_ENABLED, isEntryUnlocked } from "./lib/entryGate";
import { ensureManifestKey } from "./lib/manifestFetch";
import { bootManifestCheck } from "./lib/appUpdates";
import {
  autoLockMinutesOf,
  colorSchemeOf,
  getSettings,
  isShellTheme,
  setShellTheme,
  shellThemeOf,
  useOsSettings,
} from "./lib/settings";
import { playSfx } from "./lib/sfx";
import { markActivityBootReady, setActivityPhase, trackEntryGate } from "./lib/activityAnalytics";
import { takeDeepLinkQuick, takeDeepLinkTheme } from "./lib/deepLink";
import ScreenKeyboard from "./components/ScreenKeyboard";
import { initSoftKeyboardSupport } from "./lib/softKeyboard";

type Phase = "boot" | "oobe" | "lock" | "ready";

/**
 * Shell gate: (entry password gate — home-route builds only,
 * lib/entryGate) → boot splash → (setup wizard — first run, plus a
 * one-time re-run for existing users when the wizard's version has
 * moved on, lib/oobe) → (lock screen if the active user has a
 * password) → desktop. While the entry gate is up the boot sequence has not
 * started at all; once a device has passed it, it is never asked
 * again (device-level localStorage flag).
 *
 * - The desktop is not mounted at all until the first unlock, so locked
 *   app content never reaches the DOM at startup.
 * - A manual lock (lib/users lockNow) keeps the desktop mounted but
 *   visibility-hidden under the lock screen, preserving open windows.
 * - The wrapper div MUST keep h-full: Desktop is h-full itself, and
 *   against an auto-height parent it collapses to 0 (all its children
 *   are absolutely positioned) and overflow-hidden clips everything —
 *   that was the "white screen after the boot animation" bug.
 * - The splash is a REAL boot screen (lib/boot, 2026-11-28): it shows
 *   the shell's actual initialization steps and hands off when they
 *   settle — there is no fixed duration anymore. The gate screen
 *   mounts underneath once every step except the final "desktop"
 *   step has settled; the splash then fades out above it. A hard
 *   failsafe still forces the handoff if the sequence ever wedges
 *   (a safety net, not a skip).
 */
export default function App() {
  // Re-render the whole shell when the UI language changes so every
  // t() call (shell + open apps) picks up the new language immediately.
  useLang();
  const osSettings = useOsSettings();
  // Accessibility settings (feedback): reflect onto <html> so the
  // CSS rules in index.css and the root font size apply OS-wide.
  useEffect(() => {
    const el = document.documentElement;
    const scale = typeof osSettings.fontScale === "number" && osSettings.fontScale > 0 ? osSettings.fontScale : 1;
    el.style.fontSize = `${16 * scale}px`;
    if (osSettings.reduceMotion) el.dataset.a11yReduceMotion = "1";
    else delete el.dataset.a11yReduceMotion;
    if (osSettings.highContrast) el.dataset.a11yContrast = "1";
    else delete el.dataset.a11yContrast;
    if (osSettings.reduceTransparency) el.dataset.a11yTransparency = "1";
    else delete el.dataset.a11yTransparency;
  }, [osSettings.fontScale, osSettings.reduceMotion, osSettings.highContrast, osSettings.reduceTransparency]);
  // Colour scheme (Wave 7): resolve OsSettings.colorScheme onto
  // <html class="dark"> — Tailwind's dark: variant is class-based
  // (index.css @custom-variant). "system" mirrors the browser's
  // prefers-color-scheme live; "light" / "dark" pin the scheme.
  const scheme = colorSchemeOf(osSettings);
  useEffect(() => {
    const el = document.documentElement;
    // Publish the *pinned* scheme (not the resolved one) so the
    // Wave 6 token layer can tell "user pinned dark" apart from
    // "system resolved dark": pinned dark forces dark shell
    // surfaces even over a light wallpaper (index.css), while
    // system mode keeps the wallpaper-driven look.
    el.dataset.osScheme = scheme;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      el.classList.toggle("dark", scheme === "dark" || (scheme === "system" && mq.matches));
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [scheme]);
  const autoLockMinutes = autoLockMinutesOf(osSettings);
  // Entry gate (home-route builds only): until the device passes
  // it, nothing else in the shell starts — see the boot effect.
  const [entryLocked, setEntryLocked] = useState(
    () => ENTRY_GATE_ENABLED && !isEntryUnlocked(),
  );
  const [phase, setPhase] = useState<Phase>("boot");
  const [everReady, setEverReady] = useState(false);
  const [splashLeaving, setSplashLeaving] = useState(false);
  const [splashGone, setSplashGone] = useState(false);
  const [oobeRerun, setOobeRerun] = useState(false);
  const leaveTimer = useRef<number | null>(null);
  const bootSettled = useRef(false);

  useEffect(() => {
    if (phase === "ready") {
      setEverReady(true);
      // Wave 6: boot chime (lib/sfx; stays silent until the browser
      // allows audio, and when the user turned sfx off).
      playSfx("boot");
    }
    // Activity analytics (2026-12-29): phase / boot timing / exit context.
    // "booted" = the first interactive screen has appeared (OOBE, lock or desktop).
    if (phase === "ready") {
      markActivityBootReady();
      setActivityPhase("desktop_idle");
    } else if (phase === "lock") {
      markActivityBootReady();
      setActivityPhase("lock_screen");
    } else if (phase === "oobe") {
      markActivityBootReady();
      // the step phase is set by SetupWizard (trackOobeStep).
    } else if (phase === "boot") {
      setActivityPhase("boot_splash");
    }
  }, [phase]);

  // Entry gate (home-route builds): shown / passed (anonymous counters).
  useEffect(() => {
    if (entryLocked) {
      setActivityPhase("entry_gate");
      trackEntryGate("show");
    }
  }, [entryLocked]);

  useEffect(() => {
    const onLockRequest = () => setPhase("lock");
    window.addEventListener("webos-lock-request", onLockRequest);
    return () => window.removeEventListener("webos-lock-request", onLockRequest);
  }, []);

  // Screen auto-lock (Wave 7): after the configured minutes of
  // inactivity in the ready shell, drop to the lock screen through
  // the regular manual-lock path (lib/users lockNow). 0 = never.
  useEffect(() => {
    if (phase !== "ready" || autoLockMinutes <= 0) return;
    let timer = 0;
    const arm = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => lockNow(), autoLockMinutes * 60_000);
    };
    const events = ["pointerdown", "keydown", "touchstart", "wheel"] as const;
    events.forEach((ev) => window.addEventListener(ev, arm, { passive: true }));
    arm();
    return () => {
      window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, arm));
    };
  }, [phase, autoLockMinutes]);

  // Attachment downloads inside proxied pages (SW tag attach-nav1):
  // the SW reroutes them here so they land in the user's folder + VFS
  // instead of Chrome's own download manager. Registered once at the
  // shell root so it covers every proxied frame (Browser, services).
  useEffect(() => {
    initAttachmentDownloadHandler();
  }, []);

  // Deep link theme (Wave 7, lib/deepLink): apply a ?theme= pick
  // once at boot, through setShellTheme so the Chromebook-mode
  // linkage is honoured exactly like a mode preset's theme change
  // (lib/modes). When the change reloads the page (entering or
  // leaving Chromebook mode), the pending app half of the link
  // rides along in session storage and is consumed by the desktop
  // after the reload. Invalid ids are dropped by takeDeepLinkTheme
  // + isShellTheme and never reach settings.
  useEffect(() => {
    const theme = takeDeepLinkTheme();
    if (theme && isShellTheme(theme) && shellThemeOf(getSettings()) !== theme) {
      setShellTheme(theme);
    }
    // Quick start (Wave 8, lib/deepLink): ?quick=1 is consumed by
    // the setup wizard when one is going to run. When it is not
    // (an already-set-up device), drop the flag here so it cannot
    // linger in session storage and fire on some later first run
    // in the same tab session.
    if (!needsOobe()) takeDeepLinkQuick();
  }, []);

  // Software-keyboard support (Wave 7, lib/softKeyboard): track
  // the visual viewport shell-wide so focused inputs — and the
  // Linux terminal — stay visible above the on-screen keyboard.
  useEffect(() => {
    initSoftKeyboardSupport();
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

  /** Mount the gate screen (setup wizard / lock / desktop) under the
   *  splash. Idempotent in effect: it only derives the phase from
   *  the first-run and session state. */
  const openGate = useCallback(() => {
    // Setup wizard (lib/oobe): comes before the lock/desktop gate
    // on a first run, and once more for existing users whose
    // completion record predates the current wizard version.
    if (needsOobe()) {
      setPhase("oobe");
    } else {
      setPhase(isUnlockedForSession() ? "ready" : "lock");
    }
  }, []);

  // Drive the phase machine from the real boot sequence (lib/boot):
  // when every step except the final "desktop" step has settled,
  // mount the gate screen underneath the splash; when the sequence
  // completes (the gate screen has mounted and signalled ready),
  // fade the splash out and unmount it.
  useEffect(() => {
    // Entry gate first: the OS does not boot until it is passed.
    if (entryLocked) return;
    let cancelled = false;
    const boot = startBootSequence();
    boot.readyForGate.then(() => {
      if (cancelled) return;
      openGate();
    });
    boot.complete.then(() => {
      if (cancelled) return;
      bootSettled.current = true;
      setSplashLeaving(true);
      if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
      leaveTimer.current = window.setTimeout(() => setSplashGone(true), 750);
    });
    // Failsafe: never let a wedged step trap the user on the splash.
    const failsafe = window.setTimeout(() => {
      if (cancelled || bootSettled.current) return;
      forceBootComplete();
      openGate();
    }, 20000);
    return () => {
      cancelled = true;
      window.clearTimeout(failsafe);
    };
  }, [openGate, entryLocked]);

  useEffect(
    () => () => {
      if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
    },
    [],
  );

  const locked = phase === "lock";
  const showSplash = !splashGone;

  if (entryLocked) {
    return (
      <EntryGate
        onUnlocked={() => {
          trackEntryGate("pass");
          setActivityPhase("boot_splash");
          setEntryLocked(false);
          // Manifest key delivery is keyed to gate passage: fetch
          // and store the key now, then run a manifest check right
          // away so What's New / app versions converge without
          // waiting for the next poll (lib/manifestFetch).
          void ensureManifestKey().then(() => bootManifestCheck());
        }}
      />
    );
  }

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
          {/* On-screen keyboard (W11-10): inside the lock-hidden
              wrapper so it can never surface over the lock screen.
              Renders nothing until enabled in Settings. */}
          <ScreenKeyboard />
        </div>
      )}
      {showSplash && <BootSplash leaving={splashLeaving} />}
      {phase === "oobe" && <SetupWizard mode="first" onComplete={gateAfterSetup} />}
      {oobeRerun && phase === "ready" && (
        <SetupWizard
          mode="rerun"
          onComplete={() => {
            setOobeRerun(false);
            setActivityPhase("desktop_idle");
          }}
        />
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
