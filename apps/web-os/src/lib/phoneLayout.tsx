import { createContext, useContext, type ReactNode } from "react";
import { useIsMobile } from "./useIsMobile";

/**
 * Phone-layout context — the standard way for an app to know it is being
 * rendered as a smartphone app (see docs/phone-layout-guide.md).
 *
 * PhoneShell wraps every app it renders in <PhoneLayoutProvider>, so
 * usePhoneLayout() is true for the whole app tree in the phone shell at
 * any screen width. Outside the phone shell it falls back to the
 * viewport breakpoint (≤480px), so a desktop-shell window on a
 * phone-width screen still gets the phone layout.
 *
 * Standing rule (2026-11-25): every app — including newly added ones —
 * ships a phone layout designed for phones (single column, ≥40px tap
 * targets, readable text), not a shrunk PC layout. Use this hook for
 * structural switches (stacked panes, card lists, bigger controls);
 * purely presentational tweaks can ride on the `.phone-app` CSS rules
 * in index.css instead.
 */
const PhoneLayoutContext = createContext<boolean | null>(null);

export function PhoneLayoutProvider({ children }: { children: ReactNode }) {
  return <PhoneLayoutContext.Provider value={true}>{children}</PhoneLayoutContext.Provider>;
}

export function usePhoneLayout(): boolean {
  const ctx = useContext(PhoneLayoutContext);
  const isMobile = useIsMobile();
  return ctx ?? isMobile;
}
