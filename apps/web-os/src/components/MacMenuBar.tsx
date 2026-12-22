import { useEffect, useRef, useState, type ReactNode } from "react";
import { appById, appTitle } from "../apps/registry";
import { useWindowManager, type WindowState } from "../wm/WindowManager";
import { lockNow } from "../lib/users";
import { t } from "../lib/i18n";
import BatteryIndicator from "./BatteryIndicator";
import { LucideGlyph } from "./AppIcon";
import { requestSpotlight } from "./ShellHotkeys";

/**
 * macOS menu bar (2026-12-03): every menu is real. The Apple mark
 * opens the app menu (the Apple-menu equivalent — About /
 * Settings / App Store / lock / restart live there, like the
 * real one; Launchpad lives in the Dock, also like the real
 * one — changed 2026-12-08 in the macOS fidelity pass, it used
 * to open Launchpad behind a Windows logo); the bold app menu,
 * ファイル / 編集 / 表示 / ウィンドウ
 * all open dropdowns whose items map only onto actions this shell
 * can actually perform:
 *  - Web OS: About app, Settings, App Store, lock, restart (reload)
 *  - ファイル: open an app (Launchpad), new window for the front
 *    app, close the front window, close all
 *  - 編集: undo / redo / cut / copy / paste / select all against
 *    the focused editable element — items grey out when nothing
 *    editable is focused (copy also arms with a plain selection)
 *  - 表示: zoom (maximize / restore) the front window, full screen,
 *    appearance settings
 *  - ウィンドウ: minimize, bring all to front, cycle, and the list
 *    of open windows
 * Shortcut labels appear only where the keystroke genuinely does
 * the same thing (the Edit cluster, which the browser performs
 * natively inside editable fields). Browser-reserved chords like
 * ⌘W / ⌘M are never printed, because a web page cannot intercept
 * them and the label would be a lie.
 *
 * Focus discipline: every mousedown inside the bar is
 * preventDefault-ed, so opening a menu never blurs the app the
 * user is editing — that is what makes the Edit menu honest.
 */

type MenuId = "app" | "file" | "edit" | "view" | "window";
const MENU_ORDER: MenuId[] = ["app", "file", "edit", "view", "window"];

type Item =
  | {
      kind: "item";
      label: string;
      shortcut?: string;
      disabled?: boolean;
      checked?: boolean;
      marker?: string;
      action: () => void;
    }
  | { kind: "sep" };

interface Props {
  activeAppName: string;
  onQuickSettings: () => void;
  qsBadge: ReactNode;
  clockText: string;
}

function focusEditable(): HTMLElement | null {
  const el = document.activeElement as HTMLElement | null;
  if (!el || el === document.body) return null;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el;
  if (el.isContentEditable) return el;
  return null;
}

function windowTitle(w: WindowState): string {
  const def = appById(w.appId);
  return def ? appTitle(def) : w.title;
}

export default function MacMenuBar({
  activeAppName,
  onQuickSettings,
  qsBadge,
  clockText,
}: Props) {
  const wm = useWindowManager();
  const [openId, setOpenId] = useState<MenuId | null>(null);
  const [hi, setHi] = useState(-1);
  const [editSnap, setEditSnap] = useState({ editable: false, hasSelection: false });
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => !!document.fullscreenElement);
  const headerRef = useRef<HTMLElement | null>(null);

  const activeWin = wm.windows.find((w) => w.id === wm.activeId) ?? null;

  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const openMenu = (id: MenuId) => {
    // Snapshot what the Edit menu may act on NOW — focus stays in
    // the app (mousedown is preventDefault-ed), so this stays true
    // for the whole interaction.
    const sel = window.getSelection();
    setEditSnap({
      editable: !!focusEditable(),
      hasSelection: !!sel && !sel.isCollapsed && sel.toString().length > 0,
    });
    setHi(-1);
    setOpenId(id);
  };

  const closeMenus = () => {
    setOpenId(null);
    setHi(-1);
  };

  // Close on any pointerdown outside the bar.
  useEffect(() => {
    if (!openId) return;
    const onDown = (e: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) closeMenus();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [openId]);

  const openApp = (id: string) => {
    const app = appById(id);
    wm.openWindow(app.id, appTitle(app), app.icon);
  };

  const exec = (cmd: string): boolean => {
    try {
      return document.execCommand(cmd);
    } catch {
      return false;
    }
  };

  const doPaste = () => {
    if (exec("paste")) return;
    const el = focusEditable();
    if (!el || !navigator.clipboard?.readText) return;
    navigator.clipboard
      .readText()
      .then((text) => {
        if (!text) return;
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
          const start = el.selectionStart ?? el.value.length;
          const end = el.selectionEnd ?? el.value.length;
          el.setRangeText(text, start, end, "end");
          el.dispatchEvent(new Event("input", { bubbles: true }));
        } else {
          document.execCommand("insertText", false, text);
        }
      })
      .catch(() => {});
  };

  const doSelectAll = () => {
    const el = focusEditable();
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.select();
    else exec("selectAll");
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  };

  const buildMenus = (): Record<MenuId, Item[]> => {
    const appMenu: Item[] = [
      { kind: "item", label: t("この Web OS について"), action: () => openApp("about") },
      { kind: "item", label: t("設定を開く"), action: () => openApp("settings") },
      { kind: "item", label: t("App Store を開く"), action: () => openApp("appstore") },
      { kind: "sep" },
      { kind: "item", label: t("ロックする"), action: () => lockNow() },
      {
        kind: "item",
        label: t("再起動"),
        action: () => window.location.reload(),
      },
    ];

    const fileMenu: Item[] = [
      { kind: "item", label: t("アプリを開く…"), action: () => wm.setStartOpen(true) },
      {
        kind: "item",
        label: t("新規ウィンドウ"),
        disabled: !activeWin,
        action: () => {
          if (activeWin) wm.openWindow(activeWin.appId, windowTitle(activeWin), activeWin.icon);
        },
      },
      { kind: "sep" },
      {
        kind: "item",
        label: t("ウィンドウを閉じる"),
        disabled: !activeWin,
        action: () => {
          if (activeWin) wm.closeWindow(activeWin.id);
        },
      },
      {
        kind: "item",
        label: t("すべてを閉じる"),
        disabled: wm.windows.length === 0,
        action: () => {
          for (const w of [...wm.windows]) wm.closeWindow(w.id);
        },
      },
    ];

    const ed = editSnap.editable;
    const editMenu: Item[] = [
      { kind: "item", label: t("元に戻す"), shortcut: "⌘Z", disabled: !ed, action: () => exec("undo") },
      { kind: "item", label: t("やり直す"), shortcut: "⇧⌘Z", disabled: !ed, action: () => exec("redo") },
      { kind: "sep" },
      { kind: "item", label: t("切り取り"), shortcut: "⌘X", disabled: !ed, action: () => exec("cut") },
      {
        kind: "item",
        label: t("コピー"),
        shortcut: "⌘C",
        disabled: !ed && !editSnap.hasSelection,
        action: () => exec("copy"),
      },
      { kind: "item", label: t("貼り付け"), shortcut: "⌘V", disabled: !ed, action: doPaste },
      { kind: "item", label: t("すべて選択"), shortcut: "⌘A", disabled: !ed, action: doSelectAll },
    ];

    const viewMenu: Item[] = [
      {
        kind: "item",
        label: activeWin?.maximized ? t("元に戻す") : t("最大化"),
        disabled: !activeWin,
        action: () => {
          if (activeWin) wm.toggleMaximize(activeWin.id);
        },
      },
      {
        kind: "item",
        label: isFullscreen ? t("フルスクリーンを終了") : t("フルスクリーンにする"),
        action: toggleFullscreen,
      },
      { kind: "sep" },
      { kind: "item", label: t("見た目設定を開く"), action: () => openApp("settings") },
    ];

    const byZDesc = [...wm.windows].sort((a, b) => b.z - a.z);
    const windowMenu: Item[] = [
      {
        kind: "item",
        label: t("最小化"),
        disabled: !activeWin,
        action: () => {
          if (activeWin) wm.minimizeWindow(activeWin.id);
        },
      },
      {
        kind: "item",
        label: t("すべてを手前に出す"),
        disabled: wm.windows.length === 0,
        action: () => {
          // Raise in ascending z so the relative order survives.
          for (const w of [...wm.windows].sort((a, b) => a.z - b.z)) wm.focusWindow(w.id);
        },
      },
      {
        kind: "item",
        label: t("次のウィンドウを選択"),
        disabled: wm.windows.length < 2,
        action: () => {
          const idx = byZDesc.findIndex((w) => w.id === wm.activeId);
          const next = byZDesc[(idx + 1) % byZDesc.length] ?? byZDesc[0];
          if (next) wm.focusWindow(next.id);
        },
      },
      { kind: "sep" },
      ...byZDesc.map<Item>((w) => ({
        kind: "item",
        label: windowTitle(w),
        checked: w.id === wm.activeId,
        marker: w.minimized ? "◆" : undefined,
        action: () => wm.focusWindow(w.id),
      })),
    ];

    return { app: appMenu, file: fileMenu, edit: editMenu, view: viewMenu, window: windowMenu };
  };

  const menus = buildMenus();
  const currentItems = openId ? menus[openId] : [];
  const actionable = currentItems
    .map((item, i) => ({ item, i }))
    .filter(({ item }) => item.kind === "item" && !item.disabled);

  const activate = (item: Item) => {
    if (item.kind !== "item" || item.disabled) return;
    closeMenus();
    item.action();
  };

  // Keyboard while a menu is open: Esc closes, ↑/↓ move, Enter
  // runs, ←/→ switch menus. The listener lives only while open.
  useEffect(() => {
    if (!openId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeMenus();
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (actionable.length === 0) return;
        const dir = e.key === "ArrowDown" ? 1 : -1;
        const pos = actionable.findIndex(({ i }) => i === hi);
        const nextPos =
          pos === -1
            ? dir === 1
              ? 0
              : actionable.length - 1
            : (pos + dir + actionable.length) % actionable.length;
        setHi(actionable[nextPos].i);
        return;
      }
      if (e.key === "Enter") {
        const found = actionable.find(({ i }) => i === hi);
        if (found) {
          e.preventDefault();
          activate(found.item);
        }
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        const idx = MENU_ORDER.indexOf(openId);
        const dir = e.key === "ArrowRight" ? 1 : -1;
        openMenu(MENU_ORDER[(idx + dir + MENU_ORDER.length) % MENU_ORDER.length]);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, hi, actionable.length, wm.windows, wm.activeId, editSnap, isFullscreen]);

  const renderMenu = (id: MenuId, label: ReactNode, opts?: { bold?: boolean; always?: boolean }) => (
    <div key={id} className={`relative ${opts?.always ? "" : "hidden lg:block"}`}>
      <button
        className={`relative flex items-center rounded px-2 py-0.5 transition-colors duration-150 hover:bg-white/15 active:bg-white/20 after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] ${
          openId === id ? "bg-white/25" : ""
        } ${opts?.bold ? "max-w-44 truncate font-semibold" : "text-white/90"}`}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => (openId === id ? closeMenus() : openMenu(id))}
        onMouseEnter={() => {
          if (openId && openId !== id) openMenu(id);
        }}
        aria-haspopup="menu"
        aria-expanded={openId === id}
      >
        {label}
      </button>
      {openId === id && (
        <div
          className="absolute left-0 top-full z-50 mt-[3px] min-w-60 rounded-lg bg-[#2b2b2f]/95 py-1 text-[13px] text-white shadow-2xl ring-1 ring-white/25 backdrop-blur-2xl"
          role="menu"
          onMouseDown={(e) => e.preventDefault()}
        >
          {menus[id].map((item, i) =>
            item.kind === "sep" ? (
              <div key={i} className="mx-3 my-1 h-px bg-white/15" role="separator" />
            ) : (
              <button
                key={i}
                className={`flex w-full items-center gap-2 px-3 py-[3px] text-left ${
                  item.disabled
                    ? "text-white/35"
                    : hi === i
                      ? "bg-[#0a84ff] text-white"
                      : "hover:bg-[#0a84ff]"
                }`}
                disabled={item.disabled}
                onMouseEnter={() => setHi(item.disabled ? -1 : i)}
                onClick={() => activate(item)}
                role="menuitem"
              >
                <span className="flex w-4 shrink-0 items-center justify-center text-[11px]">
                  {item.checked ? <LucideGlyph name="check" size={11} /> : (item.marker ?? "")}
                </span>
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.shortcut && (
                  <span className={hi === i ? "text-white/85" : "text-white/55"}>{item.shortcut}</span>
                )}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );

  return (
    <header
      ref={headerRef}
      className="absolute inset-x-0 top-0 z-[9000] flex h-7 items-center gap-1 bg-black/25 px-3 text-[13px] text-white shadow-[0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-2xl"
    >
      <button
        className={`relative flex items-center rounded px-2 py-0.5 transition-colors duration-150 hover:bg-white/15 active:bg-white/20 after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] ${openId === "app" ? "bg-white/20" : ""}`}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => (openId === "app" ? closeMenus() : openMenu("app"))}
        title={t("Apple メニュー")}
        aria-label={t("Apple メニュー")}
      >
        <LucideGlyph name="apple" size={15} />
      </button>
      {/* The app menu is always visible (it carries the front app's
          name); the classic four join it from lg widths up, like
          the previous static labels did. */}
      {renderMenu("app", activeAppName, { bold: true, always: true })}
      {renderMenu("file", t("ファイル"))}
      {renderMenu("edit", t("編集"))}
      {renderMenu("view", t("表示"))}
      {renderMenu("window", t("ウィンドウ"))}
      <div className="flex-1" />
      {/* Spotlight magnifier (2026-12-17): the real menu bar has
          it at the right end; it used to be reachable only via
          Ctrl+K / Alt+Space. ShellHotkeys owns the open state and
          applies the same unlock gate. */}
      <button
        className="relative flex items-center rounded px-1.5 py-0.5 text-sm transition-colors duration-150 hover:bg-white/15 active:bg-white/20 after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']"
        onClick={requestSpotlight}
        title={t("Spotlight")}
        aria-label={t("Spotlight")}
      >
        <LucideGlyph name="search" size={14} />
      </button>
      <button
        className="relative flex items-center rounded px-1.5 py-0.5 text-sm transition-colors duration-150 hover:bg-white/15 active:bg-white/20 after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']"
        onClick={onQuickSettings}
        title={t("コントロールセンター")}
        aria-label={t("コントロールセンター")}
      >
        <LucideGlyph name="sliders-horizontal" size={15} />
        {qsBadge}
      </button>
      <BatteryIndicator />
      <button
        className="relative rounded px-1.5 py-0.5 font-normal tabular-nums transition-colors duration-150 hover:bg-white/15 active:bg-white/20 after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']"
        onClick={onQuickSettings}
        title={t("通知とクイック設定")}
        aria-label={t("通知とクイック設定")}
      >
        {clockText}
      </button>
    </header>
  );
}
