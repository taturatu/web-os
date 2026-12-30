import { useEffect, useRef, useState } from "react";
import { t } from "../lib/i18n";
import {
  SHARE_WALLPAPERS,
  shellThemeOf,
  updateSettings,
  useOsSettings,
  windowGlassOf,
} from "../lib/settings";
import { OS_SKINS, applyOsSkin, osSkinOf } from "../lib/osSkins";
import { playSfx, setSfxEnabled, useSfxEnabled } from "../lib/sfx";
import { requestGuidedTour } from "../lib/guidedTour";
import {
  buildInviteLink,
  issueInviteLink,
  useShareReward,
} from "../lib/shareRewards";
import {
  applyEnvExport,
  buildEnvExport,
  downloadEnvExport,
  envExportStats,
  parseEnvExport,
} from "../lib/envExport";
import { LucideGlyph } from "./AppIcon";
import QrView from "./QrView";
import { trackShareClick, trackShareDone } from "../lib/activityAnalytics";
import "../lib/i18n/discover";

const BTN = "rounded-full bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-500";
const BTN2 =
  "rounded-full bg-black/[0.07] dark:bg-white/10 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 transition hover:bg-black/10 dark:hover:bg-white/20";

/**
 * Appearance skins (2026-12-28, moved up into 外観 on 2026-12-30):
 * 4 skin cards (macOS風 / Windows 11風 / レトロWin95風 / サイバー
 * パンク風) that set shell theme + wallpaper + accent + glass together
 * (lib/osSkins). They used to sit buried inside 「デザイン（レイアウト）」;
 * now they open the 外観 section as a card grid so the whole look can be
 * compared and switched in one tap. The glass / sound / tour controls
 * that used to live in this block moved to AppearanceExtrasBlock below.
 */
export function OsSkinBlock() {
  const settings = useOsSettings();
  const currentTheme = shellThemeOf(settings);
  return (
    <div className="mb-3 rounded-2xl bg-black/[0.04] p-3 ring-1 ring-black/10 dark:bg-white/5 dark:ring-white/10">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
          {t("外観スキン（ワンタップで一括切替）")}
        </h3>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          {t("テーマ・壁紙・アクセント・ガラス効果をまとめて切り替えます")}
        </span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {OS_SKINS.map((skin) => {
          const active = settings.osSkin === skin.id && currentTheme === skin.theme;
          const preview = osSkinOf(skin.id);
          return (
            <button
              key={skin.id}
              type="button"
              aria-pressed={active}
              title={`${t(skin.name)} — ${t(skin.description)}`}
              onClick={() => {
                applyOsSkin(skin.id);
                playSfx("click");
              }}
              className={`overflow-hidden rounded-xl text-left ring-2 transition hover:brightness-110 ${
                active ? "ring-sky-400" : "ring-black/10 dark:ring-white/15"
              }`}
            >
              <span
                className="relative flex h-16 items-end justify-between px-2.5 pb-1.5 text-lg"
                style={{
                  background:
                    skin.id === "win95"
                      ? "#008080"
                      : skin.id === "cyber"
                        ? "linear-gradient(135deg,#0b0014,#7c1d6f,#00d4ff)"
                        : skin.id === "macos"
                          ? "linear-gradient(135deg,#312e81,#0ea5e9,#fb923c)"
                          : "linear-gradient(135deg,#0369a1,#38bdf8,#a5f3fc)",
                  color: "#fff",
                }}
              >
                <span aria-hidden>{preview.glyph}</span>
                <span
                  className="mb-0.5 h-4 w-10 rounded-sm"
                  style={{
                    background: skin.accent,
                    borderRadius: skin.id === "win95" ? 0 : 6,
                  }}
                />
                {active && (
                  <span className="absolute right-1.5 top-1.5 flex items-center gap-0.5 rounded-full bg-sky-500 px-1.5 py-0.5 text-[9px] font-bold text-white shadow">
                    <LucideGlyph name="check" size={9} color="#fff" />
                    {t("使用中")}
                  </span>
                )}
              </span>
              <span className="block bg-white/60 px-2.5 py-1.5 dark:bg-slate-900/60">
                <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {t(skin.name)}
                </span>
                <span className="block text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                  {t(skin.description)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
        {t("ほかのテーマは「デザイン（レイアウト）」の一覧からも選べます（Windows 95・Cyberpunk など）")}
      </p>
    </div>
  );
}

/**
 * Window glass, system sounds and the guided-tour restart (the rest of
 * the old OsSkinBlock, split out 2026-12-30 so the skins themselves sit
 * on top of the 外観 section).
 */
export function AppearanceExtrasBlock() {
  const settings = useOsSettings();
  const sfxOn = useSfxEnabled();
  const glassOn = windowGlassOf(settings);
  return (
    <div className="mt-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex items-center justify-between gap-3 rounded-lg bg-black/[0.04] px-3 py-2 text-sm dark:bg-black/20">
          <span>
            {t("ウィンドウのすりガラス（半透明ぼかし）")}
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
              {t("ウィンドウの背景をぼかして半透明にします")}
            </span>
          </span>
          <input
            type="checkbox"
            className="h-5 w-5 shrink-0 accent-sky-600"
            checked={glassOn}
            onChange={(e) => updateSettings({ windowGlass: e.target.checked })}
          />
        </label>
        <div className="flex items-center justify-between gap-3 rounded-lg bg-black/[0.04] px-3 py-2 text-sm dark:bg-black/20">
          <span>
            {t("システム効果音（Web Audio合成）")}
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
              {t("起動音・ウィンドウ開閉・通知・クリック音")}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            <button type="button" className={BTN2} onClick={() => playSfx("notify")}>
              {t("試聴")}
            </button>
            <button
              type="button"
              aria-pressed={sfxOn}
              className={sfxOn ? BTN : BTN2}
              onClick={() => setSfxEnabled(!sfxOn)}
            >
              {sfxOn ? t("オン") : t("オフ")}
            </button>
          </span>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className={BTN2} onClick={() => requestGuidedTour()}>
          <span className="inline-flex items-center gap-1">
            <LucideGlyph name="compass" size={12} /> {t("30秒ガイドツアーをもう一度見る")}
          </span>
        </button>
      </div>
    </div>
  );
}

/**
 * Share centre (2026-12-28): invite link + QR + share-reward status.
 * Issuing an invite link from here (or opening Web OS through a
 * ?ref=... link) unlocks the limited share-reward wallpapers.
 */
export function ShareCenterPanel() {
  const settings = useOsSettings();
  const reward = useShareReward();
  const unlocked = reward.creator || reward.visitor;
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!unlocked) return;
    // Show the stable invite link that matches the stored ref code.
    try {
      setLink(buildInviteLink({ theme: shellThemeOf(settings) }));
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked, settings.shellTheme]);

  const createLink = () => {
    const l = issueInviteLink({ theme: shellThemeOf(settings) });
    setLink(l);
    trackShareClick("share_center");
    try {
      void navigator.clipboard?.writeText(l).then(() => {
        setCopied(true);
        trackShareDone("share_center");
        window.setTimeout(() => setCopied(false), 1800);
      });
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="rounded-xl bg-black/[0.04] dark:bg-black/20 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
          {t("招待リンクとシェア特典")}
        </h3>
        {unlocked ? (
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">
            {t("限定壁紙を解放済み")}
          </span>
        ) : (
          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-300">
            {t("未解放")}
          </span>
        )}
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
        {t("招待リンクを作る／コピーするか、友だちの招待リンク（?ref=...）で開くと、限定壁紙3種類が解放されます。")}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className={BTN} onClick={createLink}>
          {copied ? t("コピーしました") : link ? t("招待リンクをコピー") : t("招待リンクを作る")}
        </button>
        {link && (
          <input
            readOnly
            value={link}
            onFocus={(e) => e.currentTarget.select()}
            className="min-w-0 flex-1 rounded-lg bg-slate-100 px-2 py-1.5 font-mono text-[10px] text-slate-600 ring-1 ring-black/10 dark:bg-slate-800 dark:text-slate-300 dark:ring-white/15"
            aria-label={t("招待リンク")}
          />
        )}
      </div>
      {link && (
        <div className="mt-2 flex items-center gap-3">
          <QrView text={link} size={132} invite />
          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {t("QRを読み取った人のWebOSでは、この見た目（テーマ）と限定壁紙が解放されます。")}
          </p>
        </div>
      )}
      <ul className="mt-2 grid gap-1.5 sm:grid-cols-3">
        {SHARE_WALLPAPERS.map((w) => (
          <li
            key={w.id}
            className="flex items-center gap-2 rounded-lg bg-black/[0.04] px-2 py-1.5 text-[11px] dark:bg-white/5"
          >
            <span className={`h-7 w-10 shrink-0 rounded ${w.className}`} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{t(w.name)}</span>
            {unlocked ? (
              <LucideGlyph name="check" size={12} color="#34d399" />
            ) : (
              <LucideGlyph name="lock-keyhole" size={12} color="#94a3b8" />
            )}
          </li>
        ))}
      </ul>
      {reward.ref && (
        <p className="mt-1 font-mono text-[10px] text-slate-400">
          {t("あなたの紹介コード:")} {reward.ref}
        </p>
      )}
    </div>
  );
}

/**
 * Environment export / import (2026-12-28): everything this user's
 * localStorage holds (settings, wallpaper, notes, mini apps, …) in
 * one JSON file; importing replaces the current state and reloads.
 */
export function EnvironmentPanel() {
  const [msg, setMsg] = useState("");
  const [stats, setStats] = useState<{ keys: number; bytes: number } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const refresh = () => {
    try {
      const env = buildEnvExport();
      setStats(envExportStats(env));
    } catch {
      setStats(null);
    }
  };
  useEffect(() => {
    refresh();
  }, []);

  return (
    <div className="rounded-xl bg-black/[0.04] dark:bg-black/20 p-3">
      <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
        {t("環境まるごとエクスポート／インポート")}
      </h3>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
        {t("メモ・設定・壁紙・自作アプリなど、このユーザーの保存データ（localStorage）をJSONファイル1つに書き出し、あとで復元できます。")}
      </p>
      {stats && (
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
          {t("現在: {keys} 項目 / 約 {kb} KB", { keys: stats.keys, kb: Math.round(stats.bytes / 1024) })}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className={BTN}
          onClick={() => {
            const env = downloadEnvExport();
            const s = envExportStats(env);
            setStats(s);
            setMsg(t("{keys} 項目を書き出しました", { keys: s.keys }));
          }}
        >
          {t("環境をJSONで書き出す")}
        </button>
        <button type="button" className={BTN2} onClick={() => fileRef.current?.click()}>
          {t("環境JSONを読み込んで復元")}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            void file.text().then((text) => {
              const env = parseEnvExport(text, true);
              if (!env) {
                setMsg(t("読み込めませんでした（Web OSの環境エクスポートJSONではありません）"));
                return;
              }
              const s = envExportStats(env);
              if (
                !window.confirm(
                  t("{keys} 項目を読み込み、今の設定・メモ・自作アプリなどを上書きします。続けますか？", {
                    keys: s.keys,
                  }),
                )
              ) {
                return;
              }
              const res = applyEnvExport(env);
              setMsg(t("{imported} 項目を復元しました。再読み込みします…", { imported: res.imported }));
              window.setTimeout(() => location.reload(), 700);
            }).catch(() => setMsg(t("ファイルを読み込めませんでした")));
          }}
        />
      </div>
      {msg && <p className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-300">{msg}</p>}
    </div>
  );
}
