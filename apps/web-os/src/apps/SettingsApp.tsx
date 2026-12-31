import { SHELL_THEMES, WALLPAPERS, autoLockMinutesOf, colorSchemeOf, desktopStyleOf, isColorScheme, isShellTheme, keyboardSnapOf, minimizeAnimOf, restoreWindowsOf, setShellTheme, shellThemeOf, updateSettings, useOsSettings, wallpaperBlurOf, wallpaperDimOf, windowRadiusOf, windowShadowOf, windowShakeOf, type ColorScheme, type DesktopStyle, type MinimizeAnim, type OsSettings, type WindowShadow } from "../lib/settings";
import "../lib/i18n/wave7";
import "../lib/i18n/wave8";
import { clearSavedWindows } from "../lib/sessionRestore";
import { takeSettingsPageFor } from "../lib/storeIntent";
import { withBase } from "../lib/base";
import { useIsMobile } from "../lib/useIsMobile";
import { setChromebookMode, useChromebookMode } from "../lib/chromebookMode";
import ThemePreview from "../components/ThemePreview";
import { AppearanceExtrasBlock, EnvironmentPanel, OsSkinBlock, ShareCenterPanel } from "../components/SettingsExtras";
import { useWindowManager } from "../wm/WindowManager";
import { APPS, appById, appTitle } from "./registry";
import { loadStartupApps, saveStartupApps } from "../lib/startupApps";
import { setPowerPolicy, usePowerPolicy } from "../lib/power";
import {
  OPEN_WITH_CANDIDATES,
  setOpenWithPref,
  useOpenWithPrefs,
} from "../lib/openWith";
import type { VfsFileKind } from "../lib/vfsDrop";
import {
  addHotkey,
  comboFromEvent,
  formatCombo,
  hotkeyConflict,
  newHotkeyId,
  removeHotkey,
  useHotkeys,
} from "../lib/hotkeys";
import { useRoutines } from "../lib/routines";
import {
  APP_DATA_GROUPS,
  OTHER_GROUP_ID,
  appDataUsage,
  deleteAppData,
  exportAppData,
} from "../lib/appDataMap";
import { saveDownloadedBlob } from "../lib/download";
import { useWallpaperChoices } from "../lib/supporterRewards";
import { isGuestSession } from "../lib/users";
import { IS_CHROMEOS_FLAVOR } from "../lib/flavor";
import DeveloperPanel from "../components/DeveloperPanel";
import VisitStatsPanel from "../components/VisitStatsPanel";
import { requestOobe } from "../lib/oobe";
import { promptInstall, useInstallState } from "../lib/pwa";
import {
  clearAllCacheStorage,
  formatBytes,
  isStorageLow,
  requestStoragePersist,
  useStoragePersistInfo,
} from "../lib/storagePersist";
import {
  collectStorageBreakdown,
  deleteStorageItem,
  deleteStorageKind,
  measureStorageItem,
  type StorageBreakdown,
  type StorageBreakdownItem,
  type StorageDeleteResult,
  type StorageKind,
} from "../lib/storageBreakdown";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import AppIcon, { LucideGlyph, NamedIcon } from "../components/AppIcon";
import { clearAllCustomIcons, clearCustomIcon, useCustomIcons } from "../lib/customIcons";
import {
  createUser,
  deleteUser,
  lockNow,
  removeUserPassword,
  removeUserPattern,
  removeUserWebAuthn,
  renameUser,
  setUserPassword,
  setUserPattern,
  setUserWebAuthn,
  switchUser,
  useUsers,
  userHasAnyLock,
  userHasPassword,
  userHasPattern,
  userHasWebAuthn,
  userPatternSize,
  verifyUserPassword,
} from "../lib/users";
import { biometricSupport, registerBiometric } from "../lib/biometric";
import {
  disablePush,
  enablePush,
  getLastPushError,
  getPushState,
  openPushNotifyPopup,
  PUSH_CHANGED_EVENT,
  pushInEmbeddedFrame,
  pushNotifyTabUrl,
  pushSupported,
  syncPushRegistration,
  type PushState,
} from "../lib/push";
import {
  subscribeVault,
  vaultChangePassphrase,
  vaultEnabled,
  vaultLock,
  vaultUnlocked,
} from "../lib/dataVault";
import {
  disableDataEncryption,
  enableDataEncryption,
  unlockVaultAndMigrate,
  wipeEncryptedData,
} from "../lib/vaultLifecycle";
import PatternPad from "../components/PatternPad";
import { DESKTOP_WIDGET_DEFS } from "../components/DesktopWidgets";
import AccountSection from "../components/AccountSection";
import type { AppManifest } from "../lib/appUpdates";
import {
  checkCacheMissing,
  downloadBuildInBackground,
  useBgDownload,
} from "../lib/bgDownload";
import {
  autoFullDownloadEnabled,
  setAutoFullDownloadEnabled,
} from "../lib/updatePrompt";

import { t, setLang, LANGS, LANG_LABELS } from "../lib/i18n";
import {
  AppUsagePanel,
  KeywalletLinkPanel,
  LoginHistoryPanel,
  NotifyCategoryPanel,
  RestorePointsPanel,
  ScreenKeyboardPanel,
  SettingsImportBanner,
  SettingsSafetyPanel,
} from "./settingsWave10";
import {
  saveSpeechPrefs,
  speakTest,
  speechSynthesisSupported,
  useSpeechPrefs,
} from "../lib/speech";
import {
  saveStartPrefs,
  useStartPrefs,
  type StartSort,
  type StartTileSize,
} from "../lib/startPrefs";
import { saveLockPeekPrefs, useLockPeekPrefs } from "../lib/lockPeek";
import {
  showAllDesktopApps,
  useHiddenDesktopApps,
} from "../lib/desktopVisibility";
import { markJustImported, saveSettingsSnapshot } from "../lib/settingsSafety";
import { I18nText } from "../components/I18nText";
const ACCENTS = ["#0284c7", "#7c3aed", "#db2777", "#059669", "#d97706", "#dc2626", "#475569"];
const USER_ICONS = ["smile", "bird", "paw-print", "rocket", "cherry", "trophy", "gamepad-2", "sparkles", "leaf", "star"];

const IN =
  "w-full rounded bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-sm text-slate-800 dark:text-slate-100 outline-none ring-sky-600 focus:ring-2";
const BTN = "whitespace-nowrap rounded bg-sky-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-500";
const BTN2 = "whitespace-nowrap rounded bg-slate-200 px-3 py-1.5 text-sm text-slate-800 ring-1 ring-slate-300 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-100 dark:ring-transparent dark:hover:bg-slate-600";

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
  const hasPattern = userHasPattern(active.id);
  const hasBio = userHasWebAuthn(active.id);
  const [patternFlow, setPatternFlow] = useState<"idle" | "draw" | "confirm">("idle");
  const [patternSizeSel, setPatternSizeSel] = useState<3 | 4>(() =>
    userPatternSize(active.id) === 4 ? 4 : 3,
  );
  const [patternFirst, setPatternFirst] = useState<number[] | null>(null);
  const [patternReset, setPatternReset] = useState(0);
  const [bioSupport, setBioSupport] = useState<boolean | null>(null);
  const [bioBusy, setBioBusy] = useState(false);

  useEffect(() => {
    setEditName(active.name);
    setEditIcon(active.icon);
    setPatternFlow("idle");
    setPatternFirst(null);
    setPatternSizeSel(userPatternSize(active.id) === 4 ? 4 : 3);
  }, [active.id, active.name, active.icon]);

  useEffect(() => {
    let alive = true;
    void biometricSupport().then((ok) => {
      if (alive) setBioSupport(ok);
    });
    return () => {
      alive = false;
    };
  }, []);

  const onPatternDraw = async (dots: number[]) => {
    setError(null);
    setNotice(null);
    if (dots.length < 4) {
      setError(t("4つ以上のドットをつないでください"));
      setPatternReset((n) => n + 1);
      return;
    }
    if (patternFlow === "draw") {
      setPatternFirst(dots);
      setPatternFlow("confirm");
      setPatternReset((n) => n + 1);
      return;
    }
    if (patternFlow === "confirm") {
      if (patternFirst && dots.join("-") === patternFirst.join("-")) {
        await setUserPattern(active.id, dots, patternSizeSel);
        setPatternFlow("idle");
        setPatternFirst(null);
        setNotice(t("パターンを設定しました"));
      } else {
        setError(t("パターンが一致しません。最初からやり直してください"));
        setPatternFlow("draw");
        setPatternFirst(null);
        setPatternReset((n) => n + 1);
      }
    }
  };

  const removePattern = () => {
    setError(null);
    removeUserPattern(active.id);
    setPatternFlow("idle");
    setPatternFirst(null);
    setNotice(t("パターンを解除しました"));
  };

  const registerBio = async () => {
    setError(null);
    setNotice(null);
    setBioBusy(true);
    try {
      const rec = await registerBiometric(active.id, active.name);
      setUserWebAuthn(active.id, rec);
      setNotice(t("生体認証を登録しました"));
    } catch {
      setError(t("生体認証の登録に失敗しました"));
    }
    setBioBusy(false);
  };

  const removeBio = () => {
    setError(null);
    removeUserWebAuthn(active.id);
    setNotice(t("生体認証を解除しました"));
  };

  const create = () => {
    setError(null);
    setNotice(null);
    if (!newName.trim()) {
      setError(t("新しいユーザーの名前を入力してください"));
      return;
    }
    const u = createUser(newName, "smile");
    setNewName("");
    setNotice(t("ユーザー「{u.name}」を作成しました", { "u.name": u.name }));
  };

  const saveProfile = () => {
    renameUser(active.id, editName, editIcon);
    setNotice(t("名前とアイコンを更新しました"));
  };

  const savePassword = async () => {
    setError(null);
    setNotice(null);
    if (hasPw && !(await verifyUserPassword(active.id, pwCurrent))) {
      setError(t("現在のパスワードが違います"));
      return;
    }
    if (!pwNext) {
      setError(t("新しいパスワードを入力してください"));
      return;
    }
    if (pwNext !== pwNext2) {
      setError(t("パスワードが確認用と一致しません"));
      return;
    }
    // Data Vault sync (review #7): while data encryption is on, the
    // vault passphrase IS this password — re-wrap the DEK in the same
    // operation, or the vault becomes undecryptable after the change.
    // A failed re-wrap aborts the whole change.
    if (vaultEnabled(active.id)) {
      const ok = await vaultChangePassphrase(pwCurrent, pwNext, active.id);
      if (!ok) {
        setError(t("データ暗号化のパスフレーズと一致しません。暗号化設定からパスフレーズを変更してください"));
        return;
      }
    }
    await setUserPassword(active.id, pwNext);
    setPwCurrent("");
    setPwNext("");
    setPwNext2("");
    setNotice(t("パスワードを設定しました"));
  };

  const removePw = async () => {
    setError(null);
    if (!(await verifyUserPassword(active.id, pwCurrent))) {
      setError(t("現在のパスワードが違います"));
      return;
    }
    // Guard (review #7): removing the password while the vault is
    // enabled would strand the encrypted data — disable encryption
    // first (which decrypts everything back to plaintext).
    if (vaultEnabled(active.id)) {
      setError(t("データ暗号化が有効な間はパスワードを解除できません。先に暗号化を無効にしてください"));
      return;
    }
    removeUserPassword(active.id);
    setPwCurrent("");
    setNotice(t("パスワードを解除しました"));
  };

  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{<I18nText jp={"ユーザー"} />}</h2>
      {error && <div className="mb-2 rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {notice && <div className="mb-2 rounded bg-black/[0.07] dark:bg-white/10 px-3 py-2 text-sm text-slate-800 dark:text-slate-100">{notice}</div>}

      <div className="mb-2 flex flex-col gap-1">
        {users.map((u) => (
          <div
            key={u.id}
            className={`flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-sm ${
              u.id === active.id ? "bg-sky-100 dark:bg-sky-900/60" : "bg-black/[0.04] dark:bg-white/5"
            }`}
          >
            <NamedIcon name={u.icon} size={24} />
            <span className="min-w-0 flex-1">
              <span className="font-medium">{u.name}</span>
              {u.id === active.id && (
                <span className="ml-2 rounded bg-sky-600 px-1.5 py-0.5 text-xs">{t("使用中")}</span>
              )}
              <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-xs text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                {u.pw
                  ? <I18nText jp={"パスワードあり"} />
                  : userHasAnyLock(u.id)
                    ? t("ロックあり")
                    : t("パスワードなし")}
              </span>
            </span>
            {u.id !== active.id && (
              <>
                <button className={BTN} onClick={() => switchUser(u.id)}>
                  {t("切り替え")}</button>
                {confirmDeleteId === u.id ? (
                  <>
                    <span className="text-xs text-amber-600 dark:text-amber-300">{t("データも全て消えます")}</span>
                    <button
                      className="rounded bg-red-600 px-2 py-1 text-xs text-white"
                      onClick={() => {
                        deleteUser(u.id);
                        setConfirmDeleteId(null);
                        setNotice(t("ユーザー「{u.name}」を削除しました", { "u.name": u.name }));
                      }}
                    >
                      {t("本当に削除")}</button>
                    <button className={BTN2} onClick={() => setConfirmDeleteId(null)}>
                      {t("やめる")}</button>
                  </>
                ) : (
                  <button
                    className="rounded bg-red-800 px-2 py-1 text-xs text-white hover:bg-red-700"
                    onClick={() => setConfirmDeleteId(u.id)}
                  >
                    {t("削除")}</button>
                )}
              </>
            )}
          </div>
        ))}
      </div>
      <p className="mb-3 text-xs text-slate-500">
        {t("ユーザーを切り替えると画面が再読み込みされます。設定・壁紙・アプリの保存データはユーザーごとに分かれます。")}</p>

      <div className="mb-2 rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-3">
        <div className="mb-2 text-sm font-semibold">{t("現在のユーザー（")}{active.name}{t("）の名前・アイコン")}</div>
        <div className="mb-2 flex flex-wrap gap-1">
          {USER_ICONS.map((ic) => (
            <button
              key={ic}
              type="button"
              className={`rounded px-2 py-1 text-lg ${editIcon === ic ? "bg-sky-700" : "bg-slate-100 dark:bg-slate-800"}`}
              onClick={() => setEditIcon(ic)}
            >
              <NamedIcon name={ic} size={18} />
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input className={IN} value={editName} onChange={(e) => setEditName(e.target.value)} placeholder={t("名前")} />
          <button className={`${BTN} shrink-0`} onClick={saveProfile}>
            {t("保存")}</button>
        </div>
      </div>

      <div className="mb-2 rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-3">
        <div className="mb-2 text-sm font-semibold">{t("新規ユーザー作成")}</div>
        <div className="flex gap-2">
          <input
            className={IN}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={t("例: たろう")}
          />
          <button className={`${BTN} shrink-0`} onClick={create}>
            {t("作成")}</button>
        </div>
      </div>

      <div className="rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-3">
        <div className="mb-2 text-sm font-semibold">{t("パスワード（現在のユーザー:")}{active.name}）</div>
        {hasPw && (
          <input
            className={`${IN} mb-2`}
            type="password"
            value={pwCurrent}
            onChange={(e) => setPwCurrent(e.target.value)}
            placeholder={t("現在のパスワード")}
          />
        )}
        <input
          className={`${IN} mb-2`}
          type="password"
          value={pwNext}
          onChange={(e) => setPwNext(e.target.value)}
          placeholder={hasPw ? t("新しいパスワード") : t("パスワード")}
        />
        <input
          className={`${IN} mb-2`}
          type="password"
          value={pwNext2}
          onChange={(e) => setPwNext2(e.target.value)}
          placeholder={t("パスワード確認")}
        />
        <div className="flex flex-wrap gap-2">
          <button className={BTN} onClick={() => void savePassword()}>
            {hasPw ? t("パスワードを変更") : t("パスワードを設定")}
          </button>
          {hasPw && (
            <button className="rounded bg-red-800 px-3 py-1.5 text-sm text-white hover:bg-red-700" onClick={() => void removePw()}>
              {t("パスワードを解除")}</button>
          )}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {t("パスワードはハッシュ化して保存されます（平文では保存されません）。設定すると、起動時とユーザー切替時にロック画面が出ます。")}</p>
      </div>

      <div className="mt-2 rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-3">
        <div className="mb-2 text-sm font-semibold">{t("パターン")}</div>
        <p className="mb-2 text-sm text-slate-600 dark:text-slate-300">
          {hasPattern ? t("パターンが設定されています") : t("パターンは設定されていません")}
        </p>
        {patternFlow === "idle" ? (
          <div className="flex flex-wrap gap-2">
            <button
              className={BTN}
              onClick={() => {
                setError(null);
                setNotice(null);
                setPatternFlow("draw");
                setPatternFirst(null);
                setPatternReset((n) => n + 1);
              }}
            >
              {hasPattern ? t("パターンを変更") : t("パターンを設定")}
            </button>
            {hasPattern && (
              <button
                className="rounded bg-red-800 px-3 py-1.5 text-sm text-white hover:bg-red-700"
                onClick={removePattern}
              >
                {t("パターンを解除")}</button>
            )}
          </div>
        ) : (
          <div>
            <div className="mb-2 flex gap-1">
              {([3, 4] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`rounded px-2.5 py-1 text-xs ${
                    patternSizeSel === s ? "bg-sky-700 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                  }`}
                  onClick={() => {
                    setPatternSizeSel(s);
                    setPatternFlow("draw");
                    setPatternFirst(null);
                    setPatternReset((n) => n + 1);
                  }}
                >
                  {s}×{s}
                </button>
              ))}
            </div>
            <p className="mb-1 text-xs text-slate-500 dark:text-slate-400">
              {patternFlow === "draw"
                ? t("パターンを引いてください")
                : t("確認のため、もう一度同じパターンを引いてください")}
            </p>
            <div className="w-52 max-w-[60vw]">
              <PatternPad
                size={patternSizeSel}
                onComplete={(dots) => void onPatternDraw(dots)}
                resetSignal={patternReset}
              />
            </div>
            <button
              className={`${BTN2} mt-2`}
              onClick={() => {
                setPatternFlow("idle");
                setPatternFirst(null);
              }}
            >
              {t("やめる")}</button>
          </div>
        )}
        <p className="mt-2 text-xs text-slate-500">
          {t("パターンはハッシュ化して保存されます（パターンそのものは保存されません）。")}</p>
      </div>

      <div className="mt-2 rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-3">
        <div className="mb-2 text-sm font-semibold">{t("生体認証")}</div>
        <p className="mb-2 text-sm text-slate-600 dark:text-slate-300">
          {hasBio ? t("生体認証が登録されています") : t("生体認証は登録されていません")}
        </p>
        {bioSupport === false && (
          <p className="mb-2 text-xs text-amber-600 dark:text-amber-300">
            {t("この端末・ブラウザでは生体認証が使えません")}</p>
        )}
        <div className="flex flex-wrap gap-2">
          {!hasBio && bioSupport !== false && (
            <button
              className={BTN}
              disabled={bioSupport === null || bioBusy}
              onClick={() => void registerBio()}
            >
              {bioBusy ? t("確認中…") : t("生体認証を登録")}
            </button>
          )}
          {hasBio && (
            <button
              className="rounded bg-red-800 px-3 py-1.5 text-sm text-white hover:bg-red-700"
              onClick={removeBio}
            >
              {t("生体認証を解除")}</button>
          )}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {t("端末の生体認証（顔・指紋）を使ってロックを解除できます。認証は端末の中で行われ、情報が外に送られることはありません。")}</p>
      </div>
    </section>
  );
}

function StorageBody() {
  const info = useStoragePersistInfo();
  const [asking, setAsking] = useState(false);
  const [denied, setDenied] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [cleared, setCleared] = useState<number | null>(null);

  const clearCaches = async () => {
    setClearing(true);
    setCleared(null);
    const n = await clearAllCacheStorage();
    setClearing(false);
    setCleared(n);
  };

  if (!info.supported) {
    return (
      <p className="text-slate-600 dark:text-slate-300">
        {t("このブラウザではストレージ情報（Storage API）が使えないため、永続化の状態を確認できません。データはブラウザの通常ルールで保存されます。")}</p>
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
        <p className="text-slate-600 dark:text-slate-300">{t("状態を確認しています…")}</p>
      ) : info.persisted ? (
        <p className="mb-2">
          <LucideGlyph name="shield-check" size={14} /> <span className="font-medium">{t("永続化されています")}</span>
          <span className="text-slate-600 dark:text-slate-300">
            {t("（設定・ファイル・オフライン用データは、ブラウザの空き容量確保で自動的には消えません）")}</span>
        </p>
      ) : (
        <>
          <p className="mb-2">
            <LucideGlyph name="triangle-alert" size={14} /> <span className="font-medium">{t("まだ永続化されていません")}</span>
            <span className="text-slate-600 dark:text-slate-300">
              {t("（今のままだと、ブラウザの判断で保存データが消える可能性があります）")}</span>
          </p>
          <button className={BTN} onClick={() => void ask()} disabled={asking}>
            {asking ? t("要求しています…") : <I18nText jp={"永続化を要求する"} />}
          </button>
          {denied && (
            <p className="mt-2 text-xs text-amber-600 dark:text-amber-300">
              {t("今回はブラウザに許可されませんでした。永続化はブラウザが利用状況（インストール済みか、よく使っているか等）で判断します。「アプリとしてインストール」して何度か使うと許可されやすくなります。")}</p>
          )}
        </>
      )}
      <div className="mt-3">
        <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>{t("使用量")}{formatBytes(info.usage)}</span>
          <span>{t("上限の目安")}{formatBytes(info.quota)}</span>
        </div>
        {pct !== null && (
          <div className="mt-1 h-2 overflow-hidden rounded bg-slate-300 dark:bg-slate-700">
            <div className="h-full bg-sky-500" style={{ width: `${Math.max(1, pct)}%` }} />
          </div>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {t("使用量はこの Web OS 全体（設定・ユーザー・仮想ファイル・オフライン用キャッシュ）の合計の目安です。")}</p>
      {isStorageLow(info) && (
        <p className="mt-2 text-xs font-medium text-amber-500 dark:text-amber-600 dark:text-amber-300">
          {t("空き容量が少なくなっています。不要なキャッシュを削除すると空きが増えることがあります。")}</p>
      )}
      <div className="mt-3">
        <button className={BTN} onClick={() => void clearCaches()} disabled={clearing}>
          {clearing ? t("削除しています…") : t("🧹 キャッシュをすべて削除")}
        </button>
        {cleared !== null && (
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {cleared > 0
              ? t("キャッシュを削除しました。オフライン用データは次回オンライン時に再取得されます。")
              : t("削除できるキャッシュはありませんでした。")}
          </p>
        )}
        <p className="mt-1 text-xs text-slate-500">
          {t("削除されるのはオフライン用のキャッシュだけです。設定・ユーザー・仮想ファイルなどのデータは消えません。")}</p>
        <p className="mt-1 text-xs text-slate-500">
          {t("オフラインAIでダウンロードしたモデル（数百MB〜数GB）もここで消え、次に使うときに再ダウンロードになります。モデルだけを消したいときは、オフラインAIアプリの「モデルのキャッシュを削除」からどうぞ。")}</p>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* アプリ別・種類別の内訳と消去 (2026-12-30)                               */
/* Settings > ストレージ: どのアプリが何をどれだけ使っているかを一覧し、      */
/* 種類別 (キャッシュだけ / localStorage / IndexedDB / OPFS) と              */
/* アプリ別 (そのアプリのデータだけ) に、確認ダイアログを挟んで消せる。     */
/* 保護対象 (ゲート・パスワード・Proトークン・OS設定・保管庫…) は           */
/* lib/storageBreakdown 側で deletable=false として拒否する。               */
/* ------------------------------------------------------------------ */

type StorageBreakdownDialog =
  | { kind: "item"; item: StorageBreakdownItem }
  | { kind: "kind"; storageKind: StorageKind };

const STORAGE_KIND_ORDER: StorageKind[] = ["indexeddb", "cache", "localstorage", "opfs"];

function storageKindTitle(kind: StorageKind): string {
  switch (kind) {
    case "indexeddb":
      return t("IndexedDB（アプリのデータベース）");
    case "cache":
      return t("キャッシュ（Cache Storage）");
    case "localstorage":
      return t("localStorage（アプリの設定・記録）");
    default:
      return t("OPFS（端末内ファイル）");
  }
}

function storageKindDeletes(kind: StorageKind): string[] {
  switch (kind) {
    case "cache":
      return [
        t("オフライン用のキャッシュ（アプリのコード・画面・メディア）"),
        t("オフラインAIのモデル（ダウンロードし直しになります）"),
      ];
    case "localstorage":
      return [t("localStorage のアプリデータ（メモ・履歴・記録など）")];
    case "indexeddb":
      return [t("IndexedDB のデータベース（仮想ファイル・電子書籍・オフラインAIモデルなど）")];
    default:
      return [t("OPFS のファイル")];
  }
}

function storageKindKeeps(kind: StorageKind): string[] {
  switch (kind) {
    case "cache":
      return [
        t("保護された鍵（webos-keys-v1 / webos-importmap-v1）"),
        t("OSの設定・壁紙・パスワード・入口ゲート・Proトークン"),
        t("アプリの保存データ（localStorage・IndexedDB）"),
      ];
    case "localstorage":
      return [
        t("OSの設定・壁紙・パスワード・入口ゲート・Proトークン"),
        t("パスワード・ロック・入口ゲート・Proトークン・保管庫"),
        t("IndexedDB のデータベース（仮想ファイル・電子書籍・オフラインAIモデルなど）"),
        t("キャッシュ"),
      ];
    case "indexeddb":
      return [
        t("OSの設定・壁紙・パスワード・入口ゲート・Proトークン"),
        t("localStorage のアプリデータ（メモ・履歴・記録など）"),
        t("キャッシュ"),
      ];
    default:
      return [t("OSの設定・壁紙・パスワード・入口ゲート・Proトークン")];
  }
}

function StorageBreakdownBody() {
  const [data, setData] = useState<StorageBreakdown | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [measuringAll, setMeasuringAll] = useState(false);
  const [dialog, setDialog] = useState<StorageBreakdownDialog | null>(null);
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await collectStorageBreakdown();
      setData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Escape closes the confirmation dialog.
  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !running) setDialog(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog, running]);

  const measure = async (item: StorageBreakdownItem) => {
    if (busyId || measuringAll || item.bytes !== null) return;
    setBusyId(item.id);
    try {
      const bytes = await measureStorageItem(item);
      if (bytes !== null) {
        setData((prev) =>
          prev
            ? {
                ...prev,
                items: prev.items.map((it) =>
                  it.id === item.id ? { ...it, bytes, bytesSource: "estimated" as const } : it,
                ),
              }
            : prev,
        );
      }
    } finally {
      setBusyId(null);
    }
  };

  const measureAll = async () => {
    if (!data || measuringAll || busyId) return;
    setMeasuringAll(true);
    try {
      const targets = data.items.filter((it) => it.canMeasure && it.bytes === null);
      for (const it of targets) {
        setBusyId(it.id);
        const bytes = await measureStorageItem(it);
        if (bytes !== null) {
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  items: prev.items.map((x) =>
                    x.id === it.id ? { ...x, bytes, bytesSource: "estimated" as const } : x,
                  ),
                }
              : prev,
          );
        }
      }
    } finally {
      setBusyId(null);
      setMeasuringAll(false);
    }
  };

  const runDialog = async () => {
    if (!dialog || !data || running) return;
    setRunning(true);
    setNote(null);
    try {
      let res: StorageDeleteResult;
      if (dialog.kind === "item") {
        res = await deleteStorageItem(dialog.item);
      } else {
        res = await deleteStorageKind(dialog.storageKind, data.items);
      }
      if (res.deleted > 0) {
        setNote(
          res.failed > 0
            ? `${t("削除しました（{count}件）", { count: res.deleted })} / ${t("消せないデータがありました（アプリを開いたままの場合消せません）")}`
            : t("削除しました（{count}件）", { count: res.deleted }),
        );
      } else if (res.failed > 0 || res.refused) {
        setNote(t("消せないデータがありました（アプリを開いたままの場合消せません）"));
      } else {
        setNote(t("消せるデータがありませんでした"));
      }
    } finally {
      setRunning(false);
      setDialog(null);
      await load();
    }
  };

  const items = data?.items ?? [];
  const sortItems = (a: StorageBreakdownItem, b: StorageBreakdownItem) =>
    (b.bytes ?? -1) - (a.bytes ?? -1) || (b.count ?? 0) - (a.count ?? 0) || a.raw.localeCompare(b.raw);
  const deletableOf = (kind: StorageKind) => items.filter((it) => it.kind === kind && it.deletable).sort(sortItems);
  const protectedItems = items.filter((it) => !it.deletable).sort(sortItems);

  const countText = (it: StorageBreakdownItem) =>
    it.count === null ? t("件数取得不可") : t("{count}件", { count: it.count });
  const bytesText = (it: StorageBreakdownItem) => {
    if (it.bytes === null) return t("サイズ取得不可");
    const base = formatBytes(it.bytes);
    if (it.bytesSource === "estimated") return `${base}（${t("概算（レコードを読んで計算）")}）`;
    return `${base}（${t("実測")}）`;
  };

  const dialogTitle = () => {
    if (!dialog) return "";
    if (dialog.kind === "item") return t("「{name}」を消しますか？", { name: t(dialog.item.label) });
    return t("「{name}」をまとめて消しますか？", { name: storageKindTitle(dialog.storageKind) });
  };
  const dialogDeletes = (): string[] => {
    if (!dialog) return [];
    if (dialog.kind === "item") {
      return [`${t(dialog.item.label)}（${dialog.item.raw}） — ${countText(dialog.item)} / ${bytesText(dialog.item)}`];
    }
    return storageKindDeletes(dialog.storageKind);
  };
  const dialogKeeps = (): string[] => {
    if (!dialog) return [];
    if (dialog.kind === "item") {
      return [t("他のアプリのデータ"), t("OSの設定・壁紙・パスワード・入口ゲート・Proトークン")];
    }
    return storageKindKeeps(dialog.storageKind);
  };

  const btn2 =
    "min-h-10 rounded-full bg-slate-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-slate-500 disabled:opacity-50";
  const danger =
    "min-h-10 rounded-full bg-red-100 px-3 py-1.5 text-xs font-bold text-red-700 ring-1 ring-red-300 transition hover:bg-red-200 disabled:opacity-50 dark:bg-red-950 dark:text-red-300 dark:ring-red-800";

  const renderItemRow = (it: StorageBreakdownItem) => (
    <div
      key={it.id}
      className="flex flex-wrap items-start gap-2 rounded-lg bg-white/60 px-2 py-2 dark:bg-white/5"
    >
      <div className="min-w-0 flex-1">
        <p className="break-words font-medium">
          {t(it.label)}
          {it.kind !== "opfs" && (
            <span className="ml-1 break-all font-mono text-[11px] text-slate-500 dark:text-slate-400">{it.raw}</span>
          )}
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">{t(it.detail)}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {countText(it)} ・ {bytesText(it)}
        </p>
      </div>
      {it.canMeasure && it.bytes === null && (
        <button
          type="button"
          className={btn2}
          disabled={busyId !== null || measuringAll}
          onClick={() => void measure(it)}
        >
          {busyId === it.id ? t("実測中…") : t("サイズを実測")}
        </button>
      )}
      {it.deletable && (
        <button
          type="button"
          className={danger}
          disabled={running}
          onClick={() => setDialog({ kind: "item", item: it })}
        >
          {t("このデータを消す")}
        </button>
      )}
    </div>
  );

  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300">{t("アプリ別・種類別の内訳")}</h3>
      <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        {t("どのアプリ・種類がどれだけを使っているかを表示しています。ブラウザの仕組み上、自動でサイズを取得できないものは件数だけを表示し、必要なら「サイズを実測」で測れます。")}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={btn2} disabled={loading || measuringAll || busyId !== null} onClick={() => void load()}>
          {loading ? t("計測しています…") : t("再計測")}
        </button>
        <button type="button" className={btn2} disabled={loading || measuringAll || busyId !== null} onClick={() => void measureAll()}>
          {measuringAll ? t("実測中…") : t("サイズをまとめて実測")}
        </button>
      </div>
      {note && <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">{note}</p>}
      {data && data.notes.length > 0 && (
        <div className="mt-2 flex flex-col gap-1">
          {data.notes.map((n) => (
            <p key={n} className="text-xs text-amber-600 dark:text-amber-300">
              {t(n)}
            </p>
          ))}
        </div>
      )}

      {data && STORAGE_KIND_ORDER.map((kind) => {
        const list = deletableOf(kind);
        const isOpfs = kind === "opfs";
        return (
          <div key={kind} className="mt-4">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300">{storageKindTitle(kind)}</h4>
              <button
                type="button"
                className={`${danger} ml-auto`}
                disabled={running || list.length === 0}
                onClick={() => setDialog({ kind: "kind", storageKind: kind })}
              >
                {kind === "cache"
                  ? t("キャッシュだけ消す")
                  : kind === "localstorage"
                    ? t("localStorageのアプリデータを消す")
                    : kind === "indexeddb"
                      ? t("IndexedDBのデータを消す")
                      : t("OPFSを消す")}
              </button>
            </div>
            {list.length === 0 ? (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {isOpfs ? t("OPFS には保存されているデータがありません。") : t("この種類のデータはまだありません")}
              </p>
            ) : (
              <div className="mt-1 flex flex-col gap-2">{list.map(renderItemRow)}</div>
            )}
          </div>
        );
      })}

      {protectedItems.length > 0 && (
        <div className="mt-4">
          <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t("消えないデータ（保護）")}</h4>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {t("次のデータは消すとログイン・入口ゲート・設定・保管庫が壊れるため、ここからは消せません。")}
          </p>
          <div className="mt-1 flex flex-col gap-2">
            {protectedItems.map((it) => (
              <div key={it.id} className="rounded-lg bg-black/[0.03] px-2 py-2 dark:bg-white/5">
                <p className="flex flex-wrap items-center gap-1 font-medium">
                  <LucideGlyph name="lock-keyhole" size={12} /> {t(it.label)}
                  <span className="break-all font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {it.kind === "cache" || it.kind === "indexeddb" ? it.raw : ""}
                  </span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t(it.detail)}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t(it.protectedReason)} — {countText(it)} ・ {bytesText(it)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {dialog && (
        <div
          className="fixed inset-0 z-[12500] flex items-center justify-center bg-slate-950/55 px-4"
          role="dialog"
          aria-modal="true"
          aria-label={dialogTitle()}
          onClick={(e) => {
            if (e.target === e.currentTarget && !running) setDialog(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-5 text-slate-800 shadow-2xl dark:bg-slate-900 dark:text-slate-100">
            <h3 className="text-base font-bold">{dialogTitle()}</h3>
            <p className="mt-3 text-xs font-semibold text-red-700 dark:text-red-300">{t("消えるもの")}</p>
            <ul className="mt-1 list-disc pl-5 text-xs">
              {dialogDeletes().map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
            <p className="mt-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">{t("消えないもの（残るもの）")}</p>
            <ul className="mt-1 list-disc pl-5 text-xs">
              {dialogKeeps().map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              {t("元に戻せません。必要なデータは先に「アプリごとのデータ」などから書き出してください。")}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="min-h-10 rounded-full bg-slate-200 px-4 py-1.5 text-sm font-bold text-slate-700 transition hover:bg-slate-300 disabled:opacity-50 dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-slate-600"
                disabled={running}
                onClick={() => setDialog(null)}
              >
                {t("やめる")}
              </button>
              <button
                type="button"
                className="min-h-10 rounded-full bg-red-600 px-4 py-1.5 text-sm font-bold text-white transition hover:bg-red-500 disabled:opacity-50"
                disabled={running}
                onClick={() => void runDialog()}
              >
                {t("このまま消す")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Offline copy of the whole OS (2026-12-01): shows whether every
 * file of the running build is stored on this device, and offers
 * the same whole-build download the background updater runs as an
 * explicit action — so the user can make sure apps work in
 * airplane mode instead of hoping the background fetch finished.
 */
function OfflineBody() {
  const bg = useBgDownload();
  const [check, setCheck] = useState<{ total: number; missing: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [autoDl, setAutoDl] = useState<boolean>(() => autoFullDownloadEnabled());

  const refresh = async () => {
    try {
      const res = await fetch(`${withBase("/app-manifest.json")}?dlcheck=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return;
      const m = (await res.json()) as AppManifest;
      const files = m.files ?? [];
      const missing = await checkCacheMissing(files);
      if (missing) setCheck({ total: files.length, missing: missing.length });
    } catch {
      /* leave the previous state */
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bg.status]);

  const start = async () => {
    setFailed(false);
    try {
      const res = await fetch(`${withBase("/app-manifest.json")}?dlcheck=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("manifest fetch failed");
      const m = (await res.json()) as AppManifest;
      await downloadBuildInBackground(m);
      await refresh();
    } catch {
      setFailed(true);
    }
  };

  const downloading = bg.status === "downloading";
  return (
    <>
      {downloading ? (
        <>
          <p className="mb-2 text-slate-700 dark:text-slate-200">
            {t("保存しています…（{done}/{total}）", { done: bg.done, total: bg.total })}</p>
          <div className="h-2 overflow-hidden rounded bg-slate-300 dark:bg-slate-700">
            <div
              className="h-full bg-sky-500 transition-all"
              style={{ width: `${bg.total > 0 ? Math.min(100, (bg.done / bg.total) * 100) : 0}%` }}
            />
          </div>
        </>
      ) : check === null ? (
        <p className="text-slate-600 dark:text-slate-300">{t("保存状況を確認しています…")}</p>
      ) : check.missing === 0 ? (
        <p className="text-slate-700 dark:text-slate-200">
          <LucideGlyph name="check" size={14} color="#34d399" /> {t("全アプリの保存が完了しています（全{total}ファイル）。機内モードでもアプリが使えます。", { total: check.total })}</p>
      ) : (
        <>
          <p className="mb-2 text-slate-700 dark:text-slate-200">
            {t("まだ保存が終わっていません（あと{missing}ファイル）。保存が終わると、機内モードでもアプリが使えます。", { missing: check.missing })}</p>
          <button className={BTN} onClick={() => void start()}>
            {t("オフライン用に全アプリを保存する")}</button>
        </>
      )}
      {(failed || bg.status === "error") && !downloading && (
        <p className="mt-2 text-xs text-amber-600 dark:text-amber-300">
          {t("保存に失敗しました。通信環境のよい場所で再試行してください。")}</p>
      )}
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-black/10 pt-3 dark:border-white/10">
        <div className="min-w-0">
          <p className="text-slate-700 dark:text-slate-200">{t("新しいバージョンを自動でダウンロードする")}</p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t("オフのままでも、アプリは開いたときに必要な分だけを取得します。全アプリ分を先に保存したいときだけオンにしてください。")}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={autoDl}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${autoDl ? "bg-sky-500" : "bg-slate-300 dark:bg-slate-600"}`}
          onClick={() => {
            const next = !autoDl;
            setAutoDl(next);
            setAutoFullDownloadEnabled(next);
          }}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${autoDl ? "left-[22px]" : "left-0.5"}`}
          />
        </button>
      </div>
    </>
  );
}


const SHORTCUTS: { keys: string; action: string }[] = [
  { keys: "Alt + Tab", action: "ウィンドウを切り替える" },
  { keys: "ドラッグ（タイトルバー）", action: "ウィンドウを移動する" },
  { keys: "ダブルクリック（タイトルバー）", action: "最大化／元に戻す" },
  { keys: "右下の時刻", action: "カレンダーを開く" },
  { keys: "スタートボタン", action: "アプリ一覧を開く" },
];

function hexToRgb(hex: string): [number, number, number] | null {
  const m = hex.trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function luminance(rgb: [number, number, number]): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}

/** B09: settings utility panel — summary/export of the CURRENT
 * settings (read-only against lib/settings), localStorage breakdown,
 * and small checkers. It never changes OS setting meanings or
 * formats. New keys only: webos.settings.notes / webos.settings.backupDate */
/**
 * Settings import validation (Wave 7, the counterpart of the JSON
 * export in SettingsPlusPanel): only known OsSettings keys with
 * the right types survive; unknown keys and bad values are dropped
 * silently so a hand-edited or foreign JSON can never poison the
 * profile. shellTheme / lang are NOT in the returned patch — the
 * caller applies them through setShellTheme / setLang so the
 * Chromebook-mode linkage and the language mirror stay correct.
 */
function sanitizeSettingsImport(
  raw: unknown,
): { patch: Partial<OsSettings>; shellTheme?: OsSettings["shellTheme"]; lang?: OsSettings["lang"] } | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const patch: Partial<OsSettings> = {};
  const boolKeys = [
    "clock24h",
    "showSeconds",
    "nightLight",
    "reduceMotion",
    "highContrast",
    "reduceTransparency",
    "desktopWidgets",
    "sfxEnabled",
    "hidePopups",
    "restoreWindows",
  ] as const;
  for (const k of boolKeys) {
    if (typeof src[k] === "boolean") patch[k] = src[k] as boolean;
  }
  if (typeof src.wallpaperId === "string" && WALLPAPERS.some((w) => w.id === src.wallpaperId)) {
    patch.wallpaperId = src.wallpaperId;
  }
  if (typeof src.wallpaperImage === "string" && src.wallpaperImage.startsWith("data:image/")) {
    patch.wallpaperImage = src.wallpaperImage;
  }
  if (typeof src.accent === "string" && /^#[0-9a-f]{6}$/i.test(src.accent)) {
    patch.accent = src.accent;
  }
  if (src.shellMode === "desktop" || src.shellMode === "phone") {
    patch.shellMode = src.shellMode;
  }
  if (typeof src.fontScale === "number" && src.fontScale >= 0.5 && src.fontScale <= 2) {
    patch.fontScale = src.fontScale;
  }
  if (Array.isArray(src.pinnedApps) && src.pinnedApps.every((x) => typeof x === "string")) {
    patch.pinnedApps = src.pinnedApps as string[];
  }
  if (isColorScheme(src.colorScheme)) patch.colorScheme = src.colorScheme;
  if (typeof src.autoLockMinutes === "number" && src.autoLockMinutes >= 0 && src.autoLockMinutes <= 120) {
    patch.autoLockMinutes = src.autoLockMinutes;
  }
  if (src.desktopIconSize === "large" || src.desktopIconSize === "medium" || src.desktopIconSize === "small") {
    patch.desktopIconSize = src.desktopIconSize;
  }
  if (src.desktopStyle === "tile" || src.desktopStyle === "icon") {
    patch.desktopStyle = src.desktopStyle;
  }
  const shellTheme = isShellTheme(src.shellTheme) ? src.shellTheme : undefined;
  const lang =
    typeof src.lang === "string" && (LANGS as string[]).includes(src.lang)
      ? (src.lang as OsSettings["lang"])
      : undefined;
  if (Object.keys(patch).length === 0 && !shellTheme && !lang) return null;
  return { patch, shellTheme, lang };
}

function SettingsPlusPanel() {
  const settings = useOsSettings();
  const [importMsg, setImportMsg] = useState("");
  const [imported, setImported] = useState(false);
  const [keyQuery, setKeyQuery] = useState("");
  const [storageRows, setStorageRows] = useState<{ key: string; bytes: number }[]>([]);
  const [notes, setNotes] = useState(() => { try { return localStorage.getItem("webos.settings.notes") ?? ""; } catch { return ""; } });
  const [pw, setPw] = useState("");
  const [fg, setFg] = useState("#ffffff");
  const [bg, setBg] = useState("#0f172a");
  const [clock, setClock] = useState(() => new Date());
  const [shortcutQuery, setShortcutQuery] = useState("");
  const [backupDate, setBackupDate] = useState(() => { try { return localStorage.getItem("webos.settings.backupDate") ?? ""; } catch { return ""; } });
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const refreshStorage = () => {
    const rows: { key: string; bytes: number }[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      const v = localStorage.getItem(k) ?? "";
      rows.push({ key: k, bytes: new TextEncoder().encode(k + v).length });
    }
    rows.sort((a, b) => b.bytes - a.bytes);
    setStorageRows(rows);
  };
  useEffect(() => { refreshStorage(); }, []);

  const filteredRows = storageRows.filter((r) => r.key.toLowerCase().includes(keyQuery.toLowerCase()));
  const totalBytes = storageRows.reduce((n, r) => n + r.bytes, 0);
  const settingsJson = JSON.stringify(settings, null, 2);

  const pwScore = (() => {
    let s = 0;
    if (pw.length >= 8) s += 1;
    if (pw.length >= 12) s += 1;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s += 1;
    if (/\d/.test(pw)) s += 1;
    if (/[^a-zA-Z0-9]/.test(pw)) s += 1;
    return s;
  })();

  const contrast = (() => {
    const a = hexToRgb(fg);
    const b = hexToRgb(bg);
    if (!a || !b) return null;
    const l1 = luminance(a);
    const l2 = luminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  })();

  const wallpaper = WALLPAPERS.find((w) => w.id === settings.wallpaperId);
  const clockText = (() => {
    let h = clock.getHours();
    const m = String(clock.getMinutes()).padStart(2, "0");
    const s = String(clock.getSeconds()).padStart(2, "0");
    let suffix = "";
    if (!settings.clock24h) {
      suffix = h >= 12 ? " PM" : " AM";
      h = h % 12 || 12;
    }
    return `${h}:${m}${settings.showSeconds ? `:${s}` : ""}${suffix}`;
  })();
  const backupDays = backupDate ? Math.floor((Date.now() - new Date(backupDate).getTime()) / 86400000) : null;
  const shownShortcuts = SHORTCUTS.filter((x) => x.keys.includes(shortcutQuery) || x.action.includes(shortcutQuery));

  const btn = "rounded-full bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500";
  const btn2 = "rounded-full bg-black/[0.07] dark:bg-white/10 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 hover:bg-black/10 dark:hover:bg-white/20";
  const input = "w-full rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 outline-none ring-sky-600 focus:ring-2";

  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{<I18nText jp={"設定の便利ツール"} />}</h2>
      <div className="space-y-3 rounded-2xl bg-black/[0.04] dark:bg-white/5 p-3 ring-1 ring-black/10 dark:ring-white/10">
        <div className="grid gap-3 lg:grid-cols-2 [&>*]:min-w-0">
          <div className="rounded-xl bg-black/[0.04] dark:bg-black/20 p-3">
            <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("現在の設定サマリー")}</h3>
            <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-all text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">{settingsJson}</pre>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button type="button" className={btn} onClick={() => { void navigator.clipboard?.writeText(settingsJson); setMsg(t("設定をコピーしました")); }}>{t("コピー")}</button>
              <button type="button" className={btn2} onClick={() => {
                const url = URL.createObjectURL(new Blob([settingsJson], { type: "application/json" }));
                const a = document.createElement("a");
                a.href = url;
                a.download = "webos-settings.json";
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 4000);
              }}>{t("JSONで保存（バックアップ用）")}</button>
            </div>
            {msg && <p className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-300">{msg}</p>}
            <div className="mt-3 border-t border-black/10 pt-3 dark:border-white/10">
              <h4 className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{t("設定を読み込む（インポート）")}</h4>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                {t("上の「JSONで保存」で書き出した設定ファイルを読み込みます。知らない項目や形式の違う値は自動で無視されます。")}</p>
              <label className={`${btn2} mt-2 inline-block cursor-pointer`}>
                {t("設定ファイルを選ぶ")}
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    void file.text().then((text) => {
                      let parsed: unknown;
                      try {
                        parsed = JSON.parse(text);
                      } catch {
                        setImported(false);
                        setImportMsg(t("読み込めませんでした（JSONとして読めません）"));
                        return;
                      }
                      const clean = sanitizeSettingsImport(parsed);
                      if (!clean) {
                        setImported(false);
                        setImportMsg(t("読み込めませんでした（使える設定項目がありません）"));
                        return;
                      }
                      // Wave 10 A5: stash the pre-import settings
                      // so the import can be undone from the
                      // banner / the safety section.
                      saveSettingsSnapshot(settingsJson);
                      updateSettings(clean.patch);
                      if (clean.lang && clean.lang !== settings.lang) setLang(clean.lang);
                      setImported(true);
                      markJustImported();
                      setImportMsg(t("設定を読み込みました"));
                      if (clean.shellTheme && clean.shellTheme !== shellThemeOf(settings)) {
                        // setShellTheme may reload (Chromebook-mode
                        // linkage) — apply it last, after the patch.
                        setShellTheme(clean.shellTheme);
                      }
                    });
                  }}
                />
              </label>
              {importMsg && <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">{importMsg}</p>}
              {imported && (
                <button type="button" className={`${btn2} mt-2`} onClick={() => location.reload()}>
                  {t("再読み込みして完全に反映する")}</button>
              )}
            </div>
            <label className="mt-3 block text-xs text-slate-600 dark:text-slate-300">
              {t("バックアップした日")}
              <input type="date" value={backupDate} onChange={(e) => { setBackupDate(e.target.value); try { localStorage.setItem("webos.settings.backupDate", e.target.value); } catch { /* ignore */ } }} className={`${input} mt-1`} />
            </label>
            {backupDays !== null && <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{t("前回のバックアップから {days} 日", { days: backupDays })}</p>}
          </div>

          <div className="rounded-xl bg-black/[0.04] dark:bg-black/20 p-3">
            <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("プレビュー")}</h3>
            {wallpaper && (
              <div className={`mt-2 flex h-20 items-end overflow-hidden rounded-xl ${wallpaper.className}`}>
                <span className="w-full bg-black/40 px-2 py-1 text-xs">{t(wallpaper.name)}</span>
              </div>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <span className="min-w-0 truncate rounded-lg bg-black/30 px-2 py-2 font-mono text-base" style={{ color: settings.accent }}>{clockText}</span>
              <span className="rounded-full px-3 py-1.5 text-xs font-semibold text-white" style={{ backgroundColor: settings.accent }}>{t("アクセント色の見本")}</span>
            </div>
            <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">{t("時計は上の「時計」設定（24時間表示・秒表示）をそのまま反映しています。")}</p>
            <h3 className="mt-3 text-xs font-bold text-slate-600 dark:text-slate-300">{t("この端末")}</h3>
            <p className="mt-1 break-all text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {navigator.language} / {window.innerWidth} x {window.innerHeight} / {navigator.onLine ? t("オンライン") : t("オフライン")}
              <br />{navigator.userAgent}
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-black/[0.04] dark:bg-black/20 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("保存データの内訳（localStorage・実測）")}</h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">{t("合計 {size} KB / {count} 件", { size: (totalBytes / 1024).toFixed(1), count: storageRows.length })}</span>
            <button type="button" className={`${btn2} ml-auto`} onClick={refreshStorage}>{t("再計測")}</button>
          </div>
          <input value={keyQuery} onChange={(e) => setKeyQuery(e.target.value)} placeholder={t("キー名で絞り込み")} className={`${input} mt-2`} />
          <ul className="mt-2 max-h-44 space-y-1 overflow-auto text-[11px] text-slate-600 dark:text-slate-300">
            {filteredRows.slice(0, 60).map((r) => (
              <li key={r.key} className="flex justify-between gap-2 rounded bg-black/[0.04] dark:bg-white/5 px-2 py-1">
                <span className="min-w-0 truncate font-mono">{r.key}</span>
                <span className="shrink-0 font-mono">{(r.bytes / 1024).toFixed(2)} KB</span>
              </li>
            ))}
            {filteredRows.length === 0 && <li className="text-slate-500">{t("該当するキーがありません")}</li>}
          </ul>
        </div>

        <div className="grid gap-3 lg:grid-cols-3 [&>*]:min-w-0">
          <div className="rounded-xl bg-black/[0.04] dark:bg-black/20 p-3">
            <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("パスワード強度チェック（保存しません）")}</h3>
            <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={t("チェックしたい文字列")} className={`${input} mt-2`} />
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/[0.07] dark:bg-white/10">
              <div className={`h-full rounded-full ${pwScore <= 2 ? "bg-rose-400" : pwScore <= 3 ? "bg-amber-400" : "bg-emerald-400"}`} style={{ width: `${(pwScore / 5) * 100}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{t("強度 {score} / 5", { score: pwScore })}</p>
          </div>
          <div className="rounded-xl bg-black/[0.04] dark:bg-black/20 p-3">
            <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("文字と背景のコントラスト比")}</h3>
            <div className="mt-2 flex items-center gap-2">
              <input type="color" value={fg} onChange={(e) => setFg(e.target.value)} className="h-9 w-12 cursor-pointer rounded bg-transparent" />
              <input value={fg} onChange={(e) => setFg(e.target.value)} className={input} />
            </div>
            <div className="mt-2 flex items-center gap-2">
              <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="h-9 w-12 cursor-pointer rounded bg-transparent" />
              <input value={bg} onChange={(e) => setBg(e.target.value)} className={input} />
            </div>
            <p className="mt-2 rounded-lg px-2 py-1.5 text-xs font-semibold" style={{ color: fg, backgroundColor: bg }}>
              {t("見本テキスト")} {contrast ? `${contrast.toFixed(2)} : 1` : ""}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{contrast ? (contrast >= 4.5 ? t("読みやすい組み合わせです（4.5以上）") : t("少し読みにくいかもしれません（4.5未満）")) : t("色を入力してください")}</p>
          </div>
          <div className="rounded-xl bg-black/[0.04] dark:bg-black/20 p-3">
            <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("設定メモ（この端末に保存）")}</h3>
            <textarea value={notes} onChange={(e) => { setNotes(e.target.value); try { localStorage.setItem("webos.settings.notes", e.target.value); } catch { /* ignore */ } }} rows={4} placeholder={t("設定の理由や変更メモ")} className={`${input} mt-2 resize-y`} />
            <p className="mt-1 text-[11px] text-slate-500">{notes.length} {t("文字")}</p>
          </div>
        </div>

        <div className="rounded-xl bg-black/[0.04] dark:bg-black/20 p-3">
          <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("操作の早見表")}</h3>
          <input value={shortcutQuery} onChange={(e) => setShortcutQuery(e.target.value)} placeholder={t("操作を検索")} className={`${input} mt-2`} />
          <ul className="mt-2 space-y-1 text-xs text-slate-700 dark:text-slate-200">
            {shownShortcuts.map((x) => (
              <li key={x.keys} className="flex gap-2 rounded bg-black/[0.04] dark:bg-white/5 px-2 py-1.5">
                <span className="min-w-0 font-mono text-sky-700 dark:text-sky-300">{x.keys}</span>
                <span className="min-w-0 flex-1">{t(x.action)}</span>
              </li>
            ))}
            {shownShortcuts.length === 0 && <li className="text-slate-500">{t("見つかりませんでした")}</li>}
          </ul>
        </div>

        <ShareCenterPanel />
        <EnvironmentPanel />
      </div>
    </section>
  );
}

// i18n census registration for dynamically looked-up quick-reference labels.
const SETTINGS_I18N_KEYS = [t("ウィンドウを切り替える"), t("ドラッグ（タイトルバー）"), t("ウィンドウを移動する"), t("ダブルクリック（タイトルバー）"), t("最大化／元に戻す"), t("右下の時刻"), t("カレンダーを開く"), t("スタートボタン"), t("アプリ一覧を開く")];
void SETTINGS_I18N_KEYS;

/**
 * Chromebook mode (2026-12-02): a dedicated mode outside the shell
 * themes. The flag lives outside the settings profile
 * (lib/chromebookMode, key webos.mode.v1); while ON, settings /
 * installed apps / notifications use a separate Chromebook profile,
 * and the app store becomes the Play-style store. Toggling reloads
 * the page so every store re-reads the other profile.
 */
function ChromebookModeSection() {
  // ChromeOS-dedicated site (2026-12-09): the mode is the build's
  // identity and cannot be toggled off — show a static note instead
  // of a switch that would only reload back into the same mode.
  // Hook is called unconditionally before the flavor check (rules of hooks;
  // avoids a conditional hook call after an early return).
  const cb = useChromebookMode();
  if (IS_CHROMEOS_FLAVOR) {
    return (
      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("Chromebookモード")}</h2>
        <div className="rounded-lg bg-emerald-500/10 px-3 py-3 text-sm ring-1 ring-emerald-500/40">
          <p className="font-semibold text-emerald-700 dark:text-emerald-200">
            {t("🟢 このサイトは Chromebook 専用サイトです（常に Chromebook モードで動作します）")}</p>
        </div>
      </section>
    );
  }
  const toggle = (on: boolean) => {
    if (on === cb) return;
    setChromebookMode(on);
    location.reload();
  };
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("Chromebookモード")}</h2>
      <div className={`rounded-lg px-3 py-3 text-sm ring-1 ${cb ? "bg-emerald-500/10 ring-emerald-500/40" : "bg-black/[0.04] dark:bg-white/5 ring-black/10 dark:ring-white/10"}`}>
        {cb && (
          <p className="mb-2 font-semibold text-emerald-700 dark:text-emerald-200">
            {t("🟢 Chromebookモードが有効です（この設定画面も Chromebook 専用プロファイルで動作しています）")}</p>
        )}
        <p className="mb-2 text-slate-600 dark:text-slate-300">
          {t("オンにすると、設定・インストール済みアプリ・通知が Chromebook 専用のプロファイルに切り替わり、アプリストアが Play ストア風の表示になります。通常モードのデータには触れないため、オフに戻すと元の状態がそのまま表示されます。")}</p>
        <label className="flex items-center justify-between gap-3 rounded-lg bg-black/[0.04] dark:bg-black/20 px-3 py-2">
          <span>{cb ? t("Chromebookモードをオフにする") : t("Chromebookモードをオンにする")}</span>
          <input
            type="checkbox"
            className="h-5 w-5 shrink-0 accent-emerald-600"
            checked={cb}
            onChange={(e) => toggle(e.target.checked)}
          />
        </label>
        <p className="mt-2 text-xs text-slate-500">
          {t("切り替えると画面が再読み込みされ、その場で反映されます。")}</p>
      </div>
    </section>
  );
}


/* ------------------------------------------------------------------ */
/* Themed settings (2026-12-08, owner instruction): the settings app */
/* is no longer one unified scroll for every shell theme. Each OS's  */
/* own settings app decides the layout AND the page composition:     */
/* the pages below carry the real OS's category names and grouping,  */
/* and every block on them is an existing, working Web OS control —  */
/* no decorative rows. Where a real OS category has no Web OS        */
/* counterpart (Wi-Fi, Bluetooth, notifications…) it is omitted;     */
/* where Web OS has a feature the real OS files elsewhere, it is     */
/* placed in that OS's equivalent category (recorded in the          */
/* renovation log). The panels are the pre-2026-12-08 sections,      */
/* extracted verbatim — same controls, same settings keys.           */
/* ------------------------------------------------------------------ */

function SetupPanel() {
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("初期設定")}</h2>
      <div className="rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-3 text-sm">
        <p className="mb-2">
          {t("初めて起動したときのセットアップ（名前・見た目・パスワード・保存先）を、もう一度最初から行えます。設定済みの項目はそのまま表示されます。")}</p>
        <button className={BTN} onClick={() => requestOobe()}>
          {<I18nText jp={"セットアップをもう一度開く"} />}</button>
      </div>
    </section>
  );
}

function LanguagePanel() {
  const settings = useOsSettings();
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("言語")} / Language</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {LANGS.map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={settings.lang === l}
            className={`rounded-lg px-3 py-2.5 text-sm font-medium ring-1 transition ${
              settings.lang === l
                ? "bg-sky-600 text-white ring-sky-400"
                : "bg-black/[0.04] dark:bg-white/5 text-slate-700 dark:text-slate-200 ring-black/10 dark:ring-white/10 hover:bg-black/[0.07] dark:hover:bg-black/[0.07] dark:bg-white/10"
            }`}
            onClick={() => setLang(l)}
          >
            {LANG_LABELS[l]}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
        {t("選んだ瞬間に、OS の表示がぜんぶその言語に切り替わるよ。")}</p>
    </section>
  );
}

/**
 * Wallpaper effects (Wave 12): blur and dimming applied to the
 * wallpaper layer only. The sliders write straight into
 * OsSettings; the shells read them back through
 * wallpaperFxFilter, so icons, windows and widgets never blur.
 */
function WallpaperFxBlock() {
  const settings = useOsSettings();
  const blur = wallpaperBlurOf(settings);
  const dim = wallpaperDimOf(settings);
  return (
    <div className="mt-4 rounded-lg bg-black/[0.04] px-3 py-3 text-sm dark:bg-white/5">
      <p className="font-medium">{t("壁紙のぼかし・暗さ")}</p>
      <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        {t("壁紙だけに効きます。アイコンやウィンドウ、ウィジェットの文字はそのままです。暗くするとアイコンやウィジェットの文字が見やすくなります。")}
      </p>
      <label className="mt-3 flex items-center justify-between gap-3">
        <span className="shrink-0 whitespace-nowrap">{t("ぼかし")}</span>
        <span className="flex items-center gap-2">
          <input
            type="range"
            min={0}
            max={20}
            step={1}
            value={blur}
            onChange={(e) => updateSettings({ wallpaperBlur: Number(e.target.value) })}
            className="w-36 accent-sky-600"
            aria-label={t("壁紙のぼかし")}
          />
          <span className="w-12 text-right text-xs tabular-nums">{blur}px</span>
        </span>
      </label>
      <label className="mt-2 flex items-center justify-between gap-3">
        <span className="shrink-0 whitespace-nowrap">{t("暗さ")}</span>
        <span className="flex items-center gap-2">
          <input
            type="range"
            min={0}
            max={60}
            step={5}
            value={dim}
            onChange={(e) => updateSettings({ wallpaperDim: Number(e.target.value) })}
            className="w-36 accent-sky-600"
            aria-label={t("壁紙の暗さ")}
          />
          <span className="w-12 text-right text-xs tabular-nums">{dim}%</span>
        </span>
      </label>
      {(blur > 0 || dim > 0) && (
        <button
          type="button"
          className={`${BTN2} mt-3`}
          onClick={() => updateSettings({ wallpaperBlur: 0, wallpaperDim: 0 })}
        >
          {t("ぼかし・暗さをリセット")}
        </button>
      )}
    </div>
  );
}

/**
 * Per-desk wallpapers (Wave 12): each virtual desk can carry its
 * own preset; "全体と同じ" clears it back to the global
 * wallpaper. The same choice lives on the desks overview cards —
 * both write through the window manager's desk store.
 */
function DeskWallpaperBlock() {
  const wm = useWindowManager();
  const wpChoices = useWallpaperChoices(true);
  if (wm.desks.length === 0) return null;
  return (
    <div className="mt-4 rounded-lg bg-black/[0.04] px-3 py-3 text-sm dark:bg-white/5">
      <p className="font-medium">{t("デスクごとの壁紙")}</p>
      <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        {t("仮想デスクごとに壁紙を変えられます。「全体と同じ」にすると、上の壁紙設定に従います。デスク一覧のカードからも変更できます。")}
      </p>
      <div className="mt-2 flex flex-col gap-2">
        {wm.desks.map((desk) => (
          <label
            key={desk.id}
            className="flex min-h-11 items-center justify-between gap-2 rounded-lg bg-white/60 px-3 py-1.5 dark:bg-white/5"
          >
            <span className="min-w-0 truncate">{desk.name}</span>
            <select
              className="min-h-10 max-w-[190px] shrink-0 rounded-md bg-white px-2 text-xs text-slate-800 ring-1 ring-black/10 dark:bg-slate-800 dark:text-slate-100 dark:ring-white/15"
              value={desk.wallpaperId ?? ""}
              onChange={(e) => wm.setDeskWallpaper(desk.id, e.target.value || null)}
              aria-label={t("「{name}」の壁紙", { name: desk.name })}
            >
              <option value="">{t("全体と同じ")}</option>
              {wpChoices.map(({ preset, locked }) => (
                <option key={preset.id} value={preset.id} disabled={locked}>
                  {locked ? t("限定壁紙（未解除）") : t(preset.name)}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </div>
  );
}

function WallpaperPanel() {
  const settings = useOsSettings();
  const wm = useWindowManager();
  // Standard presets + supporter-exclusive wallpapers: unlocked
  // ones are selectable, the rest show locked (2026-12-13).
  const wpChoices = useWallpaperChoices(true);
  const currentWp = wpChoices.find((c) => c.preset.id === settings.wallpaperId)?.preset;
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("壁紙")}</h2>
      <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">
        {t("現在の壁紙: ")}
        {settings.wallpaperImage ? t("カスタム画像") : currentWp ? t(currentWp.name) : settings.wallpaperId}
      </p>
      <div className="grid grid-cols-3 gap-2">
        {wpChoices.map(({ preset: w, locked }) => (
          <button
            key={w.id}
            // 2026-12-30: a locked tile is no longer a dead disabled button —
            // it carries the 「🔒 広告で無料解放」 teaser and opens the
            // Support app (ad-gate unlock route) in one tap.
            className={`overflow-hidden rounded-xl ring-2 ${settings.wallpaperId === w.id ? "ring-sky-400" : "ring-transparent"} ${locked ? "cursor-pointer opacity-90" : ""}`}
            title={locked ? t("ロック中。タップで解放のしかたを見る") : w.name}
            aria-label={locked ? `${w.name} — ${t("広告で無料解放")}` : w.name}
            onClick={() => {
              if (locked) {
                const app = appById("support");
                wm.openWindow(app.id, appTitle(app), app.icon);
                return;
              }
              updateSettings({ wallpaperId: w.id });
            }}
          >
            <span className={`relative block h-14 ${w.className}`}>
              {locked && (
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 bg-black/50 text-base">
                  <LucideGlyph name="lock-keyhole" size={16} color="#ffffff" />
                  <span className="rounded-full bg-amber-400 px-1.5 py-[1px] text-[9px] font-bold leading-tight text-amber-950">
                    {t("広告で無料解放")}
                  </span>
                </span>
              )}
            </span>
            <span className="block truncate bg-black/40 px-2 py-1 text-left text-xs">
              {locked ? `🔒 ${w.name}` : w.name}
            </span>
          </button>
        ))}
      </div>
      <button
        className={`${BTN} mt-3`}
        onClick={() => {
          const app = appById("wallpapers");
          wm.openWindow(app.id, appTitle(app), app.icon);
        }}
      >
        {<I18nText jp={"壁紙スタジオを開く"} />}</button>
      <p className="mt-2 text-xs text-slate-500">{t("壁紙スタジオでは、生成した壁紙や自分の画像を壁紙に設定できます。")}</p>
      <WallpaperFxBlock />
      <DeskWallpaperBlock />
    </section>
  );
}

/**
 * カスタムアイコンの管理 (2026-12-16): apps whose icon the user
 * replaced with their own image (lib/customIcons), listed with a
 * per-app reset and a reset-all. Setting an icon happens on the
 * icon itself (right-click / long-press → 「アイコンを変更」);
 * this panel is the inventory + undo side.
 */
function CustomIconsPanel() {
  const icons = useCustomIcons();
  const entries = Object.keys(icons)
    .map((id) => {
      const app = appById(id);
      return { id, label: app.id === id ? appTitle(app) : id };
    })
    .sort((a, b) => a.label.localeCompare(b.label, "ja"));
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("カスタムアイコン")}</h2>
      <p className="mb-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        {t("アプリのアイコンを右クリック（スマホでは長押し）して「アイコンを変更」を選ぶと、好きな画像をアイコンにできます。設定はこの端末のこのユーザーに保存されます。")}
      </p>
      {entries.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">{t("カスタムアイコンはまだありません")}</p>
      ) : (
        <>
          <ul className="divide-y divide-black/5 overflow-hidden rounded-xl bg-black/[0.04] dark:divide-white/10 dark:bg-white/5">
            {entries.map(({ id, label }) => (
              <li key={id} className="flex items-center gap-3 px-3 py-2">
                <AppIcon appId={id} size={36} />
                <span className="min-w-0 flex-1 truncate text-sm">{label}</span>
                <button type="button" className={BTN2} onClick={() => clearCustomIcon(id)}>
                  {t("既定に戻す")}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className={`${BTN2} mt-3`} onClick={clearAllCustomIcons}>
            {t("すべて既定に戻す")}
          </button>
        </>
      )}
    </section>
  );
}

function DesignPanel() {
  const settings = useOsSettings();
  const activeTheme = SHELL_THEMES.find((th) => th.id === shellThemeOf(settings)) ?? SHELL_THEMES[0];
  const themeWallpaper = WALLPAPERS.find((w) => w.id === activeTheme.wallpaperId);
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("デザイン（レイアウト）")}</h2>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
        {SHELL_THEMES.map((th) => (
          <button
            key={th.id}
            type="button"
            aria-pressed={shellThemeOf(settings) === th.id}
            className={`overflow-hidden rounded-xl bg-black/[0.04] dark:bg-white/5 text-left ring-2 transition hover:bg-black/[0.07] dark:hover:bg-black/[0.07] dark:bg-white/10 ${shellThemeOf(settings) === th.id ? "ring-sky-400" : "ring-transparent"}`}
            onClick={() => setShellTheme(th.id)}
          >
            <ThemePreview theme={th.id} accent={settings.accent} heightClass="h-20" wallpaperId={settings.wallpaperId} />
            <span className="block px-2.5 py-2">
              <span className="block text-sm font-medium">{th.name}</span>
              <span className="block text-xs leading-snug text-slate-500 dark:text-slate-400">{t(th.description)}</span>
            </span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500">{t("選んだ瞬間にデスクトップの見た目（バーやドックの位置、ウィンドウのボタンや角丸）が切り替わります。スマホ表示のときは今までどおりスマホ用レイアウトになります。")}</p>
      <p className="mt-1 text-xs text-slate-500">{t("ChromeOS を選ぶと Chromebookモードに入ります。Chromebookモード中に他のデザインを選ぶと、モードが解除されて通常モードのそのデザインになります。")}</p>
      {themeWallpaper && settings.wallpaperId !== activeTheme.wallpaperId && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>{activeTheme.name}{t("に合う壁紙: ")}{t(themeWallpaper.name)}</span>
          <button className={BTN2} onClick={() => updateSettings({ wallpaperId: activeTheme.wallpaperId })}>
            {t("壁紙も合わせる")}</button>
        </div>
      )}
    </section>
  );
}

function ShellModePanel() {
  const settings = useOsSettings();
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("シェルモード")}</h2>
      <div className="grid grid-cols-2 gap-2">
        <button
          className={`rounded-xl bg-black/[0.04] dark:bg-white/5 px-3 py-3 text-left ring-2 ${settings.shellMode === "desktop" ? "ring-sky-400" : "ring-transparent"}`}
          onClick={() => updateSettings({ shellMode: "desktop" })}
        >
          <span className="block"><LucideGlyph name="monitor" size={24} /></span>
          <span className="mt-1 block text-sm font-medium">{t("デスクトップ")}</span>
          <span className="block text-xs text-slate-500 dark:text-slate-400">{t("Windows 10 風タスクバー＋スタートメニュー")}</span>
        </button>
        <button
          className={`rounded-xl bg-black/[0.04] dark:bg-white/5 px-3 py-3 text-left ring-2 ${settings.shellMode === "phone" ? "ring-sky-400" : "ring-transparent"}`}
          onClick={() => updateSettings({ shellMode: "phone" })}
        >
          <span className="block"><LucideGlyph name="smartphone" size={24} /></span>
          <span className="mt-1 block text-sm font-medium">{t("スマホモード")}</span>
          <span className="block text-xs text-slate-500 dark:text-slate-400">{t("アイコングリッド＋ドック、アプリは全画面")}</span>
        </button>
      </div>
      <p className="mt-2 text-xs text-slate-500">{t("選択は保存され、次回起動時も同じモードで開きます。スマホモードからもデスクトップに戻せます。画面幅がスマホサイズ（480px以下）のときは、設定によらず自動でスマホ表示になります（スマホ表示の「デスクトップ」ボタンで一時的にPC表示へ切り替えでき、再読み込みするとスマホ表示に戻ります）。")}</p>
    </section>
  );
}

/** macOS Dock section (2026-12-17): the auto-hide switch from the
 *  real "Desktop & Dock" settings pane. Only affects the macOS
 *  theme's Dock; every other theme ignores the flag. */
function DockSection() {
  const settings = useOsSettings();
  const on = settings.dockAutoHide === true;
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("ドック")}</h2>
      <label className="flex items-center justify-between gap-3 rounded-lg bg-black/[0.04] dark:bg-black/20 px-3 py-2">
        <span>
          {t("ドックを自動的に隠す")}
          <span className="block text-xs text-slate-500 dark:text-slate-400">
            {t("macOSテーマのドックが下端に隠れ、ポインタを画面の下端へ持っていくと現れます")}
          </span>
        </span>
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0 accent-emerald-600"
          checked={on}
          onChange={(e) => updateSettings({ dockAutoHide: e.target.checked })}
        />
      </label>
    </section>
  );
}

function AccentPanel() {
  const settings = useOsSettings();
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("テーマ色（アクセント）")}</h2>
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
      <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        <span>{t("現在の色:")}</span>
        <span
          className="inline-block h-3.5 w-3.5 rounded-full ring-1 ring-black/20 dark:ring-white/30"
          style={{ backgroundColor: settings.accent }}
          aria-hidden="true"
        />
        <span className="font-mono">{settings.accent}</span>
      </p>
      <p className="mt-1 text-xs text-slate-500">{t("スタートボタンとアクティブなタスクバーボタンに反映されます。")}</p>
    </section>
  );
}

function InstallPanel() {
  const installState = useInstallState();
  const [installMsg, setInstallMsg] = useState("");
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("アプリとしてインストール")}</h2>
      <div className="rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-3 text-sm">
        {installState === "installed" ? (
          <p>{<I18nText jp={"この端末にインストール済みです（ホーム画面のアイコンから全画面で起動できます）。"} />}</p>
        ) : installState === "available" ? (
          <>
            <p className="mb-2">{t("Web OS をホーム画面に追加すると、アプリのように全画面で起動できます。")}</p>
            <button
              className="rounded bg-sky-600 px-4 py-2 font-medium text-white hover:bg-sky-500"
              onClick={async () => {
                const r = await promptInstall();
                setInstallMsg(r === "accepted" ? t("インストールを開始しました。") : r === "dismissed" ? t("キャンセルされました。") : "");
              }}
            >
              {<I18nText jp={"アプリとしてインストール"} />}</button>
            {installMsg && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{installMsg}</p>}
          </>
        ) : (
          <p className="text-slate-600 dark:text-slate-300">
            {t("このブラウザではまだインストール提案が来ていません。Chrome のメニュー（⋮）→「アプリをインストール」／「ホーム画面に追加」からも追加できます（少し使っていると提案が出ます）。")}</p>
        )}
      </div>
    </section>
  );
}

function StoragePanel() {
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("ストレージ")}</h2>
      <div className="rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-3 text-sm">
        <StorageBody />
      </div>
      <div className="mt-3 rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-3 text-sm">
        <StorageBreakdownBody />
      </div>
    </section>
  );
}

function OfflinePanel() {
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("オフラインで使うための保存")}</h2>
      <div className="rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-3 text-sm">
        <OfflineBody />
      </div>
    </section>
  );
}

/**
 * Web Push notifications toggle (2026-12-13): reflects the live
 * subscription state from lib/push. ON runs the enable flow
 * (browser permission → subscription → relay registration);
 * OFF unsubscribes. When the browser has blocked notifications
 * ("denied") the toggle is disabled with an explanation — only
 * the user can undo that, in the browser's own site settings.
 * Browsers without Push support show a note instead of a toggle.
 */
function PushNotificationPanel() {
  const settings = useOsSettings();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [popupBlocked, setPopupBlocked] = useState(false);

  useEffect(() => {
    let alive = true;
    const refresh = () => {
      void getPushState().then((s) => {
        if (alive) setState(s);
      });
    };
    refresh();
    // Registration repair (2026-12-15): permission granted but
    // the relay registration missing (grant made in the
    // browser's own settings, or the original POST failed
    // silently) heals when this panel is opened — sync first,
    // then re-read the state so the toggle and the note below
    // reflect the outcome, including a recorded failure reason.
    void syncPushRegistration().then(() => {
      if (alive) refresh();
    });
    window.addEventListener(PUSH_CHANGED_EVENT, refresh);
    return () => {
      alive = false;
      window.removeEventListener(PUSH_CHANGED_EVENT, refresh);
    };
  }, []);

  const supported = pushSupported();
  // Embedded frame (Google Apps Script ?shell=1 / /exec, 2026-12-30):
  // the iframe cannot show the browser's permission prompt, so the
  // panel points to the top-level page instead (?notify=1, opened as a
  // small popup window on PC; same-tab link fallback when blocked).
  const embedded = pushInEmbeddedFrame();
  const lastPushError = getLastPushError();
  const on = state === "subscribed";
  const toggle = async (next: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      setState(next ? await enablePush() : await disablePush());
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("通知")}</h2>
      <label className="flex items-center justify-between rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-2 text-sm">
        {t("Web OS からのお知らせ通知")}
        <input
          type="checkbox"
          className="h-5 w-5 accent-sky-600"
          checked={on}
          disabled={!supported || state === null || state === "denied" || busy}
          onChange={(e) => void toggle(e.target.checked)}
        />
      </label>
      <p className="mt-2 text-xs leading-relaxed text-slate-500">
        {embedded
          ? t("この画面（Google Apps Script の埋め込み）では通知を許可できません。別タブで開いて「通知を ON にする」を押すと許可できます。")
          : !supported
            ? t("このブラウザは通知に対応していないため、通知は届きません。")
            : state === "denied"
              ? t("ブラウザの設定で通知がブロックされています。許可するにはブラウザのサイト設定から変更してください。")
              : state === "subscribed"
                ? t("オン：新しい機能や大切なお知らせをブラウザの通知でお届けします。")
                : state === "granted"
                  ? t("ブラウザの許可はされていますが、購読の登録が完了していません。この画面を開いている間に自動で復旧を試みます。")
                  : t("オフ：通知は届きません。オンにするとブラウザの許可ダイアログが表示されます。")}
      </p>
      {embedded && (
        <>
          <button
            onClick={() => {
              const win = openPushNotifyPopup();
              if (!win) setPopupBlocked(true);
            }}
            className="mt-2 rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white"
          >
            {t("別タブで開いて通知を許可する")}
          </button>
          {popupBlocked && (
            <a
              href={pushNotifyTabUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 block text-sm font-semibold text-sky-600 underline dark:text-sky-300"
            >
              {t("ポップアップがブロックされました。タップして別タブで開く")}
            </a>
          )}
        </>
      )}
      {supported && state !== null && state !== "denied" && lastPushError && (
        <p className="mt-1 text-xs leading-relaxed text-red-600 dark:text-red-300">
          {t("サーバーへの登録に失敗しました（{reason}）。通信環境のよいところで開き直すと自動で再試行します。", {
            reason:
              lastPushError.stage === "relay"
                ? t("サーバー応答 {detail}", { detail: lastPushError.detail })
                : t("購読処理 {detail}", { detail: lastPushError.detail }),
          })}
        </p>
      )}
      <label className="mt-3 flex items-center justify-between rounded-lg bg-black/[0.04] px-3 py-2 text-sm dark:bg-white/5">
        {t("案内ポップアップを表示しない")}
        <input
          type="checkbox"
          className="h-5 w-5 accent-sky-600"
          checked={!!settings.hidePopups}
          onChange={(e) => updateSettings({ hidePopups: e.target.checked })}
        />
      </label>
      <p className="mt-2 text-xs leading-relaxed text-slate-500">
        {t("オンにすると、通知の案内・フィードバックのお願い・アプリ評価のお願いなど、案内系のポップアップカードが出なくなります。空き容量の警告など大切な警告は対象外です。")}</p>
      <NotifyCategoryPanel />
    </section>
  );
}

/**
 * Data encryption panel (2026-12-13): the Settings home for the
 * data vault (lib/dataVault + lib/vaultLifecycle). The passphrase
 * is the lock password — enabling with no lock password set also
 * sets it, so there is exactly one credential and one unlock UI.
 */
function DataEncryptionPanel() {
  const { active } = useUsers();
  const [enabled, setEnabled] = useState(() => vaultEnabled());
  const [unlocked, setUnlocked] = useState(() => vaultUnlocked());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmWipe, setConfirmWipe] = useState(false);

  useEffect(
    () =>
      subscribeVault(() => {
        setEnabled(vaultEnabled());
        setUnlocked(vaultUnlocked());
      }),
    [],
  );

  const hasPw = userHasPassword(active.id);
  const inputCls =
    "w-full rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-2 text-sm outline-none ring-1 ring-black/10 dark:ring-white/10 focus:ring-sky-500";
  const btnCls =
    "rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";
  const dangerCls =
    "rounded-lg bg-red-600/80 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";

  const doEnable = async () => {
    if (busy) return;
    if (!hasPw && pw !== pw2) {
      setMsg(t("パスフレーズが一致しません"));
      return;
    }
    if (pw.length < 4) {
      setMsg(t("パスフレーズは4文字以上にしてください"));
      return;
    }
    setBusy(true);
    setMsg("");
    const r = await enableDataEncryption(pw);
    setBusy(false);
    setPw("");
    setPw2("");
    setMsg(
      r.ok
        ? t("データ暗号化を有効にしました")
        : r.error === "bad_password"
          ? t("パスワードが違います")
          : t("有効化に失敗しました"),
    );
  };

  const doUnlock = async () => {
    if (busy || !pw) return;
    setBusy(true);
    setMsg("");
    const ok = await unlockVaultAndMigrate(pw, active.id);
    setBusy(false);
    setPw("");
    setMsg(ok ? t("解除しました") : t("パスフレーズが違います"));
  };

  const doDisable = async () => {
    if (busy) return;
    setBusy(true);
    setMsg("");
    const ok = await disableDataEncryption();
    setBusy(false);
    setMsg(ok ? t("データ暗号化を無効にしました") : t("無効化に失敗しました"));
  };

  const doChangePassphrase = async () => {
    if (busy || !pw || newPw.length < 8) return; // vault passphrase minimum (review #7)
    setBusy(true);
    setMsg("");
    const ok = await vaultChangePassphrase(pw, newPw, active.id);
    if (ok) await setUserPassword(active.id, newPw);
    setBusy(false);
    setPw("");
    setNewPw("");
    setMsg(ok ? t("パスフレーズを変更しました") : t("現在のパスフレーズが違います"));
  };

  const doWipe = async () => {
    if (busy) return;
    setBusy(true);
    await wipeEncryptedData();
    setBusy(false);
    setConfirmWipe(false);
    setMsg(t("暗号化データを消去し、暗号化を初期化しました"));
  };

  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("データ暗号化")}</h2>
      <div className="rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-3 text-sm">
        <p className="leading-relaxed">
          {enabled
            ? unlocked
              ? t("有効（解除中）：ファイルとメモの内容は暗号化されて保存されています。")
              : t("有効（ロック中）：ファイルとメモの内容は暗号化されています。表示するには解除が必要です。")
            : t("無効：ファイルとメモの内容はそのまま保存されています。")}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          {t("パスフレーズはロック画面のパスワードと同じです。忘れると暗号化された内容は復元できません（消去して初期化することだけできます）。")}
        </p>

        {!enabled && (
          <div className="mt-3 space-y-2">
            <input
              type="password"
              className={inputCls}
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              placeholder={hasPw ? t("現在のパスワード") : t("新しいパスフレーズ")}
              autoComplete={hasPw ? "current-password" : "new-password"}
            />
            {!hasPw && (
              <input
                type="password"
                className={inputCls}
                value={pw2}
                onChange={(e) => setPw2(e.target.value)}
                placeholder={t("新しいパスフレーズ（確認）")}
                autoComplete="new-password"
              />
            )}
            {!hasPw && (
              <p className="text-xs text-slate-500">{t("このパスフレーズはロック画面のパスワードとしても設定されます。")}</p>
            )}
            <button type="button" className={btnCls} disabled={busy || !pw} onClick={() => void doEnable()}>
              {t("データ暗号化を有効にする")}
            </button>
          </div>
        )}

        {enabled && !unlocked && (
          <div className="mt-3 space-y-2">
            <input
              type="password"
              className={inputCls}
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              placeholder={t("パスフレーズ")}
              autoComplete="current-password"
            />
            <button type="button" className={btnCls} disabled={busy || !pw} onClick={() => void doUnlock()}>
              {t("解除する")}
            </button>
          </div>
        )}

        {enabled && unlocked && (
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnCls} disabled={busy} onClick={() => vaultLock()}>
                {t("今すぐロックする")}
              </button>
              <button type="button" className={btnCls} disabled={busy} onClick={() => void doDisable()}>
                {t("暗号化を無効にする（平文に戻す）")}
              </button>
            </div>
            <div className="space-y-2">
              <input
                type="password"
                className={inputCls}
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                placeholder={t("現在のパスフレーズ")}
                autoComplete="current-password"
              />
              <input
                type="password"
                className={inputCls}
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                placeholder={t("新しいパスフレーズ")}
                autoComplete="new-password"
              />
              <button
                type="button"
                className={btnCls}
                disabled={busy || !pw || newPw.length < 8}
                onClick={() => void doChangePassphrase()}
              >
                {t("パスフレーズを変更する")}
              </button>
            </div>
          </div>
        )}

        {enabled && (
          <div className="mt-4 border-t border-black/10 dark:border-white/10 pt-3">
            {confirmWipe ? (
              <div className="space-y-2">
                <p className="text-xs leading-relaxed text-red-500">
                  {t("暗号化されたファイルとメモはすべて消去され、復元できません。本当に消去しますか？")}
                </p>
                <div className="flex gap-2">
                  <button type="button" className={dangerCls} disabled={busy} onClick={() => void doWipe()}>
                    {t("消去して初期化する")}
                  </button>
                  <button type="button" className={btnCls} disabled={busy} onClick={() => setConfirmWipe(false)}>
                    {t("やめる")}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="text-xs text-red-500 underline"
                onClick={() => setConfirmWipe(true)}
              >
                {t("パスフレーズを忘れた場合（暗号化データを消去して初期化）")}
              </button>
            )}
          </div>
        )}

        {msg && <p className="mt-2 text-xs text-slate-500">{msg}</p>}
      </div>
    </section>
  );
}

function DisplayPanel() {
  const settings = useOsSettings();
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("表示")}</h2>
      <label className="flex items-center justify-between rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-2 text-sm">
        {t("夜間ライト（画面全体を暖色にする）")}<input
          type="checkbox"
          className="h-5 w-5 accent-sky-600"
          checked={settings.nightLight}
          onChange={(e) => updateSettings({ nightLight: e.target.checked })}
        />
      </label>
      <p className="mt-2 text-xs text-slate-500">{t("起動時は、実際の初期化ステップを表示する起動画面が出ます。固定の再生時間はなく、ステップがすべて終わり次第デスクトップへ移ります（途中で固まった場合は安全のため自動で進みます）。")}</p>
    </section>
  );
}

function AccessibilityPanel() {
  const settings = useOsSettings();
  const scales: { value: number; label: string }[] = [
    { value: 0.9, label: "90%" },
    { value: 1, label: "100%" },
    { value: 1.1, label: "110%" },
    { value: 1.25, label: "125%" },
    { value: 1.5, label: "150%" },
  ];
  const currentScale = typeof settings.fontScale === "number" ? settings.fontScale : 1;
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("アクセシビリティ")}</h2>
      <div className="mb-3">
        <p className="mb-2 text-sm">{t("文字サイズ")}</p>
        <div className="flex flex-wrap gap-2">
          {scales.map((s) => (
            <button
              key={s.value}
              type="button"
              aria-pressed={currentScale === s.value}
              className={`rounded-lg px-3 py-2 text-sm font-medium ring-2 ${currentScale === s.value ? "bg-sky-600 text-white ring-sky-400" : "bg-black/[0.04] dark:bg-white/5 text-slate-700 ring-transparent hover:bg-black/[0.07] dark:hover:bg-black/[0.07] dark:bg-white/10 dark:text-slate-200"}`}
              onClick={() => updateSettings({ fontScale: s.value })}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <label className="mb-2 flex items-center justify-between rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-2 text-sm">
        {t("動きを減らす")}<input
          type="checkbox"
          className="h-5 w-5 accent-sky-600"
          checked={!!settings.reduceMotion}
          onChange={(e) => updateSettings({ reduceMotion: e.target.checked })}
        />
      </label>
      <label className="mb-2 flex items-center justify-between rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-2 text-sm">
        {t("コントラストを高める")}<input
          type="checkbox"
          className="h-5 w-5 accent-sky-600"
          checked={!!settings.highContrast}
          onChange={(e) => updateSettings({ highContrast: e.target.checked })}
        />
      </label>
      <label className="flex items-center justify-between rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-2 text-sm">
        {t("透明度を下げる")}<input
          type="checkbox"
          className="h-5 w-5 accent-sky-600"
          checked={!!settings.reduceTransparency}
          onChange={(e) => updateSettings({ reduceTransparency: e.target.checked })}
        />
      </label>
      <p className="mt-2 text-xs text-slate-500">{t("設定はすぐに画面全体へ反映されます。")}</p>
      <SpeechBlock />
    </section>
  );
}

/**
 * Appearance extras (Wave 7): the manual light / dark colour
 * scheme (system / light / dark — resolved by App.tsx onto
 * <html class="dark">) and the desktop-widgets switch for
 * OsSettings.desktopWidgets, which previously could only be
 * toggled from the desktop context menu / Spotlight.
 */
/**
 * Window look (Wave 12): shadow strength, corner radius,
 * minimize animation, title-bar shake and keyboard snapping.
 * Every control writes an OPTIONAL OsSettings field — leaving a
 * choice on "テーマの既定" deletes the field, so the theme's own
 * values apply exactly as before. The reset button clears all of
 * them at once. Readers (WindowFrame / ShellHotkeys) validate
 * through lib/settings' *Of helpers, so a corrupt stored value
 * falls back to the theme default instead of breaking windows.
 */
function WindowLookBlock() {
  const settings = useOsSettings();
  const shadow = windowShadowOf(settings);
  const radius = windowRadiusOf(settings);
  const anim = minimizeAnimOf(settings);
  const shadowOptions: { value: WindowShadow | null; label: string }[] = [
    { value: null, label: "テーマの既定" },
    { value: "none", label: "なし" },
    { value: "soft", label: "弱め" },
    { value: "standard", label: "標準" },
    { value: "strong", label: "強め" },
  ];
  const animOptions: { value: MinimizeAnim | null; label: string }[] = [
    { value: null, label: "テーマの既定" },
    { value: "none", label: "なし" },
    { value: "fade", label: "ふわっと消える" },
    { value: "scale", label: "小さくなる" },
    { value: "slide", label: "下へすべる" },
  ];
  const pickBtn = (active: boolean) =>
    `rounded-lg px-3 py-2 text-sm font-medium ring-2 ${active ? "bg-sky-600 text-white ring-sky-400" : "bg-black/[0.04] text-slate-700 ring-transparent hover:bg-black/[0.07] dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"}`;
  const anySet =
    shadow !== null || radius !== null || anim !== null ||
    settings.windowShake === false || settings.keyboardSnap === false;
  return (
    <div className="mt-4 rounded-lg bg-black/[0.04] px-3 py-3 text-sm dark:bg-white/5">
      <p className="font-medium">{t("窓の見た目")}</p>
      <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        {t("ウィンドウの影・角の丸み・最小化の動きを、テーマとは別に全体へ効かせます。「テーマの既定」の間は、今までどおりテーマの見た目です。最大化したウィンドウとスマホ表示では角の丸みは効きません。")}
      </p>
      <p className="mb-2 mt-3 text-xs font-semibold text-slate-500 dark:text-slate-400">{t("影の強さ")}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("影の強さ")}>
        {shadowOptions.map((o) => (
          <button
            key={o.label}
            type="button"
            aria-pressed={shadow === o.value}
            className={pickBtn(shadow === o.value)}
            onClick={() =>
              updateSettings({ windowShadow: o.value === null ? undefined : o.value })
            }
          >
            {t(o.label)}
          </button>
        ))}
      </div>
      <label className="mt-3 flex items-center justify-between gap-3">
        <span>{t("角の丸み")}</span>
        <span className="flex items-center gap-2">
          <input
            type="range"
            min={0}
            max={32}
            step={2}
            value={radius ?? 12}
            onChange={(e) => updateSettings({ windowRadius: Number(e.target.value) })}
            className="w-36 accent-sky-600"
            aria-label={t("角の丸み")}
          />
          <span className="w-14 text-right text-xs tabular-nums">
            {radius === null ? t("既定") : `${radius}px`}
          </span>
        </span>
      </label>
      <p className="mb-2 mt-3 text-xs font-semibold text-slate-500 dark:text-slate-400">{t("最小化のアニメーション")}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("最小化のアニメーション")}>
        {animOptions.map((o) => (
          <button
            key={o.label}
            type="button"
            aria-pressed={anim === o.value}
            className={pickBtn(anim === o.value)}
            onClick={() =>
              updateSettings({ minimizeAnim: o.value === null ? undefined : o.value })
            }
          >
            {t(o.label)}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
        {t("「動きを減らす」（アクセシビリティ）がオンのときは、ここで選んでもアニメーションは動きません。")}
      </p>
      <label className="mt-3 flex min-h-11 items-center justify-between rounded-lg bg-white/60 px-3 py-2 dark:bg-white/5">
        {t("タイトルバーを振って他のウィンドウを最小化")}
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0 accent-sky-600"
          checked={windowShakeOf(settings)}
          onChange={(e) => updateSettings({ windowShake: e.target.checked })}
        />
      </label>
      <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        {t("ウィンドウを左右に素早く3回振ると、同じデスクの他のウィンドウが全部最小化されます。もう一度振っても元には戻りません（タスクバーから開き直してください）。")}
      </p>
      <label className="mt-2 flex min-h-11 items-center justify-between rounded-lg bg-white/60 px-3 py-2 dark:bg-white/5">
        {t("キーボードでスナップ（Alt+矢印など）")}
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0 accent-sky-600"
          checked={keyboardSnapOf(settings)}
          onChange={(e) => updateSettings({ keyboardSnap: e.target.checked })}
        />
      </label>
      <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        {t("Alt+矢印で半分、Alt+Q/W/A/Sで四隅、Alt+Enterで最大化、Alt+0でスナップ前に戻します。文字入力中は働きません。")}
      </p>
      {anySet && (
        <button
          type="button"
          className={`${BTN2} mt-3`}
          onClick={() =>
            updateSettings({
              windowShadow: undefined,
              windowRadius: undefined,
              minimizeAnim: undefined,
              windowShake: undefined,
              keyboardSnap: undefined,
            })
          }
        >
          {t("窓の見た目をテーマの既定に戻す")}
        </button>
      )}
    </div>
  );
}

/**
 * Desktop presentation (2026-12-16): square tiles (the default)
 * vs the classic floating icons. The same choice lives in the
 * desktop's right-click menu; this block is the Settings home
 * for it. Tile faces take their colours from the shell theme,
 * so switching themes re-skins the tiles automatically.
 */
function DesktopStyleBlock() {
  const settings = useOsSettings();
  const style = desktopStyleOf(settings);
  const options: { value: DesktopStyle; label: string }[] = [
    { value: "tile", label: "タイル" },
    { value: "icon", label: "アイコン（従来）" },
  ];
  return (
    <div className="mb-3 rounded-lg bg-black/[0.04] px-3 py-3 text-sm dark:bg-white/5">
      <p className="font-medium">{t("デスクトップの表示形式")}</p>
      <div className="mb-2 mt-2 flex flex-wrap gap-2" role="group" aria-label={t("デスクトップの表示形式")}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={style === o.value}
            className={`rounded-lg px-3 py-2 text-sm font-medium ring-2 ${style === o.value ? "bg-sky-600 text-white ring-sky-400" : "bg-black/[0.04] text-slate-700 ring-transparent hover:bg-black/[0.07] dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"}`}
            onClick={() => updateSettings({ desktopStyle: o.value })}
          >
            {t(o.label)}
          </button>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-slate-500">
        {t("「タイル」は、アイコンと名前が四角いタイルの中に入る形式です。タイルの色はテーマに合わせて変わります。「アイコン（従来）」は今までの浮いたアイコン表示です。デスクトップの右クリックメニューからも切り替えられます。")}
      </p>
    </div>
  );
}

function AppearancePanel() {
  const settings = useOsSettings();
  const scheme = colorSchemeOf(settings);
  const options: { value: ColorScheme; label: string }[] = [
    { value: "system", label: "システム" },
    { value: "light", label: "ライト" },
    { value: "dark", label: "ダーク" },
  ];
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("外観モードとスキン")}</h2>
      <OsSkinBlock />
      <h3 className="mb-2 mt-4 text-xs font-semibold text-slate-500 dark:text-slate-400">{t("外観モード（ライト／ダーク）")}</h3>
      <div className="mb-2 flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={scheme === o.value}
            className={`rounded-lg px-3 py-2 text-sm font-medium ring-2 ${scheme === o.value ? "bg-sky-600 text-white ring-sky-400" : "bg-black/[0.04] text-slate-700 ring-transparent hover:bg-black/[0.07] dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"}`}
            onClick={() => updateSettings({ colorScheme: o.value })}
          >
            {t(o.label)}
          </button>
        ))}
      </div>
      <p className="mb-3 text-xs text-slate-500">{t("「システム」はブラウザ／端末の見た目設定に従います。「ライト」「ダーク」を選ぶと、端末の設定に関係なく Web OS 全体の配色が固定されます。")}</p>
      <AppearanceExtrasBlock />
      <DesktopStyleBlock />
      <label className="flex items-center justify-between rounded-lg bg-black/[0.04] px-3 py-2 text-sm dark:bg-white/5">
        {t("デスクトップウィジェット（時計・天気・メモ・状態）")}
        <input
          type="checkbox"
          className="h-5 w-5 accent-sky-600"
          checked={!!settings.desktopWidgets}
          onChange={(e) => updateSettings({ desktopWidgets: e.target.checked })}
        />
      </label>
      <p className="mt-2 text-xs text-slate-500">{t("デスクトップ上に浮かぶウィジェット表示のオン／オフです。位置とメモの内容はウィジェット側に保存されます。")}</p>
      <h3 className="mb-2 mt-4 text-xs font-semibold text-slate-500 dark:text-slate-400">{t("ウィジェットごとの表示")}</h3>
      <div className="flex flex-col gap-2">
        {DESKTOP_WIDGET_DEFS.map((def) => {
          const hidden = (settings.desktopWidgetHidden ?? []).includes(def.id);
          return (
            <label
              key={def.id}
              className="flex items-center justify-between rounded-lg bg-black/[0.04] px-3 py-2 text-sm dark:bg-white/5"
            >
              {t(def.label)}
              <input
                type="checkbox"
                className="h-5 w-5 accent-sky-600"
                checked={!hidden}
                disabled={!settings.desktopWidgets}
                onChange={(e) => {
                  const cur = settings.desktopWidgetHidden ?? [];
                  updateSettings({
                    desktopWidgetHidden: e.target.checked
                      ? cur.filter((x) => x !== def.id)
                      : [...cur, def.id],
                  });
                }}
              />
            </label>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-slate-500">{t("各ウィジェットはカード右上の✕でも消せます。消したウィジェットはここで再表示できます。")}</p>
      <StartPrefsBlock />
      <DesktopHiddenBlock />
      <WindowLookBlock />
    </section>
  );
}

/**
 * Screen lock extras (Wave 7): auto-lock after inactivity. The
 * lock itself is the existing user lock (password / pattern /
 * biometrics from the アカウント page, or the no-password privacy
 * shade) — App.tsx watches the idle time and calls lockNow().
 * This panel only carries the timing choice + a manual lock.
 */
/**
 * Workspace session restore (Wave 8, lib/sessionRestore): the
 * on/off switch for saving the window layout and restoring it on
 * the next desktop mount, plus an erase button for the saved
 * layout. Rendered together with the screen-lock panel below
 * (every Settings page flavour that carries one gets both).
 * Guest sessions never save or restore, whatever this says.
 */
function SessionRestorePanel() {
  const settings = useOsSettings();
  const on = restoreWindowsOf(settings);
  const [cleared, setCleared] = useState(false);
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("ワークスペースの復元")}</h2>
      <div className="rounded-lg bg-black/[0.04] px-3 py-3 text-sm dark:bg-white/5">
        <label className="flex flex-wrap items-center justify-between gap-2">
          <span>{t("再読み込み後に開いていたウィンドウを復元する")}</span>
          <input
            type="checkbox"
            className="h-5 w-5 accent-sky-600"
            checked={on}
            onChange={(e) => updateSettings({ restoreWindows: e.target.checked })}
            aria-label={t("再読み込み後に開いていたウィンドウを復元する")}
          />
        </label>
        <p className="mt-2 text-xs leading-relaxed text-slate-500">
          {t("オンにすると、開いているアプリとウィンドウの位置・大きさが保存され、次にデスクトップを開いたときに復元されます。ゲストモードでは保存も復元もされません。")}
        </p>
        <button
          type="button"
          className={`${BTN2} mt-3`}
          onClick={() => {
            clearSavedWindows();
            setCleared(true);
          }}
        >
          {t("保存済みのウィンドウ配置を消去")}
        </button>
        {cleared && (
          <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">
            {t("保存済みのウィンドウ配置を消去しました")}
          </p>
        )}
      </div>
    </section>
  );
}

/**
 * Startup apps (Wave 9, lib/startupApps): pick the apps that
 * open automatically when the desktop appears. Stored per user
 * (users-namespaced localStorage); guest sessions can neither
 * save nor launch, so the panel is inert there. Rendered with
 * the session-restore panel — the two never duplicate a window:
 * the Desktop skips startup apps that restore (or a deep link)
 * already opened.
 */
function StartupPanel() {
  const guest = isGuestSession();
  const [selected, setSelected] = useState<string[]>(() => loadStartupApps());
  const toggle = (id: string, on: boolean) => {
    if (guest) return;
    const next = on
      ? [...selected.filter((x) => x !== id), id]
      : selected.filter((x) => x !== id);
    setSelected(next);
    saveStartupApps(next);
  };
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("スタートアップ")}</h2>
      <div className="rounded-lg bg-black/[0.04] px-3 py-3 text-sm dark:bg-white/5">
        <p className="mb-2 font-medium">{t("デスクトップ表示時に自動で開くアプリ")}</p>
        <p className="mb-3 text-xs leading-relaxed text-slate-500">
          {t("オンにしたアプリは、ログイン後（ロック解除後）のデスクトップ表示時に少しずつ自動で開きます。ワークスペースの復元で開いたアプリや、リンクで指定されたアプリとは重複して開きません。ゲストモードでは保存も起動もされません。")}
        </p>
        {guest ? (
          <p className="text-xs text-slate-500">{t("ゲストモードではスタートアップは使えません")}</p>
        ) : (
          <div className="grid max-h-64 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
            {APPS.map((app) => (
              <label
                key={app.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-black/[0.03] px-2.5 py-1.5 dark:bg-white/5"
              >
                <span className="min-w-0 truncate">
                  <NamedIcon name={app.icon} size={14} /> 
                  {appTitle(app)}
                </span>
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-sky-600"
                  checked={selected.includes(app.id)}
                  onChange={(e) => toggle(app.id, e.target.checked)}
                  aria-label={appTitle(app)}
                />
              </label>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * ロック画面の小窓の設定 (Wave 11 W11-4): each strip item is
 * individually switchable. The strip never shows todo text —
 * counts only — and this note says so where the user decides.
 */
/**
 * Execution policy (2026-12-18, A-2): the two switches of
 * lib/power — suspend hidden windows (opt-in apps only) and the
 * low-battery power saver. The per-window state is visible in
 * the task manager.
 */
function PowerPolicyPanel() {
  const pol = usePowerPolicy();
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("実行ポリシー")}</h2>
      <div className="rounded-lg bg-black/[0.04] px-3 py-3 text-sm dark:bg-white/5">
        <label className="flex flex-wrap items-center justify-between gap-2">
          <span>{t("見えていないウィンドウを休止する")}</span>
          <input
            type="checkbox"
            className="h-5 w-5 shrink-0 accent-sky-600"
            checked={pol.suspendHidden}
            onChange={(e) => setPowerPolicy({ suspendHidden: e.target.checked })}
            aria-label={t("見えていないウィンドウを休止する")}
          />
        </label>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          {t("最小化したウィンドウや、別のデスクにあるウィンドウの中身を止めて軽くします。効くのは対応したアプリだけです（ブロック崩し、スネーク、バッテリーの記録など）。Linux・Android・ブラウザなど、止めると意味が無いアプリは常に対象外です。休止の状態はタスクマネージャーで見られます。")}
        </p>
        <label className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span>{t("バッテリー残量が少ないとき省電力にする")}</span>
          <input
            type="checkbox"
            className="h-5 w-5 shrink-0 accent-sky-600"
            checked={pol.batterySaver}
            onChange={(e) => setPowerPolicy({ batterySaver: e.target.checked })}
            aria-label={t("バッテリー残量が少ないとき省電力にする")}
          />
        </label>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          {t("残量が20%以下で充電していないとき、動く壁紙などを止めて消費を抑えます。")}
        </p>
      </div>
    </section>
  );
}

/**
 * Default apps (2026-12-18, B-2): per-kind pins over the
 * built-in file association table (lib/openWith). "自動" clears
 * the pin and falls back to the standard app.
 */
function DefaultAppsPanel() {
  const prefs = useOpenWithPrefs();
  const rows: { kind: VfsFileKind; label: string }[] = [
    { kind: "image", label: "画像" },
    { kind: "markdown", label: "Markdown" },
    { kind: "text", label: "テキスト" },
  ];
  const selectCls =
    "min-h-10 rounded-lg bg-white px-2 py-1.5 text-sm ring-1 ring-slate-300 dark:bg-slate-800 dark:ring-slate-600";
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("既定のアプリ")}</h2>
      <div className="rounded-lg bg-black/[0.04] px-3 py-3 text-sm dark:bg-white/5">
        <p className="text-xs leading-relaxed text-slate-500">
          {t("仮想ファイルでファイルをダブルクリックしたときに開くアプリです。「自動」は標準の対応表を使います。")}
        </p>
        <div className="mt-2 flex flex-col gap-2">
          {rows.map((row) => (
            <label key={row.kind} className="flex flex-wrap items-center justify-between gap-2">
              <span>{t(row.label)}</span>
              <select
                className={selectCls}
                value={prefs[row.kind] ?? ""}
                onChange={(e) =>
                  setOpenWithPref(row.kind, e.target.value || null)
                }
                aria-label={t(row.label)}
              >
                <option value="">{t("自動（標準）")}</option>
                {OPEN_WITH_CANDIDATES[row.kind].map((id) => (
                  <option key={id} value={id}>
                    {appTitle(appById(id))}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * Custom hotkeys (2026-12-18, B-4): user-added bindings stored
 * in lib/hotkeys and executed by components/ShellHotkeys next to
 * the built-ins. Conflicts with a built-in or another custom
 * binding are shown and block the add.
 */
function HotkeysPanel() {
  const bindings = useHotkeys();
  const routines = useRoutines();
  const [capturing, setCapturing] = useState(false);
  const [combo, setCombo] = useState<string | null>(null);
  const [actionType, setActionType] = useState<"app" | "routine">("app");
  const [target, setTarget] = useState("");

  useEffect(() => {
    if (!capturing) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === "Escape") {
        setCapturing(false);
        return;
      }
      const c = comboFromEvent(e);
      if (c) {
        setCombo(c);
        setCapturing(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [capturing]);

  const conflict = combo ? hotkeyConflict(combo, bindings) : null;
  const canAdd = !!combo && !conflict && !!target;
  const btnCls =
    "min-h-10 rounded-lg px-3 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400";
  const selectCls =
    "min-h-10 rounded-lg bg-white px-2 py-1.5 text-sm ring-1 ring-slate-300 dark:bg-slate-800 dark:ring-slate-600";

  const actionLabel = (b: (typeof bindings)[number]): string => {
    const act = b.action;
    return act.type === "app"
      ? appTitle(appById(act.appId))
      : (routines.find((r) => r.id === act.routineId)?.name ?? act.routineId);
  };

  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("ホットキー")}</h2>
      <div className="rounded-lg bg-black/[0.04] px-3 py-3 text-sm dark:bg-white/5">
        <p className="text-xs leading-relaxed text-slate-500">
          {t("キーの組み合わせに、アプリの起動やルーチンの実行を割り当てられます。既定のショートカットはそのまま使えます。文字入力中の欄では割り当てたキーは効きません。")}
        </p>
        {bindings.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1.5">
            {bindings.map((b) => (
              <li
                key={b.id}
                className="flex flex-wrap items-center gap-2 rounded-lg bg-white/70 px-2.5 py-1.5 dark:bg-white/5"
              >
                <span className="rounded bg-slate-700 px-2 py-0.5 text-xs font-semibold text-white">
                  {formatCombo(b.combo)}
                </span>
                <span className="min-w-0 flex-1 truncate">{actionLabel(b)}</span>
                <button
                  type="button"
                  className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-300"
                  onClick={() => removeHotkey(b.id)}
                >
                  {t("削除")}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={`${btnCls} ${capturing ? "bg-amber-500 text-white" : "bg-sky-600 text-white hover:bg-sky-500"}`}
              onClick={() => setCapturing(true)}
            >
              {capturing
                ? t("キーを押してください…")
                : combo
                  ? formatCombo(combo)
                  : t("キーを記録")}
            </button>
            <select
              className={selectCls}
              value={actionType}
              onChange={(e) => {
                setActionType(e.target.value as "app" | "routine");
                setTarget("");
              }}
              aria-label={t("割り当てる動作の種類")}
            >
              <option value="app">{t("アプリを開く")}</option>
              <option value="routine">{t("ルーチンを実行")}</option>
            </select>
            {actionType === "app" ? (
              <select
                className={`${selectCls} min-w-40 flex-1`}
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                aria-label={t("開くアプリ")}
              >
                <option value="">{t("選んでください")}</option>
                {APPS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {appTitle(a)}
                  </option>
                ))}
              </select>
            ) : (
              <select
                className={`${selectCls} min-w-40 flex-1`}
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                aria-label={t("実行するルーチン")}
              >
                <option value="">{t("選んでください")}</option>
                {routines.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              disabled={!canAdd}
              className={`${btnCls} bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-50`}
              onClick={() => {
                if (!combo || !target) return;
                addHotkey({
                  id: newHotkeyId(),
                  combo,
                  action:
                    actionType === "app"
                      ? { type: "app", appId: target }
                      : { type: "routine", routineId: target },
                });
                setCombo(null);
                setTarget("");
              }}
            >
              {t("追加")}
            </button>
          </div>
          {conflict && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-300" role="alert">
              {conflict === "builtin"
                ? t("その組み合わせは既定のショートカットで使われています")
                : t("その組み合わせはすでに割り当てられています")}
            </p>
          )}
          {actionType === "routine" && routines.length === 0 && (
            <p className="text-xs text-slate-500">
              {t("ルーチンがまだありません。ルーチンアプリで作ると、ここから選べます。")}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * Per-app data (2026-12-18, C-2): usage by app, JSON export and
 * delete-to-defaults, built on lib/appDataMap. File bodies in the
 * virtual file system are NOT here (they live in the file
 * manager); this panel covers the local key/value data each app
 * keeps. Locked groups (settings / shell state) can be measured
 * and exported but not deleted from here.
 */
function AppDataPanel() {
  const [tick, setTick] = useState(0);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  void tick;
  const usage = appDataUsage();
  const totalKeys = usage.reduce((n, u) => n + u.keys.length, 0);
  const totalBytes = usage.reduce((n, u) => n + u.bytes, 0);
  const labelOf = (gid: string) =>
    gid === OTHER_GROUP_ID
      ? t("その他")
      : t(APP_DATA_GROUPS.find((g) => g.id === gid)?.label ?? gid);
  const descOf = (gid: string) =>
    gid === OTHER_GROUP_ID
      ? t("対応表に無いキーの集まりです")
      : t(APP_DATA_GROUPS.find((g) => g.id === gid)?.desc ?? "");
  const lockedOf = (gid: string) =>
    APP_DATA_GROUPS.find((g) => g.id === gid)?.locked ?? false;

  const doExport = async (gid: string) => {
    const data = exportAppData(gid);
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    await saveDownloadedBlob(blob, `webos-appdata-${gid}.json`, {
      requestPermission: true,
    });
    setNote(t("書き出しました"));
  };
  const doDelete = (gid: string) => {
    const removed = deleteAppData(gid);
    setConfirmId(null);
    setTick((v) => v + 1);
    setNote(
      removed > 0
        ? t("{count}件のキーを削除しました", { count: removed })
        : t("削除できるキーがありませんでした"),
    );
  };

  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("アプリごとのデータ")}</h2>
      <div className="rounded-lg bg-black/[0.04] px-3 py-3 text-sm dark:bg-white/5">
        <p className="text-xs leading-relaxed text-slate-500">
          {t("アプリが端末内に保存しているデータの内訳です。書き出しはJSONファイルとして保存されます。削除すると、そのアプリは初期の状態で起動します（開いているアプリは閉じてから削除するのが確実です）。仮想ファイルの中身はファイルマネージャーで管理します。")}
        </p>
        <p className="mt-2 text-xs text-slate-500">
          {t("合計")} {totalKeys} {t("件")} ・ {formatBytes(totalBytes)}
        </p>
        <div className="mt-2 flex flex-col gap-2">
          {usage.map((u) => (
            <div
              key={u.groupId}
              className="flex flex-wrap items-center gap-2 rounded-lg bg-white/60 px-2 py-2 dark:bg-white/5"
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium">{labelOf(u.groupId)}</p>
                <p className="truncate text-xs text-slate-500">{descOf(u.groupId)}</p>
                <p className="text-xs text-slate-500">
                  {u.keys.length} {t("件")} ・ {formatBytes(u.bytes)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void doExport(u.groupId)}
                className="min-h-10 rounded-full bg-slate-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-slate-500"
              >
                {t("書き出す")}
              </button>
              {!lockedOf(u.groupId) &&
                (confirmId === u.groupId ? (
                  <button
                    type="button"
                    onClick={() => doDelete(u.groupId)}
                    className="min-h-10 rounded-full bg-red-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-red-500"
                  >
                    {t("本当に削除")}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmId(u.groupId)}
                    className="min-h-10 rounded-full bg-red-100 px-3 py-1.5 text-xs font-bold text-red-700 ring-1 ring-red-300 transition hover:bg-red-200 dark:bg-red-950 dark:text-red-300 dark:ring-red-800"
                  >
                    {t("削除")}
                  </button>
                ))}
            </div>
          ))}
          {usage.length === 0 && (
            <p className="text-xs text-slate-500">{t("保存されているデータはまだありません。")}</p>
          )}
        </div>
        {note && <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">{note}</p>}
      </div>
    </section>
  );
}

function LockPeekBlock() {
  const prefs = useLockPeekPrefs();
  const rows: { key: "weekday" | "hint" | "todoCount"; label: string }[] = [
    { key: "weekday", label: "曜日を表示" },
    { key: "hint", label: "今日のヒントを表示" },
    { key: "todoCount", label: "未完了のやることの件数を表示" },
  ];
  return (
    <div className="mt-3 rounded-lg bg-black/[0.04] px-3 py-3 text-sm dark:bg-white/5">
      <p className="font-medium">{t("ロック画面の小窓")}</p>
      <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        {t("解除する前に見える小さな情報です。やることは件数だけを表示し、中身（件名や本文）は出しません。")}
      </p>
      <div className="mt-2 flex flex-col gap-2">
        {rows.map((r) => (
          <label
            key={r.key}
            className="flex min-h-10 items-center justify-between rounded-lg bg-white/60 px-3 py-2 dark:bg-white/5"
          >
            {t(r.label)}
            <input
              type="checkbox"
              className="h-5 w-5 accent-sky-600"
              checked={prefs[r.key]}
              onChange={(e) =>
                saveLockPeekPrefs({ ...prefs, [r.key]: e.target.checked })
              }
            />
          </label>
        ))}
      </div>
    </div>
  );
}

/**
 * お知らせ読み上げの設定 (Wave 11 W11-8): opt-in toggle,
 * rate choice and a test playback. Unsupported browsers get a
 * plain explanation instead of dead controls.
 */
function SpeechBlock() {
  const prefs = useSpeechPrefs();
  const supported = speechSynthesisSupported();
  const rates: { value: number; label: string }[] = [
    { value: 0.75, label: "ゆっくり" },
    { value: 1, label: "標準" },
    { value: 1.25, label: "やや速い" },
    { value: 1.5, label: "速い" },
  ];
  return (
    <div className="mt-4">
      <p className="mb-2 text-sm font-medium">{t("お知らせの読み上げ")}</p>
      {!supported ? (
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {t("このブラウザは読み上げ（音声合成）に対応していないため、読み上げは使えません。通常のお知らせ表示はそのまま使えます。")}
        </p>
      ) : (
        <>
          <label className="mb-2 flex min-h-10 items-center justify-between rounded-lg bg-black/[0.04] px-3 py-2 text-sm dark:bg-white/5">
            {t("新しいお知らせを読み上げる")}
            <input
              type="checkbox"
              className="h-5 w-5 accent-sky-600"
              checked={prefs.enabled}
              onChange={(e) =>
                saveSpeechPrefs({ ...prefs, enabled: e.target.checked })
              }
            />
          </label>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-sm">{t("読み上げ速度")}</span>
            {rates.map((r) => (
              <button
                key={r.value}
                type="button"
                aria-pressed={prefs.rate === r.value}
                className={`min-h-10 rounded-lg px-3 py-2 text-sm font-medium ring-2 ${prefs.rate === r.value ? "bg-sky-600 text-white ring-sky-400" : "bg-black/[0.04] text-slate-700 ring-transparent hover:bg-black/[0.07] dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"}`}
                onClick={() => saveSpeechPrefs({ ...prefs, rate: r.value })}
              >
                {t(r.label)}
              </button>
            ))}
            <button
              type="button"
              className="min-h-10 rounded-lg bg-black/[0.05] px-3 py-2 text-sm font-medium transition hover:bg-black/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:bg-white/10 dark:hover:bg-white/15"
              onClick={() => speakTest(t("これは読み上げのテストです。"))}
            >
              {t("テスト再生")}
            </button>
          </div>
          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {t("読み上げるのは新しく届いたお知らせだけです。同じ内容の繰り返しは読み上げません。")}
          </p>
        </>
      )}
    </div>
  );
}

/**
 * スタートの並べ方 (Wave 11 W11-6): sort order + tile size
 * for the Start surfaces. Search results keep relevance order
 * regardless of this choice.
 */
function StartPrefsBlock() {
  const prefs = useStartPrefs();
  const sorts: { value: StartSort; label: string }[] = [
    { value: "default", label: "標準" },
    { value: "name", label: "名前順" },
    { value: "recent", label: "最近使った順" },
    { value: "frequent", label: "よく使う順" },
  ];
  const tiles: { value: StartTileSize; label: string }[] = [
    { value: "small", label: "小" },
    { value: "normal", label: "標準" },
    { value: "large", label: "大" },
  ];
  const pickCls = (active: boolean) =>
    `min-h-10 rounded-lg px-3 py-2 text-sm font-medium ring-2 ${active ? "bg-sky-600 text-white ring-sky-400" : "bg-black/[0.04] text-slate-700 ring-transparent hover:bg-black/[0.07] dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"}`;
  return (
    <div className="mt-4">
      <h3 className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
        {t("スタートの並べ方")}
      </h3>
      <p className="mb-1 text-sm">{t("並び順")}</p>
      <div className="mb-2 flex flex-wrap gap-2">
        {sorts.map((s) => (
          <button
            key={s.value}
            type="button"
            aria-pressed={prefs.sort === s.value}
            className={pickCls(prefs.sort === s.value)}
            onClick={() => saveStartPrefs({ ...prefs, sort: s.value })}
          >
            {t(s.label)}
          </button>
        ))}
      </div>
      <p className="mb-1 text-sm">{t("タイルの大きさ")}</p>
      <div className="flex flex-wrap gap-2">
        {tiles.map((s) => (
          <button
            key={s.value}
            type="button"
            aria-pressed={prefs.tile === s.value}
            className={pickCls(prefs.tile === s.value)}
            onClick={() => saveStartPrefs({ ...prefs, tile: s.value })}
          >
            {t(s.label)}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        {t("スタートメニューの一覧に適用されます。検索結果の順番は関連度順のままです。")}
      </p>
    </div>
  );
}

/**
 * デスクトップの片付けの戻し導線 (Wave 11 W11-12): shows how
 * many icons are hidden from the desktop and restores them
 * all. Hiding itself happens from the icon / desktop menus.
 */
function DesktopHiddenBlock() {
  const hidden = useHiddenDesktopApps();
  return (
    <div className="mt-4">
      <h3 className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
        {t("デスクトップのアイコン")}
      </h3>
      {hidden.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm">
            {t("{count}件のアイコンをデスクトップから隠しています", {
              count: hidden.length,
            })}
          </p>
          <button
            type="button"
            className="min-h-10 rounded-lg bg-black/[0.05] px-3 py-2 text-sm font-medium transition hover:bg-black/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:bg-white/10 dark:hover:bg-white/15"
            onClick={() => showAllDesktopApps()}
          >
            {t("すべて戻す")}
          </button>
        </div>
      ) : (
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {t("アイコンのメニューから「デスクトップから隠す」を選ぶと、ここに戻すボタンが出ます。隠してもアプリはスタートや検索から開けます。")}
        </p>
      )}
    </div>
  );
}

function ScreenLockPanel() {
  const settings = useOsSettings();
  const minutes = autoLockMinutesOf(settings);
  const choices: { value: number; label: string }[] = [
    { value: 0, label: "ロックしない" },
    { value: 1, label: "1分" },
    { value: 5, label: "5分" },
    { value: 10, label: "10分" },
    { value: 30, label: "30分" },
  ];
  return (
    <>
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("画面ロック")}</h2>
      <div className="rounded-lg bg-black/[0.04] px-3 py-3 text-sm dark:bg-white/5">
        <label className="flex flex-wrap items-center justify-between gap-2">
          <span>{t("操作しない時間が続いたら自動でロック")}</span>
          <select
            className="rounded bg-slate-100 px-2 py-1.5 text-sm text-slate-800 outline-none ring-1 ring-slate-300 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-600"
            value={minutes}
            onChange={(e) => updateSettings({ autoLockMinutes: Number(e.target.value) })}
            aria-label={t("自動ロックまでの時間")}
          >
            {choices.map((c) => (
              <option key={c.value} value={c.value}>{t(c.label)}</option>
            ))}
          </select>
        </label>
        <p className="mt-2 text-xs leading-relaxed text-slate-500">
          {t("ロックの解除には、アカウント設定のパスワード／パターン／生体認証を使います（未設定の場合はタップで戻れるプライバシー画面になります）。PIN の代わりとしてパターンが使えます。")}</p>
        <button type="button" className={`${BTN2} mt-3`} onClick={() => lockNow()}>
          {t("今すぐロックする")}</button>
      </div>
      <LockPeekBlock />
    </section>
    <SessionRestorePanel />
    <StartupPanel />
    <PowerPolicyPanel />
    </>
  );
}

/** Browser history key — mirrors BrowserMain's HISTORY_STORAGE_KEY
 *  ("webos.browserHistory"). Read/written through plain
 *  localStorage exactly like the browser app does, so clearing
 *  here is the same store the browser app reads on next open. */
const BROWSER_HISTORY_KEY = "webos.browserHistory";

function countBrowserHistory(): number {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(BROWSER_HISTORY_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

/**
 * Browser data (Wave 7): bulk-clear the browser app's global
 * visit history from Settings (the browser app also has a clear
 * button inside its own history panel; this is the settings-side
 * entry). Bookmarks / homepage / zoom are separate keys and are
 * NOT touched.
 */
function BrowserDataPanel() {
  const [count, setCount] = useState(() => countBrowserHistory());
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);
  const clear = () => {
    try {
      localStorage.removeItem(BROWSER_HISTORY_KEY);
    } catch {
      /* storage unavailable */
    }
    setCount(0);
    setConfirming(false);
    setDone(true);
  };
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("ブラウザの履歴")}</h2>
      <div className="rounded-lg bg-black/[0.04] px-3 py-3 text-sm dark:bg-white/5">
        <p className="leading-relaxed">
          {t("ブラウザアプリの閲覧履歴は {count} 件保存されています。", { count })}
        </p>
        <p className="mt-1 text-xs text-slate-500">{t("ブックマーク・ホームページ設定・拡大率は消えません。プライベートタブの閲覧はもともと履歴に残りません。")}</p>
        {confirming ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-red-600 dark:text-red-400">{t("履歴をすべて消去しますか？元に戻せません。")}</span>
            <button type="button" className="rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-500" onClick={clear}>
              {t("すべて消去")}</button>
            <button type="button" className={BTN2} onClick={() => setConfirming(false)}>
              {t("やめる")}</button>
          </div>
        ) : (
          <button
            type="button"
            className={`${BTN2} mt-3`}
            disabled={count === 0}
            onClick={() => {
              setDone(false);
              setConfirming(true);
            }}
          >
            {t("閲覧履歴をすべて消去")}</button>
        )}
        {done && <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-300">{t("閲覧履歴を消去しました")}</p>}
      </div>
    </section>
  );
}

/**
 * System diagnostics (Wave 7): live capability checks for the
 * browser features Web OS builds on. Everything is probed from
 * the running environment at render time — nothing is cached or
 * sent anywhere.
 */
function DiagnosticsPanel() {
  const rows: { label: string; ok: boolean; note: string }[] = [
    {
      label: "SharedArrayBuffer",
      ok: typeof SharedArrayBuffer !== "undefined",
      note: t("高速な共有メモリ（Linux / エミュレータ系で使用）"),
    },
    {
      label: t("クロスオリジン分離（crossOriginIsolated）"),
      ok: typeof window !== "undefined" && window.crossOriginIsolated === true,
      note: t("SharedArrayBuffer の前提条件"),
    },
    {
      label: "OPFS（Origin Private File System）",
      ok: typeof navigator !== "undefined" && !!navigator.storage && "getDirectory" in navigator.storage,
      note: t("アプリ用の高速な端末内ファイル保存"),
    },
    {
      label: "WebGPU",
      ok: typeof navigator !== "undefined" && "gpu" in navigator,
      note: t("GPU を使う描画・AI 処理"),
    },
    {
      label: t("Push 通知"),
      ok: typeof window !== "undefined" && "PushManager" in window && "serviceWorker" in navigator,
      note: t("Web OS からのお知らせ通知の前提条件"),
    },
    {
      label: "Service Worker",
      ok: typeof navigator !== "undefined" && "serviceWorker" in navigator,
      note: t("オフライン保存・自動更新の前提条件"),
    },
    {
      label: t("生体認証（WebAuthn）"),
      ok: typeof window !== "undefined" && "PublicKeyCredential" in window,
      note: t("ロック解除の生体認証の前提条件"),
    },
    {
      label: t("通知の許可状態"),
      ok: typeof Notification !== "undefined" && Notification.permission === "granted",
      note:
        typeof Notification === "undefined"
          ? t("このブラウザは通知に対応していません")
          : Notification.permission === "granted"
            ? t("許可されています")
            : Notification.permission === "denied"
              ? t("ブロックされています（ブラウザのサイト設定で変更できます）")
              : t("まだ許可されていません"),
    },
  ];
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("システム診断")}</h2>
      <div className="overflow-hidden rounded-lg ring-1 ring-black/10 dark:ring-white/10">
        {rows.map((r, i) => (
          <div
            key={r.label}
            className={`flex flex-wrap items-center gap-2 px-3 py-2 text-sm ${i % 2 === 0 ? "bg-black/[0.04] dark:bg-white/5" : ""}`}
          >
            <span className="min-w-0 flex-1">
              <span className="font-medium">{r.label}</span>
              <span className="block text-xs text-slate-500">{r.note}</span>
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-semibold ${r.ok ? "bg-emerald-600/15 text-emerald-700 dark:text-emerald-300" : "bg-slate-500/15 text-slate-600 dark:text-slate-300"}`}
            >
              {r.ok ? t("対応") : t("非対応")}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500">{t("この端末・ブラウザで今測った結果です。対応状況はブラウザの種類や設定で変わります。")}</p>
    </section>
  );
}

function ClockPanel() {
  const settings = useOsSettings();
  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("時計")}</h2>
      <label className="mb-2 flex items-center justify-between rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-2 text-sm">
        {t("24時間表示")}<input
          type="checkbox"
          className="h-5 w-5 accent-sky-600"
          checked={settings.clock24h}
          onChange={(e) => updateSettings({ clock24h: e.target.checked })}
        />
      </label>
      <label className="flex items-center justify-between rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-2 text-sm">
        {t("秒を表示")}<input
          type="checkbox"
          className="h-5 w-5 accent-sky-600"
          checked={settings.showSeconds}
          onChange={(e) => updateSettings({ showSeconds: e.target.checked })}
        />
      </label>
      <p className="mt-3 text-xs text-slate-500">{t("設定は localStorage に保存され、デスクトップ全体に即反映されます。")}</p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Per-OS page composition. Labels and grouping follow each real     */
/* OS's settings app; bodies are the working panels above.           */
/* ------------------------------------------------------------------ */

interface SettingsPageDef {
  id: string;
  label: string;
  glyph: string;
  /** Icon chip colour (Apple / Android style lists). */
  color: string;
  body: ReactNode;
}

/**
 * Per-page search keywords (Wave 7): the in-settings search used
 * to match only the untranslated Japanese label, so it found
 * nothing in other languages and nothing by content. Matching now
 * runs against the DISPLAYED label (t(label)) plus these content
 * keywords — both raw and translated — so "暗号化", "wallpaper"
 * or "notification" find the page that actually carries them.
 * Keyed by page id; ids repeat across layouts with the same
 * content family, so one entry serves every layout.
 *
 * Item names (2026-12-16, external review #4): the keywords also
 * carry the names of the individual settings ITEMS on each page
 * (表示形式, 24時間表示, 窓の見た目…), not just topic words —
 * searching the exact name of a setting used to find nothing
 * because no page keyword contained it. When a panel gains a
 * new named item, add its name to every page id that hosts the
 * panel.
 */
const PAGE_KEYWORDS: Record<string, string> = {
  system: "ストレージ 暗号化 通知 バックアップ 診断 起動 設定ツール ポップアップ Chromebook インポート エクスポート 環境 共有 招待 シェア 特典",
  personal: "壁紙 テーマ色 アクセント デザイン レイアウト ウィジェット ライト ダーク カラースキーム 外観 アイコン カスタムアイコン 表示形式 デスクトップの表示形式 タイル アイコンサイズ 外観モード ウィジェットごとの表示 窓の見た目 影 角丸 最小化 シェルモード スキン ガラス 半透明 効果音 サウンド ツアー ガイド",
  apps: "インストール オフライン 保存 アプリ",
  accounts: "ユーザー パスワード パターン 生体認証 アカウント ロック",
  timelang: "言語 時計 24時間 24時間表示 秒 秒を表示 日本語 英語",
  accessibility: "文字サイズ 動き コントラスト 透明度 軽量化 アニメーション ぼかし",
  privacy: "暗号化 データ暗号化 パスフレーズ 画面ロック 自動ロック PIN パターン 履歴 消去 開発者 プライバシー セキュリティ",
  general: "言語 時計 ストレージ 起動 インストール 設定ツール 通知 診断 ポップアップ 24時間表示 秒を表示 環境 共有 招待 シェア 特典",
  appearance: "デザイン テーマ色 アクセント ライト ダーク カラースキーム ウィジェット 外観 アイコン カスタムアイコン 表示形式 デスクトップの表示形式 タイル アイコンサイズ 外観モード ウィジェットごとの表示 窓の見た目 影 角丸 最小化 スキン ガラス 半透明 効果音 サウンド ツアー ガイド",
  wallpaper: "壁紙 画像 背景",
  display: "夜間ライト 表示 明るさ ライト ダーク ウィジェット アイコン カスタムアイコン 表示形式 デスクトップの表示形式 タイル アイコンサイズ 外観モード ウィジェットごとの表示 窓の見た目 影 角丸 最小化 スキン ガラス 半透明 効果音 サウンド", 
  desktopdock: "シェルモード デスクトップ スマホモード ドック",
  account: "ユーザー パスワード パターン 生体認証 アカウント ロック",
  storage: "ストレージ 使用量 オフライン 保存 キャッシュ",
  cbmode: "Chromebookモード プロファイル",
  developer: "開発者モード 診断 エラー フィードバック 評価 ログ コンソール パスフレーズ 解錠",
  security: "ユーザー パスワード パターン 生体認証 暗号化 データ暗号化 画面ロック 自動ロック 履歴 セキュリティ",
  wallpaperstyle: "壁紙 テーマ色 アクセント デザイン ライト ダーク ウィジェット スタイル アイコン カスタムアイコン 表示形式 デスクトップの表示形式 タイル アイコンサイズ 外観モード ウィジェットごとの表示 窓の見た目 影 角丸 最小化 スキン ガラス 半透明 効果音 サウンド",
  region: "言語 地域 日本語 英語",
  datetime: "時計 日付 時刻 24時間 24時間表示 秒 秒を表示",
  users: "ユーザー パスワード パターン 生体認証 アカウント",
  online: "アカウント 連携",
  about: "ストレージ 使用量 このシステムについて",
  device: "時計 表示 夜間ライト ストレージ 24時間表示 秒を表示",
  advanced: "言語 シェルモード 起動 設定ツール 通知 診断 ポップアップ Chromebook インポート エクスポート 詳細",
  home: "シェルモード ホーム画面 スマホモード デスクトップ",
};

function pageMatches(p: SettingsPageDef, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const keywords = PAGE_KEYWORDS[p.id] ?? "";
  const haystack = `${t(p.label)} ${p.label} ${t(keywords)} ${keywords}`.toLowerCase();
  return needle
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

function winPages(): SettingsPageDef[] {
  const pages: SettingsPageDef[] = [
    {
      id: "system", label: "システム", glyph: "monitor", color: "#0078d4",
      body: (<><SetupPanel /><DisplayPanel /><StoragePanel /><SettingsPlusPanel /><SettingsSafetyPanel /><RestorePointsPanel /><DefaultAppsPanel /><HotkeysPanel /><AppDataPanel /><AppUsagePanel /><PushNotificationPanel /><DiagnosticsPanel /><ChromebookModeSection /></>),
    },
    {
      id: "personal", label: "個人用設定", glyph: "palette", color: "#8764b8",
      body: (<><WallpaperPanel /><DesignPanel /><AppearancePanel /><AccentPanel /><CustomIconsPanel /><ShellModePanel /></>),
    },
    {
      id: "apps", label: "アプリ", glyph: "layout-grid", color: "#107c10",
      body: (<><InstallPanel /><OfflinePanel /></>),
    },
    {
      id: "accounts", label: "アカウント", glyph: "users", color: "#005a9e",
      body: (<><UserSection /><AccountSection /><LoginHistoryPanel />
          <KeywalletLinkPanel /></>),
    },
    {
      id: "timelang", label: "時刻と言語", glyph: "languages", color: "#986f0b",
      body: (<><LanguagePanel /><ClockPanel /><ScreenKeyboardPanel /></>),
    },
    {
      id: "accessibility", label: "アクセシビリティ", glyph: "eye", color: "#0078d4",
      body: <AccessibilityPanel />,
    },
  ];
  pages.push({
    id: "privacy", label: "プライバシーとセキュリティ", glyph: "shield-check", color: "#498205",
    body: (<><DataEncryptionPanel /><ScreenLockPanel /><BrowserDataPanel /><DeveloperPanel /><VisitStatsPanel /></>),
  });
  // H-3 (2026-12-31 handson) + 2026-12-31 owner report (「開発者モードが
  // Ubuntu テーマ以外にない」): a dedicated 「開発者」 entry in the sidebar
  // of every theme and every flavor (incl. the public InstaBox/home build).
  // Same body as macPages. The passphrase lock and the relay-verified
  // owner token still gate the content.
  pages.push({
    id: "developer", label: "開発者", glyph: "code", color: "#0078d4",
    body: (<><DeveloperPanel /><VisitStatsPanel /></>),
  });
  return pages;
}

function macPages(): SettingsPageDef[] {
  const pages: SettingsPageDef[] = [
    {
      id: "general", label: "一般", glyph: "cog", color: "#8e8e93",
      body: (<><LanguagePanel /><ClockPanel /><ScreenKeyboardPanel /><SetupPanel /><InstallPanel /><SettingsPlusPanel /><SettingsSafetyPanel /><RestorePointsPanel /><DefaultAppsPanel /><HotkeysPanel /><AppDataPanel /><PushNotificationPanel /><DiagnosticsPanel /></>),
    },
    {
      id: "appearance", label: "外観", glyph: "palette", color: "#5e5ce6",
      body: (<><DesignPanel /><AppearancePanel /><AccentPanel /><CustomIconsPanel /></>),
    },
    {
      id: "wallpaper", label: "壁紙", glyph: "image", color: "#64d2ff",
      body: <WallpaperPanel />,
    },
    {
      id: "display", label: "ディスプレイ", glyph: "monitor", color: "#0a84ff",
      body: <DisplayPanel />,
    },
    {
      id: "desktopdock", label: "デスクトップとドック", glyph: "layout-grid", color: "#bf5af2",
      body: (<><ShellModePanel /><DockSection /></>),
    },
    {
      id: "account", label: "アカウント", glyph: "users", color: "#30d158",
      body: (<><UserSection /><AccountSection /><LoginHistoryPanel />
          <KeywalletLinkPanel /></>),
    },
    {
      id: "storage", label: "ストレージ", glyph: "hard-drive", color: "#98989d",
      body: (<><StoragePanel /><OfflinePanel /><AppUsagePanel /></>),
    },
    {
      id: "cbmode", label: "Chromebookモード", glyph: "app-window", color: "#34a853",
      body: <ChromebookModeSection />,
    },
    {
      id: "privacy", label: "プライバシーとセキュリティ", glyph: "shield-check", color: "#5e5ce6",
      body: (<><DataEncryptionPanel /><ScreenLockPanel /><BrowserDataPanel /></>),
    },
    {
      id: "accessibility", label: "アクセシビリティ", glyph: "eye", color: "#0a84ff",
      body: <AccessibilityPanel />,
    },
  ];
  pages.push({
    id: "developer", label: "開発者", glyph: "code", color: "#ff9f0a",
    body: (<><DeveloperPanel /><VisitStatsPanel /></>),
  });
  return pages;
}

function iosPages(): SettingsPageDef[] {
  const pages: SettingsPageDef[] = [
    {
      id: "account", label: "アカウント", glyph: "users", color: "#30d158",
      body: (<><UserSection /><AccountSection /><LoginHistoryPanel />
          <KeywalletLinkPanel /></>),
    },
    {
      id: "general", label: "一般", glyph: "cog", color: "#8e8e93",
      body: (<><LanguagePanel /><ClockPanel /><StoragePanel /><SetupPanel /><InstallPanel /><OfflinePanel /><SettingsPlusPanel /><SettingsSafetyPanel /><RestorePointsPanel /><DefaultAppsPanel /><HotkeysPanel /><AppDataPanel /><PushNotificationPanel /><DiagnosticsPanel /><ChromebookModeSection /></>),
    },
    {
      id: "display", label: "画面表示と明るさ", glyph: "sun", color: "#0a84ff",
      body: (<><DisplayPanel /><DesignPanel /><AppearancePanel /><AccentPanel /><CustomIconsPanel /></>),
    },
    {
      id: "wallpaper", label: "壁紙", glyph: "image", color: "#64d2ff",
      body: <WallpaperPanel />,
    },
    {
      id: "home", label: "ホーム画面", glyph: "layout-grid", color: "#ff6482",
      body: <ShellModePanel />,
    },
    {
      id: "accessibility", label: "アクセシビリティ", glyph: "eye", color: "#0a84ff",
      body: <AccessibilityPanel />,
    },
  ];
  pages.push({
    id: "privacy", label: "プライバシーとセキュリティ", glyph: "shield-check", color: "#5e5ce6",
    body: (<><DataEncryptionPanel /><ScreenLockPanel /><BrowserDataPanel /><DeveloperPanel /><VisitStatsPanel /></>),
  });
  // 開発者 (2026-12-31): dedicated page in every theme / flavor.
  pages.push({
    id: "developer", label: "開発者", glyph: "code", color: "#ff9f0a",
    body: (<><DeveloperPanel /><VisitStatsPanel /></>),
  });
  return pages;
}

function androidPages(): SettingsPageDef[] {
  const pages: SettingsPageDef[] = [
    {
      id: "account", label: "アカウント", glyph: "users", color: "#1e8e3e",
      body: <AccountSection />,
    },
    {
      id: "security", label: "セキュリティ", glyph: "shield-check", color: "#9334e6",
      body: (<><UserSection /><LoginHistoryPanel />
          <KeywalletLinkPanel /><DataEncryptionPanel /><ScreenLockPanel /><BrowserDataPanel /><DeveloperPanel /><VisitStatsPanel /></>),
    },
    {
      id: "apps", label: "アプリ", glyph: "layout-grid", color: "#e37400",
      body: (<><InstallPanel /><OfflinePanel /></>),
    },
    {
      id: "storage", label: "ストレージ", glyph: "hard-drive", color: "#009688",
      body: (<><StoragePanel /><AppUsagePanel /></>),
    },
    {
      id: "wallpaperstyle", label: "壁紙とスタイル", glyph: "palette", color: "#d81b60",
      body: (<><WallpaperPanel /><DesignPanel /><AppearancePanel /><AccentPanel /><CustomIconsPanel /></>),
    },
    {
      id: "display", label: "ディスプレイ", glyph: "sun", color: "#f9ab00",
      body: <DisplayPanel />,
    },
    {
      id: "system", label: "システム", glyph: "cog", color: "#5f6368",
      body: (<><LanguagePanel /><ClockPanel /><ShellModePanel /><SetupPanel /><SettingsPlusPanel /><SettingsSafetyPanel /><RestorePointsPanel /><DefaultAppsPanel /><HotkeysPanel /><AppDataPanel /><PushNotificationPanel /><DiagnosticsPanel /><ChromebookModeSection /></>),
    },
    {
      id: "accessibility", label: "アクセシビリティ", glyph: "eye", color: "#9334e6",
      body: <AccessibilityPanel />,
    },
  ];
  // 開発者 (2026-12-31): dedicated page in every theme / flavor.
  pages.push({
    id: "developer", label: "開発者", glyph: "code", color: "#9334e6",
    body: (<><DeveloperPanel /><VisitStatsPanel /></>),
  });
  return pages;
}

function ubuntuPages(): SettingsPageDef[] {
  const pages: SettingsPageDef[] = [
    {
      id: "appearance", label: "外観", glyph: "palette", color: "#e95420",
      body: (<><DesignPanel /><AppearancePanel /><AccentPanel /><WallpaperPanel /><CustomIconsPanel /></>),
    },
    {
      id: "display", label: "表示", glyph: "monitor", color: "#77216f",
      body: <DisplayPanel />,
    },
    {
      id: "region", label: "地域と言語", glyph: "languages", color: "#2c6e49",
      body: <LanguagePanel />,
    },
    {
      id: "datetime", label: "日付と時刻", glyph: "clock", color: "#3465a4",
      body: <ClockPanel />,
    },
    {
      id: "users", label: "ユーザー", glyph: "users", color: "#c17d11",
      body: (<><UserSection /><LoginHistoryPanel />
          <KeywalletLinkPanel /></>),
    },
    {
      id: "online", label: "オンラインアカウント", glyph: "globe", color: "#1a7f8e",
      body: <AccountSection />,
    },
    {
      id: "apps", label: "アプリ", glyph: "layout-grid", color: "#555753",
      body: (<><InstallPanel /><OfflinePanel /></>),
    },
    {
      id: "system", label: "システム", glyph: "cog", color: "#888a85",
      body: (<><ShellModePanel /><SetupPanel /><SettingsPlusPanel /><SettingsSafetyPanel /><RestorePointsPanel /><DefaultAppsPanel /><HotkeysPanel /><AppDataPanel /><PushNotificationPanel /><DiagnosticsPanel /><ChromebookModeSection /><DeveloperPanel /><VisitStatsPanel /></>),
    },
    {
      id: "privacy", label: "プライバシー", glyph: "shield-check", color: "#2c6e49",
      body: (<><DataEncryptionPanel /><ScreenLockPanel /><BrowserDataPanel /></>),
    },
    {
      id: "about", label: "このシステムについて", glyph: "info", color: "#5e2750",
      body: (<><StoragePanel /><AppUsagePanel /></>),
    },
    {
      id: "accessibility", label: "アクセシビリティ", glyph: "eye", color: "#77216f",
      body: <AccessibilityPanel />,
    },
  ];
  // 開発者 (2026-12-31): dedicated page in every theme / flavor.
  pages.push({
    id: "developer", label: "開発者", glyph: "code", color: "#e95420",
    body: (<><DeveloperPanel /><VisitStatsPanel /></>),
  });
  return pages;
}

function chromePages(): SettingsPageDef[] {
  const pages: SettingsPageDef[] = [
    {
      id: "personal", label: "個人用設定", glyph: "palette", color: "#1a73e8",
      body: (<><WallpaperPanel /><AccentPanel /><DesignPanel /><AppearancePanel /><CustomIconsPanel /></>),
    },
    {
      id: "device", label: "デバイス", glyph: "monitor", color: "#5f6368",
      body: (<><ClockPanel /><DisplayPanel /><StoragePanel /></>),
    },
    {
      id: "account", label: "アカウント", glyph: "users", color: "#1e8e3e",
      body: (<><UserSection /><AccountSection /><LoginHistoryPanel />
          <KeywalletLinkPanel /></>),
    },
    {
      id: "apps", label: "アプリ", glyph: "layout-grid", color: "#e37400",
      body: (<><InstallPanel /><OfflinePanel /></>),
    },
    {
      id: "advanced", label: "詳細設定", glyph: "cog", color: "#80868b",
      body: (<><LanguagePanel /><ShellModePanel /><SetupPanel /><SettingsPlusPanel /><SettingsSafetyPanel /><RestorePointsPanel /><DefaultAppsPanel /><HotkeysPanel /><AppDataPanel /><PushNotificationPanel /><DiagnosticsPanel /><ChromebookModeSection /><DeveloperPanel /><VisitStatsPanel /></>),
    },
    {
      id: "privacy", label: "プライバシーとセキュリティ", glyph: "shield-check", color: "#9334e6",
      body: (<><DataEncryptionPanel /><ScreenLockPanel /><BrowserDataPanel /></>),
    },
    {
      id: "accessibility", label: "アクセシビリティ", glyph: "eye", color: "#1a73e8",
      body: <AccessibilityPanel />,
    },
  ];
  // 開発者 (2026-12-31): dedicated page in every theme / flavor.
  pages.push({
    id: "developer", label: "開発者", glyph: "code", color: "#80868b",
    body: (<><DeveloperPanel /><VisitStatsPanel /></>),
  });
  return pages;
}

/* ------------------------------------------------------------------ */
/* Per-OS layouts.                                                   */
/* ------------------------------------------------------------------ */

function NavGlyph({ page, size = 15, chip = 24 }: { page: SettingsPageDef; size?: number; chip?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-md"
      style={{ width: chip, height: chip, backgroundColor: page.color }}
    >
      <LucideGlyph name={page.glyph} size={size} color="#ffffff" />
    </span>
  );
}

/** Windows 10 / 11 Settings: profile header + search over a left nav. */
function WinLayout({ pages, win11 }: { pages: SettingsPageDef[]; win11: boolean }) {
  const { active } = useUsers();
  const [pageId, setPageId] = useState(() => takeSettingsPageFor(pages) ?? pages[0].id);
  const [query, setQuery] = useState("");
  const page = pages.find((p) => p.id === pageId) ?? pages[0];
  const shown = pages.filter((p) => pageMatches(p, query));
  return (
    <div className="flex h-full bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <aside className="flex w-64 shrink-0 flex-col gap-3 overflow-y-auto p-3">
        <div className="flex items-center gap-2.5 px-1">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-300 text-xl dark:bg-slate-700"><NamedIcon name={active.icon} size={20} /></span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{active.name}</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">{t("Web OS アカウント")}</span>
          </span>
        </div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("設定の検索")}
          className={`w-full bg-white px-3 py-1.5 text-sm text-slate-800 outline-none ring-1 ring-slate-300 focus:ring-2 focus:ring-sky-500 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-600 ${win11 ? "rounded-md" : "rounded-none"}`}
        />
        <nav className="flex flex-col gap-0.5">
          {shown.map((p) => (
            <button
              key={p.id}
              onClick={() => setPageId(p.id)}
              className={`flex items-center gap-2.5 px-3 py-2 text-left text-[13px] ${
                win11 ? "rounded-md" : "border-l-4"
              } ${
                p.id === page.id
                  ? win11
                    ? "bg-slate-900/10 font-medium dark:bg-white/10"
                    : "border-sky-500 bg-slate-900/5 font-medium dark:bg-white/10"
                  : win11
                    ? "hover:bg-slate-900/5 dark:hover:bg-white/5"
                    : "border-transparent hover:bg-slate-900/5 dark:hover:bg-white/5"
              }`}
            >
              <LucideGlyph name={p.glyph} size={16} className="shrink-0 text-slate-500 dark:text-slate-300" />
              {/* nowrap + the widened sidebar (round 3 #5): the
                  longest label (プライバシーとセキュリティ)
                  used to wrap to two lines while every other
                  item stayed on one. */}
              <span className="whitespace-nowrap">{t(p.label)}</span>
            </button>
          ))}
          {shown.length === 0 && <p className="px-3 py-2 text-sm text-slate-500">{t("見つかりませんでした")}</p>}
        </nav>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto p-6">
        <h1 className="mb-5 text-xl font-semibold">{t(page.label)}</h1>
        <div className="max-w-3xl">{page.body}</div>
      </main>
    </div>
  );
}

/** macOS System Settings: profile card + coloured-chip sidebar. */
function MacLayout({ pages }: { pages: SettingsPageDef[] }) {
  const { active } = useUsers();
  const [pageId, setPageId] = useState(() => takeSettingsPageFor(pages) ?? pages[0].id);
  const [query, setQuery] = useState("");
  const page = pages.find((p) => p.id === pageId) ?? pages[0];
  const shown = pages.filter((p) => pageMatches(p, query));
  return (
    <div className="flex h-full bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <aside className="flex w-64 shrink-0 flex-col gap-1 overflow-y-auto border-r border-black/10 bg-slate-200/60 p-3 dark:border-white/10 dark:bg-slate-800/50">
        <button
          onClick={() => setPageId("account")}
          className="mb-2 flex items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-400 text-xl text-white"><NamedIcon name={active.icon} size={20} /></span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{active.name}</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">{t("Web OS アカウント")}</span>
          </span>
        </button>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("設定の検索")}
          aria-label={t("設定の検索")}
          className="mb-1 w-full rounded-md bg-white px-3 py-1.5 text-sm text-slate-800 outline-none ring-1 ring-slate-300 focus:ring-2 focus:ring-sky-500 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-600"
        />
        {shown.map((p) => (
          <button
            key={p.id}
            onClick={() => setPageId(p.id)}
            className={`flex items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-[13px] ${
              p.id === page.id ? "bg-slate-500/25 font-medium" : "hover:bg-black/5 dark:hover:bg-white/5"
            }`}
          >
            <NavGlyph page={p} chip={22} size={13} />
            <span className="whitespace-nowrap">{t(p.label)}</span>
          </button>
        ))}
        {shown.length === 0 && <p className="px-2 py-2 text-sm text-slate-500">{t("見つかりませんでした")}</p>}
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto p-6">
        <h1 className="mb-5 text-xl font-bold">{t(page.label)}</h1>
        <div className="max-w-3xl">{page.body}</div>
      </main>
    </div>
  );
}

/** GNOME Settings (Ubuntu): dark sidebar, plain rows. */
function UbuntuLayout({ pages }: { pages: SettingsPageDef[] }) {
  const [pageId, setPageId] = useState(() => takeSettingsPageFor(pages) ?? pages[0].id);
  const [query, setQuery] = useState("");
  const page = pages.find((p) => p.id === pageId) ?? pages[0];
  const shown = pages.filter((p) => pageMatches(p, query));
  return (
    <div className="flex h-full bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <aside className="flex w-60 shrink-0 flex-col gap-0.5 overflow-y-auto bg-slate-800 p-2 text-slate-100">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("設定の検索")}
          aria-label={t("設定の検索")}
          className="mb-1 w-full rounded-md bg-slate-700 px-3 py-1.5 text-sm text-slate-100 outline-none ring-1 ring-slate-600 placeholder:text-slate-400 focus:ring-2 focus:ring-sky-500"
        />
        {shown.map((p) => (
          <button
            key={p.id}
            onClick={() => setPageId(p.id)}
            className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] ${
              p.id === page.id ? "bg-white/15 font-medium" : "hover:bg-white/5"
            }`}
          >
            <LucideGlyph name={p.glyph} size={16} className="shrink-0 text-slate-300" />
            <span className="whitespace-nowrap">{t(p.label)}</span>
          </button>
        ))}
        {shown.length === 0 && <p className="px-2.5 py-2 text-sm text-slate-400">{t("見つかりませんでした")}</p>}
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto p-6">
        <h1 className="mb-5 text-center text-lg font-bold">{t(page.label)}</h1>
        <div className="mx-auto max-w-2xl">{page.body}</div>
      </main>
    </div>
  );
}

/** ChromeOS Settings (non-CB fallback): pill nav on the left. */
function ChromeLayout({ pages }: { pages: SettingsPageDef[] }) {
  const [pageId, setPageId] = useState(() => takeSettingsPageFor(pages) ?? pages[0].id);
  const [query, setQuery] = useState("");
  const page = pages.find((p) => p.id === pageId) ?? pages[0];
  const shown = pages.filter((p) => pageMatches(p, query));
  return (
    <div className="flex h-full bg-slate-100 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <aside className="flex w-60 shrink-0 flex-col gap-1 overflow-y-auto p-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("設定の検索")}
          aria-label={t("設定の検索")}
          className="mb-1 w-full rounded-full bg-white px-4 py-2 text-sm text-slate-800 outline-none ring-1 ring-slate-300 focus:ring-2 focus:ring-sky-500 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-600"
        />
        {shown.map((p) => (
          <button
            key={p.id}
            onClick={() => setPageId(p.id)}
            className={`rounded-full px-4 py-2 text-left text-[13px] ${
              p.id === page.id
                ? "bg-sky-200/70 font-medium text-sky-950 dark:bg-sky-900/60 dark:text-sky-100"
                : "hover:bg-black/5 dark:hover:bg-white/5"
            }`}
          >
            <span className="whitespace-nowrap">{t(p.label)}</span>
          </button>
        ))}
        {shown.length === 0 && <p className="px-4 py-2 text-sm text-slate-500">{t("見つかりませんでした")}</p>}
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto p-5">
        <h1 className="mb-4 text-lg font-medium">{t(page.label)}</h1>
        <div className="max-w-3xl">{page.body}</div>
      </main>
    </div>
  );
}

/** iPadOS Settings: two panes — profile card + grouped list / detail. */
function AppleLayout({ pages }: { pages: SettingsPageDef[] }) {
  const { active } = useUsers();
  const [pageId, setPageId] = useState(() => takeSettingsPageFor(pages) ?? "general");
  const page = pages.find((p) => p.id === pageId) ?? pages[0];
  return (
    <div className="flex h-full bg-slate-200/60 text-slate-900 dark:bg-black dark:text-slate-100">
      <aside className="w-72 shrink-0 overflow-y-auto p-4">
        <button
          onClick={() => setPageId("account")}
          className="mb-4 flex w-full items-center gap-3 rounded-2xl bg-white p-3 text-left shadow-sm dark:bg-slate-800"
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-slate-300 text-2xl dark:bg-slate-600"><NamedIcon name={active.icon} size={24} /></span>
          <span className="min-w-0">
            <span className="block truncate font-semibold">{active.name}</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">{t("Web OS アカウント")}</span>
          </span>
        </button>
        <nav className="divide-y divide-black/5 overflow-hidden rounded-2xl bg-white shadow-sm dark:divide-white/5 dark:bg-slate-800">
          {pages
            .filter((p) => p.id !== "account")
            .map((p) => (
              <button
                key={p.id}
                onClick={() => setPageId(p.id)}
                className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm ${
                  p.id === page.id ? "bg-slate-500/15 font-medium" : "hover:bg-black/5 dark:hover:bg-white/5"
                }`}
              >
                <NavGlyph page={p} chip={26} size={15} />
                <span className="min-w-0 flex-1 truncate">{t(p.label)}</span>
                <span className="text-slate-400">›</span>
              </button>
            ))}
        </nav>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto p-6">
        <h1 className="mb-5 text-2xl font-bold">{t(page.label)}</h1>
        <div className="max-w-3xl">{page.body}</div>
      </main>
    </div>
  );
}

/** iOS Settings (iPhone): single-column drill-in, like the real thing. */
function ApplePhoneLayout({ pages }: { pages: SettingsPageDef[] }) {
  const { active } = useUsers();
  const [pageId, setPageId] = useState<string | null>(() => takeSettingsPageFor(pages));
  const page = pages.find((p) => p.id === pageId) ?? null;
  if (!page) {
    return (
      <div className="h-full overflow-y-auto bg-slate-200/60 p-4 text-slate-900 dark:bg-black dark:text-slate-100">
        <h1 className="mb-4 px-1 text-3xl font-bold">{t("設定")}</h1>
        <button
          onClick={() => setPageId("account")}
          className="mb-5 flex w-full items-center gap-3 rounded-2xl bg-white p-3 text-left shadow-sm dark:bg-slate-800"
        >
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-slate-300 text-3xl dark:bg-slate-600"><NamedIcon name={active.icon} size={30} /></span>
          <span className="min-w-0">
            <span className="block truncate text-lg font-medium">{active.name}</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">{t("Web OS アカウント")}</span>
          </span>
        </button>
        <nav className="divide-y divide-black/5 overflow-hidden rounded-2xl bg-white shadow-sm dark:divide-white/5 dark:bg-slate-800">
          {pages
            .filter((p) => p.id !== "account")
            .map((p) => (
              <button
                key={p.id}
                onClick={() => setPageId(p.id)}
                className="flex w-full items-center gap-3 px-3 py-3 text-left text-[15px] hover:bg-black/5 dark:hover:bg-white/5"
              >
                <NavGlyph page={p} chip={28} size={16} />
                <span className="min-w-0 flex-1 truncate">{t(p.label)}</span>
                <span className="text-slate-400">›</span>
              </button>
            ))}
        </nav>
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col bg-slate-200/60 text-slate-900 dark:bg-black dark:text-slate-100">
      <header className="flex shrink-0 items-center gap-1 px-2 py-2.5">
        <button onClick={() => setPageId(null)} className="flex items-center gap-0.5 text-[15px] text-sky-600 dark:text-sky-400">
          <span className="text-xl leading-none">‹</span> {t("設定")}
        </button>
        <span className="mx-auto pr-10 text-[15px] font-semibold">{t(page.label)}</span>
      </header>
      <main className="min-w-0 flex-1 overflow-y-auto px-4 pb-6">
        <div className="mx-auto max-w-2xl">{page.body}</div>
      </main>
    </div>
  );
}

/** Android Settings: colourful circle rows; drill-in on phones,
 *  two-pane on tablets (the real large-screen layout). */
function AndroidLayout({ pages, twoPane }: { pages: SettingsPageDef[]; twoPane: boolean }) {
  const [pageId, setPageId] = useState<string | null>(() => takeSettingsPageFor(pages) ?? (twoPane ? pages[0].id : null));
  const [query, setQuery] = useState("");
  const page = pages.find((p) => p.id === pageId) ?? (twoPane ? pages[0] : null);
  const shown = pages.filter((p) => pageMatches(p, query));
  const list = (
    <div className="flex flex-col gap-1 p-3">
      <div className="mb-2 flex items-center gap-2 rounded-full bg-slate-200 px-4 py-2.5 dark:bg-slate-700">
        <LucideGlyph name="search" size={16} className="text-slate-500 dark:text-slate-300" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("設定を検索")}
          className="w-full bg-transparent text-sm outline-none placeholder:text-slate-500 dark:placeholder:text-slate-400"
        />
      </div>
      {shown.map((p) => (
        <button
          key={p.id}
          onClick={() => setPageId(p.id)}
          className={`flex items-center gap-3.5 rounded-2xl px-2.5 py-2.5 text-left ${
            page && p.id === page.id && twoPane ? "bg-slate-900/10 dark:bg-white/10" : "hover:bg-black/5 dark:hover:bg-white/5"
          }`}
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ backgroundColor: p.color }}>
            <LucideGlyph name={p.glyph} size={19} color="#ffffff" />
          </span>
          <span className="min-w-0 flex-1 truncate text-[15px]">{t(p.label)}</span>
          {!twoPane && <span className="text-slate-400">›</span>}
        </button>
      ))}
      {shown.length === 0 && <p className="px-3 py-2 text-sm text-slate-500">{t("見つかりませんでした")}</p>}
    </div>
  );
  if (twoPane) {
    return (
      <div className="flex h-full bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
        <aside className="w-80 shrink-0 overflow-y-auto border-r border-black/5 dark:border-white/5">{list}</aside>
        <main className="min-w-0 flex-1 overflow-y-auto p-6">
          {page && (
            <>
              <h1 className="mb-5 text-xl font-medium">{t(page.label)}</h1>
              <div className="max-w-3xl">{page.body}</div>
            </>
          )}
        </main>
      </div>
    );
  }
  if (!page) {
    return (
      <div className="h-full overflow-y-auto bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
        <h1 className="px-5 pb-1 pt-5 text-2xl font-normal">{t("設定")}</h1>
        {list}
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <header className="flex shrink-0 items-center gap-2 px-3 py-3">
        <button onClick={() => setPageId(null)} aria-label={t("戻る")} className="grid h-9 w-9 place-items-center rounded-full text-xl hover:bg-black/5 dark:hover:bg-white/10">
          <LucideGlyph name="chevron-left" size={20} />
        </button>
        <span className="text-lg">{t(page.label)}</span>
      </header>
      <main className="min-w-0 flex-1 overflow-y-auto px-4 pb-6">
        <div className="mx-auto max-w-2xl">{page.body}</div>
      </main>
    </div>
  );
}

/**
 * Phone layout (M-1, 2026-12-31 handson): at phone width (≤480px the
 * shared useIsMobile breakpoint) every desktop-style two-pane layout
 * collapses — the 256px sidebar left the body column 134px wide on a
 * 390px screen, wrapping headings one character per line. This layout
 * is a single column for every OS theme: a category strip that scrolls
 * horizontally on top, the page body at full width below, and a
 * 「カテゴリ一覧」 list (with the settings search) to switch pages.
 */
function PhoneSettingsLayout({ pages }: { pages: SettingsPageDef[] }) {
  const [pageId, setPageId] = useState(() => takeSettingsPageFor(pages) ?? pages[0].id);
  const [showList, setShowList] = useState(false);
  const [query, setQuery] = useState("");
  const page = pages.find((p) => p.id === pageId) ?? pages[0];
  const shown = pages.filter((p) => pageMatches(p, query));
  if (showList) {
    return (
      <div className="flex h-full min-w-0 flex-col bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
        <header className="flex shrink-0 items-center gap-2 px-3 pb-1 pt-3">
          <button
            type="button"
            onClick={() => setShowList(false)}
            className="flex h-9 items-center gap-0.5 rounded-lg px-2 text-sm font-medium text-sky-600 hover:bg-black/5 dark:text-sky-400 dark:hover:bg-white/10"
          >
            <span className="text-xl leading-none">‹</span> {t("戻る")}
          </button>
          <h1 className="text-lg font-semibold">{t("設定")}</h1>
        </header>
        <div className="shrink-0 px-3 pb-2 pt-1">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("設定の検索")}
            aria-label={t("設定の検索")}
            className="w-full rounded-lg bg-white px-3 py-2 text-sm text-slate-800 outline-none ring-1 ring-slate-300 focus:ring-2 focus:ring-sky-500 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-600"
          />
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          {shown.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => { setPageId(p.id); setShowList(false); }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-left text-sm ${
                p.id === page.id ? "bg-slate-900/10 font-medium dark:bg-white/10" : "hover:bg-black/5 dark:hover:bg-white/5"
              }`}
            >
              <NavGlyph page={p} chip={26} size={15} />
              <span className="min-w-0 flex-1 truncate">{t(p.label)}</span>
              <span className="text-slate-400">›</span>
            </button>
          ))}
          {shown.length === 0 && <p className="px-3 py-2 text-sm text-slate-500">{t("見つかりませんでした")}</p>}
        </nav>
      </div>
    );
  }
  return (
    <div className="flex h-full min-w-0 flex-col bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <div className="flex shrink-0 items-center gap-2 border-b border-black/10 px-2 py-1.5 dark:border-white/10">
        <button
          type="button"
          onClick={() => setShowList(true)}
          aria-label={t("カテゴリ一覧")}
          className="flex h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-medium text-sky-600 hover:bg-black/5 dark:text-sky-400 dark:hover:bg-white/10"
        >
          <LucideGlyph name="chevron-left" size={16} />
          <span className="whitespace-nowrap">{t("カテゴリ一覧")}</span>
        </button>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{t(page.label)}</span>
      </div>
      <div className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-black/5 px-2 py-1.5 dark:border-white/5" role="tablist" aria-label={t("設定のカテゴリ")}>
        {pages.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={p.id === page.id}
            onClick={() => setPageId(p.id)}
            className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs ${
              p.id === page.id
                ? "bg-sky-600 font-semibold text-white"
                : "bg-black/5 text-slate-700 hover:bg-black/10 dark:bg-white/10 dark:text-slate-200"
            }`}
          >
            {t(p.label)}
          </button>
        ))}
      </div>
      <main className="min-h-0 w-full min-w-0 flex-1 overflow-y-auto overflow-x-hidden p-3">
        <h1 className="mb-3 text-lg font-semibold">{t(page.label)}</h1>
        <div className="w-full min-w-0 max-w-full">{page.body}</div>
      </main>
    </div>
  );
}

export default function SettingsApp() {
  const settings = useOsSettings();
  const theme = shellThemeOf(settings);
  const isMobile = useIsMobile();
  const mobilePages =
    theme === "macos" ? macPages()
      : theme === "ubuntu" ? ubuntuPages()
        : theme === "chromeos" ? chromePages()
          : theme === "ios" || theme === "iphone" ? iosPages()
            : theme === "android" || theme === "androidtab" ? androidPages()
              : winPages();
  const layout = isMobile ? (
    <PhoneSettingsLayout pages={mobilePages} />
  ) : (() => {
    switch (theme) {
      case "win10":
        return <WinLayout pages={winPages()} win11={false} />;
      case "win11":
        return <WinLayout pages={winPages()} win11 />;
      case "macos":
        return <MacLayout pages={macPages()} />;
      case "ubuntu":
        return <UbuntuLayout pages={ubuntuPages()} />;
      case "chromeos":
        return <ChromeLayout pages={chromePages()} />;
      case "ios":
        return <AppleLayout pages={iosPages()} />;
      case "iphone":
        return <ApplePhoneLayout pages={iosPages()} />;
      case "android":
        return <AndroidLayout pages={androidPages()} twoPane={false} />;
      case "androidtab":
        return <AndroidLayout pages={androidPages()} twoPane />;
      default:
        return <WinLayout pages={winPages()} win11={false} />;
    }
  })();
  // Wave 10 A5: the post-import restore banner sits at the very
  // top of the settings window, above whichever layout is active.
  return (
    <div className="flex h-full flex-col">
      <SettingsImportBanner />
      <div className="min-h-0 flex-1">{layout}</div>
    </div>
  );
}
