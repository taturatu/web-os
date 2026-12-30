/**
 * One-shot intent for the Support app (2026-12-30 QA): the QuickDock
 * 「🎁 広告で特典」 chip says it opens the ad-gate section, but the
 * app always opened scrolled to the top (「友だちに送る」 first), so
 * the ad-gate section was below the fold. QuickDock records the
 * section before opening the window; SupportApp takes it once on
 * mount and scrolls its own scroll container to the section.
 */
export type SupportSection = "adgate";

let pendingSection: SupportSection | null = null;

export function requestSupportSection(section: SupportSection): void {
  pendingSection = section;
}

export function takeSupportSection(): SupportSection | null {
  const s = pendingSection;
  pendingSection = null;
  return s;
}
