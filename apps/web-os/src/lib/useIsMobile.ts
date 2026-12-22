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
