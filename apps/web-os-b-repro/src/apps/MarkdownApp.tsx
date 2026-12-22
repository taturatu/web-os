import { useMemo, useState, type ReactNode } from "react";

/**
 * Markdown preview: edit on the left, rendered preview on the right.
 * A small, safe renderer (no dangerouslySetInnerHTML — everything is
 * built as React nodes) covering headings, bold/italic, inline code,
 * code blocks, lists, quotes, links, rules and paragraphs.
 */

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Tokenize: `code`, **bold**, *italic*, [label](url)
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\n]+\*)|(\[[^\]]+\]\((?:https?:\/\/|mailto:)[^)\s]+\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const tok = m[0];
    const key = `${keyPrefix}-${k++}`;
    if (tok.startsWith("`")) {
      nodes.push(
        <code key={key} className="rounded bg-white/10 px-1 py-0.5 font-mono text-[0.85em]">
          {tok.slice(1, -1)}
        </code>,
      );
    } else if (tok.startsWith("**")) {
      nodes.push(<strong key={key}>{tok.slice(2, -2)}</strong>);
    } else if (tok.startsWith("*")) {
      nodes.push(<em key={key}>{tok.slice(1, -1)}</em>);
    } else {
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(tok);
      if (link) {
        nodes.push(
          <a key={key} href={link[2]} target="_blank" rel="noreferrer" className="text-sky-400 underline">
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

function renderMarkdown(src: string): ReactNode[] {
  const lines = src.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;
  const nextKey = () => `b${key++}`;

  while (i < lines.length) {
    const line = lines[i];
    // fenced code block
    if (/^```/.test(line)) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++; // closing fence
      blocks.push(
        <pre key={nextKey()} className="overflow-x-auto rounded-lg bg-black/50 p-3 font-mono text-xs leading-relaxed">
          {buf.join("\n")}
        </pre>,
      );
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const cls = ["text-2xl", "text-xl", "text-lg", "text-base"][level - 1];
      blocks.push(
        <div key={nextKey()} className={`${cls} font-bold leading-snug`}>
          {renderInline(heading[2], nextKey())}
        </div>,
      );
      i++;
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      blocks.push(<hr key={nextKey()} className="border-white/15" />);
      i++;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      blocks.push(
        <blockquote key={nextKey()} className="border-l-4 border-sky-500/60 pl-3 text-slate-300">
          {buf.map((b, j) => (
            <p key={j}>{renderInline(b, `${nextKey()}-${j}`)}</p>
          ))}
        </blockquote>,
      );
      continue;
    }
    if (/^\s*[-*]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const items: string[] = [];
      const itemRe = ordered ? /^\s*\d+[.)]\s+(.*)$/ : /^\s*[-*]\s+(.*)$/;
      while (i < lines.length) {
        const mm = itemRe.exec(lines[i]);
        if (!mm) break;
        items.push(mm[1]);
        i++;
      }
      const ListTag = ordered ? "ol" : "ul";
      blocks.push(
        <ListTag key={nextKey()} className={`${ordered ? "list-decimal" : "list-disc"} space-y-0.5 pl-6`}>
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
    // paragraph: gather until blank line or another block starter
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

const STORAGE_KEY = "webos.markdown.doc";
const SAMPLE = `# マークダウン プレビュー

左に書くと、右に**リアルタイム**で表示されます。

## できること

- 見出し・**太字**・*斜体*・\`コード\`
- リストと番号リスト
- [リンク](https://example.com) もOK

> 引用も書けます。

\`\`\`
コードブロック
const x = 42;
\`\`\`
`;

export default function MarkdownApp() {
  const [doc, setDoc] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) ?? SAMPLE;
    } catch {
      return SAMPLE;
    }
  });
  const rendered = useMemo(() => renderMarkdown(doc), [doc]);

  const update = (v: string) => {
    setDoc(v);
    try {
      localStorage.setItem(STORAGE_KEY, v);
    } catch { /* ignore */ }
  };

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100 md:flex-row">
      <div className="flex min-h-0 flex-1 flex-col border-b border-white/10 md:border-b-0 md:border-r">
        <div className="flex items-center justify-between px-3 py-1.5 text-xs text-slate-400">
          <span>Markdown</span>
          <button onClick={() => update(SAMPLE)} className="rounded bg-white/10 px-2 py-0.5 hover:bg-white/20">
            サンプルに戻す
          </button>
        </div>
        <textarea
          value={doc}
          onChange={(e) => update(e.target.value)}
          spellCheck={false}
          className="min-h-40 flex-1 resize-none bg-slate-900/60 p-3 font-mono text-sm leading-relaxed outline-none"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="space-y-3 text-sm">{rendered}</div>
      </div>
    </div>
  );
}
