import { useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal, AppHeader, Tabs, Switch, SEL } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily3";
import { I18nText } from "../../components/I18nText";

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + "T00:00:00");
  if (Number.isNaN(d.getTime())) return dateStr;
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function daysUntil(dateStr: string): number | null {
  if (!dateStr) return null;
  const a = new Date(todayStr() + "T00:00:00").getTime();
  const b = new Date(dateStr + "T00:00:00").getTime();
  if (Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
}
function yen(n: number): string {
  return "¥" + Math.round(n).toLocaleString("ja-JP");
}

/* ---------- B15 共通部品（このファイル内専用） ----------
   B15（2026-12-01）で daily3 の3本を完全改修：デザイン刷新（アプリ別
   アクセント色のヘッダー／KPIカード／セクション構成）＋実用機能を
   各10個以上追加。既存の保存キー（webos.plantcare.items／
   webos.subsc.items／webos.seating.*）は形式不変で維持し、追加分は
   新規キー（webos.newhealth.*）と optional フィールドのみを使う。 */
const SECT = "text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400";
const ACC: Record<string, { chip: string; grad: string; bar: string }> = {
  emerald: { chip: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/40", grad: "from-emerald-500/20", bar: "bg-emerald-500" },
  amber: { chip: "bg-amber-500/15 text-amber-300 ring-amber-400/40", grad: "from-amber-500/20", bar: "bg-amber-500" },
  sky: { chip: "bg-sky-500/15 text-sky-300 ring-sky-400/40", grad: "from-sky-500/20", bar: "bg-sky-500" },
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
function CopyBtn({ text, label }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className={BTN2} onClick={async () => {
      try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1200); } catch { /* clipboard unavailable */ }
    }}>{done ? t("コピーしました") : (label ?? t("コピー"))}</button>
  );
}
function saveTextFile(name: string, text: string, type = "text/plain") {
  try {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch { /* download unavailable */ }
}
const csvCell = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
const toCsv = (rows: string[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\n");

/* ---------------- 植物ケア ---------------- */
export interface PlantItem { id: number; name: string; intervalDays: number; lastWatered: string; memo: string; place?: string; lastFert?: string }
type WaterLog = { id: number; name: string; date: string; prev?: string };
export function PlantCareApp() {
  const [items, setItems] = useLocal<PlantItem[]>("webos.plantcare.items", [
    { id: 1, name: "モンステラ", intervalDays: 7, lastWatered: todayStr(), memo: "" },
  ]);
  const [history, setHistory] = useLocal<WaterLog[]>("webos.newhealth.plantcare.history.v1", []);
  const [name, setName] = useState("");
  const [interval, setInterval] = useState("7");
  const [last, setLast] = useState(todayStr());
  const [memo, setMemo] = useState("");
  const [place, setPlace] = useState("");
  const [editId, setEditId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"next" | "name" | "interval" | "lastAsc" | "fertAsc" | "fertDesc" | "place" | "histDesc">("next");
  const [status, setStatus] = useState<"all" | "overdue" | "today" | "tomorrow" | "upcoming" | "soon" | "wateredToday" | "wateredYesterday" | "noFert" | "noPlace" | "fertStale" | "withMemo">("all");
  const [placeFilter, setPlaceFilter] = useState("");
  const [historyAll, setHistoryAll] = useState(false);
  const [histThisMonth, setHistThisMonth] = useState(false);
  const [histLastMonth, setHistLastMonth] = useState(false);
  const [histWeek, setHistWeek] = useState(false);
  const [histLast30, setHistLast30] = useState(false);
  const [histToday, setHistToday] = useState(false);
  const [histYesterday, setHistYesterday] = useState(false);
  const [histPlant, setHistPlant] = useState("");
  // 水やり履歴の削除（表示中の一括消去・全消し）も誤操作に備えて取り消せるようにする（従来は履歴の削除だけが取り消し不可だった。元の位置へ戻すため元のインデックスも保持する）
  const [histDeleteUndo, setHistDeleteUndo] = useState<{ entries: { h: WaterLog; ix: number }[] } | null>(null);
  const undoDeleteHistory = () => {
    if (!histDeleteUndo) return;
    setHistory((p) => {
      const next = [...p];
      [...histDeleteUndo.entries].sort((a, b) => a.ix - b.ix).forEach(({ h, ix }) => {
        if (next.some((x) => x.id === h.id && x.name === h.name && x.date === h.date && x.prev === h.prev)) return;
        next.splice(Math.min(ix, next.length), 0, h);
      });
      return next;
    });
    setHistDeleteUndo(null);
  };
  const [fertUndo, setFertUndo] = useState<{ id: number; prev?: string; date: string } | null>(null);
  const [fertBulkUndo, setFertBulkUndo] = useState<{ entries: { id: number; prev?: string }[]; date: string } | null>(null);
  const [fertClearUndo, setFertClearUndo] = useState<{ entries: { id: number; prev?: string }[] } | null>(null);
  const [memoClearUndo, setMemoClearUndo] = useState<{ entries: { id: number; prev: string }[] } | null>(null);
  // 表示中へ同じメモを一括設定した際の取り消し用（メモの一括消去とは別。設定前の各メモを保持して戻せるようにする）
  const [memoSetUndo, setMemoSetUndo] = useState<{ entries: { id: number; prev: string }[] } | null>(null);
  // 表示中の置き場所を一括変更した際の取り消し用（置き場所の一括変更は従来取り消し不可で、空欄実行で未設定に戻すと元の場所が丸ごと失われていた。変更前の各置き場所を保持して戻せるようにする）
  const [placeSetUndo, setPlaceSetUndo] = useState<{ entries: { id: number; prev?: string }[] } | null>(null);
  const [bulkMemo, setBulkMemo] = useState("");
  const [plantDeleteUndo, setPlantDeleteUndo] = useState<PlantItem[] | null>(null);
  const [bulkPlace, setBulkPlace] = useState("");
  const [bulkInterval, setBulkInterval] = useState("7");
  const withNext = items.map((i) => ({ ...i, next: addDays(i.lastWatered, Math.max(1, i.intervalDays)) }));
  // 植物ごとの水やり履歴の件数（一覧で「どれだけ世話したか」が分かるように表示する。並び替えでも使うため sorted より前に定義する）
  const histCountByName = new Map<string, number>();
  history.forEach((h) => histCountByName.set(h.name, (histCountByName.get(h.name) ?? 0) + 1));
  const sorted = [...withNext].sort((a, b) =>
    // 履歴が多い順：世話の回数が多い植物から並べる（同数は次回日順）。履歴件数の表示だけでは回数が多い順に点検できなかったため
    sort === "histDesc" ? (((histCountByName.get(b.name) ?? 0) - (histCountByName.get(a.name) ?? 0)) || (a.next < b.next ? -1 : a.next > b.next ? 1 : 0)) :
    // 置き場所順：同じ場所の植物をまとめて並べる（未設定は最後。同点は次回日順）。置き場所フィルタとは別で、全体を場所ごとに点検したいとき用
    sort === "place" ? (((a.place ?? "") === (b.place ?? "") ? (a.next < b.next ? -1 : a.next > b.next ? 1 : 0) : !(a.place ?? "") ? 1 : !(b.place ?? "") ? -1 : (a.place as string).localeCompare(b.place as string, "ja"))) : sort === "name" ? a.name.localeCompare(b.name) : sort === "interval" ? a.intervalDays - b.intervalDays : sort === "lastAsc" ? (a.lastWatered < b.lastWatered ? -1 : a.lastWatered > b.lastWatered ? 1 : 0) : sort === "fertAsc" ? ((a.lastFert ?? "") < (b.lastFert ?? "") ? -1 : (a.lastFert ?? "") > (b.lastFert ?? "") ? 1 : 0) : sort === "fertDesc" ? ((a.lastFert ?? "") > (b.lastFert ?? "") ? -1 : (a.lastFert ?? "") < (b.lastFert ?? "") ? 1 : 0) : (a.next < b.next ? -1 : a.next > b.next ? 1 : 0));
  const overdueCount = sorted.filter((i) => { const d = daysUntil(i.next); return d !== null && d < 0; }).length;
  const todayCount = sorted.filter((i) => daysUntil(i.next) === 0).length;
  // 明日が水やり日の植物（「あと3日以内」の中でも特に明日に絞って前日に準備できるようにする）
  const tomorrowCount = sorted.filter((i) => daysUntil(i.next) === 1).length;
  const wateredTodayCount = items.filter((i) => i.lastWatered === todayStr()).length;
  const noFertCount = items.filter((i) => !i.lastFert).length;
  // 肥料記録はあるが前回から30日以上空いている植物（未記録のみとは別に、そろそろ次の肥料時期の目安として絞り込む）
  const fertStaleCount = items.filter((i) => !!i.lastFert && (daysUntil(i.lastFert) ?? 0) <= -30).length;
  const noPlaceCount = items.filter((i) => !i.place).length;
  // メモ（肥料メモ等）が書かれている植物だけを抜き出す絞り込み（メモの内容を確認・整理するとき用。未記録系の絞り込みとは別）
  const memoCount = items.filter((i) => !!i.memo).length;
  // 同名の植物があると水やり履歴の件数（名前単位で合算）が混ざって見えるため、席替えの名簿と同じく重複を警告する
  const dupPlantNames = [...new Set(items.filter((i, ix) => items.findIndex((x) => x.name === i.name) !== ix).map((i) => i.name))];
  const places = [...new Set(items.map((i) => i.place).filter((p): p is string => !!p))].sort((a, b) => a.localeCompare(b, "ja"));
  // 置き場所別の集計（場所ごとの件数と要対応＝期限超過＋今日が水やり日の件数。サブスクのカテゴリ別集計と違い、植物ケアには場所単位の俯瞰がなく、場所ごとに回って水やりするときにどこが残っているか分からなかった。行を押すと既存の置き場所絞り込みへ切り替わる）
  const placeStats = places.map((p) => {
    const inPlace = withNext.filter((i) => (i.place ?? "") === p);
    return { p, n: inPlace.length, urgent: inPlace.filter((i) => { const d = daysUntil(i.next); return d !== null && d <= 0; }).length };
  });
  // 置き場所が削除・改名されたら、その絞り込みは自動で無効にする
  const effPlaceFilter = places.includes(placeFilter) ? placeFilter : "";
  // 水やり履歴の植物別絞り込み（履歴が消えた植物を選んでいたら自動で無効にする）。
  // 元のインデックスを保持し、絞り込み中でも取り消し・削除が正しい行に効くようにする
  const histPlants = [...new Set(history.map((h) => h.name))].sort((a, b) => a.localeCompare(b, "ja"));
  const effHistPlant = histPlants.includes(histPlant) ? histPlant : "";
  const thisMonthPrefix = todayStr().slice(0, 7);
  const histThisMonthCount = history.filter((h) => h.date.startsWith(thisMonthPrefix)).length;
  // 先月の履歴だけを振り返る絞り込み（今月分とは別に、先月どれだけ水やりしたかを確認するため）
  const lastMonthPrefix = (() => { const d = new Date(todayStr() + "T00:00:00"); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; })();
  const histLastMonthCount = history.filter((h) => h.date.startsWith(lastMonthPrefix)).length;
  const weekStart = addDays(todayStr(), -6);
  const histWeekCount = history.filter((h) => h.date >= weekStart && h.date <= todayStr()).length;
  // 直近30日（今日含む）の履歴だけを振り返る絞り込み（直近7日・今月・先月とは別。月をまたいだ直近1か月分の世話量を確認するため）
  const last30Start = addDays(todayStr(), -29);
  const histLast30Count = history.filter((h) => h.date >= last30Start && h.date <= todayStr()).length;
  const histTodayCount = history.filter((h) => h.date === todayStr()).length;
  const yesterdayStr = addDays(todayStr(), -1);
  const histYesterdayCount = history.filter((h) => h.date === yesterdayStr).length;
  // 昨日水やりした植物（今日水やり済みとは別に、昨日の記録し忘れ確認や昨日の世話分を振り返るため）
  const wateredYesterdayCount = items.filter((i) => i.lastWatered === yesterdayStr).length;
  const histEntries = history.map((h, ix) => ({ h, ix })).filter((e) => (!effHistPlant || e.h.name === effHistPlant) && (!histThisMonth || e.h.date.startsWith(thisMonthPrefix)) && (!histLastMonth || e.h.date.startsWith(lastMonthPrefix)) && (!histWeek || (e.h.date >= weekStart && e.h.date <= todayStr())) && (!histLast30 || (e.h.date >= last30Start && e.h.date <= todayStr())) && (!histToday || e.h.date === todayStr()) && (!histYesterday || e.h.date === yesterdayStr));
  const shown = sorted.filter((i) => {
    if (query && !(i.name.includes(query) || (i.place ?? "").includes(query) || i.memo.includes(query))) return false;
    if (effPlaceFilter && (i.place ?? "") !== effPlaceFilter) return false;
    if (status === "all") return true;
    if (status === "wateredToday") return i.lastWatered === todayStr();
    if (status === "wateredYesterday") return i.lastWatered === yesterdayStr;
    if (status === "noFert") return !i.lastFert;
    if (status === "fertStale") return !!i.lastFert && (daysUntil(i.lastFert) ?? 0) <= -30;
    if (status === "noPlace") return !i.place;
    if (status === "withMemo") return !!i.memo;
    const d = daysUntil(i.next);
    if (d === null) return false;
    return status === "overdue" ? d < 0 : status === "today" ? d === 0 : status === "tomorrow" ? d === 1 : status === "soon" ? d > 0 && d <= 3 : d > 0;
  });
  const water = (i: PlantItem) => {
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, lastWatered: todayStr() } : x));
    setHistory((h) => [{ id: i.id, name: i.name, date: todayStr(), prev: i.lastWatered }, ...h].slice(0, 50));
  };
  // 記録し忘れ対策：昨日水やりしたことにして履歴にも昨日の日付で残す（取り消しは履歴の「元に戻す」で可能）
  const waterYesterday = (i: PlantItem) => {
    const y = addDays(todayStr(), -1);
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, lastWatered: y } : x));
    setHistory((h) => [{ id: i.id, name: i.name, date: y, prev: i.lastWatered }, ...h].slice(0, 50));
  };
  // 水やりはせずに次回日だけを1日後ろへずらす（旅行や天候で今日は見送るとき用。水やり履歴には残さない）
  const snooze = (i: PlantItem) => {
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, lastWatered: addDays(x.lastWatered, 1) } : x));
  };
  // 水やりはせずに次回日だけを7日後ろへずらす（1日先送りとは別。長期の旅行や天候不良で1週間まるごと見送るとき用。水やり履歴には残さない）
  const snoozeWeek = (i: PlantItem) => {
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, lastWatered: addDays(x.lastWatered, 7) } : x));
  };
  // 水やりはせずに次回日を今日へ合わせる（前回日を間隔分だけ逆算する。先送り＝後ろへずらす操作とは別で、次回日を今日に寄せたいとき用。水やり履歴には残さない）
  const alignNextToday = (i: PlantItem) => {
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, lastWatered: addDays(todayStr(), -Math.max(1, x.intervalDays)) } : x));
  };
  // 水やりはせずに次回日を明日へ合わせる（前回日を「明日−間隔」で逆算する。「次回を今日にする」とは別で、明日の分を今日のうちに段取りしたいとき用。水やり履歴には残さない）
  const alignNextTomorrow = (i: PlantItem) => {
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, lastWatered: addDays(addDays(todayStr(), 1), -Math.max(1, x.intervalDays)) } : x));
  };
  // 誤タップ対策：履歴の prev（水やり前の前回日）へ戻し、その履歴も取り除く
  const undoWater = (h: WaterLog, ix: number) => {
    if (!h.prev) return;
    setItems((p) => p.map((x) => x.id === h.id ? { ...x, lastWatered: h.prev as string } : x));
    setHistory((p) => p.filter((_, j) => j !== ix));
  };
  const waterAllToday = () => {
    const targets = items.filter((i) => { const d = daysUntil(addDays(i.lastWatered, Math.max(1, i.intervalDays))); return d !== null && d <= 0; });
    targets.forEach((i) => water(i));
  };
  // 絞り込みで表示中の植物だけをまとめて水やり記録する（期限対象の一括水やりとは別）
  const shownUnwatered = shown.filter((i) => i.lastWatered !== todayStr());
  const waterShown = () => { shownUnwatered.forEach((i) => water(i)); };
  // 記録し忘れの一括版：表示中の植物だけをまとめて「昨日水やりした」ことにし、履歴にも昨日の日付で残す（個別の昨日ボタンとは別）
  const shownNotYesterday = shown.filter((i) => i.lastWatered !== yesterdayStr);
  const waterShownYesterday = () => { shownNotYesterday.forEach((i) => waterYesterday(i)); };
  // 表示中の植物だけをまとめて次回日を1日後ろへずらす（個別の先送りの一括版。水やりはせず履歴にも残さない。旅行や天候で表示分をまとめて見送るとき用）
  const snoozeShown = () => {
    const ids = new Set(shown.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, lastWatered: addDays(x.lastWatered, 1) } : x)));
  };
  // 表示中の植物だけをまとめて次回日を今日へ合わせる（個別行の「次回を今日にする」の一括版。前回日を間隔分だけ逆算する。水やりはせず履歴にも残さない）
  const shownNextNotToday = shown.filter((i) => i.next !== todayStr());
  const alignShownNextToday = () => {
    const ids = new Set(shownNextNotToday.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, lastWatered: addDays(todayStr(), -Math.max(1, x.intervalDays)) } : x)));
  };
  // 表示中の植物だけをまとめて次回日を明日へ合わせる（個別行の「次回を明日」・一括版の「次回を今日」の対。前回日を「明日−間隔」で逆算する。水やりはせず履歴にも残さない）
  const shownNextNotTomorrow = shown.filter((i) => i.next !== addDays(todayStr(), 1));
  const alignShownNextTomorrow = () => {
    const ids = new Set(shownNextNotTomorrow.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, lastWatered: addDays(addDays(todayStr(), 1), -Math.max(1, x.intervalDays)) } : x)));
  };
  // 表示中の植物だけをまとめて次回日を7日後ろへずらす（1日先送りの一括版とは別。長期の旅行で表示分を1週間まるごと見送るとき用。水やりはせず履歴にも残さない）
  const snoozeShownWeek = () => {
    const ids = new Set(shown.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, lastWatered: addDays(x.lastWatered, 7) } : x)));
  };
  // 肥料も水やりと同じく誤タップ対策：直前の lastFert を保持して取り消せるようにする
  const fertilize = (i: PlantItem) => {
    setFertUndo({ id: i.id, prev: i.lastFert, date: todayStr() });
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, lastFert: todayStr() } : x));
  };
  // 水やりと肥料を1回でまとめて記録する（個別ボタン2回押しとは別。水やり履歴と肥料日の両方が今日で揃い、肥料の取り消しは既存の fertUndo で効く）
  const waterAndFertilize = (i: PlantItem) => {
    water(i);
    fertilize(i);
  };
  // 記録し忘れ対策：昨日肥料したことにして、取り消しも既存の肥料取り消し（fertUndo）で効くようにする（水やりの昨日版とは別）
  const fertilizeYesterday = (i: PlantItem) => {
    const y = addDays(todayStr(), -1);
    setFertUndo({ id: i.id, prev: i.lastFert, date: y });
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, lastFert: y } : x));
  };
  // 記録し忘れ対策：昨日の水やりと肥料を1回でまとめて記録する（今日版の同時記録・昨日の水やり単体・昨日の肥料単体はあるが、1株だけ昨日分を両方付ける手段は表示中の一括版しかなかった。水やり分は履歴に昨日の日付で残り、肥料分は fertilizeYesterday 経由で既存の肥料取り消しが効く）
  const waterAndFertilizeYesterday = (i: PlantItem) => {
    waterYesterday(i);
    fertilizeYesterday(i);
  };
  const undoFertilize = () => {
    if (!fertUndo) return;
    setItems((p) => p.map((x) => x.id === fertUndo.id ? { ...x, lastFert: fertUndo.prev } : x));
    setFertUndo(null);
  };
  // 絞り込みで表示中の植物だけをまとめて肥料記録する（水やり一括とは別。誤操作に備え各植物の直前の肥料日を保持して一括で取り消せるようにする）
  const shownUnfertilized = shown.filter((i) => i.lastFert !== todayStr());
  const fertilizeShown = () => {
    if (shownUnfertilized.length === 0) return;
    setFertBulkUndo({ entries: shownUnfertilized.map((i) => ({ id: i.id, prev: i.lastFert })), date: todayStr() });
    const ids = new Set(shownUnfertilized.map((i) => i.id));
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, lastFert: todayStr() } : x)));
  };
  const undoFertilizeShown = () => {
    if (!fertBulkUndo) return;
    const prevs = new Map(fertBulkUndo.entries.map((e) => [e.id, e.prev]));
    setItems((p) => p.map((x) => (prevs.has(x.id) ? { ...x, lastFert: prevs.get(x.id) } : x)));
    setFertBulkUndo(null);
  };
  // 記録し忘れの一括版：表示中の植物だけをまとめて「昨日肥料した」ことにする（今日の一括肥料・個別の昨日肥料とは別。取り消しは既存の一括肥料取り消しで効く）
  const shownUnfertilizedYesterday = shown.filter((i) => i.lastFert !== yesterdayStr);
  const fertilizeShownYesterday = () => {
    if (shownUnfertilizedYesterday.length === 0) return;
    setFertBulkUndo({ entries: shownUnfertilizedYesterday.map((i) => ({ id: i.id, prev: i.lastFert })), date: yesterdayStr });
    const ids = new Set(shownUnfertilizedYesterday.map((i) => i.id));
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, lastFert: yesterdayStr } : x)));
  };
  // 絞り込みで表示中の植物だけをまとめて水やり＋肥料を同時記録する（個別行の水やり＋肥料同時記録の一括版。水やり一括・肥料一括は別々にあるが、両方を1回で済ませる手段がなかった。肥料分は既存の一括肥料取り消しで戻せるようにし、水やり分は履歴から個別に元に戻せる）
  const shownWaterFert = shown.filter((i) => i.lastWatered !== todayStr() || i.lastFert !== todayStr());
  const waterAndFertilizeShown = () => {
    if (shownWaterFert.length === 0) return;
    const fertTargets = shownWaterFert.filter((i) => i.lastFert !== todayStr());
    if (fertTargets.length > 0) setFertBulkUndo({ entries: fertTargets.map((i) => ({ id: i.id, prev: i.lastFert })), date: todayStr() });
    shownWaterFert.forEach((i) => { if (i.lastWatered !== todayStr()) water(i); });
    if (fertTargets.length > 0) {
      const ids = new Set(fertTargets.map((i) => i.id));
      setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, lastFert: todayStr() } : x)));
    }
  };
  // 記録し忘れの一括版：表示中の植物だけをまとめて「昨日 水やり＋肥料」にする（個別行の水やり＋肥料同時記録・今日の一括同時記録とは別で、昨日分を後から付ける手段は水やり一括・肥料一括を別々に押すしかなかった。肥料分は既存の一括肥料取り消しで戻せるようにし、水やり分は履歴から個別に元に戻せる）
  const shownWaterFertYesterday = shown.filter((i) => i.lastWatered !== yesterdayStr || i.lastFert !== yesterdayStr);
  const waterAndFertilizeShownYesterday = () => {
    if (shownWaterFertYesterday.length === 0) return;
    const fertTargets = shownWaterFertYesterday.filter((i) => i.lastFert !== yesterdayStr);
    if (fertTargets.length > 0) setFertBulkUndo({ entries: fertTargets.map((i) => ({ id: i.id, prev: i.lastFert })), date: yesterdayStr });
    shownWaterFertYesterday.forEach((i) => { if (i.lastWatered !== yesterdayStr) waterYesterday(i); });
    if (fertTargets.length > 0) {
      const ids = new Set(fertTargets.map((i) => i.id));
      setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, lastFert: yesterdayStr } : x)));
    }
  };
  // 絞り込みで表示中の植物だけをまとめて肥料記録を消す（個別行の「肥料記録を消す」の一括版。記録の付け直しや季節のリセット用。誤操作に備え各植物の直前の肥料日を保持して一括で取り消せるようにする）
  const shownFertilized = shown.filter((i) => !!i.lastFert);
  const clearShownFert = () => {
    if (shownFertilized.length === 0) return;
    setFertClearUndo({ entries: shownFertilized.map((i) => ({ id: i.id, prev: i.lastFert })) });
    const ids = new Set(shownFertilized.map((i) => i.id));
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, lastFert: undefined } : x)));
  };
  const undoClearShownFert = () => {
    if (!fertClearUndo) return;
    const prevs = new Map(fertClearUndo.entries.map((e) => [e.id, e.prev]));
    setItems((p) => p.map((x) => (prevs.has(x.id) ? { ...x, lastFert: prevs.get(x.id) } : x)));
    setFertClearUndo(null);
  };
  // 絞り込みで表示中の植物だけをまとめてメモを消す（肥料記録の一括消去とは別。古い肥料メモ等を整理するときに1件ずつ編集せずに済むようにする。誤操作に備え各植物の直前のメモを保持して一括で取り消せるようにする）
  const shownMemoList = shown.filter((i) => !!i.memo);
  const clearShownMemo = () => {
    if (shownMemoList.length === 0) return;
    setMemoClearUndo({ entries: shownMemoList.map((i) => ({ id: i.id, prev: i.memo })) });
    const ids = new Set(shownMemoList.map((i) => i.id));
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, memo: "" } : x)));
  };
  const undoClearShownMemo = () => {
    if (!memoClearUndo) return;
    const prevs = new Map(memoClearUndo.entries.map((e) => [e.id, e.prev]));
    setItems((p) => p.map((x) => (prevs.has(x.id) ? { ...x, memo: prevs.get(x.id) as string } : x)));
    setMemoClearUndo(null);
  };
  // 絞り込みで表示中の植物だけをまとめて同じメモへ書き換える（メモの一括消去とは別。同じ肥料メモ等を複数株へ一律に付けたいときに1件ずつ編集せずに済むようにする。誤操作に備え各植物の直前のメモを保持して一括で取り消せるようにする）
  const bulkMemoText = bulkMemo.trim();
  const shownOtherMemo = bulkMemoText ? shown.filter((i) => i.memo !== bulkMemoText) : [];
  const setShownMemo = () => {
    if (shownOtherMemo.length === 0) return;
    setMemoSetUndo({ entries: shownOtherMemo.map((i) => ({ id: i.id, prev: i.memo })) });
    const ids = new Set(shownOtherMemo.map((i) => i.id));
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, memo: bulkMemoText } : x)));
  };
  const undoSetShownMemo = () => {
    if (!memoSetUndo) return;
    const prevs = new Map(memoSetUndo.entries.map((e) => [e.id, e.prev]));
    setItems((p) => p.map((x) => (prevs.has(x.id) ? { ...x, memo: prevs.get(x.id) as string } : x)));
    setMemoSetUndo(null);
  };
  // 絞り込みで表示中の植物だけをまとめて削除する（個別削除とは別の一括整理。誤操作に備え削除分を保持して元に戻せるようにする）
  const deleteShownPlants = () => {
    if (shown.length === 0) return;
    const ids = new Set(shown.map((i) => i.id));
    setPlantDeleteUndo(shown.map(({ next: _next, ...rest }) => rest));
    setItems((p) => p.filter((x) => !ids.has(x.id)));
    if (editId !== null && ids.has(editId)) setEditId(null);
  };
  const undoDeleteShownPlants = () => {
    if (!plantDeleteUndo) return;
    setItems((p) => [...p, ...plantDeleteUndo.filter((d) => !p.some((x) => x.id === d.id))]);
    setPlantDeleteUndo(null);
  };
  // 絞り込みで表示中の植物だけをまとめて同じ置き場所へ移す（引っ越し・模様替え時に1件ずつ編集せずに済むようにする。空欄で実行すると置き場所を未設定に戻す）
  const shownOtherPlace = shown.filter((i) => (i.place ?? "") !== bulkPlace.trim());
  const changeShownPlace = () => {
    const ids = new Set(shownOtherPlace.map((i) => i.id));
    if (ids.size === 0) return;
    setPlaceSetUndo({ entries: shownOtherPlace.map((i) => ({ id: i.id, prev: i.place })) });
    const p = bulkPlace.trim();
    setItems((prev) => prev.map((x) => (ids.has(x.id) ? { ...x, place: p || undefined } : x)));
  };
  const undoChangeShownPlace = () => {
    if (!placeSetUndo) return;
    const prevs = new Map(placeSetUndo.entries.map((e) => [e.id, e.prev]));
    setItems((p) => p.map((x) => (prevs.has(x.id) ? { ...x, place: prevs.get(x.id) } : x)));
    setPlaceSetUndo(null);
  };
  // 絞り込みで表示中の植物だけをまとめて同じ水やり間隔へ変更する（季節や置き場所の変化で間隔を一律に見直すとき用。置き場所の一括変更とは別）
  const bulkIntervalDays = Math.max(1, parseInt(bulkInterval) || 1);
  const shownOtherInterval = shown.filter((i) => i.intervalDays !== bulkIntervalDays);
  const changeShownInterval = () => {
    const ids = new Set(shownOtherInterval.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((prev) => prev.map((x) => (ids.has(x.id) ? { ...x, intervalDays: bulkIntervalDays } : x)));
  };
  // 絞り込みで表示中の植物の水やり間隔を相対的に延ばす／縮める（一律の値へ揃える一括変更とは別。季節の変わり目に全体を少しだけずらすとき用。縮める場合は1日未満にならない）
  const shownShrinkable = shown.filter((i) => i.intervalDays > 1);
  const adjustShownInterval = (delta: number) => {
    const targets = delta < 0 ? shownShrinkable : shown;
    const ids = new Set(targets.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((prev) => prev.map((x) => (ids.has(x.id) ? { ...x, intervalDays: Math.max(1, x.intervalDays + delta) } : x)));
  };
  const startEdit = (i: PlantItem) => { setEditId(i.id); setName(i.name); setInterval(String(i.intervalDays)); setLast(i.lastWatered); setMemo(i.memo); setPlace(i.place ?? ""); };
  // 追加・編集フォームの入力を初期値へ戻す（「編集をやめる」は編集解除だけで入力内容が残り、次の追加で前回の値が混ざっていた。植物名・間隔・前回日・置き場所・メモと編集状態をまとめてリセットする）
  const formDirty = editId !== null || name !== "" || memo !== "" || place !== "" || interval !== "7" || last !== todayStr();
  const clearForm = () => { setEditId(null); setName(""); setInterval("7"); setLast(todayStr()); setMemo(""); setPlace(""); };
  const add = () => {
    if (!name.trim()) return;
    if (editId !== null) {
      setItems((p) => p.map((x) => x.id === editId ? { ...x, name: name.trim(), intervalDays: Math.max(1, parseInt(interval) || 1), lastWatered: last || todayStr(), memo: memo.trim(), place: place.trim() || undefined } : x));
      setEditId(null);
    } else {
      setItems((p) => [...p, { id: Date.now(), name: name.trim(), intervalDays: Math.max(1, parseInt(interval) || 1), lastWatered: last || todayStr(), memo: memo.trim(), place: place.trim() || undefined }]);
    }
    setName(""); setMemo(""); setPlace("");
  };
  const allText = sorted.map((i) => `${i.name} ${i.intervalDays}${t("日ごと")} ${t("次回")} ${i.next}`).join("\n");
  const shownText = shown.map((i) => `${i.name} ${i.intervalDays}${t("日ごと")} ${t("次回")} ${i.next}`).join("\n");
  // 要対応（期限超過＋今日が水やり日）だけを抜き出したテキスト（一覧コピーは全件のため、対応が必要なものだけをメモや連絡へ渡せなかった）
  const urgent = sorted.filter((i) => { const d = daysUntil(i.next); return d !== null && d <= 0; });
  const urgentText = urgent.map((i) => { const d = daysUntil(i.next) ?? 0; return `${i.name} ${i.intervalDays}${t("日ごと")} ${t("次回")} ${i.next}${d < 0 ? `（${t("期限超過")}）` : `（${t("今日が水やり日")}）`}`; }).join("\n");
  // 明日が水やり日の植物だけを抜き出したテキスト（要対応コピーは期限超過＋今日分のみで、明日の分を前日に準備・連絡へ渡す手段がなかった。あと1日フィルタで表示はできてもコピーは全件／表示中頼みだった）
  const tomorrowPlants = sorted.filter((i) => daysUntil(i.next) === 1);
  const tomorrowText = tomorrowPlants.map((i) => `${i.name} ${i.intervalDays}${t("日ごと")} ${t("次回")} ${i.next}${i.place ? ` ${i.place}` : ""}`).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="sprout" title={t("植物ケア")} sub={t("水やりの間隔と次回日の管理")} acc="emerald" />
      <p className="text-xs text-slate-500 dark:text-slate-400">{t("水やり間隔と前回の水やり日から、次回の水やり日を計算します。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("登録数")} v={`${items.length}${t("件")}`} acc="emerald" />
        <Kpi k={t("今日が水やり日")} v={`${todayCount}${t("件")}`} acc="emerald" />
        <Kpi k={t("期限超過")} v={`${overdueCount}${t("件")}`} acc="emerald" />
      </div>
      {dupPlantNames.length > 0 && <div className="text-sm text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> {t("同じ名前があります")}：{dupPlantNames.join("、")}</div>}
      {placeStats.length > 0 && (
        <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
          <div className={SECT}>{t("置き場所")}別</div>
          <div className="mt-1 flex flex-col gap-1">
            {placeStats.map(({ p, n, urgent: u }) => (
              <button key={p} aria-pressed={effPlaceFilter === p} onClick={() => setPlaceFilter(effPlaceFilter === p ? "" : p)} className={`flex w-full justify-between rounded-lg px-2 py-1 text-left text-sm ${effPlaceFilter === p ? "bg-emerald-500/20 font-semibold ring-1 ring-emerald-400/40" : "hover:bg-slate-200/60 dark:hover:bg-slate-700/50"}`}><span>{p}（{n}{t("件")}）</span>{u > 0 && <span className="text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> {t("期限超過")}・{t("今日が水やり日")} {u}{t("件")}</span>}</button>
            ))}
          </div>
        </div>
      )}
      {(overdueCount > 0 || todayCount > 0) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-amber-500/15 px-3 py-2 text-sm text-amber-200">
          <span>
            {overdueCount > 0 && <span><LucideGlyph name="triangle-alert" size={13} /> {t("期限超過")} {overdueCount}件　</span>}
            {todayCount > 0 && <span><LucideGlyph name="droplets" size={12} /> {t("今日が水やり日")} {todayCount}件</span>}
          </span>
          <button className={BTN} onClick={waterAllToday}>{t("対象を全部水やりしたことにする")}</button>
          <CopyBtn text={urgentText} label={`${t("期限超過")}・${t("今日が水やり日")}をコピー（${urgent.length}${t("件")}）`} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <input className={`${IN} min-w-32 flex-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("植物名（例：サンスベリア）")} onKeyDown={(e) => e.key === "Enter" && add()} />
        <label className={LBL}>{t("水やり間隔（日）")}
          <input className={`${IN} w-24`} type="number" min={1} value={interval} onChange={(e) => setInterval(e.target.value)} />
        </label>
        <label className={LBL}>{t("前回の水やり日")}
          <input className={`${IN} w-40`} type="date" value={last} onChange={(e) => setLast(e.target.value)} />
        </label>
        {/* 追加・編集フォームの置き場所にも既存の置き場所を候補として出す（一括変更欄には datalist があるがフォーム側には無く、既存の場所名を毎回手入力して表記ゆれが起きていた） */}
        <input className={`${IN} min-w-32 flex-1`} value={place} onChange={(e) => setPlace(e.target.value)} placeholder={t("置き場所（任意）")} list="plantcare-form-places" />
        <datalist id="plantcare-form-places">{places.map((p) => <option key={p} value={p} />)}</datalist>
        <input className={`${IN} min-w-32 flex-1`} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t("肥料メモ（任意）")} onKeyDown={(e) => e.key === "Enter" && add()} />
        <button className={BTN} onClick={add}>{editId !== null ? t("更新") : t("追加")}</button>
        {editId !== null && <button className={BTN2} onClick={() => setEditId(null)}>{t("編集をやめる")}</button>}
        {formDirty && <button className={BTN2} onClick={clearForm}>入力をクリア</button>}
      </div>
      <div className="flex flex-wrap gap-2">
        {[3, 7, 14, 30].map((d) => (
          <button key={d} className={interval === String(d) ? BTN : BTN2} onClick={() => setInterval(String(d))}>{d}{t("日ごと")}</button>
        ))}
      </div>
      {/* 前回の水やり日のクイック設定（サブスクの次回更新日にはクイック設定があるが植物フォームには無く、記録し忘れの登録では日付ピッカーで昨日を探す手間があった。押すと日付欄へ入る。追加・編集の両方で効く） */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("前回の水やり日")}：</span>
        <button className={last === todayStr() ? BTN : BTN2} aria-pressed={last === todayStr()} onClick={() => setLast(todayStr())}>{t("今日")}</button>
        <button className={last === yesterdayStr ? BTN : BTN2} aria-pressed={last === yesterdayStr} onClick={() => setLast(yesterdayStr)}>{t("昨日")}</button>
        {/* 7日前もクイック設定に加える（今日・昨日だけでは、1週間ほど前に水やりした植物を後から登録するときに日付ピッカーで探す手間が残っていた。サブスクの次回更新日クイック設定にある7日後と対になる過去方向の選択肢） */}
        <button className={last === addDays(todayStr(), -7) ? BTN : BTN2} aria-pressed={last === addDays(todayStr(), -7)} onClick={() => setLast(addDays(todayStr(), -7))}>7日前</button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={`${IN} flex-1`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("植物・置き場所を検索")} />
        <button className={sort === "next" ? BTN : BTN2} onClick={() => setSort("next")}>{t("次回が近い順")}</button>
        <button className={sort === "name" ? BTN : BTN2} onClick={() => setSort("name")}>{t("名前順")}</button>
        <button className={sort === "interval" ? BTN : BTN2} onClick={() => setSort("interval")}>{t("間隔順")}</button>
        <button className={sort === "lastAsc" ? BTN : BTN2} aria-pressed={sort === "lastAsc"} onClick={() => setSort("lastAsc")}>{t("前回の水やり日")}が古い順</button>
        <button className={sort === "fertAsc" ? BTN : BTN2} aria-pressed={sort === "fertAsc"} onClick={() => setSort("fertAsc")}>{t("肥料")}が古い順</button>
        {/* 肥料が新しい順：古い順だけでは「最近肥料したものから確認したい」ときに逆向きで辿れなかった。未記録（空）は文字列比較で最後に寄る */}
        <button className={sort === "fertDesc" ? BTN : BTN2} aria-pressed={sort === "fertDesc"} onClick={() => setSort("fertDesc")}>{t("肥料")}が新しい順</button>
        <button className={sort === "place" ? BTN : BTN2} aria-pressed={sort === "place"} onClick={() => setSort("place")}>{t("置き場所")}順</button>
        <button className={sort === "histDesc" ? BTN : BTN2} aria-pressed={sort === "histDesc"} onClick={() => setSort("histDesc")}>{t("水やりの履歴")}が多い順</button>
        <CopyBtn text={allText} label={t("一覧をコピー")} />
        <button className={BTN2} onClick={() => saveTextFile("plantcare.csv", toCsv([[t("植物名"), t("水やり間隔（日）"), t("前回の水やり日"), t("次回"), t("置き場所"), t("メモ"), t("肥料")], ...sorted.map((i) => [i.name, String(i.intervalDays), i.lastWatered, i.next, i.place ?? "", i.memo, i.lastFert ?? ""])]), "text/csv")}>{t("CSV保存")}</button>
        {(query || status !== "all" || effPlaceFilter) && <button className={BTN2} onClick={() => saveTextFile("plantcare-filtered.csv", toCsv([[t("植物名"), t("水やり間隔（日）"), t("前回の水やり日"), t("次回"), t("置き場所"), t("メモ"), t("肥料")], ...shown.map((i) => [i.name, String(i.intervalDays), i.lastWatered, i.next, i.place ?? "", i.memo, i.lastFert ?? ""])]), "text/csv")}>表示中をCSV保存（{shown.length}{t("件")}）</button>}
        {(query || status !== "all" || effPlaceFilter) && shown.length > 0 && <CopyBtn text={shownText} label={t("表示中をコピー")} />}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className={status === "all" ? BTN : BTN2} onClick={() => setStatus("all")}>{t("すべて")}</button>
        <button className={status === "overdue" ? BTN : BTN2} onClick={() => setStatus("overdue")}>{t("期限超過")}</button>
        <button className={status === "today" ? BTN : BTN2} onClick={() => setStatus("today")}>{t("今日が水やり日")}</button>
        {tomorrowCount > 0 && <button className={status === "tomorrow" ? BTN : BTN2} aria-pressed={status === "tomorrow"} onClick={() => setStatus(status === "tomorrow" ? "all" : "tomorrow")}>あと1日のみ（{tomorrowCount}{t("件")}）</button>}
        {tomorrowCount > 0 && <CopyBtn text={tomorrowText} label={`${t("明日")}が水やり日をコピー（${tomorrowCount}${t("件")}）`} />}
        <button className={status === "soon" ? BTN : BTN2} aria-pressed={status === "soon"} onClick={() => setStatus("soon")}>{t("あと3日以内")}</button>
        <button className={status === "upcoming" ? BTN : BTN2} onClick={() => setStatus("upcoming")}>{t("これから")}</button>
        <button className={status === "wateredToday" ? BTN : BTN2} aria-pressed={status === "wateredToday"} onClick={() => setStatus("wateredToday")}>{t("今日水やり済み")}（{wateredTodayCount}{t("件")}）</button>
        {wateredYesterdayCount > 0 && <button className={status === "wateredYesterday" ? BTN : BTN2} aria-pressed={status === "wateredYesterday"} onClick={() => setStatus(status === "wateredYesterday" ? "all" : "wateredYesterday")}>{t("昨日")}水やり済みのみ（{wateredYesterdayCount}{t("件")}）</button>}
        {noFertCount > 0 && <button className={status === "noFert" ? BTN : BTN2} aria-pressed={status === "noFert"} onClick={() => setStatus(status === "noFert" ? "all" : "noFert")}>{t("肥料")}未記録のみ（{noFertCount}{t("件")}）</button>}
        {fertStaleCount > 0 && <button className={status === "fertStale" ? BTN : BTN2} aria-pressed={status === "fertStale"} onClick={() => setStatus(status === "fertStale" ? "all" : "fertStale")}>{t("肥料")}から30日以上（{fertStaleCount}{t("件")}）</button>}
        {noPlaceCount > 0 && <button className={status === "noPlace" ? BTN : BTN2} aria-pressed={status === "noPlace"} onClick={() => setStatus(status === "noPlace" ? "all" : "noPlace")}>{t("置き場所")}未設定のみ（{noPlaceCount}{t("件")}）</button>}
        {memoCount > 0 && <button className={status === "withMemo" ? BTN : BTN2} aria-pressed={status === "withMemo"} onClick={() => setStatus(status === "withMemo" ? "all" : "withMemo")}>{t("メモ")}ありのみ（{memoCount}{t("件")}）</button>}
        {places.length > 0 && (
          <select className={SEL} value={effPlaceFilter} onChange={(e) => setPlaceFilter(e.target.value)} aria-label={t("置き場所")}>
            <option value="">{t("置き場所")}：{t("すべて")}</option>
            {places.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        )}
        {(status !== "all" || effPlaceFilter) && <span className="text-sm text-slate-500 dark:text-slate-400">{shown.length}{t("件")}</span>}
        {(query || status !== "all" || effPlaceFilter) && shownUnwatered.length > 0 && <button className={BTN} onClick={waterShown}>{t("表示中を全部水やりしたことにする")}（{shownUnwatered.length}{t("件")}）</button>}
        {(query || status !== "all" || effPlaceFilter) && shownNotYesterday.length > 0 && <button className={BTN2} onClick={waterShownYesterday}>表示中を{t("昨日")}水やりしたことにする（{shownNotYesterday.length}{t("件")}）</button>}
        {(query || status !== "all" || effPlaceFilter) && shown.length > 0 && <button className={BTN2} onClick={snoozeShown}>表示中の{t("次回")}を1日先送り（{shown.length}{t("件")}）</button>}
        {(query || status !== "all" || effPlaceFilter) && shown.length > 0 && <button className={BTN2} onClick={snoozeShownWeek}>表示中の{t("次回")}を7日先送り（{shown.length}{t("件")}）</button>}
        {(query || status !== "all" || effPlaceFilter) && shownNextNotToday.length > 0 && <button className={BTN2} onClick={alignShownNextToday}>表示中の{t("次回")}を今日にする（{shownNextNotToday.length}{t("件")}）</button>}
        {(query || status !== "all" || effPlaceFilter) && shownNextNotTomorrow.length > 0 && <button className={BTN2} onClick={alignShownNextTomorrow}>表示中の{t("次回")}を{t("明日")}にする（{shownNextNotTomorrow.length}{t("件")}）</button>}
        {(query || status !== "all" || effPlaceFilter) && shownUnfertilized.length > 0 && <button className={BTN} onClick={fertilizeShown}>表示中を全部{t("肥料した")}ことにする（{shownUnfertilized.length}{t("件")}）</button>}
        {(query || status !== "all" || effPlaceFilter) && shownUnfertilizedYesterday.length > 0 && <button className={BTN2} onClick={fertilizeShownYesterday}>表示中を{t("昨日")}全部{t("肥料した")}ことにする（{shownUnfertilizedYesterday.length}{t("件")}）</button>}
        {(query || status !== "all" || effPlaceFilter) && shownWaterFert.length > 0 && <button className={BTN} onClick={waterAndFertilizeShown}>表示中を全部{<I18nText jp={"水やりした"} />}＋{t("肥料した")}ことにする（{shownWaterFert.length}{t("件")}）</button>}
        {(query || status !== "all" || effPlaceFilter) && shownWaterFertYesterday.length > 0 && <button className={BTN2} onClick={waterAndFertilizeShownYesterday}>表示中を{t("昨日")}全部{<I18nText jp={"水やりした"} />}＋{t("肥料した")}ことにする（{shownWaterFertYesterday.length}{t("件")}）</button>}
        {(query || status !== "all" || effPlaceFilter) && shownFertilized.length > 0 && <button className={BTN2} onClick={clearShownFert}>表示中の{t("肥料")}記録を消す（{shownFertilized.length}{t("件")}）</button>}
        {(query || status !== "all" || effPlaceFilter) && shownMemoList.length > 0 && <button className={BTN2} onClick={clearShownMemo}>表示中の{t("メモ")}を消す（{shownMemoList.length}{t("件")}）</button>}
        {(query || status !== "all" || effPlaceFilter) && shown.length > 0 && (
          <span className="flex items-center gap-1">
            <input className={`${IN} w-40`} value={bulkMemo} onChange={(e) => setBulkMemo(e.target.value)} placeholder={t("肥料メモ（任意）")} aria-label={t("メモ")} />
            {shownOtherMemo.length > 0 && <button className={BTN2} onClick={setShownMemo}>表示中をこの{t("メモ")}に変更（{shownOtherMemo.length}{t("件")}）</button>}
          </span>
        )}
        {(query || status !== "all" || effPlaceFilter) && shown.length > 0 && <button className={BTN2} onClick={deleteShownPlants}>表示中をまとめて削除（{shown.length}{t("件")}）</button>}
        {(query || status !== "all" || effPlaceFilter) && shownOtherPlace.length > 0 && (
          <span className="flex items-center gap-1">
            <input className={`${IN} w-32`} value={bulkPlace} onChange={(e) => setBulkPlace(e.target.value)} placeholder={t("置き場所（任意）")} aria-label={t("置き場所")} list="plantcare-bulk-places" />
            <datalist id="plantcare-bulk-places">{places.map((p) => <option key={p} value={p} />)}</datalist>
            <button className={BTN2} onClick={changeShownPlace}>表示中をこの{t("置き場所")}に変更（{shownOtherPlace.length}{t("件")}）</button>
          </span>
        )}
        {(query || status !== "all" || effPlaceFilter) && shownOtherInterval.length > 0 && (
          <span className="flex items-center gap-1">
            <input className={`${IN} w-20`} type="number" min={1} value={bulkInterval} onChange={(e) => setBulkInterval(e.target.value)} aria-label={t("水やり間隔（日）")} />
            <button className={BTN2} onClick={changeShownInterval}>表示中をこの{t("水やり間隔（日）")}に変更（{shownOtherInterval.length}{t("件")}）</button>
          </span>
        )}
        {(query || status !== "all" || effPlaceFilter) && shown.length > 0 && <button className={BTN2} onClick={() => adjustShownInterval(1)}>表示中の{t("水やり間隔（日）")}を1日延ばす（{shown.length}{t("件")}）</button>}
        {(query || status !== "all" || effPlaceFilter) && shownShrinkable.length > 0 && <button className={BTN2} onClick={() => adjustShownInterval(-1)}>表示中の{t("水やり間隔（日）")}を1日縮める（{shownShrinkable.length}{t("件")}）</button>}
        {(query || status !== "all" || effPlaceFilter) && <button className={BTN2} onClick={() => { setQuery(""); setStatus("all"); setPlaceFilter(""); }}>{t("検索をクリア")}</button>}
      </div>
      {fertUndo && items.some((x) => x.id === fertUndo.id) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-emerald-500/15 px-3 py-2 text-sm text-emerald-200">
          <span className="flex-1">{items.find((x) => x.id === fertUndo.id)?.name}：{t("肥料")} {fertUndo.date}</span>
          <button className={BTN2} onClick={undoFertilize}>{t("元に戻す")}</button>
        </div>
      )}
      {plantDeleteUndo && plantDeleteUndo.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-rose-500/15 px-3 py-2 text-sm text-rose-200">
          <span className="flex-1">{plantDeleteUndo.length}{t("件")}：{plantDeleteUndo.map((i) => i.name).join("、")}</span>
          <button className={BTN2} onClick={undoDeleteShownPlants}>{t("元に戻す")}</button>
        </div>
      )}
      {fertBulkUndo && fertBulkUndo.entries.some((e) => items.some((x) => x.id === e.id)) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-emerald-500/15 px-3 py-2 text-sm text-emerald-200">
          <span className="flex-1">{t("肥料")} {fertBulkUndo.date}（{fertBulkUndo.entries.length}{t("件")}）</span>
          <button className={BTN2} onClick={undoFertilizeShown}>{t("元に戻す")}</button>
        </div>
      )}
      {fertClearUndo && fertClearUndo.entries.some((e) => items.some((x) => x.id === e.id)) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-emerald-500/15 px-3 py-2 text-sm text-emerald-200">
          <span className="flex-1">{t("肥料")}記録を消しました（{fertClearUndo.entries.length}{t("件")}）：{fertClearUndo.entries.map((e) => items.find((x) => x.id === e.id)?.name).filter(Boolean).join("、")}</span>
          <button className={BTN2} onClick={undoClearShownFert}>{t("元に戻す")}</button>
        </div>
      )}
      {memoClearUndo && memoClearUndo.entries.some((e) => items.some((x) => x.id === e.id)) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-emerald-500/15 px-3 py-2 text-sm text-emerald-200">
          <span className="flex-1">{t("メモ")}を消しました（{memoClearUndo.entries.length}{t("件")}）：{memoClearUndo.entries.map((e) => items.find((x) => x.id === e.id)?.name).filter(Boolean).join("、")}</span>
          <button className={BTN2} onClick={undoClearShownMemo}>{t("元に戻す")}</button>
        </div>
      )}
      {memoSetUndo && memoSetUndo.entries.some((e) => items.some((x) => x.id === e.id)) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-emerald-500/15 px-3 py-2 text-sm text-emerald-200">
          <span className="flex-1">{t("メモ")}を変更しました（{memoSetUndo.entries.length}{t("件")}）：{memoSetUndo.entries.map((e) => items.find((x) => x.id === e.id)?.name).filter(Boolean).join("、")}</span>
          <button className={BTN2} onClick={undoSetShownMemo}>{t("元に戻す")}</button>
        </div>
      )}
      {placeSetUndo && placeSetUndo.entries.some((e) => items.some((x) => x.id === e.id)) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-emerald-500/15 px-3 py-2 text-sm text-emerald-200">
          <span className="flex-1">{t("置き場所")}を変更しました（{placeSetUndo.entries.length}{t("件")}）：{placeSetUndo.entries.map((e) => items.find((x) => x.id === e.id)?.name).filter(Boolean).join("、")}</span>
          <button className={BTN2} onClick={undoChangeShownPlace}>{t("元に戻す")}</button>
        </div>
      )}
      <div className="flex flex-col gap-1">
        {shown.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{items.length === 0 ? t("まだ植物が登録されていません。") : t("条件に合う植物がありません")}</p>}
        {shown.map((i) => {
          const d = daysUntil(i.next);
          const badge = d === null ? "" : d < 0 ? `${-d}日過ぎ（期限超過）` : d === 0 ? "今日が水やり日" : `あと${d}日`;
          const cls = d !== null && d < 0 ? "text-red-300" : d === 0 ? "text-amber-300" : "text-slate-500 dark:text-slate-400";
          // 水やり周期の経過割合バー（前回水やりからの経過日数÷間隔）。次回日までの「あと何日」だけでは周期のどの辺にいるか分からなかったため、行ごとに進捗として見える化する。期限超過は100%で頭打ちにし色で区別する
          const elapsedDays = Math.max(0, -(daysUntil(i.lastWatered) ?? 0));
          const cyclePct = Math.min(100, Math.round((elapsedDays / Math.max(1, i.intervalDays)) * 100));
          const barCls = d !== null && d < 0 ? "bg-red-400" : d === 0 ? "bg-amber-400" : "bg-emerald-500";
          return (
            <div key={i.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
              <div className="flex w-full items-center gap-2" aria-label={`水やり周期 ${cyclePct}%`}>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-300/60 dark:bg-slate-700">
                  <div className={`h-full rounded-full ${barCls}`} style={{ width: `${cyclePct}%` }} />
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400">{elapsedDays}{t("日")} / {i.intervalDays}{t("日")}（{cyclePct}%）</span>
              </div>
              <span className="flex-1">{i.name}
                <span className="block text-xs text-slate-500 dark:text-slate-400">{i.intervalDays}日ごと／前回 {i.lastWatered}{i.place ? `／${i.place}` : ""}{i.memo ? `／${i.memo}` : ""}{i.lastFert ? `／${t("肥料")} ${i.lastFert}` : ""}{(histCountByName.get(i.name) ?? 0) > 0 ? `／${t("水やりの履歴")} ${histCountByName.get(i.name)}${t("件")}` : ""}</span>
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("次回")} {i.next}</span>
              <span className={`text-xs font-semibold ${cls}`}>{badge}</span>
              <button className={BTN} onClick={() => water(i)}>{<I18nText jp={"水やりした"} />}</button>
              <button className={BTN2} onClick={() => waterYesterday(i)}>{t("昨日")} {<I18nText jp={"水やりした"} />}</button>
              <button className={BTN2} onClick={() => snooze(i)}>{t("次回")}を1日先送り</button>
              <button className={BTN2} onClick={() => snoozeWeek(i)}>{t("次回")}を7日先送り</button>
              <button className={BTN2} onClick={() => alignNextToday(i)}>{t("次回")}を今日にする</button>
              <button className={BTN2} onClick={() => alignNextTomorrow(i)}>{t("次回")}を{t("明日")}にする</button>
              <button className={BTN2} onClick={() => setItems((p) => p.map((x) => x.id === i.id ? { ...x, intervalDays: x.intervalDays + 1 } : x))}>{t("水やり間隔（日）")}を1日延ばす</button>
              <button className={BTN2} disabled={i.intervalDays <= 1} onClick={() => setItems((p) => p.map((x) => x.id === i.id ? { ...x, intervalDays: Math.max(1, x.intervalDays - 1) } : x))}>{t("水やり間隔（日）")}を1日縮める</button>
              <button className={BTN2} onClick={() => fertilize(i)}>{t("肥料した")}</button>
              <button className={BTN2} onClick={() => waterAndFertilize(i)}>{<I18nText jp={"水やりした"} />}＋{t("肥料した")}</button>
              <button className={BTN2} onClick={() => waterAndFertilizeYesterday(i)}>{t("昨日")} {<I18nText jp={"水やりした"} />}＋{t("肥料した")}</button>
              <button className={BTN2} onClick={() => fertilizeYesterday(i)}>{t("昨日")} {t("肥料した")}</button>
              {i.lastFert && <button className={BTN2} onClick={() => { setItems((p) => p.map((x) => x.id === i.id ? { ...x, lastFert: undefined } : x)); if (fertUndo?.id === i.id) setFertUndo(null); }}>{t("肥料")}記録を消す</button>}
              <button className={BTN2} onClick={() => startEdit(i)}>{t("編集")}</button>
              <button className={BTN2} onClick={() => setItems((p) => [...p, { ...i, id: Date.now() }])}>{t("複製")}</button>
              {/* 1株だけのコピー（サブスク行には単体コピーがあるが植物行には無く、一覧コピー＝全件か表示中コピーしかなかったため、世話をお願いしたい1株だけを連絡文へ渡せなかった） */}
              <CopyBtn text={`${i.name} ${i.intervalDays}${t("日ごと")} ${t("前回の水やり日")} ${i.lastWatered} ${t("次回")} ${i.next}${i.place ? ` ${i.place}` : ""}${i.memo ? ` ${i.memo}` : ""}${i.lastFert ? ` ${t("肥料")} ${i.lastFert}` : ""}`} />
              <button className="text-rose-400" aria-label={`${i.name}を削除`} onClick={() => { const { next: _next, ...rest } = i; setPlantDeleteUndo([rest]); setItems((p) => p.filter((x) => x.id !== i.id)); if (editId === i.id) setEditId(null); }}><LucideGlyph name="x" size={13} /></button>
            </div>
          );
        })}
      </div>
      {(history.length > 0 || (histDeleteUndo !== null && histDeleteUndo.entries.length > 0)) && (
        <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
          <div className="flex flex-wrap items-center gap-2">
            <div className={`${SECT} flex-1`}>{t("水やりの履歴")}（{history.length}{t("件")}）</div>
            {histPlants.length > 1 && (
              <select className={SEL} value={effHistPlant} onChange={(e) => setHistPlant(e.target.value)} aria-label={t("植物名")}>
                <option value="">{t("植物名")}：{t("すべて")}</option>
                {histPlants.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            )}
            {histThisMonthCount > 0 && <button className={histThisMonth ? BTN : BTN2} aria-pressed={histThisMonth} onClick={() => setHistThisMonth(!histThisMonth)}>{t("今月のみ")}（{histThisMonthCount}{t("件")}）</button>}
            {histLastMonthCount > 0 && <button className={histLastMonth ? BTN : BTN2} aria-pressed={histLastMonth} onClick={() => setHistLastMonth(!histLastMonth)}>{t("先月のみ")}（{histLastMonthCount}{t("件")}）</button>}
            {histWeekCount > 0 && <button className={histWeek ? BTN : BTN2} aria-pressed={histWeek} onClick={() => setHistWeek(!histWeek)}>{t("直近7日のみ")}（{histWeekCount}{t("件")}）</button>}
            {histLast30Count > 0 && <button className={histLast30 ? BTN : BTN2} aria-pressed={histLast30} onClick={() => setHistLast30(!histLast30)}>直近30日のみ（{histLast30Count}{t("件")}）</button>}
            {histTodayCount > 0 && <button className={histToday ? BTN : BTN2} aria-pressed={histToday} onClick={() => setHistToday(!histToday)}>{t("今日のみ")}（{histTodayCount}{t("件")}）</button>}
            {histYesterdayCount > 0 && <button className={histYesterday ? BTN : BTN2} aria-pressed={histYesterday} onClick={() => setHistYesterday(!histYesterday)}>{t("昨日")}のみ（{histYesterdayCount}{t("件")}）</button>}
            {(effHistPlant || histThisMonth || histLastMonth || histWeek || histLast30 || histToday || histYesterday) && <span className="text-sm text-slate-500 dark:text-slate-400">{histEntries.length}{t("件")}</span>}
            {/* 水やり履歴の絞り込みをまとめて解除する（植物別・今月・先月・直近7日・直近30日・今日・昨日の7条件は個別トグルしかなく、複数を重ねたあと全件へ戻すのに1つずつ押す必要があった。植物一覧側の「検索をクリア」に相当する一括解除を履歴側にも用意する） */}
            {(effHistPlant || histThisMonth || histLastMonth || histWeek || histLast30 || histToday || histYesterday) && <button className={BTN2} onClick={() => { setHistPlant(""); setHistThisMonth(false); setHistLastMonth(false); setHistWeek(false); setHistLast30(false); setHistToday(false); setHistYesterday(false); }}>{t("検索をクリア")}</button>}
            <CopyBtn text={histEntries.map((e) => `${e.h.name} ${e.h.date}`).join("\n")} />
            {/* 水やり履歴のテキストファイル保存（履歴にはコピーとCSV保存はあるが、絞り込み中の履歴をそのままメモや連絡へ渡せる .txt 保存が無かった。histEntries を使うため植物別・期間の絞り込みも反映される） */}
            <button className={BTN2} onClick={() => saveTextFile("plantcare-history.txt", histEntries.map((e) => `${e.h.name} ${e.h.date}`).join("\n"))}>{t("ファイル保存")}</button>
            <button className={BTN2} onClick={() => saveTextFile("plantcare-history.csv", toCsv([[t("植物名"), "日付"], ...histEntries.map((e) => [e.h.name, e.h.date])]), "text/csv")}>{t("CSV保存")}</button>
            {(effHistPlant || histThisMonth || histLastMonth || histWeek || histLast30 || histToday || histYesterday) && histEntries.length > 0 && <button className={BTN2} onClick={() => { setHistDeleteUndo({ entries: histEntries.map((e) => ({ h: e.h, ix: e.ix })) }); const drop = new Set(histEntries.map((e) => e.ix)); setHistory((p) => p.filter((_, j) => !drop.has(j))); }}>表示中の履歴を消す（{histEntries.length}{t("件")}）</button>}
            <button className={BTN2} onClick={() => { setHistDeleteUndo({ entries: history.map((h, ix) => ({ h, ix })) }); setHistory([]); }}>履歴を消す</button>
          </div>
          {histDeleteUndo && histDeleteUndo.entries.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-2xl bg-rose-500/15 px-3 py-2 text-sm text-rose-200">
              <span className="flex-1">{t("水やりの履歴")}を消しました（{histDeleteUndo.entries.length}{t("件")}）：{histDeleteUndo.entries.map((e) => e.h.name).join("、")}</span>
              <button className={BTN2} onClick={undoDeleteHistory}>{t("元に戻す")}</button>
            </div>
          )}
          <div className="mt-1 flex flex-col gap-1">
            {histEntries.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う植物がありません")}</p>}
            {histEntries.slice(0, historyAll ? histEntries.length : 10).map(({ h, ix }) => (
              <div key={ix} className="flex items-center gap-2 text-sm">
                {/* 履歴の行の植物名を押すと、その植物の履歴だけに絞り込む（上の植物別セレクトと同じ絞り込みを、履歴を見ながらその場で切り替えるための近道。もう一度押すと解除） */}
                <button className={`flex-1 text-left ${effHistPlant === h.name ? "font-semibold text-emerald-300" : "hover:underline"}`} aria-pressed={effHistPlant === h.name} onClick={() => setHistPlant(effHistPlant === h.name ? "" : h.name)}>{h.name}</button>
                <span className="text-xs text-slate-500 dark:text-slate-400">{h.date}</span>
                {h.prev && items.some((x) => x.id === h.id) && <button className={BTN2} onClick={() => undoWater(h, ix)}>{t("元に戻す")}</button>}
                {/* 履歴1件だけの削除も一括削除と同じ取り消しの仕組みに載せる（従来この✕だけが取り消し不可で、誤タップで1件消すと戻せなかった。元の位置へ戻すため元のインデックスを保持する） */}
                <button className="text-rose-400" aria-label={`${h.name}の履歴を削除`} onClick={() => { setHistDeleteUndo({ entries: [{ h, ix }] }); setHistory((p) => p.filter((_, j) => j !== ix)); }}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
          {histEntries.length > 10 && (
            <button className={BTN2} onClick={() => setHistoryAll(!historyAll)}>{historyAll ? "表示を減らす" : `${t("すべて")}表示（${histEntries.length}${t("件")}）`}</button>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- サブスク管理 ---------------- */
export interface SubscItem { id: number; name: string; price: number; yearly: boolean; nextRenewal: string; category: string; cancelled?: boolean; trial?: boolean }
const SUBSC_CATEGORIES = ["動画", "音楽", "ソフトウェア", "ゲーム", "ニュース・本", "クラウド", "その他"];
export function SubscApp() {
  const [items, setItems] = useLocal<SubscItem[]>("webos.subsc.items", []);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("1000");
  const [yearly, setYearly] = useState(false);
  const [nextRenewal, setNextRenewal] = useState(todayStr());
  const [category, setCategory] = useState(SUBSC_CATEGORIES[0]);
  const [trial, setTrial] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [sort, setSort] = useState<"renewal" | "renewalDesc" | "price" | "priceAsc" | "name" | "category">("renewal");
  const [showCancelled, setShowCancelled] = useState(false);
  const [cancelledOnly, setCancelledOnly] = useState(false);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [trialOnly, setTrialOnly] = useState(false);
  const [soonOnly, setSoonOnly] = useState(false);
  const [yearlyOnly, setYearlyOnly] = useState(false);
  const [monthlyOnly, setMonthlyOnly] = useState(false);
  const [due30Only, setDue30Only] = useState(false);
  const [todayOnly, setTodayOnly] = useState(false);
  const [tomorrowOnly, setTomorrowOnly] = useState(false);
  const [thisMonthOnly, setThisMonthOnly] = useState(false);
  const [nextMonthOnly, setNextMonthOnly] = useState(false);
  const [noDateOnly, setNoDateOnly] = useState(false);
  const [highPriceOnly, setHighPriceOnly] = useState(false);
  const [freeOnly, setFreeOnly] = useState(false);
  const [cancelledDeleteUndo, setCancelledDeleteUndo] = useState<SubscItem[] | null>(null);
  // 表示中の次回更新日をまとめて未設定に戻した際の取り消し用（未設定に戻す操作自体は第74ラウンドで実装済みだが、戻した日付は従来取り消し不可で失われていた。クリア前の各更新日を保持して戻せるようにする）
  const [renewalClearUndo, setRenewalClearUndo] = useState<{ entries: { id: number; prev: string }[] } | null>(null);
  // 個別行の削除も誤操作に備えて取り消せるようにする（一括削除の取り消しとは別。行の✕は従来取り消し不可だった）
  const [subscDeleteUndo, setSubscDeleteUndo] = useState<SubscItem | null>(null);
  const undoDeleteSubsc = () => {
    if (!subscDeleteUndo) return;
    setItems((p) => (p.some((x) => x.id === subscDeleteUndo.id) ? p : [...p, subscDeleteUndo]));
    setSubscDeleteUndo(null);
  };
  const [bulkCat, setBulkCat] = useState(SUBSC_CATEGORIES[0]);
  const [bulkPrice, setBulkPrice] = useState("1000");
  const monthlyOf = (i: SubscItem) => (i.yearly ? i.price / 12 : i.price);
  const active = items.filter((i) => !i.cancelled);
  const cancelledItems = items.filter((i) => i.cancelled);
  const cancelledMonthly = cancelledItems.reduce((s, i) => s + monthlyOf(i), 0);
  const monthlyTotal = active.reduce((s, i) => s + monthlyOf(i), 0);
  const sorted = [...items].sort((a, b) =>
    sort === "price" ? monthlyOf(b) - monthlyOf(a) : sort === "priceAsc" ? monthlyOf(a) - monthlyOf(b) : sort === "name" ? a.name.localeCompare(b.name) : sort === "category" ? (a.category.localeCompare(b.category, "ja") || ((a.nextRenewal || "9999") < (b.nextRenewal || "9999") ? -1 : 1)) : sort === "renewalDesc" ? ((a.nextRenewal || "9999") > (b.nextRenewal || "9999") ? -1 : 1) : (a.nextRenewal || "9999") < (b.nextRenewal || "9999") ? -1 : 1);
  const soonCount = active.filter((i) => { const d = daysUntil(i.nextRenewal); return d !== null && d <= 7; }).length;
  // 今後30日以内に実際に支払う額（年額は月換算でなく請求額そのもの）
  const due30 = active.filter((i) => { const d = daysUntil(i.nextRenewal); return d !== null && d >= 0 && d <= 30; });
  const due30Total = due30.reduce((s, i) => s + i.price, 0);
  const mostExpensive = active.length ? active.reduce((b, i) => (monthlyOf(i) > monthlyOf(b) ? i : b)) : null;
  const catTotals = SUBSC_CATEGORIES.map((c) => ({ c, total: active.filter((i) => i.category === c).reduce((s, i) => s + monthlyOf(i), 0), n: active.filter((i) => i.category === c).length })).filter((x) => x.n > 0);
  // 課金周期別の月換算内訳（カテゴリ別集計とは別。年額契約にどれだけ寄っているかで見直し方針が変わるため）
  const yearlyBillingMonthly = active.filter((i) => i.yearly).reduce((s, i) => s + monthlyOf(i), 0);
  const monthlyBillingMonthly = active.filter((i) => !i.yearly).reduce((s, i) => s + monthlyOf(i), 0);
  const noDateCount = items.filter((i) => !i.nextRenewal).length;
  const todayRenewalCount = active.filter((i) => daysUntil(i.nextRenewal) === 0).length;
  // 明日更新が来るもの（今日更新とは別に、明日の支払いを前日に把握するため）
  const tomorrowRenewalCount = active.filter((i) => daysUntil(i.nextRenewal) === 1).length;
  const tomorrowStr = addDays(todayStr(), 1);
  const thisMonthPrefix = todayStr().slice(0, 7);
  const thisMonthRenewalCount = active.filter((i) => i.nextRenewal.startsWith(thisMonthPrefix)).length;
  // 来月に更新が来るもの（今月分とは別に、来月の支払い予定を先に把握するため）
  const nextMonthPrefix = (() => { const d = new Date(todayStr() + "T00:00:00"); d.setMonth(d.getMonth() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; })();
  const nextMonthRenewalCount = active.filter((i) => i.nextRenewal.startsWith(nextMonthPrefix)).length;
  // 月換算1,000円以上の契約中サブスク（見直し候補として高額なものだけを抜き出す。金額順ソートとは別）
  const highPriceCount = active.filter((i) => monthlyOf(i) >= 1000).length;
  // 金額0円の契約中サブスク（無料プラン。無料期間中フラグとは別に、恒常的に無料のものだけを抜き出す）
  const freeCount = active.filter((i) => i.price === 0).length;
  // 同名のサービスを二重登録すると月額合計が二重に膨らむため、植物ケア・席替えと同じく重複を警告する
  const dupSubscNames = [...new Set(items.filter((i, ix) => items.findIndex((x) => x.name === i.name) !== ix).map((i) => i.name))];
  const shown = sorted.filter((i) => (showCancelled || cancelledOnly || !i.cancelled) && (!cancelledOnly || i.cancelled) && (!catFilter || i.category === catFilter) && (!query || i.name.includes(query) || i.category.includes(query)) && (!overdueOnly || (!i.cancelled && (daysUntil(i.nextRenewal) ?? 0) < 0)) && (!trialOnly || !!i.trial) && (!soonOnly || (!i.cancelled && (daysUntil(i.nextRenewal) ?? 999) <= 7)) && (!yearlyOnly || i.yearly) && (!monthlyOnly || !i.yearly) && (!due30Only || (!i.cancelled && (daysUntil(i.nextRenewal) ?? -1) >= 0 && (daysUntil(i.nextRenewal) ?? 999) <= 30)) && (!todayOnly || (!i.cancelled && daysUntil(i.nextRenewal) === 0)) && (!tomorrowOnly || (!i.cancelled && daysUntil(i.nextRenewal) === 1)) && (!thisMonthOnly || (!i.cancelled && i.nextRenewal.startsWith(thisMonthPrefix))) && (!nextMonthOnly || (!i.cancelled && i.nextRenewal.startsWith(nextMonthPrefix))) && (!noDateOnly || !i.nextRenewal) && (!highPriceOnly || (!i.cancelled && monthlyOf(i) >= 1000)) && (!freeOnly || (!i.cancelled && i.price === 0)));
  const filtering = query !== "" || catFilter !== "" || overdueOnly || trialOnly || soonOnly || yearlyOnly || monthlyOnly || due30Only || todayOnly || tomorrowOnly || thisMonthOnly || nextMonthOnly || noDateOnly || cancelledOnly || highPriceOnly || freeOnly;
  const shownMonthly = shown.filter((i) => !i.cancelled).reduce((s, i) => s + monthlyOf(i), 0);
  const rolledDate = (i: SubscItem): string => {
    if (!i.nextRenewal) return i.nextRenewal;
    const d = new Date(i.nextRenewal + "T00:00:00");
    if (Number.isNaN(d.getTime())) return i.nextRenewal;
    // 1周期は必ず進め、更新日が過去のままなら今日以降になるまで進める
    const todayMs = new Date(todayStr() + "T00:00:00").getTime();
    let guard = 0;
    do {
      if (i.yearly) d.setFullYear(d.getFullYear() + 1); else d.setMonth(d.getMonth() + 1);
      guard++;
    } while (d.getTime() < todayMs && guard < 240);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const rollForward = (i: SubscItem) => {
    if (!i.nextRenewal) return;
    const ns = rolledDate(i);
    if (ns === i.nextRenewal) return;
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, nextRenewal: ns } : x));
  };
  // 次回更新日を1周期だけ前に戻した日付（月額は1か月・年額は1年戻す）
  const rolledBackDate = (i: SubscItem): string => {
    if (!i.nextRenewal) return i.nextRenewal;
    const d = new Date(i.nextRenewal + "T00:00:00");
    if (Number.isNaN(d.getTime())) return i.nextRenewal;
    if (i.yearly) d.setFullYear(d.getFullYear() - 1); else d.setMonth(d.getMonth() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  // 次回更新日を1周期だけ前に戻す（「次回へ進める」を押し間違えたときの取り戻し用。先送り＝日数を足す操作とは別で、月額は1か月・年額は1年戻す）
  const rollBackward = (i: SubscItem) => {
    if (!i.nextRenewal) return;
    const ns = rolledBackDate(i);
    if (ns === i.nextRenewal) return;
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, nextRenewal: ns } : x));
  };
  // 次回更新日を1周期ではなく1日だけ後ろへずらす（更新日が週末や都合の悪い日に当たるとき用。次回へ進めるとは別）
  const postponeRenewal = (i: SubscItem) => {
    if (!i.nextRenewal) return;
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, nextRenewal: addDays(x.nextRenewal, 1) } : x));
  };
  // 次回更新日を1周期ではなく7日だけ後ろへずらす（1日先送りとは別。個別行から1週間単位で寄せたいとき用。表示中一括の7日ずらしとは別）
  const postponeRenewalWeek = (i: SubscItem) => {
    if (!i.nextRenewal) return;
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, nextRenewal: addDays(x.nextRenewal, 7) } : x));
  };
  // 次回更新日を1周期ではなく30日だけ後ろへずらす（1日・7日先送りとは別。月額契約の更新を約1か月先へ寄せたいとき用。個別行からのみ操作する）
  const postponeRenewal30 = (i: SubscItem) => {
    if (!i.nextRenewal) return;
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, nextRenewal: addDays(x.nextRenewal, 30) } : x));
  };
  // 次回更新日を1日だけ前へ倒す（先送り系＝1日・7日・30日後ろへずらす操作はあるが、更新日が1日早まったときに寄せる手段は1周期戻すしかなく、月額・年額の周期単位でしか動かせなかった。固定日へ合わせる今日・明日設定とは別で、今の日付から相対的に1日早める）
  const pullRenewalForward = (i: SubscItem) => {
    if (!i.nextRenewal) return;
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, nextRenewal: addDays(x.nextRenewal, -1) } : x));
  };
  // 指定日が属する月の末日（月末締めのサービスに合わせて更新日を月末へ揃えるため。日数の先送りとは別）
  const monthEndDate = (dateStr: string): string => {
    const d = new Date(dateStr + "T00:00:00");
    if (Number.isNaN(d.getTime())) return dateStr;
    const e = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return `${e.getFullYear()}-${String(e.getMonth() + 1).padStart(2, "0")}-${String(e.getDate()).padStart(2, "0")}`;
  };
  // 次回更新日をその月の末日にする（未設定の場合は今月の末日を設定する。月末払いのサービスの登録・修正を日付ピッカーで末日を探さずに済ませる）
  const setRenewalMonthEnd = (i: SubscItem) => {
    const ns = monthEndDate(i.nextRenewal || todayStr());
    if (ns === i.nextRenewal) return;
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, nextRenewal: ns } : x));
  };
  // 次回更新日を明日に設定する（行側には未設定時の「今日に設定」と月末・先送りはあるが、既に日付が入っているものを明日へ寄せる手段は無かった。更新が明日に前倒し・変更されたときに日付ピッカーで探さずに済ませる。先送り＝今の日付へ日数を足す操作とは別で、明日という固定日へ合わせる）
  const setRenewalTomorrow = (i: SubscItem) => {
    if (i.nextRenewal === tomorrowStr) return;
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, nextRenewal: tomorrowStr } : x));
  };
  // 次回更新日を今日に設定する（行側の「今日に設定」は未設定のものにしか出ず、既に日付が入っているものを今日へ寄せる手段は明日設定・月末・先送りしかなかった。更新が今日へ前倒し・変更されたときに日付ピッカーで探さずに済ませる。先送り＝今の日付へ日数を足す操作とは別で、今日という固定日へ合わせる）
  const setRenewalToday = (i: SubscItem) => {
    if (!i.nextRenewal || i.nextRenewal === todayStr()) return;
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, nextRenewal: todayStr() } : x));
  };
  // 絞り込みで表示中の契約中サブスクだけをまとめて解約済みにする（1件ずつの切り替えとは別の一括操作）
  const shownActive = shown.filter((i) => !i.cancelled);
  const cancelShown = () => {
    const ids = new Set(shownActive.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, cancelled: true } : x)));
  };
  // 絞り込みで表示中の解約済みサブスクだけをまとめて契約中に戻す（一括解約の逆操作。解約済みのみ表示のときに効く）
  const shownCancelled = shown.filter((i) => i.cancelled);
  const restoreShown = () => {
    const ids = new Set(shownCancelled.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, cancelled: false } : x)));
  };
  // 絞り込みで表示中の解約済みサブスクだけをまとめて削除する（解約済みの整理用。誤操作に備え削除分を保持して元に戻せるようにする）
  const deleteShownCancelled = () => {
    const ids = new Set(shownCancelled.map((i) => i.id));
    if (ids.size === 0) return;
    setCancelledDeleteUndo(shownCancelled);
    setItems((p) => p.filter((x) => !ids.has(x.id)));
  };
  const undoDeleteShownCancelled = () => {
    if (!cancelledDeleteUndo) return;
    setItems((p) => [...p, ...cancelledDeleteUndo.filter((d) => !p.some((x) => x.id === d.id))]);
    setCancelledDeleteUndo(null);
  };
  // 絞り込みで表示中のうち無料期間中でないものだけをまとめて無料期間中にする（上の終了操作の逆。試用が始まったサービスを1件ずつ編集せずに切り替える）
  const shownNonTrial = shown.filter((i) => !i.trial);
  const startTrialShown = () => {
    const ids = new Set(shownNonTrial.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, trial: true } : x)));
  };
  // 絞り込みで表示中の無料期間中のものだけをまとめて無料期間終了にする（試用が終わったサービスを1件ずつ編集せずに切り替える）
  const shownTrial = shown.filter((i) => !!i.trial);
  const endTrialShown = () => {
    const ids = new Set(shownTrial.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, trial: false } : x)));
  };
  // 絞り込みで表示中のサブスクだけをまとめて金額を100円単位で調整する（個別行の±100円の一括版。値上げ・値下げの反映を1件ずつ押さずに済むようにする。下げる場合は0円未満にならない）
  const shownPriced = shown.filter((i) => i.price > 0);
  const adjustShownPrice = (delta: number) => {
    const targets = delta < 0 ? shownPriced : shown;
    const ids = new Set(targets.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, price: Math.max(0, x.price + delta) } : x)));
  };
  // 絞り込みで表示中のサブスクだけをまとめて入力した金額へ揃える（±100円の相対調整とは別。一律料金のサービス群を同じ額へ設定し直すときに1件ずつ編集せずに済むようにする。0円未満にはならない）
  const bulkPriceValue = Math.max(0, parseInt(bulkPrice) || 0);
  const shownOtherPrice = shown.filter((i) => i.price !== bulkPriceValue);
  const setShownPrice = () => {
    const ids = new Set(shownOtherPrice.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, price: bulkPriceValue } : x)));
  };
  // 絞り込みで表示中のサブスクだけをまとめて別カテゴリへ移す（カテゴリ別集計を整えるときに1件ずつ編集せずに済むようにする）
  const shownOtherCat = shown.filter((i) => i.category !== bulkCat);
  const changeShownCategory = () => {
    const ids = new Set(shownOtherCat.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, category: bulkCat } : x)));
  };
  // 絞り込みで表示中のサブスクだけをまとめて年額／月額へ切り替える（金額の数値はそのまま、年額・月額の区分だけを一括で揃える。カテゴリ一括変更とは別）
  const shownMonthlyBilling = shown.filter((i) => !i.yearly);
  const shownYearlyBilling = shown.filter((i) => i.yearly);
  const setShownBilling = (yearly: boolean) => {
    const ids = new Set((yearly ? shownMonthlyBilling : shownYearlyBilling).map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, yearly } : x)));
  };
  // 絞り込みで表示中のうち次回更新日が未設定のものだけをまとめて今日に設定する（未設定のみ絞り込みと組み合わせて使う一括補完）
  const shownNoDate = shown.filter((i) => !i.nextRenewal);
  const fillShownNoDateToday = () => {
    const ids = new Set(shownNoDate.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, nextRenewal: todayStr() } : x)));
  };
  // 絞り込みで表示中のうち次回更新日が未設定のものだけをまとめて明日に設定する（今日設定とは別。更新を明日として先に把握したいとき用）
  const fillShownNoDateTomorrow = () => {
    const ids = new Set(shownNoDate.map((i) => i.id));
    if (ids.size === 0) return;
    const tomorrow = addDays(todayStr(), 1);
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, nextRenewal: tomorrow } : x)));
  };
  // 絞り込みで表示中のうち次回更新日が未設定のものだけをまとめて7日後（来週）に設定する（今日・明日設定とは別。更新まで少し余裕を持たせて仮置きしたいとき用）
  const fillShownNoDateNextWeek = () => {
    const ids = new Set(shownNoDate.map((i) => i.id));
    if (ids.size === 0) return;
    const nextWeek = addDays(todayStr(), 7);
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, nextRenewal: nextWeek } : x)));
  };
  // 絞り込みで表示中のうち次回更新日が未設定のものだけをまとめて30日後に設定する（今日・明日・7日後設定とは別。月額契約の次回更新として約1か月先に仮置きしたいとき用）
  const fillShownNoDateIn30 = () => {
    const ids = new Set(shownNoDate.map((i) => i.id));
    if (ids.size === 0) return;
    const in30 = addDays(todayStr(), 30);
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, nextRenewal: in30 } : x)));
  };
  // 絞り込みで表示中の契約中サブスクだけをまとめて次回更新日へ進める（期限超過の一括前進とは別）
  const shownRollable = shown.filter((i) => !i.cancelled && !!i.nextRenewal);
  const rollShown = () => {
    const ids = new Set(shownRollable.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, nextRenewal: rolledDate(x) } : x)));
  };
  // 絞り込みで表示中の契約中サブスクだけをまとめて次回更新日を1周期戻す（個別行の「1周期戻す」の一括版。「表示中を次回へ進める」を押し間違えたときの取り戻し用）
  const rollShownBackward = () => {
    const ids = new Set(shownRollable.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, nextRenewal: rolledBackDate(x) } : x)));
  };
  // 絞り込みで表示中の契約中サブスクだけをまとめて次回更新日を1日だけ後ろへずらす（1周期進める一括前進とは別）
  const postponeShown = () => {
    const ids = new Set(shownRollable.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) && x.nextRenewal ? { ...x, nextRenewal: addDays(x.nextRenewal, 1) } : x)));
  };
  // 絞り込みで表示中の契約中サブスクだけをまとめて次回更新日を1日だけ前へ倒す（個別行の「1日前倒し」の一括版。表示中一括には1日・7日・30日の先送りはあるが前倒しは無く、更新日がまとめて1日早まったときに1件ずつ押すしかなかった。1周期戻す一括操作とは別で、今の日付から相対的に1日早める）
  const pullShownForward = () => {
    const ids = new Set(shownRollable.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) && x.nextRenewal ? { ...x, nextRenewal: addDays(x.nextRenewal, -1) } : x)));
  };
  // 絞り込みで表示中の契約中サブスクの次回更新日をまとめて7日後ろへずらす（次回へ進める＝1周期前進とは別。更新日そのものを1週間先へ寄せたいとき用）
  const shiftShownRenewalWeek = () => {
    const ids = new Set(shownRollable.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, nextRenewal: addDays(x.nextRenewal, 7) } : x)));
  };
  // 絞り込みで表示中の契約中サブスクの次回更新日をまとめて30日後ろへずらす（個別行の30日先送りの一括版。1日・7日の一括ずらしとは別で、表示分の更新を約1か月先へ寄せたいとき用）
  const shiftShownRenewal30 = () => {
    const ids = new Set(shownRollable.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, nextRenewal: addDays(x.nextRenewal, 30) } : x)));
  };
  // 絞り込みで表示中の契約中サブスクだけをまとめて次回更新日をその月の末日に揃える（個別行の「次回更新を月末にする」の一括版。1日・7日の先送りや1周期前進とは別で、月末払いのサービスをまとめて整えるとき用。既に末日のものは対象外）
  const shownMonthEndDiff = shownRollable.filter((i) => monthEndDate(i.nextRenewal) !== i.nextRenewal);
  const setShownRenewalMonthEnd = () => {
    const ids = new Set(shownMonthEndDiff.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, nextRenewal: monthEndDate(x.nextRenewal) } : x)));
  };
  // 絞り込みで表示中の契約中サブスクだけをまとめて次回更新日を今日に設定する（個別行の「今日に設定」の一括版。未設定分を今日に設定する一括補完とは別で、既に日付が入っているものを今日へ寄せる。更新が今日へ前倒し・変更されたサービスをまとめて整えるとき用。既に今日のものは対象外）
  const shownRenewalNotToday = shownRollable.filter((i) => i.nextRenewal !== todayStr());
  const setShownRenewalToday = () => {
    const ids = new Set(shownRenewalNotToday.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, nextRenewal: todayStr() } : x)));
  };
  // 絞り込みで表示中の契約中サブスクだけをまとめて次回更新日を明日に設定する（個別行の「明日に設定」の一括版。今日版の一括設定と未設定分を明日に設定する一括補完とは別で、既に日付が入っているものを明日へ寄せる。更新が明日へ前倒し・変更されたサービスをまとめて整えるとき用。既に明日のものは対象外）
  const shownRenewalNotTomorrow = shownRollable.filter((i) => i.nextRenewal !== tomorrowStr);
  const setShownRenewalTomorrow = () => {
    const ids = new Set(shownRenewalNotTomorrow.map((i) => i.id));
    if (ids.size === 0) return;
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, nextRenewal: tomorrowStr } : x)));
  };
  // 絞り込みで表示中の契約中サブスクだけをまとめて次回更新日を未設定に戻す（個別行の「未設定に戻す」の一括版。更新日が未定になったサービスをまとめて整えるとき用。未設定分を今日・明日等に設定する一括補完とは逆の操作）
  const clearShownRenewal = () => {
    const ids = new Set(shownRollable.map((i) => i.id));
    if (ids.size === 0) return;
    setRenewalClearUndo({ entries: shownRollable.map((i) => ({ id: i.id, prev: i.nextRenewal })) });
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, nextRenewal: "" } : x)));
  };
  const undoClearShownRenewal = () => {
    if (!renewalClearUndo) return;
    const prevs = new Map(renewalClearUndo.entries.map((e) => [e.id, e.prev]));
    setItems((p) => p.map((x) => (prevs.has(x.id) ? { ...x, nextRenewal: prevs.get(x.id) as string } : x)));
    setRenewalClearUndo(null);
  };
  const overdueActive = active.filter((i) => { const d = daysUntil(i.nextRenewal); return d !== null && d < 0; });
  // 要対応（期限超過＋7日以内に更新）だけを抜き出したテキスト（植物ケアの要対応コピーと対。一覧コピーは全件のため、近い更新だけをメモや連絡へ渡せなかった。更新日が近い順に並べる）
  const urgentSubs = active.filter((i) => { const d = daysUntil(i.nextRenewal); return d !== null && d <= 7; }).sort((a, b) => (a.nextRenewal < b.nextRenewal ? -1 : a.nextRenewal > b.nextRenewal ? 1 : 0));
  const urgentSubsText = urgentSubs.map((i) => { const d = daysUntil(i.nextRenewal) ?? 0; return `${i.name} ${yen(i.price)}${i.yearly ? "/年" : "/月"} ${i.category} ${t("次回更新")} ${i.nextRenewal}${d < 0 ? `（${t("期限超過")}）` : d === 0 ? `（${t("今日更新")}）` : `（あと${d}日）`}`; }).join("\n");
  // 明日更新のものだけを抜き出したテキスト（要対応コピーは期限超過＋7日以内が混ざり、植物ケアの「明日が水やり日」コピーに相当するものがサブスク側には無かった。明日の支払いだけを前日に連絡・メモへ渡すため）
  const tomorrowSubs = active.filter((i) => daysUntil(i.nextRenewal) === 1).sort((a, b) => a.name.localeCompare(b.name, "ja"));
  const tomorrowSubsText = tomorrowSubs.map((i) => `${i.name} ${yen(i.price)}${i.yearly ? "/年" : "/月"} ${i.category} ${t("次回更新")} ${i.nextRenewal}`).join("\n");
  // 今日更新のものだけを抜き出したテキスト（明日更新コピーはあるが今日分は要対応コピー（期限超過＋7日以内）に混ざってしまい、今日の支払いだけを残高確認や連絡へ渡す手段がなかった。植物ケアの要対応コピーに対する今日分の切り分けに相当する）
  const todaySubs = active.filter((i) => daysUntil(i.nextRenewal) === 0).sort((a, b) => a.name.localeCompare(b.name, "ja"));
  const todaySubsText = todaySubs.map((i) => `${i.name} ${yen(i.price)}${i.yearly ? "/年" : "/月"} ${i.category} ${t("次回更新")} ${i.nextRenewal}`).join("\n");
  const rollAllOverdue = () => {
    setItems((p) => p.map((x) => {
      if (x.cancelled) return x;
      const d = daysUntil(x.nextRenewal);
      return d !== null && d < 0 ? { ...x, nextRenewal: rolledDate(x) } : x;
    }));
  };
  const startEdit = (i: SubscItem) => { setEditId(i.id); setName(i.name); setPrice(String(i.price)); setYearly(i.yearly); setNextRenewal(i.nextRenewal); setCategory(i.category); setTrial(!!i.trial); };
  // 追加・編集フォームの入力を初期値へ戻す（植物ケアには入力クリアがあるがサブスク側には無く、「編集をやめる」は編集解除だけで入力内容が残り、次の追加で前回の金額・更新日・カテゴリが混ざっていた。サービス名・金額・年額区分・次回更新日・カテゴリ・無料期間中と編集状態をまとめてリセットする）
  const formDirty = editId !== null || name !== "" || price !== "1000" || yearly || nextRenewal !== todayStr() || category !== SUBSC_CATEGORIES[0] || trial;
  const clearForm = () => { setEditId(null); setName(""); setPrice("1000"); setYearly(false); setNextRenewal(todayStr()); setCategory(SUBSC_CATEGORIES[0]); setTrial(false); };
  // フォームの年額／月額を切り替えたとき、金額も合わせて換算する（従来は区分だけが変わり金額はそのままだったため、月1,000円のつもりで年額に切り替えると年1,000円として登録されてしまっていた。年額化は×12、月額化は÷12で端数は四捨五入）
  const toggleFormYearly = (v: boolean) => {
    if (v === yearly) return;
    const p = parseInt(price) || 0;
    setPrice(String(v ? p * 12 : Math.round(p / 12)));
    setYearly(v);
  };
  const add = () => {
    if (!name.trim()) return;
    if (editId !== null) {
      setItems((p) => p.map((x) => x.id === editId ? { ...x, name: name.trim(), price: Math.max(0, parseInt(price) || 0), yearly, nextRenewal, category, trial } : x));
      setEditId(null);
    } else {
      setItems((p) => [...p, { id: Date.now(), name: name.trim(), price: Math.max(0, parseInt(price) || 0), yearly, nextRenewal, category, trial }]);
    }
    setName("");
    setTrial(false);
  };
  const allText = active.map((i) => `${i.name} ${yen(i.price)}${i.yearly ? "/年" : "/月"} ${i.category} ${t("次回更新")} ${i.nextRenewal || "未設定"}${i.trial ? ` ${t("無料期間中")}` : ""}`).join("\n");
  const shownText = shown.map((i) => `${i.name} ${yen(i.price)}${i.yearly ? "/年" : "/月"} ${i.category} ${t("次回更新")} ${i.nextRenewal || "未設定"}${i.trial ? ` ${t("無料期間中")}` : ""}${i.cancelled ? ` ${t("解約済み")}` : ""}`).join("\n");
  // 解約済みだけを抜き出したテキスト（一覧コピーは契約中のみ、表示中コピーは絞り込み状態に依存するため、解約したサービスの棚卸しや「解約でいくら浮いたか」の記録をそのまま渡す手段がなかった。並びは現在のソート順に合わせる）
  const cancelledText = sorted.filter((i) => i.cancelled).map((i) => `${i.name} ${yen(i.price)}${i.yearly ? "/年" : "/月"} ${i.category} ${t("次回更新")} ${i.nextRenewal || "未設定"}${i.trial ? ` ${t("無料期間中")}` : ""}`).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="repeat" title={t("サブスク管理")} sub={t("月額合計と更新日の管理")} acc="amber" />
      <p className="text-xs text-slate-500 dark:text-slate-400">{t("契約中のサブスクを登録すると、月額合計と更新日が近い順に一覧できます。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("月額合計")} v={yen(monthlyTotal)} acc="amber" />
        <Kpi k={t("年額換算")} v={yen(monthlyTotal * 12)} acc="amber" />
        <Kpi k={t("一番高いもの")} v={mostExpensive ? `${mostExpensive.name} ${yen(monthlyOf(mostExpensive))}` : "—"} acc="amber" />
      </div>
      {dupSubscNames.length > 0 && <div className="text-sm text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> {t("同じ名前があります")}：{dupSubscNames.join("、")}</div>}
      <div className="flex flex-wrap gap-4 rounded-2xl bg-slate-100 dark:bg-slate-800/60 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
        <span className="text-sm">{active.length}件{soonCount > 0 ? <>／<LucideGlyph name="triangle-alert" size={12} /> 7日以内に更新 {soonCount}件</> : ""}</span>
        {active.length > 0 && <span className="text-sm">{t("年額のみ")}：{t("月額合計")} <span className="font-mono">{yen(yearlyBillingMonthly)}</span>／{t("月額のみ")}：{t("月額合計")} <span className="font-mono">{yen(monthlyBillingMonthly)}</span></span>}
        {cancelledItems.length > 0 && <span className="text-sm">{t("解約済み")} {cancelledItems.length}{t("件")}：{t("月額合計")} <span className="font-mono">{yen(cancelledMonthly)}</span>／{t("年額換算")} <span className="font-mono">{yen(cancelledMonthly * 12)}</span></span>}
        {cancelledItems.length > 0 && <CopyBtn text={cancelledText} label={`${t("解約済み")}をコピー（${cancelledItems.length}${t("件")}）`} />}
        {due30.length > 0 && <span className="text-sm">{t("次回更新")} 30日以内 {due30.length}{t("件")}：<span className="font-mono">{yen(due30Total)}</span></span>}
        {overdueActive.length > 0 && <button className={BTN2} onClick={rollAllOverdue}>{t("次回へ進める")}（{t("期限超過")} {overdueActive.length}{t("件")}）</button>}
        {urgentSubs.length > 0 && <CopyBtn text={urgentSubsText} label={`${t("期限超過")}・7日以内に更新をコピー（${urgentSubs.length}${t("件")}）`} />}
        {tomorrowSubs.length > 0 && <CopyBtn text={tomorrowSubsText} label={`${t("明日")}更新をコピー（${tomorrowSubs.length}${t("件")}）`} />}
        {todaySubs.length > 0 && <CopyBtn text={todaySubsText} label={`${t("今日更新")}をコピー（${todaySubs.length}${t("件")}）`} />}
        {filtering && <span className="text-sm">{t("月額合計")}（表示中 {shown.length}{t("件")}）<span className="ml-1 font-mono">{yen(shownMonthly)}</span></span>}
        {filtering && shownRollable.length > 0 && <button className={BTN2} onClick={rollShown}>表示中を{t("次回へ進める")}（{shownRollable.length}{t("件")}）</button>}
        {filtering && shownRollable.length > 0 && <button className={BTN2} onClick={rollShownBackward}>表示中の{t("次回更新")}を1周期戻す（{shownRollable.length}{t("件")}）</button>}
        {filtering && shownRollable.length > 0 && <button className={BTN2} onClick={postponeShown}>表示中の{t("次回更新")}を1日先送り（{shownRollable.length}{t("件")}）</button>}
        {filtering && shownRollable.length > 0 && <button className={BTN2} onClick={pullShownForward}>表示中の{t("次回更新")}を1日前倒し（{shownRollable.length}{t("件")}）</button>}
        {filtering && shownRollable.length > 0 && <button className={BTN2} onClick={shiftShownRenewalWeek}>表示中の{t("次回更新")}を7日後ろへずらす（{shownRollable.length}{t("件")}）</button>}
        {filtering && shownRollable.length > 0 && <button className={BTN2} onClick={shiftShownRenewal30}>表示中の{t("次回更新")}を30日後ろへずらす（{shownRollable.length}{t("件")}）</button>}
        {filtering && shownMonthEndDiff.length > 0 && <button className={BTN2} onClick={setShownRenewalMonthEnd}>表示中の{t("次回更新")}を月末にする（{shownMonthEndDiff.length}{t("件")}）</button>}
        {filtering && shownRenewalNotToday.length > 0 && <button className={BTN2} onClick={setShownRenewalToday}>表示中の{t("次回更新")}を今日に設定（{shownRenewalNotToday.length}{t("件")}）</button>}
        {filtering && shownRenewalNotTomorrow.length > 0 && <button className={BTN2} onClick={setShownRenewalTomorrow}>表示中の{t("次回更新")}を{t("明日")}に設定（{shownRenewalNotTomorrow.length}{t("件")}）</button>}
        {filtering && shownRollable.length > 0 && <button className={BTN2} onClick={clearShownRenewal}>表示中の{t("次回更新")}をまとめて未設定に戻す（{shownRollable.length}{t("件")}）</button>}
        {filtering && shownNoDate.length > 0 && <button className={BTN2} onClick={fillShownNoDateToday}>表示中の{t("次回更新")}未設定を今日に設定（{shownNoDate.length}{t("件")}）</button>}
        {filtering && shownNoDate.length > 0 && <button className={BTN2} onClick={fillShownNoDateTomorrow}>表示中の{t("次回更新")}未設定を明日に設定（{shownNoDate.length}{t("件")}）</button>}
        {filtering && shownNoDate.length > 0 && <button className={BTN2} onClick={fillShownNoDateNextWeek}>表示中の{t("次回更新")}未設定を7日後に設定（{shownNoDate.length}{t("件")}）</button>}
        {filtering && shownNoDate.length > 0 && <button className={BTN2} onClick={fillShownNoDateIn30}>表示中の{t("次回更新")}未設定を30日後に設定（{shownNoDate.length}{t("件")}）</button>}
        {filtering && shownActive.length > 0 && <button className={BTN2} onClick={cancelShown}>表示中を{t("解約済みにする")}（{shownActive.length}{t("件")}）</button>}
        {filtering && shownCancelled.length > 0 && <button className={BTN2} onClick={restoreShown}>表示中を{t("契約中に戻す")}（{shownCancelled.length}{t("件")}）</button>}
        {filtering && shownCancelled.length > 0 && <button className={BTN2} onClick={deleteShownCancelled}>表示中の{t("解約済み")}をまとめて削除（{shownCancelled.length}{t("件")}）</button>}
        {filtering && shownTrial.length > 0 && <button className={BTN2} onClick={endTrialShown}>表示中の{t("無料期間中")}をまとめて終了（{shownTrial.length}{t("件")}）</button>}
        {filtering && shownNonTrial.length > 0 && <button className={BTN2} onClick={startTrialShown}>表示中を{t("無料期間中")}にする（{shownNonTrial.length}{t("件")}）</button>}
        {filtering && shownOtherCat.length > 0 && (
          <span className="flex items-center gap-1">
            <select className={SEL} value={bulkCat} onChange={(e) => setBulkCat(e.target.value)} aria-label={t("分類")}>
              {SUBSC_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <button className={BTN2} onClick={changeShownCategory}>表示中をこの{t("カテゴリ")}に変更（{shownOtherCat.length}{t("件")}）</button>
          </span>
        )}
        {filtering && shown.length > 0 && (
          <span className="flex items-center gap-1">
            <input className={`${IN} w-24`} type="number" min={0} value={bulkPrice} onChange={(e) => setBulkPrice(e.target.value)} aria-label={t("金額")} />
            {shownOtherPrice.length > 0 && <button className={BTN2} onClick={setShownPrice}>表示中をこの{t("金額")}に変更（{shownOtherPrice.length}{t("件")}）</button>}
          </span>
        )}
        {filtering && shown.length > 0 && <button className={BTN2} onClick={() => adjustShownPrice(100)}>表示中の{t("金額")}を100円上げる（{shown.length}{t("件")}）</button>}
        {filtering && shownPriced.length > 0 && <button className={BTN2} onClick={() => adjustShownPrice(-100)}>表示中の{t("金額")}を100円下げる（{shownPriced.length}{t("件")}）</button>}
        {filtering && shownMonthlyBilling.length > 0 && <button className={BTN2} onClick={() => setShownBilling(true)}>表示中をまとめて{t("年額")}にする（{shownMonthlyBilling.length}{t("件")}）</button>}
        {filtering && shownYearlyBilling.length > 0 && <button className={BTN2} onClick={() => setShownBilling(false)}>表示中をまとめて月額にする（{shownYearlyBilling.length}{t("件")}）</button>}
      </div>
      {cancelledDeleteUndo && cancelledDeleteUndo.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-rose-500/15 px-3 py-2 text-sm text-rose-200">
          <span className="flex-1">{t("解約済み")} {cancelledDeleteUndo.length}{t("件")}：{cancelledDeleteUndo.map((i) => i.name).join("、")}</span>
          <button className={BTN2} onClick={undoDeleteShownCancelled}>{t("元に戻す")}</button>
        </div>
      )}
      {subscDeleteUndo && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-rose-500/15 px-3 py-2 text-sm text-rose-200">
          <span className="flex-1">1{t("件")}：{subscDeleteUndo.name}</span>
          <button className={BTN2} onClick={undoDeleteSubsc}>{t("元に戻す")}</button>
        </div>
      )}
      {renewalClearUndo && renewalClearUndo.entries.some((e) => items.some((x) => x.id === e.id)) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-amber-500/15 px-3 py-2 text-sm text-amber-200">
          <span className="flex-1">{t("次回更新")}を未設定に戻しました（{renewalClearUndo.entries.length}{t("件")}）：{renewalClearUndo.entries.map((e) => items.find((x) => x.id === e.id)?.name).filter(Boolean).join("、")}</span>
          <button className={BTN2} onClick={undoClearShownRenewal}>{t("元に戻す")}</button>
        </div>
      )}
      {catTotals.length > 0 && (
        <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
          <div className={SECT}>{t("カテゴリ別の月額")}</div>
          <div className="mt-1 flex flex-col gap-1">
            {catTotals.map(({ c, total, n }) => (
              <button key={c} aria-pressed={catFilter === c} onClick={() => setCatFilter(catFilter === c ? "" : c)} className={`flex w-full justify-between rounded-lg px-2 py-1 text-left text-sm ${catFilter === c ? "bg-amber-500/20 font-semibold ring-1 ring-amber-400/40" : "hover:bg-slate-200/60 dark:hover:bg-slate-700/50"}`}><span>{t(c)}（{n}）</span><span className="font-mono">{yen(total)}</span></button>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <input className={`${IN} min-w-32 flex-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("サービス名（例：動画配信）")} onKeyDown={(e) => e.key === "Enter" && add()} />
        <input className={`${IN} w-28`} type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} aria-label={t("金額")} />
        <label className="flex items-center gap-1 text-sm">
          <Switch checked={yearly} onChange={toggleFormYearly} />
          {t("年額で入力（月換算する）")}
        </label>
        <label className="flex items-center gap-1 text-sm">
          <Switch checked={trial} onChange={(v) => setTrial(v)} />
          {t("無料期間中")}
        </label>
        <label className={LBL}>{t("次回更新日")}
          <input className={`${IN} w-40`} type="date" value={nextRenewal} onChange={(e) => setNextRenewal(e.target.value)} />
        </label>
        <select className={SEL} value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t("分類")}>
          {SUBSC_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button className={BTN} onClick={add}>{editId !== null ? t("更新") : t("追加")}</button>
        {editId !== null && <button className={BTN2} onClick={() => setEditId(null)}>{t("編集をやめる")}</button>}
        {formDirty && <button className={BTN2} onClick={clearForm}>入力をクリア</button>}
      </div>
      {/* 次回更新日のクイック設定（行側には月末にする・今日に設定があるが、追加・編集フォームでは日付ピッカーで探すしかなかった。押すと日付欄へ入る。追加・編集の両方で効く） */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("次回更新日")}：</span>
        <button className={nextRenewal === todayStr() ? BTN : BTN2} aria-pressed={nextRenewal === todayStr()} onClick={() => setNextRenewal(todayStr())}>{t("今日")}</button>
        <button className={nextRenewal === addDays(todayStr(), 1) ? BTN : BTN2} aria-pressed={nextRenewal === addDays(todayStr(), 1)} onClick={() => setNextRenewal(addDays(todayStr(), 1))}>{t("明日")}</button>
        <button className={nextRenewal === addDays(todayStr(), 7) ? BTN : BTN2} aria-pressed={nextRenewal === addDays(todayStr(), 7)} onClick={() => setNextRenewal(addDays(todayStr(), 7))}>7日後</button>
        <button className={nextRenewal === monthEndDate(todayStr()) ? BTN : BTN2} aria-pressed={nextRenewal === monthEndDate(todayStr())} onClick={() => setNextRenewal(monthEndDate(todayStr()))}>{t("月末")}</button>
        <button className={nextRenewal === addDays(todayStr(), 30) ? BTN : BTN2} aria-pressed={nextRenewal === addDays(todayStr(), 30)} onClick={() => setNextRenewal(addDays(todayStr(), 30))}>30日後</button>
      </div>
      {/* 金額のクイックプリセット（植物ケアの間隔プリセット相当がサブスクの金額入力には無く、よくある月額を毎回手入力していた。押すと金額欄へその額が入る。追加・編集の両方で効く） */}
      <div className="flex flex-wrap gap-2">
        {[0, 500, 1000, 2000].map((p) => (
          <button key={p} className={price === String(p) ? BTN : BTN2} aria-pressed={price === String(p)} onClick={() => setPrice(String(p))}>{yen(p)}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={`${IN} flex-1`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("サービスを検索")} />
        <select className={SEL} value={catFilter} onChange={(e) => setCatFilter(e.target.value)} aria-label={t("カテゴリで絞り込み")}>
          <option value="">{t("全カテゴリ")}</option>
          {SUBSC_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button className={sort === "renewal" ? BTN : BTN2} onClick={() => setSort("renewal")}>{t("更新日順")}</button>
        <button className={sort === "renewalDesc" ? BTN : BTN2} aria-pressed={sort === "renewalDesc"} onClick={() => setSort("renewalDesc")}>{t("更新日順")}（遠い順）</button>
        <button className={sort === "price" ? BTN : BTN2} onClick={() => setSort("price")}>{t("金額順")}</button>
        <button className={sort === "priceAsc" ? BTN : BTN2} aria-pressed={sort === "priceAsc"} onClick={() => setSort("priceAsc")}>{t("金額順")}（安い順）</button>
        <button className={sort === "name" ? BTN : BTN2} onClick={() => setSort("name")}>{t("名前順")}</button>
        <button className={sort === "category" ? BTN : BTN2} aria-pressed={sort === "category"} onClick={() => setSort("category")}>{t("カテゴリ")}順</button>
        <button className={showCancelled ? BTN : BTN2} onClick={() => setShowCancelled(!showCancelled)}>{t("解約済みも表示")}</button>
        {cancelledItems.length > 0 && <button className={cancelledOnly ? BTN : BTN2} aria-pressed={cancelledOnly} onClick={() => setCancelledOnly(!cancelledOnly)}>{t("解約済み")}のみ（{cancelledItems.length}{t("件")}）</button>}
        <button className={overdueOnly ? BTN : BTN2} aria-pressed={overdueOnly} onClick={() => setOverdueOnly(!overdueOnly)}>{t("期限超過")}</button>
        <button className={trialOnly ? BTN : BTN2} aria-pressed={trialOnly} onClick={() => setTrialOnly(!trialOnly)}>{t("無料期間中")}</button>
        <button className={soonOnly ? BTN : BTN2} aria-pressed={soonOnly} onClick={() => setSoonOnly(!soonOnly)}>7日以内に更新</button>
        <button className={yearlyOnly ? BTN : BTN2} aria-pressed={yearlyOnly} onClick={() => { setYearlyOnly(!yearlyOnly); if (!yearlyOnly) setMonthlyOnly(false); }}>{t("年額のみ")}</button>
        <button className={monthlyOnly ? BTN : BTN2} aria-pressed={monthlyOnly} onClick={() => { setMonthlyOnly(!monthlyOnly); if (!monthlyOnly) setYearlyOnly(false); }}>{t("月額のみ")}</button>
        <button className={due30Only ? BTN : BTN2} aria-pressed={due30Only} onClick={() => setDue30Only(!due30Only)}>30日以内に更新（{due30.length}{t("件")}）</button>
        <button className={todayOnly ? BTN : BTN2} aria-pressed={todayOnly} onClick={() => setTodayOnly(!todayOnly)}>{t("今日更新")}のみ（{todayRenewalCount}{t("件")}）</button>
        {tomorrowRenewalCount > 0 && <button className={tomorrowOnly ? BTN : BTN2} aria-pressed={tomorrowOnly} onClick={() => setTomorrowOnly(!tomorrowOnly)}>明日更新のみ（{tomorrowRenewalCount}{t("件")}）</button>}
        {thisMonthRenewalCount > 0 && <button className={thisMonthOnly ? BTN : BTN2} aria-pressed={thisMonthOnly} onClick={() => setThisMonthOnly(!thisMonthOnly)}>{t("今月のみ")}更新（{thisMonthRenewalCount}{t("件")}）</button>}
        {nextMonthRenewalCount > 0 && <button className={nextMonthOnly ? BTN : BTN2} aria-pressed={nextMonthOnly} onClick={() => setNextMonthOnly(!nextMonthOnly)}>{t("来月のみ")}更新（{nextMonthRenewalCount}{t("件")}）</button>}
        {noDateCount > 0 && <button className={noDateOnly ? BTN : BTN2} aria-pressed={noDateOnly} onClick={() => setNoDateOnly(!noDateOnly)}>{t("次回更新")}未設定のみ（{noDateCount}{t("件")}）</button>}
        {highPriceCount > 0 && <button className={highPriceOnly ? BTN : BTN2} aria-pressed={highPriceOnly} onClick={() => setHighPriceOnly(!highPriceOnly)}>月換算1,000円以上のみ（{highPriceCount}{t("件")}）</button>}
        {freeCount > 0 && <button className={freeOnly ? BTN : BTN2} aria-pressed={freeOnly} onClick={() => setFreeOnly(!freeOnly)}>0円のみ（{freeCount}{t("件")}）</button>}
        <CopyBtn text={allText} label={t("一覧をコピー")} />
        <button className={BTN2} onClick={() => saveTextFile("subsc.csv", toCsv([[t("サービス名"), t("金額"), t("年額"), t("次回更新日"), t("カテゴリ"), t("無料期間中"), t("解約済み")], ...items.map((i) => [i.name, String(i.price), i.yearly ? "1" : "", i.nextRenewal, i.category, i.trial ? "1" : "", i.cancelled ? "1" : ""])]), "text/csv")}>{t("CSV保存")}</button>
        {filtering && <button className={BTN2} onClick={() => saveTextFile("subsc-filtered.csv", toCsv([[t("サービス名"), t("金額"), t("年額"), t("次回更新日"), t("カテゴリ"), t("無料期間中"), t("解約済み")], ...shown.map((i) => [i.name, String(i.price), i.yearly ? "1" : "", i.nextRenewal, i.category, i.trial ? "1" : "", i.cancelled ? "1" : ""])]), "text/csv")}>表示中をCSV保存（{shown.length}{t("件")}）</button>}
        {filtering && shown.length > 0 && <CopyBtn text={shownText} label={t("表示中をコピー")} />}
        {(filtering || showCancelled) && <button className={BTN2} onClick={() => { setQuery(""); setCatFilter(""); setOverdueOnly(false); setTrialOnly(false); setSoonOnly(false); setYearlyOnly(false); setMonthlyOnly(false); setDue30Only(false); setTodayOnly(false); setTomorrowOnly(false); setThisMonthOnly(false); setNextMonthOnly(false); setNoDateOnly(false); setShowCancelled(false); setCancelledOnly(false); setHighPriceOnly(false); setFreeOnly(false); }}>{t("検索をクリア")}</button>}
      </div>
      <div className="flex flex-col gap-1">
        {shown.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("まだサブスクが登録されていません。")}</p>}
        {shown.map((i) => {
          const d = daysUntil(i.nextRenewal);
          const warn = !i.cancelled && d !== null && d <= 7;
          const badge = d === null ? "" : d < 0 ? `${-d}日過ぎ` : d === 0 ? "今日更新" : `あと${d}日`;
          return (
            <div key={i.id} className={`flex flex-wrap items-center gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700 ${i.cancelled ? "opacity-50" : ""}`}>
              <span className="flex-1">{i.name} <span className="text-xs text-slate-500 dark:text-slate-400">{i.category}</span>
                {i.trial && <span className="ml-1 rounded bg-emerald-600/40 px-1.5 py-0.5 text-[10px] text-emerald-200">{t("無料期間中")}</span>}
                {i.cancelled && <span className="ml-1 rounded bg-slate-600/60 px-1.5 py-0.5 text-[10px] text-slate-600 dark:text-slate-300">{t("解約済み")}</span>}
              </span>
              <span className="font-mono text-sm">{yen(i.price)}{i.yearly ? "/年" : "/月"}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">月換算 {yen(monthlyOf(i))}</span>
              {/* 1件ごとの年換算と1日あたりコスト（合計欄は全体の年額換算のみで、個別サービスの年間負担と日割り感が分からなかった。月換算×12を年額、年額÷365を1日あたりとして表示する） */}
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("年額換算")} {yen(monthlyOf(i) * 12)}／1日あたり約 {yen((monthlyOf(i) * 12) / 365)}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("次回更新")} {i.nextRenewal || "未設定"}</span>
              <span className={`text-xs font-semibold ${warn ? "text-amber-300" : "text-slate-500 dark:text-slate-400"}`}>{warn ? <><LucideGlyph name="triangle-alert" size={12} /> </> : ""}{badge}</span>
              <button className={BTN2} onClick={() => setItems((p) => p.map((x) => x.id === i.id ? { ...x, price: x.price + 100 } : x))}>{t("金額")}を100円上げる</button>
              <button className={BTN2} disabled={i.price <= 0} onClick={() => setItems((p) => p.map((x) => x.id === i.id ? { ...x, price: Math.max(0, x.price - 100) } : x))}>{t("金額")}を100円下げる</button>
              <button className={BTN2} aria-pressed={i.yearly} onClick={() => setItems((p) => p.map((x) => x.id === i.id ? { ...x, yearly: !x.yearly } : x))}>{i.yearly ? "月額にする" : `${t("年額")}にする`}</button>
              {!i.cancelled && <button className={BTN2} onClick={() => rollForward(i)}>{t("次回へ進める")}</button>}
              {!i.cancelled && !!i.nextRenewal && <button className={BTN2} onClick={() => rollBackward(i)}>{t("次回更新")}を1周期戻す</button>}
              {!i.cancelled && !!i.nextRenewal && <button className={BTN2} onClick={() => postponeRenewal(i)}>{t("次回更新")}を1日先送り</button>}
              {!i.cancelled && !!i.nextRenewal && <button className={BTN2} onClick={() => postponeRenewalWeek(i)}>{t("次回更新")}を7日先送り</button>}
              {!i.cancelled && !!i.nextRenewal && <button className={BTN2} onClick={() => postponeRenewal30(i)}>{t("次回更新")}を30日先送り</button>}
              {!i.cancelled && !!i.nextRenewal && <button className={BTN2} onClick={() => pullRenewalForward(i)}>{t("次回更新")}を1日前倒し</button>}
              {!i.cancelled && <button className={BTN2} onClick={() => setRenewalMonthEnd(i)}>{t("次回更新")}を月末にする</button>}
              {!i.cancelled && i.nextRenewal !== tomorrowStr && <button className={BTN2} onClick={() => setRenewalTomorrow(i)}>{t("次回更新")}を{t("明日")}に設定</button>}
              {!i.cancelled && !!i.nextRenewal && i.nextRenewal !== todayStr() && <button className={BTN2} onClick={() => setRenewalToday(i)}>{t("次回更新")}を今日に設定</button>}
              {!i.nextRenewal && <button className={BTN2} onClick={() => setItems((p) => p.map((x) => x.id === i.id ? { ...x, nextRenewal: todayStr() } : x))}>{t("次回更新")}を今日に設定</button>}
              {!!i.nextRenewal && <button className={BTN2} onClick={() => setItems((p) => p.map((x) => x.id === i.id ? { ...x, nextRenewal: "" } : x))}>{t("次回更新")}を未設定に戻す</button>}
              <button className={BTN2} aria-pressed={!!i.trial} onClick={() => setItems((p) => p.map((x) => x.id === i.id ? { ...x, trial: !x.trial } : x))}>{i.trial ? t("無料期間を終了") : `${t("無料期間中")}にする`}</button>
              <button className={BTN2} onClick={() => setItems((p) => p.map((x) => x.id === i.id ? { ...x, cancelled: !x.cancelled } : x))}>{i.cancelled ? t("契約中に戻す") : t("解約済みにする")}</button>
              <button className={BTN2} onClick={() => startEdit(i)}>{t("編集")}</button>
              <CopyBtn text={`${i.name} ${yen(i.price)}${i.yearly ? "/年" : "/月"} ${i.category} ${t("次回更新")} ${i.nextRenewal || "未設定"}${i.trial ? ` ${t("無料期間中")}` : ""}${i.cancelled ? ` ${t("解約済み")}` : ""}`} />
              <button className={BTN2} onClick={() => setItems((p) => [...p, { ...i, id: Date.now() }])}>{t("複製")}</button>
              <button className="text-rose-400" aria-label={`${i.name}を削除`} onClick={() => { setSubscDeleteUndo(i); setItems((p) => p.filter((x) => x.id !== i.id)); if (editId === i.id) setEditId(null); }}><LucideGlyph name="x" size={13} /></button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- 席替えメーカー ---------------- */
type SeatHistory = { at: string; cols: number; seats: string[] };
export function SeatingApp() {
  const [input, setInput] = useLocal("webos.seating.names", "Aさん\nBさん\nCさん\nDさん\nEさん\nFさん");
  const [cols, setCols] = useLocal<number>("webos.seating.cols", 3);
  const [arrangement, setArrangement] = useLocal<string[]>("webos.seating.arrangement", []);
  const [savedAt, setSavedAt] = useLocal<string>("webos.seating.savedAt", "");
  const [pins, setPins] = useLocal<number[]>("webos.newhealth.seating.pins.v1", []);
  const [history, setHistory] = useLocal<SeatHistory[]>("webos.newhealth.seating.history.v1", []);
  const [mode, setMode] = useState<"none" | "swap" | "pin">("none");
  const [swapSel, setSwapSel] = useState<number | null>(null);
  const [big, setBig] = useState(false);
  const [showPos, setShowPos] = useState(false);
  const [notice, setNotice] = useState("");
  const [find, setFind] = useState("");
  // ランダムに選ばれた人（発表・当番決め用）。並びが変わっても名前で追うため、席番号ではなく名前を保持する
  const [pickedName, setPickedName] = useState("");
  // ランダムに選ばれたペア（2人組決め用）。1人選出とは別に、重ならない2人を保持する
  const [pickedPair, setPickedPair] = useState<string[]>([]);
  // ランダムに選ばれた3人組（グループ活動・3人当番決め用）。1人・2人選出とは別に、重ならない3人を保持する
  const [pickedTrio, setPickedTrio] = useState<string[]>([]);
  // ランダムに選ばれた4人組（班活動・4人当番決め用）。1人・2人・3人選出とは別に、重ならない4人を保持する
  const [pickedQuad, setPickedQuad] = useState<string[]>([]);
  // ランダムに選ばれた5人組（班活動・5人当番決め用）。1人〜4人選出とは別に、重ならない5人を保持する
  const [pickedQuint, setPickedQuint] = useState<string[]>([]);
  // ランダムに選ばれた6人組（班活動・6人当番決め用）。1人〜5人選出とは別に、重ならない6人を保持する
  const [pickedSix, setPickedSix] = useState<string[]>([]);
  const [prevSeats, setPrevSeats] = useState<string[] | null>(null);
  // 過去の並びの個別削除も誤操作に備えて取り消せるようにする（履歴の全消しとは別。行の✕は従来取り消し不可だった。元の位置へ戻す）
  const [histDeleteUndo, setHistDeleteUndo] = useState<{ entry: SeatHistory; index: number } | null>(null);
  const undoDeleteHistory = () => {
    if (!histDeleteUndo) return;
    setHistory((p) => {
      if (p.some((h) => h.at === histDeleteUndo.entry.at && h.seats.join("\n") === histDeleteUndo.entry.seats.join("\n"))) return p;
      const next = [...p];
      next.splice(Math.min(histDeleteUndo.index, next.length), 0, histDeleteUndo.entry);
      return next;
    });
    setHistDeleteUndo(null);
  };
  // 過去の並びの全消しも誤操作に備えて取り消せるようにする（個別削除の取り消しとは別。「履歴を全て消す」は従来取り消し不可で、消した直後は履歴欄自体が消えてしまうため、取り消しボタンは全消し後も履歴欄を残して出す。復元時は全消し後に新規保存された分を前に残し、重複する分は戻さない）
  const [histClearUndo, setHistClearUndo] = useState<SeatHistory[] | null>(null);
  // 名簿を消す／サンプルに戻すで上書きされる前の名簿テキスト（この2操作だけが取り消し不可で、誤タップで名簿が丸ごと消えていた。復元できるように直前の入力を保持する）
  const [rosterUndo, setRosterUndo] = useState<string | null>(null);
  const clearRoster = () => {
    if (input === "") return;
    setRosterUndo(input);
    setInput("");
    setNotice("名簿を消しました");
  };
  const restoreSampleRoster = () => {
    const sample = "Aさん\nBさん\nCさん\nDさん\nEさん\nFさん";
    if (input === sample) return;
    setRosterUndo(input);
    setInput(sample);
    setNotice("サンプルに戻しました");
  };
  const undoRoster = () => {
    if (rosterUndo === null) return;
    setInput(rosterUndo);
    setRosterUndo(null);
    setNotice("名簿を元に戻しました");
  };
  const undoClearHistory = () => {
    if (!histClearUndo) return;
    setHistory((p) => [...p, ...histClearUndo.filter((h) => !p.some((x) => x.at === h.at && x.seats.join("\n") === h.seats.join("\n")))]);
    setHistClearUndo(null);
  };
  const names = input.split("\n").map((s) => s.trim()).filter(Boolean);
  // 空席は複数置くのが正常なので、重複警告の対象から外す
  const dupNames = names.filter((n, i) => n !== "（空席）" && names.indexOf(n) !== i);
  const emptyCount = names.filter((n) => n === "（空席）").length;
  const addEmptySeat = () => setInput(input.trim() ? `${input.replace(/\s+$/, "")}\n（空席）` : "（空席）");
  // 追加した空席をまとめて名簿から外す（保存済みの並びと名簿が食い違うため表示は名簿順に戻る）
  const removeEmptySeats = () => { setInput(names.filter((n) => n !== "（空席）").join("\n")); setPins([]); setSwapSel(null); setNotice(t("空席を除きました")); };

  // 保存済みの並びが現在の名簿と一致しない場合は名簿順で表示する
  const sameSet = arrangement.length === names.length && [...arrangement].sort().join("\n") === [...names].sort().join("\n");
  const seats = sameSet ? arrangement : names;
  const safeCols = Math.min(10, Math.max(1, cols || 1));
  // 空席の位置をまとめて固定／解除する（空席がシャッフルで動かないようにする）
  const emptyIdx = seats.map((n, idx) => (n === "（空席）" ? idx : -1)).filter((idx) => idx >= 0);
  const allEmptyPinned = emptyIdx.length > 0 && emptyIdx.every((idx) => pins.includes(idx));
  const togglePinEmpty = () => {
    if (allEmptyPinned) { setPins(pins.filter((p) => !emptyIdx.includes(p))); setNotice(t("空席の固定を外しました")); }
    else { setPins([...new Set([...pins, ...emptyIdx])]); setNotice(t("空席を固定しました")); }
  };
  // 1行目（最前列）の席をまとめて固定／解除する（前列を変えたくないとき用。空席・検索結果の一括固定とは別）
  const firstRowIdx = seats.slice(0, safeCols).map((_, idx) => idx);
  const allFirstRowPinned = firstRowIdx.length > 0 && firstRowIdx.every((idx) => pins.includes(idx));
  const togglePinFirstRow = () => {
    if (allFirstRowPinned) { setPins(pins.filter((p) => !firstRowIdx.includes(p))); setNotice(t("1行目の固定を外しました")); }
    else { setPins([...new Set([...pins, ...firstRowIdx])]); setNotice(t("1行目を固定しました")); }
  };
  const rows = Math.ceil(seats.length / safeCols) || 0;
  // 最終行（最後列）の席をまとめて固定／解除する（1行目の一括固定とは別。後ろの列を変えたくないとき用）
  const lastRowIdx = rows > 0 ? seats.slice((rows - 1) * safeCols).map((_, k) => (rows - 1) * safeCols + k) : [];
  const allLastRowPinned = lastRowIdx.length > 0 && lastRowIdx.every((idx) => pins.includes(idx));
  const togglePinLastRow = () => {
    if (allLastRowPinned) { setPins(pins.filter((p) => !lastRowIdx.includes(p))); setNotice(t("最終行の固定を外しました")); }
    else { setPins([...new Set([...pins, ...lastRowIdx])]); setNotice(t("最終行を固定しました")); }
  };
  // 1列目（左端の列）の席をまとめて固定／解除する（行の一括固定とは別。窓側など左端の列を変えたくないとき用）
  const firstColIdx = seats.map((_, idx) => idx).filter((idx) => idx % safeCols === 0);
  const allFirstColPinned = firstColIdx.length > 0 && firstColIdx.every((idx) => pins.includes(idx));
  const togglePinFirstCol = () => {
    if (allFirstColPinned) { setPins(pins.filter((p) => !firstColIdx.includes(p))); setNotice("1列目の固定を外しました"); }
    else { setPins([...new Set([...pins, ...firstColIdx])]); setNotice("1列目を固定しました"); }
  };
  // 最終列（右端の列）の席をまとめて固定／解除する（1列目の一括固定とは別。右端の列を変えたくないとき用。最終行が欠けていても列番号で判定する）
  const lastColIdx = seats.map((_, idx) => idx).filter((idx) => idx % safeCols === safeCols - 1);
  const allLastColPinned = lastColIdx.length > 0 && lastColIdx.every((idx) => pins.includes(idx));
  const togglePinLastCol = () => {
    if (allLastColPinned) { setPins(pins.filter((p) => !lastColIdx.includes(p))); setNotice("最終列の固定を外しました"); }
    else { setPins([...new Set([...pins, ...lastColIdx])]); setNotice("最終列を固定しました"); }
  };
  // 奇数番号の席（席番号1・3・5…）をまとめて固定／解除する（行・列の一括固定とは別。市松模様状に間引き固定して、残りの席だけをシャッフルしたいとき用）
  const oddSeatIdx = seats.map((_, idx) => idx).filter((idx) => idx % 2 === 0);
  const allOddPinned = oddSeatIdx.length > 0 && oddSeatIdx.every((idx) => pins.includes(idx));
  const togglePinOddSeats = () => {
    if (allOddPinned) { setPins(pins.filter((p) => !oddSeatIdx.includes(p))); setNotice("奇数席の固定を外しました"); }
    else { setPins([...new Set([...pins, ...oddSeatIdx])]); setNotice("奇数席を固定しました"); }
  };
  // 偶数番号の席（席番号2・4・6…）をまとめて固定／解除する（奇数席の一括固定の対。固定する側を入れ替えたいとき用）
  const evenSeatIdx = seats.map((_, idx) => idx).filter((idx) => idx % 2 === 1);
  const allEvenPinned = evenSeatIdx.length > 0 && evenSeatIdx.every((idx) => pins.includes(idx));
  const togglePinEvenSeats = () => {
    if (allEvenPinned) { setPins(pins.filter((p) => !evenSeatIdx.includes(p))); setNotice("偶数席の固定を外しました"); }
    else { setPins([...new Set([...pins, ...evenSeatIdx])]); setNotice("偶数席を固定しました"); }
  };
  // 空席を除いた実在の名前から1人をランダムに選ぶ（全体シャッフル＝全員の並び替えとは別で、並びは変えずに1人だけを選び、座席表上でハイライトする。発表者・日直・当番決め用）
  const pickRandomPerson = () => {
    const candidates = seats.filter((n) => n !== "（空席）");
    if (candidates.length === 0) return;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    setPickedName(chosen);
    setPickedPair([]);
    setPickedTrio([]);
    setPickedQuad([]);
    setPickedQuint([]);
    setPickedSix([]);
    const idx = seats.indexOf(chosen);
    setNotice(`${chosen}（${idx + 1}${t("席")}）を選びました`);
  };
  // 空席を除いた実在の名前から重ならない2人をランダムに選ぶ（1人選出とは別で、ペア学習や2人組の当番決め用。並びは変えず、選ばれた2人を座席表上でハイライトする。同名の重複は1人として数える）
  const pickRandomPair = () => {
    const candidates = [...new Set(seats.filter((n) => n !== "（空席）"))];
    if (candidates.length < 2) return;
    const shuffled = [...candidates];
    for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
    const pair = shuffled.slice(0, 2);
    setPickedPair(pair);
    setPickedName("");
    setPickedTrio([]);
    setPickedQuad([]);
    setPickedQuint([]);
    setPickedSix([]);
    setNotice(`${pair.map((n) => `${n}（${seats.indexOf(n) + 1}${t("席")}）`).join("・")}を選びました`);
  };
  // 空席を除いた実在の名前から重ならない3人をランダムに選ぶ（1人・2人選出とは別で、3人グループや3人当番決め用。並びは変えず、選ばれた3人を座席表上でハイライトする。同名の重複は1人として数える）
  const pickRandomTrio = () => {
    const candidates = [...new Set(seats.filter((n) => n !== "（空席）"))];
    if (candidates.length < 3) return;
    const shuffled = [...candidates];
    for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
    const trio = shuffled.slice(0, 3);
    setPickedTrio(trio);
    setPickedName("");
    setPickedPair([]);
    setPickedQuad([]);
    setPickedQuint([]);
    setPickedSix([]);
    setNotice(`${trio.map((n) => `${n}（${seats.indexOf(n) + 1}${t("席")}）`).join("・")}を選びました`);
  };
  // 空席を除いた実在の名前から重ならない4人をランダムに選ぶ（1人・2人・3人選出とは別で、4人班や4人当番決め用。並びは変えず、選ばれた4人を座席表上でハイライトする。同名の重複は1人として数える）
  const pickRandomQuad = () => {
    const candidates = [...new Set(seats.filter((n) => n !== "（空席）"))];
    if (candidates.length < 4) return;
    const shuffled = [...candidates];
    for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
    const quad = shuffled.slice(0, 4);
    setPickedQuad(quad);
    setPickedName("");
    setPickedPair([]);
    setPickedTrio([]);
    setPickedQuint([]);
    setPickedSix([]);
    setNotice(`${quad.map((n) => `${n}（${seats.indexOf(n) + 1}${t("席")}）`).join("・")}を選びました`);
  };
  // 空席を除いた実在の名前から重ならない5人をランダムに選ぶ（1人〜4人選出とは別で、5人班や5人当番決め用。並びは変えず、選ばれた5人を座席表上でハイライトする。同名の重複は1人として数える）
  const pickRandomQuint = () => {
    const candidates = [...new Set(seats.filter((n) => n !== "（空席）"))];
    if (candidates.length < 5) return;
    const shuffled = [...candidates];
    for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
    const quint = shuffled.slice(0, 5);
    setPickedQuint(quint);
    setPickedName("");
    setPickedPair([]);
    setPickedTrio([]);
    setPickedQuad([]);
    setPickedSix([]);
    setNotice(`${quint.map((n) => `${n}（${seats.indexOf(n) + 1}${t("席")}）`).join("・")}を選びました`);
  };
  // 空席を除いた実在の名前から重ならない6人をランダムに選ぶ（1人〜5人選出とは別で、6人班や6人当番決め用。並びは変えず、選ばれた6人を座席表上でハイライトする。同名の重複は1人として数える）
  const pickRandomSix = () => {
    const candidates = [...new Set(seats.filter((n) => n !== "（空席）"))];
    if (candidates.length < 6) return;
    const shuffled = [...candidates];
    for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
    const six = shuffled.slice(0, 6);
    setPickedSix(six);
    setPickedName("");
    setPickedPair([]);
    setPickedTrio([]);
    setPickedQuad([]);
    setPickedQuint([]);
    setNotice(`${six.map((n) => `${n}（${seats.indexOf(n) + 1}${t("席")}）`).join("・")}を選びました`);
  };
  // ランダム選出で選ばれた人（1人／ペア／3人組／4人組／5人組／6人組のいずれか）の席をまとめて固定／解除する（選出結果コピーはあるが、選ばれた当番をシャッフルで動かさないようにする手段は検索結果固定など別対象のものしかなかった。選出と固定をつなぐ）
  const pickedNames = pickedName ? [pickedName] : pickedPair.length > 0 ? pickedPair : pickedTrio.length > 0 ? pickedTrio : pickedQuad.length > 0 ? pickedQuad : pickedQuint.length > 0 ? pickedQuint : pickedSix;
  const pickedIdx = seats.map((n, idx) => (pickedNames.includes(n) && n !== "（空席）" ? idx : -1)).filter((idx) => idx >= 0);
  const allPickedPinned = pickedIdx.length > 0 && pickedIdx.every((idx) => pins.includes(idx));
  const togglePinPicked = () => {
    if (allPickedPinned) { setPins(pins.filter((p) => !pickedIdx.includes(p))); setNotice("選んだ人の固定を外しました"); }
    else { setPins([...new Set([...pins, ...pickedIdx])]); setNotice("選んだ人を固定しました"); }
  };
  const findQuery = find.trim();
  const findMatches = findQuery ? seats.map((n, idx) => ({ n, idx })).filter((x) => x.n.includes(findQuery)) : [];
  // 名前検索で見つかった席をまとめて固定／解除する（探した人をシャッフルで動かさないため）
  const allFindPinned = findMatches.length > 0 && findMatches.every((m) => pins.includes(m.idx));
  const togglePinFind = () => {
    if (allFindPinned) { setPins(pins.filter((p) => !findMatches.some((m) => m.idx === p))); setNotice(t("検索結果の固定を外しました")); }
    else { setPins([...new Set([...pins, ...findMatches.map((m) => m.idx)])]); setNotice(t("検索結果を固定しました")); }
  };
  // 固定状態を反転する（固定中の席を外し、それ以外を全部固定する。今固定している側と逆側だけをシャッフルしたいとき用。各辺・空席・検索結果の一括固定とは別）
  const invertPins = () => {
    if (seats.length === 0) return;
    setPins(seats.map((_, idx) => idx).filter((idx) => !pins.includes(idx)));
    setNotice("固定を反転しました");
  };
  const shuffle = () => {
    setPrevSeats([...seats]);
    const list = [...seats];
    const freeIdx = list.map((_, i) => i).filter((i) => !pins.includes(i));
    const freeNames = freeIdx.map((i) => list[i]);
    for (let i = freeNames.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [freeNames[i], freeNames[j]] = [freeNames[j], freeNames[i]]; }
    freeIdx.forEach((idx, k) => { list[idx] = freeNames[k]; });
    setArrangement(list);
    setNotice(t("シャッフルしました"));
  };
  // 行の中だけでシャッフルする（列＝前後の位置は保ったまま同じ行の席だけを入れ替える。全体シャッフルとは別。固定席は動かさず、取り消しも全体シャッフルと同じ仕組みで効く）
  const shuffleWithinRows = () => {
    setPrevSeats([...seats]);
    const list = [...seats];
    for (let r = 0; r < rows; r++) {
      const rowIdx = list.map((_, i) => i).slice(r * safeCols, (r + 1) * safeCols).filter((i) => !pins.includes(i));
      const rowNames = rowIdx.map((i) => list[i]);
      for (let i = rowNames.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rowNames[i], rowNames[j]] = [rowNames[j], rowNames[i]]; }
      rowIdx.forEach((idx, k) => { list[idx] = rowNames[k]; });
    }
    setArrangement(list);
    setNotice("行の中だけでシャッフルしました");
  };
  // 列の中だけでシャッフルする（行＝左右の位置は保ったまま同じ列の席だけを入れ替える。「行の中だけ」の対になる操作。固定席は動かさず、取り消しも全体シャッフルと同じ仕組みで効く）
  const shuffleWithinCols = () => {
    setPrevSeats([...seats]);
    const list = [...seats];
    for (let c = 0; c < safeCols; c++) {
      const colIdx = list.map((_, i) => i).filter((i) => i % safeCols === c && !pins.includes(i));
      const colNames = colIdx.map((i) => list[i]);
      for (let i = colNames.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [colNames[i], colNames[j]] = [colNames[j], colNames[i]]; }
      colIdx.forEach((idx, k) => { list[idx] = colNames[k]; });
    }
    setArrangement(list);
    setNotice("列の中だけでシャッフルしました");
  };
  // 前回と違う席になるようシャッフルする（固定席は対象外。通常シャッフルでは前回と同じ席になる人が出ることがあるため、自由席について「その席の前の持ち主と違う名前」が全席で成り立つ並びを最大60回試行して探す。同名の重複などで完全にはずらせない場合は、同じ席が最も少ない候補を採用する。取り消しも全体シャッフルと同じ仕組みで効く）
  const shuffleDeranged = () => {
    const freeIdx = seats.map((_, i) => i).filter((i) => !pins.includes(i));
    if (freeIdx.length < 2) return;
    const prev = [...seats];
    let best: string[] | null = null;
    let bestSame = Number.POSITIVE_INFINITY;
    for (let attempt = 0; attempt < 60; attempt++) {
      const list = [...seats];
      const freeNames = freeIdx.map((i) => list[i]);
      for (let i = freeNames.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [freeNames[i], freeNames[j]] = [freeNames[j], freeNames[i]]; }
      freeIdx.forEach((idx, k) => { list[idx] = freeNames[k]; });
      const same = freeIdx.filter((idx) => list[idx] === prev[idx]).length;
      if (same < bestSame) { best = list; bestSame = same; }
      if (same === 0) break;
    }
    if (!best) return;
    setPrevSeats(prev);
    setArrangement(best);
    setNotice(bestSame === 0 ? "前回と違う席にシャッフルしました" : `前回と同じ席を減らしてシャッフルしました（同じ席${bestSame}席）`);
  };
  const save = () => {
    setArrangement(seats);
    const now = new Date();
    const at = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    setSavedAt(at);
    setHistory((h) => [{ at, cols: safeCols, seats: [...seats] }, ...h].slice(0, 10));
    setNotice(t("現在の並びを保存しました"));
  };
  const seatClick = (idx: number) => {
    if (mode === "pin") {
      setPins(pins.includes(idx) ? pins.filter((p) => p !== idx) : [...pins, idx]);
      return;
    }
    if (mode === "swap") {
      if (swapSel === null) { setSwapSel(idx); return; }
      if (swapSel !== idx) {
        const list = [...seats];
        [list[swapSel], list[idx]] = [list[idx], list[swapSel]];
        setArrangement(list);
        setNotice(t("席を入れ替えました"));
      }
      setSwapSel(null);
    }
  };
  const arrangementText = () => {
    const lines: string[] = [];
    for (let r = 0; r < rows; r++) lines.push(seats.slice(r * safeCols, (r + 1) * safeCols).join(" | "));
    return lines.join("\n");
  };
  // 名前から席位置を引く一覧テキスト（1人1行で「名前（席番号・行・列）」。座席表グリッド形式のコピーとは別で、名簿順に並ぶため「○○さんはどこ？」を名前で探してそのまま連絡文へ貼れる。固定席コピー・検索結果コピーは対象が一部の席だけだった）
  const seatPositionText = () => seats.map((n, idx) => `${n}（${idx + 1}${t("席")}・${Math.floor(idx / safeCols) + 1}${t("行")}${(idx % safeCols) + 1}${t("列")}）`).join("\n");
  // 名前順に並べた席位置の一覧テキスト（上の席位置一覧は座席表の並び順のままで、人数が多いと名前で探しにくかった。名前の五十音順に並べ替えた版を用意し、出席簿順に点呼・確認しながらそのまま連絡文へ貼れるようにする。同名は席番号の小さい順）
  const seatPositionByNameText = () => seats.map((n, idx) => ({ n, idx })).sort((a, b) => a.n.localeCompare(b.n, "ja") || a.idx - b.idx).map(({ n, idx }) => `${n}（${idx + 1}${t("席")}・${Math.floor(idx / safeCols) + 1}${t("行")}${(idx % safeCols) + 1}${t("列")}）`).join("\n");
  // 名前の逆順に並べた席位置の一覧テキスト（名前順版の対。出席簿の後ろから点呼・確認したいときや、名前順の並びを逆から辿りたいときに、コピー後に並べ替え直さずそのまま連絡文へ貼れるようにする。同名は席番号の小さい順で統一する）
  const seatPositionByNameDescText = () => seats.map((n, idx) => ({ n, idx })).sort((a, b) => b.n.localeCompare(a.n, "ja") || a.idx - b.idx).map(({ n, idx }) => `${n}（${idx + 1}${t("席")}・${Math.floor(idx / safeCols) + 1}${t("行")}${(idx % safeCols) + 1}${t("列")}）`).join("\n");
  // 空席の位置だけを抜き出した一覧テキスト（席位置一覧は全席分で、空席がどこにあるかだけを欠席・空き席の連絡へ渡す手段がなかった。空席が無いときは空文字になるため、ボタン側は空席があるときだけ出す）
  const emptySeatPositionText = () => seats.map((n, idx) => ({ n, idx })).filter((x) => x.n === "（空席）").map(({ idx }) => `${idx + 1}${t("席")}・${Math.floor(idx / safeCols) + 1}${t("行")}${(idx % safeCols) + 1}${t("列")}`).join("\n");
  // 席番号付きの座席表テキスト（印刷物や連絡文へ貼るときに「何番の席か」がそのまま伝わる形。通常のコピーとは別）
  const arrangementNumberedText = () => {
    const lines: string[] = [];
    for (let r = 0; r < rows; r++) lines.push(seats.slice(r * safeCols, (r + 1) * safeCols).map((n, c) => `${r * safeCols + c + 1}${t("席")}：${n}`).join(" | "));
    return lines.join("\n");
  };
  // 各行の左右を反転（教員視点⇔児童視点の切り替え用）。席位置ベースの固定は外す
  const mirrorRows = () => {
    const list: string[] = [];
    for (let r = 0; r < rows; r++) list.push(...seats.slice(r * safeCols, (r + 1) * safeCols).reverse());
    setArrangement(list);
    setPins([]);
    setSwapSel(null);
    setMode("none");
    setPrevSeats(null);
    setNotice(t("左右反転"));
  };
  // 各行の順序を反転（前後の入れ替え）。行内の並びは維持し、席位置ベースの固定は外す
  const flipRows = () => {
    const list: string[] = [];
    for (let r = rows - 1; r >= 0; r--) list.push(...seats.slice(r * safeCols, (r + 1) * safeCols));
    setArrangement(list);
    setPins([]);
    setSwapSel(null);
    setMode("none");
    setPrevSeats(null);
    setNotice(t("前後反転"));
  };
  // 1行目（最前列）と最終行（最後列）だけを入れ替える（中間の行はそのまま。前後反転＝全行の逆転とは別。席位置ベースの固定は外す）
  const swapFirstLastRows = () => {
    // 最終行が欠けていると行の長さが揃わず席がずれるため、長方形のときだけ入れ替える
    if (rows < 2 || seats.length % safeCols !== 0) return;
    const rowList: string[][] = [];
    for (let r = 0; r < rows; r++) rowList.push(seats.slice(r * safeCols, (r + 1) * safeCols));
    const first = rowList[0];
    rowList[0] = rowList[rows - 1];
    rowList[rows - 1] = first;
    setArrangement(rowList.flat());
    setPins([]);
    setSwapSel(null);
    setMode("none");
    setPrevSeats(null);
    setNotice("1行目と最終行を入れ替えました");
  };
  // 1列目（左端の列）と最終列（右端の列）だけを入れ替える（中間の列はそのまま。1行目と最終行の入れ替えの列版。席位置ベースの固定は外す）
  const swapFirstLastCols = () => {
    // 最終行が欠けていると列の対応がずれるため、長方形のときだけ入れ替える
    if (safeCols < 2 || seats.length % safeCols !== 0) return;
    const list = [...seats];
    for (let r = 0; r < rows; r++) {
      const firstIdx = r * safeCols;
      const lastIdx = r * safeCols + safeCols - 1;
      [list[firstIdx], list[lastIdx]] = [list[lastIdx], list[firstIdx]];
    }
    setArrangement(list);
    setPins([]);
    setSwapSel(null);
    setMode("none");
    setPrevSeats(null);
    setNotice("1列目と最終列を入れ替えました");
  };
  // 座席全体を180度回転（各席が対角の位置へ移る。前後反転＋左右反転の組み合わせ相当）。席位置ベースの固定は外す
  const rotateSeats = () => {
    setArrangement([...seats].reverse());
    setPins([]);
    setSwapSel(null);
    setMode("none");
    setPrevSeats(null);
    setNotice(t("180度回転"));
  };
  // 各行の中で列を1つ分右へ循環させる（右端の席が左端へ移る。行ずらしの列版。前後・左右反転とは別。席位置ベースの固定は外す）
  const shiftColsRight = () => {
    if (safeCols < 2) return;
    const list: string[] = [];
    for (let r = 0; r < rows; r++) {
      const row = seats.slice(r * safeCols, (r + 1) * safeCols);
      if (row.length > 1) list.push(row[row.length - 1], ...row.slice(0, -1));
      else list.push(...row);
    }
    setArrangement(list);
    setPins([]);
    setSwapSel(null);
    setMode("none");
    setPrevSeats(null);
    setNotice("列を1つ右へずらしました");
  };
  // 各行の中で列を1つ分左へ循環させる（左端の席が右端へ移る。「列を1つ右へ」の逆操作。席位置ベースの固定は外す）
  const shiftColsLeft = () => {
    if (safeCols < 2) return;
    const list: string[] = [];
    for (let r = 0; r < rows; r++) {
      const row = seats.slice(r * safeCols, (r + 1) * safeCols);
      if (row.length > 1) list.push(...row.slice(1), row[0]);
      else list.push(...row);
    }
    setArrangement(list);
    setPins([]);
    setSwapSel(null);
    setMode("none");
    setPrevSeats(null);
    setNotice("列を1つ左へずらしました");
  };
  // 行全体を1行分上へ循環させる（最前列が最終行へ移る。「行を1つ下へ」の逆操作。席位置ベースの固定は外す）
  const shiftRowsUp = () => {
    if (rows < 2) return;
    const rowList: string[][] = [];
    for (let r = 0; r < rows; r++) rowList.push(seats.slice(r * safeCols, (r + 1) * safeCols));
    rowList.push(rowList.shift() as string[]);
    setArrangement(rowList.flat());
    setPins([]);
    setSwapSel(null);
    setMode("none");
    setPrevSeats(null);
    setNotice("行を1つ上へずらしました");
  };
  // 行全体を1行分下へ循環させる（最終行が最前列へ移る。前後ローテーション用。前後反転・180度回転とは別。席位置ベースの固定は外す）
  const shiftRowsDown = () => {
    if (rows < 2) return;
    const rowList: string[][] = [];
    for (let r = 0; r < rows; r++) rowList.push(seats.slice(r * safeCols, (r + 1) * safeCols));
    rowList.unshift(rowList.pop() as string[]);
    setArrangement(rowList.flat());
    setPins([]);
    setSwapSel(null);
    setMode("none");
    setPrevSeats(null);
    setNotice("行を1つ下へずらしました");
  };
  // 行と列を入れ替える（転置）。最後の行が欠けていると席がずれるため、長方形のときだけ有効にする。席位置ベースの固定は外す
  const canTranspose = seats.length > 0 && rows >= 2 && safeCols >= 2 && seats.length % safeCols === 0;
  const transposeSeats = () => {
    if (!canTranspose) return;
    const list = new Array<string>(seats.length);
    for (let r = 0; r < rows; r++) for (let c = 0; c < safeCols; c++) list[c * rows + r] = seats[r * safeCols + c];
    setArrangement(list);
    setCols(rows);
    setPins([]);
    setSwapSel(null);
    setMode("none");
    setPrevSeats(null);
    setNotice(t("行と列を入れ替えました"));
  };
  // 最終行が欠けていると転置できないため、不足分を空席で埋めて長方形にする。名簿と並びの両方へ同じ空席を末尾追加し、既存の席位置と固定はそのまま保つ
  const padNeed = seats.length === 0 ? 0 : (safeCols - (seats.length % safeCols)) % safeCols;
  const padRectangle = () => {
    if (padNeed === 0) return;
    const empties = Array.from({ length: padNeed }, () => "（空席）");
    setInput([...names, ...empties].join("\n"));
    setArrangement([...seats, ...empties]);
    setNotice(t("空席で埋めました"));
  };
  // 散らばった空席を末尾（最後列側）へ集める（空席追加・長方形埋めとは別。実在の席の相対順は保ち、席位置ベースの固定は外す）
  const allEmptyAtEnd = emptyCount > 0 && seats.slice(seats.length - emptyCount).every((n) => n === "（空席）") && seats.slice(0, seats.length - emptyCount).every((n) => n !== "（空席）");
  const collectEmptyToEnd = () => {
    if (emptyCount === 0 || allEmptyAtEnd) return;
    setArrangement([...seats.filter((n) => n !== "（空席）"), ...seats.filter((n) => n === "（空席）")]);
    setPins([]);
    setSwapSel(null);
    setMode("none");
    setPrevSeats(null);
    setNotice("空席を末尾に集めました");
  };
  // 散らばった空席を先頭（最前列側）へ集める（末尾版の対。欠席分を前に寄せて後方を実在の席で固めたいとき用。実在の席の相対順は保ち、席位置ベースの固定は外す）
  const allEmptyAtStart = emptyCount > 0 && seats.slice(0, emptyCount).every((n) => n === "（空席）") && seats.slice(emptyCount).every((n) => n !== "（空席）");
  const collectEmptyToStart = () => {
    if (emptyCount === 0 || allEmptyAtStart) return;
    setArrangement([...seats.filter((n) => n === "（空席）"), ...seats.filter((n) => n !== "（空席）")]);
    setPins([]);
    setSwapSel(null);
    setMode("none");
    setPrevSeats(null);
    setNotice("空席を先頭に集めました");
  };
  const autoCols = () => {
    const c = Math.max(1, Math.min(10, Math.round(Math.sqrt(names.length)) || 1));
    setCols(c);
  };
  // シャッフルや入れ替えで崩れた並びを、元の名簿順（入力順）へ戻す。名前順ソートとは別物
  const isRosterOrder = seats.length === names.length && seats.every((n, idx) => n === names[idx]);
  const resetToRoster = () => {
    setArrangement([]);
    setPins([]);
    setSwapSel(null);
    setMode("none");
    setPrevSeats(null);
    setNotice(t("名簿順に戻しました"));
  };
  // シャッフル後の並びを名簿そのものへ反映する（この並びを新しい名簿順として次回以降の基準にする。「名簿順に戻す」の逆操作）
  const syncRosterToSeats = () => {
    if (seats.length === 0 || isRosterOrder) return;
    setInput(seats.join("\n"));
    setArrangement([...seats]);
    setNotice(t("名簿を現在の並びに合わせました"));
  };
  const sortNames = () => setInput([...names].sort((a, b) => a.localeCompare(b, "ja")).join("\n"));
  // 名簿テキスト自体を整える（空行と各行の前後の空白を取り除いて入力欄へ書き戻す。表示・人数側は既に除去済みの名前で計算されるが、テキスト本体には空行や空白が残り、コピーや保存でそのまま渡ってしまっていた）
  const rosterTidy = input === names.join("\n");
  const tidyRoster = () => { setInput(names.join("\n")); setNotice("名簿の空行を除きました"); };
  // 名簿の並びを逆順にする（名前順ソートとは別。出席番号の逆順など、入力順そのものをひっくり返したいとき用）
  const reverseRoster = () => setInput([...names].reverse().join("\n"));
  const dedupeNames = () => setInput([...new Set(names)].join("\n"));
  // 座席そのものを名前順に整列する（名簿ソートだけでは保存済みの並びは変わらないため）
  const arrangeByName = () => {
    setArrangement([...names].sort((a, b) => a.localeCompare(b, "ja")));
    setPins([]);
    setSwapSel(null);
    setMode("none");
    setPrevSeats(null);
    setNotice(t("名前順に並べ替え"));
  };
  // 座席全体を1席分ずらす（最後の席が先頭へ移る循環移動。行単位・列単位のずらしとは別で、席番号ベースで全員が1つずつ進む。席位置ベースの固定は外す）
  const rotateSeatsByOne = () => {
    if (seats.length < 2) return;
    setArrangement([seats[seats.length - 1], ...seats.slice(0, -1)]);
    setPins([]);
    setSwapSel(null);
    setMode("none");
    setPrevSeats(null);
    setNotice("全体を1席分ずらしました");
  };
  // 座席全体を1席分戻す（先頭の席が末尾へ移る循環移動。「全体を1席分ずらす」の逆操作で、ずらし過ぎたときに戻せる。席位置ベースの固定は外す）
  const rotateSeatsBackByOne = () => {
    if (seats.length < 2) return;
    setArrangement([...seats.slice(1), seats[0]]);
    setPins([]);
    setSwapSel(null);
    setMode("none");
    setPrevSeats(null);
    setNotice("全体を1席分戻しました");
  };
  // 直近の保存済みの並び（履歴の先頭）と現在の並びを名前単位で比べ、席が変わった人数を数える（シャッフル後に「どれくらい動いたか」を履歴を開かずに把握するため。空席と、履歴に無い新規の名前は数えない。同名が複数いる場合は最初の一致位置で判定する）
  const latestHistory = history[0] ?? null;
  const seatMoveStats = (() => {
    if (!latestHistory) return null;
    let moved = 0;
    let same = 0;
    seats.forEach((n, idx) => {
      if (n === "（空席）") return;
      const prevIdx = latestHistory.seats.indexOf(n);
      if (prevIdx === -1) return;
      if (prevIdx === idx) same++; else moved++;
    });
    return { at: latestHistory.at, moved, same };
  })();
  // 座席そのものを名前の逆順に整列する（名前順整列の逆向き版。名簿自体を逆順にする操作とは別で、名簿の入力順は変えない）
  const arrangeByNameDesc = () => {
    setArrangement([...names].sort((a, b) => b.localeCompare(a, "ja")));
    setPins([]);
    setSwapSel(null);
    setMode("none");
    setPrevSeats(null);
    setNotice("名前の逆順に並べ替えました");
  };
  return (
    <div className={ROOT}>
      <Head icon="armchair" title={t("席替えメーカー")} sub={t("名簿から座席表をシャッフル作成")} acc="sky" />
      <p className="text-xs text-slate-500 dark:text-slate-400">{t("名前を1行に1人ずつ書いて、列数を決めてシャッフルすると座席表ができます。並びはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("人数")} v={`${names.length}${t("人")}`} acc="sky" />
        <Kpi k={t("列数")} v={`${safeCols}${t("列")}`} acc="sky" />
        <Kpi k={t("行数")} v={`${rows}${t("行")}`} acc="sky" />
      </div>
      {seatMoveStats && (seatMoveStats.moved > 0 || seatMoveStats.same > 0) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 px-3 py-2 text-sm ring-1 ring-slate-300 dark:ring-slate-700">
          <span>{t("過去の並び")}（{seatMoveStats.at}）と比べて：席が変わった {seatMoveStats.moved}{t("人")}／変わっていない {seatMoveStats.same}{t("人")}</span>
        </div>
      )}
      <label className={LBL}>{t("名前リスト（1行に1人）")}
        <textarea className={`${IN} min-h-28 w-full`} value={input} onChange={(e) => setInput(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={BTN2} onClick={sortNames}>{t("名前順に並べ替え")}</button>
        <button className={BTN2} onClick={tidyRoster} disabled={rosterTidy}>名簿の空行を除く</button>
        <button className={BTN2} onClick={reverseRoster} disabled={names.length < 2}>{t("名簿を逆順にする")}</button>
        <button className={BTN2} onClick={dedupeNames}>{t("重複を除く")}</button>
        <button className={BTN2} onClick={addEmptySeat}>{t("空席を追加")}{emptyCount > 0 ? `（${emptyCount}${t("席")}）` : ""}</button>
        {emptyCount > 0 && <button className={BTN2} onClick={removeEmptySeats}>{t("空席をすべて除く")}（{emptyCount}{t("席")}）</button>}
        <button className={BTN2} onClick={clearRoster} disabled={input === ""}>{t("名簿を消す")}</button>
        <button className={BTN2} onClick={restoreSampleRoster}>{t("サンプルに戻す")}</button>
        {rosterUndo !== null && input !== rosterUndo && <button className={BTN2} onClick={undoRoster}>{t("名簿を消す")}／{t("サンプルに戻す")}を{t("元に戻す")}</button>}
        {names.length > 0 && <CopyBtn text={names.join("\n")} label={t("名簿をコピー")} />}
        {names.length > 0 && <CopyBtn text={names.map((n, idx) => `${idx + 1}：${n}`).join("\n")} label={`番号付き${t("名簿をコピー")}`} />}
        {names.length > 0 && <button className={BTN2} onClick={() => saveTextFile("seating-names.txt", names.join("\n"))}>名簿を{t("ファイル保存")}</button>}
        {names.length > 0 && <button className={BTN2} onClick={() => saveTextFile("seating-names-numbered.txt", names.map((n, idx) => `${idx + 1}：${n}`).join("\n"))}>番号付き名簿を{t("ファイル保存")}</button>}
        {names.length > 0 && <button className={BTN2} onClick={() => saveTextFile("seating-names.csv", toCsv([[t("番号"), t("名前")], ...names.map((n, idx) => [String(idx + 1), n])]), "text/csv")}>名簿を{t("CSV保存")}</button>}
        {dupNames.length > 0 && <span className="text-sm text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> {t("同じ名前があります")}：{[...new Set(dupNames)].join("、")}</span>}
        {emptyCount > 0 && <span className="text-sm text-slate-500 dark:text-slate-400">実人数 {names.length - emptyCount}{t("人")}（{t("人数")}には空席 {emptyCount}{t("席")}を含む）</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className={LBL}>{t("列数")}
          <input className={`${IN} w-20`} type="number" min={1} max={10} value={cols} onChange={(e) => setCols(parseInt(e.target.value) || 1)} />
        </label>
        <button className={BTN2} onClick={autoCols}>{t("おすすめ列数")}</button>
        <button className={BTN} onClick={shuffle} disabled={names.length < 2}>{<I18nText jp={"シャッフル"} />}</button>
        <button className={BTN2} onClick={shuffleWithinRows} disabled={names.length < 2 || safeCols < 2}>行の中だけでシャッフル</button>
        <button className={BTN2} onClick={shuffleWithinCols} disabled={names.length < 2 || rows < 2}>列の中だけでシャッフル</button>
        <button className={BTN2} onClick={shuffleDeranged} disabled={names.length < 2}>前回と違う席にシャッフル</button>
        <button className={BTN2} onClick={pickRandomPerson} disabled={seats.filter((n) => n !== "（空席）").length === 0}>1人をランダムに選ぶ</button>
        <button className={BTN2} onClick={pickRandomPair} disabled={new Set(seats.filter((n) => n !== "（空席）")).size < 2}>2人をランダムに選ぶ</button>
        <button className={BTN2} onClick={pickRandomTrio} disabled={new Set(seats.filter((n) => n !== "（空席）")).size < 3}>3人をランダムに選ぶ</button>
        <button className={BTN2} onClick={pickRandomQuad} disabled={new Set(seats.filter((n) => n !== "（空席）")).size < 4}>4人をランダムに選ぶ</button>
        <button className={BTN2} onClick={pickRandomQuint} disabled={new Set(seats.filter((n) => n !== "（空席）")).size < 5}>5人をランダムに選ぶ</button>
        <button className={BTN2} onClick={pickRandomSix} disabled={new Set(seats.filter((n) => n !== "（空席）")).size < 6}>6人をランダムに選ぶ</button>
        {pickedName && seats.includes(pickedName) && <button className={BTN2} onClick={() => { setPickedName(""); setNotice(""); }}>選んだ人をクリア（{pickedName}）</button>}
        {pickedPair.length === 2 && pickedPair.every((n) => seats.includes(n)) && <button className={BTN2} onClick={() => { setPickedPair([]); setNotice(""); }}>選んだペアをクリア（{pickedPair.join("・")}）</button>}
        {pickedTrio.length === 3 && pickedTrio.every((n) => seats.includes(n)) && <button className={BTN2} onClick={() => { setPickedTrio([]); setNotice(""); }}>選んだ3人をクリア（{pickedTrio.join("・")}）</button>}
        {pickedQuad.length === 4 && pickedQuad.every((n) => seats.includes(n)) && <button className={BTN2} onClick={() => { setPickedQuad([]); setNotice(""); }}>選んだ4人をクリア（{pickedQuad.join("・")}）</button>}
        {pickedQuint.length === 5 && pickedQuint.every((n) => seats.includes(n)) && <button className={BTN2} onClick={() => { setPickedQuint([]); setNotice(""); }}>選んだ5人をクリア（{pickedQuint.join("・")}）</button>}
        {pickedSix.length === 6 && pickedSix.every((n) => seats.includes(n)) && <button className={BTN2} onClick={() => { setPickedSix([]); setNotice(""); }}>選んだ6人をクリア（{pickedSix.join("・")}）</button>}
        {/* ランダム選出の結果コピー（選出結果は notice の一文でしか残らず、当番・発表者が決まったことを連絡文へそのまま渡せなかった。名前と席番号を一緒に出す） */}
        {pickedName && seats.includes(pickedName) && <CopyBtn text={`${pickedName}（${seats.indexOf(pickedName) + 1}${t("席")}）`} />}
        {pickedPair.length === 2 && pickedPair.every((n) => seats.includes(n)) && <CopyBtn text={pickedPair.map((n) => `${n}（${seats.indexOf(n) + 1}${t("席")}）`).join("・")} />}
        {pickedTrio.length === 3 && pickedTrio.every((n) => seats.includes(n)) && <CopyBtn text={pickedTrio.map((n) => `${n}（${seats.indexOf(n) + 1}${t("席")}）`).join("・")} />}
        {pickedQuad.length === 4 && pickedQuad.every((n) => seats.includes(n)) && <CopyBtn text={pickedQuad.map((n) => `${n}（${seats.indexOf(n) + 1}${t("席")}）`).join("・")} />}
        {pickedQuint.length === 5 && pickedQuint.every((n) => seats.includes(n)) && <CopyBtn text={pickedQuint.map((n) => `${n}（${seats.indexOf(n) + 1}${t("席")}）`).join("・")} />}
        {pickedSix.length === 6 && pickedSix.every((n) => seats.includes(n)) && <CopyBtn text={pickedSix.map((n) => `${n}（${seats.indexOf(n) + 1}${t("席")}）`).join("・")} />}
        {pickedIdx.length > 0 && <button className={allPickedPinned ? BTN : BTN2} aria-pressed={allPickedPinned} onClick={togglePinPicked}>{allPickedPinned ? "選んだ人の固定を外す" : "選んだ人を固定"}（{pickedIdx.length}{t("席")}）</button>}
        {prevSeats !== null && prevSeats.length === seats.length && prevSeats.some((n, idx) => n !== seats[idx]) && <button className={BTN2} onClick={() => { setArrangement(prevSeats); setPrevSeats(null); setSwapSel(null); setNotice(t("シャッフルを取り消しました")); }}>{t("シャッフル")}を{t("元に戻す")}</button>}
        <button className={BTN2} onClick={arrangeByName} disabled={names.length < 2}>{t("名前順に並べ替え")}</button>
        <button className={BTN2} onClick={arrangeByNameDesc} disabled={names.length < 2}>{t("名前順に並べ替え")}（逆順）</button>
        <button className={BTN2} onClick={resetToRoster} disabled={names.length === 0 || isRosterOrder}>{t("名簿順に戻す")}</button>
        <button className={BTN2} onClick={syncRosterToSeats} disabled={names.length === 0 || isRosterOrder}>{t("名簿を現在の並びに合わせる")}</button>
        <button className={BTN2} onClick={mirrorRows} disabled={names.length < 2}>{t("左右反転")}</button>
        <button className={BTN2} onClick={flipRows} disabled={names.length < 2 || rows < 2}>{t("前後反転")}</button>
        <button className={BTN2} onClick={swapFirstLastRows} disabled={names.length < 2 || rows < 2 || seats.length % safeCols !== 0}>1行目と最終行を入れ替え</button>
        <button className={BTN2} onClick={swapFirstLastCols} disabled={names.length < 2 || safeCols < 2 || seats.length % safeCols !== 0}>1列目と最終列を入れ替え</button>
        <button className={BTN2} onClick={rotateSeats} disabled={names.length < 2}>{t("180度回転")}</button>
        <button className={BTN2} onClick={shiftRowsDown} disabled={names.length < 2 || rows < 2}>行を1つ下へずらす</button>
        <button className={BTN2} onClick={shiftRowsUp} disabled={names.length < 2 || rows < 2}>行を1つ上へずらす</button>
        <button className={BTN2} onClick={shiftColsRight} disabled={names.length < 2 || safeCols < 2}>列を1つ右へずらす</button>
        <button className={BTN2} onClick={shiftColsLeft} disabled={names.length < 2 || safeCols < 2}>列を1つ左へずらす</button>
        <button className={BTN2} onClick={rotateSeatsByOne} disabled={names.length < 2}>全体を1席分ずらす</button>
        <button className={BTN2} onClick={rotateSeatsBackByOne} disabled={names.length < 2}>全体を1席分戻す</button>
        <button className={BTN2} onClick={transposeSeats} disabled={!canTranspose}>{t("行と列を入れ替え")}</button>
        {padNeed > 0 && <button className={BTN2} onClick={padRectangle}>長方形に{t("空席を追加")}（{padNeed}{t("席")}）</button>}
        {emptyCount > 0 && <button className={BTN2} onClick={collectEmptyToEnd} disabled={allEmptyAtEnd}>空席を末尾に集める（{emptyCount}{t("席")}）</button>}
        {emptyCount > 0 && <button className={BTN2} onClick={collectEmptyToStart} disabled={allEmptyAtStart}>空席を先頭に集める（{emptyCount}{t("席")}）</button>}
        <button className={BTN2} onClick={save} disabled={names.length === 0}>{t("現在の並びを保存")}</button>
        <button className={mode === "swap" ? BTN : BTN2} onClick={() => { setMode(mode === "swap" ? "none" : "swap"); setSwapSel(null); }}>{t("席の入れ替え")}</button>
        <button className={mode === "pin" ? BTN : BTN2} onClick={() => setMode(mode === "pin" ? "none" : "pin")}>{t("席の固定")}</button>
        {seats.length > 0 && <button className={BTN2} onClick={invertPins}>固定を反転（{pins.length}{t("席")}→{seats.length - pins.filter((p) => p < seats.length).length}{t("席")}）</button>}
        {emptyIdx.length > 0 && <button className={allEmptyPinned ? BTN : BTN2} aria-pressed={allEmptyPinned} onClick={togglePinEmpty}>{allEmptyPinned ? t("空席の固定を外す") : t("空席を固定")}（{emptyIdx.length}{t("席")}）</button>}
        {seats.length > 0 && <button className={allFirstRowPinned ? BTN : BTN2} aria-pressed={allFirstRowPinned} onClick={togglePinFirstRow}>{allFirstRowPinned ? t("1行目の固定を外す") : t("1行目を固定")}（{firstRowIdx.length}{t("席")}）</button>}
        {rows >= 2 && <button className={allLastRowPinned ? BTN : BTN2} aria-pressed={allLastRowPinned} onClick={togglePinLastRow}>{allLastRowPinned ? t("最終行の固定を外す") : t("最終行を固定")}（{lastRowIdx.length}{t("席")}）</button>}
        {safeCols >= 2 && firstColIdx.length > 0 && <button className={allFirstColPinned ? BTN : BTN2} aria-pressed={allFirstColPinned} onClick={togglePinFirstCol}>{allFirstColPinned ? "1列目の固定を外す" : "1列目を固定"}（{firstColIdx.length}{t("席")}）</button>}
        {safeCols >= 2 && lastColIdx.length > 0 && <button className={allLastColPinned ? BTN : BTN2} aria-pressed={allLastColPinned} onClick={togglePinLastCol}>{allLastColPinned ? "最終列の固定を外す" : "最終列を固定"}（{lastColIdx.length}{t("席")}）</button>}
        {seats.length > 0 && oddSeatIdx.length > 0 && <button className={allOddPinned ? BTN : BTN2} aria-pressed={allOddPinned} onClick={togglePinOddSeats}>{allOddPinned ? "奇数席の固定を外す" : "奇数席を固定"}（{oddSeatIdx.length}{t("席")}）</button>}
        {seats.length > 0 && evenSeatIdx.length > 0 && <button className={allEvenPinned ? BTN : BTN2} aria-pressed={allEvenPinned} onClick={togglePinEvenSeats}>{allEvenPinned ? "偶数席の固定を外す" : "偶数席を固定"}（{evenSeatIdx.length}{t("席")}）</button>}
        <button className={big ? BTN : BTN2} onClick={() => setBig(!big)}>{t("大きく表示")}</button>
        <button className={showPos ? BTN : BTN2} aria-pressed={showPos} onClick={() => setShowPos(!showPos)}>{t("行・列を表示")}</button>
        <CopyBtn text={arrangementText()} label={t("座席表をコピー")} />
        {seats.length > 0 && <CopyBtn text={arrangementNumberedText()} label={t("番号付き座席表をコピー")} />}
        {seats.length > 0 && <CopyBtn text={seatPositionText()} label={`名前から席を探す一覧をコピー`} />}
        {seats.length > 0 && <CopyBtn text={seatPositionByNameText()} label={`${t("名前順")}の席一覧をコピー`} />}
        {seats.length > 0 && <CopyBtn text={seatPositionByNameDescText()} label="名前の逆順の席一覧をコピー" />}
        {emptyCount > 0 && <CopyBtn text={emptySeatPositionText()} label="空席の位置一覧をコピー" />}
        <button className={BTN2} onClick={() => saveTextFile("seating.txt", arrangementText())}>{t("ファイル保存")}</button>
        {seats.length > 0 && <button className={BTN2} onClick={() => saveTextFile("seating-numbered.txt", arrangementNumberedText())}>番号付きで{t("ファイル保存")}</button>}
        <button className={BTN2} onClick={() => saveTextFile("seating.csv", toCsv(Array.from({ length: rows }, (_, r) => { const row = seats.slice(r * safeCols, (r + 1) * safeCols); while (row.length < safeCols) row.push(""); return row; })), "text/csv")}>{t("CSV保存")}</button>
        {/* 席位置の一覧をCSVで保存する（座席表CSVはグリッド形式で、名前から席番号・行・列を表計算で並べ替え・検索する用途には向かなかった。席位置コピーの内容を1人1行の表形式でも渡せるようにする） */}
        {seats.length > 0 && <button className={BTN2} onClick={() => saveTextFile("seating-positions.csv", toCsv([[t("名前"), t("席"), t("行"), t("列")], ...seats.map((n, idx) => [n, String(idx + 1), String(Math.floor(idx / safeCols) + 1), String((idx % safeCols) + 1)])]), "text/csv")}>席位置一覧を{t("CSV保存")}</button>}
        {savedAt && <span className="text-xs text-slate-500 dark:text-slate-400">{t("保存済み")}：{savedAt}</span>}
        {notice && <span className="text-sm text-emerald-300">{notice}</span>}
      </div>
      {mode === "swap" && <div className="text-xs text-sky-300">{t("入れ替えたい2席を順に押してください")}</div>}
      {mode === "pin" && <div className="text-xs text-sky-300">{t("押した席を固定します。固定した席はシャッフルで動きません")}</div>}
      {pins.length > 0 && <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">{t("固定中")} {pins.length}{t("席")} <CopyBtn text={[...pins].filter((idx) => idx < seats.length).sort((a, b) => a - b).map((idx) => `${seats[idx]}（${idx + 1}${t("席")}・${Math.floor(idx / safeCols) + 1}${t("行")}${(idx % safeCols) + 1}${t("列")}）`).join("\n")} label="固定席をコピー" /> <button className={BTN2} onClick={() => setPins([])}>{t("固定を全て外す")}</button></div>}
      <div className="flex flex-wrap items-center gap-2">
        <input className={`${IN} flex-1`} value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("名前で席を探す")} aria-label={t("名前で席を探す")} />
        {findQuery && (
          <span className="text-sm text-slate-500 dark:text-slate-400">
            {findMatches.length}{t("件")}{findMatches.length > 0 ? `：${findMatches.map((m) => `${m.n}（${m.idx + 1}${t("席")}・${Math.floor(m.idx / safeCols) + 1}${t("行")}${(m.idx % safeCols) + 1}${t("列")}）`).join("、")}` : ""}
          </span>
        )}
        {findMatches.length > 0 && <button className={allFindPinned ? BTN : BTN2} aria-pressed={allFindPinned} onClick={togglePinFind}>{allFindPinned ? t("検索結果の固定を外す") : t("検索結果を固定")}（{findMatches.length}{t("件")}）</button>}
        {findMatches.length > 0 && <CopyBtn text={findMatches.map((m) => `${m.n}（${m.idx + 1}${t("席")}・${Math.floor(m.idx / safeCols) + 1}${t("行")}${(m.idx % safeCols) + 1}${t("列")}）`).join("\n")} label={t("検索結果をコピー")} />}
        {findQuery && <button className="text-rose-400" aria-label={t("検索をクリア")} onClick={() => setFind("")}><LucideGlyph name="x" size={13} /></button>}
      </div>
      <div className="rounded-2xl bg-slate-700 px-3 py-2 text-center text-sm font-semibold tracking-widest">{<I18nText jp={"黒板 ／ 前方"} />}</div>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${safeCols}, minmax(0, 1fr))` }}>
        {seats.map((n, idx) => {
          const isMatch = !!findQuery && n.includes(findQuery);
          const isPicked = (!!pickedName && n === pickedName) || pickedPair.includes(n) || pickedTrio.includes(n) || pickedQuad.includes(n) || pickedQuint.includes(n) || pickedSix.includes(n);
          return (
          <button key={`${n}-${idx}`} onClick={() => seatClick(idx)} className={`rounded-2xl bg-slate-100 dark:bg-slate-800/60 px-2 py-3 text-center ring-1 ${isPicked ? "bg-amber-500/25 ring-amber-400 outline outline-2 outline-amber-400" : isMatch ? "ring-emerald-400 outline outline-2 outline-emerald-400" : pins.includes(idx) ? "ring-amber-400" : "ring-slate-300 dark:ring-slate-700"} ${swapSel === idx ? "outline outline-2 outline-sky-400" : ""}`}>
            <div className="text-[10px] text-slate-500">{idx + 1}{pins.includes(idx) ? <> <LucideGlyph name="map-pin" size={9} /></> : ""}{isPicked ? <> <LucideGlyph name="star" size={9} color="#f59e0b" /></> : ""}</div>
            {showPos && <div className="text-[10px] text-slate-500">{Math.floor(idx / safeCols) + 1}{t("行")}{(idx % safeCols) + 1}{t("列")}</div>}
            <div className={`truncate font-medium ${big ? "text-xl" : "text-sm"}`}>{n}</div>
          </button>
          );
        })}
        {seats.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("名前を入力してください。")}</p>}
      </div>
      {(history.length > 0 || (histClearUndo !== null && histClearUndo.length > 0)) && (
        <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
          <div className="flex flex-wrap items-center gap-2">
            <div className={`${SECT} flex-1`}>{t("過去の並び")}（{history.length}{t("件")}）</div>
            <button className={BTN2} onClick={() => {
              const allRows: string[][] = [];
              history.forEach((h) => {
                allRows.push([h.at, `${h.cols}${t("列")}`, `${h.seats.length}${t("人")}`]);
                for (let r = 0; r * h.cols < h.seats.length; r++) { const row = h.seats.slice(r * h.cols, (r + 1) * h.cols); while (row.length < h.cols) row.push(""); allRows.push(row); }
              });
              saveTextFile("seating-history-all.csv", toCsv(allRows), "text/csv");
            }}>{t("すべて")}{t("CSV保存")}</button>
            <button className={BTN2} onClick={() => {
              const blocks: string[] = [];
              history.forEach((h) => {
                const lines: string[] = [`${h.at}（${h.cols}${t("列")}・${h.seats.length}${t("人")}）`];
                for (let r = 0; r * h.cols < h.seats.length; r++) lines.push(h.seats.slice(r * h.cols, (r + 1) * h.cols).join(" | "));
                blocks.push(lines.join("\n"));
              });
              saveTextFile("seating-history-all.txt", blocks.join("\n\n"));
            }}>{t("すべて")}{t("ファイル保存")}</button>
            {histDeleteUndo && <button className={BTN2} onClick={undoDeleteHistory}>{t("元に戻す")}（{histDeleteUndo.entry.at}）</button>}
            {histClearUndo && histClearUndo.length > 0 && <button className={BTN2} onClick={undoClearHistory}>{t("元に戻す")}（{histClearUndo.length}{t("件")}）</button>}
            {history.length > 0 && <button className={BTN2} onClick={() => { setHistClearUndo(history); setHistory([]); }}>履歴を全て消す</button>}
          </div>
          <div className="mt-1 flex flex-col gap-1">
            {history.map((h, i) => {
              const hText = () => {
                const lines: string[] = [];
                for (let r = 0; r * h.cols < h.seats.length; r++) lines.push(h.seats.slice(r * h.cols, (r + 1) * h.cols).join(" | "));
                return lines.join("\n");
              };
              // 過去の並びも現在の座席表と同じ番号付き形式でコピーできるようにする（履歴の通常コピーとは別。保存済みの並びを連絡文へ貼るとき用）
              const hNumberedText = () => {
                const lines: string[] = [];
                for (let r = 0; r * h.cols < h.seats.length; r++) lines.push(h.seats.slice(r * h.cols, (r + 1) * h.cols).map((n, c) => `${r * h.cols + c + 1}${t("席")}：${n}`).join(" | "));
                return lines.join("\n");
              };
              // 過去の並びも現在の座席表と同じ「名前から席を探す一覧」（1人1行で名前＋席番号・行・列）でコピーできるようにする（履歴には通常コピー・番号付きコピーしかなく、保存済みの並びで「○○さんはどこだった？」を名前で探して連絡文へ貼る手段がなかった。列数はその履歴の cols を使う）
              const hPositionText = () => h.seats.map((n, idx) => `${n}（${idx + 1}${t("席")}・${Math.floor(idx / h.cols) + 1}${t("行")}${(idx % h.cols) + 1}${t("列")}）`).join("\n");
              // 過去の並びも名前順に並べた席位置の一覧でコピーできるようにする（現在の座席表には名前順版があるが履歴側は席順版のみで、保存済みの並びを出席簿順に点呼・確認しながら連絡文へ貼れなかった。同名は席番号の小さい順）
              const hPositionByNameText = () => h.seats.map((n, idx) => ({ n, idx })).sort((a, b) => a.n.localeCompare(b.n, "ja") || a.idx - b.idx).map(({ n, idx }) => `${n}（${idx + 1}${t("席")}・${Math.floor(idx / h.cols) + 1}${t("行")}${(idx % h.cols) + 1}${t("列")}）`).join("\n");
              // 過去の並びも名前の逆順に並べた席位置の一覧でコピーできるようにする（現在の座席表には名前順・逆順の両方があるが履歴側は名前順のみで、保存済みの並びを出席簿の後ろから点呼・確認しながら連絡文へ貼れなかった。同名は席番号の小さい順で名前順版と統一する）
              const hPositionByNameDescText = () => h.seats.map((n, idx) => ({ n, idx })).sort((a, b) => b.n.localeCompare(a.n, "ja") || a.idx - b.idx).map(({ n, idx }) => `${n}（${idx + 1}${t("席")}・${Math.floor(idx / h.cols) + 1}${t("行")}${(idx % h.cols) + 1}${t("列")}）`).join("\n");
              // 過去の並びも空席の位置だけを抜き出した一覧でコピーできるようにする（現在の座席表には空席位置コピーがあるが履歴側には無く、保存済みの並びで空き席がどこだったかを欠席・空き席の連絡へ渡す手段がなかった。列数はその履歴の cols を使う。空席が無い履歴ではボタン自体を出さない）
              const hEmptyPositionText = () => h.seats.map((n, idx) => ({ n, idx })).filter((x) => x.n === "（空席）").map(({ idx }) => `${idx + 1}${t("席")}・${Math.floor(idx / h.cols) + 1}${t("行")}${(idx % h.cols) + 1}${t("列")}`).join("\n");
              return (
              <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="flex-1 text-xs text-slate-500 dark:text-slate-400">{h.at}（{h.cols}{t("列")}・{h.seats.length}{t("人")}）</span>
                <span className="w-full truncate text-xs text-slate-500 dark:text-slate-400" title={h.seats.join("、")}>{h.seats.slice(0, h.cols).join(" | ")}{h.seats.length > h.cols ? " …" : ""}</span>
                <CopyBtn text={hText()} />
                <CopyBtn text={hNumberedText()} label={`番号付き${t("コピー")}`} />
                <CopyBtn text={hPositionText()} label="名前から席を探す一覧をコピー" />
                <CopyBtn text={hPositionByNameText()} label={`${t("名前順")}の席一覧をコピー`} />
                <CopyBtn text={hPositionByNameDescText()} label="名前の逆順の席一覧をコピー" />
                {h.seats.includes("（空席）") && <CopyBtn text={hEmptyPositionText()} label="空席の位置一覧をコピー" />}
                <button className={BTN2} onClick={() => saveTextFile("seating-history.txt", hText())}>{t("ファイル保存")}</button>
                <button className={BTN2} onClick={() => saveTextFile("seating-history-numbered.txt", hNumberedText())}>番号付きで{t("ファイル保存")}</button>
                <button className={BTN2} onClick={() => saveTextFile("seating-history.csv", toCsv(Array.from({ length: Math.ceil(h.seats.length / h.cols) || 0 }, (_, r) => { const row = h.seats.slice(r * h.cols, (r + 1) * h.cols); while (row.length < h.cols) row.push(""); return row; })), "text/csv")}>{t("CSV保存")}</button>
                {/* 過去の並びも席位置の一覧をCSVで保存できるようにする（現在の座席表には席位置一覧CSVがあるが履歴側はグリッドCSVのみで、保存済みの並びを名前・席番号・行・列の表として並べ替え・検索する用途に渡せなかった。列数はその履歴の cols を使う） */}
                <button className={BTN2} onClick={() => saveTextFile("seating-history-positions.csv", toCsv([[t("名前"), t("席"), t("行"), t("列")], ...h.seats.map((n, idx) => [n, String(idx + 1), String(Math.floor(idx / h.cols) + 1), String((idx % h.cols) + 1)])]), "text/csv")}>席位置一覧を{t("CSV保存")}</button>
                <button className={BTN2} onClick={() => { setInput(h.seats.join("\n")); setArrangement(h.seats); setCols(h.cols); setPins([]); setNotice(t("過去の並びを呼び出しました")); }}>{t("呼び出す")}</button>
                <button className="text-rose-400" aria-label={`過去の並び（${h.at}）を削除`} onClick={() => { setHistDeleteUndo({ entry: h, index: i }); setHistory((p) => p.filter((_, j) => j !== i)); }}><LucideGlyph name="x" size={13} /></button>
              </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
