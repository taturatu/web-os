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
