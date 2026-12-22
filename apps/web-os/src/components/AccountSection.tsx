import { useState } from "react";
import {
  CloudError,
  createCloudAccount,
  loginCloudAccount,
  logoutCloudAccount,
  syncNow,
  useCloudSession,
} from "../lib/cloudSync";
import { t } from "../lib/i18n";
import { I18nText } from "./I18nText";

/**
 * Settings section for the optional cloud account (2026-11-30):
 * create / sign in / sign out / sync now. The account shares the
 * user profile and OS settings across devices (see lib/cloudSync).
 * Rendered by SettingsApp right after the local user section.
 */

const IN =
  "w-full rounded bg-slate-800 px-2 py-1.5 text-sm text-slate-100 outline-none ring-sky-600 focus:ring-2";
const BTN = "rounded bg-sky-600 px-3 py-1.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-sky-500 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50";
const BTN2 = "rounded bg-slate-700 px-3 py-1.5 text-sm text-slate-100 transition-colors duration-150 hover:bg-slate-600 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50";

function errorMessage(err: unknown): string {
  const code = err instanceof CloudError ? err.code : "";
  switch (code) {
    case "account_exists":
      return t("このアカウントIDは既に使われています");
    case "bad_credentials":
      return t("アカウントIDまたはパスワードが違います");
    case "too_many_attempts":
      return t("試行回数が多すぎます。しばらく待ってからお試しください");
    case "bad_account_id":
      return t("アカウントIDは3〜32文字の英数字と _ - . で入力してください");
    case "bad_password":
      return t("パスワードを入力してください");
    default:
      return t("通信に失敗しました。接続を確認してもう一度お試しください");
  }
}

export default function AccountSection() {
  const session = useCloudSession();
  const [accountId, setAccountId] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setPassword("");
      setNotice(done);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-300">{<I18nText jp={"アカウントと同期"} />}</h2>
      {error && (
        <div role="alert" className="mb-2 rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>
      )}
      {notice && (
        <div role="status" className="mb-2 rounded bg-white/10 px-3 py-2 text-sm text-slate-100">{notice}</div>
      )}
      <div className="rounded-lg bg-white/5 px-3 py-3">
        {session ? (
          <>
            <p className="mb-2 text-sm">
              {t("ログイン中: {accountId}", { accountId: session.accountId })}
            </p>
            <p className="mb-3 text-xs text-slate-400">
              {session.lastSyncAt > 0
                ? t("最終同期: {time}", { time: new Date(session.lastSyncAt).toLocaleString() })
                : t("まだ同期していません")}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                className={BTN}
                disabled={busy}
                onClick={() => void run(() => syncNow(), t("同期しました"))}
              >
                {t("今すぐ同期")}
              </button>
              <button
                className={BTN2}
                disabled={busy}
                onClick={() =>
                  void run(() => logoutCloudAccount(), t("ログアウトしました"))
                }
              >
                {t("ログアウト")}
              </button>
            </div>
          </>
        ) : (
          <>
            <input
              className={`${IN} mb-2`}
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              placeholder={t("アカウントID")}
              aria-label={t("アカウントID")}
              autoComplete="username"
            />
            <input
              className={`${IN} mb-2`}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t("パスワード")}
              aria-label={t("パスワード")}
              autoComplete="current-password"
            />
            <div className="flex flex-wrap gap-2">
              <button
                className={BTN}
                disabled={busy || !accountId || !password}
                onClick={() =>
                  void run(
                    () => loginCloudAccount(accountId.trim(), password),
                    t("ログインしました"),
                  )
                }
              >
                {t("ログイン")}
              </button>
              <button
                className={BTN2}
                disabled={busy || !accountId || !password}
                onClick={() =>
                  void run(
                    () => createCloudAccount(accountId.trim(), password),
                    t("アカウントを作成しました"),
                  )
                }
              >
                {t("アカウントを作成")}
              </button>
            </div>
          </>
        )}
        <p className="mt-3 text-xs text-slate-400">
          {t("アカウントを作ると、ユーザーの名前・アイコンと OS の設定（言語・テーマ色・壁紙など）が他の端末と共有されます。アプリの中のデータは同期されません。パスワードはハッシュ化されて扱われ、平文では送られません。アカウントは任意です。作らなくても今までどおり使えます。")}
        </p>
        <p className="mt-2 text-xs text-amber-300/90">
          {t("同期データは、この端末で暗号化してから送信されます（サーバー側では中身を読めません）。その代わり、パスワードを忘れると同期データは復旧できません。パスワードのリセット手段もありませんので、忘れないようにしてください。")}
        </p>
      </div>
    </section>
  );
}
