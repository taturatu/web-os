import { useMemo, useState } from "react";

/** Text tools: counts, case conversion, line ops, Base64 / URL encoding. */

export default function TextToolsApp() {
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");

  const stats = useMemo(() => {
    const chars = [...text].length;
    const bytes = new TextEncoder().encode(text).length;
    const lines = text === "" ? 0 : text.split("\n").length;
    const words = text.trim() === "" ? 0 : text.trim().split(/\s+/).length;
    const noSpaces = [...text.replace(/\s/g, "")].length;
    return { chars, bytes, lines, words, noSpaces };
  }, [text]);

  const apply = (label: string, fn: (s: string) => string) => {
    try {
      setText(fn(text));
      setStatus(`✅ ${label} を適用しました`);
    } catch {
      setStatus(`❌ ${label} に失敗しました（入力が不正です）`);
    }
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

  const ops: [string, (s: string) => string][] = [
    ["大文字に", (s) => s.toUpperCase()],
    ["小文字に", (s) => s.toLowerCase()],
    ["行をソート", (s) => s.split("\n").sort((a, b) => a.localeCompare(b)).join("\n")],
    ["重複行を削除", (s) => [...new Set(s.split("\n"))].join("\n")],
    ["空行を削除", (s) => s.split("\n").filter((l) => l.trim() !== "").join("\n")],
    ["行番号を付ける", (s) => s.split("\n").map((l, i) => `${i + 1}. ${l}`).join("\n")],
    ["Base64 エンコード", b64encode],
    ["Base64 デコード", b64decode],
    ["URL エンコード", (s) => encodeURIComponent(s)],
    ["URL デコード", (s) => decodeURIComponent(s)],
  ];

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100">
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-b border-white/10 px-3 py-2 text-xs text-slate-400 tabular-nums">
        <span>文字数 <b className="text-slate-100">{stats.chars}</b></span>
        <span>空白除く <b className="text-slate-100">{stats.noSpaces}</b></span>
        <span>単語 <b className="text-slate-100">{stats.words}</b></span>
        <span>行 <b className="text-slate-100">{stats.lines}</b></span>
        <span>バイト(UTF-8) <b className="text-slate-100">{stats.bytes}</b></span>
        {status && <span className="ml-auto">{status}</span>}
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="ここにテキストを入力 / 貼り付け…"
        spellCheck={false}
        className="min-h-0 flex-1 resize-none bg-slate-900/60 p-3 font-mono text-sm leading-relaxed outline-none"
      />
      <div className="flex flex-wrap gap-1.5 border-t border-white/10 p-3">
        {ops.map(([label, fn]) => (
          <button
            key={label}
            onClick={() => apply(label, fn)}
            className="rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20"
          >
            {label}
          </button>
        ))}
        <button
          onClick={() => { setText(""); setStatus(""); }}
          className="rounded-full bg-white/5 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20"
        >
          クリア
        </button>
      </div>
    </div>
  );
}
