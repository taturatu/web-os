import { useEffect, useMemo, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily13";
import { I18nText } from "../../components/I18nText";

/* ---------- daily13 共通部品（daily12 と同型） ---------- */
const SECT = "text-xs font-semibold tracking-wide text-slate-400";
const TA = "min-h-32 w-full rounded-xl bg-white dark:bg-slate-900 p-2 font-mono text-sm text-slate-800 dark:text-slate-100 outline-none ring-1 ring-slate-300 dark:ring-slate-700 focus:ring-sky-500";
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
const yen = (n: number) => "¥" + Math.round(n).toLocaleString("ja-JP");
const pad2 = (n: number) => String(n).padStart(2, "0");
const nowLocal = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const todayStr = () => nowLocal().slice(0, 10);

/* ---------------- 禁煙カウンター ---------------- */
interface SmokeSettings { startAt: string; perDay: number; pricePerPack: number; perPack: number }
interface Craving { id: number; at: string }
const MILESTONES: { hours: number; label: string }[] = [
  { hours: 0.34, label: "血圧と脈拍が正常に戻り始める" },
  { hours: 8, label: "血中の一酸化炭素濃度が半分になる" },
  { hours: 24, label: "心臓発作のリスクが下がり始める" },
  { hours: 48, label: "味覚と嗅覚が戻り始める" },
  { hours: 72, label: "呼吸が楽になり始める" },
  { hours: 336, label: "肺機能が改善し始める（2週間）" },
  { hours: 720, label: "咳や息切れが減ってくる（1か月）" },
  { hours: 2160, label: "循環が大きく改善する（3か月）" },
  { hours: 8760, label: "心疾患のリスクが喫煙者の半分に近づく（1年）" },
];
export function QuitsmokeApp() {
  const [settings, setSettings] = useLocal<SmokeSettings>("webos.quitsmoke.settings.v1", { startAt: "", perDay: 20, pricePerPack: 600, perPack: 20 });
  const [cravings, setCravings] = useLocal<Craving[]>("webos.quitsmoke.cravings.v1", []);
  const [form, setForm] = useState({ startAt: nowLocal(), perDay: "20", pricePerPack: "600", perPack: "20" });
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ startAt: "", perDay: "20", pricePerPack: "600", perPack: "20" });
  const [showAllCravings, setShowAllCravings] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNowMs(Date.now()), 30000); return () => clearInterval(id); }, []);
  const started = settings.startAt !== "" && !Number.isNaN(new Date(settings.startAt).getTime());
  const elapsedMs = started ? Math.max(0, nowMs - new Date(settings.startAt).getTime()) : 0;
  const elapsedDays = elapsedMs / 86400000;
  const elapsedHours = elapsedMs / 3600000;
  const dDays = Math.floor(elapsedDays);
  const dHours = Math.floor(elapsedHours) % 24;
  const dMins = Math.floor(elapsedMs / 60000) % 60;
  const avoided = Math.floor(settings.perDay * elapsedDays);
  const saved = settings.perPack > 0 ? (avoided / settings.perPack) * settings.pricePerPack : 0;
  const achieved = MILESTONES.filter((m) => elapsedHours >= m.hours);
  const next = MILESTONES.find((m) => elapsedHours < m.hours);
  const todayCravings = cravings.filter((c) => c.at.startsWith(todayStr())).length;
  const sortedCravings = [...cravings].sort((a, b) => b.at.localeCompare(a.at));
  const summary = useMemo(() => [
    `${t("禁煙カウンター")}`,
    `${t("禁煙継続")}：${dDays}${t("日間")} ${dHours}${t("時間")} ${dMins}${t("分")}`,
    `${t("吸わずに済んだ本数")}：${avoided.toLocaleString("ja-JP")}${t("本")}`,
    `${t("節約できた金額")}：${yen(saved)}`,
    `${t("達成した回復の目安")}：${achieved.length} / ${MILESTONES.length}`,
    `${t("乗り越えた衝動")}：${cravings.length}${t("回")}`,
    `${t("今日の衝動")}：${todayCravings}${t("回")}`,
  ].join("\n"), [dDays, dHours, dMins, avoided, saved, achieved.length, cravings.length, todayCravings]);
  const start = () => {
    const perDay = parseInt(form.perDay, 10); const pricePerPack = parseInt(form.pricePerPack, 10); const perPack = parseInt(form.perPack, 10);
    if (!form.startAt || !Number.isFinite(perDay) || perDay <= 0 || !Number.isFinite(perPack) || perPack <= 0) return;
    setSettings({ startAt: form.startAt, perDay, pricePerPack: Number.isFinite(pricePerPack) ? pricePerPack : 0, perPack });
  };
  const loadSample = () => { const d = new Date(Date.now() - 5 * 86400000 - 3 * 3600000); const s = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; setSettings({ startAt: s, perDay: 20, pricePerPack: 600, perPack: 20 }); };
  const openEdit = () => { setEditForm({ startAt: settings.startAt, perDay: String(settings.perDay), pricePerPack: String(settings.pricePerPack), perPack: String(settings.perPack) }); setEditing(true); };
  const saveEdit = () => {
    const perDay = parseInt(editForm.perDay, 10); const pricePerPack = parseInt(editForm.pricePerPack, 10); const perPack = parseInt(editForm.perPack, 10);
    if (!editForm.startAt || !Number.isFinite(perDay) || perDay <= 0 || !Number.isFinite(perPack) || perPack <= 0) return;
    setSettings({ startAt: editForm.startAt, perDay, pricePerPack: Number.isFinite(pricePerPack) ? pricePerPack : 0, perPack });
    setEditing(false);
  };
  return (
    <div className={ROOT}>
      <Head icon="🚭" title={t("禁煙カウンター")} sub={t("禁煙の継続時間と節約額、体の回復の目安を表示")} acc="emerald" />
      <p className="text-xs text-slate-400">{t("禁煙を始めた日時と、1日に吸っていた本数・タバコ1箱の値段を登録すると、継続時間、吸わずに済んだ本数、節約できた金額、体の回復の目安を表示します。吸いたくなった瞬間を記録して乗り越えた回数も数えられます。データはこの端末に保存されます。")}</p>
      {!started ? (
        <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-emerald-500/50">
          <div className={SECT}>{t("禁煙を始める")}</div>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className={LBL}>{t("禁煙開始の日時")}<input className={IN} type="datetime-local" value={form.startAt} onChange={(e) => setForm((f) => ({ ...f, startAt: e.target.value }))} /></label>
            <label className={LBL}>{t("1日に吸っていた本数")}<input className={`${IN} w-24`} type="number" min={1} value={form.perDay} onChange={(e) => setForm((f) => ({ ...f, perDay: e.target.value }))} /></label>
            <label className={LBL}>{t("1箱の値段（円）")}<input className={`${IN} w-28`} type="number" min={0} value={form.pricePerPack} onChange={(e) => setForm((f) => ({ ...f, pricePerPack: e.target.value }))} /></label>
            <label className={LBL}>{t("1箱の本数")}<input className={`${IN} w-24`} type="number" min={1} value={form.perPack} onChange={(e) => setForm((f) => ({ ...f, perPack: e.target.value }))} /></label>
            <button className={BTN} onClick={start}>{t("開始する")}</button>
            <button className={BTN2} onClick={loadSample}>{t("サンプルを読み込む")}</button>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Kpi k={t("禁煙継続")} v={`${dDays}${t("日間")} ${dHours}${t("時間")}`} acc="emerald" />
            <Kpi k={t("吸わずに済んだ本数")} v={`${avoided.toLocaleString("ja-JP")}${t("本")}`} acc="emerald" />
            <Kpi k={t("節約できた金額")} v={yen(saved)} acc="emerald" />
            <Kpi k={t("乗り越えた衝動")} v={`${cravings.length}${t("回")}`} acc="emerald" />
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between text-xs text-slate-400"><span>{t("体の回復の目安")}</span><span>{achieved.length} / {MILESTONES.length}</span></div>
            <div className="h-3 overflow-hidden rounded-full bg-slate-800 ring-1 ring-slate-700"><div className="h-full bg-emerald-500" style={{ width: `${Math.round((achieved.length / MILESTONES.length) * 100)}%` }} /></div>
            {next && <p className="mt-1 text-xs text-slate-400">{t("次は")}「{t(next.label)}」（{t("あと約")}{Math.max(1, Math.ceil(next.hours - elapsedHours))}{t("時間")}）</p>}
          </div>
          <div className="flex flex-col gap-1">
            {MILESTONES.map((m) => {
              const done = elapsedHours >= m.hours;
              return (
                <div key={m.hours} className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs ring-1 ${done ? "bg-emerald-500/10 text-emerald-200 ring-emerald-500/40" : "bg-slate-800/50 text-slate-400 ring-slate-700"}`}>
                  <span>{done ? "✓" : "・"}</span><span>{t(m.label)}</span>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button className={BTN} onClick={() => setCravings((p) => [...p, { id: Date.now(), at: nowLocal() }])}>{t("吸いたくなった（乗り越えた）")}</button>
            <span className="text-xs text-slate-400">{t("今日の衝動")}：{todayCravings}{t("回")}</span>
            <CopyBtn text={summary} label={t("経過をテキストでコピー")} />
            {!editing && <button className={BTN2} onClick={openEdit}>{t("編集")}</button>}
            <button className={BTN2} onClick={() => { if (window.confirm(t("禁煙の記録をリセットしますか？"))) { setSettings({ startAt: "", perDay: 20, pricePerPack: 600, perPack: 20 }); setCravings([]); setEditing(false); } }}>{t("リセット")}</button>
          </div>
          {editing && (
            <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-emerald-500/50">
              <div className={SECT}>{t("編集")}</div>
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <label className={LBL}>{t("禁煙開始の日時")}<input className={IN} type="datetime-local" value={editForm.startAt} onChange={(e) => setEditForm((f) => ({ ...f, startAt: e.target.value }))} /></label>
                <label className={LBL}>{t("1日に吸っていた本数")}<input className={`${IN} w-24`} type="number" min={1} value={editForm.perDay} onChange={(e) => setEditForm((f) => ({ ...f, perDay: e.target.value }))} /></label>
                <label className={LBL}>{t("1箱の値段（円）")}<input className={`${IN} w-28`} type="number" min={0} value={editForm.pricePerPack} onChange={(e) => setEditForm((f) => ({ ...f, pricePerPack: e.target.value }))} /></label>
                <label className={LBL}>{t("1箱の本数")}<input className={`${IN} w-24`} type="number" min={1} value={editForm.perPack} onChange={(e) => setEditForm((f) => ({ ...f, perPack: e.target.value }))} /></label>
                <button className={BTN} onClick={saveEdit}>{t("保存する")}</button>
                <button className={BTN2} onClick={() => setEditing(false)}>{t("キャンセル")}</button>
              </div>
            </div>
          )}
          {sortedCravings.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className={SECT}>{showAllCravings ? t("衝動を乗り越えた記録（全件）") : t("衝動を乗り越えた記録（直近5件）")}</div>
                {sortedCravings.length > 5 && (
                  <label className="flex items-center gap-1.5 text-xs text-slate-300">
                    <input type="checkbox" checked={showAllCravings} onChange={(e) => setShowAllCravings(e.target.checked)} />
                    {t("すべて表示")}
                  </label>
                )}
              </div>
              {(showAllCravings ? sortedCravings : sortedCravings.slice(0, 5)).map((c) => (
                <div key={c.id} className="flex items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-1.5 ring-1 ring-slate-700">
                  <span className="flex-1 text-sm">{c.at.replace("T", " ")}</span>
                  <button className="text-rose-400" aria-label={t("削除")} onClick={() => setCravings((p) => p.filter((x) => x.id !== c.id))}><LucideGlyph name="x" size={13} /></button>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ---------------- ファイル名リネーマー ---------------- */
interface RenameRules { prefix: string; suffix: string; find: string; replace: string; caseMode: "none" | "lower" | "upper"; stripSpaces: boolean; numbering: boolean; numStart: number; numStep: number; numPad: number; numPos: "prefix" | "suffix"; extChange: string }
interface RenamePreset { id: number; name: string; rules: RenameRules }
const DEFAULT_RULES: RenameRules = { prefix: "", suffix: "", find: "", replace: "", caseMode: "none", stripSpaces: false, numbering: false, numStart: 1, numStep: 1, numPad: 3, numPos: "prefix", extChange: "" };
function splitName(name: string): { base: string; ext: string } {
  const i = name.lastIndexOf(".");
  if (i <= 0) return { base: name, ext: "" };
  return { base: name.slice(0, i), ext: name.slice(i + 1) };
}
function applyRules(name: string, r: RenameRules, idx: number): string {
  const { base: rawBase, ext: rawExt } = splitName(name);
  let base = rawBase;
  if (r.find) base = base.split(r.find).join(r.replace);
  if (r.stripSpaces) base = base.replace(/[\s　]+/g, "");
  if (r.caseMode === "lower") base = base.toLowerCase();
  if (r.caseMode === "upper") base = base.toUpperCase();
  base = r.prefix + base + r.suffix;
  if (r.numbering) {
    const num = String(r.numStart + idx * r.numStep).padStart(Math.max(1, Math.min(8, r.numPad)), "0");
    base = r.numPos === "prefix" ? `${num}_${base}` : `${base}_${num}`;
  }
  const ext = r.extChange.trim().replace(/^\./, "") || rawExt;
  return ext ? `${base}.${ext}` : base;
}
export function RenameFilesApp() {
  const [input, setInput] = useLocal("webos.renamefiles.input.v1", "");
  const [rules, setRules] = useLocal<RenameRules>("webos.renamefiles.rules.v1", DEFAULT_RULES);
  const [presets, setPresets] = useLocal<RenamePreset[]>("webos.renamefiles.presets.v1", []);
  const [presetName, setPresetName] = useState("");
  const [previewSort, setPreviewSort] = useState<"input" | "result">("input");
  const [onlyChanged, setOnlyChanged] = useState(false);
  const names = useMemo(() => input.split("\n").map((s) => s.trim()).filter((s) => s !== ""), [input]);
  const results = useMemo(() => names.map((n, i) => applyRules(n, rules, i)), [names, rules]);
  const previewIdx = useMemo(() => {
    let idx = names.map((_, i) => i);
    if (onlyChanged) idx = idx.filter((i) => results[i] !== names[i]);
    if (previewSort === "result") idx = [...idx].sort((a, b) => results[a].localeCompare(results[b], "ja") || a - b);
    return idx;
  }, [names, results, onlyChanged, previewSort]);
  const changed = results.filter((r, i) => r !== names[i]).length;
  const dupCount = useMemo(() => { const seen = new Set<string>(); let d = 0; for (const r of results) { if (seen.has(r)) d++; seen.add(r); } return d; }, [results]);
  const resultText = results.join("\n");
  const loadSample = () => setInput(["IMG_4021.JPG", "IMG_4022.JPG", "スクリーンショット 2026-12-01.png", "メモ 書きかけ.txt", "IMG_4025.JPG"].join("\n"));
  const savePreset = () => {
    const name = presetName.trim(); if (!name) return;
    setPresets((p) => [...p.filter((x) => x.name !== name), { id: Date.now(), name, rules }].slice(0, 20));
    setPresetName("");
  };
  const set = (patch: Partial<RenameRules>) => setRules((p) => ({ ...p, ...patch }));
  return (
    <div className={ROOT}>
      <Head icon="folder-open" title={t("ファイル名リネーマー")} sub={t("ファイル名リストに一括変換ルールを適用してプレビュー")} acc="sky" />
      <p className="text-xs text-slate-400">{t("ファイル名を1行に1つ貼り付けると、接頭辞・置換・連番などのルールを適用した新しい名前をプレビューします。実際のファイルは変更せず、変換後のリストをコピーして使います。ルールとプリセットはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("ファイル数")} v={`${names.length}`} acc="sky" />
        <Kpi k={t("変更される名前")} v={`${changed}`} acc="sky" />
        <Kpi k={t("重複する名前")} v={`${dupCount}`} acc="sky" />
      </div>
      {dupCount > 0 && <p className="text-xs text-rose-300">{t("変換後に同じ名前になるファイルがあります。ルールを調整してください。")}</p>}
      <div>
        <div className={`${SECT} mb-1`}>{t("元のファイル名（1行に1つ）")}</div>
        <textarea className={TA} value={input} onChange={(e) => setInput(e.target.value)} placeholder={"IMG_0001.jpg\nIMG_0002.jpg"} />
        <div className="mt-1 flex flex-wrap gap-2">
          <button className={BTN2} onClick={loadSample}>{t("サンプルを読み込む")}</button>
          <button className={BTN2} onClick={() => setInput("")}>{t("入力をクリア")}</button>
          <button className={BTN2} onClick={() => setInput([...new Set(names)].join("\n"))}>{t("重複行を取り除く")}</button>
        </div>
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("変換ルール")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("先頭に付ける文字")}<input className={`${IN} w-32`} value={rules.prefix} onChange={(e) => set({ prefix: e.target.value })} /></label>
          <label className={LBL}>{t("末尾に付ける文字")}<input className={`${IN} w-32`} value={rules.suffix} onChange={(e) => set({ suffix: e.target.value })} /></label>
          <label className={LBL}>{t("検索する文字列")}<input className={`${IN} w-32`} value={rules.find} onChange={(e) => set({ find: e.target.value })} /></label>
          <label className={LBL}>{t("置換後の文字列")}<input className={`${IN} w-32`} value={rules.replace} onChange={(e) => set({ replace: e.target.value })} /></label>
          <label className={LBL}>{t("英字の変換")}
            <select className={`${IN} w-auto`} value={rules.caseMode} onChange={(e) => set({ caseMode: e.target.value as RenameRules["caseMode"] })}>
              <option value="none">{t("変換しない")}</option>
              <option value="lower">{t("小文字にする")}</option>
              <option value="upper">{t("大文字にする")}</option>
            </select>
          </label>
          <label className={LBL}>{t("拡張子を変更（空欄で維持）")}<input className={`${IN} w-28`} value={rules.extChange} onChange={(e) => set({ extChange: e.target.value })} placeholder="jpg" /></label>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-300">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={rules.stripSpaces} onChange={(e) => set({ stripSpaces: e.target.checked })} />{t("空白を削除")}</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={rules.numbering} onChange={(e) => set({ numbering: e.target.checked })} />{t("連番を付ける")}</label>
          {rules.numbering && (
            <>
              <label className="flex items-center gap-1.5">{t("開始")}<input className={`${IN} w-16`} type="number" value={rules.numStart} onChange={(e) => set({ numStart: parseInt(e.target.value, 10) || 0 })} /></label>
              <label className="flex items-center gap-1.5">{t("増分")}<input className={`${IN} w-16`} type="number" value={rules.numStep} onChange={(e) => set({ numStep: parseInt(e.target.value, 10) || 1 })} /></label>
              <label className="flex items-center gap-1.5">{t("桁数")}<input className={`${IN} w-16`} type="number" min={1} max={8} value={rules.numPad} onChange={(e) => set({ numPad: parseInt(e.target.value, 10) || 3 })} /></label>
              <select className={`${IN} w-auto`} value={rules.numPos} onChange={(e) => set({ numPos: e.target.value as RenameRules["numPos"] })}>
                <option value="prefix">{t("名前の前")}</option>
                <option value="suffix">{t("名前の後ろ")}</option>
              </select>
            </>
          )}
          <button className={BTN2} onClick={() => setRules(DEFAULT_RULES)}>{t("ルールをリセット")}</button>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("プリセット名")}<input className={`${IN} w-36`} value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder={t("例：写真の整理")} /></label>
          <button className={BTN2} onClick={savePreset}>{t("ルールをプリセットに保存")}</button>
          {presets.map((p) => (
            <span key={p.id} className="flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-xs ring-1 ring-slate-600">
              <button onClick={() => setRules(p.rules)}>{p.name}</button>
              <button className="text-rose-400" aria-label={t("削除")} onClick={() => setPresets((prev) => prev.filter((x) => x.id !== p.id))}><LucideGlyph name="x" size={13} /></button>
            </span>
          ))}
        </div>
      </div>
      {names.length > 0 && (
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className={SECT}>{t("変換プレビュー")}</div>
            <div className="flex flex-wrap gap-2">
              <button className={BTN2} onClick={() => setInput(resultText)}>{t("変換結果を入力に反映")}</button>
              <CopyBtn text={resultText} label={t("変換後のリストをコピー")} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
            <label className="flex items-center gap-1.5">{t("並び替え")}
              <select className={`${IN} w-auto`} value={previewSort} onChange={(e) => setPreviewSort(e.target.value as "input" | "result")}>
                <option value="input">{t("入力順")}</option>
                <option value="result">{t("変換後の名前順")}</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} />{t("変更された名前だけ表示")}</label>
            <span className="text-slate-400">{previewIdx.length} / {names.length}{t("件")}</span>
          </div>
          {previewIdx.map((i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-800/60 px-2.5 py-1.5 font-mono text-xs ring-1 ring-slate-700">
              <span className="min-w-0 flex-1 truncate text-slate-400">{names[i]}</span>
              <span className="text-slate-500">→</span>
              <span className={`min-w-0 flex-1 truncate ${results[i] !== names[i] ? "text-sky-200" : ""}`}>{results[i]}</span>
              {results.filter((r) => r === results[i]).length > 1 && <span className="text-rose-300">{t("重複")}</span>}
            </div>
          ))}
          {previewIdx.length === 0 && <p className="text-xs text-slate-400">{t("変更される名前")}：0{t("件")}</p>}
        </div>
      )}
      {names.length === 0 && <p className="text-sm text-slate-400">{t("ファイル名がまだありません。上の欄に貼り付けるか、サンプルを読み込んでください。")}</p>}
    </div>
  );
}

/* ---------------- 月齢カレンダー ---------------- */
const SYNODIC = 29.530588853;
const NEW_MOON_EPOCH = Date.UTC(2000, 0, 6, 18, 14) / 86400000;
function moonAge(date: Date): number {
  const days = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12) / 86400000;
  const age = (days - NEW_MOON_EPOCH) % SYNODIC;
  return age < 0 ? age + SYNODIC : age;
}
const PHASES: { max: number; emoji: string; name: string }[] = [
  { max: 1.85, emoji: "🌑", name: "新月" },
  { max: 5.53, emoji: "🌒", name: "三日月" },
  { max: 9.22, emoji: "🌓", name: "上弦の月" },
  { max: 12.91, emoji: "🌔", name: "十三夜月" },
  { max: 16.61, emoji: "🌕", name: "満月" },
  { max: 20.30, emoji: "🌖", name: "寝待月" },
  { max: 23.99, emoji: "🌗", name: "下弦の月" },
  { max: 27.68, emoji: "🌘", name: "有明月" },
  { max: 29.54, emoji: "🌑", name: "新月" },
];
function phaseOf(age: number) { return PHASES.find((p) => age < p.max) ?? PHASES[0]; }
interface MoonMark { id: number; date: string; memo: string }
export function MoonphaseApp() {
  const [selected, setSelected] = useState(todayStr());
  const [viewYm, setViewYm] = useState(() => todayStr().slice(0, 7));
  const [marks, setMarks] = useLocal<MoonMark[]>("webos.moonphase.marks.v1", []);
  const [memo, setMemo] = useState("");
  const [markQuery, setMarkQuery] = useState("");
  const selDate = useMemo(() => { const [y, m, d] = selected.split("-").map(Number); return new Date(y, (m ?? 1) - 1, d ?? 1); }, [selected]);
  const age = moonAge(selDate);
  const phase = phaseOf(age);
  const illum = Math.round(((1 - Math.cos((2 * Math.PI * age) / SYNODIC)) / 2) * 100);
  const daysToFull = (15 - age + SYNODIC) % SYNODIC;
  const daysToNew = (SYNODIC - age) % SYNODIC;
  const fmtDate = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const addDays = (base: Date, n: number) => { const d = new Date(base); d.setDate(d.getDate() + Math.round(n)); return d; };
  const summary = useMemo(() => [
    `${t("月齢カレンダー")}`,
    `${selected}：${phase.emoji} ${t(phase.name)}`,
    `${t("月齢")}：${age.toFixed(1)}`,
    `${t("輝面比")}：${illum}%`,
    `${t("次の満月")}：${fmtDate(addDays(selDate, daysToFull))}`,
    `${t("次の新月")}：${fmtDate(addDays(selDate, daysToNew))}`,
  ].join("\n"), [selected, phase, age, illum, selDate, daysToFull, daysToNew]);
  const [vy, vm] = viewYm.split("-").map(Number);
  const firstDow = new Date(vy, vm - 1, 1).getDay();
  const daysInMonth = new Date(vy, vm, 0).getDate();
  const cells: (number | null)[] = [...Array.from({ length: firstDow }, () => null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const shiftMonth = (n: number) => { const d = new Date(vy, vm - 1 + n, 1); setViewYm(`${d.getFullYear()}-${pad2(d.getMonth() + 1)}`); };
  const selMarks = marks.filter((m) => m.date === selected);
  const allMarks = useMemo(() => {
    const q = markQuery.trim();
    return [...marks]
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
      .filter((m) => q === "" || m.memo.includes(q) || m.date.includes(q));
  }, [marks, markQuery]);
  const addMark = () => { setMarks((p) => [...p, { id: Date.now(), date: selected, memo: memo.trim() }]); setMemo(""); };
  const jumpTo = (d: Date) => { const ds = fmtDate(d); setSelected(ds); setViewYm(ds.slice(0, 7)); };
  const [editMarkId, setEditMarkId] = useState<number | null>(null);
  const [editMemo, setEditMemo] = useState("");
  const beginEditMark = (m: MoonMark) => { setEditMarkId(m.id); setEditMemo(m.memo); };
  const saveEditMark = () => { if (editMarkId === null) return; setMarks((p) => p.map((x) => (x.id === editMarkId ? { ...x, memo: editMemo.trim() } : x))); setEditMarkId(null); };
  const markEditor = (
    <>
      <input className={`${IN} min-w-0 flex-1`} value={editMemo} onChange={(e) => setEditMemo(e.target.value)} placeholder={t("例：雲の切れ間から見えた")} />
      <button className={BTN2} onClick={saveEditMark}>{t("保存する")}</button>
      <button className={BTN2} onClick={() => setEditMarkId(null)}>{t("キャンセル")}</button>
    </>
  );
  return (
    <div className={ROOT}>
      <Head icon="moon" title={t("月齢カレンダー")} sub={t("月の満ち欠けと次の満月・新月を表示")} acc="violet" />
      <p className="text-xs text-slate-400">{t("日付を選ぶと、その日の月齢・月の形・輝面比と、次の満月と新月の日付の目安を表示します。月表示のカレンダーで1か月分の満ち欠けも確認できます。見た月の記録も残せます。データはこの端末に保存されます。")}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("日付")}<input className={IN} type="date" value={selected} onChange={(e) => { if (e.target.value) { setSelected(e.target.value); setViewYm(e.target.value.slice(0, 7)); } }} /></label>
        <button className={BTN2} onClick={() => { const d = addDays(selDate, -1); setSelected(fmtDate(d)); setViewYm(fmtDate(d).slice(0, 7)); }}>{t("前の日")}</button>
        <button className={BTN2} onClick={() => { const d = addDays(selDate, 1); setSelected(fmtDate(d)); setViewYm(fmtDate(d).slice(0, 7)); }}>{t("次の日")}</button>
        <button className={BTN2} onClick={() => { setSelected(todayStr()); setViewYm(todayStr().slice(0, 7)); }}>{t("今日")}</button>
        <button className={BTN2} onClick={() => jumpTo(addDays(selDate, daysToFull))}>{t("次の満月")}</button>
        <button className={BTN2} onClick={() => jumpTo(addDays(selDate, daysToNew))}>{t("次の新月")}</button>
        <CopyBtn text={summary} label={t("月齢をテキストでコピー")} />
      </div>
      <div className="flex items-center gap-4 rounded-2xl bg-slate-800/60 p-4 ring-1 ring-violet-500/40">
        <div className="text-6xl">{phase.emoji}</div>
        <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
          <div><div className="text-[11px] text-slate-400">{t("月の形")}</div><div className="font-semibold">{t(phase.name)}</div></div>
          <div><div className="text-[11px] text-slate-400">{t("月齢")}</div><div className="font-mono font-semibold">{age.toFixed(1)}</div></div>
          <div><div className="text-[11px] text-slate-400">{t("輝面比")}</div><div className="font-mono font-semibold">{illum}%</div></div>
          <div><div className="text-[11px] text-slate-400">{t("次の満月")}／{t("次の新月")}</div><div className="font-mono text-sm font-semibold">{fmtDate(addDays(selDate, daysToFull))}／{fmtDate(addDays(selDate, daysToNew))}</div></div>
        </div>
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className="mb-2 flex items-center justify-between">
          <button className={BTN2} onClick={() => shiftMonth(-1)}>‹</button>
          <div className={SECT}>{vy}/{pad2(vm)}</div>
          <button className={BTN2} onClick={() => shiftMonth(1)}>›</button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-slate-500">
          {[t("日"), t("月"), t("火"), t("水"), t("木"), t("金"), t("土")].map((w, i) => <div key={i}>{w}</div>)}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (d === null) return <div key={i} />;
            const date = new Date(vy, vm - 1, d);
            const ds = fmtDate(date);
            const ph = phaseOf(moonAge(date));
            const isSel = ds === selected;
            const isToday = ds === todayStr();
            const hasMark = marks.some((m) => m.date === ds);
            return (
              <button key={i} onClick={() => setSelected(ds)} className={`flex flex-col items-center rounded-lg px-0.5 py-1 ring-1 ${isSel ? "bg-violet-600/40 ring-violet-400" : isToday ? "bg-slate-700/60 ring-slate-500" : "ring-transparent hover:bg-slate-700/40"}`}>
                <span className="text-[11px] font-medium">{d}</span>
                <span className="text-sm leading-none">{ph.emoji}</span>
                {hasMark && <span className="text-[9px] text-amber-300"><LucideGlyph name="star" size={9} /></span>}
              </button>
            );
          })}
        </div>
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("月の観察記録")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <span className="text-sm">{selected}</span>
          <label className={`${LBL} min-w-40 flex-1`}>{t("メモ")}<input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t("例：雲の切れ間から見えた")} /></label>
          <button className={BTN} onClick={addMark}>{t("記録する")}</button>
        </div>
        {selMarks.length > 0 && (
          <div className="mt-2 flex flex-col gap-1">
            {selMarks.map((m) => (
              <div key={m.id} className="flex items-center gap-2 rounded-lg bg-slate-900/60 px-2.5 py-1.5 text-sm ring-1 ring-slate-700">
                {editMarkId === m.id ? markEditor : (
                  <>
                    <span className="flex-1">{m.memo || t("（メモなし）")}</span>
                    <button className={BTN2} onClick={() => beginEditMark(m)}>{t("編集")}</button>
                    <button className="text-rose-400" aria-label={t("削除")} onClick={() => setMarks((p) => p.filter((x) => x.id !== m.id))}><LucideGlyph name="x" size={13} /></button>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
        {marks.length > 0 && <p className="mt-2 text-xs text-slate-400">{t("記録の合計")}：{marks.length}{t("件")}</p>}
        {marks.length > 0 && (
          <div className="mt-3 flex flex-col gap-1">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div className={SECT}>{t("すべての観察記録")}</div>
              <label className={LBL}>{t("検索する文字列")}<input className={`${IN} w-40`} value={markQuery} onChange={(e) => setMarkQuery(e.target.value)} /></label>
            </div>
            {allMarks.map((m) => {
              const [my, mm, md] = m.date.split("-").map(Number);
              const mp = phaseOf(moonAge(new Date(my, (mm ?? 1) - 1, md ?? 1)));
              return (
                <div key={m.id} className="flex items-center gap-2 rounded-lg bg-slate-900/60 px-2.5 py-1.5 text-sm ring-1 ring-slate-700">
                  <button className="font-mono text-xs text-violet-300 underline-offset-2 hover:underline" onClick={() => { setSelected(m.date); setViewYm(m.date.slice(0, 7)); }}>{m.date}</button>
                  <span>{mp.emoji}</span>
                  {editMarkId === m.id ? markEditor : (
                    <>
                      <span className="flex-1 truncate">{m.memo || t("（メモなし）")}</span>
                      <button className={BTN2} onClick={() => beginEditMark(m)}>{t("編集")}</button>
                      <button className="text-rose-400" aria-label={t("削除")} onClick={() => setMarks((p) => p.filter((x) => x.id !== m.id))}><LucideGlyph name="x" size={13} /></button>
                    </>
                  )}
                </div>
              );
            })}
            {allMarks.length === 0 && <p className="text-xs text-slate-400">{markQuery}：0{t("件")}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
