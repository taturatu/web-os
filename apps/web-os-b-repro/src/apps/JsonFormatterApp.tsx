import { useMemo, useState } from "react";

/** JSON formatter / validator / minifier with error position reporting. */

export default function JsonFormatterApp() {
  const [input, setInput] = useState('{"name":"Web OS","version":1,"tags":["react","v86"],"nested":{"ok":true}}');
  const [indent, setIndent] = useState(2);
  const [output, setOutput] = useState("");
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const stats = useMemo(() => {
    if (!output) return null;
    return { chars: output.length, lines: output.split("\n").length };
  }, [output]);

  const run = (mode: "format" | "minify" | "validate") => {
    try {
      const parsed: unknown = JSON.parse(input);
      if (mode === "validate") {
        setOutput("");
        setStatus({ ok: true, msg: "✅ 有効なJSONです" });
        return;
      }
      const text =
        mode === "format"
          ? JSON.stringify(parsed, null, indent === 0 ? "\t" : indent)
          : JSON.stringify(parsed);
      setOutput(text);
      const kind = Array.isArray(parsed) ? "配列" : typeof parsed;
      setStatus({ ok: true, msg: `✅ 変換しました（ルート: ${kind}）` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // V8 messages include "at position N" — surface a line/col hint too.
      const posMatch = /position (\d+)/.exec(msg);
      let hint = msg;
      if (posMatch) {
        const pos = Number(posMatch[1]);
        const before = input.slice(0, pos);
        const line = before.split("\n").length;
        const col = pos - before.lastIndexOf("\n");
        hint = `${msg}（${line}行目 ${col}文字目あたり）`;
      }
      setOutput("");
      setStatus({ ok: false, msg: `❌ ${hint}` });
    }
  };

  const copy = async () => {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
      setStatus({ ok: true, msg: "📋 出力をコピーしました" });
    } catch {
      setStatus({ ok: false, msg: "コピーに失敗しました" });
    }
  };

  const btn = "rounded-full bg-white/10 px-4 py-1.5 text-sm hover:bg-white/20";

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2">
        <button onClick={() => run("format")} className="rounded-full bg-sky-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-sky-500">
          整形
        </button>
        <button onClick={() => run("minify")} className={btn}>圧縮</button>
        <button onClick={() => run("validate")} className={btn}>検証のみ</button>
        <label className="flex items-center gap-1.5 text-xs text-slate-400">
          インデント
          <select
            value={indent}
            onChange={(e) => setIndent(Number(e.target.value))}
            className="rounded-lg bg-slate-800 px-2 py-1 text-sm text-white outline-none"
          >
            <option value={2}>2スペース</option>
            <option value={4}>4スペース</option>
            <option value={0}>タブ</option>
          </select>
        </label>
        <button onClick={() => void copy()} disabled={!output} className={`${btn} disabled:opacity-40`}>
          出力をコピー
        </button>
        {stats && (
          <span className="ml-auto text-xs text-slate-500">
            {stats.lines}行 / {stats.chars}文字
          </span>
        )}
      </div>
      {status && (
        <div className={`px-3 py-1.5 text-xs ${status.ok ? "text-emerald-400" : "text-red-400"}`}>
          {status.msg}
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          spellCheck={false}
          placeholder="ここにJSONを貼り付け…"
          className="min-h-40 flex-1 resize-none bg-slate-900/60 p-3 font-mono text-xs leading-relaxed outline-none md:border-r md:border-white/10"
        />
        <textarea
          value={output}
          readOnly
          spellCheck={false}
          placeholder="結果がここに出ます"
          className="min-h-40 flex-1 resize-none bg-black/40 p-3 font-mono text-xs leading-relaxed outline-none"
        />
      </div>
    </div>
  );
}
