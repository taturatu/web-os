import { useMemo, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal, AppHeader, Tabs, Switch, SEL } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily5";

/* ---------- daily5 共通の小さな部品（このファイル内専用、daily4 と同型） ---------- */
const SECT = "text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400";
const ACC: Record<string, { chip: string; grad: string; bar: string }> = {
  sky: { chip: "bg-sky-500/15 text-sky-300 ring-sky-400/40", grad: "from-sky-500/20", bar: "bg-sky-500" },
  emerald: { chip: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/40", grad: "from-emerald-500/20", bar: "bg-emerald-500" },
  amber: { chip: "bg-amber-500/15 text-amber-300 ring-amber-400/40", grad: "from-amber-500/20", bar: "bg-amber-500" },
  rose: { chip: "bg-rose-500/15 text-rose-300 ring-rose-400/40", grad: "from-rose-500/20", bar: "bg-rose-500" },
};
function Head({ icon, title, sub, acc }: { icon: string; title: string; sub: string; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return (
    <div className="flex items-center gap-3">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-xl ring-1 ${a.chip}`}><NamedIcon name={icon} size={20} /></div>
      <div className="min-w-0">
        <div className={H}>{title}</div>
        <div className="truncate text-xs text-slate-500 dark:text-slate-400">{sub}</div>
      </div>
    </div>
  );
}
function Kpi({ k, v, acc }: { k: string; v: string; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return (
    <div className={`rounded-2xl bg-gradient-to-br ${a.grad} to-transparent bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-600`}>
      <div className="text-[11px] text-slate-500 dark:text-slate-400">{k}</div>
      <div className="mt-0.5 break-all font-mono text-lg font-semibold leading-tight">{v}</div>
    </div>
  );
}
function todayStr(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/* ---------------- 服薬リマインダー ----------------
 * 注意（2026-12-03）: カタログID「medlog」は 400本化（newlife）で
 * 既に登録済みで、そちらの実装が本アプリの要件（達成率・連続日数・
 * 履歴）を満たすため、カタログへの二重登録はしていない（ID重複は
 * ストア／インストール管理を壊す）。本実装は時刻指定スケジュール型
 * の別実装として daily5 に置き、保存キーは既存と衝突しない
 * webos.medlog.schedule.v1 系を使う。 */
export interface MedScheduleItem { id: number; name: string; times: string[]; dose: string }
export function MedlogApp() {
  const [items, setItems] = useLocal<MedScheduleItem[]>("webos.medlog.schedule.v1", [
    { id: 1, name: "朝の薬", times: ["08:00"], dose: "1錠" },
    { id: 2, name: "夜の薬", times: ["21:00"], dose: "1錠" },
  ]);
  const [taken, setTaken] = useLocal<Record<string, Record<string, boolean>>>("webos.medlog.takenDaily.v1", {});
  const [name, setName] = useState("");
  const [timesText, setTimesText] = useState("08:00");
  const [dose, setDose] = useState("1錠");
  const [pendingOnly, setPendingOnly] = useState(false);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [doneOnly, setDoneOnly] = useState(false);
  const [medQuery, setMedQuery] = useState("");
  const [copiedMed, setCopiedMed] = useState(false);
  const [histDays, setHistDays] = useState(7);
  const [histFullOnly, setHistFullOnly] = useState(false);
  const [histMissOnly, setHistMissOnly] = useState(false);
  const [medDesc, setMedDesc] = useState(false);
  const [medPendingFirst, setMedPendingFirst] = useState(false);
  const [editMedId, setEditMedId] = useState<number | null>(null);
  const today = todayStr();
  const slots = useMemo(() => items.flatMap((m) => m.times.map((time) => ({ key: `${m.id}@${time}`, med: m, time })))
    .sort((a, b) => a.time.localeCompare(b.time)), [items]);
  const dayTaken = taken[today] ?? {};
  // 薬ごとの直近7日（今日を含む）の服用チェック数。履歴全体の集計とは別に、薬単位で続いているかを見る目安
  const medWeekDone = (m: MedScheduleItem): number => {
    let d = 0;
    for (let i = 0; i < 7; i++) {
      const rec = taken[todayStr(-i)] ?? {};
      for (const tm of m.times) if (rec[`${m.id}@${tm}`]) d++;
    }
    return d;
  };
  const doneToday = slots.filter((s) => dayTaken[s.key]).length;
  const rateToday = slots.length ? Math.round((doneToday / slots.length) * 100) : 0;
  const streak = useMemo(() => {
    if (!slots.length) return 0;
    let s = 0;
    for (let i = 0; i < 366; i++) {
      const rec = taken[todayStr(-i)] ?? {};
      const all = slots.every((sl) => rec[sl.key]);
      if (i === 0 && !all) continue; // 今日が未完了でも昨日までで数える
      if (!all) break;
      s++;
    }
    return s;
  }, [slots, taken]);
  const history = useMemo(() => {
    if (!slots.length) return [];
    return Array.from({ length: histDays }, (_, ix) => {
      const ds = todayStr(-ix);
      const rec = taken[ds] ?? {};
      const done = slots.filter((s) => rec[s.key]).length;
      const d = new Date();
      d.setDate(d.getDate() - ix);
      return { ds, dateLabel: `${d.getMonth() + 1}/${d.getDate()}`, done, pct: Math.round((done / slots.length) * 100) };
    });
  }, [slots, taken, histDays]);
  const nowTime = `${String(new Date().getHours()).padStart(2, "0")}:${String(new Date().getMinutes()).padStart(2, "0")}`;
  const futureUnchecked = slots.find((s) => !dayTaken[s.key] && s.time >= nowTime);
  const overdueUnchecked = slots.find((s) => !dayTaken[s.key] && s.time < nowTime);
  const nextSlot = slots.length === 0 ? null : doneToday >= slots.length ? slots[0] : (futureUnchecked ?? overdueUnchecked ?? slots[0]);
  const nextLabel = slots.length === 0 ? "" : doneToday >= slots.length ? t("明日") : futureUnchecked ? t("今日") : t("飲み忘れ");
  const nextRemain = (() => {
    if (!nextSlot || doneToday >= slots.length) return "";
    const [nh, nm] = nextSlot.time.split(":").map((x) => parseInt(x, 10));
    const [ch, cm] = nowTime.split(":").map((x) => parseInt(x, 10));
    const diff = (nh * 60 + nm) - (ch * 60 + cm);
    const fmt = (abs: number) => abs >= 60 ? `${Math.floor(abs / 60)}${t("時間")}${abs % 60 > 0 ? `${abs % 60}${t("分")}` : ""}` : `${abs}${t("分")}`;
    return diff > 0 ? `${t("あと")}${fmt(diff)}` : diff < 0 ? `${fmt(-diff)}${t("過ぎています")}` : t("今が服用時刻です");
  })();
  const medQ = medQuery.trim();
  const shownSlotsFiltered = slots.filter((s) => (!pendingOnly || !dayTaken[s.key]) && (!overdueOnly || (!dayTaken[s.key] && s.time < nowTime)) && (!doneOnly || dayTaken[s.key]) && (!medQ || s.med.name.includes(medQ) || s.med.dose.includes(medQ) || s.time.includes(medQ)));
  // 時刻降順トグルON時は表示順だけを逆転する（絞り込み・チェック操作・コピー対象の集合は変わらない）
  const shownSlotsBase = medDesc ? [...shownSlotsFiltered].reverse() : shownSlotsFiltered;
  // 未チェック先頭トグルON時は、現在の表示順を保ったまま未チェックを前・服用済みを後ろへ安定ソートする（表示順のみの変更）
  const shownSlots = medPendingFirst ? [...shownSlotsBase].sort((a, b) => Number(!!dayTaken[a.key]) - Number(!!dayTaken[b.key])) : shownSlotsBase;
  const overdueCount = slots.filter((s) => !dayTaken[s.key] && s.time < nowTime).length;
  const markNext = () => {
    if (!nextSlot || doneToday >= slots.length) return;
    setTaken((p) => ({ ...p, [today]: { ...(p[today] ?? {}), [nextSlot.key]: true } }));
  };
  const markAllToday = () => setTaken((p) => ({ ...p, [today]: { ...(p[today] ?? {}), ...Object.fromEntries(slots.map((s) => [s.key, true])) } }));
  const shownPendingCount = shownSlots.filter((s) => !dayTaken[s.key]).length;
  const markShown = () => setTaken((p) => ({ ...p, [today]: { ...(p[today] ?? {}), ...Object.fromEntries(shownSlots.map((s) => [s.key, true])) } }));
  const shownDoneCount = shownSlots.filter((s) => dayTaken[s.key]).length;
  const unmarkShown = () => setTaken((p) => ({ ...p, [today]: { ...(p[today] ?? {}), ...Object.fromEntries(shownSlots.map((s) => [s.key, false])) } }));
  const invertShown = () => setTaken((p) => { const cur = p[today] ?? {}; return { ...p, [today]: { ...cur, ...Object.fromEntries(shownSlots.map((s) => [s.key, !cur[s.key]])) } }; });
  const resetToday = () => setTaken((p) => ({ ...p, [today]: {} }));
  const copyToday = async () => {
    if (slots.length === 0) return;
    const lines = slots.map((s) => `${dayTaken[s.key] ? "☑" : "☐"} ${s.time} ${s.med.name}・${s.med.dose}${dayTaken[s.key] ? ` ✓ ${t("服用済み")}` : ""}`);
    try { await navigator.clipboard.writeText([`${t("今日")}（${today}） ${doneToday} / ${slots.length}`, ...lines].join("\n")); setCopiedMed(true); window.setTimeout(() => setCopiedMed(false), 1600); } catch { setCopiedMed(false); }
  };
  const [histSel, setHistSel] = useState<string | null>(null);
  const toggleHist = (key: string) => {
    if (!histSel) return;
    const ds = histSel;
    setTaken((p) => ({ ...p, [ds]: { ...(p[ds] ?? {}), [key]: !(p[ds] ?? {})[key] } }));
  };
  const [copiedHistDay, setCopiedHistDay] = useState(false);
  const copyHistDay = async () => {
    if (!histSel || slots.length === 0) return;
    const rec = taken[histSel] ?? {};
    const done = slots.filter((s) => rec[s.key]).length;
    const lines = slots.map((s) => `${rec[s.key] ? "☑" : "☐"} ${s.time} ${s.med.name}・${s.med.dose}${rec[s.key] ? ` ✓ ${t("服用済み")}` : ""}`);
    try { await navigator.clipboard.writeText([`${histSel} ${done} / ${slots.length}`, ...lines].join("\n")); setCopiedHistDay(true); window.setTimeout(() => setCopiedHistDay(false), 1600); } catch { setCopiedHistDay(false); }
  };
  const [copiedHistDone, setCopiedHistDone] = useState(false);
  const copyHistDone = async () => {
    if (!histSel || slots.length === 0) return;
    const rec = taken[histSel] ?? {};
    const doneSlots = slots.filter((s) => rec[s.key]);
    if (doneSlots.length === 0) return;
    const lines = doneSlots.map((s) => `☑ ${s.time} ${s.med.name}・${s.med.dose} ✓ ${t("服用済み")}`);
    try { await navigator.clipboard.writeText([`${histSel} ${t("服用済み")} ${doneSlots.length}${t("件")}`, ...lines].join("\n")); setCopiedHistDone(true); window.setTimeout(() => setCopiedHistDone(false), 1600); } catch { setCopiedHistDone(false); }
  };
  const [copiedHistPending, setCopiedHistPending] = useState(false);
  const copyHistPending = async () => {
    if (!histSel || slots.length === 0) return;
    const rec = taken[histSel] ?? {};
    const pending = slots.filter((s) => !rec[s.key]);
    if (pending.length === 0) return;
    const lines = pending.map((s) => `☐ ${s.time} ${s.med.name}・${s.med.dose}`);
    try { await navigator.clipboard.writeText([`${histSel} ${t("未チェックのみ")} ${pending.length}${t("件")}`, ...lines].join("\n")); setCopiedHistPending(true); window.setTimeout(() => setCopiedHistPending(false), 1600); } catch { setCopiedHistPending(false); }
  };
  const [copiedHistory, setCopiedHistory] = useState(false);
  const weekDone = history.reduce((a, h) => a + h.done, 0);
  const weekFullDays = slots.length ? history.filter((h) => h.done === slots.length).length : 0;
  // 表示期間内での最長連続完全達成（完全達成日数が何日続いたか。現在の連続達成とは別）
  const weekLongestStreak = (() => { let cur = 0; let max = 0; for (const h of history) { if (slots.length && h.done === slots.length) { cur++; if (cur > max) max = cur; } else cur = 0; } return max; })();
  const weekTotal = slots.length * history.length;
  const weekPct = weekTotal ? Math.round((weekDone / weekTotal) * 100) : 0;
  const copyHistory = async () => {
    if (history.length === 0 || slots.length === 0) return;
    const lines = history.map((h) => `${h.ds} ${h.done} / ${slots.length}（${h.pct}%）`);
    try { await navigator.clipboard.writeText([`${t("服薬リマインダー")} ${histDays}${t("日")}分`, `${t("合計")}：${weekDone} / ${weekTotal}（${weekPct}%）`, `${t("完全達成")}：${weekFullDays} / ${history.length}${t("日")}`, `${t("最長連続達成")}：${weekLongestStreak}${t("日")}`, ...lines].join("\n")); setCopiedHistory(true); window.setTimeout(() => setCopiedHistory(false), 1600); } catch { setCopiedHistory(false); }
  };
  const [copiedPending, setCopiedPending] = useState(false);
  const copyPending = async () => {
    const pending = slots.filter((s) => !dayTaken[s.key]);
    if (pending.length === 0) return;
    const lines = pending.map((s) => `☐ ${s.time} ${s.med.name}・${s.med.dose}${s.time < nowTime ? ` ⚠ ${t("飲み忘れ")}` : ""}`);
    try { await navigator.clipboard.writeText([`${t("今日")}（${today}） ${t("未チェックのみ")} ${pending.length}${t("件")}`, ...lines].join("\n")); setCopiedPending(true); window.setTimeout(() => setCopiedPending(false), 1600); } catch { setCopiedPending(false); }
  };
  const [copiedOverdue, setCopiedOverdue] = useState(false);
  const copyOverdue = async () => {
    const overdue = slots.filter((s) => !dayTaken[s.key] && s.time < nowTime);
    if (overdue.length === 0) return;
    const lines = overdue.map((s) => `☐ ${s.time} ${s.med.name}・${s.med.dose} ⚠ ${t("飲み忘れ")}`);
    try { await navigator.clipboard.writeText([`${t("今日")}（${today}） ⚠ ${t("飲み忘れ")} ${overdue.length}${t("件")}`, ...lines].join("\n")); setCopiedOverdue(true); window.setTimeout(() => setCopiedOverdue(false), 1600); } catch { setCopiedOverdue(false); }
  };
  const [copiedShown, setCopiedShown] = useState(false);
  const copyShown = async () => {
    if (shownSlots.length === 0) return;
    const lines = shownSlots.map((s) => `${dayTaken[s.key] ? "☑" : "☐"} ${s.time} ${s.med.name}・${s.med.dose}${dayTaken[s.key] ? ` ✓ ${t("服用済み")}` : !dayTaken[s.key] && s.time < nowTime ? ` ⚠ ${t("飲み忘れ")}` : ""}`);
    try { await navigator.clipboard.writeText([`${t("今日")}（${today}） ${t("表示中")} ${shownSlots.length}${t("件")}`, ...lines].join("\n")); setCopiedShown(true); window.setTimeout(() => setCopiedShown(false), 1600); } catch { setCopiedShown(false); }
  };
  const [copiedMedList, setCopiedMedList] = useState(false);
  const copyMedList = async () => {
    if (items.length === 0) return;
    const lines = items.map((m) => `${m.name}：${m.times.join(" / ")}・${m.dose}（${t("今日")} ${m.times.filter((tm) => dayTaken[`${m.id}@${tm}`]).length}/${m.times.length}・7${t("日")} ${medWeekDone(m)}/${m.times.length * 7}）`);
    try { await navigator.clipboard.writeText([`${t("服薬リマインダー")} ${items.length}${t("件")}`, ...lines].join("\n")); setCopiedMedList(true); window.setTimeout(() => setCopiedMedList(false), 1600); } catch { setCopiedMedList(false); }
  };
  const [copiedDone, setCopiedDone] = useState(false);
  const copyDone = async () => {
    const done = slots.filter((s) => dayTaken[s.key]);
    if (done.length === 0) return;
    const lines = done.map((s) => `☑ ${s.time} ${s.med.name}・${s.med.dose} ✓ ${t("服用済み")}`);
    try { await navigator.clipboard.writeText([`${t("今日")}（${today}） ${t("服用済み")} ${done.length}${t("件")}`, ...lines].join("\n")); setCopiedDone(true); window.setTimeout(() => setCopiedDone(false), 1600); } catch { setCopiedDone(false); }
  };
  const toggle = (key: string) => setTaken((p) => ({ ...p, [today]: { ...(p[today] ?? {}), [key]: !(p[today] ?? {})[key] } }));
  const cancelMedEdit = () => { setEditMedId(null); setName(""); };
  const add = () => {
    const times = timesText.split(/[,\s、]+/).map((x) => x.trim()).filter((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x));
    if (!name.trim() || times.length === 0) return;
    const nm = name.trim();
    // 編集モード中は新規追加（同名マージ含む）せず、対象の薬をその場で書き換える。IDは維持するので、
    // 時刻を変えなければ服用チェック（id@時刻キー）はそのまま引き継がれる。対象が消えていたら新規追加にフォールバック
    if (editMedId !== null) {
      setItems((p) => p.some((m) => m.id === editMedId)
        ? p.map((m) => m.id === editMedId ? { ...m, name: nm, times: [...new Set(times)].sort(), dose: dose.trim() || m.dose } : m)
        : [...p, { id: Date.now(), name: nm, times: [...new Set(times)].sort(), dose: dose.trim() || "1錠" }]);
      setEditMedId(null);
      setName("");
      return;
    }
    // 同じ名前の薬が既にある場合は新しい行を作らず、その薬へ服用時刻をマージする（用量は入力値で更新）。
    // IDは維持するので、既に付いている服用チェック（id@時刻キー）はそのまま引き継がれる
    setItems((p) => {
      const ix = p.findIndex((m) => m.name === nm);
      if (ix < 0) return [...p, { id: Date.now(), name: nm, times: [...new Set(times)].sort(), dose: dose.trim() || "1錠" }];
      const next = [...p];
      next[ix] = { ...next[ix], times: [...new Set([...next[ix].times, ...times])].sort(), dose: dose.trim() || next[ix].dose };
      return next;
    });
    setName("");
  };
  return (
    <div className={ROOT}>
      <Head icon="💊" title={t("服薬リマインダー")} sub={t("時刻ごとの服用チェックと連続達成の記録")} acc="rose" />
      <p className="text-xs text-slate-500 dark:text-slate-400">{t("薬と服用時刻を登録すると、今日の予定が時刻順に並びます。飲んだらチェックすると達成率と連続達成日数が分かります。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("今日の達成率")} v={`${rateToday}%`} acc="rose" />
        <Kpi k={t("連続達成")} v={`${streak}${t("日")}`} acc="rose" />
        <Kpi k={t("今日の予定")} v={`${doneToday} / ${slots.length}`} acc="rose" />
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-900 ring-1 ring-slate-600">
        <div className="h-full bg-rose-500" style={{ width: `${rateToday}%` }} />
      </div>
      {nextSlot && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-rose-500/10 px-3 py-2 ring-1 ring-rose-500/40">
          <span className="text-sm">{t("次の服用")}（{nextLabel}）</span>
          <span className="font-mono text-lg font-semibold">{nextSlot.time}</span>
          <span className="flex-1 text-sm">{nextSlot.med.name}・{nextSlot.med.dose}{nextRemain && <span className="block text-xs text-slate-500 dark:text-slate-400">{nextRemain}</span>}</span>
          <button className={`${BTN2} disabled:opacity-40`} disabled={slots.length === 0 || doneToday >= slots.length} title="次の服用1件だけを服用済みにします" onClick={markNext}><LucideGlyph name="check" size={13} /> {t("服用済み")}</button>
          <button className={`${BTN2} disabled:opacity-40`} disabled={slots.length === 0 || doneToday >= slots.length} onClick={markAllToday}>{t("今日を全て服用済みにする")}</button>
        </div>
      )}
      {history.length > 0 && (
        <div className="flex flex-col gap-1 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
          <div className="flex flex-wrap items-center gap-2 px-1 pb-1 text-sm" title={`直近${histDays}日間の服用チェックの合計と平均達成率です（今日を含みます）`}>
            <span className="font-semibold">{histDays}{t("日")}{t("合計")}</span>
            <span className="font-mono">{weekDone} / {weekTotal}（{weekPct}%）</span>
            <div className="h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-900">
              <div className="h-full bg-rose-500" style={{ width: `${weekPct}%` }} />
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">1{t("日")}{t("あたり")} {weekTotal ? (weekDone / history.length).toFixed(1) : "0"} / {slots.length}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400" title={`直近${histDays}日間のうち、その日の予定を全て服用済みにできた日数です（今日を含みます）`}>{t("完全達成")} {weekFullDays} / {history.length}{t("日")}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400" title={`直近${histDays}日間の中で、完全達成が最も長く続いた日数です（今日時点の連続達成とは別に数えます）`}>{t("最長連続達成")} {weekLongestStreak}{t("日")}</span>
            <span className="flex gap-1">
              {[7, 14, 30].map((d) => (
                <button key={d} className={histDays === d ? BTN : BTN2} aria-pressed={histDays === d} title={`履歴の表示期間を直近${d}日間に切り替えます（合計・完全達成日数・コピー内容も連動します）`} onClick={() => setHistDays(d)}>{d}{t("日")}</button>
              ))}
            </span>
            <button className={`${histFullOnly ? BTN : BTN2} disabled:opacity-40`} aria-pressed={histFullOnly} disabled={weekFullDays === 0} title="履歴の行を、その日の予定を全て服用済みにできた日（完全達成日）だけに絞り込みます。上の合計・完全達成日数などの集計は期間全体のままです" onClick={() => { setHistFullOnly((v) => !v); setHistMissOnly(false); }}><LucideGlyph name="check" size={13} /> {t("完全達成")}のみ（{weekFullDays}）</button>
            <button className={`${histMissOnly ? BTN : BTN2} disabled:opacity-40`} aria-pressed={histMissOnly} disabled={history.length - weekFullDays === 0} title="履歴の行を、その日の予定を1件でも飲み忘れた日（未達成のある日）だけに絞り込みます。飲み忘れの振り返り用で、完全達成のみとは同時に使えません。上の合計・完全達成日数などの集計は期間全体のままです" onClick={() => { setHistMissOnly((v) => !v); setHistFullOnly(false); }}>△ 未達成ありのみ（{history.length - weekFullDays}）</button>
          </div>
          {history.filter((h) => (!histFullOnly || (slots.length > 0 && h.done === slots.length)) && (!histMissOnly || (slots.length > 0 && h.done < slots.length))).map((h) => (
            <div key={h.ds} role="button" tabIndex={0} title="この日の服用チェックの内訳を表示します（もう一度押すと閉じます）" onClick={() => setHistSel((v) => (v === h.ds ? null : h.ds))} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setHistSel((v) => (v === h.ds ? null : h.ds)); } }} className={`flex cursor-pointer items-center gap-2 rounded-lg px-1 py-0.5 text-sm ${histSel === h.ds ? "bg-rose-500/10 ring-1 ring-rose-500/40" : "hover:bg-slate-200/60 dark:hover:bg-slate-700/40"}`}>
              <span className="w-14 shrink-0 font-mono">{h.ds === today ? t("今日") : h.dateLabel}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-900">
                <div className="h-full bg-rose-500" style={{ width: `${h.pct}%` }} />
              </div>
              <span className="w-16 shrink-0 text-right font-mono text-xs">{h.done} / {slots.length}（{h.pct}%）</span>
            </div>
          ))}
          {histFullOnly && history.filter((h) => slots.length > 0 && h.done === slots.length).length === 0 && (
            <p className="px-1 py-0.5 text-sm text-slate-500 dark:text-slate-400">{t("条件に合う日はありません。")}</p>
          )}
          {histMissOnly && history.filter((h) => slots.length > 0 && h.done < slots.length).length === 0 && (
            <p className="px-1 py-0.5 text-sm text-slate-500 dark:text-slate-400">{t("条件に合う日はありません。")}</p>
          )}
          <button className={`${BTN2} self-end`} title={`直近${histDays}日間の服用実績（日付・件数・達成率）をテキストでコピーします`} onClick={() => void copyHistory()}>{copiedHistory ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span>  : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{histDays}{t("日")}分</span>}</button>
        </div>
      )}
      {histSel && slots.length > 0 && (() => {
        const rec = taken[histSel] ?? {};
        const done = slots.filter((s) => rec[s.key]).length;
        return (
          <div className="flex flex-col gap-1 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-rose-500/40">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex-1 font-mono text-sm font-semibold">{histSel}：{done} / {slots.length}（{slots.length ? Math.round((done / slots.length) * 100) : 0}%）</span>
              <button className={BTN2} title="選択した日の服用チェックの内訳（時刻・薬名・用量・服用済みかどうか）をテキストでコピーします" onClick={() => void copyHistDay()}>{copiedHistDay ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("結果をコピー")}</span>}</button>
              <button className={`${BTN2} disabled:opacity-40`} disabled={done >= slots.length} title="選択した日にまだ飲んでいない予定だけをテキストでコピーします（過去日の飲み忘れ確認・共有に使えます）" onClick={() => void copyHistPending()}>{copiedHistPending ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("未チェックのみ")}（{slots.length - done}）</span>}</button>
              <button className={`${BTN2} disabled:opacity-40`} disabled={done === 0} title="選択した日に飲んだ予定だけをテキストでコピーします（過去日の服用実績の共有に使えます。未チェックのみコピーの対です）" onClick={() => void copyHistDone()}>{copiedHistDone ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("服用済み")}（{done}）</span>}</button>
              <button className={BTN2} title="日別の内訳を閉じます" onClick={() => setHistSel(null)}><LucideGlyph name="x" size={13} /></button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className={`${BTN2} disabled:opacity-40`} disabled={done >= slots.length} title="選択した日の服用チェックを全て付けます（この日の記録だけが変わります）" onClick={() => setTaken((p) => ({ ...p, [histSel]: Object.fromEntries(slots.map((s) => [s.key, true])) }))}><LucideGlyph name="check" size={13} /> {t("全てチェック")}（{histSel}）</button>
              <button className={`${BTN2} disabled:opacity-40`} disabled={done === 0} title="選択した日の服用チェックを全て外します（この日の記録だけが変わります）" onClick={() => setTaken((p) => ({ ...p, [histSel]: {} }))}><LucideGlyph name="x" size={13} /> {t("全チェック解除")}（{histSel}）</button>
              <button className={BTN2} title="選択した日の服用チェックを1件ずつ反転します（服用済みは未チェックに、未チェックは服用済みになります。この日の記録だけが変わり、今日のチェックは変わりません）" onClick={() => setTaken((p) => { const cur = p[histSel] ?? {}; return { ...p, [histSel]: { ...cur, ...Object.fromEntries(slots.map((s) => [s.key, !cur[s.key]])) } }; })}>⇄ チェック反転（{histSel}）</button>
              <button className={`${BTN2} disabled:opacity-40`} disabled={histSel === today} title="選択した日の服用チェックの並びを、そのまま今日の記録へコピーします（今日のチェックは選択した日の内容で置き換わります。選択した日の記録自体は変わりません）" onClick={() => setTaken((p) => ({ ...p, [today]: { ...(p[histSel] ?? {}) } }))}>⧉ この日の記録を{t("今日")}へコピー</button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">チェックを付け外しすると、この日の記録をその場で直せます（達成率・連続達成・{histDays}日合計も連動して再計算されます）。</p>
            {slots.map((s) => (
              <label key={s.key} className="flex cursor-pointer flex-wrap items-center gap-2 text-sm" title="この日の服用チェックを付け外しして記録を修正します">
                <input type="checkbox" checked={!!rec[s.key]} onChange={() => toggleHist(s.key)} />
                <span className="font-mono font-semibold">{s.time}</span>
                <span className="flex-1">{s.med.name}<span className="ml-1 text-xs text-slate-500 dark:text-slate-400">{s.med.dose}</span></span>
                {rec[s.key] && <span className="text-sm text-rose-300"><LucideGlyph name="check" size={13} /> {t("服用済み")}</span>}
              </label>
            ))}
          </div>
        );
      })()}
      {slots.length > 0 && (
        <div className="flex gap-2">
          <input className={`${IN} flex-1`} value={medQuery} onChange={(e) => setMedQuery(e.target.value)} placeholder={t("薬を検索")} aria-label={t("薬を検索")} />
          {medQuery !== "" && <button className={BTN2} title="検索条件を消して全ての予定を表示します" onClick={() => setMedQuery("")}><LucideGlyph name="x" size={13} /></button>}
        </div>
      )}
      <div className="flex flex-col gap-1">
        {slots.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("まだ薬が登録されていません。")}</p>}
        {medQ && slots.length > 0 && shownSlots.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う予定はありません。")}</p>}
        {pendingOnly && !medQ && slots.length > 0 && shownSlots.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400"><LucideGlyph name="check" size={13} /> {t("今日")}：{t("服用済み")}</p>}
        {overdueOnly && !pendingOnly && slots.length > 0 && shownSlots.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う予定はありません。")}</p>}
        {doneOnly && !medQ && !pendingOnly && !overdueOnly && slots.length > 0 && shownSlots.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う予定はありません。")}</p>}
        {shownSlots.map((s) => (
          <label key={s.key} className={`flex cursor-pointer flex-wrap items-center gap-2 rounded-2xl px-3 py-2 ring-1 ${dayTaken[s.key] ? "bg-rose-500/10 ring-rose-500/40" : "bg-slate-100 dark:bg-slate-800/60 ring-slate-300 dark:ring-slate-700"}`}>
            <input type="checkbox" checked={!!dayTaken[s.key]} onChange={() => toggle(s.key)} />
            <span className="font-mono text-lg font-semibold">{s.time}</span>
            <span className="flex-1">{s.med.name}<span className="block text-xs text-slate-500 dark:text-slate-400">{s.med.dose}</span></span>
            {!dayTaken[s.key] && s.time < nowTime && <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-400/40"><LucideGlyph name="triangle-alert" size={13} /> {t("飲み忘れ")}</span>}
            {dayTaken[s.key] && <span className="text-sm text-rose-300"><LucideGlyph name="check" size={13} /> {t("服用済み")}</span>}
          </label>
        ))}
      </div>
      {slots.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button className={`${BTN2} disabled:opacity-40`} disabled={doneToday === 0} title="今日の服用チェックを全て外します（誤って一括チェックした時の取り消し用）" onClick={resetToday}>{t("全チェック解除")}（{t("今日")}）</button>
          <button className={pendingOnly ? BTN : BTN2} aria-pressed={pendingOnly} title="今日まだ飲んでいない予定だけを表示します" onClick={() => setPendingOnly((v) => !v)}>{t("未チェックのみ")}（{slots.length - doneToday}）</button>
          <button className={overdueOnly ? BTN : BTN2} aria-pressed={overdueOnly} title="服用時刻を過ぎてもまだ飲んでいない予定（飲み忘れ）だけを表示します。検索とも組み合わせられます" onClick={() => setOverdueOnly((v) => !v)}><LucideGlyph name="triangle-alert" size={13} /> {t("飲み忘れ")}（{overdueCount}）</button>
          <button className={doneOnly ? BTN : BTN2} aria-pressed={doneOnly} title="今日すでに飲んだ予定だけを表示します（服用実績の確認用）。検索とも組み合わせられます" onClick={() => setDoneOnly((v) => !v)}><LucideGlyph name="check" size={13} /> {t("服用済み")}（{doneToday}）</button>
          <button className={medDesc ? BTN : BTN2} aria-pressed={medDesc} title="今日の予定の表示順を時刻の新しい順（降順）に切り替えます。もう一度押すと時刻順（昇順）に戻ります。チェック状態や絞り込みは変わりません" onClick={() => setMedDesc((v) => !v)}>{medDesc ? "↑" : "↓"} {t("時刻順")}</button>
          <button className={`${medPendingFirst ? BTN : BTN2} disabled:opacity-40`} aria-pressed={medPendingFirst} disabled={doneToday === 0 || doneToday >= slots.length} title="今日の予定の表示順を、まだ飲んでいない予定を先頭側へ並び替えます（服用済みは後ろへ。各グループ内は現在の時刻順のままです）。チェック状態や絞り込みは変わりません" onClick={() => setMedPendingFirst((v) => !v)}>↑ {t("未チェックを先頭へ")}</button>
          <button className={BTN2} title="今日の服用予定と服用済みかどうかをテキストでコピーします（家族への共有などに使えます）" onClick={() => void copyToday()}>{copiedMed ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("今日の予定")}</span>}</button>
          <button className={`${BTN2} disabled:opacity-40`} disabled={slots.length - doneToday === 0} title="今日まだ飲んでいない予定だけをテキストでコピーします（飲み忘れの共有などに使えます）" onClick={() => void copyPending()}>{copiedPending ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("未チェックのみ")}（{slots.length - doneToday}）</span>}</button>
          <button className={`${BTN2} disabled:opacity-40`} disabled={overdueCount === 0} title="服用時刻を過ぎてもまだ飲んでいない予定（飲み忘れ）だけをテキストでコピーします（未チェック全体ではなく時刻超過分だけを共有できます）" onClick={() => void copyOverdue()}>{copiedOverdue ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span>  : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} /><LucideGlyph name="triangle-alert" size={12} />{t("飲み忘れ")}（{overdueCount}）</span>}</button>
          <button className={`${BTN2} disabled:opacity-40`} disabled={doneToday === 0} title="今日すでに飲んだ予定だけをテキストでコピーします（服用実績の共有などに使えます）" onClick={() => void copyDone()}>{copiedDone ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("服用済み")}（{doneToday}）</span>}</button>
          <button className={`${BTN2} disabled:opacity-40`} disabled={shownSlots.length === 0} title="いま画面に表示されている予定（検索・未チェックのみの絞り込み後）だけをテキストでコピーします" onClick={() => void copyShown()}>{copiedShown ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("表示中")}（{shownSlots.length}）</span>}</button>
          <button className={`${BTN2} disabled:opacity-40`} disabled={shownPendingCount === 0} title="いま画面に表示されている予定（検索・未チェックのみの絞り込み後）だけを服用済みにします（絞り込みで隠れている予定は変わりません）" onClick={markShown}><LucideGlyph name="check" size={13} /> {t("表示中")}（{shownPendingCount}）</button>
          <button className={`${BTN2} disabled:opacity-40`} disabled={shownDoneCount === 0} title="いま画面に表示されている予定（検索・絞り込み後）だけチェックを外します（絞り込みで隠れている予定は変わりません）" onClick={unmarkShown}><LucideGlyph name="x" size={13} /> {t("全チェック解除")}（{t("表示中")}）</button>
          <button className={`${BTN2} disabled:opacity-40`} disabled={shownSlots.length === 0} title="いま画面に表示されている予定のチェックを1件ずつ反転します（服用済みは未チェックに、未チェックは服用済みになります。絞り込みで隠れている予定は変わりません）" onClick={invertShown}>⇄ チェック反転（{t("表示中")}）</button>
          {(pendingOnly || overdueOnly || doneOnly || medQ || medDesc || medPendingFirst) && (
            <button className={BTN2} title="検索・未チェックのみ・飲み忘れ・服用済みのみの絞り込みと時刻降順・未チェック先頭をまとめて解除して、全ての予定を時刻順に表示します（服用チェックは変わりません）" onClick={() => { setPendingOnly(false); setOverdueOnly(false); setDoneOnly(false); setMedQuery(""); setMedDesc(false); setMedPendingFirst(false); }}><LucideGlyph name="x" size={13} /> 絞り込みリセット</button>
          )}
        </div>
      )}
      <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
        <div className="flex flex-wrap items-center gap-2">
          <div className={SECT}>{editMedId !== null ? `${t("薬")}を編集` : t("薬を追加")}</div>
          {editMedId !== null && <span className="text-xs text-slate-500 dark:text-slate-400">編集中は「{t("更新")}」でその薬を書き換えます（薬名の変更もできます。新しい薬は増えません）</span>}
          {editMedId !== null && <button className={BTN2} title="編集を取り消して入力欄の薬名を空に戻します（薬は変わりません）" onClick={cancelMedEdit}><LucideGlyph name="x" size={13} /> 編集をやめる</button>}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <input className={`${IN} min-w-32 flex-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("薬名（例：朝の薬）")} onKeyDown={(e) => e.key === "Enter" && add()} />
          <label className={LBL}>{t("服用時刻（カンマ区切りで複数可）")}
            <input className={`${IN} w-44 font-mono`} value={timesText} onChange={(e) => setTimesText(e.target.value)} placeholder="08:00, 20:00" />
          </label>
          <label className={LBL}>{t("用量")}
            <input className={`${IN} w-24`} value={dose} onChange={(e) => setDose(e.target.value)} placeholder="1錠" />
          </label>
          <button className={BTN} onClick={add}>{editMedId !== null ? t("更新") : t("追加")}</button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("用量")}：</span>
          {["1錠", "2錠", "1包", "1カプセル", "5ml"].map((d) => (
            <button key={d} className={dose === d ? BTN : BTN2} aria-pressed={dose === d} title={`用量を「${d}」にセットします`} onClick={() => setDose(d)}>{d}</button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("服用時刻（カンマ区切りで複数可）")}：</span>
          {["07:00", "08:00", "12:00", "18:00", "21:00", "22:00"].map((tm) => {
            const curTimes = timesText.split(/[,\s、]+/).map((x) => x.trim()).filter((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x));
            const on = curTimes.includes(tm);
            return (
              <button key={tm} className={on ? BTN : BTN2} aria-pressed={on} title={on ? `服用時刻から「${tm}」を外します` : `服用時刻に「${tm}」を追加します（時刻順に並べます）`} onClick={() => {
                const next = on ? curTimes.filter((x) => x !== tm) : [...new Set([...curTimes, tm])].sort();
                setTimesText(next.join(", "));
              }}>{tm}</button>
            );
          })}
        </div>
        {items.length > 0 && (
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            <button className={`${BTN2} disabled:opacity-40`} disabled={items.length < 2} title="服用時刻順に並び替えます" onClick={() => setItems((p) => [...p].sort((a, b) => (a.times[0] ?? "").localeCompare(b.times[0] ?? "") || a.name.localeCompare(b.name, "ja")))}>{t("時刻順")}</button>
            <button className={`${BTN2} disabled:opacity-40`} disabled={items.length < 2} title="薬名順に並び替えます" onClick={() => setItems((p) => [...p].sort((a, b) => a.name.localeCompare(b.name, "ja") || (a.times[0] ?? "").localeCompare(b.times[0] ?? "")))}>{t("名前順")}</button>
            <button className={BTN2} title="登録済みの薬の一覧（薬名・服用時刻・用量）をテキストでコピーします（今日のチェック状態は含みません）" onClick={() => void copyMedList()}>{copiedMedList ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("登録済みの薬")}（{items.length}）</span>}</button>
          </div>
        )}
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("バッジ：今日／7日はチェック済み回数／予定回数、最短間隔は服用時刻同士の最短間隔（1時間未満は警告色）。並び替え：時刻順は今日の予定にも連動、名前順でも今日の予定は時刻順のまま")}</p>
        <div className="mt-2 flex flex-col gap-1">
          {items.map((m) => {
            const medDone = m.times.filter((tm) => dayTaken[`${m.id}@${tm}`]).length;
            return (
            <div key={m.id} className={`flex flex-wrap items-center gap-2 text-sm ${editMedId === m.id ? "rounded-xl bg-rose-500/10 px-2 py-1 ring-1 ring-rose-500/50" : ""}`}>
              <span className="flex-1">{m.name}（{m.times.join(" / ")}・{m.dose}）</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${m.times.length > 0 && medDone === m.times.length ? "bg-emerald-500/20 text-emerald-700 ring-emerald-400/40 dark:text-emerald-300" : "bg-slate-200/60 text-slate-500 dark:bg-slate-700/40 dark:text-slate-400"}`} title="今日の服用状況">{t("今日")} {medDone}/{m.times.length}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${m.times.length > 0 && medWeekDone(m) === m.times.length * 7 ? "bg-emerald-500/20 text-emerald-700 ring-emerald-400/40 dark:text-emerald-300" : "bg-slate-200/60 text-slate-500 dark:bg-slate-700/40 dark:text-slate-400"}`} title="直近7日の服用状況">7{t("日")} {medWeekDone(m)}/{m.times.length * 7}</span>
              {m.times.length >= 2 && (() => { const mins = m.times.map((tm) => { const [h, mm] = tm.split(":").map((x) => parseInt(x, 10)); return h * 60 + mm; }).sort((a, b) => a - b); const gaps = mins.slice(1).map((v, ix) => v - mins[ix]); const minGap = Math.min(...gaps); const gapLabel = minGap >= 60 ? `${Math.floor(minGap / 60)}${t("時間")}${minGap % 60 > 0 ? `${minGap % 60}${t("分")}` : ""}` : `${minGap}${t("分")}`; const tooClose = minGap < 60; return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${tooClose ? "bg-amber-500/20 text-amber-300 ring-amber-400/40" : "bg-slate-200/60 text-slate-500 dark:bg-slate-700/40 dark:text-slate-400"}`} title="最短の服用間隔">{tooClose ? "⚠ " : ""}最短間隔 {gapLabel}</span>; })()}
              <button className={`${BTN2} disabled:opacity-40`} disabled={m.times.length === 0} title={m.times.length > 0 && medDone === m.times.length ? "この薬の今日分（全時刻）の服用チェックをまとめて外します（他の薬のチェックは変わりません）" : "この薬の今日分（全時刻）をまとめて服用済みにします（他の薬のチェックは変わりません）"} onClick={() => { const allDone = m.times.length > 0 && medDone === m.times.length; setTaken((p) => ({ ...p, [today]: { ...(p[today] ?? {}), ...Object.fromEntries(m.times.map((tm) => [`${m.id}@${tm}`, !allDone])) } })); }}>{m.times.length > 0 && medDone === m.times.length ? `✕ ${t("今日")}分` : `✓ ${t("今日")}分`}</button>
              <button className="text-teal-400" aria-label={`${m.name}を編集`} title="この薬の内容を上の入力欄に読み込んで編集モードにします。「更新」を押すとこの薬がその場で書き換わります（薬名の変更もできます。時刻を変えなければ今日の服用チェックはそのまま残ります）" onClick={() => { setName(m.name); setTimesText(m.times.join(", ")); setDose(m.dose); setEditMedId(m.id); }}><LucideGlyph name="pencil" size={13} /></button>
              <button className="text-sky-400" aria-label={`${m.name}を複製`} title="同じ薬・時刻・用量を直後に複製します（チェックは引き継ぎません）" onClick={() => setItems((p) => { const ix = p.findIndex((x) => x.id === m.id); if (ix < 0) return p; const copy: MedScheduleItem = { ...m, id: Date.now() + Math.floor(Math.random() * 1000) }; return [...p.slice(0, ix + 1), copy, ...p.slice(ix + 1)]; })}><LucideGlyph name="copy" size={13} /></button>
              <button className="text-rose-400" aria-label={`${m.name}を削除`} onClick={() => { setItems((p) => p.filter((x) => x.id !== m.id)); if (editMedId === m.id) cancelMedEdit(); }}><LucideGlyph name="x" size={13} /></button>
            </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ---------------- 持ち物リスト ----------------
 * 注意（2026-12-03）: カタログID「packing」も newlife で登録済みで
 * テンプレート・進捗つきの実装が既にあるため二重登録はしない。
 * 本実装はカテゴリ表示に絞った別実装として daily5 に置き、保存
 * キーは既存と衝突しない webos.packing.checklist.v1 を使う。 */
export interface PackCheckItem { id: number; name: string; cat: string; done: boolean; qty?: number }
const PACK_TEMPLATES: Record<string, { name: string; cat: string }[]> = {
  "旅行": [
    { name: "パスポート／身分証", cat: "貴重品" }, { name: "財布・カード", cat: "貴重品" }, { name: "スマホ充電器", cat: "電子機器" },
    { name: "着替え", cat: "衣類" }, { name: "下着・靴下", cat: "衣類" }, { name: "洗面用具", cat: "日用品" }, { name: "常備薬", cat: "日用品" },
  ],
  "出張": [
    { name: "PC・充電器", cat: "電子機器" }, { name: "名刺", cat: "仕事" }, { name: "資料", cat: "仕事" },
    { name: "スーツ／仕事着", cat: "衣類" }, { name: "洗面用具", cat: "日用品" }, { name: "財布・カード", cat: "貴重品" },
  ],
  "キャンプ": [
    { name: "テント", cat: "キャンプ用品" }, { name: "寝袋", cat: "キャンプ用品" }, { name: "ランタン", cat: "キャンプ用品" },
    { name: "着替え", cat: "衣類" }, { name: "タオル", cat: "日用品" }, { name: "虫よけ", cat: "日用品" }, { name: "飲み物・食料", cat: "食料" },
  ],
};
export function PackingApp() {
  const [items, setItems] = useLocal<PackCheckItem[]>("webos.packing.checklist.v1", []);
  const [name, setName] = useState("");
  const [cat, setCat] = useState("日用品");
  const [editPackId, setEditPackId] = useState<number | null>(null);
  const [uncheckedOnly, setUncheckedOnly] = useState(false);
  const [doneOnly, setDoneOnly] = useState(false);
  const [hideDoneCats, setHideDoneCats] = useState(false);
  const [catFilter, setCatFilter] = useState<string>("all");
  const [copiedPack, setCopiedPack] = useState(false);
  const [copiedPackPending, setCopiedPackPending] = useState(false);
  const [copiedPackDone, setCopiedPackDone] = useState(false);
  const [copiedPackVisible, setCopiedPackVisible] = useState(false);
  const [copiedPackSummary, setCopiedPackSummary] = useState(false);
  const [copiedPackCat, setCopiedPackCat] = useState<string | null>(null);
  const [copiedPackCatPending, setCopiedPackCatPending] = useState<string | null>(null);
  const [copiedPackCatDone, setCopiedPackCatDone] = useState<string | null>(null);
  const [collapsedCats, setCollapsedCats] = useState<string[]>([]);
  const [renameCat, setRenameCat] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  // カテゴリ名をまとめて変更する。そのカテゴリの持ち物全部に加え、絞り込み・折りたたみ状態・追加フォームのカテゴリも連動させる
  const confirmRenameCat = (from: string) => {
    const to = renameText.trim();
    setRenameCat(null);
    if (!to || to === from) return;
    setItems((p) => p.map((x) => x.cat === from ? { ...x, cat: to } : x));
    if (catFilter === from) setCatFilter(to);
    setCollapsedCats((p) => p.map((c) => c === from ? to : c));
    if (cat === from) setCat(to);
  };
  const [tplMsg, setTplMsg] = useState<string | null>(null);
  // 直前に削除した持ち物1件の控え（削除の取り消し用）。別の持ち物を消すと控えはそちらへ差し替わる
  const [lastDeletedPack, setLastDeletedPack] = useState<{ item: PackCheckItem; index: number } | null>(null);
  const undoDeletePack = () => {
    if (!lastDeletedPack) return;
    const snap = lastDeletedPack;
    setLastDeletedPack(null);
    setItems((p) => p.some((x) => x.id === snap.item.id) ? p : [...p.slice(0, Math.min(snap.index, p.length)), snap.item, ...p.slice(Math.min(snap.index, p.length))]);
  };
  const copyPackCat = async (catName: string, catItemsAll: PackCheckItem[]) => {
    if (catItemsAll.length === 0) return;
    const catDone = catItemsAll.filter((i) => i.done).length;
    const lines = catItemsAll.map((i) => `${i.done ? "☑" : "☐"} ${i.name}`);
    try { await navigator.clipboard.writeText([`${t("持ち物リスト")} [${catName}] ${catDone} / ${catItemsAll.length}`, ...lines].join("\n")); setCopiedPackCat(catName); window.setTimeout(() => setCopiedPackCat(null), 1600); } catch { setCopiedPackCat(null); }
  };
  // カテゴリ内の未チェックだけコピー（全体の未チェックコピーとは別に、そのカテゴリの詰め忘れだけを共有・確認する用）
  const copyPackCatPending = async (catName: string, catItemsAll: PackCheckItem[]) => {
    const pending = catItemsAll.filter((i) => !i.done);
    if (pending.length === 0) return;
    const lines = pending.map((i) => `☐ ${i.name}`);
    try { await navigator.clipboard.writeText([`${t("持ち物リスト")} [${catName}] ${t("未チェックのみ")} ${pending.length}${t("件")}`, ...lines].join("\n")); setCopiedPackCatPending(catName); window.setTimeout(() => setCopiedPackCatPending(null), 1600); } catch { setCopiedPackCatPending(null); }
  };
  // カテゴリ内のチェック済みだけコピー（全体のチェック済みコピーとは別に、そのカテゴリで準備が終わった物だけを共有・確認する用。未チェックのみコピーの対）
  const copyPackCatDone = async (catName: string, catItemsAll: PackCheckItem[]) => {
    const doneItems = catItemsAll.filter((i) => i.done);
    if (doneItems.length === 0) return;
    const lines = doneItems.map((i) => `☑ ${i.name}`);
    try { await navigator.clipboard.writeText([`${t("持ち物リスト")} [${catName}] ${t("チェック済み")} ${doneItems.length}${t("件")}`, ...lines].join("\n")); setCopiedPackCatDone(catName); window.setTimeout(() => setCopiedPackCatDone(null), 1600); } catch { setCopiedPackCatDone(null); }
  };
  const [query, setQuery] = useState("");
  const doneCount = items.filter((i) => i.done).length;
  const uncheckedCount = items.length - doneCount;
  const dupCount = items.length - new Set(items.map((i) => i.name)).size;
  const dedupeItems = () => setItems((p) => {
    const seen = new Map<string, PackCheckItem>();
    for (const x of p) {
      const prev = seen.get(x.name);
      if (!prev) seen.set(x.name, x);
      else if (x.done && !prev.done) seen.set(x.name, { ...prev, done: true });
    }
    return [...seen.values()];
  });
  const pct = items.length ? Math.round((doneCount / items.length) * 100) : 0;
  const loadTemplate = (tpl: string) => {
    const have = new Set(items.map((i) => i.name));
    const tplItems = PACK_TEMPLATES[tpl] ?? [];
    const add = tplItems.filter((x) => !have.has(x.name))
      .map((x, ix) => ({ id: Date.now() + ix, name: x.name, cat: x.cat, done: false }));
    setItems((p) => [...p, ...add]);
    const skipped = tplItems.length - add.length;
    setTplMsg(add.length === 0
      ? `${tpl}${t("テンプレート")}：${t("追加")} 0${t("件")}（全て登録済みです）`
      : `${tpl}${t("テンプレート")}：${add.length}${t("件")}${t("追加")}${skipped > 0 ? `（${skipped}${t("件")}は登録済みのためスキップ）` : ""}`);
  };
  const loadAllTemplates = () => {
    const have = new Set(items.map((i) => i.name));
    const seen = new Set<string>();
    const uniq = Object.values(PACK_TEMPLATES).flat().filter((x) => { if (seen.has(x.name)) return false; seen.add(x.name); return true; });
    const addItems = uniq.filter((x) => !have.has(x.name))
      .map((x, ix) => ({ id: Date.now() + ix, name: x.name, cat: x.cat, done: false }));
    setItems((p) => [...p, ...addItems]);
    const skipped = uniq.length - addItems.length;
    setTplMsg(addItems.length === 0
      ? `${t("全テンプレート")}：${t("追加")} 0${t("件")}（全て登録済みです）`
      : `${t("全テンプレート")}：${addItems.length}${t("件")}${t("追加")}${skipped > 0 ? `（${skipped}${t("件")}は登録済みのためスキップ）` : ""}`);
  };
  const add = () => {
    if (!name.trim()) return;
    // 編集モード中は新規追加せず、対象の持ち物をその場で書き換える（チェック状態とIDは維持。対象が消えていたら新規追加にフォールバック）
    if (editPackId !== null) {
      setItems((p) => p.some((x) => x.id === editPackId)
        ? p.map((x) => x.id === editPackId ? { ...x, name: name.trim(), cat } : x)
        : [...p, { id: Date.now(), name: name.trim(), cat, done: false }]);
      setEditPackId(null);
    } else {
      setItems((p) => [...p, { id: Date.now(), name: name.trim(), cat, done: false }]);
    }
    setName("");
  };
  const cancelPackEdit = () => { setEditPackId(null); setName(""); };
  const copyPackList = async () => {
    if (items.length === 0) return;
    const lines = items.map((i) => `${i.done ? "☑" : "☐"} [${i.cat}] ${i.name}`);
    try { await navigator.clipboard.writeText([`${t("持ち物リスト")} ${doneCount} / ${items.length}（${pct}%）`, ...lines].join("\n")); setCopiedPack(true); window.setTimeout(() => setCopiedPack(false), 1600); } catch { setCopiedPack(false); }
  };
  const copyPackPending = async () => {
    const pending = items.filter((i) => !i.done);
    if (pending.length === 0) return;
    const lines = pending.map((i) => `☐ [${i.cat}] ${i.name}`);
    try { await navigator.clipboard.writeText([`${t("持ち物リスト")} ${t("未チェックのみ")} ${pending.length}${t("件")}`, ...lines].join("\n")); setCopiedPackPending(true); window.setTimeout(() => setCopiedPackPending(false), 1600); } catch { setCopiedPackPending(false); }
  };
  const copyPackDone = async () => {
    const doneItems = items.filter((i) => i.done);
    if (doneItems.length === 0) return;
    const lines = doneItems.map((i) => `☑ [${i.cat}] ${i.name}`);
    try { await navigator.clipboard.writeText([`${t("持ち物リスト")} ${t("チェック済み")} ${doneItems.length}${t("件")}`, ...lines].join("\n")); setCopiedPackDone(true); window.setTimeout(() => setCopiedPackDone(false), 1600); } catch { setCopiedPackDone(false); }
  };
  // カテゴリ別の進捗サマリーだけをコピー（持ち物そのものの一覧ではなく、カテゴリごとのチェック済み数／全件数と進捗率の要約）
  const copyPackSummary = async () => {
    if (items.length === 0) return;
    const catNames = [...new Set(items.map((i) => i.cat))];
    const lines = catNames.map((c) => {
      const ci = items.filter((i) => i.cat === c);
      const cd = ci.filter((i) => i.done).length;
      const cp = ci.length ? Math.round((cd / ci.length) * 100) : 0;
      return `[${c}] ${cd} / ${ci.length}（${cp}%）${cd === ci.length ? ` ✓ ${t("チェック済み")}` : ""}`;
    });
    try { await navigator.clipboard.writeText([`${t("持ち物リスト")} ${doneCount} / ${items.length}（${pct}%）`, ...lines].join("\n")); setCopiedPackSummary(true); window.setTimeout(() => setCopiedPackSummary(false), 1600); } catch { setCopiedPackSummary(false); }
  };
  const cats = [...new Set(items.map((i) => i.cat))];
  const visibleItems = items.filter((i) => (!uncheckedOnly || !i.done) && (!doneOnly || i.done) && (catFilter === "all" || i.cat === catFilter) && (!query.trim() || i.name.includes(query.trim()) || i.cat.includes(query.trim())));
  // 全ての持ち物がチェック済みのカテゴリ（完了カテゴリ）の数。「完了カテゴリを隠す」トグルの対象
  const doneCatCount = cats.filter((c) => { const ci = items.filter((i) => i.cat === c); return ci.length > 0 && ci.every((i) => i.done); }).length;
  const copyPackVisible = async () => {
    if (visibleItems.length === 0) return;
    const visDone = visibleItems.filter((i) => i.done).length;
    const lines = visibleItems.map((i) => `${i.done ? "☑" : "☐"} [${i.cat}] ${i.name}`);
    try { await navigator.clipboard.writeText([`${t("持ち物リスト")} ${visDone} / ${visibleItems.length}`, ...lines].join("\n")); setCopiedPackVisible(true); window.setTimeout(() => setCopiedPackVisible(false), 1600); } catch { setCopiedPackVisible(false); }
  };
  return (
    <div className={ROOT}>
      <Head icon="backpack" title={t("持ち物リスト")} sub={t("テンプレートから作るカテゴリ付きチェックリスト")} acc="emerald" />
      <p className="text-xs text-slate-500 dark:text-slate-400">{t("旅行・出張・キャンプのテンプレートから持ち物を一括で作れます。チェックすると進捗が分かります。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("持ち物")} v={`${items.length}${t("件")}`} acc="emerald" />
        <Kpi k={t("チェック済み")} v={`${doneCount}${t("件")}`} acc="emerald" />
        <Kpi k={t("進捗")} v={`${pct}%`} acc="emerald" />
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-900 ring-1 ring-slate-600">
        <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
      </div>
      <div className="flex flex-wrap gap-2">
        {Object.keys(PACK_TEMPLATES).map((tpl) => (
          <button key={tpl} className={BTN2} onClick={() => loadTemplate(tpl)}>{tpl}{t("テンプレート")}</button>
        ))}
        <button className={BTN2} title="旅行・出張・キャンプの全テンプレートをまとめて読み込みます（同じ名前の持ち物は1件だけ追加します）" onClick={() => loadAllTemplates()}>{t("全テンプレート")}</button>
        <button className={BTN2} onClick={() => setItems((p) => p.map((x) => ({ ...x, done: false })))}>{t("全チェック解除")}</button>
        <button className={`${BTN2} disabled:opacity-40`} disabled={doneCount === 0} title="チェック済みの持ち物をまとめて削除します" onClick={() => setItems((p) => p.filter((x) => !x.done))}><LucideGlyph name="x" size={13} /> {t("チェック済み")}（{doneCount}）</button>
        <button className={BTN2} onClick={() => { setItems([]); setEditPackId(null); setName(""); }}>{t("リストを空にする")}</button>
        <button className={uncheckedOnly ? BTN : BTN2} aria-pressed={uncheckedOnly} onClick={() => setUncheckedOnly((v) => !v)}>{t("未チェックのみ")}（{uncheckedCount}）</button>
        <button className={doneOnly ? BTN : BTN2} aria-pressed={doneOnly} title="チェック済みの持ち物だけを表示します（準備が終わった物の確認用）。カテゴリ・検索・未チェックのみとも組み合わせられます" onClick={() => setDoneOnly((v) => !v)}><LucideGlyph name="check" size={13} /> {t("チェック済み")}のみ（{doneCount}）</button>
        <button className={`${hideDoneCats ? BTN : BTN2} disabled:opacity-40`} aria-pressed={hideDoneCats} disabled={doneCatCount === 0} title="全ての持ち物がチェック済みのカテゴリ（完了カテゴリ）の見出しと一覧を隠し、まだ準備が終わっていないカテゴリだけを表示します（持ち物やチェック状態は変わりません）" onClick={() => setHideDoneCats((v) => !v)}><LucideGlyph name="check" size={13} /> 完了カテゴリを隠す（{doneCatCount}）</button>
        <button className={`${BTN2} disabled:opacity-40`} disabled={uncheckedCount === 0} onClick={() => setItems((p) => p.map((x) => ({ ...x, done: true })))}>{t("全てチェック")}</button>
        <button className={`${BTN2} disabled:opacity-40`} disabled={doneCount === 0 || uncheckedCount === 0} title="未チェックの持ち物をリストの先頭側へ並び替えます（チェック済みは後ろへ）" onClick={() => setItems((p) => [...p.filter((x) => !x.done), ...p.filter((x) => x.done)])}>↑ {t("未チェックを先頭へ")}</button>
        <button className={`${BTN2} disabled:opacity-40`} disabled={doneCount === 0 || uncheckedCount === 0} title="チェック済みの持ち物をリストの先頭側へ並び替えます（未チェックは後ろへ）。準備が終わった物の確認用で、カテゴリ見出しの表示順もこの並びに連動します" onClick={() => setItems((p) => [...p.filter((x) => x.done), ...p.filter((x) => !x.done)])}>↓ {t("チェック済みを先頭へ")}</button>
        <button className={`${BTN2} disabled:opacity-40`} disabled={items.length < 2} title="持ち物を名前順（あいうえお順）に並び替えます。同じ名前の場合はカテゴリ順にします" onClick={() => setItems((p) => [...p].sort((a, b) => a.name.localeCompare(b.name, "ja") || a.cat.localeCompare(b.cat, "ja")))}>{t("名前順")}</button>
        <button className={`${BTN2} disabled:opacity-40`} disabled={items.length < 2 || cats.length < 2} title="持ち物をカテゴリ順に並び替えます（カテゴリ内は名前順）。カテゴリ見出しの表示順もこの並びに連動します" onClick={() => setItems((p) => [...p].sort((a, b) => a.cat.localeCompare(b.cat, "ja") || a.name.localeCompare(b.name, "ja")))}>{t("カテゴリ順")}</button>
        <button className={`${BTN2} disabled:opacity-40`} disabled={dupCount === 0} title="同じ名前の持ち物が複数ある場合に、先頭の1件へまとめます（どれか1件でもチェック済みなら、まとめた持ち物もチェック済みになります）" onClick={dedupeItems}>重複をまとめる（{dupCount}）</button>
        <button className={`${BTN2} disabled:opacity-40`} disabled={items.length === 0} title="持ち物リスト全体をチェック状態つきのテキストでコピーします（共有などに使えます）" onClick={() => void copyPackList()}>{copiedPack ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("持ち物リスト")}</span>}</button>
        <button className={`${BTN2} disabled:opacity-40`} disabled={uncheckedCount === 0} title="まだチェックしていない持ち物だけをテキストでコピーします（買い忘れ・詰め忘れの確認に使えます）" onClick={() => void copyPackPending()}>{copiedPackPending ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("未チェックのみ")}（{uncheckedCount}）</span>}</button>
        <button className={`${BTN2} disabled:opacity-40`} disabled={doneCount === 0} title="チェック済みの持ち物だけをテキストでコピーします（準備が終わった物の共有などに使えます）" onClick={() => void copyPackDone()}>{copiedPackDone ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("チェック済み")}（{doneCount}）</span>}</button>
        <button className={`${BTN2} disabled:opacity-40`} disabled={items.length === 0 || cats.length < 2} title="カテゴリごとの進捗（チェック済み数／全件数と進捗率）だけを要約したテキストでコピーします（持ち物そのものの一覧コピーとは別で、全体の進み具合の共有用です）" onClick={() => void copyPackSummary()}>{copiedPackSummary ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("カテゴリ")}別サマリー（{cats.length}）</span>}</button>
        <button className={`${BTN2} disabled:opacity-40`} disabled={visibleItems.length === 0} title="いま画面に表示されている持ち物（カテゴリ・検索・未チェックのみの絞り込み後）だけをチェック状態つきのテキストでコピーします" onClick={() => void copyPackVisible()}>{copiedPackVisible ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("表示中")}（{visibleItems.length}）</span>}</button>
        <button className={`${BTN2} disabled:opacity-40`} disabled={visibleItems.length === 0} title="いま画面に表示されている持ち物だけをまとめて切り替えます（絞り込み外の持ち物は変わりません）" onClick={() => { const ids = new Set(visibleItems.map((i) => i.id)); const allDone = visibleItems.every((i) => i.done); setItems((p) => p.map((x) => ids.has(x.id) ? { ...x, done: !allDone } : x)); }}>{visibleItems.length > 0 && visibleItems.every((i) => i.done) ? t("全チェック解除") : t("全てチェック")}（{t("表示中")}）</button>
        <button className={`${BTN2} disabled:opacity-40`} disabled={visibleItems.length === 0} title="いま画面に表示されている持ち物のチェックを1件ずつ反転します（チェック済みは未チェックに、未チェックはチェック済みになります。絞り込み外の持ち物は変わりません）" onClick={() => { const ids = new Set(visibleItems.map((i) => i.id)); setItems((p) => p.map((x) => ids.has(x.id) ? { ...x, done: !x.done } : x)); }}>⇄ チェック反転（{t("表示中")}）</button>
        <button className={`${BTN2} disabled:opacity-40`} disabled={items.length === 0} title="リストの全ての持ち物のチェックを1件ずつ反転します（チェック済みは未チェックに、未チェックはチェック済みになります。絞り込みで隠れている持ち物も対象です）" onClick={() => setItems((p) => p.map((x) => ({ ...x, done: !x.done })))}>⇄ チェック反転（{t("すべて")}）</button>
        <button className={`${BTN2} disabled:opacity-40`} disabled={cats.length === 0 || collapsedCats.length === 0} title="折りたたんでいる全カテゴリの持ち物一覧をまとめて展開します（持ち物やチェック状態は変わりません）" onClick={() => setCollapsedCats([])}><LucideGlyph name="play" size={11} /> 全て展開</button>
        <button className={`${BTN2} disabled:opacity-40`} disabled={cats.length === 0 || cats.every((c) => collapsedCats.includes(c))} title="全カテゴリの持ち物一覧をまとめて折りたたんで見出しだけにします（持ち物やチェック状態は変わりません。カテゴリ見出しの件数・進捗は残ります）" onClick={() => setCollapsedCats([...cats])}><LucideGlyph name="chevron-down" size={13} /> 全て折りたたむ</button>
        {(uncheckedOnly || doneOnly || query.trim() !== "" || catFilter !== "all") && (
          <button className={`${BTN2} disabled:opacity-40`} disabled={visibleItems.length === 0} title="いま画面に表示されている持ち物だけを削除します（絞り込みで隠れている持ち物は残ります）" onClick={() => { const ids = new Set(visibleItems.map((i) => i.id)); setItems((p) => p.filter((x) => !ids.has(x.id))); }}><LucideGlyph name="x" size={13} /> {t("表示中")}（{visibleItems.length}）</button>
        )}
        {(uncheckedOnly || doneOnly || query.trim() !== "" || catFilter !== "all" || hideDoneCats) && (
          <button className={BTN2} title="検索・カテゴリ・未チェックのみ・チェック済みのみ・完了カテゴリを隠すの絞り込みをまとめて解除して、全ての持ち物を表示します（持ち物自体は変わりません）" onClick={() => { setUncheckedOnly(false); setDoneOnly(false); setQuery(""); setCatFilter("all"); setHideDoneCats(false); }}><LucideGlyph name="x" size={13} /> 絞り込みリセット</button>
        )}
      </div>
      {tplMsg && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-emerald-500/10 px-3 py-2 ring-1 ring-emerald-500/40" title="直前に読み込んだテンプレートの結果です（重複した持ち物は追加されません）">
          <span className="flex-1 text-sm">{tplMsg}</span>
          <button className={BTN2} title="テンプレート読み込み結果の表示を閉じます（持ち物は変わりません）" onClick={() => setTplMsg(null)}><LucideGlyph name="x" size={13} /></button>
        </div>
      )}
      {lastDeletedPack && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-amber-500/10 px-3 py-2 ring-1 ring-amber-500/40" title="直前に削除した持ち物です。元に戻すと、元の位置・カテゴリ・チェック状態のまま復元されます">
          <span className="flex-1 text-sm"><LucideGlyph name="x" size={13} /> {lastDeletedPack.item.name}（[{lastDeletedPack.item.cat}]{lastDeletedPack.item.done ? ` ✓ ${t("チェック済み")}` : ""}）</span>
          <button className={BTN2} title="削除した持ち物を元の位置へ戻します" onClick={undoDeletePack}>↩ 元に戻す</button>
          <button className={BTN2} title="復元の控えを消します（持ち物は戻りません）" onClick={() => setLastDeletedPack(null)}><LucideGlyph name="x" size={13} /></button>
        </div>
      )}
      {(cats.length > 1 || catFilter !== "all") && (
        <div className="flex flex-wrap gap-1">
          <button className={catFilter === "all" ? BTN : BTN2} aria-pressed={catFilter === "all"} title="全カテゴリの持ち物を表示します（数字はチェック済み数／全件数です）" onClick={() => setCatFilter("all")}>{t("すべて")}（{doneCount}/{items.length}）</button>
          {cats.map((c) => (
            <button key={c} className={catFilter === c ? BTN : BTN2} aria-pressed={catFilter === c} title={`${c}カテゴリの持ち物だけを表示します（数字はチェック済み数／全件数です）`} onClick={() => setCatFilter(c)}>{c}（{items.filter((i) => i.cat === c && i.done).length}/{items.filter((i) => i.cat === c).length}）</button>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <input className={`${IN} flex-1`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("持ち物を検索")} aria-label={t("持ち物を検索")} />
        {query !== "" && <button className={BTN2} title="検索条件を消して全ての持ち物を表示します" onClick={() => setQuery("")}><LucideGlyph name="x" size={13} /></button>}
      </div>
      {items.length > 0 && (uncheckedOnly || doneOnly || query.trim() !== "" || catFilter !== "all") && (() => {
        const visDone = visibleItems.filter((i) => i.done).length;
        const visPct = visibleItems.length ? Math.round((visDone / visibleItems.length) * 100) : 0;
        return (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700" title="いまの絞り込み（カテゴリ・検索・未チェックのみ）で表示されている持ち物の件数と進捗です">
            <span className="text-sm">{t("表示中")}</span>
            <span className="font-mono text-sm font-semibold">{visibleItems.length} / {items.length}{t("件")}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("チェック済み")} {visDone}{t("件")}（{visPct}%）</span>
            <div className="h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-900">
              <div className="h-full bg-emerald-500" style={{ width: `${visPct}%` }} />
            </div>
            {visibleItems.length > 0 && visDone < visibleItems.length && <span className="text-xs text-slate-500 dark:text-slate-400">{t("未チェックのみ")} {visibleItems.length - visDone}{t("件")}</span>}
          </div>
        );
      })()}
      <div className="flex flex-wrap gap-2">
        <input className={`${IN} min-w-32 flex-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("持ち物を追加")} onKeyDown={(e) => e.key === "Enter" && add()} />
        <label className={LBL}>{t("カテゴリ")}
          <input className={`${IN} w-28`} list="pack-cat-list" value={cat} onChange={(e) => setCat(e.target.value)} />
          <datalist id="pack-cat-list">
            {cats.map((c) => <option key={c} value={c} />)}
          </datalist>
        </label>
        <button className={BTN} onClick={add}>{editPackId !== null ? t("更新") : t("追加")}</button>
        {editPackId !== null && <button className={BTN2} title="編集を取り消して入力欄を空に戻します（持ち物は変わりません）" onClick={cancelPackEdit}><LucideGlyph name="x" size={13} /> 編集をやめる</button>}
        {editPackId !== null && <span className="self-center text-xs text-slate-500 dark:text-slate-400">編集中は「{t("更新")}」でその持ち物を書き換えます（チェック状態はそのまま、新しい持ち物は増えません）</span>}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("カテゴリ")}：</span>
        {["貴重品", "衣類", "日用品", "電子機器", "仕事", "食料", "キャンプ用品"].map((c) => (
          <button key={c} className={cat === c ? BTN : BTN2} aria-pressed={cat === c} title={`追加する持ち物のカテゴリを「${c}」にセットします（カテゴリ欄への手入力もできます）`} onClick={() => setCat(c)}>{c}</button>
        ))}
      </div>
      {items.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("まだ持ち物が登録されていません。")}</p>}
      {(uncheckedOnly || doneOnly || query.trim() || catFilter !== "all") && items.length > 0 && items.filter((i) => (!uncheckedOnly || !i.done) && (!doneOnly || i.done) && (catFilter === "all" || i.cat === catFilter) && (!query.trim() || i.name.includes(query.trim()) || i.cat.includes(query.trim()))).length === 0 && (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う持ち物はありません。")}</p>
      )}
      {hideDoneCats && cats.length > 0 && doneCatCount === cats.length && (
        <p className="text-sm text-slate-500 dark:text-slate-400"><LucideGlyph name="check" size={13} /> 全てのカテゴリが完了しています（完了カテゴリを隠すがONのため一覧は非表示です）</p>
      )}
      {cats.map((c) => {
        if (catFilter !== "all" && c !== catFilter) return null;
        const allCatItems = items.filter((i) => i.cat === c);
        const catItems = allCatItems.filter((i) => (!uncheckedOnly || !i.done) && (!doneOnly || i.done) && (!query.trim() || i.name.includes(query.trim()) || i.cat.includes(query.trim())));
        if (catItems.length === 0) return null;
        const catDone = allCatItems.filter((i) => i.done).length;
        const catPct = allCatItems.length ? Math.round((catDone / allCatItems.length) * 100) : 0;
        if (hideDoneCats && allCatItems.length > 0 && catDone === allCatItems.length) return null;
        return (
        <div key={c}>
          <div className="flex items-center gap-2">
            <div className={SECT}>{c}</div>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{catDone} / {allCatItems.length}（{catPct}%）</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-900">
              <div className="h-full bg-emerald-500" style={{ width: `${catPct}%` }} />
            </div>
            <button className={BTN2} title={`${c}の持ち物をまとめて切り替えます`} onClick={() => setItems((p) => p.map((x) => x.cat === c ? { ...x, done: catDone < allCatItems.length } : x))}>{catDone < allCatItems.length ? t("全てチェック") : t("全チェック解除")}</button>
            <button className={BTN2} title={`${c}カテゴリの持ち物のチェックを1件ずつ反転します（チェック済みは未チェックに、未チェックはチェック済みになります。他のカテゴリは変わりません）`} onClick={() => setItems((p) => p.map((x) => x.cat === c ? { ...x, done: !x.done } : x))}>⇄ チェック反転</button>
            <button className={`${BTN2} disabled:opacity-40`} disabled={allCatItems.length < 2} title={`${c}カテゴリの中だけで持ち物を名前順（あいうえお順）に並び替えます（他のカテゴリの並びやチェック状態は変わりません。リスト全体の名前順ソートとは別です）`} onClick={() => setItems((p) => { const sortedCat = p.filter((x) => x.cat === c).sort((a, b) => a.name.localeCompare(b.name, "ja")); let ci = 0; return p.map((x) => x.cat === c ? sortedCat[ci++] : x); })}>{t("名前順")}（{t("カテゴリ")}）</button>
            <button className={`${BTN2} disabled:opacity-40`} disabled={catDone === 0 || catDone >= allCatItems.length} title={`${c}カテゴリの中だけで、まだチェックしていない持ち物を先頭側へ並び替えます（チェック済みは後ろへ。他のカテゴリの並びやチェック状態は変わりません。リスト全体の未チェック先頭ソートとは別です）`} onClick={() => setItems((p) => { const sortedCat = [...p.filter((x) => x.cat === c && !x.done), ...p.filter((x) => x.cat === c && x.done)]; let ci = 0; return p.map((x) => x.cat === c ? sortedCat[ci++] : x); })}>↑ {t("未チェックを先頭へ")}（{t("カテゴリ")}）</button>
            <button className={`${BTN2} disabled:opacity-40`} disabled={catDone === 0 || catDone >= allCatItems.length} title={`${c}カテゴリの中だけで、チェック済みの持ち物を先頭側へ並び替えます（未チェックは後ろへ。他のカテゴリの並びやチェック状態は変わりません。リスト全体のチェック済み先頭ソートとは別で、上の未チェック先頭ソートの対です）`} onClick={() => setItems((p) => { const sortedCat = [...p.filter((x) => x.cat === c && x.done), ...p.filter((x) => x.cat === c && !x.done)]; let ci = 0; return p.map((x) => x.cat === c ? sortedCat[ci++] : x); })}>↓ {t("チェック済みを先頭へ")}（{t("カテゴリ")}）</button>
            <button className={BTN2} title={`${c}カテゴリの持ち物だけをチェック状態つきのテキストでコピーします`} onClick={() => void copyPackCat(c, allCatItems)}>{copiedPackCat === c ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("カテゴリ")}</span>}</button>
            <button className={`${BTN2} disabled:opacity-40`} disabled={allCatItems.length - catDone === 0} title={`${c}カテゴリの中でまだチェックしていない持ち物だけをテキストでコピーします（そのカテゴリの詰め忘れ確認用。リスト全体の未チェックコピーとは別です）`} onClick={() => void copyPackCatPending(c, allCatItems)}>{copiedPackCatPending === c ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("未チェックのみ")}（{allCatItems.length - catDone}）</span>}</button>
            <button className={`${BTN2} disabled:opacity-40`} disabled={catDone === 0} title={`${c}カテゴリの中でチェック済みの持ち物だけをテキストでコピーします（そのカテゴリで準備が終わった物の共有用。リスト全体のチェック済みコピーとは別で、未チェックのみコピーの対です）`} onClick={() => void copyPackCatDone(c, allCatItems)}>{copiedPackCatDone === c ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("チェック済み")}（{catDone}）</span>}</button>
            <button className={`${BTN2} disabled:opacity-40`} disabled={catDone === 0} title={`${c}カテゴリの中でチェック済みの持ち物（${catDone}件）だけを削除します（未チェックの持ち物と他のカテゴリは残ります。リスト全体のチェック済み削除とは別です）`} onClick={() => setItems((p) => p.filter((x) => !(x.cat === c && x.done)))}><LucideGlyph name="x" size={13} /> {t("チェック済み")}（{catDone}）</button>
            <button className={`${BTN2} disabled:opacity-40`} disabled={allCatItems.length - catDone === 0} title={`${c}カテゴリの中でまだチェックしていない持ち物（${allCatItems.length - catDone}件）だけを削除します（チェック済みの持ち物と他のカテゴリは残ります。上のチェック済み削除の対です）`} onClick={() => setItems((p) => p.filter((x) => !(x.cat === c && !x.done)))}><LucideGlyph name="x" size={13} /> {t("未チェックのみ")}（{allCatItems.length - catDone}）</button>
            <button className={BTN2} title={`${c}カテゴリの持ち物（${allCatItems.length}件）をまとめて複製します（複製した持ち物は未チェックで、このカテゴリの末尾に追加されます。元の持ち物のチェック状態は引き継ぎません。別の旅行用にもう1セット作る時などに使えます）`} onClick={() => setItems((p) => { const src = p.filter((x) => x.cat === c); if (src.length === 0) return p; let lastIx = -1; p.forEach((x, k) => { if (x.cat === c) lastIx = k; }); const copies: PackCheckItem[] = src.map((x, ix) => ({ ...x, id: Date.now() + ix, done: false })); return [...p.slice(0, lastIx + 1), ...copies, ...p.slice(lastIx + 1)]; })}><LucideGlyph name="copy" size={13} /> {t("カテゴリ")}を複製</button>
            <button className="text-teal-400" aria-label={`${c}カテゴリの名前を変更`} title={`${c}カテゴリの名前を変更する入力欄を開きます（このカテゴリの持ち物全部に反映されます）`} onClick={() => { setRenameCat(c); setRenameText(c); }}><LucideGlyph name="pencil" size={13} /></button>
            <button className="text-rose-400" aria-label={`${c}カテゴリの持ち物を全て削除`} title={`${c}カテゴリの持ち物（${allCatItems.length}件）をまとめて削除します`} onClick={() => { setItems((p) => p.filter((x) => x.cat !== c)); if (catFilter === c) setCatFilter("all"); }}><LucideGlyph name="x" size={13} /></button>
            <button className={BTN2} aria-expanded={!collapsedCats.includes(c)} title={collapsedCats.includes(c) ? `${c}カテゴリの持ち物一覧を展開して表示します（見出しの件数・進捗は折りたたんでも残ります）` : `${c}カテゴリの持ち物一覧を折りたたんで見出しだけにします（持ち物やチェック状態は変わりません）`} onClick={() => setCollapsedCats((p) => p.includes(c) ? p.filter((x) => x !== c) : [...p, c])}>{collapsedCats.includes(c) ? "▶ 展開" : "▼ 折りたたむ"}</button>
          </div>
          {renameCat === c && (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <input className={`${IN} min-w-32 flex-1`} value={renameText} onChange={(e) => setRenameText(e.target.value)} placeholder={t("カテゴリ")} aria-label={`${c}の新しい${t("カテゴリ")}名`} onKeyDown={(e) => { if (e.key === "Enter") confirmRenameCat(c); if (e.key === "Escape") setRenameCat(null); }} />
              <button className={`${BTN} disabled:opacity-40`} disabled={renameText.trim() === "" || renameText.trim() === c} title={`このカテゴリの持ち物（${allCatItems.length}件）のカテゴリ名をまとめて変更します。既にある別カテゴリ名を入れると、そのカテゴリへ統合されます`} onClick={() => confirmRenameCat(c)}>変更（{allCatItems.length}{t("件")}）</button>
              <button className={BTN2} title="カテゴリ名の変更を取り消して入力欄を閉じます（持ち物は変わりません）" onClick={() => setRenameCat(null)}><LucideGlyph name="x" size={13} /></button>
            </div>
          )}
          {!collapsedCats.includes(c) && (
          <div className="mt-1 flex flex-col gap-1">
            {catItems.map((i) => (
              <div key={i.id} className={`flex items-center gap-2 rounded-2xl px-3 py-2 ring-1 ${editPackId === i.id ? "bg-emerald-500/10 ring-emerald-500/50" : "bg-slate-100 dark:bg-slate-800/60 ring-slate-300 dark:ring-slate-700"}`}>
                <label className="flex flex-1 cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={i.done} onChange={() => setItems((p) => p.map((x) => x.id === i.id ? { ...x, done: !x.done } : x))} />
                  <span className={`flex-1 ${i.done ? "text-slate-500 line-through" : ""}`}>{i.name}</span>
                </label>
                <select className={`${SEL} w-24 shrink-0`} value={i.cat} aria-label={`${i.name}の${t("カテゴリ")}`} title="この持ち物のカテゴリを変更します（選んだカテゴリの見出しの下へ移動します）" onChange={(e) => setItems((p) => p.map((x) => x.id === i.id ? { ...x, cat: e.target.value } : x))}>
                  {[...new Set([...cats, "貴重品", "衣類", "日用品", "電子機器", "仕事", "食料", "キャンプ用品"])].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <button className="text-slate-400 disabled:opacity-30" aria-label={`${i.name}を上へ移動`} title="同じカテゴリの中で1つ上へ移動します" disabled={items.findIndex((x) => x.id === i.id) <= items.findIndex((x) => x.cat === i.cat)} onClick={(e) => { e.preventDefault(); setItems((p) => { const ix = p.findIndex((x) => x.id === i.id); let jx = ix - 1; while (jx >= 0 && p[jx].cat !== i.cat) jx--; if (ix < 0 || jx < 0) return p; const next = [...p]; [next[ix], next[jx]] = [next[jx], next[ix]]; return next; }); }}><LucideGlyph name="chevron-up" size={14} /></button>
                <button className="text-slate-400 disabled:opacity-30" aria-label={`${i.name}を下へ移動`} title="同じカテゴリの中で1つ下へ移動します" disabled={(() => { const ix = items.findIndex((x) => x.id === i.id); let last = -1; items.forEach((x, k) => { if (x.cat === i.cat) last = k; }); return ix < 0 || ix >= last; })()} onClick={(e) => { e.preventDefault(); setItems((p) => { const ix = p.findIndex((x) => x.id === i.id); let jx = ix + 1; while (jx < p.length && p[jx].cat !== i.cat) jx++; if (ix < 0 || jx >= p.length) return p; const next = [...p]; [next[ix], next[jx]] = [next[jx], next[ix]]; return next; }); }}><LucideGlyph name="chevron-down" size={14} /></button>
                <button className="text-slate-400 disabled:opacity-30" aria-label={`${i.name}をカテゴリの先頭へ移動`} title="同じカテゴリの中で先頭へ一気に移動します（1つずつ移動する↑とは別です）" disabled={items.findIndex((x) => x.id === i.id) <= items.findIndex((x) => x.cat === i.cat)} onClick={(e) => { e.preventDefault(); setItems((p) => { const ix = p.findIndex((x) => x.id === i.id); const firstIx = p.findIndex((x) => x.cat === i.cat); if (ix < 0 || firstIx < 0 || ix <= firstIx) return p; const next = [...p]; const [it] = next.splice(ix, 1); next.splice(firstIx, 0, it); return next; }); }}>⤒</button>
                <button className="text-slate-400 disabled:opacity-30" aria-label={`${i.name}をカテゴリの末尾へ移動`} title="同じカテゴリの中で末尾へ一気に移動します（1つずつ移動する↓とは別です）" disabled={(() => { const ix = items.findIndex((x) => x.id === i.id); let last = -1; items.forEach((x, k) => { if (x.cat === i.cat) last = k; }); return ix < 0 || ix >= last; })()} onClick={(e) => { e.preventDefault(); setItems((p) => { const ix = p.findIndex((x) => x.id === i.id); let lastIx = -1; p.forEach((x, k) => { if (x.cat === i.cat) lastIx = k; }); if (ix < 0 || lastIx < 0 || ix >= lastIx) return p; const next = [...p]; const [it] = next.splice(ix, 1); next.splice(lastIx, 0, it); return next; }); }}>⤓</button>
                <span className="flex shrink-0 items-center gap-0.5" title="この持ち物の必要個数です（例：靴下×3）。チェック状態とは別に保存されます">
                  <button className="text-slate-400 disabled:opacity-30" aria-label={`${i.name}の個数を減らす`} disabled={(i.qty ?? 1) <= 1} onClick={(e) => { e.preventDefault(); setItems((p) => p.map((x) => x.id === i.id ? { ...x, qty: Math.max(1, (x.qty ?? 1) - 1) } : x)); }}>−</button>
                  <span className="min-w-8 text-center font-mono text-xs">×{(i.qty ?? 1)}</span>
                  <button className="text-slate-400 disabled:opacity-30" aria-label={`${i.name}の個数を増やす`} disabled={(i.qty ?? 1) >= 99} onClick={(e) => { e.preventDefault(); setItems((p) => p.map((x) => x.id === i.id ? { ...x, qty: Math.min(99, (x.qty ?? 1) + 1) } : x)); }}>＋</button>
                </span>
                <button className="text-teal-400" aria-label={`${i.name}を編集`} title="この持ち物の名前とカテゴリを上の入力欄に読み込んで編集モードにします。「更新」を押すとこの持ち物がその場で書き換わります（新しい持ち物は増えません）" onClick={(e) => { e.preventDefault(); setName(i.name); setCat(i.cat); setEditPackId(i.id); }}><LucideGlyph name="pencil" size={13} /></button>
                <button className="text-sky-400" aria-label={`${i.name}を複製`} title="同じ持ち物を未チェックで直後に複製します" onClick={(e) => { e.preventDefault(); setItems((p) => { const ix = p.findIndex((x) => x.id === i.id); if (ix < 0) return p; const copy: PackCheckItem = { ...i, id: Date.now(), done: false }; return [...p.slice(0, ix + 1), copy, ...p.slice(ix + 1)]; }); }}><LucideGlyph name="copy" size={13} /></button>
                <button className="text-rose-400" aria-label={`${i.name}を削除`} title="この持ち物を削除します（削除直後は上のバーから元に戻せます）" onClick={(e) => { e.preventDefault(); setLastDeletedPack({ item: i, index: items.findIndex((x) => x.id === i.id) }); setItems((p) => p.filter((x) => x.id !== i.id)); if (editPackId === i.id) cancelPackEdit(); }}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
          )}
        </div>
        );
      })}
    </div>
  );
}

/* ---------------- サブネット計算機 ---------------- */
function parseIp(s: string): number | null {
  const parts = s.trim().split(".");
  if (parts.length !== 4) return null;
  let v = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = parseInt(p, 10);
    if (n > 255) return null;
    v = v * 256 + n;
  }
  return v >>> 0;
}
function parseMask(s: string): number | null {
  const ip = parseIp(s);
  if (ip === null) return null;
  // 連続した1の後に0だけが続く形だけをマスクとして認める
  const inv = (~ip) >>> 0;
  if ((inv & (inv + 1)) !== 0) return null;
  let bits = 0;
  for (let i = 31; i >= 0; i--) if ((ip >>> i) & 1) bits++;
  return bits;
}
function ipStr(v: number): string {
  return [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255].join(".");
}
function ipBin(v: number): string {
  return [24, 16, 8, 0].map((sh) => ((v >>> sh) & 255).toString(2).padStart(8, "0")).join(".");
}
function ipHex(v: number): string {
  return [24, 16, 8, 0].map((sh) => ((v >>> sh) & 255).toString(16).toUpperCase().padStart(2, "0")).join(".");
}
/* ---------------- 単価くらべ ---------------- */
export interface UnitPriceItem { id: number; name: string; price: number; qty: number; unit: string }
const UNITPRICE_UNITS = ["g", "ml", "個", "本", "枚", "包", "L", "kg"];
function unitBase(unit: string): number {
  return unit === "g" || unit === "ml" ? 100 : 1;
}
function fmtPrice(v: number): string {
  const s = v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.round(v).toLocaleString("ja-JP");
  return `¥${s}`;
}
/* 大きい単位へ換算した単価（g→1kg、ml→1L、kg→100g、L→100ml）。換算対象外は null */
function convUnit(unit: string, per: number): { label: string; price: number } | null {
  if (!Number.isFinite(per)) return null;
  if (unit === "g") return { label: "1kg", price: per * 1000 };
  if (unit === "ml") return { label: "1L", price: per * 1000 };
  if (unit === "kg") return { label: "100g", price: per * 100 };
  if (unit === "L") return { label: "100ml", price: per * 100 };
  return null;
}
export function UnitpriceApp() {
  const [items, setItems] = useLocal<UnitPriceItem[]>("webos.unitprice.items", [
    { id: 1, name: "洗剤A", price: 398, qty: 800, unit: "g" },
    { id: 2, name: "洗剤B", price: 298, qty: 500, unit: "g" },
  ]);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [qty, setQty] = useState("");
  const [unit, setUnit] = useState("g");
  const [editId, setEditId] = useState<number | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const [sortMode, setSortMode] = useState<"cheap" | "expensive" | "name" | "price" | "qty" | "original">("cheap");
  const [bestOnly, setBestOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [copiedUnit, setCopiedUnit] = useState(false);
  const [copiedUnitItem, setCopiedUnitItem] = useState<number | null>(null);
  const [bulkQty, setBulkQty] = useState("");
  const bulk = parseFloat(bulkQty);
  const bulkValid = Number.isFinite(bulk) && bulk > 0;
  const [discountPct, setDiscountPct] = useState("");
  const discount = parseFloat(discountPct);
  const discountValid = Number.isFinite(discount) && discount > 0 && discount < 100;
  const discPer = (perBase: number) => perBase * (1 - discount / 100);
  const [budgetYen, setBudgetYen] = useState("");
  const budget = parseFloat(budgetYen);
  const budgetValid = Number.isFinite(budget) && budget > 0;
  const buyQtyOf = (per: number): number | null => budgetValid && Number.isFinite(per) && per > 0 ? budget / per : null;
  const [shippingYen, setShippingYen] = useState("");
  const shipping = parseFloat(shippingYen);
  const shippingValid = Number.isFinite(shipping) && shipping > 0;
  // 送料込み単価＝（価格＋送料）÷内容量×基準量。通販の送料を含めた実質単価で比べるためのシミュレーション（登録価格は変えない）
  const shipPerBase = (i: UnitPriceItem): number | null => shippingValid && i.qty > 0 ? ((i.price + shipping) / i.qty) * unitBase(i.unit) : null;
  const fmtQty = (v: number) => v.toLocaleString("ja-JP", { maximumFractionDigits: 1 });
  const units = useMemo(() => [...new Set(items.map((i) => i.unit))], [items]);
  const dupItemCount = items.length - new Set(items.map((i) => `${i.name}|${i.price}|${i.qty}|${i.unit}`)).size;
  const dedupeUnitItems = () => setItems((p) => {
    const seen = new Set<string>();
    return p.filter((x) => { const k = `${x.name}|${x.price}|${x.qty}|${x.unit}`; if (seen.has(k)) return false; seen.add(k); return true; });
  });
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (filter === "all" ? items : items.filter((i) => i.unit === filter))
      .filter((i) => !q || i.name.toLowerCase().includes(q));
    const sorted = [...list]
      .map((i) => ({ ...i, per: i.qty > 0 ? i.price / i.qty : Infinity, perBase: i.qty > 0 ? (i.price / i.qty) * unitBase(i.unit) : Infinity }))
      .sort((a, b) => sortMode === "original" ? 0 : sortMode === "expensive" ? b.per - a.per : sortMode === "name" ? (a.name.localeCompare(b.name, "ja") || a.per - b.per) : sortMode === "price" ? (a.price - b.price || a.per - b.per) : sortMode === "qty" ? (b.qty - a.qty || a.per - b.per) : a.per - b.per);
    if (!bestOnly) return sorted;
    const cand = sorted.filter((i) => Number.isFinite(i.perBase));
    if (cand.length === 0) return sorted;
    const minPer = Math.min(...cand.map((i) => i.perBase));
    return sorted.filter((i) => i.perBase === minPer);
  }, [items, filter, query, sortMode, bestOnly]);
  // 最安は並び替えに依存せず、表示中（絞り込み後）の中で単価が最小の商品とする
  const best = useMemo(() => {
    const cand = shown.filter((i) => Number.isFinite(i.perBase));
    return cand.length ? cand.reduce((a, b) => (b.perBase < a.perBase ? b : a)) : null;
  }, [shown]);
  // 割引シミュレーション（表示だけ）を、表示中の商品の登録価格そのものへ実際に適用する。適用後は割引率を空に戻し、二重適用を防ぐ
  const applyDiscountShown = () => {
    if (!discountValid || shown.length === 0) return;
    const ids = new Set(shown.map((i) => i.id));
    setItems((p) => p.map((x) => ids.has(x.id) ? { ...x, price: Math.max(1, Math.round(x.price * (1 - discount / 100))) } : x));
    setDiscountPct("");
  };
  // 割引シミュレーションを、この1商品の登録価格だけへ実際に適用する版（表示中まとめて適用の対）。
  // 適用後は割引率を空に戻すので、同じ商品へ二重に割引されることも、残りの商品へ続けて誤適用することもない
  const applyDiscountOne = (id: number) => {
    if (!discountValid) return;
    setItems((p) => p.map((x) => x.id === id ? { ...x, price: Math.max(1, Math.round(x.price * (1 - discount / 100))) } : x));
    setDiscountPct("");
  };
  const copyShown = async () => {
    if (shown.length === 0) return;
    const lines = shown.map((i, ix) => { const conv = convUnit(i.unit, i.per); const bq = buyQtyOf(i.per); const pc = budgetValid && i.price > 0 ? Math.floor(budget / i.price) : null; const packSeg = pc === null ? "" : pc >= 1 ? ` ／ 予算で${pc.toLocaleString()}個（余り${fmtPrice(budget - pc * i.price)}）` : ` ／ 予算では買えません（あと${fmtPrice(i.price - budget)}）`; return `${ix + 1}. ${i.name} ${fmtPrice(i.price)} ／ ${i.qty.toLocaleString()}${i.unit} → ${fmtPrice(i.perBase)} / ${unitBase(i.unit)}${i.unit}${conv ? ` ／ ${conv.label}${t("あたり")}：${fmtPrice(conv.price)}` : ""}${best && i.id === best.id && shown.length > 1 ? `（${t("最安")}）` : ""}${bulkValid && Number.isFinite(i.per) ? ` ／ ${bulk.toLocaleString()}${i.unit}：${fmtPrice(i.per * bulk)}` : ""}${discountValid && Number.isFinite(i.perBase) ? ` ／ ${t("割引")} ${discount}%：${fmtPrice(discPer(i.perBase))} / ${unitBase(i.unit)}${i.unit}` : ""}${bq !== null ? ` ／ 予算${fmtPrice(budget)}：${fmtQty(bq)}${i.unit}` : ""}${packSeg}`; });
    const shownUnitsCopy = [...new Set(shown.map((i) => i.unit))];
    const qtyHead = shownUnitsCopy.length === 1 ? ` ／ ${t("内容量")}${t("合計")}：${shown.reduce((a, i) => a + i.qty, 0).toLocaleString()}${shownUnitsCopy[0]} ／ ${t("平均")}単価：${fmtPrice((shown.reduce((a, i) => a + i.price, 0) / shown.reduce((a, i) => a + i.qty, 0)) * unitBase(shownUnitsCopy[0]))} / ${unitBase(shownUnitsCopy[0])}${shownUnitsCopy[0]}` : "";
    try { await navigator.clipboard.writeText([`${t("単価くらべ")}${filter !== "all" ? `（${filter}）` : ""} ${shown.length}${t("件")}${qtyHead}`, ...lines].join("\n")); setCopiedUnit(true); window.setTimeout(() => setCopiedUnit(false), 1600); } catch { setCopiedUnit(false); }
  };
  const copyOne = async (i: (typeof shown)[number], ix: number) => {
    const conv = convUnit(i.unit, i.per);
    const bqOne = buyQtyOf(i.per);
    const pcOne = budgetValid && i.price > 0 ? Math.floor(budget / i.price) : null;
    const packSegOne = pcOne === null ? "" : pcOne >= 1 ? ` ／ 予算で${pcOne.toLocaleString()}個（余り${fmtPrice(budget - pcOne * i.price)}）` : ` ／ 予算では買えません（あと${fmtPrice(i.price - budget)}）`;
    const line = `${ix + 1}. ${i.name} ${fmtPrice(i.price)} ／ ${i.qty.toLocaleString()}${i.unit} → ${fmtPrice(i.perBase)} / ${unitBase(i.unit)}${i.unit}${conv ? ` ／ ${conv.label}${t("あたり")}：${fmtPrice(conv.price)}` : ""}${best && i.id === best.id && shown.length > 1 ? `（${t("最安")}）` : ""}${bulkValid && Number.isFinite(i.per) ? ` ／ ${bulk.toLocaleString()}${i.unit}：${fmtPrice(i.per * bulk)}` : ""}${discountValid && Number.isFinite(i.perBase) ? ` ／ ${t("割引")} ${discount}%：${fmtPrice(discPer(i.perBase))} / ${unitBase(i.unit)}${i.unit}` : ""}${bqOne !== null ? ` ／ 予算${fmtPrice(budget)}：${fmtQty(bqOne)}${i.unit}` : ""}${packSegOne}`;
    try { await navigator.clipboard.writeText(`${t("単価くらべ")}\n${line}`); setCopiedUnitItem(i.id); window.setTimeout(() => setCopiedUnitItem(null), 1600); } catch { setCopiedUnitItem(null); }
  };
  const add = () => {
    const p = parseFloat(price);
    const q = parseFloat(qty);
    if (!name.trim() || !Number.isFinite(p) || p <= 0 || !Number.isFinite(q) || q <= 0) return;
    // 編集モード中は新規追加せず、対象の商品をその場で書き換える（対象が消えていたら新規追加にフォールバック）
    if (editId !== null) {
      setItems((prev) => prev.some((x) => x.id === editId)
        ? prev.map((x) => x.id === editId ? { ...x, name: name.trim(), price: p, qty: q, unit } : x)
        : [...prev, { id: Date.now(), name: name.trim(), price: p, qty: q, unit }]);
      setEditId(null);
    } else {
      setItems((prev) => [...prev, { id: Date.now(), name: name.trim(), price: p, qty: q, unit }]);
    }
    setName(""); setPrice(""); setQty("");
  };
  const cancelEdit = () => { setEditId(null); setName(""); setPrice(""); setQty(""); };
  return (
    <div className={ROOT}>
      <Head icon="🏷️" title={t("単価くらべ")} sub={t("価格と内容量から単位あたりの値段を比較")} acc="amber" />
      <p className="text-xs text-slate-500 dark:text-slate-400">{t("商品名・価格・内容量を登録すると、単位量あたりの単価を計算して安い順に並べます。単位が同じ商品同士で比べるのがおすすめです。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("登録商品")} v={`${items.length}${t("件")}`} acc="amber" />
        <Kpi k={t("最安の商品")} v={best ? best.name : "—"} acc="amber" />
        <Kpi k={t("最安の単価")} v={best ? `${fmtPrice(best.perBase)} / ${unitBase(best.unit)}${best.unit}` : "—"} acc="amber" />
      </div>
      {shown.length > 0 && (() => {
        const sumPrice = shown.reduce((a, i) => a + i.price, 0);
        const shownUnits = [...new Set(shown.map((i) => i.unit))];
        const sumQty = shownUnits.length === 1 ? shown.reduce((a, i) => a + i.qty, 0) : null;
        const finiteShown = shown.filter((i) => Number.isFinite(i.perBase));
        const sortedPer = finiteShown.map((i) => i.perBase).sort((a, b) => a - b);
        const medianPer = sortedPer.length === 0 ? null : sortedPer.length % 2 === 1 ? sortedPer[Math.floor(sortedPer.length / 2)] : (sortedPer[sortedPer.length / 2 - 1] + sortedPer[sortedPer.length / 2]) / 2;
        const worst = finiteShown.length ? finiteShown.reduce((a, b) => (b.perBase > a.perBase ? b : a)) : null;
        const worstRatio = worst && best && worst.id !== best.id && best.perBase > 0 ? worst.perBase / best.perBase : null;
        return (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700" title="いま画面に表示されている商品（単位の絞り込み・検索後）の件数と価格の合計・平均です。表示中の単位が1種類だけの時は内容量の合計も表示します">
            <span className="text-sm">{t("表示中")}</span>
            <span className="font-mono text-sm font-semibold">{shown.length} / {items.length}{t("件")}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("合計")}：<span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{fmtPrice(sumPrice)}</span></span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("平均")}：<span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{fmtPrice(sumPrice / shown.length)}</span></span>
            {sumQty !== null && <span className="text-xs text-slate-500 dark:text-slate-400">{t("内容量")}{t("合計")}：<span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{sumQty.toLocaleString()}{shownUnits[0]}</span></span>}
            {sumQty !== null && sumQty > 0 && <span className="text-xs text-slate-500 dark:text-slate-400" title="表示中の商品を全部買った場合の、価格合計÷内容量合計から求めた平均の単価です（単価の単純平均ではなく、量で重み付けした平均です）">{t("平均")}単価：<span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{fmtPrice((sumPrice / sumQty) * unitBase(shownUnits[0]))} / {unitBase(shownUnits[0])}{shownUnits[0]}</span></span>}
            {sumQty !== null && medianPer !== null && <span className="text-xs text-slate-500 dark:text-slate-400" title="表示中の商品の基準単価を安い順に並べたときの真ん中の値です（平均単価と違い、極端に高い・安い商品に引っ張られにくい目安です）">{t("中央値")}単価：<span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{fmtPrice(medianPer)} / {unitBase(shownUnits[0])}{shownUnits[0]}</span></span>}
            {worst && worstRatio !== null && <span className="text-xs text-slate-500 dark:text-slate-400" title="表示中の商品の中で基準単価が最も高い商品と、最安の基準単価の何倍かです（単位が違う商品同士では単価の基準が違うため目安として見てください）">{t("最高単価")}：<span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{worst.name} {fmtPrice(worst.perBase)} / {unitBase(worst.unit)}{worst.unit}</span>（{t("最安")}の{worstRatio.toFixed(1)}倍）</span>}
            {sumQty !== null && sumQty > 0 && best && best.unit === shownUnits[0] && Number.isFinite(best.per) && finiteShown.length > 1 && sumPrice - best.per * sumQty > 0.5 && <span className="text-xs text-slate-500 dark:text-slate-400" title="表示中の商品の内容量合計を、表示中の最安商品の単価でまとめて買った場合の合計金額と、表示中の商品を全部買う場合との差額（節約できる目安）です。表示中の単位が1種類の時だけ計算します">{t("最安")}で揃えると：<span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{fmtPrice(best.per * sumQty)}</span>（{fmtPrice(sumPrice - best.per * sumQty)}お得）</span>}
          </div>
        );
      })()}
      {units.length > 1 && (
        <div className="flex flex-wrap gap-1">
          <button className={filter === "all" ? BTN : BTN2} aria-pressed={filter === "all"} title="全単位の商品を表示します" onClick={() => setFilter("all")}>{t("すべて")}（{items.length}）</button>
          {units.map((u) => (
            <button key={u} className={filter === u ? BTN : BTN2} aria-pressed={filter === u} title={`${u}の商品だけを表示します`} onClick={() => setFilter(u)}>{u}（{items.filter((i) => i.unit === u).length}）</button>
          ))}
        </div>
      )}
      {units.length > 1 && (() => {
        const perUnit = units.map((u) => {
          const cand = items.filter((i) => i.unit === u && i.qty > 0);
          if (cand.length === 0) return null;
          const bestU = cand.reduce((a, b) => ((b.price / b.qty) < (a.price / a.qty) ? b : a));
          return { u, bestU, perBase: (bestU.price / bestU.qty) * unitBase(u) };
        }).filter((x): x is NonNullable<typeof x> => x !== null);
        if (perUnit.length < 2) return null;
        return (
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("単位")}ごとの{t("最安")}：</span>
            {perUnit.map(({ u, bestU, perBase }) => (
              <button key={u} className={filter === u ? BTN : BTN2} aria-pressed={filter === u} title={`${u}の商品の中で基準単価が最安の商品です。押すと${u}の商品だけを表示します（もう一度押すと全単位に戻ります）。単位が違う商品同士の単価は基準が違うため、単位ごとに分けています`} onClick={() => setFilter(filter === u ? "all" : u)}>{u}：{bestU.name} {fmtPrice(perBase)} / {unitBase(u)}{u}</button>
            ))}
          </div>
        );
      })()}
      {items.length > 1 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("並び替え")}：</span>
          {([["cheap", "安い順"], ["expensive", "高い順"], ["name", "名前順"], ["price", "価格順"], ["qty", "内容量順"], ["original", "登録順"]] as const).map(([mode, label]) => (
            <button key={mode} className={sortMode === mode ? BTN : BTN2} aria-pressed={sortMode === mode} title={`商品の表示順を${label}に切り替えます（最安の判定は変わりません）`} onClick={() => setSortMode(mode)}>{t(label)}</button>
          ))}
          <button className={bestOnly ? BTN : BTN2} aria-pressed={bestOnly} title="表示中（単位の絞り込み・検索後）の中で基準単価が最安の商品だけを表示します（同率の商品は全て表示します。サマリーとコピー内容も連動します）" onClick={() => setBestOnly((v) => !v)}>{t("最安")}のみ</button>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>比較する量
          <input className={`${IN} w-28 font-mono`} type="number" min="0" value={bulkQty} onChange={(e) => setBulkQty(e.target.value)} placeholder="1000" aria-label="比較する量" />
        </label>
        {bulkValid && <span className="pb-2 text-xs text-slate-500 dark:text-slate-400">{bulk.toLocaleString()}{best ? best.unit : ""}{t("あたり")}：{t("最安")}{best ? ` ${fmtPrice(best.per * bulk)}` : ""}</span>}
        <div className="flex gap-1 self-end pb-0.5">
          {[100, 500, 1000].map((q) => (
            <button key={q} className={bulkQty === String(q) ? BTN : BTN2} aria-pressed={bulkQty === String(q)} title={`比較する量を${q}にセットして合計金額を再計算します`} onClick={() => setBulkQty(String(q))}>{q.toLocaleString()}</button>
          ))}
          <button className={`${BTN2} disabled:opacity-40`} disabled={bulkQty === ""} title="比較する量を空に戻し、合計金額シミュレーションを消します" onClick={() => setBulkQty("")}><LucideGlyph name="x" size={13} /></button>
        </div>
        <label className={LBL}>{t("割引")}（%）
          <input className={`${IN} w-24 font-mono`} type="number" min="0" max="99" value={discountPct} onChange={(e) => setDiscountPct(e.target.value)} placeholder="20" aria-label={t("割引")} />
        </label>
        <div className="flex gap-1 self-end pb-0.5">
          {[10, 20, 30].map((d) => (
            <button key={d} className={discountPct === String(d) ? BTN : BTN2} aria-pressed={discountPct === String(d)} title={`割引率を${d}%にセットして割引後の単価を再計算します（セール価格の比較用）`} onClick={() => setDiscountPct(String(d))}>{d}%</button>
          ))}
          <button className={`${BTN2} disabled:opacity-40`} disabled={discountPct === ""} title="割引率を空に戻し、割引後の単価表示を消します" onClick={() => setDiscountPct("")}><LucideGlyph name="x" size={13} /></button>
        </div>
        <label className={LBL}>予算（円）
          <input className={`${IN} w-28 font-mono`} type="number" min="0" value={budgetYen} onChange={(e) => setBudgetYen(e.target.value)} placeholder="3000" aria-label="予算（円）" />
        </label>
        {budgetValid && best && buyQtyOf(best.per) !== null && <span className="pb-2 text-xs text-slate-500 dark:text-slate-400">予算{fmtPrice(budget)}：{t("最安")} {best.name} {fmtQty(buyQtyOf(best.per) ?? 0)}{best.unit}</span>}
        <div className="flex gap-1 self-end pb-0.5">
          {[1000, 3000, 5000].map((b) => (
            <button key={b} className={budgetYen === String(b) ? BTN : BTN2} aria-pressed={budgetYen === String(b)} title={`予算を${b.toLocaleString()}円にセットして、各商品がその予算で買える量を再計算します`} onClick={() => setBudgetYen(String(b))}>{b.toLocaleString()}</button>
          ))}
          <button className={`${BTN2} disabled:opacity-40`} disabled={budgetYen === ""} title="予算を空に戻し、予算で買える量の表示を消します" onClick={() => setBudgetYen("")}><LucideGlyph name="x" size={13} /></button>
        </div>
        <label className={LBL}>送料（円）
          <input className={`${IN} w-28 font-mono`} type="number" min="0" value={shippingYen} onChange={(e) => setShippingYen(e.target.value)} placeholder="500" aria-label="送料（円）" />
        </label>
        {shippingValid && best && shipPerBase(best) !== null && <span className="pb-2 text-xs text-slate-500 dark:text-slate-400">送料{fmtPrice(shipping)}込み：{t("最安")} {best.name} {fmtPrice(shipPerBase(best) ?? 0)} / {unitBase(best.unit)}{best.unit}</span>}
        <div className="flex gap-1 self-end pb-0.5">
          {[500, 800, 1000].map((s) => (
            <button key={s} className={shippingYen === String(s) ? BTN : BTN2} aria-pressed={shippingYen === String(s)} title={`送料を${s.toLocaleString()}円にセットして、各商品の送料込み単価を再計算します（登録価格は変わりません）`} onClick={() => setShippingYen(String(s))}>{s.toLocaleString()}</button>
          ))}
          <button className={`${BTN2} disabled:opacity-40`} disabled={shippingYen === ""} title="送料を空に戻し、送料込み単価の表示を消します" onClick={() => setShippingYen("")}><LucideGlyph name="x" size={13} /></button>
        </div>
      </div>
      {shown.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} title="表示中（絞り込み後）の比較結果を安い順のテキストでコピーします。比較する量が入っていれば合計金額も含みます" onClick={() => void copyShown()}>{copiedUnit ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("結果をコピー")}</span>}</button>
          <button className={`${BTN2} disabled:opacity-40`} disabled={!discountValid} title={discountValid ? `入力中の割引率（${discount}%）を表示中の商品の登録価格そのものへ実際に適用します（価格は円単位に四捨五入し、最低1円にします。絞り込みで隠れている商品は変わりません）。適用後は割引率を空に戻すので、二重に割引されることはありません` : "割引率（%）を入力すると、表示中の商品の登録価格へその割引を実際に適用できます（今は表示だけのシミュレーションです）"} onClick={applyDiscountShown}>{t("割引")}{discountValid ? ` ${discount}%` : ""}を{t("表示中")}に適用（{shown.length}）</button>
          <button className={BTN2} title="登録した商品を全て削除してリストを空にします（絞り込み中でも全商品が対象です）" onClick={() => { setItems([]); setEditId(null); }}>{t("リストを空にする")}</button>
          <button className={`${BTN2} disabled:opacity-40`} disabled={dupItemCount === 0} title="商品名・価格・内容量・単位が全て同じ商品が複数ある場合に、先頭の1件だけを残して残りを削除します（複製ボタンの押しすぎや再登録で増えた重複の整理用）" onClick={dedupeUnitItems}>重複をまとめる（{dupItemCount}）</button>
          {(filter !== "all" || query.trim() !== "") && (
            <button className={BTN2} title="いま画面に表示されている商品だけを削除します（絞り込みで隠れている商品は残ります）" onClick={() => { const ids = new Set(shown.map((i) => i.id)); setItems((p) => p.filter((x) => !ids.has(x.id))); }}><LucideGlyph name="x" size={13} /> {t("表示中")}（{shown.length}）</button>
          )}
        </div>
      )}
      {items.length > 0 && (filter !== "all" || query.trim() !== "" || sortMode !== "cheap" || bestOnly || bulkQty !== "" || discountPct !== "" || budgetYen !== "" || shippingYen !== "") && (
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} title="単位の絞り込み・検索・並び替え・最安のみ表示・比較する量・割引率・予算・送料をまとめて初期状態に戻します（登録した商品は変わりません）。条件に合う商品が0件で表示されていない時もここから戻せます" onClick={() => { setFilter("all"); setQuery(""); setSortMode("cheap"); setBestOnly(false); setBulkQty(""); setDiscountPct(""); setBudgetYen(""); setShippingYen(""); }}><LucideGlyph name="x" size={13} /> 絞り込み・シミュレーションリセット</button>
        </div>
      )}
      {items.length > 0 && (
        <div className="flex gap-2">
          <input className={`${IN} flex-1`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("商品名で検索")} aria-label={t("商品名で検索")} />
          {query !== "" && <button className={BTN2} title="検索条件を消して全商品を表示します" onClick={() => setQuery("")}><LucideGlyph name="x" size={13} /></button>}
        </div>
      )}
      <div className="flex flex-col gap-1">
        {shown.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{items.length === 0 ? t("まだ商品が登録されていません。") : t("条件に合う商品はありません。")}</p>}
        {shown.map((i, ix) => {
          const isBest = best !== null && i.id === best.id && shown.length > 1;
          const top = best;
          const diff = top && i.id !== top.id && i.unit === top.unit && Number.isFinite(i.perBase) && Number.isFinite(top.perBase) && top.perBase > 0
            ? { yen: i.perBase - top.perBase, pct: Math.round(((i.perBase / top.perBase) - 1) * 100) }
            : null;
          const conv = convUnit(i.unit, i.per);
          // 予算で買える個数＝商品そのものを何個買えるか（価格で割った切り捨て）と余り金額。買える量（内容量換算）とは別の目安
          const packCount = budgetValid && i.price > 0 ? Math.floor(budget / i.price) : null;
          const packRemain = packCount !== null ? budget - packCount * i.price : null;
          // 最安に勝つ価格＝この商品の内容量のまま、最安の基準単価以下になる価格の上限（整数円に切り下げ）
          const targetPrice = top && i.id !== top.id && Number.isFinite(i.perBase) && Number.isFinite(top.perBase) && top.perBase > 0 && i.qty > 0
            ? Math.floor((top.perBase / unitBase(i.unit)) * i.qty)
            : null;
          const showTarget = targetPrice !== null && targetPrice >= 1 && targetPrice < i.price;
          return (
            <div key={i.id} className={`flex flex-wrap items-center gap-2 rounded-2xl px-3 py-2 ring-1 ${isBest ? "bg-amber-500/10 ring-amber-500/50" : "bg-slate-100 dark:bg-slate-800/60 ring-slate-300 dark:ring-slate-700"}`}>
              <span className="font-mono text-lg font-semibold">{ix + 1}</span>
              <span className="min-w-24 flex-1">{i.name}
                <span className="block text-xs text-slate-500 dark:text-slate-400">{fmtPrice(i.price)} ／ {i.qty.toLocaleString()}{i.unit}</span>
              </span>
              <span className="font-mono text-sm">{fmtPrice(i.perBase)}<span className="text-xs text-slate-500 dark:text-slate-400"> / {unitBase(i.unit)}{i.unit}{t("あたり")}</span>
                {conv && <span className="block text-right text-xs text-slate-500 dark:text-slate-400" title="大きい単位に換算した単価">{conv.label}{t("あたり")}：{fmtPrice(conv.price)}</span>}
                {diff && <span className="block text-right text-xs text-slate-500 dark:text-slate-400" title="最安との単価差">+{fmtPrice(diff.yen)}（+{diff.pct}%）</span>}
                {diff && top && Number.isFinite(i.per) && Number.isFinite(top.per) && <span className="block text-right text-xs text-slate-500 dark:text-slate-400" title="この商品と同じ内容量を最安の商品で買った場合と比べた差額です（比較する量を入れなくても、この商品1つ分の量で計算します）">{t("最安")}で買えば{fmtPrice((i.per - top.per) * i.qty)}お得</span>}
                {showTarget && <span className="block text-right text-xs font-semibold text-amber-300" title="この商品が今の内容量のまま、この価格以下になれば表示中の最安と同じかそれより安くなります（値引き・クーポン検討の目安）">{t("最安")}になる価格：{fmtPrice(targetPrice)}{t("以下")}</span>}
                {bulkValid && Number.isFinite(i.per) && <span className="block text-right text-xs text-slate-500 dark:text-slate-400" title="比較する量を買った場合の合計金額">{bulk.toLocaleString()}{i.unit}：{fmtPrice(i.per * bulk)}{best && i.id !== best.id && i.unit === best.unit && Number.isFinite(best.per) ? `（${t("最安")} +${fmtPrice((i.per - best.per) * bulk)}）` : ""}</span>}
                {discountValid && Number.isFinite(i.perBase) && <span className="block text-right text-xs font-semibold text-amber-300" title="割引率を適用した後の単価（元の価格から割引率分を引いて再計算）">{t("割引")} {discount}%：{fmtPrice(discPer(i.perBase))}<span className="font-normal text-slate-500 dark:text-slate-400"> / {unitBase(i.unit)}{i.unit}{t("あたり")}</span></span>}
                {shipPerBase(i) !== null && <span className="block text-right text-xs font-semibold text-amber-300" title="送料を1商品分にそのまま加えた実質単価です（価格＋送料÷内容量で再計算。登録価格は変わりません。店舗受け取り無料の商品と通販商品を公平に比べる用）">送料込み：{fmtPrice(shipPerBase(i) ?? 0)}<span className="font-normal text-slate-500 dark:text-slate-400"> / {unitBase(i.unit)}{i.unit}{t("あたり")}（{t("合計")} {fmtPrice(i.price + shipping)}）</span></span>}
                {buyQtyOf(i.per) !== null && <span className="block text-right text-xs text-slate-500 dark:text-slate-400" title="入力した予算でこの商品を買った場合に買える量（単価からの換算）">予算{fmtPrice(budget)}：{fmtQty(buyQtyOf(i.per) ?? 0)}{i.unit}</span>}
                {packCount !== null && packCount >= 1 && packRemain !== null && <span className="block text-right text-xs text-slate-500 dark:text-slate-400" title="入力した予算でこの商品そのものを何個まで買えるかと、買い切った後に余る金額です（買える量の換算とは別の、個数ベースの目安です）">予算で{packCount.toLocaleString()}個（余り{fmtPrice(packRemain)}）</span>}
                {packCount !== null && packCount === 0 && <span className="block text-right text-xs font-semibold text-rose-300" title="入力した予算ではこの商品を1個も買えません。あといくらあれば1個買えるか（商品価格と予算の差額）です">予算では買えません（あと{fmtPrice(i.price - budget)}）</span>}
              </span>
              {isBest && <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-400/40">{t("最安")}</span>}
              {discountValid && Number.isFinite(i.perBase) && <button className={BTN2} title={`入力中の割引率（${discount}%）をこの商品の登録価格だけへ実際に適用します（価格は円単位に四捨五入し、最低1円にします。他の商品は変わりません）。適用後は割引率を空に戻すので、二重に割引されることはありません`} onClick={() => applyDiscountOne(i.id)}>{t("割引")} {discount}%をこの商品に適用</button>}
              <button className="text-teal-400" aria-label={`${i.name}の結果をコピー`} title="この商品1件の比較結果（順位・単価・換算単価・比較量の合計金額）だけをテキストでコピーします" onClick={() => void copyOne(i, ix)}>{copiedUnitItem === i.id ? "✓" : "⧉"}</button>
              <button className="text-emerald-400" aria-label={`${i.name}を複製`} title="同じ商品（名前・価格・内容量・単位）をリストへ直接複製します" onClick={() => setItems((p) => { const ix = p.findIndex((x) => x.id === i.id); if (ix < 0) return p; const copy: UnitPriceItem = { id: Date.now() + Math.floor(Math.random() * 1000), name: i.name, price: i.price, qty: i.qty, unit: i.unit }; return [...p.slice(0, ix + 1), copy, ...p.slice(ix + 1)]; })}><LucideGlyph name="copy" size={13} /></button>
              <button className="text-sky-400" aria-label={`${i.name}を編集`} title="この商品の内容を下の入力欄に読み込んで編集モードにします。「更新」を押すとこの商品がその場で書き換わります（新しい商品は増えません）" onClick={() => { setName(i.name); setPrice(String(i.price)); setQty(String(i.qty)); setUnit(i.unit); setEditId(i.id); }}><LucideGlyph name="pencil" size={13} /></button>
              <button className="text-rose-400" aria-label={`${i.name}を削除`} onClick={() => { setItems((p) => p.filter((x) => x.id !== i.id)); if (editId === i.id) cancelEdit(); }}><LucideGlyph name="x" size={13} /></button>
            </div>
          );
        })}
      </div>
      <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
        <div className="flex flex-wrap items-center gap-2">
          <div className={SECT}>{editId !== null ? `${t("商品")}を編集` : t("商品を追加")}</div>
          {editId !== null && <span className="text-xs text-slate-500 dark:text-slate-400">編集中は「{t("更新")}」でその商品を書き換えます（新しい商品は増えません）</span>}
          {editId !== null && <button className={BTN2} title="編集を取り消して入力欄を空に戻します（商品は変わりません）" onClick={cancelEdit}><LucideGlyph name="x" size={13} /> 編集をやめる</button>}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <input className={`${IN} min-w-32 flex-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("商品名（例：洗剤A）")} onKeyDown={(e) => e.key === "Enter" && add()} />
          <label className={LBL}>{t("価格（円）")}
            <input className={`${IN} w-28 font-mono`} type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="398" />
          </label>
          <label className={LBL}>{t("内容量")}
            <input className={`${IN} w-28 font-mono`} type="number" min="0" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="800" />
          </label>
          <label className={LBL}>{t("単位")}
            <select className={`${SEL} w-24`} value={unit} onChange={(e) => setUnit(e.target.value)}>
              {UNITPRICE_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </label>
          <button className={`${BTN} self-end`} onClick={add}>{editId !== null ? t("更新") : t("追加")}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- バイオリズム ---------------- */
const BIO_CYCLES = [
  { key: "physical", name: "身体", period: 23, color: "#fb7185", acc: "rose" },
  { key: "emotional", name: "感情", period: 28, color: "#38bdf8", acc: "sky" },
  { key: "intellectual", name: "知性", period: 33, color: "#fbbf24", acc: "amber" },
] as const;
function bioValue(days: number, period: number): number {
  return Math.sin((2 * Math.PI * days) / period);
}
function fmtDate(d: Date): string {
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}
const BIO_WD = ["日", "月", "火", "水", "木", "金", "土"];
function fmtDateW(d: Date): string {
  return `${fmtDate(d)}（${BIO_WD[d.getDay()]}）`;
}
function parseDateStr(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (d.getFullYear() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return null;
  return d;
}
export function BiorhythmApp() {
  const [copiedBio, setCopiedBio] = useState(false);
  const [copiedWeek, setCopiedWeek] = useState(false);
  const [copiedWeekFiltered, setCopiedWeekFiltered] = useState(false);
  const [weekDays, setWeekDays] = useState(7);
  const [weekCritOnly, setWeekCritOnly] = useState(false);
  const [weekNonCritOnly, setWeekNonCritOnly] = useState(false);
  const [weekAllPlusOnly, setWeekAllPlusOnly] = useState(false);
  const [weekAllMinusOnly, setWeekAllMinusOnly] = useState(false);
  const [weekPosOnly, setWeekPosOnly] = useState(false);
  const [weekNegOnly, setWeekNegOnly] = useState(false);
  const [weekBestFirst, setWeekBestFirst] = useState(false);
  const [weekWorstFirst, setWeekWorstFirst] = useState(false);
  const [weekWeekendOnly, setWeekWeekendOnly] = useState(false);
  const [weekWeekdayOnly, setWeekWeekdayOnly] = useState(false);
  const [hiddenBio, setHiddenBio] = useState<string[]>([]);
  const [birth, setBirth] = useLocal<string>("webos.biorhythm.birth", "");
  const [viewDate, setViewDate] = useState(todayStr());
  const parsed = useMemo(() => parseDateStr(birth), [birth]);
  const viewParsed = useMemo(() => parseDateStr(viewDate), [viewDate]);
  const today = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }, []);
  const base = viewParsed ?? today;
  const daysAt = parsed && viewParsed ? Math.floor((viewParsed.getTime() - parsed.getTime()) / 86400000) : null;
  const valid = parsed !== null && viewParsed !== null && daysAt !== null && daysAt >= 0;
  const ageYears = parsed && viewParsed && daysAt !== null && daysAt >= 0
    ? viewParsed.getFullYear() - parsed.getFullYear() - ((viewParsed.getMonth() < parsed.getMonth() || (viewParsed.getMonth() === parsed.getMonth() && viewParsed.getDate() < parsed.getDate())) ? 1 : 0)
    : null;
  const nextBirthday = (() => {
    if (!parsed || !viewParsed || daysAt === null || daysAt < 0) return null;
    const cand = new Date(viewParsed.getFullYear(), parsed.getMonth(), parsed.getDate());
    if (cand.getTime() < viewParsed.getTime()) cand.setFullYear(cand.getFullYear() + 1);
    return { date: cand, days: Math.round((cand.getTime() - viewParsed.getTime()) / 86400000) };
  })();
  const nextMilestone = (() => {
    if (!parsed || !viewParsed || daysAt === null || daysAt < 0) return null;
    const m = Math.max(1000, Math.ceil(daysAt / 1000) * 1000);
    const date = new Date(parsed);
    date.setDate(date.getDate() + m);
    return { milestone: m, date, days: m - daysAt };
  })();
  const isTodayView = viewDate === todayStr();
  const viewDiffDays = viewParsed ? Math.round((viewParsed.getTime() - today.getTime()) / 86400000) : null;
  const shiftView = (delta: number) => {
    const cur = parseDateStr(viewDate);
    if (!cur) return;
    cur.setDate(cur.getDate() + delta);
    if (parsed && cur.getTime() < parsed.getTime()) return;
    setViewDate(`${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-${String(cur.getDate()).padStart(2, "0")}`);
  };
  const shiftMonths = (delta: number) => {
    const cur = parseDateStr(viewDate);
    if (!cur) return;
    const day = cur.getDate();
    cur.setDate(1);
    cur.setMonth(cur.getMonth() + delta);
    const lastDay = new Date(cur.getFullYear(), cur.getMonth() + 1, 0).getDate();
    cur.setDate(Math.min(day, lastDay));
    if (parsed && cur.getTime() < parsed.getTime()) return;
    setViewDate(`${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-${String(cur.getDate()).padStart(2, "0")}`);
  };
  const jumpTo = (d: Date) => {
    if (parsed && d.getTime() < parsed.getTime()) return;
    setViewDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
  };
  const atBirth = parsed !== null && viewParsed !== null && viewParsed.getTime() <= parsed.getTime();
  const cycles = useMemo(() => {
    if (!valid || daysAt === null) return [];
    return BIO_CYCLES.map((c) => {
      const now = bioValue(daysAt, c.period);
      const r = ((daysAt % c.period) + c.period) % c.period;
      const delta = Math.round((c.period / 4 - r + c.period) % c.period);
      const peakDate = new Date(base);
      peakDate.setDate(peakDate.getDate() + delta);
      // 谷＝値が最小（-1）になる日。ピーク（周期の1/4）から半周期ずれた3/4地点
      const bDelta = Math.round(((c.period * 3) / 4 - r + c.period) % c.period);
      const bottomDate = new Date(base);
      bottomDate.setDate(bottomDate.getDate() + bDelta);
      // 注意日＝値がゼロを横切る日（符号が変わる境目）。表示日から次の注意日までの日数を探す
      let critDelta: number = c.period;
      for (let k = 0; k <= c.period; k++) {
        if (Math.sign(bioValue(daysAt + k, c.period)) !== Math.sign(bioValue(daysAt + k + 1, c.period))) { critDelta = k; break; }
      }
      const critDate = new Date(base);
      critDate.setDate(critDate.getDate() + critDelta);
      // トレンド＝明日の値が今日より大きいか（上昇中／下降中）。ピーク・注意日とは別の手がかり
      const rising = bioValue(daysAt + 1, c.period) > now;
      // 前日比＝昨日と比べて今日の値が何ポイント動いたか（生後0日目は前日がないので null）
      const prevDiffPt = daysAt > 0 ? Math.round((now - bioValue(daysAt - 1, c.period)) * 100) : null;
      const points = Array.from({ length: 29 }, (_, ix) => {
        const off = ix - 14;
        const x = 140 + off * 10;
        const y = 45 - bioValue(daysAt + off, c.period) * 38;
        return `${x},${y.toFixed(1)}`;
      }).join(" ");
      return { ...c, now, delta, peakDate, bDelta, bottomDate, points, todayY: 45 - now * 38, critical: critDelta === 0, critDelta, critDate, rising, prevDiffPt, phase: r };
    });
  }, [valid, daysAt, base]);
  const week = useMemo(() => {
    if (!valid || daysAt === null) return [];
    return Array.from({ length: weekDays }, (_, k) => {
      const d = new Date(base);
      d.setDate(d.getDate() + k);
      const vals = BIO_CYCLES.map((c) => ({ key: c.key, color: c.color, v: bioValue(daysAt + k, c.period) }));
      const avg = vals.reduce((a, x) => a + x.v, 0) / vals.length;
      // 注意日＝いずれかの周期がその日の中でゼロを横切る（翌日と符号が変わる）日
      const crit = BIO_CYCLES.some((c) => Math.sign(bioValue(daysAt + k, c.period)) !== Math.sign(bioValue(daysAt + k + 1, c.period)));
      return { k, date: d, vals, avg, crit };
    });
  }, [valid, daysAt, base, weekDays]);
  const weekBest = week.length > 0 ? week.reduce((a, b) => (b.avg > a.avg ? b : a)) : null;
  const weekWorst = week.length > 0 ? week.reduce((a, b) => (b.avg < a.avg ? b : a)) : null;
  const weekCritCount = week.filter((w) => w.crit).length;
  const weekNonCritCount = week.length - weekCritCount;
  const weekPosCount = week.filter((w) => w.avg >= 0).length;
  const weekNegCount = week.filter((w) => w.avg < 0).length;
  const weekAllPosCount = week.filter((w) => w.vals.every((v) => v.v > 0)).length;
  const weekAllMinusCount = week.filter((w) => w.vals.every((v) => v.v < 0)).length;
  const weekWeekendCount = week.filter((w) => w.date.getDay() === 0 || w.date.getDay() === 6).length;
  const weekWeekdayCount = week.filter((w) => w.date.getDay() !== 0 && w.date.getDay() !== 6).length;
  // 週末平均／平日平均＝今後N日間の総合（3周期の平均）を、土日と平日で分けて平均した値（期間全体の平均とは別に、曜日区分ごとの調子の目安）
  const weekWeekendAvg = weekWeekendCount > 0 ? week.filter((w) => w.date.getDay() === 0 || w.date.getDay() === 6).reduce((a, w) => a + w.avg, 0) / weekWeekendCount : null;
  const weekWeekdayAvg = weekWeekdayCount > 0 ? week.filter((w) => w.date.getDay() !== 0 && w.date.getDay() !== 6).reduce((a, w) => a + w.avg, 0) / weekWeekdayCount : null;
  const weekAvg = week.length > 0 ? week.reduce((a, w) => a + w.avg, 0) / week.length : null;
  // 周期別の平均＝今後N日間の各周期（身体・感情・知性）ごとの値の平均（総合の平均とは別に、どの周期が期間全体で高め／低めかの目安）
  const weekCycleAvgs = BIO_CYCLES.map((c, ix) => week.length > 0 ? week.reduce((a, w) => a + (w.vals[ix]?.v ?? 0), 0) / week.length : null);
  // 最長連続プラスの日数＝今後N日間の中で、総合（3周期の平均）が0%以上の日が最も長く続いた日数（プラスの日数の合計とは別に、続けて良い期間の目安）
  const weekLongestPlusStreak = (() => { let cur = 0; let max = 0; for (const w of week) { if (w.avg >= 0) { cur++; if (cur > max) max = cur; } else cur = 0; } return max; })();
  // 最長連続マイナスの日数＝今後N日間の中で、総合（3周期の平均）が0%未満の日が最も長く続いた日数（最長連続プラスの対。続けて調子の低い期間の目安）
  const weekLongestMinusStreak = (() => { let cur = 0; let max = 0; for (const w of week) { if (w.avg < 0) { cur++; if (cur > max) max = cur; } else cur = 0; } return max; })();
  // 次の全プラス日＝表示日から90日以内で、身体・感情・知性の3周期すべてがプラスになる最初の日（7日間リストの範囲外も探す）
  const nextAllPlus = useMemo(() => {
    if (!valid || daysAt === null) return null;
    for (let k = 0; k <= 90; k++) {
      if (BIO_CYCLES.every((c) => bioValue(daysAt + k, c.period) > 0)) {
        const d = new Date(base);
        d.setDate(d.getDate() + k);
        return { date: d, days: k };
      }
    }
    return null;
  }, [valid, daysAt, base]);
  // 次の好調日／不調日＝表示日から90日以内で、総合（3周期の平均）が+50%以上／-50%以下になる最初の日。
  // 3周期すべて同符号が条件の全プラス／全マイナスとは別に、総合の強さだけで探す目安
  const nextHigh = useMemo(() => {
    if (!valid || daysAt === null) return null;
    for (let k = 0; k <= 90; k++) {
      const avg = BIO_CYCLES.reduce((a, c) => a + bioValue(daysAt + k, c.period), 0) / BIO_CYCLES.length;
      if (avg >= 0.5) {
        const d = new Date(base);
        d.setDate(d.getDate() + k);
        return { date: d, days: k, avg };
      }
    }
    return null;
  }, [valid, daysAt, base]);
  const nextLow = useMemo(() => {
    if (!valid || daysAt === null) return null;
    for (let k = 0; k <= 90; k++) {
      const avg = BIO_CYCLES.reduce((a, c) => a + bioValue(daysAt + k, c.period), 0) / BIO_CYCLES.length;
      if (avg <= -0.5) {
        const d = new Date(base);
        d.setDate(d.getDate() + k);
        return { date: d, days: k, avg };
      }
    }
    return null;
  }, [valid, daysAt, base]);
  // 次の全マイナス日＝表示日から90日以内で、身体・感情・知性の3周期すべてがマイナスになる最初の日（全プラス日の対）
  const nextAllMinus = useMemo(() => {
    if (!valid || daysAt === null) return null;
    for (let k = 0; k <= 90; k++) {
      if (BIO_CYCLES.every((c) => bioValue(daysAt + k, c.period) < 0)) {
        const d = new Date(base);
        d.setDate(d.getDate() + k);
        return { date: d, days: k };
      }
    }
    return null;
  }, [valid, daysAt, base]);
  const copyBio = async () => {
    if (!valid || daysAt === null || cycles.length === 0) return;
    const lines = cycles.map((c) => `${t(c.name)}（${c.period}${t("日周期")}）：${c.now >= 0 ? "+" : ""}${Math.round(c.now * 100)}%（${c.rising ? `↗ ${t("上昇中")}` : `↘ ${t("下降中")}`}）${c.prevDiffPt !== null ? ` ／ ${t("前日比")}：${c.prevDiffPt >= 0 ? "+" : ""}${c.prevDiffPt}` : ""} ／ ${t("次のピーク")}：${c.delta === 0 ? t("今日がピーク") : fmtDate(c.peakDate)} ／ ${t("次の谷")}：${c.bDelta === 0 ? t("今日が谷") : fmtDate(c.bottomDate)} ／ ${t("次の注意日")}：${fmtDate(c.critDate)}${c.critical ? ` ⚠ ${t("注意日")}` : ""}`);
    const avgAll = cycles.reduce((a, c) => a + c.now, 0) / cycles.length;
    const head = `${t("バイオリズム")} ${fmtDateW(base)} ／ ${t("生まれてからの日数")}：${daysAt.toLocaleString()}${t("日")}${ageYears !== null ? ` ／ ${t("年齢")}：${ageYears}${t("歳")}` : ""} ／ ${t("総合")}：${avgAll >= 0 ? "+" : ""}${Math.round(avgAll * 100)}%`;
    try { await navigator.clipboard.writeText([head, ...lines].join("\n")); setCopiedBio(true); window.setTimeout(() => setCopiedBio(false), 1600); } catch { setCopiedBio(false); }
  };
  const copyWeek = async () => {
    if (!valid || week.length === 0) return;
    const bestW = week.reduce((a, b) => (b.avg > a.avg ? b : a));
    const worstW = week.reduce((a, b) => (b.avg < a.avg ? b : a));
    const linesWithAvg = week.map((w) => `${fmtDateW(w.date)}：${t("総合")} ${w.avg >= 0 ? "+" : ""}${Math.round(w.avg * 100)}% ／ ${w.vals.map((v, ix) => `${t(BIO_CYCLES[ix].name)} ${v.v >= 0 ? "+" : ""}${Math.round(v.v * 100)}%`).join(" ／ ")}${w.crit ? ` ⚠ ${t("注意日")}` : ""}`);
    const headLines = [`${t("バイオリズム")} 今後${weekDays}日間`, `${t("おすすめ")}：${fmtDateW(bestW.date)}（${t("総合")} ${bestW.avg >= 0 ? "+" : ""}${Math.round(bestW.avg * 100)}%）`];
    if (weekAvg !== null) headLines.push(`${t("平均")}（${t("総合")}）：${weekAvg >= 0 ? "+" : ""}${Math.round(weekAvg * 100)}%`);
    BIO_CYCLES.forEach((c, ix) => { const cAvg = weekCycleAvgs[ix]; if (cAvg !== null && cAvg !== undefined) headLines.push(`${t(c.name)}の${t("平均")}：${cAvg >= 0 ? "+" : ""}${Math.round(cAvg * 100)}%`); });
    if (weekWeekendAvg !== null) headLines.push(`週末の${t("平均")}（${t("総合")}）：${weekWeekendAvg >= 0 ? "+" : ""}${Math.round(weekWeekendAvg * 100)}%`);
    if (weekWeekdayAvg !== null) headLines.push(`平日の${t("平均")}（${t("総合")}）：${weekWeekdayAvg >= 0 ? "+" : ""}${Math.round(weekWeekdayAvg * 100)}%`);
    if (worstW.k !== bestW.k) headLines.push(`最も低い日：${fmtDateW(worstW.date)}（${t("総合")} ${worstW.avg >= 0 ? "+" : ""}${Math.round(worstW.avg * 100)}%）`);
    if (weekCritCount > 0) headLines.push(`⚠ ${t("注意日")}：${weekCritCount}${t("日")}`);
    headLines.push(`プラスの日：${weekPosCount}${t("日")}（${t("総合")}が0${t("以上")}）`);
    headLines.push(`マイナスの日：${weekNegCount}${t("日")}（${t("総合")}が0未満）`);
    headLines.push(`最長連続プラス：${weekLongestPlusStreak}${t("日")}`);
    headLines.push(`最長連続マイナス：${weekLongestMinusStreak}${t("日")}`);
    headLines.push(`3周期すべてプラス：${weekAllPosCount}${t("日")}`);
    headLines.push(`3周期すべてマイナス：${weekAllMinusCount}${t("日")}`);
    try { await navigator.clipboard.writeText([...headLines, ...linesWithAvg].join("\n")); setCopiedWeek(true); window.setTimeout(() => setCopiedWeek(false), 1600); } catch { setCopiedWeek(false); }
  };
  // 絞り込み中だけの日リスト（注意日のみ・全プラスのみ・全マイナスのみ・プラスの日のみ・マイナスの日のみを全て適用した結果）
  const weekFiltered = week.filter((w) => (!weekCritOnly || w.crit) && (!weekNonCritOnly || !w.crit) && (!weekAllPlusOnly || w.vals.every((v) => v.v > 0)) && (!weekAllMinusOnly || w.vals.every((v) => v.v < 0)) && (!weekPosOnly || w.avg >= 0) && (!weekNegOnly || w.avg < 0) && (!weekWeekendOnly || w.date.getDay() === 0 || w.date.getDay() === 6) && (!weekWeekdayOnly || (w.date.getDay() !== 0 && w.date.getDay() !== 6)));
  const weekFilterActive = weekCritOnly || weekNonCritOnly || weekAllPlusOnly || weekAllMinusOnly || weekPosOnly || weekNegOnly || weekWeekendOnly || weekWeekdayOnly;
  const copyWeekFiltered = async () => {
    if (!valid || weekFiltered.length === 0) return;
    const lines = weekFiltered.map((w) => `${fmtDateW(w.date)}：${t("総合")} ${w.avg >= 0 ? "+" : ""}${Math.round(w.avg * 100)}% ／ ${w.vals.map((v, ix) => `${t(BIO_CYCLES[ix].name)} ${v.v >= 0 ? "+" : ""}${Math.round(v.v * 100)}%`).join(" ／ ")}${w.crit ? ` ⚠ ${t("注意日")}` : ""}`);
    try { await navigator.clipboard.writeText([`${t("バイオリズム")} 今後${weekDays}日間（${t("表示中")} ${weekFiltered.length}${t("件")}）`, ...lines].join("\n")); setCopiedWeekFiltered(true); window.setTimeout(() => setCopiedWeekFiltered(false), 1600); } catch { setCopiedWeekFiltered(false); }
  };
  return (
    <div className={ROOT}>
      <Head icon="waves" title={t("バイオリズム")} sub={t("生年月日から身体・感情・知性の3つの周期を表示")} acc="sky" />
      <p className="text-xs text-slate-500 dark:text-slate-400">{t("生年月日を入れると、身体（23日周期）・感情（28日周期）・知性（33日周期）の今日の調子と前後14日のグラフ、次のピーク日を表示します。生年月日はこの端末に保存されます。")}</p>
      <div className="flex flex-wrap gap-2">
        <label className={LBL}>{t("生年月日")}
          <input className={`${IN} w-44 font-mono`} type="date" value={birth} max={todayStr()} onChange={(e) => setBirth(e.target.value)} />
        </label>
        <label className={LBL}>{t("表示する日")}
          <input className={`${IN} w-44 font-mono`} type="date" value={viewDate} min={birth || undefined} onChange={(e) => setViewDate(e.target.value)} />
        </label>
        <div className="flex gap-1 self-end">
          <button className={`${BTN2} disabled:opacity-40`} disabled={atBirth} title="表示する日を1か月前に戻します（月末はその月の最終日に合わせます）" onClick={() => shiftMonths(-1)}>-1か月</button>
          <button className={`${BTN2} disabled:opacity-40`} disabled={atBirth} title="表示する日を14日前に戻します（グラフの表示幅分）" onClick={() => shiftView(-14)}>-14{t("日")}</button>
          <button className={`${BTN2} disabled:opacity-40`} disabled={atBirth} title="表示する日を7日前に戻します" onClick={() => shiftView(-7)}>-7{t("日")}</button>
          <button className={`${BTN2} disabled:opacity-40`} disabled={atBirth} title="表示する日を1日前に戻します" onClick={() => shiftView(-1)}>-1{t("日")}</button>
          <button className={BTN2} title="表示する日を1日後に進めます" onClick={() => shiftView(1)}>+1{t("日")}</button>
          <button className={BTN2} title="表示する日を7日後に進めます" onClick={() => shiftView(7)}>+7{t("日")}</button>
          <button className={BTN2} title="表示する日を14日後に進めます（グラフの表示幅分）" onClick={() => shiftView(14)}>+14{t("日")}</button>
          <button className={BTN2} title="表示する日を1か月後に進めます（月末はその月の最終日に合わせます）" onClick={() => shiftMonths(1)}>+1か月</button>
        </div>
        {!isTodayView && (
          <button className={`${BTN2} self-end`} onClick={() => setViewDate(todayStr())}>{t("今日")}</button>
        )}
        {!isTodayView && viewDiffDays !== null && viewDiffDays !== 0 && (
          <span className="self-end pb-2 text-xs text-slate-500 dark:text-slate-400">{t("今日")}から{viewDiffDays > 0 ? `${viewDiffDays}${t("日後")}` : `${-viewDiffDays}${t("日前")}`}</span>
        )}
        {parsed && !atBirth && (
          <button className={`${BTN2} self-end`} title="表示する日を生年月日（生まれて0日目）に切り替えます" onClick={() => jumpTo(parsed)}>{t("生年月日")}</button>
        )}
        {valid && daysAt !== null && (
          <div className="self-end text-sm text-slate-600 dark:text-slate-300">{t("生まれてからの日数")}：<span className="font-mono font-semibold">{daysAt.toLocaleString()}</span>{t("日")}{ageYears !== null && <> ／ {t("年齢")}：<span className="font-mono font-semibold">{ageYears}</span>{t("歳")}</>}{nextBirthday && <> ／ {t("次の誕生日")}：<button type="button" className="font-mono font-semibold text-sky-400 underline decoration-dotted underline-offset-2 disabled:text-slate-500 disabled:no-underline disabled:cursor-not-allowed" disabled={nextBirthday.days === 0} title="次の誕生日を表示します" onClick={() => jumpTo(nextBirthday.date)}>{nextBirthday.days === 0 ? t("今日") : `${fmtDate(nextBirthday.date)}（${t("あと")}${nextBirthday.days}${t("日")}）`}</button></>}{nextMilestone && <> ／ {t("次のキリ番")}：<button type="button" className="font-mono font-semibold text-sky-400 underline decoration-dotted underline-offset-2 disabled:text-slate-500 disabled:no-underline disabled:cursor-not-allowed" disabled={nextMilestone.days === 0} title="キリ番の日を表示します" onClick={() => jumpTo(nextMilestone.date)}>{nextMilestone.days === 0 ? `${nextMilestone.milestone.toLocaleString()}${t("日")}（${t("今日")}）` : `${nextMilestone.milestone.toLocaleString()}${t("日")}（${fmtDate(nextMilestone.date)}・${t("あと")}${nextMilestone.days}${t("日")}）`}</button></>}</div>
        )}
        {valid && (
          <button className={`${BTN2} self-end`} title="表示中の日付・生まれてからの日数・満年齢と3周期の値・次のピーク日・次の注意日をテキストでコピーします" onClick={() => void copyBio()}>{copiedBio ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("結果をコピー")}</span>}</button>
        )}
      </div>
      {birth !== "" && !valid && (parsed === null || (daysAt !== null && daysAt < 0)) && <div className="rounded-2xl bg-rose-500/15 px-3 py-2 text-sm text-rose-200"><LucideGlyph name="triangle-alert" size={13} /> {t("生年月日を正しく入力してください（未来の日付は選べません）")}</div>}
      {birth === "" && <p className="text-sm text-slate-500 dark:text-slate-400">{t("生年月日を入力するとバイオリズムが表示されます。")}</p>}
      {valid && (
        <>
          <div className="grid grid-cols-3 gap-2">
            {cycles.map((c) => (
              <Kpi key={c.key} k={`${t(c.name)}（${c.period}${t("日周期")}）`} v={`${c.now >= 0 ? "+" : ""}${Math.round(c.now * 100)}%`} acc={c.acc} />
            ))}
          </div>
          {cycles.length > 0 && (() => {
            const avg = cycles.reduce((a, c) => a + c.now, 0) / cycles.length;
            const anyCrit = cycles.some((c) => c.critical);
            return (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
                <span className="text-sm">{t("総合")}</span>
                <span className="font-mono text-lg font-semibold">{avg >= 0 ? "+" : ""}{Math.round(avg * 100)}%</span>
                <div className="h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-900">
                  <div className="h-full bg-sky-500" style={{ width: `${Math.round(((avg + 1) / 2) * 100)}%` }} />
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400">{t("身体・感情・知性の平均")}</span>
                {anyCrit && <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-400/40"><LucideGlyph name="triangle-alert" size={13} /> {t("注意日")}</span>}
              </div>
            );
          })()}
          {nextMilestone && daysAt !== null && (() => {
            const elapsed = 1000 - nextMilestone.days;
            const pctM = Math.max(0, Math.min(100, Math.round((elapsed / 1000) * 100)));
            return (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
                <span className="text-sm">{t("次のキリ番")}</span>
                <span className="font-mono text-sm font-semibold">{nextMilestone.milestone.toLocaleString()}{t("日")}（{fmtDate(nextMilestone.date)}）</span>
                <div className="h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-900">
                  <div className="h-full bg-sky-500" style={{ width: `${pctM}%` }} />
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400">{nextMilestone.days === 0 ? t("今日") : `${t("あと")}${nextMilestone.days}${t("日")}（${pctM}%）`}</span>
              </div>
            );
          })()}
          {nextAllPlus && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-emerald-500/10 px-3 py-2 ring-1 ring-emerald-500/40">
              <span className="text-sm"><LucideGlyph name="sparkles" size={13} /> 次の{t("全プラス")}</span>
              <button type="button" className="font-mono text-sm font-semibold text-sky-400 underline decoration-dotted underline-offset-2 disabled:text-slate-500 disabled:no-underline disabled:cursor-not-allowed" disabled={nextAllPlus.days === 0} title="この全プラスの日を表示する日に切り替えます" onClick={() => jumpTo(nextAllPlus.date)}>{nextAllPlus.days === 0 ? t("今日") : fmtDateW(nextAllPlus.date)}</button>
              {nextAllPlus.days > 0 && <span className="text-xs text-slate-500 dark:text-slate-400">（{t("あと")}{nextAllPlus.days}{t("日")}）</span>}
              <span className="flex-1 text-right text-xs text-slate-500 dark:text-slate-400">身体・感情・知性の3周期すべてがプラスになる日（90日先まで探索）</span>
            </div>
          )}
          {nextHigh && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-emerald-500/10 px-3 py-2 ring-1 ring-emerald-500/40">
              <span className="text-sm"><LucideGlyph name="star" size={12} color="#f59e0b" /> 次の好調日</span>
              <button type="button" className="font-mono text-sm font-semibold text-sky-400 underline decoration-dotted underline-offset-2 disabled:text-slate-500 disabled:no-underline disabled:cursor-not-allowed" disabled={nextHigh.days === 0} title="この好調日を表示する日に切り替えます" onClick={() => jumpTo(nextHigh.date)}>{nextHigh.days === 0 ? t("今日") : fmtDateW(nextHigh.date)}</button>
              {nextHigh.days > 0 && <span className="text-xs text-slate-500 dark:text-slate-400">（{t("あと")}{nextHigh.days}{t("日")}）</span>}
              <span className="font-mono text-sm font-semibold">{nextHigh.avg >= 0 ? "+" : ""}{Math.round(nextHigh.avg * 100)}%</span>
              <span className="flex-1 text-right text-xs text-slate-500 dark:text-slate-400">{t("総合")}が+50%{t("以上")}になる日（90日先まで探索）</span>
            </div>
          )}
          {nextLow && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-rose-500/10 px-3 py-2 ring-1 ring-rose-500/40">
              <span className="text-sm"><LucideGlyph name="chevron-down" size={13} /> 次の不調日</span>
              <button type="button" className="font-mono text-sm font-semibold text-sky-400 underline decoration-dotted underline-offset-2 disabled:text-slate-500 disabled:no-underline disabled:cursor-not-allowed" disabled={nextLow.days === 0} title="この不調日を表示する日に切り替えます" onClick={() => jumpTo(nextLow.date)}>{nextLow.days === 0 ? t("今日") : fmtDateW(nextLow.date)}</button>
              {nextLow.days > 0 && <span className="text-xs text-slate-500 dark:text-slate-400">（{t("あと")}{nextLow.days}{t("日")}）</span>}
              <span className="font-mono text-sm font-semibold">{nextLow.avg >= 0 ? "+" : ""}{Math.round(nextLow.avg * 100)}%</span>
              <span className="flex-1 text-right text-xs text-slate-500 dark:text-slate-400">{t("総合")}が-50%{t("以下")}になる日（90日先まで探索）</span>
            </div>
          )}
          {nextAllMinus && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-rose-500/10 px-3 py-2 ring-1 ring-rose-500/40">
              <span className="text-sm"><LucideGlyph name="chevron-down" size={13} /> 次の{t("全マイナス")}</span>
              <button type="button" className="font-mono text-sm font-semibold text-sky-400 underline decoration-dotted underline-offset-2 disabled:text-slate-500 disabled:no-underline disabled:cursor-not-allowed" disabled={nextAllMinus.days === 0} title="この全マイナスの日を表示する日に切り替えます" onClick={() => jumpTo(nextAllMinus.date)}>{nextAllMinus.days === 0 ? t("今日") : fmtDateW(nextAllMinus.date)}</button>
              {nextAllMinus.days > 0 && <span className="text-xs text-slate-500 dark:text-slate-400">（{t("あと")}{nextAllMinus.days}{t("日")}）</span>}
              <span className="flex-1 text-right text-xs text-slate-500 dark:text-slate-400">身体・感情・知性の3周期すべてがマイナスになる日（90日先まで探索）</span>
            </div>
          )}
          <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
            <div className="flex flex-wrap items-center gap-2">
              <div className={SECT}>{t("前後14日のグラフ")}</div>
              <span className="flex flex-wrap gap-1">
                {BIO_CYCLES.map((c) => {
                  const hidden = hiddenBio.includes(c.key);
                  return (
                    <button key={c.key} className={`${hidden ? BTN2 : BTN} disabled:opacity-40`} aria-pressed={!hidden} title={hidden ? `${t(c.name)}の線をグラフに表示します` : `${t(c.name)}の線をグラフから隠します（数値・一覧・集計は変わりません）`} onClick={() => setHiddenBio((p) => p.includes(c.key) ? p.filter((k) => k !== c.key) : [...p, c.key])}><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: c.color }} />{t(c.name)}</button>
                  );
                })}
              </span>
              {hiddenBio.length > 0 && hiddenBio.length < BIO_CYCLES.length && <span className="text-xs text-slate-500 dark:text-slate-400">{t("表示中")} {BIO_CYCLES.length - hiddenBio.length} / {BIO_CYCLES.length}</span>}
            </div>
            {hiddenBio.length >= BIO_CYCLES.length && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">全ての周期の線を非表示にしています（上のボタンで表示に戻せます）</p>}
            <svg viewBox="0 0 280 90" className="mt-1 w-full" role="img" aria-label={t("バイオリズム")}>
              <line x1="0" y1="45" x2="280" y2="45" stroke="#475569" strokeWidth="1" />
              <line x1="140" y1="4" x2="140" y2="86" stroke="#94a3b8" strokeWidth="1" strokeDasharray="3 3" />
              {cycles.filter((c) => !hiddenBio.includes(c.key)).map((c) => (
                <g key={c.key}>
                  <polyline points={c.points} fill="none" stroke={c.color} strokeWidth="2" />
                  <circle cx="140" cy={c.todayY} r="3" fill={c.color} />
                </g>
              ))}
            </svg>
            <div className="mt-1 flex justify-between text-[11px] text-slate-500">
              <span>{fmtDate(new Date(base.getTime() - 14 * 86400000))}</span>
              <span>{isTodayView ? t("今日") : fmtDateW(base)}</span>
              <span>{fmtDate(new Date(base.getTime() + 14 * 86400000))}</span>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            {cycles.map((c) => (
              <div key={c.key} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 px-3 py-1.5 ring-1 ring-slate-300 dark:ring-slate-700">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
                <span className="flex-1 text-sm">{t(c.name)}（{c.period}{t("日周期")}）</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${c.rising ? "bg-emerald-500/20 text-emerald-300 ring-emerald-400/40" : "bg-rose-500/20 text-rose-300 ring-rose-400/40"}`} title="周期の向き（上昇中／下降中）">{c.rising ? `↗ ${t("上昇中")}` : `↘ ${t("下降中")}`}</span>
                <span className="flex items-center gap-1.5" title="周期の進み具合">
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{c.phase + 1}{t("日")}目／{c.period}{t("日")}</span>
                  <span className="h-1.5 w-12 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-900"><span className="block h-full" style={{ width: `${Math.round(((c.phase + 1) / c.period) * 100)}%`, background: c.color }} /></span>
                </span>
                {c.prevDiffPt !== null && <span className="font-mono text-xs text-slate-500 dark:text-slate-400" title="昨日の値と比べた今日の値の変化（ポイント）です">{t("前日比")} {c.prevDiffPt >= 0 ? "+" : ""}{c.prevDiffPt}</span>}
                {c.critical && <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-400/40"><LucideGlyph name="triangle-alert" size={13} /> {t("注意日")}</span>}
                <span className="text-sm text-slate-500 dark:text-slate-400">{t("次のピーク")}</span>
                <button type="button" className="font-mono text-sm text-sky-400 underline decoration-dotted underline-offset-2 disabled:text-slate-500 disabled:no-underline disabled:cursor-not-allowed disabled:opacity-100" disabled={c.delta === 0} title="このピーク日を表示する日に切り替えます" onClick={() => jumpTo(c.peakDate)}>{c.delta === 0 ? t("今日がピーク") : fmtDate(c.peakDate)}</button>
                {c.delta > 0 && <span className="text-xs text-slate-500 dark:text-slate-400">（{t("あと")}{c.delta}{t("日")}）</span>}
                <span className="text-sm text-slate-500 dark:text-slate-400">{t("次の谷")}</span>
                <button type="button" className="font-mono text-sm text-sky-400 underline decoration-dotted underline-offset-2 disabled:text-slate-500 disabled:no-underline disabled:cursor-not-allowed disabled:opacity-100" disabled={c.bDelta === 0} title="この谷の日（値が最小になる日）を表示する日に切り替えます" onClick={() => jumpTo(c.bottomDate)}>{c.bDelta === 0 ? t("今日が谷") : fmtDate(c.bottomDate)}</button>
                {c.bDelta > 0 && <span className="text-xs text-slate-500 dark:text-slate-400">（{t("あと")}{c.bDelta}{t("日")}）</span>}
                <span className="text-sm text-slate-500 dark:text-slate-400">{t("次の注意日")}</span>
                <button type="button" className="font-mono text-sm text-sky-400 underline decoration-dotted underline-offset-2 disabled:text-slate-500 disabled:no-underline disabled:cursor-not-allowed disabled:opacity-100" disabled={c.critDelta === 0} title="この注意日を表示する日に切り替えます" onClick={() => jumpTo(c.critDate)}>{c.critDelta === 0 && isTodayView ? t("今日") : fmtDate(c.critDate)}</button>
                {c.critDelta > 0 && <span className="text-xs text-slate-500 dark:text-slate-400">（{t("あと")}{c.critDelta}{t("日")}）</span>}
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t("各周期：上昇中／下降中は明日の値と比べた向き（ピークは周期の約4分の1、谷は約4分の3の地点）、日数目／周期は進み具合、前日比は昨日の値との差（ポイント）")}</p>
          <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className={SECT}>今後{weekDays}日間</div>
              {weekBest && <span className="flex-1 text-right text-xs text-slate-500 dark:text-slate-400">{t("おすすめ")}：<span className="font-mono font-semibold text-sky-400">{fmtDateW(weekBest.date)}（{weekBest.avg >= 0 ? "+" : ""}{Math.round(weekBest.avg * 100)}%）</span>{weekWorst && weekWorst.k !== weekBest.k && <> ／ 最も低い日：<span className="font-mono font-semibold text-amber-300">{fmtDateW(weekWorst.date)}（{weekWorst.avg >= 0 ? "+" : ""}{Math.round(weekWorst.avg * 100)}%）</span></>}{weekCritCount > 0 && <> ／ <span className="font-mono font-semibold text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> {t("注意日")}：{weekCritCount}{t("日")}</span></>}{weekAvg !== null && <> ／ {t("平均")}：<span className="font-mono font-semibold">{weekAvg >= 0 ? "+" : ""}{Math.round(weekAvg * 100)}%</span></>}{BIO_CYCLES.map((c, ix) => { const cAvg = weekCycleAvgs[ix]; return cAvg !== null && cAvg !== undefined ? <span key={c.key} title={`今後${weekDays}日間の${t(c.name)}（${c.period}${t("日周期")}）だけの平均です（総合の平均とは別に、周期ごとの高め／低めを見る目安です）`}> ／ {t(c.name)}の{t("平均")}：<span className="font-mono font-semibold">{cAvg >= 0 ? "+" : ""}{Math.round(cAvg * 100)}%</span></span> : null; })}{weekWeekendAvg !== null && <span title={`今後${weekDays}日間のうち土曜日・日曜日の総合（3周期の平均）の平均です（平日の平均と比べられます）`}> ／ 週末の{t("平均")}：<span className="font-mono font-semibold">{weekWeekendAvg >= 0 ? "+" : ""}{Math.round(weekWeekendAvg * 100)}%</span></span>}{weekWeekdayAvg !== null && <span title={`今後${weekDays}日間のうち月曜日〜金曜日の総合（3周期の平均）の平均です（週末の平均の対です）`}> ／ 平日の{t("平均")}：<span className="font-mono font-semibold">{weekWeekdayAvg >= 0 ? "+" : ""}{Math.round(weekWeekdayAvg * 100)}%</span></span>}<span title={`今後${weekDays}日間のうち、総合（3周期の平均）が0%以上の日数です`}> ／ プラスの日：<span className="font-mono font-semibold">{weekPosCount}{t("日")}</span></span><span title={`今後${weekDays}日間のうち、総合（3周期の平均）が0%未満の日数です（プラスの日の対です）`}> ／ マイナスの日：<span className="font-mono font-semibold">{weekNegCount}{t("日")}</span></span><span title={`今後${weekDays}日間のうち、身体・感情・知性の3周期すべてがマイナスの日数です（3周期すべてプラスの対です）`}> ／ 3周期すべてマイナス：<span className="font-mono font-semibold">{weekAllMinusCount}{t("日")}</span></span><span title={`今後${weekDays}日間のうち、身体・感情・知性の3周期すべてがプラスの日数です（総合がプラスでも1周期でもマイナスなら数えません）`}> ／ 3周期すべてプラス：<span className="font-mono font-semibold">{weekAllPosCount}{t("日")}</span></span><span title={`今後${weekDays}日間の中で、総合（3周期の平均）が0%以上の日が最も長く続いた日数です（プラスの日数の合計とは別に、続けて調子の良い期間の目安です）`}> ／ 最長連続プラス：<span className="font-mono font-semibold">{weekLongestPlusStreak}{t("日")}</span></span><span title={`今後${weekDays}日間の中で、総合（3周期の平均）が0%未満の日が最も長く続いた日数です（最長連続プラスの対で、続けて調子の低い期間の目安です）`}> ／ 最長連続マイナス：<span className="font-mono font-semibold">{weekLongestMinusStreak}{t("日")}</span></span></span>}
              <span className="flex gap-1">
                {[7, 14, 30].map((d) => (
                  <button key={d} className={weekDays === d ? BTN : BTN2} aria-pressed={weekDays === d} title={`先の日付リストの表示期間を表示日から${d}日間に切り替えます（おすすめ日・注意日数・平均・コピー内容も連動します）`} onClick={() => setWeekDays(d)}>{d}{t("日")}</button>
                ))}
              </span>
              <button className={weekBestFirst ? BTN : BTN2} aria-pressed={weekBestFirst} title="先の日付リストの表示順を、総合（3周期の平均）が高い日順に並び替えます。もう一度押すと日付順に戻ります。集計とコピー内容（日付順）は変わりません" onClick={() => { setWeekBestFirst((v) => !v); setWeekWorstFirst(false); }}><LucideGlyph name="star" size={12} color="#f59e0b" /> {t("おすすめ")}順</button>
              <button className={weekWorstFirst ? BTN : BTN2} aria-pressed={weekWorstFirst} title="先の日付リストの表示順を、総合（3周期の平均）が低い日順に並び替えます（調子の低い日を先に把握する用で、おすすめ順の対です。おすすめ順とは同時に使えません）。もう一度押すと日付順に戻ります。集計とコピー内容（日付順）は変わりません" onClick={() => { setWeekWorstFirst((v) => !v); setWeekBestFirst(false); }}><LucideGlyph name="chevron-down" size={13} /> 最も低い順</button>
              <button className={`${weekCritOnly ? BTN : BTN2} disabled:opacity-40`} aria-pressed={weekCritOnly} disabled={weekCritCount === 0} title="先の日付リストを注意日（いずれかの周期がゼロを横切る日）だけに絞り込みます。おすすめ日・平均などの集計は期間全体のままです" onClick={() => setWeekCritOnly((v) => !v)}><LucideGlyph name="triangle-alert" size={13} /> {t("注意日")}のみ（{weekCritCount}）</button>
              <button className={`${weekNonCritOnly ? BTN : BTN2} disabled:opacity-40`} aria-pressed={weekNonCritOnly} disabled={weekNonCritCount === 0} title="先の日付リストを注意日ではない日だけに絞り込みます（注意日を避けて予定を立てる用で、注意日のみの対です。他の絞り込みとも組み合わせられます。注意日のみと同時に押すと条件に合う日はなくなります）。おすすめ日・平均などの集計は期間全体のままです" onClick={() => setWeekNonCritOnly((v) => !v)}><LucideGlyph name="check" size={13} /> {t("注意日")}以外のみ（{weekNonCritCount}）</button>
              <button className={`${weekAllPlusOnly ? BTN : BTN2} disabled:opacity-40`} aria-pressed={weekAllPlusOnly} disabled={weekAllPosCount === 0} title="先の日付リストを身体・感情・知性の3周期すべてがプラスの日だけに絞り込みます（注意日のみとも組み合わせられます）。おすすめ日・平均などの集計は期間全体のままです" onClick={() => setWeekAllPlusOnly((v) => !v)}><LucideGlyph name="sparkles" size={13} /> {t("全プラス")}のみ（{weekAllPosCount}）</button>
              <button className={`${weekAllMinusOnly ? BTN : BTN2} disabled:opacity-40`} aria-pressed={weekAllMinusOnly} disabled={weekAllMinusCount === 0} title="先の日付リストを身体・感情・知性の3周期すべてがマイナスの日だけに絞り込みます（注意日のみとも組み合わせられます）。おすすめ日・平均などの集計は期間全体のままです" onClick={() => setWeekAllMinusOnly((v) => !v)}><LucideGlyph name="chevron-down" size={13} /> {t("全マイナス")}のみ（{weekAllMinusCount}）</button>
              <button className={`${weekPosOnly ? BTN : BTN2} disabled:opacity-40`} aria-pressed={weekPosOnly} disabled={weekPosCount === 0} title="先の日付リストを総合（3周期の平均）が0%以上の日だけに絞り込みます（3周期すべてプラスでなくても、平均がプラスなら表示します。注意日のみ・全プラスのみ等とも組み合わせられます）。おすすめ日・平均などの集計は期間全体のままです" onClick={() => setWeekPosOnly((v) => !v)}>プラスの日のみ（{weekPosCount}）</button>
              <button className={`${weekNegOnly ? BTN : BTN2} disabled:opacity-40`} aria-pressed={weekNegOnly} disabled={weekNegCount === 0} title="先の日付リストを総合（3周期の平均）が0%未満の日だけに絞り込みます（調子の低い日を先に把握する用。プラスの日のみと同時に押すと条件に合う日はなくなります。注意日のみ・全マイナスのみ等とも組み合わせられます）。おすすめ日・平均などの集計は期間全体のままです" onClick={() => setWeekNegOnly((v) => !v)}>マイナスの日のみ（{weekNegCount}）</button>
              <button className={`${weekWeekendOnly ? BTN : BTN2} disabled:opacity-40`} aria-pressed={weekWeekendOnly} disabled={weekWeekendCount === 0} title="先の日付リストを土曜日・日曜日だけに絞り込みます（週末の予定を立てる用。注意日のみ・全プラスのみ等とも組み合わせられます）。おすすめ日・平均などの集計は期間全体のままです" onClick={() => setWeekWeekendOnly((v) => !v)}>週末のみ（{weekWeekendCount}）</button>
              <button className={`${weekWeekdayOnly ? BTN : BTN2} disabled:opacity-40`} aria-pressed={weekWeekdayOnly} disabled={weekWeekdayCount === 0} title="先の日付リストを月曜日〜金曜日だけに絞り込みます（平日の予定を立てる用で、週末のみの対です。注意日のみ・全プラスのみ等とも組み合わせられます。週末のみと同時に押すと条件に合う日はなくなります）。おすすめ日・平均などの集計は期間全体のままです" onClick={() => setWeekWeekdayOnly((v) => !v)}>平日のみ（{weekWeekdayCount}）</button>
              {(weekCritOnly || weekNonCritOnly || weekAllPlusOnly || weekAllMinusOnly || weekPosOnly || weekNegOnly || weekWeekendOnly || weekWeekdayOnly) && (
                <button className={BTN2} title="注意日のみ・注意日以外のみ・全プラスのみ・全マイナスのみ・プラスの日のみ・マイナスの日のみ・週末のみ・平日のみの絞り込みをまとめて解除して、期間内の全ての日を表示します（表示期間と集計は変わりません）" onClick={() => { setWeekCritOnly(false); setWeekNonCritOnly(false); setWeekAllPlusOnly(false); setWeekAllMinusOnly(false); setWeekPosOnly(false); setWeekNegOnly(false); setWeekWeekendOnly(false); setWeekWeekdayOnly(false); }}><LucideGlyph name="x" size={13} /> 絞り込みリセット</button>
              )}
              <button className={BTN2} title={`今後${weekDays}日間の日付と総合・3周期の値・注意日・おすすめ日・最も低い日をテキストでコピーします`} onClick={() => void copyWeek()}>{copiedWeek ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("結果をコピー")}</span>}</button>
              {weekFilterActive && (
                <button className={`${BTN2} disabled:opacity-40`} disabled={weekFiltered.length === 0} title="いま絞り込みで表示されている日だけをテキストでコピーします（期間全体のコピーとは別です。絞り込みを解除するとこのボタンは消えます）" onClick={() => void copyWeekFiltered()}>{copiedWeekFiltered ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("表示中")}（{weekFiltered.length}）</span>}</button>
              )}
            </div>
            <div className="mt-2 flex flex-col gap-1">
              {(weekBestFirst ? [...week].sort((a, b) => b.avg - a.avg) : weekWorstFirst ? [...week].sort((a, b) => a.avg - b.avg) : week).map((w) => {
                if (weekCritOnly && weekCritCount > 0 && !w.crit) return null;
                if (weekNonCritOnly && weekNonCritCount > 0 && w.crit) return null;
                if (weekAllPlusOnly && weekAllPosCount > 0 && !w.vals.every((v) => v.v > 0)) return null;
                if (weekAllMinusOnly && weekAllMinusCount > 0 && !w.vals.every((v) => v.v < 0)) return null;
                if (weekPosOnly && weekPosCount > 0 && w.avg < 0) return null;
                if (weekNegOnly && weekNegCount > 0 && w.avg >= 0) return null;
                if (weekWeekendOnly && w.date.getDay() !== 0 && w.date.getDay() !== 6) return null;
                if (weekWeekdayOnly && (w.date.getDay() === 0 || w.date.getDay() === 6)) return null;
                const ds = `${w.date.getFullYear()}-${String(w.date.getMonth() + 1).padStart(2, "0")}-${String(w.date.getDate()).padStart(2, "0")}`;
                const isView = ds === viewDate;
                // 前日比＝前日の総合（3周期の平均）と比べた変化（ポイント）。先頭行は表示日の前日と比較し、生後0日目が表示日のときは前日がないので出さない
                const prevAvg = w.k > 0 ? week[w.k - 1].avg : (daysAt !== null && daysAt > 0 ? BIO_CYCLES.reduce((a, c) => a + bioValue(daysAt - 1, c.period), 0) / BIO_CYCLES.length : null);
                const diffPt = prevAvg !== null ? Math.round((w.avg - prevAvg) * 100) : null;
                return (
                <button key={w.k} type="button" title="この日を表示する日に切り替えます" onClick={() => setViewDate(ds)} className={`flex w-full flex-wrap items-center gap-2 rounded-lg px-2 py-1 text-left text-sm ring-1 ${isView ? "bg-sky-500/15 ring-sky-400/50" : "ring-transparent hover:bg-slate-200/60 dark:hover:bg-slate-700/40"}`}>
                  <span className="w-24 shrink-0 font-mono text-xs">{w.k === 0 && isTodayView ? t("今日") : fmtDateW(w.date)}</span>
                  <div className="h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-900">
                    <div className="h-full bg-sky-500" style={{ width: `${Math.round(((w.avg + 1) / 2) * 100)}%` }} />
                  </div>
                  {w.crit && <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-400/40"><LucideGlyph name="triangle-alert" size={13} /> {t("注意日")}</span>}
                  {weekBest && w.k === weekBest.k && week.length > 1 && <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-xs font-semibold text-sky-300 ring-1 ring-sky-400/40"><LucideGlyph name="star" size={12} color="#f59e0b" /> {t("おすすめ")}</span>}
                  {weekWorst && weekBest && w.k === weekWorst.k && w.k !== weekBest.k && week.length > 1 && <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-400/40"><LucideGlyph name="chevron-down" size={13} /> 最も低い</span>}
                  {w.vals.every((v) => v.v > 0) && <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/40" title="身体・感情・知性の3周期すべてがプラスの日です"><LucideGlyph name="sparkles" size={13} /> {t("全プラス")}</span>}
                  {w.vals.every((v) => v.v < 0) && <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-400/40" title="身体・感情・知性の3周期すべてがマイナスの日です"><LucideGlyph name="chevron-down" size={13} /> {t("全マイナス")}</span>}
                  {w.vals.map((v) => (
                    <span key={v.key} className="font-mono text-xs"><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: v.color }} />{v.v >= 0 ? "+" : ""}{Math.round(v.v * 100)}%</span>
                  ))}
                  <span className="w-12 shrink-0 text-right font-mono text-xs">{w.avg >= 0 ? "+" : ""}{Math.round(w.avg * 100)}%</span>
                  {diffPt !== null && <span className="w-14 shrink-0 text-right font-mono text-xs text-slate-500 dark:text-slate-400" title={`${t("前日比")}：前日の${t("総合")}と比べた変化（ポイント）です`}>{diffPt > 0 ? "↗" : diffPt < 0 ? "↘" : "→"} {diffPt >= 0 ? "+" : ""}{diffPt}</span>}
                </button>
                );
              })}
              {(weekCritOnly || weekNonCritOnly || weekAllPlusOnly || weekAllMinusOnly || weekPosOnly || weekNegOnly || weekWeekendOnly || weekWeekdayOnly) && week.filter((w) => (!weekCritOnly || w.crit) && (!weekNonCritOnly || !w.crit) && (!weekAllPlusOnly || w.vals.every((v) => v.v > 0)) && (!weekAllMinusOnly || w.vals.every((v) => v.v < 0)) && (!weekPosOnly || w.avg >= 0) && (!weekNegOnly || w.avg < 0) && (!weekWeekendOnly || w.date.getDay() === 0 || w.date.getDay() === 6) && (!weekWeekdayOnly || (w.date.getDay() !== 0 && w.date.getDay() !== 6))).length === 0 && (
                <p className="px-2 py-1 text-sm text-slate-500 dark:text-slate-400">{t("条件に合う日はありません。")}（絞り込みリセットで全ての日を表示できます）</p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ipClassful(ipN: number): string {
  const a = (ipN >>> 24) & 255;
  if (a < 128) return "クラスA";
  if (a < 192) return "クラスB";
  if (a < 224) return "クラスC";
  if (a < 240) return "クラスD（マルチキャスト）";
  return "クラスE（実験用）";
}
function ipClass(ipN: number): string {
  const a = (ipN >>> 24) & 255; const b = (ipN >>> 16) & 255;
  if (a === 127) return "ループバック";
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return "プライベート";
  if (a === 169 && b === 254) return "リンクローカル";
  if (a === 0) return "未指定";
  return "グローバル";
}
export function SubnetcalcApp() {
  const [copied, setCopied] = useState(false);
  const [copiedBin, setCopiedBin] = useState(false);
  const [copiedHex, setCopiedHex] = useState(false);
  const [copiedSplit, setCopiedSplit] = useState(false);
  const [splitBits, setSplitBits] = useState(2);
  const [splitPage, setSplitPage] = useState(0);
  const [needHosts, setNeedHosts] = useState("");
  const [needSubnets, setNeedSubnets] = useState("");
  const [checkIp, setCheckIp] = useState("");
  const [form, setForm] = useLocal("webos.subnetcalc.v1", { ip: "192.168.1.10", cidr: "24", mask: "255.255.255.0", mode: "cidr" as "cidr" | "mask" });
  const ipN = parseIp(form.ip);
  const cidrFromMask = parseMask(form.mask);
  const cidrRaw = form.mode === "mask" ? cidrFromMask : (/^\d{1,2}$/.test(form.cidr.trim()) ? parseInt(form.cidr, 10) : null);
  const cidr = cidrRaw !== null && cidrRaw >= 0 && cidrRaw <= 32 ? cidrRaw : null;
  const err = ipN === null ? t("IPアドレスの形式が正しくありません（例：192.168.1.10）")
    : cidr === null ? (form.mode === "mask" ? t("サブネットマスクの形式が正しくありません（例：255.255.255.0）") : t("CIDRは0〜32の整数で入力してください"))
    : "";
  const calc = useMemo(() => {
    if (ipN === null || cidr === null) return null;
    const mask = cidr === 0 ? 0 : (0xffffffff << (32 - cidr)) >>> 0;
    const network = (ipN & mask) >>> 0;
    const broadcast = (network | (~mask >>> 0)) >>> 0;
    const total = 2 ** (32 - cidr);
    const usable = cidr >= 31 ? total : total - 2;
    const first = cidr >= 31 ? network : network + 1;
    const last = cidr >= 31 ? broadcast : broadcast - 1;
    return { mask, wildcard: (~mask) >>> 0, network, broadcast, total, usable, first, last };
  }, [ipN, cidr]);
  const ipRole = calc && ipN !== null
    ? ipN === calc.network && ipN === calc.broadcast ? t("単一アドレス")
      : ipN === calc.network ? t("ネットワークアドレス")
      : ipN === calc.broadcast ? t("ブロードキャスト")
      : t("ホスト")
    : "";
  const rows: [string, string][] = calc && cidr !== null ? [
    [t("ネットワークアドレス"), `${ipStr(calc.network)}/${cidr}`],
    [t("ブロードキャスト"), ipStr(calc.broadcast)],
    [t("ホスト範囲"), `${ipStr(calc.first)} 〜 ${ipStr(calc.last)}`],
    ...(ipN !== null ? [[t("ネットワーク内の位置"), `${(ipN - calc.network + 1).toLocaleString()}${t("番目")} / ${calc.total.toLocaleString()}`] as [string, string], [t("IPアドレス（10進整数）"), ipN.toLocaleString()] as [string, string], [t("IPアドレス（16進整数）"), `0x${ipN.toString(16).toUpperCase().padStart(8, "0")}`] as [string, string], [t("IPアドレス（8進整数）"), `0o${ipN.toString(8)}`] as [string, string]] : []),
    [t("使用可能ホスト数"), calc.usable.toLocaleString()],
    [t("アドレス総数"), calc.total.toLocaleString()],
    [t("ネットワーク部／ホスト部"), `${cidr}ビット ／ ${32 - cidr}ビット`],
    [t("サブネットマスク"), ipStr(calc.mask)],
    [t("ワイルドカードマスク"), ipStr(calc.wildcard)],
    ...(ipN !== null ? [[t("種別"), t(ipClass(ipN))] as [string, string], [t("クラス"), ipClassful(ipN)] as [string, string]] : []),
    ...(ipN !== null && ipRole !== "" ? [[t("IPの役割"), ipRole] as [string, string]] : []),
    ...(ipN !== null ? [[t("逆引きDNS"), `${ipStr(ipN).split(".").reverse().join(".")}.in-addr.arpa`] as [string, string]] : []),
  ] : [];
  const cidrSafe = cidr ?? 24;
  const needN = parseInt(needHosts, 10);
  const needValid = Number.isFinite(needN) && needN >= 1;
  const needCidr = needValid ? Math.max(0, 32 - Math.ceil(Math.log2(needN + 2))) : null;
  const needUsable = needCidr !== null ? 2 ** (32 - needCidr) - 2 : null;
  const stepIp = (dir: 1 | -1) => {
    if (ipN === null) return;
    const target = ipN + dir;
    if (target < 0 || target > 0xffffffff) return;
    setForm((p) => ({ ...p, ip: ipStr(target >>> 0) }));
  };
  const setIpTo = (v: number) => setForm((p) => ({ ...p, ip: ipStr(v >>> 0) }));
  const jumpSubnet = (dir: 1 | -1) => {
    if (!calc) return;
    const target = dir === 1 ? calc.broadcast + 1 : calc.network - calc.total;
    if (target < 0 || target > 0xffffffff) return;
    setForm((p) => ({ ...p, ip: ipStr(target >>> 0) }));
  };
  const copyText = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); }
  };
  const copyResults = async () => {
    if (!calc || ipN === null || cidr === null) return;
    await copyText([`IP: ${ipStr(ipN)}/${cidr}`, ...rows.map(([k, v]) => `${k}: ${v}`)].join("\n"));
  };
  return (
    <div className={ROOT}>
      <Head icon="globe" title={t("サブネット計算機")} sub={t("IPとCIDR／マスクからネットワーク範囲を計算")} acc="sky" />
      <p className="text-xs text-slate-500 dark:text-slate-400">{t("IPアドレスとCIDR（またはサブネットマスク）を入れると、ネットワークアドレスやホスト範囲を計算します。入力はこの端末に保存されます。")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("プリセット")}：</span>
        {[{ ip: "192.168.1.10", cidr: "24" }, { ip: "10.0.0.10", cidr: "8" }, { ip: "172.16.0.10", cidr: "12" }].map((preset) => {
          const activePreset = form.ip === preset.ip && form.mode === "cidr" && form.cidr === preset.cidr;
          return (
            <button key={`${preset.ip}/${preset.cidr}`} className={activePreset ? BTN : BTN2} aria-pressed={activePreset} title="IPアドレスとCIDRをこのプリセットにセットして再計算します" onClick={() => setForm((p) => ({ ...p, ip: preset.ip, cidr: preset.cidr, mode: "cidr" }))}>{preset.ip}/{preset.cidr}</button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <label className={LBL}>{t("IPアドレス")}
          <input className={`${IN} w-44 font-mono`} value={form.ip} onChange={(e) => setForm((p) => ({ ...p, ip: e.target.value }))} placeholder="192.168.1.10" />
        </label>
        <div className="flex gap-1 self-end">
          <button className={form.mode === "cidr" ? BTN : BTN2} onClick={() => setForm((p) => ({ ...p, mode: "cidr" }))}>CIDR</button>
          <button className={form.mode === "mask" ? BTN : BTN2} onClick={() => setForm((p) => ({ ...p, mode: "mask" }))}>{t("マスク")}</button>
        </div>
        {form.mode === "cidr" ? (
          <label className={LBL}>CIDR
            <input className={`${IN} w-24 font-mono`} value={form.cidr} onChange={(e) => setForm((p) => ({ ...p, cidr: e.target.value }))} placeholder="24" />
          </label>
        ) : (
          <label className={LBL}>{t("サブネットマスク")}
            <input className={`${IN} w-44 font-mono`} value={form.mask} onChange={(e) => setForm((p) => ({ ...p, mask: e.target.value }))} placeholder="255.255.255.0" />
          </label>
        )}
        {cidr !== null && <input className="w-40 self-end accent-sky-500" type="range" min={0} max={32} step={1} value={cidr}
          onChange={(e) => setForm((p) => ({ ...p, mode: "cidr", cidr: e.target.value }))} aria-label="CIDR" />}
        <div className="flex gap-1 self-end">
          <button className={`${BTN2} disabled:opacity-40`} disabled={cidr === null || cidr <= 0} title="CIDRを1下げて再計算します（マスク表示中はCIDR表示に切り替わります）" onClick={() => cidr !== null && setForm((p) => ({ ...p, mode: "cidr", cidr: String(cidr - 1) }))}>− CIDR</button>
          <button className={`${BTN2} disabled:opacity-40`} disabled={cidr === null || cidr >= 32} title="CIDRを1上げて再計算します（マスク表示中はCIDR表示に切り替わります）" onClick={() => cidr !== null && setForm((p) => ({ ...p, mode: "cidr", cidr: String(cidr + 1) }))}>+ CIDR</button>
        </div>
        <div className="flex gap-1 self-end">
          {[8, 16, 24, 32].map((v) => (
            <button key={v} className={cidr === v ? BTN : BTN2} aria-pressed={cidr === v} title={`IPアドレスはそのまま、CIDRだけを/${v}にセットして再計算します`} onClick={() => setForm((p) => ({ ...p, mode: "cidr", cidr: String(v) }))}>/{v}</button>
          ))}
        </div>
      </div>
      {err && <div className="rounded-2xl bg-rose-500/15 px-3 py-2 text-sm text-rose-200"><LucideGlyph name="triangle-alert" size={13} /> {err}</div>}
      {calc && ipN !== null && (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Kpi k={t("ネットワーク")} v={ipStr(calc.network)} acc="sky" />
            <Kpi k={t("使用可能ホスト数")} v={calc.usable.toLocaleString()} acc="sky" />
            <Kpi k={t("ブロードキャスト")} v={ipStr(calc.broadcast)} acc="sky" />
          </div>
          <div className="flex flex-col gap-1">
            {rows.map(([k, v]) => (
              <div key={k} className="flex flex-wrap justify-between gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 px-3 py-1.5 ring-1 ring-slate-300 dark:ring-slate-700">
                <span className="text-sm text-slate-500 dark:text-slate-400">{k}</span>
                <span className="flex items-center gap-2">
                  <span className="break-all font-mono text-sm">{v}</span>
                  <button className="text-sky-400" aria-label={`${k}をコピー`} title="この行だけをコピーします" onClick={() => void copyText(`${k}: ${v}`)}><LucideGlyph name="copy" size={13} /></button>
                </span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button className={BTN2} onClick={copyResults}>{copied ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : t("結果をコピー")}</button>
            <button className={`${BTN2} disabled:opacity-40`} disabled={calc.network === 0} title="同じCIDRで1つ前のネットワークの先頭アドレスをIPにセットします" onClick={() => jumpSubnet(-1)}><LucideGlyph name="chevron-left" size={13} /> {t("ネットワーク")}</button>
            <button className={`${BTN2} disabled:opacity-40`} disabled={calc.broadcast >= 0xffffffff} title="同じCIDRで1つ次のネットワークの先頭アドレスをIPにセットします" onClick={() => jumpSubnet(1)}>{t("ネットワーク")} <LucideGlyph name="chevron-right" size={13} /></button>
            <button className={`${BTN2} disabled:opacity-40`} disabled={ipN === 0} title="IPアドレスを1つ前に戻して再計算します" onClick={() => stepIp(-1)}><LucideGlyph name="chevron-left" size={13} /> IP</button>
            <button className={`${BTN2} disabled:opacity-40`} disabled={ipN >= 0xffffffff} title="IPアドレスを1つ後に進めて再計算します" onClick={() => stepIp(1)}>IP <LucideGlyph name="chevron-right" size={13} /></button>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("種別")}：{ipN !== null ? t(ipClass(ipN)) : "—"}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">IP →</span>
            <button className={`${BTN2} disabled:opacity-40`} disabled={ipN === calc.network} title="IPアドレスをこのネットワークのネットワークアドレスにセットして再計算します" onClick={() => setIpTo(calc.network)}>{t("ネットワークアドレス")}：{ipStr(calc.network)}</button>
            <button className={`${BTN2} disabled:opacity-40`} disabled={ipN === calc.first} title="IPアドレスをホスト範囲の先頭にセットして再計算します" onClick={() => setIpTo(calc.first)}>{t("ホスト範囲")}：{ipStr(calc.first)}</button>
            <button className={`${BTN2} disabled:opacity-40`} disabled={ipN === calc.last} title="IPアドレスをホスト範囲の末尾にセットして再計算します" onClick={() => setIpTo(calc.last)}>{t("ホスト範囲")}：{ipStr(calc.last)}</button>
            <button className={`${BTN2} disabled:opacity-40`} disabled={ipN === calc.broadcast} title="IPアドレスをこのネットワークのブロードキャストにセットして再計算します" onClick={() => setIpTo(calc.broadcast)}>{t("ブロードキャスト")}：{ipStr(calc.broadcast)}</button>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className={LBL}>{t("必要ホスト数")}
              <input className={`${IN} w-28 font-mono`} type="number" min="1" value={needHosts} onChange={(e) => setNeedHosts(e.target.value)} placeholder="50" aria-label={t("必要ホスト数")} />
            </label>
            {needCidr !== null && needUsable !== null && (
              <>
                <span className="pb-2 text-sm">{t("推奨")}：<span className="font-mono font-semibold">/{needCidr}</span>（{t("使用可能ホスト数")} {needUsable.toLocaleString()}）</span>
                <button className={`${BTN2} self-end disabled:opacity-40`} disabled={cidr === needCidr} title={`CIDRを/${needCidr}にセットして再計算します（IPアドレスはそのまま）`} onClick={() => setForm((p) => ({ ...p, mode: "cidr", cidr: String(needCidr) }))}>/{needCidr} {t("適用")}</button>
              </>
            )}
            {needHosts !== "" && !needValid && <span className="pb-2 text-xs text-slate-500 dark:text-slate-400">{t("必要ホスト数")}：1{t("以上")}</span>}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className={LBL}>{t("必要サブネット数")}
              <input className={`${IN} w-28 font-mono`} type="number" min="1" value={needSubnets} onChange={(e) => setNeedSubnets(e.target.value)} placeholder="4" aria-label={t("必要サブネット数")} />
            </label>
            {(() => {
              const sn = parseInt(needSubnets, 10);
              if (!Number.isFinite(sn) || sn < 1 || cidr === null) return needSubnets !== "" ? <span className="pb-2 text-xs text-slate-500 dark:text-slate-400">{t("必要サブネット数")}：1{t("以上")}</span> : null;
              const bits = sn <= 1 ? 0 : Math.ceil(Math.log2(sn));
              const target = cidr + bits;
              if (target > 32) return <span className="pb-2 text-sm">/{cidr} からは {sn.toLocaleString()}{t("件")}に分割できません（/32でも不足します）</span>;
              const count = 2 ** bits;
              const perUsable = target >= 31 ? 2 ** (32 - target) : 2 ** (32 - target) - 2;
              return (
                <>
                  <span className="pb-2 text-sm">{t("推奨")}：<span className="font-mono font-semibold">/{target}</span>（{count.toLocaleString()}{t("件")} ／ {t("使用可能ホスト数")} {perUsable.toLocaleString()}）</span>
                  <button className={`${BTN2} self-end disabled:opacity-40`} disabled={cidr === target} title={`CIDRを/${target}にセットして再計算します（IPアドレスはそのまま）`} onClick={() => setForm((p) => ({ ...p, mode: "cidr", cidr: String(target) }))}>/{target} {t("適用")}</button>
                </>
              );
            })()}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className={LBL}>{t("含まれるか確認")}
              <input className={`${IN} w-44 font-mono`} value={checkIp} onChange={(e) => setCheckIp(e.target.value)} placeholder="192.168.1.200" aria-label={t("含まれるか確認")} />
            </label>
            {checkIp.trim() !== "" && (() => {
              const cn = parseIp(checkIp);
              if (cn === null) return <span className="pb-2 text-xs text-rose-300"><LucideGlyph name="triangle-alert" size={13} /> {t("IPアドレスの形式が正しくありません（例：192.168.1.10）")}</span>;
              const inside = cn >= calc.network && cn <= calc.broadcast;
              const posInNet = inside ? cn - calc.network + 1 : null;
              const distToNet = inside ? null : cn < calc.network ? calc.network - cn : cn - calc.broadcast;
              return (
                <>
                  <span className={`mb-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${inside ? "bg-emerald-500/20 text-emerald-300 ring-emerald-400/40" : "bg-rose-500/20 text-rose-300 ring-rose-400/40"}`}>{inside ? `✓ ${ipStr(calc.network)}/${cidr} ${t("内")}` : `✕ ${ipStr(calc.network)}/${cidr} ${t("外")}`}</span>
                  {posInNet !== null && <span className="pb-2 font-mono text-xs text-slate-500 dark:text-slate-400" title="ネットワークアドレスから数えた、このIPの位置とアドレス総数です">{posInNet.toLocaleString()}{t("番目")} / {calc.total.toLocaleString()}</span>}
                  {distToNet !== null && <span className="pb-2 font-mono text-xs text-slate-500 dark:text-slate-400" title="このIPからネットワーク範囲の端（ネットワークアドレスまたはブロードキャスト）までのアドレス数です">{t("ネットワーク")}まで {distToNet.toLocaleString()}</span>}
                  <button className={`${BTN2} self-end disabled:opacity-40`} disabled={ipN === cn} title="確認したIPアドレスを上のIPアドレスにセットして、その所属ネットワークで再計算します" onClick={() => setIpTo(cn)}>{t("IPアドレス")} {t("適用")}</button>
                  <button className={`${BTN2} self-end`} title="確認用のIPアドレスを空に戻します" onClick={() => setCheckIp("")}><LucideGlyph name="x" size={13} /></button>
                </>
              );
            })()}
          </div>
          {cidrSafe < 32 && (() => {
            const target = Math.min(32, cidrSafe + splitBits);
            const count = 2 ** (target - cidrSafe);
            const per = 2 ** (32 - target);
            const usablePer = target >= 31 ? per : per - 2;
            const examples = Array.from({ length: Math.min(count, 4) }, (_, ix) => `${ipStr(calc.network + ix * per)}/${target}`);
            const allSubnets = Array.from({ length: count }, (_, ix) => `${ipStr(calc.network + ix * per)}/${target}`);
            return (
              <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className={SECT}>{t("サブネット分割")}</div>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4].map((b) => (
                      <button key={b} className={`${splitBits === b ? BTN : BTN2} disabled:opacity-40`} aria-pressed={splitBits === b} disabled={cidrSafe + b > 32} title={`CIDRに${b}ビット足した/${Math.min(32, cidrSafe + b)}へ分割した場合を計算します`} onClick={() => { setSplitBits(b); setSplitPage(0); }}>+{b}</button>
                    ))}
                  </div>
                </div>
                <div className="mt-1 text-sm">/{target}：{count.toLocaleString()}{t("件")} ／ {t("アドレス総数")} {per.toLocaleString()}（{t("使用可能ホスト数")} {usablePer.toLocaleString()}）</div>
                <div className="mt-1 break-all font-mono text-xs text-slate-500 dark:text-slate-400">{examples.join(" ／ ")}{count > 4 ? " …" : ""}</div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {(() => { const pageCount = Math.ceil(count / 8); const safePage = Math.min(splitPage, Math.max(0, pageCount - 1)); const start = safePage * 8; return Array.from({ length: Math.min(8, count - start) }, (_, ix) => calc.network + (start + ix) * per).map((addr) => (
                    <button key={addr} className={ipN === addr ? BTN : BTN2} aria-pressed={ipN === addr} title="この分割サブネットのネットワークアドレスをIPにセットして再計算します" onClick={() => setIpTo(addr)}>{ipStr(addr)}/{target}</button>
                  )); })()}
                  {count > 8 && (() => { const pageCount = Math.ceil(count / 8); const safePage = Math.min(splitPage, Math.max(0, pageCount - 1)); return (
                    <span className="flex items-center gap-1">
                      <button className={`${BTN2} disabled:opacity-40`} disabled={safePage <= 0} title="分割サブネットのジャンプボタンを前の8件に切り替えます" onClick={() => setSplitPage(safePage - 1)}><LucideGlyph name="chevron-left" size={14} /></button>
                      <span className="text-xs text-slate-500 dark:text-slate-400">{safePage + 1} / {pageCount}（{count.toLocaleString()}{t("件")}）</span>
                      <button className={`${BTN2} disabled:opacity-40`} disabled={safePage >= pageCount - 1} title="分割サブネットのジャンプボタンを次の8件に切り替えます" onClick={() => setSplitPage(safePage + 1)}><LucideGlyph name="chevron-right" size={14} /></button>
                    </span>
                  ); })()}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button className={BTN2} title={`分割した全${count}件のサブネット（ネットワークアドレスとCIDR）をテキストでコピーします`} onClick={async () => { try { await navigator.clipboard.writeText([`${t("サブネット分割")} /${target}：${count.toLocaleString()}${t("件")} ／ ${t("アドレス総数")} ${per.toLocaleString()}（${t("使用可能ホスト数")} ${usablePer.toLocaleString()}）`, ...allSubnets].join("\n")); setCopiedSplit(true); window.setTimeout(() => setCopiedSplit(false), 1600); } catch { setCopiedSplit(false); } }}>{copiedSplit ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("サブネット分割")}（${count.toLocaleString()}${t("件")}）</span>}</button>
                  <button className={BTN2} title={`CIDRを分割先の/${target}にセットして再計算します（IPアドレスはそのまま。分割後の1件分の範囲で確認できます）`} onClick={() => setForm((p) => ({ ...p, mode: "cidr", cidr: String(target) }))}>/{target} {t("適用")}</button>
                </div>
              </div>
            );
          })()}
          <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
            <div className="flex items-center justify-between gap-2">
              <div className={SECT}>{t("2進数表示")}</div>
              <button className={BTN2} title="IPアドレス・マスク・ネットワークアドレス・ブロードキャスト・ワイルドカードマスクの2進数表示をテキストでコピーします" onClick={async () => { try { await navigator.clipboard.writeText([`IP: ${ipBin(ipN)}`, `${t("マスク")}: ${ipBin(calc.mask)}`, `${t("ネットワーク")}: ${ipBin(calc.network)}`, `${t("ブロードキャスト")}: ${ipBin(calc.broadcast)}`, `${t("ワイルドカードマスク")}: ${ipBin(calc.wildcard)}`].join("\n")); setCopiedBin(true); window.setTimeout(() => setCopiedBin(false), 1600); } catch { setCopiedBin(false); } }}>{copiedBin ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("結果をコピー")}</span>}</button>
            </div>
            <div className="mt-1 flex flex-col gap-1 break-all font-mono text-xs">
              <div>IP　: {ipBin(ipN)}</div>
              <div>{t("マスク")}: {ipBin(calc.mask)}</div>
              <div>{t("ネットワーク")}: {ipBin(calc.network)}</div>
              <div>{t("ブロードキャスト")}: {ipBin(calc.broadcast)}</div>
              <div>{t("ワイルドカードマスク")}: {ipBin(calc.wildcard)}</div>
            </div>
          </div>
          <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
            <div className="flex items-center justify-between gap-2">
              <div className={SECT}>{t("16進数表示")}</div>
              <button className={BTN2} title="IPアドレス・マスク・ネットワークアドレス・ブロードキャスト・ワイルドカードマスクの16進数表示（オクテットごとに2桁）をテキストでコピーします" onClick={async () => { try { await navigator.clipboard.writeText([`IP: ${ipHex(ipN)}`, `${t("マスク")}: ${ipHex(calc.mask)}`, `${t("ネットワーク")}: ${ipHex(calc.network)}`, `${t("ブロードキャスト")}: ${ipHex(calc.broadcast)}`, `${t("ワイルドカードマスク")}: ${ipHex(calc.wildcard)}`].join("\n")); setCopiedHex(true); window.setTimeout(() => setCopiedHex(false), 1600); } catch { setCopiedHex(false); } }}>{copiedHex ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("結果をコピー")}</span>}</button>
            </div>
            <div className="mt-1 flex flex-col gap-1 break-all font-mono text-xs">
              <div>IP　: {ipHex(ipN)}</div>
              <div>{t("マスク")}: {ipHex(calc.mask)}</div>
              <div>{t("ネットワーク")}: {ipHex(calc.network)}</div>
              <div>{t("ブロードキャスト")}: {ipHex(calc.broadcast)}</div>
              <div>{t("ワイルドカードマスク")}: {ipHex(calc.wildcard)}</div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
