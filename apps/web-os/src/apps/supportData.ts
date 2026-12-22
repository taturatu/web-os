/**
 * Support (開発を応援する) — data slots (Wave 2.6, 2026-12-13).
 *
 * Every value here is a SLOT: the owner fills in `code` / `url` /
 * `address` when a real referral code, gift page or wallet address
 * has been decided. Until then the fields stay undefined and the
 * Support app renders a "準備中" (coming soon) placeholder — no
 * placeholder codes, addresses or URLs are ever invented here.
 *
 * Policy (owner, 2026-12-12): support is purely voluntary. Nothing
 * in this file may be wired to Pro (rx) or any other entitlement —
 * supporting the project must never unlock or gate anything.
 *
 * One owner-decided exception (2026-12-13): the page also links
 * the AD GATE (lib/rx AD_GATE_TIERS). Passing the locker is
 * rewarded by the relay/rx path itself (a 24 h pass plus surprise
 * rewards from lib/supporterRewards) — the referral codes, crypto
 * tips, PayPay transfers and gifts on this page stay exactly what
 * they were: voluntary support with nothing attached.
 */

export interface ReferralOffer {
  id: string;
  /** Service / campaign name. Undefined while the slot is unfilled. */
  name?: string;
  /** Short pitch shown on the card. */
  description?: string;
  /** Referral / invite code the user can copy. */
  code?: string;
  /** Sign-up page for the offer. */
  url?: string;
}

export interface CryptoTipSlot {
  id: string;
  currency: string;
  network?: string;
  /** Wallet address. Undefined while the slot is unfilled. */
  address?: string;
}

export interface GiftChannel {
  id: string;
  label: string;
  description?: string;
  /** Destination page (wishlist etc.). Undefined while unfilled. */
  url?: string;
}

/** ポイ活紹介コード・おすすめ案件の差し込み枠（未確定＝準備中表示）。 */
export const REFERRAL_OFFERS: ReferralOffer[] = [
  {
    id: "referral-1",
    name: "Playout",
    description:
      "ゲームを遊んだり広告を見たりしてコインを貯めるポイ活アプリ。友達招待欄に紹介コードを入力して始めると特典があります。",
    code: "YOUR-REFERRAL-CODE",
    url: "https://example.com/your-invite-link",
  },
  { id: "referral-2" },
  { id: "referral-3" },
];

/**
 * 暗号資産の投げ銭枠。BTC は未確定（準備中）。
 * ETH / USDT は本人の EVM アドレス（2026-12-13 本人提示）。USDT は
 * 同じアドレスで ERC20 として受け取る。SOL は本人の Solana
 * アドレス（2026-12-13 本人確定）。
 */
export const CRYPTO_TIPS: CryptoTipSlot[] = [
  { id: "tip-btc", currency: "Bitcoin (BTC)", network: "Bitcoin" },
  {
    id: "tip-eth",
    currency: "Ethereum (ETH)",
    network: "Ethereum",
    address: "YOUR_EVM_ADDRESS",
  },
  {
    id: "tip-usdt",
    currency: "Tether (USDT)",
    network: "Ethereum (ERC20)",
    address: "YOUR_EVM_ADDRESS",
  },
  {
    id: "tip-sol",
    currency: "Solana (SOL)",
    network: "Solana",
    address: "YOUR_SOL_ADDRESS",
  },
];

/** 差し入れ窓口の枠（ほしいものリスト等）。URL は未確定。 */
export const GIFT_CHANNELS: GiftChannel[] = [
  { id: "gift-wishlist", label: "Amazon ほしいものリスト" },
  { id: "gift-card", label: "ギフト券での差し入れ" },
];

/**
 * PayPay 送金の宛先（2026-12-13 本人提示）。あくまで任意の寄付・
 * 応援であり、Pro 等の対価とは紐づけない。PayPay アプリで ID を
 * 検索して送る形のため、ここに置くのは ID のみ（送金用 URL や
 * QR の形式は推測で作らない）。
 */
export const PAYPAY_ID = "YOUR_PAYPAY_ID";
