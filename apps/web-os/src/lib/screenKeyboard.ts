import { useEffect, useState } from "react";
import { APPS, appTitle } from "../apps/registry";
import { normalizeSearchText, romajiToKana } from "./searchNormalize";

/**
 * 画面キーボード (Wave 11, W11-10): Web OS's own on-screen
 * keyboard — a real key-input UI, distinct from lib/softKeyboard
 * (which only makes the shell follow the DEVICE keyboard). It is
 * opt-in from Settings and never changes behaviour until enabled.
 *
 * Input model: in the Japanese layouts the composition lives in
 * the keyboard itself (shown in its candidate bar) and only
 * committed text reaches the field — a small IME, not a full one:
 * romaji→kana conversion reuses lib/searchNormalize's table, the
 * かな layout inserts kana directly, and there is no kanji
 * conversion engine beyond the candidate sources below.
 *
 * Candidate bar (per the W11-10 design memo): learned words
 * (frequency order) + a small built-in dictionary + app names.
 *
 * The memo's red lines, enforced here and in the component:
 * - Password / secret fields get neither the keyboard nor
 *   learning nor candidates (field-type based, see
 *   isSensitiveField).
 * - Learning can be switched off and wiped from Settings.
 * - Learning data lives in a per-user localStorage key on this
 *   device only. It is NOT part of OsSettings, so cloud sync
 *   (profile + settings only) never carries it, and the key is
 *   excluded from restore points by name in lib/restorePoints.
 */

/* ---------------- preferences ---------------- */

export interface ScreenKeyboardPrefs {
  /** Master switch: show the on-screen keyboard for text fields. */
  enabled: boolean;
  /** Candidate learning (frequency-based reordering). */
  learning: boolean;
}

const PREFS_KEY = "webos.screenkbd.v1";
const PREFS_DEFAULTS: ScreenKeyboardPrefs = { enabled: false, learning: true };

const prefsListeners = new Set<() => void>();
function notifyPrefs(): void {
  prefsListeners.forEach((fn) => fn());
}

export function loadScreenKeyboardPrefs(): ScreenKeyboardPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...PREFS_DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<ScreenKeyboardPrefs>;
    return {
      enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : PREFS_DEFAULTS.enabled,
      learning: typeof parsed.learning === "boolean" ? parsed.learning : PREFS_DEFAULTS.learning,
    };
  } catch {
    return { ...PREFS_DEFAULTS };
  }
}

export function saveScreenKeyboardPrefs(prefs: ScreenKeyboardPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
  notifyPrefs();
}

export function useScreenKeyboardPrefs(): ScreenKeyboardPrefs {
  const [prefs, setPrefs] = useState<ScreenKeyboardPrefs>(() => loadScreenKeyboardPrefs());
  useEffect(() => {
    const fn = () => setPrefs(loadScreenKeyboardPrefs());
    prefsListeners.add(fn);
    return () => {
      prefsListeners.delete(fn);
    };
  }, []);
  return prefs;
}

/* ---------------- learned words (device-local, per user) ---------------- */

export interface LearnedWord {
  /** The committed surface form (kanji / kana / latin). */
  text: string;
  /** The reading it was committed under (kana, or lower-case latin). */
  reading: string;
  count: number;
  last: number;
}

export const MAX_LEARNED_WORDS = 200;
const LEARN_KEY = "webos.kbdlearn.v1";

const learnListeners = new Set<() => void>();
function notifyLearn(): void {
  learnListeners.forEach((fn) => fn());
}

export function loadLearnedWords(): LearnedWord[] {
  try {
    const raw = localStorage.getItem(LEARN_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (w): w is LearnedWord =>
        !!w &&
        typeof w === "object" &&
        typeof (w as LearnedWord).text === "string" &&
        typeof (w as LearnedWord).reading === "string" &&
        typeof (w as LearnedWord).count === "number",
    );
  } catch {
    return [];
  }
}

function storeLearnedWords(words: LearnedWord[]): void {
  try {
    localStorage.setItem(LEARN_KEY, JSON.stringify(words.slice(0, MAX_LEARNED_WORDS)));
  } catch {
    /* ignore */
  }
  notifyLearn();
}

/** Record one committed word. Frequency first, recency breaks
 *  ties; the store is capped and the coldest entries fall off. */
export function learnWord(text: string, reading: string): void {
  const surface = text.trim();
  const key = reading.trim();
  if (!surface || !key) return;
  // A word worth learning is at least a syllable pair — single
  // kana / single letters are particles and typos, not vocabulary.
  if (surface.length < 2 && key.length < 2) return;
  const words = loadLearnedWords();
  const now = Date.now();
  const existing = words.find((w) => w.text === surface && w.reading === key);
  if (existing) {
    existing.count += 1;
    existing.last = now;
  } else {
    words.push({ text: surface, reading: key, count: 1, last: now });
  }
  words.sort((a, b) => b.count - a.count || b.last - a.last);
  storeLearnedWords(words);
}

export function clearLearnedWords(): void {
  try {
    localStorage.removeItem(LEARN_KEY);
  } catch {
    /* ignore */
  }
  notifyLearn();
}

export function useLearnedWords(): LearnedWord[] {
  const [words, setWords] = useState<LearnedWord[]>(() => loadLearnedWords());
  useEffect(() => {
    const fn = () => setWords(loadLearnedWords());
    learnListeners.add(fn);
    return () => {
      learnListeners.delete(fn);
    };
  }, []);
  return words;
}

/* ---------------- field classification ---------------- */

const SENSITIVE_AUTOCOMPLETE = new Set([
  "current-password",
  "new-password",
  "one-time-code",
  "cc-number",
  "cc-csc",
  "cc-exp",
  "cc-exp-month",
  "cc-exp-year",
  "cc-exp-day",
]);

const TEXT_INPUT_TYPES = new Set([
  "",
  "text",
  "search",
  "email",
  "url",
  "tel",
  "number",
]);

export type EditableEl = HTMLInputElement | HTMLTextAreaElement | HTMLElement;

/** The element the keyboard may type into, or null. Secret fields
 *  (password inputs, card / OTP autocomplete) and fields that
 *  opted out with data-webos-kbd="off" are refused here, so the
 *  keyboard, its candidate bar and learning never touch them. */
export function editableTarget(el: Element | null): EditableEl | null {
  if (!(el instanceof HTMLElement)) return null;
  if (el.dataset.webosKbd === "off") return null;
  if (el.isContentEditable) return el;
  const tag = el.tagName;
  if (tag === "TEXTAREA") {
    const ta = el as HTMLTextAreaElement;
    return ta.disabled || ta.readOnly ? null : ta;
  }
  if (tag === "INPUT") {
    const input = el as HTMLInputElement;
    if (input.disabled || input.readOnly) return null;
    if (!TEXT_INPUT_TYPES.has(input.type)) return null;
    if (isSensitiveField(input)) return null;
    return input;
  }
  return null;
}

/** True for fields whose content must never be learned from or
 *  shown candidates: password inputs and the autocomplete tokens
 *  for credentials / payment / one-time codes. */
export function isSensitiveField(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el instanceof HTMLInputElement && el.type === "password") return true;
  const ac = (el.getAttribute("autocomplete") ?? "").toLowerCase();
  if (ac && ac.split(/\s+/).some((tok) => SENSITIVE_AUTOCOMPLETE.has(tok))) return true;
  return false;
}

/** Numeric-flavoured fields open on the numbers layout. */
export function prefersNumericLayout(el: EditableEl): boolean {
  if (el instanceof HTMLInputElement) {
    if (el.type === "number" || el.type === "tel") return true;
    const im = el.getAttribute("inputmode");
    if (im === "numeric" || im === "decimal") return true;
  }
  return false;
}

/* ---------------- text insertion (React-safe) ---------------- */

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
}

function fireInput(el: HTMLElement): void {
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Insert text at the caret (replacing any selection) and leave
 *  the caret after it. Works for input / textarea via the native
 *  value setter so React controlled fields see a normal change,
 *  and for contentEditable via insertText. */
export function insertIntoField(el: EditableEl, text: string): void {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    setNativeValue(el, el.value.slice(0, start) + text + el.value.slice(end));
    const caret = start + text.length;
    try {
      el.setSelectionRange(caret, caret);
    } catch {
      /* some input types reject selection APIs */
    }
    fireInput(el);
    return;
  }
  // contentEditable
  el.focus();
  if (!document.execCommand("insertText", false, text)) {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(document.createTextNode(text));
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    fireInput(el);
  }
}

/** Delete one character (or the selection) before the caret. */
export function deleteBackwardInField(el: EditableEl): void {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    if (start === end && start === 0) return;
    const from = start === end ? start - 1 : start;
    setNativeValue(el, el.value.slice(0, from) + el.value.slice(end));
    try {
      el.setSelectionRange(from, from);
    } catch {
      /* ignore */
    }
    fireInput(el);
    return;
  }
  document.execCommand("delete", false);
}

/* ---------------- romaji composition ---------------- */

/** Split a romaji buffer into converted kana + the still-pending
 *  tail (letters that do not yet form a syllable, e.g. "k" in
 *  "kak"). Conversion reuses lib/searchNormalize's table by
 *  finding the longest convertible prefix. */
export function convertRomajiBuffer(buffer: string): { kana: string; pending: string } {
  let rest = buffer;
  let kana = "";
  while (rest.length > 0) {
    let hit: string | null = null;
    let hitLen = 0;
    for (let len = rest.length; len >= 1; len--) {
      const converted = romajiToKana(rest.slice(0, len));
      if (converted) {
        hit = converted;
        hitLen = len;
        break;
      }
    }
    if (hit === null) break;
    kana += hit;
    rest = rest.slice(hitLen);
  }
  return { kana, pending: rest };
}

/* ---------------- candidates ---------------- */

export interface KbdCandidate {
  text: string;
  source: "learned" | "dict" | "app" | "raw";
}

/** Small built-in dictionary: hiragana reading → surface forms.
 *  Deliberately modest — learned words and app names carry the
 *  personal side; this only covers everyday vocabulary. */
const DICT: [string, string[]][] = [
  ["ありがとう", ["ありがとう"]],
  ["おはよう", ["おはよう"]],
  ["こんにちは", ["こんにちは"]],
  ["こんばんは", ["こんばんは"]],
  ["おやすみ", ["おやすみ"]],
  ["すみません", ["すみません"]],
  ["おねがいします", ["お願いします"]],
  ["よろしく", ["よろしく"]],
  ["かいぎ", ["会議"]],
  ["しごと", ["仕事"]],
  ["かいもの", ["買い物"]],
  ["りょこう", ["旅行"]],
  ["でんしゃ", ["電車"]],
  ["てんき", ["天気"]],
  ["あした", ["明日"]],
  ["きょう", ["今日"]],
  ["きのう", ["昨日"]],
  ["あさ", ["朝"]],
  ["ひる", ["昼"]],
  ["よる", ["夜"]],
  ["ごはん", ["ご飯"]],
  ["あさごはん", ["朝ご飯"]],
  ["ひるごはん", ["昼ご飯"]],
  ["ばんごはん", ["晩ご飯"]],
  ["たべもの", ["食べ物"]],
  ["のみもの", ["飲み物"]],
  ["ともだち", ["友達"]],
  ["かぞく", ["家族"]],
  ["がっこう", ["学校"]],
  ["びょういん", ["病院"]],
  ["くすり", ["薬"]],
  ["でんわ", ["電話"]],
  ["めーる", ["メール"]],
  ["しゃしん", ["写真"]],
  ["おんがく", ["音楽"]],
  ["えいが", ["映画"]],
  ["ほん", ["本"]],
  ["しんぶん", ["新聞"]],
  ["てがみ", ["手紙"]],
  ["にっき", ["日記"]],
  ["よてい", ["予定"]],
  ["みず", ["水"]],
  ["おちゃ", ["お茶"]],
  ["こーひー", ["コーヒー"]],
  ["ぱん", ["パン"]],
  ["さけ", ["お酒"]],
  ["にく", ["肉"]],
  ["さかな", ["魚"]],
  ["やさい", ["野菜"]],
  ["くだもの", ["果物"]],
  ["たまご", ["卵"]],
  ["ぎゅうにゅう", ["牛乳"]],
  ["くるま", ["車"]],
  ["じてんしゃ", ["自転車"]],
  ["ひこうき", ["飛行機"]],
  ["ふね", ["船"]],
  ["えき", ["駅"]],
  ["みち", ["道"]],
  ["いえ", ["家"]],
  ["へや", ["部屋"]],
  ["まち", ["町"]],
  ["くに", ["国"]],
  ["そら", ["空"]],
  ["うみ", ["海"]],
  ["やま", ["山"]],
  ["かわ", ["川"]],
  ["はな", ["花"]],
  ["き", ["木"]],
  ["あめ", ["雨"]],
  ["ゆき", ["雪"]],
  ["かぜ", ["風"]],
  ["ほし", ["星"]],
  ["ねこ", ["猫"]],
  ["いぬ", ["犬"]],
  ["とり", ["鳥"]],
  ["ひと", ["人"]],
  ["こども", ["子供"]],
  ["せんせい", ["先生"]],
  ["がくせい", ["学生"]],
  ["ぎんこう", ["銀行"]],
  ["ゆうびんきょく", ["郵便局"]],
  ["としょかん", ["図書館"]],
  ["こうえん", ["公園"]],
  ["みせ", ["店"]],
  ["ほてる", ["ホテル"]],
  ["くうこう", ["空港"]],
  ["おかね", ["お金"]],
  ["さいふ", ["財布"]],
  ["かぎ", ["鍵"]],
  ["かさ", ["傘"]],
  ["かばん", ["鞄"]],
  ["とけい", ["時計"]],
  ["めがね", ["眼鏡"]],
  ["くつ", ["靴"]],
  ["ふく", ["服"]],
  ["ぼうし", ["帽子"]],
  ["たべる", ["食べる"]],
  ["のむ", ["飲む"]],
  ["いく", ["行く"]],
  ["くる", ["来る"]],
  ["みる", ["見る"]],
  ["きく", ["聞く"]],
  ["かう", ["買う"]],
  ["つくる", ["作る"]],
  ["あう", ["会う"]],
  ["はなす", ["話す"]],
  ["よむ", ["読む"]],
  ["かく", ["書く"]],
  ["おもう", ["思う"]],
  ["わかる", ["分かる"]],
  ["できる", ["出来る"]],
  ["ほしい", ["欲しい"]],
  ["たのしい", ["楽しい"]],
  ["うれしい", ["嬉しい"]],
  ["かなしい", ["悲しい"]],
  ["あつい", ["暑い"]],
  ["さむい", ["寒い"]],
  ["おおきい", ["大きい"]],
  ["ちいさい", ["小さい"]],
  ["あたらしい", ["新しい"]],
  ["ふるい", ["古い"]],
  ["たかい", ["高い"]],
  ["やすい", ["安い"]],
  ["はやい", ["早い"]],
  ["おそい", ["遅い"]],
  ["つよい", ["強い"]],
  ["あかるい", ["明るい"]],
  ["くらい", ["暗い"]],
  ["めも", ["メモ"]],
  ["どうが", ["動画"]],
  ["がぞう", ["画像"]],
  ["せってい", ["設定"]],
  ["ほぞん", ["保存"]],
  ["さくじょ", ["削除"]],
  ["へんしゅう", ["編集"]],
  ["けんさく", ["検索"]],
  ["ついか", ["追加"]],
  ["かんりょう", ["完了"]],
  ["もどる", ["戻る"]],
  ["すすむ", ["進む"]],
  ["とじる", ["閉じる"]],
  ["ひらく", ["開く"]],
];

const MAX_CANDIDATES = 12;

function pushUnique(
  out: KbdCandidate[],
  seen: Set<string>,
  cand: KbdCandidate,
): void {
  if (seen.has(cand.text) || out.length >= MAX_CANDIDATES) return;
  seen.add(cand.text);
  out.push(cand);
}

/** Candidates for a kana reading: learned words first (exact
 *  reading, then readings it prefixes), dictionary matches, app
 *  names whose title starts with the reading, and the raw kana
 *  itself so the user can always commit what they typed. */
export function kanaCandidates(reading: string): KbdCandidate[] {
  if (!reading) return [];
  const out: KbdCandidate[] = [];
  const seen = new Set<string>();
  const learned = loadLearnedWords();
  for (const w of learned) {
    if (w.reading === reading) pushUnique(out, seen, { text: w.text, source: "learned" });
  }
  for (const w of learned) {
    if (w.reading !== reading && w.reading.startsWith(reading)) {
      pushUnique(out, seen, { text: w.text, source: "learned" });
    }
  }
  for (const [r, surfaces] of DICT) {
    if (r === reading) {
      for (const s of surfaces) pushUnique(out, seen, { text: s, source: "dict" });
    }
  }
  for (const [r, surfaces] of DICT) {
    if (r !== reading && r.startsWith(reading)) {
      for (const s of surfaces) pushUnique(out, seen, { text: s, source: "dict" });
    }
  }
  for (const app of APPS) {
    const title = appTitle(app);
    if (normalizeSearchText(title).startsWith(reading)) {
      pushUnique(out, seen, { text: title, source: "app" });
    }
  }
  pushUnique(out, seen, { text: reading, source: "raw" });
  return out;
}

/** Candidates while typing latin letters directly (ABC layout):
 *  learned latin words and app names by prefix, most-used first. */
export function latinCandidates(typed: string): KbdCandidate[] {
  const q = typed.toLowerCase();
  if (!q) return [];
  const out: KbdCandidate[] = [];
  const seen = new Set<string>();
  for (const w of loadLearnedWords()) {
    if (w.reading.toLowerCase().startsWith(q) && /^[a-z0-9]+$/.test(w.text)) {
      pushUnique(out, seen, { text: w.text, source: "learned" });
    }
  }
  for (const app of APPS) {
    const title = appTitle(app);
    if (title.toLowerCase().startsWith(q)) {
      pushUnique(out, seen, { text: title, source: "app" });
    }
  }
  return out;
}

/* ---------------- kana layout helpers ---------------- */

/** Apply a dakuten / handakuten / small-kana transform to the
 *  last kana of a composition, when one applies. */
export function transformLastKana(kana: string, kind: "dakuten" | "small"): string {
  if (!kana) return kana;
  const last = kana[kana.length - 1];
  const head = kana.slice(0, -1);
  if (kind === "dakuten") {
    const map: Record<string, string> = {
      か: "が", き: "ぎ", く: "ぐ", け: "げ", こ: "ご",
      さ: "ざ", し: "じ", す: "ず", せ: "ぜ", そ: "ぞ",
      た: "だ", ち: "ぢ", つ: "づ", て: "で", と: "ど",
      は: "ば", ひ: "び", ふ: "ぶ", へ: "べ", ほ: "ぼ",
      ば: "ぱ", び: "ぴ", ぶ: "ぷ", べ: "ぺ", ぼ: "ぽ",
      ぱ: "は", ぴ: "ひ", ぷ: "ふ", ぺ: "へ", ぽ: "ほ",
      う: "ゔ",
    };
    const next = map[last];
    return next ? head + next : kana;
  }
  const small: Record<string, string> = {
    あ: "ぁ", い: "ぃ", う: "ぅ", え: "ぇ", お: "ぉ",
    つ: "っ", や: "ゃ", ゆ: "ゅ", よ: "ょ", わ: "ゎ",
    ぁ: "あ", ぃ: "い", ぅ: "う", ぇ: "え", ぉ: "お",
    っ: "つ", ゃ: "や", ゅ: "ゆ", ょ: "よ", ゎ: "わ",
  };
  const next = small[last];
  return next ? head + next : kana;
}
