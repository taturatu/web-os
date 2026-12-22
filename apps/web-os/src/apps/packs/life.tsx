import { useMemo, useState } from "react";
import { LucideGlyph, StarRating } from "../../components/AppIcon";
import { AppHeader, BTN, BTN2, H, IN, LBL, ROOT, SEL, Switch, Tabs, useLocal } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";

import { t as tr } from "../../lib/i18n";
import "../i18n/pack-life";

/* ---- 共通ヘルパー（翻訳は呼ばない。ラベルは呼び出し側で解決する） ---- */
const dkey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const todayKey = () => dkey(new Date());
const addDays = (base: Date, n: number) => { const d = new Date(base); d.setDate(d.getDate() + n); return d; };
const escCsv = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
function downloadCsv(name: string, text: string) {
  try {
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { /* download unavailable */ }
}
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3">
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-0.5 break-words text-xl font-bold">{value}</div>
    </div>
  );
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 p-3">
      <div className="text-sm font-semibold">{title}</div>
      {children}
    </div>
  );
}
const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

/* ---------------- 習慣トラッカー ---------------- */
interface Habit { id: number; name: string; days: Record<string, boolean>; counts?: Record<string, number>; target?: number; memo?: string; paused?: boolean; archived?: boolean }
export function HabitApp() {
  const [habits, setHabits] = useLocal<Habit[]>("webos.habits", [{ id: 1, name: tr("運動"), days: {} }]);
  const [name, setName] = useState("");
  const [newTarget, setNewTarget] = useState(1);
  const [err, setErr] = useState("");
  const [weekOff, setWeekOff] = useState(0);
  const [showArchived, setShowArchived] = useState(false);
  const [nameQuery, setNameQuery] = useState("");
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const tk = todayKey();
  const weekDays = useMemo(() => {
    const now = new Date();
    const dow = (now.getDay() + 6) % 7; // 月曜始まり
    const monday = addDays(now, -dow + weekOff * 7);
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }, [weekOff]);
  const streakOf = (h: Habit) => {
    let s = 0;
    const d = new Date();
    if (!h.days[dkey(d)]) d.setDate(d.getDate() - 1);
    while (h.days[dkey(d)]) { s++; d.setDate(d.getDate() - 1); }
    return s;
  };
  const longestOf = (h: Habit) => {
    const keys = Object.keys(h.days).filter((k) => h.days[k]).sort();
    let best = 0, run = 0;
    let prev: Date | null = null;
    for (const k of keys) {
      const d = new Date(`${k}T00:00:00`);
      run = prev && (d.getTime() - prev.getTime()) === 86400000 ? run + 1 : 1;
      best = Math.max(best, run);
      prev = d;
    }
    return best;
  };
  const rate30 = (h: Habit) => {
    let done = 0;
    for (let i = 0; i < 30; i++) if (h.days[dkey(addDays(new Date(), -i))]) done++;
    return Math.round((done / 30) * 100);
  };
  const monthCount = (h: Habit) => {
    const prefix = tk.slice(0, 7);
    return Object.keys(h.days).filter((k) => k.startsWith(prefix) && h.days[k]).length;
  };
  const totalChecks = (h: Habit) => Object.values(h.days).filter(Boolean).length;
  const setDay = (h: Habit, key: string, done: boolean, count?: number) => {
    const target = h.target ?? 1;
    const counts = { ...(h.counts ?? {}), [key]: count ?? (done ? target : 0) };
    setHabits((p) => p.map((x) => x.id === h.id ? { ...x, days: { ...x.days, [key]: done }, counts } : x));
  };
  const stepToday = (h: Habit, delta: number) => {
    const target = h.target ?? 1;
    const cur = h.counts?.[tk] ?? (h.days[tk] ? target : 0);
    const next = Math.max(0, Math.min(target, cur + delta));
    setDay(h, tk, next >= target, next);
  };
  const move = (idx: number, dir: number) => {
    setHabits((p) => {
      const next = [...p];
      const j = idx + dir;
      if (j < 0 || j >= next.length) return p;
      [next[idx], next[j]] = [next[j], next[idx]];
      return next;
    });
  };
  const exportCsv = () => {
    const rows: string[] = [["名前", "日付"].map(escCsv).join(",")];
    habits.forEach((h) => Object.keys(h.days).filter((k) => h.days[k]).sort().forEach((k) => rows.push([escCsv(h.name), k].join(","))));
    downloadCsv("habits.csv", rows.join("\n"));
  };
  const active = habits.filter((h) => !h.archived);
  const visible = habits.filter((h) => (showArchived ? !!h.archived : !h.archived) && (!nameQuery.trim() || h.name.includes(nameQuery.trim())));
  const doneToday = active.filter((h) => h.days[tk] && !h.paused).length;
  const runnable = active.filter((h) => !h.paused).length;
  return (
    <div className={ROOT}>
      <AppHeader title={tr("習慣トラッカー")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={tr("今日の達成")} value={`${doneToday} / ${runnable}`} />
        <Stat label={tr("習慣の数")} value={`${active.length}`} />
        <Stat label={tr("合計チェックイン")} value={`${active.reduce((s, h) => s + totalChecks(h), 0)}`} />
        <Stat label={tr("最長連続記録")} value={`${active.reduce((s, h) => Math.max(s, longestOf(h)), 0)} ${tr("日")}`} />
      </div>
      <Section title={tr("新しい習慣を追加")}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("名前")}<input className={IN} value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("新しい習慣（例：読書）")} /></label>
          <label className={LBL}>{tr("1日の目標回数")}<select className={SEL} value={newTarget} onChange={(e) => setNewTarget(parseInt(e.target.value))}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} {tr("回")}</option>)}</select></label>
          <button className={BTN} onClick={() => { if (name.trim()) { setHabits((p) => [...p, { id: Date.now(), name: name.trim(), days: {}, counts: {}, target: newTarget }]); setName(""); setErr(""); } else setErr(tr("習慣の名前を入力してください")); }}>{tr("追加")}</button>
        </div>
        {err && <p className="text-sm text-rose-600 dark:text-rose-300">{err}</p>}
      </Section>
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN2} onClick={() => setWeekOff((v) => v - 1)}>{tr("前の週")}</button>
        <button className={BTN2} onClick={() => setWeekOff(0)}>{tr("今週")}</button>
        <button className={BTN2} onClick={() => setWeekOff((v) => v + 1)}>{tr("次の週")}</button>
        <span className="text-xs text-slate-500 dark:text-slate-400">{dkey(weekDays[0])} 〜 {dkey(weekDays[6])}</span>
        <label className="flex items-center gap-2 text-sm"><Switch checked={showArchived} onChange={setShowArchived} label={tr("アーカイブを表示")} />{tr("アーカイブを表示")}</label>
        <label className={LBL}>{tr("検索")}<input className={IN} value={nameQuery} onChange={(e) => setNameQuery(e.target.value)} placeholder={tr("名前")} /></label>
        <button className={BTN2} onClick={exportCsv}>{tr("CSV書き出し")}</button>
      </div>
      {visible.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{showArchived ? tr("アーカイブされた習慣はありません。") : tr("まだ習慣がありません。上の欄から追加してください。")}</p>}
      <div className="flex flex-col gap-2">
        {visible.map((h) => {
          const idx = habits.findIndex((x) => x.id === h.id);
          const target = h.target ?? 1;
          const todayCount = h.counts?.[tk] ?? (h.days[tk] ? target : 0);
          return (
            <div key={h.id} className={`rounded-xl bg-slate-100 dark:bg-slate-800 p-3 ${h.paused ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center gap-2">
                {editId === h.id ? (
                  <>
                    <input className={IN} value={editName} onChange={(e) => setEditName(e.target.value)} />
                    <button className={BTN} onClick={() => { if (editName.trim()) setHabits((p) => p.map((x) => x.id === h.id ? { ...x, name: editName.trim() } : x)); setEditId(null); }}>{tr("保存")}</button>
                    <button className={BTN2} onClick={() => setEditId(null)}>{tr("キャンセル")}</button>
                  </>
                ) : (
                  <>
                    <span className="flex-1 font-medium">{h.name}</span>
                    <span className="text-xs text-amber-300"><LucideGlyph name="flame" size={12} /> {streakOf(h)}{tr("日連続")}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{tr("最長")} {longestOf(h)} {tr("日")}</span>
                    <button className="text-xs text-slate-600 dark:text-slate-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => move(idx, -1)}><LucideGlyph name="chevron-up" size={14} /></button>
                    <button className="text-xs text-slate-600 dark:text-slate-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => move(idx, 1)}><LucideGlyph name="chevron-down" size={14} /></button>
                    <button className="text-xs text-sky-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => { setEditId(h.id); setEditName(h.name); }}>{tr("名前を変更")}</button>
                    <button className="text-xs text-slate-600 dark:text-slate-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setHabits((p) => p.map((x) => x.id === h.id ? { ...x, paused: !x.paused } : x))}>{h.paused ? tr("再開") : tr("休止")}</button>
                    <button className="text-xs text-slate-600 dark:text-slate-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setHabits((p) => p.map((x) => x.id === h.id ? { ...x, archived: !x.archived } : x))}>{h.archived ? tr("アーカイブから戻す") : tr("アーカイブ")}</button>
                    <button className="text-xs text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setHabits((p) => p.filter((x) => x.id !== h.id))}>{tr("削除")}</button>
                  </>
                )}
              </div>
              {h.paused && <p className="mt-1 text-xs text-amber-300">{tr("休止中です")}</p>}
              <div className="mt-2 flex gap-1">
                {weekDays.map((d) => {
                  const k = dkey(d);
                  const cnt = h.counts?.[k] ?? (h.days[k] ? target : 0);
                  return (
                    <button key={k} disabled={h.paused} onClick={() => setDay(h, k, !h.days[k])}
                      className={`flex-1 rounded-lg py-1.5 text-xs ${h.days[k] ? "bg-emerald-600" : "bg-slate-700 text-slate-500 dark:text-slate-400"} ${k === tk ? "ring-2 ring-sky-400" : ""} transition active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed`}>
                      {tr(WEEKDAYS[d.getDay()])}<br />{k.slice(5)}{target > 1 && cnt > 0 ? ` ${cnt}/${target}` : ""} {h.days[k] ? <LucideGlyph name="check" size={11} /> : ""}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                <span>{tr("直近7日")}{weekDays.filter((d) => h.days[dkey(d)]).length}/7</span>
                <span>{tr("過去30日の達成率")} {rate30(h)}%</span>
                <span>{tr("今月の実施")} {monthCount(h)} {tr("日")}</span>
                <span>{tr("目標")} {target} {tr("回/日")}</span>
                {target > 1 && (
                  <span className="flex items-center gap-1">
                    {tr("今日の回数")}
                    <button className={BTN2} disabled={h.paused} onClick={() => stepToday(h, -1)}>−</button>
                    <b className="text-slate-100">{todayCount}/{target}</b>
                    <button className={BTN2} disabled={h.paused} onClick={() => stepToday(h, 1)}>＋</button>
                  </span>
                )}
              </div>
              <input className={`${IN} mt-2 w-full`} value={h.memo ?? ""} placeholder={tr("メモ（例：朝食後にやる）")} onChange={(e) => setHabits((p) => p.map((x) => x.id === h.id ? { ...x, memo: e.target.value } : x))} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- 読書記録 ---------------- */
type BookStatus = "reading" | "done" | "stack";
interface Book { id: number; title: string; author: string; stars: number; memo: string; date: string; status?: BookStatus; genre?: string; pages?: number; current?: number; fav?: boolean }
export function BookLogApp() {
  const [books, setBooks] = useLocal<Book[]>("webos.booklog", []);
  const [goal, setGoal] = useLocal("webos.booklog.goal", 12);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [memo, setMemo] = useState("");
  const [stars, setStars] = useState(5);
  const [status, setStatus] = useState<BookStatus>("done");
  const [genre, setGenre] = useState("");
  const [pages, setPages] = useState("");
  const [current, setCurrent] = useState("");
  const [pace, setPace] = useState("20");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | BookStatus>("all");
  const [genreFilter, setGenreFilter] = useState("all");
  const [sortKey, setSortKey] = useState<"date" | "stars" | "title">("date");
  const [favOnly, setFavOnly] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const thisYear = new Date().getFullYear();
  const statusOf = (b: Book): BookStatus => b.status ?? "done";
  const statusLabel = (s: BookStatus) => s === "reading" ? tr("読書中") : s === "stack" ? tr("積読") : tr("読了");
  const yearBooks = books.filter((b) => b.date.startsWith(String(thisYear)));
  const yearCount = yearBooks.length;
  const avgStars = books.length ? (books.reduce((s, b) => s + b.stars, 0) / books.length).toFixed(1) : "—";
  const totalPages = books.reduce((s, b) => s + (statusOf(b) === "done" ? (b.pages ?? 0) : (b.current ?? 0)), 0);
  const monthGroups = useMemo(() => {
    const m = new Map<number, number>();
    yearBooks.forEach((b) => { const mo = parseInt(b.date.slice(5, 7)); if (mo) m.set(mo, (m.get(mo) ?? 0) + 1); });
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [books]); // eslint-disable-line react-hooks/exhaustive-deps
  const genres = useMemo(() => [...new Set(books.map((b) => (b.genre ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [books]);
  const filtered = useMemo(() => {
    let list = books.filter((b) => (!query || b.title.includes(query) || b.author.includes(query)) && (statusFilter === "all" || statusOf(b) === statusFilter) && (genreFilter === "all" || (b.genre ?? "").trim() === genreFilter) && (!favOnly || b.fav));
    if (sortKey === "stars") list = [...list].sort((a, b) => b.stars - a.stars);
    else if (sortKey === "title") list = [...list].sort((a, b) => a.title.localeCompare(b.title));
    else list = [...list].sort((a, b) => b.date.localeCompare(a.date));
    return list;
  }, [books, query, statusFilter, genreFilter, sortKey, favOnly]); // eslint-disable-line react-hooks/exhaustive-deps
  const resetForm = () => { setTitle(""); setAuthor(""); setMemo(""); setGenre(""); setPages(""); setCurrent(""); setEditId(null); };
  const add = () => {
    if (!title.trim()) { setErr(tr("タイトルを入力してください")); return; }
    setErr("");
    const entry: Book = { id: editId ?? Date.now(), title: title.trim(), author, stars, memo: memo.trim(), date: editId ? (books.find((b) => b.id === editId)?.date ?? todayKey()) : todayKey(), status, genre: genre.trim(), pages: parseInt(pages) || 0, current: parseInt(current) || 0, fav: editId ? books.find((b) => b.id === editId)?.fav : false };
    setBooks((p) => editId ? p.map((b) => b.id === editId ? entry : b) : [entry, ...p]);
    resetForm();
  };
  const startEdit = (b: Book) => {
    setEditId(b.id); setTitle(b.title); setAuthor(b.author); setMemo(b.memo); setStars(b.stars);
    setStatus(statusOf(b)); setGenre(b.genre ?? ""); setPages(b.pages ? String(b.pages) : ""); setCurrent(b.current ? String(b.current) : "");
  };
  const finishEta = (b: Book) => {
    const p = parseFloat(pace) || 0;
    if (statusOf(b) !== "reading" || !b.pages || p <= 0) return null;
    const left = b.pages - (b.current ?? 0);
    if (left <= 0) return tr("読み終わる見込みです");
    const days = Math.ceil(left / p);
    return tr("あと約{days}日で読了見込み（{date}ごろ）", { days, date: dkey(addDays(new Date(), days)) });
  };
  const exportCsv = () => {
    const rows = [["タイトル", "著者", "状態", "評価", "ジャンル", "ページ数", "日付", "メモ"].join(",")];
    books.forEach((b) => rows.push([b.title, b.author, statusOf(b), b.stars, b.genre ?? "", b.pages ?? "", b.date, b.memo].map((v) => escCsv(String(v))).join(",")));
    downloadCsv("booklog.csv", rows.join("\n"));
  };
  return (
    <div className={ROOT}>
      <AppHeader title={tr("読書記録")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={tr("総冊数")} value={`${books.length}`} />
        <Stat label={tr("{year}年の冊数", { year: thisYear })} value={`${yearCount}`} />
        <Stat label={tr("平均評価")} value={`${avgStars}`} />
        <Stat label={tr("読んだページ合計")} value={`${totalPages.toLocaleString()}`} />
      </div>
      <Section title={tr("年間の読書目標")}>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className={LBL}>{tr("目標冊数")}<input className={`${IN} w-24`} type="number" min={0} value={goal} onChange={(e) => setGoal(parseInt(e.target.value) || 0)} /></label>
          <span>{tr("今年は{count}冊", { count: yearCount })}（{goal > 0 ? Math.min(100, Math.round((yearCount / goal) * 100)) : 0}%）</span>
        </div>
        <div className="h-2 overflow-hidden rounded bg-slate-700"><div className="h-full bg-emerald-500" style={{ width: `${goal > 0 ? Math.min(100, (yearCount / goal) * 100) : 0}%` }} /></div>
        {monthGroups.length > 0 && <div className="flex flex-wrap gap-2 text-xs text-slate-500 dark:text-slate-400">{monthGroups.map(([m, c]) => <span key={m} className="rounded bg-slate-700 px-2 py-1">{tr("{month}月：{count}冊", { month: m, count: c })}</span>)}</div>}
      </Section>
      <Section title={editId ? tr("記録を編集") : tr("本を記録する")}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("タイトル")}<input className={IN} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <label className={LBL}>{tr("著者")}<input className={IN} value={author} onChange={(e) => setAuthor(e.target.value)} /></label>
          <label className={LBL}>{tr("状態")}<select className={SEL} value={status} onChange={(e) => setStatus(e.target.value as BookStatus)}><option value="done">{tr("読了")}</option><option value="reading">{tr("読書中")}</option><option value="stack">{tr("積読")}</option></select></label>
          <label className={LBL}>{tr("ジャンル")}<input className={IN} value={genre} onChange={(e) => setGenre(e.target.value)} placeholder={tr("例：小説")} /></label>
          <label className={LBL}>{tr("評価")}<select className={SEL} value={stars} onChange={(e) => setStars(parseInt(e.target.value))}>{[5, 4, 3, 2, 1].map((s) => <option key={s} value={s}>{"★".repeat(s)}</option>)}</select></label>
          <label className={LBL}>{tr("総ページ数")}<input className={`${IN} w-24`} type="number" min={0} value={pages} onChange={(e) => setPages(e.target.value)} /></label>
          <label className={LBL}>{tr("読んだページ")}<input className={`${IN} w-24`} type="number" min={0} value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
          <label className={LBL}>{tr("感想メモ")}<input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={tr("面白かった点など")} /></label>
          <button className={BTN} onClick={add}>{editId ? tr("保存") : tr("記録")}</button>
          {editId && <button className={BTN2} onClick={resetForm}>{tr("キャンセル")}</button>}
        </div>
        {err && <p className="text-sm text-rose-600 dark:text-rose-300">{err}</p>}
      </Section>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{tr("検索")}<input className={IN} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr("タイトル・著者で検索")} /></label>
        <label className={LBL}>{tr("状態で絞り込み")}<select className={SEL} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | BookStatus)}><option value="all">{tr("すべて")}</option><option value="done">{tr("読了")}</option><option value="reading">{tr("読書中")}</option><option value="stack">{tr("積読")}</option></select></label>
        {genres.length > 0 && <label className={LBL}>{tr("ジャンル")}<select className={SEL} value={genreFilter} onChange={(e) => setGenreFilter(e.target.value)}><option value="all">{tr("すべて")}</option>{genres.map((g) => <option key={g} value={g}>{g}</option>)}</select></label>}
        <label className={LBL}>{tr("並び替え")}<select className={SEL} value={sortKey} onChange={(e) => setSortKey(e.target.value as "date" | "stars" | "title")}><option value="date">{tr("日付順")}</option><option value="stars">{tr("評価順")}</option><option value="title">{tr("タイトル順")}</option></select></label>
        <label className={LBL}>{tr("1日の読書ページ数")}<input className={`${IN} w-24`} type="number" min={0} value={pace} onChange={(e) => setPace(e.target.value)} /></label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={favOnly} onChange={setFavOnly} label={tr("お気に入りのみ")} />{tr("お気に入りのみ")}</label>
        <button className={BTN2} onClick={exportCsv}>{tr("CSV書き出し")}</button>
      </div>
      {filtered.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{tr("まだ記録がありません。読み終わった本を記録してみましょう。")}</p>}
      <div className="flex flex-col gap-2">
        {filtered.map((b) => {
          const st = statusOf(b);
          const pct = b.pages ? Math.min(100, Math.round(((b.current ?? 0) / b.pages) * 100)) : 0;
          const eta = finishEta(b);
          return (
            <div key={b.id} className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex-1"><b>{b.title}</b>{b.author && <span className="text-slate-500 dark:text-slate-400"> / {b.author}</span>}</span>
                <span className="rounded bg-slate-700 px-2 py-0.5 text-xs">{statusLabel(st)}</span>
                {b.genre && <span className="rounded bg-slate-700 px-2 py-0.5 text-xs">{b.genre}</span>}
                <StarRating score={b.stars} size={11} />
                <button className={b.fav ? "text-amber-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" : "text-slate-500 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20"} onClick={() => setBooks((p) => p.map((x) => x.id === b.id ? { ...x, fav: !x.fav } : x))}><LucideGlyph name="star" size={14} color="#f59e0b" /></button>
                <button className="text-xs text-sky-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => startEdit(b)}>{tr("編集")}</button>
                <button className="text-xs text-slate-600 dark:text-slate-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setBooks((p) => [{ ...b, id: Date.now(), date: todayKey() }, ...p])}>{tr("複製")}</button>
                <button className="text-xs text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setBooks((p) => p.filter((x) => x.id !== b.id))}><LucideGlyph name="x" size={13} /></button>
              </div>
              {b.memo && <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{b.memo}</div>}
              <div className="mt-1 flex flex-wrap gap-3 text-xs text-slate-500">
                <span>{b.date}</span>
                {!!b.pages && <span>{tr("{current} / {pages} ページ", { current: b.current ?? 0, pages: b.pages })}</span>}
                {eta && <span className="text-emerald-300">{eta}</span>}
              </div>
              {st === "reading" && !!b.pages && (
                <div className="mt-2 h-2 overflow-hidden rounded bg-slate-700"><div className="h-full bg-sky-500" style={{ width: `${pct}%` }} /></div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- 出産予定日 ---------------- */
type DueMode = "lmp" | "conception" | "transfer" | "due";
const DUE_MILESTONES: { week: number; key: string }[] = [
  { week: 5, key: "胎嚢が確認できるころとされます（目安）" },
  { week: 8, key: "心拍が確認できることが多いころです（目安）" },
  { week: 12, key: "つわりが落ち着き始めることがあります（目安）" },
  { week: 16, key: "胎盤が完成するころです（目安）" },
  { week: 22, key: "胎動を感じることが増えるころです（目安）" },
  { week: 28, key: "妊娠後期に入ります（目安）" },
  { week: 34, key: "出産準備を本格化するころです（目安）" },
  { week: 37, key: "正期産の時期に入ります（目安）" },
  { week: 40, key: "出産予定日の週です（目安）" },
];
export function DueDateApp() {
  const [lmp, setLmp] = useLocal("webos.duedate.v1", todayKey());
  const [cfg, setCfg] = useLocal("webos.duedate.v2", { mode: "lmp" as DueMode, conception: "", transfer: "", transferDay: 5, dueInput: "" });
  const [msg, setMsg] = useState("");
  const mode = cfg.mode;
  const baseDate = mode === "lmp" ? lmp : mode === "conception" ? cfg.conception : mode === "transfer" ? cfg.transfer : cfg.dueInput;
  const r = useMemo(() => {
    if (!baseDate) return null;
    const base = new Date(`${baseDate}T00:00:00`);
    if (isNaN(base.getTime())) return null;
    let due: Date;
    if (mode === "lmp") { due = addDays(base, 280); }
    else if (mode === "conception") { due = addDays(base, 266); }
    else if (mode === "transfer") { due = addDays(base, 266 - cfg.transferDay); }
    else { due = base; }
    const start = addDays(due, -280);
    const now = new Date(); now.setHours(0, 0, 0, 0);
    const elapsed = Math.floor((now.getTime() - start.getTime()) / 86400000);
    const daysLeft = Math.round((due.getTime() - now.getTime()) / 86400000);
    const weeks = Math.floor(elapsed / 7);
    return {
      due: dkey(due), dueDow: due.getDay(), start,
      elapsed, weeks, rem: elapsed % 7, daysLeft,
      weeksLeft: Math.max(0, Math.ceil(daysLeft / 7)),
      pct: Math.max(0, Math.min(100, Math.round((elapsed / 280) * 100))),
      month: weeks >= 4 ? Math.floor(weeks / 4) + 1 : 1,
    };
  }, [baseDate, mode, cfg.transferDay]);
  const copy = async () => {
    if (!r) return;
    const text = tr("妊娠{weeks}週{rem}日（目安）／出産予定日 {due}", { weeks: r.weeks, rem: r.rem, due: r.due });
    try { await navigator.clipboard.writeText(text); setMsg(tr("コピーしました")); } catch { setMsg(tr("コピーできませんでした")); }
    setTimeout(() => setMsg(""), 2000);
  };
  const modeLabel = (m: DueMode) => m === "lmp" ? tr("最終月経から") : m === "conception" ? tr("排卵日・受精日から") : m === "transfer" ? tr("胚移植日から") : tr("予定日から逆算");
  return (
    <div className={ROOT}>
      <AppHeader title={tr("出産予定日・妊娠週数")} />
      {r && r.elapsed >= 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label={tr("現在の妊娠週数")} value={`${r.weeks}${tr("週")}${r.rem}${tr("日")}`} />
          <Stat label={tr("出産予定日")} value={r.due} />
          <Stat label={tr("予定日まで")} value={r.daysLeft >= 0 ? tr("あと{days}日", { days: r.daysLeft }) : tr("{days}日経過", { days: -r.daysLeft })} />
          <Stat label={tr("経過の割合")} value={`${r.pct}%`} />
        </div>
      )}
      <Section title={tr("起算日の入力")}>
        <div className="flex flex-wrap gap-2">
          <Tabs value={mode} onChange={(v) => setCfg((p) => ({ ...p, mode: v as DueMode }))} items={(["lmp", "conception", "transfer", "due"] as DueMode[]).map((m) => ({ value: m, label: modeLabel(m) }))} />
        </div>
        {mode === "lmp" && <label className={LBL}>{tr("最終月経の初日")}<input className={IN} type="date" value={lmp} onChange={(e) => setLmp(e.target.value)} /></label>}
        {mode === "conception" && <label className={LBL}>{tr("排卵日・受精日")}<input className={IN} type="date" value={cfg.conception} onChange={(e) => setCfg((p) => ({ ...p, conception: e.target.value }))} /></label>}
        {mode === "transfer" && (
          <div className="flex flex-wrap items-end gap-2">
            <label className={LBL}>{tr("胚移植日")}<input className={IN} type="date" value={cfg.transfer} onChange={(e) => setCfg((p) => ({ ...p, transfer: e.target.value }))} /></label>
            <label className={LBL}>{tr("移植した胚の日数")}<select className={SEL} value={cfg.transferDay} onChange={(e) => setCfg((p) => ({ ...p, transferDay: parseInt(e.target.value) }))}><option value={3}>{tr("3日目胚")}</option><option value={5}>{tr("5日目胚盤胞")}</option></select></label>
          </div>
        )}
        {mode === "due" && <label className={LBL}>{tr("出産予定日（分かっている場合）")}<input className={IN} type="date" value={cfg.dueInput} onChange={(e) => setCfg((p) => ({ ...p, dueInput: e.target.value }))} /></label>}
      </Section>
      {!r && <p className="text-sm text-amber-300">{tr("日付を入力してください。")}</p>}
      {r && r.elapsed < 0 && <p className="text-sm text-amber-300">{tr("未来の日付が選ばれています。最終月経の初日は過去の日付を入力してください。")}</p>}
      {r && r.elapsed >= 0 && (
        <>
          <Section title={tr("現在の目安")}>
            <div className="flex flex-col gap-1 text-sm">
              <div>{tr("出産予定日：")}<b className="text-lg">{r.due}</b>（{tr(WEEKDAYS[r.dueDow])}{tr("曜日")}）</div>
              <div>{tr("現在の妊娠週数：")}{r.weeks}{tr("週")}{r.rem}{tr("日（目安）")}</div>
              <div>{tr("妊娠月数の目安：")}{tr("約{month}か月", { month: r.month })}</div>
              <div>{tr("予定日まで：")}{r.daysLeft >= 0 ? tr("あと{days}日（約{weeks}週）", { days: r.daysLeft, weeks: r.weeksLeft }) : tr("予定日から{days}日経過しています（目安）", { days: -r.daysLeft })}</div>
              <div>{tr("経過日数：")}{r.elapsed}{tr("日")} / 280{tr("日")}</div>
              <div className="h-2 overflow-hidden rounded bg-slate-700"><div className="h-full bg-pink-500" style={{ width: `${r.pct}%` }} /></div>
              <div className="text-slate-500 dark:text-slate-400">{r.weeks < 12 ? tr("妊娠初期です。体調を優先して過ごしてください。") : r.weeks < 28 ? tr("安定期に入るころです（目安）。") : r.weeks < 37 ? tr("妊娠後期です。出産準備を進めるころです。") : tr("正期産の時期です。いつ生まれてもおかしくありません。")}</div>
              <div className="flex items-center gap-2">
                <button className={BTN2} onClick={copy}>{tr("結果をコピー")}</button>
                {msg && <span className="text-xs text-emerald-300">{msg}</span>}
              </div>
            </div>
          </Section>
          <Section title={tr("週数の節目カレンダー")}>
            <div className="flex flex-col gap-1 text-sm">
              {DUE_MILESTONES.map((m) => {
                const date = dkey(addDays(r.start, m.week * 7));
                const passed = r.weeks >= m.week;
                return (
                  <div key={m.week} className={`flex flex-wrap items-center gap-2 rounded-lg px-2 py-1 ${passed ? "bg-slate-700/60 text-slate-500 dark:text-slate-400" : "bg-slate-900/40"}`}>
                    <span className="font-medium">{m.week}{tr("週")}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{date}</span>
                    <span className="flex-1 text-xs">{tr(m.key)}</span>
                    {passed && <span className="text-xs text-emerald-300"><LucideGlyph name="check" size={12} /></span>}
                  </div>
                );
              })}
            </div>
          </Section>
        </>
      )}
      <p className="text-xs text-slate-500">{tr("※ネーゲレ法による概算です。正確な予定日は産科で確認してください。")}</p>
    </div>
  );
}

/* ---------------- ペット年齢換算 ---------------- */
type PetKind = "dog" | "cat" | "rabbit" | "hamster" | "ferret" | "bird";
type PetSize = "small" | "medium" | "large";
interface PetEntry { id: number; name: string; kind: PetKind; size: PetSize; birthday: string }
const PET_KINDS: PetKind[] = ["dog", "cat", "rabbit", "hamster", "ferret", "bird"];
function petHumanAge(kind: PetKind, a: number, size: PetSize): number {
  if (a <= 0) return 0;
  switch (kind) {
    case "dog": { const per = size === "small" ? 4 : size === "large" ? 6 : 5; return a <= 1 ? 15 * a : a <= 2 ? 15 + 9 * (a - 1) : 24 + per * (a - 2); }
    case "cat": return a <= 1 ? 15 * a : a <= 2 ? 15 + 9 * (a - 1) : 24 + 4 * (a - 2);
    case "rabbit": return a <= 1 ? 21 * a : 21 + 6 * (a - 1);
    case "hamster": return a <= 1 ? 30 * a : 30 + 25 * (a - 1);
    case "ferret": return a <= 1 ? 12 * a : 12 + 7 * (a - 1);
    case "bird": return a <= 1 ? 12 * a : 12 + 5 * (a - 1);
  }
}
function petAgeFromHuman(kind: PetKind, human: number, size: PetSize): number {
  let lo = 0, hi = 40;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (petHumanAge(kind, mid, size) < human) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
const PET_LIFESPAN: Record<PetKind, string> = { dog: "10〜15", cat: "12〜18", rabbit: "7〜10", hamster: "2〜3", ferret: "6〜10", bird: "7〜10" };
export function PetAgeApp() {
  const [form, setForm] = useLocal("webos.petage.v1", { kind: "dog" as PetKind, age: "3", size: "medium" as PetSize });
  const [extra, setExtra] = useLocal("webos.petage.v2", { birthday: "", humanInput: "", pets: [] as PetEntry[] });
  const [tab, setTab] = useState<"age" | "birthday" | "reverse">("age");
  const [petName, setPetName] = useState("");
  const [msg, setMsg] = useState("");
  const { kind, age, size } = form;
  const kindLabel = (k: PetKind) => k === "dog" ? tr("🐶 犬") : k === "cat" ? tr("🐱 猫") : k === "rabbit" ? tr("🐰 うさぎ") : k === "hamster" ? tr("🐹 ハムスター") : k === "ferret" ? tr("フェレット") : tr("鳥（インコ）");
  const sizeLabel = (s: PetSize) => s === "small" ? tr("小型") : s === "large" ? tr("大型") : tr("中型");
  const ageFromBirthday = (bd: string) => {
    const d = new Date(`${bd}T00:00:00`);
    if (isNaN(d.getTime())) return null;
    const days = Math.floor((new Date().getTime() - d.getTime()) / 86400000);
    if (days < 0) return null;
    return { years: days / 365.25, days, y: Math.floor(days / 365.25), m: Math.floor((days % 365.25) / 30.44) };
  };
  const effAge = tab === "birthday" ? (ageFromBirthday(extra.birthday)?.years ?? 0) : tab === "reverse" ? petAgeFromHuman(kind, parseFloat(extra.humanInput) || 0, size) : (parseFloat(age) || 0);
  const human = petHumanAge(kind, effAge, size);
  const stage = human <= 0 ? "" : human < 18 ? tr("子どもの時期（目安）") : human < 65 ? tr("大人の時期（目安）") : tr("シニアの時期（目安）");
  const copy = async () => {
    const text = tr("{kind} {age}歳は人間でいうと約{human}歳", { kind: kindLabel(kind), age: effAge.toFixed(1), human: Math.round(human) });
    try { await navigator.clipboard.writeText(text); setMsg(tr("コピーしました")); } catch { setMsg(tr("コピーできませんでした")); }
    setTimeout(() => setMsg(""), 2000);
  };
  const addPet = () => {
    if (!petName.trim() || !extra.birthday) return;
    setExtra((p) => ({ ...p, pets: [...p.pets, { id: Date.now(), name: petName.trim(), kind, size, birthday: extra.birthday }] }));
    setPetName("");
  };
  return (
    <div className={ROOT}>
      <AppHeader title={tr("ペット年齢換算")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={tr("人間でいうと約")} value={human > 0 ? `${Math.round(human)} ${tr("歳")}` : "—"} />
        <Stat label={tr("成長段階の目安")} value={stage || "—"} />
        <Stat label={tr("平均寿命の目安")} value={`${PET_LIFESPAN[kind]} ${tr("年")}`} />
        <Stat label={tr("登録ペット数")} value={`${extra.pets.length}`} />
      </div>
      <Section title={tr("動物と体の大きさ")}>
        <div className="flex flex-wrap gap-2">
          {PET_KINDS.map((k) => (
            <button key={k} className={kind === k ? BTN : BTN2} onClick={() => setForm((p) => ({ ...p, kind: k }))}>{kindLabel(k)}</button>
          ))}
        </div>
        {kind === "dog" && (
          <div className="flex items-center gap-1">
            <span className="text-xs text-slate-500 dark:text-slate-400">{tr("体の大きさ")}</span>
            {(["small", "medium", "large"] as PetSize[]).map((v) => (
              <button key={v} className={size === v ? BTN : BTN2} onClick={() => setForm((p) => ({ ...p, size: v }))}>{sizeLabel(v)}</button>
            ))}
          </div>
        )}
      </Section>
      <Section title={tr("年齢の入力方法")}>
        <div className="flex flex-wrap gap-2">
          <button className={tab === "age" ? BTN : BTN2} onClick={() => setTab("age")}>{tr("年齢から")}</button>
          <button className={tab === "birthday" ? BTN : BTN2} onClick={() => setTab("birthday")}>{tr("誕生日から")}</button>
          <button className={tab === "reverse" ? BTN : BTN2} onClick={() => setTab("reverse")}>{tr("人間年齢から逆算")}</button>
        </div>
        {tab === "age" && (
          <div className="flex flex-wrap items-end gap-2">
            <label className={LBL}>{tr("年齢（歳）")}<input className={IN} type="number" step="0.1" min="0" value={age} onChange={(e) => setForm((p) => ({ ...p, age: e.target.value }))} /></label>
            <label className={LBL}>{tr("月齢でも入力できます（か月）")}<input className={IN} type="number" min="0" value={age ? Math.round((parseFloat(age) || 0) * 12) : ""} onChange={(e) => setForm((p) => ({ ...p, age: String((parseFloat(e.target.value) || 0) / 12) }))} /></label>
          </div>
        )}
        {tab === "birthday" && (
          <div className="flex flex-wrap items-end gap-2">
            <label className={LBL}>{tr("誕生日")}<input className={IN} type="date" value={extra.birthday} onChange={(e) => setExtra((p) => ({ ...p, birthday: e.target.value }))} /></label>
            {(() => { const ab = ageFromBirthday(extra.birthday); return ab ? <span className="pb-2 text-sm">{tr("{years}歳{months}か月（{days}日）", { years: ab.y, months: ab.m, days: ab.days })}</span> : <span className="pb-2 text-sm text-amber-300">{tr("誕生日を入力してください。")}</span>; })()}
          </div>
        )}
        {tab === "reverse" && (
          <label className={LBL}>{tr("人間の年齢（歳）")}<input className={IN} type="number" min="0" value={extra.humanInput} onChange={(e) => setExtra((p) => ({ ...p, humanInput: e.target.value }))} /></label>
        )}
        {human > 0 ? (
          <div className="text-lg">
            {tab === "reverse"
              ? <>{tr("人間でいうと約")}<b>{extra.humanInput} {tr("歳")}</b>{tr("は、この動物では約")}<b>{effAge.toFixed(1)} {tr("歳")}</b></>
              : <>{tr("人間でいうと約")}<b>{Math.round(human)} {tr("歳")}</b><span className="ml-2 text-sm text-slate-500 dark:text-slate-400">{stage}</span></>}
          </div>
        ) : <p className="text-sm text-amber-300">{tr("年齢に正の数値を入力してください。")}</p>}
        <div className="flex items-center gap-2">
          <button className={BTN2} onClick={copy}>{tr("結果をコピー")}</button>
          {msg && <span className="text-xs text-emerald-300">{msg}</span>}
        </div>
      </Section>
      <Section title={tr("年齢早見表")}>
        <div className="overflow-x-auto">
          <table className="w-full text-center text-sm">
            <thead><tr className="text-xs text-slate-500 dark:text-slate-400"><th className="p-1">{tr("ペットの年齢")}</th>{[0.5, 1, 2, 3, 5, 7, 10, 12, 15].map((a) => <th key={a} className="p-1">{a}{tr("歳")}</th>)}</tr></thead>
            <tbody><tr><td className="p-1 text-xs text-slate-500 dark:text-slate-400">{tr("人間換算")}</td>{[0.5, 1, 2, 3, 5, 7, 10, 12, 15].map((a) => <td key={a} className="p-1">{Math.round(petHumanAge(kind, a, size))}</td>)}</tr></tbody>
          </table>
        </div>
      </Section>
      <Section title={tr("マイペット登録")}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("ペットの名前")}<input className={IN} value={petName} onChange={(e) => setPetName(e.target.value)} /></label>
          <label className={LBL}>{tr("誕生日")}<input className={IN} type="date" value={extra.birthday} onChange={(e) => setExtra((p) => ({ ...p, birthday: e.target.value }))} /></label>
          <button className={BTN} onClick={addPet}>{tr("登録")}</button>
          <span className="pb-2 text-xs text-slate-500 dark:text-slate-400">{tr("上の動物・大きさ・誕生日で登録します")}</span>
        </div>
        {extra.pets.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{tr("まだ登録がありません。")}</p>}
        <div className="flex flex-col gap-2">
          {extra.pets.map((pet) => {
            const ab = ageFromBirthday(pet.birthday);
            const ph = ab ? petHumanAge(pet.kind, ab.years, pet.size) : 0;
            return (
              <div key={pet.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/50 px-3 py-2 text-sm">
                <span className="font-medium">{pet.name}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">{kindLabel(pet.kind)}{pet.kind === "dog" ? `・${sizeLabel(pet.size)}` : ""}</span>
                {ab ? <span className="text-xs">{tr("{years}歳{months}か月", { years: ab.y, months: ab.m })}／{tr("人間でいうと約")}{Math.round(ph)} {tr("歳")}</span> : <span className="text-xs text-amber-300">{pet.birthday}</span>}
                <button className="ml-auto text-xs text-sky-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => { setForm((p) => ({ ...p, kind: pet.kind, size: pet.size })); setExtra((p) => ({ ...p, birthday: pet.birthday })); setTab("birthday"); }}>{tr("このペットで計算")}</button>
                <button className="text-xs text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setExtra((p) => ({ ...p, pets: p.pets.filter((x) => x.id !== pet.id) }))}>{tr("削除")}</button>
              </div>
            );
          })}
        </div>
      </Section>
      <p className="text-xs text-slate-500">{tr("※換算は一般的な目安です。個体差があります。")}</p>
    </div>
  );
}

/* ---------------- 和暦変換 ---------------- */
/* 元号名は翻訳せず原文（日本語）で保持し、表示時に翻訳する（モジュールスコープで翻訳を呼ばない） */
const ERAS: { name: string; start: string }[] = [
  { name: "令和", start: "2019-05-01" }, { name: "平成", start: "1989-01-08" },
  { name: "昭和", start: "1926-12-25" }, { name: "大正", start: "1912-07-30" }, { name: "明治", start: "1868-01-25" },
];
const EDO_ERAS: { name: string; year: number }[] = [
  { name: "慶応", year: 1865 }, { name: "元治", year: 1864 }, { name: "文久", year: 1861 }, { name: "万延", year: 1860 },
  { name: "安政", year: 1854 }, { name: "嘉永", year: 1848 }, { name: "弘化", year: 1844 }, { name: "天保", year: 1830 },
  { name: "文政", year: 1818 }, { name: "文化", year: 1804 }, { name: "享和", year: 1801 }, { name: "寛政", year: 1789 },
  { name: "天明", year: 1781 }, { name: "安永", year: 1772 }, { name: "明和", year: 1764 }, { name: "宝暦", year: 1751 },
  { name: "延享", year: 1744 }, { name: "寛保", year: 1741 }, { name: "元文", year: 1736 }, { name: "享保", year: 1716 },
  { name: "正徳", year: 1711 }, { name: "宝永", year: 1704 }, { name: "元禄", year: 1688 }, { name: "貞享", year: 1684 },
  { name: "天和", year: 1681 }, { name: "延宝", year: 1673 }, { name: "寛文", year: 1661 }, { name: "万治", year: 1658 },
  { name: "明暦", year: 1655 }, { name: "承応", year: 1652 }, { name: "慶安", year: 1648 }, { name: "正保", year: 1644 },
  { name: "寛永", year: 1624 }, { name: "元和", year: 1615 }, { name: "慶長", year: 1596 },
];
const ETO = ["申", "酉", "戌", "亥", "子", "丑", "寅", "卯", "辰", "巳", "午", "未"];
function eraEnd(idx: number): string | null {
  if (idx === 0) return null;
  return dkey(addDays(new Date(`${ERAS[idx - 1].start}T00:00:00`), -1));
}
function eraOfYear(year: number): { name: string; eraYear: number } | null {
  if (year >= 1868) {
    const probe = `${year}-07-01`;
    const era = ERAS.find((e) => probe >= e.start) ?? ERAS[ERAS.length - 1];
    return { name: era.name, eraYear: year - parseInt(era.start.slice(0, 4)) + 1 };
  }
  const edo = EDO_ERAS.find((e) => year >= e.year);
  return edo ? { name: edo.name, eraYear: year - edo.year + 1 } : null;
}
export function WarekiApp() {
  const [date, setDate] = useLocal("webos.wareki.v1", "1976-04-19");
  const [revEra, setRevEra] = useState("昭和");
  const [revYear, setRevYear] = useState("51");
  const [revMonth, setRevMonth] = useState("1");
  const [revDay, setRevDay] = useState("1");
  const [ageInput, setAgeInput] = useState("");
  const [batchText, setBatchText] = useState("");
  const [msg, setMsg] = useState("");
  const revInfo = useMemo(() => {
    const idx = ERAS.findIndex((e) => e.name === revEra);
    const y = parseInt(revYear);
    if (idx < 0 || !y || y < 1) return null;
    const startD = new Date(`${ERAS[idx].start}T00:00:00`);
    const first = new Date(startD); first.setFullYear(first.getFullYear() + y - 1);
    const last = new Date(first); last.setFullYear(last.getFullYear() + 1); last.setDate(last.getDate() - 1);
    const endStr = eraEnd(idx);
    const endD = endStr ? new Date(`${endStr}T00:00:00`) : null;
    const over = endD ? last > endD : false;
    const full = new Date(first); full.setMonth((parseInt(revMonth) || 1) - 1, parseInt(revDay) || 1);
    const fullValid = !endD || full <= endD;
    return { year: first.getFullYear(), range: `${dkey(first)} 〜 ${dkey(endD && last > endD ? endD : last)}`, over, full: dkey(full), fullValid, maxYear: endD ? endD.getFullYear() - startD.getFullYear() + 1 : null };
  }, [revEra, revYear, revMonth, revDay]);
  const r = useMemo(() => {
    const d = new Date(`${date}T00:00:00`);
    if (isNaN(d.getTime())) return null;
    const year = d.getFullYear();
    let eraName: string | null = null;
    let eraYear = 0;
    let approx = false;
    if (date >= ERAS[ERAS.length - 1].start) {
      const era = ERAS.find((e) => date >= e.start) ?? ERAS[ERAS.length - 1];
      eraName = era.name;
      eraYear = year - parseInt(era.start.slice(0, 4)) + 1;
    } else {
      const edo = eraOfYear(year);
      if (edo) { eraName = edo.name; eraYear = edo.eraYear; approx = true; }
    }
    return { eraName, eraYear, approx, eto: ETO[year % 12], year };
  }, [date]);
  const todayInfo = useMemo(() => {
    const t = new Date();
    const era = ERAS.find((e) => dkey(t) >= e.start) ?? ERAS[ERAS.length - 1];
    return { eraName: era.name, eraYear: t.getFullYear() - parseInt(era.start.slice(0, 4)) + 1, eto: ETO[t.getFullYear() % 12], date: dkey(t) };
  }, []);
  const ageResult = useMemo(() => {
    const a = parseInt(ageInput);
    if (!a || a < 0) return null;
    const birthYear = new Date().getFullYear() - a;
    const e = eraOfYear(birthYear);
    return e ? { birthYear, ...e } : null;
  }, [ageInput]);
  const batchResults = useMemo(() => batchText.split(/[\n,、\s]+/).map((s) => parseInt(s)).filter((y) => y >= 1500 && y <= 2200).map((y) => ({ y, e: eraOfYear(y) })), [batchText]);
  const copyBatch = async () => {
    if (batchResults.length === 0) return;
    const text = batchResults.map((b) => `${b.y}${tr("年")} → ${b.e ? fmtEra(b.e.name, b.e.eraYear) : "—"}`).join("\n");
    try { await navigator.clipboard.writeText(text); setMsg(tr("コピーしました")); } catch { setMsg(tr("コピーできませんでした")); }
    setTimeout(() => setMsg(""), 2000);
  };
  const fmtEra = (name: string, eraYear: number) => `${tr(name)}${eraYear === 1 ? tr("元") : eraYear}${tr("年")}`;
  const copy = async () => {
    if (!r || !r.eraName) return;
    const text = `${date} = ${fmtEra(r.eraName, r.eraYear)}（${tr("干支：")}${tr(r.eto)}${tr("年")}）`;
    try { await navigator.clipboard.writeText(text); setMsg(tr("コピーしました")); } catch { setMsg(tr("コピーできませんでした")); }
    setTimeout(() => setMsg(""), 2000);
  };
  return (
    <div className={ROOT}>
      <AppHeader title={tr("和暦・干支変換")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={tr("変換結果")} value={r?.eraName ? fmtEra(r.eraName, r.eraYear) : "—"} />
        <Stat label={tr("干支")} value={r ? `${tr(r.eto)}${tr("年")}` : "—"} />
        <Stat label={tr("今日の和暦")} value={fmtEra(todayInfo.eraName, todayInfo.eraYear)} />
        <Stat label={tr("今日の日付")} value={todayInfo.date} />
      </div>
      <Section title={tr("西暦から和暦へ")}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("西暦の日付")}<input className={IN} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <button className={BTN2} onClick={() => setDate(todayKey())}>{tr("今日にする")}</button>
          <button className={BTN2} onClick={copy}>{tr("結果をコピー")}</button>
          {msg && <span className="pb-2 text-xs text-emerald-300">{msg}</span>}
        </div>
        {!r && <p className="text-sm text-amber-300">{tr("日付を入力してください。")}</p>}
        {r && !r.eraName && <p className="text-sm text-amber-300">{tr("対応する元号が見つかりません（慶長より前は未対応です）。")}</p>}
        {r?.eraName && <div className="text-2xl">{fmtEra(r.eraName, r.eraYear)}<span className="ml-3 text-base text-slate-500 dark:text-slate-400">{tr("干支：")}{tr(r.eto)}{tr("年")}</span></div>}
        {r?.approx && <p className="text-xs text-amber-300">{tr("江戸時代の元号は年単位の目安で変換しています。")}</p>}
      </Section>
      <Section title={tr("和暦から西暦へ")}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("元号")}<select className={SEL} value={revEra} onChange={(e) => setRevEra(e.target.value)}>{ERAS.map((e) => <option key={e.name} value={e.name}>{tr(e.name)}</option>)}</select></label>
          <label className={LBL}>{tr("年（元年は1）")}<input className={`${IN} w-24`} type="number" value={revYear} onChange={(e) => setRevYear(e.target.value)} /></label>
          <label className={LBL}>{tr("月")}<input className={`${IN} w-20`} type="number" min={1} max={12} value={revMonth} onChange={(e) => setRevMonth(e.target.value)} /></label>
          <label className={LBL}>{tr("日")}<input className={`${IN} w-20`} type="number" min={1} max={31} value={revDay} onChange={(e) => setRevDay(e.target.value)} /></label>
          <span className="pb-2 text-lg">{tr("→ 西暦")}<b>{revInfo ? revInfo.year : "—"} {tr("年")}</b></span>
        </div>
        {revInfo && (
          <div className="flex flex-col gap-1 text-sm text-slate-600 dark:text-slate-300">
            <div>{tr("その年の期間：")}{revInfo.range}</div>
            <div>{tr("月日まで指定：")}{revInfo.fullValid ? revInfo.full : tr("その元号の期間外です")}</div>
            {revInfo.over && <p className="text-amber-300">{tr("その元号は{max}年までです。", { max: revInfo.maxYear ?? "" })}</p>}
          </div>
        )}
      </Section>
      <Section title={tr("年齢から生まれ年を調べる")}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("年齢（歳）")}<input className={`${IN} w-24`} type="number" min={0} value={ageInput} onChange={(e) => setAgeInput(e.target.value)} /></label>
          {ageResult && <span className="pb-2 text-sm">{tr("生まれ年：")}{ageResult.birthYear}{tr("年")}（{fmtEra(ageResult.name, ageResult.eraYear)}）{tr("※誕生日前は1年ずれます")}</span>}
        </div>
      </Section>
      <Section title={tr("西暦年の一括変換")}>
        <label className={LBL}>{tr("年を改行・カンマ区切りで入力")}<textarea className={`${IN} min-h-16`} value={batchText} onChange={(e) => setBatchText(e.target.value)} placeholder={"1976\n1989\n2019"} /></label>
        {batchResults.length > 0 && (
          <>
            <div className="flex flex-col gap-0.5 text-sm">
              {batchResults.map((b, i) => <div key={i}>{b.y}{tr("年")} → {b.e ? fmtEra(b.e.name, b.e.eraYear) : "—"}</div>)}
            </div>
            <div className="flex items-center gap-2">
              <button className={BTN2} onClick={copyBatch}>{tr("結果をコピー")}</button>
              {msg && <span className="text-xs text-emerald-300">{msg}</span>}
            </div>
          </>
        )}
      </Section>
      <Section title={tr("元号一覧（明治以降）")}>
        <div className="flex flex-col gap-0.5 text-sm text-slate-600 dark:text-slate-300">
          {ERAS.map((e, i) => {
            const end = eraEnd(i);
            const years = end ? parseInt(end.slice(0, 4)) - parseInt(e.start.slice(0, 4)) + 1 : new Date().getFullYear() - parseInt(e.start.slice(0, 4)) + 1;
            return <div key={e.name}>{tr(e.name)}：{e.start} 〜 {end ?? tr("現在")}（{tr("約{years}年", { years })}）</div>;
          })}
        </div>
      </Section>
    </div>
  );
}

/* ---------------- 料理の換算 ---------------- */
const ING: Record<string, { name: string; tbsp: number; cup: number }> = {
  water: { name: "水・牛乳", tbsp: 15, cup: 200 }, flour: { name: "小麦粉", tbsp: 9, cup: 110 }, sugar: { name: "砂糖（上白糖）", tbsp: 9, cup: 130 },
  salt: { name: "塩", tbsp: 18, cup: 240 }, soy: { name: "醤油", tbsp: 18, cup: 200 }, oil: { name: "油", tbsp: 12, cup: 180 }, starch: { name: "片栗粉", tbsp: 9, cup: 110 }, breadcrumb: { name: "パン粉", tbsp: 3, cup: 40 },
  butter: { name: "バター", tbsp: 12, cup: 180 }, mayo: { name: "マヨネーズ", tbsp: 12, cup: 180 }, miso: { name: "味噌", tbsp: 18, cup: 240 }, ketchup: { name: "ケチャップ", tbsp: 15, cup: 240 },
  honey: { name: "はちみつ", tbsp: 21, cup: 280 }, cocoa: { name: "ココアパウダー", tbsp: 6, cup: 80 }, rice: { name: "米（生）", tbsp: 12, cup: 150 },
  cream: { name: "生クリーム", tbsp: 15, cup: 200 }, sesame: { name: "ごま", tbsp: 9, cup: 110 },
};
const GAS_TABLE: [number, number][] = [[140, 1], [150, 2], [170, 3], [180, 4], [190, 5], [200, 6], [220, 7], [230, 8], [240, 9]];
export function CookingApp() {
  const [form, setForm] = useLocal("webos.cooking.v1", { ing: "flour", amount: "100", unit: "g" as "g" | "tbsp" | "cup" });
  const [cook2, setCook2] = useLocal("webos.cooking.v2", { base: 2, target: 2, cupType: "jp" as "jp" | "us", tempC: "180", volMl: "180", saved: [] as { id: number; text: string }[] });
  const [msg, setMsg] = useState("");
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  // 旧データ互換：保存値が材料名（日本語）の場合はIDへ寄せる
  const ingId = ING[form.ing] ? form.ing : (Object.keys(ING).find((k) => ING[k].name === form.ing) ?? "flour");
  const t = ING[ingId];
  const { amount, unit } = form;
  const cupFactor = cook2.cupType === "us" ? 1.2 : 1;
  const scale = cook2.base > 0 ? cook2.target / cook2.base : 1;
  const g = useMemo(() => {
    const a = parseFloat(amount) || 0;
    const raw = unit === "g" ? a : unit === "tbsp" ? a * t.tbsp : a * t.cup * cupFactor;
    return raw * scale;
  }, [amount, unit, t, cupFactor, scale]);
  const tempF = (parseFloat(cook2.tempC) || 0) * 9 / 5 + 32;
  const gasMark = GAS_TABLE.reduce((best, row) => Math.abs(row[0] - (parseFloat(cook2.tempC) || 0)) < Math.abs(best[0] - (parseFloat(cook2.tempC) || 0)) ? row : best, GAS_TABLE[0])[1];
  const vol = parseFloat(cook2.volMl) || 0;
  const resultText = `${tr(t.name)} ${g.toFixed(0)}g = ${tr("大さじ 約")}${(g / t.tbsp).toFixed(1)}${tr("杯")} / ${tr("カップ 約")}${(g / (t.cup * cupFactor)).toFixed(2)}${tr("杯")}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(resultText); setMsg(tr("コピーしました")); } catch { setMsg(tr("コピーできませんでした")); }
    setTimeout(() => setMsg(""), 2000);
  };
  return (
    <div className={ROOT}>
      <AppHeader title={tr("料理の換算（g ⇔ 大さじ・カップ）")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={tr("グラム")} value={`${g.toFixed(0)} g`} />
        <Stat label={tr("大さじ")} value={`${(g / t.tbsp).toFixed(1)} ${tr("杯")}`} />
        <Stat label={tr("小さじ")} value={`${(g / (t.tbsp / 3)).toFixed(1)} ${tr("杯")}`} />
        <Stat label={tr("カップ")} value={`${(g / (t.cup * cupFactor)).toFixed(2)} ${tr("杯")}`} />
      </div>
      <Section title={tr("材料の換算")}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("材料")}<select className={SEL} value={ingId} onChange={(e) => setForm((p) => ({ ...p, ing: e.target.value }))}>{Object.keys(ING).map((k) => <option key={k} value={k}>{tr(ING[k].name)}</option>)}</select></label>
          <label className={LBL}>{tr("量")}<input className={IN} type="number" value={amount} onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))} /></label>
          <label className={LBL}>{tr("単位")}<select className={SEL} value={unit} onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value as "g" | "tbsp" | "cup" }))}><option value="g">{tr("グラム")}</option><option value="tbsp">{tr("大さじ")}</option><option value="cup">{tr("カップ(200ml)")}</option></select></label>
          <label className={LBL}>{tr("カップの種類")}<select className={SEL} value={cook2.cupType} onChange={(e) => setCook2((p) => ({ ...p, cupType: e.target.value as "jp" | "us" }))}><option value="jp">{tr("日本 200ml")}</option><option value="us">{tr("アメリカ 240ml")}</option></select></label>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">{tr("よく使う量：")}</span>
          {[50, 100, 200, 500].map((v) => <button key={v} className={BTN2} onClick={() => setForm((p) => ({ ...p, amount: String(v), unit: "g" }))}>{v}g</button>)}
        </div>
        {!(parseFloat(amount) > 0) ? <p className="text-sm text-amber-300">{tr("量に正の数値を入力してください。")}</p> : (
          <div className="flex flex-col gap-1 text-sm">
            <div>{tr("体積の目安：約")} {(g * 200 / t.cup).toFixed(0)} ml</div>
            {scale !== 1 && <div className="text-emerald-300">{tr("{base}人分→{target}人分に換算中", { base: cook2.base, target: cook2.target })}</div>}
            <div className="text-slate-500 dark:text-slate-400">{tr("この材料の目安：大さじ1 = {tbsp}g／小さじ1 = {tsp}g／カップ1 = {cup}g", { tbsp: t.tbsp, tsp: (t.tbsp / 3).toFixed(0), cup: Math.round(t.cup * cupFactor) })}</div>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} onClick={copy}>{tr("結果をコピー")}</button>
          <button className={BTN2} onClick={() => setCook2((p) => ({ ...p, saved: [{ id: Date.now(), text: resultText }, ...p.saved] }))}>{tr("この換算をメモに保存")}</button>
          {msg && <span className="text-xs text-emerald-300">{msg}</span>}
        </div>
      </Section>
      <Section title={tr("人数分の倍量計算")}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("レシピの人数")}<input className={`${IN} w-24`} type="number" min={1} value={cook2.base} onChange={(e) => setCook2((p) => ({ ...p, base: parseInt(e.target.value) || 1 }))} /></label>
          <label className={LBL}>{tr("作る人数")}<input className={`${IN} w-24`} type="number" min={1} value={cook2.target} onChange={(e) => setCook2((p) => ({ ...p, target: parseInt(e.target.value) || 1 }))} /></label>
          <span className="pb-2 text-sm">{tr("倍率")} ×{scale.toFixed(2)}</span>
        </div>
      </Section>
      <div className="grid gap-3 sm:grid-cols-2">
        <Section title={tr("オーブン温度の換算")}>
          <label className={LBL}>{tr("摂氏（℃）")}<input className={IN} type="number" value={cook2.tempC} onChange={(e) => setCook2((p) => ({ ...p, tempC: e.target.value }))} /></label>
          <div className="text-sm">{tr("華氏（℉）：")}<b>{tempF.toFixed(0)} ℉</b></div>
          <div className="text-sm">{tr("ガス目盛り：")}<b>{gasMark}</b></div>
          <label className={LBL}>{tr("華氏から逆算（℉）")}<input className={IN} type="number" placeholder="356" onChange={(e) => { const f = parseFloat(e.target.value); if (f) setCook2((p) => ({ ...p, tempC: String(Math.round((f - 32) * 5 / 9)) })); }} /></label>
        </Section>
        <Section title={tr("液量の換算")}>
          <label className={LBL}>{tr("ミリリットル（ml）")}<input className={IN} type="number" value={cook2.volMl} onChange={(e) => setCook2((p) => ({ ...p, volMl: e.target.value }))} /></label>
          <div className="flex flex-col gap-0.5 text-sm">
            <div>cc：{vol.toFixed(0)} cc（{tr("mlと同じ")}）</div>
            <div>{tr("合：約")} {(vol / 180).toFixed(2)} {tr("合")}</div>
            <div>{tr("リットル：")} {(vol / 1000).toFixed(3)} L</div>
            <div>{tr("大さじ：約")} {(vol / 15).toFixed(1)} {tr("杯")}</div>
            <div>{tr("カップ(200ml)：約")} {(vol / 200).toFixed(2)} {tr("杯")}</div>
          </div>
        </Section>
      </div>
      <Section title={tr("保存した換算メモ")}>
        {cook2.saved.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{tr("まだ保存がありません。")}</p>}
        <div className="flex flex-col gap-1">
          {cook2.saved.map((s) => (
            <div key={s.id} className="flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/50 px-2 py-1.5 text-sm">
              <span className="flex-1">{s.text}</span>
              {copiedId === s.id && <span className="text-xs text-emerald-300">{tr("コピーしました")}</span>}
              <button className="text-xs text-sky-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={async () => { try { await navigator.clipboard.writeText(s.text); setCopiedId(s.id); } catch { setCopiedId(null); } setTimeout(() => setCopiedId((v) => v === s.id ? null : v), 2000); }}>{tr("結果をコピー")}</button>
              <button className="text-xs text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setCook2((p) => ({ ...p, saved: p.saved.filter((x) => x.id !== s.id) }))}>{tr("削除")}</button>
            </div>
          ))}
        </div>
      </Section>
      <Section title={tr("材料別の換算表")}>
        <button className={BTN2} onClick={() => setShowAll((v) => !v)}>{showAll ? tr("閉じる") : tr("すべての材料の表を開く")}</button>
        {showAll && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500 dark:text-slate-400"><th className="p-1">{tr("材料")}</th><th className="p-1">{tr("大さじ1")}</th><th className="p-1">{tr("小さじ1")}</th><th className="p-1">{tr("カップ1")}</th></tr></thead>
              <tbody>{Object.keys(ING).map((k) => <tr key={k} className="border-t border-slate-700"><td className="p-1">{tr(ING[k].name)}</td><td className="p-1">{ING[k].tbsp}g</td><td className="p-1">{(ING[k].tbsp / 3).toFixed(0)}g</td><td className="p-1">{ING[k].cup}g</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}

/* ---------------- サイズ換算 ---------------- */
type ShoeCat = "men" | "women" | "kids";
const SHOES: Record<ShoeCat, [number, number, number, number][]> = {
  men: [
    [22, 4, 3.5, 36], [23, 5, 4.5, 37], [24, 6, 5.5, 38.5], [25, 7, 6.5, 40], [26, 8, 7.5, 41.5],
    [27, 9, 8.5, 42.5], [28, 10, 9.5, 44], [29, 11, 10.5, 45.5], [30, 12, 11.5, 47],
  ],
  women: [
    [21.5, 5, 2.5, 35], [22, 5.5, 3, 36], [22.5, 6, 3.5, 36.5], [23, 6.5, 4, 37.5], [23.5, 7, 4.5, 38],
    [24, 7.5, 5, 38.5], [24.5, 8, 5.5, 39.5], [25, 8.5, 6, 40], [25.5, 9, 6.5, 41],
  ],
  kids: [
    [14, 8, 7, 24], [15, 9, 8, 25.5], [16, 10.5, 9.5, 27], [17, 12, 11, 28.5], [18, 13, 12, 30],
    [19, 1, 13, 31.5], [20, 2, 1, 33], [21, 3, 2, 34.5], [22, 4, 3, 35.5],
  ],
};
function interp(table: [number, number, number, number][], jp: number): [number, number, number] {
  if (jp <= table[0][0]) return [table[0][1], table[0][2], table[0][3]];
  for (let i = 1; i < table.length; i++) {
    if (jp <= table[i][0]) {
      const [x0, ...a] = table[i - 1];
      const [x1, ...b] = table[i];
      const f = (jp - x0) / (x1 - x0);
      return [0, 1, 2].map((j) => Math.round((a[j] + (b[j] - a[j]) * f) * 10) / 10) as [number, number, number];
    }
  }
  const last = table[table.length - 1];
  return [last[1], last[2], last[3]];
}
interface ShoeMember { id: number; name: string; cat: ShoeCat; jp: number; memo: string }
interface ShoeHist { id: number; date: string; cat: ShoeCat; jp: number; text: string }
export function ShoeSizeApp() {
  const [cfg, setCfg] = useLocal("webos.shoesize.v1", { cat: "men" as ShoeCat, jp: 27, foot: "", width: "" });
  const [store, setStore] = useLocal("webos.shoesize.v2", { history: [] as ShoeHist[], members: [] as ShoeMember[] });
  const [revRegion, setRevRegion] = useState<"us" | "uk" | "eu">("us");
  const [revVal, setRevVal] = useState("");
  const [memberName, setMemberName] = useState("");
  const [memberMemo, setMemberMemo] = useState("");
  const [msg, setMsg] = useState("");
  const { cat, jp } = cfg;
  const table = SHOES[cat];
  const [us, uk, eu] = interp(table, jp);
  const outOfTable = jp < table[0][0] || jp > table[table.length - 1][0];
  const catLabel = (c: ShoeCat) => c === "men" ? tr("男性") : c === "women" ? tr("女性") : tr("子ども");
  const foot = parseFloat(cfg.foot) || 0;
  const recommended = foot > 0 ? Math.round((foot + 0.7) * 2) / 2 : null;
  const widthGuide = useMemo(() => {
    const w = parseFloat(cfg.width) || 0;
    if (!foot || !w) return null;
    const ratio = w / foot;
    return ratio < 0.37 ? tr("A〜B（細め）") : ratio < 0.40 ? tr("C〜D（やや細め〜普通）") : ratio < 0.43 ? tr("E（普通〜やや広め）") : ratio < 0.46 ? tr("2E〜3E（広め）") : tr("4E以上（かなり広め）");
  }, [cfg.width, foot]);
  const revJp = useMemo(() => {
    const v = parseFloat(revVal);
    if (!v) return null;
    const col = revRegion === "us" ? 1 : revRegion === "uk" ? 2 : 3;
    const sorted = [...table].sort((a, b) => a[col] - b[col]);
    for (let i = 1; i < sorted.length; i++) {
      if (v <= sorted[i][col]) {
        const f = (v - sorted[i - 1][col]) / (sorted[i][col] - sorted[i - 1][col] || 1);
        return Math.round((sorted[i - 1][0] + (sorted[i][0] - sorted[i - 1][0]) * f) * 10) / 10;
      }
    }
    return sorted[sorted.length - 1][0];
  }, [revVal, revRegion, table]);
  const summary = tr("日本 {jp}cm / US {us} / UK {uk} / EU {eu}", { jp, us, uk, eu });
  const copy = async () => {
    try { await navigator.clipboard.writeText(summary); setMsg(tr("コピーしました")); } catch { setMsg(tr("コピーできませんでした")); }
    setTimeout(() => setMsg(""), 2000);
  };
  return (
    <div className={ROOT}>
      <AppHeader title={tr("サイズ換算（靴）")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={tr("日本")} value={`${jp} cm`} />
        <Stat label="US" value={`${us}`} />
        <Stat label="UK" value={`${uk}`} />
        <Stat label="EU" value={`${eu}`} />
      </div>
      <Section title={tr("対象とサイズ")}>
        <div className="flex flex-wrap gap-2">
          {(["men", "women", "kids"] as ShoeCat[]).map((c) => (
            <button key={c} className={cat === c ? BTN : BTN2} onClick={() => setCfg((p) => ({ ...p, cat: c, jp: c === "kids" ? 18 : c === "women" ? 24 : 27 }))}>{catLabel(c)}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className={LBL}>{tr("日本サイズ（cm）:")}{jp}<input type="range" min={table[0][0] - 1} max={table[table.length - 1][0] + 1} step={0.5} value={jp} onChange={(e) => setCfg((p) => ({ ...p, jp: parseFloat(e.target.value) }))} className="w-56" /></label>
          <label className={LBL}>{tr("直接入力（cm）")}<input className={`${IN} w-24`} type="number" step={0.5} value={jp} onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) setCfg((p) => ({ ...p, jp: v })); }} /></label>
        </div>
        {outOfTable && <p className="text-xs text-amber-300">{tr("換算表の範囲外のため、最も近いサイズを表示しています。")}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button className={BTN2} onClick={copy}>{tr("結果をコピー")}</button>
          <button className={BTN2} onClick={() => setStore((p) => ({ ...p, history: [{ id: Date.now(), date: todayKey(), cat, jp, text: summary }, ...p.history] }))}>{tr("履歴に保存")}</button>
          {msg && <span className="text-xs text-emerald-300">{msg}</span>}
        </div>
      </Section>
      <div className="grid gap-3 sm:grid-cols-2">
        <Section title={tr("足長から逆引き")}>
          <label className={LBL}>{tr("足長（cm）")}<input className={IN} type="number" step={0.1} value={cfg.foot} onChange={(e) => setCfg((p) => ({ ...p, foot: e.target.value }))} /></label>
          {foot > 0 && (
            <div className="flex flex-col gap-1 text-sm">
              <div>{tr("足長：")}{foot} cm（{(foot / 2.54).toFixed(1)} inch）</div>
              <div>{tr("おすすめサイズの目安：")}<b>{recommended} cm</b></div>
              <button className={BTN2} onClick={() => recommended && setCfg((p) => ({ ...p, jp: recommended }))}>{tr("このサイズで表示")}</button>
            </div>
          )}
          <label className={LBL}>{tr("足幅（cm）")}<input className={IN} type="number" step={0.1} value={cfg.width} onChange={(e) => setCfg((p) => ({ ...p, width: e.target.value }))} /></label>
          {widthGuide && <div className="text-sm">{tr("ワイズ（幅）の目安：")}<b>{widthGuide}</b></div>}
        </Section>
        <Section title={tr("海外サイズから逆引き")}>
          <div className="flex flex-wrap items-end gap-2">
            <label className={LBL}>{tr("地域")}<select className={SEL} value={revRegion} onChange={(e) => setRevRegion(e.target.value as "us" | "uk" | "eu")}><option value="us">US</option><option value="uk">UK</option><option value="eu">EU</option></select></label>
            <label className={LBL}>{tr("サイズ")}<input className={`${IN} w-24`} type="number" step={0.5} value={revVal} onChange={(e) => setRevVal(e.target.value)} /></label>
            {revJp !== null && <span className="pb-2 text-sm">{tr("→ 日本 約")}<b>{revJp} cm</b></span>}
          </div>
          {revJp !== null && <button className={BTN2} onClick={() => setCfg((p) => ({ ...p, jp: revJp }))}>{tr("このサイズで表示")}</button>}
        </Section>
      </div>
      <Section title={tr("早見表")}>
        <div className="overflow-x-auto">
          <table className="w-full text-center text-sm">
            <thead><tr className="text-xs text-slate-500 dark:text-slate-400"><th className="p-1">{tr("日本 (cm)")}</th><th className="p-1">US</th><th className="p-1">UK</th><th className="p-1">EU</th></tr></thead>
            <tbody>{table.map((row) => <tr key={row[0]} className={`border-t border-slate-700 ${row[0] === jp ? "bg-sky-900/40 font-bold" : ""}`}><td className="p-1">{row[0]}</td><td className="p-1">{row[1]}</td><td className="p-1">{row[2]}</td><td className="p-1">{row[3]}</td></tr>)}</tbody>
          </table>
        </div>
      </Section>
      <Section title={tr("家族分の登録")}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("名前")}<input className={IN} value={memberName} onChange={(e) => setMemberName(e.target.value)} /></label>
          <label className={LBL}>{tr("サイズ感メモ")}<input className={IN} value={memberMemo} onChange={(e) => setMemberMemo(e.target.value)} placeholder={tr("例：少し大きめが好き")} /></label>
          <button className={BTN} onClick={() => { if (memberName.trim()) { setStore((p) => ({ ...p, members: [...p.members, { id: Date.now(), name: memberName.trim(), cat, jp, memo: memberMemo.trim() }] })); setMemberName(""); setMemberMemo(""); } }}>{tr("現在のサイズで登録")}</button>
        </div>
        <div className="flex flex-col gap-1">
          {store.members.map((m) => {
            const [mus, muk, meu] = interp(SHOES[m.cat], m.jp);
            return (
              <div key={m.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/50 px-2 py-1.5 text-sm">
                <span className="font-medium">{m.name}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">{catLabel(m.cat)}</span>
                <span>{m.jp} cm / US {mus} / UK {muk} / EU {meu}</span>
                {m.memo && <span className="text-xs text-slate-500 dark:text-slate-400">{m.memo}</span>}
                <button className="ml-auto text-xs text-sky-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setCfg((p) => ({ ...p, cat: m.cat, jp: m.jp }))}>{tr("このサイズで表示")}</button>
                <button className="text-xs text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setStore((p) => ({ ...p, members: p.members.filter((x) => x.id !== m.id) }))}>{tr("削除")}</button>
              </div>
            );
          })}
          {store.members.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{tr("まだ登録がありません。")}</p>}
        </div>
      </Section>
      {store.history.length > 0 && (
        <Section title={tr("変換履歴")}>
          <div className="flex flex-col gap-1">
            {store.history.slice(0, 10).map((h) => (
              <div key={h.id} className="flex items-center gap-2 text-sm">
                <span className="text-xs text-slate-500">{h.date}</span>
                <span className="flex-1">{h.text}</span>
                <button className="text-xs text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setStore((p) => ({ ...p, history: p.history.filter((x) => x.id !== h.id) }))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
          <button className={BTN2} onClick={() => setStore((p) => ({ ...p, history: [] }))}>{tr("履歴をすべて削除")}</button>
        </Section>
      )}
      <p className="text-xs text-slate-500">{tr("※一般的な換算表の目安です。メーカーにより異なります。")}</p>
    </div>
  );
}

/* ---------------- 燃費 ---------------- */
interface FuelRecord { id: number; date: string; vehicle: string; km: number; liters: number; price: number; full: boolean }
export function FuelApp() {
  const phone = usePhoneLayout();
  const [km, setKm] = useState("300");
  const [liter, setLiter] = useState("20");
  const [price, setPrice] = useState("170");
  const [msg, setMsg] = useState("");
  const [records, setRecords] = useLocal<FuelRecord[]>("webos.fuel.records", []);
  const [vehicles, setVehicles] = useLocal<string[]>("webos.fuel.vehicles", ["マイカー"]);
  const [recForm, setRecForm] = useState({ date: todayKey(), vehicle: "", km: "", liters: "", price: "170", full: true });
  const [filterVehicle, setFilterVehicle] = useState("all");
  const [newVehicle, setNewVehicle] = useState("");
  const K = parseFloat(km) || 0, L = parseFloat(liter) || 0, P = parseFloat(price) || 0;
  const empty = km.trim() === "" || liter.trim() === "" || price.trim() === "";
  const summary = L > 0 ? tr("燃費 {economy} km/L・燃料代 ¥{cost}・1kmあたり約 {perKm} 円", { economy: (K / L).toFixed(1), cost: (L * P).toLocaleString(), perKm: K > 0 ? ((L * P) / K).toFixed(1) : "—" }) : "";
  const copy = async () => {
    try { await navigator.clipboard.writeText(summary); setMsg(tr("結果をコピーしました")); } catch { setMsg(tr("コピーできませんでした")); }
    setTimeout(() => setMsg(""), 2000);
  };
  const sorted = useMemo(() => [...records].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id), [records]);
  const view = filterVehicle === "all" ? sorted : sorted.filter((r) => r.vehicle === filterVehicle);
  const fullTankMap = useMemo(() => {
    const map = new Map<number, number>();
    const byVehicle = new Map<string, FuelRecord[]>();
    sorted.forEach((r) => { const arr = byVehicle.get(r.vehicle) ?? []; arr.push(r); byVehicle.set(r.vehicle, arr); });
    byVehicle.forEach((arr) => {
      let lastFullIdx = -1;
      arr.forEach((r, i) => {
        if (r.full) {
          if (lastFullIdx >= 0) {
            const seg = arr.slice(lastFullIdx + 1, i + 1);
            const sk = seg.reduce((s, x) => s + x.km, 0);
            const sl = seg.reduce((s, x) => s + x.liters, 0);
            if (sl > 0) map.set(r.id, sk / sl);
          }
          lastFullIdx = i;
        }
      });
    });
    return map;
  }, [sorted]);
  const totals = useMemo(() => {
    const tkm = view.reduce((s, r) => s + r.km, 0);
    const tl = view.reduce((s, r) => s + r.liters, 0);
    const cost = view.reduce((s, r) => s + r.liters * r.price, 0);
    const prices = view.map((r) => r.price);
    const economies = view.filter((r) => r.liters > 0).map((r) => r.km / r.liters);
    return {
      tkm, tl, cost,
      economy: tl > 0 ? tkm / tl : 0,
      perKm: tkm > 0 ? cost / tkm : 0,
      avgPrice: prices.length ? prices.reduce((s, v) => s + v, 0) / prices.length : 0,
      minPrice: prices.length ? Math.min(...prices) : 0,
      maxPrice: prices.length ? Math.max(...prices) : 0,
      latestPrice: view.length ? view[view.length - 1].price : 0,
      best: economies.length ? Math.max(...economies) : 0,
      worst: economies.length ? Math.min(...economies) : 0,
    };
  }, [view]);
  const monthly = useMemo(() => {
    const m = new Map<string, { cost: number; km: number; liters: number }>();
    view.forEach((r) => {
      const key = r.date.slice(0, 7);
      const cur = m.get(key) ?? { cost: 0, km: 0, liters: 0 };
      cur.cost += r.liters * r.price; cur.km += r.km; cur.liters += r.liters;
      m.set(key, cur);
    });
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [view]);
  const thisMonthCost = monthly.find(([k]) => k === todayKey().slice(0, 7))?.[1].cost ?? 0;
  const addRecord = () => {
    const rkm = parseFloat(recForm.km) || 0, rl = parseFloat(recForm.liters) || 0, rp = parseFloat(recForm.price) || 0;
    if (!recForm.date || rkm <= 0 || rl <= 0 || rp <= 0) return;
    const vehicle = recForm.vehicle || vehicles[0] || "マイカー";
    setRecords((p) => [...p, { id: Date.now(), date: recForm.date, vehicle, km: rkm, liters: rl, price: rp, full: recForm.full }]);
    setRecForm((p) => ({ ...p, km: "", liters: "" }));
  };
  const exportCsv = () => {
    const rows = [["日付", "車両", "距離km", "給油量L", "単価", "金額", "満タン"].join(",")];
    view.forEach((r) => rows.push([r.date, escCsv(r.vehicle), r.km, r.liters, r.price, Math.round(r.liters * r.price), r.full ? "1" : "0"].join(",")));
    downloadCsv("fuel.csv", rows.join("\n"));
  };
  return (
    <div className={ROOT}>
      <AppHeader title={tr("燃費・燃料代計算")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={tr("累積燃費")} value={totals.economy ? `${totals.economy.toFixed(1)} km/L` : "—"} />
        <Stat label={tr("総燃料代")} value={`¥${Math.round(totals.cost).toLocaleString()}`} />
        <Stat label={tr("今月の燃料代")} value={`¥${Math.round(thisMonthCost).toLocaleString()}`} />
        <Stat label={tr("1kmあたり")} value={totals.perKm ? `${totals.perKm.toFixed(1)} ${tr("円")}` : "—"} />
      </div>
      <Section title={tr("その場で計算")}>
        <div className={phone ? "grid max-w-md grid-cols-1 gap-2" : "grid max-w-md grid-cols-3 gap-2"}>
          <label className={LBL}>{tr("走行距離（km）")}<input className={IN} type="number" value={km} onChange={(e) => setKm(e.target.value)} /></label>
          <label className={LBL}>{tr("給油量（L）")}<input className={IN} type="number" value={liter} onChange={(e) => setLiter(e.target.value)} /></label>
          <label className={LBL}>{tr("単価（円/L）")}<input className={IN} type="number" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">{tr("単価の目安:")}</span>
          {[[tr("レギュラー 170円"), "170"], [tr("ハイオク 181円"), "181"], [tr("軽油 150円"), "150"]].map(([label, v]) => (
            <button key={v} className={BTN2} onClick={() => setPrice(v)}>{label}</button>
          ))}
          <span className="text-slate-500">{tr("※目安です。実際の価格はガソリンスタンドで確認してください")}</span>
        </div>
        {empty ? <p className="text-sm text-amber-300">{tr("すべての数値を入力してください。")}</p> : (K < 0 || L < 0 || P < 0) ? <p className="text-sm text-amber-300">{tr("マイナスの値では計算できません。")}</p> : (
          <div className="flex flex-col gap-1 text-sm">
            <div>{tr("燃費：")}<b className="text-lg">{L > 0 ? (K / L).toFixed(1) : "—"} km/L</b></div>
            <div>{tr("燃料代：¥")}{(L * P).toLocaleString()}{tr("／1kmあたり約")}{K > 0 ? ((L * P) / K).toFixed(1) : "—"} {tr("円")}</div>
          </div>
        )}
        <div className="flex items-center gap-2">
          <button className={BTN2} disabled={empty || !summary} onClick={copy}>{tr("結果をコピー")}</button>
          {msg && <span className="text-xs text-emerald-300">{msg}</span>}
        </div>
      </Section>
      <Section title={tr("給油記録を追加")}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("日付")}<input className={IN} type="date" value={recForm.date} onChange={(e) => setRecForm((p) => ({ ...p, date: e.target.value }))} /></label>
          <label className={LBL}>{tr("車両")}<select className={SEL} value={recForm.vehicle || vehicles[0] || ""} onChange={(e) => setRecForm((p) => ({ ...p, vehicle: e.target.value }))}>{vehicles.map((v) => <option key={v} value={v}>{v}</option>)}</select></label>
          <label className={LBL}>{tr("前回給油からの距離（km）")}<input className={`${IN} w-28`} type="number" value={recForm.km} onChange={(e) => setRecForm((p) => ({ ...p, km: e.target.value }))} /></label>
          <label className={LBL}>{tr("給油量（L）")}<input className={`${IN} w-24`} type="number" value={recForm.liters} onChange={(e) => setRecForm((p) => ({ ...p, liters: e.target.value }))} /></label>
          <label className={LBL}>{tr("単価（円/L）")}<input className={`${IN} w-24`} type="number" value={recForm.price} onChange={(e) => setRecForm((p) => ({ ...p, price: e.target.value }))} /></label>
          <label className="flex items-center gap-1 pb-2 text-sm"><Switch checked={recForm.full} onChange={(v) => setRecForm((p) => ({ ...p, full: v }))} label={tr("満タンにした")} />{tr("満タンにした")}</label>
          <button className={BTN} onClick={addRecord}>{tr("記録")}</button>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("車両を追加")}<input className={IN} value={newVehicle} onChange={(e) => setNewVehicle(e.target.value)} placeholder={tr("例：軽自動車")} /></label>
          <button className={BTN2} onClick={() => { if (newVehicle.trim() && !vehicles.includes(newVehicle.trim())) { setVehicles((p) => [...p, newVehicle.trim()]); setNewVehicle(""); } }}>{tr("追加")}</button>
          <label className={LBL}>{tr("表示する車両")}<select className={SEL} value={filterVehicle} onChange={(e) => setFilterVehicle(e.target.value)}><option value="all">{tr("すべての車両")}</option>{vehicles.map((v) => <option key={v} value={v}>{v}</option>)}</select></label>
          <button className={BTN2} onClick={exportCsv}>{tr("CSV書き出し")}</button>
        </div>
      </Section>
      {view.length > 0 && (
        <Section title={tr("記録の集計")}>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-300">
            <span>{tr("総走行距離：")}{totals.tkm.toLocaleString()} km</span>
            <span>{tr("総給油量：")}{totals.tl.toFixed(1)} L</span>
            <span>{tr("単価の平均：")}{totals.avgPrice.toFixed(0)} {tr("円")}</span>
            <span>{tr("単価の範囲：")}{totals.minPrice}〜{totals.maxPrice} {tr("円")}</span>
            <span>{tr("最新の単価：")}{totals.latestPrice} {tr("円")}</span>
            <span>{tr("ベスト燃費：")}{totals.best ? `${totals.best.toFixed(1)} km/L` : "—"}</span>
            <span>{tr("ワースト燃費：")}{totals.worst ? `${totals.worst.toFixed(1)} km/L` : "—"}</span>
          </div>
          <div className="flex flex-col gap-1">
            {monthly.map(([m, v]) => (
              <div key={m} className="flex flex-wrap gap-3 rounded-lg bg-slate-100 dark:bg-slate-900/50 px-2 py-1.5 text-sm">
                <span className="font-medium">{m}</span>
                <span>{tr("燃料代")} ¥{Math.round(v.cost).toLocaleString()}</span>
                <span>{v.km.toLocaleString()} km</span>
                <span>{v.liters.toFixed(1)} L</span>
              </div>
            ))}
          </div>
        </Section>
      )}
      <Section title={tr("給油記録の一覧")}>
        {view.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{tr("まだ記録がありません。給油のたびに記録すると燃費の推移が分かります。")}</p>}
        <div className="flex flex-col gap-1">
          {[...view].reverse().map((r) => {
            const ft = fullTankMap.get(r.id);
            return (
              <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/50 px-2 py-1.5 text-sm">
                <span className="text-xs text-slate-500">{r.date}</span>
                <span className="text-xs">{r.vehicle}</span>
                <span>{r.km.toLocaleString()} km</span>
                <span>{r.liters} L</span>
                <span>{r.price} {tr("円")}/L</span>
                <span>¥{Math.round(r.liters * r.price).toLocaleString()}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">{tr("区間燃費")} {r.liters > 0 ? (r.km / r.liters).toFixed(1) : "—"} km/L</span>
                {r.full && <span className="rounded bg-slate-700 px-1.5 py-0.5 text-xs">{tr("満タン")}</span>}
                {ft && <span className="text-xs text-emerald-300">{tr("満タン法")} {ft.toFixed(1)} km/L</span>}
                <button className="ml-auto text-xs text-sky-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setRecords((p) => [...p, { ...r, id: Date.now() }])}>{tr("複製")}</button>
                <button className="text-xs text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setRecords((p) => p.filter((x) => x.id !== r.id))}>{tr("削除")}</button>
              </div>
            );
          })}
        </div>
      </Section>
    </div>
  );
}
