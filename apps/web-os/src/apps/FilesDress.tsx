import { useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { t } from "../lib/i18n";
import { I18nText } from "../components/I18nText";

/**
 * Per-OS file-manager dresses (2026-12-09). FileManagerApp owns
 * all state and behaviour (File System Access handles, recursive
 * listing, preview/edit/save, favorites/recents in webos.files.*);
 * these components only present it, each in its shell theme's
 * real file app layout:
 *   macos   -> Finder (sidebar, list/icon views, status bar)
 *   ios     -> iPad Files (sidebar + large rows)
 *   iphone  -> iPhone Files (large title, search, rows)
 *   win*    -> Explorer (ribbon-style toolbar, nav pane, columns)
 *   ubuntu  -> Nautilus / GNOME Files (header bar, sidebar)
 *   android -> Files by Google (search bar, chips, bottom nav)
 *   androidtab / chromeos -> ChromeOS Files (sidebar, search pill)
 * Locations in the sidebars are the app's real data only: the
 * opened folder, favorites and recently opened files.
 */

export interface FileEntry {
  path: string;
  name: string;
  kind: "file" | "directory";
  depth: number;
  size?: number;
  lastModified?: number;
}

export type FileKindFilter = "all" | "directory" | "text" | "image" | "other";
export type FileSortKey = "name" | "size" | "modified";

export interface FilesModel {
  supported: boolean;
  phone: boolean;
  hasRoot: boolean;
  rootName: string;
  awaitingResume: boolean;
  savedDirName: string;
  isDemo: boolean;
  status: string;
  shown: FileEntry[];
  totalSize: number;
  fmtSize: (n?: number) => string;
  kindOf: (e: FileEntry) => "directory" | "text" | "image" | "other";
  selected: FileEntry | null;
  onSelect: (e: FileEntry) => void;
  onClearSelection: () => void;
  onOpenFolder: () => void;
  onCreateFile: () => void;
  onCreateFolder: () => void;
  onResumeSaved: () => void;
  nameQuery: string;
  onSetNameQuery: (v: string) => void;
  kindFilter: FileKindFilter;
  onSetKindFilter: (v: FileKindFilter) => void;
  favOnly: boolean;
  onToggleFavOnly: () => void;
  sortKey: FileSortKey;
  onSetSortKey: (v: FileSortKey) => void;
  favorites: string[];
  favoriteEntries: FileEntry[];
  onToggleFav: (path: string) => void;
  recents: FileEntry[];
  extCounts: [string, number][];
  onExtFilter: (ext: string) => void;
  copiedMsg: string;
  textContent: string | null;
  onEditText: (v: string) => void;
  imageUrl: string | null;
  dirty: boolean;
  selectedEditable: boolean;
  onSave: () => void;
  onSaveAs: () => void;
  fontSize: number;
  onSetFontSize: (v: number) => void;
  showLines: boolean;
  onToggleShowLines: () => void;
  wrapText: boolean;
  onToggleWrapText: () => void;
  onCopyContent: () => void;
  onDownloadContent: () => void;
  byteLen: (s: string) => number;
}

type Family = "finder" | "ipad" | "iphone" | "explorer" | "nautilus" | "google" | "googlewide";

const KIND_FILTERS: { id: FileKindFilter; label: string }[] = [
  { id: "all", label: "すべて" },
  { id: "directory", label: "フォルダ" },
  { id: "text", label: "テキスト" },
  { id: "image", label: "画像" },
  { id: "other", label: "その他" },
];

function EntryGlyph({ m, e, size = 18 }: { m: FilesModel; e: FileEntry; size?: number }) {
  if (e.kind === "directory") return <LucideGlyph name="folder-open" size={size} color="#58a6e8" />;
  const k = m.kindOf(e);
  if (k === "text") return <LucideGlyph name="file-text" size={size} color="#7d8590" />;
  if (k === "image") return <LucideGlyph name="image" size={size} color="#3fb950" />;
  return <LucideGlyph name="file-archive" size={size} color="#9e8a5a" />;
}

function FavStar({ m, e, className = "" }: { m: FilesModel; e: FileEntry; className?: string }) {
  const fav = m.favorites.includes(e.path);
  return (
    <span
      role="button"
      aria-label={t("お気に入り")}
      title={fav ? t("お気に入りから外す") : t("お気に入りに追加")}
      className={`shrink-0 cursor-pointer px-0.5 ${fav ? "text-amber-500" : "text-slate-300 hover:text-amber-400"} ${className}`}
      onClick={(ev) => {
        ev.stopPropagation();
        m.onToggleFav(e.path);
      }}
    >
      {<LucideGlyph name="star" size={16} color={fav ? "#f59e0b" : "#94a3b8"} />}
    </span>
  );
}

function modText(e: FileEntry): string {
  return e.lastModified !== undefined ? new Date(e.lastModified).toLocaleString() : "—";
}
function kindText(m: FilesModel, e: FileEntry): string {
  const k = m.kindOf(e);
  return k === "directory" ? t("フォルダ") : k === "text" ? t("テキスト") : k === "image" ? t("画像") : t("その他");
}

/* ---------------- list / grid ---------------- */

function EntryList({ m, family, view }: { m: FilesModel; family: Family; view: "list" | "grid" }) {
  if (m.shown.length === 0) {
    // A filter (name search / kind / favorites-only) that matches
    // nothing is not an empty folder (2026-12-16, review batch
    // 2 #2) — say so, or the user thinks their files vanished.
    const filtering =
      m.nameQuery.trim() !== "" || m.kindFilter !== "all" || m.favOnly;
    return (
      <div className="p-4 text-sm text-slate-400">
        {m.awaitingResume
          ? t("前回のフォルダが保存されています。上の「再開」ボタンで開けます。")
          : filtering
            ? t("検索結果はありません")
            : t("空のフォルダです")}
      </div>
    );
  }
  if (view === "grid") {
    return (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-1 p-2">
        {m.shown.map((e) => (
          <button
            key={e.path}
            className={`flex flex-col items-center gap-1 rounded-xl px-2 py-3 text-center ${
              m.selected?.path === e.path
                ? family === "finder" || family === "ipad"
                  ? "bg-[#0a84ff]/15"
                  : "bg-[#d3e3fd]"
                : "hover:bg-black/[0.04]"
            }`}
            onClick={() => m.onSelect(e)}
          >
            <EntryGlyph m={m} e={e} size={40} />
            <span className="w-full truncate text-xs">{e.name}</span>
            <span className="text-[10px] text-slate-400">{e.kind === "file" ? m.fmtSize(e.size) : ""}</span>
          </button>
        ))}
      </div>
    );
  }
  const withColumns = family === "finder" || family === "explorer" || family === "nautilus";
  const rowPad = family === "ipad" || family === "iphone" ? "px-3 py-2.5" : "px-2 py-1.5";
  const selCls =
    family === "googlewide"
      ? "bg-[#d3e3fd] text-[#041e49]"
      : family === "finder" || family === "ipad" || family === "iphone"
        ? "bg-[#0a84ff] text-white"
        : family === "explorer"
          ? "bg-[#cce8ff] text-black"
          : family === "nautilus"
            ? "bg-[#3584e4] text-white"
            : "bg-[#d3e3fd] text-[#041e49]";
  const selSoft = family === "finder" || family === "ipad" || family === "iphone" || family === "nautilus";
  return (
    <div>
      {withColumns && (
        <div className="flex items-center gap-2 border-b border-black/[0.07] px-2 py-1 text-[11px] font-medium text-slate-500">
          <span className="min-w-0 flex-1">{t("名前")}</span>
          <span className="hidden w-36 shrink-0 md:block">{t("変更日")}</span>
          <span className="hidden w-20 shrink-0 sm:block">{t("種類")}</span>
          <span className="w-20 shrink-0 text-right">{t("サイズ")}</span>
          <span className="w-6 shrink-0" />
        </div>
      )}
      <ul>
        {m.shown.map((e) => {
          const sel = m.selected?.path === e.path;
          return (
            <li key={e.path}>
              <button
                className={`flex w-full items-center gap-2 text-left text-[13px] ${rowPad} ${sel ? selCls : "hover:bg-black/[0.04]"}`}
                style={withColumns ? undefined : { paddingLeft: `${10 + e.depth * 16}px` }}
                onClick={() => m.onSelect(e)}
              >
                <EntryGlyph m={m} e={e} size={family === "ipad" || family === "iphone" ? 22 : 18} />
                <span className="min-w-0 flex-1 truncate">{e.name}</span>
                {withColumns && <span className={`hidden w-36 shrink-0 text-xs md:block ${sel && selSoft ? "text-white/80" : "text-slate-400"}`}>{modText(e)}</span>}
                {withColumns && <span className={`hidden w-20 shrink-0 text-xs sm:block ${sel && selSoft ? "text-white/80" : "text-slate-400"}`}>{kindText(m, e)}</span>}
                <span className={`shrink-0 text-[11px] ${sel && selSoft ? "text-white/80" : "text-slate-400"}`}>
                  {e.kind === "file" ? m.fmtSize(e.size) : ""}
                </span>
                <FavStar m={m} e={e} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ---------------- sidebar ---------------- */

function Sidebar({ m, family }: { m: FilesModel; family: Family }) {
  const head =
    family === "nautilus" || family === "finder" || family === "ipad"
      ? "px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400"
      : "px-3 pb-1 pt-3 text-[11px] font-semibold text-slate-400";
  const item = (active: boolean) =>
    `flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-[13px] ${
      active
        ? family === "googlewide"
          ? "bg-[#d3e3fd] font-medium text-[#041e49]"
          : family === "nautilus"
            ? "bg-black/[0.07] font-medium"
            : "bg-[#0a84ff]/12 font-medium"
        : "hover:bg-black/[0.04]"
    }`;
  return (
    <div className="flex flex-col overflow-y-auto pb-3">
      <div className={head}>{t("よく使う項目")}</div>
      <button className={item(!m.favOnly)} onClick={() => m.favOnly && m.onToggleFavOnly()}>
        <LucideGlyph name="house" size={16} color="#58a6e8" />
        <span className="min-w-0 flex-1 truncate">{m.hasRoot ? m.rootName : m.isDemo ? t("デモフォルダ") : t("フォルダ未選択")}</span>
      </button>
      <button className={item(m.favOnly)} onClick={() => m.onToggleFavOnly()}>
        <LucideGlyph name="star" size={14} color="#f59e0b" />
        <span className="flex-1">{t("お気に入り")}</span>
        <span className="text-[11px] text-slate-400">{m.favorites.length}</span>
      </button>
      {m.favoriteEntries.slice(0, 8).map((e) => (
        <button key={e.path} className={item(m.selected?.path === e.path)} onClick={() => m.onSelect(e)}>
          <EntryGlyph m={m} e={e} size={15} />
          <span className="min-w-0 flex-1 truncate">{e.name}</span>
        </button>
      ))}
      <div className={head}>{t("最近使った項目")}</div>
      {m.recents.length === 0 && <div className="px-3 py-1 text-xs text-slate-400">—</div>}
      {m.recents.slice(0, 8).map((e) => (
        <button key={e.path} className={item(m.selected?.path === e.path)} onClick={() => m.onSelect(e)}>
          <LucideGlyph name="history" size={15} color="#8a919c" />
          <span className="min-w-0 flex-1 truncate">{e.name}</span>
        </button>
      ))}
      <div className={head}>{t("場所")}</div>
      <div className="flex items-center gap-2 px-3 py-1.5 text-[13px]">
        <LucideGlyph name="hard-drive" size={16} color="#8a919c" />
        <span className="min-w-0 flex-1 truncate">{m.hasRoot ? m.rootName : m.awaitingResume ? m.savedDirName : t("未選択")}</span>
      </div>
      <div className="px-3 pt-1 text-[11px] leading-relaxed text-slate-400">
        {m.shown.length} {t("件表示")} / {t("合計")} {m.fmtSize(m.totalSize)}
      </div>
    </div>
  );
}

/* ---------------- preview ---------------- */

function Preview({ m, family }: { m: FilesModel; family: Family }) {
  const dark = false;
  void dark;
  const metaCls =
    family === "googlewide"
      ? "border-b border-[#dadce0] px-3 py-2 text-xs text-[#5f6368] dark:border-slate-700 dark:text-slate-400"
      : "border-b border-black/[0.07] px-3 py-2 text-xs text-slate-500";
  const toolBtn = "rounded-full bg-black/[0.05] px-2.5 py-1 hover:bg-black/[0.09]";
  const toolBtnOn = "rounded-full bg-[#0b57d0] px-2.5 py-1 text-white";
  const saveBtn =
    family === "explorer"
      ? "rounded-md bg-[#0067c0] px-4 py-1.5 text-sm text-white hover:bg-[#005da6] disabled:bg-slate-300 disabled:text-slate-500"
      : family === "nautilus"
        ? "rounded-full bg-[#3584e4] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#2f76cc] disabled:bg-slate-300 disabled:text-slate-500"
        : family === "google" || family === "googlewide"
          ? "rounded-full bg-[#0b57d0] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#0842a0] disabled:bg-slate-300 disabled:text-slate-500"
          : "rounded-full bg-[#0071e3] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#0060c9] disabled:bg-slate-300 disabled:text-slate-500";
  const subBtn = "rounded-full bg-black/[0.05] px-3 py-1.5 text-sm hover:bg-black/[0.09]";
  if (!m.selected) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-slate-400">
        <div>
          {t("左の一覧からファイルを選ぶとプレビューが出ます。")}
          <br />
          {t("テキストは編集して実ファイルへ保存できます（削除機能は安全のため付けていません）。")}
        </div>
      </div>
    );
  }
  const sel = m.selected;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {m.phone && (
        <div className="border-b border-black/[0.07] p-2">
          <button className="rounded-full bg-black/[0.05] px-3 py-2 text-sm hover:bg-black/[0.09]" onClick={m.onClearSelection}>
            {t("‹ 一覧に戻る")}
          </button>
        </div>
      )}
      <div className={metaCls}>
        <span className="text-sm font-medium text-inherit">{sel.path}</span>
        {" · "}
        {sel.kind}
        {sel.size !== undefined && ` · ${m.fmtSize(sel.size)}`}
        {sel.lastModified !== undefined && t(" · 更新 {modified}", { modified: new Date(sel.lastModified).toLocaleString() })}
      </div>
      {m.textContent !== null ? (
        <>
          <div className="flex flex-wrap items-center gap-2 border-b border-black/[0.07] px-3 py-1.5 text-[11px] text-slate-500">
            <span>
              {m.textContent.length} {t("文字")} / {m.textContent.split("\n").length} {t("行")} /{" "}
              {m.textContent.trim() ? m.textContent.trim().split(/\s+/).length : 0} {t("語")} / {m.fmtSize(m.byteLen(m.textContent))}
            </span>
            <label className="ml-auto flex items-center gap-1">
              {t("文字サイズ")}
              <select value={m.fontSize} onChange={(e) => m.onSetFontSize(Number(e.target.value))} className="rounded bg-black/[0.05] px-1.5 py-1 text-[11px] outline-none">
                <option value={11}>11</option>
                <option value={13}>13</option>
                <option value={15}>15</option>
                <option value={18}>18</option>
              </select>
            </label>
            <button className={m.showLines ? toolBtnOn : toolBtn} onClick={m.onToggleShowLines}>
              {t("行番号")}
            </button>
            <button className={m.wrapText ? toolBtnOn : toolBtn} onClick={m.onToggleWrapText}>
              {t("折り返し")}
            </button>
            <button className={toolBtn} onClick={m.onCopyContent}>
              {t("内容をコピー")}
            </button>
            <button className={toolBtn} onClick={m.onDownloadContent}>
              {t("ダウンロード")}
            </button>
            {m.copiedMsg && <span className="text-emerald-600">{m.copiedMsg}</span>}
          </div>
          <div className="flex min-h-0 flex-1">
            {m.showLines && (
              <pre
                className="shrink-0 select-none overflow-hidden bg-black/[0.03] px-2 py-3 text-right font-mono leading-relaxed text-slate-400"
                style={{ fontSize: m.fontSize }}
              >
                {Array.from({ length: m.textContent.split("\n").length }, (_, i) => i + 1).join("\n")}
              </pre>
            )}
            <textarea
              className={`min-w-0 flex-1 resize-none bg-transparent p-3 font-mono leading-relaxed outline-none ${m.wrapText ? "" : "whitespace-pre"}`}
              style={{ fontSize: m.fontSize }}
              wrap={m.wrapText ? "soft" : "off"}
              value={m.textContent}
              onChange={(e) => m.onEditText(e.target.value)}
              readOnly={!m.selectedEditable}
            />
          </div>
          <div className="flex gap-2 border-t border-black/[0.07] p-2">
            <button className={saveBtn} onClick={m.onSave} disabled={!m.dirty || !m.selectedEditable}>
              {<I18nText jp={"上書き保存"} />}
              {m.dirty ? " *" : ""}
            </button>
            <button className={subBtn} onClick={m.onSaveAs}>
              {t("名前を付けて保存")}
            </button>
          </div>
        </>
      ) : m.imageUrl ? (
        <div className="flex flex-1 items-center justify-center overflow-auto bg-black/[0.03] p-4">
          <img src={m.imageUrl} alt={sel.name} className="max-h-full max-w-full rounded-lg object-contain shadow" />
        </div>
      ) : (
        sel.kind === "file" && (
          <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
            {t("この形式はプレビュー未対応です（メタ情報のみ表示）")}
          </div>
        )
      )}
    </div>
  );
}

/* ---------------- filter bar ---------------- */

function FilterBar({ m, family }: { m: FilesModel; family: Family }) {
  const chip = (active: boolean) =>
    family === "google" || family === "googlewide"
      ? `rounded-full px-3 py-1 text-xs font-medium ${active ? "bg-[#c2e7ff] text-[#001d35]" : "bg-[#f0f4f9] text-[#444746] hover:bg-[#e4e9ee] dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"}`
      : family === "nautilus"
        ? `rounded-full px-3 py-1 text-xs font-medium ${active ? "bg-[#3584e4] text-white" : "bg-black/[0.05] hover:bg-black/[0.09]"}`
        : family === "explorer"
          ? `rounded-md px-3 py-1 text-xs ${active ? "bg-[#cce8ff] font-medium" : "hover:bg-black/[0.05]"}`
          : `rounded-full px-3 py-1 text-xs font-medium ${active ? "bg-[#0a84ff] text-white" : "bg-black/[0.05] hover:bg-black/[0.09]"}`;
  const searchCls =
    family === "google" || family === "googlewide"
      ? "min-w-0 flex-1 rounded-full bg-[#f0f4f9] px-4 py-2 text-sm outline-none placeholder:text-[#80868b] focus:ring-2 focus:ring-[#0b57d0] dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 sm:flex-none sm:basis-64"
      : "min-w-0 flex-1 rounded-full border border-black/10 bg-white px-3 py-1.5 text-xs outline-none placeholder:text-slate-400 focus:border-[#0a84ff] sm:flex-none sm:basis-52";
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="relative flex min-w-0 flex-1 items-center sm:flex-none">
        <LucideGlyph name="search" size={15} color="#8a919c" className="pointer-events-none absolute left-3" />
        <input
          value={m.nameQuery}
          onChange={(e) => m.onSetNameQuery(e.target.value)}
          placeholder={t("ファイル名で検索")}
          aria-label={t("ファイル名で検索")}
          className={`${searchCls} pl-9`}
        />
      </span>
      {KIND_FILTERS.map((f) => (
        <button key={f.id} className={chip(m.kindFilter === f.id)} onClick={() => m.onSetKindFilter(f.id)}>
          {t(f.label)}
        </button>
      ))}
      <button className={chip(m.favOnly)} onClick={m.onToggleFavOnly}>
        {<I18nText jp={"お気に入りのみ"} />}
      </button>
      <label className="flex items-center gap-1 text-[11px] text-slate-500">
        {t("並び替え")}
        <select value={m.sortKey} onChange={(e) => m.onSetSortKey(e.target.value as FileSortKey)} className="rounded-full bg-black/[0.05] px-2 py-1 text-[11px] outline-none">
          <option value="name">{t("名前順")}</option>
          <option value="size">{t("サイズ順")}</option>
          <option value="modified">{t("更新日時順")}</option>
        </select>
      </label>
      {m.extCounts.map(([ext, n]) => (
        <button key={ext} className={chip(false)} onClick={() => m.onExtFilter(ext)} title={t("この拡張子で絞り込む")}>
          .{ext} × {n}
        </button>
      ))}
    </div>
  );
}

function ActionButtons({ m, style }: { m: FilesModel; style: "primary" | "ribbon" | "header" }) {
  // Disabled state (2026-12-17, dark/light audit): opacity fading
  // made these buttons nearly unreadable before a folder is
  // opened (white text on a 40% colour wash / dark text washed
  // toward the toolbar grey). Disabled now uses a solid muted
  // pairing in both schemes instead of a fade.
  const primary =
    style === "ribbon"
      ? "rounded-md bg-[#0067c0] px-4 py-1.5 text-sm text-white hover:bg-[#005da6] disabled:bg-slate-300 disabled:text-slate-500"
      : style === "header"
        ? "rounded-full bg-[#3584e4] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#2f76cc] disabled:bg-slate-300 disabled:text-slate-500"
        : "rounded-full bg-[#0b57d0] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#0842a0] disabled:bg-slate-300 disabled:text-slate-500";
  const normal =
    style === "ribbon"
      ? "rounded-md border border-black/10 bg-white px-3 py-1.5 text-sm hover:bg-black/[0.04] disabled:bg-slate-200 disabled:text-slate-400"
      : "rounded-full bg-black/[0.05] px-3 py-1.5 text-sm hover:bg-black/[0.09] disabled:bg-slate-200 disabled:text-slate-400";
  return (
    <>
      <button className={primary} onClick={m.onOpenFolder} disabled={!m.supported}>
        {<I18nText jp={"フォルダを開く"} />}
      </button>
      <button className={normal} onClick={m.onCreateFile} disabled={!m.hasRoot}>
        {t("＋ ファイル")}
      </button>
      <button className={normal} onClick={m.onCreateFolder} disabled={!m.hasRoot}>
        {t("＋ フォルダ")}
      </button>
      {m.awaitingResume && (
        <button
          className="rounded-full bg-[#188038] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#137333]"
          onClick={m.onResumeSaved}
        >
          {<I18nText jp={"前回のフォルダ「"} />}
          {m.savedDirName}
          {t("」を再開")}
        </button>
      )}
    </>
  );
}

function StatusLine({ m, className = "" }: { m: FilesModel; className?: string }) {
  return <div className={`truncate text-xs text-slate-400 ${className}`}>{m.status}</div>;
}

/* ---------------- dress shells ---------------- */

export function FinderDress({ m }: { m: FilesModel }) {
  const [view, setView] = useState<"list" | "grid">("list");
  const showPreview = !m.phone || !!m.selected;
  const showList = !m.phone || !m.selected;
  return (
    <div className="flex h-full flex-col bg-white text-[#1d1d1f]">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-black/[0.08] bg-gradient-to-b from-[#f6f6f6] to-[#ececec] px-3 py-2">
        <ActionButtons m={m} style="primary" />
        <div className="ml-1 flex rounded-md bg-black/[0.06] p-0.5">
          <button className={`rounded px-2 py-1 ${view === "list" ? "bg-white shadow-sm" : ""}`} onClick={() => setView("list")} aria-label={t("リスト")}>
            <LucideGlyph name="list-ordered" size={15} />
          </button>
          <button className={`rounded px-2 py-1 ${view === "grid" ? "bg-white shadow-sm" : ""}`} onClick={() => setView("grid")} aria-label={t("アイコン")}>
            <LucideGlyph name="layout-grid" size={15} />
          </button>
        </div>
        <span className="text-sm font-semibold">{m.hasRoot ? m.rootName : t("ファイル")}</span>
        <StatusLine m={m} className="ml-auto" />
      </div>
      <div className="px-3 py-2">
        <FilterBar m={m} family="finder" />
      </div>
      <div className="flex min-h-0 flex-1">
        {showList && (
          <div className={`flex min-w-0 ${m.phone ? "flex-1" : "w-[46%] max-w-md shrink-0 border-r border-black/[0.07]"}`}>
            <aside className="hidden w-44 shrink-0 border-r border-black/[0.06] bg-[#f5f5f7] md:block">
              <Sidebar m={m} family="finder" />
            </aside>
            <div className="min-w-0 flex-1 overflow-y-auto">
              <EntryList m={m} family="finder" view={view} />
            </div>
          </div>
        )}
        {showPreview && <Preview m={m} family="finder" />}
      </div>
      <div className="shrink-0 border-t border-black/[0.07] bg-[#f5f5f7] px-3 py-1 text-center text-[11px] text-slate-500">
        {m.shown.length} {t("件表示")}、{t("合計")} {m.fmtSize(m.totalSize)}
      </div>
    </div>
  );
}

export function IpadFilesDress({ m }: { m: FilesModel }) {
  const showPreview = !m.phone || !!m.selected;
  const showList = !m.phone || !m.selected;
  return (
    <div className="flex h-full bg-white text-[#1c1c1e]">
      <aside className="hidden w-60 shrink-0 border-r border-black/[0.07] bg-[#f5f5f7] md:block">
        <Sidebar m={m} family="ipad" />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 flex-wrap items-center gap-2 px-3 py-2.5">
          <span className="text-xl font-bold">{t("ブラウズ")}</span>
          <span className="ml-auto flex gap-2">
            <ActionButtons m={m} style="primary" />
          </span>
        </div>
        <div className="px-3 pb-2">
          <FilterBar m={m} family="ipad" />
          <StatusLine m={m} className="mt-1" />
        </div>
        <div className="flex min-h-0 flex-1">
          {showList && (
            <div className={`min-w-0 overflow-y-auto ${m.phone ? "flex-1" : "w-[46%] max-w-md shrink-0 border-r border-black/[0.07]"}`}>
              <EntryList m={m} family="ipad" view="list" />
            </div>
          )}
          {showPreview && <Preview m={m} family="ipad" />}
        </div>
      </div>
    </div>
  );
}

export function IphoneFilesDress({ m }: { m: FilesModel }) {
  const showPreview = !m.phone || !!m.selected;
  const showList = !m.phone || !m.selected;
  return (
    <div className="flex h-full flex-col bg-white text-[#1c1c1e]">
      <div className="shrink-0 px-4 pb-1 pt-4">
        <div className="text-[32px] font-bold leading-tight">{t("ブラウズ")}</div>
        <div className="mt-1 text-sm text-slate-500">{m.hasRoot ? m.rootName : m.isDemo ? t("デモフォルダ") : t("フォルダ未選択")}</div>
      </div>
      <div className="px-3 py-2">
        <FilterBar m={m} family="iphone" />
        <div className="mt-2 flex flex-wrap gap-2">
          <ActionButtons m={m} style="primary" />
        </div>
        <StatusLine m={m} className="mt-1.5" />
      </div>
      <div className="flex min-h-0 flex-1">
        {showList && (
          <div className="min-w-0 flex-1 overflow-y-auto">
            <EntryList m={m} family="iphone" view="list" />
          </div>
        )}
        {showPreview && m.selected && <Preview m={m} family="iphone" />}
      </div>
    </div>
  );
}

export function ExplorerDress({ m }: { m: FilesModel }) {
  const showPreview = !m.phone || !!m.selected;
  const showList = !m.phone || !m.selected;
  return (
    <div className="flex h-full flex-col bg-white text-[#1b1b1b]">
      <div className="shrink-0 border-b border-black/[0.07] bg-[#f3f3f3] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <ActionButtons m={m} style="ribbon" />
          <span className="ml-auto flex items-center gap-1 text-xs text-slate-500">
            <LucideGlyph name="folder-open" size={15} color="#e8b93e" />
            {m.hasRoot ? m.rootName : t("ファイル")}
          </span>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1 rounded-md border border-black/10 bg-white px-2.5 py-1.5 text-[13px]">
            <LucideGlyph name="hard-drive" size={14} color="#8a919c" />
            <span className="truncate">
              {m.hasRoot ? m.rootName : m.isDemo ? t("デモフォルダ") : t("PC")}
              {m.selected ? ` › ${m.selected.path}` : ""}
            </span>
          </div>
        </div>
        <div className="mt-2">
          <FilterBar m={m} family="explorer" />
        </div>
        <StatusLine m={m} className="mt-1" />
      </div>
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-52 shrink-0 border-r border-black/[0.06] bg-[#f9f9f9] md:block">
          <Sidebar m={m} family="explorer" />
        </aside>
        {showList && (
          <div className={`min-w-0 overflow-y-auto ${m.phone ? "flex-1" : "w-[48%] max-w-lg shrink-0 border-r border-black/[0.06]"}`}>
            <EntryList m={m} family="explorer" view="list" />
          </div>
        )}
        {showPreview && <Preview m={m} family="explorer" />}
      </div>
      <div className="shrink-0 border-t border-black/[0.07] bg-[#f3f3f3] px-3 py-1 text-[11px] text-slate-500">
        {m.shown.length} {t("件表示")}、{t("合計")} {m.fmtSize(m.totalSize)}
      </div>
    </div>
  );
}

export function NautilusDress({ m }: { m: FilesModel }) {
  const [view, setView] = useState<"list" | "grid">("list");
  const showPreview = !m.phone || !!m.selected;
  const showList = !m.phone || !m.selected;
  return (
    <div className="flex h-full flex-col bg-[#fafafa] text-[#2e3436]">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-black/[0.09] bg-gradient-to-b from-[#f6f5f4] to-[#ebebeb] px-3 py-2">
        <span className="flex items-center gap-1.5 rounded-full bg-black/[0.06] px-3 py-1 text-[13px] font-medium">
          <LucideGlyph name="house" size={14} />
          {m.hasRoot ? m.rootName : t("ファイル")}
        </span>
        <ActionButtons m={m} style="header" />
        <div className="ml-auto flex rounded-full border border-black/[0.09] bg-white/70 p-0.5">
          <button className={`rounded-full px-2 py-1 ${view === "list" ? "bg-[#3584e4] text-white" : ""}`} onClick={() => setView("list")} aria-label={t("リスト")}>
            <LucideGlyph name="list-ordered" size={14} />
          </button>
          <button className={`rounded-full px-2 py-1 ${view === "grid" ? "bg-[#3584e4] text-white" : ""}`} onClick={() => setView("grid")} aria-label={t("アイコン")}>
            <LucideGlyph name="layout-grid" size={14} />
          </button>
        </div>
      </div>
      <div className="border-b border-black/[0.06] px-3 py-2">
        <FilterBar m={m} family="nautilus" />
        <StatusLine m={m} className="mt-1" />
      </div>
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-52 shrink-0 border-r border-black/[0.07] bg-[#f5f5f4] md:block">
          <Sidebar m={m} family="nautilus" />
        </aside>
        {showList && (
          <div className={`min-w-0 overflow-y-auto bg-white ${m.phone ? "flex-1" : "w-[48%] max-w-lg shrink-0 border-r border-black/[0.06]"}`}>
            <EntryList m={m} family="nautilus" view={view} />
          </div>
        )}
        {showPreview && <Preview m={m} family="nautilus" />}
      </div>
    </div>
  );
}

export function GoogleFilesDress({ m }: { m: FilesModel }) {
  const showPreview = !m.phone || !!m.selected;
  const showList = !m.phone || !m.selected;
  return (
    <div className="flex h-full flex-col bg-white text-[#202124] dark:bg-slate-900 dark:text-slate-100">
      <div className="shrink-0 px-3 pb-1 pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <ActionButtons m={m} style="primary" />
        </div>
        <div className="mt-2.5">
          <FilterBar m={m} family="google" />
        </div>
        <StatusLine m={m} className="mt-1.5" />
      </div>
      <div className="flex min-h-0 flex-1">
        {showList && (
          <div className="min-w-0 flex-1 overflow-y-auto">
            <EntryList m={m} family="google" view="list" />
          </div>
        )}
        {showPreview && m.selected && <Preview m={m} family="google" />}
      </div>
      <nav className="flex shrink-0 items-stretch justify-around border-t border-[#dadce0] bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900">
        <button className="flex flex-col items-center gap-0.5 px-3 py-1" onClick={() => m.favOnly && m.onToggleFavOnly()}>
          <span className={`flex h-7 w-14 items-center justify-center rounded-full ${!m.favOnly ? "bg-[#c2e7ff]" : ""}`}>
            <LucideGlyph name="search" size={19} color="#041e49" />
          </span>
          <span className="text-[11px] font-medium">{t("探す")}</span>
        </button>
        <button className="flex flex-col items-center gap-0.5 px-3 py-1" onClick={() => !m.favOnly && m.onToggleFavOnly()}>
          <span className={`flex h-7 w-14 items-center justify-center rounded-full ${m.favOnly ? "bg-[#c2e7ff]" : ""}`}>
            <LucideGlyph name="star" size={18} color="#f59e0b" />
          </span>
          <span className="text-[11px] font-medium">{t("お気に入り")}</span>
        </button>
      </nav>
    </div>
  );
}

export function GoogleFilesWideDress({ m }: { m: FilesModel }) {
  const showPreview = !m.phone || !!m.selected;
  const showList = !m.phone || !m.selected;
  return (
    <div className="flex h-full flex-col bg-[#f8f9fa] text-[#202124] dark:bg-slate-900 dark:text-slate-100">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[#dadce0] bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-800">
        <ActionButtons m={m} style="primary" />
        {m.hasRoot && <span className="text-sm font-medium">{m.rootName}</span>}
        <StatusLine m={m} className="ml-auto" />
      </div>
      <div className="border-b border-[#dadce0] bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
        <FilterBar m={m} family="googlewide" />
      </div>
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-56 shrink-0 overflow-y-auto bg-white dark:bg-slate-800 md:block">
          <Sidebar m={m} family="googlewide" />
        </aside>
        {showList && (
          <div className={`min-w-0 overflow-y-auto bg-white dark:bg-slate-800 ${m.phone ? "flex-1" : "w-[46%] max-w-md shrink-0 border-r border-[#dadce0] dark:border-slate-700"}`}>
            <EntryList m={m} family="googlewide" view="list" />
          </div>
        )}
        {showPreview && <Preview m={m} family="googlewide" />}
      </div>
    </div>
  );
}
