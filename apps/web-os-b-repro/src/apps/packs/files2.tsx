import { useCallback, useEffect, useRef, useState } from "react";
import { BTN, BTN2, H, IN, LBL, ROOT } from "./shared";
import {
  formatBytes,
  newFileId,
  trashClear,
  trashList,
  trashRemove,
  vfsFileBlob,
  vfsFileBytes,
  vfsFileSize,
  vfsList,
  vfsMoveToTrash,
  vfsPut,
  type TrashItem,
  type VFile,
} from "../../lib/vfs";
import { createZip, extractZipEntry, listZipEntries, type ZipEntry } from "../../lib/zip";
import { postNotification } from "../../lib/notify";
import { saveBlob } from "../../lib/download";
import { usePhoneLayout } from "../../lib/phoneLayout";

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/* ================= 仮想ファイル ================= */

export function VFilesApp() {
  const phone = usePhoneLayout();
  const [files, setFiles] = useState<VFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editFolder, setEditFolder] = useState("");
  const [editContent, setEditContent] = useState("");
  const [query, setQuery] = useState("");
  const [newName, setNewName] = useState("");
  const [newFolder, setNewFolder] = useState("ドキュメント");
  const [newContent, setNewContent] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  // Selected file is a binary payload (browser download mirrored in as
  // base64): its content is not editable text, so the editor switches
  // to a preview + note and 保存 only renames / moves it.
  const [editBinary, setEditBinary] = useState(false);
  const [binaryUrl, setBinaryUrl] = useState<string | null>(null);
  const binaryUrlRef = useRef<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const list = await vfsList();
      setFiles(list);
      setError(null);
    } catch (e) {
      setError(`読み込みに失敗しました: ${errMsg(e)}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const select = (f: VFile) => {
    setSelectedId(f.id);
    setEditName(f.name);
    setEditFolder(f.folder);
    setNotice(null);
    if (binaryUrlRef.current) {
      URL.revokeObjectURL(binaryUrlRef.current);
      binaryUrlRef.current = null;
    }
    setBinaryUrl(null);
    if (f.encoding === "base64") {
      setEditBinary(true);
      setEditContent("");
      if ((f.mime ?? "").startsWith("image/")) {
        const url = URL.createObjectURL(vfsFileBlob(f));
        binaryUrlRef.current = url;
        setBinaryUrl(url);
      }
    } else {
      setEditBinary(false);
      setEditContent(f.content);
    }
  };

  const create = async () => {
    const name = newName.trim();
    if (!name) {
      setNotice("ファイル名を入力してください");
      return;
    }
    try {
      await vfsPut({
        id: newFileId(),
        name,
        folder: newFolder.trim() || "ドキュメント",
        content: newContent,
        updatedAt: Date.now(),
      });
      setNewName("");
      setNewContent("");
      setNotice(`「${name}」を作成しました`);
      await reload();
    } catch (e) {
      setNotice(`作成に失敗しました: ${errMsg(e)}`);
    }
  };

  const saveEdit = async () => {
    if (!selectedId) return;
    const name = editName.trim();
    if (!name) {
      setNotice("ファイル名を入力してください");
      return;
    }
    try {
      if (editBinary) {
        // Rename / move only: the binary payload is carried over as-is.
        const orig = files.find((f) => f.id === selectedId);
        if (!orig) return;
        await vfsPut({
          id: selectedId,
          name,
          folder: editFolder.trim() || "ドキュメント",
          content: orig.content,
          ...(orig.encoding ? { encoding: orig.encoding } : {}),
          ...(orig.mime ? { mime: orig.mime } : {}),
          updatedAt: Date.now(),
        });
      } else {
        await vfsPut({
          id: selectedId,
          name,
          folder: editFolder.trim() || "ドキュメント",
          content: editContent,
          updatedAt: Date.now(),
        });
      }
      setNotice("保存しました");
      await reload();
    } catch (e) {
      setNotice(`保存に失敗しました: ${errMsg(e)}`);
    }
  };

  const remove = async (f: VFile) => {
    try {
      // Atomic move (see lib/vfs): if this throws, the file has NOT been
      // deleted — it is still in the list below, untouched.
      await vfsMoveToTrash(f.id);
      if (selectedId === f.id) setSelectedId(null);
      setNotice(`「${f.name}」をゴミ箱へ移動しました`);
      await reload();
    } catch (e) {
      setNotice(`ゴミ箱への移動に失敗しました（「${f.name}」はそのまま残っています）: ${errMsg(e)}`);
    }
  };

  const download = (f: VFile) => {
    // Binary payloads come back out byte-exact with their real type.
    saveBlob(vfsFileBlob(f), f.name);
  };

  const onImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      await vfsPut({
        id: newFileId(),
        name: file.name,
        folder: "インポート",
        content: text,
        updatedAt: Date.now(),
      });
      setNotice(`「${file.name}」をインポートしました`);
      await reload();
    } catch (err) {
      setNotice(`インポートに失敗しました: ${errMsg(err)}`);
    }
  };

  const filtered = files.filter((f) =>
    f.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const totalSize = files.reduce((a, f) => a + vfsFileSize(f), 0);
  const folders = new Map<string, VFile[]>();
  for (const f of filtered) {
    const arr = folders.get(f.folder) ?? [];
    arr.push(f);
    folders.set(f.folder, arr);
  }

  return (
    <div className={ROOT}>
      <div className={H}>📁 仮想ファイル</div>
      <p className="text-sm text-slate-300">
        この端末の中だけに保存されるファイル置き場です。ブラウザでダウンロードしたファイルは
        「ダウンロード」フォルダに自動で入ります。合計 {files.length} 件 /{" "}
        {formatBytes(totalSize)}
      </p>
      {loading && <p className="text-sm text-slate-400">読み込み中…</p>}
      {error && (
        <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>
      )}
      {notice && (
        <div className="rounded bg-slate-800 px-3 py-2 text-sm text-slate-200">{notice}</div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={IN}
          placeholder="名前で検索"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className={BTN2} onClick={() => importRef.current?.click()}>
          .txt をインポート
        </button>
        <input ref={importRef} type="file" accept=".txt,text/plain" className="hidden" onChange={(e) => void onImport(e)} />
        <button className={BTN2} onClick={() => void reload()}>
          再読み込み
        </button>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          {!loading && filtered.length === 0 && (
            <p className="text-sm text-slate-400">
              {files.length === 0 ? "ファイルがまだありません。下のフォームから作成できます。" : "検索に一致するファイルがありません。"}
            </p>
          )}
          {[...folders.entries()].map(([folder, items]) => (
            <div key={folder} className="flex flex-col gap-1">
              <div className="text-xs font-semibold text-slate-400">📂 {folder}</div>
              {items.map((f) => (
                <div
                  key={f.id}
                  className={`flex flex-wrap items-center gap-2 rounded px-2 py-1.5 text-sm ${
                    f.id === selectedId ? "bg-sky-900/60" : "bg-slate-800/60"
                  }`}
                >
                  <button className="min-w-0 flex-1 truncate text-left" onClick={() => select(f)}>
                    <span className="font-medium">{f.name}</span>{" "}
                    <span className="text-xs text-slate-400">
                      {formatBytes(vfsFileSize(f))} /{" "}
                      {new Date(f.updatedAt).toLocaleString("ja-JP")}
                    </span>
                  </button>
                  <button className={BTN2} onClick={() => download(f)}>
                    DL
                  </button>
                  <button
                    className="rounded bg-red-800 px-2 py-1 text-xs text-white hover:bg-red-700"
                    onClick={() => void remove(f)}
                  >
                    削除
                  </button>
                </div>
              ))}
            </div>
          ))}
        </div>

        <div className={`flex flex-col gap-3 ${phone && selectedId ? "-order-1" : ""}`}>
          {selectedId ? (
            <div className="flex flex-col gap-2 rounded bg-slate-800/60 p-3">
              <div className="text-sm font-semibold">編集</div>
              <label className={LBL}>
                名前
                <input className={IN} value={editName} onChange={(e) => setEditName(e.target.value)} />
              </label>
              <label className={LBL}>
                フォルダ
                <input className={IN} value={editFolder} onChange={(e) => setEditFolder(e.target.value)} />
              </label>
              {editBinary ? (
                <div className="flex flex-col gap-2">
                  <span className={LBL}>内容（バイナリファイル）</span>
                  {binaryUrl ? (
                    <div className="flex items-center justify-center overflow-auto rounded bg-black/30 p-2">
                      <img src={binaryUrl} alt={editName} className="max-h-64 max-w-full object-contain" />
                    </div>
                  ) : null}
                  <p className="text-xs text-slate-400">
                    ブラウザのダウンロードから自動で取り込まれたバイナリファイルです。内容の編集はできません（名前とフォルダは変更できます）。
                    一覧の「DL」ボタンで元のファイルを取り出せます。
                  </p>
                </div>
              ) : (
                <label className={LBL}>
                  内容
                  <textarea
                    className={`${IN} min-h-40 font-mono`}
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                  />
                </label>
              )}
              <div className="flex gap-2">
                <button className={BTN} onClick={() => void saveEdit()}>
                  保存
                </button>
                <button className={BTN2} onClick={() => setSelectedId(null)}>
                  閉じる
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-400">ファイルを選ぶとここで内容を編集できます。</p>
          )}

          <div className="flex flex-col gap-2 rounded bg-slate-800/60 p-3">
            <div className="text-sm font-semibold">新規作成</div>
            <label className={LBL}>
              名前
              <input
                className={IN}
                placeholder="例: メモ.txt"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </label>
            <label className={LBL}>
              フォルダ
              <input className={IN} value={newFolder} onChange={(e) => setNewFolder(e.target.value)} />
            </label>
            <label className={LBL}>
              内容
              <textarea
                className={`${IN} min-h-24 font-mono`}
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
              />
            </label>
            <button className={BTN} onClick={() => void create()}>
              作成
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ================= ゴミ箱 ================= */

export function TrashApp() {
  const [items, setItems] = useState<TrashItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setItems(await trashList());
    } catch {
      /* keep whatever is on screen */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const fn = () => void reload();
    window.addEventListener("webos-trash-changed", fn);
    return () => window.removeEventListener("webos-trash-changed", fn);
  }, [reload]);

  const restore = async (item: TrashItem) => {
    try {
      // Restore first, then drop the trash entry: if the restore write
      // fails, the item stays in the trash and nothing is lost.
      await vfsPut({
        id: item.id,
        name: item.name,
        folder: item.folder,
        content: item.content,
        ...(item.encoding ? { encoding: item.encoding } : {}),
        ...(item.mime ? { mime: item.mime } : {}),
        updatedAt: Date.now(),
      });
      await trashRemove(item.id);
      await reload();
      setNotice(`「${item.name}」を復元しました`);
    } catch (e) {
      setNotice(`復元に失敗しました: ${errMsg(e)}`);
    }
  };

  const deleteForever = async (item: TrashItem) => {
    try {
      await trashRemove(item.id);
      await reload();
      setConfirmDeleteId(null);
      setNotice(`「${item.name}」を完全に削除しました`);
    } catch (e) {
      setNotice(`完全削除に失敗しました: ${errMsg(e)}`);
    }
  };

  const emptyAll = async () => {
    try {
      await trashClear();
      await reload();
      setConfirmEmpty(false);
      setNotice("ゴミ箱を空にしました");
    } catch (e) {
      setNotice(`ゴミ箱を空にできませんでした: ${errMsg(e)}`);
    }
  };

  const totalSize = items.reduce((a, i) => a + vfsFileSize(i), 0);

  return (
    <div className={ROOT}>
      <div className={H}>🗑️ ゴミ箱</div>
      <p className="text-sm text-slate-300">
        削除した仮想ファイルがここに入ります。復元すると「仮想ファイル」に戻ります。
      </p>
      <p className="rounded bg-slate-800 px-3 py-2 text-xs text-slate-300">
        ※ ゴミ箱はユーザーごとに分かれていて、他のユーザーには見えません。大きなファイルもそのまま入ります。
      </p>
      {loading && <p className="text-sm text-slate-400">読み込み中…</p>}
      {notice && (
        <div className="rounded bg-slate-800 px-3 py-2 text-sm text-slate-200">{notice}</div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>
          {items.length} 件 / 合計 {formatBytes(totalSize)}
        </span>
        {items.length > 0 &&
          (confirmEmpty ? (
            <>
              <span className="text-amber-300">本当に全て完全に削除しますか？</span>
              <button className="rounded bg-red-600 px-3 py-1.5 text-sm text-white" onClick={() => void emptyAll()}>
                空にする
              </button>
              <button className={BTN2} onClick={() => setConfirmEmpty(false)}>
                キャンセル
              </button>
            </>
          ) : (
            <button className="rounded bg-red-800 px-3 py-1.5 text-sm text-white hover:bg-red-700" onClick={() => setConfirmEmpty(true)}>
              全て空にする
            </button>
          ))}
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-slate-400">ゴミ箱は空です。</p>
      ) : (
        <div className="flex flex-col gap-1">
          {items.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center gap-2 rounded bg-slate-800/60 px-2 py-1.5 text-sm">
              <div className="min-w-0 flex-1">
                <span className="font-medium">{item.name}</span>{" "}
                <span className="text-xs text-slate-400">
                  📂 {item.folder} / {formatBytes(vfsFileSize(item))} / 削除:{" "}
                  {new Date(item.deletedAt).toLocaleString("ja-JP")}
                </span>
              </div>
              <button className={BTN} onClick={() => void restore(item)}>
                復元
              </button>
              {confirmDeleteId === item.id ? (
                <>
                  <button className="rounded bg-red-600 px-2 py-1 text-xs text-white" onClick={() => void deleteForever(item)}>
                    本当に削除
                  </button>
                  <button className={BTN2} onClick={() => setConfirmDeleteId(null)}>
                    やめる
                  </button>
                </>
              ) : (
                <button
                  className="rounded bg-red-800 px-2 py-1 text-xs text-white hover:bg-red-700"
                  onClick={() => setConfirmDeleteId(item.id)}
                >
                  完全削除
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ================= ZIPツール ================= */

interface PickedFile {
  name: string;
  data: Uint8Array;
}

export function ZipToolApp() {
  const [picked, setPicked] = useState<PickedFile[]>([]);
  const [zipName, setZipName] = useState("archive.zip");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [zipBytes, setZipBytes] = useState<Uint8Array | null>(null);
  const [zipFileName, setZipFileName] = useState("");
  const [entries, setEntries] = useState<ZipEntry[]>([]);
  const createRef = useRef<HTMLInputElement>(null);
  const openRef = useRef<HTMLInputElement>(null);

  const onPickCreate = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    e.target.value = "";
    if (!list || list.length === 0) return;
    try {
      const added: PickedFile[] = [];
      for (const f of Array.from(list)) {
        added.push({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) });
      }
      setPicked((p) => [...p, ...added]);
      setError(null);
    } catch (err) {
      setError(`ファイルの読み込みに失敗しました: ${errMsg(err)}`);
    }
  };

  const addAllVfs = async () => {
    try {
      const vfs = await vfsList();
      if (vfs.length === 0) {
        setNotice("仮想ファイルがありません");
        return;
      }
      const added = vfs.map((f) => ({
        name: `${f.folder}/${f.name}`,
        // Binary payloads go in as their real bytes, not base64 text.
        data: vfsFileBytes(f),
      }));
      setPicked((p) => [...p, ...added]);
      setNotice(`仮想ファイル ${added.length} 件を追加しました`);
      setError(null);
    } catch (err) {
      setError(`仮想ファイルの読み込みに失敗しました: ${errMsg(err)}`);
    }
  };

  const makeZip = async () => {
    if (picked.length === 0) {
      setError("ZIP に入れるファイルがありません");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const blob = await createZip(picked);
      const name = zipName.trim().endsWith(".zip") ? zipName.trim() : `${zipName.trim() || "archive"}.zip`;
      saveBlob(blob, name);
      postNotification("ZIPツール", "ZIP を作成しました", `${name}（${picked.length} ファイル）`);
      setNotice(`${name} をダウンロードしました`);
    } catch (err) {
      setError(`ZIP の作成に失敗しました: ${errMsg(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const onOpenZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const list = listZipEntries(bytes);
      setZipBytes(bytes);
      setZipFileName(file.name);
      setEntries(list);
      setError(null);
      setNotice(`${file.name}: ${list.length} 件のエントリ`);
    } catch (err) {
      setZipBytes(null);
      setEntries([]);
      setError(`ZIP を開けませんでした: ${errMsg(err)}`);
    }
  };

  const saveEntryToVfs = async (entry: ZipEntry) => {
    if (!zipBytes) return;
    try {
      const data = await extractZipEntry(zipBytes, entry);
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(data);
      } catch {
        setError(`「${entry.name}」はテキストとして解釈できないバイナリのようです。仮想ファイルには保存できません（ダウンロードは可能です）。`);
        return;
      }
      if (text.includes("\u0000")) {
        setError(`「${entry.name}」はバイナリデータのようです。仮想ファイルには保存できません（ダウンロードは可能です）。`);
        return;
      }
      const base = entry.name.split("/").filter(Boolean).pop() ?? entry.name;
      await vfsPut({
        id: newFileId(),
        name: base,
        folder: "ZIP展開",
        content: text,
        updatedAt: Date.now(),
      });
      setNotice(`「${base}」を仮想ファイルに保存しました`);
      setError(null);
    } catch (err) {
      setError(`展開に失敗しました: ${errMsg(err)}`);
    }
  };

  const downloadEntry = async (entry: ZipEntry) => {
    if (!zipBytes) return;
    try {
      const data = await extractZipEntry(zipBytes, entry);
      const base = entry.name.split("/").filter(Boolean).pop() ?? entry.name;
      saveBlob(new Blob([data as BlobPart], { type: "application/octet-stream" }), base);
    } catch (err) {
      setError(`ダウンロードに失敗しました: ${errMsg(err)}`);
    }
  };

  return (
    <div className={ROOT}>
      <div className={H}>🗜️ ZIPツール</div>
      {error && <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {notice && <div className="rounded bg-slate-800 px-3 py-2 text-sm text-slate-200">{notice}</div>}

      <div className="flex flex-col gap-2 rounded bg-slate-800/60 p-3">
        <div className="text-sm font-semibold">ZIP を作る</div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} onClick={() => createRef.current?.click()}>
            ファイルを選ぶ（複数可）
          </button>
          <input ref={createRef} type="file" multiple className="hidden" onChange={(e) => void onPickCreate(e)} />
          <button className={BTN2} onClick={() => void addAllVfs()}>
            仮想ファイルの全件を追加
          </button>
        </div>
        {picked.length === 0 ? (
          <p className="text-sm text-slate-400">まだファイルが追加されていません。</p>
        ) : (
          <div className="flex flex-col gap-1">
            {picked.map((p, i) => (
              <div key={`${p.name}-${i}`} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  {p.name} <span className="text-xs text-slate-400">{formatBytes(p.data.length)}</span>
                </span>
                <button
                  className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100"
                  onClick={() => setPicked((prev) => prev.filter((_, j) => j !== i))}
                >
                  除外
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <label className={LBL}>
            ZIP ファイル名
            <input className={IN} value={zipName} onChange={(e) => setZipName(e.target.value)} />
          </label>
          <button className={BTN} disabled={busy} onClick={() => void makeZip()}>
            {busy ? "作成中…" : "ZIP を作成してダウンロード"}
          </button>
          {picked.length > 0 && (
            <button className={BTN2} onClick={() => setPicked([])}>
              リストをクリア
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded bg-slate-800/60 p-3">
        <div className="text-sm font-semibold">ZIP を開く</div>
        <div>
          <button className={BTN2} onClick={() => openRef.current?.click()}>
            .zip ファイルを選ぶ
          </button>
          <input ref={openRef} type="file" accept=".zip,application/zip" className="hidden" onChange={(e) => void onOpenZip(e)} />
        </div>
        {zipBytes && (
          <>
            <p className="text-sm text-slate-300">
              {zipFileName}（{entries.length} 件）
            </p>
            {entries.length === 0 ? (
              <p className="text-sm text-slate-400">エントリがありません。</p>
            ) : (
              <div className="flex flex-col gap-1">
                {entries.map((entry, i) => (
                  <div key={`${entry.name}-${i}`} className="flex flex-wrap items-center gap-2 rounded bg-slate-900/60 px-2 py-1.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">
                      {entry.name}{" "}
                      <span className="text-xs text-slate-400">
                        圧縮後 {formatBytes(entry.compressedSize)} / 展開後 {formatBytes(entry.size)}
                      </span>
                    </span>
                    {!entry.name.endsWith("/") && (
                      <>
                        <button className={BTN2} onClick={() => void saveEntryToVfs(entry)}>
                          仮想ファイルへ保存
                        </button>
                        <button className={BTN2} onClick={() => void downloadEntry(entry)}>
                          ダウンロード
                        </button>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
