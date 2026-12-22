import { WALLPAPERS, updateSettings, useOsSettings } from "../lib/settings";
import { requestOobe } from "../lib/oobe";
import { promptInstall, useInstallState } from "../lib/pwa";
import {
  formatBytes,
  requestStoragePersist,
  useStoragePersistInfo,
} from "../lib/storagePersist";
import { useEffect, useState } from "react";
import {
  createUser,
  deleteUser,
  removeUserPassword,
  renameUser,
  setUserPassword,
  switchUser,
  useUsers,
  userHasPassword,
  verifyUserPassword,
} from "../lib/users";

const ACCENTS = ["#0284c7", "#7c3aed", "#db2777", "#059669", "#d97706", "#dc2626", "#475569"];
const USER_ICONS = ["😀", "🦊", "🐱", "🐶", "🦁", "🐼", "🚀", "🌸", "⚽", "🎮"];

const IN =
  "w-full rounded bg-slate-800 px-2 py-1.5 text-sm text-slate-100 outline-none ring-sky-600 focus:ring-2";
const BTN = "rounded bg-sky-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-500";
const BTN2 = "rounded bg-slate-700 px-3 py-1.5 text-sm text-slate-100 hover:bg-slate-600";

function UserSection() {
  const { users, active } = useUsers();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [editName, setEditName] = useState(active.name);
  const [editIcon, setEditIcon] = useState(active.icon);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNext, setPwNext] = useState("");
  const [pwNext2, setPwNext2] = useState("");
  const hasPw = userHasPassword(active.id);

  useEffect(() => {
    setEditName(active.name);
    setEditIcon(active.icon);
  }, [active.id, active.name, active.icon]);

  const create = () => {
    setError(null);
    setNotice(null);
    if (!newName.trim()) {
      setError("新しいユーザーの名前を入力してください");
      return;
    }
    const u = createUser(newName, "😀");
    setNewName("");
    setNotice(`ユーザー「${u.name}」を作成しました`);
  };

  const saveProfile = () => {
    renameUser(active.id, editName, editIcon);
    setNotice("名前とアイコンを更新しました");
  };

  const savePassword = async () => {
    setError(null);
    setNotice(null);
    if (hasPw && !(await verifyUserPassword(active.id, pwCurrent))) {
      setError("現在のパスワードが違います");
      return;
    }
    if (!pwNext) {
      setError("新しいパスワードを入力してください");
      return;
    }
    if (pwNext !== pwNext2) {
      setError("パスワードが確認用と一致しません");
      return;
    }
    await setUserPassword(active.id, pwNext);
    setPwCurrent("");
    setPwNext("");
    setPwNext2("");
    setNotice("パスワードを設定しました");
  };

  const removePw = async () => {
    setError(null);
    if (!(await verifyUserPassword(active.id, pwCurrent))) {
      setError("現在のパスワードが違います");
      return;
    }
    removeUserPassword(active.id);
    setPwCurrent("");
    setNotice("パスワードを解除しました");
  };

  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-300">👥 ユーザー</h2>
      {error && <div className="mb-2 rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {notice && <div className="mb-2 rounded bg-white/10 px-3 py-2 text-sm text-slate-100">{notice}</div>}

      <div className="mb-2 flex flex-col gap-1">
        {users.map((u) => (
          <div
            key={u.id}
            className={`flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-sm ${
              u.id === active.id ? "bg-sky-900/60" : "bg-white/5"
            }`}
          >
            <span className="text-2xl">{u.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="font-medium">{u.name}</span>
              {u.id === active.id && (
                <span className="ml-2 rounded bg-sky-600 px-1.5 py-0.5 text-xs">使用中</span>
              )}
              <span className="ml-2 rounded bg-slate-700 px-1.5 py-0.5 text-xs text-slate-300">
                {u.pw ? "🔒 パスワードあり" : "パスワードなし"}
              </span>
            </span>
            {u.id !== active.id && (
              <>
                <button className={BTN} onClick={() => switchUser(u.id)}>
                  切り替え
                </button>
                {confirmDeleteId === u.id ? (
                  <>
                    <span className="text-xs text-amber-300">データも全て消えます</span>
                    <button
                      className="rounded bg-red-600 px-2 py-1 text-xs text-white"
                      onClick={() => {
                        deleteUser(u.id);
                        setConfirmDeleteId(null);
                        setNotice(`ユーザー「${u.name}」を削除しました`);
                      }}
                    >
                      本当に削除
                    </button>
                    <button className={BTN2} onClick={() => setConfirmDeleteId(null)}>
                      やめる
                    </button>
                  </>
                ) : (
                  <button
                    className="rounded bg-red-800 px-2 py-1 text-xs text-white hover:bg-red-700"
                    onClick={() => setConfirmDeleteId(u.id)}
                  >
                    削除
                  </button>
                )}
              </>
            )}
          </div>
        ))}
      </div>
      <p className="mb-3 text-xs text-slate-500">
        ユーザーを切り替えると画面が再読み込みされます。設定・壁紙・アプリの保存データはユーザーごとに分かれます。
      </p>

      <div className="mb-2 rounded-lg bg-white/5 px-3 py-3">
        <div className="mb-2 text-sm font-semibold">現在のユーザー（{active.name}）の名前・アイコン</div>
        <div className="mb-2 flex flex-wrap gap-1">
          {USER_ICONS.map((ic) => (
            <button
              key={ic}
              type="button"
              className={`rounded px-2 py-1 text-lg ${editIcon === ic ? "bg-sky-700" : "bg-slate-800"}`}
              onClick={() => setEditIcon(ic)}
            >
              {ic}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input className={IN} value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="名前" />
          <button className={`${BTN} shrink-0`} onClick={saveProfile}>
            保存
          </button>
        </div>
      </div>

      <div className="mb-2 rounded-lg bg-white/5 px-3 py-3">
        <div className="mb-2 text-sm font-semibold">新規ユーザー作成</div>
        <div className="flex gap-2">
          <input
            className={IN}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="例: たろう"
          />
          <button className={`${BTN} shrink-0`} onClick={create}>
            作成
          </button>
        </div>
      </div>

      <div className="rounded-lg bg-white/5 px-3 py-3">
        <div className="mb-2 text-sm font-semibold">パスワード（現在のユーザー: {active.name}）</div>
        {hasPw && (
          <input
            className={`${IN} mb-2`}
            type="password"
            value={pwCurrent}
            onChange={(e) => setPwCurrent(e.target.value)}
            placeholder="現在のパスワード"
          />
        )}
        <input
          className={`${IN} mb-2`}
          type="password"
          value={pwNext}
          onChange={(e) => setPwNext(e.target.value)}
          placeholder={hasPw ? "新しいパスワード" : "パスワード"}
        />
        <input
          className={`${IN} mb-2`}
          type="password"
          value={pwNext2}
          onChange={(e) => setPwNext2(e.target.value)}
          placeholder="パスワード確認"
        />
        <div className="flex flex-wrap gap-2">
          <button className={BTN} onClick={() => void savePassword()}>
            {hasPw ? "パスワードを変更" : "パスワードを設定"}
          </button>
          {hasPw && (
            <button className="rounded bg-red-800 px-3 py-1.5 text-sm text-white hover:bg-red-700" onClick={() => void removePw()}>
              パスワードを解除
            </button>
          )}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          パスワードはハッシュ化して保存されます（平文では保存されません）。設定すると、起動時とユーザー切替時にロック画面が出ます。
        </p>
      </div>
    </section>
  );
}

function StorageBody() {
  const info = useStoragePersistInfo();
  const [asking, setAsking] = useState(false);
  const [denied, setDenied] = useState(false);

  if (!info.supported) {
    return (
      <p className="text-slate-300">
        このブラウザではストレージ情報（Storage API）が使えないため、永続化の状態を確認できません。データはブラウザの通常ルールで保存されます。
      </p>
    );
  }

  const pct =
    info.usage !== null && info.quota !== null && info.quota > 0
      ? Math.min(100, (info.usage / info.quota) * 100)
      : null;

  const ask = async () => {
    setAsking(true);
    setDenied(false);
    const granted = await requestStoragePersist();
    setAsking(false);
    if (!granted) setDenied(true);
  };

  return (
    <>
      {info.persisted === null ? (
        <p className="text-slate-300">状態を確認しています…</p>
      ) : info.persisted ? (
        <p className="mb-2">
          🛡️ <span className="font-medium">永続化されています</span>
          <span className="text-slate-300">
            （設定・ファイル・オフライン用データは、ブラウザの空き容量確保で自動的には消えません）
          </span>
        </p>
      ) : (
        <>
          <p className="mb-2">
            ⚠️ <span className="font-medium">まだ永続化されていません</span>
            <span className="text-slate-300">
              （今のままだと、ブラウザの判断で保存データが消える可能性があります）
            </span>
          </p>
          <button className={BTN} onClick={() => void ask()} disabled={asking}>
            {asking ? "要求しています…" : "🛡️ 永続化を要求する"}
          </button>
          {denied && (
            <p className="mt-2 text-xs text-amber-300">
              今回はブラウザに許可されませんでした。永続化はブラウザが利用状況（インストール済みか、よく使っているか等）で判断します。「アプリとしてインストール」して何度か使うと許可されやすくなります。
            </p>
          )}
        </>
      )}
      <div className="mt-3">
        <div className="flex justify-between text-xs text-slate-400">
          <span>使用量 {formatBytes(info.usage)}</span>
          <span>上限の目安 {formatBytes(info.quota)}</span>
        </div>
        {pct !== null && (
          <div className="mt-1 h-2 overflow-hidden rounded bg-slate-700">
            <div className="h-full bg-sky-500" style={{ width: `${Math.max(1, pct)}%` }} />
          </div>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        使用量はこの Web OS 全体（設定・ユーザー・仮想ファイル・オフライン用キャッシュ）の合計の目安です。
      </p>
    </>
  );
}

export default function SettingsApp() {
  const settings = useOsSettings();
  const installState = useInstallState();
  const [installMsg, setInstallMsg] = useState("");

  return (
    <div className="h-full overflow-y-auto bg-slate-900 p-5 text-slate-100">
      <h1 className="mb-4 text-lg font-bold">⚙️ 設定</h1>

      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold text-slate-300">初期設定</h2>
        <div className="rounded-lg bg-white/5 px-3 py-3 text-sm">
          <p className="mb-2">
            初めて起動したときのセットアップ（名前・見た目・パスワード・保存先）を、もう一度最初から行えます。設定済みの項目はそのまま表示されます。
          </p>
          <button className={BTN} onClick={() => requestOobe()}>
            🪟 セットアップをもう一度開く
          </button>
        </div>
      </section>

      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold text-slate-300">壁紙</h2>
        <div className="grid grid-cols-3 gap-2">
          {WALLPAPERS.map((w) => (
            <button
              key={w.id}
              className={`overflow-hidden rounded-xl ring-2 ${settings.wallpaperId === w.id ? "ring-sky-400" : "ring-transparent"}`}
              onClick={() => updateSettings({ wallpaperId: w.id })}
            >
              <span className={`block h-14 ${w.className}`} />
              <span className="block bg-black/40 px-2 py-1 text-left text-xs">{w.name}</span>
            </button>
          ))}
        </div>
      </section>

      <UserSection />

      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold text-slate-300">シェルモード</h2>
        <div className="grid grid-cols-2 gap-2">
          <button
            className={`rounded-xl bg-white/5 px-3 py-3 text-left ring-2 ${settings.shellMode === "desktop" ? "ring-sky-400" : "ring-transparent"}`}
            onClick={() => updateSettings({ shellMode: "desktop" })}
          >
            <span className="block text-2xl">🖥️</span>
            <span className="mt-1 block text-sm font-medium">デスクトップ</span>
            <span className="block text-xs text-slate-400">Windows 10 風タスクバー＋スタートメニュー</span>
          </button>
          <button
            className={`rounded-xl bg-white/5 px-3 py-3 text-left ring-2 ${settings.shellMode === "phone" ? "ring-sky-400" : "ring-transparent"}`}
            onClick={() => updateSettings({ shellMode: "phone" })}
          >
            <span className="block text-2xl">📱</span>
            <span className="mt-1 block text-sm font-medium">スマホモード</span>
            <span className="block text-xs text-slate-400">アイコングリッド＋ドック、アプリは全画面</span>
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-500">選択は保存され、次回起動時も同じモードで開きます。スマホモードからもデスクトップに戻せます。画面幅がスマホサイズ（480px以下）のときは、設定によらず自動でスマホ表示になります（スマホ表示の「デスクトップ」ボタンで一時的にPC表示へ切り替えでき、再読み込みするとスマホ表示に戻ります）。</p>
      </section>

      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold text-slate-300">テーマ色（アクセント）</h2>
        <div className="flex gap-2 phone-wrap">
          {ACCENTS.map((c) => (
            <button
              key={c}
              className={`h-9 w-9 rounded-full ring-2 ring-offset-2 ring-offset-slate-900 ${settings.accent === c ? "ring-white" : "ring-transparent"}`}
              style={{ backgroundColor: c }}
              onClick={() => updateSettings({ accent: c })}
              aria-label={c}
            />
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">スタートボタンとアクティブなタスクバーボタンに反映されます。</p>
      </section>

      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold text-slate-300">アプリとしてインストール</h2>
        <div className="rounded-lg bg-white/5 px-3 py-3 text-sm">
          {installState === "installed" ? (
            <p>✅ この端末にインストール済みです（ホーム画面のアイコンから全画面で起動できます）。</p>
          ) : installState === "available" ? (
            <>
              <p className="mb-2">Web OS をホーム画面に追加すると、アプリのように全画面で起動できます。</p>
              <button
                className="rounded bg-sky-600 px-4 py-2 font-medium text-white hover:bg-sky-500"
                onClick={async () => {
                  const r = await promptInstall();
                  setInstallMsg(r === "accepted" ? "インストールを開始しました。" : r === "dismissed" ? "キャンセルされました。" : "");
                }}
              >
                📲 アプリとしてインストール
              </button>
              {installMsg && <p className="mt-2 text-xs text-slate-400">{installMsg}</p>}
            </>
          ) : (
            <p className="text-slate-300">
              このブラウザではまだインストール提案が来ていません。Chrome のメニュー（⋮）→「アプリをインストール」／「ホーム画面に追加」からも追加できます（少し使っていると提案が出ます）。
            </p>
          )}
        </div>
      </section>

      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold text-slate-300">ストレージ</h2>
        <div className="rounded-lg bg-white/5 px-3 py-3 text-sm">
          <StorageBody />
        </div>
      </section>

      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold text-slate-300">表示</h2>
        <label className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-sm">
          夜間ライト（画面全体を暖色にする）
          <input
            type="checkbox"
            className="h-5 w-5 accent-sky-600"
            checked={settings.nightLight}
            onChange={(e) => updateSettings({ nightLight: e.target.checked })}
          />
        </label>
        <p className="mt-2 text-xs text-slate-500">起動時は約10秒の起動アニメーションが常に再生されます（スキップはできません）。</p>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-slate-300">時計</h2>
        <label className="mb-2 flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-sm">
          24時間表示
          <input
            type="checkbox"
            className="h-5 w-5 accent-sky-600"
            checked={settings.clock24h}
            onChange={(e) => updateSettings({ clock24h: e.target.checked })}
          />
        </label>
        <label className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-sm">
          秒を表示
          <input
            type="checkbox"
            className="h-5 w-5 accent-sky-600"
            checked={settings.showSeconds}
            onChange={(e) => updateSettings({ showSeconds: e.target.checked })}
          />
        </label>
        <p className="mt-3 text-xs text-slate-500">設定は localStorage に保存され、デスクトップ全体に即反映されます。</p>
      </section>
    </div>
  );
}
