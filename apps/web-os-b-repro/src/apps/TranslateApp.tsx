import { useCallback, useEffect, useRef, useState } from "react";
import { usePhoneLayout } from "../lib/phoneLayout";

/**
 * 翻訳 — リアルタイム翻訳＋音声入力リアルタイム翻訳。
 *
 * 翻訳バックエンドは MyMemory（https://api.mymemory.translated.net）。
 * 無料・キー不要で、ブラウザから直接 fetch できる（CORS
 * `Access-Control-Allow-Origin: *` を実測確認済み）。Lingva /
 * LibreTranslate の公開インスタンスも実測したが、到達不能・
 * Cloudflare チャレンジ・キー必須などで採用できなかった。
 * 正直な制限（UI にも表示）：匿名無料枠は IP ごとに1日あたり
 * 上限があり（目安 約1,000 ワード/日）、1リクエスト約500文字まで
 * なので長文は文の区切りで分割して送る。
 *
 * 音声入力は「音声入力メモ」と同じ Web Speech API
 * （SpeechRecognition / webkitSpeechRecognition、continuous +
 * interimResults）。認識の中間結果は原文欄に逐次表示され、
 * そのまま逐次翻訳される。確定した文は翻訳も確定する。
 * 読み上げは speechSynthesis。
 */

const LANGS: { code: string; label: string; speech: string }[] = [
  { code: "ja", label: "日本語", speech: "ja-JP" },
  { code: "en", label: "英語", speech: "en-US" },
  { code: "zh-CN", label: "中国語（簡体）", speech: "zh-CN" },
  { code: "zh-TW", label: "中国語（繁体）", speech: "zh-TW" },
  { code: "ko", label: "韓国語", speech: "ko-KR" },
  { code: "es", label: "スペイン語", speech: "es-ES" },
  { code: "fr", label: "フランス語", speech: "fr-FR" },
  { code: "de", label: "ドイツ語", speech: "de-DE" },
  { code: "it", label: "イタリア語", speech: "it-IT" },
  { code: "pt", label: "ポルトガル語", speech: "pt-PT" },
  { code: "ru", label: "ロシア語", speech: "ru-RU" },
  { code: "th", label: "タイ語", speech: "th-TH" },
  { code: "vi", label: "ベトナム語", speech: "vi-VN" },
  { code: "id", label: "インドネシア語", speech: "id-ID" },
];

function speechLang(code: string): string {
  return LANGS.find((l) => l.code === code)?.speech ?? code;
}

const CHUNK = 450;

/** Split text into <=CHUNK pieces, preferring sentence boundaries. */
function chunkText(text: string): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > CHUNK) {
    const head = rest.slice(0, CHUNK);
    let cut = -1;
    for (const sep of ["。", "．", ".", "！", "!", "？", "?", "\n", "、", " "]) {
      const i = head.lastIndexOf(sep);
      if (i > cut) cut = i;
    }
    if (cut < CHUNK * 0.4) cut = CHUNK;
    else cut += 1;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) out.push(rest);
  return out;
}

interface MmResponse {
  responseData?: { translatedText?: string };
  responseStatus?: string | number;
  quotaFinished?: boolean | null;
}

async function translateChunk(text: string, from: string, to: string): Promise<string> {
  const url =
    "https://api.mymemory.translated.net/get?q=" +
    encodeURIComponent(text) +
    "&langpair=" +
    encodeURIComponent(from + "|" + to);
  const res = await fetch(url);
  const data = (await res.json()) as MmResponse;
  const translated = data.responseData?.translatedText ?? "";
  const status = String(data.responseStatus ?? "");
  if (
    data.quotaFinished ||
    status === "429" ||
    /YOU USED ALL AVAILABLE FREE TRANSLATIONS/i.test(translated)
  ) {
    throw new Error(
      "無料翻訳の1日あたりの上限に達しました（MyMemory の無料枠）。時間をおいて試してください。",
    );
  }
  if (status !== "200" || !translated) {
    throw new Error("翻訳できませんでした（" + (status || "応答なし") + "）");
  }
  return translated;
}

/* ---- Web Speech API（音声入力メモと同じ方式・型定義） ---- */
interface SpeechAlternativeLike {
  transcript: string;
}
interface SpeechResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechAlternativeLike;
}
interface SpeechResultEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechResultEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const SR_ERROR_MESSAGES: Record<string, string> = {
  "not-allowed": "マイクの使用が許可されていません。ブラウザのアドレスバー付近からマイクを許可してください。",
  "service-not-allowed": "音声認識サービスが許可されていません。",
  "no-speech": "音声が検出されませんでした。",
  network: "ネットワークエラーで音声認識ができませんでした。",
  aborted: "音声認識が中断されました。",
  "audio-capture": "マイクが見つからないか、使用できませんでした。",
  "language-not-supported": "この言語の音声認識にブラウザが対応していません。",
};
/** これらのエラーでは自動再開せず、音声入力を終了する。 */
const SR_FATAL = new Set(["not-allowed", "service-not-allowed", "audio-capture", "language-not-supported"]);

export default function TranslateApp() {
  const phone = usePhoneLayout();
  const [from, setFrom] = useState("ja");
  const [to, setTo] = useState("en");
  /** 確定した原文（手入力・音声認識の確定分）。 */
  const [input, setInput] = useState("");
  /** 音声認識の中間結果（未確定）。 */
  const [interim, setInterim] = useState("");
  const [output, setOutput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [listening, setListening] = useState(false);
  const [srError, setSrError] = useState("");
  const seqRef = useRef(0);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const wantListeningRef = useRef(false);
  const fromRef = useRef(from);
  fromRef.current = from;

  const srSupported = getSpeechRecognitionCtor() !== null;
  const ttsSupported = typeof window !== "undefined" && "speechSynthesis" in window;

  /** 翻訳対象の原文（確定分＋認識中間結果）。 */
  const effectiveText = (input + interim).trim();
  const provisional = interim.trim().length > 0;

  /* ---------- リアルタイム翻訳（debounce 付き） ---------- */
  useEffect(() => {
    if (!effectiveText) {
      seqRef.current++;
      setOutput("");
      setBusy(false);
      setError("");
      return;
    }
    if (from === to) {
      seqRef.current++;
      setOutput("");
      setBusy(false);
      return;
    }
    const timer = window.setTimeout(() => {
      const seq = ++seqRef.current;
      setBusy(true);
      setError("");
      (async () => {
        try {
          const parts: string[] = [];
          for (const chunk of chunkText(effectiveText)) {
            parts.push(await translateChunk(chunk, from, to));
          }
          if (seqRef.current !== seq) return;
          setOutput(parts.join(""));
        } catch (e) {
          if (seqRef.current !== seq) return;
          const raw = e instanceof Error ? e.message : String(e);
          setError(
            raw === "Failed to fetch"
              ? "通信に失敗しました。ネットワーク接続を確認してください。"
              : raw,
          );
        } finally {
          if (seqRef.current === seq) setBusy(false);
        }
      })();
    }, 450);
    return () => window.clearTimeout(timer);
  }, [effectiveText, from, to]);

  /* ---------- 音声入力（音声入力メモと同じ方式） ---------- */
  const startRecognition = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = speechLang(fromRef.current);
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let interimText = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i];
        const transcript = result[0]?.transcript ?? "";
        if (result.isFinal) {
          if (transcript) setInput((prev) => prev + transcript);
        } else {
          interimText += transcript;
        }
      }
      setInterim(interimText);
    };
    rec.onerror = (e) => {
      if (SR_FATAL.has(e.error)) {
        wantListeningRef.current = false;
        setSrError(SR_ERROR_MESSAGES[e.error] ?? `音声認識エラーが発生しました（${e.error}）`);
      } else if (e.error !== "no-speech" && e.error !== "aborted") {
        setSrError(SR_ERROR_MESSAGES[e.error] ?? `音声認識エラーが発生しました（${e.error}）`);
      }
    };
    rec.onend = () => {
      if (recRef.current === rec) recRef.current = null;
      setInterim("");
      if (wantListeningRef.current) {
        // Chrome は無音などで勝手に止まるので、ユーザーが止めるまで自動再開する。
        window.setTimeout(() => {
          if (wantListeningRef.current && !recRef.current) {
            try {
              startRecognition();
            } catch {
              /* 再開失敗時は次の onend に任せる */
            }
          }
        }, 250);
      } else {
        setListening(false);
      }
    };
    recRef.current = rec;
    rec.start();
  }, []);

  const startListening = useCallback(() => {
    if (!srSupported || wantListeningRef.current) return;
    setSrError("");
    setInterim("");
    wantListeningRef.current = true;
    setListening(true);
    try {
      startRecognition();
    } catch {
      wantListeningRef.current = false;
      setListening(false);
      setSrError("音声認識を開始できませんでした。");
    }
  }, [srSupported, startRecognition]);

  const stopListening = useCallback(() => {
    wantListeningRef.current = false;
    setListening(false);
    setInterim("");
    const rec = recRef.current;
    recRef.current = null;
    if (rec) {
      rec.onend = null;
      rec.onerror = null;
      rec.onresult = null;
      try {
        rec.stop();
      } catch {
        /* not running */
      }
    }
  }, []);

  // アンマウント時に認識と読み上げを止める。
  useEffect(
    () => () => {
      wantListeningRef.current = false;
      const rec = recRef.current;
      recRef.current = null;
      if (rec) {
        rec.onend = null;
        rec.onerror = null;
        rec.onresult = null;
        try {
          rec.stop();
        } catch {
          /* not running */
        }
      }
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    },
    [],
  );

  /** 翻訳元言語が変わったら、認識中なら新しい言語で聞き直す。 */
  const changeFrom = useCallback(
    (code: string) => {
      setFrom(code);
      if (wantListeningRef.current) {
        const rec = recRef.current;
        recRef.current = null;
        if (rec) {
          rec.onend = null;
          rec.onerror = null;
          rec.onresult = null;
          try {
            rec.stop();
          } catch {
            /* not running */
          }
        }
        setInterim("");
        window.setTimeout(() => {
          if (wantListeningRef.current && !recRef.current) {
            try {
              startRecognition();
            } catch {
              /* noop */
            }
          }
        }, 200);
      }
    },
    [startRecognition],
  );

  const swap = useCallback(() => {
    const newFrom = to;
    setTo(from);
    changeFrom(newFrom);
    setInput(output);
    setOutput(input);
    setError("");
  }, [from, to, input, output, changeFrom]);

  /* ---------- 読み上げ ---------- */
  const speak = useCallback((text: string, langCode: string) => {
    if (!("speechSynthesis" in window) || !text.trim()) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = speechLang(langCode);
    window.speechSynthesis.speak(u);
  }, []);

  const copy = useCallback(async () => {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setError("コピーに失敗しました。");
    }
  }, [output]);

  const clearAll = useCallback(() => {
    setInput("");
    setInterim("");
    setOutput("");
    setError("");
  }, []);

  const selectCls =
    "rounded-lg border border-slate-600 bg-slate-800 px-2 py-1.5 text-sm text-slate-100";

  const micButton = listening ? (
    <button
      className={`flex items-center justify-center gap-2 rounded-lg bg-red-600 font-semibold text-white hover:bg-red-500 ${
        phone ? "w-full px-4 py-3 text-base" : "px-3 py-1.5 text-sm"
      }`}
      onClick={stopListening}
    >
      <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-white" />
      ■ 停止
    </button>
  ) : (
    <button
      className={`flex items-center justify-center gap-2 rounded-lg bg-emerald-600 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40 ${
        phone ? "w-full px-4 py-3 text-base" : "px-3 py-1.5 text-sm"
      }`}
      onClick={startListening}
      disabled={!srSupported}
      title={srSupported ? "音声入力で話すと、その場で翻訳されます" : "このブラウザは音声認識に未対応です"}
    >
      🎙️ 音声入力
    </button>
  );

  return (
    <div className="flex h-full flex-col bg-slate-900 text-slate-200">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-700 px-3 py-2">
        <span className="text-sm">🗣️</span>
        <span className="font-semibold text-slate-100">翻訳</span>
        {busy && <span className="text-xs text-sky-300">翻訳中…</span>}
        <span className="flex-1" />
        <select className={selectCls} value={from} onChange={(e) => changeFrom(e.target.value)} aria-label="翻訳元の言語">
          {LANGS.map((l) => (
            <option key={l.code} value={l.code}>{l.label}</option>
          ))}
        </select>
        <button
          className="rounded-lg bg-slate-700 px-2.5 py-1.5 text-sm text-slate-100 hover:bg-slate-600"
          onClick={swap}
          title="言語を入れ替え"
        >
          ⇄
        </button>
        <select className={selectCls} value={to} onChange={(e) => setTo(e.target.value)} aria-label="翻訳先の言語">
          {LANGS.map((l) => (
            <option key={l.code} value={l.code}>{l.label}</option>
          ))}
        </select>
        {!phone && micButton}
      </div>

      {phone && <div className="border-b border-slate-800 px-3 py-2">{micButton}</div>}

      {listening && (
        <div className="flex items-center gap-2 border-b border-slate-800 bg-red-950/40 px-3 py-1.5 text-xs text-red-200">
          <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
          音声認識中… {speechLang(from)} で聞き取っています。話すと原文と翻訳がその場で更新されます。
        </div>
      )}
      {!srSupported && (
        <div className="border-b border-slate-800 bg-amber-950/50 px-3 py-1.5 text-xs text-amber-200">
          このブラウザは音声認識（Web Speech API）に未対応のため、音声入力は使えません。Chrome 系ブラウザでお試しください（テキスト翻訳は使えます）。
        </div>
      )}
      {srError && (
        <div className="border-b border-slate-800 bg-red-950/60 px-3 py-1.5 text-xs text-red-200">{srError}</div>
      )}

      <div className="grid flex-1 grid-rows-2 gap-3 overflow-hidden p-3 md:grid-cols-2 md:grid-rows-1">
        <div className="flex min-h-0 flex-col">
          <div className="mb-1 flex items-center justify-between text-xs text-slate-400">
            <span>原文</span>
            <span className="flex items-center gap-2">
              <span>{effectiveText.length} 文字</span>
              {ttsSupported && (
                <button
                  className="rounded bg-slate-700 px-2 py-0.5 text-slate-200 hover:bg-slate-600 disabled:opacity-40"
                  onClick={() => speak(effectiveText, from)}
                  disabled={!effectiveText}
                  title="原文を読み上げ"
                >
                  🔊 読み上げ
                </button>
              )}
              <button
                className="rounded bg-slate-700 px-2 py-0.5 text-slate-200 hover:bg-slate-600 disabled:opacity-40"
                onClick={clearAll}
                disabled={!input && !interim}
              >
                クリア
              </button>
            </span>
          </div>
          <textarea
            className="min-h-0 flex-1 resize-none rounded-xl border border-slate-700 bg-slate-800 p-3 text-sm leading-relaxed text-slate-100 outline-none focus:border-sky-500"
            placeholder={listening ? "聞き取り中…話してください（手入力もできます）" : "翻訳したい文章を入力してください（入力すると自動で翻訳されます）"}
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          {interim && (
            <div className="mt-1.5 rounded-lg border border-sky-800/60 bg-sky-950/40 px-2.5 py-1.5 text-sm text-sky-200">
              🎤 <span className="italic">{interim}</span>
              <span className="ml-2 text-[11px] not-italic text-sky-400">認識中…</span>
            </div>
          )}
        </div>
        <div className="flex min-h-0 flex-col">
          <div className="mb-1 flex items-center justify-between text-xs text-slate-400">
            <span>
              翻訳結果
              {provisional && <span className="ml-2 rounded bg-sky-900/70 px-1.5 py-0.5 text-sky-200">認識中の暫定訳</span>}
              {!provisional && output && <span className="ml-2 text-emerald-400">確定</span>}
            </span>
            <span className="flex items-center gap-2">
              {ttsSupported && (
                <button
                  className="rounded bg-slate-700 px-2 py-0.5 text-slate-200 hover:bg-slate-600 disabled:opacity-40"
                  onClick={() => speak(output, to)}
                  disabled={!output}
                  title="翻訳結果を読み上げ"
                >
                  🔊 読み上げ
                </button>
              )}
              <button
                className="rounded bg-slate-700 px-2 py-0.5 text-slate-200 hover:bg-slate-600 disabled:opacity-40"
                onClick={copy}
                disabled={!output}
              >
                {copied ? "コピーしました" : "📋 コピー"}
              </button>
            </span>
          </div>
          <div
            className={`min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded-xl border border-slate-700 bg-slate-800/60 p-3 text-sm leading-relaxed text-slate-100 ${
              provisional ? "opacity-80" : ""
            }`}
          >
            {from === to && effectiveText ? (
              <span className="text-slate-400">翻訳元と翻訳先の言語が同じです。別の言語を選んでください。</span>
            ) : output ? (
              output
            ) : (
              <span className="text-slate-500">入力すると、ここに翻訳結果がリアルタイムで表示されます</span>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="mx-3 mb-2 rounded-lg border border-red-800 bg-red-950/60 px-3 py-2 text-xs text-red-200">
          {error}
        </div>
      )}
      <div className="border-t border-slate-800 px-3 py-1.5 text-[11px] text-slate-500">
        リアルタイム翻訳（入力・音声とも逐次翻訳）。翻訳エンジン：MyMemory（無料・キー不要）。無料枠には1日あたりの上限があります（目安：1日 約1,000 ワード／IP）。音声認識はブラウザの Web Speech API を使用します。
      </div>
    </div>
  );
}
