import { useEffect, useRef, useState } from "react";
import {
  enterGuestMode,
  factoryReset,
  getActiveUser,
  getUserWebAuthn,
  getUsers,
  isGuestSession,
  markUnlocked,
  sortUsersByRecent,
  switchUser,
  userHasAnyLock,
  userHasPassword,
  userHasPattern,
  userHasWebAuthn,
  userPatternSize,
  verifyUserPassword,
  verifyUserPattern,
} from "../lib/users";
import { biometricSupport, verifyBiometric } from "../lib/biometric";
import { vaultEnabled } from "../lib/dataVault";
import { unlockVaultAndMigrate } from "../lib/vaultLifecycle";
import {
  getLockoutStatus,
  recordAuthFailure,
  recordAuthSuccess,
} from "../lib/lockout";
import PatternPad from "./PatternPad";
import { LucideGlyph, NamedIcon } from "./AppIcon";
import { recordLoginSuccess } from "../lib/loginHistory";
import {
  todaysHint,
  unfinishedTodoCount,
  useLockPeekPrefs,
} from "../lib/lockPeek";
import { shellThemeOf, useOsSettings, wallpaperOf } from "../lib/settings";
import { useClock } from "../lib/useClock";
import { signalShellReady } from "../lib/boot";

import { t, getLang } from "../lib/i18n";
import "../lib/i18n/wave7";
import { I18nText } from "./I18nText";

/** BCP-47 locale for the lock-screen clock, following the UI
 *  language (shell audit 2026-11-28: it was hardcoded to ja-JP). */
const LANG_LOCALES: Record<string, string> = {
  ja: "ja-JP",
  en: "en-US",
  zh: "zh-CN",
  ar: "ar-EG",
  it: "it-IT",
  ru: "ru-RU",
};

type LockMethod = "password" | "pattern" | "biometric";
const METHOD_PREF_KEY = "webos.lockMethod";

function loadMethodPref(): LockMethod | null {
  try {
    const v = localStorage.getItem(METHOD_PREF_KEY);
    return v === "password" || v === "pattern" || v === "biometric" ? v : null;
  } catch {
    return null;
  }
}
function saveMethodPref(m: LockMethod): void {
  try {
    localStorage.setItem(METHOD_PREF_KEY, m);
  } catch {
    /* ignore */
  }
}

/**
 * Full-screen lock screen. Shown at startup when the active user has
 * any lock credential, and on manual lock (which is available with or
 * without credentials). While it is up, the desktop is not rendered
 * (first lock) or visibility-hidden (manual re-lock), so app content
 * cannot be seen.
 *
 * Unlock methods (switchable when several are registered):
 * - Password: verified against a salted PBKDF2-SHA256 hash.
 * - Pattern: verified against a salted PBKDF2 hash of the dot sequence.
 * - Biometrics: WebAuthn platform authenticator (the device's own
 *   face / fingerprint verification); the assertion signature is
 *   checked against the stored public key.
 * Secrets are never stored in plain text.
 *
 * A user without any credential gets a privacy-shade variant instead:
 * one click (or Enter) dismisses it.
 *
 * Attempt limiting (lib/lockout, 2026-12-01): this screen is both
 * the startup sign-in and the manual re-lock screen — there is no
 * separate per-user sign-in UI (EntryGate is a device-level,
 * server-verified gate with its own server-side rate limiting, so
 * it is out of scope here). Password / pattern / biometric failures
 * are counted together, per user, in device-local storage:
 * - The 5th consecutive failure locks that user's sign-in for
 *   60 seconds (countdown shown, all inputs disabled) AND signs
 *   the user out back to the sign-in screen: the session unlock
 *   flag is memory-only (see lib/users), so a reload is the
 *   existing guaranteed sign-out path — the same mechanism
 *   switchUser uses. After the reload this screen comes back as
 *   the startup sign-in, still locked until the countdown ends.
 * - Any success resets that user's counter.
 * - A WebAuthn attempt that throws (user cancelled / dismissed
 *   the platform prompt, authenticator error) is NOT counted:
 *   cancelling a prompt is not a failed verification, and counting
 *   it would lock out legitimate users. Only an assertion that was
 *   actually produced and then failed verification counts.
 * The no-credential shade variant is exempt: it has no attempts
 * to count.
 */
/**
 * ロック画面の小窓 (Wave 11): a small pre-unlock information
 * strip. It may only ever show the weekday, today's usage hint
 * and the COUNT of unfinished todos — todo text and any other
 * content stay behind the lock. Each item is switchable in
 * Settings (lib/lockPeek); with everything off the strip is not
 * rendered at all.
 */
function LockPeekStrip({ now, locale }: { now: Date; locale: string }) {
  const prefs = useLockPeekPrefs();
  const hint = prefs.hint ? todaysHint(now) : null;
  const todoCount = prefs.todoCount ? unfinishedTodoCount() : 0;
  if (!prefs.weekday && !hint && !(prefs.todoCount && todoCount > 0)) {
    return null;
  }
  return (
    <div className="mt-4 flex max-w-md flex-col items-center gap-1.5 text-center">
      {prefs.weekday && (
        <p className="text-sm font-medium text-slate-200">
          {now.toLocaleDateString(locale, { weekday: "long" })}
        </p>
      )}
      {hint && (
        <p className="text-xs leading-relaxed text-slate-300">
          <span className="font-semibold text-slate-100">{t("今日のヒント")}: </span>
          {hint.title} — {hint.body}
        </p>
      )}
      {prefs.todoCount && todoCount > 0 && (
        <p className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-slate-100 ring-1 ring-white/15">
          {t("未完了のやること: {count}件", { count: todoCount })}
        </p>
      )}
    </div>
  );
}

export default function LockScreen({ onUnlocked }: { onUnlocked: () => void }) {
  const active = getActiveUser();
  const users = getUsers();
  const hasPw = userHasPassword(active.id);
  const hasPattern = userHasPattern(active.id);
  const hasBio = userHasWebAuthn(active.id);
  const hasLock = userHasAnyLock(active.id);
  const methods: LockMethod[] = [
    ...(hasPw ? (["password"] as LockMethod[]) : []),
    ...(hasPattern ? (["pattern"] as LockMethod[]) : []),
    ...(hasBio ? (["biometric"] as LockMethod[]) : []),
  ];
  const [method, setMethod] = useState<LockMethod>(() => {
    const pref = loadMethodPref();
    if (pref && methods.includes(pref)) return pref;
    return methods[0] ?? "password";
  });
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [padReset, setPadReset] = useState(0);
  const [padState, setPadState] = useState<"idle" | "error" | "success">("idle");
  const [bioSupported, setBioSupported] = useState<boolean | null>(null);
  const [showReset, setShowReset] = useState(false);
  const [resetText, setResetText] = useState("");
  const [resetting, setResetting] = useState(false);
  const padTimer = useRef<number | null>(null);
  const signOutTimer = useRef<number | null>(null);
  const now = useClock();
  // iPadOS lock-screen skin (2026-12-08 fidelity pass): the real
  // iPad lock screen is the wallpaper itself with the date over a
  // huge bold clock — not a dark gradient with a mono clock. The
  // unlock controls below are unchanged.
  const osSettings = useOsSettings();
  const isIos = shellThemeOf(osSettings) === "ios" || shellThemeOf(osSettings) === "iphone";
  const wallpaper = wallpaperOf(osSettings);
  const locale = LANG_LOCALES[getLang()] ?? "ja-JP";

  // Lockout status for the active user. `now` ticks every second
  // (useClock), so the countdown decrements and the inputs
  // re-enable on their own once the lock expires. Only meaningful
  // for credential holders; the shade variant never reads this.
  const lockStatus = hasLock
    ? getLockoutStatus(active.id, now.getTime())
    : null;
  const lockedOut = !!lockStatus?.locked;
  const lockRemainingSec = lockStatus?.remainingSeconds ?? 0;

  // Boot sequence (lib/boot): the lock screen is really on screen now.
  useEffect(() => {
    signalShellReady();
  }, []);

  useEffect(() => {
    if (!hasBio) return;
    let alive = true;
    void biometricSupport().then((ok) => {
      if (alive) setBioSupported(ok);
    });
    return () => {
      alive = false;
    };
  }, [hasBio]);

  useEffect(
    () => () => {
      if (padTimer.current) window.clearTimeout(padTimer.current);
      if (signOutTimer.current) window.clearTimeout(signOutTimer.current);
    },
    [],
  );

  /**
   * Count one failed unlock attempt (any method) for the active
   * user. When this failure trips the lock, sign the user out back
   * to the sign-in screen: the unlock flag is memory-only, so a
   * reload drops it unconditionally and App boots back to this
   * screen as the startup sign-in (desktop unmounted / never
   * mounted), with the 60-second lockout still in force. The short
   * delay lets the failure feedback (message / red pattern) be
   * seen before the reload.
   */
  const noteFailure = (): boolean => {
    const status = recordAuthFailure(active.id);
    if (status.locked) {
      setError(t("失敗が続いたため、サインイン画面に戻ります"));
      signOutTimer.current = window.setTimeout(() => location.reload(), 1200);
      return true;
    }
    return false;
  };

  const noteSuccess = () => {
    recordAuthSuccess(active.id);
  };

  const switchMethod = (m: LockMethod) => {
    setMethod(m);
    saveMethodPref(m);
    setError("");
    setPadState("idle");
    setPadReset((n) => n + 1);
  };

  const tryUnlock = async () => {
    if (busy || lockedOut) return;
    setBusy(true);
    setError("");
    const ok = await verifyUserPassword(active.id, password);
    setBusy(false);
    if (ok) {
      noteSuccess();
      recordLoginSuccess(/^\d+$/.test(password) ? "pin" : "password");
      markUnlocked();
      // The lock password is also the data-vault passphrase: derive
      // the vault key from the same entry, so there is no second
      // authentication UI (2026-12-13). Fire-and-forget — a vault
      // failure must never block the unlock itself.
      if (vaultEnabled(active.id)) void unlockVaultAndMigrate(password, active.id);
      onUnlocked();
    } else {
      setPassword("");
      if (!noteFailure()) setError(t("パスワードが違います"));
    }
  };

  const tryPattern = async (dots: number[]) => {
    if (busy || lockedOut) return;
    setBusy(true);
    setError("");
    const ok = await verifyUserPattern(active.id, dots);
    setBusy(false);
    if (ok) {
      noteSuccess();
      setPadState("success");
      recordLoginSuccess("pattern");
      markUnlocked();
      onUnlocked();
    } else {
      setPadState("error");
      if (!noteFailure()) setError(t("パターンが違います"));
      try {
        navigator.vibrate?.(200);
      } catch {
        /* ignore */
      }
      padTimer.current = window.setTimeout(() => {
        setPadState("idle");
        setPadReset((n) => n + 1);
      }, 650);
    }
  };

  const tryBiometric = async () => {
    if (busy || lockedOut) return;
    const record = getUserWebAuthn(active.id);
    if (!record) return;
    setBusy(true);
    setError("");
    let ok = false;
    let cancelled = false;
    try {
      ok = await verifyBiometric(record);
    } catch {
      // The platform prompt was cancelled / dismissed or the
      // authenticator errored before producing an assertion. That
      // is not a failed verification, so it is NOT counted toward
      // the lockout (see the lockout note at the top of this file);
      // the user just sees the usual failure message and can retry.
      cancelled = true;
    }
    setBusy(false);
    if (ok) {
      noteSuccess();
      recordLoginSuccess("biometric");
      markUnlocked();
      onUnlocked();
    } else if (cancelled) {
      setError(t("生体認証に失敗しました"));
    } else {
      // An assertion was produced and failed verification: count it.
      if (!noteFailure()) setError(t("生体認証に失敗しました"));
    }
  };

  const unlockWithoutPassword = () => {
    recordLoginSuccess("none");
    markUnlocked();
    onUnlocked();
  };

  // No-credential variant: Enter anywhere dismisses the lock.
  useEffect(() => {
    if (hasLock) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") unlockWithoutPassword();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasLock]);

  const methodLabel = (m: LockMethod): string =>
    m === "password" ? t("パスワード") : m === "pattern" ? t("パターン") : t("生体認証");

  return (
    <div
      className={`fixed inset-0 z-[19000] overflow-y-auto text-slate-100 select-none ${
        isIos ? wallpaper.className : "bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900"
      }`}
      style={
        isIos && osSettings.wallpaperImage
          ? {
              backgroundImage: `url(${osSettings.wallpaperImage})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }
          : undefined
      }
    >
     <div className="flex min-h-full flex-col items-center justify-center px-4 py-6">
      {isIos ? (
        <>
          <p className="text-lg font-semibold text-white [text-shadow:0_1px_4px_rgba(0,0,0,0.5)]">
            {now.toLocaleDateString(locale, { month: "long", day: "numeric", weekday: "long" })}
          </p>
          <p className="text-[84px] font-bold leading-[1.05] tracking-tight text-white [text-shadow:0_2px_12px_rgba(0,0,0,0.45)]">
            {now.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}
          </p>
        </>
      ) : (
        <>
          <p className="font-mono text-4xl font-light">
            {now.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}
          </p>
          <p className="mt-1 text-sm text-slate-400">
            {now.toLocaleDateString(locale, { month: "long", day: "numeric", weekday: "short" })}
          </p>
        </>
      )}

      <LockPeekStrip now={now} locale={locale} />

      <div className="mt-8 flex h-20 w-20 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20">
        <NamedIcon name={active.icon} size={38} />
      </div>
      <h1 className="mt-3 text-xl font-semibold">{active.name}</h1>
      <p className="mt-1 text-xs text-slate-400">
        {hasLock
          ? hasPw
            ? t("ロックされています — パスワードを入力してください")
            : t("ロックされています — 解除方法を選んでください")
          : t("ロックされています — パスワードは設定されていません")}
      </p>

      {hasLock ? (
        <div className="mt-5 flex w-72 max-w-[85vw] flex-col gap-2">
          {methods.length > 1 && (
            <div className="flex justify-center gap-1.5">
              {methods.map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={lockedOut}
                  onClick={() => switchMethod(m)}
                  className={`rounded-full px-3 py-1 text-xs ring-1 ${
                    method === m
                      ? "bg-sky-600 text-white ring-sky-400"
                      : "bg-white/5 text-slate-300 ring-white/15 hover:bg-white/15"
                  }`}
                >
                  {methodLabel(m)}
                </button>
              ))}
            </div>
          )}

          {method === "password" && hasPw && (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void tryUnlock();
              }}
            >
              <input
                type="password"
                autoFocus
                disabled={lockedOut}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("パスワード / PIN")}
                className="rounded-lg bg-white/10 px-3 py-2.5 text-center text-sm text-white outline-none ring-1 ring-white/20 placeholder:text-slate-500 focus:ring-sky-400 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={busy || lockedOut}
                className="rounded-lg bg-sky-600 px-3 py-2.5 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
              >
                {busy ? t("確認中…") : t("ロックを解除")}
              </button>
            </form>
          )}

          {method === "pattern" && hasPattern && (
            <div className="flex flex-col items-center gap-1">
              <div className="w-60 max-w-[70vw]">
                <PatternPad
                  size={userPatternSize(active.id) === 4 ? 4 : 3}
                  onComplete={(dots) => void tryPattern(dots)}
                  resetSignal={padReset}
                  state={padState}
                  disabled={busy || lockedOut}
                />
              </div>
              <p className="text-center text-xs text-slate-400">{t("パターンを引いてください")}</p>
            </div>
          )}

          {method === "biometric" && hasBio && (
            <div className="flex flex-col gap-2">
              {bioSupported === false ? (
                <p className="text-center text-xs text-amber-300">
                  {t("生体認証はこの端末では使えません")}
                </p>
              ) : (
                <button
                  type="button"
                  disabled={busy || bioSupported === null || lockedOut}
                  onClick={() => void tryBiometric()}
                  className="rounded-lg bg-sky-600 px-3 py-2.5 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
                >
                  {busy ? t("確認中…") : t("生体認証（顔・指紋）で解除")}
                </button>
              )}
            </div>
          )}

          {error && <p className="text-center text-xs text-red-300">{error}</p>}
          {lockedOut && (
            <p className="text-center text-xs text-amber-300">
              {t("試行回数が上限に達しました。あと{seconds}秒お待ちください", {
                seconds: lockRemainingSec,
              })}
            </p>
          )}
        </div>
      ) : (
        <button
          autoFocus
          className="mt-5 rounded-lg bg-sky-600 px-6 py-2.5 text-sm font-medium text-white hover:bg-sky-500"
          onClick={unlockWithoutPassword}
        >
          {<I18nText jp={"ロックを解除（クリック / Enter）"} />}</button>
      )}

      {/* Guest mode (Wave 7, lib/users): a throwaway session that
          never touches any real user's data. Offered here on the
          lock / sign-in screen — including next to the user
          switcher below, which is this OS's user-selection UI —
          and hidden while already in a guest session (a manual
          lock during one lands back here as the shade variant). */}
      {!isGuestSession() && (
        <div className="mt-6 flex flex-col items-center gap-1.5">
          <button
            type="button"
            className="flex min-h-[40px] items-center gap-2 rounded-full bg-white/10 px-5 py-2 text-sm font-medium text-white ring-1 ring-white/20 hover:bg-white/20"
            onClick={() => enterGuestMode()}
          >
            <span aria-hidden="true"><LucideGlyph name="user" size={15} /></span>
            {t("ゲストとして使う")}
          </button>
          <p className="text-[11px] text-slate-500">
            {t("パスワードなしで一時的に使えます。データは保存されません。")}
          </p>
        </div>
      )}

      {users.length > 1 && (
        <div className="mt-8 flex flex-col items-center gap-2">
          <p className="text-[11px] text-slate-500">{t("ユーザーを切り替え")}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {sortUsersByRecent(users)
              .filter((u) => u.id !== active.id)
              .map((u) => (
                <button
                  key={u.id}
                  className="flex items-center gap-2 rounded-full bg-white/5 px-3 py-1.5 text-xs ring-1 ring-white/10 hover:bg-white/15"
                  onClick={() => switchUser(u.id)}
                >
                  <NamedIcon name={u.icon} size={16} />
                  {u.name}
                </button>
              ))}
          </div>
        </div>
      )}

      {hasLock && (
      <div className="mt-auto flex flex-col items-center gap-2 px-4 pt-8 text-center">
        {!showReset ? (
          <button
            className="text-xs text-slate-500 underline-offset-2 hover:text-slate-300 hover:underline"
            onClick={() => setShowReset(true)}
          >
            {hasPw ? t("パスワードを忘れた場合") : t("解除できなくなった場合")}</button>
        ) : (
          <div className="w-80 max-w-[88vw] rounded-xl bg-red-950/60 p-3 ring-1 ring-red-500/40">
            <p className="text-xs leading-relaxed text-red-200">
              {hasPw
                ? t("パスワードをリセットする方法はありません。続行すると")
                : t("ロックを解除する情報をリセットする方法はありません。続行すると")}<strong>{t("全ユーザーの全データ（アプリ・設定・ファイル・Linux スナップショットを含む）が初期化")}</strong>
              {t("されます。本当によければ「初期化」と入力してください。")}</p>
            <div className="mt-2 flex gap-2">
              <input
                value={resetText}
                onChange={(e) => setResetText(e.target.value)}
                placeholder={t("初期化")}
                className="min-w-0 flex-1 rounded bg-black/40 px-2 py-1.5 text-sm text-white outline-none ring-1 ring-white/20"
              />
              <button
                disabled={resetText !== t("初期化") || resetting}
                className="rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-40"
                onClick={() => {
                  setResetting(true);
                  void factoryReset();
                }}
              >
                {resetting ? t("初期化中…") : t("全データを初期化")}
              </button>
              <button
                className="rounded bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20"
                onClick={() => setShowReset(false)}
              >
                {t("戻る")}</button>
            </div>
          </div>
        )}
      </div>
      )}
     </div>
    </div>
  );
}
