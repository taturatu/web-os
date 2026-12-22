import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LucideGlyph } from "../components/AppIcon";

import { t } from "../lib/i18n";
import "./i18n/SlidesApp";
import { I18nText } from "../components/I18nText";

/**
 * Markdown Slides — Wave 4 (2026-12-13).
 *
 * Write Markdown on the left, get slides on the right: the source is
 * split on lines that are exactly `---`, and each chunk becomes one
 * slide. The renderer is a small self-contained safe renderer (React
 * nodes only, no dangerouslySetInnerHTML) covering headings, lists,
 * emphasis, inline code, code blocks, quotes, links and images — the
 * same subset MarkdownApp renders. Includes a presentation mode
 * (fullscreen-style overlay, arrow keys / click navigation, page
 * numbers, progress bar), an overview grid, a light/dark slide theme,
 * split edit/preview, and auto-save to localStorage (webos.slides.*).
 */

const CONTENT_KEY = "webos.slides.content.v1";
const THEME_KEY = "webos.slides.theme.v1";

const sampleText = () =>
  t("# はじめてのスライド\n\n--- の行で区切ると **スライド** になります。\n\n- 見出しとリスト\n- *強調* と `コード`\n\n---\n\n# 2枚目\n\n矢印キーやクリックで進めます。\n\n---\n\n# おわり\n\nおつかれさまでした！");

function loadContent(): string {
  try {
    return localStorage.getItem(CONTENT_KEY) ?? sampleText();
  } catch {
    return sampleText();
  }
}

function splitSlides(src: string): string[] {
  const slides = src.split(/^\s*---\s*$/m).map((s) => s.trim());
  return slides.length > 0 ? slides : [""];
}

function joinSlides(parts: string[]): string {
  return `${parts.map((s) => s.trim()).join("\n\n---\n\n")}\n`;
}

function formatElapsed(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/* ---------- minimal safe Markdown renderer ---------- */

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const re =
    /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\n]+\*)|(~~[^~]+~~)|(!\[[^\]]*\]\((?:https?:\/\/)[^)\s]+\))|(\[[^\]]+\]\((?:https?:\/\/|mailto:)[^)\s]+\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const tok = m[0];
    const key = `${keyPrefix}-${k++}`;
    if (tok.startsWith("`")) {
      nodes.push(
        <code key={key} className="rounded bg-black/10 px-1 py-0.5 font-mono text-[0.85em] dark:bg-white/15">
          {tok.slice(1, -1)}
        </code>,
      );
    } else if (tok.startsWith("**")) {
      nodes.push(<strong key={key}>{renderInline(tok.slice(2, -2), key)}</strong>);
    } else if (tok.startsWith("~~")) {
      nodes.push(<del key={key}>{tok.slice(2, -2)}</del>);
    } else if (tok.startsWith("*")) {
      nodes.push(<em key={key}>{tok.slice(1, -1)}</em>);
    } else if (tok.startsWith("!")) {
      const img = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(tok);
      if (img) {
        nodes.push(<img key={key} src={img[2]} alt={img[1]} className="max-h-[50vh] max-w-full rounded-lg" loading="lazy" />);
      } else {
        nodes.push(tok);
      }
    } else {
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(tok);
      if (link) {
        nodes.push(
          <a key={key} href={link[2]} target="_blank" rel="noreferrer" className="text-sky-500 underline">
            {link[1]}
          </a>,
        );
      } else {
        nodes.push(tok);
      }
    }
    last = m.index + tok.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function renderSlide(src: string, large: boolean): ReactNode[] {
  const lines = src.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;
  const nextKey = () => `s${key++}`;
  const hCls = large
    ? ["text-5xl", "text-4xl", "text-3xl", "text-2xl"]
    : ["text-3xl", "text-2xl", "text-xl", "text-lg"];

  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      blocks.push(
        <pre key={nextKey()} className={`overflow-x-auto rounded-xl bg-black/80 p-3 font-mono leading-relaxed text-slate-100 ${large ? "text-base" : "text-xs"}`}>
          {buf.join("\n")}
        </pre>,
      );
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push(
        <div key={nextKey()} className={`${hCls[heading[1].length - 1]} font-bold leading-snug`}>
          {renderInline(heading[2], nextKey())}
        </div>,
      );
      i++;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      blocks.push(
        <blockquote key={nextKey()} className="rounded-r-xl border-l-4 border-sky-500/60 bg-black/5 py-1 pl-3 opacity-90 dark:bg-white/5">
          {buf.map((b, j) => (
            <p key={j}>{renderInline(b, `${nextKey()}-${j}`)}</p>
          ))}
        </blockquote>,
      );
      continue;
    }
    if (/^\s*[-*]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const itemRe = ordered ? /^\s*\d+[.)]\s+(.*)$/ : /^\s*[-*]\s+(.*)$/;
      const items: string[] = [];
      while (i < lines.length) {
        const mm = itemRe.exec(lines[i]);
        if (!mm) break;
        items.push(mm[1]);
        i++;
      }
      const ListTag = ordered ? "ol" : "ul";
      blocks.push(
        <ListTag key={nextKey()} className={`${ordered ? "list-decimal" : "list-disc"} space-y-1 pl-7 text-left`}>
          {items.map((item, j) => (
            <li key={j}>{renderInline(item, `${nextKey()}-${j}`)}</li>
          ))}
        </ListTag>,
      );
      continue;
    }
    if (line.trim() === "") {
      i++;
      continue;
    }
    const buf: string[] = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,4}\s|```|>|\s*[-*]\s|\s*\d+[.)]\s)/.test(lines[i])
    ) {
      buf.push(lines[i++]);
    }
    blocks.push(
      <p key={nextKey()} className="leading-relaxed">
        {buf.map((b, j) => (
          <span key={j}>
            {j > 0 && <br />}
            {renderInline(b, `${nextKey()}-${j}`)}
          </span>
        ))}
      </p>,
    );
  }
  return blocks;
}

/* ---------- component ---------- */

type SlideTheme = "light" | "dark";

export default function SlidesApp() {
  const [content, setContent] = useState<string>(loadContent);
  const [theme, setTheme] = useState<SlideTheme>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  const [current, setCurrent] = useState(0);
  const [mode, setMode] = useState<"edit" | "grid" | "present">("edit");
  const [elapsed, setElapsed] = useState(0);
  const [blank, setBlank] = useState(false);
  const presentRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const slides = useMemo(() => splitSlides(content), [content]);
  const safeCurrent = Math.min(current, slides.length - 1);

  useEffect(() => {
    const timer = setTimeout(() => {
      try { localStorage.setItem(CONTENT_KEY, content); } catch { /* ignore */ }
    }, 400);
    return () => clearTimeout(timer);
  }, [content]);

  useEffect(() => {
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* ignore */ }
  }, [theme]);

  const go = useCallback(
    (delta: number) => {
      setCurrent((c) => Math.min(slides.length - 1, Math.max(0, c + delta)));
    },
    [slides.length],
  );

  // Presentation timer: counts up while presenting (paused on blank).
  useEffect(() => {
    if (mode !== "present" || blank) return;
    const id = window.setInterval(() => setElapsed((v) => v + 1), 1000);
    return () => window.clearInterval(id);
  }, [mode, blank]);

  const applySlides = useCallback(
    (next: string[], nextCurrent: number) => {
      setContent(joinSlides(next));
      setCurrent(Math.min(next.length - 1, Math.max(0, nextCurrent)));
    },
    [],
  );

  const duplicateSlide = useCallback(() => {
    const next = [...slides];
    next.splice(safeCurrent + 1, 0, slides[safeCurrent] ?? "");
    applySlides(next, safeCurrent + 1);
  }, [slides, safeCurrent, applySlides]);

  const deleteSlide = useCallback(() => {
    if (slides.length <= 1) return;
    if (!window.confirm(t("現在のスライドを削除しますか？"))) return;
    const next = slides.filter((_, i) => i !== safeCurrent);
    applySlides(next, Math.min(safeCurrent, next.length - 1));
  }, [slides, safeCurrent, applySlides]);

  const moveSlide = useCallback(
    (delta: number) => {
      const target = safeCurrent + delta;
      if (target < 0 || target >= slides.length) return;
      const next = [...slides];
      const [item] = next.splice(safeCurrent, 1);
      next.splice(target, 0, item);
      applySlides(next, target);
    },
    [slides, safeCurrent, applySlides],
  );

  // Wrap / prefix the textarea selection so formatting really edits the source.
  const wrapSelection = useCallback(
    (before: string, after: string, placeholder: string, linePrefix = false) => {
      const el = textareaRef.current;
      if (!el) return;
      const start = el.selectionStart ?? content.length;
      const end = el.selectionEnd ?? start;
      const selected = content.slice(start, end) || placeholder;
      const wrapped = linePrefix
        ? selected.split("\n").map((l) => `${before}${l}`).join("\n")
        : `${before}${selected}${after}`;
      const next = content.slice(0, start) + wrapped + content.slice(end);
      setContent(next);
      requestAnimationFrame(() => {
        el.focus();
        const selStart = linePrefix ? start : start + before.length;
        const selEnd = linePrefix ? start + wrapped.length : start + before.length + selected.length;
        el.setSelectionRange(selStart, selEnd);
      });
    },
    [content],
  );

  const insertSlideBreak = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    const pos = el.selectionStart ?? content.length;
    const insert = "\n\n---\n\n# " + t("新しいスライド") + "\n\n";
    setContent(content.slice(0, pos) + insert + content.slice(pos));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(pos + insert.length, pos + insert.length);
    });
  }, [content]);

  const startPresent = (from: number) => {
    setCurrent(from);
    setElapsed(0);
    setBlank(false);
    setMode("present");
    requestAnimationFrame(() => {
      try {
        void presentRef.current?.requestFullscreen?.().catch(() => { /* overlay alone is fine */ });
      } catch { /* fullscreen unavailable — overlay still covers the app */ }
    });
  };

  const endPresent = useCallback(() => {
    setBlank(false);
    setMode("edit");
    try {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => { /* ignore */ });
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    if (mode !== "present") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") endPresent();
      else if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") { e.preventDefault(); go(1); }
      else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); go(-1); }
      else if (e.key === "Home") setCurrent(0);
      else if (e.key === "End") setCurrent(slides.length - 1);
      else if (e.key === "b" || e.key === "B" || e.key === ".") setBlank((v) => !v);
      else if (e.key === "r" || e.key === "R") setElapsed(0);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, go, endPresent, slides.length]);

  const addSlide = () => {
    setContent((c) => `${c.replace(/\s+$/, "")}\n\n---\n\n# ${t("新しいスライド")}\n\n${t("ここに内容を書きます")}\n`);
    setCurrent(slides.length); // the appended slide becomes the last one
  };

  const slideSurface =
    theme === "dark"
      ? "bg-slate-900 text-slate-100"
      : "bg-white text-slate-800 ring-1 ring-black/10";
  const toolBtn =
    "rounded-full bg-black/5 px-3 py-1.5 text-xs font-medium hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/20";
  const activeBtn = "bg-sky-600 text-white hover:bg-sky-500";

  const renderOne = (idx: number, large: boolean) => (
    <div className={`flex h-full flex-col items-center justify-center gap-4 overflow-hidden p-6 text-center ${large ? "text-2xl" : "text-base"} ${slideSurface} rounded-xl`}>
      {renderSlide(slides[idx] ?? "", large)}
    </div>
  );

  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-black/10 px-2 py-1.5 dark:border-white/10">
        <span className="mr-1 text-sm font-bold">{<I18nText jp={"Markdownスライド"} />}</span>
        <button type="button" className={`${toolBtn} ${mode === "edit" ? activeBtn : ""}`} onClick={() => setMode("edit")}>{t("編集")}</button>
        <button type="button" className={`${toolBtn} ${mode === "grid" ? activeBtn : ""}`} onClick={() => setMode("grid")}>{t("一覧")}</button>
        <button type="button" className="rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500" onClick={() => startPresent(safeCurrent)}>
          <span className="inline-flex items-center gap-1"><LucideGlyph name="play" size={12} /> {t("発表する")}</span>
        </button>
        <button type="button" className={toolBtn} onClick={addSlide}>＋ {t("スライドを追加")}</button>
        <span className="mx-1 h-5 w-px bg-black/15 dark:bg-white/15" />
        <button type="button" className={`${toolBtn} ${theme === "light" ? activeBtn : ""}`} onClick={() => setTheme("light")}><span className="inline-flex items-center gap-1"><LucideGlyph name="sun" size={12} /> {t("明るいテーマ")}</span></button>
        <button type="button" className={`${toolBtn} ${theme === "dark" ? activeBtn : ""}`} onClick={() => setTheme("dark")}><span className="inline-flex items-center gap-1"><LucideGlyph name="moon" size={12} /> {t("暗いテーマ")}</span></button>
        <span className="ml-auto text-xs text-slate-500 dark:text-slate-400">
          {t("スライド {cur} / {total}", { cur: safeCurrent + 1, total: slides.length })}
        </span>
      </div>

      {mode === "grid" ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {slides.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => { setCurrent(idx); setMode("edit"); }}
                onDoubleClick={() => startPresent(idx)}
                className={`relative aspect-video overflow-hidden rounded-xl text-left ring-2 ${idx === safeCurrent ? "ring-sky-500" : "ring-transparent"}`}
              >
                <div className="pointer-events-none h-full origin-top-left scale-[0.999]">{renderOne(idx, false)}</div>
                <span className="absolute bottom-1 right-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white">{idx + 1}</span>
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{t("--- の行でスライドを区切ります。見出し・リスト・強調・コード・画像に対応しています")}</p>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <div className="flex min-h-0 flex-1 flex-col border-black/10 dark:border-white/10 md:border-r">
            <div className="flex flex-wrap items-center gap-1 border-b border-black/10 px-2 py-1.5 dark:border-white/10" aria-label={t("書式")}>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{t("書式")}</span>
              <button type="button" className={toolBtn} onClick={() => wrapSelection("# ", "", t("見出し"))}>H1 {t("見出し")}</button>
              <button type="button" className={toolBtn} onClick={() => wrapSelection("**", "**", t("太字"))}><strong>{t("太字")}</strong></button>
              <button type="button" className={toolBtn} onClick={() => wrapSelection("*", "*", t("斜体"))}><em>{t("斜体")}</em></button>
              <button type="button" className={toolBtn} onClick={() => wrapSelection("- ", "", t("リスト"), true)}>{t("リスト")}</button>
              <button type="button" className={toolBtn} onClick={() => wrapSelection("> ", "", t("引用"), true)}>{t("引用")}</button>
              <button type="button" className={toolBtn} onClick={() => wrapSelection("`", "`", t("コード"))}>{t("コード")}</button>
              <button type="button" className={toolBtn} onClick={insertSlideBreak}>＋ {t("スライド区切り")}</button>
            </div>
            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              spellCheck={false}
              placeholder={t("ここにMarkdownを書きます")}
              className="min-h-40 flex-1 resize-none bg-white/60 p-3 font-mono text-sm leading-relaxed outline-none placeholder:text-slate-400 dark:bg-slate-900/60"
            />
            <p className="border-t border-black/10 px-3 py-1.5 text-[11px] text-slate-500 dark:border-white/10 dark:text-slate-400">
              {t("--- の行でスライドを区切ります。見出し・リスト・強調・コード・画像に対応しています")}
            </p>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
            <div className="min-h-0 flex-1">{renderOne(safeCurrent, false)}</div>
            <div className="flex items-center justify-center gap-2">
              <button type="button" className={toolBtn} onClick={() => go(-1)} disabled={safeCurrent === 0}><span className="inline-flex items-center gap-1"><LucideGlyph name="chevron-left" size={12} /> {t("前へ")}</span></button>
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("スライド {cur} / {total}", { cur: safeCurrent + 1, total: slides.length })}</span>
              <button type="button" className={toolBtn} onClick={() => go(1)} disabled={safeCurrent >= slides.length - 1}><span className="inline-flex items-center gap-1">{t("次へ")} <LucideGlyph name="chevron-right" size={12} /></span></button>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-1.5" aria-label={t("スライド操作")}>
              <button type="button" className={toolBtn} onClick={duplicateSlide}>⧉ {t("複製")}</button>
              <button type="button" className={toolBtn} onClick={() => moveSlide(-1)} disabled={safeCurrent === 0}><span className="inline-flex items-center gap-1"><LucideGlyph name="chevron-up" size={12} /> {t("前に移動")}</span></button>
              <button type="button" className={toolBtn} onClick={() => moveSlide(1)} disabled={safeCurrent >= slides.length - 1}><span className="inline-flex items-center gap-1"><LucideGlyph name="chevron-down" size={12} /> {t("後ろに移動")}</span></button>
              <button type="button" className={`${toolBtn} text-red-600 dark:text-red-400`} onClick={deleteSlide} disabled={slides.length <= 1}><span className="inline-flex items-center gap-1"><LucideGlyph name="trash-2" size={12} /> {t("削除")}</span></button>
            </div>
            {slides.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {slides.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setCurrent(idx)}
                    className={`h-14 w-24 shrink-0 overflow-hidden rounded-lg ring-2 ${idx === safeCurrent ? "ring-sky-500" : "ring-black/10 dark:ring-white/10"}`}
                  >
                    <div className="pointer-events-none h-full scale-[0.999]">{renderOne(idx, false)}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="flex items-center gap-3 border-t border-black/10 px-3 py-1.5 text-[11px] text-slate-500 dark:border-white/10 dark:text-slate-400">
        <span>{t("自動保存済み")}</span>
      </div>

      {mode === "present" && (
        <div
          ref={presentRef}
          className={`fixed inset-0 z-50 flex flex-col ${theme === "dark" ? "bg-black" : "bg-slate-200"}`}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (e.clientX - rect.left < rect.width * 0.25) go(-1);
            else go(1);
          }}
        >
          {blank ? (
            <div
              className="flex min-h-0 flex-1 items-center justify-center bg-black p-4 text-center text-sm text-white/60"
              onClick={(e) => { e.stopPropagation(); setBlank(false); }}
            >
              {t("ブランク表示中です。Bキーかクリックで戻ります")}
            </div>
          ) : (
            <div className="min-h-0 flex-1 p-4 sm:p-8">{renderOne(safeCurrent, true)}</div>
          )}
          <div className="flex flex-wrap items-center gap-3 px-4 pb-3" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="rounded-full bg-black/50 px-3 py-1.5 text-xs font-medium text-white hover:bg-black/70" onClick={() => go(-1)} disabled={safeCurrent === 0}><span className="inline-flex items-center gap-1"><LucideGlyph name="chevron-left" size={12} /> {t("前へ")}</span></button>
            <span className="inline-flex items-center gap-1 rounded-full bg-black/50 px-2.5 py-1.5 font-mono text-xs text-white" title={t("経過時間")}><LucideGlyph name="timer" size={12} /> {formatElapsed(elapsed)}</span>
            <button type="button" className="rounded-full bg-black/50 px-3 py-1.5 text-xs font-medium text-white hover:bg-black/70" onClick={() => setElapsed(0)}>{t("タイマーをリセット")}</button>
            <button type="button" className="rounded-full bg-black/50 px-3 py-1.5 text-xs font-medium text-white hover:bg-black/70" onClick={() => setBlank((v) => !v)}>{t("ブランク (B)")}</button>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/25">
              <div className="h-full bg-sky-500 transition-all" style={{ width: `${((safeCurrent + 1) / slides.length) * 100}%` }} />
            </div>
            <span className="text-xs font-medium text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.6)]">
              {t("スライド {cur} / {total}", { cur: safeCurrent + 1, total: slides.length })}
            </span>
            <button type="button" className="rounded-full bg-black/50 px-3 py-1.5 text-xs font-medium text-white hover:bg-black/70" onClick={() => go(1)} disabled={safeCurrent >= slides.length - 1}><span className="inline-flex items-center gap-1">{t("次へ")} <LucideGlyph name="chevron-right" size={12} /></span></button>
            <button type="button" className="rounded-full bg-black/50 px-3 py-1.5 text-xs font-medium text-white hover:bg-black/70" onClick={endPresent}>{t("発表を終える (Esc)")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
