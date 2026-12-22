import { useEffect, useRef, useState } from "react";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal, AppHeader, Tabs, Switch, SEL } from "./shared";
import {
  createUser,
  deleteUser,
  lockNow,
  removeUserPassword,
  renameUser,
  setUserPassword,
  useUsers,
  userHasPassword,
  verifyUserPassword,
  switchUser,
  rawGetItem,
  rawKeys,
} from "../../lib/users";
import { vaultChangePassphrase, vaultEnabled } from "../../lib/dataVault";
import { WALLPAPERS, updateSettings, useOsSettings } from "../../lib/settings";
import { applyThemePack, decodeThemePackCode, downloadThemePack, encodeThemePackCode, parseThemePack, serializeThemePack } from "../../lib/themePack";
import { LIVE_WALLPAPERS } from "../../lib/liveWallpaper";
import { useWallpaperChoices } from "../../lib/supporterRewards";
import LiveWallpaper from "../../components/LiveWallpaper";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import {
  applyThemePreset,
  deleteThemePreset,
  saveThemePreset,
  themePresetCode,
  useThemePresets,
} from "../../lib/themePresets";
import "../../lib/i18n/wave8theme";
import { playSfx, setSfxEnabled, useSfxEnabled } from "../../lib/sfx";

import { t } from "../../lib/i18n";
import "../i18n/pack-osapps";
import "../../lib/i18n/wave6";
import { I18nText } from "../../components/I18nText";
function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

const ICON_PRESETS = ["smile", "bird", "paw-print", "rocket", "cherry", "trophy", "gamepad-2", "sparkles", "leaf", "star"];

/* ================= ユーザー ================= */

export function UsersApp() {
  const { users, active } = useUsers();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 新規作成
  const [newName, setNewName] = useState("");
  const [newIcon, setNewIcon] = useState(ICON_PRESETS[0]);
  const [newPw, setNewPw] = useState("");
  const [newPw2, setNewPw2] = useState("");
  const [showNewPw, setShowNewPw] = useState(false);

  // 現在ユーザーの編集
  const [editName, setEditName] = useState(active.name);
  const [editIcon, setEditIcon] = useState(active.icon);
  useEffect(() => {
    setEditName(active.name);
    setEditIcon(active.icon);
  }, [active.id, active.name, active.icon]);

  // パスワード管理（現在ユーザー）
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNext, setPwNext] = useState("");
  const [pwNext2, setPwNext2] = useState("");
  const [showPwNext, setShowPwNext] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // B09追加: 検索・並び替え・活動ログ・容量診断
  const [query, setQuery] = useState("");
  const [sortMode, setSortMode] = useLocal<"created" | "createdDesc" | "name">("webos.users.sort", "created");
  const [activityLog, setActivityLog] = useLocal<{ at: number; text: string }[]>("webos.users.activitylog", []);
  // Round 2: ロック状態フィルタ＋操作ログの絞り込み/全件表示/コピー
  const [lockFilter, setLockFilter] = useLocal<"all" | "pw" | "lock" | "none">("webos.users.lockfilter", "all");
  const [logQuery, setLogQuery] = useState("");
  const [showAllLog, setShowAllLog] = useState(false);
  const [copiedLog, setCopiedLog] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [usageTick, setUsageTick] = useState(0);

  const hasPw = userHasPassword(active.id);

  const log = (text: string) =>
    setActivityLog((prev) => [{ at: Date.now(), text }, ...prev].slice(0, 50));

  const pwStrength = (pw: string): { score: number; label: string } => {
    if (!pw) return { score: 0, label: "" };
    let s = 0;
    if (pw.length >= 8) s++;
    if (pw.length >= 12) s++;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
    if (/\d/.test(pw)) s++;
    if (/[^a-zA-Z0-9]/.test(pw)) s++;
    const labels = [t("とても弱い"), t("弱い"), t("普通"), t("強い"), t("とても強い"), t("最強")];
    return { score: s, label: labels[s] };
  };
  const genPassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%";
    const buf = new Uint32Array(16);
    crypto.getRandomValues(buf);
    return Array.from(buf, (n) => chars[n % chars.length]).join("");
  };
  const strengthBar = (pw: string) => {
    const st = pwStrength(pw);
    if (!pw) return null;
    return (
      <div className="flex items-center gap-2">
        <div className="h-2 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-slate-900">
          <div
            className={`h-full ${st.score <= 1 ? "bg-red-500" : st.score <= 3 ? "bg-amber-500" : "bg-emerald-500"}`}
            style={{ width: `${(st.score / 5) * 100}%` }}
          />
        </div>
        <span className="text-xs text-slate-600 dark:text-slate-300">{st.label}</span>
      </div>
    );
  };

  const create = async () => {
    setError(null);
    setNotice(null);
    if (!newName.trim()) {
      setError(t("名前を入力してください"));
      return;
    }
    if (users.some((u) => u.name === newName.trim())) {
      setError(t("同じ名前のユーザーが既にいます"));
      return;
    }
    if (newPw && newPw !== newPw2) {
      setError(t("パスワードが確認用と一致しません"));
      return;
    }
    try {
      const u = createUser(newName, newIcon || "smile");
      if (newPw) await setUserPassword(u.id, newPw);
      log(t("ユーザーを作成しました"));
      setNewName("");
      setNewPw("");
      setNewPw2("");
      setNotice(t("ユーザー「{name}」を作成しました", { name: u.name }));
    } catch (e) {
      setError(t("作成に失敗しました: {msg}", { msg: errMsg(e) }));
    }
  };

  const duplicateUser = async (src: (typeof users)[number]) => {
    setError(null);
    try {
      const u = createUser(t("{name}のコピー", { name: src.name }), src.icon);
      log(t("ユーザーを複製しました"));
      setNotice(t("ユーザー「{name}」を作成しました", { name: u.name }));
    } catch (e) {
      setError(t("作成に失敗しました: {msg}", { msg: errMsg(e) }));
    }
  };

  const saveProfile = () => {
    renameUser(active.id, editName, editIcon);
    log(t("名前とアイコンを更新しました"));
    setNotice(t("名前とアイコンを更新しました"));
  };

  const savePassword = async () => {
    setError(null);
    setNotice(null);
    if (hasPw) {
      const ok = await verifyUserPassword(active.id, pwCurrent);
      if (!ok) {
        setError(t("現在のパスワードが違います"));
        return;
      }
    }
    if (!pwNext) {
      setError(t("新しいパスワードを入力してください"));
      return;
    }
    if (pwNext !== pwNext2) {
      setError(t("新しいパスワードが確認用と一致しません"));
      return;
    }
    try {
      // Data Vault sync (review #7): re-wrap the DEK together with
      // the password change while encryption is on; abort on failure.
      if (vaultEnabled(active.id)) {
        const okV = await vaultChangePassphrase(pwCurrent, pwNext, active.id);
        if (!okV) {
          setError(t("データ暗号化のパスフレーズと一致しません。暗号化設定からパスフレーズを変更してください"));
          return;
        }
      }
      await setUserPassword(active.id, pwNext);
      setPwCurrent("");
      setPwNext("");
      setPwNext2("");
      log(t("パスワードを設定しました"));
      setNotice(t("パスワードを設定しました"));
    } catch (e) {
      setError(t("パスワードの設定に失敗しました: {msg}", { msg: errMsg(e) }));
    }
  };

  const removePw = async () => {
    setError(null);
    const ok = await verifyUserPassword(active.id, pwCurrent);
    if (!ok) {
      setError(t("現在のパスワードが違います"));
      return;
    }
    // Guard (review #7): no password removal while the vault is on.
    if (vaultEnabled(active.id)) {
      setError(t("データ暗号化が有効な間はパスワードを解除できません。先に暗号化を無効にしてください"));
      return;
    }
    removeUserPassword(active.id);
    setPwCurrent("");
    log(t("パスワードを解除しました"));
    setNotice(t("パスワードを解除しました"));
  };

  const copyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1500);
    } catch {
      setError(t("クリップボードへのコピーに失敗しました"));
    }
  };

  const exportUsers = () => {
    const data = users.map((u) => ({
      id: u.id,
      name: u.name,
      icon: u.icon,
      createdAt: new Date(u.createdAt).toISOString(),
      hasPassword: !!u.pw,
      hasPattern: !!u.pattern,
      hasBiometric: !!u.webauthn,
      active: u.id === active.id,
    }));
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "webos-users.json";
    a.click();
    URL.revokeObjectURL(url);
    setNotice(t("ユーザー一覧を書き出しました"));
  };

  // ユーザーごとの保存容量（名前空間キー u/<id>/ の件数とバイト数）
  const usageOf = (id: string): { keys: number; bytes: number } => {
    void usageTick;
    let keys = 0;
    let bytes = 0;
    for (const k of rawKeys()) {
      if (k.startsWith(`u/${id}/`)) {
        keys++;
        bytes += (rawGetItem(k) ?? "").length + k.length;
      }
    }
    return { keys, bytes };
  };
  const fmtBytes = (n: number) =>
    n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / (1024 * 1024)).toFixed(2)} MB`;
  const daysSince = (ts: number) => Math.max(0, Math.floor((Date.now() - ts) / 86400000));

  const visibleUsers = users
    .filter((u) => !query.trim() || u.name.toLowerCase().includes(query.trim().toLowerCase()))
    .filter((u) =>
      lockFilter === "all"
        ? true
        : lockFilter === "pw"
          ? !!u.pw
          : lockFilter === "lock"
            ? !!(u.pw || u.pattern || u.webauthn)
            : !(u.pw || u.pattern || u.webauthn),
    )
    .slice()
    .sort((a, b) =>
      sortMode === "name" ? a.name.localeCompare(b.name) : sortMode === "createdDesc" ? b.createdAt - a.createdAt : a.createdAt - b.createdAt,
    );
  const pwCount = users.filter((u) => u.pw).length;
  const lockCount = users.filter((u) => u.pw || u.pattern || u.webauthn).length;
  const noLockCount = users.length - lockCount;
  // Round 2: 全ユーザーの保存データ合計（集計表示）
  const totalUsage = users.reduce(
    (acc, u) => {
      const us = usageOf(u.id);
      return { keys: acc.keys + us.keys, bytes: acc.bytes + us.bytes };
    },
    { keys: 0, bytes: 0 },
  );
  // Round 2: 操作ログの絞り込み（表示は既定10件、全件表示に切替可）
  const filteredLog = activityLog.filter(
    (e) => !logQuery.trim() || e.text.toLowerCase().includes(logQuery.trim().toLowerCase()),
  );
  const visibleLog = showAllLog ? filteredLog : filteredLog.slice(0, 10);
  const copyLog = async () => {
    try {
      await navigator.clipboard.writeText(
        visibleLog.map((e) => `${new Date(e.at).toLocaleString("ja-JP")} ${e.text}`).join("\n"),
      );
      setCopiedLog(true);
      window.setTimeout(() => setCopiedLog(false), 1500);
    } catch {
      setError(t("クリップボードへのコピーに失敗しました"));
    }
  };

  const iconPicker = (value: string, set: (v: string) => void) => (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-1">
        {ICON_PRESETS.map((ic) => (
          <button
            key={ic}
            className={`rounded px-2 py-1 text-lg ${value === ic ? "bg-sky-700" : "bg-slate-100 dark:bg-slate-800"}`}
            onClick={() => set(ic)}
            type="button"
          >
            <NamedIcon name={ic} size={18} />
          </button>
        ))}
        <button
          type="button"
          className="rounded bg-slate-700 px-2 py-1 text-sm"
          onClick={() => set(ICON_PRESETS[Math.floor(Math.random() * ICON_PRESETS.length)])}
        >
          {<I18nText jp={"ランダム"} />}
        </button>
      </div>
      <input
        className={`${IN} max-w-32`}
        value={value}
        onChange={(e) => set(e.target.value)}
        placeholder={t("自由入力")}
        maxLength={4}
      />
    </div>
  );

  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center gap-2">
        <AppHeader title={t("ユーザー")} />
        <span className="rounded-full bg-sky-900/70 px-2.5 py-1 text-xs">{t("全{count}人", { count: users.length })}</span>
        <span className="rounded-full bg-emerald-900/70 px-2.5 py-1 text-xs">{t("パスワードあり {count}人", { count: pwCount })}</span>
        <span className="rounded-full bg-violet-900/70 px-2.5 py-1 text-xs">{t("ロック方法あり {count}人", { count: lockCount })}</span>
        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs">{t("使用中: {name}", { name: active.name })}</span>
        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs">{t("保存データ {keys}件 / {size}", { keys: totalUsage.keys, size: fmtBytes(totalUsage.bytes) })}</span>
      </div>
      {error && <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {notice && <div className="rounded bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm text-slate-200">{notice}</div>}

      <div className="flex flex-wrap items-center gap-2">
        <input
          className={`${IN} min-w-40 flex-1`}
          placeholder={t("名前でユーザーを検索")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={t("ユーザーを検索")}
        />
        <select
          className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-1.5 text-sm text-slate-100 ring-1 ring-slate-300 dark:ring-slate-700"
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value as typeof sortMode)}
          aria-label={t("並び替え")}
        >
          <option value="created">{t("作成順（古い順）")}</option>
          <option value="createdDesc">{t("作成順（新しい順）")}</option>
          <option value="name">{t("名前順")}</option>
        </select>
        <select
          className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-1.5 text-sm text-slate-100 ring-1 ring-slate-300 dark:ring-slate-700"
          value={lockFilter}
          onChange={(e) => setLockFilter(e.target.value as typeof lockFilter)}
          aria-label={t("絞り込み")}
        >
          <option value="all">{t("全{count}人", { count: users.length })}</option>
          <option value="pw">{t("パスワードあり {count}人", { count: pwCount })}</option>
          <option value="lock">{t("ロック方法あり {count}人", { count: lockCount })}</option>
          <option value="none">{t("ロック方法なし {count}人", { count: noLockCount })}</option>
        </select>
        {(query.trim() || lockFilter !== "all") && (
          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs">{t("全{count}件", { count: visibleUsers.length })}</span>
        )}
        {(query.trim() || lockFilter !== "all") && (
          <button className={BTN2} onClick={() => { setQuery(""); setLockFilter("all"); }}>
            {t("クリア")}</button>
        )}
        <button className={BTN2} onClick={exportUsers}>
          {t("一覧をJSONで書き出し")}</button>
        <button className={BTN2} onClick={() => setUsageTick((n) => n + 1)}>
          {t("容量を再計算")}</button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {visibleUsers.map((u) => {
          const usage = usageOf(u.id);
          return (
            <div
              key={u.id}
              className={`flex flex-col gap-2 rounded-xl p-3 ring-1 ${
                u.id === active.id ? "bg-sky-900/50 ring-sky-700" : "bg-slate-100 dark:bg-slate-800/60 ring-slate-300 dark:ring-slate-700/50"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <NamedIcon name={u.icon} size={30} />
                <div className="min-w-0 flex-1">
                  <span className="font-semibold">{u.name}</span>
                  {u.id === active.id && <span className="ml-2 rounded bg-sky-600 px-1.5 py-0.5 text-xs">{t("使用中")}</span>}
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {t("作成日:")}{new Date(u.createdAt).toLocaleDateString("ja-JP")}（{t("{days}日経過", { days: daysSince(u.createdAt) })}）
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                <span className={`rounded px-1.5 py-0.5 text-xs ${u.pw ? "bg-emerald-800 text-emerald-100" : "bg-slate-700 text-slate-600 dark:text-slate-300"}`}>
                  {u.pw ? <I18nText jp={"パスワードあり"} /> : t("パスワードなし")}
                </span>
                <span className={`rounded px-1.5 py-0.5 text-xs ${u.pattern ? "bg-emerald-800 text-emerald-100" : "bg-slate-700 text-slate-600 dark:text-slate-300"}`}>
                  {u.pattern ? t("パターンあり") : t("パターンなし")}
                </span>
                <span className={`rounded px-1.5 py-0.5 text-xs ${u.webauthn ? "bg-emerald-800 text-emerald-100" : "bg-slate-700 text-slate-600 dark:text-slate-300"}`}>
                  {u.webauthn ? t("生体認証あり") : t("生体認証なし")}
                </span>
                <span className="rounded bg-slate-700 px-1.5 py-0.5 text-xs text-slate-200">
                  {t("保存データ {keys}件 / {size}", { keys: usage.keys, size: fmtBytes(usage.bytes) })}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button className={BTN2} onClick={() => void copyId(u.id)}>
                  {copiedId === u.id ? <I18nText jp={"コピーしました"} /> : t("IDをコピー")}
                </button>
                <button className={BTN2} onClick={() => void duplicateUser(u)}>
                  {t("複製")}</button>
                {u.id !== active.id && (
                  <>
                    <button className={BTN} onClick={() => switchUser(u.id)}>
                      {t("切り替え")}</button>
                    {confirmDeleteId === u.id ? (
                      <>
                        <span className="text-xs text-amber-300">{t("このユーザーのデータも全て消えます")}</span>
                        <button
                          className="rounded bg-red-600 px-2 py-1 text-xs text-white"
                          onClick={() => {
                            deleteUser(u.id);
                            setConfirmDeleteId(null);
                            log(t("ユーザーを削除しました"));
                            setNotice(t("ユーザー「{name}」を削除しました", { name: u.name }));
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
            </div>
          );
        })}
        {visibleUsers.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("検索に一致するユーザーがいません")}</p>}
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">{t("ユーザーを切り替えると画面が再読み込みされます。")}</p>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
          <div className="text-sm font-semibold">{t("現在のユーザー（")}{active.name}{t("）の編集")}</div>
          <div className="flex items-center gap-3 rounded bg-slate-100 dark:bg-slate-900/60 p-2">
            <NamedIcon name={editIcon || "smile"} size={36} />
            <div>
              <div className="text-sm font-semibold">{editName || active.name}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{t("プレビュー")}</div>
            </div>
          </div>
          <label className={LBL}>
            {t("名前")}<input className={IN} value={editName} onChange={(e) => setEditName(e.target.value)} />
          </label>
          {editName.trim() && editName.trim() !== active.name && users.some((u) => u.id !== active.id && u.name === editName.trim()) && (
            <p className="text-xs text-amber-300">{t("同じ名前のユーザーが既にいます")}</p>
          )}
          <span className={LBL}>{t("アイコン")}</span>
          {iconPicker(editIcon, setEditIcon)}
          <div>
            <button className={BTN} onClick={saveProfile}>
              {t("保存")}</button>
          </div>
          <button
            className="rounded bg-amber-700 px-3 py-1.5 text-sm text-white hover:bg-amber-600"
            onClick={() => lockNow()}
          >
            {<I18nText jp={"今すぐロック"} />}</button>
        </div>

        <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
          <div className="text-sm font-semibold">{t("新規ユーザー作成")}</div>
          <label className={LBL}>
            {t("名前")}<input className={IN} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t("例: たろう")} />
          </label>
          <span className={LBL}>{t("アイコン")}</span>
          {iconPicker(newIcon, setNewIcon)}
          <label className={LBL}>
            {t("パスワード（任意）")}
            <span className="flex gap-2">
              <input className={IN} type={showNewPw ? "text" : "password"} value={newPw} onChange={(e) => setNewPw(e.target.value)} />
              <button type="button" className={`${BTN2} shrink-0`} onClick={() => setShowNewPw((v) => !v)}>
                {showNewPw ? t("隠す") : t("表示")}
              </button>
              <button type="button" className={`${BTN2} shrink-0`} onClick={() => { const p = genPassword(); setNewPw(p); setNewPw2(p); setShowNewPw(true); }}>
                {<I18nText jp={"生成"} />}
              </button>
            </span>
          </label>
          {strengthBar(newPw)}
          <label className={LBL}>
            {t("パスワード確認")}<input className={IN} type={showNewPw ? "text" : "password"} value={newPw2} onChange={(e) => setNewPw2(e.target.value)} />
          </label>
          <div>
            <button className={BTN} onClick={() => void create()}>
              {t("作成")}</button>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
        <div className="text-sm font-semibold">{t("パスワード管理（現在のユーザー:")}{active.name}）</div>
        {hasPw && (
          <label className={LBL}>
            {t("現在のパスワード")}<input className={IN} type="password" value={pwCurrent} onChange={(e) => setPwCurrent(e.target.value)} />
          </label>
        )}
        <label className={LBL}>
          {hasPw ? t("新しいパスワード") : t("パスワード")}
          <span className="flex gap-2">
            <input className={IN} type={showPwNext ? "text" : "password"} value={pwNext} onChange={(e) => setPwNext(e.target.value)} />
            <button type="button" className={`${BTN2} shrink-0`} onClick={() => setShowPwNext((v) => !v)}>
              {showPwNext ? t("隠す") : t("表示")}
            </button>
            <button type="button" className={`${BTN2} shrink-0`} onClick={() => { const p = genPassword(); setPwNext(p); setPwNext2(p); setShowPwNext(true); }}>
              {<I18nText jp={"生成"} />}
            </button>
          </span>
        </label>
        {strengthBar(pwNext)}
        <label className={LBL}>
          {hasPw ? t("新しいパスワード確認") : t("パスワード確認")}
          <input className={IN} type={showPwNext ? "text" : "password"} value={pwNext2} onChange={(e) => setPwNext2(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          <button className={BTN} onClick={() => void savePassword()}>
            {hasPw ? t("パスワードを変更") : t("パスワードを設定")}
          </button>
          {hasPw && (
            <button className="rounded bg-red-800 px-3 py-1.5 text-sm text-white hover:bg-red-700" onClick={() => void removePw()}>
              {t("パスワードを解除")}</button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex-1 text-sm font-semibold">{t("最近の操作ログ")}</div>
          <span className="rounded-full bg-slate-100 dark:bg-slate-900 px-2.5 py-1 text-xs">{t("全{count}件", { count: filteredLog.length })}</span>
          {filteredLog.length > 0 && (
            <button className={BTN2} onClick={() => void copyLog()}>
              {copiedLog ? <I18nText jp={"コピーしました"} /> : t("ログをコピー")}
            </button>
          )}
          {activityLog.length > 0 && (
            <button className={BTN2} onClick={() => setActivityLog([])}>
              {t("ログを消去")}</button>
          )}
        </div>
        {activityLog.length > 0 && (
          <input
            className={`${IN} min-w-40`}
            placeholder={t("ログを絞り込み")}
            value={logQuery}
            onChange={(e) => setLogQuery(e.target.value)}
            aria-label={t("ログを絞り込み")}
          />
        )}
        {activityLog.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">{t("まだ操作ログがありません")}</p>
        ) : filteredLog.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">{t("条件に一致するエントリがありません")}</p>
        ) : (
          <div className="flex flex-col gap-1">
            {visibleLog.map((e, i) => (
              <div key={`${e.at}-${i}`} className="flex gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span className="shrink-0 text-slate-500">{new Date(e.at).toLocaleString("ja-JP")}</span>
                <span>{e.text}</span>
              </div>
            ))}
          </div>
        )}
        {filteredLog.length > 10 && (
          <div>
            <button className={BTN2} onClick={() => setShowAllLog((v) => !v)}>
              {showAllLog ? t("10件だけ表示") : t("すべて表示")}
            </button>
          </div>
        )}
      </div>

      <div className="rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300 ring-1 ring-slate-300 dark:ring-slate-700/50">
        <div className="mb-1 text-sm font-semibold text-slate-100">{t("データの分離について（正直な説明）")}</div>
        <p>
          <b>{t("ユーザーごとに分離されるもの:")}</b> {t("OS の設定、インストール済みアプリ、各アプリの保存データ（メモ・ゲームの記録など）、仮想ファイル。")}</p>
        <p>
          <b>{t("分離されないもの:")}</b> {t("Linux のスナップショット、実フォルダへのアクセス許可（ファイルマネージャーで許可したフォルダ）は全ユーザー共通です。")}</p>
      </div>
    </div>
  );
}


/* ================= 壁紙スタジオ ================= */

type WallKind = "gradient" | "bokeh" | "wave" | "dots" | "rings" | "stripes" | "grid" | "checker";

interface SavedWall {
  id: string;
  at: number;
  name: string;
  kind: WallKind;
  a: string;
  b: string;
  c: string;
  useC: boolean;
  angle: number;
  density: number;
  opacity: number;
  text: string;
  textSize: number;
}

const GRAD_PRESETS: { name: string; a: string; b: string }[] = [
  { name: t("夜空"), a: "#0f172a", b: "#0369a1" },
  { name: t("夕焼け"), a: "#7f1d1d", b: "#f59e0b" },
  { name: t("森"), a: "#022c22", b: "#16a34a" },
  { name: t("桜"), a: "#831843", b: "#f472b6" },
  { name: t("海"), a: "#172554", b: "#06b6d4" },
  { name: t("ぶどう"), a: "#2e1065", b: "#9333ea" },
];

function hexRgb(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((x) => x + x).join("") : h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function luminance(hex: string): number {
  const { r, g, b } = hexRgb(hex);
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}
function hexToHsl(hex: string): string {
  const { r, g, b } = hexRgb(hex);
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return `HSL 0° / 0% / ${Math.round(l * 100)}%`;
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
  else if (max === gn) h = ((bn - rn) / d + 2) * 60;
  else h = ((rn - gn) / d + 4) * 60;
  return `HSL ${Math.round(h)}° / ${Math.round(s * 100)}% / ${Math.round(l * 100)}%`;
}
function randomHex(): string {
  const buf = new Uint8Array(3);
  crypto.getRandomValues(buf);
  return "#" + Array.from(buf, (n) => n.toString(16).padStart(2, "0")).join("");
}

export function WallpapersApp() {
  const settings = useOsSettings();
  // Standard presets + supporter-exclusive wallpapers (locked
  // ones shown with a lock, 2026-12-13).
  const wpChoices = useWallpaperChoices(true);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [kind, setKind] = useLocal<WallKind>("webos.wallpapers.kind", "gradient");
  const [colorA, setColorA] = useLocal("webos.wallpapers.colorA", GRAD_PRESETS[0].a);
  const [colorB, setColorB] = useLocal("webos.wallpapers.colorB", GRAD_PRESETS[0].b);
  const [colorC, setColorC] = useLocal("webos.wallpapers.colorC", "#f472b6");
  const [useC, setUseC] = useLocal("webos.wallpapers.useColorC", false);
  const [angle, setAngle] = useLocal("webos.wallpapers.angle", 45);
  const [density, setDensity] = useLocal("webos.wallpapers.density", 5);
  const [opacity, setOpacity] = useLocal("webos.wallpapers.opacity", 60);
  const [overlayText, setOverlayText] = useLocal("webos.wallpapers.text", "");
  const [textSize, setTextSize] = useLocal("webos.wallpapers.textSize", 64);
  const [favorites, setFavorites] = useLocal<SavedWall[]>("webos.wallpapers.favorites", []);
  const [history, setHistory] = useLocal<SavedWall[]>("webos.wallpapers.history", []);
  const [favName, setFavName] = useState("");
  // Round 3 (Cycle 4): お気に入り・適用履歴の名前検索
  const [savedQuery, setSavedQuery] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [uploadInfo, setUploadInfo] = useState<string | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  // Wave 6: theme & sfx pack export/import + the sfx switch live
  // here (the wallpaper/theme app) rather than in Settings.
  const sfxOn = useSfxEnabled();
  const [packText, setPackText] = useState("");
  const [packMsg, setPackMsg] = useState<string | null>(null);
  // Wave 8: named theme presets + short share codes, and the live
  // wallpaper picker (the picker itself is rendered below).
  const themePresets = useThemePresets();
  const [presetName, setPresetName] = useState("");
  const [codeText, setCodeText] = useState("");
  const [codeMsg, setCodeMsg] = useState<string | null>(null);
  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCodeMsg(t("共有コードをコピーしました"));
    } catch {
      setCodeMsg(t("共有コードを読み込めませんでした（形式が違うようです）"));
    }
  };
  const importCode = (code: string) => {
    const pack = decodeThemePackCode(code);
    if (!pack) {
      setCodeMsg(t("共有コードを読み込めませんでした（形式が違うようです）"));
      playSfx("error");
      return;
    }
    applyThemePack(pack);
    setCodeMsg(t("共有コードを適用しました"));
  };
  const packFileRef = useRef<HTMLInputElement>(null);
  const importPackText = (text: string) => {
    const pack = parseThemePack(text);
    if (!pack) {
      setPackMsg(t("テーマパックを読み込めませんでした（形式が違うようです）"));
      playSfx("error");
      return;
    }
    applyThemePack(pack);
    setPackMsg(t("テーマパックを適用しました"));
  };

  const snapshot = (name: string): SavedWall => ({
    id: `w-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    at: Date.now(),
    name,
    kind, a: colorA, b: colorB, c: colorC, useC, angle, density, opacity, text: overlayText, textSize,
  });
  const restore = (s: SavedWall) => {
    setKind(s.kind); setColorA(s.a); setColorB(s.b); setColorC(s.c); setUseC(s.useC);
    setAngle(s.angle); setDensity(s.density); setOpacity(s.opacity); setOverlayText(s.text); setTextSize(s.textSize);
    setNotice(t("「{name}」を呼び出しました", { name: s.name }));
  };

  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const W = canvas.width;
    const Hh = canvas.height;
    const rad = ((angle % 360) * Math.PI) / 180;
    const cx = W / 2, cy = Hh / 2;
    const len = Math.abs(W * Math.cos(rad)) + Math.abs(Hh * Math.sin(rad));
    const grad = ctx.createLinearGradient(cx - (Math.cos(rad) * len) / 2, cy - (Math.sin(rad) * len) / 2, cx + (Math.cos(rad) * len) / 2, cy + (Math.sin(rad) * len) / 2);
    grad.addColorStop(0, colorA);
    if (useC) grad.addColorStop(0.5, colorC);
    grad.addColorStop(1, colorB);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, Hh);
    let seed = 42;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const alpha = Math.max(0.05, Math.min(1, opacity / 100));
    if (kind === "bokeh") {
      const count = 8 + density * 7;
      for (let i = 0; i < count; i++) {
        const x = rnd() * W;
        const y = rnd() * Hh;
        const r = 8 + rnd() * 42;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(255,255,255,${0.35 * alpha + 0.1})`);
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind === "wave") {
      ctx.lineWidth = 2;
      const rows = 3 + density;
      for (let row = 0; row < rows; row++) {
        ctx.strokeStyle = `rgba(255,255,255,${(0.08 + row * 0.04) * alpha + 0.04})`;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 6) {
          const y = 30 + row * (Hh / rows) + Math.sin(x / 70 + row * 1.3) * 22;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else if (kind === "dots") {
      ctx.fillStyle = `rgba(255,255,255,${0.5 * alpha + 0.05})`;
      const gap = Math.max(18, 58 - density * 4);
      for (let y = gap / 2; y < Hh; y += gap) {
        for (let x = gap / 2; x < W; x += gap) {
          ctx.beginPath();
          ctx.arc(x, y, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (kind === "rings") {
      ctx.lineWidth = 3;
      const step = Math.max(24, 90 - density * 6);
      for (let r = step; r < Math.max(W, Hh); r += step) {
        ctx.strokeStyle = `rgba(255,255,255,${0.28 * alpha + 0.03})`;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (kind === "stripes") {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-Math.PI / 6);
      const gap = Math.max(20, 80 - density * 6);
      for (let x = -W; x < W; x += gap * 2) {
        ctx.fillStyle = `rgba(255,255,255,${0.16 * alpha + 0.02})`;
        ctx.fillRect(x, -Hh, gap, Hh * 2);
      }
      ctx.restore();
    } else if (kind === "grid") {
      ctx.strokeStyle = `rgba(255,255,255,${0.3 * alpha + 0.03})`;
      ctx.lineWidth = 1;
      const gap = Math.max(20, 80 - density * 6);
      for (let x = 0; x <= W; x += gap) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, Hh); ctx.stroke(); }
      for (let y = 0; y <= Hh; y += gap) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    } else if (kind === "checker") {
      const size = Math.max(24, 100 - density * 8);
      ctx.fillStyle = `rgba(255,255,255,${0.14 * alpha + 0.02})`;
      for (let y = 0; y < Hh / size; y++) {
        for (let x = 0; x < W / size; x++) {
          if ((x + y) % 2 === 0) ctx.fillRect(x * size, y * size, size, size);
        }
      }
    }
    if (overlayText.trim()) {
      ctx.font = `700 ${textSize}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 12;
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.fillText(overlayText.trim(), cx, cy, W - 48);
      ctx.shadowBlur = 0;
    }
  };

  useEffect(draw, [kind, colorA, colorB, colorC, useC, angle, density, opacity, overlayText, textSize]);

  const pushHistory = (name: string) => setHistory((prev) => [snapshot(name), ...prev].slice(0, 12));

  const applyCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const url = canvas.toDataURL("image/jpeg", 0.85);
      updateSettings({ wallpaperImage: url });
      pushHistory(t("カスタム壁紙"));
      setNotice(t("壁紙を設定しました"));
      setError(null);
    } catch (e) {
      setError(t("壁紙の設定に失敗しました: {msg}", { msg: errMsg(e) }));
    }
  };

  const downloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "webos-wallpaper.png";
    a.click();
    setNotice(t("PNG画像をダウンロードしました"));
  };

  const onUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setError(null);
    try {
      const bmp = await createImageBitmap(f);
      try {
        const scale = Math.min(1, 1280 / bmp.width);
        const w = Math.max(1, Math.round(bmp.width * scale));
        const h = Math.max(1, Math.round(bmp.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error(t("Canvas が使えません"));
        ctx.drawImage(bmp, 0, 0, w, h);
        updateSettings({ wallpaperImage: canvas.toDataURL("image/jpeg", 0.85) });
        setUploadInfo(t("元サイズ {ow}×{oh} → 適用サイズ {w}×{h} / {size}", { ow: bmp.width, oh: bmp.height, w, h, size: `${Math.round(f.size / 1024)} KB` }));
        setNotice(t("画像「{name}」を壁紙に設定しました", { name: f.name }));
      } finally {
        bmp.close();
      }
    } catch (err) {
      setError(t("画像の読み込みに失敗しました: {msg}", { msg: errMsg(err) }));
    }
  };

  const resetPreset = () => {
    updateSettings({ wallpaperImage: undefined });
    setNotice(t("プリセット壁紙に戻しました"));
  };

  const copyHex = async (hex: string) => {
    try {
      await navigator.clipboard.writeText(hex);
      setCopiedHex(hex);
      window.setTimeout(() => setCopiedHex((c) => (c === hex ? null : c)), 1500);
    } catch {
      setError(t("クリップボードへのコピーに失敗しました"));
    }
  };

  const saveFavorite = () => {
    const name = favName.trim() || t("お気に入り {count}", { count: favorites.length + 1 });
    setFavorites((prev) => [snapshot(name), ...prev].slice(0, 24));
    setFavName("");
    setNotice(t("お気に入りに保存しました"));
  };

  const kindTabs: [WallKind, string][] = [
    ["gradient", t("グラデーション")],
    ["bokeh", t("円ボケ")],
    ["wave", t("波線")],
    ["dots", t("ドット格子")],
    ["rings", t("同心円")],
    ["stripes", t("ストライプ")],
    ["grid", t("グリッド")],
    ["checker", t("市松模様")],
  ];
  const ratio = contrastRatio(colorA, colorB);
  const savedQ = savedQuery.trim().toLowerCase();
  const filteredFavorites = favorites.filter((f) => !savedQ || f.name.toLowerCase().includes(savedQ));
  const filteredHistory = history.filter((f) => !savedQ || f.name.toLowerCase().includes(savedQ));
  const colorRow = (label: string, value: string, set: (v: string) => void) => (
    <div className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-900/60 p-2 ring-1 ring-slate-300 dark:ring-slate-700/50">
      <input type="color" value={value} onChange={(e) => set(e.target.value)} className="h-10 w-12 shrink-0 rounded bg-slate-100 dark:bg-slate-800" aria-label={label} />
      <div className="min-w-0 flex-1">
        <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
        <div className="truncate text-sm font-semibold">{value.toUpperCase()}</div>
        <div className="truncate text-[11px] text-slate-500">{hexToHsl(value)}</div>
      </div>
      <button type="button" className={BTN2} onClick={() => void copyHex(value)}>
        {copiedHex === value ? <I18nText jp={"コピーしました"} /> : t("HEXをコピー")}
      </button>
    </div>
  );
  const slider = (label: string, value: number, set: (v: number) => void, min: number, max: number, unit: string) => (
    <label className={LBL}>
      <span className="flex justify-between"><span>{label}</span><span className="text-slate-200">{value}{unit}</span></span>
      <input type="range" min={min} max={max} value={value} onChange={(e) => set(Number(e.target.value))} className="w-full accent-sky-500" />
    </label>
  );

  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center gap-2">
        <AppHeader title={t("壁紙スタジオ")} />
        <span className="rounded-full bg-sky-900/70 px-2.5 py-1 text-xs">{settings.wallpaperImage ? t("カスタム壁紙が適用中です") : t("プリセット壁紙を使用中です")}</span>
        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs">{t("お気に入り {count}件", { count: favorites.length })}</span>
        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs">{t("履歴 {count}件", { count: history.length })}</span>
      </div>
      {error && <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {notice && <div className="rounded bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm text-slate-200">{notice}</div>}

      <div className="flex flex-col gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
        <div className="text-sm font-semibold">{t("テーマ＆効果音パック")}</div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t("今の壁紙・アクセント色・シェルテーマ・効果音のオン/オフを、1つのJSONファイルに書き出して共有できます。受け取ったパックを読み込むと、その見た目が再現されます。")}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("システム効果音")}</span>
          <button
            type="button"
            className={BTN2}
            aria-pressed={sfxOn}
            onClick={() => setSfxEnabled(!sfxOn)}
          >
            {sfxOn ? "ON" : "OFF"}
          </button>
          <span className="text-[11px] text-slate-500">{t("通知・ゴミ箱・ウィンドウ開閉などの音（Web Audio合成）")}</span>
          <button type="button" className={BTN2} onClick={() => playSfx("notify")}>
            {t("テスト再生")}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BTN2} onClick={() => { downloadThemePack(); setPackMsg(null); }}>
            {t("パックを書き出す（JSONダウンロード）")}
          </button>
          <button
            type="button"
            className={BTN2}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(serializeThemePack(settings));
                setPackMsg(t("コピーしました"));
              } catch {
                setPackMsg(t("テーマパックを読み込めませんでした（形式が違うようです）"));
              }
            }}
          >
            {t("パックをコピー")}
          </button>
          <button type="button" className={BTN2} onClick={() => packFileRef.current?.click()}>
            {t("パックを読み込む")}
          </button>
          <input
            ref={packFileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void f.text().then(importPackText).catch(() => setPackMsg(t("テーマパックを読み込めませんでした（形式が違うようです）")));
            }}
          />
        </div>
        <textarea
          value={packText}
          onChange={(e) => setPackText(e.target.value)}
          placeholder={t("パックのJSONを貼り付け")}
          className="h-20 w-full rounded-xl bg-slate-100 dark:bg-slate-900/60 p-2 font-mono text-[11px] ring-1 ring-slate-300 dark:ring-slate-700/50"
        />
        <div className="flex items-center gap-2">
          <button type="button" className={BTN2} disabled={!packText.trim()} onClick={() => importPackText(packText)}>
            {t("貼り付けて読み込む")}
          </button>
          {packMsg && <span className="text-xs text-slate-500 dark:text-slate-300">{packMsg}</span>}
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
        <div className="text-sm font-semibold">{t("ライブ壁紙")}</div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t("アニメーションする壁紙です。「動きを減らす」設定がオンのとき、タブが裏側のとき、電池残量が少ないときは自動で止まります。")}
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {LIVE_WALLPAPERS.map((w) => {
            const active = settings.wallpaperId === w.id && !settings.wallpaperImage;
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => { updateSettings({ wallpaperId: w.id }); setNotice(t("プリセット「{name}」に切り替えました", { name: t(w.name) })); }}
                className={`relative h-24 overflow-hidden rounded-xl text-left ring-2 ${active ? "ring-sky-400" : "ring-transparent"}`}
                style={{ background: w.colors[0] }}
              >
                <LiveWallpaper wallpaperId={w.id} preview />
                <span className="absolute bottom-1.5 left-2 text-sm font-medium text-white [text-shadow:0_1px_4px_rgba(0,0,0,0.7)]">
                  {t(w.name)}
                  {active ? <span className="ml-2 text-[11px] opacity-90">{t("使用中")}</span> : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
        <div className="text-sm font-semibold">{t("テーマプリセット")}</div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t("今の見た目（壁紙・アクセント色・シェルテーマなど）に名前を付けて保存し、いつでも切り替えられます。")}
        </p>
        <div className="flex gap-2">
          <input
            className={`${IN} min-w-0 flex-1`}
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder={t("プリセットの名前")}
            aria-label={t("プリセットの名前")}
          />
          <button
            type="button"
            className={BTN}
            onClick={() => {
              saveThemePreset(presetName.trim() || t("プリセット {count}", { count: themePresets.length + 1 }));
              setPresetName("");
              setNotice(t("プリセットを保存しました"));
            }}
          >
            {t("現在の見た目を保存")}
          </button>
        </div>
        {themePresets.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">{t("まだプリセットがありません")}</p>
        ) : (
          themePresets.map((p) => (
            <div key={p.id} className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-900/60 p-2">
              <span
                className="h-8 w-12 shrink-0 rounded"
                style={{ background: `linear-gradient(135deg, ${p.pack.accent}, ${p.pack.accent}88)` }}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{p.name}</div>
                <div className="text-[11px] text-slate-500">{new Date(p.at).toLocaleString("ja-JP")}</div>
              </div>
              <button
                type="button"
                className={BTN2}
                onClick={() => { applyThemePreset(p); setNotice(t("プリセットを適用しました")); }}
              >
                {t("適用")}
              </button>
              <button type="button" className={BTN2} onClick={() => void copyCode(themePresetCode(p))}>
                {t("コードをコピー")}
              </button>
              <button
                type="button"
                className="rounded bg-red-800 px-2 py-1 text-xs text-white hover:bg-red-700"
                onClick={() => deleteThemePreset(p.id)}
              >
                {t("削除")}
              </button>
            </div>
          ))
        )}
        <div className="mt-1 border-t border-slate-300/60 pt-2 dark:border-slate-700/60">
          <div className="text-sm font-semibold">{t("共有コード")}</div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t("見た目を短いコードにして共有できます。コードを受け取った人は下の欄に貼り付けて読み込めます（カスタム画像そのものはコードに含まれません）。")}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={BTN2} onClick={() => void copyCode(encodeThemePackCode())}>
              {t("現在の見た目のコードをコピー")}
            </button>
          </div>
          <textarea
            value={codeText}
            onChange={(e) => setCodeText(e.target.value)}
            placeholder={t("共有コードを貼り付け")}
            className="mt-2 h-14 w-full rounded-xl bg-slate-100 dark:bg-slate-900/60 p-2 font-mono text-[11px] ring-1 ring-slate-300 dark:ring-slate-700/50"
          />
          <div className="flex items-center gap-2">
            <button type="button" className={BTN2} disabled={!codeText.trim()} onClick={() => importCode(codeText)}>
              {t("コードで読み込む")}
            </button>
            {codeMsg && <span className="text-xs text-slate-500 dark:text-slate-300">{codeMsg}</span>}
          </div>
        </div>
      </div>

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-3">
          <div className="overflow-hidden rounded-2xl ring-1 ring-slate-300 dark:ring-slate-700/60">
            <canvas ref={canvasRef} width={960} height={540} className="block w-full bg-slate-900" />
            <div className="flex flex-wrap items-center gap-2 bg-slate-800/70 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
              <span>{t("プレビュー（960×540）")}</span>
              <span className="rounded bg-slate-100 dark:bg-slate-900 px-1.5 py-0.5">{kindTabs.find(([k]) => k === kind)?.[1]}</span>
              <span className="rounded bg-slate-100 dark:bg-slate-900 px-1.5 py-0.5">{t("角度 {angle}°", { angle })}</span>
              <span className="rounded bg-slate-100 dark:bg-slate-900 px-1.5 py-0.5">{t("色のコントラスト比 {ratio}", { ratio: ratio.toFixed(2) })}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={BTN} onClick={applyCanvas}>{t("この壁紙に設定")}</button>
            <button className={BTN2} onClick={downloadPng}>{t("PNGでダウンロード")}</button>
            <button className={BTN2} onClick={() => uploadRef.current?.click()}>{t("自分の画像をアップロードして適用")}</button>
            <input ref={uploadRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onUpload(e)} />
            <button className={BTN2} onClick={resetPreset}>{t("プリセット壁紙に戻す")}</button>
          </div>
          {uploadInfo && <p className="text-xs text-slate-500 dark:text-slate-400">{uploadInfo}</p>}

          <div className="flex flex-col gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
            <div className="text-sm font-semibold">{t("OS標準プリセット")}</div>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t("選ぶとデスクトップのプリセット壁紙に切り替わります（カスタム画像は解除されます）")}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {wpChoices.map(({ preset: w, locked }) => (
                <button key={w.id} type="button" disabled={locked} onClick={() => { updateSettings({ wallpaperId: w.id }); setNotice(t("プリセット「{name}」に切り替えました", { name: w.name })); }} className={`rounded-xl px-3 py-4 text-left text-sm font-medium text-white ring-2 ${w.className} ${settings.wallpaperId === w.id && !settings.wallpaperImage ? "ring-sky-400" : "ring-transparent"} ${locked ? "cursor-not-allowed opacity-60" : ""}`}>
                  {locked ? (<span className="inline-flex items-center gap-1"><LucideGlyph name="lock-keyhole" size={12} />{t("限定壁紙（未解除）")}</span>) : w.name}
                  {settings.wallpaperId === w.id && !settings.wallpaperImage ? <span className="mt-1 block text-[11px] opacity-80">{t("使用中")}</span> : null}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-2">
            <input
              className={`${IN} min-w-0 flex-1`}
              value={savedQuery}
              onChange={(e) => setSavedQuery(e.target.value)}
              placeholder={t("名前で検索")}
              aria-label={t("名前で検索")}
            />
            {savedQuery.trim() && (
              <button type="button" className={`${BTN2} shrink-0`} onClick={() => setSavedQuery("")}>
                {t("クリア")}
              </button>
            )}
            {savedQuery.trim() && (
              <span className="shrink-0 self-center rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs">{t("全{count}件", { count: filteredFavorites.length + filteredHistory.length })}</span>
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
              <div className="flex items-center gap-2">
                <div className="flex-1 text-sm font-semibold">{t("お気に入り")}</div>
                <span className="text-xs text-slate-500 dark:text-slate-400">{favorites.length} / 24</span>
              </div>
              <div className="flex gap-2">
                <input className={`${IN} min-w-0 flex-1`} value={favName} onChange={(e) => setFavName(e.target.value)} placeholder={t("お気に入りの名前")} aria-label={t("お気に入りの名前")} />
                <button className={BTN} onClick={saveFavorite}>{t("今の設定を保存")}</button>
              </div>
              {favorites.length === 0 ? <p className="text-xs text-slate-500 dark:text-slate-400">{t("まだお気に入りがありません")}</p> : filteredFavorites.length === 0 ? <p className="text-xs text-slate-500 dark:text-slate-400">{t("条件に一致するエントリがありません")}</p> : filteredFavorites.map((f) => (
                <div key={f.id} className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-900/60 p-2">
                  <span className="h-8 w-12 shrink-0 rounded" style={{ background: `linear-gradient(135deg, ${f.a}, ${f.b})` }} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{f.name}</div>
                    <div className="text-[11px] text-slate-500">{new Date(f.at).toLocaleString("ja-JP")}</div>
                  </div>
                  <button className={BTN2} onClick={() => restore(f)}>{t("呼び出す")}</button>
                  <button className={BTN2} onClick={() => { restore(f); window.setTimeout(applyCanvas, 60); }}>{t("呼び出して適用")}</button>
                  <button className="rounded bg-red-800 px-2 py-1 text-xs text-white hover:bg-red-700" onClick={() => setFavorites((prev) => prev.filter((x) => x.id !== f.id))}>{t("削除")}</button>
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
              <div className="flex items-center gap-2">
                <div className="flex-1 text-sm font-semibold">{t("適用履歴")}</div>
                {history.length > 0 && <button className={BTN2} onClick={() => setHistory([])}>{t("履歴を消去")}</button>}
              </div>
              {history.length === 0 ? <p className="text-xs text-slate-500 dark:text-slate-400">{t("まだ履歴がありません")}</p> : filteredHistory.length === 0 ? <p className="text-xs text-slate-500 dark:text-slate-400">{t("条件に一致するエントリがありません")}</p> : filteredHistory.map((f) => (
                <div key={f.id} className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-900/60 p-2">
                  <span className="h-8 w-12 shrink-0 rounded" style={{ background: `linear-gradient(135deg, ${f.a}, ${f.b})` }} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{f.name}</div>
                    <div className="text-[11px] text-slate-500">{new Date(f.at).toLocaleString("ja-JP")}</div>
                  </div>
                  <button className={BTN2} onClick={() => restore(f)}>{t("呼び出す")}</button>
                  <button className="rounded bg-red-800 px-2 py-1 text-xs text-white hover:bg-red-700" onClick={() => { setHistory((prev) => prev.filter((x) => x.id !== f.id)); setNotice(t("履歴から削除しました")); }}>{t("削除")}</button>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
            <div className="text-sm font-semibold">{t("模様の種類")}</div>
            <div className="grid grid-cols-2 gap-1.5">
              {kindTabs.map(([k, label]) => (
                <button key={k} className={kind === k ? BTN : BTN2} onClick={() => setKind(k)}>{label}</button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
            <div className="text-sm font-semibold">{t("色")}</div>
            {colorRow(t("色1（開始色）"), colorA, setColorA)}
            {colorRow(t("色2（終了色）"), colorB, setColorB)}
            <label className="flex items-center gap-2 text-sm text-slate-200">
              <Switch checked={useC} onChange={(v) => setUseC(v)} />
              {t("中間色を使う")}
            </label>
            {useC && colorRow(t("中間色"), colorC, setColorC)}
            <div className="flex flex-wrap gap-2">
              <button className={BTN2} onClick={() => { const a = colorA; setColorA(colorB); setColorB(a); }}>{t("色1と色2を入れ替え")}</button>
              <button className={BTN2} onClick={() => { setColorA(randomHex()); setColorB(randomHex()); if (useC) setColorC(randomHex()); }}>{<I18nText jp={"ランダムな色"} />}</button>
            </div>
            <div className="flex flex-wrap gap-1">
              {GRAD_PRESETS.map((p) => (
                <button key={p.name} className="rounded px-2 py-1 text-xs text-white ring-1 ring-white/30" style={{ background: `linear-gradient(135deg, ${p.a}, ${p.b})` }} onClick={() => { setColorA(p.a); setColorB(p.b); }}>
                  {p.name}
                </button>
              ))}
            </div>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">{t("コントラスト比は色1と色2の明暗差です。大きいほど模様や文字が読みやすくなります。現在 {ratio}。", { ratio: ratio.toFixed(2) })}</p>
          </div>

          <div className="flex flex-col gap-3 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
            <div className="text-sm font-semibold">{t("調整")}</div>
            {slider(t("グラデーションの角度"), angle, setAngle, 0, 360, "°")}
            {slider(t("模様の密度"), density, setDensity, 1, 10, "")}
            {slider(t("模様の濃さ"), opacity, setOpacity, 5, 100, "%")}
            <label className={LBL}>
              {t("文字入れ（任意）")}
              <input className={IN} value={overlayText} onChange={(e) => setOverlayText(e.target.value)} placeholder={t("例: おはよう")} maxLength={30} />
            </label>
            {slider(t("文字の大きさ"), textSize, setTextSize, 24, 120, "px")}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ================= パスワード金庫 ================= */

interface VaultEntry {
  id: string;
  site: string;
  username: string;
  password: string;
  note: string;
  category?: string;
  url?: string;
  favorite?: boolean;
  createdAt?: number;
  updatedAt?: number;
}

interface VaultBlob {
  salt: string;
  iter: number;
  iv: string;
  data: string;
}

const VAULT_KEY = "webos.vault";
const VAULT_ITER = 100_000;
const VAULT_CATEGORIES = ["ログイン", "金融", "仕事", "SNS", "買い物", "ゲーム", "その他"] as const;

function b64encode(bytes: Uint8Array): string {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s);
}
function b64decode(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveVaultKey(password: string, salt: Uint8Array, iter: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: iter, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function encryptVault(key: CryptoKey, salt: Uint8Array, entries: VaultEntry[]): Promise<void> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(entries));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, plain);
  const blob: VaultBlob = {
    salt: b64encode(salt),
    iter: VAULT_ITER,
    iv: b64encode(iv),
    data: b64encode(new Uint8Array(cipher)),
  };
  localStorage.setItem(VAULT_KEY, JSON.stringify(blob));
}

function loadVaultBlob(): VaultBlob | null {
  try {
    const raw = localStorage.getItem(VAULT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VaultBlob;
    if (typeof parsed.salt === "string" && typeof parsed.data === "string") return parsed;
  } catch {
    /* ignore */
  }
  return null;
}

function vaultPwScore(pw: string): number {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^a-zA-Z0-9]/.test(pw)) s++;
  return s;
}
function genVaultPassword(len: number, symbols: boolean): string {
  let chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  if (symbols) chars += "!@#$%";
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => chars[n % chars.length]).join("");
}

function vaultCatLabel(c: string): string {
  switch (c) {
    case "ログイン": return t("ログイン");
    case "金融": return t("金融");
    case "仕事": return t("仕事");
    case "SNS": return t("SNS");
    case "買い物": return t("買い物");
    case "ゲーム": return t("ゲーム");
    default: return t("その他");
  }
}

export function VaultApp() {
  const [exists, setExists] = useState<boolean>(() => loadVaultBlob() !== null);
  const [unlocked, setUnlocked] = useState(false);
  const [entries, setEntries] = useState<VaultEntry[]>([]);
  const [master, setMaster] = useState("");
  const [master2, setMaster2] = useState("");
  const [showMaster, setShowMaster] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useLocal("webos.vault.catFilter", "");
  const [favOnly, setFavOnly] = useLocal("webos.vault.favOnly", false);
  // Round 3 (Cycle 4): セキュリティ診断対象（弱い／使い回し）だけに絞る
  const [auditOnly, setAuditOnly] = useLocal("webos.vault.auditOnly", false);
  const [sortMode, setSortMode] = useLocal<"site" | "recent" | "created">("webos.vault.sort", "site");
  const [autoLockMin, setAutoLockMin] = useLocal("webos.vault.autolockMin", 0);
  const [revealed, setRevealed] = useState<string[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [genLen, setGenLen] = useLocal("webos.vault.genLen", 16);
  const [genSymbols, setGenSymbols] = useLocal("webos.vault.genSymbols", true);
  const [cpNew, setCpNew] = useState("");
  const [cpNew2, setCpNew2] = useState("");
  const [pendingImport, setPendingImport] = useState<string | null>(null);
  const keyRef = useRef<CryptoKey | null>(null);
  const saltRef = useRef<Uint8Array | null>(null);
  const lastActRef = useRef<number>(Date.now());
  const importRef = useRef<HTMLInputElement>(null);

  // エントリ編集フォーム
  const [editId, setEditId] = useState<string | null>(null);
  const [fSite, setFSite] = useState("");
  const [fUser, setFUser] = useState("");
  const [fPass, setFPass] = useState("");
  const [fNote, setFNote] = useState("");
  const [fCat, setFCat] = useState<string>("その他");
  const [fUrl, setFUrl] = useState("");
  const [fFav, setFFav] = useState(false);
  const [showFormPw, setShowFormPw] = useState(true);

  const persist = async (next: VaultEntry[]) => {
    if (!keyRef.current || !saltRef.current) return;
    await encryptVault(keyRef.current, saltRef.current, next);
    setEntries(next);
  };

  const lock = () => {
    keyRef.current = null;
    saltRef.current = null;
    setEntries([]);
    setEditId(null);
    setRevealed([]);
    setUnlocked(false);
    setNotice(t("ロックしました"));
  };

  // 自動ロック（無操作タイマー）
  useEffect(() => {
    if (!unlocked || !autoLockMin) return;
    lastActRef.current = Date.now();
    const bump = () => { lastActRef.current = Date.now(); };
    window.addEventListener("pointerdown", bump);
    window.addEventListener("keydown", bump);
    const timer = window.setInterval(() => {
      if (Date.now() - lastActRef.current > autoLockMin * 60000) lock();
    }, 15000);
    return () => {
      window.removeEventListener("pointerdown", bump);
      window.removeEventListener("keydown", bump);
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked, autoLockMin]);

  const setup = async () => {
    setError(null);
    if (!master) {
      setError(t("マスターパスワードを入力してください"));
      return;
    }
    if (vaultPwScore(master) < 2) {
      setError(t("マスターパスワードが弱すぎます。8文字以上で英字と数字を混ぜてください"));
      return;
    }
    if (master !== master2) {
      setError(t("マスターパスワードが確認用と一致しません"));
      return;
    }
    try {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const key = await deriveVaultKey(master, salt, VAULT_ITER);
      keyRef.current = key;
      saltRef.current = salt;
      await encryptVault(key, salt, []);
      setEntries([]);
      setMaster("");
      setMaster2("");
      setUnlocked(true);
      setExists(true);
      setNotice(t("金庫を作成しました"));
    } catch (e) {
      setError(t("金庫の作成に失敗しました: {msg}", { msg: errMsg(e) }));
    }
  };

  const unlock = async () => {
    setError(null);
    const blob = loadVaultBlob();
    if (!blob) {
      setError(t("金庫データが見つかりません"));
      return;
    }
    try {
      const salt = b64decode(blob.salt);
      const key = await deriveVaultKey(master, salt, blob.iter || VAULT_ITER);
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: b64decode(blob.iv) as BufferSource },
        key,
        b64decode(blob.data) as BufferSource,
      );
      const parsed = JSON.parse(new TextDecoder().decode(plain)) as VaultEntry[];
      keyRef.current = key;
      saltRef.current = salt;
      setEntries(Array.isArray(parsed) ? parsed : []);
      setMaster("");
      setUnlocked(true);
      setNotice(t("ロックを解除しました"));
    } catch {
      setError(t("パスワードが違うか、金庫データが壊れています"));
    }
  };

  const changeMaster = async () => {
    setError(null);
    if (!cpNew) { setError(t("新しいマスターパスワードを入力してください")); return; }
    if (vaultPwScore(cpNew) < 2) { setError(t("マスターパスワードが弱すぎます。8文字以上で英字と数字を混ぜてください")); return; }
    if (cpNew !== cpNew2) { setError(t("マスターパスワードが確認用と一致しません")); return; }
    try {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const key = await deriveVaultKey(cpNew, salt, VAULT_ITER);
      await encryptVault(key, salt, entries);
      keyRef.current = key;
      saltRef.current = salt;
      setCpNew("");
      setCpNew2("");
      setNotice(t("マスターパスワードを変更しました"));
    } catch (e) {
      setError(t("保存に失敗しました: {msg}", { msg: errMsg(e) }));
    }
  };

  const startEdit = (e: VaultEntry | null) => {
    setEditId(e ? e.id : "new");
    setFSite(e?.site ?? "");
    setFUser(e?.username ?? "");
    setFPass(e?.password ?? "");
    setFNote(e?.note ?? "");
    setFCat(e?.category ?? "その他");
    setFUrl(e?.url ?? "");
    setFFav(!!e?.favorite);
  };

  const saveEntry = async () => {
    if (!fSite.trim()) {
      setError(t("サイト名を入力してください"));
      return;
    }
    setError(null);
    const now = Date.now();
    const prev = editId && editId !== "new" ? entries.find((x) => x.id === editId) : undefined;
    const entry: VaultEntry = {
      id: prev ? prev.id : `v-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
      site: fSite.trim(),
      username: fUser,
      password: fPass,
      note: fNote,
      category: fCat,
      url: fUrl.trim(),
      favorite: fFav,
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
    };
    const next = prev ? entries.map((x) => (x.id === entry.id ? entry : x)) : [...entries, entry];
    try {
      await persist(next);
      setEditId(null);
      setNotice(t("保存しました"));
    } catch (e) {
      setError(t("保存に失敗しました: {msg}", { msg: errMsg(e) }));
    }
  };

  const deleteEntry = async (id: string) => {
    try {
      await persist(entries.filter((x) => x.id !== id));
      setConfirmDeleteId(null);
      setNotice(t("削除しました"));
    } catch (e) {
      setError(t("削除に失敗しました: {msg}", { msg: errMsg(e) }));
    }
  };

  const duplicateEntry = async (src: VaultEntry) => {
    const now = Date.now();
    const copy: VaultEntry = { ...src, id: `v-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`, site: t("{name}のコピー", { name: src.site }), createdAt: now, updatedAt: now };
    try {
      await persist([...entries, copy]);
      setNotice(t("エントリを複製しました"));
    } catch (e) {
      setError(t("保存に失敗しました: {msg}", { msg: errMsg(e) }));
    }
  };

  const toggleFavorite = async (entry: VaultEntry) => {
    try {
      await persist(entries.map((x) => (x.id === entry.id ? { ...x, favorite: !x.favorite, updatedAt: Date.now() } : x)));
    } catch (e) {
      setError(t("保存に失敗しました: {msg}", { msg: errMsg(e) }));
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1500);
    } catch {
      setError(t("クリップボードへのコピーに失敗しました"));
    }
  };

  const exportBackup = () => {
    const raw = localStorage.getItem(VAULT_KEY);
    if (!raw) { setError(t("金庫データが見つかりません")); return; }
    const blob = new Blob([raw], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "webos-vault-backup.json";
    a.click();
    URL.revokeObjectURL(url);
    setNotice(t("暗号化バックアップを書き出しました（復元にはマスターパスワードが必要です）"));
  };

  const onImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      const text = await f.text();
      const parsed = JSON.parse(text) as VaultBlob;
      if (typeof parsed.salt !== "string" || typeof parsed.data !== "string" || typeof parsed.iv !== "string") throw new Error(t("形式が違います"));
      setPendingImport(text);
      setError(null);
    } catch (err) {
      setError(t("バックアップの読み込みに失敗しました: {msg}", { msg: errMsg(err) }));
    }
  };

  const applyImport = () => {
    if (!pendingImport) return;
    try {
      localStorage.setItem(VAULT_KEY, pendingImport);
      setPendingImport(null);
      setExists(true);
      lock();
      setNotice(t("バックアップを復元しました。マスターパスワードで解除してください"));
    } catch (e) {
      setError(t("保存に失敗しました: {msg}", { msg: errMsg(e) }));
    }
  };

  const strengthLabel = (pw: string): string => {
    const labels = [t("とても弱い"), t("弱い"), t("普通"), t("強い"), t("とても強い"), t("最強")];
    return labels[vaultPwScore(pw)];
  };
  const strengthBar = (pw: string) => {
    if (!pw) return null;
    const s = vaultPwScore(pw);
    return (
      <div className="flex items-center gap-2">
        <div className="h-2 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-slate-900">
          <div className={`h-full ${s <= 1 ? "bg-red-500" : s <= 3 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${(s / 5) * 100}%` }} />
        </div>
        <span className="text-xs text-slate-600 dark:text-slate-300">{strengthLabel(pw)}</span>
      </div>
    );
  };

  // 監査: 弱いパスワードと使い回し
  const pwCounts = new Map<string, number>();
  entries.forEach((e) => { if (e.password) pwCounts.set(e.password, (pwCounts.get(e.password) ?? 0) + 1); });
  const weakEntries = entries.filter((e) => vaultPwScore(e.password) <= 2);
  const reusedEntries = entries.filter((e) => e.password && (pwCounts.get(e.password) ?? 0) > 1);
  const favCount = entries.filter((e) => e.favorite).length;
  const usedCats = Array.from(new Set(entries.map((e) => e.category || "その他")));
  // Round 3 (Cycle 4): 診断対象 = 弱いパスワード ∪ 使い回し（重複を除いた実件数）
  const auditIds = new Set([...weakEntries, ...reusedEntries].map((e) => e.id));

  const visible = entries
    .filter((e) => !query || e.site.toLowerCase().includes(query.toLowerCase()) || e.username.toLowerCase().includes(query.toLowerCase()) || (e.note || "").toLowerCase().includes(query.toLowerCase()))
    .filter((e) => !catFilter || (e.category || "その他") === catFilter)
    .filter((e) => !favOnly || e.favorite)
    .filter((e) => !auditOnly || auditIds.has(e.id))
    .slice()
    .sort((a, b) => (sortMode === "recent" ? (b.updatedAt ?? 0) - (a.updatedAt ?? 0) : sortMode === "created" ? (a.createdAt ?? 0) - (b.createdAt ?? 0) : a.site.localeCompare(b.site)));

  const securityNote = (
    <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300 ring-1 ring-slate-300 dark:ring-slate-700/50">
      {t("金庫の中身はマスターパスワードから作った鍵で暗号化（AES-GCM / PBKDF2-SHA256）して、この端末の中にだけ保存されます。 平文のパスワードは保存されません。復号できるのはこの端末＋マスターパスワードの組み合わせだけです。 マスターパスワードを忘れると中身は復元できません。")}
    </div>
  );

  if (!unlocked) {
    return (
      <div className={ROOT}>
        <div className="mx-auto flex w-full max-w-md flex-col gap-3">
          <div className="flex flex-col items-center gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-5 text-center ring-1 ring-slate-300 dark:ring-slate-700/50">
            <div className="text-4xl"><LucideGlyph name="lock-keyhole" size={36} /></div>
            <AppHeader title={t("パスワード金庫")} />
            <p className="text-sm text-slate-600 dark:text-slate-300">{exists ? t("金庫はロック中です。マスターパスワードで解除してください。") : t("金庫がまだありません。マスターパスワードを設定して作成してください。")}</p>
          </div>
          {error && <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
          {notice && <div className="rounded bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm text-slate-200">{notice}</div>}
          <div className="flex flex-col gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-4 ring-1 ring-slate-300 dark:ring-slate-700/50">
            <label className={LBL}>
              {t("マスターパスワード")}
              <span className="flex gap-2">
                <input className={IN} type={showMaster ? "text" : "password"} value={master} onChange={(e) => setMaster(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && exists) void unlock(); }} />
                <button type="button" className={`${BTN2} shrink-0`} onClick={() => setShowMaster((v) => !v)}>{showMaster ? t("隠す") : t("表示")}</button>
              </span>
            </label>
            {master && strengthBar(master)}
            {!exists && (
              <label className={LBL}>
                {t("マスターパスワード確認")}<input className={IN} type={showMaster ? "text" : "password"} value={master2} onChange={(e) => setMaster2(e.target.value)} />
              </label>
            )}
            <div>
              {exists ? (
                <button className={BTN} onClick={() => void unlock()}>{t("ロック解除")}</button>
              ) : (
                <button className={BTN} onClick={() => void setup()}>{t("金庫を作成")}</button>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-4 ring-1 ring-slate-300 dark:ring-slate-700/50">
            <div className="text-sm font-semibold">{t("バックアップから復元")}</div>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t("書き出した暗号化バックアップファイルを選ぶと、今の金庫と置き換わります。")}</p>
            <div>
              <button className={BTN2} onClick={() => importRef.current?.click()}>{t("バックアップファイルを選ぶ")}</button>
              <input ref={importRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void onImportFile(e)} />
            </div>
            {pendingImport && (
              <div className="flex flex-wrap items-center gap-2 rounded bg-amber-900/50 px-3 py-2 text-sm text-amber-100">
                <span className="flex-1">{t("今の金庫を上書きして復元しますか？")}</span>
                <button className="rounded bg-red-600 px-2 py-1 text-xs text-white" onClick={applyImport}>{t("上書きして復元")}</button>
                <button className={BTN2} onClick={() => setPendingImport(null)}>{t("やめる")}</button>
              </div>
            )}
          </div>
          {securityNote}
        </div>
      </div>
    );
  }

  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center gap-2">
        <AppHeader title={t("パスワード金庫")} />
        <span className="rounded-full bg-sky-900/70 px-2.5 py-1 text-xs">{t("全{count}件", { count: entries.length })}</span>
        <span className="rounded-full bg-amber-900/70 px-2.5 py-1 text-xs">{<I18nText jp={"お気に入り {count}件"} params={{ count: favCount }} />}</span>
        <span className={`rounded-full px-2.5 py-1 text-xs ${weakEntries.length ? "bg-red-900/70" : "bg-emerald-900/70"}`}>{t("弱いパスワード {count}件", { count: weakEntries.length })}</span>
        <span className={`rounded-full px-2.5 py-1 text-xs ${reusedEntries.length ? "bg-red-900/70" : "bg-emerald-900/70"}`}>{t("使い回し {count}件", { count: reusedEntries.length })}</span>
        <span className="flex-1" />
        <button className={BTN2} onClick={exportBackup}>{t("暗号化バックアップを書き出し")}</button>
        <button className="rounded bg-amber-700 px-3 py-1.5 text-sm text-white hover:bg-amber-600" onClick={lock}>{t("ロックする")}</button>
      </div>
      {error && <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {notice && <div className="rounded bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm text-slate-200">{notice}</div>}

      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
        <input className={`${IN} min-w-40 flex-1`} placeholder={t("サイト名・ユーザー名・メモで検索")} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t("金庫内を検索")} />
        <select className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-1.5 text-sm text-slate-100 ring-1 ring-slate-300 dark:ring-slate-700" value={catFilter} onChange={(e) => setCatFilter(e.target.value)} aria-label={t("カテゴリ")}>
          <option value="">{t("すべてのカテゴリ")}</option>
          {usedCats.map((c) => (<option key={c} value={c}>{vaultCatLabel(c)}</option>))}
        </select>
        <select className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-1.5 text-sm text-slate-100 ring-1 ring-slate-300 dark:ring-slate-700" value={sortMode} onChange={(e) => setSortMode(e.target.value as typeof sortMode)} aria-label={t("並び替え")}>
          <option value="site">{t("サイト名順")}</option>
          <option value="recent">{t("更新が新しい順")}</option>
          <option value="created">{t("作成順")}</option>
        </select>
        <button className={favOnly ? BTN : BTN2} onClick={() => setFavOnly(!favOnly)}>{<I18nText jp={"お気に入りのみ"} />}</button>
        {auditIds.size > 0 && (
          <button className={auditOnly ? BTN : BTN2} onClick={() => setAuditOnly(!auditOnly)} aria-pressed={auditOnly}>{<I18nText jp={"セキュリティ診断"} />} ({auditIds.size})</button>
        )}
        {(query.trim() || catFilter || favOnly || auditOnly) && (
          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs">{t("全{count}件", { count: visible.length })}</span>
        )}
        {revealed.length > 0 && (
          <button className={BTN2} onClick={() => setRevealed([])}>{t("表示中のパスワードをすべて隠す（{count}件）", { count: revealed.length })}</button>
        )}
        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          {t("自動ロック")}
          <select className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-1.5 text-sm text-slate-100 ring-1 ring-slate-300 dark:ring-slate-700" value={autoLockMin} onChange={(e) => setAutoLockMin(Number(e.target.value))} aria-label={t("自動ロック")}>
            <option value={0}>{t("オフ")}</option>
            <option value={1}>{t("1分")}</option>
            <option value={5}>{t("5分")}</option>
            <option value={15}>{t("15分")}</option>
          </select>
        </label>
      </div>

      {(weakEntries.length > 0 || reusedEntries.length > 0) && (
        <div className="flex flex-col gap-1 rounded-2xl bg-red-950/50 p-3 text-sm text-red-100 ring-1 ring-red-800/50">
          <div className="font-semibold">{<I18nText jp={"セキュリティ診断"} />}</div>
          {weakEntries.length > 0 && <p className="text-xs">{t("弱いパスワード: {names}", { names: weakEntries.map((e) => e.site).join("、") })}</p>}
          {reusedEntries.length > 0 && <p className="text-xs">{t("同じパスワードを使い回しています: {names}", { names: Array.from(new Set(reusedEntries.map((e) => e.site))).join("、") })}</p>}
          <p className="text-xs text-red-200/80">{t("編集画面の生成ボタンで強いパスワードに変えるのがおすすめです。")}</p>
        </div>
      )}

      {entries.length === 0 && editId === null && <p className="text-sm text-slate-500 dark:text-slate-400">{t("エントリがまだありません。")}</p>}
      {entries.length > 0 && visible.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に一致するエントリがありません")}</p>}

      <div className="grid gap-2 sm:grid-cols-2">
        {visible.map((e) => {
          const isRevealed = revealed.includes(e.id);
          const score = vaultPwScore(e.password);
          return (
            <div key={e.id} className="flex flex-col gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
              <div className="flex items-start gap-2">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-800 text-base font-bold">{(e.site.trim()[0] || "?").toUpperCase()}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold">{e.site}</span>
                    <button type="button" className="text-sm" onClick={() => void toggleFavorite(e)} aria-label={t("お気に入り")}><LucideGlyph name="star" size={16} color={e.favorite ? "#f59e0b" : "#cbd5e1"} /></button>
                    <span className="rounded bg-slate-700 px-1.5 py-0.5 text-[11px] text-slate-200">{vaultCatLabel(e.category || "その他")}</span>
                    <span className={`rounded px-1.5 py-0.5 text-[11px] ${score <= 2 ? "bg-red-800 text-red-100" : score <= 3 ? "bg-amber-800 text-amber-100" : "bg-emerald-800 text-emerald-100"}`}>{strengthLabel(e.password)}</span>
                    {e.password && (pwCounts.get(e.password) ?? 0) > 1 && <span className="rounded bg-red-800 px-1.5 py-0.5 text-[11px] text-red-100">{t("使い回し")}</span>}
                  </div>
                  <div className="truncate text-xs text-slate-500 dark:text-slate-400">{t("ユーザー名:")} {e.username || "―"}</div>
                  {e.url ? <div className="truncate text-xs text-sky-300">{e.url}</div> : null}
                  {e.note ? <div className="text-xs text-slate-500 dark:text-slate-400">{t("メモ: {note}", { note: e.note })}</div> : null}
                  <div className="text-[11px] text-slate-500">
                    {e.createdAt ? t("作成 {date}", { date: new Date(e.createdAt).toLocaleDateString("ja-JP") }) : ""}
                    {e.updatedAt ? ` / ${t("更新 {date}", { date: new Date(e.updatedAt).toLocaleDateString("ja-JP") })}` : ""}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 rounded bg-slate-100 dark:bg-slate-900/60 px-2 py-1.5">
                <span className="min-w-0 flex-1 truncate font-mono text-sm">{isRevealed ? e.password || "―" : "••••••••"}</span>
                <button className={BTN2} onClick={() => setRevealed((prev) => (isRevealed ? prev.filter((x) => x !== e.id) : [...prev, e.id]))}>{isRevealed ? t("隠す") : t("表示")}</button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button className={BTN2} onClick={() => void copyText(`${e.id}:pw`, e.password)}>{copiedKey === `${e.id}:pw` ? <I18nText jp={"コピーしました"} /> : t("パスワードをコピー")}</button>
                <button className={BTN2} onClick={() => void copyText(`${e.id}:user`, e.username)}>{copiedKey === `${e.id}:user` ? <I18nText jp={"コピーしました"} /> : t("ユーザー名をコピー")}</button>
                {e.url ? <button className={BTN2} onClick={() => void copyText(`${e.id}:url`, e.url ?? "")}>{copiedKey === `${e.id}:url` ? <I18nText jp={"コピーしました"} /> : t("URLをコピー")}</button> : null}
                <button className={BTN2} onClick={() => startEdit(e)}>{t("編集")}</button>
                <button className={BTN2} onClick={() => void duplicateEntry(e)}>{t("複製")}</button>
                {confirmDeleteId === e.id ? (
                  <>
                    <button className="rounded bg-red-600 px-2 py-1 text-xs text-white" onClick={() => void deleteEntry(e.id)}>{t("本当に削除")}</button>
                    <button className={BTN2} onClick={() => setConfirmDeleteId(null)}>{t("やめる")}</button>
                  </>
                ) : (
                  <button className="rounded bg-red-800 px-2 py-1 text-xs text-white hover:bg-red-700" onClick={() => setConfirmDeleteId(e.id)}>{t("削除")}</button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {editId === null ? (
        <div>
          <button className={BTN} onClick={() => startEdit(null)}>{t("＋ エントリを追加")}</button>
        </div>
      ) : (
        <div className="flex max-w-xl flex-col gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
          <div className="text-sm font-semibold">{editId === "new" ? t("エントリ追加") : t("エントリ編集")}</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className={LBL}>{t("サイト")}<input className={IN} value={fSite} onChange={(e) => setFSite(e.target.value)} /></label>
            <label className={LBL}>
              {t("カテゴリ")}
              <select className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-1.5 text-sm text-slate-100 ring-1 ring-slate-300 dark:ring-slate-700" value={fCat} onChange={(e) => setFCat(e.target.value)}>
                {VAULT_CATEGORIES.map((c) => (<option key={c} value={c}>{vaultCatLabel(c)}</option>))}
              </select>
            </label>
          </div>
          <label className={LBL}>{t("ユーザー名")}<input className={IN} value={fUser} onChange={(e) => setFUser(e.target.value)} /></label>
          <label className={LBL}>
            {t("パスワード")}
            <span className="flex gap-2">
              <input className={IN} type={showFormPw ? "text" : "password"} value={fPass} onChange={(e) => setFPass(e.target.value)} />
              <button type="button" className={`${BTN2} shrink-0`} onClick={() => setShowFormPw((v) => !v)}>{showFormPw ? t("隠す") : t("表示")}</button>
              <button type="button" className={`${BTN2} shrink-0`} onClick={() => setFPass(genVaultPassword(genLen, genSymbols))}>{<I18nText jp={"生成"} />}</button>
            </span>
          </label>
          {strengthBar(fPass)}
          <div className="flex flex-wrap items-center gap-3 rounded bg-slate-100 dark:bg-slate-900/60 p-2">
            <label className="flex flex-1 items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              {t("生成の長さ {len}", { len: genLen })}
              <input type="range" min={8} max={32} value={genLen} onChange={(e) => setGenLen(Number(e.target.value))} className="flex-1 accent-sky-500" />
            </label>
            <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <Switch checked={genSymbols} onChange={(v) => setGenSymbols(v)} />
              {t("記号を含める")}
            </label>
            <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <Switch checked={fFav} onChange={(v) => setFFav(v)} />
              {<I18nText jp={"お気に入り"} />}
            </label>
          </div>
          <label className={LBL}>{t("URL（任意）")}<input className={IN} value={fUrl} onChange={(e) => setFUrl(e.target.value)} placeholder="https://example.com" /></label>
          <label className={LBL}>{t("メモ")}<input className={IN} value={fNote} onChange={(e) => setFNote(e.target.value)} /></label>
          <div className="flex gap-2">
            <button className={BTN} onClick={() => void saveEntry()}>{t("保存")}</button>
            <button className={BTN2} onClick={() => setEditId(null)}>{t("キャンセル")}</button>
          </div>
        </div>
      )}

      <div className="flex max-w-xl flex-col gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
        <div className="text-sm font-semibold">{t("マスターパスワードの変更")}</div>
        <label className={LBL}>{t("新しいマスターパスワード")}<input className={IN} type="password" value={cpNew} onChange={(e) => setCpNew(e.target.value)} /></label>
        {cpNew && strengthBar(cpNew)}
        <label className={LBL}>{t("新しいマスターパスワード確認")}<input className={IN} type="password" value={cpNew2} onChange={(e) => setCpNew2(e.target.value)} /></label>
        <div>
          <button className={BTN} onClick={() => void changeMaster()}>{t("マスターパスワードを変更")}</button>
        </div>
      </div>
      {securityNote}
    </div>
  );
}
