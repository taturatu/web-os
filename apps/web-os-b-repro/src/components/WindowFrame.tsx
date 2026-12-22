import { useRef, type ReactNode } from "react";
import { useWindowManager, type WindowState } from "../wm/WindowManager";
import { useIsMobile } from "../lib/useIsMobile";
import AppIcon from "./AppIcon";

interface Props {
  win: WindowState;
  children: ReactNode;
}

export default function WindowFrame({ win, children }: Props) {
  const wm = useWindowManager();
  // Phone layout (≤480px): every window is full-screen above the taskbar —
  // no dragging, no resize handles, no maximize toggle needed.
  const isMobile = useIsMobile();
  const dragRef = useRef<{
    mode: "move" | "resize-se" | "resize-e" | "resize-s";
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const onPointerDownTitle = (e: React.PointerEvent) => {
    wm.focusWindow(win.id);
    if (isMobile || win.maximized || (e.target as HTMLElement).closest("button")) return;
    dragRef.current = {
      mode: "move",
      startX: e.clientX,
      startY: e.clientY,
      origX: win.x,
      origY: win.y,
      origW: win.width,
      origH: win.height,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerDownResize =
    (mode: "resize-se" | "resize-e" | "resize-s") => (e: React.PointerEvent) => {
      e.preventDefault();
      wm.focusWindow(win.id);
      if (win.maximized) return;
      dragRef.current = {
        mode,
        startX: e.clientX,
        startY: e.clientY,
        origX: win.x,
        origY: win.y,
        origW: win.width,
        origH: win.height,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (d.mode === "move") {
      wm.moveWindow(
        win.id,
        Math.min(Math.max(d.origX + dx, -d.origW + 120), window.innerWidth - 80),
        Math.min(Math.max(d.origY + dy, 0), window.innerHeight - 90),
      );
    } else if (d.mode === "resize-se") {
      wm.resizeWindow(win.id, d.origW + dx, d.origH + dy);
    } else if (d.mode === "resize-e") {
      wm.resizeWindow(win.id, d.origW + dx, d.origH);
    } else if (d.mode === "resize-s") {
      wm.resizeWindow(win.id, d.origW, d.origH + dy);
    }
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  // Minimized windows stay mounted (hidden) so app state — browser tabs,
  // a running v86 VM, scroll positions — survives a minimize/restore cycle.
  return (
    <section
      className="absolute flex-col overflow-hidden rounded-sm bg-slate-900/95 text-slate-100 shadow-2xl ring-1 ring-white/20 backdrop-blur"
      style={{
        display: win.minimized ? "none" : "flex",
        left: isMobile ? 0 : win.x,
        top: isMobile ? 0 : win.y,
        width: isMobile ? "100%" : win.width,
        // taskbar is h-12 (3rem) at every width
        height: isMobile ? "calc(100% - 3rem)" : win.height,
        zIndex: win.z,
        borderRadius: isMobile || win.maximized ? 0 : undefined,
      }}
      onPointerDown={() => wm.focusWindow(win.id)}
    >
      {/* title bar — Windows 10 style: flat caption buttons flush at the
          top-right (minimize / maximize / close), close turns red on hover */}
      <header
        className={`flex shrink-0 select-none items-stretch bg-[#20262e] ${
          isMobile ? "h-12" : "h-10 cursor-grab touch-none active:cursor-grabbing"
        }`}
        onPointerDown={onPointerDownTitle}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onDoubleClick={() => {
          if (!isMobile) wm.toggleMaximize(win.id);
        }}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2 px-3">
          <AppIcon appId={win.appId} size={19} fallback={win.icon} />
          <span className="truncate text-sm font-medium">{win.title}</span>
        </div>
        <div className="flex shrink-0 items-stretch">
          <button
            className={`flex items-center justify-center text-slate-200 transition-colors hover:bg-white/15 ${
              isMobile ? "w-12" : "w-11"
            }`}
            title="最小化"
            aria-label="最小化"
            onClick={() => wm.minimizeWindow(win.id)}
          >
            <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden="true">
              <rect x="0" y="4.5" width="10" height="1" fill="currentColor" />
            </svg>
          </button>
          {!isMobile && (
            <button
              className="flex w-11 items-center justify-center text-slate-200 transition-colors hover:bg-white/15"
              title={win.maximized ? "元に戻す" : "最大化"}
              aria-label={win.maximized ? "元に戻す" : "最大化"}
              onClick={() => wm.toggleMaximize(win.id)}
            >
              {win.maximized ? (
                <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden="true">
                  <g fill="none" stroke="currentColor" strokeWidth="1">
                    <rect x="2" y="0.5" width="7.5" height="7.5" />
                    <path d="M0.5 9.5 v-7 h2 M0.5 2.5 h-0" />
                    <rect x="0.5" y="2" width="7.5" height="7.5" fill="#20262e" />
                  </g>
                </svg>
              ) : (
                <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden="true">
                  <rect x="0.5" y="0.5" width="9" height="9" fill="none" stroke="currentColor" strokeWidth="1" />
                </svg>
              )}
            </button>
          )}
          <button
            className={`flex items-center justify-center text-slate-100 transition-colors hover:bg-[#e81123] ${
              isMobile ? "w-12" : "w-11"
            }`}
            title="閉じる"
            aria-label="閉じる"
            onClick={() => wm.closeWindow(win.id)}
          >
            <svg viewBox="0 0 10 10" className="h-3 w-3" aria-hidden="true">
              <path d="M0.5 0.5 L9.5 9.5 M9.5 0.5 L0.5 9.5" stroke="currentColor" strokeWidth="1" />
            </svg>
          </button>
        </div>
      </header>

      {/* content */}
      <div className="relative min-h-0 flex-1">{children}</div>

      {/* resize handles */}
      {!isMobile && !win.maximized && (
        <>
          <div
            className="absolute right-0 top-10 h-[calc(100%-2.5rem)] w-1.5 cursor-ew-resize touch-none"
            onPointerDown={onPointerDownResize("resize-e")}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
          />
          <div
            className="absolute bottom-0 left-0 h-1.5 w-[calc(100%-1rem)] cursor-ns-resize touch-none"
            onPointerDown={onPointerDownResize("resize-s")}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
          />
          <div
            className="absolute bottom-0 right-0 h-4 w-4 cursor-nwse-resize touch-none"
            onPointerDown={onPointerDownResize("resize-se")}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
          >
            <svg viewBox="0 0 16 16" className="h-full w-full text-white/40">
              <path d="M16 6 L6 16 M16 11 L11 16" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </div>
        </>
      )}
    </section>
  );
}
