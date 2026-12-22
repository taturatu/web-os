import { useCallback, useEffect, useMemo, useState } from "react";

/** Password generator using crypto.getRandomValues (no Math.random). */

const SETS = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{}<>?",
};

function secureRandomInt(max: number): number {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0xffffffff / max) * max;
  let v: number;
  do {
    crypto.getRandomValues(buf);
    v = buf[0];
  } while (v >= limit);
  return v % max;
}

export default function PasswordGenApp() {
  const [length, setLength] = useState(16);
  const [use, setUse] = useState({ lower: true, upper: true, digits: true, symbols: true });
  const [password, setPassword] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  const generate = useCallback(() => {
    const pool = [
      ...(use.lower ? SETS.lower : ""),
      ...(use.upper ? SETS.upper : ""),
      ...(use.digits ? SETS.digits : ""),
      ...(use.symbols ? SETS.symbols : ""),
    ].join("");
    if (!pool) return;
    let out = "";
    for (let i = 0; i < length; i++) out += pool[secureRandomInt(pool.length)];
    setPassword(out);
    setCopied(false);
    setHistory((h) => [out, ...h].slice(0, 10));
  }, [length, use]);

  useEffect(() => {
    generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const poolSize = useMemo(
    () =>
      (use.lower ? SETS.lower.length : 0) +
      (use.upper ? SETS.upper.length : 0) +
      (use.digits ? SETS.digits.length : 0) +
      (use.symbols ? SETS.symbols.length : 0),
    [use],
  );
  const entropy = poolSize > 1 ? Math.round(length * Math.log2(poolSize)) : 0;
  const strength =
    entropy >= 100 ? { label: "非常に強い", cls: "bg-emerald-500", pct: 100 } :
    entropy >= 70 ? { label: "強い", cls: "bg-lime-500", pct: 75 } :
    entropy >= 45 ? { label: "普通", cls: "bg-amber-500", pct: 50 } :
    { label: "弱い", cls: "bg-red-500", pct: 25 };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch { /* clipboard unavailable */ }
  };

  const toggle = (key: keyof typeof SETS) =>
    setUse((u) => {
      const next = { ...u, [key]: !u[key] };
      // keep at least one set enabled
      return Object.values(next).some(Boolean) ? next : u;
    });

  const labels: Record<keyof typeof SETS, string> = {
    lower: "小文字 abc",
    upper: "大文字 ABC",
    digits: "数字 123",
    symbols: "記号 !@#",
  };

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto bg-slate-950 p-4 text-slate-100">
      <div className="rounded-xl bg-slate-900 px-4 py-3">
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 break-all font-mono text-lg">{password || "—"}</code>
          <button
            onClick={() => void copy()}
            className="shrink-0 rounded-full bg-white/10 px-3.5 py-1.5 text-xs hover:bg-white/20"
          >
            {copied ? "✅ コピー済み" : "📋 コピー"}
          </button>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
          <div className={`h-full ${strength.cls}`} style={{ width: `${strength.pct}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-slate-400">
          強さ: {strength.label}（約 {entropy} ビット相当）
        </p>
      </div>

      <label className="block">
        <span className="mb-1 flex justify-between text-xs text-slate-400">
          <span>長さ</span>
          <span className="text-sm text-slate-100">{length} 文字</span>
        </span>
        <input
          type="range"
          min={6}
          max={64}
          value={length}
          onChange={(e) => setLength(Number(e.target.value))}
          className="w-full accent-sky-500"
        />
      </label>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(SETS) as (keyof typeof SETS)[]).map((key) => (
          <button
            key={key}
            onClick={() => toggle(key)}
            className={`rounded-full px-3.5 py-1.5 text-sm ${
              use[key] ? "bg-sky-600 text-white" : "bg-white/10 text-slate-400 hover:bg-white/20"
            }`}
          >
            {labels[key]}
          </button>
        ))}
      </div>

      <button
        onClick={generate}
        className="rounded-full bg-sky-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-sky-500"
      >
        🔄 新しく生成
      </button>

      {history.length > 1 && (
        <div>
          <div className="mb-1 text-xs text-slate-500">このセッションの履歴（保存されません）</div>
          <ul className="space-y-1">
            {history.slice(1).map((h, i) => (
              <li key={i} className="truncate font-mono text-xs text-slate-500">{h}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-[11px] text-slate-600">
        乱数は crypto.getRandomValues を使用。生成したパスワードはブラウザの外に送信されません。
      </p>
    </div>
  );
}
