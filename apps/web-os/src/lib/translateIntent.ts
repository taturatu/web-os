/**
 * One-shot hand-off into the Translate app (Wave 8): the
 * Spotlight command palette's `> translate <text>` asks the
 * Translate app to translate a text without knowing whether it is
 * already mounted. Mirrors lib/browserIntent: a pending value the
 * app consumes on mount, plus a CustomEvent so an already-mounted
 * app picks the text up right away. The app itself runs the
 * translation through its existing MyMemory path — setting its
 * input is enough, its debounced live translation does the rest.
 */

export const TRANSLATE_TEXT_EVENT = "webos:translate-text";

let pendingText: string | null = null;

export function requestTranslate(text: string): void {
  pendingText = text;
  try {
    window.dispatchEvent(
      new CustomEvent<string>(TRANSLATE_TEXT_EVENT, { detail: text }),
    );
  } catch {
    /* the pending value still covers the not-yet-mounted case */
  }
}

export function takePendingTranslateText(): string | null {
  const text = pendingText;
  pendingText = null;
  return text;
}
