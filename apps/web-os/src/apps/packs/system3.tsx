import { useEffect, useRef, useState } from "react";
import { BTN, BTN2, H, IN, LBL, ROOT, beep, useLocal, AppHeader, Tabs, Switch, SEL } from "./shared";
import {
  clearNotifications,
  markAllNotificationsRead,
  notificationSnoozed,
  notificationSourceId,
  postNotification,
  snoozeNotification,
  useNotifications,
} from "../../lib/notify";
import {
  setNotifyAppEnabled,
  useNotifyAppPrefs,
} from "../../lib/notifyPrefs";
import { requestOpenApp } from "../../lib/openWith";
import { readBatteryOnce } from "../../lib/power";
import {
  addScheduled,
  removeScheduled,
  startNotificationScheduler,
  useScheduled,
  type ScheduleRepeat,
} from "../../lib/notifySchedule";
import { SESSION_START, clearRecents, useRecents } from "../../lib/recents";
import { WALLPAPERS, updateSettings, useOsSettings } from "../../lib/settings";
import { useWallpaperChoices } from "../../lib/supporterRewards";
import {
  isRestorableBackupKey,
  listCurrentUserKeys,
  lockNow,
  namespacedKey,
  rawGetItem,
  rawSetItem,
  useUsers,
  userHasPassword,
} from "../../lib/users";
import {
  decryptBackupText,
  encryptBackupText,
  isEncryptedBackup,
} from "../../lib/backupCrypto";
import { vfsDelete, vfsList, vfsPut, type VFile } from "../../lib/vfs";
import { APPS, appById } from "../registry";
import AppIcon, { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { useWindowManager } from "../../wm/WindowManager";
import { usePhoneLayout } from "../../lib/phoneLayout";

import { t } from "../../lib/i18n";
import "../i18n/pack-system3";
import { I18nText } from "../../components/I18nText";
/* ---------------- 共通の小物 ---------------- */
function fmtTime(ts: number): string {
  return new Date(ts).toLocaleString("ja-JP");
}

/** 一定時間で消えるフィードバック表示フック（タイマーは cleanup する）。 */
function useFeedback(): [string, (msg: string) => void] {
  const [msg, setMsg] = useState("");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );
  const show = (m: string) => {
    setMsg(m);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setMsg(""), 3500);
  };
  return [msg, show];
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/* ================================================================
   1. クリップボード履歴
   ================================================================ */
const CLIP_MAX = 50;

export function ClipboardApp() {
  const [history, setHistory] = useLocal<string[]>("webos.clipboardHistory", []);
  const [pinned, setPinned] = useLocal<string[]>("webos.clipboard.pinned.v1", []);
  const [draft, setDraft] = useState("");
  const [filter, setFilter] = useState("");
  const [kind, setKind] = useState("all");
  const [sortMode, setSortMode] = useState("new");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const [feedback, showFeedback] = useFeedback();
  const [error, setError] = useState("");

  const classify = (text: string): string => {
    if (/^https?:\/\//.test(text.trim())) return "url";
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim())) return "mail";
    if (text.includes("\n")) return "multi";
    if (text.length >= 100) return "long";
    return "short";
  };
  const kindLabel = (k: string): string =>
    k === "url" ? t("URL") : k === "mail" ? t("メールアドレス") : k === "multi" ? t("複数行") : k === "long" ? t("長文") : t("短文");

  const addEntry = (text: string) => {
    const tt = text.trim();
    if (!tt) return;
    setHistory((prev) => [tt, ...prev.filter((x) => x !== tt)].slice(0, CLIP_MAX));
  };
  const addRef = useRef(addEntry);
  addRef.current = addEntry;

  useEffect(() => {
    const onCopy = (e: ClipboardEvent) => {
      let text = "";
      try {
        text = e.clipboardData?.getData("text") ?? "";
      } catch {
        text = "";
      }
      if (!text) {
        try {
          text = window.getSelection()?.toString() ?? "";
        } catch {
          text = "";
        }
      }
      if (text.trim()) addRef.current(text);
    };
    document.addEventListener("copy", onCopy);
    return () => document.removeEventListener("copy", onCopy);
  }, []);

  const readCurrent = async () => {
    setError("");
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setError(t("クリップボードにテキストがありませんでした（空、または画像などテキスト以外）。"));
        return;
      }
      addEntry(text);
      showFeedback(t("現在のクリップボードを履歴に追加しました"));
      beep(880, 0.08, "sine", 0.1);
    } catch {
      setError(
        t("クリップボードを読み取れませんでした。ブラウザの権限で拒否されているか、この環境では読み取りに対応していません。"),
      );
    }
  };

  const copyEntry = async (text: string) => {
    setError("");
    if (await copyText(text)) {
      showFeedback(t("コピーしました"));
      beep(740, 0.06, "sine", 0.08);
    } else {
      setError(t("コピーに失敗しました。ブラウザの権限を確認してください。"));
    }
  };

  const togglePin = (text: string) => {
    setPinned((prev) => (prev.includes(text) ? prev.filter((x) => x !== text) : [text, ...prev]));
  };

  const downloadAll = () => {
    const blob = new Blob([history.join("\n---\n")], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "clipboard-history.txt";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    showFeedback(t("履歴をファイルに書き出しました"));
  };

  const totalChars = history.reduce((s, x) => s + x.length, 0);
  const longest = history.reduce((m, x) => Math.max(m, x.length), 0);
  const urlCount = history.filter((x) => classify(x) === "url").length;

  let shown = history.map((text, i) => ({ text, i }));
  if (pinnedOnly) shown = shown.filter(({ text }) => pinned.includes(text));
  if (kind !== "all") shown = shown.filter(({ text }) => classify(text) === kind);
  if (filter) shown = shown.filter(({ text }) => text.toLowerCase().includes(filter.toLowerCase()));
  if (sortMode === "long") shown = [...shown].sort((a, b) => b.text.length - a.text.length);
  if (sortMode === "az") shown = [...shown].sort((a, b) => a.text.localeCompare(b.text, "ja"));
  if (sortMode === "pin") shown = [...shown].sort((a, b) => Number(pinned.includes(b.text)) - Number(pinned.includes(a.text)));

  return (
    <div className={ROOT}>
      <AppHeader title={t("クリップボード履歴")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: t("件数"), value: `${history.length} / ${CLIP_MAX}` },
          { label: t("合計文字数"), value: String(totalChars) },
          { label: t("最長"), value: t("{count}文字", { count: longest }) },
          { label: t("URL件数"), value: String(urlCount) },
        ].map((s) => (
          <div key={s.label} className="rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{s.label}</div>
            <div className="text-base font-bold text-slate-900 dark:text-slate-50">{s.value}</div>
          </div>
        ))}
      </div>
      <p className="rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs text-slate-500 dark:text-slate-400 ring-1 ring-slate-300 dark:ring-slate-700">
        {t("※ 自動記録できるのは、この Web OS 内（このブラウザタブ内）でコピーしたテキストだけです。他のアプリやタブでのコピーは記録できません。")}</p>

      <section className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t("手動で追加")}</div>
        <textarea
          className={`${IN} min-h-16 resize-y`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t("履歴に追加したいテキスト")}
        />
        <div className="text-xs text-slate-500 dark:text-slate-400">
          {t("{chars}文字 ・ {lines}行", { chars: draft.length, lines: draft ? draft.split("\n").length : 0 })}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className={BTN}
            onClick={() => {
              if (!draft.trim()) return;
              addEntry(draft);
              setDraft("");
              showFeedback(t("履歴に追加しました"));
            }}
          >
            {t("追加")}</button>
          <button
            className={BTN2}
            onClick={() => {
              const lines = draft.split("\n").map((x) => x.trim()).filter(Boolean);
              if (lines.length === 0) return;
              setHistory((prev) => [...lines.reverse(), ...prev.filter((x) => !lines.includes(x))].slice(0, CLIP_MAX));
              setDraft("");
              showFeedback(t("{count}行を一括追加しました", { count: lines.length }));
            }}
          >
            {t("行ごとに一括追加")}</button>
          <button className={BTN2} onClick={() => setDraft((d) => d.toUpperCase())}>{t("大文字化")}</button>
          <button className={BTN2} onClick={() => setDraft((d) => d.toLowerCase())}>{t("小文字化")}</button>
          <button className={BTN2} onClick={() => setDraft((d) => d.replace(/\s+/g, " ").trim())}>{t("空白を整える")}</button>
          <button className={BTN2} onClick={readCurrent}>
            {t("現在のクリップボードを読む")}</button>
        </div>
      </section>

      <section className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t("整理・書き出し")}</div>
        <div className="flex flex-wrap gap-2">
          <button
            className={BTN2}
            onClick={() => {
              setHistory((prev) => [...new Set(prev)]);
              showFeedback(t("重複を取り除きました"));
            }}
          >
            {t("重複を除去")}</button>
          <button
            className={BTN2}
            onClick={() => {
              setHistory((prev) => prev.filter((x) => pinned.includes(x)));
              showFeedback(t("ピン留め以外を消去しました"));
            }}
          >
            {t("ピン留め以外を消去")}</button>
          <button className={BTN2} onClick={downloadAll} disabled={history.length === 0}>{t("全文を書き出す")}</button>
          <button
            className={BTN2}
            onClick={async () => {
              if (await copyText(history.join("\n"))) showFeedback(t("全文をコピーしました"));
            }}
            disabled={history.length === 0}
          >
            {t("全文をコピー")}</button>
          <button
            className={BTN2}
            onClick={async () => {
              if (await copyText(shown.map(({ text }) => text).join("\n---\n"))) showFeedback(t("コピーしました"));
            }}
            disabled={shown.length === 0}
          >
            {t("表示中をコピー")}</button>
          {history.length > 0 && (
            <button
              className={BTN2}
              onClick={() => {
                setHistory([]);
                setPinned([]);
                showFeedback(t("履歴を全て消去しました"));
              }}
            >
              {t("全消去")}</button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            className={`${IN} min-w-36 flex-1`}
            placeholder={t("履歴を検索")}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            aria-label={t("履歴を検索")}
          />
          <select className={SEL} value={kind} onChange={(e) => setKind(e.target.value)} aria-label={t("種類で絞り込む")}>
            <option value="all">{t("すべての種類")}</option>
            <option value="url">{t("URL")}</option>
            <option value="mail">{t("メールアドレス")}</option>
            <option value="multi">{t("複数行")}</option>
            <option value="long">{t("長文")}</option>
            <option value="short">{t("短文")}</option>
          </select>
          <select className={SEL} value={sortMode} onChange={(e) => setSortMode(e.target.value)} aria-label={t("並び順")}>
            <option value="new">{t("新しい順")}</option>
            <option value="pin">{t("ピン留め優先")}</option>
            <option value="long">{t("長い順")}</option>
            <option value="az">{t("五十音順")}</option>
          </select>
          <label className="flex items-center gap-1.5 text-sm">
            <Switch checked={pinnedOnly} onChange={(v) => setPinnedOnly(v)} />
            {t("ピン留めのみ")}</label>
        </div>
      </section>

      {feedback && <p className="text-sm font-semibold text-emerald-300">{feedback}</p>}
      {error && (
        <p className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-200">{error}</p>
      )}

      {history.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t("履歴はまだありません。Web OS 内でテキストをコピーするか、上の欄から手動で追加してください。")}</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う項目がありません。")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map(({ text, i }) => (
            <li
              key={`${i}-${text.slice(0, 24)}`}
              className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700"
            >
              <div className="flex items-start gap-2">
                <button
                  className="min-w-0 flex-1 text-left"
                  onClick={() => copyEntry(text)}
                  title={t("タップでコピー")}
                >
                  <span className="block truncate text-sm text-slate-900 dark:text-slate-100">{text}</span>
                  <span className="text-xs text-slate-900 dark:text-slate-500">
                    {text.length}{t("文字 ・ タップでコピー")}</span>
                </button>
                <span className="shrink-0 rounded-full bg-slate-700 px-2 py-0.5 text-[11px] text-slate-200">{kindLabel(classify(text))}</span>
                {pinned.includes(text) && (
                  <span className="shrink-0 rounded-full bg-amber-600 px-2 py-0.5 text-[11px] font-bold text-white">{t("ピン留め中")}</span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button className="rounded bg-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-600" onClick={() => togglePin(text)}>
                  {pinned.includes(text) ? t("ピンを外す") : t("ピン留め")}</button>
                <button
                  className="rounded bg-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-600"
                  onClick={() => setHistory((prev) => [text, ...prev.filter((x) => x !== text)])}
                >
                  {t("先頭へ移動")}</button>
                <button
                  className="rounded bg-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-600"
                  onClick={() => setHistory((prev) => [text, ...prev].slice(0, CLIP_MAX))}
                >
                  {t("複製")}</button>
                <button
                  className="rounded bg-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-600"
                  onClick={() => { setEditIdx(i); setEditText(text); }}
                >
                  {t("編集")}</button>
                <button
                  className="rounded bg-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-red-800"
                  onClick={() => setHistory((prev) => prev.filter((_, j) => j !== i))}
                  aria-label={t("この項目を削除")}
                >
                  {t("削除")}</button>
              </div>
              {editIdx === i && (
                <div className="flex flex-col gap-2">
                  <textarea
                    className={`${IN} min-h-14 resize-y`}
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    aria-label={t("項目を編集")}
                  />
                  <div className="flex gap-2">
                    <button
                      className={BTN}
                      onClick={() => {
                        const v = (editText ?? "").trim();
                        if (v) setHistory((prev) => prev.map((x, j) => (j === i ? v : x)));
                        setEditIdx(null);
                        showFeedback(t("項目を更新しました"));
                      }}
                    >
                      {t("保存")}</button>
                    <button className={BTN2} onClick={() => setEditIdx(null)}>{t("キャンセル")}</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ================================================================
   2. 通知センター
   ================================================================ */
type NotifPermissionState = NotificationPermission | "unsupported";

export function NotificationsApp() {
  const list = useNotifications();
  const [localRead, setLocalRead] = useLocal<string[]>("webos.notifications.localRead.v1", []);
  const [dismissed, setDismissed] = useLocal<string[]>("webos.notifications.dismissed.v1", []);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [appFilter, setAppFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("all");
  const [oldestFirst, setOldestFirst] = useState(false);
  const [groupByApp, setGroupByApp] = useState(false);
  const [customApp, setCustomApp] = useState("");
  const [customTitle, setCustomTitle] = useState("");
  const [customBody, setCustomBody] = useState("");
  const [permission, setPermission] = useState<NotifPermissionState>(() =>
    "Notification" in window ? Notification.permission : "unsupported",
  );
  const [feedback, showFeedback] = useFeedback();
  /* Wave 5: scheduled notifications (lib/notifySchedule). */
  const scheduled = useScheduled();
  const [schedTitle, setSchedTitle] = useState("");
  const [schedBody, setSchedBody] = useState("");
  const [schedAt, setSchedAt] = useState("");
  const [schedRepeat, setSchedRepeat] = useState<ScheduleRepeat>("none");

  useEffect(() => {
    startNotificationScheduler();
  }, []);

  const appPrefs = useNotifyAppPrefs();
  const effective = list
    .filter((n) => !dismissed.includes(n.id))
    // B-1: snoozed entries are hidden until their time comes.
    .filter((n) => !notificationSnoozed(n))
    .map((n) => ({ ...n, read: n.read || localRead.includes(n.id) }));
  const unread = effective.filter((n) => !n.read).length;
  const apps = [...new Set(effective.map((n) => n.app))];
  const todayCount = effective.filter((n) => new Date(n.at).toDateString() === new Date().toDateString()).length;
  const readRate = effective.length ? Math.round(((effective.length - unread) / effective.length) * 100) : 0;

  const relTime = (ts: number): string => {
    const diff = Date.now() - ts;
    if (diff < 60000) return t("たった今");
    if (diff < 3600000) return t("{count}分前", { count: Math.floor(diff / 60000) });
    if (diff < 86400000) return t("{count}時間前", { count: Math.floor(diff / 3600000) });
    return t("{count}日前", { count: Math.floor(diff / 86400000) });
  };
  const dateBucket = (ts: number): string => {
    const d = new Date(ts);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return "today";
    const y = new Date(now);
    y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return "yesterday";
    return "older";
  };

  let shown = effective.filter((n) => !unreadOnly || !n.read);
  if (appFilter !== "all") shown = shown.filter((n) => n.app === appFilter);
  if (dateFilter !== "all") shown = shown.filter((n) => dateBucket(n.at) === dateFilter);
  if (query) {
    const q = query.toLowerCase();
    shown = shown.filter((n) => `${n.app} ${n.title} ${n.body}`.toLowerCase().includes(q));
  }
  if (oldestFirst) shown = [...shown].reverse();

  const requestPermission = async () => {
    if (!("Notification" in window)) return;
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      showFeedback(
        result === "granted"
          ? t("ブラウザ通知が許可されました")
          : t("ブラウザ通知は許可されませんでした（OS内通知は引き続き使えます）"),
      );
    } catch {
      showFeedback(t("通知許可のリクエストに失敗しました"));
    }
  };

  const permissionLabel =
    permission === "unsupported"
      ? t("このブラウザは通知に対応していません")
      : permission === "granted"
        ? t("許可済み")
        : permission === "denied"
          ? t("拒否されています（ブラウザの設定から変更できます）")
          : t("未設定（未許可）");

  const exportText = shown.map((n) => `[${fmtTime(n.at)}] ${n.app} / ${n.title}${n.body ? ` - ${n.body}` : ""}`).join("\n");
  const renderItem = (n: (typeof effective)[number]) => (
    <li
      key={n.id}
      className={`rounded-xl px-3 py-2 ring-1 ${
        n.read ? "bg-slate-100 dark:bg-slate-800/60 ring-slate-300 dark:ring-slate-700/60" : "bg-sky-950 ring-sky-600"
      }`}
    >
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-xs font-semibold text-sky-300">{n.app}</span>
        <span className={`text-sm ${n.read ? "text-slate-700 dark:text-slate-200" : "font-bold text-white"}`}>{n.title}</span>
        {n.dupes ? (
          <span className="rounded bg-slate-600 px-1.5 py-0.5 text-[10px] font-bold text-white">+{n.dupes}</span>
        ) : null}
        {!n.read && (
          <span className="rounded bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white">{t("未読")}</span>
        )}
        <span className="ml-auto text-xs text-slate-900 dark:text-slate-500" title={fmtTime(n.at)}>{relTime(n.at)}</span>
      </div>
      {n.body && <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{n.body}</p>}
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {!n.read && (
          <button
            className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-slate-600"
            onClick={() => setLocalRead((prev) => [...prev, n.id])}
          >
            {t("既読にする")}</button>
        )}
        <button
          className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-slate-600"
          onClick={async () => {
            if (await copyText(`${n.title}\n${n.body}`)) showFeedback(t("通知をコピーしました"));
          }}
        >
          {t("コピー")}</button>
        <button
          className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-red-800"
          onClick={() => setDismissed((prev) => [...prev, n.id])}
        >
          {t("非表示")}</button>
        {APPS.some((a) => a.id === notificationSourceId(n)) && (
          <button
            className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-slate-600"
            onClick={() => requestOpenApp(notificationSourceId(n))}
          >
            {t("アプリを開く")}</button>
        )}
        <button
          className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-slate-600"
          onClick={() => {
            snoozeNotification(n.id, 10);
            showFeedback(t("10分後に再表示します"));
          }}
        >
          {t("あとで")}</button>
        {appPrefs[notificationSourceId(n)] !== false ? (
          <button
            className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-slate-600"
            onClick={() => {
              setNotifyAppEnabled(notificationSourceId(n), false);
              showFeedback(t("このアプリの通知を止めました"));
            }}
          >
            {t("このアプリをミュート")}</button>
        ) : (
          <span className="rounded bg-amber-700 px-2 py-0.5 text-xs text-amber-50">
            {t("ミュート中")}</span>
        )}
      </div>
    </li>
  );

  return (
    <div className={ROOT}>
      <AppHeader title={t("通知センター")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: t("未読"), value: String(unread) },
          { label: t("今日"), value: String(todayCount) },
          { label: t("送信元アプリ数"), value: String(apps.length) },
          { label: t("既読率"), value: `${readRate}%` },
        ].map((s) => (
          <div key={s.label} className="rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{s.label}</div>
            <div className="text-base font-bold text-slate-900 dark:text-slate-50">{s.value}</div>
          </div>
        ))}
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {t("Web OS 内の通知の一覧です。未読")}<b>{unread}</b> {t("件 / 全")}{effective.length} {t("件。")}</p>

      <section className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t("通知を作成")}</div>
        <div className="flex flex-wrap gap-2">
          <input className={`${IN} min-w-28 flex-1`} value={customApp} onChange={(e) => setCustomApp(e.target.value)} placeholder={t("送信元（空欄なら通知センター）")} aria-label={t("送信元")} />
          <input className={`${IN} min-w-28 flex-1`} value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} placeholder={t("タイトル")} aria-label={t("タイトル")} />
        </div>
        <textarea className={`${IN} min-h-12 resize-y`} value={customBody} onChange={(e) => setCustomBody(e.target.value)} placeholder={t("本文")} aria-label={t("本文")} />
        <div className="flex flex-wrap gap-2">
          <button
            className={BTN}
            disabled={!customTitle.trim()}
            onClick={() => {
              postNotification(customApp.trim() || t("通知センター"), customTitle.trim(), customBody.trim());
              setCustomTitle("");
              setCustomBody("");
              showFeedback(t("通知を送信しました"));
              beep(880, 0.08, "sine", 0.1);
            }}
          >
            {t("この内容で通知する")}</button>
          <button
            className={BTN2}
            onClick={() => {
              postNotification(
                t("通知センター"),
                t("テスト通知"),
                t("これはテスト通知です。通知センターに正しく届いています。"),
                undefined,
                { appId: "notifcenter" },
              );
              showFeedback(t("テスト通知を送信しました"));
              beep(880, 0.08, "sine", 0.1);
            }}
          >
            {t("テスト通知を送る")}</button>
        </div>
      </section>

      <section className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t("スケジュール通知")}</div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t("指定した時刻に OS 通知を出す予約です。Web OS を開いている間だけ発火します。閉じている間に時刻を過ぎた予約は、次に開いたときに1回だけ遅れて届きます。")}</p>
        <div className="flex flex-wrap gap-2">
          <input className={`${IN} min-w-28 flex-1`} value={schedTitle} onChange={(e) => setSchedTitle(e.target.value)} placeholder={t("タイトル")} aria-label={t("スケジュール通知のタイトル")} />
          <input
            className={`${IN} min-w-40 flex-1`}
            type="datetime-local"
            value={schedAt}
            onChange={(e) => setSchedAt(e.target.value)}
            aria-label={t("通知する日時")}
          />
          <select className={SEL} value={schedRepeat} onChange={(e) => setSchedRepeat(e.target.value as ScheduleRepeat)} aria-label={t("繰り返し")}>
            <option value="none">{t("1回だけ")}</option>
            <option value="daily">{t("毎日")}</option>
            <option value="weekly">{t("毎週")}</option>
          </select>
        </div>
        <textarea className={`${IN} min-h-12 resize-y`} value={schedBody} onChange={(e) => setSchedBody(e.target.value)} placeholder={t("本文")} aria-label={t("スケジュール通知の本文")} />
        <div>
          <button
            className={BTN}
            disabled={!schedTitle.trim() || !schedAt}
            onClick={() => {
              const at = new Date(schedAt).getTime();
              if (!Number.isFinite(at)) {
                showFeedback(t("日時が正しくありません"));
                return;
              }
              addScheduled({
                app: t("スケジュール通知"),
                title: schedTitle.trim(),
                body: schedBody.trim(),
                at,
                repeat: schedRepeat,
              });
              startNotificationScheduler();
              setSchedTitle("");
              setSchedBody("");
              setSchedAt("");
              setSchedRepeat("none");
              showFeedback(t("スケジュール通知を予約しました"));
            }}
          >
            {t("この内容で予約する")}</button>
        </div>
        {scheduled.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {[...scheduled].sort((a, b) => a.at - b.at).map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/70 px-2 py-1.5 text-sm ring-1 ring-slate-300 dark:ring-slate-700">
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{fmtTime(s.at)}</span>
                <span className="min-w-0 flex-1 truncate font-medium text-slate-900 dark:text-slate-100">{s.title}</span>
                <span className="rounded-full bg-slate-700 px-2 py-0.5 text-[11px] text-slate-200">
                  {s.repeat === "daily" ? t("毎日") : s.repeat === "weekly" ? t("毎週") : t("1回だけ")}</span>
                <button
                  className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-slate-600"
                  onClick={async () => {
                    if (await copyText(`${s.title}\n${s.body}`)) showFeedback(t("通知をコピーしました"));
                  }}
                >
                  {t("コピー")}</button>
                <button
                  className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-red-800"
                  onClick={() => {
                    removeScheduled(s.id);
                    showFeedback(t("予約を取り消しました"));
                  }}
                >
                  {t("取り消す")}</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t("絞り込み・整理")}</div>
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${IN} min-w-32 flex-1`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("通知を検索")} aria-label={t("通知を検索")} />
          <select className={SEL} value={appFilter} onChange={(e) => setAppFilter(e.target.value)} aria-label={t("送信元で絞り込む")}>
            <option value="all">{t("すべての送信元")}</option>
            {apps.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <select className={SEL} value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} aria-label={t("日付で絞り込む")}>
            <option value="all">{t("すべての日付")}</option>
            <option value="today">{t("今日")}</option>
            <option value="yesterday">{t("昨日")}</option>
            <option value="older">{t("それ以前")}</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-sm">
            <Switch checked={unreadOnly} onChange={(v) => setUnreadOnly(v)} />
            {t("未読のみ表示")}</label>
          <label className="flex items-center gap-1.5 text-sm">
            <Switch checked={oldestFirst} onChange={(v) => setOldestFirst(v)} />
            {t("古い順")}</label>
          <label className="flex items-center gap-1.5 text-sm">
            <Switch checked={groupByApp} onChange={(v) => setGroupByApp(v)} />
            {t("送信元ごとにまとめる")}</label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className={BTN2}
            onClick={() => {
              markAllNotificationsRead();
              setLocalRead(effective.map((n) => n.id));
              showFeedback(t("全て既読にしました"));
            }}
            disabled={unread === 0}
          >
            {t("全て既読")}</button>
          <button
            className={BTN2}
            onClick={() => {
              setDismissed((prev) => [...prev, ...effective.filter((n) => n.read).map((n) => n.id)]);
              showFeedback(t("既読の通知を片付けました"));
            }}
            disabled={effective.every((n) => !n.read)}
          >
            {t("既読だけ片付ける")}</button>
          <button
            className={BTN2}
            onClick={async () => {
              if (await copyText(exportText)) showFeedback(t("表示中の通知をコピーしました"));
            }}
            disabled={shown.length === 0}
          >
            {t("表示中をコピー")}</button>
          <button
            className={BTN2}
            onClick={() => {
              const blob = new Blob([exportText], { type: "text/plain" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = "notifications.txt";
              document.body.appendChild(a);
              a.click();
              a.remove();
              setTimeout(() => URL.revokeObjectURL(url), 5000);
              showFeedback(t("通知をファイルに書き出しました"));
            }}
            disabled={shown.length === 0}
          >
            {t("表示中を書き出す")}</button>
          {dismissed.length > 0 && (
            <button className={BTN2} onClick={() => setDismissed([])}>
              {t("非表示を戻す（{count}件）", { count: dismissed.length })}</button>
          )}
          <button
            className={BTN2}
            onClick={() => {
              clearNotifications();
              setLocalRead([]);
              setDismissed([]);
              showFeedback(t("通知を全て消去しました"));
            }}
            disabled={list.length === 0}
          >
            {t("全消去")}</button>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm ring-1 ring-slate-300 dark:ring-slate-700">
        <span>
          {t("ブラウザ通知の許可状態:")}<b>{permissionLabel}</b>
        </span>
        {permission === "default" && (
          <button className={BTN2} onClick={requestPermission}>
            {t("通知を許可する")}</button>
        )}
      </div>

      {(() => {
        const sourceIds = [...new Set(list.map((n) => notificationSourceId(n)))];
        if (sourceIds.length === 0) return null;
        return (
          <section className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t("アプリ別の通知")}</div>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t("アプリごとに通知を止められます。止めたアプリの新しい通知は届きません（これまでの通知は残ります）。")}
            </p>
            <ul className="flex flex-col gap-1.5">
              {sourceIds.map((sid) => {
                const sample = list.find((n) => notificationSourceId(n) === sid);
                const label = APPS.some((a) => a.id === sid) ? appById(sid).title : (sample?.app ?? sid);
                const enabled = appPrefs[sid] !== false;
                return (
                  <li key={sid} className="flex items-center justify-between gap-2 rounded-lg bg-white/60 px-2.5 py-1.5 dark:bg-white/5">
                    <span className="min-w-0 flex-1 truncate text-sm">{label}</span>
                    <Switch
                      checked={enabled}
                      onChange={(v) => {
                        setNotifyAppEnabled(sid, v);
                        showFeedback(v ? t("このアプリの通知を許可しました") : t("このアプリの通知を止めました"));
                      }}
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })()}

      {feedback && <p className="text-sm font-semibold text-emerald-300">{feedback}</p>}

      {effective.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t("通知はまだありません。「テスト通知を送る」を押すと、ここに表示されます。")}</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う通知がありません。")}</p>
      ) : groupByApp ? (
        <div className="flex flex-col gap-3">
          {apps.filter((a) => shown.some((n) => n.app === a)).map((a) => (
            <section key={a} className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {a}（{shown.filter((n) => n.app === a).length}{t("件")}）
              </h3>
              <ul className="flex flex-col gap-2">{shown.filter((n) => n.app === a).map(renderItem)}</ul>
            </section>
          ))}
        </div>
      ) : (
        <ul className="flex flex-col gap-2">{shown.map(renderItem)}</ul>
      )}
    </div>
  );
}

/* ================================================================
   3. 最近使ったアプリ
   ================================================================ */
export function RecentAppsApp() {
  const recentsRaw = useRecents();
  const [sortByCount, setSortByCount] = useLocal("webos.recents.sortByCount", false);
  const [favorites, setFavorites] = useLocal<string[]>("webos.recents.favorites.v1", []);
  const [hidden, setHidden] = useLocal<string[]>("webos.recents.hidden.v1", []);
  const [query, setQuery] = useState("");
  const [sortMode, setSortMode] = useState("recent");
  const [freqFilter, setFreqFilter] = useState("all");
  const [favOnly, setFavOnly] = useState(false);
  const [groupByDate, setGroupByDate] = useState(false);
  const { openWindow } = useWindowManager();
  const [feedback, showFeedback] = useFeedback();

  const visible = recentsRaw.filter((e) => !hidden.includes(e.appId));
  const totalOpens = visible.reduce((s, e) => s + e.count, 0);
  const todayCount = visible.filter((e) => new Date(e.last).toDateString() === new Date().toDateString()).length;
  const topEntry = [...visible].sort((a, b) => b.count - a.count)[0];

  const relTime = (ts: number): string => {
    const diff = Date.now() - ts;
    if (diff < 60000) return t("たった今");
    if (diff < 3600000) return t("{count}分前", { count: Math.floor(diff / 60000) });
    if (diff < 86400000) return t("{count}時間前", { count: Math.floor(diff / 3600000) });
    return t("{count}日前", { count: Math.floor(diff / 86400000) });
  };
  const bucket = (ts: number): string => {
    const d = new Date(ts);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return t("今日");
    const y = new Date(now);
    y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return t("昨日");
    return t("それ以前");
  };

  let shown = visible.filter((e) => {
    const app = appById(e.appId);
    if (query && !`${app.title} ${e.appId}`.toLowerCase().includes(query.toLowerCase())) return false;
    if (favOnly && !favorites.includes(e.appId)) return false;
    if (freqFilter === "today" && bucket(e.last) !== t("今日")) return false;
    if (freqFilter === "3" && e.count < 3) return false;
    if (freqFilter === "5" && e.count < 5) return false;
    return true;
  });
  const mode = sortByCount ? "count" : sortMode;
  if (mode === "count") shown = [...shown].sort((a, b) => b.count - a.count);
  if (mode === "name") shown = [...shown].sort((a, b) => appById(a.appId).title.localeCompare(appById(b.appId).title, "ja"));
  if (mode === "oldest") shown = [...shown].sort((a, b) => a.last - b.last);

  const openApp = (appId: string) => {
    const app = appById(appId);
    openWindow(app.id, app.title, app.icon);
  };
  const renderEntry = (entry: (typeof visible)[number]) => {
    const app = appById(entry.appId);
    const fav = favorites.includes(entry.appId);
    return (
      <li key={entry.appId} className="flex flex-col gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
        <div className="flex w-full items-center gap-3">
          <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => openApp(app.id)}>
            <AppIcon appId={app.id} size={30} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{app.title}</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                {t("最終使用:")}{relTime(entry.last)}（{fmtTime(entry.last)}）
              </span>
            </span>
          </button>
          <span className="shrink-0 rounded bg-slate-700 px-2 py-1 text-xs text-slate-200">{entry.count}{t("回")}</span>
          {fav && <span className="shrink-0 rounded-full bg-amber-600 px-2 py-0.5 text-[11px] font-bold text-white">{t("お気に入り")}</span>}
        </div>
        <div className="flex flex-wrap gap-1.5 pl-11">
          <button
            className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-slate-600"
            onClick={() => setFavorites((prev) => (fav ? prev.filter((x) => x !== entry.appId) : [entry.appId, ...prev]))}
          >
            {fav ? t("お気に入りを外す") : t("お気に入りに追加")}</button>
          <button
            className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-slate-600"
            onClick={async () => {
              if (await copyText(app.title)) showFeedback(t("アプリ名をコピーしました"));
            }}
          >
            {t("名前をコピー")}</button>
          <button
            className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-red-800"
            onClick={() => setHidden((prev) => [...prev, entry.appId])}
          >
            {t("一覧から隠す")}</button>
        </div>
      </li>
    );
  };

  return (
    <div className={ROOT}>
      <AppHeader title={t("最近使ったアプリ")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: t("アプリ数"), value: String(visible.length) },
          { label: t("合計起動回数"), value: String(totalOpens) },
          { label: t("今日使った数"), value: String(todayCount) },
          { label: t("一番使ったアプリ"), value: topEntry ? appById(topEntry.appId).title : "—" },
        ].map((s) => (
          <div key={s.label} className="rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{s.label}</div>
            <div className="truncate text-base font-bold text-slate-900 dark:text-slate-50">{s.value}</div>
          </div>
        ))}
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {t("セッション開始:")}{fmtTime(SESSION_START)}
      </p>

      <section className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t("絞り込み・並び替え")}</div>
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${IN} min-w-32 flex-1`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("アプリを検索")} aria-label={t("アプリを検索")} />
          <select className={SEL} value={sortMode} onChange={(e) => setSortMode(e.target.value)} aria-label={t("並び順")}>
            <option value="recent">{t("最近使った順")}</option>
            <option value="count">{t("使用回数順")}</option>
            <option value="name">{t("名前順")}</option>
            <option value="oldest">{t("古い順")}</option>
          </select>
          <select className={SEL} value={freqFilter} onChange={(e) => setFreqFilter(e.target.value)} aria-label={t("条件で絞り込む")}>
            <option value="all">{t("すべてのアプリ")}</option>
            <option value="today">{t("今日使った")}</option>
            <option value="3">{t("3回以上")}</option>
            <option value="5">{t("5回以上")}</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-sm">
            <Switch checked={sortByCount} onChange={(v) => setSortByCount(v)} />
            {t("使用回数順に並べる")}</label>
          <label className="flex items-center gap-1.5 text-sm">
            <Switch checked={favOnly} onChange={(v) => setFavOnly(v)} />
            {t("お気に入りのみ")}</label>
          <label className="flex items-center gap-1.5 text-sm">
            <Switch checked={groupByDate} onChange={(v) => setGroupByDate(v)} />
            {t("日付ごとにまとめる")}</label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className={BTN2}
            disabled={shown.length === 0}
            onClick={() => {
              shown.slice(0, 3).forEach((e) => openApp(e.appId));
              showFeedback(t("上位{count}件を開きました", { count: Math.min(3, shown.length) }));
            }}
          >
            {t("上位3件をまとめて開く")}</button>
          <button
            className={BTN2}
            disabled={visible.length === 0}
            onClick={async () => {
              const text = visible.map((e) => `${appById(e.appId).title} (${e.count}${t("回")})`).join("\n");
              if (await copyText(text)) showFeedback(t("使用履歴をコピーしました"));
            }}
          >
            {t("履歴をコピー")}</button>
          {hidden.length > 0 && (
            <button className={BTN2} onClick={() => setHidden([])}>
              {t("隠したアプリを戻す（{count}件）", { count: hidden.length })}</button>
          )}
          <button
            className={BTN2}
            disabled={recentsRaw.length === 0}
            onClick={() => {
              clearRecents();
              setHidden([]);
              showFeedback(t("使用履歴をクリアしました"));
            }}
          >
            {t("履歴をクリア")}</button>
        </div>
      </section>
      {feedback && <p className="text-sm font-semibold text-emerald-300">{feedback}</p>}

      {visible.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t("まだ履歴がありません。アプリを開くと、ここに使用履歴が表示されます。")}</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合うアプリがありません。")}</p>
      ) : groupByDate ? (
        <div className="flex flex-col gap-3">
          {[t("今日"), t("昨日"), t("それ以前")].filter((b) => shown.some((e) => bucket(e.last) === b)).map((b) => (
            <section key={b} className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{b}</h3>
              <ul className="flex flex-col gap-2">{shown.filter((e) => bucket(e.last) === b).map(renderEntry)}</ul>
            </section>
          ))}
        </div>
      ) : (
        <ul className="flex flex-col gap-2">{shown.map(renderEntry)}</ul>
      )}
    </div>
  );
}

/* ================================================================
   4. クイック設定
   ================================================================ */
const ACCENT_CHOICES = [
  "#0284c7",
  "#7c3aed",
  "#db2777",
  "#059669",
  "#d97706",
  "#dc2626",
  "#475569",
];

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}
interface WakeLockNavigator {
  wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
}

function SettingToggle(props: {
  label: string;
  desc?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-3 rounded bg-slate-100 dark:bg-slate-800 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{props.label}</div>
        {props.desc && <div className="text-xs text-slate-500 dark:text-slate-400">{props.desc}</div>}
      </div>
      <button
        role="switch"
        aria-checked={props.value}
        aria-label={props.label}
        onClick={() => props.onChange(!props.value)}
        className={`tap-dense relative h-6 w-11 shrink-0 rounded-full transition ${
          props.value ? "bg-sky-500" : "bg-slate-600"
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${
            props.value ? "left-[22px]" : "left-0.5"
          }`}
        />
      </button>
    </div>
  );
}

export function QuickSettingsApp() {
  const settings = useOsSettings();
  // Standard presets + supporter-exclusive wallpapers (locked
  // ones shown with a lock, 2026-12-13).
  const wpChoices = useWallpaperChoices(true);
  const { active } = useUsers();
  const hasPassword = userHasPassword(active.id);
  const [feedback, showFeedback] = useFeedback();
  const [recentAccents, setRecentAccents] = useLocal<string[]>("webos.quicksettings.recentAccents.v1", []);
  const [fontScale, setFontScale] = useLocal<number>("webos.quicksettings.fontScale.v1", 100);
  const [brightness, setBrightness] = useLocal<number>("webos.quicksettings.brightness.v1", 100);
  const [customAccent, setCustomAccent] = useState(settings.accent);
  const [importText, setImportText] = useState("");
  const [now, setNow] = useState(() => new Date());
  const [battery, setBattery] = useState("");
  const [online, setOnline] = useState(() => navigator.onLine);
  const [storageInfo, setStorageInfo] = useState("");
  const [importError, setImportError] = useState("");

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  const refreshDeviceInfo = async () => {
    // Shared battery read (lib/power, 2026-12-18 A-2).
    const b = await readBatteryOnce();
    setBattery(b ? `${Math.round(b.level * 100)}%${b.charging ? `（${t("充電中")}）` : ""}` : t("取得できませんでした"));
    try {
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        const used = est.usage ? (est.usage / 1024 / 1024).toFixed(1) : "?";
        const quota = est.quota ? (est.quota / 1024 / 1024).toFixed(0) : "?";
        setStorageInfo(`${used} MB / ${quota} MB`);
      } else {
        setStorageInfo(t("取得できませんでした"));
      }
    } catch {
      setStorageInfo(t("取得できませんでした"));
    }
  };
  useEffect(() => {
    void refreshDeviceInfo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyAccent = (color: string) => {
    updateSettings({ accent: color });
    setRecentAccents((prev) => [color, ...prev.filter((c) => c !== color)].slice(0, 8));
  };
  const cycleWallpaper = (dir: number) => {
    const idx = WALLPAPERS.findIndex((w) => w.id === settings.wallpaperId);
    const next = WALLPAPERS[(idx + dir + WALLPAPERS.length) % WALLPAPERS.length];
    updateSettings({ wallpaperId: next.id });
    showFeedback(t("壁紙を切り替えました"));
  };
  const settingsJson = JSON.stringify(
    {
      wallpaperId: settings.wallpaperId,
      accent: settings.accent,
      clock24h: settings.clock24h,
      showSeconds: settings.showSeconds,
      nightLight: settings.nightLight,
      shellMode: settings.shellMode,
      pinnedApps: settings.pinnedApps,
    },
    null,
    2,
  );
  const doImport = () => {
    setImportError("");
    try {
      const parsed = JSON.parse(importText) as Record<string, unknown>;
      const patch: Record<string, unknown> = {};
      if (typeof parsed.accent === "string" && /^#[0-9a-fA-F]{6}$/.test(parsed.accent)) patch.accent = parsed.accent;
      if (typeof parsed.wallpaperId === "string" && WALLPAPERS.some((w) => w.id === parsed.wallpaperId)) patch.wallpaperId = parsed.wallpaperId;
      if (typeof parsed.clock24h === "boolean") patch.clock24h = parsed.clock24h;
      if (typeof parsed.showSeconds === "boolean") patch.showSeconds = parsed.showSeconds;
      if (typeof parsed.nightLight === "boolean") patch.nightLight = parsed.nightLight;
      if (parsed.shellMode === "desktop" || parsed.shellMode === "phone") patch.shellMode = parsed.shellMode;
      if (Array.isArray(parsed.pinnedApps) && parsed.pinnedApps.every((x) => typeof x === "string")) patch.pinnedApps = parsed.pinnedApps;
      if (Object.keys(patch).length === 0) {
        setImportError(t("取り込める設定がありませんでした。"));
        return;
      }
      updateSettings(patch as Partial<typeof settings>);
      showFeedback(t("設定を取り込みました"));
    } catch {
      setImportError(t("JSONとして読み取れませんでした。"));
    }
  };

  // --- Wake Lock ---
  const wakeSupported =
    typeof navigator !== "undefined" &&
    "wakeLock" in navigator &&
    !!(navigator as Navigator & WakeLockNavigator).wakeLock;
  const [wakeOn, setWakeOn] = useState(false);
  const [wakeError, setWakeError] = useState("");
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  const releaseWake = async () => {
    const s = sentinelRef.current;
    sentinelRef.current = null;
    setWakeOn(false);
    if (s) {
      try {
        await s.release();
      } catch {
        /* already released */
      }
    }
  };

  const requestWake = async () => {
    setWakeError("");
    const nav = navigator as Navigator & WakeLockNavigator;
    if (!nav.wakeLock) {
      setWakeError(t("このブラウザは Wake Lock（画面スリープ防止）に対応していません。"));
      return;
    }
    try {
      const sentinel = await nav.wakeLock.request("screen");
      sentinelRef.current = sentinel;
      setWakeOn(true);
      sentinel.addEventListener?.("release", () => {
        if (sentinelRef.current === sentinel) {
          sentinelRef.current = null;
          setWakeOn(false);
        }
      });
      showFeedback(t("画面スリープ防止を有効にしました"));
    } catch {
      setWakeError(
        t("Wake Lock を有効にできませんでした。タブが裏側にある場合や、ブラウザの制限で拒否されることがあります。"),
      );
    }
  };

  useEffect(
    () => () => {
      const s = sentinelRef.current;
      sentinelRef.current = null;
      if (s) {
        s.release().catch(() => undefined);
      }
    },
    [],
  );

  // --- フルスクリーン ---
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => !!document.fullscreenElement);
  const [fsError, setFsError] = useState("");
  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = async () => {
    setFsError("");
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      setFsError(t("フルスクリーンの切り替えに失敗しました（ブラウザに拒否されました）。"));
    }
  };

  const clockText = now.toLocaleTimeString("ja-JP", { hour12: !settings.clock24h, hour: "2-digit", minute: "2-digit", second: settings.showSeconds ? "2-digit" : undefined });

  return (
    <div className={ROOT}>
      <div style={{ fontSize: `${fontScale}%`, filter: `brightness(${brightness}%)` }} className="flex flex-col gap-3">
      <AppHeader title={t("クイック設定")} />
      {feedback && <p className="text-sm font-semibold text-emerald-300">{feedback}</p>}

      <section className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("いまの状態")}</h3>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{t("現在時刻")}</div>
            <div className="text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">{clockText}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{now.toLocaleDateString("ja-JP")}</div>
          </div>
          <div className="rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{t("端末の状態")}</div>
            <div className="text-xs leading-5 text-slate-700 dark:text-slate-200">
              <div>{t("バッテリー:")} {battery || "—"}</div>
              <div>{t("ネットワーク:")} {online ? t("オンライン") : t("オフライン")}</div>
              <div>{t("ストレージ使用量:")} {storageInfo || "—"}</div>
              <div>{t("画面の向き:")} {typeof screen !== "undefined" && screen.orientation ? screen.orientation.type : "—"}</div>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} onClick={() => void refreshDeviceInfo()}>{t("端末情報を更新")}</button>
          <button
            className={BTN2}
            onClick={async () => {
              try {
                const so = screen.orientation as unknown as { lock?: (o: string) => Promise<void>; unlock?: () => void };
                if (document.fullscreenElement && so.lock) {
                  await so.lock("portrait");
                  showFeedback(t("画面の向きを固定しました"));
                } else {
                  showFeedback(t("向きの固定にはフルスクリーンが必要です"));
                }
              } catch {
                showFeedback(t("画面の向きを固定できませんでした"));
              }
            }}
          >
            {t("向きを縦に固定")}</button>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("表示・動作")}</h3>
        <SettingToggle
          label={t("スマホモード")}
          desc={t("ホーム画面グリッド＋ドックのスマホ風シェルに切り替えます")}
          value={settings.shellMode === "phone"}
          onChange={(v) => updateSettings({ shellMode: v ? "phone" : "desktop" })}
        />
        <SettingToggle
          label={t("ナイトライト")}
          desc={t("画面全体に暖色のオーバーレイをかけます")}
          value={settings.nightLight}
          onChange={(v) => updateSettings({ nightLight: v })}
        />
        <SettingToggle
          label={t("24時間表示")}
          desc={t("時計を24時間形式で表示します")}
          value={settings.clock24h}
          onChange={(v) => updateSettings({ clock24h: v })}
        />
        <SettingToggle
          label={t("秒を表示")}
          desc={t("時計に秒を表示します")}
          value={settings.showSeconds}
          onChange={(v) => updateSettings({ showSeconds: v })}
        />
        <div className="flex flex-col gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
          <label className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {t("このアプリの文字サイズ:")} {fontScale}%
            <input type="range" min={80} max={130} step={5} value={fontScale} onChange={(e) => setFontScale(Number(e.target.value))} className="mt-1 w-full accent-sky-500" />
          </label>
          <label className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {t("このアプリの明るさプレビュー:")} {brightness}%
            <input type="range" min={50} max={120} step={5} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} className="mt-1 w-full accent-sky-500" />
          </label>
        </div>
      </section>

      <section className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("アクセント色")}</h3>
        <div className="flex flex-wrap gap-2">
          {ACCENT_CHOICES.map((color) => (
            <button
              key={color}
              onClick={() => applyAccent(color)}
              aria-label={t("アクセント色 {color}", { "color": color })}
              className={`h-9 w-9 rounded-full transition ${
                settings.accent === color
                  ? "ring-2 ring-white ring-offset-2 ring-offset-slate-900"
                  : "ring-1 ring-white/30 hover:scale-110"
              }`}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="color" value={customAccent} onChange={(e) => setCustomAccent(e.target.value)} className="h-9 w-14 rounded bg-slate-100 dark:bg-slate-800 ring-1 ring-slate-300 dark:ring-slate-700" aria-label={t("好きな色を選ぶ")} />
          <button className={BTN} onClick={() => applyAccent(customAccent)}>{t("この色を使う")}</button>
          <button
            className={BTN2}
            onClick={() => applyAccent(ACCENT_CHOICES[Math.floor(Math.random() * ACCENT_CHOICES.length)])}
          >
            {t("ランダム")}</button>
          <button
            className={BTN2}
            onClick={async () => {
              if (await copyText(settings.accent)) showFeedback(t("現在の色をコピーしました"));
            }}
          >
            {settings.accent} {t("をコピー")}</button>
        </div>
        {recentAccents.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("最近使った色:")}</span>
            {recentAccents.map((c) => (
              <button key={c} onClick={() => applyAccent(c)} aria-label={c} className="h-6 w-6 rounded-full ring-1 ring-white/30" style={{ backgroundColor: c }} />
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("壁紙プリセット")}</h3>
        <div className="flex flex-wrap gap-2">
          {wpChoices.map(({ preset: w, locked }) => (
            <button
              key={w.id}
              disabled={locked}
              onClick={() => updateSettings({ wallpaperId: w.id })}
              className={`rounded px-3 py-2 text-sm text-white ring-1 ${w.className} ${
                settings.wallpaperId === w.id && !settings.wallpaperImage
                  ? "ring-2 ring-white"
                  : "ring-white/20 hover:ring-white/60"
              } ${locked ? "cursor-not-allowed opacity-60" : ""}`}
            >
              {locked ? (<span className="inline-flex items-center gap-1"><LucideGlyph name="lock-keyhole" size={12} />{t("限定壁紙（未解除）")}</span>) : w.name}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} onClick={() => cycleWallpaper(-1)}>{t("前の壁紙")}</button>
          <button className={BTN2} onClick={() => cycleWallpaper(1)}>{t("次の壁紙")}</button>
          <button
            className={BTN2}
            onClick={() => {
              const w = WALLPAPERS[Math.floor(Math.random() * WALLPAPERS.length)];
              updateSettings({ wallpaperId: w.id });
              showFeedback(t("壁紙を切り替えました"));
            }}
          >
            {t("ランダムな壁紙")}</button>
        </div>
        {settings.wallpaperImage && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t("現在はカスタム壁紙画像が適用されています。プリセットを選ぶとそちらに切り替わります。")}</p>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("画面")}</h3>
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{t("画面スリープ防止（Wake Lock）")}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {wakeSupported
                ? wakeOn
                  ? t("有効中：画面が自動で消えません")
                  : t("無効：端末の設定どおりに画面が消えます")
                : t("このブラウザは非対応です")}
            </div>
          </div>
          {wakeSupported &&
            (wakeOn ? (
              <button className={BTN2} onClick={releaseWake}>
                {t("解放する")}</button>
            ) : (
              <button className={BTN} onClick={requestWake}>
                {t("有効にする")}</button>
            ))}
        </div>
        {wakeError && (
          <p className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-200">{wakeError}</p>
        )}
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{t("フルスクリーン")}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {t("現在:")}{isFullscreen ? t("フルスクリーン中") : t("通常表示")}
            </div>
          </div>
          <button className={BTN} onClick={toggleFullscreen}>
            {isFullscreen ? t("終了する") : t("全画面にする")}
          </button>
        </div>
        {fsError && (
          <p className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-200">{fsError}</p>
        )}
      </section>

      <section className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("設定の書き出し・取り込み")}</h3>
        <textarea className={`${IN} min-h-28 resize-y font-mono text-xs`} value={importText || settingsJson} onChange={(e) => setImportText(e.target.value)} aria-label={t("設定JSON")} />
        {importError && <p className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-200">{importError}</p>}
        <div className="flex flex-wrap gap-2">
          <button
            className={BTN2}
            onClick={async () => {
              if (await copyText(settingsJson)) showFeedback(t("設定をコピーしました"));
            }}
          >
            {t("設定をコピー")}</button>
          <button
            className={BTN2}
            onClick={() => {
              const blob = new Blob([settingsJson], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = "quick-settings.json";
              document.body.appendChild(a);
              a.click();
              a.remove();
              setTimeout(() => URL.revokeObjectURL(url), 5000);
              showFeedback(t("設定をファイルに書き出しました"));
            }}
          >
            {t("設定を書き出す")}</button>
          <button className={BTN} onClick={doImport} disabled={!importText.trim()}>{t("上の内容を取り込む")}</button>
          <button
            className={BTN2}
            onClick={() => {
              updateSettings({
                shellMode: "desktop",
                nightLight: false,
                clock24h: true,
                showSeconds: true,
                accent: "#0284c7",
                wallpaperId: "midnight",
                pinnedApps: ["browser", "files", "terminal", "linux", "settings", "appstore"],
              });
              setFontScale(100);
              setBrightness(100);
              showFeedback(t("設定を初期値に戻しました"));
            }}
          >
            {t("初期値に戻す")}</button>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t("ピン留め中のアプリ:")} {settings.pinnedApps.length}{t("件")}
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("ユーザー")}</h3>
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
          <NamedIcon name={active.icon} size={24} />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{active.name}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {t("パスワード:")}{hasPassword ? t("設定済み") : t("未設定")}
            </div>
          </div>
          <button
            className={BTN}
            onClick={() => {
              lockNow();
              showFeedback(t("ロックしました"));
            }}
          >
            {<I18nText jp={"ロック"} />}</button>
        </div>
      </section>
      </div>
    </div>
  );
}

/* ================================================================
   5. バックアップと復元
   ================================================================ */
interface BackupFile {
  app: string;
  version: number;
  exportedAt: string;
  data: Record<string, string>;
  checksum?: string;
  /**
   * Wave 5: virtual files (IndexedDB VFS) bundled with the backup.
   * Absent in v1 files; v1 parsers ignore the field, so a v2 file
   * still restores its localStorage data in older builds. Bookmarks
   * need no separate section: they live in localStorage
   * (webos.bookmarks) and are already part of `data`.
   */
  vfs?: BackupVfsEntry[];
}

interface BackupVfsEntry {
  id: string;
  name: string;
  folder: string;
  content: string;
  updatedAt: number;
  encoding?: "base64";
  mime?: string;
}

interface BackupLogEntry {
  id: string;
  kind: string;
  at: number;
  count: number;
  detail: string;
}

interface BackupSnapshot {
  at: number;
  data: Record<string, string>;
}

const BK_SNAPSHOT_KEY = "webos.backupSnapshot.v1";
const BK_CARD = "rounded-xl bg-slate-800/70 px-3 py-3 ring-1 ring-slate-300 dark:ring-slate-700 flex flex-col gap-2";
const BK_H3 = "text-sm font-semibold text-slate-900 dark:text-slate-100";

function bkChecksum(data: Record<string, string>): string {
  const keys = Object.keys(data).sort();
  const s = keys.map((k) => `${k}=${data[k]}`).join("\n");
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `0000000${(h >>> 0).toString(16)}`.slice(-8);
}

function bkDownload(name: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function bkSize(text: string): string {
  return `${(text.length / 1024).toFixed(1)} KB`;
}

export function BackupApp() {
  const [, setTick] = useState(0);
  const [feedback, showFeedback] = useFeedback();
  const [error, setError] = useState("");
  const [pending, setPending] = useState<{
    name: string;
    entries: [string, string][];
    exportedAt: string;
    checksumOk: boolean | null;
    vfs: BackupVfsEntry[];
    encrypted: boolean;
  } | null>(null);
  const [exportEncrypted, setExportEncrypted] = useState(true);
  const [exportPw, setExportPw] = useState("");
  const [exportPw2, setExportPw2] = useState("");
  const [pendingEncrypted, setPendingEncrypted] = useState<{ text: string; name: string } | null>(null);
  const [importPw, setImportPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [vfsInfo, setVfsInfo] = useState<{ total: number; locked: number } | null>(null);
  const [imported, setImported] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [selected, setSelected] = useState<string[] | null>(null);
  const [keyFilter, setKeyFilter] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [deleteKey, setDeleteKey] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [storageEst, setStorageEst] = useState<string>("");
  const [log, setLog] = useLocal<BackupLogEntry[]>("webos.backupLog.v1", []);
  const [snapshot, setSnapshot] = useLocal<BackupSnapshot | null>(BK_SNAPSHOT_KEY, null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const keys = listCurrentUserKeys();
  const sizeOf = (k: string) => (rawGetItem(namespacedKey(k)) ?? "").length;
  let totalChars = 0;
  for (const k of keys) totalChars += k.length + sizeOf(k);
  const totalKb = (totalChars / 1024).toFixed(1);
  const currentData = (): Record<string, string> => {
    const data: Record<string, string> = {};
    for (const k of listCurrentUserKeys()) {
      const v = rawGetItem(namespacedKey(k));
      if (v !== null) data[k] = v;
    }
    return data;
  };
  const currentChecksum = bkChecksum(currentData());
  const effectiveSelected = selected === null ? keys : selected.filter((k) => keys.includes(k));

  useEffect(() => {
    let alive = true;
    const est = (navigator as Navigator & { storage?: { estimate?: () => Promise<{ usage?: number; quota?: number }> } }).storage?.estimate;
    if (est) {
      est()
        .then((r) => {
          if (!alive) return;
          const u = r.usage ?? 0;
          const q = r.quota ?? 0;
          setStorageEst(
            q > 0
              ? `${(u / 1024 / 1024).toFixed(1)} MB / ${(q / 1024 / 1024).toFixed(0)} MB`
              : `${(u / 1024 / 1024).toFixed(1)} MB`,
          );
        })
        .catch(() => undefined);
    }
    return () => {
      alive = false;
    };
  }, []);

  const addLog = (kind: string, count: number, detail: string) => {
    setLog((prev) =>
      [
        { id: `b-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`, kind, at: Date.now(), count, detail },
        ...prev,
      ].slice(0, 50),
    );
  };

  /* Wave 5: count the virtual files once so the overview can say
   * honestly how many will ride along (and how many are sealed by
   * the data vault and therefore cannot be read right now). */
  useEffect(() => {
    let alive = true;
    vfsList()
      .then((files) => {
        if (!alive) return;
        setVfsInfo({ total: files.length, locked: files.filter((f) => f.locked).length });
      })
      .catch(() => {
        if (alive) setVfsInfo({ total: 0, locked: 0 });
      });
    return () => {
      alive = false;
    };
  }, []);

  /** Collect the VFS entries for export. Vault-sealed files whose
   * content cannot be decrypted right now are skipped and counted —
   * exporting their empty placeholder would silently lose data. */
  const collectVfs = async (): Promise<{ entries: BackupVfsEntry[]; skippedLocked: number }> => {
    try {
      const files = await vfsList();
      const entries: BackupVfsEntry[] = [];
      let skippedLocked = 0;
      for (const f of files) {
        if (f.locked) {
          skippedLocked++;
          continue;
        }
        entries.push({
          id: f.id,
          name: f.name,
          folder: f.folder,
          content: f.content,
          updatedAt: f.updatedAt,
          ...(f.encoding ? { encoding: f.encoding } : {}),
          ...(f.mime ? { mime: f.mime } : {}),
        });
      }
      return { entries, skippedLocked };
    } catch {
      return { entries: [], skippedLocked: 0 };
    }
  };

  const buildPayload = (data: Record<string, string>, vfs: BackupVfsEntry[]): BackupFile => ({
    app: "web-os",
    version: 2,
    exportedAt: new Date().toISOString(),
    data,
    checksum: bkChecksum(data),
    ...(vfs.length > 0 ? { vfs } : {}),
  });

  const selectedData = (): Record<string, string> => {
    const all = currentData();
    const data: Record<string, string> = {};
    for (const k of effectiveSelected) {
      if (k === BK_SNAPSHOT_KEY) continue;
      if (all[k] !== undefined) data[k] = all[k];
    }
    return data;
  };

  const doExport = async () => {
    setError("");
    const data = selectedData();
    if (Object.keys(data).length === 0) {
      setError(t("エクスポートするデータが選択されていません。"));
      return;
    }
    if (exportEncrypted) {
      if (exportPw.length < 8) {
        setError(t("暗号化パスワードは8文字以上にしてください。"));
        return;
      }
      if (exportPw !== exportPw2) {
        setError(t("暗号化パスワードが確認入力と一致しません。"));
        return;
      }
    }
    setBusy(true);
    try {
      const { entries: vfsEntries, skippedLocked } = await collectVfs();
      const payload = buildPayload(data, vfsEntries);
      const plain = JSON.stringify(payload, null, 2);
      const stamp = new Date().toISOString().slice(0, 10);
      if (exportEncrypted) {
        const envelope = await encryptBackupText(plain, exportPw);
        bkDownload(`webos-backup-encrypted-${stamp}.json`, envelope, "application/json");
      } else {
        bkDownload(`webos-backup-${stamp}.json`, plain, "application/json");
      }
      addLog(
        "export",
        Object.keys(data).length + vfsEntries.length,
        exportEncrypted ? t("暗号化してファイルへエクスポート") : t("ファイルへエクスポート"),
      );
      postNotification(
        t("バックアップ"),
        t("エクスポート完了"),
        t("{count}件のデータをバックアップファイルに書き出しました。", { "count": Object.keys(data).length }),
      );
      showFeedback(
        skippedLocked > 0
          ? t("エクスポートしました（データ{count}件＋仮想ファイル{vfs}件）。暗号化ロック中の仮想ファイル {locked} 件は含められませんでした。", { "count": Object.keys(data).length, "vfs": vfsEntries.length, "locked": skippedLocked })
          : t("エクスポートしました（データ{count}件＋仮想ファイル{vfs}件）", { "count": Object.keys(data).length, "vfs": vfsEntries.length }),
      );
      beep(880, 0.08, "sine", 0.1);
    } catch {
      setError(t("エクスポートに失敗しました。"));
    } finally {
      setBusy(false);
    }
  };

  const doCopyJson = async () => {
    const data = selectedData();
    if (Object.keys(data).length === 0) {
      setError(t("エクスポートするデータが選択されていません。"));
      return;
    }
    if (exportEncrypted) {
      setError(t("暗号化したバックアップはクリップボードにはコピーできません。ファイルで書き出してください。"));
      return;
    }
    const { entries: vfsEntries } = await collectVfs();
    if (await copyText(JSON.stringify(buildPayload(data, vfsEntries), null, 2))) {
      showFeedback(t("バックアップJSONをコピーしました"));
      addLog("export", Object.keys(data).length + vfsEntries.length, t("クリップボードへコピー"));
    } else {
      setError(t("コピーに失敗しました。ブラウザの権限を確認してください。"));
    }
  };

  const parseBackup = (text: string, name: string) => {
    setError("");
    setPending(null);
    setImported(false);
    if (isEncryptedBackup(text)) {
      setPendingEncrypted({ text, name });
      return;
    }
    setPendingEncrypted(null);
    parsePlainBackup(text, name, false);
  };

  const parsePlainBackup = (text: string, name: string, encrypted: boolean) => {
    try {
      const parsed = JSON.parse(text) as Partial<BackupFile>;
      if (
        !parsed ||
        typeof parsed !== "object" ||
        parsed.app !== "web-os" ||
        !parsed.data ||
        typeof parsed.data !== "object" ||
        Array.isArray(parsed.data)
      ) {
        setError(t("Web OS のバックアップファイルではないようです（形式が一致しません）。"));
        return;
      }
      const entries = Object.entries(parsed.data as Record<string, unknown>);
      if (entries.some(([, v]) => typeof v !== "string")) {
        setError(t("バックアップ内のデータ形式が不正です（値が文字列でない項目があります）。"));
        return;
      }
      if (entries.some(([k]) => !isRestorableBackupKey(k))) {
        setError(t("バックアップ内に復元できないキーが含まれています（システム領域や他のユーザーの領域は復元できません）。"));
        return;
      }
      const data = parsed.data as Record<string, string>;
      const checksumOk =
        typeof parsed.checksum === "string" ? parsed.checksum === bkChecksum(data) : null;
      const vfs: BackupVfsEntry[] = Array.isArray(parsed.vfs)
        ? parsed.vfs.filter(
            (f): f is BackupVfsEntry =>
              !!f &&
              typeof f === "object" &&
              typeof f.id === "string" &&
              typeof f.name === "string" &&
              typeof f.content === "string",
          )
        : [];
      setPending({
        name,
        entries: entries as [string, string][],
        exportedAt: typeof parsed.exportedAt === "string" ? parsed.exportedAt : "",
        checksumOk,
        vfs,
        encrypted,
      });
    } catch {
      setError(t("ファイルを読み込めませんでした。JSON ファイルを選んでください。"));
    }
  };

  const decryptPending = async () => {
    if (!pendingEncrypted) return;
    if (!importPw) {
      setError(t("復号パスワードを入力してください。"));
      return;
    }
    setBusy(true);
    try {
      const plain = await decryptBackupText(pendingEncrypted.text, importPw);
      const { name } = pendingEncrypted;
      setPendingEncrypted(null);
      setImportPw("");
      parsePlainBackup(plain, name, true);
    } catch {
      setError(t("復号できませんでした。パスワードが違うか、ファイルが壊れています。"));
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (file: File) => {
    try {
      parseBackup(await file.text(), file.name);
    } catch {
      setError(t("ファイルを読み込めませんでした。JSON ファイルを選んでください。"));
    }
  };

  const pendingDiff = (() => {
    if (!pending) return { fresh: 0, overwrite: 0, same: 0 };
    let fresh = 0;
    let overwrite = 0;
    let same = 0;
    for (const [k, v] of pending.entries) {
      const cur = rawGetItem(namespacedKey(k));
      if (cur === null) fresh++;
      else if (cur === v) same++;
      else overwrite++;
    }
    return { fresh, overwrite, same };
  })();

  const doImport = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      if (importMode === "replace") {
        for (const k of listCurrentUserKeys()) {
          try {
            localStorage.removeItem(k);
          } catch {
            /* ignore */
          }
        }
      }
      for (const [k, v] of pending.entries) {
        rawSetItem(namespacedKey(k), v);
      }
      /* Virtual files: merge writes every bundled file; replace
       * first removes the current files the backup does not carry. */
      let vfsOk = 0;
      let vfsFailed = 0;
      if (pending.vfs.length > 0 || importMode === "replace") {
        try {
          const current = await vfsList();
          if (importMode === "replace") {
            const keep = new Set(pending.vfs.map((f) => f.id));
            for (const f of current) {
              if (!keep.has(f.id)) {
                try {
                  await vfsDelete(f.id);
                } catch {
                  /* ignore */
                }
              }
            }
          }
          for (const f of pending.vfs) {
            try {
              const file: VFile = {
                id: f.id,
                name: f.name,
                folder: typeof f.folder === "string" ? f.folder : "",
                content: f.content,
                updatedAt: typeof f.updatedAt === "number" ? f.updatedAt : Date.now(),
                ...(f.encoding ? { encoding: f.encoding } : {}),
                ...(f.mime ? { mime: f.mime } : {}),
              };
              await vfsPut(file);
              vfsOk++;
            } catch {
              vfsFailed++;
            }
          }
        } catch {
          vfsFailed += pending.vfs.length;
        }
      }
      const count = pending.entries.length;
      addLog("import", count + vfsOk, importMode === "replace" ? t("全て置き換えて復元") : t("上書きマージで復元"));
      setPending(null);
      setImported(true);
      setTick((v) => v + 1);
      postNotification(t("バックアップ"), t("復元完了"), t("{count}件のデータを復元しました。", { "count": count }));
      showFeedback(
        vfsFailed > 0
          ? t("{count}件を復元しました。仮想ファイル {failed} 件は復元できませんでした（暗号化ロック中など）。再読み込みで反映されます。", { "count": count, "failed": vfsFailed })
          : t("{count}件を復元しました。再読み込みで反映されます。", { "count": count }),
      );
      beep(880, 0.08, "sine", 0.1);
    } finally {
      setBusy(false);
    }
  };

  const doSnapshot = () => {
    const all = currentData();
    const data: Record<string, string> = {};
    for (const k of Object.keys(all)) {
      if (k !== BK_SNAPSHOT_KEY) data[k] = all[k];
    }
    setSnapshot({ at: Date.now(), data });
    addLog("snapshot", Object.keys(data).length, t("スナップショットを作成"));
    showFeedback(t("スナップショットを作成しました（{count}件）", { "count": Object.keys(data).length }));
    beep(880, 0.08, "sine", 0.1);
  };

  const doRestoreSnapshot = () => {
    if (!snapshot) return;
    for (const [k, v] of Object.entries(snapshot.data)) {
      rawSetItem(namespacedKey(k), v);
    }
    addLog("import", Object.keys(snapshot.data).length, t("スナップショットから復元"));
    setImported(true);
    setTick((v) => v + 1);
    showFeedback(t("スナップショットから復元しました。再読み込みで反映されます。"));
  };

  const doDeleteKey = (k: string) => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
    addLog("delete", 1, k);
    setDeleteKey(null);
    setSelected((prev) => (prev === null ? prev : prev.filter((x) => x !== k)));
    setTick((v) => v + 1);
    showFeedback(t("キー「{name}」を削除しました", { "name": k }));
  };

  const doWipe = () => {
    postNotification(t("バックアップ"), t("データ全消去"), t("現在のユーザーのデータを全て消去しました。"));
    localStorage.clear();
    location.reload();
  };

  const toggleKey = (k: string) => {
    const cur = effectiveSelected;
    setSelected(cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]);
  };

  const visibleKeys = keys.filter((k) => !keyFilter || k.toLowerCase().includes(keyFilter.toLowerCase()));

  return (
    <div className={ROOT}>
      <AppHeader title={t("バックアップと復元")} />
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {t("現在のユーザーの Web OS データ（設定・メモ・ゲーム記録など）を、JSON ファイルに書き出したり読み込んだりできます。")}</p>

      <section className={BK_CARD}>
        <h3 className={BK_H3}>{t("データの概要")}</h3>
        <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <div className="rounded-lg bg-slate-100 dark:bg-slate-900/70 px-2 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{t("保存データ")}</div>
            <div className="font-semibold text-slate-900 dark:text-slate-100">{keys.length} {t("件")}</div>
          </div>
          <div className="rounded-lg bg-slate-100 dark:bg-slate-900/70 px-2 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{t("合計サイズ")}</div>
            <div className="font-semibold text-slate-900 dark:text-slate-100">{t("約")} {totalKb} KB</div>
          </div>
          <div className="rounded-lg bg-slate-100 dark:bg-slate-900/70 px-2 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{t("チェックサム")}</div>
            <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">{currentChecksum}</div>
          </div>
          <div className="rounded-lg bg-slate-100 dark:bg-slate-900/70 px-2 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{t("ブラウザ保存領域")}</div>
            <div className="font-semibold text-slate-900 dark:text-slate-100">{storageEst || t("取得できませんでした")}</div>
          </div>
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {t("※ 仮想ファイル（IndexedDB）もバックアップに含まれます")}
          {vfsInfo
            ? t("（現在 {total} 件", { "total": vfsInfo.total }) +
              (vfsInfo.locked > 0 ? t("、うち暗号化ロック中 {locked} 件は書き出せません", { "locked": vfsInfo.locked }) : "") +
              "）"
            : ""}
          {t("。ブックマークは保存データ（webos.bookmarks）に含まれるため一緒に書き出されます。")}</span>
      </section>

      {feedback && <p className="text-sm font-semibold text-emerald-300">{feedback}</p>}
      {error && (
        <p className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-200">{error}</p>
      )}

      <section className={BK_CARD}>
        <h3 className={BK_H3}>{t("エクスポート")}</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t("下のキー一覧でチェックした項目だけを書き出します（初期状態は全選択）。スナップショット本体は書き出し対象から除きます。")}</p>
        <label className="flex items-center gap-1.5 text-sm">
          <Switch checked={exportEncrypted} onChange={(v) => setExportEncrypted(v)} />
          {t("パスワードで暗号化する（推奨）")}</label>
        {exportEncrypted && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <input
                className={`${IN} min-w-40 flex-1`}
                type="password"
                value={exportPw}
                onChange={(e) => setExportPw(e.target.value)}
                placeholder={t("暗号化パスワード（8文字以上）")}
                aria-label={t("暗号化パスワード")}
                autoComplete="new-password"
              />
              <input
                className={`${IN} min-w-40 flex-1`}
                type="password"
                value={exportPw2}
                onChange={(e) => setExportPw2(e.target.value)}
                placeholder={t("パスワード（確認）")}
                aria-label={t("パスワード（確認）")}
                autoComplete="new-password"
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("暗号化方式: AES-256-GCM（鍵はパスワードから PBKDF2 で生成）。パスワードを忘れると復元できません。平文で書き出す場合は上のスイッチを切ってください。")}</p>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button className={BTN} onClick={() => void doExport()} disabled={busy}>
            {t("バックアップをダウンロード")}</button>
          <button className={BTN2} onClick={() => void doCopyJson()}>
            {t("JSONをコピー")}</button>
          <span className="self-center text-xs text-slate-500 dark:text-slate-400">
            {t("選択中:")} {effectiveSelected.filter((k) => k !== BK_SNAPSHOT_KEY).length} {t("件")}</span>
        </div>
      </section>

      <section className={BK_CARD}>
        <h3 className={BK_H3}>{t("インポート（復元）")}</h3>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onFile(f);
            e.target.value = "";
          }}
        />
        <div
          className={`rounded-lg border-2 border-dashed px-3 py-3 text-center text-sm ${dragOver ? "border-sky-400 bg-sky-950/50 text-sky-200" : "border-slate-600 text-slate-500 dark:text-slate-400"}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void onFile(f);
          }}
        >
          {t("バックアップファイルをここにドロップしても読み込めます")}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} onClick={() => fileRef.current?.click()}>
            {t("バックアップファイルを選ぶ")}</button>
          <button className={BTN2} onClick={() => setShowPaste((v) => !v)}>
            {t("JSONを貼り付けて復元")}</button>
        </div>
        {showPaste && (
          <div className="flex flex-col gap-2">
            <textarea
              className={`${IN} min-h-24 resize-y font-mono text-xs`}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={t("バックアップJSONをここに貼り付け")}
              aria-label={t("バックアップJSONをここに貼り付け")}
            />
            <div>
              <button
                className={BTN}
                disabled={!pasteText.trim()}
                onClick={() => parseBackup(pasteText, t("貼り付けたJSON"))}
              >
                {t("貼り付け内容を読み込む")}</button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-3 text-sm">
          <label className="flex items-center gap-1.5">
            <input type="radio" name="bk-import-mode" checked={importMode === "merge"} onChange={() => setImportMode("merge")} className="h-4 w-4 accent-sky-500" />
            {t("上書きマージ（既存データは残す）")}</label>
          <label className="flex items-center gap-1.5">
            <input type="radio" name="bk-import-mode" checked={importMode === "replace"} onChange={() => setImportMode("replace")} className="h-4 w-4 accent-sky-500" />
            {t("全て置き換え（既存データを消してから復元）")}</label>
        </div>
        {pendingEncrypted && (
          <div className="flex flex-col gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/70 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
            <p className="text-sm text-amber-200">
              「{pendingEncrypted.name}{t("」はパスワードで暗号化されたバックアップです。復号するには書き出し時のパスワードが必要です。")}</p>
            <div className="flex flex-wrap gap-2">
              <input
                className={`${IN} min-w-40 flex-1`}
                type="password"
                value={importPw}
                onChange={(e) => setImportPw(e.target.value)}
                placeholder={t("復号パスワード")}
                aria-label={t("復号パスワード")}
                autoComplete="current-password"
              />
              <button className={BTN} onClick={() => void decryptPending()} disabled={busy || !importPw}>
                {t("復号して読み込む")}</button>
              <button
                className={BTN2}
                onClick={() => {
                  setPendingEncrypted(null);
                  setImportPw("");
                }}
              >
                {t("やめる")}</button>
            </div>
          </div>
        )}
        {pending && (
          <div className="flex flex-col gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/70 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
            <p className="text-sm text-amber-200">
              「{pending.name}{t("」に")}{pending.entries.length} {t("件のデータがあります。復元すると同名のキーは上書きされます。")}</p>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-emerald-900/70 px-2 py-0.5 text-emerald-200">{t("新規")} {pendingDiff.fresh}</span>
              <span className="rounded-full bg-amber-900/70 px-2 py-0.5 text-amber-200">{t("上書き")} {pendingDiff.overwrite}</span>
              <span className="rounded-full bg-slate-700 px-2 py-0.5 text-slate-200">{t("変更なし")} {pendingDiff.same}</span>
              {pending.exportedAt && (
                <span className="rounded-full bg-slate-700 px-2 py-0.5 text-slate-200">
                  {t("作成日時:")} {fmtTime(new Date(pending.exportedAt).getTime())}</span>
              )}
              {pending.checksumOk === true && (
                <span className="rounded-full bg-emerald-900/70 px-2 py-0.5 text-emerald-200">{<I18nText jp={"チェックサム一致"} />}</span>
              )}
              {pending.checksumOk === false && (
                <span className="rounded-full bg-red-900/70 px-2 py-0.5 text-red-200">{t("チェックサム不一致（改変の可能性）")}</span>
              )}
              {pending.checksumOk === null && (
                <span className="rounded-full bg-slate-700 px-2 py-0.5 text-slate-200">{t("チェックサムなし（旧形式）")}</span>
              )}
              {pending.encrypted && (
                <span className="rounded-full bg-sky-900/70 px-2 py-0.5 text-sky-200">{t("暗号化バックアップ（復号済み）")}</span>
              )}
              {pending.vfs.length > 0 && (
                <span className="rounded-full bg-slate-700 px-2 py-0.5 text-slate-200">
                  {t("仮想ファイル")} {pending.vfs.length} {t("件")}</span>
              )}
            </div>
            <ul className="max-h-40 overflow-auto text-xs text-slate-600 dark:text-slate-300">
              {pending.entries.map(([k, v]) => {
                const cur = rawGetItem(namespacedKey(k));
                const st = cur === null ? t("新規") : cur === v ? t("変更なし") : t("上書き");
                return (
                  <li key={k} className="flex items-center gap-2 py-0.5">
                    <span className="min-w-0 flex-1 truncate font-mono">{k}</span>
                    <span className="shrink-0 text-slate-900 dark:text-slate-500">{bkSize(v)}</span>
                    <span className="shrink-0">{st}</span>
                  </li>
                );
              })}
            </ul>
            <div>
              <button className={BTN} onClick={() => void doImport()} disabled={busy}>
                {pending.entries.length}{t("件を復元する")}</button>
            </div>
          </div>
        )}
        {imported && (
          <div className="flex flex-wrap items-center gap-2 rounded bg-slate-100 dark:bg-slate-900/70 px-3 py-2 text-sm ring-1 ring-slate-300 dark:ring-slate-700">
            <span>{t("復元が完了しました。反映には再読み込みが必要です。")}</span>
            <button className={BTN} onClick={() => location.reload()}>
              {t("再読み込み")}</button>
          </div>
        )}
      </section>

      <section className={BK_CARD}>
        <h3 className={BK_H3}>{t("クイックスナップショット")}</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t("この端末内に1件だけ、今の状態を丸ごと控えておけます。実験前に取っておくと安心です。")}{t("※ スナップショットは保存データのみで、仮想ファイルは含まれません（仮想ファイルも残す場合は上のエクスポートを使ってください）。")}</p>
        {snapshot ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-slate-700 dark:text-slate-200">
              {fmtTime(snapshot.at)} ／ {Object.keys(snapshot.data).length} {t("件")}</span>
            <button className={BTN} onClick={doRestoreSnapshot}>
              {t("スナップショットから復元")}</button>
            <button className={BTN2} onClick={doSnapshot}>
              {t("取り直す")}</button>
            <button
              className={BTN2}
              onClick={() => {
                setSnapshot(null);
                showFeedback(t("スナップショットを削除しました"));
              }}
            >
              {t("スナップショットを削除")}</button>
          </div>
        ) : (
          <div>
            <button className={BTN} onClick={doSnapshot}>
              {t("今の状態をスナップショットに保存")}</button>
          </div>
        )}
      </section>

      <section className={BK_CARD}>
        <h3 className={BK_H3}>{t("キー一覧")}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <input
            className={`${IN} min-w-0 flex-1`}
            placeholder={t("キーを検索")}
            value={keyFilter}
            onChange={(e) => setKeyFilter(e.target.value)}
            aria-label={t("キーを検索")}
          />
          <button className={BTN2} onClick={() => setSelected([...keys])}>
            {t("全選択")}</button>
          <button className={BTN2} onClick={() => setSelected([])}>
            {t("全解除")}</button>
        </div>
        {visibleKeys.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("該当するキーがありません。")}</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {visibleKeys.map((k) => {
              const v = rawGetItem(namespacedKey(k)) ?? "";
              return (
                <li key={k} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/70 px-2 py-1.5 ring-1 ring-slate-300 dark:ring-slate-700">
                  <input
                    type="checkbox"
                    checked={effectiveSelected.includes(k)}
                    onChange={() => toggleKey(k)}
                    className="h-4 w-4 shrink-0 accent-sky-500"
                    aria-label={k}
                  />
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-800 dark:text-slate-100" title={k}>{k}</span>
                  <span className="shrink-0 text-xs text-slate-900 dark:text-slate-500">{bkSize(v)}</span>
                  <button
                    className="shrink-0 rounded bg-slate-200 dark:bg-slate-700 px-2 py-0.5 text-xs text-slate-700 dark:text-slate-100 hover:bg-slate-300 dark:hover:bg-slate-600"
                    onClick={async () => {
                      if (await copyText(v)) showFeedback(t("値をコピーしました"));
                      else showFeedback(t("コピーに失敗しました"));
                    }}
                  >
                    {t("値をコピー")}</button>
                  {deleteKey === k ? (
                    <>
                      <button
                        className="shrink-0 rounded bg-red-600 px-2 py-0.5 text-xs font-bold text-white hover:bg-red-500"
                        onClick={() => doDeleteKey(k)}
                      >
                        {t("本当に削除")}</button>
                      <button className={BTN2} onClick={() => setDeleteKey(null)}>
                        {t("やめる")}</button>
                    </>
                  ) : (
                    <button
                      className="shrink-0 rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-red-800"
                      onClick={() => setDeleteKey(k)}
                    >
                      {t("削除")}</button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={BK_CARD}>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className={BK_H3}>{t("操作履歴")}</h3>
          {log.length > 0 && (
            <button className={`${BTN2} ml-auto`} onClick={() => setLog([])}>
              {t("履歴を消す")}</button>
          )}
        </div>
        {log.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("まだ操作履歴はありません。")}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-xs text-slate-600 dark:text-slate-300">
            {log.slice(0, 20).map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-slate-900 dark:text-slate-500">{fmtTime(e.at)}</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">{e.detail}</span>
                <span className="text-slate-900 dark:text-slate-500">{e.count} {t("件")}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2 rounded-xl bg-red-950/50 px-3 py-3 ring-1 ring-red-800">
        <h3 className="text-sm font-semibold text-red-200">{t("危険ゾーン：データ全消去")}</h3>
        <p className="text-sm text-red-100/80">
          {t("現在のユーザーの Web OS データを全て消去します。他のユーザーのデータは消えません。元に戻せません。")}</p>
        {!confirmWipe ? (
          <div>
            <button
              className="rounded bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-600"
              onClick={() => setConfirmWipe(true)}
            >
              {t("全消去する…")}</button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-red-200">{t("本当に全て消去しますか？")}</span>
            <button
              className="rounded bg-red-600 px-3 py-1.5 text-sm font-bold text-white hover:bg-red-500"
              onClick={doWipe}
            >
              {t("本当に消去する")}</button>
            <button className={BTN2} onClick={() => setConfirmWipe(false)}>
              {t("キャンセル")}</button>
          </div>
        )}
      </section>
    </div>
  );
}

/* ================================================================
   6. 付箋メモ
   ================================================================ */
interface StickyNote {
  id: string;
  text: string;
  color: string;
  pinned?: boolean;
  updatedAt?: number;
}
const STICKY_COLORS: { id: string; bg: string; name: string }[] = [
  { id: "yellow", bg: "#fde68a", name: t("黄") },
  { id: "pink", bg: "#fbcfe8", name: t("ピンク") },
  { id: "blue", bg: "#bfdbfe", name: t("青") },
  { id: "green", bg: "#bbf7d0", name: t("緑") },
  { id: "orange", bg: "#fed7aa", name: t("オレンジ") },
  { id: "purple", bg: "#e9d5ff", name: t("紫") },
  { id: "gray", bg: "#e5e7eb", name: t("グレー") },
];

interface StickyPrefs {
  sort: "new" | "old" | "color" | "long";
  fontSize: "s" | "m" | "l";
  view: "grid" | "list";
}

const ST_FONT_CLASS: Record<StickyPrefs["fontSize"], string> = {
  s: "text-xs",
  m: "text-sm",
  l: "text-base",
};

export function StickyApp() {
  const phone = usePhoneLayout();
  const [notes, setNotes] = useLocal<StickyNote[]>("webos.stickyNotes", []);
  const [prefs, setPrefs] = useLocal<StickyPrefs>("webos.stickyPrefs.v1", {
    sort: "new",
    fontSize: "m",
    view: "grid",
  });
  const [query, setQuery] = useState("");
  const [colorFilter, setColorFilter] = useState("");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [feedback, showFeedback] = useFeedback();
  const [lastDeleted, setLastDeleted] = useState<StickyNote | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    },
    [],
  );

  const newId = () => `s-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;

  const addNote = (colorId?: string) => {
    const color = colorId ?? STICKY_COLORS[notes.length % STICKY_COLORS.length].id;
    setNotes((prev) => [{ id: newId(), text: "", color, updatedAt: Date.now() }, ...prev]);
    beep(660, 0.05, "sine", 0.08);
  };

  const updateNote = (id: string, patch: Partial<StickyNote>) => {
    setNotes((prev) =>
      prev.map((n) =>
        n.id === id ? { ...n, ...patch, ...(patch.text !== undefined ? { updatedAt: Date.now() } : {}) } : n,
      ),
    );
  };

  const deleteNote = (note: StickyNote) => {
    setNotes((prev) => prev.filter((n) => n.id !== note.id));
    setLastDeleted(note);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoTimerRef.current = setTimeout(() => setLastDeleted(null), 8000);
    showFeedback(t("付箋を削除しました"));
  };

  const undoDelete = () => {
    if (!lastDeleted) return;
    setNotes((prev) => [lastDeleted, ...prev]);
    setLastDeleted(null);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    showFeedback(t("削除を取り消しました"));
  };

  const duplicateNote = (note: StickyNote) => {
    setNotes((prev) => [
      { id: newId(), text: note.text, color: note.color, pinned: note.pinned, updatedAt: Date.now() },
      ...prev,
    ]);
    showFeedback(t("付箋を複製しました"));
    beep(660, 0.05, "sine", 0.08);
  };

  const filtered = notes.filter((n) => {
    if (colorFilter && n.color !== colorFilter) return false;
    if (pinnedOnly && !n.pinned) return false;
    if (query && !n.text.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });
  const sorted = [...filtered].sort((a, b) => {
    const pa = a.pinned ? 1 : 0;
    const pb = b.pinned ? 1 : 0;
    if (pa !== pb) return pb - pa;
    if (prefs.sort === "old") return (a.updatedAt ?? 0) - (b.updatedAt ?? 0);
    if (prefs.sort === "color") return a.color.localeCompare(b.color);
    if (prefs.sort === "long") return b.text.length - a.text.length || (b.updatedAt ?? 0) - (a.updatedAt ?? 0);
    return (b.updatedAt ?? 0) - (a.updatedAt ?? 0);
  });
  const totalChars = notes.reduce((sum, n) => sum + n.text.length, 0);
  const pinnedCount = notes.filter((n) => n.pinned).length;

  const allText = () =>
    sorted
      .map((n) => n.text.trim())
      .filter(Boolean)
      .join("\n\n---\n\n");

  const exportTxt = () => {
    const text = allText();
    if (!text) {
      showFeedback(t("書き出す内容がありません"));
      return;
    }
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sticky-notes-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    showFeedback(t("テキストファイルに書き出しました"));
  };

  const copyAll = async () => {
    const text = allText();
    if (!text) {
      showFeedback(t("書き出す内容がありません"));
      return;
    }
    if (await copyText(text)) showFeedback(t("全ての付箋をコピーしました"));
    else showFeedback(t("コピーに失敗しました"));
  };

  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center gap-3">
        <AppHeader title={t("付箋メモ")} />
        <button className={BTN} onClick={() => addNote()}>
          {t("＋ 付箋を追加")}</button>
        <span className="text-sm text-slate-500 dark:text-slate-400">
          {notes.length}{t("枚")} ／ {totalChars} {t("文字")} ／ <LucideGlyph name="map-pin" size={13} /> {pinnedCount}</span>
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {<I18nText jp={"付箋に直接書き込むと自動で保存されます。[[icon:map-pin]]で固定した付箋は常に先頭に表示されます。"} />}</p>

      {feedback && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-emerald-300">{feedback}</p>
          {lastDeleted && (
            <button className={BTN2} onClick={undoDelete}>
              {t("元に戻す")}</button>
          )}
        </div>
      )}

      <section className="flex flex-col gap-2 rounded-xl bg-slate-800/70 px-3 py-3 ring-1 ring-slate-300 dark:ring-slate-700">
        <div className="flex flex-wrap items-center gap-2">
          <input
            className={`${IN} min-w-0 flex-1`}
            placeholder={t("付箋を検索")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t("付箋を検索")}
          />
          <select
            className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-1.5 text-sm text-slate-100 outline-none ring-1 ring-slate-300 dark:ring-slate-700"
            value={colorFilter}
            onChange={(e) => setColorFilter(e.target.value)}
            aria-label={t("色で絞り込み")}
          >
            <option value="">{t("全ての色")}</option>
            {STICKY_COLORS.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <label className="flex items-center gap-1.5 text-sm">
            <Switch checked={pinnedOnly} onChange={(v) => setPinnedOnly(v)} />
            {t("ピン留めのみ")}</label>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("並び順")}</span>
          <Tabs value={prefs.sort} onChange={(v) => setPrefs((p) => ({ ...p, sort: v as StickyPrefs["sort"] }))} items={([
            ["new", t("新しい順")],
            ["old", t("古い順")],
            ["color", t("色順")],
            ["long", t("文字数順")],
          ] as [StickyPrefs["sort"], string][]).map(([v, label]) => ({ value: v, label }))} />
          <span className="ml-1 text-xs text-slate-500 dark:text-slate-400">{t("文字サイズ")}</span>
          <Tabs value={prefs.fontSize} onChange={(v) => setPrefs((p) => ({ ...p, fontSize: v as StickyPrefs["fontSize"] }))} items={([
            ["s", t("小")],
            ["m", t("中")],
            ["l", t("大")],
          ] as [StickyPrefs["fontSize"], string][]).map(([v, label]) => ({ value: v, label }))} />
          <span className="ml-1 text-xs text-slate-500 dark:text-slate-400">{t("表示")}</span>
          <Tabs value={prefs.view} onChange={(v) => setPrefs((p) => ({ ...p, view: v as StickyPrefs["view"] }))} items={[{ value: "grid", label: t("グリッド") }, { value: "list", label: t("リスト") }]} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("色を選んで追加:")}</span>
          {STICKY_COLORS.map((c) => (
            <button
              key={c.id}
              aria-label={t("色で追加: {name}", { "name": c.name })}
              title={c.name}
              onClick={() => addNote(c.id)}
              className={`${phone ? "h-9 w-9" : "h-6 w-6"} rounded-full ring-1 ring-slate-400/60 transition hover:scale-110`}
              style={{ backgroundColor: c.bg }}
            />
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} onClick={exportTxt}>
            {t("テキストに書き出す")}</button>
          <button className={BTN2} onClick={() => void copyAll()}>
            {t("全部コピー")}</button>
          {notes.some((n) => !n.text.trim()) && (
            <button
              className={BTN2}
              onClick={() => setNotes((prev) => prev.filter((n) => n.text.trim()))}
            >
              {t("空の付箋を全部削除")}</button>
          )}
        </div>
      </section>

      {notes.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t("付箋はまだありません。「付箋を追加」で1枚目を作りましょう。")}</p>
      ) : sorted.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う付箋がありません。検索や絞り込みを変えてみてください。")}</p>
      ) : (
        <div
          className={
            prefs.view === "grid"
              ? "grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3"
              : "flex flex-col gap-2"
          }
        >
          {sorted.map((note) => {
            const colorDef =
              STICKY_COLORS.find((c) => c.id === note.color) ?? STICKY_COLORS[0];
            return (
              <div
                key={note.id}
                className={`flex flex-col gap-2 rounded-xl p-2 shadow-md ${prefs.view === "grid" ? "min-h-40" : ""}`}
                style={{ backgroundColor: colorDef.bg }}
              >
                <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                  <button
                    className={`rounded px-1.5 py-0.5 font-semibold ${note.pinned ? "bg-slate-900/80 text-amber-300" : "bg-slate-900/20 text-slate-700 hover:bg-slate-900/40"}`}
                    onClick={() => updateNote(note.id, { pinned: !note.pinned })}
                    aria-label={note.pinned ? t("固定を外す") : t("先頭に固定")}
                    title={note.pinned ? t("固定を外す") : t("先頭に固定")}
                  >
                    <LucideGlyph name="map-pin" size={12} />{note.pinned ? ` ${t("固定中")}` : ""}</button>
                  <span>{note.text.length} {t("文字")}</span>
                  {note.updatedAt ? (
                    <span className="ml-auto">{fmtTime(note.updatedAt)}</span>
                  ) : null}
                </div>
                <textarea
                  className={`w-full flex-1 resize-none bg-transparent text-slate-900 outline-none placeholder:text-slate-500 ${ST_FONT_CLASS[prefs.fontSize]} ${prefs.view === "grid" ? "min-h-24" : "min-h-12"}`}
                  value={note.text}
                  onChange={(e) => updateNote(note.id, { text: e.target.value })}
                  placeholder={t("ここにメモ…")}
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  {STICKY_COLORS.map((c) => (
                    <button
                      key={c.id}
                      aria-label={t("色を{c.name}に変更", { "c.name": c.name })}
                      onClick={() => updateNote(note.id, { color: c.id })}
                      className={`${phone ? "h-10 w-10" : "h-5 w-5"} rounded-full ring-1 ${
                        note.color === c.id
                          ? "ring-2 ring-slate-800"
                          : "ring-slate-400/60 hover:scale-110"
                      }`}
                      style={{ backgroundColor: c.bg }}
                    />
                  ))}
                  <span className="ml-auto flex gap-1">
                    <button
                      className="rounded bg-slate-100 dark:bg-slate-900/60 px-2 py-0.5 text-xs text-white hover:bg-slate-100 dark:bg-slate-900"
                      onClick={async () => {
                        if (await copyText(note.text)) showFeedback(t("付箋をコピーしました"));
                        else showFeedback(t("コピーに失敗しました"));
                      }}
                    >
                      {t("コピー")}</button>
                    <button
                      className="rounded bg-slate-100 dark:bg-slate-900/60 px-2 py-0.5 text-xs text-white hover:bg-slate-100 dark:bg-slate-900"
                      onClick={() => duplicateNote(note)}
                    >
                      {t("複製")}</button>
                    <button
                      className="rounded bg-slate-100 dark:bg-slate-900/70 px-2 py-0.5 text-xs text-white hover:bg-red-800"
                      onClick={() => deleteNote(note)}
                      aria-label={t("この付箋を削除")}
                    >
                      {t("削除")}</button>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ================================================================
   7. 音声入力メモ
   ================================================================ */
interface SpeechAlternativeLike {
  transcript: string;
}
interface SpeechResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechAlternativeLike;
}
interface SpeechResultEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechResultEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

interface SpeechMemo {
  id: string;
  text: string;
  at: number;
  pinned?: boolean;
}

const SR_ERROR_MESSAGES: Record<string, string> = {
  "not-allowed": t("マイクの使用が許可されていません。ブラウザのアドレスバー付近からマイクを許可してください。"),
  "service-not-allowed": t("音声認識サービスが許可されていません。"),
  "no-speech": t("音声が検出されませんでした。もう一度お試しください。"),
  network: t("ネットワークエラーで音声認識ができませんでした。"),
  aborted: t("音声認識が中断されました。"),
  "audio-capture": t("マイクが見つからないか、使用できませんでした。"),
  "language-not-supported": t("日本語の音声認識にこのブラウザは対応していません。"),
};

const SM_LANGS: { code: string; name: string }[] = [
  { code: "ja-JP", name: t("日本語") },
  { code: "en-US", name: t("英語（米国）") },
  { code: "en-GB", name: t("英語（英国）") },
  { code: "zh-CN", name: t("中国語（簡体）") },
  { code: "ko-KR", name: t("韓国語") },
  { code: "es-ES", name: t("スペイン語") },
  { code: "fr-FR", name: t("フランス語") },
  { code: "de-DE", name: t("ドイツ語") },
];

const SM_CARD = "rounded-xl bg-slate-800/70 px-3 py-3 ring-1 ring-slate-300 dark:ring-slate-700 flex flex-col gap-2";

function smSpeak(text: string, lang: string): boolean {
  try {
    if (!("speechSynthesis" in window)) return false;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    window.speechSynthesis.speak(u);
    return true;
  } catch {
    return false;
  }
}

function smStopSpeak() {
  try {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  } catch {
    /* ignore */
  }
}

export function SpeechMemoApp() {
  const Ctor = getSpeechRecognitionCtor();
  const supported = Ctor !== null;
  const ttsSupported = typeof window !== "undefined" && "speechSynthesis" in window;
  const [listening, setListening] = useState(false);
  const [finalText, setFinalText] = useLocal<string>("webos.speechDraft.v1", "");
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const [memos, setMemos] = useLocal<SpeechMemo[]>("webos.speechMemos", []);
  const [memoFilter, setMemoFilter] = useState("");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [feedback, showFeedback] = useFeedback();
  const [lang, setLang] = useLocal<string>("webos.speechLang.v1", "ja-JP");
  const [autoSave, setAutoSave] = useLocal<boolean>("webos.speechAutoSave.v1", false);
  const [sortOld, setSortOld] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [prevDraft, setPrevDraft] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const startAtRef = useRef(0);
  const finalTextRef = useRef(finalText);
  finalTextRef.current = finalText;
  const autoSaveRef = useRef(autoSave);
  autoSaveRef.current = autoSave;

  useEffect(
    () => () => {
      const rec = recRef.current;
      recRef.current = null;
      if (rec) {
        rec.onend = null;
        rec.onerror = null;
        rec.onresult = null;
        try {
          rec.stop();
        } catch {
          /* not running */
        }
      }
      smStopSpeak();
    },
    [],
  );

  useEffect(() => {
    if (!listening) return;
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - startAtRef.current) / 1000)), 500);
    return () => clearInterval(id);
  }, [listening]);

  const startListening = () => {
    if (!Ctor) return;
    setError("");
    setInterim("");
    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let interimText = "";
      let addedFinal = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i];
        const transcript = result[0]?.transcript ?? "";
        if (result.isFinal) {
          addedFinal += transcript;
        } else {
          interimText += transcript;
        }
      }
      if (addedFinal) setFinalText((prev) => prev + addedFinal);
      setInterim(interimText);
    };
    rec.onerror = (e) => {
      setError(SR_ERROR_MESSAGES[e.error] ?? t("音声認識エラーが発生しました（{e.error}）", { "e.error": e.error }));
    };
    rec.onend = () => {
      if (recRef.current === rec) recRef.current = null;
      setListening(false);
      setInterim("");
      if (autoSaveRef.current) {
        const text = finalTextRef.current.trim();
        if (text) {
          setMemos((ms) => [
            {
              id: `m-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
              text,
              at: Date.now(),
            },
            ...ms,
          ]);
          setFinalText("");
          showFeedback(t("自動保存しました"));
        }
      }
    };
    recRef.current = rec;
    try {
      rec.start();
      startAtRef.current = Date.now();
      setElapsed(0);
      setListening(true);
      beep(880, 0.06, "sine", 0.09);
    } catch {
      recRef.current = null;
      setError(t("音声認識を開始できませんでした。"));
    }
  };

  const stopListening = () => {
    const rec = recRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        /* not running */
      }
    }
    setListening(false);
    setInterim("");
  };

  const saveMemo = () => {
    const text = finalText.trim();
    if (!text) return;
    setMemos((prev) => [
      {
        id: `m-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
        text,
        at: Date.now(),
      },
      ...prev,
    ]);
    setFinalText("");
    showFeedback(t("メモを保存しました"));
    beep(880, 0.08, "sine", 0.1);
  };

  const insertText = (s: string) => setFinalText((prev) => prev + s);

  const doReplaceAll = () => {
    if (!findText) return;
    const count = finalText.split(findText).length - 1;
    if (count === 0) {
      showFeedback(t("置換対象が見つかりませんでした"));
      return;
    }
    setFinalText(finalText.split(findText).join(replaceText));
    showFeedback(t("{count}件置換しました", { "count": count }));
  };

  const clearDraft = () => {
    setPrevDraft(finalText);
    setFinalText("");
    setInterim("");
    showFeedback(t("テキストを消しました"));
  };

  const exportMemos = () => {
    if (memos.length === 0) {
      showFeedback(t("書き出すメモがありません"));
      return;
    }
    const text = [...memos]
      .sort((a, b) => a.at - b.at)
      .map((m) => `[${fmtTime(m.at)}]\n${m.text}`)
      .join("\n\n");
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `speech-memos-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    showFeedback(t("メモをテキストに書き出しました"));
  };

  const charCount = finalText.length;
  const speakMinutes = charCount === 0 ? "0" : (charCount / 350).toFixed(1);
  const visibleMemos = memos
    .filter((m) => !memoFilter || m.text.includes(memoFilter))
    .filter((m) => !pinnedOnly || m.pinned)
    .sort((a, b) => {
      const pa = a.pinned ? 1 : 0;
      const pb = b.pinned ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return sortOld ? a.at - b.at : b.at - a.at;
    });

  return (
    <div className={ROOT}>
      <AppHeader title={t("音声入力メモ")} />
      {!supported ? (
        <p className="rounded bg-amber-900/50 px-3 py-2 text-sm text-amber-200">
          {t("このブラウザは音声認識（Web Speech API）に対応していないため、音声入力は使えません。Chrome 系ブラウザでお試しください。下のメモ欄への手入力は使えます。")}</p>
      ) : (
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {t("「録音開始」を押して話すと、文字に変換されます。確定したテキストは下の欄に貯まります。")}</p>
      )}

      <section className={SM_CARD}>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-sm">
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("認識言語")}</span>
            <select
              className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-1.5 text-sm text-slate-100 outline-none ring-1 ring-slate-300 dark:ring-slate-700"
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              disabled={listening}
              aria-label={t("認識言語")}
            >
              {SM_LANGS.map((l) => (
                <option key={l.code} value={l.code}>{l.name}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <Switch checked={autoSave} onChange={(v) => setAutoSave(v)} />
            {t("停止時に自動でメモ保存")}</label>
        </div>
        {supported && (
          <div className="flex flex-wrap items-center gap-2">
            {listening ? (
              <>
                <button className="rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-500" onClick={stopListening}>
                  {t("■ 停止")}</button>
                <span className="flex items-center gap-1.5 text-sm font-semibold text-red-300">
                  <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
                  {t("認識中…話してください")}</span>
                <span className="font-mono text-sm text-slate-600 dark:text-slate-300">
                  {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}</span>
              </>
            ) : (
              <button className={BTN} onClick={startListening}>
                {<I18nText jp={"録音開始"} icon="mic" />}</button>
            )}
          </div>
        )}
        {error && (
          <p className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-200">{error}</p>
        )}
        {feedback && <p className="text-sm font-semibold text-emerald-300">{feedback}</p>}
      </section>

      <section className={SM_CARD}>
        <label className={LBL}>
          {t("認識テキスト（手で編集もできます）")}<textarea
            className={`${IN} min-h-24 resize-y`}
            value={finalText}
            onChange={(e) => setFinalText(e.target.value)}
            placeholder={t("ここに認識結果が入ります")}
          />
        </label>
        {interim && <p className="text-sm text-slate-500 dark:text-slate-400">{t("認識中:")}{interim}</p>}
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <span>{charCount} {t("文字")}</span>
          <span>／</span>
          <span>{t("読み上げ目安: 約")} {speakMinutes} {t("分")}</span>
          <span className="ml-auto flex flex-wrap gap-1">
            {["。", "、", "！", "？", "\n"].map((s) => (
              <button
                key={s === "\n" ? "nl" : s}
                className="rounded bg-slate-700 px-2 py-1 text-xs text-slate-100 hover:bg-slate-600"
                onClick={() => insertText(s)}
              >
                {s === "\n" ? t("改行") : s}</button>
            ))}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            className={`${IN} min-w-0 flex-1`}
            placeholder={t("検索する文字列")}
            value={findText}
            onChange={(e) => setFindText(e.target.value)}
            aria-label={t("検索する文字列")}
          />
          <input
            className={`${IN} min-w-0 flex-1`}
            placeholder={t("置換後の文字列")}
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            aria-label={t("置換後の文字列")}
          />
          <button className={BTN2} onClick={doReplaceAll} disabled={!findText || !finalText}>
            {t("すべて置換")}</button>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN} onClick={saveMemo} disabled={!finalText.trim()}>
            {t("メモとして保存")}</button>
          {ttsSupported && (
            <>
              <button
                className={BTN2}
                disabled={!finalText.trim()}
                onClick={() => {
                  if (!smSpeak(finalText, lang)) showFeedback(t("読み上げに対応していません"));
                }}
              >
                {<I18nText jp={"読み上げる"} />}</button>
              <button className={BTN2} onClick={smStopSpeak}>
                {t("読み上げ停止")}</button>
            </>
          )}
          {finalText && (
            <button className={BTN2} onClick={clearDraft}>
              {t("テキストを消す")}</button>
          )}
          {prevDraft !== null && !finalText && (
            <button
              className={BTN2}
              onClick={() => {
                setFinalText(prevDraft);
                setPrevDraft(null);
              }}
            >
              {t("消したテキストを復活")}</button>
          )}
        </div>
        <p className="text-xs text-slate-900 dark:text-slate-500">{t("下書きは自動で保存され、アプリを開き直しても残ります。")}</p>
      </section>

      <section className={SM_CARD}>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("保存済みメモ（")}{memos.length}{t("件）")}</h3>
          <span className="ml-auto flex flex-wrap gap-2">
            <button className={BTN2} onClick={() => setSortOld((v) => !v)}>
              {sortOld ? t("新しい順にする") : t("古い順にする")}</button>
            <button
              className={BTN2}
              onClick={async () => {
                const text = visibleMemos.map((m) => `[${fmtTime(m.at)}]\n${m.text}`).join("\n\n");
                if (await copyText(text)) showFeedback(t("メモをコピーしました"));
                else showFeedback(t("コピーに失敗しました"));
              }}
              disabled={visibleMemos.length === 0}
            >
              {t("表示中をコピー")}</button>
            <button className={BTN2} onClick={exportMemos} disabled={memos.length === 0}>
              {t("テキストに書き出す")}</button>
            {memos.length > 0 &&
              (confirmClearAll ? (
                <>
                  <button
                    className="rounded bg-red-600 px-3 py-1.5 text-sm font-bold text-white hover:bg-red-500"
                    onClick={() => {
                      setMemos([]);
                      setConfirmClearAll(false);
                      showFeedback(t("メモを全て削除しました"));
                    }}
                  >
                    {t("本当に全削除")}</button>
                  <button className={BTN2} onClick={() => setConfirmClearAll(false)}>
                    {t("やめる")}</button>
                </>
              ) : (
                <button className={BTN2} onClick={() => setConfirmClearAll(true)}>
                  {t("メモを全削除")}</button>
              ))}
          </span>
        </div>
        {memos.length > 0 && (
          <>
            <input
              className={IN}
              placeholder={t("メモを検索")}
              value={memoFilter}
              onChange={(e) => setMemoFilter(e.target.value)}
              aria-label={t("メモを検索")}
            />
            <label className="flex items-center gap-1.5 text-sm">
              <Switch checked={pinnedOnly} onChange={(v) => setPinnedOnly(v)} />
              {t("ピン留めのみ")}</label>
          </>
        )}
        {memos.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("保存済みのメモはまだありません。")}</p>
        ) : visibleMemos.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合うメモがありません。")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {visibleMemos.map((memo) => (
              <li key={memo.id} className="rounded-lg bg-slate-100 dark:bg-slate-900/70 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
                {editingId === memo.id ? (
                  <div className="flex flex-col gap-2">
                    <textarea
                      className={`${IN} min-h-20 resize-y`}
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      aria-label={t("メモを編集")}
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        className={BTN}
                        onClick={() => {
                          const text = editText.trim();
                          if (text) {
                            setMemos((prev) => prev.map((m) => (m.id === memo.id ? { ...m, text } : m)));
                            showFeedback(t("メモを更新しました"));
                          }
                          setEditingId(null);
                        }}
                      >
                        {t("保存")}</button>
                      <button className={BTN2} onClick={() => setEditingId(null)}>
                        {t("キャンセル")}</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="whitespace-pre-wrap text-sm text-slate-900 dark:text-slate-100">{memo.text}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-900 dark:text-slate-500">{fmtTime(memo.at)}</span>
                      <span className="text-xs text-slate-900 dark:text-slate-500">{memo.text.length} {t("文字")}</span>
                      {memo.pinned && <span className="inline-flex items-center gap-1 text-xs text-amber-300"><LucideGlyph name="map-pin" size={11} /> {t("固定中")}</span>}
                      <span className="ml-auto flex flex-wrap gap-1">
                        <button
                          className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-slate-600"
                          onClick={() =>
                            setMemos((prev) => prev.map((m) => (m.id === memo.id ? { ...m, pinned: !m.pinned } : m)))
                          }
                        >
                          {memo.pinned ? t("固定を外す") : t("固定")}</button>
                        <button
                          className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-slate-600"
                          onClick={async () => {
                            if (await copyText(memo.text)) showFeedback(t("メモをコピーしました"));
                            else showFeedback(t("コピーに失敗しました"));
                          }}
                        >
                          {t("コピー")}</button>
                        <button
                          className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-slate-600"
                          onClick={() => {
                            setEditingId(memo.id);
                            setEditText(memo.text);
                          }}
                        >
                          {t("編集")}</button>
                        <button
                          className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-slate-600"
                          onClick={() => {
                            setFinalText((prev) => (prev ? `${prev}\n${memo.text}` : memo.text));
                            showFeedback(t("下書きへ追加しました"));
                          }}
                        >
                          {t("下書きへ追加")}</button>
                        {ttsSupported && (
                          <button
                            className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-slate-600"
                            onClick={() => {
                              if (!smSpeak(memo.text, lang)) showFeedback(t("読み上げに対応していません"));
                            }}
                          >
                            {<I18nText jp={"読む"} />}</button>
                        )}
                        <button
                          className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-red-800"
                          onClick={() => setMemos((prev) => prev.filter((m) => m.id !== memo.id))}
                        >
                          {t("削除")}</button>
                      </span>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/* ================================================================
   8. スポイト
   ================================================================ */
interface EyeDropperLike {
  open: () => Promise<{ sRGBHex: string }>;
}
type EyeDropperCtor = new () => EyeDropperLike;

function getEyeDropperCtor(): EyeDropperCtor | null {
  const w = window as unknown as { EyeDropper?: EyeDropperCtor };
  return typeof w.EyeDropper === "function" ? w.EyeDropper : null;
}

interface EdRgb {
  r: number;
  g: number;
  b: number;
}

function edNormalizeHex(input: string): string | null {
  let s = input.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(s)) s = s.split("").map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
  return `#${s.toLowerCase()}`;
}

function edHexToRgb(hex: string): EdRgb | null {
  const n = edNormalizeHex(hex);
  if (!n) return null;
  const v = parseInt(n.slice(1), 16);
  return { r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 };
}

function edRgbToHex({ r, g, b }: EdRgb): string {
  const p = (x: number) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0");
  return `#${p(r)}${p(g)}${p(b)}`;
}

function edRgbToHsl({ r, g, b }: EdRgb): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: Math.round(l * 100) };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
  else if (max === gn) h = ((bn - rn) / d + 2) * 60;
  else h = ((rn - gn) / d + 4) * 60;
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function edLuminance({ r, g, b }: EdRgb): number {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function edContrast(a: EdRgb, b: EdRgb): number {
  const la = edLuminance(a);
  const lb = edLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

function edMix(a: EdRgb, b: EdRgb, ratio: number): EdRgb {
  return {
    r: a.r + (b.r - a.r) * ratio,
    g: a.g + (b.g - a.g) * ratio,
    b: a.b + (b.b - a.b) * ratio,
  };
}

const ED_NAMED: { name: string; hex: string }[] = [
  { name: "black", hex: "#000000" },
  { name: "white", hex: "#ffffff" },
  { name: "red", hex: "#ff0000" },
  { name: "lime", hex: "#00ff00" },
  { name: "blue", hex: "#0000ff" },
  { name: "yellow", hex: "#ffff00" },
  { name: "cyan", hex: "#00ffff" },
  { name: "magenta", hex: "#ff00ff" },
  { name: "silver", hex: "#c0c0c0" },
  { name: "gray", hex: "#808080" },
  { name: "maroon", hex: "#800000" },
  { name: "olive", hex: "#808000" },
  { name: "green", hex: "#008000" },
  { name: "purple", hex: "#800080" },
  { name: "teal", hex: "#008080" },
  { name: "navy", hex: "#000080" },
  { name: "orange", hex: "#ffa500" },
  { name: "pink", hex: "#ffc0cb" },
  { name: "brown", hex: "#a52a2a" },
  { name: "gold", hex: "#ffd700" },
];

function edNearestName(rgb: EdRgb): string {
  let best = "";
  let bestD = Infinity;
  for (const c of ED_NAMED) {
    const cr = edHexToRgb(c.hex);
    if (!cr) continue;
    const d = (cr.r - rgb.r) ** 2 + (cr.g - rgb.g) ** 2 + (cr.b - rgb.b) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c.name;
    }
  }
  return best;
}

const ED_CARD = "rounded-xl bg-slate-800/70 px-3 py-3 ring-1 ring-slate-300 dark:ring-slate-700 flex flex-col gap-2";
const ED_H3 = "text-sm font-semibold text-slate-900 dark:text-slate-100";

export function EyeDropperApp() {
  const Ctor = getEyeDropperCtor();
  const supported = Ctor !== null;
  const [current, setCurrent] = useState<string | null>(null);
  const [history, setHistory] = useLocal<string[]>("webos.eyeDropperHistory", []);
  const [favorites, setFavorites] = useLocal<string[]>("webos.eyeDropperFavorites.v1", []);
  const [feedback, showFeedback] = useFeedback();
  const [error, setError] = useState("");
  const [manual, setManual] = useState("");
  const [manualError, setManualError] = useState("");
  const [gradWith, setGradWith] = useState("");
  const [histFilter, setHistFilter] = useState("");
  const [favOnly, setFavOnly] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgReady, setImgReady] = useState(false);
  const imgFileRef = useRef<HTMLInputElement | null>(null);

  const adoptColor = (hexRaw: string, addHistory = true) => {
    const hex = edNormalizeHex(hexRaw);
    if (!hex) return;
    setCurrent(hex);
    if (addHistory) {
      setHistory((prev) => [hex, ...prev.filter((h) => edNormalizeHex(h) !== hex)].slice(0, 50));
    }
  };

  const pick = async () => {
    if (!Ctor) return;
    setError("");
    try {
      const dropper = new Ctor();
      const result = await dropper.open();
      adoptColor(result.sRGBHex);
      beep(880, 0.07, "sine", 0.1);
      showFeedback(t("色を取得しました: {hex}", { "hex": edNormalizeHex(result.sRGBHex) ?? result.sRGBHex }));
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        showFeedback(t("色の取得をキャンセルしました"));
      } else {
        setError(t("色を取得できませんでした。ブラウザに拒否された可能性があります。"));
      }
    }
  };

  const copyColor = async (text: string, label?: string) => {
    if (await copyText(text)) {
      showFeedback(label ?? t("{hex} をコピーしました", { "hex": text }));
      beep(740, 0.05, "sine", 0.08);
    } else {
      showFeedback(t("コピーに失敗しました"));
    }
  };

  const applyManual = () => {
    const hex = edNormalizeHex(manual);
    if (!hex) {
      setManualError(t("HEX形式が正しくありません（例: #ff8800 または f80）"));
      return;
    }
    setManualError("");
    adoptColor(hex);
    showFeedback(t("色を設定しました: {hex}", { "hex": hex }));
  };

  const randomColor = () => {
    const hex = edRgbToHex({
      r: Math.floor(Math.random() * 256),
      g: Math.floor(Math.random() * 256),
      b: Math.floor(Math.random() * 256),
    });
    adoptColor(hex);
    showFeedback(t("ランダムな色: {hex}", { "hex": hex }));
  };

  const toggleFavorite = (hex: string) => {
    const n = edNormalizeHex(hex);
    if (!n) return;
    setFavorites((prev) => {
      const norm = prev.map((f) => edNormalizeHex(f) ?? f);
      return norm.includes(n) ? prev.filter((f) => (edNormalizeHex(f) ?? f) !== n) : [n, ...prev].slice(0, 100);
    });
  };

  const isFavorite = (hex: string) => {
    const n = edNormalizeHex(hex);
    return n !== null && favorites.some((f) => edNormalizeHex(f) === n);
  };

  const onImageFile = (file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        if (ctx) ctx.drawImage(img, 0, 0);
      }
      setImgReady(true);
      showFeedback(t("画像を読み込みました。画像をタップすると色を取得します"));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError(t("画像を読み込めませんでした。"));
    };
    img.src = url;
  };

  const onCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !imgReady) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * canvas.width);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * canvas.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    try {
      const d = ctx.getImageData(x, y, 1, 1).data;
      const hex = edRgbToHex({ r: d[0], g: d[1], b: d[2] });
      adoptColor(hex);
      beep(880, 0.07, "sine", 0.1);
      showFeedback(t("画像から色を取得しました: {hex}", { "hex": hex }));
    } catch {
      setError(t("画像から色を取得できませんでした。"));
    }
  };

  const exportPaletteCss = async (download: boolean) => {
    const colors = [...new Set([...favorites, ...history].map((h) => edNormalizeHex(h)).filter((h): h is string => h !== null))];
    if (colors.length === 0) {
      showFeedback(t("書き出す色がありません"));
      return;
    }
    const css = `:root {\n${colors.map((c, i) => `  --color-${i + 1}: ${c};`).join("\n")}\n}`;
    if (download) {
      const blob = new Blob([css], { type: "text/css" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "palette.css";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showFeedback(t("パレットをCSSファイルに書き出しました"));
    } else if (await copyText(css)) {
      showFeedback(t("パレットCSSをコピーしました"));
    } else {
      showFeedback(t("コピーに失敗しました"));
    }
  };

  const rgb = current ? edHexToRgb(current) : null;
  const hsl = rgb ? edRgbToHsl(rgb) : null;
  const contrastWhite = rgb ? edContrast(rgb, { r: 255, g: 255, b: 255 }) : 0;
  const contrastBlack = rgb ? edContrast(rgb, { r: 0, g: 0, b: 0 }) : 0;
  const wcag = (ratio: number) =>
    ratio >= 7 ? t("AAA（優秀）") : ratio >= 4.5 ? t("AA（適合）") : ratio >= 3 ? t("AA大型のみ") : t("不適合");
  const tints = rgb ? [0.2, 0.4, 0.6, 0.8].map((r) => edRgbToHex(edMix(rgb, { r: 255, g: 255, b: 255 }, r))) : [];
  const shades = rgb ? [0.2, 0.4, 0.6, 0.8].map((r) => edRgbToHex(edMix(rgb, { r: 0, g: 0, b: 0 }, r))) : [];
  const gradTarget = edNormalizeHex(gradWith);
  const paletteChoices = [...new Set([...favorites, ...history].map((h) => edNormalizeHex(h)).filter((h): h is string => h !== null))];
  const visibleHistory = history.filter(
    (h) =>
      (!histFilter || h.toLowerCase().includes(histFilter.toLowerCase())) &&
      (!favOnly || isFavorite(h)),
  );

  const colorRow = (hexRaw: string, keyPrefix: string, onRemove?: () => void) => {
    const hex = edNormalizeHex(hexRaw) ?? hexRaw;
    const cRgb = edHexToRgb(hex);
    return (
      <div key={`${keyPrefix}-${hex}`} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/70 px-2 py-1.5 ring-1 ring-slate-300 dark:ring-slate-700">
        <button
          className="h-8 w-8 shrink-0 rounded ring-1 ring-white/30"
          style={{ backgroundColor: hex }}
          onClick={() => adoptColor(hex, false)}
          aria-label={t("この色を選択: {hex}", { "hex": hex })}
          title={hex}
        />
        <span className="font-mono text-xs text-slate-900 dark:text-slate-100">{hex}</span>
        {cRgb && (
          <span className="hidden text-xs text-slate-900 dark:text-slate-500 sm:inline">
            rgb({cRgb.r}, {cRgb.g}, {cRgb.b})</span>
        )}
        <span className="ml-auto flex gap-1">
          <button
            className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-slate-600"
            onClick={() => void copyColor(hex)}
          >
            {t("コピー")}</button>
          <button
            className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-slate-600"
            onClick={() => toggleFavorite(hex)}
            aria-label={isFavorite(hex) ? t("お気に入りから外す") : t("お気に入りに追加")}
          >
            <LucideGlyph name="star" size={13} color={isFavorite(hex) ? "#f59e0b" : "#cbd5e1"} /></button>
          {onRemove && (
            <button
              className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-red-800"
              onClick={onRemove}
              aria-label={t("この色を履歴から削除: {hex}", { "hex": hex })}
            >
              {t("削除")}</button>
          )}
        </span>
      </div>
    );
  };

  return (
    <div className={ROOT}>
      <AppHeader title={t("スポイト")} />
      {!supported ? (
        <p className="rounded bg-amber-900/50 px-3 py-2 text-sm text-amber-200">
          {t("このブラウザは EyeDropper API に対応していないため、画面からの色取得は使えません。Chrome / Edge などの Chromium 系ブラウザでお試しください。下の履歴の閲覧・コピーは使えます。")}</p>
      ) : (
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {t("「色を取得」を押すとスポイトが出ます。画面上の好きな場所をクリックすると、その色（HEX）が分かります。")}</p>
      )}

      {error && (
        <p className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-200">{error}</p>
      )}
      {feedback && <p className="text-sm font-semibold text-emerald-300">{feedback}</p>}

      <section className={ED_CARD}>
        <h3 className={ED_H3}>{t("色を取得・入力")}</h3>
        <div className="flex flex-wrap items-center gap-2">
          {supported && (
            <button className={BTN} onClick={() => void pick()}>
              {<I18nText jp={"色を取得"} />}</button>
          )}
          <button className={BTN2} onClick={randomColor}>
            {t("ランダムな色")}</button>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="color"
              value={current ?? "#0284c7"}
              onChange={(e) => adoptColor(e.target.value)}
              className="h-9 w-12 cursor-pointer rounded bg-slate-100 dark:bg-slate-900 ring-1 ring-slate-300 dark:ring-slate-700"
              aria-label={t("カラーピッカーで選ぶ")}
            />
            {t("ピッカーで選ぶ")}</label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            className={`${IN} min-w-0 flex-1 font-mono`}
            placeholder="#ff8800"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            aria-label={t("HEXを直接入力")}
          />
          <button className={BTN2} onClick={applyManual} disabled={!manual.trim()}>
            {t("この色にする")}</button>
        </div>
        {manualError && <p className="text-sm text-red-300">{manualError}</p>}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={() => imgFileRef.current?.click()}>
              {t("画像から色を取る")}</button>
            <span className="self-center text-xs text-slate-500 dark:text-slate-400">{t("画像を読み込んで、タップした場所の色を取得します")}</span>
          </div>
          <input
            ref={imgFileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImageFile(f);
              e.target.value = "";
            }}
          />
          <canvas
            ref={canvasRef}
            onClick={onCanvasClick}
            className={`max-w-full cursor-crosshair rounded-lg ring-1 ring-slate-600 ${imgReady ? "" : "hidden"}`}
          />
        </div>
      </section>

      {current && rgb && hsl && (
        <section className={ED_CARD}>
          <h3 className={ED_H3}>{t("選択中の色")}</h3>
          <button
            className="flex w-full flex-wrap items-center gap-4 rounded-lg bg-slate-100 dark:bg-slate-900/70 px-3 py-3 text-left ring-1 ring-slate-300 dark:ring-slate-700 transition hover:bg-slate-700"
            onClick={() => void copyColor(current)}
            title={t("タップでコピー")}
          >
            <span
              className="h-20 w-20 shrink-0 rounded-lg ring-1 ring-white/30"
              style={{ backgroundColor: current }}
            />
            <span className="min-w-0">
              <span className="block font-mono text-3xl font-bold text-white">{current}</span>
              <span className="block font-mono text-sm text-slate-600 dark:text-slate-300">
                RGB: {rgb.r}, {rgb.g}, {rgb.b}</span>
              <span className="block font-mono text-sm text-slate-600 dark:text-slate-300">
                HSL: {hsl.h}, {hsl.s}%, {hsl.l}%</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                {t("近い色の名前:")} {edNearestName(rgb)} ／ {t("タップで HEX をコピー")}</span>
            </span>
          </button>
          <div className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={() => void copyColor(current)}>
              HEX {t("をコピー")}</button>
            <button className={BTN2} onClick={() => void copyColor(`rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`, t("RGB表記をコピーしました"))}>
              RGB {t("をコピー")}</button>
            <button className={BTN2} onClick={() => void copyColor(`hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`, t("HSL表記をコピーしました"))}>
              HSL {t("をコピー")}</button>
            <button className={BTN2} onClick={() => void copyColor(`--color: ${current};`, t("CSS変数をコピーしました"))}>
              {t("CSS変数をコピー")}</button>
            <button className={BTN2} onClick={() => toggleFavorite(current)}>
              {isFavorite(current) ? <I18nText jp={"お気に入り済み"} /> : <I18nText jp={"お気に入りに追加"} />}</button>
          </div>
          <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            <div className="rounded-lg bg-white px-3 py-2 text-slate-900">
              <div className="font-semibold" style={{ color: current }}>{t("白背景にこの色の文字")}</div>
              <div className="text-xs">
                {t("コントラスト比")} {contrastWhite.toFixed(2)} : 1 ／ WCAG {wcag(contrastWhite)}</div>
            </div>
            <div className="rounded-lg bg-black px-3 py-2 text-white ring-1 ring-slate-600">
              <div className="font-semibold" style={{ color: current }}>{t("黒背景にこの色の文字")}</div>
              <div className="text-xs">
                {t("コントラスト比")} {contrastBlack.toFixed(2)} : 1 ／ WCAG {wcag(contrastBlack)}</div>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("明るいバリエーション（白へ）")}</span>
            <div className="flex flex-wrap gap-1.5">
              {tints.map((hex) => (
                <button
                  key={hex}
                  className="h-9 w-9 rounded ring-1 ring-white/30"
                  style={{ backgroundColor: hex }}
                  onClick={() => adoptColor(hex)}
                  aria-label={hex}
                  title={hex}
                />
              ))}
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("暗いバリエーション（黒へ）")}</span>
            <div className="flex flex-wrap gap-1.5">
              {shades.map((hex) => (
                <button
                  key={hex}
                  className="h-9 w-9 rounded ring-1 ring-white/30"
                  style={{ backgroundColor: hex }}
                  onClick={() => adoptColor(hex)}
                  aria-label={hex}
                  title={hex}
                />
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("グラデーションの相手")}</span>
              <select
                className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-1.5 text-sm text-slate-100 outline-none ring-1 ring-slate-300 dark:ring-slate-700"
                value={gradWith}
                onChange={(e) => setGradWith(e.target.value)}
                aria-label={t("グラデーションの相手")}
              >
                <option value="">{t("選んでください")}</option>
                {paletteChoices.filter((c) => c !== current).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            {gradTarget && (
              <>
                <div
                  className="h-14 w-full rounded-lg ring-1 ring-white/20"
                  style={{ background: `linear-gradient(90deg, ${current}, ${gradTarget})` }}
                />
                <div>
                  <button
                    className={BTN2}
                    onClick={() =>
                      void copyColor(`background: linear-gradient(90deg, ${current}, ${gradTarget});`, t("グラデーションCSSをコピーしました"))
                    }
                  >
                    {t("グラデーションCSSをコピー")}</button>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      <section className={ED_CARD}>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className={ED_H3}>{t("お気に入り（")}{favorites.length}{t("件）")}</h3>
          <span className="ml-auto flex flex-wrap gap-2">
            <button className={BTN2} onClick={() => void exportPaletteCss(false)} disabled={favorites.length === 0 && history.length === 0}>
              {t("パレットCSSをコピー")}</button>
            <button className={BTN2} onClick={() => void exportPaletteCss(true)} disabled={favorites.length === 0 && history.length === 0}>
              {t("CSSファイルに書き出す")}</button>
          </span>
        </div>
        {favorites.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{<I18nText jp={"お気に入りはまだありません。色の[[icon:star]]ボタンで追加できます。"} />}</p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {favorites.map((hex) => colorRow(hex, "fav"))}
          </div>
        )}
      </section>

      <section className={ED_CARD}>
        <h3 className={ED_H3}>{t("履歴（")}{history.length}{t("件）")}</h3>
        {history.length > 0 && (
          <input
            className={IN}
            placeholder={t("履歴をHEXで検索")}
            value={histFilter}
            onChange={(e) => setHistFilter(e.target.value)}
            aria-label={t("履歴をHEXで検索")}
          />
        )}
        {history.length > 0 && (
          <label className="flex items-center gap-1.5 text-sm">
            <Switch checked={favOnly} onChange={(v) => setFavOnly(v)} />
            {t("お気に入りのみ")}</label>
        )}
        {history.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("まだ色を取得していません。")}</p>
        ) : visibleHistory.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う色がありません。")}</p>
        ) : (
          <>
            <div className="flex flex-col gap-1.5">
              {visibleHistory.map((hex) =>
                colorRow(hex, "hist", () => {
                  const target = edNormalizeHex(hex) ?? hex;
                  setHistory((prev) => prev.filter((h) => (edNormalizeHex(h) ?? h) !== target));
                  showFeedback(t("履歴から {hex} を削除しました", { "hex": target }));
                }),
              )}
            </div>
            <div>
              <button
                className={BTN2}
                onClick={() => {
                  setHistory([]);
                  showFeedback(t("履歴を消去しました"));
                }}
              >
                {t("履歴を全消去")}</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
