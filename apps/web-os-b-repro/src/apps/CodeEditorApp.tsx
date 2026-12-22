import { useMemo, useRef, useState } from "react";
import { useLocalStorage } from "../lib/settings";
import { usePhoneLayout } from "../lib/phoneLayout";

interface CodeFile {
  id: string;
  name: string;
  lang: string;
  code: string;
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

export default function CodeEditorApp() {
  const phone = usePhoneLayout();
  const [files, setFiles] = useLocalStorage<CodeFile[]>("webos.codefiles.v1", SEED);
  const [activeId, setActiveId] = useLocalStorage<string>("webos.codefiles.active", "hello");
  const [output, setOutput] = useState("");
  const taRef = useRef<HTMLTextAreaElement>(null);
  const active = files.find((f) => f.id === activeId) ?? files[0];
  const lineCount = useMemo(() => (active ? active.code.split("\n").length : 1), [active]);

  const update = (code: string) => {
    if (!active) return;
    setFiles((fs) => fs.map((f) => (f.id === active.id ? { ...f, code } : f)));
  };

  const addFile = () => {
    const f: CodeFile = { id: `f-${Date.now()}`, name: `file-${files.length + 1}.txt`, lang: "text", code: "" };
    setFiles((fs) => [...fs, f]);
    setActiveId(f.id);
  };

  const rename = (name: string) => {
    if (!active) return;
    const ext = name.split(".").pop() ?? "";
    const lang =
      ext === "js" ? "javascript" : ext === "ts" ? "typescript" : ext === "md" ? "markdown" : active.lang;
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

  if (!active) return <div className="p-4 text-sm text-slate-400">ファイルがありません</div>;

  return (
    <div className="flex h-full flex-col bg-[#1e1e2e] text-slate-100">
      <div className="flex items-center gap-1 overflow-x-auto border-b border-white/10 bg-black/20 px-2 pt-2">
        {files.map((f) => (
          <button
            key={f.id}
            className={`shrink-0 rounded-t-lg px-3 py-1.5 font-mono text-xs ${
              f.id === active.id ? "bg-[#1e1e2e] text-white" : "bg-white/5 text-slate-400 hover:bg-white/10"
            }`}
            onClick={() => setActiveId(f.id)}
          >
            {f.name}
          </button>
        ))}
        <button className="mb-1 ml-1 shrink-0 rounded bg-white/10 px-2 py-1 text-xs hover:bg-white/20" onClick={addFile}>
          ＋
        </button>
      </div>
      <div className={`flex items-center gap-2 border-b border-white/10 px-3 py-1.5 text-xs ${phone ? "flex-wrap" : ""}`}>
        <input
          className="w-36 rounded bg-white/5 px-2 py-1 font-mono outline-none focus:bg-white/10"
          value={active.name}
          onChange={(e) => rename(e.target.value)}
        />
        <select
          className="rounded bg-white/5 px-2 py-1 outline-none"
          value={active.lang}
          onChange={(e) =>
            setFiles((fs) => fs.map((f) => (f.id === active.id ? { ...f, lang: e.target.value } : f)))
          }
        >
          {LANGS.map((l) => (
            <option key={l} value={l} className="bg-slate-800">
              {l}
            </option>
          ))}
        </select>
        {(active.lang === "javascript" || active.lang === "typescript") && (
          <button className="rounded bg-emerald-600 px-3 py-1 font-medium hover:bg-emerald-500" onClick={runJs}>
            ▶ 実行 (JS)
          </button>
        )}
        <button
          className="ml-auto rounded bg-red-600/70 px-2 py-1 hover:bg-red-500"
          onClick={() => {
            setFiles((fs) => {
              const next = fs.filter((f) => f.id !== active.id);
              if (next[0]) setActiveId(next[0].id);
              return next;
            });
          }}
        >
          削除
        </button>
        {!phone && <span className="text-slate-500">localStorage保存</span>}
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="w-10 shrink-0 select-none overflow-hidden bg-black/20 pt-3 text-right font-mono text-xs leading-6 text-slate-600">
          {Array.from({ length: lineCount }, (_, i) => (
            <div key={i} className="pr-2">
              {i + 1}
            </div>
          ))}
        </div>
        <textarea
          ref={taRef}
          className={`flex-1 resize-none whitespace-pre bg-transparent p-3 font-mono text-[13px] leading-6 outline-none ${phone ? "min-w-0" : ""}`}
          spellCheck={false}
          value={active.code}
          onChange={(e) => update(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Tab") {
              e.preventDefault();
              const ta = e.currentTarget;
              const { selectionStart, selectionEnd, value } = ta;
              const next = value.slice(0, selectionStart) + "  " + value.slice(selectionEnd);
              update(next);
              requestAnimationFrame(() => {
                ta.selectionStart = ta.selectionEnd = selectionStart + 2;
              });
            }
          }}
        />
      </div>
      {output && (
        <pre className="max-h-32 overflow-y-auto border-t border-white/10 bg-black/40 p-3 font-mono text-xs text-emerald-300">
          {output}
        </pre>
      )}
    </div>
  );
}
