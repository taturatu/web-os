/**
 * Per-app data map (2026-12-18, C-2): a static table from app /
 * feature groups to the localStorage key prefixes they own inside
 * the current user's namespace, plus the read / export / delete
 * operations the Settings "アプリごとのデータ" section is built
 * on.
 *
 * Existing keys are never renamed or reshaped here — this module
 * only lists, measures, exports and removes them. Keys that fall
 * outside the table are reported as one "その他" group (the table
 * is allowed to be incomplete). Auth- and billing-adjacent keys
 * (webos.sys.* globals, webos.rx.* codes, webos.auth.* lockout)
 * never appear at all.
 */
import { listCurrentUserKeys } from "./users";

export interface AppDataGroup {
  id: string;
  label: string;
  prefixes: string[];
  desc: string;
  /**
   * Locked groups are shown and exportable but not deletable from
   * this panel: they hold live shell state (settings blob, desks,
   * pins) whose removal belongs to the dedicated reset flows.
   */
  locked?: boolean;
}

export const OTHER_GROUP_ID = "__other";

/** Prefixes that never appear in the panel (see header). */
const EXCLUDED_PREFIXES = ["webos.sys.", "webos.rx.", "webos.auth."];

export const APP_DATA_GROUPS: AppDataGroup[] = [
  {
    id: "settings",
    label: "設定・シェル",
    prefixes: [
      "webos.settings",
      "webos.desks.v1",
      "webos.pinnedApps.v1",
      "webos.customIcons.v1",
      "webos.modes.",
      "webos.startupApps.v1",
      "webos.power.v1",
      "webos.hotkeys.v1",
      "webos.openWith",
      "webos.desktopTiles",
      "webos.recents",
    ],
    desc: "OS設定・デスク・モード・起動アプリなどのシェルの状態",
    locked: true,
  },
  {
    id: "notepad",
    label: "メモ帳",
    prefixes: ["webos.notes.", "webos.stickyNotes"],
    desc: "メモの文書・ゴミ箱・表示設定と付箋",
  },
  {
    id: "calendar",
    label: "カレンダー",
    prefixes: ["webos.calendar"],
    desc: "予定と繰り返し予定",
  },
  {
    id: "todo",
    label: "やること",
    prefixes: ["webos.todo."],
    desc: "タスクとゴミ箱",
  },
  {
    id: "browser",
    label: "ブラウザ",
    prefixes: [
      "webos.browserHistory",
      "webos.browser.",
      "webos.browserZoom",
      "webos.bookmarks",
      "webos.homepage",
      "webos.searchEngine",
      "webos.pinnedSites",
    ],
    desc: "履歴・タブ・ブックマーク・検索エンジン設定",
  },
  {
    id: "clipboard",
    label: "クリップボード",
    prefixes: ["webos.clipboardHistory", "webos.clipboard."],
    desc: "コピー履歴とピン留め",
  },
  {
    id: "notifcenter",
    label: "通知",
    prefixes: ["webos.notifications", "webos.notify"],
    desc: "通知の履歴・予定通知・アプリ別設定",
  },
  {
    id: "achievements",
    label: "実績",
    prefixes: ["webos.achievements.", "webos.usageStats."],
    desc: "解除した実績と利用の記録（連続日数・起動回数）",
  },
  {
    id: "routines",
    label: "ルーチン",
    prefixes: ["webos.routines.v1"],
    desc: "自動化の定義と実行記録",
  },
  {
    id: "appstore",
    label: "アプリストア",
    prefixes: ["webos.appstore.", "webos.appManifests", "webos.appUpdateModes"],
    desc: "ストアの表示設定・お気に入り・マニフェスト",
  },
  {
    id: "backup",
    label: "バックアップ・復元",
    prefixes: ["webos.backup"],
    desc: "復元ポイントの週次設定と書き出し記録",
  },
  {
    id: "weather",
    label: "天気",
    prefixes: ["webos.weather", "webos.weatherPlace"],
    desc: "地点・単位・お気に入り",
  },
];

export interface AppDataUsage {
  groupId: string;
  keys: string[];
  bytes: number;
}

function isExcluded(key: string): boolean {
  return EXCLUDED_PREFIXES.some((p) => key.startsWith(p));
}

function groupIdFor(key: string): string {
  for (const g of APP_DATA_GROUPS) {
    if (g.prefixes.some((p) => key.startsWith(p))) return g.id;
  }
  return OTHER_GROUP_ID;
}

/** Logical (namespace-stripped) keys owned by the current user. */
export function listAppDataKeys(): string[] {
  return listCurrentUserKeys().filter((k) => !isExcluded(k));
}

function valueOf(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

/** Per-group usage: key list + approximate bytes (UTF-16, the
 * way localStorage quota is accounted). Groups with no keys are
 * omitted; the "その他" group is included when non-empty. */
export function appDataUsage(): AppDataUsage[] {
  const byGroup = new Map<string, AppDataUsage>();
  for (const key of listAppDataKeys()) {
    const gid = groupIdFor(key);
    let u = byGroup.get(gid);
    if (!u) {
      u = { groupId: gid, keys: [], bytes: 0 };
      byGroup.set(gid, u);
    }
    u.keys.push(key);
    u.bytes += (key.length + valueOf(key).length) * 2;
  }
  const out = [...byGroup.values()];
  for (const u of out) u.keys.sort();
  out.sort((a, b) => b.bytes - a.bytes);
  return out;
}

/** One group's data as a plain { key: rawValue } object for JSON
 * export. Returns null for an unknown group id. */
export function exportAppData(groupId: string): Record<string, string> | null {
  const usage = appDataUsage().find((u) => u.groupId === groupId);
  if (!usage) return null;
  const out: Record<string, string> = {};
  for (const k of usage.keys) out[k] = valueOf(k);
  return out;
}

/**
 * Delete one group's keys so the app starts from its defaults.
 * Locked groups refuse (returns 0). Returns the number of keys
 * removed. Open windows of that app may rewrite their in-memory
 * state afterwards — the panel tells the user to close the app
 * first for a clean reset.
 */
export function deleteAppData(groupId: string): number {
  const group = APP_DATA_GROUPS.find((g) => g.id === groupId);
  if (group?.locked) return 0;
  const usage = appDataUsage().find((u) => u.groupId === groupId);
  if (!usage) return 0;
  let removed = 0;
  for (const k of usage.keys) {
    try {
      localStorage.removeItem(k);
      removed++;
    } catch {
      /* ignore */
    }
  }
  return removed;
}
