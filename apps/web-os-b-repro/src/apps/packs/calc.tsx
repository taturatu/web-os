import { useMemo, useState } from "react";
import { BTN, BTN2, H, IN, LBL, ROOT } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";
import { evaluateMath } from "../../lib/safeMath";

/* ---------------- 関数電卓 ---------------- */
export function SciCalcApp() {
  const [expr, setExpr] = useState("");
  const [result, setResult] = useState<string>("");
  const [deg, setDeg] = useState(true);
  const calc = () => {
    try {
      const fns: Record<string, (...a: number[]) => number> = {
        sin: (x) => Math.sin(deg ? (x * Math.PI) / 180 : x),
        cos: (x) => Math.cos(deg ? (x * Math.PI) / 180 : x),
        tan: (x) => Math.tan(deg ? (x * Math.PI) / 180 : x),
        log: (x) => Math.log10(x), ln: (x) => Math.log(x),
        sqrt: (x) => Math.sqrt(x), abs: (x) => Math.abs(x),
      };
      // Safe parser only (lib/safeMath): no code execution from expressions.
      const v = evaluateMath(expr, {
        functions: fns,
        constants: { pi: Math.PI, e: Math.E },
      });
      setResult(typeof v === "number" && isFinite(v) ? String(Math.round(v * 1e12) / 1e12) : "エラー");
    } catch { setResult("エラー"); }
  };
  const keys = ["7", "8", "9", "/", "sin(", "4", "5", "6", "*", "cos(", "1", "2", "3", "-", "tan(", "0", ".", "(", ")", "+", "sqrt(", "^", "log(", "pi", "C"];
  return (
    <div className={ROOT}>
      <div className={H}>🔬 関数電卓</div>
      <input className={`${IN} font-mono text-lg`} value={expr} onChange={(e) => setExpr(e.target.value)} placeholder="例: sin(30)+sqrt(16)^2" onKeyDown={(e) => e.key === "Enter" && calc()} />
      <div className="flex items-center gap-2 phone-wrap">
        <button className={BTN} onClick={calc}>= 計算</button>
        <button className={deg ? BTN : BTN2} onClick={() => setDeg(!deg)}>{deg ? "DEG（度）" : "RAD"}</button>
        {result && <span className="font-mono text-xl text-emerald-300">= {result}</span>}
      </div>
      <div className="grid max-w-md grid-cols-5 gap-1">
        {keys.map((k) => (
          <button key={k} className={BTN2} onClick={() => k === "C" ? (setExpr(""), setResult("")) : setExpr((p) => p + k)}>{k}</button>
        ))}
      </div>
      <p className="text-xs text-slate-500">関数：sin cos tan log（常用） ln sqrt abs／定数：pi, e／^ は累乗</p>
    </div>
  );
}

/* ---------------- 進数変換 ---------------- */
export function BaseConvApp() {
  const [val, setVal] = useState("255");
  const [base, setBase] = useState(10);
  const parsed = useMemo(() => {
    const v = parseInt(val.trim(), base);
    return isNaN(v) ? null : v;
  }, [val, base]);
  return (
    <div className={ROOT}>
      <div className={H}>🔢 進数変換</div>
      <div className="flex flex-wrap items-end gap-2 phone-stack">
        <label className={LBL}>値<input className={`${IN} font-mono`} value={val} onChange={(e) => setVal(e.target.value)} /></label>
        <label className={LBL}>入力の進数<select className={IN} value={base} onChange={(e) => setBase(parseInt(e.target.value))}>{[2, 8, 10, 16].map((b) => <option key={b} value={b}>{b}進数</option>)}</select></label>
      </div>
      {parsed !== null ? (
        <div className="flex flex-col gap-1 font-mono text-sm phone-scroll-x">
          <div>2進数： {parsed.toString(2)}</div>
          <div>8進数： {parsed.toString(8)}</div>
          <div>10進数： {parsed.toString(10)}</div>
          <div>16進数： {parsed.toString(16).toUpperCase()}</div>
        </div>
      ) : <p className="text-rose-300">その進数では解釈できません</p>}
    </div>
  );
}

/* ---------------- ローマ数字 ---------------- */
const ROMAN: [number, string][] = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
function toRoman(n: number): string {
  let out = "";
  for (const [v, s] of ROMAN) while (n >= v) { out += s; n -= v; }
  return out;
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
export function RomanApp() {
  const [num, setNum] = useState("2026");
  const [rom, setRom] = useState("MMXXVI");
  const n = parseInt(num);
  const r = fromRoman(rom);
  return (
    <div className={ROOT}>
      <div className={H}>🏛️ ローマ数字変換</div>
      <label className={LBL}>数字（1〜3999）<input className={IN} type="number" value={num} onChange={(e) => setNum(e.target.value)} /></label>
      <div className="text-xl font-mono">→ {n >= 1 && n <= 3999 ? toRoman(n) : "範囲外です"}</div>
      <label className={LBL}>ローマ数字<input className={`${IN} font-mono`} value={rom} onChange={(e) => setRom(e.target.value)} /></label>
      <div className="text-xl font-mono">→ {r !== null && r > 0 ? r : "解釈できません"}</div>
    </div>
  );
}

/* ---------------- 分数計算 ---------------- */
function gcd(a: number, b: number): number { return b === 0 ? Math.abs(a) : gcd(b, a % b); }
function FractionInput({ v, set }: { v: { n: string; d: string }; set: (x: { n: string; d: string }) => void }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <input className={`${IN} w-16 text-center`} value={v.n} onChange={(e) => set({ ...v, n: e.target.value })} />
      <div className="h-px w-16 bg-slate-400" />
      <input className={`${IN} w-16 text-center`} value={v.d} onChange={(e) => set({ ...v, d: e.target.value })} />
    </div>
  );
}
export function FractionApp() {
  const [a, setA] = useState({ n: "1", d: "2" });
  const [b, setB] = useState({ n: "1", d: "3" });
  const [op, setOp] = useState("+");
  const r = useMemo(() => {
    const an = parseInt(a.n) || 0, bn = parseInt(b.n) || 0;
    const ad = a.d.trim() === "" ? 1 : parseInt(a.d), bd = b.d.trim() === "" ? 1 : parseInt(b.d);
    if (isNaN(ad) || isNaN(bd) || ad === 0 || bd === 0) return null;
    let n = 0, d = 1;
    if (op === "+") { n = an * bd + bn * ad; d = ad * bd; }
    if (op === "-") { n = an * bd - bn * ad; d = ad * bd; }
    if (op === "*") { n = an * bn; d = ad * bd; }
    if (op === "/") { n = an * bd; d = ad * bn; }
    if (d === 0) return null;
    const g = gcd(n, d) || 1;
    if (d < 0) { n = -n; d = -d; }
    return { n: n / g, d: d / g, dec: n / d };
  }, [a, b, op]);
  return (
    <div className={ROOT}>
      <div className={H}>➗ 分数計算</div>
      <div className="flex flex-wrap items-center gap-3">
        <FractionInput v={a} set={setA} />
        <select className={IN} value={op} onChange={(e) => setOp(e.target.value)}>{["+", "-", "*", "/"].map((o) => <option key={o}>{o}</option>)}</select>
        <FractionInput v={b} set={setB} />
        <span className="text-2xl">=</span>
        {r ? <div className="text-center"><div className="text-xl">{r.n}</div><div className="h-px w-16 bg-slate-400" /><div className="text-xl">{r.d}</div><div className="mt-1 text-xs text-slate-400">≒ {Math.round(r.dec * 10000) / 10000}</div></div>
          : <span className="text-sm text-rose-300">計算できません（分母の0・0での割り算・文字入力など）</span>}
      </div>
    </div>
  );
}

/* ---------------- 二次方程式 ---------------- */
export function EquationApp() {
  const phone = usePhoneLayout();
  const [a, setA] = useState("1");
  const [b, setB] = useState("-3");
  const [c, setC] = useState("2");
  const r = useMemo(() => {
    const A = parseFloat(a) || 0, B = parseFloat(b) || 0, C = parseFloat(c) || 0;
    if (A === 0) return { msg: "a が 0 のときは一次方程式です" };
    const D = B * B - 4 * A * C;
    if (D < 0) return { msg: `判別式 D = ${D} < 0（実数解なし）`, D };
    const x1 = (-B + Math.sqrt(D)) / (2 * A), x2 = (-B - Math.sqrt(D)) / (2 * A);
    return { msg: D === 0 ? `重解 x = ${x1}` : `x = ${Math.round(x1 * 10000) / 10000}, ${Math.round(x2 * 10000) / 10000}`, D };
  }, [a, b, c]);
  return (
    <div className={ROOT}>
      <div className={H}>📐 二次方程式ソルバー（ax²+bx+c=0）</div>
      <div className={`grid max-w-md gap-2 ${phone ? "grid-cols-1" : "grid-cols-3"}`}>
        <label className={LBL}>a<input className={IN} type="number" value={a} onChange={(e) => setA(e.target.value)} /></label>
        <label className={LBL}>b<input className={IN} type="number" value={b} onChange={(e) => setB(e.target.value)} /></label>
        <label className={LBL}>c<input className={IN} type="number" value={c} onChange={(e) => setC(e.target.value)} /></label>
      </div>
      <div className="text-lg">{r.msg}</div>
      {r.D !== undefined && <div className="text-sm text-slate-400">判別式 D = {r.D}</div>}
    </div>
  );
}

/* ---------------- 素数 ---------------- */
function isPrime(n: number): boolean {
  if (n < 2) return false;
  for (let i = 2; i * i <= n; i++) if (n % i === 0) return false;
  return true;
}
export function PrimesApp() {
  const [n, setN] = useState("97");
  const [limit, setLimit] = useState("100");
  const v = parseInt(n);
  const list = useMemo(() => {
    const L = Math.min(100000, parseInt(limit) || 0);
    const out: number[] = [];
    for (let i = 2; i <= L; i++) if (isPrime(i)) out.push(i);
    return out;
  }, [limit]);
  return (
    <div className={ROOT}>
      <div className={H}>🔢 素数チェッカー</div>
      <label className={LBL}>調べる数<input className={IN} type="number" value={n} onChange={(e) => setN(e.target.value)} /></label>
      <div className="text-lg">{isNaN(v) ? <span className="text-slate-400">数を入力してください</span> : v > 1e12 ? <span className="text-rose-300">大きすぎて判定できません（1,000,000,000,000 以下にしてください）</span> : isPrime(v) ? <span className="text-emerald-300">{v} は素数です ✨</span> : <span className="text-rose-300">{v} は素数ではありません</span>}</div>
      <label className={LBL}>一覧の上限<input className={IN} type="number" value={limit} onChange={(e) => setLimit(e.target.value)} /></label>
      <div className="text-sm text-slate-300">{list.length} 個：{list.length === 0 ? "（その範囲に素数はありません）" : <>{list.slice(0, 200).join(", ")}{list.length > 200 ? " …" : ""}</>}</div>
    </div>
  );
}

/* ---------------- GCD / LCM ---------------- */
export function GcdLcmApp() {
  const phone = usePhoneLayout();
  const [a, setA] = useState("24");
  const [b, setB] = useState("36");
  const A = Math.abs(parseInt(a) || 0), B = Math.abs(parseInt(b) || 0);
  const g = gcd(A, B);
  const l = A && B ? (A / g) * B : 0;
  return (
    <div className={ROOT}>
      <div className={H}>✖️ 最大公約数・最小公倍数</div>
      <div className={`grid max-w-sm gap-2 ${phone ? "grid-cols-1" : "grid-cols-2"}`}>
        <label className={LBL}>数1<input className={IN} type="number" value={a} onChange={(e) => setA(e.target.value)} /></label>
        <label className={LBL}>数2<input className={IN} type="number" value={b} onChange={(e) => setB(e.target.value)} /></label>
      </div>
      <div className="text-lg">最大公約数（GCD）：<b>{g}</b></div>
      <div className="text-lg">最小公倍数（LCM）：<b>{l}</b></div>
    </div>
  );
}

/* ---------------- 比率 ---------------- */
export function RatioApp() {
  const [a, setA] = useState("2");
  const [b, setB] = useState("3");
  const [c, setC] = useState("10");
  const A = parseFloat(a) || 0, B = parseFloat(b) || 0, C = parseFloat(c) || 0;
  const x = B !== 0 ? (A * C) / B : NaN;
  const g = gcd(Math.round(A), Math.round(B)) || 1;
  return (
    <div className={ROOT}>
      <div className={H}>⚖️ 比率・比例式ソルバー</div>
      <div className="flex flex-wrap items-center gap-2 font-mono text-lg">
        <input className={`${IN} w-20`} value={a} onChange={(e) => setA(e.target.value)} />
        <span>:</span>
        <input className={`${IN} w-20`} value={b} onChange={(e) => setB(e.target.value)} />
        <span>=</span>
        <input className={`${IN} w-20`} value={c} onChange={(e) => setC(e.target.value)} />
        <span>:</span>
        <span className="text-emerald-300">{isFinite(x) ? Math.round(x * 10000) / 10000 : "—"}</span>
      </div>
      <div className="text-sm text-slate-400">{A} : {B} を簡単にすると {Math.round(A) / g} : {Math.round(B) / g}</div>
    </div>
  );
}

/* ---------------- パーセント ---------------- */
export function PercentApp() {
  const phone = usePhoneLayout();
  const [x, setX] = useState("20");
  const [y, setY] = useState("1500");
  const X = parseFloat(x) || 0, Y = parseFloat(y) || 0;
  const fmt = (n: number) => String(Math.round(n * 10000) / 10000);
  return (
    <div className={ROOT}>
      <div className={H}>％ パーセント計算</div>
      <div className={`grid max-w-sm gap-2 ${phone ? "grid-cols-1" : "grid-cols-2"}`}>
        <label className={LBL}>パーセント<input className={IN} type="number" value={x} onChange={(e) => setX(e.target.value)} /></label>
        <label className={LBL}>元の数<input className={IN} type="number" value={y} onChange={(e) => setY(e.target.value)} /></label>
      </div>
      <div className="flex flex-col gap-1 text-sm">
        <div>{Y} の {X}% は <b>{fmt((Y * X) / 100)}</b></div>
        <div>{X} は {Y} の <b>{Y ? Math.round((X / Y) * 10000) / 100 : "—"}%</b></div>
        <div>{Y} を {X}% 増やすと <b>{fmt(Y * (1 + X / 100))}</b>、減らすと <b>{fmt(Y * (1 - X / 100))}</b></div>
      </div>
    </div>
  );
}
