import { useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { PDFDocument, degrees } from "pdf-lib";
import * as pdfjsLib from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

import { t } from "../lib/i18n";
import "./i18n/PdfWorkbenchApp";
import { I18nText } from "../components/I18nText";

/**
 * PDF Workbench (PDFワークベンチ) — Wave 4 (2026-12-13).
 *
 * Real, fully client-side PDF tools powered by pdf-lib (merge, split /
 * range extract, rotate / delete / reorder pages, images -> PDF) and
 * pdfjs-dist (page thumbnails and PDF -> PNG export). Files never leave
 * the browser; results are handed back as downloads.
 */

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

type Tab = "merge" | "split" | "edit" | "images" | "toimages";

interface PdfFileEntry {
  id: string;
  name: string;
  bytes: ArrayBuffer;
  pages: number;
}

interface EditPage {
  /** 0-based index in the source document. */
  src: number;
  /** Extra clockwise rotation to apply on export, degrees. */
  rot: number;
  thumb: string;
}

let seq = 0;
const nextId = () => `f${Date.now()}-${seq++}`;

function download(data: BlobPart | Uint8Array, name: string, type: string) {
  // pdf-lib's save() returns Uint8Array<ArrayBufferLike> on newer lib
  // typings; it is a valid BlobPart at runtime, hence the cast.
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

const tick = () => new Promise((r) => setTimeout(r, 0));

/** Render every page of a PDF to small PNG data URLs (thumbnails). */
async function renderThumbs(data: ArrayBuffer, targetW = 132): Promise<string[]> {
  const doc = await pdfjsLib.getDocument({ data: data.slice(0) }).promise;
  const out: string[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: targetW / base.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas unavailable");
      await page.render({ canvasContext: ctx, viewport }).promise;
      out.push(canvas.toDataURL("image/png"));
      await tick();
    }
  } finally {
    await doc.destroy();
  }
  return out;
}

/** Parse a 1-based range spec like "1-3,5" into sorted unique 0-based indices. */
function parseRange(spec: string, pageCount: number): number[] | null {
  const out = new Set<number>();
  for (const part of spec.split(",").map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) return null;
    const from = Number(m[1]);
    const to = m[2] ? Number(m[2]) : from;
    if (from < 1 || to < from || to > pageCount) return null;
    for (let p = from; p <= to; p++) out.add(p - 1);
  }
  return out.size ? [...out].sort((a, b) => a - b) : null;
}

const tabBtn = (active: boolean) =>
  `rounded-lg px-3 py-1.5 text-sm font-medium ${
    active
      ? "bg-red-500 text-white"
      : "bg-black/5 text-slate-600 hover:bg-black/10 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/15"
  }`;
const actionBtn =
  "rounded-lg bg-red-500 px-4 py-2 text-sm font-medium text-white hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-50";
const smallBtn =
  "rounded-md bg-black/5 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-black/10 disabled:opacity-40 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/15";
const cardCls =
  "rounded-xl border border-black/10 bg-white/70 p-4 shadow-sm dark:border-white/10 dark:bg-white/5";

export default function PdfWorkbenchApp() {
  const [tab, setTab] = useState<Tab>("merge");
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  // merge
  const [mergeFiles, setMergeFiles] = useState<PdfFileEntry[]>([]);
  // split
  const [splitFile, setSplitFile] = useState<PdfFileEntry | null>(null);
  const [range, setRange] = useState("");
  // edit
  const [editFile, setEditFile] = useState<PdfFileEntry | null>(null);
  const [editPages, setEditPages] = useState<EditPage[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  // images -> pdf
  const [imageFiles, setImageFiles] = useState<{ id: string; name: string; file: File }[]>([]);
  // pdf -> images
  const [toImgFile, setToImgFile] = useState<PdfFileEntry | null>(null);
  const [toImgScale, setToImgScale] = useState(2);
  const [toImgFormat, setToImgFormat] = useState<"png" | "jpeg">("png");

  const mergeInput = useRef<HTMLInputElement>(null);
  const splitInput = useRef<HTMLInputElement>(null);
  const editInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const toImgInput = useRef<HTMLInputElement>(null);

  const fail = (e: unknown) =>
    setStatus({ ok: false, text: t("エラー：{message}", { message: e instanceof Error ? e.message : String(e) }) });

  async function readPdf(file: File): Promise<PdfFileEntry> {
    const bytes = await file.arrayBuffer();
    const doc = await PDFDocument.load(bytes.slice(0), { ignoreEncryption: true });
    return { id: nextId(), name: file.name, bytes, pages: doc.getPageCount() };
  }

  async function onPickPdfs(
    files: FileList | null,
    apply: (entries: PdfFileEntry[]) => void,
  ) {
    if (!files?.length) return;
    setBusy(t("読み込み中…"));
    setStatus(null);
    try {
      const entries: PdfFileEntry[] = [];
      for (const f of Array.from(files)) entries.push(await readPdf(f));
      apply(entries);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  // ---- merge ------------------------------------------------------------
  async function doMerge() {
    if (mergeFiles.length < 2) return;
    setBusy(t("処理中…"));
    setStatus(null);
    try {
      const out = await PDFDocument.create();
      for (const entry of mergeFiles) {
        const src = await PDFDocument.load(entry.bytes.slice(0), { ignoreEncryption: true });
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach((p) => out.addPage(p));
        await tick();
      }
      download(await out.save(), "merged.pdf", "application/pdf");
      setStatus({ ok: true, text: t("完了しました：{name}", { name: "merged.pdf" }) });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  // ---- split ------------------------------------------------------------
  async function doSplit() {
    if (!splitFile) return;
    const indices = parseRange(range, splitFile.pages);
    if (!indices) {
      setStatus({ ok: false, text: t("ページ範囲が正しくありません。") });
      return;
    }
    setBusy(t("処理中…"));
    setStatus(null);
    try {
      const src = await PDFDocument.load(splitFile.bytes.slice(0), { ignoreEncryption: true });
      const out = await PDFDocument.create();
      const pages = await out.copyPages(src, indices);
      pages.forEach((p) => out.addPage(p));
      download(await out.save(), "extracted.pdf", "application/pdf");
      setStatus({ ok: true, text: t("完了しました：{name}", { name: "extracted.pdf" }) });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  // ---- page edit ----------------------------------------------------------
  async function loadEditFile(files: FileList | null) {
    if (!files?.length) return;
    setBusy(t("読み込み中…"));
    setStatus(null);
    try {
      const entry = await readPdf(files[0]);
      const thumbs = await renderThumbs(entry.bytes);
      setEditFile(entry);
      setEditPages(thumbs.map((thumb, i) => ({ src: i, rot: 0, thumb })));
      setSelected(new Set());
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  function toggleSelect(pos: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(pos)) next.delete(pos);
      else next.add(pos);
      return next;
    });
  }

  function movePage(pos: number, dir: -1 | 1) {
    setEditPages((prev) => {
      const next = [...prev];
      const target = pos + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[pos], next[target]] = [next[target], next[pos]];
      return next;
    });
    setSelected(new Set());
  }

  async function doExportEdit() {
    if (!editFile || editPages.length === 0) return;
    setBusy(t("処理中…"));
    setStatus(null);
    try {
      const src = await PDFDocument.load(editFile.bytes.slice(0), { ignoreEncryption: true });
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, editPages.map((p) => p.src));
      copied.forEach((page, i) => {
        const extra = editPages[i].rot % 360;
        if (extra !== 0) {
          page.setRotation(degrees((page.getRotation().angle + extra) % 360));
        }
        out.addPage(page);
      });
      download(await out.save(), "edited.pdf", "application/pdf");
      setStatus({ ok: true, text: t("完了しました：{name}", { name: "edited.pdf" }) });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  // ---- split into single-page PDFs -----------------------------------------
  async function doSplitAll() {
    if (!splitFile) return;
    setBusy(t("処理中…"));
    setStatus(null);
    try {
      const src = await PDFDocument.load(splitFile.bytes.slice(0), { ignoreEncryption: true });
      const base = splitFile.name.replace(/\.pdf$/i, "");
      for (let i = 0; i < splitFile.pages; i++) {
        setBusy(t("変換中… {done}/{total} ページ", { done: i + 1, total: splitFile.pages }));
        const out = await PDFDocument.create();
        const [page] = await out.copyPages(src, [i]);
        out.addPage(page);
        download(await out.save(), `${base}-page${i + 1}.pdf`, "application/pdf");
        await tick();
      }
      setStatus({ ok: true, text: t("完了しました：{name}", { name: `${base}-page*.pdf` }) });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  // ---- images -> pdf ------------------------------------------------------
  async function doImagesToPdf() {
    if (imageFiles.length === 0) return;
    setBusy(t("処理中…"));
    setStatus(null);
    try {
      const out = await PDFDocument.create();
      for (const { file } of imageFiles) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const isPng = file.type === "image/png" || /\.png$/i.test(file.name);
        const img = isPng ? await out.embedPng(bytes) : await out.embedJpg(bytes);
        const page = out.addPage([img.width, img.height]);
        page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
        await tick();
      }
      download(await out.save(), "images.pdf", "application/pdf");
      setStatus({ ok: true, text: t("完了しました：{name}", { name: "images.pdf" }) });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  // ---- pdf -> images --------------------------------------------------------
  async function doPdfToImages() {
    if (!toImgFile) return;
    setStatus(null);
    try {
      const doc = await pdfjsLib.getDocument({ data: toImgFile.bytes.slice(0) }).promise;
      const base = toImgFile.name.replace(/\.pdf$/i, "");
      try {
        for (let n = 1; n <= doc.numPages; n++) {
          setBusy(t("変換中… {done}/{total} ページ", { done: n, total: doc.numPages }));
          const page = await doc.getPage(n);
          const viewport = page.getViewport({ scale: toImgScale });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("canvas unavailable");
          if (toImgFormat === "jpeg") {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
          }
          await page.render({ canvasContext: ctx, viewport }).promise;
          const mime = toImgFormat === "jpeg" ? "image/jpeg" : "image/png";
          const ext = toImgFormat === "jpeg" ? "jpg" : "png";
          const blob = await new Promise<Blob | null>((res) =>
            canvas.toBlob(res, mime, toImgFormat === "jpeg" ? 0.92 : undefined),
          );
          if (blob) download(blob, `${base}-page${n}.${ext}`, mime);
          await tick();
        }
      } finally {
        await doc.destroy();
      }
      const ext = toImgFormat === "jpeg" ? "jpg" : "png";
      setStatus({ ok: true, text: t("完了しました：{name}", { name: `${base}-page*.${ext}` }) });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  const fileRow = (entry: PdfFileEntry, onRemove: () => void, move?: (dir: -1 | 1) => void) => (
    <div key={entry.id} className="flex items-center gap-2 rounded-lg bg-black/5 px-3 py-2 dark:bg-white/10">
      <span className="min-w-0 flex-1 truncate text-sm">{entry.name}</span>
      <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
        {t("{count} ページ", { count: entry.pages })}
      </span>
      {move && (
        <>
          <button type="button" className={smallBtn} onClick={() => move(-1)}>{t("上へ")}</button>
          <button type="button" className={smallBtn} onClick={() => move(1)}>{t("下へ")}</button>
        </>
      )}
      <button type="button" className={smallBtn} onClick={onRemove}>{t("削除")}</button>
    </div>
  );

  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-black/10 px-5 py-4 dark:border-white/10">
        <h1 className="text-lg font-bold">{<I18nText jp={"PDFワークベンチ"} />}</h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {t("すべての処理はこの端末のブラウザ内で行われ、ファイルが外部に送信されることはありません。")}
        </p>
        <nav className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={tabBtn(tab === "merge")} onClick={() => setTab("merge")}>{t("結合")}</button>
          <button type="button" className={tabBtn(tab === "split")} onClick={() => setTab("split")}>{t("分割")}</button>
          <button type="button" className={tabBtn(tab === "edit")} onClick={() => setTab("edit")}>{t("ページ編集")}</button>
          <button type="button" className={tabBtn(tab === "images")} onClick={() => setTab("images")}>{t("画像→PDF")}</button>
          <button type="button" className={tabBtn(tab === "toimages")} onClick={() => setTab("toimages")}>{t("PDF→画像")}</button>
        </nav>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <div className="mx-auto flex max-w-3xl flex-col gap-4">
          {busy && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-600 dark:bg-red-500/10 dark:text-red-300">
              {busy}
            </div>
          )}
          {status && (
            <div
              className={`rounded-lg px-3 py-2 text-sm ${
                status.ok
                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                  : "bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-300"
              }`}
            >
              {status.text}
            </div>
          )}

          {tab === "merge" && (
            <section className={`${cardCls} flex flex-col gap-3`}>
              <input
                ref={mergeInput}
                type="file"
                accept="application/pdf"
                multiple
                className="hidden"
                onChange={(e) => {
                  void onPickPdfs(e.target.files, (entries) =>
                    setMergeFiles((prev) => [...prev, ...entries]),
                  );
                  e.target.value = "";
                }}
              />
              <button type="button" className={actionBtn} onClick={() => mergeInput.current?.click()}>
                {t("PDFファイルを追加")}
              </button>
              {mergeFiles.map((entry, i) =>
                fileRow(
                  entry,
                  () => setMergeFiles((prev) => prev.filter((f) => f.id !== entry.id)),
                  (dir) =>
                    setMergeFiles((prev) => {
                      const next = [...prev];
                      const target = i + dir;
                      if (target < 0 || target >= next.length) return prev;
                      [next[i], next[target]] = [next[target], next[i]];
                      return next;
                    }),
                ),
              )}
              <button
                type="button"
                className={actionBtn}
                disabled={!!busy || mergeFiles.length < 2}
                onClick={() => void doMerge()}
              >
                {t("結合してダウンロード")}
              </button>
              {mergeFiles.length < 2 && (
                <p className="text-xs text-slate-500 dark:text-slate-400">{t("PDFを2つ以上追加してください。")}</p>
              )}
            </section>
          )}

          {tab === "split" && (
            <section className={`${cardCls} flex flex-col gap-3`}>
              <input
                ref={splitInput}
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => {
                  void onPickPdfs(e.target.files, (entries) => setSplitFile(entries[0] ?? null));
                  e.target.value = "";
                }}
              />
              <button type="button" className={actionBtn} onClick={() => splitInput.current?.click()}>
                {t("PDFファイルを追加")}
              </button>
              {splitFile && fileRow(splitFile, () => setSplitFile(null))}
              <label className="flex flex-col gap-1 text-sm">
                {t("ページ範囲（例：1-3,5）")}
                <input
                  type="text"
                  value={range}
                  onChange={(e) => setRange(e.target.value)}
                  placeholder="1-3,5"
                  className="rounded-lg border border-black/10 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-white/5"
                />
              </label>
              <button
                type="button"
                className={actionBtn}
                disabled={!!busy || !splitFile}
                onClick={() => void doSplit()}
              >
                {t("抽出してダウンロード")}
              </button>
              <button
                type="button"
                className={actionBtn}
                disabled={!!busy || !splitFile}
                onClick={() => void doSplitAll()}
              >
                {t("1ページずつに分割してダウンロード")}
              </button>
            </section>
          )}

          {tab === "edit" && (
            <section className={`${cardCls} flex flex-col gap-3`}>
              <input
                ref={editInput}
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => {
                  void loadEditFile(e.target.files);
                  e.target.value = "";
                }}
              />
              <button type="button" className={actionBtn} onClick={() => editInput.current?.click()}>
                {t("PDFファイルを追加")}
              </button>
              {editFile && (
                <p className="text-sm">
                  {editFile.name}（{t("{count} ページ", { count: editFile.pages })}）
                </p>
              )}
              {editPages.length > 0 && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {t("{selected} / {total} ページ選択中", { selected: selected.size, total: editPages.length })}
                    </span>
                    <button
                      type="button"
                      className={smallBtn}
                      onClick={() => setSelected(new Set(editPages.map((_, i) => i)))}
                    >
                      {t("すべて選択")}
                    </button>
                    <button
                      type="button"
                      className={smallBtn}
                      disabled={selected.size === 0}
                      onClick={() => setSelected(new Set())}
                    >
                      {t("選択を解除")}
                    </button>
                    <button
                      type="button"
                      className={smallBtn}
                      disabled={selected.size === 0}
                      onClick={() => {
                        setEditPages((prev) => {
                          const next: EditPage[] = [];
                          prev.forEach((p, i) => {
                            next.push(p);
                            if (selected.has(i)) next.push({ ...p });
                          });
                          return next;
                        });
                        setSelected(new Set());
                      }}
                    >
                      {t("選択中を複製")}
                    </button>
                    <button
                      type="button"
                      className={smallBtn}
                      disabled={selected.size === 0}
                      onClick={() =>
                        setEditPages((prev) =>
                          prev.map((p, i) => (selected.has(i) ? { ...p, rot: (p.rot + 270) % 360 } : p)),
                        )
                      }
                    >
                      {t("左回転")}
                    </button>
                    <button
                      type="button"
                      className={smallBtn}
                      disabled={selected.size === 0}
                      onClick={() =>
                        setEditPages((prev) =>
                          prev.map((p, i) => (selected.has(i) ? { ...p, rot: (p.rot + 90) % 360 } : p)),
                        )
                      }
                    >
                      {t("右回転")}
                    </button>
                    <button
                      type="button"
                      className={smallBtn}
                      disabled={selected.size === 0}
                      onClick={() => {
                        setEditPages((prev) => prev.filter((_, i) => !selected.has(i)));
                        setSelected(new Set());
                      }}
                    >
                      {t("選択中を削除")}
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
                    {editPages.map((page, pos) => (
                      <div
                        key={`${page.src}-${pos}`}
                        className={`flex flex-col gap-1 rounded-lg border p-1.5 ${
                          selected.has(pos)
                            ? "border-red-500 bg-red-50 dark:bg-red-500/10"
                            : "border-black/10 dark:border-white/10"
                        }`}
                      >
                        <button type="button" onClick={() => toggleSelect(pos)} className="block">
                          <img
                            src={page.thumb}
                            alt={`${pos + 1}`}
                            className="w-full rounded bg-white"
                            style={page.rot ? { transform: `rotate(${page.rot}deg)` } : undefined}
                          />
                        </button>
                        <span className="text-center text-xs text-slate-500 dark:text-slate-400">
                          {pos + 1}
                          {page.rot ? ` · ↻${page.rot}°` : ""}
                        </span>
                        <div className="flex justify-center gap-1">
                          <button type="button" className={smallBtn} onClick={() => movePage(pos, -1)}><LucideGlyph name="chevron-left" size={13} /></button>
                          <button type="button" className={smallBtn} onClick={() => movePage(pos, 1)}><LucideGlyph name="chevron-right" size={13} /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    className={actionBtn}
                    disabled={!!busy || editPages.length === 0}
                    onClick={() => void doExportEdit()}
                  >
                    {t("並べ替え・回転・削除を反映してダウンロード")}
                  </button>
                </>
              )}
            </section>
          )}

          {tab === "images" && (
            <section className={`${cardCls} flex flex-col gap-3`}>
              <input
                ref={imageInput}
                type="file"
                accept="image/png,image/jpeg"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  setImageFiles((prev) => [
                    ...prev,
                    ...files.map((file) => ({ id: nextId(), name: file.name, file })),
                  ]);
                  e.target.value = "";
                }}
              />
              <button type="button" className={actionBtn} onClick={() => imageInput.current?.click()}>
                {t("画像ファイルを追加")}
              </button>
              {imageFiles.map((entry, i) => (
                <div key={entry.id} className="flex items-center gap-2 rounded-lg bg-black/5 px-3 py-2 dark:bg-white/10">
                  <span className="min-w-0 flex-1 truncate text-sm">{entry.name}</span>
                  <button
                    type="button"
                    className={smallBtn}
                    onClick={() =>
                      setImageFiles((prev) => {
                        const next = [...prev];
                        const target = i - 1;
                        if (target < 0) return prev;
                        [next[i], next[target]] = [next[target], next[i]];
                        return next;
                      })
                    }
                  >
                    {t("上へ")}
                  </button>
                  <button
                    type="button"
                    className={smallBtn}
                    onClick={() =>
                      setImageFiles((prev) => {
                        const next = [...prev];
                        const target = i + 1;
                        if (target >= next.length) return prev;
                        [next[i], next[target]] = [next[target], next[i]];
                        return next;
                      })
                    }
                  >
                    {t("下へ")}
                  </button>
                  <button
                    type="button"
                    className={smallBtn}
                    onClick={() => setImageFiles((prev) => prev.filter((f) => f.id !== entry.id))}
                  >
                    {t("削除")}
                  </button>
                </div>
              ))}
              <button
                type="button"
                className={actionBtn}
                disabled={!!busy || imageFiles.length === 0}
                onClick={() => void doImagesToPdf()}
              >
                {t("画像をPDFにしてダウンロード")}
              </button>
              {imageFiles.length === 0 && (
                <p className="text-xs text-slate-500 dark:text-slate-400">{t("画像を1つ以上追加してください。")}</p>
              )}
            </section>
          )}

          {tab === "toimages" && (
            <section className={`${cardCls} flex flex-col gap-3`}>
              <input
                ref={toImgInput}
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => {
                  void onPickPdfs(e.target.files, (entries) => setToImgFile(entries[0] ?? null));
                  e.target.value = "";
                }}
              />
              <button type="button" className={actionBtn} onClick={() => toImgInput.current?.click()}>
                {t("PDFファイルを追加")}
              </button>
              {toImgFile && fileRow(toImgFile, () => setToImgFile(null))}
              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-2 text-sm">
                  {t("倍率")}
                  <select
                    value={toImgScale}
                    onChange={(e) => setToImgScale(Number(e.target.value))}
                    className="rounded-lg border border-black/10 bg-white px-2 py-1.5 text-sm dark:border-white/15 dark:bg-white/5"
                  >
                    <option value={1}>1x</option>
                    <option value={2}>2x</option>
                    <option value={3}>3x</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 text-sm">
                  {t("形式")}
                  <select
                    value={toImgFormat}
                    onChange={(e) => setToImgFormat(e.target.value as "png" | "jpeg")}
                    className="rounded-lg border border-black/10 bg-white px-2 py-1.5 text-sm dark:border-white/15 dark:bg-white/5"
                  >
                    <option value="png">PNG</option>
                    <option value="jpeg">JPEG</option>
                  </select>
                </label>
              </div>
              <button
                type="button"
                className={actionBtn}
                disabled={!!busy || !toImgFile}
                onClick={() => void doPdfToImages()}
              >
                {t("各ページを画像としてダウンロード")}
              </button>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
