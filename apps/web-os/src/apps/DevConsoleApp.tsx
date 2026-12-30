import { useCallback, useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";

/**
 * DevConsoleApp — a Chrome DevTools Console look-alike for Web OS.
 *
 * - Captures console.log/info/warn/error/debug from the Web OS page
 *   context (original console methods are preserved and still called).
 * - REPL at the bottom evaluates JavaScript in the Web OS page's own
 *   global scope (indirect eval), exactly like Chrome's console does
 *   for the inspected page. Cross-origin iframes (e.g. sites embedded
 *   in the Browser app) are NOT reachable — that is the browser's
 *   same-origin policy, not a limitation of this app.
 * - Chrome-style touches: level colour coding (errors on a pale red
 *   background, warnings pale yellow), collapsed repeat counts, an
 *   expandable object tree, quoted strings, the ">" prompt, command
 *   history on ↑/↓, Shift+Enter for multi-line input, Ctrl+L /
 *   clear() to clear, and $ / $$ helpers.
 */

type Level = "log" | "info" | "warn" | "error" | "debug";
type EntryKind = Level | "input" | "result" | "system";

interface Entry {
  id: number;
  kind: EntryKind;
  /** For log-like entries: the raw argument list. */
  args?: unknown[];
  /** For input/result/system entries: a single value or plain text. */
  value?: unknown;
  text?: string;
  time: Date;
  count: number;
}

const HISTORY_KEY = "webos.devconsole.history.v1";
let nextId = 1;

/* ---------------- plain-text formatting (filter + repeat detection) */

function plainFormat(v: unknown, depth = 0): string {
  if (typeof v === "string") return v;
  if (v === null) return "null";
  if (v === undefined) return "undefined";
  if (typeof v === "number" || typeof v === "boolean" || typeof v === "bigint") return String(v);
  if (typeof v === "symbol") return v.toString();
  if (typeof v === "function") return `ƒ ${(v as Function).name || "anonymous"}()`;
  if (v instanceof Error) return v.stack || `${v.name}: ${v.message}`;
  if (v instanceof Date) return v.toString();
  if (depth > 2) return Array.isArray(v) ? "[…]" : "{…}";
  try {
    if (Array.isArray(v)) return `[${v.map((x) => plainFormat(x, depth + 1)).join(", ")}]`;
    const keys = Object.keys(v as Record<string, unknown>);
    return `{${keys.slice(0, 8).map((k) => `${k}: ${plainFormat((v as Record<string, unknown>)[k], depth + 1)}`).join(", ")}${keys.length > 8 ? ", …" : ""}}`;
  } catch {
    return String(v);
  }
}

function entryPlainText(e: Entry): string {
  if (e.text != null) return e.text;
  if (e.args) return e.args.map((a) => plainFormat(a)).join(" ");
  return plainFormat(e.value);
}

/* ---------------- Chrome-style value rendering ---------------- */

const C = {
  key: "#881391",
  str: "#c41a16",
  num: "#1c00cf",
  bool: "#1c00cf",
  nullish: "#5f6368",
  fn: "#0d652d",
  dim: "#5f6368",
};

function ValueView({ value, depth = 0 }: { value: unknown; depth?: number }) {
  const [open, setOpen] = useState(false);
  if (typeof value === "string") {
    return <span style={{ color: depth > 0 ? C.str : undefined }}>{depth > 0 ? `'${value}'` : value}</span>;
  }
  if (value === null) return <span style={{ color: C.nullish, fontWeight: 600 }}>null</span>;
  if (value === undefined) return <span style={{ color: C.nullish }}>undefined</span>;
  if (typeof value === "number" || typeof value === "bigint") return <span style={{ color: C.num }}>{String(value)}</span>;
  if (typeof value === "boolean") return <span style={{ color: C.bool }}>{String(value)}</span>;
  if (typeof value === "symbol") return <span>{value.toString()}</span>;
  if (typeof value === "function") {
    return <span style={{ color: C.fn, fontStyle: "italic" }}>ƒ {(value as Function).name || "anonymous"}()</span>;
  }
  if (value instanceof Error) {
    return <span>{value.stack || `${value.name}: ${value.message}`}</span>;
  }
  if (value instanceof Date) return <span>{value.toString()}</span>;
  if (typeof value === "object") {
    const isArr = Array.isArray(value);
    const keys = isArr ? [] : Object.keys(value as Record<string, unknown>);
    const len = isArr ? (value as unknown[]).length : keys.length;
    const label = isArr ? `Array(${len})` : (value as object).constructor && (value as object).constructor !== Object
      ? (value as object).constructor.name : "Object";
    const preview = isArr
      ? `[${(value as unknown[]).slice(0, 5).map((x) => plainFormat(x, 3)).join(", ")}${len > 5 ? ", …" : ""}]`
      : `{${keys.slice(0, 4).map((k) => `${k}: ${plainFormat((value as Record<string, unknown>)[k], 3)}`).join(", ")}${keys.length > 4 ? ", …" : ""}}`;
    if (depth > 6) return <span>{label} {preview}</span>;
    return (
      <span>
        <span
          onClick={() => setOpen((o) => !o)}
          style={{ cursor: "pointer", userSelect: "none", color: C.dim }}
        >{open ? <LucideGlyph name="chevron-down" size={12} /> : <LucideGlyph name="chevron-right" size={12} />} </span>
        <span style={{ fontStyle: "italic" }}>{label}</span>{" "}
        {!open && <span>{preview}</span>}
        {open && (
          <span style={{ display: "block", paddingLeft: 14 }}>
            {(isArr ? (value as unknown[]).map((v, i) => [String(i), v] as const) : keys.map((k) => [k, (value as Record<string, unknown>)[k]] as const))
              .map(([k, v]) => (
                <span key={k} style={{ display: "block" }}>
                  <span style={{ color: C.key }}>{k}</span>: <ValueView value={v} depth={depth + 1} />
                </span>
              ))}
            {isArr && (
              <span style={{ display: "block" }}>
                <span style={{ color: C.key }}>length</span>: <ValueView value={len} depth={depth + 1} />
              </span>
            )}
          </span>
        )}
      </span>
    );
  }
  return <span>{String(value)}</span>;
}

/* ---------------- the app ---------------- */

const LEVEL_FILTERS = [
  { id: "all", label: "Default levels" },
  { id: "error", label: "Errors" },
  { id: "warn", label: "Warnings" },
  { id: "info", label: "Info" },
  { id: "log", label: "Logs" },
  { id: "debug", label: "Verbose (debug)" },
] as const;

export default function DevConsoleApp() {
  const [entries, setEntries] = useState<Entry[]>([
    {
      id: nextId++, kind: "system", time: new Date(), count: 1,
      text: "Web OS コンソール — Chrome の開発者ツール風コンソールです。下の > に JavaScript を入力すると、この Web OS ページの中で実行されます。別サイト（iframe）の中には同一オリジン制限のため触れません。",
    },
  ]);
  const [input, setInput] = useState("");
  const [filter, setFilter] = useState("");
  const [level, setLevel] = useState<string>("all");
  const [history, setHistory] = useState<string[]>(() => {
    try { const p = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]"); return Array.isArray(p) ? p.filter((x) => typeof x === "string") : []; } catch { return []; }
  });
  const histIdx = useRef(-1);
  const draft = useRef("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const entriesRef = useRef<Entry[]>(entries);
  entriesRef.current = entries;

  const push = useCallback((e: Omit<Entry, "id" | "time" | "count">) => {
    const text = entryPlainText(e as Entry);
    setEntries((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.kind === e.kind && entryPlainText(last) === text && e.kind !== "input" && e.kind !== "result") {
        return [...prev.slice(0, -1), { ...last, count: last.count + 1, time: new Date() }];
      }
      return [...prev.slice(-999), { ...e, id: nextId++, time: new Date(), count: 1 }];
    });
  }, []);

  const clearEntries = useCallback(() => setEntries([]), []);

  /* Capture the page console + uncaught errors while mounted. */
  useEffect(() => {
    const orig: Record<Level, (...a: unknown[]) => void> = {
      log: console.log.bind(console), info: console.info.bind(console),
      warn: console.warn.bind(console), error: console.error.bind(console),
      debug: console.debug.bind(console),
    };
    (Object.keys(orig) as Level[]).forEach((lv) => {
      (console as unknown as Record<string, unknown>)[lv] = (...args: unknown[]) => {
        orig[lv](...args);
        push({ kind: lv, args });
      };
    });
    const origClear = console.clear.bind(console);
    console.clear = () => { origClear(); clearEntries(); };
    const onError = (ev: ErrorEvent) => {
      push({ kind: "error", args: [ev.error instanceof Error ? ev.error : new Error(ev.message || "Uncaught error")] });
    };
    const onRejection = (ev: PromiseRejectionEvent) => {
      push({ kind: "error", args: [ev.reason instanceof Error ? ev.reason : `Uncaught (in promise) ${plainFormat(ev.reason)}`] });
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    // Chrome-style helpers available to evaluated code.
    const w = window as unknown as Record<string, unknown>;
    const prevDollar = w.$, prevDollarDollar = w.$$, prevClear = w.clear;
    w.$ = (sel: string) => document.querySelector(sel);
    w.$$ = (sel: string) => Array.from(document.querySelectorAll(sel));
    w.clear = () => clearEntries();
    return () => {
      (Object.keys(orig) as Level[]).forEach((lv) => { (console as unknown as Record<string, unknown>)[lv] = orig[lv]; });
      console.clear = origClear;
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      w.$ = prevDollar; w.$$ = prevDollarDollar; w.clear = prevClear;
    };
  }, [push, clearEntries]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [entries, filter, level]);

  const run = useCallback(() => {
    const code = input;
    if (!code.trim()) return;
    push({ kind: "input", text: code });
    const nextHist = [...history, code].slice(-200);
    setHistory(nextHist);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(nextHist)); } catch { /* ignore */ }
    histIdx.current = -1;
    setInput("");
    try {
      let result: unknown;
      try {
        result = (window as unknown as { eval: (s: string) => unknown }).eval(code);
      } catch (e) {
        // Chrome treats a leading "{" as an object literal.
        if (e instanceof SyntaxError && code.trimStart().startsWith("{")) {
          result = (window as unknown as { eval: (s: string) => unknown }).eval(`(${code})`);
        } else throw e;
      }
      if (result instanceof Promise) {
        push({ kind: "result", value: result, text: undefined });
        result.then(
          (v) => push({ kind: "system", text: `Promise resolved: ${plainFormat(v)}` }),
          (e) => push({ kind: "error", args: [e instanceof Error ? e : new Error(plainFormat(e))] }),
        );
      } else {
        push({ kind: "result", value: result });
      }
    } catch (e) {
      push({ kind: "error", args: [e instanceof Error ? e : new Error(plainFormat(e))] });
    }
  }, [input, history, push]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (typeof e.key !== "string") return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      run();
    } else if (e.key === "ArrowUp" && (inputRef.current?.selectionStart ?? 0) === 0 || (e.key === "ArrowUp" && !input.includes("\n"))) {
      if (history.length) {
        e.preventDefault();
        if (histIdx.current === -1) draft.current = input;
        histIdx.current = Math.min(histIdx.current + 1, history.length - 1);
        setInput(history[history.length - 1 - histIdx.current]);
      }
    } else if (e.key === "ArrowDown" && !input.includes("\n")) {
      if (histIdx.current > -1) {
        e.preventDefault();
        histIdx.current -= 1;
        setInput(histIdx.current === -1 ? draft.current : history[history.length - 1 - histIdx.current]);
      }
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
      e.preventDefault();
      clearEntries();
    } else if (e.key === "Tab") {
      // Simple completion: complete against window properties + history.
      e.preventDefault();
      const m = /([A-Za-z_$][\w$]*)$/.exec(input);
      if (m) {
        const base = m[1];
        const cand = Object.getOwnPropertyNames(window).filter((k) => k.startsWith(base) && k !== base).sort();
        if (cand.length === 1) setInput(input.slice(0, input.length - base.length) + cand[0]);
        else if (cand.length > 1) push({ kind: "system", text: cand.slice(0, 30).join("  ") });
      }
    }
  };

  const visible = entries.filter((e) => {
    if (level !== "all") {
      if (e.kind === "input" || e.kind === "result" || e.kind === "system") { /* always show REPL traffic */ }
      else if (e.kind !== level) return false;
    }
    if (filter && !entryPlainText(e).toLowerCase().includes(filter.toLowerCase())) return false;
    return true;
  });

  const rowStyle = (e: Entry): React.CSSProperties => ({
    padding: "3px 8px",
    borderBottom: "1px solid #e8eaed",
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    display: "flex",
    gap: 6,
    alignItems: "flex-start",
    ...(e.kind === "error" ? { background: "#fff0f0", color: "#a50e0e" } : {}),
    ...(e.kind === "warn" ? { background: "#fef7e0", color: "#5f4708" } : {}),
  });

  return (
    <div
      onClick={() => inputRef.current?.focus()}
      style={{ display: "flex", flexDirection: "column", height: "100%", background: "#fff", color: "#202124", fontFamily: "'Roboto Mono', Consolas, Menlo, monospace", fontSize: 12.5 }}
    >
      {/* Chrome-style toolbar */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 8px", background: "#f1f3f4", borderBottom: "1px solid #dadce0", flexWrap: "wrap" }}>
        <button
          title="コンソールをクリア (Ctrl+L)"
          onClick={(ev) => { ev.stopPropagation(); clearEntries(); }}
          style={{ border: "none", background: "transparent", cursor: "pointer", fontSize: 15, color: "#5f6368", padding: "2px 4px" }}
        >⊘</button>
        <span style={{ fontWeight: 600, color: "#3c4043" }}>Console</span>
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          onClick={(e) => e.stopPropagation()}
          placeholder="Filter"
          style={{ flex: "1 1 120px", minWidth: 90, border: "1px solid #dadce0", borderRadius: 4, padding: "3px 6px", font: "inherit", background: "#fff" }}
        />
        <select
          value={level}
          onChange={(e) => setLevel(e.target.value)}
          onClick={(e) => e.stopPropagation()}
          style={{ border: "1px solid #dadce0", borderRadius: 4, padding: "3px 4px", font: "inherit", background: "#fff" }}
        >
          {LEVEL_FILTERS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
      </div>

      {/* Log area */}
      <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", minHeight: 0 }}>
        {visible.map((e) => (
          <div key={e.id} style={rowStyle(e)}>
            <span style={{ flex: 1, minWidth: 0 }}>
              {e.kind === "input" && <><span style={{ color: C.dim, fontWeight: 700 }}>{"&gt;"} </span><span>{e.text}</span></>}
              {e.kind === "result" && <><span style={{ color: C.dim }}>{"<"} </span><ValueView value={e.value} /></>}
              {e.kind === "system" && <span style={{ color: C.dim }}>{e.text}</span>}
              {(e.kind === "log" || e.kind === "info" || e.kind === "warn" || e.kind === "error" || e.kind === "debug") && (
                <span>
                  {e.kind === "warn" && <LucideGlyph name="triangle-alert" size={11} color="#f59e0b" />}
                  {e.kind === "error" && <LucideGlyph name="circle-alert" size={11} color="#f87171" />}
                  {(e.args ?? []).map((a, i) => (
                    <span key={i}><ValueView value={a} />{i < (e.args!.length - 1) ? " " : ""}</span>
                  ))}
                </span>
              )}
              {e.count > 1 && (
                <span style={{ background: "#80868b", color: "#fff", borderRadius: 8, padding: "0 6px", marginLeft: 6, fontSize: 11 }}>{e.count}</span>
              )}
            </span>
            <span style={{ color: "#80868b", fontSize: 10.5, flexShrink: 0 }}>
              {e.time.toLocaleTimeString("ja-JP", { hour12: false })}
            </span>
          </div>
        ))}
        {visible.length === 0 && (
          <div style={{ padding: 10, color: "#80868b" }}>表示するログがありません。</div>
        )}
        {/* REPL prompt row (inside the scroll area, like Chrome) */}
        <div style={{ display: "flex", gap: 6, padding: "4px 8px", alignItems: "flex-start" }}>
          <span style={{ color: "#1a73e8", fontWeight: 700, lineHeight: "20px" }}>{"&gt;"}</span>
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            rows={Math.min(6, Math.max(1, input.split("\n").length))}
            autoFocus
            spellCheck={false}
            placeholder=""
            style={{ flex: 1, border: "none", outline: "none", resize: "none", font: "inherit", background: "transparent", lineHeight: "20px", minHeight: 34 }}
          />
        </div>
      </div>
    </div>
  );
}
