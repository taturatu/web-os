import { WALLPAPERS, type ShellTheme } from "../lib/settings";
import { LucideGlyph } from "./AppIcon";

/**
 * Faithful miniature of a shell theme's desktop (2026-12-02).
 * Shared by the Settings design picker and the setup wizard so
 * both previews show the same thing: bar/dock placement, window
 * corner radius and button side are drawn per theme, over the
 * wallpaper preset whose mood matches the theme.
 */
export default function ThemePreview({
  theme,
  accent,
  heightClass = "h-24",
  wallpaperId,
}: {
  theme: ShellTheme;
  accent: string;
  heightClass?: string;
  /** Override the backdrop wallpaper preset (default: the
   *  preset whose mood matches the theme). */
  wallpaperId?: string;
}) {
  const wp =
    WALLPAPERS.find((w) => w.id === wallpaperId) ??
    WALLPAPERS.find((w) =>
      theme === "win11"
        ? w.id === "ocean"
        : theme === "macos"
          ? w.id === "sakura"
          : theme === "ubuntu"
            ? w.id === "sunset"
            : theme === "chromeos"
              ? w.id === "pastel"
              : theme === "ios" || theme === "iphone"
                ? w.id === "ocean"
                : theme === "android" || theme === "androidtab"
                  ? w.id === "forest"
                  : w.id === "midnight",
    ) ??
    WALLPAPERS[0];

  const traffic = (
    <span className="flex items-center gap-1">
      <span className="h-1.5 w-1.5 rounded-full bg-[#ff5f57]" />
      <span className="h-1.5 w-1.5 rounded-full bg-[#febc2e]" />
      <span className="h-1.5 w-1.5 rounded-full bg-[#28c840]" />
    </span>
  );
  const winButtons = (
    <span className="flex items-center gap-1 text-[6px] leading-none text-slate-300">
      <span>─</span>
      <span>▢</span>
      <span className="text-red-300"><LucideGlyph name="x" size={6} /></span>
    </span>
  );
  const dots = (n: number, cls = "h-2.5 w-2.5") =>
    Array.from({ length: n }, (_, i) => (
      <span
        key={i}
        className={`${cls} shrink-0 rounded-[4px]`}
        style={{ backgroundColor: i === 0 ? accent : "rgba(255,255,255,0.55)" }}
      />
    ));

  const windowRadius =
    theme === "win10" ? "rounded-[2px]" : theme === "chromeos" ? "rounded-xl" : theme === "ubuntu" ? "rounded-t-md" : "rounded-lg";
  const windowEl = (
    <div
      className={`absolute bg-slate-900/90 shadow-lg ring-1 ring-white/25 backdrop-blur ${windowRadius} ${
        theme === "ubuntu" ? "left-9 top-6 h-[52%] w-[62%]" : theme === "macos" ? "left-4 top-6 h-[50%] w-[58%]" : "left-4 top-4 h-[54%] w-[58%]"
      }`}
    >
      <div className="flex items-center justify-between border-b border-white/10 px-1.5 py-1">
        {theme === "macos" || theme === "ubuntu" ? traffic : <span className="h-1 w-6 rounded bg-white/30" />}
        {theme === "macos" || theme === "ubuntu" ? <span className="h-1 w-6 rounded bg-white/30" /> : winButtons}
      </div>
      <div className="space-y-1 px-1.5 py-1.5">
        <div className="h-1 w-4/5 rounded bg-white/25" />
        <div className="h-1 w-3/5 rounded bg-white/15" />
        <div className="h-1 w-2/3 rounded bg-white/20" />
      </div>
    </div>
  );

  return (
    <div className={`relative w-full overflow-hidden ${heightClass} ${wp.className}`} aria-hidden>
      <span className={`absolute -left-4 -top-6 h-16 w-16 rounded-full blur-2xl ${wp.glowA}`} />
      <span className={`absolute -bottom-8 right-2 h-20 w-20 rounded-full blur-2xl ${wp.glowB}`} />
      {theme !== "ios" && theme !== "iphone" && theme !== "android" && theme !== "androidtab" && windowEl}

      {theme === "win10" && (
        <div className="absolute inset-x-0 bottom-0 flex h-5 items-center gap-1 bg-[#101418]/95 px-1.5">
          <span className="grid h-3 w-3 grid-cols-2 gap-[1px]">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="bg-white/90" />
            ))}
          </span>
          <span className="h-3 w-12 rounded-[1px] bg-white/20" />
          {dots(3, "h-2.5 w-2.5 rounded-[2px]")}
          <span className="ml-auto font-mono text-[7px] text-slate-300">21:30</span>
        </div>
      )}

      {theme === "win11" && (
        <div className="absolute inset-x-0 bottom-0 flex h-6 items-center justify-center bg-slate-900/70 px-1.5 backdrop-blur-md">
          <span className="flex items-center gap-1.5">
            <span className="grid h-3 w-3 grid-cols-2 gap-[1px]">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className="rounded-[1px] bg-sky-300" />
              ))}
            </span>
            {dots(3, "h-3 w-3 rounded-md")}
          </span>
          <span className="absolute right-1.5 font-mono text-[7px] text-slate-200">21:30</span>
        </div>
      )}

      {theme === "macos" && (
        <>
          <div className="absolute inset-x-0 top-0 flex h-4 items-center gap-1.5 bg-white/15 px-1.5 backdrop-blur-md">
            <span className="grid h-2 w-2 grid-cols-2 gap-[1px]">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className="rounded-[0.5px] bg-white" />
              ))}
            </span>
            <span className="text-[7px] font-semibold text-white/90">App</span>
            <span className="h-1 w-5 rounded bg-white/40" />
            <span className="ml-auto font-mono text-[7px] text-white/90">21:30</span>
          </div>
          <div className="absolute bottom-1 left-1/2 flex -translate-x-1/2 items-end gap-1 rounded-xl bg-white/20 px-1.5 py-1 ring-1 ring-white/30 backdrop-blur-md">
            {dots(4, "h-3.5 w-3.5 rounded-md")}
          </div>
        </>
      )}

      {theme === "ubuntu" && (
        <>
          <div className="absolute inset-x-0 top-0 flex h-4 items-center bg-[#1d1d1d]/95 px-1.5">
            <span className="text-[7px] font-medium text-white/90">Activities</span>
            <span className="mx-auto font-mono text-[7px] text-white/80">21:30</span>
            <span className="h-1.5 w-1.5 rounded-full bg-white/60" />
          </div>
          <div className="absolute bottom-0 left-0 top-4 flex w-5 flex-col items-center gap-1 bg-[#1d1d1d]/90 py-1">
            {dots(3, "h-3 w-3 rounded-md")}
            <span className="mt-auto grid grid-cols-3 gap-[1.5px] p-0.5">
              {Array.from({ length: 9 }, (_, i) => (
                <span key={i} className="h-[2px] w-[2px] rounded-full bg-white/85" />
              ))}
            </span>
          </div>
        </>
      )}

      {theme === "chromeos" && (
        <div className="absolute inset-x-0 bottom-0 flex h-6 items-center bg-[#202124]/95 px-1.5">
          <span className="h-3.5 w-3.5 rounded-full ring-2 ring-white/70" style={{ borderColor: accent }} />
          <span className="ml-1.5 flex items-center gap-1.5">{dots(3, "h-3 w-3 rounded-full")}</span>
          <span className="ml-auto flex items-center gap-1 rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[7px] text-slate-100">
            21:30
          </span>
        </div>
      )}

      {theme === "ios" && (
        <>
          <div className="absolute inset-x-0 top-0 flex h-4 items-center justify-between px-2 text-[7px] font-semibold text-white">
            <span>21:30</span>
            <span><LucideGlyph name="signal" size={7} /></span>
          </div>
          <span className="absolute left-1/2 top-1 h-3 w-10 -translate-x-1/2 rounded-full bg-black" />
          <div className="absolute inset-x-2 top-6 grid grid-cols-4 gap-1.5">{dots(8, "h-3.5 w-3.5 rounded-[5px]")}</div>
          <div className="absolute bottom-1 left-1/2 flex -translate-x-1/2 gap-1.5 rounded-2xl bg-white/20 px-2 py-1.5 ring-1 ring-white/30 backdrop-blur-md">
            {dots(4, "h-3.5 w-3.5 rounded-[5px]")}
          </div>
        </>
      )}

      {theme === "iphone" && (
        <>
          <div className="absolute inset-x-0 top-0 flex h-4 items-center justify-between px-2 text-[7px] font-semibold text-white">
            <span>21:30</span>
            <span><LucideGlyph name="signal" size={7} /></span>
          </div>
          <span className="absolute left-1/2 top-0.5 h-2.5 w-8 -translate-x-1/2 rounded-full bg-black" />
          <div className="absolute inset-x-3 top-5 grid grid-cols-4 gap-1">{dots(8, "h-3 w-3 rounded-[4px]")}</div>
          <div className="absolute bottom-1 left-1/2 flex -translate-x-1/2 gap-1 rounded-2xl bg-white/20 px-1.5 py-1 ring-1 ring-white/30 backdrop-blur-md">
            {dots(4, "h-3 w-3 rounded-[4px]")}
          </div>
          <span className="absolute bottom-0.5 left-1/2 h-[2.5px] w-10 -translate-x-1/2 rounded-full bg-white/85" />
        </>
      )}

      {theme === "android" && (
        <>
          <div className="absolute inset-x-0 top-0 flex h-4 items-center justify-between px-2 text-[7px] text-white">
            <span>21:30</span>
            <span><LucideGlyph name="signal" size={7} /></span>
          </div>
          <div className="absolute inset-x-2 top-6 grid grid-cols-4 gap-1.5">{dots(8, "h-3.5 w-3.5 rounded-full")}</div>
          <div className="absolute inset-x-3 bottom-1.5 flex h-4 items-center gap-1.5 rounded-full bg-white px-2">
            <span className="text-[7px] font-bold leading-none text-[#4285f4]">G</span>
            <span className="h-1 flex-1 rounded bg-slate-300" />
          </div>
        </>
      )}

      {theme === "androidtab" && (
        <>
          <div className="absolute inset-x-0 top-0 flex h-4 items-center justify-between px-2 text-[7px] text-white">
            <span>21:30</span>
            <span><LucideGlyph name="signal" size={7} /></span>
          </div>
          <div className="absolute inset-x-2 top-5 text-[7px] font-medium text-white/90">12月3日（木）</div>
          <div className="absolute inset-x-2 top-8 grid grid-cols-6 gap-1.5">{dots(12, "h-3 w-3 rounded-full")}</div>
          <div className="absolute inset-x-0 bottom-0 flex h-5 items-center gap-1.5 bg-[#202124]/95 px-1.5">
            {dots(3, "h-3 w-3 rounded-full")}
            <span className="ml-auto grid h-3 w-3 grid-cols-3 gap-[1px] rounded-[2px] bg-white/25 p-[1.5px]">
              {Array.from({ length: 6 }, (_, i) => (
                <span key={i} className="h-[1.5px] w-[1.5px] rounded-full bg-white/90" />
              ))}
            </span>
            <span className="font-mono text-[7px] text-slate-200">21:30</span>
          </div>
        </>
      )}
    </div>
  );
}
