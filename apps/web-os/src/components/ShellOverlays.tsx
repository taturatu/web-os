import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { markWhatsNewAutoOpened, onWhatsNewLanded } from "../lib/appUpdates";
import { dismissAutoUpdateFetch, useAutoUpdateFetch } from "../lib/updatePrompt";
import { useBgDownload } from "../lib/bgDownload";
import { useNotifications, type OsNotification } from "../lib/notify";
import { LucideGlyph } from "./AppIcon";
import { useNotifyPrefs } from "../lib/notifyPrefs";
import { useWindowManager, type WindowState } from "../wm/WindowManager";
import { openWhatsNewWindow } from "../apps/WhatsNewApp";
import { isGuestSession, isUnlockedForSession } from "../lib/users";
import { needsOobe } from "../lib/oobe";
import { RATING_COMMENT_MAX, RATING_STEPS, saveRating, updateRatingComment, type RatingScore } from "../lib/appRatings";
import { flushPendingRatings, initRatingSync } from "../lib/ratingSync";
import { appVersion } from "../apps/appVersions";

import ThemedPanel, { BrightnessOverlay } from "./ThemedPanel";
import WidgetsPanel from "./WidgetsPanel";
import ModesPanel from "./ModesPanel";
import SupporterConfetti from "./SupporterConfetti";
import { useCcPrefs } from "../lib/ccPrefs";
import { useIsMobile, useIsNarrowPhone } from "../lib/useIsMobile";
import CbCalendarPanel from "./CbCalendarPanel";
import { t } from "../lib/i18n";
import { takeDeepLinkNotify } from "../lib/deepLink";
import {
  autoRequestPushPermissionOnBoot,
  enablePush,
  openPushNotifyPopup,
  preparePushPrompt,
  PUSH_CHANGED_EVENT,
  pushInEmbeddedFrame,
  pushNotifyTabUrl,
  pushSupported,
  syncPushRegistration,
} from "../lib/push";
import {
  donationPromptEligible,
  donationPromptShownThisLoad,
  markDonationPromptShown,
  prepareDonationPrompt,
} from "../lib/donationPrompt";
import { useRx, visibleAdGateTiers } from "../lib/rx";
import {
  formatBytes,
  isStorageLow,
  markStorageLowWarned,
  storageLowWarnedThisSession,
  useStoragePersistInfo,
} from "../lib/storagePersist";
import { POPUP_PRIORITY, usePopupSlot } from "../lib/popupQueue";
import {
  downloadDirInfo,
  reconnectDownloadDir,
  type DownloadDirInfo,
} from "../lib/fsHandles";
import { shellThemeOf, useOsSettings } from "../lib/settings";
import {
  clearPendingSurprise,
  isSupporterAppUnlocked,
  loadSupporterState,
  pendingSurprise,
  SUPPORTER_SURPRISE_EVENT,
  type AppliedReward,
} from "../lib/supporterRewards";
import { unlockAchievement } from "../lib/achievements";
/**
 * Shell-level overlays that live above the desktop / phone shell
 * (rendered by Desktop's wrapper, inside the window manager):
 *
 *  - WhatsNewAutoOpener: when lib/appUpdates reports that a new
 *    build has landed since the previous startup, open the What's
 *    New window once for that build and record the auto-open so it
 *    never repeats (however the window gets closed).
 *  - UpdatePromptDialog: the bottom-right notification stack (W2,
 *    2026-11-26 — the user's rule is that ALL notifications appear
 *    at the bottom right). It hosts:
 *      · NotificationToasts — OS notifications (lib/notify) shown
 *        briefly as they arrive;
 *      · the auto-update pill — updates are fetched automatically
 *        in the background while online (lib/updatePrompt); the
 *        pill only reports progress/completion and never asks.
 *    The stack sits above the taskbar / phone bottom nav.
 */

/**
 * How long after a landed build is detected the What's New
 * window waits before opening (external review round 3 #6).
 * The landed check completes seconds after boot, and the
 * window used to open on the spot — piling onto the Pro banner
 * and the background-update pill in the same first seconds, so
 * a returning user met three announcements at once. The popup
 * queue's inter-card gap cannot govern this (it is a window,
 * not a queued card), so the opener itself now waits a full
 * minute; by then the boot-time prompts have had their turn,
 * and if a modal prompt is still up the window simply opens
 * underneath it and is there when the modal closes. The
 * auto-open record is still written immediately, so the window
 * opens at most once per build however the timing plays out.
 */
const WHATSNEW_OPEN_DELAY_MS = 60 * 1000;

export function WhatsNewAutoOpener() {
  const wm = useWindowManager();
  const wmRef = useRef(wm);
  wmRef.current = wm;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = onWhatsNewLanded((buildId) => {
      markWhatsNewAutoOpened(buildId);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        openWhatsNewWindow(wmRef.current);
      }, WHATSNEW_OPEN_DELAY_MS);
    });
    return () => {
      off();
      if (timer) clearTimeout(timer);
    };
  }, []);
  return null;
}

const TOAST_MS = 6000;

function NotificationToasts() {
  const notifications = useNotifications();
  const ccPrefs = useCcPrefs();
  const toastOn = useNotifyPrefs().toast;
  const mountedAtRef = useRef(Date.now());
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const [, setTick] = useState(0);

  const now = Date.now();
  const visible = notifications.filter(
    (n) =>
      n.at > mountedAtRef.current &&
      now - n.at < TOAST_MS &&
      !dismissed.has(n.id) &&
      // B-1: snoozed entries stay silent until their time comes.
      !(typeof n.snoozedUntil === "number" && n.snoozedUntil > now),
  );

  // Re-render as toasts age out — but only while a toast is actually
  // on screen (shell audit 2026-11-28: the 1 s ticker used to run
  // for the whole session even with zero notifications).
  const anyVisible = visible.length > 0;
  useEffect(() => {
    if (!anyVisible) return;
    const timer = setInterval(() => setTick((v) => v + 1), 1000);
    return () => clearInterval(timer);
  }, [anyVisible]);

  // Focus / Do Not Disturb (iPadOS Control Center, 2026-12-08):
  // while it is on, banners stay silent — the notifications
  // themselves are NOT dropped; they still land in Notification
  // Center, exactly like the real Focus.
  if (ccPrefs.doNotDisturb) return null;
  // Wave 10 A3: the toast category switch silences the popup
  // display only; entries still land in the notification centre.
  if (!toastOn) return null;
  if (visible.length === 0) return null;
  return (
    <>
      {visible.map((n: OsNotification) => (
        <div
          key={n.id}
          className="pointer-events-auto flex w-full items-start gap-2 rounded-2xl bg-slate-900/95 p-3 text-slate-100 shadow-2xl ring-1 ring-white/15"
        >
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold leading-snug">
              {n.app}：{n.title}
              {n.dupes ? (
                <span className="ml-1.5 rounded-full bg-white/15 px-1.5 py-0.5 align-middle text-[10px] font-semibold text-slate-200">
                  +{n.dupes}
                </span>
              ) : null}
            </p>
            <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-400">
              {n.body}
            </p>
          </div>
          <button
            onClick={() =>
              setDismissed((prev) => {
                const next = new Set(prev);
                next.add(n.id);
                return next;
              })
            }
            className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-xs text-slate-300 hover:bg-white/20"
            aria-label={t("通知を閉じる")}
          >
            <LucideGlyph name="x" size={13} />
          </button>
        </div>
      ))}
    </>
  );
}

function AutoUpdatePill() {
  const auto = useAutoUpdateFetch();
  const bg = useBgDownload();
  if (!auto) return null;
  if (bg.buildId !== auto.buildId) return null;
  if (bg.status !== "downloading" && bg.status !== "done") return null;

  const done = bg.status === "done";
  // While files are still outstanding the percentage must not read
  // 100 (audit 2026-11-27: "374 / 375 ファイル・100%" was shown) —
  // round down and cap at 99 until the download actually completes.
  const pct = done
    ? 100
    : bg.total > 0
      ? Math.min(99, Math.floor((bg.done / bg.total) * 100))
      : 0;
  return (
    <div className="pointer-events-auto w-full rounded-2xl bg-slate-900/95 p-3 text-slate-100 shadow-2xl ring-1 ring-sky-400/30">
      <div className="flex items-start gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 ring-1 ring-sky-400/30">
          <LucideGlyph name="download" size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold leading-snug">
            {done
              ? t("新しいバージョンの取得が完了しました。再起動すると反映します")
              : auto.kind === "new-build"
                ? t("新しいバージョンをバックグラウンドで取得しています…")
                : t("オフライン用データをバックグラウンドで取得しています…")}
          </p>
          {!done && (
            <>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-sky-500 transition-[width] duration-150"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="mt-1 text-[11px] tabular-nums text-slate-400">
                {bg.done} / {bg.total} {t("ファイル ・")}{pct}%
              </p>
            </>
          )}
        </div>
        <button
          onClick={() => dismissAutoUpdateFetch()}
          className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-xs text-slate-300 hover:bg-white/20"
          aria-label={t("閉じる")}
        >
          <LucideGlyph name="x" size={13} />
        </button>
      </div>
    </div>
  );
}

const FEEDBACK_PROMPT_KEY = "webos.feedback.promptAt";
const FEEDBACK_PROMPT_INTERVAL_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * Feedback prompt card (2026-11-26, user request): every few days,
 * invite the user to send improvement notes. The button opens the
 * Feedback app; both the button and the dismiss control snooze the
 * card for FEEDBACK_PROMPT_INTERVAL_MS so it never nags. It waits
 * ~90s after startup so it does not collide with the What's New
 * window or the update pill.
 */
/**
 * Web Push prompt card (2026-12-13; revised 2026-12-15 by owner
 * instruction): shown on EVERY launch to every user whose
 * notification permission is NOT granted — "default" and
 * "denied" alike — and retired for good once the permission is
 * granted. It takes the same modal form as the donation /
 * support appeal: a full-screen backdrop that only the ✕
 * button or the primary action dismisses (no backdrop click,
 * no Esc, no auto-dismiss), the same timing (first run: 2
 * minutes after the setup wizard completes; later launches:
 * right after unlock), the same suppression by the settings
 * "hide popups" switch, and a popup-queue priority right
 * behind the donation card so the two modals never stack.
 * The original one-time behaviour — undecided permission only,
 * and closing the card once suppressed it forever on that
 * device — was removed by owner decision; lib/push's
 * preparePushPrompt() deletes the legacy dismissed record.
 * Browsers without Push support never see the card.
 *
 * The primary button ("通知を ON にする") runs the whole enable
 * flow from lib/push (browser permission → PushManager
 * subscription → relay registration) from a user gesture. When
 * the permission is "denied" the browser will not show its
 * prompt again, so the card switches to guidance copy that
 * explains how to allow notifications in the browser's site
 * settings, and its primary button just closes the card.
 */
/* M-3 (2026-12-31 handson): the "通知がブロックされています" modal
 * (permission === "denied") used to block the whole desktop on EVERY
 * load, with no way to stop it. A device whose notifications are
 * blocked now sees that modal once: acknowledging it (or simply
 * having it shown) records a flag, and later loads show nothing —
 * the Settings app's notification panel keeps stating that the
 * browser blocks notifications. The normal "default" ask (a user who
 * has not decided yet) is unchanged and still repeats as before. */
const PUSH_BLOCKED_SEEN_KEY = "webos.pushBlockedSeen.v1";
function pushBlockedSeen(): boolean {
  try { return localStorage.getItem(PUSH_BLOCKED_SEEN_KEY) === "1"; } catch { return false; }
}
function markPushBlockedSeen(): void {
  try { localStorage.setItem(PUSH_BLOCKED_SEEN_KEY, "1"); } catch { /* storage unavailable */ }
}

function PushPromptCard() {
  const [ready, setReady] = useState(false);
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blockedSeen, setBlockedSeen] = useState<boolean>(() => pushBlockedSeen());
  const [perm, setPerm] = useState<NotificationPermission | null>(() =>
    pushSupported() ? Notification.permission : null,
  );
  // Embedded frame (Google Apps Script ?shell=1 / /exec wrapper,
  // 2026-12-30): the browser refuses Notification.requestPermission()
  // in a cross-origin iframe (it answers "denied" with no prompt), so
  // this card becomes the top-level fallback instead: a button that
  // opens the OS on its own origin with ?notify=1.
  const embedded = pushInEmbeddedFrame();
  // ?notify=1 (the top-level page opened by that fallback): show the
  // card right away instead of waiting for the after-unlock timing.
  // Lazy initializer: the auto-request effect below must know the
  // flag before its first run.
  const [notifyDeepLink] = useState<boolean>(() => {
    try {
      return takeDeepLinkNotify();
    } catch {
      /* storage blocked: the normal timing still applies */
      return false;
    }
  });
  // Popup mode (2026-12-31 owner request): the page was opened as a
  // small window by window.open(..., 'webos-notify', ...) so
  // window.opener exists. After the permission flow settles — or at
  // once when the permission was already granted — it shows a short
  // completion note and closes itself. A plain tab (no opener) is
  // never closed.
  const hasOpener = (() => {
    try {
      return !!window.opener;
    } catch {
      return false;
    }
  })();
  const notifyPopup = notifyDeepLink && hasOpener;
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [closing, setClosing] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const autoCloseStartedRef = useRef(false);
  const beginAutoClose = useCallback(() => {
    if (autoCloseStartedRef.current) return;
    autoCloseStartedRef.current = true;
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      try {
        window.close();
      } catch {
        /* not script-opened: the completion card stays with its 閉じる button */
      }
    }, 800);
  }, []);
  useEffect(
    () => () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    },
    [],
  );
  const cardRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  // Track the live permission: lib/push dispatches
  // PUSH_CHANGED_EVENT whenever push is enabled / disabled from
  // inside the OS (this card, the Settings toggle), and a focus
  // re-read catches changes made in the browser's own site
  // settings. Granted — from anywhere — retires the card for
  // good, because `want` below excludes it.
  useEffect(() => {
    if (!pushSupported()) return;
    const read = () => {
      setPerm(Notification.permission);
      setBlockedSeen(pushBlockedSeen());
    };
    read();
    window.addEventListener(PUSH_CHANGED_EVENT, read);
    window.addEventListener("focus", read);
    return () => {
      window.removeEventListener(PUSH_CHANGED_EVENT, read);
      window.removeEventListener("focus", read);
    };
  }, []);

  // Timing mirrors DonationPromptCard (2026-12-14 owner rule,
  // adopted for this card 2026-12-15): on the FIRST run — the
  // setup wizard was still pending when this session booted —
  // show 2 minutes after the wizard completes; on every LATER
  // launch, show immediately after unlock. Poll until the
  // session is unlocked and the wizard is done; gives up after
  // 30 minutes so a session that never gets there stays quiet.
  useEffect(() => {
    if (!pushSupported()) return;
    // Housekeeping for the every-launch rule: drop the legacy
    // "dismissed once, never again" record (lib/push).
    preparePushPrompt();
    const oobePendingAtBoot = needsOobe();
    const startedAt = Date.now();
    let showTimer: ReturnType<typeof setTimeout> | undefined;
    const timer = setInterval(() => {
      if (Date.now() - startedAt > 30 * 60 * 1000) {
        clearInterval(timer);
        return;
      }
      if (!isUnlockedForSession() || needsOobe()) return;
      clearInterval(timer);
      // Registration repair (2026-12-15): a device whose
      // permission already stands granted never sees this card
      // (`want` excludes granted), but its relay registration
      // can still be missing — the grant was made in the
      // browser's own settings, or the one registration POST
      // inside enablePush() failed and was (then) swallowed.
      // Re-sync it here, once per launch, so the subscription
      // count on the relay matches what users believe they
      // turned on. No prompt is involved: the permission
      // already stands.
      if (Notification.permission === "granted") {
        void syncPushRegistration();
      }
      // First run of this load: launch-time browser permission prompt
      // (2026-12-31 owner request) — top-level pages only and
      // permission "default" only (lib/push's
      // autoRequestPushPermissionOnBoot retries once on the first
      // user gesture when the browser dropped the prompt without a
      // gesture). The ?notify=1 popup skips it — that page has its own
      // card and auto-close flow.
      if (!embedded && !notifyDeepLink) {
        autoRequestPushPermissionOnBoot();
      }
      showTimer = setTimeout(
        () => setReady(true),
        oobePendingAtBoot ? 2 * 60 * 1000 : 800,
      );
    }, 1000);
    return () => {
      clearInterval(timer);
      if (showTimer) clearTimeout(showTimer);
    };
  }, [embedded, notifyDeepLink]);

  // ?notify=1 popup whose permission already stands granted when it
  // opened: finish the subscription/relay registration first, then
  // show the completion note and close (2026-12-31 owner request).
  useEffect(() => {
    if (!notifyPopup || perm !== "granted" || closed) return;
    let cancelled = false;
    void (async () => {
      try {
        await syncPushRegistration();
      } catch {
        /* recorded in lib/push; closing still leaves the panel's reason visible */
      }
      if (!cancelled) beginAutoClose();
    })();
    return () => {
      cancelled = true;
    };
  }, [notifyPopup, perm, closed, beginAutoClose]);

  // Embedded frame: always the top-level guidance (the iframe's own
  // Notification.permission is "denied" without a prompt, which must
  // not be shown as a browser-level block). Top level: ask while the
  // permission is not granted; ?notify=1 skips the after-unlock wait.
  const want = !closed && perm !== null && (embedded
    ? ready && perm !== "granted"
    : perm !== "granted" && (ready || notifyDeepLink) && !(perm === "denied" && blockedSeen));
  // Same queue treatment as the donation card: boot-grace
  // exempt (its own timing outranks the grace) but still
  // silenced by the settings hide-popups switch. POPUP_PRIORITY
  // places push right behind donation, so this modal takes the
  // slot only once the donation modal has closed.
  const slot = usePopupSlot("push", POPUP_PRIORITY.push, want, {
    exemptFromGrace: true,
    exemptFromSuppression: false,
  });
  const showing = want && slot;

  // The blocked notice is remembered the moment it is shown, so a
  // reload does not replay it (M-3); the state stays as it is for
  // this session's modal, which the user can still close normally.
  useEffect(() => {
    if (showing && perm === "denied" && !embedded) {
      markPushBlockedSeen();
    }
  }, [showing, perm, embedded]);

  // Dialog focus basics (skill checklist §1; ShareSheet's
  // established pattern): when the modal takes the slot, focus
  // moves to its primary action; when it closes, focus returns
  // to whatever held it before. Tab keeps cycling inside the
  // card (trapTab below). Escape deliberately does NOT close
  // the modal — the donation modal's rule, kept here.
  useEffect(() => {
    if (showing) {
      prevFocusRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      primaryRef.current?.focus();
    } else if (prevFocusRef.current) {
      prevFocusRef.current.focus();
      prevFocusRef.current = null;
    }
  }, [showing]);

  // Minimal focus trap: keep Tab cycling inside the card.
  const trapTab = (e: ReactKeyboardEvent) => {
    if (e.key !== "Tab" || !cardRef.current) return;
    const focusables = cardRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  if (notifyPopup && closing) {
    // Completion note of the ?notify=1 popup: shown for ~800ms while
    // window.close() runs; keeps a manual 閉じる button for browsers
    // that refuse to close the window.
    return (
      <div
        className="pointer-events-auto fixed inset-0 z-[15000] flex items-center justify-center bg-black/55 p-4"
        role="dialog"
        aria-modal="true"
        aria-label={t("通知のお願い")}
      >
        <div className="w-[min(94vw,340px)] rounded-2xl bg-slate-900 p-5 text-center text-slate-100 shadow-2xl ring-1 ring-sky-400/40">
          <p className="text-lg font-bold leading-snug">
            {t("許可しました！この窓を閉じます")}
          </p>
          <button
            type="button"
            onClick={() => {
              try {
                window.close();
              } catch {
                /* ignore */
              }
            }}
            className="mt-3 min-h-11 rounded-full bg-sky-700 px-5 py-2.5 text-base font-bold text-white shadow transition hover:bg-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {t("閉じる")}
          </button>
        </div>
      </div>
    );
  }

  if (!showing) return null;

  const close = () => setClosed(true);
  const denied = perm === "denied";
  const embeddedGuide = embedded;
  const accept = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await enablePush();
    } finally {
      setBusy(false);
      // Re-read the permission: granted retires the card via
      // `want`; a fresh "denied" flips the copy below to the
      // browser-settings guidance; still "default" (the browser
      // prompt itself was dismissed) keeps the ask on screen so
      // the user can retry or close it with ✕.
      if (pushSupported()) setPerm(Notification.permission);
    }
    // ?notify=1 popup: enablePush() already waited for the push
    // subscription + relay registration; granted → completion note
    // and auto-close.
    if (notifyPopup && pushSupported() && Notification.permission === "granted") {
      beginAutoClose();
    }
  };
  // Modal presentation, same as DonationPromptCard (2026-12-14):
  // a full-screen backdrop blocks all background interaction
  // and the card can ONLY be dismissed with its ✕ button (or
  // the primary action) — no backdrop-click dismiss, no
  // auto-dismiss, no Esc handler. z-15000 matches the donation
  // modal; the queue guarantees the two never coexist.
  // Skill-checklist pass (2026-12-15): both buttons keep a
  // ≥40px hit area (primary min-h-11 = 44px, ✕ is 40×40), the
  // body copy is text-base, and the primary fill is sky-700 —
  // measured white-on-sky-500 was 2.77:1 and sky-600 4.10:1,
  // both under the 4.5:1 text threshold, while sky-700 gives
  // 5.93:1 (hover sky-800: 7.56:1). The focus ring is an
  // explicit white 2px ring (codebase focus-visible pattern):
  // white measures 5.93:1 against the sky-700 fill and far
  // above 3:1 against the slate-900 card, where the theme
  // accent (#0284c7, 1.45:1 against the fill) would wash out.
  return (
    <div
      className="pointer-events-auto fixed inset-0 z-[15000] flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t("通知のお願い")}
      onKeyDown={trapTab}
    >
      <div
        ref={cardRef}
        className="max-h-[calc(100dvh-2rem)] w-[min(94vw,420px)] overflow-y-auto rounded-2xl bg-slate-900 p-5 text-slate-100 shadow-2xl ring-1 ring-sky-400/40"
      >
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 ring-1 ring-sky-400/30">
            <LucideGlyph name="bell" size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-bold leading-snug">
              {embeddedGuide
                ? t("この画面では通知を許可できません")
                : denied
                  ? t("通知がブロックされています")
                  : t("Web OS からのお知らせを受け取りますか？")}
            </p>
            <p className="mt-1 text-base leading-relaxed text-slate-300">
              {embeddedGuide
                ? t("埋め込み画面（Google Apps Script）ではブラウザが通知の許可ダイアログを出せません。別タブで開いて「通知を ON にする」を押すと許可できます。")
                : denied
                  ? t("ブラウザの設定で、このサイトの通知が拒否されています。アドレスバーの左にあるサイト設定を開き、「通知」を許可に変えてください。")
                  : t("新しい機能や大切なお知らせを、ブラウザの通知でお届けします。あとから設定アプリでいつでも切り替えられます。")}
            </p>
            {embeddedGuide ? (
              <>
                <button
                  ref={primaryRef}
                  onClick={() => {
                    const win = openPushNotifyPopup();
                    if (!win) setPopupBlocked(true);
                  }}
                  className="mt-3 min-h-11 rounded-full bg-sky-700 px-5 py-2.5 text-base font-bold text-white shadow transition hover:bg-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  {t("別タブで開いて通知を許可する")}
                </button>
                {popupBlocked && (
                  <a
                    href={pushNotifyTabUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 block text-sm font-semibold text-sky-300 underline"
                  >
                    {t("ポップアップがブロックされました。タップして別タブで開く")}
                  </a>
                )}
              </>
            ) : denied ? (
              <button
                ref={primaryRef}
                onClick={close}
                className="mt-3 min-h-11 rounded-full bg-sky-700 px-5 py-2.5 text-base font-bold text-white shadow transition hover:bg-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                {t("閉じる")}
              </button>
            ) : (
              <button
                ref={primaryRef}
                onClick={() => void accept()}
                disabled={busy}
                className="mt-3 min-h-11 rounded-full bg-sky-700 px-5 py-2.5 text-base font-bold text-white shadow transition hover:bg-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
              >
                {busy ? t("設定しています…") : t("通知を ON にする")}
              </button>
            )}
          </div>
          <button
            onClick={close}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm text-slate-300 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            aria-label={t("閉じる")}
          >
            <LucideGlyph name="x" size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Low-storage warning card (Wave 7, 2026-12-13): when the
 * origin's storage quota is nearly exhausted (usage over 90%
 * or under 100 MB remaining — lib/storagePersist.isStorageLow),
 * show ONE quiet card per session in the bottom-right stack.
 * The session flag lives in sessionStorage, so the card never
 * nags repeatedly within a session but can warn again on a
 * later visit if the situation is still bad. The action opens
 * the Settings app, whose storage section shows the usage and
 * offers the one-click cache clearing. Shown a little after
 * boot (and only once unlocked / past setup) so it does not
 * collide with the first-run cards.
 */
function StorageLowCard() {
  const wm = useWindowManager();
  const info = useStoragePersistInfo();
  const [visible, setVisible] = useState(false);
  const low = isStorageLow(info);

  useEffect(() => {
    if (!low || visible) return;
    if (storageLowWarnedThisSession()) return;
    const timer = setTimeout(() => {
      if (!isUnlockedForSession() || needsOobe()) return;
      if (storageLowWarnedThisSession()) return;
      markStorageLowWarned();
      setVisible(true);
    }, 20000);
    return () => clearTimeout(timer);
  }, [low, visible]);

  const slot = usePopupSlot("storage", POPUP_PRIORITY.storage, visible, {
    exemptFromGrace: true,
  });
  if (!visible || !slot) return null;
  const remaining =
    info.usage !== null && info.quota !== null
      ? Math.max(0, info.quota - info.usage)
      : null;
  const close = () => setVisible(false);
  return (
    <div className="pointer-events-auto w-full rounded-2xl bg-slate-900/95 p-3 text-slate-100 shadow-2xl ring-1 ring-amber-400/30">
      <div className="flex items-start gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 ring-1 ring-amber-400/30">
          <LucideGlyph name="save" size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold leading-snug">
            {t("ストレージの空き容量が少なくなっています")}
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
            {remaining !== null
              ? t("残りは約{remaining}です。設定からキャッシュを削除すると空きが増えることがあります。", {
                  remaining: formatBytes(remaining),
                })
              : t("設定からキャッシュを削除すると空きが増えることがあります。")}
          </p>
          <button
            onClick={() => {
              close();
              wm.openWindow("settings", t("設定"), "settings");
            }}
            className="mt-2 rounded-full bg-amber-500 px-3 py-1.5 text-xs font-bold text-white shadow transition hover:bg-amber-400"
          >
            {t("設定で確認する")}
          </button>
        </div>
        <button
          onClick={close}
          className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-xs text-slate-300 hover:bg-white/20"
          aria-label={t("閉じる")}
        >
          <LucideGlyph name="x" size={13} />
        </button>
      </div>
    </div>
  );
}

/**
 * Download-folder reconnect card (2026-12-18, C-1): a folder the
 * user picked as the shared save destination comes back from a
 * browser restart with its permission at "prompt", so direct
 * saves quietly fall back to plain downloads until someone
 * re-grants it — and re-granting needs a user gesture, which the
 * per-screen flows each had to beg for separately. This card
 * gathers that into ONE click at startup: it appears only while
 * a picked folder is waiting, and disappears the moment the
 * permission lands (or the user closes it for this session).
 */
function FolderReconnectCard() {
  const [info, setInfo] = useState<DownloadDirInfo | null>(null);
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (closed) return;
    let alive = true;
    const check = async () => {
      if (!isUnlockedForSession() || needsOobe()) return;
      const i = await downloadDirInfo();
      if (alive) setInfo(i && i.state === "prompt" ? i : null);
    };
    const t0 = setTimeout(check, 6000);
    const iv = setInterval(check, 30000);
    return () => {
      alive = false;
      clearTimeout(t0);
      clearInterval(iv);
    };
  }, [closed]);

  const visible = !!info && !closed;
  const slot = usePopupSlot("folder", POPUP_PRIORITY.folder, visible, {
    exemptFromGrace: true,
  });
  if (!visible || !slot || !info) return null;

  const reconnect = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await reconnectDownloadDir();
      if (ok) {
        setInfo(null);
      } else {
        // Still not granted (dismissed prompt or "denied"): stop
        // nagging for this session — the per-screen flows remain.
        setClosed(true);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pointer-events-auto w-full rounded-2xl bg-slate-900/95 p-3 text-slate-100 shadow-2xl ring-1 ring-sky-400/30">
      <div className="flex items-start gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 ring-1 ring-sky-400/30">
          <LucideGlyph name="folder-open" size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold leading-snug">
            {t("保存先フォルダの再接続")}
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
            {t(
              "「{name}」への保存許可が確認待ちです。再接続すると、ダウンロードがこのフォルダへ直接保存されます。",
              { name: info.name },
            )}
          </p>
          <button
            onClick={reconnect}
            disabled={busy}
            className="mt-2 rounded-full bg-sky-500 px-3 py-1.5 text-xs font-bold text-white shadow transition hover:bg-sky-400 disabled:opacity-60"
          >
            {t("再接続する")}
          </button>
        </div>
        <button
          onClick={() => setClosed(true)}
          className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-xs text-slate-300 hover:bg-white/20"
          aria-label={t("閉じる")}
        >
          <LucideGlyph name="x" size={13} />
        </button>
      </div>
    </div>
  );
}

function FeedbackPromptCard() {
  const wm = useWindowManager();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let last = 0;
    try {
      last = Number(localStorage.getItem(FEEDBACK_PROMPT_KEY) ?? 0) || 0;
    } catch {
      /* storage blocked — treat as never shown */
    }
    if (Date.now() - last < FEEDBACK_PROMPT_INTERVAL_MS) return;
    const timer = setTimeout(() => {
      // Review #7: this card used to fire without the lock / OOBE
      // check the other cards run — never prompt over the lock
      // screen or the setup wizard.
      if (!isUnlockedForSession() || needsOobe()) return;
      setVisible(true);
    }, 90000);
    return () => clearTimeout(timer);
  }, []);

  const slot = usePopupSlot("feedback", POPUP_PRIORITY.feedback, visible);
  if (!visible || !slot) return null;
  const snooze = () => {
    try {
      localStorage.setItem(FEEDBACK_PROMPT_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
    setVisible(false);
  };
  return (
    <div className="pointer-events-auto w-full rounded-2xl bg-slate-900/95 p-3 text-slate-100 shadow-2xl ring-1 ring-emerald-400/30">
      <div className="flex items-start gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 ring-1 ring-emerald-400/30">
          <LucideGlyph name="messages-square" size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold leading-snug">
            {t("Web OSへのフィードバックをお願いします")}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
            {t("困っていることや「こうしてほしい」を教えてください。内容は定期的に確認して改善します。")}</p>
          <button
            onClick={() => {
              snooze();
              wm.openWindow("feedback", t("フィードバック"), "messages-square");
            }}
            className="mt-2 rounded-full bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white shadow transition hover:bg-emerald-400"
          >
            {t("改善点を記入してください")}</button>
        </div>
        <button
          onClick={snooze}
          className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-xs text-slate-300 hover:bg-white/20"
          aria-label={t("閉じる")}
        >
          <LucideGlyph name="x" size={13} />
        </button>
      </div>
    </div>
  );
}

/** First trigger (changed 2026-12-01, user request — deliberately
 *  NOT a plain elapsed-time threshold): the app has been brought to
 *  the foreground for the 3rd time this session, with at least
 *  10 s of accumulated use by then. Repeat visitors get asked;
 *  one long first session does not trigger this path. */
const RATING_REVISIT_COUNT = 3;
const RATING_REVISIT_MIN_MS = 10_000;
const RATING_CLOSE_MIN_MS = 5_000;
/** Apps never asked about: the Feedback app itself (rating it inside
 *  its own feedback loop would be noise). */
const RATING_EXCLUDED_APPS: ReadonlySet<string> = new Set(["feedback"]);

/**
 * Per-app rating prompt (2026-12-01): while an app's window is in
 * the foreground, its use time accumulates (per appId, across
 * windows and focus switches, this session only). The prompt is
 * shown AT MOST ONCE per app per session, at whichever comes first:
 *   - the app is brought to the foreground for the 3rd time this
 *     session with 10 s+ of accumulated use (repeat-visit trigger;
 *     a single long first session never fires this path), or
 *   - a window of the app is closed after 5 s+ of accumulated use
 *     (shown by the shell right after the close, once no window of
 *     that app remains open).
 * Locked / setup-wizard time never counts and the card never fires
 * while locked or in setup (checked both while counting and again
 * when firing). Answers are stored on-device via lib/appRatings
 * and delivered to the relay by lib/ratingSync (queued while
 * offline, retried on reconnect / next launch).
 *
 * Presentation (2026-12-02, user request): NOT a centered modal —
 * a compact widget at the top-right (no backdrop, never blocks
 * the app), and tapping a star sends instantly (no confirm
 * button). 1–2 stars keep the widget open with an optional reason
 * field; the reason attaches to the already-sent rating under the
 * same id (lib/appRatings.updateRatingComment).
 */
function AppRatingPrompt() {
  const wm = useWindowManager();
  const [prompt, setPrompt] = useState<{ appId: string; title: string } | null>(null);
  const promptRef = useRef<{ appId: string; title: string } | null>(null);
  const askedRef = useRef<Set<string>>(new Set());
  const accumRef = useRef<Map<string, number>>(new Map());
  /** Foreground-visit count per appId (first-trigger bookkeeping). */
  const visitsRef = useRef<Map<string, number>>(new Map());
  const fgRef = useRef<{ winId: string; appId: string; title: string; since: number } | null>(null);
  const prevWindowsRef = useRef<WindowState[]>([]);

  // Rating delivery: flush anything queued from earlier sessions
  // and arm the online-recovery flush (lib/ratingSync). This
  // component is always mounted in the shell overlay stack.
  useEffect(() => {
    initRatingSync();
  }, []);

  // Widget state (presentation only — the firing conditions above
  // are unchanged). Reset for every prompt.
  // Phases (2026-12-02, user request — compact top-right widget,
  // instant send): "ask" shows the star row; tapping a star saves
  // and sends the rating immediately and moves to "thanks" (3+,
  // auto-dismisses) or "reason" (1–2: the optional reason field
  // stays open in the same widget); sending the reason attaches it
  // to the already-sent rating (same id) and moves to
  // "reasonThanks" (auto-dismisses).
  const [picked, setPicked] = useState(0);
  const [hovered, setHovered] = useState(0);
  const [phase, setPhase] = useState<"ask" | "thanks" | "reason" | "reasonThanks">("ask");
  const [comment, setComment] = useState("");
  /** Id of the rating saved at star-tap time; the reason attaches
   *  to this exact entry (lib/appRatings.updateRatingComment). */
  const [sentId, setSentId] = useState<string | null>(null);
  const dismissTimerRef = useRef<number | null>(null);
  useEffect(() => {
    setPicked(0);
    setHovered(0);
    setPhase("ask");
    setComment("");
    setSentId(null);
  }, [prompt?.appId]);

  const dismiss = useCallback(() => {
    if (dismissTimerRef.current !== null) {
      window.clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    promptRef.current = null;
    setPrompt(null);
  }, []);

  // Completion phases dismiss themselves after a few seconds.
  useEffect(() => {
    if (phase !== "thanks" && phase !== "reasonThanks") return;
    const timer = window.setTimeout(dismiss, 2600);
    return () => window.clearTimeout(timer);
  }, [phase, dismiss]);

  // The reason phase stays open while the user thinks/types, but
  // not forever: 90 s without a keystroke closes the widget (the
  // rating itself was already sent at star-tap time and stays
  // valid with no reason attached).
  useEffect(() => {
    if (phase !== "reason") return;
    const timer = window.setTimeout(dismiss, 90000);
    return () => window.clearTimeout(timer);
  }, [phase, comment, dismiss]);

  const showPrompt = useCallback((appId: string, title: string) => {
    if (RATING_EXCLUDED_APPS.has(appId)) return;
    if (askedRef.current.has(appId)) return;
    // One card at a time: a trigger that collides with a visible card
    // is dropped (the app is NOT marked asked, so a later close of
    // another window can still ask — the 45 s path won't re-fire).
    if (promptRef.current) return;
    if (!isUnlockedForSession() || needsOobe()) return;
    askedRef.current.add(appId);
    const next = { appId, title };
    promptRef.current = next;
    setPrompt(next);
  }, []);

  /** Fold the current foreground stretch into the per-app total. */
  const settleForeground = useCallback((now: number) => {
    const fg = fgRef.current;
    if (!fg) return;
    accumRef.current.set(
      fg.appId,
      (accumRef.current.get(fg.appId) ?? 0) + Math.max(0, now - fg.since),
    );
    fg.since = now;
  }, []);

  // Foreground tracking + close detection, driven by the window
  // manager: the active window (activeId, non-minimized) is the one
  // in the foreground; a window disappearing from `windows` is a
  // close (WindowManager.closeWindow is the only removal path).
  useEffect(() => {
    const now = Date.now();
    settleForeground(now);
    const currentIds = new Set(wm.windows.map((w) => w.id));
    for (const closed of prevWindowsRef.current) {
      if (currentIds.has(closed.id)) continue;
      if ((accumRef.current.get(closed.appId) ?? 0) < RATING_CLOSE_MIN_MS) continue;
      if (wm.windows.some((w) => w.appId === closed.appId)) continue;
      showPrompt(closed.appId, closed.title);
    }
    prevWindowsRef.current = wm.windows;
    const active = wm.windows.find((w) => w.id === wm.activeId && !w.minimized) ?? null;
    if (!active) {
      fgRef.current = null;
      return;
    }
    if (fgRef.current?.winId !== active.id) {
      fgRef.current = { winId: active.id, appId: active.appId, title: active.title, since: now };
      // Repeat-visit trigger: count this foregrounding of the app;
      // on the 3rd visit with enough accumulated use, ask now.
      // (showPrompt itself re-checks locked / setup state.)
      const visits = (visitsRef.current.get(active.appId) ?? 0) + 1;
      visitsRef.current.set(active.appId, visits);
      if (
        visits >= RATING_REVISIT_COUNT &&
        (accumRef.current.get(active.appId) ?? 0) >= RATING_REVISIT_MIN_MS
      ) {
        showPrompt(active.appId, active.title);
      }
    } else {
      fgRef.current.title = active.title;
    }
  }, [wm.windows, wm.activeId, settleForeground, showPrompt]);

  const slot = usePopupSlot("rating", POPUP_PRIORITY.rating, prompt !== null);
  if (!prompt || !slot) return null;
  // Presentation (2026-12-02, user request): a compact widget in
  // the top-right corner — noticeable, but no backdrop overlay and
  // nothing blocks the app underneath. Tapping a star IS the send:
  // the rating is saved and flushed immediately, a short thanks
  // follows, and for 1–2 stars the optional reason field opens in
  // the same widget; sending the reason attaches it to the rating
  // already sent (same entry id — see lib/appRatings).
  const activeScore = hovered || picked;
  const activeStep = RATING_STEPS.find((s) => s.score === activeScore);
  const pick = (score: RatingScore) => {
    if (phase !== "ask") return;
    setPicked(score);
    setHovered(0);
    const id = saveRating(prompt.appId, score, appVersion(prompt.appId));
    setSentId(id);
    void flushPendingRatings();
    setPhase(score <= 2 ? "reason" : "thanks");
  };
  const sendReason = () => {
    if (!sentId) return;
    if (!updateRatingComment(sentId, comment)) return;
    void flushPendingRatings();
    setPhase("reasonThanks");
  };
  return (
    <div
      className="pointer-events-auto fixed right-3 z-[10003] w-[min(92vw,372px)]"
      style={{ top: "calc(0.75rem + env(safe-area-inset-top))" }}
      role="dialog"
      aria-label={t("「{title}」の使い心地を教えてください", { title: prompt.title })}
    >
      <div className="rounded-2xl bg-white/95 p-4 text-slate-800 shadow-2xl ring-1 ring-slate-200 backdrop-blur dark:bg-slate-900/95 dark:text-slate-100 dark:ring-slate-700">
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 text-[15px] font-bold leading-snug">
            {t("「{title}」の使い心地を教えてください", { title: prompt.title })}
          </p>
          <button
            type="button"
            onClick={dismiss}
            aria-label={t("閉じる")}
            className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <LucideGlyph name="x" size={13} />
          </button>
        </div>
        {phase === "ask" && (
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {t("星をタップすると、そのまま評価が送信されます。")}
          </p>
        )}
        <div
          className="mt-2 flex flex-wrap items-center gap-1"
          onMouseLeave={() => setHovered(0)}
        >
          {([1, 2, 3, 4, 5] as const).map((score) => (
            <button
              key={score}
              type="button"
              disabled={phase !== "ask"}
              aria-label={t(RATING_STEPS.find((s) => s.score === score)?.label ?? "")}
              onMouseEnter={() => phase === "ask" && setHovered(score)}
              onFocus={() => phase === "ask" && setHovered(score)}
              onClick={() => pick(score)}
              className={`rounded-lg px-1 text-[42px] leading-none transition-transform ${
                phase === "ask" ? "hover:scale-110" : "cursor-default"
              } ${score <= activeScore ? "text-amber-400" : "text-slate-300 dark:text-slate-600"}`}
            >
              <LucideGlyph name="star" size={40} />
            </button>
          ))}
          <span className="ml-2 min-w-0 text-[13px] font-semibold leading-snug text-amber-600 dark:text-amber-400">
            {phase === "ask"
              ? activeStep
                ? t(activeStep.label)
                : t("星を選んでください")
              : t(RATING_STEPS.find((s) => s.score === picked)?.label ?? "")}
          </span>
        </div>
        {(phase === "thanks" || phase === "reasonThanks") && (
          <p className="mt-2 text-[13px] font-semibold leading-relaxed text-emerald-600 dark:text-emerald-400">
            {t("ありがとうございます！評価を送信しました。")}
          </p>
        )}
        {phase === "reason" && (
          <div className="mt-2">
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t("評価を送信しました。")}
            </p>
            <label
              htmlFor="webos-rating-comment"
              className="mt-2 block text-xs font-medium leading-relaxed text-slate-500 dark:text-slate-400"
            >
              {t("どのようなところが良くないか、よければ書いてください（任意）")}
            </label>
            <textarea
              id="webos-rating-comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={RATING_COMMENT_MAX}
              rows={3}
              placeholder={t("良くなかったところを書いてください（任意）")}
              className="mt-1 w-full resize-none rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-800 outline-none ring-amber-400 placeholder:text-slate-400 focus:ring-2 dark:bg-slate-800 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={sendReason}
              disabled={!comment.trim()}
              className="mt-2 w-full rounded-full bg-amber-500 px-4 py-2 text-sm font-bold text-white shadow transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t("理由を送る")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Ad-gate thank-you surprise (2026-12-13): when an ad-gate pass
 * (?rxpass=) is accepted, lib/supporterRewards records a reward
 * draw and stashes it as the pending surprise. This card shows it
 * EXACTLY ONCE — closing clears the stash, and a revisit with the
 * stored token alone never re-arms it. It queues above the
 * guidance cards and is exempt from the boot grace (it is the
 * receipt for the user's own locker trip, and the landing is a
 * fresh page load). The celebration is FULL-SCREEN (owner
 * instruction 2026-12-14 「紙吹雪の演出は全画面にして」):
 * AdThanksConfetti below rains confetti across the whole
 * viewport, scaled by the reward's rarity — the card itself only
 * keeps its rarity-coloured ring. The hidden achievement
 * unlocks as soon as a surprise is pending, even if the card
 * itself is suppressed by the popup-off setting.
 */
const RARITY_RING = {
  common: "ring-sky-400/50",
  rare: "ring-sky-400/60",
  epic: "ring-violet-400/70",
  legendary: "ring-amber-300/90",
} as const;

/**
 * The full-screen confetti burst for a pending surprise. Keyed
 * by the surprise itself, so it fires once per pass landing —
 * independently of whether the thank-you card is shown (the
 * popup-off setting suppresses the card, never the celebration
 * of a pass the user just made) — and SupporterConfetti retires
 * itself after a few seconds.
 */
function AdThanksConfetti() {
  const [surprise, setSurprise] = useState<AppliedReward | null>(() =>
    pendingSurprise(),
  );
  useEffect(() => {
    const fn = () => setSurprise(pendingSurprise());
    window.addEventListener(SUPPORTER_SURPRISE_EVENT, fn);
    return () => window.removeEventListener(SUPPORTER_SURPRISE_EVENT, fn);
  }, []);
  if (!surprise) return null;
  return (
    <SupporterConfetti
      rarity={surprise.def.rarity}
      burstKey={`${surprise.def.id}:${surprise.pointsAwarded}`}
    />
  );
}

function AdThanksCard() {
  const wm = useWindowManager();
  const [surprise, setSurprise] = useState<AppliedReward | null>(() => pendingSurprise());

  useEffect(() => {
    const fn = () => setSurprise(pendingSurprise());
    window.addEventListener(SUPPORTER_SURPRISE_EVENT, fn);
    return () => window.removeEventListener(SUPPORTER_SURPRISE_EVENT, fn);
  }, []);

  useEffect(() => {
    if (surprise) unlockAchievement("ad-supporter");
  }, [surprise]);

  const slot = usePopupSlot("adthanks", POPUP_PRIORITY.thanks, surprise !== null, {
    // Exempt from the boot grace: the pass landing is itself a
    // fresh page load, so a graced card would only ever appear
    // minutes after the moment it celebrates (field report
    // 2026-12-13: the achievement unlocked, the card never did).
    exemptFromGrace: true,
  });

  const ring = surprise ? RARITY_RING[surprise.def.rarity] : null;

  if (!surprise || !slot || !ring) return null;
  const close = () => {
    clearPendingSurprise();
    setSurprise(null);
  };
  // Cumulative supporter score AFTER this pass was recorded
  // (recordAdGatePass saves before the surprise event fires),
  // plus whether the hidden room is already unlocked — both
  // shown so the reward's point part has a visible home and a
  // stated use (2026-12-14 feedback: "ポイントどうやって使うん？").
  const supporterNow = loadSupporterState();
  const openRewardHome = () => {
    if (isSupporterAppUnlocked(supporterNow)) {
      wm.openWindow("supporterroom", t("サポーターの小部屋"), "gift");
    } else {
      wm.openWindow("support", t("応援・寄付"), "heart");
    }
    close();
  };
  return (
    <div
      className={`pointer-events-auto relative w-full overflow-hidden rounded-2xl bg-slate-900/95 p-5 text-slate-100 shadow-2xl ring-2 ${ring}`}
    >
      <div className="relative flex items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500/20 ring-1 ring-amber-400/40">
          <LucideGlyph name="gift" size={24} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold leading-snug">
            {t("応援ありがとうございます！")}
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
            {t("広告を見て応援してくれたお礼に、プレゼントが届きました。")}
          </p>
          <p className="mt-3 text-center text-xl font-extrabold leading-snug text-amber-300">
            <span className="inline-flex items-center gap-1.5"><LucideGlyph name="gift" size={19} /> {surprise.label}</span>
          </p>
          {surprise.pointsAwarded > 0 && (
            <p className="mt-1 text-center text-sm font-bold text-slate-100">
              +{surprise.pointsAwarded.toLocaleString()} {t("ポイント")}
              <span className="ml-2 text-xs font-medium text-slate-400">
                {t("累積 {n} pt", { n: supporterNow.score.toLocaleString() })}
              </span>
            </p>
          )}
          <ul className="mt-2 space-y-0.5 text-xs leading-relaxed text-slate-200">
            {/* 2026-12-30: an ad-gate pass is not Pro (owner decision
                「広告だけでは Pro にしない」) — the old "24時間 Pro パス"
                line promised Pro from a single ad and is gone. */}
            <li className="flex items-center gap-1.5">{t("Pro の有効化には、広告ゲートの通過に加えて Scratch タスクの達成も必要です。")}</li>
          </ul>
          {surprise.guaranteed && (
            <p className="mt-1 text-[11px] font-medium text-amber-300">
              {t("今回は3回ごとの上位賞確定回でした")}
            </p>
          )}
          {surprise.boosted && (
            <p className="mt-1 text-[11px] font-medium text-sky-300">
              {t("選んだ広告の単価が高いため、レア以上の確率が上がっていました")}
            </p>
          )}
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            {t("ポイントは「応援・寄付」アプリのポイント交換で、限定壁紙や隠しアプリの直接アンロック、Pro 24時間パスなどと交換できます。お金に換えるものではありません。")}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              onClick={close}
              className="rounded-full bg-amber-500 px-4 py-2 text-sm font-bold text-white shadow transition hover:bg-amber-400"
            >
              {t("受け取る")}
            </button>
            <button
              onClick={openRewardHome}
              className="rounded-full bg-white/10 px-3 py-2 text-xs font-semibold text-slate-100 ring-1 ring-white/20 transition hover:bg-white/20"
            >
              {isSupporterAppUnlocked(supporterNow)
                ? t("サポーターの小部屋で見る")
                : t("ポイントと特典を見る")}
            </button>
          </div>
        </div>
        <button
          onClick={close}
          className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-xs text-slate-300 hover:bg-white/20"
          aria-label={t("閉じる")}
        >
          <LucideGlyph name="x" size={13} />
        </button>
      </div>
    </div>
  );
}

/**
 * Support appeal card (2026-12-13, owner instruction; revised
 * 2026-12-14 by owner decisions).
 *
 * Shown IN-APP (not via Web Push) on EVERY launch — on the
 * first run 2 minutes after the setup wizard completes, on
 * later launches immediately after unlock (the earlier
 * 2nd-boot / 72-hour targeting was removed; see
 * lib/donationPrompt, which also cleans up the legacy
 * records). It rides the popup queue at the lowest priority
 * (boot-grace exempt, but still suppressed by the settings
 * "hide popups" switch), never shows in a guest session, and
 * never over the lock screen or the setup wizard. When it
 * appears it is MODAL (2026-12-14): the backdrop blocks the
 * whole shell until the user dismisses it with the ✕ button
 * or takes the primary action. Sized a touch larger than the
 * rating card.
 *
 * The appeal LEADS with ad support (owner instruction):
 * watching an ad is the headline ask, the primary button opens
 * the Support app （応援・寄付） whose top section is the ad
 * frame, and the copy teases that a surprise awaits — without
 * saying what it is. Donations (PayPay / crypto) are mentioned
 * second, in the body text only. If the ad gate has no live
 * tier, the card falls back to a donation-led variant.
 */
function DonationPromptCard() {
  const wm = useWindowManager();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Housekeeping for the every-boot rule: drop the legacy
    // boot-count / last-shown records (lib/donationPrompt).
    prepareDonationPrompt();
    if (isGuestSession()) return;
    if (!donationPromptEligible()) return;
    // Timing (2026-12-14 owner final, replacing the interim
    // 1-minute rule): on the FIRST run — the setup wizard was
    // still pending when this session booted — show 2 minutes
    // after the wizard completes. On every LATER launch, show
    // immediately after unlock. Poll until the session is
    // unlocked and the wizard is done; gives up after 30
    // minutes so a session that never gets there stays quiet.
    const oobePendingAtBoot = needsOobe();
    const startedAt = Date.now();
    let showTimer: ReturnType<typeof setTimeout> | undefined;
    const timer = setInterval(() => {
      if (Date.now() - startedAt > 30 * 60 * 1000) {
        clearInterval(timer);
        return;
      }
      // Once per page load (2026-12-18): a remount of this card
      // inside the same load must not re-arm the modal — see
      // lib/donationPrompt's shownThisLoad.
      if (donationPromptShownThisLoad()) {
        clearInterval(timer);
        return;
      }
      if (!isUnlockedForSession() || needsOobe()) return;
      if (isGuestSession()) {
        clearInterval(timer);
        return;
      }
      clearInterval(timer);
      showTimer = setTimeout(() => {
        if (donationPromptShownThisLoad()) return;
        markDonationPromptShown();
        setVisible(true);
      }, oobePendingAtBoot ? 2 * 60 * 1000 : 800);
    }, 1000);
    return () => {
      clearInterval(timer);
      if (showTimer) clearTimeout(showTimer);
    };
  }, []);

  // Boot-grace exempt (the 1-minute timing outranks the queue's
  // grace, owner decision 2026-12-14) but still suppressed by
  // the settings hide-popups switch.
  const slot = usePopupSlot("donation", POPUP_PRIORITY.donation, visible, {
    exemptFromGrace: true,
    exemptFromSuppression: false,
  });

  if (!visible || !slot) return null;
  const close = () => setVisible(false);
  const adGateLive = visibleAdGateTiers().length > 0;
  // Modal presentation (2026-12-14 owner decision): a
  // full-screen backdrop blocks all background interaction and
  // the card can ONLY be dismissed with its ✕ button (or by
  // taking the primary action, which opens the Support app) —
  // no backdrop-click dismiss, no auto-dismiss, no Esc handler.
  // z-15000 sits above windows and panels, below the lock
  // screen / setup wizard (z-19000+), which never coexist with
  // it anyway: the card only becomes visible after unlock with
  // the wizard completed.
  return (
    <div
      className="pointer-events-auto fixed inset-0 z-[15000] flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t("応援のお願い")}
    >
      <div className="w-[min(94vw,420px)] rounded-2xl bg-slate-900 p-5 text-slate-100 shadow-2xl ring-1 ring-rose-400/40">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 ring-1 ring-rose-400/30">
            <LucideGlyph name="heart" size={20} color="#fb7185" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-bold leading-snug">
              {adGateLive
                ? t("広告を見てくれると嬉しいです")
                : t("いつもありがとうございます")}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-slate-300">
              {adGateLive
                ? t("広告を見てもらえると開発の支えになります。サプライズもあります。寄付（PayPay・暗号資産）での応援もできます")
                : t("寄付での支援が開発の支えになります（PayPay・暗号資産）")}
            </p>
            <button
              onClick={() => {
                close();
                wm.openWindow("support", t("応援・寄付"), "heart");
              }}
              className="mt-3 rounded-full bg-rose-500 px-5 py-2.5 text-base font-bold text-white shadow transition hover:bg-rose-400"
            >
              {adGateLive ? t("広告を見て支援する") : t("応援ページを開く")}
            </button>
          </div>
          <button
            onClick={close}
            className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-sm text-slate-300 hover:bg-white/20"
            aria-label={t("閉じる")}
          >
            <LucideGlyph name="x" size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Pro banner (2026-12-13, owner decision; enlarged 2026-12-14
 * after a friend never noticed the slim version): a prominent
 * bar shown only while Pro (rx) is NOT active — its copy says
 * exactly that: go Pro and this banner disappears. The button
 * opens the dedicated Pro unlock window ("rxpanel", a hidden
 * catalogue entry hosting RxUnlockPanel directly). Until
 * 2026-12-16 it opened the Muse app ("ocha") instead, whose
 * gate screen hid the panel behind a second step — users
 * reported it as "pressing Enable Pro jumps to the Muse app",
 * so the route was split out. It is a persistent fixture, not
 * a popup: it does not join the popup queue, and it sits below
 * the popup stack (z-10002) and far below the lock screen /
 * setup wizard (z-19000+), so it never covers them. Pro
 * devices never see it.
 *
 * Placement (2026-12-16, external review round 3 #1): the bar
 * used to float at the top centre of the screen. A centred bar
 * still landed on the title-bar buttons of ordinary windows —
 * windows cascade from the top-left, so a wide window's close
 * / maximise buttons sit near the horizontal centre on wide
 * screens, exactly where the bar was. Adding a × (round 2) did
 * not change that geometry. The bar now lives at the BOTTOM
 * LEFT, above the taskbar: no window carries its control
 * buttons at the bottom of the screen (title bars are at a
 * window's top, and even a window dragged to the very bottom
 * edge keeps its buttons at its own top), so the bar cannot
 * cover them. It is also slimmer than the top-centre version.
 * The Ubuntu theme's left dock runs the full height of the
 * screen, so there the bar shifts right past it. On narrow
 * screens the copy wraps inside the bar instead of
 * overflowing.
 */
const PRO_BANNER_DISMISS_KEY = "webos.probanner.dismissed.v1";

function ProBanner() {
  const wm = useWindowManager();
  const { pro, ready } = useRx();
  const settings = useOsSettings();
  const theme = shellThemeOf(settings);
  // Dismissal (2026-12-16, external review #1): the bar carries
  // its own ×: closing it hides it for the rest of the session
  // (sessionStorage — it returns on the next launch, and going
  // Pro still removes it for good). It is NOT persisted across
  // sessions on purpose: the fixture's job is to be seen.
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(PRO_BANNER_DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });
  // Window cover (2026-12-18 UX report; widened 2026-12-31 M-4
  // handson): the pill is a fixed fixture at z-9000, so an open app
  // window rendered UNDER it and the pill floated over the window's
  // bottom-left corner (settings sidebar / body). While any window on
  // the active desk is open (minimized ones do not count), the pill
  // steps aside entirely; it returns once every window is closed or
  // minimized.
  const coveredByWindow = wm.windows.some(
    (w) =>
      !w.minimized &&
      !w.minimizing &&
      (w.deskId ?? wm.desks[0]?.id) === wm.activeDeskId,
  );
  // Phone shell (2026-12-30 QA): its home dock sits right where the
  // fixed pill lands (bottom 4rem) and the banner covered the dock and
  // the QuickDock pills. The phone shell keeps its own chrome, so the
  // desktop fixture steps aside there.
  // Both hooks unconditionally (React #310/#300: short-circuiting the
  // second call changed the hook count at the 480px boundary).
  const mobileWidth = useIsMobile();
  const narrowPhone = useIsNarrowPhone();
  const phoneShell = mobileWidth || narrowPhone;
  if (!ready || pro || dismissed || coveredByWindow || phoneShell) return null;
  return (
    <div
      className="pointer-events-none fixed z-[9000]"
      style={{
        // Above every theme's bottom bar (h-12 / h-14 plus the
        // safe-area inset), with a small breathing margin.
        bottom: "calc(4rem + env(safe-area-inset-bottom))",
        // Ubuntu's dock occupies the left 56px full-height.
        left: theme === "ubuntu" ? 68 : 12,
      }}
    >
      <div className="pointer-events-auto flex max-w-[calc(100vw-1.5rem)] items-center gap-2 rounded-2xl bg-slate-900/95 py-1.5 pl-4 pr-1.5 text-slate-100 shadow-2xl ring-2 ring-amber-400/70 backdrop-blur">
        <span className="text-[13px] font-semibold leading-snug">{t("Pro にすると、このバナーは消えます")}</span>
        <button
          type="button"
          onClick={() => wm.openWindow("rxpanel", t("Pro を有効化"), "sparkles")}
          className="flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-full bg-amber-500 px-4 text-[13px] font-bold text-white shadow transition hover:bg-amber-400"
        >
          {t("Pro を有効化")}
        </button>
        <button
          type="button"
          aria-label={t("閉じる")}
          onClick={() => {
            try {
              sessionStorage.setItem(PRO_BANNER_DISMISS_KEY, "1");
            } catch {
              /* session storage unavailable — state still hides it */
            }
            setDismissed(true);
          }}
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full text-slate-300 transition hover:bg-white/15 hover:text-white"
        >
          <LucideGlyph name="x" size={16} />
        </button>
      </div>
    </div>
  );
}

/**
 * The bottom-right stack: toasts on top of the auto-update pill.
 * Rendered by Desktop under the historical name UpdatePromptDialog
 * (the confirmation dialog it used to be is gone — updates are
 * automatic now).
 */
export function UpdatePromptDialog() {
  // QuickDock (bottom-right, z-8600) sits right under this stack, so
  // toasts and cards hid the 「広告で特典」「友だちに送る」 pills
  // (2026-12-30 QA). Lift the stack to clear the dock: 108px on the
  // desktop (dock bottom 56 + 36 tall + gap), 176px on the phone shell
  // where the dock is lifted above the phone dock row (bottom 132).
  // Both hooks unconditionally (React #310/#300: short-circuiting the
  // second call changed the hook count at the 480px boundary).
  const mobileWidth = useIsMobile();
  const narrowPhone = useIsNarrowPhone();
  const phoneShell = mobileWidth || narrowPhone;
  return (
    <>
      <ProBanner />
      <div
        className="pointer-events-none fixed right-3 z-[10002] flex w-[min(92vw,360px)] flex-col gap-2"
        style={{
          bottom: phoneShell
            ? "calc(11rem + env(safe-area-inset-bottom))"
            : "calc(6.75rem + env(safe-area-inset-bottom))",
        }}
      >
        <NotificationToasts />
        <AutoUpdatePill />
        <AppRatingPrompt />
        <FeedbackPromptCard />
        <PushPromptCard />
        <StorageLowCard />
        <FolderReconnectCard />
        <AdThanksCard />
        <DonationPromptCard />
      </div>
      {/* Full-screen confetti burst for an ad-gate pass landing
          (2026-12-14): rendered at this level so the fixed
          overlay covers the whole viewport, not the toast
          stack's corner. Pointer-events-none; retires itself. */}
      <AdThanksConfetti />
      {/* iPadOS brightness dimming overlay (2026-12-08): above
          the windows but below the panel (z-10004) and the toast
          stack, so Control Center itself stays full-brightness
          while its slider is dragged — like the real thing.
          Renders nothing at full brightness. */}
      <BrightnessOverlay />
      {/* Themed notification centre / quick-settings panel
          (2026-12-02): mounted here so it works over BOTH the
          desktop and phone shells; opened from the Taskbar tray /
          clock and the PhoneShell status bar via
          components/ThemedPanel's module store. */}
      <ThemedPanel />
      {/* Windows 11 Widgets board (2026-12-17): opened from the
          win11 taskbar's left-end weather chip via WidgetsPanel's
          module store; renders nothing for other themes. */}
      <WidgetsPanel />
      {/* Workspace modes panel (Wave 5): environment presets
          (wallpaper / theme / apps), opened from the quick-settings
          "モード" tile and Spotlight via ModesPanel's module store. */}
      <ModesPanel />
      {/* Chromebook-mode tray calendar (2026-12-04): opened from
          the shelf's date segment via CbCalendarPanel's module
          store; renders nothing unless opened. */}
      <CbCalendarPanel />
    </>
  );
}
