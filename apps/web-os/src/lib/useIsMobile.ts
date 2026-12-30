import { useEffect, useState } from "react";

/** Shared breakpoint for the phone layout (task item: mobile UI ≤480px). */
export const MOBILE_QUERY = "(max-width: 480px)";

/** True while the viewport is phone-width; updates live on resize/rotate. */
export function useIsMobile(): boolean {
  const [mobile, setMobile] = useState<boolean>(
    () => typeof window !== "undefined" && window.matchMedia(MOBILE_QUERY).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    const onChange = () => setMobile(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return mobile;
}

/** Short-viewport breakpoint (landscape phones, small windows). */
export const SHORT_QUERY = "(max-height: 560px)";

/**
 * Auto phone-shell detection (2026-12-28): narrow windows up to
 * 640px, plus landscape phones (short viewport with a touch pointer)
 * still get the smartphone home screen + full-screen app switching
 * automatically, instead of a cramped windowed desktop.
 */
export const NARROW_PHONE_QUERY =
  "(max-width: 640px), ((max-height: 500px) and (pointer: coarse))";

export function useIsNarrowPhone(): boolean {
  const [narrow, setNarrow] = useState<boolean>(
    () => typeof window !== "undefined" && window.matchMedia(NARROW_PHONE_QUERY).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(NARROW_PHONE_QUERY);
    const onChange = () => setNarrow(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return narrow;
}

/**
 * Tailwind 2xl breakpoint (1536px). Some fixed overlays are centred
 * only from 2xl up (e.g. DiscoverBar) and keep a different bottom
 * offset below it so they stay clear of the bottom-left Pro banner.
 */
export const WIDE_2XL_QUERY = "(min-width: 1536px)";

export function useIsWide2xl(): boolean {
  const [wide, setWide] = useState<boolean>(
    () => typeof window !== "undefined" && window.matchMedia(WIDE_2XL_QUERY).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(WIDE_2XL_QUERY);
    const onChange = () => setWide(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return wide;
}

/**
 * True while the viewport is short. The column-flow desktop icon grid
 * (Win/macOS/Ubuntu shells) derives its row count from the available
 * height; on a short landscape screen that collapses to 1–2 rows and
 * the columns spill past the right edge with no way to scroll. The
 * desktop switches those shells to a row-flow, vertically scrolling
 * grid while this matches.
 */
export function useIsShortScreen(): boolean {
  const [short, setShort] = useState<boolean>(
    () => typeof window !== "undefined" && window.matchMedia(SHORT_QUERY).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(SHORT_QUERY);
    const onChange = () => setShort(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return short;
}
