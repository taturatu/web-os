import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { AppHeader, BTN, BTN2, CARD as KIT_CARD, H, IN, LBL, ROOT, SECT as KIT_SECT, SEL, Switch, Tabs, useLocal } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";

import { t } from "../../lib/i18n";
import { evaluateMath } from "../../lib/safeMath";
import "../i18n/pack-calc";
import { I18nText } from "../../components/I18nText";

/* ---------- 共通の小さな部品（このファイル内専用） ---------- */
const CARD = KIT_CARD;
const SECT = KIT_SECT;

function CopyBtn({ text, label }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      className={BTN2}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        } catch { /* ignore */ }
      }}
    >
      {ok ? <I18nText jp={"コピーしました"} /> : (label ?? t("コピー"))}
    </button>
  );
}

/** 入力が落ち着いたら履歴へ自動記録する（連続同一は記録しない） */
function useAutoHist(sig: string, text: string, add: (s: string) => void) {
  const ref = useRef("");
  useEffect(() => {
    if (!sig || sig === ref.current) return;
    const id = setTimeout(() => {
      ref.current = sig;
      add(text);
    }, 900);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
}

const fmtN = (v: number, d = 12): string => {
  if (typeof v !== "number" || !isFinite(v)) return "—";
  const p = 10 ** d;
  return String(Math.round(v * p) / p);
};

function gcd(a: number, b: number): number { return b === 0 ? Math.abs(a) : gcd(b, a % b); }
function lcm(a: number, b: number): number { return a === 0 || b === 0 ? 0 : Math.abs((a / gcd(a, b)) * b); }

/* ---------------- 関数電卓 ---------------- */
type AngleMode = "deg" | "rad" | "grad";

function evalSci(expr: string, mode: AngleMode, ans: number): number {
  const toA = (x: number) => (mode === "deg" ? (x * Math.PI) / 180 : mode === "grad" ? (x * Math.PI) / 200 : x);
  const fromA = (x: number) => (mode === "deg" ? (x * 180) / Math.PI : mode === "grad" ? (x * 200) / Math.PI : x);
  const fact = (x: number): number => {
    if (x < 0 || !Number.isInteger(x) || x > 170) throw new Error("fact");
    let r = 1;
    for (let i = 2; i <= x; i++) r *= i;
    return r;
  };
  const fns: Record<string, (...a: number[]) => number> = {
    sin: (x) => Math.sin(toA(x)), cos: (x) => Math.cos(toA(x)), tan: (x) => Math.tan(toA(x)),
    asin: (x) => fromA(Math.asin(x)), acos: (x) => fromA(Math.acos(x)), atan: (x) => fromA(Math.atan(x)),
    sinh: (x) => Math.sinh(x), cosh: (x) => Math.cosh(x), tanh: (x) => Math.tanh(x),
    asinh: (x) => Math.asinh(x), acosh: (x) => Math.acosh(x), atanh: (x) => Math.atanh(x),
    log: (x) => Math.log10(x), ln: (x) => Math.log(x), log2: (x) => Math.log2(x),
    logb: (b, x) => Math.log(x) / Math.log(b),
    sqrt: (x) => Math.sqrt(x), cbrt: (x) => Math.cbrt(x), abs: (x) => Math.abs(x),
    exp: (x) => Math.exp(x), fact,
    npr: (a, b) => fact(a) / fact(a - b),
    ncr: (a, b) => fact(a) / (fact(b) * fact(a - b)),
  };
  // Safe parser only (lib/safeMath): no code execution from expressions.
  const v = evaluateMath(expr, {
    functions: fns,
    constants: {
      pi: Math.PI, e: Math.E, c: 299792458, g: 9.80665, Na: 6.02214076e23,
      h: 6.62607015e-34, kB: 1.380649e-23, R: 8.314462618, Ans: ans,
    },
  });
  if (typeof v !== "number" || !isFinite(v)) throw new Error("nan");
  return v;
}

export function SciCalcApp() {
  const [form, setForm] = useLocal<{ expr: string; mode?: AngleMode; deg?: boolean }>("webos.scicalc.v1", { expr: "", mode: "deg" });
  const expr = form.expr;
  const mode: AngleMode = form.mode ?? (form.deg === false ? "rad" : "deg");
  const setExpr = (v: string | ((p: string) => string)) => setForm((p) => ({ ...p, expr: typeof v === "function" ? v(p.expr) : v }));
  const setMode = (m: AngleMode) => setForm((p) => ({ ...p, mode: m }));
  const [result, setResult] = useState<string>("");
  const [ans, setAns] = useLocal("webos.scicalc.ans", 0);
  const [history, setHistory] = useLocal<{ expr: string; result: string }[]>("webos.scicalc.history", []);
  const [copied, setCopied] = useState(false);
  // 二巡目B01追加（2026-12-03）: メモリ（M+/M-/MR/MC）。保存は新規キーのみ追加。
  const [memory, setMemory] = useLocal("webos.scicalc.memory.v1", 0);

  const warn = useMemo(() => {
    const e = expr;
    if (!e.trim()) return "";
    let bal = 0;
    for (const ch of e) { if (ch === "(") bal++; if (ch === ")") bal--; if (bal < 0) return t("閉じ括弧が多すぎます"); }
    if (bal > 0) return t("括弧が閉じていません");
    if (/[+\-*/^%]\s*$/.test(e)) return t("式の最後が演算子になっています");
    return "";
  }, [expr]);

  const preview = useMemo(() => {
    if (!expr.trim() || warn) return "";
    try { return fmtN(evalSci(expr, mode, ans)); } catch { return ""; }
  }, [expr, mode, ans, warn]);

  const currentValue = useMemo(() => {
    const src = result && result !== t("エラー") ? result : preview;
    const v = parseFloat(src);
    return Number.isFinite(v) ? v : null;
  }, [result, preview]);

  const calc = () => {
    try {
      const v = evalSci(expr, mode, ans);
      const out = fmtN(v);
      setResult(out);
      setAns(v);
      if (expr.trim()) setHistory((p) => [{ expr, result: out }, ...p.filter((h) => h.expr !== expr)].slice(0, 20));
    } catch { setResult(t("エラー")); }
  };
  const copyResult = async () => {
    if (!result || result === t("エラー")) return;
    try { await navigator.clipboard.writeText(result); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  };
  const fnKeys = ["sin(", "cos(", "tan(", "asin(", "acos(", "atan(", "sinh(", "cosh(", "tanh(", "ln(", "log(", "log2(", "logb(", "sqrt(", "cbrt(", "abs(", "exp(", "fact(", "npr(", "ncr("];
  const numKeys = ["7", "8", "9", "/", "(", "4", "5", "6", "*", ")", "1", "2", "3", "-", "^", "0", ".", "pi", "+", "Ans"];
  const consts: [string, string][] = [
    [t("光速"), "c"], [t("重力加速度"), "g"], [t("アボガドロ数"), "Na"],
    [t("プランク定数"), "h"], [t("ボルツマン定数"), "kB"], [t("気体定数"), "R"],
  ];
  return (
    <div className={ROOT}>
      <AppHeader title={t("関数電卓")} />
      {/* 結果を主役にしたディスプレイカード */}
      <div className={`${CARD} flex flex-col gap-1`}>
        <input
          className="w-full bg-transparent font-mono text-base text-slate-800 dark:text-slate-200 outline-none"
          value={expr}
          onChange={(e) => setExpr(e.target.value)}
          placeholder={t("例: sin(30)+sqrt(16)^2")}
          onKeyDown={(e) => e.key === "Enter" && calc()}
        />
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="font-mono text-3xl font-bold text-emerald-600 dark:text-emerald-300">{result ? `= ${result}` : preview ? <span className="text-xl text-slate-500 dark:text-slate-400">≈ {preview}</span> : <span className="text-xl text-slate-600">0</span>}</div>
          <Tabs value={mode} onChange={(v) => setMode(v as AngleMode)} items={(["deg", "rad", "grad"] as AngleMode[]).map((m) => ({ value: m, label: m.toUpperCase() }))} />
        </div>
        {warn && <div className="text-xs text-amber-600 dark:text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> {warn}</div>}
        {!warn && preview && !result && <div className="text-xs text-slate-500">{t("入力中の途中結果プレビュー")}</div>}
        <div className="flex flex-wrap gap-2 pt-1">
          <button className={BTN} onClick={calc}>{t("= 計算")}</button>
          <button className={BTN2} onClick={() => setExpr((p) => p + "Ans")}>{t("Ansを挿入")}</button>
          <button className={BTN2} onClick={copyResult} disabled={!result}>{copied ? <I18nText jp={"コピーしました"} /> : t("結果をコピー")}</button>
          <button className={BTN2} onClick={() => setExpr((p) => p.slice(0, -1))}>⌫</button>
          <button className={BTN2} onClick={() => { setExpr(""); setResult(""); }}>C</button>
          {result && result !== t("エラー") && (
            <button className={BTN2} onClick={() => { setExpr(result); setResult(""); }}>{t("結果から続ける")}</button>
          )}
        </div>
        {/* メモリ（二巡目B01追加） */}
        <div className="flex flex-wrap items-center gap-1 pt-1">
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">M = {fmtN(memory)}</span>
          <button className={BTN2} onClick={() => setMemory(0)}>MC</button>
          <button className={BTN2} onClick={() => setExpr((p) => p + fmtN(memory))}>MR</button>
          <button className={BTN2} disabled={currentValue === null} onClick={() => currentValue !== null && setMemory((p) => p + currentValue)}>M+</button>
          <button className={BTN2} disabled={currentValue === null} onClick={() => currentValue !== null && setMemory((p) => p - currentValue)}>M-</button>
        </div>
      </div>
      {/* クイック演算（二巡目B01追加） */}
      <div>
        <div className={SECT}>{t("クイック演算")}</div>
        <div className="mt-1 flex flex-wrap gap-1">
          {[["x²", "^2"], ["x³", "^3"], ["10^x", "10^("], ["1/x", "1/("], ["√x", "sqrt("], ["x!", "fact("]].map(([label, ins]) => (
            <button key={label} className={`${BTN2} font-mono`} onClick={() => setExpr((p) => p + ins)}>{label}</button>
          ))}
        </div>
      </div>
      {/* 定数パレット */}
      <div>
        <div className={SECT}>{t("物理定数パレット")}</div>
        <div className="mt-1 flex flex-wrap gap-1">
          {consts.map(([label, sym]) => (
            <button key={sym} className={BTN2} onClick={() => setExpr((p) => p + sym)}>{label} {sym}</button>
          ))}
        </div>
      </div>
      {/* キーパッド：関数と数字を分離 */}
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <div className={SECT}>{t("関数")}</div>
          <div className="mt-1 grid grid-cols-4 gap-1">
            {fnKeys.map((k) => (
              <button key={k} className={`${BTN2} px-1 font-mono text-xs`} onClick={() => setExpr((p) => p + k)}>{k}</button>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">{t("npr(n,r)は順列、ncr(n,r)は組み合わせ、logb(底,数)は底を指定する対数、fact(n)は階乗です")}</p>
        </div>
        <div>
          <div className={SECT}>{t("数字・演算子")}</div>
          <div className="mt-1 grid grid-cols-5 gap-1">
            {numKeys.map((k) => (
              <button key={k} className={BTN2} onClick={() => setExpr((p) => p + k)}>{k}</button>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">{t("角度は DEG / RAD / GRAD を切り替えられます。式と角度モードは自動保存されます")}</p>
        </div>
      </div>
      {/* 履歴（個別削除つき） */}
      {history.length > 0 && (
        <div className={CARD}>
          <div className="flex items-center gap-2">
            <span className={SECT}>{t("計算履歴")}</span>
            <button className="text-xs text-rose-400" onClick={() => setHistory([])}>{t("消去")}</button>
          </div>
          <div className="mt-2 flex flex-col gap-1">
            {history.map((h, i) => (
              <div key={i} className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
                <button className="flex-1 text-left font-mono text-xs hover:text-sky-300" onClick={() => setExpr(h.expr)}>
                  {h.expr} = <span className="text-emerald-300">{h.result}</span>
                </button>
                <CopyBtn text={`${h.expr} = ${h.result}`} />
                <button className="px-1 text-xs text-rose-400" aria-label={t("削除")} onClick={() => setHistory((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- 進数変換 ---------------- */
const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";
function parseBase(s: string, base: number): bigint | null {
  const raw = s.trim().toLowerCase();
  if (!raw) return null;
  let neg = false;
  let str = raw;
  if (str.startsWith("-")) { neg = true; str = str.slice(1); }
  if (!str) return null;
  let v = 0n;
  const B = BigInt(base);
  for (const ch of str) {
    const d = DIGITS.indexOf(ch);
    if (d < 0 || d >= base) return null;
    v = v * B + BigInt(d);
  }
  return neg ? -v : v;
}
function group4(s: string): string {
  const neg = s.startsWith("-");
  const body = neg ? s.slice(1) : s;
  const parts: string[] = [];
  for (let i = body.length; i > 0; i -= 4) parts.unshift(body.slice(Math.max(0, i - 4), i));
  return (neg ? "-" : "") + parts.join(" ");
}

export function BaseConvApp() {
  const [form, setForm] = useLocal("webos.baseconv.v2", { val: "255", base: 10, outBase: 36, width: 16, grouped: false });
  const { val, base, outBase, width, grouped } = form;
  const [opB, setOpB] = useState("15");
  const [shiftN, setShiftN] = useState("1");
  const [opResult, setOpResult] = useState<string>("");
  const [arithResult, setArithResult] = useState<string>("");
  const [history, setHistory] = useLocal<string[]>("webos.baseconv.history", []);

  const parsed = useMemo(() => parseBase(val, base), [val, base]);
  const invalidChars = useMemo(() => {
    const valid = DIGITS.slice(0, base);
    const bad = new Set<string>();
    for (const ch of val.trim().toLowerCase()) {
      if (ch === "-" || ch === " ") continue;
      if (!valid.includes(ch)) bad.add(ch);
    }
    return [...bad];
  }, [val, base]);

  useAutoHist(
    parsed !== null ? `${val}|${base}` : "",
    parsed !== null ? `${val} (${base}${t("進数")}) = ${parsed.toString(10)}` : "",
    (s) => setHistory((p) => [s, ...p.filter((x) => x !== s)].slice(0, 15))
  );

  const bases = [2, 8, 10, 16, ...(outBase >= 2 && outBase <= 36 && ![2, 8, 10, 16].includes(outBase) ? [outBase] : [])];
  const disp = (v: bigint, b: number) => {
    const s = v.toString(b);
    return b === 2 && grouped ? group4(s) : s;
  };
  const mask = (1n << BigInt(width)) - 1n;
  const unsigned = parsed !== null ? parsed & mask : 0n;
  const bits: number[] = [];
  for (let i = width - 1; i >= 0; i--) bits.push(Number((unsigned >> BigInt(i)) & 1n));
  const toggleBit = (idx: number) => {
    if (parsed === null) return;
    const shift = BigInt(width - 1 - idx);
    const next = unsigned ^ (1n << shift);
    setForm((p) => ({ ...p, val: next.toString(10), base: 10 }));
  };
  const doOp = (op: string) => {
    if (parsed === null) return;
    const b = parseBase(opB, base);
    const n = Math.max(0, parseInt(shiftN) || 0);
    let r: bigint | null = null;
    if (op === "NOT") r = ~parsed & mask;
    else if (b === null) r = null;
    else if (op === "AND") r = parsed & b;
    else if (op === "OR") r = parsed | b;
    else if (op === "XOR") r = parsed ^ b;
    else if (op === "SHL") r = parsed << BigInt(n);
    else if (op === "SHR") r = parsed >> BigInt(n);
    setOpResult(r === null ? t("エラー") : `${op} → ${r.toString(10)} (${t("2進数：")} ${r.toString(2)})`);
  };

  return (
    <div className={ROOT}>
      <AppHeader title={t("進数変換")} />
      <div className={`${CARD} flex flex-col gap-3`}>
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <label className={LBL}>{t("値")}<input className={`${IN} font-mono`} value={val} onChange={(e) => setForm((p) => ({ ...p, val: e.target.value }))} /></label>
          <label className={LBL}>{t("入力の進数")}<select className={SEL} value={base} onChange={(e) => setForm((p) => ({ ...p, base: parseInt(e.target.value) }))}>{Array.from({ length: 35 }, (_, i) => i + 2).map((b) => <option key={b} value={b}>{b}{t("進数")}</option>)}</select></label>
          <label className={LBL}>{t("追加で表示する進数")}<select className={SEL} value={outBase} onChange={(e) => setForm((p) => ({ ...p, outBase: parseInt(e.target.value) }))}>{Array.from({ length: 35 }, (_, i) => i + 2).map((b) => <option key={b} value={b}>{b}{t("進数")}</option>)}</select></label>
          <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
            <Switch checked={grouped} onChange={(v) => setForm((p) => ({ ...p, grouped: v }))} label={t("2進数を4桁区切りで表示")} />
            {t("2進数を4桁区切りで表示")}
          </label>
        </div>
        {invalidChars.length > 0 && <p className="text-xs text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> {t("この進数では使えない文字： {chars}", { "chars": invalidChars.join(" ") })}</p>}
        {parsed === null && invalidChars.length === 0 && <p className="text-rose-300">{t("その進数では解釈できません")}</p>}
        {parsed !== null && (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              {bases.map((b) => (
                <div key={b} className="rounded-xl bg-slate-100 dark:bg-slate-900/60 p-2 ring-1 ring-slate-300 dark:ring-slate-700">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500 dark:text-slate-400">{b}{t("進数")}{b === 2 ? `（${parsed.toString(2).replace("-", "").length} ${t("桁）")}` : ""}</span>
                    <CopyBtn text={disp(parsed, b)} />
                  </div>
                  <div className="mt-1 break-all font-mono text-base phone-scroll-x">{disp(parsed, b)}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <CopyBtn text={bases.map((b) => `${b}: ${parsed.toString(b)}`).join("\n")} label={t("全部コピー")} />
              <span className="text-xs text-slate-500">{t("負数もそのまま変換できます")}</span>
            </div>
            {/* 2の補数 */}
            <div className="text-sm">
              <span className="text-slate-500 dark:text-slate-400">{t("2の補数（{w}ビット）", { "w": width })}：</span>
              <span className="font-mono">{unsigned.toString(2).padStart(width, "0")}</span>
            </div>
            {/* ビットグリッド */}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className={SECT}>{t("ビットグリッド（クリックで反転）")}</span>
                <select className={SEL} value={width} onChange={(e) => setForm((p) => ({ ...p, width: parseInt(e.target.value) }))}>
                  {[8, 16, 32].map((w) => <option key={w} value={w}>{w} bit</option>)}
                </select>
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {bits.map((bit, i) => (
                  <button key={i} onClick={() => toggleBit(i)} className={`h-9 w-7 rounded-lg font-mono text-sm ring-1 ${bit ? "bg-sky-600 text-white ring-sky-400" : "bg-slate-900 text-slate-500 dark:text-slate-400 ring-slate-300 dark:ring-slate-700"}`}>{bit}</button>
                ))}
              </div>
            </div>
            {/* ビット演算 */}
            <div>
              <div className={SECT}>{t("ビット演算")}</div>
              <div className="mt-1 flex flex-wrap items-center gap-2 phone-stack">
                <label className={LBL}>{t("相手の値（同じ進数）")}<input className={`${IN} font-mono`} value={opB} onChange={(e) => setOpB(e.target.value)} /></label>
                <label className={LBL}>{t("シフト量")}<input className={`${IN} w-20`} type="number" value={shiftN} onChange={(e) => setShiftN(e.target.value)} /></label>
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {["AND", "OR", "XOR", "NOT", "SHL", "SHR"].map((op) => (
                  <button key={op} className={BTN2} onClick={() => doOp(op)}>{op}</button>
                ))}
              </div>
              {opResult && (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm text-emerald-300">{opResult}</span>
                  <CopyBtn text={opResult} />
                </div>
              )}
            </div>
            {/* 基数演算（二巡目B01追加 2026-12-03）: 同じ進数の相手値との四則演算 */}
            <div>
              <div className={SECT}>{t("基数演算（相手の値と四則演算）")}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {(["+", "-", "*", "/"] as const).map((op) => (
                  <button key={op} className={BTN2} onClick={() => {
                    const b = parseBase(opB, base);
                    if (b === null || (op === "/" && b === 0n)) { setArithResult(t("エラー")); return; }
                    const r = op === "+" ? parsed + b : op === "-" ? parsed - b : op === "*" ? parsed * b : parsed / b;
                    setArithResult(`${parsed.toString(base)} ${op} ${b.toString(base)} = ${r.toString(base)} (${base}${t("進数")}／10${t("進数")} ${r.toString(10)})`);
                  }}>{op}</button>
                ))}
              </div>
              {arithResult && (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="break-all font-mono text-sm text-emerald-300">{arithResult}</span>
                  <CopyBtn text={arithResult} />
                </div>
              )}
            </div>
            {/* BCD／グレイコード（二巡目B01追加 2026-12-03） */}
            <div>
              <div className={SECT}>{t("BCD・グレイコード")}</div>
              {parsed >= 0n ? (
                <div className="mt-1 flex flex-col gap-1 break-all font-mono text-xs">
                  <div>BCD: {parsed.toString(10).split("").map((d) => parseInt(d, 10).toString(2).padStart(4, "0")).join(" ")}</div>
                  <div>{t("グレイコード（2進数）")}: {(() => { const g = parsed ^ (parsed >> 1n); return g.toString(2); })()}</div>
                  <div>{t("グレイコード→10進数")}: {(() => { let g = parsed; let n = 0n; while (g > 0n) { n ^= g; g >>= 1n; } return n.toString(10); })()}</div>
                </div>
              ) : <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("負数ではBCD・グレイコードは表示しません")}</p>}
            </div>
          </>
        )}
      </div>
      {/* 変換表 */}
      <div className={CARD}>
        <div className={SECT}>{t("0〜255 変換表")}</div>
        <div className="mt-2 grid max-h-56 grid-cols-2 gap-x-4 gap-y-0.5 overflow-auto font-mono text-xs sm:grid-cols-3">
          {Array.from({ length: 256 }, (_, i) => (
            <button key={i} className="text-left hover:text-sky-300" onClick={() => setForm((p) => ({ ...p, val: String(i), base: 10 }))}>
              {i} = {i.toString(2).padStart(8, "0")} / {i.toString(16).toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      {history.length > 0 && (
        <div className={CARD}>
          <div className="flex items-center gap-2">
            <span className={SECT}>{t("変換履歴")}</span>
            <span className="text-xs text-slate-500">{t("タップで復元")}</span>
            <button className="text-xs text-rose-400" onClick={() => setHistory([])}>{t("消去")}</button>
          </div>
          <div className="mt-1 flex flex-col gap-1 font-mono text-xs">
            {history.map((h, i) => {
              // 履歴は「{値} ({進数}進数) = {10進数}」形式。値と進数を抜き出して入力へ復元する
              const m = /^(.+?) \((\d+)[^)]*\) = /.exec(h);
              return (
                <div key={i} className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
                  {m ? (
                    <button
                      className="flex-1 text-left hover:text-sky-300"
                      title={t("タップで復元")}
                      onClick={() => setForm((p) => ({ ...p, val: m[1], base: parseInt(m[2], 10) }))}
                    >
                      {h}
                    </button>
                  ) : (
                    <span className="flex-1">{h}</span>
                  )}
                  <button className="px-1 text-rose-400" aria-label={t("削除")} onClick={() => setHistory((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <p className="text-xs text-slate-500">{t("入力は自動保存されます")}</p>
    </div>
  );
}

/* ---------------- ローマ数字 ---------------- */
const ROMAN: [number, string][] = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
const OVER = "̅";
function toRoman(n: number): string {
  let out = "";
  for (const [v, s] of ROMAN) while (n >= v) { out += s; n -= v; }
  return out;
}
function toRomanExt(n: number): string {
  if (n <= 3999) return toRoman(n);
  const hi = Math.floor(n / 1000), lo = n % 1000;
  const hiR = toRoman(hi).split("").map((ch) => ch + OVER).join("");
  return hiR + (lo > 0 ? toRoman(lo) : "");
}
function fromRoman(s: string): number | null {
  let n = 0, i = 0;
  const up = s.toUpperCase();
  while (i < up.length) {
    const two = up.slice(i, i + 2);
    const m2 = ROMAN.find(([, sym]) => sym === two);
    const m1 = ROMAN.find(([, sym]) => sym === up[i]);
    if (m2 && two.length === 2) { n += m2[0]; i += 2; }
    else if (m1) { n += m1[0]; i += 1; }
    else return null;
  }
  return n;
}
/** 上線（×1000）つき拡張表記を含むパース。{hi, lo} に分ける */
function parseRomanExt(s: string): number | null {
  const chars = [...s.toUpperCase()];
  let hi = "", lo = "", i = 0;
  while (i < chars.length) {
    if (chars[i + 1] === OVER) { hi += chars[i]; i += 2; }
    else { lo += chars[i]; i += 1; }
  }
  if (!hi && !lo) return null;
  const hv = hi ? fromRoman(hi) : 0;
  const lv = lo ? fromRoman(lo) : 0;
  if (hv === null || lv === null) return null;
  return hv * 1000 + lv;
}
function romanTokens(s: string): { sym: string; val: number }[] {
  const up = s.toUpperCase().replaceAll(OVER, "");
  const out: { sym: string; val: number }[] = [];
  let i = 0;
  while (i < up.length) {
    const two = up.slice(i, i + 2);
    const m2 = ROMAN.find(([, sym]) => sym === two);
    const m1 = ROMAN.find(([, sym]) => sym === up[i]);
    if (m2 && two.length === 2) { out.push({ sym: two, val: m2[0] }); i += 2; }
    else if (m1) { out.push({ sym: up[i], val: m1[0] }); i += 1; }
    else return [];
  }
  return out;
}
function romanBreakdown(n: number): { sym: string; val: number }[] {
  const out: { sym: string; val: number }[] = [];
  let rest = n;
  for (const [v, s] of ROMAN) while (rest >= v) { out.push({ sym: s, val: v }); rest -= v; }
  return out;
}

/* 二巡目追加（2026-12-04）: 4択クイズの問題生成 */
export interface RomanQuiz4 { target: number; choices: string[]; picked: string; score: number; total: number; msg: string }
function makeRomanQuiz4(): RomanQuiz4 {
  const target = 1 + Math.floor(Math.random() * 3999);
  const cand = new Set<number>();
  const deltas = [1, -1, 10, -10, 100, -100, 2, -2, 5, 50];
  let guard = 0;
  while (cand.size < 3 && guard++ < 60) {
    const v = target + deltas[Math.floor(Math.random() * deltas.length)];
    if (v >= 1 && v <= 3999 && v !== target) cand.add(v);
    if (cand.size < 3 && Math.random() < 0.3) {
      const r = 1 + Math.floor(Math.random() * 3999);
      if (r !== target) cand.add(r);
    }
  }
  const choices = [target, ...cand].sort(() => Math.random() - 0.5).map((v) => toRoman(v));
  return { target, choices, picked: "", score: 0, total: 0, msg: "" };
}

export function RomanApp() {
  const [form, setForm] = useLocal("webos.roman.v2", { num: "2026", rom: "MMXXVI", lower: false });
  // 二巡目追加（2026-12-04）: 範囲一覧の範囲指定と4択クイズ（保存キーは新規、既存形式は不変）
  const [range, setRange] = useLocal("webos.roman.range.v1", { start: "1", end: "50" });
  const [quiz4, setQuiz4] = useLocal<RomanQuiz4>("webos.roman.quiz4.v1", makeRomanQuiz4());
  const { num, rom, lower } = form;
  const setNum = (v: string) => setForm((p) => ({ ...p, num: v }));
  const setRom = (v: string) => setForm((p) => ({ ...p, rom: v }));
  const [history, setHistory] = useLocal<string[]>("webos.roman.history", []);
  const [quiz, setQuiz] = useLocal("webos.roman.quiz", { target: 2026, answer: "", score: 0, streak: 0, msg: "" });
  const n = parseInt(num);
  const nValid = !isNaN(n) && n >= 1 && n <= 3999999;
  const romanOut = nValid ? toRomanExt(n) : "";
  const shownRoman = lower ? romanOut.toLowerCase() : romanOut;
  const rVal = parseRomanExt(rom);
  const canonical = rVal !== null && rVal > 0 ? toRomanExt(rVal) : "";
  const romClean = rom.toUpperCase().replace(/\s/g, "");
  const isCanonical = canonical !== "" && canonical.replaceAll(OVER, "̅") === romClean || canonical === romClean;
  const notes: string[] = [];
  if (rVal !== null && rVal > 0 && !isCanonical) notes.push(t("正しい表記は {correct} です", { "correct": canonical }));
  if (/(I{4,}|X{4,}|C{4,}|M{4,})/.test(romClean.replaceAll(OVER, ""))) notes.push(t("同じ記号は最大3回まで続けます"));
  if (/(VV|LL|DD)/.test(romClean)) notes.push(t("V・L・D は重ねて書きません"));
  const tokens = romanTokens(rom);
  const thisYear = new Date().getFullYear();
  // 範囲一覧（二巡目追加 2026-12-04）: 開始〜終了を指定して生成（幅は最大501個）
  const rStart = parseInt(range.start, 10);
  const rEnd = parseInt(range.end, 10);
  const rangeOk = Number.isFinite(rStart) && Number.isFinite(rEnd) && rStart >= 1 && rEnd >= rStart && rEnd <= 3999999 && rEnd - rStart <= 500;
  const rangeList = rangeOk ? Array.from({ length: rEnd - rStart + 1 }, (_, i) => rStart + i) : [];

  useAutoHist(
    nValid ? `n${n}` : "",
    nValid ? `${n} → ${romanOut}` : "",
    (s) => setHistory((p) => [s, ...p.filter((x) => x !== s)].slice(0, 15))
  );

  const newQuiz = () => {
    const target = 1 + Math.floor(Math.random() * 3999);
    setQuiz((p) => ({ ...p, target, answer: "", msg: "" }));
  };
  const checkQuiz = () => {
    const ok = quiz.answer.trim().toUpperCase() === toRoman(quiz.target);
    setQuiz((p) => ({
      ...p,
      score: p.score + (ok ? 1 : 0),
      streak: ok ? p.streak + 1 : 0,
      msg: ok ? t("正解！") : t("答えは {ans} でした", { "ans": toRoman(p.target) }),
    }));
  };

  return (
    <div className={ROOT}>
      <AppHeader title={t("ローマ数字変換")} />
      <div className="grid gap-3 md:grid-cols-2">
        <div className={`${CARD} flex flex-col gap-2`}>
          <label className={LBL}>{t("数字（1〜3999999）")}<input className={IN} type="number" value={num} onChange={(e) => setNum(e.target.value)} /></label>
          <div className="flex flex-wrap gap-1">
            {[thisYear, thisYear + 1, 2000, 1900, 500, 100].map((y) => (
              <button key={y} className={BTN2} onClick={() => setNum(String(y))}>{y}{y === thisYear ? t("（今年）") : y === thisYear + 1 ? t("（来年）") : ""}</button>
            ))}
          </div>
          <div className="break-all font-mono text-2xl">{nValid ? shownRoman : <span className="text-base text-rose-300">{t("範囲外です")}</span>}</div>
          {nValid && <div><CopyBtn text={romanOut} label={t("結果をコピー")} /></div>}
          {nValid && n > 3999 && <p className="text-xs text-slate-500 dark:text-slate-400">{t("4000以上は上線（ビンキュラム）で表します。上線の付いた記号は1000倍です")}</p>}
          {nValid && (
            <div>
              <div className={SECT}>{t("桁ごとの分解")}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {romanBreakdown(n).map((tk, i) => (
                  <span key={i} className="rounded-lg bg-slate-100 dark:bg-slate-900/70 px-2 py-1 font-mono text-xs ring-1 ring-slate-300 dark:ring-slate-700">{tk.val} = {tk.sym}</span>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className={`${CARD} flex flex-col gap-2`}>
          <label className={LBL}>{t("ローマ数字")}<input className={`${IN} font-mono`} value={rom} onChange={(e) => setRom(e.target.value)} /></label>
          <div className="font-mono text-2xl">{rVal !== null && rVal > 0 ? rVal : <span className="text-base text-rose-300">{t("解釈できません")}</span>}</div>
          {rVal !== null && rVal > 0 && <div><CopyBtn text={String(rVal)} label={t("結果をコピー")} /></div>}
          {tokens.length > 0 && (
            <div>
              <div className={SECT}>{t("記号ごとの値")}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {tokens.map((tk, i) => (
                  <span key={i} className="rounded-lg bg-slate-100 dark:bg-slate-900/70 px-2 py-1 font-mono text-xs ring-1 ring-slate-300 dark:ring-slate-700">{tk.sym} = {tk.val}</span>
                ))}
              </div>
            </div>
          )}
          {notes.length > 0 && (
            <div className="rounded-xl bg-amber-100 dark:bg-amber-900/30 p-2 text-xs text-amber-800 dark:text-amber-200 ring-1 ring-amber-300 dark:ring-amber-700/50">
              <div className="font-semibold">{t("表記の指摘")}</div>
              {notes.map((m, i) => <div key={i}>・{m}</div>)}
            </div>
          )}
        </div>
      </div>
      <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
        <Switch checked={lower} onChange={(v) => setForm((p) => ({ ...p, lower: v }))} label={t("小文字で表示する")} />
        {t("小文字で表示する")}
      </label>
      {/* クイズ */}
      <div className={CARD}>
        <div className="flex flex-wrap items-center gap-2">
          <span className={SECT}>{t("ローマ数字クイズ")}</span>
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("スコア {score}／連続正解 {streak}", { "score": quiz.score, "streak": quiz.streak })}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 phone-stack">
          <span className="font-mono text-xl">{quiz.target}</span>
          <span>{t("をローマ数字で書くと？")}</span>
          <input className={`${IN} font-mono`} value={quiz.answer} onChange={(e) => setQuiz((p) => ({ ...p, answer: e.target.value }))} onKeyDown={(e) => e.key === "Enter" && checkQuiz()} />
          <button className={BTN} onClick={checkQuiz}>{t("答え合わせ")}</button>
          <button className={BTN2} onClick={newQuiz}>{t("次の問題")}</button>
        </div>
        {quiz.msg && <div className="mt-1 text-sm text-emerald-300">{quiz.msg}</div>}
      </div>
      {/* 4択クイズ（二巡目追加 2026-12-04） */}
      <div className={CARD}>
        <div className="flex flex-wrap items-center gap-2">
          <span className={SECT}>{t("4択クイズ")}</span>
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("スコア {score}／{total}問", { "score": quiz4.score, "total": quiz4.total })}</span>
          <button className={`${BTN2} ml-auto`} onClick={() => setQuiz4((p) => ({ ...makeRomanQuiz4(), score: p.score, total: p.total }))}>{t("次の問題")}</button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="font-mono text-xl">{quiz4.target}</span>
          <span>{t("をローマ数字で書くと？")}</span>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {quiz4.choices.map((c) => {
            const isAnswer = c === toRoman(quiz4.target);
            const picked = quiz4.picked === c;
            return (
              <button
                key={c}
                className={`rounded-xl px-3 py-2 font-mono text-sm ring-1 ${quiz4.picked ? (isAnswer ? "bg-emerald-500/20 ring-emerald-400" : picked ? "bg-rose-500/20 ring-rose-400" : "bg-slate-100 dark:bg-slate-900/60 ring-slate-300 dark:ring-slate-700") : "bg-slate-100 dark:bg-slate-900/60 ring-slate-300 dark:ring-slate-700 hover:ring-sky-400"}`}
                onClick={() => {
                  if (quiz4.picked) return;
                  setQuiz4((p) => ({ ...p, picked: c, total: p.total + 1, score: p.score + (isAnswer ? 1 : 0), msg: isAnswer ? t("正解！") : t("答えは {ans} でした", { "ans": toRoman(p.target) }) }));
                }}
              >
                {c}
              </button>
            );
          })}
        </div>
        {quiz4.msg && <div className="mt-1 text-sm text-emerald-300">{quiz4.msg}</div>}
      </div>
      {/* 一覧表 */}
      <div className={CARD}>
        <div className={SECT}>{t("1〜100 一覧表")}</div>
        <div className="mt-2 grid max-h-56 grid-cols-2 gap-x-4 gap-y-0.5 overflow-auto font-mono text-xs sm:grid-cols-4">
          {Array.from({ length: 100 }, (_, i) => (
            <button key={i} className="text-left hover:text-sky-300" onClick={() => setNum(String(i + 1))}>{i + 1} = {toRoman(i + 1)}</button>
          ))}
        </div>
      </div>
      {/* 範囲一覧表（二巡目追加 2026-12-04） */}
      <div className={CARD}>
        <div className={SECT}>{t("範囲一覧表")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("開始")}<input className={`${IN} w-28 font-mono`} type="number" value={range.start} onChange={(e) => setRange((p) => ({ ...p, start: e.target.value }))} /></label>
          <label className={LBL}>{t("終了")}<input className={`${IN} w-28 font-mono`} type="number" value={range.end} onChange={(e) => setRange((p) => ({ ...p, end: e.target.value }))} /></label>
          {rangeOk && <CopyBtn text={rangeList.map((v) => `${v} = ${toRomanExt(v)}`).join("\n")} label={t("一覧をコピー")} />}
        </div>
        {!rangeOk && <p className="mt-1 text-xs text-amber-300">{t("1〜3999999の範囲で、終了は開始以上・幅は501個までで指定してください")}</p>}
        {rangeOk && (
          <div className="mt-2 grid max-h-56 grid-cols-2 gap-x-4 gap-y-0.5 overflow-auto font-mono text-xs sm:grid-cols-4">
            {rangeList.map((v) => (
              <button key={v} className="text-left hover:text-sky-300" onClick={() => setNum(String(v))}>{v} = {toRomanExt(v)}</button>
            ))}
          </div>
        )}
      </div>
      {history.length > 0 && (
        <div className={CARD}>
          <div className="flex items-center gap-2">
            <span className={SECT}>{t("変換履歴")}</span>
            <span className="text-xs text-slate-500">{t("タップで復元")}</span>
            <button className="text-xs text-rose-400" onClick={() => setHistory([])}>{t("消去")}</button>
          </div>
          <div className="mt-1 flex flex-col gap-1 font-mono text-xs">
            {history.map((h, i) => {
              const m = /^(\d+)\s*→/.exec(h);
              return (
                <div key={i} className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
                  <button
                    className="flex-1 text-left hover:text-sky-300"
                    onClick={() => { if (m) setNum(m[1]); }}
                  >
                    {h}
                  </button>
                  <button className="px-1 text-rose-400" aria-label={t("削除")} onClick={() => setHistory((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- 分数計算 ---------------- */
type FracItem = { w: string; n: string; d: string };
function fracValue(f: FracItem): { n: number; d: number } | null {
  const den = f.d.trim() === "" ? 1 : parseInt(f.d);
  const num = parseInt(f.n) || 0;
  const wRaw = f.w.trim();
  const w = wRaw === "" ? 0 : parseInt(wRaw);
  if (isNaN(den) || isNaN(w) || den === 0) return null;
  const sgn = wRaw.startsWith("-") ? -1 : 1;
  const n = sgn * (Math.abs(w) * Math.abs(den) + num);
  const d = Math.abs(den);
  return { n, d };
}
function simplify(n: number, d: number): { n: number; d: number } {
  if (d < 0) { n = -n; d = -d; }
  const g = gcd(n, d) || 1;
  return { n: n / g, d: d / g };
}
function fracText(f: { n: number; d: number }): string {
  const s = simplify(f.n, f.d);
  if (s.d === 1) return String(s.n);
  const whole = Math.trunc(s.n / s.d);
  const rem = Math.abs(s.n) % s.d;
  return whole !== 0 && rem !== 0 ? `${s.n}/${s.d} (${whole} ${rem}/${s.d})` : `${s.n}/${s.d}`;
}
function FractionInput({ v, set, onRemove }: { v: FracItem; set: (x: FracItem) => void; onRemove?: () => void }) {
  return (
    <div className="flex items-start gap-1">
      <div className="flex flex-col items-center gap-1">
        <span className="text-[10px] text-slate-500">{t("整数部")}</span>
        <input className={`${IN} w-14 text-center`} value={v.w} placeholder="0" onChange={(e) => set({ ...v, w: e.target.value })} />
      </div>
      <div className="flex flex-col items-center gap-1">
        <span className="text-[10px] text-slate-500">{t("分数部")}</span>
        <input className={`${IN} w-14 text-center`} value={v.n} onChange={(e) => set({ ...v, n: e.target.value })} />
        <div className="h-px w-14 bg-slate-400" />
        <input className={`${IN} w-14 text-center`} value={v.d} onChange={(e) => set({ ...v, d: e.target.value })} />
      </div>
      {onRemove && <button className="mt-5 px-1 text-xs text-rose-400" onClick={onRemove}><LucideGlyph name="x" size={13} /></button>}
    </div>
  );
}

export function FractionApp() {
  const [form, setForm] = useLocal<{ items: FracItem[]; ops: string[] }>("webos.fraction.v2", {
    items: [{ w: "", n: "1", d: "2" }, { w: "", n: "1", d: "3" }],
    ops: ["+"],
  });
  const { items, ops } = form;
  const [powN, setPowN] = useState("2");
  const [decIn, setDecIn] = useState("0.375");
  // 二巡目追加（2026-12-02）: 循環小数→分数／分数の並べ替え比較／結果の引き継ぎ
  const [rep, setRep] = useLocal("webos.fraction.rep.v1", { whole: "0", nonRep: "", rep: "3" });
  const [sortText, setSortText] = useLocal("webos.fraction.sort.v1", "1/2, 2/3, 3/5, 5/8");
  const [history, setHistory] = useLocal<string[]>("webos.fraction.history", []);
  // 改善ラウンド2追加: 履歴タップコピーのフィードバック用
  const [copiedIx, setCopiedIx] = useState(-1);
  const setItem = (i: number, v: FracItem) => setForm((p) => ({ ...p, items: p.items.map((x, j) => (j === i ? v : x)) }));
  const setOp = (i: number, v: string) => setForm((p) => ({ ...p, ops: p.ops.map((x, j) => (j === i ? v : x)) }));
  const addItem = () => setForm((p) => p.items.length >= 4 ? p : { items: [...p.items, { w: "", n: "1", d: "2" }], ops: [...p.ops, "+"] });
  const removeItem = (i: number) => setForm((p) => p.items.length <= 2 ? p : { items: p.items.filter((_, j) => j !== i), ops: p.ops.filter((_, j) => j !== Math.min(i, p.ops.length - 1)) });

  const calc = useMemo(() => {
    const vals = items.map(fracValue);
    if (vals.some((v) => v === null)) return null;
    const vs = vals as { n: number; d: number }[];
    let acc = vs[0];
    const steps: string[] = [];
    for (let i = 0; i < ops.length; i++) {
      const b = vs[i + 1];
      const op = ops[i];
      if (op === "+" || op === "-") {
        const L = lcm(acc.d, b.d);
        const an = acc.n * (L / acc.d);
        const bn = b.n * (L / b.d);
        steps.push(`${t("通分すると")} ${acc.n}/${acc.d} ${op} ${b.n}/${b.d} → ${an}/${L} ${op} ${bn}/${L}`);
        const rn = op === "+" ? an + bn : an - bn;
        const g = gcd(rn, L) || 1;
        steps.push(`${t("計算すると")} ${rn}/${L}` + (g > 1 ? ` → ${t("約分すると")} ${rn / g}/${L / g}（÷${g}）` : ""));
        acc = simplify(rn, L);
      } else if (op === "*") {
        const rn = acc.n * b.n, rd = acc.d * b.d;
        const g = gcd(rn, rd) || 1;
        steps.push(`${t("計算すると")} ${acc.n}×${b.n} / ${acc.d}×${b.d} = ${rn}/${rd}` + (g > 1 ? ` → ${t("約分すると")} ${rn / g}/${rd / g}（÷${g}）` : ""));
        acc = simplify(rn, rd);
      } else {
        if (b.n === 0) return null;
        const rn = acc.n * b.d, rd = acc.d * b.n;
        steps.push(`${t("逆数をかける")} ${acc.n}/${acc.d} × ${b.d}/${b.n} = ${rn}/${rd}`);
        acc = simplify(rn, rd);
      }
    }
    return { result: acc, steps, first: vs[0], second: vs[1] };
  }, [items, ops]);

  const decApprox = useMemo(() => {
    const x = parseFloat(decIn);
    if (isNaN(x)) return null;
    let best = { n: Math.round(x), d: 1, err: Math.abs(x - Math.round(x)) };
    for (let d = 1; d <= 1000; d++) {
      const n = Math.round(x * d);
      const err = Math.abs(x - n / d);
      if (err < best.err) best = { n, d, err };
      if (err === 0) break;
    }
    return { ...simplify(best.n, best.d), err: best.err };
  }, [decIn]);

  // 循環小数 0.[nonRep](rep) を正確な分数にする: x = W + A/10^m + B/(10^m*(10^k-1))
  const repResult = useMemo(() => {
    const w = parseInt(rep.whole) || 0;
    const aDigits = rep.nonRep.replace(/\D/g, "");
    const bDigits = rep.rep.replace(/\D/g, "");
    if (!bDigits) return null;
    const m = aDigits.length, k = bDigits.length;
    const A = aDigits ? parseInt(aDigits) : 0;
    const B = parseInt(bDigits);
    const den = 10 ** m * (10 ** k - 1);
    const num = w * den + A * (10 ** k - 1) + B;
    return simplify(num, den);
  }, [rep]);
  const sortList = useMemo(() => {
    const out: { text: string; v: number; f: { n: number; d: number } }[] = [];
    for (const part of sortText.split(/[,、\s]+/).map((x) => x.trim()).filter(Boolean)) {
      const mm = /^(-?\d+)\/(\d+)$/.exec(part);
      if (mm) { const f = simplify(parseInt(mm[1]), parseInt(mm[2])); out.push({ text: part, v: f.n / f.d, f }); continue; }
      const dec = parseFloat(part);
      if (Number.isFinite(dec)) out.push({ text: part, v: dec, f: { n: Math.round(dec * 10000), d: 10000 } });
    }
    return out.sort((x, y) => x.v - y.v);
  }, [sortText]);
  const carryResult = () => {
    if (!calc) return;
    const r = simplify(calc.result.n, calc.result.d);
    const whole = Math.trunc(r.n / r.d);
    const rem = Math.abs(r.n) % r.d;
    setItem(0, { w: whole !== 0 && rem !== 0 ? String(whole) : "", n: String(whole !== 0 && rem !== 0 ? rem : r.n), d: String(whole !== 0 && rem !== 0 ? r.d : r.d) });
  };

  const sig = calc ? items.map((f) => `${f.w}|${f.n}|${f.d}`).join(";") + ops.join("") : "";
  useAutoHist(sig, calc ? `${items.map((f, i) => (i ? ` ${ops[i - 1]} ` : "") + fracText(fracValue(f) ?? { n: 0, d: 1 })).join("")} = ${fracText(calc.result)}` : "", (s) => setHistory((p) => [s, ...p.filter((x) => x !== s)].slice(0, 15)));

  const pow = parseInt(powN);
  return (
    <div className={ROOT}>
      <AppHeader title={t("分数計算")} />
      <div className={`${CARD} flex flex-col gap-3`}>
        <div className="flex flex-wrap items-start gap-2 phone-scroll-x">
          {items.map((f, i) => (
            <div key={i} className="flex items-start gap-2">
              {i > 0 && (
                <select className={`${SEL} mt-6`} value={ops[i - 1]} onChange={(e) => setOp(i - 1, e.target.value)}>
                  {["+", "-", "*", "/"].map((o) => <option key={o}>{o}</option>)}
                </select>
              )}
              <FractionInput v={f} set={(v) => setItem(i, v)} onRemove={items.length > 2 ? () => removeItem(i) : undefined} />
            </div>
          ))}
          {items.length < 4 && <button className={`${BTN2} mt-6`} onClick={addItem}>{t("＋ 分数を追加")}</button>}
        </div>
        {calc ? (
          <>
            <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-slate-100 dark:bg-slate-900/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
              <span className="text-2xl">=</span>
              <div className="text-center">
                <div className="text-2xl">{calc.result.n}</div>
                <div className="h-px w-16 bg-slate-300" />
                <div className="text-2xl">{calc.result.d}</div>
              </div>
              <div className="text-sm text-slate-600 dark:text-slate-300">
                <div>{fracText(calc.result)}</div>
                <div>{t("小数：")} {fmtN(calc.result.n / calc.result.d, 10)}</div>
                <div>{t("パーセント：")} {fmtN((calc.result.n / calc.result.d) * 100, 6)}%</div>
                <div>{t("逆数：")} {calc.result.n === 0 ? "—" : fracText({ n: calc.result.d, d: calc.result.n })}</div>
              </div>
              <CopyBtn text={fracText(calc.result)} label={t("結果をコピー")} />
              <button className={BTN2} onClick={carryResult}>{t("結果を1つ目に引き継ぐ")}</button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-slate-500 dark:text-slate-400">{t("累乗：")}</span>
              <span>(</span><span>{fracText(calc.result)}</span><span>)^</span>
              <input className={`${IN} w-16`} type="number" value={powN} onChange={(e) => setPowN(e.target.value)} />
              <span>= {isNaN(pow) ? "—" : fracText({ n: Math.pow(calc.result.n, pow), d: Math.pow(calc.result.d, pow) })}</span>
            </div>
            {calc.first && calc.second && (
              <div className="text-sm text-slate-600 dark:text-slate-300">
                {t("大小比較：")} {fracText(calc.first)} {calc.first.n * calc.second.d > calc.second.n * calc.first.d ? ">" : calc.first.n * calc.second.d < calc.second.n * calc.first.d ? "<" : "="} {fracText(calc.second)}
                <span className="text-slate-500">（{t("差は")} {fracText(simplify(calc.first.n * calc.second.d - calc.second.n * calc.first.d, calc.first.d * calc.second.d))}）</span>
              </div>
            )}
            <div>
              <div className={SECT}>{t("計算の手順")}</div>
              <div className="mt-1 flex flex-col gap-1 text-sm text-slate-600 dark:text-slate-300">
                {calc.steps.map((s, i) => <div key={i} className="rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 font-mono text-xs ring-1 ring-slate-300 dark:ring-slate-700">{s}</div>)}
              </div>
            </div>
          </>
        ) : <span className="text-sm text-rose-300">{t("計算できません（分母の0・0での割り算・文字入力など）")}</span>}
      </div>
      {/* 小数→分数 */}
      <div className={CARD}>
        <div className={SECT}>{t("小数から分数へ（近似変換）")}</div>
        <div className="mt-2 flex flex-wrap items-center gap-2 phone-stack">
          <input className={`${IN} font-mono`} value={decIn} onChange={(e) => setDecIn(e.target.value)} placeholder="0.375" />
          <span>→</span>
          <span className="font-mono text-lg">{decApprox ? fracText(decApprox) : "—"}</span>
          {decApprox && <span className="text-xs text-slate-500 dark:text-slate-400">{t("誤差")} {decApprox.err.toExponential(2)}</span>}
          {decApprox && <CopyBtn text={fracText(decApprox)} />}
        </div>
      </div>
      {/* 循環小数→分数（二巡目追加） */}
      <div className={CARD}>
        <div className={SECT}>{t("循環小数から分数へ")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2 phone-stack">
          <label className={LBL}>{t("整数部")}<input className={`${IN} w-20`} value={rep.whole} onChange={(e) => setRep((p) => ({ ...p, whole: e.target.value }))} /></label>
          <span className="pb-2 font-mono text-lg">.</span>
          <label className={LBL}>{t("循環しない部分")}<input className={`${IN} w-24 font-mono`} value={rep.nonRep} onChange={(e) => setRep((p) => ({ ...p, nonRep: e.target.value }))} placeholder="12" /></label>
          <label className={LBL}>{t("循環する部分")}<input className={`${IN} w-24 font-mono`} value={rep.rep} onChange={(e) => setRep((p) => ({ ...p, rep: e.target.value }))} placeholder="3" /></label>
          <span className="pb-1 font-mono text-lg">= {repResult ? fracText(repResult) : "—"}</span>
          {repResult && <span className="pb-1 text-xs text-slate-500 dark:text-slate-400">{t("小数：")} {fmtN(repResult.n / repResult.d, 10)}</span>}
          {repResult && <CopyBtn text={fracText(repResult)} />}
        </div>
        <p className="mt-1 text-xs text-slate-500">{t("例：0.333… は 整数部0・循環しない部分なし・循環する部分3 で 1/3 になります")}</p>
      </div>
      {/* 分数の並べ替え比較（二巡目追加） */}
      <div className={CARD}>
        <div className={SECT}>{t("分数の並べ替え・比較")}</div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input className={`${IN} min-w-48 flex-1 font-mono`} value={sortText} onChange={(e) => setSortText(e.target.value)} placeholder="1/2, 2/3, 3/5" />
        </div>
        {sortList.length > 0 && (
          <div className="mt-2">
            <CopyBtn text={sortList.map((x) => x.text).join(", ")} label={t("一覧をコピー")} />
          </div>
        )}
        {sortList.length > 0 ? (
          <div className="mt-2 flex flex-wrap items-center gap-1 font-mono text-sm">
            {sortList.map((x, i) => (
              <span key={i} className="flex items-center gap-1">
                {i > 0 && <span className="text-slate-500">＜</span>}
                <span className="rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">{x.text}（{fmtN(x.v, 6)}）</span>
              </span>
            ))}
          </div>
        ) : <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{t("「1/2」の形式でカンマ区切りで入力してください")}</p>}
      </div>
      {history.length > 0 && (
        <div className={CARD}>
          <div className="flex items-center gap-2">
            <span className={SECT}>{t("計算履歴")}</span>
            <span className="text-xs text-slate-500">{t("タップでコピー")}</span>
            <button className="text-xs text-rose-400" onClick={() => setHistory([])}>{t("消去")}</button>
          </div>
          <div className="mt-1 flex flex-col gap-1 font-mono text-xs">
            {history.map((h, i) => (
              <div key={i} className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
                <button
                  className="flex-1 text-left"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(h);
                      setCopiedIx(i);
                      setTimeout(() => setCopiedIx(-1), 1500);
                    } catch { /* clipboard unavailable */ }
                  }}
                >
                  {copiedIx === i ? <I18nText jp={"コピーしました"} /> : h}
                </button>
                <button className="px-1 text-rose-400" aria-label={t("削除")} onClick={() => setHistory((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
        </div>
      )}
      <p className="text-xs text-slate-500">{t("入力は自動保存されます")}</p>
    </div>
  );
}

/* ---------------- 二次方程式 ---------------- */
export function EquationApp() {
  const phone = usePhoneLayout();
  const [form, setForm] = useLocal("webos.equation.v1", { a: "1", b: "-3", c: "2" });
  const { a, b, c } = form;
  const setA = (v: string) => setForm((p) => ({ ...p, a: v }));
  const setB = (v: string) => setForm((p) => ({ ...p, b: v }));
  const setC = (v: string) => setForm((p) => ({ ...p, c: v }));
  const [zoom, setZoom] = useState(8);
  const [history, setHistory] = useLocal<string[]>("webos.equation.history", []);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const A = parseFloat(a) || 0, B = parseFloat(b) || 0, C = parseFloat(c) || 0;
  const f = (v: number) => fmtN(v, 6);

  const r = useMemo(() => {
    if (A === 0) {
      if (B === 0) return { kind: "const" as const, msg: C === 0 ? t("すべての実数が解です") : t("解はありません") };
      const x = -C / B;
      return { kind: "linear" as const, msg: `x = ${f(x)}`, x, steps: [`${B}x + (${C}) = 0`, `${B}x = ${-C}`, `x = ${f(x)}`] };
    }
    const D = B * B - 4 * A * C;
    const vx = -B / (2 * A), vy = A * vx * vx + B * vx + C;
    const steps = [
      t("解の公式： x = (-b ± √(b² - 4ac)) / 2a"),
      `x = (${f(-B)} ± √(${f(B)}² - 4×${f(A)}×${f(C)})) / ${f(2 * A)}`,
      `x = (${f(-B)} ± √${f(D)}) / ${f(2 * A)}`,
    ];
    let factorization = "";
    if (D >= 0) {
      const sq = Math.sqrt(D);
      if (Number.isInteger(sq)) {
        const r1 = simplify(-B + sq, 2 * A), r2 = simplify(-B - sq, 2 * A);
        const fac = (rr: { n: number; d: number }) => rr.d === 1 ? `(x ${rr.n >= 0 ? "-" : "+"} ${Math.abs(rr.n)})` : `(${rr.d}x ${rr.n >= 0 ? "-" : "+"} ${Math.abs(rr.n)})`;
        factorization = `${A === 1 ? "" : f(A)}${fac(r1)}${fac(r2)} = 0`;
      }
    }
    if (D < 0) {
      const re = -B / (2 * A), im = Math.sqrt(-D) / (2 * A);
      return { kind: "quad" as const, D, vx, vy, steps, factorization, x1: undefined as number | undefined, x2: undefined as number | undefined, check1: undefined as number | undefined, check2: undefined as number | undefined, msg: t("判別式 D = {D} < 0（実数解なし）", { "D": D }), complex: t("複素数解： x = {re} ± {im}i", { "re": f(re), "im": f(Math.abs(im)) }), dNote: t("D < 0 のとき、グラフは x 軸と交わらず、実数解はありません") };
    }
    const x1 = (-B + Math.sqrt(D)) / (2 * A), x2 = (-B - Math.sqrt(D)) / (2 * A);
    return {
      kind: "quad" as const, D, vx, vy, steps, factorization, x1, x2,
      msg: D === 0 ? t("重解 x = {x1}", { "x1": f(x1) }) : `x = ${f(x1)}, ${f(x2)}`,
      dNote: D === 0 ? t("D = 0 のとき、グラフは x 軸に接し、解は1つ（重解）です") : t("D > 0 のとき、グラフは x 軸と2点で交わり、解は2つあります"),
      check1: A * x1 * x1 + B * x1 + C,
      check2: A * x2 * x2 + B * x2 + C,
    };
  }, [a, b, c]);

  // グラフ描画
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const W = cv.width, Hh = cv.height;
    ctx.clearRect(0, 0, W, Hh);
    const cx = A !== 0 ? -B / (2 * A) : 0;
    const xMin = cx - zoom, xMax = cx + zoom;
    const yAt = (x: number) => A * x * x + B * x + C;
    let yMin = Infinity, yMax = -Infinity;
    for (let i = 0; i <= 60; i++) { const y = yAt(xMin + ((xMax - xMin) * i) / 60); if (isFinite(y)) { yMin = Math.min(yMin, y); yMax = Math.max(yMax, y); } }
    if (!isFinite(yMin)) { yMin = -10; yMax = 10; }
    if (yMax - yMin < 4) { const m = (yMax + yMin) / 2; yMin = m - 2; yMax = m + 2; }
    const pad = (yMax - yMin) * 0.15; yMin -= pad; yMax += pad;
    const X = (x: number) => ((x - xMin) / (xMax - xMin)) * W;
    const Y = (y: number) => Hh - ((y - yMin) / (yMax - yMin)) * Hh;
    ctx.strokeStyle = "#334155"; ctx.lineWidth = 1;
    ctx.beginPath();
    if (0 >= xMin && 0 <= xMax) { ctx.moveTo(X(0), 0); ctx.lineTo(X(0), Hh); }
    if (0 >= yMin && 0 <= yMax) { ctx.moveTo(0, Y(0)); ctx.lineTo(W, Y(0)); }
    ctx.stroke();
    ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const x = xMin + ((xMax - xMin) * i) / 120;
      const px = X(x), py = Y(yAt(x));
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    if (A !== 0) {
      const vx = -B / (2 * A);
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath(); ctx.arc(X(vx), Y(yAt(vx)), 4, 0, Math.PI * 2); ctx.fill();
      if (r.kind === "quad" && r.D >= 0 && r.x1 !== undefined) {
        ctx.fillStyle = "#34d399";
        for (const rx of [r.x1, r.x2 ?? r.x1]) { ctx.beginPath(); ctx.arc(X(rx), Y(0), 4, 0, Math.PI * 2); ctx.fill(); }
      }
    }
  }, [A, B, C, zoom, r]);

  const sig = r.kind !== "const" ? `${a}|${b}|${c}` : "";
  useAutoHist(sig, `${a}x² + ${b}x + ${c} = 0 → ${r.msg}`, (s) => setHistory((p) => [s, ...p.filter((x) => x !== s)].slice(0, 15)));

  const slider = (label: string, v: string, set: (s: string) => void) => (
    <label className={LBL}>{label}
      <input className={IN} type="number" value={v} onChange={(e) => set(e.target.value)} />
      <input type="range" min={-10} max={10} step={0.5} value={parseFloat(v) || 0} onChange={(e) => set(e.target.value)} className="w-full accent-sky-500" />
    </label>
  );

  return (
    <div className={ROOT}>
      <AppHeader title={t("二次方程式ソルバー（ax²+bx+c=0）")} />
      <div className={`grid gap-3 ${phone ? "" : "md:grid-cols-2"}`}>
        <div className={`${CARD} flex flex-col gap-3`}>
          <div className={`grid gap-2 ${phone ? "grid-cols-1" : "grid-cols-3"}`}>
            {slider("a", a, setA)}
            {slider("b", b, setB)}
            {slider("c", c, setC)}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("例題：")}</span>
            {([
              { label: t("解が2つ"), a: "1", b: "-3", c: "2" },
              { label: t("重解"), a: "1", b: "2", c: "1" },
              { label: t("実数解なし"), a: "1", b: "0", c: "1" },
              { label: t("一次方程式"), a: "0", b: "2", c: "-6" },
            ]).map((p) => (
              <button key={p.label} className={BTN2} onClick={() => setForm({ a: p.a, b: p.b, c: p.c })}>{p.label}</button>
            ))}
          </div>
          <div className="rounded-2xl bg-slate-100 dark:bg-slate-900/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
            <div className="text-lg font-semibold">{r.msg}</div>
            {"complex" in r && r.complex && <div className="font-mono text-violet-300">{r.complex}</div>}
            {"D" in r && r.D !== undefined && <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t("判別式 D =")}{r.D}</div>}
            {"dNote" in r && r.dNote && <div className="text-xs text-slate-500 dark:text-slate-400">{r.dNote}</div>}
          </div>
          {r.kind === "quad" && (
            <div className="text-sm text-slate-600 dark:text-slate-300">
              <div>{t("頂点：")} ({f(r.vx)}, {f(r.vy)})／{t("軸：")} x = {f(r.vx)}</div>
              <div>{t("頂点形式：")} y = {f(A)}(x {r.vx >= 0 ? "-" : "+"} {f(Math.abs(r.vx))})² {r.vy >= 0 ? "+" : "-"} {f(Math.abs(r.vy))}</div>
              <div>{t("y切片：")} {f(C)}／{A > 0 ? t("下に凸") : t("上に凸")}</div>
              {r.factorization && <div>{t("因数分解：")} <span className="font-mono">{r.factorization}</span></div>}
              {!r.factorization && r.D >= 0 && <div className="text-slate-500">{t("きれいな形には因数分解できません")}</div>}
              <div>
                {t("解と係数の関係：")} α + β = {f(-B / A)}／αβ = {f(C / A)}
                {r.x1 !== undefined && r.x2 !== undefined && (
                  <span className="text-xs text-slate-500 dark:text-slate-400">（{t("検算：")} {f(r.x1)} + {f(r.x2)} = {f(r.x1 + r.x2)}／{f(r.x1)} × {f(r.x2)} = {f(r.x1 * r.x2)}）</span>
                )}
              </div>
              {r.x1 !== undefined && (
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t("検算：")} x={f(r.x1)} → {f(r.check1 ?? 0)}／x={f(r.x2 ?? r.x1)} → {f(r.check2 ?? 0)}（0{t("なら正解")}）
                </div>
              )}
            </div>
          )}
          {r.kind === "linear" && <div className="text-sm text-emerald-300">{t("a = 0 なので一次方程式として解きました")}</div>}
          <div>
            <CopyBtn text={`${a}x² + ${b}x + ${c} = 0 → ${r.msg}`} label={t("結果をコピー")} />
          </div>
        </div>
        <div className={`${CARD} flex flex-col gap-2`}>
          <div className="flex items-center justify-between">
            <span className={SECT}>{t("放物線グラフ")}</span>
            <div className="flex gap-1">
              <button className={BTN2} onClick={() => setZoom((z) => Math.max(2, z / 2))}>＋</button>
              <button className={BTN2} onClick={() => setZoom((z) => Math.min(64, z * 2))}>−</button>
            </div>
          </div>
          <canvas ref={canvasRef} width={340} height={260} className="w-full rounded-xl bg-slate-900/60 ring-1 ring-slate-300 dark:ring-slate-700" />
          <p className="text-xs text-slate-500">{t("黄点が頂点、緑点が解（x切片）です。＋/−で表示範囲を変えられます")}</p>
        </div>
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("解の公式のステップ")}</div>
        <div className="mt-1 flex flex-col gap-1 font-mono text-xs text-slate-600 dark:text-slate-300">
          {(r.steps ?? []).map((s, i) => <div key={i} className="rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">{s}</div>)}
          {r.kind === "const" && <div>{r.msg}</div>}
        </div>
      </div>
      {history.length > 0 && (
        <div className={CARD}>
          <div className="flex items-center gap-2">
            <span className={SECT}>{t("計算履歴")}</span>
            <CopyBtn
              text={["a,b,c,result", ...history.map((h) => {
                const m = /^(-?[\d.]+)x² \+ (-?[\d.]+)x \+ (-?[\d.]+) = 0 → (.*)$/.exec(h);
                return m ? `${m[1]},${m[2]},${m[3]},"${m[4].replaceAll('"', '""')}"` : `,,"${h.replaceAll('"', '""')}"`;
              })].join("\n")}
              label={t("履歴をCSVでコピー")}
            />
            <button className="text-xs text-rose-400" onClick={() => setHistory([])}>{t("消去")}</button>
          </div>
          <div className="mt-1 flex flex-col gap-1 font-mono text-xs">
            {history.map((h, i) => {
              const m = /^(-?[\d.]+)x² \+ (-?[\d.]+)x \+ (-?[\d.]+) = 0/.exec(h);
              return (
                <div key={i} className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
                  {m ? (
                    <button className="flex-1 text-left hover:text-sky-300" title={t("タップで係数を復元")} onClick={() => setForm({ a: m[1], b: m[2], c: m[3] })}>{h}</button>
                  ) : (
                    <span className="flex-1">{h}</span>
                  )}
                  <button className="px-1 text-rose-400" aria-label={t("削除")} onClick={() => setHistory((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
                </div>
              );
            })}
          </div>
          <p className="mt-1 text-xs text-slate-500">{t("履歴をタップすると、その方程式の係数を復元します")}</p>
        </div>
      )}
      <p className="text-xs text-slate-500">{t("入力は自動保存されます")}</p>
    </div>
  );
}

/* ---------------- 素数 ---------------- */
function isPrime(n: number): boolean {
  if (n < 2) return false;
  for (let i = 2; i * i <= n; i++) if (n % i === 0) return false;
  return true;
}
function factorize(n: number): string {
  if (n < 2) return "—";
  const parts: string[] = [];
  let x = n;
  for (let p = 2; p * p <= x; p++) {
    let cnt = 0;
    while (x % p === 0) { x /= p; cnt++; }
    if (cnt) parts.push(cnt > 1 ? `${p}^${cnt}` : `${p}`);
  }
  if (x > 1) parts.push(`${x}`);
  return parts.join(" × ");
}
function sieve(limit: number): number[] {
  if (limit < 2) return [];
  const arr = new Uint8Array(limit + 1).fill(1);
  arr[0] = 0; arr[1] = 0;
  for (let i = 2; i * i <= limit; i++) if (arr[i]) for (let j = i * i; j <= limit; j += i) arr[j] = 0;
  const out: number[] = [];
  for (let i = 2; i <= limit; i++) if (arr[i]) out.push(i);
  return out;
}
function divisors(n: number): number[] {
  const out: number[] = [];
  for (let i = 1; i * i <= n; i++) if (n % i === 0) { out.push(i); if (i * i !== n) out.push(n / i); }
  return out.sort((x, y) => x - y);
}
/** BigInt Miller-Rabin（2^64未満で決定的） */
function isPrimeBig(n: bigint): boolean {
  if (n < 2n) return false;
  const small = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n];
  for (const p of small) { if (n === p) return true; if (n % p === 0n) return false; }
  let d = n - 1n, r = 0n;
  while (d % 2n === 0n) { d /= 2n; r++; }
  const powmod = (base: bigint, exp: bigint, mod: bigint): bigint => {
    let res = 1n, b = base % mod;
    while (exp > 0n) { if (exp & 1n) res = (res * b) % mod; b = (b * b) % mod; exp >>= 1n; }
    return res;
  };
  for (const a of [2n, 325n, 9375n, 28178n, 450775n, 9780504n, 1795265022n]) {
    if (a % n === 0n) continue;
    let x = powmod(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    let comp = true;
    for (let i = 0n; i < r - 1n; i++) { x = (x * x) % n; if (x === n - 1n) { comp = false; break; } }
    if (comp) return false;
  }
  return true;
}

export function PrimesApp() {
  const [form, setForm] = useLocal("webos.primes.v2", { n: "97", lo: "10", hi: "50", nth: "10", twinLimit: "100" });
  const { n, lo, hi, nth, twinLimit } = form;
  const set = (k: keyof typeof form) => (v: string) => setForm((p) => ({ ...p, [k]: v }));
  const [history, setHistory] = useLocal<string[]>("webos.primes.history", []);
  const [listCopied, setListCopied] = useState(false);

  const big = useMemo(() => {
    try { return /^\d+$/.test(n.trim()) ? BigInt(n.trim()) : null; } catch { return null; }
  }, [n]);
  const bigOk = big !== null && big <= 10n ** 18n;
  const primeBig = bigOk ? isPrimeBig(big) : null;
  const v = parseInt(n);
  const vOk = !isNaN(v) && v >= 2 && v <= 1e12;

  const rangeList = useMemo(() => {
    const L = parseInt(lo) || 0, H = Math.min(2000000, parseInt(hi) || 0);
    if (H < 2 || H < L) return [];
    return sieve(H).filter((p) => p >= L);
  }, [lo, hi]);
  const piX = useMemo(() => {
    if (!vOk) return null;
    if (v > 5000000) return null;
    return sieve(v).length;
  }, [v, vOk]);
  const nthPrime = useMemo(() => {
    const k = parseInt(nth) || 0;
    if (k < 1 || k > 100000) return null;
    const bound = k < 6 ? 15 : Math.ceil(k * (Math.log(k) + Math.log(Math.log(k)))) + 10;
    const ps = sieve(bound);
    return ps[k - 1] ?? null;
  }, [nth]);
  const twins = useMemo(() => {
    const L = Math.min(100000, parseInt(twinLimit) || 0);
    const ps = sieve(L);
    const setP = new Set(ps);
    return ps.filter((p) => setP.has(p + 2)).map((p) => [p, p + 2] as [number, number]);
  }, [twinLimit]);
  const goldbach = useMemo(() => {
    if (!vOk || v < 4 || v % 2 !== 0) return [];
    const ps = sieve(v);
    const setP = new Set(ps);
    const out: [number, number][] = [];
    for (const p of ps) { if (p > v / 2) break; if (setP.has(v - p)) out.push([p, v - p]); }
    return out.slice(0, 50);
  }, [v, vOk]);
  const prevNext = useMemo(() => {
    if (!vOk) return null;
    let prev: number | null = null, next: number | null = null;
    for (let x = v - 1; x >= 2; x--) if (isPrime(x)) { prev = x; break; }
    for (let x = v + 1; x <= v + 100000; x++) if (isPrime(x)) { next = x; break; }
    return { prev, next };
  }, [v, vOk]);

  useAutoHist(
    bigOk ? `p${n}` : "",
    bigOk ? `${n} → ${primeBig ? t("素数") : t("素数ではない")}` : "",
    (s) => setHistory((p) => [s, ...p.filter((x) => x !== s)].slice(0, 15))
  );

  const copyList = async () => {
    try { await navigator.clipboard.writeText(rangeList.join(", ")); setListCopied(true); setTimeout(() => setListCopied(false), 1500); } catch { /* ignore */ }
  };

  return (
    <div className={ROOT}>
      <AppHeader title={t("素数チェッカー")} />
      <div className={`${CARD} flex flex-col gap-2`}>
        <label className={LBL}>{t("調べる数")}<input className={`${IN} font-mono`} value={n} onChange={(e) => set("n")(e.target.value)} /></label>
        <div className="rounded-2xl bg-slate-100 dark:bg-slate-900/60 p-3 text-center ring-1 ring-slate-300 dark:ring-slate-700">
          {big === null ? <span className="text-slate-500 dark:text-slate-400">{t("数を入力してください")}</span>
            : !bigOk ? <span className="text-rose-300">{t("大きすぎます（10^18 以下にしてください）")}</span>
            : primeBig ? <span className="text-2xl font-bold text-emerald-300">{n} {<I18nText jp={"は素数です"} />}</span>
            : <span className="text-2xl font-bold text-rose-300">{n} {t("は素数ではありません")}</span>}
          <div className="mt-1 text-xs text-slate-500">{t("大きな数は Miller-Rabin 法で高速に判定します")}</div>
        </div>
        {vOk && !isPrime(v) && <div className="text-sm">{t("素因数分解：")}<span className="font-mono">{v} = {factorize(v)}</span></div>}
        {vOk && isPrime(v) && <div className="text-sm text-slate-500 dark:text-slate-400">{t("素因数分解：")}{v}{t("（素数なので分解できません）")}</div>}
        {vOk && (
          <>
            <div className="text-sm">{t("約数の一覧：")} <span className="font-mono">{divisors(v).join(", ")}</span></div>
            {prevNext && (
              <div className="text-sm text-slate-600 dark:text-slate-300">
                {t("前の素数：")} {prevNext.prev ?? "—"}／{t("次の素数：")} {prevNext.next ?? "—"}
                {prevNext.prev && prevNext.next ? <span className="text-slate-500">（{t("素数ギャップ")} {prevNext.next - prevNext.prev}）</span> : null}
              </div>
            )}
            <div className="text-sm">{t("π(x)（{x} 以下の素数の個数）：", { "x": v })} {piX ?? t("範囲が大きすぎます")}</div>
            <div className="text-sm">{isPrime(v) && (isPrime(v + 2) || isPrime(v - 2)) ? t("双子素数の一方です") : t("双子素数の一方ではありません")}</div>
            <div className="text-sm">
              {t("ソフィー・ジェルマン素数：")} {isPrime(v) && isPrime(2 * v + 1) ? t("はい（2p+1 = {m} も素数）", { "m": 2 * v + 1 }) : t("いいえ")}
              ／{t("セクシー素数：")} {isPrime(v) && (isPrime(v + 6) || (v - 6 >= 2 && isPrime(v - 6))) ? t("ペアあり（差が6の素数と組）") : t("ペアなし")}
            </div>
          </>
        )}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className={`${CARD} flex flex-col gap-2`}>
          <div className={SECT}>{t("範囲の素数一覧")}</div>
          <div className="flex flex-wrap items-end gap-2 phone-stack">
            <label className={LBL}>{t("開始")}<input className={`${IN} w-24`} type="number" value={lo} onChange={(e) => set("lo")(e.target.value)} /></label>
            <label className={LBL}>{t("終了")}<input className={`${IN} w-24`} type="number" value={hi} onChange={(e) => set("hi")(e.target.value)} /></label>
            <button className={BTN2} onClick={copyList} disabled={rangeList.length === 0}>{listCopied ? <I18nText jp={"コピーしました"} /> : t("一覧をコピー")}</button>
          </div>
          <div className="max-h-40 overflow-auto text-sm text-slate-600 dark:text-slate-300">
            {rangeList.length} {t("個：")}{rangeList.length === 0 ? t("（その範囲に素数はありません）") : rangeList.slice(0, 500).join(", ")}
          </div>
          {rangeList.length >= 2 && (() => {
            let maxGap = 0, maxGapAt = 0, twinPairs = 0;
            for (let ix = 1; ix < rangeList.length; ix++) {
              const gap = rangeList[ix] - rangeList[ix - 1];
              if (gap > maxGap) { maxGap = gap; maxGapAt = rangeList[ix - 1]; }
              if (gap === 2) twinPairs++;
            }
            const span = rangeList[rangeList.length - 1] - rangeList[0] + 1;
            return (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {t("範囲の統計：")} {t("密度")} {span > 0 ? (rangeList.length / span * 100).toFixed(1) : "0"}%
                ／{t("最大ギャップ")} {maxGap}（{maxGapAt} {t("の次")}）
                ／{t("双子素数ペア")} {twinPairs} {t("組")}
              </div>
            );
          })()}
        </div>
        <div className={`${CARD} flex flex-col gap-2`}>
          <div className={SECT}>{t("n番目の素数")}</div>
          <div className="flex flex-wrap items-end gap-2">
            <label className={LBL}>n<input className={`${IN} w-24`} type="number" value={nth} onChange={(e) => set("nth")(e.target.value)} /></label>
            <span className="font-mono text-xl">{nthPrime ?? "—"}</span>
          </div>
          <div className={SECT}>{t("双子素数（上限つき）")}</div>
          <label className={LBL}>{t("一覧の上限")}<input className={`${IN} w-28`} type="number" value={twinLimit} onChange={(e) => set("twinLimit")(e.target.value)} /></label>
          <div className="max-h-32 overflow-auto font-mono text-xs text-slate-600 dark:text-slate-300">{twins.map(([p, q]) => `(${p}, ${q})`).join("  ")}</div>
        </div>
      </div>
      {vOk && v % 2 === 0 && v >= 4 && (
        <div className={CARD}>
          <div className={SECT}>{t("ゴールドバッハ分割（偶数 = 素数 + 素数）")}</div>
          <div className="mt-1 font-mono text-sm text-slate-600 dark:text-slate-300">{goldbach.map(([p, q]) => `${p}+${q}`).join("、 ") || "—"}</div>
        </div>
      )}
      {history.length > 0 && (
        <div className={CARD}>
          <div className="flex items-center gap-2">
            <span className={SECT}>{t("判定履歴")}</span>
            <span className="text-xs text-slate-500">{t("タップで復元")}</span>
            <CopyBtn text={["n,result", ...history.map((h) => { const parts = h.split(" → "); return parts.length === 2 ? `${parts[0]},"${parts[1].replaceAll('"', '""')}"` : `"${h.replaceAll('"', '""')}",`; })].join("\n")} label={t("履歴をCSVでコピー")} />
            <button className="text-xs text-rose-400" onClick={() => setHistory([])}>{t("消去")}</button>
          </div>
          <div className="mt-1 flex flex-col gap-1 font-mono text-xs">
            {history.map((h, i) => {
              // 履歴は「{数} → {判定結果}」形式。先頭の数を「調べる数」へ復元する
              const restored = h.split(" → ")[0];
              const canRestore = /^\d+$/.test(restored);
              return (
                <div key={i} className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
                  {canRestore ? (
                    <button className="flex-1 text-left hover:text-sky-300" title={t("タップで復元")} onClick={() => set("n")(restored)}>{h}</button>
                  ) : (
                    <span className="flex-1">{h}</span>
                  )}
                  <button className="px-1 text-rose-400" aria-label={t("削除")} onClick={() => setHistory((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- GCD / LCM ---------------- */
function factorMap(n: number): Map<number, number> {
  const m = new Map<number, number>();
  let x = n;
  for (let p = 2; p * p <= x; p++) {
    while (x % p === 0) { m.set(p, (m.get(p) ?? 0) + 1); x /= p; }
  }
  if (x > 1) m.set(x, (m.get(x) ?? 0) + 1);
  return m;
}
function euclidSteps(a: number, b: number): string[] {
  const steps: string[] = [];
  let x = Math.max(a, b), y = Math.min(a, b);
  while (y !== 0) {
    steps.push(`${x} = ${y} × ${Math.floor(x / y)} + ${x % y}`);
    const r = x % y;
    x = y; y = r;
  }
  steps.push(`→ GCD = ${x}`);
  return steps;
}
function extGcd(a: number, b: number): { g: number; x: number; y: number } {
  let oldR = a, r = b, oldS = 1, s = 0, oldT = 0, tt = 1;
  while (r !== 0) {
    const q = Math.floor(oldR / r);
    [oldR, r] = [r, oldR - q * r];
    [oldS, s] = [s, oldS - q * s];
    [oldT, tt] = [tt, oldT - q * tt];
  }
  return { g: oldR, x: oldS, y: oldT };
}

export function GcdLcmApp() {
  const [form, setForm] = useLocal<{ nums: string[] }>("webos.gcdlcm.v2", { nums: ["24", "36"] });
  const { nums } = form;
  const [history, setHistory] = useLocal<string[]>("webos.gcdlcm.history", []);
  const [practice, setPractice] = useLocal("webos.gcdlcm.practice", { x: 24, y: 36, ansG: "", ansL: "", score: 0, msg: "" });
  const [frac, setFrac] = useLocal("webos.gcdlcm.frac.v1", { a: "3", b: "4", c: "5", d: "6" });
  const setNum = (i: number, v: string) => setForm((p) => ({ ...p, nums: p.nums.map((x, j) => (j === i ? v : x)) }));
  const addNum = () => setForm((p) => (p.nums.length >= 8 ? p : { nums: [...p.nums, ""] }));
  const removeNum = (i: number) => setForm((p) => (p.nums.length <= 2 ? p : { nums: p.nums.filter((_, j) => j !== i) }));
  const clearAll = () => setForm({ nums: ["", ""] });

  const vals = nums.map((s) => Math.abs(parseInt(s) || 0)).filter((v) => v > 0);
  const g = vals.length ? vals.reduce((acc, v) => gcd(acc, v)) : 0;
  const l = vals.length ? vals.reduce((acc, v) => lcm(acc, v)) : 0;
  const fmaps = vals.map(factorMap);
  const primesSet = [...new Set(fmaps.flatMap((m) => [...m.keys()]))].sort((x, y) => x - y);

  useAutoHist(
    vals.length >= 2 ? vals.join(",") : "",
    vals.length >= 2 ? `${vals.join(", ")} → GCD ${g} / LCM ${l}` : "",
    (s) => setHistory((p) => [s, ...p.filter((x) => x !== s)].slice(0, 15))
  );

  const newPractice = () => {
    const x = 6 + Math.floor(Math.random() * 90);
    const y = 6 + Math.floor(Math.random() * 90);
    setPractice((p) => ({ ...p, x, y, ansG: "", ansL: "", msg: "" }));
  };
  const checkPractice = () => {
    const ok = parseInt(practice.ansG) === gcd(practice.x, practice.y) && parseInt(practice.ansL) === lcm(practice.x, practice.y);
    setPractice((p) => ({ ...p, score: p.score + (ok ? 1 : 0), msg: ok ? t("正解！") : t("答えは GCD {g}、LCM {l} でした", { "g": gcd(p.x, p.y), "l": lcm(p.x, p.y) }) }));
  };

  return (
    <div className={ROOT}>
      <AppHeader title={t("最大公約数・最小公倍数")} />
      <div className={`${CARD} flex flex-col gap-3`}>
        <div className="flex flex-wrap items-end gap-2">
          {nums.map((v, i) => (
            <label key={i} className={LBL}>{t("数{n}", { "n": i + 1 })}
              <span className="flex items-center gap-1">
                <input className={`${IN} w-24`} type="number" value={v} onChange={(e) => setNum(i, e.target.value)} />
                {nums.length > 2 && <button className="text-xs text-rose-400" onClick={() => removeNum(i)}><LucideGlyph name="x" size={13} /></button>}
              </span>
            </label>
          ))}
          {nums.length < 8 && <button className={BTN2} onClick={addNum}>{t("＋ 数を追加")}</button>}
          <button className={BTN2} onClick={clearAll}>{t("全部クリア")}</button>
        </div>
        {vals.length >= 2 ? (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-2xl bg-slate-100 dark:bg-slate-900/60 p-3 text-center ring-1 ring-slate-300 dark:ring-slate-700">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t("最大公約数（GCD）：")}</div>
                <div className="text-3xl font-bold text-emerald-300">{g}</div>
                {g === 1 && <div className="mt-1 text-xs text-sky-300">{t("互いに素です")}</div>}
              </div>
              <div className="rounded-2xl bg-slate-100 dark:bg-slate-900/60 p-3 text-center ring-1 ring-slate-300 dark:ring-slate-700">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t("最小公倍数（LCM）：")}</div>
                <div className="text-3xl font-bold text-emerald-300">{l}</div>
              </div>
            </div>
            <div><CopyBtn text={`GCD: ${g}\nLCM: ${l}`} label={t("結果をコピー")} /></div>
            {vals.length === 2 && (
              <div className="text-sm text-slate-600 dark:text-slate-300">{t("検算：")} GCD × LCM = {g} × {l} = {g * l}／{vals[0]} × {vals[1]} = {vals[0] * vals[1]} {g * l === vals[0] * vals[1] ? <LucideGlyph name="check" size={13} /> : ""}</div>
            )}
            <div className="text-sm">
              <span className="text-slate-500 dark:text-slate-400">{t("公約数の一覧：")} </span>
              <span className="font-mono">{divisors(g).join(", ")}</span>
            </div>
            <div className="text-sm">
              <span className="text-slate-500 dark:text-slate-400">{t("公倍数（最初の10個）：")} </span>
              <span className="font-mono">{Array.from({ length: 10 }, (_, i) => l * (i + 1)).join(", ")}</span>
            </div>
            <div>
              <div className={SECT}>{t("素因数分解から見る GCD / LCM")}</div>
              <div className="mt-1 flex flex-col gap-1 font-mono text-xs text-slate-600 dark:text-slate-300">
                {vals.map((v, i) => <div key={i}>{v} = {factorize(v)}</div>)}
              </div>
              <div className="mt-1 overflow-auto phone-scroll-x">
                <table className="text-xs">
                  <thead><tr className="text-slate-500 dark:text-slate-400"><th className="px-2 py-1 text-left">{t("素数")}</th><th className="px-2 py-1">{t("最小の指数（GCD）")}</th><th className="px-2 py-1">{t("最大の指数（LCM）")}</th></tr></thead>
                  <tbody>
                    {primesSet.map((p) => (
                      <tr key={p} className="font-mono">
                        <td className="px-2 py-0.5">{p}</td>
                        <td className="px-2 py-0.5 text-center">{Math.min(...fmaps.map((m) => m.get(p) ?? 0))}</td>
                        <td className="px-2 py-0.5 text-center">{Math.max(...fmaps.map((m) => m.get(p) ?? 0))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-1 text-xs text-slate-500">{t("GCDは各素数の最小の指数、LCMは最大の指数を集めて作ります")}</p>
            </div>
            {vals.length >= 2 && (
              <div>
                <div className={SECT}>{t("ユークリッドの互除法（最初の2数）")}</div>
                <div className="mt-1 flex flex-col gap-1 font-mono text-xs text-slate-600 dark:text-slate-300">
                  {euclidSteps(vals[0], vals[1]).map((s, i) => <div key={i} className="rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">{s}</div>)}
                </div>
              </div>
            )}
            {vals.length >= 2 && (() => {
              const bz = extGcd(vals[0], vals[1]);
              return (
                <div>
                  <div className={SECT}>{t("ベズーの等式（拡張ユークリッド）")}</div>
                  <div className="mt-1 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1.5 font-mono text-xs text-slate-600 dark:text-slate-300 ring-1 ring-slate-300 dark:ring-slate-700">
                    {vals[0]} × ({bz.x}) + {vals[1]} × ({bz.y}) = {bz.g}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{t("2数の係数を掛けた和が最大公約数になる組み合わせです")}</p>
                </div>
              );
            })()}
          </>
        ) : <p className="text-sm text-amber-300">{t("正の数を2つ以上入力してください。")}</p>}
      </div>
      {/* 分数の約分・通分（二巡目B01 2026-12-08） */}
      <div className={CARD}>
        <div className={SECT}>{t("分数の約分・通分")}</div>
        {(() => {
          const fa = parseInt(frac.a) || 0, fb = parseInt(frac.b) || 0, fc = parseInt(frac.c) || 0, fd = parseInt(frac.d) || 0;
          const setF = (k: "a" | "b" | "c" | "d", v: string) => setFrac((p) => ({ ...p, [k]: v }));
          const reduce = (n: number, d: number): [number, number] => {
            if (d === 0) return [n, d];
            const gg = gcd(n, d) || 1;
            const sign = d < 0 ? -1 : 1;
            return [(sign * n) / gg, Math.abs(d) / gg];
          };
          const [ra, rb] = reduce(fa, fb);
          const [rc, rd] = reduce(fc, fd);
          const valid = fb !== 0 && fd !== 0;
          const common = valid ? lcm(Math.abs(fb), Math.abs(fd)) : 0;
          const ta = valid ? (fa * common) / fb : 0;
          const tc = valid ? (fc * common) / fd : 0;
          const [sumN, sumD] = reduce(ta + tc, common);
          const [difN, difD] = reduce(ta - tc, common);
          const fracInput = (k: "a" | "b" | "c" | "d", v: string) => (
            <input className={`${IN} w-16 text-center`} type="number" value={v} onChange={(e) => setF(k, e.target.value)} aria-label={k} />
          );
          return (
            <>
              <div className="mt-2 flex flex-wrap items-center gap-3 font-mono">
                <span className="flex items-center gap-1">{fracInput("a", frac.a)}<span>/</span>{fracInput("b", frac.b)}</span>
                <span className="text-slate-400">,</span>
                <span className="flex items-center gap-1">{fracInput("c", frac.c)}<span>/</span>{fracInput("d", frac.d)}</span>
              </div>
              {valid ? (
                <div className="mt-2 flex flex-col gap-1 text-sm text-slate-600 dark:text-slate-300">
                  <div>{t("約分すると")}： {fa}/{fb} = <b className="font-mono">{ra}/{rb}</b>、 {fc}/{fd} = <b className="font-mono">{rc}/{rd}</b></div>
                  <div>{t("通分すると（分母は最小公倍数 {l}）", { "l": common })}： <b className="font-mono">{ta}/{common}</b>、 <b className="font-mono">{tc}/{common}</b></div>
                  <div>{t("和")}： <b className="font-mono">{sumN}/{sumD}</b> ／ {t("差")}： <b className="font-mono">{difN}/{difD}</b></div>
                </div>
              ) : <p className="mt-2 text-sm text-amber-300">{t("分母に0でない数を入力してください。")}</p>}
            </>
          );
        })()}
      </div>
      {/* 練習問題 */}
      <div className={CARD}>
        <div className="flex flex-wrap items-center gap-2">
          <span className={SECT}>{t("練習問題")}</span>
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("スコア {score}", { "score": practice.score })}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-end gap-2 phone-stack">
          <span className="font-mono text-lg">{practice.x}, {practice.y}</span>
          <label className={LBL}>GCD<input className={`${IN} w-24`} value={practice.ansG} onChange={(e) => setPractice((p) => ({ ...p, ansG: e.target.value }))} /></label>
          <label className={LBL}>LCM<input className={`${IN} w-24`} value={practice.ansL} onChange={(e) => setPractice((p) => ({ ...p, ansL: e.target.value }))} /></label>
          <button className={BTN} onClick={checkPractice}>{t("答え合わせ")}</button>
          <button className={BTN2} onClick={newPractice}>{t("次の問題")}</button>
        </div>
        {practice.msg && <div className="mt-1 text-sm text-emerald-300">{practice.msg}</div>}
      </div>
      {history.length > 0 && (
        <div className={CARD}>
          <div className="flex items-center gap-2">
            <span className={SECT}>{t("計算履歴")}</span>
            <CopyBtn text={["numbers,gcd,lcm", ...history.map((h) => { const parts = h.split(" → "); const m = parts[1]?.match(/GCD (\d+) \/ LCM (\d+)/); return m ? `"${parts[0]}",${m[1]},${m[2]}` : `"${h.replaceAll('"', '""')}",,`; })].join("\n")} label={t("履歴をCSVでコピー")} />
            <button className="text-xs text-rose-400" onClick={() => setHistory([])}>{t("消去")}</button>
          </div>
          <div className="mt-1 flex flex-col gap-1 font-mono text-xs">
            {history.map((h, i) => (
              <button
                key={i}
                className="rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 text-left ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800"
                title={t("タップで数列を復元")}
                onClick={() => {
                  const numsPart = h.split(" → ")[0];
                  const restored = numsPart.split(",").map((x) => x.trim()).filter(Boolean);
                  if (restored.length >= 2) setForm({ nums: restored.slice(0, 8) });
                }}
              >{h}</button>
            ))}
          </div>
        </div>
      )}
      <p className="text-xs text-slate-500">{t("入力は自動保存されます")}</p>
    </div>
  );
}

/* ---------------- 比率 ---------------- */
function simplifyRatio(a: number, b: number): [number, number] {
  if (a === 0 || b === 0) return [a, b];
  let scale = 1;
  for (let k = 0; k <= 3; k++) {
    const s = 10 ** k;
    if (Number.isInteger(a * s) && Number.isInteger(b * s)) { scale = s; break; }
    scale = 1000;
  }
  const ai = Math.round(a * scale), bi = Math.round(b * scale);
  const g = gcd(ai, bi) || 1;
  return [ai / g / scale * (scale / scale), bi / g / scale * (scale / scale)].map((v) => Math.round(v * 1000) / 1000) as [number, number];
}
function RatioBar({ parts, colors }: { parts: number[]; colors: string[] }) {
  const total = parts.reduce((s, v) => s + Math.abs(v), 0) || 1;
  return (
    <div className="flex h-6 w-full overflow-hidden rounded-full ring-1 ring-slate-600">
      {parts.map((v, i) => (
        <div key={i} style={{ width: `${(Math.abs(v) / total) * 100}%`, background: colors[i % colors.length] }} className="flex items-center justify-center text-[10px] font-bold text-white">
          {Math.round((Math.abs(v) / total) * 1000) / 10}%
        </div>
      ))}
    </div>
  );
}

export function RatioApp() {
  const phone = usePhoneLayout();
  const [form, setForm] = useLocal("webos.ratio.v2", {
    a: "2", b: "3", c: "10",
    p: "2", q: "3", r: "5",
    preset: "16:9", scrW: "1920", scrH: "1080",
    scale: "50000", realM: "2", modelCm: "4",
    baseServ: "2", targetServ: "4", amount: "300",
  });
  const set = (k: keyof typeof form) => (v: string) => setForm((p) => ({ ...p, [k]: v }));
  const [history, setHistory] = useLocal<string[]>("webos.ratio.history", []);
  const A = parseFloat(form.a) || 0, B = parseFloat(form.b) || 0, C = parseFloat(form.c) || 0;
  const x = B !== 0 ? (A * C) / B : NaN;
  const [sa, sb] = simplifyRatio(A, B);
  const P = parseFloat(form.p) || 0, Q = parseFloat(form.q) || 0, R = parseFloat(form.r) || 0;
  const g3 = (() => {
    let scale = 1;
    for (let k = 0; k <= 3; k++) { const s = 10 ** k; if ([P, Q, R].every((v) => Number.isInteger(v * s))) { scale = s; break; } scale = 1000; }
    const ints = [P, Q, R].map((v) => Math.round(v * scale));
    const g = gcd(gcd(ints[0], ints[1]), ints[2]) || 1;
    return ints.map((v) => v / g / scale);
  })();
  const [pw, ph] = form.preset.split(":").map(Number);
  const scrW = parseFloat(form.scrW) || 0, scrH = parseFloat(form.scrH) || 0;
  const hFromW = pw ? (scrW * ph) / pw : NaN;
  const wFromH = ph ? (scrH * pw) / ph : NaN;
  const scaleN = parseFloat(form.scale) || 0;
  const realM = parseFloat(form.realM) || 0, modelCm = parseFloat(form.modelCm) || 0;
  const modelFromReal = scaleN ? (realM * 100) / scaleN : NaN;
  const realFromModel = scaleN ? (modelCm * scaleN) / 100 : NaN;
  const baseServ = parseFloat(form.baseServ) || 0, targetServ = parseFloat(form.targetServ) || 0, amount = parseFloat(form.amount) || 0;
  const scaledAmount = baseServ ? (amount * targetServ) / baseServ : NaN;
  // 二巡目追加（2026-12-02）: 未知数の位置選択／合計の比分配／パーセント⇔比
  const [extra, setExtra] = useLocal("webos.ratio.extra.v1", { unknownPos: "d", total: "10000", pctA: "25" });
  // A : B = C : D の未知数を位置ごとに解く（D は既存の x）
  const unknownValClean = extra.unknownPos === "a" ? (x ? (B * C) / x : NaN)
    : extra.unknownPos === "b" ? (C ? (A * x) / C : NaN)
    : extra.unknownPos === "c" ? (B ? (A * x) / B : NaN)
    : x;
  const totalAmt = parseFloat(extra.total) || 0;
  const sumAB = A + B;
  const splitA = sumAB ? (totalAmt * A) / sumAB : NaN;
  const splitB = sumAB ? (totalAmt * B) / sumAB : NaN;
  const sumPQR = P + Q + R;
  const split3 = sumPQR ? [P, Q, R].map((v) => (totalAmt * v) / sumPQR) : [NaN, NaN, NaN];
  const pctA = parseFloat(extra.pctA) || 0;
  const pctRatio = (() => {
    if (!(pctA > 0 && pctA < 100)) return null;
    const g = gcd(Math.round(pctA * 100), Math.round((100 - pctA) * 100)) || 1;
    return `${Math.round(pctA * 100) / g} : ${Math.round((100 - pctA) * 100) / g}`;
  })();

  useAutoHist(
    isFinite(x) && A && B && C ? `${A}|${B}|${C}` : "",
    isFinite(x) ? `${A} : ${B} = ${C} : ${fmtN(x, 6)}` : "",
    (s) => setHistory((p) => [s, ...p.filter((v) => v !== s)].slice(0, 15))
  );

  return (
    <div className={ROOT}>
      <AppHeader title={t("比率・比例式ソルバー")} />
      <div className={`${CARD} flex flex-col gap-3`}>
        <div className="flex flex-wrap items-center gap-2 font-mono text-lg">
          <input className={`${IN} w-20`} value={form.a} onChange={(e) => set("a")(e.target.value)} />
          <span>:</span>
          <input className={`${IN} w-20`} value={form.b} onChange={(e) => set("b")(e.target.value)} />
          <span>=</span>
          <input className={`${IN} w-20`} value={form.c} onChange={(e) => set("c")(e.target.value)} />
          <span>:</span>
          <span className="rounded-xl bg-slate-100 dark:bg-slate-900/70 px-3 py-1 text-emerald-300 ring-1 ring-slate-600">{isFinite(x) ? fmtN(x, 6) : "—"}</span>
        </div>
        <RatioBar parts={[A, B]} colors={["#0284c7", "#059669"]} />
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600 dark:text-slate-300">
          <span>{A} : {B} {t("を簡単にすると")} {sa} : {sb}</span>
          <span>{t("割合：")} {A + B ? fmtN((A / (A + B)) * 100, 4) : "—"}% : {A + B ? fmtN((B / (A + B)) * 100, 4) : "—"}%</span>
          <button className={BTN2} onClick={() => setForm((p) => ({ ...p, a: p.b, b: p.a }))}>{t("逆比にする")}</button>
          <CopyBtn text={`${A} : ${B} = ${C} : ${isFinite(x) ? fmtN(x, 6) : "—"}`} label={t("結果をコピー")} />
        </div>
        <div className="flex flex-wrap items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          <span>{t("等しい比：")}</span>
          {[0.5, 2, 3, 10].map((k) => (
            <span key={k} className="rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 font-mono ring-1 ring-slate-300 dark:ring-slate-700">{fmtN(A * k, 4)} : {fmtN(B * k, 4)}</span>
          ))}
        </div>
      </div>
      <div className={`grid gap-3 ${phone ? "" : "md:grid-cols-2"}`}>
        <div className={`${CARD} flex flex-col gap-2`}>
          <div className={SECT}>{t("3項の連比")}</div>
          <div className="flex flex-wrap items-center gap-2 font-mono">
            <input className={`${IN} w-16`} value={form.p} onChange={(e) => set("p")(e.target.value)} />
            <span>:</span>
            <input className={`${IN} w-16`} value={form.q} onChange={(e) => set("q")(e.target.value)} />
            <span>:</span>
            <input className={`${IN} w-16`} value={form.r} onChange={(e) => set("r")(e.target.value)} />
            <span>→ {g3.join(" : ")}</span>
          </div>
          <RatioBar parts={[P, Q, R]} colors={["#0284c7", "#059669", "#d97706"]} />
        </div>
        <div className={`${CARD} flex flex-col gap-2`}>
          <div className={SECT}>{t("画面比と解像度")}</div>
          <div className="flex flex-wrap gap-1">
            {["16:9", "4:3", "3:2", "21:9", "1:1", "9:16"].map((pr) => (
              <button key={pr} className={form.preset === pr ? BTN : BTN2} onClick={() => set("preset")(pr)}>{pr}</button>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-2 phone-stack">
            <label className={LBL}>{t("幅（px）")}<input className={`${IN} w-28`} type="number" value={form.scrW} onChange={(e) => set("scrW")(e.target.value)} /></label>
            <span className="text-sm">→ {t("高さ")} {isFinite(hFromW) ? fmtN(hFromW, 2) : "—"} px</span>
          </div>
          <div className="flex flex-wrap items-end gap-2 phone-stack">
            <label className={LBL}>{t("高さ（px）")}<input className={`${IN} w-28`} type="number" value={form.scrH} onChange={(e) => set("scrH")(e.target.value)} /></label>
            <span className="text-sm">→ {t("幅")} {isFinite(wFromH) ? fmtN(wFromH, 2) : "—"} px</span>
          </div>
        </div>
        <div className={`${CARD} flex flex-col gap-2`}>
          <div className={SECT}>{t("縮尺計算")}</div>
          <label className={LBL}>{t("縮尺 1 : N の N")}<input className={`${IN} w-32`} type="number" value={form.scale} onChange={(e) => set("scale")(e.target.value)} /></label>
          <div className="flex flex-wrap items-end gap-2 phone-stack">
            <label className={LBL}>{t("実際の距離（m）")}<input className={`${IN} w-28`} type="number" value={form.realM} onChange={(e) => set("realM")(e.target.value)} /></label>
            <span className="text-sm">→ {t("図上")} {isFinite(modelFromReal) ? fmtN(modelFromReal, 4) : "—"} cm</span>
          </div>
          <div className="flex flex-wrap items-end gap-2 phone-stack">
            <label className={LBL}>{t("図上の長さ（cm）")}<input className={`${IN} w-28`} type="number" value={form.modelCm} onChange={(e) => set("modelCm")(e.target.value)} /></label>
            <span className="text-sm">→ {t("実際")} {isFinite(realFromModel) ? fmtN(realFromModel, 4) : "—"} m</span>
          </div>
        </div>
        <div className={`${CARD} flex flex-col gap-2`}>
          <div className={SECT}>{t("レシピの人数換算")}</div>
          <div className="flex flex-wrap items-end gap-2 phone-stack">
            <label className={LBL}>{t("元の人数")}<input className={`${IN} w-20`} type="number" value={form.baseServ} onChange={(e) => set("baseServ")(e.target.value)} /></label>
            <label className={LBL}>{t("作る人数")}<input className={`${IN} w-20`} type="number" value={form.targetServ} onChange={(e) => set("targetServ")(e.target.value)} /></label>
            <label className={LBL}>{t("材料の量（gなど）")}<input className={`${IN} w-24`} type="number" value={form.amount} onChange={(e) => set("amount")(e.target.value)} /></label>
          </div>
          <div className="text-sm">{t("換算後：")} <b className="text-emerald-300">{isFinite(scaledAmount) ? fmtN(scaledAmount, 4) : "—"}</b>（×{baseServ ? fmtN(targetServ / baseServ, 4) : "—"}）</div>
        </div>
        <div className={`${CARD} flex flex-col gap-2`}>
          <div className={SECT}>{t("未知数の位置を選ぶ")}</div>
          <div className="flex flex-wrap gap-1">
            {([["a", "A"], ["b", "B"], ["c", "C"], ["d", "D"]] as const).map(([pos, label]) => (
              <button key={pos} className={extra.unknownPos === pos ? BTN : BTN2} onClick={() => setExtra((p) => ({ ...p, unknownPos: pos }))}>{label} {t("を求める")}</button>
            ))}
          </div>
          <div className="text-sm">{t("比例式")} {A} : {B} = {C} : {isFinite(x) ? fmtN(x, 6) : "—"} ／ {t("求める値")} <b className="font-mono text-emerald-300">{isFinite(unknownValClean) ? fmtN(unknownValClean, 6) : "—"}</b></div>
          <p className="text-xs text-slate-500">{t("上の比例式の A・B・C と D の値を使って、選んだ位置の未知数を解きます")}</p>
        </div>
        <div className={`${CARD} flex flex-col gap-2`}>
          <div className={SECT}>{t("合計を比で分ける")}</div>
          <label className={LBL}>{t("分けたい合計")}<input className={`${IN} w-32`} type="number" value={extra.total} onChange={(e) => setExtra((p) => ({ ...p, total: e.target.value }))} /></label>
          <div className="text-sm">{A} : {B} → <b className="text-emerald-300">{isFinite(splitA) ? fmtN(splitA, 4) : "—"}</b> : <b className="text-emerald-300">{isFinite(splitB) ? fmtN(splitB, 4) : "—"}</b></div>
          <div className="text-sm">{P} : {Q} : {R} → <b className="text-emerald-300">{split3.map((v) => isFinite(v) ? fmtN(v, 4) : "—").join(" : ")}</b></div>
          <RatioBar parts={[isFinite(splitA) ? splitA : 0, isFinite(splitB) ? splitB : 0]} colors={["#0284c7", "#059669"]} />
        </div>
        <div className={`${CARD} flex flex-col gap-2`}>
          <div className={SECT}>{t("パーセントと比の変換")}</div>
          <div className="flex flex-wrap items-end gap-2 phone-stack">
            <label className={LBL}>{t("割合（%）")}<input className={`${IN} w-24`} type="number" value={extra.pctA} onChange={(e) => setExtra((p) => ({ ...p, pctA: e.target.value }))} /></label>
            <span className="pb-1 text-sm">{pctA}% : {fmtN(100 - pctA, 4)}% = <b className="font-mono text-emerald-300">{pctRatio ?? "—"}</b></span>
          </div>
          <div className="text-sm text-slate-600 dark:text-slate-300">{A} : {B} {t("は百分率で")} {sumAB ? fmtN((A / sumAB) * 100, 4) : "—"}% : {sumAB ? fmtN((B / sumAB) * 100, 4) : "—"}%</div>
        </div>
      </div>
      {history.length > 0 && (
        <div className={CARD}>
          <div className="flex items-center gap-2">
            <span className={SECT}>{t("計算履歴")}</span>
            <span className="text-xs text-slate-500">{t("タップで復元")}</span>
            <button className="text-xs text-rose-400" onClick={() => setHistory([])}>{t("消去")}</button>
          </div>
          <div className="mt-1 flex flex-col gap-1 font-mono text-xs">
            {history.map((h, i) => {
              // 履歴は「{A} : {B} = {C} : {D}」形式。A・B・C を比例式の入力へ復元する（改善ラウンド2追加）
              const m = /^(-?[\d.]+) : (-?[\d.]+) = (-?[\d.]+) : /.exec(h);
              return (
                <div key={i} className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
                  {m ? (
                    <button className="flex-1 text-left hover:text-sky-300" title={t("タップで復元")} onClick={() => setForm((p) => ({ ...p, a: m[1], b: m[2], c: m[3] }))}>{h}</button>
                  ) : (
                    <span className="flex-1">{h}</span>
                  )}
                  <button className="px-1 text-rose-400" aria-label={t("削除")} onClick={() => setHistory((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <p className="text-xs text-slate-500">{t("入力は自動保存されます")}</p>
    </div>
  );
}

/* ---------------- パーセント ---------------- */
export function PercentApp() {
  const phone = usePhoneLayout();
  const [form, setForm] = useLocal("webos.percent.v1", { x: "20", y: "1500", digits: 2, yen: false });
  const { x, y, digits, yen } = form;
  const setX = (v: string) => setForm((p) => ({ ...p, x: v }));
  const setY = (v: string) => setForm((p) => ({ ...p, y: v }));
  const [history, setHistory] = useLocal<string[]>("webos.percent.history", []);
  // 二巡目追加（2026-12-04）: 履歴タップコピーのフィードバック用
  const [copiedIx, setCopiedIx] = useState(-1);
  // ツール用入力
  const [chg, setChg] = useState({ before: "1000", after: "1250" });
  const [disc, setDisc] = useState({ price: "10000", off: "20", tax: "10" });
  const [seq, setSeq] = useState({ price: "10000", d1: "20", d2: "10" });
  const [rev, setRev] = useState({ final: "8000", off: "20" });
  const [pts, setPts] = useState({ price: "10000", rate: "5" });
  const [taxT, setTaxT] = useState({ amount: "11000", rate: "10", incl: true });

  const X = parseFloat(x) || 0, Y = parseFloat(y) || 0;
  const empty = x.trim() === "" || y.trim() === "";
  const fmt = (n: number) => {
    if (!isFinite(n)) return "—";
    if (yen) return "¥" + Math.floor(n).toLocaleString("ja-JP");
    const p = 10 ** digits;
    return String(Math.round(n * p) / p);
  };
  const fmtPlain = (n: number) => {
    if (!isFinite(n)) return "—";
    const p = 10 ** digits;
    return String(Math.round(n * p) / p);
  };
  const mainLines = [
    t("{Y} の {X}% は {result}", { "Y": Y, "X": X, "result": fmt((Y * X) / 100) }),
    t("{X} は {Y} の {percent}%", { "X": X, "Y": Y, "percent": Y ? fmtPlain((X / Y) * 100) : "—" }),
    t("{Y} を {X}% 増やすと {increased}、減らすと {decreased}", { "Y": Y, "X": X, "increased": fmt(Y * (1 + X / 100)), "decreased": fmt(Y * (1 - X / 100)) }),
  ];
  const record = (s: string) => setHistory((p) => [s, ...p.filter((v) => v !== s)].slice(0, 15));
  useAutoHist(empty ? "" : `${x}|${y}|${digits}|${yen}`, mainLines.join(" / "), record);

  const chgB = parseFloat(chg.before) || 0, chgA = parseFloat(chg.after) || 0;
  const chgPct = chgB ? ((chgA - chgB) / chgB) * 100 : NaN;
  const dPrice = parseFloat(disc.price) || 0, dOff = parseFloat(disc.off) || 0, dTax = parseFloat(disc.tax) || 0;
  const dAfter = dPrice * (1 - dOff / 100);
  const dTotal = dAfter * (1 + dTax / 100);
  const sPrice = parseFloat(seq.price) || 0, sD1 = parseFloat(seq.d1) || 0, sD2 = parseFloat(seq.d2) || 0;
  const sFinal = sPrice * (1 - sD1 / 100) * (1 - sD2 / 100);
  const sEff = sPrice ? (1 - sFinal / sPrice) * 100 : NaN;
  const rFinal = parseFloat(rev.final) || 0, rOff = parseFloat(rev.off) || 0;
  const rOrig = rOff < 100 ? rFinal / (1 - rOff / 100) : NaN;
  const pPrice = parseFloat(pts.price) || 0, pRate = parseFloat(pts.rate) || 0;
  const pGain = (pPrice * pRate) / 100;
  const tAmt = parseFloat(taxT.amount) || 0, tRate = parseFloat(taxT.rate) || 0;
  const taxIncl = taxT.incl ? tAmt : tAmt * (1 + tRate / 100);
  const taxExcl = taxT.incl ? tAmt / (1 + tRate / 100) : tAmt;

  const toolCard = (title: string, children: React.ReactNode, summary: string) => (
    <div className={`${CARD} flex flex-col gap-2`}>
      <div className={SECT}>{title}</div>
      {children}
      <div><button className={BTN2} onClick={() => record(summary)}>{t("履歴に記録")}</button></div>
    </div>
  );
  const numIn = (v: string, set: (s: string) => void, w = "w-28") => (
    <input className={`${IN} ${w}`} type="number" value={v} onChange={(e) => set(e.target.value)} />
  );

  return (
    <div className={ROOT}>
      <AppHeader title={t("％ パーセント計算")} />
      <div className={`${CARD} flex flex-col gap-3`}>
        <div className={`grid max-w-md gap-2 ${phone ? "grid-cols-1" : "grid-cols-2"}`}>
          <label className={LBL}>{t("パーセント")}<input className={IN} type="number" value={x} onChange={(e) => setX(e.target.value)} /></label>
          <label className={LBL}>{t("元の数")}<input className={IN} type="number" value={y} onChange={(e) => setY(e.target.value)} /></label>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">{t("よく使う割合:")}</span>
          {[[t("消費税 10%"), "10"], [t("割引 20%"), "20"], [t("半分 50%"), "50"], ["1%", "1"]].map(([label, v]) => (
            <button key={v + label} className={BTN2} onClick={() => setX(v)}>{label}</button>
          ))}
          <label className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
            {t("小数桁")}
            <select className={SEL} value={digits} onChange={(e) => setForm((p) => ({ ...p, digits: parseInt(e.target.value) }))}>
              {[0, 1, 2, 3, 4].map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
            <Switch checked={yen} onChange={(v) => setForm((p) => ({ ...p, yen: v }))} label={t("金額モード（円・切り捨て）")} />
            {t("金額モード（円・切り捨て）")}
          </label>
        </div>
        {/* 計算プリセット（二巡目追加 2026-12-04）: 元の数を土台に各ツールの式をワンタップでセット */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">{t("計算プリセット:")}</span>
          <button className={BTN2} onClick={() => setTaxT({ amount: y || "11000", rate: "10", incl: false })}>{t("税込10%を計算")}</button>
          <button className={BTN2} onClick={() => setTaxT({ amount: y || "11000", rate: "10", incl: true })}>{t("税抜10%を計算")}</button>
          <button className={BTN2} onClick={() => setDisc({ price: y || "10000", off: "20", tax: "10" })}>{t("割引20%＋税")}</button>
          <button className={BTN2} onClick={() => setRev({ final: y || "8000", off: "20" })}>{t("割引後から元値を逆算")}</button>
          <button className={BTN2} onClick={() => setPts({ price: y || "10000", rate: "5" })}>{t("ポイント5%")}</button>
          <span className="text-slate-500">{t("下の各ツールの入力に「元の数」をセットします")}</span>
        </div>
        {empty ? <p className="text-sm text-amber-300">{t("両方の数値を入力してください。")}</p> : (
          <>
            <div className="grid gap-2 sm:grid-cols-3">
              {mainLines.map((line, i) => (
                <div key={i} className="flex flex-col gap-2 rounded-2xl bg-slate-100 dark:bg-slate-900/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
                  <div className="flex-1 text-sm">{line}</div>
                  <div><CopyBtn text={line} /></div>
                </div>
              ))}
            </div>
            <div>
              <div className="mb-1 flex justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{X} {t("は")} {Y} {t("の何%か")}</span>
                <span>{Y ? fmtPlain((X / Y) * 100) : "—"}%</span>
              </div>
              <div className="h-5 w-full overflow-hidden rounded-full bg-slate-900 ring-1 ring-slate-600">
                <div className="h-full bg-sky-500" style={{ width: `${Y ? Math.min(100, Math.max(0, (X / Y) * 100)) : 0}%` }} />
              </div>
            </div>
          </>
        )}
      </div>
      <div className={`grid gap-3 ${phone ? "" : "md:grid-cols-2"}`}>
        {toolCard(t("変化率（増減率）"), (
          <>
            <div className="flex flex-wrap items-end gap-2 phone-stack">
              <label className={LBL}>{t("変更前")}{numIn(chg.before, (v) => setChg((p) => ({ ...p, before: v })))}</label>
              <label className={LBL}>{t("変更後")}{numIn(chg.after, (v) => setChg((p) => ({ ...p, after: v })))}</label>
            </div>
            <div className="text-sm">{t("変化率：")} <b className="text-emerald-300">{isFinite(chgPct) ? `${fmtPlain(chgPct)}%` : "—"}</b>（{chgA - chgB >= 0 ? "+" : ""}{fmtPlain(chgA - chgB)}）</div>
          </>
        ), `${chgB} → ${chgA}: ${isFinite(chgPct) ? fmtPlain(chgPct) : "—"}%`)}
        {toolCard(t("割引＋消費税"), (
          <>
            <div className="flex flex-wrap items-end gap-2 phone-stack">
              <label className={LBL}>{t("価格")}{numIn(disc.price, (v) => setDisc((p) => ({ ...p, price: v })))}</label>
              <label className={LBL}>{t("割引（%）")}{numIn(disc.off, (v) => setDisc((p) => ({ ...p, off: v })), "w-20")}</label>
              <label className={LBL}>{t("消費税（%）")}{numIn(disc.tax, (v) => setDisc((p) => ({ ...p, tax: v })), "w-20")}</label>
            </div>
            <div className="text-sm">
              <div>{t("割引後：")} {fmt(dAfter)}（-{fmt(dPrice - dAfter)}）</div>
              <div>{t("税額：")} {fmt(dTotal - dAfter)}</div>
              <div>{t("支払額：")} <b className="text-emerald-300">{fmt(dTotal)}</b></div>
            </div>
          </>
        ), `${t("割引＋消費税")} ${dPrice} → ${fmt(dTotal)}`)}
        {toolCard(t("連続割引"), (
          <>
            <div className="flex flex-wrap items-end gap-2 phone-stack">
              <label className={LBL}>{t("価格")}{numIn(seq.price, (v) => setSeq((p) => ({ ...p, price: v })))}</label>
              <label className={LBL}>{t("1回目（%）")}{numIn(seq.d1, (v) => setSeq((p) => ({ ...p, d1: v })), "w-20")}</label>
              <label className={LBL}>{t("2回目（%）")}{numIn(seq.d2, (v) => setSeq((p) => ({ ...p, d2: v })), "w-20")}</label>
            </div>
            <div className="text-sm">
              <div>{t("支払額：")} <b className="text-emerald-300">{fmt(sFinal)}</b></div>
              <div>{t("実質割引率：")} {isFinite(sEff) ? fmtPlain(sEff) : "—"}%</div>
            </div>
          </>
        ), `${t("連続割引")} ${sPrice} → ${fmt(sFinal)}`)}
        {toolCard(t("割引後から元値を逆算"), (
          <>
            <div className="flex flex-wrap items-end gap-2 phone-stack">
              <label className={LBL}>{t("割引後の価格")}{numIn(rev.final, (v) => setRev((p) => ({ ...p, final: v })))}</label>
              <label className={LBL}>{t("割引（%）")}{numIn(rev.off, (v) => setRev((p) => ({ ...p, off: v })), "w-20")}</label>
            </div>
            <div className="text-sm">{t("元値：")} <b className="text-emerald-300">{isFinite(rOrig) ? fmt(rOrig) : "—"}</b>（{t("割引額")} {isFinite(rOrig) ? fmt(rOrig - rFinal) : "—"}）</div>
          </>
        ), `${t("元値逆算")} → ${isFinite(rOrig) ? fmt(rOrig) : "—"}`)}
        {toolCard(t("ポイント還元"), (
          <>
            <div className="flex flex-wrap items-end gap-2 phone-stack">
              <label className={LBL}>{t("価格")}{numIn(pts.price, (v) => setPts((p) => ({ ...p, price: v })))}</label>
              <label className={LBL}>{t("還元率（%）")}{numIn(pts.rate, (v) => setPts((p) => ({ ...p, rate: v })), "w-20")}</label>
            </div>
            <div className="text-sm">
              <div>{t("もらえるポイント：")} <b className="text-emerald-300">{fmt(pGain)} pt</b></div>
              <div>{t("実質価格：")} {fmt(pPrice - pGain)}</div>
            </div>
          </>
        ), `${t("ポイント還元")} ${fmt(pGain)} pt`)}
        {toolCard(t("税込・税抜の変換"), (
          <>
            <div className="flex flex-wrap items-end gap-2 phone-stack">
              <label className={LBL}>{t("金額")}{numIn(taxT.amount, (v) => setTaxT((p) => ({ ...p, amount: v })))}</label>
              <label className={LBL}>{t("税率（%）")}{numIn(taxT.rate, (v) => setTaxT((p) => ({ ...p, rate: v })), "w-20")}</label>
              <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
                <Switch checked={taxT.incl} onChange={(v) => setTaxT((p) => ({ ...p, incl: v }))} label={t("入力は税込価格")} />
                {t("入力は税込価格")}
              </label>
            </div>
            <div className="text-sm">
              <div>{t("税込：")} {fmt(taxIncl)}</div>
              <div>{t("税抜：")} {fmt(taxExcl)}</div>
              <div>{t("税額：")} {fmt(taxIncl - taxExcl)}</div>
            </div>
          </>
        ), `${t("税込・税抜の変換")} ${fmt(taxExcl)} / ${fmt(taxIncl)}`)}
      </div>
      {history.length > 0 && (
        <div className={CARD}>
          <div className="flex items-center gap-2">
            <span className={SECT}>{t("計算履歴")}</span>
            <span className="text-xs text-slate-500">{t("タップでコピー")}</span>
            {/* 二巡目追加（2026-12-04）: 履歴のCSVコピー */}
            <CopyBtn text={["calculation", ...history.map((h) => `"${h.replaceAll('"', '""')}"`)].join("\n")} label={t("履歴をCSVでコピー")} />
            <button className="text-xs text-rose-400" onClick={() => setHistory([])}>{t("消去")}</button>
          </div>
          <div className="mt-1 flex flex-col gap-1 text-xs">
            {history.map((h, i) => (
              <div key={i} className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
                <button
                  className="flex-1 text-left"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(h);
                      setCopiedIx(i);
                      setTimeout(() => setCopiedIx(-1), 1500);
                    } catch { /* clipboard unavailable */ }
                  }}
                >
                  {copiedIx === i ? <I18nText jp={"コピーしました"} /> : h}
                </button>
                <button className="px-1 text-rose-400" aria-label={t("削除")} onClick={() => setHistory((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
