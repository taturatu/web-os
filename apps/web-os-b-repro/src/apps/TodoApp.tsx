import { useEffect, useMemo, useState } from "react";

/** Task list: add / check / delete / filter, persisted in localStorage. */

interface Todo {
  id: number;
  text: string;
  done: boolean;
  createdAt: string;
}

const STORAGE_KEY = "webos.todo.items";
type Filter = "all" | "active" | "done";

export default function TodoApp() {
  const [todos, setTodos] = useState<Todo[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as Todo[];
    } catch { /* ignore */ }
    return [];
  });
  const [draft, setDraft] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
    } catch { /* ignore */ }
  }, [todos]);

  const add = () => {
    const text = draft.trim();
    if (!text) return;
    setTodos((ts) => [
      { id: Date.now(), text, done: false, createdAt: new Date().toLocaleDateString() },
      ...ts,
    ]);
    setDraft("");
  };

  const visible = useMemo(
    () => todos.filter((t) => filter === "all" || (filter === "done") === t.done),
    [todos, filter],
  );
  const remaining = todos.filter((t) => !t.done).length;

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100">
      <form
        className="flex gap-2 border-b border-white/10 p-3"
        onSubmit={(e) => { e.preventDefault(); add(); }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="新しいタスクを入力…"
          className="min-w-0 flex-1 rounded-full bg-slate-800 px-4 py-2 text-sm outline-none ring-sky-500 placeholder:text-slate-500 focus:ring-2"
        />
        <button type="submit" className="shrink-0 rounded-full bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500">
          追加
        </button>
      </form>

      <div className="flex items-center gap-1.5 px-3 py-2 text-xs">
        {([
          ["all", "すべて"],
          ["active", `未完了 (${remaining})`],
          ["done", "完了"],
        ] as [Filter, string][]).map(([f, label]) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1 ${filter === f ? "bg-sky-600 text-white" : "bg-white/10 hover:bg-white/20"}`}
          >
            {label}
          </button>
        ))}
        {todos.some((t) => t.done) && (
          <button
            onClick={() => setTodos((ts) => ts.filter((t) => !t.done))}
            className="ml-auto rounded-full bg-white/5 px-3 py-1 text-red-300 hover:bg-red-500/20"
          >
            完了を消す
          </button>
        )}
      </div>

      <ul className="min-h-0 flex-1 divide-y divide-white/5 overflow-y-auto">
        {visible.map((t) => (
          <li key={t.id} className="group flex items-center gap-3 px-3 py-2.5">
            <input
              type="checkbox"
              checked={t.done}
              onChange={() =>
                setTodos((ts) => ts.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))
              }
              className="h-5 w-5 shrink-0 accent-sky-500"
            />
            <span className={`min-w-0 flex-1 break-words text-sm ${t.done ? "text-slate-500 line-through" : ""}`}>
              {t.text}
            </span>
            <span className="shrink-0 text-[10px] text-slate-600">{t.createdAt}</span>
            <button
              onClick={() => setTodos((ts) => ts.filter((x) => x.id !== t.id))}
              className="shrink-0 rounded px-1.5 py-0.5 text-slate-500 hover:bg-red-500/20 hover:text-red-300"
              title="削除"
            >
              ✕
            </button>
          </li>
        ))}
        {visible.length === 0 && (
          <li className="px-4 py-10 text-center text-sm text-slate-500">
            {todos.length === 0 ? "タスクはまだありません。上から追加してみましょう。" : "この条件のタスクはありません。"}
          </li>
        )}
      </ul>

      <div className="border-t border-white/10 px-3 py-1.5 text-[11px] text-slate-500">
        全 {todos.length} 件 / 未完了 {remaining} 件（ブラウザ内に自動保存）
      </div>
    </div>
  );
}
