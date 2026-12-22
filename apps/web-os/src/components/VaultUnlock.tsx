import { useEffect, useState } from "react";

import { subscribeVault, vaultEnabled, vaultUnlocked } from "../lib/dataVault";
import { unlockVaultAndMigrate } from "../lib/vaultLifecycle";
import { t } from "../lib/i18n";

/**
 * Inline vault unlock affordance (2026-12-13): shown inside apps
 * whose content is encrypted (Files, Notepad) when the data vault
 * is enabled but locked — e.g. after a pattern / biometric unlock,
 * which cannot derive the vault key. This is deliberately NOT a
 * second lock screen: it is a small passphrase field inside the
 * app, and the normal path (password unlock on the lock screen)
 * unlocks the vault at the same time.
 */
export function VaultUnlockBanner() {
  const [enabled, setEnabled] = useState(() => vaultEnabled());
  const [unlocked, setUnlocked] = useState(() => vaultUnlocked());
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(
    () =>
      subscribeVault(() => {
        setEnabled(vaultEnabled());
        setUnlocked(vaultUnlocked());
      }),
    [],
  );

  if (!enabled || unlocked) return null;

  const tryUnlock = async () => {
    if (busy || !password) return;
    setBusy(true);
    setError("");
    const ok = await unlockVaultAndMigrate(password);
    setBusy(false);
    setPassword("");
    if (!ok) setError(t("パスフレーズが違います"));
  };

  return (
    <div className="m-3 rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-100">
      <p className="font-semibold">{t("データ暗号化がロックされています")}</p>
      <p className="mt-1 text-xs leading-relaxed opacity-80">
        {t("暗号化された内容を表示するには、パスフレーズ（ロック画面のパスワード）を入力してください。")}
      </p>
      <div className="mt-2 flex gap-2">
        <input
          type="password"
          className="min-w-0 flex-1 rounded-lg border border-amber-300/70 bg-white/80 px-3 py-2 text-sm text-slate-800 dark:bg-black/30 dark:text-slate-100"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void tryUnlock();
          }}
          placeholder={t("パスフレーズ")}
          aria-label={t("パスフレーズ")}
          autoComplete="current-password"
        />
        <button
          type="button"
          className="shrink-0 rounded-lg bg-amber-500 px-3 py-2 text-sm font-semibold text-white transition-colors duration-150 active:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={busy || !password}
          onClick={() => void tryUnlock()}
        >
          {t("解除する")}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-300">{error}</p>}
    </div>
  );
}
