import { useEffect, useMemo, useRef, useState} from "react";
import { LucideGlyph } from "../../components/AppIcon";
import {
AppHeader,
BTN,
BTN2,
BTN_DANGER,
CARD,
CHIP,
H,
IN,
MUTED,
ROOT,
SEL,
Tabs,
useLocal,
} from "./shared";
import { Quiz, type QuizQ} from "./newlearn";
import { postNotification} from "../../lib/notify";
import { t} from "../../lib/i18n";

const uid = (p: string) =>
`${p}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;

/* ================= B2: 書類づくり3種 ================= */

type DocKind = "estimate" | "invoice" | "delivery";
const DOC_KIND_LABEL: Record<DocKind, string> = {
estimate: "見積書",
invoice: "請求書",
delivery: "納品書",
};
const DOC_KIND_PREFIX: Record<DocKind, string> = {
estimate: "EST",
invoice: "INV",
delivery: "DLV",
};

interface DocLine {
name: string;
qty: number;
price: number;
taxRate: 10 | 8;
}
interface BusinessDoc {
id: string;
kind: DocKind;
number: string;
issueDate: string;
toName: string;
fromName: string;
lines: DocLine[];
memo: string;
updatedAt: number;
}

function docTotals(doc: BusinessDoc) {
const perRate = new Map<number, number>();
for (const l of doc.lines) {
const amount = Math.floor(l.qty * l.price);
perRate.set(l.taxRate, (perRate.get(l.taxRate)?? 0) + amount);
}
let subtotal = 0;
let tax = 0;
for (const [rate, base] of perRate) {
subtotal += base;
tax += Math.floor((base * rate) / 100);
}
return { perRate, subtotal, tax, total: subtotal + tax};
}

const yen = (n: number) => `¥${n.toLocaleString("ja-JP")}`;

export function Docs3App() {
const [docs, setDocs] = useLocal<BusinessDoc[]>("webos.docs3.v1", []);
const [selId, setSelId] = useState<string | null>(null);
const [preview, setPreview] = useState(false);
const [copied, setCopied] = useState(false);
const sel = docs.find((d) => d.id === selId)?? null;

const patch = (next: BusinessDoc) =>
setDocs(docs.map((d) => (d.id === next.id? {...next, updatedAt: Date.now()}: d)));

const create = (kind: DocKind) => {
const now = new Date();
const seq = docs.filter((d) => d.kind === kind).length + 1;
const doc: BusinessDoc = {
id: uid("doc"),
kind,
number: `${DOC_KIND_PREFIX[kind]}-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}-${String(seq).padStart(3, "0")}`,
issueDate: now.toISOString().slice(0, 10),
toName: "",
fromName: "",
lines: [{ name: "", qty: 1, price: 0, taxRate: 10}],
memo: "",
updatedAt: Date.now(),
};
setDocs([doc,...docs]);
setSelId(doc.id);
setPreview(false);
};

const asText = (doc: BusinessDoc) => {
const tt = docTotals(doc);
const lines = doc.lines
.map(
(l, i) =>
`${i + 1}. ${l.name || "（品目）"} ×${l.qty} @${yen(l.price)} = ${yen(Math.floor(l.qty * l.price))}（税率${l.taxRate}%）`,
)
.join("\n");
return [
` ${doc.number}`,
`発行日: ${doc.issueDate}`,
`宛名: ${doc.toName || "（未入力）"} 様`,
`発行: ${doc.fromName || "（未入力）"}`,
"",
lines,
"",
`小計: ${yen(tt.subtotal)}`,
`消費税: ${yen(tt.tax)}`,
`合計: ${yen(tt.total)}`,
doc.memo? `\n備考: ${doc.memo}`: "",
]
.filter(Boolean)
.join("\n");
};

return (
<div className={ROOT}>
<AppHeader title={t("書類づくり")} sub={t("見積書・請求書・納品書を1つの棚で")} />
<div className="flex flex-wrap gap-1.5">
{(Object.keys(DOC_KIND_LABEL) as DocKind[]).map((k) => (
<button key={k} type="button" className={BTN} onClick={() => create(k)}>
＋ {t(DOC_KIND_LABEL[k])}
</button>
))}
</div>
<div className="grid gap-3 lg:grid-cols-[240px_1fr]">
<div className="space-y-1.5">
{docs.length === 0 && <p className={MUTED}>{t("まだ書類がありません")}</p>}
{docs.map((d) => (
<button
key={d.id}
type="button"
onClick={() => {
setSelId(d.id);
setPreview(false);
}}
className={`block w-full rounded-[var(--wos-radius)] px-3 py-2 text-left ring-1 transition ${
d.id === selId
? "bg-sky-600 text-white ring-sky-500"
: "bg-white ring-slate-200 hover:bg-slate-50 dark:bg-slate-800/60 dark:ring-slate-700 dark:hover:bg-slate-800"
}`}
>
<span className="block text-xs font-semibold">
{t(DOC_KIND_LABEL[d.kind])} {d.number}
</span>
<span className="block truncate text-[11px] opacity-70">
{d.toName || t("宛名未入力")} · {yen(docTotals(d).total)}
</span>
</button>
))}
</div>
{sel? (
<div className="space-y-3">
<div className="flex flex-wrap gap-1.5">
<button type="button" className={preview? BTN: BTN2} onClick={() => setPreview((v) =>!v)}>
{t("A4プレビュー")}
</button>
<button
type="button"
className={BTN2}
onClick={() => {
void navigator.clipboard?.writeText(asText(sel)).catch(() => {});
setCopied(true);
window.setTimeout(() => setCopied(false), 1500);
}}
>
{copied? t("コピーしました"): t("整形テキストをコピー")}
</button>
<button
type="button"
className={BTN2}
onClick={() => {
const copy: BusinessDoc = {
...sel,
id: uid("doc"),
number: `${sel.number}-C`,
updatedAt: Date.now(),
};
setDocs([copy,...docs]);
setSelId(copy.id);
}}
>
{t("複製")}
</button>
<button
type="button"
className={BTN_DANGER}
onClick={() => {
setDocs(docs.filter((d) => d.id!== sel.id));
setSelId(null);
}}
>
{t("削除")}
</button>
</div>
{preview? (
<div className="overflow-x-auto">
<div className="mx-auto w-[640px] max-w-none bg-white p-10 text-slate-900 shadow-lg print:shadow-none">
<h3 className="text-center text-2xl font-bold tracking-widest">
{DOC_KIND_LABEL[sel.kind]}
</h3>
<div className="mt-4 flex justify-between text-sm">
<span>{sel.toName || "　　　　　"} 様</span>
<span>
No. {sel.number}
<br />
発行日 {sel.issueDate}
</span>
</div>
<table className="mt-6 w-full border-collapse text-sm">
<thead>
<tr className="bg-slate-100">
<th className="border border-slate-300 px-2 py-1 text-left">品目</th>
<th className="border border-slate-300 px-2 py-1 text-right">数量</th>
<th className="border border-slate-300 px-2 py-1 text-right">単価</th>
<th className="border border-slate-300 px-2 py-1 text-right">金額</th>
</tr>
</thead>
<tbody>
{sel.lines.map((l, i) => (
<tr key={i}>
<td className="border border-slate-300 px-2 py-1">{l.name}</td>
<td className="border border-slate-300 px-2 py-1 text-right">{l.qty}</td>
<td className="border border-slate-300 px-2 py-1 text-right">{yen(l.price)}</td>
<td className="border border-slate-300 px-2 py-1 text-right">
{yen(Math.floor(l.qty * l.price))}
</td>
</tr>
))}
</tbody>
</table>
<div className="mt-4 ml-auto w-56 text-sm">
<div className="flex justify-between"><span>小計</span><span>{yen(docTotals(sel).subtotal)}</span></div>
<div className="flex justify-between"><span>消費税</span><span>{yen(docTotals(sel).tax)}</span></div>
<div className="flex justify-between border-t border-slate-400 pt-1 font-bold">
<span>合計</span><span>{yen(docTotals(sel).total)}</span>
</div>
</div>
{sel.memo && <p className="mt-6 whitespace-pre-wrap text-sm">備考: {sel.memo}</p>}
<p className="mt-8 text-right text-sm">{sel.fromName}</p>
</div>
<p className={MUTED}>{t("ブラウザの印刷（Ctrl+P）でこの書類だけを印刷できます")}</p>
</div>
): (
<div className={CARD}>
<div className="grid gap-2 sm:grid-cols-2">
<label className="block">
<span className={MUTED}>{t("書類番号")}</span>
<input className={IN} value={sel.number} onChange={(e) => patch({...sel, number: e.target.value})} />
</label>
<label className="block">
<span className={MUTED}>{t("発行日")}</span>
<input type="date" className={IN} value={sel.issueDate} onChange={(e) => patch({...sel, issueDate: e.target.value})} />
</label>
<label className="block">
<span className={MUTED}>{t("宛名")}</span>
<input className={IN} value={sel.toName} onChange={(e) => patch({...sel, toName: e.target.value})} placeholder="○○株式会社" />
</label>
<label className="block">
<span className={MUTED}>{t("発行者")}</span>
<input className={IN} value={sel.fromName} onChange={(e) => patch({...sel, fromName: e.target.value})} />
</label>
</div>
<h3 className={`${H} mt-4`}>{t("明細")}</h3>
<div className="space-y-1.5">
{sel.lines.map((l, i) => (
<div key={i} className="flex flex-wrap items-center gap-1.5">
<input
className={`${IN} min-w-32 flex-1`}
value={l.name}
placeholder={t("品目")}
onChange={(e) => {
const lines = sel.lines.map((x, j) => (j === i? {...x, name: e.target.value}: x));
patch({...sel, lines});
}}
/>
<input
type="number"
className={`${IN} w-16`}
value={l.qty}
min={0}
step="0.5"
aria-label={t("数量")}
onChange={(e) => {
const lines = sel.lines.map((x, j) => (j === i? {...x, qty: Number(e.target.value) || 0}: x));
patch({...sel, lines});
}}
/>
<input
type="number"
className={`${IN} w-24`}
value={l.price}
min={0}
aria-label={t("単価")}
onChange={(e) => {
const lines = sel.lines.map((x, j) => (j === i? {...x, price: Number(e.target.value) || 0}: x));
patch({...sel, lines});
}}
/>
<select
className={SEL}
value={l.taxRate}
aria-label={t("税率")}
onChange={(e) => {
const lines = sel.lines.map((x, j) =>
j === i? {...x, taxRate: Number(e.target.value) === 8? (8 as const): (10 as const)}: x,
);
patch({...sel, lines});
}}
>
<option value={10}>10%</option>
<option value={8}>8%</option>
</select>
<span className="w-24 text-right text-sm">{yen(Math.floor(l.qty * l.price))}</span>
<button
type="button"
className={BTN_DANGER}
onClick={() => patch({...sel, lines: sel.lines.filter((_, j) => j!== i)})}
>
<LucideGlyph name="x" size={13} />
</button>
</div>
))}
</div>
<button
type="button"
className={`${BTN2} mt-2`}
onClick={() => patch({...sel, lines: [...sel.lines, { name: "", qty: 1, price: 0, taxRate: 10}]})}
>
{t("＋ 行を追加")}
</button>
<div className="mt-3 ml-auto w-60 space-y-0.5 text-sm">
{[...docTotals(sel).perRate.entries()].map(([rate, base]) => (
<div key={rate} className="flex justify-between text-slate-500 dark:text-slate-400">
<span>{rate}%対象 {yen(base)}</span>
<span>税 {yen(Math.floor((base * rate) / 100))}</span>
</div>
))}
<div className="flex justify-between"><span>{t("小計")}</span><span>{yen(docTotals(sel).subtotal)}</span></div>
<div className="flex justify-between"><span>{t("消費税")}</span><span>{yen(docTotals(sel).tax)}</span></div>
<div className="flex justify-between text-base font-bold"><span>{t("合計")}</span><span>{yen(docTotals(sel).total)}</span></div>
</div>
<label className="mt-3 block">
<span className={MUTED}>{t("備考")}</span>
<textarea className={`${IN} h-16 w-full resize-y py-2`} value={sel.memo} onChange={(e) => patch({...sel, memo: e.target.value})} />
</label>
</div>
)}
</div>
): (
<p className={MUTED}>{t("左の棚から書類を選ぶか、上のボタンで新規作成してください。")}</p>
)}
</div>
</div>
);
}

/* ================= B3: クイズ工房 ================= */

interface QuizSet {
id: string;
name: string;
questions: QuizQ[];
}

function shuffled<T>(arr: T[]): T[] {
const a = [...arr];
for (let i = a.length - 1; i > 0; i--) {
const j = Math.floor(Math.random() * (i + 1));
[a[i], a[j]] = [a[j], a[i]];
}
return a;
}

function sequenceQuestion(mode: "arith" | "geo" | "diff", hard: boolean): QuizQ {
const ri = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo + 1));
let terms: number[] = [];
let answer = 0;
let rule = "";
if (mode === "arith") {
const a = ri(1, hard? 40: 12);
const d = ri(2, hard? 17: 7) * (Math.random() < 0.25? -1: 1);
terms = [0, 1, 2, 3].map((i) => a + d * i);
answer = a + d * 4;
rule = `等差数列（公差 ${d}）`;
} else if (mode === "geo") {
const a = ri(1, hard? 6: 4);
const r = ri(2, hard? 4: 3);
terms = [0, 1, 2, 3].map((i) => a * r ** i);
answer = a * r ** 4;
rule = `等比数列（公比 ${r}）`;
} else {
const a = ri(1, 9);
const d0 = ri(1, 5);
const dd = ri(1, hard? 5: 3);
terms = [a];
for (let i = 1; i < 4; i++) terms.push(terms[i - 1] + d0 + dd * (i - 1));
answer = terms[3] + d0 + dd * 3;
rule = `階差数列（差が ${dd} ずつ増える）`;
}
const wrongs = new Set<number>();
while (wrongs.size < 3) {
const w = answer + ri(-6, 6) || answer + 3;
if (w!== answer) wrongs.add(w);
}
const choices = shuffled([answer,...wrongs]);
return {
q: `${terms.join(", ")},?`,
choices: choices.map(String),
a: choices.indexOf(answer),
ex: rule,
};
}

export function QuizlabApp() {
const [sets, setSets] = useLocal<QuizSet[]>("webos.quizlab.sets.v1", []);
const [selId, setSelId] = useState<string | null>(null);
const [tab, setTab] = useState<"edit" | "play" | "io">("edit");
const [wordText, setWordText] = useState("");
const [ioText, setIoText] = useState("");
const [msg, setMsg] = useState("");
const sel = sets.find((s) => s.id === selId)?? null;

const patchSet = (next: QuizSet) => setSets(sets.map((s) => (s.id === next.id? next: s)));
const patchQ = (i: number, q: QuizQ) => {
if (!sel) return;
patchSet({...sel, questions: sel.questions.map((x, j) => (j === i? q: x))});
};

const genFromWords = () => {
if (!sel) return;
const pairs = wordText
.split("\n")
.map((l) => l.split(/[=,\t]/).map((s) => s.trim()))
.filter((p) => p.length >= 2 && p[0] && p[1]);
if (pairs.length < 4) {
setMsg(t("選択肢を作るには4組以上の単語リストが必要です"));
return;
}
const made: QuizQ[] = pairs.map(([word, meaning], i) => {
const others = shuffled(pairs.filter((_, j) => j!== i).map((p) => p[1])).slice(0, 3);
const choices = shuffled([meaning,...others]);
return {
q: `「${word}」の意味は？`,
choices,
a: choices.indexOf(meaning),
ex: `${word} = ${meaning}`,
};
});
patchSet({...sel, questions: [...sel.questions,...made]});
setMsg(t("{n} 問を生成しました", { n: made.length}));
};

return (
<div className={ROOT}>
<AppHeader title={t("クイズ工房")} sub={t("自作クイズと数列ジェネレータ")} />
<div className="flex flex-wrap items-center gap-1.5">
<select
className={SEL}
value={selId?? ""}
onChange={(e) => setSelId(e.target.value || null)}
aria-label={t("クイズセット")}
>
<option value="">{t("セットを選ぶ")}</option>
{sets.map((s) => (
<option key={s.id} value={s.id}>
{s.name}（{s.questions.length}問）
</option>
))}
</select>
<button
type="button"
className={BTN}
onClick={() => {
const s: QuizSet = { id: uid("qs"), name: `クイズ ${sets.length + 1}`, questions: []};
setSets([...sets, s]);
setSelId(s.id);
}}
>
{t("＋ セットを作る")}
</button>
{sel && (
<button
type="button"
className={BTN_DANGER}
onClick={() => {
setSets(sets.filter((s) => s.id!== sel.id));
setSelId(null);
}}
>
{t("セットを削除")}
</button>
)}
</div>
{sel && (
<>
<Tabs
items={[
{ value: "edit", label: t("編集")},
{ value: "play", label: t("出題する")},
{ value: "io", label: "JSON"},
]}
value={tab}
onChange={(v) => setTab(v as typeof tab)}
/>
{tab === "play" &&
(sel.questions.length > 0? (
<Quiz
key={sel.id}
id={`quizlab-${sel.id}`}
icon="🧪"
title={sel.name}
questions={sel.questions}
/>
): (
<p className={MUTED}>{t("問題がまだありません。編集タブで追加してください。")}</p>
))}
{tab === "io" && (
<div className={CARD}>
<div className="flex flex-wrap gap-1.5">
<button type="button" className={BTN2} onClick={() => setIoText(JSON.stringify(sel, null, 2))}>
{t("このセットを書き出す")}
</button>
<button
type="button"
className={BTN2}
onClick={() => {
try {
const data = JSON.parse(ioText) as QuizSet;
if (!data ||!Array.isArray(data.questions)) throw new Error("bad");
const s: QuizSet = {
id: uid("qs"),
name: String(data.name?? "読み込んだセット"),
questions: data.questions
.filter((q) => q && typeof q.q === "string" && Array.isArray(q.choices))
.map((q) => ({
q: q.q,
choices: q.choices.map(String).slice(0, 4),
a: Math.min(Math.max(0, Number(q.a) || 0), 3),
ex: q.ex? String(q.ex): undefined,
})),
};
setSets([...sets, s]);
setSelId(s.id);
setMsg(t("読み込みました"));
} catch {
setMsg(t("JSONとして読めませんでした"));
}
}}
>
{t("読み込む（新規セット）")}
</button>
</div>
<textarea
className={`${IN} mt-2 h-44 w-full resize-y py-2 font-mono text-xs`}
value={ioText}
onChange={(e) => setIoText(e.target.value)}
placeholder='{"name":"...","questions":[...]}'
aria-label="JSON"
/>
</div>
)}
{tab === "edit" && (
<div className="space-y-3">
<label className="block max-w-xs">
<span className={MUTED}>{t("セット名")}</span>
<input className={IN} value={sel.name} onChange={(e) => patchSet({...sel, name: e.target.value})} />
</label>
{sel.questions.map((q, i) => (
<div key={i} className={CARD}>
<div className="flex items-center gap-2">
<span className="text-sm font-semibold">Q{i + 1}</span>
<button
type="button"
className={`${BTN_DANGER} ml-auto`}
onClick={() => patchSet({...sel, questions: sel.questions.filter((_, j) => j!== i)})}
>
<LucideGlyph name="x" size={13} />
</button>
</div>
<input
className={`${IN} mt-2`}
value={q.q}
placeholder={t("問題文")}
onChange={(e) => patchQ(i, {...q, q: e.target.value})}
/>
<div className="mt-2 grid gap-1.5 sm:grid-cols-2">
{[0, 1, 2, 3].map((ci) => (
<label key={ci} className="flex items-center gap-1.5">
<input
type="radio"
name={`ans-${sel.id}-${i}`}
checked={q.a === ci}
onChange={() => patchQ(i, {...q, a: ci})}
aria-label={t("正解")}
/>
<input
className={IN}
value={q.choices[ci]?? ""}
placeholder={t("選択肢 {n}", { n: ci + 1})}
onChange={(e) => {
const choices = [0, 1, 2, 3].map((j) => (j === ci? e.target.value: q.choices[j]?? ""));
patchQ(i, {...q, choices});
}}
/>
</label>
))}
</div>
<input
className={`${IN} mt-2`}
value={q.ex?? ""}
placeholder={t("解説（任意）")}
onChange={(e) => patchQ(i, {...q, ex: e.target.value})}
/>
</div>
))}
<button
type="button"
className={BTN}
onClick={() =>
patchSet({
...sel,
questions: [...sel.questions, { q: "", choices: ["", "", "", ""], a: 0, ex: ""}],
})
}
>
{t("＋ 問題を追加")}
</button>
<div className={CARD}>
<h3 className={H}>{t("単語リストから自動生成")}</h3>
<p className={MUTED}>{t("1行に1組、「単語=意味」の形で貼り付けてください。4組以上で選択肢を自動生成します。")}</p>
<textarea
className={`${IN} mt-2 h-24 w-full resize-y py-2`}
value={wordText}
onChange={(e) => setWordText(e.target.value)}
placeholder={"apple=りんご\ndog=犬\n..."}
aria-label={t("単語リスト")}
/>
<button type="button" className={`${BTN} mt-2`} onClick={genFromWords}>
{t("問題を生成して追加")}
</button>
</div>
<div className={CARD}>
<h3 className={H}>{t("数列ジェネレータ")}</h3>
<p className={MUTED}>{t("「次の数」を当てる問題を自動生成して追加します。")}</p>
<div className="mt-2 flex flex-wrap gap-1.5">
{(["arith", "geo", "diff"] as const).map((m) =>
([false, true] as const).map((hard) => (
<button
key={`${m}-${hard}`}
type="button"
className={CHIP}
onClick={() =>
patchSet({...sel, questions: [...sel.questions, sequenceQuestion(m, hard)]})
}
>
{m === "arith"? t("等差"): m === "geo"? t("等比"): t("階差")}
{hard? t("（骨のある）"): t("（易しい）")}
</button>
)),
)}
</div>
</div>
</div>
)}
{msg && <p className="text-xs text-emerald-600 dark:text-emerald-300">{msg}</p>}
</>
)}
</div>
);
}

/* ================= B4: かんたん多数決 ================= */

interface PollOption {
id: string;
label: string;
votes: number;
}
interface Poll {
id: string;
question: string;
options: PollOption[];
multi: boolean;
myVotes: string[];
}

const DONUT_COLORS = ["#38bdf8", "#f472b6", "#facc15", "#4ade80", "#a78bfa", "#fb923c"];

export function MajorityApp() {
const [polls, setPolls] = useLocal<Poll[]>("webos.majority.v1", []);
const [selId, setSelId] = useState<string | null>(null);
const [qDraft, setQDraft] = useState("");
const [optDrafts, setOptDrafts] = useState<string[]>(["", ""]);
const [multiDraft, setMultiDraft] = useState(false);
const [copied, setCopied] = useState(false);
const sel = polls.find((p) => p.id === selId)?? polls[0]?? null;
const total = sel? sel.options.reduce((s, o) => s + o.votes, 0): 0;

const vote = (optId: string) => {
if (!sel) return;
const has = sel.myVotes.includes(optId);
let options = sel.options;
let myVotes = sel.myVotes;
if (sel.multi) {
options = options.map((o) =>
o.id === optId? {...o, votes: Math.max(0, o.votes + (has? -1: 1))}: o,
);
myVotes = has? myVotes.filter((v) => v!== optId): [...myVotes, optId];
} else if (has) {
options = options.map((o) => (o.id === optId? {...o, votes: Math.max(0, o.votes - 1)}: o));
myVotes = [];
} else {
const prev = myVotes[0];
options = options.map((o) =>
o.id === optId
? {...o, votes: o.votes + 1}
: o.id === prev
? {...o, votes: Math.max(0, o.votes - 1)}
: o,
);
myVotes = [optId];
}
setPolls(polls.map((p) => (p.id === sel.id? {...p, options, myVotes}: p)));
};

// Donut geometry: cumulative stroke offsets on a circle.
const R = 52;
const CIRC = 2 * Math.PI * R;
let acc = 0;
const segments = sel
? sel.options.map((o, i) => {
const frac = total > 0? o.votes / total: 0;
const seg = { color: DONUT_COLORS[i % DONUT_COLORS.length], dash: frac * CIRC, offset: -acc * CIRC};
acc += frac;
return seg;
})
: [];

return (
<div className={ROOT}>
<AppHeader
title={t("かんたん多数決")}
sub={t("端末の中で完結する投票です（ネットワークには送りません）")}
/>
<div className="flex flex-wrap gap-1.5">
{polls.map((p) => (
<button
key={p.id}
type="button"
className={sel?.id === p.id? BTN: BTN2}
onClick={() => setSelId(p.id)}
>
{p.question || t("（無題）")}
</button>
))}
</div>
{sel && (
<div className="grid gap-3 sm:grid-cols-[auto_1fr]">
<div className={CARD}>
<svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label={t("投票結果グラフ")}>
<circle cx="70" cy="70" r={R} fill="none" strokeWidth="18" className="stroke-slate-200 dark:stroke-slate-700" />
{segments.map(
(s, i) =>
s.dash > 0.5 && (
<circle
key={i}
cx="70"
cy="70"
r={R}
fill="none"
stroke={s.color}
strokeWidth="18"
strokeDasharray={`${s.dash} ${CIRC - s.dash}`}
strokeDashoffset={s.offset}
transform="rotate(-90 70 70)"
/>
),
)}
<text x="70" y="66" textAnchor="middle" className="fill-current text-lg font-bold">
{total}
</text>
<text x="70" y="84" textAnchor="middle" className="fill-current text-[10px] opacity-60">
{t("票")}
</text>
</svg>
<button
type="button"
className={`${BTN2} mt-2 w-full`}
onClick={() => {
const text = [
`${sel.question}`,
...sel.options.map(
(o) => `${o.label}: ${o.votes}票（${total? Math.round((o.votes / total) * 100): 0}%）`,
),
`合計 ${total}票`,
].join("\n");
void navigator.clipboard?.writeText(text).catch(() => {});
setCopied(true);
window.setTimeout(() => setCopied(false), 1500);
}}
>
{copied? t("コピーしました"): t("結果を文章でコピー")}
</button>
<button
type="button"
className={`${BTN_DANGER} mt-1.5 w-full`}
onClick={() => {
setPolls(polls.filter((p) => p.id!== sel.id));
setSelId(null);
}}
>
{t("この問いを削除")}
</button>
</div>
<div className="space-y-1.5">
<h2 className="text-base font-semibold">{sel.question}</h2>
<p className={MUTED}>{sel.multi? t("複数回答可：タップで付け外し"): t("1人1票：タップで投票、もう一度タップで取り消し")}</p>
{sel.options.map((o, i) => (
<button
key={o.id}
type="button"
onClick={() => vote(o.id)}
className={`flex w-full items-center gap-2 rounded-[var(--wos-radius)] px-3 py-2.5 text-left ring-1 transition active:scale-[0.99] ${
sel.myVotes.includes(o.id)
? "bg-sky-600 text-white ring-sky-500"
: "bg-white ring-slate-200 hover:bg-slate-50 dark:bg-slate-800/60 dark:ring-slate-700 dark:hover:bg-slate-800"
}`}
>
<span
className="h-3 w-3 shrink-0 rounded-full"
style={{ background: DONUT_COLORS[i % DONUT_COLORS.length]}}
/>
<span className="min-w-0 flex-1 truncate text-sm font-medium">{o.label}</span>
<span className="text-sm font-bold">{o.votes}票</span>
<span className="w-10 text-right text-xs opacity-70">
{total? Math.round((o.votes / total) * 100): 0}%
</span>
</button>
))}
</div>
</div>
)}
<div className={CARD}>
<h2 className={H}>{t("新しい問い")}</h2>
<input className={`${IN} mt-2`} value={qDraft} onChange={(e) => setQDraft(e.target.value)} placeholder={t("問い（例：次の旅行先は？）")} />
<div className="mt-2 space-y-1.5">
{optDrafts.map((o, i) => (
<input
key={i}
className={IN}
value={o}
placeholder={t("選択肢 {n}", { n: i + 1})}
onChange={(e) => setOptDrafts(optDrafts.map((x, j) => (j === i? e.target.value: x)))}
/>
))}
</div>
<div className="mt-2 flex flex-wrap items-center gap-1.5">
{optDrafts.length < 6 && (
<button type="button" className={BTN2} onClick={() => setOptDrafts([...optDrafts, ""])}>
{t("＋ 選択肢（最大6）")}
</button>
)}
<label className="flex items-center gap-1.5 text-sm">
<input type="checkbox" checked={multiDraft} onChange={(e) => setMultiDraft(e.target.checked)} />
{t("複数回答可")}
</label>
<button
type="button"
className={BTN}
onClick={() => {
const options = optDrafts.map((s) => s.trim()).filter(Boolean);
if (!qDraft.trim() || options.length < 2) return;
const p: Poll = {
id: uid("poll"),
question: qDraft.trim(),
options: options.map((label) => ({ id: uid("opt"), label, votes: 0})),
multi: multiDraft,
myVotes: [],
};
setPolls([...polls, p]);
setSelId(p.id);
setQDraft("");
setOptDrafts(["", ""]);
setMultiDraft(false);
}}
>
{t("問いを作る")}
</button>
</div>
</div>
</div>
);
}

/* ================= B6: 議題ストップウォッチ ================= */

interface Topic {
id: string;
title: string;
minutes: number;
}

const mmss = (sec: number) => {
const s = Math.max(0, Math.floor(sec));
return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function TopicwatchApp() {
const [topics, setTopics] = useLocal<Topic[]>("webos.topicwatch.topics.v1", [
{ id: uid("tp"), title: "進捗報告", minutes: 10},
{ id: uid("tp"), title: "相談・議論", minutes: 20},
{ id: uid("tp"), title: "まとめ", minutes: 5},
]);
const [idx, setIdx] = useState(0);
const [running, setRunning] = useState(false);
const [actual, setActual] = useState<number[]>([]); // seconds spent per finished topic
const [topicStart, setTopicStart] = useState<number | null>(null);
const [elapsedBase, setElapsedBase] = useState(0); // seconds before current run segment
const [now, setNow] = useState(() => Date.now());
const notifiedRef = useRef<string | null>(null);

const current = topics[idx]?? null;
const currentElapsed =
elapsedBase + (running && topicStart? (now - topicStart) / 1000: 0);
const plannedTotal = topics.reduce((s, x) => s + x.minutes * 60, 0);
const spentBefore = actual.reduce((s, x) => s + x, 0) + currentElapsed;
const plannedBefore =
topics.slice(0, idx).reduce((s, x) => s + x.minutes * 60, 0) +
(current? current.minutes * 60: 0);
const drift = spentBefore - plannedBefore; // + = behind schedule overall at this point of the agenda

useEffect(() => {
if (!running) return;
const id = window.setInterval(() => setNow(Date.now()), 500);
return () => window.clearInterval(id);
}, [running]);

useEffect(() => {
if (!current ||!running) return;
if (currentElapsed > current.minutes * 60 && notifiedRef.current!== current.id) {
notifiedRef.current = current.id;
postNotification(
"topicwatch",
t("議題ストップウォッチ"),
t("「{title}」が持ち時間を過ぎました", { title: current.title}),
"schedule",
);
}
}, [current, currentElapsed, running]);

const startPause = () => {
if (running) {
setElapsedBase(currentElapsed);
setTopicStart(null);
setRunning(false);
} else {
setTopicStart(Date.now());
setNow(Date.now());
setRunning(true);
}
};

const next = () => {
setActual((a) => {
const copy = [...a];
copy[idx] = currentElapsed;
return copy;
});
setIdx((i) => Math.min(topics.length, i + 1));
setElapsedBase(0);
setTopicStart(running? Date.now(): null);
notifiedRef.current = null;
};

const reset = () => {
setIdx(0);
setActual([]);
setElapsedBase(0);
setTopicStart(null);
setRunning(false);
notifiedRef.current = null;
};

return (
<div className={ROOT}>
<AppHeader title={t("議題ストップウォッチ")} sub={t("会議の議題ごとに持ち時間を計る")} />
<div className={CARD}>
<p className="text-sm">
{topics.length === 0 || idx >= topics.length? (
t("全議題が終わりました 🎉")
): drift >= 60? (
<span className="font-semibold text-rose-500">
{t("予定より {n} 分押しています", { n: Math.floor(Math.abs(drift) / 60)})}
</span>
): drift <= -60? (
<span className="font-semibold text-emerald-500">
{t("予定より {n} 分巻いています", { n: Math.floor(Math.abs(drift) / 60)})}
</span>
): (
t("ほぼ予定どおりです")
)}
<span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
{t("経過 {a} / 予定 {b}", { a: mmss(spentBefore), b: mmss(plannedTotal)})}
</span>
</p>
{current && (
<div className="mt-3 text-center">
<p className="text-sm text-slate-500 dark:text-slate-400">
{t("議題 {i}/{all}", { i: idx + 1, all: topics.length})}
</p>
<p className="text-xl font-bold">{current.title}</p>
<p
className={`font-mono text-5xl font-bold tabular-nums ${
currentElapsed > current.minutes * 60? "text-rose-500": ""
}`}
>
{mmss(currentElapsed)}
</p>
<p className={MUTED}>{t("持ち時間 {n} 分", { n: current.minutes})}</p>
<div className="mt-3 flex justify-center gap-1.5">
<button type="button" className={BTN} onClick={startPause}>
{running? t("一時停止"): t("スタート")}
</button>
<button type="button" className={BTN2} onClick={next}>
{t("次の議題へ")}
</button>
<button type="button" className={BTN2} onClick={reset}>
{t("最初から")}
</button>
</div>
</div>
)}
</div>
<div className={CARD}>
<h2 className={H}>{t("議題リスト")}</h2>
<div className="mt-2 space-y-1.5">
{topics.map((tp, i) => (
<div key={tp.id} className="flex items-center gap-1.5">
<span className={`w-24 shrink-0 truncate text-xs ${i === idx? "font-bold text-sky-500": "text-slate-500 dark:text-slate-400"}`}>
{actual[i]!== undefined? `✔ ${mmss(actual[i])}`: i === idx? t("進行中"): mmss(tp.minutes * 60)}
</span>
<input
className={`${IN} flex-1`}
value={tp.title}
onChange={(e) => setTopics(topics.map((x) => (x.id === tp.id? {...x, title: e.target.value}: x)))}
aria-label={t("議題名")}
/>
<input
type="number"
className={`${IN} w-16`}
value={tp.minutes}
min={1}
onChange={(e) =>
setTopics(topics.map((x) => (x.id === tp.id? {...x, minutes: Math.max(1, Number(e.target.value) || 1)}: x)))
}
aria-label={t("持ち時間（分）")}
/>
<span className="text-xs">{t("分")}</span>
<button
type="button"
className={BTN_DANGER}
onClick={() => setTopics(topics.filter((x) => x.id!== tp.id))}
>
<LucideGlyph name="x" size={13} />
</button>
</div>
))}
</div>
<button
type="button"
className={`${BTN2} mt-2`}
onClick={() => setTopics([...topics, { id: uid("tp"), title: "", minutes: 10}])}
>
{t("＋ 議題を追加")}
</button>
</div>
</div>
);
}

