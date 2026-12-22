import { useEffect, useMemo, useRef, useState } from "react";
import { Switch } from "./packs/shared";

import { t } from "../lib/i18n";
import "./i18n/JsonFormatterApp";
/** JSON formatter / validator / minifier with error position reporting. */

function sortKeysDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeysDeep);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>).sort()) {
      out[k] = sortKeysDeep((v as Record<string, unknown>)[k]);
    }
    return out;
  }
  return v;
}

interface FlatEntry { path: string; type: string; value: string }

function flatten(v: unknown, path: string, out: FlatEntry[]) {
  const type = Array.isArray(v) ? "array" : v === null ? "null" : typeof v;
  if (v && typeof v === "object") {
    out.push({ path: path || "$", type, value: Array.isArray(v) ? `[${v.length}]` : `{${Object.keys(v).length}}` });
    if (Array.isArray(v)) v.forEach((item, i) => flatten(item, `${path}[${i}]`, out));
    else for (const [k, val] of Object.entries(v as Record<string, unknown>)) flatten(val, path ? `${path}.${k}` : k, out);
  } else {
    out.push({ path: path || "$", type, value: String(v) });
  }
}

function analyze(v: unknown, depth: number, acc: { keys: number; objects: number; arrays: number; strings: number; numbers: number; booleans: number; nulls: number; maxDepth: number }) {
  acc.maxDepth = Math.max(acc.maxDepth, depth);
  if (Array.isArray(v)) { acc.arrays++; v.forEach((x) => analyze(x, depth + 1, acc)); }
  else if (v && typeof v === "object") { acc.objects++; for (const val of Object.values(v)) { acc.keys++; analyze(val, depth + 1, acc); } }
  else if (typeof v === "string") acc.strings++;
  else if (typeof v === "number") acc.numbers++;
  else if (typeof v === "boolean") acc.booleans++;
  else acc.nulls++;
}

function toYaml(v: unknown, indent: number): string {
  const pad = "  ".repeat(indent);
  if (Array.isArray(v)) {
    if (v.length === 0) return "[]";
    return v.map((item) => {
      if (item && typeof item === "object") return `${pad}-\n${toYaml(item, indent + 1)}`;
      return `${pad}- ${yamlScalar(item)}`;
    }).join("\n");
  }
  if (v && typeof v === "object") {
    const entries = Object.entries(v as Record<string, unknown>);
    if (entries.length === 0) return "{}";
    return entries.map(([k, val]) => {
      if (val && typeof val === "object") return `${pad}${k}:\n${toYaml(val, indent + 1)}`;
      return `${pad}${k}: ${yamlScalar(val)}`;
    }).join("\n");
  }
  return `${pad}${yamlScalar(v)}`;
}

function yamlScalar(v: unknown): string {
  if (v === null) return "null";
  if (typeof v === "string") return /[:#\n[\]{}]/.test(v) ? JSON.stringify(v) : v;
  return String(v);
}

function toCsv(v: unknown): string | null {
  if (!Array.isArray(v) || v.length === 0) return null;
  if (!v.every((x) => x && typeof x === "object" && !Array.isArray(x))) return null;
  const rows = v as Record<string, unknown>[];
  const keys: string[] = [];
  for (const r of rows) for (const k of Object.keys(r)) if (!keys.includes(k)) keys.push(k);
  const esc = (x: unknown) => {
    const s = x && typeof x === "object" ? JSON.stringify(x) : String(x ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [keys.join(","), ...rows.map((r) => keys.map((k) => esc(r[k])).join(","))].join("\n");
}

function getByPath(v: unknown, path: string): { found: boolean; value: unknown } {
  const clean = path.trim().replace(/^\$\.?/, "");
  if (!clean) return { found: true, value: v };
  const tokens = clean.match(/[^.[\]]+|\[\d+\]/g) ?? [];
  let cur: unknown = v;
  for (const tok of tokens) {
    const key = tok.startsWith("[") ? tok.slice(1, -1) : tok.replace(/^["']|["']$/g, "");
    if (cur === null || typeof cur !== "object") return { found: false, value: undefined };
    if (Array.isArray(cur)) {
      const i = Number(key);
      if (!Number.isInteger(i) || i < 0 || i >= cur.length) return { found: false, value: undefined };
      cur = cur[i];
    } else {
      if (!Object.prototype.hasOwnProperty.call(cur, key)) return { found: false, value: undefined };
      cur = (cur as Record<string, unknown>)[key];
    }
  }
  return { found: true, value: cur };
}

function tsTypeOf(v: unknown, depth: number): string {
  if (v === null) return "null";
  if (Array.isArray(v)) {
    if (v.length === 0) return "unknown[]";
    const parts = [...new Set(v.map((x) => tsTypeOf(x, depth)))];
    return parts.length === 1 ? `${parts[0]}[]` : `(${parts.join(" | ")})[]`;
  }
  if (typeof v === "object") {
    const entries = Object.entries(v as Record<string, unknown>);
    if (entries.length === 0) return "Record<string, never>";
    const pad = "  ".repeat(depth + 1);
    const closePad = "  ".repeat(depth);
    const body = entries.map(([k, val]) => `${pad}${/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k)}: ${tsTypeOf(val, depth + 1)};`).join("\n");
    return `{\n${body}\n${closePad}}`;
  }
  return typeof v;
}

interface DiffEntry { path: string; kind: "added" | "removed" | "changed"; a?: string; b?: string }
function diffValues(a: unknown, b: unknown, path: string, out: DiffEntry[]) {
  if (out.length >= 200) return;
  const short = (x: unknown) => {
    const s = typeof x === "object" && x !== null ? (Array.isArray(x) ? `[${(x as unknown[]).length}]` : `{${Object.keys(x as object).length}}`) : JSON.stringify(x) ?? String(x);
    return s.length > 60 ? `${s.slice(0, 60)}…` : s;
  };
  const typeOf = (x: unknown) => (Array.isArray(x) ? "array" : x === null ? "null" : typeof x);
  if (typeOf(a) !== typeOf(b)) { out.push({ path: path || "$", kind: "changed", a: short(a), b: short(b) }); return; }
  if (a && b && typeof a === "object") {
    if (Array.isArray(a) && Array.isArray(b)) {
      const n = Math.max(a.length, b.length);
      for (let i = 0; i < n; i++) {
        if (i >= a.length) out.push({ path: `${path}[${i}]`, kind: "added", b: short(b[i]) });
        else if (i >= b.length) out.push({ path: `${path}[${i}]`, kind: "removed", a: short(a[i]) });
        else diffValues(a[i], b[i], `${path}[${i}]`, out);
        if (out.length >= 200) return;
      }
      return;
    }
    const ao = a as Record<string, unknown>; const bo = b as Record<string, unknown>;
    for (const k of Object.keys(ao)) {
      const p = path ? `${path}.${k}` : k;
      if (!(k in bo)) out.push({ path: p, kind: "removed", a: short(ao[k]) });
      else diffValues(ao[k], bo[k], p, out);
      if (out.length >= 200) return;
    }
    for (const k of Object.keys(bo)) {
      if (!(k in ao)) out.push({ path: path ? `${path}.${k}` : k, kind: "added", b: short(bo[k]) });
      if (out.length >= 200) return;
    }
    return;
  }
  if (!Object.is(a, b)) out.push({ path: path || "$", kind: "changed", a: short(a), b: short(b) });
}

function repairJson(src: string): string {
  let s = src;
  s = s.replace(/\/\/[^\n]*/g, "");
  s = s.replace(/\/\*[\s\S]*?\*\//g, "");
  s = s.replace(/,\s*([}\]])/g, "$1");
  s = s.replace(/([{,]\s*)'([^']*)'(\s*:)/g, '$1"$2"$3');
  return s;
}

function TreeNode({ name, value, depth, openDepth = 2 }: { name: string; value: unknown; depth: number; openDepth?: number }) {
  const [open, setOpen] = useState(depth < openDepth);
  const isObj = value !== null && typeof value === "object";
  if (!isObj) {
    return (
      <div className="font-mono text-[11px] leading-5" style={{ paddingLeft: depth * 14 }}>
        <span className="text-sky-300">{name}</span>
        <span className="text-slate-500">: </span>
        <span className={typeof value === "string" ? "text-emerald-300" : "text-amber-200"}>{typeof value === "string" ? `"${value}"` : String(value)}</span>
      </div>
    );
  }
  const entries = Array.isArray(value) ? value.map((v, i) => [`[${i}]`, v] as const) : Object.entries(value as Record<string, unknown>);
  return (
    <div>
      <button onClick={() => setOpen((o) => !o)} className="font-mono text-[11px] leading-5 hover:text-white" style={{ paddingLeft: depth * 14 }}>
        <span className="text-slate-500">{open ? "▾ " : "▸ "}</span>
        <span className="text-sky-300">{name}</span>
        <span className="text-slate-500"> {Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`}</span>
      </button>
      {open && entries.map(([k, v]) => <TreeNode key={k} name={k} value={v} depth={depth + 1} openDepth={openDepth} />)}
    </div>
  );
}

export default function JsonFormatterApp() {
  const [input, setInput] = useState(() => {
    try { return localStorage.getItem("webos.jsonformatter.input") ?? '{"name":"Web OS","version":1,"tags":["react","v86"],"nested":{"ok":true}}'; } catch { return '{"name":"Web OS","version":1,"tags":["react","v86"],"nested":{"ok":true}}'; }
  });
  const [indent, setIndent] = useState(() => {
    try { return Number(localStorage.getItem("webos.jsonformatter.indent") ?? 2); } catch { return 2; }
  });
  const [sortKeys, setSortKeys] = useState(false);
  const [view, setView] = useState<"text" | "tree" | "flat">("text");
  const [pathQuery, setPathQuery] = useState("");
  // Tree expand/collapse-all: openDepth is the initial depth each
  // node opens to; treeVersion remounts the tree to apply it.
  const [treeOpenDepth, setTreeOpenDepth] = useState(2);
  const [treeVersion, setTreeVersion] = useState(0);
  const setTreeDepth = (d: number) => {
    setTreeOpenDepth(d);
    setTreeVersion((v) => v + 1);
  };
  useEffect(() => {
    try {
      localStorage.setItem("webos.jsonformatter.input", input);
      localStorage.setItem("webos.jsonformatter.indent", String(indent));
    } catch { /* ignore */ }
  }, [input, indent]);
  const [output, setOutput] = useState("");
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => {
    try { return { ok: true as const, value: JSON.parse(input) as unknown }; }
    catch { return { ok: false as const, value: null }; }
  }, [input]);

  const analysis = useMemo(() => {
    if (!parsed.ok) return null;
    const acc = { keys: 0, objects: 0, arrays: 0, strings: 0, numbers: 0, booleans: 0, nulls: 0, maxDepth: 0 };
    analyze(parsed.value, 1, acc);
    return acc;
  }, [parsed]);

  const flatEntries = useMemo(() => {
    if (!parsed.ok) return [];
    const out: FlatEntry[] = [];
    flatten(parsed.value, "", out);
    return out;
  }, [parsed]);

  const filteredFlat = useMemo(
    () => flatEntries.filter((e) => !pathQuery || e.path.toLowerCase().includes(pathQuery.toLowerCase()) || e.value.toLowerCase().includes(pathQuery.toLowerCase())),
    [flatEntries, pathQuery],
  );

  // 1.5: path extraction / TypeScript type generation / JSON diff.
  const [extractPath, setExtractPath] = useState("");
  const [extractResult, setExtractResult] = useState<string | null>(null);
  const [diffOpen, setDiffOpen] = useState(false);
  const [diffInput, setDiffInput] = useState("");
  const diffEntries = useMemo<DiffEntry[] | null>(() => {
    if (!diffOpen || !diffInput.trim() || !parsed.ok) return null;
    try {
      const other: unknown = JSON.parse(diffInput);
      const out: DiffEntry[] = [];
      diffValues(parsed.value, other, "", out);
      return out;
    } catch { return null; }
  }, [diffOpen, diffInput, parsed]);
  const diffInvalid = diffOpen && diffInput.trim() !== "" && diffEntries === null;
  const runExtract = () => {
    if (!parsed.ok) { setExtractResult(null); setStatus({ ok: false, msg: t("有効なJSONを入力するとパス抽出が使えます") }); return; }
    const r = getByPath(parsed.value, extractPath);
    if (!r.found) { setExtractResult(null); setStatus({ ok: false, msg: t("パスが見つかりません") }); return; }
    setExtractResult(typeof r.value === "object" && r.value !== null ? JSON.stringify(r.value, null, indent === 0 ? "\t" : indent) : String(r.value));
    setStatus({ ok: true, msg: t("パスを抽出しました") });
  };
  const genTsType = () => {
    if (!parsed.ok) { setStatus({ ok: false, msg: t("有効なJSONを入力すると型生成が使えます") }); return; }
    setView("text");
    setOutput(`interface Root ${tsTypeOf(parsed.value, 0)}`);
    setStatus({ ok: true, msg: t("TypeScript型を生成しました") });
  };
  const stats = useMemo(() => {
    if (!output) return null;
    return { chars: output.length, lines: output.split("\n").length };
  }, [output]);

  const inputStats = useMemo(
    () => ({
      chars: [...input].length,
      lines: input === "" ? 0 : input.split("\n").length,
      bytes: new TextEncoder().encode(input).length,
    }),
    [input],
  );

  const failFrom = (err: unknown, src: string) => {
    const msg = err instanceof Error ? err.message : String(err);
    const posMatch = /position (\d+)/.exec(msg);
    let hint = msg;
    if (posMatch) {
      const pos = Number(posMatch[1]);
      const before = src.slice(0, pos);
      const line = before.split("\n").length;
      const col = pos - before.lastIndexOf("\n");
      hint = t("{msg}（{line}行目 {col}文字目あたり）", { "msg": msg, "line": line, "col": col });
    }
    setOutput("");
    setStatus({ ok: false, msg: `❌ ${hint}` });
  };

  const run = (mode: "format" | "minify" | "validate") => {
    try {
      const value: unknown = JSON.parse(input);
      if (mode === "validate") {
        setOutput("");
        setStatus({ ok: true, msg: t("有効なJSONです") });
        return;
      }
      const shaped = sortKeys ? sortKeysDeep(value) : value;
      const text = mode === "format" ? JSON.stringify(shaped, null, indent === 0 ? "\t" : indent) : JSON.stringify(shaped);
      setOutput(text);
      const kind = Array.isArray(value) ? t("配列") : typeof value;
      setStatus({ ok: true, msg: t("変換しました（ルート: {kind}）", { "kind": kind }) });
    } catch (err) { failFrom(err, input); }
  };

  const convert = (mode: "yaml" | "csv" | "escape" | "unescape" | "b64enc" | "b64dec") => {
    try {
      if (mode === "escape") { setOutput(JSON.stringify(input)); setStatus({ ok: true, msg: t("エスケープしました") }); return; }
      if (mode === "unescape") {
        const v: unknown = JSON.parse(input);
        if (typeof v !== "string") throw new Error(t("文字列のJSONではありません"));
        setOutput(v); setStatus({ ok: true, msg: t("エスケープを解除しました") }); return;
      }
      if (mode === "b64enc") {
        const bytes = new TextEncoder().encode(input);
        let bin = "";
        bytes.forEach((b) => { bin += String.fromCharCode(b); });
        setOutput(btoa(bin)); setStatus({ ok: true, msg: t("Base64に変換しました") }); return;
      }
      if (mode === "b64dec") {
        const bin = atob(input.trim());
        const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
        setOutput(new TextDecoder().decode(bytes)); setStatus({ ok: true, msg: t("Base64から復元しました") }); return;
      }
      const value: unknown = JSON.parse(input);
      if (mode === "yaml") { setOutput(toYaml(sortKeys ? sortKeysDeep(value) : value, 0)); setStatus({ ok: true, msg: t("YAMLに変換しました") }); return; }
      const csv = toCsv(value);
      if (csv === null) { setStatus({ ok: false, msg: t("CSV変換は「オブジェクトの配列」のときだけ使えます") }); return; }
      setOutput(csv);
      setStatus({ ok: true, msg: t("CSVに変換しました") });
    } catch (err) { failFrom(err, input); }
  };

  const repair = () => {
    const fixed = repairJson(input);
    try {
      const value: unknown = JSON.parse(fixed);
      setInput(fixed);
      setOutput(JSON.stringify(sortKeys ? sortKeysDeep(value) : value, null, indent === 0 ? "\t" : indent));
      setStatus({ ok: true, msg: t("修復して整形しました") });
    } catch (err) { failFrom(err, fixed); }
  };

  const copy = async (text: string, msg: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setStatus({ ok: true, msg });
    } catch { setStatus({ ok: false, msg: t("コピーに失敗しました") }); }
  };

  const pasteInput = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setInput(text);
    } catch { setStatus({ ok: false, msg: t("貼り付けに失敗しました") }); }
  };

  const downloadOutput = () => {
    if (!output) return;
    const blob = new Blob([output], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "output.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const btn = "rounded-full bg-white/10 px-3.5 py-1.5 text-xs hover:bg-white/20";
  const sectionBtn = (v: "text" | "tree" | "flat", label: string) => (
    <button onClick={() => setView(v)} className={`rounded-full px-3 py-1 text-xs ${view === v ? "bg-sky-600 text-white" : "bg-white/10 hover:bg-white/20"}`}>{label}</button>
  );

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-800 dark:text-slate-100">
      <div className="flex flex-wrap items-center gap-2 px-3 pt-3">
        <div className="mr-auto">
          <h1 className="text-sm font-semibold">{t("JSON整形ツール")}</h1>
          <p className="text-[11px] text-slate-500">{parsed.ok ? t("入力は有効なJSONです") : t("入力にエラーがあります")}</p>
        </div>
        <button onClick={() => void pasteInput()} className={btn}>{t("貼り付け")}</button>
        <button onClick={() => fileRef.current?.click()} className={btn}>{t("ファイルを開く")}</button>
        <input
          ref={fileRef} type="file" accept=".json,.txt" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then(setInput); e.target.value = ""; }}
        />
        <button onClick={() => setInput('{"name":"Web OS","version":1,"tags":["react","v86"],"nested":{"ok":true}}')} className={btn}>{t("サンプル")}</button>
        <button onClick={() => { setInput(""); setOutput(""); setStatus(null); }} className={btn}>{t("クリア")}</button>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 border-y border-white/10 px-3 py-2">
        <button onClick={() => run("format")} className="rounded-full bg-sky-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-sky-500">
          {t("整形")}</button>
        <button onClick={() => run("minify")} className={btn}>{t("圧縮")}</button>
        <button onClick={() => run("validate")} className={btn}>{t("検証のみ")}</button>
        <button onClick={repair} className={btn}>{t("修復を試す")}</button>
        <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          {t("インデント")}<select
            value={indent}
            onChange={(e) => setIndent(Number(e.target.value))}
            className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm text-white outline-none"
          >
            <option value={2}>{t("2スペース")}</option>
            <option value={4}>{t("4スペース")}</option>
            <option value={0}>{t("タブ")}</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <Switch checked={sortKeys} onChange={(v) => setSortKeys(v)} />
          {t("キーをソート")}</label>
        <button onClick={() => void copy(output, t("出力をコピーしました"))} disabled={!output} className={`${btn} disabled:opacity-40`}>
          {t("出力をコピー")}</button>
        <button onClick={() => void copy(input, t("入力をコピーしました"))} disabled={!input} className={`${btn} disabled:opacity-40`}>
          {t("入力をコピー")}</button>
        <button onClick={downloadOutput} disabled={!output} className={`${btn} disabled:opacity-40`}>{t("出力を保存")}</button>
        <button onClick={() => { if (output) { setInput(output); setOutput(""); } }} disabled={!output} className={`${btn} disabled:opacity-40`}>
          {t("出力を入力へ")}</button>
        {stats && (
          <span className="ml-auto text-xs text-slate-500">
            {stats.lines}{t("行 /")}{stats.chars}{t("文字")}</span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <span className="text-[11px] text-slate-500">{t("変換")}</span>
        <button onClick={() => convert("yaml")} className={btn}>YAML</button>
        <button onClick={() => convert("csv")} className={btn}>CSV</button>
        <button onClick={() => convert("escape")} className={btn}>{t("文字列エスケープ")}</button>
        <button onClick={() => convert("unescape")} className={btn}>{t("エスケープ解除")}</button>
        <button onClick={() => convert("b64enc")} className={btn}>{t("Base64化")}</button>
        <button onClick={() => convert("b64dec")} className={btn}>{t("Base64復元")}</button>
        <span className="mx-1 hidden h-4 w-px bg-white/15 sm:block" />
        {sectionBtn("text", t("テキスト"))}
        {sectionBtn("tree", t("ツリー表示"))}
        {sectionBtn("flat", t("パス一覧"))}
        {view === "tree" && (
          <>
            <button onClick={() => setTreeDepth(99)} className={btn}>{t("全て展開")}</button>
            <button onClick={() => setTreeDepth(1)} className={btn}>{t("全て折りたたむ")}</button>
          </>
        )}
        <span className="ml-auto text-[11px] text-slate-500">
          {t("入力")}: {inputStats.lines}{t("行 /")}{inputStats.chars}{t("文字")} / {inputStats.bytes} {t("バイト")}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-white/10 px-3 py-2">
        <span className="text-[11px] text-slate-500">{t("パス抽出")}</span>
        <input
          value={extractPath}
          onChange={(e) => setExtractPath(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") runExtract(); if (e.key === "Escape") { setExtractPath(""); setExtractResult(null); } }}
          placeholder={t("パスを入力（例：nested.ok）")}
          className="min-w-0 flex-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 font-mono text-xs outline-none ring-sky-500 focus:ring-2 sm:max-w-64"
        />
        <button onClick={runExtract} className={btn}>{t("抽出")}</button>
        {extractResult !== null && (
          <>
            <code className="min-w-0 max-w-full truncate rounded-lg bg-black/40 px-2.5 py-1.5 font-mono text-[11px] text-emerald-200" title={extractResult}>{extractResult}</code>
            <button onClick={() => void copy(extractResult, t("抽出結果をコピーしました"))} className={btn}>{t("抽出結果をコピー")}</button>
          </>
        )}
        <span className="mx-1 hidden h-4 w-px bg-white/15 sm:block" />
        <button onClick={genTsType} className={btn}>{t("TS型を生成")}</button>
        <button onClick={() => setDiffOpen((o) => !o)} className={`rounded-full px-3 py-1 text-xs ${diffOpen ? "bg-sky-600 text-white" : "bg-white/10 hover:bg-white/20"}`}>{t("JSON比較")}</button>
      </div>

      {diffOpen && (
        <div className="flex flex-col gap-2 border-t border-white/10 px-3 py-2">
          <textarea
            value={diffInput}
            onChange={(e) => setDiffInput(e.target.value)}
            spellCheck={false}
            placeholder={t("比較相手のJSONを貼り付け（入力欄のJSONと比較します）")}
            className="min-h-20 w-full resize-y rounded-lg bg-slate-100 dark:bg-slate-900/60 p-2.5 font-mono text-xs leading-relaxed outline-none ring-sky-500 focus:ring-2"
          />
          {diffInvalid && <p className="text-xs text-red-400">{t("比較相手が有効なJSONではありません")}</p>}
          {diffEntries !== null && diffEntries.length === 0 && <p className="text-xs text-emerald-400">{t("差分なし（同一です）")}</p>}
          {diffEntries !== null && diffEntries.length > 0 && (
            <div className="max-h-44 overflow-auto">
              <p className="pb-1 text-[11px] text-slate-500">{t("差分")}：{diffEntries.length} {t("件")}</p>
              {diffEntries.map((d, i) => (
                <div key={i} className="flex flex-wrap items-baseline gap-x-2 py-0.5 font-mono text-[11px] leading-5">
                  <span className={d.kind === "added" ? "text-emerald-300" : d.kind === "removed" ? "text-rose-300" : "text-amber-300"}>
                    {d.kind === "added" ? t("追加") : d.kind === "removed" ? t("削除") : t("変更")}
                  </span>
                  <span className="text-sky-300">{d.path}</span>
                  {d.a !== undefined && <span className="text-slate-500 line-through">{d.a}</span>}
                  {d.b !== undefined && <span className="text-slate-200">{d.b}</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {status && (
        <div className={`px-3 py-1 text-xs ${status.ok ? "text-emerald-400" : "text-red-400"}`}>
          {status.msg}
        </div>
      )}

      {analysis && (
        <div className="flex flex-wrap gap-1.5 px-3 pb-2 text-[11px] text-slate-600 dark:text-slate-300">
          {[
            [t("キー"), analysis.keys], [t("オブジェクト"), analysis.objects], [t("配列"), analysis.arrays],
            [t("文字列"), analysis.strings], [t("数値"), analysis.numbers], [t("真偽値"), analysis.booleans],
            [t("最大の深さ"), analysis.maxDepth],
          ].map(([label, v]) => (
            <span key={label as string} className="rounded-full bg-white/5 px-2.5 py-1 ring-1 ring-white/10">{label}: {v}</span>
          ))}
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          spellCheck={false}
          placeholder={t("ここにJSONを貼り付け…")}
          className="min-h-40 flex-1 resize-none bg-slate-100 dark:bg-slate-900/60 p-3 font-mono text-xs leading-relaxed outline-none md:border-r md:border-white/10"
        />
        {view === "text" && (
          <textarea
            value={output}
            readOnly
            spellCheck={false}
            placeholder={t("結果がここに出ます")}
            className="min-h-40 flex-1 resize-none bg-black/40 p-3 font-mono text-xs leading-relaxed outline-none"
          />
        )}
        {view === "tree" && (
          <div className="min-h-40 flex-1 overflow-auto bg-black/40 p-3">
            {parsed.ok ? <TreeNode key={treeVersion} name="$" value={parsed.value} depth={0} openDepth={treeOpenDepth} /> : <p className="text-xs text-red-400">{t("有効なJSONを入力するとツリーが表示されます")}</p>}
          </div>
        )}
        {view === "flat" && (
          <div className="flex min-h-40 flex-1 flex-col overflow-hidden bg-black/40">
            <div className="flex items-center gap-2">
              <input
                value={pathQuery}
                onChange={(e) => setPathQuery(e.target.value)}
                placeholder={t("パスや値で検索")}
                className="m-2 min-w-0 flex-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs outline-none ring-sky-500 focus:ring-2"
              />
              <span className="shrink-0 pr-2 text-[11px] tabular-nums text-slate-500">
                {filteredFlat.length} / {flatEntries.length} {t("件")}
              </span>
            </div>
            <div className="min-h-0 flex-1 overflow-auto px-3 pb-3">
              {filteredFlat.slice(0, 500).map((e, i) => (
                <button
                  key={i}
                  onClick={() => void copy(e.path, t("パスをコピーしました"))}
                  className="block w-full truncate py-0.5 text-left font-mono text-[11px] leading-5 text-slate-600 dark:text-slate-300 hover:text-white"
                  title={t("クリックでパスをコピー")}
                >
                  <span className="text-sky-300">{e.path}</span>
                  <span className="text-slate-500"> ({e.type}) </span>
                  <span className="text-slate-500 dark:text-slate-400">{e.value}</span>
                </button>
              ))}
              {parsed.ok && filteredFlat.length > 500 && (
                <p className="py-1 text-[11px] text-slate-500">{t("先頭500件まで表示しています。検索で絞り込んでください")}</p>
              )}
              {parsed.ok && filteredFlat.length === 0 && <p className="text-xs text-slate-500">{t("一致する項目がありません")}</p>}
              {!parsed.ok && <p className="text-xs text-red-400">{t("有効なJSONを入力するとパス一覧が表示されます")}</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
