import { useState } from "react";

const KEYS = ["C", "←", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "−", "1", "2", "3", "+", "±", "0", ".", "="];

function evaluate(expr: string): string {
  const js = expr.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-");
  if (!/^[0-9+\-*/.()% ]+$/.test(js)) return "Error";
  try {
    const result = Function(`"use strict"; return (${js})`)() as number;
    if (typeof result !== "number" || !isFinite(result)) return "Error";
    return String(Math.round(result * 1e10) / 1e10);
  } catch {
    return "Error";
  }
}

export default function CalculatorApp() {
  const [expr, setExpr] = useState("");
  const [done, setDone] = useState(false);

  const press = (key: string) => {
    if (key === "C") {
      setExpr("");
      setDone(false);
    } else if (key === "←") {
      setExpr((e) => e.slice(0, -1));
    } else if (key === "=") {
      setExpr((e) => evaluate(e));
      setDone(true);
    } else if (key === "±") {
      setExpr((e) => (e.startsWith("-") ? e.slice(1) : "-" + e));
    } else {
      setExpr((e) => (done && /[0-9.]/.test(key) ? key : e + key));
      setDone(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-slate-900 p-3">
      <div className="mb-3 flex min-h-16 items-end justify-end overflow-hidden rounded-xl bg-black/40 px-4 py-3">
        <span className="break-all text-right font-mono text-3xl text-white">{expr || "0"}</span>
      </div>
      <div className="grid flex-1 grid-cols-4 gap-2">
        {KEYS.map((k) => (
          <button
            key={k}
            className={`rounded-xl text-lg font-medium ${
              k === "="
                ? "bg-sky-600 text-white hover:bg-sky-500"
                : "÷×−+".includes(k) || k === "%"
                  ? "bg-white/15 text-sky-200 hover:bg-white/25"
                  : "bg-white/5 text-slate-100 hover:bg-white/10"
            }`}
            onClick={() => press(k)}
          >
            {k}
          </button>
        ))}
      </div>
    </div>
  );
}
