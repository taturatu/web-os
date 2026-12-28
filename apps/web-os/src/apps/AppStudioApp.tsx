import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import QrView from "../components/QrView";
import { buildMiniAppShareUrl, takePendingMiniApp } from "../lib/miniAppShare";
import { markShareIssued } from "../lib/shareRewards";

import { t } from "../lib/i18n";
import "./i18n/AppStudioApp";
/**
 * ミニアプリ工房 (App Studio) — 2026-12-13, Wave 5.
 *
 * A no-code mini-app workshop for non-programmers. Pick a template
 * (notepad / counter / fortune / quiz / stopwatch / checklist),
 * edit a form (title, emoji icon, colour, content items), and the
 * result is a working mini app — the preview is fully operable.
 *
 * Difference from Dev Studio (apps/DevStudioApp.tsx): Dev Studio is
 * for people who write HTML/CSS/JS; its projects are free code run
 * in a sandboxed iframe and can be registered as OS apps. This
 * workshop never executes free code — a mini app is pure
 * declarative JSON (see MiniApp below), which makes it safe and
 * trivially portable: one JSON blob exports / imports a whole app.
 * Mini apps run inside this workshop's own launcher tab (registering
 * them as OS apps is intentionally out of scope here).
 *
 * Storage: localStorage `webos.appstudio.apps.v1` (array of MiniApp).
 * Runtime state that belongs to the app itself (note text, counter
 * value, checklist ticks) lives inside the MiniApp record, so an
 * exported JSON carries the app exactly as last used.
 */

export type MiniKind =
  | "notepad"
  | "counter"
  | "fortune"
  | "quiz"
  | "stopwatch"
  | "checklist";

export interface QuizItem {
  q: string;
  choices: string[];
  answer: number;
}

export interface MiniApp {
  id: string;
  kind: MiniKind;
  title: string;
  icon: string;
  color: string;
  noteText: string;
  counterStart: number;
  counterStep: number;
  counterLabel: string;
  counterValue: number;
  fortuneItems: string[];
  quizItems: QuizItem[];
  checklistItems: string[];
  checklistDone: boolean[];
  createdAt: number;
  updatedAt: number;
}

const KEY = "webos.appstudio.apps.v1";
const EXPORT_KIND = "webos-appstudio-miniapp";

const KIND_LABEL: Record<MiniKind, () => string> = {
  notepad: () => t("メモ帳"),
  counter: () => t("カウンター"),
  fortune: () => t("おみくじ"),
  quiz: () => t("クイズ"),
  stopwatch: () => t("ストップウォッチ"),
  checklist: () => t("チェックリスト"),
};

const KIND_DESC: Record<MiniKind, () => string> = {
  notepad: () => t("思ったことを書き留めるシンプルなメモ"),
  counter: () => t("数を数えるカウンター"),
  fortune: () => t("結果をランダムに引くおみくじ・抽選"),
  quiz: () => t("選択式の問題を出すクイズ"),
  stopwatch: () => t("ラップが取れるストップウォッチ"),
  checklist: () => t("やることのチェックリスト"),
};

const KIND_ICON: Record<MiniKind, string> = {
  notepad: "📝",
  counter: "🔢",
  fortune: "🔮",
  quiz: "❓",
  stopwatch: "⏱️",
  checklist: "✅",
};

const ICON_CHOICES = [
  "📝", "🔢", "🔮", "❓", "⏱️", "✅",
  "🎲", "📌", "💡", "🎯", "📅", "🛒",
  "⭐", "🎵", "🏃", "🍳", "📚", "💰",
];

const COLOR_CHOICES = [
  "#0284c7", "#dc2626", "#059669", "#d97706",
  "#7c3aed", "#db2777", "#0d9488", "#475569",
];

/* ------------------------------------------------------------------ */
/* Storage / validation                                                */
/* ------------------------------------------------------------------ */

function uid(): string {
  return `m${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}
function num(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}
function strArr(v: unknown): string[] {
  return Array.isArray(v)
    ? v.filter((x): x is string => typeof x === "string")
    : [];
}
function boolArr(v: unknown): boolean[] {
  return Array.isArray(v) ? v.map((x) => x === true) : [];
}

const KINDS: MiniKind[] = [
  "notepad", "counter", "fortune", "quiz", "stopwatch", "checklist",
];

/** Validate + normalise any parsed JSON into a MiniApp (fresh id). */
export function normalizeMiniApp(raw: unknown): MiniApp | null {
  if (!raw || typeof raw !== "object") return null;
  const outer = raw as Record<string, unknown>;
  const src =
    outer.app && typeof outer.app === "object"
      ? (outer.app as Record<string, unknown>)
      : outer;
  if (!KINDS.includes(src.kind as MiniKind)) return null;
  const quizItems: QuizItem[] = Array.isArray(src.quizItems)
    ? (src.quizItems as unknown[])
        .filter((q): q is Record<string, unknown> => !!q && typeof q === "object")
        .map((q) => ({
          q: str(q.q),
          choices: strArr(q.choices),
          answer: Math.max(0, Math.floor(num(q.answer, 0))),
        }))
        .filter((q) => q.q !== "" || q.choices.length > 0)
    : [];
  const now = Date.now();
  return {
    id: uid(),
    kind: src.kind as MiniKind,
    title: str(src.title, t("無題のアプリ")),
    icon: str(src.icon, "🧩") || "🧩",
    color: /^#[0-9a-fA-F]{6}$/.test(str(src.color)) ? str(src.color) : "#0284c7",
    noteText: str(src.noteText),
    counterStart: num(src.counterStart, 0),
    counterStep: num(src.counterStep, 1) || 1,
    counterLabel: str(src.counterLabel),
    counterValue: num(src.counterValue, num(src.counterStart, 0)),
    fortuneItems: strArr(src.fortuneItems),
    quizItems,
    checklistItems: strArr(src.checklistItems),
    checklistDone: boolArr(src.checklistDone),
    createdAt: num(src.createdAt, now),
    updatedAt: now,
  };
}

function loadApps(): MiniApp[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    const out: MiniApp[] = [];
    for (const item of raw) {
      const app = normalizeMiniApp(item);
      if (app) {
        // Keep the stored id on load (normalize mints a fresh one).
        const stored = item as Record<string, unknown>;
        const inner =
          stored.app && typeof stored.app === "object"
            ? (stored.app as Record<string, unknown>)
            : stored;
        if (typeof inner.id === "string" && inner.id) app.id = inner.id;
        if (typeof inner.createdAt === "number") app.createdAt = inner.createdAt;
        if (typeof inner.updatedAt === "number") app.updatedAt = inner.updatedAt;
        out.push(app);
      }
    }
    return out;
  } catch {
    return [];
  }
}

function saveApps(list: MiniApp[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* quota: edits simply will not persist */
  }
}

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

function makeFromTemplate(kind: MiniKind): MiniApp {
  const base: MiniApp = {
    id: uid(),
    kind,
    title: KIND_LABEL[kind](),
    icon: KIND_ICON[kind],
    color: COLOR_CHOICES[0],
    noteText: "",
    counterStart: 0,
    counterStep: 1,
    counterLabel: "",
    counterValue: 0,
    fortuneItems: [],
    quizItems: [],
    checklistItems: [],
    checklistDone: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  switch (kind) {
    case "counter":
      base.counterLabel = t("個");
      break;
    case "fortune":
      base.fortuneItems = [
        t("大吉"), t("中吉"), t("小吉"), t("吉"), t("末吉"), t("凶"),
      ];
      break;
    case "quiz":
      base.quizItems = [
        {
          q: t("日本の首都はどこでしょう？"),
          choices: [t("東京"), t("大阪"), t("名古屋"), t("福岡")],
          answer: 0,
        },
      ];
      break;
    case "checklist":
      base.checklistItems = [t("牛乳を買う"), t("卵を買う"), t("洗剤を買う")];
      base.checklistDone = [false, false, false];
      break;
    default:
      break;
  }
  return base;
}

/* ------------------------------------------------------------------ */
/* Ready-made presets (pre-filled variants of the basic templates)     */
/* ------------------------------------------------------------------ */

interface Preset { label: () => string; desc: () => string; build: () => Partial<MiniApp> & { kind: MiniKind } }
const PRESETS: Preset[] = [
  { label: () => t("買い物リスト"), desc: () => t("定番の買い物チェックリスト"), build: () => ({ kind: "checklist", title: t("買い物リスト"), icon: "🛒", color: "#059669", checklistItems: [t("牛乳を買う"), t("卵を買う"), t("パンを買う"), t("野菜を買う")], checklistDone: [false, false, false, false] }) },
  { label: () => t("毎日の習慣チェック"), desc: () => t("続ける習慣を毎日チェック"), build: () => ({ kind: "checklist", title: t("毎日の習慣チェック"), icon: "🌱", color: "#0d9488", checklistItems: [t("水を飲む"), t("散歩する"), t("本を読む"), t("早く寝る")], checklistDone: [false, false, false, false] }) },
  { label: () => t("サイコロ"), desc: () => t("1から6をランダムに引く"), build: () => ({ kind: "fortune", title: t("サイコロ"), icon: "🎲", color: "#7c3aed", fortuneItems: ["1", "2", "3", "4", "5", "6"] }) },
  { label: () => t("得点カウンター"), desc: () => t("ゲームの得点を数える"), build: () => ({ kind: "counter", title: t("得点カウンター"), icon: "🏆", color: "#d97706", counterLabel: t("点"), counterStep: 10, counterStart: 0, counterValue: 0 }) },
  { label: () => t("都道府県クイズ"), desc: () => t("県庁所在地の3問クイズ"), build: () => ({ kind: "quiz", title: t("都道府県クイズ"), icon: "🗾", color: "#0284c7", quizItems: [
    { q: t("北海道の県庁所在地は？"), choices: [t("札幌"), t("仙台"), t("青森")], answer: 0 },
    { q: t("沖縄県の県庁所在地は？"), choices: [t("鹿児島"), t("那覇"), t("宮崎")], answer: 1 },
    { q: t("愛知県の県庁所在地は？"), choices: [t("岐阜"), t("静岡"), t("名古屋")], answer: 2 },
  ] }) },
];
function makeFromPreset(preset: Preset): MiniApp {
  const b = preset.build();
  const app = makeFromTemplate(b.kind);
  return { ...app, ...b, id: uid(), createdAt: Date.now(), updatedAt: Date.now() };
}

/* ------------------------------------------------------------------ */
/* Mini app runtime (renders a MiniApp record; fully operable)         */
/* ------------------------------------------------------------------ */

function NotepadView({ app, onPatch }: { app: MiniApp; onPatch: (patch: Partial<MiniApp>) => void }) {
  const [copied, setCopied] = useState(false);
  const copyText = async () => {
    try { await navigator.clipboard.writeText(app.noteText); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); }
  };
  const downloadTxt = () => {
    const blob = new Blob([app.noteText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${app.title || "note"}.txt`; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  return (
    <div className="flex h-full flex-col gap-2 p-3">
      <textarea value={app.noteText} onChange={(e) => onPatch({ noteText: e.target.value })} placeholder={t("ここにメモを書きます")} className="min-h-40 w-full flex-1 resize-none rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-800 outline-none focus:border-sky-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" />
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span>{t("{count} 文字", { count: app.noteText.length })}</span>
        <span>{t("{count} 行", { count: app.noteText === "" ? 0 : app.noteText.split("\n").length })}</span>
        <span className="ml-auto flex gap-1.5">
          <button type="button" disabled={app.noteText === ""} onClick={() => void copyText()} className="rounded-md border border-slate-300 px-2 py-1 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:hover:bg-slate-700">{copied ? t("コピーしました") : t("メモをコピー")}</button>
          <button type="button" disabled={app.noteText === ""} onClick={downloadTxt} className="rounded-md border border-slate-300 px-2 py-1 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:hover:bg-slate-700">{t("テキストで保存")}</button>
          <button type="button" onClick={() => onPatch({ noteText: "" })} className="rounded-md border border-slate-300 px-2 py-1 hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-700">{t("すべて消す")}</button>
        </span>
      </div>
    </div>
  );
}

function MiniAppView({
  app,
  onPatch,
}: {
  app: MiniApp;
  onPatch: (patch: Partial<MiniApp>) => void;
}) {
  switch (app.kind) {
    case "notepad":
      return <NotepadView app={app} onPatch={onPatch} />;
    case "counter":
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 p-4">
          <div className="text-6xl font-extrabold tabular-nums text-slate-800 dark:text-slate-100">
            {app.counterValue}
            {app.counterLabel && (
              <span className="ml-1 text-xl font-semibold text-slate-500 dark:text-slate-400">
                {app.counterLabel}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="minus"
              onClick={() => onPatch({ counterValue: app.counterValue - app.counterStep })}
              className="h-12 w-12 rounded-full text-2xl font-bold text-white shadow"
              style={{ backgroundColor: app.color }}
            >
              −
            </button>
            <button
              type="button"
              onClick={() => onPatch({ counterValue: app.counterStart })}
              className="rounded-full border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              {t("リセット")}
            </button>
            <button
              type="button"
              aria-label="plus"
              onClick={() => onPatch({ counterValue: app.counterValue + app.counterStep })}
              className="h-12 w-12 rounded-full text-2xl font-bold text-white shadow"
              style={{ backgroundColor: app.color }}
            >
              ＋
            </button>
          </div>
        </div>
      );
    case "fortune":
      return <FortuneView app={app} />;
    case "quiz":
      return <QuizView key={app.id} app={app} />;
    case "stopwatch":
      return <StopwatchView color={app.color} />;
    case "checklist": {
      const total = app.checklistItems.length;
      const done = app.checklistItems.filter((_, i) => app.checklistDone[i]).length;
      return (
        <div className="flex h-full flex-col gap-2 p-3">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: total ? `${(done / total) * 100}%` : "0%",
                  backgroundColor: app.color,
                }}
              />
            </div>
            <span>{t("{done} / {total} 完了", { done, total })}</span>
          </div>
          <ul className="flex-1 space-y-1 overflow-auto">
            {app.checklistItems.map((item, i) => (
              <li key={i}>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                  <input
                    type="checkbox"
                    checked={!!app.checklistDone[i]}
                    onChange={() => {
                      const next = [...app.checklistDone];
                      next[i] = !next[i];
                      onPatch({ checklistDone: next });
                    }}
                    className="h-4 w-4 accent-sky-600"
                  />
                  <span className={app.checklistDone[i] ? "line-through opacity-50" : ""}>
                    {item}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {total > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => onPatch({ checklistDone: app.checklistItems.map(() => true) })} className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-700">{t("すべて完了")}</button>
              <button type="button" onClick={() => onPatch({ checklistDone: app.checklistItems.map(() => false) })} className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-700">{t("チェックをすべて外す")}</button>
              <button type="button" disabled={done === 0} onClick={() => { const items = app.checklistItems.filter((_, i) => !app.checklistDone[i]); onPatch({ checklistItems: items, checklistDone: items.map(() => false) }); }} className="rounded-md border border-rose-300 px-2 py-1 text-xs text-rose-500 hover:bg-rose-50 disabled:opacity-40 dark:border-rose-800 dark:hover:bg-rose-900/30">{t("完了した項目を削除")}</button>
            </div>
          )}
          <AddChecklistItem app={app} onPatch={onPatch} />
        </div>
      );
    }
  }
}

function AddChecklistItem({
  app,
  onPatch,
}: {
  app: MiniApp;
  onPatch: (patch: Partial<MiniApp>) => void;
}) {
  const [text, setText] = useState("");
  const add = () => {
    const v = text.trim();
    if (!v) return;
    onPatch({
      checklistItems: [...app.checklistItems, v],
      checklistDone: [...app.checklistDone, false],
    });
    setText("");
  };
  return (
    <div className="flex gap-2">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") add();
        }}
        placeholder={t("新しい項目")}
        className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-sky-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
      />
      <button
        type="button"
        onClick={add}
        className="rounded-lg px-3 py-2 text-sm font-semibold text-white"
        style={{ backgroundColor: app.color }}
      >
        {t("項目を追加")}
      </button>
    </div>
  );
}

function FortuneView({ app }: { app: MiniApp }) {
  const [result, setResult] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const items = app.fortuneItems.filter((x) => x.trim() !== "");
  if (items.length === 0) {
    return (
      <p className="p-4 text-center text-sm text-slate-500 dark:text-slate-400">
        {t("候補がありません。編集画面で結果の候補を入力してください。")}
      </p>
    );
  }
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-4">
      <div className="flex h-28 w-28 items-center justify-center rounded-full border-4 text-center text-2xl font-extrabold text-slate-800 dark:text-slate-100" style={{ borderColor: app.color }}>
        {result ?? "？"}
      </div>
      <button
        type="button"
        onClick={() => {
          setResult(items[Math.floor(Math.random() * items.length)]);
          setCount((c) => c + 1);
        }}
        className="rounded-full px-6 py-2.5 text-sm font-bold text-white shadow"
        style={{ backgroundColor: app.color }}
      >
        {t("引く")}
      </button>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        {result === null ? t("まだ引いていません") : t("{count} 回引いた", { count })}
      </p>
    </div>
  );
}

function QuizView({ app }: { app: MiniApp }) {
  const items = app.quizItems.filter((q) => q.choices.length >= 2);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  if (items.length === 0) {
    return (
      <p className="p-4 text-center text-sm text-slate-500 dark:text-slate-400">
        {t("問題がありません。編集画面で問題を追加してください。")}
      </p>
    );
  }
  if (finished) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-4 text-center">
        <p className="text-lg font-bold text-slate-800 dark:text-slate-100">
          {t("結果：{total}問中{score}問正解", { total: items.length, score })}
        </p>
        <button
          type="button"
          onClick={() => {
            setIdx(0);
            setPicked(null);
            setScore(0);
            setFinished(false);
          }}
          className="rounded-full px-5 py-2 text-sm font-bold text-white"
          style={{ backgroundColor: app.color }}
        >
          {t("もう一度")}
        </button>
      </div>
    );
  }
  const q = items[Math.min(idx, items.length - 1)];
  const correct = picked !== null && picked === q.answer;
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
        {t("第 {current} 問（全 {total} 問）", { current: idx + 1, total: items.length })}
      </p>
      <p className="text-base font-bold text-slate-800 dark:text-slate-100">{q.q}</p>
      <div className="flex flex-col gap-2">
        {q.choices.map((choice, i) => {
          const isAnswer = picked !== null && i === q.answer;
          const isPicked = picked === i;
          return (
            <button
              key={i}
              type="button"
              disabled={picked !== null}
              onClick={() => {
                setPicked(i);
                if (i === q.answer) setScore((s) => s + 1);
              }}
              className={`rounded-lg border px-3 py-2 text-left text-sm font-medium transition ${
                isAnswer
                  ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                  : isPicked
                    ? "border-rose-400 bg-rose-50 text-rose-600 dark:bg-rose-900/40 dark:text-rose-300"
                    : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              }`}
            >
              {choice}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <div className="mt-auto flex items-center justify-between gap-2">
          <p className={`text-sm font-bold ${correct ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"}`}>
            {correct
              ? t("正解！")
              : t("不正解… 正解は「{answer}」", { answer: q.choices[q.answer] ?? "" })}
          </p>
          <button
            type="button"
            onClick={() => {
              if (idx + 1 >= items.length) setFinished(true);
              else {
                setIdx(idx + 1);
                setPicked(null);
              }
            }}
            className="rounded-full px-4 py-2 text-sm font-bold text-white"
            style={{ backgroundColor: app.color }}
          >
            {idx + 1 >= items.length ? t("結果を見る") : t("次の問題")}
          </button>
        </div>
      )}
    </div>
  );
}

function formatElapsed(ms: number): string {
  const totalCs = Math.floor(ms / 10);
  const cs = totalCs % 100;
  const s = Math.floor(totalCs / 100) % 60;
  const m = Math.floor(totalCs / 6000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(m)}:${pad(s)}.${pad(cs)}`;
}

function StopwatchView({ color }: { color: string }) {
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [laps, setLaps] = useState<number[]>([]);
  const startRef = useRef(0);
  const accRef = useRef(0);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setElapsed(accRef.current + (Date.now() - startRef.current));
    }, 31);
    return () => window.clearInterval(timer);
  }, [running]);

  const toggle = () => {
    if (running) {
      accRef.current += Date.now() - startRef.current;
      setElapsed(accRef.current);
      setRunning(false);
    } else {
      startRef.current = Date.now();
      setRunning(true);
    }
  };
  const reset = () => {
    setRunning(false);
    accRef.current = 0;
    setElapsed(0);
    setLaps([]);
  };

  return (
    <div className="flex h-full flex-col items-center gap-4 p-4">
      <div className="pt-4 text-5xl font-extrabold tabular-nums text-slate-800 dark:text-slate-100">
        {formatElapsed(elapsed)}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={toggle}
          className="rounded-full px-5 py-2 text-sm font-bold text-white"
          style={{ backgroundColor: color }}
        >
          {running ? t("ストップ") : t("スタート")}
        </button>
        <button
          type="button"
          disabled={!running}
          onClick={() => setLaps((ls) => [elapsed, ...ls])}
          className="rounded-full border border-slate-300 px-4 py-2 text-sm text-slate-600 disabled:opacity-40 dark:border-slate-600 dark:text-slate-300"
        >
          {t("ラップ")}
        </button>
        <button
          type="button"
          onClick={reset}
          className="rounded-full border border-slate-300 px-4 py-2 text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300"
        >
          {t("リセット")}
        </button>
      </div>
      {laps.length > 0 && (
        <ul className="w-full flex-1 space-y-1 overflow-auto text-sm tabular-nums text-slate-600 dark:text-slate-300">
          {laps.map((lap, i) => (
            <li
              key={i}
              className="flex justify-between rounded-md bg-slate-100 px-3 py-1.5 dark:bg-slate-800"
            >
              <span>{t("ラップ")} {laps.length - i}</span>
              <span>{formatElapsed(lap)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Editor form                                                         */
/* ------------------------------------------------------------------ */

function FieldLabel({ children }: { children: string }) {
  return (
    <span className="mb-1 block text-xs font-bold text-slate-500 dark:text-slate-400">
      {children}
    </span>
  );
}

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-sky-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100";

function EditorForm({
  app,
  onPatch,
}: {
  app: MiniApp;
  onPatch: (patch: Partial<MiniApp>) => void;
}) {
  const lines = (v: string) => v.split("\n");
  return (
    <div className="space-y-4">
      <div>
        <FieldLabel>{t("タイトル")}</FieldLabel>
        <input
          value={app.title}
          onChange={(e) => onPatch({ title: e.target.value })}
          className={inputCls}
        />
      </div>
      <div>
        <FieldLabel>{t("アイコン")}</FieldLabel>
        <div className="flex flex-wrap items-center gap-1.5">
          {ICON_CHOICES.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onPatch({ icon: emoji })}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border text-lg ${
                app.icon === emoji
                  ? "border-sky-500 bg-sky-50 dark:bg-sky-900/40"
                  : "border-slate-300 hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-700"
              }`}
            >
              {emoji}
            </button>
          ))}
          <input
            value={app.icon}
            onChange={(e) => onPatch({ icon: e.target.value.slice(0, 4) })}
            className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-center text-lg dark:border-slate-600 dark:bg-slate-800"
            aria-label={t("アイコン")}
          />
        </div>
      </div>
      <div>
        <FieldLabel>{t("テーマカラー")}</FieldLabel>
        <div className="flex flex-wrap items-center gap-1.5">
          {COLOR_CHOICES.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              onClick={() => onPatch({ color: c })}
              className={`h-8 w-8 rounded-full border-2 ${app.color === c ? "border-slate-800 dark:border-white" : "border-transparent"}`}
              style={{ backgroundColor: c }}
            />
          ))}
          <input
            type="color"
            value={app.color}
            onChange={(e) => onPatch({ color: e.target.value })}
            className="h-8 w-10 cursor-pointer rounded border border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800"
            aria-label={t("テーマカラー")}
          />
        </div>
      </div>

      {app.kind === "notepad" && (
        <div>
          <FieldLabel>{t("メモの内容")}</FieldLabel>
          <textarea
            value={app.noteText}
            onChange={(e) => onPatch({ noteText: e.target.value })}
            rows={6}
            className={inputCls}
          />
        </div>
      )}

      {app.kind === "counter" && (
        <div className="grid grid-cols-3 gap-2">
          <div>
            <FieldLabel>{t("開始の数")}</FieldLabel>
            <input
              type="number"
              value={app.counterStart}
              onChange={(e) => {
                const v = Number(e.target.value) || 0;
                onPatch({ counterStart: v, counterValue: v });
              }}
              className={inputCls}
            />
          </div>
          <div>
            <FieldLabel>{t("増減の幅")}</FieldLabel>
            <input
              type="number"
              value={app.counterStep}
              onChange={(e) => onPatch({ counterStep: Number(e.target.value) || 1 })}
              className={inputCls}
            />
          </div>
          <div>
            <FieldLabel>{t("単位ラベル")}</FieldLabel>
            <input
              value={app.counterLabel}
              onChange={(e) => onPatch({ counterLabel: e.target.value })}
              className={inputCls}
            />
          </div>
        </div>
      )}

      {app.kind === "fortune" && (
        <div>
          <FieldLabel>{t("結果の候補（1行に1つ）")}</FieldLabel>
          <textarea
            value={app.fortuneItems.join("\n")}
            onChange={(e) => onPatch({ fortuneItems: lines(e.target.value) })}
            rows={7}
            className={inputCls}
          />
        </div>
      )}

      {app.kind === "checklist" && (
        <div>
          <FieldLabel>{t("項目（1行に1つ）")}</FieldLabel>
          <textarea
            value={app.checklistItems.join("\n")}
            onChange={(e) => {
              const items = lines(e.target.value);
              onPatch({
                checklistItems: items,
                checklistDone: items.map((_, i) => !!app.checklistDone[i]),
              });
            }}
            rows={7}
            className={inputCls}
          />
        </div>
      )}

      {app.kind === "quiz" && (
        <div className="space-y-3">
          {app.quizItems.map((q, qi) => (
            <div
              key={qi}
              className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  {t("問題")} {qi + 1}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onPatch({ quizItems: app.quizItems.filter((_, i) => i !== qi) })
                  }
                  className="text-xs font-semibold text-rose-500 hover:underline"
                >
                  {t("この問題を削除")}
                </button>
              </div>
              <div>
                <FieldLabel>{t("問題文")}</FieldLabel>
                <input
                  value={q.q}
                  onChange={(e) => {
                    const next = [...app.quizItems];
                    next[qi] = { ...q, q: e.target.value };
                    onPatch({ quizItems: next });
                  }}
                  className={inputCls}
                />
              </div>
              <div>
                <FieldLabel>{t("選択肢（1行に1つ）")}</FieldLabel>
                <textarea
                  value={q.choices.join("\n")}
                  onChange={(e) => {
                    const next = [...app.quizItems];
                    next[qi] = { ...q, choices: lines(e.target.value) };
                    onPatch({ quizItems: next });
                  }}
                  rows={4}
                  className={inputCls}
                />
              </div>
              <div>
                <FieldLabel>{t("正解")}</FieldLabel>
                <select
                  value={Math.min(q.answer, Math.max(0, q.choices.length - 1))}
                  onChange={(e) => {
                    const next = [...app.quizItems];
                    next[qi] = { ...q, answer: Number(e.target.value) };
                    onPatch({ quizItems: next });
                  }}
                  className={inputCls}
                >
                  {q.choices.map((c, ci) => (
                    <option key={ci} value={ci}>
                      {ci + 1}. {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              onPatch({
                quizItems: [
                  ...app.quizItems,
                  { q: "", choices: ["", ""], answer: 0 },
                ],
              })
            }
            className="w-full rounded-lg border border-dashed border-slate-300 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            {t("問題を追加")}
          </button>
        </div>
      )}

      {app.kind === "stopwatch" && (
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {t("ストップウォッチは設定項目なしでそのまま使えます。")}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main app                                                            */
/* ------------------------------------------------------------------ */

export default function AppStudioApp() {
  const [apps, setApps] = useState<MiniApp[]>(() => loadApps());
  const [tab, setTab] = useState<"create" | "launch">("create");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [importText, setImportText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortMode, setSortMode] = useState<"updated" | "created" | "title">("updated");
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareErr, setShareErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Shared mini app arriving via #wosmini=... (Desktop stashes the
  // decoded payload and opens this app): import it once.
  useEffect(() => {
    const payload = takePendingMiniApp() as { app?: unknown } | null;
    if (!payload) return;
    const app = normalizeMiniApp(payload.app ?? payload);
    if (!app) {
      setNotice(t("共有リンクのアプリを読み込めませんでした"));
      return;
    }
    const cur = loadApps();
    const next = [app, ...cur.filter((a) => a.id !== app.id)];
    setApps(next);
    saveApps(next);
    setSelectedId(app.id);
    setTab("create");
    setNotice(t("共有リンクからアプリ「{name}」を追加しました", { name: app.title }));
  }, []);

  const shareMiniApp = async (app: MiniApp) => {
    const res = buildMiniAppShareUrl(app);
    if (!res.ok) {
      setShareUrl(null);
      setShareErr(
        res.reason === "too-large"
          ? t("アプリが大きすぎて共有URLにできません。JSONで渡してください。")
          : t("共有URLを作れませんでした"),
      );
      return;
    }
    setShareErr(null);
    setShareUrl(res.url);
    markShareIssued();
    try {
      await navigator.clipboard.writeText(res.url);
      setNotice(t("共有URLをコピーしました（リンクを開くと相手のWebOSですぐ使えます）"));
    } catch {
      setNotice(t("共有URLを作りました。下のQRかURLをコピーして渡せます"));
    }
  };

  const visibleApps = (() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q === "" ? [...apps] : apps.filter((a) => a.title.toLowerCase().includes(q) || KIND_LABEL[a.kind]().toLowerCase().includes(q));
    if (sortMode === "title") filtered.sort((a, b) => a.title.localeCompare(b.title, "ja"));
    else if (sortMode === "created") filtered.sort((a, b) => b.createdAt - a.createdAt);
    else filtered.sort((a, b) => b.updatedAt - a.updatedAt);
    return filtered;
  })();

  const createFromPreset = (preset: Preset) => {
    const app = makeFromPreset(preset);
    updateApps([app, ...apps]);
    setSelectedId(app.id);
    setNotice(null);
  };

  const selected = apps.find((a) => a.id === selectedId) ?? null;
  const running = apps.find((a) => a.id === runningId) ?? null;

  const updateApps = (next: MiniApp[]) => {
    setApps(next);
    saveApps(next);
  };

  const patchApp = (id: string, patch: Partial<MiniApp>) => {
    updateApps(
      apps.map((a) => (a.id === id ? { ...a, ...patch, updatedAt: Date.now() } : a)),
    );
  };

  const createFrom = (kind: MiniKind) => {
    const app = makeFromTemplate(kind);
    updateApps([app, ...apps]);
    setSelectedId(app.id);
    setNotice(null);
  };

  const exportJson = (app: MiniApp): string =>
    JSON.stringify({ kind: EXPORT_KIND, version: 1, app }, null, 2);

  const downloadApp = (app: MiniApp) => {
    const blob = new Blob([exportJson(app)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${app.title || "miniapp"}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const copyApp = async (app: MiniApp) => {
    try {
      await navigator.clipboard.writeText(exportJson(app));
      setNotice(t("コピーしました"));
    } catch {
      setNotice(t("コピーに失敗しました"));
    }
  };

  const importJson = (text: string) => {
    try {
      const parsed = JSON.parse(text) as unknown;
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const imported: MiniApp[] = [];
      for (const item of list) {
        const app = normalizeMiniApp(item);
        if (app) imported.push(app);
      }
      if (imported.length === 0) throw new Error("no valid app");
      updateApps([...imported, ...apps]);
      setSelectedId(imported[0].id);
      setImportText("");
      setNotice(t("読み込みました"));
    } catch {
      setNotice(t("読み込みに失敗しました。JSONの形式を確認してください。"));
    }
  };

  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      {/* Header */}
      <div className="border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-700 dark:bg-slate-800">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-2xl">🧰</span>
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-extrabold leading-tight">{t("ミニアプリ工房")}</h1>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t("コードを書かずに、フォームだけで小さなアプリが作れる工房です。作ったアプリはこの工房のランチャーからそのまま使えます。")}
            </p>
          </div>
          <div className="flex rounded-full bg-slate-100 p-1 dark:bg-slate-700">
            {(
              [
                ["create", t("つくる")],
                ["launch", t("ランチャー")],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-full px-4 py-1.5 text-sm font-bold ${
                  tab === key
                    ? "bg-white text-sky-600 shadow dark:bg-slate-900 dark:text-sky-400"
                    : "text-slate-500 dark:text-slate-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
          {t("ミニアプリは宣言的JSONだけで動き、自由なコードは実行しません。だから安全で、JSON1個でそのまま渡せます。")}
        </p>
        {notice && (
          <p className="mt-2 rounded-lg bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">
            {notice}
          </p>
        )}
      </div>

      {tab === "launch" ? (
        <div className="min-h-0 flex-1 overflow-auto p-4">
          {running ? (
            <div className="mx-auto flex h-full max-w-xl flex-col">
              <button
                type="button"
                onClick={() => setRunningId(null)}
                className="mb-3 self-start rounded-full border border-slate-300 px-4 py-1.5 text-sm font-semibold hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-700"
              >
                <span className="inline-flex items-center gap-1"><LucideGlyph name="chevron-left" size={13} /> {t("戻る")}</span>
              </button>
              <div className="min-h-0 flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
                <div
                  className="flex items-center gap-2 px-4 py-3 text-white"
                  style={{ backgroundColor: running.color }}
                >
                  <span className="text-2xl">{running.icon}</span>
                  <span className="truncate text-base font-bold">{running.title}</span>
                </div>
                <div className="h-[calc(100%-52px)]">
                  <MiniAppView
                    app={running}
                    onPatch={(p) => patchApp(running.id, p)}
                  />
                </div>
              </div>
            </div>
          ) : apps.length === 0 ? (
            <p className="mx-auto max-w-md pt-10 text-center text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              {t("まだアプリがありません。「つくる」タブでテンプレートから作りましょう。")}
            </p>
          ) : (
            <div className="mx-auto grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {apps.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => setRunningId(app.id)}
                  className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:shadow dark:border-slate-700 dark:bg-slate-800"
                >
                  <span
                    className="flex h-14 w-14 items-center justify-center rounded-2xl text-3xl"
                    style={{ backgroundColor: `${app.color}26` }}
                  >
                    {app.icon}
                  </span>
                  <span className="w-full truncate text-center text-sm font-bold">
                    {app.title}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {KIND_LABEL[app.kind]()}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4 lg:flex-row lg:overflow-hidden">
          {/* Left: templates + my apps + import/export */}
          <div className="w-full shrink-0 space-y-4 lg:w-64 lg:overflow-auto">
            <section>
              <h2 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-400">
                {t("テンプレートから作る")}
              </h2>
              <div className="space-y-1.5">
                {KINDS.map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => createFrom(kind)}
                    className="flex w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left shadow-sm hover:border-sky-400 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <span className="text-xl">{KIND_ICON[kind]}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold">
                        {KIND_LABEL[kind]()}
                      </span>
                      <span className="block truncate text-[11px] text-slate-400">
                        {KIND_DESC[kind]()}
                      </span>
                    </span>
                    <span className="ml-auto text-lg font-bold text-sky-500">＋</span>
                  </button>
                ))}
              </div>
            </section>

            <section>
              <h2 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-400">
                {t("すぐ使えるプリセット")}
              </h2>
              <div className="space-y-1.5">
                {PRESETS.map((preset) => (
                  <button key={preset.label()} type="button" onClick={() => createFromPreset(preset)} className="flex w-full items-center gap-2.5 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-2 text-left hover:border-emerald-400 dark:border-slate-600 dark:bg-slate-800">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold">{preset.label()}</span>
                      <span className="block truncate text-[11px] text-slate-400">{preset.desc()}</span>
                    </span>
                    <span className="ml-auto text-lg font-bold text-emerald-500">＋</span>
                  </button>
                ))}
              </div>
            </section>

            <section>
              <h2 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-400">
                {t("作ったアプリ")}
              </h2>
              {apps.length > 0 && (
                <div className="mb-2 space-y-1.5">
                  <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder={t("アプリを検索")} className={inputCls} />
                  <select value={sortMode} onChange={(e) => setSortMode(e.target.value as typeof sortMode)} className={inputCls} aria-label={t("並び替え")}>
                    <option value="updated">{t("更新が新しい順")}</option>
                    <option value="created">{t("作ったのが新しい順")}</option>
                    <option value="title">{t("名前順")}</option>
                  </select>
                  {searchQuery.trim() !== "" && <p className="text-[11px] text-slate-400">{t("{count} 件見つかりました", { count: visibleApps.length })}</p>}
                </div>
              )}
              {apps.length === 0 ? (
                <p className="text-xs leading-relaxed text-slate-400">
                  {t("まだアプリがありません。下のテンプレートから作ってみましょう。")}
                </p>
              ) : visibleApps.length === 0 ? (
                <p className="text-xs leading-relaxed text-slate-400">{t("条件に合うアプリがありません")}</p>
              ) : (
                <ul className="space-y-1.5">
                  {visibleApps.map((app) => (
                    <li key={app.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(app.id)}
                        className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left ${
                          selectedId === app.id
                            ? "border-sky-500 bg-sky-50 dark:bg-sky-900/30"
                            : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
                        }`}
                      >
                        <span className="text-lg">{app.icon}</span>
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                          {app.title}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {KIND_LABEL[app.kind]()}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800">
              <h2 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-400">
                {t("読み込み")}
              </h2>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void f.text().then(importJson);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="mb-2 w-full rounded-lg border border-slate-300 py-2 text-sm font-semibold hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-700"
              >
                {t("JSONファイルを読み込む")}
              </button>
              <textarea
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                rows={3}
                placeholder={t("JSONを貼り付けて読み込む")}
                className={inputCls}
              />
              <button
                type="button"
                disabled={importText.trim() === ""}
                onClick={() => importJson(importText)}
                className="mt-2 w-full rounded-lg bg-sky-600 py-2 text-sm font-bold text-white disabled:opacity-40"
              >
                {t("貼り付けたJSONを読み込む")}
              </button>
            </section>
          </div>

          {/* Center: editor */}
          <div className="min-w-0 flex-1 lg:overflow-auto">
            {selected ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                    {KIND_LABEL[selected.kind]()}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {t("種類はあとから変更できません")}
                  </span>
                  <span className="ml-auto text-[11px] text-slate-400">
                    {t("変更は自動で保存されます")}
                  </span>
                </div>
                <EditorForm
                  app={selected}
                  onPatch={(p) => patchApp(selected.id, p)}
                />
                <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
                  <span className="w-full text-xs font-bold text-slate-500 dark:text-slate-400">
                    {t("書き出し")}
                  </span>
                  <button
                    type="button"
                    onClick={() => downloadApp(selected)}
                    className="rounded-lg bg-sky-600 px-3 py-2 text-sm font-bold text-white"
                  >
                    {t("JSONをダウンロード")}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyApp(selected)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-700"
                  >
                    {t("JSONをコピー")}
                  </button>
                  <button
                    type="button"
                    onClick={() => void shareMiniApp(selected)}
                    className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-500"
                  >
                    {t("共有URLをコピー")}
                  </button>
                  {shareErr && (
                    <span className="w-full text-xs text-rose-500 dark:text-rose-300">{shareErr}</span>
                  )}
                  {shareUrl && (
                    <div className="flex w-full flex-col items-start gap-2 rounded-xl bg-slate-100 p-2.5 sm:flex-row sm:items-center dark:bg-slate-800">
                      <QrView text={shareUrl} size={112} invite />
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {t("このURLを開いた人のWebOSに、このアプリがすぐ追加されます")}
                        </p>
                        <input
                          readOnly
                          value={shareUrl}
                          onFocus={(e) => e.currentTarget.select()}
                          className="mt-1 w-full rounded-lg bg-white px-2 py-1.5 font-mono text-[10px] text-slate-600 ring-1 ring-slate-300 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-600"
                          aria-label={t("共有URL")}
                        />
                      </div>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const copy: MiniApp = {
                        ...selected,
                        id: uid(),
                        createdAt: Date.now(),
                        updatedAt: Date.now(),
                      };
                      updateApps([copy, ...apps]);
                      setSelectedId(copy.id);
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-700"
                  >
                    {t("複製")}
                  </button>
                  {confirmDeleteId === selected.id ? (
                    <>
                      <span className="self-center text-sm font-semibold text-rose-500">
                        {t("本当に削除しますか？")}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          updateApps(apps.filter((a) => a.id !== selected.id));
                          setSelectedId(null);
                          setConfirmDeleteId(null);
                          if (runningId === selected.id) setRunningId(null);
                        }}
                        className="rounded-lg bg-rose-600 px-3 py-2 text-sm font-bold text-white"
                      >
                        {t("削除")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-600"
                      >
                        {t("キャンセル")}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selected.id)}
                      className="rounded-lg border border-rose-300 px-3 py-2 text-sm font-semibold text-rose-500 hover:bg-rose-50 dark:border-rose-800 dark:hover:bg-rose-900/30"
                    >
                      {t("削除")}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <p className="pt-8 text-center text-sm leading-relaxed text-slate-400">
                {t("まだアプリがありません。下のテンプレートから作ってみましょう。")}
              </p>
            )}
          </div>

          {/* Right: live preview */}
          {selected && (
            <div className="w-full shrink-0 lg:w-80 lg:overflow-auto">
              <h2 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-400">
                {t("プレビュー（実際に操作できます）")}
              </h2>
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
                <div
                  className="flex items-center gap-2 px-4 py-3 text-white"
                  style={{ backgroundColor: selected.color }}
                >
                  <span className="text-2xl">{selected.icon}</span>
                  <span className="truncate text-base font-bold">{selected.title}</span>
                </div>
                <div className="h-96">
                  <MiniAppView
                    app={selected}
                    onPatch={(p) => patchApp(selected.id, p)}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
