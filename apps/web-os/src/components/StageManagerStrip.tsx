import { useWindowManager } from "../wm/WindowManager";
import { appById, appTitle } from "../apps/registry";
import AppIcon from "./AppIcon";

/**
 * Stage Manager strip (iPadOS, 2026-12-03 theme fidelity pass 3).
 *
 * On a real iPad with Stage Manager, the windows you are not
 * looking at wait as live thumbnails in a rail on the left, and
 * tapping one swaps it onto the stage. This rail is that: every
 * open window except the active one, most-recent first (the real
 * rail caps the visible set at four), as frosted cards; a tap
 * raises the window onto the stage (WindowFrame plays the iPadOS
 * rise-and-settle as it takes focus). The rail only appears when
 * there is something to swap between — with zero or one window it
 * would be decoration, so it stays hidden.
 */
export default function StageManagerStrip() {
  const wm = useWindowManager();
  if (wm.windows.length < 2) return null;
  const others = [...wm.windows]
    .filter((w) => w.id !== wm.activeId)
    .sort((a, b) => b.z - a.z)
    .slice(0, 4);

  return (
    <div
      className="absolute left-3 top-1/2 z-[9400] flex -translate-y-1/2 flex-col gap-2.5"
      aria-label="Stage Manager"
    >
      {others.map((w, i) => {
        const def = appById(w.appId);
        const name = def ? appTitle(def) : w.title;
        return (
          <button
            key={w.id}
            className="shell-sm-card-in flex w-[4.75rem] flex-col items-center gap-1 rounded-2xl bg-white/15 px-1.5 py-2 shadow-lg ring-1 ring-white/25 backdrop-blur-xl transition hover:bg-white/25 active:scale-95"
            style={{ animationDelay: `${i * 45}ms` }}
            onClick={() => wm.focusWindow(w.id)}
            title={name}
            aria-label={name}
          >
            <span className={w.minimized ? "opacity-55" : ""}>
              <AppIcon appId={w.appId} size={34} fallback={w.icon} />
            </span>
            <span className="w-full truncate text-center text-[10px] font-medium leading-tight text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.6)]">
              {name}
            </span>
          </button>
        );
      })}
    </div>
  );
}
