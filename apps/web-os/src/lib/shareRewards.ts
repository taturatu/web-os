import { useEffect, useState } from "react";

/**
 * Share rewards (2026-12-28): issuing a share / invite link from
 * ShareSheet, the QR view, or the share centre — or opening Web OS
 * through an invite parameter `?ref=...` — unlocks a set of limited
 * share-reward wallpapers (lib/settings SHARE_WALLPAPERS).
 *
 * Storage: one localStorage key (per-user namespaced by lib/users):
 *   { creator: boolean, visitor: boolean, ref?: string, at: number }
 *
 * The reward is a permanent gift once earned on this device. No
 * network is involved: the invite link simply carries `?ref=<code>`
 * (plus the current theme so the friend lands on a matching look).
 */

export interface ShareRewardState {
  creator: boolean;
  visitor: boolean;
  ref?: string;
  at: number;
}

const KEY = "webos.shareReward.v1";
export const SHARE_REWARD_EVENT = "webos-share-reward-changed";

function readState(): ShareRewardState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { creator: false, visitor: false, at: 0 };
    const p = JSON.parse(raw) as Partial<ShareRewardState>;
    return {
      creator: p.creator === true,
      visitor: p.visitor === true,
      ref: typeof p.ref === "string" ? p.ref.slice(0, 64) : undefined,
      at: typeof p.at === "number" ? p.at : 0,
    };
  } catch {
    return { creator: false, visitor: false, at: 0 };
  }
}

function writeState(state: ShareRewardState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable: reward simply will not persist */
  }
  try {
    window.dispatchEvent(new CustomEvent(SHARE_REWARD_EVENT));
  } catch {
    /* ignore */
  }
}

export function isShareRewardUnlocked(): boolean {
  const s = readState();
  return s.creator || s.visitor;
}

export function getShareRewardState(): ShareRewardState {
  return readState();
}

/** Grant the share reward (creator = issued a share link, visitor = opened one). */
export function grantShareReward(kind: "creator" | "visitor", ref?: string): ShareRewardState {
  const cur = readState();
  const next: ShareRewardState = {
    ...cur,
    [kind]: true,
    ref: ref ?? cur.ref,
    at: Date.now(),
  };
  writeState(next);
  return next;
}

/** Read `?ref=...` at boot; when present, unlock the visitor reward. */
export function captureShareRef(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref");
    if (!ref) return null;
    const clean = ref.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || "share";
    const cur = readState();
    if (cur.visitor && cur.ref === clean) return clean;
    writeState({ ...cur, visitor: true, ref: clean, at: Date.now() });
    try {
      sessionStorage.setItem("webos.shareRef.v1", clean);
    } catch {
      /* ignore */
    }
    return clean;
  } catch {
    return null;
  }
}

/** A short, URL-safe invite code for this device/visit. */
export function makeRefCode(): string {
  const cur = readState();
  if (cur.ref) return cur.ref;
  const code = `r${Date.now().toString(36).slice(-5)}${Math.floor(Math.random() * 1296)
    .toString(36)
    .padStart(2, "0")}`;
  return code;
}

export interface InviteLinkOptions {
  theme?: string;
  app?: string;
  skin?: string;
}

/** Build an invite link carrying `?ref=<code>` (and optional theme/app). */
export function buildInviteLink(opts: InviteLinkOptions = {}): string {
  const code = makeRefCode();
  try {
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    url.searchParams.set("ref", code);
    if (opts.theme) url.searchParams.set("theme", opts.theme);
    if (opts.skin) url.searchParams.set("skin", opts.skin);
    if (opts.app) url.searchParams.set("app", opts.app);
    return url.toString();
  } catch {
    return `${window.location.origin}${window.location.pathname}?ref=${code}`;
  }
}

/** Record that the user issued a share link (grants the creator reward). */
export function markShareIssued(): ShareRewardState {
  return grantShareReward("creator", makeRefCode());
}

/** Grant the creator reward and build an invite link with the stored ref code. */
export function issueInviteLink(opts: InviteLinkOptions = {}): string {
  markShareIssued();
  return buildInviteLink(opts);
}

/** Reactive state for UI (ShareSheet, Settings share centre). */
export function useShareReward(): ShareRewardState {
  const [state, setState] = useState<ShareRewardState>(() => readState());
  useEffect(() => {
    const sync = () => setState(readState());
    window.addEventListener(SHARE_REWARD_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SHARE_REWARD_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return state;
}
