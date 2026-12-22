import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { Switch } from "./packs/shared";
import { useLocalStorage } from "../lib/settings";
import { usePhoneLayout } from "../lib/phoneLayout";

import { t } from "../lib/i18n";
import "./i18n/CodeEditorApp";
import { useOpenLocal, writeLocalText } from "../lib/localFs";
import { I18nText } from "../components/I18nText";
interface CodeFile {
  id: string;
  name: string;
  lang: string;
  code: string;
  /** Wave 9: set when this tab is backed by a real file in the
   *  mounted local folder (lib/localFs) — "実ファイルへ保存"
   *  writes back through the handle to this relative path. */
  localPath?: string;
}

const SEED: CodeFile[] = [
  {
    id: "hello",
    name: "hello.js",
    lang: "javascript",
    code: "// Web OS code editor\nfunction greet(name) {\n  return `Hello, ${name}!`;\n}\n\nconsole.log(greet('world'));\n",
  },
  {
    id: "note",
    name: "notes.md",
    lang: "markdown",
    code: "# Notes\n\n- Files are saved to localStorage.\n- Use Tab inside the editor.\n",
  },
];

const LANGS = ["javascript", "typescript", "html", "css", "json", "markdown", "python", "text"];

const EXT_LANG: Record<string, string> = {
  js: "javascript", mjs: "javascript", ts: "typescript", tsx: "typescript",
  html: "html", htm: "html", css: "css", json: "json", md: "markdown", py: "python", txt: "text",
};

const SNIPPETS: { key: string; code: string }[] = [
  { key: "関数", code: "function name(args) {\n  \n}\n" },
  { key: "forループ", code: "for (let i = 0; i < 10; i++) {\n  \n}\n" },
  { key: "条件分岐", code: "if (condition) {\n  \n} else {\n  \n}\n" },
  { key: "HTML骨組み", code: "<!DOCTYPE html>\n<html>\n<head><title>Title</title></head>\n<body>\n  \n</body>\n</html>\n" },
  { key: "JSON例", code: "{\n  \"name\": \"value\",\n  \"list\": [1, 2, 3]\n}\n" },
];

const KEYWORDS: Record<string, string[]> = {
  javascript: ["const", "let", "var", "function", "return", "if", "else", "for", "while", "do", "switch", "case", "break", "continue", "new", "class", "extends", "import", "export", "from", "default", "try", "catch", "finally", "throw", "typeof", "instanceof", "async", "await", "console", "true", "false", "null", "undefined", "this"],
  typescript: ["const", "let", "var", "function", "return", "if", "else", "for", "while", "do", "switch", "case", "break", "continue", "new", "class", "extends", "import", "export", "from", "default", "try", "catch", "finally", "throw", "typeof", "instanceof", "async", "await", "console", "interface", "type", "enum", "string", "number", "boolean", "true", "false", "null", "undefined", "this"],
  python: ["def", "return", "if", "elif", "else", "for", "while", "import", "from", "as", "class", "try", "except", "finally", "raise", "with", "lambda", "pass", "break", "continue", "print", "len", "range", "True", "False", "None", "and", "or", "not", "in", "is", "async", "await"],
  css: ["color", "background", "background-color", "margin", "padding", "display", "flex", "grid", "font-size", "font-weight", "width", "height", "border", "border-radius", "position", "absolute", "relative", "fixed", "justify-content", "align-items", "text-align", "opacity", "overflow", "cursor"],
  html: ["div", "span", "p", "a", "img", "ul", "li", "ol", "table", "tr", "td", "th", "form", "input", "button", "select", "option", "textarea", "label", "header", "footer", "main", "section", "article", "nav", "h1", "h2", "h3", "html", "head", "body", "title", "meta", "link", "script", "style"],
  json: ["true", "false", "null"],
  markdown: [],
  text: [],
};

type CompletionCandidate = { label: string; kind: "keyword" | "identifier" | "snippet"; insertText: string };

function buildCompletionCandidates(lang: string, code: string, prefix: string): CompletionCandidate[] {
  const out: CompletionCandidate[] = [];
  const seen = new Set<string>();
  const lowerPrefix = prefix.toLowerCase();
  const matches = (label: string) => label !== prefix && (!lowerPrefix || label.toLowerCase().startsWith(lowerPrefix));
  const push = (label: string, kind: CompletionCandidate["kind"], insertText: string) => {
    const key = `${kind}:${label}`;
    if (seen.has(key) || (kind === "identifier" && seen.has(`keyword:${label}`))) return;
    if (!matches(label)) return;
    seen.add(key);
    out.push({ label, kind, insertText });
  };
  // 1) 言語キーワード（表の順）
  for (const kw of KEYWORDS[lang] ?? []) push(kw, "keyword", kw);
  // 2) 文書内の識別子（頻度順、同頻度は出現順）
  const freq = new Map<string, number>();
  for (const m of code.matchAll(/[A-Za-z_$][A-Za-z0-9_$]{2,}/g)) {
    freq.set(m[0], (freq.get(m[0]) ?? 0) + 1);
  }
  const idents = [...freq.entries()].sort((a, b) => b[1] - a[1]);
  for (const [word] of idents) push(word, "identifier", word);
  // 3) スニペット名（選ぶとスニペット本文を挿入）
  for (const s of SNIPPETS) push(s.key, "snippet", s.code);
  return out.slice(0, 8);
}

function formatCode(code: string, lang: string): string {
  if (lang === "json") {
    try { return JSON.stringify(JSON.parse(code), null, 2); } catch { return code; }
  }
  // Simple brace-based re-indent for JS/TS/CSS-like text.
  let indent = 0;
  const out: string[] = [];
  for (const raw of code.split("\n")) {
    const line = raw.trim();
    if (!line) { out.push(""); continue; }
    if (/^[}\])]/.test(line)) indent = Math.max(0, indent - 1);
    out.push("  ".repeat(indent) + line);
    const opens = (line.match(/[{[(]/g) ?? []).length;
    const closes = (line.match(/[}\])]/g) ?? []).length;
    indent = Math.max(0, indent + opens - closes);
    if (/^[}\])]/.test(line)) indent = Math.max(0, indent + (opens > 0 ? 0 : 0));
  }
  return out.join("\n");
}

export default function CodeEditorApp() {
  const phone = usePhoneLayout();
  const [files, setFiles] = useLocalStorage<CodeFile[]>("webos.codefiles.v1", SEED);
  const [activeId, setActiveId] = useLocalStorage<string>("webos.codefiles.active", "hello");
  const [output, setOutput] = useState("");
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [findMsg, setFindMsg] = useState("");
  const [wrap, setWrap] = useState(false);
  const [fontSize, setFontSize] = useState(13);
  // 三巡目改善1: 検索の大文字・小文字区別トグル
  const [caseSensitive, setCaseSensitive] = useState(false);
  // 三巡目改善2: タブ幅（2/4/8、保存される）
  const [tabWidth, setTabWidth] = useLocalStorage<number>("webos.codeeditor.tabwidth", 2);
  // 三巡目改善3: 選択中の文字数（ステータスバー表示用）
  const [selLen, setSelLen] = useState(0);
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [bookmarks, setBookmarks] = useLocalStorage<Record<string, number[]>>("webos.codeeditor.bookmarks", {});
  // Wave 12: 入力補完（端末内のみ・通信なし）。トグルは保存される。
  const [completionEnabled, setCompletionEnabled] = useLocalStorage<boolean>("webos.codeeditor.completion", true);
  const [comp, setComp] = useState<{ prefix: string; start: number; doc: string } | null>(null);
  const [gotoLine, setGotoLine] = useState("");
  const [notice, setNotice] = useState("");
  const taRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const historyRef = useRef<Record<string, { past: string[]; future: string[] }>>({});
  const active = files.find((f) => f.id === activeId) ?? files[0];
  const lineCount = useMemo(() => (active ? active.code.split("\n").length : 1), [active]);
  const stats = useMemo(() => {
    if (!active) return { chars: 0, words: 0 };
    const words = active.code.trim() ? active.code.trim().split(/\s+/).length : 0;
    return { chars: active.code.length, words };
  }, [active]);
  // 二巡目改善1: アウトライン（関数・クラス・見出しの一覧）
  const outline = useMemo(() => {
    if (!active) return [] as { line: number; label: string }[];
    const items: { line: number; label: string }[] = [];
    active.code.split("\n").forEach((raw, i) => {
      const line = raw.trim();
      const m = line.match(/^(?:function\s+([A-Za-z_$][\w$]*)|class\s+([A-Za-z_$][\w$]*)|def\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:\(|function)|#{1,6}\s+(.+))/);
      if (m) items.push({ line: i + 1, label: (m[1] || m[2] || m[3] || m[4] || m[5] || line).slice(0, 60) });
    });
    return items.slice(0, 100);
  }, [active]);

  const update = (code: string, record = true) => {
    if (!active) return;
    if (record) {
      const h = (historyRef.current[active.id] ??= { past: [], future: [] });
      if (h.past[h.past.length - 1] !== active.code) {
        h.past.push(active.code);
        if (h.past.length > 100) h.past.shift();
      }
      h.future = [];
    }
    setFiles((fs) => fs.map((f) => (f.id === active.id ? { ...f, code } : f)));
  };

  const undo = () => {
    if (!active) return;
    const h = historyRef.current[active.id];
    if (!h || h.past.length === 0) return;
    h.future.push(active.code);
    const prev = h.past.pop() as string;
    setFiles((fs) => fs.map((f) => (f.id === active.id ? { ...f, code: prev } : f)));
  };

  const redo = () => {
    if (!active) return;
    const h = historyRef.current[active.id];
    if (!h || h.future.length === 0) return;
    h.past.push(active.code);
    const next = h.future.pop() as string;
    setFiles((fs) => fs.map((f) => (f.id === active.id ? { ...f, code: next } : f)));
  };

  const addFile = () => {
    const f: CodeFile = { id: `f-${Date.now()}`, name: `file-${files.length + 1}.txt`, lang: "text", code: "" };
    setFiles((fs) => [...fs, f]);
    setActiveId(f.id);
  };

  const duplicateFile = () => {
    if (!active) return;
    const f: CodeFile = { id: `f-${Date.now()}`, name: active.name.replace(/(\.[^.]+)?$/, (m) => `-copy${m ?? ""}`), lang: active.lang, code: active.code };
    setFiles((fs) => [...fs, f]);
    setActiveId(f.id);
    setNotice(t("ファイルを複製しました"));
  };

  const rename = (name: string) => {
    if (!active) return;
    const ext = name.split(".").pop() ?? "";
    const lang = EXT_LANG[ext] ?? active.lang;
    setFiles((fs) => fs.map((f) => (f.id === active.id ? { ...f, name, lang } : f)));
  };

  const runJs = () => {
    if (!active) return;
    const logs: string[] = [];
    const fakeConsole = { log: (...a: unknown[]) => logs.push(a.map(String).join(" ")) };
    try {
      Function("console", active.code)(fakeConsole);
      setOutput(logs.join("\n") || "(no output)");
    } catch (e) {
      setOutput(`Error: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const downloadFile = () => {
    if (!active) return;
    const blob = new Blob([active.code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = active.name || "file.txt";
    a.click();
    URL.revokeObjectURL(url);
    setNotice(t("ダウンロードしました"));
  };

  const importFile = (file: File) => {
    void file.text().then((text) => {
      const ext = file.name.split(".").pop() ?? "";
      const f: CodeFile = { id: `f-${Date.now()}`, name: file.name, lang: EXT_LANG[ext] ?? "text", code: text };
      setFiles((fs) => [...fs, f]);
      setActiveId(f.id);
      setNotice(t("ファイルを読み込みました"));
    });
  };

  // Wave 9 (lib/localFs): a text file opened from the mounted
  // local folder lands as a tab bound to its real path; saving
  // writes back through the handle (see saveToLocal below).
  useOpenLocal("codeeditor", ["text", "markdown"], ({ path, name, file }) => {
    void file.text().then((text) => {
      const ext = name.split(".").pop() ?? "";
      const id = `local:${path}`;
      const f: CodeFile = { id, name, lang: EXT_LANG[ext] ?? "text", code: text, localPath: path };
      setFiles((fs) => [...fs.filter((x) => x.id !== id), f]);
      setActiveId(id);
      setNotice(t("ローカルフォルダから開きました: {name}", { name }));
    });
  });

  const saveToLocal = async () => {
    if (!active?.localPath) return;
    try {
      await writeLocalText(active.localPath, active.code, true);
      setNotice(t("実ファイルへ保存しました"));
    } catch (e) {
      setNotice(t("実ファイルへの保存に失敗しました: {msg}", { msg: e instanceof Error ? e.message : String(e) }));
    }
  };

  const copyAll = async () => {
    if (!active) return;
    try {
      await navigator.clipboard.writeText(active.code);
      setNotice(t("コードをコピーしました"));
    } catch { setNotice(t("コピーに失敗しました")); }
  };

  // 三巡目改善1: 区別OFF時は小文字化したコピーで数える／探す（位置は元の文字列と一致する）
  const findCount = useMemo(() => {
    if (!active || !find) return 0;
    const hay = caseSensitive ? active.code : active.code.toLowerCase();
    const needle = caseSensitive ? find : find.toLowerCase();
    return hay.split(needle).length - 1;
  }, [active, find, caseSensitive]);

  const findNext = (dir: 1 | -1) => {
    const ta = taRef.current;
    if (!active || !ta || !find) return;
    const hay = caseSensitive ? active.code : active.code.toLowerCase();
    const needle = caseSensitive ? find : find.toLowerCase();
    const from = dir === 1 ? ta.selectionEnd : ta.selectionStart - 1;
    const idx = dir === 1 ? hay.indexOf(needle, from) : hay.lastIndexOf(needle, from);
    const wrapped = idx < 0
      ? (dir === 1 ? hay.indexOf(needle) : hay.lastIndexOf(needle))
      : idx;
    if (wrapped < 0) { setFindMsg(t("見つかりませんでした")); return; }
    ta.focus();
    ta.selectionStart = wrapped;
    ta.selectionEnd = wrapped + find.length;
    setFindMsg(t("{count}件中 {current}件目", { "count": findCount, "current": hay.slice(0, wrapped).split(needle).length }));
  };

  const replaceAll = () => {
    if (!active || !find) return;
    if (caseSensitive) {
      update(active.code.split(find).join(replace));
    } else {
      // 区別OFF時は正規表現で大小無視の全置換（検索語はエスケープし、置換文字列の $ 展開を防ぐ）
      const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      update(active.code.replace(new RegExp(escaped, "gi"), () => replace));
    }
    setFindMsg(t("{count}件を置換しました", { "count": findCount }));
  };

  // 三巡目改善2: Tab=インデント（複数行選択にも対応）／Shift+Tab=字下げ解除。幅は tabWidth。
  const applyIndent = (outdent: boolean) => {
    const ta = taRef.current;
    if (!active || !ta) return;
    const { selectionStart, selectionEnd, value } = ta;
    const unit = " ".repeat(tabWidth);
    if (!outdent && selectionStart === selectionEnd) {
      update(value.slice(0, selectionStart) + unit + value.slice(selectionEnd));
      requestAnimationFrame(() => { ta.focus(); ta.selectionStart = ta.selectionEnd = selectionStart + unit.length; });
      return;
    }
    const lineStart = value.lastIndexOf("\n", selectionStart - 1) + 1;
    let lineEnd = value.indexOf("\n", selectionEnd);
    if (lineEnd < 0) lineEnd = value.length;
    // 選択末尾が行頭ちょうどのとき（直前が改行）は、その行は対象に含めない
    if (selectionEnd > selectionStart && value[selectionEnd - 1] === "\n") lineEnd = selectionEnd - 1;
    const segLines = value.slice(lineStart, lineEnd).split("\n");
    let firstDelta = 0;
    let totalDelta = 0;
    const nextLines = segLines.map((l, i) => {
      if (outdent) {
        const removed = l.startsWith("\t") ? 1 : (l.match(new RegExp(`^ {1,${tabWidth}}`))?.[0].length ?? 0);
        if (i === 0) firstDelta = removed;
        totalDelta += removed;
        return l.slice(removed);
      }
      if (i === 0) firstDelta = unit.length;
      totalDelta += unit.length;
      return unit + l;
    });
    update(value.slice(0, lineStart) + nextLines.join("\n") + value.slice(lineEnd));
    const sign = outdent ? -1 : 1;
    const newStart = Math.max(lineStart, selectionStart + sign * firstDelta);
    const newEnd = Math.max(newStart, selectionEnd + sign * totalDelta);
    requestAnimationFrame(() => { ta.focus(); ta.selectionStart = newStart; ta.selectionEnd = newEnd; });
  };

  const insertSnippet = (code: string) => {
    const ta = taRef.current;
    if (!active || !ta) return;
    const { selectionStart, selectionEnd, value } = ta;
    update(value.slice(0, selectionStart) + code + value.slice(selectionEnd));
    requestAnimationFrame(() => { ta.focus(); ta.selectionStart = ta.selectionEnd = selectionStart + code.length; });
  };

  const goToLine = () => {
    const ta = taRef.current;
    if (!active || !ta) return;
    const n = Math.max(1, Math.min(lineCount, Number(gotoLine) || 1));
    const lines = active.code.split("\n");
    let pos = 0;
    for (let i = 0; i < n - 1; i++) pos += lines[i].length + 1;
    ta.focus();
    ta.selectionStart = ta.selectionEnd = pos;
    ta.scrollTop = Math.max(0, (n - 3) * (fontSize + 11));
  };

  const lineOp = (op: "sort" | "dedup-empty" | "dup-line") => {
    const ta = taRef.current;
    if (!active || !ta) return;
    if (op === "sort") update([...active.code.split("\n")].sort((a, b) => a.localeCompare(b)).join("\n"));
    if (op === "dedup-empty") update(active.code.split("\n").filter((l, i, arr) => l.trim() !== "" || arr[i - 1]?.trim() !== "").join("\n"));
    if (op === "dup-line") {
      const upto = active.code.slice(0, ta.selectionStart);
      const lineIdx = upto.split("\n").length - 1;
      const lines = active.code.split("\n");
      lines.splice(lineIdx + 1, 0, lines[lineIdx]);
      update(lines.join("\n"));
    }
    setNotice(t("行操作を行いました"));
  };

  const jumpToLineNum = (n: number) => {
    const ta = taRef.current;
    if (!active || !ta) return;
    const target = Math.max(1, Math.min(lineCount, n));
    const lines = active.code.split("\n");
    let pos = 0;
    for (let i = 0; i < target - 1; i++) pos += lines[i].length + 1;
    ta.focus();
    ta.selectionStart = ta.selectionEnd = pos;
    ta.scrollTop = Math.max(0, (target - 3) * (fontSize + 11));
    setCursor({ line: target, col: 1 });
  };

  // 二巡目改善2: 行ブックマーク（ファイルごとに保存）
  const toggleBookmark = () => {
    if (!active) return;
    const line = cursor.line;
    setBookmarks((b) => {
      const cur = b[active.id] ?? [];
      const next = cur.includes(line) ? cur.filter((x) => x !== line) : [...cur, line].sort((a, c) => a - c);
      return { ...b, [active.id]: next };
    });
    setNotice(t("ブックマークを切り替えました"));
  };

  // 二巡目改善3: 選択範囲（なければ全体）の変換
  const applyTransform = (op: "upper" | "lower" | "comment" | "trim-trailing") => {
    const ta = taRef.current;
    if (!active || !ta) return;
    const { selectionStart, selectionEnd, value } = ta;
    if (op === "trim-trailing") {
      update(value.split("\n").map((l) => l.replace(/[ \t]+$/, "")).join("\n"));
      setNotice(t("行末の空白を削除しました"));
      return;
    }
    if (op === "comment") {
      const prefix = active.lang === "python" ? "# " : active.lang === "html" ? "<!-- " : "// ";
      const suffix = active.lang === "html" ? " -->" : "";
      const startLineStart = value.lastIndexOf("\n", selectionStart - 1) + 1;
      const endLineEnd = value.indexOf("\n", selectionEnd);
      const segEnd = endLineEnd < 0 ? value.length : endLineEnd;
      const seg = value.slice(startLineStart, segEnd);
      const segLines = seg.split("\n");
      const nonEmpty = segLines.filter((l) => l.trim() !== "");
      const allCommented = nonEmpty.length > 0 && nonEmpty.every((l) => l.trimStart().startsWith(prefix.trim()));
      const nextSeg = allCommented
        ? segLines.map((l) => l.replace(prefix, "").replace(suffix, "")).join("\n")
        : segLines.map((l) => (l.trim() === "" ? l : prefix + l + suffix)).join("\n");
      update(value.slice(0, startLineStart) + nextSeg + value.slice(segEnd));
      setNotice(t("コメントを切り替えました"));
      return;
    }
    const hasSel = selectionEnd > selectionStart;
    const target = hasSel ? value.slice(selectionStart, selectionEnd) : value;
    const converted = op === "upper" ? target.toUpperCase() : target.toLowerCase();
    update(hasSel ? value.slice(0, selectionStart) + converted + value.slice(selectionEnd) : converted);
    setNotice(op === "upper" ? t("大文字に変換しました") : t("小文字に変換しました"));
  };

  const syncCursor = () => {
    const ta = taRef.current;
    if (!ta || !active) return;
    const before = active.code.slice(0, ta.selectionStart);
    setCursor({ line: before.split("\n").length, col: ta.selectionStart - before.lastIndexOf("\n") });
    setSelLen(Math.max(0, ta.selectionEnd - ta.selectionStart));
  };

  // Wave 12: カーソル直前の単語プレフィックスから補完状態を更新する。
  const refreshCompletion = (forced = false, el?: HTMLTextAreaElement | null) => {
    const ta = el ?? taRef.current;
    if (!ta || !completionEnabled) { setComp(null); return; }
    if (ta.selectionStart !== ta.selectionEnd) { setComp(null); return; }
    const caret = ta.selectionStart;
    const m = ta.value.slice(0, caret).match(/[A-Za-z0-9_$]+$/);
    const prefix = m ? m[0] : "";
    if (!prefix && !forced) { setComp(null); return; }
    setComp({ prefix, start: caret - prefix.length, doc: ta.value });
  };

  const compCandidates = useMemo<CompletionCandidate[]>(() => {
    if (!completionEnabled || !comp || !active) return [];
    return buildCompletionCandidates(active.lang, comp.doc, comp.prefix);
  }, [completionEnabled, comp, active]);

  const applyCompletion = (cand: CompletionCandidate) => {
    if (!active || !comp) return;
    const start = comp.start;
    const end = start + comp.prefix.length;
    const next = active.code.slice(0, start) + cand.insertText + active.code.slice(end);
    update(next);
    setComp(null);
    const pos = start + cand.insertText.length;
    requestAnimationFrame(() => {
      const ta = taRef.current;
      if (ta) { ta.focus(); ta.selectionStart = ta.selectionEnd = pos; }
    });
  };

  useEffect(() => { setComp(null); }, [activeId]);

  if (!active) return <div className="p-4 text-sm text-slate-500 dark:text-slate-400">{t("ファイルがありません")}</div>;

  const toolBtn = "rounded-full bg-white/10 px-3 py-1 text-xs hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400";
  const sectionCls = "rounded-2xl border border-white/10 bg-black/20 px-3 py-2";

  return (
    <div className="flex h-full flex-col bg-[#1e1e2e] text-slate-800 dark:text-slate-100">
      <div className="flex flex-wrap items-center gap-2 px-3 pt-3 pb-2">
        <div className="min-w-0">
          <h1 className="text-sm font-semibold">{t("コードエディタ")}</h1>
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
            {active.name} · {active.lang} · {stats.chars}{t("文字")} · {lineCount}{t("行")}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap gap-1.5">
          <button className={toolBtn} onClick={undo}>{<I18nText jp={"元に戻す"} />}</button>
          <button className={toolBtn} onClick={redo}>{<I18nText jp={"やり直す"} />}</button>
          <button className={toolBtn} onClick={() => void copyAll()}>{t("コードをコピー")}</button>
          <button className={toolBtn} onClick={downloadFile}>{<I18nText jp={"ダウンロード"} />}</button>
          {active?.localPath && (
            <button className={toolBtn} onClick={() => void saveToLocal()}>{t("実ファイルへ保存")}</button>
          )}
          <button className={toolBtn} onClick={() => fileInputRef.current?.click()}>{<I18nText jp={"読み込む"} />}</button>
          <input ref={fileInputRef} type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ""; }} />
        </div>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto px-3">
        {files.map((f) => (
          <button
            key={f.id}
            className={`shrink-0 rounded-t-xl px-3 py-1.5 font-mono text-xs ${
              f.id === active.id ? "bg-black/30 text-white ring-1 ring-white/10" : "bg-white/5 text-slate-500 dark:text-slate-400 hover:bg-white/10"
            }`}
            onClick={() => setActiveId(f.id)}
          >
            {f.name}
          </button>
        ))}
        <button className="mb-1 ml-1 shrink-0 rounded-full bg-white/10 px-2 py-1 text-xs hover:bg-white/20" onClick={addFile}>
          ＋
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 pb-2">
        <div className={`${sectionCls} flex flex-wrap items-center gap-2 text-xs`}>
          <input
            className="w-36 rounded-lg bg-white/5 px-2 py-1 font-mono outline-none focus:bg-white/10"
            value={active.name}
            onChange={(e) => rename(e.target.value)}
            aria-label={t("ファイル名")}
          />
          <select
            className="rounded-lg bg-white/5 px-2 py-1 outline-none"
            value={active.lang}
            onChange={(e) =>
              setFiles((fs) => fs.map((f) => (f.id === active.id ? { ...f, lang: e.target.value } : f)))
            }
          >
            {LANGS.map((l) => (
              <option key={l} value={l} className="bg-slate-100 dark:bg-slate-800">
                {l}
              </option>
            ))}
          </select>
          {(active.lang === "javascript" || active.lang === "typescript") && (
            <button className="rounded-full bg-emerald-600 px-3 py-1 font-medium hover:bg-emerald-500" onClick={runJs}>
              {<I18nText jp={"実行 (JS)"} />}</button>
          )}
          <button className={toolBtn} onClick={() => update(formatCode(active.code, active.lang))}>{t("整形する")}</button>
          <button className={toolBtn} onClick={duplicateFile}>{t("複製")}</button>
          <button
            className="rounded-full bg-red-600/70 px-3 py-1 hover:bg-red-500"
            onClick={() => {
              setFiles((fs) => {
                const next = fs.filter((f) => f.id !== active.id);
                if (next[0]) setActiveId(next[0].id);
                return next;
              });
            }}
          >
            {t("削除")}</button>
          {!phone && <span className="text-slate-500">{t("localStorage保存")}</span>}
        </div>

        <div className={`${sectionCls} flex flex-wrap items-center gap-2 text-xs`}>
          <input
            className="w-28 rounded-lg bg-white/5 px-2 py-1 outline-none focus:bg-white/10"
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder={t("検索")}
          />
          <input
            className="w-28 rounded-lg bg-white/5 px-2 py-1 outline-none focus:bg-white/10"
            value={replace}
            onChange={(e) => setReplace(e.target.value)}
            placeholder={t("置換後")}
          />
          <button className={toolBtn} onClick={() => findNext(-1)}>{t("前へ")}</button>
          <button className={toolBtn} onClick={() => findNext(1)}>{t("次へ")}</button>
          <button className={toolBtn} onClick={replaceAll}>{t("すべて置換")}</button>
          <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <Switch checked={caseSensitive} onChange={(v) => setCaseSensitive(v)} />
            {t("大文字と小文字を区別")}
          </label>
          <span className="text-slate-500 dark:text-slate-400">{find ? t("{count}件一致", { "count": findCount }) : ""}{findMsg ? ` ${findMsg}` : ""}</span>
          <span className="mx-1 hidden h-4 w-px bg-white/15 sm:block" />
          <input
            className="w-16 rounded-lg bg-white/5 px-2 py-1 outline-none focus:bg-white/10"
            value={gotoLine}
            onChange={(e) => setGotoLine(e.target.value)}
            placeholder={t("行番号")}
            inputMode="numeric"
          />
          <button className={toolBtn} onClick={goToLine}>{t("行へ移動")}</button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">{t("スニペット")}</span>
          {SNIPPETS.map((s) => (
            <button key={s.key} className={toolBtn} onClick={() => insertSnippet(s.code)}>{t(s.key)}</button>
          ))}
          <span className="mx-1 hidden h-4 w-px bg-white/15 sm:block" />
          <button className={toolBtn} onClick={() => lineOp("sort")}>{t("行をソート")}</button>
          <button className={toolBtn} onClick={() => lineOp("dedup-empty")}>{t("連続する空行を削除")}</button>
          <button className={toolBtn} onClick={() => lineOp("dup-line")}>{t("現在の行を複製")}</button>
          <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <Switch checked={completionEnabled} onChange={(v) => { setCompletionEnabled(v); if (!v) setComp(null); }} />
            {t("入力補完")}
          </label>
          <label className="ml-auto flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <Switch checked={wrap} onChange={(v) => setWrap(v)} />
            {t("折り返し")}
          </label>
          <label className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
            {t("文字サイズ")}
            <input type="range" min={11} max={20} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} className="w-20 accent-sky-500" />
          </label>
          <label className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
            {t("タブ幅")}
            <select
              className="rounded-lg bg-white/5 px-2 py-1 outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-400"
              value={tabWidth}
              onChange={(e) => setTabWidth(Number(e.target.value))}
              aria-label={t("タブ幅")}
            >
              {[2, 4, 8].map((w) => (
                <option key={w} value={w} className="bg-slate-100 dark:bg-slate-800">{w}</option>
              ))}
            </select>
          </label>
        </div>

        <div className={`${sectionCls} flex flex-wrap items-center gap-2 text-xs`}>
          <select
            className="max-w-56 rounded-lg bg-white/5 px-2 py-1 outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-400"
            value=""
            onChange={(e) => { if (e.target.value) jumpToLineNum(Number(e.target.value)); }}
            aria-label={t("アウトライン")}
          >
            <option value="">{t("アウトライン（関数・見出し）")}{outline.length ? ` (${outline.length})` : ""}</option>
            {outline.map((o) => (
              <option key={o.line} value={o.line} className="bg-slate-800">{o.line}: {o.label}</option>
            ))}
          </select>
          <button className={toolBtn} onClick={toggleBookmark}>{<I18nText jp={"現在の行をブックマーク"} />}</button>
          {(bookmarks[active.id] ?? []).map((ln) => (
            <button key={ln} className={toolBtn} onClick={() => jumpToLineNum(ln)}>{t("{line}行", { "line": ln })}</button>
          ))}
          <span className="mx-1 hidden h-4 w-px bg-white/15 sm:block" />
          <button className={toolBtn} onClick={() => applyTransform("upper")}>{t("選択を大文字に")}</button>
          <button className={toolBtn} onClick={() => applyTransform("lower")}>{t("選択を小文字に")}</button>
          <button className={toolBtn} onClick={() => applyTransform("comment")}>{t("コメント切替")}</button>
          <button className={toolBtn} onClick={() => applyTransform("trim-trailing")}>{t("行末の空白を削除")}</button>
        </div>

        <div className="flex h-9 shrink-0 items-center gap-1.5 overflow-x-auto" aria-label={t("補完候補")}>
          {completionEnabled && compCandidates.length > 0 && (
            <>
              <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">{t("補完候補")}</span>
              {compCandidates.map((cand) => (
                <button
                  key={`${cand.kind}:${cand.label}`}
                  className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 font-mono text-xs hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                  onClick={() => applyCompletion(cand)}
                >
                  {cand.label}
                  <span className="font-sans text-[10px] text-slate-400">
                    {cand.kind === "snippet" ? t("スニペット") : cand.kind === "keyword" ? t("キーワード") : t("文書内")}
                  </span>
                </button>
              ))}
            </>
          )}
        </div>

        <div className="flex min-h-40 flex-1 overflow-hidden rounded-2xl border border-white/10 bg-black/30">
          <div
            ref={gutterRef}
            className="w-10 shrink-0 select-none overflow-hidden bg-black/20 pt-3 text-right font-mono text-slate-600"
            style={{ fontSize, lineHeight: `${fontSize + 11}px` }}
          >
            {Array.from({ length: lineCount }, (_, i) => (
              <div key={i} className={`pr-2 ${i + 1 === cursor.line ? "text-sky-300" : ""}`}>
                {(bookmarks[active.id] ?? []).includes(i + 1) ? <LucideGlyph name="star" size={10} color="#f59e0b" /> : null}{i + 1}
              </div>
            ))}
          </div>
          <textarea
            ref={taRef}
            className={`min-w-0 flex-1 resize-none bg-transparent p-3 font-mono outline-none ${wrap ? "whitespace-pre-wrap break-all" : "whitespace-pre"}`}
            style={{ fontSize, lineHeight: `${fontSize + 11}px` }}
            spellCheck={false}
            value={active.code}
            onChange={(e) => { update(e.target.value); refreshCompletion(false, e.currentTarget); }}
            onClick={() => { syncCursor(); refreshCompletion(); }}
            onKeyUp={(e) => { syncCursor(); if (e.ctrlKey || e.key === "Control" || e.key === "Escape") return; refreshCompletion(); }}
            onSelect={() => { syncCursor(); refreshCompletion(); }}
            onScroll={(e) => { if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop; }}
            onKeyDown={(e) => {
              if (completionEnabled && e.ctrlKey && (e.key === " " || e.code === "Space")) {
                e.preventDefault();
                refreshCompletion(true, e.currentTarget);
                return;
              }
              if (e.key === "Escape" && comp) {
                setComp(null);
                return;
              }
              if (e.key === "Tab") {
                e.preventDefault();
                applyIndent(e.shiftKey);
              }
            }}
          />
        </div>

        {output && (
          <div className="overflow-hidden rounded-2xl border border-white/10">
            <div className="flex items-center justify-between bg-black/50 px-3 py-1 text-[11px] text-slate-500 dark:text-slate-400">
              <span>{t("実行結果")}</span>
              <button className="hover:text-white" onClick={() => setOutput("")}>{t("クリア")}</button>
            </div>
            <pre className="max-h-32 overflow-y-auto bg-black/40 p-3 font-mono text-xs text-emerald-300">
              {output}
            </pre>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-white/10 bg-black/30 px-3 py-1.5 text-[11px] text-slate-500 dark:text-slate-400">
        <span>{t("{line}行 {col}列", { "line": cursor.line, "col": cursor.col })}</span>
        <span>{stats.chars}{t("文字")}</span>
        {selLen > 0 && <span className="text-sky-300">{t("{count}文字選択中", { "count": selLen })}</span>}
        <span>{stats.words}{t("単語")}</span>
        <span>{lineCount}{t("行")}</span>
        {notice && <span className="text-emerald-300">{notice}</span>}
      </div>
    </div>
  );
}
