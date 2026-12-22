import { Fragment, useEffect, useMemo, useState} from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal} from "./shared";
import { t} from "../../lib/i18n";
import "../i18n/pack-daily11";
import { I18nText } from "../../components/I18nText";

/* ---------- daily11 共通の小さな部品（daily10 と同型） ---------- */
const SECT = "text-xs font-semibold tracking-wide text-slate-400";
const ACC: Record<string, { chip: string; grad: string; bar: string}> = {
sky: { chip: "bg-sky-500/15 text-sky-300 ring-sky-400/40", grad: "from-sky-500/20", bar: "bg-sky-500"},
emerald: { chip: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/40", grad: "from-emerald-500/20", bar: "bg-emerald-500"},
amber: { chip: "bg-amber-500/15 text-amber-300 ring-amber-400/40", grad: "from-amber-500/20", bar: "bg-amber-500"},
rose: { chip: "bg-rose-500/15 text-rose-300 ring-rose-400/40", grad: "from-rose-500/20", bar: "bg-rose-500"},
violet: { chip: "bg-violet-500/15 text-violet-300 ring-violet-400/40", grad: "from-violet-500/20", bar: "bg-violet-500"},
};
function Head({ icon, title, sub, acc}: { icon: string; title: string; sub: string; acc: string}) {
const a = ACC[acc]?? ACC.sky;
return (
<div className="flex items-center gap-3">
<div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-xl ring-1 ${a.chip}`}><NamedIcon name={icon} size={20} /></div>
<div className="min-w-0">
<div className={H}>{title}</div>
<div className="truncate text-xs text-slate-400">{sub}</div>
</div>
</div>
);
}
function Kpi({ k, v, acc}: { k: string; v: string; acc: string}) {
const a = ACC[acc]?? ACC.sky;
return (
<div className={`rounded-2xl bg-gradient-to-br ${a.grad} to-transparent bg-slate-800/60 p-3 ring-1 ring-slate-600`}>
<div className="text-[11px] text-slate-400">{k}</div>
<div className="mt-0.5 break-all font-mono text-lg font-semibold leading-tight">{v}</div>
</div>
);
}
function CopyBtn({ text, label}: { text: string; label: string}) {
const [ok, setOk] = useState(false);
return (
<button
className={BTN2}
onClick={async () => {
try {
await navigator.clipboard.writeText(text);
setOk(true);
setTimeout(() => setOk(false), 1500);
} catch { /* clipboard unavailable */}
}}
>
{ok? <I18nText jp={"コピーしました"} />: label}
</button>
);
}

/* ---------------- SWOT分析ボード ---------------- */
type Quad = "strength" | "weakness" | "opportunity" | "threat";
interface SwotItem { id: number; text: string; quad: Quad}
const QUADS: { key: Quad; label: string; acc: string; ring: string}[] = [
{ key: "strength", label: "強み", acc: "emerald", ring: "ring-emerald-500/50"},
{ key: "weakness", label: "弱み", acc: "rose", ring: "ring-rose-500/50"},
{ key: "opportunity", label: "機会", acc: "sky", ring: "ring-sky-500/50"},
{ key: "threat", label: "脅威", acc: "amber", ring: "ring-amber-500/50"},
];
const quadLabel = (q: Quad) => t(QUADS.find((x) => x.key === q)?.label?? q);
export function SwotApp() {
const [items, setItems] = useLocal<SwotItem[]>("webos.swot.items.v1", []);
const [query, setQuery] = useLocal<string>("webos.swot.query.v1", "");
const [form, setForm] = useState<{ text: string; quad: Quad}>({ text: "", quad: "strength"});
const [editId, setEditId] = useState<number | null>(null);
const [importText, setImportText] = useState("");
const [importMsg, setImportMsg] = useState("");
const [lastDeleted, setLastDeleted] = useState<SwotItem | null>(null);

const countOf = (q: Quad) => items.filter((i) => i.quad === q).length;
const qText = query.trim().toLowerCase();
const matches = (i: SwotItem) => !qText || i.text.toLowerCase().includes(qText);
// 検索語に一致する部分をハイライトして返す（絞り込み中だけ見た目が変わる）
const hl = (text: string) => {
if (!qText) return text;
const esc = query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
return text.split(new RegExp(`(${esc})`, "gi")).map((part, ix) => part.toLowerCase() === qText
? <mark key={ix} className="rounded bg-amber-400/40 px-0.5 text-inherit">{part}</mark>
: part);
};
const shownOf = (q: Quad) => items.filter((i) => i.quad === q && matches(i)).length;
const fullText = useMemo(() => QUADS.map((qd) => {
const lines = items.filter((i) => i.quad === qd.key).map((i) => `- ${i.text}`);
return `${quadLabel(qd.key)}\n${lines.length? lines.join("\n"): t("（なし）")}`;
}).join("\n\n"), [items]);
// 2x2のMarkdown表として貼れる形（表計算・ドキュメントへの転記用）
const tableText = useMemo(() => {
const cell = (q: Quad) => {
const lines = items.filter((i) => i.quad === q).map((i) => i.text.replace(/\|/g, "｜"));
return lines.length? lines.join(" / "): t("（なし）");
};
return [
`| ${quadLabel("strength")} | ${quadLabel("weakness")} |`,
"| --- | --- |",
`| ${cell("strength")} | ${cell("weakness")} |`,
`| ${quadLabel("opportunity")} | ${quadLabel("threat")} |`,
"| --- | --- |",
`| ${cell("opportunity")} | ${cell("threat")} |`,
].join("\n");
}, [items]);

const moveItem = (id: number, dir: -1 | 1) => {
setItems((p) => {
const cur = p.find((x) => x.id === id);
if (!cur) return p;
const sibs = p.filter((x) => x.quad === cur.quad);
const pos = sibs.findIndex((x) => x.id === id);
const other = sibs[pos + dir];
if (!other) return p;
const ia = p.findIndex((x) => x.id === id);
const ib = p.findIndex((x) => x.id === other.id);
const next = [...p];
[next[ia], next[ib]] = [next[ib], next[ia]];
return next;
});
};
const save = () => {
const text = form.text.trim();
if (!text) return;
if (editId!== null) {
setItems((p) => p.map((i) => (i.id === editId? {...i, text, quad: form.quad}: i)));
setEditId(null);
} else {
setItems((p) => [...p, { id: Date.now(), text, quad: form.quad}]);
}
setForm({ text: "", quad: form.quad});
};
const loadSample = () => {
const base = Date.now();
setItems([
{ id: base + 1, text: t("経験豊富なメンバーがいる"), quad: "strength"},
{ id: base + 2, text: t("知名度がまだ低い"), quad: "weakness"},
{ id: base + 3, text: t("市場の需要が伸びている"), quad: "opportunity"},
{ id: base + 4, text: t("競合が増えている"), quad: "threat"},
]);
setEditId(null);
};
const doImport = () => {
try {
const parsed = JSON.parse(importText) as SwotItem[];
if (!Array.isArray(parsed)) throw new Error("bad");
const fixed = parsed.filter((i) => i && typeof i.text === "string" && QUADS.some((q) => q.key === i.quad))
.map((i, ix) => ({ id: Date.now() + ix, text: i.text, quad: i.quad}));
if (fixed.length === 0) throw new Error("bad");
setItems(fixed);
setImportText("");
setImportMsg(t("取り込みました"));
} catch {
setImportMsg(t("取り込めませんでした。JSONの形式を確認してください。"));
}
};

return (
<div className={ROOT}>
<Head icon="target" title={t("SWOT分析ボード")} sub={t("強み・弱み・機会・脅威を4象限で整理する")} acc="violet" />
<p className="text-xs text-slate-400">{t("プロジェクトや自分自身の状況を、強み・弱み（内部要因）と機会・脅威（外部要因）の4象限で整理します。項目は追加・編集・削除でき、象限の移動もできます。全体のコピーとJSONでの書き出し・取り込みに対応します。データはこの端末に保存されます。")}</p>
<div className="grid grid-cols-5 gap-2">
<Kpi k={t("全項目")} v={`${items.length}`} acc="violet" />
{QUADS.map((qd) => <Kpi key={qd.key} k={quadLabel(qd.key)} v={`${countOf(qd.key)}`} acc={qd.acc} />)}
</div>
{items.length > 0 && (() => {
const internal = countOf("strength") + countOf("weakness");
const external = countOf("opportunity") + countOf("threat");
const ip = Math.round((internal / items.length) * 100);
return (
<div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
<div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
<span>{t("内部要因")}（{quadLabel("strength")}・{quadLabel("weakness")}）: {internal}{t("件")} ({ip}%)</span>
<span className="ml-auto">{t("外部要因")}（{quadLabel("opportunity")}・{quadLabel("threat")}）: {external}{t("件")} ({100 - ip}%)</span>
</div>
<div className="mt-2 flex h-2 overflow-hidden rounded-full bg-slate-900/80" aria-hidden="true">
<div className="h-full bg-violet-500" style={{ width: `${ip}%`}} />
<div className="h-full bg-sky-500" style={{ width: `${100 - ip}%`}} />
</div>
{internal === 0 && <p className="mt-2 text-xs text-amber-300">{t("内部要因")}が{t("項目がまだありません")}</p>}
{external === 0 && <p className="mt-2 text-xs text-amber-300">{t("外部要因")}が{t("項目がまだありません")}</p>}
</div>
);
})()}
<div className="flex flex-wrap gap-2">
<button className={BTN2} onClick={loadSample}>{t("サンプルを読み込む")}</button>
<CopyBtn text={fullText} label={t("全体をテキストでコピー")} />
<CopyBtn text={tableText} label={t("表形式でコピー")} />
<CopyBtn text={JSON.stringify(items, null, 2)} label={t("JSONをコピー")} />
<input className={`${IN} min-w-40 flex-1`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("項目の内容")} aria-label={t("項目の内容")} />
{query && <button className={BTN2} onClick={() => setQuery("")}>{t("絞り込みを解除")}</button>}
</div>
{qText && <p className="text-xs text-slate-400">{t("表示中")}: {items.filter(matches).length}{t("件")} / {t("全項目")}: {items.length}{t("件")}</p>}
{lastDeleted && (
<div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-800/60 px-3 py-2 ring-1 ring-slate-700">
<span className="min-w-0 flex-1 truncate text-sm">{lastDeleted.text}</span>
<button className={BTN2} onClick={() => { setItems((p) => (p.some((x) => x.id === lastDeleted.id)? p: [...p, lastDeleted])); setLastDeleted(null);}}>{t("元に戻す")}</button>
<button className="shrink-0 text-slate-400" aria-label={t("キャンセル")} onClick={() => setLastDeleted(null)}><LucideGlyph name="x" size={13} /></button>
</div>
)}

<div className="grid gap-3 sm:grid-cols-2">
{QUADS.map((qd) => (
<div key={qd.key} className={`rounded-2xl bg-slate-800/60 p-3 ring-1 ${qd.ring}`}>
<div className="flex items-center gap-2">
<div className={SECT}>{quadLabel(qd.key)}</div>
<span className="ml-auto text-xs text-slate-400">{shownOf(qd.key)}{t("件")}{items.length > 0 && ` (${Math.round((countOf(qd.key) / items.length) * 100)}%)`}</span>
<button className={BTN2} aria-label={t("追加")} title={t("追加")} onClick={() => { setEditId(null); setForm((f) => ({...f, quad: qd.key})); document.getElementById("swot-add-form")?.scrollIntoView({ behavior: "smooth", block: "center"});}}>＋</button>
<CopyBtn text={`${quadLabel(qd.key)}\n${items.filter((i) => i.quad === qd.key).length? items.filter((i) => i.quad === qd.key).map((i) => `- ${i.text}`).join("\n"): t("（なし）")}`} label={t("コピー")} />
</div>
<div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-900/80" aria-hidden="true">
<div className={`h-full ${(ACC[qd.acc]?? ACC.sky).bar}`} style={{ width: `${items.length? Math.round((countOf(qd.key) / items.length) * 100): 0}%`}} />
</div>
<div className="mt-2 flex flex-col gap-1.5">
{items.filter((i) => i.quad === qd.key && matches(i)).map((i) => {
const sibs = items.filter((x) => x.quad === qd.key);
const pos = sibs.findIndex((x) => x.id === i.id);
return (
<div key={i.id} className="flex items-center gap-1 rounded-lg bg-slate-900/60 px-2 py-1.5 ring-1 ring-slate-700">
<span className="min-w-0 flex-1 text-sm">{hl(i.text)}</span>
<button className={BTN2} aria-label={t("上へ移動")} title={t("上へ移動")} disabled={pos <= 0} onClick={() => moveItem(i.id, -1)}><LucideGlyph name="chevron-up" size={14} /></button>
<button className={BTN2} aria-label={t("下へ移動")} title={t("下へ移動")} disabled={pos >= sibs.length - 1} onClick={() => moveItem(i.id, 1)}><LucideGlyph name="chevron-down" size={14} /></button>
<select
className="shrink-0 rounded bg-slate-900 px-1 py-0.5 text-xs text-slate-100 ring-1 ring-slate-600"
value={i.quad}
aria-label={t("象限を移動")}
onChange={(e) => setItems((p) => p.map((x) => (x.id === i.id? {...x, quad: e.target.value as Quad}: x)))}
>
{QUADS.map((q2) => <option key={q2.key} value={q2.key}>{quadLabel(q2.key)}</option>)}
</select>
<button className={BTN2} aria-label={t("追加")} title={t("追加")} onClick={() => setItems((p) => [...p, { id: Math.max(0,...p.map((x) => x.id)) + 1, text: i.text, quad: i.quad}])}>＋</button>
<button className={BTN2} onClick={() => { setEditId(i.id); setForm({ text: i.text, quad: i.quad}); document.getElementById("swot-add-form")?.scrollIntoView({ behavior: "smooth", block: "center"});}}>{t("編集")}</button>
<button className="shrink-0 text-rose-400" aria-label={t("削除")} onClick={() => { if (window.confirm(t("この項目を削除しますか？"))) { setLastDeleted(i); setItems((p) => p.filter((x) => x.id!== i.id)); }}}><LucideGlyph name="x" size={13} /></button>
</div>
);
})}
{shownOf(qd.key) === 0 && <p className="text-xs text-slate-500">{t("項目がまだありません")}</p>}
</div>
</div>
))}
</div>

<div id="swot-add-form" className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-violet-500/50">
<div className={SECT}>{editId!== null? t("項目を編集"): t("項目を追加")}</div>
<div className="mt-2 flex flex-wrap gap-2">
<input className={`${IN} min-w-40 flex-1`} value={form.text} onChange={(e) => setForm((f) => ({...f, text: e.target.value}))} placeholder={t("項目の内容")} onKeyDown={(e) => e.key === "Enter" && save()} />
<select className={`${IN} w-auto`} value={form.quad} onChange={(e) => setForm((f) => ({...f, quad: e.target.value as Quad}))} aria-label={t("象限")}>
{QUADS.map((qd) => <option key={qd.key} value={qd.key}>{quadLabel(qd.key)}</option>)}
</select>
<button className={BTN} onClick={save}>{editId!== null? t("保存"): t("追加")}</button>
{editId!== null && <button className={BTN2} onClick={() => { setEditId(null); setForm({ text: "", quad: "strength"});}}>{t("キャンセル")}</button>}
</div>
</div>

<div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
<div className={SECT}>{t("JSONの取り込み")}</div>
<textarea className={`${IN} mt-2 h-24 w-full font-mono`} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={t("SWOTのJSONを貼り付け")} />
<div className="mt-2 flex items-center gap-2">
<button className={BTN} onClick={doImport} disabled={!importText.trim()}>{t("取り込む")}</button>
{importMsg && <span className="text-xs text-emerald-300">{importMsg}</span>}
</div>
</div>
</div>
);
}

/* ---------------- 年表メーカー ---------------- */
interface TlEntry { id: number; year: number; month: number | null; text: string}
const tlSort = (a: TlEntry, b: TlEntry) => a.year - b.year || (a.month?? 0) - (b.month?? 0) || a.id - b.id;
const tlLabel = (e: TlEntry) => e.month? `${e.year}${t("年")}${e.month}${t("月")}`: `${e.year}${t("年")}`;
const tlGap = (prev: TlEntry, cur: TlEntry) => {
const months = (cur.year - prev.year) * 12 + ((cur.month?? 0) - (prev.month?? 0));
if (months <= 0) return "";
const y = Math.floor(months / 12);
const m = months % 12;
return `+${y? `${y}${t("年")}`: ""}${m? `${m}${t("月")}`: ""}`;
};
// 現在時点から見た経過（過去は「○年前／○年○か月前」、未来は「○年後」）。月が未指定なら年単位のみで出す
const tlAgo = (e: TlEntry) => {
const now = new Date();
if (e.month === null) {
const dy = now.getFullYear() - e.year;
if (dy > 0) return `${dy}${t("年")}${t("前")}`;
if (dy < 0) return `${-dy}${t("年")}${t("後")}`;
return "";
}
const months = (now.getFullYear() - e.year) * 12 + ((now.getMonth() + 1) - e.month);
if (months === 0) return t("今月");
const abs = Math.abs(months);
const y = Math.floor(abs / 12);
const m = abs % 12;
const core = `${y? `${y}${t("年")}`: ""}${m? `${m}${t("月")}`: ""}`;
return months > 0? `${core}${t("前")}`: `${core}${t("後")}`;
};
export function TimelineApp() {
const [entries, setEntries] = useLocal<TlEntry[]>("webos.timeline.entries.v1", []);
const [filter, setFilter] = useLocal<{ from: string; to: string}>("webos.timeline.filter.v1", { from: "", to: ""});
const [query, setQuery] = useLocal<string>("webos.timeline.query.v1", "");
const [desc, setDesc] = useLocal<boolean>("webos.timeline.desc.v1", false);
const [form, setForm] = useState({ year: "", month: "", text: ""});
const [editId, setEditId] = useState<number | null>(null);
const [importText, setImportText] = useState("");
const [importMsg, setImportMsg] = useState("");
const [lastDeleted, setLastDeleted] = useState<TlEntry | null>(null);

const sorted = useMemo(() => [...entries].sort(tlSort), [entries]);
const fromY = parseInt(filter.from, 10);
const toY = parseInt(filter.to, 10);
const qText = query.trim().toLowerCase();
const shown = sorted.filter((e) => (Number.isNaN(fromY) || e.year >= fromY) && (Number.isNaN(toY) || e.year <= toY) && (!qText || e.text.toLowerCase().includes(qText)));
// 年表側にも検索ハイライト（SWOT側の前ラウンド実装とは別アプリ分）
const hl = (text: string) => {
if (!qText) return text;
const esc = query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
return text.split(new RegExp(`(${esc})`, "gi")).map((part, ix) => part.toLowerCase() === qText
? <mark key={ix} className="rounded bg-amber-400/40 px-0.5 text-inherit">{part}</mark>
: part);
};
const ordered = desc? [...shown].reverse(): shown;
const copyText = useMemo(() => ordered.map((e) => `${tlLabel(e)}：${e.text}`).join("\n"), [ordered]);

const save = () => {
const year = parseInt(form.year, 10);
const text = form.text.trim();
if (Number.isNaN(year) ||!text) return;
const monthRaw = parseInt(form.month, 10);
const month = Number.isNaN(monthRaw)? null: Math.min(12, Math.max(1, monthRaw));
if (editId!== null) {
setEntries((p) => p.map((e) => (e.id === editId? {...e, year, month, text}: e)));
setEditId(null);
} else {
setEntries((p) => [...p, { id: Date.now(), year, month, text}]);
}
setForm({ year: "", month: "", text: ""});
};
const loadSample = () => {
const base = Date.now();
setEntries([
{ id: base + 1, year: 2019, month: 4, text: t("プロジェクトを開始")},
{ id: base + 2, year: 2021, month: null, text: t("初めての大きな成果")},
{ id: base + 3, year: 2023, month: 10, text: t("チームが拡大")},
{ id: base + 4, year: 2025, month: 1, text: t("新しい目標を設定")},
]);
setEditId(null);
};
const doImport = () => {
try {
const parsed = JSON.parse(importText) as TlEntry[];
if (!Array.isArray(parsed)) throw new Error("bad");
const fixed = parsed.filter((e) => e && typeof e.text === "string" && e.text.trim()!== "" && typeof e.year === "number" && Number.isFinite(e.year))
.map((e, ix) => ({ id: Date.now() + ix, year: Math.trunc(e.year), month: typeof e.month === "number" && e.month >= 1 && e.month <= 12? Math.trunc(e.month): null, text: e.text}));
if (fixed.length === 0) throw new Error("bad");
setEntries(fixed);
setImportText("");
setImportMsg(t("取り込みました"));
setEditId(null);
} catch {
setImportMsg(t("取り込めませんでした。JSONの形式を確認してください。"));
}
};

return (
<div className={ROOT}>
<Head icon="clock" title={t("年表メーカー")} sub={t("出来事を年代順に並べて年表にする")} acc="sky" />
<p className="text-xs text-slate-400">{t("年（西暦、任意で月）と出来事を登録すると、年代順にソートされた縦型タイムラインで表示します。年代範囲で絞り込むこともでき、表示中の年表はテキストとしてコピーできます。データはこの端末に保存されます。")}</p>
<div className="grid grid-cols-3 gap-2">
<Kpi k={t("全エントリ")} v={`${entries.length}`} acc="sky" />
<Kpi k={t("表示中")} v={`${shown.length}`} acc="sky" />
<Kpi k={t("年代の幅")} v={sorted.length? `${sorted[0].year}–${sorted[sorted.length - 1].year}`: "—"} acc="sky" />
</div>
<div className="flex flex-wrap gap-2">
<button className={BTN2} onClick={loadSample}>{t("サンプルを読み込む")}</button>
<CopyBtn text={copyText} label={t("年表をテキストでコピー")} />
<CopyBtn text={JSON.stringify(entries, null, 2)} label={t("JSONをコピー")} />
<button className={BTN2} onClick={() => setDesc((d) => !d)}>{desc? t("古い順で表示"): t("新しい順で表示")}</button>
</div>

<div id="timeline-add-form" className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-sky-500/50">
<div className={SECT}>{editId!== null? t("出来事を編集"): t("出来事を追加")}</div>
<div className="mt-2 flex flex-wrap items-end gap-2">
<label className={LBL}>{t("年（西暦）")}
<input className={`${IN} w-28`} type="number" value={form.year} onChange={(e) => setForm((f) => ({...f, year: e.target.value}))} placeholder="2024" />
</label>
<label className={LBL}>{t("月（任意）")}
<input className={`${IN} w-20`} type="number" min={1} max={12} value={form.month} onChange={(e) => setForm((f) => ({...f, month: e.target.value}))} placeholder="4" />
</label>
<label className={`${LBL} min-w-40 flex-1`}>{t("出来事")}
<input className={IN} value={form.text} onChange={(e) => setForm((f) => ({...f, text: e.target.value}))} placeholder={t("出来事の内容")} onKeyDown={(e) => e.key === "Enter" && save()} />
</label>
<button className={BTN} onClick={save}>{editId!== null? t("保存"): t("追加")}</button>
{editId!== null && <button className={BTN2} onClick={() => { setEditId(null); setForm({ year: "", month: "", text: ""});}}>{t("キャンセル")}</button>}
</div>
</div>

<div className="flex flex-wrap items-end gap-2">
<label className={LBL}>{t("開始年")}
<input className={`${IN} w-28`} type="number" value={filter.from} onChange={(e) => setFilter((f) => ({...f, from: e.target.value}))} placeholder="1900" />
</label>
<span className="pb-2 text-slate-400">〜</span>
<label className={LBL}>{t("終了年")}
<input className={`${IN} w-28`} type="number" value={filter.to} onChange={(e) => setFilter((f) => ({...f, to: e.target.value}))} placeholder="2100" />
</label>
<label className={`${LBL} min-w-40 flex-1`}>{t("出来事")}
<input className={IN} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("出来事の内容")} />
</label>
{(filter.from || filter.to || query) && <button className={BTN2} onClick={() => { setFilter({ from: "", to: ""}); setQuery("");}}>{t("絞り込みを解除")}</button>}
</div>

{lastDeleted && (
<div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-800/60 px-3 py-2 ring-1 ring-slate-700">
<span className="min-w-0 flex-1 truncate text-sm">{tlLabel(lastDeleted)}：{lastDeleted.text}</span>
<button className={BTN2} onClick={() => { setEntries((p) => (p.some((x) => x.id === lastDeleted.id)? p: [...p, lastDeleted])); setLastDeleted(null);}}>{t("元に戻す")}</button>
<button className="shrink-0 text-slate-400" aria-label={t("キャンセル")} onClick={() => setLastDeleted(null)}><LucideGlyph name="x" size={13} /></button>
</div>
)}

{(() => {
const decades = [...new Set(sorted.map((e) => Math.floor(e.year / 10) * 10))].sort((a, b) => a - b);
if (decades.length < 2) return null;
return (
<div className="flex flex-wrap items-center gap-2">
<span className={SECT}>{t("年代")}</span>
{decades.map((d) => {
const active = filter.from === String(d) && filter.to === String(d + 9);
const n = sorted.filter((e) => e.year >= d && e.year <= d + 9).length;
return (
<button key={d} className={active? BTN: BTN2} aria-pressed={active} onClick={() => setFilter(active? { from: "", to: ""}: { from: String(d), to: String(d + 9)})}>
{d}{t("年代")} ({n}{t("件")})
</button>
);
})}
</div>
);
})()}

<div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
{shown.length === 0 && <p className="text-sm text-slate-400">{t("表示できる出来事がありません。上のフォームから追加するか、サンプルを読み込んでください。")}</p>}
<div className="flex flex-col">
{ordered.map((e, ix) => {
const decade = Math.floor(e.year / 10) * 10;
const showDecade = ix === 0 || Math.floor(ordered[ix - 1].year / 10) * 10!== decade;
return (
<Fragment key={e.id}>
{showDecade && <div className="pb-2 pt-1 text-xs font-semibold tracking-wide text-sky-300 first:pt-0">{decade}{t("年代")} ({ordered.filter((x) => Math.floor(x.year / 10) * 10 === decade).length}{t("件")})</div>}
<div className="relative flex gap-3 pb-4 last:pb-0">
{ix < ordered.length - 1 && <span className="absolute left-[7px] top-5 h-full w-px bg-sky-500/40" aria-hidden="true" />}
<span className="relative z-10 mt-1.5 h-3.5 w-3.5 shrink-0 rounded-full bg-sky-500 ring-2 ring-sky-300/50" aria-hidden="true" />
<div className="min-w-0 flex-1 rounded-xl bg-slate-900/60 px-3 py-2 ring-1 ring-slate-700">
<div className="flex flex-wrap items-center gap-2">
<span className="font-mono font-bold text-sky-300">{tlLabel(e)}</span>
{ix > 0 && tlGap(desc? e: ordered[ix - 1], desc? ordered[ix - 1]: e) && <span className="shrink-0 rounded-full bg-sky-500/15 px-2 py-0.5 text-xs text-sky-200 ring-1 ring-sky-400/40">{tlGap(desc? e: ordered[ix - 1], desc? ordered[ix - 1]: e)}</span>}
{tlAgo(e) && <span className="shrink-0 rounded-full bg-slate-700/60 px-2 py-0.5 text-xs text-slate-300 ring-1 ring-slate-600">{tlAgo(e)}</span>}
<span className="min-w-0 flex-1 text-sm">{hl(e.text)}</span>
<button className={BTN2} aria-label={t("追加")} title={t("追加")} onClick={() => setEntries((p) => [...p, { id: Math.max(0,...p.map((x) => x.id)) + 1, year: e.year, month: e.month, text: e.text}])}>＋</button>
<button className={BTN2} onClick={() => { setEditId(e.id); setForm({ year: String(e.year), month: e.month? String(e.month): "", text: e.text}); document.getElementById("timeline-add-form")?.scrollIntoView({ behavior: "smooth", block: "center"});}}>{t("編集")}</button>
<button className="text-rose-400" aria-label={t("削除")} onClick={() => { if (window.confirm(t("この出来事を削除しますか？"))) { setLastDeleted(e); setEntries((p) => p.filter((x) => x.id!== e.id)); }}}><LucideGlyph name="x" size={13} /></button>
</div>
</div>
</div>
</Fragment>
);
})}
</div>
</div>

<div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
<div className={SECT}>{t("JSONの取り込み")}</div>
<textarea className={`${IN} mt-2 h-24 w-full font-mono`} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={t("JSONの取り込み")} />
<div className="mt-2 flex items-center gap-2">
<button className={BTN} onClick={doImport} disabled={!importText.trim()}>{t("取り込む")}</button>
{importMsg && <span className="text-xs text-emerald-300">{importMsg}</span>}
</div>
</div>
</div>
);
}

/* ---------------- タイムブロッキング ---------------- */
interface TbBlock { id: number; start: string; end: string; title: string; color: string}
const TB_COLORS = ["#38bdf8", "#34d399", "#fbbf24", "#fb7185", "#a78bfa", "#94a3b8"];
const toMin = (hhmm: string) => {
const [h, m] = hhmm.split(":").map((x) => parseInt(x, 10));
return (h || 0) * 60 + (m || 0);
};
const fmtDur = (min: number) => `${Math.floor(min / 60)}${t("時間")}${min % 60? ` ${min % 60}${t("分")}`: ""}`;
const fmtClock = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const TB_PRESETS: Record<"weekday" | "weekend", Omit<TbBlock, "id">[]> = {
weekday: [
{ start: "07:00", end: "08:00", title: "朝の準備", color: "#fbbf24"},
{ start: "09:00", end: "12:00", title: "集中作業", color: "#38bdf8"},
{ start: "12:00", end: "13:00", title: "昼休み", color: "#34d399"},
{ start: "13:00", end: "17:00", title: "午後の作業", color: "#a78bfa"},
],
weekend: [
{ start: "09:00", end: "10:00", title: "ゆっくり朝食", color: "#fbbf24"},
{ start: "10:00", end: "12:00", title: "外出・買い物", color: "#38bdf8"},
{ start: "15:00", end: "17:00", title: "自由時間", color: "#34d399"},
],
};
export function TimeblockApp() {
const [blocks, setBlocks] = useLocal<TbBlock[]>("webos.timeblock.blocks.v1", []);
const [templates, setTemplates] = useLocal<Partial<Record<"weekday" | "weekend", TbBlock[]>>>("webos.timeblock.templates.v1", {});
const [form, setForm] = useState({ start: "09:00", end: "10:00", title: "", color: TB_COLORS[0]});
const [editId, setEditId] = useState<number | null>(null);
const [importText, setImportText] = useState("");
const [importMsg, setImportMsg] = useState("");
const [query, setQuery] = useLocal<string>("webos.timeblock.query.v1", "");
const [lastDeleted, setLastDeleted] = useState<TbBlock | null>(null);
const [nowMin, setNowMin] = useState(() => { const d = new Date(); return d.getHours() * 60 + d.getMinutes();});
useEffect(() => {
const id = setInterval(() => { const d = new Date(); setNowMin(d.getHours() * 60 + d.getMinutes());}, 30000);
return () => clearInterval(id);
}, []);

const sorted = useMemo(() => [...blocks].sort((a, b) => toMin(a.start) - toMin(b.start)), [blocks]);
// 重なった時間帯は二重に数えないよう、区間を結合してから合計する
const totalMin = useMemo(() => {
let total = 0;
let curS = -1;
let curE = -1;
for (const b of sorted) {
const s = toMin(b.start);
const e = toMin(b.end);
if (e <= s) continue;
if (curS < 0) { curS = s; curE = e; }
else if (s <= curE) { if (e > curE) curE = e; }
else { total += curE - curS; curS = s; curE = e; }
}
if (curS >= 0) total += curE - curS;
return total;
}, [sorted]);
const freeMin = Math.max(0, 24 * 60 - totalMin);
const current = sorted.find((b) => toMin(b.start) <= nowMin && nowMin < toMin(b.end));
const next = sorted.find((b) => toMin(b.start) > nowMin);
const gaps = useMemo(() => {
const out: { start: number; end: number}[] = [];
if (sorted.length === 0) return out;
let cur = 0;
for (const b of sorted) {
const s = toMin(b.start);
const e = toMin(b.end);
if (s > cur) out.push({ start: cur, end: s});
if (e > cur) cur = e;
}
if (cur < 24 * 60) out.push({ start: cur, end: 24 * 60});
return out;
}, [sorted]);
const overlaps = useMemo(() => {
const out: { a: TbBlock; b: TbBlock}[] = [];
for (let i = 0; i < sorted.length; i++) {
for (let j = i + 1; j < sorted.length; j++) {
if (toMin(sorted[j].start) < toMin(sorted[i].end) && toMin(sorted[i].start) < toMin(sorted[j].end)) out.push({ a: sorted[i], b: sorted[j]});
}
}
return out;
}, [sorted]);
const overlapIds = useMemo(() => new Set(overlaps.flatMap((o) => [o.a.id, o.b.id])), [overlaps]);
const copyText = useMemo(() => sorted.map((b) => `${b.start}–${b.end} ${b.title}`).join("\n"), [sorted]);
const qText = query.trim().toLowerCase();
const shownBlocks = qText? sorted.filter((b) => b.title.toLowerCase().includes(qText)): sorted;

const save = () => {
const title = form.title.trim();
if (!title || toMin(form.end) <= toMin(form.start)) return;
if (editId!== null) {
setBlocks((p) => p.map((b) => (b.id === editId? {...b,...form, title}: b)));
setEditId(null);
} else {
setBlocks((p) => [...p, { id: Date.now(),...form, title}]);
}
setForm((f) => ({...f, title: ""}));
};
const applyTemplate = (key: "weekday" | "weekend") => {
const src = templates[key]?? TB_PRESETS[key].map((b, ix) => ({...b, id: ix + 1}));
const base = Date.now();
setBlocks(src.map((b, ix) => ({...b, id: base + ix})));
setEditId(null);
};
const saveTemplate = (key: "weekday" | "weekend") => setTemplates((p) => ({...p, [key]: blocks}));
const doImport = () => {
try {
const parsed = JSON.parse(importText) as TbBlock[];
if (!Array.isArray(parsed)) throw new Error("bad");
const timeOk = (s: unknown) => typeof s === "string" && /^\d{1,2}:\d{2}$/.test(s);
const fixed = parsed.filter((b) => b && typeof b.title === "string" && b.title.trim()!== "" && timeOk(b.start) && timeOk(b.end) && toMin(b.end) > toMin(b.start))
.map((b, ix) => ({ id: Date.now() + ix, start: b.start, end: b.end, title: b.title, color: TB_COLORS.includes(b.color)? b.color: TB_COLORS[0]}));
if (fixed.length === 0) throw new Error("bad");
setBlocks(fixed);
setImportText("");
setImportMsg(t("取り込みました"));
setEditId(null);
} catch {
setImportMsg(t("取り込めませんでした。JSONの形式を確認してください。"));
}
};
const shiftBlock = (b: TbBlock, delta: number) => {
const s = toMin(b.start);
const e = toMin(b.end);
const d = Math.max(-s, Math.min(24 * 60 - 1 - e, delta));
if (d === 0) return;
setBlocks((p) => p.map((x) => (x.id === b.id? {...x, start: fmtClock(s + d), end: fmtClock(e + d)}: x)));
};
// 開始は固定したまま終了だけを15分単位で延ばす／縮める（長さの調整）
const resizeBlock = (b: TbBlock, delta: number) => {
const s = toMin(b.start);
const e = toMin(b.end);
const ne = Math.max(s + 15, Math.min(24 * 60 - 1, e + delta));
if (ne === e) return;
setBlocks((p) => p.map((x) => (x.id === b.id? {...x, end: fmtClock(ne)}: x)));
};

return (
<div className={ROOT}>
<Head icon="calendar-days" title={t("タイムブロッキング")} sub={t("1日の予定を時間ブロックで設計する")} acc="amber" />
<p className="text-xs text-slate-400">{t("1日の時間割をブロックで組み立てます。合計時間と空き時間は自動で計算され、今の時刻を含むブロックはハイライトされます。平日・休日のテンプレートとして保存・切り替えもできます。データはこの端末に保存されます。")}</p>
<div className="grid grid-cols-4 gap-2">
<Kpi k={t("ブロック数")} v={`${blocks.length}`} acc="amber" />
<Kpi k={t("予定の合計")} v={fmtDur(totalMin)} acc="amber" />
<Kpi k={t("空き時間")} v={fmtDur(freeMin)} acc="amber" />
<Kpi k={t("現在のブロック")} v={current? current.title: t("（なし）")} acc="amber" />
</div>
{next && (
<div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-800/60 px-3 py-2 ring-1 ring-slate-700">
<span className={SECT}>{t("次のブロック")}</span>
<span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ backgroundColor: next.color}} aria-hidden="true" />
<span className="font-mono text-sm">{next.start}–{next.end}</span>
<span className="min-w-0 flex-1 truncate font-medium">{next.title}</span>
<span className="text-xs text-slate-400">{t("あと")} {fmtDur(toMin(next.start) - nowMin)}</span>
</div>
)}
{current && (
<div className="rounded-2xl bg-slate-800/60 px-3 py-2 ring-1 ring-amber-400/50">
<div className="flex flex-wrap items-center gap-2">
<span className={SECT}>{t("現在のブロック")}</span>
<span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ backgroundColor: current.color}} aria-hidden="true" />
<span className="font-mono text-sm">{current.start}–{current.end}</span>
<span className="min-w-0 flex-1 truncate font-medium">{current.title}</span>
<span className="text-xs text-slate-400">{t("あと")} {fmtDur(Math.max(0, toMin(current.end) - nowMin))}</span>
</div>
<div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-900/80" aria-hidden="true">
<div className="h-full" style={{ width: `${Math.min(100, Math.max(0, Math.round(((nowMin - toMin(current.start)) / Math.max(1, toMin(current.end) - toMin(current.start))) * 100)))}%`, backgroundColor: current.color}} />
</div>
</div>
)}
<div className="h-3 overflow-hidden rounded-full bg-slate-800 ring-1 ring-slate-700">
<div className="h-full bg-amber-500" style={{ width: `${Math.min(100, Math.round((totalMin / 1440) * 100))}%`}} />
</div>

<div>
<div className="relative h-8 overflow-hidden rounded-xl bg-slate-800 ring-1 ring-slate-700">
{sorted.map((b) => (
<div key={b.id} className="absolute bottom-1 top-1 rounded" style={{ left: `${(toMin(b.start) / 1440) * 100}%`, width: `${Math.max(1, ((toMin(b.end) - toMin(b.start)) / 1440) * 100)}%`, backgroundColor: b.color}} title={`${b.start}–${b.end} ${b.title}`} />
))}
<div className="absolute bottom-0 top-0 w-0.5 bg-white/90" style={{ left: `${(nowMin / 1440) * 100}%`}} title={t("現在のブロック")} aria-hidden="true" />
</div>
<div className="mt-1 flex justify-between text-[10px] text-slate-500" aria-hidden="true">
{[0, 360, 720, 1080, 1439].map((m) => <span key={m} className="font-mono">{fmtClock(m)}</span>)}
</div>
</div>

{overlaps.length > 0 && (
<div className="rounded-2xl bg-rose-500/10 p-3 ring-1 ring-rose-500/50">
<div className={SECT}>{t("時間が重なっているブロックがあります")}</div>
<div className="mt-2 flex flex-col gap-1.5">
{overlaps.map((o) => (
<div key={`${o.a.id}-${o.b.id}`} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-900/60 px-3 py-2 text-sm ring-1 ring-rose-500/40">
<span className="font-mono">{o.a.start}–{o.a.end}</span>
<span className="min-w-0 flex-1 truncate">{o.a.title}</span>
<span className="font-mono">{o.b.start}–{o.b.end}</span>
<span className="min-w-0 flex-1 truncate">{o.b.title}</span>
</div>
))}
</div>
</div>
)}

<div className="flex flex-wrap items-center gap-2">
<span className={SECT}>{t("テンプレート")}</span>
<button className={BTN2} onClick={() => applyTemplate("weekday")}>{t("平日を適用")}</button>
<button className={BTN2} onClick={() => applyTemplate("weekend")}>{t("休日を適用")}</button>
<button className={BTN2} onClick={() => saveTemplate("weekday")}>{t("今を平日として保存")}</button>
<button className={BTN2} onClick={() => saveTemplate("weekend")}>{t("今を休日として保存")}</button>
<CopyBtn text={copyText} label={t("時間割をテキストでコピー")} />
<CopyBtn text={JSON.stringify(blocks, null, 2)} label={t("JSONをコピー")} />
</div>
<p className="text-xs text-slate-500">{t("テンプレートを保存していない場合は、内蔵の平日・休日プリセットが適用されます。")}</p>

<div id="timeblock-add-form" className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-amber-500/50">
<div className={SECT}>{editId!== null? t("ブロックを編集"): t("ブロックを追加")}</div>
<div className="mt-2 flex flex-wrap items-end gap-2">
<label className={LBL}>{t("開始")}
<input className={`${IN} w-28`} type="time" value={form.start} onChange={(e) => setForm((f) => ({...f, start: e.target.value}))} />
</label>
<label className={LBL}>{t("終了")}
<input className={`${IN} w-28`} type="time" value={form.end} onChange={(e) => setForm((f) => ({...f, end: e.target.value}))} />
</label>
<label className={`${LBL} min-w-32 flex-1`}>{t("タイトル")}
<input className={IN} value={form.title} onChange={(e) => setForm((f) => ({...f, title: e.target.value}))} placeholder={t("予定の名前")} onKeyDown={(e) => e.key === "Enter" && save()} />
</label>
<label className={LBL}>{t("色")}
<span className="flex gap-1 pb-1">
{TB_COLORS.map((c) => (
<button key={c} type="button" aria-label={c} className={`h-6 w-6 rounded-full ring-2 ${form.color === c? "ring-white": "ring-transparent"}`} style={{ backgroundColor: c}} onClick={() => setForm((f) => ({...f, color: c}))} />
))}
</span>
</label>
<button className={BTN} onClick={save}>{editId!== null? t("保存"): t("追加")}</button>
{editId!== null && <button className={BTN2} onClick={() => { setEditId(null); setForm({ start: "09:00", end: "10:00", title: "", color: TB_COLORS[0]});}}>{t("キャンセル")}</button>}
</div>
{toMin(form.end) <= toMin(form.start) && <p className="mt-1 text-xs text-rose-300">{t("終了時刻は開始時刻より後にしてください。")}</p>}
</div>

<div className="flex flex-wrap gap-2">
<input className={`${IN} min-w-40 flex-1`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("予定の名前")} aria-label={t("タイトル")} />
{query && <button className={BTN2} onClick={() => setQuery("")}>{t("絞り込みを解除")}</button>}
</div>
{qText && <p className="text-xs text-slate-400">{t("表示中")}: {shownBlocks.length}{t("件")} / {t("ブロック数")}: {blocks.length}{t("件")}</p>}

{lastDeleted && (
<div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-800/60 px-3 py-2 ring-1 ring-slate-700">
<span className="font-mono text-sm">{lastDeleted.start}–{lastDeleted.end}</span>
<span className="min-w-0 flex-1 truncate text-sm">{lastDeleted.title}</span>
<button className={BTN2} onClick={() => { setBlocks((p) => (p.some((x) => x.id === lastDeleted.id)? p: [...p, lastDeleted])); setLastDeleted(null);}}>{t("元に戻す")}</button>
<button className="shrink-0 text-slate-400" aria-label={t("キャンセル")} onClick={() => setLastDeleted(null)}><LucideGlyph name="x" size={13} /></button>
</div>
)}

<div className="flex flex-col gap-1.5">
{shownBlocks.map((b) => {
const isNow = toMin(b.start) <= nowMin && nowMin < toMin(b.end);
return (
<div key={b.id} className={`flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 ring-1 ${isNow? "bg-amber-500/15 ring-2 ring-amber-400": overlapIds.has(b.id)? "bg-rose-500/10 ring-rose-500/60": "bg-slate-800/60 ring-slate-700"}`}>
<span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ backgroundColor: b.color}} aria-hidden="true" />
<span className="font-mono text-sm">{b.start}–{b.end}</span>
<span className="min-w-0 flex-1 truncate font-medium">{b.title}</span>
<span className="text-xs text-slate-400">{fmtDur(Math.max(0, toMin(b.end) - toMin(b.start)))}</span>
{isNow && <span className="rounded-full bg-amber-500/25 px-2 py-0.5 text-xs font-semibold text-amber-200 ring-1 ring-amber-400/50">{t("進行中")}</span>}
<button className={BTN2} aria-label={`-15${t("分")}`} title={`-15${t("分")}`} disabled={toMin(b.start) <= 0} onClick={() => shiftBlock(b, -15)}>-15{t("分")}</button>
<button className={BTN2} aria-label={`+15${t("分")}`} title={`+15${t("分")}`} disabled={toMin(b.end) >= 24 * 60 - 1} onClick={() => shiftBlock(b, 15)}>+15{t("分")}</button>
<button className={BTN2} aria-label={t("短縮")} title={`${t("短縮")} -15${t("分")}`} disabled={toMin(b.end) - toMin(b.start) <= 15} onClick={() => resizeBlock(b, -15)}>{t("短縮")}</button>
<button className={BTN2} aria-label={t("延長")} title={`${t("延長")} +15${t("分")}`} disabled={toMin(b.end) >= 24 * 60 - 1} onClick={() => resizeBlock(b, 15)}>{t("延長")}</button>
<button className={BTN2} aria-label={t("追加")} title={t("追加")} onClick={() => setBlocks((p) => [...p, {...b, id: Math.max(0,...p.map((x) => x.id)) + 1}])}>＋</button>
<button className={BTN2} onClick={() => { setEditId(b.id); setForm({ start: b.start, end: b.end, title: b.title, color: b.color}); document.getElementById("timeblock-add-form")?.scrollIntoView({ behavior: "smooth", block: "center"});}}>{t("編集")}</button>
<button className="text-rose-400" aria-label={t("削除")} onClick={() => { if (window.confirm(t("このブロックを削除しますか？"))) { setLastDeleted(b); setBlocks((p) => p.filter((x) => x.id!== b.id)); }}}><LucideGlyph name="x" size={13} /></button>
</div>
);
})}
{blocks.length === 0 && <p className="text-sm text-slate-400">{t("ブロックがまだありません。上のフォームから追加するか、テンプレートを適用してください。")}</p>}
{blocks.length > 0 && shownBlocks.length === 0 && <p className="text-sm text-slate-400">{t("（なし）")}</p>}
</div>

{sorted.length >= 2 && (
<div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
<div className={SECT}>{t("空き時間")}</div>
{gaps.length === 0 && <p className="mt-2 text-xs text-slate-500">{t("（なし）")}</p>}
<div className="mt-2 flex flex-col gap-1.5">
{gaps.map((g) => (
<div key={g.start} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-900/60 px-3 py-2 ring-1 ring-slate-700">
<span className="font-mono text-sm">{fmtClock(g.start)}–{fmtClock(g.end)}</span>
<span className="ml-auto text-xs text-slate-400">{fmtDur(g.end - g.start)}</span>
<button className={BTN2} onClick={() => { setEditId(null); setForm((f) => ({...f, start: fmtClock(g.start), end: fmtClock(Math.min(g.end, 23 * 60 + 59))})); document.getElementById("timeblock-add-form")?.scrollIntoView({ behavior: "smooth", block: "center"});}}>{t("追加")}</button>
</div>
))}
</div>
</div>
)}

<div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
<div className={SECT}>{t("JSONの取り込み")}</div>
<textarea className={`${IN} mt-2 h-24 w-full font-mono`} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={t("JSONの取り込み")} />
<div className="mt-2 flex items-center gap-2">
<button className={BTN} onClick={doImport} disabled={!importText.trim()}>{t("取り込む")}</button>
{importMsg && <span className="text-xs text-emerald-300">{importMsg}</span>}
</div>
</div>
</div>
);
}
