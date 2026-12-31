import { useMemo, useRef, useState } from "react";
import {
  WALLPAPERS,
  autoLockMinutesOf,
  setShellTheme,
  shellThemeOf,
  updateSettings,
  useOsSettings,
  SHELL_THEMES,
} from "../lib/settings";
import { setChromebookMode, useChromebookMode } from "../lib/chromebookMode";
import { useOnlineStatus } from "../lib/useOnline";
import { withBase } from "../lib/base";
import { useInstalledApps } from "../lib/installedApps";
import { useWallpaperChoices } from "../lib/supporterRewards";
import { getActiveUser } from "../lib/users";
import { requestOobe } from "../lib/oobe";
import { LANGS, LANG_LABELS, setLang, t, useLang, type Lang } from "../lib/i18n";
import { useWindowManager } from "../wm/WindowManager";
import { appById, appTitle } from "./registry";
import { LucideGlyph } from "../components/AppIcon";
import AccountSection from "../components/AccountSection";

/**
 * ChromeOS Settings (2026-12-02, owner feedback: "設定アプリ
 * chromeOSのやつにして"). Shown INSTEAD of the Web OS Settings app
 * while Chromebook mode is on — the normal Settings app is untouched
 * and comes back with normal mode.
 *
 * Modelled on the real ChromeOS Settings: a light window, a left
 * nav with a search pill, white rounded cards, hairline rows and
 * blue pill switches. Every control is wired to something real in
 * this OS (the same OsSettings fields, the same account machinery,
 * the same wake-lock API the quick settings use) — sections that
 * would have nothing real behind them are simply not listed.
 */

const ACCENTS = ["#0284c7", "#7c3aed", "#db2777", "#059669", "#d97706", "#dc2626", "#475569"];

type SectionId = "network" | "account" | "personal" | "device" | "apps" | "mode" | "advanced";

/** Every real setting row in this app, for the header search.
 *  The search used to only filter the left nav labels, so typing
 *  e.g. 「壁紙」 found nothing even though the row exists. Each
 *  entry points at the section that actually contains the row. */
const SEARCH_INDEX: { title: string; section: SectionId; keywords: string }[] = [
  { title: "インターネット", section: "network", keywords: "wifi ネットワーク 接続 オンライン" },
  { title: "画面をスリープさせない", section: "network", keywords: "wake lock スリープ 消灯" },
  { title: "アカウント", section: "account", keywords: "ユーザー user" },
  { title: "壁紙", section: "personal", keywords: "wallpaper 背景 カスタム壁紙" },
  { title: "テーマカラー", section: "personal", keywords: "アクセント カラー 色 accent" },
  { title: "デザイン", section: "personal", keywords: "テーマ theme shell" },
  { title: "時刻を24時間表示", section: "device", keywords: "時計 clock 24h" },
  { title: "秒を表示", section: "device", keywords: "時計 clock 秒" },
  { title: "ナイトライト", section: "device", keywords: "night light 暖色 目" },
  { title: "キーボードショートカット", section: "device", keywords: "keyboard shortcut キー" },
  { title: "文字サイズ", section: "device", keywords: "フォント font アクセシビリティ" },
  { title: "動きを減らす", section: "device", keywords: "アニメーション アクセシビリティ motion" },
  { title: "コントラストを高める", section: "device", keywords: "ハイコントラスト アクセシビリティ contrast" },
  { title: "透明度を下げる", section: "device", keywords: "アクセシビリティ transparency" },
  { title: "自動ロック", section: "device", keywords: "ロック画面 セキュリティ lock 無操作" },
  { title: "Google Play", section: "apps", keywords: "ストア アプリ 追加 play" },
  { title: "インストール済みのアプリ", section: "apps", keywords: "アプリ 一覧 installed" },
  { title: "Chromebookモード", section: "mode", keywords: "モード 切替 chromebook" },
  { title: "言語", section: "advanced", keywords: "language lang 日本語" },
  { title: "更新情報", section: "advanced", keywords: "whatsnew 更新 アップデート" },
  { title: "初期設定をもう一度", section: "advanced", keywords: "セットアップ oobe 初期化" },
];

const FONT_SCALES = [0.9, 1, 1.1, 1.25, 1.5];
const AUTO_LOCK_OPTIONS = [0, 1, 5, 10, 30];

const NAV: { id: SectionId; label: string; icon: string }[] = [
  { id: "network", label: "ネットワーク", icon: "wifi" },
  { id: "account", label: "アカウント", icon: "users" },
  { id: "personal", label: "個人設定", icon: "palette" },
  { id: "device", label: "デバイス", icon: "monitor" },
  { id: "apps", label: "アプリ", icon: "layout-grid" },
  { id: "mode", label: "Chromebookモード", icon: "refresh-cw" },
  { id: "advanced", label: "詳細設定", icon: "settings" },
];

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-[#1a73e8]" : "bg-[#80868b]/50"}`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`}
      />
    </button>
  );
}

function Row({
  title,
  desc,
  icon,
  children,
}: {
  title: string;
  desc?: string;
  /** Optional leading glyph (the real Settings' network rows
   *  carry one). */
  icon?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-4 px-5 py-3.5">
      {icon && (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f0f4f9]">
          <LucideGlyph name={icon} size={17} color="#5f6368" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="text-sm text-[#202124]">{title}</div>
        {desc && <div className="mt-0.5 text-xs leading-relaxed text-[#5f6368]">{desc}</div>}
      </div>
      {children}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-[#dadce0]">
      <h2 className="px-5 pb-1 pt-4 text-[15px] font-medium text-[#202124]">{title}</h2>
      <div className="divide-y divide-[#e8eaed] pb-2">{children}</div>
    </section>
  );
}

export default function ChromeosSettingsApp() {
  const settings = useOsSettings();
  // Standard presets + supporter-exclusive wallpapers (locked
  // ones shown with a lock, 2026-12-13).
  const wpChoices = useWallpaperChoices(true);
  const cb = useChromebookMode();
  const online = useOnlineStatus();
  const lang = useLang();
  const wm = useWindowManager();
  const { installed } = useInstalledApps();
  const [section, setSection] = useState<SectionId>("network");
  const [query, setQuery] = useState("");
  const [wakeLock, setWakeLock] = useState(false);
  const wakeRef = useRef<{ release: () => Promise<void> } | null>(null);

  const navShown = useMemo(
    () => NAV.filter((n) => !query || t(n.label).includes(query) || n.label.includes(query)),
    [query],
  );

  const searchHits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return SEARCH_INDEX.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        t(item.title).toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q),
    );
  }, [query]);

  const jumpToHit = (hit: (typeof SEARCH_INDEX)[number]) => {
    setSection(hit.section);
    setQuery("");
  };

  const openApp = (id: string) => {
    const app = appById(id);
    wm.openWindow(app.id, appTitle(app), app.icon);
  };

  const toggleWakeLock = async (on: boolean) => {
    try {
      if (on) {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
        };
        if (!nav.wakeLock) return;
        wakeRef.current = await nav.wakeLock.request("screen");
        setWakeLock(true);
      } else {
        await wakeRef.current?.release();
        wakeRef.current = null;
        setWakeLock(false);
      }
    } catch {
      setWakeLock(false);
    }
  };

  const toggleMode = (on: boolean) => {
    if (on === cb) return;
    setChromebookMode(on);
    location.reload();
  };

  // Nav sublabels, the way the real Settings shows them: live
  // state where there is state to show (network reachability,
  // the active user, the mode toggle), a contents summary
  // otherwise — never an invented value.
  const subs: Record<SectionId, string> = {
    network: online ? t("接続済み") : t("オフライン"),
    account: getActiveUser().name,
    personal: t("壁紙、テーマカラー"),
    device: t("時計、キーボード"),
    apps: t("Google Play、インストール済み"),
    mode: cb ? t("オン") : t("オフ"),
    advanced: t("言語、初期設定"),
  };

  return (
    <div className="flex h-full flex-col bg-[#f8f9fa] text-[#202124]">
      {/* Header: title at the left, the search pill centred over
          the window — the real ChromeOS Settings layout
          (2026-12-04, owner's screenshot). */}
      <header className="flex shrink-0 items-center gap-3 px-5 pb-1 pt-4">
        <div className="flex min-w-0 flex-1 items-center gap-2 px-2">
          <span className="inline-flex h-7 w-7 shrink-0 overflow-hidden rounded-full">
            <img src={withBase("/icons/chromeos/settings.png")} alt="" className="h-full w-full object-cover" style={{ objectPosition: "62% 47%", transform: "scale(1.09)" }} draggable={false} />
          </span>
          <span className="whitespace-nowrap text-lg font-medium">{t("設定")}</span>
        </div>
        <label className="mx-auto flex min-w-0 max-w-xl flex-[3] items-center gap-2 rounded-full bg-white px-4 py-2.5 shadow-sm ring-1 ring-[#dadce0] transition focus-within:ring-2 focus-within:ring-[#1a73e8]">
          <LucideGlyph name="search" size={17} color="#5f6368" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setQuery("");
              if (e.key === "Enter" && searchHits.length > 0) jumpToHit(searchHits[0]);
            }}
            placeholder={t("設定項目を検索")}
            className="min-w-0 flex-1 bg-transparent text-sm text-[#202124] outline-none placeholder:text-[#80868b]"
          />
          {query && (
            <button
              type="button"
              aria-label={t("検索をクリア")}
              onClick={() => setQuery("")}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#5f6368] transition hover:bg-black/5"
            >
              <LucideGlyph name="x" size={15} color="#5f6368" />
            </button>
          )}
        </label>
        <div className="min-w-0 flex-1" aria-hidden />
      </header>

      <div className="flex min-h-0 flex-1">
      {/* Left nav */}
      <nav className="flex w-60 shrink-0 flex-col gap-1 overflow-y-auto px-3 py-3">
        {navShown.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => setSection(n.id)}
            aria-current={section === n.id}
            className={`flex items-center gap-3 rounded-full px-3.5 py-2 text-left transition ${
              section === n.id
                ? "bg-[#d3e3fd] text-[#0b57d0]"
                : "text-[#202124] hover:bg-black/5"
            }`}
          >
            <LucideGlyph name={n.icon} size={18} color={section === n.id ? "#0b57d0" : "#5f6368"} />
            <span className="min-w-0">
              <span className={`block truncate text-sm ${section === n.id ? "font-medium" : ""}`}>
                {t(n.label)}
              </span>
              <span
                className={`block truncate text-xs ${section === n.id ? "text-[#0b57d0]/70" : "text-[#5f6368]"}`}
              >
                {subs[n.id]}
              </span>
            </span>
          </button>
        ))}
        <p className="mt-auto px-2 pt-4 text-[11px] leading-relaxed text-[#80868b]">
          {t("Chromebookモード専用の設定画面です。通常モードの設定とは別プロファイルで保存されます。")}
        </p>
      </nav>

      {/* Content */}
      <main className="min-w-0 flex-1 overflow-y-auto px-5 py-5">
        <div className="mx-auto flex max-w-3xl flex-col gap-5">
          {query.trim() && (
            <Card title={t("検索結果")}>
              {searchHits.length === 0 ? (
                <Row title={t("見つかりませんでした")} desc={t("別の言葉で検索してみてください")} />
              ) : (
                searchHits.map((hit) => (
                  <button
                    key={`${hit.section}-${hit.title}`}
                    type="button"
                    onClick={() => jumpToHit(hit)}
                    className="flex w-full items-center gap-4 px-5 py-3.5 text-left transition hover:bg-[#f0f4f9]"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-[#202124]">{t(hit.title)}</span>
                      <span className="mt-0.5 block text-xs text-[#5f6368]">
                        {t(NAV.find((n) => n.id === hit.section)?.label ?? "")}
                      </span>
                    </span>
                    <span aria-hidden className="text-lg leading-none text-[#80868b]">›</span>
                  </button>
                ))
              )}
            </Card>
          )}
          {section === "network" && (
            <Card title={t("ネットワーク")}>
              <Row
                icon="wifi"
                title={t("インターネット")}
                desc={online ? t("接続済み") : t("オフライン — 保存済みのアプリはそのまま使えます")}
              >
                <span
                  className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                    online ? "bg-[#ceead6] text-[#137333]" : "bg-[#f9dedc] text-[#a50e0e]"
                  }`}
                >
                  <LucideGlyph name="wifi" size={13} color={online ? "#137333" : "#a50e0e"} />
                  {online ? t("オンライン") : t("オフライン")}
                </span>
              </Row>
              <Row
                icon="monitor"
                title={t("画面をスリープさせない")}
                desc={t("Wake Lock で画面の自動消灯を防ぎます（この端末でのみ有効）")}
              >
                <Switch on={wakeLock} onChange={(v) => void toggleWakeLock(v)} label={t("画面をスリープさせない")} />
              </Row>
            </Card>
          )}

          {section === "account" && (
            <Card title={t("アカウント")}>
              <Row title={getActiveUser().name} desc={t("この端末のユーザー")}>
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#d3e3fd] text-xl">
                  {getActiveUser().icon}
                </span>
              </Row>
              <div className="px-4 py-3">
                <div className="rounded-2xl bg-[#202124] p-2 text-slate-100">
                  <AccountSection />
                </div>
              </div>
            </Card>
          )}

          {section === "personal" && (
            <>
              <Card title={t("壁紙")}>
                <div className="grid grid-cols-3 gap-2.5 px-5 py-3">
                  {wpChoices.map(({ preset: w, locked }) => (
                    <button
                      key={w.id}
                      type="button"
                      disabled={locked}
                      onClick={() => updateSettings({ wallpaperId: w.id })}
                      aria-pressed={settings.wallpaperId === w.id && !settings.wallpaperImage}
                      className={`overflow-hidden rounded-2xl text-left ring-2 transition ${
                        settings.wallpaperId === w.id && !settings.wallpaperImage
                          ? "ring-[#1a73e8]"
                          : "ring-transparent hover:ring-[#1a73e8]/40"
                      } ${locked ? "cursor-not-allowed opacity-70" : ""}`}
                    >
                      <span className={`relative block h-14 ${w.className}`}>
                        {locked && (
                          <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-base"><LucideGlyph name="lock-keyhole" size={16} color="#ffffff" /></span>
                        )}
                      </span>
                      <span className="block bg-white px-2 py-1.5 text-xs text-[#202124]">{locked ? t("限定壁紙（未解除）") : t(w.name)}</span>
                    </button>
                  ))}
                </div>
                {settings.wallpaperImage && (
                  <Row title={t("カスタム壁紙を使用中")} desc={t("プリセットを選ぶとそちらに切り替わります")} />
                )}
              </Card>
              <Card title={t("テーマカラー")}>
                <div className="flex flex-wrap gap-2.5 px-5 py-3.5">
                  {ACCENTS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={c}
                      aria-pressed={settings.accent === c}
                      onClick={() => updateSettings({ accent: c })}
                      className={`h-10 w-10 rounded-full ring-2 ring-offset-2 transition ${
                        settings.accent === c ? "ring-[#1a73e8]" : "ring-transparent hover:ring-black/20"
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </Card>
              <Card title={t("デザイン")}>
                <Row
                  title={t("現在のデザイン")}
                  desc={t("ChromeOS 以外のデザインを選ぶと Chromebookモードは解除され、通常モードのそのデザインになります")}
                >
                  <span className="rounded-full bg-[#d3e3fd] px-2.5 py-1 text-xs font-medium text-[#0b57d0]">
                    {SHELL_THEMES.find((th) => th.id === shellThemeOf(settings))?.name ?? "ChromeOS"}
                  </span>
                </Row>
                <div className="flex flex-wrap gap-2 px-5 pb-3.5">
                  {SHELL_THEMES.filter((th) => th.id !== "chromeos").map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => setShellTheme(th.id)}
                      className="rounded-full bg-[#f0f4f9] px-3 py-1.5 text-xs text-[#202124] ring-1 ring-[#dadce0] transition hover:bg-[#d3e3fd]"
                    >
                      {th.name}{t("に切り替える（モード解除）")}
                    </button>
                  ))}
                </div>
              </Card>
            </>
          )}

          {section === "device" && (
            <>
            <Card title={t("デバイス")}>
              <Row title={t("時刻を24時間表示")} desc={t("シェルフ右端の時計の形式")}>
                <Switch
                  on={settings.clock24h}
                  onChange={(v) => updateSettings({ clock24h: v })}
                  label={t("時刻を24時間表示")}
                />
              </Row>
              <Row title={t("秒を表示")} desc={t("時計に秒まで表示します")}>
                <Switch
                  on={settings.showSeconds}
                  onChange={(v) => updateSettings({ showSeconds: v })}
                  label={t("秒を表示")}
                />
              </Row>
              <Row title={t("ナイトライト")} desc={t("画面全体に暖色のオーバーレイをかけます")}>
                <Switch
                  on={settings.nightLight}
                  onChange={(v) => updateSettings({ nightLight: v })}
                  label={t("ナイトライト")}
                />
              </Row>
              <Row title={t("キーボードショートカット")} desc={t("この OS で使えるショートカットの一覧")}>
                <button
                  type="button"
                  onClick={() => openApp("keyboardshortcuts")}
                  className="flex items-center gap-1.5 rounded-full bg-[#f0f4f9] px-3 py-1.5 text-xs font-medium text-[#0b57d0] ring-1 ring-[#dadce0] transition hover:bg-[#d3e3fd]"
                >
                  <LucideGlyph name="keyboard" size={14} color="#0b57d0" />
                  {t("開く")}
                </button>
              </Row>
              <Row title={t("自動ロック")} desc={t("無操作が続いたらロック画面に移ります")}>
                <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
                  {AUTO_LOCK_OPTIONS.map((min) => (
                    <button
                      key={min}
                      type="button"
                      aria-pressed={autoLockMinutesOf(settings) === min}
                      onClick={() => updateSettings({ autoLockMinutes: min })}
                      className={`rounded-full px-2.5 py-1 text-xs ring-1 transition ${
                        autoLockMinutesOf(settings) === min
                          ? "bg-[#d3e3fd] font-medium text-[#0b57d0] ring-[#1a73e8]"
                          : "bg-white text-[#202124] ring-[#dadce0] hover:bg-[#f0f4f9]"
                      }`}
                    >
                      {min === 0 ? t("なし") : `${min}${t("分")}`}
                    </button>
                  ))}
                </div>
              </Row>
            </Card>
            <Card title={t("アクセシビリティ")}>
              <div className="px-5 py-3.5">
                <div className="text-sm text-[#202124]">{t("文字サイズ")}</div>
                <div className="mt-0.5 text-xs leading-relaxed text-[#5f6368]">
                  {t("画面全体の文字の大きさ（現在")} {Math.round((typeof settings.fontScale === "number" ? settings.fontScale : 1) * 100)}%{t("）")}
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {FONT_SCALES.map((s) => {
                    const current = typeof settings.fontScale === "number" ? settings.fontScale : 1;
                    return (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={current === s}
                        onClick={() => updateSettings({ fontScale: s })}
                        className={`rounded-full px-3 py-1.5 text-xs ring-1 transition ${
                          current === s
                            ? "bg-[#d3e3fd] font-medium text-[#0b57d0] ring-[#1a73e8]"
                            : "bg-white text-[#202124] ring-[#dadce0] hover:bg-[#f0f4f9]"
                        }`}
                      >
                        {Math.round(s * 100)}%
                      </button>
                    );
                  })}
                </div>
              </div>
              <Row title={t("動きを減らす")} desc={t("アニメーションを抑えます")}>
                <Switch
                  on={!!settings.reduceMotion}
                  onChange={(v) => updateSettings({ reduceMotion: v })}
                  label={t("動きを減らす")}
                />
              </Row>
              <Row title={t("コントラストを高める")} desc={t("文字と背景の差をはっきりさせます")}>
                <Switch
                  on={!!settings.highContrast}
                  onChange={(v) => updateSettings({ highContrast: v })}
                  label={t("コントラストを高める")}
                />
              </Row>
              <Row title={t("透明度を下げる")} desc={t("半透明の部分を不透明にします")}>
                <Switch
                  on={!!settings.reduceTransparency}
                  onChange={(v) => updateSettings({ reduceTransparency: v })}
                  label={t("透明度を下げる")}
                />
              </Row>
            </Card>
            </>
          )}

          {section === "apps" && (
            <Card title={t("アプリ")}>
              <Row title="Google Play" desc={t("アプリの追加と更新は Play ストアから")}>
                <button
                  type="button"
                  onClick={() => openApp("appstore")}
                  className="flex items-center gap-2 rounded-full bg-[#f0f4f9] px-3 py-1.5 text-xs font-medium text-[#0b57d0] ring-1 ring-[#dadce0] transition hover:bg-[#d3e3fd]"
                >
                  <img src={withBase("/icons/chromeos/appstore.svg")} alt="" className="h-4 w-4" draggable={false} />
                  {t("開く")}
                </button>
              </Row>
              <Row title={t("インストール済みのアプリ")} desc={t("このプロファイルにインストールされているアプリの数")}>
                <span className="rounded-full bg-[#f0f4f9] px-2.5 py-1 text-xs font-medium text-[#202124]">
                  {installed.length}
                </span>
              </Row>
            </Card>
          )}

          {section === "mode" && (
            <Card title={t("Chromebookモード")}>
              <Row
                title={t("Chromebookモード")}
                desc={t("設定・インストール済みアプリ・通知が Chromebook 専用プロファイルに切り替わり、ストアが Play ストア風になります。通常モードのデータには触れません。")}
              >
                <Switch on={cb} onChange={toggleMode} label={t("Chromebookモード")} />
              </Row>
              <Row
                title={t("デザインとの連動")}
                desc={t("デザインで ChromeOS 以外を選んだときも、モードは自動で解除されます（選んだデザインが通常モードに適用されます）")}
              />
            </Card>
          )}

          {section === "advanced" && (
            <>
              <Card title={t("言語")}>
                <div className="flex flex-wrap gap-2 px-5 py-3.5">
                  {LANGS.map((l: Lang) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setLang(l)}
                      aria-pressed={lang === l}
                      className={`rounded-full px-3.5 py-1.5 text-sm ring-1 transition ${
                        lang === l
                          ? "bg-[#d3e3fd] font-medium text-[#0b57d0] ring-[#1a73e8]"
                          : "bg-white text-[#202124] ring-[#dadce0] hover:bg-[#f0f4f9]"
                      }`}
                    >
                      {LANG_LABELS[l]}
                    </button>
                  ))}
                </div>
              </Card>
              <Card title={t("その他")}>
                <Row title={t("更新情報")} desc={t("この OS の更新内容を表示します")}>
                  <button
                    type="button"
                    onClick={() => openApp("whatsnew")}
                    className="rounded-full bg-[#f0f4f9] px-3 py-1.5 text-xs font-medium text-[#0b57d0] ring-1 ring-[#dadce0] transition hover:bg-[#d3e3fd]"
                  >
                    {t("開く")}
                  </button>
                </Row>
                <Row title={t("初期設定をもう一度")} desc={t("セットアップ画面を最初から表示します（設定は引き継がれます）")}>
                  <button
                    type="button"
                    onClick={() => requestOobe()}
                    className="rounded-full bg-[#f0f4f9] px-3 py-1.5 text-xs font-medium text-[#0b57d0] ring-1 ring-[#dadce0] transition hover:bg-[#d3e3fd]"
                  >
                    {t("開始する")}
                  </button>
                </Row>
              </Card>
            </>
          )}
        </div>
      </main>
      </div>
    </div>
  );
}
