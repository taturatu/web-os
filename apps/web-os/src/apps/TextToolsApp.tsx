import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { Switch } from "./packs/shared";

import { t } from "../lib/i18n";
import "./i18n/TextToolsApp";
/** Text tools: counts, case conversion, line ops, Base64 / URL encoding,
 *  search & replace, sorting, whitespace cleanup, history, export. */

type TabId = "convert" | "lines" | "search" | "format" | "analyze";

// Halfwidth katakana (U+FF71–FF9D plus the small-kana block) →
// fullwidth, using two index-aligned tables plus a small map for
// the characters that live outside the main range.
const HW_KANA = "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ";
const FW_KANA = "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン";
const HW_KANA_EXTRA: Record<string, string> = {
  "ｧ": "ァ", "ｨ": "ィ", "ｩ": "ゥ", "ｪ": "ェ", "ｫ": "ォ",
  "ｬ": "ャ", "ｭ": "ュ", "ｮ": "ョ", "ｯ": "ッ", "ｰ": "ー", "ｦ": "ヲ",
};
function halfKanaToFull(s: string): string {
  return s.replace(/[ｱ-ﾝｧ-ｯｰｦ]/g, (c) => {
    const extra = HW_KANA_EXTRA[c];
    if (extra) return extra;
    const ix = HW_KANA.indexOf(c);
    return ix >= 0 ? FW_KANA[ix] : c;
  });
}

export default function TextToolsApp() {
  const [text, setText] = useState(() => {
    try { return localStorage.getItem("webos.texttools.text") ?? ""; } catch { return ""; }
  });
  const [status, setStatus] = useState("");
  const taRef = useRef<HTMLTextAreaElement>(null);
  const [tab, setTab] = useState<TabId>("convert");
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);

  // Search & replace state
  const [find, setFind] = useState("");
  const [replaceWith, setReplaceWith] = useState("");
  const [useRegex, setUseRegex] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(false);

  // Line-op state
  const [prefix, setPrefix] = useState("");
  const [suffix, setSuffix] = useState("");
  const [delimiter, setDelimiter] = useState(",");
  const [filterWord, setFilterWord] = useState("");

  useEffect(() => {
    try { localStorage.setItem("webos.texttools.text", text); } catch { /* ignore */ }
  }, [text]);

  const stats = useMemo(() => {
    const chars = [...text].length;
    const bytes = new TextEncoder().encode(text).length;
    const lines = text === "" ? 0 : text.split("\n").length;
    const words = text.trim() === "" ? 0 : text.trim().split(/\s+/).length;
    const noSpaces = [...text.replace(/\s/g, "")].length;
    const paragraphs = text.trim() === "" ? 0 : text.split(/\n\s*\n/).filter((p) => p.trim() !== "").length;
    return { chars, bytes, lines, words, noSpaces, paragraphs };
  }, [text]);

  // 二巡目B01（2026-12-08）: 文字種の内訳と文の統計
  const analysis = useMemo(() => {
    const kinds: { label: string; count: number; color: string }[] = [
      { label: t("ひらがな"), count: 0, color: "bg-sky-500" },
      { label: t("カタカナ"), count: 0, color: "bg-violet-500" },
      { label: t("漢字"), count: 0, color: "bg-emerald-500" },
      { label: t("英字"), count: 0, color: "bg-amber-500" },
      { label: t("数字"), count: 0, color: "bg-rose-500" },
      { label: t("その他"), count: 0, color: "bg-slate-500" },
    ];
    for (const ch of text) {
      if (/\s/.test(ch)) continue;
      if (/[ぁ-ゖ]/.test(ch)) kinds[0].count++;
      else if (/[ァ-ヶー]/.test(ch)) kinds[1].count++;
      else if (/[一-龯々]/.test(ch)) kinds[2].count++;
      else if (/[A-Za-z]/.test(ch)) kinds[3].count++;
      else if (/[0-9０-９]/.test(ch)) kinds[4].count++;
      else kinds[5].count++;
    }
    const kindTotal = kinds.reduce((s, k) => s + k.count, 0);
    const sentences = text.split(/[。.!?！？\n]+/).map((s) => s.trim()).filter(Boolean);
    const sentLens = sentences.map((s) => [...s].length);
    return {
      kinds,
      kindTotal,
      sentenceCount: sentences.length,
      avgSentence: sentences.length ? sentLens.reduce((a, b) => a + b, 0) / sentences.length : 0,
      maxSentence: sentLens.length ? Math.max(...sentLens) : 0,
    };
  }, [text]);

  // Most frequent words (split on whitespace / punctuation).
  const topWords = useMemo(() => {
    const counts = new Map<string, number>();
    for (const w of text.split(/[\s、。，．,.!?！？「」『』（）()[\]{}"“”'‘’:：;；/\\|・…]+/)) {
      const word = w.trim();
      if ([...word].length < 2) continue;
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
    return [...counts.entries()]
      .filter(([, n]) => n >= 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
  }, [text]);

  const apply = (label: string, fn: (s: string) => string) => {
    try {
      const next = fn(text);
      if (next !== text) {
        setUndoStack((prev) => [...prev.slice(-49), text]);
        setRedoStack([]);
        setText(next);
      }
      setStatus(t("{label} を適用しました", { "label": label }));
    } catch {
      setStatus(t("{label} に失敗しました（入力が不正です）", { "label": label }));
    }
  };

  const undo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, text]);
    setText(prev);
    setStatus(t("元に戻しました"));
  };
  const redo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, text]);
    setText(next);
    setStatus(t("やり直しました"));
  };

  const b64encode = (s: string) => {
    const bytes = new TextEncoder().encode(s);
    let bin = "";
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    return btoa(bin);
  };
  const b64decode = (s: string) => {
    const bin = atob(s.trim());
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  };

  const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const buildFindRegex = (global: boolean) => {
    if (find === "") return null;
    const flags = (global ? "g" : "") + (caseSensitive ? "" : "i");
    return new RegExp(useRegex ? find : escapeRegExp(find), flags);
  };

  const findStats = useMemo(() => {
    if (find === "") return { count: 0, lineCount: 0 };
    try {
      const re = buildFindRegex(true);
      if (!re) return { count: 0, lineCount: 0 };
      const count = (text.match(re) ?? []).length;
      const needle = caseSensitive ? find : find.toLowerCase();
      const lineCount = text.split("\n").filter((l) => {
        if (useRegex) { try { return buildFindRegex(false)?.test(l) ?? false; } catch { return false; } }
        return (caseSensitive ? l : l.toLowerCase()).includes(needle);
      }).length;
      return { count, lineCount };
    } catch {
      return { count: 0, lineCount: 0 };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [find, text, useRegex, caseSensitive]);

  // Jump to (and select) the next match in the textarea, wrapping
  // around at the end. Honours the regex / case-sensitivity options.
  const findNext = () => {
    const ta = taRef.current;
    if (!ta || find === "") return;
    try {
      const from = ta.selectionEnd;
      let start = -1;
      let len = find.length;
      if (useRegex) {
        const re = buildFindRegex(true);
        if (!re) return;
        re.lastIndex = from;
        let m = re.exec(text);
        if (!m) {
          re.lastIndex = 0;
          m = re.exec(text);
        }
        if (!m) {
          setStatus(t("見つかりませんでした"));
          return;
        }
        start = m.index;
        len = m[0].length;
      } else if (caseSensitive) {
        start = text.indexOf(find, from);
        if (start < 0) start = text.indexOf(find);
      } else {
        const hay = text.toLowerCase();
        const needle = find.toLowerCase();
        start = hay.indexOf(needle, from);
        if (start < 0) start = hay.indexOf(needle);
      }
      if (start < 0) {
        setStatus(t("見つかりませんでした"));
        return;
      }
      ta.focus();
      ta.setSelectionRange(start, start + len);
      const line = text.slice(0, start).split("\n").length;
      setStatus(t("{line} 行目に見つかりました", { line: String(line) }));
    } catch {
      setStatus(t("{label} に失敗しました（入力が不正です）", { label: t("次を検索") }));
    }
  };

  const doReplaceAll = () => {
    if (find === "") return;
    try {
      const re = buildFindRegex(true);
      if (!re) return;
      const count = (text.match(re) ?? []).length;
      apply(t("すべて置換"), (s) => s.replace(re, replaceWith));
      setStatus(t("{count} 件を置換しました", { "count": String(count) }));
    } catch {
      setStatus(t("{label} に失敗しました（入力が不正です）", { "label": t("すべて置換") }));
    }
  };

  const copyResult = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(t("コピーしました"));
    } catch {
      setStatus(t("コピーに失敗しました"));
    }
  };
  const downloadResult = () => {
    try {
      const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "text.txt";
      a.click();
      URL.revokeObjectURL(url);
      setStatus(t("ダウンロードしました"));
    } catch {
      setStatus(t("コピーに失敗しました"));
    }
  };

  const splitWords = (s: string) => s.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const caseOps: [string, (s: string) => string][] = [
    [t("タイトルケース"), (s) => s.replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())],
    [t("文頭を大文字に"), (s) => s.toLowerCase().replace(/(^\s*[a-z])|([.!?]\s+[a-z])/g, (m) => m.toUpperCase())],
    [t("キャメルケース"), (s) => splitWords(s).map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())).join("")],
    [t("パスカルケース"), (s) => splitWords(s).map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join("")],
    [t("スネークケース"), (s) => splitWords(s).map((w) => w.toLowerCase()).join("_")],
    [t("ケバブケース"), (s) => splitWords(s).map((w) => w.toLowerCase()).join("-")],
    [t("大小文字を反転"), (s) => [...s].map((c) => (c >= "a" && c <= "z" ? c.toUpperCase() : c >= "A" && c <= "Z" ? c.toLowerCase() : c)).join("")],
  ];

  const sortOps: [string, (s: string) => string][] = [
    [t("行をソート"), (s) => s.split("\n").sort((a, b) => a.localeCompare(b)).join("\n")],
    [t("降順にソート"), (s) => s.split("\n").sort((a, b) => b.localeCompare(a)).join("\n")],
    [t("長さ順（短い順）"), (s) => s.split("\n").sort((a, b) => a.length - b.length).join("\n")],
    [t("長さ順（長い順）"), (s) => s.split("\n").sort((a, b) => b.length - a.length).join("\n")],
    [t("数値順（小さい順）"), (s) => s.split("\n").sort((a, b) => (parseFloat(a) || 0) - (parseFloat(b) || 0)).join("\n")],
    [t("数値順（大きい順）"), (s) => s.split("\n").sort((a, b) => (parseFloat(b) || 0) - (parseFloat(a) || 0)).join("\n")],
    [t("ランダムに並べ替え"), (s) => {
      const arr = s.split("\n");
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr.join("\n");
    }],
  ];

  const reverseOps: [string, (s: string) => string][] = [
    [t("全体を反転"), (s) => [...s].reverse().join("")],
    [t("行の順序を反転"), (s) => s.split("\n").reverse().join("\n")],
    [t("各行を反転"), (s) => s.split("\n").map((l) => [...l].reverse().join("")).join("\n")],
  ];

  const whitespaceOps: [string, (s: string) => string][] = [
    [t("連続空白を圧縮"), (s) => s.replace(/[ \t\u3000]+/g, " ")],
    [t("行末の空白を削除"), (s) => s.split("\n").map((l) => l.replace(/[ \t\u3000]+$/g, "")).join("\n")],
    [t("タブをスペースに変換"), (s) => s.replace(/\t/g, "    ")],
    [t("空白をまとめて正規化"), (s) => s.split("\n").map((l) => l.replace(/[ \t\u3000]+/g, " ").trim()).filter((l) => l !== "").join("\n")],
  ];

  const btn = "rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20 disabled:opacity-40";
  const sectionTitle = "mt-3 mb-1.5 text-[11px] font-semibold tracking-wide text-slate-500 dark:text-slate-400 first:mt-0";
  const inputCls = "w-full rounded-xl border border-white/10 bg-slate-100 dark:bg-slate-900/70 px-3 py-2 text-xs outline-none placeholder:text-slate-500 focus:border-white/30";

  const tabs: [TabId, string][] = [
    ["convert", t("変換")],
    ["lines", t("行操作")],
    ["search", t("検索と置換")],
    ["format", t("整形と出力")],
    ["analyze", t("分析")],
  ];

  const statCards: [string, number][] = [
    [t("文字数"), stats.chars],
    [t("空白除く"), stats.noSpaces],
    [t("単語"), stats.words],
    [t("行"), stats.lines],
    [t("段落"), stats.paragraphs],
    [t("バイト(UTF-8)"), stats.bytes],
  ];

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-800 dark:text-slate-100">
      {/* 統計ダッシュボード */}
      <div className="grid grid-cols-3 gap-1.5 px-3 pt-3 sm:grid-cols-6">
        {statCards.map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-white/5 px-3 py-2 text-center">
            <div className="text-base font-bold tabular-nums">{value}</div>
            <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">{label}</div>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 px-3 pt-2">
        <button onClick={undo} disabled={undoStack.length === 0} className={btn}><span className="inline-flex items-center gap-1"><LucideGlyph name="undo-2" size={12} /> {t("元に戻す")}</span></button>
        <button onClick={redo} disabled={redoStack.length === 0} className={btn}><span className="inline-flex items-center gap-1"><LucideGlyph name="redo-2" size={12} /> {t("やり直す")}</span></button>
        {status && <span className="ml-auto truncate text-xs text-slate-500 dark:text-slate-400">{status}</span>}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 lg:flex-row">
        <textarea
          ref={taRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("ここにテキストを入力 / 貼り付け…")}
          spellCheck={false}
          className="min-h-[180px] w-full flex-1 resize-none rounded-2xl bg-slate-100 dark:bg-slate-900/60 p-3 font-mono text-sm leading-relaxed outline-none lg:min-h-0"
        />

        {/* 操作パネル */}
        <div className="w-full shrink-0 lg:w-80 lg:overflow-y-auto">
          <div className="mb-3 flex flex-wrap gap-1.5">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={tab === id ? "rounded-full bg-sky-500/80 px-3 py-1.5 text-xs font-semibold text-white" : btn}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "convert" && (
            <div>
              <div className={sectionTitle}>{t("基本変換")}</div>
              <div className="flex flex-wrap gap-1.5">
                <button className={btn} onClick={() => apply(t("大文字に"), (s) => s.toUpperCase())}>{t("大文字に")}</button>
                <button className={btn} onClick={() => apply(t("小文字に"), (s) => s.toLowerCase())}>{t("小文字に")}</button>
              </div>
              <div className={sectionTitle}>{t("全角・半角")}</div>
              <div className="flex flex-wrap gap-1.5">
                <button className={btn} onClick={() => apply(t("全角英数字を半角に"), (s) => s.replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/　/g, " "))}>{t("全角英数字を半角に")}</button>
                <button className={btn} onClick={() => apply(t("半角英数字を全角に"), (s) => s.replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).replace(/ /g, "　"))}>{t("半角英数字を全角に")}</button>
                <button className={btn} onClick={() => apply(t("半角カナを全角に"), halfKanaToFull)}>{t("半角カナを全角に")}</button>
              </div>
              <div className={sectionTitle}>{t("ケース変換")}</div>
              <div className="flex flex-wrap gap-1.5">
                {caseOps.map(([label, fn]) => (
                  <button key={label} className={btn} onClick={() => apply(label, fn)}>{label}</button>
                ))}
              </div>
              <div className={sectionTitle}>{t("エンコード")}</div>
              <div className="flex flex-wrap gap-1.5">
                <button className={btn} onClick={() => apply(t("Base64 エンコード"), b64encode)}>{t("Base64 エンコード")}</button>
                <button className={btn} onClick={() => apply(t("Base64 デコード"), b64decode)}>{t("Base64 デコード")}</button>
                <button className={btn} onClick={() => apply(t("URL エンコード"), (s) => encodeURIComponent(s))}>{t("URL エンコード")}</button>
                <button className={btn} onClick={() => apply(t("URL デコード"), (s) => decodeURIComponent(s))}>{t("URL デコード")}</button>
                <button className={btn} onClick={() => apply("ROT13", (s) => s.replace(/[A-Za-z]/g, (c) => { const base = c <= "Z" ? 65 : 97; return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base); }))}>ROT13</button>
              </div>
            </div>
          )}

          {tab === "lines" && (
            <div>
              <div className={sectionTitle}>{t("行の並べ替え")}</div>
              <div className="flex flex-wrap gap-1.5">
                {sortOps.map(([label, fn]) => (
                  <button key={label} className={btn} onClick={() => apply(label, fn)}>{label}</button>
                ))}
              </div>
              <div className={sectionTitle}>{t("行の整理")}</div>
              <div className="flex flex-wrap gap-1.5">
                <button className={btn} onClick={() => apply(t("重複行を削除"), (s) => [...new Set(s.split("\n"))].join("\n"))}>{t("重複行を削除")}</button>
                <button className={btn} onClick={() => apply(t("空行を削除"), (s) => s.split("\n").filter((l) => l.trim() !== "").join("\n"))}>{t("空行を削除")}</button>
                <button className={btn} onClick={() => apply(t("行番号を付ける"), (s) => s.split("\n").map((l, i) => `${i + 1}. ${l}`).join("\n"))}>{t("行番号を付ける")}</button>
                <button className={btn} onClick={() => apply(t("行番号を除去"), (s) => s.split("\n").map((l) => l.replace(/^\s*\d+\s*[.)、:：]\s*/, "")).join("\n"))}>{t("行番号を除去")}</button>
              </div>
              <div className={sectionTitle}>{t("接頭辞・接尾辞")}</div>
              <div className="flex flex-col gap-1.5">
                <input value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder={t("接頭辞を入力")} className={inputCls} />
                <input value={suffix} onChange={(e) => setSuffix(e.target.value)} placeholder={t("接尾辞を入力")} className={inputCls} />
                <div className="flex flex-wrap gap-1.5">
                  <button className={btn} onClick={() => apply(t("各行に追加"), (s) => s.split("\n").map((l) => prefix + l + suffix).join("\n"))}>{t("各行に追加")}</button>
                  <button className={btn} onClick={() => apply(t("各行から削除"), (s) => s.split("\n").map((l) => {
                    let out = l;
                    if (prefix !== "" && out.startsWith(prefix)) out = out.slice(prefix.length);
                    if (suffix !== "" && out.endsWith(suffix)) out = out.slice(0, out.length - suffix.length);
                    return out;
                  }).join("\n"))}>{t("各行から削除")}</button>
                </div>
              </div>
              <div className={sectionTitle}>{t("反転")}</div>
              <div className="flex flex-wrap gap-1.5">
                {reverseOps.map(([label, fn]) => (
                  <button key={label} className={btn} onClick={() => apply(label, fn)}>{label}</button>
                ))}
              </div>
              <div className={sectionTitle}>{t("行の絞り込み")}</div>
              <div className="flex flex-col gap-1.5">
                <input value={filterWord} onChange={(e) => setFilterWord(e.target.value)} placeholder={t("キーワードを入力")} className={inputCls} />
                <div className="flex flex-wrap gap-1.5">
                  <button className={btn} onClick={() => apply(t("含む行だけ残す"), (s) => s.split("\n").filter((l) => l.includes(filterWord)).join("\n"))}>{t("含む行だけ残す")}</button>
                  <button className={btn} onClick={() => apply(t("含む行を削除"), (s) => s.split("\n").filter((l) => !l.includes(filterWord)).join("\n"))}>{t("含む行を削除")}</button>
                </div>
              </div>
              <div className={sectionTitle}>{t("結合と分割")}</div>
              <div className="flex flex-col gap-1.5">
                <input value={delimiter} onChange={(e) => setDelimiter(e.target.value)} placeholder={t("区切り文字を入力")} className={inputCls} />
                <div className="flex flex-wrap gap-1.5">
                  <button className={btn} onClick={() => apply(t("1行に結合"), (s) => s.split("\n").join(delimiter))}>{t("1行に結合")}</button>
                  <button className={btn} onClick={() => apply(t("区切りで分割"), (s) => s.split(delimiter).join("\n"))}>{t("区切りで分割")}</button>
                </div>
              </div>
            </div>
          )}

          {tab === "search" && (
            <div className="flex flex-col gap-1.5">
              <input value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("検索する文字列")} className={inputCls} />
              <input value={replaceWith} onChange={(e) => setReplaceWith(e.target.value)} placeholder={t("置換後の文字列")} className={inputCls} />
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <Switch checked={useRegex} onChange={(v) => setUseRegex(v)} />
                {t("正規表現を使う")}
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <Switch checked={caseSensitive} onChange={(v) => setCaseSensitive(v)} />
                {t("大文字と小文字を区別")}
              </label>
              <div className="rounded-2xl bg-white/5 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                {t("出現回数")}：<b className="tabular-nums">{findStats.count}</b>（{t("{count} 行に出現", { "count": String(findStats.lineCount) })}）
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button className={btn} onClick={findNext} disabled={find === ""}>{t("次を検索")}</button>
                <button className={btn} onClick={doReplaceAll} disabled={find === ""}>{t("すべて置換")}</button>
              </div>
            </div>
          )}

          {tab === "format" && (
            <div>
              <div className={sectionTitle}>{t("空白の整形")}</div>
              <div className="flex flex-wrap gap-1.5">
                {whitespaceOps.map(([label, fn]) => (
                  <button key={label} className={btn} onClick={() => apply(label, fn)}>{label}</button>
                ))}
              </div>
              <div className={sectionTitle}>{t("出力")}</div>
              <div className="flex flex-wrap gap-1.5">
                <button className={btn} onClick={copyResult}>{t("結果をコピー")}</button>
                <button className={btn} onClick={downloadResult}>{t("ダウンロード")}</button>
                <button
                  onClick={() => { apply(t("クリア"), () => ""); setStatus(""); }}
                  className="rounded-full bg-white/5 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20"
                >
                  {t("クリア")}
                </button>
              </div>
            </div>
          )}

          {tab === "analyze" && (
            <div>
              <div className={sectionTitle}>{t("文字種の内訳（空白を除く）")}</div>
              {analysis.kindTotal === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">{t("テキストを入力すると内訳を表示します")}</p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {analysis.kinds.map((k) => (
                    <div key={k.label} className="flex items-center gap-2 text-xs">
                      <span className="w-14 shrink-0">{k.label}</span>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/10">
                        <div className={`h-full ${k.color}`} style={{ width: `${Math.round((k.count / analysis.kindTotal) * 100)}%` }} />
                      </div>
                      <span className="w-16 shrink-0 text-right tabular-nums">{k.count}（{Math.round((k.count / analysis.kindTotal) * 100)}%）</span>
                    </div>
                  ))}
                </div>
              )}
              <div className={sectionTitle}>{t("文の統計")}</div>
              <div className="grid grid-cols-3 gap-1.5">
                {([[t("文の数"), analysis.sentenceCount], [t("平均文長"), Math.round(analysis.avgSentence * 10) / 10], [t("最長文"), analysis.maxSentence]] as [string, number][]).map(([label, v]) => (
                  <div key={label} className="rounded-2xl bg-white/5 px-3 py-2 text-center">
                    <div className="text-base font-bold tabular-nums">{v}</div>
                    <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">{label}</div>
                  </div>
                ))}
              </div>
              <div className={sectionTitle}>{t("よく出る単語")}</div>
              {topWords.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">{t("2回以上出てくる単語があると表示します")}</p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {topWords.map(([word, n]) => (
                    <div key={word} className="flex items-center gap-2 text-xs">
                      <span className="w-24 shrink-0 truncate" title={word}>{word}</span>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/10">
                        <div className="h-full bg-sky-500" style={{ width: `${Math.round((n / topWords[0][1]) * 100)}%` }} />
                      </div>
                      <span className="w-10 shrink-0 text-right tabular-nums">{n}</span>
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">{t("文は「。．!?！？」と改行で区切って数えます。文字種の割合は、文章の読みやすさや表記の偏りの確認に使えます。")}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
