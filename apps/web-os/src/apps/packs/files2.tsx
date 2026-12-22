import { useCallback, useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal, AppHeader, Tabs, Switch, SEL } from "./shared";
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
  vfsListVersions,
  vfsMoveToTrash,
  vfsPut,
  vfsRestoreVersion,
  type TrashItem,
  type VFile,
  type VFileVersion,
} from "../../lib/vfs";
import {
  FILE_LABELS,
  MAX_TAGS_PER_FILE,
  cleanTag,
  fileMetaOf,
  labelDef,
  pruneFileMeta,
  setFileLabel,
  setFileTags,
  useFileMetaMap,
} from "../../lib/fileMeta";
import {
  buildFileLink,
  fileLinkQrInfo,
  importWosFile,
  payloadFromLinkText,
} from "../../lib/fileLink";
import QrView from "../../components/QrView";
import { crc32, createZip, extractZipEntry, listZipEntries, type ZipEntry } from "../../lib/zip";
import { setVfsDragData } from "../../lib/vfsDrop";
import { openVfsFile } from "../../lib/openWith";
import {
  fsAccessSupported,
  listLocalEntries,
  loadMountedDir,
  mountedPermission,
  openLocalFile,
  sendLocalFileToLinux,
  type LocalEntry,
} from "../../lib/localFs";
import { pickAndSaveDownloadDir } from "../../lib/fsHandles";
import { postNotification } from "../../lib/notify";
import { playSfx } from "../../lib/sfx";
import { saveBlob } from "../../lib/download";
import { usePhoneLayout } from "../../lib/phoneLayout";

import { t } from "../../lib/i18n";
import "../i18n/pack-files2";
import { subscribeVault } from "../../lib/dataVault";
import { SELECT_VFILE_EVENT, takePendingVFile } from "../../lib/contentIntent";
import { VaultUnlockBanner } from "../../components/VaultUnlock";
import { I18nText } from "../../components/I18nText";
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
const [newFolder, setNewFolder] = useState(t("ドキュメント"));
const [newContent, setNewContent] = useState("");
const [notice, setNotice] = useState<string | null>(null);
const importRef = useRef<HTMLInputElement>(null);
const importAnyRef = useRef<HTMLInputElement>(null);
const [editBinary, setEditBinary] = useState(false);
const [binaryUrl, setBinaryUrl] = useState<string | null>(null);
const binaryUrlRef = useRef<string | null>(null);

// B09追加
const [sortMode, setSortMode] = useLocal<"name" | "sizeDesc" | "updatedDesc" | "updatedAsc">("webos.vfiles.sort", "name");
const [folderFilter, setFolderFilter] = useState<string>("");
const [searchContent, setSearchContent] = useState(false);
const [favorites, setFavorites] = useLocal<string[]>("webos.vfiles.favorites", []);
const [favOnly, setFavOnly] = useState(false);
// Wave 11 (W11-2/3/5): file tags + colour labels (lib/fileMeta
// sidecar), version history and hand-off links.
const metaMap = useFileMetaMap();
const [tagFilter, setTagFilter] = useState("");
const [labelFilter, setLabelFilter] = useState("");
const [tagInput, setTagInput] = useState("");
const [versions, setVersions] = useState<VFileVersion[]>([]);
const [confirmVersionId, setConfirmVersionId] = useState<string | null>(null);
const [shareUrl, setShareUrl] = useState<string | null>(null);
// Wave 12 (W12-6): QR display for the hand-off link.
const [showShareQr, setShowShareQr] = useState(false);
const [linkImportText, setLinkImportText] = useState("");
const [checkedIds, setCheckedIds] = useState<string[]>([]);
const [bulkFolder, setBulkFolder] = useState("");
const [findText, setFindText] = useState("");
const [replaceText, setReplaceText] = useState("");
const [lastTrashed, setLastTrashed] = useState<{ id: string; name: string} | null>(null);
const [copied, setCopied] = useState(false);

const reload = useCallback(async () => {
try {
const list = await vfsList();
setFiles(list);
setError(null);
// Wave 11: drop sidecar meta for files that no longer exist.
pruneFileMeta(new Set(list.map((f) => f.id)));
} catch (e) {
setError(t("読み込みに失敗しました: {msg}", { msg: errMsg(e)}));
} finally {
setLoading(false);
}
}, []);

const refreshVersions = useCallback(async (fileId: string) => {
try {
setVersions(await vfsListVersions(fileId));
} catch {
setVersions([]);
}
}, []);

useEffect(() => {
void reload();
}, [reload]);

// Reload when the data vault locks/unlocks: contents appear or
// seal themselves accordingly (2026-12-13).
useEffect(() => subscribeVault(() => void reload()), [reload]);

// Wave 10 A1: Spotlight content search deep-link — open the
// file's folder with the file selected.
useEffect(() => {
const apply = (id: string | null) => {
if (!id) return;
const f = files.find((x) => x.id === id);
if (f) {
setFolderFilter(f.folder);
setSelectedId(f.id);
}
};
apply(takePendingVFile());
const onEvt = (e: Event) => apply((e as CustomEvent<string>).detail);
window.addEventListener(SELECT_VFILE_EVENT, onEvt);
return () => window.removeEventListener(SELECT_VFILE_EVENT, onEvt);
}, [files]);

// Wave 9: the mounted local folder (File Manager / Browser pick
// it via lib/fsHandles) as one more "place" next to the VFS
// folders. Files are read through the handle via lib/localFs —
// never copied into the VFS. Permission re-requests happen only
// from the click handlers below (user gesture), per fsHandles.
const [localState, setLocalState] = useState<"unsupported" | "none" | "prompt" | "granted">("none");
const [localName, setLocalName] = useState("");
const [localEntries, setLocalEntries] = useState<LocalEntry[]>([]);
const [localNotice, setLocalNotice] = useState<string | null>(null);

const refreshLocal = useCallback(async () => {
if (!fsAccessSupported) {
setLocalState("unsupported");
return;
}
const dir = await loadMountedDir();
if (!dir) {
setLocalState("none");
return;
}
setLocalName(dir.name);
if ((await mountedPermission(false)) !== "granted") {
setLocalState("prompt");
setLocalEntries([]);
return;
}
try {
setLocalEntries(await listLocalEntries());
setLocalState("granted");
} catch (e) {
setLocalNotice(t("ローカルフォルダを読み込めませんでした: {msg}", { msg: errMsg(e)}));
setLocalState("prompt");
}
}, []);

useEffect(() => {
void refreshLocal();
}, [refreshLocal]);

const connectLocal = async () => {
if ((await mountedPermission(true)) === "granted") {
setLocalNotice(null);
await refreshLocal();
} else {
setLocalNotice(t("ローカルフォルダの権限が許可されませんでした"));
}
};

const pickLocal = async () => {
try {
const dir = await pickAndSaveDownloadDir();
setLocalName(dir.name);
setLocalNotice(null);
await refreshLocal();
} catch {
/* picker cancelled */
}
};

const openLocal = async (path: string) => {
if ((await mountedPermission(true)) !== "granted") {
setLocalNotice(t("ローカルフォルダの権限が許可されませんでした"));
return;
}
await openLocalFile(path);
};

const select = (f: VFile) => {
setSelectedId(f.id);
setEditName(f.name);
setEditFolder(f.folder);
setNotice(null);
setShareUrl(null);
setTagInput("");
setConfirmVersionId(null);
setVersions([]);
if (f.encoding !== "base64" && !f.locked) void refreshVersions(f.id);
if (binaryUrlRef.current) {
URL.revokeObjectURL(binaryUrlRef.current);
binaryUrlRef.current = null;
}
setBinaryUrl(null);
if (f.encoding === "base64") {
setEditBinary(true);
setEditContent("");
if ((f.mime?? "").startsWith("image/")) {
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
setNotice(t("ファイル名を入力してください"));
return;
}
try {
await vfsPut({
id: newFileId(),
name,
folder: newFolder.trim() || t("ドキュメント"),
content: newContent,
updatedAt: Date.now(),
});
setNewName("");
setNewContent("");
setNotice(t("「{name}」を作成しました", { name}));
await reload();
} catch (e) {
setNotice(t("作成に失敗しました: {msg}", { msg: errMsg(e)}));
}
};

const applyTemplate = (kind: string) => {
if (kind === "memo") {
setNewName(t("メモ.txt"));
setNewContent(t("\n・\n・\n"));
} else if (kind === "meeting") {
setNewName(t("議事録.txt"));
setNewContent(t("日時:\n参加者:\n議題:\n決定事項:\n宿題:\n"));
} else if (kind === "diary") {
setNewName(t("日記.txt"));
setNewContent(`${new Date().toLocaleDateString("ja-JP")}\n\n`);
} else if (kind === "todo") {
setNewName(t("やること.txt"));
setNewContent(t("□ \n□ \n□ \n"));
}
};

const saveEdit = async () => {
if (!selectedId) return;
const name = editName.trim();
if (!name) {
setNotice(t("ファイル名を入力してください"));
return;
}
try {
if (editBinary) {
const orig = files.find((f) => f.id === selectedId);
if (!orig) return;
await vfsPut({
id: selectedId,
name,
folder: editFolder.trim() || t("ドキュメント"),
content: orig.content,
...(orig.encoding? { encoding: orig.encoding}: {}),
...(orig.mime? { mime: orig.mime}: {}),
updatedAt: Date.now(),
});
} else {
await vfsPut({
id: selectedId,
name,
folder: editFolder.trim() || t("ドキュメント"),
content: editContent,
updatedAt: Date.now(),
});
}
setNotice(t("保存しました"));
await reload();
// Saving a changed text file captures the previous content
// as a version inside vfsPut — refresh the history list.
if (!editBinary) void refreshVersions(selectedId);
} catch (e) {
setNotice(t("保存に失敗しました: {msg}", { msg: errMsg(e)}));
}
};

// Wave 11: restore one captured version. The lib captures the
// current content as a new version first, so this is undoable.
const restoreVersion = async (v: VFileVersion) => {
if (!selectedId) return;
try {
await vfsRestoreVersion(selectedId, v.id);
setConfirmVersionId(null);
setNotice(t("版を戻しました（今の内容も版として残してあります）"));
await reload();
const cur = files.find((f) => f.id === selectedId);
if (cur) select({ ...cur, content: v.content });
void refreshVersions(selectedId);
} catch (e) {
setNotice(t("版を戻せませんでした: {msg}", { msg: errMsg(e)}));
}
};

// Wave 11: build a hand-off link for the selected file.
const makeShareLink = () => {
const f = files.find((x) => x.id === selectedId);
if (!f) return;
setShowShareQr(false);
const res = buildFileLink(f);
if (res.ok) {
setShareUrl(res.url);
} else {
setShareUrl(null);
setNotice(
res.reason === "binary"
? t("バイナリファイルはリンクで渡せません")
: res.reason === "locked"
? t("暗号化されているファイルはリンクで渡せません")
: res.reason === "too-large"
? t("大きすぎるためリンクに載せられません")
: t("リンクを作成できませんでした"),
);
}
};

const copyShareUrl = async () => {
if (!shareUrl) return;
try {
await navigator.clipboard.writeText(shareUrl);
setNotice(t("渡すリンクをコピーしました"));
} catch {
setNotice(t("コピーに失敗しました。リンク欄から手でコピーしてください"));
}
};

// Wave 11: import a file from a pasted hand-off link.
const importFromLink = async () => {
const payload = payloadFromLinkText(linkImportText);
if (!payload) {
setNotice(t("リンクを読み取れませんでした。形式が違うか、壊れています"));
return;
}
try {
const file = await importWosFile(payload);
setLinkImportText("");
setNotice(t("「{name}」を受け取りました", { name: file.name}));
await reload();
} catch (e) {
setNotice(t("受け取りに失敗しました: {msg}", { msg: errMsg(e)}));
}
};

const remove = async (f: VFile) => {
try {
await vfsMoveToTrash(f.id);
if (selectedId === f.id) setSelectedId(null);
setCheckedIds((prev) => prev.filter((id) => id!== f.id));
setLastTrashed({ id: f.id, name: f.name});
setNotice(t("「{name}」をゴミ箱へ移動しました", { name: f.name}));
await reload();
} catch (e) {
setNotice(t("ゴミ箱への移動に失敗しました（「{name}」はそのまま残っています）: {msg}", { name: f.name, msg: errMsg(e)}));
}
};

const undoTrash = async () => {
if (!lastTrashed) return;
try {
const items = await trashList();
const item = items.find((i) => i.id === lastTrashed.id);
if (!item) {
setNotice(t("ゴミ箱に対象が見つかりませんでした"));
return;
}
await vfsPut({
id: item.id,
name: item.name,
folder: item.folder,
content: item.content,
...(item.encoding? { encoding: item.encoding}: {}),
...(item.mime? { mime: item.mime}: {}),
updatedAt: Date.now(),
});
await trashRemove(item.id);
setLastTrashed(null);
setNotice(t("「{name}」を復元しました", { name: item.name}));
await reload();
} catch (e) {
setNotice(t("復元に失敗しました: {msg}", { msg: errMsg(e)}));
}
};

const duplicate = async (f: VFile) => {
try {
await vfsPut({
id: newFileId(),
name: t("{name}のコピー", { name: f.name}),
folder: f.folder,
content: f.content,
...(f.encoding? { encoding: f.encoding}: {}),
...(f.mime? { mime: f.mime}: {}),
updatedAt: Date.now(),
});
setNotice(t("「{name}」を複製しました", { name: f.name}));
await reload();
} catch (e) {
setNotice(t("複製に失敗しました: {msg}", { msg: errMsg(e)}));
}
};

const toggleFav = (id: string) =>
setFavorites((prev) => (prev.includes(id)? prev.filter((x) => x!== id): [...prev, id]));

const download = (f: VFile) => {
saveBlob(vfsFileBlob(f), f.name);
};

const downloadZipOf = async (targets: VFile[], zipName: string) => {
if (targets.length === 0) return;
try {
const blob = await createZip(targets.map((f) => ({ name: `${f.folder}/${f.name}`, data: vfsFileBytes(f)})));
saveBlob(blob, zipName);
setNotice(t("{count}件をZIPでダウンロードしました", { count: targets.length}));
} catch (e) {
setNotice(t("ZIPの作成に失敗しました: {msg}", { msg: errMsg(e)}));
}
};

const bulkTrash = async () => {
let ok = 0;
for (const id of checkedIds) {
try {
await vfsMoveToTrash(id);
ok++;
} catch {
/* 失敗したものは残る */
}
}
if (selectedId && checkedIds.includes(selectedId)) setSelectedId(null);
setCheckedIds([]);
setNotice(t("{count}件をゴミ箱へ移動しました", { count: ok}));
await reload();
};

const bulkMove = async () => {
const dest = bulkFolder.trim();
if (!dest) {
setNotice(t("移動先フォルダを入力してください"));
return;
}
for (const f of files.filter((x) => checkedIds.includes(x.id))) {
await vfsPut({...f, folder: dest, updatedAt: Date.now()});
}
setNotice(t("{count}件を「{folder}」へ移動しました", { count: checkedIds.length, folder: dest}));
setCheckedIds([]);
await reload();
};

const onImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
const list = e.target.files;
e.target.value = "";
if (!list || list.length === 0) return;
try {
let n = 0;
for (const file of Array.from(list)) {
const text = await file.text();
await vfsPut({
id: newFileId(),
name: file.name,
folder: t("インポート"),
content: text,
updatedAt: Date.now(),
});
n++;
}
setNotice(t("{count}件をインポートしました", { count: n}));
await reload();
} catch (err) {
setNotice(t("インポートに失敗しました: {msg}", { msg: errMsg(err)}));
}
};

const onImportAny = async (e: React.ChangeEvent<HTMLInputElement>) => {
const list = e.target.files;
e.target.value = "";
if (!list || list.length === 0) return;
try {
let n = 0;
for (const file of Array.from(list)) {
const bytes = new Uint8Array(await file.arrayBuffer());
let bin = "";
const CHUNK = 0x8000;
for (let i = 0; i < bytes.length; i += CHUNK) {
bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
}
await vfsPut({
id: newFileId(),
name: file.name,
folder: t("インポート"),
content: btoa(bin),
encoding: "base64",
mime: file.type || "application/octet-stream",
updatedAt: Date.now(),
});
n++;
}
setNotice(t("{count}件をインポートしました", { count: n}));
await reload();
} catch (err) {
setNotice(t("インポートに失敗しました: {msg}", { msg: errMsg(err)}));
}
};

const copyContent = async () => {
try {
await navigator.clipboard.writeText(editContent);
setCopied(true);
window.setTimeout(() => setCopied(false), 1500);
} catch {
setNotice(t("クリップボードへのコピーに失敗しました"));
}
};

const doReplaceAll = () => {
if (!findText) return;
const count = editContent.split(findText).length - 1;
setEditContent(editContent.split(findText).join(replaceText));
setNotice(t("{count}件を置換しました", { count}));
};

const q = query.trim().toLowerCase();
const filtered = files.filter((f) => {
if (favOnly &&!favorites.includes(f.id)) return false;
if (folderFilter && f.folder!== folderFilter) return false;
// Wave 11: tag / colour-label filters.
const fm = fileMetaOf(metaMap, f.id);
if (tagFilter &&!fm.tags.includes(tagFilter)) return false;
if (labelFilter && fm.label!== labelFilter) return false;
if (!q) return true;
if (f.name.toLowerCase().includes(q)) return true;
if (fm.tags.some((tg) => tg.toLowerCase().includes(q))) return true;
const ld = labelDef(fm.label);
if (ld && ld.name.toLowerCase().includes(q)) return true;
if (searchContent && f.encoding!== "base64" && f.content.toLowerCase().includes(q)) return true;
return false;
});
const allTags = [...new Set(files.flatMap((f) => fileMetaOf(metaMap, f.id).tags))].sort();
const selectedFile = files.find((f) => f.id === selectedId) ?? null;
const selectedMeta = selectedFile? fileMetaOf(metaMap, selectedFile.id): null;
const sortedFiltered = filtered.slice().sort((a, b) => {
const fa = favorites.includes(a.id)? 0: 1;
const fb = favorites.includes(b.id)? 0: 1;
if (fa!== fb) return fa - fb;
if (sortMode === "sizeDesc") return vfsFileSize(b) - vfsFileSize(a);
if (sortMode === "updatedDesc") return b.updatedAt - a.updatedAt;
if (sortMode === "updatedAsc") return a.updatedAt - b.updatedAt;
return a.name.localeCompare(b.name);
});
const totalSize = files.reduce((a, f) => a + vfsFileSize(f), 0);
const folderNames = [...new Set(files.map((f) => f.folder))].sort();
const folders = new Map<string, VFile[]>();
for (const f of sortedFiltered) {
const arr = folders.get(f.folder)?? [];
arr.push(f);
folders.set(f.folder, arr);
}
const textStats =!editBinary
? {
chars: editContent.length,
lines: editContent === ""? 0: editContent.split("\n").length,
words: editContent.trim() === ""? 0: editContent.trim().split(/\s+/).length,
}
: null;
const checkedFiles = files.filter((f) => checkedIds.includes(f.id));
const filteredSize = sortedFiltered.reduce((a, f) => a + vfsFileSize(f), 0);
const allVisibleChecked = sortedFiltered.length > 0 && sortedFiltered.every((f) => checkedIds.includes(f.id));
const toggleSelectVisible = (checked: boolean) =>
setCheckedIds((prev) =>
checked
? [...new Set([...prev, ...sortedFiltered.map((f) => f.id)])]
: prev.filter((id) => !sortedFiltered.some((f) => f.id === id)),
);

return (
<div className={ROOT}>
<VaultUnlockBanner />
<div className="flex flex-wrap items-center gap-2">
<AppHeader title={t("仮想ファイル")} />
<span className="rounded-full bg-sky-900/70 px-2.5 py-1 text-xs">{files.length} {t("件 /")}{formatBytes(totalSize)}</span>
<span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs">{t("フォルダ {count}個", { count: folderNames.length})}</span>
<span className="rounded-full bg-amber-900/70 px-2.5 py-1 text-xs">{t("お気に入り {count}件", { count: favorites.filter((id) => files.some((f) => f.id === id)).length})}</span>
</div>
<p className="text-sm text-slate-600 dark:text-slate-300">
{t("この端末の中だけに保存されるファイル置き場です。ブラウザでダウンロードしたファイルは 「ダウンロード」フォルダに自動で入ります。")}</p>
{loading && <p className="text-sm text-slate-500 dark:text-slate-400">{t("読み込み中…")}</p>}
{error && (
<div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>
)}
{notice && (
<div className="flex flex-wrap items-center gap-2 rounded bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm text-slate-200">
<span className="flex-1">{notice}</span>
{lastTrashed && (
<button className={BTN2} onClick={() => void undoTrash()}>
{t("元に戻す")}</button>
)}
</div>
)}
<div className="flex flex-wrap items-center gap-2">
<input
className={`${IN} min-w-40 flex-1`}
placeholder={t("名前で検索")}
value={query}
onChange={(e) => setQuery(e.target.value)}
/>
<label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
<Switch checked={searchContent} onChange={(v) => setSearchContent(v)} />
{t("本文も検索")}
</label>
<select
className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-1.5 text-sm text-slate-100 ring-1 ring-slate-300 dark:ring-slate-700"
value={sortMode}
onChange={(e) => setSortMode(e.target.value as typeof sortMode)}
aria-label={t("並び替え")}
>
<option value="name">{t("名前順")}</option>
<option value="sizeDesc">{t("サイズが大きい順")}</option>
<option value="updatedDesc">{t("更新が新しい順")}</option>
<option value="updatedAsc">{t("更新が古い順")}</option>
</select>
<button className={BTN2} onClick={() => importRef.current?.click()}>
{t(".txt をインポート")}</button>
<input ref={importRef} type="file" accept=".txt,text/plain" multiple className="hidden" onChange={(e) => void onImport(e)} />
<button className={BTN2} onClick={() => importAnyRef.current?.click()}>
{t("ファイルをそのまま取り込む")}</button>
<input ref={importAnyRef} type="file" multiple className="hidden" onChange={(e) => void onImportAny(e)} />
<button className={BTN2} onClick={() => void downloadZipOf(files, "vfiles-all.zip")}>
{t("全件をZIPで保存")}</button>
<button className={BTN2} onClick={() => void reload()}>
{t("再読み込み")}</button>
</div>
<div className="flex flex-wrap gap-1">
<button className={`rounded-full px-2.5 py-1 text-xs ${!folderFilter &&!favOnly? "bg-sky-600 text-white": "bg-slate-100 dark:bg-slate-800 text-slate-200"}`} onClick={() => { setFolderFilter(""); setFavOnly(false);}}>
{t("すべて")}
</button>
<button className={`rounded-full px-2.5 py-1 text-xs ${favOnly? "bg-amber-600 text-white": "bg-slate-100 dark:bg-slate-800 text-slate-200"}`} onClick={() => setFavOnly((v) =>!v)}>
{<I18nText jp={"お気に入りだけ"} />}
</button>
{folderNames.map((fn) => (
<button
key={fn}
className={`rounded-full px-2.5 py-1 text-xs ${folderFilter === fn? "bg-sky-600 text-white": "bg-slate-100 dark:bg-slate-800 text-slate-200"}`}
onClick={() => setFolderFilter(folderFilter === fn? "": fn)}
>
<LucideGlyph name="folder-open" size={13} /> {fn}（{files.filter((f) => f.folder === fn).length}）
</button>
))}
</div>
{(allTags.length > 0 || files.some((f) => fileMetaOf(metaMap, f.id).label)) && (
<div className="flex flex-wrap items-center gap-1">
<span className="text-xs text-slate-500 dark:text-slate-400">{t("ラベル:")}</span>
<button className={`rounded-full px-2.5 py-1 text-xs ${!labelFilter? "bg-sky-600 text-white": "bg-slate-100 dark:bg-slate-800 text-slate-200"}`} onClick={() => setLabelFilter("")}>
{t("すべて")}
</button>
{FILE_LABELS.map((ld) => {
const n = files.filter((f) => fileMetaOf(metaMap, f.id).label === ld.id).length;
if (n === 0) return null;
return (
<button key={ld.id} className={`rounded-full px-2.5 py-1 text-xs ${labelFilter === ld.id? "bg-sky-600 text-white": "bg-slate-100 dark:bg-slate-800 text-slate-200"}`} onClick={() => setLabelFilter(labelFilter === ld.id? "": ld.id)}>
<span className="mr-1 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ backgroundColor: ld.color }} />
{ld.name}（{n}）
</button>
);
})}
{allTags.length > 0 && (
<>
<span className="ml-2 text-xs text-slate-500 dark:text-slate-400">{t("タグ:")}</span>
{allTags.map((tg) => (
<button key={tg} className={`rounded-full px-2.5 py-1 text-xs ${tagFilter === tg? "bg-sky-600 text-white": "bg-slate-100 dark:bg-slate-800 text-slate-200"}`} onClick={() => setTagFilter(tagFilter === tg? "": tg)}>
#{tg}（{files.filter((f) => fileMetaOf(metaMap, f.id).tags.includes(tg)).length}）
</button>
))}
</>
)}
</div>
)}
<div className="flex flex-wrap items-center gap-2">
<input
className={`${IN} min-w-40 flex-1`}
placeholder={t("渡すリンクを貼り付けて取り込む")}
value={linkImportText}
onChange={(e) => setLinkImportText(e.target.value)}
aria-label={t("渡すリンクの取り込み")}
/>
<button className={`${BTN2} min-h-10`} onClick={() => void importFromLink()}>
{t("リンクから取り込む")}</button>
</div>

<div className="flex flex-col gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
<div className="flex flex-wrap items-center gap-2">
<span className="text-sm font-semibold"><LucideGlyph name="folder-open" size={14} /> {t("ローカルフォルダ")}{localName? `（${localName}）`: ""}</span>
{localState === "none" && (
<button className={BTN2} onClick={() => void pickLocal()}>
{t("フォルダを選ぶ")}</button>
)}
{localState === "prompt" && (
<button className={BTN2} onClick={() => void connectLocal()}>
{t("権限を確認して開く")}</button>
)}
{localState === "granted" && (
<button className={BTN2} onClick={() => void refreshLocal()}>
{t("再読み込み")}</button>
)}
</div>
{localState === "unsupported" && (
<p className="text-xs text-slate-500 dark:text-slate-400">{t("このブラウザは File System Access API に未対応のため、ローカルフォルダは使えません")}</p>
)}
{localState === "none" && (
<p className="text-xs text-slate-500 dark:text-slate-400">{t("フォルダがまだ選ばれていません。「フォルダを選ぶ」から実フォルダを選んでください")}</p>
)}
{localNotice && <p className="text-xs text-red-500 dark:text-red-300">{localNotice}</p>}
{localState === "granted" && localEntries.length === 0 && (
<p className="text-xs text-slate-500 dark:text-slate-400">{t("ファイルがまだありません。下のフォームから作成できます。")}</p>
)}
{localState === "granted" &&
localEntries.map((e) =>
e.kind === "directory"? (
<div key={e.path} className="text-xs font-semibold text-slate-500 dark:text-slate-400" style={{ paddingLeft: e.depth * 16 }}>
<LucideGlyph name="folder-open" size={12} /> {e.name}
</div>
): (
<div
key={e.path}
className="flex flex-wrap items-center gap-2 rounded-lg bg-white/40 px-2 py-1 text-sm dark:bg-slate-900/40"
style={{ marginLeft: e.depth * 16 }}
>
<span className="min-w-0 flex-1 truncate" title={e.path}>
{e.name}{" "}
<span className="text-xs text-slate-500 dark:text-slate-400">
{e.size !== undefined? formatBytes(e.size): ""}
{e.lastModified? ` / ${new Date(e.lastModified).toLocaleString("ja-JP")}`: ""}
</span>
</span>
<button className={BTN2} onClick={() => void openLocal(e.path)} title={t("対応アプリで開く")}>
{t("開く")}</button>
<button className={BTN2} onClick={() => void sendLocalFileToLinux(e.path)}>
{t("LinuxのDownloadsへ送る")}</button>
</div>
),
)}
</div>

{checkedIds.length > 0 && (
<div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/80 p-2 ring-1 ring-sky-800">
<span className="text-sm">{t("{count}件を選択中", { count: checkedIds.length})}</span>
<input className={IN} placeholder={t("移動先フォルダ")} value={bulkFolder} onChange={(e) => setBulkFolder(e.target.value)} />
<button className={BTN2} onClick={() => void bulkMove()}>
{t("まとめて移動")}</button>
<button className={BTN2} onClick={() => void downloadZipOf(checkedFiles, "vfiles-selected.zip")}>
{t("まとめてZIP保存")}</button>
<button className="rounded bg-red-800 px-3 py-1.5 text-sm text-white hover:bg-red-700" onClick={() => void bulkTrash()}>
{t("まとめてゴミ箱へ")}</button>
<button className={BTN2} onClick={() => setCheckedIds([])}>
{t("選択を解除")}</button>
</div>
)}

<div className="grid gap-3 md:grid-cols-2">
<div className="flex flex-col gap-2">
{!loading && filtered.length === 0 && (
<p className="text-sm text-slate-500 dark:text-slate-400">
{files.length === 0? t("ファイルがまだありません。下のフォームから作成できます。"): t("検索に一致するファイルがありません。")}
</p>
)}
{sortedFiltered.length > 0 && (
<div className="flex flex-wrap items-center gap-2">
<label className="flex flex-1 flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
<input type="checkbox" checked={allVisibleChecked} onChange={(e) => toggleSelectVisible(e.target.checked)} />
<span className="flex-1">{t("表示中を全て選択")}</span>
<span>{sortedFiltered.length} {t("件 /")}{formatBytes(filteredSize)}</span>
</label>
<button className={BTN2} onClick={() => void downloadZipOf(sortedFiltered, "vfiles-visible.zip")}>
{t("まとめてZIP保存")}</button>
</div>
)}
{[...folders.entries()].map(([folder, items]) => (
<div key={folder} className="flex flex-col gap-1">
<div className="text-xs font-semibold text-slate-500 dark:text-slate-400"><LucideGlyph name="folder-open" size={12} /> {folder}（{items.length}）</div>
{items.map((f) => (
<div
key={f.id}
draggable
onDragStart={(e) => setVfsDragData(e, f)}
title={t("対応アプリのウィンドウへドラッグすると、そのアプリで開きます")}
className={`flex flex-wrap items-center gap-2 rounded-lg px-2 py-1.5 text-sm ring-1 ${
f.id === selectedId? "bg-sky-900/60 ring-sky-700": "bg-slate-100 dark:bg-slate-800/60 ring-transparent"
}`}
>
<input
type="checkbox"
checked={checkedIds.includes(f.id)}
onChange={(e) => setCheckedIds((prev) => (e.target.checked? [...prev, f.id]: prev.filter((id) => id!== f.id)))}
aria-label={f.name}
/>
<button
className={favorites.includes(f.id)? "text-amber-400": "text-slate-500"}
onClick={() => toggleFav(f.id)}
aria-label={t("お気に入り")}
>
<LucideGlyph name="star" size={15} color="#f59e0b" />
</button>
<button className="min-w-0 flex-1 truncate text-left" onClick={() => select(f)} onDoubleClick={() => void openVfsFile(f.id)} title={t("対応アプリで開く")}>
<span className="font-medium">{f.name}</span>{" "}
<span className="rounded bg-slate-700 px-1 py-0.5 text-[10px] text-slate-200">{f.encoding === "base64"? t("バイナリ"): t("テキスト")}</span>{" "}
<span className="text-xs text-slate-500 dark:text-slate-400">
{formatBytes(vfsFileSize(f))} /{" "}
{new Date(f.updatedAt).toLocaleString("ja-JP")}
</span>
{(() => {
const fm = fileMetaOf(metaMap, f.id);
const ld = labelDef(fm.label);
if (!ld && fm.tags.length === 0) return null;
return (
<span className="flex flex-wrap gap-1">
{ld && (
<span className="rounded-full px-1.5 py-0.5 text-xs font-medium" style={{ backgroundColor: ld.color, color: ld.onColor }}>
{ld.name}
</span>
)}
{fm.tags.map((tg) => (
<span key={tg} className="rounded-full bg-slate-700 px-1.5 py-0.5 text-xs text-slate-100">
#{tg}
</span>
))}
</span>
);
})()}
</button>
<button className={BTN2} onClick={() => void openVfsFile(f.id)} title={t("対応アプリで開く")}>
{t("開く")}</button>
<button className={BTN2} onClick={() => void duplicate(f)}>
{t("複製")}</button>
<button className={BTN2} onClick={() => download(f)}>
DL
</button>
<button
className="rounded bg-red-800 px-2 py-1 text-xs text-white hover:bg-red-700"
onClick={() => void remove(f)}
>
{t("削除")}</button>
</div>
))}
</div>
))}
</div>

<div className={`flex flex-col gap-3 ${phone && selectedId? "-order-1": ""}`}>
{selectedId? (
<div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
<div className="text-sm font-semibold">{t("編集")}</div>
<label className={LBL}>
{t("名前")}<input className={IN} value={editName} onChange={(e) => setEditName(e.target.value)} />
</label>
<label className={LBL}>
{t("フォルダ")}<input className={IN} value={editFolder} onChange={(e) => setEditFolder(e.target.value)} list="vfiles-folder-list" />
<datalist id="vfiles-folder-list">
{folderNames.map((fn) => (
<option key={fn} value={fn} />
))}
</datalist>
</label>
{selectedFile && selectedMeta && (
<div className="flex flex-col gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/50 p-2 ring-1 ring-slate-300 dark:ring-slate-700/50">
<div>
<span className={LBL}>{t("色ラベル")}</span>
<div className="flex flex-wrap gap-1">
<button className={`min-h-10 rounded-full px-3 py-1.5 text-xs ${!selectedMeta.label? "bg-sky-600 text-white": "bg-slate-200 dark:bg-slate-700"}`} onClick={() => setFileLabel(selectedFile.id, null)}>
{t("なし")}
</button>
{FILE_LABELS.map((ld) => (
<button
key={ld.id}
className={`min-h-10 rounded-full px-3 py-1.5 text-xs font-medium ${selectedMeta.label === ld.id? "ring-2 ring-sky-400": ""}`}
style={{ backgroundColor: ld.color, color: ld.onColor }}
aria-pressed={selectedMeta.label === ld.id}
onClick={() => setFileLabel(selectedFile.id, selectedMeta.label === ld.id? null: ld.id)}
>
{ld.name}
</button>
))}
</div>
</div>
<div>
<span className={LBL}>{t("タグ（最大{max}個）", { max: MAX_TAGS_PER_FILE})}</span>
<div className="flex flex-wrap gap-1">
{selectedMeta.tags.map((tg) => (
<span key={tg} className="flex items-center gap-1 rounded-full bg-slate-700 px-2 py-1 text-xs text-slate-100">
#{tg}
<button
className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/20"
aria-label={t("タグ「{tag}」を外す", { tag: tg})}
onClick={() => setFileTags(selectedFile.id, selectedMeta.tags.filter((x) => x!== tg))}
>
<LucideGlyph name="x" size={13} />
</button>
</span>
))}
{selectedMeta.tags.length === 0 && (
<span className="text-xs text-slate-500 dark:text-slate-400">{t("タグはまだありません")}</span>
)}
</div>
<div className="mt-1 flex flex-wrap gap-2">
<input
className={`${IN} min-w-24 flex-1`}
placeholder={t("タグを入力")}
value={tagInput}
onChange={(e) => setTagInput(e.target.value)}
onKeyDown={(e) => {
if (e.key === "Enter") {
e.preventDefault();
const tg = cleanTag(tagInput);
if (tg &&!selectedMeta.tags.includes(tg) && selectedMeta.tags.length < MAX_TAGS_PER_FILE) {
setFileTags(selectedFile.id, [...selectedMeta.tags, tg]);
setTagInput("");
}
}
}}
/>
<button
className={`${BTN2} min-h-10`}
onClick={() => {
const tg = cleanTag(tagInput);
if (!tg) {
setNotice(t("タグを入力してください（{max}文字まで）", { max: 16}));
return;
}
if (selectedMeta.tags.includes(tg)) {
setNotice(t("そのタグはもう付いています"));
return;
}
if (selectedMeta.tags.length >= MAX_TAGS_PER_FILE) {
setNotice(t("タグは{max}個までです", { max: MAX_TAGS_PER_FILE}));
return;
}
setFileTags(selectedFile.id, [...selectedMeta.tags, tg]);
setTagInput("");
}}
>
{t("タグを追加")}
</button>
</div>
</div>
{!editBinary && (
<div>
<span className={LBL}>{t("渡すリンク")}</span>
{selectedFile.locked? (
<p className="text-xs text-slate-500 dark:text-slate-400">{t("暗号化されているファイルはリンクで渡せません")}</p>
): (
<>
<div className="flex flex-wrap gap-2">
<button className={`${BTN2} min-h-10`} onClick={makeShareLink}>
{t("渡すリンクを作る")}
</button>
{shareUrl && (
<button className={`${BTN2} min-h-10`} onClick={() => void copyShareUrl()}>
{t("リンクをコピー")}
</button>
)}
</div>
{shareUrl && (
<input className={`${IN} mt-1`} value={shareUrl} readOnly onFocus={(e) => e.target.select()} aria-label={t("渡すリンク")} />
)}
{shareUrl && (
<div className="mt-2">
<button className={`${BTN2} min-h-10`} onClick={() => setShowShareQr((v) => !v)} aria-expanded={showShareQr}>
{t("QRコードで渡す")}
</button>
{showShareQr && (() => {
const qrInfo = fileLinkQrInfo(shareUrl);
return qrInfo.fits ? (
<div className="mt-2 flex flex-col items-start gap-1.5">
<QrView text={shareUrl} />
<p className="text-xs text-slate-500 dark:text-slate-400">
{t("相手の端末のカメラで読み取ると、このファイルの受け取り確認が開きます。QRコードは小さいファイル専用です。")}
</p>
</div>
) : (
<p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
{t("このリンクは{bytes}バイトで、QRコードに入る上限（約{max}バイト）を超えているため、QRコードでは渡せません。上の「リンクをコピー」で渡してください。", { bytes: qrInfo.bytes, max: qrInfo.maxBytes })}
</p>
);
})()}
</div>
)}
<p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
{t("小さいテキストファイルの中身をリンクに載せて渡せます。リンクを開いた相手が受け取りを了承すると、その人のファイル置き場に入ります。")}
</p>
</>
)}
</div>
)}
{!editBinary && !selectedFile.locked && (
<div>
<span className={LBL}>{t("版の履歴")}</span>
{versions.length === 0? (
<p className="text-xs text-slate-500 dark:text-slate-400">{t("まだ版はありません。内容を変えて保存すると、前の内容がここに残ります。")}</p>
): (
<ul className="flex flex-col gap-1">
{versions.map((v) => (
<li key={v.id} className="flex flex-wrap items-center gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-xs">
<span className="flex-1">
{new Date(v.at).toLocaleString("ja-JP")} / {formatBytes(new Blob([v.content]).size)}
</span>
{confirmVersionId === v.id? (
<>
<span>{t("この版に戻しますか？")}</span>
<button className="min-h-10 rounded bg-rose-700 px-3 py-1.5 text-xs text-white hover:bg-rose-600" onClick={() => void restoreVersion(v)}>
{t("戻す")}
</button>
<button className={`${BTN2} min-h-10`} onClick={() => setConfirmVersionId(null)}>
{t("やめる")}
</button>
</>
): (
<button className={`${BTN2} min-h-10`} onClick={() => setConfirmVersionId(v.id)}>
{t("この版に戻す")}
</button>
)}
</li>
))}
</ul>
)}
</div>
)}
</div>
)}
{editBinary? (
<div className="flex flex-col gap-2">
<span className={LBL}>{t("内容（バイナリファイル）")}</span>
{binaryUrl? (
<div className="flex items-center justify-center overflow-auto rounded bg-black/30 p-2">
<img src={binaryUrl} alt={editName} className="max-h-64 max-w-full object-contain" />
</div>
): null}
<p className="text-xs text-slate-500 dark:text-slate-400">
{t("ブラウザのダウンロードから自動で取り込まれたバイナリファイルです。内容の編集はできません（名前とフォルダは変更できます）。 一覧の「DL」ボタンで元のファイルを取り出せます。")}</p>
</div>
): (
<>
<label className={LBL}>
{t("内容")}<textarea
className={`${IN} min-h-40 font-mono`}
value={editContent}
onChange={(e) => setEditContent(e.target.value)}
/>
</label>
{textStats && (
<div className="flex flex-wrap gap-1 text-xs text-slate-600 dark:text-slate-300">
<span className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-0.5">{t("{count}文字", { count: textStats.chars})}</span>
<span className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-0.5">{t("{count}行", { count: textStats.lines})}</span>
<span className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-0.5">{t("{count}単語", { count: textStats.words})}</span>
</div>
)}
<div className="flex flex-wrap items-center gap-2">
<input className={`${IN} min-w-24 flex-1`} placeholder={t("検索する文字")} value={findText} onChange={(e) => setFindText(e.target.value)} />
<input className={`${IN} min-w-24 flex-1`} placeholder={t("置換後の文字")} value={replaceText} onChange={(e) => setReplaceText(e.target.value)} />
<button className={BTN2} onClick={doReplaceAll}>
{t("すべて置換")}</button>
</div>
<div className="flex flex-wrap gap-2">
<button className={BTN2} onClick={() => void copyContent()}>
{copied? <I18nText jp={"コピーしました"} />: t("本文をコピー")}
</button>
<button
className={BTN2}
onClick={() => {
const orig = files.find((f) => f.id === selectedId);
if (orig) download(orig);
}}
>
{t("このファイルをダウンロード")}</button>
</div>
</>
)}
<div className="flex gap-2">
<button className={BTN} onClick={() => void saveEdit()}>
{t("保存")}</button>
<button className={BTN2} onClick={() => setSelectedId(null)}>
{t("閉じる")}</button>
</div>
</div>
): (
<p className="text-sm text-slate-500 dark:text-slate-400">{t("ファイルを選ぶとここで内容を編集できます。")}</p>
)}

<div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
<div className="text-sm font-semibold">{t("新規作成")}</div>
<div className="flex flex-wrap gap-1">
<span className="text-xs text-slate-500 dark:text-slate-400">{t("テンプレート:")}</span>
<button className={BTN2} onClick={() => applyTemplate("memo")}>{t("メモ")}</button>
<button className={BTN2} onClick={() => applyTemplate("meeting")}>{t("議事録")}</button>
<button className={BTN2} onClick={() => applyTemplate("diary")}>{t("日記")}</button>
<button className={BTN2} onClick={() => applyTemplate("todo")}>{t("やることリスト")}</button>
</div>
<label className={LBL}>
{t("名前")}<input
className={IN}
placeholder={t("例: メモ.txt")}
value={newName}
onChange={(e) => setNewName(e.target.value)}
/>
</label>
<label className={LBL}>
{t("フォルダ")}<input className={IN} value={newFolder} onChange={(e) => setNewFolder(e.target.value)} list="vfiles-folder-list" />
</label>
<label className={LBL}>
{t("内容")}<textarea
className={`${IN} min-h-24 font-mono`}
value={newContent}
onChange={(e) => setNewContent(e.target.value)}
/>
</label>
<div className="text-xs text-slate-500 dark:text-slate-400">{t("{count}文字", { count: newContent.length})}</div>
<button className={BTN} onClick={() => void create()}>
{t("作成")}</button>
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
  const [query, setQuery] = useState("");
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // B09追加
  const [sortMode, setSortMode] = useLocal<"deletedDesc" | "deletedAsc" | "name" | "sizeDesc">("webos.trash.sort", "deletedDesc");
  const [folderFilter, setFolderFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "text" | "binary">("all");
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [restoreFolder, setRestoreFolder] = useState("");
  const [autoclean, setAutoclean] = useLocal<{ enabled: boolean; days: number }>("webos.trash.autoclean", { enabled: false, days: 30 });
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [confirmVisibleDelete, setConfirmVisibleDelete] = useState(false);

  const reload = useCallback(async () => {
    try {
      let list = await trashList();
      // 自動整理: 有効な場合、保持日数を過ぎたものを完全削除する
      try {
        const raw = localStorage.getItem("webos.trash.autoclean");
        const cfg = raw ? (JSON.parse(raw) as { enabled: boolean; days: number }) : null;
        if (cfg?.enabled && cfg.days > 0) {
          const cutoff = Date.now() - cfg.days * 86400000;
          const expired = list.filter((i) => i.deletedAt < cutoff);
          for (const i of expired) await trashRemove(i.id);
          if (expired.length > 0) {
            list = await trashList();
            setNotice(t("保持期間を過ぎた{count}件を自動で完全削除しました", { count: expired.length }));
          }
        }
      } catch {
        /* 自動整理の失敗は一覧表示を止めない */
      }
      setItems(list);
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
      await vfsPut({
        id: item.id,
        name: item.name,
        folder: restoreFolder.trim() || item.folder,
        content: item.content,
        ...(item.encoding ? { encoding: item.encoding } : {}),
        ...(item.mime ? { mime: item.mime } : {}),
        updatedAt: Date.now(),
      });
      await trashRemove(item.id);
      await reload();
      setNotice(t("「{name}」を復元しました", { name: item.name }));
    } catch (e) {
      setNotice(t("復元に失敗しました: {msg}", { msg: errMsg(e) }));
    }
  };

  const bulkRestore = async (targets: TrashItem[]) => {
    let ok = 0;
    for (const item of targets) {
      try {
        await vfsPut({
          id: item.id,
          name: item.name,
          folder: restoreFolder.trim() || item.folder,
          content: item.content,
          ...(item.encoding ? { encoding: item.encoding } : {}),
          ...(item.mime ? { mime: item.mime } : {}),
          updatedAt: Date.now(),
        });
        await trashRemove(item.id);
        ok++;
      } catch {
        /* 失敗したものはゴミ箱に残る */
      }
    }
    setCheckedIds([]);
    await reload();
    setNotice(t("{count}件を復元しました", { count: ok }));
  };

  const bulkDelete = async () => {
    let ok = 0;
    for (const id of checkedIds) {
      try {
        await trashRemove(id);
        ok++;
      } catch {
        /* ignore */
      }
    }
    setCheckedIds([]);
    setConfirmBulkDelete(false);
    await reload();
    setNotice(t("{count}件を完全に削除しました", { count: ok }));
  };

  const deleteVisibleForever = async (targets: TrashItem[]) => {
    let ok = 0;
    for (const item of targets) {
      try {
        await trashRemove(item.id);
        ok++;
      } catch {
        /* ignore */
      }
    }
    setCheckedIds((prev) => prev.filter((id) => !targets.some((i) => i.id === id)));
    setConfirmVisibleDelete(false);
    await reload();
    setNotice(t("{count}件を完全に削除しました", { count: ok }));
  };

  const deleteForever = async (item: TrashItem) => {
    try {
      await trashRemove(item.id);
      await reload();
      setConfirmDeleteId(null);
      setNotice(t("「{name}」を完全に削除しました", { name: item.name }));
    } catch (e) {
      setNotice(t("完全削除に失敗しました: {msg}", { msg: errMsg(e) }));
    }
  };

  const emptyAll = async () => {
    try {
      await trashClear();
      playSfx("trash");
      await reload();
      setConfirmEmpty(false);
      setCheckedIds([]);
      setNotice(t("ゴミ箱を空にしました"));
    } catch (e) {
      setNotice(t("ゴミ箱を空にできませんでした: {msg}", { msg: errMsg(e) }));
    }
  };

  const exportManifest = () => {
    const head = "name,folder,size,deletedAt,type\n";
    const rows = items.map((i) =>
      [i.name, i.folder, String(vfsFileSize(i)), new Date(i.deletedAt).toISOString(), i.encoding === "base64" ? "binary" : "text"]
        .map((c) => `"${c.replace(/"/g, '""')}"`)
        .join(","),
    );
    saveBlob(new Blob([head + rows.join("\n")], { type: "text/csv" }), "trash-manifest.csv");
    setNotice(t("ゴミ箱の一覧をCSVで書き出しました"));
  };

  const totalSize = items.reduce((a, i) => a + vfsFileSize(i), 0);
  const folderNames = [...new Set(items.map((i) => i.folder))].sort();
  const oldest = items.length > 0 ? Math.min(...items.map((i) => i.deletedAt)) : null;
  const largest = items.length > 0 ? items.reduce((a, b) => (vfsFileSize(b) > vfsFileSize(a) ? b : a)) : null;
  const dupKeys = new Map<string, number>();
  for (const i of items) {
    const k = `${i.name}|${vfsFileSize(i)}`;
    dupKeys.set(k, (dupKeys.get(k) ?? 0) + 1);
  }
  const ageDays = (ts: number) => Math.max(0, Math.floor((Date.now() - ts) / 86400000));

  const q = query.trim().toLowerCase();
  const visible = items
    .filter((item) => {
      if (folderFilter && item.folder !== folderFilter) return false;
      if (typeFilter === "text" && item.encoding === "base64") return false;
      if (typeFilter === "binary" && item.encoding !== "base64") return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.folder.toLowerCase().includes(q)) return false;
      return true;
    })
    .slice()
    .sort((a, b) =>
      sortMode === "name"
        ? a.name.localeCompare(b.name)
        : sortMode === "sizeDesc"
          ? vfsFileSize(b) - vfsFileSize(a)
          : sortMode === "deletedAsc"
            ? a.deletedAt - b.deletedAt
            : b.deletedAt - a.deletedAt,
    );
  const previewItem = previewId ? items.find((i) => i.id === previewId) ?? null : null;

  return (
    <div className={ROOT}>
      <VaultUnlockBanner />
      <div className="flex flex-wrap items-center gap-2">
        <AppHeader title={t("ゴミ箱")} />
        <span className="rounded-full bg-sky-900/70 px-2.5 py-1 text-xs">{items.length} {t("件 / 合計")}{formatBytes(totalSize)}</span>
        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs">{t("フォルダ {count}個", { count: folderNames.length })}</span>
        {oldest !== null && (
          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs">{t("最古は{days}日前", { days: ageDays(oldest) })}</span>
        )}
        {largest && (
          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs">{t("最大: {name}（{size}）", { name: largest.name, size: formatBytes(vfsFileSize(largest)) })}</span>
        )}
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {t("削除した仮想ファイルがここに入ります。復元すると「仮想ファイル」に戻ります。")}</p>
      <p className="rounded bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
        {t("※ ゴミ箱はユーザーごとに分かれていて、他のユーザーには見えません。大きなファイルもそのまま入ります。")}</p>
      {loading && <p className="text-sm text-slate-500 dark:text-slate-400">{t("読み込み中…")}</p>}
      {notice && (
        <div className="rounded bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm text-slate-200">{notice}</div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {items.length > 0 &&
          (confirmEmpty ? (
            <>
              <span className="text-amber-300">{t("本当に全て完全に削除しますか？")}</span>
              <button className="rounded bg-red-600 px-3 py-1.5 text-sm text-white" onClick={() => void emptyAll()}>
                {t("空にする")}</button>
              <button className={BTN2} onClick={() => setConfirmEmpty(false)}>
                {t("キャンセル")}</button>
            </>
          ) : (
            <button className="rounded bg-red-800 px-3 py-1.5 text-sm text-white hover:bg-red-700" onClick={() => setConfirmEmpty(true)}>
              {t("全て空にする")}</button>
          ))}
        {items.length > 0 && (
          <>
            <button className={BTN2} onClick={() => void bulkRestore(visible)}>
              {t("表示中を全て復元")}</button>
            {visible.length > 0 &&
              (confirmVisibleDelete ? (
                <>
                  <button className="rounded bg-red-600 px-3 py-1.5 text-sm text-white" onClick={() => void deleteVisibleForever(visible)}>
                    {t("本当に削除")}</button>
                  <button className={BTN2} onClick={() => setConfirmVisibleDelete(false)}>
                    {t("やめる")}</button>
                </>
              ) : (
                <button className="rounded bg-red-800 px-3 py-1.5 text-sm text-white hover:bg-red-700" onClick={() => setConfirmVisibleDelete(true)}>
                  {t("表示中を全て完全削除")}</button>
              ))}
            <button className={BTN2} onClick={exportManifest}>
              {t("一覧をCSVで書き出し")}</button>
          </>
        )}
      </div>
      {items.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            className={`${IN} min-w-40 flex-1`}
            placeholder={t("名前で検索")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t("ゴミ箱内を検索")}
          />
          <select
            className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-1.5 text-sm text-slate-100 ring-1 ring-slate-300 dark:ring-slate-700"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as typeof sortMode)}
            aria-label={t("並び替え")}
          >
            <option value="deletedDesc">{t("削除が新しい順")}</option>
            <option value="deletedAsc">{t("削除が古い順")}</option>
            <option value="name">{t("名前順")}</option>
            <option value="sizeDesc">{t("サイズが大きい順")}</option>
          </select>
          <select
            className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-1.5 text-sm text-slate-100 ring-1 ring-slate-300 dark:ring-slate-700"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
            aria-label={t("種類で絞り込み")}
          >
            <option value="all">{t("全ての種類")}</option>
            <option value="text">{t("テキストのみ")}</option>
            <option value="binary">{t("バイナリのみ")}</option>
          </select>
          <input
            className={IN}
            placeholder={t("復元先フォルダ（空欄なら元の場所）")}
            value={restoreFolder}
            onChange={(e) => setRestoreFolder(e.target.value)}
          />
        </div>
      )}
      {items.length > 0 && (
        <div className="flex flex-wrap gap-1">
          <button className={`rounded-full px-2.5 py-1 text-xs ${!folderFilter ? "bg-sky-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-200"}`} onClick={() => setFolderFilter("")}>
            {t("すべて")}
          </button>
          {folderNames.map((fn) => (
            <button
              key={fn}
              className={`rounded-full px-2.5 py-1 text-xs ${folderFilter === fn ? "bg-sky-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-200"}`}
              onClick={() => setFolderFilter(folderFilter === fn ? "" : fn)}
            >
              <LucideGlyph name="folder-open" size={13} /> {fn}（{items.filter((i) => i.folder === fn).length}）
            </button>
          ))}
        </div>
      )}
      {checkedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/80 p-2 ring-1 ring-sky-800">
          <span className="text-sm">{t("{count}件を選択中", { count: checkedIds.length })}</span>
          <button className={BTN} onClick={() => void bulkRestore(items.filter((i) => checkedIds.includes(i.id)))}>
            {t("まとめて復元")}</button>
          {confirmBulkDelete ? (
            <>
              <button className="rounded bg-red-600 px-3 py-1.5 text-sm text-white" onClick={() => void bulkDelete()}>
                {t("本当に削除")}</button>
              <button className={BTN2} onClick={() => setConfirmBulkDelete(false)}>
                {t("やめる")}</button>
            </>
          ) : (
            <button className="rounded bg-red-800 px-3 py-1.5 text-sm text-white hover:bg-red-700" onClick={() => setConfirmBulkDelete(true)}>
              {t("まとめて完全削除")}</button>
          )}
          <button className={BTN2} onClick={() => setCheckedIds([])}>
            {t("選択を解除")}</button>
        </div>
      )}
      {items.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("ゴミ箱は空です。")}</p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に一致するファイルがありません")}</p>
      ) : (
        <div className="flex flex-col gap-1">
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={visible.length > 0 && visible.every((i) => checkedIds.includes(i.id))}
              onChange={(e) =>
                setCheckedIds((prev) =>
                  e.target.checked ? [...new Set([...prev, ...visible.map((i) => i.id)])] : prev.filter((id) => !visible.some((i) => i.id === id)),
                )
              }
            />
            {t("表示中を全て選択")}
          </label>
          {visible.map((item) => (
            <div key={item.id} className="flex flex-col gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/60 px-2 py-1.5 ring-1 ring-transparent">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={checkedIds.includes(item.id)}
                  onChange={(e) => setCheckedIds((prev) => (e.target.checked ? [...prev, item.id] : prev.filter((id) => id !== item.id)))}
                  aria-label={item.name}
                />
                <div className="min-w-0 flex-1">
                  <span className="font-medium">{item.name}</span>{" "}
                  <span className="rounded bg-slate-700 px-1 py-0.5 text-[10px] text-slate-200">{item.encoding === "base64" ? t("バイナリ") : t("テキスト")}</span>{" "}
                  {(dupKeys.get(`${item.name}|${vfsFileSize(item)}`) ?? 0) > 1 && (
                    <span className="rounded bg-amber-800 px-1 py-0.5 text-[10px] text-amber-100">{t("同名・同サイズあり")}</span>
                  )}{" "}
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    <LucideGlyph name="folder-open" size={12} /> {item.folder} / {formatBytes(vfsFileSize(item))} {t("/ 削除:")}{" "}
                    {new Date(item.deletedAt).toLocaleString("ja-JP")}（{t("{days}日前", { days: ageDays(item.deletedAt) })}）
                  </span>
                </div>
                <button className={BTN2} onClick={() => setPreviewId(previewId === item.id ? null : item.id)}>
                  {t("プレビュー")}</button>
                <button className={BTN2} onClick={() => saveBlob(vfsFileBlob(item), item.name)}>
                  {t("ダウンロード")}</button>
                <button className={BTN} onClick={() => void restore(item)}>
                  {t("復元")}</button>
                {confirmDeleteId === item.id ? (
                  <>
                    <button className="rounded bg-red-600 px-2 py-1 text-xs text-white" onClick={() => void deleteForever(item)}>
                      {t("本当に削除")}</button>
                    <button className={BTN2} onClick={() => setConfirmDeleteId(null)}>
                      {t("やめる")}</button>
                  </>
                ) : (
                  <button
                    className="rounded bg-red-800 px-2 py-1 text-xs text-white hover:bg-red-700"
                    onClick={() => setConfirmDeleteId(item.id)}
                  >
                    {t("完全削除")}</button>
                )}
              </div>
              {previewId === item.id &&
                (item.encoding === "base64" ? (
                  (item.mime ?? "").startsWith("image/") ? (
                    <div className="flex items-center justify-center overflow-auto rounded bg-black/30 p-2">
                      <img src={URL.createObjectURL(vfsFileBlob(item))} alt={item.name} className="max-h-48 max-w-full object-contain" />
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400">{t("バイナリファイルのためプレビューできません")}</p>
                  )
                ) : (
                  <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded bg-slate-100 dark:bg-slate-900/70 p-2 text-xs text-slate-200">{item.content.slice(0, 2000)}</pre>
                ))}
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
        <div className="text-sm font-semibold">{t("自動整理")}</div>
        <label className="flex items-center gap-2 text-sm text-slate-200">
          <input
            type="checkbox"
            checked={autoclean.enabled}
            onChange={(e) => setAutoclean((c) => ({ ...c, enabled: e.target.checked }))}
          />
          {t("保持期間を過ぎたファイルを自動で完全削除する")}
        </label>
        <label className={LBL}>
          {t("保持日数")}
          <span className="flex items-center gap-2">
            <input
              className={`${IN} max-w-24`}
              type="number"
              min={1}
              max={3650}
              value={autoclean.days}
              onChange={(e) => setAutoclean((c) => ({ ...c, days: Math.max(1, Number(e.target.value) || 1) }))}
            />
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("日を過ぎたものが対象です（ゴミ箱を開いたときに実行）")}</span>
          </span>
        </label>
      </div>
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
  const [zipName, setZipName] = useLocal("webos.ziptool.name", "archive.zip");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [zipBytes, setZipBytes] = useState<Uint8Array | null>(null);
  const [zipFileName, setZipFileName] = useState("");
  const [entries, setEntries] = useState<ZipEntry[]>([]);
  const createRef = useRef<HTMLInputElement>(null);
  const openRef = useRef<HTMLInputElement>(null);

  // B09追加
  const [prefix, setPrefix] = useLocal("webos.ziptool.prefix", "");
  const [saveToVfsAlso, setSaveToVfsAlso] = useState(false);
  const [textName, setTextName] = useState("");
  const [textContent, setTextContent] = useState("");
  const [renameIdx, setRenameIdx] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [vfsChoices, setVfsChoices] = useState<VFile[] | null>(null);
  const [vfsChecked, setVfsChecked] = useState<string[]>([]);
  const [entryQuery, setEntryQuery] = useState("");
  const [entrySort, setEntrySort] = useState<"name" | "sizeDesc" | "ratioDesc">("name");
  const [preview, setPreview] = useState<{ name: string; text: string | null; fullText: string | null; crc: string; size: number } | null>(null);
  const [copiedPreview, setCopiedPreview] = useState(false);

  const pickedTotal = picked.reduce((a, p) => a + p.data.length, 0);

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
      setError(t("ファイルの読み込みに失敗しました: {msg}", { msg: errMsg(err) }));
    }
  };

  const addTextFile = () => {
    const name = textName.trim();
    if (!name) {
      setError(t("ファイル名を入力してください"));
      return;
    }
    setPicked((p) => [...p, { name, data: new TextEncoder().encode(textContent) }]);
    setTextName("");
    setTextContent("");
    setError(null);
    setNotice(t("テキストファイルを追加しました"));
  };

  const dedupePicked = () => {
    setPicked((prev) => {
      const seen = new Set<string>();
      const out: PickedFile[] = [];
      for (const p of prev) {
        const k = `${p.name}|${p.data.length}`;
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(p);
      }
      setNotice(t("重複を取り除きました（{count}件）", { count: out.length }));
      return out;
    });
  };

  const addAllVfs = async () => {
    try {
      const vfs = await vfsList();
      if (vfs.length === 0) {
        setNotice(t("仮想ファイルがありません"));
        return;
      }
      const added = vfs.map((f) => ({
        name: `${f.folder}/${f.name}`,
        data: vfsFileBytes(f),
      }));
      setPicked((p) => [...p, ...added]);
      setNotice(t("仮想ファイル {count} 件を追加しました", { count: added.length }));
      setError(null);
    } catch (err) {
      setError(t("仮想ファイルの読み込みに失敗しました: {msg}", { msg: errMsg(err) }));
    }
  };

  const loadVfsChoices = async () => {
    try {
      setVfsChoices(await vfsList());
    } catch (err) {
      setError(t("仮想ファイルの読み込みに失敗しました: {msg}", { msg: errMsg(err) }));
    }
  };

  const addCheckedVfs = () => {
    if (!vfsChoices) return;
    const targets = vfsChoices.filter((f) => vfsChecked.includes(f.id));
    setPicked((p) => [...p, ...targets.map((f) => ({ name: `${f.folder}/${f.name}`, data: vfsFileBytes(f) }))]);
    setNotice(t("仮想ファイル {count} 件を追加しました", { count: targets.length }));
    setVfsChecked([]);
  };

  const makeZip = async () => {
    if (picked.length === 0) {
      setError(t("ZIP に入れるファイルがありません"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const pf = prefix.trim().replace(/^\/+|\/+$/g, "");
      const files = pf
        ? picked.map((p) => ({ ...p, name: p.name.startsWith(`${pf}/`) ? p.name : `${pf}/${p.name}` }))
        : picked;
      const blob = await createZip(files);
      const name = zipName.trim().endsWith(".zip") ? zipName.trim() : `${zipName.trim() || "archive"}.zip`;
      saveBlob(blob, name);
      if (saveToVfsAlso) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let bin = "";
        const CHUNK = 0x8000;
        for (let i = 0; i < bytes.length; i += CHUNK) {
          bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
        }
        await vfsPut({
          id: newFileId(),
          name,
          folder: t("ZIP作成"),
          content: btoa(bin),
          encoding: "base64",
          mime: "application/zip",
          updatedAt: Date.now(),
        });
      }
      postNotification(t("ZIPツール"), t("ZIP を作成しました"), t("{name}（{count} ファイル）", { name, count: picked.length }));
      setNotice(t("{name} をダウンロードしました", { name }));
    } catch (err) {
      setError(t("ZIP の作成に失敗しました: {msg}", { msg: errMsg(err) }));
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
      setPreview(null);
      setError(null);
      setNotice(t("{name}: {count} 件のエントリ", { name: file.name, count: list.length }));
    } catch (err) {
      setZipBytes(null);
      setEntries([]);
      setError(t("ZIP を開けませんでした: {msg}", { msg: errMsg(err) }));
    }
  };

  const saveEntryToVfs = async (entry: ZipEntry): Promise<boolean> => {
    if (!zipBytes) return false;
    const data = await extractZipEntry(zipBytes, entry);
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(data);
    } catch {
      return false;
    }
    if (text.includes("\u0000")) return false;
    const base = entry.name.split("/").filter(Boolean).pop() ?? entry.name;
    await vfsPut({
      id: newFileId(),
      name: base,
      folder: t("ZIP展開"),
      content: text,
      updatedAt: Date.now(),
    });
    return true;
  };

  const saveEntryToVfsUi = async (entry: ZipEntry) => {
    if (!zipBytes) return;
    try {
      const ok = await saveEntryToVfs(entry);
      if (!ok) {
        setError(t("「{name}」はテキストとして解釈できないバイナリのようです。仮想ファイルには保存できません（ダウンロードは可能です）。", { name: entry.name }));
        return;
      }
      const base = entry.name.split("/").filter(Boolean).pop() ?? entry.name;
      setNotice(t("「{name}」を仮想ファイルに保存しました", { name: base }));
      setError(null);
    } catch (err) {
      setError(t("展開に失敗しました: {msg}", { msg: errMsg(err) }));
    }
  };

  const extractAllText = async () => {
    if (!zipBytes) return;
    let ok = 0;
    let skipped = 0;
    for (const entry of entries) {
      if (entry.name.endsWith("/")) continue;
      try {
        if (await saveEntryToVfs(entry)) ok++;
        else skipped++;
      } catch {
        skipped++;
      }
    }
    setNotice(t("テキスト{ok}件を仮想ファイルに保存しました（バイナリ等{skipped}件はスキップ）", { ok, skipped }));
  };

  const downloadEntry = async (entry: ZipEntry) => {
    if (!zipBytes) return;
    try {
      const data = await extractZipEntry(zipBytes, entry);
      const base = entry.name.split("/").filter(Boolean).pop() ?? entry.name;
      saveBlob(new Blob([data as BlobPart], { type: "application/octet-stream" }), base);
    } catch (err) {
      setError(t("ダウンロードに失敗しました: {msg}", { msg: errMsg(err) }));
    }
  };

  const previewEntry = async (entry: ZipEntry) => {
    if (!zipBytes) return;
    try {
      const data = await extractZipEntry(zipBytes, entry);
      const crc = crc32(data).toString(16).padStart(8, "0");
      let text: string | null = null;
      let fullText: string | null = null;
      try {
        const decoded = new TextDecoder("utf-8", { fatal: true }).decode(data);
        if (!decoded.includes("\u0000")) {
          text = decoded.slice(0, 4000);
          fullText = decoded;
        }
      } catch {
        text = null;
      }
      setCopiedPreview(false);
      setPreview({ name: entry.name, text, fullText, crc, size: data.length });
      setError(null);
    } catch (err) {
      setError(t("展開に失敗しました: {msg}", { msg: errMsg(err) }));
    }
  };

  const copyPreviewText = async () => {
    if (!preview?.fullText) return;
    try {
      await navigator.clipboard.writeText(preview.fullText);
      setCopiedPreview(true);
      window.setTimeout(() => setCopiedPreview(false), 1500);
    } catch {
      setError(t("クリップボードへのコピーに失敗しました"));
    }
  };

  const downloadManifest = () => {
    const head = "name,size,compressed,method\n";
    const rows = entries.map((en) => [en.name, String(en.size), String(en.compressedSize), String(en.method)].map((c) => `"${c.replace(/"/g, '""')}"`).join(","));
    saveBlob(new Blob([head + rows.join("\n")], { type: "text/csv" }), "zip-entries.csv");
    setNotice(t("エントリ一覧をCSVで書き出しました"));
  };

  const copyEntryList = async () => {
    try {
      await navigator.clipboard.writeText(entries.map((en) => en.name).join("\n"));
      setNotice(t("エントリ名の一覧をコピーしました"));
    } catch {
      setError(t("クリップボードへのコピーに失敗しました"));
    }
  };

  const entryTotalSize = entries.reduce((a, en) => a + en.size, 0);
  const entryTotalComp = entries.reduce((a, en) => a + en.compressedSize, 0);
  const ratio = (size: number, comp: number) => (size > 0 ? Math.max(0, Math.round((1 - comp / size) * 100)) : 0);
  const visibleEntries = entries
    .filter((en) => !entryQuery.trim() || en.name.toLowerCase().includes(entryQuery.trim().toLowerCase()))
    .slice()
    .sort((a, b) =>
      entrySort === "sizeDesc" ? b.size - a.size : entrySort === "ratioDesc" ? ratio(b.size, b.compressedSize) - ratio(a.size, a.compressedSize) : a.name.localeCompare(b.name),
    );

  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center gap-2">
        <AppHeader title={t("ZIPツール")} />
        <span className="rounded-full bg-sky-900/70 px-2.5 py-1 text-xs">{t("作成リスト {count}件 / {size}", { count: picked.length, size: formatBytes(pickedTotal) })}</span>
        {zipBytes && (
          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs">
            {t("開いているZIP: {count}件 / 展開後{size} / 圧縮率{ratio}%", { count: entries.length, size: formatBytes(entryTotalSize), ratio: ratio(entryTotalSize, entryTotalComp) })}
          </span>
        )}
      </div>
      {error && <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {notice && <div className="rounded bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm text-slate-200">{notice}</div>}

      <div className="grid items-start gap-3 lg:grid-cols-2">
      <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
        <div className="text-sm font-semibold">{t("ZIP を作る")}</div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} onClick={() => createRef.current?.click()}>
            {t("ファイルを選ぶ（複数可）")}</button>
          <input ref={createRef} type="file" multiple className="hidden" onChange={(e) => void onPickCreate(e)} />
          <button className={BTN2} onClick={() => void addAllVfs()}>
            {t("仮想ファイルの全件を追加")}</button>
          <button className={BTN2} onClick={() => (vfsChoices ? setVfsChoices(null) : void loadVfsChoices())}>
            {t("仮想ファイルから選んで追加")}</button>
        </div>
        {vfsChoices && (
          <div className="flex flex-col gap-1 rounded bg-slate-100 dark:bg-slate-900/60 p-2">
            {vfsChoices.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">{t("仮想ファイルがありません")}</p>
            ) : (
              vfsChoices.map((f) => (
                <label key={f.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={vfsChecked.includes(f.id)}
                    onChange={(e) => setVfsChecked((prev) => (e.target.checked ? [...prev, f.id] : prev.filter((id) => id !== f.id)))}
                  />
                  <span className="min-w-0 flex-1 truncate"><LucideGlyph name="folder-open" size={12} /> {f.folder}/{f.name}</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{formatBytes(vfsFileSize(f))}</span>
                </label>
              ))
            )}
            <div>
              <button className={BTN2} onClick={addCheckedVfs}>
                {t("選択した{count}件を追加", { count: vfsChecked.length })}</button>
            </div>
          </div>
        )}
        <div className="flex flex-col gap-1 rounded bg-slate-100 dark:bg-slate-900/60 p-2">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t("テキストをファイルとして追加")}</div>
          <input className={IN} placeholder={t("ファイル名（例: readme.txt）")} value={textName} onChange={(e) => setTextName(e.target.value)} />
          <textarea className={`${IN} min-h-16 font-mono`} placeholder={t("内容")} value={textContent} onChange={(e) => setTextContent(e.target.value)} />
          <div>
            <button className={BTN2} onClick={addTextFile}>
              {t("リストに追加")}</button>
          </div>
        </div>
        {picked.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("まだファイルが追加されていません。")}</p>
        ) : (
          <div className="flex flex-col gap-1">
            {picked.map((p, i) => (
              <div key={`${p.name}-${i}`} className="flex items-center gap-2 text-sm">
                {renameIdx === i ? (
                  <>
                    <input className={`${IN} min-w-0 flex-1`} value={renameValue} onChange={(e) => setRenameValue(e.target.value)} />
                    <button
                      className={BTN2}
                      onClick={() => {
                        const v = renameValue.trim();
                        if (v) setPicked((prev) => prev.map((x, j) => (j === i ? { ...x, name: v } : x)));
                        setRenameIdx(null);
                      }}
                    >
                      {t("決定")}</button>
                  </>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate">
                      {p.name} <span className="text-xs text-slate-500 dark:text-slate-400">{formatBytes(p.data.length)}</span>
                    </span>
                    <button className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100" onClick={() => { setRenameIdx(i); setRenameValue(p.name); }}>
                      {t("名前変更")}</button>
                  </>
                )}
                <button
                  className="rounded bg-slate-700 px-2 py-0.5 text-xs text-slate-100"
                  onClick={() => setPicked((prev) => prev.filter((_, j) => j !== i))}
                >
                  {t("除外")}</button>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>
            {t("ZIP ファイル名")}<input className={IN} value={zipName} onChange={(e) => setZipName(e.target.value)} />
          </label>
          <label className={LBL}>
            {t("内側のフォルダ名（任意）")}<input className={IN} value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder={t("例: backup")} />
          </label>
          <button className={BTN} disabled={busy} onClick={() => void makeZip()}>
            {busy ? t("作成中…") : t("ZIP を作成してダウンロード")}
          </button>
          {picked.length > 0 && (
            <>
              <button className={BTN2} onClick={() => setPicked((prev) => prev.slice().sort((a, b) => a.name.localeCompare(b.name)))}>
                {t("名前順に並べ替え")}</button>
              <button className={BTN2} onClick={() => setPicked((prev) => prev.slice().sort((a, b) => b.data.length - a.data.length))}>
                {t("サイズが大きい順")}</button>
              <button className={BTN2} onClick={dedupePicked}>
                {t("重複を除く")}</button>
              <button className={BTN2} onClick={() => setPicked([])}>
                {t("リストをクリア")}</button>
            </>
          )}
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-200">
          <Switch checked={saveToVfsAlso} onChange={(v) => setSaveToVfsAlso(v)} />
          {t("作成したZIPを仮想ファイルにも保存する")}
        </label>
      </div>

      <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/50">
        <div className="text-sm font-semibold">{t("ZIP を開く")}</div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} onClick={() => openRef.current?.click()}>
            {t(".zip ファイルを選ぶ")}</button>
          <input ref={openRef} type="file" accept=".zip,application/zip" className="hidden" onChange={(e) => void onOpenZip(e)} />
          {zipBytes && entries.length > 0 && (
            <>
              <button className={BTN2} onClick={() => void extractAllText()}>
                {t("テキストを全て仮想ファイルへ展開")}</button>
              <button className={BTN2} onClick={downloadManifest}>
                {t("一覧をCSVで書き出し")}</button>
              <button className={BTN2} onClick={() => void copyEntryList()}>
                {t("エントリ名をコピー")}</button>
            </>
          )}
        </div>
        {zipBytes && (
          <>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {zipFileName}（{entries.length} {t("件）")}</p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                className={`${IN} min-w-32 flex-1`}
                placeholder={t("エントリ名で検索")}
                value={entryQuery}
                onChange={(e) => setEntryQuery(e.target.value)}
              />
              <select
                className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-1.5 text-sm text-slate-100 ring-1 ring-slate-300 dark:ring-slate-700"
                value={entrySort}
                onChange={(e) => setEntrySort(e.target.value as typeof entrySort)}
                aria-label={t("並び替え")}
              >
                <option value="name">{t("名前順")}</option>
                <option value="sizeDesc">{t("サイズが大きい順")}</option>
                <option value="ratioDesc">{t("圧縮率が高い順")}</option>
              </select>
            </div>
            {entries.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">{t("エントリがありません。")}</p>
            ) : visibleEntries.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に一致するエントリがありません")}</p>
            ) : (
              <div className="flex flex-col gap-1">
                {visibleEntries.map((entry, i) => (
                  <div key={`${entry.name}-${i}`} className="flex flex-wrap items-center gap-2 rounded bg-slate-100 dark:bg-slate-900/60 px-2 py-1.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">
                      {entry.name}{" "}
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {t("圧縮後")}{formatBytes(entry.compressedSize)} {t("/ 展開後")}{formatBytes(entry.size)}
                        {!entry.name.endsWith("/") && entry.size > 0 ? ` / ${t("圧縮率")} ${ratio(entry.size, entry.compressedSize)}%` : ""}
                      </span>
                    </span>
                    {!entry.name.endsWith("/") && (
                      <>
                        <button className={BTN2} onClick={() => void previewEntry(entry)}>
                          {t("プレビュー")}</button>
                        <button className={BTN2} onClick={() => void saveEntryToVfsUi(entry)}>
                          {t("仮想ファイルへ保存")}</button>
                        <button className={BTN2} onClick={() => void downloadEntry(entry)}>
                          {t("ダウンロード")}</button>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
            {preview && (
              <div className="flex flex-col gap-1 rounded bg-slate-100 dark:bg-slate-900/70 p-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-semibold text-slate-100">{preview.name}</span>
                  <span>{formatBytes(preview.size)}</span>
                  <span>CRC32: {preview.crc}</span>
                  {preview.fullText !== null && (
                    <button className={BTN2} onClick={() => void copyPreviewText()}>
                      {copiedPreview ? <I18nText jp={"コピーしました"} /> : t("本文をコピー")}</button>
                  )}
                  <button className={BTN2} onClick={() => setPreview(null)}>
                    {t("閉じる")}</button>
                </div>
                {preview.text !== null ? (
                  <pre className="max-h-56 overflow-auto whitespace-pre-wrap text-xs text-slate-200">{preview.text}</pre>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">{t("バイナリファイルのためプレビューできません")}</p>
                )}
              </div>
            )}
          </>
        )}
      </div>
      </div>
    </div>
  );
}
