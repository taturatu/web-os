/**
 * OS action bus (2026-12-28): a tiny, typed command channel that lets
 * AI apps (AIコンシェルジュ / おちゃこAI) and quick-command UIs drive
 * the shell without importing the shell's internals:
 *
 *   - open an app            { type: "open-app" | "open-app-name" }
 *   - open a URL in browser  { type: "open-url" }
 *   - switch theme / skin    { type: "theme" | "skin" }
 *   - switch wallpaper       { type: "wallpaper" }
 *   - sound effects on/off   { type: "sound" }
 *   - write a note           { type: "note" }
 *
 * The Desktop mounts the single host listener (see Desktop.tsx) which
 * resolves names against the app registry and runs the matching
 * existing shell API (window manager, setShellTheme, applyOsSkin,
 * requestBrowserOpen, shareToNotepad…). Any window may dispatch an
 * action with dispatchOsAction(); the event never leaves the page, so
 * nothing is sent over the network.
 */

export type OsAction =
  | { type: "open-app"; appId: string }
  | { type: "open-app-name"; name: string }
  | { type: "open-url"; url: string }
  | { type: "theme"; theme: string }
  | { type: "skin"; skin: string }
  | { type: "wallpaper"; wallpaperId: string }
  | { type: "sound"; on: boolean }
  | { type: "note"; text: string; title?: string };

export const OS_ACTION_EVENT = "webos-os-action";

export function dispatchOsAction(action: OsAction): void {
  try {
    window.dispatchEvent(new CustomEvent<OsAction>(OS_ACTION_EVENT, { detail: action }));
  } catch {
    /* ignore */
  }
}

export interface ParsedOsCommand {
  action: OsAction;
  /** Short confirmation line the caller can show to the user. */
  reply: string;
}

function normalizeUrlInput(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^https?:\/\/\S+$/i.test(s)) return s;
  if (/^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(s) && !/\s/.test(s)) return `https://${s}`;
  return null;
}

/**
 * Parse a short natural-language command typed into an AI app or the
 * quick command bar. Returns null when the text is ordinary chit-chat
 * (the caller should handle it with its normal chat flow).
 */
const BARE_VERBS = new Set(["変えて", "切り替えて", "変更", "変更して", "して", "ランダム", "おまかせ", "かえて"]);

export function parseOsCommand(text: string): ParsedOsCommand | null {
  const raw = text.trim();
  if (!raw) return null;

  // 1) Note writing: "メモ帳に書いて: 買い物リスト" / "メモ 牛乳を買う"
  const noteMatch = raw.match(/^(?:メモ帳|メモ)(?:に|へ)?\s*(?:書いて|追記して|保存して)?[\s:：]+([\s\S]+)$/);
  if (noteMatch) {
    const body = noteMatch[1].trim();
    if (!body) return null;
    return {
      action: { type: "note", text: body, title: body.split(/\n/)[0].slice(0, 24) || "メモ" },
      reply: `メモ帳に「${body.split(/\n/)[0].slice(0, 30)}」を書いておきます。`,
    };
  }
  const enNote = raw.match(/^(?:note|memo)\s*[:：]\s*([\s\S]+)$/i);
  if (enNote) {
    const body = enNote[1].trim();
    if (!body) return null;
    return {
      action: { type: "note", text: body, title: body.split(/\n/)[0].slice(0, 24) || "メモ" },
      reply: `メモ帳に「${body.split(/\n/)[0].slice(0, 30)}」を書いておきます。`,
    };
  }

  // 2) Raw URL directly → open in the in-OS (Wisp proxy) browser.
  const directUrl = normalizeUrlInput(raw);
  if (directUrl) {
    return {
      action: { type: "open-url", url: directUrl },
      reply: `${directUrl} をブラウザで開きます。`,
    };
  }

  // 3) "ブラウザで example.com を開いて" / "open https://..."
  const openMatch = raw.match(/^(?:ブラウザで|ブラウザ|open)\s+(.+?)(?:を)?(?:開いて|開く|表示して)?$/i);
  if (openMatch) {
    const candidate = openMatch[1].trim().replace(/^「|」$/g, "");
    const url = normalizeUrlInput(candidate);
    if (url) {
      return { action: { type: "open-url", url }, reply: `${url} をブラウザで開きます。` };
    }
  }

  // 4) Sound effects on / off
  const soundMatch = raw.match(/^(?:効果音|サウンド)(?:を)?\s*(オン|オフ|on|off)(?:に)?$/i);
  if (soundMatch) {
    const on = /オン|on/i.test(soundMatch[1]);
    return {
      action: { type: "sound", on },
      reply: `システム効果音を${on ? "オン" : "オフ"}にしました。`,
    };
  }

  // 5) Skin switch: "スキン サイバー" / "OSスキンをレトロに変えて"
  const skinMatch = raw.match(/^(?:OS\s*)?スキン(?:を|に)?\s*(.+?)(?:に|へ)?(?:変えて|切り替えて|して)?$/i);
  if (skinMatch) {
    const q = skinMatch[1].trim();
    if (BARE_VERBS.has(q)) return null;
    return { action: { type: "skin", skin: q }, reply: `スキンを「${q}」に切り替えます。` };
  }

  // 6) Theme switch: "テーマ macOS" / "デザインをWindows 11に変えて"
  const themeMatch = raw.match(/^(?:テーマ|デザイン|着せ替え)(?:を|に)?\s*(.+?)(?:に|へ)?(?:変えて|切り替えて|して)?$/i);
  if (themeMatch) {
    const q = themeMatch[1].trim();
    if (BARE_VERBS.has(q)) return null;
    return { action: { type: "theme", theme: q }, reply: `テーマを「${q}」に切り替えます。` };
  }

  // 7) Wallpaper switch: "壁紙 オーロラ" / "壁紙を夜桜に変えて"
  const wpMatch = raw.match(/^(?:壁紙|背景)(?:を|に)?\s*(.+?)(?:に|へ)?(?:変えて|切り替えて|して)?$/i);
  if (wpMatch) {
    const q = wpMatch[1].trim();
    if (BARE_VERBS.has(q)) return null;
    return { action: { type: "wallpaper", wallpaperId: q }, reply: `壁紙を「${q}」に切り替えます。` };
  }

  // 8) App launch: "メモ帳を開いて" / "設定 起動" / "アプリ: 電卓"
  const appMatch = raw.match(/^(.+?)(?:を|アプリを)?(?:開いて|起動して|起動して|起動|開いてくれ|開く)$/);
  if (appMatch) {
    const name = appMatch[1].trim().replace(/^(?:アプリ\s*[:：]?\s*)/, "");
    if (name && name.length <= 24) {
      return { action: { type: "open-app-name", name }, reply: `「${name}」を開きます。` };
    }
  }
  const appColon = raw.match(/^(?:アプリ|app)\s*[:：]\s*(.+)$/i);
  if (appColon) {
    const name = appColon[1].trim();
    return { action: { type: "open-app-name", name }, reply: `「${name}」を開きます。` };
  }

  return null;
}
