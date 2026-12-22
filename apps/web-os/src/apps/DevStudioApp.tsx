import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { LucideGlyph } from "../components/AppIcon";
import { usePhoneLayout } from "../lib/phoneLayout";
import {
  loadProjects,
  newProjectId,
  saveProjects,
  useDevProjects,
  type DevFile,
  type DevProject,
} from "../lib/devProjects";
import { composeProjectHtml } from "../lib/devCompose";
import {
  buildShareUrl,
  clearShareHash,
  downloadWosApp,
  hashHasSharePayload,
  importWosApp,
  parseWosApp,
  payloadFromHash,
  type WosAppPayload,
} from "../lib/devShare";
import { useWebosBridgeHost } from "../lib/webosHost";

import { t as tr } from "../lib/i18n";
import "./i18n/DevStudioApp";
import { I18nText } from "../components/I18nText";
/**
 * Dev Studio — build real Web OS apps from inside Web OS.
 *
 * A project is a set of HTML/CSS/JS files stored on the device.
 * The editor offers multi-file editing with syntax highlighting,
 * a live sandboxed preview with a console panel, templates,
 * JSON export/import, and — the point of the studio — a project
 * can be REGISTERED as an app: it then appears on the desktop,
 * Start menu and phone home under `userapp:<id>` and launches
 * like any built-in app (see UserAppRunner). Projects persist in
 * localStorage, so registered apps survive reloads.
 */

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

interface Template {
  key: string;
  label: string;
  make: () => DevFile[];
}

const TEMPLATES: Template[] = [
  {
    key: "blank",
    label: tr("空のプロジェクト"),
    make: () => [
      {
        name: "index.html",
        content: tr("<!doctype html>\n<html lang=\"ja\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>マイアプリ</title>\n<link rel=\"stylesheet\" href=\"style.css\">\n</head>\n<body>\n  <h1>Hello, Web OS!</h1>\n  <p>左のファイルを選んで編集すると、プレビューが自動で更新されます。</p>\n  <button id=\"btn\">クリック</button>\n  <script src=\"script.js\"></script>\n</body>\n</html>\n"),
      },
      {
        name: "style.css",
        content: `body {
  font-family: sans-serif;
  margin: 0;
  padding: 24px;
  background: #0f172a;
  color: #f1f5f9;
}
button {
  padding: 8px 16px;
  border: 0;
  border-radius: 8px;
  background: #0284c7;
  color: #fff;
  font-size: 14px;
  cursor: pointer;
}
`,
      },
      {
        name: "script.js",
        content: tr("document.getElementById(\"btn\").addEventListener(\"click\", () => {\n  console.log(\"ボタンが押されました\");\n  alert(\"こんにちは！\");\n});\n"),
      },
    ],
  },
  {
    key: "counter",
    label: tr("カウンター"),
    make: () => [
      {
        name: "index.html",
        content: tr("<!doctype html>\n<html lang=\"ja\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>カウンター</title>\n<link rel=\"stylesheet\" href=\"style.css\">\n</head>\n<body>\n  <main>\n    <div id=\"num\">0</div>\n    <div class=\"row\">\n      <button id=\"minus\">−</button>\n      <button id=\"reset\">リセット</button>\n      <button id=\"plus\">＋</button>\n    </div>\n  </main>\n  <script src=\"script.js\"></script>\n</body>\n</html>\n"),
      },
      {
        name: "style.css",
        content: `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #1e293b, #0f172a);
  color: #fff;
  font-family: sans-serif;
}
#num {
  font-size: 96px;
  font-weight: 800;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.row { display: flex; gap: 12px; justify-content: center; margin-top: 16px; }
button {
  font-size: 20px;
  padding: 10px 22px;
  border: 0;
  border-radius: 999px;
  background: #334155;
  color: #fff;
  cursor: pointer;
}
button:active { transform: scale(0.95); }
#plus { background: #0284c7; }
`,
      },
      {
        name: "script.js",
        content: `let n = 0;
const num = document.getElementById("num");
function render() { num.textContent = String(n); }
document.getElementById("plus").addEventListener("click", () => { n++; render(); });
document.getElementById("minus").addEventListener("click", () => { n--; render(); });
document.getElementById("reset").addEventListener("click", () => { n = 0; render(); });
render();
`,
      },
    ],
  },
  {
    key: "drawing",
    label: tr("お絵かき"),
    make: () => [
      {
        name: "index.html",
        content: tr("<!doctype html>\n<html lang=\"ja\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>お絵かき</title>\n<link rel=\"stylesheet\" href=\"style.css\">\n</head>\n<body>\n  <div class=\"bar\">\n    <button data-color=\"#111827\" style=\"background:#111827\"></button>\n    <button data-color=\"#dc2626\" style=\"background:#dc2626\"></button>\n    <button data-color=\"#2563eb\" style=\"background:#2563eb\"></button>\n    <button data-color=\"#16a34a\" style=\"background:#16a34a\"></button>\n    <button data-color=\"#f59e0b\" style=\"background:#f59e0b\"></button>\n    <button id=\"clear\">消す</button>\n  </div>\n  <canvas id=\"cv\"></canvas>\n  <script src=\"script.js\"></script>\n</body>\n</html>\n"),
      },
      {
        name: "style.css",
        content: `html, body { margin: 0; height: 100%; background: #f8fafc; font-family: sans-serif; }
.bar { display: flex; gap: 8px; padding: 10px; align-items: center; }
.bar button {
  width: 32px; height: 32px; border-radius: 999px; border: 2px solid #fff;
  box-shadow: 0 1px 4px rgba(0,0,0,.3); cursor: pointer;
}
#clear {
  width: auto; height: auto; border-radius: 8px; background: #e2e8f0;
  padding: 6px 12px; font-size: 13px; color: #0f172a;
}
canvas { display: block; background: #fff; touch-action: none; }
`,
      },
      {
        name: "script.js",
        content: `const cv = document.getElementById("cv");
const ctx = cv.getContext("2d");
let color = "#111827";
let drawing = false;
function fit() {
  const keep = cv.toDataURL();
  cv.width = window.innerWidth;
  cv.height = window.innerHeight - 52;
  const img = new Image();
  img.onload = () => ctx.drawImage(img, 0, 0);
  img.src = keep;
  ctx.lineWidth = 4; ctx.lineCap = "round"; ctx.strokeStyle = color;
}
window.addEventListener("resize", fit);
document.querySelectorAll("[data-color]").forEach((b) => {
  b.addEventListener("click", () => { color = b.dataset.color; ctx.strokeStyle = color; });
});
document.getElementById("clear").addEventListener("click", () => {
  ctx.clearRect(0, 0, cv.width, cv.height);
});
function pos(e) {
  const r = cv.getBoundingClientRect();
  const t = e.touches ? e.touches[0] : e;
  return { x: t.clientX - r.left, y: t.clientY - r.top };
}
cv.addEventListener("pointerdown", (e) => {
  drawing = true;
  const p = pos(e);
  ctx.beginPath(); ctx.moveTo(p.x, p.y);
});
cv.addEventListener("pointermove", (e) => {
  if (!drawing) return;
  const p = pos(e);
  ctx.lineTo(p.x, p.y); ctx.stroke();
});
window.addEventListener("pointerup", () => { drawing = false; });
fit();
`,
      },
    ],
  },
  {
    key: "todo",
    label: tr("ToDoリスト"),
    make: () => [
      {
        name: "index.html",
        content: tr("<!doctype html>\n<html lang=\"ja\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>ToDo</title>\n<link rel=\"stylesheet\" href=\"style.css\">\n</head>\n<body>\n  <main>\n    <h1>ToDo</h1>\n    <form id=\"form\">\n      <input id=\"input\" placeholder=\"やることを入力\" autocomplete=\"off\">\n      <button>追加</button>\n    </form>\n    <ul id=\"list\"></ul>\n  </main>\n  <script src=\"script.js\"></script>\n</body>\n</html>\n"),
      },
      {
        name: "style.css",
        content: `body {
  margin: 0; background: #f1f5f9; color: #0f172a;
  font-family: sans-serif; padding: 20px;
}
main { max-width: 480px; margin: 0 auto; }
form { display: flex; gap: 8px; }
input {
  flex: 1; padding: 10px; font-size: 15px;
  border: 1px solid #cbd5e1; border-radius: 8px;
}
form button {
  padding: 10px 16px; border: 0; border-radius: 8px;
  background: #0284c7; color: #fff; font-size: 14px; cursor: pointer;
}
ul { list-style: none; padding: 0; }
li {
  display: flex; align-items: center; gap: 8px;
  background: #fff; border-radius: 8px; padding: 10px 12px; margin-top: 8px;
  box-shadow: 0 1px 2px rgba(0,0,0,.06);
}
li.done span { text-decoration: line-through; color: #94a3b8; }
li span { flex: 1; }
li button { border: 0; background: #fee2e2; color: #b91c1c; border-radius: 6px; padding: 4px 8px; cursor: pointer; }
`,
      },
      {
        name: "script.js",
        content: tr("const form = document.getElementById(\"form\");\nconst input = document.getElementById(\"input\");\nconst list = document.getElementById(\"list\");\nform.addEventListener(\"submit\", (e) => {\n  e.preventDefault();\n  const text = input.value.trim();\n  if (!text) return;\n  const li = document.createElement(\"li\");\n  const check = document.createElement(\"input\");\n  check.type = \"checkbox\";\n  check.addEventListener(\"change\", () => li.classList.toggle(\"done\", check.checked));\n  const span = document.createElement(\"span\");\n  span.textContent = text;\n  const del = document.createElement(\"button\");\n  del.textContent = \"削除\";\n  del.addEventListener(\"click\", () => li.remove());\n  li.append(check, span, del);\n  list.appendChild(li);\n  input.value = \"\";\n  input.focus();\n});\n"),
      },
    ],
  },
];

const APP_ICON_CHOICES = ["🧩", "🎮", "🧮", "🎨", "📝", "⏰", "🌦️", "🎵", "📷", "🧸", "🚀", "🍔", "🐱", "📚", "💡", "🏃"];

/* ------------------------------------------------------------------ */
/* Syntax highlighting (small tokenizers, no dependencies)             */
/* ------------------------------------------------------------------ */

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const C = {
  kw: "#ff7b72",
  str: "#a5d6ff",
  com: "#8b949e",
  num: "#79c0ff",
  tag: "#7ee787",
  attr: "#79c0ff",
  prop: "#79c0ff",
  fn: "#d2a8ff",
};

function span(color: string, text: string): string {
  return `<span style="color:${color}">${esc(text)}</span>`;
}

function highlightJs(src: string): string {
  const re =
    /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\b(const|let|var|function|return|if|else|for|while|do|new|class|extends|import|from|export|default|typeof|instanceof|in|of|try|catch|finally|throw|switch|case|break|continue|async|await|yield|this|null|undefined|true|false|void|delete)\b|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)(?=\s*\()/g;
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    out += esc(src.slice(last, m.index));
    if (m[1]) out += span(C.com, m[1]);
    else if (m[2]) out += span(C.str, m[2]);
    else if (m[3]) out += span(C.kw, m[3]);
    else if (m[4]) out += span(C.num, m[4]);
    else if (m[5]) out += span(C.fn, m[5]);
    last = m.index + m[0].length;
  }
  out += esc(src.slice(last));
  return out;
}

function highlightCss(src: string): string {
  const re =
    /(\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|([A-Za-z-]+)(\s*:)|(\b\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|ms|s|fr|deg)?\b)|(#[0-9a-fA-F]{3,8}\b)/g;
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    out += esc(src.slice(last, m.index));
    if (m[1]) out += span(C.com, m[1]);
    else if (m[2]) out += span(C.str, m[2]);
    else if (m[3]) out += span(C.prop, m[3]) + esc(m[4] ?? "");
    else if (m[5]) out += span(C.num, m[5]);
    else if (m[6]) out += span(C.str, m[6]);
    last = m.index + m[0].length;
  }
  out += esc(src.slice(last));
  return out;
}

function highlightHtml(src: string): string {
  const re =
    /(<!--[\s\S]*?-->)|(<\/?[A-Za-z][^>\s]*)|([A-Za-z-]+)(=)("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\/?>)/g;
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    out += esc(src.slice(last, m.index));
    if (m[1]) out += span(C.com, m[1]);
    else if (m[2]) out += span(C.tag, m[2]);
    else if (m[3]) out += span(C.attr, m[3]) + esc(m[4] ?? "") + span(C.str, m[5] ?? "");
    else if (m[6]) out += span(C.tag, m[6]);
    last = m.index + m[0].length;
  }
  out += esc(src.slice(last));
  return out;
}

function highlight(src: string, filename: string): string {
  const low = filename.toLowerCase();
  try {
    if (low.endsWith(".js")) return highlightJs(src);
    if (low.endsWith(".css")) return highlightCss(src);
    if (low.endsWith(".html") || low.endsWith(".htm")) return highlightHtml(src);
  } catch {
    /* fall through to plain */
  }
  return esc(src);
}

/* ------------------------------------------------------------------ */
/* Editor (textarea over a highlighted <pre>, scroll-synced)           */
/* ------------------------------------------------------------------ */

function CodeArea({
  value,
  filename,
  onChange,
  wrap = false,
  fontSize = 13,
  jump = null,
  onCursor,
}: {
  value: string;
  filename: string;
  onChange: (v: string) => void;
  wrap?: boolean;
  fontSize?: number;
  jump?: { line: number; nonce: number } | null;
  onCursor?: (line: number, col: number, selLen: number) => void;
}) {
  const taRef = useRef<HTMLTextAreaElement | null>(null);
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutRef = useRef<HTMLDivElement | null>(null);
  // Jump to a 1-based line (from project search results): select the
  // line, focus the editor and scroll it into view.
  useEffect(() => {
    if (!jump) return;
    const ta = taRef.current;
    if (!ta) return;
    const lines = value.split("\n");
    const idx = Math.min(Math.max(jump.line, 1), lines.length) - 1;
    let start = 0;
    for (let i = 0; i < idx; i++) start += lines[i].length + 1;
    const end = start + lines[idx].length;
    ta.focus();
    ta.setSelectionRange(start, end);
    ta.scrollTop = Math.max(0, (idx - 3) * fontSize * 1.55);
    onCursor?.(idx + 1, 1, end - start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump?.nonce]);
  const reportCursor = useCallback(() => {
    const ta = taRef.current;
    if (!ta || !onCursor) return;
    const pos = ta.selectionStart;
    const before = ta.value.slice(0, pos);
    const line = before.split("\n").length;
    const col = pos - before.lastIndexOf("\n");
    onCursor(line, col, Math.abs(ta.selectionEnd - ta.selectionStart));
  }, [onCursor]);
  const html = useMemo(() => highlight(value, filename) + "\n", [value, filename]);
  const lineCount = useMemo(() => value.split("\n").length, [value]);
  const gutterW = Math.max(34, String(lineCount).length * 9 + 14);
  const sync = () => {
    const ta = taRef.current;
    const pre = preRef.current;
    if (ta && pre) {
      pre.scrollTop = ta.scrollTop;
      pre.scrollLeft = ta.scrollLeft;
    }
    if (ta && gutRef.current) {
      gutRef.current.style.transform = `translateY(${-ta.scrollTop}px)`;
    }
  };
  return (
    <div
      className="relative h-full overflow-hidden bg-[#0d1117] font-mono leading-[1.55]"
      style={{ fontSize }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 z-10 overflow-hidden border-r border-white/10 bg-[#0d1117]"
        style={{ width: gutterW }}
      >
        <div ref={gutRef} className="px-1.5 py-3 text-right text-slate-600 select-none">
          {Array.from({ length: lineCount }, (_, i) => (
            <div key={i}>{i + 1}</div>
          ))}
        </div>
      </div>
      <pre
        ref={preRef}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden p-3 ${wrap ? "whitespace-pre-wrap break-all" : "whitespace-pre"} text-slate-200`}
        style={{ paddingLeft: gutterW + 12 }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <textarea
        ref={taRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onScroll={sync}
        onSelect={reportCursor}
        onClick={reportCursor}
        onKeyUp={reportCursor}
        onKeyDown={(e) => {
          if (e.key === "Tab") {
            e.preventDefault();
            const ta = e.currentTarget;
            const { selectionStart: s, selectionEnd: en, value: v } = ta;
            const next = v.slice(0, s) + "  " + v.slice(en);
            onChange(next);
            requestAnimationFrame(() => {
              ta.selectionStart = ta.selectionEnd = s + 2;
            });
          }
        }}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        style={{ paddingLeft: gutterW + 12 }}
        className={`absolute inset-0 resize-none overflow-auto p-3 ${wrap ? "whitespace-pre-wrap break-all" : "whitespace-pre"} bg-transparent text-transparent caret-slate-900 dark:caret-white outline-none selection:bg-sky-500/30`}
        aria-label={tr("{filename} のコード", { "filename": filename })}
      />
    </div>
  );
}

/** Very small indent-based beautifier for JS/CSS/HTML files. */
function beautifyCode(src: string, filename: string): string {
  const low = filename.toLowerCase();
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  let depth = 0;
  const out: string[] = [];
  const isHtml = low.endsWith(".html") || low.endsWith(".htm");
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { out.push(""); continue; }
    const closeFirst = isHtml
      ? /^<\//.test(line)
      : /^[}\])]/.test(line);
    if (closeFirst) depth = Math.max(0, depth - 1);
    out.push("  ".repeat(depth) + line);
    if (isHtml) {
      const opensBlock =
        /^<(?!\/|!|\?)/.test(line) &&
        !line.includes("</") &&
        !/\/>$/.test(line) &&
        !/<(meta|link|input|br|hr|img)\b/.test(line);
      if (opensBlock) depth++;
    } else {
      const opens = (line.match(/[{(\[]/g) ?? []).length;
      const closes = (line.match(/[})\]]/g) ?? []).length;
      depth = Math.max(0, depth + opens - closes + (closeFirst ? 1 : 0));
    }
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").replace(/\s+$/, "") + "\n";
}

const DEV_UI_KEY = "webos.devstudio.ui.v1";
interface DevUiPrefs { wrap?: boolean; fontSize?: number; preview?: string }
function loadDevUi(): DevUiPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(DEV_UI_KEY) ?? "{}") as unknown;
    return raw && typeof raw === "object" ? (raw as DevUiPrefs) : {};
  } catch { return {}; }
}

const SNIPPETS: { label: string; ext: string; code: string }[] = [
  { label: "console.log", ext: ".js", code: 'console.log("debug:", );\n' },
  { label: "addEventListener", ext: ".js", code: 'document.getElementById("btn").addEventListener("click", () => {\n  \n});\n' },
  { label: "fetch", ext: ".js", code: 'fetch("https://example.com/data.json")\n  .then((r) => r.json())\n  .then((data) => console.log(data))\n  .catch((e) => console.error(e));\n' },
  { label: "localStorage", ext: ".js", code: 'const saved = JSON.parse(localStorage.getItem("key") || "null");\nlocalStorage.setItem("key", JSON.stringify(saved));\n' },
  { label: "webos API", ext: ".js", code: 'webos.getUser().then((name) => webos.toast(name));\n' },
  { label: "setInterval", ext: ".js", code: "const timer = setInterval(() => {\n  \n}, 1000);\n" },
  { label: tr("flex中央寄せ"), ext: ".css", code: ".center {\n  display: flex;\n  align-items: center;\n  justify-content: center;\n}\n" },
  { label: tr("ボタンの基本形"), ext: ".css", code: "button {\n  padding: 8px 16px;\n  border: 0;\n  border-radius: 999px;\n  background: #0284c7;\n  color: #fff;\n  cursor: pointer;\n}\n" },
  { label: tr("入力フォーム"), ext: ".html", code: '<form id="form">\n  <input id="input" placeholder="">\n  <button>送信</button>\n</form>\n' },
];

/* ------------------------------------------------------------------ */
/* Studio                                                              */
/* ------------------------------------------------------------------ */

interface ConsoleLine {
  level: string;
  text: string;
  at: number;
}

let seedDone = false;

export default function DevStudioApp() {
  const phone = usePhoneLayout();
  const projects = useDevProjects();
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [activeFile, setActiveFile] = useState<string>("index.html");
  const [panel, setPanel] = useState<"edit" | "preview" | "console">("edit");
  const [consoleLines, setConsoleLines] = useState<ConsoleLine[]>([]);
  const [previewTick, setPreviewTick] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [ui, setUi] = useState<DevUiPrefs>(() => loadDevUi());
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [projQuery, setProjQuery] = useState("");
  const [consoleFilter, setConsoleFilter] = useState<string>("all");
  const [consoleQuery, setConsoleQuery] = useState("");
  const [showTools, setShowTools] = useState(false);
  const [showApi, setShowApi] = useState(false);
  const [jump, setJump] = useState<{ file: string; line: number; nonce: number } | null>(null);
  const [cursor, setCursor] = useState<{ line: number; col: number; sel: number }>({ line: 1, col: 1, sel: 0 });
  const [projSort, setProjSort] = useState<"recent" | "name">("recent");
  const onCursor = useCallback((line: number, col: number, sel: number) => {
    setCursor((prev) => (prev.line === line && prev.col === col && prev.sel === sel ? prev : { line, col, sel }));
  }, []);
  const undoRef = useRef<Map<string, string[]>>(new Map());
  const redoRef = useRef<Map<string, string[]>>(new Map());
  const lastSnapRef = useRef<Map<string, number>>(new Map());

  const saveUi = useCallback((next: DevUiPrefs) => {
    setUi(next);
    try { localStorage.setItem(DEV_UI_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  }, []);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  // Edits are buffered locally and flushed to storage debounced,
  // so typing never janks on localStorage writes.
  const [draft, setDraft] = useState<DevProject | null>(null);
  const flushTimer = useRef<number | null>(null);

  // First run: seed a sample project so the studio is never a
  // blank void.
  useEffect(() => {
    if (seedDone) return;
    seedDone = true;
    if (loadProjects().length === 0) {
      const t = TEMPLATES[1];
      const p: DevProject = {
        id: newProjectId(),
        name: tr("カウンター（サンプル）"),
        icon: "🧮",
        files: t.make(),
        installed: false,
        updatedAt: Date.now(),
      };
      saveProjects([p]);
      setCurrentId(p.id);
    }
  }, []);

  const stored = useMemo(
    () => projects.find((p) => p.id === currentId) ?? projects[0] ?? null,
    [projects, currentId],
  );
  const project = draft && stored && draft.id === stored.id ? draft : stored;

  // OS API bridge host for the preview iframe: preview apps can
  // call window.webos exactly like installed apps (same per-project
  // data namespace, see lib/webosHost.ts).
  useWebosBridgeHost(iframeRef, project);

  useEffect(() => {
    if (stored && currentId !== stored.id) setCurrentId(stored.id);
  }, [stored, currentId]);

  useEffect(() => {
    if (project && !project.files.some((f) => f.name === activeFile)) {
      setActiveFile(project.files[0]?.name ?? "index.html");
    }
  }, [project, activeFile]);

  const applyDraft = useCallback(
    (next: DevProject) => {
      setDraft(next);
      if (flushTimer.current != null) window.clearTimeout(flushTimer.current);
      flushTimer.current = window.setTimeout(() => {
        const all = loadProjects().map((p) => (p.id === next.id ? next : p));
        saveProjects(all);
        setDraft((d) => (d && d.id === next.id ? null : d));
      }, 500);
    },
    [],
  );

  const mutateStored = useCallback(
    (fn: (p: DevProject) => DevProject) => {
      if (!stored) return;
      const next = fn(stored);
      saveProjects(loadProjects().map((p) => (p.id === next.id ? next : p)));
      if (draft && draft.id === next.id) setDraft(next);
    },
    [stored, draft],
  );

  const setFileContent = useCallback(
    (name: string, content: string) => {
      if (!project) return;
      const key = `${project.id}:${name}`;
      const now = Date.now();
      if (now - (lastSnapRef.current.get(key) ?? 0) > 1200) {
        const cur = project.files.find((f) => f.name === name)?.content ?? "";
        const stack = undoRef.current.get(key) ?? [];
        if (stack[stack.length - 1] !== cur) {
          undoRef.current.set(key, [...stack, cur].slice(-50));
        }
        redoRef.current.set(key, []);
        lastSnapRef.current.set(key, now);
      }
      applyDraft({
        ...project,
        updatedAt: Date.now(),
        files: project.files.map((f) => (f.name === name ? { ...f, content } : f)),
      });
    },
    [project, applyDraft],
  );

  const createProject = useCallback((templateKey: string) => {
    const t = TEMPLATES.find((x) => x.key === templateKey) ?? TEMPLATES[0];
    const p: DevProject = {
      id: newProjectId(),
      name: templateKey === "blank" ? tr("新しいアプリ") : tr("{t.label}のアプリ", { "t.label": t.label }),
      icon: "🧩",
      files: t.make(),
      installed: false,
      updatedAt: Date.now(),
    };
    saveProjects([p, ...loadProjects()]);
    setCurrentId(p.id);
    setActiveFile("index.html");
    setDraft(null);
  }, []);

  const deleteProject = useCallback(
    (id: string) => {
      saveProjects(loadProjects().filter((p) => p.id !== id));
      if (currentId === id) {
        setCurrentId(null);
        setDraft(null);
      }
      setConfirmDelete(null);
    },
    [currentId],
  );

  const addFile = useCallback(() => {
    if (!project) return;
    const base = "new";
    let name = `${base}.js`;
    let i = 2;
    while (project.files.some((f) => f.name === name)) name = `${base}${i++}.js`;
    applyDraft({
      ...project,
      updatedAt: Date.now(),
      files: [...project.files, { name, content: "" }],
    });
    setActiveFile(name);
  }, [project, applyDraft]);

  const renameFile = useCallback(
    (oldName: string, newName: string) => {
      if (!project) return;
      const name = newName.trim();
      if (!/^[A-Za-z0-9._-]+$/.test(name)) {
        setNotice(tr("ファイル名は英数字と . _ - だけ使えます"));
        return;
      }
      if (project.files.some((f) => f.name === name && name !== oldName)) {
        setNotice(tr("同じ名前のファイルがあります"));
        return;
      }
      applyDraft({
        ...project,
        updatedAt: Date.now(),
        files: project.files.map((f) => (f.name === oldName ? { ...f, name } : f)),
      });
      setActiveFile(name);
    },
    [project, applyDraft],
  );

  const deleteFile = useCallback(
    (name: string) => {
      if (!project || project.files.length <= 1) return;
      applyDraft({
        ...project,
        updatedAt: Date.now(),
        files: project.files.filter((f) => f.name !== name),
      });
    },
    [project, applyDraft],
  );

  const undoEdit = useCallback(() => {
    if (!project) return;
    const file = project.files.find((f) => f.name === activeFile) ?? project.files[0];
    if (!file) return;
    const key = `${project.id}:${file.name}`;
    const stack = undoRef.current.get(key) ?? [];
    if (stack.length === 0) { setNotice(tr("これ以上戻れません")); return; }
    const prev = stack[stack.length - 1];
    undoRef.current.set(key, stack.slice(0, -1));
    const redo = redoRef.current.get(key) ?? [];
    redoRef.current.set(key, [...redo, file.content].slice(-50));
    lastSnapRef.current.set(key, Date.now());
    applyDraft({
      ...project,
      updatedAt: Date.now(),
      files: project.files.map((f) => (f.name === file.name ? { ...f, content: prev } : f)),
    });
  }, [project, activeFile, applyDraft]);

  const redoEdit = useCallback(() => {
    if (!project) return;
    const file = project.files.find((f) => f.name === activeFile) ?? project.files[0];
    if (!file) return;
    const key = `${project.id}:${file.name}`;
    const stack = redoRef.current.get(key) ?? [];
    if (stack.length === 0) { setNotice(tr("これ以上進めません")); return; }
    const next = stack[stack.length - 1];
    redoRef.current.set(key, stack.slice(0, -1));
    const undo = undoRef.current.get(key) ?? [];
    undoRef.current.set(key, [...undo, file.content].slice(-50));
    lastSnapRef.current.set(key, Date.now());
    applyDraft({
      ...project,
      updatedAt: Date.now(),
      files: project.files.map((f) => (f.name === file.name ? { ...f, content: next } : f)),
    });
  }, [project, activeFile, applyDraft]);

  const duplicateFile = useCallback(
    (name: string) => {
      if (!project) return;
      const src = project.files.find((f) => f.name === name);
      if (!src) return;
      const dot = name.lastIndexOf(".");
      const stem = dot > 0 ? name.slice(0, dot) : name;
      const ext = dot > 0 ? name.slice(dot) : "";
      let cand = `${stem}-copy${ext}`;
      let i = 2;
      while (project.files.some((f) => f.name === cand)) cand = `${stem}-copy${i++}${ext}`;
      applyDraft({
        ...project,
        updatedAt: Date.now(),
        files: [...project.files, { name: cand, content: src.content }],
      });
      setActiveFile(cand);
    },
    [project, applyDraft],
  );

  const downloadFile = useCallback((f: DevFile) => {
    const blob = new Blob([f.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }, []);

  const duplicateProject = useCallback((sourceId?: string) => {
    const src = sourceId ? loadProjects().find((p) => p.id === sourceId) ?? project : project;
    if (!src) return;
    const copy: DevProject = {
      ...src,
      id: newProjectId(),
      name: tr("{project.name} のコピー", { "project.name": src.name }),
      files: src.files.map((f) => ({ ...f })),
      installed: false,
      updatedAt: Date.now(),
    };
    saveProjects([copy, ...loadProjects()]);
    setCurrentId(copy.id);
    setDraft(null);
    setNotice(tr("プロジェクトを複製しました"));
  }, [project]);

  const replaceAllInFile = useCallback(() => {
    const file = project?.files.find((f) => f.name === activeFile) ?? project?.files[0];
    if (!project || !file || !findText) return;
    const count = file.content.split(findText).length - 1;
    if (count === 0) { setNotice(tr("見つかりませんでした")); return; }
    setFileContent(file.name, file.content.split(findText).join(replaceText));
    setNotice(tr("{count}件を置換しました", { "count": count }));
  }, [project, activeFile, findText, replaceText, setFileContent]);

  // Preview document (debounced via draft flush rhythm: recompose
  // at most every 400ms while typing).
  const [previewDoc, setPreviewDoc] = useState("");
  useEffect(() => {
    if (!project) {
      setPreviewDoc("");
      return;
    }
    const t = window.setTimeout(() => {
      setPreviewDoc(composeProjectHtml(project, { consoleBridge: true }));
    }, 400);
    return () => window.clearTimeout(t);
  }, [project, previewTick]);

  // Console bridge listener.
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { __devstudioConsole?: boolean; level?: string; text?: string } | null;
      if (!d || d.__devstudioConsole !== true) return;
      if (iframeRef.current && e.source !== iframeRef.current.contentWindow) return;
      setConsoleLines((prev) =>
        [...prev, { level: d.level ?? "log", text: d.text ?? "", at: Date.now() }].slice(-200),
      );
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  const exportProject = useCallback(
    (p: DevProject) => {
      const blob = new Blob(
        [JSON.stringify({ kind: "webos-devstudio-project", version: 1, project: p }, null, 2)],
        { type: "application/json" },
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${p.name.replace(/[\\/:*?"<>|]/g, "_")}.webos-app.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    },
    [],
  );

  const importFromFile = useCallback((file: File) => {
    void file
      .text()
      .then((text) => {
        // Wave 8: a `.wosapp` file (lib/devShare payload) restores
        // as a new project; anything else falls through to the
        // legacy JSON import below. An almost-.wosapp file with a
        // broken payload is an error, never a silent no-op.
        const wos = parseWosApp(text, true);
        if (wos) {
          const restored = importWosApp(wos);
          setCurrentId(restored.id);
          setDraft(null);
          setNotice(tr("共有アプリを取り込みました"));
          return;
        }
        if (/"kind"\s*:\s*"webos-devstudio-app"/.test(text)) {
          setNotice(tr("アプリファイルの形式が正しくありません"));
          return;
        }
        const parsed = JSON.parse(text) as {
          kind?: string;
          project?: DevProject;
          projects?: DevProject[];
        };
        const incoming: DevProject[] = [];
        const take = (p: DevProject) => {
          if (
            p &&
            typeof p.name === "string" &&
            Array.isArray(p.files) &&
            p.files.every((f) => typeof f?.name === "string" && typeof f?.content === "string")
          ) {
            incoming.push({
              id: newProjectId(),
              name: p.name,
              icon: typeof p.icon === "string" && p.icon ? p.icon : "🧩",
              files: p.files,
              installed: false,
              updatedAt: Date.now(),
            });
          }
        };
        if (parsed.kind === "webos-devstudio-project" && parsed.project) take(parsed.project);
        else if (Array.isArray(parsed.projects)) parsed.projects.forEach(take);
        else if ((parsed as DevProject).files) take(parsed as DevProject);
        if (incoming.length === 0) {
          setNotice(tr("読み込めるプロジェクトが入っていませんでした"));
          return;
        }
        saveProjects([...incoming, ...loadProjects()]);
        setCurrentId(incoming[0].id);
        setDraft(null);
        setNotice(tr("{incoming.length}件のプロジェクトを読み込みました", { "incoming.length": incoming.length }));
      })
      .catch(() => setNotice(tr("ファイルの読み込みに失敗しました（JSON形式ではありません）")));
  }, []);

  // Share URL import (Wave 8, lib/devShare): a `#wosapp=` hash
  // carries a whole app. It is decoded ONCE on mount and only
  // restored after the user confirms — opening a link never
  // silently installs code. The hash is cleared either way.
  const [pendingShared, setPendingShared] = useState<WosAppPayload | null>(null);
  const [shareHashInvalid, setShareHashInvalid] = useState(false);
  useEffect(() => {
    if (!hashHasSharePayload(window.location.hash)) return;
    const payload = payloadFromHash(window.location.hash);
    clearShareHash();
    if (payload) setPendingShared(payload);
    else setShareHashInvalid(true);
  }, []);

  const confirmSharedImport = useCallback(() => {
    if (!pendingShared) return;
    const restored = importWosApp(pendingShared);
    setPendingShared(null);
    setCurrentId(restored.id);
    setDraft(null);
    setNotice(tr("共有アプリを取り込みました"));
  }, [pendingShared]);

  const copyShareUrl = useCallback(
    (p: DevProject) => {
      const result = buildShareUrl(p);
      if (!result.ok) {
        setNotice(
          result.reason === "too-large"
            ? tr("このアプリは大きすぎて共有URLに載せられません。ファイル書き出し（.wosapp）を使ってください")
            : tr("共有URLの作成に失敗しました"),
        );
        return;
      }
      void navigator.clipboard
        ?.writeText(result.url)
        .then(() => setNotice(tr("共有URLをコピーしました")))
        .catch(() => setNotice(tr("共有URLの作成に失敗しました")));
    },
    [],
  );

  if (!project) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-slate-100 dark:bg-slate-950 text-slate-700 dark:text-slate-200">
        <LucideGlyph name="wrench" size={36} />
        <p className="text-sm">{tr("プロジェクトがありません")}</p>
        <div className="flex flex-wrap justify-center gap-2">
          {TEMPLATES.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => createProject(t.key)}
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500"
            >
              {t.label}{tr("で作る")}</button>
          ))}
        </div>
      </div>
    );
  }

  const file = project.files.find((f) => f.name === activeFile) ?? project.files[0];
  const errorCount = consoleLines.filter((l) => l.level === "error").length;

  const projMatches = projQuery.trim()
    ? project.files.flatMap((f) =>
        f.content.split("\n").map((line, i) => ({ file: f.name, line: i + 1, text: line.trim() }))
          .filter((m) => m.text.toLowerCase().includes(projQuery.trim().toLowerCase())),
      ).slice(0, 30)
    : [];
  const totalChars = project.files.reduce((a, f) => a + f.content.length, 0);
  const totalLines = project.files.reduce((a, f) => a + f.content.split("\n").length, 0);
  const findCount = findText && file ? file.content.split(findText).length - 1 : 0;

  const sortedProjects = [...projects].sort((a, b) =>
    projSort === "name" ? a.name.localeCompare(b.name, "ja") : b.updatedAt - a.updatedAt,
  );

  const projectList = (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-slate-200 dark:border-slate-800 p-2">
        <input
          value={projQuery}
          onChange={(e) => setProjQuery(e.target.value)}
          placeholder={tr("プロジェクト内を検索")}
          className="w-full rounded bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-800 dark:text-slate-100 outline-none ring-1 ring-slate-300 dark:ring-slate-700 focus:ring-sky-500"
          aria-label={tr("プロジェクト内を検索")}
        />
        {projQuery.trim() && (
          <div className="mt-1 max-h-36 overflow-y-auto">
            {projMatches.length === 0 ? (
              <p className="px-1 py-1 text-[11px] text-slate-500">{tr("見つかりませんでした")}</p>
            ) : (
              projMatches.map((m, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setActiveFile(m.file);
                    setJump({ file: m.file, line: m.line, nonce: Date.now() });
                    if (phone) setPanel("edit");
                  }}
                  className="block w-full truncate px-1 py-1 text-left font-mono text-[11px] text-slate-600 dark:text-slate-300 hover:bg-white/5"
                >
                  <span className="text-sky-300">{m.file}:{m.line}</span> {m.text}
                </button>
              ))
            )}
          </div>
        )}
        <p className="px-1 pt-1.5 text-[10px] text-slate-500">
          {tr("{files}ファイル・{lines}行・{chars}文字", { "files": project.files.length, "lines": totalLines, "chars": totalChars })}
        </p>
      </div>
      <div className="flex items-center gap-1 px-3 pt-1">
        <span className="text-[10px] text-slate-500">{tr("並び替え")}</span>
        {(["recent", "name"] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={projSort === s}
            onClick={() => setProjSort(s)}
            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${projSort === s ? "bg-sky-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
          >
            {s === "recent" ? tr("更新順") : tr("名前順")}
          </button>
        ))}
      </div>
      <div className="max-h-56 overflow-y-auto">
        {sortedProjects.map((p) => (
          <div
            key={p.id}
            className={`group flex w-full items-center gap-1 pr-2 text-[13px] ${
              p.id === project.id
                ? "bg-sky-600/25 text-white"
                : "text-slate-600 dark:text-slate-300 hover:bg-white/5"
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setCurrentId(p.id);
                setDraft(null);
              }}
              className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left"
            >
              <span className="text-base">{p.icon}</span>
              <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
              {p.installed && (
                <span className="shrink-0 rounded bg-emerald-600/30 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  {tr("アプリ登録済")}</span>
              )}
            </button>
            <button
              type="button"
              title={tr("プロジェクトを複製")}
              aria-label={tr("プロジェクトを複製")}
              className="hidden shrink-0 text-slate-400 hover:text-white group-hover:block"
              onClick={() => duplicateProject(p.id)}
            >
              ⧉
            </button>
            {confirmDelete === p.id ? (
              <button
                type="button"
                className="shrink-0 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white"
                onClick={() => deleteProject(p.id)}
              >
                {tr("本当に削除する")}</button>
            ) : (
              <button
                type="button"
                title={tr("プロジェクトを削除")}
                aria-label={tr("プロジェクトを削除")}
                className="hidden shrink-0 text-slate-400 hover:text-red-300 group-hover:block"
                onClick={() => {
                  setConfirmDelete(p.id);
                  setTimeout(() => setConfirmDelete(null), 3000);
                }}
              >
                <LucideGlyph name="trash-2" size={14} />
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="border-t border-slate-200 dark:border-slate-800 p-2">
        <p className="px-1 pb-1 text-[11px] font-bold text-slate-500">{tr("新規プロジェクト")}</p>
        <div className="flex flex-wrap gap-1">
          {TEMPLATES.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => createProject(t.key)}
              className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-700"
            >
              ＋ {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="border-t border-slate-200 dark:border-slate-800">
        <p className="px-3 pt-2 text-[11px] font-bold text-slate-500">{tr("ファイル")}</p>
        {project.files.map((f) => (
          <div
            key={f.name}
            className={`group flex items-center gap-1 px-3 py-1.5 text-[13px] ${
              f.name === file?.name ? "bg-white/10 text-white" : "text-slate-600 dark:text-slate-300"
            }`}
          >
            <button
              type="button"
              className="min-w-0 flex-1 truncate text-left"
              onClick={() => setActiveFile(f.name)}
            >
              {f.name}
            </button>
            <button
              type="button"
              title={tr("名前を変更")}
              className="hidden shrink-0 text-slate-500 dark:text-slate-400 hover:text-white group-hover:block"
              onClick={() => {
                const n = window.prompt(tr("新しいファイル名"), f.name);
                if (n) renameFile(f.name, n);
              }}
            >
              <LucideGlyph name="pencil" size={14} />
            </button>
            <button
              type="button"
              title={tr("ファイルを複製")}
              className="hidden shrink-0 text-slate-500 dark:text-slate-400 hover:text-white group-hover:block"
              onClick={() => duplicateFile(f.name)}
            >
              ⧉
            </button>
            <button
              type="button"
              title={tr("ファイルをダウンロード")}
              className="hidden shrink-0 text-slate-500 dark:text-slate-400 hover:text-white group-hover:block"
              onClick={() => downloadFile(f)}
            >
              <LucideGlyph name="download" size={14} />
            </button>
            <button
              type="button"
              title={tr("削除")}
              className="hidden shrink-0 text-slate-500 dark:text-slate-400 hover:text-red-300 group-hover:block"
              onClick={() => deleteFile(f.name)}
            >
              <LucideGlyph name="trash-2" size={14} />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={addFile}
          className="px-3 py-1.5 text-[12px] text-sky-400 hover:underline"
        >
          {tr("＋ ファイル追加")}</button>
      </div>
    </div>
  );

  const previewPane = (
    <div className="flex h-full flex-col bg-slate-50 dark:bg-slate-900">
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 dark:border-slate-800 px-2 py-1.5">
        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{tr("プレビュー")}</span>
        <button
          type="button"
          onClick={() => {
            setConsoleLines([]);
            setPreviewTick((t) => t + 1);
          }}
          className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-700"
        >
          {tr("↻ 再読み込み")}</button>
        <select
          value={ui.preview ?? "full"}
          onChange={(e) => saveUi({ ...ui, preview: e.target.value })}
          className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 text-[11px] text-slate-700 dark:text-slate-200"
          aria-label={tr("プレビューの幅")}
        >
          <option value="full">{tr("全幅")}</option>
          <option value="768">{tr("タブレット幅")}</option>
          <option value="390">{tr("スマホ幅")}</option>
        </select>
        <span className="ml-auto hidden text-[10px] text-slate-500 lg:inline">{tr("編集すると自動で更新されます")}</span>
      </div>
      <div className="flex min-h-0 flex-1 justify-center overflow-auto bg-slate-100 dark:bg-slate-950/60">
        <iframe
          ref={iframeRef}
          title={tr("プレビュー")}
          srcDoc={previewDoc}
          sandbox="allow-scripts allow-modals allow-forms allow-pointer-lock"
          style={ui.preview && ui.preview !== "full" ? { width: Number(ui.preview), maxWidth: "100%" } : undefined}
          className="h-full min-h-0 w-full border-0 bg-white"
        />
      </div>
    </div>
  );

  const shownConsole = consoleLines.filter(
    (l) =>
      (consoleFilter === "all" || l.level === consoleFilter) &&
      (!consoleQuery.trim() || l.text.toLowerCase().includes(consoleQuery.trim().toLowerCase())),
  );

  const consolePane = (
    <div className="flex h-full flex-col bg-[#0b0f14]">
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 dark:border-slate-800 px-2 py-1.5">
        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
          {tr("コンソール")}{errorCount > 0 ? tr("（エラー {errorCount}）", { "errorCount": errorCount }) : ""}
        </span>
        <select
          value={consoleFilter}
          onChange={(e) => setConsoleFilter(e.target.value)}
          className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 text-[11px] text-slate-700 dark:text-slate-200"
          aria-label={tr("ログの種類")}
        >
          <option value="all">{tr("すべて")}</option>
          <option value="error">error</option>
          <option value="warn">warn</option>
          <option value="log">log</option>
        </select>
        <input
          value={consoleQuery}
          onChange={(e) => setConsoleQuery(e.target.value)}
          placeholder={tr("ログを検索")}
          className="w-24 rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-800 dark:text-slate-100 outline-none"
          aria-label={tr("ログを検索")}
        />
        <button
          type="button"
          onClick={() => {
            const text = shownConsole.map((l) => `[${l.level}] ${l.text}`).join("\n");
            void navigator.clipboard?.writeText(text).then(() => setNotice(tr("ログをコピーしました"))).catch(() => {});
          }}
          className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-700"
        >
          {tr("コピー")}</button>
        <button
          type="button"
          onClick={() => setConsoleLines([])}
          className="ml-auto rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-700"
        >
          {tr("消去")}</button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2 font-mono text-[12px] leading-relaxed">
        {shownConsole.length === 0 ? (
          <p className="text-slate-600">
            {consoleLines.length === 0
              ? tr("プレビュー内の console.log やエラーがここに表示されます")
              : tr("条件に合うログがありません")}</p>
        ) : (
          shownConsole.map((l, i) => (
            <p
              key={i}
              className={
                l.level === "error"
                  ? "text-red-300"
                  : l.level === "warn"
                    ? "text-amber-300"
                    : "text-slate-600 dark:text-slate-300"
              }
            >
              <span className="mr-1 text-slate-600">{l.level}</span>
              {l.text}
            </p>
          ))
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-full flex-col bg-slate-100 dark:bg-slate-950 text-slate-800 dark:text-slate-100">
      {/* toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 px-3 py-2">
        <LucideGlyph name="wrench" size={18} />
        {phone && (
          <select
            value={project.id}
            onChange={(e) => {
              setCurrentId(e.target.value);
              setDraft(null);
            }}
            className="max-w-40 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-sm text-slate-800 dark:text-slate-100"
            aria-label={tr("プロジェクト")}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.icon} {p.name}
              </option>
            ))}
          </select>
        )}
        <input
          value={project.name}
          onChange={(e) =>
            mutateStored((p) => ({ ...p, name: e.target.value, updatedAt: Date.now() }))
          }
          className="min-w-32 flex-1 rounded bg-slate-50 dark:bg-slate-900 px-2 py-1.5 text-sm font-bold text-slate-900 dark:text-white ring-1 ring-slate-300 dark:ring-slate-700 outline-none focus:ring-sky-500 sm:max-w-64"
          aria-label={tr("アプリ名")}
        />
        <select
          value={project.icon}
          onChange={(e) => mutateStored((p) => ({ ...p, icon: e.target.value }))}
          className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-1.5 text-base"
          aria-label={tr("アプリアイコン")}
          title={tr("アプリアイコン")}
        >
          {APP_ICON_CHOICES.map((ic) => (
            <option key={ic} value={ic}>
              {ic}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() =>
            mutateStored((p) => ({ ...p, installed: !p.installed }))
          }
          className={`rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap ${
            project.installed
              ? "bg-emerald-600 text-white hover:bg-emerald-500"
              : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 ring-1 ring-slate-600 hover:bg-slate-700"
          }`}
          title={tr("オンにすると、デスクトップやホームに普通のアプリとして並びます")}
        >
          {project.installed ? <I18nText jp={"アプリとして登録中"} /> : tr("アプリとして登録")}
        </button>
        <button
          type="button"
          onClick={() => duplicateProject()}
          className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700"
        >
          {tr("プロジェクト複製")}</button>
        <button
          type="button"
          onClick={() => setShowTools(!showTools)}
          aria-pressed={showTools}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ring-1 ${showTools ? "bg-sky-600 text-white ring-sky-600" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700"}`}
        >
          {tr("編集ツール")}</button>
        <button
          type="button"
          onClick={() => setShowApi(!showApi)}
          aria-pressed={showApi}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ring-1 ${showApi ? "bg-sky-600 text-white ring-sky-600" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700"}`}
        >
          {tr("APIガイド")}</button>
        <button
          type="button"
          onClick={() => exportProject(project)}
          className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700"
        >
          {tr("書き出し")}</button>
        <button
          type="button"
          onClick={() => downloadWosApp(project)}
          className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700"
        >
          {tr(".wosappで書き出し")}</button>
        <button
          type="button"
          onClick={() => copyShareUrl(project)}
          className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700"
        >
          {tr("共有URL")}</button>
        <button
          type="button"
          onClick={() => importRef.current?.click()}
          className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700"
        >
          {tr("読み込み")}</button>
        <input
          ref={importRef}
          type="file"
          accept=".json,.wosapp,application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) importFromFile(f);
            e.target.value = "";
          }}
        />
        {confirmDelete === project.id ? (
          <button
            type="button"
            onClick={() => deleteProject(project.id)}
            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white"
          >
            {tr("本当に削除する")}</button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setConfirmDelete(project.id);
              setTimeout(() => setConfirmDelete(null), 3000);
            }}
            className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-red-300 ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700"
          >
            {tr("削除")}</button>
        )}
        {notice && (
          <span className="w-full text-[11px] text-amber-300">{notice}</span>
        )}
        {shareHashInvalid && (
          <span className="flex w-full flex-wrap items-center gap-2 text-[11px] text-red-300">
            {tr("共有データの形式が正しくありません")}
            <button
              type="button"
              onClick={() => setShareHashInvalid(false)}
              className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] text-slate-700 dark:text-slate-200"
            >
              {tr("閉じる")}</button>
          </span>
        )}
        {pendingShared && (
          <span className="flex w-full flex-wrap items-center gap-2 rounded bg-sky-900/50 px-2 py-1.5 text-[11px] text-sky-100">
            <span className="flex-1">
              {tr("共有されたアプリ「{name}」を取り込みますか？", { name: pendingShared.name })}
            </span>
            <button
              type="button"
              onClick={confirmSharedImport}
              className="rounded bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-500"
            >
              {tr("取り込む")}</button>
            <button
              type="button"
              onClick={() => setPendingShared(null)}
              className="rounded bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-200"
            >
              {tr("やめる")}</button>
          </span>
        )}
      </div>

      {showApi && (
        <div className="shrink-0 overflow-y-auto border-b border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/60 px-3 py-2" style={{ maxHeight: "45%" }}>
          <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{tr("自作アプリ連携API（window.webos）")}</p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {tr("自作アプリからは window.webos でOSの機能を呼べます。データはこのアプリ専用に保存され、他のアプリからは見えません。")}
          </p>
          <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
            <li><code className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 font-mono text-sky-300">webos.toast(message)</code> — {tr("OSの通知／トーストを表示します")}</li>
            <li><code className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 font-mono text-sky-300">webos.beep(freq?, ms?)</code> — {tr("短いビープ音を鳴らします（freqは音の高さ、msは長さ）")}</li>
            <li><code className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 font-mono text-sky-300">webos.getData(key)</code> — {tr("このアプリ専用に保存した値を読みます（Promiseで返ります）")}</li>
            <li><code className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 font-mono text-sky-300">webos.setData(key, value)</code> — {tr("値をこのアプリ専用に保存します（1キー最大100KB、最大100キーまで）")}</li>
            <li><code className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 font-mono text-sky-300">webos.getUser()</code> — {tr("現在のユーザーの表示名を返します（Promiseで返ります）")}</li>
            <li><code className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 font-mono text-sky-300">webos.openApp(appId)</code> — {tr("OSのアプリを開きます（アプリIDを指定、例：calculator）")}</li>
          </ul>
          <p className="mt-2 text-[11px] font-bold text-slate-500 dark:text-slate-400">{tr("使用例")}</p>
          <pre className="mt-1 overflow-x-auto rounded bg-[#0d1117] p-2 font-mono text-[11px] leading-relaxed text-slate-700 dark:text-slate-200">{`const name = await webos.getUser();
await webos.setData("score", 120);
const score = await webos.getData("score");
webos.toast(name + ": " + score);
webos.beep(880, 150);
webos.openApp("calculator");`}</pre>
        </div>
      )}

      {showTools && file && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/60 px-3 py-2">
          <input
            value={findText}
            onChange={(e) => setFindText(e.target.value)}
            placeholder={tr("検索する文字")}
            className="w-32 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-xs outline-none ring-1 ring-slate-300 dark:ring-slate-700 focus:ring-sky-500"
            aria-label={tr("検索する文字")}
          />
          <input
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder={tr("置換後の文字")}
            className="w-32 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-xs outline-none ring-1 ring-slate-300 dark:ring-slate-700 focus:ring-sky-500"
            aria-label={tr("置換後の文字")}
          />
          <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {findText ? tr("{count}件ヒット", { "count": findCount }) : ""}
          </span>
          <button type="button" onClick={replaceAllInFile} className="rounded bg-sky-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-600">
            {tr("すべて置換")}</button>
          <span className="h-5 w-px bg-slate-700" />
          <button type="button" onClick={undoEdit} className="rounded bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">
            {<I18nText jp={"元に戻す"} />}</button>
          <button type="button" onClick={redoEdit} className="rounded bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">
            {<I18nText jp={"やり直す"} />}</button>
          <button
            type="button"
            onClick={() => setFileContent(file.name, beautifyCode(file.content, file.name))}
            className="rounded bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700"
          >
            {tr("整形")}</button>
          <span className="h-5 w-px bg-slate-700" />
          <button
            type="button"
            aria-pressed={!!ui.wrap}
            onClick={() => saveUi({ ...ui, wrap: !ui.wrap })}
            className={`rounded px-2.5 py-1 text-[11px] font-semibold ring-1 ${ui.wrap ? "bg-sky-600 text-white ring-sky-600" : "bg-slate-100 dark:bg-slate-800 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700"}`}
          >
            {tr("折り返し")}</button>
          <label className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
            {tr("文字")}<input
              type="range" min={11} max={20} step={1}
              value={ui.fontSize ?? 13}
              onChange={(e) => saveUi({ ...ui, fontSize: Number(e.target.value) })}
              className="w-20 accent-sky-500"
            />
            <span className="tabular-nums">{ui.fontSize ?? 13}px</span>
          </label>
          <span className="h-5 w-px bg-slate-700" />
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{tr("スニペット")}</span>
          {SNIPPETS.filter((sn) => file.name.toLowerCase().endsWith(sn.ext)).map((sn) => (
            <button
              key={sn.label}
              type="button"
              onClick={() => setFileContent(file.name, file.content + sn.code)}
              className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] text-slate-700 dark:text-slate-200 ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700"
            >
              {sn.label}
            </button>
          ))}
          <span className="ml-auto text-[10px] text-slate-500">
            {tr("最終更新 {time}", { "time": new Date(project.updatedAt).toLocaleString() })}
          </span>
        </div>
      )}

      {/* body */}
      {phone ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 gap-1 border-b border-slate-200 dark:border-slate-800 px-2 py-1.5">
            {(["edit", "preview", "console"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPanel(p)}
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  panel === p ? "bg-sky-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                {p === "edit" ? tr("編集") : p === "preview" ? tr("プレビュー") : tr("コンソール{suffix}", { "suffix": errorCount ? ` (${errorCount})` : "" })}
              </button>
            ))}
            <span className="ml-auto font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400" aria-live="polite">
              {panel === "edit" ? tr("{line}行 {col}列", { "line": cursor.line, "col": cursor.col }) : ""}
            </span>
            <select
              value={file?.name ?? ""}
              onChange={(e) => setActiveFile(e.target.value)}
              className="max-w-36 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-xs text-slate-800 dark:text-slate-100"
              aria-label={tr("ファイル")}
            >
              {project.files.map((f) => (
                <option key={f.name} value={f.name}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <div className="min-h-0 flex-1">
            {panel === "edit" && file && (
              <CodeArea
                value={file.content}
                filename={file.name}
                onChange={(v) => setFileContent(file.name, v)}
                wrap={!!ui.wrap}
                fontSize={ui.fontSize ?? 13}
                jump={jump && jump.file === file.name ? jump : null}
                onCursor={onCursor}
              />
            )}
            {panel === "preview" && previewPane}
            {panel === "console" && consolePane}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/60">
            {projectList}
          </aside>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800 bg-slate-200/60 dark:bg-slate-900/40 px-2 pt-1.5">
              {project.files.map((f) => (
                <button
                  key={f.name}
                  type="button"
                  onClick={() => setActiveFile(f.name)}
                  className={`rounded-t-lg px-3 py-1.5 font-mono text-xs whitespace-nowrap ${
                    f.name === file?.name
                      ? "bg-[#0d1117] text-white ring-1 ring-slate-300 dark:ring-slate-700 ring-b-0"
                      : "text-slate-500 dark:text-slate-400 hover:bg-white/5"
                  }`}
                >
                  {f.name}
                </button>
              ))}
              <span className="ml-auto shrink-0 px-2 pb-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400" aria-live="polite">
                {tr("{line}行 {col}列", { "line": cursor.line, "col": cursor.col })}{cursor.sel > 0 ? tr("（{sel}文字選択中）", { "sel": cursor.sel }) : ""}
              </span>
            </div>
            <div className="min-h-0 flex-1">
              {file && (
                <CodeArea
                  value={file.content}
                  filename={file.name}
                  onChange={(v) => setFileContent(file.name, v)}
                  wrap={!!ui.wrap}
                  fontSize={ui.fontSize ?? 13}
                  jump={jump && jump.file === file.name ? jump : null}
                  onCursor={onCursor}
                />
              )}
            </div>
          </div>
          <div className="flex w-[38%] shrink-0 flex-col border-l border-slate-200 dark:border-slate-800">
            <div className="min-h-0 flex-1">{previewPane}</div>
            <div className="h-44 shrink-0 border-t border-slate-200 dark:border-slate-800">{consolePane}</div>
          </div>
        </div>
      )}
    </div>
  );
}
