import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { t } from "../lib/i18n";
import "./i18n/MarkdownApp";
import { useVfsDrop } from "../lib/vfsDrop";
import { useOpenWith } from "../lib/openWith";
import { useOpenLocal, writeLocalText } from "../lib/localFs";
import type { ShareContent } from "../lib/share";
import ShareSheet from "../components/ShareSheet";
/**
 * Markdown editor + preview.
 * Safe renderer (no dangerouslySetInnerHTML — everything is built as
 * React nodes) covering headings, bold/italic/strike, inline code, code
 * blocks, lists (incl. task lists), quotes, links, images, tables, rules
 * and paragraphs. On top of that: multi-document management, a format
 * toolbar, TOC with jump, search & replace, HTML export/copy, import,
 * table helper, cheat sheet, sync scroll and auto-save with status.
 */

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const re =
    /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\n]+\*)|(~~[^~]+~~)|(!\[[^\]]*\]\((?:https?:\/\/)[^)\s]+\))|(\[[^\]]+\]\((?:https?:\/\/|mailto:)[^)\s]+\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const tok = m[0];
    const key = `${keyPrefix}-${k++}`;
    if (tok.startsWith("`")) {
      nodes.push(
        <code key={key} className="rounded bg-white/10 px-1 py-0.5 font-mono text-[0.85em]">
          {tok.slice(1, -1)}
        </code>,
      );
    } else if (tok.startsWith("**")) {
      nodes.push(<strong key={key}>{renderInline(tok.slice(2, -2), key)}</strong>);
    } else if (tok.startsWith("~~")) {
      nodes.push(<del key={key}>{tok.slice(2, -2)}</del>);
    } else if (tok.startsWith("*")) {
      nodes.push(<em key={key}>{tok.slice(1, -1)}</em>);
    } else if (tok.startsWith("!")) {
      const img = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(tok);
      if (img) {
        nodes.push(
          <img key={key} src={img[2]} alt={img[1]} className="max-h-64 max-w-full rounded-lg" loading="lazy" />,
        );
      } else {
        nodes.push(tok);
      }
    } else {
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(tok);
      if (link) {
        nodes.push(
          <a key={key} href={link[2]} target="_blank" rel="noreferrer" className="text-sky-400 underline">
            {link[1]}
          </a>,
        );
      } else {
        nodes.push(tok);
      }
    }
    last = m.index + tok.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?[\s:|-]+\|?\s*$/.test(line) && line.includes("-");
}

function renderMarkdown(
  src: string,
  onToggleTask?: (lineIndex: number) => void,
): ReactNode[] {
  const lines = src.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;
  let headingIdx = 0;
  const nextKey = () => `b${key++}`;

  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      blocks.push(
        <pre key={nextKey()} className="overflow-x-auto rounded-xl bg-black/50 p-3 font-mono text-xs leading-relaxed">
          {buf.join("\n")}
        </pre>,
      );
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const cls = ["text-2xl", "text-xl", "text-lg", "text-base"][level - 1];
      const hid = `md-heading-${headingIdx++}`;
      blocks.push(
        <div key={nextKey()} id={hid} className={`${cls} scroll-mt-2 font-bold leading-snug`}>
          {renderInline(heading[2], nextKey())}
        </div>,
      );
      i++;
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      blocks.push(<hr key={nextKey()} className="border-white/15" />);
      i++;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      blocks.push(
        <blockquote key={nextKey()} className="rounded-r-xl border-l-4 border-sky-500/60 bg-white/5 py-1 pl-3 text-slate-600 dark:text-slate-300">
          {buf.map((b, j) => (
            <p key={j}>{renderInline(b, `${nextKey()}-${j}`)}</p>
          ))}
        </blockquote>,
      );
      continue;
    }
    // table: header row followed by separator row
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={nextKey()} className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-white/10">
                {header.map((h, j) => (
                  <th key={j} className="border-b border-white/10 px-2 py-1.5 font-semibold">
                    {renderInline(h, `${nextKey()}-h${j}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r} className={r % 2 ? "bg-white/5" : ""}>
                  {header.map((_, c) => (
                    <td key={c} className="border-b border-white/5 px-2 py-1.5">
                      {renderInline(row[c] ?? "", `${nextKey()}-r${r}c${c}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^\s*[-*]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const rawItems: string[] = [];
      const itemLines: number[] = [];
      const itemRe = ordered ? /^\s*\d+[.)]\s+(.*)$/ : /^\s*[-*]\s+(.*)$/;
      while (i < lines.length) {
        const mm = itemRe.exec(lines[i]);
        if (!mm) break;
        rawItems.push(mm[1]);
        itemLines.push(i);
        i++;
      }
      const ListTag = ordered ? "ol" : "ul";
      blocks.push(
        <ListTag key={nextKey()} className={`${ordered ? "list-decimal" : "list-disc"} space-y-0.5 pl-6`}>
          {rawItems.map((item, j) => {
            const task = /^\[([ xX])\]\s+(.*)$/.exec(item);
            if (!ordered && task) {
              const lineIndex = itemLines[j];
              return (
                <li key={j} className="list-none -ml-5">
                  <input
                    type="checkbox"
                    checked={task[1].toLowerCase() === "x"}
                    onChange={() => onToggleTask?.(lineIndex)}
                    disabled={!onToggleTask}
                    title={t("クリックで完了状態を切り替え")}
                    className="mr-1.5 cursor-pointer align-middle accent-sky-500"
                  />
                  {renderInline(task[2], `${nextKey()}-${j}`)}
                </li>
              );
            }
            return <li key={j}>{renderInline(item, `${nextKey()}-${j}`)}</li>;
          })}
        </ListTag>,
      );
      continue;
    }
    if (line.trim() === "") {
      i++;
      continue;
    }
    const buf: string[] = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,4}\s|```|>|\s*[-*]\s|\s*\d+[.)]\s)/.test(lines[i]) &&
      !(lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      buf.push(lines[i++]);
    }
    blocks.push(
      <p key={nextKey()} className="leading-relaxed">
        {buf.map((b, j) => (
          <span key={j}>
            {j > 0 && <br />}
            {renderInline(b, `${nextKey()}-${j}`)}
          </span>
        ))}
      </p>,
    );
  }
  return blocks;
}

/* ---------- HTML export (escaped string converter) ---------- */

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function inlineHtml(text: string): string {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  out = out.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
  out = out.replace(
    /!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g,
    '<img src="$2" alt="$1">',
  );
  out = out.replace(
    /\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^)\s]+)\)/g,
    '<a href="$2">$1</a>',
  );
  return out;
}

function markdownToHtml(src: string, title: string): string {
  const lines = src.split("\n");
  const body: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      body.push(`<pre><code>${escapeHtml(buf.join("\n"))}</code></pre>`);
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const lv = heading[1].length;
      body.push(`<h${lv}>${inlineHtml(heading[2])}</h${lv}>`);
      i++;
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      body.push("<hr>");
      i++;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      body.push(`<blockquote>${buf.map((b) => `<p>${inlineHtml(b)}</p>`).join("")}</blockquote>`);
      continue;
    }
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      body.push(
        `<table><thead><tr>${header.map((h) => `<th>${inlineHtml(h)}</th>`).join("")}</tr></thead>` +
          `<tbody>${rows
            .map((r) => `<tr>${header.map((_, c) => `<td>${inlineHtml(r[c] ?? "")}</td>`).join("")}</tr>`)
            .join("")}</tbody></table>`,
      );
      continue;
    }
    if (/^\s*[-*]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const itemRe = ordered ? /^\s*\d+[.)]\s+(.*)$/ : /^\s*[-*]\s+(.*)$/;
      const items: string[] = [];
      while (i < lines.length) {
        const mm = itemRe.exec(lines[i]);
        if (!mm) break;
        items.push(mm[1]);
        i++;
      }
      const tag = ordered ? "ol" : "ul";
      body.push(`<${tag}>${items.map((it) => `<li>${inlineHtml(it)}</li>`).join("")}</${tag}>`);
      continue;
    }
    if (line.trim() === "") {
      i++;
      continue;
    }
    const buf: string[] = [line];
    i++;
    while (i < lines.length && lines[i].trim() !== "" && !/^(#{1,4}\s|```|>|\s*[-*]\s|\s*\d+[.)]\s)/.test(lines[i])) {
      buf.push(lines[i++]);
    }
    body.push(`<p>${buf.map((b) => inlineHtml(b)).join("<br>")}</p>`);
  }
  return (
    `<!DOCTYPE html>\n<html lang="ja">\n<head>\n<meta charset="utf-8">\n<title>${escapeHtml(title)}</title>\n</head>\n<body>\n` +
    body.join("\n") +
    "\n</body>\n</html>\n"
  );
}

/* ---------- storage ---------- */

const STORAGE_KEY = "webos.markdown.doc";
const DOCS_KEY = "webos.markdown.docs.v1";
const ACTIVE_KEY = "webos.markdown.active.v1";
// Evaluated at call time (not module scope) so the sample follows the
// language active when the app actually opens.
const sampleText = () => t("# マークダウン プレビュー\n\n左に書くと、右に**リアルタイム**で表示されます。\n\n## できること\n\n- 見出し・**太字**・*斜体*・`コード`\n- リストと番号リスト\n- [リンク](https://example.com) もOK\n\n> 引用も書けます。\n\n```\nコードブロック\nconst x = 42;\n```\n");

type MdDoc = {
  id: string;
  name: string;
  content: string;
  /** Wave 9: set when this document is backed by a real file in
   *  the mounted local folder (lib/localFs) — "実ファイルへ保存"
   *  writes back through the handle to this relative path. */
  localPath?: string;
};

function makeId(): string {
  return `d${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

function loadDocs(): { docs: MdDoc[]; activeId: string } {
  try {
    const raw = localStorage.getItem(DOCS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MdDoc[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const activeId = localStorage.getItem(ACTIVE_KEY) ?? parsed[0].id;
        return { docs: parsed, activeId: parsed.some((d) => d.id === activeId) ? activeId : parsed[0].id };
      }
    }
  } catch { /* fall through to migration */ }
  // migrate the legacy single-document key
  let legacy: string | null = null;
  try {
    legacy = localStorage.getItem(STORAGE_KEY);
  } catch { /* ignore */ }
  const first: MdDoc = { id: makeId(), name: t("無題のドキュメント"), content: legacy ?? sampleText() };
  return { docs: [first], activeId: first.id };
}

type Heading = { level: number; text: string; line: number };

function parseHeadings(src: string): Heading[] {
  const out: Heading[] = [];
  let inCode = false;
  src.split("\n").forEach((line, idx) => {
    if (/^```/.test(line)) inCode = !inCode;
    if (inCode) return;
    const m = /^(#{1,4})\s+(.*)$/.exec(line);
    if (m) out.push({ level: m[1].length, text: m[2].replace(/[*`~]/g, ""), line: idx });
  });
  return out;
}

const CHEAT: { label: string; sample: string }[] = [
  { label: "見出し", sample: "# H1 / ## H2 / ### H3" },
  { label: "太字・斜体", sample: "**太字** *斜体* ~~取消線~~" },
  { label: "リンク・画像", sample: "[文字](https://example.com) ![代替](https://…)" },
  { label: "引用", sample: "> 引用文" },
  { label: "リスト", sample: "- 項目 / 1. 番号 / - [ ] タスク" },
  { label: "コード", sample: "`行内` と ``` で囲むブロック" },
  { label: "表", sample: "| A | B |\n| --- | --- |\n| 1 | 2 |" },
  { label: "水平線", sample: "---" },
];

export default function MarkdownApp() {
  const initial = useMemo(loadDocs, []);
  const [docs, setDocs] = useState<MdDoc[]>(initial.docs);
  const [activeId, setActiveId] = useState<string>(initial.activeId);
  const [view, setView] = useState<"split" | "edit" | "preview">("split");
  const [mobileTab, setMobileTab] = useState<"edit" | "preview" | "toc">("edit");
  const [tocOpen, setTocOpen] = useState(true);
  const [cheatOpen, setCheatOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [tableRows, setTableRows] = useState(2);
  const [tableCols, setTableCols] = useState(3);
  const [query, setQuery] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [syncScroll, setSyncScroll] = useState(true);
  const [fontSize, setFontSize] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem("webos.markdown.fontsize.v1"));
      return [12, 14, 17].includes(v) ? v : 14;
    } catch {
      return 14;
    }
  });
  const [saveState, setSaveState] = useState<"saved" | "editing">("saved");
  const [savedAt, setSavedAt] = useState("");
  const [notice, setNotice] = useState("");

  const editorRef = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const syncingRef = useRef(false);

  const active = docs.find((d) => d.id === activeId) ?? docs[0];
  const doc = active?.content ?? "";
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  // Preview task-list checkbox: flip the - [ ] / - [x] marker on the
  // matching source line so the edit lands in the document itself.
  const toggleTaskLine = (lineIndex: number) => {
    const lines = doc.split("\n");
    const target = lines[lineIndex];
    if (target === undefined) return;
    lines[lineIndex] = target.replace(/\[([ xX])\]/, (_m, mark: string) =>
      mark.toLowerCase() === "x" ? "[ ]" : "[x]",
    );
    if (lines[lineIndex] !== target) update(lines.join("\n"));
  };
  const rendered = useMemo(
    () => renderMarkdown(doc, toggleTaskLine),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc, activeId],
  );
  const headings = useMemo(() => parseHeadings(doc), [doc]);
  const charCount = [...doc].length;
  const wordCount = useMemo(() => {
    const trimmed = doc.trim();
    return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
  }, [doc]);
  const lineCount = doc === "" ? 0 : doc.split("\n").length;
  const matchCount = useMemo(() => {
    if (!query) return 0;
    return doc.split(query).length - 1;
  }, [doc, query]);

  /* auto-save (debounced) + keep the legacy key in sync */
  useEffect(() => {
    if (!active) return;
    setSaveState("editing");
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(DOCS_KEY, JSON.stringify(docs));
        localStorage.setItem(ACTIVE_KEY, activeId);
        localStorage.setItem(STORAGE_KEY, active.content);
      } catch { /* ignore */ }
      setSaveState("saved");
      const now = new Date();
      setSavedAt(
        `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`,
      );
    }, 500);
    return () => clearTimeout(timer);
  }, [docs, activeId, active]);

  useEffect(() => {
    try {
      localStorage.setItem("webos.markdown.fontsize.v1", String(fontSize));
    } catch { /* ignore */ }
  }, [fontSize]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  const update = (v: string) => {
    setDocs((prev) => prev.map((d) => (d.id === activeId ? { ...d, content: v } : d)));
  };

  /* ---------- editor manipulation helpers ---------- */

  const applyEdit = (next: string, selStart: number, selEnd: number) => {
    update(next);
    requestAnimationFrame(() => {
      const ta = editorRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(selStart, selEnd);
      }
    });
  };

  const wrapSelection = (before: string, after: string, placeholder: string) => {
    const ta = editorRef.current;
    if (!ta) return;
    const s = ta.selectionStart;
    const e = ta.selectionEnd;
    const sel = doc.slice(s, e) || placeholder;
    const next = doc.slice(0, s) + before + sel + after + doc.slice(e);
    applyEdit(next, s + before.length, s + before.length + sel.length);
  };

  const prefixLines = (prefix: string | ((n: number) => string)) => {
    const ta = editorRef.current;
    if (!ta) return;
    const s = ta.selectionStart;
    const e = ta.selectionEnd;
    const lineStart = doc.lastIndexOf("\n", s - 1) + 1;
    const segment = doc.slice(lineStart, e);
    const lines = segment.split("\n");
    const done = lines.map((ln, idx) =>
      typeof prefix === "function" ? prefix(idx) + ln : prefix + ln,
    );
    const next = doc.slice(0, lineStart) + done.join("\n") + doc.slice(e);
    applyEdit(next, lineStart, lineStart + done.join("\n").length);
  };

  const insertBlock = (text: string) => {
    const ta = editorRef.current;
    if (!ta) return;
    const s = ta.selectionStart;
    const needsNl = s > 0 && doc[s - 1] !== "\n";
    const ins = (needsNl ? "\n" : "") + text;
    const next = doc.slice(0, s) + ins + doc.slice(ta.selectionEnd);
    applyEdit(next, s + ins.length, s + ins.length);
  };

  const insertTable = () => {
    const rows = Math.min(10, Math.max(1, tableRows));
    const cols = Math.min(8, Math.max(1, tableCols));
    const head = `| ${Array.from({ length: cols }, () => t("見出しセル")).join(" | ")} |`;
    const sep = `| ${Array.from({ length: cols }, () => "---").join(" | ")} |`;
    const body = Array.from({ length: rows }, () =>
      `| ${Array.from({ length: cols }, () => t("セル")).join(" | ")} |`,
    );
    insertBlock([head, sep, ...body].join("\n") + "\n");
    setTableOpen(false);
  };

  /* ---------- documents ---------- */

  const createDoc = () => {
    const nd: MdDoc = { id: makeId(), name: t("無題のドキュメント"), content: "" };
    setDocs((prev) => [...prev, nd]);
    setActiveId(nd.id);
    setMobileTab("edit");
  };

  const deleteDoc = (id: string) => {
    setDocs((prev) => {
      const rest = prev.filter((d) => d.id !== id);
      if (rest.length === 0) {
        const nd: MdDoc = { id: makeId(), name: t("無題のドキュメント"), content: "" };
        setActiveId(nd.id);
        return [nd];
      }
      if (id === activeId) setActiveId(rest[0].id);
      return rest;
    });
  };

  const duplicateDoc = (id: string) => {
    const src = docs.find((d) => d.id === id);
    if (!src) return;
    const nd: MdDoc = { id: makeId(), name: `${src.name}${t("のコピー")}`, content: src.content };
    setDocs((prev) => {
      const ix = prev.findIndex((d) => d.id === id);
      const next = [...prev];
      next.splice(ix + 1, 0, nd);
      return next;
    });
    setActiveId(nd.id);
    setNotice(t("複製しました"));
  };

  const renameDoc = (id: string, current: string) => {
    const name = window.prompt(t("ドキュメント名を入力してください"), current);
    if (name && name.trim()) {
      setDocs((prev) => prev.map((d) => (d.id === id ? { ...d, name: name.trim() } : d)));
    }
  };

  /* ---------- export / import ---------- */

  const download = (content: string, filename: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const exportAllDocs = () => {
    const all = docs.map((d) => `# ${d.name}\n\n${d.content}`).join("\n\n---\n\n");
    download(all, "all-documents.md", "text/markdown");
    setNotice(t("全ドキュメントを書き出しました"));
  };

  const copyHtml = async () => {
    const html = markdownToHtml(doc, active?.name ?? "document");
    try {
      await navigator.clipboard.writeText(html);
      setNotice(t("HTMLをコピーしました"));
    } catch {
      const ta = document.createElement("textarea");
      ta.value = html;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setNotice(t("HTMLをコピーしました"));
    }
  };

  const importFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      const nd: MdDoc = {
        id: makeId(),
        name: file.name.replace(/\.(md|markdown|txt)$/i, "") || t("無題のドキュメント"),
        content: text,
      };
      setDocs((prev) => [...prev, nd]);
      setActiveId(nd.id);
      setNotice(t("ファイルを読み込みました"));
    };
    reader.readAsText(file);
  };

  // VFS drag & drop (Wave 5): a Markdown (or plain text) file
  // dragged from the 仮想ファイル app onto this window opens as a
  // new document — the same landing as the file import above.
  const openAsDoc = (name: string, content: string) => {
    const nd: MdDoc = {
      id: makeId(),
      name: name.replace(/\.(md|markdown|txt)$/i, "") || t("無題のドキュメント"),
      content,
    };
    setDocs((prev) => [...prev, nd]);
    setActiveId(nd.id);
    setNotice(t("ファイルを読み込みました"));
  };

  const vfsDrop = useVfsDrop(["markdown", "text"], (file) => {
    openAsDoc(file.name, file.content);
  });

  // File association (Wave 8, lib/openWith): a Markdown file
  // opened from the 仮想ファイル app lands as a new document,
  // exactly like the drag & drop above.
  useOpenWith("markdown", ["markdown", "text"], (file) => {
    openAsDoc(file.name, file.content);
  });

  // Wave 9 (lib/localFs): a .md opened from the mounted local
  // folder lands as a document bound to its real path; the
  // "実ファイルへ保存" button writes edits back through the
  // handle. (Auto-save keeps working on the local copy, exactly
  // like imported files.)
  useOpenLocal("markdown", ["markdown", "text"], ({ path, name, file }) => {
    void file.text().then((text) => {
      const nd: MdDoc = {
        id: makeId(),
        name: name.replace(/\.(md|markdown|txt)$/i, "") || t("無題のドキュメント"),
        content: text,
        localPath: path,
      };
      setDocs((prev) => [...prev, nd]);
      setActiveId(nd.id);
      setNotice(t("ローカルフォルダから開きました: {name}", { name }));
    });
  });

  const saveToLocal = async () => {
    if (!active?.localPath) return;
    try {
      await writeLocalText(active.localPath, doc, true);
      setNotice(t("実ファイルへ保存しました"));
    } catch (e) {
      setNotice(t("実ファイルへの保存に失敗しました: {msg}", { msg: e instanceof Error ? e.message : String(e) }));
    }
  };

  // Share sheet (Wave 8, lib/share).
  const [shareContent, setShareContent] = useState<ShareContent | null>(null);

  /* ---------- search & replace ---------- */

  const findNext = () => {
    const ta = editorRef.current;
    if (!ta || !query) return;
    const from = ta.selectionEnd;
    let idx = doc.indexOf(query, from);
    if (idx < 0) idx = doc.indexOf(query);
    if (idx < 0) return;
    ta.focus();
    ta.setSelectionRange(idx, idx + query.length);
  };

  const replaceOne = () => {
    const ta = editorRef.current;
    if (!ta || !query) return;
    const s = ta.selectionStart;
    const e = ta.selectionEnd;
    if (doc.slice(s, e) === query) {
      const next = doc.slice(0, s) + replaceText + doc.slice(e);
      applyEdit(next, s + replaceText.length, s + replaceText.length);
    } else {
      findNext();
    }
  };

  const replaceAll = () => {
    if (!query) return;
    update(doc.split(query).join(replaceText));
  };

  /* ---------- TOC jump ---------- */

  const jumpToHeading = (h: Heading, idx: number) => {
    const pv = previewRef.current;
    if (pv) {
      const el = pv.querySelector(`#md-heading-${idx}`);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    const ta = editorRef.current;
    if (ta) {
      const lines = doc.split("\n");
      let pos = 0;
      for (let n = 0; n < h.line && n < lines.length; n++) pos += lines[n].length + 1;
      ta.focus();
      ta.setSelectionRange(pos, pos + lines[h.line].length);
    }
    if (window.innerWidth <= 480) setMobileTab("preview");
  };

  /* ---------- sync scroll ---------- */

  const handleEditorScroll = () => {
    if (!syncScroll || syncingRef.current) return;
    const ta = editorRef.current;
    const pv = previewRef.current;
    if (!ta || !pv) return;
    const ratio = ta.scrollTop / Math.max(1, ta.scrollHeight - ta.clientHeight);
    syncingRef.current = true;
    pv.scrollTop = ratio * Math.max(0, pv.scrollHeight - pv.clientHeight);
    requestAnimationFrame(() => (syncingRef.current = false));
  };

  const handlePreviewScroll = () => {
    if (!syncScroll || syncingRef.current) return;
    const ta = editorRef.current;
    const pv = previewRef.current;
    if (!ta || !pv) return;
    const ratio = pv.scrollTop / Math.max(1, pv.scrollHeight - pv.clientHeight);
    syncingRef.current = true;
    ta.scrollTop = ratio * Math.max(0, ta.scrollHeight - ta.clientHeight);
    requestAnimationFrame(() => (syncingRef.current = false));
  };

  const toolBtn =
    "rounded-lg bg-white/10 px-2 py-1 text-xs font-medium hover:bg-white/20 disabled:opacity-40";
  const tabBtn = (on: boolean) =>
    `rounded-full px-3 py-1 text-xs font-medium ${on ? "bg-sky-600 text-white" : "bg-white/10 text-slate-600 dark:text-slate-300 hover:bg-white/20"}`;

  const editorHidden = view === "preview";
  const previewHidden = view === "edit";

  return (
    <div
      {...vfsDrop.handlers}
      className={`flex h-full flex-col bg-slate-950 text-slate-800 dark:text-slate-100${vfsDrop.dragOver ? " ring-2 ring-inset ring-sky-400" : ""}`}
    >
      {/* document tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-white/10 bg-slate-100 dark:bg-slate-900/70 px-2 py-1.5">
        {docs.map((d) => (
          <span
            key={d.id}
            className={`flex shrink-0 items-center gap-1 rounded-full py-1 pl-3 pr-1.5 text-xs ${
              d.id === activeId ? "bg-sky-600 text-white" : "bg-white/10 text-slate-600 dark:text-slate-300 hover:bg-white/15"
            }`}
          >
            <button
              onClick={() => setActiveId(d.id)}
              onDoubleClick={() => renameDoc(d.id, d.name)}
              title={t("ダブルクリックで名前を変更")}
              className="max-w-32 truncate"
            >
              {d.name}
            </button>
            <button
              onClick={() => duplicateDoc(d.id)}
              title={t("複製")}
              className="rounded-full px-1 leading-none hover:bg-black/30"
            >
              ⧉
            </button>
            <button
              onClick={() => deleteDoc(d.id)}
              title={t("このドキュメントを削除")}
              className="rounded-full px-1 leading-none hover:bg-black/30"
            >
              ×
            </button>
          </span>
        ))}
        <button onClick={createDoc} title={t("新しいドキュメント")} className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-xs hover:bg-white/20">
          ＋ {t("新規")}
        </button>
        <span className="ml-auto hidden shrink-0 items-center gap-1 md:flex">
          <button onClick={() => fileRef.current?.click()} className={toolBtn}>
            {t("ファイルを開く")}
          </button>
          <button
            onClick={() => download(doc, `${active?.name ?? "document"}.md`, "text/markdown")}
            className={toolBtn}
          >
            {t(".mdで保存")}
          </button>
          {active?.localPath && (
            <button onClick={() => void saveToLocal()} className={toolBtn}>
              {t("実ファイルへ保存")}
            </button>
          )}
          <button
            onClick={() => download(markdownToHtml(doc, active?.name ?? "document"), `${active?.name ?? "document"}.html`, "text/html")}
            className={toolBtn}
          >
            {t("HTMLで保存")}
          </button>
          <button onClick={copyHtml} className={toolBtn}>
            {t("HTMLをコピー")}
          </button>
          <button
            onClick={() => active && setShareContent({ title: active.name, text: doc, fileName: `${active.name}.md` })}
            className={toolBtn}
          >
            {t("共有")}
          </button>
          <button onClick={exportAllDocs} className={toolBtn}>
            {t("全て書き出し")}
          </button>
          <button onClick={() => update(sampleText())} className={toolBtn}>
            {t("サンプルに戻す")}
          </button>
        </span>
        <input
          ref={fileRef}
          type="file"
          accept=".md,.markdown,.txt,text/plain,text/markdown"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) importFile(f);
            e.target.value = "";
          }}
        />
      </div>

      {/* format toolbar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-white/10 bg-slate-900/40 px-2 py-1.5">
        <button className={toolBtn} title={t("見出し1")} onClick={() => prefixLines("# ")}>H1</button>
        <button className={toolBtn} title={t("見出し2")} onClick={() => prefixLines("## ")}>H2</button>
        <button className={toolBtn} title={t("見出し3")} onClick={() => prefixLines("### ")}>H3</button>
        <span className="mx-0.5 h-5 w-px bg-white/15" />
        <button className={`${toolBtn} font-bold`} title={t("太字")} onClick={() => wrapSelection("**", "**", t("太字テキスト"))}>B</button>
        <button className={`${toolBtn} italic`} title={t("斜体")} onClick={() => wrapSelection("*", "*", t("斜体テキスト"))}>I</button>
        <button className={`${toolBtn} line-through`} title={t("取消線")} onClick={() => wrapSelection("~~", "~~", t("取消テキスト"))}>S</button>
        <button className={`${toolBtn} font-mono`} title={t("行内コード")} onClick={() => wrapSelection("`", "`", "code")}>{"<>"}</button>
        <span className="mx-0.5 h-5 w-px bg-white/15" />
        <button className={toolBtn} title={t("リンクを挿入")} onClick={() => wrapSelection("[", "](https://example.com)", t("リンク文字"))}>{t("リンク")}</button>
        <button className={toolBtn} title={t("画像を挿入")} onClick={() => insertBlock("![alt](https://example.com/image.png)")}>{t("画像")}</button>
        <button className={toolBtn} title={t("引用")} onClick={() => prefixLines("> ")}>{t("引用")}</button>
        <button className={toolBtn} title={t("箇条書きリスト")} onClick={() => prefixLines("- ")}>{t("リスト")}</button>
        <button className={toolBtn} title={t("番号リスト")} onClick={() => prefixLines((n) => `${n + 1}. `)}>{t("番号")}</button>
        <button className={toolBtn} title={t("タスクリスト")} onClick={() => prefixLines("- [ ] ")}>{t("タスク")}</button>
        <button className={toolBtn} title={t("コードブロック")} onClick={() => insertBlock("```\ncode\n```\n")}>{t("コード")}</button>
        <button className={toolBtn} title={t("水平線")} onClick={() => insertBlock("\n---\n")}>{t("水平線")}</button>
        <button className={`${toolBtn} ${tableOpen ? "bg-sky-600" : ""}`} title={t("表を挿入")} onClick={() => setTableOpen((v) => !v)}>{t("表")}</button>
        <span className="mx-0.5 h-5 w-px bg-white/15" />
        <button className={`${toolBtn} ${searchOpen ? "bg-sky-600" : ""}`} onClick={() => setSearchOpen((v) => !v)}>{t("検索・置換")}</button>
        <button className={`${toolBtn} ${tocOpen ? "bg-sky-600" : ""}`} onClick={() => setTocOpen((v) => !v)}>{t("目次")}</button>
        <button className={`${toolBtn} ${cheatOpen ? "bg-sky-600" : ""}`} onClick={() => setCheatOpen((v) => !v)}>{t("記法ヘルプ")}</button>
        <span className="ml-auto hidden items-center gap-1 md:flex">
          <button className={tabBtn(view === "split")} onClick={() => setView("split")}>{t("分割")}</button>
          <button className={tabBtn(view === "edit")} onClick={() => setView("edit")}>{t("編集のみ")}</button>
          <button className={tabBtn(view === "preview")} onClick={() => setView("preview")}>{t("プレビューのみ")}</button>
        </span>
      </div>

      {/* table helper */}
      {tableOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-slate-100 dark:bg-slate-900/60 px-3 py-2 text-xs">
          <span className="text-slate-600 dark:text-slate-300">{t("表の挿入")}</span>
          <label className="flex items-center gap-1">
            {t("行数")}
            <input
              type="number"
              min={1}
              max={10}
              value={tableRows}
              onChange={(e) => setTableRows(Number(e.target.value))}
              className="w-14 rounded-lg bg-white/10 px-2 py-1 outline-none"
            />
          </label>
          <label className="flex items-center gap-1">
            {t("列数")}
            <input
              type="number"
              min={1}
              max={8}
              value={tableCols}
              onChange={(e) => setTableCols(Number(e.target.value))}
              className="w-14 rounded-lg bg-white/10 px-2 py-1 outline-none"
            />
          </label>
          <button onClick={insertTable} className="rounded-lg bg-sky-600 px-3 py-1 font-medium text-white hover:bg-sky-500">
            {t("挿入する")}
          </button>
          <button onClick={() => setTableOpen(false)} className={toolBtn}>{t("キャンセル")}</button>
        </div>
      )}

      {/* search & replace */}
      {searchOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-slate-100 dark:bg-slate-900/60 px-3 py-2 text-xs">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("検索する文字")}
            className="w-36 rounded-lg bg-white/10 px-2 py-1 outline-none placeholder:text-slate-500"
          />
          <span className="text-slate-500 dark:text-slate-400">{t("{count}件ヒット", { count: matchCount })}</span>
          <button onClick={findNext} disabled={!query} className={toolBtn}>{t("次を検索")}</button>
          <input
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder={t("置換後の文字")}
            className="w-36 rounded-lg bg-white/10 px-2 py-1 outline-none placeholder:text-slate-500"
          />
          <button onClick={replaceOne} disabled={!query} className={toolBtn}>{t("置換")}</button>
          <button onClick={replaceAll} disabled={!query} className={toolBtn}>{t("すべて置換")}</button>
          <button onClick={() => setSearchOpen(false)} className={toolBtn}>{t("閉じる")}</button>
        </div>
      )}

      {/* cheat sheet */}
      {cheatOpen && (
        <div className="grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto border-b border-white/10 bg-slate-100 dark:bg-slate-900/60 px-3 py-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
          {CHEAT.map((c, i) => (
            <div key={c.label} className="rounded-xl bg-white/5 px-2.5 py-1.5">
              <div className="mb-0.5 font-semibold text-sky-300">{[t("見出し"), t("太字・斜体"), t("リンク・画像"), t("引用"), t("リスト"), t("コード"), t("表"), t("水平線")][i]}</div>
              <code className="whitespace-pre-wrap break-all font-mono text-[11px] text-slate-600 dark:text-slate-300">{c.sample}</code>
            </div>
          ))}
        </div>
      )}

      {/* mobile view tabs */}
      <div className="flex items-center gap-1.5 border-b border-white/10 bg-slate-900/40 px-2 py-1.5 md:hidden">
        <button className={tabBtn(mobileTab === "edit")} onClick={() => setMobileTab("edit")}>{t("編集")}</button>
        <button className={tabBtn(mobileTab === "preview")} onClick={() => setMobileTab("preview")}>{t("プレビュー")}</button>
        <button className={tabBtn(mobileTab === "toc")} onClick={() => setMobileTab("toc")}>{t("目次")}</button>
        <span className="ml-auto flex gap-1.5">
          <button onClick={() => fileRef.current?.click()} className={toolBtn}>{t("開く")}</button>
          <button onClick={() => download(doc, `${active?.name ?? "document"}.md`, "text/markdown")} className={toolBtn}>{t(".mdで保存")}</button>
          <button onClick={() => active && setShareContent({ title: active.name, text: doc, fileName: `${active.name}.md` })} className={toolBtn}>{t("共有")}</button>
          <button onClick={exportAllDocs} className={toolBtn}>{t("全て書き出し")}</button>
          <button onClick={copyHtml} className={toolBtn}>{t("HTMLをコピー")}</button>
        </span>
      </div>

      {/* main panes */}
      <div className="flex min-h-0 flex-1">
        {/* TOC sidebar */}
        <aside
          className={`${mobileTab === "toc" ? "flex" : "hidden"} ${
            tocOpen ? "md:flex" : "md:hidden"
          } w-full shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-white/10 bg-slate-100 dark:bg-slate-900/50 p-2 md:w-52`}
        >
          <div className="px-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t("目次（見出し一覧）")}
          </div>
          {headings.length === 0 && <p className="px-1 text-xs text-slate-500">{t("見出しがありません")}</p>}
          {headings.map((h, idx) => (
            <button
              key={idx}
              onClick={() => jumpToHeading(h, idx)}
              className="truncate rounded-lg px-2 py-1 text-left text-xs text-slate-600 dark:text-slate-300 hover:bg-white/10"
              style={{ paddingLeft: `${(h.level - 1) * 12 + 8}px` }}
            >
              {h.text}
            </button>
          ))}
        </aside>

        {/* editor */}
        <div
          className={`${mobileTab === "edit" ? "flex" : "hidden"} ${
            editorHidden ? "md:hidden" : "md:flex"
          } min-h-0 flex-1 flex-col border-white/10 md:border-r`}
        >
          <textarea
            ref={editorRef}
            value={doc}
            onChange={(e) => update(e.target.value)}
            onSelect={(e) => {
              const pos = e.currentTarget.selectionStart;
              const before = doc.slice(0, pos).split("\n");
              setCursor({ line: before.length, col: before[before.length - 1].length + 1 });
            }}
            onScroll={handleEditorScroll}
            spellCheck={false}
            placeholder={t("ここにマークダウンを書きます")}
            style={{ fontSize: `${fontSize}px` }}
            className="min-h-40 flex-1 resize-none bg-slate-100 dark:bg-slate-900/60 p-3 font-mono leading-relaxed outline-none placeholder:text-slate-600"
          />
        </div>

        {/* preview */}
        <div
          ref={previewRef}
          onScroll={handlePreviewScroll}
          className={`${mobileTab === "preview" ? "block" : "hidden"} ${
            previewHidden ? "md:hidden" : "md:block"
          } min-h-0 flex-1 overflow-y-auto p-4`}
        >
          <div className="mx-auto max-w-none space-y-3" style={{ fontSize: `${fontSize}px` }}>{rendered}</div>
        </div>
      </div>

      {/* status bar */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/10 bg-slate-100 dark:bg-slate-900/70 px-3 py-1.5 text-[11px] text-slate-500 dark:text-slate-400">
        <span>
          {charCount} {t("文字")}
        </span>
        <span>
          {wordCount} {t("単語")}
        </span>
        <span>
          {lineCount} {t("行")}
        </span>
        <span>
          {t("カーソル")} {cursor.line}:{cursor.col}
        </span>
        <label className="flex cursor-pointer items-center gap-1">
          <input
            type="checkbox"
            checked={syncScroll}
            onChange={(e) => setSyncScroll(e.target.checked)}
            className="accent-sky-500"
          />
          {t("スクロール同期")}
        </label>
        <span className="flex items-center gap-1">
          {t("文字サイズ")}
          {([12, 14, 17] as const).map((s, ix) => (
            <button
              key={s}
              onClick={() => setFontSize(s)}
              className={`rounded-full px-2 py-0.5 ${fontSize === s ? "bg-sky-600 text-white" : "bg-white/10 hover:bg-white/20"}`}
            >
              {[t("小"), t("標準"), t("大")][ix]}
            </button>
          ))}
        </span>
        <span className="ml-auto flex items-center gap-2">
          {notice && <span className="text-emerald-400">{notice}</span>}
          <span>
            {saveState === "saved" ? `${t("自動保存済み")} ${savedAt}` : t("編集中…")}
          </span>
        </span>
      </div>
      {shareContent && (
        <ShareSheet content={shareContent} onClose={() => setShareContent(null)} />
      )}
    </div>
  );
}
