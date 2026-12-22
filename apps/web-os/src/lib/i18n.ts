// i18n core: natural-key (Japanese source string) dictionaries, 6 languages.
//
// Design: web-os-i18n-design-20261127.md §2.
// - t("保存する") looks up the current language's translation; missing
//   entries fall back to the Japanese key itself, so untranslated UI still
//   renders (in Japanese) instead of breaking.
// - Interpolation: {name} placeholders filled from the params object.
// - Language persists in OsSettings.lang AND a device-level mirror
//   (webos.sys.lang.v1, raw key like oobe) so the very first setup screen
//   and the lock screen can render before user settings are readable.
// - Arabic switches <html dir="rtl">; everything else is ltr.
import { useEffect, useState } from "react";
import { getSettings, updateSettings, useOsSettings } from "./settings";

// Raw device-level storage for the language mirror. webos.sys.* keys are
// global by design (lib/users' namespacing passes them through verbatim),
// so plain localStorage access is equivalent to the raw accessors — and
// this module stays free of the users module (which registry.ts, imported
// by vite.config in Node, must never drag in transitively).
function rawGetItem(key: string): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function rawSetItem(key: string, value: string): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

export type Lang = "ja" | "en" | "zh" | "ar" | "it" | "ru";
export const LANGS: Lang[] = ["ja", "en", "zh", "ar", "it", "ru"];

/** Each language's name in its own script (for pickers). */
export const LANG_LABELS: Record<Lang, string> = {
  ja: "日本語",
  en: "English",
  zh: "中文（简体）",
  ar: "العربية",
  it: "Italiano",
  ru: "Русский",
};

export type DictEntry = Partial<Record<Exclude<Lang, "ja">, string>>;
export type Dict = Record<string, DictEntry>;

const MIRROR_KEY = "webos.sys.lang.v1";
export const LANG_EVENT = "webos-lang-changed";

const store = new Map<string, DictEntry>();

/** Register a dictionary module (common / shell / per-app scopes). */
export function registerDict(dict: Dict): void {
  for (const [key, entry] of Object.entries(dict)) {
    const prev = store.get(key);
    store.set(key, prev ? { ...entry, ...prev } : entry);
  }
}

function isLang(v: unknown): v is Lang {
  return typeof v === "string" && (LANGS as string[]).includes(v);
}

function detectInitialLang(): Lang {
  try {
    const mirror = rawGetItem(MIRROR_KEY);
    if (isLang(mirror)) return mirror;
  } catch {
    /* ignore */
  }
  // settings' default is already navigator-aware (see settings.ts).
  const fromSettings = getSettings().lang;
  if (isLang(fromSettings)) return fromSettings;
  return "ja";
}

let currentLang: Lang = detectInitialLang();

export function getLang(): Lang {
  return currentLang;
}

export function isRtl(lang: Lang = currentLang): boolean {
  return lang === "ar";
}

function applyDocumentLang(lang: Lang): void {
  const el = document.documentElement;
  el.lang = lang === "zh" ? "zh-CN" : lang;
  el.dir = lang === "ar" ? "rtl" : "ltr";
}

/** Switch the whole OS language: settings + mirror + <html> + event. */
export function setLang(lang: Lang): void {
  currentLang = lang;
  applyDocumentLang(lang);
  try {
    rawSetItem(MIRROR_KEY, lang);
  } catch {
    /* ignore */
  }
  if (getSettings().lang !== lang) {
    updateSettings({ lang });
  }
  window.dispatchEvent(new CustomEvent<Lang>(LANG_EVENT, { detail: lang }));
}

/** Call once at boot (main.tsx / App) so <html lang/dir> match the mirror.
 *  Also persists the detected language to the mirror, so id-keyed lookups
 *  that read the mirror directly (apps/registry.ts) agree from first boot. */
export function initLang(): void {
  applyDocumentLang(currentLang);
  try {
    rawSetItem(MIRROR_KEY, currentLang);
  } catch {
    /* ignore */
  }
}

function interpolate(text: string, params?: Record<string, unknown>): string {
  if (!params) return text;
  return text.replace(/\{([^{}]+)\}/g, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : whole,
  );
}

/**
 * Translate a Japanese UI string into the current language.
 * Falls back to the key itself when no translation is registered.
 */
export function t(jp: string, params?: Record<string, unknown>): string {
  if (currentLang === "ja") return interpolate(jp, params);
  const entry = store.get(jp);
  const translated = entry?.[currentLang as Exclude<Lang, "ja">];
  // Structural guarantee: t() ALWAYS returns a string. Dictionary
  // values are gated to strings (i18n-check-types.mjs), but if a bad
  // entry ever slipped through, fall back to the Japanese key rather
  // than handing a non-string to interpolate / React (an object as a
  // React child is error #31).
  return interpolate(typeof translated === "string" ? translated : jp, params);
}

/** Non-React alias (registry / services / whatsnew data modules). */
export const tNow = t;

/** React hook: re-renders the component when the language changes. */
export function useLang(): Lang {
  const settings = useOsSettings();
  const settingsLang = settings.lang;
  const [lang, setLangState] = useState<Lang>(() =>
    isLang(settingsLang) ? settingsLang : currentLang,
  );
  useEffect(() => {
    if (isLang(settingsLang) && settingsLang !== currentLang) {
      currentLang = settingsLang;
      applyDocumentLang(settingsLang);
      setLangState(settingsLang);
    }
  }, [settingsLang]);
  useEffect(() => {
    const onLang = (e: Event) => {
      const detail = (e as CustomEvent<Lang>).detail;
      if (isLang(detail)) setLangState(detail);
    };
    window.addEventListener(LANG_EVENT, onLang);
    return () => window.removeEventListener(LANG_EVENT, onLang);
  }, []);
  return lang;
}
