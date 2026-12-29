import { useCallback, useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";

import { t } from "../lib/i18n";
import { dispatchOsAction, parseOsCommand } from "../lib/osActions";
import "./i18n/OchakoApp";
import { I18nText } from "../components/I18nText";
import { trackAiPrompt } from "../lib/activityAnalytics";
/**
 * おちゃこAI — the user's own self-built chat AI ("おちゃこ"), whose
 * canonical home is the public site https://taturatu.github.io/ochako-web/
 * (ONNX model tamasann/ochako-v3 on HuggingFace, inference fully in the
 * browser). The site sends no X-Frame-Options / CSP frame-ancestors
 * (verified 2026-11-25), so this app shows the real site inside a Web OS
 * window — the single source of truth stays on the public site, and
 * model updates there apply here automatically.
 *
 * Why the `credentialless` attribute: Web OS is served with
 * Cross-Origin-Embedder-Policy: credentialless (needed for v86's
 * crossOriginIsolated). Under COEP, a plain cross-origin iframe document
 * is blocked (net::ERR_BLOCKED_BY_RESPONSE — the subframe's missing
 * Cross-Origin-Resource-Policy "defaults to same-origin by COEP",
 * measured 2026-11-25). Marking the iframe `credentialless` makes
 * Chrome load it in a credentialless context, which is allowed.
 * Trade-off of that mode: the framed site's storage (cookies,
 * localStorage, Cache Storage) is ephemeral, so the site's
 * "save the model in the browser" option does not persist across
 * window opens — the model may download again next time. The
 * "↗ 公開サイト" button opens the full site in a normal tab where
 * saving works as designed.
 *
 * This file is only the wrapper (header + iframe); the chat UI and the
 * model are the public site's own implementation, not written here.
 *
 * B11 renovation (2026-12-01): a companion panel joins the wrapper —
 * a question-template collection (presets + user-added, searchable,
 * copy-to-clipboard for pasting into the chat), a persistent memo
 * pad with export, a frame zoom (75/100/125%), a focus mode that
 * hides the header, a load elapsed timer, a dark surround switch
 * and an on-device usage log (open count + last opened date). The
 * framed site itself is unchanged.
 */
const SITE_URL = "https://taturatu.github.io/ochako-web/";

const TPL_KEY = "webos.ochako.templates.v1";
const MEMO_KEY = "webos.ochako.memo.v1";
const ZOOM_KEY = "webos.ochako.zoom.v1";
const DARK_KEY = "webos.ochako.dark.v1";
const USAGE_KEY = "webos.ochako.usage.v1";

const PRESET_TEMPLATES: string[] = [
  "おはよう！今日の気分はどう？",
  "面白い話をして",
  "クイズを出して",
  "今日の運勢を占って",
  "しりとりしよう",
  "おすすめの本を教えて",
];

function loadTemplates(): string[] {
  try {
    const raw = localStorage.getItem(TPL_KEY);
    if (!raw) return [];
    const v = JSON.parse(raw) as string[];
    return Array.isArray(v) ? v.filter((x) => typeof x === "string" && x) : [];
  } catch {
    return [];
  }
}

export default function OchakoApp() {
  const [loaded, setLoaded] = useState(false);
  const [frameKey, setFrameKey] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [panel, setPanel] = useState<"none" | "templates" | "memo">("none");
  const [templates, setTemplates] = useState<string[]>(loadTemplates);
  const [tplInput, setTplInput] = useState("");
  const [tplFilter, setTplFilter] = useState("");
  const [memo, setMemo] = useState<string>(() => {
    try {
      return localStorage.getItem(MEMO_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [zoom, setZoom] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem(ZOOM_KEY));
      return v === 0.75 || v === 1.25 ? v : 1;
    } catch {
      return 1;
    }
  });
  const [focus, setFocus] = useState(false);
  // Background override (2026-12-18, debug report v2 #7): the
  // surround now follows the OS colour scheme by default, and
  // this toggle only *forces the light background* back on. The
  // storage key keeps its legacy name and "1"/"0" format
  // (webos.ochako.dark.v1); "1" now means "force light".
  const [forceLight, setForceLight] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DARK_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [copied, setCopied] = useState("");
  const [cmd, setCmd] = useState("");
  const [cmdMsg, setCmdMsg] = useState("");
  const submitOsCommand = () => {
    const parsed = parseOsCommand(cmd);
    if (!parsed) {
      setCmdMsg(t("OSコマンドとして認識できませんでした（例: メモ帳に書いて: 買い物 / ブラウザで example.com / テーマ macOS）"));
      return;
    }
    dispatchOsAction(parsed.action);
    setCmdMsg(parsed.reply);
    setCmd("");
  };
  const [elapsed, setElapsed] = useState(0);
  const startedRef = useRef(Date.now());
  const [usage, setUsage] = useState<{ count: number; last: number }>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(USAGE_KEY) ?? "null") as {
        count: number;
        last: number;
      } | null;
      if (v && typeof v.count === "number") return v;
    } catch {
      /* ignore */
    }
    return { count: 0, last: 0 };
  });

  // Set `credentialless` BEFORE assigning src: the attribute only takes
  // effect for navigations started after it is present.
  useEffect(() => {
    const f = iframeRef.current;
    if (!f) return;
    f.setAttribute("credentialless", "");
    f.src = SITE_URL;
  }, [frameKey]);

  // Usage log: count this open once per mount.
  useEffect(() => {
    setUsage((prev) => {
      const next = { count: prev.count + 1, last: Date.now() };
      try {
        localStorage.setItem(USAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load elapsed timer until the frame reports loaded.
  useEffect(() => {
    if (loaded) return;
    startedRef.current = Date.now();
    const id = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedRef.current) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [loaded, frameKey]);

  const reload = useCallback(() => {
    setLoaded(false);
    setElapsed(0);
    setFrameKey((k) => k + 1);
  }, []);

  const copyText = useCallback((text: string, mark: string) => {
    void navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setCopied(mark);
        window.setTimeout(() => setCopied(""), 1500);
      })
      .catch(() => {});
  }, []);

  const addTemplate = useCallback(() => {
    const v = tplInput.trim();
    if (!v) return;
    setTemplates((prev) => {
      const next = [v, ...prev.filter((x) => x !== v)].slice(0, 50);
      try {
        localStorage.setItem(TPL_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    setTplInput("");
  }, [tplInput]);

  const removeTemplate = useCallback((v: string) => {
    setTemplates((prev) => {
      const next = prev.filter((x) => x !== v);
      try {
        localStorage.setItem(TPL_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const exportMemo = useCallback(() => {
    const blob = new Blob([memo], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "ochako-memo.txt";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, [memo]);

  const allTemplates = [...templates, ...PRESET_TEMPLATES.filter((p) => !templates.includes(p))];
  const shownTemplates = allTemplates.filter((x) => !tplFilter || x.includes(tplFilter));

  return (
    <div className={`flex h-full flex-col ${forceLight ? "bg-[#f7f5f2]" : "bg-[#f7f5f2] dark:bg-slate-900"}`}>
      {!focus && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
          <LucideGlyph name="bot" size={14} />
          <span className="font-semibold text-slate-800 dark:text-slate-100">{t("おちゃこAI")}</span>
          <span className="hidden text-slate-500 dark:text-slate-400 md:inline">
            {t("（自作モデル / ブラウザ内で推論）")}</span>
          <span className="flex-1" />
          <button
            className={`rounded px-2 py-1 text-slate-800 dark:text-slate-100 ${panel === "templates" ? "bg-sky-600 hover:bg-sky-500" : "bg-slate-700 hover:bg-slate-600"}`}
            onClick={() => setPanel((p) => (p === "templates" ? "none" : "templates"))}
          >
            {t("質問テンプレート")}</button>
          <button
            className={`rounded px-2 py-1 text-slate-800 dark:text-slate-100 ${panel === "memo" ? "bg-sky-600 hover:bg-sky-500" : "bg-slate-700 hover:bg-slate-600"}`}
            onClick={() => setPanel((p) => (p === "memo" ? "none" : "memo"))}
          >
            {t("メモ")}</button>
          <select
            value={String(zoom)}
            onChange={(e) => {
              const v = Number(e.target.value);
              setZoom(v);
              try {
                localStorage.setItem(ZOOM_KEY, String(v));
              } catch {
                /* ignore */
              }
            }}
            className="rounded bg-slate-700 px-1.5 py-1 text-slate-800 dark:text-slate-100"
            aria-label={t("表示の拡大")}
          >
            <option value="0.75">75%</option>
            <option value="1">100%</option>
            <option value="1.25">125%</option>
          </select>
          <button
            className="rounded bg-slate-700 px-2 py-1 text-slate-800 dark:text-slate-100 hover:bg-slate-600"
            onClick={() => setFocus(true)}
            title={t("上のバーを隠して画面を広く使う")}
          >
            {t("集中モード")}</button>
          <button
            className="rounded bg-slate-700 px-2 py-1 text-slate-800 dark:text-slate-100 hover:bg-slate-600"
            onClick={reload}
            title={t("再読み込み")}
          >
            {t("↻ 再読み込み")}</button>
          <button
            className="rounded bg-slate-700 px-2 py-1 text-slate-800 dark:text-slate-100 hover:bg-slate-600"
            onClick={() => window.open(SITE_URL, "_blank", "noopener")}
            title={t("公開サイトを新しいタブで開く（モデルの保存はこちらが確実です）")}
          >
            {<I18nText jp={"公開サイト"} />}</button>
        </div>
      )}
      {!focus && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-300 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-950/40 px-3 py-1.5 text-xs">
          <span className="font-semibold text-slate-600 dark:text-slate-300">{t("OSコマンド")}</span>
          <input
            value={cmd}
            onChange={(e) => setCmd(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitOsCommand();
            }}
            placeholder={t("例: メモ帳に書いて: 買い物 / ブラウザで example.com / テーマ macOS")}
            aria-label={t("OSコマンド")}
            className="min-w-0 flex-1 rounded-full bg-white px-3 py-1 text-slate-800 placeholder:text-slate-400 outline-none ring-sky-600 focus:ring-2 dark:bg-slate-800 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={submitOsCommand}
            className="rounded-full bg-sky-600 px-3 py-1 font-semibold text-white hover:bg-sky-500"
          >
            {t("実行")}</button>
          {([
            ["メモ", "メモ帳に書いて: "],
            ["URL", "ブラウザで "],
            ["テーマ", "テーマ "],
            ["アプリ", "アプリ: "],
          ] as const).map(([label, prefix]) => (
            <button
              key={label}
              type="button"
              onClick={() => setCmd(prefix)}
              className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
            >
              {label}
            </button>
          ))}
          {cmdMsg && (
            <span className="w-full text-[11px] text-emerald-600 dark:text-emerald-300">{cmdMsg}</span>
          )}
        </div>
      )}
      {focus && (
        <button
          className="absolute right-2 top-2 z-30 rounded-full bg-slate-900/85 px-3 py-1 text-xs text-slate-800 dark:text-slate-100 shadow hover:bg-slate-100 dark:bg-slate-800"
          onClick={() => setFocus(false)}
        >
          {t("バーを表示")}</button>
      )}
      {panel === "templates" && !focus && (
        <div className="max-h-64 overflow-y-auto border-b border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-700 dark:text-slate-200">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={tplFilter}
              onChange={(e) => setTplFilter(e.target.value)}
              placeholder={t("テンプレートを検索")}
              aria-label={t("テンプレートを検索")}
              className="min-w-0 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none ring-sky-600 focus:ring-2"
            />
            <input
              value={tplInput}
              onChange={(e) => setTplInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") addTemplate();
              }}
              placeholder={t("新しいテンプレート")}
              aria-label={t("新しいテンプレート")}
              className="min-w-0 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none ring-sky-600 focus:ring-2"
            />
            <button
              onClick={addTemplate}
              className="rounded-full bg-sky-600 px-3 py-1.5 font-medium text-white hover:bg-sky-500"
            >
              {t("追加")}</button>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            {t("タップでコピーして、チャットの入力欄に貼り付けて使います。")}</p>
          <div className="mt-1.5 space-y-1.5">
            {shownTemplates.map((x) => (
              <div key={x} className="flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2">
                <button
                  className="min-w-0 flex-1 truncate text-left hover:text-sky-300"
                  onClick={() => copyText(x, x)}
                  title={x}
                >
                  {copied === x ? t("コピーしました") : x}
                </button>
                {templates.includes(x) && (
                  <button
                    className="shrink-0 rounded bg-slate-700 px-1.5 py-0.5 text-slate-600 dark:text-slate-300 hover:bg-slate-600"
                    onClick={() => removeTemplate(x)}
                    title={t("削除")}
                  >
                    <LucideGlyph name="x" size={14} />
                  </button>
                )}
              </div>
            ))}
            {shownTemplates.length === 0 && (
              <p className="text-slate-500">{t("テンプレートがありません。")}</p>
            )}
          </div>
        </div>
      )}
      {panel === "memo" && !focus && (
        <div className="border-b border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-700 dark:text-slate-200">
          <div className="mb-1.5 flex items-center gap-2">
            <span className="font-semibold text-slate-600 dark:text-slate-300">{t("メモ")}</span>
            <span className="text-[11px] text-slate-500">
              {t("開いた回数：")} {usage.count}
              {usage.last > 0 && ` ・ ${t("前回：")} ${new Date(usage.last).toLocaleDateString()}`}
            </span>
            <span className="flex-1" />
            <button
              onClick={() => {
                const v = !forceLight;
                setForceLight(v);
                try {
                  localStorage.setItem(DARK_KEY, v ? "1" : "0");
                } catch {
                  /* ignore */
                }
              }}
              className="rounded bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-700"
            >
              {forceLight ? t("暗い背景") : t("明るい背景")}
            </button>
            <button
              onClick={exportMemo}
              className="rounded bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-700"
            >
              {t("メモを書き出す")}</button>
          </div>
          <textarea
            value={memo}
            onChange={(e) => {
              setMemo(e.target.value);
              try {
                localStorage.setItem(MEMO_KEY, e.target.value);
              } catch {
                /* ignore */
              }
            }}
            className="h-24 w-full resize-none rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-sm text-slate-800 dark:text-slate-100 outline-none ring-sky-600 focus:ring-2"
            placeholder={t("おちゃことの会話メモ")}
            aria-label={t("おちゃことの会話メモ")}
          />
        </div>
      )}
      <div className="relative flex-1 overflow-hidden">
        {!loaded && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 text-slate-500">
            <div><LucideGlyph name="bot" size={36} /></div>
            <div className="text-sm">{t("おちゃこAIを読み込み中…")}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {t("読み込み中")} {elapsed} {t("秒")}</div>
            <div className="max-w-sm px-4 text-center text-xs text-slate-500 dark:text-slate-400">
              {t("初回はモデルのダウンロードと読み込み方法の選択があります。そのままお待ちください。")}</div>
          </div>
        )}
        <div
          className="h-full w-full"
          style={{
            transform: zoom !== 1 ? `scale(${zoom})` : undefined,
            transformOrigin: "top left",
            width: zoom !== 1 ? `${100 / zoom}%` : undefined,
            height: zoom !== 1 ? `${100 / zoom}%` : undefined,
          }}
        >
          <iframe
            key={frameKey}
            ref={iframeRef}
            title={t("おちゃこAI（ブラウザ版）")}
            className="h-full w-full border-0"
            onLoad={() => {
              setLoaded(true);
              // Activity analytics: おちゃこAI opened (the chat itself lives in the cross-origin iframe).
              trackAiPrompt("ochako");
            }}
            allow="clipboard-write"
          />
        </div>
      </div>
    </div>
  );
}
