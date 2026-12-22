import { useEffect, useMemo, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";

import { t as tr } from "../lib/i18n";
import { HIGHLIGHT_TODO_EVENT, takePendingTodo } from "../lib/contentIntent";
import "./i18n/TodoApp";
/** Task list: add / check / delete / filter, persisted in localStorage.
 *  Storage key and base shape ({id,text,done,createdAt,due}) are unchanged;
 *  newer fields (priority / category / repeat / note / completedAt) are
 *  optional so existing saved data keeps loading as-is. Deleted tasks go
 *  to a separate trash key and can be restored. */

type Priority = "high" | "normal" | "low";
type Repeat = "none" | "daily" | "weekly";
type SortMode = "created" | "due" | "priority";

interface Todo {
  id: number;
  text: string;
  done: boolean;
  createdAt: string;
  due?: string;
  priority?: Priority;
  category?: string;
  repeat?: Repeat;
  note?: string;
  completedAt?: string;
}

const STORAGE_KEY = "webos.todo.items";
const TRASH_KEY = "webos.todo.trash.v1";
type Filter = "all" | "active" | "done";

let idSeq = 0;
function nextId(): number {
  // Date.now() alone collides when tasks are added within the same ms.
  idSeq += 1;
  return Date.now() * 1000 + (idSeq % 1000);
}

function loadTrash(): Todo[] {
  try {
    const raw = localStorage.getItem(TRASH_KEY);
    if (raw) {
      const arr = JSON.parse(raw) as Todo[];
      if (Array.isArray(arr)) return arr;
    }
  } catch { /* ignore */ }
  return [];
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString("sv-SE");
}

function priorityRank(p?: Priority): number {
  return p === "high" ? 0 : p === "low" ? 2 : 1;
}

function priorityLabel(p?: Priority): string {
  return p === "high" ? tr("優先度：高") : p === "low" ? tr("優先度：低") : tr("優先度：中");
}

function downloadText(filename: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function TodoApp() {
  const [todos, setTodos] = useState<Todo[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as Todo[];
    } catch { /* ignore */ }
    return [];
  });
  const [trash, setTrash] = useState<Todo[]>(() => loadTrash());
  const [draft, setDraft] = useState("");
  const [due, setDue] = useState("");
  const [priority, setPriority] = useState<Priority>("normal");
  const [category, setCategory] = useState("");
  const [repeat, setRepeat] = useState<Repeat>("none");
  const [note, setNote] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<SortMode>("created");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const [showTrash, setShowTrash] = useState(false);
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const [showDoneHistory, setShowDoneHistory] = useState(false);
  const [copied, setCopied] = useState(false);
  const todayStr = new Date().toLocaleDateString("sv-SE");
  const tomorrowStr = addDays(todayStr, 1);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
    } catch { /* ignore */ }
  }, [todos]);

  useEffect(() => {
    try {
      localStorage.setItem(TRASH_KEY, JSON.stringify(trash));
    } catch { /* ignore */ }
  }, [trash]);

  // Wave 10 A1: Spotlight content search deep-link — clear the
  // filters, highlight the row and scroll it into view.
  useEffect(() => {
    let timer = 0;
    const apply = (id: number | null) => {
      if (id === null) return;
      setFilter("all");
      setSearch("");
      setCategoryFilter("");
      setShowTrash(false);
      setHighlightId(id);
      timer = window.setTimeout(() => {
        document.getElementById(`todo-row-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      }, 80);
      window.setTimeout(() => setHighlightId(null), 4000);
    };
    apply(takePendingTodo());
    const onEvt = (e: Event) => apply((e as CustomEvent<number>).detail);
    window.addEventListener(HIGHLIGHT_TODO_EVENT, onEvt);
    return () => {
      window.removeEventListener(HIGHLIGHT_TODO_EVENT, onEvt);
      window.clearTimeout(timer);
    };
  }, []);

  const categories = useMemo(
    () => Array.from(new Set(todos.map((x) => x.category).filter((c): c is string => !!c))),
    [todos],
  );

  const add = () => {
    const text = draft.trim();
    if (!text) return;
    setTodos((ts) => [
      {
        id: nextId(),
        text,
        done: false,
        createdAt: new Date().toLocaleDateString(),
        due: due || undefined,
        priority,
        category: category.trim() || undefined,
        repeat: repeat === "none" ? undefined : repeat,
        note: note.trim() || undefined,
      },
      ...ts,
    ]);
    setDraft("");
    setDue("");
    setNote("");
    setRepeat("none");
    setPriority("normal");
  };

  const toggle = (item: Todo) => {
    setTodos((ts) => {
      const next = ts.map((x) =>
        x.id === item.id
          ? { ...x, done: !x.done, completedAt: !x.done ? new Date().toLocaleDateString("sv-SE") : undefined }
          : x,
      );
      // Repeating task: completing it schedules the next occurrence.
      if (!item.done && item.repeat && item.repeat !== "none") {
        const base = item.due && item.due >= todayStr ? item.due : todayStr;
        const nextDue = addDays(base, item.repeat === "daily" ? 1 : 7);
        next.unshift({
          ...item,
          id: nextId(),
          done: false,
          due: nextDue,
          completedAt: undefined,
          createdAt: new Date().toLocaleDateString(),
        });
      }
      return next;
    });
  };

  const remove = (item: Todo) => {
    setTodos((ts) => ts.filter((x) => x.id !== item.id));
    setTrash((tb) => [item, ...tb].slice(0, 50));
  };

  const restore = (item: Todo) => {
    setTrash((tb) => tb.filter((x) => x.id !== item.id));
    setTodos((ts) => [item, ...ts]);
  };

  // Duplicate a task (e.g. a recurring chore without the repeat setting):
  // copies due / priority / category / repeat / note, but starts undone
  // with a fresh id and no completion date.
  const duplicate = (item: Todo) => {
    setTodos((ts) => {
      const idx = ts.findIndex((x) => x.id === item.id);
      const copy: Todo = {
        ...item,
        id: nextId(),
        done: false,
        completedAt: undefined,
        createdAt: new Date().toLocaleDateString(),
      };
      if (idx === -1) return [copy, ...ts];
      const next = [...ts];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = todos.filter((x) => {
      if (filter === "active" && x.done) return false;
      if (filter === "done" && !x.done) return false;
      if (categoryFilter && x.category !== categoryFilter) return false;
      if (q && !x.text.toLowerCase().includes(q) && !(x.note ?? "").toLowerCase().includes(q) && !(x.category ?? "").toLowerCase().includes(q)) return false;
      return true;
    });
    const sorted = [...list];
    if (sort === "due") {
      sorted.sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        if (!a.due && !b.due) return 0;
        if (!a.due) return 1;
        if (!b.due) return -1;
        return a.due < b.due ? -1 : a.due > b.due ? 1 : 0;
      });
    } else if (sort === "priority") {
      sorted.sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        return priorityRank(a.priority) - priorityRank(b.priority);
      });
    }
    return sorted;
  }, [todos, filter, search, categoryFilter, sort]);

  const hasActiveConditions = filter !== "all" || search.trim() !== "" || categoryFilter !== "";
  const clearConditions = () => {
    setFilter("all");
    setSearch("");
    setCategoryFilter("");
  };

  const remaining = todos.filter((x) => !x.done).length;
  const doneCount = todos.length - remaining;
  const doneRate = todos.length === 0 ? 0 : Math.round((doneCount / todos.length) * 100);
  const overdueCount = todos.filter((x) => !x.done && x.due && x.due < todayStr).length;
  const doneHistory = useMemo(
    () => todos.filter((x) => x.done).sort((a, b) => (b.completedAt ?? "") < (a.completedAt ?? "") ? -1 : 1),
    [todos],
  );

  const exportCsv = () => {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const header = [tr("タスク"), tr("状態"), tr("期限"), tr("優先度"), tr("カテゴリ"), tr("メモ")].map(esc).join(",");
    const lines = todos.map((x) =>
      [x.text, x.done ? tr("完了") : tr("未完了"), x.due ?? "", priorityLabel(x.priority), x.category ?? "", x.note ?? ""].map(esc).join(","),
    );
    downloadText("tasks.csv", "﻿" + [header, ...lines].join("\n"), "text/csv");
  };

  const copyText = async () => {
    const lines = todos.map((x) => `${x.done ? "✓" : "・"} ${x.text}${x.due ? ` 〜${x.due}` : ""}`);
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard unavailable */ }
  };

  const inputCls = "rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm outline-none ring-sky-500 placeholder:text-slate-500 focus:ring-2";
  const sectionCls = "rounded-3xl bg-white/5 p-3 ring-1 ring-white/10";

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-slate-950 text-slate-800 dark:text-slate-100">
      {/* summary card */}
      <div className="p-3 pb-0">
        <div className={`${sectionCls} bg-gradient-to-br from-sky-500/20 to-white/5`}>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1 text-base font-bold"><LucideGlyph name="check" size={15} /> {tr("タスクリスト")}</span>
            <span className="text-xs text-slate-600 dark:text-slate-300">
              {tr("全")}{todos.length} {tr("件 / 未完了")}{remaining} {tr("件")}
            </span>
            {overdueCount > 0 && (
              <span className="rounded-full bg-red-500/25 px-2 py-0.5 text-[11px] font-semibold text-red-200">
                {tr("期限切れ{count}件", { count: overdueCount })}
              </span>
            )}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${doneRate}%` }} />
            </div>
            <span className="text-xs font-medium text-emerald-300">{tr("完了率")} {doneRate}%</span>
          </div>
        </div>
      </div>

      {/* add form */}
      <form
        className="m-3 mb-0 flex flex-col gap-2"
        onSubmit={(e) => { e.preventDefault(); add(); }}
      >
        <div className={sectionCls}>
          <div className="flex gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={tr("新しいタスクを入力…")}
              className="min-w-0 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm outline-none ring-sky-500 placeholder:text-slate-500 focus:ring-2"
            />
            <button type="submit" className="shrink-0 rounded-full bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500">
              {tr("追加")}</button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              type="date"
              value={due}
              onChange={(e) => setDue(e.target.value)}
              title={tr("期限（任意）")}
              className="shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs outline-none [color-scheme:dark]"
            />
            <button type="button" onClick={() => setDue(todayStr)} className="rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20">{tr("今日")}</button>
            <button type="button" onClick={() => setDue(tomorrowStr)} className="rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20">{tr("明日")}</button>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
              title={tr("優先度")}
              className="shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs outline-none [color-scheme:dark]"
            >
              <option value="high">{tr("優先度：高")}</option>
              <option value="normal">{tr("優先度：中")}</option>
              <option value="low">{tr("優先度：低")}</option>
            </select>
            <select
              value={repeat}
              onChange={(e) => setRepeat(e.target.value as Repeat)}
              title={tr("繰り返し")}
              className="shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs outline-none [color-scheme:dark]"
            >
              <option value="none">{tr("繰り返しなし")}</option>
              <option value="daily">{tr("毎日")}</option>
              <option value="weekly">{tr("毎週")}</option>
            </select>
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder={tr("カテゴリ（例：仕事）")}
              className="w-32 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs outline-none placeholder:text-slate-500"
            />
          </div>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={tr("メモ（任意）")}
            className="mt-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs outline-none placeholder:text-slate-500"
          />
        </div>
      </form>

      {/* search / sort / filter */}
      <div className="flex flex-col gap-2 px-3 pt-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr("タスクを検索…")}
            className="min-w-28 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 outline-none placeholder:text-slate-500"
          />
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortMode)}
            title={tr("並び替え")}
            className="shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 outline-none [color-scheme:dark]"
          >
            <option value="created">{tr("追加順")}</option>
            <option value="due">{tr("期限順")}</option>
            <option value="priority">{tr("優先度順")}</option>
          </select>
          {categories.length > 0 && (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              title={tr("カテゴリで絞り込み")}
              className="shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 outline-none [color-scheme:dark]"
            >
              <option value="">{tr("全カテゴリ")}</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {([
            ["all", tr("すべて")],
            ["active", tr("未完了 ({remaining})", { "remaining": remaining })],
            ["done", tr("完了")],
          ] as [Filter, string][]).map(([f, label]) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`rounded-full px-3 py-1 ${filter === f ? "bg-sky-600 text-white" : "bg-white/10 hover:bg-white/20"}`}
            >
              {label}
            </button>
          ))}
          {hasActiveConditions && (
            <>
              <span className="px-1 text-slate-500 dark:text-slate-400">
                {tr("表示中")}{visible.length}{tr("件")}
              </span>
              <button
                onClick={clearConditions}
                className="rounded-full bg-white/10 px-3 py-1 hover:bg-white/20"
              >
                {tr("条件をクリア")}
              </button>
            </>
          )}
          <div className="ml-auto flex flex-wrap gap-1.5">
            <button
              onClick={() => setTodos((ts) => ts.map((x) => x.done ? x : { ...x, done: true, completedAt: todayStr }))}
              className="rounded-full bg-white/5 px-3 py-1 hover:bg-white/15"
            >
              {tr("全部完了にする")}
            </button>
            <button
              onClick={() => setTodos((ts) => ts.map((x) => ({ ...x, done: false, completedAt: undefined })))}
              className="rounded-full bg-white/5 px-3 py-1 hover:bg-white/15"
            >
              {tr("全部未完了に戻す")}
            </button>
            {todos.some((x) => x.done) && (
              <button
                onClick={() => {
                  setTrash((tb) => [...todos.filter((x) => x.done), ...tb].slice(0, 50));
                  setTodos((ts) => ts.filter((x) => !x.done));
                }}
                className="rounded-full bg-white/5 px-3 py-1 text-red-300 hover:bg-red-500/20"
              >
                {tr("完了を消す")}</button>
            )}
          </div>
        </div>
      </div>

      {/* list */}
      <ul className="m-3 mb-0 flex flex-col gap-1.5">
        {visible.map((item) => (
          <li key={item.id} id={`todo-row-${item.id}`} className={`${sectionCls} group flex items-start gap-3 !p-3 ${highlightId === item.id ? "ring-2 ring-amber-400" : ""}`}>
            <input
              type="checkbox"
              checked={item.done}
              onChange={() => toggle(item)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-sky-500"
            />
            <div className="min-w-0 flex-1">
              {editingId === item.id ? (
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const text = editText.trim();
                    if (text) setTodos((ts) => ts.map((x) => (x.id === item.id ? { ...x, text } : x)));
                    setEditingId(null);
                  }}
                >
                  <input
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    autoFocus
                    className="min-w-0 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-sm outline-none ring-sky-500 focus:ring-2"
                  />
                  <button type="submit" className="shrink-0 rounded-full bg-sky-600 px-3 py-1 text-xs text-white">{tr("保存")}</button>
                  <button type="button" onClick={() => setEditingId(null)} className="shrink-0 rounded-full bg-white/10 px-3 py-1 text-xs">{tr("キャンセル")}</button>
                </form>
              ) : (
                <>
                  <span className={`break-words text-sm ${item.done ? "text-slate-500 line-through" : ""}`}>
                    {item.text}
                  </span>
                  {item.note && <div className="mt-0.5 break-words text-xs text-slate-500 dark:text-slate-400">{item.note}</div>}
                  <div className="mt-1 flex flex-wrap gap-1">
                    {item.priority && item.priority !== "normal" && (
                      <span className={`rounded-full px-2 py-0.5 text-[10px] ${item.priority === "high" ? "bg-red-500/25 font-semibold text-red-200" : "bg-white/10 text-slate-500 dark:text-slate-400"}`}>
                        {priorityLabel(item.priority)}
                      </span>
                    )}
                    {item.category && (
                      <button
                        onClick={() => setCategoryFilter(item.category!)}
                        className="rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] text-sky-200 hover:bg-sky-500/35"
                      >
                        {item.category}
                      </button>
                    )}
                    {item.repeat && (
                      <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-200">
                        <span className="inline-flex items-center gap-0.5"><LucideGlyph name="refresh-cw" size={10} /> {item.repeat === "daily" ? tr("毎日") : tr("毎週")}</span>
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
            {item.due && (
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ${!item.done && item.due < todayStr ? "bg-red-500/25 font-bold text-red-300" : !item.done && item.due === todayStr ? "bg-amber-500/25 text-amber-300" : "bg-white/10 text-slate-500 dark:text-slate-400"}`}>
                {!item.done && item.due < todayStr ? tr("期限切れ ") : ""}〜{item.due.slice(5).replace("-", "/")}
              </span>
            )}
            <span className="shrink-0 text-[10px] text-slate-600">{item.createdAt}</span>
            {editingId !== item.id && (
              <button
                onClick={() => duplicate(item)}
                className="shrink-0 rounded px-1.5 py-0.5 text-slate-500 hover:bg-white/10 hover:text-slate-700 dark:text-slate-200"
                title={tr("複製")}
              >
                <LucideGlyph name="copy" size={13} />
              </button>
            )}
            {editingId !== item.id && (
              <button
                onClick={() => { setEditingId(item.id); setEditText(item.text); }}
                className="shrink-0 rounded px-1.5 py-0.5 text-slate-500 hover:bg-white/10 hover:text-slate-700 dark:text-slate-200"
                title={tr("編集")}
              >
                <LucideGlyph name="pencil" size={13} />
              </button>
            )}
            <button
              onClick={() => remove(item)}
              className="shrink-0 rounded px-1.5 py-0.5 text-slate-500 hover:bg-red-500/20 hover:text-red-300"
              title={tr("削除")}
            >
              <LucideGlyph name="x" size={14} />
            </button>
          </li>
        ))}
        {visible.length === 0 && (
          <li className={`${sectionCls} px-4 py-10 text-center text-sm text-slate-500`}>
            {todos.length === 0 ? tr("タスクはまだありません。上から追加してみましょう。") : tr("この条件のタスクはありません。")}
            {todos.length > 0 && hasActiveConditions && (
              <div className="mt-3">
                <button
                  onClick={clearConditions}
                  className="rounded-full bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
                >
                  {tr("条件をクリア")}
                </button>
              </div>
            )}
          </li>
        )}
      </ul>

      {/* done history / trash / export */}
      <div className="flex flex-col gap-2 p-3">
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button onClick={() => setShowDoneHistory((v) => !v)} className="rounded-full bg-white/10 px-3 py-1.5 hover:bg-white/20">
            {tr("完了タスクの履歴")}（{doneHistory.length}）
          </button>
          <button onClick={() => setShowTrash((v) => !v)} className="rounded-full bg-white/10 px-3 py-1.5 hover:bg-white/20">
            {tr("ゴミ箱")}（{trash.length}）
          </button>
          <button onClick={exportCsv} disabled={todos.length === 0} className="rounded-full bg-white/10 px-3 py-1.5 hover:bg-white/20 disabled:opacity-40">
            {tr("CSVで書き出す")}
          </button>
          <button onClick={copyText} disabled={todos.length === 0} className="rounded-full bg-white/10 px-3 py-1.5 hover:bg-white/20 disabled:opacity-40">
            {copied ? tr("コピーしました") : tr("テキストでコピー")}
          </button>
        </div>

        {showDoneHistory && (
          <div className={sectionCls}>
            <div className="mb-1 text-xs font-semibold text-slate-500 dark:text-slate-400">{tr("完了タスクの履歴")}</div>
            {doneHistory.length === 0 && <p className="text-xs text-slate-500">{tr("完了したタスクはまだありません")}</p>}
            <ul className="flex flex-col gap-1">
              {doneHistory.map((item) => (
                <li key={item.id} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 break-words text-slate-500 dark:text-slate-400 line-through">{item.text}</span>
                  {item.completedAt && <span className="shrink-0 text-[10px] text-slate-500">{item.completedAt}</span>}
                  <button
                    onClick={() => setTodos((ts) => ts.map((x) => (x.id === item.id ? { ...x, done: false, completedAt: undefined } : x)))}
                    className="shrink-0 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] hover:bg-white/20"
                  >
                    {tr("未完了に戻す")}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {showTrash && (
          <div className={sectionCls}>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{tr("ゴミ箱")}</span>
              {trash.length > 0 && (
                <button onClick={() => setTrash([])} className="text-[11px] text-red-300 hover:underline">{tr("ゴミ箱を空にする")}</button>
              )}
            </div>
            {trash.length === 0 && <p className="text-xs text-slate-500">{tr("ゴミ箱は空です")}</p>}
            <ul className="flex flex-col gap-1">
              {trash.map((item) => (
                <li key={item.id} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 break-words text-slate-500 dark:text-slate-400">{item.text}</span>
                  <button
                    onClick={() => restore(item)}
                    className="shrink-0 rounded-full bg-sky-600 px-2.5 py-0.5 text-[11px] text-white hover:bg-sky-500"
                  >
                    {tr("復元")}
                  </button>
                  <button
                    onClick={() => setTrash((tb) => tb.filter((x) => x.id !== item.id))}
                    className="shrink-0 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] text-red-300 hover:bg-red-500/20"
                  >
                    {tr("完全に削除")}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="px-1 text-[11px] text-slate-500">
          {tr("全")}{todos.length} {tr("件 / 未完了")}{remaining} {tr("件（ブラウザ内に自動保存）")}</div>
      </div>
    </div>
  );
}
