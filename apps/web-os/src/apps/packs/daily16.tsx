import { useMemo, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily16";
import { I18nText } from "../../components/I18nText";

/* ---------- daily16 共通部品（daily15 と同型） ---------- */
const SECT = "text-xs font-semibold tracking-wide text-slate-400";
const ACC: Record<string, { chip: string; grad: string; bar: string }> = {
  sky: { chip: "bg-sky-500/15 text-sky-300 ring-sky-400/40", grad: "from-sky-500/20", bar: "bg-sky-500" },
  emerald: { chip: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/40", grad: "from-emerald-500/20", bar: "bg-emerald-500" },
  amber: { chip: "bg-amber-500/15 text-amber-300 ring-amber-400/40", grad: "from-amber-500/20", bar: "bg-amber-500" },
  rose: { chip: "bg-rose-500/15 text-rose-300 ring-rose-400/40", grad: "from-rose-500/20", bar: "bg-rose-500" },
  violet: { chip: "bg-violet-500/15 text-violet-300 ring-violet-400/40", grad: "from-violet-500/20", bar: "bg-violet-500" },
};
function Head({ icon, title, sub, acc }: { icon: string; title: string; sub: string; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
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
function Kpi({ k, v, acc }: { k: string; v: string; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return (
    <div className={`rounded-2xl bg-gradient-to-br ${a.grad} to-transparent bg-slate-800/60 p-3 ring-1 ring-slate-600`}>
      <div className="text-[11px] text-slate-400">{k}</div>
      <div className="mt-0.5 break-all font-mono text-lg font-semibold leading-tight">{v}</div>
    </div>
  );
}
function CopyBtn({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button className={BTN2} onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); } catch { /* clipboard unavailable */ } }}>
      {ok ? <I18nText jp={"コピーしました"} /> : label}
    </button>
  );
}
const pad2 = (n: number) => String(n).padStart(2, "0");
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const fmtN = (n: number, d = 0) => n.toLocaleString("ja-JP", { minimumFractionDigits: 0, maximumFractionDigits: d });
const addDays = (dateStr: string, days: number) => { const d = new Date(`${dateStr}T00:00:00`); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const daysUntil = (dateStr: string) => { const a = new Date(`${todayStr()}T00:00:00`).getTime(); const b = new Date(`${dateStr}T00:00:00`).getTime(); return Math.round((b - a) / 86400000); };
const fmtDur = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const r = s % 60;
  if (h > 0) return `${h}${t("時間")}${m}${t("分")}${r}${t("秒")}`;
  if (m > 0) return `${m}${t("分")}${r}${t("秒")}`;
  return `${r}${t("秒")}`;
};

/* ---------------- 編み物カウンター ---------------- */
interface KnitProject { id: number; name: string; target: number; rows: number; stitches: number; memo: string }

export function KnitcounterApp() {
  const [projects, setProjects] = useLocal<KnitProject[]>("webos.knitcounter.projects.v1", []);
  const [selId, setSelId] = useState<number | null>(null);
  const [form, setForm] = useState({ name: "", target: "100" });
  const sel = projects.find((p) => p.id === selId) ?? projects[0];
  const totalRows = projects.reduce((s, p) => s + p.rows, 0);
  const totalStitches = projects.reduce((s, p) => s + p.stitches, 0);
  const doneCount = projects.filter((p) => p.target > 0 && p.rows >= p.target).length;
  const summary = useMemo(() => [
    t("編み物カウンター"),
    `${t("プロジェクト数")}：${projects.length}`,
    `${t("合計段数")}：${fmtN(totalRows)}`,
    ...projects.map((p) => `${p.name}：${fmtN(p.rows)} / ${fmtN(p.target)} ${t("段")}（${t("目数")} ${fmtN(p.stitches)}）`),
  ].join("\n"), [projects, totalRows]);
  const patch = (id: number, fn: (p: KnitProject) => KnitProject) => setProjects((prev) => prev.map((p) => (p.id === id ? fn(p) : p)));
  const addProject = () => {
    const name = form.name.trim();
    if (!name) return;
    const target = Math.max(0, parseInt(form.target) || 0);
    const np: KnitProject = { id: Date.now(), name, target, rows: 0, stitches: 0, memo: "" };
    setProjects((p) => [...p, np]);
    setSelId(np.id);
    setForm({ name: "", target: "100" });
  };
  const duplicateProject = (src: KnitProject) => {
    let n = 2;
    let name = `${src.name} ${n}`;
    while (projects.some((p) => p.name === name)) { n += 1; name = `${src.name} ${n}`; }
    const np: KnitProject = { ...src, id: Date.now(), name, rows: 0, stitches: 0 };
    setProjects((p) => [...p, np]);
    setSelId(np.id);
  };
  const pct = sel && sel.target > 0 ? Math.min(100, (sel.rows / sel.target) * 100) : 0;
  const counter = (label: string, value: number, onDelta: (d: number) => void, onReset: () => void) => (
    <div className="rounded-2xl bg-slate-900/60 p-3 ring-1 ring-slate-700">
      <div className="text-center text-xs text-slate-400">{label}</div>
      <div className="my-1 text-center font-mono text-4xl font-bold">{fmtN(value)}</div>
      <div className="flex flex-wrap justify-center gap-1.5">
        <button className={BTN2} onClick={() => onDelta(-10)}>-10</button>
        <button className={BTN2} onClick={() => onDelta(-1)}>-1</button>
        <button className={BTN} onClick={() => onDelta(1)}>+1</button>
        <button className={BTN} onClick={() => onDelta(10)}>+10</button>
        <button className={BTN2} onClick={onReset}>{t("リセット")}</button>
      </div>
    </div>
  );
  return (
    <div className={ROOT}>
      <Head icon="🧶" title={t("編み物カウンター")} sub={t("段数と目数を数えてプロジェクトの進捗を管理")} acc="rose" />
      <p className="text-xs text-slate-400">{t("編み物のプロジェクトごとに段数と目数を数えます。目標段数を設定すると進捗バーで残りが分かり、プロジェクトごとのメモも残せます。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi k={t("プロジェクト数")} v={fmtN(projects.length)} acc="rose" />
        <Kpi k={t("合計段数")} v={fmtN(totalRows)} acc="rose" />
        <Kpi k={t("合計目数")} v={fmtN(totalStitches)} acc="rose" />
        <Kpi k={t("目標達成")} v={`${doneCount} / ${projects.length}`} acc="rose" />
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("プロジェクトを追加")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("プロジェクト名")}<input className={IN} value={form.name} placeholder={t("例：セーター")} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></label>
          <label className={LBL}>{t("目標段数")}<input className={`${IN} w-24`} type="number" min={0} value={form.target} onChange={(e) => setForm((f) => ({ ...f, target: e.target.value }))} /></label>
          <button className={BTN} onClick={addProject}>{t("追加する")}</button>
          {projects.length > 0 && <CopyBtn text={summary} label={t("集計をテキストでコピー")} />}
        </div>
      </div>
      {projects.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {projects.map((p) => (
            <button key={p.id} className={`rounded-full px-3 py-1.5 text-xs ring-1 ${sel && p.id === sel.id ? "bg-rose-600 text-white ring-rose-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => setSelId(p.id)}>
              {p.name}（{fmtN(p.rows)}{p.target > 0 ? `/${fmtN(p.target)}` : ""}）
            </button>
          ))}
        </div>
      )}
      {sel ? (
        <>
          <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
            <div className="flex flex-wrap items-center gap-2">
              <div className={SECT}>{sel.name}</div>
              <span className="text-xs text-slate-400">{sel.target > 0 ? `${t("進捗")} ${fmtN(pct)}%（${t("あと")} ${fmtN(Math.max(0, sel.target - sel.rows))} ${t("段")}）` : t("目標段数なし")}</span>
              <span className="flex-1" />
              <label className={LBL}>{t("目標段数")}<input className={`${IN} w-24`} type="number" min={0} value={sel.target} onChange={(e) => patch(sel.id, (p) => ({ ...p, target: Math.max(0, parseInt(e.target.value) || 0) }))} /></label>
              <button className={BTN2} onClick={() => duplicateProject(sel)}>{t("複製")}</button>
              <button className="text-rose-400" aria-label={t("削除")} onClick={() => { setProjects((p) => p.filter((x) => x.id !== sel.id)); setSelId(null); }}><LucideGlyph name="x" size={13} /> {t("削除")}</button>
            </div>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-900">
              <div className="h-full bg-rose-500 transition-all" style={{ width: `${sel.target > 0 ? Math.max(2, pct) : 0}%` }} />
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {counter(t("段数カウンター"), sel.rows, (d) => patch(sel.id, (p) => ({ ...p, rows: Math.max(0, p.rows + d) })), () => patch(sel.id, (p) => ({ ...p, rows: 0 })))}
              {counter(t("目数カウンター"), sel.stitches, (d) => patch(sel.id, (p) => ({ ...p, stitches: Math.max(0, p.stitches + d) })), () => patch(sel.id, (p) => ({ ...p, stitches: 0 })))}
            </div>
          </div>
          <label className={LBL}>{t("このプロジェクトのメモ")}
            <textarea className={`${IN} min-h-20 w-full`} value={sel.memo} placeholder={t("毛糸の種類・針の号数・編み図の注意点など")} onChange={(e) => patch(sel.id, (p) => ({ ...p, memo: e.target.value }))} />
          </label>
        </>
      ) : (
        <p className="text-sm text-slate-400">{t("プロジェクトがまだありません。名前と目標段数を入れて追加してください。")}</p>
      )}
    </div>
  );
}

/* ---------------- 家庭菜園プランナー ---------------- */
interface VegDef { name: string; sow: [number, number]; plant: [number, number] | null; harvest: [number, number]; germDays: string; harvestDays: number }
const VEGS: VegDef[] = [
  { name: "トマト", sow: [2, 4], plant: [4, 6], harvest: [6, 9], germDays: "7〜10日", harvestDays: 100 },
  { name: "きゅうり", sow: [3, 5], plant: [4, 6], harvest: [6, 9], germDays: "3〜5日", harvestDays: 55 },
  { name: "なす", sow: [2, 4], plant: [4, 6], harvest: [6, 10], germDays: "10〜14日", harvestDays: 110 },
  { name: "ピーマン", sow: [2, 4], plant: [4, 6], harvest: [6, 10], germDays: "10〜14日", harvestDays: 105 },
  { name: "じゃがいも", sow: [2, 4], plant: null, harvest: [5, 7], germDays: "14〜21日", harvestDays: 95 },
  { name: "たまねぎ", sow: [9, 10], plant: [11, 12], harvest: [5, 6], germDays: "10〜14日", harvestDays: 210 },
  { name: "にんじん", sow: [3, 4], plant: null, harvest: [6, 8], germDays: "10〜20日", harvestDays: 100 },
  { name: "大根", sow: [8, 10], plant: null, harvest: [10, 1], germDays: "3〜5日", harvestDays: 70 },
  { name: "白菜", sow: [8, 9], plant: [9, 10], harvest: [11, 1], germDays: "3〜5日", harvestDays: 85 },
  { name: "レタス", sow: [3, 4], plant: [4, 5], harvest: [5, 7], germDays: "3〜7日", harvestDays: 55 },
  { name: "枝豆", sow: [4, 6], plant: null, harvest: [7, 9], germDays: "4〜7日", harvestDays: 80 },
  { name: "とうもろこし", sow: [4, 5], plant: [5, 6], harvest: [7, 9], germDays: "5〜8日", harvestDays: 90 },
  { name: "ほうれん草", sow: [3, 5], plant: null, harvest: [5, 6], germDays: "4〜10日", harvestDays: 45 },
  { name: "かぼちゃ", sow: [3, 4], plant: [4, 5], harvest: [7, 9], germDays: "5〜8日", harvestDays: 110 },
];
const vegByName = (name: string) => VEGS.find((v) => v.name === name) ?? VEGS[0];
const inRange = (month: number, range: [number, number]) => (range[0] <= range[1] ? month >= range[0] && month <= range[1] : month >= range[0] || month <= range[1]);
const rangeText = (range: [number, number] | null) => (range === null ? "—" : range[0] === range[1] ? `${range[0]}${t("月")}` : `${range[0]}〜${range[1]}${t("月")}`);
type GrowStatus = "栽培中" | "収穫済み" | "終了";
interface GrowRecord { id: number; veg: string; planted: string; status: GrowStatus }

export function GardenplanApp() {
  const [records, setRecords] = useLocal<GrowRecord[]>("webos.gardenplan.records.v1", []);
  const [form, setForm] = useState({ veg: VEGS[0].name, planted: todayStr() });
  const [statusFilter, setStatusFilter] = useState<GrowStatus | null>(null);
  const [sortKey, setSortKey] = useState<"planted" | "eta">("planted");
  const [dbQuery, setDbQuery] = useState("");
  const dbVegs = useMemo(() => { const q = dbQuery.trim(); return q ? VEGS.filter((v) => v.name.includes(q)) : VEGS; }, [dbQuery]);
  const nowMonth = new Date().getMonth() + 1;
  const seasonal = useMemo(() => VEGS.map((v) => {
    const phases: string[] = [];
    if (inRange(nowMonth, v.sow)) phases.push(t("種まき"));
    if (v.plant && inRange(nowMonth, v.plant)) phases.push(t("定植"));
    if (inRange(nowMonth, v.harvest)) phases.push(t("収穫"));
    return { veg: v, phases };
  }).filter((x) => x.phases.length > 0), [nowMonth]);
  const growing = records.filter((r) => r.status === "栽培中");
  const harvested = records.filter((r) => r.status === "収穫済み");
  const sorted = useMemo(() => [...records].sort((a, b) => {
    if (sortKey === "eta") {
      const ea = addDays(a.planted, vegByName(a.veg).harvestDays);
      const eb = addDays(b.planted, vegByName(b.veg).harvestDays);
      return ea.localeCompare(eb) || b.id - a.id;
    }
    return b.planted.localeCompare(a.planted) || b.id - a.id;
  }), [records, sortKey]);
  const visible = statusFilter ? sorted.filter((r) => r.status === statusFilter) : sorted;
  const statusCount = (s: GrowStatus) => records.filter((r) => r.status === s).length;
  const addRecord = () => {
    if (!form.planted) return;
    setRecords((p) => [...p, { id: Date.now(), veg: form.veg, planted: form.planted, status: "栽培中" as GrowStatus }]);
  };
  return (
    <div className={ROOT}>
      <Head icon="sprout" title={t("家庭菜園プランナー")} sub={t("野菜の作付け時期と栽培記録・収穫予定を管理")} acc="emerald" />
      <p className="text-xs text-slate-400">{t("野菜ごとの種まき・定植・収穫の時期の目安を見ながら、植えた記録を残せます。植えた日から収穫予定日と残り日数を自動で計算します。時期は一般地（関東〜九州の平地）の目安で、地域や品種で変わります。記録はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi k={t("栽培中")} v={`${growing.length} ${t("件")}`} acc="emerald" />
        <Kpi k={t("収穫済み")} v={`${harvested.length} ${t("件")}`} acc="emerald" />
        <Kpi k={t("今が旬の作業がある野菜")} v={`${seasonal.length} ${t("種")}`} acc="emerald" />
        <Kpi k={t("野菜データベース")} v={`${VEGS.length} ${t("種")}`} acc="emerald" />
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("今日が旬の野菜")}（{nowMonth}{t("月")}）</div>
        {seasonal.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {seasonal.map(({ veg, phases }) => (
              <span key={veg.name} className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs text-emerald-300 ring-1 ring-emerald-400/40">{t(veg.name)}：{phases.join("・")}</span>
            ))}
          </div>
        ) : (
          <p className="mt-1 text-sm text-slate-400">{t("今月が種まき・定植・収穫期の野菜はありません。")}</p>
        )}
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("栽培記録を追加")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("野菜")}
            <select className={`${IN} w-auto`} value={form.veg} onChange={(e) => setForm((f) => ({ ...f, veg: e.target.value }))}>
              {VEGS.map((v) => <option key={v.name} value={v.name}>{t(v.name)}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("植えた日")}<input className={IN} type="date" value={form.planted} onChange={(e) => setForm((f) => ({ ...f, planted: e.target.value }))} /></label>
          <button className={BTN} onClick={addRecord}>{t("追加する")}</button>
          <span className="text-xs text-slate-400">{t("収穫予定")}：{form.planted ? addDays(form.planted, vegByName(form.veg).harvestDays) : "—"}（{t("約")}{vegByName(form.veg).harvestDays}{t("日後")}）</span>
        </div>
      </div>
      {sorted.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className={SECT}>{t("栽培記録")}（{visible.length} {t("件")}）</div>
            <span className="flex-1" />
            {(["栽培中", "収穫済み", "終了"] as GrowStatus[]).map((s) => (
              <button key={s} className={`rounded-full px-3 py-1.5 text-xs ring-1 ${statusFilter === s ? "bg-emerald-600 text-white ring-emerald-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => setStatusFilter((cur) => (cur === s ? null : s))}>
                {t(s)}（{statusCount(s)}）
              </button>
            ))}
            <button className={`rounded-full px-3 py-1.5 text-xs ring-1 ${sortKey === "planted" ? "bg-emerald-600 text-white ring-emerald-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => setSortKey("planted")}>{t("植えた日")}</button>
            <button className={`rounded-full px-3 py-1.5 text-xs ring-1 ${sortKey === "eta" ? "bg-emerald-600 text-white ring-emerald-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => setSortKey("eta")}>{t("収穫予定")}</button>
          </div>
          {visible.length === 0 && <p className="text-sm text-slate-400">{statusFilter ? t(statusFilter) : ""}：0 {t("件")}</p>}
          {visible.map((r) => {
            const eta = addDays(r.planted, vegByName(r.veg).harvestDays);
            const left = daysUntil(eta);
            return (
              <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-1.5 ring-1 ring-slate-700">
                <span className="text-sm font-semibold">{t(r.veg)}</span>
                <span className="text-xs text-slate-400">{t("植えた日")}：{r.planted}</span>
                <span className="text-xs text-slate-400">{t("収穫予定")}：{eta}</span>
                <span className={`font-mono text-sm ${left <= 0 && r.status === "栽培中" ? "text-emerald-300" : ""}`}>{r.status === "栽培中" ? (left > 0 ? `${t("あと")} ${left} ${t("日")}` : t("収穫時期です")) : ""}</span>
                <span className="flex-1" />
                <select className={`${IN} w-auto py-1`} value={r.status} onChange={(e) => setRecords((p) => p.map((x) => (x.id === r.id ? { ...x, status: e.target.value as GrowStatus } : x)))}>
                  <option value="栽培中">{t("栽培中")}</option>
                  <option value="収穫済み">{t("収穫済み")}</option>
                  <option value="終了">{t("終了")}</option>
                </select>
                <button className="text-rose-400" aria-label={t("削除")} onClick={() => setRecords((p) => p.filter((x) => x.id !== r.id))}><LucideGlyph name="x" size={13} /></button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-sm text-slate-400">{t("栽培記録はまだありません。植えた野菜を追加してください。")}</p>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className="flex flex-wrap items-end gap-2">
          <div className={SECT}>{t("野菜データベース")}（{dbVegs.length} {t("種")}）</div>
          <span className="flex-1" />
          <label className={LBL}>{t("検索")}<input className={IN} value={dbQuery} placeholder={t("野菜")} onChange={(e) => setDbQuery(e.target.value)} /></label>
        </div>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead>
              <tr className="text-slate-400">
                <th className="py-1 pr-2">{t("野菜")}</th><th className="py-1 pr-2">{t("種まき期")}</th><th className="py-1 pr-2">{t("定植期")}</th><th className="py-1 pr-2">{t("収穫期")}</th><th className="py-1 pr-2">{t("発芽目安")}</th><th className="py-1">{t("収穫まで")}</th>
              </tr>
            </thead>
            <tbody>
              {dbVegs.map((v) => (
                <tr key={v.name} className="border-t border-slate-700/60">
                  <td className="py-1 pr-2 font-semibold text-slate-200">{t(v.name)}</td>
                  <td className="py-1 pr-2">{rangeText(v.sow)}</td>
                  <td className="py-1 pr-2">{v.plant ? rangeText(v.plant) : t("直播き")}</td>
                  <td className="py-1 pr-2">{rangeText(v.harvest)}</td>
                  <td className="py-1 pr-2">{v.germDays}</td>
                  <td className="py-1">{t("約")}{v.harvestDays}{t("日")}</td>
                </tr>
              ))}
              {dbVegs.length === 0 && (
                <tr className="border-t border-slate-700/60"><td className="py-2 text-slate-400" colSpan={6}>{dbQuery.trim()}：0 {t("種")}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ---------------- タイムラプス計算 ---------------- */
interface TlPlan { id: number; name: string; interval: number; frames: number; fps: number }

export function TimelapseApp() {
  const [mode, setMode] = useState<"fwd" | "rev">("fwd");
  const [interval, setIntervalStr] = useState("5");
  const [ivUnit, setIvUnit] = useState<"sec" | "min">("sec");
  const [frames, setFramesStr] = useState("720");
  const [fps, setFpsStr] = useState("30");
  const [targetVideo, setTargetVideoStr] = useState("30");
  const [shootMin, setShootMinStr] = useState("60");
  const [planName, setPlanName] = useState("");
  const [plans, setPlans] = useLocal<TlPlan[]>("webos.timelapse.plans.v1", []);
  const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : 0; };
  const iv = ivUnit === "min" ? num(interval) * 60 : num(interval); const fr = num(frames); const fp = num(fps);
  const switchIvUnit = (u: "sec" | "min") => {
    if (u === ivUnit) return;
    const cur = num(interval);
    setIntervalStr(cur > 0 ? String(u === "min" ? Math.round((cur / 60) * 100) / 100 : cur * 60) : interval);
    setIvUnit(u);
  };
  const shootSec = iv * fr;
  const videoSec = fp > 0 ? fr / fp : 0;
  const speedup = iv * fp;
  const tv = num(targetVideo); const sm = num(shootMin);
  const revFrames = Math.round(tv * fp);
  const revInterval = revFrames > 0 ? (sm * 60) / revFrames : 0;
  const resultText = useMemo(() => (mode === "fwd" ? [
    t("タイムラプス計算"),
    `${t("撮影間隔")}：${iv} ${t("秒")}`,
    `${t("撮影枚数")}：${fmtN(fr)} ${t("枚")}`,
    `${t("再生fps")}：${fp}`,
    `${t("撮影総時間")}：${fmtDur(shootSec)}`,
    `${t("動画の長さ")}：${fmtDur(videoSec)}（${videoSec.toFixed(1)}${t("秒")}）`,
    `${t("倍速の目安")}：${fmtN(speedup)}${t("倍")}`,
  ] : [
    t("タイムラプス計算") + "（" + t("逆算") + "）",
    `${t("目標の動画の長さ")}：${tv} ${t("秒")}`,
    `${t("撮影総時間")}：${fmtDur(sm * 60)}`,
    `${t("再生fps")}：${fp}`,
    `${t("必要な撮影枚数")}：${fmtN(revFrames)} ${t("枚")}`,
    `${t("必要な撮影間隔")}：${revInterval.toFixed(1)} ${t("秒")}`,
  ]).join("\n"), [mode, iv, fr, fp, shootSec, videoSec, speedup, tv, sm, revFrames, revInterval]);
  const savePlan = () => {
    const name = planName.trim() || `${t("プラン")} ${plans.length + 1}`;
    if (mode === "rev") {
      if (fp <= 0 || revFrames <= 0 || revInterval <= 0) return;
      setPlans((p) => [...p, { id: Date.now(), name, interval: Math.round(revInterval * 10) / 10, frames: revFrames, fps: fp }]);
      setPlanName("");
      return;
    }
    if (iv <= 0 || fr <= 0 || fp <= 0) return;
    setPlans((p) => [...p, { id: Date.now(), name, interval: iv, frames: Math.round(fr), fps: fp }]);
    setPlanName("");
  };
  const applyPlan = (p: TlPlan) => { setMode("fwd"); setIvUnit("sec"); setIntervalStr(String(p.interval)); setFramesStr(String(p.frames)); setFpsStr(String(p.fps)); };
  const numField = (label: string, value: string, set: (v: string) => void, step = "any") => (
    <label className={LBL}>{label}<input className={`${IN} w-28`} type="number" min={0} step={step} value={value} onChange={(e) => set(e.target.value)} /></label>
  );
  return (
    <div className={ROOT}>
      <Head icon="camera" title={t("タイムラプス計算")} sub={t("撮影間隔・枚数・fpsから撮影時間と動画の長さを計算")} acc="sky" />
      <p className="text-xs text-slate-400">{t("タイムラプス撮影の計画計算です。撮影間隔・撮影枚数・再生fpsから撮影総時間と動画の長さを求めたり、目標の動画の長さと撮影時間から必要な間隔と枚数を逆算できます。よく使う設定はプランとして保存できます。プランはこの端末に保存されます。")}</p>
      <div className="flex flex-wrap gap-1.5">
        <button className={`rounded-full px-3 py-1.5 text-xs ring-1 ${mode === "fwd" ? "bg-sky-600 text-white ring-sky-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => setMode("fwd")}>{t("通常計算")}</button>
        <button className={`rounded-full px-3 py-1.5 text-xs ring-1 ${mode === "rev" ? "bg-sky-600 text-white ring-sky-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => setMode("rev")}>{t("逆算モード")}</button>
      </div>
      {mode === "fwd" ? (
        <>
          <div className="flex flex-wrap items-end gap-2">
            {numField(`${t("撮影間隔")}（${ivUnit === "min" ? t("分") : t("秒")}）`, interval, setIntervalStr)}
            <div className="flex gap-1.5">
              <button className={`rounded-full px-3 py-1.5 text-xs ring-1 ${ivUnit === "sec" ? "bg-sky-600 text-white ring-sky-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => switchIvUnit("sec")}>{t("秒")}</button>
              <button className={`rounded-full px-3 py-1.5 text-xs ring-1 ${ivUnit === "min" ? "bg-sky-600 text-white ring-sky-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => switchIvUnit("min")}>{t("分")}</button>
            </div>
            {numField(t("撮影枚数"), frames, setFramesStr, "1")}
            {numField(t("再生fps"), fps, setFpsStr, "1")}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Kpi k={t("撮影総時間")} v={fmtDur(shootSec)} acc="sky" />
            <Kpi k={t("動画の長さ")} v={fmtDur(videoSec)} acc="sky" />
            <Kpi k={t("撮影枚数")} v={`${fmtN(fr)} ${t("枚")}`} acc="sky" />
            <Kpi k={t("倍速の目安")} v={`${fmtN(speedup)}${t("倍")}`} acc="sky" />
          </div>
          <p className="text-xs text-slate-400">{t("撮影総時間は撮影間隔×撮影枚数、動画の長さは撮影枚数÷fpsで計算しています。倍速の目安は撮影間隔×fpsです（5秒間隔・30fpsなら150倍速）。")}</p>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-2">
            {numField(`${t("目標の動画の長さ")}（${t("秒")}）`, targetVideo, setTargetVideoStr)}
            {numField(`${t("撮影総時間")}（${t("分")}）`, shootMin, setShootMinStr)}
            {numField(t("再生fps"), fps, setFpsStr, "1")}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Kpi k={t("必要な撮影枚数")} v={`${fmtN(revFrames)} ${t("枚")}`} acc="sky" />
            <Kpi k={t("必要な撮影間隔")} v={`${revInterval.toFixed(1)} ${t("秒")}`} acc="sky" />
            <Kpi k={t("撮影総時間")} v={fmtDur(sm * 60)} acc="sky" />
          </div>
          <p className="text-xs text-slate-400">{t("必要な枚数は目標の動画の長さ×fps、必要な間隔は撮影総時間÷枚数で計算しています。間隔はカメラで設定できる近い値に丸めて使ってください。")}</p>
        </>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <CopyBtn text={resultText} label={t("計算結果をコピー")} />
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("プランを保存")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("プラン名")}<input className={IN} value={planName} placeholder={t("例：夕焼け")} onChange={(e) => setPlanName(e.target.value)} /></label>
          <button className={BTN} onClick={savePlan}>{t("現在の設定を保存")}</button>
          <span className="text-xs text-slate-400">{mode === "fwd" ? t("通常計算の間隔・枚数・fpsが保存されます") : `${t("逆算")}：${t("必要な撮影間隔")} ${revInterval.toFixed(1)} ${t("秒")}・${fmtN(revFrames)} ${t("枚")}・${fp}fps`}</span>
        </div>
        {plans.length > 0 && (
          <div className="mt-3 flex flex-col gap-1.5">
            {plans.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-900/60 px-3 py-1.5 ring-1 ring-slate-700">
                <span className="text-sm font-semibold">{p.name}</span>
                <span className="flex-1 text-xs text-slate-400">{p.interval}{t("秒")} {t("間隔")}・{fmtN(p.frames)}{t("枚")}・{p.fps}fps → {t("撮影")} {fmtDur(p.interval * p.frames)}／{t("動画")} {fmtDur(p.frames / p.fps)}</span>
                <button className={BTN2} onClick={() => applyPlan(p)}>{t("適用")}</button>
                <button className="text-rose-400" aria-label={t("削除")} onClick={() => setPlans((prev) => prev.filter((x) => x.id !== p.id))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("よくある設定の目安")}</div>
        <div className="mt-2 flex flex-col gap-1 text-xs text-slate-300">
          <p>{t("雲の流れ：2〜5秒間隔")}</p>
          <p>{t("夕焼け・日の出：5〜10秒間隔")}</p>
          <p>{t("星空：20〜30秒間隔（露出時間に合わせる）")}</p>
          <p>{t("植物の成長：10〜30分間隔")}</p>
          <p>{t("工事・建築の記録：1〜5分間隔")}</p>
        </div>
      </div>
    </div>
  );
}
