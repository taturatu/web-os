import { useEffect, useState } from "react";

/**
 * お知らせ読み上げと声で探す (Wave 11): thin wrappers over the
 * Web Speech API.
 *
 * - Speech synthesis reads new notifications aloud (connected at
 *   exactly one point: lib/notify's postNotification出口).
 * - Speech recognition is only a dictation aid for the Spotlight
 *   input — the recognized text is typed into the search box and
 *   nothing runs automatically.
 * - Both are progressive enhancement: unsupported browsers get a
 *   plain explanation in Settings / Spotlight and everything else
 *   keeps working exactly as before.
 */

export interface SpeechPrefs {
  /** Read notifications aloud. */
  enabled: boolean;
  /** Synthesis rate (0.5 – 2). */
  rate: number;
}

const KEY = "webos.speech.v1";
const DEFAULTS: SpeechPrefs = { enabled: false, rate: 1 };
/** One reading never runs longer than this many characters. */
const SPEAK_MAX_CHARS = 300;

const listeners = new Set<() => void>();
function notify(): void {
  listeners.forEach((fn) => fn());
}

export function loadSpeechPrefs(): SpeechPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<SpeechPrefs>;
    return {
      enabled: parsed.enabled === true,
      rate:
        typeof parsed.rate === "number" && parsed.rate >= 0.5 && parsed.rate <= 2
          ? parsed.rate
          : DEFAULTS.rate,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSpeechPrefs(prefs: SpeechPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
  notify();
}

export function useSpeechPrefs(): SpeechPrefs {
  const [prefs, setPrefs] = useState<SpeechPrefs>(() => loadSpeechPrefs());
  useEffect(() => {
    const fn = () => setPrefs(loadSpeechPrefs());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return prefs;
}

export function speechSynthesisSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/** Speak text aloud when the user opted in. Silent no-op when
 *  unsupported or disabled — callers never branch on this. */
export function speakIfEnabled(text: string): void {
  const prefs = loadSpeechPrefs();
  if (!prefs.enabled || !speechSynthesisSupported()) return;
  const clean = text.replace(/\s+/g, " ").trim().slice(0, SPEAK_MAX_CHARS);
  if (!clean) return;
  try {
    const u = new SpeechSynthesisUtterance(clean);
    u.rate = prefs.rate;
    u.lang = document.documentElement.lang || "ja-JP";
    window.speechSynthesis.speak(u);
  } catch {
    /* speech is an enhancement, never an error path */
  }
}

/** Test playback from Settings (works regardless of the toggle,
 *  so the user can hear the voice/rate before opting in). */
export function speakTest(text: string): void {
  if (!speechSynthesisSupported()) return;
  const prefs = loadSpeechPrefs();
  try {
    const u = new SpeechSynthesisUtterance(text.slice(0, SPEAK_MAX_CHARS));
    u.rate = prefs.rate;
    u.lang = document.documentElement.lang || "ja-JP";
    window.speechSynthesis.speak(u);
  } catch {
    /* ignore */
  }
}

/* ---------------- recognition (声で探す) ---------------- */

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

type RecognitionCtor = new () => SpeechRecognitionLike;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechRecognitionSupported(): boolean {
  return recognitionCtor() !== null;
}

export interface DictationHandle {
  stop: () => void;
}

/**
 * Start one dictation session. The final transcript is handed to
 * onText once; onError receives a short machine-readable reason
 * ("unsupported" | "denied" | "failed" | "empty").
 */
export function startDictation(
  onText: (text: string) => void,
  onError: (reason: string) => void,
): DictationHandle | null {
  const Ctor = recognitionCtor();
  if (!Ctor) {
    onError("unsupported");
    return null;
  }
  let rec: SpeechRecognitionLike;
  try {
    rec = new Ctor();
  } catch {
    onError("failed");
    return null;
  }
  rec.lang = document.documentElement.lang || "ja-JP";
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  let settled = false;
  rec.onresult = (e) => {
    const text = e.results?.[0]?.[0]?.transcript?.trim() ?? "";
    settled = true;
    if (text) onText(text);
    else onError("empty");
  };
  rec.onerror = (e) => {
    if (settled) return;
    settled = true;
    onError(
      e?.error === "not-allowed" || e?.error === "service-not-allowed"
        ? "denied"
        : "failed",
    );
  };
  rec.onend = () => {
    if (!settled) {
      settled = true;
      onError("empty");
    }
  };
  try {
    rec.start();
  } catch {
    onError("failed");
    return null;
  }
  return {
    stop: () => {
      try {
        rec.stop();
      } catch {
        /* ignore */
      }
    },
  };
}
