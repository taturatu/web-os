import { useEffect, useRef, useState } from "react";

import { t } from "../lib/i18n";
import { useChromebookMode } from "../lib/chromebookMode";
import "./i18n/CalculatorApp";
/**
 * Calculator (2.0, renovation B01): two-tier display (expression + live
 * preview/result), grouped keypad (memory row / function row / digits),
 * and a tabbed side panel (history / favorites / percent / settings).
 * Added: memory MC/MR/M+/M-/MS, tax in/out, Ans, repeat =, copy result,
 * per-item history delete, continue-from-result, favorites, rounding
 * setting, thousands separator toggle, percent mode, sqrt/x²/1/x, CE,
 * copy-all-history. Evaluation stays whitelist-based.
 * Later additions: input guards (one "." per number, operator replace,
 * balanced ")", implicit ×), Delete = CE, paste-an-expression support,
 * and keydown isolation so percent-tab inputs don't leak into the expr.
 */

const HISTORY_KEY = "webos.calculator.history.v1";
const FAVORITES_KEY = "webos.calculator.favorites.v1";
const MEMORY_KEY = "webos.calculator.memory.v1";
const ANS_KEY = "webos.calculator.ans.v1";
const SETTINGS_KEY = "webos.calculator.settings.v1";
const TAXRATE_KEY = "webos.calculator.taxrate.v1";

type HistoryItem = { expr: string; result: string };
type Tab = "history" | "fav" | "percent" | "settings";
type Settings = { decimals: number | null; separator: boolean };

function roundValue(n: number, decimals: number | null): number {
  if (decimals === null) return Math.round(n * 1e10) / 1e10;
  return Number(n.toFixed(decimals));
}

function evaluate(expr: string, decimals: number | null): string {
  // Percent is calculator-style (50% = 0.5), not JS remainder:
  // rewrite <number>% to (<number>/100) before evaluating.
  const js = expr
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/(\d+(?:\.\d+)?)%/g, "($1/100)");
  if (!/^[0-9+\-*/.()% ]+$/.test(js)) return "Error";
  try {
    const result = Function(`"use strict"; return (${js})`)() as number;
    if (typeof result !== "number" || !isFinite(result)) return "Error";
    return String(roundValue(result, decimals));
  } catch {
    return "Error";
  }
}

function formatNumber(raw: string, separator: boolean): string {
  if (!separator || raw === "Error" || raw === "") return raw;
  const neg = raw.startsWith("-");
  const body = neg ? raw.slice(1) : raw;
  const [int, ...rest] = body.split(".");
  if (!/^\d+$/.test(int)) return raw;
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (neg ? "-" : "") + grouped + (rest.length ? "." + rest.join(".") : "");
}

function formatExpr(expr: string, separator: boolean): string {
  if (!separator) return expr;
  return expr.replace(/\d[\d.]*\d|\d/g, (m) => formatNumber(m, true));
}

/** Find the last top-level binary operator for repeat-= support. */
function findRepeat(expr: string): { op: string; operand: string } | null {
  let depth = 0;
  for (let i = expr.length - 1; i > 0; i--) {
    const c = expr[i];
    if (c === ")") depth++;
    else if (c === "(") depth--;
    else if (depth === 0 && "+−×÷".includes(c)) {
      const prev = expr[i - 1];
      if (/[0-9.)%]/.test(prev)) return { op: c, operand: expr.slice(i + 1) };
    }
  }
  return null;
}

function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

const MAIN_KEYS = ["C", "(", ")", "÷", "7", "8", "9", "×", "4", "5", "6", "−", "1", "2", "3", "+", "±", "0", ".", "="];
const MEMORY_KEYS = ["MC", "MR", "M+", "M-", "MS"];
const FUNC_KEYS = ["Ans", "√", "x²", "1/x", "CE"];

export default function CalculatorApp() {
  const cb = useChromebookMode();
  const [expr, setExpr] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>(() => loadJSON(HISTORY_KEY, [] as HistoryItem[]).slice(0, 20));
  const [favorites, setFavorites] = useState<HistoryItem[]>(() => loadJSON(FAVORITES_KEY, [] as HistoryItem[]).slice(0, 20));
  const [memory, setMemory] = useState<number | null>(() => loadJSON(MEMORY_KEY, null));
  const [ans, setAns] = useState<string | null>(() => loadJSON(ANS_KEY, null));
  const [settings, setSettings] = useState<Settings>(() => loadJSON(SETTINGS_KEY, { decimals: null, separator: true }));
  const [taxRate, setTaxRate] = useState<number>(() => loadJSON(TAXRATE_KEY, 10));
  const [tab, setTab] = useState<Tab>("history");
  const [notice, setNotice] = useState("");
  const [pctBase, setPctBase] = useState("");
  const [pctRate, setPctRate] = useState("");
  const [pctResult, setPctResult] = useState<string | null>(null);
  const repeatRef = useRef<{ op: string; operand: string } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // Layout follows the app's own window width (not the viewport): the
  // tabbed side panel only fits next to the keypad when the window is
  // wide enough; otherwise it stacks below the keypad.
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWide(el.clientWidth >= 620));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    rootRef.current?.focus();
  }, []);
  useEffect(() => saveJSON(HISTORY_KEY, history.slice(0, 20)), [history]);
  useEffect(() => saveJSON(FAVORITES_KEY, favorites.slice(0, 20)), [favorites]);
  useEffect(() => saveJSON(MEMORY_KEY, memory), [memory]);
  useEffect(() => saveJSON(ANS_KEY, ans), [ans]);
  useEffect(() => saveJSON(SETTINGS_KEY, settings), [settings]);
  useEffect(() => saveJSON(TAXRATE_KEY, taxRate), [taxRate]);

  const decimals = settings.decimals;
  const preview = result === null && expr.trim() ? evaluate(expr, decimals) : null;
  const bigValue = result ?? (preview && preview !== "Error" ? preview : expr);
  const currentValue = (): number | null => {
    const raw = result ?? (expr.trim() ? evaluate(expr, decimals) : null);
    if (raw === null || raw === "Error") return null;
    const n = Number(raw);
    return isFinite(n) ? n : null;
  };

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 1600);
  };

  const commitResult = (usedExpr: string, value: string) => {
    setResult(value);
    setAns(value);
    setHistory((h) => [{ expr: usedExpr, result: value }, ...h.filter((x) => x.expr !== usedExpr)].slice(0, 20));
  };

  const doEquals = () => {
    if (result !== null && repeatRef.current) {
      const used = result + repeatRef.current.op + repeatRef.current.operand;
      const value = evaluate(used, decimals);
      if (value === "Error") return;
      setExpr(used);
      commitResult(used, value);
      return;
    }
    if (!expr.trim()) return;
    const value = evaluate(expr, decimals);
    if (value === "Error") {
      setResult("Error");
      return;
    }
    repeatRef.current = findRepeat(expr);
    commitResult(expr, value);
  };

  const applyUnary = (fn: (n: number) => number) => {
    const v = currentValue();
    if (v === null) return;
    const out = fn(v);
    if (!isFinite(out)) {
      setResult("Error");
      return;
    }
    const s = String(roundValue(out, decimals));
    setExpr(s);
    setResult(s);
    setAns(s);
  };

  const press = (key: string) => {
    if (key === "C") {
      setExpr("");
      setResult(null);
      repeatRef.current = null;
    } else if (key === "CE") {
      setResult(null);
      setExpr((e) => e.replace(/(\d+\.?\d*|\.\d+)$/, "") || e.slice(0, -1));
    } else if (key === "←") {
      setResult(null);
      setExpr((e) => (e === "Error" ? "" : e.slice(0, -1)));
    } else if (key === "=") {
      doEquals();
    } else if (key === "±") {
      if (result !== null && result !== "Error") {
        const s = result.startsWith("-") ? result.slice(1) : "-" + result;
        setExpr(s);
        setResult(s);
      } else {
        setExpr((e) => (e.startsWith("-") ? e.slice(1) : "-" + e));
      }
    } else if (key === "Ans") {
      if (ans === null) return;
      const ins = ans.startsWith("-") ? "(" + ans + ")" : ans;
      if (result !== null) {
        setExpr(ins);
        setResult(null);
      } else {
        setExpr((e) => e + ins);
      }
    } else if (MEMORY_KEYS.includes(key)) {
      const v = currentValue();
      if (key === "MC") setMemory(null);
      else if (key === "MS") { if (v !== null) setMemory(v); }
      else if (key === "M+") { if (v !== null) setMemory((m) => roundValue((m ?? 0) + v, decimals)); }
      else if (key === "M-") { if (v !== null) setMemory((m) => roundValue((m ?? 0) - v, decimals)); }
      else if (key === "MR") {
        if (memory === null) return;
        const s = String(memory);
        const ins = s.startsWith("-") ? "(" + s + ")" : s;
        if (result !== null) {
          setExpr(ins);
          setResult(null);
        } else {
          setExpr((e) => e + ins);
        }
      }
    } else if (key === "√") {
      applyUnary((n) => (n < 0 ? NaN : Math.sqrt(n)));
    } else if (key === "x²") {
      applyUnary((n) => n * n);
    } else if (key === "1/x") {
      applyUnary((n) => (n === 0 ? NaN : 1 / n));
    } else {
      setExpr((e) => {
        if (e === "Error") return /[0-9.(]/.test(key) ? key : e;
        if (result !== null) return /[0-9.]/.test(key) || key === "(" ? key : (result === "Error" ? e : result + key);
        // Input guards: reject keystrokes that can only produce an Error,
        // and insert implicit multiplication where a calculator would.
        const last = e.slice(-1);
        if (key === ".") {
          // One decimal point per number segment; "." after ")" or "%" is invalid.
          const seg = e.split(/[+\-−×÷()]/).pop() ?? "";
          if (seg.includes(".") || last === ")" || last === "%") return e;
        }
        if ("+−×÷".includes(key)) {
          if (e === "") return key === "−" ? e + key : e;
          // Replace a trailing operator instead of stacking ("1+×2" -> "1×2").
          if (/[+\-−×÷]/.test(last)) return e.slice(0, -1) + key;
          if (last === "(") return key === "−" ? e + key : e;
        }
        if (key === ")") {
          const open = (e.match(/\(/g) ?? []).length;
          const closed = (e.match(/\)/g) ?? []).length;
          if (open <= closed || /[+\-−×÷(]/.test(last) || e === "") return e;
        }
        if (key === "%" && !/[0-9.)]/.test(last)) return e;
        // Implicit multiplication: "2(" -> "2×(", ")3" -> ")×3", "%2" -> "%×2".
        if ((key === "(" && /[0-9.)%]/.test(last)) || (/[0-9]/.test(key) && (last === ")" || last === "%"))) return e + "×" + key;
        return e + key;
      });
      setResult(null);
    }
  };

  const applyTax = (inclusive: boolean) => {
    const v = currentValue();
    if (v === null) return;
    const factor = 1 + taxRate / 100;
    const out = inclusive ? v * factor : v / factor;
    const s = String(roundValue(out, decimals));
    setExpr(s);
    setResult(s);
    setAns(s);
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      flash(t("コピーしました"));
    } catch {
      flash(t("コピーできませんでした"));
    }
  };

  const addFavorite = (item: HistoryItem) => {
    setFavorites((f) => [item, ...f.filter((x) => x.expr !== item.expr)].slice(0, 20));
    setTab("fav");
  };

  const saveCurrentFavorite = () => {
    const v = currentValue();
    if (v === null || !expr.trim()) return;
    addFavorite({ expr, result: String(v) });
  };

  const calcPercent = () => {
    const base = Number(pctBase);
    const rate = Number(pctRate);
    if (pctBase.trim() === "" || pctRate.trim() === "" || !isFinite(base) || !isFinite(rate)) {
      setPctResult("Error");
      return;
    }
    setPctResult(String(roundValue((base * rate) / 100, decimals)));
  };

  const onKeyDown = (ev: React.KeyboardEvent) => {
    // Keys typed into the percent-tab inputs belong to those inputs only;
    // without this they would also leak into the main expression.
    const target = ev.target as HTMLElement;
    if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT") return;
    const k = ev.key;
    if (/^[0-9.]$/.test(k)) press(k);
    else if (k === "+") press("+");
    else if (k === "-") press("−");
    else if (k === "*") press("×");
    else if (k === "/") { ev.preventDefault(); press("÷"); }
    else if (k === "%") press("%");
    else if (k === "(" || k === ")") press(k);
    else if (k === "Enter" || k === "=") { ev.preventDefault(); press("="); }
    else if (k === "Backspace") press("←");
    else if (k === "Delete") press("CE");
    else if (k === "Escape") press("C");
    else return;
    ev.stopPropagation();
  };

  const onPaste = (ev: React.ClipboardEvent) => {
    const target = ev.target as HTMLElement;
    if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT") return;
    const raw = ev.clipboardData.getData("text");
    if (!raw.trim()) return;
    // Accept only calculator characters (full-width and ASCII variants,
    // thousands commas are dropped); anything else is rejected whole.
    if (/[^0-9.+\-*/%()\s,×÷−＋－＊／％（）]/.test(raw)) {
      flash(t("貼り付けできませんでした"));
      return;
    }
    const cleaned = raw
      .replace(/[,、\s]/g, "")
      .replace(/[＋]/g, "+")
      .replace(/[－*＊]/g, (c) => (c === "＊" || c === "*" ? "×" : "−"))
      .replace(/\*/g, "×")
      .replace(/[／]/g, "÷")
      .replace(/\//g, "÷")
      .replace(/[％]/g, "%")
      .replace(/[（）]/g, (c) => (c === "（" ? "(" : ")"))
      .replace(/-/g, "−")
      .slice(0, 100);
    if (!cleaned) return;
    ev.preventDefault();
    setExpr(cleaned);
    setResult(null);
    repeatRef.current = null;
  };

  const focusRoot = () => rootRef.current?.focus();
  const smallBtn = cb
    ? "rounded-full bg-[#f0f4f9] px-1 py-1.5 text-xs font-medium text-[#202124] ring-1 ring-[#dadce0] hover:bg-[#d3e3fd] disabled:opacity-30"
    : "rounded-lg bg-white/5 px-1 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white/15 disabled:opacity-30";
  const tabBtn = (active: boolean) =>
    cb
      ? `flex-1 rounded-full px-2 py-1 text-xs font-medium ${active ? "bg-[#d3e3fd] text-[#0b57d0] ring-1 ring-[#1a73e8]" : "bg-transparent text-[#5f6368] hover:bg-[#f0f4f9]"}`
      : `flex-1 rounded-full px-2 py-1 text-xs font-medium ${active ? "bg-sky-600 text-white" : "bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-white/15"}`;

  const renderHistoryItem = (h: HistoryItem, i: number, isFav: boolean) => (
    <div key={i} className={cb ? "rounded-2xl bg-[#f8f9fa] px-2.5 py-2 ring-1 ring-[#dadce0]" : "rounded-xl bg-white/5 px-2.5 py-2"}>
      <button
        className={cb ? "block w-full break-all text-left font-mono text-[12px] text-[#202124] hover:text-[#1a73e8]" : "block w-full break-all text-left font-mono text-[12px] text-slate-700 dark:text-slate-200 hover:text-white"}
        title={t("タップで再入力")}
        onClick={() => { setExpr(h.expr); setResult(null); focusRoot(); }}
      >
        {formatExpr(h.expr, settings.separator)} = {formatNumber(h.result, settings.separator)}
      </button>
      <div className="mt-1.5 flex flex-wrap gap-1">
        <button
          className={cb ? "rounded-full bg-[#d3e3fd] inline-flex min-h-10 items-center px-2.5 py-2 text-xs focus-visible:ring-2 text-[#0b57d0] hover:bg-[#c2d7fb]" : "rounded-full bg-sky-600/30 inline-flex min-h-10 items-center px-2.5 py-2 text-xs focus-visible:ring-2 text-sky-100 hover:bg-sky-600/50"}
          onClick={() => { setExpr(h.result); setResult(null); focusRoot(); }}
        >
          {t("結果から続ける")}
        </button>
        {!isFav && (
          <button
            className={cb ? "rounded-full bg-[#f0f4f9] inline-flex min-h-10 items-center px-2.5 py-2 text-xs focus-visible:ring-2 text-[#202124] ring-1 ring-[#dadce0] hover:bg-[#d3e3fd]" : "rounded-full bg-white/10 inline-flex min-h-10 items-center px-2.5 py-2 text-xs focus-visible:ring-2 text-slate-700 dark:text-slate-200 hover:bg-white/20"}
            onClick={() => addFavorite(h)}
          >
            {t("お気に入りに追加")}
          </button>
        )}
        <button
          className={cb ? "rounded-full bg-[#f0f4f9] inline-flex min-h-10 items-center px-2.5 py-2 text-xs focus-visible:ring-2 text-[#5f6368] ring-1 ring-[#dadce0] hover:bg-[#d3e3fd]" : "rounded-full bg-white/10 inline-flex min-h-10 items-center px-2.5 py-2 text-xs focus-visible:ring-2 text-slate-600 dark:text-slate-300 hover:bg-white/20"}
          title={t("削除")}
          onClick={() => (isFav ? setFavorites((f) => f.filter((_, j) => j !== i)) : setHistory((hh) => hh.filter((_, j) => j !== i)))}
        >
          {t("削除")}
        </button>
      </div>
    </div>
  );

  return (
    <div ref={rootRef} tabIndex={0} onKeyDown={onKeyDown} onPaste={onPaste} className={cb ? "flex h-full flex-col bg-[#f8f9fa] p-4 outline-none" : "dark flex h-full flex-col bg-slate-900 p-3 text-slate-100 outline-none"}>
      {/* Two-tier display: expression (small) + preview/result (large) */}
      <div className={cb ? "mb-3 rounded-3xl bg-white px-5 py-4 shadow-sm ring-1 ring-[#dadce0]" : "mb-2 rounded-2xl bg-slate-800 px-4 py-3 ring-1 ring-white/10"}>
        <div className="flex items-center gap-2">
          <span className={cb ? "min-w-0 flex-1 break-all text-right font-mono text-sm text-[#5f6368]" : "min-w-0 flex-1 break-all text-right font-mono text-sm text-slate-300"}>
            {expr ? formatExpr(expr, settings.separator) : "0"}
            {result === null && preview && preview !== "Error" && <span className={cb ? "text-[#5f6368]" : "text-slate-300"}>　{t("途中結果")}</span>}
          </span>
          <button
            className={cb ? "shrink-0 rounded-full bg-[#f0f4f9] px-2 py-1 text-sm text-[#202124] ring-1 ring-[#dadce0] hover:bg-[#d3e3fd]" : "shrink-0 rounded-lg bg-white/10 px-2 py-1 text-sm text-slate-700 dark:text-slate-200 hover:bg-white/20"}
            onClick={() => { press("←"); focusRoot(); }}
            title={t("1文字消す（Backspace）")}
          >
            ⌫
          </button>
        </div>
        <div className="mt-1 flex items-end gap-2">
          <span className={cb ? "min-w-0 flex-1 break-all text-right font-mono text-4xl font-semibold text-[#202124]" : "min-w-0 flex-1 break-all text-right font-mono text-3xl font-semibold text-white"}>
            {formatNumber(bigValue || "0", settings.separator)}
          </span>
          <button
            className={cb ? "shrink-0 rounded-full bg-[#f0f4f9] px-2 py-1 text-xs text-[#202124] ring-1 ring-[#dadce0] hover:bg-[#d3e3fd]" : "shrink-0 rounded-lg bg-white/10 px-2 py-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-white/20"}
            onClick={() => { const v = currentValue(); if (v !== null) void copyText(String(v)); }}
          >
            {t("結果をコピー")}
          </button>
        </div>
        <div className={cb ? "mt-1 flex items-center justify-between text-xs text-[#5f6368]" : "mt-1 flex items-center justify-between text-xs text-slate-300"}>
          <span>{memory !== null ? t("メモリ") + ": " + formatNumber(String(memory), settings.separator) : ""}</span>
          <span className={cb ? "text-[#1a73e8]" : "text-sky-300"}>{notice}</span>
        </div>
      </div>

      <div className={`flex min-h-0 flex-1 gap-2 ${wide ? "flex-row" : "flex-col"}`}>
        {/* Keypad column */}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="grid grid-cols-5 gap-1.5">
            {MEMORY_KEYS.map((k) => (
              <button key={k} className={smallBtn} disabled={(k === "MR" || k === "MC") && memory === null} onClick={() => { press(k); focusRoot(); }}>
                {k}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {FUNC_KEYS.map((k) => (
              <button key={k} className={smallBtn} disabled={k === "Ans" && ans === null} title={k === "CE" ? t("入力中の数だけ消す") : undefined} onClick={() => { press(k); focusRoot(); }}>
                {k}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <button className={smallBtn} onClick={() => { applyTax(true); focusRoot(); }}>{t("税込")}（{taxRate}%）</button>
            <button className={smallBtn} onClick={() => { applyTax(false); focusRoot(); }}>{t("税抜")}（{taxRate}%）</button>
            <button className={smallBtn} title={t("パーセント")} onClick={() => { press("%"); focusRoot(); }}>%</button>
          </div>
          <div className="grid flex-1 grid-cols-4 gap-2">
            {MAIN_KEYS.map((k) => (
              <button
                key={k}
                className={
                  cb
                    ? `rounded-full py-1 text-lg font-medium shadow-sm ring-1 ring-[#dadce0] ${
                        k === "="
                          ? "bg-[#1a73e8] text-white ring-[#1a73e8] hover:bg-[#1765cc]"
                          : "÷×−+".includes(k) || k === "%"
                            ? "bg-[#d3e3fd] text-[#0b57d0] hover:bg-[#c2d7fb]"
                            : k === "C"
                              ? "bg-[#f9dedc] text-[#b3261e] ring-[#f2b8b5] hover:bg-[#f2b8b5]"
                              : "bg-white text-[#202124] hover:bg-[#f0f4f9]"
                      }`
                    : `rounded-xl text-lg font-medium ${
                        k === "="
                          ? "bg-sky-600 text-white hover:bg-sky-500"
                          : "÷×−+".includes(k) || k === "%"
                            ? "bg-white/15 text-sky-200 hover:bg-white/25"
                            : k === "C"
                              ? "bg-rose-500/20 text-rose-200 hover:bg-rose-500/30"
                              : "bg-white/5 text-slate-800 dark:text-slate-100 hover:bg-white/10"
                      }`
                }
                onClick={() => { press(k); focusRoot(); }}
              >
                {k}
              </button>
            ))}
          </div>
        </div>

        {/* Tabbed panel: history / favorites / percent / settings */}
        <div className={cb ? `flex min-h-0 shrink-0 flex-col rounded-3xl bg-white p-3 shadow-sm ring-1 ring-[#dadce0] ${wide ? "w-60" : "max-h-56 w-full"}` : `flex min-h-0 shrink-0 flex-col rounded-2xl bg-black/25 p-2 ${wide ? "w-60" : "max-h-56 w-full"}`}>
          <div className="mb-2 flex gap-1">
            <button className={tabBtn(tab === "history")} onClick={() => setTab("history")}>{t("履歴")}</button>
            <button className={tabBtn(tab === "fav")} onClick={() => setTab("fav")}>{t("お気に入り")}</button>
            <button className={tabBtn(tab === "percent")} onClick={() => setTab("percent")}>{t("割合計算")}</button>
            <button className={tabBtn(tab === "settings")} onClick={() => setTab("settings")}>{t("設定")}</button>
          </div>
          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
            {tab === "history" && (
              <>
                {history.length === 0 && <p className={cb ? "px-1 py-2 text-xs text-[#5f6368]" : "px-1 py-2 text-xs text-slate-500"}>{t("履歴がありません")}</p>}
                {history.map((h, i) => renderHistoryItem(h, i, false))}
                {history.length > 0 && (() => {
                  const nums = history.map((h) => Number(h.result)).filter((n) => isFinite(n));
                  const sum = nums.reduce((a, b) => a + b, 0);
                  const avg = nums.length > 0 ? sum / nums.length : 0;
                  return (
                    <p className={cb ? "px-1 pt-1 text-xs text-[#5f6368]" : "px-1 pt-1 text-xs text-slate-500 dark:text-slate-400"}>
                      {t("履歴の合計")}: {formatNumber(String(roundValue(sum, decimals)), settings.separator)} ／ {t("履歴の平均")}: {formatNumber(String(roundValue(avg, decimals)), settings.separator)}
                    </p>
                  );
                })()}
                {history.length > 0 && (
                  <div className="flex gap-1 pt-1">
                    <button className={cb ? "flex-1 rounded-full bg-[#f0f4f9] px-2 py-1 text-xs text-[#202124] ring-1 ring-[#dadce0] hover:bg-[#d3e3fd]" : "flex-1 rounded-full bg-white/5 px-2 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-white/15"} onClick={() => void copyText(history.map((h) => h.expr + " = " + h.result).join("\n"))}>
                      {t("履歴をすべてコピー")}
                    </button>
                    <button className={cb ? "flex-1 rounded-full bg-[#f0f4f9] px-2 py-1 text-xs text-[#202124] ring-1 ring-[#dadce0] hover:bg-[#d3e3fd]" : "flex-1 rounded-full bg-white/5 px-2 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-white/15"} onClick={() => void copyText(["expr,result", ...history.map((h) => [`"${h.expr.replaceAll('"', '""')}"`, `"${h.result.replaceAll('"', '""')}"`].join(","))].join("\n"))}>
                      {t("履歴をCSVでコピー")}
                    </button>
                    <button className={cb ? "flex-1 rounded-full bg-[#f0f4f9] px-2 py-1 text-xs text-[#5f6368] ring-1 ring-[#dadce0] hover:bg-[#d3e3fd]" : "flex-1 rounded-full bg-white/5 px-2 py-1 text-xs text-slate-500 dark:text-slate-400 hover:bg-white/15"} onClick={() => setHistory([])}>
                      {t("消去")}
                    </button>
                  </div>
                )}
              </>
            )}
            {tab === "fav" && (
              <>
                <button className={cb ? "w-full rounded-full bg-[#d3e3fd] px-2 py-1.5 text-xs text-[#0b57d0] hover:bg-[#c2d7fb]" : "w-full rounded-xl bg-sky-600/25 px-2 py-1.5 text-xs text-sky-100 hover:bg-sky-600/40"} onClick={saveCurrentFavorite}>
                  {t("現在の結果をお気に入りに保存")}
                </button>
                {favorites.length === 0 && <p className={cb ? "px-1 py-2 text-xs text-[#5f6368]" : "px-1 py-2 text-xs text-slate-500"}>{t("お気に入りがありません")}</p>}
                {favorites.map((h, i) => renderHistoryItem(h, i, true))}
              </>
            )}
            {tab === "percent" && (
              <div className="space-y-2 px-1 py-1">
                <label className={cb ? "block text-xs text-[#5f6368]" : "block text-xs text-slate-500 dark:text-slate-400"}>
                  {t("元の数")}
                  <input value={pctBase} onChange={(e) => setPctBase(e.target.value)} inputMode="decimal" className={cb ? "mt-1 w-full rounded-xl bg-[#f0f4f9] px-2 py-1.5 font-mono text-sm text-[#202124] outline-none ring-1 ring-[#dadce0] focus:ring-[#1a73e8]" : "mt-1 w-full rounded-lg bg-white/10 px-2 py-1.5 font-mono text-sm text-white outline-none focus:ring-2 focus:ring-sky-400"} />
                </label>
                <label className={cb ? "block text-xs text-[#5f6368]" : "block text-xs text-slate-500 dark:text-slate-400"}>
                  {t("割合（%）")}
                  <input value={pctRate} onChange={(e) => setPctRate(e.target.value)} inputMode="decimal" className={cb ? "mt-1 w-full rounded-xl bg-[#f0f4f9] px-2 py-1.5 font-mono text-sm text-[#202124] outline-none ring-1 ring-[#dadce0] focus:ring-[#1a73e8]" : "mt-1 w-full rounded-lg bg-white/10 px-2 py-1.5 font-mono text-sm text-white outline-none focus:ring-2 focus:ring-sky-400"} />
                </label>
                <button className={cb ? "w-full rounded-full bg-[#1a73e8] px-2 py-1.5 text-[12px] font-medium text-white hover:bg-[#1765cc]" : "w-full rounded-xl bg-sky-600 px-2 py-1.5 text-[12px] font-medium text-white hover:bg-sky-500"} onClick={calcPercent}>
                  {t("計算する")}
                </button>
                {pctResult !== null && (
                  <div className={cb ? "rounded-2xl bg-[#f8f9fa] px-2.5 py-2 ring-1 ring-[#dadce0]" : "rounded-xl bg-white/5 px-2.5 py-2"}>
                    <div className={cb ? "text-xs text-[#5f6368]" : "text-xs text-slate-500 dark:text-slate-400"}>{t("結果")}</div>
                    <div className={cb ? "break-all font-mono text-lg text-[#202124]" : "break-all font-mono text-lg text-white"}>{formatNumber(pctResult, settings.separator)}</div>
                    {pctResult !== "Error" && (
                      <button className={cb ? "mt-1.5 rounded-full bg-[#f0f4f9] inline-flex min-h-10 items-center px-2.5 py-2 text-xs focus-visible:ring-2 text-[#202124] ring-1 ring-[#dadce0] hover:bg-[#d3e3fd]" : "mt-1.5 rounded-full bg-white/10 inline-flex min-h-10 items-center px-2.5 py-2 text-xs focus-visible:ring-2 text-slate-700 dark:text-slate-200 hover:bg-white/20"} onClick={() => { setExpr(pctResult); setResult(null); focusRoot(); }}>
                        {t("結果を入力する")}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
            {tab === "settings" && (
              <div className="space-y-3 px-1 py-1">
                <div>
                  <div className={cb ? "mb-1.5 text-xs text-[#5f6368]" : "mb-1.5 text-xs text-slate-500 dark:text-slate-400"}>{t("小数点以下の桁数")}</div>
                  <div className="flex gap-1">
                    <button className={tabBtn(settings.decimals === null)} onClick={() => setSettings((s) => ({ ...s, decimals: null }))}>{t("自動")}</button>
                    {[0, 2, 4, 6].map((d) => (
                      <button key={d} className={tabBtn(settings.decimals === d)} onClick={() => setSettings((s) => ({ ...s, decimals: d }))}>
                        {d}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className={cb ? "mb-1.5 text-xs text-[#5f6368]" : "mb-1.5 text-xs text-slate-500 dark:text-slate-400"}>{t("消費税率")}</div>
                  <div className="flex gap-1">
                    {[8, 10].map((r) => (
                      <button key={r} className={tabBtn(taxRate === r)} onClick={() => setTaxRate(r)}>
                        {r}%
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className={cb ? "text-xs text-[#5f6368]" : "text-xs text-slate-500 dark:text-slate-400"}>{t("桁区切りを表示")}</span>
                  <button className={tabBtn(settings.separator) + " max-w-20"} onClick={() => setSettings((s) => ({ ...s, separator: !s.separator }))}>
                    {settings.separator ? t("オン") : t("オフ")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <p className={cb ? "mt-2 text-center text-xs text-[#5f6368]" : "mt-2 text-center text-xs text-slate-500"}>
        {t("キーボードでも入力できます（Enter = 計算、Backspace = ⌫、Esc = C）")}
      </p>
    </div>
  );
}
