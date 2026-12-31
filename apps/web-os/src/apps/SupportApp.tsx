import { useEffect, useRef, useState } from "react";
import qrcode from "qrcode-generator";

import { t } from "../lib/i18n";
import "./i18n/SupportApp";
import { CRYPTO_TIPS, GIFT_CHANNELS, PAYPAY_ID, REFERRAL_OFFERS, type CryptoTipSlot } from "./supportData";
import { getLocalPassExp, grantLocalPass, RX_CHANGED_EVENT, visibleAdGateTiers, type AdGateTier } from "../lib/rx";
import {
  AdGateIntroModal,
  hasSeenAdGateIntro,
  openAdGate,
} from "../components/AdGateIntroModal";
import {
  APP_UNLOCK_EXCHANGE_COST,
  isSupporterAppUnlocked,
  isWallpaperUnlocked,
  OMIKUJI_BOOST_COST,
  PRO_PASS_EXCHANGE_COST,
  redeemExchange,
  supporterBalance,
  useSupporterState,
  wallpaperExchangeCost,
} from "../lib/supporterRewards";
import { useDevMode } from "../lib/devMode";
import { EXCLUSIVE_WALLPAPERS } from "../lib/settings";
import { I18nText } from "../components/I18nText";
import { trackAdGateOpen, trackSupportView } from "../lib/activityAnalytics";
import FriendShareCard from "../components/FriendShareCard";
import { takeSupportSection } from "../lib/supportIntent";
import "../lib/i18n/quickDock";

/**
 * Support the developer (開発を応援する) — Wave 2.6 (2026-12-13).
 *
 * A purely voluntary support page: point-site referral codes, crypto
 * tip addresses, a PayPay ID and gift channels, all rendered from
 * the slots in supportData.ts. Unfilled slots show 準備中 — nothing
 * is invented. Those routes are NEVER tied to Pro (rx) or any
 * entitlement (owner policy, 2026-12-12); this app is free and
 * ungated like the other system apps.
 *
 * The one owner-decided exception (2026-12-13): the page also
 * carries a "広告を見て支援" section with a tier picker over the
 * ad lockers (lib/rx AD_GATE_TIERS, hidden while no tier has a
 * URL). The 24 h pass and surprise rewards for passing a locker
 * are issued by the relay/rx path, not by this page — see
 * supportData.ts.
 *
 * Second owner-decided addition (2026-12-14): the サポーター
 * ポイント section gained a ポイント交換 (point exchange).
 * Points earned from ad passes and the room's おみくじ are
 * spendable here on device-local goods — direct wallpaper / app
 * unlocks, おみくじ upper-tier tickets, and a Pro 24 h LOCAL
 * pass (lib/rx grantLocalPass; an unsigned device-local expiry,
 * NOT the relay-signed entitlement, and relay-side token checks
 * are unaffected). Redemptions run through
 * lib/supporterRewards redeemExchange (balance-checked, single
 * write). Donations themselves still buy nothing.
 */

function useCopied(): [string | null, (key: string, text: string) => void] {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const copy = (key: string, text: string) => {
    try {
      void navigator.clipboard?.writeText(text);
    } catch {
      /* clipboard unavailable — the value stays visible to copy by hand */
    }
    setCopiedKey(key);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopiedKey(null), 1600);
  };
  return [copiedKey, copy];
}

function TipQr({ slot }: { slot: CryptoTipSlot }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !slot.address) return;
    try {
      const qr = qrcode(0, "M");
      qr.addData(slot.address);
      qr.make();
      const count = qr.getModuleCount();
      const quiet = 2;
      const scale = Math.max(2, Math.floor(160 / (count + quiet * 2)));
      const px = (count + quiet * 2) * scale;
      canvas.width = px;
      canvas.height = px;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, px, px);
      ctx.fillStyle = "#111827";
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
          }
        }
      }
    } catch {
      /* over-long address etc. — the text address remains shown */
    }
  }, [slot.address]);
  if (!slot.address) return null;
  return <canvas ref={ref} className="rounded bg-white p-1" aria-label={`${slot.currency} QR`} />;
}

const cardCls =
  "rounded-xl border border-black/10 bg-white/70 p-4 shadow-sm dark:border-white/10 dark:bg-white/5";
const soonCls =
  "inline-block rounded-full bg-black/5 px-2.5 py-0.5 text-xs font-medium text-slate-500 dark:bg-white/10 dark:text-slate-300";
const exchangeRowCls =
  "flex items-center justify-between gap-3 rounded-xl bg-white/40 px-3 py-2 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-slate-700";
const exchangeBtnCls =
  "shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-bold text-white shadow transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40";

/** Per-tier reward-boost label shown in the tier picker: the
 *  higher the ad tier's price, the better the thank-you draw's
 *  rare-or-better odds (lib/supporterRewards TIER_BOOSTS). */
const TIER_BOOST_LABEL: Record<string, string> = {
  safe: "お礼のレア率：通常",
  gaming: "お礼のレア率：アップ",
  profit: "お礼のレア率：大きくアップ",
  max: "お礼のレア率：最大（ほぼ確実にレア以上）",
};

export default function SupportApp() {
  const supporter = useSupporterState();
  // Developer mode counts as fully unlocked for the supporter
  // goods below (lib/supporterRewards bypass, 2026-12-15): the
  // exchange rows read as already-owned so no points are spent
  // on things the device can already use.
  useDevMode();
  const appUnlockedEff = isSupporterAppUnlocked(supporter);
  const balance = supporterBalance(supporter);
  const [copiedKey, copy] = useCopied();
  // 「🎁 広告で特典」 (QuickDock) opens this app for the ad-gate
  // section: scroll to it on mount instead of leaving the user at
  // the top (「友だちに送る」) of the page (2026-12-30 QA).
  const adSectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (takeSupportSection() !== "adgate") return;
    const id = window.setTimeout(() => {
      // M-2 (2026-12-31 handson): scrollIntoView() also scrolls the
      // WCAG "scrollable ancestors" chain up to the window, which slid
      // the whole window up ~76px and pushed its title bar (close
      // button) off-screen. Scroll only this app's own scroll box.
      const el = adSectionRef.current;
      const box = el?.closest<HTMLElement>(".overflow-y-auto") ?? null;
      if (!el || !box) return;
      const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      box.scrollTo({ top: Math.max(0, top), behavior: "auto" });
    }, 120);
    return () => window.clearTimeout(id);
  }, []);
  const adTiers = visibleAdGateTiers();
  const [adTierId, setAdTierId] = useState<string>(() => adTiers[0]?.id ?? "");
  const adTier = adTiers.find((tier) => tier.id === adTierId) ?? adTiers[0];
  // First-time ad-gate interrupt (2026-12-15): the tier whose
  // intro modal is currently open, if any.
  const [introTier, setIntroTier] = useState<AdGateTier | null>(null);
  const copyLabel = (key: string) => (copiedKey === key ? t("コピーしました") : t("コピー"));
  const [exchangeMsg, setExchangeMsg] = useState<string | null>(null);
  const [localPassExp, setLocalPassExp] = useState<number>(() => getLocalPassExp());
  useEffect(() => {
    trackSupportView();
    const fn = () => setLocalPassExp(getLocalPassExp());
    window.addEventListener(RX_CHANGED_EVENT, fn);
    return () => window.removeEventListener(RX_CHANGED_EVENT, fn);
  }, []);
  const redeem = (itemId: string) => {
    const res = redeemExchange(itemId);
    if (!res.ok) {
      setExchangeMsg(
        res.reason === "insufficient"
          ? t("ポイントが足りません")
          : res.reason === "owned"
            ? t("すでに持っています")
            : t("交換できませんでした"),
      );
      return;
    }
    if (res.grantProPass) setLocalPassExp(grantLocalPass(24));
    setExchangeMsg(`${t("交換しました")}：${res.label ?? ""}`);
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <div className="mx-auto flex max-w-2xl flex-col gap-6 p-5">
        <header>
          <h1 className="text-xl font-bold">{<I18nText jp={"応援・寄付"} />}</h1>
          <p className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-200">
            {t("広告でポイント・抽選チャンス（3回ごとに上位賞確定）")}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t("Web OS は個人開発で運営しています。応援はすべて任意で、紹介コードや投げ銭・送金で使える機能が変わることはありません。")}
          </p>
        </header>

        {/* 友だちに送る (2026-12-30): the share link sits first — one tap to
            copy / LINE / X / native share, with the invite-link wallpaper
            perk explained right there. */}
        <section className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">{t("友だちに送る")}</h2>
          <div className={cardCls}>
            <FriendShareCard />
          </div>
        </section>

        {adTier && (
          <section ref={adSectionRef} id="support-adgate" className="flex flex-col gap-3">
            <h2 className="text-base font-semibold">{t("広告でおトクに解放")}</h2>
            <div className={cardCls}>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {t("広告ゲートを通過したお礼に、サポーターポイントとおみくじの抽選チャンスがもらえます（3回に1回は上位賞以上が確定）。限定壁紙や隠しアプリ「サポーターの小部屋」が当たることもあります。Pro の有効化には、広告ゲートに加えて Scratch タスクの達成も必要です。")}
              </p>
              <div className="mt-3 flex flex-col gap-2" role="radiogroup" aria-label={t("広告ゲートを開く")}>
                {adTiers.map((tier) => {
                  const selected = tier.id === adTier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setAdTierId(tier.id)}
                      className={`rounded-xl px-3 py-2 text-left ring-1 transition ${
                        selected
                          ? "bg-emerald-50 ring-emerald-500 dark:bg-emerald-500/10"
                          : "bg-white/40 ring-slate-200 hover:ring-slate-300 dark:bg-white/5 dark:ring-slate-700"
                      }`}
                    >
                      <span className="flex items-center gap-2 text-sm font-semibold">
                        <span
                          aria-hidden
                          className={`inline-block h-2.5 w-2.5 rounded-full ring-2 ${
                            selected ? "bg-emerald-500 ring-emerald-500" : "bg-transparent ring-slate-300 dark:ring-slate-600"
                          }`}
                        />
                        {t(tier.name)}
                      </span>
                      <span className="mt-0.5 block pl-[18px] text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {t(tier.description)}
                      </span>
                      <span className="mt-0.5 block pl-[18px] text-xs font-medium text-sky-600 dark:text-sky-400">
                        {t(TIER_BOOST_LABEL[tier.id] ?? TIER_BOOST_LABEL.safe)}
                      </span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (hasSeenAdGateIntro()) {
                    openAdGate(adTier);
                  } else {
                    trackAdGateOpen(adTier.id);
                    setIntroTier(adTier);
                  }
                }}
                className="mt-3 inline-block min-h-10 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500"
              >
                {t("広告ゲートを開く")}
              </button>
              {/* 2026-12-30: short reassurance right under the button. */}
              <p className="mt-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                {t("無料・登録なし・すぐ戻る")}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {t("単価の高い広告ほど、お礼のサプライズでレア以上が出やすくなります。いちばん高いティアでは、ほぼ確実にレア以上です。")}
              </p>
              {adTier.caution && (
                <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-700 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30">
                  {t("タスクにはスピンなどのミニゲームが含まれます。スピン等が終わったあと、怪しく見えるサイトへ移動することがありますが、安全な広告ページです。移動したら、すぐに Web OS に戻ってきてください。通常の動画広告は安全です。")}
                </p>
              )}

        <section className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">{t("サポーターポイント")}</h2>
          <div className={cardCls}>
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {t("使えるポイント")}
                <span className="ml-2 text-xl font-extrabold text-amber-600 dark:text-amber-400">
                  {balance.toLocaleString()} pt
                </span>
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("累積 {score} pt（使用済み {spent} pt）", {
                  score: supporter.score.toLocaleString(),
                  spent: supporter.spent.toLocaleString(),
                })}
                {" ・ "}
                {t("広告ゲート通過 {n} 回", { n: supporter.passes })}
                {" ・ "}
                {t("限定壁紙 {owned} / {total} 枚", {
                  owned: EXCLUSIVE_WALLPAPERS.filter((w) =>
                    isWallpaperUnlocked(supporter, w.id),
                  ).length,
                  total: EXCLUSIVE_WALLPAPERS.length,
                })}
                {appUnlockedEff
                  ? ` ・ ${t("隠しアプリ解除済み")}`
                  : ""}
              </p>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {t("ポイントは、広告ゲートを通過したお礼に貯まります。下の「ポイント交換」で、限定壁紙や隠しアプリの直接アンロック、Pro 24時間パス、おみくじの上位確定券と交換できます。通過のたびの抽選でも限定壁紙や隠しアプリ「サポーターの小部屋」が当たり、3回ごとに上位賞が確定します。当たった壁紙は設定の壁紙一覧から、小部屋はデスクトップのアイコンから使えます。お金に換えたり買い物に使ったりするものではありません。")}
            </p>
            {supporter.history.length > 0 && (
              <ul className="mt-3 space-y-1 border-t border-black/5 pt-3 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
                {supporter.history.slice(0, 5).map((h, i) => (
                  <li key={`${h.at}-${i}`} className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 flex-1 truncate">{h.label}</span>
                    {h.points !== 0 && (
                      <span
                        className={`shrink-0 font-semibold ${
                          h.points > 0
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {h.points > 0 ? "+" : ""}
                        {h.points.toLocaleString()} pt
                      </span>
                    )}
                    <span className="shrink-0">
                      {new Date(h.at).toLocaleString("ja-JP")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">{t("ポイント交換")}</h2>
          <div className={cardCls}>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {t("貯まったポイントは、この端末の中で使える特典と交換できます。交換は取り消せません。")}
            </p>
            {exchangeMsg && (
              <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30">
                {exchangeMsg}
              </p>
            )}
            <ul className="mt-3 flex flex-col gap-2">
              <li className={exchangeRowCls}>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{<I18nText jp={"Pro 24時間パス"} />}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {t("この端末で24時間、Pro の特典（視聴上限の解除など）が使えるローカルパスです。交換するたびに期限が24時間延びます。")}
                  </p>
                  {localPassExp > Date.now() && (
                    <p className="mt-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      {t("ローカルパスの有効期限：{date}", {
                        date: new Date(localPassExp).toLocaleString("ja-JP"),
                      })}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={balance < PRO_PASS_EXCHANGE_COST}
                  onClick={() => redeem("propass")}
                  className={exchangeBtnCls}
                >
                  {t("{cost} pt で交換", { cost: PRO_PASS_EXCHANGE_COST.toLocaleString() })}
                </button>
              </li>
              {!appUnlockedEff && (
                <li className={exchangeRowCls}>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{<I18nText jp={"隠しアプリ「サポーターの小部屋」"} />}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {t("抽選を待たずに、小部屋を直接アンロックします。")}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={balance < APP_UNLOCK_EXCHANGE_COST}
                    onClick={() => redeem("supporterapp")}
                    className={exchangeBtnCls}
                  >
                    {t("{cost} pt で交換", { cost: APP_UNLOCK_EXCHANGE_COST.toLocaleString() })}
                  </button>
                </li>
              )}
              <li className={exchangeRowCls}>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{<I18nText jp={"おみくじ上位確定券"} />}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {t("サポーターの小部屋のおみくじが、次に引くときにレア以上確定になります。")}
                    {supporter.omikujiBoosts > 0 &&
                      ` ${t("所持：{n} 枚", { n: supporter.omikujiBoosts })}`}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={balance < OMIKUJI_BOOST_COST}
                  onClick={() => redeem("omikuji-boost")}
                  className={exchangeBtnCls}
                >
                  {t("{cost} pt で交換", { cost: OMIKUJI_BOOST_COST.toLocaleString() })}
                </button>
              </li>
              {EXCLUSIVE_WALLPAPERS.map((w) => {
                const owned = isWallpaperUnlocked(supporter, w.id);
                const cost = wallpaperExchangeCost(w.id);
                return (
                  <li key={w.id} className={exchangeRowCls}>
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={`h-9 w-12 shrink-0 rounded-md ring-1 ring-black/10 ${w.className}`} aria-hidden />
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                          {t("限定壁紙「{name}」", { name: w.name.replace("（限定）", "") })}
                          {!owned && (
                            <span className="rounded-full bg-amber-400/90 px-1.5 py-[1px] text-[10px] font-bold text-amber-950">
                              🔒 {t("広告で無料解放")}
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                          {owned
                            ? t("解除済みです。設定の壁紙一覧や小部屋から使えます。")
                            : t("抽選を待たずに、この壁紙を直接アンロックします。")}
                        </p>
                      </div>
                    </div>
                    {owned ? (
                      <span className={soonCls}>{t("解除済み")}</span>
                    ) : (
                      <button
                        type="button"
                        disabled={cost === null || balance < (cost ?? 0)}
                        onClick={() => redeem(`wallpaper:${w.id}`)}
                        className={exchangeBtnCls}
                      >
                        {t("{cost} pt で交換", { cost: (cost ?? 0).toLocaleString() })}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">{t("お金をかけずに応援する")}</h2>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t("開発者が参加しているポイントサービスの紹介コードやおすすめ案件です。登録・利用は任意で、紹介を受けたことによる特典の付与はありません。")}
          </p>
          {REFERRAL_OFFERS.every((o) => !o.code && !o.url && !o.name) ? (
            <div className={cardCls}>
              <span className={soonCls}>{t("準備中")}</span>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                {t("紹介コードや案件は現在準備中です。決まり次第ここに掲載します。")}
              </p>
            </div>
          ) : (
            REFERRAL_OFFERS.map((offer) => (
              <div key={offer.id} className={cardCls}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{offer.name ?? t("準備中")}</span>
                  {!offer.name && <span className={soonCls}>{t("準備中")}</span>}
                </div>
                {offer.description && (
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{offer.description}</p>
                )}
                {offer.code && (
                  <div className="mt-3 flex items-center gap-2">
                    <span className="text-xs text-slate-500 dark:text-slate-400">{t("紹介コード")}</span>
                    <code className="rounded bg-black/5 px-2 py-1 font-mono text-sm dark:bg-white/10">{offer.code}</code>
                    <button
                      type="button"
                      onClick={() => copy(`ref-${offer.id}`, offer.code!)}
                      className="rounded-lg bg-pink-500 px-3 py-1 text-sm font-medium text-white hover:bg-pink-600"
                    >
                      {copyLabel(`ref-${offer.id}`)}
                    </button>
                  </div>
                )}
                {offer.url && (
                  <a
                    href={offer.url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 inline-block rounded-lg border border-pink-500 px-3 py-1 text-sm font-medium text-pink-600 hover:bg-pink-50 dark:text-pink-300 dark:hover:bg-white/5"
                  >
                    {t("登録ページを開く")}
                  </a>
                )}
              </div>
            ))
          )}
        </section>

            </div>
          </section>
        )}

        <section className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">{t("暗号資産で投げ銭")}</h2>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t("ウォレットアドレス宛てに直接送れる投げ銭窓口です。送金は任意で、返金はできません。アドレスをよく確認してから送ってください。")}
          </p>
          {CRYPTO_TIPS.map((slot) => (
            <div key={slot.id} className={cardCls}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">
                  {slot.currency}
                  {slot.network && (
                    <span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">{slot.network}</span>
                  )}
                </span>
                {!slot.address && <span className={soonCls}>{t("準備中")}</span>}
              </div>
              {slot.address ? (
                <div className="mt-3 flex flex-wrap items-start gap-3">
                  <TipQr slot={slot} />
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <code className="break-all rounded bg-black/5 px-2 py-1 font-mono text-xs dark:bg-white/10">
                      {slot.address}
                    </code>
                    <button
                      type="button"
                      onClick={() => copy(`tip-${slot.id}`, slot.address!)}
                      className="self-start rounded-lg bg-pink-500 px-3 py-1 text-sm font-medium text-white hover:bg-pink-600"
                    >
                      {copyLabel(`tip-${slot.id}`)}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{t("投げ銭アドレスは現在準備中です。")}</p>
              )}
            </div>
          ))}
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">{t("PayPayで送金")}</h2>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t("PayPay アプリで下の ID を検索して送金できます。寄付・応援のための窓口で、送金の見返りはありません。")}
          </p>
          <div className={cardCls}>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("PayPay ID")}</span>
              <code className="rounded bg-black/5 px-2 py-1 font-mono text-sm dark:bg-white/10">{PAYPAY_ID}</code>
              <button
                type="button"
                onClick={() => copy("paypay", PAYPAY_ID)}
                className="rounded-lg bg-pink-500 px-3 py-1 text-sm font-medium text-white hover:bg-pink-600"
              >
                {copyLabel("paypay")}
              </button>
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">{t("差し入れ窓口")}</h2>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t("ほしいものリストやギフト券などの差し入れ窓口です。差し入れは任意で、見返りはありません。")}
          </p>
          {GIFT_CHANNELS.map((ch) => (
            <div key={ch.id} className={cardCls}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{ch.label}</span>
                {!ch.url && <span className={soonCls}>{t("準備中")}</span>}
              </div>
              {ch.description && (
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{ch.description}</p>
              )}
              {ch.url ? (
                <a
                  href={ch.url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-block rounded-lg border border-pink-500 px-3 py-1 text-sm font-medium text-pink-600 hover:bg-pink-50 dark:text-pink-300 dark:hover:bg-white/5"
                >
                  {t("窓口を開く")}
                </a>
              ) : (
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{t("差し入れ窓口は現在準備中です。")}</p>
              )}
            </div>
          ))}
        </section>

        <footer className="pb-2 text-center text-sm text-slate-500 dark:text-slate-400">
          {t("応援ありがとうございます。いただいた支援はサーバー代などの運営費に使います。")}
        </footer>
      </div>
      {introTier && (
        <AdGateIntroModal tier={introTier} onClose={() => setIntroTier(null)} />
      )}
    </div>
  );
}
