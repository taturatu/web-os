import { useEffect } from "react";

import { t } from "./i18n";
/**
 * Phone mode: be full-screen from the very start (user request,
 * 2026-11-25).
 *
 * Two layers, because the Fullscreen API cannot be called without a
 * user gesture:
 *  - Installed (home-screen) launches are covered by the manifest
 *    (`display: "fullscreen"` in manifest.webmanifest).
 *  - In a regular tab, the closest possible behaviour is: as soon as
 *    the phone shell is up, the first user interaction that carries
 *    transient activation requests fullscreen on the root element.
 *    If the user later leaves fullscreen via the browser's own
 *    gesture / back handling, we never re-request it behind their
 *    back.
 *
 * Why attempts repeat until one succeeds (measured 2026-11-25,
 * phone-fs-diag.mjs): on mobile browsers a touch tap's `pointerdown`
 * carries NO transient activation — Chrome rejects the request with
 * TypeError "Permissions check failed" (userActivation.isActive ===
 * false at pointerdown time); activation only arrives with the same
 * tap's `touchend` / `click`. The first version of this hook latched
 * on the pointerdown attempt, swallowed the rejection and disarmed,
 * so the click that would have succeeded never got a chance — the
 * feature silently never engaged on real phones (Chrome and Firefox
 * alike), while desktop-mouse CDP checks passed because a mouse
 * pointerdown DOES carry activation. So: attempts are armed on
 * pointerdown + touchend + click + keydown, a rejection just leaves
 * everything armed for the next event, and we only disarm once
 * fullscreen is actually entered (promise resolution /
 * fullscreenchange). A synthetic activation-less click (el.click())
 * can no longer poison the latch either.
 *
 * Leaving phone mode (the hook is disabled or PhoneShell unmounts —
 * e.g. the "デスクトップ" button) exits fullscreen again, so the
 * desktop shell never inherits it. On environments without the
 * Fullscreen API (iPhone Safari etc.) this is a silent no-op.
 *
 * Debug: open the OS with ?fsdebug=1 to get a small on-screen badge
 * narrating every attempt and its outcome (for real-device reports).
 */

function fsDebugEnabled(): boolean {
  try {
    return new URLSearchParams(window.location.search).has("fsdebug");
  } catch {
    return false;
  }
}

function fsDebugSay(text: string): void {
  try {
    let el = document.getElementById("webos-fsdebug");
    if (!el) {
      el = document.createElement("div");
      el.id = "webos-fsdebug";
      el.style.cssText =
        "position:fixed;left:4px;bottom:64px;z-index:2147483647;" +
        "max-width:92vw;padding:4px 6px;border-radius:6px;" +
        "background:rgba(0,0,0,0.82);color:#7CFC90;" +
        "font:10px/1.5 monospace;white-space:pre-wrap;pointer-events:none;";
      document.body.appendChild(el);
    }
    const prev = el.textContent || "";
    el.textContent = (prev + "\n" + text).split("\n").slice(-7).join("\n");
  } catch {
    /* debug aid only */
  }
}

export function usePhoneAutoFullscreen(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    if (typeof root.requestFullscreen !== "function") {
      if (fsDebugEnabled()) fsDebugSay(t("FS: requestFullscreen APIなし"));
      return;
    }
    const debug = fsDebugEnabled();
    let done = false; // fullscreen confirmed entered: never ask again
    let inFlightSince = 0; // when the pending request started (0 = none)
    let cancelled = false; // cleanup ran while a request was in flight

    const disarm = () => {
      window.removeEventListener("pointerdown", attempt, true);
      window.removeEventListener("touchend", attempt, true);
      window.removeEventListener("click", attempt, true);
      window.removeEventListener("keydown", attempt, true);
    };

    function attempt(ev: Event) {
      if (done || cancelled) return;
      // A request whose promise never settles (observed in Gecko
      // under Marionette: the call just hangs) must not block retries
      // forever — treat it as stale after a few seconds.
      if (inFlightSince && Date.now() - inFlightSince < 2500) return;
      if (document.fullscreenElement) {
        done = true;
        disarm();
        return;
      }
      inFlightSince = Date.now();
      if (debug) fsDebugSay(t("FS試行 ({ev.type})", { "ev.type": ev.type }));
      try {
        const p = root.requestFullscreen();
        if (p && typeof p.then === "function") {
          p.then(
            () => {
              inFlightSince = 0;
              if (cancelled) {
                // The shell went away while the request was in
                // flight (e.g. the first tap was the "デスクトップ"
                // button itself): undo a late-arriving fullscreen.
                if (document.fullscreenElement) {
                  document.exitFullscreen().catch(() => {});
                }
                return;
              }
              if (document.fullscreenElement) {
                done = true;
                disarm();
                if (debug) fsDebugSay(t("FS: 全画面になった"));
              }
            },
            (e: unknown) => {
              // Rejected — typically "Permissions check failed" for
              // the pointerdown of a touch tap (no transient
              // activation yet). Stay armed: the same tap's touchend
              // / click (or the next interaction) retries.
              inFlightSince = 0;
              if (debug) {
                const err = e as { name?: string; message?: string };
                fsDebugSay(t("FS却下 ({ev.type}): {name} {message}", { "ev.type": ev.type, "name": err?.name || "", "message": err?.message || e }));
              }
            },
          );
        } else {
          // Legacy engines return no promise; fullscreenchange
          // below confirms entry.
          inFlightSince = 0;
        }
      } catch (e) {
        inFlightSince = 0;
        if (debug) fsDebugSay(t("FS例外 ({ev.type}): {msg}", { "ev.type": ev.type, "msg": String(e) }));
      }
    }

    const onFsChange = () => {
      if (document.fullscreenElement && !done) {
        done = true;
        disarm();
        if (debug) fsDebugSay(t("FS: 全画面になった (fschange)"));
      }
    };

    window.addEventListener("pointerdown", attempt, true);
    window.addEventListener("touchend", attempt, true);
    window.addEventListener("click", attempt, true);
    window.addEventListener("keydown", attempt, true);
    document.addEventListener("fullscreenchange", onFsChange);
    if (debug) fsDebugSay(t("FS: 待機中 (スマホモード)"));
    return () => {
      cancelled = true;
      disarm();
      document.removeEventListener("fullscreenchange", onFsChange);
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [enabled]);
}
