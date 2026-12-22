import { useEffect, useRef, useState } from "react";
import { BTN, BTN2, H, IN, LBL, ROOT, beep, useLocal } from "./shared";
import {
  clearNotifications,
  markAllNotificationsRead,
  postNotification,
  useNotifications,
} from "../../lib/notify";
import { SESSION_START, clearRecents, useRecents } from "../../lib/recents";
import { WALLPAPERS, updateSettings, useOsSettings } from "../../lib/settings";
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
import { appById } from "../registry";
import AppIcon from "../../components/AppIcon";
import { useWindowManager } from "../../wm/WindowManager";
import { usePhoneLayout } from "../../lib/phoneLayout";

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
  const [draft, setDraft] = useState("");
  const [feedback, showFeedback] = useFeedback();
  const [error, setError] = useState("");

  const addEntry = (text: string) => {
    const t = text.trim();
    if (!t) return;
    setHistory((prev) => [t, ...prev.filter((x) => x !== t)].slice(0, CLIP_MAX));
  };
  const addRef = useRef(addEntry);
  addRef.current = addEntry;

  // Web OS 内で発生した copy イベントを監視して自動記録する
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
        setError("クリップボードにテキストがありませんでした（空、または画像などテキスト以外）。");
        return;
      }
      addEntry(text);
      showFeedback("現在のクリップボードを履歴に追加しました");
      beep(880, 0.08, "sine", 0.1);
    } catch {
      setError(
        "クリップボードを読み取れませんでした。ブラウザの権限で拒否されているか、この環境では読み取りに対応していません。",
      );
    }
  };

  const copyEntry = async (text: string) => {
    setError("");
    if (await copyText(text)) {
      showFeedback("コピーしました");
      beep(740, 0.06, "sine", 0.08);
    } else {
      setError("コピーに失敗しました。ブラウザの権限を確認してください。");
    }
  };

  return (
    <div className={ROOT}>
      <div className={H}>📋 クリップボード履歴</div>
      <p className="text-sm text-slate-300">
        コピーしたテキストの履歴（最大{CLIP_MAX}件）。項目をタップするとクリップボードへコピーし直します。
      </p>
      <p className="rounded bg-slate-800 px-3 py-2 text-xs text-slate-400">
        ※ 自動記録できるのは、この Web OS 内（このブラウザタブ内）でコピーしたテキストだけです。他のアプリやタブでのコピーは記録できません。
      </p>

      <label className={LBL}>
        手動で追加
        <textarea
          className={`${IN} min-h-16 resize-y`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="履歴に追加したいテキスト"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          className={BTN}
          onClick={() => {
            if (!draft.trim()) return;
            addEntry(draft);
            setDraft("");
            showFeedback("履歴に追加しました");
          }}
        >
          追加
        </button>
        <button className={BTN2} onClick={readCurrent}>
          現在のクリップボードを読む
        </button>
        {history.length > 0 && (
          <button
            className={BTN2}
            onClick={() => {
              setHistory([]);
              showFeedback("履歴を全て消去しました");
            }}
          >
            全消去
          </button>
        )}
      </div>

      {feedback && <p className="text-sm font-semibold text-emerald-300">{feedback}</p>}
      {error && (
        <p className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-200">{error}</p>
      )}

      {history.length === 0 ? (
        <p className="text-sm text-slate-400">
          履歴はまだありません。Web OS 内でテキストをコピーするか、上の欄から手動で追加してください。
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {history.map((text, i) => (
            <li
              key={`${i}-${text.slice(0, 24)}`}
              className="flex items-start gap-2 rounded bg-slate-800 px-3 py-2 ring-1 ring-slate-700"
            >
              <button
                className="min-w-0 flex-1 text-left"
                onClick={() => copyEntry(text)}
                title="タップでコピー"
              >
                <span className="block truncate text-sm text-slate-100">{text}</span>
                <span className="text-xs text-slate-500">
                  {text.length}文字 ・ タップでコピー
                </span>
              </button>
              <button
                className="shrink-0 rounded bg-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-red-800"
                onClick={() => setHistory((prev) => prev.filter((_, j) => j !== i))}
                aria-label="この項目を削除"
              >
                削除
              </button>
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
  const [permission, setPermission] = useState<NotifPermissionState>(() =>
    "Notification" in window ? Notification.permission : "unsupported",
  );
  const [feedback, showFeedback] = useFeedback();
  const unread = list.filter((n) => !n.read).length;

  const requestPermission = async () => {
    if (!("Notification" in window)) return;
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      showFeedback(
        result === "granted"
          ? "ブラウザ通知が許可されました"
          : "ブラウザ通知は許可されませんでした（OS内通知は引き続き使えます）",
      );
    } catch {
      showFeedback("通知許可のリクエストに失敗しました");
    }
  };

  const permissionLabel =
    permission === "unsupported"
      ? "このブラウザは通知に対応していません"
      : permission === "granted"
        ? "許可済み"
        : permission === "denied"
          ? "拒否されています（ブラウザの設定から変更できます）"
          : "未設定（未許可）";

  return (
    <div className={ROOT}>
      <div className={H}>🔔 通知センター</div>
      <p className="text-sm text-slate-300">
        Web OS 内の通知の一覧です。未読 <b>{unread}</b> 件 / 全 {list.length} 件。
      </p>

      <div className="flex flex-wrap gap-2">
        <button
          className={BTN}
          onClick={() => {
            postNotification(
              "通知センター",
              "テスト通知",
              "これはテスト通知です。通知センターに正しく届いています。",
            );
            showFeedback("テスト通知を送信しました");
            beep(880, 0.08, "sine", 0.1);
          }}
        >
          テスト通知を送る
        </button>
        <button
          className={BTN2}
          onClick={() => {
            markAllNotificationsRead();
            showFeedback("全て既読にしました");
          }}
          disabled={unread === 0}
        >
          全て既読
        </button>
        <button
          className={BTN2}
          onClick={() => {
            clearNotifications();
            showFeedback("通知を全て消去しました");
          }}
          disabled={list.length === 0}
        >
          全消去
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded bg-slate-800 px-3 py-2 text-sm ring-1 ring-slate-700">
        <span>
          ブラウザ通知の許可状態: <b>{permissionLabel}</b>
        </span>
        {permission === "default" && (
          <button className={BTN2} onClick={requestPermission}>
            通知を許可する
          </button>
        )}
      </div>

      {feedback && <p className="text-sm font-semibold text-emerald-300">{feedback}</p>}

      {list.length === 0 ? (
        <p className="text-sm text-slate-400">
          通知はまだありません。「テスト通知を送る」を押すと、ここに表示されます。
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {list.map((n) => (
            <li
              key={n.id}
              className={`rounded px-3 py-2 ring-1 ${
                n.read
                  ? "bg-slate-800/60 ring-slate-700/60"
                  : "bg-sky-950 ring-sky-600"
              }`}
            >
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-xs font-semibold text-sky-300">{n.app}</span>
                <span className={`text-sm ${n.read ? "text-slate-200" : "font-bold text-white"}`}>
                  {n.title}
                </span>
                {!n.read && (
                  <span className="rounded bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    未読
                  </span>
                )}
                <span className="ml-auto text-xs text-slate-500">{fmtTime(n.at)}</span>
              </div>
              {n.body && <p className="mt-0.5 text-sm text-slate-300">{n.body}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ================================================================
   3. 最近使ったアプリ
   ================================================================ */
export function RecentAppsApp() {
  const recents = useRecents();
  const { openWindow } = useWindowManager();
  const [feedback, showFeedback] = useFeedback();

  return (
    <div className={ROOT}>
      <div className={H}>🕘 最近使ったアプリ</div>
      <p className="text-sm text-slate-300">
        セッション開始: {fmtTime(SESSION_START)}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          className={BTN2}
          disabled={recents.length === 0}
          onClick={() => {
            clearRecents();
            showFeedback("使用履歴をクリアしました");
          }}
        >
          履歴をクリア
        </button>
      </div>
      {feedback && <p className="text-sm font-semibold text-emerald-300">{feedback}</p>}

      {recents.length === 0 ? (
        <p className="text-sm text-slate-400">
          まだ履歴がありません。アプリを開くと、ここに使用履歴が表示されます。
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {recents.map((entry) => {
            const app = appById(entry.appId);
            return (
              <li key={entry.appId}>
                <button
                  className="flex w-full items-center gap-3 rounded bg-slate-800 px-3 py-2 text-left ring-1 ring-slate-700 transition hover:bg-slate-700"
                  onClick={() => openWindow(app.id, app.title, app.icon)}
                >
                  <AppIcon appId={app.id} size={30} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-slate-100">
                      {app.title}
                    </span>
                    <span className="block text-xs text-slate-400">
                      最終使用: {fmtTime(entry.last)}
                    </span>
                  </span>
                  <span className="shrink-0 rounded bg-slate-700 px-2 py-1 text-xs text-slate-200">
                    {entry.count}回
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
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
    <div className="flex items-center gap-3 rounded bg-slate-800 px-3 py-2 ring-1 ring-slate-700">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-slate-100">{props.label}</div>
        {props.desc && <div className="text-xs text-slate-400">{props.desc}</div>}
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
  const { active } = useUsers();
  const hasPassword = userHasPassword(active.id);
  const [feedback, showFeedback] = useFeedback();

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
      setWakeError("このブラウザは Wake Lock（画面スリープ防止）に対応していません。");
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
      showFeedback("画面スリープ防止を有効にしました");
    } catch {
      setWakeError(
        "Wake Lock を有効にできませんでした。タブが裏側にある場合や、ブラウザの制限で拒否されることがあります。",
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
      setFsError("フルスクリーンの切り替えに失敗しました（ブラウザに拒否されました）。");
    }
  };

  return (
    <div className={ROOT}>
      <div className={H}>🎛️ クイック設定</div>
      {feedback && <p className="text-sm font-semibold text-emerald-300">{feedback}</p>}

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-slate-200">表示・動作</h3>
        <SettingToggle
          label="スマホモード"
          desc="ホーム画面グリッド＋ドックのスマホ風シェルに切り替えます"
          value={settings.shellMode === "phone"}
          onChange={(v) => updateSettings({ shellMode: v ? "phone" : "desktop" })}
        />
        <SettingToggle
          label="ナイトライト"
          desc="画面全体に暖色のオーバーレイをかけます"
          value={settings.nightLight}
          onChange={(v) => updateSettings({ nightLight: v })}
        />
        <SettingToggle
          label="24時間表示"
          desc="時計を24時間形式で表示します"
          value={settings.clock24h}
          onChange={(v) => updateSettings({ clock24h: v })}
        />
        <SettingToggle
          label="秒を表示"
          desc="時計に秒を表示します"
          value={settings.showSeconds}
          onChange={(v) => updateSettings({ showSeconds: v })}
        />
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-slate-200">アクセント色</h3>
        <div className="flex flex-wrap gap-2">
          {ACCENT_CHOICES.map((color) => (
            <button
              key={color}
              onClick={() => updateSettings({ accent: color })}
              aria-label={`アクセント色 ${color}`}
              className={`h-9 w-9 rounded-full transition ${
                settings.accent === color
                  ? "ring-2 ring-white ring-offset-2 ring-offset-slate-900"
                  : "ring-1 ring-white/30 hover:scale-110"
              }`}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-slate-200">壁紙プリセット</h3>
        <div className="flex flex-wrap gap-2">
          {WALLPAPERS.map((w) => (
            <button
              key={w.id}
              onClick={() => updateSettings({ wallpaperId: w.id })}
              className={`rounded px-3 py-2 text-sm text-white ring-1 ${w.className} ${
                settings.wallpaperId === w.id && !settings.wallpaperImage
                  ? "ring-2 ring-white"
                  : "ring-white/20 hover:ring-white/60"
              }`}
            >
              {w.name}
            </button>
          ))}
        </div>
        {settings.wallpaperImage && (
          <p className="text-xs text-slate-400">
            現在はカスタム壁紙画像が適用されています。プリセットを選ぶとそちらに切り替わります。
          </p>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-slate-200">画面</h3>
        <div className="flex flex-wrap items-center gap-2 rounded bg-slate-800 px-3 py-2 ring-1 ring-slate-700">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-slate-100">画面スリープ防止（Wake Lock）</div>
            <div className="text-xs text-slate-400">
              {wakeSupported
                ? wakeOn
                  ? "有効中：画面が自動で消えません"
                  : "無効：端末の設定どおりに画面が消えます"
                : "このブラウザは非対応です"}
            </div>
          </div>
          {wakeSupported &&
            (wakeOn ? (
              <button className={BTN2} onClick={releaseWake}>
                解放する
              </button>
            ) : (
              <button className={BTN} onClick={requestWake}>
                有効にする
              </button>
            ))}
        </div>
        {wakeError && (
          <p className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-200">{wakeError}</p>
        )}
        <div className="flex flex-wrap items-center gap-2 rounded bg-slate-800 px-3 py-2 ring-1 ring-slate-700">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-slate-100">フルスクリーン</div>
            <div className="text-xs text-slate-400">
              現在: {isFullscreen ? "フルスクリーン中" : "通常表示"}
            </div>
          </div>
          <button className={BTN} onClick={toggleFullscreen}>
            {isFullscreen ? "終了する" : "全画面にする"}
          </button>
        </div>
        {fsError && (
          <p className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-200">{fsError}</p>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-slate-200">ユーザー</h3>
        <div className="flex flex-wrap items-center gap-2 rounded bg-slate-800 px-3 py-2 ring-1 ring-slate-700">
          <span className="text-2xl">{active.icon}</span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-slate-100">{active.name}</div>
            <div className="text-xs text-slate-400">
              パスワード: {hasPassword ? "設定済み" : "未設定"}
            </div>
          </div>
          <button
            className={BTN}
            onClick={() => {
              lockNow();
              showFeedback("ロックしました");
            }}
          >
            🔒 ロック
          </button>
        </div>
      </section>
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
}

export function BackupApp() {
  const [tick, setTick] = useState(0);
  const [feedback, showFeedback] = useFeedback();
  const [error, setError] = useState("");
  const [pending, setPending] = useState<{ name: string; entries: [string, string][] } | null>(
    null,
  );
  const [imported, setImported] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // tick は再計算トリガーとして使う
  void tick;
  const keys = listCurrentUserKeys();
  let totalChars = 0;
  for (const k of keys) {
    const v = rawGetItem(namespacedKey(k));
    totalChars += k.length + (v?.length ?? 0);
  }
  const totalKb = (totalChars / 1024).toFixed(1);

  const doExport = () => {
    setError("");
    const data: Record<string, string> = {};
    for (const k of listCurrentUserKeys()) {
      const v = rawGetItem(namespacedKey(k));
      if (v !== null) data[k] = v;
    }
    const payload: BackupFile = {
      app: "web-os",
      version: 1,
      exportedAt: new Date().toISOString(),
      data,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `webos-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    postNotification(
      "バックアップ",
      "エクスポート完了",
      `${Object.keys(data).length}件のデータをバックアップファイルに書き出しました。`,
    );
    showFeedback(`エクスポートしました（${Object.keys(data).length}件）`);
    beep(880, 0.08, "sine", 0.1);
  };

  const onFile = async (file: File) => {
    setError("");
    setPending(null);
    setImported(false);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<BackupFile>;
      if (
        !parsed ||
        typeof parsed !== "object" ||
        parsed.app !== "web-os" ||
        !parsed.data ||
        typeof parsed.data !== "object" ||
        Array.isArray(parsed.data)
      ) {
        setError("Web OS のバックアップファイルではないようです（形式が一致しません）。");
        return;
      }
      const entries = Object.entries(parsed.data as Record<string, unknown>);
      if (entries.some(([, v]) => typeof v !== "string")) {
        setError("バックアップ内のデータ形式が不正です（値が文字列でない項目があります）。");
        return;
      }
      if (entries.some(([k]) => !isRestorableBackupKey(k))) {
        setError("バックアップ内に復元できないキーが含まれています（システム領域や他のユーザーの領域は復元できません）。");
        return;
      }
      setPending({
        name: file.name,
        entries: entries as [string, string][],
      });
    } catch {
      setError("ファイルを読み込めませんでした。JSON ファイルを選んでください。");
    }
  };

  const doImport = () => {
    if (!pending) return;
    for (const [k, v] of pending.entries) {
      rawSetItem(namespacedKey(k), v);
    }
    const count = pending.entries.length;
    setPending(null);
    setImported(true);
    setTick((t) => t + 1);
    postNotification("バックアップ", "復元完了", `${count}件のデータを復元しました。`);
    showFeedback(`${count}件を復元しました。再読み込みで反映されます。`);
    beep(880, 0.08, "sine", 0.1);
  };

  const doWipe = () => {
    postNotification("バックアップ", "データ全消去", "現在のユーザーのデータを全て消去しました。");
    // localStorage.clear() は現ユーザー分のみ消える実装（lib/users のパッチ）
    localStorage.clear();
    location.reload();
  };

  return (
    <div className={ROOT}>
      <div className={H}>💽 バックアップと復元</div>
      <p className="text-sm text-slate-300">
        現在のユーザーの Web OS データ（設定・メモ・ゲーム記録など）を、JSON ファイルに書き出したり読み込んだりできます。
      </p>
      <div className="rounded bg-slate-800 px-3 py-2 text-sm ring-1 ring-slate-700">
        保存データ: <b>{keys.length}</b> 件 ／ 合計サイズ: 約 <b>{totalKb}</b> KB
        <span className="block text-xs text-slate-400">
          ※ IndexedDB 内のデータ（仮想ファイル等）はこのバックアップには含まれません。
        </span>
      </div>

      {feedback && <p className="text-sm font-semibold text-emerald-300">{feedback}</p>}
      {error && (
        <p className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-200">{error}</p>
      )}

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-slate-200">エクスポート</h3>
        <div>
          <button className={BTN} onClick={doExport}>
            バックアップをダウンロード
          </button>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-slate-200">インポート（復元）</h3>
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
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} onClick={() => fileRef.current?.click()}>
            バックアップファイルを選ぶ
          </button>
          {pending && (
            <button className={BTN} onClick={doImport}>
              {pending.entries.length}件を復元する
            </button>
          )}
        </div>
        {pending && (
          <p className="text-sm text-amber-200">
            「{pending.name}」に {pending.entries.length} 件のデータがあります。復元すると同名のキーは上書きされます。
          </p>
        )}
        {imported && (
          <div className="flex flex-wrap items-center gap-2 rounded bg-slate-800 px-3 py-2 text-sm ring-1 ring-slate-700">
            <span>復元が完了しました。反映には再読み込みが必要です。</span>
            <button className={BTN} onClick={() => location.reload()}>
              再読み込み
            </button>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2 rounded bg-red-950/50 px-3 py-3 ring-1 ring-red-800">
        <h3 className="text-sm font-semibold text-red-200">危険ゾーン：データ全消去</h3>
        <p className="text-sm text-red-100/80">
          現在のユーザーの Web OS データを全て消去します。他のユーザーのデータは消えません。元に戻せません。
        </p>
        {!confirmWipe ? (
          <div>
            <button
              className="rounded bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-600"
              onClick={() => setConfirmWipe(true)}
            >
              全消去する…
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-red-200">本当に全て消去しますか？</span>
            <button
              className="rounded bg-red-600 px-3 py-1.5 text-sm font-bold text-white hover:bg-red-500"
              onClick={doWipe}
            >
              本当に消去する
            </button>
            <button className={BTN2} onClick={() => setConfirmWipe(false)}>
              キャンセル
            </button>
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
}
const STICKY_COLORS: { id: string; bg: string; name: string }[] = [
  { id: "yellow", bg: "#fde68a", name: "黄" },
  { id: "pink", bg: "#fbcfe8", name: "ピンク" },
  { id: "blue", bg: "#bfdbfe", name: "青" },
  { id: "green", bg: "#bbf7d0", name: "緑" },
];

export function StickyApp() {
  const phone = usePhoneLayout();
  const [notes, setNotes] = useLocal<StickyNote[]>("webos.stickyNotes", []);

  const addNote = () => {
    const color = STICKY_COLORS[notes.length % STICKY_COLORS.length].id;
    setNotes((prev) => [
      {
        id: `s-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
        text: "",
        color,
      },
      ...prev,
    ]);
    beep(660, 0.05, "sine", 0.08);
  };

  const updateNote = (id: string, patch: Partial<StickyNote>) => {
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  };

  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center gap-3">
        <div className={H}>🗒️ 付箋メモ</div>
        <button className={BTN} onClick={addNote}>
          ＋ 付箋を追加
        </button>
        <span className="text-sm text-slate-400">{notes.length}枚</span>
      </div>
      <p className="text-sm text-slate-300">
        付箋に直接書き込むと自動で保存されます。
      </p>

      {notes.length === 0 ? (
        <p className="text-sm text-slate-400">
          付箋はまだありません。「付箋を追加」で1枚目を作りましょう。
        </p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3">
          {notes.map((note) => {
            const colorDef =
              STICKY_COLORS.find((c) => c.id === note.color) ?? STICKY_COLORS[0];
            return (
              <div
                key={note.id}
                className="flex min-h-40 flex-col gap-2 rounded p-2 shadow-md"
                style={{ backgroundColor: colorDef.bg }}
              >
                <textarea
                  className="min-h-24 w-full flex-1 resize-none bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-500"
                  value={note.text}
                  onChange={(e) => updateNote(note.id, { text: e.target.value })}
                  placeholder="ここにメモ…"
                />
                <div className="flex items-center gap-1.5">
                  {STICKY_COLORS.map((c) => (
                    <button
                      key={c.id}
                      aria-label={`色を${c.name}に変更`}
                      onClick={() => updateNote(note.id, { color: c.id })}
                      className={`${phone ? "h-10 w-10" : "h-5 w-5"} rounded-full ring-1 ${
                        note.color === c.id
                          ? "ring-2 ring-slate-800"
                          : "ring-slate-400/60 hover:scale-110"
                      }`}
                      style={{ backgroundColor: c.bg }}
                    />
                  ))}
                  <button
                    className="ml-auto rounded bg-slate-900/70 px-2 py-0.5 text-xs text-white hover:bg-red-800"
                    onClick={() => setNotes((prev) => prev.filter((n) => n.id !== note.id))}
                    aria-label="この付箋を削除"
                  >
                    削除
                  </button>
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
}

const SR_ERROR_MESSAGES: Record<string, string> = {
  "not-allowed": "マイクの使用が許可されていません。ブラウザのアドレスバー付近からマイクを許可してください。",
  "service-not-allowed": "音声認識サービスが許可されていません。",
  "no-speech": "音声が検出されませんでした。もう一度お試しください。",
  network: "ネットワークエラーで音声認識ができませんでした。",
  aborted: "音声認識が中断されました。",
  "audio-capture": "マイクが見つからないか、使用できませんでした。",
  "language-not-supported": "日本語の音声認識にこのブラウザは対応していません。",
};

export function SpeechMemoApp() {
  const Ctor = getSpeechRecognitionCtor();
  const supported = Ctor !== null;
  const [listening, setListening] = useState(false);
  const [finalText, setFinalText] = useState("");
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const [memos, setMemos] = useLocal<SpeechMemo[]>("webos.speechMemos", []);
  const [feedback, showFeedback] = useFeedback();
  const recRef = useRef<SpeechRecognitionLike | null>(null);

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
    },
    [],
  );

  const startListening = () => {
    if (!Ctor) return;
    setError("");
    setInterim("");
    const rec = new Ctor();
    rec.lang = "ja-JP";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let interimText = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i];
        const transcript = result[0]?.transcript ?? "";
        if (result.isFinal) {
          if (transcript) setFinalText((prev) => prev + transcript);
        } else {
          interimText += transcript;
        }
      }
      setInterim(interimText);
    };
    rec.onerror = (e) => {
      setError(SR_ERROR_MESSAGES[e.error] ?? `音声認識エラーが発生しました（${e.error}）`);
    };
    rec.onend = () => {
      if (recRef.current === rec) recRef.current = null;
      setListening(false);
      setInterim("");
    };
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
      beep(880, 0.06, "sine", 0.09);
    } catch {
      recRef.current = null;
      setError("音声認識を開始できませんでした。");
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
    showFeedback("メモを保存しました");
    beep(880, 0.08, "sine", 0.1);
  };

  return (
    <div className={ROOT}>
      <div className={H}>🎤 音声入力メモ</div>
      {!supported ? (
        <p className="rounded bg-amber-900/50 px-3 py-2 text-sm text-amber-200">
          このブラウザは音声認識（Web Speech API）に対応していないため、音声入力は使えません。Chrome 系ブラウザでお試しください。下のメモ欄への手入力は使えます。
        </p>
      ) : (
        <p className="text-sm text-slate-300">
          「録音開始」を押して話すと、文字に変換されます。確定したテキストは下の欄に貯まります。
        </p>
      )}

      {supported && (
        <div className="flex flex-wrap items-center gap-2">
          {listening ? (
            <>
              <button className="rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-500" onClick={stopListening}>
                ■ 停止
              </button>
              <span className="flex items-center gap-1.5 text-sm font-semibold text-red-300">
                <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
                認識中…話してください
              </span>
            </>
          ) : (
            <button className={BTN} onClick={startListening}>
              🎙️ 録音開始
            </button>
          )}
        </div>
      )}

      {error && (
        <p className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-200">{error}</p>
      )}
      {feedback && <p className="text-sm font-semibold text-emerald-300">{feedback}</p>}

      <label className={LBL}>
        認識テキスト（手で編集もできます）
        <textarea
          className={`${IN} min-h-24 resize-y`}
          value={finalText}
          onChange={(e) => setFinalText(e.target.value)}
          placeholder="ここに認識結果が入ります"
        />
      </label>
      {interim && <p className="text-sm text-slate-400">認識中: {interim}</p>}
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={saveMemo} disabled={!finalText.trim()}>
          メモとして保存
        </button>
        {finalText && (
          <button
            className={BTN2}
            onClick={() => {
              setFinalText("");
              setInterim("");
            }}
          >
            テキストを消す
          </button>
        )}
      </div>

      <h3 className="text-sm font-semibold text-slate-200">保存済みメモ（{memos.length}件）</h3>
      {memos.length === 0 ? (
        <p className="text-sm text-slate-400">保存済みのメモはまだありません。</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {memos.map((memo) => (
            <li key={memo.id} className="rounded bg-slate-800 px-3 py-2 ring-1 ring-slate-700">
              <p className="whitespace-pre-wrap text-sm text-slate-100">{memo.text}</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500">{fmtTime(memo.at)}</span>
                <button
                  className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-slate-600"
                  onClick={async () => {
                    if (await copyText(memo.text)) showFeedback("メモをコピーしました");
                    else showFeedback("コピーに失敗しました");
                  }}
                >
                  コピー
                </button>
                <button
                  className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100 hover:bg-red-800"
                  onClick={() => setMemos((prev) => prev.filter((m) => m.id !== memo.id))}
                >
                  削除
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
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

export function EyeDropperApp() {
  const Ctor = getEyeDropperCtor();
  const supported = Ctor !== null;
  const [current, setCurrent] = useState<string | null>(null);
  const [history, setHistory] = useLocal<string[]>("webos.eyeDropperHistory", []);
  const [feedback, showFeedback] = useFeedback();
  const [error, setError] = useState("");

  const pick = async () => {
    if (!Ctor) return;
    setError("");
    try {
      const dropper = new Ctor();
      const result = await dropper.open();
      const hex = result.sRGBHex;
      setCurrent(hex);
      setHistory((prev) => [hex, ...prev.filter((h) => h !== hex)].slice(0, 50));
      beep(880, 0.07, "sine", 0.1);
      showFeedback(`色を取得しました: ${hex}`);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        showFeedback("色の取得をキャンセルしました");
      } else {
        setError("色を取得できませんでした。ブラウザに拒否された可能性があります。");
      }
    }
  };

  const copyColor = async (hex: string) => {
    if (await copyText(hex)) {
      showFeedback(`${hex} をコピーしました`);
      beep(740, 0.05, "sine", 0.08);
    } else {
      showFeedback("コピーに失敗しました");
    }
  };

  return (
    <div className={ROOT}>
      <div className={H}>💧 スポイト</div>
      {!supported ? (
        <p className="rounded bg-amber-900/50 px-3 py-2 text-sm text-amber-200">
          このブラウザは EyeDropper API に対応していないため、画面からの色取得は使えません。Chrome / Edge などの Chromium 系ブラウザでお試しください。下の履歴の閲覧・コピーは使えます。
        </p>
      ) : (
        <>
          <p className="text-sm text-slate-300">
            「色を取得」を押すとスポイトが出ます。画面上の好きな場所をクリックすると、その色（HEX）が分かります。
          </p>
          <div>
            <button className={BTN} onClick={pick}>
              🎨 色を取得
            </button>
          </div>
        </>
      )}

      {error && (
        <p className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-200">{error}</p>
      )}
      {feedback && <p className="text-sm font-semibold text-emerald-300">{feedback}</p>}

      {current && (
        <button
          className="flex w-full items-center gap-4 rounded bg-slate-800 px-3 py-3 text-left ring-1 ring-slate-700 transition hover:bg-slate-700"
          onClick={() => copyColor(current)}
          title="タップでコピー"
        >
          <span
            className="h-20 w-20 shrink-0 rounded-lg ring-1 ring-white/30"
            style={{ backgroundColor: current }}
          />
          <span>
            <span className="block font-mono text-3xl font-bold text-white">{current}</span>
            <span className="text-xs text-slate-400">タップで HEX をコピー</span>
          </span>
        </button>
      )}

      <h3 className="text-sm font-semibold text-slate-200">履歴（{history.length}件）</h3>
      {history.length === 0 ? (
        <p className="text-sm text-slate-400">まだ色を取得していません。</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {history.map((hex, i) => (
              <button
                key={`${hex}-${i}`}
                onClick={() => {
                  setCurrent(hex);
                  void copyColor(hex);
                }}
                className="flex items-center gap-2 rounded bg-slate-800 py-1 pr-2 pl-1 ring-1 ring-slate-700 transition hover:bg-slate-700"
                title="タップでコピー"
              >
                <span
                  className="h-7 w-7 rounded ring-1 ring-white/30"
                  style={{ backgroundColor: hex }}
                />
                <span className="font-mono text-xs text-slate-100">{hex}</span>
              </button>
            ))}
          </div>
          <div>
            <button
              className={BTN2}
              onClick={() => {
                setHistory([]);
                showFeedback("履歴を消去しました");
              }}
            >
              履歴を全消去
            </button>
          </div>
        </>
      )}
    </div>
  );
}
