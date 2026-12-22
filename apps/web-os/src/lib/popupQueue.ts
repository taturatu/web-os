/**
 * Bottom-right popup queue (Wave 6, 2026-12-13; reviews #6/#7).
 *
 * The shell's prompt cards (storage warning, push opt-in, feedback
 * request, app rating) used to render independently, so several
 * could stack up at once — and all of them could fire in the first
 * seconds of a session. This module is the single coordinator:
 *
 *   - At most ONE queued card is visible at a time. Cards register
 *     their intent ("want") with a priority; the lowest priority
 *     number among the eligible entries wins the slot, and the
 *     others stay mounted-but-hidden until the winner closes.
 *   - Boot grace: guidance-style cards (feedback / rating)
 *     are not eligible during the first minutes after the shell
 *     module loads, so a fresh launch is never greeted by a pile
 *     of prompts. The storage warning is exempt — it is a warning,
 *     not guidance — and the two every-launch modals (donation /
 *     push) are exempt because their own timing rules outrank
 *     the grace.
 *   - Inter-card gap (2026-12-16): when the visible card
 *     changes, the next one waits a minute before taking the
 *     slot, so prompts never arrive back-to-back (see GAP_MS).
 *
 * Notification toasts and the auto-update pill are NOT part of
 * this queue: they are transient system feedback, not prompts.
 */
import { useEffect, useState } from "react";
import { getSettings } from "./settings";

/**
 * Guidance-popup suppression (Wave 7, OsSettings.hidePopups): when
 * the user turns guidance popups off in Settings, non-exempt cards
 * (push / feedback / rating) never claim the slot. The storage
 * warning registers with exemptFromGrace and stays — it is a
 * warning, not guidance. The settings event name is spelled out
 * here because lib/settings does not export it; the hook below
 * re-reads getSettings() whenever it fires.
 */
const SETTINGS_CHANGED_EVENT = "webos-settings-changed";

function guidanceSuppressed(): boolean {
  try {
    return getSettings().hidePopups === true;
  } catch {
    return false;
  }
}

export const POPUP_PRIORITY = {
  storage: 0,
  // The ad-gate thank-you surprise (2026-12-13): a direct
  // receipt for the user's own action (coming back from the
  // locker with a pass), not unsolicited guidance. It ranks
  // above every guidance card — a lingering push prompt used to
  // starve it out of the single slot indefinitely — and
  // AdThanksCard registers it exempt from the boot grace: the
  // landing IS a fresh page load, so a non-exempt card could
  // never celebrate the return it belongs to.
  thanks: 1,
  // The download-folder reconnect card (2026-12-18, C-1): a
  // functional repair, not guidance — after a browser restart the
  // persisted folder handle sits at "prompt" and direct saves
  // silently fall back until the user re-grants it from a click.
  // It ranks above the feedback / rating asks for that reason.
  folder: 2,
  feedback: 3,
  rating: 4,
  // The donation / support appeal (2026-12-13): an ask, never
  // an interruption. Since 2026-12-14 it shows on every launch
  // (first run: 2 minutes after setup completes; later launches:
  // right after unlock) as a modal; it registers exempt from
  // the boot grace (owner decision: its own timing outranks
  // the grace) but NOT exempt from the hide-popups setting.
  donation: 5,
  // The Web Push opt-in (2026-12-15): since the owner put it in
  // the same every-launch modal form as the donation appeal, it
  // ranks right BEHIND donation so the two modals never stack —
  // it takes the slot once the donation card closes, on every
  // launch until the notification permission is granted. Like
  // donation it is boot-grace exempt but still suppressed by
  // the hide-popups setting.
  push: 6,
} as const;

const GRACE_MS = 3 * 60 * 1000;
const bootAt = Date.now();
let graceDone = Date.now() - bootAt >= GRACE_MS;

interface Entry {
  prio: number;
  exempt: boolean;
}
const wants = new Map<string, Entry>();
const listeners = new Set<() => void>();

/**
 * Inter-card gap (2026-12-16, external review #6): the slot was
 * handed over the instant a card closed, so at boot the donation
 * modal, the push modal and then the guidance cards arrived
 * back-to-back and the user felt walled in by prompts. Now,
 * whenever the visible card changes (closes or is pre-empted),
 * the next card waits GAP_MS before it may take the slot. The
 * storage warning and the ad-gate thank-you are exempt — a
 * warning and a receipt for the user's own action must not be
 * delayed. Priorities themselves are unchanged.
 */
const GAP_MS = 60 * 1000;
const GAP_EXEMPT_MAX_PRIO = 1; // storage (0) and thanks (1)
let cooldownUntil = 0;
let cooldownTimer: ReturnType<typeof setTimeout> | null = null;
let prevRawWinner: string | null = null;

function rawWinner(): string | null {
  let best: string | null = null;
  let bestPrio = Infinity;
  for (const [id, e] of wants) {
    if (!e.exempt && !graceDone) continue;
    if (e.prio < bestPrio) {
      best = id;
      bestPrio = e.prio;
    }
  }
  return best;
}

function notify(): void {
  const w = rawWinner();
  if (prevRawWinner !== null && w !== prevRawWinner) {
    cooldownUntil = Date.now() + GAP_MS;
    if (cooldownTimer) clearTimeout(cooldownTimer);
    cooldownTimer = setTimeout(() => {
      cooldownTimer = null;
      notify();
    }, GAP_MS + 50);
  }
  prevRawWinner = w;
  listeners.forEach((fn) => fn());
}

if (!graceDone) {
  setTimeout(() => {
    graceDone = true;
    notify();
  }, GRACE_MS);
}

function currentWinner(): string | null {
  const w = rawWinner();
  if (w === null) return null;
  if (Date.now() < cooldownUntil) {
    const e = wants.get(w);
    if (e && e.prio > GAP_EXEMPT_MAX_PRIO) return null;
  }
  return w;
}

/**
 * Claim the single popup slot. Returns true while this card may be
 * visible. `want` is the card's own display condition; the hook
 * registers it and re-renders the card when the winner changes.
 */
export function usePopupSlot(
  id: string,
  priority: number,
  want: boolean,
  opts?: { exemptFromGrace?: boolean; exemptFromSuppression?: boolean },
): boolean {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((x) => x + 1);
    listeners.add(fn);
    window.addEventListener(SETTINGS_CHANGED_EVENT, fn);
    return () => {
      listeners.delete(fn);
      window.removeEventListener(SETTINGS_CHANGED_EVENT, fn);
    };
  }, []);
  // Grace exemption and suppression exemption are independent:
  // historically one flag covered both (storage warning, ad
  // thanks), and that stays the default — exemptFromSuppression
  // follows exemptFromGrace unless a caller overrides it. The
  // donation card overrides it to false: grace-exempt (its
  // 1-minute timing outranks the boot grace) yet still silenced
  // by the settings hide-popups switch.
  const exempt = opts?.exemptFromGrace ?? false;
  const suppressionExempt = opts?.exemptFromSuppression ?? exempt;
  const suppressed = !suppressionExempt && guidanceSuppressed();
  const effectiveWant = want && !suppressed;
  useEffect(() => {
    if (effectiveWant) {
      wants.set(id, { prio: priority, exempt });
    } else {
      wants.delete(id);
    }
    notify();
    return () => {
      if (wants.delete(id)) notify();
    };
  }, [id, priority, effectiveWant, exempt]);
  return effectiveWant && currentWinner() === id;
}
