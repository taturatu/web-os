/**
 * One-shot hand-off into the App Store: the taskbar search sends
 * the user here when a query matches apps that are not installed
 * yet (audit 2026-11-27). The value lives in a module variable —
 * the store consumes it on mount and it is gone, so a later plain
 * open of the store never resurrects a stale search.
 */
let pendingQuery: string | null = null;

export function setPendingStoreQuery(q: string): void {
  pendingQuery = q;
}

export function takePendingStoreQuery(): string | null {
  const q = pendingQuery;
  pendingQuery = null;
  return q;
}

/**
 * One-shot hand-off to a specific app's store page (2026-12-17):
 * the AI concierge routes "open an uninstalled app" here so the
 * user lands on the app's detail with the install button, not on
 * a launched app they never installed. Same consume-on-mount
 * semantics as the pending query above.
 */
let pendingDetail: string | null = null;

export function setPendingStoreDetail(appId: string): void {
  pendingDetail = appId;
}

export function takePendingStoreDetail(): string | null {
  const d = pendingDetail;
  pendingDetail = null;
  return d;
}

/**
 * One-shot hand-off into a Settings section (2026-12-17): the AI
 * concierge's 「設定の○○を開いて」. Settings layouts differ per
 * shell theme and each names its pages differently, so the
 * intent carries a CONCEPT and every layout resolves it against
 * its own page list (ids first, then label keywords) when it
 * mounts. Consumed exactly once, like the store intents.
 */
let pendingSettingsConcept: string | null = null;

export function setPendingSettingsConcept(concept: string): void {
  pendingSettingsConcept = concept;
}

const SETTINGS_CONCEPT_PAGES: Record<string, { ids: string[]; labels: string[] }> = {
  appearance: { ids: ["appearance", "personal", "wallpaperstyle"], labels: ["外観", "個人用設定", "壁紙とスタイル"] },
  wallpaper: { ids: ["wallpaper", "wallpaperstyle"], labels: ["壁紙"] },
  account: { ids: ["account", "accounts"], labels: ["アカウント"] },
  storage: { ids: ["storage"], labels: ["ストレージ"] },
  accessibility: { ids: ["accessibility"], labels: ["アクセシビリティ"] },
  privacy: { ids: ["privacy", "security"], labels: ["プライバシー", "セキュリティ"] },
  developer: { ids: ["developer"], labels: ["開発者"] },
  timelang: { ids: ["timelang"], labels: ["時刻と言語"] },
  display: { ids: ["display"], labels: ["ディスプレイ", "画面表示"] },
  apps: { ids: ["apps"], labels: ["アプリ"] },
};

/** Resolve (and consume) the pending settings concept against a
 *  layout's page list. Returns the page id to select, or null
 *  when there is no pending concept or no page matches. */
export function takeSettingsPageFor(
  pages: { id: string; label: string }[],
): string | null {
  const concept = pendingSettingsConcept;
  pendingSettingsConcept = null;
  if (!concept) return null;
  const want = SETTINGS_CONCEPT_PAGES[concept];
  if (!want) return null;
  for (const id of want.ids) {
    const hit = pages.find((p) => p.id === id);
    if (hit) return hit.id;
  }
  for (const label of want.labels) {
    const hit = pages.find((p) => p.label.includes(label));
    if (hit) return hit.id;
  }
  return null;
}
