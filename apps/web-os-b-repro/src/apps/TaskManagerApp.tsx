import { useEffect, useState } from "react";
import { useWindowManager } from "../wm/WindowManager";
import { usePhoneLayout } from "../lib/phoneLayout";
import AppIcon from "../components/AppIcon";

function Meter({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs text-slate-400">
        <span>{label}</span>
        <span className="font-mono">{value.toFixed(0)}%</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${Math.min(100, Math.max(0, value))}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

export default function TaskManagerApp() {
  const wm = useWindowManager();
  const phone = usePhoneLayout();
  const [cpu, setCpu] = useState(23);
  const [mem, setMem] = useState(41);

  useEffect(() => {
    const t = setInterval(() => {
      const load = wm.windows.length * 9;
      setCpu((v) => Math.min(97, Math.max(4, v + (Math.random() - 0.5) * 22 + (load - v) * 0.05)));
      setMem((v) => Math.min(96, Math.max(18, v + (Math.random() - 0.5) * 6 + (28 + load - v) * 0.05)));
    }, 700);
    return () => clearInterval(t);
  }, [wm.windows.length]);

  return (
    <div className="flex h-full flex-col bg-slate-900 p-4 text-slate-100">
      <h1 className="mb-3 text-base font-bold">📊 タスクマネージャ</h1>
      <div className="mb-4 space-y-3 rounded-xl bg-white/5 p-3">
        <Meter label="CPU（疑似メーター）" value={cpu} color="#38bdf8" />
        <Meter label="メモリ（疑似メーター）" value={mem} color="#a78bfa" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto phone-scroll-x">
        <table className={`w-full text-sm ${phone ? "min-w-[32rem]" : ""}`}>
          <thead>
            <tr className="text-left text-xs text-slate-400">
              <th className="pb-2 font-medium">ウィンドウ</th>
              <th className="pb-2 font-medium">アプリ</th>
              <th className="pb-2 font-medium">状態</th>
              <th className="pb-2 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {wm.windows.map((w) => (
              <tr key={w.id} className="border-t border-white/5">
                <td className="py-2">
                  <span className="inline-flex items-center gap-2">
                    <AppIcon appId={w.appId} size={19} fallback={w.icon} />
                    {w.title}
                  </span>
                </td>
                <td className="py-2 text-slate-400">{w.appId}</td>
                <td className="py-2 text-slate-400">
                  {w.minimized ? "最小化" : wm.activeId === w.id ? "アクティブ" : "開いている"}
                </td>
                <td className="py-2 text-right">
                  <button
                    className="mr-1 rounded bg-white/10 px-2 py-1 text-xs hover:bg-white/20"
                    onClick={() => wm.focusWindow(w.id)}
                  >
                    フォーカス
                  </button>
                  <button
                    className="rounded bg-red-600/80 px-2 py-1 text-xs hover:bg-red-500"
                    onClick={() => wm.closeWindow(w.id)}
                  >
                    終了
                  </button>
                </td>
              </tr>
            ))}
            {wm.windows.length === 0 && (
              <tr>
                <td colSpan={4} className="py-4 text-center text-slate-500">
                  開いているウィンドウはありません
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
