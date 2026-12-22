import { useEffect, useMemo, useState } from "react";
import { APPS, appById, appTitle } from "../apps/registry";
import {
  SHELL_THEMES,
  WALLPAPERS,
  type ShellTheme,
} from "../lib/settings";
import {
  applyMode,
  deleteModePreset,
  newModeId,
  resetModePresets,
  upsertModePreset,
  useModes,
  type ModeAppLaunch,
  type ModePreset,
} from "../lib/modes";
import { useWindowManager } from "../wm/WindowManager";
import { t } from "../lib/i18n";
import "../lib/i18n/wave5";
import AppIcon, { LucideGlyph, NamedIcon } from "./AppIcon";

/**
 * Workspace modes panel (Wave 5): one-shot switching between the
 * environment presets from lib/modes, plus the preset editor
 * (wallpaper / theme / accent / apps to open). Open state lives in
 * a module store like ThemedPanel's, so the quick-settings tile
 * and Spotlight can open it without prop drilling; the panel
 * instance is mounted once by ShellOverlays.
 *
 * Applying a preset never closes windows and never touches the
 * virtual desks — it reconfigures the environment (settings) and
 * opens / focuses the preset's apps.
 */

let panelOpenState = false;
const panelListeners = new Set<() => void>();

function setPanelOpen(next: boolean) {
  if (panelOpenState === next) return;
  panelOpenState = next;
  panelListeners.forEach((fn) => fn());
}

export function openModesPanel() {
  setPanelOpen(true);
}
export function closeModesPanel() {
  setPanelOpen(false);
}
export function useModesPanelOpen(): boolean {
  const [open, setOpen] = useState(panelOpenState);
  useEffect(() => {
    const fn = () => setOpen(panelOpenState);
    panelListeners.add(fn);
    return () => {
      panelListeners.delete(fn);
    };
  }, []);
  return open;
}

/** The accent palette the Settings app / quick-settings cycle
 *  through — offered here as swatches, plus "don't change". */
const ACCENTS = ["#0284c7", "#7c3aed", "#db2777", "#059669", "#d97706", "#dc2626", "#475569"];

export default function ModesPanel() {
  const open = useModesPanelOpen();
  const wm = useWindowManager();
  const { presets, activeId } = useModes();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [appQuery, setAppQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPanelOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open ]);

  const editing = editingId ? presets.find((p) => p.id === editingId) ?? null : null;

  const launch = (app: ModeAppLaunch) => {
    const existing = wm.windows.find((w) => w.appId === app.appId);
    if (existing) wm.taskbarActivate(existing.id);
    else wm.openWindow(app.appId, app.title, app.icon);
  };
  const resolveApp = (appId: string): ModeAppLaunch | null => {
    const def = appById(appId);
    return def ? { appId: def.id, title: appTitle(def), icon: def.icon } : null;
  };
  const apply = (preset: ModePreset) => {
    applyMode(preset, launch, resolveApp);
    setPanelOpen(false);
  };

  const appMatches = useMemo(() => {
    const q = appQuery.trim().toLowerCase();
    const list = q
      ? APPS.filter(
          (a) =>
            appTitle(a).toLowerCase().includes(q) || a.id.toLowerCase().includes(q),
        )
      : APPS;
    return list.slice(0, 120);
  }, [appQuery]);

  if (!open) return null;

  const patchEditing = (patch: Partial<ModePreset>) => {
    if (!editing) return;
    upsertModePreset({ ...editing, ...patch });
  };

  return (
    <div
      className="fixed inset-0 z-[10006] flex items-start justify-center bg-slate-950/50 px-4 pt-[8vh]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) setPanelOpen(false);
      }}
      role="dialog"
      aria-modal="true"
      aria-label={t("モード")}
    >
      <div className="shell-overlay-in flex max-h-[84vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-slate-900/95 text-slate-100 shadow-2xl ring-1 ring-white/20 backdrop-blur-xl">
        <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
          <span aria-hidden className="text-lg"><LucideGlyph name="layers" size={18} /></span>
          <span className="flex-1 text-base font-semibold">{t("モード")}</span>
          <button
            className="rounded-full bg-white/10 px-3 py-1 text-xs transition-colors duration-150 hover:bg-white/20 active:bg-white/20"
            onClick={() => {
              const preset: ModePreset = {
                id: newModeId(),
                name: t("無題のモード"),
                icon: "layers",
                wallpaperId: "",
                shellTheme: "",
                accent: "",
                appIds: [],
              };
              upsertModePreset(preset);
              setEditingId(preset.id);
            }}
          >
            ＋ {t("新しいモード")}
          </button>
          <button
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-sm transition-colors duration-150 hover:bg-white/20 active:bg-white/20"
            onClick={() => setPanelOpen(false)}
            aria-label={t("閉じる")}
          >
            <LucideGlyph name="x" size={14} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <p className="mb-3 text-xs leading-relaxed text-slate-400">
            {t("モードを選択すると、壁紙・テーマ・開くアプリの組が切り替わります")}
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            {presets.map((preset) => {
              const wp = WALLPAPERS.find((w) => w.id === preset.wallpaperId);
              const themeName = preset.shellTheme
                ? SHELL_THEMES.find((th) => th.id === preset.shellTheme)?.name
                : null;
              const active = preset.id === activeId;
              return (
                <div
                  key={preset.id}
                  className={`flex flex-col gap-2 rounded-xl p-3 ring-1 ${
                    active ? "bg-sky-600/25 ring-sky-400/60" : "bg-white/[0.06] ring-white/10"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <NamedIcon name={preset.icon} size={24} />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                      {preset.name}
                    </span>
                    {active && (
                      <span className="shrink-0 rounded-full bg-sky-500 px-2 py-0.5 text-[10px] font-bold text-white">
                        {t("適用中")}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-400">
                    {wp ? `${t("壁紙")}：${wp.name}` : `${t("壁紙")}：${t("変更しない")}`}
                    <br />
                    {themeName
                      ? `${t("テーマ")}：${themeName}`
                      : `${t("テーマ")}：${t("変更しない")}`}
                    <br />
                    {t("開くアプリ")}：{preset.appIds.length}
                    {t("件")}
                  </p>
                  <div className="mt-auto flex gap-1.5">
                    <button
                      className="flex-1 rounded-full bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-sky-500 active:bg-sky-400"
                      onClick={() => apply(preset)}
                    >
                      {t("適用")}
                    </button>
                    <button
                      className={`rounded-full px-3 py-1.5 text-xs ${
                        editingId === preset.id
                          ? "bg-white/25 text-white"
                          : "bg-white/10 hover:bg-white/20"
                      }`}
                      onClick={() => setEditingId(editingId === preset.id ? null : preset.id)}
                      aria-expanded={editingId === preset.id}
                    >
                      {t("編集")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {editing && (
            <div className="mt-4 rounded-xl bg-white/[0.05] p-3 ring-1 ring-white/10">
              <div className="mb-3 flex items-center gap-2">
                <span className="flex-1 text-sm font-semibold">
                  {t("編集")}：{editing.name}
                </span>
                <button
                  className="rounded-full bg-red-600/80 px-3 py-1 text-xs transition-colors duration-150 hover:bg-red-500 active:bg-red-400 disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={presets.length <= 1}
                  onClick={() => {
                    deleteModePreset(editing.id);
                    setEditingId(null);
                  }}
                >
                  {t("このモードを削除")}
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs text-slate-300">
                  {t("モード名")}
                  <input
                    className="rounded-lg bg-white/10 px-3 py-2.5 text-sm text-slate-50 outline-none focus:bg-white/15 focus:ring-2 focus:ring-sky-300"
                    value={editing.name}
                    onChange={(e) => patchEditing({ name: e.target.value })}
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-slate-300">
                  {t("アイコン（絵文字）")}
                  <input
                    className="rounded-lg bg-white/10 px-3 py-2.5 text-sm text-slate-50 outline-none focus:bg-white/15 focus:ring-2 focus:ring-sky-300"
                    value={editing.icon}
                    maxLength={4}
                    onChange={(e) => patchEditing({ icon: e.target.value })}
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-slate-300">
                  {t("壁紙")}
                  <select
                    className="rounded-lg bg-white/10 px-3 py-2.5 text-sm text-slate-50 outline-none focus:bg-white/15 focus:ring-2 focus:ring-sky-300 [&>option]:text-slate-900"
                    value={editing.wallpaperId}
                    onChange={(e) => patchEditing({ wallpaperId: e.target.value })}
                  >
                    <option value="">{t("変更しない")}</option>
                    {WALLPAPERS.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs text-slate-300">
                  {t("テーマ")}
                  <select
                    className="rounded-lg bg-white/10 px-3 py-2.5 text-sm text-slate-50 outline-none focus:bg-white/15 focus:ring-2 focus:ring-sky-300 [&>option]:text-slate-900"
                    value={editing.shellTheme}
                    onChange={(e) =>
                      patchEditing({ shellTheme: e.target.value as ShellTheme | "" })
                    }
                  >
                    <option value="">{t("変更しない")}</option>
                    {SHELL_THEMES.map((th) => (
                      <option key={th.id} value={th.id}>
                        {th.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="mt-3 flex flex-col gap-1 text-xs text-slate-300">
                <span>{t("アクセント")}</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    className={`rounded-full px-2.5 py-1 text-[11px] ${
                      editing.accent === "" ? "bg-sky-600 text-white" : "bg-white/10 hover:bg-white/20"
                    }`}
                    onClick={() => patchEditing({ accent: "" })}
                  >
                    {t("変更しない")}
                  </button>
                  {ACCENTS.map((hex) => (
                    <button
                      key={hex}
                      className={`h-6 w-6 rounded-full ring-2 ${
                        editing.accent === hex ? "ring-white" : "ring-white/25"
                      }`}
                      style={{ backgroundColor: hex }}
                      onClick={() => patchEditing({ accent: hex })}
                      aria-label={hex}
                    />
                  ))}
                </div>
              </div>
              <div className="mt-3 flex flex-col gap-1 text-xs text-slate-300">
                <span>
                  {t("開くアプリ")}（{editing.appIds.length}）
                </span>
                <input
                  className="rounded-lg bg-white/10 px-3 py-2.5 text-sm text-slate-50 outline-none placeholder:text-slate-500 focus:bg-white/15 focus:ring-2 focus:ring-sky-300"
                  value={appQuery}
                  onChange={(e) => setAppQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setAppQuery("");
                  }}
                  placeholder={t("アプリを検索")}
                  aria-label={t("アプリを検索")}
                />
                <div className="grid max-h-56 grid-cols-2 gap-1 overflow-y-auto pr-1 sm:grid-cols-3">
                  {appMatches.map((app) => {
                    const on = editing.appIds.includes(app.id);
                    return (
                      <button
                        key={app.id}
                        className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors duration-150 active:scale-[0.97] ${
                          on ? "bg-sky-600/40 ring-1 ring-sky-400/60" : "bg-white/[0.05] hover:bg-white/10"
                        }`}
                        onClick={() =>
                          patchEditing({
                            appIds: on
                              ? editing.appIds.filter((id) => id !== app.id)
                              : [...editing.appIds, app.id],
                          })
                        }
                        aria-pressed={on}
                      >
                        <AppIcon appId={app.id} size={20} fallback={app.icon} />
                        <span className="min-w-0 flex-1 truncate">{appTitle(app)}</span>
                        {on && <span aria-hidden><LucideGlyph name="check" size={12} /></span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <div className="mt-4 flex justify-end">
            <button
              className="rounded-full bg-white/10 px-3 py-1.5 text-xs transition-colors duration-150 hover:bg-white/20 active:bg-white/20"
              onClick={() => {
                resetModePresets();
                setEditingId(null);
              }}
            >
              {t("既定に戻す")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
