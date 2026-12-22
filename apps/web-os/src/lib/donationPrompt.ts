/**
 * Support-appeal prompt (2026-12-13, owner instruction; revised
 * 2026-12-14 by owner decision).
 *
 * A card in the shell's bottom-right stack invites support —
 * led by AD support ("watch an ad and you'll make us happy",
 * with a surprise reward behind the ad gate), donations
 * (PayPay / crypto) mentioned second. It opens the Support app
 * （応援・寄付）, whose top section is the ad-support frame.
 *
 * Display rule (2026-12-14 final): shown on EVERY launch —
 * on the first run 2 minutes after the setup wizard
 * completes, on later launches immediately after unlock —
 * as a modal that only its ✕ button (or primary action)
 * dismisses; the timing and presentation live in the card
 * component (ShellOverlays' DonationPromptCard). The earlier targeting — eligible only from the
 * 2nd boot and at most once per 72 hours — was removed by owner
 * decision; the legacy localStorage records it kept
 * (boots / lastShownAt) are deleted once by
 * prepareDonationPrompt() so no stale state contradicts the
 * new rule. The card still never shows in a guest session,
 * over the lock screen, or during the setup wizard, and the
 * settings "hide popups" switch still suppresses it — those
 * checks live in the card component.
 *
 * Nothing is reported anywhere: no relay record, no analytics.
 */

export const DONATION_BOOT_COUNT_KEY = "webos.donationPrompt.boots.v1";
export const DONATION_LAST_SHOWN_KEY = "webos.donationPrompt.lastShownAt.v1";

let preparedThisLoad = false;

/**
 * One-time-per-load housekeeping for the every-boot rule:
 * delete the legacy boot counter and last-shown stamp left by
 * the pre-2026-12-14 targeting, so the old records cannot be
 * misread by anything (including a downgrade) as still in
 * force. Safe to call repeatedly; only the first call per page
 * load touches storage.
 */
export function prepareDonationPrompt(): void {
  if (preparedThisLoad) return;
  preparedThisLoad = true;
  try {
    localStorage.removeItem(DONATION_BOOT_COUNT_KEY);
    localStorage.removeItem(DONATION_LAST_SHOWN_KEY);
  } catch {
    /* storage blocked: nothing recorded, nothing to clean */
  }
}

/** Every launch may show the card (2026-12-14 owner decision).
 *  Kept as a function so the card's call site stays explicit
 *  about the gate it consults; session-level exclusions (guest
 *  / lock / OOBE / settings) are checked by the caller. */
export function donationPromptEligible(): boolean {
  prepareDonationPrompt();
  return true;
}

/**
 * Once per page load (2026-12-18, UX report): the rule above is
 * per LAUNCH, but the card component can remount inside one
 * page load (shell re-renders, lock/unlock cycles that remount
 * the desktop), and each remount used to re-run its show timer —
 * so the modal could interrupt a second or third time within a
 * single session, which reads as nagging rather than the one
 * appeal per launch the owner specified. Module state survives
 * remounts but not reloads, so it draws exactly the launch
 * boundary: shown once per load, never again until the next
 * real launch (reload / fresh visit).
 */
let shownThisLoad = false;

export function donationPromptShownThisLoad(): boolean {
  return shownThisLoad;
}

export function markDonationPromptShown(): void {
  shownThisLoad = true;
}
