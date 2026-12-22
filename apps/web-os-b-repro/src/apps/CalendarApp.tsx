import { useMemo, useRef, useState } from "react";
import { useLocalStorage } from "../lib/settings";

const WEEK = ["日", "月", "火", "水", "木", "金", "土"];

function keyOf(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export default function CalendarApp() {
  const today = new Date();
  const [view, setView] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [selected, setSelected] = useState(keyOf(today.getFullYear(), today.getMonth(), today.getDate()));
  const [memos, setMemos] = useLocalStorage<Record<string, string>>("webos.calendar.v1", {});

  const cells = useMemo(() => {
    const first = new Date(view.y, view.m, 1);
    const startDay = first.getDay();
    const days = new Date(view.y, view.m + 1, 0).getDate();
    const arr: Array<number | null> = [
      ...Array.from({ length: startDay }, () => null),
      ...Array.from({ length: days }, (_, i) => i + 1),
    ];
    while (arr.length % 7 !== 0) arr.push(null);
    return arr;
  }, [view]);

  const touchX = useRef<number | null>(null);

  const move = (delta: number) => {
    setView((v) => {
      const d = new Date(v.y, v.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  };

  return (
    <div
      className="flex h-full flex-col bg-slate-900 p-4 text-slate-100"
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (touchX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(dx) > 48) move(dx < 0 ? 1 : -1);
      }}
    >
      <div className="mb-3 flex items-center justify-between">
        <button className="rounded bg-white/10 px-3 py-1 hover:bg-white/20" onClick={() => move(-1)}>
          ‹
        </button>
        <h1 className="text-lg font-bold">
          {view.y}年 {view.m + 1}月
        </h1>
        <button className="rounded bg-white/10 px-3 py-1 hover:bg-white/20" onClick={() => move(1)}>
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-slate-400">
        {WEEK.map((w, i) => (
          <div key={w} className={i === 0 ? "text-red-400" : i === 6 ? "text-sky-400" : ""}>
            {w}
          </div>
        ))}
      </div>
      <div className="mt-1 grid flex-1 grid-cols-7 gap-1">
        {cells.map((d, i) => {
          if (d === null) return <div key={i} />;
          const k = keyOf(view.y, view.m, d);
          const isToday = k === keyOf(today.getFullYear(), today.getMonth(), today.getDate());
          const hasMemo = Boolean(memos[k]);
          return (
            <button
              key={i}
              className={`relative rounded-lg text-sm ${
                k === selected ? "bg-sky-600 text-white" : isToday ? "bg-white/20" : "bg-white/5 hover:bg-white/10"
              }`}
              onClick={() => setSelected(k)}
            >
              {d}
              {hasMemo && <span className="absolute bottom-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-amber-400" />}
            </button>
          );
        })}
      </div>
      <div className="mt-3 border-t border-white/10 pt-3">
        <label className="mb-1 block text-xs text-slate-400">{selected} の予定メモ</label>
        <textarea
          className="h-20 w-full resize-none rounded-lg bg-white/5 p-2 text-sm outline-none focus:bg-white/10"
          value={memos[selected] ?? ""}
          onChange={(e) => setMemos((m) => ({ ...m, [selected]: e.target.value }))}
          placeholder="予定を書く…（自動保存）"
        />
      </div>
    </div>
  );
}
