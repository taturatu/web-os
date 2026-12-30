import { useEffect, useRef, useState } from "react";
import type { MLCEngine } from "@mlc-ai/web-llm";

import { t } from "../lib/i18n";
import "./i18n/OfflineAiApp";
import { I18nText } from "../components/I18nText";
import { trackAiPrompt } from "../lib/activityAnalytics";

/**
 * Offline AI chat — Wave 4 (2026-12-13).
 *
 * Runs a real LLM entirely on-device with WebLLM (@mlc-ai/web-llm,
 * dynamically imported so the heavy runtime only loads when this app
 * is used) on top of WebGPU. The model weights are downloaded from
 * the internet on first use and cached by the browser; after that
 * the chat works offline and nothing leaves the device.
 *
 * If WebGPU is unavailable the app explains why and stops — it never
 * pretends to generate.
 */

interface ModelOption {
  id: string; // must exist in web-llm's prebuiltAppConfig
  label: string;
  size: string; // rough download size, shown as an estimate
}

// IDs verified against @mlc-ai/web-llm@0.2.79 prebuiltAppConfig.
const MODELS: ModelOption[] = [
  { id: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC", label: "Qwen2.5 0.5B", size: "400MB" },
  { id: "Llama-3.2-1B-Instruct-q4f16_1-MLC", label: "Llama 3.2 1B", size: "800MB" },
  { id: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC", label: "Qwen2.5 1.5B", size: "1.1GB" },
  { id: "Llama-3.2-3B-Instruct-q4f16_1-MLC", label: "Llama 3.2 3B", size: "2GB" },
];

const MODEL_KEY = "webos.offlineai.model.v1";
const MSGS_KEY = "webos.offlineai.messages.v1";

// Starter prompts shown only while the conversation is empty; tapping
// one sends it immediately (same generation path as a typed message).
const SUGGESTIONS: string[] = [
  "自己紹介を短くして",
  "俳句をひとつ作って",
  "今日の献立のアイデアを3つ教えて",
];

interface Msg {
  role: "user" | "assistant";
  content: string;
}

function loadMessages(): Msg[] {
  try {
    const raw = localStorage.getItem(MSGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Msg[];
    return Array.isArray(parsed)
      ? parsed.filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      : [];
  } catch {
    return [];
  }
}

type Phase = "checking" | "unsupported" | "idle" | "loading" | "ready" | "error";

const btnCls =
  "rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50";
const ghostBtnCls =
  "rounded-lg border border-black/15 px-3 py-1.5 text-sm font-medium hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10 disabled:opacity-50";

export default function OfflineAiApp() {
  const [phase, setPhase] = useState<Phase>("checking");
  const [unsupportedReason, setUnsupportedReason] = useState<string>("");
  const [modelId, setModelId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(MODEL_KEY);
      return saved && MODELS.some((m) => m.id === saved) ? saved : MODELS[0].id;
    } catch {
      return MODELS[0].id;
    }
  });
  const [cached, setCached] = useState<boolean | null>(null);
  const [progress, setProgress] = useState<{ pct: number; text: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>(loadMessages);
  const [input, setInput] = useState("");
  const [generating, setGenerating] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  // 2026-12-30: deleting a downloaded model (storage cleanup — the
  // 0.5B model alone is ~1.1 GB of browser cache with no other way
  // to free it from inside the app; Settings' "clear all caches"
  // also exists but wipes everything else too).
  const [clearingCache, setClearingCache] = useState(false);

  const engineRef = useRef<MLCEngine | null>(null);
  const loadedModelRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const model = MODELS.find((m) => m.id === modelId) ?? MODELS[0];

  // WebGPU support check (never throws — failure just means unsupported).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const gpu = (
          navigator as unknown as {
            gpu?: { requestAdapter: () => Promise<unknown> };
          }
        ).gpu;
        if (!gpu) throw new Error("WebGPU API (navigator.gpu) is not available");
        const adapter = await gpu.requestAdapter();
        if (!adapter) throw new Error(t("WebGPUアダプタが見つかりませんでした"));
        if (!cancelled) setPhase("idle");
      } catch (e) {
        if (!cancelled) {
          setUnsupportedReason(e instanceof Error ? e.message : String(e));
          setPhase("unsupported");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Cache presence for the selected model.
  useEffect(() => {
    if (phase === "unsupported" || phase === "checking") return;
    let cancelled = false;
    (async () => {
      try {
        const webllm = await import("@mlc-ai/web-llm");
        const has = await webllm.hasModelInCache(modelId);
        if (!cancelled) setCached(has);
      } catch {
        if (!cancelled) setCached(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [modelId, phase]);

  useEffect(() => {
    try {
      localStorage.setItem(MSGS_KEY, JSON.stringify(messages.slice(-100)));
    } catch {
      /* storage unavailable */
    }
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  // Unload the engine when the window closes.
  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      const engine = engineRef.current;
      engineRef.current = null;
      if (engine) {
        void engine.unload().catch(() => undefined);
      }
    };
  }, []);

  const loadModel = async () => {
    setPhase("loading");
    setErrorMsg(null);
    setProgress({ pct: 0, text: "" });
    try {
      const webllm = await import("@mlc-ai/web-llm");
      const engine = await webllm.CreateMLCEngine(modelId, {
        initProgressCallback: (report) => {
          setProgress({ pct: Math.round(report.progress * 100), text: report.text });
        },
      });
      engineRef.current = engine;
      loadedModelRef.current = modelId;
      try {
        localStorage.setItem(MODEL_KEY, modelId);
      } catch {
        /* storage unavailable */
      }
      setCached(true);
      setPhase("ready");
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
      setPhase("error");
    } finally {
      setProgress(null);
    }
  };

  /** Remove this model's downloaded weights from the browser cache
   *  (frees the disk space shown as "容量の目安"). Unloads the engine
   *  first when the same model is loaded so the memory is released
   *  too; the app stays usable — 「読み込む」 downloads it again. */
  const deleteModelCache = async () => {
    if (phase === "loading" || generating || clearingCache) return;
    setClearingCache(true);
    setErrorMsg(null);
    try {
      const engine = engineRef.current;
      if (engine && loadedModelRef.current === modelId) {
        engineRef.current = null;
        loadedModelRef.current = null;
        await engine.unload().catch(() => undefined);
        setPhase("idle");
      }
      const webllm = await import("@mlc-ai/web-llm");
      await webllm.deleteModelAllInfoInCache(modelId);
      setCached(false);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setClearingCache(false);
    }
  };

  // Shared streaming generation used by send / suggestion chips / regenerate.
  const runGeneration = async (history: Msg[]) => {
    const engine = engineRef.current;
    if (!engine || generating) return;
    // Activity analytics: count the request only (never the prompt text).
    trackAiPrompt("offline");
    setMessages([...history, { role: "assistant", content: "" }]);
    setGenerating(true);
    try {
      const stream = await engine.chat.completions.create({
        messages: history.map((m) => ({ role: m.role, content: m.content })),
        stream: true,
      });
      let acc = "";
      for await (const chunk of stream) {
        const delta = chunk.choices[0]?.delta?.content ?? "";
        if (delta) {
          acc += delta;
          setMessages([...history, { role: "assistant", content: acc }]);
        }
      }
      if (!acc) {
        const reply = await engine.getMessage();
        setMessages([...history, { role: "assistant", content: reply }]);
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
      setMessages(history);
    } finally {
      setGenerating(false);
    }
  };

  const send = async () => {
    const text = input.trim();
    if (!text) return;
    setInput("");
    await runGeneration([...messages, { role: "user", content: text }]);
  };

  const sendSuggestion = async (text: string) => {
    if (phase !== "ready" || generating) return;
    await runGeneration([...messages, { role: "user", content: text }]);
  };

  const lastUserIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") return i;
    }
    return -1;
  })();
  const canRegenerate =
    phase === "ready" && !generating && lastUserIdx >= 0 && messages.length > lastUserIdx + 1;

  const regenerate = async () => {
    if (!canRegenerate) return;
    // Drop everything after the last user message and generate it again.
    await runGeneration(messages.slice(0, lastUserIdx + 1));
  };

  const copyMessage = async (idx: number, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIdx(idx);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopiedIdx(null), 1500);
    } catch {
      /* clipboard unavailable — leave the label unchanged */
    }
  };

  const stop = async () => {
    try {
      await engineRef.current?.interruptGenerate();
    } catch {
      /* nothing generating */
    }
  };

  const clear = () => {
    setMessages([]);
    setErrorMsg(null);
    try {
      localStorage.removeItem(MSGS_KEY);
    } catch {
      /* storage unavailable */
    }
  };

  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <header className="border-b border-black/10 px-4 py-2.5 dark:border-white/10">
        <h1 className="text-base font-bold">{<I18nText jp={"オフラインAI"} />}</h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {t("端末内（WebGPU）で動くLLMチャットです。会話は外部サーバーへ送信されません。")}
        </p>
      </header>

      {phase === "unsupported" ? (
        <div className="mx-auto flex max-w-lg flex-col gap-2 p-6">
          <p className="text-sm leading-relaxed">
            {t("WebGPUに対応していないため、この端末・ブラウザではオフラインAIを使えません。")}
          </p>
          {unsupportedReason && (
            <p className="rounded-lg bg-black/5 px-3 py-2 font-mono text-xs dark:bg-white/10">
              {t("理由: {reason}", { reason: unsupportedReason })}
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 border-b border-black/10 px-4 py-2 dark:border-white/10">
            <label className="text-sm font-medium">{t("モデル")}</label>
            <select
              className="rounded-lg border border-black/15 bg-white px-2 py-1.5 text-sm dark:border-white/15 dark:bg-white/10"
              value={modelId}
              disabled={phase === "loading" || generating}
              onChange={(e) => {
                setModelId(e.target.value);
                if (loadedModelRef.current !== e.target.value) setPhase("idle");
              }}
            >
              {MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {t("容量の目安: 約{size}", { size: model.size })}
              {cached === true && <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">{t("キャッシュ済み")}</span>}
            </span>
            <button
              type="button"
              className={btnCls}
              disabled={phase === "checking" || phase === "loading" || (phase === "ready" && loadedModelRef.current === modelId)}
              onClick={() => void loadModel()}
            >
              {phase === "loading" ? t("読み込み中…") : t("読み込む")}
            </button>
            {cached === true && (
              <button
                type="button"
                className={ghostBtnCls}
                onClick={() => void deleteModelCache()}
                disabled={phase === "loading" || generating || clearingCache}
                title={t("このモデルのダウンロード済みデータ（約{size}）をブラウザのキャッシュから削除します", { size: model.size })}
              >
                {clearingCache ? t("削除中…") : t("モデルのキャッシュを削除（約{size}）", { size: model.size })}
              </button>
            )}
            <button type="button" className={ghostBtnCls} onClick={clear} disabled={messages.length === 0}>
              {t("会話をクリア")}
            </button>
            <button
              type="button"
              className={ghostBtnCls}
              onClick={() => void regenerate()}
              disabled={!canRegenerate}
              title={t("最後の質問への返答を作り直します")}
            >
              {t("↻ 再生成")}
            </button>
          </div>

          <p className="border-b border-black/10 px-4 py-1.5 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
            {t("初回はモデルをインターネットからダウンロードし、ブラウザにキャッシュされます。2回目以降はダウンロードなしで、オフラインでも使えます。")}
          </p>

          {phase === "loading" && progress && (
            <div className="border-b border-black/10 px-4 py-2 dark:border-white/10">
              <div className="h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                <div className="h-full bg-violet-500 transition-all" style={{ width: `${progress.pct}%` }} />
              </div>
              <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                {progress.pct}% — {progress.text}
              </p>
            </div>
          )}
          {phase === "ready" && (
            <p className="border-b border-black/10 px-4 py-1.5 text-xs text-emerald-700 dark:border-white/10 dark:text-emerald-300">
              {t("読み込み完了。メッセージを送れます。")}
            </p>
          )}
          {errorMsg && (
            <p className="border-b border-black/10 px-4 py-1.5 text-xs text-red-600 dark:border-white/10 dark:text-red-400">
              {phase === "error"
                ? t("読み込みに失敗しました: {error}", { error: errorMsg })
                : t("生成に失敗しました: {error}", { error: errorMsg })}
            </p>
          )}

          <div ref={scrollRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
            {messages.length === 0 && phase === "ready" && (
              <div className="flex flex-col items-start gap-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t("たとえば、こんな質問から始められます（タップで送信）:")}
                </p>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="rounded-full border border-violet-500/40 bg-violet-500/10 px-3 py-1.5 text-sm text-violet-700 hover:bg-violet-500/20 dark:text-violet-200"
                      onClick={() => void sendSuggestion(s)}
                    >
                      {t(s)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
                <div
                  className={
                    m.role === "user"
                      ? "max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-violet-600 px-3 py-2 text-sm text-white"
                      : "max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-bl-sm bg-black/5 px-3 py-2 text-sm dark:bg-white/10"
                  }
                >
                  <div className="mb-0.5 flex items-center justify-between gap-3 text-[10px] font-semibold opacity-70">
                    <span>{m.role === "user" ? t("あなた") : "AI"}</span>
                    {m.content && !(generating && i === messages.length - 1) && (
                      <button
                        type="button"
                        className="font-normal underline-offset-2 hover:underline"
                        onClick={() => void copyMessage(i, m.content)}
                      >
                        {copiedIdx === i ? t("コピー済み") : t("コピー")}
                      </button>
                    )}
                  </div>
                  {m.content}
                  {generating && i === messages.length - 1 && m.role === "assistant" && (
                    <span className="ml-1 animate-pulse">▍</span>
                  )}
                </div>
              </div>
            ))}
            {generating && <p className="text-xs text-slate-400">{t("生成中…")}</p>}
          </div>

          <div className="flex items-end gap-2 border-t border-black/10 p-3 dark:border-white/10">
            <textarea
              className="max-h-32 min-h-10 flex-1 resize-y rounded-lg border border-black/15 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 dark:border-white/15 dark:bg-white/10"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={phase === "ready" ? t("メッセージを入力…") : t("モデルを読み込んでください")}
              disabled={phase !== "ready"}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            {generating ? (
              <button type="button" className={btnCls} onClick={() => void stop()}>
                {t("停止")}
              </button>
            ) : (
              <button type="button" className={btnCls} disabled={phase !== "ready" || !input.trim()} onClick={() => void send()}>
                {t("送信")}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
