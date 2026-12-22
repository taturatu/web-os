import { useEffect, useState } from "react";
import {
  factoryReset,
  getActiveUser,
  getUsers,
  markUnlocked,
  switchUser,
  userHasPassword,
  verifyUserPassword,
} from "../lib/users";

/**
 * Full-screen lock screen. Shown at startup when the active user has a
 * password, and on manual lock (which is available with or without a
 * password). While it is up, the desktop is not rendered (first lock)
 * or visibility-hidden (manual re-lock), so app content cannot be
 * seen. Passwords are verified against a salted PBKDF2-SHA256 hash —
 * never stored in plain text.
 *
 * A user without a password gets a privacy-shade variant instead of
 * the password form: one click (or Enter) dismisses it.
 */
export default function LockScreen({ onUnlocked }: { onUnlocked: () => void }) {
  const active = getActiveUser();
  const users = getUsers();
  const hasPw = userHasPassword(active.id);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showReset, setShowReset] = useState(false);
  const [resetText, setResetText] = useState("");
  const [resetting, setResetting] = useState(false);
  const [now] = useState(() => new Date());

  const tryUnlock = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    const ok = await verifyUserPassword(active.id, password);
    setBusy(false);
    if (ok) {
      markUnlocked();
      onUnlocked();
    } else {
      setError("パスワードが違います");
      setPassword("");
    }
  };

  const unlockWithoutPassword = () => {
    markUnlocked();
    onUnlocked();
  };

  // No-password variant: Enter anywhere dismisses the lock.
  useEffect(() => {
    if (hasPw) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") unlockWithoutPassword();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPw]);

  return (
    <div className="fixed inset-0 z-[19000] flex flex-col items-center justify-center bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 px-4 text-slate-100 select-none">
      <p className="font-mono text-4xl font-light">
        {now.toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })}
      </p>
      <p className="mt-1 text-sm text-slate-400">
        {now.toLocaleDateString("ja-JP", { month: "long", day: "numeric", weekday: "short" })}
      </p>

      <div className="mt-8 flex h-20 w-20 items-center justify-center rounded-full bg-white/10 text-4xl ring-1 ring-white/20">
        {active.icon}
      </div>
      <h1 className="mt-3 text-xl font-semibold">{active.name}</h1>
      <p className="mt-1 text-xs text-slate-400">
        {hasPw
          ? "ロックされています — パスワードを入力してください"
          : "ロックされています — パスワードは設定されていません"}
      </p>

      {hasPw ? (
        <form
          className="mt-5 flex w-72 max-w-[85vw] flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void tryUnlock();
          }}
        >
          <input
            type="password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="パスワード / PIN"
            className="rounded-lg bg-white/10 px-3 py-2.5 text-center text-sm text-white outline-none ring-1 ring-white/20 placeholder:text-slate-500 focus:ring-sky-400"
          />
          {error && <p className="text-center text-xs text-red-300">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-sky-600 px-3 py-2.5 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
          >
            {busy ? "確認中…" : "ロックを解除"}
          </button>
        </form>
      ) : (
        <button
          autoFocus
          className="mt-5 rounded-lg bg-sky-600 px-6 py-2.5 text-sm font-medium text-white hover:bg-sky-500"
          onClick={unlockWithoutPassword}
        >
          🔓 ロックを解除（クリック / Enter）
        </button>
      )}

      {users.length > 1 && (
        <div className="mt-8 flex flex-col items-center gap-2">
          <p className="text-[11px] text-slate-500">ユーザーを切り替え</p>
          <div className="flex flex-wrap justify-center gap-2">
            {users
              .filter((u) => u.id !== active.id)
              .map((u) => (
                <button
                  key={u.id}
                  className="flex items-center gap-2 rounded-full bg-white/5 px-3 py-1.5 text-xs ring-1 ring-white/10 hover:bg-white/15"
                  onClick={() => switchUser(u.id)}
                >
                  <span className="text-base">{u.icon}</span>
                  {u.name}
                </button>
              ))}
          </div>
        </div>
      )}

      {hasPw && (
      <div className="absolute bottom-8 flex flex-col items-center gap-2 px-4 text-center">
        {!showReset ? (
          <button
            className="text-xs text-slate-500 underline-offset-2 hover:text-slate-300 hover:underline"
            onClick={() => setShowReset(true)}
          >
            パスワードを忘れた場合
          </button>
        ) : (
          <div className="w-80 max-w-[88vw] rounded-xl bg-red-950/60 p-3 ring-1 ring-red-500/40">
            <p className="text-xs leading-relaxed text-red-200">
              パスワードをリセットする方法はありません。続行すると
              <strong>全ユーザーの全データ（アプリ・設定・ファイル・Linux スナップショットを含む）が初期化</strong>
              されます。本当によければ「初期化」と入力してください。
            </p>
            <div className="mt-2 flex gap-2">
              <input
                value={resetText}
                onChange={(e) => setResetText(e.target.value)}
                placeholder="初期化"
                className="min-w-0 flex-1 rounded bg-black/40 px-2 py-1.5 text-sm text-white outline-none ring-1 ring-white/20"
              />
              <button
                disabled={resetText !== "初期化" || resetting}
                className="rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-40"
                onClick={() => {
                  setResetting(true);
                  void factoryReset();
                }}
              >
                {resetting ? "初期化中…" : "全データを初期化"}
              </button>
              <button
                className="rounded bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20"
                onClick={() => setShowReset(false)}
              >
                戻る
              </button>
            </div>
          </div>
        )}
      </div>
      )}
    </div>
  );
}
