import { useCallback, useEffect, useRef, useState } from "react";
import {
  ensureDirWritePermission,
  loadDownloadDirHandle,
  saveDownloadDirHandle,
} from "../lib/fsHandles";
import { usePhoneLayout } from "../lib/phoneLayout";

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

const DEMO: Entry[] = [
  { path: "Documents", name: "Documents", kind: "directory", depth: 0 },
  { path: "Documents/hello.txt", name: "hello.txt", kind: "file", depth: 1, size: 42, lastModified: Date.now() },
  { path: "Pictures", name: "Pictures", kind: "directory", depth: 0 },
  { path: "readme.md", name: "readme.md", kind: "file", depth: 0, size: 128, lastModified: Date.now() },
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
      ? "「フォルダを開く」で実フォルダを選んでください（読み書きモード）"
      : "このブラウザは File System Access API に未対応です（Chrome専用機能）。下はデモ表示です。",
  );
  const [selected, setSelected] = useState<Entry | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const objectUrl = useRef<string | null>(null);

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
          `保存済みフォルダ「${dir.name}」を開けませんでした（移動・削除された可能性があります）。「フォルダを開く」で選び直してください`,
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
          await restoreDir(dir, `📂 前回のフォルダ「${dir.name}」を復元しました`);
        }
      } else if (!cancelled && !rootRef.current) {
        setSavedDir(dir);
        setStatus(
          `前回のフォルダ「${dir.name}」が保存されています。「再開」を押すと権限を確認して開きます`,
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
      setStatus("書き込み権限が許可されませんでした");
      return;
    }
    await restoreDir(savedDir, `📂 前回のフォルダ「${savedDir.name}」を再開しました`);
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
          ? `📂 ${dir.name} を開きました（ブラウザのダウンロード保存先にも設定しました）`
          : `📂 ${dir.name} を開きました`,
      );
    } catch {
      setStatus("フォルダ選択がキャンセルされました");
    }
  };

  const ensureWritePermission = async (handle: FileSystemHandle): Promise<boolean> => {
    const opts = { mode: "readwrite" } as const;
    if ((await handle.queryPermission(opts)) === "granted") return true;
    return (await handle.requestPermission(opts)) === "granted";
  };

  const select = async (entry: Entry) => {
    setSelected(entry);
    setDirty(false);
    setTextContent(null);
    if (objectUrl.current) {
      URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
    }
    setImageUrl(null);
    if (entry.kind !== "file" || !entry.fileHandle) return;
    try {
      const file = await entry.fileHandle.getFile();
      if (TEXT_EXT.test(entry.name) || file.type.startsWith("text/")) {
        setTextContent(await file.text());
      } else if (IMG_EXT.test(entry.name) || file.type.startsWith("image/")) {
        const url = URL.createObjectURL(file);
        objectUrl.current = url;
        setImageUrl(url);
      }
    } catch {
      setStatus("ファイルの読み取りに失敗しました");
    }
  };

  const save = async () => {
    if (!selected?.fileHandle || textContent === null) return;
    try {
      if (!(await ensureWritePermission(selected.fileHandle as unknown as FileSystemHandle))) {
        setStatus("書き込み権限が許可されませんでした");
        return;
      }
      const writable = await selected.fileHandle.createWritable();
      await writable.write(textContent);
      await writable.close();
      setDirty(false);
      setStatus(`💾 ${selected.name} を実ファイルへ保存しました`);
      if (root) await refresh(root);
    } catch (e) {
      setStatus(`保存に失敗: ${e instanceof Error ? e.message : String(e)}`);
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
      setStatus("💾 新しいファイルへ保存しました");
      if (root) await refresh(root);
    } catch {
      setStatus("名前を付けて保存がキャンセルされました");
    }
  };

  const createFile = async () => {
    if (!root) return;
    const name = window.prompt("新しいファイル名", "new-file.txt");
    if (!name) return;
    try {
      if (!(await ensureWritePermission(root as unknown as FileSystemHandle))) {
        setStatus("書き込み権限が許可されませんでした");
        return;
      }
      const fh = await root.getFileHandle(name, { create: true });
      const writable = await fh.createWritable();
      await writable.write("");
      await writable.close();
      await refresh(root);
      setStatus(`📄 ${name} を作成しました`);
    } catch (e) {
      setStatus(`作成に失敗: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const createFolder = async () => {
    if (!root) return;
    const name = window.prompt("新しいフォルダ名", "new-folder");
    if (!name) return;
    try {
      if (!(await ensureWritePermission(root as unknown as FileSystemHandle))) {
        setStatus("書き込み権限が許可されませんでした");
        return;
      }
      await root.getDirectoryHandle(name, { create: true });
      await refresh(root);
      setStatus(`📁 ${name} を作成しました`);
    } catch (e) {
      setStatus(`作成に失敗: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const shown = root ? entries : savedDir ? [] : DEMO;

  return (
    <div className="flex h-full flex-col bg-slate-900 text-slate-100">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 p-2">
        <button
          className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-medium hover:bg-sky-500 disabled:opacity-40"
          onClick={openFolder}
          disabled={!supported}
        >
          📂 フォルダを開く
        </button>
        <button className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20 disabled:opacity-40" onClick={createFile} disabled={!root}>
          ＋ ファイル
        </button>
        <button className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20 disabled:opacity-40" onClick={createFolder} disabled={!root}>
          ＋ フォルダ
        </button>
        {savedDir && !root && (
          <button
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium hover:bg-emerald-500"
            onClick={() => void resumeSaved()}
          >
            ↩ 前回のフォルダ「{savedDir.name}」を再開
          </button>
        )}
        {rootName && <span className="text-sm font-medium">{rootName}</span>}
        <span className="ml-auto truncate text-xs text-slate-400">{status}</span>
      </div>

      <div className="flex min-h-0 flex-1">
        <ul
          className={
            phone
              ? selected
                ? "hidden"
                : "min-w-0 flex-1 overflow-y-auto p-1"
              : "w-72 shrink-0 overflow-y-auto border-r border-white/10 p-1"
          }
        >
          {shown.map((e) => (
            <li key={e.path}>
              <button
                className={`flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-[13px] ${
                  selected?.path === e.path ? "bg-sky-600/60" : "hover:bg-white/5"
                }`}
                style={{ paddingLeft: `${8 + e.depth * 16}px` }}
                onClick={() => void select(e)}
              >
                <span>{e.kind === "directory" ? "📁" : "📄"}</span>
                <span className="min-w-0 flex-1 truncate">{e.name}</span>
                <span className="shrink-0 text-[11px] text-slate-500">{e.kind === "file" ? fmtSize(e.size) : ""}</span>
              </button>
            </li>
          ))}
          {shown.length === 0 && (
            <li className="p-2 text-xs text-slate-500">
              {savedDir && !root
                ? "前回のフォルダが保存されています。上の「再開」ボタンで開けます。"
                : "空のフォルダです"}
            </li>
          )}
        </ul>

        <div className={`min-w-0 flex-1 flex-col ${phone && !selected ? "hidden" : "flex"}`}>
          {phone && selected && (
            <div className="border-b border-white/10 p-2">
              <button
                className="rounded-lg bg-white/10 px-3 py-2 text-sm text-slate-100 hover:bg-white/20"
                onClick={() => setSelected(null)}
              >
                ‹ 一覧に戻る
              </button>
            </div>
          )}
          {!selected && (
            <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-slate-500">
              左の一覧からファイルを選ぶとプレビューが出ます。
              <br />
              テキストは編集して実ファイルへ保存できます（削除機能は安全のため付けていません）。
            </div>
          )}
          {selected && (
            <>
              <div className="border-b border-white/10 px-3 py-2 text-xs text-slate-400">
                <span className="text-sm font-medium text-slate-100">{selected.path}</span>
                {" · "}
                {selected.kind}
                {selected.size !== undefined && ` · ${fmtSize(selected.size)}`}
                {selected.lastModified !== undefined &&
                  ` · 更新 ${new Date(selected.lastModified).toLocaleString()}`}
              </div>
              {textContent !== null ? (
                <>
                  <textarea
                    className="flex-1 resize-none bg-transparent p-3 font-mono text-[13px] leading-relaxed outline-none"
                    value={textContent}
                    onChange={(e) => {
                      setTextContent(e.target.value);
                      setDirty(true);
                    }}
                    readOnly={!selected.fileHandle}
                  />
                  <div className="flex gap-2 border-t border-white/10 p-2">
                    <button
                      className="rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-medium hover:bg-emerald-500 disabled:opacity-40"
                      onClick={save}
                      disabled={!dirty || !selected.fileHandle}
                    >
                      💾 上書き保存{dirty ? " *" : ""}
                    </button>
                    <button className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20" onClick={saveAs}>
                      名前を付けて保存
                    </button>
                  </div>
                </>
              ) : imageUrl ? (
                <div className="flex flex-1 items-center justify-center overflow-auto bg-black/30 p-3">
                  <img src={imageUrl} alt={selected.name} className="max-h-full max-w-full object-contain" />
                </div>
              ) : (
                selected.kind === "file" && (
                  <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
                    この形式はプレビュー未対応です（メタ情報のみ表示）
                  </div>
                )
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
