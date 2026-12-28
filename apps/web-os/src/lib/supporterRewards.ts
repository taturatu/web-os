import { useEffect, useState } from "react";
import { rawGetItem, rawSetItem, rawRemoveItem } from "./users";
import { EXCLUSIVE_WALLPAPERS, SHARE_WALLPAPERS, WALLPAPERS, type WallpaperPreset } from "./settings";
import { useShareReward } from "./shareRewards";
import { installApp } from "./installedApps";
import { isDevMode, useDevMode } from "./devMode";

/**
 * Supporter rewards for the ad gate (2026-12-13, owner decisions).
 *
 * Passing the ad locker lands the visitor on the relay's
 * /rx/adgate, which redirects back with a 24 h rx token in
 * ?rxpass=. lib/rx verifies and stores that token, then calls
 * recordAdGatePass() here. Each pass draws ONE reward from the
 * 30-entry table below (weighted; every 3rd pass is guaranteed
 * an upper-tier — rare or better — reward):
 *
 *   - 23 point patterns (おみくじ fortunes, 10 pt … 5,000 pt
 *     jackpot) added to the cumulative supporter score;
 *   - 6 exclusive wallpapers (lib/settings EXCLUSIVE_WALLPAPERS),
 *     unlocked permanently on this device;
 *   - 1 hidden app (サポーターの小部屋, id "supporterroom"),
 *     installed permanently on this device.
 *
 * A draw that lands on an already-owned wallpaper / the already
 * unlocked app converts to bonus points by rarity, so every pass
 * still pays out. Unlocks are GIFTS: they persist after the 24 h
 * pass expires. Everything is device-local (raw "webos.sys." key,
 * the same level as the rx token itself).
 *
 * Two 2026-12-14 additions: the draw is boosted by the ad tier
 * the pass came through (higher ad price tier → dramatically
 * better rare-or-better odds; see TIER_BOOSTS), and the points
 * are spendable in the Support app's exchange (see
 * redeemExchange) — direct wallpaper / app unlocks, おみくじ
 * upper-tier tickets and a Pro 24 h local pass.
 *
 * The hidden app's own mini-game (おみくじ) draws from the 23
 * point patterns of this same table, so its score varies on
 * every play and feeds the same cumulative score.
 */

export const SUPPORTER_APP_ID = "supporterroom";
export const SUPPORTER_CHANGED_EVENT = "webos-supporter-changed";
export const SUPPORTER_SURPRISE_EVENT = "webos-supporter-surprise";

const STATE_KEY = "webos.sys.supporter.v1";
const SURPRISE_KEY = "webos.sys.supporter.surprise.v1";

export type RewardRarity = "common" | "rare" | "epic" | "legendary";

export interface RewardDef {
  id: string;
  type: "points" | "wallpaper" | "app";
  rarity: RewardRarity;
  weight: number;
  /** Points entries: the amount awarded. */
  points?: number;
  /** Points entries: the おみくじ fortune label. */
  fortune?: string;
  /** Wallpaper entries: EXCLUSIVE_WALLPAPERS id. */
  wallpaperId?: string;
}

export const REWARDS: RewardDef[] = [
  // ---- points (23 patterns) ----
  { id: "p10", type: "points", rarity: "common", weight: 100, points: 10, fortune: "末吉" },
  { id: "p15", type: "points", rarity: "common", weight: 95, points: 15, fortune: "小吉" },
  { id: "p20", type: "points", rarity: "common", weight: 90, points: 20, fortune: "末吉" },
  { id: "p25", type: "points", rarity: "common", weight: 85, points: 25, fortune: "小吉" },
  { id: "p30", type: "points", rarity: "common", weight: 80, points: 30, fortune: "中吉" },
  { id: "p35", type: "points", rarity: "common", weight: 75, points: 35, fortune: "小吉" },
  { id: "p40", type: "points", rarity: "common", weight: 70, points: 40, fortune: "中吉" },
  { id: "p45", type: "points", rarity: "common", weight: 65, points: 45, fortune: "末吉" },
  { id: "p50", type: "points", rarity: "common", weight: 60, points: 50, fortune: "中吉" },
  { id: "p60", type: "points", rarity: "common", weight: 55, points: 60, fortune: "小吉" },
  { id: "p80", type: "points", rarity: "common", weight: 50, points: 80, fortune: "中吉" },
  { id: "p100", type: "points", rarity: "common", weight: 45, points: 100, fortune: "吉" },
  { id: "p120", type: "points", rarity: "rare", weight: 30, points: 120, fortune: "吉" },
  { id: "p150", type: "points", rarity: "rare", weight: 26, points: 150, fortune: "吉" },
  { id: "p200", type: "points", rarity: "rare", weight: 22, points: 200, fortune: "大吉" },
  { id: "p250", type: "points", rarity: "rare", weight: 18, points: 250, fortune: "大吉" },
  { id: "p300", type: "points", rarity: "rare", weight: 14, points: 300, fortune: "大吉" },
  { id: "p400", type: "points", rarity: "epic", weight: 9, points: 400, fortune: "大吉" },
  { id: "p500", type: "points", rarity: "epic", weight: 7, points: 500, fortune: "大吉" },
  { id: "p777", type: "points", rarity: "epic", weight: 5, points: 777, fortune: "ラッキー7" },
  { id: "p1000", type: "points", rarity: "epic", weight: 3, points: 1000, fortune: "特大吉" },
  { id: "p2500", type: "points", rarity: "legendary", weight: 2, points: 2500, fortune: "超大吉" },
  { id: "p5000", type: "points", rarity: "legendary", weight: 1, points: 5000, fortune: "ジャックポット" },
  // ---- exclusive wallpapers (6) ----
  { id: "wp-sakuranight", type: "wallpaper", rarity: "rare", weight: 16, wallpaperId: "x-sakuranight" },
  { id: "wp-aurora", type: "wallpaper", rarity: "rare", weight: 14, wallpaperId: "x-aurora" },
  { id: "wp-goldenhour", type: "wallpaper", rarity: "rare", weight: 12, wallpaperId: "x-goldenhour" },
  { id: "wp-deepspace", type: "wallpaper", rarity: "epic", weight: 6, wallpaperId: "x-deepspace" },
  { id: "wp-prism", type: "wallpaper", rarity: "epic", weight: 5, wallpaperId: "x-prism" },
  { id: "wp-phantom", type: "wallpaper", rarity: "legendary", weight: 1, wallpaperId: "x-phantom" },
  // ---- hidden app (1) ----
  { id: "app-supporterroom", type: "app", rarity: "epic", weight: 4 },
];

/** Bonus points when a draw lands on something already owned. */
const DUPLICATE_BONUS: Record<RewardRarity, number> = {
  common: 100,
  rare: 200,
  epic: 400,
  legendary: 1000,
};

export interface SupporterHistoryEntry {
  at: number;
  label: string;
  points: number;
}

export interface SupporterState {
  /** Ad-gate passes received on this device (drives the
   *  every-3rd-pass upper-tier guarantee). */
  passes: number;
  /** Cumulative supporter points EARNED (passes + the room's
   *  おみくじ). Never decreases; spending is tracked separately
   *  in `spent`, and the spendable balance is score - spent. */
  score: number;
  /** Cumulative points spent in the point exchange
   *  (redeemExchange). The balance can never go negative:
   *  redemptions check the balance before deducting. */
  spent: number;
  /** Held おみくじ upper-tier tickets (bought in the exchange):
   *  each one makes the next room おみくじ draw rare-or-better. */
  omikujiBoosts: number;
  /** Unlocked EXCLUSIVE_WALLPAPERS ids. */
  wallpapers: string[];
  appUnlocked: boolean;
  history: SupporterHistoryEntry[];
}

const EMPTY_STATE: SupporterState = {
  passes: 0,
  score: 0,
  spent: 0,
  omikujiBoosts: 0,
  wallpapers: [],
  appUnlocked: false,
  history: [],
};

/** Spendable point balance (earned minus spent, floored at 0). */
export function supporterBalance(state: SupporterState): number {
  return Math.max(0, state.score - state.spent);
}

export function loadSupporterState(): SupporterState {
  try {
    const raw = rawGetItem(STATE_KEY);
    if (!raw) return { ...EMPTY_STATE };
    const p = JSON.parse(raw) as Partial<SupporterState>;
    return {
      passes: typeof p.passes === "number" && p.passes > 0 ? Math.floor(p.passes) : 0,
      score: typeof p.score === "number" && p.score > 0 ? Math.floor(p.score) : 0,
      spent: typeof p.spent === "number" && p.spent > 0 ? Math.floor(p.spent) : 0,
      omikujiBoosts:
        typeof p.omikujiBoosts === "number" && p.omikujiBoosts > 0
          ? Math.floor(p.omikujiBoosts)
          : 0,
      wallpapers: Array.isArray(p.wallpapers)
        ? p.wallpapers.filter((x): x is string => typeof x === "string")
        : [],
      appUnlocked: p.appUnlocked === true,
      history: Array.isArray(p.history)
        ? p.history.filter(
            (h): h is SupporterHistoryEntry =>
              !!h && typeof h.at === "number" && typeof h.label === "string",
          )
        : [],
    };
  } catch {
    return { ...EMPTY_STATE };
  }
}

function saveSupporterState(s: SupporterState): void {
  try {
    rawSetItem(STATE_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable — the in-memory result still applies */
  }
  try {
    window.dispatchEvent(new CustomEvent(SUPPORTER_CHANGED_EVENT));
  } catch {
    /* non-browser context */
  }
}

export function rewardLabel(def: RewardDef): string {
  if (def.type === "points") return `${def.fortune ?? ""} ${def.points ?? 0}ポイント`;
  if (def.type === "wallpaper") {
    const wp = EXCLUSIVE_WALLPAPERS.find((w) => w.id === def.wallpaperId);
    return `限定壁紙「${wp ? wp.name.replace("（限定）", "") : def.wallpaperId}」`;
  }
  return "隠しアプリ「サポーターの小部屋」";
}

export interface AppliedReward {
  def: RewardDef;
  /** Points actually added to the score by this reward. */
  pointsAwarded: number;
  /** True when an already-owned unlock converted to bonus points. */
  converted: boolean;
  label: string;
  /** True when this pass was an every-3rd guaranteed upper draw. */
  guaranteed: boolean;
  /** True when a rarity boost shaped this draw (ad tier boost on
   *  a pass, or an upper-tier ticket on the room's おみくじ). */
  boosted?: boolean;
  /** Ad-gate tier this pass came through, when one was noted. */
  tierId?: string;
}

function drawFrom(
  pool: RewardDef[],
  weightOf: (r: RewardDef) => number = (r) => r.weight,
): RewardDef {
  const total = pool.reduce((sum, r) => sum + weightOf(r), 0);
  let roll = Math.random() * total;
  for (const r of pool) {
    roll -= weightOf(r);
    if (roll <= 0) return r;
  }
  return pool[pool.length - 1];
}

/* ---------------- ad-tier rarity boost (2026-12-14) ---------------- */

/**
 * The ad-gate tiers are effectively ad price tiers, and the
 * owner wants the difference FELT in the reward draw ("高ければ
 * 高いほど"): the higher the tier a pass came through, the
 * stronger the rare-or-better boost. Base rare+ rate is ~18%.
 *
 *   safe    ×1 weights, no restriction      → ~18% rare+
 *   gaming  ×3 rare+ weights                → ~40% rare+
 *   profit  ×8 rare+ weights + 35% restrict → ~77% rare+
 *   max     ×8 rare+ weights + 90% restrict → ~96% rare+
 *
 * "Restrict" means the draw is taken from the rare-or-better
 * pool outright. The boost STACKS with the every-3rd-pass
 * guarantee (which already restricts the pool; the weight
 * multiplier then still applies inside it) instead of
 * overwriting it. The 30-entry table itself is untouched.
 *
 * The tier is known client-side only: the relay's /rx/adgate
 * issues the same token for every tier, so the tier pickers
 * (Support app / unlock panel) call noteAdGateTier() when the
 * locker link is clicked, and recordAdGatePass() consumes that
 * note (valid for 6 hours) when the pass lands.
 */
export interface TierBoost {
  /** Weight multiplier applied to rare-or-better entries. */
  mult: number;
  /** Chance the draw is restricted to the rare-or-better pool. */
  restrictChance: number;
}

export const TIER_BOOSTS: Record<string, TierBoost> = {
  safe: { mult: 1, restrictChance: 0 },
  gaming: { mult: 3, restrictChance: 0 },
  profit: { mult: 8, restrictChance: 0.35 },
  max: { mult: 8, restrictChance: 0.9 },
};

export function tierBoostOf(tierId: string | null | undefined): TierBoost {
  return (tierId && TIER_BOOSTS[tierId]) || TIER_BOOSTS.safe;
}

const TIER_KEY = "webos.sys.supporter.tier.v1";
const TIER_NOTE_TTL_MS = 6 * 3600_000;

/** Record which ad tier the user just set out for. Called by the
 *  tier pickers at locker-link click time. */
export function noteAdGateTier(tierId: string): void {
  try {
    rawSetItem(TIER_KEY, JSON.stringify({ tierId, at: Date.now() }));
  } catch {
    /* storage unavailable — the pass simply draws unboosted */
  }
}

function consumePendingTier(): string | null {
  try {
    const raw = rawGetItem(TIER_KEY);
    rawRemoveItem(TIER_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as { tierId?: unknown; at?: unknown };
    if (
      typeof p.tierId === "string" &&
      TIER_BOOSTS[p.tierId] &&
      typeof p.at === "number" &&
      Date.now() - p.at < TIER_NOTE_TTL_MS
    ) {
      return p.tierId;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function applyToState(state: SupporterState, def: RewardDef): AppliedReward {
  let pointsAwarded = 0;
  let converted = false;
  if (def.type === "points") {
    pointsAwarded = def.points ?? 0;
  } else if (def.type === "wallpaper" && def.wallpaperId) {
    if (state.wallpapers.includes(def.wallpaperId)) {
      converted = true;
      pointsAwarded = DUPLICATE_BONUS[def.rarity];
    } else {
      state.wallpapers = [...state.wallpapers, def.wallpaperId];
    }
  } else if (def.type === "app") {
    if (state.appUnlocked) {
      converted = true;
      pointsAwarded = DUPLICATE_BONUS[def.rarity];
    } else {
      state.appUnlocked = true;
    }
  }
  state.score += pointsAwarded;
  const label = converted
    ? `${rewardLabel(def)}（所有済みのため ${pointsAwarded}ポイントに変換）`
    : rewardLabel(def);
  state.history = [
    { at: Date.now(), label, points: pointsAwarded },
    ...state.history,
  ].slice(0, 30);
  return { def, pointsAwarded, converted, label, guaranteed: false };
}

/**
 * Record one ad-gate pass: bump the pass counter, draw a reward
 * (every 3rd pass draws from the upper tiers only), apply it,
 * install the hidden app when it lands, and stash the result as
 * the pending surprise for the shell's thank-you card. Called by
 * lib/rx exactly once per accepted ?rxpass= token.
 */
export function recordAdGatePass(): AppliedReward {
  const state = loadSupporterState();
  state.passes += 1;
  const guaranteed = state.passes % 3 === 0;
  // Tier boost (2026-12-14): the tier noted at locker-click time
  // shapes this draw — a chance to restrict the pool to
  // rare-or-better, plus a weight multiplier on the upper tiers.
  // It stacks on top of the every-3rd guarantee.
  const tierId = consumePendingTier();
  const boost = tierBoostOf(tierId);
  let pool = guaranteed
    ? REWARDS.filter((r) => r.rarity !== "common")
    : REWARDS;
  let boosted = boost.mult > 1;
  if (
    !guaranteed &&
    boost.restrictChance > 0 &&
    Math.random() < boost.restrictChance
  ) {
    pool = REWARDS.filter((r) => r.rarity !== "common");
    boosted = true;
  }
  const applied = applyToState(
    state,
    drawFrom(pool, (r) =>
      r.rarity === "common" ? r.weight : r.weight * boost.mult,
    ),
  );
  applied.guaranteed = guaranteed;
  applied.boosted = boosted;
  if (tierId) applied.tierId = tierId;
  saveSupporterState(state);
  if (applied.def.type === "app" && !applied.converted) {
    try {
      installApp(SUPPORTER_APP_ID);
    } catch {
      /* install is best-effort; the unlock flag is the source of truth */
    }
  }
  try {
    rawSetItem(SURPRISE_KEY, JSON.stringify(applied));
    window.dispatchEvent(new CustomEvent(SUPPORTER_SURPRISE_EVENT));
  } catch {
    /* non-browser context */
  }
  return applied;
}

/**
 * The hidden app's おみくじ: draw one of the 23 point patterns.
 * When the supporter holds an upper-tier ticket (bought in the
 * point exchange), one ticket is consumed and the draw is
 * restricted to the rare-or-better patterns.
 */
export function drawOmikuji(): AppliedReward {
  const state = loadSupporterState();
  const boosted = state.omikujiBoosts > 0;
  if (boosted) state.omikujiBoosts -= 1;
  const pool = REWARDS.filter(
    (r) => r.type === "points" && (!boosted || r.rarity !== "common"),
  );
  const applied = applyToState(state, drawFrom(pool));
  applied.boosted = boosted;
  saveSupporterState(state);
  return applied;
}

/* ---------------- point exchange (2026-12-14) ---------------- */

/**
 * Points are SPENDABLE (owner instruction 2026-12-14:
 * 「ポイントを使えるようにして」). The exchange lives in the
 * Support app and trades the balance (score - spent) for
 * device-local goods:
 *
 *   - "propass"       Pro 24 h pass — redeemed here for the
 *                     points; the actual pass is granted by the
 *                     caller via lib/rx grantLocalPass() (this
 *                     module must not import lib/rx: rx imports
 *                     this module). Result carries
 *                     grantProPass so the caller knows to do it.
 *   - "supporterapp"  the hidden app, unlocked directly;
 *   - "omikuji-boost" one upper-tier ticket for the room's
 *                     おみくじ;
 *   - "wallpaper:<id>" an exclusive wallpaper, unlocked
 *                     directly at a rarity-based price.
 *
 * A redemption is a single state write: the balance is checked
 * first, `spent` is bumped by the cost, the unlock is applied
 * and a negative history entry is recorded — so a balance can
 * never go negative and nothing can be double-spent. Points are
 * still NOT money: no cash-out, no purchase use.
 */
export const PRO_PASS_EXCHANGE_COST = 500;
export const APP_UNLOCK_EXCHANGE_COST = 1200;
export const OMIKUJI_BOOST_COST = 250;

const WALLPAPER_EXCHANGE_COST: Record<RewardRarity, number> = {
  common: 300,
  rare: 300,
  epic: 800,
  legendary: 2000,
};

/** Exchange price of one exclusive wallpaper, by its reward
 *  rarity. Null when the id is not an exclusive wallpaper. */
export function wallpaperExchangeCost(wallpaperId: string): number | null {
  const def = REWARDS.find(
    (r) => r.type === "wallpaper" && r.wallpaperId === wallpaperId,
  );
  return def ? WALLPAPER_EXCHANGE_COST[def.rarity] : null;
}

export interface RedeemResult {
  ok: boolean;
  reason?: "insufficient" | "owned" | "unknown";
  /** History label of the redemption, when it went through. */
  label?: string;
  /** True for the Pro pass: the caller must still grant the
   *  local pass via lib/rx (see the section comment). */
  grantProPass?: boolean;
  /** Balance after the attempt. */
  balance: number;
}

export function redeemExchange(itemId: string): RedeemResult {
  const state = loadSupporterState();
  const balance = supporterBalance(state);
  const fail = (reason: RedeemResult["reason"]): RedeemResult => ({
    ok: false,
    reason,
    balance,
  });

  let cost = 0;
  let label = "";
  let apply: (() => void) | null = null;
  let grantProPass = false;

  if (itemId === "propass") {
    cost = PRO_PASS_EXCHANGE_COST;
    label = "ポイント交換：Pro 24時間パス";
    grantProPass = true;
  } else if (itemId === "supporterapp") {
    if (state.appUnlocked) return fail("owned");
    cost = APP_UNLOCK_EXCHANGE_COST;
    label = "ポイント交換：隠しアプリ「サポーターの小部屋」";
    apply = () => {
      state.appUnlocked = true;
    };
  } else if (itemId === "omikuji-boost") {
    cost = OMIKUJI_BOOST_COST;
    label = "ポイント交換：おみくじ上位確定券";
    apply = () => {
      state.omikujiBoosts += 1;
    };
  } else if (itemId.startsWith("wallpaper:")) {
    const wallpaperId = itemId.slice("wallpaper:".length);
    const price = wallpaperExchangeCost(wallpaperId);
    if (price === null) return fail("unknown");
    if (state.wallpapers.includes(wallpaperId)) return fail("owned");
    cost = price;
    const wp = EXCLUSIVE_WALLPAPERS.find((w) => w.id === wallpaperId);
    label = `ポイント交換：限定壁紙「${wp ? wp.name.replace("（限定）", "") : wallpaperId}」`;
    apply = () => {
      state.wallpapers = [...state.wallpapers, wallpaperId];
    };
  } else {
    return fail("unknown");
  }

  if (balance < cost) return fail("insufficient");
  state.spent += cost;
  if (apply) apply();
  state.history = [
    { at: Date.now(), label, points: -cost },
    ...state.history,
  ].slice(0, 30);
  saveSupporterState(state);
  if (itemId === "supporterapp") {
    try {
      installApp(SUPPORTER_APP_ID);
    } catch {
      /* install is best-effort; the unlock flag is the source of truth */
    }
  }
  return { ok: true, label, grantProPass, balance: supporterBalance(state) };
}

/* ---------------- pending surprise (one-shot) ---------------- */

export function pendingSurprise(): AppliedReward | null {
  try {
    const raw = rawGetItem(SURPRISE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as AppliedReward;
    if (!p || typeof p !== "object" || !p.def || typeof p.def.id !== "string") {
      return null;
    }
    return p;
  } catch {
    return null;
  }
}

export function clearPendingSurprise(): void {
  try {
    rawRemoveItem(SURPRISE_KEY);
  } catch {
    /* ignore */
  }
}

/* ---------------- hooks ---------------- */

export function useSupporterState(): SupporterState {
  const [state, setState] = useState<SupporterState>(() => loadSupporterState());
  useEffect(() => {
    const fn = () => setState(loadSupporterState());
    window.addEventListener(SUPPORTER_CHANGED_EVENT, fn);
    window.addEventListener("storage", fn);
    return () => {
      window.removeEventListener(SUPPORTER_CHANGED_EVENT, fn);
      window.removeEventListener("storage", fn);
    };
  }, []);
  return state;
}

/* ---------------- developer-mode bypass (2026-12-15) ---------------- */

/**
 * Developer mode bypasses every device-local supporter lock
 * (owner instruction 2026-12-15: 「開発者モードなのに全部の壁紙や
 * アプリが使えないのはおかしい」). The owner turning developer
 * mode on IS the unlock: exclusive wallpapers become selectable
 * and the hidden app surfaces in launchers / search / the store,
 * WITHOUT touching the stored supporter state — turning dev mode
 * back off restores the normal locked behaviour exactly, and the
 * draw / exchange logic is unchanged. The judgment lives ONLY
 * here (the is* / use* helpers below); surfaces must not re-check
 * `state.appUnlocked` / `state.wallpapers` on their own.
 *
 * Scope: device-local content locks only. The relay's server-side
 * rx (Pro) signature checks are NOT bypassed — developer mode
 * never talks to the relay differently.
 */

/** Effective hidden-app unlock: really unlocked, or dev mode. */
export function isSupporterAppUnlocked(state: SupporterState): boolean {
  return state.appUnlocked || isDevMode();
}

/** React binding for isSupporterAppUnlocked(). */
export function useSupporterAppUnlocked(): boolean {
  const state = useSupporterState();
  const dev = useDevMode();
  return state.appUnlocked || dev;
}

/** Effective unlock of one exclusive wallpaper id. */
export function isWallpaperUnlocked(
  state: SupporterState,
  wallpaperId: string,
): boolean {
  return state.wallpapers.includes(wallpaperId) || isDevMode();
}

/* ---------------- supporter ranks (2026-12-15) ---------------- */

/**
 * Ranks for the サポーター証 in the hidden room, derived from the
 * CUMULATIVE score (earned points, which never decrease), so a
 * rank once reached is never lost by spending points in the
 * exchange. Pure derivation — no stored rank, no migration.
 */
export interface SupporterRank {
  /** Cumulative score needed to reach this rank. */
  minScore: number;
  name: string;
}

export const SUPPORTER_RANKS: SupporterRank[] = [
  { minScore: 0, name: "かけだし" },
  { minScore: 300, name: "おなじみ" },
  { minScore: 1000, name: "常連" },
  { minScore: 2500, name: "熱心な応援者" },
  { minScore: 5000, name: "古参" },
  { minScore: 10000, name: "特別サポーター" },
  { minScore: 20000, name: "伝説のサポーター" },
];

export interface RankStanding {
  /** Index into SUPPORTER_RANKS. */
  index: number;
  rank: SupporterRank;
  /** The next rank, or null at the top. */
  next: SupporterRank | null;
  /** Points still needed for the next rank (0 at the top). */
  toNext: number;
  /** Progress toward the next rank, 0..1 (1 at the top). */
  progress: number;
}

export function supporterRankOf(score: number): RankStanding {
  let index = 0;
  for (let i = 0; i < SUPPORTER_RANKS.length; i++) {
    if (score >= SUPPORTER_RANKS[i].minScore) index = i;
  }
  const rank = SUPPORTER_RANKS[index];
  const next = SUPPORTER_RANKS[index + 1] ?? null;
  if (!next) return { index, rank, next, toNext: 0, progress: 1 };
  const span = next.minScore - rank.minScore;
  const done = Math.max(0, score - rank.minScore);
  return {
    index,
    rank,
    next,
    toNext: Math.max(0, next.minScore - score),
    progress: span > 0 ? Math.min(1, done / span) : 1,
  };
}

/* ---------------- room state (2026-12-15) ---------------- */

/**
 * State that belongs to the room itself (as opposed to the
 * reward economy above): which exclusive wallpaper dresses the
 * room's wall, which rank has already been celebrated with
 * confetti, and the room おみくじ's own log (fortune / rarity /
 * one-liner per draw). Kept in its OWN key so the reward state
 * above is untouched and existing balances / unlocks can never
 * be disturbed by the room's growth.
 */
export const SUPPORTER_ROOM_CHANGED_EVENT = "webos-supporter-room-changed";

const ROOM_KEY = "webos.sys.supporter.room.v1";
const ROOM_OMIKUJI_LOG_CAP = 50;

export interface RoomOmikujiEntry {
  at: number;
  fortune: string;
  rarity: RewardRarity;
  points: number;
  /** The one-liner shown with this draw (OMIKUJI_PHRASES). */
  phrase: string;
  /** True when an upper-tier ticket shaped this draw. */
  boosted: boolean;
}

export interface SupporterRoomState {
  /** Exclusive wallpaper id dressing the room's wall, or null
   *  for the room's default look. */
  wallId: string | null;
  /** Highest rank index already celebrated in the room
   *  (-1 = none yet). */
  celebratedRank: number;
  omikujiLog: RoomOmikujiEntry[];
}

const EMPTY_ROOM_STATE: SupporterRoomState = {
  wallId: null,
  celebratedRank: -1,
  omikujiLog: [],
};

export function loadRoomState(): SupporterRoomState {
  try {
    const raw = rawGetItem(ROOM_KEY);
    if (!raw) return { ...EMPTY_ROOM_STATE };
    const p = JSON.parse(raw) as Partial<SupporterRoomState>;
    return {
      wallId: typeof p.wallId === "string" ? p.wallId : null,
      celebratedRank:
        typeof p.celebratedRank === "number" && p.celebratedRank >= -1
          ? Math.floor(p.celebratedRank)
          : -1,
      omikujiLog: Array.isArray(p.omikujiLog)
        ? p.omikujiLog
            .filter(
              (e): e is RoomOmikujiEntry =>
                !!e &&
                typeof e.at === "number" &&
                typeof e.fortune === "string" &&
                typeof e.points === "number",
            )
            .slice(0, ROOM_OMIKUJI_LOG_CAP)
        : [],
    };
  } catch {
    return { ...EMPTY_ROOM_STATE };
  }
}

function saveRoomState(s: SupporterRoomState): void {
  try {
    rawSetItem(ROOM_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable — the room simply forgets */
  }
  try {
    window.dispatchEvent(new CustomEvent(SUPPORTER_ROOM_CHANGED_EVENT));
  } catch {
    /* non-browser context */
  }
}

export function setRoomWall(wallpaperId: string | null): void {
  const s = loadRoomState();
  s.wallId = wallpaperId;
  saveRoomState(s);
}

export function markRankCelebrated(index: number): void {
  const s = loadRoomState();
  if (index <= s.celebratedRank) return;
  s.celebratedRank = index;
  saveRoomState(s);
}

export function recordRoomOmikuji(entry: RoomOmikujiEntry): void {
  const s = loadRoomState();
  s.omikujiLog = [entry, ...s.omikujiLog].slice(0, ROOM_OMIKUJI_LOG_CAP);
  saveRoomState(s);
}

export function useSupporterRoomState(): SupporterRoomState {
  const [state, setState] = useState<SupporterRoomState>(() => loadRoomState());
  useEffect(() => {
    const fn = () => setState(loadRoomState());
    window.addEventListener(SUPPORTER_ROOM_CHANGED_EVENT, fn);
    window.addEventListener(SUPPORTER_CHANGED_EVENT, fn);
    window.addEventListener("storage", fn);
    return () => {
      window.removeEventListener(SUPPORTER_ROOM_CHANGED_EVENT, fn);
      window.removeEventListener(SUPPORTER_CHANGED_EVENT, fn);
      window.removeEventListener("storage", fn);
    };
  }, []);
  return state;
}

/* ---------------- おみくじ one-liners (2026-12-15) ---------------- */

/**
 * One-liners shown under an おみくじ result, keyed by the
 * fortune label of the drawn pattern. Pure flavour text: the
 * draw, the weights and the points are untouched.
 */
export const OMIKUJI_PHRASES: Record<string, string[]> = {
  "末吉": [
    "小さな一歩が、明日の大きな運を連れてきます。",
    "焦らなくて大丈夫。今日は土台を固める日です。",
    "落とした運は、帰り道で拾えるかもしれません。",
    "深呼吸ひとつで、流れが少し変わります。",
  ],
  "小吉": [
    "ささやかな良いことが、そっと近づいています。",
    "いつもの道に、小さな発見がありそうです。",
    "温かい飲み物が今日の運を底上げします。",
    "笑顔で過ごすと、小さな幸運が寄ってきます。",
  ],
  "中吉": [
    "穏やかで実りのある一日になりそうです。",
    "丁寧に進めたことが、ちゃんと報われます。",
    "人との何気ない会話にヒントがあります。",
    "今日の頑張りは、来週の自分を助けます。",
  ],
  "吉": [
    "追い風が吹いています。気になっていたことに手をつけて。",
    "良い知らせが届く予感。連絡はこまめにチェック。",
    "思い切った一歩が、ちょうど良い結果を連れてきます。",
    "周りへの小さな親切が、大きな運になって返ります。",
  ],
  "大吉": [
    "絶好調の一日。大きな決断にも向いています。",
    "願っていたことが、思ったより早く叶いそうです。",
    "今日の主役はあなたです。堂々とどうぞ。",
    "幸運の波に乗っています。乗り遅れずに。",
  ],
  "ラッキー7": [
    "7の数字にご縁あり。見かけたらラッキーの合図です。",
    "偶然の一致が重なる、不思議とツイている日です。",
    "思いがけないところから、嬉しい偶然が飛んできます。",
  ],
  "特大吉": [
    "めったにない大当たりの日。何をしても上手くいきます。",
    "大きなチャンスが目の前に。掴む準備をしておいて。",
    "今日の幸運は周りにもおすそ分けできるほどあります。",
  ],
  "超大吉": [
    "滅多にお目にかかれない最上の運勢です。",
    "今日という日を、記念日にしてもいいくらいです。",
    "運の貯金が一気に満ちました。大きな願いをどうぞ。",
  ],
  "ジャックポット": [
    "大当たり！ この部屋いちばんの幸運を引きました。",
    "言葉にならないほどの強運です。今日は特別な日。",
    "伝説級の引き。しばらく自慢していいレベルです。",
  ],
};

export function omikujiPhraseFor(fortune: string | undefined): string {
  const pool = (fortune && OMIKUJI_PHRASES[fortune]) || OMIKUJI_PHRASES["吉"];
  return pool[Math.floor(Math.random() * pool.length)];
}

/* ---------------- daily word card (2026-12-15) ---------------- */

/**
 * The room's daily one-liner card. Deterministic per calendar
 * day (same card all day, changes at midnight), picked by
 * hashing the date — the hintseed 「今日のカード」 pattern, kept
 * local to the room. No points, no economy impact.
 */
export const DAILY_WORDS: string[] = [
  "今日の応援が、明日の力になります。",
  "小さな積み重ねが、いちばん遠くまで届きます。",
  "休むのも応援のうち。無理のない一日を。",
  "笑顔は最強のラッキーアイテムです。",
  "昨日の自分より、ほんの少しだけ前に。",
  "温かい一杯で、気持ちを整えてから出発。",
  "良い知らせは、案外すぐそばにあります。",
  "丁寧な一手が、流れを変えます。",
  "今日の頑張りは、ちゃんと誰かが見ています。",
  "深呼吸。肩の力を抜くと、運が入ってきます。",
  "好きなことを10分だけ。それが今日の栄養です。",
  "ありがとうを一回多く言う日、にしてみて。",
  "迷ったら、楽しそうな方を選んでみて。",
  "足元の一歩が、景色を変えていきます。",
  "今日のメモは、未来の自分への手紙です。",
  "うまくいかない日は、運の貯金をしている日。",
  "小さな成功を、ちゃんと祝ってあげて。",
  "新しいことに触れると、運の窓が開きます。",
  "整理された机に、良いアイデアが降りてきます。",
  "声に出した願いは、少しだけ叶いやすくなります。",
  "今日の親切は、来週の自分に返ってきます。",
  "焦りは禁物。あなたのペースが正解です。",
  "夕方の空を見上げる余裕を、忘れずに。",
  "一日の終わりに、今日の良かったことをひとつ。",
  "応援してくれる人がいる。それだけで強い。",
  "続けることが、いちばんの才能です。",
  "今日のカードは「前進」。一歩で十分です。",
  "良い睡眠が、明日の運を仕込みます。",
];

export function dailyWordFor(now: Date = new Date()): string {
  const key = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return DAILY_WORDS[h % DAILY_WORDS.length];
}

export interface WallpaperChoice {
  preset: WallpaperPreset;
  /** Exclusive wallpaper this device has not unlocked yet. */
  locked: boolean;
}

/**
 * Wallpaper list for the pickers: the standard presets, then the
 * exclusive ones — unlocked ones always, locked ones only when
 * `includeLocked` (pickers that prefer silence pass false).
 * Developer mode counts as unlocked for every exclusive preset.
 */
export function useWallpaperChoices(includeLocked: boolean): WallpaperChoice[] {
  const supporter = useSupporterState();
  const dev = useDevMode();
  const share = useShareReward();
  const shareUnlocked = share.creator || share.visitor;
  const choices: WallpaperChoice[] = WALLPAPERS.map((preset) => ({
    preset,
    locked: false,
  }));
  for (const preset of EXCLUSIVE_WALLPAPERS) {
    const unlocked = supporter.wallpapers.includes(preset.id) || dev;
    if (unlocked) choices.push({ preset, locked: false });
    else if (includeLocked) choices.push({ preset, locked: true });
  }
  // Share-reward wallpapers (2026-12-28): unlocked by sharing an
  // invite link or opening the OS through ?ref=... (lib/shareRewards).
  for (const preset of SHARE_WALLPAPERS) {
    const unlocked = shareUnlocked || dev;
    if (unlocked) choices.push({ preset, locked: false });
    else if (includeLocked) choices.push({ preset, locked: true });
  }
  return choices;
}
