import { useEffect, useRef, useState } from "react";
import { appTitle, type AppDef } from "../apps/registry";
import AppIcon, { LucideGlyph } from "./AppIcon";
import { t } from "../lib/i18n";
import { hideDesktopApps } from "../lib/desktopVisibility";
import { requestIconPicker } from "../lib/customIcons";

/* ------------------------------------------------------------------ */
/* Home-screen folders for the TABLET home grids (iPadOS / Android   */
/* Tablet themes in the windowed shell, components/Desktop). The     */
/* phone shell has had folders since 2026-11-26 (components/         */
/* PhoneShell); the tablet grids had none, which is what the owner   */
/* reported on 2026-12-08 ("スマホはアプリのフォルダ分けが          */
/* できない"). This module mirrors the phone implementation — same   */
/* storage key and shape (webos.phone.folders.v1), same long-press   */
/* → action-sheet interaction — so a folder made on either home      */
/* shows up on the other.                                            */
/* ------------------------------------------------------------------ */

export interface HomeFolder {
  id: string;
  name: string;
  appIds: string[];
}
export interface HomeFoldersState {
  folders: HomeFolder[];
  order: string[];
}

const HOME_FOLDERS_KEY = "webos.phone.folders.v1";

function loadHomeFolders(): HomeFoldersState {
  try {
    const raw = localStorage.getItem(HOME_FOLDERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as HomeFoldersState;
      if (Array.isArray(parsed.folders) && Array.isArray(parsed.order)) return parsed;
    }
  } catch {
    /* fall through to empty */
  }
  return { folders: [], order: [] };
}

function newFolderId(): string {
  return "f" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export type HomeItem =
  | { kind: "folder"; folder: HomeFolder; members: AppDef[] }
  | { kind: "app"; app: AppDef };

export function useHomeFolders(apps: AppDef[]) {
  const [state, setState] = useState<HomeFoldersState>(() => loadHomeFolders());
  useEffect(() => {
    try {
      localStorage.setItem(HOME_FOLDERS_KEY, JSON.stringify(state));
    } catch {
      /* storage blocked — folders just won't persist */
    }
  }, [state]);

  const installedIds = new Set(apps.map((a) => a.id));
  const foldersNow: HomeFolder[] = state.folders.map((f) => ({
    ...f,
    appIds: f.appIds.filter((id) => installedIds.has(id)),
  }));
  const folderById = new Map(foldersNow.map((f) => [f.id, f]));
  const inFolder = new Set(foldersNow.flatMap((f) => f.appIds));
  const orderNow: string[] = [];
  for (const entry of state.order) {
    if (entry.startsWith("folder:") && folderById.has(entry.slice(7))) orderNow.push(entry);
    else if (entry.startsWith("app:")) {
      const id = entry.slice(4);
      if (installedIds.has(id) && !inFolder.has(id)) orderNow.push(entry);
    }
  }
  for (const f of foldersNow) {
    const entry = `folder:${f.id}`;
    if (!orderNow.includes(entry)) orderNow.push(entry);
  }
  for (const a of apps) {
    if (!inFolder.has(a.id) && !orderNow.includes(`app:${a.id}`)) orderNow.push(`app:${a.id}`);
  }
  const items: HomeItem[] = [];
  for (const entry of orderNow) {
    if (entry.startsWith("folder:")) {
      const folder = folderById.get(entry.slice(7));
      if (!folder) continue;
      items.push({
        kind: "folder",
        folder,
        members: folder.appIds
          .map((id) => apps.find((a) => a.id === id))
          .filter((a): a is AppDef => !!a),
      });
    } else {
      const app = apps.find((a) => a.id === entry.slice(4));
      if (app) items.push({ kind: "app", app });
    }
  }

  const mutate = (fn: (s: HomeFoldersState) => HomeFoldersState) =>
    setState((s) => fn(structuredClone(s) as HomeFoldersState));

  /** Drag-reorder (lib/homeDrag): store a full new order verbatim.
   *  The read path above reconciles it against the installed set,
   *  so a permutation of the reconciled order is always safe. */
  const setOrder = (entries: string[]) =>
    mutate((s) => {
      s.order = [...entries];
      return s;
    });

  const moveAppToFolder = (appId: string, folderId: string) =>
    mutate((s) => {
      for (const f of s.folders) f.appIds = f.appIds.filter((id) => id !== appId);
      const target = s.folders.find((f) => f.id === folderId);
      if (target) target.appIds.push(appId);
      s.order = s.order.filter((e) => e !== `app:${appId}`);
      return s;
    });

  const removeAppFromFolder = (appId: string) =>
    mutate((s) => {
      for (const f of s.folders) f.appIds = f.appIds.filter((id) => id !== appId);
      if (!s.order.includes(`app:${appId}`)) s.order.push(`app:${appId}`);
      return s;
    });

  const createFolder = (name: string, appId?: string) =>
    mutate((s) => {
      const id = newFolderId();
      s.folders.push({ id, name: name || t("フォルダ"), appIds: [] });
      s.order.push(`folder:${id}`);
      if (appId) {
        for (const f of s.folders) f.appIds = f.appIds.filter((x) => x !== appId);
        s.folders[s.folders.length - 1].appIds.push(appId);
        s.order = s.order.filter((e) => e !== `app:${appId}`);
      }
      return s;
    });

  const renameFolder = (folderId: string, name: string) =>
    mutate((s) => {
      const f = s.folders.find((x) => x.id === folderId);
      if (f && name) f.name = name;
      return s;
    });

  const deleteFolder = (folderId: string) =>
    mutate((s) => {
      const f = s.folders.find((x) => x.id === folderId);
      if (f) {
        for (const appId of f.appIds) {
          if (!s.order.includes(`app:${appId}`)) s.order.push(`app:${appId}`);
        }
      }
      s.folders = s.folders.filter((x) => x.id !== folderId);
      s.order = s.order.filter((e) => e !== `folder:${folderId}`);
      return s;
    });

  return {
    items,
    folders: foldersNow,
    folderById,
    setOrder,
    moveAppToFolder,
    removeAppFromFolder,
    createFolder,
    renameFolder,
    deleteFolder,
  };
}

/** Long-press detection identical to PhoneShell's: a press held
 *  >= 550ms fires on release, and its trailing click is suppressed. */
export function useLongPress() {
  const pressRef = useRef<{ at: number; fn: () => void } | null>(null);
  const firedAtRef = useRef(0);
  return {
    start: (fn: () => void) => {
      pressRef.current = { at: Date.now(), fn };
    },
    end: () => {
      const press = pressRef.current;
      pressRef.current = null;
      if (press && Date.now() - press.at >= 550) {
        firedAtRef.current = Date.now();
        press.fn();
      }
    },
    cancel: () => {
      pressRef.current = null;
    },
    wasLongPress: () => Date.now() - firedAtRef.current < 600,
  };
}

export type HomeSheet =
  | { type: "folder"; folderId: string }
  | { type: "appMenu"; appId: string }
  | { type: "folderMenu"; folderId: string }
  | { type: "pickFolder"; appId: string }
  | { type: "createFolder"; appId?: string }
  | { type: "renameFolder"; folderId: string };

const SHEET_BTN =
  "flex w-full items-center gap-2 rounded-xl bg-white/10 px-4 py-3 text-left text-sm text-white transition-colors duration-150 hover:bg-white/15 active:bg-white/20";
const SHEET_INPUT =
  "w-full rounded-xl bg-white/10 px-3 py-2.5 text-sm text-white outline-none ring-sky-400 placeholder:text-slate-400 focus:ring-2";

/** Action sheets for the tablet home grids — the same flows as the
 *  phone shell's sheets (open folder / app menu / pick folder /
 *  create / rename / dissolve). */
export function HomeFolderSheets({
  sheet,
  setSheet,
  folders,
  folderById,
  apps,
  onOpenApp,
  moveAppToFolder,
  removeAppFromFolder,
  createFolder,
  renameFolder,
  deleteFolder,
}: {
  sheet: HomeSheet | null;
  setSheet: (s: HomeSheet | null) => void;
  folders: HomeFolder[];
  folderById: Map<string, HomeFolder>;
  apps: AppDef[];
  onOpenApp: (app: AppDef) => void;
  moveAppToFolder: (appId: string, folderId: string) => void;
  removeAppFromFolder: (appId: string) => void;
  createFolder: (name: string, appId?: string) => void;
  renameFolder: (folderId: string, name: string) => void;
  deleteFolder: (folderId: string) => void;
}) {
  const [nameInput, setNameInput] = useState("");
  const openedAtRef = useRef(0);
  useEffect(() => {
    if (sheet) openedAtRef.current = Date.now();
  }, [sheet]);
  if (!sheet) return null;

  const close = () => setSheet(null);
  const backdrop = (
    <div
      className="absolute inset-0 z-[8600] bg-black/45 backdrop-blur-[2px]"
      onClick={() => {
        // The release that opened this sheet (long-press) must not
        // immediately close it again.
        if (Date.now() - openedAtRef.current < 400) return;
        close();
      }}
    />
  );

  if (sheet.type === "folder") {
    const folder = folderById.get(sheet.folderId);
    if (!folder) return null;
    const members = folder.appIds
      .map((id) => apps.find((a) => a.id === id))
      .filter((a): a is AppDef => !!a);
    return (
      <>
        {backdrop}
        <div className="absolute left-1/2 top-1/2 z-[8601] w-[min(26rem,90vw)] -translate-x-1/2 -translate-y-1/2 rounded-3xl bg-slate-800/90 p-5 shadow-2xl ring-1 ring-white/20 backdrop-blur-xl">
          <div className="mb-4 flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-center text-base font-semibold text-white">{folder.name}</span>
          </div>
          <div className="grid max-h-[50vh] grid-cols-4 gap-2 overflow-y-auto">
            {members.map((app) => (
              <button
                key={app.id}
                className="flex flex-col items-center gap-1 rounded-2xl px-1 py-2 text-slate-100 transition-colors duration-150 hover:bg-white/10 active:bg-white/20"
                onClick={() => {
                  close();
                  onOpenApp(app);
                }}
              >
                <AppIcon appId={app.id} size={48} />
                <span className="w-full truncate text-center text-[11px] font-medium leading-tight">{appTitle(app)}</span>
              </button>
            ))}
            {members.length === 0 && (
              <p className="col-span-4 py-4 text-center text-sm text-slate-400">{t("アプリがありません")}</p>
            )}
          </div>
          <div className="mt-4 flex flex-col gap-2">
            <button
              className={SHEET_BTN}
              onClick={() => {
                setNameInput(folder.name);
                setSheet({ type: "renameFolder", folderId: folder.id });
              }}
            >
              {t("名前を変更")}</button>
            <button
              className={SHEET_BTN}
              onClick={() => {
                deleteFolder(folder.id);
                close();
              }}
            >
              {t("フォルダを解除（アプリはホームに戻ります）")}</button>
            <button className={SHEET_BTN} onClick={close}>
              {t("閉じる")}</button>
          </div>
        </div>
      </>
    );
  }

  const panel = (children: React.ReactNode) => (
    <>
      {backdrop}
      <div className="absolute bottom-24 left-1/2 z-[8601] w-[min(22rem,92vw)] -translate-x-1/2 rounded-3xl bg-slate-800/95 p-3 shadow-2xl ring-1 ring-white/20 backdrop-blur-xl">
        {children}
      </div>
    </>
  );

  if (sheet.type === "appMenu") {
    const app = apps.find((a) => a.id === sheet.appId);
    if (!app) return null;
    const inFolder = folders.find((f) => f.appIds.includes(app.id));
    return panel(
      <div className="flex flex-col gap-2">
        <p className="px-1 pb-1 text-center text-sm font-semibold text-white">{appTitle(app)}</p>
        <button
          className={SHEET_BTN}
          onClick={() => setSheet({ type: "pickFolder", appId: app.id })}
        >
          {t("フォルダに入れる")}</button>
        {inFolder && (
          <button
            className={SHEET_BTN}
            onClick={() => {
              removeAppFromFolder(app.id);
              close();
            }}
          >
            {t("フォルダから出す")}</button>
        )}
        <button
          className={SHEET_BTN}
          onClick={() => {
            requestIconPicker(app.id);
            close();
          }}
        >
          {t("アイコンを変更")}</button>
        <button
          className={SHEET_BTN}
          onClick={() => {
            hideDesktopApps([app.id]);
            close();
          }}
        >
          {t("ホームから隠す")}</button>
        <button className={SHEET_BTN} onClick={close}>
          {t("キャンセル")}</button>
      </div>,
    );
  }

  if (sheet.type === "pickFolder") {
    return panel(
      <div className="flex flex-col gap-2">
        <p className="px-1 pb-1 text-center text-sm font-semibold text-white">{t("入れるフォルダを選んでください")}</p>
        {folders.map((f) => (
          <button
            key={f.id}
            className={SHEET_BTN}
            onClick={() => {
              moveAppToFolder(sheet.appId, f.id);
              close();
            }}
          >
            <span className="inline-flex items-center gap-1.5"><LucideGlyph name="folder-open" size={14} /> {f.name}</span>
            <span className="ml-auto text-xs text-slate-400">{f.appIds.length}</span>
          </button>
        ))}
        <button
          className={SHEET_BTN}
          onClick={() => {
            setNameInput("");
            setSheet({ type: "createFolder", appId: sheet.appId });
          }}
        >
          {t("＋ 新しいフォルダ")}</button>
        <button className={SHEET_BTN} onClick={() => setSheet({ type: "appMenu", appId: sheet.appId })}>
          {t("戻る")}</button>
      </div>,
    );
  }

  if (sheet.type === "createFolder") {
    return panel(
      <div className="flex flex-col gap-2">
        <p className="px-1 pb-1 text-center text-sm font-semibold text-white">{t("新しいフォルダ")}</p>
        <input
          value={nameInput}
          onChange={(e) => setNameInput(e.target.value)}
          onKeyDown={(e) => {
            // 他のシェル入力（StartMenu / Taskbar 検索、CalendarDress の
            // メモ入力）と揃える: Enter で確定、Escape でキャンセル。
            // この2つのシートだけキー操作が無かった（2026-12-11）。
            if (e.key === "Enter") {
              createFolder(nameInput.trim(), sheet.appId);
              close();
            } else if (e.key === "Escape") close();
          }}
          placeholder={t("フォルダ名")}
          aria-label={t("フォルダ名")}
          className={SHEET_INPUT}
          autoFocus
        />
        <button
          className="flex w-full items-center justify-center rounded-xl bg-sky-600 px-4 py-3 text-sm font-semibold text-white transition-colors duration-150 hover:bg-sky-500 active:bg-sky-400"
          onClick={() => {
            createFolder(nameInput.trim(), sheet.appId);
            close();
          }}
        >
          {t("作成")}</button>
        <button className={SHEET_BTN} onClick={close}>
          {t("キャンセル")}</button>
      </div>,
    );
  }

  if (sheet.type === "renameFolder") {
    return panel(
      <div className="flex flex-col gap-2">
        <p className="px-1 pb-1 text-center text-sm font-semibold text-white">{t("名前を変更")}</p>
        <input
          value={nameInput}
          onChange={(e) => setNameInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              renameFolder(sheet.folderId, nameInput.trim());
              close();
            } else if (e.key === "Escape") close();
          }}
          placeholder={t("フォルダ名")}
          aria-label={t("フォルダ名")}
          className={SHEET_INPUT}
          autoFocus
        />
        <button
          className="flex w-full items-center justify-center rounded-xl bg-sky-600 px-4 py-3 text-sm font-semibold text-white transition-colors duration-150 hover:bg-sky-500 active:bg-sky-400"
          onClick={() => {
            renameFolder(sheet.folderId, nameInput.trim());
            close();
          }}
        >
          {t("変更")}</button>
        <button className={SHEET_BTN} onClick={close}>
          {t("キャンセル")}</button>
      </div>,
    );
  }

  // folderMenu
  const folder = folderById.get(sheet.folderId);
  if (!folder) return null;
  return panel(
    <div className="flex flex-col gap-2">
      <p className="px-1 pb-1 text-center text-sm font-semibold text-white">{folder.name}</p>
      <button className={SHEET_BTN} onClick={() => setSheet({ type: "folder", folderId: folder.id })}>
        {t("フォルダを開く")}</button>
      <button
        className={SHEET_BTN}
        onClick={() => {
          setNameInput(folder.name);
          setSheet({ type: "renameFolder", folderId: folder.id });
        }}
      >
        {t("名前を変更")}</button>
      <button
        className={SHEET_BTN}
        onClick={() => {
          deleteFolder(folder.id);
          close();
        }}
      >
        {t("フォルダを解除（アプリはホームに戻ります）")}</button>
      <button className={SHEET_BTN} onClick={close}>
        {t("キャンセル")}</button>
    </div>,
  );
}
