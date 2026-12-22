import { useState } from "react";
import { useLocalStorage } from "../lib/settings";
import { usePhoneLayout } from "../lib/phoneLayout";

interface Note {
  id: string;
  title: string;
  body: string;
  updated: number;
}

const SEED: Note[] = [
  { id: "welcome", title: "Welcome", body: "メモはこのブラウザ内に自動保存されます。", updated: Date.now() },
];

export default function NotepadApp() {
  const phone = usePhoneLayout();
  const [phoneView, setPhoneView] = useState<"list" | "edit">("list");
  const [notes, setNotes] = useLocalStorage<Note[]>("webos.notes.v1", SEED);
  const [activeId, setActiveId] = useLocalStorage<string>("webos.notes.active", "welcome");
  const active = notes.find((n) => n.id === activeId) ?? notes[0];

  const update = (patch: Partial<Note>) => {
    if (!active) return;
    setNotes((ns) => ns.map((n) => (n.id === active.id ? { ...n, ...patch, updated: Date.now() } : n)));
  };

  const add = () => {
    const note: Note = { id: `n-${Date.now()}`, title: "無題", body: "", updated: Date.now() };
    setNotes((ns) => [note, ...ns]);
    setActiveId(note.id);
    setPhoneView("edit");
  };

  const remove = (id: string) => {
    setNotes((ns) => {
      const next = ns.filter((n) => n.id !== id);
      if (activeId === id && next[0]) setActiveId(next[0].id);
      return next;
    });
  };

  return (
    <div className="flex h-full bg-slate-900 text-slate-100">
      <aside
        className="flex w-48 shrink-0 flex-col border-r border-white/10"
        style={phone ? { width: "100%", display: phoneView === "edit" ? "none" : undefined } : undefined}
      >
        <button className="m-2 rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-medium hover:bg-sky-500" onClick={add}>
          ＋ 新しいメモ
        </button>
        <ul className="flex-1 overflow-y-auto px-2 pb-2">
          {notes.map((n) => (
            <li key={n.id}>
              <button
                className={`w-full rounded-lg px-2 py-2 text-left ${active?.id === n.id ? "bg-white/15" : "hover:bg-white/5"}`}
                onClick={() => {
                  setActiveId(n.id);
                  setPhoneView("edit");
                }}
              >
                <span className="block truncate text-sm font-medium">{n.title || "無題"}</span>
                <span className="block text-[11px] text-slate-400">
                  {new Date(n.updated).toLocaleString()}
                </span>
              </button>
            </li>
          ))}
          {notes.length === 0 && <li className="px-2 text-xs text-slate-500">メモがありません</li>}
        </ul>
      </aside>
      {active ? (
        <main
          className="flex min-w-0 flex-1 flex-col"
          style={phone && phoneView === "list" ? { display: "none" } : undefined}
        >
          <div className="flex items-center gap-2 border-b border-white/10 p-2">
            {phone && (
              <button
                className="shrink-0 rounded bg-white/10 px-3 py-1 text-sm hover:bg-white/20"
                onClick={() => setPhoneView("list")}
              >
                ‹ 一覧
              </button>
            )}
            <input
              className="min-w-0 flex-1 rounded bg-white/5 px-2 py-1 text-sm font-medium outline-none focus:bg-white/10"
              value={active.title}
              onChange={(e) => update({ title: e.target.value })}
              placeholder="タイトル"
            />
            <button
              className="shrink-0 rounded bg-red-600/80 px-2 py-1 text-xs hover:bg-red-500"
              onClick={() => remove(active.id)}
            >
              削除
            </button>
          </div>
          <textarea
            className="flex-1 resize-none bg-transparent p-3 text-sm leading-relaxed outline-none"
            value={active.body}
            onChange={(e) => update({ body: e.target.value })}
            placeholder="ここに書く…（自動保存）"
          />
          <div className="border-t border-white/10 px-3 py-1 text-right text-[11px] text-slate-500">
            {active.body.length} 文字 · localStorage に保存済み
          </div>
        </main>
      ) : (
        <main className="flex flex-1 items-center justify-center text-sm text-slate-500">
          「新しいメモ」から始めてください
        </main>
      )}
    </div>
  );
}
