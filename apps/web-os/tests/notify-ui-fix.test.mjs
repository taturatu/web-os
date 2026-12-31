// Unit tests for the 2026-12-31 batch:
//   - launch-time browser notification permission request (normal origin only)
//   - GAS embedded ?notify=1 flow: small popup window + auto-close receiver
//   - M-2 (phone QuickDock overlap) / M-3 (settings width + dev tiles) /
//     M-4 (desktop bars over open windows)
//   - 「ひとこと評価」quick rating card + 「感想・要望」 QuickDock button
//
// Run with:  cd apps/web-os && node --test tests/notify-ui-fix.test.mjs
// These are source-level contract checks (same style as
// owner-activation.test.mjs) — behaviour is verified by the Playwright run.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("push: auto permission request at launch is top-level + default only, with first-gesture fallback", () => {
  const src = read("src/lib/push.ts");
  assert.ok(src.includes("export function autoRequestPushPermissionOnBoot"), "exports the boot hook");
  assert.ok(src.includes("export function shouldAutoRequestPushPermission"), "pure gate is testable");
  assert.ok(
    /shouldAutoRequestPushPermission\(\s*embedded: boolean,\s*supported: boolean,\s*permission:/.test(src),
    "gate takes embedded / supported / permission",
  );
  assert.ok(
    src.includes('return !embedded && supported && permission === "default";'),
    "embedded frames, unsupported browsers, granted and denied are all excluded",
  );
  assert.ok(src.includes("if (!shouldAutoRequestPushPermission(embedded, supported, permission)) return;"));
  assert.ok(src.includes("Notification.requestPermission()"), "calls the browser prompt API");
  for (const ev of ['"pointerdown"', '"keydown"', '"touchstart"']) {
    assert.ok(src.includes(ev), `first-gesture fallback listens to ${ev}`);
  }
  assert.ok(src.includes("capture: true, passive: true"), "gesture fallback listens in the capture phase");
  assert.ok(src.includes("ensureSubscriptionAndRegister()"), "granted → subscription + relay registration tail");
  assert.ok(src.includes("autoPushRequestArmed"), "asks at most once per page load");
  assert.ok(src.includes('if (result === "denied")'), "denied stops further asks");
});

test("push: GAS popup opens the small named window with opener kept, boolean wrapper stays", () => {
  const src = read("src/lib/push.ts");
  assert.ok(src.includes('export const PUSH_NOTIFY_WINDOW_NAME = "webos-notify"'));
  assert.ok(src.includes('"popup,width=420,height=360,noopener=no"'), "small popup features with noopener=no");
  assert.ok(src.includes("export function openPushNotifyPopup(): Window | null"));
  assert.ok(src.includes("window.open(\n      pushNotifyTabUrl(),\n      PUSH_NOTIFY_WINDOW_NAME,\n      PUSH_NOTIFY_POPUP_FEATURES,"));
  assert.ok(src.includes("export function openPushNotifyTab(): boolean"));
  assert.equal(src.includes('"_blank", "noopener"'), false, "old plain new-tab window.open is gone");
});

test("ShellOverlays: launch-time auto request (top-level, non-?notify=1) and popup receiver auto-close", () => {
  const src = read("src/components/ShellOverlays.tsx");
  assert.ok(src.includes("autoRequestPushPermissionOnBoot"));
  assert.ok(src.includes("if (!embedded && !notifyDeepLink) {\n        autoRequestPushPermissionOnBoot();"));
  // receiver
  assert.ok(src.includes("return !!window.opener;"), "popup detection via window.opener");
  assert.ok(src.includes("const notifyPopup = notifyDeepLink && hasOpener;"));
  assert.ok(src.includes('t("許可しました！この窓を閉じます")'), "completion message");
  assert.ok(src.includes("window.close()"), "closes the popup window");
  assert.ok(src.includes("}, 800);"), "closes after ~800ms");
  assert.ok(src.includes("await syncPushRegistration();"), "already-granted popup waits for the registration sync");
  assert.ok(src.includes("beginAutoClose()"), "auto-close helper called from both paths");
  assert.ok(
    src.includes('if (notifyPopup && pushSupported() && Notification.permission === "granted")'),
    "grant flow → completion + close",
  );
  // caller: popup first, new-tab link fallback when blocked
  assert.ok(src.includes("const win = openPushNotifyPopup();"));
  assert.ok(src.includes("if (!win) setPopupBlocked(true);"));
  assert.ok(src.includes("href={pushNotifyTabUrl()}"));
  assert.ok(src.includes('target="_blank"'));
  assert.equal(src.includes("openPushNotifyTab();"), false, "caller no longer uses the old plain-tab call");
});

test("SettingsApp: embedded notification panel uses the popup + new-tab fallback", () => {
  const src = read("src/apps/SettingsApp.tsx");
  assert.ok(src.includes("openPushNotifyPopup"));
  assert.ok(src.includes("pushNotifyTabUrl"));
  assert.ok(src.includes("const win = openPushNotifyPopup();"));
  assert.ok(src.includes("href={pushNotifyTabUrl()}"));
  assert.equal(src.includes("openPushNotifyTab"), false);
});

test("M-2/M-4: QuickDock / DiscoverBar / ProBanner step aside for open windows and phone apps", () => {
  const quick = read("src/components/QuickDock.tsx");
  assert.ok(quick.includes("usePhoneShellInApp") && quick.includes("usePhoneShellActive"));
  assert.ok(quick.includes("!w.minimized &&\n      !w.minimizing &&\n      (w.deskId ?? wm.desks[0]?.id) === wm.activeDeskId"));
  assert.ok(quick.includes("const hidden = phoneInApp || (!phoneShellActive && hasOpenWindow);"));
  assert.ok(quick.includes("if (isGuestSession() || hidden) return null;"));
  // 「感想・要望」 button → existing Feedback app
  assert.ok(quick.includes('t("感想・要望")'));
  assert.ok(quick.includes('appById("feedback")'));
  assert.ok(quick.includes("wm.openWindow(app.id, appTitle(app), app.icon)"));

  const phone = read("src/components/PhoneShell.tsx");
  assert.ok(phone.includes("setPhoneShellInApp(inApp)"));
  assert.ok(phone.includes("setPhoneShellActive(true)"));

  const discover = read("src/components/DiscoverBar.tsx");
  assert.ok(discover.includes("const hasOpenWindow = wm.windows.some("));
  assert.ok(discover.includes("if (hasOpenWindow) return null;"));

  const overlays = read("src/components/ShellOverlays.tsx");
  assert.ok(overlays.includes("const coveredByWindow = wm.windows.some("));
  assert.ok(overlays.includes("coveredByWindow || phoneShell"));
  assert.equal(overlays.includes("coveredByMaximized"), false);
});

test("M-3: settings window is wider and developer tiles fit the window (not the viewport)", () => {
  const wm = read("src/wm/WindowManager.tsx");
  assert.ok(wm.includes("settings: { width: 720, height: 600 }"));
  const dev = read("src/components/DeveloperPanel.tsx");
  assert.ok(dev.includes("[grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]"));
  assert.equal(dev.includes('mt-5 grid gap-2 sm:grid-cols-3'), false, "viewport-based 3-col grid removed");
});

test("quick rating: existing feedback / rating routes only, nag control, card UI", () => {
  const lib = read("src/lib/quickFeedback.ts");
  assert.ok(lib.includes('relayEndpoint("/feedback")'), "uses the existing relay /feedback route");
  assert.ok(lib.includes("gateFetch("), "through the existing gateFetch");
  assert.ok(lib.includes("saveRating(\"general\", score"), "star score uses lib/appRatings (ratingSync path)");
  assert.ok(lib.includes("flushPendingRatings()"));
  assert.ok(lib.includes("QUICK_FEEDBACK_HISTORY_KEY"), "appends to FeedbackApp's sent history");
  assert.ok(lib.includes('export const QUICK_FEEDBACK_KEY = "webos.quickFeedback.v1"'));
  for (const tg of ["動いた！", "重い・不具合", "機能ほしい", "ブロックされた"]) {
    assert.ok(lib.includes(`"${tg}"`), `tag chip: ${tg}`);
  }
  assert.ok(lib.includes("st.submitted") && lib.includes("st.dismissedAt"), "submitted / dismissed memory");
  assert.ok(lib.includes("QUICK_FEEDBACK_RETRY_MS = 3 * 24 * 60 * 60 * 1000"), "dismissed → retry after 3 days");
  assert.ok(lib.includes("QUICK_FEEDBACK_FIRST_DELAY_MS = 3 * 60 * 1000"), "first run waits a few minutes");
  assert.ok(lib.includes("markQuickFeedbackSubmitted()"));
  assert.equal(lib.includes("/feedback/quick"), false, "no new backend route");

  const card = read("src/components/QuickFeedbackCard.tsx");
  assert.ok(card.includes('t("使ってみてどう？")'));
  assert.ok(card.includes('t("送信")') && card.includes('t("あとで")') && card.includes('t("あとで（閉じる）")'));
  assert.ok(card.includes("role=\"radiogroup\"") && card.includes("aria-label={t(\"{n}つ星\", { n })}"));
  assert.ok(card.includes("markQuickFeedbackDismissed()"));
  assert.ok(card.includes("const canShow = phoneShellActive ? !phoneInApp : !hasOpenWindow;"));
  assert.ok(card.includes("if (!visible || !canShow || settings.hidePopups) return null;"));
  assert.ok(card.includes("w-[min(92vw,300px)]"), "fits the 390px phone width");

  const desk = read("src/components/Desktop.tsx");
  assert.ok(desk.includes('import QuickFeedbackCard from "./QuickFeedbackCard";'));
  assert.ok(desk.includes("<QuickFeedbackCard />"));
});
