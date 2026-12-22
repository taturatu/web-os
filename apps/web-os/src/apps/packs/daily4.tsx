import { useEffect, useMemo, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal, yen, AppHeader, Tabs, Switch, SEL } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily4";
import { I18nText } from "../../components/I18nText";

/* ---------- daily4 共通の小さな部品（このファイル内専用） ---------- */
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
function fmtAmount(n: number): string {
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? String(r) : String(r);
}
// 残り分数を「2時間5分」「45分」のように読む（60分未満は分のみ、ちょうどの時間は時間のみ）
function fmtRemain(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h <= 0) return `${m}${t("分")}`;
  return m > 0 ? `${h}${t("時間")}${m}${t("分")}` : `${h}${t("時間")}`;
}
// 残り秒数を「1時間5分6秒」「12分34秒」「34秒」のように読む（次の発車までのカウントダウン用。分単位表示では直前の1分が長く感じるため、秒まで出す）
function fmtRemainSec(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}${t("時間")}${m}${t("分")}${s}${t("秒")}`;
  if (m > 0) return `${m}${t("分")}${s}${t("秒")}`;
  return `${s}${t("秒")}`;
}

/* ---------------- 発車ボード ---------------- */
export interface DepartureItem { id: number; time: string; line: string; dest: string; memo: string; fav?: boolean }
function minutesOf(time: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!m) return null;
  const h = parseInt(m[1]), mi = parseInt(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}
export function DeparturesApp() {
  const [items, setItems] = useLocal<DepartureItem[]>("webos.departures.items", [
    { id: 1, time: "07:42", line: "西鉄天神大牟田線", dest: "福岡（天神）行き", memo: "西鉄久留米駅から" },
    { id: 2, time: "08:05", line: "JR鹿児島本線", dest: "博多行き", memo: "JR久留米駅から" },
  ]);
  const [now, setNow] = useState(() => new Date());
  const [time, setTime] = useState("09:00");
  const [line, setLine] = useState("");
  const [dest, setDest] = useState("");
  const [memo, setMemo] = useState("");
  const [query, setQuery] = useState("");
  const [todayOnly, setTodayOnly] = useState(false);
  // あと1時間以内に発車する便だけに絞り込む表示トグル（急いでいる時に直近の便だけを見たいとき用）
  const [withinHour, setWithinHour] = useState(false);
  // あと30分以内に発車する便だけに絞り込む表示トグル（1時間以内よりさらに絞って、今すぐ出るべき便だけを見たいとき用。1時間以内と併用できる）
  const [within30, setWithin30] = useState(false);
  // あと15分以内に発車する便だけに絞り込む表示トグル（「まもなく」強調の15分と揃え、家を出る直前に本当に迫った便だけを見たいとき用。他の時間絞り込みと併用できる）
  const [within15, setWithin15] = useState(false);
  // メモが入っている便だけに絞り込む表示トグル（乗り換え注意などメモ付きの便だけを確認したいとき用。他の絞り込みと併用できる）
  const [memoOnly, setMemoOnly] = useState(false);
  // メモが入っていない便だけに絞り込む表示トグル（メモありだけとは逆方向で、乗り換え注意などを書き忘れている便を探して埋めたいとき用。両方は同時にオンにしない）
  const [noMemoOnly, setNoMemoOnly] = useState(false);
  // 行き先が入っていない便だけに絞り込む表示トグル（行き先を書き忘れている便を探して埋めたいとき用。他の絞り込みと併用できる）
  const [noDestOnly, setNoDestOnly] = useState(false);
  // 行き先が入っている便だけに絞り込む表示トグル（行き先なしだけとは逆方向で、行き先が決まっている便だけを確認したいとき用。両方は同時にオンにしない）
  const [hasDestOnly, setHasDestOnly] = useState(false);
  // 明日に回った便だけに絞り込む表示トグル（「今日の便だけ」とは逆方向で、翌朝の便を確認したいとき用。両方は同時にオンにしない）
  const [tomorrowOnly, setTomorrowOnly] = useState(false);
  // 次の発車（残り時間が一番短い便）だけに絞り込む表示トグル（出発直前に直近の1便だけへ集中したいとき用。他の絞り込みと併用できる）
  const [nextOnly, setNextOnly] = useState(false);
  // お気に入りの便だけに絞り込む表示トグル（毎朝使う便など、よく乗る便だけをすぐ確認したいとき用。他の絞り込みと併用できる）
  const [favOnlyDep, setFavOnlyDep] = useState(false);
  // お気に入りでない便だけに絞り込む表示トグル（お気に入りだけとは逆方向で、まだ印を付けていない便を探して整理したいとき用。両方は同時にオンにしない）
  const [noFavOnlyDep, setNoFavOnlyDep] = useState(false);
  // 家を出る目安の余裕時間（分）。次の発車時刻からこの分だけ早い時刻を「家を出る目安」としてバナーに出す（駅までの移動や支度の余裕を人によって変えられるようにする。人によってほぼ固定の値なので、端末に保存して再読み込みでも戻らないようにする）
  const [leadMin, setLeadMin] = useLocal<number>("webos.departures.leadMin", 10);
  // 一覧の並び替え（「次の発車」の計算は残り時間順のまま、表示順だけを時刻順にも切り替えられるようにする）
  const [boardSort, setBoardSort] = useState<"remain" | "remainDesc" | "time" | "line" | "dest" | "fav">("remain");
  const [copiedBoard, setCopiedBoard] = useState(false);
  const [copiedShown, setCopiedShown] = useState(false);
  const [copiedNext, setCopiedNext] = useState(false);
  const [copiedLeave, setCopiedLeave] = useState(false);
  const [copiedNextByLine, setCopiedNextByLine] = useState(false);
  const [copiedSecondNext, setCopiedSecondNext] = useState(false);
  const [copiedLastToday, setCopiedLastToday] = useState(false);
  // 便ごとのコピーのフィードバック表示用（どの便をコピーしたか）
  const [copiedDepId, setCopiedDepId] = useState<number | null>(null);
  // 登録済みの便のその場編集用（削除して登録し直さなくても時刻・行き先の typo を直せるようにする）
  // 直前に削除した便（誤って消したときに1件だけ元に戻せるように保持する）
  const [lastDeleted, setLastDeleted] = useState<DepartureItem | null>(null);
  const [editId, setEditId] = useState<number | null>(null);
  const [editTime, setEditTime] = useState("");
  const [editLine, setEditLine] = useState("");
  const [editDest, setEditDest] = useState("");
  const [editMemo, setEditMemo] = useState("");
  // 1秒ごとに現在時刻を更新して残り分数と秒単位のカウントダウンを再計算する
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const withRemain = useMemo(() => items.map((i) => {
    const dep = minutesOf(i.time);
    if (dep === null) return { ...i, remain: null as number | null, tomorrow: false };
    const tomorrow = dep <= nowMin;
    return { ...i, remain: tomorrow ? dep + 1440 - nowMin : dep - nowMin, tomorrow };
  }).sort((a, b) => (a.remain ?? Number.MAX_SAFE_INTEGER) - (b.remain ?? Number.MAX_SAFE_INTEGER)), [items, nowMin]);
  const next = withRemain.find((i) => i.remain !== null) ?? null;
  // 次の発車までの秒単位の残り時間（分単位の remain では直前の1分間ずっと「あと1分」のままになるため、秒まで数えられるようにする。過ぎていたら翌日の便として24時間で回す）
  const nowSecTotal = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const nextDepSec = next ? minutesOf(next.time) : null;
  const nextSecRemain = nextDepSec !== null ? (() => { let s = nextDepSec * 60 - nowSecTotal; if (s < 0) s += 86400; return s; })() : null;
  // 家を出る目安の時刻（次の発車時刻から余裕時間を引いた時刻。0時をまたぐ場合は24時間で回す）
  const nextDepMin = next ? minutesOf(next.time) : null;
  const leaveTime = nextDepMin !== null ? (() => { const m = ((nextDepMin - leadMin) % 1440 + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; })() : null;
  // 登録済みの路線名の一覧（重複なし）。チップを押すとその路線名を検索欄へ入れて絞り込めるようにする（自由入力しなくても路線単位で見られるようにする）
  const lineNames = [...new Set(items.map((i) => i.line).filter(Boolean))];
  // 登録済みの行き先の一覧（重複なし）。追加・編集フォームの入力候補（datalist）に使い、行き先の表記ゆれを防ぐ
  const destNames = [...new Set(items.map((i) => i.dest).filter(Boolean))];
  // 登録済みのメモの一覧（重複なし）。路線名・行き先と同じく追加・編集フォームの入力候補（datalist）に使い、「西鉄久留米駅から」のような乗り場メモの表記ゆれを防ぐ
  const memoNames = [...new Set(items.map((i) => i.memo).filter(Boolean))];
  // 路線ごとの次の発車（withRemain は残り時間順なので、各路線で最初に現れた便がその路線の次の便。複数路線を使い分ける人が、路線ごとに直近の便を並べて比べられるようにする）
  const nextByLine = lineNames.flatMap((ln) => { const f = withRemain.find((i) => i.line === ln && i.remain !== null); return f ? [f] : []; });
  // 便ごとの「前の便からの間隔」（残り時間順に並べたときの直前の便との差。バナーでは次の便→次の次の便の間隔しか出ないため、3本目以降の便でも乗り継ぎ・待ち時間の感覚が一覧で掴めるようにする。同着の便は間隔0として出さない）
  const gapById = new Map<number, number>();
  { let prevRemain: number | null = null; for (const i of withRemain) { if (i.remain === null) continue; if (prevRemain !== null && i.remain > prevRemain) gapById.set(i.id, i.remain - prevRemain); prevRemain = i.remain; } }
  // 次の次の発車（次の便を逃したときの保険として、バナーで2本先まで見られるようにする）
  const secondNext = withRemain.filter((i) => i.remain !== null)[1] ?? null;
  // 今日の最後の便（今日中に発車する便の中で残り時間が一番長い便。これを逃すと今日はもう無い、という終電感覚で確認できるようにバナーに出す）
  const lastToday = [...withRemain].reverse().find((i) => !i.tomorrow && i.remain !== null) ?? null;
  // 路線・行き先・メモ・時刻の部分一致で一覧を絞り込む（「次の発車」の計算は全件が対象のまま）
  const q = query.trim();
  // 「今日の便だけ」がオンのときは、明日に回った便を一覧から外す（絞り込み検索と併用できる）
  const shownRemain = withRemain.filter((i) => (!favOnlyDep || i.fav) && (!noFavOnlyDep || !i.fav) && (!todayOnly || !i.tomorrow) && (!tomorrowOnly || i.tomorrow) && (!nextOnly || (next !== null && i.id === next.id)) && (!withinHour || (i.remain !== null && i.remain <= 60)) && (!within30 || (i.remain !== null && i.remain <= 30)) && (!within15 || (i.remain !== null && i.remain <= 15)) && (!memoOnly || i.memo.trim()) && (!noMemoOnly || !i.memo.trim()) && (!noDestOnly || !i.dest.trim()) && (!hasDestOnly || i.dest.trim()) && (!q || i.line.includes(q) || i.dest.includes(q) || i.memo.includes(q) || i.time.includes(q)));
  // 時刻順が選ばれたときは、絞り込んだ結果を発車時刻の昇順に並べ替える（時刻表として眺めたいとき用）
  // 残り時間が長い順が選ばれたときは、残り時間の降順に並べ替える（時刻が読めない便は従来どおり最後に置く。今日の最後の便や明日の便から眺めたいとき用）
  // お気に入り順が選ばれたときは、お気に入りの便を先頭に寄せ、グループ内は残り時間が短い順（shownRemain の既定順）を保つ（毎朝使う便を常に上の方で確認したいとき用。安定ソートで既定順を維持する）
  const shownBoard = boardSort === "fav"
    ? [...shownRemain].sort((a, b) => Number(b.fav ?? false) - Number(a.fav ?? false))
    : boardSort === "remainDesc"
    ? [...shownRemain].sort((a, b) => (a.remain === null ? 1 : b.remain === null ? -1 : b.remain - a.remain))
    : boardSort === "time"
    ? [...shownRemain].sort((a, b) => (minutesOf(a.time) ?? Number.MAX_SAFE_INTEGER) - (minutesOf(b.time) ?? Number.MAX_SAFE_INTEGER))
    : boardSort === "line"
      // 路線名順が選ばれたときは、路線名の五十音順に並べ、同名路線の中では発車時刻の昇順にする（同じ路線の便をまとめて眺めたいとき用）
      ? [...shownRemain].sort((a, b) => a.line.localeCompare(b.line, "ja") || (minutesOf(a.time) ?? Number.MAX_SAFE_INTEGER) - (minutesOf(b.time) ?? Number.MAX_SAFE_INTEGER))
      : boardSort === "dest"
        // 行き先順が選ばれたときは、行き先の五十音順に並べ、同じ行き先の中では発車時刻の昇順にする（同じ行き先の便を路線をまたいでまとめて眺めたいとき用）
        ? [...shownRemain].sort((a, b) => a.dest.localeCompare(b.dest, "ja") || (minutesOf(a.time) ?? Number.MAX_SAFE_INTEGER) - (minutesOf(b.time) ?? Number.MAX_SAFE_INTEGER))
        : shownRemain;
  const add = () => {
    if (minutesOf(time) === null || !line.trim()) return;
    setItems((p) => [...p, { id: Date.now(), time, line: line.trim(), dest: dest.trim(), memo: memo.trim() }]);
    setLine(""); setDest(""); setMemo("");
  };
  // 発車時刻の入力欄へ現在時刻をそのまま入れる（今すぐ出る便を登録したいときに、時刻を打ち直さなくて済むようにする）
  const setTimeToNow = () => {
    setTime(`${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`);
  };
  // 発車時刻の入力欄へ現在時刻から指定分後の時刻を入れる（30分後・1時間後に出る便を登録したいときに、時刻を計算して打ち直さなくて済むようにする。日付をまたぐ場合は24時間で回す）
  const setTimeAfter = (delta: number) => {
    const total = ((now.getHours() * 60 + now.getMinutes() + delta) % 1440 + 1440) % 1440;
    setTime(`${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`);
  };
  // 登録済みの便を入力欄に読み込んで、時刻違い・行き先違いの便を手早く追加できるようにする
  const reuse = (i: DepartureItem) => {
    setTime(i.time); setLine(i.line); setDest(i.dest); setMemo(i.memo);
  };
  // 登録済みの便をその場で丸ごと複製する（往路・復路など同じ便をもう1件持ちたいとき用。複製後は編集ボタンで時刻だけ直せる）
  const duplicateDeparture = (i: DepartureItem) => {
    setItems((p) => [...p, { ...i, id: Date.now() }]);
  };
  // 便のお気に入りを切り替える（毎朝使う便など、よく乗る便に印を付けて絞り込めるようにする）
  const toggleFavDeparture = (i: DepartureItem) => {
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, fav: !x.fav } : x));
  };
  // 便を削除する（直前の1件は取り消せるように退避しておく）
  const deleteDeparture = (i: DepartureItem) => {
    setLastDeleted(i);
    if (editId === i.id) setEditId(null);
    setItems((p) => p.filter((x) => x.id !== i.id));
  };
  // 直前に削除した便を元に戻す
  const undoDeleteDeparture = () => {
    if (!lastDeleted) return;
    setItems((p) => (p.some((x) => x.id === lastDeleted.id) ? p : [...p, lastDeleted]));
    setLastDeleted(null);
  };
  // 全件削除の取り消し用スナップショット（便の削除は1件ずつしかできず、ボードをまっさらにして登録し直したいときに何度も消す必要があったため、全便をまとめて消せるようにし、誤操作に備えて丸ごと戻せるように保持する）
  const [lastDeletedAll, setLastDeletedAll] = useState<DepartureItem[] | null>(null);
  // 全ての便をまとめて削除する（単件削除の取り消し・時刻シフトの取り消しは古い状態を指すので一緒に消す）
  const deleteAllDepartures = () => {
    if (items.length === 0) return;
    setLastDeletedAll(items);
    setLastDeleted(null);
    setLastShift(null);
    setLastShiftAll(null);
    setEditId(null);
    setItems([]);
  };
  // 直前の全件削除を取り消して、全ての便を元に戻す（削除後に追加された便があれば、それは残したまま足りない分だけ戻す）
  const undoDeleteAllDepartures = () => {
    if (!lastDeletedAll) return;
    setItems((p) => [...p, ...lastDeletedAll.filter((x) => !p.some((y) => y.id === x.id))]);
    setLastDeletedAll(null);
  };
  // 直前の時刻シフトの取り消し用スナップショット（シフトはワンタップで時刻を書き換えるため、押し間違えたときに編集欄を開かず元へ戻せるように、ずらす前の時刻を保持する）
  const [lastShift, setLastShift] = useState<{ id: number; prevTime: string; line: string } | null>(null);
  // 直前の時刻シフトを取り消して、ずらす前の発車時刻に戻す
  const undoShiftDeparture = () => {
    if (!lastShift) return;
    setItems((p) => p.map((x) => x.id === lastShift.id ? { ...x, time: lastShift.prevTime } : x));
    setLastShift(null);
  };
  // 便の発車時刻を10分単位で前後にずらす（遅延・早発の連絡があったときに、編集欄を開かずワンタップで直せるようにする。0時をまたぐ場合は24時間で回す）
  const shiftDeparture = (i: DepartureItem, delta: number) => {
    const dep = minutesOf(i.time);
    if (dep === null) return;
    // 単一便をずらしたら、全便シフトの取り消しでこの便まで古い時刻へ戻ってしまわないようにする
    setLastShiftAll(null);
    setLastShift({ id: i.id, prevTime: i.time, line: i.line });
    const nextMin = ((dep + delta) % 1440 + 1440) % 1440;
    const nt = `${String(Math.floor(nextMin / 60)).padStart(2, "0")}:${String(nextMin % 60).padStart(2, "0")}`;
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, time: nt } : x));
  };
  // 全便シフトの取り消し用スナップショット（全便シフトは全ての時刻を一気に書き換えるため、単一便シフトと違って1件ずつ戻すのが大変だった。ずらす前の全便の時刻を保持して、まとめて元へ戻せるようにする）
  const [lastShiftAll, setLastShiftAll] = useState<{ prev: Record<number, string> } | null>(null);
  // 直前の全便シフトを取り消して、全ての便の発車時刻をずらす前に戻す
  const undoShiftAllDepartures = () => {
    if (!lastShiftAll) return;
    setItems((p) => p.map((x) => (x.id in lastShiftAll.prev ? { ...x, time: lastShiftAll.prev[x.id] } : x)));
    setLastShiftAll(null);
  };
  // 全ての便の発車時刻をまとめてずらす（路線全体の遅延など全便に同じずれが出たときに、1件ずつ直さなくて済むようにする。0時をまたぐ場合は24時間で回す。単一便のシフト取り消しと混ざらないよう、取り消し用の記録は消す）
  const shiftAllDepartures = (delta: number) => {
    setLastShift(null);
    setLastShiftAll({ prev: Object.fromEntries(items.map((x) => [x.id, x.time])) });
    setItems((p) => p.map((x) => {
      const dep = minutesOf(x.time);
      if (dep === null) return x;
      const nextMin = ((dep + delta) % 1440 + 1440) % 1440;
      return { ...x, time: `${String(Math.floor(nextMin / 60)).padStart(2, "0")}:${String(nextMin % 60).padStart(2, "0")}` };
    }));
  };
  // 登録済みの便をその場で編集する（編集開始で現在の値を編集欄へ読み込み、保存で検証してから反映する）
  const startEdit = (i: DepartureItem) => {
    setEditId(i.id); setEditTime(i.time); setEditLine(i.line); setEditDest(i.dest); setEditMemo(i.memo);
  };
  const saveEdit = () => {
    if (editId === null || minutesOf(editTime) === null || !editLine.trim()) return;
    setItems((p) => p.map((x) => x.id === editId ? { ...x, time: editTime, line: editLine.trim(), dest: editDest.trim(), memo: editMemo.trim() } : x));
    // 編集で時刻を直した便は、古いシフトの取り消しで編集前の時刻へ戻ってしまわないようにする
    if (lastShift && editId === lastShift.id) setLastShift(null);
    if (lastShiftAll && editId in lastShiftAll.prev) setLastShiftAll(null);
    setEditId(null);
  };
  // 発車順（残り時間が短い順）の一覧を、残り時間つきでクリップボードへコピーし、メモやメッセージへ貼れるようにする
  const copyBoard = async () => {
    const lines = [
      `${t("発車ボード")}（${t("現在時刻")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}）`,
      ...withRemain.map((i) => `${i.time} ${i.line} ${i.dest}`.trimEnd() + (i.remain !== null ? `（${t("あと")} ${fmtRemain(i.remain)}${i.tomorrow ? `・${t("明日")}` : ""}）` : "") + (i.memo ? ` ${i.memo}` : "")),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedBoard(true);
      setTimeout(() => setCopiedBoard(false), 2000);
    } catch {
      setCopiedBoard(false);
    }
  };
  // 絞り込み・並び替えが効いた状態で今見えている便だけをコピーする（全体コピーは全件対象のまま、こちらは検索や「今日の便だけ」等で絞った結果だけを渡したいとき用）
  const copyShownBoard = async () => {
    if (shownBoard.length === 0) return;
    const lines = [
      `${t("発車ボード")}（${t("現在時刻")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}・${shownBoard.length}${t("件")}）`,
      ...shownBoard.map((i) => `${i.time} ${i.line} ${i.dest}`.trimEnd() + (i.remain !== null ? `（${t("あと")} ${fmtRemain(i.remain)}${i.tomorrow ? `・${t("明日")}` : ""}）` : "") + (i.memo ? ` ${i.memo}` : "")),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedShown(true);
      setTimeout(() => setCopiedShown(false), 2000);
    } catch {
      setCopiedShown(false);
    }
  };
  // 次の発車だけを1行でコピーする（一覧全部ではなく、直近の便だけを誰かに伝えたいとき用）
  const copyNext = async () => {
    if (!next) return;
    const line = `${t("次の発車")}：${next.time} ${next.line} ${next.dest}`.trimEnd() + (next.remain !== null ? `（${t("あと")} ${fmtRemain(next.remain)}${next.tomorrow ? `・${t("明日")}` : ""}）` : "") + (next.memo ? ` ${next.memo}` : "");
    try {
      await navigator.clipboard.writeText(line);
      setCopiedNext(true);
      setTimeout(() => setCopiedNext(false), 2000);
    } catch {
      setCopiedNext(false);
    }
  };
  // 路線ごとの次の発車をまとめてコピーする（チップ表示はあるが、路線別に直近の便を並べた状態をメモやメッセージへ渡す手段が無かったため）
  const copyNextByLine = async () => {
    if (nextByLine.length === 0) return;
    const lines = [
      t("次の発車"),
      ...nextByLine.map((i) => `${i.line}：${i.time} ${i.dest}`.trimEnd() + (i.remain !== null ? `（${t("あと")} ${fmtRemain(i.remain)}${i.tomorrow ? `・${t("明日")}` : ""}）` : "") + (i.memo ? ` ${i.memo}` : "")),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedNextByLine(true);
      setTimeout(() => setCopiedNextByLine(false), 2000);
    } catch {
      setCopiedNextByLine(false);
    }
  };
  // 家を出る目安の時刻をコピーする（バナーには時刻が出ているが、次の発車のコピーには目安時刻が含まれず、出発時刻だけを家族などへ伝える手段が無かったため。余裕時間と対象の便も併記する）
  const copyLeaveTime = async () => {
    if (!next || !leaveTime) return;
    const line = `${t("家を出る目安")}：${leaveTime}（${leadMin}${t("分")}${t("前")}）／${t("次の発車")}：${next.time} ${next.line} ${next.dest}`.trimEnd();
    try {
      await navigator.clipboard.writeText(line);
      setCopiedLeave(true);
      setTimeout(() => setCopiedLeave(false), 2000);
    } catch {
      setCopiedLeave(false);
    }
  };
  // 次の次の発車だけを1行でコピーする（次の便を逃す前提で、保険の便だけを誰かに伝えたいとき用）
  const copySecondNext = async () => {
    if (!secondNext) return;
    const line = `${t("次の次の発車")}：${secondNext.time} ${secondNext.line} ${secondNext.dest}`.trimEnd() + (secondNext.remain !== null ? `（${t("あと")} ${fmtRemain(secondNext.remain)}${secondNext.tomorrow ? `・${t("明日")}` : ""}）` : "") + (secondNext.memo ? ` ${secondNext.memo}` : "");
    try {
      await navigator.clipboard.writeText(line);
      setCopiedSecondNext(true);
      setTimeout(() => setCopiedSecondNext(false), 2000);
    } catch {
      setCopiedSecondNext(false);
    }
  };
  // 今日の最後の便だけを1行でコピーする（バナーに出ている終電感覚の1本を、次の発車・次の次の発車と同じ操作感で誰かに伝えたいとき用）
  const copyLastToday = async () => {
    if (!lastToday) return;
    const line = `${t("今日の最後の便")}：${lastToday.time} ${lastToday.line} ${lastToday.dest}`.trimEnd() + (lastToday.remain !== null ? `（${t("あと")} ${fmtRemain(lastToday.remain)}）` : "") + (lastToday.memo ? ` ${lastToday.memo}` : "");
    try {
      await navigator.clipboard.writeText(line);
      setCopiedLastToday(true);
      setTimeout(() => setCopiedLastToday(false), 2000);
    } catch {
      setCopiedLastToday(false);
    }
  };
  // 任意の便1件だけを1行でコピーする（次の発車・次の次の発車以外にも、伝えたい便を一覧から直接選んで渡せるようにする）
  const copyDeparture = async (i: DepartureItem & { remain: number | null; tomorrow: boolean }) => {
    const line = `${i.time} ${i.line} ${i.dest}`.trimEnd() + (i.remain !== null ? `（${t("あと")} ${fmtRemain(i.remain)}${i.tomorrow ? `・${t("明日")}` : ""}）` : "") + (i.memo ? ` ${i.memo}` : "");
    try {
      await navigator.clipboard.writeText(line);
      setCopiedDepId(i.id);
      setTimeout(() => setCopiedDepId((p) => (p === i.id ? null : p)), 2000);
    } catch {
      setCopiedDepId(null);
    }
  };
  return (
    <div className={ROOT}>
      <Head icon="🚆" title={t("発車ボード")} sub={t("次の発車までの残り時間をライブ表示")} acc="sky" />
      <p className="text-xs text-slate-500 dark:text-slate-400">{t("よく乗る電車・バスの発車時刻を登録すると、今から一番近い発車までの残り分数が分かります。過ぎた便は明日の便として計算します。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-4 gap-2">
        <Kpi k={t("登録数")} v={`${items.length}${t("件")}`} acc="sky" />
        <Kpi k={t("現在時刻")} v={`${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`} acc="sky" />
        {/* 次の発車までは秒単位のカウントダウンで出す（1秒ごとに減っていくのが見えるため、出発直前の判断がしやすくなる） */}
        <Kpi k={t("次の発車まで")} v={nextSecRemain !== null ? fmtRemainSec(nextSecRemain) : "—"} acc="sky" />
        {/* 今日中にまだ発車する便の数（明日に回った便は含めない。今日あと何本乗れるかの目安） */}
        <Kpi k={t("今日の残り")} v={`${withRemain.filter((i) => !i.tomorrow && i.remain !== null).length}${t("件")}`} acc="sky" />
      </div>
      {/* 今日の発車済みの進捗（時刻が読める便のうち、すでに発車時刻を過ぎて明日に回った便の割合。1秒ごとの現在時刻更新に追随して増えていくため、今日の便がどれくらい消化されたかが数字を読まなくても掴める） */}
      {(() => { const valid = withRemain.filter((i) => i.remain !== null); if (valid.length === 0) return null; const passed = valid.filter((i) => i.tomorrow).length; const pct = Math.round((passed / valid.length) * 100); return (
        <div>
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t("今日の発車済み")} {passed}{t("件")} / {valid.length}{t("件")}</span>
            <span>{pct}%</span>
          </div>
          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-900 ring-1 ring-slate-600" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t("今日の発車済み")}>
            <div className="h-full bg-sky-500" style={{ width: `${pct}%` }} />
          </div>
        </div>
      ); })()}
      {next && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-sky-500/15 px-3 py-2 text-sm text-sky-200">
          <span className="flex-1">🚆 {t("次の発車")}：{next.time} {next.line} {next.dest}（{t("あと")} {next.remain !== null ? fmtRemain(next.remain) : "—"}{next.tomorrow ? `・${t("明日")}` : ""}）</span>
          <button className={BTN2} onClick={copyNext}>{copiedNext ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("次の発車をコピー")}</span>}</button>
          {/* 家を出る目安（発車時刻そのままではなく、余裕時間を引いた「もう出るべき時刻」を出す。余裕時間はチップで切り替えられる） */}
          {leaveTime && (
            <span className="flex w-full flex-wrap items-center gap-2 text-xs text-sky-300/90">
              <span className="flex-1"><LucideGlyph name="house" size={13} /> {t("家を出る目安")}：{leaveTime}（{leadMin}{t("分")}{t("前")}）</span>
              {/* バナーの目安時刻にも「家を出るまであと何分」を併記する（便ごとの行にはあるが、肝心の次の発車のバナーでは時刻から差を引く必要があったため。目安を過ぎていたら強調して知らせる） */}
              {next.remain !== null && (next.remain - leadMin > 0
                ? <span>（{t("あと")} {fmtRemain(next.remain - leadMin)}）</span>
                : <span className="font-semibold text-amber-300">（{t("今すぐ出る")}）</span>)}
              {[0, 5, 10, 15, 20, 30].map((m) => (
                <button key={m} className={leadMin === m ? BTN : BTN2} aria-pressed={leadMin === m} aria-label={`${t("家を出る目安")} ${m}${t("分")}${t("前")}`} onClick={() => setLeadMin(m)}>{m}{t("分")}</button>
              ))}
              {/* 余裕時間を数値で直接指定する欄（チップは30分までしかなく、駅まで遠い・支度に時間がかかる場合に45分や60分といったチップ外の余裕も設定できるようにする。0〜180分に丸め、チップと同じ leadMin へ保存されるため、目安時刻・便ごとの目安・コピーにそのまま反映される） */}
              <input className={`${IN} w-20`} type="number" min={0} max={180} value={leadMin} aria-label={`${t("家を出る目安")}（${t("分")}）`} onChange={(e) => { const n = parseInt(e.target.value); if (Number.isFinite(n)) setLeadMin(Math.min(180, Math.max(0, n))); }} />
              <button className={BTN2} onClick={copyLeaveTime}>{copiedLeave ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("家を出る目安")}をコピー</span>}</button>
            </span>
          )}
          {/* 次の発車までの進捗バー（あと1時間以内に入った便だけ、残り秒数から経過割合をバーで出す。秒単位で動くため、数字を読まなくても迫り具合が掴める。残り5分以内は琥珀色にして「まもなく」の強調と揃える） */}
          {nextSecRemain !== null && nextSecRemain <= 3600 && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900/40 ring-1 ring-sky-400/30" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((1 - nextSecRemain / 3600) * 100)} aria-label={t("次の発車まで")}>
              <div className={`h-full ${nextSecRemain <= 300 ? "bg-amber-400" : "bg-sky-400"}`} style={{ width: `${Math.min(100, Math.max(0, (1 - nextSecRemain / 3600) * 100))}%` }} />
            </div>
          )}
          {secondNext && (
            <span className="flex w-full flex-wrap items-center gap-2 text-xs text-sky-300/90">
              {/* 次の便との間隔も出す（次の便からどれくらい待てば次の次の便に乗れるかが分かるようにする） */}
              <span className="flex-1">🚆 {t("次の次の発車")}：{secondNext.time} {secondNext.line} {secondNext.dest}（{t("あと")} {secondNext.remain !== null ? fmtRemain(secondNext.remain) : "—"}{secondNext.tomorrow ? `・${t("明日")}` : ""}）{next.remain !== null && secondNext.remain !== null && secondNext.remain > next.remain ? `（${t("間隔")} ${fmtRemain(secondNext.remain - next.remain)}）` : ""}</span>
              <button className={BTN2} onClick={copySecondNext}>{copiedSecondNext ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("次の次の発車をコピー")}</span>}</button>
            </span>
          )}
          {/* 今日の最後の便（次の発車・次の次の発車とは別に、今日のうちに乗れる最後の1本もバナーで確認できるようにする。次の発車と同一のときは重ねて出さない） */}
          {lastToday && lastToday.id !== next.id && (
            <span className="flex w-full flex-wrap items-center gap-2 text-xs text-sky-300/90">
              <span className="flex-1"><LucideGlyph name="clock" size={13} /> {t("今日の最後の便")}：{lastToday.time} {lastToday.line} {lastToday.dest}（{t("あと")} {lastToday.remain !== null ? fmtRemain(lastToday.remain) : "—"}）</span>
              <button className={BTN2} onClick={copyLastToday}>{copiedLastToday ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("今日の最後の便")}をコピー</span>}</button>
            </span>
          )}
        </div>
      )}
      {/* 路線ごとの次の発車（全体の次の発車だけでは、別の路線の直近便と比べられないため、路線が2つ以上あるときは路線単位の次の便も並べて出す） */}
      {nextByLine.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className={SECT}>{t("次の発車")}</span>
          {nextByLine.map((i) => (
            <span key={i.line} className="rounded-full bg-slate-100 dark:bg-slate-800/60 px-2.5 py-1 text-xs ring-1 ring-slate-300 dark:ring-slate-700">{i.line}：{i.time}（{t("あと")} {i.remain !== null ? fmtRemain(i.remain) : "—"}{i.tomorrow ? `・${t("明日")}` : ""}）</span>
          ))}
          <button className={BTN2} onClick={copyNextByLine}>{copiedNextByLine ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("次の発車をコピー")}</span>}</button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <label className={LBL}>{t("発車時刻")}
          <input className={`${IN} w-32`} type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
        <button className={BTN2} onClick={setTimeToNow}><LucideGlyph name="clock" size={13} /> {t("現在時刻")}</button>
        {/* +5分チップ（現在時刻と+15分の間が無く、あと少しで出る便を登録するときに時刻を打ち直す必要があったため。既存の setTimeAfter を使う） */}
        <button className={BTN2} onClick={() => setTimeAfter(5)}><LucideGlyph name="clock" size={13} /> +5{t("分")}</button>
        <button className={BTN2} onClick={() => setTimeAfter(15)}><LucideGlyph name="clock" size={13} /> +15{t("分")}</button>
        <button className={BTN2} onClick={() => setTimeAfter(30)}><LucideGlyph name="clock" size={13} /> +30{t("分")}</button>
        <button className={BTN2} onClick={() => setTimeAfter(60)}><LucideGlyph name="clock" size={13} /> +1{t("時間")}</button>
        <input className={`${IN} min-w-32 flex-1`} value={line} onChange={(e) => setLine(e.target.value)} placeholder={t("路線名（例：西鉄天神大牟田線）")} list="daily4-dep-lines" onKeyDown={(e) => e.key === "Enter" && add()} />
        <input className={`${IN} min-w-32 flex-1`} value={dest} onChange={(e) => setDest(e.target.value)} placeholder={t("行き先（例：福岡（天神）行き）")} list="daily4-dep-dests" onKeyDown={(e) => e.key === "Enter" && add()} />
        <input className={`${IN} min-w-32 flex-1`} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t("メモ（任意）")} list="daily4-dep-memos" onKeyDown={(e) => e.key === "Enter" && add()} />
        <button className={BTN} onClick={add}>{t("追加")}</button>
        {/* 入力欄読み込み（⧉）で入れた内容などを、追加せずにまとめて消せるようにする。発車時刻だけを変えた場合も出して、時刻も初期値（09:00）へ戻せるようにする */}
        {(line || dest || memo || time !== "09:00") && <button className={BTN2} onClick={() => { setLine(""); setDest(""); setMemo(""); setTime("09:00"); }}>{t("クリア")}</button>}
      </div>
      {/* 路線名・行き先の入力候補（登録済みの値から選べるようにして、チップ絞り込みが効かなくなる表記ゆれを防ぐ） */}
      <datalist id="daily4-dep-lines">{lineNames.map((ln) => <option key={ln} value={ln} />)}</datalist>
      <datalist id="daily4-dep-dests">{destNames.map((d) => <option key={d} value={d} />)}</datalist>
      <datalist id="daily4-dep-memos">{memoNames.map((mm) => <option key={mm} value={mm} />)}</datalist>
      {items.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${IN} min-w-40 flex-1`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("路線・行き先・メモで絞り込み")} aria-label={t("路線・行き先・メモで絞り込み")} />
          {(q || favOnlyDep || noFavOnlyDep || todayOnly || tomorrowOnly || nextOnly || withinHour || within30 || within15 || memoOnly || noMemoOnly || noDestOnly || hasDestOnly) && <span className="text-xs text-slate-500 dark:text-slate-400">{shownRemain.length}{t("件")}</span>}
          {q && <button className={BTN2} onClick={() => setQuery("")}>{t("クリア")}</button>}
          <button className={todayOnly ? BTN : BTN2} aria-pressed={todayOnly} onClick={() => { if (!todayOnly) setTomorrowOnly(false); setTodayOnly(!todayOnly); }}>{t("今日の便だけ")}</button>
          <button className={tomorrowOnly ? BTN : BTN2} aria-pressed={tomorrowOnly} onClick={() => { if (!tomorrowOnly) setTodayOnly(false); setTomorrowOnly(!tomorrowOnly); }}>{t("明日の便だけ")}</button>
          <button className={withinHour ? BTN : BTN2} aria-pressed={withinHour} onClick={() => setWithinHour(!withinHour)}>{t("あと1時間以内")}</button>
          <button className={within30 ? BTN : BTN2} aria-pressed={within30} onClick={() => setWithin30(!within30)}>{t("あと30分以内")}</button>
          <button className={within15 ? BTN : BTN2} aria-pressed={within15} onClick={() => setWithin15(!within15)}>{t("あと15分以内")}</button>
          <button className={memoOnly ? BTN : BTN2} aria-pressed={memoOnly} onClick={() => { if (!memoOnly) setNoMemoOnly(false); setMemoOnly(!memoOnly); }}>{t("メモありだけ")}</button>
          <button className={noMemoOnly ? BTN : BTN2} aria-pressed={noMemoOnly} onClick={() => { if (!noMemoOnly) setMemoOnly(false); setNoMemoOnly(!noMemoOnly); }}>{t("メモなしだけ")}</button>
          <button className={noDestOnly ? BTN : BTN2} aria-pressed={noDestOnly} onClick={() => { if (!noDestOnly) setHasDestOnly(false); setNoDestOnly(!noDestOnly); }}>{t("行き先なしだけ")}</button>
          <button className={hasDestOnly ? BTN : BTN2} aria-pressed={hasDestOnly} onClick={() => { if (!hasDestOnly) setNoDestOnly(false); setHasDestOnly(!hasDestOnly); }}>{t("行き先ありだけ")}</button>
          <button className={nextOnly ? BTN : BTN2} aria-pressed={nextOnly} onClick={() => setNextOnly(!nextOnly)}>{t("次の発車だけ")}</button>
          <button className={favOnlyDep ? BTN : BTN2} aria-pressed={favOnlyDep} onClick={() => { if (!favOnlyDep) setNoFavOnlyDep(false); setFavOnlyDep(!favOnlyDep); }}>{t("お気に入りだけ")}</button>
          <button className={noFavOnlyDep ? BTN : BTN2} aria-pressed={noFavOnlyDep} onClick={() => { if (!noFavOnlyDep) setFavOnlyDep(false); setNoFavOnlyDep(!noFavOnlyDep); }}>{t("お気に入りなしだけ")}</button>
          <label className={LBL}>{t("並び替え")}
            <select className={SEL} value={boardSort} onChange={(e) => setBoardSort(e.target.value as typeof boardSort)}>
              <option value="remain">{t("残り時間が短い順")}</option>
              <option value="fav">{t("お気に入り順")}</option>
              <option value="remainDesc">{t("残り時間が長い順")}</option>
              <option value="time">{t("時刻順")}</option>
              <option value="line">{t("名前順")}</option>
              <option value="dest">{t("行き先順")}</option>
            </select>
          </label>
          {(q || favOnlyDep || noFavOnlyDep || todayOnly || tomorrowOnly || nextOnly || withinHour || within30 || within15 || memoOnly || noMemoOnly || noDestOnly || hasDestOnly) && <button className={BTN2} onClick={() => { setQuery(""); setFavOnlyDep(false); setNoFavOnlyDep(false); setTodayOnly(false); setTomorrowOnly(false); setNextOnly(false); setWithinHour(false); setWithin30(false); setWithin15(false); setMemoOnly(false); setNoMemoOnly(false); setNoDestOnly(false); setHasDestOnly(false); }}>{t("絞り込みをリセット")}</button>}
          <button className={BTN2} onClick={copyBoard}>{copiedBoard ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("一覧をコピー")}</span>}</button>
          {/* 全件削除（ボードをまっさらにして登録し直したいとき用。直後は下の取り消しバーから丸ごと戻せる） */}
          {items.length > 1 && <button className={BTN2} onClick={deleteAllDepartures}>{t("全て削除")}</button>}
          {/* 全便の一括シフト（全便に同じ遅れが出たときに、便ごとの±ボタンを連打しなくて済むようにする） */}
          <button className={BTN2} aria-label={`${t("全て")}10${t("分")}早める`} onClick={() => shiftAllDepartures(-10)}>{t("全て")} -10{t("分")}</button>
          <button className={BTN2} aria-label={`${t("全て")}10${t("分")}遅らせる`} onClick={() => shiftAllDepartures(10)}>{t("全て")} +10{t("分")}</button>
          {/* 全便の5分単位シフトも用意する（便ごとには±5分があるが全便は±10分／±30分だけで、5分クラスの遅延では10分ボタンでは行き過ぎてしまうため。同じ shiftAllDepartures を使うので、全便シフトの取り消しもそのまま効く） */}
          <button className={BTN2} aria-label={`${t("全て")}5${t("分")}早める`} onClick={() => shiftAllDepartures(-5)}>{t("全て")} -5{t("分")}</button>
          <button className={BTN2} aria-label={`${t("全て")}5${t("分")}遅らせる`} onClick={() => shiftAllDepartures(5)}>{t("全て")} +5{t("分")}</button>
          {/* 全便の30分単位シフトも用意する（便ごとには±30分があるが全便は±10分だけで、30分クラスの繰り下げ・繰り上げでは全便ボタンを3回押す必要があったため。同じ shiftAllDepartures を使うので、全便シフトの取り消しもそのまま効く） */}
          <button className={BTN2} aria-label={`${t("全て")}30${t("分")}早める`} onClick={() => shiftAllDepartures(-30)}>{t("全て")} -30{t("分")}</button>
          <button className={BTN2} aria-label={`${t("全て")}30${t("分")}遅らせる`} onClick={() => shiftAllDepartures(30)}>{t("全て")} +30{t("分")}</button>
          {/* 全便の1分単位シフトも用意する（便ごとには±1分があるが全便は±5分が最小で、1〜2分の微小な全便遅延では5分ボタンでは行き過ぎてしまうため。同じ shiftAllDepartures を使うので、全便シフトの取り消しもそのまま効く） */}
          <button className={BTN2} aria-label={`${t("全て")}1${t("分")}早める`} onClick={() => shiftAllDepartures(-1)}>{t("全て")} -1{t("分")}</button>
          <button className={BTN2} aria-label={`${t("全て")}1${t("分")}遅らせる`} onClick={() => shiftAllDepartures(1)}>{t("全て")} +1{t("分")}</button>
          {(q || favOnlyDep || noFavOnlyDep || todayOnly || tomorrowOnly || nextOnly || withinHour || within30 || within15 || memoOnly || noMemoOnly || noDestOnly || hasDestOnly) && shownBoard.length > 0 && <button className={BTN2} onClick={copyShownBoard}>{copiedShown ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("表示中をコピー")}</span>}</button>}
        </div>
      )}
      {lineNames.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className={SECT}>{t("路線")}</span>
          {lineNames.map((ln) => (
            <button key={ln} className={q === ln ? BTN : BTN2} aria-pressed={q === ln} onClick={() => setQuery(q === ln ? "" : ln)}>{ln}</button>
          ))}
        </div>
      )}
      {/* 行き先チップでワンタップ絞り込み（路線チップとは別に、同じ行き先の便だけを路線をまたいで見たいとき用。同じチップをもう一度押すと解除する） */}
      {destNames.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className={SECT}>{t("行き先")}</span>
          {destNames.map((d) => (
            <button key={d} className={q === d ? BTN : BTN2} aria-pressed={q === d} onClick={() => setQuery(q === d ? "" : d)}>{d}</button>
          ))}
        </div>
      )}
      {/* メモチップでワンタップ絞り込み（路線・行き先チップとは別に、「西鉄久留米駅から」のような同じ乗り場メモの便だけを路線をまたいで見たいとき用。メモは入力候補には使われていたが絞り込みチップが無かった。同じチップをもう一度押すと解除する） */}
      {memoNames.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className={SECT}>{t("メモ（任意）")}</span>
          {memoNames.map((mm) => (
            <button key={mm} className={q === mm ? BTN : BTN2} aria-pressed={q === mm} onClick={() => setQuery(q === mm ? "" : mm)}>{mm}</button>
          ))}
        </div>
      )}
      {lastDeleted && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{lastDeleted.time} {lastDeleted.line} {lastDeleted.dest}</span>
          <button className={BTN2} onClick={undoDeleteDeparture}><LucideGlyph name="undo-2" size={13} /> {t("削除を取り消す")}</button>
          <button className={BTN2} onClick={() => setLastDeleted(null)}>{t("閉じる")}</button>
        </div>
      )}
      {/* 全件削除の取り消しバー（全便をまとめて消した直後だけ出す。件数を表示して、戻す対象が分かるようにする） */}
      {lastDeletedAll && lastDeletedAll.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("全て削除")}：{lastDeletedAll.length}{t("件")}</span>
          <button className={BTN2} onClick={undoDeleteAllDepartures}><LucideGlyph name="undo-2" size={13} /> {t("削除を取り消す")}</button>
          <button className={BTN2} onClick={() => setLastDeletedAll(null)}>{t("閉じる")}</button>
        </div>
      )}
      {/* 時刻シフトの取り消しバー（対象の便が残っているときだけ出す。シフト前の時刻を表示して、戻す先が分かるようにする） */}
      {lastShift && items.some((x) => x.id === lastShift.id) && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{lastShift.line}：{lastShift.prevTime}</span>
          <button className={BTN2} onClick={undoShiftDeparture}><LucideGlyph name="undo-2" size={13} /> {t("直前の操作を取り消す")}</button>
          <button className={BTN2} onClick={() => setLastShift(null)}>{t("閉じる")}</button>
        </div>
      )}
      {/* 全便シフトの取り消しバー（全便をまとめてずらした直後だけ出す。押すと全便の時刻がずらす前に戻る） */}
      {lastShiftAll && items.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("全て")}：{t("発車時刻")}</span>
          <button className={BTN2} onClick={undoShiftAllDepartures}><LucideGlyph name="undo-2" size={13} /> {t("直前の操作を取り消す")}</button>
          <button className={BTN2} onClick={() => setLastShiftAll(null)}>{t("閉じる")}</button>
        </div>
      )}
      <div className="flex flex-col gap-1">
        {withRemain.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("まだ発車時刻が登録されていません。")}</p>}
        {withRemain.length > 0 && shownRemain.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う発車時刻がありません。")}</p>}
        {shownBoard.map((i) => editId === i.id ? (
          <div key={i.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800/60 px-3 py-2 ring-1 ring-sky-500/50">
            <input className={`${IN} w-32`} type="time" value={editTime} onChange={(e) => setEditTime(e.target.value)} aria-label={t("発車時刻")} onKeyDown={(e) => e.key === "Enter" && saveEdit()} />
            <input className={`${IN} min-w-32 flex-1`} value={editLine} onChange={(e) => setEditLine(e.target.value)} placeholder={t("路線名（例：西鉄天神大牟田線）")} aria-label={i.line} list="daily4-dep-lines" onKeyDown={(e) => e.key === "Enter" && saveEdit()} />
            <input className={`${IN} min-w-32 flex-1`} value={editDest} onChange={(e) => setEditDest(e.target.value)} placeholder={t("行き先（例：福岡（天神）行き）")} list="daily4-dep-dests" onKeyDown={(e) => e.key === "Enter" && saveEdit()} />
            <input className={`${IN} min-w-32 flex-1`} value={editMemo} onChange={(e) => setEditMemo(e.target.value)} placeholder={t("メモ（任意）")} list="daily4-dep-memos" onKeyDown={(e) => e.key === "Enter" && saveEdit()} />
            <button className={BTN} onClick={saveEdit}>{t("保存")}</button>
            <button className={BTN2} onClick={() => setEditId(null)}>{t("キャンセル")}</button>
          </div>
        ) : (
          <div key={i.id} className={`flex flex-wrap items-center gap-2 rounded-2xl px-3 py-2 ring-1 ${i.remain !== null && i.remain <= 15 && !i.tomorrow ? "bg-amber-500/10 ring-amber-500/60" : next !== null && i.id === next.id ? "bg-sky-500/10 ring-sky-500/50" : "bg-slate-100 dark:bg-slate-800/60 ring-slate-300 dark:ring-slate-700"}`}>
            <span className="font-mono text-lg font-semibold">{i.time}</span>
            <span className="flex-1">{i.line} {i.dest}
              <span className="block text-xs text-slate-500 dark:text-slate-400">{i.memo}</span>
            </span>
            {/* 発車まで15分以内の便は「まもなく」バッジと琥珀色の枠で強調する（次の発車以外にも乗りたい便が迫っていることを一覧の中で見落とさないようにするため。明日に回った便は対象外） */}
            {i.remain !== null && i.remain <= 15 && !i.tomorrow && <span className="rounded bg-amber-500/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">{t("まもなく")}</span>}
            {i.tomorrow && <span className="rounded bg-slate-600/60 px-1.5 py-0.5 text-[10px] text-slate-200">{t("明日")}</span>}
            <span className="text-sm font-semibold text-sky-300">{i.remain !== null ? `${t("あと")} ${fmtRemain(i.remain)}` : "—"}</span>
            {/* 前の便からの間隔（直前の便からどれくらい空いてこの便が来るか。間隔が大きい便は逃すと待ちが長いことが一覧で分かる） */}
            {(() => { const gap = gapById.get(i.id); return gap ? <span className="text-xs text-slate-500 dark:text-slate-400" title={t("間隔")}>{t("間隔")} {fmtRemain(gap)}</span> : null; })()}
            {/* 便ごとの家を出る目安（バナーでは次の発車分しか出ないため、各便でも余裕時間を引いた出発目安時刻が分かるようにする。余裕時間チップの変更に追随する） */}
            {/* 目安時刻だけでなく「家を出るまであと何分」も併記する（時刻だけだと現在時刻との差を頭で引く必要があるため。目安を過ぎていたら強調して知らせる） */}
            {(() => { const dep = minutesOf(i.time); if (dep === null) return null; const lm = ((dep - leadMin) % 1440 + 1440) % 1440; const lt = `${String(Math.floor(lm / 60)).padStart(2, "0")}:${String(lm % 60).padStart(2, "0")}`; const leaveRemain = i.remain !== null ? i.remain - leadMin : null; return <span className="text-xs text-slate-500 dark:text-slate-400" title={`${t("家を出る目安")}（${leadMin}${t("分")}${t("前")}）`}><LucideGlyph name="house" size={13} /> {lt}{leaveRemain !== null && (leaveRemain > 0 ? <span>（{t("あと")} {fmtRemain(leaveRemain)}）</span> : <span className="font-semibold text-amber-500">（{t("今すぐ出る")}）</span>)}</span>; })()}
            <button className={i.fav ? "text-amber-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" : "text-slate-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20"} title={`${i.line}を${t("お気に入り")}`} aria-label={`${i.line}を${t("お気に入り")}`} aria-pressed={!!i.fav} onClick={() => toggleFavDeparture(i)}>{<LucideGlyph name="star" size={14} color={(i.fav) ? "#f59e0b" : "#cbd5e1"} />}</button>
            <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" title={`${i.line}を入力欄に読み込む`} aria-label={`${i.line}を入力欄に読み込む`} onClick={() => reuse(i)}><LucideGlyph name="copy" size={13} /></button>
            {/* 1分単位のシフトも用意する（1〜2分の微小な遅延・運転間隔の調整では、5分ボタンでは行き過ぎてしまうため。同じ shiftDeparture を使い、シフトの取り消しもそのまま効く） */}
            <button className={BTN2} title={`${i.line}を1${t("分")}早める`} aria-label={`${i.line}を1${t("分")}早める`} onClick={() => shiftDeparture(i, -1)}>-1{t("分")}</button>
            <button className={BTN2} title={`${i.line}を1${t("分")}遅らせる`} aria-label={`${i.line}を1${t("分")}遅らせる`} onClick={() => shiftDeparture(i, 1)}>+1{t("分")}</button>
            <button className={BTN2} title={`${i.line}を5${t("分")}早める`} aria-label={`${i.line}を5${t("分")}早める`} onClick={() => shiftDeparture(i, -5)}>-5{t("分")}</button>
            <button className={BTN2} title={`${i.line}を5${t("分")}遅らせる`} aria-label={`${i.line}を5${t("分")}遅らせる`} onClick={() => shiftDeparture(i, 5)}>+5{t("分")}</button>
            <button className={BTN2} title={`${i.line}を10${t("分")}早める`} aria-label={`${i.line}を10${t("分")}早める`} onClick={() => shiftDeparture(i, -10)}>-10{t("分")}</button>
            <button className={BTN2} title={`${i.line}を10${t("分")}遅らせる`} aria-label={`${i.line}を10${t("分")}遅らせる`} onClick={() => shiftDeparture(i, 10)}>+10{t("分")}</button>
            {/* 30分単位のシフトも用意する（30分クラスの大きな遅延・運休明けの繰り下げでは、10分ボタンの連打では追いつかないため。同じ shiftDeparture を使い、0時またぎも24時間で回る） */}
            <button className={BTN2} title={`${i.line}を30${t("分")}早める`} aria-label={`${i.line}を30${t("分")}早める`} onClick={() => shiftDeparture(i, -30)}>-30{t("分")}</button>
            <button className={BTN2} title={`${i.line}を30${t("分")}遅らせる`} aria-label={`${i.line}を30${t("分")}遅らせる`} onClick={() => shiftDeparture(i, 30)}>+30{t("分")}</button>
            <button className={BTN2} onClick={() => duplicateDeparture(i)}>{t("複製")}</button>
            <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" title={`${i.line}をコピー`} aria-label={`${i.line}をコピー`} onClick={() => copyDeparture(i)}>{copiedDepId === i.id ? "✓" : "⧉"}</button>
            <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" title={`${i.line}を編集`} aria-label={`${i.line}を編集`} onClick={() => startEdit(i)}><LucideGlyph name="pencil" size={13} /></button>
            <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${i.line}を削除`} onClick={() => deleteDeparture(i)}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- 封筒予算 ---------------- */
export interface EnvelopeItem { id: number; name: string; budget: number; spent: number }
export function EnvelopesApp() {
  const [items, setItems] = useLocal<EnvelopeItem[]>("webos.envelopes.items", [
    { id: 1, name: "食費", budget: 40000, spent: 0 },
    { id: 2, name: "外食・カフェ", budget: 10000, spent: 0 },
    { id: 3, name: "日用品", budget: 8000, spent: 0 },
  ]);
  const [name, setName] = useState("");
  const [budget, setBudget] = useState("10000");
  const [spendInputs, setSpendInputs] = useState<Record<number, string>>({});
  // 封筒ごとの直近の支出額（誤入力を取り消せるように永続化する）
  const [lastSpend, setLastSpend] = useLocal<Record<number, number>>("webos.envelopes.lastSpend", {});
  // 封筒ごとの支出の回数（「あと約何回分使えるか」の目安を出すために、プラスの支出が何回あったかを端末に記録する。金額の平均は使用額÷回数で出す）
  const [spendCount, setSpendCount] = useLocal<Record<number, number>>("webos.envelopes.spendCount", {});
  const [sort, setSort] = useState<"default" | "pct" | "pctAsc" | "remain" | "remainDesc" | "budgetDesc" | "budgetAsc" | "name" | "spentDesc" | "spentAsc">("default");
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedShownSummary, setCopiedShownSummary] = useState(false);
  // 封筒ごとのコピーのフィードバック表示用（どの封筒をコピーしたか）
  const [copiedEnvId, setCopiedEnvId] = useState<number | null>(null);
  // 封筒名のその場編集用（予算は欄で直接変えられるが名前は変えられなかったため、作り直さずに直せるようにする）
  const [envEditId, setEnvEditId] = useState<number | null>(null);
  const [envEditName, setEnvEditName] = useState("");
  // 直前に削除した封筒（誤って消したときに1件だけ元に戻せるように、その封筒の直前の支出額も一緒に保持する）
  const [lastDeletedEnv, setLastDeletedEnv] = useState<{ item: EnvelopeItem; lastSpendAmt: number; spendCountAmt: number } | null>(null);
  // 封筒間の予算の振替用（余った封筒の予算を使いすぎた封筒へ回す、封筒予算の基本操作。移動元・移動先は封筒の削除に追随できるよう、無効な選択は先頭の封筒へ寄せて解決する）
  const [transferFrom, setTransferFrom] = useState<number | null>(null);
  const [transferTo, setTransferTo] = useState<number | null>(null);
  const [transferAmt, setTransferAmt] = useState("");
  const transferFromId = transferFrom !== null && items.some((x) => x.id === transferFrom) ? transferFrom : (items[0]?.id ?? null);
  const transferToId = transferTo !== null && items.some((x) => x.id === transferTo) && transferTo !== transferFromId ? transferTo : (items.find((x) => x.id !== transferFromId)?.id ?? null);
  const transferFromEnv = items.find((x) => x.id === transferFromId) ?? null;
  const transferToEnv = items.find((x) => x.id === transferToId) ?? null;
  const transferAmtNum = Math.max(0, parseInt(transferAmt) || 0);
  // 予算を移動元から移動先へ移す（移動元の予算を超える額・0円・同一封筒同士は実行しない。使用額はどちらも変えない）
  // 振替の移動元と移動先を入れ替える（逆向きに回し直したいときに、両方のプルダウンを選び直さなくて済むようにする）
  const swapTransfer = () => {
    if (transferFromId === null || transferToId === null) return;
    setTransferFrom(transferToId);
    setTransferTo(transferFromId);
  };
  // 直前の振替の取り消し用スナップショット（振替は2つの封筒の予算を同時に書き換えるため、押し間違えたときに両方のプルダウンと金額を入れ直さなくて済むよう、振替前の両封筒の予算を保持する）
  const [lastTransfer, setLastTransfer] = useState<{ fromId: number; toId: number; fromName: string; toName: string; amt: number; prevFromBudget: number; prevToBudget: number } | null>(null);
  const transferBudget = () => {
    if (transferFromId === null || transferToId === null || transferFromId === transferToId) return;
    if (transferAmtNum <= 0 || !transferFromEnv || transferAmtNum > transferFromEnv.budget) return;
    const toEnv = items.find((x) => x.id === transferToId);
    if (!toEnv) return;
    setLastTransfer({ fromId: transferFromId, toId: transferToId, fromName: transferFromEnv.name, toName: toEnv.name, amt: transferAmtNum, prevFromBudget: transferFromEnv.budget, prevToBudget: toEnv.budget });
    setItems((p) => p.map((x) => x.id === transferFromId ? { ...x, budget: x.budget - transferAmtNum } : x.id === transferToId ? { ...x, budget: x.budget + transferAmtNum } : x));
    setTransferAmt("");
  };
  // 直前の振替を取り消して、移動元・移動先の両方の予算を振替前に戻す
  const undoTransfer = () => {
    if (!lastTransfer) return;
    setItems((p) => p.map((x) => x.id === lastTransfer.fromId ? { ...x, budget: lastTransfer.prevFromBudget } : x.id === lastTransfer.toId ? { ...x, budget: lastTransfer.prevToBudget } : x));
    setLastTransfer(null);
  };
  // 予算を超えた封筒だけに絞り込む表示トグル（集計は全件が対象のまま、表示だけを絞る）
  const [overOnly, setOverOnly] = useState(false);
  // 封筒名の部分一致で一覧を絞り込む検索（集計・並び替えは全件が対象のまま、超過だけ表示とも併用できる）
  const [envQuery, setEnvQuery] = useState("");
  // 使用率80%以上の封筒だけに絞り込む表示トグル（残りが少なくなった封筒の確認用。超過だけ表示・名前検索とも併用できる）
  const [nearOnly, setNearOnly] = useState(false);
  // まだ1円も使っていない封筒だけに絞り込む表示トグル（今月まだ手をつけていない封筒の確認用。他の絞り込みとも併用できる）
  const [unusedOnly, setUnusedOnly] = useState(false);
  // すでに使い始めている（使用額が1円以上ある）封筒だけに絞り込む表示トグル（未使用だけとは逆に、今月動いている封筒だけを確認したいとき用。他の絞り込みとも併用できる）
  const [usedOnly, setUsedOnly] = useState(false);
  // 予算を使い切った（使用額が予算以上になった）封筒だけに絞り込む表示トグル（超過だけは予算超えのみが対象のため、ちょうど使い切った封筒も含めて確認したいとき用。他の絞り込みとも併用できる）
  const [usedUpOnly, setUsedUpOnly] = useState(false);
  // 予算がまだ設定されていない（0円の）封筒だけに絞り込む表示トグル（作っただけで予算を入れ忘れている封筒を探して埋めたいとき用。他の絞り込みとも併用できる）
  const [noBudgetOnly, setNoBudgetOnly] = useState(false);
  // 残りが1円以上ある（まだ予算内に収まっている）封筒だけに絞り込む表示トグル（超過だけ・使い切っただけとは逆方向で、まだ使える封筒だけを確認したいとき用。他の絞り込みとも併用できる）
  const [hasRemainOnly, setHasRemainOnly] = useState(false);
  // ペース超過（使用率が今月の経過率より先行している）の封筒だけに絞り込む表示トグル（バッジは付いているが、どの封筒が速いのかを一覧で切り分けて見たいとき用。他の絞り込みとも併用できる）
  const [paceOnly, setPaceOnly] = useState(false);
  // 一覧の並び替え（集計は全件が対象のまま、表示順だけを変える）
  const pctOf = (i: EnvelopeItem) => (i.budget > 0 ? i.spent / i.budget : (i.spent > 0 ? Number.MAX_SAFE_INTEGER : 0));
  const sortedItems = [...items].sort((a, b) => {
    if (sort === "pct") return pctOf(b) - pctOf(a);
    // 使用率が低い順が選ばれたときは、まだほとんど使っていない封筒から並べる（使用率が高い順とは逆に、余裕のある封筒を確認したいとき用）
    if (sort === "pctAsc") return pctOf(a) - pctOf(b);
    if (sort === "remain") return (a.budget - a.spent) - (b.budget - b.spent);
    // 残りが多い順が選ばれたときは、まだ余裕のある封筒から並べる（残りが少ない順とは逆に、使い切れそうな封筒を確認したいとき用）
    if (sort === "remainDesc") return (b.budget - b.spent) - (a.budget - a.spent);
    if (sort === "budgetDesc") return b.budget - a.budget;
    // 予算が少ない順が選ばれたときは、予算額の小さい封筒から並べる（予算が多い順とは逆に、小さい封筒から見直したいとき用）
    if (sort === "budgetAsc") return a.budget - b.budget;
    // 使用額が多い順が選ばれたときは、使った金額の絶対額が大きい封筒から並べる（使用率順とは別に、金額ベースで大きい支出先を見たいとき用）
    if (sort === "spentDesc") return b.spent - a.spent;
    // 使用額が少ない順が選ばれたときは、まだほとんど使っていない封筒から並べる（使用額が多い順とは逆に、未使用に近い封筒を確認したいとき用）
    if (sort === "spentAsc") return a.spent - b.spent;
    // 名前順が選ばれたときは封筒名の五十音順にする（同じ目的の封筒をまとめて探したいとき用）
    if (sort === "name") return a.name.localeCompare(b.name, "ja");
    return 0;
  });
  // 超過だけ表示・残りわずかだけ・名前検索がオンのときは、並び替え後のうち条件に合う封筒だけを見せる
  const envQ = envQuery.trim();
  // 絞り込みが何か1つでも効いているか（封筒の並び替えボタンは、登録順そのままの表示のときだけ出すための判定に使う）
  const envFiltering = !!(envQ || overOnly || nearOnly || unusedOnly || usedOnly || usedUpOnly || noBudgetOnly || hasRemainOnly || paceOnly);
  // 封筒を1つ上／下へ移動して登録順を並び替える（材料や手順には上下移動があるが封筒には無く、よく使う封筒を上の方へ寄せるには作り直すしかなかったため。並び替えが「登録順」のときだけボタンから操作でき、items の並びそのものを書き換えるのでコピーや集計の並びにも反映される）
  const moveEnvelope = (i: EnvelopeItem, dir: -1 | 1) => {
    const ix = items.findIndex((x) => x.id === i.id);
    const jx = ix + dir;
    if (ix < 0 || jx < 0 || jx >= items.length) return;
    setItems((p) => {
      const n = [...p];
      [n[ix], n[jx]] = [n[jx], n[ix]];
      return n;
    });
  };
  // ペース超過の判定（今日時点の月の経過率より使用率が先行しているか。バッジ表示と同じ基準で、todayDate の宣言より前に使うためここで日付を取り直す）
  const paceNow = new Date();
  const paceElapsedRatio = paceNow.getDate() / new Date(paceNow.getFullYear(), paceNow.getMonth() + 1, 0).getDate();
  const isPaceOver = (i: EnvelopeItem) => i.budget > 0 && i.spent > 0 && pctOf(i) > paceElapsedRatio;
  const shownItems = sortedItems.filter((i) => (!overOnly || i.spent > i.budget) && (!nearOnly || pctOf(i) >= 0.8) && (!unusedOnly || i.spent === 0) && (!usedOnly || i.spent > 0) && (!usedUpOnly || (i.budget > 0 && i.spent >= i.budget)) && (!noBudgetOnly || i.budget <= 0) && (!hasRemainOnly || i.budget - i.spent > 0) && (!paceOnly || isPaceOver(i)) && (!envQ || i.name.includes(envQ)));
  const totalBudget = items.reduce((s, i) => s + i.budget, 0);
  const totalSpent = items.reduce((s, i) => s + i.spent, 0);
  // 絞り込み中に見えている封筒だけの合計（全体の集計とは別に、今の絞り込み範囲でどれくらい使っているかを表示にも出す。従来は「表示中をコピー」の中だけで計算していた）
  const shownBudget = shownItems.reduce((s, i) => s + i.budget, 0);
  const shownSpent = shownItems.reduce((s, i) => s + i.spent, 0);
  const totalPct = totalBudget > 0 ? Math.min(100, (totalSpent / totalBudget) * 100) : (totalSpent > 0 ? 100 : 0);
  const overCount = items.filter((i) => i.spent > i.budget).length;
  // 予算を超えた封筒の超過額の合計（件数だけでは、どれくらいオーバーしているのかの深刻さが分からないため、警告バナーで金額も出す）
  const overTotal = items.reduce((s, i) => s + Math.max(0, i.spent - i.budget), 0);
  // 月末までの残り日数で残り合計を割った「1日あたりに使える目安」（月末まで均等に使うと1日いくらまで使えるかの目安。残りがマイナスのときはそのままマイナスで出す）
  const todayDate = new Date();
  const daysLeftInMonth = new Date(todayDate.getFullYear(), todayDate.getMonth() + 1, 0).getDate() - todayDate.getDate() + 1;
  const perDayRemain = Math.floor((totalBudget - totalSpent) / Math.max(1, daysLeftInMonth));
  // 今月の経過ペース（今日が月の中で何%進んだか）と使用率を比べるための値。使用率が経過率を上回っていれば月末前に予算を使い切るペースだと分かる
  const daysInMonth = new Date(todayDate.getFullYear(), todayDate.getMonth() + 1, 0).getDate();
  const monthElapsedPct = Math.round((todayDate.getDate() / daysInMonth) * 100);
  const rawTotalPct = totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : (totalSpent > 0 ? 100 : 0);
  const paceOver = totalBudget > 0 && totalSpent > 0 && (totalSpent / totalBudget) > (todayDate.getDate() / daysInMonth);
  // 月末の使用額の見込み（月初から今日までの1日平均ペースが月末まで続いた場合の使用額。ペース超過かどうかだけでなく、月末に金額でいくらまで膨らむかが見えるようにする）
  const projectedMonthEnd = totalSpent > 0 ? Math.round((totalSpent / Math.max(1, todayDate.getDate())) * daysInMonth) : 0;
  const add = () => {
    if (!name.trim()) return;
    setItems((p) => [...p, { id: Date.now(), name: name.trim(), budget: Math.max(0, parseInt(budget) || 0), spent: 0 }]);
    setName("");
  };
  // 支出額を加算する共通処理（手入力・クイックボタンのどちらからでも、直前の支出として取り消せるように記録する）
  const addSpend = (i: EnvelopeItem, amt: number) => {
    if (amt === 0) return;
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, spent: Math.max(0, x.spent + amt) } : x));
    if (amt > 0) {
      setLastSpend((p) => ({ ...p, [i.id]: amt }));
      // プラスの支出は「1回の支出」として回数にも数える（返金などのマイナス調整は回数に含めない）
      setSpendCount((p) => ({ ...p, [i.id]: (p[i.id] ?? 0) + 1 }));
    }
  };
  const spend = (i: EnvelopeItem) => {
    const amt = parseInt(spendInputs[i.id] ?? "") || 0;
    if (amt === 0) return;
    addSpend(i, amt);
    setSpendInputs((p) => ({ ...p, [i.id]: "" }));
  };
  // 直前に追加した支出だけを取り消す（金額を間違えたときの修正用）
  const undoSpend = (i: EnvelopeItem) => {
    const amt = lastSpend[i.id] ?? 0;
    if (amt <= 0) return;
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, spent: Math.max(0, x.spent - amt) } : x));
    setLastSpend((p) => { const n = { ...p }; delete n[i.id]; return n; });
    // 取り消した支出は回数からも1回引く（「あと約何回分」の平均が、取り消した分でずれないようにする）
    setSpendCount((p) => ({ ...p, [i.id]: Math.max(0, (p[i.id] ?? 0) - 1) }));
  };
  // 封筒ごとの「残りを使い切る」「使用額を0に戻す」の取り消し用スナップショット（どちらも従来は直前の支出の記録ごと消えて取り消せなかったため、操作前の使用額と記録を保持する）
  const [lastEnvAction, setLastEnvAction] = useState<{ id: number; name: string; prevSpent: number; prevLastSpend: number } | null>(null);
  const snapshotEnvAction = (i: EnvelopeItem) => {
    setLastEnvAction({ id: i.id, name: i.name, prevSpent: i.spent, prevLastSpend: lastSpend[i.id] ?? 0 });
  };
  // 直前の「使い切る／0に戻す」を取り消して、操作前の使用額と直前の支出の記録を復元する
  const undoEnvAction = () => {
    if (!lastEnvAction) return;
    setItems((p) => p.map((x) => x.id === lastEnvAction.id ? { ...x, spent: lastEnvAction.prevSpent } : x));
    if (lastEnvAction.prevLastSpend > 0) setLastSpend((p) => ({ ...p, [lastEnvAction.id]: lastEnvAction.prevLastSpend }));
    setLastEnvAction(null);
  };
  // 予算クイック増減（±1,000円／±5,000円）の取り消し用スナップショット（ワンタップで予算を書き換えるため、押し間違えたときに予算欄へ打ち直さず元へ戻せるように、変える前の予算を保持する）
  const [lastBudgetChange, setLastBudgetChange] = useState<{ id: number; name: string; prevBudget: number } | null>(null);
  // 予算をクイックボタンで増減する共通処理（下限は0円。実際に変わるときだけ取り消し用に前の予算を記録する）
  const changeBudget = (i: EnvelopeItem, delta: number) => {
    const nextBudget = Math.max(0, i.budget + delta);
    if (nextBudget === i.budget) return;
    setLastBudgetChange({ id: i.id, name: i.name, prevBudget: i.budget });
    setItems((p) => p.map((x) => x.id === i.id ? { ...x, budget: nextBudget } : x));
  };
  // 直前の予算クイック増減を取り消して、変える前の予算に戻す
  const undoBudgetChange = () => {
    if (!lastBudgetChange) return;
    setItems((p) => p.map((x) => x.id === lastBudgetChange.id ? { ...x, budget: lastBudgetChange.prevBudget } : x));
    setLastBudgetChange(null);
  };
  // 直前の「今月の使用額をリセット」の取り消し用スナップショット（リセット前の使用額と直前の支出の記録を保持する）
  const [lastReset, setLastReset] = useState<{ spent: Record<number, number>; lastSpend: Record<number, number>; spendCount: Record<number, number> } | null>(null);
  const resetMonth = () => {
    setLastReset({ spent: Object.fromEntries(items.map((x) => [x.id, x.spent])), lastSpend: { ...lastSpend }, spendCount: { ...spendCount } });
    setItems((p) => p.map((x) => ({ ...x, spent: 0 })));
    setLastSpend({});
    setSpendCount({});
  };
  // 絞り込みで今見えている封筒だけの使用額をリセットする（全体リセットでは、絞り込みで見えている分だけを月替わり扱いにしたいときにも全封筒が0になってしまうため。取り消しは全体リセットと同じ仕組みを使い、使用額は表示中の封筒分だけ・支出の記録は全体の控えを保持して、戻したときに他の封筒の記録まで消えないようにする）
  const resetShownMonth = () => {
    if (shownItems.length === 0 || shownItems.length === items.length) return;
    if (!shownItems.some((x) => x.spent > 0)) return;
    const ids = new Set(shownItems.map((x) => x.id));
    setLastReset({ spent: Object.fromEntries(shownItems.map((x) => [x.id, x.spent])), lastSpend: { ...lastSpend }, spendCount: { ...spendCount } });
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, spent: 0 } : x)));
    setLastSpend((p) => { const n = { ...p }; ids.forEach((id) => delete n[id]); return n; });
    setSpendCount((p) => { const n = { ...p }; ids.forEach((id) => delete n[id]); return n; });
  };
  // 直前のリセットを取り消して、リセット前の使用額と直前の支出の記録を復元する
  const undoResetMonth = () => {
    if (!lastReset) return;
    setItems((p) => p.map((x) => (x.id in lastReset.spent ? { ...x, spent: lastReset.spent[x.id] } : x)));
    setLastSpend(lastReset.lastSpend);
    setSpendCount(lastReset.spendCount);
    setLastReset(null);
  };
  // 全体の集計と封筒ごとの予算・使用・残りをまとめてコピーし、家計の報告やメモへ貼れるようにする（表示中の並び順で出す）
  const copySummary = async () => {
    const lines = [
      t("封筒予算"),
      `${t("月の予算合計")} ${yen(totalBudget)}／${t("使った合計")} ${yen(totalSpent)}／${t("残り合計")} ${yen(totalBudget - totalSpent)}`,
      ...sortedItems.map((i) => {
        const remain = i.budget - i.spent;
        const pct = i.budget > 0 ? Math.round((i.spent / i.budget) * 100) : (i.spent > 0 ? 100 : 0);
        // 画面表示と同じ「月末までの1日あたり」目安もコピーに含める（超過した封筒は目安にならないため付けない）
        const perDayPart = remain >= 0 ? `／${t("月末までの1日あたり")} ${yen(Math.floor(remain / Math.max(1, daysLeftInMonth)))}` : "";
        // 画面表示にある封筒ごとの月末見込みもコピーに含める（従来はコピーだけに無く、貼った先では月末にいくらまで膨らむか分からなかったため。予算を超えそうなら超過見込み額も併記する）
        const projEnd = i.spent > 0 ? Math.round((i.spent / Math.max(1, todayDate.getDate())) * daysInMonth) : 0;
        const projPart = i.spent > 0 ? `／→ ${t("月末")} ${yen(projEnd)}${i.budget > 0 && projEnd > i.budget ? `（${t("超過")} ${yen(projEnd - i.budget)}）` : ""}` : "";
        return `${i.name}：${t("予算")} ${yen(i.budget)}／${t("使用")} ${yen(i.spent)}／${remain < 0 ? `${t("超過")} ${yen(-remain)}` : `${t("残り")} ${yen(remain)}`}（${pct}%）${perDayPart}${projPart}`;
      }),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      setCopiedSummary(false);
    }
  };
  // 絞り込み・並び替えが効いた状態で今見えている封筒だけの集計をコピーする（全体集計は全件対象のまま、こちらは名前検索や「超過だけ」「残りわずかだけ」で絞った結果だけを渡したいとき用）
  const copyShownSummary = async () => {
    if (shownItems.length === 0) return;
    const shownBudget = shownItems.reduce((s, i) => s + i.budget, 0);
    const shownSpent = shownItems.reduce((s, i) => s + i.spent, 0);
    const lines = [
      `${t("封筒予算")}（${shownItems.length}${t("件")}）`,
      `${t("月の予算合計")} ${yen(shownBudget)}／${t("使った合計")} ${yen(shownSpent)}／${t("残り合計")} ${yen(shownBudget - shownSpent)}`,
      ...shownItems.map((i) => {
        const remain = i.budget - i.spent;
        const pct = i.budget > 0 ? Math.round((i.spent / i.budget) * 100) : (i.spent > 0 ? 100 : 0);
        const perDayPart = remain >= 0 ? `／${t("月末までの1日あたり")} ${yen(Math.floor(remain / Math.max(1, daysLeftInMonth)))}` : "";
        // 画面表示にある封筒ごとの月末見込みもコピーに含める（集計コピーと同じく、貼った先で月末にいくらまで膨らむか分かるようにする）
        const projEnd = i.spent > 0 ? Math.round((i.spent / Math.max(1, todayDate.getDate())) * daysInMonth) : 0;
        const projPart = i.spent > 0 ? `／→ ${t("月末")} ${yen(projEnd)}${i.budget > 0 && projEnd > i.budget ? `（${t("超過")} ${yen(projEnd - i.budget)}）` : ""}` : "";
        return `${i.name}：${t("予算")} ${yen(i.budget)}／${t("使用")} ${yen(i.spent)}／${remain < 0 ? `${t("超過")} ${yen(-remain)}` : `${t("残り")} ${yen(remain)}`}（${pct}%）${perDayPart}${projPart}`;
      }),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedShownSummary(true);
      setTimeout(() => setCopiedShownSummary(false), 2000);
    } catch {
      setCopiedShownSummary(false);
    }
  };
  // 封筒名の編集を保存する（空名は反映しない）
  const saveEnvName = () => {
    if (envEditId === null || !envEditName.trim()) return;
    setItems((p) => p.map((x) => x.id === envEditId ? { ...x, name: envEditName.trim() } : x));
    setEnvEditId(null);
  };
  // 封筒を削除する（直前の1件は取り消せるように退避しておく。直前の支出の記録も一緒に退避し、戻したときに取り消し機能まで復元する）
  const deleteEnvelope = (i: EnvelopeItem) => {
    setLastDeletedEnv({ item: i, lastSpendAmt: lastSpend[i.id] ?? 0, spendCountAmt: spendCount[i.id] ?? 0 });
    if (lastBudgetChange && lastBudgetChange.id === i.id) setLastBudgetChange(null);
    if (envEditId === i.id) setEnvEditId(null);
    setItems((p) => p.filter((x) => x.id !== i.id));
    setLastSpend((p) => { const n = { ...p }; delete n[i.id]; return n; });
    setSpendCount((p) => { const n = { ...p }; delete n[i.id]; return n; });
  };
  // 直前に削除した封筒を元に戻す
  const undoDeleteEnvelope = () => {
    if (!lastDeletedEnv) return;
    const { item, lastSpendAmt, spendCountAmt } = lastDeletedEnv;
    setItems((p) => (p.some((x) => x.id === item.id) ? p : [...p, item]));
    if (lastSpendAmt > 0) setLastSpend((p) => ({ ...p, [item.id]: lastSpendAmt }));
    if (spendCountAmt > 0) setSpendCount((p) => ({ ...p, [item.id]: spendCountAmt }));
    setLastDeletedEnv(null);
  };
  // 全封筒削除の取り消し用スナップショット（封筒の削除は1件ずつしかできず、月替わりなどで封筒をまっさらに作り直したいときに何度も消す必要があったため、全封筒をまとめて消せるようにし、誤操作に備えて使用額・直前の支出・支出回数の記録ごと戻せるように保持する。発車ボードの全件削除と同じ考え方）
  const [lastDeletedAllEnv, setLastDeletedAllEnv] = useState<{ items: EnvelopeItem[]; lastSpend: Record<number, number>; spendCount: Record<number, number> } | null>(null);
  // 全ての封筒をまとめて削除する（単件削除・リセット・振替・予算変更の取り消しは古い状態を指すので一緒に消す）
  const deleteAllEnvelopes = () => {
    if (items.length === 0) return;
    setLastDeletedAllEnv({ items, lastSpend: { ...lastSpend }, spendCount: { ...spendCount } });
    setLastDeletedEnv(null);
    setLastReset(null);
    setLastTransfer(null);
    setLastBudgetChange(null);
    setLastEnvAction(null);
    setEnvEditId(null);
    setItems([]);
    setLastSpend({});
    setSpendCount({});
  };
  // 直前の全封筒削除を取り消して、全ての封筒と支出の記録を元に戻す（削除後に追加された封筒があれば、それは残したまま足りない分だけ戻す）
  const undoDeleteAllEnvelopes = () => {
    if (!lastDeletedAllEnv) return;
    setItems((p) => [...p, ...lastDeletedAllEnv.items.filter((x) => !p.some((y) => y.id === x.id))]);
    setLastSpend((p) => ({ ...lastDeletedAllEnv.lastSpend, ...p }));
    setSpendCount((p) => ({ ...lastDeletedAllEnv.spendCount, ...p }));
    setLastDeletedAllEnv(null);
  };
  // 封筒を複製する（同じ予算の封筒をもう1つ作りたいとき用。使用額は0から始める）
  const duplicateEnvelope = (i: EnvelopeItem) => {
    setItems((p) => [...p, { ...i, id: Date.now(), spent: 0 }]);
  };
  // 封筒1件分だけの予算・使用・残りをコピーする（全体集計ではなく、特定の封筒の状況だけを伝えたいとき用）
  const copyEnvelope = async (i: EnvelopeItem) => {
    const remain = i.budget - i.spent;
    const pct = i.budget > 0 ? Math.round((i.spent / i.budget) * 100) : (i.spent > 0 ? 100 : 0);
    const perDayPart = remain >= 0 ? `／${t("月末までの1日あたり")} ${yen(Math.floor(remain / Math.max(1, daysLeftInMonth)))}` : "";
    // 単体コピーにも、画面表示にある月末見込みを含める（集計コピーと同じく、貼った先で月末にいくらまで膨らむか分かるようにする）
    const projEnd = i.spent > 0 ? Math.round((i.spent / Math.max(1, todayDate.getDate())) * daysInMonth) : 0;
    const projPart = i.spent > 0 ? `／→ ${t("月末")} ${yen(projEnd)}${i.budget > 0 && projEnd > i.budget ? `（${t("超過")} ${yen(projEnd - i.budget)}）` : ""}` : "";
    const line = `${i.name}：${t("予算")} ${yen(i.budget)}／${t("使用")} ${yen(i.spent)}／${remain < 0 ? `${t("超過")} ${yen(-remain)}` : `${t("残り")} ${yen(remain)}`}（${pct}%）${perDayPart}${projPart}`;
    try {
      await navigator.clipboard.writeText(line);
      setCopiedEnvId(i.id);
      setTimeout(() => setCopiedEnvId((p) => (p === i.id ? null : p)), 2000);
    } catch {
      setCopiedEnvId(null);
    }
  };
  return (
    <div className={ROOT}>
      <Head icon="wallet" title={t("封筒予算")} sub={t("カテゴリごとの月予算と残額の管理")} acc="emerald" />
      <p className="text-xs text-slate-500 dark:text-slate-400">{t("封筒ごとに月の予算を決めて、使った額を足していく家計管理です。残額と使用率がひと目で分かり、使いすぎると警告します。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-4 gap-2">
        <Kpi k={t("月の予算合計")} v={yen(totalBudget)} acc="emerald" />
        <Kpi k={t("使った合計")} v={yen(totalSpent)} acc="emerald" />
        <Kpi k={t("残り合計")} v={yen(totalBudget - totalSpent)} acc="emerald" />
        <Kpi k={t("月末までの1日あたり")} v={yen(perDayRemain)} acc="emerald" />
      </div>
      {items.length > 0 && (
        <div>
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t("使用")} {Math.round(totalPct)}%</span>
            <span>{yen(totalSpent)} / {yen(totalBudget)}</span>
          </div>
          <div className="relative mt-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-900 ring-1 ring-slate-600">
            <div className={`h-full ${totalSpent > totalBudget ? "bg-rose-500" : totalPct >= 80 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${totalPct}%` }} />
            {/* 今月の経過位置のマーカー（使用率のバーがこの線より右へ出ていたら月末前に使い切るペースだと、文字の比較を読まなくてもバーだけで分かるようにする） */}
            <div className="absolute inset-y-0 w-[3px] -translate-x-1/2 bg-slate-900/60 dark:bg-white/90" style={{ left: `${monthElapsedPct}%` }} title={`${t("今月の経過")} ${monthElapsedPct}%`} aria-hidden="true" />
          </div>
          {/* 月の経過ペースと使用率の比較（使用率が経過率より先行していたら、月末を待たずに使い切るペースだと早めに気づけるようにする） */}
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t("今月の経過")} {monthElapsedPct}%／{t("使用")} {rawTotalPct}%{paceOver ? <span className="ml-1 rounded bg-amber-500/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">{t("ペース超過")}</span> : null}
          </div>
          {/* 月末の使用額の見込み（1日平均ペースで月末まで使った場合の金額。予算を超えそうなら超過見込み額も併記する） */}
          {totalSpent > 0 && (
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t("1日平均")} {yen(Math.round(totalSpent / Math.max(1, todayDate.getDate())))} → {t("月末")} {yen(projectedMonthEnd)}{totalBudget > 0 && projectedMonthEnd > totalBudget ? <span className="ml-1 rounded bg-rose-500/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">{t("超過")} {yen(projectedMonthEnd - totalBudget)}</span> : null}
            </div>
          )}
        </div>
      )}
      {overCount > 0 && <div className="rounded-2xl bg-rose-500/15 px-3 py-2 text-sm text-rose-200"><LucideGlyph name="triangle-alert" size={13} /> {t("予算を超えた封筒があります")}（{overCount}{t("件")}・{t("超過")} {yen(overTotal)}）</div>}
      {/* 絞り込み中は、見えている封筒だけの合計も出す（全体集計だけでは、絞った範囲の使われ方が分からないため） */}
      {(envQ || overOnly || nearOnly || unusedOnly || usedOnly || usedUpOnly || noBudgetOnly || hasRemainOnly || paceOnly) && shownItems.length !== items.length && (
        <div className="rounded-2xl bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">{t("表示中")} {shownItems.length}{t("件")}：{t("月の予算合計")} {yen(shownBudget)}／{t("使った合計")} {yen(shownSpent)}／{t("残り合計")} {yen(shownBudget - shownSpent)}</div>
      )}
      <div className="flex flex-wrap gap-2">
        <input className={`${IN} min-w-32 flex-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("封筒名（例：食費）")} onKeyDown={(e) => e.key === "Enter" && add()} />
        <label className={LBL}>{t("月の予算（円）")}
          <input className={`${IN} w-32`} type="number" min={0} value={budget} onChange={(e) => setBudget(e.target.value)} />
        </label>
        <button className={BTN} onClick={add}>{t("封筒を追加")}</button>
        {/* 追加フォームのクリア（封筒名を打ち間違えた・予算クイック設定を押し間違えたときに、追加せずに初期状態へ戻せるようにする。予算は初期値の10,000円へ戻す） */}
        {(name || budget !== "10000") && <button className={BTN2} onClick={() => { setName(""); setBudget("10000"); }}>{t("クリア")}</button>}
        {/* 予算のクイック設定（よく使う金額をワンタップで予算欄へ入れられるようにする。選んだ金額がそのまま追加時の予算になる） */}
        <span className="flex items-center gap-2">
          {[5000, 10000, 20000, 30000, 50000].map((amt) => (
            <button key={amt} className={budget === String(amt) ? BTN : BTN2} aria-pressed={budget === String(amt)} aria-label={`${t("月の予算（円）")} ${yen(amt)}`} onClick={() => setBudget(String(amt))}>{yen(amt)}</button>
          ))}
        </span>
        <button className={BTN2} onClick={resetMonth}>{t("今月の使用額をリセット")}</button>
        {/* 全封筒削除（封筒をまっさらに作り直したいとき用。直後は下の取り消しバーから丸ごと戻せる） */}
        {items.length > 1 && <button className={BTN2} onClick={deleteAllEnvelopes}>{t("全て削除")}</button>}
        {/* 絞り込み中だけ出す「表示中だけリセット」（全体リセットと違い、今見えている封筒の使用額だけを0に戻す。取り消しバーも全体リセットと共通で出る） */}
        {(envQ || overOnly || nearOnly || unusedOnly || usedOnly || usedUpOnly || noBudgetOnly || hasRemainOnly || paceOnly) && shownItems.length > 0 && shownItems.length !== items.length && shownItems.some((x) => x.spent > 0) && <button className={BTN2} onClick={resetShownMonth}>{t("表示中の使用額をリセット")}</button>}
        {items.length > 0 && <button className={BTN2} onClick={copySummary}>{copiedSummary ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("集計をコピー")}</span>}</button>}
        {(envQ || overOnly || nearOnly || unusedOnly || usedOnly || usedUpOnly || noBudgetOnly || hasRemainOnly || paceOnly) && shownItems.length > 0 && <button className={BTN2} onClick={copyShownSummary}>{copiedShownSummary ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("表示中をコピー")}</span>}</button>}
        {items.length > 0 && (
          <span className="flex items-center gap-2">
            <button className={overOnly ? BTN : BTN2} aria-pressed={overOnly} onClick={() => setOverOnly(!overOnly)}>{t("超過だけ")}</button>
            {overOnly && <span className="text-xs text-slate-500 dark:text-slate-400">{shownItems.length}{t("件")}</span>}
          </span>
        )}
        {items.length > 0 && (
          <span className="flex items-center gap-2">
            <button className={nearOnly ? BTN : BTN2} aria-pressed={nearOnly} onClick={() => setNearOnly(!nearOnly)}>{t("残りわずかだけ")}</button>
            {nearOnly && <span className="text-xs text-slate-500 dark:text-slate-400">{shownItems.length}{t("件")}</span>}
          </span>
        )}
        {items.length > 0 && (
          <span className="flex items-center gap-2">
            <button className={unusedOnly ? BTN : BTN2} aria-pressed={unusedOnly} onClick={() => setUnusedOnly(!unusedOnly)}>{t("未使用だけ")}</button>
            {unusedOnly && <span className="text-xs text-slate-500 dark:text-slate-400">{shownItems.length}{t("件")}</span>}
          </span>
        )}
        {items.length > 0 && (
          <span className="flex items-center gap-2">
            <button className={usedOnly ? BTN : BTN2} aria-pressed={usedOnly} onClick={() => setUsedOnly(!usedOnly)}>{t("使用中だけ")}</button>
            {usedOnly && <span className="text-xs text-slate-500 dark:text-slate-400">{shownItems.length}{t("件")}</span>}
          </span>
        )}
        {items.length > 0 && (
          <span className="flex items-center gap-2">
            <button className={usedUpOnly ? BTN : BTN2} aria-pressed={usedUpOnly} onClick={() => setUsedUpOnly(!usedUpOnly)}>{t("使い切っただけ")}</button>
            {usedUpOnly && <span className="text-xs text-slate-500 dark:text-slate-400">{shownItems.length}{t("件")}</span>}
          </span>
        )}
        {items.length > 0 && (
          <span className="flex items-center gap-2">
            <button className={noBudgetOnly ? BTN : BTN2} aria-pressed={noBudgetOnly} onClick={() => setNoBudgetOnly(!noBudgetOnly)}>{t("予算未設定だけ")}</button>
            {noBudgetOnly && <span className="text-xs text-slate-500 dark:text-slate-400">{shownItems.length}{t("件")}</span>}
          </span>
        )}
        {items.length > 0 && (
          <span className="flex items-center gap-2">
            <button className={hasRemainOnly ? BTN : BTN2} aria-pressed={hasRemainOnly} onClick={() => setHasRemainOnly(!hasRemainOnly)}>{t("残りありだけ")}</button>
            {hasRemainOnly && <span className="text-xs text-slate-500 dark:text-slate-400">{shownItems.length}{t("件")}</span>}
          </span>
        )}
        {items.length > 0 && (
          <span className="flex items-center gap-2">
            <button className={paceOnly ? BTN : BTN2} aria-pressed={paceOnly} onClick={() => setPaceOnly(!paceOnly)}>{t("ペース超過だけ")}</button>
            {paceOnly && <span className="text-xs text-slate-500 dark:text-slate-400">{shownItems.length}{t("件")}</span>}
          </span>
        )}
        {items.length > 0 && (
          <span className="flex flex-1 items-center gap-2">
            <input className={`${IN} min-w-40 flex-1`} value={envQuery} onChange={(e) => setEnvQuery(e.target.value)} placeholder={t("封筒名で絞り込み")} aria-label={t("封筒名で絞り込み")} />
            {envQ && <span className="text-xs text-slate-500 dark:text-slate-400">{shownItems.length}{t("件")}</span>}
            {envQ && <button className={BTN2} onClick={() => setEnvQuery("")}>{t("クリア")}</button>}
          </span>
        )}
        {/* 名前検索・超過だけ・残りわずかだけ・未使用だけ・使用中だけをまとめて解除する（個別に外し直さなくて済むようにする） */}
        {(envQ || overOnly || nearOnly || unusedOnly || usedOnly || usedUpOnly || noBudgetOnly || hasRemainOnly || paceOnly) && <button className={BTN2} onClick={() => { setEnvQuery(""); setOverOnly(false); setNearOnly(false); setUnusedOnly(false); setUsedOnly(false); setUsedUpOnly(false); setNoBudgetOnly(false); setHasRemainOnly(false); setPaceOnly(false); }}>{t("絞り込みをリセット")}</button>}
        {items.length > 1 && (
          <label className={LBL}>{t("並び替え")}
            <select className={SEL} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
              <option value="default">{t("登録順")}</option>
              <option value="pct">{t("使用率が高い順")}</option>
              <option value="pctAsc">{t("使用率が低い順")}</option>
              <option value="remain">{t("残りが少ない順")}</option>
              <option value="remainDesc">{t("残りが多い順")}</option>
              <option value="budgetDesc">{t("予算が多い順")}</option>
              <option value="budgetAsc">{t("予算が少ない順")}</option>
              <option value="spentDesc">{t("使用額が多い順")}</option>
              <option value="spentAsc">{t("使用額が少ない順")}</option>
              <option value="name">{t("名前順")}</option>
            </select>
          </label>
        )}
      </div>
      {/* 封筒間の予算の振替（余った封筒の予算を使いすぎた封筒へ回す。移動元の予算を超える額は実行できないようにし、移動元の現在の予算も併記する） */}
      {items.length > 1 && transferFromId !== null && transferToId !== null && (
        <div className="flex flex-wrap items-center gap-2">
          <span className={SECT}>{t("予算の振替")}</span>
          <label className={LBL}>{t("移動元")}
            <select className={SEL} value={transferFromId} aria-label={t("移動元")} onChange={(e) => setTransferFrom(parseInt(e.target.value))}>
              {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </label>
          <span className="text-xs text-slate-500 dark:text-slate-400">→</span>
          <label className={LBL}>{t("移動先")}
            <select className={SEL} value={transferToId} aria-label={t("移動先")} onChange={(e) => setTransferTo(parseInt(e.target.value))}>
              {items.filter((i) => i.id !== transferFromId).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </label>
          <button className={BTN2} aria-label={`${t("移動元")}と${t("移動先")}を${t("入れ替え")}`} onClick={swapTransfer}><LucideGlyph name="arrow-right-left" size={13} /> {t("入れ替え")}</button>
          <input className={`${IN} w-28`} type="number" min={0} value={transferAmt} onChange={(e) => setTransferAmt(e.target.value)} placeholder={t("金額（円）")} aria-label={t("金額（円）")} onKeyDown={(e) => e.key === "Enter" && transferBudget()} />
          {/* 振替金額のクイックチップ（よく使う額と、移動元の予算全額をワンタップで金額欄へ入れられるようにする。全額チップは移動元を切り替えるとその封筒の予算に追随する） */}
          {[1000, 5000].map((amt) => (
            <button key={amt} className={transferAmt === String(amt) ? BTN : BTN2} aria-pressed={transferAmt === String(amt)} aria-label={`${t("金額（円）")} ${yen(amt)}`} onClick={() => setTransferAmt(String(amt))}>{yen(amt)}</button>
          ))}
          {transferFromEnv && transferFromEnv.budget > 0 && <button className={transferAmt === String(transferFromEnv.budget) ? BTN : BTN2} aria-pressed={transferAmt === String(transferFromEnv.budget)} onClick={() => setTransferAmt(String(transferFromEnv.budget))}>{t("全て")}（{yen(transferFromEnv.budget)}）</button>}
          {/* 半額チップ（全額は動かしすぎ・固定額チップでは中途半端、というときに移動元の予算の半分だけを回せるようにする。固定額チップ（1,000円／5,000円）と同額になるときは重ねて出さない） */}
          {transferFromEnv && Math.floor(transferFromEnv.budget / 2) > 0 && Math.floor(transferFromEnv.budget / 2) !== transferFromEnv.budget && ![1000, 5000].includes(Math.floor(transferFromEnv.budget / 2)) && <button className={transferAmt === String(Math.floor(transferFromEnv.budget / 2)) ? BTN : BTN2} aria-pressed={transferAmt === String(Math.floor(transferFromEnv.budget / 2))} onClick={() => setTransferAmt(String(Math.floor(transferFromEnv.budget / 2)))}>{t("半分")}（{yen(Math.floor(transferFromEnv.budget / 2))}）</button>}
          {/* 残り全額チップ（予算全額ではなく、まだ使っていない残りだけを移したいとき用。すでに使った分まで予算ごと動かすと移動元が超過表示になるため、残りと予算が一致しないときだけ出す） */}
          {transferFromEnv && transferFromEnv.spent > 0 && transferFromEnv.budget - transferFromEnv.spent > 0 && <button className={transferAmt === String(transferFromEnv.budget - transferFromEnv.spent) ? BTN : BTN2} aria-pressed={transferAmt === String(transferFromEnv.budget - transferFromEnv.spent)} onClick={() => setTransferAmt(String(transferFromEnv.budget - transferFromEnv.spent))}>{t("残り")}（{yen(transferFromEnv.budget - transferFromEnv.spent)}）</button>}
          {/* 超過分チップ（既存チップは全て移動元の予算・残り基準だが、移動先が予算を超えているときは、その超過額ちょうどを埋める額が知りたいため、移動先の不足分から金額を決められるようにする） */}
          {transferToEnv && transferToEnv.spent > transferToEnv.budget && <button className={transferAmt === String(transferToEnv.spent - transferToEnv.budget) ? BTN : BTN2} aria-pressed={transferAmt === String(transferToEnv.spent - transferToEnv.budget)} onClick={() => setTransferAmt(String(transferToEnv.spent - transferToEnv.budget))}>{t("超過")}（{yen(transferToEnv.spent - transferToEnv.budget)}）</button>}
          {/* 移動先の残りチップ（移動先がまだ予算内に収まっているときは、その残りちょうどの額を移せば移動先の予算を使い切る形にできる。既存チップは移動元の予算・残りと移動先の超過分が基準で、移動先の残りから金額を決める手段が無かったため。固定額チップや移動元基準のチップと同額になるときは重ねて出さない） */}
          {transferToEnv && transferToEnv.budget - transferToEnv.spent > 0 && ![1000, 5000].includes(transferToEnv.budget - transferToEnv.spent) && (!transferFromEnv || (transferToEnv.budget - transferToEnv.spent !== transferFromEnv.budget && transferToEnv.budget - transferToEnv.spent !== Math.floor(transferFromEnv.budget / 2) && transferToEnv.budget - transferToEnv.spent !== transferFromEnv.budget - transferFromEnv.spent)) && <button className={transferAmt === String(transferToEnv.budget - transferToEnv.spent) ? BTN : BTN2} aria-pressed={transferAmt === String(transferToEnv.budget - transferToEnv.spent)} onClick={() => setTransferAmt(String(transferToEnv.budget - transferToEnv.spent))}>{t("移動先")}の{t("残り")}（{yen(transferToEnv.budget - transferToEnv.spent)}）</button>}
          {transferFromEnv && <span className="text-xs text-slate-500 dark:text-slate-400">{transferFromEnv.name}：{t("予算")} {yen(transferFromEnv.budget)}</span>}
          {/* 振替の実行前プレビュー（金額を入れた時点で、振替後に両封筒の予算と残りがどうなるかを出す。実行してから「思ったのと違う」と取り消す手間を減らすため、実行できる金額のときだけ出す） */}
          {transferFromEnv && transferToEnv && transferAmtNum > 0 && transferAmtNum <= transferFromEnv.budget && (
            <span className="w-full text-xs text-slate-500 dark:text-slate-400">
              {transferFromEnv.name}：{t("予算")} {yen(transferFromEnv.budget - transferAmtNum)}／{t("残り")} {yen(transferFromEnv.budget - transferAmtNum - transferFromEnv.spent)} → {transferToEnv.name}：{t("予算")} {yen(transferToEnv.budget + transferAmtNum)}／{t("残り")} {yen(transferToEnv.budget + transferAmtNum - transferToEnv.spent)}
            </span>
          )}
          <button className={BTN} disabled={transferAmtNum <= 0 || !transferFromEnv || transferAmtNum > transferFromEnv.budget} onClick={transferBudget}>{t("振替")}</button>
        </div>
      )}
      {/* 振替の取り消しバー（移動元・移動先の両封筒が残っているときだけ出す。振替額と向きを表示して、戻す内容が分かるようにする） */}
      {lastTransfer && items.some((x) => x.id === lastTransfer.fromId) && items.some((x) => x.id === lastTransfer.toId) && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("予算の振替")}：{lastTransfer.fromName} → {lastTransfer.toName} {yen(lastTransfer.amt)}</span>
          <button className={BTN2} onClick={undoTransfer}><LucideGlyph name="undo-2" size={13} /> {t("直前の操作を取り消す")}</button>
          <button className={BTN2} onClick={() => setLastTransfer(null)}>{t("閉じる")}</button>
        </div>
      )}
      {/* 封筒名チップでワンタップ絞り込み（名前検索へ打ち込まなくても封筒単位で見られるようにする。同じチップをもう一度押すと解除する） */}
      {items.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className={SECT}>{t("封筒名で絞り込み")}</span>
          {items.map((i) => (
            <button key={i.id} className={envQ === i.name ? BTN : BTN2} aria-pressed={envQ === i.name} onClick={() => setEnvQuery(envQ === i.name ? "" : i.name)}>{i.name}</button>
          ))}
        </div>
      )}
      {lastDeletedEnv && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{lastDeletedEnv.item.name}</span>
          <button className={BTN2} onClick={undoDeleteEnvelope}><LucideGlyph name="undo-2" size={13} /> {t("削除を取り消す")}</button>
          <button className={BTN2} onClick={() => setLastDeletedEnv(null)}>{t("閉じる")}</button>
        </div>
      )}
      {/* 全封筒削除の取り消しバー（全封筒をまとめて消した直後だけ出す。件数を表示して、戻す対象が分かるようにする） */}
      {lastDeletedAllEnv && lastDeletedAllEnv.items.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("全て削除")}：{lastDeletedAllEnv.items.length}{t("件")}</span>
          <button className={BTN2} onClick={undoDeleteAllEnvelopes}><LucideGlyph name="undo-2" size={13} /> {t("削除を取り消す")}</button>
          <button className={BTN2} onClick={() => setLastDeletedAllEnv(null)}>{t("閉じる")}</button>
        </div>
      )}
      {lastReset && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("今月の使用額をリセット")}</span>
          <button className={BTN2} onClick={undoResetMonth}><LucideGlyph name="undo-2" size={13} /> {t("リセットを取り消す")}</button>
          <button className={BTN2} onClick={() => setLastReset(null)}>{t("閉じる")}</button>
        </div>
      )}
      {lastEnvAction && items.some((x) => x.id === lastEnvAction.id) && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{lastEnvAction.name}：{t("使用")} {yen(lastEnvAction.prevSpent)}</span>
          <button className={BTN2} onClick={undoEnvAction}><LucideGlyph name="undo-2" size={13} /> {t("直前の操作を取り消す")}</button>
          <button className={BTN2} onClick={() => setLastEnvAction(null)}>{t("閉じる")}</button>
        </div>
      )}
      {/* 予算クイック増減の取り消しバー（対象の封筒が残っているときだけ出す。変更前の予算を表示して、戻す先が分かるようにする） */}
      {lastBudgetChange && items.some((x) => x.id === lastBudgetChange.id) && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{lastBudgetChange.name}：{t("予算")} {yen(lastBudgetChange.prevBudget)}</span>
          <button className={BTN2} onClick={undoBudgetChange}><LucideGlyph name="undo-2" size={13} /> {t("直前の操作を取り消す")}</button>
          <button className={BTN2} onClick={() => setLastBudgetChange(null)}>{t("閉じる")}</button>
        </div>
      )}
      <div className="flex flex-col gap-2">
        {items.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("まだ封筒が登録されていません。")}</p>}
        {items.length > 0 && shownItems.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う封筒がありません。")}</p>}
        {shownItems.map((i) => {
          const remain = i.budget - i.spent;
          const pct = i.budget > 0 ? Math.min(100, (i.spent / i.budget) * 100) : (i.spent > 0 ? 100 : 0);
          const over = i.spent > i.budget;
          // 封筒ごとの「月末までの1日あたり」目安（KPIは合計分のみのため、封筒単位でも均等に使うと1日いくらまでか分かるようにする。超過時は出さない）
          const perDay = Math.floor(remain / Math.max(1, daysLeftInMonth));
          // 封筒ごとの月末の使用額の見込み（月初から今日までの1日平均ペースが月末まで続いた場合の金額。全体の見込みはあるが封筒単位では無かったため、どの封筒が月末にいくらまで膨らむかが見えるようにする）
          const projMonthEnd = i.spent > 0 ? Math.round((i.spent / Math.max(1, todayDate.getDate())) * daysInMonth) : 0;
          // 封筒ごとの「使い切る見込み日」（月初から今日までの1日平均ペースで残りを使い続けると何日に尽きるか。月内に尽きる見込みのときだけ日付を出し、月末まで持つ封筒や未使用・超過済みの封筒では出さない）
          const elapsedDays = Math.max(1, todayDate.getDate());
          const dailyAvgEnv = i.spent > 0 ? i.spent / elapsedDays : 0;
          const exhaustDay = dailyAvgEnv > 0 && remain > 0 ? todayDate.getDate() + Math.ceil(remain / dailyAvgEnv) : null;
          const exhaustDateText = exhaustDay !== null && exhaustDay <= daysInMonth ? `${todayDate.getMonth() + 1}/${exhaustDay}` : null;
          // 封筒ごとの「あと約何回分」（今までの1回あたりの平均支出で、残りがあと何回分あるかの目安。支出の記録が無い封筒や、すでに残りが無い封筒では出さない）
          const spendCnt = spendCount[i.id] ?? 0;
          const avgPerSpend = spendCnt > 0 && i.spent > 0 ? i.spent / spendCnt : 0;
          const timesLeft = avgPerSpend > 0 && remain > 0 ? Math.floor(remain / avgPerSpend) : 0;
          return (
            <div key={i.id} className={`rounded-2xl px-3 py-2 ring-1 ${over ? "bg-rose-500/10 ring-rose-500/50" : "bg-slate-100 dark:bg-slate-800/60 ring-slate-300 dark:ring-slate-700"}`}>
              <div className="flex flex-wrap items-center gap-2">
                {envEditId === i.id ? (
                  <span className="flex min-w-40 flex-1 flex-wrap items-center gap-2">
                    <input className={`${IN} min-w-32 flex-1`} value={envEditName} onChange={(e) => setEnvEditName(e.target.value)} placeholder={t("封筒名（例：食費）")} aria-label={t("封筒名（例：食費）")} onKeyDown={(e) => e.key === "Enter" && saveEnvName()} />
                    <button className={BTN} onClick={saveEnvName}>{t("保存")}</button>
                    <button className={BTN2} onClick={() => setEnvEditId(null)}>{t("キャンセル")}</button>
                  </span>
                ) : (
                  <span className="flex-1 font-medium">{i.name}
                    <span className="block text-xs text-slate-500 dark:text-slate-400">{t("予算")} {yen(i.budget)}／{t("使用")} {yen(i.spent)}</span>
                    {!over && <span className="block text-xs text-slate-500 dark:text-slate-400">{t("月末までの1日あたり")} {yen(perDay)}</span>}
                    {/* 封筒ごとの1日平均の使用額（月初から今日までの実績ペース。残りの日割り目安とは別に、実際に1日いくら使ってきたかが見えるようにする） */}
                    {i.spent > 0 && <span className="block text-xs text-slate-500 dark:text-slate-400">{t("1日平均")} {yen(Math.round(i.spent / Math.max(1, todayDate.getDate())))}</span>}
                    {/* 封筒ごとの「あと約何回分」（1回平均の支出額とセットで出す。日割り目安や月末見込みとは別に、買い物の回数感覚で残りが掴めるようにする） */}
                    {avgPerSpend > 0 && remain > 0 && <span className="block text-xs text-slate-500 dark:text-slate-400">{t("あと")}約{timesLeft}{t("回分")}（{t("1回平均")} {yen(Math.round(avgPerSpend))}・{spendCnt}{t("回")}）</span>}
                    {/* 封筒ごとの月末見込み（今のペースが続いた場合の月末の使用額。予算を超えそうなら超過見込み額もバッジで併記する） */}
                    {i.spent > 0 && <span className="block text-xs text-slate-500 dark:text-slate-400">→ {t("月末")} {yen(projMonthEnd)}{i.budget > 0 && projMonthEnd > i.budget ? <span className="ml-1 rounded bg-rose-500/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">{t("超過")} {yen(projMonthEnd - i.budget)}</span> : null}</span>}
                    {/* 封筒ごとの使い切る見込み日（月末見込みの金額とは別に、今のペースだと何日に残りが尽きるかを日付で出す。月内に尽きる封筒だけに出る） */}
                    {exhaustDateText && <span className="block text-xs text-slate-500 dark:text-slate-400">{t("使い切る見込み")}：{exhaustDateText}</span>}
                  </span>
                )}
                {envEditId !== i.id && <button className="text-emerald-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" title={`${i.name}を編集`} aria-label={`${i.name}を編集`} onClick={() => { setEnvEditId(i.id); setEnvEditName(i.name); }}><LucideGlyph name="pencil" size={13} /></button>}
                {/* 封筒の上下移動（登録順表示で絞り込みが無いときだけ出す。並び替えや絞り込みが効いているときは見えている順と登録順が一致しないため出さない） */}
                {envEditId !== i.id && sort === "default" && !envFiltering && <button className="text-emerald-400 disabled:opacity-40 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20 disabled:cursor-not-allowed" title={`${i.name}を上へ移動`} aria-label={`${i.name}を上へ移動`} disabled={items.findIndex((x) => x.id === i.id) === 0} onClick={() => moveEnvelope(i, -1)}><LucideGlyph name="chevron-up" size={14} /></button>}
                {envEditId !== i.id && sort === "default" && !envFiltering && <button className="text-emerald-400 disabled:opacity-40 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20 disabled:cursor-not-allowed" title={`${i.name}を下へ移動`} aria-label={`${i.name}を下へ移動`} disabled={items.findIndex((x) => x.id === i.id) === items.length - 1} onClick={() => moveEnvelope(i, 1)}><LucideGlyph name="chevron-down" size={14} /></button>}
                <label className={LBL}>{t("月の予算（円）")}
                  <input className={`${IN} w-28`} type="number" min={0} value={i.budget} aria-label={`${i.name}の${t("月の予算（円）")}`} onChange={(e) => { if (lastBudgetChange && lastBudgetChange.id === i.id) setLastBudgetChange(null); if (lastTransfer && (lastTransfer.fromId === i.id || lastTransfer.toId === i.id)) setLastTransfer(null); setItems((p) => p.map((x) => x.id === i.id ? { ...x, budget: Math.max(0, parseInt(e.target.value) || 0) } : x)); }} />
                </label>
                {/* 使用額の直接編集（従来は支出の加算・0戻し・残りを使い切るしかなく、レシート合計などで使用額そのものを直したいときに足し引きで合わせるしかなかったため、予算と同じように欄で直接直せるようにする。直接直したら、その封筒の「直前の支出」の取り消し記録と使い切り／0戻しの取り消し記録は古い金額を指すので一緒に消す） */}
                <label className={LBL}>{t("使った額（円）")}
                  <input className={`${IN} w-28`} type="number" min={0} value={i.spent} aria-label={`${i.name}の${t("使った額（円）")}`} onChange={(e) => { const v = Math.max(0, parseInt(e.target.value) || 0); setItems((p) => p.map((x) => x.id === i.id ? { ...x, spent: v } : x)); setLastSpend((p) => { if (!(i.id in p)) return p; const n = { ...p }; delete n[i.id]; return n; }); if (lastEnvAction && lastEnvAction.id === i.id) setLastEnvAction(null); }} />
                </label>
                {/* 予算を1,000円単位で増減する（予算欄へ打ち直さなくても、月途中の予算調整をワンタップでできるようにする。下限は0円。取り消しは changeBudget が記録する） */}
                <button className={BTN2} aria-label={`${i.name}の${t("月の予算（円）")}を${yen(1000)}減らす`} onClick={() => changeBudget(i, -1000)}>-{yen(1000)}</button>
                <button className={BTN2} aria-label={`${i.name}の${t("月の予算（円）")}を${yen(1000)}増やす`} onClick={() => changeBudget(i, 1000)}>+{yen(1000)}</button>
                {/* 予算を5,000円単位でも増減できるようにする（大きめの予算見直しを1,000円ボタンの連打なしで済ませたいとき用。下限は0円） */}
                <button className={BTN2} aria-label={`${i.name}の${t("月の予算（円）")}を${yen(5000)}減らす`} onClick={() => changeBudget(i, -5000)}>-{yen(5000)}</button>
                <button className={BTN2} aria-label={`${i.name}の${t("月の予算（円）")}を${yen(5000)}増やす`} onClick={() => changeBudget(i, 5000)}>+{yen(5000)}</button>
                <span className={`font-mono text-sm font-semibold ${over ? "text-rose-300" : "text-emerald-300"}`}>{over ? `${t("超過")} ${yen(-remain)}` : `${t("残り")} ${yen(remain)}`}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">{Math.round(pct)}%</span>
                {/* 封筒ごとのペース超過バッジ（その封筒の使用率が今月の経過率より先行していたら出す。全体のペース表示とは別に、どの封筒が速いのかを特定できるようにする） */}
                {i.budget > 0 && i.spent > 0 && (i.spent / i.budget) > (todayDate.getDate() / daysInMonth) && <span className="rounded bg-amber-500/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">{t("ペース超過")}</span>}
                <button className={BTN2} onClick={() => duplicateEnvelope(i)}>{t("複製")}</button>
                <button className="text-emerald-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" title={`${i.name}をコピー`} aria-label={`${i.name}をコピー`} onClick={() => copyEnvelope(i)}>{copiedEnvId === i.id ? "✓" : "⧉"}</button>
                <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${i.name}を削除`} onClick={() => deleteEnvelope(i)}><LucideGlyph name="x" size={13} /></button>
              </div>
              <div className="relative mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-900 ring-1 ring-slate-600">
                <div className={`h-full ${over ? "bg-rose-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${pct}%` }} />
                {/* 封筒ごとのバーにも今月の経過位置のマーカーを出す（全体バーにだけあると、どの封筒がペース超過なのかをバー単体では比べられないため。予算未設定の封筒には出さない） */}
                {i.budget > 0 && <div className="absolute inset-y-0 w-[3px] -translate-x-1/2 bg-slate-900/60 dark:bg-white/90" style={{ left: `${monthElapsedPct}%` }} title={`${t("今月の経過")} ${monthElapsedPct}%`} aria-hidden="true" />}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input className={`${IN} w-32`} type="number" value={spendInputs[i.id] ?? ""} onChange={(e) => setSpendInputs((p) => ({ ...p, [i.id]: e.target.value }))} placeholder={t("使った額（円）")} onKeyDown={(e) => e.key === "Enter" && spend(i)} />
                <button className={BTN} onClick={() => spend(i)}>{t("支出を追加")}</button>
                {/* 残り全額を支出入力欄へ入れるチップ（「残りを使い切る」は即時に使用額へ反映されるが、こちらは入力欄へ入れるだけなので、金額を確認・調整してから「支出を追加」で確定できる。残りが無い封筒では出さない） */}
                {remain > 0 && <button className={spendInputs[i.id] === String(remain) ? BTN : BTN2} aria-pressed={spendInputs[i.id] === String(remain)} aria-label={`${i.name}の${t("残り")} ${yen(remain)}`} onClick={() => setSpendInputs((p) => ({ ...p, [i.id]: String(remain) }))}>{t("残り")}（{yen(remain)}）</button>}
                {/* 1日あたり目安を支出入力欄へ入れるチップ（残り全額チップとは別に、今日の分として目安額だけを入れたいとき用。入力欄へ入れるだけなので金額を確認・調整してから確定できる。残り全額と同額になるときは重ねて出さない） */}
                {perDay > 0 && perDay !== remain && <button className={spendInputs[i.id] === String(perDay) ? BTN : BTN2} aria-pressed={spendInputs[i.id] === String(perDay)} aria-label={`${i.name}の${t("月末までの1日あたり")} ${yen(perDay)}`} onClick={() => setSpendInputs((p) => ({ ...p, [i.id]: String(perDay) }))}>{t("月末までの1日あたり")}（{yen(perDay)}）</button>}
                {/* 1回平均を支出入力欄へ入れるチップ（残り全額・1日あたりとは別に、いつもの1回分の買い物額をそのまま入れたいとき用。入力欄へ入れるだけなので金額を確認・調整してから確定できる。残り全額・1日あたりと同額になるときは重ねて出さない） */}
                {avgPerSpend > 0 && Math.round(avgPerSpend) !== remain && Math.round(avgPerSpend) !== perDay && <button className={spendInputs[i.id] === String(Math.round(avgPerSpend)) ? BTN : BTN2} aria-pressed={spendInputs[i.id] === String(Math.round(avgPerSpend))} aria-label={`${i.name}の${t("1回平均")} ${yen(Math.round(avgPerSpend))}`} onClick={() => setSpendInputs((p) => ({ ...p, [i.id]: String(Math.round(avgPerSpend)) }))}>{t("1回平均")}（{yen(Math.round(avgPerSpend))}）</button>}
                {/* 残りの半分を支出入力欄へ入れるチップ（残り全額では多すぎるが、残りの半分だけ使ったことにして様子を見たいとき用。入力欄へ入れるだけなので金額を確認・調整してから確定できる。残り全額・1日あたり・1回平均と同額になるときは重ねて出さない） */}
                {remain >= 2 && Math.floor(remain / 2) !== remain && Math.floor(remain / 2) !== perDay && Math.floor(remain / 2) !== Math.round(avgPerSpend) && <button className={spendInputs[i.id] === String(Math.floor(remain / 2)) ? BTN : BTN2} aria-pressed={spendInputs[i.id] === String(Math.floor(remain / 2))} aria-label={`${i.name}の${t("残り")}の${t("半分")} ${yen(Math.floor(remain / 2))}`} onClick={() => setSpendInputs((p) => ({ ...p, [i.id]: String(Math.floor(remain / 2)) }))}>{t("半分")}（{yen(Math.floor(remain / 2))}）</button>}
                {/* クイック支出は5,000円も用意する（家電・まとめ買いなど大きめの支出を、1,000円ボタンの連打や金額入力なしで足せるようにする） */}
                {[100, 500, 1000, 5000].map((amt) => (
                  <button key={amt} className={BTN2} aria-label={`${i.name}に${yen(amt)}の${t("支出を追加")}`} onClick={() => addSpend(i, amt)}>+{yen(amt)}</button>
                ))}
                {/* 支出の戻しクイックボタン（返金があったときや金額を間違えて足したときに、使った額をワンタップで減らせるようにする。1,000円の戻しも用意し、大きめの返金・間違えて足した1,000円クイック支出の相殺にも使える。addSpend の負数対応で0円未満にはならず、直前の支出の取り消し記録は上書きしない） */}
                {i.spent > 0 && [100, 500, 1000, 5000].map((amt) => (
                  <button key={amt} className={BTN2} aria-label={`${i.name}の${t("使用")} -${yen(amt)}`} onClick={() => addSpend(i, -amt)}>-{yen(amt)}</button>
                ))}
                {i.budget > 0 && i.spent < i.budget && <button className={BTN2} onClick={() => { snapshotEnvAction(i); setItems((p) => p.map((x) => x.id === i.id ? { ...x, spent: x.budget } : x)); setLastSpend((p) => { const n = { ...p }; delete n[i.id]; return n; }); }}>{t("残りを使い切る")}</button>}
                {/* 前回と同じ額をもう一度追加する（定期的に同じ額を使う封筒で、金額を打ち直さなくて済むようにする。追加自体も直前の支出として記録されるので取り消しも効く） */}
                {(lastSpend[i.id] ?? 0) > 0 && <button className={BTN2} aria-label={`${i.name}に${t("前回と同じ")} ${yen(lastSpend[i.id])}の${t("支出を追加")}`} onClick={() => addSpend(i, lastSpend[i.id])}>+ {t("前回と同じ")}（{yen(lastSpend[i.id])}）</button>}
                {(lastSpend[i.id] ?? 0) > 0 && i.spent > 0 && <button className={BTN2} onClick={() => undoSpend(i)}><LucideGlyph name="undo-2" size={13} /> {t("直前の支出を取り消す")}（{yen(lastSpend[i.id])}）</button>}
                {i.spent > 0 && <button className={BTN2} onClick={() => { snapshotEnvAction(i); setItems((p) => p.map((x) => x.id === i.id ? { ...x, spent: 0 } : x)); setLastSpend((p) => { const n = { ...p }; delete n[i.id]; return n; }); }}>{t("使用額を0に戻す")}</button>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- レシピボックス ---------------- */
export interface RecipeIngredient { name: string; amount: number; unit: string }
export interface RecipeItem { id: number; name: string; servings: number; ingredients: RecipeIngredient[]; steps: string; fav: boolean }
export function RecipeboxApp() {
  const [items, setItems] = useLocal<RecipeItem[]>("webos.recipebox.items", [
    { id: 1, name: "肉じゃが", servings: 2, fav: false, steps: "1. 具材を一口大に切る\n2. 油で炒め、水・調味料を加えて煮る\n3. 落し蓋をして15分煮込み、味をなじませる", ingredients: [
      { name: "じゃがいも", amount: 3, unit: "個" }, { name: "牛肉", amount: 200, unit: "g" }, { name: "玉ねぎ", amount: 1, unit: "個" }, { name: "しょうゆ", amount: 3, unit: "大さじ" }, { name: "砂糖", amount: 2, unit: "大さじ" },
    ] },
    { id: 2, name: "味噌汁", servings: 2, fav: true, steps: "1. だし汁を温める\n2. 具材を加えて煮る\n3. 火を止めて味噌を溶き入れる", ingredients: [
      { name: "水", amount: 400, unit: "ml" }, { name: "味噌", amount: 2, unit: "大さじ" }, { name: "豆腐", amount: 0.5, unit: "丁" }, { name: "わかめ", amount: 5, unit: "g" },
    ] },
  ]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  // 直前に削除したレシピ（誤って消したときに1件だけ元に戻せるように保持する）
  const [lastDeletedRecipe, setLastDeletedRecipe] = useState<RecipeItem | null>(null);
  // 材料のチェック状態（キー = レシピID:材料の位置。買い物・調理中の確認用で、レシピごとに保持する）
  const [checkedIng, setCheckedIng] = useState<Record<string, boolean>>({});
  // 手順のチェック状態（キー = レシピID:手順の行番号。調理中にどこまで進んだかを1行ずつ消し込めるようにする。材料チェックとは別に保持する）
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  // チェック済みの材料を一覧から隠す表示トグル（買い物・調理中に、まだの材料だけに集中したいとき用。チェック状態そのものは変えない）
  const [hideCheckedIng, setHideCheckedIng] = useState(false);
  // チェック済みの材料だけを表示するトグル（隠すとは逆方向で、買い物で買えた分だけを確認したいとき用。両方は同時にオンにしない）
  const [hideUncheckedIng, setHideUncheckedIng] = useState(false);
  // チェック済みの手順を一覧から隠す表示トグル（材料側にはあるが手順側には無く、調理が進むにつれて終わった工程が残り続けて次にやる行を探しにくくなるため。チェック状態そのものは変えない）
  const [hideCheckedSteps, setHideCheckedSteps] = useState(false);
  // チェック済みの手順だけを表示するトグル（材料側にはあるが手順側には無く、終わった工程だけを振り返って確認したいとき用。両方は同時にオンにしない）
  const [hideUncheckedSteps, setHideUncheckedSteps] = useState(false);
  // 調理タイマー（煮込み・焼き時間の計測用。レシピを切り替えても裏で数え続けるよう、レシピ単位ではなくアプリ側で1つだけ持つ。設定した合計秒・残り秒・動作中か・終了したかを保持する）
  const [timerTotal, setTimerTotal] = useState(0);
  // タイマーの任意分入力用（プリセットの1〜30分に無い分数を設定したいとき用）
  const [timerCustom, setTimerCustom] = useState("");
  const [timerLeft, setTimerLeft] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerDone, setTimerDone] = useState(false);
  // タイマーのカウントダウン（動作中だけ1秒ごとに残り秒を減らし、0になったら止めて終了状態にする）
  useEffect(() => {
    if (!timerRunning) return;
    if (timerLeft <= 0) { setTimerRunning(false); setTimerDone(true); return; }
    const id = setTimeout(() => setTimerLeft((p) => Math.max(0, p - 1)), 1000);
    return () => clearTimeout(id);
  }, [timerRunning, timerLeft]);
  // レシピ名のその場編集用（名前の typo を直すのに削除して登録し直さなくて済むようにする）
  const [recipeNameEdit, setRecipeNameEdit] = useState(false);
  const [recipeNameDraft, setRecipeNameDraft] = useState("");
  // 手順のその場編集用（手順は従来、登録時にしか書けず後から直せなかったため、表示中のレシピの手順だけを作り直さずに編集できるようにする）
  const [stepsEdit, setStepsEdit] = useState(false);
  const [stepsDraft, setStepsDraft] = useState("");
  // 手順の1行だけのその場編集用（全文編集モードを開かなくても、1工程の文言だけを直せるようにする。行の位置は変えないため、その行のチェック状態はそのまま効く）
  const [stepEditIx, setStepEditIx] = useState<number | null>(null);
  const [stepEditText, setStepEditText] = useState("");
  // 手順の1行追加用（手順全体を編集モードで開き直さなくても、末尾へ1工程だけ足せるようにする）
  const [stepAddText, setStepAddText] = useState("");
  // 材料の追加用（材料は従来、登録時にしか書けず、後から1件だけ足すにはレシピを作り直すしかなかったため、表示中のレシピへ材料1件を追加できるようにする。追加する量は基準人数での量）
  const [ingAddName, setIngAddName] = useState("");
  const [ingAddAmount, setIngAddAmount] = useState("");
  const [ingAddUnit, setIngAddUnit] = useState("");
  // 材料のその場編集用（材料は従来、登録時にしか書けず量や単位の typo を直せなかったため、表示中のレシピの材料1件だけを作り直さずに編集できるようにする。編集する量は基準人数での量）
  const [ingEditIx, setIngEditIx] = useState<number | null>(null);
  const [ingEditName, setIngEditName] = useState("");
  const [ingEditAmount, setIngEditAmount] = useState("");
  const [ingEditUnit, setIngEditUnit] = useState("");
  const [copied, setCopied] = useState(false);
  const [copiedUnchecked, setCopiedUnchecked] = useState(false);
  const [copiedChecked, setCopiedChecked] = useState(false);
  const [copiedRecipe, setCopiedRecipe] = useState(false);
  const [copiedSteps, setCopiedSteps] = useState(false);
  const [copiedUncheckedSteps, setCopiedUncheckedSteps] = useState(false);
  const [copiedCheckedSteps, setCopiedCheckedSteps] = useState(false);
  const [copiedList, setCopiedList] = useState(false);
  const [copiedAllIng, setCopiedAllIng] = useState(false);
  const [copiedAllSteps, setCopiedAllSteps] = useState(false);
  // 作る人数のレシピごとの保持（人数はレシピを切り替えると基準人数へ戻っていたため、いつも多め・少なめに作るレシピの人数を覚えておき、開き直したときに復元する。端末に保存する）
  const [targetByRecipe, setTargetByRecipe] = useLocal<Record<number, number>>("webos.recipebox.targetServings", {});
  const [targetServings, setTargetServings] = useState(() => targetByRecipe[items[0]?.id ?? -1] ?? items[0]?.servings ?? 2);
  const [query, setQuery] = useState("");
  const [favOnly, setFavOnly] = useState(false);
  // 手順が登録されているレシピだけに絞り込む表示トグル（材料だけ登録した下書き的なレシピを除き、すぐ作れるレシピだけを見たいとき用。検索・お気に入り絞り込みと併用できる）
  const [stepsOnly, setStepsOnly] = useState(false);
  // 手順が登録されていないレシピだけに絞り込む表示トグル（手順ありだけとは逆方向で、手順を書き忘れているレシピを探して埋めたいとき用。両方は同時にオンにしない）
  const [noStepsOnly, setNoStepsOnly] = useState(false);
  // 材料が1件も登録されていないレシピだけに絞り込む表示トグル（名前だけ登録したレシピを探して材料を埋めたいとき用。検索・お気に入り・手順の絞り込みと併用できる）
  const [noIngOnly, setNoIngOnly] = useState(false);
  // 材料が1件以上登録されているレシピだけに絞り込む表示トグル（材料なしだけとは逆方向で、材料が揃っていてすぐ作れるレシピだけを見たいとき用。両方は同時にオンにしない）
  const [hasIngOnly, setHasIngOnly] = useState(false);
  // レシピ一覧チップの並び替え（検索・お気に入り絞り込み後の表示順だけを変える）
  const [recipeSort, setRecipeSort] = useState<"default" | "fav" | "name" | "ingDesc" | "ingAsc" | "servDesc" | "servAsc" | "stepsDesc" | "stepsAsc">("default");
  const [name, setName] = useState("");
  const [servings, setServings] = useState("2");
  const [ingText, setIngText] = useState("");
  const [steps, setSteps] = useState("");
  // 登録済みの材料名の一覧（重複なし）。材料の追加・編集欄の入力候補（datalist）に使い、同じ材料の表記ゆれを防ぐ
  const allIngNames = [...new Set(items.flatMap((r) => r.ingredients.map((g) => g.name)).filter(Boolean))];
  // 登録済みの材料の単位の一覧（重複なし）。材料名と同じく材料の追加・編集欄の入力候補（datalist）に使い、「大さじ」「大匙」のような単位の表記ゆれを防ぐ（単位は材料名と違って候補が無く、自由入力のままだったため）
  const allIngUnits = [...new Set(items.flatMap((r) => r.ingredients.map((g) => g.unit)).filter(Boolean))];
  const selected = items.find((i) => i.id === selectedId) ?? items[0] ?? null;
  const factor = selected ? targetServings / Math.max(1, selected.servings) : 1;
  // 手順テキストに出てくる所要時間（「15分」「1時間30分」など）を抜き出した分数の一覧（重複なし・短い順）。煮込み・焼き時間は手順に書いてあることが多いため、そのまま調理タイマーへワンタップで設定できるようにする
  const stepTimerMinutes = selected ? [...new Set([...selected.steps.matchAll(/(\d+)\s*時間(?:\s*(\d+)\s*分)?|(\d+)\s*分/g)].map((m) => (m[3] !== undefined ? parseInt(m[3]) : parseInt(m[1]) * 60 + (m[2] ? parseInt(m[2]) : 0))))].filter((n) => n > 0).sort((a, b) => a - b) : [];
  // 手順に出てくる所要時間の合計（重複を除く前の全出現を足したもの。「10分炒めて15分煮る」のような複数工程の合計が全体の調理時間の目安になるため、個別チップとは別に合計もタイマーへ設定できるようにする。出現が2つ以上あるときだけ意味を持つ）
  const stepTimerOccurrences = selected ? [...selected.steps.matchAll(/(\d+)\s*時間(?:\s*(\d+)\s*分)?|(\d+)\s*分/g)].map((m) => (m[3] !== undefined ? parseInt(m[3]) : parseInt(m[1]) * 60 + (m[2] ? parseInt(m[2]) : 0))).filter((n) => n > 0) : [];
  const stepTimerTotalMin = stepTimerOccurrences.length >= 2 ? stepTimerOccurrences.reduce((s, n) => s + n, 0) : 0;
  // 表示中のレシピの作る人数が変わるたびに、そのレシピ用に覚えておく（次に開いたときに open が復元する）
  useEffect(() => {
    if (!selected) return;
    const rid = selected.id;
    setTargetByRecipe((p) => (p[rid] === targetServings ? p : { ...p, [rid]: targetServings }));
  }, [selected?.id, targetServings]);
  const shownFiltered = items.filter((i) => (!favOnly || i.fav) && (!stepsOnly || i.steps.trim()) && (!noStepsOnly || !i.steps.trim()) && (!noIngOnly || i.ingredients.length === 0) && (!hasIngOnly || i.ingredients.length > 0) && (!query || i.name.includes(query) || i.ingredients.some((g) => g.name.includes(query))));
  const shown = recipeSort === "fav"
    ? [...shownFiltered].sort((a, b) => Number(b.fav) - Number(a.fav))
    : recipeSort === "name"
      ? [...shownFiltered].sort((a, b) => a.name.localeCompare(b.name, "ja"))
      // 材料が多い順が選ばれたときは、材料数の多いレシピから並べ、同数なら名前順にする（手の込んだレシピや買い物量の多い候補から眺めたいとき用）
      : recipeSort === "ingDesc"
        ? [...shownFiltered].sort((a, b) => b.ingredients.length - a.ingredients.length || a.name.localeCompare(b.name, "ja"))
        // 材料が少ない順が選ばれたときは、材料数の少ないレシピから並べ、同数なら名前順にする（手軽に作れるレシピや買い物が少なく済む候補から眺めたいとき用）
        : recipeSort === "ingAsc"
          ? [...shownFiltered].sort((a, b) => a.ingredients.length - b.ingredients.length || a.name.localeCompare(b.name, "ja"))
          // 人数が多い順が選ばれたときは、基準人数の多いレシピから並べ、同数なら名前順にする（大人数向け・作り置き向けのレシピから眺めたいとき用）
          : recipeSort === "servDesc"
            ? [...shownFiltered].sort((a, b) => b.servings - a.servings || a.name.localeCompare(b.name, "ja"))
            // 人数が少ない順が選ばれたときは、基準人数の少ないレシピから並べ、同数なら名前順にする（少人数向けのレシピから眺めたいとき用）
            : recipeSort === "servAsc"
              ? [...shownFiltered].sort((a, b) => a.servings - b.servings || a.name.localeCompare(b.name, "ja"))
              // 手順が多い順／少ない順（材料数・人数の並び替えはあるが手順数順は無く、工程の多い手の込んだレシピ／工程の少ない手軽なレシピから眺める手段がなかったため。手順数は空行を除いた行数で数え、同数なら名前順にする）
              : recipeSort === "stepsDesc"
                ? [...shownFiltered].sort((a, b) => b.steps.split("\n").filter((l) => l.trim()).length - a.steps.split("\n").filter((l) => l.trim()).length || a.name.localeCompare(b.name, "ja"))
                : recipeSort === "stepsAsc"
                  ? [...shownFiltered].sort((a, b) => a.steps.split("\n").filter((l) => l.trim()).length - b.steps.split("\n").filter((l) => l.trim()).length || a.name.localeCompare(b.name, "ja"))
                  : shownFiltered;
  const open = (i: RecipeItem) => { setSelectedId(i.id); setTargetServings(targetByRecipe[i.id] ?? i.servings); setCopied(false); setCopiedUnchecked(false); setCopiedChecked(false); setCopiedRecipe(false); setCopiedSteps(false); setCopiedUncheckedSteps(false); setCopiedCheckedSteps(false); setRecipeNameEdit(false); setStepsEdit(false); setStepEditIx(null); setStepEditText(""); setIngEditIx(null); setIngAddName(""); setIngAddAmount(""); setIngAddUnit(""); setHideCheckedIng(false); setHideUncheckedIng(false); setHideCheckedSteps(false); setHideUncheckedSteps(false); setStepAddText(""); };
  // 表示中のレシピの手順の末尾へ1行だけ追加する（既存行の並びは変えないため、位置ベースの手順チェックはそのまま効く。手順が無いレシピでは最初の1行になる）
  const addStepLine = () => {
    if (!selected || !stepAddText.trim()) return;
    const line = stepAddText.trim();
    setItems((p) => p.map((x) => x.id === selected.id ? { ...x, steps: x.steps.trim() ? `${x.steps.replace(/\s+$/, "")}\n${line}` : line } : x));
    setStepAddText("");
  };
  // 表示中のレシピへ材料1件を追加する（空名は追加しない。量は数値として読めなければ0にする＝量なし扱いで、編集欄と同じ扱いにする）
  const addIngredient = () => {
    if (!selected || !ingAddName.trim()) return;
    const amt = parseFloat(ingAddAmount);
    setItems((p) => p.map((x) => x.id === selected.id ? { ...x, ingredients: [...x.ingredients, { name: ingAddName.trim(), amount: Number.isFinite(amt) ? amt : 0, unit: ingAddUnit.trim() }] } : x));
    setIngAddName(""); setIngAddAmount(""); setIngAddUnit("");
  };
  // 直前に削除した材料（誤って消したときに元の位置・チェック状態ごと戻せるように、レシピIDと位置も一緒に保持する）
  const [lastDeletedIng, setLastDeletedIng] = useState<{ recipeId: number; ix: number; ing: RecipeIngredient; checked: boolean } | null>(null);
  // 直前に削除した材料を元の位置へ戻す（チェック状態は位置で持っているため、戻した位置以降のチェックを1つ後ろへずらし、削除した材料自身のチェックも復元する）
  const undoDeleteIngredient = () => {
    if (!lastDeletedIng) return;
    const { recipeId: rid, ix, ing, checked } = lastDeletedIng;
    if (!items.some((x) => x.id === rid)) { setLastDeletedIng(null); return; }
    setItems((p) => p.map((x) => x.id === rid ? { ...x, ingredients: [...x.ingredients.slice(0, ix), ing, ...x.ingredients.slice(ix)] } : x));
    setCheckedIng((p) => {
      const n: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(p)) {
        if (!k.startsWith(`${rid}:`)) { n[k] = v; continue; }
        const j = parseInt(k.slice(String(rid).length + 1), 10);
        if (Number.isNaN(j)) { n[k] = v; continue; }
        n[`${rid}:${j >= ix ? j + 1 : j}`] = v;
      }
      if (checked) n[`${rid}:${ix}`] = true;
      return n;
    });
    setLastDeletedIng(null);
  };
  // 表示中のレシピから材料1件を削除する（チェック状態は材料の位置で持っているため、削除した位置より後ろのチェックを1つ前にずらして付け替える）
  const deleteIngredient = (ix: number) => {
    if (!selected) return;
    const rid = selected.id;
    setLastDeletedIng({ recipeId: rid, ix, ing: selected.ingredients[ix], checked: !!checkedIng[`${rid}:${ix}`] });
    setItems((p) => p.map((x) => x.id === rid ? { ...x, ingredients: x.ingredients.filter((_, j) => j !== ix) } : x));
    setCheckedIng((p) => {
      const n: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(p)) {
        if (!k.startsWith(`${rid}:`)) { n[k] = v; continue; }
        const j = parseInt(k.slice(String(rid).length + 1), 10);
        if (Number.isNaN(j) || j === ix) continue;
        n[`${rid}:${j > ix ? j - 1 : j}`] = v;
      }
      return n;
    });
    setIngEditIx(null);
  };
  // 材料を1つ上／下へ移動して並び替える（調理する順番に並べ直したいとき用。チェック状態は材料の位置で持っているため、入れ替えた2件のチェックも一緒に付け替える）
  const moveIngredient = (ix: number, dir: -1 | 1) => {
    if (!selected) return;
    const jx = ix + dir;
    if (jx < 0 || jx >= selected.ingredients.length) return;
    const rid = selected.id;
    setItems((p) => p.map((x) => {
      if (x.id !== rid) return x;
      const ings = [...x.ingredients];
      [ings[ix], ings[jx]] = [ings[jx], ings[ix]];
      return { ...x, ingredients: ings };
    }));
    setCheckedIng((p) => {
      const n = { ...p };
      const a = !!n[`${rid}:${ix}`];
      const b = !!n[`${rid}:${jx}`];
      if (b) n[`${rid}:${ix}`] = true; else delete n[`${rid}:${ix}`];
      if (a) n[`${rid}:${jx}`] = true; else delete n[`${rid}:${jx}`];
      return n;
    });
    setIngEditIx(null);
  };
  // 材料を名前順（五十音順）に並び替える（買い物リストとして眺めやすくしたいとき用。同名は元の順序を保つ。チェック状態は材料の位置で持っているため、新しい位置へ付け替える）
  const sortIngredientsByName = () => {
    if (!selected) return;
    const rid = selected.id;
    const order = selected.ingredients.map((g, ix) => ({ g, ix })).sort((a, b) => a.g.name.localeCompare(b.g.name, "ja") || a.ix - b.ix);
    setItems((p) => p.map((x) => x.id === rid ? { ...x, ingredients: order.map((o) => o.g) } : x));
    setCheckedIng((p) => {
      const n: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(p)) {
        if (!k.startsWith(`${rid}:`)) { n[k] = v; continue; }
        const j = parseInt(k.slice(String(rid).length + 1), 10);
        if (Number.isNaN(j)) { n[k] = v; continue; }
        const newIx = order.findIndex((o) => o.ix === j);
        if (newIx >= 0) n[`${rid}:${newIx}`] = v;
      }
      return n;
    });
    setIngEditIx(null);
  };
  // 材料を量が少ない順に並び替える（量が多い順はあるが逆方向は無く、少量の調味料・薬味から先に揃えたいときに量の小さい材料が一覧に散らばっていたため。同量なら名前順にする。チェック状態は材料の位置で持っているため、新しい位置へ付け替える）
  const sortIngredientsByAmountAsc = () => {
    if (!selected) return;
    const rid = selected.id;
    const order = selected.ingredients.map((g, ix) => ({ g, ix })).sort((a, b) => a.g.amount - b.g.amount || a.g.name.localeCompare(b.g.name, "ja") || a.ix - b.ix);
    setItems((p) => p.map((x) => x.id === rid ? { ...x, ingredients: order.map((o) => o.g) } : x));
    setCheckedIng((p) => {
      const n: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(p)) {
        if (!k.startsWith(`${rid}:`)) { n[k] = v; continue; }
        const j = parseInt(k.slice(String(rid).length + 1), 10);
        if (Number.isNaN(j)) { n[k] = v; continue; }
        const newIx = order.findIndex((o) => o.ix === j);
        if (newIx >= 0) n[`${rid}:${newIx}`] = v;
      }
      return n;
    });
    setIngEditIx(null);
  };
  // 材料を量が多い順に並び替える（名前順ソートはあるが量順は無く、主材料から買い物・下ごしらえを進めたいときに量の大きい材料が一覧に散らばっていたため。同量なら名前順にする。チェック状態は材料の位置で持っているため、新しい位置へ付け替える）
  const sortIngredientsByAmount = () => {
    if (!selected) return;
    const rid = selected.id;
    const order = selected.ingredients.map((g, ix) => ({ g, ix })).sort((a, b) => b.g.amount - a.g.amount || a.g.name.localeCompare(b.g.name, "ja") || a.ix - b.ix);
    setItems((p) => p.map((x) => x.id === rid ? { ...x, ingredients: order.map((o) => o.g) } : x));
    setCheckedIng((p) => {
      const n: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(p)) {
        if (!k.startsWith(`${rid}:`)) { n[k] = v; continue; }
        const j = parseInt(k.slice(String(rid).length + 1), 10);
        if (Number.isNaN(j)) { n[k] = v; continue; }
        const newIx = order.findIndex((o) => o.ix === j);
        if (newIx >= 0) n[`${rid}:${newIx}`] = v;
      }
      return n;
    });
    setIngEditIx(null);
  };
  // 材料1件をすぐ下へ複製する（同じ材料を2回使うレシピなどで、追加欄へ打ち直さなくて済むようにする。チェック状態は位置で持っているため、複製位置より後ろのチェックを1つ後ろへずらし、複製した材料自体は未チェックにする）
  const duplicateIngredient = (ix: number) => {
    if (!selected) return;
    const rid = selected.id;
    setItems((p) => p.map((x) => x.id === rid ? { ...x, ingredients: [...x.ingredients.slice(0, ix + 1), { ...x.ingredients[ix] }, ...x.ingredients.slice(ix + 1)] } : x));
    setCheckedIng((p) => {
      const n: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(p)) {
        if (!k.startsWith(`${rid}:`)) { n[k] = v; continue; }
        const j = parseInt(k.slice(String(rid).length + 1), 10);
        if (Number.isNaN(j)) { n[k] = v; continue; }
        n[`${rid}:${j > ix ? j + 1 : j}`] = v;
      }
      return n;
    });
    setIngEditIx(null);
  };
  // 材料の編集を保存する（空名は反映しない。量は数値として読めなければ0にする＝量なし扱い）
  const saveIngEdit = () => {
    if (!selected || ingEditIx === null || !ingEditName.trim()) return;
    const amt = parseFloat(ingEditAmount);
    setItems((p) => p.map((x) => x.id === selected.id ? { ...x, ingredients: x.ingredients.map((g, ix) => ix === ingEditIx ? { name: ingEditName.trim(), amount: Number.isFinite(amt) ? amt : 0, unit: ingEditUnit.trim() } : g) } : x));
    setIngEditIx(null);
  };
  // 手順の編集を保存する（空にすれば手順なしに戻せる。行の並びが変わると位置ベースの手順チェックがずれるため、そのレシピの手順チェックは一緒にリセットする）
  const saveSteps = () => {
    if (!selected) return;
    setItems((p) => p.map((x) => x.id === selected.id ? { ...x, steps: stepsDraft.trim() } : x));
    setCheckedSteps((p) => { const n = { ...p }; Object.keys(n).forEach((k) => { if (k.startsWith(`${selected.id}:`)) delete n[k]; }); return n; });
    // 全文編集で手順を作り直したら、行削除の取り消し位置もずれるので一緒に消す
    if (lastDeletedStep && lastDeletedStep.recipeId === selected.id) setLastDeletedStep(null);
    setStepEditIx(null);
    setStepsEdit(false);
  };
  // 手順の1行だけの編集を保存する（空文は反映しない。行の位置も行数も変えないため、その行を含め手順チェックは付け替えない）
  const saveStepEdit = () => {
    if (!selected || stepEditIx === null || !stepEditText.trim()) return;
    const rid = selected.id;
    const ix = stepEditIx;
    const text = stepEditText.trim();
    setItems((p) => p.map((x) => x.id === rid ? { ...x, steps: x.steps.split("\n").map((l, j) => (j === ix ? text : l)).join("\n") } : x));
    setStepEditIx(null);
    setStepEditText("");
  };
  // 手順の行を1つ上／下へ移動して並び替える（材料には上下移動があるが手順には無く、工程の順番を直すには編集モードで全文を書き直すしかなかったため。チェック状態は行の位置で持っているため、入れ替えた2行のチェックも一緒に付け替える。空行とは入れ替えない）
  const moveStepLine = (ix: number, dir: -1 | 1) => {
    if (!selected) return;
    const lines = selected.steps.split("\n");
    const jx = ix + dir;
    if (jx < 0 || jx >= lines.length) return;
    if (!lines[ix].trim() || !lines[jx].trim()) return;
    const rid = selected.id;
    setStepEditIx(null);
    const nextLines = [...lines];
    [nextLines[ix], nextLines[jx]] = [nextLines[jx], nextLines[ix]];
    setItems((p) => p.map((x) => x.id === rid ? { ...x, steps: nextLines.join("\n") } : x));
    setCheckedSteps((p) => {
      const n = { ...p };
      const a = !!n[`${rid}:${ix}`];
      const b = !!n[`${rid}:${jx}`];
      if (b) n[`${rid}:${ix}`] = true; else delete n[`${rid}:${ix}`];
      if (a) n[`${rid}:${jx}`] = true; else delete n[`${rid}:${jx}`];
      return n;
    });
  };
  // 直前に削除した手順の行（材料の削除には取り消しがあるが手順の行削除には無く、誤って消した工程を編集モードで書き直すしかなかったため、レシピIDと位置・チェック状態も一緒に保持する）
  const [lastDeletedStep, setLastDeletedStep] = useState<{ recipeId: number; ix: number; text: string; checked: boolean } | null>(null);
  // 直前に削除した手順の行を元の位置へ戻す（チェック状態は行の位置で持っているため、戻した位置以降のチェックを1つ後ろへずらし、削除した行自身のチェックも復元する）
  const undoDeleteStepLine = () => {
    if (!lastDeletedStep) return;
    const { recipeId: rid, ix, text, checked } = lastDeletedStep;
    if (!items.some((x) => x.id === rid)) { setLastDeletedStep(null); return; }
    setItems((p) => p.map((x) => {
      if (x.id !== rid) return x;
      const lines = x.steps ? x.steps.split("\n") : [];
      const at = Math.min(ix, lines.length);
      return { ...x, steps: [...lines.slice(0, at), text, ...lines.slice(at)].join("\n") };
    }));
    setCheckedSteps((p) => {
      const n: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(p)) {
        if (!k.startsWith(`${rid}:`)) { n[k] = v; continue; }
        const j = parseInt(k.slice(String(rid).length + 1), 10);
        if (Number.isNaN(j)) { n[k] = v; continue; }
        n[`${rid}:${j >= ix ? j + 1 : j}`] = v;
      }
      if (checked) n[`${rid}:${ix}`] = true;
      return n;
    });
    setLastDeletedStep(null);
  };
  // 手順の行を1行だけ削除する（材料には1件削除があるが手順には無く、不要な工程を消すには編集モードで全文を書き直すしかなかったため。チェック状態は行の位置で持っているため、削除した位置より後ろのチェックを1つ前にずらして付け替える）
  const deleteStepLine = (ix: number) => {
    if (!selected) return;
    const rid = selected.id;
    const lines = selected.steps.split("\n");
    if (ix < 0 || ix >= lines.length) return;
    setLastDeletedStep({ recipeId: rid, ix, text: lines[ix], checked: !!checkedSteps[`${rid}:${ix}`] });
    setStepEditIx(null);
    setItems((p) => p.map((x) => x.id === rid ? { ...x, steps: lines.filter((_, j) => j !== ix).join("\n") } : x));
    setCheckedSteps((p) => {
      const n: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(p)) {
        if (!k.startsWith(`${rid}:`)) { n[k] = v; continue; }
        const j = parseInt(k.slice(String(rid).length + 1), 10);
        if (Number.isNaN(j) || j === ix) continue;
        n[`${rid}:${j > ix ? j - 1 : j}`] = v;
      }
      return n;
    });
  };
  // 手順の行をすぐ下へ複製する（材料には複製があるが手順には無く、似た工程を繰り返すときに編集モードで全文を書き直すしかなかったため。チェック状態は行の位置で持っているため、複製位置より後ろのチェックを1つ後ろへずらし、複製した行自体は未チェックにする。空行は対象外）
  const duplicateStepLine = (ix: number) => {
    if (!selected) return;
    const rid = selected.id;
    const lines = selected.steps.split("\n");
    if (ix < 0 || ix >= lines.length || !lines[ix].trim()) return;
    setStepEditIx(null);
    setItems((p) => p.map((x) => x.id === rid ? { ...x, steps: [...lines.slice(0, ix + 1), lines[ix], ...lines.slice(ix + 1)].join("\n") } : x));
    setCheckedSteps((p) => {
      const n: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(p)) {
        if (!k.startsWith(`${rid}:`)) { n[k] = v; continue; }
        const j = parseInt(k.slice(String(rid).length + 1), 10);
        if (Number.isNaN(j)) { n[k] = v; continue; }
        n[`${rid}:${j > ix ? j + 1 : j}`] = v;
      }
      return n;
    });
  };
  // レシピ名の編集を保存する（空名は反映しない）
  const saveRecipeName = () => {
    if (!selected || !recipeNameDraft.trim()) return;
    setItems((p) => p.map((x) => x.id === selected.id ? { ...x, name: recipeNameDraft.trim() } : x));
    setRecipeNameEdit(false);
  };
  // 表示中のレシピを削除する（直前の1件は取り消せるように退避しておく）
  const deleteRecipe = () => {
    if (!selected) return;
    setLastDeletedRecipe(selected);
    // 削除するレシピの材料の取り消し情報は、レシピごと無効になるので一緒に消す
    if (lastDeletedIng && lastDeletedIng.recipeId === selected.id) setLastDeletedIng(null);
    // 削除するレシピの手順行の取り消し情報も、レシピごと無効になるので一緒に消す
    if (lastDeletedStep && lastDeletedStep.recipeId === selected.id) setLastDeletedStep(null);
    setItems((p) => p.filter((x) => x.id !== selected.id));
    setSelectedId(null);
    setRecipeNameEdit(false);
    setStepsEdit(false);
    setStepEditIx(null);
    setIngEditIx(null);
  };
  // 直前に削除したレシピを元に戻して、そのまま開き直す
  const undoDeleteRecipe = () => {
    if (!lastDeletedRecipe) return;
    setItems((p) => (p.some((x) => x.id === lastDeletedRecipe.id) ? p : [...p, lastDeletedRecipe]));
    setSelectedId(lastDeletedRecipe.id);
    setTargetServings(targetByRecipe[lastDeletedRecipe.id] ?? lastDeletedRecipe.servings);
    setLastDeletedRecipe(null);
  };
  // 検索・お気に入り絞り込み・並び替えが効いた状態で今見えているレシピの一覧（名前・人数・材料数）だけをコピーする（1件分の材料や手順のコピーとは別に、献立候補のリストを渡したいとき用）
  const copyShownRecipes = async () => {
    if (shown.length === 0) return;
    const lines = [
      `${t("レシピボックス")}（${shown.length}${t("件")}）`,
      ...shown.map((i) => `${i.fav ? "★ " : ""}${i.name}（${i.servings}${t("人分")}）・${t("材料")} ${i.ingredients.length}${t("件")}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedList(true);
      setTimeout(() => setCopiedList(false), 2000);
    } catch {
      setCopiedList(false);
    }
  };
  // 今見えているレシピ全部の材料を、同じ名前・単位のものは合計して1つの買い物リストとしてコピーする（複数レシピをまとめて作るとき用。各レシピの基準人数での集計）
  const copyAllShownIngredients = async () => {
    if (shown.length === 0) return;
    const totals = new Map<string, { name: string; amount: number; unit: string }>();
    for (const r of shown) {
      for (const g of r.ingredients) {
        const key = `${g.name}|${g.unit}`;
        const cur = totals.get(key);
        if (cur) cur.amount += g.amount;
        else totals.set(key, { name: g.name, amount: g.amount, unit: g.unit });
      }
    }
    if (totals.size === 0) return;
    const lines = [
      `${t("レシピボックス")}（${shown.length}${t("件")}）`,
      ...[...totals.values()].map((g) => `・${g.name} ${g.amount > 0 ? `${fmtAmount(g.amount)} ${g.unit}` : g.unit}`.trimEnd()),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedAllIng(true);
      setTimeout(() => setCopiedAllIng(false), 2000);
    } catch {
      setCopiedAllIng(false);
    }
  };
  // 今見えているレシピ全部の手順を、レシピ名つきでまとめてコピーする（複数品を並行して作るときに、手順だけを1つのメモへ集めたいとき用。手順が無いレシピは省く）
  const copyAllShownSteps = async () => {
    const withSteps = shown.filter((i) => i.steps.trim());
    if (withSteps.length === 0) return;
    const lines = [
      `${t("レシピボックス")}（${withSteps.length}${t("件")}）`,
      ...withSteps.flatMap((i) => ["", `${i.name}（${i.servings}${t("人分")}）`, i.steps]),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedAllSteps(true);
      setTimeout(() => setCopiedAllSteps(false), 2000);
    } catch {
      setCopiedAllSteps(false);
    }
  };
  // 手順だけをコピーする（材料は手元で見ながら、手順だけを別のメモやメッセージへ貼りたいとき用）
  const copySteps = async () => {
    if (!selected || !selected.steps) return;
    try {
      await navigator.clipboard.writeText(selected.steps);
      setCopiedSteps(true);
      setTimeout(() => setCopiedSteps(false), 2000);
    } catch {
      setCopiedSteps(false);
    }
  };
  // チェックしていない手順だけをコピーする（材料側には未チェックだけのコピーがあるが手順側には無く、調理の途中で残りの工程だけをメモや共有へ渡したいとき用。空行は省く）
  const copyUncheckedSteps = async () => {
    if (!selected || !selected.steps) return;
    const rest = selected.steps.split("\n").filter((l, ix) => l.trim() && !checkedSteps[`${selected.id}:${ix}`]);
    if (rest.length === 0) return;
    try {
      await navigator.clipboard.writeText(rest.join("\n"));
      setCopiedUncheckedSteps(true);
      setTimeout(() => setCopiedUncheckedSteps(false), 2000);
    } catch {
      setCopiedUncheckedSteps(false);
    }
  };
  // チェック済みの手順だけをコピーする（材料側にはチェック済みだけのコピーがあるが手順側には無く、作り終わった工程だけを記録や共有へ残したいとき用。空行は省く）
  const copyCheckedSteps = async () => {
    if (!selected || !selected.steps) return;
    const done = selected.steps.split("\n").filter((l, ix) => l.trim() && checkedSteps[`${selected.id}:${ix}`]);
    if (done.length === 0) return;
    try {
      await navigator.clipboard.writeText(done.join("\n"));
      setCopiedCheckedSteps(true);
      setTimeout(() => setCopiedCheckedSteps(false), 2000);
    } catch {
      setCopiedCheckedSteps(false);
    }
  };
  // 材料（表示中の人数に換算済み）と手順をまとめてコピーし、メモやメッセージへそのまま貼れるようにする
  const copyRecipe = async () => {
    if (!selected) return;
    const lines = [
      `${selected.name}（${targetServings}${t("人分")}）`,
      "",
      t("材料"),
      ...selected.ingredients.map((g) => `・${g.name} ${g.amount > 0 ? `${fmtAmount(g.amount * factor)} ${g.unit}` : g.unit}`.trimEnd()),
      ...(selected.steps ? ["", t("手順"), selected.steps] : []),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedRecipe(true);
      setTimeout(() => setCopiedRecipe(false), 2000);
    } catch {
      setCopiedRecipe(false);
    }
  };
  // 表示中の人数に換算した材料リストを買い物メモとしてクリップボードへコピーする
  const copyIngredients = async () => {
    if (!selected) return;
    const lines = [
      `${selected.name}（${targetServings}${t("人分")}）`,
      ...selected.ingredients.map((g) => `・${g.name} ${g.amount > 0 ? `${fmtAmount(g.amount * factor)} ${g.unit}` : g.unit}`.trimEnd()),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  // チェックしていない材料だけを買い物リストとしてコピーする（手元にある材料をチェック済みにしておくと、買うものだけが残る）
  const copyUncheckedIngredients = async () => {
    if (!selected) return;
    const rest = selected.ingredients.filter((_, ix) => !checkedIng[`${selected.id}:${ix}`]);
    if (rest.length === 0) return;
    const lines = [
      `${selected.name}（${targetServings}${t("人分")}）`,
      ...rest.map((g) => `・${g.name} ${g.amount > 0 ? `${fmtAmount(g.amount * factor)} ${g.unit}` : g.unit}`.trimEnd()),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedUnchecked(true);
      setTimeout(() => setCopiedUnchecked(false), 2000);
    } catch {
      setCopiedUnchecked(false);
    }
  };
  // チェック済みの材料だけをコピーする（買い物中に買えた材料をチェックしておくと、買えた分だけをメモや共有に残せる）
  const copyCheckedIngredients = async () => {
    if (!selected) return;
    const done = selected.ingredients.filter((_, ix) => checkedIng[`${selected.id}:${ix}`]);
    if (done.length === 0) return;
    const lines = [
      `${selected.name}（${targetServings}${t("人分")}）`,
      ...done.map((g) => `・${g.name} ${g.amount > 0 ? `${fmtAmount(g.amount * factor)} ${g.unit}` : g.unit}`.trimEnd()),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedChecked(true);
      setTimeout(() => setCopiedChecked(false), 2000);
    } catch {
      setCopiedChecked(false);
    }
  };
  // 表示中のレシピを丸ごと複製して新しいレシピとして追加し、そのまま複製側を開く（材料チェックは引き継がない）
  const duplicateRecipe = () => {
    if (!selected) return;
    const copy: RecipeItem = { ...selected, id: Date.now(), ingredients: selected.ingredients.map((g) => ({ ...g })) };
    setItems((p) => [...p, copy]);
    setSelectedId(copy.id);
    setTargetServings(copy.servings);
    setIngEditIx(null);
    setCopied(false); setCopiedUnchecked(false); setCopiedChecked(false); setCopiedRecipe(false); setCopiedSteps(false); setCopiedUncheckedSteps(false); setCopiedCheckedSteps(false);
  };
  // 表示中の人数を新しい基準の人数として保存する（材料の量を今の表示量に合わせて換算し直すので、表示される分量は変わらない。いつも作る人数が変わったとき用）
  const saveTargetAsBase = () => {
    if (!selected || targetServings === selected.servings) return;
    setItems((p) => p.map((x) => x.id === selected.id ? { ...x, servings: targetServings, ingredients: x.ingredients.map((g) => ({ ...g, amount: Math.round(g.amount * factor * 100) / 100 })) } : x));
  };
  const add = () => {
    if (!name.trim()) return;
    const ingredients: RecipeIngredient[] = ingText.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
      const parts = l.split(/[,\t、]/).map((s) => s.trim());
      const amt = parseFloat(parts[1] ?? "");
      return { name: parts[0] ?? l, amount: Number.isFinite(amt) ? amt : 0, unit: parts[2] ?? "" };
    }).filter((g) => g.name);
    setItems((p) => [...p, { id: Date.now(), name: name.trim(), servings: Math.max(1, parseInt(servings) || 1), ingredients, steps: steps.trim(), fav: false }]);
    setName(""); setIngText(""); setSteps("");
  };
  return (
    <div className={ROOT}>
      <Head icon="🍳" title={t("レシピボックス")} sub={t("人数に合わせて材料の量を自動換算")} acc="amber" />
      <p className="text-xs text-slate-500 dark:text-slate-400">{t("レシピと材料を保存しておく箱です。作る人数を変えると材料の量が自動で換算されます。データはこの端末に保存されます。")}</p>
      {/* 材料名の入力候補（登録済みの材料名から選べるようにして表記ゆれを防ぐ） */}
      <datalist id="daily4-recipe-ing-names">{allIngNames.map((n) => <option key={n} value={n} />)}</datalist>
      <datalist id="daily4-recipe-ing-units">{allIngUnits.map((u) => <option key={u} value={u} />)}</datalist>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("レシピ数")} v={`${items.length}${t("件")}`} acc="amber" />
        <Kpi k={t("お気に入り")} v={`${items.filter((i) => i.fav).length}${t("件")}`} acc="amber" />
        <Kpi k={t("表示中")} v={selected ? selected.name : "—"} acc="amber" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={`${IN} flex-1`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("レシピ・材料を検索")} />
        {query && <span className="text-xs text-slate-500 dark:text-slate-400">{shown.length}{t("件")}</span>}
        {query && <button className={BTN2} onClick={() => setQuery("")}>{t("クリア")}</button>}
        <button className={favOnly ? BTN : BTN2} onClick={() => setFavOnly(!favOnly)}>{t("お気に入りだけ")}</button>
        <button className={stepsOnly ? BTN : BTN2} aria-pressed={stepsOnly} onClick={() => { if (!stepsOnly) setNoStepsOnly(false); setStepsOnly(!stepsOnly); }}>{t("手順ありだけ")}</button>
        <button className={noStepsOnly ? BTN : BTN2} aria-pressed={noStepsOnly} onClick={() => { if (!noStepsOnly) setStepsOnly(false); setNoStepsOnly(!noStepsOnly); }}>{t("手順なしだけ")}</button>
        <button className={noIngOnly ? BTN : BTN2} aria-pressed={noIngOnly} onClick={() => { if (!noIngOnly) setHasIngOnly(false); setNoIngOnly(!noIngOnly); }}>{t("材料なしだけ")}</button>
        <button className={hasIngOnly ? BTN : BTN2} aria-pressed={hasIngOnly} onClick={() => { if (!hasIngOnly) setNoIngOnly(false); setHasIngOnly(!hasIngOnly); }}>{t("材料ありだけ")}</button>
        {(stepsOnly || noStepsOnly || noIngOnly || hasIngOnly) && <span className="text-xs text-slate-500 dark:text-slate-400">{shown.length}{t("件")}</span>}
        {(query || favOnly || stepsOnly || noStepsOnly || noIngOnly || hasIngOnly) && <button className={BTN2} onClick={() => { setQuery(""); setFavOnly(false); setStepsOnly(false); setNoStepsOnly(false); setNoIngOnly(false); setHasIngOnly(false); }}>{t("絞り込みをリセット")}</button>}
        {items.length > 1 && (
          <label className={LBL}>{t("並び替え")}
            <select className={SEL} value={recipeSort} onChange={(e) => setRecipeSort(e.target.value as typeof recipeSort)}>
              <option value="default">{t("登録順")}</option>
              <option value="fav">{t("お気に入り順")}</option>
              <option value="name">{t("名前順")}</option>
              <option value="ingDesc">{t("材料が多い順")}</option>
              <option value="ingAsc">{t("材料が少ない順")}</option>
              <option value="servDesc">{t("人数が多い順")}</option>
              <option value="servAsc">{t("人数が少ない順")}</option>
              <option value="stepsDesc">{t("手順が多い順")}</option>
              <option value="stepsAsc">{t("手順が少ない順")}</option>
            </select>
          </label>
        )}
        {shown.length > 0 && <button className={BTN2} onClick={copyShownRecipes}>{copiedList ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("表示中をコピー")}</span>}</button>}
        {shown.some((i) => i.ingredients.length > 0) && <button className={BTN2} onClick={copyAllShownIngredients}>{copiedAllIng ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("材料をまとめてコピー")}</span>}</button>}
        {shown.some((i) => i.steps.trim()) && <button className={BTN2} onClick={copyAllShownSteps}>{copiedAllSteps ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("手順をまとめてコピー")}</span>}</button>}
      </div>
      {/* 材料名チップでワンタップ絞り込み（検索欄へ打ち込まなくても、冷蔵庫にある材料を使うレシピだけを見られるようにする。同じチップをもう一度押すと解除する） */}
      {allIngNames.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className={SECT}>{t("材料")}</span>
          {allIngNames.map((n) => (
            <button key={n} className={query === n ? BTN : BTN2} aria-pressed={query === n} onClick={() => setQuery(query === n ? "" : n)}>{n}</button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {shown.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("まだレシピが登録されていません。")}</p>}
        {shown.map((i) => (
          <button key={i.id} className={selected?.id === i.id ? BTN : BTN2} onClick={() => open(i)}>{i.fav ? <><LucideGlyph name="star" size={12} color="#f59e0b" /> </> : ""}{i.name}（{i.servings}{t("人分")}）</button>
        ))}
      </div>
      {lastDeletedRecipe && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{lastDeletedRecipe.name}（{lastDeletedRecipe.servings}{t("人分")}）</span>
          <button className={BTN2} onClick={undoDeleteRecipe}><LucideGlyph name="undo-2" size={13} /> {t("削除を取り消す")}</button>
          <button className={BTN2} onClick={() => setLastDeletedRecipe(null)}>{t("閉じる")}</button>
        </div>
      )}
      {selected && (
        <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
          <div className="flex flex-wrap items-center gap-2">
            {recipeNameEdit ? (
              <span className="flex min-w-40 flex-1 flex-wrap items-center gap-2">
                <input className={`${IN} min-w-32 flex-1`} value={recipeNameDraft} onChange={(e) => setRecipeNameDraft(e.target.value)} placeholder={t("レシピ名（例：カレー）")} aria-label={t("レシピ名（例：カレー）")} onKeyDown={(e) => e.key === "Enter" && saveRecipeName()} />
                <button className={BTN} onClick={saveRecipeName}>{t("保存")}</button>
                <button className={BTN2} onClick={() => setRecipeNameEdit(false)}>{t("キャンセル")}</button>
              </span>
            ) : (
              <span className="flex flex-1 items-center gap-2">
                <span className="text-base font-semibold">{selected.name}</span>
                <button className="text-amber-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" title={`${selected.name}を編集`} aria-label={`${selected.name}を編集`} onClick={() => { setRecipeNameDraft(selected.name); setRecipeNameEdit(true); }}><LucideGlyph name="pencil" size={13} /></button>
              </span>
            )}
            <button className={BTN2} onClick={copyRecipe}>{copiedRecipe ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("レシピをコピー")}</span>}</button>
            {selected.steps && <button className={BTN2} onClick={copySteps}>{copiedSteps ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("手順をコピー")}</span>}</button>}
            {/* 未チェックの手順だけコピー（チェック済みと未チェックが混在しているときだけ出す。全て未チェックなら通常の手順コピーと同じになり、全てチェック済みなら残りが無いため） */}
            {selected.steps && selected.steps.split("\n").some((l, ix) => l.trim() && checkedSteps[`${selected.id}:${ix}`]) && selected.steps.split("\n").some((l, ix) => l.trim() && !checkedSteps[`${selected.id}:${ix}`]) && <button className={BTN2} onClick={copyUncheckedSteps}>{copiedUncheckedSteps ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("未チェックの手順をコピー")}</span>}</button>}
            {/* チェック済みの手順だけコピー（1行でもチェック済みがあれば出す。全てチェック済みでも、作り終わった工程の記録としてコピーできるようにする） */}
            {selected.steps && selected.steps.split("\n").some((l, ix) => l.trim() && checkedSteps[`${selected.id}:${ix}`]) && <button className={BTN2} onClick={copyCheckedSteps}>{copiedCheckedSteps ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("チェック済みの手順をコピー")}</span>}</button>}
            <button className={BTN2} onClick={duplicateRecipe}>{t("複製")}</button>
            <button className={BTN2} onClick={() => setItems((p) => p.map((x) => x.id === selected.id ? { ...x, fav: !x.fav } : x))}>{selected.fav ? <I18nText jp={"お気に入り済み"} /> : <I18nText jp={"お気に入りにする"} />}</button>
            <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${selected.name}を削除`} onClick={deleteRecipe}><LucideGlyph name="x" size={13} /></button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className={SECT}>{t("作る人数")}</span>
            {[1, 2, 3, 4, 6].map((n) => (
              <button key={n} className={targetServings === n ? BTN : BTN2} onClick={() => setTargetServings(n)}>{n}{t("人分")}</button>
            ))}
            <input className="w-40 accent-amber-500" type="range" min={1} max={8} step={1} value={targetServings} onChange={(e) => setTargetServings(parseInt(e.target.value) || 1)} aria-label={t("作る人数")} />
            {/* 作る人数を今の表示人数の半分／2倍にする（チップやスライダーで刻むより、少人数化・倍量仕込みをワンタップで切り替えたいとき用。半分は1人分まで、2倍は16人分まで） */}
            <button className={BTN2} aria-label={`${t("作る人数")}を半分にする`} onClick={() => setTargetServings((p) => Math.max(1, Math.floor(p / 2)))}>×0.5</button>
            <button className={BTN2} aria-label={`${t("作る人数")}を2倍にする`} onClick={() => setTargetServings((p) => Math.min(16, p * 2))}>×2</button>
            {/* 作る人数を数値で直接指定する欄（チップは6人まで・スライダーは8人までしかなく、5人・7人や10人超を作りたいときに刻まずに指定できるようにする。1〜99人に丸め、材料の換算は既存の factor がそのまま追随する） */}
            <label className={LBL}>{t("作る人数")}
              <input className={`${IN} w-20`} type="number" min={1} max={99} value={targetServings} aria-label={t("作る人数")} onChange={(e) => { const n = parseInt(e.target.value); if (Number.isFinite(n)) setTargetServings(Math.min(99, Math.max(1, n))); }} />
            </label>
            <span className="text-xs text-slate-500 dark:text-slate-400">{selected.servings}{t("人分")} → {targetServings}{t("人分")}（×{fmtAmount(factor)}）</span>
            {targetServings !== selected.servings && <button className={BTN2} onClick={() => setTargetServings(selected.servings)}><LucideGlyph name="undo-2" size={13} /> {t("基準の人数に戻す")}（{selected.servings}{t("人分")}）</button>}
            {targetServings !== selected.servings && <button className={BTN2} onClick={saveTargetAsBase}>{t("基準の人数として保存")}（{targetServings}{t("人分")}）</button>}
          </div>
          {/* 調理タイマー（手順を見ながら煮込み・焼き時間を計れるようにする。プリセットで設定し、開始／一時停止／リセットと+1分の延長ができる。残り時間は進捗バーでも出す） */}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className={SECT}><LucideGlyph name="timer" size={12} /> {t("タイマー")}</span>
            {[1, 3, 5, 10, 15, 30].map((m) => (
              <button key={m} className={timerTotal === m * 60 && !timerDone ? BTN : BTN2} aria-pressed={timerTotal === m * 60 && !timerDone} aria-label={`${t("タイマー")} ${m}${t("分")}`} onClick={() => { setTimerTotal(m * 60); setTimerLeft(m * 60); setTimerRunning(false); setTimerDone(false); }}>{m}{t("分")}</button>
            ))}
            {/* タイマーの微調整（+1分はあるが減らす手段がリセットしかなかったため、設定しすぎたときに1分だけ戻せる-1分と、長めに延ばしたいときの+5分も用意する。合計と残りを一緒に動かし、下限は0秒にする） */}
            <button className={BTN2} aria-label={`${t("タイマー")} -1${t("分")}`} disabled={timerLeft <= 0} onClick={() => { setTimerTotal((p) => Math.max(0, p - 60)); setTimerLeft((p) => Math.max(0, p - 60)); setTimerDone(false); }}>-1{t("分")}</button>
            {/* タイマーの-5分も用意する（+5分はあるが減らす側は-1分だけで、設定しすぎたときに1分ボタンの連打が必要だったため。合計と残りを一緒に動かし、下限は0秒にする） */}
            <button className={BTN2} aria-label={`${t("タイマー")} -5${t("分")}`} disabled={timerLeft <= 0} onClick={() => { setTimerTotal((p) => Math.max(0, p - 300)); setTimerLeft((p) => Math.max(0, p - 300)); setTimerDone(false); }}>-5{t("分")}</button>
            <button className={BTN2} aria-label={`${t("タイマー")} +1${t("分")}`} onClick={() => { setTimerTotal((p) => p + 60); setTimerLeft((p) => p + 60); setTimerDone(false); }}>+1{t("分")}</button>
            <button className={BTN2} aria-label={`${t("タイマー")} +5${t("分")}`} onClick={() => { setTimerTotal((p) => p + 300); setTimerLeft((p) => p + 300); setTimerDone(false); }}>+5{t("分")}</button>
            {/* 手順に出てくる所要時間のチップ（手順の「15分煮込む」などから抜き出した分数をそのままタイマーへ設定できるようにする。プリセット・任意分入力とは別に、そのレシピ専用の候補として出す） */}
            {stepTimerMinutes.map((m) => (
              <button key={m} className={timerTotal === m * 60 && !timerDone ? BTN : BTN2} aria-pressed={timerTotal === m * 60 && !timerDone} aria-label={`${t("タイマー")} ${fmtRemain(m)}`} onClick={() => { setTimerTotal(m * 60); setTimerLeft(m * 60); setTimerRunning(false); setTimerDone(false); }}><LucideGlyph name="timer" size={13} /> {fmtRemain(m)}</button>
            ))}
            {/* 手順の所要時間の合計チップ（工程ごとの時間を全部足した全体の目安を、そのままタイマーへ設定できるようにする。個別チップのどれとも一致しない合計のときだけ出す） */}
            {stepTimerTotalMin > 0 && !stepTimerMinutes.includes(stepTimerTotalMin) && (
              <button className={timerTotal === stepTimerTotalMin * 60 && !timerDone ? BTN : BTN2} aria-pressed={timerTotal === stepTimerTotalMin * 60 && !timerDone} aria-label={`${t("タイマー")} ${t("合計")} ${fmtRemain(stepTimerTotalMin)}`} onClick={() => { setTimerTotal(stepTimerTotalMin * 60); setTimerLeft(stepTimerTotalMin * 60); setTimerRunning(false); setTimerDone(false); }}><LucideGlyph name="timer" size={13} /> {t("合計")} {fmtRemain(stepTimerTotalMin)}</button>
            )}
            {/* タイマーの任意分入力（プリセットに無い7分・45分などを、数値で直接設定できるようにする。1〜999分に丸め、設定すると停止状態でその分数から数えられるようになる） */}
            <span className="flex items-center gap-1">
              <input className={`${IN} w-20`} type="number" min={1} max={999} value={timerCustom} onChange={(e) => setTimerCustom(e.target.value)} placeholder={t("分")} aria-label={`${t("タイマー")}（${t("分")}）`} onKeyDown={(e) => { if (e.key !== "Enter") return; const m = parseInt(timerCustom); if (!Number.isFinite(m) || m <= 0) return; const sec = Math.min(999, Math.max(1, m)) * 60; setTimerTotal(sec); setTimerLeft(sec); setTimerRunning(false); setTimerDone(false); setTimerCustom(""); }} />
              <button className={BTN2} disabled={!timerCustom || !(parseInt(timerCustom) > 0)} onClick={() => { const m = parseInt(timerCustom); if (!Number.isFinite(m) || m <= 0) return; const sec = Math.min(999, Math.max(1, m)) * 60; setTimerTotal(sec); setTimerLeft(sec); setTimerRunning(false); setTimerDone(false); setTimerCustom(""); }}>{t("タイマー")}{t("設定")}</button>
            </span>
            <span className="font-mono text-lg font-semibold">{fmtRemainSec(timerLeft)}</span>
            {timerDone && <span className="rounded bg-amber-500/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">{t("時間です")}</span>}
            {!timerRunning && timerLeft > 0 && <button className={BTN} onClick={() => { setTimerDone(false); setTimerRunning(true); }}>{timerLeft < timerTotal ? t("再開") : t("開始")}</button>}
            {timerRunning && <button className={BTN2} onClick={() => setTimerRunning(false)}>{t("一時停止")}</button>}
            {(timerDone || timerLeft !== timerTotal) && timerTotal > 0 && <button className={BTN2} onClick={() => { setTimerLeft(timerTotal); setTimerRunning(false); setTimerDone(false); }}>{t("リセット")}</button>}
            {/* タイマー自体を消すボタン（リセットは合計時間へ戻すだけで、設定したタイマーを完全に取り消して進捗バーごと消す手段が無かったため。合計・残り・動作状態を全て初期状態へ戻す） */}
            {timerTotal > 0 && <button className={BTN2} aria-label={`${t("タイマー")}を${t("クリア")}`} onClick={() => { setTimerTotal(0); setTimerLeft(0); setTimerRunning(false); setTimerDone(false); }}>{t("クリア")}</button>}
          </div>
          {timerTotal > 0 && (
            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-900 ring-1 ring-slate-600" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((timerLeft / timerTotal) * 100)} aria-label={t("タイマー")}>
              <div className={`h-full bg-amber-500 ${timerDone ? "animate-pulse" : ""}`} style={{ width: `${(timerLeft / timerTotal) * 100}%` }} />
            </div>
          )}
          <div className="mt-2">
            <div className="flex items-center justify-between gap-2">
              <div className={SECT}>{t("材料")}</div>
              {selected.ingredients.length > 0 && (
                <span className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    <LucideGlyph name="check" size={13} /> {selected.ingredients.filter((_, ix) => checkedIng[`${selected.id}:${ix}`]).length}/{selected.ingredients.length}
                  </span>
                  {selected.ingredients.some((_, ix) => !checkedIng[`${selected.id}:${ix}`]) && (
                    <button className={BTN2} onClick={() => setCheckedIng((p) => { const n = { ...p }; selected.ingredients.forEach((_, ix) => { n[`${selected.id}:${ix}`] = true; }); return n; })}>{t("全てチェック")}</button>
                  )}
                  {selected.ingredients.some((_, ix) => checkedIng[`${selected.id}:${ix}`]) && (
                    <button className={BTN2} onClick={() => setCheckedIng((p) => { const n = { ...p }; Object.keys(n).forEach((k) => { if (k.startsWith(`${selected.id}:`)) delete n[k]; }); return n; })}>{t("クリア")}</button>
                  )}
                  <button className={BTN2} onClick={() => setCheckedIng((p) => { const n = { ...p }; selected.ingredients.forEach((_, ix) => { const k = `${selected.id}:${ix}`; if (n[k]) delete n[k]; else n[k] = true; }); return n; })}>{t("チェックを反転")}</button>
                  {selected.ingredients.some((_, ix) => checkedIng[`${selected.id}:${ix}`]) && (
                    <button className={hideCheckedIng ? BTN : BTN2} aria-pressed={hideCheckedIng} onClick={() => { if (!hideCheckedIng) setHideUncheckedIng(false); setHideCheckedIng(!hideCheckedIng); }}>{t("チェック済みを隠す")}</button>
                  )}
                  {/* チェック済みだけ表示（買えた材料だけを確認したいとき用。「チェック済みを隠す」とは同時にオンにしない。オンの間はチェックが全部外れても解除ボタンを見失わないよう出し続ける） */}
                  {(hideUncheckedIng || selected.ingredients.some((_, ix) => checkedIng[`${selected.id}:${ix}`])) && (
                    <button className={hideUncheckedIng ? BTN : BTN2} aria-pressed={hideUncheckedIng} onClick={() => { if (!hideUncheckedIng) setHideCheckedIng(false); setHideUncheckedIng(!hideUncheckedIng); }}>{t("チェック済みだけ表示")}</button>
                  )}
                  {selected.ingredients.some((_, ix) => checkedIng[`${selected.id}:${ix}`]) && selected.ingredients.some((_, ix) => !checkedIng[`${selected.id}:${ix}`]) && (
                    <button className={BTN2} onClick={copyUncheckedIngredients}>{copiedUnchecked ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("未チェックの材料をコピー")}</span>}</button>
                  )}
                  {/* チェック済みコピーは「1つでもチェック済みがあれば」出す（従来は未チェック混在時のみだったため、全てチェック済みにすると買えた分をコピーできなかった） */}
                  {selected.ingredients.some((_, ix) => checkedIng[`${selected.id}:${ix}`]) && (
                    <button className={BTN2} onClick={copyCheckedIngredients}>{copiedChecked ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("チェック済みの材料をコピー")}</span>}</button>
                  )}
                  <button className={BTN2} onClick={copyIngredients}>{copied ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} />{t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} />{t("材料をコピー")}</span>}</button>
                  {selected.ingredients.length > 1 && (
                    <button className={BTN2} onClick={sortIngredientsByName}>{t("名前順")}</button>
                  )}
                  {selected.ingredients.length > 1 && (
                    <button className={BTN2} onClick={sortIngredientsByAmount}>{t("量が多い順")}</button>
                  )}
                  {selected.ingredients.length > 1 && (
                    <button className={BTN2} onClick={sortIngredientsByAmountAsc}>{t("量が少ない順")}</button>
                  )}
                </span>
              )}
            </div>
            {/* 材料チェックの進捗バー（件数表示だけでは割合が掴みにくいため、チェック済みの割合をバーでも出す） */}
            {selected.ingredients.length > 0 && (
              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-900 ring-1 ring-slate-600" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((selected.ingredients.filter((_, ix) => checkedIng[`${selected.id}:${ix}`]).length / selected.ingredients.length) * 100)} aria-label={t("材料")}>
                <div className="h-full bg-amber-500" style={{ width: `${(selected.ingredients.filter((_, ix) => checkedIng[`${selected.id}:${ix}`]).length / selected.ingredients.length) * 100}%` }} />
              </div>
            )}
            {/* 次に買う材料のハイライト（未チェックの最初の材料を抜き出して出す。買い物中に一覧を目で追わなくても、次に何を買うかが先頭で分かるようにする。全てチェック済みなら出さない。バナーから直接チェックでき、チェックするとバナーは次の未チェック材料へ進む。手順側の「次にやる手順」バナーと同じ操作感を材料側にも揃える） */}
            {(() => { const nextIx = selected.ingredients.findIndex((_, ix) => !checkedIng[`${selected.id}:${ix}`]); if (nextIx < 0) return null; const g = selected.ingredients[nextIx]; return (
              <div className="mt-1 flex flex-wrap items-center gap-2 rounded-lg bg-amber-500/15 px-2 py-1 text-sm text-amber-600 dark:text-amber-200">
                <span className="flex-1"><LucideGlyph name="play" size={11} /> {t("材料")}：{g.name}{g.amount > 0 ? ` ${fmtAmount(g.amount * factor)} ${g.unit}` : g.unit ? ` ${g.unit}` : ""}</span>
                <button className={BTN2} aria-label={`${g.name}をチェック`} onClick={() => setCheckedIng((p) => ({ ...p, [`${selected.id}:${nextIx}`]: true }))}><LucideGlyph name="check" size={13} /> {t("チェック")}</button>
              </div>
            ); })()}
            <div className="mt-1 flex flex-col gap-1">
              {selected.ingredients.map((g, ix) => {
                const checked = !!checkedIng[`${selected.id}:${ix}`];
                // チェック済みを隠すがオンのときは、チェック済みの行を表示から外す（編集中の行は消さない。位置ベースのチェック・並び替えは元の並びのまま効く）
                if (hideCheckedIng && checked && ingEditIx !== ix) return null;
                // チェック済みだけ表示がオンのときは、未チェックの行を表示から外す（編集中の行は消さない）
                if (hideUncheckedIng && !checked && ingEditIx !== ix) return null;
                if (ingEditIx === ix) {
                  return (
                    <div key={ix} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 ring-1 ring-amber-500/50">
                      <input className={`${IN} min-w-24 flex-1`} value={ingEditName} onChange={(e) => setIngEditName(e.target.value)} placeholder={t("材料")} aria-label={t("材料")} list="daily4-recipe-ing-names" onKeyDown={(e) => e.key === "Enter" && saveIngEdit()} />
                      <input className={`${IN} w-24`} type="number" min={0} step="any" value={ingEditAmount} onChange={(e) => setIngEditAmount(e.target.value)} aria-label={`${g.name}の量`} onKeyDown={(e) => e.key === "Enter" && saveIngEdit()} />
                      <input className={`${IN} w-20`} value={ingEditUnit} onChange={(e) => setIngEditUnit(e.target.value)} aria-label={`${g.name}の単位`} list="daily4-recipe-ing-units" onKeyDown={(e) => e.key === "Enter" && saveIngEdit()} />
                      <span className="text-xs text-slate-500 dark:text-slate-400">{selected.servings}{t("人分")}</span>
                      <button className={BTN} onClick={saveIngEdit}>{t("保存")}</button>
                      <button className={BTN2} onClick={() => setIngEditIx(null)}>{t("キャンセル")}</button>
                    </div>
                  );
                }
                return (
                  <div key={ix} className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-pressed={checked}
                      aria-label={`${g.name}をチェック`}
                      onClick={() => setCheckedIng((p) => ({ ...p, [`${selected.id}:${ix}`]: !p[`${selected.id}:${ix}`] }))}
                      className={`flex flex-1 justify-between rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 text-left text-sm ring-1 ring-slate-300 dark:ring-slate-700 ${checked ? "opacity-60" : ""} transition active:scale-[0.98]`}
                    >
                      <span className={checked ? "line-through" : ""}>{checked ? <><LucideGlyph name="check" size={12} /> </> : ""}{g.name}</span>
                      <span className={`font-mono ${checked ? "line-through" : ""}`}>{g.amount > 0 ? `${fmtAmount(g.amount * factor)} ${g.unit}` : g.unit}</span>
                    </button>
                    <button className="text-amber-400 disabled:opacity-40 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20 disabled:cursor-not-allowed" title={`${g.name}を上へ移動`} aria-label={`${g.name}を上へ移動`} disabled={ix === 0} onClick={() => moveIngredient(ix, -1)}><LucideGlyph name="chevron-up" size={14} /></button>
                    <button className="text-amber-400 disabled:opacity-40 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20 disabled:cursor-not-allowed" title={`${g.name}を下へ移動`} aria-label={`${g.name}を下へ移動`} disabled={ix === selected.ingredients.length - 1} onClick={() => moveIngredient(ix, 1)}><LucideGlyph name="chevron-down" size={14} /></button>
                    <button className="text-amber-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" title={`${g.name}を複製`} aria-label={`${g.name}を複製`} onClick={() => duplicateIngredient(ix)}><LucideGlyph name="copy" size={13} /></button>
                    <button className="text-amber-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" title={`${g.name}を編集`} aria-label={`${g.name}を編集`} onClick={() => { setIngEditIx(ix); setIngEditName(g.name); setIngEditAmount(g.amount > 0 ? String(g.amount) : ""); setIngEditUnit(g.unit); }}><LucideGlyph name="pencil" size={13} /></button>
                    <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" title={`${g.name}を削除`} aria-label={`${g.name}を削除`} onClick={() => deleteIngredient(ix)}><LucideGlyph name="x" size={13} /></button>
                  </div>
                );
              })}
              {hideCheckedIng && selected.ingredients.length > 0 && selected.ingredients.every((_, ix) => checkedIng[`${selected.id}:${ix}`]) && <p className="text-sm text-slate-500 dark:text-slate-400">{t("全てチェック済みです")}</p>}
              {hideUncheckedIng && selected.ingredients.length > 0 && selected.ingredients.every((_, ix) => !checkedIng[`${selected.id}:${ix}`]) && <p className="text-sm text-slate-500 dark:text-slate-400">{t("チェック済みの材料がありません")}</p>}
              {selected.ingredients.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("材料が登録されていません。")}</p>}
            </div>
            {/* 材料を1件だけ後から足す欄（量は基準人数での量。Enterでも追加できる） */}
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <input className={`${IN} min-w-24 flex-1`} value={ingAddName} onChange={(e) => setIngAddName(e.target.value)} placeholder={t("材料")} aria-label={t("材料")} list="daily4-recipe-ing-names" onKeyDown={(e) => e.key === "Enter" && addIngredient()} />
              <input className={`${IN} w-24`} type="number" min={0} step="any" value={ingAddAmount} onChange={(e) => setIngAddAmount(e.target.value)} placeholder={t("量")} aria-label={t("量")} onKeyDown={(e) => e.key === "Enter" && addIngredient()} />
              <input className={`${IN} w-20`} value={ingAddUnit} onChange={(e) => setIngAddUnit(e.target.value)} placeholder={t("単位")} aria-label={t("単位")} list="daily4-recipe-ing-units" onKeyDown={(e) => e.key === "Enter" && addIngredient()} />
              <span className="text-xs text-slate-500 dark:text-slate-400">{selected.servings}{t("人分")}</span>
              <button className={BTN2} onClick={addIngredient}>{t("追加")}</button>
            </div>
            {/* 材料削除の取り消しバー（表示中のレシピの材料を消したときだけ出す。材料名を表示して、戻す対象が分かるようにする） */}
            {lastDeletedIng && lastDeletedIng.recipeId === selected.id && (
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">{lastDeletedIng.ing.name}</span>
                <button className={BTN2} onClick={undoDeleteIngredient}><LucideGlyph name="undo-2" size={13} /> {t("削除を取り消す")}</button>
                <button className={BTN2} onClick={() => setLastDeletedIng(null)}>{t("閉じる")}</button>
              </div>
            )}
          </div>
          <div className="mt-2">
            <div className="flex items-center gap-2">
              <div className={SECT}>{t("手順")}</div>
              {!stepsEdit && <button className="text-amber-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" title={`${selected.name}の${t("手順")}を編集`} aria-label={`${selected.name}の${t("手順")}を編集`} onClick={() => { setStepsDraft(selected.steps); setStepsEdit(true); }}><LucideGlyph name="pencil" size={13} /></button>}
            </div>
            {stepsEdit ? (
              <div className="mt-1 flex flex-col gap-2">
                <textarea className={`${IN} min-h-20 w-full`} value={stepsDraft} onChange={(e) => setStepsDraft(e.target.value)} placeholder={t("作り方を書きます")} aria-label={t("手順")} />
                <span className="flex gap-2">
                  <button className={BTN} onClick={saveSteps}>{t("保存")}</button>
                  <button className={BTN2} onClick={() => setStepsEdit(false)}>{t("キャンセル")}</button>
                </span>
              </div>
            ) : selected.steps ? (
              <div className="mt-1 flex flex-col gap-1">
                {/* 手順は1行ずつチェックできるリストとして出す（調理しながら進み具合を消し込めるようにする。進捗は見出し横に出し、全行チェックでリセットできる） */}
                {(() => {
                  const lines = selected.steps.split("\n");
                  const doneCount = lines.filter((l, ix) => l.trim() && checkedSteps[`${selected.id}:${ix}`]).length;
                  const totalLines = lines.filter((l) => l.trim()).length;
                  // 次にやる手順（未チェックの最初の行。調理中に一覧を目で追わなくても、次に何をするかが先頭で分かるようにする）
                  const nextStepLine = lines.find((l, ix) => l.trim() && !checkedSteps[`${selected.id}:${ix}`]) ?? null;
                  // 次にやる手順の行番号（バナーからその行を直接チェックできるように、文言と一緒に位置も取る）
                  const nextStepIx = lines.findIndex((l, ix) => l.trim() && !checkedSteps[`${selected.id}:${ix}`]);
                  return (
                    <>
                      <span className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span><LucideGlyph name="check" size={13} /> {doneCount}/{totalLines}</span>
                        {/* 手順の全てチェック（材料側にはあるが手順側はクリアしかなかったため、作り終わった手順をまとめて消し込めるようにする） */}
                        {doneCount < totalLines && <button className={BTN2} onClick={() => setCheckedSteps((p) => { const n = { ...p }; lines.forEach((l, ix) => { if (l.trim()) n[`${selected.id}:${ix}`] = true; }); return n; })}>{t("全てチェック")}</button>}
                        {doneCount > 0 && <button className={BTN2} onClick={() => setCheckedSteps((p) => { const n = { ...p }; Object.keys(n).forEach((k) => { if (k.startsWith(`${selected.id}:`)) delete n[k]; }); return n; })}>{t("クリア")}</button>}
                        {/* 手順のチェック反転（材料側にはあるが手順側は全てチェックとクリアしかなかったため、途中まで消し込んだ状態を戻したり、残りだけをチェック済みに切り替えたりできるようにする。空行は対象外） */}
                        {totalLines > 0 && <button className={BTN2} onClick={() => setCheckedSteps((p) => { const n = { ...p }; lines.forEach((l, ix) => { if (!l.trim()) return; const k = `${selected.id}:${ix}`; if (n[k]) delete n[k]; else n[k] = true; }); return n; })}>{t("チェックを反転")}</button>}
                        {/* 手順のチェック済みを隠す（材料側と同じ操作感で、終わった工程を消して残りの工程だけに集中できるようにする） */}
                        {doneCount > 0 && <button className={hideCheckedSteps ? BTN : BTN2} aria-pressed={hideCheckedSteps} onClick={() => { if (!hideCheckedSteps) setHideUncheckedSteps(false); setHideCheckedSteps(!hideCheckedSteps); }}>{t("チェック済みを隠す")}</button>}
                        {/* 手順のチェック済みだけ表示（材料側と同じ操作感で、終わった工程だけを振り返れるようにする。「チェック済みを隠す」とは同時にオンにしない。オンの間はチェックが全部外れても解除ボタンを見失わないよう出し続ける） */}
                        {(hideUncheckedSteps || doneCount > 0) && <button className={hideUncheckedSteps ? BTN : BTN2} aria-pressed={hideUncheckedSteps} onClick={() => { if (!hideUncheckedSteps) setHideCheckedSteps(false); setHideUncheckedSteps(!hideUncheckedSteps); }}>{t("チェック済みだけ表示")}</button>}
                        {doneCount > 0 && doneCount === totalLines && <span>{t("全てチェック済みです")}</span>}
                      </span>
                      {/* 手順チェックの進捗バー（材料側と同様に、消し込みの割合をバーでも出す） */}
                      {totalLines > 0 && (
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-900 ring-1 ring-slate-600" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((doneCount / totalLines) * 100)} aria-label={t("手順")}>
                          <div className="h-full bg-amber-500" style={{ width: `${(doneCount / totalLines) * 100}%` }} />
                        </div>
                      )}
                      {/* 次にやる手順のハイライト（未チェックの最初の行を抜き出して出す。全て終わったら出さない） */}
                      {nextStepLine && nextStepIx >= 0 && (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-500/15 px-2 py-1 text-sm text-amber-600 dark:text-amber-200">
                          <span className="flex-1"><LucideGlyph name="play" size={11} /> {t("手順")}：{nextStepLine}</span>
                          {/* 次の手順をバナーから直接チェックする（一覧の中からその行を探して押さなくても、終わった工程をその場で消し込んで次の手順へ進めるようにする。チェックするとバナーは次の未チェック行へ進む） */}
                          <button className={BTN2} aria-label={`${nextStepLine}をチェック`} onClick={() => setCheckedSteps((p) => ({ ...p, [`${selected.id}:${nextStepIx}`]: true }))}><LucideGlyph name="check" size={13} /> {t("チェック")}</button>
                        </div>
                      )}
                      {/* チェック済みを隠すがオンのときはチェック済みの手順行を、チェック済みだけ表示がオンのときは未チェックの手順行を、表示から外す（位置ベースのチェック・並び替えは元の並びのまま効く。編集中の行は消さない） */}
                      {lines.map((l, ix) => l.trim() && (stepEditIx === ix || (!(hideCheckedSteps && checkedSteps[`${selected.id}:${ix}`]) && !(hideUncheckedSteps && !checkedSteps[`${selected.id}:${ix}`]))) ? (
                        <div key={ix} className="flex items-center gap-1">
                          {stepEditIx === ix ? (
                            <>
                              <input className={`${IN} min-w-24 flex-1`} value={stepEditText} onChange={(e) => setStepEditText(e.target.value)} aria-label={t("手順")} onKeyDown={(e) => { if (e.key === "Enter") saveStepEdit(); if (e.key === "Escape") { setStepEditIx(null); setStepEditText(""); } }} />
                              <button className={BTN} onClick={saveStepEdit}>{t("保存")}</button>
                              <button className={BTN2} onClick={() => { setStepEditIx(null); setStepEditText(""); }}>{t("キャンセル")}</button>
                            </>
                          ) : (
                            <>
                          <button
                            type="button"
                            aria-pressed={!!checkedSteps[`${selected.id}:${ix}`]}
                            aria-label={`${l}をチェック`}
                            onClick={() => setCheckedSteps((p) => ({ ...p, [`${selected.id}:${ix}`]: !p[`${selected.id}:${ix}`] }))}
                            className={`flex-1 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 text-left text-sm ring-1 ring-slate-300 dark:ring-slate-700 ${checkedSteps[`${selected.id}:${ix}`] ? "opacity-60" : ""} transition active:scale-[0.98]`}
                          >
                            <span className={checkedSteps[`${selected.id}:${ix}`] ? "line-through" : ""}>{checkedSteps[`${selected.id}:${ix}`] ? <><LucideGlyph name="check" size={12} /> </> : ""}{l}</span>
                          </button>
                          {/* 手順の行の上下移動（材料と同じ操作感で工程の順番を並び替えられるようにする） */}
                          <button className="text-amber-400 disabled:opacity-40 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20 disabled:cursor-not-allowed" title={`${l}を上へ移動`} aria-label={`${l}を上へ移動`} disabled={ix === 0} onClick={() => moveStepLine(ix, -1)}><LucideGlyph name="chevron-up" size={14} /></button>
                          <button className="text-amber-400 disabled:opacity-40 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20 disabled:cursor-not-allowed" title={`${l}を下へ移動`} aria-label={`${l}を下へ移動`} disabled={ix === lines.length - 1} onClick={() => moveStepLine(ix, 1)}><LucideGlyph name="chevron-down" size={14} /></button>
                          {/* 手順の行の複製（材料と同じ操作感で、似た工程をすぐ下にもう1行作れるようにする） */}
                          <button className="text-amber-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" title={`${l}を複製`} aria-label={`${l}を複製`} onClick={() => duplicateStepLine(ix)}><LucideGlyph name="copy" size={13} /></button>
                          {/* 手順の行の1行編集（材料と同じ操作感で、全文編集モードを開かずにこの工程の文言だけを直せるようにする） */}
                          <button className="text-amber-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" title={`${l}を編集`} aria-label={`${l}を編集`} onClick={() => { setStepEditIx(ix); setStepEditText(l); }}><LucideGlyph name="pencil" size={13} /></button>
                          {/* 手順の行の1行削除（編集モードで全文を書き直さなくても、不要な工程だけを消せるようにする） */}
                          <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" title={`${l}を削除`} aria-label={`${l}を削除`} onClick={() => deleteStepLine(ix)}><LucideGlyph name="x" size={13} /></button>
                            </>
                          )}
                        </div>
                      ) : null)}
                      {hideUncheckedSteps && totalLines > 0 && doneCount === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("チェック済みの手順がありません")}</p>}
                    </>
                  );
                })()}
              </div>
            ) : (
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t("手順が登録されていません。")}</p>
            )}
            {/* 手順を1行だけ末尾へ足す欄（編集モードを開かずに工程を追加できる。手順が無いレシピでは最初の1行になる。Enterでも追加できる） */}
            {!stepsEdit && (
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <input className={`${IN} min-w-24 flex-1`} value={stepAddText} onChange={(e) => setStepAddText(e.target.value)} placeholder={t("手順")} aria-label={t("手順")} onKeyDown={(e) => e.key === "Enter" && addStepLine()} />
                <button className={BTN2} onClick={addStepLine}>{t("追加")}</button>
              </div>
            )}
            {/* 手順行の削除の取り消しバー（表示中のレシピの手順を消したときだけ出す。行の文言を表示して、戻す対象が分かるようにする） */}
            {lastDeletedStep && lastDeletedStep.recipeId === selected.id && (
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">{lastDeletedStep.text}</span>
                <button className={BTN2} onClick={undoDeleteStepLine}><LucideGlyph name="undo-2" size={13} /> {t("削除を取り消す")}</button>
                <button className={BTN2} onClick={() => setLastDeletedStep(null)}>{t("閉じる")}</button>
              </div>
            )}
          </div>
        </div>
      )}
      <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
        <div className={SECT}>{t("レシピを追加")}</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <input className={`${IN} min-w-32 flex-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("レシピ名（例：カレー）")} />
          <label className={LBL}>{t("基準の人数")}
            <input className={`${IN} w-24`} type="number" min={1} value={servings} onChange={(e) => setServings(e.target.value)} />
          </label>
        </div>
        <label className={`${LBL} mt-2`}>{t("材料（1行に1つ：名前,量,単位）")}
          <textarea className={`${IN} min-h-20 w-full`} value={ingText} onChange={(e) => setIngText(e.target.value)} placeholder={"米,2,合\n水,360,ml"} />
        </label>
        <label className={`${LBL} mt-2`}>{t("手順")}
          <textarea className={`${IN} min-h-20 w-full`} value={steps} onChange={(e) => setSteps(e.target.value)} placeholder={t("作り方を書きます")} />
        </label>
        <div className="mt-2 flex flex-wrap gap-2">
          <button className={BTN} onClick={add}>{t("レシピを追加")}</button>
          {/* レシピ追加フォームのクリア（下書きを途中でやめたときに、名前・人数・材料・手順を1つずつ消さず初期状態へ戻せるようにする。人数は初期値の2人へ戻す） */}
          {(name || servings !== "2" || ingText || steps) && <button className={BTN2} onClick={() => { setName(""); setServings("2"); setIngText(""); setSteps(""); }}>{t("クリア")}</button>}
        </div>
      </div>
    </div>
  );
}
