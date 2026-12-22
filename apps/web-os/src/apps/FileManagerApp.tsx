import { useCallback, useEffect, useRef, useState } from "react";
import {
  ensureDirWritePermission,
  loadDownloadDirHandle,
  saveDownloadDirHandle,
} from "../lib/fsHandles";
import { usePhoneLayout } from "../lib/phoneLayout";
import { useChromebookMode } from "../lib/chromebookMode";
import { shellThemeOf, useOsSettings } from "../lib/settings";
import {
  ExplorerDress,
  FinderDress,
  GoogleFilesDress,
  GoogleFilesWideDress,
  IpadFilesDress,
  IphoneFilesDress,
  NautilusDress,
  type FilesModel,
} from "./FilesDress";

import { t } from "../lib/i18n";
import "./i18n/FileManagerApp";
// File Manager backed by Chrome's File System Access API.
// - Opens a REAL local folder with showDirectoryPicker({ mode: "readwrite" })
// - Lists entries recursively into a tree (name / kind / size / modified)
// - Previews text (editable) and images; saves edits back through
//   FileSystemFileHandle.createWritable(); new files via showSaveFilePicker()
//   or getFileHandle(name, { create: true }); new folders via
//   getDirectoryHandle(name, { create: true }). No delete (by design).
// - The opened folder is also persisted (IndexedDB, via lib/fsHandles) as
//   the Web OS shared save folder: the Browser app downloads files into it.
//   On mount the persisted handle is restored (silently when permission is
//   still granted, otherwise via a one-click "再開" button), so closing and
//   reopening this window no longer loses the folder.
// - Browsers without the API get an explanation + a virtual demo folder.

interface Entry {
  path: string;
  name: string;
  kind: "file" | "directory";
  depth: number;
  size?: number;
  lastModified?: number;
  fileHandle?: FileSystemFileHandle;
  dirHandle?: FileSystemDirectoryHandle;
  /** Built-in demo entries have no real file behind them; their
   *  content lives here so the preview can show it (read-only). */
  demoText?: string;
}

const TEXT_EXT = /\.(txt|md|json|js|ts|tsx|jsx|css|html|xml|csv|log|yml|yaml|toml|ini|sh|py|rb|go|rs|c|h|cpp|java)$/i;
const IMG_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|ico)$/i;

const supported = typeof window !== "undefined" && "showDirectoryPicker" in window;

async function collect(
  dir: FileSystemDirectoryHandle,
  prefix: string,
  depth: number,
  out: Entry[],
): Promise<void> {
  const entries: Array<[string, FileSystemHandle]> = [];
  for await (const entry of dir.entries()) entries.push(entry);
  entries.sort((a, b) => {
    if (a[1].kind !== b[1].kind) return a[1].kind === "directory" ? -1 : 1;
    return a[0].localeCompare(b[0]);
  });
  for (const [name, handle] of entries) {
    const path = prefix ? `${prefix}/${name}` : name;
    if (handle.kind === "directory") {
      const dh = handle as unknown as FileSystemDirectoryHandle;
      out.push({ path, name, kind: "directory", depth, dirHandle: dh });
      if (depth < 4) await collect(dh, path, depth + 1, out);
    } else {
      const fh = handle as unknown as FileSystemFileHandle;
      let size: number | undefined;
      let lastModified: number | undefined;
      try {
        const f = await fh.getFile();
        size = f.size;
        lastModified = f.lastModified;
      } catch {
        /* metadata is best-effort */
      }
      out.push({ path, name, kind: "file", depth, size, lastModified, fileHandle: fh });
    }
  }
}

const DEMO_HELLO = t("Hello, Web OS!\nこれはデモファイルです。\n「フォルダを開く」で実フォルダを選ぶと、実際のファイルを読み書きできます。\n");
const DEMO_README = t("# Web OS ファイルマネージャー\n\nこれはデモ表示です。「フォルダを開く」でパソコン上の実フォルダを選ぶと、\nその中身がここに表示され、テキストファイルは編集して保存できます。\n\n- テキスト（.txt / .md など）はプレビューと編集に対応\n- 画像はプレビューに対応\n- 削除機能は安全のため付けていません\n");
const byteLen = (s: string) => new TextEncoder().encode(s).length;

const DEMO: Entry[] = [
  { path: "Documents", name: "Documents", kind: "directory", depth: 0 },
  { path: "Documents/hello.txt", name: "hello.txt", kind: "file", depth: 1, size: byteLen(DEMO_HELLO), lastModified: Date.now(), demoText: DEMO_HELLO },
  { path: "Pictures", name: "Pictures", kind: "directory", depth: 0 },
  { path: "readme.md", name: "readme.md", kind: "file", depth: 0, size: byteLen(DEMO_README), lastModified: Date.now(), demoText: DEMO_README },
];

function fmtSize(n?: number): string {
  if (n === undefined) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export default function FileManagerApp() {
  // Phone layout: master→detail navigation (full-screen list, tapping a
  // file replaces it with the preview and a back button returns).
  const phone = usePhoneLayout();
  // Chromebook mode forces the ChromeOS Files dress; otherwise the
  // shell theme picks the dress (apps/FilesDress.tsx).
  const cb = useChromebookMode();
  const osSettings = useOsSettings();
  const theme = shellThemeOf(osSettings);
  const [root, setRoot] = useState<FileSystemDirectoryHandle | null>(null);
  const [rootName, setRootName] = useState("");
  // Folder picked in a previous session: its handle survives in IndexedDB
  // (webos-fs), so closing this window must not "lose" the folder. When the
  // stored permission is no longer granted we cannot reopen silently —
  // requestPermission() needs a user gesture — so the handle is parked here
  // and the toolbar offers a one-click resume instead.
  const [savedDir, setSavedDir] = useState<FileSystemDirectoryHandle | null>(null);
  const rootRef = useRef<FileSystemDirectoryHandle | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [status, setStatus] = useState(
    supported
      ? t("「フォルダを開く」で実フォルダを選んでください（読み書きモード）")
      : t("このブラウザは File System Access API に未対応です（Chrome専用機能）。下はデモ表示です。"),
  );
  const [selected, setSelected] = useState<Entry | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const objectUrl = useRef<string | null>(null);
  // B09 additions — new keys only: webos.files.*
  const [nameQuery, setNameQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | "directory" | "text" | "image" | "other">("all");
  const [sortKey, setSortKey] = useState<"name" | "size" | "modified">("name");
  const [favorites, setFavorites] = useState<string[]>(() => {
    try { const p = JSON.parse(localStorage.getItem("webos.files.favorites") ?? "[]") as string[]; return Array.isArray(p) ? p : []; } catch { return []; }
  });
  const [recentFiles, setRecentFiles] = useState<string[]>(() => {
    try { const p = JSON.parse(localStorage.getItem("webos.files.recent") ?? "[]") as string[]; return Array.isArray(p) ? p : []; } catch { return []; }
  });
  const [favOnly, setFavOnly] = useState(false);
  const [fontSize, setFontSize] = useState(13);
  const [showLines, setShowLines] = useState(false);
  const [wrapText, setWrapText] = useState(true);
  const [copiedMsg, setCopiedMsg] = useState("");

  const toggleFav = (path: string) => {
    setFavorites((f) => {
      const next = f.includes(path) ? f.filter((x) => x !== path) : [path, ...f];
      try { localStorage.setItem("webos.files.favorites", JSON.stringify(next.slice(0, 100))); } catch { /* ignore */ }
      return next;
    });
  };
  const recordRecent = (path: string) => {
    setRecentFiles((r) => {
      const next = [path, ...r.filter((x) => x !== path)].slice(0, 12);
      try { localStorage.setItem("webos.files.recent", JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  const refresh = useCallback(async (dir: FileSystemDirectoryHandle) => {
    const out: Entry[] = [];
    await collect(dir, "", 0, out);
    setEntries(out);
  }, []);

  const restoreDir = useCallback(
    async (dir: FileSystemDirectoryHandle, note: string) => {
      rootRef.current = dir;
      setRoot(dir);
      setRootName(dir.name);
      setSavedDir(null);
      setSelected(null);
      setTextContent(null);
      setImageUrl(null);
      try {
        await refresh(dir);
        setStatus(note);
      } catch {
        setStatus(
          t("保存済みフォルダ「{dir.name}」を開けませんでした（移動・削除された可能性があります）。「フォルダを開く」で選び直してください", { "dir.name": dir.name }),
        );
      }
    },
    [refresh],
  );

  // On mount, bring back the folder from the previous session. The handle
  // itself was already persisted to IndexedDB when the folder was picked;
  // the missing half was that nothing ever loaded it back.
  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    void (async () => {
      const dir = await loadDownloadDirHandle();
      if (!dir || cancelled || rootRef.current) return;
      if (await ensureDirWritePermission(dir, false)) {
        if (!cancelled && !rootRef.current) {
          await restoreDir(dir, t("前回のフォルダ「{dir.name}」を復元しました", { "dir.name": dir.name }));
        }
      } else if (!cancelled && !rootRef.current) {
        setSavedDir(dir);
        setStatus(
          t("前回のフォルダ「{dir.name}」が保存されています。「再開」を押すと権限を確認して開きます", { "dir.name": dir.name }),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [restoreDir]);

  const resumeSaved = async () => {
    if (!savedDir) return;
    if (!(await ensureDirWritePermission(savedDir, true))) {
      setStatus(t("書き込み権限が許可されませんでした"));
      return;
    }
    await restoreDir(savedDir, t("前回のフォルダ「{savedDir.name}」を再開しました", { "savedDir.name": savedDir.name }));
  };

  const openFolder = async () => {
    try {
      const dir = await window.showDirectoryPicker({ mode: "readwrite" });
      rootRef.current = dir;
      setRoot(dir);
      setRootName(dir.name);
      setSavedDir(null);
      setSelected(null);
      setTextContent(null);
      setImageUrl(null);
      // Share this folder with the Browser app as the download destination
      // (directory handles persist in IndexedDB, not localStorage).
      let shared = true;
      try {
        await saveDownloadDirHandle(dir);
      } catch {
        shared = false;
      }
      await refresh(dir);
      setStatus(
        shared
          ? t("{dir.name} を開きました（ブラウザのダウンロード保存先にも設定しました）", { "dir.name": dir.name })
          : t("{dir.name} を開きました", { "dir.name": dir.name }),
      );
    } catch (e) {
      // A dismissed picker (AbortError) is a cancel; anything else is
      // a real failure and should not be reported as a cancel.
      if (e instanceof DOMException && e.name === "AbortError") {
        setStatus(t("フォルダ選択がキャンセルされました"));
      } else {
        setStatus(
          t("フォルダを開けませんでした: {msg}", { "msg": e instanceof Error ? e.message : String(e) }),
        );
      }
    }
  };

  const ensureWritePermission = async (handle: FileSystemHandle): Promise<boolean> => {
    const opts = { mode: "readwrite" } as const;
    if ((await handle.queryPermission(opts)) === "granted") return true;
    return (await handle.requestPermission(opts)) === "granted";
  };

  const select = async (entry: Entry) => {
    if (entry.kind === "file") recordRecent(entry.path);
    setSelected(entry);
    setDirty(false);
    setTextContent(null);
    if (objectUrl.current) {
      URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
    }
    setImageUrl(null);
    if (entry.kind !== "file") return;
    // Demo entries carry their content inline (no fileHandle): show
    // it read-only instead of falling into the unsupported branch.
    if (!entry.fileHandle) {
      if (entry.demoText !== undefined && TEXT_EXT.test(entry.name)) {
        setTextContent(entry.demoText);
      }
      return;
    }
    try {
      const file = await entry.fileHandle.getFile();
      if (TEXT_EXT.test(entry.name) || file.type.startsWith("text/")) {
        setTextContent(await file.text());
      } else if (IMG_EXT.test(entry.name) || file.type.startsWith("image/")) {
        const url = URL.createObjectURL(file);
        objectUrl.current = url;
        setImageUrl(url);
      } else {
        // Unsupported type: say so explicitly instead of leaving a
        // silently blank preview (name / size / type are real values
        // from the File object).
        setStatus(
          t("「{name}」はプレビュー非対応の形式です（{size} / {type}）。テキストと画像のみ表示できます", {
            "name": entry.name,
            "size": fmtSize(file.size),
            "type": file.type || t("種類不明"),
          }),
        );
      }
    } catch (e) {
      setStatus(
        t("「{name}」の読み取りに失敗しました: {msg}", {
          "name": entry.name,
          "msg": e instanceof Error ? e.message : String(e),
        }),
      );
    }
  };

  const save = async () => {
    if (!selected?.fileHandle || textContent === null) return;
    try {
      if (!(await ensureWritePermission(selected.fileHandle as unknown as FileSystemHandle))) {
        setStatus(t("書き込み権限が許可されませんでした"));
        return;
      }
      const writable = await selected.fileHandle.createWritable();
      await writable.write(textContent);
      await writable.close();
      setDirty(false);
      // Keep the selected entry's metadata in step with what was just
      // written (the list refresh below only updates `entries`).
      setSelected({ ...selected, size: byteLen(textContent), lastModified: Date.now() });
      setStatus(t("{selected.name} を実ファイルへ保存しました", { "selected.name": selected.name }));
      if (root) await refresh(root);
    } catch (e) {
      setStatus(t("保存に失敗: {msg}", { "msg": e instanceof Error ? e.message : String(e) }));
    }
  };

  const saveAs = async () => {
    if (textContent === null) return;
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: selected?.name ?? "untitled.txt",
        types: [{ description: "Text", accept: { "text/plain": [".txt", ".md"] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(textContent);
      await writable.close();
      setStatus(t("新しいファイルへ保存しました"));
      if (root) await refresh(root);
    } catch {
      setStatus(t("名前を付けて保存がキャンセルされました"));
    }
  };

  const createFile = async () => {
    if (!root) return;
    const name = window.prompt(t("新しいファイル名"), "new-file.txt");
    if (!name) return;
    try {
      if (!(await ensureWritePermission(root as unknown as FileSystemHandle))) {
        setStatus(t("書き込み権限が許可されませんでした"));
        return;
      }
      const fh = await root.getFileHandle(name, { create: true });
      const writable = await fh.createWritable();
      await writable.write("");
      await writable.close();
      await refresh(root);
      setStatus(t("{name} を作成しました", { "name": name }));
    } catch (e) {
      setStatus(t("作成に失敗: {msg}", { "msg": e instanceof Error ? e.message : String(e) }));
    }
  };

  const createFolder = async () => {
    if (!root) return;
    const name = window.prompt(t("新しいフォルダ名"), "new-folder");
    if (!name) return;
    try {
      if (!(await ensureWritePermission(root as unknown as FileSystemHandle))) {
        setStatus(t("書き込み権限が許可されませんでした"));
        return;
      }
      await root.getDirectoryHandle(name, { create: true });
      await refresh(root);
      setStatus(t("{name} を作成しました", { "name": name }));
    } catch (e) {
      setStatus(t("作成に失敗: {msg}", { "msg": e instanceof Error ? e.message : String(e) }));
    }
  };

  const kindOf = (e: Entry): "directory" | "text" | "image" | "other" =>
    e.kind === "directory" ? "directory" : TEXT_EXT.test(e.name) ? "text" : IMG_EXT.test(e.name) ? "image" : "other";
  const baseList = root ? entries : savedDir ? [] : DEMO;
  const shown = baseList
    .filter((e) => !nameQuery.trim() || e.name.toLowerCase().includes(nameQuery.toLowerCase()))
    .filter((e) => kindFilter === "all" || kindOf(e) === kindFilter)
    .filter((e) => !favOnly || favorites.includes(e.path))
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "directory" ? -1 : 1;
      if (sortKey === "size") return (b.size ?? 0) - (a.size ?? 0);
      if (sortKey === "modified") return (b.lastModified ?? 0) - (a.lastModified ?? 0);
      return a.name.localeCompare(b.name);
    });
  // When a filter hides the selected file, drop the selection
  // and its preview with it (2026-12-16, review batch 2 #2) —
  // the preview pane kept showing a file that was no longer in
  // the list. An unsaved edit in progress wins: clearing then
  // would silently throw the edit away.
  useEffect(() => {
    if (selected && !dirty && !shown.some((e) => e.path === selected.path)) {
      setSelected(null);
      setTextContent(null);
      if (objectUrl.current) {
        URL.revokeObjectURL(objectUrl.current);
        objectUrl.current = null;
      }
      setImageUrl(null);
    }
  }, [shown, selected, dirty]);
  const totalSize = baseList.filter((e) => e.kind === "file").reduce((n, e) => n + (e.size ?? 0), 0);
  const extCounts = (() => {
    const m = new Map<string, number>();
    for (const e of baseList) {
      if (e.kind !== "file") continue;
      const ext = e.name.includes(".") ? e.name.slice(e.name.lastIndexOf(".") + 1).toLowerCase() : t("拡張子なし");
      m.set(ext, (m.get(ext) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  })();

  /* ---------- per-OS file dresses (2026-12-09) ----------
   * All state and behaviour stays here; apps/FilesDress.tsx only
   * presents it in each shell theme's real file app layout. */
  const copyContent = () => {
    if (textContent === null) return;
    void navigator.clipboard?.writeText(textContent);
    setCopiedMsg(t("内容をコピーしました"));
  };
  const downloadContent = () => {
    if (textContent === null || !selected) return;
    const url = URL.createObjectURL(new Blob([textContent], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = selected.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const model: FilesModel = {
    supported,
    phone,
    hasRoot: !!root,
    rootName,
    awaitingResume: !!savedDir && !root,
    savedDirName: savedDir?.name ?? "",
    isDemo: !root && !savedDir,
    status,
    shown,
    totalSize,
    fmtSize,
    kindOf,
    selected,
    onSelect: (e) => void select(e),
    onClearSelection: () => setSelected(null),
    onOpenFolder: () => void openFolder(),
    onCreateFile: () => void createFile(),
    onCreateFolder: () => void createFolder(),
    onResumeSaved: () => void resumeSaved(),
    nameQuery,
    onSetNameQuery: setNameQuery,
    kindFilter,
    onSetKindFilter: setKindFilter,
    favOnly,
    onToggleFavOnly: () => setFavOnly((v) => !v),
    sortKey,
    onSetSortKey: setSortKey,
    favorites,
    favoriteEntries: favorites
      .map((p) => baseList.find((e) => e.path === p))
      .filter((e): e is Entry => !!e),
    onToggleFav: toggleFav,
    recents: recentFiles
      .map((p) => baseList.find((e) => e.path === p))
      .filter((e): e is Entry => !!e),
    extCounts,
    onExtFilter: (ext) => setNameQuery(`.${ext}`),
    copiedMsg,
    textContent,
    onEditText: (v) => {
      setTextContent(v);
      setDirty(true);
    },
    imageUrl,
    dirty,
    selectedEditable: !!selected?.fileHandle,
    onSave: () => void save(),
    onSaveAs: () => void saveAs(),
    fontSize,
    onSetFontSize: setFontSize,
    showLines,
    onToggleShowLines: () => setShowLines((v) => !v),
    wrapText,
    onToggleWrapText: () => setWrapText((v) => !v),
    onCopyContent: copyContent,
    onDownloadContent: downloadContent,
    byteLen,
  };

  if (cb || theme === "chromeos" || theme === "androidtab") return <GoogleFilesWideDress m={model} />;
  if (theme === "android") return <GoogleFilesDress m={model} />;
  if (theme === "iphone") return <IphoneFilesDress m={model} />;
  if (theme === "ios") return <IpadFilesDress m={model} />;
  if (theme === "macos") return <FinderDress m={model} />;
  if (theme === "ubuntu") return <NautilusDress m={model} />;
  return <ExplorerDress m={model} />;
}
