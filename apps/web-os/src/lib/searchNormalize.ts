/**
 * Shared search normalisation (Wave 10 A1).
 *
 * One normaliser for every search box in the OS (Spotlight, the App
 * Store, the Start menu, in-hub search), so the "表記ゆれ" handling
 * lives in exactly one place instead of drifting per window:
 *
 *   - full-width ASCII / digits → half-width
 *   - half-width katakana → full-width katakana
 *   - katakana → hiragana (kana-insensitive matching)
 *   - latin → lower case, long-vowel mark kept as-is
 *   - romaji input → kana reading: a query typed as "memo" should
 *     find メモ帳. `searchVariants()` returns the extra kana reading
 *     of a latin query so callers can match against both forms.
 *
 * Candidate-side normalisation is memoised in a bounded Map: app
 * titles / note titles are normalised once and reused across
 * keystrokes instead of being recomputed for every query change.
 */

/** Full-width ASCII → half-width, half-width kana → full-width,
 *  katakana → hiragana, latin lower-cased. */
export function normalizeSearchText(input: string): string {
  let s = input.normalize("NFKC");
  // NFKC folds half-width kana to full-width and full-width ASCII to
  // half-width already; the explicit passes below cover what it
  // leaves alone and fold katakana onto hiragana.
  s = s.replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60),
  );
  return s.toLowerCase().trim();
}

const ROMAJI_TABLE: [string, string][] = [
  // 3-letter syllables first so the greedy scan prefers them.
  ["kya", "きゃ"], ["kyu", "きゅ"], ["kyo", "きょ"],
  ["sha", "しゃ"], ["shu", "しゅ"], ["sho", "しょ"],
  ["sya", "しゃ"], ["syu", "しゅ"], ["syo", "しょ"],
  ["cha", "ちゃ"], ["chu", "ちゅ"], ["cho", "ちょ"],
  ["cya", "ちゃ"], ["cyu", "ちゅ"], ["cyo", "ちょ"],
  ["nya", "にゃ"], ["nyu", "にゅ"], ["nyo", "にょ"],
  ["hya", "ひゃ"], ["hyu", "ひゅ"], ["hyo", "ひょ"],
  ["mya", "みゃ"], ["myu", "みゅ"], ["myo", "みょ"],
  ["rya", "りゃ"], ["ryu", "りゅ"], ["ryo", "りょ"],
  ["gya", "ぎゃ"], ["gyu", "ぎゅ"], ["gyo", "ぎょ"],
  ["jya", "じゃ"], ["jyu", "じゅ"], ["jyo", "じょ"],
  ["ja", "じゃ"], ["ju", "じゅ"], ["jo", "じょ"],
  ["bya", "びゃ"], ["byu", "びゅ"], ["byo", "びょ"],
  ["pya", "ぴゃ"], ["pyu", "ぴゅ"], ["pyo", "ぴょ"],
  // 2-letter syllables.
  ["ka", "か"], ["ki", "き"], ["ku", "く"], ["ke", "け"], ["ko", "こ"],
  ["sa", "さ"], ["shi", "し"], ["si", "し"], ["su", "す"], ["se", "せ"], ["so", "そ"],
  ["ta", "た"], ["chi", "ち"], ["ti", "ち"], ["tsu", "つ"], ["tu", "つ"], ["te", "て"], ["to", "と"],
  ["na", "な"], ["ni", "に"], ["nu", "ぬ"], ["ne", "ね"], ["no", "の"],
  ["ha", "は"], ["hi", "ひ"], ["fu", "ふ"], ["hu", "ふ"], ["he", "へ"], ["ho", "ほ"],
  ["ma", "ま"], ["mi", "み"], ["mu", "む"], ["me", "め"], ["mo", "も"],
  ["ya", "や"], ["yu", "ゆ"], ["yo", "よ"],
  ["ra", "ら"], ["ri", "り"], ["ru", "る"], ["re", "れ"], ["ro", "ろ"],
  ["wa", "わ"], ["wo", "を"],
  ["ga", "が"], ["gi", "ぎ"], ["gu", "ぐ"], ["ge", "げ"], ["go", "ご"],
  ["za", "ざ"], ["ji", "じ"], ["zi", "じ"], ["zu", "ず"], ["ze", "ぜ"], ["zo", "ぞ"],
  ["da", "だ"], ["di", "ぢ"], ["du", "づ"], ["de", "で"], ["do", "ど"],
  ["ba", "ば"], ["bi", "び"], ["bu", "ぶ"], ["be", "べ"], ["bo", "ぼ"],
  ["pa", "ぱ"], ["pi", "ぴ"], ["pu", "ぷ"], ["pe", "ぺ"], ["po", "ぽ"],
  ["fa", "ふぁ"], ["fi", "ふぃ"], ["fe", "ふぇ"], ["fo", "ふぉ"],
  // Single vowels last.
  ["a", "あ"], ["i", "い"], ["u", "う"], ["e", "え"], ["o", "お"],
];

/** Convert a latin-letter string to its kana reading (Hepburn-ish).
 *  Returns null when the string contains anything that cannot be
 *  read as romaji, so callers only add the variant when it is real. */
export function romajiToKana(input: string): string | null {
  const s = input.toLowerCase();
  if (!/^[a-z'\-]+$/.test(s) || !/[aeiou]/.test(s)) return null;
  let out = "";
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === "-" || ch === "'") {
      out += "ー";
      i += 1;
      continue;
    }
    // Geminate consonant (kk, sshi…) → っ, except "n".
    if (
      i + 1 < s.length &&
      s[i + 1] === ch &&
      !"aeioun".includes(ch)
    ) {
      out += "っ";
      i += 1;
      continue;
    }
    // "n" at the end or before a non-vowel/y → ん.
    if (ch === "n" && (i + 1 >= s.length || !"aeiouy".includes(s[i + 1]))) {
      out += "ん";
      i += 1;
      continue;
    }
    let matched = false;
    for (const [roma, kana] of ROMAJI_TABLE) {
      if (s.startsWith(roma, i)) {
        out += kana;
        i += roma.length;
        matched = true;
        break;
      }
    }
    if (!matched) return null;
  }
  return out || null;
}

/**
 * The set of normalised forms a query should be matched with: the
 * plain normalisation, plus its kana reading when the query is
 * latin-only romaji. Candidates are compared against every variant.
 */
export function searchVariants(query: string): string[] {
  const base = normalizeSearchText(query);
  if (!base) return [];
  const variants = [base];
  if (/^[a-z0-9'\- ]+$/.test(base)) {
    const kana = romajiToKana(base.replace(/ /g, ""));
    if (kana && kana !== base) variants.push(kana);
  }
  return variants;
}

const candidateCache = new Map<string, string>();
const CANDIDATE_CACHE_MAX = 4000;

/** Memoised candidate-side normalisation (bounded cache). */
export function normalizeCandidate(text: string): string {
  const hit = candidateCache.get(text);
  if (hit !== undefined) return hit;
  const norm = normalizeSearchText(text);
  if (candidateCache.size >= CANDIDATE_CACHE_MAX) candidateCache.clear();
  candidateCache.set(text, norm);
  return norm;
}

/** True when any normalised haystack contains any query variant. */
export function normalizedIncludes(haystack: string, query: string): boolean {
  if (!query.trim()) return true;
  const hay = normalizeCandidate(haystack);
  return searchVariants(query).some((v) => hay.includes(v));
}
