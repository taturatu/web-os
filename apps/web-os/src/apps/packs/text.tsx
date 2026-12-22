import { useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { AppHeader, BTN, BTN2, CARD as KIT_CARD, H, IN, LBL, ROOT, SEL, Switch, Tabs, beep, useLocal } from "./shared";

import { t } from "../../lib/i18n";
import "../i18n/pack-text";
import { I18nText } from "../../components/I18nText";
const TA = "min-h-32 w-full rounded bg-white dark:bg-slate-900 p-2 font-mono text-sm text-slate-800 dark:text-slate-100 outline-none ring-1 ring-slate-300 dark:ring-slate-700 focus:ring-sky-500";

/* 共通バー (1.1, 2026-11-26): 文字数表示・入力⇄出力の入替・出力コピー */
export function SwapCopyBar({ inp, out, setInp, setOut }: { inp: string; out: string; setInp: (v: string) => void; setOut: (v: string) => void }) {
  const [msg, setMsg] = useState("");
  const copy = async () => {
    try { await navigator.clipboard.writeText(out); setMsg(t("コピーしました")); } catch { setMsg(t("コピーできませんでした")); }
    setTimeout(() => setMsg(""), 2000);
  };
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
      <span>{t("入力")}{inp.length} {t("文字 ・ 出力")}{out.length} {t("文字")}</span>
      <button className="rounded bg-slate-900/5 dark:bg-white/10 px-2 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-900/10 dark:hover:bg-white/20 disabled:opacity-40" disabled={!out} onClick={() => { setInp(out); setOut(""); }}>{t("⇄ 入力と出力を入替")}</button>
      <button className="rounded bg-slate-900/5 dark:bg-white/10 px-2 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-900/10 dark:hover:bg-white/20 disabled:opacity-40" disabled={!out} onClick={copy}>{t("出力をコピー")}</button>
      {msg && <span className="text-emerald-600 dark:text-emerald-300">{msg}</span>}
    </div>
  );
}

/* ---------------- B01 テキストパック共通ヘルパー ---------------- */
async function copyToClipboard(s: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(s); return true; } catch { return false; }
}
function downloadTextFile(name: string, content: string) {
  try {
    const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
    const aEl = document.createElement("a");
    aEl.href = url; aEl.download = name; aEl.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { /* download unavailable */ }
}
function FilePickBtn({ label, onText }: { label: string; onText: (s: string) => void }) {
  return (
    <label className="cursor-pointer rounded-full bg-white/10 px-2.5 py-1 text-xs text-slate-200 ring-1 ring-slate-600 hover:bg-white/20">
      {label}
      <input type="file" accept=".txt,.md,.csv,.log,text/plain" className="hidden" onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) f.text().then(onText).catch(() => { /* read error */ });
        e.target.value = "";
      }} />
    </label>
  );
}
function StatCard({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="rounded-2xl bg-slate-800/80 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
      <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
      <div className={`text-lg font-bold leading-tight ${accent ?? "text-slate-100"}`}>{value}</div>
    </div>
  );
}
function TogglePill({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700">
      <Switch checked={checked} onChange={onChange} label={label} />
      {label}
    </label>
  );
}
const CARD = KIT_CARD;

/* ---------------- テキスト比較 ---------------- */
type DiffKind = "same" | "change" | "add" | "del";
interface DiffRow { kind: DiffKind; aText?: string; bText?: string; aNo?: number; bNo?: number }
type Seg = { text: string; changed: boolean };

function normLine(s: string, ignoreWs: boolean, ignoreCase: boolean): string {
  let v = s;
  if (ignoreWs) v = v.replace(/\s+/g, " ").trim();
  if (ignoreCase) v = v.toLowerCase();
  return v;
}

function buildDiffRows(a: string, b: string, ignoreWs: boolean, ignoreCase: boolean, ignoreBlank = false): { rows: DiffRow[]; sameLines: number } {
  // 二巡目B01（2026-12-09）: 空行を無視する場合は、元の行番号を保持したまま空行を取り除いてから比較する
  const laRaw = a.split("\n"), lbRaw = b.split("\n");
  const idxA = laRaw.map((_, i) => i).filter((i) => !ignoreBlank || laRaw[i].trim() !== "");
  const idxB = lbRaw.map((_, j) => j).filter((j) => !ignoreBlank || lbRaw[j].trim() !== "");
  const la = idxA.map((i) => laRaw[i]), lb = idxB.map((j) => lbRaw[j]);
  const na = la.map((s) => normLine(s, ignoreWs, ignoreCase));
  const nb = lb.map((s) => normLine(s, ignoreWs, ignoreCase));
  type Op = { type: "same" | "del" | "add"; i?: number; j?: number };
  const ops: Op[] = [];
  if (na.length * nb.length <= 60000) {
    const n = na.length, m = nb.length;
    const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = na[i] === nb[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (na[i] === nb[j]) { ops.push({ type: "same", i, j }); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ type: "del", i }); i++; }
      else { ops.push({ type: "add", j }); j++; }
    }
    while (i < n) { ops.push({ type: "del", i }); i++; }
    while (j < m) { ops.push({ type: "add", j }); j++; }
  } else {
    const max = Math.max(na.length, nb.length);
    for (let k = 0; k < max; k++) {
      if (k < na.length && k < nb.length) {
        if (na[k] === nb[k]) ops.push({ type: "same", i: k, j: k });
        else { ops.push({ type: "del", i: k }); ops.push({ type: "add", j: k }); }
      } else if (k < na.length) ops.push({ type: "del", i: k });
      else ops.push({ type: "add", j: k });
    }
  }
  const rows: DiffRow[] = [];
  let sameLines = 0, p = 0;
  while (p < ops.length) {
    const op = ops[p];
    if (op.type === "same") {
      rows.push({ kind: "same", aText: la[op.i ?? 0], bText: lb[op.j ?? 0], aNo: (idxA[op.i ?? 0] ?? op.i ?? 0) + 1, bNo: (idxB[op.j ?? 0] ?? op.j ?? 0) + 1 });
      sameLines++; p++; continue;
    }
    const run: Op[] = [];
    while (p < ops.length && ops[p].type !== "same") { run.push(ops[p]); p++; }
    const dels = run.filter((o) => o.type === "del"), adds = run.filter((o) => o.type === "add");
    const pairs = Math.min(dels.length, adds.length);
    for (let k = 0; k < pairs; k++) rows.push({ kind: "change", aText: la[dels[k].i ?? 0], bText: lb[adds[k].j ?? 0], aNo: (idxA[dels[k].i ?? 0] ?? dels[k].i ?? 0) + 1, bNo: (idxB[adds[k].j ?? 0] ?? adds[k].j ?? 0) + 1 });
    for (let k = pairs; k < dels.length; k++) rows.push({ kind: "del", aText: la[dels[k].i ?? 0], aNo: (idxA[dels[k].i ?? 0] ?? dels[k].i ?? 0) + 1 });
    for (let k = pairs; k < adds.length; k++) rows.push({ kind: "add", bText: lb[adds[k].j ?? 0], bNo: (idxB[adds[k].j ?? 0] ?? adds[k].j ?? 0) + 1 });
  }
  return { rows, sameLines };
}

function tokenizeForDiff(s: string, mode: "char" | "word"): string[] {
  if (mode === "char") return [...s];
  return s.match(/\s+|[^\s]+/g) ?? [];
}

function segDiff(aToks: string[], bToks: string[]): { aSegs: Seg[]; bSegs: Seg[] } {
  const push = (arr: Seg[], text: string, changed: boolean) => {
    const last = arr[arr.length - 1];
    if (last && last.changed === changed) last.text += text; else arr.push({ text, changed });
  };
  if (aToks.length * bToks.length > 90000) {
    return { aSegs: [{ text: aToks.join(""), changed: true }], bSegs: [{ text: bToks.join(""), changed: true }] };
  }
  const n = aToks.length, m = bToks.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = aToks[i] === bToks[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const aSegs: Seg[] = [], bSegs: Seg[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (aToks[i] === bToks[j]) { push(aSegs, aToks[i], false); push(bSegs, bToks[j], false); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { push(aSegs, aToks[i], true); i++; }
    else { push(bSegs, bToks[j], true); j++; }
  }
  while (i < n) { push(aSegs, aToks[i], true); i++; }
  while (j < m) { push(bSegs, bToks[j], true); j++; }
  return { aSegs, bSegs };
}

export function DiffApp() {
  const [form, setForm] = useLocal("webos.diff.v1", { a: t("吾輩は猫である。\n名前はまだ無い。"), b: t("吾輩は猫である。\n名前はまだない。") });
  const [opts, setOpts] = useLocal("webos.diff.opts", { ignoreWs: false, ignoreCase: false, mode: "char" as "char" | "word", onlyDiff: false, ignoreBlank: false, showChange: true, showAdd: true, showDel: true });
  const [diffHistory, setDiffHistory] = useLocal<{ a: string; b: string; at: string }[]>("webos.diff.history.v1", []);
  const [msg, setMsg] = useState("");
  const [cur, setCur] = useState(-1);
  const { a, b } = form;
  const setA = (v: string) => setForm((p) => ({ ...p, a: v }));
  const setB = (v: string) => setForm((p) => ({ ...p, b: v }));
  const { rows, sameLines } = useMemo(() => buildDiffRows(a, b, opts.ignoreWs, opts.ignoreCase, opts.ignoreBlank ?? false), [a, b, opts.ignoreWs, opts.ignoreCase, opts.ignoreBlank]);
  const counts = useMemo(() => ({
    same: rows.filter((r) => r.kind === "same").length,
    changed: rows.filter((r) => r.kind === "change").length,
    added: rows.filter((r) => r.kind === "add").length,
    removed: rows.filter((r) => r.kind === "del").length,
  }), [rows]);
  const totalLines = a.split("\n").length + b.split("\n").length;
  const similarity = totalLines === 0 ? 100 : Math.round(((2 * sameLines) / totalLines) * 100);
  const diffText = useMemo(() => rows.map((r) => {
    if (r.kind === "same") return "  " + (r.aText ?? "");
    if (r.kind === "change") return "- " + (r.aText ?? "") + "\n+ " + (r.bText ?? "");
    if (r.kind === "del") return "- " + (r.aText ?? "");
    return "+ " + (r.bText ?? "");
  }).join("\n"), [rows]);
  /* サイクル3補充: 同じ行を除いた、差分行だけのテキスト（共有・報告用） */
  const diffOnlyText = useMemo(() => rows.filter((r) => r.kind !== "same").map((r) => {
    if (r.kind === "change") return "- " + (r.aText ?? "") + "\n+ " + (r.bText ?? "");
    if (r.kind === "del") return "- " + (r.aText ?? "");
    return "+ " + (r.bText ?? "");
  }).join("\n"), [rows]);
  const flash = (ok: boolean) => { setMsg(ok ? t("コピーしました") : t("コピーできませんでした")); setTimeout(() => setMsg(""), 2000); };
  const diffIdxs = rows.map((r, i) => (r.kind !== "same" ? i : -1)).filter((i) => i >= 0);
  const jump = (dir: 1 | -1) => {
    if (diffIdxs.length === 0) return;
    const pos = diffIdxs.indexOf(cur);
    const next = diffIdxs[(pos + dir + diffIdxs.length) % diffIdxs.length] ?? diffIdxs[0];
    setCur(next);
    document.getElementById("diffrow-" + next)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const kindBadge = (k: DiffKind) => k === "same"
    ? <span className="rounded-full bg-slate-700 px-2 py-0.5 text-[10px] text-slate-600 dark:text-slate-300">{t("同じ")}</span>
    : k === "change"
      ? <span className="rounded-full bg-amber-600/70 px-2 py-0.5 text-[10px] text-amber-50">{t("変更")}</span>
      : k === "add"
        ? <span className="rounded-full bg-emerald-600/70 px-2 py-0.5 text-[10px] text-emerald-50">{t("追加")}</span>
        : <span className="rounded-full bg-rose-600/70 px-2 py-0.5 text-[10px] text-rose-50">{t("削除")}</span>;
  const renderSide = (row: DiffRow, side: "a" | "b") => {
    const text = side === "a" ? row.aText : row.bText;
    if (text === undefined) return <span className="text-slate-600">{t("（なし）")}</span>;
    if (row.kind !== "change") return <span className="whitespace-pre-wrap break-all">{text}</span>;
    const other = side === "a" ? row.bText ?? "" : row.aText ?? "";
    const { aSegs, bSegs } = segDiff(tokenizeForDiff(side === "a" ? text : other, opts.mode), tokenizeForDiff(side === "a" ? other : text, opts.mode));
    const segs = side === "a" ? aSegs : bSegs;
    return (
      <span className="whitespace-pre-wrap break-all">
        {segs.map((s, i) => s.changed
          ? <mark key={i} className={side === "a" ? "rounded bg-rose-500/50 text-rose-50" : "rounded bg-emerald-500/50 text-emerald-50"}>{s.text}</mark>
          : <span key={i}>{s.text}</span>)}
      </span>
    );
  };
  const visible = rows.map((r, i) => ({ r, i })).filter(({ r }) => (!opts.onlyDiff || r.kind !== "same")
    && (r.kind !== "change" || (opts.showChange ?? true)) && (r.kind !== "add" || (opts.showAdd ?? true)) && (r.kind !== "del" || (opts.showDel ?? true)));
  return (
    <div className={ROOT}>
      <AppHeader title={t("テキスト比較（行単位）")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <StatCard label={t("類似度")} value={similarity + "%"} accent="text-sky-300" />
        <StatCard label={t("同じ行")} value={String(counts.same)} />
        <StatCard label={t("変更行")} value={String(counts.changed)} accent="text-amber-300" />
        <StatCard label={t("追加行")} value={String(counts.added)} accent="text-emerald-300" />
        <StatCard label={t("削除行")} value={String(counts.removed)} accent="text-rose-300" />
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
        <div className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-400" style={{ width: similarity + "%" }} />
      </div>
      <div className={`${CARD} flex flex-col gap-2`}>
        <div className="flex flex-wrap items-center gap-2">
          <TogglePill label={t("空白の差を無視する")} checked={opts.ignoreWs} onChange={(v) => setOpts((p) => ({ ...p, ignoreWs: v }))} />
          <TogglePill label={t("大文字小文字を無視する")} checked={opts.ignoreCase} onChange={(v) => setOpts((p) => ({ ...p, ignoreCase: v }))} />
          <TogglePill label={t("空行を無視する")} checked={opts.ignoreBlank ?? false} onChange={(v) => setOpts((p) => ({ ...p, ignoreBlank: v }))} />
          <TogglePill label={t("変更を表示")} checked={opts.showChange ?? true} onChange={(v) => setOpts((p) => ({ ...p, showChange: v }))} />
          <TogglePill label={t("追加を表示")} checked={opts.showAdd ?? true} onChange={(v) => setOpts((p) => ({ ...p, showAdd: v }))} />
          <TogglePill label={t("削除を表示")} checked={opts.showDel ?? true} onChange={(v) => setOpts((p) => ({ ...p, showDel: v }))} />
          <TogglePill label={t("差分行だけを表示")} checked={opts.onlyDiff} onChange={(v) => setOpts((p) => ({ ...p, onlyDiff: v }))} />
          <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("差分の粒度")}
            <select className={SEL} value={opts.mode} onChange={(e) => setOpts((p) => ({ ...p, mode: e.target.value as "char" | "word" }))}>
              <option value="char">{t("文字単位")}</option>
              <option value="word">{t("単語単位")}</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className={BTN2} onClick={() => setForm({ a: b, b: a })}>{t("左右を入れ替える")}</button>
          <button className={BTN2} onClick={() => setForm({ a: t("会議は月曜日の10時からです。\n場所は3階の会議室です。\n資料は事前に共有します。\n参加者は5名です。"), b: t("会議は火曜日の13時からです。\n場所は3階の会議室です。\n資料は事前に共有します。\n参加者は6名です。\nオンライン参加も可能です。") })}>{t("サンプルを読み込む")}</button>
          <button className={BTN2} onClick={() => jump(-1)} disabled={diffIdxs.length === 0}>{t("前の差分")}</button>
          <button className={BTN2} onClick={() => jump(1)} disabled={diffIdxs.length === 0}>{t("次の差分")}</button>
          <button className={BTN2} onClick={() => copyToClipboard(diffText).then(flash)}>{t("差分をコピー")}</button>
          <button className={BTN2} onClick={() => copyToClipboard(diffOnlyText).then(flash)} disabled={!diffOnlyText}>{t("差分行だけコピー")}</button>
          <button className={BTN2} onClick={() => downloadTextFile("diff.txt", diffText)}>{t("ダウンロード")}</button>
          <button className={BTN2} onClick={() => setDiffHistory((p) => [{ a, b, at: new Date().toLocaleString() }, ...p].slice(0, 20))}>{t("比較を履歴に保存")}</button>
          {msg && <span className="text-xs text-emerald-300">{msg}</span>}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {([["a", a, setA, t("元のテキスト")], ["b", b, setB, t("新しいテキスト")]] as const).map(([key, val, setter, label]) => (
          <div key={key} className="overflow-hidden rounded-2xl ring-1 ring-slate-300 dark:ring-slate-700">
            <div className="flex items-center justify-between gap-2 bg-slate-800 px-3 py-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{label}</span>
              <span className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500">{val.length} {t("文字")}</span>
                <FilePickBtn label={t("ファイルを開く")} onText={setter} />
              </span>
            </div>
            <textarea className={`${TA} rounded-none ring-0`} value={val} onChange={(e) => setter(e.target.value)} placeholder={label} />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        {visible.map(({ r, i }) => (
          <div key={i} id={"diffrow-" + i} className={`rounded-xl px-3 py-2 ring-1 ${cur === i ? "ring-2 ring-sky-400" : "ring-slate-300 dark:ring-slate-700/60"} ${r.kind === "same" ? "bg-slate-100 dark:bg-slate-800/40" : r.kind === "change" ? "bg-amber-100/70 dark:bg-amber-900/20" : r.kind === "add" ? "bg-emerald-100/70 dark:bg-emerald-900/20" : "bg-rose-100/70 dark:bg-rose-900/20"}`}>
            <div className="mb-1 flex items-center gap-2">
              {kindBadge(r.kind)}
              <span className="text-[11px] text-slate-500">{r.aNo ?? "–"} → {r.bNo ?? "–"}</span>
            </div>
            <div className="grid grid-cols-1 gap-2 font-mono text-xs sm:grid-cols-2">
              <div className="rounded-lg bg-slate-100 dark:bg-slate-900/50 px-2 py-1">{renderSide(r, "a")}</div>
              <div className="rounded-lg bg-slate-100 dark:bg-slate-900/50 px-2 py-1">{renderSide(r, "b")}</div>
            </div>
          </div>
        ))}
        {visible.length === 0 && <p className="text-sm text-slate-500">{t("差分はありません")}</p>}
      </div>
      {diffHistory.length > 0 && (
        <div className={`${CARD} flex flex-col gap-1`}>
          <div className={H}>{t("比較履歴")}</div>
          {diffHistory.map((hst, hi) => (
            <div key={hi} className="flex items-center gap-2 rounded-lg bg-slate-900/50 px-2 py-1 text-xs ring-1 ring-slate-700">
              <span className="shrink-0 font-mono text-slate-400">{hst.at}</span>
              <span className="min-w-0 flex-1 truncate">{hst.a.split("\n")[0]} → {hst.b.split("\n")[0]}</span>
              <button className={BTN2} onClick={() => setForm({ a: hst.a, b: hst.b })}>{t("復元")}</button>
              <button className="shrink-0 text-rose-400" aria-label={t("削除")} onClick={() => setDiffHistory((p) => p.filter((_, x) => x !== hi))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500">{t("入力は自動保存されます")}</p>
    </div>
  );
}

/* ---------------- 単語頻度 ---------------- */
const STOP_EN = ["the", "a", "an", "and", "or", "of", "to", "in", "is", "was", "were", "are", "be", "for", "on", "with", "as", "by", "at", "from", "it", "this", "that", "not", "was", "has", "had"];
const STOP_JA = ["は", "が", "を", "に", "の", "で", "と", "た", "です", "ます", "する", "ある", "いる", "こと", "もの", "これ", "それ", "から", "まで", "も", "へ", "や"];

function tokenizeFreq(text: string, mode: "word" | "bigram" | "trigram", unifyCase: boolean): string[] {
  const src = unifyCase ? text.toLowerCase() : text;
  const seqs = src.match(/[a-zA-Z0-9]+|[ぁ-んァ-ヶ一-龥]+/g) ?? [];
  if (mode === "word") return seqs;
  const n = mode === "bigram" ? 2 : 3;
  const out: string[] = [];
  for (const s of seqs) {
    const chars = [...s];
    for (let i = 0; i + n <= chars.length; i++) out.push(chars.slice(i, i + n).join(""));
  }
  return out;
}

export function WordFreqApp() {
  const [text, setText] = useLocal("webos.wordfreq.v1", "the quick brown fox jumps over the lazy dog. The dog was not amused.");
  const [opts, setOpts] = useLocal("webos.wordfreq.opts", {
    unifyCase: true, useStop: false, customStop: "", minLen: 1, excludeNum: false,
    topN: 30, sort: "freq" as "freq" | "alpha" | "len", mode: "word" as "word" | "bigram" | "trigram", search: "",
    minFreq: 1, view: "list" as "list" | "cloud",
  });
  const [copied, setCopied] = useState(false);
  /* サイクル3補充: 単語ごとのコピー（リスト／クラウドの単語クリック） */
  const [copiedWord, setCopiedWord] = useState("");
  const copyWord = async (w: string) => {
    if (await copyToClipboard(w)) { setCopiedWord(w); setTimeout(() => setCopiedWord(""), 1500); }
  };
  const [searchResult, setSearchResult] = useState("");
  const allTokens = useMemo(() => tokenizeFreq(text, opts.mode, opts.unifyCase), [text, opts.mode, opts.unifyCase]);
  const freq = useMemo(() => {
    const stop = new Set<string>(opts.useStop ? [...STOP_EN, ...STOP_JA] : []);
    for (const w of opts.customStop.split(/[\s,、]+/).filter(Boolean)) stop.add(opts.unifyCase ? w.toLowerCase() : w);
    const m = new Map<string, number>();
    for (const w of allTokens) {
      if (stop.has(w)) continue;
      if ([...w].length < opts.minLen) continue;
      if (opts.excludeNum && /^[0-9]+$/.test(w)) continue;
      m.set(w, (m.get(w) ?? 0) + 1);
    }
    const arr = [...m.entries()].filter(([, c]) => c >= Math.max(1, opts.minFreq || 1));
    if (opts.sort === "freq") arr.sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], "ja"));
    else if (opts.sort === "alpha") arr.sort((x, y) => x[0].localeCompare(y[0], "ja"));
    else arr.sort((x, y) => [...y[0]].length - [...x[0]].length || y[1] - x[1]);
    return arr;
  }, [allTokens, opts]);
  const totalWords = allTokens.length;
  const filteredTotal = freq.reduce((s, [, c]) => s + c, 0);
  const hapax = freq.filter(([, c]) => c === 1).length;
  const avgFreq = freq.length ? filteredTotal / freq.length : 0;
  const ttr = totalWords ? Math.round((freq.length / totalWords) * 100) : 0;
  const top10Cover = filteredTotal ? Math.round((freq.slice(0, 10).reduce((s, [, c]) => s + c, 0) / filteredTotal) * 100) : 0;
  const max = freq[0]?.[1] ?? 1;
  const shown = opts.topN === 0 ? freq : freq.slice(0, opts.topN);
  const lenDist = useMemo(() => {
    const map = new Map<number, { words: number; tokens: number }>();
    for (const [w, c] of freq) {
      const len = [...w].length;
      const cur = map.get(len) ?? { words: 0, tokens: 0 };
      cur.words += 1; cur.tokens += c;
      map.set(len, cur);
    }
    return [...map.entries()].sort((x, y) => x[0] - y[0]);
  }, [freq]);
  const lenDistMax = Math.max(1, ...lenDist.map(([, v]) => v.words));
  const csvText = freq.map(([w, c]) => `${w},${c}`).join("\n");
  const copyCsv = async () => {
    if (await copyToClipboard(csvText)) { setCopied(true); setTimeout(() => setCopied(false), 1500); }
  };
  const doSearch = () => {
    const q = opts.unifyCase ? opts.search.trim().toLowerCase() : opts.search.trim();
    if (!q) { setSearchResult(""); return; }
    const hit = freq.find(([w]) => w === q);
    setSearchResult(hit ? t("{word} は {count} 回出現します", { word: q, count: hit[1] }) : t("{word} は見つかりませんでした", { word: q }));
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("単語頻度カウンタ")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard label={t("総単語数")} value={String(totalWords)} />
        <StatCard label={t("異なり語数")} value={String(freq.length)} accent="text-violet-300" />
        <StatCard label={t("1回だけの語")} value={String(hapax)} />
        <StatCard label={t("平均出現回数")} value={avgFreq.toFixed(1)} />
        <StatCard label={t("語彙の豊富さ")} value={ttr + "%"} />
        <StatCard label={t("上位10語のカバー率")} value={top10Cover + "%"} />
      </div>
      <div className="overflow-hidden rounded-2xl ring-1 ring-slate-300 dark:ring-slate-700">
        <div className="flex flex-wrap items-center gap-2 bg-slate-800 px-3 py-1.5">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("集計するテキスト")}</span>
          <FilePickBtn label={t("ファイルを開く")} onText={setText} />
          <button className={BTN2} onClick={() => setText(t("猫は窓の外を見ていた。犬は庭で走っていた。猫も犬も、夕方には家の中で眠っていた。"))}>{t("サンプルを読み込む")}</button>
        </div>
        <textarea className={`${TA} rounded-none ring-0`} value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      <div className={`${CARD} flex flex-col gap-2`}>
        <div className="flex flex-wrap items-center gap-2">
          <TogglePill label={t("ストップワードを除外する")} checked={opts.useStop} onChange={(v) => setOpts((p) => ({ ...p, useStop: v }))} />
          <TogglePill label={t("大文字小文字を統一する")} checked={opts.unifyCase} onChange={(v) => setOpts((p) => ({ ...p, unifyCase: v }))} />
          <TogglePill label={t("数字だけの語を除外する")} checked={opts.excludeNum} onChange={(v) => setOpts((p) => ({ ...p, excludeNum: v }))} />
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("集計単位")}
            <select className={SEL} value={opts.mode} onChange={(e) => setOpts((p) => ({ ...p, mode: e.target.value as "word" | "bigram" | "trigram" }))}>
              <option value="word">{t("単語")}</option>
              <option value="bigram">{t("文字2-gram")}</option>
              <option value="trigram">{t("文字3-gram")}</option>
            </select>
          </label>
          <label className={LBL}>{t("並び替え")}
            <select className={SEL} value={opts.sort} onChange={(e) => setOpts((p) => ({ ...p, sort: e.target.value as "freq" | "alpha" | "len" }))}>
              <option value="freq">{t("頻度順")}</option>
              <option value="alpha">{t("五十音順")}</option>
              <option value="len">{t("長さ順")}</option>
            </select>
          </label>
          <label className={LBL}>{t("表示件数")}
            <select className={SEL} value={opts.topN} onChange={(e) => setOpts((p) => ({ ...p, topN: Number(e.target.value) }))}>
              <option value={10}>10</option>
              <option value={30}>30</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={0}>{t("全件")}</option>
            </select>
          </label>
          <label className={LBL}>{t("最小の文字数")}
            <input className={`${IN} w-20`} type="number" min={1} max={20} value={opts.minLen} onChange={(e) => setOpts((p) => ({ ...p, minLen: Math.max(1, Number(e.target.value) || 1) }))} />
          </label>
          <label className={LBL}>{t("最低出現回数")}
            <input className={`${IN} w-20`} type="number" min={1} max={999} value={opts.minFreq || 1} onChange={(e) => setOpts((p) => ({ ...p, minFreq: Math.max(1, Number(e.target.value) || 1) }))} />
          </label>
          <label className={LBL}>{t("表示形式")}
            <select className={SEL} value={opts.view || "list"} onChange={(e) => setOpts((p) => ({ ...p, view: e.target.value as "list" | "cloud" }))}>
              <option value="list">{t("リスト表示")}</option>
              <option value="cloud">{t("単語クラウド")}</option>
            </select>
          </label>
          <label className={`${LBL} flex-1`}>{t("除外語（カンマ区切りで追加）")}
            <input className={IN} value={opts.customStop} onChange={(e) => setOpts((p) => ({ ...p, customStop: e.target.value }))} placeholder="cat, dog" />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${IN} w-44`} value={opts.search} onChange={(e) => setOpts((p) => ({ ...p, search: e.target.value }))} placeholder={t("語を検索")} />
          <button className={BTN2} onClick={doSearch}>{t("出現回数を調べる")}</button>
          {searchResult && <span className="text-sm text-sky-300">{searchResult}</span>}
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("下の単語をクリックすると、その単語だけをコピーできます")}</span>
          <span className="flex-1" />
          <button className={BTN2} onClick={copyCsv} disabled={freq.length === 0}>{copied ? <I18nText jp={"コピーしました"} /> : t("結果をCSVでコピー")}</button>
          <button className={BTN2} onClick={() => downloadTextFile("wordfreq.csv", "word,count\n" + csvText)} disabled={freq.length === 0}>{t("CSVをダウンロード")}</button>
        </div>
      </div>
      {lenDist.length > 0 && (
        <div className={`${CARD} flex flex-col gap-1`}>
          <div className={H}>{t("単語の長さ分布")}</div>
          {lenDist.map(([len, v]) => (
            <div key={len} className="flex items-center gap-2 text-sm">
              <span className="w-16 shrink-0 text-xs text-slate-400">{len}{t("文字")}</span>
              <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-900">
                <div className="h-full rounded-full bg-gradient-to-r from-sky-500 to-violet-400" style={{ width: `${Math.max(3, (v.words / lenDistMax) * 100)}%` }} />
              </div>
              <span className="w-24 shrink-0 text-right text-xs text-slate-400">{v.words}{t("語")}／{v.tokens}{t("回")}</span>
            </div>
          ))}
        </div>
      )}
      {(opts.view || "list") === "cloud" ? (
        <div className={`${CARD} flex flex-wrap items-baseline gap-x-3 gap-y-1`}>
          {shown.map(([w, c]) => (
            <button key={w} className="font-medium text-violet-200 hover:text-sky-300" style={{ fontSize: `${12 + Math.round((c / max) * 22)}px` }} title={copiedWord === w ? t("コピーしました") : `${w}: ${c}（${t("クリックでコピー")}）`} onClick={() => copyWord(w)}>{w}{copiedWord === w ? " ✓" : ""}</button>
          ))}
          {freq.length === 0 && <p className="text-sm text-slate-500">{t("単語がまだありません。テキストを入力してください。")}</p>}
        </div>
      ) : (
      <div className={`${CARD} flex flex-col gap-1`}>
        {shown.map(([w, c], idx) => (
          <div key={w} className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm hover:bg-slate-700/40">
            <span className="w-8 text-right text-xs text-slate-500">{idx + 1}</span>
            <button className="w-32 truncate text-left font-medium hover:text-sky-300" title={t("クリックでコピー")} onClick={() => copyWord(w)}>{w}{copiedWord === w ? " ✓" : ""}</button>
            <div className="h-3.5 flex-1 overflow-hidden rounded-full bg-slate-900">
              <div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-400" style={{ width: `${Math.max(3, (c / max) * 100)}%` }} />
            </div>
            <span className="w-10 text-right font-mono">{c}</span>
            <span className="w-14 text-right text-xs text-slate-500 dark:text-slate-400">{filteredTotal ? ((c / filteredTotal) * 100).toFixed(1) : "0.0"}%</span>
          </div>
        ))}
        {freq.length === 0 && <p className="text-sm text-slate-500">{t("単語がまだありません。テキストを入力してください。")}</p>}
      </div>
      )}
      <p className="text-xs text-slate-500">{t("入力は自動保存されます")}</p>
    </div>
  );
}

/* ---------------- 正規表現テスター ---------------- */
function explainPattern(p: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < p.length) {
    const c = p[i], nx = p[i + 1] ?? "";
    if (c === "\\") {
      if (nx === "d") out.push(t("数字（0〜9）"));
      else if (nx === "D") out.push(t("数字以外"));
      else if (nx === "w") out.push(t("英数字とアンダースコア"));
      else if (nx === "W") out.push(t("英数字以外"));
      else if (nx === "s") out.push(t("空白文字"));
      else if (nx === "S") out.push(t("空白以外の文字"));
      else if (nx === "b") out.push(t("単語の境界"));
      else if (nx) out.push(t("「{ch}」そのもの", { ch: nx }));
      i += 2; continue;
    }
    if (c === ".") out.push(t("改行以外の任意の1文字"));
    else if (c === "^") out.push(t("行の先頭"));
    else if (c === "$") out.push(t("行の末尾"));
    else if (c === "*") out.push(t("直前の要素を0回以上繰り返す"));
    else if (c === "+") out.push(t("直前の要素を1回以上繰り返す"));
    else if (c === "?") out.push(t("直前の要素が0回か1回"));
    else if (c === "{") { const end = p.indexOf("}", i); out.push(t("回数を指定して繰り返す")); i = end >= 0 ? end : i; }
    else if (c === "[") { out.push(p[i + 1] === "^" ? t("角かっこ内以外の1文字") : t("角かっこ内のいずれか1文字")); const end = p.indexOf("]", i); i = end >= 0 ? end : i; }
    else if (c === "(") out.push(p.startsWith("(?:", i) ? t("非キャプチャグループ") : t("キャプチャグループ"));
    else if (c === "|") out.push(t("または（選択）"));
    i++;
  }
  return out;
}

export function RegexApp() {
  const [form, setForm] = useLocal("webos.regex.v1", { pattern: "\\d+", flags: "g", text: t("注文番号は 12345、金額は 9800 円です。電話 090-1234-5678"), replacement: "[$&]" });
  const [history, setHistory] = useLocal<{ p: string; f: string; t: string }[]>("webos.regex.history", []);
  const [cases, setCases] = useLocal("webos.regex.cases", "");
  const [favorites, setFavorites] = useLocal<{ name: string; p: string; f: string }[]>("webos.regex.favorites.v1", []);
  const [favName, setFavName] = useState("");
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const { pattern, flags, text, replacement } = form;
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((p) => ({ ...p, [k]: e.target.value }));
  const [copied, setCopied] = useState(false);
  const [copiedList, setCopiedList] = useState(false);
  const [literal, setLiteral] = useState("");
  const res = useMemo(() => {
    try {
      if (!pattern) return { matches: [] as { full: string; idx: number; groups: (string | undefined)[]; named: Record<string, string | undefined>; range?: [number, number] }[], replaced: text, err: "" };
      const re = new RegExp(pattern, flags.includes("g") ? flags : flags + "g");
      const matches = [...text.matchAll(re)].map((m) => ({ full: m[0], idx: m.index ?? 0, groups: m.slice(1) as (string | undefined)[], named: (m.groups ?? {}) as Record<string, string | undefined>, range: (m as RegExpMatchArray & { indices?: [number, number][] }).indices?.[0] }));
      const replaced = text.replace(re, replacement);
      return { matches, replaced, err: "" };
    } catch (e) {
      return { matches: [], replaced: "", err: e instanceof Error ? e.message : t("エラー") };
    }
  }, [pattern, flags, text, replacement]);
  const coverage = text.length ? Math.round((res.matches.reduce((s, m) => s + m.full.length, 0) / text.length) * 100) : 0;
  const explain = useMemo(() => (pattern && !res.err ? explainPattern(pattern) : []), [pattern, res.err]);
  const caseResults = useMemo(() => {
    if (res.err || !pattern) return [];
    return cases.split("\n").filter((l) => l.trim() !== "").map((line) => {
      try {
        const re = new RegExp(pattern, flags.replace("g", ""));
        const m = line.match(re);
        return { line, hit: !!m, part: m?.[0] ?? "" };
      } catch { return { line, hit: false, part: "" }; }
    });
  }, [cases, pattern, flags, res.err]);
  const matchListText = res.matches.map((m, i) => `${i + 1}\t${m.idx}\t${m.full}`).join("\n");
  const snippet = "const re = /" + pattern.replace(/\//g, "\\/") + "/" + flags + ";\n" + "const matches = [...text.matchAll(re)];";
  const copySnippet = async () => { if (await copyToClipboard(snippet)) { setCopiedSnippet(true); setTimeout(() => setCopiedSnippet(false), 1500); } };
  const saveFavorite = () => { const name = favName.trim() || pattern; if (!pattern) return; setFavorites((prev) => [{ name, p: pattern, f: flags }, ...prev.filter((x) => !(x.p === pattern && x.f === flags))].slice(0, 20)); setFavName(""); };
  const copyReplaced = async () => {
    if (await copyToClipboard(res.replaced)) { setCopied(true); setTimeout(() => setCopied(false), 1500); }
  };
  const copyList = async () => {
    if (await copyToClipboard(matchListText)) { setCopiedList(true); setTimeout(() => setCopiedList(false), 1500); }
  };
  const toggleFlag = (f: string) => {
    const next = flags.includes(f) ? flags.replace(f, "") : flags + f;
    setForm((p) => ({ ...p, flags: next }));
  };
  const flagDesc = (f: string) => f === "g" ? t("全文を検索する（グローバル）") : f === "i" ? t("大文字小文字を区別しない") : f === "m" ? t("複数行モード（^と$が各行に効く）") : f === "s" ? t("ドットが改行にも一致する") : f === "y" ? t("スティッキー（位置を固定して検索）") : f === "d" ? t("マッチ位置（インデックス）を返す") : t("Unicodeモード");
  const saveHistory = () => {
    setHistory((prev) => [{ p: pattern, f: flags, t: text }, ...prev.filter((h) => !(h.p === pattern && h.t === text))].slice(0, 20));
  };
  const highlight = () => {
    if (res.err || res.matches.length === 0) return <span className="whitespace-pre-wrap break-all">{text}</span>;
    const parts: React.ReactNode[] = [];
    let last = 0;
    res.matches.forEach((m, i) => {
      if (m.idx < last) return;
      if (m.idx > last) parts.push(<span key={"t" + i}>{text.slice(last, m.idx)}</span>);
      parts.push(<mark key={"m" + i} className="rounded bg-amber-400 px-0.5 text-slate-900">{m.full === "" ? "​" : m.full}</mark>);
      last = m.idx + m.full.length;
    });
    if (last < text.length) parts.push(<span key="tail">{text.slice(last)}</span>);
    return <span className="whitespace-pre-wrap break-all">{parts}</span>;
  };
  const presets: { label: string; pattern: string }[] = [
    { label: t("メールアドレス"), pattern: "[\\w.+-]+@[\\w-]+\\.[\\w.]+" },
    { label: t("URL"), pattern: "https?://[\\w/:%#$&?()~.=+-]+" },
    { label: t("日付（YYYY/MM/DD）"), pattern: "\\d{4}/\\d{1,2}/\\d{1,2}" },
    { label: t("電話番号"), pattern: "0\\d{1,4}-\\d{1,4}-\\d{4}" },
    { label: t("郵便番号"), pattern: "\\d{3}-\\d{4}" },
    { label: t("IPv4アドレス"), pattern: "(\\d{1,3}\\.){3}\\d{1,3}" },
    { label: t("HTMLタグ"), pattern: "<[^>]+>" },
    { label: t("ひらがな"), pattern: "[ぁ-ん]+" },
    { label: t("カタカナ"), pattern: "[ァ-ヶ]+" },
    { label: t("英単語"), pattern: "[A-Za-z]+" },
  ];
  const sheet: [string, string][] = [
    ["\\d", t("数字（0〜9）")], ["\\D", t("数字以外")], ["\\w", t("英数字とアンダースコア")], ["\\s", t("空白文字")],
    [".", t("改行以外の任意の1文字")], ["^", t("行の先頭")], ["$", t("行の末尾")], ["*", t("直前の要素を0回以上繰り返す")],
    ["+", t("直前の要素を1回以上繰り返す")], ["?", t("直前の要素が0回か1回")], ["[...]", t("角かっこ内のいずれか1文字")],
    ["(...)", t("キャプチャグループ")], ["|", t("または（選択）")], ["\\b", t("単語の境界")], ["{n,m}", t("回数を指定して繰り返す")],
  ];
  return (
    <div className={ROOT}>
      <AppHeader title={t("正規表現テスター")} />
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-5">
        <div className="flex flex-col gap-3 lg:col-span-3">
          <div className={`${CARD} flex flex-col gap-2`}>
            <div className="flex gap-2 phone-stack">
              <input className={`${IN} flex-1 font-mono`} value={pattern} onChange={set("pattern")} placeholder={t("パターン")} />
              <input className={`${IN} w-20 font-mono`} value={flags} onChange={set("flags")} placeholder="flags" />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {["g", "i", "m", "s", "u", "y", "d"].map((f) => (
                <button key={f} onClick={() => toggleFlag(f)} title={flagDesc(f)} className={`rounded-full px-3 py-1 font-mono text-xs ring-1 ${flags.includes(f) ? "bg-sky-600 text-white ring-sky-400" : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 ring-slate-300 dark:ring-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700"}`}>{f}</button>
              ))}
              <span className="text-[11px] text-slate-500">{flags ? [...flags].filter((f) => "gimsuyd".includes(f)).map(flagDesc).join(" / ") : ""}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("よく使うパターン")}</span>
              {presets.map((pr) => (
                <button key={pr.label} className="rounded-full bg-white/10 px-2.5 py-1 text-xs text-slate-200 ring-1 ring-slate-600 hover:bg-white/20" onClick={() => setForm((p) => ({ ...p, pattern: pr.pattern }))}>{pr.label}</button>
              ))}
            </div>
            {res.err && <div className="rounded-xl bg-rose-900/40 px-3 py-2 text-sm text-rose-200 ring-1 ring-rose-700">{res.err}</div>}
            {explain.length > 0 && (
              <div className="rounded-xl bg-slate-100 dark:bg-slate-900/60 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
                <div className="mb-1 text-xs font-medium text-slate-600 dark:text-slate-300">{t("パターンの意味")}</div>
                <div className="flex flex-wrap gap-1">
                  {explain.map((d, i) => <span key={i} className="rounded-full bg-sky-900/50 px-2 py-0.5 text-[11px] text-sky-200">{d}</span>)}
                </div>
              </div>
            )}
          </div>
          <div className="overflow-hidden rounded-2xl ring-1 ring-slate-300 dark:ring-slate-700">
            <div className="flex flex-wrap items-center gap-2 bg-slate-800 px-3 py-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("テスト文字列")}</span>
              <FilePickBtn label={t("ファイルを開く")} onText={(v) => setForm((p) => ({ ...p, text: v }))} />
              <button className={BTN2} onClick={saveHistory}>{t("履歴に保存")}</button>
            </div>
            <textarea className={`${TA} rounded-none ring-0`} value={text} onChange={set("text")} />
          </div>
          {!res.err && (
            <div className={`${CARD} flex flex-col gap-2`}>
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("ハイライト表示")}</div>
              <div className="rounded-xl bg-slate-100 dark:bg-slate-900/70 p-3 font-mono text-sm leading-relaxed">{highlight()}</div>
            </div>
          )}
          {history.length > 0 && (
            <div className={`${CARD} flex flex-col gap-1.5`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("履歴")}</span>
                <button className="text-xs text-rose-300 hover:text-rose-200" onClick={() => setHistory([])}>{t("履歴を全て消す")}</button>
              </div>
              {history.map((h, i) => (
                <div key={i} className="flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
                  <button className="flex-1 truncate text-left font-mono text-xs text-sky-200" onClick={() => setForm((p) => ({ ...p, pattern: h.p, flags: h.f, text: h.t }))}>/{h.p}/{h.f}</button>
                  <button className="text-xs text-rose-300 hover:text-rose-200" onClick={() => setHistory((prev) => prev.filter((_, j) => j !== i))}>{t("削除")}</button>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-3 lg:col-span-2">
          <div className="grid grid-cols-3 gap-2">
            <StatCard label={t("マッチ件数")} value={String(res.matches.length)} accent="text-amber-300" />
            <StatCard label={t("カバー率")} value={coverage + "%"} />
            <StatCard label={t("最初の位置")} value={res.matches.length ? String(res.matches[0].idx) : "–"} />
          </div>
          {res.err ? null : (
            <div className={`${CARD} flex max-h-72 flex-col gap-1 overflow-auto`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("マッチ一覧")}</span>
                <span className="flex gap-1">
                  <button className={BTN2} onClick={copyList} disabled={res.matches.length === 0}>{copiedList ? <I18nText jp={"コピーしました"} /> : t("一覧をコピー")}</button>
                  <button className={BTN2} onClick={() => downloadTextFile("matches.txt", matchListText)} disabled={res.matches.length === 0}>{t("ダウンロード")}</button>
                </span>
              </div>
              {res.matches.slice(0, 50).map((m, i) => (
                <div key={i} className="rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 font-mono text-xs ring-1 ring-slate-300 dark:ring-slate-700/60">
                  <span className="text-slate-500">#{i + 1} @{m.idx}：</span><mark className="bg-amber-400 text-slate-900">{m.full}</mark>
                  {m.groups.length > 0 && <span className="text-slate-500 dark:text-slate-400">{t("（グループ：")}{m.groups.map((g, j) => `$${j + 1}=${g ?? ""}`).join("、")}）</span>}
                  {Object.keys(m.named).length > 0 && <span className="text-teal-300"> {Object.entries(m.named).map(([k, v]) => `${k}=${v ?? ""}`).join("、")}</span>}
                  {m.range && <span className="text-slate-500 dark:text-slate-400"> [{m.range[0]}–{m.range[1]}]</span>}
                </div>
              ))}
              {res.matches.length > 50 && <p className="text-[11px] text-slate-500">{t("先頭50行のみ表示しています")}</p>}
              {res.matches.length === 0 && <p className="text-sm text-slate-500">{t("マッチしませんでした")}</p>}
            </div>
          )}
          {!res.err && (
            <div className={`${CARD} flex flex-col gap-2`}>
              <label className={LBL}>{t("置換文字列（$& はマッチ全体、$1〜 はグループ）")}
                <input className={`${IN} font-mono`} value={replacement} onChange={set("replacement")} />
              </label>
              <textarea className={`${TA} min-h-20`} value={res.replaced} readOnly placeholder={t("置換結果")} />
              <div><button className={BTN2} onClick={copyReplaced}>{copied ? <I18nText jp={"コピーしました"} /> : t("置換結果をコピー")}</button></div>
            </div>
          )}
          <div className={`${CARD} flex flex-col gap-2`}>
            <label className={LBL}>{t("普通の文字列からパターンを作る")}
              <span className="flex gap-2">
                <input className={`${IN} flex-1 font-mono`} value={literal} onChange={(e) => setLiteral(e.target.value)} placeholder="https://example.com/a?b=1" />
                <button className={BTN2} onClick={() => setForm((p) => ({ ...p, pattern: literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") }))}>{t("パターンにセット")}</button>
              </span>
            </label>
          </div>
          <div className={`${CARD} flex flex-col gap-2`}>
            <label className={LBL}>{t("複数ケースの一括判定（1行に1ケース）")}
              <textarea className={`${TA} min-h-20`} value={cases} onChange={(e) => setCases(e.target.value)} placeholder={"090-1234-5678\n123-456"} />
            </label>
            {caseResults.length > 0 && (
              <div className="flex flex-col gap-1">
                {caseResults.map((c, i) => (
                  <div key={i} className={`flex items-center gap-2 rounded-lg px-2 py-1 font-mono text-xs ring-1 ${c.hit ? "bg-emerald-900/30 ring-emerald-700/50" : "bg-rose-900/30 ring-rose-700/50"}`}>
                    <span>{c.hit ? "○" : "×"}</span>
                    <span className="flex-1 truncate">{c.line}</span>
                    {c.hit && <span className="text-emerald-300">{c.part}</span>}
                  </div>
                ))}
                <div className="text-xs text-slate-500 dark:text-slate-400">{t("{hit} / {total} 件がマッチ", { hit: caseResults.filter((c) => c.hit).length, total: caseResults.length })}</div>
              </div>
            )}
          </div>
          <div className={`${CARD} flex flex-col gap-2`}>
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("コードスニペット（JavaScript）")}</div>
            <pre className="overflow-auto rounded-lg bg-slate-100 dark:bg-slate-900/60 p-2 font-mono text-[11px] ring-1 ring-slate-300 dark:ring-slate-700">{snippet}</pre>
            <div><button className={BTN2} onClick={copySnippet}>{copiedSnippet ? <I18nText jp={"コピーしました"} /> : t("スニペットをコピー")}</button></div>
          </div>
          <div className={`${CARD} flex flex-col gap-2`}>
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("パターンのお気に入り")}</div>
            <span className="flex gap-2">
              <input className={`${IN} flex-1`} value={favName} onChange={(e) => setFavName(e.target.value)} placeholder={t("お気に入りの名前")} />
              <button className={BTN2} onClick={saveFavorite} disabled={!pattern}>{t("お気に入りに保存")}</button>
            </span>
            {favorites.length === 0 && <p className="text-xs text-slate-500">{t("お気に入りはまだありません")}</p>}
            {favorites.map((fv, i) => (
              <div key={i} className="flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
                <button className="flex-1 truncate text-left text-xs text-sky-200" onClick={() => setForm((p) => ({ ...p, pattern: fv.p, flags: fv.f }))}><span className="font-semibold">{fv.name}</span> <span className="font-mono">/{fv.p}/{fv.f}</span></button>
                <button className="text-xs text-rose-300 hover:text-rose-200" onClick={() => setFavorites((prev) => prev.filter((_, j) => j !== i))}>{t("削除")}</button>
              </div>
            ))}
          </div>
          <div className={`${CARD} flex flex-col gap-1`}>
            <div className="mb-1 text-xs font-medium text-slate-600 dark:text-slate-300">{t("記法チートシート")}</div>
            <div className="grid grid-cols-1 gap-x-3 gap-y-1 sm:grid-cols-2">
              {sheet.map(([syn, desc]) => (
                <div key={syn} className="flex items-baseline gap-2 text-xs">
                  <span className="w-14 shrink-0 font-mono text-amber-300">{syn}</span>
                  <span className="text-slate-600 dark:text-slate-300">{desc}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <p className="text-xs text-slate-500">{t("入力は自動保存されます")}</p>
    </div>
  );
}

/* ---------------- URLエンコード ---------------- */
function badPercentPos(s: string): number {
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "%") {
      if (!/^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) return i;
      i += 2;
    }
  }
  return -1;
}
interface ParsedUrl { protocol: string; host: string; pathname: string; hash: string; params: [string, string][] }
function parseUrlLoose(s: string): ParsedUrl | null {
  try {
    const u = new URL(s);
    return { protocol: u.protocol, host: u.host, pathname: u.pathname, hash: u.hash, params: [...u.searchParams.entries()] as [string, string][] };
  } catch { return null; }
}

export function UrlCodecApp() {
  const [inp, setInp] = useState(t("https://example.com/検索?q=猫 カフェ"));
  const [out, setOut] = useState("");
  const [err, setErr] = useState("");
  const [opts, setOpts] = useLocal("webos.urlcodec.opts", { method: "component" as "component" | "uri", bulk: false });
  const [history, setHistory] = useLocal<{ inp: string; out: string; enc: boolean }[]>("webos.urlcodec.history", []);
  const [paramEdits, setParamEdits] = useState<[string, string][] | null>(null);
  const [copiedRef, setCopiedRef] = useState("");
  /* サイクル4第3ラウンド: クエリ文字列コピーのフィードバック */
  const [copiedQs, setCopiedQs] = useState(false);
  const parsed = useMemo(() => parseUrlLoose(inp.trim()), [inp]);
  const shownParams = paramEdits ?? parsed?.params ?? [];
  const isDouble = /%25[0-9A-Fa-f]{2}/.test(inp);
  const convertOne = (s: string, enc: boolean): string => opts.method === "component"
    ? (enc ? encodeURIComponent(s) : decodeURIComponent(s))
    : (enc ? encodeURI(s) : decodeURI(s));
  const run = (enc: boolean) => {
    if (!inp.trim()) { setErr(t("入力が空です")); setOut(""); return; }
    if (opts.bulk) {
      const lines = inp.split("\n");
      const results = lines.map((line) => {
        if (!line.trim()) return "";
        try { return convertOne(line, enc); } catch { return t("（変換エラー）"); }
      });
      setOut(results.join("\n"));
      setErr("");
      return;
    }
    try {
      const result = convertOne(inp, enc);
      setOut(result);
      setErr("");
      setHistory((prev) => [{ inp, out: result, enc }, ...prev.filter((h) => !(h.inp === inp && h.enc === enc))].slice(0, 20));
    } catch {
      if (!enc) {
        const pos = badPercentPos(inp);
        if (pos >= 0) { setErr(t("{pos}文字目の「%」の後が不正です", { pos: pos + 1 })); setOut(""); return; }
      }
      setErr(t("デコードできませんでした"));
      setOut("");
    }
  };
  const rebuildUrl = () => {
    if (!parsed) return;
    const base = parsed.protocol + "//" + parsed.host + parsed.pathname;
    const qs = shownParams.filter(([k]) => k !== "").map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v)).join("&");
    setInp(base + (qs ? "?" + qs : "") + parsed.hash);
    setParamEdits(null);
  };
  const sanitize = () => {
    const cleaned = inp.replace(/[\\/:*?"<>|]/g, "_").replace(/[\u0000-\u001f]/g, "").trim();
    setOut(cleaned);
    setErr("");
  };
  const needsEncoding = useMemo(() => {
    const seen = new Map<string, string>();
    for (const c of inp) { try { const enc = encodeURIComponent(c); if (enc !== c && !seen.has(c)) seen.set(c, enc); } catch { /* lone surrogate */ } }
    return [...seen.entries()].slice(0, 24);
  }, [inp]);
  const paramsJson = JSON.stringify(Object.fromEntries(shownParams.filter(([k]) => k !== "")), null, 2);
  const sortParams = () => setParamEdits([...shownParams].sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])));
  /* サイクル4第3ラウンド: 編集後のパラメータを、そのままURLに貼れるクエリ文字列としてコピー */
  const copyQueryString = async () => {
    const qs = shownParams.filter(([k]) => k !== "").map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v)).join("&");
    if (qs && await copyToClipboard(qs)) { setCopiedQs(true); setTimeout(() => setCopiedQs(false), 1500); }
  };
  const dedupeParams = () => { const seen = new Set<string>(); setParamEdits(shownParams.filter(([k, v]) => { const key = k + "=" + v; if (seen.has(key)) return false; seen.add(key); return true; })); };
  const refChars = useMemo(() => {
    const base = " !\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~";
    const extra = [...new Set([...inp].filter((c) => c.charCodeAt(0) > 127))].slice(0, 12).join("");
    return [...(base + extra)];
  }, [inp]);
  return (
    <div className={ROOT}>
      <AppHeader title={t("URLエンコード / デコード")} />
      <div className={`${CARD} flex flex-col gap-2`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("方式")}</span>
          {([["component", "encodeURIComponent", t("記号も含めてすべて変換")], ["uri", "encodeURI", t("URLの構造記号は変換しない")]] as const).map(([key, name, desc]) => (
            <button key={key} title={desc} onClick={() => setOpts((p) => ({ ...p, method: key }))} className={`rounded-full px-3 py-1.5 font-mono text-xs ring-1 ${opts.method === key ? "bg-sky-600 text-white ring-sky-400" : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 ring-slate-300 dark:ring-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700"}`}>{name}</button>
          ))}
          <TogglePill label={t("複数行を一括変換")} checked={opts.bulk} onChange={(v) => setOpts((p) => ({ ...p, bulk: v }))} />
          <button className={BTN2} onClick={() => { setInp(t("https://example.com/検索?q=猫 カフェ")); setParamEdits(null); }}>{t("サンプルを読み込む")}</button>
        </div>
        {isDouble && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-900/40 px-3 py-2 text-sm text-amber-200 ring-1 ring-amber-700">
            <span>{t("二重エンコードの疑いがあります")}</span>
            <button className={BTN2} onClick={() => { try { setInp(convertOne(inp, false)); setErr(""); } catch { setErr(t("デコードできませんでした")); } }}>{t("1回デコードしてほどく")}</button>
          </div>
        )}
      </div>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <textarea className={TA} value={inp} onChange={(e) => { setInp(e.target.value); setParamEdits(null); }} />
          <div className="flex flex-wrap gap-2 phone-wrap">
            <button className={BTN} onClick={() => run(true)}>{t("エンコード →")}</button>
            <button className={BTN} onClick={() => run(false)}>{t("デコード →")}</button>
            <button className={BTN2} onClick={sanitize}>{t("ファイル名として使える形にする")}</button>
            <button className={BTN2} onClick={() => downloadTextFile("url-result.txt", out)} disabled={!out}>{t("結果をダウンロード")}</button>
          </div>
          {err && <div className="rounded-xl bg-rose-900/40 px-3 py-2 text-sm text-rose-200 ring-1 ring-rose-700">{err}</div>}
          <textarea className={TA} value={out} readOnly placeholder={t("結果")} />
          <SwapCopyBar inp={inp} out={out} setInp={setInp} setOut={setOut} />
          {parsed && (
            <div className={`${CARD} flex flex-col gap-1 text-sm`}>
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("URLの構成要素")}</div>
              {([[t("プロトコル"), parsed.protocol], [t("ホスト"), parsed.host], [t("パス"), parsed.pathname], [t("ハッシュ"), parsed.hash || "—"]] as const).map(([label, v]) => (
                <div key={label} className="flex gap-2">
                  <span className="w-20 shrink-0 text-xs text-slate-500 dark:text-slate-400">{label}</span>
                  <span className="break-all font-mono text-xs">{v}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-3">
          {parsed && (
            <div className={`${CARD} flex flex-col gap-2`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("クエリパラメータ")}</span>
                <span className="flex gap-1">
                  <button className={BTN2} onClick={sortParams}>{t("名前順に並べ替え")}</button>
                  <button className={BTN2} onClick={dedupeParams}>{t("重複を削除")}</button>
                  <button className={BTN2} onClick={() => copyToClipboard(paramsJson)}>{t("パラメータをJSONでコピー")}</button>
                  <button className={BTN2} onClick={copyQueryString} disabled={shownParams.filter(([k]) => k !== "").length === 0}>{copiedQs ? <I18nText jp={"コピーしました"} /> : t("クエリ文字列でコピー")}</button>
                  <button className={BTN2} onClick={() => setParamEdits([...shownParams, ["", ""]])}>{t("行を追加")}</button>
                  <button className={BTN2} onClick={rebuildUrl}>{t("URLを再構築")}</button>
                </span>
              </div>
              {shownParams.length === 0 && <p className="text-xs text-slate-500">{t("パラメータはありません")}</p>}
              {shownParams.map(([k, v], i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <input className={`${IN} flex-1 font-mono`} value={k} placeholder={t("パラメータ名")} onChange={(e) => setParamEdits(shownParams.map((row, j) => (j === i ? [e.target.value, row[1]] : row)))} />
                  <span className="text-slate-500">=</span>
                  <input className={`${IN} flex-1 font-mono`} value={v} placeholder={t("値")} onChange={(e) => setParamEdits(shownParams.map((row, j) => (j === i ? [row[0], e.target.value] : row)))} />
                  <button className="px-1 text-xs text-rose-300 hover:text-rose-200" onClick={() => setParamEdits(shownParams.filter((_, j) => j !== i))}>{t("削除")}</button>
                </div>
              ))}
            </div>
          )}
          {needsEncoding.length > 0 && (
            <div className={`${CARD} flex flex-col gap-1.5`}>
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("入力中でエンコードが必要な文字")}</div>
              <div className="flex flex-wrap gap-1">
                {needsEncoding.map(([c, enc]) => <span key={c} className="rounded-full bg-amber-900/40 px-2 py-0.5 font-mono text-[11px] text-amber-200 ring-1 ring-amber-700/50">{c === " " ? "␣" : c} → {enc}</span>)}
              </div>
            </div>
          )}
          <div className={`${CARD} flex flex-col gap-1.5`}>
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("文字と%XXの対応表")}</div>
            <div className="grid grid-cols-4 gap-1 sm:grid-cols-6">
              {refChars.map((c) => {
                let enc = c;
                try { enc = encodeURIComponent(c); } catch { /* keep */ }
                return (
                  <button key={c} title={t("クリックでコピー")} onClick={() => copyToClipboard(enc).then((ok) => { if (ok) { setCopiedRef(enc); setTimeout(() => setCopiedRef(""), 1200); } })} className="flex flex-col items-center rounded-lg bg-slate-100 dark:bg-slate-900/60 px-1 py-1 ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">
                    <span className="font-mono text-sm">{c === " " ? "␣" : c}</span>
                    <span className="font-mono text-[10px] text-sky-300">{copiedRef === enc ? t("コピーしました") : enc}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className={`${CARD} flex flex-col gap-1.5`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("変換履歴")}</span>
              {history.length > 0 && <button className="text-xs text-rose-300 hover:text-rose-200" onClick={() => setHistory([])}>{t("履歴を全て消す")}</button>}
            </div>
            {history.length === 0 && <p className="text-xs text-slate-500">{t("履歴はまだありません")}</p>}
            {history.map((h, i) => (
              <div key={i} className="flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
                <span className={`rounded-full px-2 py-0.5 text-[10px] ${h.enc ? "bg-sky-900/60 text-sky-200" : "bg-emerald-900/60 text-emerald-200"}`}>{h.enc ? t("エンコード") : t("デコード")}</span>
                <button className="flex-1 truncate text-left font-mono text-xs text-slate-200" onClick={() => { setInp(h.inp); setOut(h.out); setParamEdits(null); }}>{h.out}</button>
                <button className="text-xs text-rose-300 hover:text-rose-200" onClick={() => setHistory((prev) => prev.filter((_, j) => j !== i))}>{t("削除")}</button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------- HTMLエンティティ ---------------- */
const ENT: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const NAMED_ENTITIES: Record<string, string> = {
  "&nbsp;": " ", "&copy;": "©", "&reg;": "®", "&trade;": "™", "&hellip;": "…",
  "&mdash;": "—", "&ndash;": "–", "&lsquo;": "‘", "&rsquo;": "’", "&ldquo;": "“", "&rdquo;": "”",
  "&laquo;": "«", "&raquo;": "»", "&times;": "×", "&divide;": "÷", "&plusmn;": "±",
  "&deg;": "°", "&yen;": "¥", "&pound;": "£", "&euro;": "€", "&cent;": "¢",
  "&sect;": "§", "&para;": "¶", "&middot;": "·", "&bull;": "•", "&dagger;": "†",
  "&permil;": "‰", "&prime;": "′", "&Prime;": "″", "&larr;": "←", "&uarr;": "↑",
  "&rarr;": "→", "&darr;": "↓", "&harr;": "↔", "&alpha;": "α", "&beta;": "β",
  "&pi;": "π", "&infin;": "∞", "&ne;": "≠", "&le;": "≤", "&ge;": "≥",
  "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&apos;": "'",
};
function codePointSafe(n: number): string {
  return Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "�";
}
function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h: string) => codePointSafe(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d: string) => codePointSafe(parseInt(d, 10)))
    .replace(/&[a-zA-Z][a-zA-Z0-9]+;/g, (m) => NAMED_ENTITIES[m] ?? m);
}
const ENT_TABLE: [string, string][] = Object.entries(NAMED_ENTITIES).map(([e, c]) => [c, e] as [string, string]);
/* 二巡目B02（2026-12-11）: 名前付きエンコード用の文字→名前マップ */
const CHAR_TO_NAMED: Record<string, string> = Object.fromEntries(Object.entries(NAMED_ENTITIES).map(([e, c]) => [c, e]));

export function HtmlEntityApp() {
  const [inp, setInp] = useState(t("<a href=\"x\">リンク & テキスト</a>"));
  const [out, setOut] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [opts, setOpts] = useLocal("webos.htmlentity.opts", { mode: "basic" as "basic" | "dec" | "hex" | "nonascii" | "named", amp: true, lt: true, gt: true, quot: true, apos: true });
  const [history, setHistory] = useLocal<{ inp: string; out: string }[]>("webos.htmlentity.history", []);
  const [entQuery, setEntQuery] = useState("");
  const found = useMemo(() => {
    const m = inp.match(/&(#\d+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);/g) ?? [];
    const counts = new Map<string, number>();
    m.forEach((e) => counts.set(e, (counts.get(e) ?? 0) + 1));
    return [...counts.entries()];
  }, [inp]);
  const foundTotal = found.reduce((s, [, c]) => s + c, 0);
  /* 二巡目B02: 対応表に無い名前付きエンティティ（デコードされないもの） */
  const unknownEnts = found.filter(([e]) => /^&[a-zA-Z][a-zA-Z0-9]+;$/.test(e) && !(e in NAMED_ENTITIES));
  const entTableShown = entQuery.trim() ? ENT_TABLE.filter(([ch, e]) => ch.includes(entQuery.trim()) || e.toLowerCase().includes(entQuery.trim().toLowerCase())) : ENT_TABLE;
  const doubleEscaped = /&amp;(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+);/.test(inp);
  const flash = (ok: boolean) => { setMsg(ok ? t("コピーしました") : t("コピーできませんでした")); setTimeout(() => setMsg(""), 2000); };
  const targets = () => {
    const s = new Set<string>();
    if (opts.amp) s.add("&");
    if (opts.lt) s.add("<");
    if (opts.gt) s.add(">");
    if (opts.quot) s.add('"');
    if (opts.apos) s.add("'");
    return s;
  };
  const encode = () => {
    if (!inp) { setNote(t("入力が空です")); return; }
    setNote("");
    const tg = targets();
    const result = [...inp].map((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      const nonAscii = code > 127;
      if (opts.mode === "basic") return tg.has(ch) ? ENT[ch] : ch;
      if (opts.mode === "named") {
        if (tg.has(ch)) return ENT[ch];
        if (CHAR_TO_NAMED[ch]) return CHAR_TO_NAMED[ch];
        return nonAscii ? `&#${code};` : ch;
      }
      if (opts.mode === "nonascii") {
        if (tg.has(ch)) return ENT[ch];
        return nonAscii ? `&#${code};` : ch;
      }
      if (tg.has(ch) || nonAscii) return opts.mode === "dec" ? `&#${code};` : `&#x${code.toString(16).toUpperCase()};`;
      return ch;
    }).join("");
    setOut(result);
    setHistory((prev) => [{ inp, out: result }, ...prev.filter((h) => h.inp !== inp)].slice(0, 10));
  };
  const decode = () => {
    if (!inp) { setNote(t("入力が空です")); return; }
    setNote("");
    const result = decodeEntities(inp);
    setOut(result);
    setHistory((prev) => [{ inp, out: result }, ...prev.filter((h) => h.inp !== inp)].slice(0, 10));
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("HTMLエンティティ変換")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard label={t("入力文字数")} value={String(inp.length)} />
        <StatCard label={t("出力文字数")} value={String(out.length)} accent="text-sky-300" />
        <StatCard label={t("検出したエンティティ")} value={String(foundTotal)} accent="text-violet-300" />
        <StatCard label={t("増えた文字数")} value={out ? String(out.length - inp.length) : "–"} />
      </div>
      <div className="overflow-hidden rounded-2xl ring-1 ring-slate-300 dark:ring-slate-700">
        <div className="flex flex-wrap items-center gap-2 bg-slate-800 px-3 py-1.5">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("入力テキスト")}</span>
          <FilePickBtn label={t("ファイルを開く")} onText={setInp} />
          <button className={BTN2} onClick={() => setInp(t("<p title=\"a & b\">価格は &copy; 2024 / 1,000&yen; です</p>"))}>{t("サンプルを読み込む")}</button>
        </div>
        <textarea className={`${TA} rounded-none ring-0`} value={inp} onChange={(e) => setInp(e.target.value)} />
      </div>
      {doubleEscaped && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-900/40 px-3 py-2 text-sm text-amber-200 ring-1 ring-amber-700">
          <span>{t("二重エスケープの疑いがあります")}</span>
          <button className={BTN2} onClick={() => setInp(inp.replace(/&amp;/g, "&"))}>{t("1回ほどく")}</button>
        </div>
      )}
      <div className={`${CARD} flex flex-col gap-2`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("エンコード方式")}</span>
          {([["basic", t("基本（名前付き）")], ["named", t("名前付き（対応表の文字）")], ["dec", t("数値参照（10進）")], ["hex", t("数値参照（16進）")], ["nonascii", t("非ASCIIだけ数値参照")]] as const).map(([key, label]) => (
            <button key={key} onClick={() => setOpts((p) => ({ ...p, mode: key }))} className={`rounded-full px-3 py-1.5 text-xs ring-1 ${opts.mode === key ? "bg-sky-600 text-white ring-sky-400" : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 ring-slate-300 dark:ring-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700"}`}>{label}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("エスケープする文字")}</span>
          <TogglePill label="& (&amp;)" checked={opts.amp} onChange={(v) => setOpts((p) => ({ ...p, amp: v }))} />
          <TogglePill label="< (&lt;)" checked={opts.lt} onChange={(v) => setOpts((p) => ({ ...p, lt: v }))} />
          <TogglePill label="> (&gt;)" checked={opts.gt} onChange={(v) => setOpts((p) => ({ ...p, gt: v }))} />
          <TogglePill label="&quot;" checked={opts.quot} onChange={(v) => setOpts((p) => ({ ...p, quot: v }))} />
          <TogglePill label="&#39;" checked={opts.apos} onChange={(v) => setOpts((p) => ({ ...p, apos: v }))} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN} onClick={encode}>{t("エスケープ →")}</button>
          <button className={BTN} onClick={decode}>{t("アンエスケープ →")}</button>
          <button className={BTN2} onClick={() => downloadTextFile("entity-result.txt", out)} disabled={!out}>{t("結果をダウンロード")}</button>
          {msg && <span className="text-xs text-emerald-300">{msg}</span>}
        </div>
        {note && <div className="text-sm text-rose-300">{note}</div>}
      </div>
      <textarea className={TA} value={out} readOnly placeholder={t("結果")} />
      <SwapCopyBar inp={inp} out={out} setInp={setInp} setOut={setOut} />
      {found.length > 0 && (
        <div className={`${CARD} flex flex-col gap-1.5`}>
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("入力に含まれるエンティティ")}</div>
          <div className="flex flex-wrap gap-1.5">
            {found.map(([e, c]) => (
              <button key={e} className="rounded-full bg-slate-900 px-2.5 py-1 font-mono text-xs text-sky-200 ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700" onClick={() => copyToClipboard(e).then(flash)} title={t("クリックでコピー")}>
                {e} <span className="text-slate-500">×{c}</span> <span className="text-slate-500 dark:text-slate-400">→ {decodeEntities(e)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {unknownEnts.length > 0 && (
        <div className="rounded-xl bg-rose-900/30 px-3 py-2 text-sm text-rose-200 ring-1 ring-rose-700">
          <div className="text-xs font-medium">{t("未知のエンティティがあります")}</div>
          <div className="mt-0.5 text-xs text-rose-200/80">{t("次のエンティティは対応表に無いため、デコードされずそのまま残ります")}</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {unknownEnts.map(([e, c]) => (
              <span key={e} className="rounded-full bg-slate-900 px-2.5 py-1 font-mono text-xs text-rose-200 ring-1 ring-rose-700">{e} <span className="text-slate-500">×{c}</span></span>
            ))}
          </div>
        </div>
      )}
      <div className={`${CARD} flex flex-col gap-1.5`}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("よく使うエンティティ一覧（クリックでコピー）")}</div>
          <input className={`${IN} w-40`} value={entQuery} onChange={(e) => setEntQuery(e.target.value)} placeholder={t("エンティティを検索（例：copy）")} />
          {entQuery.trim() && <span className="text-xs text-slate-400">{entTableShown.length}{t("件ヒット")}</span>}
        </div>
        <div className="grid grid-cols-3 gap-1 sm:grid-cols-5">
          {entTableShown.map(([ch, e]) => (
            <button key={e} className="flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 text-left ring-1 ring-slate-300 dark:ring-slate-700/60 hover:bg-slate-700" onClick={() => copyToClipboard(e).then(flash)}>
              <span className="text-sm">{ch}</span>
              <span className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">{e}</span>
            </button>
          ))}
        </div>
      </div>
      {history.length > 0 && (
        <div className={`${CARD} flex flex-col gap-1.5`}>
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("変換履歴")}</div>
          {history.map((h, i) => (
            <div key={i} className="flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
              <button className="flex-1 truncate text-left font-mono text-xs text-sky-200" onClick={() => { setInp(h.inp); setOut(h.out); }}>{h.inp}</button>
              <button className="text-xs text-rose-300 hover:text-rose-200" onClick={() => setHistory((prev) => prev.filter((_, j) => j !== i))}>{t("削除")}</button>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500">{t("入力は自動保存されます")}</p>
    </div>
  );
}

/* ---------------- CSV ⇔ JSON ---------------- */
function parseCsvRows(text: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQ = false;
  const s = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQ) {
      if (c === "\"") {
        if (s[i + 1] === "\"") { cell += "\""; i++; } else inQ = false;
      } else cell += c;
    } else if (c === "\"") inQ = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  row.push(cell);
  rows.push(row);
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}
function csvEscapeCell(cell: string, delim: string): string {
  return cell.includes(delim) || cell.includes("\"") || cell.includes("\n")
    ? "\"" + cell.replace(/"/g, "\"\"") + "\""
    : cell;
}
function detectDelim(text: string): string {
  const first = text.split("\n")[0] ?? "";
  let best = ",";
  let bestN = -1;
  for (const d of [",", "\t", ";"]) {
    const n = first.split(d).length - 1;
    if (n > bestN) { bestN = n; best = d; }
  }
  return best;
}
function flattenObj(o: unknown, prefix = "", out: Record<string, string> = {}): Record<string, string> {
  if (o !== null && typeof o === "object" && !Array.isArray(o)) {
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) flattenObj(v, prefix ? prefix + "." + k : k, out);
  } else if (Array.isArray(o)) {
    out[prefix] = JSON.stringify(o);
  } else {
    out[prefix] = o === null || o === undefined ? "" : String(o);
  }
  return out;
}
function convertCellValue(v: string): unknown {
  if (/^-?\d+$/.test(v)) return parseInt(v, 10);
  if (/^-?\d*\.\d+$/.test(v)) return parseFloat(v);
  if (v === "true") return true;
  if (v === "false") return false;
  return v;
}

export function CsvJsonApp() {
  const [inp, setInp] = useState(t("名前,年齢,都市\n太郎,12,久留米\n花子,11,福岡"));
  const [out, setOut] = useState("");
  const [err, setErr] = useState("");
  const [opts, setOpts] = useLocal("webos.csvjson.opts", { delim: "auto", hasHeader: true, typeConvert: false, indent: "2", format: "json" as "json" | "jsonl", dedupe: false, flatten: true });
  const [filterCol, setFilterCol] = useState("");
  const [filterText, setFilterText] = useState("");
  const [sortCol, setSortCol] = useState("");
  const [sortDesc, setSortDesc] = useState(false);
  const [colSel, setColSel] = useState<Record<string, boolean>>({});
  const [preview, setPreview] = useState<{ head: string[]; rows: string[][] } | null>(null);
  const [lastDir, setLastDir] = useState<"json" | "csv">("json");
  /* サイクル4第3ラウンド: プレビュー表のセルクリックコピーのフィードバック */
  const [copiedCell, setCopiedCell] = useState("");
  /* 二巡目B02（2026-12-11）: 行番号列・空セル埋め（既存 opts キーには触らない） */
  const [rowNum, setRowNum] = useState(false);
  const [fillVal, setFillVal] = useState("");
  const delimChar = opts.delim === "auto" ? detectDelim(inp) : opts.delim;
  const inputHeads = useMemo(() => {
    try {
      if (inp.trim().startsWith("[")) {
        const arr = JSON.parse(inp) as unknown[];
        if (Array.isArray(arr) && arr.length > 0) {
          const keys: string[] = [];
          for (const o of arr) for (const k of Object.keys(flattenObj(o))) if (!keys.includes(k)) keys.push(k);
          return keys;
        }
        return [];
      }
      const rows = parseCsvRows(inp, delimChar);
      if (rows.length === 0) return [];
      return opts.hasHeader ? rows[0] : rows[0].map((_c, i) => "col" + (i + 1));
    } catch { return []; }
  }, [inp, delimChar, opts.hasHeader]);
  const mismatch = useMemo(() => {
    if (inp.trim().startsWith("[")) return 0;
    const rows = parseCsvRows(inp, delimChar);
    if (rows.length < 2) return 0;
    const w = rows[0].length;
    return rows.filter((r) => r.length !== w).length;
  }, [inp, delimChar]);
  /* 二巡目B02: プレビュー表の数値列の集計（合計・平均・最大・最小） */
  const colStats = useMemo(() => {
    if (!preview) return [];
    return preview.head.map((h, j) => {
      const vals = preview.rows.map((r) => r[j]).filter((v) => v !== "" && Number.isFinite(Number(v))).map(Number);
      if (vals.length === 0) return null;
      const sum = vals.reduce((a, b) => a + b, 0);
      const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));
      return { col: h, count: vals.length, sum: fmt(sum), avg: fmt(sum / vals.length), max: fmt(Math.max(...vals)), min: fmt(Math.min(...vals)) };
    }).filter((s): s is NonNullable<typeof s> => s !== null);
  }, [preview]);
  const pipeline = (objs: Record<string, unknown>[], head: string[]): { objs: Record<string, unknown>[]; head: string[] } => {
    let data = objs;
    if (fillVal !== "") data = data.map((o) => Object.fromEntries(head.map((h) => [h, o[h] === "" || o[h] === null || o[h] === undefined ? fillVal : o[h]])));
    if (filterCol && filterText) data = data.filter((o) => String(o[filterCol] ?? "").includes(filterText));
    if (opts.dedupe) {
      const seen = new Set<string>();
      data = data.filter((o) => { const k = JSON.stringify(o); if (seen.has(k)) return false; seen.add(k); return true; });
    }
    if (sortCol) {
      data = [...data].sort((a, b) => {
        const va = a[sortCol], vb = b[sortCol];
        const na = typeof va === "number" ? va : Number(va), nb = typeof vb === "number" ? vb : Number(vb);
        const cmp = Number.isFinite(na) && Number.isFinite(nb) && String(va) !== "" && String(vb) !== "" ? na - nb : String(va ?? "").localeCompare(String(vb ?? ""), "ja");
        return sortDesc ? -cmp : cmp;
      });
    }
    const selHead = head.filter((h) => colSel[h] !== false);
    return { objs: data, head: selHead.length > 0 ? selHead : head };
  };
  const toJson = () => {
    if (!inp.trim()) { setErr(t("入力が空です")); return; }
    try {
      const rows = parseCsvRows(inp, delimChar);
      if (rows.length === 0) { setErr(t("変換に失敗しました")); return; }
      const head = opts.hasHeader ? rows[0] : rows[0].map((_c, i) => "col" + (i + 1));
      const body = opts.hasHeader ? rows.slice(1) : rows;
      const raw = body.map((row) => Object.fromEntries(head.map((h, i) => [h, opts.typeConvert ? convertCellValue(row[i] ?? "") : (row[i] ?? "")])));
      const { objs, head: selHead } = pipeline(raw, head);
      let picked = objs.map((o) => Object.fromEntries(selHead.map((h) => [h, o[h] ?? ""])));
      if (rowNum) picked = picked.map((o, i) => ({ "No.": i + 1, ...o }));
      const finalHead = rowNum ? ["No.", ...selHead] : selHead;
      setOut(opts.format === "jsonl" ? picked.map((o) => JSON.stringify(o)).join("\n") : JSON.stringify(picked, null, opts.indent === "0" ? 0 : Number(opts.indent)));
      setErr("");
      setLastDir("json");
      setPreview({ head: finalHead, rows: picked.map((o) => finalHead.map((h) => String(o[h] ?? ""))) });
    } catch { setErr(t("変換に失敗しました")); }
  };
  const toCsv = () => {
    if (!inp.trim()) { setErr(t("入力が空です")); return; }
    try {
      const arr = JSON.parse(inp) as unknown[];
      if (!Array.isArray(arr) || arr.length === 0) { setErr(t("JSONとして解釈できません")); return; }
      const flat = arr.map((o) => (o !== null && typeof o === "object" ? (opts.flatten ? flattenObj(o) : Object.fromEntries(Object.entries(o as Record<string, unknown>).map(([k, v]) => [k, v !== null && typeof v === "object" ? JSON.stringify(v) : String(v ?? "")]))) : { value: String(o ?? "") }));
      const head: string[] = [];
      for (const o of flat) for (const k of Object.keys(o)) if (!head.includes(k)) head.push(k);
      const raw: Record<string, unknown>[] = flat.map((o) => Object.fromEntries(head.map((h) => [h, o[h] ?? ""])));
      const { objs, head: selHead } = pipeline(raw, head);
      const d = delimChar;
      const finalHead = rowNum ? ["No.", ...selHead] : selHead;
      const numbered: Record<string, unknown>[] = rowNum ? objs.map((o, i) => ({ "No.": i + 1, ...o })) : objs;
      setOut([finalHead.join(d), ...numbered.map((o) => finalHead.map((h) => csvEscapeCell(String(o[h] ?? ""), d)).join(d))].join("\n"));
      setErr("");
      setLastDir("csv");
      setPreview({ head: finalHead, rows: numbered.map((o) => finalHead.map((h) => String(o[h] ?? ""))) });
    } catch { setErr(t("JSONとして解釈できません")); }
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("CSV ⇔ JSON 変換")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard label={t("入力文字数")} value={String(inp.length)} />
        <StatCard label={t("結果の行数")} value={preview ? String(preview.rows.length) : "–"} accent="text-sky-300" />
        <StatCard label={t("列数")} value={preview ? String(preview.head.length) : String(inputHeads.length)} accent="text-violet-300" />
        <StatCard label={t("列数が合わない行")} value={String(mismatch)} accent={mismatch > 0 ? "text-rose-300" : undefined} />
      </div>
      <div className="overflow-hidden rounded-2xl ring-1 ring-slate-300 dark:ring-slate-700">
        <div className="flex flex-wrap items-center gap-2 bg-slate-800 px-3 py-1.5">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("入力テキスト")}</span>
          <FilePickBtn label={t("ファイルを開く")} onText={setInp} />
          <button className={BTN2} onClick={() => setInp(t("名前,年齢,都市\n太郎,12,久留米\n花子,11,福岡"))}>{t("CSVサンプル")}</button>
          <button className={BTN2} onClick={() => setInp("[{\"name\":\"Taro\",\"age\":12,\"city\":\"Kurume\"},{\"name\":\"Hanako\",\"age\":11,\"city\":\"Fukuoka\"}]")}>{t("JSONサンプル")}</button>
        </div>
        <textarea className={`${TA} rounded-none ring-0`} value={inp} onChange={(e) => setInp(e.target.value)} />
      </div>
      <div className={`${CARD} flex flex-col gap-2`}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("区切り文字")}
            <select className={SEL} value={opts.delim} onChange={(e) => setOpts((p) => ({ ...p, delim: e.target.value }))}>
              <option value="auto">{t("自動判定")}</option>
              <option value=",">{t("カンマ")}</option>
              <option value={"\t"}>{t("タブ")}</option>
              <option value=";">{t("セミコロン")}</option>
            </select>
          </label>
          <label className={LBL}>{t("JSONの字下げ")}
            <select className={SEL} value={opts.indent} onChange={(e) => setOpts((p) => ({ ...p, indent: e.target.value }))}>
              <option value="2">2</option>
              <option value="4">4</option>
              <option value="0">{t("なし（1行）")}</option>
            </select>
          </label>
          <label className={LBL}>{t("JSONの形式")}
            <select className={SEL} value={opts.format} onChange={(e) => setOpts((p) => ({ ...p, format: e.target.value as "json" | "jsonl" }))}>
              <option value="json">{t("通常の配列")}</option>
              <option value="jsonl">{t("JSONL（1行に1件）")}</option>
            </select>
          </label>
          <label className={LBL}>{t("絞り込む列")}
            <select className={SEL} value={filterCol} onChange={(e) => setFilterCol(e.target.value)}>
              <option value="">{t("指定なし")}</option>
              {inputHeads.map((h) => <option key={h} value={h}>{h}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("含む文字")}
            <input className={`${IN} w-28`} value={filterText} onChange={(e) => setFilterText(e.target.value)} />
          </label>
          <label className={LBL}>{t("並び替える列")}
            <select className={SEL} value={sortCol} onChange={(e) => setSortCol(e.target.value)}>
              <option value="">{t("指定なし")}</option>
              {inputHeads.map((h) => <option key={h} value={h}>{h}</option>)}
            </select>
          </label>
          <button className={BTN2} onClick={() => setSortDesc((v) => !v)}>{sortDesc ? t("降順") : t("昇順")}</button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TogglePill label={t("1行目をヘッダーとして使う")} checked={opts.hasHeader} onChange={(v) => setOpts((p) => ({ ...p, hasHeader: v }))} />
          <TogglePill label={t("数値・真偽値を型変換する")} checked={opts.typeConvert} onChange={(v) => setOpts((p) => ({ ...p, typeConvert: v }))} />
          <TogglePill label={t("重複した行を取り除く")} checked={opts.dedupe} onChange={(v) => setOpts((p) => ({ ...p, dedupe: v }))} />
          <TogglePill label={t("入れ子のJSONを平らにする")} checked={opts.flatten} onChange={(v) => setOpts((p) => ({ ...p, flatten: v }))} />
          <TogglePill label={t("行番号の列を追加")} checked={rowNum} onChange={setRowNum} />
          <label className={LBL}>{t("空セルを埋める文字")}
            <input className={`${IN} w-24`} value={fillVal} onChange={(e) => setFillVal(e.target.value)} placeholder={t("空欄で無効")} />
          </label>
        </div>
        {inputHeads.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("出力する列")}</span>
            {inputHeads.map((h) => (
              <TogglePill key={h} label={h} checked={colSel[h] !== false} onChange={(v) => setColSel((p) => ({ ...p, [h]: v }))} />
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button className={BTN} onClick={toJson}>CSV → JSON</button>
          <button className={BTN} onClick={toCsv}>JSON → CSV</button>
          <button className={BTN2} onClick={() => downloadTextFile(lastDir === "json" ? "data.json" : "data.csv", out)} disabled={!out}>{t("結果をダウンロード")}</button>
        </div>
        {err && <div className="text-sm text-rose-300">{err}</div>}
        {mismatch > 0 && <div className="text-xs text-amber-300">{t("列数がヘッダーと合わない行があります")}</div>}
      </div>
      <textarea className={TA} value={out} readOnly placeholder={t("結果")} />
      <SwapCopyBar inp={inp} out={out} setInp={setInp} setOut={setOut} />
      {preview && preview.rows.length > 0 && (
        <div className={`${CARD} flex flex-col gap-1.5`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("プレビュー表")}</span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">{t("セルをクリックすると、そのセルの内容をコピーできます")}</span>
            {copiedCell && <span className="text-xs text-emerald-300">{t("コピーしました")}</span>}
          </div>
          <div className="overflow-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>{preview.head.map((h) => <th key={h} className="border border-slate-700 bg-slate-900 px-2 py-1 text-left font-medium text-sky-200">{h}</th>)}</tr>
              </thead>
              <tbody>
                {preview.rows.slice(0, 50).map((r, i) => (
                  <tr key={i}>{r.map((c, j) => <td key={j} title={t("クリックでコピー")} className="cursor-pointer border border-slate-700/60 px-2 py-1 hover:bg-slate-700/40" onClick={() => copyToClipboard(c).then((ok) => { if (ok) { setCopiedCell(i + ":" + j); setTimeout(() => setCopiedCell(""), 1500); } })}>{c}{copiedCell === i + ":" + j ? " ✓" : ""}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          {preview.rows.length > 50 && <div className="text-[11px] text-slate-500">{t("先頭50行のみ表示しています")}</div>}
          {colStats.length > 0 && (
            <div className="flex flex-col gap-1">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("列ごとの集計（数値の列のみ）")}</div>
              {colStats.map((s) => (
                <div key={s.col} className="flex flex-wrap gap-x-3 gap-y-0.5 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 font-mono text-[11px] ring-1 ring-slate-300 dark:ring-slate-700">
                  <span className="font-semibold text-sky-200">{s.col}</span>
                  <span>{t("合計")} {s.sum}</span>
                  <span>{t("平均")} {s.avg}</span>
                  <span>{t("最大")} {s.max}</span>
                  <span>{t("最小")} {s.min}</span>
                  <span className="text-slate-500">n={s.count}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <p className="text-xs text-slate-500">{t("入力は自動保存されます")}</p>
    </div>
  );
}

/* ---------------- 全角・半角 ---------------- */
const KANA_PAIRS: [string, string][] = [
  ["ｧ", "ァ"], ["ｱ", "ア"], ["ｨ", "ィ"], ["ｲ", "イ"], ["ｩ", "ゥ"], ["ｳ", "ウ"], ["ｪ", "ェ"], ["ｴ", "エ"], ["ｫ", "ォ"], ["ｵ", "オ"],
  ["ｶ", "カ"], ["ｷ", "キ"], ["ｸ", "ク"], ["ｹ", "ケ"], ["ｺ", "コ"], ["ｻ", "サ"], ["ｼ", "シ"], ["ｽ", "ス"], ["ｾ", "セ"], ["ｿ", "ソ"],
  ["ﾀ", "タ"], ["ﾁ", "チ"], ["ｯ", "ッ"], ["ﾂ", "ツ"], ["ﾃ", "テ"], ["ﾄ", "ト"], ["ﾅ", "ナ"], ["ﾆ", "ニ"], ["ﾇ", "ヌ"], ["ﾈ", "ネ"], ["ﾉ", "ノ"],
  ["ﾊ", "ハ"], ["ﾋ", "ヒ"], ["ﾌ", "フ"], ["ﾍ", "ヘ"], ["ﾎ", "ホ"], ["ﾏ", "マ"], ["ﾐ", "ミ"], ["ﾑ", "ム"], ["ﾒ", "メ"], ["ﾓ", "モ"],
  ["ｬ", "ャ"], ["ﾔ", "ヤ"], ["ｭ", "ュ"], ["ﾕ", "ユ"], ["ｮ", "ョ"], ["ﾖ", "ヨ"], ["ﾗ", "ラ"], ["ﾘ", "リ"], ["ﾙ", "ル"], ["ﾚ", "レ"], ["ﾛ", "ロ"],
  ["ﾜ", "ワ"], ["ｦ", "ヲ"], ["ﾝ", "ン"], ["ｰ", "ー"],
];
const HALF_TO_FULL_KANA = new Map<string, string>(KANA_PAIRS);
const FULL_TO_HALF_KANA = new Map<string, string>(KANA_PAIRS.map(([h, f]) => [f, h] as [string, string]));
const DAKU_MAP: Record<string, string> = { カ: "ガ", キ: "ギ", ク: "グ", ケ: "ゲ", コ: "ゴ", サ: "ザ", シ: "ジ", ス: "ズ", セ: "ゼ", ソ: "ゾ", タ: "ダ", チ: "ヂ", ツ: "ヅ", テ: "デ", ト: "ド", ハ: "バ", ヒ: "ビ", フ: "ブ", ヘ: "ベ", ホ: "ボ", ウ: "ヴ" };
const HANDAKU_MAP: Record<string, string> = { ハ: "パ", ヒ: "ピ", フ: "プ", ヘ: "ペ", ホ: "ポ" };
const DAKU_REV = new Map<string, string>(Object.entries(DAKU_MAP).map(([k, v]) => [v, k] as [string, string]));
const HANDAKU_REV = new Map<string, string>(Object.entries(HANDAKU_MAP).map(([k, v]) => [v, k] as [string, string]));
function halfKanaToFull(s: string): string {
  let out = "";
  const chars = [...s];
  for (let i = 0; i < chars.length; i++) {
    const f = HALF_TO_FULL_KANA.get(chars[i]);
    if (f) {
      const nx = chars[i + 1];
      if (nx === "ﾞ" && DAKU_MAP[f]) { out += DAKU_MAP[f]; i++; continue; }
      if (nx === "ﾟ" && HANDAKU_MAP[f]) { out += HANDAKU_MAP[f]; i++; continue; }
      out += f;
    } else if (chars[i] === "ﾞ") out += "゛";
    else if (chars[i] === "ﾟ") out += "゜";
    else out += chars[i];
  }
  return out;
}
function fullKanaToHalf(s: string): string {
  let out = "";
  for (const ch of s) {
    if (DAKU_REV.has(ch)) out += (FULL_TO_HALF_KANA.get(DAKU_REV.get(ch) ?? "") ?? ch) + "ﾞ";
    else if (HANDAKU_REV.has(ch)) out += (FULL_TO_HALF_KANA.get(HANDAKU_REV.get(ch) ?? "") ?? ch) + "ﾟ";
    else out += FULL_TO_HALF_KANA.get(ch) ?? ch;
  }
  return out;
}
interface ZenCats { alpha: boolean; digit: boolean; symbol: boolean; kana: boolean }
function convZenkaku(s: string, dir: "half" | "full", cats: ZenCats): string {
  let v = s;
  if (dir === "half") {
    if (cats.alpha) v = v.replace(/[Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
    if (cats.digit) v = v.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
    if (cats.symbol) v = v.replace(/[！-～]/g, (c) => (/[０-９Ａ-Ｚａ-ｚ]/.test(c) ? c : String.fromCharCode(c.charCodeAt(0) - 0xfee0))).replace(/　/g, " ");
    if (cats.kana) v = fullKanaToHalf(v);
  } else {
    if (cats.alpha) v = v.replace(/[A-Za-z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0));
    if (cats.digit) v = v.replace(/[0-9]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0));
    if (cats.symbol) v = v.replace(/[!-~]/g, (c) => (/[0-9A-Za-z]/.test(c) ? c : String.fromCharCode(c.charCodeAt(0) + 0xfee0))).replace(/ /g, "　");
    if (cats.kana) v = halfKanaToFull(v);
  }
  return v;
}
interface ZenPreset { id: number; name: string; cats: ZenCats; dir: "half" | "full" }

export function ZenkakuApp() {
  const [inp, setInp] = useState(t("Ｈｅｌｌｏ １２３ カタカナ"));
  const [out, setOut] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [catsRaw, setCatsRaw] = useLocal<ZenCats & { alnum?: boolean }>("webos.zenkaku.cats", { alpha: true, digit: true, symbol: true, kana: true });
  // 1.5: 英数字ひとまとめだった旧形式（alnum）の保存値を英字・数字へ引き継ぐ
  const cats: ZenCats = useMemo(() => ({
    alpha: catsRaw.alpha ?? catsRaw.alnum ?? true,
    digit: catsRaw.digit ?? catsRaw.alnum ?? true,
    symbol: catsRaw.symbol ?? true,
    kana: catsRaw.kana ?? true,
  }), [catsRaw]);
  const setCats = (up: ZenCats | ((p: ZenCats) => ZenCats)) => setCatsRaw(typeof up === "function" ? (up as (p: ZenCats) => ZenCats)(cats) : up);
  const [presets, setPresets] = useLocal<ZenPreset[]>("webos.zenkaku.presets", []);
  const [presetName, setPresetName] = useState("");
  const [lastDir, setLastDir] = useState<"half" | "full">("half");
  const [history, setHistory] = useLocal<{ inp: string; out: string }[]>("webos.zenkaku.history", []);
  const preview = useMemo(() => convZenkaku(inp, lastDir, cats), [inp, lastDir, cats]);
  const changedCount = useMemo(() => {
    const a = [...inp], b = [...preview];
    const n = Math.max(a.length, b.length);
    let c = 0;
    for (let i = 0; i < n; i++) if (a[i] !== b[i]) c++;
    return c;
  }, [inp, preview]);
  const classCounts = useMemo(() => {
    let full = 0, half = 0, kana = 0, other = 0;
    for (const ch of inp) {
      if (/[ァ-ヶ]/.test(ch)) kana++;
      else if (/[！-～　]/.test(ch)) full++;
      else if (/[!-~ ｧ-ﾝﾞﾟ]/.test(ch)) half++;
      else other++;
    }
    return { full, half, kana, other };
  }, [inp]);
  // 1.5: 変換後（プレビュー）の文字種別の内訳と UTF-8 バイト数の変化
  const outCounts = useMemo(() => {
    let full = 0, half = 0, kana = 0, other = 0;
    for (const ch of preview) {
      if (/[ァ-ヶ]/.test(ch)) kana++;
      else if (/[！-～　]/.test(ch)) full++;
      else if (/[!-~ ｧ-ﾝﾞﾟ]/.test(ch)) half++;
      else other++;
    }
    const enc = new TextEncoder();
    return { full, half, kana, other, bytesIn: enc.encode(inp).length, bytesOut: enc.encode(preview).length };
  }, [preview, inp]);
  const savePreset = () => {
    const name = presetName.trim(); if (!name) return;
    setPresets((p) => [...p.filter((x) => x.name !== name), { id: Date.now(), name, cats, dir: lastDir }].slice(0, 20));
    setPresetName("");
  };
  const apply = (result: string) => {
    if (!inp) { setNote(t("入力が空です")); return; }
    setNote("");
    setOut(result);
    setHistory((prev) => [{ inp, out: result }, ...prev.filter((h) => h.inp !== inp)].slice(0, 10));
  };
  const paste = async () => {
    try { const v = await navigator.clipboard.readText(); if (v) setInp(v); else setMsg(t("クリップボードが空です")); }
    catch { setMsg(t("貼り付けできませんでした")); }
    setTimeout(() => setMsg(""), 2000);
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("全角・半角変換")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard label={t("全角の英数・記号")} value={String(classCounts.full)} />
        <StatCard label={t("半角の英数・記号")} value={String(classCounts.half)} accent="text-sky-300" />
        <StatCard label={t("カタカナ")} value={String(classCounts.kana)} accent="text-violet-300" />
        <StatCard label={t("変わる文字")} value={String(changedCount)} accent="text-amber-300" />
      </div>
      <div className="overflow-hidden rounded-2xl ring-1 ring-slate-300 dark:ring-slate-700">
        <div className="flex flex-wrap items-center gap-2 bg-slate-800 px-3 py-1.5">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("入力テキスト")}</span>
          <FilePickBtn label={t("ファイルを開く")} onText={setInp} />
          <button className={BTN2} onClick={paste}>{t("貼り付け")}</button>
          <button className={BTN2} onClick={() => setInp(t("ＴＥＬ：０９０-１２３４ ｶﾞｷﾞｸﾞとパピプ、ＡＢＣ１２３！"))}>{t("サンプルを読み込む")}</button>
          {msg && <span className="text-xs text-amber-300">{msg}</span>}
        </div>
        <textarea className={`${TA} rounded-none ring-0`} value={inp} onChange={(e) => setInp(e.target.value)} />
      </div>
      <div className={`${CARD} flex flex-col gap-2`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("変換する対象")}</span>
          <TogglePill label={t("英字")} checked={cats.alpha} onChange={(v) => setCats((p) => ({ ...p, alpha: v }))} />
          <TogglePill label={t("数字")} checked={cats.digit} onChange={(v) => setCats((p) => ({ ...p, digit: v }))} />
          <TogglePill label={t("記号とスペース")} checked={cats.symbol} onChange={(v) => setCats((p) => ({ ...p, symbol: v }))} />
          <TogglePill label={t("カタカナ")} checked={cats.kana} onChange={(v) => setCats((p) => ({ ...p, kana: v }))} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("プレビューの向き")}</span>
          {([["half", t("半角にする")], ["full", t("全角にする")]] as const).map(([key, label]) => (
            <button key={key} onClick={() => setLastDir(key)} className={`rounded-full px-3 py-1.5 text-xs ring-1 ${lastDir === key ? "bg-sky-600 text-white ring-sky-400" : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 ring-slate-300 dark:ring-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700"}`}>{label}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("変換プリセット名")}<input className={`${IN} w-40`} value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder={t("例：住所の入力用")} /></label>
          <button className={BTN2} onClick={savePreset}>{t("対象と向きをプリセットに保存")}</button>
          {presets.map((p) => (
            <span key={p.id} className="flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-xs ring-1 ring-slate-600">
              <button onClick={() => { setCats(p.cats); setLastDir(p.dir); }}>{p.name}</button>
              <button className="text-rose-400" aria-label={t("削除")} onClick={() => setPresets((prev) => prev.filter((x) => x.id !== p.id))}><LucideGlyph name="x" size={13} /></button>
            </span>
          ))}
        </div>
        <div className="rounded-xl bg-slate-100 dark:bg-slate-900/70 p-3 text-sm leading-relaxed">
          <div className="mb-1 text-[11px] text-slate-500">{t("変換プレビュー（変わる文字を強調）")}</div>
          <span className="whitespace-pre-wrap break-all">
            {[...preview].map((ch, i) => (ch !== [...inp][i]
              ? <mark key={i} className="rounded bg-amber-400 px-0.5 text-slate-900">{ch}</mark>
              : <span key={i}>{ch}</span>))}
          </span>
          <div className="mt-2 text-[11px] text-slate-500">
            {t("変換後の内訳")}：{t("全角の英数・記号")} {outCounts.full}／{t("半角の英数・記号")} {outCounts.half}／{t("カタカナ")} {outCounts.kana}／{t("その他の文字")} {outCounts.other}　{t("バイト数（UTF-8）")}：{outCounts.bytesIn} → {outCounts.bytesOut}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN} onClick={() => { setLastDir("half"); apply(convZenkaku(inp, "half", cats)); }}>{t("半角にする →")}</button>
          <button className={BTN} onClick={() => { setLastDir("full"); apply(convZenkaku(inp, "full", cats)); }}>{t("全角にする →")}</button>
          <button className={BTN2} onClick={() => apply(inp.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)))}>{t("数字だけ半角に")}</button>
          <button className={BTN2} onClick={() => apply(inp.replace(/[0-9]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)))}>{t("数字だけ全角に")}</button>
          <button className={BTN2} onClick={() => apply(fullKanaToHalf(inp))}>{t("カタカナだけ半角に")}</button>
          <button className={BTN2} onClick={() => apply(halfKanaToFull(inp))}>{t("カタカナだけ全角に")}</button>
          <button className={BTN2} onClick={() => downloadTextFile("zenkaku-result.txt", out)} disabled={!out}>{t("結果をダウンロード")}</button>
        </div>
        {note && <div className="text-sm text-rose-300">{note}</div>}
      </div>
      <textarea className={TA} value={out} readOnly placeholder={t("結果")} />
      <SwapCopyBar inp={inp} out={out} setInp={setInp} setOut={setOut} />
      {history.length > 0 && (
        <div className={`${CARD} flex flex-col gap-1.5`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("変換履歴")}</span>
            <button className="text-xs text-rose-300 hover:text-rose-200" onClick={() => setHistory([])}>{t("履歴を全て消す")}</button>
          </div>
          {history.map((h, i) => (
            <div key={i} className="flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
              <button className="flex-1 truncate text-left font-mono text-xs text-sky-200" onClick={() => { setInp(h.inp); setOut(h.out); }}>{h.inp}</button>
              <button className="text-xs text-rose-300 hover:text-rose-200" onClick={() => setHistory((prev) => prev.filter((_, j) => j !== i))}>{t("削除")}</button>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500">{t("入力は自動保存されます")}</p>
    </div>
  );
}

/* ---------------- ひらがな・カタカナ ---------------- */
const R2K: Record<string, string> = {
  a: "あ", i: "い", u: "う", e: "え", o: "お",
  ka: "か", ki: "き", ku: "く", ke: "け", ko: "こ",
  ga: "が", gi: "ぎ", gu: "ぐ", ge: "げ", go: "ご",
  sa: "さ", shi: "し", su: "す", se: "せ", so: "そ", si: "し",
  za: "ざ", ji: "じ", zu: "ず", ze: "ぜ", zo: "ぞ", zi: "じ",
  ta: "た", chi: "ち", tsu: "つ", te: "て", to: "と", ti: "ち", tu: "つ",
  da: "だ", di: "ぢ", du: "づ", de: "で", do: "ど",
  na: "な", ni: "に", nu: "ぬ", ne: "ね", no: "の",
  ha: "は", hi: "ひ", fu: "ふ", he: "へ", ho: "ほ", hu: "ふ",
  ba: "ば", bi: "び", bu: "ぶ", be: "べ", bo: "ぼ",
  pa: "ぱ", pi: "ぴ", pu: "ぷ", pe: "ぺ", po: "ぽ",
  ma: "ま", mi: "み", mu: "む", me: "め", mo: "も",
  ya: "や", yu: "ゆ", yo: "よ",
  ra: "ら", ri: "り", ru: "る", re: "れ", ro: "ろ",
  wa: "わ", wi: "ゐ", we: "ゑ", wo: "を", nn: "ん", n: "ん",
  kya: "きゃ", kyu: "きゅ", kyo: "きょ", gya: "ぎゃ", gyu: "ぎゅ", gyo: "ぎょ",
  sha: "しゃ", shu: "しゅ", sho: "しょ", sya: "しゃ", syu: "しゅ", syo: "しょ",
  cha: "ちゃ", chu: "ちゅ", cho: "ちょ", tya: "ちゃ", tyu: "ちゅ", tyo: "ちょ", cya: "ちゃ", cyu: "ちゅ", cyo: "ちょ",
  ja: "じゃ", ju: "じゅ", jo: "じょ", jya: "じゃ", jyu: "じゅ", jyo: "じょ", zya: "じゃ", zyu: "じゅ", zyo: "じょ",
  nya: "にゃ", nyu: "にゅ", nyo: "にょ", hya: "ひゃ", hyu: "ひゅ", hyo: "ひょ",
  bya: "びゃ", byu: "びゅ", byo: "びょ", pya: "ぴゃ", pyu: "ぴゅ", pyo: "ぴょ",
  mya: "みゃ", myu: "みゅ", myo: "みょ", rya: "りゃ", ryu: "りゅ", ryo: "りょ",
  xa: "ぁ", xi: "ぃ", xu: "ぅ", xe: "ぇ", xo: "ぉ", xya: "ゃ", xyu: "ゅ", xyo: "ょ", xtu: "っ", xtsu: "っ",
  la: "ぁ", li: "ぃ", lu: "ぅ", le: "ぇ", lo: "ぉ", lya: "ゃ", lyu: "ゅ", lyo: "ょ", ltu: "っ",
  fa: "ふぁ", fi: "ふぃ", fe: "ふぇ", fo: "ふぉ",
  va: "ゔぁ", vi: "ゔぃ", vu: "ゔ", ve: "ゔぇ", vo: "ゔぉ",
};
function romajiToKana(input: string): string {
  const s = input.toLowerCase();
  let out = "";
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/[bcdfghjklmpqrstvwxyz]/.test(c) && c !== "n" && s[i + 1] === c) { out += "っ"; i++; continue; }
    let matched = "";
    for (const len of [3, 2, 1]) {
      const cand = s.slice(i, i + len);
      if (cand.length !== len || !R2K[cand]) continue;
      if (cand === "nn") {
        const after = s[i + 2];
        if (after && /[aiueoy]/.test(after)) { matched = "n"; break; }
      }
      if (cand === "n") {
        const nx = s[i + 1];
        if (nx && /[aiueoy]/.test(nx)) continue;
      }
      matched = cand;
      break;
    }
    if (matched) { out += R2K[matched]; i += matched.length; }
    else { out += c; i++; }
  }
  return out;
}
const K2R_SINGLE: Record<string, string> = {
  あ: "a", い: "i", う: "u", え: "e", お: "o", か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko",
  が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go", さ: "sa", し: "shi", す: "su", せ: "se", そ: "so",
  ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo", た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to",
  だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do", な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no",
  は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho", ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo",
  ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po", ま: "ma", み: "mi", む: "mu", め: "me", も: "mo",
  や: "ya", ゆ: "yu", よ: "yo", ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro",
  わ: "wa", ゐ: "wi", ゑ: "we", を: "wo", ん: "n", ゔ: "vu",
  ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o", ゃ: "ya", ゅ: "yu", ょ: "yo", ゎ: "wa",
};
const K2R_COMP: Record<string, string> = {
  きゃ: "kya", きゅ: "kyu", きょ: "kyo", ぎゃ: "gya", ぎゅ: "gyu", ぎょ: "gyo",
  しゃ: "sha", しゅ: "shu", しょ: "sho", じゃ: "ja", じゅ: "ju", じょ: "jo",
  ちゃ: "cha", ちゅ: "chu", ちょ: "cho", ぢゃ: "ja", ぢゅ: "ju", ぢょ: "jo",
  にゃ: "nya", にゅ: "nyu", にょ: "nyo", ひゃ: "hya", ひゅ: "hyu", ひょ: "hyo",
  びゃ: "bya", びゅ: "byu", びょ: "byo", ぴゃ: "pya", ぴゅ: "pyu", ぴょ: "pyo",
  みゃ: "mya", みゅ: "myu", みょ: "myo", りゃ: "rya", りゅ: "ryu", りょ: "ryo",
  ふぁ: "fa", ふぃ: "fi", ふぇ: "fe", ふぉ: "fo", ゔぁ: "va", ゔぃ: "vi", ゔぇ: "ve", ゔぉ: "vo",
};
const K2R_SINGLE_KUNREI: Record<string, string> = { ...K2R_SINGLE, し: "si", ち: "ti", つ: "tu", じ: "zi", ぢ: "zi", ふ: "hu" };
const K2R_COMP_KUNREI: Record<string, string> = {
  ...K2R_COMP,
  しゃ: "sya", しゅ: "syu", しょ: "syo", ちゃ: "tya", ちゅ: "tyu", ちょ: "tyo",
  じゃ: "zya", じゅ: "zyu", じょ: "zyo", ぢゃ: "zya", ぢゅ: "zyu", ぢょ: "zyo",
};
const MACRON: Record<string, string> = { a: "ā", i: "ī", u: "ū", e: "ē", o: "ō" };
type RomajiStyle = "hepburn" | "kunrei";
type ChoonStyle = "repeat" | "hyphen" | "macron";
function kanaToRomaji(input: string, style: RomajiStyle = "hepburn", choon: ChoonStyle = "repeat"): string {
  const SINGLE = style === "kunrei" ? K2R_SINGLE_KUNREI : K2R_SINGLE;
  const COMP = style === "kunrei" ? K2R_COMP_KUNREI : K2R_COMP;
  const s = halfKanaToFull(input).replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const chars = [...s];
  let out = "";
  let lastVowel = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === "っ") {
      const two = (chars[i + 1] ?? "") + (chars[i + 2] ?? "");
      const base = COMP[two] ?? SINGLE[chars[i + 1] ?? ""] ?? "";
      out += base && !/[aiueo]/.test(base[0]) ? base[0] : "t";
      continue;
    }
    if (ch === "ー") {
      if (choon === "hyphen") out += "-";
      else if (choon === "macron") out += lastVowel ? MACRON[lastVowel] : "-";
      else out += lastVowel || "-";
      continue;
    }
    const two = ch + (chars[i + 1] ?? "");
    if (COMP[two]) {
      out += COMP[two];
      const vs = COMP[two].match(/[aiueo]/g);
      if (vs) lastVowel = vs[vs.length - 1];
      i++;
      continue;
    }
    const r = SINGLE[ch];
    if (r) {
      out += r;
      const vs = r.match(/[aiueo]/g);
      if (vs) lastVowel = vs[vs.length - 1];
    } else out += ch;
  }
  return out;
}
const SMALL_TO_BIG: Record<string, string> = { ぁ: "あ", ぃ: "い", ぅ: "う", ぇ: "え", ぉ: "お", ゃ: "や", ゅ: "ゆ", ょ: "よ", っ: "つ", ゎ: "わ", ァ: "ア", ィ: "イ", ゥ: "ウ", ェ: "エ", ォ: "オ", ャ: "ヤ", ュ: "ユ", ョ: "ヨ", ッ: "ツ", ヮ: "ワ" };
const VOWEL_OF: Record<string, string> = {};
for (const [vowel, group] of [["あ", "あかさたなはまやらわがざだばぱ"], ["い", "いきしちにひみりゐぎじぢびぴ"], ["う", "うくすつぬふむゆるぐずづぶぷ"], ["え", "えけせてねへめれゑげぜでべぺ"], ["お", "おこそとのほもよろをごぞどぼぽ"]] as const) {
  for (const ch of group) VOWEL_OF[ch] = vowel;
}
const GOJUON = "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん";

export function KanaApp() {
  const [inp, setInp] = useState(t("カタカナとひらがな"));
  const [out, setOut] = useState("");
  const [note, setNote] = useState("");
  const [opts, setOpts] = useLocal("webos.kana.opts", { halfInput: true, smallBig: false, choonVowel: false, historical: false, romajiTarget: "hira" as "hira" | "kata", romajiStyle: "hepburn" as RomajiStyle, choonStyle: "repeat" as ChoonStyle });
  // 1.5: 旧形式の保存値には無い項目の既定値
  const romajiStyle: RomajiStyle = opts.romajiStyle ?? "hepburn";
  const choonStyle: ChoonStyle = opts.choonStyle ?? "repeat";
  const [chartKata, setChartKata] = useState(false);
  const [history, setHistory] = useLocal<{ inp: string; out: string }[]>("webos.kana.history", []);
  const counts = useMemo(() => {
    let hira = 0, kata = 0, half = 0, other = 0;
    for (const ch of inp) {
      if (/[ぁ-ゖ]/.test(ch)) hira++;
      else if (/[ァ-ヶ]/.test(ch)) kata++;
      else if (/[ｧ-ﾝﾞﾟ]/.test(ch)) half++;
      else other++;
    }
    return { hira, kata, half, other };
  }, [inp]);
  const apply = (result: string) => {
    if (!inp) { setNote(t("入力が空です")); return; }
    setNote("");
    setOut(result);
    setHistory((prev) => [{ inp, out: result }, ...prev.filter((h) => h.inp !== inp)].slice(0, 10));
  };
  const prep = (s: string) => (opts.halfInput ? halfKanaToFull(s) : s);
  const finish = (s: string) => {
    let v = s;
    if (opts.smallBig) v = [...v].map((c) => SMALL_TO_BIG[c] ?? c).join("");
    if (opts.historical) v = v.replace(/ゐ/g, "い").replace(/ゑ/g, "え").replace(/ヰ/g, "イ").replace(/ヱ/g, "エ");
    return v;
  };
  const toHira = (s: string) => {
    let v = prep(s).replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
    if (opts.choonVowel) v = v.replace(/([ぁ-ん])ー/g, (_m, k: string) => k + (VOWEL_OF[k] ?? "ー"));
    return finish(v);
  };
  const toKata = (s: string) => finish(prep(s).replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60)));
  const fromRomaji = () => {
    const hira = romajiToKana(inp);
    apply(opts.romajiTarget === "kata" ? hira.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60)) : hira);
  };
  const speak = () => {
    try {
      const u = new SpeechSynthesisUtterance(out || inp);
      u.lang = "ja-JP";
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch { /* speech unavailable */ }
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("あ ア ひらがな・カタカナ変換")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard label={t("ひらがな")} value={String(counts.hira)} />
        <StatCard label={t("カタカナ")} value={String(counts.kata)} accent="text-sky-300" />
        <StatCard label={t("半角カナ")} value={String(counts.half)} accent="text-violet-300" />
        <StatCard label={t("その他の文字")} value={String(counts.other)} />
      </div>
      <div className="overflow-hidden rounded-2xl ring-1 ring-slate-300 dark:ring-slate-700">
        <div className="flex flex-wrap items-center gap-2 bg-slate-800 px-3 py-1.5">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("入力テキスト")}</span>
          <FilePickBtn label={t("ファイルを開く")} onText={setInp} />
          <button className={BTN2} onClick={() => setInp(t("ケーキとｺｰﾋｰ、kyou ha ii tenki desu"))}>{t("サンプルを読み込む")}</button>
        </div>
        <textarea className={`${TA} rounded-none ring-0`} value={inp} onChange={(e) => setInp(e.target.value)} />
      </div>
      <div className={`${CARD} flex flex-col gap-2`}>
        <div className="flex flex-wrap items-center gap-2">
          <TogglePill label={t("半角カナも変換する")} checked={opts.halfInput} onChange={(v) => setOpts((p) => ({ ...p, halfInput: v }))} />
          <TogglePill label={t("小書き文字を大きくする")} checked={opts.smallBig} onChange={(v) => setOpts((p) => ({ ...p, smallBig: v }))} />
          <TogglePill label={t("「ー」を母音に変える")} checked={opts.choonVowel} onChange={(v) => setOpts((p) => ({ ...p, choonVowel: v }))} />
          <TogglePill label={t("歴史的仮名を現代仮名にする")} checked={opts.historical} onChange={(v) => setOpts((p) => ({ ...p, historical: v }))} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("ローマ字変換の出力")}</span>
          {([["hira", t("ひらがな")], ["kata", t("カタカナ")]] as const).map(([key, label]) => (
            <button key={key} onClick={() => setOpts((p) => ({ ...p, romajiTarget: key }))} className={`rounded-full px-3 py-1.5 text-xs ring-1 ${opts.romajiTarget === key ? "bg-sky-600 text-white ring-sky-400" : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 ring-slate-300 dark:ring-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700"}`}>{label}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("ローマ字の表記方式")}</span>
          {([["hepburn", t("ヘボン式")], ["kunrei", t("訓令式")]] as const).map(([key, label]) => (
            <button key={key} onClick={() => setOpts((p) => ({ ...p, romajiStyle: key }))} className={`rounded-full px-3 py-1.5 text-xs ring-1 ${romajiStyle === key ? "bg-sky-600 text-white ring-sky-400" : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 ring-slate-300 dark:ring-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700"}`}>{label}</button>
          ))}
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("長音（ー）の書き方")}</span>
          {([["repeat", t("母音を重ねる")], ["hyphen", t("ハイフンにする")], ["macron", t("マクロンを付ける")]] as const).map(([key, label]) => (
            <button key={key} onClick={() => setOpts((p) => ({ ...p, choonStyle: key }))} className={`rounded-full px-3 py-1.5 text-xs ring-1 ${choonStyle === key ? "bg-sky-600 text-white ring-sky-400" : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 ring-slate-300 dark:ring-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700"}`}>{label}</button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN} onClick={() => apply(toHira(inp))}>{t("ひらがなに →")}</button>
          <button className={BTN} onClick={() => apply(toKata(inp))}>{t("カタカナに →")}</button>
          <button className={BTN} onClick={fromRomaji}>{t("ローマ字 → かな")}</button>
          <button className={BTN} onClick={() => apply(kanaToRomaji(prep(inp), romajiStyle, choonStyle))}>{t("かな → ローマ字")}</button>
          <button className={BTN2} onClick={speak}>{<I18nText jp={"読み上げる"} />}</button>
          <button className={BTN2} onClick={() => downloadTextFile("kana-result.txt", out)} disabled={!out}>{t("結果をダウンロード")}</button>
        </div>
        {note && <div className="text-sm text-rose-300">{note}</div>}
      </div>
      <textarea className={TA} value={out} readOnly placeholder={t("結果")} />
      <SwapCopyBar inp={inp} out={out} setInp={setInp} setOut={setOut} />
      <div className={`${CARD} flex flex-col gap-1.5`}>
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("五十音表（クリックで入力に追加）")}</span>
          <button className={BTN2} onClick={() => setChartKata((v) => !v)}>{chartKata ? t("ひらがなで表示") : t("カタカナで表示")}</button>
        </div>
        <div className="flex flex-wrap gap-1">
          {[...GOJUON].map((ch) => {
            const disp = chartKata ? String.fromCharCode(ch.charCodeAt(0) + 0x60) : ch;
            return (
              <button key={ch} className="h-8 w-8 rounded-lg bg-slate-100 dark:bg-slate-900/60 text-sm ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-sky-700" onClick={() => setInp((p) => p + disp)}>{disp}</button>
            );
          })}
        </div>
      </div>
      {history.length > 0 && (
        <div className={`${CARD} flex flex-col gap-1.5`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("変換履歴")}</span>
            <button className={BTN2} onClick={() => {
              const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
              downloadTextFile("kana-history.csv", "input,output\n" + history.map((h) => `${esc(h.inp)},${esc(h.out)}`).join("\n"));
            }}>{t("履歴をCSVでダウンロード")}</button>
          </div>
          {history.map((h, i) => (
            <div key={i} className="flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
              <button className="flex-1 truncate text-left font-mono text-xs text-sky-200" onClick={() => { setInp(h.inp); setOut(h.out); }}>{h.inp}</button>
              <button className="text-xs text-rose-300 hover:text-rose-200" onClick={() => setHistory((prev) => prev.filter((_, j) => j !== i))}>{t("削除")}</button>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500">{t("入力は自動保存されます")}</p>
    </div>
  );
}

/* ---------------- モールス信号 ---------------- */
const MORSE: Record<string, string> = { A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....", I: "..", J: ".---", K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.", Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-", Y: "-.--", Z: "--..", "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-", "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.", " ": "/", ".": ".-.-.-", ",": "--..--", "?": "..--..", "!": "-.-.--", ":": "---...", "-": "-....-", "'": ".----.", '"': ".-..-.", "+": ".-.-.", "=": "-...-", "@": ".--.-." };
const MORSE_JA: Record<string, string> = {
  イ: ".-", ロ: ".-.-", ハ: "-...", ニ: "-.-.", ホ: "-..", ヘ: ".", ト: "..-..", チ: "..-.", リ: "--.", ヌ: "....",
  ル: "-.--.", ヲ: ".---", ワ: "-.-", カ: ".-..", ヨ: "--", タ: "-.", レ: "---", ソ: "---.", ツ: ".--.", ネ: "--.-",
  ナ: ".-.", ラ: "...", ム: "-", ウ: "..-", ヰ: ".-..-", ノ: "..--", オ: ".-...", ク: "...-", ヤ: ".--", マ: "-..-",
  ケ: "-.--", フ: "--..", コ: "----", エ: "-.---", テ: ".-.--", ア: "--.--", サ: "-.-.-", キ: "-.-..", ユ: "-..--", メ: "-...-", ミ: "..-.-", シ: "--.-.",
  ヱ: ".--..", ヒ: "--..-", モ: "-..-.", セ: ".---.", ス: "---.-", ン: ".-.-.", ゛: "..", ゜: "..--.", ー: ".--.-", " ": "/",
};
function combineDakuten(s: string): string {
  const chars = [...s];
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const nx = chars[i + 1];
    if (nx === "゛" && DAKU_MAP[chars[i]]) { out += DAKU_MAP[chars[i]]; i++; continue; }
    if (nx === "゜" && HANDAKU_MAP[chars[i]]) { out += HANDAKU_MAP[chars[i]]; i++; continue; }
    out += chars[i];
  }
  return out;
}
const MORSE_REV = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
const MORSE_JA_REV = Object.fromEntries(Object.entries(MORSE_JA).map(([k, v]) => [v, k]));
const QUIZ_WORDS_EN = ["SOS", "HELLO", "WORLD", "TOKYO", "MORSE", "CODE", "JAPAN", "RADIO", "SIGNAL", "LIGHT"];
const QUIZ_WORDS_JA = ["トウキョウ", "サクラ", "モールス", "ニホン", "ヤマ", "カワ", "ウミ", "ソラ"];

export function MorseApp() {
  const [inp, setInp] = useLocal("webos.morse.v1", "SOS HELLO");
  const [mode, setMode] = useLocal("webos.morse.mode", "en" as "en" | "ja");
  const [wpm, setWpm] = useLocal("webos.morse.wpm", 15);
  const [freq, setFreq] = useLocal("webos.morse.freq", 700);
  const [revInp, setRevInp] = useState("... --- ...");
  const [copied, setCopied] = useState(false);
  const [copiedDec, setCopiedDec] = useState(false);
  const [copiedHist, setCopiedHist] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [lamp, setLamp] = useState(false);
  const [history, setHistory] = useLocal<{ inp: string; code: string }[]>("webos.morse.history", []);
  const [quiz, setQuiz] = useState<{ word: string; code: string } | null>(null);
  const [quizAns, setQuizAns] = useState("");
  const [quizMsg, setQuizMsg] = useState("");
  const [score, setScore] = useState({ ok: 0, total: 0 });
  const timerRef = useRef<number | null>(null);
  const table = mode === "ja" ? MORSE_JA : MORSE;
  const revTable = mode === "ja" ? MORSE_JA_REV : MORSE_REV;
  const jaNormalize = (s: string): string => {
    let v = s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
    v = [...v].map((c) => SMALL_TO_BIG[c] ?? c).join("");
    v = [...v].map((c) => (DAKU_REV.has(c) ? (DAKU_REV.get(c) ?? c) + "゛" : HANDAKU_REV.has(c) ? (HANDAKU_REV.get(c) ?? c) + "゜" : c)).join("");
    return v;
  };
  const encodeText = (s: string): string => {
    const src = mode === "ja" ? jaNormalize(s) : s.toUpperCase();
    return [...src].map((c) => table[c] ?? "?").join(" ");
  };
  const code = useMemo(() => encodeText(inp), [inp, mode]);
  const decodedRaw = useMemo(() => code.split(" ").map((tk) => (tk === "/" ? " " : (revTable[tk] ?? "?"))).join(""), [code, mode]);
  const decoded = mode === "ja" ? combineDakuten(decodedRaw) : decodedRaw;
  const unknownChars = useMemo(() => {
    const src = mode === "ja" ? jaNormalize(inp) : inp.toUpperCase();
    return [...new Set([...src].filter((c) => !table[c]))];
  }, [inp, mode]);
  const revTokens = useMemo(() => revInp.trim().split(/\s+/).filter(Boolean), [revInp]);
  const revDecodedRaw = useMemo(() => revTokens.map((tk) => (tk === "/" ? " " : (revTable[tk] ?? "?"))).join(""), [revTokens, mode]);
  const revDecoded = mode === "ja" ? combineDakuten(revDecodedRaw) : revDecodedRaw;
  const unknownTokens = useMemo(() => [...new Set(revTokens.filter((tk) => tk !== "/" && !revTable[tk]))], [revTokens, mode]);
  const dots = (code.match(/\./g) ?? []).length;
  const dashes = (code.match(/-/g) ?? []).length;
  const estSec = useMemo(() => {
    const unit = 1.2 / wpm;
    let total = 0;
    for (const ch of code) {
      if (ch === ".") total += 2 * unit;
      else if (ch === "-") total += 4 * unit;
      else if (ch === " ") total += 2 * unit;
      else if (ch === "/") total += 6 * unit;
    }
    return total;
  }, [code, wpm]);
  const stopPlay = () => {
    if (timerRef.current !== null) { clearTimeout(timerRef.current); timerRef.current = null; }
    setPlaying(false);
    setLamp(false);
  };
  const play = (target?: string) => {
    stopPlay();
    const src = target ?? code;
    const unit = 1200 / wpm;
    const steps: { on: number; gap: number }[] = [];
    for (const ch of src) {
      if (ch === ".") steps.push({ on: unit, gap: unit });
      else if (ch === "-") steps.push({ on: 3 * unit, gap: unit });
      else if (ch === " ") steps.push({ on: 0, gap: 2 * unit });
      else if (ch === "/") steps.push({ on: 0, gap: 6 * unit });
    }
    if (steps.length === 0) return;
    setPlaying(true);
    let idx = 0;
    const step = () => {
      if (idx >= steps.length) { setPlaying(false); setLamp(false); timerRef.current = null; return; }
      const st = steps[idx++];
      if (st.on > 0) {
        setLamp(true);
        beep(freq, st.on / 1000, "sine", 0.2);
        timerRef.current = window.setTimeout(() => {
          setLamp(false);
          timerRef.current = window.setTimeout(step, st.gap);
        }, st.on);
      } else {
        timerRef.current = window.setTimeout(step, st.gap);
      }
    };
    step();
  };
  const copyCode = async () => {
    if (await copyToClipboard(code)) { setCopied(true); setTimeout(() => setCopied(false), 1500); }
  };
  const copyDecoded = async () => {
    if (await copyToClipboard(revDecoded)) { setCopiedDec(true); setTimeout(() => setCopiedDec(false), 1500); }
  };
  const saveHistory = () => {
    setHistory((prev) => [{ inp, code }, ...prev.filter((h) => h.inp !== inp)].slice(0, 10));
  };
  const newQuiz = () => {
    const words = mode === "ja" ? QUIZ_WORDS_JA : QUIZ_WORDS_EN;
    const word = words[Math.floor(Math.random() * words.length)];
    setQuiz({ word, code: encodeText(word) });
    setQuizAns("");
    setQuizMsg("");
  };
  const checkQuiz = () => {
    if (!quiz) return;
    const ok = quizAns.trim().toUpperCase() === quiz.word;
    setScore((p) => ({ ok: p.ok + (ok ? 1 : 0), total: p.total + 1 }));
    setQuizMsg(ok ? t("正解です！") : t("答えは {word} でした", { word: quiz.word }));
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("モールス信号変換")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard label={t("短点（トン）の数")} value={String(dots)} />
        <StatCard label={t("長点（ツー）の数")} value={String(dashes)} accent="text-sky-300" />
        <StatCard label={t("送信時間の目安")} value={estSec.toFixed(1) + t("秒")} accent="text-violet-300" />
        <StatCard label={t("復号確認")} value={decoded || "–"} />
      </div>
      <div className={`${CARD} flex flex-col gap-2`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("符号の種類")}</span>
          {([["en", t("欧文（英数字）")], ["ja", t("和文（カタカナ）")]] as const).map(([key, label]) => (
            <button key={key} onClick={() => setMode(key)} className={`rounded-full px-3 py-1.5 text-xs ring-1 ${mode === key ? "bg-sky-600 text-white ring-sky-400" : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 ring-slate-300 dark:ring-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700"}`}>{label}</button>
          ))}
          <FilePickBtn label={t("ファイルを開く")} onText={setInp} />
          <button className={BTN2} onClick={() => downloadTextFile("morse.txt", code)}>{t("符号をダウンロード")}</button>
          <button className={BTN2} onClick={saveHistory}>{t("履歴に保存")}</button>
        </div>
        <input className={`${IN} font-mono`} value={inp} onChange={(e) => setInp(mode === "en" ? e.target.value.toUpperCase() : e.target.value)} placeholder={mode === "ja" ? t("カタカナで入力") : t("英数字で入力")} />
        {unknownChars.length > 0 && (
          <div className="text-xs text-amber-300">{t("変換できない文字：")}{unknownChars.join(" ")}</div>
        )}
        <div className="flex items-center gap-3">
          <div className={`h-10 w-10 shrink-0 rounded-full ring-4 ${lamp ? "bg-amber-300 ring-amber-500/50" : "bg-slate-700 ring-slate-800"}`} />
          <div className="min-w-0 flex-1 rounded-xl bg-slate-900 p-3 font-mono text-lg tracking-widest phone-scroll-x">{code}</div>
        </div>
        <div>
          <div className="mb-1 text-[11px] text-slate-500 dark:text-slate-400">{t("信号タイムライン")}</div>
          <div className="flex h-3.5 w-full items-stretch gap-[2px] overflow-hidden rounded bg-slate-900/60 p-[2px]" aria-hidden="true">
            {[...code].map((ch, i) => {
              if (ch === ".") return <div key={i} className="rounded-sm bg-amber-400" style={{ flexGrow: 1, flexBasis: 0 }} />;
              if (ch === "-") return <div key={i} className="rounded-sm bg-amber-400" style={{ flexGrow: 3, flexBasis: 0 }} />;
              if (ch === " ") return <div key={i} style={{ flexGrow: 2, flexBasis: 0 }} />;
              if (ch === "/") return <div key={i} style={{ flexGrow: 5, flexBasis: 0 }} />;
              return null;
            })}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">{t("速度")}
            <input type="range" min={5} max={40} value={wpm} onChange={(e) => setWpm(Number(e.target.value))} className="accent-sky-500" />
            <span className="font-mono text-slate-200">{wpm} WPM</span>
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">{t("音程")}
            <input type="range" min={400} max={1000} step={50} value={freq} onChange={(e) => setFreq(Number(e.target.value))} className="accent-sky-500" />
            <span className="font-mono text-slate-200">{freq} Hz</span>
          </label>
          <button className={BTN} onClick={() => play()} disabled={playing}>{<I18nText jp={"音と光で再生"} />}</button>
          <button className={BTN2} onClick={stopPlay} disabled={!playing}>{t("停止")}</button>
          <button className={BTN2} onClick={copyCode}>{copied ? <I18nText jp={"コピーしました"} /> : t("符号をコピー")}</button>
        </div>
      </div>
      <div className={`${CARD} flex flex-col gap-2`}>
        <label className={LBL}>{t("モールス符号 → 文字（符号は空白区切り、単語の区切りは / ）")}
          <input className={`${IN} font-mono`} value={revInp} onChange={(e) => setRevInp(e.target.value)} placeholder="... --- ..." />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-lg">{revDecoded || "—"}</span>
          <button className={BTN2} onClick={() => play(revInp.trim())} disabled={playing || !revInp.trim()}>{<I18nText jp={"音と光で再生"} />}</button>
          <button className={BTN2} onClick={copyDecoded} disabled={!revDecoded}>{copiedDec ? <I18nText jp={"コピーしました"} /> : t("復号結果をコピー")}</button>
        </div>
        {unknownTokens.length > 0 && (
          <div className="text-xs text-amber-300">{t("不明な符号：")}{unknownTokens.join(" ")}</div>
        )}
      </div>
      <div className={`${CARD} flex flex-col gap-1.5`}>
        <div className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("符号表（クリックで入力に追加）")}</div>
        <div className="grid grid-cols-3 gap-1 sm:grid-cols-5">
          {Object.entries(table).filter(([k]) => k !== " ").map(([ch, cd]) => (
            <button key={ch} className="flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 text-left ring-1 ring-slate-300 dark:ring-slate-700/60 hover:bg-slate-700" onClick={() => setInp((p) => p + ch)}>
              <span className="font-medium">{ch}</span>
              <span className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">{cd}</span>
            </button>
          ))}
        </div>
      </div>
      <div className={`${CARD} flex flex-col gap-2`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("聞き取りクイズ")}</span>
          <button className={BTN2} onClick={newQuiz}>{t("問題を出す")}</button>
          {score.total > 0 && <span className="text-xs text-slate-500 dark:text-slate-400">{t("{ok} / {total} 問正解", { ok: score.ok, total: score.total })}</span>}
        </div>
        {quiz && (
          <div className="flex flex-col gap-2">
            <div className="rounded-xl bg-slate-100 dark:bg-slate-900/70 p-3 font-mono text-base tracking-widest">{quiz.code}</div>
            <div className="flex flex-wrap items-center gap-2">
              <input className={`${IN} w-44 font-mono`} value={quizAns} onChange={(e) => setQuizAns(e.target.value)} placeholder={t("答えを入力")} />
              <button className={BTN} onClick={() => play(quiz.code)} disabled={playing}>{<I18nText jp={"もう一度聞く"} />}</button>
              <button className={BTN2} onClick={checkQuiz}>{t("答え合わせ")}</button>
              {quizMsg && <span className="text-sm text-sky-300">{quizMsg}</span>}
            </div>
          </div>
        )}
      </div>
      {history.length > 0 && (
        <div className={`${CARD} flex flex-col gap-1.5`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("変換履歴")}</span>
            <button className="text-xs text-rose-300 hover:text-rose-200" onClick={() => setHistory([])}>{t("履歴を全て消す")}</button>
          </div>
          {history.map((h, i) => (
            <div key={i} className="flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
              <button className="flex-1 truncate text-left font-mono text-xs text-sky-200" onClick={() => setInp(h.inp)}>{h.inp} → {h.code}</button>
              <button className="shrink-0 text-xs text-slate-300 hover:text-sky-200" onClick={() => copyToClipboard(h.code).then((ok) => { if (ok) { setCopiedHist(i); setTimeout(() => setCopiedHist(-1), 1500); } })}>{copiedHist === i ? <I18nText jp={"コピーしました"} /> : t("符号をコピー")}</button>
              <button className="text-xs text-rose-300 hover:text-rose-200" onClick={() => setHistory((prev) => prev.filter((_, j) => j !== i))}>{t("削除")}</button>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500">{t("入力は自動保存されます")}</p>
    </div>
  );
}

/* ---------------- ダミーテキスト ---------------- */
const NEKO_KEYS = [
  "吾輩は猫である。名前はまだ無い。", "どこで生れたかとんと見当がつかぬ。",
  "何でも薄暗いじめじめした所でニャーニャー泣いていた事だけは記憶している。",
  "吾輩はここで始めて人間というものを見た。", "しかもあとで聞くとそれは書生という人間中で一番獰悪な種族であったそうだ。",
  "この書生というのは時々我々を捕えて煮て食うという話である。", "しかしその当時は何という考もなかったから別段恐しいとも思わなかった。",
];
const GENERIC_KEYS = [
  "本日は晴天なり、という言葉から一日が始まります。", "新しい企画の検討会議が午後に予定されています。",
  "資料の準備は順調に進んでおり、来週には共有できる見込みです。", "まずは小さく試して、結果を見ながら改善していく方針です。",
  "ご不明な点があれば、いつでもお気軽にお問い合わせください。", "次回の打ち合わせでは、進捗と課題を整理して報告します。",
  "季節の変わり目は体調を崩しやすいので、どうぞご自愛ください。",
];
const LOREM_SENTENCES = [
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit.",
  "Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.",
  "Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.",
  "Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.",
  "Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
];
const HEADING_KEYS = ["はじめに", "概要", "背景と目的", "現状の課題", "今後の進め方", "まとめ"];
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const KANA_SYLLABLES = "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん";
function kanaWord(rng: () => number): string {
  const n = 2 + Math.floor(rng() * 4);
  let w = "";
  for (let i = 0; i < n; i++) w += KANA_SYLLABLES[Math.floor(rng() * KANA_SYLLABLES.length)];
  return w;
}
function kanaSentence(rng: () => number): string {
  const word = () => kanaWord(rng);
  const parts = [word() + "は", word() + "を", word() + "に", word()];
  const end = ["です。", "ます。", "でした。", "だ。"][Math.floor(rng() * 4)];
  return parts.join("") + end;
}

export function DummyTextApp() {
  const DUMMY_DEFAULTS = { unit: "sentences" as "sentences" | "chars" | "paragraphs" | "words", count: "5", chars: "400", paraCount: "3", perPara: "3", words: "50", source: "neko" as "neko" | "generic" | "kana" | "lorem", noDup: false, heading: false, numbering: false, lineBreak: false, format: "plain" as "plain" | "html" | "md", lenFilter: "all" as "all" | "short" | "long", seed: "" };
  const [stored, setForm] = useLocal("webos.dummytext.v1", DUMMY_DEFAULTS);
  const form = { ...DUMMY_DEFAULTS, ...stored };
  const { unit, count, chars, paraCount, perPara, words, source, noDup, heading, numbering, lineBreak, format, lenFilter, seed } = form;
  const [out, setOut] = useState("");
  const [msg, setMsg] = useState("");
  const [history, setHistory] = useLocal<{ text: string; label: string }[]>("webos.dummytext.history", []);
  const [copiedHist, setCopiedHist] = useState(-1);
  const stats = useMemo(() => {
    if (!out) return null;
    const bytes = new TextEncoder().encode(out).length;
    const sentences = out.split(/[。．.!?！？]/).filter((s) => s.trim() !== "").length;
    const paras = out.split(/\n+/).filter((s) => s.trim() !== "").length;
    return { chars: out.length, bytes, sentences, paras };
  }, [out]);
  const copy = async () => {
    if (!out) { setMsg(t("先に「生成」を押してください")); return; }
    if (await copyToClipboard(out)) setMsg(t("コピーしました"));
    else setMsg(t("コピーに失敗しました"));
    setTimeout(() => setMsg(""), 2000);
  };
  const gen = () => {
    const rng = seed.trim() ? mulberry32(hashSeed(seed.trim())) : Math.random;
    let pool: string[];
    if (source === "kana") {
      pool = Array.from({ length: 14 }, () => kanaSentence(rng));
    } else if (source === "lorem") {
      pool = [...LOREM_SENTENCES];
    } else {
      pool = (source === "neko" ? NEKO_KEYS : GENERIC_KEYS).map((k) => t(k));
    }
    if (lenFilter !== "all") {
      const filtered = pool.filter((s) => (lenFilter === "short" ? s.length <= 30 : s.length > 30));
      if (filtered.length > 0) pool = filtered;
    }
    let deck: string[] = [];
    const pick = (): string => {
      if (noDup) {
        if (deck.length === 0) {
          deck = [...pool];
          for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
        }
        return deck.pop() ?? pool[0];
      }
      return pool[Math.floor(rng() * pool.length)];
    };
    const pickAvoid = (prev: string): string => {
      let s = pick();
      if (pool.length > 1 && s === prev) s = pick();
      return s;
    };
    const sJoin = lineBreak ? (format === "html" ? "<br>\n" : "\n") : "";
    let paragraphs: string[] = [];
    if (unit === "words") {
      const n = Math.max(1, Math.min(2000, parseInt(words) || 50));
      let wordPool: string[];
      if (source === "kana") {
        wordPool = Array.from({ length: 40 }, () => kanaWord(rng));
      } else if (source === "lorem") {
        wordPool = [...new Set(LOREM_SENTENCES.join(" ").replace(/[.,]/g, "").split(/\s+/).filter(Boolean))];
      } else {
        wordPool = pool.flatMap((s) => s.split(/[、,\s]+/).map((x) => x.replace(/[。．]$/, "")).filter((x) => x.length >= 2));
        if (wordPool.length === 0) wordPool = pool;
      }
      const ws: string[] = [];
      let prevW = "";
      for (let i = 0; i < n; i++) {
        let w = wordPool[Math.floor(rng() * wordPool.length)];
        if (wordPool.length > 1 && w === prevW) w = wordPool[Math.floor(rng() * wordPool.length)];
        prevW = w;
        ws.push(w);
      }
      const joiner = source === "lorem" || source === "kana" ? " " : "、";
      paragraphs = [ws.join(joiner) + (source === "lorem" ? "." : "。")];
    } else if (unit === "paragraphs") {
      const np = Math.max(1, Math.min(20, parseInt(paraCount) || 1));
      const pp = Math.max(1, Math.min(20, parseInt(perPara) || 1));
      let prev = "";
      for (let p = 0; p < np; p++) {
        const ss: string[] = [];
        for (let i = 0; i < pp; i++) { const s = pickAvoid(prev); prev = s; ss.push(s); }
        paragraphs.push(ss.join(sJoin));
      }
    } else if (unit === "chars") {
      const target = Math.max(20, Math.min(10000, parseInt(chars) || 400));
      const ss: string[] = [];
      let len = 0;
      let prev = "";
      while (len < target && ss.length < 500) { const s = pickAvoid(prev); prev = s; ss.push(s); len += s.length; }
      paragraphs = [ss.join(sJoin)];
    } else {
      const n = Math.max(1, Math.min(200, parseInt(count) || 1));
      const ss: string[] = [];
      let prev = "";
      for (let i = 0; i < n; i++) { const s = pickAvoid(prev); prev = s; ss.push(numbering ? `${i + 1}. ${s}` : s); }
      paragraphs = [ss.join(sJoin)];
    }
    let headingText = "";
    if (heading) {
      const hk = HEADING_KEYS[Math.floor(rng() * HEADING_KEYS.length)];
      headingText = t(hk);
    }
    let result: string;
    if (format === "html") {
      result = (headingText ? `<h2>${headingText}</h2>\n` : "") + paragraphs.map((p) => `<p>${p}</p>`).join("\n");
    } else if (format === "md") {
      result = (headingText ? `## ${headingText}\n\n` : "") + paragraphs.join("\n\n");
    } else {
      result = (headingText ? headingText + "\n" : "") + paragraphs.join("\n");
    }
    setOut(result);
    setMsg("");
    setHistory((prev) => [{ text: result, label: result.slice(0, 40) }, ...prev.filter((h) => h.text !== result)].slice(0, 10));
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("ダミーテキスト生成（日本語）")} />
      {stats && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <StatCard label={t("文字数")} value={String(stats.chars)} />
          <StatCard label={t("バイト数（UTF-8）")} value={String(stats.bytes)} accent="text-sky-300" />
          <StatCard label={t("文の数")} value={String(stats.sentences)} accent="text-violet-300" />
          <StatCard label={t("段落数")} value={String(stats.paras)} />
          <StatCard label={t("読了時間の目安")} value={`${Math.max(1, Math.round(stats.chars / 500))}${t("分")}`} accent="text-emerald-300" />
          <StatCard label={t("原稿用紙（400字詰め）")} value={`${(stats.chars / 400).toFixed(1)}${t("枚")}`} accent="text-amber-300" />
        </div>
      )}
      <div className={`${CARD} flex flex-col gap-2`}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("生成の単位")}
            <select className={SEL} value={unit} onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value as typeof unit }))}>
              <option value="sentences">{t("文の数で指定")}</option>
              <option value="chars">{t("文字数で指定")}</option>
              <option value="paragraphs">{t("段落構成で指定")}</option>
              <option value="words">{t("単語の数で指定")}</option>
            </select>
          </label>
          {unit === "words" && (
            <label className={LBL}>{t("単語の数")}
              <input className={`${IN} w-24`} type="number" min={1} max={2000} value={words} onChange={(e) => setForm((p) => ({ ...p, words: e.target.value }))} />
            </label>
          )}
          {unit === "sentences" && (
            <label className={LBL}>{t("文の数")}
              <input className={`${IN} w-24`} type="number" min={1} max={200} value={count} onChange={(e) => setForm((p) => ({ ...p, count: e.target.value }))} />
            </label>
          )}
          {unit === "chars" && (
            <label className={LBL}>{t("目標の文字数")}
              <input className={`${IN} w-24`} type="number" min={20} max={10000} step={50} value={chars} onChange={(e) => setForm((p) => ({ ...p, chars: e.target.value }))} />
            </label>
          )}
          {unit === "paragraphs" && (
            <>
              <label className={LBL}>{t("段落の数")}
                <input className={`${IN} w-20`} type="number" min={1} max={20} value={paraCount} onChange={(e) => setForm((p) => ({ ...p, paraCount: e.target.value }))} />
              </label>
              <label className={LBL}>{t("1段落の文数")}
                <input className={`${IN} w-20`} type="number" min={1} max={20} value={perPara} onChange={(e) => setForm((p) => ({ ...p, perPara: e.target.value }))} />
              </label>
            </>
          )}
          <label className={LBL}>{t("文章の種類")}
            <select className={SEL} value={source} onChange={(e) => setForm((p) => ({ ...p, source: e.target.value as typeof source }))}>
              <option value="neko">{t("文学風（吾輩は猫である）")}</option>
              <option value="generic">{t("汎用（ビジネス・案内文）")}</option>
              <option value="kana">{t("かなダミー（自動生成）")}</option>
              <option value="lorem">Lorem ipsum</option>
            </select>
          </label>
          <label className={LBL}>{t("文の長さ")}
            <select className={SEL} value={lenFilter} onChange={(e) => setForm((p) => ({ ...p, lenFilter: e.target.value as typeof lenFilter }))}>
              <option value="all">{t("すべて")}</option>
              <option value="short">{t("短い文だけ")}</option>
              <option value="long">{t("長い文だけ")}</option>
            </select>
          </label>
          <label className={LBL}>{t("出力形式")}
            <select className={SEL} value={format} onChange={(e) => setForm((p) => ({ ...p, format: e.target.value as typeof format }))}>
              <option value="plain">{t("プレーンテキスト")}</option>
              <option value="html">{t("HTML（pタグ）")}</option>
              <option value="md">Markdown</option>
            </select>
          </label>
          <label className={LBL}>{t("シード（同じ値で同じ結果）")}
            <input className={`${IN} w-28`} value={seed} onChange={(e) => setForm((p) => ({ ...p, seed: e.target.value }))} placeholder="123" />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TogglePill label={t("同じ文を繰り返さない")} checked={noDup} onChange={(v) => setForm((p) => ({ ...p, noDup: v }))} />
          <TogglePill label={t("見出し行を付ける")} checked={heading} onChange={(v) => setForm((p) => ({ ...p, heading: v }))} />
          <TogglePill label={t("文に番号を付ける")} checked={numbering} onChange={(v) => setForm((p) => ({ ...p, numbering: v }))} />
          <TogglePill label={t("文ごとに改行する")} checked={lineBreak} onChange={(v) => setForm((p) => ({ ...p, lineBreak: v }))} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN} onClick={gen}>{t("生成")}</button>
          <button className={BTN} onClick={copy}>{t("コピー")}</button>
          <button className={BTN2} onClick={() => downloadTextFile("dummy-text.txt", out)} disabled={!out}>{t("ダウンロード")}</button>
          {msg && <span className="text-sm text-emerald-300">{msg}</span>}
        </div>
      </div>
      <textarea className={TA} value={out} readOnly placeholder={source === "neko" ? t("生成結果（出典：夏目漱石『吾輩は猫である』冒頭）") : t("生成結果")} />
      {history.length > 0 && (
        <div className={`${CARD} flex flex-col gap-1.5`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("生成履歴")}</span>
            <button className="text-xs text-rose-300 hover:text-rose-200" onClick={() => setHistory([])}>{t("履歴を全て消す")}</button>
          </div>
          {history.map((h, i) => (
            <div key={i} className="flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
              <button className="flex-1 truncate text-left text-xs text-sky-200" onClick={() => setOut(h.text)}>{h.label}…</button>
              <span className="text-[11px] text-slate-500">{h.text.length} {t("文字")}</span>
              <button className="shrink-0 text-xs text-slate-300 hover:text-sky-200" onClick={() => copyToClipboard(h.text).then((ok) => { if (ok) { setCopiedHist(i); setTimeout(() => setCopiedHist(-1), 1500); } })}>{copiedHist === i ? <I18nText jp={"コピーしました"} /> : t("コピー")}</button>
              <button className="text-xs text-rose-300 hover:text-rose-200" onClick={() => setHistory((prev) => prev.filter((_, j) => j !== i))}>{t("削除")}</button>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500">{t("入力は自動保存されます")}</p>
    </div>
  );
}
