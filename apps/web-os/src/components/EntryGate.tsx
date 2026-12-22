import { useState } from "react";
import { LucideGlyph } from "./AppIcon";
import { verifyEntryPassword } from "../lib/entryGate";
import { useClock } from "../lib/useClock";
import { t, getLang } from "../lib/i18n";

/** BCP-47 locale for the gate clock, following the UI language
 *  (same table as the lock screen). */
const LANG_LOCALES: Record<string, string> = {
  ja: "ja-JP",
  en: "en-US",
  zh: "zh-CN",
  ar: "ar-EG",
  it: "it-IT",
  ru: "ru-RU",
};

/**
 * Entry gate for the home-route builds (lib/entryGate). Mounted by App
 * before the boot sequence starts: until the password is accepted
 * the OS does not boot at all — no splash, no desktop, no OOBE.
 * Once accepted, the device remembers (localStorage flag) and this
 * screen never appears again on the device. A wrong password is
 * rejected with an error and the form stays up for another try.
 *
 * Visual language follows the lock screen / OOBE: dark indigo
 * gradient, clock, circular emblem, sky-accent form controls.
 */
export default function EntryGate({ onUnlocked }: { onUnlocked: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const now = useClock();
  const locale = LANG_LOCALES[getLang()] ?? "ja-JP";

  const tryEnter = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    const result = await verifyEntryPassword(password);
    setBusy(false);
    if (result === "ok") {
      onUnlocked();
    } else if (result === "wrong") {
      setError(t("パスワードが違います"));
      setPassword("");
    } else {
      // Network / server trouble: keep the typed password so the
      // retry is one click, and say it is not a wrong-password case.
      setError(t("サーバーに接続できませんでした。通信環境を確認して、もう一度お試しください"));
    }
  };

  return (
    <div className="fixed inset-0 z-[19000] flex flex-col items-center justify-center bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 px-4 text-slate-100 select-none">
      <p className="font-mono text-4xl font-light">
        {now.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}
      </p>
      <p className="mt-1 text-sm text-slate-400">
        {now.toLocaleDateString(locale, { month: "long", day: "numeric", weekday: "short" })}
      </p>

      <div className="mt-8 flex h-20 w-20 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20">
        <LucideGlyph name="lock-keyhole" size={36} />
      </div>
      <h1 className="mt-3 text-xl font-semibold">Web OS</h1>
      <p className="mt-1 text-xs text-slate-400">
        {t("この Web OS はパスワードで保護されています")}
      </p>

      <form
        className="mt-5 flex w-72 max-w-[85vw] flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void tryEnter();
        }}
      >
        <input
          type="password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={t("パスワード / PIN")}
          aria-label={t("パスワード / PIN")}
          className="rounded-lg bg-white/10 px-3 py-2.5 text-center text-sm text-white outline-none ring-1 ring-white/20 placeholder:text-slate-400 focus:ring-sky-400"
        />
        {error && <p role="alert" className="text-center text-xs text-red-300">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-sky-600 px-3 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-sky-500 active:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? t("確認中…") : t("はじめる")}
        </button>
      </form>

      <p className="mt-6 text-[11px] text-slate-400">
        {t("一度入力すれば、このデバイスでは次回から不要です")}
      </p>
    </div>
  );
}
