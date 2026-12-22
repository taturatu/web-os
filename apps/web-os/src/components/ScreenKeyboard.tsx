import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "./AppIcon";
import { t } from "../lib/i18n";
import {
  convertRomajiBuffer,
  deleteBackwardInField,
  editableTarget,
  insertIntoField,
  isSensitiveField,
  kanaCandidates,
  latinCandidates,
  learnWord,
  loadScreenKeyboardPrefs,
  prefersNumericLayout,
  transformLastKana,
  useScreenKeyboardPrefs,
  type EditableEl,
  type KbdCandidate,
} from "../lib/screenKeyboard";

/**
 * 画面キーボード (Wave 11, W11-10): the OS's own on-screen
 * keyboard. Mounted once by App inside the (lock-hidden) desktop
 * wrapper, so it can never appear over the lock screen.
 *
 * Behaviour contract:
 * - Renders nothing until the user enables it in Settings
 *   (loadScreenKeyboardPrefs().enabled), and then only while a
 *   text field is focused.
 * - Secret fields never open it: editableTarget() refuses
 *   password / credential fields, and focus moving into one
 *   closes it — no candidates, no learning for them, ever.
 * - Keys use onPointerDown + preventDefault so tapping a key
 *   never moves focus out of the field being typed into.
 * - Japanese input is composition-based: romaji or direct kana
 *   accumulate in the keyboard's own bar (with candidates) and
 *   only committed text reaches the field. Latin layout types
 *   directly and learns whole words at word boundaries.
 */

type Layout = "romaji" | "kana" | "abc" | "num";

const ROMAJI_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const ABC_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const NUM_ROWS = ["1234567890", "-/:;()&@.,", "!?'+*=¥%#"];
const KANA_ROWS = [
  ["あ", "い", "う", "え", "お"],
  ["か", "き", "く", "け", "こ"],
  ["さ", "し", "す", "せ", "そ"],
  ["た", "ち", "つ", "て", "と"],
  ["な", "に", "ぬ", "ね", "の"],
  ["は", "ひ", "ふ", "へ", "ほ"],
  ["ま", "み", "む", "め", "も"],
  ["や", "ゆ", "よ", "ー", "゛"],
  ["ら", "り", "る", "れ", "ろ"],
  ["わ", "を", "ん", "、", "。"],
];

const keyCls =
  "flex min-h-[48px] min-w-0 flex-1 items-center justify-center rounded-lg bg-black/[0.06] px-1 text-base text-slate-800 shadow-sm transition hover:bg-black/[0.1] active:bg-black/[0.16] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/15 dark:active:bg-white/25";
const wideKeyCls = `${keyCls} flex-[1.6]`;
const candCls =
  "min-h-[44px] shrink-0 rounded-full bg-black/[0.05] px-3.5 text-sm text-slate-800 transition hover:bg-black/[0.1] active:bg-black/[0.16] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/15";

export default function ScreenKeyboard() {
  const prefs = useScreenKeyboardPrefs();
  const [target, setTarget] = useState<EditableEl | null>(null);
  const [layout, setLayout] = useState<Layout>("romaji");
  const [romaji, setRomaji] = useState("");
  const [kana, setKana] = useState("");
  const [abcWord, setAbcWord] = useState("");
  const [shift, setShift] = useState(false);
  const targetRef = useRef<EditableEl | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const setCurrentTarget = useCallback((el: EditableEl | null) => {
    if (targetRef.current !== el) {
      targetRef.current = el;
      setRomaji("");
      setKana("");
      setAbcWord("");
      if (el) setLayout(prefersNumericLayout(el) ? "num" : "romaji");
    }
    setTarget(el);
  }, []);

  /* Follow focus around the shell. Focus landing on a secret or
   * non-text field closes the keyboard; focus staying inside the
   * keyboard itself (possible via keyboard navigation) is ignored. */
  useEffect(() => {
    if (!prefs.enabled) {
      setCurrentTarget(null);
      return;
    }
    const onFocusIn = (ev: FocusEvent) => {
      const el = ev.target as Element | null;
      if (el && rootRef.current?.contains(el)) return;
      setCurrentTarget(editableTarget(el));
    };
    document.addEventListener("focusin", onFocusIn, true);
    // A field focused before the keyboard was enabled.
    setCurrentTarget(editableTarget(document.activeElement));
    return () => document.removeEventListener("focusin", onFocusIn, true);
  }, [prefs.enabled, setCurrentTarget]);

  /* Keep the field visible above the keyboard when it opens. */
  useEffect(() => {
    if (!target) return;
    const id = window.setTimeout(() => {
      target.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, 60);
    return () => window.clearTimeout(id);
  }, [target]);

  const { kana: convertedKana, pending } = useMemo(
    () => convertRomajiBuffer(romaji),
    [romaji],
  );
  const reading = layout === "romaji" ? convertedKana : kana;
  const hasComposition = layout === "romaji" ? romaji.length > 0 : kana.length > 0;

  const candidates: KbdCandidate[] = useMemo(() => {
    if (!target || isSensitiveField(target)) return [];
    if (layout === "romaji" || layout === "kana") {
      return reading ? kanaCandidates(reading) : [];
    }
    if (layout === "abc") return latinCandidates(abcWord);
    return [];
  }, [target, layout, reading, abcWord]);

  /** Learning gate: prefs on + the field is not a secret field.
   *  The keyboard never opens for secret fields, and this check
   *  is the second lock on the same door. */
  const mayLearn = useCallback((): boolean => {
    if (!loadScreenKeyboardPrefs().learning) return false;
    const el = targetRef.current;
    return !!el && !isSensitiveField(el);
  }, []);

  const commitText = useCallback(
    (text: string, learnAs: string | null) => {
      const el = targetRef.current;
      if (!el || !text) return;
      insertIntoField(el, text);
      if (learnAs && mayLearn()) learnWord(text, learnAs);
      setRomaji("");
      setKana("");
      setAbcWord("");
    },
    [mayLearn],
  );

  const commitComposition = useCallback(
    (useTopCandidate: boolean) => {
      if (!hasComposition) return;
      if (useTopCandidate && candidates.length > 0) {
        commitText(candidates[0].text, reading);
      } else {
        // Committing the reading as typed: leftover romaji letters
        // ride along as-is so nothing the user typed is dropped.
        commitText(reading + pending, reading);
      }
    },
    [hasComposition, candidates, commitText, reading, pending],
  );

  const learnAbcWord = useCallback(() => {
    if (abcWord && mayLearn()) learnWord(abcWord, abcWord.toLowerCase());
    setAbcWord("");
  }, [abcWord, mayLearn]);

  const pressChar = (ch: string) => {
    const el = targetRef.current;
    if (!el) return;
    if (layout === "romaji") {
      setRomaji((v) => (v + ch).slice(-64));
      return;
    }
    if (layout === "kana") {
      if (ch === "゛") {
        setKana((v) => transformLastKana(v, "dakuten"));
      } else if (ch === "小") {
        setKana((v) => transformLastKana(v, "small"));
      } else {
        setKana((v) => (v + ch).slice(-64));
      }
      return;
    }
    // abc / num: type straight into the field.
    insertIntoField(el, ch);
    if (layout === "abc") {
      if (/[a-zA-Z0-9]$/.test(ch)) setAbcWord((v) => (v + ch).slice(-48));
      else learnAbcWord();
    }
  };

  const pressSpace = () => {
    const el = targetRef.current;
    if (!el) return;
    if (hasComposition) {
      commitComposition(true);
      return;
    }
    if (layout === "abc") learnAbcWord();
    insertIntoField(el, " ");
  };

  const pressEnter = () => {
    const el = targetRef.current;
    if (!el) return;
    if (hasComposition) {
      commitComposition(false);
      return;
    }
    if (layout === "abc") learnAbcWord();
    if (el instanceof HTMLTextAreaElement || el.isContentEditable) {
      insertIntoField(el, "\n");
    }
  };

  const pressBackspace = () => {
    const el = targetRef.current;
    if (!el) return;
    if (layout === "romaji" && romaji) {
      setRomaji((v) => v.slice(0, -1));
      return;
    }
    if (layout === "kana" && kana) {
      setKana((v) => v.slice(0, -1));
      return;
    }
    if (layout === "abc" && abcWord) setAbcWord((v) => v.slice(0, -1));
    deleteBackwardInField(el);
  };

  const pickCandidate = (cand: KbdCandidate) => {
    const el = targetRef.current;
    if (!el) return;
    if (layout === "abc") {
      // The typed prefix is already in the field: take it back
      // and put the whole candidate in its place.
      for (let i = 0; i < abcWord.length; i++) deleteBackwardInField(el);
      insertIntoField(el, cand.text);
      if (mayLearn()) learnWord(cand.text, cand.text.toLowerCase());
      setAbcWord("");
      return;
    }
    commitText(cand.text, reading);
  };

  const switchLayout = (next: Layout) => {
    // Moving between the Japanese layouts keeps the composition:
    // romaji converts into the kana buffer, kana stays as-is.
    if (layout === "romaji" && next === "kana" && romaji) {
      setKana(convertedKana + pending);
      setRomaji("");
    }
    setLayout(next);
  };

  if (!prefs.enabled || !target) return null;

  const keepFocus = (ev: React.PointerEvent) => ev.preventDefault();

  const charKey = (ch: string, label?: string) => (
    <button
      key={ch}
      type="button"
      className={keyCls}
      onPointerDown={keepFocus}
      onClick={() => pressChar(ch)}
      aria-label={label ?? ch}
    >
      {label ?? ch}
    </button>
  );

  return (
    <div
      ref={rootRef}
      data-webos-screen-kbd="1"
      className="fixed inset-x-0 bottom-0 z-[14000] border-t border-black/10 bg-white/95 shadow-[0_-8px_30px_rgba(0,0,0,0.18)] backdrop-blur dark:border-white/10 dark:bg-slate-900/95"
      role="group"
      aria-label={t("画面キーボード")}
    >
      <div className="mx-auto max-w-3xl px-2 pb-2 pt-1.5 sm:px-3">
        {/* Candidate / composition bar */}
        <div className="flex min-h-[44px] items-center gap-1.5 overflow-x-auto pb-1.5">
          {hasComposition && (
            <span
              className="min-h-[44px] shrink-0 content-center rounded-full bg-sky-600/10 px-3.5 text-sm font-medium text-sky-900 underline decoration-sky-500 decoration-2 underline-offset-4 dark:bg-sky-400/15 dark:text-sky-100"
              aria-live="polite"
            >
              {reading}
              {pending && <span className="no-underline opacity-70">{pending}</span>}
            </span>
          )}
          {candidates.map((cand) => (
            <button
              key={`${cand.source}-${cand.text}`}
              type="button"
              className={candCls}
              onPointerDown={keepFocus}
              onClick={() => pickCandidate(cand)}
              aria-label={t("候補「{text}」を入力", { text: cand.text })}
            >
              {cand.text}
            </button>
          ))}
          <span className="flex-1" />
          <button
            type="button"
            className={candCls}
            onPointerDown={keepFocus}
            onClick={() => setCurrentTarget(null)}
            aria-label={t("画面キーボードを閉じる")}
          >
            <LucideGlyph name="x" size={14} />
          </button>
        </div>

        {/* Key rows */}
        {layout === "kana" ? (
          <div className="flex flex-col gap-1.5">
            {KANA_ROWS.map((row, i) => (
              <div key={i} className="flex gap-1.5">
                {row.map((ch) => charKey(ch))}
                {i === KANA_ROWS.length - 1 && (
                  <button
                    type="button"
                    className={keyCls}
                    onPointerDown={keepFocus}
                    onClick={() => setKana((v) => transformLastKana(v, "small"))}
                    aria-label={t("小さい文字にする")}
                  >
                    小
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {(layout === "num" ? NUM_ROWS : layout === "abc" ? ABC_ROWS : ROMAJI_ROWS).map(
              (row, i) => (
                <div key={i} className="flex gap-1.5 px-0.5">
                  {i === 2 && layout !== "num" && (
                    <button
                      type="button"
                      className={wideKeyCls}
                      onPointerDown={keepFocus}
                      onClick={() => layout === "abc" && setShift((v) => !v)}
                      aria-label={t("大文字に切り替え")}
                      aria-pressed={layout === "abc" ? shift : undefined}
                    >
                      ⇧
                    </button>
                  )}
                  {[...row].map((ch) =>
                    charKey(
                      layout === "abc" && shift ? ch.toUpperCase() : ch,
                      layout === "abc" && shift ? ch.toUpperCase() : ch,
                    ),
                  )}
                  {i === 2 && (
                    <button
                      type="button"
                      className={wideKeyCls}
                      onPointerDown={keepFocus}
                      onClick={pressBackspace}
                      aria-label={t("1文字消す")}
                    >
                      ⌫
                    </button>
                  )}
                </div>
              ),
            )}
          </div>
        )}

        {/* Bottom row: layout switches + space + enter */}
        <div className="mt-1.5 flex gap-1.5">
          <button
            type="button"
            className={keyCls}
            onPointerDown={keepFocus}
            onClick={() => switchLayout("romaji")}
            aria-pressed={layout === "romaji"}
            aria-label={t("ローマ字入力に切り替え")}
          >
            あ
          </button>
          <button
            type="button"
            className={keyCls}
            onPointerDown={keepFocus}
            onClick={() => switchLayout("kana")}
            aria-pressed={layout === "kana"}
            aria-label={t("かな入力に切り替え")}
          >
            かな
          </button>
          <button
            type="button"
            className={keyCls}
            onPointerDown={keepFocus}
            onClick={() => switchLayout("abc")}
            aria-pressed={layout === "abc"}
            aria-label={t("英数入力に切り替え")}
          >
            ABC
          </button>
          <button
            type="button"
            className={keyCls}
            onPointerDown={keepFocus}
            onClick={() => switchLayout("num")}
            aria-pressed={layout === "num"}
            aria-label={t("数字・記号入力に切り替え")}
          >
            123
          </button>
          {layout === "kana" && (
            <button
              type="button"
              className={keyCls}
              onPointerDown={keepFocus}
              onClick={pressBackspace}
              aria-label={t("1文字消す")}
            >
              ⌫
            </button>
          )}
          <button
            type="button"
            className={`${keyCls} flex-[3]`}
            onPointerDown={keepFocus}
            onClick={pressSpace}
            aria-label={
              hasComposition ? t("変換する") : t("スペース")
            }
          >
            {hasComposition ? t("変換") : t("スペース")}
          </button>
          <button
            type="button"
            className={`${keyCls} flex-[1.4]`}
            onPointerDown={keepFocus}
            onClick={pressEnter}
            aria-label={t("確定／改行")}
          >
            ⏎ {t("確定")}
          </button>
        </div>
      </div>
    </div>
  );
}
