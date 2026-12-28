/**
 * AI コンシェルジュの意図エンジン (Wave 9 の理解層を拡張, 2026-12-16).
 *
 * Pure parser: takes the raw user sentence plus a snapshot of the
 * world it may act on (app catalog names, open windows, current
 * font scale) and returns a structured action + the Japanese reply
 * sentence (the reply doubles as the i18n key, exactly like the
 * rest of the OS: the component wraps it in t()).
 *
 * Design rules (owner + design memo):
 *  - Only reversible operations are offered: open / close / focus
 *    windows, change appearance settings, lock. Nothing destructive
 *    (delete / reset / send) is ever executed — those requests get
 *    an honest "できません" reply instead of a fake success.
 *  - Matching is generous about phrasing (polite / casual / clipped
 *    app names / kana & long-vowel variation) but conservative
 *    about acting: short names need an explicit request verb, and
 *    the longest match always wins so ブラックジャック never opens
 *    the browser via its ブラ prefix.
 *  - When nothing matches, the reply lists what CAN be done and,
 *    when a near miss exists, suggests the closest app by name
 *    without opening it.
 */

import { normalizeSearchText, searchVariants } from "./searchNormalize";

/* ------------------------------------------------------------------ */
/* Catalog                                                             */
/* ------------------------------------------------------------------ */

export interface ConciergeAppEntry {
  id: string;
  /** Every spoken/written name this app answers to, best first. */
  names: string[];
}

interface NormName {
  /** Normalised (kana-folded, lower-cased, space-free). */
  norm: string;
  /** Same with the long-vowel mark removed (マネージャ≒マネージャー). */
  bare: string;
  /** True when the name comes from the app's own title. */
  fromTitle: boolean;
}

interface NormEntry {
  id: string;
  names: NormName[];
}

const stripSpaces = (s: string) => s.replace(/\s+/g, "");
const bareOf = (s: string) => s.replace(/ー/g, "");

function normName(raw: string, fromTitle: boolean): NormName | null {
  const norm = stripSpaces(normalizeSearchText(raw));
  if (!norm) return null;
  return { norm, bare: bareOf(norm), fromTitle };
}

/** Split a compound title (時計・タイマー, サイコロ＆ルーレット) into
 *  its parts so each part is itself a spoken name. */
function titleParts(title: string): string[] {
  return title
    .split(/[・/／&＆、,]/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2);
}

export function buildConciergeIndex(
  apps: { id: string; title: string; localizedTitle: string; aliases?: string[] }[],
): NormEntry[] {
  return apps.map((app) => {
    const names: NormName[] = [];
    const push = (raw: string, fromTitle: boolean) => {
      const n = normName(raw, fromTitle);
      if (n && !names.some((x) => x.norm === n.norm)) names.push(n);
    };
    push(app.localizedTitle, true);
    push(app.title, true);
    for (const part of titleParts(app.localizedTitle)) push(part, true);
    for (const part of titleParts(app.title)) push(part, true);
    push(app.id, false);
    for (const a of app.aliases ?? []) push(a, false);
    return { id: app.id, names };
  });
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

export type ConciergeAction =
  | { kind: "open"; appId: string }
  | { kind: "openMany"; appIds: string[]; storeAppId?: string }
  | { kind: "openStore"; appId: string }
  | { kind: "openSettings"; concept?: string }
  | { kind: "close"; appId: string }
  | { kind: "closeAll" }
  | { kind: "minimize"; appId: string }
  | { kind: "minimizeAll" }
  | { kind: "restoreAll" }
  | { kind: "maximize"; appId: string }
  | { kind: "focus"; appId: string }
  | { kind: "theme"; theme: string }
  | { kind: "wallpaper"; wallpaperId: string }
  | { kind: "setting"; patch: Record<string, unknown> }
  | { kind: "addTodo"; text: string }
  | { kind: "note"; text: string }
  | { kind: "routine"; routineId: string }
  | { kind: "lock" }
  | { kind: "none" };

export interface ConciergeResult {
  action: ConciergeAction;
  /** Japanese reply sentence (i18n key). */
  reply: string;
  /** Placeholder values for the reply (e.g. {title}). */
  params?: Record<string, string>;
}

/** Current appearance state, for state questions (「今のテーマは？」).
 *  All fields optional: a missing value is answered honestly
 *  ("取得できませんでした") instead of guessed. */
export interface ConciergeStateInfo {
  themeId?: string;
  themeName?: string;
  wallpaperId?: string;
  wallpaperName?: string;
  /** Effective (system-resolved) colour scheme. */
  colorScheme?: "dark" | "light";
}

/** Facts about this device / OS, for self questions
 *  (「自分の性能は？」). Only values the browser actually
 *  exposes are filled in; the rest are omitted from the reply. */
export interface ConciergeSelfInfo {
  releaseLabel?: string;
  appCount?: number;
  cores?: number;
  memoryGB?: number;
  screen?: string;
  language?: string;
  online?: boolean;
}

/** Live user data the component read for this request
 *  (todo / calendar / battery / storage questions). */
export interface ConciergeDataInfo {
  todoOpenCount?: number;
  todoTop?: string[];
  todayEvents?: string[];
  batteryPct?: number;
  batteryCharging?: boolean;
  storageFreePct?: number;
}

export interface ConciergeContext {
  index: NormEntry[];
  /** appId -> display title, for replies. */
  titleOf: (appId: string) => string;
  /** App ids that currently have an open window. */
  openAppIds: string[];
  /** Subset of openAppIds whose windows are minimized. */
  minimizedAppIds?: string[];
  /** Current font scale, for 文字を大きく/小さく. */
  fontScale: number;
  /** Installed app ids. When provided, "open" intents for apps
   *  that are NOT installed are diverted to the store page for
   *  that app instead of launching it (2026-12-17, owner
   *  report: the concierge could launch uninstalled apps). */
  installedAppIds?: string[];
  state?: ConciergeStateInfo;
  self?: ConciergeSelfInfo;
  data?: ConciergeDataInfo;
  /** genre key -> app ids, for category / recommendation
   *  questions (「ゲーム系のアプリある？」). */
  genres?: Record<string, string[]>;
  /** Saved routines (2026-12-18, A-1), for 「○○ルーチンを
   *  実行して」. Supplied by the component from lib/routines. */
  routines?: { id: string; name: string }[];
}

/* ------------------------------------------------------------------ */
/* Request-verb vocabulary                                             */
/* ------------------------------------------------------------------ */

const OPEN_VERB =
  /開いて|開けて|ひらいて|開く|開け|起動|立ち上げ|立ちあげ|スタート|すたーと|start|open|見せて|見たい|出して|表示して|表示|使いたい|使って|やりたい|やって|したい|して|ください|下さい|お願い|頼む|かけて|かけ|教えて|おしえて|へ行|に行きたい|いきたい|行って|開/;
const CLOSE_VERB = /閉じて|閉める|閉じ|とじて|消して|終了|おわ|終わ|やめて|close/;
const MIN_VERB = /最小化|小さくして|隠して|しまって|しまう|最小/;
const MAX_VERB = /最大化|大きくして|全画面|フルスクリーン|ふるすくりーん|最大/;
const FOCUS_VERB = /に戻って|に戻る|へ戻って|切り替えて|切り替え|前面|前に出して|アクティブ|あくてぃぶ/;
/** Unambiguous "open it" verbs only (no polite endings) — used to
 *  veto bare-name theme/wallpaper matches: 「Chrome開いて」 is a
 *  request for the browser, never a theme change. */
const HARD_OPEN = /開いて|開けて|ひらいて|開く|開け|起動|見せて|出して|表示して|表示/;

/* ------------------------------------------------------------------ */
/* App matching                                                        */
/* ------------------------------------------------------------------ */

interface Match {
  appId: string;
  name: NormName;
  /** The input variant the name was found in (for removal). */
  matchedText: string;
  at: number;
  /** Length of the text that matched (norm or bare form). */
  matchedLen: number;
}

function inputVariants(raw: string): string[] {
  const base = stripSpaces(normalizeSearchText(raw));
  const out = [base, bareOf(base)];
  // Romaji-typed input ("eadoro hiraite") gets a kana reading too.
  for (const v of searchVariants(raw.replace(/\s+/g, ""))) {
    const s = stripSpaces(v);
    if (!out.includes(s)) out.push(s);
    const b = bareOf(s);
    if (!out.includes(b)) out.push(b);
  }
  return out.filter(Boolean);
}

/** A name is usable when it is long enough to be unambiguous, or —
 *  for 2-char names — when the sentence carries a request verb. */
function nameUsable(name: NormName, hasVerb: boolean): boolean {
  const len = name.norm.length;
  if (len >= 3) return true;
  if (len === 2) return hasVerb;
  return false; // 1-char names (the "x" app id!) never match by containment
}

function findMatch(
  variants: string[],
  entries: NormEntry[],
  hasVerb: boolean,
): Match | null {
  let best: Match | null = null;
  let bestScore = -1;
  for (const entry of entries) {
    for (const name of entry.names) {
      if (!nameUsable(name, hasVerb)) continue;
      for (const v of variants) {
        const atNorm = v.indexOf(name.norm);
        const atBare = name.bare !== name.norm ? v.indexOf(name.bare) : -1;
        const hitAt = atNorm >= 0 ? atNorm : atBare;
        if (hitAt < 0) continue;
        // Longest name wins; title names beat aliases on ties.
        const score = name.norm.length * 10 + (name.fromTitle ? 3 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = {
            appId: entry.id,
            name,
            matchedText: v,
            at: hitAt,
            matchedLen: atNorm >= 0 ? name.norm.length : name.bare.length,
          };
        }
      }
    }
  }
  return best;
}

/** Near-miss suggestion for the fallback reply: an app whose name
 *  shares a ≥2-char prefix with some word of the request. Never
 *  acted on — only mentioned. */
function findSuggestion(variants: string[], entries: NormEntry[]): string | null {
  const v = variants[0];
  if (!v || v.length < 2) return null;
  let bestId: string | null = null;
  let bestLen = 1;
  for (const entry of entries) {
    for (const name of entry.names) {
      if (name.norm.length < 2) continue;
      let common = 0;
      // Longest common substring of length>=2 anchored anywhere is
      // overkill; use shared prefix against every position.
      for (let i = 0; i + 1 < v.length; i++) {
        const two = v.slice(i, i + 2);
        if (name.norm.startsWith(two) || name.norm.includes(two)) {
          common = 2;
          break;
        }
      }
      if (common > bestLen) {
        bestLen = common;
        bestId = entry.id;
      }
    }
  }
  return bestId;
}

/* ------------------------------------------------------------------ */
/* Arithmetic                                                          */
/* ------------------------------------------------------------------ */

function evalExpr(src: string): number | null {
  const s = src.replace(/\s+/g, "").replace(/%/g, "/100");
  if (!/^[\d+\-*/().]+$/.test(s) || !/[+\-*/]/.test(s)) return null;
  let i = 0;
  const peek = () => s[i];
  function parseExpr(): number {
    let v = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = s[i++];
      const rhs = parseTerm();
      v = op === "+" ? v + rhs : v - rhs;
    }
    return v;
  }
  function parseTerm(): number {
    let v = parseFactor();
    while (peek() === "*" || peek() === "/") {
      const op = s[i++];
      const rhs = parseFactor();
      v = op === "*" ? v * rhs : v / rhs;
    }
    return v;
  }
  function parseFactor(): number {
    if (peek() === "(") {
      i++;
      const v = parseExpr();
      if (peek() === ")") i++;
      return v;
    }
    if (peek() === "-") {
      i++;
      return -parseFactor();
    }
    const m = /^[\d.]+/.exec(s.slice(i));
    if (!m) throw new Error("num");
    i += m[0].length;
    return Number(m[0]);
  }
  try {
    const v = parseExpr();
    if (i !== s.length || !Number.isFinite(v)) return null;
    return Math.round(v * 1e10) / 1e10;
  } catch {
    return null;
  }
}

const NUM = "(\\d+(?:\\.\\d+)?)";

function tryCalc(raw: string): ConciergeResult | null {
  // The letter x between digits is a multiplication sign too
  // ("100x111" must work exactly like "100×111"): the old parser
  // only knew × / ✕, so x-typed sums fell through to "対応して
  // いません". Normalise it before every pattern below.
  const text = raw.trim().replace(/(\d)\s*[xX✕ｘ]\s*(?=\d)/g, "$1×");
  // "A たす B" style word arithmetic.
  const wordOps: [RegExp, string][] = [
    [new RegExp(`^${NUM}\\s*(?:たす|足す|プラス|\\+)\\s*${NUM}`), "+"],
    [new RegExp(`^${NUM}\\s*(?:ひく|引く|マイナス|\\-)\\s*${NUM}`), "-"],
    [new RegExp(`^${NUM}\\s*(?:かける|掛ける|×|\\*)\\s*${NUM}`), "*"],
    [new RegExp(`^${NUM}\\s*(?:わる|割る|÷|/)\\s*${NUM}`), "/"],
  ];
  for (const [re, op] of wordOps) {
    const m = re.exec(text);
    if (m) {
      const v = evalExpr(`${m[1]}${op}${m[2]}`);
      if (v !== null)
        return { action: { kind: "none" }, reply: "{expr} = {value}", params: { expr: `${m[1]} ${op === "+" ? "+" : op === "-" ? "−" : op === "*" ? "×" : "÷"} ${m[2]}`, value: String(v) } };
    }
  }
  // "A を B で割る"
  const waru = new RegExp(`^${NUM}\\s*を\\s*${NUM}\\s*で\\s*(?:割る|わる)`).exec(text);
  if (waru) {
    const v = evalExpr(`${waru[1]}/${waru[2]}`);
    if (v !== null)
      return { action: { kind: "none" }, reply: "{expr} = {value}", params: { expr: `${waru[1]} ÷ ${waru[2]}`, value: String(v) } };
  }
  // "X の Y %" / "X の Y パーセント"
  const pct = new RegExp(`^${NUM}\\s*の\\s*${NUM}\\s*(?:%|パーセント|％)`).exec(text);
  if (pct) {
    const v = Math.round(((Number(pct[1]) * Number(pct[2])) / 100) * 1e10) / 1e10;
    return { action: { kind: "none" }, reply: "{expr} = {value}", params: { expr: `${pct[1]} の ${pct[2]}%`, value: String(v) } };
  }
  // "X の Y 割引(き)" → price after discount.
  const wari = new RegExp(`^${NUM}\\s*(?:円)?\\s*の\\s*${NUM}\\s*割引`).exec(text);
  if (wari) {
    const v = Math.round(Number(wari[1]) * (1 - Number(wari[2]) / 10) * 1e10) / 1e10;
    return { action: { kind: "none" }, reply: "{expr} = {value}", params: { expr: `${wari[1]} の ${wari[2]}割引`, value: String(v) } };
  }
  // Bare arithmetic string (123×45, 100+200は？ …).
  if (/[\d]/.test(text) && /[+\-*/×÷]/.test(text)) {
    const cleaned = text
      .replace(/×/g, "*")
      .replace(/÷/g, "/")
      .replace(/[は=＝?？。]/g, "")
      .replace(/(です|だよ|になる|を計算して|計算して|を解いて)$/g, "");
    const v = evalExpr(cleaned);
    if (v !== null)
      return { action: { kind: "none" }, reply: "{expr} = {value}", params: { expr: text.replace(/[?？]$/, ""), value: String(v) } };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Theme / wallpaper alias tables                                      */
/* ------------------------------------------------------------------ */

const THEME_ALIASES: Record<string, string> = {
  mac: "macos",
  macos: "macos",
  マック: "macos",
  まっく: "macos",
  windows11: "win11",
  win11: "win11",
  ウィンドウズ11: "win11",
  windows10: "win10",
  win10: "win10",
  ウィンドウズ10: "win10",
  windows95: "win95",
  win95: "win95",
  ウィンドウズ95: "win95",
  レトロ: "win95",
  れとろ: "win95",
  cyber: "cyber",
  cyberpunk: "cyber",
  サイバー: "cyber",
  サイバーパンク: "cyber",
  さいばー: "cyber",
  windows: "win11",
  ウィンドウズ: "win11",
  うぃんどうず: "win11",
  ubuntu: "ubuntu",
  ウブントゥ: "ubuntu",
  うぶんとぅ: "ubuntu",
  chromeos: "chromeos",
  クロームos: "chromeos",
  クローム: "chromeos",
  くろーむ: "chromeos",
  ipad: "ios",
  ipados: "ios",
  あいぱっど: "ios",
  iphone: "iphone",
  ios: "iphone",
  あいふぉん: "iphone",
  androidtablet: "androidtab",
  android: "android",
  アンドロイド: "android",
  あんどろいど: "android",
};

export const THEME_NAMES: Record<string, string> = {
  win10: "Windows 10",
  win11: "Windows 11",
  macos: "macOS",
  ubuntu: "Ubuntu",
  chromeos: "ChromeOS",
  ios: "iPadOS",
  iphone: "iOS",
  android: "Android",
  androidtab: "Android Tablet",
  win95: "Windows 95",
  cyber: "Cyberpunk",
};

/** Strong names work on their own; weak ones need the word 壁紙. */
const WALLPAPER_STRONG: Record<string, string> = {
  夕焼け: "sunset",
  ゆうやけ: "sunset",
  夕日: "sunset",
  サンセット: "sunset",
  桜: "sakura",
  さくら: "sakura",
  森: "forest",
  フォレスト: "forest",
  海: "ocean",
  オーシャン: "ocean",
  モノクロ: "mono",
  モノクローム: "mono",
  白黒: "mono",
  パステル: "pastel",
  ミッドナイト: "midnight",
  ブルーム: "bloom",
  ヒーロー: "hero",
  マックウェーブ: "macwave",
  プラム: "plum",
  真夜中: "midnight",
};
const WALLPAPER_WEAK: Record<string, string> = {
  夜: "midnight",
  青: "hero",
  ブルー: "hero",
  波: "macwave",
  花: "bloom",
  紫: "plum",
  なす: "plum",
  緑: "forest",
  みどり: "forest",
  ピンク: "sakura",
  淡い: "pastel",
  明るい: "pastel",
};

/* ------------------------------------------------------------------ */
/* Settings toggles                                                    */
/* ------------------------------------------------------------------ */

interface ToggleDef {
  key: string;
  /** Feature keywords (normalised). */
  words: string[];
  label: string;
}

const TOGGLES: ToggleDef[] = [
  { key: "nightLight", words: ["夜間モード", "ナイトライト", "ナイトモード", "目に優しく", "目にやさしく", "ブルーライト"], label: "夜間モード" },
  { key: "sfxEnabled", words: ["効果音", "サウンドエフェクト", "サウンド"], label: "効果音" },
  { key: "desktopWidgets", words: ["ウィジェット", "うぃじぇっと"], label: "デスクトップウィジェット" },
  { key: "hidePopups", words: ["ポップアップ", "お知らせカード", "案内カード"], label: "案内ポップアップ" },
  { key: "reduceMotion", words: ["動きを減らす", "アニメーションを減らす", "モーション軽減", "動きの軽減"], label: "動きの軽減" },
  { key: "highContrast", words: ["ハイコントラスト", "コントラスト"], label: "ハイコントラスト" },
  { key: "reduceTransparency", words: ["透明度", "すりガラス"], label: "透明度の軽減" },
  { key: "showSeconds", words: ["秒表示", "秒を出す", "秒数"], label: "時計の秒表示" },
  { key: "restoreWindows", words: ["ウィンドウ復元", "セッション復元", "前回の復元"], label: "起動時のウィンドウ復元" },
];

const OFF_WORD = /消して|切って|オフ|おふ|off|無効|非表示|やめて|止めて|外して|なくして|いらない|オフに|おふに/;
const ON_WORD = /つけて|付けて|入れて|オン|おん|on|有効|表示して|表示|出して|にして|して|有効に/;

/** Wallpaper preset ids in Settings order (lib/settings
 *  WALLPAPERS), for 「次の壁紙」/ランダム. Ids are stable; the
 *  display name is resolved by the component from the same
 *  preset list. */
const WALLPAPER_ORDER = [
  "midnight",
  "sunset",
  "forest",
  "sakura",
  "mono",
  "ocean",
  "hero",
  "bloom",
  "macwave",
  "plum",
  "pastel",
];

/** Spoken category words -> registry genre keys, for
 *  「ゲーム系のアプリある？」/おすすめ questions. */
const GENRE_WORDS: { words: string[]; genre: string; label: string }[] = [
  { words: ["げーむ", "ゲーム"], genre: "game", label: "ゲーム" },
  { words: ["お金", "家計", "かね"], genre: "money", label: "お金" },
  { words: ["計算", "けいさん"], genre: "calc", label: "計算" },
  { words: ["健康", "けんこう"], genre: "health", label: "健康" },
  { words: ["音楽", "おんがく"], genre: "music", label: "音楽" },
  { words: ["画像", "写真", "がぞう"], genre: "image", label: "画像・写真" },
  { words: ["てきすと", "テキスト", "文書"], genre: "text", label: "テキスト" },
  { words: ["開発", "かいはつ", "プログラミング"], genre: "dev", label: "開発" },
  { words: ["学習", "勉強", "がくしゅう", "べんきょう"], genre: "learn", label: "学習" },
  { words: ["時計", "予定", "とけい"], genre: "time", label: "時計・予定" },
  { words: ["くらし", "生活"], genre: "life", label: "くらし" },
  { words: ["お楽しみ", "おたのしみ", "暇つぶし", "ひまつぶし"], genre: "fun", label: "お楽しみ" },
  { words: ["しすてむ", "システム"], genre: "system", label: "システム" },
];

/** Settings-section concepts for 「設定の○○を開いて」. The
 *  component maps the concept to the active theme's settings
 *  page (lib/storeIntent). */
const SETTINGS_CONCEPTS: { words: string[]; concept: string; label: string }[] = [
  { words: ["外観", "がいかん", "見た目"], concept: "appearance", label: "外観" },
  { words: ["壁紙", "かべがみ"], concept: "wallpaper", label: "壁紙" },
  { words: ["あかうんと", "アカウント"], concept: "account", label: "アカウント" },
  { words: ["すとれーじ", "ストレージ", "容量"], concept: "storage", label: "ストレージ" },
  { words: ["あくせしびりてぃ", "アクセシビリティ"], concept: "accessibility", label: "アクセシビリティ" },
  { words: ["ぷらいばしー", "プライバシー"], concept: "privacy", label: "プライバシーとセキュリティ" },
  { words: ["開発者", "かいはつしゃ"], concept: "developer", label: "開発者" },
  { words: ["時刻", "言語", "じこく", "げんご"], concept: "timelang", label: "時刻と言語" },
  { words: ["画面表示", "でぃすぷれい", "ディスプレイ", "明るさ"], concept: "display", label: "画面表示" },
  { words: ["あぷり", "アプリ"], concept: "apps", label: "アプリ" },
];

/* ------------------------------------------------------------------ */
/* Main parser                                                         */
/* ------------------------------------------------------------------ */

const CAPABILITY_REPLY =
  "すみません、まだその頼み方には対応していません。OSのことなら何でもお聞きください。できること：アプリを開く・閉じる（「エアドロ開いて」「Linuxを閉じて」）、テーマ・壁紙の変更、今の状態を聞く（「今のテーマは？」）、今日の予定・やることの確認、やることやメモの追加、サイコロやコイン投げ、計算、時刻、ロック。詳しくは「何ができる？」と聞いてください。";

export function parseConciergeRequest(raw: string, ctx: ConciergeContext): ConciergeResult {
  const text = raw.trim();
  // NOTE: `norm` is kana-folded by normalizeSearchText (katakana
  // becomes hiragana), so every regex tested against it must use
  // the hiragana form of katakana words (ダーク→だーく, ロック→
  // ろっく, テーマ→てーま). Regexes tested against the raw `text`
  // (calculation, search) keep their natural spelling.
  const norm = stripSpaces(normalizeSearchText(text));
  const variants = inputVariants(text);
  const none = (reply: string, params?: Record<string, string>): ConciergeResult => ({
    action: { kind: "none" },
    reply,
    params,
  });

  /* Installed-app gate (2026-12-17): an "open" intent for an app
   * that is not installed must NOT launch it — the reply says so
   * honestly and the action sends the user to that app's store
   * page instead, where the install button is one tap away. */
  const isInstalled = (id: string) =>
    !ctx.installedAppIds || ctx.installedAppIds.includes(id);
  const openOrStore = (appId: string): ConciergeResult =>
    isInstalled(appId)
      ? {
          action: { kind: "open", appId },
          reply: "「{title}」を開きました",
          params: { title: ctx.titleOf(appId) },
        }
      : {
          action: { kind: "openStore", appId },
          reply: "「{title}」はまだインストールされていません。アプリストアでそのページを開きました",
          params: { title: ctx.titleOf(appId) },
        };

  if (!text) return none(CAPABILITY_REPLY);

  /* Greetings / social phrases (2026-12-18, owner report: 「よろ
   * しくお願いします」 got the "not supported yet" fallback).
   * Social inputs get a warm social reply, never the capability
   * fallback. Matching runs on a punctuation-stripped copy so
   * ！/。/〜 and elongation (おはよー, ありがとー) don't matter,
   * and the length cap keeps real requests that merely contain a
   * greeting word falling through to the real intents below.
   * Replies vary a little by phrasing (a stable pick per input, so
   * the same phrase always earns the same reply). */
  const social = norm.replace(/[！!？?。、・〜~…]+/g, "");
  if (social.length <= 16) {
    const pick = (arr: string[]): string => {
      let h = 0;
      for (let i = 0; i < social.length; i++) h = (h * 31 + social.charCodeAt(i)) >>> 0;
      return arr[h % arr.length];
    };
    if (/よろしく|宜しく/.test(social)) {
      return none(pick([
        "よろしくお願いします！何かお手伝いできることがあれば、気軽に声をかけてください。",
        "よろしくお願いします！アプリを開いたり設定を変えたり、お手伝いしますよ。",
        "こちらこそ、よろしくお願いします！困ったことがあれば何でも聞いてください。",
      ]));
    }
    if (/はじめまして|初めまして/.test(social)) {
      return none(pick([
        "はじめまして！私はこの端末のコンシェルジュです。よろしくお願いします。",
        "はじめまして！OSのことなら何でもお聞きください。よろしくお願いします。",
      ]));
    }
    if (/^おはよ/.test(social)) {
      return none(pick([
        "おはようございます！今日もいい日にしましょう。何かお手伝いしましょうか？",
        "おはようございます！今日の予定や天気、気になることがあれば聞いてください。",
      ]));
    }
    if (/^こんばんは/.test(social)) {
      return none(pick([
        "こんばんは！夜の時間もお手伝いします。何かありますか？",
        "こんばんは！おつかれさまです。何かお手伝いしましょうか？",
      ]));
    }
    if (/^(こんにちは|こんちは|やあ|はろー|hello|hi)/.test(social)) {
      return none(pick([
        "こんにちは！ OSのことなら何でもお聞きください。アプリを開いたり、テーマや壁紙を変えたり、計算したりできます。",
        "こんにちは！何かお手伝いできることはありますか？",
      ]));
    }
    if (/ありがとう|ありがと|さんきゅー|thank/.test(social)) {
      return none(pick([
        "どういたしまして。他にもあったら言ってください。",
        "どういたしまして！いつでも声をかけてください。",
        "どういたしまして。お役に立ててうれしいです。他にもあればどうぞ。",
      ]));
    }
    if (/おつかれ|お疲れ/.test(social)) {
      return none(pick([
        "おつかれさまです！少しでも楽になるお手伝いができればうれしいです。",
        "おつかれさまです。何かあれば気軽にどうぞ。",
      ]));
    }
    if (/おやすみ/.test(social)) {
      return none(pick([
        "おやすみなさい。ゆっくり休んでくださいね。",
        "おやすみなさい！また明日、声をかけてください。",
      ]));
    }
    if (/ばいばい|バイバイ|またね|またあした|また明日|さようなら|じゃあね|じゃね/.test(social)) {
      return none(pick([
        "またいつでも声をかけてください。待ってます！",
        "はい、またどうぞ。いつでもお手伝いします。",
      ]));
    }
    if (/^(どうも|すみません|ごめん|ごめんなさい)$/.test(social)) {
      return none("いえいえ、気にしないでください。他にもあればどうぞ。");
    }
  }

  /* Help. */
  if (/何ができる|なにができる|できること|使い方|つかいかた|へるぷ|help|何ができ/.test(norm)) {
    return none("OSのことなら何でもお聞きください。できること：アプリを開く・閉じる・最小化（「全部最小化して」「全部元に戻して」）、テーマ・壁紙の変更（おまかせ・次の壁紙も）、今の状態を聞く（「今のテーマは？」「ダークモードになってる？」「文字の大きさは？」）、自分の性能や端末情報（「自分の性能は？」）、今日の予定・やることの確認と追加（「やることに○○を追加して」）、メモに書く（「メモに○○と書いて」）、設定の項目を直接開く（「設定の壁紙を開いて」）、おすすめ・カテゴリ別のアプリ紹介、サイコロ・コイン投げ・ランダムな数字、バッテリーやストレージの空き確認、タイマー、計算（「123×45は？」「100たす200」）、時刻・日付、ロック、ルーチンの実行（「○○ルーチンを実行して」）。削除や送信のような取り返しのつかない操作はできません。");
  }

  /* Unlock is never offered (security) — say so honestly, before
   * the lock intent below can misfire on the word ロック. */
  if (/ろっく解除|あんろっく|unlock|ろっくを解/.test(norm)) {
    return none("ロックの解除は安全のため私からはできません。ロック画面でいつもの方法で解除してください。");
  }

  /* Calculation. */
  const calc = tryCalc(text);
  if (calc) return calc;

  /* Routines (2026-12-18, A-1): 「○○ルーチンを実行して」 runs
   * the named routine; 「ルーチンを開いて」 falls through to the
   * app matching below (the Routines app itself). Name matching
   * uses the same normalisation as the rest of the parser
   * (katakana folded to hiragana, long-vowel marks optional). */
  if (ctx.routines && ctx.routines.length > 0 && /るーちん|るうちん|routine/.test(norm)) {
    const bareNorm = norm.replace(/ー/g, "");
    const hit = ctx.routines.find((r) => {
      const rn = stripSpaces(normalizeSearchText(r.name)).replace(/ー/g, "");
      return rn.length > 0 && bareNorm.includes(rn);
    });
    if (hit && /実行|じっこう|動かして|うごかして|やって|して|お願い|頼む|はじめて|始めて/.test(norm)) {
      return {
        action: { kind: "routine", routineId: hit.id },
        reply: "ルーチン「{name}」を実行しました",
        params: { name: hit.name },
      };
    }
    if (hit) {
      return none(
        "ルーチン「{name}」があります。実行するときは「{name}ルーチンを実行して」と言ってください",
        { name: hit.name },
      );
    }
  }

  /* ---- Questions about current state / self / live data ----
   * (2026-12-17, owner reports: 「今のテーマは」 fell into the
   * theme-CHANGE flow and asked which theme to switch to, and
   * 「自分の性能は？」 got "対応していません".) Interrogative
   * forms win over change commands: a question marker plus NO
   * change verb means "tell me the current value". A concrete
   * name or a change verb keeps the old change behaviour. */
  const isQuestion =
    /は？|？|\?|は何|はなに|教えて|おしえて|どっち|どちら|ですか|状態|今の|いまの|現在|げんざい|なってる|残ってる|のこってる/.test(
      norm,
    );
  const wantsChange =
    /にして|に変えて|変えて|つけて|消して|切って|入れて|大きくして|小さくして|戻して|変更/.test(norm);
  if (isQuestion && !wantsChange) {
    if (/てーま|theme|見た目|デザイン/.test(norm)) {
      return none(
        ctx.state?.themeName
          ? "今のテーマは {name} です"
          : "今のテーマは取得できませんでした",
        ctx.state?.themeName ? { name: ctx.state.themeName } : undefined,
      );
    }
    if (/壁紙|かべがみ|背景/.test(norm)) {
      return none(
        ctx.state?.wallpaperName
          ? "今の壁紙は {name} です"
          : "今の壁紙は取得できませんでした",
        ctx.state?.wallpaperName ? { name: ctx.state.wallpaperName } : undefined,
      );
    }
    if (/だーく|らいと|暗い|明るい/.test(norm)) {
      if (ctx.state?.colorScheme === "dark") return none("今はダークモードです");
      if (ctx.state?.colorScheme === "light") return none("今はライトモードです");
      return none("今の画面モードは取得できませんでした");
    }
    if (/文字|ふぉんと/.test(norm) && /大きさ|サイズ|さ|いず/.test(norm)) {
      return none("文字の大きさは標準の {pct}% です", {
        pct: String(Math.round(ctx.fontScale * 100)),
      });
    }
  }

  /* Self / device questions. */
  if (/ばーじょん|version/.test(norm)) {
    return none(
      ctx.self?.releaseLabel
        ? "Web OS の今のリリースは {label} です。私は端末の中で動くルールエンジンです"
        : "バージョン情報は取得できませんでした",
      ctx.self?.releaseLabel ? { label: ctx.self.releaseLabel } : undefined,
    );
  }
  if (/あぷり/.test(norm) && /何本|いくつ|何個|かず|数え/.test(norm)) {
    return none(
      ctx.self?.appCount !== undefined
        ? "使えるアプリは全部で {n} 本です"
        : "アプリの数は取得できませんでした",
      ctx.self?.appCount !== undefined ? { n: String(ctx.self.appCount) } : undefined,
    );
  }
  if (
    /性能|すぺっく|自分のこと|あなたについて|君について|きみについて|自己紹介|あなたは誰|君は誰|この端末|端末の情報|でばいす情報|デバイス情報/.test(
      norm,
    )
  ) {
    const s = ctx.self;
    const parts: string[] = [];
    if (s?.releaseLabel) parts.push(`Web OS（リリース ${s.releaseLabel}）`);
    if (s?.appCount !== undefined) parts.push(`使えるアプリは ${s.appCount} 本`);
    if (s?.cores !== undefined) parts.push(`CPUコアは ${s.cores} 個`);
    if (s?.memoryGB !== undefined) parts.push(`メモリの目安は約 ${s.memoryGB} GB`);
    if (s?.screen) parts.push(`画面は ${s.screen}`);
    if (s?.language) parts.push(`言語は ${s.language}`);
    if (s?.online !== undefined) parts.push(s.online ? "いまオンラインです" : "いまオフラインです");
    return none(
      parts.length > 0
        ? `私は端末の中で動くルールエンジン（AIコンシェルジュ）です。端末の情報：${parts.join("、")}。`
        : "私は端末の中で動くルールエンジン（AIコンシェルジュ）です。端末の詳しい情報はここからは取得できませんでした。",
    );
  }

  /* Today's schedule. */
  if (/今日の予定|きょうの予定|本日の予定|今日.*予定/.test(norm) && (isQuestion || /見せて|確認/.test(norm))) {
    const ev = ctx.data?.todayEvents;
    if (ev !== undefined) {
      if (ev.length === 0) return none("今日の予定はありません");
      const shown = ev.slice(0, 5).join("、");
      return none(
        ev.length > 5
          ? `今日の予定は ${ev.length} 件です：${shown}、ほか ${ev.length - 5} 件`
          : `今日の予定は ${ev.length} 件です：${shown}`,
      );
    }
    return isInstalled("calendar")
      ? { action: { kind: "open", appId: "calendar" }, reply: "今日の予定はカレンダーで確認してください。カレンダーを開きました" }
      : { action: { kind: "openStore", appId: "calendar" }, reply: "カレンダーはまだインストールされていません。アプリストアでそのページを開きました" };
  }

  /* Todo count / list. */
  if (/やること|たすく|タスク/.test(norm) && /何件|いくつ|何個|残って|のこって/.test(norm)) {
    return none(
      ctx.data?.todoOpenCount !== undefined
        ? "やることはあと {n} 件残っています"
        : "やることの件数は取得できませんでした",
      ctx.data?.todoOpenCount !== undefined ? { n: String(ctx.data.todoOpenCount) } : undefined,
    );
  }
  if (/やること|たすく|タスク/.test(norm) && /見せて|リスト|一覧|教えて|何がある|なにがある|確認/.test(norm) && !/追加|入れて/.test(norm)) {
    const top = ctx.data?.todoTop;
    if (top !== undefined) {
      if (top.length === 0) return none("未完了のやることはありません");
      const n = ctx.data?.todoOpenCount ?? top.length;
      return none(`やることは ${n} 件あります：${top.slice(0, 5).join("、")}${n > 5 ? `、ほか ${n - 5} 件` : ""}`);
    }
    return openOrStore("todo");
  }

  /* Battery / storage questions (honest when the browser does
   * not expose the value). */
  if (/ばってりー|電池|でんち/.test(norm) && /は？|？|残量|あと|どれくらい|何%|何％|残って/.test(norm)) {
    if (ctx.data?.batteryPct !== undefined) {
      return none(
        ctx.data.batteryCharging
          ? "バッテリーはあと {pct}% です（充電中）"
          : "バッテリーはあと {pct}% です",
        { pct: String(ctx.data.batteryPct) },
      );
    }
    return none("バッテリー残量はこの端末・ブラウザからは取得できませんでした");
  }
  if (/すとれーじ|容量/.test(norm) && /空き|は？|？|あと|どれくらい/.test(norm) && !/設定|せってい/.test(norm)) {
    if (ctx.data?.storageFreePct !== undefined) {
      return none("ストレージの空きは約 {pct}% です", { pct: String(ctx.data.storageFreePct) });
    }
    return none("ストレージの空きはこの端末・ブラウザからは取得できませんでした");
  }

  /* Settings section, opened directly (「設定の壁紙を開いて」).
   * A concept word is required; a bare 「設定を開いて」 keeps
   * falling through to the normal app open below. */
  if (/設定|せってい/.test(norm) && HARD_OPEN.test(norm)) {
    for (const c of SETTINGS_CONCEPTS) {
      if (c.words.some((w) => norm.includes(stripSpaces(normalizeSearchText(w))))) {
        return {
          action: { kind: "openSettings", concept: c.concept },
          reply: "設定の「{label}」を開きました",
          params: { label: c.label },
        };
      }
    }
  }

  /* Add to todo / write a note. The content is extracted from
   * the RAW text so kanji and quotes survive; the component
   * performs the actual write through the apps' own stores. */
  {
    const todoAdd =
      /^(?:やること|タスク)(?:に|へ)\s*[「『]?(.+?)[」』]?\s*(?:を)?(?:追加|入れて|足して|登録)/.exec(text) ??
      /^(.+?)\s*(?:を)?(?:やること|タスク)(?:に|へ)(?:追加|入れて|足して|登録)/.exec(text);
    if (todoAdd && todoAdd[1].trim()) {
      const item = todoAdd[1].trim();
      return {
        action: { kind: "addTodo", text: item },
        reply: "やることに「{item}」を追加しました",
        params: { item },
      };
    }
    const noteWrite =
      /^(?:メモ|ノート)(?:に|へ)\s*[「『]?(.+?)[」』]?\s*(?:と|って)(?:書いて|書き|記して|残して)/.exec(text) ??
      /^(.+?)\s*(?:って|と)(?:メモ|ノート)(?:して|に書いて|書いて|に残して)/.exec(text) ??
      /^(.+?)\s*(?:を)?メモ(?:して|に書いて|書いて)/.exec(text);
    if (noteWrite && noteWrite[1].trim()) {
      const item = noteWrite[1].trim();
      return {
        action: { kind: "note", text: item },
        reply: "メモ帳に「{item}」と書きました",
        params: { item },
      };
    }
  }

  /* Dice / coin / random number. Roll verbs only — 「サイコロ
   * 出して」 still opens the dice app below. */
  if (/さいころ|サイコロ|だいす|ダイス/.test(norm) && /振って|ふって|投げて|まわして|回して/.test(norm)) {
    const v = 1 + Math.floor(Math.random() * 6);
    return none(`サイコロは ${v} でした`);
  }
  if (/こいん|コイン|硬貨/.test(norm) && /投げて|なげて|振って|ふって|トス/.test(norm)) {
    return none(Math.random() < 0.5 ? "コインは表でした" : "コインは裏でした");
  }
  {
    const range = /(\d+)\s*から\s*(\d+)\s*(?:まで)?(?:の|で)?\s*(?:数字|すうじ|ランダム|らんだむ|乱数)/.exec(norm);
    if (range || (/(?:数字|すうじ).*(?:言って|いって|出して|教えて)/.test(norm) && /らんだむ|ランダム|適当|てきとう|任意/.test(norm)) || /ランダムな数字|らんだむな数字/.test(norm)) {
      const lo = range ? Math.min(Number(range[1]), Number(range[2])) : 1;
      const hi = range ? Math.max(Number(range[1]), Number(range[2])) : 100;
      const v = lo + Math.floor(Math.random() * (hi - lo + 1));
      return none(`${lo}から${hi}で、${v} です`);
    }
  }

  /* Category / recommendation questions. Only real registry
   * apps are named; uninstalled ones are flagged as such. */
  {
    const genreHit = GENRE_WORDS.find((g) =>
      g.words.some((w) => norm.includes(stripSpaces(normalizeSearchText(w)))),
    );
    const asksApps = /あぷり|アプリ/.test(norm) && /ある|教えて|おしえて|見せて|一覧|おすすめ|お勧め|おすめ/.test(norm);
    const asksRecommend = /おすすめ|お勧め|おすめ/.test(norm);
    if (genreHit && ctx.genres && (asksApps || asksRecommend)) {
      const ids = (ctx.genres[genreHit.genre] ?? []).slice(0, 4);
      if (ids.length > 0) {
        const names = ids.map((id) => {
          const title = ctx.titleOf(id);
          return isInstalled(id) ? `「${title}」` : `「${title}」（未インストール）`;
        });
        return none(`${genreHit.label}系だと ${names.join("、")} があります`);
      }
    }
    if (asksRecommend && ctx.genres) {
      const picks: string[] = [];
      for (const g of ["game", "life", "calc", "fun"]) {
        const id = (ctx.genres[g] ?? [])[0];
        if (id && !picks.includes(id)) picks.push(id);
      }
      if (picks.length > 0) {
        const names = picks.map((id) => {
          const title = ctx.titleOf(id);
          return isInstalled(id) ? `「${title}」` : `「${title}」（未インストール）`;
        });
        return none(`おすすめは ${names.join("、")} です。ジャンルで聞くこともできます（例：「ゲーム系のアプリある？」）`);
      }
    }
  }

  /* Days until a date (「あと何日で1月16日」). */
  {
    const dm = /(\d{1,2})月(\d{1,2})日/.exec(text);
    if (dm && /あと何日|何日後|まで何日|あと何日で/.test(norm)) {
      const nowD = new Date();
      const today = new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate());
      let target = new Date(nowD.getFullYear(), Number(dm[1]) - 1, Number(dm[2]));
      if (target.getTime() < today.getTime()) {
        target = new Date(nowD.getFullYear() + 1, Number(dm[1]) - 1, Number(dm[2]));
      }
      const days = Math.round((target.getTime() - today.getTime()) / 86_400_000);
      return none(
        days === 0
          ? `${dm[1]}月${dm[2]}日は今日です`
          : `${dm[1]}月${dm[2]}日まであと ${days} 日です`,
      );
    }
  }

  /* Close everything. */
  if (/全部閉じ|すべて閉じ|全て閉じ|ぜんぶ閉じ|全部とじ|全うぃんどうを閉じ/.test(norm)) {
    if (ctx.openAppIds.filter((id) => id !== "aiconcierge").length === 0)
      return none("閉じるウィンドウが開いていません。");
    return { action: { kind: "closeAll" }, reply: "開いているウィンドウを全部閉じました（この画面は残しています）。" };
  }

  /* Minimize / restore everything (2026-12-17 expansion). */
  if (/全部最小化|すべて最小化|全て最小化|ぜんぶ最小化|全部しまって|全部隠して/.test(norm)) {
    const minimized = new Set(ctx.minimizedAppIds ?? []);
    const targets = ctx.openAppIds.filter((id) => id !== "aiconcierge" && !minimized.has(id));
    if (targets.length === 0) return none("最小化できるウィンドウが開いていません。");
    return { action: { kind: "minimizeAll" }, reply: "開いているウィンドウを全部最小化しました（この画面は残しています）。" };
  }
  if (/全部元に戻|すべて元に戻|全て元に戻|全部戻して|全部出して|最小化.*(?:戻|解除)/.test(norm)) {
    if (ctx.minimizedAppIds !== undefined && ctx.minimizedAppIds.length === 0)
      return none("最小化されているウィンドウはありません。");
    return { action: { kind: "restoreAll" }, reply: "最小化していたウィンドウを元に戻しました" };
  }

  /* Settings toggles FIRST: 効果音 is both a toggle word and an app
   * alias (ボイスチェンジャー), and 「効果音を消して」 means the
   * setting, not a window. */
  for (const tg of TOGGLES) {
    if (tg.words.some((w) => norm.includes(stripSpaces(normalizeSearchText(w))))) {
      if (tg.key === "hidePopups") {
        // For popups the polarity reads inverted: 「ポップアップを
        // 出さないで」 turns hidePopups ON.
        const wantsHide = /出さない|見たくない|いらない|消して|やめて|止めて|オフ|おふ/.test(norm);
        const wantsShow = /出して|表示して|出るように/.test(norm);
        if (wantsHide && !wantsShow)
          return { action: { kind: "setting", patch: { hidePopups: true } }, reply: "案内ポップアップを出さないようにしました" };
        if (wantsShow)
          return { action: { kind: "setting", patch: { hidePopups: false } }, reply: "案内ポップアップを出すようにしました" };
        return none("ポップアップは「出さないで」か「出すようにして」で切り替えられます。");
      }
      const off = OFF_WORD.test(norm);
      const on = ON_WORD.test(norm);
      if (off && !/にして|有効に/.test(norm))
        return { action: { kind: "setting", patch: { [tg.key]: false } }, reply: "{label}をオフにしました", params: { label: tg.label } };
      if (on || /にして|に変えて/.test(norm))
        return { action: { kind: "setting", patch: { [tg.key]: true } }, reply: "{label}をオンにしました", params: { label: tg.label } };
      return none("{label}は「つけて」か「消して」で切り替えられます。", { label: tg.label });
    }
  }

  /* Window operations on a named app (close / minimize / maximize /
   * focus). Resolved against open windows only; an app that is not
   * open gets an honest "開いていません". */
  const isClose = CLOSE_VERB.test(norm);
  const isMin = MIN_VERB.test(norm);
  const isMax = MAX_VERB.test(norm);
  const isFocus = FOCUS_VERB.test(norm);
  if (isClose || isMin || isMax || isFocus) {
    const m = findMatch(variants, ctx.index, true);
    if (m) {
      const title = ctx.titleOf(m.appId);
      if (!ctx.openAppIds.includes(m.appId)) {
        if (isFocus) {
          // "○○に戻って" for an app that is not open = open it
          // (or send the user to its store page when uninstalled).
          return openOrStore(m.appId);
        }
        return none("「{title}」は開いていません。", { title });
      }
      if (isClose)
        return { action: { kind: "close", appId: m.appId }, reply: "「{title}」を閉じました", params: { title } };
      if (isMin)
        return { action: { kind: "minimize", appId: m.appId }, reply: "「{title}」を最小化しました", params: { title } };
      if (isMax)
        return { action: { kind: "maximize", appId: m.appId }, reply: "「{title}」を最大化しました", params: { title } };
      return { action: { kind: "focus", appId: m.appId }, reply: "「{title}」に切り替えました", params: { title } };
    }
  }

  /* Lock. */
  if (/ろっく|lock|鍵をかけ|画面を消して寝/.test(norm)) {
    return { action: { kind: "lock" }, reply: "ロックします" };
  }

  /* Dark / light colour scheme. Bare だーく/らいと need a change
   * context, so 「ライツアウトを開いて」 never flips the scheme. */
  const schemeCtx = /にして|に変えて|がいい|もーど|画面|基調/;
  if (
    !/壁紙/.test(norm) &&
    (/だーくもーど|暗い画面|画面を暗く|黒基調/.test(norm) || (/だーく/.test(norm) && schemeCtx.test(norm)))
  ) {
    return { action: { kind: "setting", patch: { colorScheme: "dark" } }, reply: "ダークモードにしました" };
  }
  if (
    !/壁紙/.test(norm) &&
    (/らいともーど|明るい画面|画面を明るく|白基調/.test(norm) || (/らいと/.test(norm) && schemeCtx.test(norm)))
  ) {
    return { action: { kind: "setting", patch: { colorScheme: "light" } }, reply: "ライトモードにしました" };
  }

  /* Phone / desktop shell layout. */
  if (/すまほ表示|すまほみたい|すまほ風|電話表示|もばいる表示/.test(norm)) {
    return { action: { kind: "setting", patch: { shellMode: "phone" } }, reply: "スマホ表示に切り替えました" };
  }
  if (/ですくとっぷ表示|pc表示|ぱそこん表示|ですくとっぷに戻/.test(norm)) {
    return { action: { kind: "setting", patch: { shellMode: "desktop" } }, reply: "デスクトップ表示に切り替えました" };
  }

  /* Font size. */
  if (/文字を大きく|ふぉんとを大きく|文字を拡大|字を大きく/.test(norm)) {
    const next = Math.min(1.4, Math.round((ctx.fontScale + 0.1) * 10) / 10);
    return { action: { kind: "setting", patch: { fontScale: next } }, reply: "文字を少し大きくしました" };
  }
  if (/文字を小さく|ふぉんとを小さく|文字を縮小|字を小さく/.test(norm)) {
    const next = Math.max(0.8, Math.round((ctx.fontScale - 0.1) * 10) / 10);
    return { action: { kind: "setting", patch: { fontScale: next } }, reply: "文字を少し小さくしました" };
  }
  if (/文字を標準|ふぉんとを標準|文字の大きさを戻/.test(norm)) {
    return { action: { kind: "setting", patch: { fontScale: 1 } }, reply: "文字の大きさを標準に戻しました" };
  }

  /* Clock format (24h / 12h, seconds are a toggle above). */
  if (/24時間/.test(norm))
    return { action: { kind: "setting", patch: { clock24h: true } }, reply: "時計を24時間表示にしました" };
  if (/12時間/.test(norm))
    return { action: { kind: "setting", patch: { clock24h: false } }, reply: "時計を12時間表示にしました" };

  /* Theme. */
  {
    let themeHit: string | null = null;
    for (const [alias, theme] of Object.entries(THEME_ALIASES)) {
      const a = stripSpaces(normalizeSearchText(alias));
      if (a && variants.some((v) => v.includes(a) || v.includes(bareOf(a)))) {
        themeHit = theme;
        break;
      }
    }
    const asksTheme = /てーま|theme|見た目|デザイン/.test(norm);
    // Random theme (「テーマをランダムに変えて」「おまかせで」):
    // pick any theme except the current one.
    if (asksTheme && /らんだむ|ランダム|おまかせ|適当|てきとう/.test(norm)) {
      const pool = Object.keys(THEME_NAMES).filter((id) => id !== ctx.state?.themeId);
      const pick = pool[Math.floor(Math.random() * pool.length)];
      return {
        action: { kind: "theme", theme: pick },
        reply: "テーマをおまかせで {name} に変えました",
        params: { name: THEME_NAMES[pick] ?? pick },
      };
    }
    // A bare theme name ("マック", "macOSにして") also counts, but
    // "Chromeを開いて" must NOT become a theme change — an open
    // verb anywhere in the sentence cancels the bare-name rule.
    const stripped = norm.replace(/(にして|に変えて|がいい|にしたい|にしてほしい|ください|お願いします|お願い|して|です|だよ)+$/g, "");
    const nameOnly =
      !HARD_OPEN.test(norm) &&
      Object.entries(THEME_ALIASES).some(
        ([k, v]) => v === themeHit && stripSpaces(normalizeSearchText(k)) === stripped,
      );
    if (themeHit && (asksTheme || /にして|に変えて|がいい|にしたい|にしてほしい/.test(norm) || nameOnly)) {
      return {
        action: { kind: "theme", theme: themeHit },
        reply: "テーマを {name} に変えました",
        params: { name: THEME_NAMES[themeHit] ?? themeHit },
      };
    }
    if (asksTheme && !themeHit) {
      return none("どのテーマにしますか？ Windows 11 / Windows 10 / macOS / Ubuntu / ChromeOS / iPadOS / iOS / Android などと言ってください");
    }
  }

  /* Wallpaper. Strong names need a wallpaper context, a change
   * verb, or a bare-name sentence — so 「海の写真を見せて」 opens
   * Photos instead of repainting the desktop. */
  {
    const wpContext = /壁紙|wallpaper|背景/.test(norm);
    // Random / next wallpaper (「壁紙をランダムに」「次の壁紙に」).
    if (wpContext && /らんだむ|ランダム|おまかせ|適当|てきとう/.test(norm)) {
      const pool = WALLPAPER_ORDER.filter((id) => id !== ctx.state?.wallpaperId);
      const pick = pool[Math.floor(Math.random() * pool.length)];
      return { action: { kind: "wallpaper", wallpaperId: pick }, reply: "壁紙をおまかせで変えました" };
    }
    if (wpContext && /次の壁紙|つぎの壁紙|壁紙を次/.test(norm)) {
      const idx = WALLPAPER_ORDER.indexOf(ctx.state?.wallpaperId ?? "");
      const pick =
        idx >= 0
          ? WALLPAPER_ORDER[(idx + 1) % WALLPAPER_ORDER.length]
          : WALLPAPER_ORDER[Math.floor(Math.random() * WALLPAPER_ORDER.length)];
      return { action: { kind: "wallpaper", wallpaperId: pick }, reply: "壁紙を次に変えました" };
    }
    const wpChange = /にして|に変えて|変更|変えて|にしてほしい/.test(norm);
    const wpBare = norm.length <= 8 && !HARD_OPEN.test(norm);
    if (wpContext || wpChange || wpBare) {
      for (const [alias, id] of Object.entries(WALLPAPER_STRONG)) {
        if (norm.includes(stripSpaces(normalizeSearchText(alias))))
          return { action: { kind: "wallpaper", wallpaperId: id }, reply: "壁紙を変えました" };
      }
    }
    if (wpContext) {
      for (const [alias, id] of Object.entries(WALLPAPER_WEAK)) {
        if (norm.includes(stripSpaces(normalizeSearchText(alias))))
          return { action: { kind: "wallpaper", wallpaperId: id }, reply: "壁紙を変えました" };
      }
      return none("壁紙の名前で言ってください（例：海、夕焼け、桜、森、夜、モノクロ、パステル）");
    }
  }

  /* Time / date. */
  if (/何時|いま何時|今何時|時刻|時間.*教え|何分/.test(norm) && !/たいまー|世界時計|海外/.test(norm)) {
    const d = new Date();
    return none("いま {h}時{m}分です", {
      h: String(d.getHours()),
      m: String(d.getMinutes()).padStart(2, "0"),
    });
  }
  if (/何日|日付|曜日|何曜日|今日は/.test(norm) && /何日|日付|曜日|今日は何/.test(norm)) {
    return none(new Date().toLocaleDateString("ja-JP", { month: "long", day: "numeric", weekday: "long" }));
  }

  /* Timer / stopwatch / alarm (open the right clock app). */
  if (/たいまー|timer|かうんとだうん/.test(norm)) {
    return openOrStore("timebox");
  }
  if (/すとっぷうぉっち|あらーむ|目覚まし/.test(norm)) {
    return openOrStore("clock");
  }

  /* Search: an app name match wins (open it); anything else gets
   * an honest pointer instead of a fake web search. */
  const searchM = /(.+?)(?:を|について)?(?:検索|探して|調べて|探す|調べ)/.exec(text);
  if (searchM) {
    const m = findMatch(inputVariants(searchM[1]), ctx.index, true);
    if (m) return openOrStore(m.appId);
    return none("Web検索そのものは私からはできません。ブラウザのアプリを開いて検索してみてください。アプリ名なら「○○を開いて」で開けます。");
  }

  /* Destructive / sending requests are never faked. Placed after
   * the toggles and window-close so 消して keeps working there. */
  if (/削除|消去|初期化|リセット|りせっと|フォーマット|ふぉーまっと|アンインストール|あんいんすとーる|送信して|送って|メールして/.test(norm)) {
    return none("その操作は取り返しがつかないので、私からはできません。アプリを開く・閉じる、見た目や設定の変更ならできます。");
  }

  /* Open an app (possibly two: 「AとBを開いて」). */
  const hasOpenVerb = OPEN_VERB.test(norm);
  const first = findMatch(variants, ctx.index, hasOpenVerb);
  if (first) {
    const ids = [first.appId];
    // Try a second app in the remainder of the sentence.
    const rest =
      first.matchedText.slice(0, first.at) + " " + first.matchedText.slice(first.at + first.matchedLen);
    const restVariants = [rest, bareOf(rest)];
    const second = findMatch(restVariants, ctx.index.filter((e) => e.id !== first.appId), hasOpenVerb);
    if (second && (second.name.norm.length >= 3 || hasOpenVerb)) ids.push(second.appId);
    // Installed gate: uninstalled apps in the request are NOT
    // launched — installed ones still open, and the first
    // uninstalled one is routed to its store page instead.
    const installedIds = ids.filter(isInstalled);
    const missingIds = ids.filter((id) => !isInstalled(id));
    if (missingIds.length === 0) {
      if (ids.length > 1) {
        return {
          action: { kind: "openMany", appIds: ids },
          reply: "「{title}」と「{title2}」を開きました",
          params: { title: ctx.titleOf(ids[0]), title2: ctx.titleOf(ids[1]) },
        };
      }
      return { action: { kind: "open", appId: first.appId }, reply: "「{title}」を開きました", params: { title: ctx.titleOf(first.appId) } };
    }
    if (installedIds.length === 0) {
      if (missingIds.length === 1) return openOrStore(missingIds[0]);
      return {
        action: { kind: "openStore", appId: missingIds[0] },
        reply: `「${ctx.titleOf(missingIds[0])}」と「${ctx.titleOf(missingIds[1])}」はまだインストールされていません。まず「${ctx.titleOf(missingIds[0])}」のページをアプリストアで開きました`,
      };
    }
    return {
      action: { kind: "openMany", appIds: installedIds, storeAppId: missingIds[0] },
      reply: `${installedIds.map((id) => `「${ctx.titleOf(id)}」`).join("と")}を開きました。「${ctx.titleOf(missingIds[0])}」はまだインストールされていません（アプリストアで開きました）`,
    };
  }

  /* Fallback with a near-miss suggestion. */
  const suggestion = findSuggestion(variants, ctx.index);
  if (suggestion) {
    const title = ctx.titleOf(suggestion);
    return none("すみません、まだその頼み方には対応していません。もしかして「{title}」ですか？ 開くなら「{title}を開いて」と言ってください。できること：アプリを開く・閉じる、テーマや壁紙の変更、設定のオンオフ、タイマー、計算、時刻、ロック。", { title });
  }
  return none(CAPABILITY_REPLY);
}
