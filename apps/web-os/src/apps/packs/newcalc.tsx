import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { AppHeader, BTN, BTN2, CARD as KIT_CARD, H, IN, LBL, ROOT, SECT as KIT_SECT, SEL, Switch, Tabs, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-newcalc";
import { I18nText } from "../../components/I18nText";

/* 400本化バッチ1（2026-11-30）：計算・数学の新規アプリ20本。
   B12（2026-12-01）で全20本を完全改修：デザイン刷新（アプリ別アクセント色の
   ヘッダー／KPIカード／セクション構成）＋実用機能を各10個以上追加。
   既存の保存キー（webos.statistics.data.v1／webos.gpa.rows.v1／
   webos.electricity.items.v1）は形式不変で維持し、追加分は新規キーを使う。 */

/* D00: local CARD/SECT now alias the shared WebUI kit (light/dark). */
const CARD = KIT_CARD;
const NUM = IN + " w-full font-mono";
const SECT = KIT_SECT;
const fmt = (v: number, d = 6): string => {
  if (typeof v !== "number" || !isFinite(v)) return "—";
  const p = 10 ** d;
  return String(Math.round(v * p) / p);
};
const fmtBig = (v: number): string => {
  if (typeof v !== "number" || !isFinite(v)) return "—";
  if (v !== 0 && (Math.abs(v) >= 1e15 || Math.abs(v) < 1e-4)) return v.toExponential(4);
  return fmt(v, 2);
};
function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 border-b border-slate-200 py-1 last:border-0 dark:border-slate-700/50">
      <span className="text-xs text-slate-500 dark:text-slate-400">{k}</span>
      <span className="font-mono text-sm tabular-nums">{v}</span>
    </div>
  );
}
const num = (s: string) => {
  const v = parseFloat(s);
  return isNaN(v) ? 0 : v;
};

/* ---------- B12 共通部品（このファイル内専用） ---------- */
const ACC: Record<string, { chip: string; grad: string; bar: string }> = {
  violet: { chip: "bg-violet-500/15 text-violet-700 dark:text-violet-300 ring-violet-400/40", grad: "from-violet-500/20", bar: "bg-violet-500" },
  sky: { chip: "bg-sky-500/15 text-sky-700 dark:text-sky-300 ring-sky-400/40", grad: "from-sky-500/20", bar: "bg-sky-500" },
  emerald: { chip: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-emerald-400/40", grad: "from-emerald-500/20", bar: "bg-emerald-500" },
  amber: { chip: "bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-amber-400/40", grad: "from-amber-500/20", bar: "bg-amber-500" },
  cyan: { chip: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 ring-cyan-400/40", grad: "from-cyan-500/20", bar: "bg-cyan-500" },
  rose: { chip: "bg-rose-500/15 text-rose-700 dark:text-rose-300 ring-rose-400/40", grad: "from-rose-500/20", bar: "bg-rose-500" },
  teal: { chip: "bg-teal-500/15 text-teal-700 dark:text-teal-300 ring-teal-400/40", grad: "from-teal-500/20", bar: "bg-teal-500" },
  lime: { chip: "bg-lime-500/15 text-lime-700 dark:text-lime-300 ring-lime-400/40", grad: "from-lime-500/20", bar: "bg-lime-500" },
  orange: { chip: "bg-orange-500/15 text-orange-700 dark:text-orange-300 ring-orange-400/40", grad: "from-orange-500/20", bar: "bg-orange-500" },
  fuchsia: { chip: "bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 ring-fuchsia-400/40", grad: "from-fuchsia-500/20", bar: "bg-fuchsia-500" },
};
/* D00: header is the kit AppHeader — no emoji icon tile (icon/acc kept
   in the signature so existing call sites stay untouched). */
function Head({ title, sub }: { icon: string; title: string; sub: string; acc: string }) {
  return <AppHeader title={title} sub={sub} />;
}
function Kpi({ k, v, acc }: { k: string; v: string; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return (
    <div className={`rounded-2xl bg-gradient-to-br ${a.grad} to-transparent bg-white p-3 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800/60 dark:shadow-none dark:ring-slate-600`}>
      <div className="text-[11px] text-slate-500 dark:text-slate-400">{k}</div>
      <div className="mt-0.5 break-all font-mono text-lg font-semibold leading-tight tabular-nums">{v}</div>
    </div>
  );
}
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
      {ok ? <I18nText jp={"コピーしました"} /> : (label ?? t("結果をコピー"))}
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
function useHist(id: string) {
  const [items, setItems] = useLocal<string[]>(`webos.newcalc.${id}.hist.v1`, []);
  const add = (s: string) => setItems((p) => [s, ...p.filter((x) => x !== s)].slice(0, 30));
  const remove = (s: string) => setItems((p) => p.filter((x) => x !== s));
  return { items, add, clear: () => setItems([]), remove };
}
function HistList({ items, clear, remove }: { items: string[]; clear: () => void; remove: (s: string) => void }) {
  const [q, setQ] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [allCopied, setAllCopied] = useState(false);
  if (!items.length) return null;
  const needle = q.trim().toLowerCase();
  const matched = needle ? items.filter((s) => s.toLowerCase().includes(needle)) : items;
  const shown = showAll ? matched : matched.slice(0, 10);
  const copy = async (s: string) => {
    try {
      await navigator.clipboard.writeText(s);
      setCopied(s);
      setTimeout(() => setCopied((p) => (p === s ? null : p)), 1500);
    } catch { /* ignore */ }
  };
  const copyMatched = async () => {
    if (!matched.length) return;
    try {
      await navigator.clipboard.writeText(matched.join("\n"));
      setAllCopied(true);
      setTimeout(() => setAllCopied(false), 1500);
    } catch { /* ignore */ }
  };
  return (
    <div className={CARD}>
      <div className="mb-1 flex items-center justify-between">
        <span className={SECT}>{t("計算履歴")}（{matched.length} / {items.length} {t("件")}）</span>
        <button className="text-xs text-slate-500 dark:text-slate-400 underline dark:text-slate-400" onClick={clear}>{t("履歴を消す")}</button>
      </div>
      <div className="mb-1 flex items-center gap-1">
        <input className={IN + " w-full"} value={q} onChange={(e) => { setQ(e.target.value); setShowAll(false); }} placeholder={t("検索")} aria-label={t("検索")} />
        {q && (
          <button className="shrink-0 rounded px-1.5 py-1 text-xs text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-300" onClick={() => { setQ(""); setShowAll(false); }} title={t("全てクリア")} aria-label={t("全てクリア")}><LucideGlyph name="x" size={13} /></button>
        )}
      </div>
      <div className="flex flex-col gap-0.5">
        {shown.map((s) => (
          <div key={s} className="flex items-center gap-1 rounded border-b border-slate-200 px-1 py-1 last:border-0 hover:bg-slate-100 dark:border-slate-700/50 dark:hover:bg-slate-800/60">
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300" title={s}>{s}</span>
            <button className="shrink-0 rounded px-1 text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100" onClick={() => void copy(s)} title={t("結果をコピー")} aria-label={t("結果をコピー")}>{copied === s ? <I18nText jp={"コピーしました"} /> : "⧉"}</button>
            <button className="shrink-0 rounded px-1 text-xs text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-300" onClick={() => remove(s)} title={t("削除")} aria-label={t("削除")}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        {shown.length === 0 && <div className="px-1 py-1 text-xs text-slate-500 dark:text-slate-400">{t("この範囲にはありません")}</div>}
      </div>
      {matched.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {matched.length > 10 && (
            <button className={BTN2} onClick={() => setShowAll((p) => !p)} aria-pressed={showAll}>{showAll ? t("先頭10件にする") : t("全件表示")}</button>
          )}
          {matched.length > 0 && (
            <button className={BTN2} onClick={() => void copyMatched()}>{allCopied ? <I18nText jp={"コピーしました"} /> : t("結果をコピー")}</button>
          )}
        </div>
      )}
    </div>
  );
}
function downloadText(name: string, text: string, mime = "text/plain") {
  try {
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch { /* ignore */ }
}

/* ---------------- 行列計算 ---------------- */
export function MatrixApp() {
  const [st, setSt] = useLocal("webos.newcalc.matrix.state.v1", {
    size: 2 as 2 | 3,
    a: ["1", "2", "3", "4", "5", "6", "7", "8", "9"],
    b: ["9", "8", "7", "6", "5", "4", "3", "2", "1"],
    op: "det",
    k: "2",
  });
  const { size, a, b, op, k } = st;
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const n = size;
  const A = a.slice(0, n * n).map(num);
  const B = b.slice(0, n * n).map(num);
  const K = num(k);
  const det = (m: number[]): number =>
    n === 2 ? m[0] * m[3] - m[1] * m[2]
    : m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
  const mulM = (x: number[], y: number[]): number[] => {
    const out = new Array(n * n).fill(0);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) for (let q = 0; q < n; q++) out[r * n + c] += x[r * n + q] * y[q * n + c];
    return out;
  };
  const result = useMemo(() => {
    if (op === "det") return { label: "det(A)", cells: [fmt(det(A))] };
    if (op === "add") return { label: "A + B", cells: A.map((v, i) => fmt(v + B[i])) };
    if (op === "sub") return { label: "A − B", cells: A.map((v, i) => fmt(v - B[i])) };
    if (op === "scalar") return { label: `${fmt(K)}A`, cells: A.map((v) => fmt(v * K)) };
    if (op === "pow2") return { label: "A²", cells: mulM(A, A).map((v) => fmt(v)) };
    if (op === "pow3") return { label: "A³", cells: mulM(mulM(A, A), A).map((v) => fmt(v)) };
    if (op === "transpose") return { label: "Aᵀ", cells: A.map((_, i) => fmt(A[(i % n) * n + Math.floor(i / n)])) };
    if (op === "mul") return { label: "A × B", cells: mulM(A, B).map((v) => fmt(v)) };
    // inverse
    const d = det(A);
    if (Math.abs(d) < 1e-12) return { label: "A⁻¹", cells: [t("逆行列なし（行列式が0）")] };
    let inv: number[];
    if (n === 2) inv = [A[3] / d, -A[1] / d, -A[2] / d, A[0] / d];
    else {
      const cof = [
        A[4] * A[8] - A[5] * A[7], -(A[3] * A[8] - A[5] * A[6]), A[3] * A[7] - A[4] * A[6],
        -(A[1] * A[8] - A[2] * A[7]), A[0] * A[8] - A[2] * A[6], -(A[0] * A[7] - A[1] * A[6]),
        A[1] * A[5] - A[2] * A[4], -(A[0] * A[5] - A[2] * A[3]), A[0] * A[4] - A[1] * A[3],
      ];
      inv = [cof[0], cof[3], cof[6], cof[1], cof[4], cof[7], cof[2], cof[5], cof[8]].map((v) => v / d);
    }
    return { label: "A⁻¹", cells: inv.map((v) => fmt(v)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [op, a, b, size, k]);
  const trace = A.reduce((s, v, i) => (i % (n + 1) === 0 ? s + v : s), 0);
  const eigen = useMemo(() => {
    if (n !== 2) return null;
    const tr = A[0] + A[3];
    const dd = det(A);
    const disc = tr * tr - 4 * dd;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      return `${fmt((tr + sq) / 2)}, ${fmt((tr - sq) / 2)}`;
    }
    const sq = Math.sqrt(-disc);
    return `${fmt(tr / 2)} ± ${fmt(sq / 2)}i`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a, size]);
  const hist = useHist("matrix");
  useAutoHist(`${op}|${a.join()}|${b.join()}|${size}|${k}`, `${result.label} = ${result.cells.join(", ")}`, hist.add);
  const grid = (vals: string[], key: "a" | "b", label: string) => (
    <div className={CARD}>
      <div className="mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }}>
        {vals.slice(0, n * n).map((v, i) => (
          <input key={i} className={NUM} value={v} inputMode="decimal"
            onChange={(e) => { const nx = [...vals]; nx[i] = e.target.value; set({ [key]: nx } as Partial<typeof st>); }} />
        ))}
      </div>
    </div>
  );
  const fill = (key: "a" | "b", kind: "eye" | "zero" | "rand") => {
    const vals = Array.from({ length: 9 }, (_, i) => {
      const r = Math.floor(i / 3), c = i % 3;
      if (kind === "zero") return "0";
      if (kind === "eye") return r === c ? "1" : "0";
      return String(Math.floor(Math.random() * 19) - 9);
    });
    set({ [key]: vals } as Partial<typeof st>);
  };
  const resultText = `${result.label} = ${result.cells.join(", ")}`;
  return (
    <div className={ROOT}>
      <Head icon="calculator" title={t("行列計算")} sub={t("行列の演算と性質をまとめて計算")} acc="violet" />
      <div className="flex flex-wrap items-center gap-2">
        <Tabs
          ariaLabel={t("行列計算")}
          items={[{ value: "2", label: "2×2" }, { value: "3", label: "3×3" }]}
          value={String(size) as "2" | "3"}
          onChange={(v) => set({ size: Number(v) as 2 | 3 })}
        />
        <select className={SEL} value={op} onChange={(e) => set({ op: e.target.value })}>
          <option value="det">{t("行列式")}</option>
          <option value="inv">{t("逆行列")}</option>
          <option value="add">{t("和 A+B")}</option>
          <option value="sub">{t("差 A−B")}</option>
          <option value="mul">{t("積 A×B")}</option>
          <option value="transpose">{t("転置")}</option>
          <option value="scalar">{t("スカラー倍")}</option>
          <option value="pow2">{t("2乗 A²")}</option>
          <option value="pow3">{t("3乗 A³")}</option>
        </select>
        {op === "scalar" && (
          <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">k
            <input className={IN + " w-20 font-mono"} value={k} inputMode="decimal" onChange={(e) => set({ k: e.target.value })} />
          </label>
        )}
        <button className={BTN2} onClick={() => set({ a: b, b: a })}>A⇔B {t("入れ替え")}</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">{grid(a, "a", "A")}{grid(b, "b", "B")}</div>
      <div className="flex flex-wrap gap-2">
        <span className={SECT}>{t("自動生成")}:</span>
        {(["a", "b"] as const).map((key) => (
          <span key={key} className="flex gap-1">
            <button className={BTN2} onClick={() => fill(key, "eye")}>{key.toUpperCase()}={t("単位行列")}</button>
            <button className={BTN2} onClick={() => fill(key, "zero")}>{key.toUpperCase()}={t("零行列")}</button>
            <button className={BTN2} onClick={() => fill(key, "rand")}>{key.toUpperCase()}={t("ランダム")}</button>
          </span>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi k="det(A)" v={fmt(det(A))} acc="violet" />
        <Kpi k="det(B)" v={fmt(det(B))} acc="violet" />
        <Kpi k={t("トレース（対角和）")} v={fmt(trace)} acc="violet" />
      </div>
      <div className={CARD}>
        <div className="mb-2 flex items-center justify-between">
          <span className={SECT}>{result.label}</span>
          <span className="flex gap-1">
            <button className={BTN2} onClick={() => { if (result.cells.length === n * n) { const nx = [...a]; result.cells.forEach((c, i) => { nx[i] = c; }); set({ a: nx }); } }}>{t("結果をAにセット")}</button>
            <CopyBtn text={resultText} />
          </span>
        </div>
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${result.cells.length === 1 ? 1 : n}, minmax(0,1fr))` }}>
          {result.cells.map((c, i) => <div key={i} className="rounded-[10px] bg-slate-100 px-2 py-2 text-center font-mono text-sm tabular-nums ring-1 ring-slate-200 dark:bg-slate-900/60 dark:ring-slate-700">{c}</div>)}
        </div>
        {n === 2 && eigen && <div className="pt-2"><Row k={t("固有値（A）")} v={eigen} /></div>}
        {n === 3 && <div className="pt-2 text-xs text-slate-500 dark:text-slate-400">{t("固有値は2×2のときだけ表示します")}</div>}
      </div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- ベクトル計算 ---------------- */
export function VectorApp() {
  const [st, setSt] = useLocal("webos.newcalc.vector.state.v1", {
    dim: 3 as 2 | 3,
    a: ["1", "2", "3"],
    b: ["4", "5", "6"],
    c: ["1", "0", "2"],
    k: "2",
  });
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const d = st.dim;
  const A = st.a.slice(0, d).map(num), B = st.b.slice(0, d).map(num), C = st.c.slice(0, d).map(num);
  const K = num(st.k);
  const dot = A.reduce((s, v, i) => s + v * B[i], 0);
  const cross3 = (x: number[], y: number[]) => [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  const cross = d === 3 ? cross3(A, B) : [0, 0, A[0] * B[1] - A[1] * B[0]];
  const nA = Math.hypot(...A), nB = Math.hypot(...B);
  const angle = nA && nB ? (Math.acos(Math.min(1, Math.max(-1, dot / (nA * nB)))) * 180) / Math.PI : NaN;
  const dist = Math.hypot(...A.map((v, i) => v - B[i]));
  const proj = nB ? B.map((v) => (v * dot) / (nB * nB)) : B.map(() => NaN);
  const triple = d === 3 ? A.reduce((s, v, i) => s + v * cross3(B, C)[i], 0) : NaN;
  const relation = !nA || !nB ? "—" : Math.abs(dot) < 1e-12 ? t("垂直") : Math.abs(Math.abs(dot) - nA * nB) < 1e-9 ? t("平行") : angle < 90 ? t("鋭角") : t("鈍角");
  const vstr = (v: number[]) => `(${v.map((x) => fmt(x)).join(", ")})`;
  const hist = useHist("vector");
  useAutoHist(`${st.a.join()}|${st.b.join()}|${st.c.join()}|${d}|${st.k}`, `A·B=${fmt(dot)} |A|=${fmt(nA)} ∠=${isFinite(angle) ? fmt(angle) + "°" : "—"}`, hist.add);
  const vecIn = (vals: string[], key: "a" | "b" | "c", label: string) => (
    <div className={CARD}>
      <div className="mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div className="flex gap-1">
        {vals.slice(0, d).map((v, i) => (
          <input key={i} className={NUM} value={v} inputMode="decimal"
            onChange={(e) => { const nx = [...vals]; nx[i] = e.target.value; set({ [key]: nx } as Partial<typeof st>); }} />
        ))}
      </div>
    </div>
  );
  const resultText = [
    `${t("内積 A·B")}: ${fmt(dot)}`, `${t("外積 A×B")}: ${vstr(cross)}`,
    `|A|: ${fmt(nA)}`, `|B|: ${fmt(nB)}`, `${t("なす角")}: ${isFinite(angle) ? fmt(angle) + "°" : "—"}`,
    `A + B: ${vstr(A.map((v, i) => v + B[i]))}`, `A − B: ${vstr(A.map((v, i) => v - B[i]))}`,
  ].join("\n");
  return (
    <div className={ROOT}>
      <Head icon="➡️" title={t("ベクトル計算")} sub={t("内積・外積から射影と判定まで")} acc="sky" />
      <div className="flex flex-wrap gap-2">
        <Tabs ariaLabel={t("ベクトル計算")} items={[{ value: "2", label: t("2次元") }, { value: "3", label: t("3次元") }]} value={String(d)} onChange={(v) => set({ dim: Number(v) as 2 | 3 })} />
        <button className={BTN2} onClick={() => set({ a: st.b, b: st.a })}>A⇔B {t("入れ替え")}</button>
        <button className={BTN2} onClick={() => set({ a: st.a.map(() => String(Math.floor(Math.random() * 19) - 9)), b: st.b.map(() => String(Math.floor(Math.random() * 19) - 9)) })}>{t("ランダム生成")}</button>
        <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">k
          <input className={IN + " w-20 font-mono"} value={st.k} inputMode="decimal" onChange={(e) => set({ k: e.target.value })} />
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">{vecIn(st.a, "a", "A (x, y" + (d === 3 ? ", z" : "") + ")")}{vecIn(st.b, "b", "B (x, y" + (d === 3 ? ", z" : "") + ")")}</div>
      {d === 3 && vecIn(st.c, "c", "C (x, y, z)")}
      <div className="grid gap-2 sm:grid-cols-3">
        <Kpi k={t("内積 A·B")} v={fmt(dot)} acc="sky" />
        <Kpi k={t("なす角")} v={isFinite(angle) ? fmt(angle) + "°" : "—"} acc="sky" />
        <Kpi k={t("関係")} v={relation} acc="sky" />
      </div>
      <div className={CARD}>
        <Row k={t("外積 A×B")} v={vstr(cross)} />
        <Row k="|A|" v={fmt(nA)} />
        <Row k="|B|" v={fmt(nB)} />
        <Row k="A + B" v={vstr(A.map((v, i) => v + B[i]))} />
        <Row k="A − B" v={vstr(A.map((v, i) => v - B[i]))} />
        <Row k={t("距離 |A−B|")} v={fmt(dist)} />
        <Row k={`${fmt(K)}A`} v={vstr(A.map((v) => v * K))} />
        <Row k={t("単位ベクトル A")} v={nA ? vstr(A.map((v) => v / nA)) : "—"} />
        <Row k={t("単位ベクトル B")} v={nB ? vstr(B.map((v) => v / nB)) : "—"} />
        <Row k={t("射影（AのB方向）")} v={vstr(proj)} />
        <Row k={t("平行四辺形の面積 |A×B|")} v={fmt(Math.hypot(...cross))} />
        {d === 3 && <Row k={t("スカラー三重積 A·(B×C)")} v={fmt(triple)} />}
        <div className="pt-2 text-right"><CopyBtn text={resultText} /></div>
      </div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- 統計計算 ---------------- */
export function StatisticsApp() {
  const [text, setText] = useLocal("webos.statistics.data.v1", "72 85 90 65 85 78 92 85 60 77");
  const [dec, setDec] = useLocal("webos.newcalc.statistics.dec.v1", 2);
  const [snaps, setSnaps] = useLocal<string[]>("webos.newcalc.statistics.snaps.v1", []);
  const vals = useMemo(() => text.split(/[\s,、]+/).map((s) => parseFloat(s)).filter((v) => isFinite(v)), [text]);
  const st = useMemo(() => {
    if (!vals.length) return null;
    const sorted = [...vals].sort((x, y) => x - y);
    const sum = vals.reduce((s, v) => s + v, 0);
    const mean = sum / vals.length;
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    const freq = new Map<number, number>();
    vals.forEach((v) => freq.set(v, (freq.get(v) ?? 0) + 1));
    const maxF = Math.max(...freq.values());
    const mode = [...freq.entries()].filter(([, c]) => c === maxF).map(([v]) => v);
    const varP = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length;
    const varS = vals.length > 1 ? vals.reduce((s, v) => s + (v - mean) ** 2, 0) / (vals.length - 1) : 0;
    const quantile = (p: number) => {
      const idx = (sorted.length - 1) * p;
      const lo = Math.floor(idx), hi = Math.ceil(idx);
      return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
    };
    const q1 = quantile(0.25), q3 = quantile(0.75);
    const iqr = q3 - q1;
    const outliers = sorted.filter((v) => v < q1 - 1.5 * iqr || v > q3 + 1.5 * iqr);
    const geo = vals.every((v) => v > 0) ? Math.exp(vals.reduce((s, v) => s + Math.log(v), 0) / vals.length) : NaN;
    const harm = vals.every((v) => v !== 0) ? vals.length / vals.reduce((s, v) => s + 1 / v, 0) : NaN;
    const bins = (() => {
      const bw = iqr > 0 ? iqr : (sorted[sorted.length - 1] - sorted[0]) / 5 || 1;
      const start = sorted[0];
      const nBins = Math.max(1, Math.min(12, Math.ceil((sorted[sorted.length - 1] - start) / bw) || 1));
      const arr = Array.from({ length: nBins }, (_, i) => ({ from: start + i * bw, to: start + (i + 1) * bw, count: 0 }));
      sorted.forEach((v) => {
        let bi = Math.floor((v - start) / bw);
        if (bi >= nBins) bi = nBins - 1;
        if (bi < 0) bi = 0;
        arr[bi].count++;
      });
      return arr;
    })();
    return {
      n: vals.length, sum, mean, median, mode, min: sorted[0], max: sorted[sorted.length - 1],
      sdP: Math.sqrt(varP), sdS: Math.sqrt(varS), varP, varS, sorted, freq: [...freq.entries()].sort((x, y) => x[0] - y[0]),
      q1, q3, iqr, range: sorted[sorted.length - 1] - sorted[0], cv: mean !== 0 ? (Math.sqrt(varP) / mean) * 100 : NaN,
      outliers, geo, harm, bins,
    };
  }, [vals]);
  const f = (v: number) => fmt(v, dec);
  const hist = useHist("statistics");
  useAutoHist(text, st ? `n=${st.n} ${t("平均")}=${f(st.mean)} ${t("中央値")}=${f(st.median)} SD=${f(st.sdP)}` : "", hist.add);
  const presets: [string, string][] = [
    [t("テストの点数"), "72 85 90 65 85 78 92 85 60 77"],
    [t("身長（cm）"), "158 162 170 165 171 168 160 175 169 166 172 163"],
    [t("サイコロ100回"), "12 18 15 17 16 22"],
  ];
  const resultText = st ? [
    `${t("データ数")}: ${st.n}`, `${t("合計")}: ${f(st.sum)}`, `${t("平均")}: ${f(st.mean)}`,
    `${t("中央値")}: ${f(st.median)}`, `${t("最頻値")}: ${st.mode.map((v) => f(v)).join(", ")}`,
    `Q1: ${f(st.q1)}`, `Q3: ${f(st.q3)}`, `IQR: ${f(st.iqr)}`,
    `${t("標準偏差（母集団）")}: ${f(st.sdP)}`, `${t("標準偏差（標本）")}: ${f(st.sdS)}`,
  ].join("\n") : "";
  const maxBin = st ? Math.max(1, ...st.bins.map((b) => b.count)) : 1;
  return (
    <div className={ROOT}>
      <Head icon="chart-bar" title={t("統計計算")} sub={t("四分位数・度数分布・外れ値まで")} acc="emerald" />
      <label className={LBL}>{t("数値を空白・カンマ区切りで入力")}
        <textarea className={IN + " min-h-24 font-mono"} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <span className={SECT}>{t("サンプルデータ")}:</span>
        {presets.map(([name, data]) => (
          <button key={name} className={BTN2} onClick={() => setText(data)}>{name}</button>
        ))}
        <span className="ml-auto flex items-center gap-2">
          <span className={SECT}>{t("小数桁")}:</span>
          <Tabs ariaLabel={t("小数桁")} items={[0, 1, 2, 4, 6].map((v) => ({ value: String(v), label: String(v) }))} value={String(dec)} onChange={(v) => setDec(Number(v))} />
        </span>
      </div>
      {st ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Kpi k={t("平均")} v={f(st.mean)} acc="emerald" />
            <Kpi k={t("中央値")} v={f(st.median)} acc="emerald" />
            <Kpi k={t("標準偏差（母集団）")} v={f(st.sdP)} acc="emerald" />
            <Kpi k={t("データ数")} v={String(st.n)} acc="emerald" />
          </div>
          <div className={CARD}>
            <Row k={t("合計")} v={f(st.sum)} />
            <Row k={t("最頻値")} v={st.mode.map((v) => f(v)).join(", ")} />
            <Row k={t("最小 / 最大")} v={`${f(st.min)} / ${f(st.max)}`} />
            <Row k={t("範囲")} v={f(st.range)} />
            <Row k={t("第1四分位数 Q1")} v={f(st.q1)} />
            <Row k={t("第3四分位数 Q3")} v={f(st.q3)} />
            <Row k="IQR" v={f(st.iqr)} />
            <Row k={t("分散（母集団）")} v={f(st.varP)} />
            <Row k={t("分散（標本）")} v={f(st.varS)} />
            <Row k={t("標準偏差（標本）")} v={f(st.sdS)} />
            <Row k={t("変動係数")} v={isFinite(st.cv) ? f(st.cv) + "%" : "—"} />
            <Row k={t("幾何平均")} v={f(st.geo)} />
            <Row k={t("調和平均")} v={f(st.harm)} />
            <Row k={t("外れ値（IQR法）")} v={st.outliers.length ? st.outliers.map((v) => f(v)).join(", ") : t("なし")} />
            <div className="pt-2 text-xs text-slate-500 dark:text-slate-400">{t("ソート済み")}: <span className="font-mono text-slate-700 dark:text-slate-200">{st.sorted.map((v) => f(v)).join(", ")}</span></div>
            <div className="flex flex-wrap gap-2 pt-2">
              <CopyBtn text={resultText} />
              <button className={BTN2} onClick={() => downloadText("statistics.csv", "value\n" + st.sorted.join("\n"), "text/csv")}>{t("CSVを書き出し")}</button>
              <button className={BTN2} onClick={() => setSnaps([`n=${st.n} ${t("平均")} ${f(st.mean)} / ${t("中央値")} ${f(st.median)} / SD ${f(st.sdP)}`, ...snaps].slice(0, 20))}>{t("この結果を記録")}</button>
            </div>
          </div>
          <div className={CARD}>
            <div className={SECT + " mb-2"}>{t("ヒストグラム")}</div>
            <div className="flex flex-col gap-1">
              {st.bins.map((b, i) => (
                <div key={i} className="flex items-center gap-2 text-xs">
                  <span className="w-28 shrink-0 font-mono text-slate-500 dark:text-slate-400">{f(b.from)}–{f(b.to)}</span>
                  <div className="h-3 flex-1 overflow-hidden rounded bg-slate-200 dark:bg-slate-900/60">
                    <div className={`h-full ${ACC.emerald.bar}`} style={{ width: `${(b.count / maxBin) * 100}%` }} />
                  </div>
                  <span className="w-8 text-right font-mono">{b.count}</span>
                </div>
              ))}
            </div>
          </div>
          <div className={CARD}>
            <div className={SECT + " mb-2"}>{t("度数分布")}</div>
            <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-3">
              {st.freq.map(([v, c]) => (
                <div key={v} className="flex items-baseline justify-between border-b border-slate-200 py-0.5 dark:border-slate-700/50">
                  <span className="font-mono text-sm">{f(v)}</span>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{c} ({fmt((c / st.n) * 100, 1)}%)</span>
                </div>
              ))}
            </div>
          </div>
          {snaps.length > 0 && (
            <div className={CARD}>
              <div className="mb-1 flex items-center justify-between">
                <span className={SECT}>{t("記録した結果")}</span>
                <button className="text-xs text-slate-500 dark:text-slate-400 underline dark:text-slate-400" onClick={() => setSnaps([])}>{t("履歴を消す")}</button>
              </div>
              {snaps.map((s, i) => <div key={i} className="truncate rounded border-b border-slate-200 px-1 py-1 font-mono text-xs text-slate-600 tabular-nums last:border-0 hover:bg-slate-100 dark:border-slate-700/50 dark:text-slate-300 dark:hover:bg-slate-800/60">{s}</div>)}
            </div>
          )}
        </>
      ) : <div className="text-sm text-slate-500 dark:text-slate-400">{t("数値を入力してください")}</div>}
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- 確率・組合せ計算 ---------------- */
function fact(n: number): number { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; }
function lgamma(x: number): number {
  const c = [0.9999999999998099, 676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406, 12.507343278686905, -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1;
  let a = c[0];
  for (let i = 1; i < c.length; i++) a += c[i] / (x + i);
  const tt = x + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(tt) - tt + Math.log(a);
}
const logFact = (n: number) => lgamma(n + 1);
const logComb = (n: number, r: number) => logFact(n) - logFact(r) - logFact(n - r);
export function ProbabilityApp() {
  const [st, setSt] = useLocal("webos.newcalc.probability.state.v1", {
    n: "10", r: "3", dice: "7", bp: "30", bk: "2", lotT: "50", lotW: "5", lotD: "3",
  });
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const N = Math.max(0, Math.floor(num(st.n))), R = Math.max(0, Math.floor(num(st.r)));
  const big = N > 170;
  const nPr = R > N ? NaN : big ? Math.exp(logFact(N) - logFact(N - R)) : fact(N) / fact(N - R);
  const nCr = R > N ? NaN : big ? Math.exp(logComb(N, R)) : fact(N) / (fact(R) * fact(N - R));
  const nHr = big ? Math.exp(logComb(N + R - 1, R)) : N >= 1 && R >= 0 ? fact(N + R - 1) / (fact(R) * fact(N - 1)) : NaN;
  const nPowR = N ** R;
  const circ = N >= 2 ? (big ? Math.exp(logFact(N - 1)) : fact(N - 1)) : NaN;
  const d = Math.floor(num(st.dice));
  const diceCount = d >= 2 && d <= 12 ? 6 - Math.abs(7 - d) : 0;
  const dice3Count = (() => {
    let c = 0;
    for (let x = 1; x <= 6; x++) for (let y = 1; y <= 6; y++) for (let z = 1; z <= 6; z++) if (x + y + z === d) c++;
    return d >= 3 && d <= 18 ? c : 0;
  })();
  const P = Math.min(100, Math.max(0, num(st.bp))) / 100;
  const BK = Math.max(0, Math.floor(num(st.bk)));
  const binom1 = BK <= N ? Math.exp(logComb(N, BK) + BK * Math.log(P || 1e-300) + (N - BK) * Math.log(1 - P || 1e-300)) : NaN;
  const binomLe = (() => {
    if (BK > N || P <= 0) return P <= 0 ? 1 : NaN;
    let s = 0;
    for (let kk = 0; kk <= BK; kk++) s += Math.exp(logComb(N, kk) + kk * Math.log(P) + (N - kk) * Math.log(1 - P || 1e-300));
    return Math.min(1, s);
  })();
  const atLeast1 = 1 - (1 - P) ** N;
  const LT = Math.max(0, Math.floor(num(st.lotT))), LW = Math.max(0, Math.floor(num(st.lotW))), LD = Math.max(0, Math.floor(num(st.lotD)));
  const lotProb = LT > 0 && LD <= LT && LW <= LT ? 1 - Math.exp(logComb(LT - LW, LD) - logComb(LT, LD)) : NaN;
  const hist = useHist("probability");
  useAutoHist(`${st.n}|${st.r}|${st.dice}|${st.bp}|${st.bk}|${st.lotT}|${st.lotW}|${st.lotD}`,
    `n=${N} r=${R} nPr=${fmtBig(nPr)} nCr=${fmtBig(nCr)}`, hist.add);
  const pct = (v: number) => (isFinite(v) ? fmt(v * 100, 2) + "%" : "—");
  const resultText = [
    `nPr: ${fmtBig(nPr)}`, `nCr: ${fmtBig(nCr)}`, `n!: ${big ? fmtBig(Math.exp(logFact(N))) : fmt(fact(N), 0)}`,
    `${t("サイコロ2個の合計")} ${d}: ${diceCount}/36 (${pct(diceCount / 36)})`,
  ].join("\n");
  return (
    <div className={ROOT}>
      <Head icon="dices" title={t("確率・組合せ計算")} sub={t("大きな数にも対応（対数計算）")} acc="amber" />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>n<input className={NUM} value={st.n} inputMode="numeric" onChange={(e) => set({ n: e.target.value })} /></label>
        <label className={LBL}>r<input className={NUM} value={st.r} inputMode="numeric" onChange={(e) => set({ r: e.target.value })} /></label>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Kpi k={`nPr（${t("順列")}）`} v={fmtBig(nPr)} acc="amber" />
        <Kpi k={`nCr（${t("組合せ")}）`} v={fmtBig(nCr)} acc="amber" />
        <Kpi k="n!" v={N <= 1000 ? fmtBig(Math.exp(logFact(N))) : "—"} acc="amber" />
      </div>
      <div className={CARD}>
        <Row k={t("重複順列 n^r")} v={fmtBig(nPowR)} />
        <Row k={t("重複組合せ nHr")} v={isFinite(nHr) ? fmtBig(nHr) : "—"} />
        <Row k={t("円順列 (n-1)!")} v={isFinite(circ) ? fmtBig(circ) : "—"} />
        <Row k={t("数珠順列 (n-1)!/2")} v={isFinite(circ) ? fmtBig(circ / 2) : "—"} />
        <div className="pt-2 text-right"><CopyBtn text={resultText} /></div>
      </div>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("二項分布")}</div>
        <div className="grid grid-cols-2 gap-2">
          <label className={LBL}>{t("成功確率（%）")}<input className={NUM} value={st.bp} inputMode="decimal" onChange={(e) => set({ bp: e.target.value })} /></label>
          <label className={LBL}>{t("成功回数 k")}<input className={NUM} value={st.bk} inputMode="numeric" onChange={(e) => set({ bk: e.target.value })} /></label>
        </div>
        <div className="pt-2">
          <Row k={t("ちょうどk回成功する確率")} v={pct(binom1)} />
          <Row k={t("k回以下成功する確率")} v={pct(binomLe)} />
          <Row k={t("少なくとも1回成功する確率")} v={pct(atLeast1)} />
        </div>
      </div>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("くじ引き")}</div>
        <div className="grid grid-cols-3 gap-2">
          <label className={LBL}>{t("全体の本数")}<input className={NUM} value={st.lotT} inputMode="numeric" onChange={(e) => set({ lotT: e.target.value })} /></label>
          <label className={LBL}>{t("当たりの本数")}<input className={NUM} value={st.lotW} inputMode="numeric" onChange={(e) => set({ lotW: e.target.value })} /></label>
          <label className={LBL}>{t("引く本数")}<input className={NUM} value={st.lotD} inputMode="numeric" onChange={(e) => set({ lotD: e.target.value })} /></label>
        </div>
        <div className="pt-2"><Row k={t("当たりを1本以上含む確率")} v={pct(lotProb)} /></div>
      </div>
      <label className={LBL}>{t("サイコロ2個の合計")}
        <input className={NUM} value={st.dice} inputMode="numeric" onChange={(e) => set({ dice: e.target.value })} />
      </label>
      <div className={CARD}>
        <Row k={t("出る確率")} v={diceCount ? `${diceCount}/36（${fmt((diceCount / 36) * 100, 2)}%）` : "—"} />
        <Row k={t("サイコロ3個の合計の確率")} v={dice3Count ? `${dice3Count}/216（${fmt((dice3Count / 216) * 100, 2)}%）` : "—"} />
      </div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- 三角形ソルバー ---------------- */
export function TriangleApp() {
  const [st, setSt] = useLocal("webos.newcalc.triangle.state.v1", {
    mode: "sss" as "sss" | "sas" | "asa" | "coord",
    a: "3", b: "4", c: "5", angA: "90",
    pts: ["0", "0", "4", "0", "0", "3"],
  });
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const solved = useMemo(() => {
    let A = 0, B = 0, C = 0;
    if (st.mode === "sss") { A = num(st.a); B = num(st.b); C = num(st.c); }
    else if (st.mode === "sas") {
      B = num(st.a); C = num(st.b);
      const g = (num(st.angA) * Math.PI) / 180;
      A = Math.sqrt(B * B + C * C - 2 * B * C * Math.cos(g));
    } else if (st.mode === "asa") {
      C = num(st.c);
      const aA = num(st.a), aB = num(st.b);
      const aC = 180 - aA - aB;
      if (aC <= 0 || C <= 0) return null;
      const k = C / Math.sin((aC * Math.PI) / 180);
      A = k * Math.sin((aA * Math.PI) / 180);
      B = k * Math.sin((aB * Math.PI) / 180);
    } else {
      const [x1, y1, x2, y2, x3, y3] = st.pts.map(num);
      A = Math.hypot(x3 - x2, y3 - y2);
      B = Math.hypot(x3 - x1, y3 - y1);
      C = Math.hypot(x2 - x1, y2 - y1);
    }
    const valid = A > 0 && B > 0 && C > 0 && A + B > C && B + C > A && C + A > B;
    if (!valid) return null;
    const s = (A + B + C) / 2;
    const area = Math.sqrt(Math.max(0, s * (s - A) * (s - B) * (s - C)));
    const ang = (x: number, y: number, z: number) => (Math.acos(Math.min(1, Math.max(-1, (y * y + z * z - x * x) / (2 * y * z)))) * 180) / Math.PI;
    const angs = [ang(A, B, C), ang(B, A, C), ang(C, A, B)];
    const type = A === B && B === C ? t("正三角形") : A === B || B === C || C === A ? t("二等辺三角形") : t("不等辺三角形");
    const right = angs.some((v) => Math.abs(v - 90) < 1e-7);
    const angleKind = right ? t("直角三角形") : angs.every((v) => v < 90) ? t("鋭角三角形") : t("鈍角三角形");
    const rIn = area / s;
    const rOut = (A * B * C) / (4 * area);
    const heights = [(2 * area) / A, (2 * area) / B, (2 * area) / C];
    const medians = [
      0.5 * Math.sqrt(2 * B * B + 2 * C * C - A * A),
      0.5 * Math.sqrt(2 * A * A + 2 * C * C - B * B),
      0.5 * Math.sqrt(2 * A * A + 2 * B * B - C * C),
    ];
    return { A, B, C, area, perim: A + B + C, angs, type, angleKind, rIn, rOut, heights, medians };
  }, [st]);
  const hist = useHist("triangle");
  useAutoHist(JSON.stringify(st), solved ? `a=${fmt(solved.A)} b=${fmt(solved.B)} c=${fmt(solved.C)} ${t("面積")}=${fmt(solved.area)}` : "", hist.add);
  const resultText = solved ? [
    `a: ${fmt(solved.A)}`, `b: ${fmt(solved.B)}`, `c: ${fmt(solved.C)}`,
    `${t("面積")}: ${fmt(solved.area)}`, `${t("周の長さ")}: ${fmt(solved.perim)}`,
    `${t("角A / B / C")}: ${solved.angs.map((v) => fmt(v, 2) + "°").join(" / ")}`,
  ].join("\n") : "";
  const modes: [typeof st.mode, string][] = [
    ["sss", t("3辺（SSS）")], ["sas", t("2辺と間の角（SAS）")], ["asa", t("1辺と両端の角（ASA）")], ["coord", t("3点の座標")],
  ];
  return (
    <div className={ROOT}>
      <Head icon="pencil-ruler" title={t("三角形ソルバー")} sub={t("辺と角から面積・円・高さまで")} acc="cyan" />
      <Tabs ariaLabel={t("三角形ソルバー")} items={modes.map(([m, name]) => ({ value: m, label: name }))} value={st.mode} onChange={(v) => set({ mode: v })} />
      {st.mode === "sss" && (
        <div className="grid grid-cols-3 gap-2">
          {([["a", st.a], ["b", st.b], ["c", st.c]] as const).map(([lb, v]) => (
            <label key={lb} className={LBL}>{lb}
              <input className={NUM} value={v} inputMode="decimal" onChange={(e) => set({ [lb]: e.target.value } as Partial<typeof st>)} />
            </label>
          ))}
        </div>
      )}
      {st.mode === "sas" && (
        <div className="grid grid-cols-3 gap-2">
          <label className={LBL}>b<input className={NUM} value={st.a} inputMode="decimal" onChange={(e) => set({ a: e.target.value })} /></label>
          <label className={LBL}>c<input className={NUM} value={st.b} inputMode="decimal" onChange={(e) => set({ b: e.target.value })} /></label>
          <label className={LBL}>{t("間の角A（度）")}<input className={NUM} value={st.angA} inputMode="decimal" onChange={(e) => set({ angA: e.target.value })} /></label>
        </div>
      )}
      {st.mode === "asa" && (
        <div className="grid grid-cols-3 gap-2">
          <label className={LBL}>c<input className={NUM} value={st.c} inputMode="decimal" onChange={(e) => set({ c: e.target.value })} /></label>
          <label className={LBL}>{t("角A（度）")}<input className={NUM} value={st.a} inputMode="decimal" onChange={(e) => set({ a: e.target.value })} /></label>
          <label className={LBL}>{t("角B（度）")}<input className={NUM} value={st.b} inputMode="decimal" onChange={(e) => set({ b: e.target.value })} /></label>
        </div>
      )}
      {st.mode === "coord" && (
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((pi) => (
            <div key={pi} className={CARD}>
              <div className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">{t("点")}{pi + 1} (x, y)</div>
              <div className="flex gap-1">
                {[0, 1].map((ci) => (
                  <input key={ci} className={NUM} value={st.pts[pi * 2 + ci]} inputMode="decimal"
                    onChange={(e) => { const nx = [...st.pts]; nx[pi * 2 + ci] = e.target.value; set({ pts: nx }); }} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <span className={SECT}>{t("プリセット")}:</span>
        <button className={BTN2} onClick={() => set({ mode: "sss", a: "3", b: "4", c: "5" })}>3-4-5</button>
        <button className={BTN2} onClick={() => set({ mode: "sss", a: "5", b: "5", c: "5" })}>{t("正三角形")}</button>
        <button className={BTN2} onClick={() => set({ mode: "sss", a: "1", b: "1", c: "1.41421356" })}>{t("直角二等辺三角形")}</button>
      </div>
      {solved ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Kpi k={t("面積")} v={fmt(solved.area)} acc="cyan" />
            <Kpi k={t("周の長さ")} v={fmt(solved.perim)} acc="cyan" />
            <Kpi k={t("種類")} v={`${solved.type}・${solved.angleKind}`} acc="cyan" />
          </div>
          <div className={CARD}>
            <Row k={t("辺 a / b / c")} v={`${fmt(solved.A)} / ${fmt(solved.B)} / ${fmt(solved.C)}`} />
            <Row k={t("角A / B / C")} v={solved.angs.map((v) => fmt(v, 2) + "°").join(" / ")} />
            <Row k={t("高さ（a / b / c 辺）")} v={solved.heights.map((v) => fmt(v)).join(" / ")} />
            <Row k={t("中線（a / b / c）")} v={solved.medians.map((v) => fmt(v)).join(" / ")} />
            <Row k={t("内接円の半径")} v={fmt(solved.rIn)} />
            <Row k={t("外接円の半径")} v={fmt(solved.rOut)} />
            <Row k={t("内接円の面積")} v={fmt(Math.PI * solved.rIn ** 2)} />
            <Row k={t("外接円の面積")} v={fmt(Math.PI * solved.rOut ** 2)} />
            <div className="pt-2 text-right"><CopyBtn text={resultText} /></div>
          </div>
        </>
      ) : <div className="text-sm text-amber-600 dark:text-amber-300">{t("三角形になりません（2辺の和が残り1辺より大きい必要があります）")}</div>}
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- 円・扇形計算 ---------------- */
export function CircleApp() {
  const [st, setSt] = useLocal("webos.newcalc.circle.state.v1", {
    tab: "main" as "main" | "ring" | "ellipse",
    inMode: "r" as "r" | "d" | "c" | "a",
    v: "5", deg: "90", piMode: "exact" as "exact" | "p314" | "p31416",
    arc: "7.853982", ro: "5", ri: "3", ea: "5", eb: "3",
  });
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const PI = st.piMode === "p314" ? 3.14 : st.piMode === "p31416" ? 3.1416 : Math.PI;
  const V = num(st.v), D = num(st.deg);
  const R = st.inMode === "r" ? V : st.inMode === "d" ? V / 2 : st.inMode === "c" ? V / (2 * PI) : Math.sqrt(V / PI);
  const arcLen = num(st.arc);
  const degFromArc = R > 0 ? (arcLen / (2 * PI * R)) * 360 : NaN;
  const chord = 2 * R * Math.sin((D * PI) / 360);
  const segArea = (PI * R * R * D) / 360 - 0.5 * R * R * Math.sin((D * Math.PI) / 180);
  const RO = num(st.ro), RI = num(st.ri);
  const EA = num(st.ea), EB = num(st.eb);
  const ellArea = PI * EA * EB;
  const ellCirc = PI * (3 * (EA + EB) - Math.sqrt((3 * EA + EB) * (EA + 3 * EB)));
  const hist = useHist("circle");
  useAutoHist(JSON.stringify(st), st.tab === "main" ? `r=${fmt(R)} ${t("面積")}=${fmt(PI * R * R)} ${t("円周")}=${fmt(2 * PI * R)}` : st.tab === "ring" ? `${t("円環の面積")}=${fmt(PI * (RO * RO - RI * RI))}` : `${t("楕円の面積")}=${fmt(ellArea)}`, hist.add);
  const inLabels: Record<typeof st.inMode, string> = { r: t("半径"), d: t("直径"), c: t("円周"), a: t("面積") };
  return (
    <div className={ROOT}>
      <Head icon="circle" title={t("円・扇形計算")} sub={t("円環と楕円、逆算にも対応")} acc="rose" />
      <div className="flex flex-wrap gap-2">
        <Tabs ariaLabel={t("円・扇形計算")} items={[{ value: "main", label: t("円・扇形") }, { value: "ring", label: t("円環") }, { value: "ellipse", label: t("楕円") }]} value={st.tab} onChange={(v) => set({ tab: v })} />
        <span className="ml-auto flex items-center gap-2">
          <span className={SECT}>π:</span>
          <Tabs ariaLabel="π" items={[{ value: "exact", label: "π" }, { value: "p314", label: "3.14" }, { value: "p31416", label: "3.1416" }]} value={st.piMode} onChange={(v) => set({ piMode: v })} />
        </span>
      </div>
      {st.tab === "main" && (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className={LBL}>{t("入力する値")}
              <span className="flex gap-1">
                <select className={SEL} value={st.inMode} onChange={(e) => set({ inMode: e.target.value as typeof st.inMode })}>
                  <option value="r">{t("半径")}</option>
                  <option value="d">{t("直径")}</option>
                  <option value="c">{t("円周")}</option>
                  <option value="a">{t("面積")}</option>
                </select>
                <input className={NUM} value={st.v} inputMode="decimal" onChange={(e) => set({ v: e.target.value })} aria-label={inLabels[st.inMode]} />
              </span>
            </label>
            <label className={LBL}>{t("扇形の中心角（度）")}<input className={NUM} value={st.deg} inputMode="decimal" onChange={(e) => set({ deg: e.target.value })} /></label>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Kpi k={t("半径")} v={fmt(R)} acc="rose" />
            <Kpi k={t("円周")} v={fmt(2 * PI * R)} acc="rose" />
            <Kpi k={t("面積")} v={fmt(PI * R * R)} acc="rose" />
          </div>
          <div className={CARD}>
            <Row k={t("直径")} v={fmt(2 * R)} />
            <Row k={t("扇形の面積")} v={fmt(PI * R * R * (D / 360))} />
            <Row k={t("弧の長さ")} v={fmt(2 * PI * R * (D / 360))} />
            <Row k={t("弦の長さ")} v={fmt(chord)} />
            <Row k={t("弓形の面積")} v={fmt(segArea)} />
            <Row k={t("中心角（ラジアン）")} v={fmt((D * Math.PI) / 180) + " rad"} />
            <div className="pt-2 text-right"><CopyBtn text={`${t("半径")}: ${fmt(R)}\n${t("円周")}: ${fmt(2 * PI * R)}\n${t("面積")}: ${fmt(PI * R * R)}\n${t("扇形の面積")}: ${fmt(PI * R * R * (D / 360))}\n${t("弧の長さ")}: ${fmt(2 * PI * R * (D / 360))}`} /></div>
          </div>
          <label className={LBL}>{t("弧の長さから中心角を逆算")}
            <input className={NUM} value={st.arc} inputMode="decimal" onChange={(e) => set({ arc: e.target.value })} />
          </label>
          <div className={CARD}><Row k={t("中心角（度）")} v={isFinite(degFromArc) ? fmt(degFromArc) + "°" : "—"} /></div>
        </>
      )}
      {st.tab === "ring" && (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className={LBL}>{t("外側の半径")}<input className={NUM} value={st.ro} inputMode="decimal" onChange={(e) => set({ ro: e.target.value })} /></label>
            <label className={LBL}>{t("内側の半径")}<input className={NUM} value={st.ri} inputMode="decimal" onChange={(e) => set({ ri: e.target.value })} /></label>
          </div>
          <div className={CARD}>
            <Row k={t("円環の面積")} v={fmt(PI * (RO * RO - RI * RI))} />
            <Row k={t("外周")} v={fmt(2 * PI * RO)} />
            <Row k={t("内周")} v={fmt(2 * PI * RI)} />
            <Row k={t("環の幅")} v={fmt(RO - RI)} />
          </div>
        </>
      )}
      {st.tab === "ellipse" && (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className={LBL}>{t("長半径 a")}<input className={NUM} value={st.ea} inputMode="decimal" onChange={(e) => set({ ea: e.target.value })} /></label>
            <label className={LBL}>{t("短半径 b")}<input className={NUM} value={st.eb} inputMode="decimal" onChange={(e) => set({ eb: e.target.value })} /></label>
          </div>
          <div className={CARD}>
            <Row k={t("楕円の面積")} v={fmt(ellArea)} />
            <Row k={t("楕円の周長（近似）")} v={fmt(ellCirc)} />
            <Row k={t("離心率")} v={EA > 0 ? fmt(Math.sqrt(1 - (EB * EB) / (EA * EA))) : "—"} />
          </div>
        </>
      )}
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- 図形の面積・体積 ---------------- */
export function GeometryApp() {
  const [st, setSt] = useLocal("webos.newcalc.geometry.state.v1", {
    mode: "solid" as "solid" | "plane",
    shape: "box", pshape: "rect",
    x: "3", y: "4", z: "5", unit: "cm" as "mm" | "cm" | "m", scale: "2",
  });
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const X = num(st.x), Y = num(st.y), Z = num(st.z);
  let surf = NaN, vol = NaN, diag = NaN;
  if (st.shape === "box") { surf = 2 * (X * Y + Y * Z + Z * X); vol = X * Y * Z; diag = Math.hypot(X, Y, Z); }
  if (st.shape === "cube") { surf = 6 * X * X; vol = X ** 3; diag = X * Math.sqrt(3); }
  if (st.shape === "cylinder") { surf = 2 * Math.PI * X * (X + Y); vol = Math.PI * X * X * Y; }
  if (st.shape === "sphere") { surf = 4 * Math.PI * X * X; vol = (4 / 3) * Math.PI * X ** 3; }
  if (st.shape === "cone") { const l = Math.hypot(X, Y); surf = Math.PI * X * (X + l); vol = (1 / 3) * Math.PI * X * X * Y; }
  if (st.shape === "pyramid") { const l = Math.hypot(X / 2, Y); surf = X * X + 2 * X * l; vol = (X * X * Y) / 3; }
  if (st.shape === "frustum") { const l = Math.hypot(X - Y, Z); surf = Math.PI * (X + Y) * l + Math.PI * (X * X + Y * Y); vol = (Math.PI * Z * (X * X + X * Y + Y * Y)) / 3; }
  if (st.shape === "polygon") { const nSide = Math.max(3, Math.floor(X)); surf = (nSide * Y * Y) / (4 * Math.tan(Math.PI / nSide)); vol = nSide * Y; diag = (180 * (nSide - 2)) / nSide; }
  const labels: Record<string, [string, string, string]> = {
    box: [t("幅"), t("奥行き"), t("高さ")], cube: [t("一辺"), "", ""], cylinder: [t("半径"), t("高さ"), ""],
    sphere: [t("半径"), "", ""], cone: [t("半径"), t("高さ"), ""], pyramid: [t("底辺"), t("高さ"), ""],
    frustum: [t("下半径"), t("上半径"), t("高さ")], polygon: [t("辺の数"), t("一辺"), ""],
  };
  let pArea = NaN, pPerim = NaN, pDiag = NaN;
  if (st.pshape === "rect") { pArea = X * Y; pPerim = 2 * (X + Y); pDiag = Math.hypot(X, Y); }
  if (st.pshape === "tri") { pArea = (X * Y) / 2; pPerim = X + Y + Math.hypot(X, Y); pDiag = Math.hypot(X, Y); }
  if (st.pshape === "para") { pArea = X * Y; pPerim = 2 * (X + Z); }
  if (st.pshape === "trap") { pArea = ((X + Y) * Z) / 2; pPerim = X + Y + 2 * Math.hypot((X - Y) / 2, Z); }
  if (st.pshape === "circ") { pArea = Math.PI * X * X; pPerim = 2 * Math.PI * X; }
  const pLabels: Record<string, [string, string, string]> = {
    rect: [t("幅"), t("高さ"), ""], tri: [t("底辺"), t("高さ"), ""], para: [t("底辺"), t("高さ"), t("隣の辺")],
    trap: [t("上底"), t("下底"), t("高さ")], circ: [t("半径"), "", ""],
  };
  const unitFactor = st.unit === "mm" ? 0.1 : st.unit === "m" ? 100 : 1;
  const toUnit = (v: number, pow: 1 | 2 | 3) => v / unitFactor ** pow;
  const K = num(st.scale);
  const hist = useHist("geometry");
  useAutoHist(JSON.stringify(st), st.mode === "solid" ? `${t("表面積")}=${fmt(surf)} ${t("体積")}=${fmt(vol)}` : `${t("面積")}=${fmt(pArea)} ${t("周の長さ")}=${fmt(pPerim)}`, hist.add);
  const lb = labels[st.shape];
  const plb = pLabels[st.pshape];
  const inputs = (labelsRow: [string, string, string]) => (
    <div className="grid grid-cols-3 gap-2">
      <label className={LBL}>{labelsRow[0]}<input className={NUM} value={st.x} inputMode="decimal" onChange={(e) => set({ x: e.target.value })} /></label>
      {labelsRow[1] && <label className={LBL}>{labelsRow[1]}<input className={NUM} value={st.y} inputMode="decimal" onChange={(e) => set({ y: e.target.value })} /></label>}
      {labelsRow[2] && <label className={LBL}>{labelsRow[2]}<input className={NUM} value={st.z} inputMode="decimal" onChange={(e) => set({ z: e.target.value })} /></label>}
    </div>
  );
  return (
    <div className={ROOT}>
      <Head icon="🧊" title={t("図形の面積・体積")} sub={t("立体と平面、単位換算と相似まで")} acc="teal" />
      <div className="flex flex-wrap gap-2">
        <Tabs ariaLabel={t("図形の面積・体積")} items={[{ value: "solid", label: t("立体") }, { value: "plane", label: t("平面") }]} value={st.mode} onChange={(v) => set({ mode: v })} />
        <span className="ml-auto flex items-center gap-2">
          <span className={SECT}>{t("入力の単位")}:</span>
          <Tabs ariaLabel={t("入力の単位")} items={[{ value: "mm", label: "mm" }, { value: "cm", label: "cm" }, { value: "m", label: "m" }]} value={st.unit} onChange={(v) => set({ unit: v })} />
        </span>
      </div>
      {st.mode === "solid" ? (
        <>
          <label className={LBL}>{t("立体")}
            <select className={SEL} value={st.shape} onChange={(e) => set({ shape: e.target.value })}>
              {[["box", t("直方体")], ["cube", t("立方体")], ["cylinder", t("円柱")], ["sphere", t("球")], ["cone", t("円錐")], ["pyramid", t("四角錐")], ["frustum", t("円錐台")], ["polygon", t("正多角形")]].map(([id, name]) => (
                <option key={id} value={id}>{name}</option>
              ))}
            </select>
          </label>
          {inputs(lb)}
          <div className="grid grid-cols-2 gap-2">
            <Kpi k={st.shape === "polygon" ? t("面積") : t("表面積")} v={isFinite(surf) ? `${fmt(toUnit(surf, 2))} cm²` : "—"} acc="teal" />
            <Kpi k={st.shape === "polygon" ? t("周の長さ") : t("体積")} v={isFinite(vol) ? (st.shape === "polygon" ? `${fmt(toUnit(vol, 1))} cm` : `${fmt(toUnit(vol, 3))} cm³`) : "—"} acc="teal" />
          </div>
          <div className={CARD}>
            {st.shape === "polygon"
              ? <Row k={t("内角")} v={isFinite(diag) ? fmt(diag, 1) + "°" : "—"} />
              : <Row k={t("対角線（空間）")} v={isFinite(diag) ? `${fmt(toUnit(diag, 1))} cm` : "—"} />}
            <Row k={t("表面積（m²）")} v={isFinite(surf) && st.shape !== "polygon" ? fmt(surf / (unitFactor ** 2) / 10000) : "—"} />
            <div className="pt-2"><svg viewBox="0 0 120 70" className="h-20 w-full" role="img" aria-label="shape">
              {st.shape === "sphere" || st.shape === "cylinder" ? <ellipse cx="60" cy="35" rx="26" ry="22" className="fill-teal-500/20 stroke-teal-600 dark:stroke-teal-300" />
                : st.shape === "cone" || st.shape === "pyramid" || st.shape === "frustum" ? <polygon points="60,8 92,60 28,60" className="fill-teal-500/20 stroke-teal-600 dark:stroke-teal-300" />
                : st.shape === "polygon" ? <polygon points="60,8 88,28 76,58 44,58 32,28" className="fill-teal-500/20 stroke-teal-600 dark:stroke-teal-300" />
                : <g><rect x="30" y="22" width="52" height="36" className="fill-teal-500/20 stroke-teal-600 dark:stroke-teal-300" /><polygon points="30,22 44,10 96,10 82,22" className="fill-teal-500/10 stroke-teal-600 dark:stroke-teal-300" /><polygon points="82,22 96,10 96,46 82,58" className="fill-teal-500/10 stroke-teal-600 dark:stroke-teal-300" /></g>}
            </svg></div>
            <label className={LBL}>{t("相似の倍率 k")}
              <input className={NUM} value={st.scale} inputMode="decimal" onChange={(e) => set({ scale: e.target.value })} />
            </label>
            <Row k={t("k倍にすると表面積は")} v={isFinite(surf) ? fmt(surf * K * K) + `（${fmt(K * K, 2)}${t("倍")}）` : "—"} />
            <Row k={t("k倍にすると体積は")} v={isFinite(vol) && st.shape !== "polygon" ? fmt(vol * K ** 3) + `（${fmt(K ** 3, 2)}${t("倍")}）` : "—"} />
            <div className="pt-2 text-right"><CopyBtn text={`${t("表面積")}: ${fmt(surf)}\n${t("体積")}: ${fmt(vol)}`} /></div>
          </div>
        </>
      ) : (
        <>
          <label className={LBL}>{t("平面")}
            <select className={SEL} value={st.pshape} onChange={(e) => set({ pshape: e.target.value })}>
              {[["rect", t("長方形")], ["tri", t("直角三角形")], ["para", t("平行四辺形")], ["trap", t("台形")], ["circ", t("円")]].map(([id, name]) => (
                <option key={id} value={id}>{name}</option>
              ))}
            </select>
          </label>
          {inputs(plb)}
          <div className="grid grid-cols-2 gap-2">
            <Kpi k={t("面積")} v={isFinite(pArea) ? `${fmt(toUnit(pArea, 2))} cm²` : "—"} acc="teal" />
            <Kpi k={t("周の長さ")} v={isFinite(pPerim) ? `${fmt(toUnit(pPerim, 1))} cm` : "—"} acc="teal" />
          </div>
          <div className={CARD}>
            <Row k={t("対角線・斜辺")} v={isFinite(pDiag) ? `${fmt(toUnit(pDiag, 1))} cm` : "—"} />
            <div className="pt-2"><svg viewBox="0 0 120 70" className="h-20 w-full" role="img" aria-label="shape">
              {st.pshape === "circ" ? <circle cx="60" cy="35" r="24" className="fill-teal-500/20 stroke-teal-600 dark:stroke-teal-300" />
                : st.pshape === "tri" ? <polygon points="25,58 95,58 25,12" className="fill-teal-500/20 stroke-teal-600 dark:stroke-teal-300" />
                : st.pshape === "para" ? <polygon points="35,58 95,58 85,12 25,12" className="fill-teal-500/20 stroke-teal-600 dark:stroke-teal-300" />
                : st.pshape === "trap" ? <polygon points="40,12 80,12 98,58 22,58" className="fill-teal-500/20 stroke-teal-600 dark:stroke-teal-300" />
                : <rect x="25" y="12" width="70" height="46" className="fill-teal-500/20 stroke-teal-600 dark:stroke-teal-300" />}
            </svg></div>
            <div className="pt-2 text-right"><CopyBtn text={`${t("面積")}: ${fmt(pArea)}\n${t("周の長さ")}: ${fmt(pPerim)}`} /></div>
          </div>
        </>
      )}
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- GPA計算 ---------------- */
const GRADE_POINTS: [string, number][] = [["A", 4], ["B", 3], ["C", 2], ["D", 1], ["F", 0]];
const JP_GRADES: [string, number][] = [["秀", 4], ["優", 3], ["良", 2], ["可", 1], ["不可", 0]];
export function GpaApp() {
  const [rows, setRows] = useLocal<{ g: string; c: string; name?: string; score?: string }[]>("webos.gpa.rows.v1", [
    { g: "A", c: "2" }, { g: "B", c: "2" }, { g: "A", c: "1" },
  ]);
  const [st, setSt] = useLocal("webos.newcalc.gpa.state.v1", { scale: "en" as "en" | "jp", input: "grade" as "grade" | "score", target: "3.5", remain: "10" });
  const grades = st.scale === "jp" ? JP_GRADES : GRADE_POINTS;
  const pointOf = (r: { g: string; score?: string }) => {
    if (st.input === "score") {
      const s = num(r.score ?? "");
      return s >= 90 ? 4 : s >= 80 ? 3 : s >= 70 ? 2 : s >= 60 ? 1 : 0;
    }
    return grades.find(([g]) => g === r.g)?.[1] ?? GRADE_POINTS.find(([g]) => g === r.g)?.[1] ?? 0;
  };
  const totalC = rows.reduce((s, r) => s + num(r.c), 0);
  const totalP = rows.reduce((s, r) => s + pointOf(r) * num(r.c), 0);
  const gpa = totalC ? totalP / totalC : NaN;
  const dist = grades.map(([g, p]) => ({ g, count: rows.filter((r) => pointOf(r) === p).length, credits: rows.filter((r) => pointOf(r) === p).reduce((s, r) => s + num(r.c), 0) }));
  const T = num(st.target), REM = num(st.remain);
  const needAvg = REM > 0 && isFinite(gpa) ? (T * (totalC + REM) - totalP) / REM : NaN;
  const hist = useHist("gpa");
  const rankText = !isFinite(gpa) ? "—" : gpa >= 3.5 ? t("とても良い") : gpa >= 3.0 ? t("良い") : gpa >= 2.5 ? t("普通") : gpa >= 2.0 ? t("やや低い") : t("低い");
  const upd = (i: number, p: Partial<{ g: string; c: string; name?: string; score?: string }>) => setRows(rows.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <div className={ROOT}>
      <Head icon="graduation-cap" title={t("GPA計算")} sub={t("点数入力と目標GPAの逆算に対応")} acc="lime" />
      <div className="flex flex-wrap gap-2">
        <Tabs ariaLabel="GPA" items={[{ value: "en", label: "A–F" }, { value: "jp", label: t("秀・優・良・可") }]} value={st.scale} onChange={(v) => setSt({ ...st, scale: v })} />
        <Tabs ariaLabel={t("GPA計算")} items={[{ value: "grade", label: t("成績で入力") }, { value: "score", label: t("点数で入力") }]} value={st.input} onChange={(v) => setSt({ ...st, input: v })} />
      </div>
      {st.input === "score" && <div className="text-xs text-slate-500 dark:text-slate-400">{t("点数の換算： 90以上=4、80以上=3、70以上=2、60以上=1、60未満=0")}</div>}
      <div className="flex flex-col gap-2">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <input className={IN + " w-28"} value={r.name ?? ""} placeholder={t("科目名")}
              onChange={(e) => upd(i, { name: e.target.value })} />
            {st.input === "grade" ? (
              <select className={SEL} value={r.g} onChange={(e) => upd(i, { g: e.target.value })}>
                {grades.map(([g]) => <option key={g} value={g}>{g}</option>)}
                {st.scale === "jp" && GRADE_POINTS.map(([g]) => <option key={g} value={g}>{g}</option>)}
              </select>
            ) : (
              <input className={IN + " w-20 font-mono"} value={r.score ?? ""} inputMode="decimal" placeholder={t("点数")}
                onChange={(e) => upd(i, { score: e.target.value })} />
            )}
            <input className={NUM} value={r.c} inputMode="decimal" placeholder={t("単位数")}
              onChange={(e) => upd(i, { c: e.target.value })} />
            <button className={BTN2} onClick={() => setRows([...rows.slice(0, i + 1), { ...r }, ...rows.slice(i + 1)])}>{t("複製")}</button>
            <button className={BTN2} onClick={() => setRows(rows.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN2} onClick={() => setRows([...rows, { g: grades[0][0], c: "2" }])}><LucideGlyph name="plus" size={13} /> {t("科目を追加")}</button>
        <button className={BTN2} onClick={() => setRows([{ g: "A", c: "2", name: "数学" }, { g: "B", c: "2", name: "英語" }, { g: "A", c: "1", name: "体育" }])}>{t("サンプルを読み込む")}</button>
        <button className={BTN2} onClick={() => setRows([])}>{t("全てクリア")}</button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Kpi k="GPA" v={isFinite(gpa) ? fmt(gpa, 2) : "—"} acc="lime" />
        <Kpi k={t("合計単位数")} v={fmt(totalC)} acc="lime" />
        <Kpi k={t("目安")} v={rankText} acc="lime" />
      </div>
      <div className={CARD}>
        <div className="mb-1 h-2 overflow-hidden rounded bg-slate-200 dark:bg-slate-900/60">
          <div className={`h-full ${ACC.lime.bar}`} style={{ width: `${isFinite(gpa) ? Math.min(100, (gpa / 4) * 100) : 0}%` }} />
        </div>
        <Row k={t("成績の分布")} v={dist.filter((d) => d.count > 0).map((d) => `${d.g}: ${d.count}${t("科目")}（${fmt(d.credits)}${t("単位")}）`).join(" / ") || "—"} />
        <div className="flex flex-wrap gap-2 pt-2">
          <CopyBtn text={`GPA: ${isFinite(gpa) ? fmt(gpa, 2) : "—"}\n${t("合計単位数")}: ${fmt(totalC)}`} />
          <button className={BTN2} onClick={() => downloadText("gpa.csv", "subject,grade,credits\n" + rows.map((r) => `${r.name ?? ""},${r.g},${r.c}`).join("\n"), "text/csv")}>{t("CSVを書き出し")}</button>
          <button className={BTN2} onClick={() => { if (isFinite(gpa)) hist.add(`GPA ${fmt(gpa, 2)}（${fmt(totalC)}${t("単位")}）`); }}>{t("この結果を記録")}</button>
        </div>
      </div>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("目標GPAの逆算")}</div>
        <div className="grid grid-cols-2 gap-2">
          <label className={LBL}>{t("目標GPA")}<input className={NUM} value={st.target} inputMode="decimal" onChange={(e) => setSt({ ...st, target: e.target.value })} /></label>
          <label className={LBL}>{t("残りの単位数")}<input className={NUM} value={st.remain} inputMode="decimal" onChange={(e) => setSt({ ...st, remain: e.target.value })} /></label>
        </div>
        <div className="pt-2">
          <Row k={t("残りで必要な平均GP")} v={isFinite(needAvg) ? fmt(needAvg, 2) : "—"} />
          <div className="pt-1 text-xs text-slate-500 dark:text-slate-400">{isFinite(needAvg) ? (needAvg > 4 ? t("この目標は4.0を超えるため到達できません") : needAvg <= 0 ? t("すでに目標に到達しています") : t("残りの科目でこの平均以上を取れば目標に届きます")) : ""}</div>
        </div>
      </div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- 偏差値計算 ---------------- */
function normCdf(z: number): number {
  const t1 = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t1 * (0.31938153 + t1 * (-0.356563782 + t1 * (1.781477937 + t1 * (-1.821255978 + t1 * 1.330274429))));
  const p = 1 - Math.exp(-(z * z) / 2) / Math.sqrt(2 * Math.PI) * poly;
  return z >= 0 ? p : 1 - p;
}
export function HensachiApp() {
  const [st, setSt] = useLocal("webos.newcalc.hensachi.state.v1", {
    score: "65", avg: "50", sd: "10", target: "60", people: "1000",
    listText: "72 85 90 65 85 78 92 85 60 77",
    subjects: [
      { name: "国語", s: "65", m: "55", d: "12" },
      { name: "数学", s: "70", m: "52", d: "15" },
      { name: "英語", s: "60", m: "50", d: "10" },
    ] as { name: string; s: string; m: string; d: string }[],
  });
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const S = num(st.score), M = num(st.avg), SD = num(st.sd), T = num(st.target);
  const dev = SD ? 50 + ((S - M) / SD) * 10 : NaN;
  const needed = M + ((T - 50) / 10) * SD;
  const topPct = isFinite(dev) ? (1 - normCdf((dev - 50) / 10)) * 100 : NaN;
  const rank = isFinite(topPct) ? Math.max(1, Math.round((topPct / 100) * num(st.people))) : NaN;
  const listStats = useMemo(() => {
    const vs = st.listText.split(/[\s,、]+/).map((s) => parseFloat(s)).filter((v) => isFinite(v));
    if (vs.length < 2) return null;
    const m = vs.reduce((s, v) => s + v, 0) / vs.length;
    const sd = Math.sqrt(vs.reduce((s, v) => s + (v - m) ** 2, 0) / vs.length);
    return { m, sd, n: vs.length };
  }, [st.listText]);
  const subjDevs = st.subjects.map((su) => (num(su.d) ? 50 + ((num(su.s) - num(su.m)) / num(su.d)) * 10 : NaN));
  const subjAvg = subjDevs.filter((v) => isFinite(v));
  const subjMean = subjAvg.length ? subjAvg.reduce((s, v) => s + v, 0) / subjAvg.length : NaN;
  const hist = useHist("hensachi");
  useAutoHist(`${st.score}|${st.avg}|${st.sd}|${st.target}`, isFinite(dev) ? `${t("偏差値")} ${fmt(dev, 1)}（${t("上位")} ${fmt(topPct, 1)}%）` : "", hist.add);
  const table = [30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80].map((dv) => ({ dv, pct: (1 - normCdf((dv - 50) / 10)) * 100 }));
  return (
    <div className={ROOT}>
      <Head icon="trending-up" title={t("偏差値計算")} sub={t("上位％・順位・複数科目まで")} acc="orange" />
      <div className="grid grid-cols-3 gap-2">
        <label className={LBL}>{t("自分の点数")}<input className={NUM} value={st.score} inputMode="decimal" onChange={(e) => set({ score: e.target.value })} /></label>
        <label className={LBL}>{t("平均点")}<input className={NUM} value={st.avg} inputMode="decimal" onChange={(e) => set({ avg: e.target.value })} /></label>
        <label className={LBL}>{t("標準偏差")}<input className={NUM} value={st.sd} inputMode="decimal" onChange={(e) => set({ sd: e.target.value })} /></label>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Kpi k={t("偏差値")} v={isFinite(dev) ? fmt(dev, 1) : "—"} acc="orange" />
        <Kpi k={t("上位")} v={isFinite(topPct) ? fmt(topPct, 1) + "%" : "—"} acc="orange" />
        <Kpi k={t("必要な点数")} v={fmt(needed, 1)} acc="orange" />
      </div>
      <div className={CARD}>
        <div className="mb-1 flex justify-between text-[11px] text-slate-500 dark:text-slate-400"><span>30</span><span>50</span><span>70</span></div>
        <div className="relative h-3 overflow-hidden rounded bg-slate-200 dark:bg-slate-900/60">
          <div className={`absolute inset-y-0 left-0 ${ACC.orange.bar}`} style={{ width: `${isFinite(dev) ? Math.min(100, Math.max(0, ((dev - 25) / 55) * 100)) : 0}%` }} />
        </div>
        <div className="grid grid-cols-2 gap-2 pt-2">
          <label className={LBL}>{t("目標の偏差値")}
            <input className={NUM} value={st.target} inputMode="decimal" onChange={(e) => set({ target: e.target.value })} />
          </label>
          <label className={LBL}>{t("受験者数")}
            <input className={NUM} value={st.people} inputMode="numeric" onChange={(e) => set({ people: e.target.value })} />
          </label>
        </div>
        <div className="pt-2">
          <Row k={t("あと何点必要か")} v={isFinite(dev) ? fmt(Math.max(0, needed - S), 1) : "—"} />
          <Row k={t("推定順位")} v={isFinite(rank) ? `${rank.toLocaleString()} ${t("位")} / ${num(st.people).toLocaleString()} ${t("人中")}` : "—"} />
        </div>
        <div className="pt-2 text-right"><CopyBtn text={`${t("偏差値")}: ${isFinite(dev) ? fmt(dev, 1) : "—"}\n${t("上位")}: ${isFinite(topPct) ? fmt(topPct, 1) + "%" : "—"}\n${t("必要な点数")}: ${fmt(needed, 1)}`} /></div>
      </div>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("点数リストから平均と標準偏差を出す")}</div>
        <textarea className={IN + " min-h-16 w-full font-mono"} value={st.listText} onChange={(e) => set({ listText: e.target.value })} />
        {listStats && (
          <div className="flex flex-wrap items-center gap-2 pt-2 text-sm">
            <span>{t("平均")} {fmt(listStats.m, 1)} / SD {fmt(listStats.sd, 1)}（{listStats.n}{t("件")}）</span>
            <button className={BTN2} onClick={() => set({ avg: fmt(listStats.m, 2), sd: fmt(listStats.sd, 2) })}>{t("上の入力に反映")}</button>
          </div>
        )}
      </div>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("科目別の偏差値")}</div>
        <div className="flex flex-col gap-2">
          {st.subjects.map((su, i) => (
            <div key={i} className="flex items-center gap-1">
              <input className={IN + " w-20"} value={su.name} onChange={(e) => set({ subjects: st.subjects.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
              <input className={NUM} value={su.s} inputMode="decimal" placeholder={t("点数")} onChange={(e) => set({ subjects: st.subjects.map((x, j) => (j === i ? { ...x, s: e.target.value } : x)) })} />
              <input className={NUM} value={su.m} inputMode="decimal" placeholder={t("平均")} onChange={(e) => set({ subjects: st.subjects.map((x, j) => (j === i ? { ...x, m: e.target.value } : x)) })} />
              <input className={NUM} value={su.d} inputMode="decimal" placeholder="SD" onChange={(e) => set({ subjects: st.subjects.map((x, j) => (j === i ? { ...x, d: e.target.value } : x)) })} />
              <span className="w-14 text-right font-mono text-sm tabular-nums">{isFinite(subjDevs[i]) ? fmt(subjDevs[i], 1) : "—"}</span>
              <button className={BTN2} onClick={() => set({ subjects: st.subjects.filter((_, j) => j !== i) })}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <button className={BTN2} onClick={() => set({ subjects: [...st.subjects, { name: "", s: "", m: "", d: "" }] })}><LucideGlyph name="plus" size={13} /> {t("科目を追加")}</button>
          <span className="ml-auto text-sm">{t("平均偏差値")}: <span className="font-mono">{isFinite(subjMean) ? fmt(subjMean, 1) : "—"}</span></span>
        </div>
      </div>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("偏差値の早見表")}</div>
        <div className="grid grid-cols-3 gap-x-4 sm:grid-cols-4">
          {table.map(({ dv, pct }) => (
            <div key={dv} className="flex items-baseline justify-between border-b border-slate-200 py-0.5 dark:border-slate-700/50">
              <span className="font-mono text-sm">{dv}</span>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{t("上位")} {fmt(pct, 1)}%</span>
            </div>
          ))}
        </div>
      </div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- 給与・時給計算 ---------------- */
export function SalaryApp() {
  const [st, setSt] = useLocal("webos.newcalc.salary.state.v1", {
    mode: "hourly" as "hourly" | "annual",
    wage: "1200", hours: "8", days: "20", ot: "10",
    night: "0", holidayDays: "0", holidayHours: "8", transport: "0", bonusMonths: "0",
    annual: "5000000", raise: "100",
  });
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const W = num(st.wage), HH = num(st.hours), D = num(st.days), OT = num(st.ot);
  const base = W * HH * D;
  const otPay = W * 1.25 * OT;
  const nightPay = W * 0.25 * num(st.night);
  const holidayPay = W * 1.35 * num(st.holidayHours) * num(st.holidayDays);
  const transport = num(st.transport);
  const gross = base + otPay + nightPay + holidayPay + transport;
  const taxable = base + otPay + nightPay + holidayPay;
  const health = taxable * 0.05;
  const pension = taxable * 0.0915;
  const employment = taxable * 0.006;
  const incomeTax = Math.max(0, (taxable - health - pension - employment) * 0.05);
  const netDetail = gross - health - pension - employment - incomeTax;
  const bonus = base * num(st.bonusMonths);
  const annualGross = gross * 12 + bonus;
  const annualHours = (HH * D + OT) * 12;
  const wageFromAnnual = annualHours ? num(st.annual) / annualHours : NaN;
  const raiseDiff = num(st.raise) * (HH * D + OT);
  const hist = useHist("salary");
  useAutoHist(JSON.stringify(st), st.mode === "hourly" ? `${t("支給額（月）")} ¥${Math.round(gross).toLocaleString()} / ${t("手取り（内訳計算）")} ¥${Math.round(netDetail).toLocaleString()}` : `${t("時給換算")} ¥${isFinite(wageFromAnnual) ? Math.round(wageFromAnnual).toLocaleString() : "—"}`, hist.add);
  const yen = (v: number) => `¥${Math.round(v).toLocaleString()}`;
  const resultText = [
    `${t("基本給（月）")}: ${yen(base)}`, `${t("残業代（25%増し）")}: ${yen(otPay)}`,
    `${t("支給額（月）")}: ${yen(gross)}`, `${t("手取り（内訳計算）")}: ${yen(netDetail)}`,
    `${t("年収（賞与込み）")}: ${yen(annualGross)}`,
  ].join("\n");
  return (
    <div className={ROOT}>
      <Head icon="banknote" title={t("給与・時給計算")} sub={t("手当と手取りの内訳、年収の逆算まで")} acc="emerald" />
      <div className="flex flex-wrap gap-2">
        <Tabs ariaLabel={t("給与・時給計算")} items={[{ value: "hourly", label: t("時給から計算") }, { value: "annual", label: t("年収から時給を逆算") }]} value={st.mode} onChange={(v) => set({ mode: v })} />
        <button className={BTN2} onClick={() => set({ hours: "8", days: "20" })}>{t("週5日・8時間")}</button>
        <button className={BTN2} onClick={() => set({ hours: "5", days: "12" })}>{t("週3日・5時間")}</button>
      </div>
      {st.mode === "hourly" ? (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className={LBL}>{t("時給（円）")}<input className={NUM} value={st.wage} inputMode="decimal" onChange={(e) => set({ wage: e.target.value })} /></label>
            <label className={LBL}>{t("1日の勤務時間")}<input className={NUM} value={st.hours} inputMode="decimal" onChange={(e) => set({ hours: e.target.value })} /></label>
            <label className={LBL}>{t("月の勤務日数")}<input className={NUM} value={st.days} inputMode="decimal" onChange={(e) => set({ days: e.target.value })} /></label>
            <label className={LBL}>{t("月の残業時間")}<input className={NUM} value={st.ot} inputMode="decimal" onChange={(e) => set({ ot: e.target.value })} /></label>
            <label className={LBL}>{t("月の深夜勤務時間")}<input className={NUM} value={st.night} inputMode="decimal" onChange={(e) => set({ night: e.target.value })} /></label>
            <label className={LBL}>{t("月の休日出勤（日数×1日の時間）")}
              <span className="flex gap-1">
                <input className={NUM} value={st.holidayDays} inputMode="decimal" onChange={(e) => set({ holidayDays: e.target.value })} />
                <input className={NUM} value={st.holidayHours} inputMode="decimal" onChange={(e) => set({ holidayHours: e.target.value })} />
              </span>
            </label>
            <label className={LBL}>{t("交通費（月）")}<input className={NUM} value={st.transport} inputMode="decimal" onChange={(e) => set({ transport: e.target.value })} /></label>
            <label className={LBL}>{t("賞与（基本給の何ヶ月分・年）")}<input className={NUM} value={st.bonusMonths} inputMode="decimal" onChange={(e) => set({ bonusMonths: e.target.value })} /></label>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Kpi k={t("支給額（月）")} v={yen(gross)} acc="emerald" />
            <Kpi k={t("手取り（内訳計算）")} v={yen(netDetail)} acc="emerald" />
            <Kpi k={t("年収（賞与込み）")} v={yen(annualGross)} acc="emerald" />
          </div>
          <div className={CARD}>
            <Row k={t("基本給（月）")} v={yen(base)} />
            <Row k={t("残業代（25%増し）")} v={yen(otPay)} />
            <Row k={t("深夜手当（25%増し分）")} v={yen(nightPay)} />
            <Row k={t("休日出勤手当（35%増し）")} v={yen(holidayPay)} />
            <Row k={t("交通費")} v={yen(transport)} />
            <Row k={t("日給")} v={yen(W * HH)} />
            <Row k={t("週給の目安")} v={yen(W * HH * (D / 4.33))} />
            <Row k={t("手取り目安（約80%）")} v={yen(gross * 0.8)} />
            <Row k={t("支給額（年）")} v={yen(gross * 12)} />
            <div className="pt-2 text-right"><CopyBtn text={resultText} /></div>
          </div>
          <div className={CARD}>
            <div className={SECT + " mb-2"}>{t("手取りの内訳（概算）")}</div>
            <Row k={t("健康保険（約5%）")} v={"−" + yen(health)} />
            <Row k={t("厚生年金（約9.15%）")} v={"−" + yen(pension)} />
            <Row k={t("雇用保険（約0.6%）")} v={"−" + yen(employment)} />
            <Row k={t("所得税（概算5%）")} v={"−" + yen(incomeTax)} />
            <Row k={t("手取り（内訳計算）")} v={yen(netDetail)} />
            <div className="pt-1 text-xs text-slate-500 dark:text-slate-400">{t("保険料率と税率は概算です。実際の金額は条件で変わります")}</div>
          </div>
          <div className={CARD}>
            <div className={SECT + " mb-2"}>{t("昇給シミュレーション")}</div>
            <label className={LBL}>{t("時給が上がる額（円）")}
              <input className={NUM} value={st.raise} inputMode="decimal" onChange={(e) => set({ raise: e.target.value })} />
            </label>
            <div className="pt-2">
              <Row k={t("月の増額")} v={yen(raiseDiff)} />
              <Row k={t("年の増額")} v={yen(raiseDiff * 12)} />
            </div>
          </div>
        </>
      ) : (
        <>
          <label className={LBL}>{t("年収（円）")}
            <input className={NUM} value={st.annual} inputMode="decimal" onChange={(e) => set({ annual: e.target.value })} />
          </label>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("上のタブの勤務時間（1日の時間・月の日数・残業）を使って換算します")}</div>
          <div className={CARD}>
            <Row k={t("時給換算")} v={isFinite(wageFromAnnual) ? yen(wageFromAnnual) : "—"} />
            <Row k={t("月給換算")} v={yen(num(st.annual) / 12)} />
            <Row k={t("年間の労働時間")} v={`${fmt(annualHours, 0)} ${t("時間")}`} />
          </div>
        </>
      )}
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("手取りは社会保険・税金の目安です")}</div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- 電気代計算 ---------------- */
const ELEC_PRESETS: [string, number][] = [
  ["エアコン", 600], ["冷蔵庫", 40], ["テレビ", 150], ["洗濯機", 400], ["電子レンジ", 1200],
  ["LED照明", 10], ["ドライヤー", 1000], ["こたつ", 300], ["パソコン", 100], ["炊飯器", 700],
];
export function ElectricityApp() {
  const [items, setItems] = useLocal<{ name: string; w: string; h: string }[]>("webos.electricity.items.v1", [
    { name: "エアコン", w: "600", h: "8" }, { name: "冷蔵庫", w: "40", h: "24" },
  ]);
  const [st, setSt] = useLocal("webos.newcalc.electricity.state.v1", {
    rate: "31", days: "30", tiered: false, t1: "120", t2: "300", r1: "19.88", r2: "26.48", r3: "30.57",
    budget: "10000", sortDesc: false,
  });
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const R = num(st.rate), DAYS = Math.max(1, num(st.days));
  const kwhOf = (it: { w: string; h: string }) => (num(it.w) * num(it.h) * DAYS) / 1000;
  const totalKwh = items.reduce((s, it) => s + kwhOf(it), 0);
  const tieredTotal = (() => {
    const t1 = num(st.t1), t2 = num(st.t2);
    const a = Math.min(totalKwh, t1) * num(st.r1);
    const b = Math.min(Math.max(totalKwh - t1, 0), t2 - t1) * num(st.r2);
    const c = Math.max(totalKwh - t2, 0) * num(st.r3);
    return a + b + c;
  })();
  const total = st.tiered ? tieredTotal : totalKwh * R;
  const per = items.map((it) => {
    const kwh = kwhOf(it);
    const cost = st.tiered ? (totalKwh ? (kwh / totalKwh) * tieredTotal : 0) : kwh * R;
    return { kwh, cost };
  });
  const order = items.map((_, i) => i).sort((x, y) => (st.sortDesc ? per[y].cost - per[x].cost : x - y));
  const hist = useHist("electricity");
  const yen = (v: number) => `¥${Math.round(v).toLocaleString()}`;
  const csv = "name,W,hours/day,kWh/month,yen/month\n" + items.map((it, i) => `${it.name},${it.w},${it.h},${fmt(per[i].kwh, 2)},${Math.round(per[i].cost)}`).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="🔌" title={t("電気代計算")} sub={t("段階料金と予算の管理にも対応")} acc="amber" />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("電気料金単価（円/kWh）")}
          <input className={NUM} value={st.rate} inputMode="decimal" disabled={st.tiered} onChange={(e) => set({ rate: e.target.value })} />
        </label>
        <label className={LBL}>{t("1ヶ月の使用日数")}
          <input className={NUM} value={st.days} inputMode="decimal" onChange={(e) => set({ days: e.target.value })} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Tabs ariaLabel={t("電気代計算")} items={[{ value: "flat", label: t("単一単価") }, { value: "tiered", label: t("段階料金") }]} value={st.tiered ? "tiered" : "flat"} onChange={(v) => set({ tiered: v === "tiered" })} />
        <button className={BTN2} onClick={() => set({ sortDesc: !st.sortDesc })}>{st.sortDesc ? t("追加順に戻す") : t("電気代の高い順に並び替え")}</button>
      </div>
      {st.tiered && (
        <div className={CARD}>
          <div className={SECT + " mb-2"}>{t("段階料金の設定")}</div>
          <div className="grid grid-cols-3 gap-2">
            <label className={LBL}>{t("第1段階の上限（kWh）")}<input className={NUM} value={st.t1} inputMode="decimal" onChange={(e) => set({ t1: e.target.value })} /></label>
            <label className={LBL}>{t("第2段階の上限（kWh）")}<input className={NUM} value={st.t2} inputMode="decimal" onChange={(e) => set({ t2: e.target.value })} /></label>
            <label className={LBL}>{t("第1段階の単価")}<input className={NUM} value={st.r1} inputMode="decimal" onChange={(e) => set({ r1: e.target.value })} /></label>
            <label className={LBL}>{t("第2段階の単価")}<input className={NUM} value={st.r2} inputMode="decimal" onChange={(e) => set({ r2: e.target.value })} /></label>
            <label className={LBL}>{t("第3段階の単価")}<input className={NUM} value={st.r3} inputMode="decimal" onChange={(e) => set({ r3: e.target.value })} /></label>
          </div>
          <div className="pt-1 text-xs text-slate-500 dark:text-slate-400">{t("段階料金のときは、家電ごとの金額を合計使用量の割合で按分します")}</div>
        </div>
      )}
      <div className="flex flex-col gap-2">
        {order.map((i) => {
          const it = items[i];
          const share = total ? (per[i].cost / total) * 100 : 0;
          return (
            <div key={i} className={CARD}>
              <div className="flex gap-2">
                <input className={IN + " flex-1"} value={it.name} placeholder={t("家電名")}
                  onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
                <button className={BTN2} onClick={() => setItems([...items.slice(0, i + 1), { ...it }, ...items.slice(i + 1)])}>{t("複製")}</button>
                <button className={BTN2} onClick={() => setItems(items.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className={LBL}>{t("消費電力（W）")}
                  <input className={NUM} value={it.w} inputMode="decimal" onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, w: e.target.value } : x))} />
                </label>
                <label className={LBL}>{t("1日の使用時間")}
                  <input className={NUM} value={it.h} inputMode="decimal" onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, h: e.target.value } : x))} />
                </label>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded bg-slate-200 dark:bg-slate-900/60">
                <div className={`h-full ${ACC.amber.bar}`} style={{ width: `${Math.min(100, share)}%` }} />
              </div>
              <div className="mt-1 flex flex-wrap justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{fmt(per[i].kwh, 1)} kWh / {t("月")}（{fmt(share, 1)}%）</span>
                <span>{yen(per[i].cost / DAYS)} / {t("日")}</span>
                <span className="font-mono text-sm text-slate-900 dark:text-slate-100">{yen(per[i].cost)} / {t("月")}（{yen(per[i].cost * 12)} / {t("年")}）</span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN2} onClick={() => setItems([...items, { name: "", w: "100", h: "3" }])}><LucideGlyph name="plus" size={13} /> {t("家電を追加")}</button>
        <span className={SECT}>{t("プリセットから追加")}:</span>
        {ELEC_PRESETS.map(([name, w]) => (
          <button key={name} className={BTN2} onClick={() => setItems([...items, { name, w: String(w), h: "3" }])}>{name} {w}W</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Kpi k={t("合計（月）")} v={yen(total)} acc="amber" />
        <Kpi k={t("合計（年）")} v={yen(total * 12)} acc="amber" />
        <Kpi k={t("合計使用量")} v={`${fmt(totalKwh, 1)} kWh`} acc="amber" />
      </div>
      <div className={CARD}>
        <label className={LBL}>{t("月の予算（円）")}
          <input className={NUM} value={st.budget} inputMode="decimal" onChange={(e) => set({ budget: e.target.value })} />
        </label>
        <div className="pt-2">
          <Row k={t("予算との差")} v={total <= num(st.budget) ? `${yen(num(st.budget) - total)} ${t("余ります")}` : `${yen(total - num(st.budget))} ${t("オーバー")}`} />
        </div>
        <div className="flex flex-wrap gap-2 pt-2">
          <CopyBtn text={`${t("合計（月）")}: ${yen(total)}\n${t("合計（年）")}: ${yen(total * 12)}\n${t("合計使用量")}: ${fmt(totalKwh, 1)} kWh`} />
          <button className={BTN2} onClick={() => downloadText("electricity.csv", csv, "text/csv")}>{t("CSVを書き出し")}</button>
          <button className={BTN2} onClick={() => hist.add(`${t("合計（月）")} ${yen(total)}（${fmt(totalKwh, 1)} kWh）`)}>{t("この結果を記録")}</button>
        </div>
      </div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- 対数計算 ---------------- */
export function LogCalcApp() {
  const [st, setSt] = useLocal("webos.newcalc.logcalc.state.v1", {
    x: "100", base: "10", y: "3", dec: 6, eqA: "2", eqB: "8", ph: "7", db: "20", growth: "3",
  });
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const X = num(st.x), B = num(st.base), Y = num(st.y);
  const f = (v: number) => fmt(v, st.dec);
  const logB = X > 0 && B > 0 && B !== 1 ? Math.log(X) / Math.log(B) : NaN;
  const eqX = num(st.eqB) > 0 && num(st.eqA) > 0 && num(st.eqA) !== 1 ? Math.log(num(st.eqB)) / Math.log(num(st.eqA)) : NaN;
  const hConc = 10 ** (-num(st.ph));
  const dbAmp = 10 ** (num(st.db) / 20);
  const dbPow = 10 ** (num(st.db) / 10);
  const doubling = num(st.growth) > -100 && num(st.growth) !== 0 ? Math.log(2) / Math.log(1 + num(st.growth) / 100) : NaN;
  const hist = useHist("logcalc");
  useAutoHist(JSON.stringify(st), X > 0 ? `log_${fmt(B, 2)}(${fmt(X, 2)}) = ${f(logB)}` : "", hist.add);
  const baseTable: [string, number][] = [
    ["2", Math.log(2)], ["3", Math.log(3)], ["5", Math.log(5)], ["10", Math.log(10)], ["e", 1],
  ];
  const resultText = [
    `log_${fmt(B, 2)}(${fmt(X, 2)}): ${f(logB)}`, `ln(x): ${X > 0 ? f(Math.log(X)) : "—"}`,
    `log₁₀(x): ${X > 0 ? f(Math.log10(X)) : "—"}`, `log₂(x): ${X > 0 ? f(Math.log2(X)) : "—"}`,
  ].join("\n");
  return (
    <div className={ROOT}>
      <Head icon="pencil-ruler" title={t("対数計算")} sub={t("方程式・pH・デシベルにも対応")} acc="violet" />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>x<input className={NUM} value={st.x} inputMode="decimal" onChange={(e) => set({ x: e.target.value })} /></label>
        <label className={LBL}>{t("底")}<input className={NUM} value={st.base} inputMode="decimal" onChange={(e) => set({ base: e.target.value })} /></label>
      </div>
      <div className="flex items-center gap-2">
        <span className={SECT}>{t("小数桁")}:</span>
        <Tabs ariaLabel={t("小数桁")} items={[2, 4, 6, 10].map((v) => ({ value: String(v), label: String(v) }))} value={String(st.dec)} onChange={(v) => set({ dec: Number(v) })} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Kpi k={`log_${fmt(B, 2)}(${fmt(X, 2)})`} v={f(logB)} acc="violet" />
        <Kpi k="ln(x)" v={X > 0 ? f(Math.log(X)) : "—"} acc="violet" />
      </div>
      <div className={CARD}>
        <Row k="log₁₀(x)" v={X > 0 ? f(Math.log10(X)) : "—"} />
        <Row k="log₂(x)" v={X > 0 ? f(Math.log2(X)) : "—"} />
        <Row k={`${fmt(B, 2)}^x（${t("真数")}）`} v={fmt(Math.pow(B, X), 4)} />
        <Row k="e^x" v={fmt(Math.exp(X), 4)} />
        <div className="pt-2 text-right"><CopyBtn text={resultText} /></div>
      </div>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("底ごとの値（同じx）")}</div>
        {baseTable.map(([bn, lnb]) => (
          <Row key={bn} k={`log_${bn}(x)`} v={X > 0 ? f(Math.log(X) / lnb) : "—"} />
        ))}
      </div>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("対数の性質（y を使う）")}</div>
        <label className={LBL}>y<input className={NUM} value={st.y} inputMode="decimal" onChange={(e) => set({ y: e.target.value })} /></label>
        <div className="pt-2">
          <Row k={t("積 log(x×y)")} v={X > 0 && Y > 0 && B > 0 && B !== 1 ? f(Math.log(X * Y) / Math.log(B)) : "—"} />
          <Row k={t("商 log(x÷y)")} v={X > 0 && Y > 0 && B > 0 && B !== 1 ? f(Math.log(X / Y) / Math.log(B)) : "—"} />
          <Row k={t("冪 log(x^y)")} v={X > 0 && B > 0 && B !== 1 ? f(Y * (Math.log(X) / Math.log(B))) : "—"} />
        </div>
      </div>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("指数方程式 a^x = b")}</div>
        <div className="grid grid-cols-2 gap-2">
          <label className={LBL}>a<input className={NUM} value={st.eqA} inputMode="decimal" onChange={(e) => set({ eqA: e.target.value })} /></label>
          <label className={LBL}>b<input className={NUM} value={st.eqB} inputMode="decimal" onChange={(e) => set({ eqB: e.target.value })} /></label>
        </div>
        <div className="pt-2"><Row k="x" v={f(eqX)} /></div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className={CARD}>
          <div className={SECT + " mb-2"}>pH</div>
          <label className={LBL}>pH<input className={NUM} value={st.ph} inputMode="decimal" onChange={(e) => set({ ph: e.target.value })} /></label>
          <div className="pt-2">
            <Row k={t("水素イオン濃度")} v={hConc.toExponential(2) + " mol/L"} />
            <Row k={t("性質")} v={num(st.ph) < 6.5 ? t("酸性") : num(st.ph) > 7.5 ? t("アルカリ性") : t("中性")} />
          </div>
        </div>
        <div className={CARD}>
          <div className={SECT + " mb-2"}>{t("デシベル")}</div>
          <label className={LBL}>dB<input className={NUM} value={st.db} inputMode="decimal" onChange={(e) => set({ db: e.target.value })} /></label>
          <div className="pt-2">
            <Row k={t("振幅比")} v={f(dbAmp)} />
            <Row k={t("電力比")} v={f(dbPow)} />
          </div>
        </div>
      </div>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("倍増時間")}</div>
        <label className={LBL}>{t("1期あたりの増加率（%）")}
          <input className={NUM} value={st.growth} inputMode="decimal" onChange={(e) => set({ growth: e.target.value })} />
        </label>
        <div className="pt-2"><Row k={t("2倍になるまでの期数")} v={isFinite(doubling) ? f(doubling) : "—"} /></div>
      </div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- 数列計算 ---------------- */
export function SequenceApp() {
  const [st, setSt] = useLocal("webos.newcalc.sequence.state.v1", {
    kind: "arith" as "arith" | "geo" | "fib" | "quad" | "rec",
    a1: "2", d: "3", n: "10", qb: "1", qc: "0", rp: "2", rq: "1",
    from: "3", target: "29", showAll: false,
  });
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const A = num(st.a1), D = num(st.d), N = Math.max(1, Math.min(1000, Math.floor(num(st.n))));
  const terms = useMemo(() => {
    const out: number[] = [];
    if (st.kind === "arith") for (let i = 0; i < N; i++) out.push(A + i * D);
    else if (st.kind === "geo") for (let i = 0; i < N; i++) out.push(A * D ** i);
    else if (st.kind === "fib") { let x = A, y = D; for (let i = 0; i < N; i++) { out.push(x); const nx = x + y; x = y; y = nx; } }
    else if (st.kind === "quad") for (let i = 1; i <= N; i++) out.push(A * i * i + num(st.qb) * i + num(st.qc));
    else { let x = A; for (let i = 0; i < N; i++) { out.push(x); x = num(st.rp) * x + num(st.rq); } }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.kind, st.a1, st.d, st.n, st.qb, st.qc, st.rp, st.rq]);
  const an = terms[N - 1];
  const sum = terms.reduce((s, v) => s + v, 0);
  const FROM = Math.max(1, Math.min(N, Math.floor(num(st.from))));
  const rangeSum = terms.slice(FROM - 1).reduce((s, v) => s + v, 0);
  const infSum = st.kind === "geo" && Math.abs(D) < 1 ? A / (1 - D) : NaN;
  const targetIdx = terms.findIndex((v) => Math.abs(v - num(st.target)) < 1e-9);
  const shown = st.showAll ? terms : terms.slice(0, 30);
  const maxAbs = Math.max(1, ...terms.slice(0, 30).map((v) => Math.abs(v)));
  const hist = useHist("sequence");
  useAutoHist(JSON.stringify(st), `a_${N}=${fmt(an)} S=${fmt(sum)}`, hist.add);
  const kinds: [typeof st.kind, string][] = [
    ["arith", t("等差数列")], ["geo", t("等比数列")], ["fib", t("フィボナッチ数列")], ["quad", t("二次数列")], ["rec", t("漸化式")],
  ];
  return (
    <div className={ROOT}>
      <Head icon="hash" title={t("数列計算")} sub={t("5種類の数列と区間の和に対応")} acc="sky" />
      <div className="flex flex-wrap gap-2">
        <Tabs ariaLabel={t("数列計算")} items={kinds.map(([kd, name]) => ({ value: kd, label: name }))} value={st.kind} onChange={(v) => set({ kind: v })} />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <label className={LBL}>{st.kind === "quad" ? t("2次の係数 a") : t("初項")}<input className={NUM} value={st.a1} inputMode="decimal" onChange={(e) => set({ a1: e.target.value })} /></label>
        {st.kind === "arith" && <label className={LBL}>{t("公差")}<input className={NUM} value={st.d} inputMode="decimal" onChange={(e) => set({ d: e.target.value })} /></label>}
        {st.kind === "geo" && <label className={LBL}>{t("公比")}<input className={NUM} value={st.d} inputMode="decimal" onChange={(e) => set({ d: e.target.value })} /></label>}
        {st.kind === "fib" && <label className={LBL}>{t("2項目")}<input className={NUM} value={st.d} inputMode="decimal" onChange={(e) => set({ d: e.target.value })} /></label>}
        {st.kind === "quad" && (<>
          <label className={LBL}>{t("1次の係数 b")}<input className={NUM} value={st.qb} inputMode="decimal" onChange={(e) => set({ qb: e.target.value })} /></label>
          <label className={LBL}>{t("定数 c")}<input className={NUM} value={st.qc} inputMode="decimal" onChange={(e) => set({ qc: e.target.value })} /></label>
        </>)}
        {st.kind === "rec" && (<>
          <label className={LBL}>{t("係数 p（aₙ₊₁ = p·aₙ + q）")}<input className={NUM} value={st.rp} inputMode="decimal" onChange={(e) => set({ rp: e.target.value })} /></label>
          <label className={LBL}>{t("定数 q")}<input className={NUM} value={st.rq} inputMode="decimal" onChange={(e) => set({ rq: e.target.value })} /></label>
        </>)}
        <label className={LBL}>n<input className={NUM} value={st.n} inputMode="numeric" onChange={(e) => set({ n: e.target.value })} /></label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Kpi k={t("第n項")} v={fmt(an)} acc="sky" />
        <Kpi k={t("初項からn項までの和")} v={fmt(sum)} acc="sky" />
      </div>
      <div className={CARD}>
        <div className="mb-1 flex items-center justify-between">
          <span className={SECT}>{t("項の一覧")}</span>
          <span className="flex gap-1">
            <button className={BTN2} onClick={() => set({ showAll: !st.showAll })}>{st.showAll ? t("先頭30件にする") : t("全件表示")}</button>
            <CopyBtn text={terms.map((v) => fmt(v, 3)).join(", ")} label={t("項をコピー")} />
          </span>
        </div>
        <div className="break-all font-mono text-xs leading-relaxed text-slate-700 dark:text-slate-300">{shown.map((v) => fmt(v, 3)).join(", ")}{!st.showAll && N > 30 ? " …" : ""}</div>
        <div className="mt-2 flex items-end gap-0.5" aria-hidden>
          {terms.slice(0, 30).map((v, i) => (
            <div key={i} className={`flex-1 ${ACC.sky.bar} opacity-70`} style={{ height: `${Math.max(4, (Math.abs(v) / maxAbs) * 36)}px` }} />
          ))}
        </div>
      </div>
      <div className={CARD}>
        <div className="grid grid-cols-2 gap-2">
          <label className={LBL}>{t("何項目から")}
            <input className={NUM} value={st.from} inputMode="numeric" onChange={(e) => set({ from: e.target.value })} />
          </label>
          <label className={LBL}>{t("探す値")}
            <input className={NUM} value={st.target} inputMode="decimal" onChange={(e) => set({ target: e.target.value })} />
          </label>
        </div>
        <div className="pt-2">
          <Row k={t("区間の和（その項からn項まで）")} v={fmt(rangeSum)} />
          {st.kind === "geo" && <Row k={t("無限級数の和（|r|＜1）")} v={isFinite(infSum) ? fmt(infSum) : "—"} />}
          <Row k={t("値の検索結果")} v={targetIdx >= 0 ? `${t("第")} ${targetIdx + 1} ${t("項目")}` : t("この範囲にはありません")} />
        </div>
        <div className="pt-2 text-right"><CopyBtn text={`${t("第n項")}: ${fmt(an)}\n${t("初項からn項までの和")}: ${fmt(sum)}`} /></div>
      </div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- チップ計算 ---------------- */
export function TipCalcApp() {
  const [st, setSt] = useLocal("webos.newcalc.tipcalc.state.v1", {
    amount: "8000", pct: "10", people: "2", taxMode: "incl" as "incl" | "excl", taxRate: "10",
    service: "0", roundUnit: "1", tilt: "1", usdRate: "150",
  });
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const rawA = num(st.amount);
  const A = st.taxMode === "excl" ? rawA * (1 + num(st.taxRate) / 100) : rawA;
  const P = num(st.pct), PP = Math.max(1, Math.floor(num(st.people)));
  const tip = (A * P) / 100;
  const service = (A * num(st.service)) / 100;
  const total = A + tip + service;
  const unit = Math.max(1, num(st.roundUnit));
  const perRaw = total / PP;
  const perRounded = Math.ceil(perRaw / unit) * unit;
  const tilt = Math.max(1, num(st.tilt));
  const weights = Array.from({ length: PP }, (_, i) => (i === 0 ? tilt : 1));
  const wSum = weights.reduce((s, v) => s + v, 0);
  const shares = weights.map((w) => Math.round((total * w) / wSum));
  const usd = num(st.usdRate) ? total / num(st.usdRate) : NaN;
  const hist = useHist("tipcalc");
  useAutoHist(JSON.stringify(st), `${t("合計")} ¥${Math.round(total).toLocaleString()} / ${t("1人あたり")} ¥${Math.round(perRaw).toLocaleString()}（${PP}${t("人")}）`, hist.add);
  const yen = (v: number) => `¥${Math.round(v).toLocaleString()}`;
  return (
    <div className={ROOT}>
      <Head icon="🍽️" title={t("チップ計算")} sub={t("税・サービス料・端数処理に対応")} acc="rose" />
      <div className="flex flex-wrap gap-2">
        <Tabs ariaLabel={t("チップ計算")} items={[{ value: "incl", label: t("金額は税込み") }, { value: "excl", label: t("金額は税抜き") }]} value={st.taxMode} onChange={(v) => set({ taxMode: v })} />
        {st.taxMode === "excl" && [8, 10].map((r) => (
          <button key={r} className={st.taxRate === String(r) ? BTN : BTN2} onClick={() => set({ taxRate: String(r) })}>{t("消費税")} {r}%</button>
        ))}
      </div>
      <label className={LBL}>{t("会計金額")}
        <input className={NUM} value={st.amount} inputMode="decimal" onChange={(e) => set({ amount: e.target.value })} />
      </label>
      <div className="flex flex-wrap gap-2">
        {[0, 10, 15, 18, 20, 25].map((p) => (
          <button key={p} className={st.pct === String(p) ? BTN : BTN2} onClick={() => set({ pct: String(p) })}>{p}%</button>
        ))}
        <input className={IN + " w-24 font-mono"} value={st.pct} inputMode="decimal" aria-label={t("チップ（%）")} onChange={(e) => set({ pct: e.target.value })} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className={LBL}>{t("サービス料（%）")}
          <input className={NUM} value={st.service} inputMode="decimal" onChange={(e) => set({ service: e.target.value })} />
        </label>
        <label className={LBL}>{t("人数")}
          <span className="flex gap-1">
            <button className={BTN2} onClick={() => set({ people: String(Math.max(1, PP - 1)) })}>−</button>
            <input className={NUM} value={st.people} inputMode="numeric" onChange={(e) => set({ people: e.target.value })} />
            <button className={BTN2} onClick={() => set({ people: String(PP + 1) })}>＋</button>
          </span>
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Kpi k={t("チップ")} v={yen(tip)} acc="rose" />
        <Kpi k={t("合計")} v={yen(total)} acc="rose" />
        <Kpi k={t("1人あたり")} v={yen(perRaw)} acc="rose" />
      </div>
      <div className={CARD}>
        <Row k={t("サービス料")} v={yen(service)} />
        <Row k={t("税込みの会計")} v={yen(A)} />
        <Row k={t("ドル換算の合計")} v={isFinite(usd) ? `$${fmt(usd, 2)}` : "—"} />
        <label className={LBL + " pt-2"}>{t("為替レート（1ドル=円）")}
          <input className={NUM} value={st.usdRate} inputMode="decimal" onChange={(e) => set({ usdRate: e.target.value })} />
        </label>
      </div>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("割り勘の調整")}</div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={SECT}>{t("1人あたりの切り上げ単位")}:</span>
          <Tabs ariaLabel={t("1人あたりの切り上げ単位")} items={[1, 10, 100, 500].map((u) => ({ value: String(u), label: `${u}${t("円")}` }))} value={st.roundUnit} onChange={(v) => set({ roundUnit: v })} />
        </div>
        <div className="pt-2">
          <Row k={t("切り上げ後の1人あたり")} v={yen(perRounded)} />
          <Row k={t("切り上げで余る額")} v={yen(perRounded * PP - total)} />
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <span className={SECT}>{t("1人目の負担倍率")}:</span>
          <Tabs ariaLabel={t("1人目の負担倍率")} items={[1, 1.5, 2, 3].map((m) => ({ value: String(m), label: `×${m}` }))} value={st.tilt} onChange={(v) => set({ tilt: v })} />
        </div>
        {tilt > 1 && (
          <div className="pt-2 text-sm text-slate-700 dark:text-slate-300">
            {shares.map((s, i) => `${i + 1}${t("人目")}: ${yen(s)}`).join(" / ")}
          </div>
        )}
        <div className="pt-2 text-right"><CopyBtn text={`${t("チップ")}: ${yen(tip)}\n${t("合計")}: ${yen(total)}\n${t("1人あたり")}: ${yen(perRaw)}`} /></div>
      </div>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("チップの早見表")}</div>
        <div className="grid grid-cols-3 gap-x-4 sm:grid-cols-5">
          {[10, 15, 18, 20, 25].map((p) => (
            <div key={p} className="flex items-baseline justify-between border-b border-slate-200 py-0.5 dark:border-slate-700/50">
              <span className="text-xs text-slate-500 dark:text-slate-400">{p}%</span>
              <span className="font-mono text-xs">{yen((A * p) / 100)}</span>
            </div>
          ))}
        </div>
      </div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- ポイント還元計算 ---------------- */
interface StoreState { price: string; rate: string; ship: string; coupon: string; card: string }
export function PointCalcApp() {
  const [st, setSt] = useLocal("webos.newcalc.pointcalc.state.v1", {
    a: { price: "10000", rate: "1", ship: "0", coupon: "0", card: "0" } as StoreState,
    b: { price: "9800", rate: "5", ship: "0", coupon: "0", card: "0" } as StoreState,
    c: { price: "10200", rate: "10", ship: "500", coupon: "0", card: "0" } as StoreState,
    useC: false, ptValue: "1",
  });
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const calc = (s: StoreState) => {
    const price = num(s.price);
    const points = Math.floor(price * ((num(s.rate) + num(s.card)) / 100));
    const eff = price + num(s.ship) - num(s.coupon) - points * num(st.ptValue);
    return { points, eff };
  };
  const stores: { key: "a" | "b" | "c"; name: string; s: StoreState }[] = [
    { key: "a", name: t("店A"), s: st.a },
    { key: "b", name: t("店B"), s: st.b },
    ...(st.useC ? [{ key: "c" as const, name: t("店C"), s: st.c }] : []),
  ];
  const results = stores.map((x) => ({ ...x, ...calc(x.s) }));
  const best = Math.min(...results.map((r) => r.eff));
  const ranked = [...results].sort((x, y) => x.eff - y.eff);
  const hist = useHist("pointcalc");
  useAutoHist(JSON.stringify(st), ranked.map((r) => `${r.name} ¥${Math.round(r.eff).toLocaleString()}`).join(" / "), hist.add);
  const storeCard = (key: "a" | "b" | "c", name: string, s: StoreState, effV: number, points: number) => (
    <div className={CARD}>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{name}</span>
        {effV === best && <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">{t("最安")}</span>}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <label className={LBL}>{t("価格")}<input className={NUM} value={s.price} inputMode="decimal" onChange={(e) => set({ [key]: { ...s, price: e.target.value } } as Partial<typeof st>)} /></label>
        <label className={LBL}>{t("還元率（%）")}<input className={NUM} value={s.rate} inputMode="decimal" onChange={(e) => set({ [key]: { ...s, rate: e.target.value } } as Partial<typeof st>)} /></label>
        <label className={LBL}>{t("カード還元（%）")}<input className={NUM} value={s.card} inputMode="decimal" onChange={(e) => set({ [key]: { ...s, card: e.target.value } } as Partial<typeof st>)} /></label>
        <label className={LBL}>{t("送料")}<input className={NUM} value={s.ship} inputMode="decimal" onChange={(e) => set({ [key]: { ...s, ship: e.target.value } } as Partial<typeof st>)} /></label>
        <label className={LBL}>{t("クーポン割引（円）")}<input className={NUM} value={s.coupon} inputMode="decimal" onChange={(e) => set({ [key]: { ...s, coupon: e.target.value } } as Partial<typeof st>)} /></label>
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-2 text-sm">
        <span className="text-slate-500 dark:text-slate-400">{t("もらえるポイント")}: <span className="font-mono text-slate-900 dark:text-slate-100">{points.toLocaleString()} pt</span></span>
        <span><span className="text-xs text-slate-500 dark:text-slate-400">{t("実質価格")} </span><span className="font-mono">¥{Math.round(effV).toLocaleString()}</span></span>
      </div>
    </div>
  );
  return (
    <div className={ROOT}>
      <Head icon="coins" title={t("ポイント還元計算")} sub={t("送料・クーポン・二重取りまで比較")} acc="amber" />
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("ポイントの価値（1pt=円）")}
          <input className={IN + " w-20 font-mono"} value={st.ptValue} inputMode="decimal" onChange={(e) => set({ ptValue: e.target.value })} />
        </label>
        <span className="flex items-center gap-2">
          <Switch checked={st.useC} onChange={(v) => set({ useC: v })} label={t("店Cを追加")} />
          <span className="text-sm">{t("店Cを追加")}</span>
        </span>
      </div>
      {results.map((r) => storeCard(r.key, r.name, r.s, r.eff, r.points))}
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("ランキング（実質価格の安い順）")}</div>
        {ranked.map((r, i) => (
          <Row key={r.key} k={`${i + 1}. ${r.name}`} v={`¥${Math.round(r.eff).toLocaleString()}${r.eff > best ? `（+¥${Math.round(r.eff - best).toLocaleString()}）` : ""}`} />
        ))}
        <div className="pt-2 text-right"><CopyBtn text={ranked.map((r, i) => `${i + 1}. ${r.name}: ¥${Math.round(r.eff).toLocaleString()}`).join("\n")} /></div>
      </div>
      <div className="text-center text-sm">{ranked.length > 1 && ranked[0].eff === ranked[1].eff ? t("同じ実質価格です") : `${ranked[0].name} ${t("の方がお得")}`}</div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- アスペクト比計算 ---------------- */
export function AspectApp() {
  const [st, setSt] = useLocal("webos.newcalc.aspect.state.v1", {
    w: "1920", h: "1080", tw: "1280", th: "720", scalePct: "50", diag: "27",
    cw: "1920", ch: "1440", trw: "16", trh: "9",
  });
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const W = num(st.w), HH = num(st.h), TW = num(st.tw), TH = num(st.th);
  const g = (x: number, y: number): number => (y === 0 ? x : g(y, x % y));
  const gv = g(Math.round(W), Math.round(HH)) || 1;
  const crop = useMemo(() => {
    const cw = num(st.cw), ch = num(st.ch), rw = num(st.trw), rh = num(st.trh);
    if (!cw || !ch || !rw || !rh) return null;
    const target = rw / rh;
    let w2 = cw, h2 = cw / target;
    if (h2 > ch) { h2 = ch; w2 = ch * target; }
    return { w: w2, h: h2, cutW: cw - w2, cutH: ch - h2 };
  }, [st.cw, st.ch, st.trw, st.trh]);
  const diagPx = Math.hypot(W, HH);
  const inchW = num(st.diag) ? (num(st.diag) * W) / diagPx : NaN;
  const inchH = num(st.diag) ? (num(st.diag) * HH) / diagPx : NaN;
  const hist = useHist("aspect");
  useAutoHist(JSON.stringify(st), HH ? `${fmt(W, 0)}×${fmt(HH, 0)} = ${fmt(W / gv, 0)}:${fmt(HH / gv, 0)}` : "", hist.add);
  const ratioPresets: [string, number, number][] = [
    ["16:9", 16, 9], ["4:3", 4, 3], ["21:9", 21, 9], ["1:1", 1, 1], ["9:16", 9, 16], ["3:2", 3, 2], ["16:10", 16, 10], ["2.39:1", 239, 100],
  ];
  const resPresets: [string, string, string][] = [
    ["HD", "1280", "720"], ["FHD", "1920", "1080"], ["WQHD", "2560", "1440"], ["4K", "3840", "2160"], ["8K", "7680", "4320"],
  ];
  return (
    <div className={ROOT}>
      <Head icon="monitor" title={t("アスペクト比計算")} sub={t("クロップと実寸の換算にも対応")} acc="cyan" />
      <div className="grid grid-cols-2 gap-2">
        <label className={LBL}>{t("幅")}<input className={NUM} value={st.w} inputMode="decimal" onChange={(e) => set({ w: e.target.value })} /></label>
        <label className={LBL}>{t("高さ")}<input className={NUM} value={st.h} inputMode="decimal" onChange={(e) => set({ h: e.target.value })} /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        <span className={SECT}>{t("比率プリセット")}:</span>
        {ratioPresets.map(([name, rw, rh]) => (
          <button key={name} className={BTN2} onClick={() => set({ w: String(rw * 120), h: String(rh * 120) })}>{name}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <span className={SECT}>{t("解像度プリセット")}:</span>
        {resPresets.map(([name, w2, h2]) => (
          <button key={name} className={BTN2} onClick={() => set({ w: w2, h: h2 })}>{name} {w2}×{h2}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Kpi k={t("アスペクト比")} v={HH ? `${fmt(W / gv, 0)} : ${fmt(HH / gv, 0)}` : "—"} acc="cyan" />
        <Kpi k={t("比率（小数）")} v={HH ? fmt(W / HH, 4) : "—"} acc="cyan" />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className={CARD}>
          <label className={LBL}>{t("目標の幅 → 高さ")}
            <input className={NUM} value={st.tw} inputMode="decimal" onChange={(e) => set({ tw: e.target.value })} />
          </label>
          <div className="pt-2"><Row k={t("高さ")} v={W ? fmt((TW * HH) / W, 1) : "—"} /></div>
        </div>
        <div className={CARD}>
          <label className={LBL}>{t("目標の高さ → 幅")}
            <input className={NUM} value={st.th} inputMode="decimal" onChange={(e) => set({ th: e.target.value })} />
          </label>
          <div className="pt-2"><Row k={t("幅")} v={HH ? fmt((TH * W) / HH, 1) : "—"} /></div>
        </div>
      </div>
      <div className={CARD}>
        <div className="grid grid-cols-2 gap-2">
          <label className={LBL}>{t("拡大・縮小（%）")}
            <input className={NUM} value={st.scalePct} inputMode="decimal" onChange={(e) => set({ scalePct: e.target.value })} />
          </label>
          <label className={LBL}>{t("対角（インチ）")}
            <input className={NUM} value={st.diag} inputMode="decimal" onChange={(e) => set({ diag: e.target.value })} />
          </label>
        </div>
        <div className="pt-2">
          <Row k={t("縮小後のサイズ")} v={`${fmt((W * num(st.scalePct)) / 100, 0)} × ${fmt((HH * num(st.scalePct)) / 100, 0)}`} />
          <Row k={t("実寸（幅×高さ）")} v={isFinite(inchW) ? `${fmt(inchW * 2.54, 1)} cm × ${fmt(inchH * 2.54, 1)} cm` : "—"} />
        </div>
        <div className="pt-2 text-right"><CopyBtn text={`${fmt(W, 0)}×${fmt(HH, 0)} = ${HH ? `${fmt(W / gv, 0)}:${fmt(HH / gv, 0)}` : "—"}`} /></div>
      </div>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("クロップ計算（目標の比率に切り抜く）")}</div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className={LBL}>{t("元の幅")}<input className={NUM} value={st.cw} inputMode="decimal" onChange={(e) => set({ cw: e.target.value })} /></label>
          <label className={LBL}>{t("元の高さ")}<input className={NUM} value={st.ch} inputMode="decimal" onChange={(e) => set({ ch: e.target.value })} /></label>
          <label className={LBL}>{t("目標の比率（幅）")}<input className={NUM} value={st.trw} inputMode="decimal" onChange={(e) => set({ trw: e.target.value })} /></label>
          <label className={LBL}>{t("目標の比率（高さ）")}<input className={NUM} value={st.trh} inputMode="decimal" onChange={(e) => set({ trh: e.target.value })} /></label>
        </div>
        {crop && (
          <div className="pt-2">
            <Row k={t("切り抜きサイズ")} v={`${fmt(crop.w, 0)} × ${fmt(crop.h, 0)}`} />
            <Row k={t("切り捨てる量")} v={`${t("幅")} ${fmt(crop.cutW, 0)} / ${t("高さ")} ${fmt(crop.cutH, 0)}`} />
          </div>
        )}
      </div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- PPI・解像度計算 ---------------- */
export function PixelsApp() {
  const [st, setSt] = useLocal("webos.newcalc.pixels.state.v1", {
    w: "1920", h: "1080", inch: "27",
    w2: "2560", h2: "1440", inch2: "27", compare: false,
  });
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const calc = (w: string, h: string, inch: string) => {
    const W = num(w), HH = num(h), I = num(inch);
    const diagPx = Math.hypot(W, HH);
    const ppi = I ? diagPx / I : NaN;
    return {
      ppi, total: W * HH, mp: (W * HH) / 1e6,
      widthCm: I ? (I * W) / diagPx * 2.54 : NaN,
      heightCm: I ? (I * HH) / diagPx * 2.54 : NaN,
      pitch: ppi ? 25.4 / ppi : NaN,
      ratio: HH ? W / HH : NaN,
    };
  };
  const r1 = calc(st.w, st.h, st.inch);
  const r2 = calc(st.w2, st.h2, st.inch2);
  const grade = !isFinite(r1.ppi) ? "—" : r1.ppi >= 300 ? t("超高精細") : r1.ppi >= 200 ? t("高精細") : r1.ppi >= 110 ? t("標準") : t("低め");
  const hist = useHist("pixels");
  useAutoHist(JSON.stringify(st), `PPI=${fmt(r1.ppi, 1)} ${fmt(num(st.w), 0)}×${fmt(num(st.h), 0)}@${st.inch}"`, hist.add);
  const resPresets: [string, string, string][] = [
    ["HD", "1280", "720"], ["FHD", "1920", "1080"], ["WQHD", "2560", "1440"], ["4K", "3840", "2160"], ["8K", "7680", "4320"], ["iPhone", "1179", "2556"],
  ];
  const inchPresets = ["13.3", "15.6", "21.5", "24", "27", "32", "43"];
  const inputs = (w: string, h: string, inch: string, key: "1" | "2") => (
    <div className="grid grid-cols-3 gap-2">
      <label className={LBL}>{t("横ピクセル")}<input className={NUM} value={w} inputMode="numeric" onChange={(e) => set(key === "1" ? { w: e.target.value } : { w2: e.target.value })} /></label>
      <label className={LBL}>{t("縦ピクセル")}<input className={NUM} value={h} inputMode="numeric" onChange={(e) => set(key === "1" ? { h: e.target.value } : { h2: e.target.value })} /></label>
      <label className={LBL}>{t("画面サイズ（インチ）")}<input className={NUM} value={inch} inputMode="decimal" onChange={(e) => set(key === "1" ? { inch: e.target.value } : { inch2: e.target.value })} /></label>
    </div>
  );
  return (
    <div className={ROOT}>
      <Head icon="search" title={t("PPI・解像度計算")} sub={t("実寸とピクセルピッチ、2台比較まで")} acc="violet" />
      <div className="flex flex-wrap gap-2">
        <span className={SECT}>{t("解像度プリセット")}:</span>
        {resPresets.map(([name, w, h]) => (
          <button key={name} className={BTN2} onClick={() => set({ w, h })}>{name}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <span className={SECT}>{t("インチ")}:</span>
        {inchPresets.map((v) => (
          <button key={v} className={st.inch === v ? BTN : BTN2} onClick={() => set({ inch: v })}>{v}</button>
        ))}
        <span className="flex items-center gap-2">
          <Switch checked={st.compare} onChange={(v) => set({ compare: v })} label={t("2台目と比較")} />
          <span className="text-sm">{t("2台目と比較")}</span>
        </span>
      </div>
      {inputs(st.w, st.h, st.inch, "1")}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Kpi k="PPI" v={isFinite(r1.ppi) ? fmt(r1.ppi, 1) : "—"} acc="violet" />
        <Kpi k={t("精細さの目安")} v={grade} acc="violet" />
        <Kpi k={t("メガピクセル")} v={fmt(r1.mp, 2) + " MP"} acc="violet" />
      </div>
      <div className={CARD}>
        <Row k={t("総ピクセル数")} v={r1.total.toLocaleString()} />
        <Row k={t("実寸（幅×高さ）")} v={isFinite(r1.widthCm) ? `${fmt(r1.widthCm, 1)} cm × ${fmt(r1.heightCm, 1)} cm` : "—"} />
        <Row k={t("ピクセルピッチ")} v={isFinite(r1.pitch) ? fmt(r1.pitch, 3) + " mm" : "—"} />
        <Row k={t("アスペクト比")} v={isFinite(r1.ratio) ? fmt(r1.ratio, 4) : "—"} />
        <div className="pt-2 text-right"><CopyBtn text={`PPI: ${isFinite(r1.ppi) ? fmt(r1.ppi, 1) : "—"}\n${t("総ピクセル数")}: ${r1.total.toLocaleString()}`} /></div>
      </div>
      {st.compare && (
        <div className={CARD}>
          <div className={SECT + " mb-2"}>{t("2台目")}</div>
          {inputs(st.w2, st.h2, st.inch2, "2")}
          <div className="pt-2">
            <Row k={t("2台目のPPI")} v={isFinite(r2.ppi) ? fmt(r2.ppi, 1) : "—"} />
            <Row k={t("PPIの差")} v={isFinite(r1.ppi) && isFinite(r2.ppi) ? fmt(r2.ppi - r1.ppi, 1) : "—"} />
            <Row k={t("2台目の実寸")} v={isFinite(r2.widthCm) ? `${fmt(r2.widthCm, 1)} cm × ${fmt(r2.heightCm, 1)} cm` : "—"} />
          </div>
        </div>
      )}
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- ビットレート計算 ---------------- */
export function BitrateApp() {
  const [st, setSt] = useLocal("webos.newcalc.bitrate.state.v1", {
    mode: "size" as "size" | "rate" | "time",
    br: "10", min: "30", vbr: "8", abr: "0.192", useSplit: false,
    sizeGB: "4.5", count: "1", capGB: "25", base1024: true,
  });
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const unitBase = st.base1024 ? 1024 : 1000;
  const BR = st.useSplit ? num(st.vbr) + num(st.abr) : num(st.br);
  const M = num(st.min);
  const mb = (BR * M * 60) / 8;
  const totalMB = mb * Math.max(1, Math.floor(num(st.count)));
  const needBR = M > 0 ? (num(st.sizeGB) * unitBase * 8) / (M * 60) : NaN;
  const maxMin = BR > 0 ? (num(st.capGB) * unitBase * 8) / BR / 60 : NaN;
  const hist = useHist("bitrate");
  useAutoHist(JSON.stringify(st), `${fmt(BR, 2)} Mbps × ${fmt(M, 0)}${t("分")} = ${fmt(mb / unitBase, 2)} GB`, hist.add);
  const presets: [string, string][] = [
    ["480p", "2.5"], ["720p", "5"], ["1080p", "8"], ["1080p60", "12"], ["1440p", "16"], ["4K", "35"], ["4K60", "53"],
  ];
  return (
    <div className={ROOT}>
      <Head icon="🎞️" title={t("ビットレート計算")} sub={t("サイズ・必要ビットレート・最大時間の逆算")} acc="fuchsia" />
      <div className="flex flex-wrap gap-2">
        <Tabs ariaLabel={t("ビットレート計算")} items={[{ value: "size", label: t("サイズを出す") }, { value: "rate", label: t("必要ビットレート") }, { value: "time", label: t("最大の長さ") }]} value={st.mode} onChange={(v) => set({ mode: v })} />
        <span className="flex items-center gap-2">
          <Switch checked={st.useSplit} onChange={(v) => set({ useSplit: v })} label={t("映像＋音声で入力")} />
          <span className="text-sm">{t("映像＋音声で入力")}</span>
        </span>
        <button className={BTN2} onClick={() => set({ base1024: !st.base1024 })}>{st.base1024 ? "1GB = 1024MB" : "1GB = 1000MB"}</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <span className={SECT}>{t("推奨ビットレート")}:</span>
        {presets.map(([name, v]) => (
          <button key={name} className={BTN2} onClick={() => set({ br: v, useSplit: false })}>{name} {v}Mbps</button>
        ))}
      </div>
      {st.useSplit ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={LBL}>{t("映像ビットレート（Mbps）")}<input className={NUM} value={st.vbr} inputMode="decimal" onChange={(e) => set({ vbr: e.target.value })} /></label>
          <label className={LBL}>{t("音声ビットレート（Mbps）")}<input className={NUM} value={st.abr} inputMode="decimal" onChange={(e) => set({ abr: e.target.value })} /></label>
        </div>
      ) : (
        <label className={LBL}>{t("ビットレート（Mbps）")}<input className={NUM} value={st.br} inputMode="decimal" onChange={(e) => set({ br: e.target.value })} /></label>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("長さ（分）")}<input className={NUM} value={st.min} inputMode="decimal" onChange={(e) => set({ min: e.target.value })} /></label>
        <label className={LBL}>{t("ファイルの本数")}<input className={NUM} value={st.count} inputMode="numeric" onChange={(e) => set({ count: e.target.value })} /></label>
      </div>
      {st.mode === "size" && (
        <div className={CARD}>
          <Row k={t("ファイルサイズ")} v={`${fmt(mb, 1)} MB`} />
          <Row k="" v={`${fmt(mb / unitBase, 2)} GB`} />
          <Row k={t("合計（本数分）")} v={`${fmt(totalMB / unitBase, 2)} GB`} />
          <Row k={t("1時間あたり")} v={`${fmt((BR * 3600) / 8 / unitBase, 2)} GB`} />
          <Row k={t("転送速度の目安")} v={`${fmt(BR / 8, 2)} MB/s`} />
          <div className="pt-2 text-right"><CopyBtn text={`${fmt(BR, 2)} Mbps × ${fmt(M, 0)}${t("分")} = ${fmt(mb / unitBase, 2)} GB`} /></div>
        </div>
      )}
      {st.mode === "rate" && (
        <div className={CARD}>
          <label className={LBL}>{t("目標のファイルサイズ（GB）")}
            <input className={NUM} value={st.sizeGB} inputMode="decimal" onChange={(e) => set({ sizeGB: e.target.value })} />
          </label>
          <div className="pt-2">
            <Row k={t("必要なビットレート")} v={isFinite(needBR) ? `${fmt(needBR, 2)} Mbps` : "—"} />
            <Row k={t("音声を引いた映像分")} v={isFinite(needBR) ? `${fmt(needBR - num(st.abr), 2)} Mbps` : "—"} />
          </div>
        </div>
      )}
      {st.mode === "time" && (
        <div className={CARD}>
          <label className={LBL}>{t("容量の上限（GB）")}
            <input className={NUM} value={st.capGB} inputMode="decimal" onChange={(e) => set({ capGB: e.target.value })} />
          </label>
          <div className="pt-2">
            <Row k={t("入る長さ")} v={isFinite(maxMin) ? `${fmt(maxMin, 1)} ${t("分")}（${fmt(maxMin / 60, 2)} ${t("時間")}）` : "—"} />
            <Row k={t("容量に対する使用率")} v={isFinite(maxMin) && maxMin > 0 ? fmt(Math.min(100, (M / maxMin) * 100), 1) + "%" : "—"} />
          </div>
        </div>
      )}
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- ダウンロード時間計算 ---------------- */
export function DownloadTimeApp() {
  const [st, setSt] = useLocal("webos.newcalc.downloadtime.state.v1", {
    size: "10", unit: "GB", speed: "100", eff: "80", count: "1", parallel: "1", base1024: true,
  });
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const base = st.base1024 ? 1024 : 1000;
  const unitMB = st.unit === "KB" ? 1 / base : st.unit === "GB" ? base : st.unit === "TB" ? base * base : 1;
  const S = num(st.size) * unitMB * Math.max(1, Math.floor(num(st.count)));
  const SP = num(st.speed);
  const sec = SP > 0 ? (S * 8) / SP : NaN;
  const effSec = isFinite(sec) ? sec / (Math.max(1, num(st.eff)) / 100) : NaN;
  const parSec = isFinite(sec) ? sec / Math.max(1, Math.floor(num(st.parallel))) : NaN;
  const finish = isFinite(effSec) ? new Date(Date.now() + effSec * 1000) : null;
  const hms = (s: number) => {
    if (!isFinite(s)) return "—";
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = Math.round(s % 60);
    return h ? `${h}${t("時間")} ${m}${t("分")} ${ss}${t("秒")}` : m ? `${m}${t("分")} ${ss}${t("秒")}` : `${ss}${t("秒")}`;
  };
  const [simStart, setSimStart] = useState<number | null>(null);
  const [nowTs, setNowTs] = useState(0);
  useEffect(() => {
    if (simStart === null) return;
    const id = setInterval(() => setNowTs(Date.now()), 500);
    return () => clearInterval(id);
  }, [simStart]);
  const simPct = simStart !== null && isFinite(effSec) && effSec > 0 ? Math.min(100, ((nowTs - simStart) / 1000 / effSec) * 100) : 0;
  const hist = useHist("downloadtime");
  useAutoHist(JSON.stringify(st), `${fmt(S, 0)} MB @ ${st.speed} Mbps = ${hms(sec)}`, hist.add);
  const speedPresets: [string, string][] = [
    [t("光回線"), "1000"], ["Wi-Fi", "300"], ["5G", "300"], ["4G", "50"], ["ADSL", "10"],
  ];
  const resultText = `${t("所要時間（理論値）")}: ${hms(sec)}\n${t("実効の目安")}: ${hms(effSec)}`;
  return (
    <div className={ROOT}>
      <Head icon="download" title={t("ダウンロード時間計算")} sub={t("実効効率と完了時刻、進捗の見通しまで")} acc="sky" />
      <div className="grid gap-2 sm:grid-cols-3">
        <label className={LBL}>{t("ファイルサイズ")}
          <span className="flex gap-1"><input className={NUM} value={st.size} inputMode="decimal" onChange={(e) => set({ size: e.target.value })} />
          <select className={SEL} value={st.unit} onChange={(e) => set({ unit: e.target.value })}><option>KB</option><option>MB</option><option>GB</option><option>TB</option></select></span>
        </label>
        <label className={LBL}>{t("ファイルの本数")}<input className={NUM} value={st.count} inputMode="numeric" onChange={(e) => set({ count: e.target.value })} /></label>
        <label className={LBL}>{t("回線速度（Mbps）")}<input className={NUM} value={st.speed} inputMode="decimal" onChange={(e) => set({ speed: e.target.value })} /></label>
      </div>
      <div className="flex flex-wrap gap-1">
        {[10, 50, 100, 300, 1000].map((v) => <button key={v} className={st.speed === String(v) ? BTN : BTN2} onClick={() => set({ speed: String(v) })}>{v}</button>)}
        {speedPresets.map(([name, v]) => (
          <button key={name} className={BTN2} onClick={() => set({ speed: v })}>{name}</button>
        ))}
        <button className={BTN2} onClick={() => set({ base1024: !st.base1024 })}>{st.base1024 ? "1GB = 1024MB" : "1GB = 1000MB"}</button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Kpi k={t("所要時間（理論値）")} v={hms(sec)} acc="sky" />
        <Kpi k={t("実効の目安")} v={hms(effSec)} acc="sky" />
      </div>
      <div className={CARD}>
        <label className={LBL}>{t("実効効率（%）")}
          <span className="flex items-center gap-2">
            <input type="range" min={10} max={100} value={st.eff} className="flex-1" onChange={(e) => set({ eff: e.target.value })} />
            <span className="w-12 font-mono text-sm">{st.eff}%</span>
          </span>
        </label>
        <div className="pt-2">
          <Row k={t("今から始めると終わる時刻")} v={finish ? finish.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + (finish.getDate() !== new Date().getDate() ? `（${t("翌日")}）` : "") : "—"} />
          <Row k={t("合計サイズ")} v={`${fmt(S, 1)} MB`} />
        </div>
        <label className={LBL + " pt-2"}>{t("同時にダウンロードする本数")}
          <input className={NUM} value={st.parallel} inputMode="numeric" onChange={(e) => set({ parallel: e.target.value })} />
        </label>
        <div className="pt-2">
          <Row k={t("並行時の1本あたり")} v={hms(parSec)} />
        </div>
        <div className="pt-2 text-right"><CopyBtn text={resultText} /></div>
      </div>
      <div className={CARD}>
        <div className="mb-2 flex items-center justify-between">
          <span className={SECT}>{t("進捗シミュレーション")}</span>
          {simStart === null
            ? <button className={BTN} onClick={() => { setSimStart(Date.now()); setNowTs(Date.now()); }}>{t("開始")}</button>
            : <button className={BTN2} onClick={() => setSimStart(null)}>{t("止める")}</button>}
        </div>
        <div className="h-3 overflow-hidden rounded bg-slate-200 dark:bg-slate-900/60">
          <div className={`h-full ${ACC.sky.bar}`} style={{ width: `${simPct}%` }} />
        </div>
        <div className="pt-1 text-right font-mono text-xs text-slate-500 dark:text-slate-400">{fmt(simPct, 1)}%</div>
        <div className="text-xs text-slate-500 dark:text-slate-400">{t("理論上の速度で進んだ場合の見通しです")}</div>
      </div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- サブネット計算 ---------------- */
export function SubnetApp() {
  const [st, setSt] = useLocal("webos.newcalc.subnet.state.v1", {
    ip: "192.168.1.10", cidr: "24", other: "192.168.1.200", split: "4", wantHosts: "50",
    rangeFrom: "192.168.1.10", rangeTo: "192.168.1.70",
  });
  const set = (p: Partial<typeof st>) => setSt({ ...st, ...p });
  const C = Math.min(32, Math.max(0, Math.floor(num(st.cidr))));
  const parseIp = (s: string) => {
    const parts = s.split(".").map((p) => parseInt(p, 10));
    return parts.length === 4 && parts.every((p) => isFinite(p) && p >= 0 && p <= 255)
      ? (((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0)
      : null;
  };
  const ipN = parseIp(st.ip);
  const valid = ipN !== null;
  const mask = C === 0 ? 0 : (0xffffffff << (32 - C)) >>> 0;
  const net = valid ? (ipN & mask) >>> 0 : 0;
  const bcast = (net | (~mask >>> 0)) >>> 0;
  const toStr = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255].join(".");
  const toBin = (v: number) => [24, 16, 8, 0].map((sh) => ((v >>> sh) & 255).toString(2).padStart(8, "0")).join(".");
  const toHex = (v: number) => "0x" + v.toString(16).toUpperCase().padStart(8, "0");
  const hosts = C >= 31 ? 2 ** (32 - C) : 2 ** (32 - C) - 2;
  const ipClass = !valid ? "—" : ipN >>> 24 < 128 ? "A" : ipN >>> 24 < 192 ? "B" : ipN >>> 24 < 224 ? "C" : ipN >>> 24 < 240 ? "D" : "E";
  const priv = valid && (() => {
    const a = ipN >>> 24, b = (ipN >>> 16) & 255;
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a === 127;
  })();
  const otherN = parseIp(st.other);
  const sameSubnet = valid && otherN !== null ? ((otherN & mask) >>> 0) === net : null;
  const splitCount = Math.max(1, Math.floor(num(st.split)));
  const splitBits = Math.ceil(Math.log2(splitCount));
  const splitCidr = C + splitBits;
  const splitList = splitCidr <= 32 && valid ? Array.from({ length: Math.min(2 ** splitBits, 16) }, (_, i) => {
    const size = 2 ** (32 - splitCidr);
    const nStart = (net + i * size) >>> 0;
    return `${toStr(nStart)}/${splitCidr}（${toStr(nStart)} – ${toStr((nStart + size - 1) >>> 0)}）`;
  }) : [];
  const wantH = Math.max(1, Math.floor(num(st.wantHosts)));
  const needBits = Math.max(0, Math.ceil(Math.log2(wantH + 2)));
  const needCidr = 32 - needBits;
  const range = useMemo(() => {
    const f = parseIp(st.rangeFrom), t2 = parseIp(st.rangeTo);
    if (f === null || t2 === null || t2 < f) return null;
    let start = f;
    const blocks: string[] = [];
    let remain = t2 - f + 1;
    while (remain > 0) {
      let maxSize = start === 0 ? 2 ** 32 : start & -start;
      while (maxSize > remain) maxSize /= 2;
      const cidr = 32 - Math.log2(maxSize);
      blocks.push(`${toStr(start)}/${cidr}`);
      start += maxSize;
      remain -= maxSize;
    }
    return blocks;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.rangeFrom, st.rangeTo]);
  const hist = useHist("subnet");
  useAutoHist(JSON.stringify(st), valid ? `${st.ip}/${C} → ${toStr(net)} – ${toStr(bcast)}（${hosts.toLocaleString()} ${t("台")}）` : "", hist.add);
  const cidrTable = [16, 20, 24, 25, 26, 27, 28, 29, 30, 31, 32].map((c) => {
    const m = c === 0 ? 0 : (0xffffffff << (32 - c)) >>> 0;
    const h = c >= 31 ? 2 ** (32 - c) : 2 ** (32 - c) - 2;
    return { c, m: toStr(m), h };
  });
  const resultText = valid ? [
    `${t("ネットワーク")}: ${toStr(net)}/${C}`, `${t("ブロードキャスト")}: ${toStr(bcast)}`,
    `${t("サブネットマスク")}: ${toStr(mask)}`, `${t("ホスト数")}: ${hosts.toLocaleString()}`,
  ].join("\n") : "";
  return (
    <div className={ROOT}>
      <Head icon="globe" title={t("サブネット計算")} sub={t("分割とCIDR変換にも対応")} acc="teal" />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>IP<input className={NUM} value={st.ip} onChange={(e) => set({ ip: e.target.value })} /></label>
        <label className={LBL}>CIDR<input className={NUM} value={st.cidr} inputMode="numeric" onChange={(e) => set({ cidr: e.target.value })} /></label>
      </div>
      {valid ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Kpi k={t("ネットワーク")} v={`${toStr(net)}/${C}`} acc="teal" />
            <Kpi k={t("ホスト数")} v={hosts.toLocaleString()} acc="teal" />
            <Kpi k={t("種別")} v={priv ? t("プライベート") : t("グローバル")} acc="teal" />
          </div>
          <div className={CARD}>
            <Row k={t("ブロードキャスト")} v={toStr(bcast)} />
            <Row k={t("サブネットマスク")} v={toStr(mask)} />
            <Row k={t("ワイルドカードマスク")} v={toStr(~mask >>> 0)} />
            <Row k={t("使用可能な範囲")} v={C >= 31 ? `${toStr(net)} – ${toStr(bcast)}` : `${toStr((net + 1) >>> 0)} – ${toStr((bcast - 1) >>> 0)}`} />
            <Row k={t("クラス")} v={ipClass} />
            <Row k={t("2進数")} v={toBin(ipN)} />
            <Row k={t("16進数")} v={toHex(ipN)} />
            <div className="pt-2 text-right"><CopyBtn text={resultText} /></div>
          </div>
          <div className={CARD}>
            <div className={SECT + " mb-2"}>{t("同じサブネットか判定")}</div>
            <label className={LBL}>{t("もう1つのIP")}
              <input className={NUM} value={st.other} onChange={(e) => set({ other: e.target.value })} />
            </label>
            <div className="pt-2"><Row k={t("判定")} v={sameSubnet === null ? "—" : sameSubnet ? t("同じサブネットです") : t("違うサブネットです")} /></div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className={CARD}>
              <div className={SECT + " mb-2"}>{t("サブネット分割")}</div>
              <label className={LBL}>{t("分割数")}
                <input className={NUM} value={st.split} inputMode="numeric" onChange={(e) => set({ split: e.target.value })} />
              </label>
              <div className="flex flex-col gap-0.5 pt-2">
                {splitList.map((s, i) => <div key={i} className="rounded border-b border-slate-200 px-1 py-1 font-mono text-xs text-slate-600 tabular-nums last:border-0 hover:bg-slate-100 dark:border-slate-700/50 dark:text-slate-300 dark:hover:bg-slate-800/60">{s}</div>)}
                {splitList.length === 0 && <div className="text-xs text-slate-500 dark:text-slate-400">{t("これ以上分割できません")}</div>}
              </div>
            </div>
            <div className={CARD}>
              <div className={SECT + " mb-2"}>{t("必要なホスト数からCIDR")}</div>
              <label className={LBL}>{t("必要なホスト数")}
                <input className={NUM} value={st.wantHosts} inputMode="numeric" onChange={(e) => set({ wantHosts: e.target.value })} />
              </label>
              <div className="pt-2">
                <Row k={t("おすすめのCIDR")} v={needCidr >= 0 ? `/${needCidr}` : "—"} />
                <Row k={t("その場合のホスト数")} v={needCidr >= 0 ? (2 ** needBits - 2).toLocaleString() : "—"} />
              </div>
            </div>
          </div>
          <div className={CARD}>
            <div className={SECT + " mb-2"}>{t("IP範囲をCIDRに変換")}</div>
            <div className="grid grid-cols-2 gap-2">
              <label className={LBL}>{t("開始IP")}<input className={NUM} value={st.rangeFrom} onChange={(e) => set({ rangeFrom: e.target.value })} /></label>
              <label className={LBL}>{t("終了IP")}<input className={NUM} value={st.rangeTo} onChange={(e) => set({ rangeTo: e.target.value })} /></label>
            </div>
            <div className="flex flex-col gap-0.5 pt-2">
              {range ? range.map((s, i) => <div key={i} className="rounded border-b border-slate-200 px-1 py-1 font-mono text-xs text-slate-600 tabular-nums last:border-0 hover:bg-slate-100 dark:border-slate-700/50 dark:text-slate-300 dark:hover:bg-slate-800/60">{s}</div>) : <div className="text-xs text-slate-500 dark:text-slate-400">{t("範囲が正しくありません")}</div>}
            </div>
          </div>
          <div className={CARD}>
            <div className={SECT + " mb-2"}>{t("CIDR早見表")}</div>
            <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-3">
              {cidrTable.map(({ c, m, h }) => (
                <button key={c} className="flex items-baseline justify-between rounded border-b border-slate-200 px-1 py-0.5 text-left transition-colors hover:bg-slate-100 dark:border-slate-700/50 dark:hover:bg-slate-800/60" onClick={() => set({ cidr: String(c) })}>
                  <span className="font-mono text-sm">/{c}</span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{m}・{h.toLocaleString()}{t("台")}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      ) : <div className="text-sm text-amber-600 dark:text-amber-300">{t("IPアドレスの形式が正しくありません")}</div>}
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}
