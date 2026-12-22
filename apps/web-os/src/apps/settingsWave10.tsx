import { useMemo, useState } from "react";
import { APPS, appById, appTitle } from "./registry";
import { APP_PACK } from "./packMap";
import { DYNAMIC_APPS } from "./appVersions";
import {
  getSettings,
  setShellTheme,
  shellThemeOf,
  updateSettings,
  type OsSettings,
} from "../lib/settings";
import { setLang, t, type Lang } from "../lib/i18n";
import {
  clearLoginHistory,
  gapLabel,
  loginMethodLabel,
  useLoginHistory,
} from "../lib/loginHistory";
import {
  answerNotifyFirstRun,
  setNotifyAppEnabled,
  updateNotifyPrefs,
  useNotifyAppPrefs,
  useNotifyPrefs,
  type NotifyCategory,
} from "../lib/notifyPrefs";
import {
  notificationSourceId,
  useNotifications,
} from "../lib/notify";
import { useRecents } from "../lib/recents";
import {
  clearJustImported,
  clearSettingsSnapshot,
  loadSettingsSnapshot,
  useJustImported,
  useOfflineManual,
  useSettingsSnapshot,
  setOfflineManual,
} from "../lib/settingsSafety";
import { useInstalledApps } from "../lib/installedApps";
import { useOfflineReady } from "../lib/offlineReady";
import { latestManifest } from "../lib/appUpdates";
import { warmAppCode } from "../lib/installFlow";
import { evictCacheFiles } from "../lib/bgDownload";
import { useWindowManager } from "../wm/WindowManager";
import { NamedIcon } from "../components/AppIcon";
import {
  MAX_RESTORE_POINTS,
  applyRestorePoint,
  createRestorePoint,
  deleteRestorePoint,
  getRestorePoint,
  useRestorePoints,
} from "../lib/restorePoints";
import {
  diffRestorePoints,
  exportRestorePoint,
  setBackupScheduleEnabled,
  useBackupSchedule,
  type RestorePointDiff,
} from "../lib/backupSchedule";
import { isGuestSession } from "../lib/users";
import {
  MAX_LEARNED_WORDS,
  clearLearnedWords,
  saveScreenKeyboardPrefs,
  useLearnedWords,
  useScreenKeyboardPrefs,
} from "../lib/screenKeyboard";

/**
 * Wave 10 settings panels (A2 / A3 / A4 / A5), kept in their own
 * module so SettingsApp only gains composition lines. Styling
 * follows the existing panels (section + h2 + checkbox rows).
 */

const sectionCls = "mb-6";
const h2Cls = "mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300";
const rowCls =
  "flex items-center justify-between rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-2 text-sm";
const noteCls = "mt-2 text-xs leading-relaxed text-slate-500";
const btn2Cls =
  "rounded-full bg-black/[0.07] dark:bg-white/10 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 hover:bg-black/10 dark:hover:bg-white/20";
const btnCls =
  "rounded-full bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500";

/* ---------------- A2: アカウントの足あと ---------------- */

export function LoginHistoryPanel() {
  const entries = useLoginHistory();
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? entries : entries.slice(0, 7);
  const rest = entries.length - shown.length;
  const fmt = (ts: number) =>
    new Date(ts).toLocaleString("ja-JP", {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
    });
  return (
    <section className={sectionCls}>
      <h2 className={h2Cls}>{t("アカウントの足あと")}</h2>
      <div className="space-y-1.5">
        {entries.length === 0 && (
          <p className="rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-2 text-sm text-slate-500">
            {t("まだ記録がありません。次にロックを解除したときから残ります。")}
          </p>
        )}
        {shown.map((e, i) => (
          <div key={`${e.at}-${i}`} className={rowCls}>
            <span>
              {fmt(e.at)}
              <span className="ml-2 text-xs text-slate-500">
                {t(loginMethodLabel(e.method))}／{e.form === "mobile" ? t("モバイル") : t("デスクトップ")}
              </span>
            </span>
            {i === 0 && entries[1] && (
              <span className="text-xs text-slate-500">
                {t("前回から{gap}", { gap: t(gapLabel(entries[1].at, e.at)) })}
              </span>
            )}
          </div>
        ))}
        {rest > 0 && (
          <button type="button" className={btn2Cls} onClick={() => setExpanded(true)}>
            {t("残り{count}件を表示", { count: rest })}
          </button>
        )}
        {expanded && entries.length > 7 && (
          <button type="button" className={btn2Cls} onClick={() => setExpanded(false)}>
            {t("折りたたむ")}
          </button>
        )}
      </div>
      <p className={noteCls}>
        {t("ロック解除が成功した記録です。身に覚えのない日時がないか、ときどき見返せます。失敗した試行はここには残りません。")}
      </p>
      {entries.length > 0 && (
        <button
          type="button"
          className={`${btn2Cls} mt-2`}
          onClick={() => clearLoginHistory()}
        >
          {t("履歴を全て消す")}
        </button>
      )}
    </section>
  );
}

/* ---------------- A3: お知らせの交通整理 ---------------- */

const NOTIFY_ROWS: { key: NotifyCategory; label: string; note: string }[] = [
  { key: "system", label: "システムからの案内", note: "更新・新機能・ストレージなどのお知らせ" },
  { key: "schedule", label: "予定とタイマーの呼び出し", note: "カレンダーやタイマーが知らせる通知" },
  { key: "app", label: "アプリ一般の知らせ", note: "各アプリが出す通知" },
  { key: "toast", label: "その場だけのトースト表示", note: "画面に出る一時表示だけを止めます。通知センターには残ります" },
];

export function NotifyCategoryPanel() {
  const prefs = useNotifyPrefs();
  const appPrefs = useNotifyAppPrefs();
  const notifications = useNotifications();
  const sourceIds = [...new Set(notifications.map((n) => notificationSourceId(n)))];
  return (
    <section className={sectionCls}>
      <h2 className={h2Cls}>{t("お知らせの交通整理")}</h2>
      {!prefs.askedOnce && (
        <div className="mb-3 rounded-xl bg-sky-600/10 p-3 ring-1 ring-sky-500/30">
          <p className="text-sm font-medium">{t("通知はどうしますか？")}</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            {t("まず大まかに決めて、あとから下のスイッチで細かく調整できます。")}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" className={btnCls} onClick={() => answerNotifyFirstRun(true)}>
              {t("まとめて許可")}
            </button>
            <button type="button" className={btn2Cls} onClick={() => answerNotifyFirstRun(false)}>
              {t("まとめて止める")}
            </button>
          </div>
        </div>
      )}
      <div className="space-y-2">
        {NOTIFY_ROWS.map((row) => (
          <div key={row.key}>
            <label className={rowCls}>
              {t(row.label)}
              <input
                type="checkbox"
                className="h-5 w-5 accent-sky-600"
                checked={prefs[row.key]}
                onChange={(e) => updateNotifyPrefs({ [row.key]: e.target.checked })}
              />
            </label>
            <p className="mt-1 px-1 text-[11px] leading-relaxed text-slate-500">{t(row.note)}</p>
          </div>
        ))}
      </div>
      <p className={noteCls}>
        {t("同じ通知が短時間に重なった場合は、自動で1件にまとめて「+N」と表示します。Web Push の購読とは別に効きます。")}
      </p>
      {sourceIds.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-medium">{t("アプリ別の通知")}</p>
          <div className="space-y-2">
            {sourceIds.map((sid) => {
              const sample = notifications.find((n) => notificationSourceId(n) === sid);
              const label = APPS.some((a) => a.id === sid) ? appTitle(appById(sid)) : (sample?.app ?? sid);
              return (
                <label key={sid} className={rowCls}>
                  {label}
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-sky-600"
                    checked={appPrefs[sid] !== false}
                    onChange={(e) => setNotifyAppEnabled(sid, e.target.checked)}
                  />
                </label>
              );
            })}
          </div>
          <p className={noteCls}>
            {t("止めたアプリの新しい通知は届きません。通知センターからも切り替えられます。")}
          </p>
        </div>
      )}
    </section>
  );
}

/* ---------------- A4: アプリの使われ具合 ---------------- */

export function AppUsagePanel() {
  const recents = useRecents();
  const wm = useWindowManager();
  const [order, setOrder] = useState<"count" | "recent">("count");
  const rows = useMemo(() => {
    const list = recents.filter((r) => appById(r.appId));
    return [...list].sort((a, b) =>
      order === "count" ? b.count - a.count || b.last - a.last : b.last - a.last,
    );
  }, [recents, order]);
  const total = recents.reduce((s, r) => s + r.count, 0);
  return (
    <section className={sectionCls}>
      <h2 className={h2Cls}>{t("アプリの使われ具合")}</h2>
      <p className="mb-2 text-xs text-slate-500">
        {t("合計{total}回起動・{kinds}種類のアプリを使っています", {
          total,
          kinds: recents.length,
        })}
      </p>
      <div className="mb-2 flex gap-1.5">
        <button
          type="button"
          className={order === "count" ? btnCls : btn2Cls}
          onClick={() => setOrder("count")}
        >
          {t("回数の多い順")}
        </button>
        <button
          type="button"
          className={order === "recent" ? btnCls : btn2Cls}
          onClick={() => setOrder("recent")}
        >
          {t("最近使った順")}
        </button>
      </div>
      <div className="max-h-64 space-y-1.5 overflow-auto pr-1">
        {rows.length === 0 && (
          <p className="rounded-lg bg-black/[0.04] dark:bg-white/5 px-3 py-2 text-sm text-slate-500">
            {t("まだ記録がありません。")}
          </p>
        )}
        {rows.map((r) => {
          const app = appById(r.appId);
          if (!app) return null;
          return (
            <button
              key={r.appId}
              type="button"
              className={`${rowCls} w-full text-left`}
              onClick={() => wm.openWindow(app.id, appTitle(app), app.icon)}
            >
              <span className="min-w-0 truncate">
                <NamedIcon name={app.icon} size={14} /> {appTitle(app)}
              </span>
              <span className="shrink-0 text-xs text-slate-500">
                {t("{count}回", { count: r.count })}／
                {new Date(r.last).toLocaleDateString("ja-JP")}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/* ---------------- A5: 設定の保険 ---------------- */

/** Apply the stashed pre-import snapshot back. Returns false when
 *  there is nothing readable to restore. Shared by the safety
 *  panel and the post-import banner. */
export function restoreSettingsSnapshot(): boolean {
  const snap = loadSettingsSnapshot();
  if (!snap) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(snap.json);
  } catch {
    return false;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
  const obj = parsed as Record<string, unknown>;
  const { shellTheme, lang, ...rest } = obj;
  updateSettings(rest as Partial<OsSettings>);
  if (typeof lang === "string" && lang !== getSettings().lang) {
    setLang(lang as Lang);
  }
  if (
    typeof shellTheme === "string" &&
    shellTheme !== shellThemeOf(getSettings())
  ) {
    setShellTheme(shellTheme as OsSettings["shellTheme"]);
  }
  clearJustImported();
  return true;
}

export function SettingsSafetyPanel() {
  const snapshot = useSettingsSnapshot();
  const [msg, setMsg] = useState("");
  const { installed } = useInstalledApps();
  const manifest = latestManifest();
  const ready = useOfflineReady(installed, manifest?.buildId ?? null);
  const manual = useOfflineManual();
  const [busyId, setBusyId] = useState<string | null>(null);

  const restore = () => {
    setMsg(
      restoreSettingsSnapshot()
        ? t("取り込む前の設定に戻しました")
        : t("退避した設定を読めませんでした"),
    );
  };

  const packFilesOf = (appId: string): string[] | null => {
    const pack = DYNAMIC_APPS[appId]?.pack ?? APP_PACK[appId];
    if (!pack) return null;
    const rec = manifest?.packs?.[pack];
    if (!rec) return null;
    return [rec.file, ...rec.imports];
  };

  const prepare = async (appId: string) => {
    setBusyId(appId);
    try {
      await warmAppCode(appId);
      setOfflineManual(appId, "on");
      setMsg(t("「{name}」をオフライン準備しました", { name: appTitle(appById(appId) ?? APPS[0]) }));
    } catch {
      setMsg(t("準備できませんでした。通信環境のよいところでお試しください"));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (appId: string) => {
    const files = packFilesOf(appId);
    setBusyId(appId);
    try {
      if (files) await evictCacheFiles(files);
      setOfflineManual(appId, "off");
      setMsg(t("「{name}」のオフライン準備を外しました", { name: appTitle(appById(appId) ?? APPS[0]) }));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className={sectionCls}>
      <h2 className={h2Cls}>{t("設定の保険")}</h2>
      <div className="rounded-xl bg-black/[0.04] dark:bg-white/5 p-3">
        <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
          {t("設定の取り込み前の退避")}
        </h3>
        {snapshot ? (
          <>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              {t("{date} 時点の設定を退避しています。対象は設定だけで、アプリのデータやファイルは含まれません。", {
                date: new Date(snapshot.at).toLocaleString("ja-JP"),
              })}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button type="button" className={btnCls} onClick={restore}>
                {t("取り込む前に戻す")}
              </button>
              <button
                type="button"
                className={btn2Cls}
                onClick={() => {
                  clearSettingsSnapshot();
                  setMsg(t("退避を消しました"));
                }}
              >
                {t("退避を消す")}
              </button>
            </div>
          </>
        ) : (
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
            {t("設定を読み込む（インポート）ときに、その直前の設定が自動で退避されます（最新の1件だけ）。")}
          </p>
        )}
        {msg && <p className="mt-2 text-[11px] text-emerald-600 dark:text-emerald-300">{msg}</p>}
      </div>

      <div className="mt-3 rounded-xl bg-black/[0.04] dark:bg-white/5 p-3">
        <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
          {t("オフライン準備の手動指定")}
        </h3>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
          {t("アプリごとに、オフラインで開けるよう準備するか手で決められます。手動指定は自動判定より優先されます。")}
        </p>
        <div className="mt-2 max-h-56 space-y-1.5 overflow-auto pr-1">
          {installed.length === 0 && (
            <p className="text-[11px] text-slate-500">{t("インストール済みのアプリがありません。")}</p>
          )}
          {installed.map((id) => {
            const app = appById(id);
            if (!app) return null;
            const isShell = !DYNAMIC_APPS[id] && !APP_PACK[id];
            const manualState = manual[id];
            const effective = manualState
              ? manualState === "on"
              : ready.has(id);
            return (
              <div key={id} className={rowCls}>
                <span className="min-w-0 truncate">
                  <NamedIcon name={app.icon} size={14} /> {appTitle(app)}
                  <span className="ml-2 text-[11px] text-slate-500">
                    {isShell
                      ? t("OS同梱（常時準備済み）")
                      : effective
                        ? t("準備済み")
                        : t("未準備")}
                    {manualState ? t("（手動）") : ""}
                  </span>
                </span>
                {!isShell && (
                  <span className="flex shrink-0 gap-1.5">
                    {effective ? (
                      <button
                        type="button"
                        className={btn2Cls}
                        disabled={busyId === id}
                        onClick={() => void remove(id)}
                      >
                        {t("外す")}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={btnCls}
                        disabled={busyId === id}
                        onClick={() => void prepare(id)}
                      >
                        {t("準備する")}
                      </button>
                    )}
                    {manualState && (
                      <button
                        type="button"
                        className={btn2Cls}
                        disabled={busyId === id}
                        onClick={() => setOfflineManual(id, null)}
                      >
                        {t("自動に戻す")}
                      </button>
                    )}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/** Banner shown at the top of Settings right after an import. */
export function SettingsImportBanner() {
  const snapshot = useSettingsSnapshot();
  const just = useJustImported();
  const [, setTick] = useState(0);
  if (!snapshot || !just) return null;
  return (
    <div className="m-3 mb-0 flex flex-wrap items-center gap-2 rounded-xl bg-amber-500/15 px-3 py-2 ring-1 ring-amber-500/40">
      <span className="text-sm">
        {t("設定を読み込みました。うまくいかないときは、取り込む前の状態に戻せます。")}
      </span>
      <span className="ml-auto flex gap-1.5">
        <button
          type="button"
          className={btnCls}
          onClick={() => {
            restoreSettingsSnapshot();
            setTick((n) => n + 1);
          }}
        >
          {t("取り込む前に戻す")}
        </button>
        <button
          type="button"
          className={btn2Cls}
          onClick={() => {
            clearJustImported();
            setTick((n) => n + 1);
          }}
        >
          {t("閉じる")}
        </button>
      </span>
    </div>
  );
}

/** Wave 10 B1 link: from 設定「アカウントと安全」to the TOTP
 *  key wallet. The keys themselves live only in the vault; this
 *  panel is just the doorway the spec asks for. */
export function KeywalletLinkPanel() {
  const wm = useWindowManager();
  const kw = appById("keywallet");
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
      <h3 className="text-sm font-semibold">{t("セキュリティキー手帳")}</h3>
      <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        {t("2段階認証の確認コードは、暗号化ボールトの中だけに保存されます。")}
      </p>
      <button
        type="button"
        className="mt-2 rounded-lg bg-sky-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-sky-500"
        onClick={() => {
          if (kw) wm.openWindow(kw.id, appTitle(kw), kw.icon);
        }}
      >
        {t("キー手帳を開く")}
      </button>
    </section>
  );
}

/**
 * 復元ポイント (Wave 11 W11-1): list / create / restore /
 * delete for lib/restorePoints. Restoring asks twice (inline
 * confirm) because it replaces the current data wholesale —
 * the lib still captures a "復元前の控え" first, and the panel
 * says so. Account material is never inside a point (the lib
 * excludes it), and the panel says that too.
 */
export function RestorePointsPanel() {
  const { points, refresh } = useRestorePoints();
  const schedule = useBackupSchedule();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [diffId, setDiffId] = useState<string | null>(null);
  const [diff, setDiff] = useState<RestorePointDiff | null>(null);
  const guest = isGuestSession();

  const showDiff = async (newerId: string, olderId: string) => {
    if (busy) return;
    setBusy(true);
    setMsg("");
    try {
      const [newer, older] = await Promise.all([
        getRestorePoint(newerId),
        getRestorePoint(olderId),
      ]);
      if (newer && older) {
        setDiff(diffRestorePoints(older, newer));
        setDiffId(newerId);
      } else {
        setMsg(t("差分を計算できませんでした"));
      }
    } finally {
      setBusy(false);
    }
  };

  const exportPoint = async (id: string) => {
    if (busy) return;
    setBusy(true);
    setMsg("");
    try {
      const outcome = await exportRestorePoint(id);
      setMsg(
        outcome.method === "folder"
          ? t("復元ポイントを保存先フォルダに書き出しました")
          : t("復元ポイントをダウンロードとして書き出しました"),
      );
    } catch {
      setMsg(t("書き出しに失敗しました"));
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    if (busy) return;
    setBusy(true);
    setMsg("");
    try {
      await createRestorePoint("", false);
      await refresh();
      setMsg(t("復元ポイントを作成しました"));
    } catch {
      setMsg(t("作成できませんでした。空き容量が不足している可能性があります"));
    } finally {
      setBusy(false);
    }
  };

  const restore = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      // applyRestorePoint reloads the page when it succeeds.
      await applyRestorePoint(id);
      setMsg(t("復元できませんでした"));
    } catch {
      setMsg(t("復元できませんでした"));
    } finally {
      setBusy(false);
      setConfirmId(null);
    }
  };

  const remove = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await deleteRestorePoint(id);
      await refresh();
    } finally {
      setBusy(false);
      setConfirmId(null);
    }
  };

  const btnCls =
    "min-h-10 rounded-lg px-3 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400";

  return (
    <section className={sectionCls}>
      <h2 className={h2Cls}>{t("復元ポイント")}</h2>
      <div className="rounded-xl bg-black/[0.04] p-3 dark:bg-white/5">
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {t("アプリのデータと仮想ファイルを丸ごと控えておき、後からその時点へ戻せます。1日1回、自動でも作成します（最大{max}件）。アカウント情報と暗号化の鍵は含まれません。", { max: MAX_RESTORE_POINTS })}
        </p>
        {guest ? (
          <p className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-300">
            {t("ゲストでは復元ポイントは使えません")}
          </p>
        ) : (
          <>
            <button
              type="button"
              disabled={busy}
              className={`${btnCls} mt-3 bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-50`}
              onClick={() => void create()}
            >
              {t("今の状態を控える")}
            </button>
            <label className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-white/70 px-3 py-2 text-sm dark:bg-white/5">
              <span>
                {t("週に1回、自動で控える")}
                {schedule.lastRunAt > 0 && (
                  <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                    {t("前回の週次作成:")} {new Date(schedule.lastRunAt).toLocaleString("ja-JP")}
                  </span>
                )}
              </span>
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0 accent-sky-600"
                checked={schedule.enabled}
                onChange={(e) => setBackupScheduleEnabled(e.target.checked)}
              />
            </label>
            <p className="mt-1 px-1 text-[11px] leading-relaxed text-slate-500">
              {t("毎日の自動作成とは別に、週に1回の控えも残します（Web OS を開いている間に判定します）。")}
            </p>
            {points.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                {t("まだ復元ポイントはありません")}
              </p>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {points.map((p, i) => (
                  <li
                    key={p.id}
                    className="rounded-lg bg-white/70 px-3 py-2 dark:bg-white/5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">
                        {p.label || (p.auto ? t("自動の控え") : t("手動の控え"))}
                      </span>
                      {p.partial && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                          {t("ファイル分は容量の都合で省略")}
                        </span>
                      )}
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {new Date(p.at).toLocaleString("ja-JP")}
                      </span>
                    </div>
                    {confirmId === p.id ? (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {t("この時点へ戻しますか？今の状態は「復元前の控え」として残ります。")}
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          className={`${btnCls} bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-50`}
                          onClick={() => void restore(p.id)}
                        >
                          {t("戻す")}
                        </button>
                        <button
                          type="button"
                          className={`${btnCls} bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/10 dark:hover:bg-white/15`}
                          onClick={() => setConfirmId(null)}
                        >
                          {t("やめる")}
                        </button>
                      </div>
                    ) : (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          className={`${btnCls} bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/10 dark:hover:bg-white/15`}
                          onClick={() => setConfirmId(p.id)}
                        >
                          {t("この時点へ戻す")}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          className={`${btnCls} bg-black/[0.05] text-rose-600 hover:bg-black/[0.09] dark:bg-white/10 dark:text-rose-300 dark:hover:bg-white/15`}
                          onClick={() => void remove(p.id)}
                        >
                          {t("削除")}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          className={`${btnCls} bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/10 dark:hover:bg-white/15`}
                          onClick={() => void exportPoint(p.id)}
                        >
                          {t("ファイルに書き出す")}
                        </button>
                        {points[i + 1] && (
                          <button
                            type="button"
                            disabled={busy}
                            className={`${btnCls} bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/10 dark:hover:bg-white/15`}
                            onClick={() =>
                              diffId === p.id
                                ? setDiffId(null)
                                : void showDiff(p.id, points[i + 1].id)
                            }
                          >
                            {t("前の控えとの差分")}
                          </button>
                        )}
                      </div>
                    )}
                    {diffId === p.id && diff && (
                      <div className="mt-2 rounded-lg bg-black/[0.04] px-3 py-2 text-xs leading-relaxed dark:bg-white/5">
                        <p className="font-medium">
                          {t("増えた鍵 {added} 件・減った鍵 {removed} 件・変わった鍵 {changed} 件", {
                            added: diff.added.length,
                            removed: diff.removed.length,
                            changed: diff.changed.length,
                          })}
                        </p>
                        {[...diff.added.slice(0, 5)].map((e) => (
                          <p key={`a-${e.key}`} className="mt-1 truncate text-emerald-700 dark:text-emerald-300">
                            ＋ {e.key}（{e.after.toLocaleString()} {t("文字")}）
                          </p>
                        ))}
                        {[...diff.removed.slice(0, 5)].map((e) => (
                          <p key={`r-${e.key}`} className="mt-1 truncate text-rose-600 dark:text-rose-300">
                            － {e.key}（{e.before.toLocaleString()} {t("文字")}）
                          </p>
                        ))}
                        {[...diff.changed.slice(0, 5)].map((e) => (
                          <p key={`c-${e.key}`} className="mt-1 truncate text-slate-600 dark:text-slate-300">
                            ± {e.key}（{e.before.toLocaleString()} → {e.after.toLocaleString()} {t("文字")}）
                          </p>
                        ))}
                        {(diff.added.length > 5 || diff.removed.length > 5 || diff.changed.length > 5) && (
                          <p className="mt-1 text-slate-500">{t("（サイズの差が大きい順に各5件まで表示）")}</p>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {msg && (
              <p className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-300" role="status">
                {msg}
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/* ---------------- W11-10: 画面キーボードと候補学習 ---------------- */

export function ScreenKeyboardPanel() {
  const prefs = useScreenKeyboardPrefs();
  const learned = useLearnedWords();
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wiped, setWiped] = useState(false);

  const toggleCls =
    "h-6 w-6 shrink-0 cursor-pointer accent-sky-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500";

  return (
    <section className={sectionCls}>
      <h2 className={h2Cls}>{t("画面キーボード")}</h2>
      <div className="space-y-1.5">
        <label className={rowCls}>
          <span>{t("画面キーボードを使う")}</span>
          <input
            type="checkbox"
            className={toggleCls}
            checked={prefs.enabled}
            onChange={(e) =>
              saveScreenKeyboardPrefs({ ...prefs, enabled: e.target.checked })
            }
          />
        </label>
        <label className={rowCls}>
          <span>{t("候補学習（よく使う言葉を候補の先頭に出す）")}</span>
          <input
            type="checkbox"
            className={toggleCls}
            checked={prefs.learning}
            onChange={(e) =>
              saveScreenKeyboardPrefs({ ...prefs, learning: e.target.checked })
            }
          />
        </label>
        <div className={rowCls}>
          <span>
            {t("覚えた言葉")}
            <span className="ml-2 text-xs text-slate-500">
              {t("{count}件（最大{max}件）", {
                count: learned.length,
                max: MAX_LEARNED_WORDS,
              })}
            </span>
          </span>
          {confirmWipe ? (
            <span className="flex items-center gap-2">
              <button
                type="button"
                className="min-h-10 rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400"
                onClick={() => {
                  clearLearnedWords();
                  setConfirmWipe(false);
                  setWiped(true);
                }}
              >
                {t("全部消す")}
              </button>
              <button
                type="button"
                className={btn2Cls}
                onClick={() => setConfirmWipe(false)}
              >
                {t("やめる")}
              </button>
            </span>
          ) : (
            <button
              type="button"
              className={btn2Cls}
              disabled={learned.length === 0}
              onClick={() => {
                setConfirmWipe(true);
                setWiped(false);
              }}
            >
              {t("学習データを全削除")}
            </button>
          )}
        </div>
      </div>
      {wiped && (
        <p className="mt-2 text-xs text-slate-500" role="status">
          {t("覚えた言葉を全部消しました。")}
        </p>
      )}
      <p className={noteCls}>
        {t("Web OS 自前のキーボードです。文字入力欄を選ぶと画面の下に出ます（ローマ字／かな／英数／数字・記号）。パスワードなどの秘密の入力欄では、キーボードも候補も学習も一切動きません。覚えた言葉はこの端末の中だけに保存され、同期や復元ポイントには含まれません。端末のキーボードが開く環境では、そちらと重なる場合があります。")}
      </p>
    </section>
  );
}
