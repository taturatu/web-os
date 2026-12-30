import { useEffect, useRef, useState, type CSSProperties } from "react";

import { t } from "../lib/i18n";
import "./i18n/SupporterRoomApp";
import {
  dailyWordFor,
  drawOmikuji,
  isWallpaperUnlocked,
  markRankCelebrated,
  omikujiPhraseFor,
  recordRoomOmikuji,
  setRoomWall,
  supporterBalance,
  supporterRankOf,
  useSupporterRoomState,
  useSupporterState,
  type AppliedReward,
  type RewardRarity,
} from "../lib/supporterRewards";
import { useDevMode } from "../lib/devMode";
import {
  EXCLUSIVE_WALLPAPERS,
  updateSettings,
  useOsSettings,
  type WallpaperPreset,
} from "../lib/settings";
import { appById, appTitle } from "./registry";
import { useWindowManager } from "../wm/WindowManager";
import SupporterConfetti from "../components/SupporterConfetti";
import { I18nText } from "../components/I18nText";

/**
 * サポーターの小部屋 (supporterroom) — the hidden app (2026-12-13,
 * built out 2026-12-15 on the owner's 「もっと作り込んで」).
 *
 * Unlocked only as an ad-gate reward (lib/supporterRewards); it is
 * registered in registry.ts HIDDEN_APPS, so the store, Spotlight
 * and the public catalogue never list it. The unlock is a gift:
 * the room stays after the 24 h Pro pass expires.
 *
 * The room itself (2026-12-15): a little room whose wall is one of
 * the owned exclusive wallpapers (switchable; unowned ones show
 * as silhouettes), a supporter certificate with ranks derived
 * from the cumulative score (rank-ups are celebrated with
 * confetti), the おみくじ with rarity-staged results and a
 * one-liner per draw, a collection shelf (wallpapers + point
 * history + おみくじ log), a daily word card, and a guide into
 * the Support app's point exchange. Room-only state lives in
 * lib/supporterRewards' room store — the reward economy (draw
 * weights, the every-3rd guarantee, duplicate conversion,
 * exchange prices) is untouched.
 */

const RARITY_STYLE: Record<string, string> = {
  common: "text-slate-600 dark:text-slate-300",
  rare: "text-sky-600 dark:text-sky-400",
  epic: "text-violet-600 dark:text-violet-400",
  legendary: "text-amber-600 dark:text-amber-400",
};

/** Result-stage dressing per rarity: the higher the rarity, the
 *  louder the stage (ring, glow, gradient). */
const RARITY_STAGE: Record<RewardRarity, string> = {
  common:
    "bg-gradient-to-br from-amber-100 to-rose-100 ring-1 ring-black/5 dark:from-amber-500/10 dark:to-rose-500/10 dark:ring-white/10",
  rare:
    "bg-gradient-to-br from-sky-100 to-cyan-100 ring-2 ring-sky-300 dark:from-sky-500/15 dark:to-cyan-500/10 dark:ring-sky-400/50",
  epic:
    "bg-gradient-to-br from-violet-100 to-fuchsia-100 ring-2 ring-violet-400 shadow-[0_0_36px_rgba(167,139,250,0.45)] dark:from-violet-500/20 dark:to-fuchsia-500/10 dark:ring-violet-400/60",
  legendary:
    "bg-gradient-to-br from-amber-200 via-yellow-100 to-amber-300 ring-2 ring-amber-400 shadow-[0_0_44px_rgba(245,158,11,0.55)] dark:from-amber-400/25 dark:via-yellow-400/10 dark:to-amber-500/20 dark:ring-amber-300/70",
};

const FORTUNE_TICKER = ["大吉", "中吉", "小吉", "吉", "末吉", "特大吉", "ラッキー7"];

/** Rarity -> i18n source string for the result badge. Display
 *  only; the draw itself lives in lib/supporterRewards. */
const RARITY_LABEL: Record<string, string> = {
  common: "コモン",
  rare: "レア",
  epic: "エピック",
  legendary: "レジェンダリー",
};

/** Rank index -> confetti rarity for the rank-up celebration. */
function rankConfettiRarity(index: number): RewardRarity {
  if (index >= 6) return "legendary";
  if (index >= 4) return "epic";
  if (index >= 2) return "rare";
  return "common";
}

/** Bundled Lucide glyph (public/icons/lucide/<name>.svg) drawn
 *  with a CSS mask in the current text colour — the same
 *  technique as AppIcon, sized for inline use. */
function Glyph({
  name,
  size = 20,
  className = "",
  style,
}: {
  name: string;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 bg-current ${className}`}
      style={{
        width: size,
        height: size,
        maskImage: `url(/icons/lucide/${name}.svg)`,
        WebkitMaskImage: `url(/icons/lucide/${name}.svg)`,
        maskSize: "contain",
        WebkitMaskSize: "contain",
        maskRepeat: "no-repeat",
        WebkitMaskRepeat: "no-repeat",
        maskPosition: "center",
        WebkitMaskPosition: "center",
        ...style,
      }}
    />
  );
}

/** Seasonal ornament for the room, by month. CSS/glyph dressing
 *  only — no state, no economy. */
function seasonalOrnament(month: number): { glyph: string; className: string; label: string } {
  if (month >= 3 && month <= 5)
    return { glyph: "leaf", className: "text-pink-400", label: "春の小物" };
  if (month >= 6 && month <= 8)
    return { glyph: "sun", className: "text-amber-400", label: "夏の小物" };
  if (month >= 9 && month <= 11)
    return { glyph: "leaf", className: "text-orange-500", label: "秋の小物" };
  return { glyph: "moon", className: "text-sky-300", label: "冬の小物" };
}

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1 dark:focus-visible:ring-amber-300";

export default function SupporterRoomApp() {
  const supporter = useSupporterState();
  const room = useSupporterRoomState();
  // Re-render on developer-mode toggles: the wallpaper shelf
  // below reads the effective unlock via isWallpaperUnlocked(),
  // which counts dev mode as unlocked (2026-12-15).
  useDevMode();
  const settings = useOsSettings();
  const wm = useWindowManager();
  const [drawing, setDrawing] = useState(false);
  const [ticker, setTicker] = useState<string | null>(null);
  const [last, setLast] = useState<AppliedReward | null>(null);
  const [lastPhrase, setLastPhrase] = useState<string | null>(null);
  const [drawCount, setDrawCount] = useState(0);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [celebration, setCelebration] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    },
    [],
  );

  const standing = supporterRankOf(supporter.score);

  // Rank-up celebration: the first time the room sees a rank
  // higher than the celebrated one, cheer once (confetti +
  // banner) and remember it, so it never replays on re-open.
  useEffect(() => {
    if (standing.index > room.celebratedRank) {
      setCelebration(standing.rank.name);
      markRankCelebrated(standing.index);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standing.index]);

  const untilGuaranteed = 3 - (supporter.passes % 3);
  const ownedWallpaperCount = EXCLUSIVE_WALLPAPERS.filter((w) =>
    isWallpaperUnlocked(supporter, w.id),
  ).length;

  // The room's wall: the picked exclusive wallpaper while it is
  // (still) unlocked on this device; otherwise the default look.
  const roomWall: WallpaperPreset | null =
    EXCLUSIVE_WALLPAPERS.find(
      (w) => w.id === room.wallId && isWallpaperUnlocked(supporter, w.id),
    ) ?? null;

  const season = seasonalOrnament(new Date().getMonth() + 1);
  const balance = supporterBalance(supporter);

  const play = () => {
    if (drawing) return;
    const result = drawOmikuji();
    const phrase = omikujiPhraseFor(result.def.fortune);
    recordRoomOmikuji({
      at: Date.now(),
      fortune: result.def.fortune ?? "",
      rarity: result.def.rarity,
      points: result.pointsAwarded,
      phrase,
      boosted: !!result.boosted,
    });
    setDrawCount((n) => n + 1);
    setDrawing(true);
    setLast(null);
    setLastPhrase(null);
    let ticks = 0;
    timerRef.current = window.setInterval(() => {
      ticks += 1;
      setTicker(FORTUNE_TICKER[Math.floor(Math.random() * FORTUNE_TICKER.length)]);
      if (ticks >= 8) {
        if (timerRef.current) window.clearInterval(timerRef.current);
        timerRef.current = null;
        setTicker(null);
        setDrawing(false);
        setLast(result);
        setLastPhrase(phrase);
      }
    }, 80);
  };

  const openSupportApp = () => {
    const app = appById("support");
    if (app) wm.openWindow(app.id, appTitle(app), app.icon);
  };

  return (
    <div className="h-full overflow-y-auto bg-gradient-to-b from-amber-50 to-rose-50 text-slate-800 dark:from-slate-900 dark:to-slate-950 dark:text-slate-100">
      {/* Full-screen confetti for each おみくじ result (2026-12-14):
          keyed by the draw count so every play celebrates. */}
      {last && <SupporterConfetti rarity={last.def.rarity} burstKey={drawCount} />}
      {/* Rank-up celebration confetti (2026-12-15). */}
      {celebration && (
        <SupporterConfetti
          rarity={rankConfettiRarity(standing.index)}
          burstKey={`rank-${standing.index}`}
        />
      )}
      <div className="mx-auto flex max-w-2xl flex-col gap-5 p-5">
        <header>
          <h1 className="text-xl font-bold">{<I18nText jp={"サポーターの小部屋"} />}</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t("広告を見て応援してくれた人だけの小部屋です。この部屋と限定壁紙はプレゼントなので、Pro の期限が切れたあとも残ります。")}
          </p>
        </header>

        {celebration && (
          <div
            role="status"
            className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-amber-400 to-rose-400 p-4 text-white shadow"
          >
            <Glyph name="party-popper" size={26} />
            <div className="min-w-0">
              <p className="text-base font-bold">
                {t("ランクアップ！「{rank}」になりました", { rank: celebration })}
              </p>
              <p className="text-xs leading-relaxed text-white/90">
                {t("いつも応援ありがとうございます。これからもこの部屋でくつろいでください。")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCelebration(null)}
              aria-label={t("お祝いを閉じる")}
              className={`ml-auto flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full bg-white/20 text-lg font-bold hover:bg-white/30 ${FOCUS_RING}`}
            >
              ×
            </button>
          </div>
        )}

        {/* ---------- the room ---------- */}
        <section aria-label={t("部屋の様子")}>
          <div
            className={`relative h-64 overflow-hidden rounded-2xl shadow-inner ring-1 ring-black/10 dark:ring-white/10 ${
              roomWall ? roomWall.className : "bg-gradient-to-b from-amber-200 via-amber-100 to-rose-100 dark:from-slate-700 dark:via-slate-800 dark:to-slate-900"
            }`}
          >
            {/* glow orbs from the wallpaper preset */}
            {roomWall && (
              <>
                <span className={`absolute -left-8 -top-10 h-40 w-40 rounded-full blur-2xl ${roomWall.glowA}`} />
                <span className={`absolute -bottom-12 right-10 h-44 w-44 rounded-full blur-2xl ${roomWall.glowB}`} />
              </>
            )}
            {/* window */}
            <div className="absolute right-5 top-5 h-24 w-20 overflow-hidden rounded-t-full rounded-b-md bg-gradient-to-b from-sky-200 to-sky-50 shadow ring-4 ring-white/70 dark:from-sky-900 dark:to-slate-700 dark:ring-white/20">
              <span className="absolute left-1/2 top-3 -translate-x-1/2 text-amber-400">
                <Glyph name={season.glyph === "moon" ? "moon" : "sun"} size={22} />
              </span>
              <span className="absolute bottom-0 left-0 right-0 h-4 bg-white/50 dark:bg-white/10" />
            </div>
            {/* seasonal ornament */}
            <div
              className="absolute left-5 top-5 flex items-center gap-1.5 rounded-full bg-black/25 px-2.5 py-1 text-white backdrop-blur-sm"
              title={t(season.label)}
            >
              <Glyph name={season.glyph} size={15} className={season.className} />
              <span className="text-xs font-medium">{t(season.label)}</span>
            </div>
            {/* supporter certificate plaque */}
            <div className="absolute left-5 top-16 max-w-[220px] rounded-xl bg-white/85 p-3 shadow ring-1 ring-black/5 backdrop-blur-sm dark:bg-slate-900/80 dark:ring-white/10">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                <Glyph name="crown" size={15} />
                {t("サポーター証")}
              </p>
              <p className="mt-1 truncate text-base font-bold">{standing.rank.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("累積 {n} pt", { n: supporter.score.toLocaleString() })}
              </p>
            </div>
            {/* shelf with books and a trophy */}
            <div className="absolute bottom-16 left-5 w-36">
              <div className="flex items-end gap-1 px-1">
                <span className="block h-9 w-2.5 rounded-sm bg-rose-400/90" />
                <span className="block h-11 w-2.5 rounded-sm bg-sky-400/90" />
                <span className="block h-8 w-2.5 rounded-sm bg-emerald-400/90" />
                <span className="block h-10 w-2.5 rounded-sm bg-violet-400/90" />
                <span className="ml-1 text-amber-500 dark:text-amber-300">
                  <Glyph name="trophy" size={20} />
                </span>
                <span className="ml-0.5 text-rose-500 dark:text-rose-300">
                  <Glyph name="gift" size={18} />
                </span>
              </div>
              <div className="h-1.5 rounded bg-black/25 dark:bg-white/20" />
            </div>
            {/* armchair on a rug */}
            <div className="absolute bottom-4 right-8 flex flex-col items-center">
              <span className="text-slate-700 drop-shadow dark:text-slate-100">
                <Glyph name="armchair" size={52} />
              </span>
              <span className="mt-0.5 block h-2.5 w-24 rounded-[50%] bg-black/20 dark:bg-white/15" />
            </div>
            {/* floor */}
            <span className="pointer-events-none absolute bottom-0 left-0 right-0 h-8 bg-gradient-to-t from-black/20 to-transparent" />
            <p className="absolute bottom-1.5 left-3 text-xs font-medium text-white/90 drop-shadow">
              {roomWall
                ? t("壁：{name}", { name: roomWall.name.replace("（限定）", "") })
                : t("壁：デフォルト")}
            </p>
          </div>

          {/* wall picker */}
          <div className="mt-3">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t("部屋の壁を選ぶ")}
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => setRoomWall(null)}
                aria-pressed={!roomWall}
                className={`min-h-[40px] overflow-hidden rounded-xl text-left ring-2 ${!roomWall ? "ring-amber-400" : "ring-transparent"} ${FOCUS_RING}`}
              >
                <span className="block h-10 bg-gradient-to-b from-amber-200 to-rose-100 dark:from-slate-700 dark:to-slate-900" />
                <span className="block bg-black/40 px-2 py-1 text-xs text-white">
                  {t("デフォルト")}
                  {!roomWall ? ` ・ ${t("使用中")}` : ""}
                </span>
              </button>
              {EXCLUSIVE_WALLPAPERS.map((w) => {
                const owned = isWallpaperUnlocked(supporter, w.id);
                const active = roomWall?.id === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    disabled={!owned}
                    onClick={() => setRoomWall(w.id)}
                    aria-pressed={active}
                    className={`min-h-[40px] overflow-hidden rounded-xl text-left ring-2 ${active ? "ring-amber-400" : "ring-transparent"} ${owned ? "" : "cursor-not-allowed"} ${FOCUS_RING}`}
                  >
                    <span className={`relative block h-10 ${w.className} ${owned ? "" : "opacity-40 saturate-0"}`}>
                      {!owned && (
                        <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-white">
                          <Glyph name="lock-keyhole" size={16} />
                        </span>
                      )}
                    </span>
                    <span className="block bg-black/40 px-2 py-1 text-xs text-white">
                      {owned ? w.name.replace("（限定）", "") : `🔒 ${t("広告で無料解放")}`}
                      {active ? ` ・ ${t("使用中")}` : ""}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t("未解除の壁紙は、広告ゲートの抽選かポイント交換で手に入ります。")}
            </p>
          </div>
        </section>

        {/* ---------- supporter certificate ---------- */}
        <section className="rounded-2xl bg-white/80 p-4 shadow-sm ring-1 ring-black/5 dark:bg-white/5 dark:ring-white/10">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Glyph name="scroll" size={19} className="text-amber-500" />
            {t("サポーター証")}
          </h2>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-2xl font-bold">{standing.rank.name}</span>
            <span className="text-sm text-slate-500 dark:text-slate-400">
              {t("累積 {n} pt", { n: supporter.score.toLocaleString() })}
            </span>
          </div>
          {standing.next ? (
            <div className="mt-3">
              <div className="flex items-baseline justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{t("次のランク「{rank}」まで", { rank: standing.next.name })}</span>
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {t("あと {n} pt", { n: standing.toNext.toLocaleString() })}
                </span>
              </div>
              <div
                className="mt-1 h-2 overflow-hidden rounded-full bg-black/10 dark:bg-white/10"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(standing.progress * 100)}
                aria-label={t("次のランクまでの進捗")}
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-rose-400 transition-all"
                  style={{ width: `${standing.progress * 100}%` }}
                />
              </div>
            </div>
          ) : (
            <p className="mt-2 text-sm font-medium text-amber-600 dark:text-amber-400">
              {t("最高ランクに到達しています。長く応援してくれてありがとうございます。")}
            </p>
          )}
          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-black/[0.04] p-3 text-center dark:bg-white/5">
              <p className="text-xs text-slate-500 dark:text-slate-400">{t("累積ポイント")}</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums">{supporter.score.toLocaleString()} pt</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("使える {n} pt", { n: balance.toLocaleString() })}
              </p>
            </div>
            <div className="rounded-xl bg-black/[0.04] p-3 text-center dark:bg-white/5">
              <p className="text-xs text-slate-500 dark:text-slate-400">{t("広告ゲート通過")}</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums">{supporter.passes} {t("回")}</p>
            </div>
            <div className="rounded-xl bg-black/[0.04] p-3 text-center dark:bg-white/5">
              <p className="text-xs text-slate-500 dark:text-slate-400">{t("上位賞確定まで")}</p>
              <p className="mt-0.5 text-lg font-bold">{t("あと {n} 回", { n: untilGuaranteed })}</p>
            </div>
          </div>
        </section>

        {/* ---------- daily word ---------- */}
        <section className="flex items-start gap-3 rounded-2xl bg-white/80 p-4 shadow-sm ring-1 ring-black/5 dark:bg-white/5 dark:ring-white/10">
          <span className="mt-0.5 text-emerald-500">
            <Glyph name="sparkles" size={20} />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-500 dark:text-slate-400">
              {t("今日の一言")} ・{" "}
              {new Date().toLocaleDateString("ja-JP", { month: "long", day: "numeric" })}
            </h2>
            <p className="mt-1 text-base leading-relaxed">{dailyWordFor()}</p>
          </div>
        </section>

        {/* ---------- おみくじ ---------- */}
        <section className="rounded-2xl bg-white/80 p-4 shadow-sm ring-1 ring-black/5 dark:bg-white/5 dark:ring-white/10">
          <h2 className="text-base font-semibold">{<I18nText jp={"ラッキーおみくじ"} />}</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t("引くたびに結果が変わるおみくじです。出たポイントは累積ポイントに貯まります。レアな特大吉やジャックポットもあります。貯まったポイントは「応援・寄付」アプリで特典と交換できます。")}
          </p>
          <div className="mt-4 flex flex-col items-center gap-3">
            <div
              className={`flex min-h-24 w-full items-center justify-center rounded-xl px-3 py-3 transition-shadow ${
                last ? RARITY_STAGE[last.def.rarity] : RARITY_STAGE.common
              }`}
              aria-live="polite"
            >
              {drawing ? (
                <span className="text-2xl font-bold text-slate-500 dark:text-slate-300">{ticker}</span>
              ) : last ? (
                <span className="flex flex-col items-center gap-1 text-center">
                  <span
                    className={`font-bold ${
                      last.def.rarity === "epic" || last.def.rarity === "legendary"
                        ? "text-3xl"
                        : "text-2xl"
                    } ${RARITY_STYLE[last.def.rarity]}`}
                  >
                    {last.def.fortune} ・ {last.pointsAwarded.toLocaleString()} pt
                  </span>
                  <span
                    className={`rounded-full bg-black/5 px-2 py-0.5 text-xs font-semibold dark:bg-white/10 ${RARITY_STYLE[last.def.rarity]}`}
                  >
                    {t(RARITY_LABEL[last.def.rarity] ?? last.def.rarity)}
                    {last.boosted ? ` ・ ${t("上位確定券")}` : ""}
                  </span>
                  {lastPhrase && (
                    <span className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-200">
                      {lastPhrase}
                    </span>
                  )}
                </span>
              ) : (
                <span className="text-sm text-slate-500 dark:text-slate-300">{t("まだ引いていません")}</span>
              )}
            </div>
            <button
              type="button"
              disabled={drawing}
              onClick={play}
              className={`min-h-[44px] rounded-full bg-amber-500 px-6 py-2.5 text-sm font-bold text-white shadow transition hover:bg-amber-400 active:scale-[0.96] disabled:opacity-40 ${FOCUS_RING}`}
            >
              {drawing ? t("引いています…") : t("おみくじを引く")}
            </button>
            {supporter.omikujiBoosts > 0 && (
              <p className="text-xs font-medium text-sky-600 dark:text-sky-400">
                {t("上位確定券を {n} 枚持っています（次に引くときレア以上確定）", {
                  n: supporter.omikujiBoosts,
                })}
              </p>
            )}
            {last?.boosted && (
              <p className="text-xs font-medium text-sky-600 dark:text-sky-400">
                {t("上位確定券を使いました")}
              </p>
            )}
          </div>
        </section>

        {/* ---------- collection shelf ---------- */}
        <section className="rounded-2xl bg-white/80 p-4 shadow-sm ring-1 ring-black/5 dark:bg-white/5 dark:ring-white/10">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Glyph name="images" size={19} className="text-rose-500" />
            {t("コレクション棚")}
          </h2>

          <h3 className="mt-4 text-sm font-semibold text-slate-600 dark:text-slate-300">
            {<I18nText jp={"限定壁紙コレクション"} />}
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t("広告ゲートのリワードで集まる限定壁紙です。持っているものはここからすぐ設定できます。")}
          </p>
          <div className="mt-3">
            <div className="flex items-baseline justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{t("コレクション進捗")}</span>
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {t("{owned} / {total} 枚", {
                  owned: ownedWallpaperCount,
                  total: EXCLUSIVE_WALLPAPERS.length,
                })}
                {" ・ "}
                {Math.round(
                  (ownedWallpaperCount / EXCLUSIVE_WALLPAPERS.length) * 100,
                )}
                %
              </span>
            </div>
            <div
              className="mt-1 h-2 overflow-hidden rounded-full bg-black/10 dark:bg-white/10"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={EXCLUSIVE_WALLPAPERS.length}
              aria-valuenow={ownedWallpaperCount}
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-rose-400 transition-all"
                style={{
                  width: `${(ownedWallpaperCount / EXCLUSIVE_WALLPAPERS.length) * 100}%`,
                }}
              />
            </div>
          </div>
          <div className="mt-3 flex flex-col gap-3">
            {EXCLUSIVE_WALLPAPERS.map((w) => {
              const owned = isWallpaperUnlocked(supporter, w.id);
              const activeDesktop = settings.wallpaperId === w.id && !settings.wallpaperImage;
              const activeRoom = roomWall?.id === w.id;
              return (
                <div
                  key={w.id}
                  className="overflow-hidden rounded-xl ring-1 ring-black/5 dark:ring-white/10"
                >
                  <div className={`relative h-16 ${w.className} ${owned ? "" : "opacity-40 saturate-0"}`}>
                    {!owned && (
                      <span className="absolute inset-0 flex items-center justify-center gap-1.5 bg-black/50 text-sm font-semibold text-white">
                        <Glyph name="lock-keyhole" size={16} />
                        {t("未解除の限定壁紙")}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 bg-black/[0.04] px-3 py-2 dark:bg-white/5">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {owned ? w.name : t("？？？（未解除）")}
                    </span>
                    {owned ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setRoomWall(w.id)}
                          disabled={activeRoom}
                          className={`min-h-[40px] rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm ring-1 ring-black/10 hover:bg-amber-50 disabled:opacity-50 dark:bg-white/10 dark:text-slate-100 dark:ring-white/15 dark:hover:bg-white/15 ${FOCUS_RING}`}
                        >
                          {activeRoom ? t("部屋の壁に使用中") : t("部屋の壁にする")}
                        </button>
                        <button
                          type="button"
                          onClick={() => updateSettings({ wallpaperId: w.id })}
                          disabled={activeDesktop}
                          className={`min-h-[40px] rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm ring-1 ring-black/10 hover:bg-amber-50 disabled:opacity-50 dark:bg-white/10 dark:text-slate-100 dark:ring-white/15 dark:hover:bg-white/15 ${FOCUS_RING}`}
                        >
                          {activeDesktop ? t("使用中") : t("デスクトップに設定")}
                        </button>
                      </>
                    ) : (
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {t("抽選かポイント交換で手に入ります")}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* point history */}
          <h3 className="mt-6 flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
            <Glyph name="history" size={16} className="text-slate-400" />
            {t("ポイントの履歴")}
          </h3>
          {supporter.history.length > 0 ? (
            <div className="mt-2">
              <ul className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
                {supporter.history
                  .slice(0, showAllHistory ? 30 : 8)
                  .map((h, i) => (
                    <li key={`${h.at}-${i}`} className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 flex-1 truncate">{h.label}</span>
                      {h.points !== 0 && (
                        <span
                          className={`shrink-0 font-semibold tabular-nums ${
                            h.points > 0
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-slate-500 dark:text-slate-400"
                          }`}
                        >
                          {h.points > 0 ? "+" : ""}
                          {h.points.toLocaleString()} pt
                        </span>
                      )}
                      <span className="shrink-0 tabular-nums">{new Date(h.at).toLocaleString("ja-JP")}</span>
                    </li>
                  ))}
              </ul>
              {supporter.history.length > 8 && (
                <button
                  type="button"
                  onClick={() => setShowAllHistory((v) => !v)}
                  className={`mt-2 min-h-[40px] text-xs font-semibold text-sky-600 underline-offset-2 hover:underline dark:text-sky-400 ${FOCUS_RING}`}
                >
                  {showAllHistory
                    ? t("履歴を閉じる")
                    : t("履歴をすべて見る（{n}件）", { n: supporter.history.length })}
                </button>
              )}
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {t("まだ履歴がありません。広告ゲートの通過やおみくじで貯まります。")}
            </p>
          )}

          {/* omikuji log */}
          <h3 className="mt-6 flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
            <Glyph name="ticket" size={16} className="text-slate-400" />
            {t("おみくじの記録")}
          </h3>
          {room.omikujiLog.length > 0 ? (
            <ul className="mt-2 space-y-1.5">
              {room.omikujiLog.slice(0, 10).map((e, i) => (
                <li
                  key={`${e.at}-${i}`}
                  className="rounded-lg bg-black/[0.04] px-3 py-2 dark:bg-white/5"
                >
                  <span className="flex items-baseline justify-between gap-2 text-xs">
                    <span className={`font-bold ${RARITY_STYLE[e.rarity] ?? ""}`}>
                      {e.fortune}
                      <span className="ml-1.5 font-semibold">
                        {t(RARITY_LABEL[e.rarity] ?? e.rarity)}
                      </span>
                      {e.boosted && (
                        <span className="ml-1.5 font-semibold text-sky-600 dark:text-sky-400">
                          {t("上位確定券")}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                      +{e.points.toLocaleString()} pt
                    </span>
                    <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">
                      {new Date(e.at).toLocaleString("ja-JP")}
                    </span>
                  </span>
                  {e.phrase && (
                    <span className="mt-0.5 block text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {e.phrase}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {t("まだ記録がありません。おみくじを引くと、ここに残ります。")}
            </p>
          )}
        </section>

        {/* ---------- exchange guide ---------- */}
        <section className="rounded-2xl bg-white/80 p-4 shadow-sm ring-1 ring-black/5 dark:bg-white/5 dark:ring-white/10">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Glyph name="hand-coins" size={19} className="text-amber-500" />
            {t("ポイント交換所")}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t("貯まったポイントは「応援・寄付」アプリで、Pro 24時間パスや限定壁紙などと交換できます。")}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span className="text-sm">
              {t("使えるポイント")}{" "}
              <strong className="text-lg tabular-nums">{balance.toLocaleString()} pt</strong>
            </span>
            <button
              type="button"
              onClick={openSupportApp}
              className={`ml-auto min-h-[44px] rounded-full bg-amber-500 px-5 py-2.5 text-sm font-bold text-white shadow transition hover:bg-amber-400 active:scale-[0.96] ${FOCUS_RING}`}
            >
              {t("応援・寄付アプリで交換する")}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
