import { useMemo, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily10";
import { I18nText } from "../../components/I18nText";

/* ---------- daily10 共通の小さな部品（daily9 と同型） ---------- */
const SECT = "text-xs font-semibold tracking-wide text-slate-400";
const ACC: Record<string, { chip: string; grad: string; bar: string }> = {
  sky: { chip: "bg-sky-500/15 text-sky-300 ring-sky-400/40", grad: "from-sky-500/20", bar: "bg-sky-500" },
  emerald: { chip: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/40", grad: "from-emerald-500/20", bar: "bg-emerald-500" },
  amber: { chip: "bg-amber-500/15 text-amber-300 ring-amber-400/40", grad: "from-amber-500/20", bar: "bg-amber-500" },
  rose: { chip: "bg-rose-500/15 text-rose-300 ring-rose-400/40", grad: "from-rose-500/20", bar: "bg-rose-500" },
  violet: { chip: "bg-violet-500/15 text-violet-300 ring-violet-400/40", grad: "from-violet-500/20", bar: "bg-violet-500" },
};
function Head({ icon, title, sub, acc }: { icon: string; title: string; sub: string; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return (
    <div className="flex items-center gap-3">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-xl ring-1 ${a.chip}`}><NamedIcon name={icon} size={20} /></div>
      <div className="min-w-0">
        <div className={H}>{title}</div>
        <div className="truncate text-xs text-slate-400">{sub}</div>
      </div>
    </div>
  );
}
function Kpi({ k, v, acc }: { k: string; v: string; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return (
    <div className={`rounded-2xl bg-gradient-to-br ${a.grad} to-transparent bg-slate-800/60 p-3 ring-1 ring-slate-600`}>
      <div className="text-[11px] text-slate-400">{k}</div>
      <div className="mt-0.5 break-all font-mono text-lg font-semibold leading-tight">{v}</div>
    </div>
  );
}
function CopyBtn({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      className={BTN2}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        } catch { /* clipboard unavailable */ }
      }}
    >
      {ok ? <I18nText jp={"コピーしました"} /> : label}
    </button>
  );
}
// 表のヘッダーなど狭い場所向けの小さなコピーボタン（CopyBtn と同じくクリップボードへ実際に書き込み、成功時は ✓ に変わる）
function MiniCopyBtn({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      className="text-slate-400"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        } catch { /* clipboard unavailable */ }
      }}
      aria-label={label}
      title={label}
    >
      {(ok) ? <LucideGlyph name="check" size={14} /> : <LucideGlyph name="clipboard-list" size={14} />}
    </button>
  );
}
function DownloadBtn({ text, filename, label }: { text: string; filename: string; label: string }) {
  return (
    <button
      className={BTN2}
      onClick={() => {
        try {
          const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = filename;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch { /* download unavailable */ }
      }}
    >
      {label}
    </button>
  );
}
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const addDays = (ymd: string, days: number) => {
  const [y, m, d] = ymd.split("-").map((x) => parseInt(x, 10));
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
};
const diffDays = (fromYmd: string, toYmd: string) => {
  const [y1, m1, d1] = fromYmd.split("-").map((x) => parseInt(x, 10));
  const [y2, m2, d2] = toYmd.split("-").map((x) => parseInt(x, 10));
  return Math.round((new Date(y2, (m2 || 1) - 1, d2 || 1).getTime() - new Date(y1, (m1 || 1) - 1, d1 || 1).getTime()) / 86400000);
};

/* ---------------- マインドマップ ---------------- */
export interface MMNode { id: number; text: string; children: MMNode[]; note?: string }
const mmCount = (n: MMNode): number => 1 + n.children.reduce((s, c) => s + mmCount(c), 0);
const mmFind = (n: MMNode, id: number): MMNode | null => {
  if (n.id === id) return n;
  for (const c of n.children) { const f = mmFind(c, id); if (f) return f; }
  return null;
};
const mmParent = (n: MMNode, id: number): MMNode | null => {
  for (const c of n.children) {
    if (c.id === id) return n;
    const f = mmParent(c, id); if (f) return f;
  }
  return null;
};
const mmUpdate = (n: MMNode, id: number, fn: (x: MMNode) => MMNode): MMNode =>
  n.id === id ? fn(n) : { ...n, children: n.children.map((c) => mmUpdate(c, id, fn)) };
const mmRemove = (n: MMNode, id: number): MMNode => ({ ...n, children: n.children.filter((c) => c.id !== id).map((c) => mmRemove(c, id)) });
const mmPath = (n: MMNode, id: number, trail: number[] = []): number[] | null => {
  const next = [...trail, n.id];
  if (n.id === id) return next;
  for (const c of n.children) { const f = mmPath(c, id, next); if (f) return f; }
  return null;
};
const mmLeafCount = (n: MMNode): number => (n.children.length === 0 ? 1 : n.children.reduce((s, c) => s + mmLeafCount(c), 0));
const mmDepth = (n: MMNode): number => (n.children.length === 0 ? 0 : 1 + Math.max(...n.children.map(mmDepth)));
const mmOutline = (n: MMNode, depth: number, lines: string[]) => {
  lines.push(`${"  ".repeat(depth)}${depth === 0 ? "# " : "- "}${n.text}`);
  n.children.forEach((c) => mmOutline(c, depth + 1, lines));
};
// ノードごとのメモ編集欄。ノードが切り替わるたびに key で作り直して、そのノードのメモを初期値にする（選択中ノードの編集欄に差し込む）
function NoteEditor({ node, onSave }: { node: MMNode; onSave: (note: string) => void }) {
  const [draft, setDraft] = useState(node.note ?? "");
  return (
    <div className="flex flex-col gap-1">
      <textarea className={`${IN} w-full`} rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t("メモ")} aria-label={t("メモ")} />
      <div>
        <button className={BTN2} onClick={() => onSave(draft)} disabled={draft.trim() === (node.note ?? "")}>{t("メモを保存")}</button>
      </div>
    </div>
  );
}
const mmSample = (): MMNode => ({
  id: 1, text: t("旅行の計画"), children: [
    { id: 2, text: t("行き先"), children: [
      { id: 5, text: t("温泉地"), children: [] },
      { id: 6, text: t("観光スポット"), children: [] },
    ] },
    { id: 3, text: t("予算"), children: [
      { id: 7, text: t("交通費"), children: [] },
      { id: 8, text: t("宿泊費"), children: [] },
    ] },
    { id: 4, text: t("持ち物"), children: [] },
  ],
});
export function MindmapApp() {
  const [root, setRootRaw] = useLocal<MMNode>("webos.mindmap.tree.v1", { id: 1, text: "中心テーマ", children: [] });
  const [collapsed, setCollapsed] = useLocal<number[]>("webos.mindmap.collapsed.v1", []);
  const [bookmarks, setBookmarks] = useLocal<number[]>("webos.mindmap.bookmarks.v1", []);
  const [selectedId, setSelectedId] = useState<number>(root.id);
  const [editText, setEditText] = useState("");
  const [view, setView] = useState<"tree" | "outline">("tree");
  const [importText, setImportText] = useState("");
  const [importMsg, setImportMsg] = useState("");
  const [query, setQuery] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [bulkChildText, setBulkChildText] = useState("");

  // 変更を取り消すための履歴。ツリーを書き換える操作はすべて下の setRoot ラッパー経由なので、変更前のツリーをここで控えておくと直前の状態へ戻せる（従来は削除・置換・並べ替え・取り込みを間違えると手作業で直すしかなかった。折りたたみ・ブックマークの変更は対象外で、履歴は直近20件まで）
  const [undoStack, setUndoStack] = useState<MMNode[]>([]);
  const setRoot = (next: MMNode | ((p: MMNode) => MMNode)) => {
    setUndoStack((s) => [...s.slice(-19), root]);
    setRootRaw(next);
  };
  const undoRoot = () => {
    const prev = undoStack[undoStack.length - 1];
    if (!prev) return;
    setUndoStack((s) => s.slice(0, -1));
    setRootRaw(prev);
    // 戻したツリーに選択中ノードが無くなっていたら、選択を中心テーマへ戻す
    if (!mmFind(prev, selectedId)) { setSelectedId(prev.id); setEditText(prev.text); }
  };

  const total = mmCount(root);
  const selected = mmFind(root, selectedId) ?? root;
  const parent = mmParent(root, selected.id);
  const collapsedSet = useMemo(() => new Set(collapsed), [collapsed]);
  const outlineText = useMemo(() => { const lines: string[] = []; mmOutline(root, 0, lines); return lines.join("\n"); }, [root]);
  const selectedOutline = useMemo(() => { const lines: string[] = []; mmOutline(selected, 0, lines); return lines.join("\n"); }, [selected]);
  // 選択中ノード配下（自身含む）のメモだけを「ノード名：メモ」の形で集めたコピー用テキスト。アウトライン・JSON・経路のコピーはあったが、メモだけを抜き出して共有・記録する手段はなかった
  const selectedNotesText = useMemo(() => {
    const lines: string[] = [];
    const walk = (n: MMNode) => { if (n.note) lines.push(`${n.text}：${n.note}`); n.children.forEach(walk); };
    walk(selected);
    return lines.join("\n");
  }, [selected]);
  const selectedNoteCount = useMemo(() => {
    let n = 0;
    const walk = (x: MMNode) => { if (x.note) n += 1; x.children.forEach(walk); };
    walk(selected);
    return n;
  }, [selected]);
  // 選択中ノード配下の葉ノード（末端）だけを1行ずつ集めたコピー用テキスト。アウトラインコピーは中間ノードも含み、直接の子だけのコピーとも別で、末端の結論・ToDoだけを抜き出す手段はなかった
  const selectedLeavesText = useMemo(() => {
    const lines: string[] = [];
    const walk = (n: MMNode) => { if (n.children.length === 0) lines.push(n.text); else n.children.forEach(walk); };
    walk(selected);
    return lines.join("\n");
  }, [selected]);
  const selectedLeafCount = useMemo(() => mmLeafCount(selected), [selected]);

  const select = (n: MMNode) => { setSelectedId(n.id); setEditText(n.text); };
  const addChild = () => {
    const id = Date.now();
    setRoot((r) => mmUpdate(r, selected.id, (x) => ({ ...x, children: [...x.children, { id, text: t("新しいノード"), children: [] }] })));
    setCollapsed((c) => c.filter((x) => x !== selected.id));
    setSelectedId(id);
    setEditText(t("新しいノード"));
  };
  // 子ノードを末尾ではなく先頭へ追加する（既存の子追加＝末尾追加とは別。重要な子を一番上に置きたいとき用）
  const addChildFirst = () => {
    const id = Date.now();
    setRoot((r) => mmUpdate(r, selected.id, (x) => ({ ...x, children: [{ id, text: t("新しいノード"), children: [] }, ...x.children] })));
    setCollapsed((c) => c.filter((x) => x !== selected.id));
    setSelectedId(id);
    setEditText(t("新しいノード"));
  };
  // 複数行テキストの各行を選択中ノードの子ノードとして一括追加する（1件ずつ追加する addChild・先頭追加とは別。マップ全体を取り込むJSON／アウトライン取り込みとも対象が別で、既存マップを残したまま箇条書きをそのまま枝にできる）
  const bulkChildLines = bulkChildText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  const addChildrenFromLines = () => {
    if (bulkChildLines.length === 0) return;
    const base = Date.now();
    const newNodes: MMNode[] = bulkChildLines.map((text, i) => ({ id: base + i, text, children: [] }));
    setRoot((r) => mmUpdate(r, selected.id, (x) => ({ ...x, children: [...x.children, ...newNodes] })));
    setCollapsed((c) => c.filter((x) => x !== selected.id));
    setBulkChildText("");
  };
  const addSibling = () => {
    if (!parent) { addChild(); return; }
    const id = Date.now();
    setRoot((r) => mmUpdate(r, parent.id, (x) => ({ ...x, children: [...x.children, { id, text: t("新しいノード"), children: [] }] })));
    setSelectedId(id);
    setEditText(t("新しいノード"));
  };
  // 兄弟ノードを選択中ノードの直後へ挿入する（末尾追加・先頭追加とは別。並びの途中に割り込ませたいとき用）
  const addSiblingAfter = () => {
    if (!parent) { addChild(); return; }
    const id = Date.now();
    setRoot((r) => mmUpdate(r, parent.id, (x) => {
      const next = [...x.children];
      const ix = next.findIndex((c) => c.id === selected.id);
      next.splice(ix >= 0 ? ix + 1 : next.length, 0, { id, text: t("新しいノード"), children: [] });
      return { ...x, children: next };
    }));
    setSelectedId(id);
    setEditText(t("新しいノード"));
  };
  // 兄弟ノードを選択中ノードの直前へ挿入する（直後挿入・先頭追加・末尾追加とは別。並びの途中の狙った位置に割り込ませたいとき用）
  const addSiblingBefore = () => {
    if (!parent) { addChildFirst(); return; }
    const id = Date.now();
    setRoot((r) => mmUpdate(r, parent.id, (x) => {
      const next = [...x.children];
      const ix = next.findIndex((c) => c.id === selected.id);
      next.splice(ix >= 0 ? ix : next.length, 0, { id, text: t("新しいノード"), children: [] });
      return { ...x, children: next };
    }));
    setSelectedId(id);
    setEditText(t("新しいノード"));
  };
  // 兄弟ノードを末尾ではなく親の子リストの先頭へ追加する（既存の兄弟追加＝末尾追加・子の先頭追加とは別）
  const addSiblingFirst = () => {
    if (!parent) { addChildFirst(); return; }
    const id = Date.now();
    setRoot((r) => mmUpdate(r, parent.id, (x) => ({ ...x, children: [{ id, text: t("新しいノード"), children: [] }, ...x.children] })));
    setSelectedId(id);
    setEditText(t("新しいノード"));
  };
  const saveEdit = () => {
    const v = editText.trim();
    if (!v) return;
    setRoot((r) => mmUpdate(r, selected.id, (x) => ({ ...x, text: v })));
  };
  // 選択中ノードにメモ（補足テキスト）を保存する。空で保存するとメモは外れる。メモはJSON書き出し・複製にもそのまま付いていく（テキストだけでは残せなかった補足をノードに紐付ける。従来はメモ欄自体がなかった）
  const saveNote = (note: string) => {
    const v = note.trim();
    setRoot((r) => mmUpdate(r, selected.id, (x) => {
      const next = { ...x };
      if (v) next.note = v; else delete next.note;
      return next;
    }));
  };
  const deleteNode = () => {
    if (selected.id === root.id) return;
    if (!window.confirm(t("このノードと子ノードを削除しますか？"))) return;
    setRoot((r) => mmRemove(r, selected.id));
    setSelectedId(root.id);
    setEditText(root.text);
  };
  // ノード本体だけを削除し、その子ノードは親の同じ位置へ引き上げる（子孫ごと消える通常の削除・子だけを全削除する操作とは別。階層を1段つぶして残したいとき用）
  const deleteNodeKeepChildren = () => {
    if (!parent || selected.id === root.id) return;
    if (!window.confirm(t("このノードを削除して子ノードを親へ引き上げますか？"))) return;
    setRoot((r) => mmUpdate(r, parent.id, (x) => {
      const next = [...x.children];
      const ix = next.findIndex((c) => c.id === selected.id);
      if (ix < 0) return x;
      next.splice(ix, 1, ...selected.children);
      return { ...x, children: next };
    }));
    setSelectedId(parent.id);
    setEditText(parent.text);
  };
  const move = (dir: -1 | 1) => {
    // インデント/アウトデント: dir=1 で前の兄弟の子へ、dir=-1 で親の兄弟位置へ
    if (!parent) return;
    if (dir === 1) {
      const ix = parent.children.findIndex((c) => c.id === selected.id);
      if (ix <= 0) return;
      const newParent = parent.children[ix - 1];
      setRoot((r) => {
        const without = mmRemove(r, selected.id);
        return mmUpdate(without, newParent.id, (x) => ({ ...x, children: [...x.children, selected] }));
      });
      setCollapsed((c) => c.filter((x) => x !== newParent.id));
    } else {
      const grand = mmParent(root, parent.id);
      if (!grand) return;
      setRoot((r) => {
        const without = mmRemove(r, selected.id);
        return mmUpdate(without, grand.id, (x) => {
          const ix = x.children.findIndex((c) => c.id === parent.id);
          const next = [...x.children];
          next.splice(ix + 1, 0, selected);
          return { ...x, children: next };
        });
      });
    }
  };
  // 選択中ノードを「次の兄弟」の子ノードへ移す（インデントは前の兄弟の子にする操作で、次の兄弟側へ寄せる手段はなかった。担当の付け替えではなく階層の組み替え）
  const moveIntoNextSibling = () => {
    if (!parent || siblingIx < 0) return;
    const nextSibling = parent.children[siblingIx + 1];
    if (!nextSibling) return;
    setRoot((r) => {
      const without = mmRemove(r, selected.id);
      return mmUpdate(without, nextSibling.id, (x) => ({ ...x, children: [...x.children, selected] }));
    });
    setCollapsed((c) => c.filter((x) => x !== nextSibling.id));
  };
  const duplicateNode = () => {
    let counter = Date.now();
    const clone = (n: MMNode): MMNode => ({ id: counter++, text: n.text, children: n.children.map(clone), ...(n.note ? { note: n.note } : {}) });
    const copy = clone(selected);
    if (!parent) {
      setRoot((r) => ({ ...r, children: [...r.children, copy] }));
    } else {
      setRoot((r) => mmUpdate(r, parent.id, (x) => {
        const next = [...x.children];
        const ix = next.findIndex((c) => c.id === selected.id);
        next.splice(ix >= 0 ? ix + 1 : next.length, 0, copy);
        return { ...x, children: next };
      }));
      setCollapsed((c) => c.filter((x) => x !== parent.id));
    }
    setSelectedId(copy.id);
    setEditText(copy.text);
  };
  const sortSelectedChildren = () => {
    setRoot((r) => mmUpdate(r, selected.id, (x) => ({ ...x, children: [...x.children].sort((a, b) => a.text.localeCompare(b.text, "ja")) })));
  };
  // 選択中ノードの子ノードを、その配下のノード数が多い順に並べ替える（同数は名前順。名前順・逆順ソートとは別）
  const sortSelectedChildrenByCount = () => {
    setRoot((r) => mmUpdate(r, selected.id, (x) => ({ ...x, children: [...x.children].sort((a, b) => mmCount(b) - mmCount(a) || a.text.localeCompare(b.text, "ja")) })));
  };
  // 選択中ノードの子ノードを、そのサブツリーの深さが深い順に並べ替える（同深さは名前順。名前順・ノード数順・逆順ソートとは別）
  const sortSelectedChildrenByDepth = () => {
    setRoot((r) => mmUpdate(r, selected.id, (x) => ({ ...x, children: [...x.children].sort((a, b) => mmDepth(b) - mmDepth(a) || a.text.localeCompare(b.text, "ja")) })));
  };
  // 選択中ノードの子ノードを、その配下の葉ノード数が多い順に並べ替える（同数は名前順。全体の葉ノード数順ソート・子のノード数順／深さ順ソートとは別）
  const sortSelectedChildrenByLeafCount = () => {
    setRoot((r) => mmUpdate(r, selected.id, (x) => ({ ...x, children: [...x.children].sort((a, b) => mmLeafCount(b) - mmLeafCount(a) || a.text.localeCompare(b.text, "ja")) })));
  };
  // 選択中ノードの兄弟列（親の子ノード列）を名前順に並べ替える（選択中ノードの子を並べ替える操作とは別）
  const sortSiblings = () => {
    if (!parent) return;
    setRoot((r) => mmUpdate(r, parent.id, (x) => ({ ...x, children: [...x.children].sort((a, b) => a.text.localeCompare(b.text, "ja")) })));
  };
  // 選択中ノードの兄弟列を、その配下のノード数が多い順に並べ替える（同数は名前順。選択中ノードの子のノード数順ソートの兄弟版で、兄弟の名前順ソートとは別）
  const sortSiblingsByCount = () => {
    if (!parent) return;
    setRoot((r) => mmUpdate(r, parent.id, (x) => ({ ...x, children: [...x.children].sort((a, b) => mmCount(b) - mmCount(a) || a.text.localeCompare(b.text, "ja")) })));
  };
  // 選択中ノードの兄弟列を、そのサブツリーの深さが深い順に並べ替える（同深さは名前順。兄弟の名前順・ノード数順ソート、選択中ノードの子の深さ順ソートとは別）
  const sortSiblingsByDepth = () => {
    if (!parent) return;
    setRoot((r) => mmUpdate(r, parent.id, (x) => ({ ...x, children: [...x.children].sort((a, b) => mmDepth(b) - mmDepth(a) || a.text.localeCompare(b.text, "ja")) })));
  };
  // 選択中ノードの兄弟列を、その配下の葉ノード数が多い順に並べ替える（同数は名前順。兄弟の名前順・ノード数順・深さ順ソート、選択中ノードの子の葉ノード数順ソートとは別）
  const sortSiblingsByLeafCount = () => {
    if (!parent) return;
    setRoot((r) => mmUpdate(r, parent.id, (x) => ({ ...x, children: [...x.children].sort((a, b) => mmLeafCount(b) - mmLeafCount(a) || a.text.localeCompare(b.text, "ja")) })));
  };
  // 選択中ノードの兄弟列の並びを逆順にする（兄弟の名前順ソート・子の逆順とは別の一括操作）
  const reverseSiblings = () => {
    if (!parent) return;
    setRoot((r) => mmUpdate(r, parent.id, (x) => ({ ...x, children: [...x.children].reverse() })));
  };
  // マップ全体のすべての階層の子ノードを再帰的に名前順に並べ替える（選択中ノードの子だけの名前順ソートとは別の一括操作）
  const sortWholeTreeByName = () => {
    const sortRec = (n: MMNode): MMNode => ({ ...n, children: [...n.children].map(sortRec).sort((a, b) => a.text.localeCompare(b.text, "ja")) });
    setRoot((r) => sortRec(r));
  };
  // マップ全体のすべての階層の子ノードを再帰的にノード数順（多い順、同数は名前順）に並べ替える（全体の名前順ソート・選択中ノードの子だけのノード数順ソートとは別の一括操作）
  const sortWholeTreeByCount = () => {
    const sortRec = (n: MMNode): MMNode => ({ ...n, children: [...n.children].map(sortRec).sort((a, b) => mmCount(b) - mmCount(a) || a.text.localeCompare(b.text, "ja")) });
    setRoot((r) => sortRec(r));
  };
  // マップ全体のすべての階層の子ノードを再帰的に深さ順（深い順、同深さは名前順）に並べ替える（全体の名前順・ノード数順ソート、選択中ノードの子だけの深さ順ソートとは別の一括操作）
  const sortWholeTreeByDepth = () => {
    const sortRec = (n: MMNode): MMNode => ({ ...n, children: [...n.children].map(sortRec).sort((a, b) => mmDepth(b) - mmDepth(a) || a.text.localeCompare(b.text, "ja")) });
    setRoot((r) => sortRec(r));
  };
  // マップ全体のすべての階層の子ノードを再帰的に葉ノード数順（多い順、同数は名前順）に並べ替える（全体の名前順・ノード数順・深さ順ソート、選択中ノードの子だけのソートとは別の一括操作）
  const sortWholeTreeByLeafCount = () => {
    const sortRec = (n: MMNode): MMNode => ({ ...n, children: [...n.children].map(sortRec).sort((a, b) => mmLeafCount(b) - mmLeafCount(a) || a.text.localeCompare(b.text, "ja")) });
    setRoot((r) => sortRec(r));
  };
  // 選択中ノードの子ノードの並びを逆順にする（名前順ソートとは別に、手動で付けた順序を反転したいとき用）
  const reverseSelectedChildren = () => {
    setRoot((r) => mmUpdate(r, selected.id, (x) => ({ ...x, children: [...x.children].reverse() })));
  };
  // 選択中ノードの子ノードのテキスト先頭に連番（1. 2. …）を一括で付ける。既に連番が付いている場合は付け直すので、並べ替え後に振り直せる（ソート系・置換系とは別の一括編集）
  const mmStripNumber = (text: string) => text.replace(/^\s*\d+[.．、）)]\s*/, "");
  const numberSelectedChildren = () => {
    setRoot((r) => mmUpdate(r, selected.id, (x) => ({ ...x, children: x.children.map((c, i) => ({ ...c, text: `${i + 1}. ${mmStripNumber(c.text)}` })) })));
  };
  // 選択中ノードの子ノードのテキスト先頭の連番だけを一括で外す（連番以外の本文は変えない）
  const unnumberSelectedChildren = () => {
    setRoot((r) => mmUpdate(r, selected.id, (x) => ({ ...x, children: x.children.map((c) => ({ ...c, text: mmStripNumber(c.text) })) })));
  };
  // 選択中ノード配下の葉ノード（末端）だけをまとめて削除する。選択中ノード自体は葉でも残し、中間ノードは残す（子をすべて削除する clearSelectedChildren・兄弟削除とは別。末端の結論・ToDoだけを掃除する用）
  const removableLeafCount = useMemo(() => {
    let n = 0;
    const walk = (x: MMNode, isSel: boolean) => { if (!isSel && x.children.length === 0) n += 1; x.children.forEach((c) => walk(c, false)); };
    walk(selected, true);
    return n;
  }, [selected]);
  const removeLeavesUnderSelected = () => {
    if (removableLeafCount === 0) return;
    if (!window.confirm(t("葉ノードをすべて削除しますか？"))) return;
    const removed = new Set<number>();
    const collect = (x: MMNode, isSel: boolean) => { if (!isSel && x.children.length === 0) removed.add(x.id); x.children.forEach((c) => collect(c, false)); };
    collect(selected, true);
    const prune = (x: MMNode): MMNode => ({ ...x, children: x.children.filter((c) => !removed.has(c.id)).map(prune) });
    setRoot((r) => mmUpdate(r, selected.id, (x) => prune(x)));
    setCollapsed((c) => c.filter((x) => !removed.has(x)));
    setBookmarks((b) => b.filter((x) => !removed.has(x)));
  };
  // 選択中ノード配下（自身含む）のメモだけをすべて外す。ノードのテキスト・子ノードは残す（メモは1件ずつ空で保存して外すしかなく、配下に複数あると消し切れなかった。メモのコピー・検索・置換はあったが一括削除はなかった）
  const clearNotesUnderSelected = () => {
    if (selectedNoteCount === 0) return;
    if (!window.confirm(t("メモをすべて削除しますか？"))) return;
    const strip = (n: MMNode): MMNode => {
      const next: MMNode = { ...n, children: n.children.map(strip) };
      delete next.note;
      return next;
    };
    setRoot((r) => mmUpdate(r, selected.id, (x) => strip(x)));
  };
  const clearSelectedChildren = () => {
    if (selected.children.length === 0) return;
    if (!window.confirm(t("子ノードをすべて削除しますか？"))) return;
    const removed = new Set<number>();
    const collect = (n: MMNode) => { n.children.forEach((c) => { removed.add(c.id); collect(c); }); };
    collect(selected);
    setRoot((r) => mmUpdate(r, selected.id, (x) => ({ ...x, children: [] })));
    setCollapsed((c) => c.filter((x) => x !== selected.id && !removed.has(x)));
    if (removed.has(selectedId)) { setSelectedId(selected.id); setEditText(selected.text); }
  };
  // 選択中ノードの兄弟（とその子孫）だけをすべて削除し、選択中ノードを残す（子ノード一括削除とは別）
  const clearSiblings = () => {
    if (!parent || parent.children.length < 2) return;
    if (!window.confirm(t("兄弟ノードをすべて削除しますか？"))) return;
    const removed = new Set<number>();
    const collect = (n: MMNode) => { removed.add(n.id); n.children.forEach(collect); };
    parent.children.filter((c) => c.id !== selected.id).forEach(collect);
    setRoot((r) => mmUpdate(r, parent.id, (x) => ({ ...x, children: x.children.filter((c) => c.id === selected.id) })));
    setCollapsed((c) => c.filter((x) => !removed.has(x)));
  };
  // 選択中ノードのサブツリーだけを切り出して新しいマップの中心にする（元のマップは置き換わる）
  const promoteSelectedToRoot = () => {
    if (selected.id === root.id) return;
    if (!window.confirm(t("選択中のノードを中心に新しいマップを作りますか？"))) return;
    setRoot(selected);
    setCollapsed([]);
    setSelectedId(selected.id);
    setEditText(selected.text);
  };
  const siblingIx = parent ? parent.children.findIndex((c) => c.id === selected.id) : -1;
  const moveSibling = (dir: -1 | 1) => {
    if (!parent || siblingIx < 0) return;
    const jx = siblingIx + dir;
    if (jx < 0 || jx >= parent.children.length) return;
    setRoot((r) => mmUpdate(r, parent.id, (x) => {
      const next = [...x.children];
      [next[siblingIx], next[jx]] = [next[jx], next[siblingIx]];
      return { ...x, children: next };
    }));
  };
  const moveSiblingToEdge = (edge: "first" | "last") => {
    if (!parent || siblingIx < 0) return;
    setRoot((r) => mmUpdate(r, parent.id, (x) => {
      const next = [...x.children];
      const [item] = next.splice(siblingIx, 1);
      if (edge === "first") next.unshift(item); else next.push(item);
      return { ...x, children: next };
    }));
  };
  const changeParent = (newParentId: number) => {
    if (newParentId === selected.id) return;
    if (mmFind(selected, newParentId)) return; // 自分の子孫へは移動不可
    setRoot((r) => {
      const without = mmRemove(r, selected.id);
      return mmUpdate(without, newParentId, (x) => ({ ...x, children: [...x.children, selected] }));
    });
    setCollapsed((c) => c.filter((x) => x !== newParentId));
  };
  const allNodes = useMemo(() => {
    const list: { node: MMNode; depth: number }[] = [];
    const walk = (n: MMNode, d: number) => { list.push({ node: n, depth: d }); n.children.forEach((c) => walk(c, d + 1)); };
    walk(root, 0);
    return list;
  }, [root]);
  const doImport = () => {
    try {
      const parsed = JSON.parse(importText) as MMNode;
      if (!parsed || typeof parsed.text !== "string" || !Array.isArray(parsed.children)) throw new Error("bad");
      let counter = Date.now();
      const fix = (n: MMNode): MMNode => ({ id: counter++, text: String(n.text ?? ""), children: (Array.isArray(n.children) ? n.children : []).map(fix) });
      const fixed = fix(parsed);
      setRoot(fixed);
      setCollapsed([]);
      setSelectedId(fixed.id);
      setEditText(fixed.text);
      setImportText("");
      setImportMsg(t("取り込みました"));
    } catch {
      setImportMsg(t("取り込めませんでした。JSONの形式を確認してください。"));
    }
  };
  // アウトライン形式のテキスト（このアプリの書き出し形式：先頭行は「# 」、子は2スペース字下げ＋「- 」）を貼り付けてマップとして取り込む（従来の取り込みはJSONのみで、コピーしたアウトラインを戻す手段がなかった）
  const doOutlineImport = () => {
    const rawLines = importText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (rawLines.length === 0) { setImportMsg(t("取り込めませんでした。JSONの形式を確認してください。")); return; }
    let counter = Date.now();
    let newRoot: MMNode | null = null;
    const stack: MMNode[] = [];
    for (const raw of rawLines) {
      const indentMatch = raw.match(/^[\s　]*/);
      const indent = (indentMatch ? indentMatch[0].replace(/\t/g, "  ").length : 0);
      const text = raw.trim().replace(/^#+\s*/, "").replace(/^[-・*]\s*/, "").trim();
      if (!text) continue;
      const node: MMNode = { id: counter++, text, children: [] };
      if (!newRoot) { newRoot = node; stack[0] = node; continue; }
      // 字下げ2つで1階層とみなす。先頭行以外の字下げなし行は中心テーマの子として扱う
      let depth = Math.max(1, Math.round(indent / 2));
      if (depth > stack.length) depth = stack.length;
      const parentNode = stack[depth - 1] ?? newRoot;
      parentNode.children.push(node);
      stack[depth] = node;
      stack.length = depth + 1;
    }
    if (!newRoot) { setImportMsg(t("取り込めませんでした。JSONの形式を確認してください。")); return; }
    setRoot(newRoot);
    setCollapsed([]);
    setSelectedId(newRoot.id);
    setEditText(newRoot.text);
    setImportText("");
    setImportMsg(t("取り込みました"));
  };
  const toggleCollapse = (id: number) => setCollapsed((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  // 選択中ノード配下（自身含む）で子を持つノードの id 一覧。サブツリー単位の折りたたみ／展開に使う
  const subtreeBranchIds = useMemo(() => {
    const ids: number[] = [];
    const walk = (n: MMNode) => { if (n.children.length > 0) ids.push(n.id); n.children.forEach(walk); };
    walk(selected);
    return ids;
  }, [selected]);
  const collapseSubtree = () => setCollapsed((c) => Array.from(new Set([...c, ...subtreeBranchIds])));
  const expandSubtree = () => setCollapsed((c) => c.filter((x) => !subtreeBranchIds.includes(x)));
  // 選択中ノードへの経路だけを展開し、それ以外の分岐ノードをすべて折りたたむ（選択中の枝に集中して見るフォーカス表示。全体の深さ指定展開・配下の全展開／全折りたたみとは別）
  const focusOnSelectedPath = () => {
    const path = mmPath(root, selected.id) ?? [selected.id];
    setCollapsed(allNodes.filter(({ node }) => node.children.length > 0 && !path.includes(node.id)).map(({ node }) => node.id));
  };
  // 指定した深さまでだけ展開する（それより深い分岐ノードは折りたたむ）。全体の見渡し用
  const expandToDepth = (level: number) =>
    setCollapsed(allNodes.filter(({ node, depth }) => node.children.length > 0 && depth >= level).map(({ node }) => node.id));
  // 選択中ノード配下だけを、選択中ノードからの相対深さで指定レベルまで展開する（配下のそれより深い分岐は折りたたみ、配下以外は変えない。全体の深さ指定展開・配下の全展開／全折りたたみとは別）
  const expandSelectedSubtreeToDepth = (level: number) => {
    const collapseIds: number[] = [];
    const expandIds: number[] = [];
    const walk = (n: MMNode, d: number) => {
      if (n.children.length > 0) { if (d >= level) collapseIds.push(n.id); else expandIds.push(n.id); }
      n.children.forEach((c) => walk(c, d + 1));
    };
    walk(selected, 0);
    setCollapsed((c) => [...c.filter((x) => !expandIds.includes(x) && !collapseIds.includes(x)), ...collapseIds]);
  };
  // 選択中ノードまでの経路（パンくず）。祖先をクリックしてすぐ移動できるようにする
  const selectedPathNodes = useMemo(() => {
    const path = mmPath(root, selected.id) ?? [selected.id];
    return path.map((id) => mmFind(root, id)).filter((n): n is MMNode => n !== null);
  }, [root, selected]);
  const queryNorm = query.trim().toLowerCase();
  // 検索はノードのテキストだけでなく、ノードごとのメモ（R53で追加）も対象にする。メモにしか書いていない手がかりでもノードを探せるようにする（従来はメモが検索対象外だった）
  const matches = queryNorm ? allNodes.filter(({ node }) => node.text.toLowerCase().includes(queryNorm) || (node.note ?? "").toLowerCase().includes(queryNorm)) : [];
  // 検索語を全ノードのテキストで一括置換する（大文字小文字は区別しない。検索は従来からあったが、置換はできなかった）
  const replaceAllInTree = () => {
    const needle = query.trim();
    if (!needle || !replaceText.trim() || matches.length === 0) return;
    if (!window.confirm(t("すべてのノードのテキストを置換しますか？"))) return;
    const needleLower = needle.toLowerCase();
    const replaceCI = (text: string) => {
      const lower = text.toLowerCase();
      let out = "";
      let i = 0;
      for (;;) {
        const ix = lower.indexOf(needleLower, i);
        if (ix < 0) { out += text.slice(i); break; }
        out += text.slice(i, ix) + replaceText;
        i = ix + needle.length;
      }
      return out;
    };
    // 一括置換もテキストだけでなくメモにも適用する（検索対象にメモを含めたので、置換だけテキスト限定だとメモ側の表記が直らない）
    const walkReplace = (n: MMNode): MMNode => ({ ...n, text: replaceCI(n.text), ...(n.note ? { note: replaceCI(n.note) } : {}), children: n.children.map(walkReplace) });
    setRoot((r) => walkReplace(r));
    if (selected.text.toLowerCase().includes(queryNorm)) setEditText(replaceCI(selected.text));
  };
  const jumpTo = (n: MMNode) => {
    const path = mmPath(root, n.id) ?? [];
    // 対象が見えるよう、祖先の折りたたみをすべて解除してから選択する
    setCollapsed((c) => c.filter((x) => !path.includes(x)));
    select(n);
    setView("tree");
    // 選択しただけでは長いツリーで対象が画面外のままになることがあるため、再描画後に対象ノードの行までスクロールする（検索・ブックマーク・メモ付き移動など全ジャンプ共通）
    setTimeout(() => { document.getElementById(`mm-node-${n.id}`)?.scrollIntoView({ block: "center" }); }, 60);
  };
  // ノードにブックマーク（目印）を付けて保存し、大きなマップでも目当てのノードへすぐ戻れるようにする（その場限りの検索・パンくず・前後移動とは別で、目印は端末に残る。削除されたノードの目印は表示時に除外する）
  const bookmarkNodes = bookmarks.map((id) => mmFind(root, id)).filter((n): n is MMNode => n !== null);
  const isBookmarked = bookmarks.includes(selected.id);
  const toggleBookmark = () => setBookmarks((b) => (b.includes(selected.id) ? b.filter((x) => x !== selected.id) : [...b, selected.id]));
  // ツリー全体の並び順（深さ優先）で前／次のノードへ選択を移す。親・子・兄弟単位の移動ではたどり着けない階層をまたいだ移動ができる（折りたたみで隠れた先へも jumpTo が祖先を展開して連れていく）
  const flatIx = allNodes.findIndex(({ node }) => node.id === selected.id);
  const moveSelectionInTreeOrder = (dir: -1 | 1) => {
    const j = flatIx + dir;
    if (j < 0 || j >= allNodes.length) return;
    jumpTo(allNodes[j].node);
  };
  // メモ付きノードだけを順にたどる移動。検索はメモも対象だが、語句が分からないときは探せなかった。選択中がメモ付きなら次のメモ付きノードへ、そうでなければ先頭のメモ付きノードへ跳び、末尾では先頭へ回る（ツリー順の前後移動・ブックマークジャンプとは別）
  const noteNodes = allNodes.filter(({ node }) => !!node.note);
  // マップ全体のメモ付きノードを「ノード名：メモ」の形で集めたコピー用テキスト。メモのコピーは選択中ノード配下だけが対象で、マップ全体のメモをまとめて記録・共有へ取り出す手段はなかった
  const allNotesText = noteNodes.map(({ node }) => `${node.text}：${node.note}`).join("\n");
  const jumpToNextNoteNode = () => {
    if (noteNodes.length === 0) return;
    const ix = noteNodes.findIndex(({ node }) => node.id === selected.id);
    const target = noteNodes[(ix + 1) % noteNodes.length];
    jumpTo(target.node);
  };
  // メモ付きノードを逆方向にたどる移動。次のメモ付きノードへ跳ぶ操作はあったが、行き過ぎたときに1つ戻る手段がなく、先頭へ回って順に進み直すしかなかった。選択中がメモ付きでなければ末尾のメモ付きノードへ跳ぶ
  const jumpToPrevNoteNode = () => {
    if (noteNodes.length === 0) return;
    const ix = noteNodes.findIndex(({ node }) => node.id === selected.id);
    const target = noteNodes[ix <= 0 ? noteNodes.length - 1 : ix - 1];
    jumpTo(target.node);
  };
  // 折りたたみで隠れている子孫を除いた、ツリーに実際に表示されるノード数（全体のノード数だけでは、いま見えている範囲が分からなかった）
  const visibleCount = useMemo(() => {
    let n = 0;
    const walk = (node: MMNode) => { n += 1; if (!collapsedSet.has(node.id)) node.children.forEach(walk); };
    walk(root);
    return n;
  }, [root, collapsedSet]);
  // 深さ（階層）ごとのノード数の分布。全体のノード数と選択中サブツリーの深さは出ていたが、マップがどの階層にどれだけ広がっているかは見えなかった
  const depthCounts = useMemo(() => {
    const m = new Map<number, number>();
    allNodes.forEach(({ depth }) => m.set(depth, (m.get(depth) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [allNodes]);

  const renderNode = (n: MMNode, depth: number): React.ReactNode => {
    const isSel = n.id === selected.id;
    const isCollapsed = collapsedSet.has(n.id);
    return (
      <div key={n.id} id={`mm-node-${n.id}`}>
        <div className="flex items-center gap-1 py-0.5" style={{ paddingLeft: `${depth * 22}px` }}>
          {n.children.length > 0 ? (
            <button className="w-5 shrink-0 text-slate-400" onClick={() => toggleCollapse(n.id)} aria-label={isCollapsed ? t("展開") : t("折りたたむ")}>{isCollapsed ? "▶" : "▼"}</button>
          ) : <span className="w-5 shrink-0 text-center text-slate-600">•</span>}
          <button
            className={`min-w-0 flex-1 truncate rounded-lg px-2 py-1 text-left text-sm ring-1 ${isSel ? "bg-violet-500/25 font-semibold ring-violet-400/60" : "bg-slate-900/60 ring-slate-700 hover:bg-white/5"}`}
            onClick={() => select(n)}
          >
            {n.text}
            {n.note && <span className="ml-1" title={n.note}><LucideGlyph name="notebook-pen" size={11} /></span>}
            {isCollapsed && n.children.length > 0 && <span className="ml-2 text-xs text-slate-400">（{mmCount(n) - 1}）</span>}
          </button>
        </div>
        {!isCollapsed && n.children.map((c) => renderNode(c, depth + 1))}
      </div>
    );
  };

  return (
    <div className={ROOT}>
      <Head icon="🕸️" title={t("マインドマップ")} sub={t("中心テーマから枝を広げて考えを整理する")} acc="violet" />
      <p className="text-xs text-slate-400">{t("中心テーマから子ノードを枝分かれさせてアイデアを整理します。ノードを選んで子や兄弟の追加、テキスト編集、インデント／アウトデントや親の変更、折りたたみができます。アウトライン表示への切り替えと、JSONでの書き出し・取り込みに対応します。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("ノード数")} v={`${total}`} acc="violet" />
        <Kpi k={t("選択中")} v={selected.text} acc="violet" />
        <Kpi k={t("表示")} v={view === "tree" ? t("ツリー") : t("アウトライン")} acc="violet" />
      </div>

      {depthCounts.length > 1 && (
        <div className="flex flex-wrap items-center gap-1 text-xs text-slate-400">
          <span>{t("深さ")}：</span>
          {depthCounts.map(([d, count]) => (
            <span key={d} className="rounded-full bg-slate-800/60 px-2 py-0.5 ring-1 ring-slate-700">{d}：{count}</span>
          ))}
        </div>
      )}

      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <input className={`${IN} w-full`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("ノードのテキスト")} aria-label={t("ノードのテキスト")} />
        {queryNorm && (
          <div className="mt-2 flex flex-col gap-1">
            <div className="text-xs text-slate-400">{t("ノード数")}：{matches.length}</div>
            {matches.map(({ node, depth }) => (
              <button key={node.id} className="truncate rounded-lg bg-slate-900/60 px-2 py-1 text-left text-sm ring-1 ring-slate-700 hover:bg-white/5" style={{ marginLeft: `${depth * 14}px` }} onClick={() => jumpTo(node)}>
                {node.text}
                {node.note && <span className="ml-2 text-xs text-slate-400"><LucideGlyph name="notebook-pen" size={11} />{node.note}</span>}
              </button>
            ))}
            <div className="mt-1 flex gap-2">
              <input className={`${IN} min-w-0 flex-1`} value={replaceText} onChange={(e) => setReplaceText(e.target.value)} placeholder={t("置換")} aria-label={t("置換")} />
              <button className={BTN2} onClick={replaceAllInTree} disabled={matches.length === 0 || !replaceText.trim()}>{t("すべて置換")}（{matches.length}）</button>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-1">
        <button className={view === "tree" ? BTN : BTN2} onClick={() => setView("tree")}>{t("ツリー表示")}</button>
        <button className={view === "outline" ? BTN : BTN2} onClick={() => setView("outline")}>{t("アウトライン表示")}</button>
        {/* 直前のツリー変更を取り消す（上の setRoot ラッパーが控えた変更前ツリーへ戻す。削除や一括置換のやり直し用） */}
        <button className={BTN2} onClick={undoRoot} disabled={undoStack.length === 0}>{t("元に戻す")}（{undoStack.length}）</button>
        <button className={BTN2} onClick={() => { const s = mmSample(); setRoot(s); setCollapsed([]); setSelectedId(s.id); setEditText(s.text); }}>{t("サンプルを読み込む")}</button>
        <button className={BTN2} onClick={() => { if (window.confirm(t("マップを初期化しますか？"))) { const fresh: MMNode = { id: Date.now(), text: t("中心テーマ"), children: [] }; setRoot(fresh); setCollapsed([]); setSelectedId(fresh.id); setEditText(fresh.text); } }}>{t("新規マップ")}</button>
      </div>

      {bookmarkNodes.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-xs text-violet-300"><LucideGlyph name="star" size={12} color="#f59e0b" /> {t("ブックマーク")}</span>
          {bookmarkNodes.map((n) => (
            <span key={n.id} className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 text-xs ring-1 ring-violet-400/40">
              <button className="max-w-40 truncate" onClick={() => jumpTo(n)}>{n.text}</button>
              <button className="text-slate-400" aria-label={`${n.text}のブックマークを外す`} title={`${n.text}のブックマークを外す`} onClick={() => setBookmarks((b) => b.filter((x) => x !== n.id))}><LucideGlyph name="x" size={13} /></button>
            </span>
          ))}
          {/* ブックマークをまとめてすべて外す（1件ずつ✕で外すしかなく、付け直しや整理のときに手間だった。ノード自体は消えない） */}
          <button className={BTN2} onClick={() => setBookmarks([])}>{t("ブックマークをすべて外す")}（{bookmarkNodes.length}）</button>
          {/* ブックマークしたノード名の一覧を1行ずつコピーする。従来は各ブックマークへのジャンプと解除しかなく、目印を付けたノードだけのリストをメモや共有へ取り出す手段はなかった */}
          <CopyBtn text={bookmarkNodes.map((n) => n.text).join("\n")} label={`${t("ブックマーク")}をコピー（${bookmarkNodes.length}）`} />
        </div>
      )}

      {view === "tree" ? (
        <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
          <div className="mb-1 text-xs text-slate-400">{t("表示")}：{visibleCount}／{total}</div>
          {renderNode(root, 0)}
        </div>
      ) : (
        <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
          {/* アウトラインの各行をクリックすると、そのノードへジャンプしてツリー表示で選択できる（従来はテキスト表示とコピーだけだった） */}
          <div className="flex flex-col gap-0.5">
            {allNodes.map(({ node, depth }) => (
              <button
                key={node.id}
                className={`truncate rounded-lg px-2 py-1 text-left font-mono text-sm ring-1 ${node.id === selected.id ? "bg-violet-500/25 font-semibold ring-violet-400/60" : "bg-slate-900/60 ring-slate-700 hover:bg-white/5"}`}
                style={{ marginLeft: `${depth * 14}px` }}
                onClick={() => jumpTo(node)}
              >
                {depth === 0 ? "# " : "- "}{node.text}
              </button>
            ))}
          </div>
          <div className="mt-2"><CopyBtn text={outlineText} label={t("アウトラインをコピー")} /></div>
        </div>
      )}

      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-violet-500/50">
        <div className={SECT}>{t("選択中のノードを編集")}</div>
        <div className="mt-1 text-xs text-slate-400">{t("選択中")}：{t("ノード数")} {mmCount(selected)}（{t("子ノード")} {mmCount(selected) - 1}）／{t("葉ノード")} {mmLeafCount(selected)}／{t("深さ")} {mmDepth(selected)}</div>
        {selectedPathNodes.length > 1 && (
          <div className="mt-2 flex flex-wrap items-center gap-1 text-xs" aria-label={t("選択中")}>
            {selectedPathNodes.map((n, i) => (
              <span key={n.id} className="inline-flex items-center gap-1">
                {i > 0 && <span className="text-slate-500">›</span>}
                <button
                  className={`max-w-40 truncate rounded-full px-2 py-0.5 ring-1 ${n.id === selected.id ? "bg-violet-500/25 font-semibold ring-violet-400/60" : "bg-slate-900/60 text-slate-300 ring-slate-700 hover:bg-white/5"}`}
                  onClick={() => select(n)}
                >
                  {n.text}
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <input className={`${IN} min-w-40 flex-1`} value={editText} onChange={(e) => setEditText(e.target.value)} placeholder={t("ノードのテキスト")} onKeyDown={(e) => e.key === "Enter" && saveEdit()} />
            <button className={BTN} onClick={saveEdit}>{t("テキストを保存")}</button>
          </div>
          {/* key にメモ本文も含める：一括置換でメモが変わったときに編集欄の下書きも新しいメモへ作り直される（古い下書きの保存で置換結果を上書きしないため） */}
          <NoteEditor key={`${selected.id}-${selected.note ?? ""}`} node={selected} onSave={saveNote} />
          {/* 複数行テキストを1行＝1子ノードとして選択中ノードへ一括追加する欄。箇条書きの下書きを貼るだけで枝にでき、追加後は欄が空になる */}
          <div className="flex flex-col gap-1">
            <textarea className={`${IN} w-full`} rows={3} value={bulkChildText} onChange={(e) => setBulkChildText(e.target.value)} placeholder={t("子ノードを追加")} aria-label={t("子ノードを追加")} />
            <div>
              <button className={BTN2} onClick={addChildrenFromLines} disabled={bulkChildLines.length === 0}>{t("行ごとに子ノードを追加")}（{bulkChildLines.length}）</button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={() => select(root)} disabled={selected.id === root.id}>{t("中心テーマへ移動")}</button>
            <button className={BTN2} onClick={toggleBookmark} aria-label={isBookmarked ? t("ブックマークを外す") : t("ブックマークに追加")}>{<LucideGlyph name="star" size={14} color={(isBookmarked) ? "#f59e0b" : "#cbd5e1"} />} {isBookmarked ? t("ブックマークを外す") : t("ブックマークに追加")}</button>
            <button className={BTN2} onClick={jumpToNextNoteNode} disabled={noteNodes.length === 0}>{t("メモ付きノードへ移動")}（{noteNodes.length}）</button>
            <button className={BTN2} onClick={jumpToPrevNoteNode} disabled={noteNodes.length === 0}>{t("前のメモ付きノードへ移動")}（{noteNodes.length}）</button>
            <button className={BTN2} onClick={() => { if (parent) select(parent); }} disabled={!parent}>{t("親ノードへ移動")}</button>
            <button className={BTN2} onClick={() => { if (selected.children[0]) select(selected.children[0]); }} disabled={selected.children.length === 0}>{t("最初の子ノードへ移動")}</button>
            <button className={BTN2} onClick={() => { const last = selected.children[selected.children.length - 1]; if (last) select(last); }} disabled={selected.children.length === 0}>{t("最後の子ノードへ移動")}</button>
            <button className={BTN2} onClick={() => { if (parent && siblingIx > 0) select(parent.children[siblingIx - 1]); }} disabled={!parent || siblingIx <= 0}>{t("前の兄弟ノードへ移動")}</button>
            <button className={BTN2} onClick={() => { if (parent && siblingIx >= 0 && siblingIx < parent.children.length - 1) select(parent.children[siblingIx + 1]); }} disabled={!parent || siblingIx < 0 || siblingIx >= (parent?.children.length ?? 0) - 1}>{t("次の兄弟ノードへ移動")}</button>
            <button className={BTN2} onClick={() => moveSelectionInTreeOrder(-1)} disabled={flatIx <= 0}>{t("前のノードへ移動")}</button>
            <button className={BTN2} onClick={() => moveSelectionInTreeOrder(1)} disabled={flatIx < 0 || flatIx >= allNodes.length - 1}>{t("次のノードへ移動")}</button>
            <button className={BTN} onClick={addChild}>{t("子ノードを追加")}</button>
            <button className={BTN2} onClick={addChildFirst}>{t("先頭に子ノードを追加")}</button>
            <button className={BTN2} onClick={addSibling}>{t("兄弟ノードを追加")}</button>
            <button className={BTN2} onClick={addSiblingAfter}>{t("直後に兄弟ノードを追加")}</button>
            <button className={BTN2} onClick={addSiblingBefore}>{t("直前に兄弟ノードを追加")}</button>
            <button className={BTN2} onClick={addSiblingFirst}>{t("先頭に兄弟ノードを追加")}</button>
            <button className={BTN2} onClick={() => move(1)} disabled={!parent}>{t("インデント（子にする）")}</button>
            <button className={BTN2} onClick={() => move(-1)} disabled={!parent || !mmParent(root, parent.id)}>{t("アウトデント（兄弟にする）")}</button>
            <button className={BTN2} onClick={moveIntoNextSibling} disabled={!parent || siblingIx < 0 || siblingIx >= parent.children.length - 1}>{t("次の兄弟の子にする")}</button>
            <button className={BTN2} onClick={() => moveSibling(-1)} disabled={!parent || siblingIx <= 0} aria-label={t("上へ移動")}><LucideGlyph name="chevron-up" size={14} /></button>
            <button className={BTN2} onClick={() => moveSibling(1)} disabled={!parent || siblingIx < 0 || siblingIx >= parent.children.length - 1} aria-label={t("下へ移動")}><LucideGlyph name="chevron-down" size={14} /></button>
            <button className={BTN2} onClick={() => moveSiblingToEdge("first")} disabled={!parent || siblingIx <= 0}>{t("先頭へ移動")}</button>
            <button className={BTN2} onClick={() => moveSiblingToEdge("last")} disabled={!parent || siblingIx < 0 || siblingIx >= parent.children.length - 1}>{t("末尾へ移動")}</button>
            <button className={BTN2} onClick={duplicateNode} aria-label={`${selected.text}をコピー`} title={`${selected.text}をコピー`}><LucideGlyph name="copy" size={13} /></button>
            <button className={BTN2} onClick={sortSelectedChildren} disabled={selected.children.length < 2}>{t("子ノードを名前順に並べ替え")}</button>
            <button className={BTN2} onClick={sortSelectedChildrenByCount} disabled={selected.children.length < 2}>{t("子ノードをノード数順に並べ替え")}</button>
            <button className={BTN2} onClick={sortSelectedChildrenByDepth} disabled={selected.children.length < 2}>{t("子ノードを深さ順に並べ替え")}</button>
            <button className={BTN2} onClick={sortSelectedChildrenByLeafCount} disabled={selected.children.length < 2}>{t("子ノードを葉ノード数順に並べ替え")}</button>
            <button className={BTN2} onClick={sortSiblings} disabled={!parent || parent.children.length < 2}>{t("兄弟ノードを名前順に並べ替え")}</button>
            <button className={BTN2} onClick={sortSiblingsByCount} disabled={!parent || parent.children.length < 2}>{t("兄弟ノードをノード数順に並べ替え")}</button>
            <button className={BTN2} onClick={sortSiblingsByDepth} disabled={!parent || parent.children.length < 2}>{t("兄弟ノードを深さ順に並べ替え")}</button>
            <button className={BTN2} onClick={sortSiblingsByLeafCount} disabled={!parent || parent.children.length < 2}>{t("兄弟ノードを葉ノード数順に並べ替え")}</button>
            <button className={BTN2} onClick={reverseSiblings} disabled={!parent || parent.children.length < 2}>{t("兄弟ノードを逆順に並べ替え")}</button>
            <button className={BTN2} onClick={reverseSelectedChildren} disabled={selected.children.length < 2}>{t("子ノードを逆順に並べ替え")}</button>
            <button className={BTN2} onClick={numberSelectedChildren} disabled={selected.children.length === 0}>{t("子ノードに連番を付ける")}</button>
            <button className={BTN2} onClick={unnumberSelectedChildren} disabled={!selected.children.some((c) => /^\s*\d+[.．、）)]\s*/.test(c.text))}>{t("子ノードの連番を外す")}</button>
            <button className={BTN2} onClick={sortWholeTreeByName} disabled={total < 3}>{t("全体を名前順に並べ替え")}</button>
            <button className={BTN2} onClick={sortWholeTreeByCount} disabled={total < 3}>{t("全体をノード数順に並べ替え")}</button>
            <button className={BTN2} onClick={sortWholeTreeByDepth} disabled={total < 3}>{t("全体を深さ順に並べ替え")}</button>
            <button className={BTN2} onClick={sortWholeTreeByLeafCount} disabled={total < 3}>{t("全体を葉ノード数順に並べ替え")}</button>
            <button className={BTN2} onClick={removeLeavesUnderSelected} disabled={removableLeafCount === 0}>{t("葉ノードをすべて削除")}（{removableLeafCount}）</button>
            <button className={BTN2} onClick={clearNotesUnderSelected} disabled={selectedNoteCount === 0}>{t("メモ")}をすべて削除（{selectedNoteCount}）</button>
            <button className={BTN2} onClick={clearSelectedChildren} disabled={selected.children.length === 0}>{t("子ノードをすべて削除")}（{selected.children.length}）</button>
            <button className={BTN2} onClick={clearSiblings} disabled={!parent || parent.children.length < 2}>{t("兄弟ノードをすべて削除")}（{parent ? parent.children.length - 1 : 0}）</button>
            <CopyBtn text={selectedOutline} label={t("アウトラインをコピー")} />
            {/* 選択中ノード配下のアウトラインをファイルとして保存する。コピーはあったが、ダウンロードはマップ全体（JSON・アウトライン）だけで、選択中サブツリーだけをファイルに残す手段はなかった */}
            <DownloadBtn text={selectedOutline} filename="mindmap-selected.txt" label={`${t("選択中")}：${t("アウトラインをダウンロード")}`} />
            {/* 選択中ノードの直接の子ノード名だけを1行ずつコピーする。アウトラインコピーは子孫全部を字下げ付きで含み、子だけの素のリスト（チェックリスト等への転用）を取り出す手段はなかった */}
            {selected.children.length > 0 && <CopyBtn text={selected.children.map((c) => c.text).join("\n")} label={`${t("子ノード")}をコピー（${selected.children.length}）`} />}
            {/* 選択中ノードの兄弟ノード名だけを1行ずつコピーする。子のリストコピーはあったが、同じ階層の並び（兄弟）をそのまま取り出す手段はなかった */}
            {parent && parent.children.length > 1 && <CopyBtn text={parent.children.filter((c) => c.id !== selected.id).map((c) => c.text).join("\n")} label={`${t("兄弟ノード")}をコピー（${parent.children.length - 1}）`} />}
            {selectedNoteCount > 0 && <CopyBtn text={selectedNotesText} label={`${t("メモ")}をコピー（${selectedNoteCount}）`} />}
            {selectedLeafCount > 0 && <CopyBtn text={selectedLeavesText} label={`${t("葉ノード")}をコピー（${selectedLeafCount}）`} />}
            {/* 選択中ノード配下の葉ノード一覧をテキストファイルとして保存する。葉ノードのコピーはあったが、ファイルに残して保管・共有する手段はなかった（メモ一覧のダウンロードの葉ノード版） */}
            {selectedLeafCount > 0 && <DownloadBtn text={selectedLeavesText} filename="mindmap-selected-leaves.txt" label={`${t("葉ノード")}をダウンロード（${selectedLeafCount}）`} />}
            <CopyBtn text={JSON.stringify(selected, null, 2)} label={t("選択中ノードのJSONをコピー")} />
            {/* 選択中ノードのJSONをファイルとして保存する。JSONコピーはあったが、ダウンロードはマップ全体だけで、選択中サブツリーだけをJSONファイルに残して他アプリへ渡す・バックアップする手段はなかった（選択中アウトラインのダウンロードのJSON版） */}
            <DownloadBtn text={JSON.stringify(selected, null, 2)} filename="mindmap-selected.json" label={`${t("選択中")}：${t("JSONをダウンロード")}`} />
            <CopyBtn text={selectedPathNodes.map((n) => n.text).join(" > ")} label={t("経路をコピー")} />
            {selected.id !== root.id && <button className={BTN2} onClick={promoteSelectedToRoot}>{t("このノードを中心に新しいマップを作る")}</button>}
            {selected.id !== root.id && <button className={BTN2} onClick={deleteNodeKeepChildren}>{t("子ノードを残して削除")}</button>}
            {selected.id !== root.id && <button className="text-rose-400" onClick={deleteNode}>{t("ノードを削除")}</button>}
          </div>
          {selected.id !== root.id && (
            <label className={LBL}>{t("親ノードを変更")}
              <select className={`${IN} w-full`} value={parent?.id ?? root.id} onChange={(e) => changeParent(parseInt(e.target.value, 10))}>
                {allNodes.filter(({ node }) => node.id !== selected.id && !mmFind(selected, node.id)).map(({ node, depth }) => (
                  <option key={node.id} value={node.id}>{"　".repeat(depth)}{node.text}</option>
                ))}
              </select>
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={() => setCollapsed(allNodes.filter(({ node }) => node.children.length > 0).map(({ node }) => node.id))}>{t("すべて折りたたむ")}</button>
            <button className={BTN2} onClick={() => setCollapsed([])}>{t("すべて展開")}</button>
            <button className={BTN2} onClick={collapseSubtree} disabled={subtreeBranchIds.length === 0}>{t("選択中")}：{t("すべて折りたたむ")}</button>
            <button className={BTN2} onClick={expandSubtree} disabled={subtreeBranchIds.length === 0}>{t("選択中")}：{t("すべて展開")}</button>
            <button className={BTN2} onClick={() => expandToDepth(1)} disabled={!allNodes.some(({ node, depth }) => node.children.length > 0 && depth >= 1)}>{t("深さ1まで展開")}</button>
            <button className={BTN2} onClick={() => expandToDepth(2)} disabled={!allNodes.some(({ node, depth }) => node.children.length > 0 && depth >= 2)}>{t("深さ2まで展開")}</button>
            <button className={BTN2} onClick={() => expandToDepth(3)} disabled={!allNodes.some(({ node, depth }) => node.children.length > 0 && depth >= 3)}>{t("深さ3まで展開")}</button>
            <button className={BTN2} onClick={() => expandSelectedSubtreeToDepth(1)} disabled={selected.children.length === 0}>{t("選択中")}：{t("深さ1まで展開")}</button>
            <button className={BTN2} onClick={() => expandSelectedSubtreeToDepth(2)} disabled={!selected.children.some((c) => c.children.length > 0)}>{t("選択中")}：{t("深さ2まで展開")}</button>
            <button className={BTN2} onClick={() => expandSelectedSubtreeToDepth(3)} disabled={!selected.children.some((c) => c.children.some((g) => g.children.length > 0))}>{t("選択中")}：{t("深さ3まで展開")}</button>
            <button className={BTN2} onClick={focusOnSelectedPath} disabled={total < 2}>{t("選択中")}：{t("経路だけ表示")}</button>
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("マップの書き出し・取り込み")}</div>
        <div className="mt-2 flex flex-wrap gap-2"><CopyBtn text={JSON.stringify(root, null, 2)} label={t("JSONをコピー")} /><DownloadBtn text={JSON.stringify(root, null, 2)} filename="mindmap.json" label={t("JSONをダウンロード")} /><DownloadBtn text={outlineText} filename="mindmap.txt" label={t("アウトラインをダウンロード")} />{noteNodes.length > 0 && <CopyBtn text={allNotesText} label={`${t("メモ")}をコピー（${noteNodes.length}）`} />}{/* マップ全体のメモ一覧をテキストファイルとして保存する。メモ一覧のコピー（第66ラウンド）はあったが、ファイルに残して保管・共有する手段はなかった */}
{noteNodes.length > 0 && <DownloadBtn text={allNotesText} filename="mindmap-notes.txt" label={`${t("メモ")}をダウンロード（${noteNodes.length}）`} />}</div>
        <textarea className={`${IN} mt-2 h-24 w-full font-mono`} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={t("マップのJSONを貼り付け")} />
        <div className="mt-2 flex items-center gap-2">
          <button className={BTN} onClick={doImport} disabled={!importText.trim()}>{t("取り込む")}</button>
          <button className={BTN2} onClick={doOutlineImport} disabled={!importText.trim()}>{t("アウトラインから取り込む")}</button>
          {importMsg && <span className="text-xs text-emerald-300">{importMsg}</span>}
        </div>
      </div>
    </div>
  );
}

/* ---------------- 意思決定マトリクス ---------------- */
export interface DMState { options: string[]; criteria: { name: string; weight: number; off?: boolean }[]; scores: Record<string, number> }
const DM_PRESET: DMState = {
  options: ["候補A（安さ重視）", "候補B（性能重視）", "候補C（バランス型）"],
  criteria: [
    { name: "価格", weight: 4 },
    { name: "性能", weight: 5 },
    { name: "使いやすさ", weight: 3 },
    { name: "サポート", weight: 2 },
  ],
  scores: { "0-0": 5, "0-1": 2, "0-2": 4, "0-3": 3, "1-0": 2, "1-1": 5, "1-2": 4, "1-3": 5, "2-0": 4, "2-1": 4, "2-2": 5, "2-3": 3 },
};
const DM_EMPTY: DMState = { options: ["選択肢1", "選択肢2"], criteria: [{ name: "基準1", weight: 3 }], scores: {} };
export function DecisionApp() {
  const [state, setState] = useLocal<DMState>("webos.decision.matrix.v1", DM_EMPTY);
  const [newOption, setNewOption] = useState("");
  const [newCriterion, setNewCriterion] = useState("");
  const [fillScore, setFillScore] = useState(3);
  const [dmImportText, setDmImportText] = useState("");
  const [dmImportMsg, setDmImportMsg] = useState("");
  // プリセット読み込み・初期化・JSON取り込みで表が丸ごと置き換わる前に、直前の表を控えておくための退避先（従来は置き換えたら元の表に戻す手段がなかった）
  const [dmBackup, setDmBackup] = useState<DMState | null>(null);
  const restoreDmBackup = () => {
    if (!dmBackup) return;
    const cur = state;
    setState(dmBackup);
    setDmBackup(cur);
  };

  // 計算から外した基準（off）は重み合計にも加重合計にも含めない（基準を消さずに「この基準が無かったら順位はどうなるか」を試す用）
  const weightSum = state.criteria.reduce((s, c) => s + (c.off ? 0 : c.weight), 0);
  const totals = state.options.map((_, oi) =>
    state.criteria.reduce((s, c, ci) => s + (c.off ? 0 : (state.scores[`${oi}-${ci}`] ?? 0) * c.weight), 0),
  );
  const maxTotal = Math.max(1, ...totals);
  const maxPossible = weightSum * 5;
  // 入力進捗：スコア0（未設定）のマスは未入力として数える。一括入力系の操作は多いが、どれだけ埋まったかの可視化はなかった
  const totalCells = state.options.length * state.criteria.length;
  const filledCells = state.options.reduce((s, _o, oi) => s + state.criteria.filter((_, ci) => (state.scores[`${oi}-${ci}`] ?? 0) !== 0).length, 0);
  const progressPct = totalCells === 0 ? 0 : Math.round((filledCells / totalCells) * 100);
  // 最初の未入力マス（未設定または0）のスコア選択へスクロールしてフォーカスする（進捗バーで残りは見えても、どのマスが空いているかは探すしかなかった）
  const jumpToFirstEmptyCell = () => {
    for (let oi = 0; oi < state.options.length; oi += 1) {
      for (let ci = 0; ci < state.criteria.length; ci += 1) {
        if ((state.scores[`${oi}-${ci}`] ?? 0) === 0) {
          const el = document.getElementById(`dm-cell-${oi}-${ci}`);
          if (el) { el.scrollIntoView({ block: "center" }); el.focus(); }
          return;
        }
      }
    }
  };
  // フォーカス中のマスの「次」の未入力マスへ移動する（末尾まで行ったら先頭の未入力マスへ回る。フォーカスがマスに無いときは最初の未入力マス。最初の未入力マスへしか飛べなかった jumpToFirstEmptyCell とは別で、入力しながら空きマスを順にたどれる）
  const jumpToNextEmptyCell = () => {
    const empties: { oi: number; ci: number }[] = [];
    state.options.forEach((_, oi) => state.criteria.forEach((_, ci) => {
      if ((state.scores[`${oi}-${ci}`] ?? 0) === 0) empties.push({ oi, ci });
    }));
    if (empties.length === 0) return;
    const cols = Math.max(1, state.criteria.length);
    const activeId = document.activeElement?.id ?? "";
    const m = activeId.match(/^dm-cell-(\d+)-(\d+)$/);
    let target = empties[0];
    if (m) {
      const curKey = parseInt(m[1], 10) * cols + parseInt(m[2], 10);
      target = empties.find((c) => c.oi * cols + c.ci > curKey) ?? empties[0];
    }
    const el = document.getElementById(`dm-cell-${target.oi}-${target.ci}`);
    if (el) { el.scrollIntoView({ block: "center" }); el.focus(); }
  };
  const ranked = state.options.map((name, oi) => ({ name, total: totals[oi], oi })).sort((a, b) => b.total - a.total);
  // 1位が同点の選択肢一覧。同点でも順位表示は元の並びで1位・2位と分かれてしまい、実際は決めきれていないことに気づく手段がなかった
  const tiedTop = ranked.length > 1 ? ranked.filter((r) => r.total === ranked[0].total) : [];
  const rankOf = (oi: number) => ranked.findIndex((r) => r.oi === oi) + 1;
  // 選択肢名・基準名の重複チェック。同名が複数あると結果コピーやCSVで区別できなくなるため、重複があるときだけ警告する（従来は重複に気づく手段がなかった）
  const dupOptionNames = Array.from(new Set(state.options.filter((name, i) => state.options.indexOf(name) !== i)));
  const dupCriterionNames = Array.from(new Set(state.criteria.map((c) => c.name).filter((name, i, arr) => arr.indexOf(name) !== i)));

  const resultText = [
    `${t("意思決定マトリクス")}（${t("満点")} ${maxPossible}）`,
    ...ranked.map((r, i) => `${i + 1}. ${r.name}: ${r.total}${i > 0 && ranked[0] ? ` (-${ranked[0].total - r.total})` : ""}`),
    "",
    `${t("基準")}: ${state.criteria.map((c) => `${c.name}（${t("重み")} ${c.weight}${c.off ? `・${t("計算から外しています")}` : ""}）`).join("、")}`,
  ].join("\n");

  // 表全体（選択肢×基準のスコア・加重合計・順位）をタブ区切りでコピーする用（順位サマリだけの resultText とは別）
  const matrixText = [
    [`${t("選択肢")} ＼ ${t("基準")}`, ...state.criteria.map((c) => `${c.name}（${t("重み")} ${c.weight}）`), t("加重合計"), t("順位")].join("\t"),
    ...state.options.map((opt, oi) => [opt, ...state.criteria.map((_, ci) => state.scores[`${oi}-${ci}`] ?? 0), totals[oi], `${rankOf(oi)}${t("位")}`].join("\t")),
  ].join("\n");

  // 表をCSVファイルとして保存する用（タブ区切りコピーの matrixText とは別。カンマ・引用符・改行はCSV式にエスケープする）
  const csvCell = (v: string | number) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const matrixCsv = [
    [`${t("選択肢")} ＼ ${t("基準")}`, ...state.criteria.map((c) => `${c.name}（${t("重み")} ${c.weight}）`), t("加重合計"), t("順位")].map(csvCell).join(","),
    ...state.options.map((opt, oi) => [opt, ...state.criteria.map((_, ci) => state.scores[`${oi}-${ci}`] ?? 0), totals[oi], `${rankOf(oi)}${t("位")}`].map(csvCell).join(",")),
  ].join("\n");

  const setScore = (oi: number, ci: number, v: number) =>
    setState((s) => ({ ...s, scores: { ...s.scores, [`${oi}-${ci}`]: v } }));
  const renameOption = (oi: number, name: string) =>
    setState((s) => ({ ...s, options: s.options.map((o, i) => (i === oi ? name : o)) }));
  const renameCriterion = (ci: number, name: string) =>
    setState((s) => ({ ...s, criteria: s.criteria.map((c, i) => (i === ci ? { ...c, name } : c)) }));
  const setWeight = (ci: number, w: number) =>
    setState((s) => ({ ...s, criteria: s.criteria.map((c, i) => (i === ci ? { ...c, weight: Math.min(5, Math.max(1, w || 1)) } : c)) }));
  // 評価基準を削除せずに一時的に計算（重み合計・加重合計・順位）から外す／戻す。基準名・重み・スコアはそのまま残る（従来は基準の影響を消すには削除するしかなく、戻すには作り直しが必要だった）
  const toggleCriterionOff = (ci: number) =>
    setState((s) => ({ ...s, criteria: s.criteria.map((c, i) => (i === ci ? { ...c, off: !c.off } : c)) }));
  const addOption = () => {
    const name = newOption.trim() || `${t("選択肢")}${state.options.length + 1}`;
    setState((s) => ({ ...s, options: [...s.options, name] }));
    setNewOption("");
  };
  const addCriterion = () => {
    const name = newCriterion.trim() || `${t("基準")}${state.criteria.length + 1}`;
    setState((s) => ({ ...s, criteria: [...s.criteria, { name, weight: 3 }] }));
    setNewCriterion("");
  };
  // 選択肢を末尾ではなく先頭へ追加する（既存の選択肢のスコアは行番号が1つずれるため、付け替えてから追加する。末尾追加しかなかった）
  const addOptionFirst = () => {
    const name = newOption.trim() || `${t("選択肢")}${state.options.length + 1}`;
    setState((s) => {
      const scores: Record<string, number> = {};
      Object.entries(s.scores).forEach(([k, v]) => {
        const [o, c] = k.split("-").map(Number);
        scores[`${o + 1}-${c}`] = v;
      });
      return { ...s, options: [name, ...s.options], scores };
    });
    setNewOption("");
  };
  // 評価基準を末尾ではなく先頭へ追加する（既存の基準のスコアは列番号が1つずれるため、付け替えてから追加する。選択肢の先頭追加の列版）
  const addCriterionFirst = () => {
    const name = newCriterion.trim() || `${t("基準")}${state.criteria.length + 1}`;
    setState((s) => {
      const scores: Record<string, number> = {};
      Object.entries(s.scores).forEach(([k, v]) => {
        const [o, c] = k.split("-").map(Number);
        scores[`${o}-${c + 1}`] = v;
      });
      return { ...s, criteria: [{ name, weight: 3 }, ...s.criteria], scores };
    });
    setNewCriterion("");
  };
  const duplicateOption = (oi: number) => setState((s) => {
    const base = s.options[oi];
    let n = 2;
    let name = `${base} ${n}`;
    while (s.options.includes(name)) { n += 1; name = `${base} ${n}`; }
    const options = [...s.options];
    options.splice(oi + 1, 0, name);
    const scores: Record<string, number> = {};
    Object.entries(s.scores).forEach(([k, v]) => {
      const [o, c] = k.split("-").map(Number);
      if (o <= oi) scores[k] = v;
      else scores[`${o + 1}-${c}`] = v;
    });
    s.criteria.forEach((_, ci) => {
      const v = s.scores[`${oi}-${ci}`];
      if (v !== undefined) scores[`${oi + 1}-${ci}`] = v;
    });
    return { ...s, options, scores };
  });
  const duplicateCriterion = (ci: number) => setState((s) => {
    const base = s.criteria[ci];
    let n = 2;
    let name = `${base.name} ${n}`;
    while (s.criteria.some((c) => c.name === name)) { n += 1; name = `${base.name} ${n}`; }
    const criteria = [...s.criteria];
    criteria.splice(ci + 1, 0, { name, weight: base.weight });
    const scores: Record<string, number> = {};
    Object.entries(s.scores).forEach(([k, v]) => {
      const [o, c] = k.split("-").map(Number);
      if (c <= ci) scores[k] = v;
      else scores[`${o}-${c + 1}`] = v;
    });
    s.options.forEach((_, oi) => {
      const v = s.scores[`${oi}-${ci}`];
      if (v !== undefined) scores[`${oi}-${ci + 1}`] = v;
    });
    return { ...s, criteria, scores };
  });
  const moveOption = (oi: number, dir: -1 | 1) => setState((s) => {
    const j = oi + dir;
    if (j < 0 || j >= s.options.length) return s;
    const options = [...s.options];
    [options[oi], options[j]] = [options[j], options[oi]];
    const scores: Record<string, number> = {};
    Object.entries(s.scores).forEach(([k, v]) => {
      const [o, c] = k.split("-").map(Number);
      const no = o === oi ? j : o === j ? oi : o;
      scores[`${no}-${c}`] = v;
    });
    return { ...s, options, scores };
  });
  // 選択肢を先頭／末尾へ一括移動する（スコアも選択肢に合わせて付け替える。1つずつの移動・並べ替えとは別）
  const moveOptionToEdge = (oi: number, edge: "first" | "last") => setState((s) => {
    if (s.options.length < 2) return s;
    if (edge === "first" && oi === 0) return s;
    if (edge === "last" && oi === s.options.length - 1) return s;
    const order = s.options.map((_, i) => i).filter((i) => i !== oi);
    if (edge === "first") order.unshift(oi); else order.push(oi);
    const options = order.map((i) => s.options[i]);
    const scores: Record<string, number> = {};
    order.forEach((oldIx, ni) => {
      s.criteria.forEach((_, ci) => {
        const v = s.scores[`${oldIx}-${ci}`];
        if (v !== undefined) scores[`${ni}-${ci}`] = v;
      });
    });
    return { ...s, options, scores };
  });
  const moveCriterion = (ci: number, dir: -1 | 1) => setState((s) => {
    const j = ci + dir;
    if (j < 0 || j >= s.criteria.length) return s;
    const criteria = [...s.criteria];
    [criteria[ci], criteria[j]] = [criteria[j], criteria[ci]];
    const scores: Record<string, number> = {};
    Object.entries(s.scores).forEach(([k, v]) => {
      const [o, c] = k.split("-").map(Number);
      const nc = c === ci ? j : c === j ? ci : c;
      scores[`${o}-${nc}`] = v;
    });
    return { ...s, criteria, scores };
  });
  // 評価基準を先頭／末尾へ一括移動する（スコアの列も基準に合わせて付け替える。選択肢の先頭・末尾移動の基準版で、1つずつの列入れ替えとは別）
  const moveCriterionToEdge = (ci: number, edge: "first" | "last") => setState((s) => {
    if (s.criteria.length < 2) return s;
    if (edge === "first" && ci === 0) return s;
    if (edge === "last" && ci === s.criteria.length - 1) return s;
    const order = s.criteria.map((_, i) => i).filter((i) => i !== ci);
    if (edge === "first") order.unshift(ci); else order.push(ci);
    const criteria = order.map((i) => s.criteria[i]);
    const scores: Record<string, number> = {};
    order.forEach((oldIx, ni) => {
      s.options.forEach((_, oi) => {
        const v = s.scores[`${oi}-${oldIx}`];
        if (v !== undefined) scores[`${oi}-${ni}`] = v;
      });
    });
    return { ...s, criteria, scores };
  });
  // 全マスのスコアを反転する（0↔5、1↔4、2↔3）。評価を逆にしたら順位がどう変わるかの感度チェック用（重み反転・全マス±1・一括設定とは別）
  const invertAllScores = () => setState((s) => {
    const scores: Record<string, number> = {};
    s.options.forEach((_, oi) => s.criteria.forEach((_, ci) => {
      scores[`${oi}-${ci}`] = 5 - (s.scores[`${oi}-${ci}`] ?? 0);
    }));
    return { ...s, scores };
  });
  // 全マスのスコアをまとめて1つ上げ／下げする（0〜5で丸める。全マス同一値で埋める fillAllScores とは別の一括調整）
  const shiftAllScores = (delta: -1 | 1) => setState((s) => {
    const scores: Record<string, number> = {};
    s.options.forEach((_, oi) => s.criteria.forEach((_, ci) => {
      scores[`${oi}-${ci}`] = Math.min(5, Math.max(0, (s.scores[`${oi}-${ci}`] ?? 0) + delta));
    }));
    return { ...s, scores };
  });
  // 全選択肢・全基準のスコアをまとめてリセットする（行・列ごとのリセットとは別の一括操作）
  const resetAllScores = () => {
    if (!window.confirm(t("すべてのスコアをリセットしますか？"))) return;
    setState((s) => ({ ...s, scores: {} }));
  };
  // 全選択肢×全基準のスコアを選んだ値で一括設定する（1マスずつ入れる手間を省く下地作り用）
  const fillAllScores = () => setState((s) => {
    const scores: Record<string, number> = {};
    s.options.forEach((_, oi) => s.criteria.forEach((_, ci) => { scores[`${oi}-${ci}`] = fillScore; }));
    return { ...s, scores };
  });
  // 未入力（未設定または0）のマスだけを選んだ値で埋め、入力済みのスコアは上書きしない（全マス一括設定とは別）
  const fillEmptyScores = () => setState((s) => {
    const scores: Record<string, number> = { ...s.scores };
    s.options.forEach((_, oi) => s.criteria.forEach((_, ci) => {
      if ((scores[`${oi}-${ci}`] ?? 0) === 0) scores[`${oi}-${ci}`] = fillScore;
    }));
    return { ...s, scores };
  });
  // 1つの選択肢の全基準スコアだけを反転する（0↔5、1↔4、2↔3。全マス反転・行ごとの±1／一括設定とは別）
  const invertOptionScores = (oi: number) => setState((s) => {
    const scores: Record<string, number> = { ...s.scores };
    s.criteria.forEach((_, ci) => { scores[`${oi}-${ci}`] = 5 - (s.scores[`${oi}-${ci}`] ?? 0); });
    return { ...s, scores };
  });
  // 1つの評価基準の全選択肢スコアだけを反転する（0↔5、1↔4、2↔3。全マス反転・列ごとの±1／一括設定とは別で、選択肢ごとの反転の列版）
  const invertCriterionScores = (ci: number) => setState((s) => {
    const scores: Record<string, number> = { ...s.scores };
    s.options.forEach((_, oi) => { scores[`${oi}-${ci}`] = 5 - (s.scores[`${oi}-${ci}`] ?? 0); });
    return { ...s, scores };
  });
  // 1つの選択肢の全基準スコアだけをまとめて1つ上げ／下げする（0〜5で丸める。全マス一括±1・行リセットとは別）
  const shiftOptionScores = (oi: number, delta: -1 | 1) => setState((s) => {
    const scores: Record<string, number> = { ...s.scores };
    s.criteria.forEach((_, ci) => {
      scores[`${oi}-${ci}`] = Math.min(5, Math.max(0, (s.scores[`${oi}-${ci}`] ?? 0) + delta));
    });
    return { ...s, scores };
  });
  // 1つの選択肢の全基準スコアだけを、ツールバーで選んだ値で一括設定する（全マス一括設定・未入力だけ設定・行ごとの±1／リセットとは別）
  const fillOptionScores = (oi: number) => setState((s) => {
    const scores: Record<string, number> = { ...s.scores };
    s.criteria.forEach((_, ci) => { scores[`${oi}-${ci}`] = fillScore; });
    return { ...s, scores };
  });
  // 1つの選択肢の未入力（未設定または0）のマスだけを選んだ値で埋め、その行の入力済みスコアは上書きしない（行ごとの一括設定・全マスの未入力だけ設定とは別）
  const fillEmptyOptionScores = (oi: number) => setState((s) => {
    const scores: Record<string, number> = { ...s.scores };
    s.criteria.forEach((_, ci) => {
      if ((scores[`${oi}-${ci}`] ?? 0) === 0) scores[`${oi}-${ci}`] = fillScore;
    });
    return { ...s, scores };
  });
  // 1つの評価基準の未入力（未設定または0）のマスだけを選んだ値で埋め、その列の入力済みスコアは上書きしない（列ごとの一括設定の未入力版で、選択肢ごとの未入力だけ設定の列版）
  const fillEmptyCriterionScores = (ci: number) => setState((s) => {
    const scores: Record<string, number> = { ...s.scores };
    s.options.forEach((_, oi) => {
      if ((scores[`${oi}-${ci}`] ?? 0) === 0) scores[`${oi}-${ci}`] = fillScore;
    });
    return { ...s, scores };
  });
  const resetOptionScores = (oi: number) => setState((s) => {
    const scores: Record<string, number> = {};
    Object.entries(s.scores).forEach(([k, v]) => {
      const [o] = k.split("-").map(Number);
      if (o !== oi) scores[k] = v;
    });
    return { ...s, scores };
  });
  // 選択肢の名前と並びはそのままに、次の選択肢とスコアだけを入れ替える（行の移動＝並び替えとは別。スコアを入れ間違えた行同士を直す用）
  const swapOptionScoresWithNext = (oi: number) => setState((s) => {
    const j = oi + 1;
    if (j >= s.options.length) return s;
    const scores: Record<string, number> = { ...s.scores };
    s.criteria.forEach((_, ci) => {
      const a = s.scores[`${oi}-${ci}`];
      const b = s.scores[`${j}-${ci}`];
      if (b === undefined) delete scores[`${oi}-${ci}`]; else scores[`${oi}-${ci}`] = b;
      if (a === undefined) delete scores[`${j}-${ci}`]; else scores[`${j}-${ci}`] = a;
    });
    return { ...s, scores };
  });
  // 評価基準の名前・重み・並びはそのままに、次の評価基準とスコアだけを入れ替える（選択肢版 swapOptionScoresWithNext の列版。スコアを入れ間違えた列同士を直す用）
  const swapCriterionScoresWithNext = (ci: number) => setState((s) => {
    const j = ci + 1;
    if (j >= s.criteria.length) return s;
    const scores: Record<string, number> = { ...s.scores };
    s.options.forEach((_, oi) => {
      const a = s.scores[`${oi}-${ci}`];
      const b = s.scores[`${oi}-${j}`];
      if (b === undefined) delete scores[`${oi}-${ci}`]; else scores[`${oi}-${ci}`] = b;
      if (a === undefined) delete scores[`${oi}-${j}`]; else scores[`${oi}-${j}`] = a;
    });
    return { ...s, scores };
  });
  // 選択肢のスコア・並びはそのままに、次の選択肢と名前だけを入れ替える（スコアだけを入れ替える swapOptionScoresWithNext とは別。名前を付け間違えた行同士を直す用）
  const swapOptionNamesWithNext = (oi: number) => setState((s) => {
    const j = oi + 1;
    if (j >= s.options.length) return s;
    const options = [...s.options];
    [options[oi], options[j]] = [options[j], options[oi]];
    return { ...s, options };
  });
  // 評価基準の名前・スコア・並びはそのままに、次の評価基準と重みだけを入れ替える（名前だけ／スコアだけの入れ替えはあるが、重みだけの入れ替えはなかった。重みを付け間違えた列同士を直す用）
  const swapCriterionWeightsWithNext = (ci: number) => setState((s) => {
    const j = ci + 1;
    if (j >= s.criteria.length) return s;
    const criteria = s.criteria.map((c, i) => (i === ci ? { ...c, weight: s.criteria[j].weight } : i === j ? { ...c, weight: s.criteria[ci].weight } : c));
    return { ...s, criteria };
  });
  // 評価基準の重み・スコア・並びはそのままに、次の評価基準と名前だけを入れ替える（選択肢版 swapOptionNamesWithNext の列版。名前を付け間違えた列同士を直す用）
  const swapCriterionNamesWithNext = (ci: number) => setState((s) => {
    const j = ci + 1;
    if (j >= s.criteria.length) return s;
    const criteria = s.criteria.map((c, i) => (i === ci ? { ...c, name: s.criteria[j].name } : i === j ? { ...c, name: s.criteria[ci].name } : c));
    return { ...s, criteria };
  });
  const equalizeWeights = () => setState((s) => ({ ...s, criteria: s.criteria.map((c) => ({ ...c, weight: 3 })) }));
  // 全評価基準の重みを反転する（1↔5、2↔4、3はそのまま）。重み付けを逆にしたら順位がどう変わるかの感度チェック用（均等化・±1とは別）
  const invertWeights = () => setState((s) => ({ ...s, criteria: s.criteria.map((c) => ({ ...c, weight: 6 - c.weight })) }));
  // 全評価基準の重みをまとめて1つ上げ／下げする（1〜5の範囲で丸める。均等化とは別の一括調整）
  const shiftAllWeights = (delta: -1 | 1) =>
    setState((s) => ({ ...s, criteria: s.criteria.map((c) => ({ ...c, weight: Math.min(5, Math.max(1, c.weight + delta)) })) }));
  // 選択肢の並びを逆順にする（スコアも選択肢に合わせて付け替える。名前順・スコア順ソートとは別）
  const reverseOptions = () => setState((s) => {
    const order = s.options.map((_, oi) => oi).reverse();
    const options = order.map((oi) => s.options[oi]);
    const scores: Record<string, number> = {};
    order.forEach((oi, ni) => {
      s.criteria.forEach((_, ci) => {
        const v = s.scores[`${oi}-${ci}`];
        if (v !== undefined) scores[`${ni}-${ci}`] = v;
      });
    });
    return { ...s, options, scores };
  });
  // 評価基準の並びを逆順にする（スコアの列も基準に合わせて付け替える。選択肢の逆順・基準の名前順／重み順ソートとは別）
  const reverseCriteria = () => setState((s) => {
    const order = s.criteria.map((_, ci) => ci).reverse();
    const criteria = order.map((ci) => s.criteria[ci]);
    const scores: Record<string, number> = {};
    order.forEach((ci, ni) => {
      s.options.forEach((_, oi) => {
        const v = s.scores[`${oi}-${ci}`];
        if (v !== undefined) scores[`${oi}-${ni}`] = v;
      });
    });
    return { ...s, criteria, scores };
  });
  // 選択肢を現在の加重合計が高い順に並べ替える（同点は元の順序を維持し、スコアも付け替える）
  const sortOptionsByScore = () => setState((s) => {
    const sums = s.options.map((_, oi) => s.criteria.reduce((sum, c, ci) => sum + (c.off ? 0 : (s.scores[`${oi}-${ci}`] ?? 0) * c.weight), 0));
    const order = s.options.map((_, oi) => oi).sort((a, b) => sums[b] - sums[a] || a - b);
    if (order.every((oi, ni) => oi === ni)) return s;
    const options = order.map((oi) => s.options[oi]);
    const scores: Record<string, number> = {};
    order.forEach((oi, ni) => {
      s.criteria.forEach((_, ci) => {
        const v = s.scores[`${oi}-${ci}`];
        if (v !== undefined) scores[`${ni}-${ci}`] = v;
      });
    });
    return { ...s, options, scores };
  });
  // 選択肢を現在の加重合計が低い順に並べ替える（同点は元の順序を維持し、スコアも付け替える。高い順ソートの逆向き版）
  const sortOptionsByScoreAsc = () => setState((s) => {
    const sums = s.options.map((_, oi) => s.criteria.reduce((sum, c, ci) => sum + (c.off ? 0 : (s.scores[`${oi}-${ci}`] ?? 0) * c.weight), 0));
    const order = s.options.map((_, oi) => oi).sort((a, b) => sums[a] - sums[b] || a - b);
    if (order.every((oi, ni) => oi === ni)) return s;
    const options = order.map((oi) => s.options[oi]);
    const scores: Record<string, number> = {};
    order.forEach((oi, ni) => {
      s.criteria.forEach((_, ci) => {
        const v = s.scores[`${oi}-${ci}`];
        if (v !== undefined) scores[`${ni}-${ci}`] = v;
      });
    });
    return { ...s, options, scores };
  });
  // 選択肢を重みなしの平均スコアが高い順に並べ替える（同点は元の順序を維持し、スコアも付け替える。重み付き合計順ソートとは別で、重みの偏りの影響を除いて比べ直す用）
  const sortOptionsByAvgScore = () => setState((s) => {
    if (s.criteria.length === 0) return s;
    const avgs = s.options.map((_, oi) => s.criteria.reduce((sum, _c, ci) => sum + (s.scores[`${oi}-${ci}`] ?? 0), 0) / s.criteria.length);
    const order = s.options.map((_, oi) => oi).sort((a, b) => avgs[b] - avgs[a] || a - b);
    if (order.every((oi, ni) => oi === ni)) return s;
    const options = order.map((oi) => s.options[oi]);
    const scores: Record<string, number> = {};
    order.forEach((oi, ni) => {
      s.criteria.forEach((_, ci) => {
        const v = s.scores[`${oi}-${ci}`];
        if (v !== undefined) scores[`${ni}-${ci}`] = v;
      });
    });
    return { ...s, options, scores };
  });
  // 選択肢を重みなしの平均スコアが低い順に並べ替える（同点は元の順序を維持し、スコアも付け替える。平均スコアが高い順ソートの逆向き版で、重み付き合計が低い順ソートとは別）
  const sortOptionsByAvgScoreAsc = () => setState((s) => {
    if (s.criteria.length === 0) return s;
    const avgs = s.options.map((_, oi) => s.criteria.reduce((sum, _c, ci) => sum + (s.scores[`${oi}-${ci}`] ?? 0), 0) / s.criteria.length);
    const order = s.options.map((_, oi) => oi).sort((a, b) => avgs[a] - avgs[b] || a - b);
    if (order.every((oi, ni) => oi === ni)) return s;
    const options = order.map((oi) => s.options[oi]);
    const scores: Record<string, number> = {};
    order.forEach((oi, ni) => {
      s.criteria.forEach((_, ci) => {
        const v = s.scores[`${oi}-${ci}`];
        if (v !== undefined) scores[`${ni}-${ci}`] = v;
      });
    });
    return { ...s, options, scores };
  });
  // 選択肢を名前順に並べ替える（スコアも選択肢に合わせて付け替える）
  const sortOptionsByName = () => setState((s) => {
    const order = s.options.map((_, oi) => oi).sort((a, b) => s.options[a].localeCompare(s.options[b], "ja") || a - b);
    if (order.every((oi, ni) => oi === ni)) return s;
    const options = order.map((oi) => s.options[oi]);
    const scores: Record<string, number> = {};
    order.forEach((oi, ni) => {
      s.criteria.forEach((_, ci) => {
        const v = s.scores[`${oi}-${ci}`];
        if (v !== undefined) scores[`${ni}-${ci}`] = v;
      });
    });
    return { ...s, options, scores };
  });
  // 評価基準を、その基準における全選択肢の平均スコアが高い順に並べ替える（同点は元の順序を維持し、スコアの列も付け替える。基準の名前順・重み順ソート、選択肢の平均スコア順ソートとは別で、評価が高くついた基準を左へ寄せて比べ直す用）
  const sortCriteriaByAvgScore = () => setState((s) => {
    if (s.options.length === 0) return s;
    const avgs = s.criteria.map((_, ci) => s.options.reduce((sum, _o, oi) => sum + (s.scores[`${oi}-${ci}`] ?? 0), 0) / s.options.length);
    const order = s.criteria.map((_, ci) => ci).sort((a, b) => avgs[b] - avgs[a] || a - b);
    if (order.every((ci, ni) => ci === ni)) return s;
    const criteria = order.map((ci) => s.criteria[ci]);
    const scores: Record<string, number> = {};
    order.forEach((ci, ni) => {
      s.options.forEach((_, oi) => {
        const v = s.scores[`${oi}-${ci}`];
        if (v !== undefined) scores[`${oi}-${ni}`] = v;
      });
    });
    return { ...s, criteria, scores };
  });
  // 評価基準を、その基準における全選択肢の平均スコアが低い順に並べ替える（同点は元の順序を維持し、スコアの列も付け替える。平均スコアが高い順ソートの逆向き版で、評価が低くついた基準を左へ寄せて弱点を見直す用）
  const sortCriteriaByAvgScoreAsc = () => setState((s) => {
    if (s.options.length === 0) return s;
    const avgs = s.criteria.map((_, ci) => s.options.reduce((sum, _o, oi) => sum + (s.scores[`${oi}-${ci}`] ?? 0), 0) / s.options.length);
    const order = s.criteria.map((_, ci) => ci).sort((a, b) => avgs[a] - avgs[b] || a - b);
    if (order.every((ci, ni) => ci === ni)) return s;
    const criteria = order.map((ci) => s.criteria[ci]);
    const scores: Record<string, number> = {};
    order.forEach((ci, ni) => {
      s.options.forEach((_, oi) => {
        const v = s.scores[`${oi}-${ci}`];
        if (v !== undefined) scores[`${oi}-${ni}`] = v;
      });
    });
    return { ...s, criteria, scores };
  });
  // 評価基準を名前順に並べ替える（スコアの列も基準に合わせて付け替える）
  const sortCriteriaByName = () => setState((s) => {
    const order = s.criteria.map((_, ci) => ci).sort((a, b) => s.criteria[a].name.localeCompare(s.criteria[b].name, "ja") || a - b);
    if (order.every((ci, ni) => ci === ni)) return s;
    const criteria = order.map((ci) => s.criteria[ci]);
    const scores: Record<string, number> = {};
    order.forEach((ci, ni) => {
      s.options.forEach((_, oi) => {
        const v = s.scores[`${oi}-${ci}`];
        if (v !== undefined) scores[`${oi}-${ni}`] = v;
      });
    });
    return { ...s, criteria, scores };
  });
  // 評価基準を重みの大きい順に並べ替える（同重みは元の順序を維持し、スコアの列も付け替える）
  const sortCriteriaByWeight = () => setState((s) => {
    const order = s.criteria.map((_, ci) => ci).sort((a, b) => s.criteria[b].weight - s.criteria[a].weight || a - b);
    if (order.every((ci, ni) => ci === ni)) return s;
    const criteria = order.map((ci) => s.criteria[ci]);
    const scores: Record<string, number> = {};
    order.forEach((ci, ni) => {
      s.options.forEach((_, oi) => {
        const v = s.scores[`${oi}-${ci}`];
        if (v !== undefined) scores[`${oi}-${ni}`] = v;
      });
    });
    return { ...s, criteria, scores };
  });
  // 評価基準を重みの小さい順に並べ替える（同重みは元の順序を維持し、スコアの列も付け替える。重み大きい順ソートの逆向き版）
  const sortCriteriaByWeightAsc = () => setState((s) => {
    const order = s.criteria.map((_, ci) => ci).sort((a, b) => s.criteria[a].weight - s.criteria[b].weight || a - b);
    if (order.every((ci, ni) => ci === ni)) return s;
    const criteria = order.map((ci) => s.criteria[ci]);
    const scores: Record<string, number> = {};
    order.forEach((ci, ni) => {
      s.options.forEach((_, oi) => {
        const v = s.scores[`${oi}-${ci}`];
        if (v !== undefined) scores[`${oi}-${ni}`] = v;
      });
    });
    return { ...s, criteria, scores };
  });
  // 選択肢を名前の逆順（降順）に並べ替える（同名は元の順序を維持し、スコアも付け替える。名前順ソート・並びの単純反転とは別）
  const sortOptionsByNameDesc = () => setState((s) => {
    const order = s.options.map((_, oi) => oi).sort((a, b) => s.options[b].localeCompare(s.options[a], "ja") || a - b);
    if (order.every((oi, ni) => oi === ni)) return s;
    const options = order.map((oi) => s.options[oi]);
    const scores: Record<string, number> = {};
    order.forEach((oi, ni) => {
      s.criteria.forEach((_, ci) => {
        const v = s.scores[`${oi}-${ci}`];
        if (v !== undefined) scores[`${ni}-${ci}`] = v;
      });
    });
    return { ...s, options, scores };
  });
  // 評価基準を名前の逆順（降順）に並べ替える（同名は元の順序を維持し、スコアの列も付け替える。基準の名前順ソート・並びの単純反転、選択肢の名前逆順ソートとは別）
  const sortCriteriaByNameDesc = () => setState((s) => {
    const order = s.criteria.map((_, ci) => ci).sort((a, b) => s.criteria[b].name.localeCompare(s.criteria[a].name, "ja") || a - b);
    if (order.every((ci, ni) => ci === ni)) return s;
    const criteria = order.map((ci) => s.criteria[ci]);
    const scores: Record<string, number> = {};
    order.forEach((ci, ni) => {
      s.options.forEach((_, oi) => {
        const v = s.scores[`${oi}-${ci}`];
        if (v !== undefined) scores[`${oi}-${ni}`] = v;
      });
    });
    return { ...s, criteria, scores };
  });
  // 1つの評価基準の全選択肢スコアだけをまとめて1つ上げ／下げする（0〜5で丸める。全マス一括±1・選択肢ごとの±1・列リセットとは別）
  const shiftCriterionScores = (ci: number, delta: -1 | 1) => setState((s) => {
    const scores: Record<string, number> = { ...s.scores };
    s.options.forEach((_, oi) => {
      scores[`${oi}-${ci}`] = Math.min(5, Math.max(0, (s.scores[`${oi}-${ci}`] ?? 0) + delta));
    });
    return { ...s, scores };
  });
  // 1つの評価基準の全選択肢スコアだけを、ツールバーで選んだ値で一括設定する（選択肢ごとの一括設定の列版で、列ごとの±1／リセット・全マス一括設定とは別）
  const fillCriterionScores = (ci: number) => setState((s) => {
    const scores: Record<string, number> = { ...s.scores };
    s.options.forEach((_, oi) => { scores[`${oi}-${ci}`] = fillScore; });
    return { ...s, scores };
  });
  const resetCriterionScores = (ci: number) => setState((s) => {
    const scores: Record<string, number> = {};
    Object.entries(s.scores).forEach(([k, v]) => {
      const [, c] = k.split("-").map(Number);
      if (c !== ci) scores[k] = v;
    });
    return { ...s, scores };
  });
  // 表を転置する：選択肢と評価基準を入れ替え、スコアも行列を転置して付け替える（並べ替え・名前／重み／スコアの部分入れ替えとは別の一括変換。評価基準の重みは選択肢側に持っていけないため、入れ替え後の基準の重みは3に戻る）
  const transposeMatrix = () => {
    if (state.options.length === 0 || state.criteria.length === 0) return;
    if (!window.confirm(t("選択肢と評価基準を入れ替えますか？"))) return;
    setState((s) => {
      const scores: Record<string, number> = {};
      s.options.forEach((_, oi) => s.criteria.forEach((_, ci) => {
        const v = s.scores[`${oi}-${ci}`];
        if (v !== undefined) scores[`${ci}-${oi}`] = v;
      }));
      return {
        options: s.criteria.map((c) => c.name),
        criteria: s.options.map((name) => ({ name, weight: 3 })),
        scores,
      };
    });
  };
  // 表全体（選択肢・評価基準・重み・スコア）をJSONで取り込む（CSVダウンロードは表計算用で、そのまま復元できるバックアップ手段はなかった。重みは1〜5、スコアは0〜5へ丸めて取り込む）
  const doDmImport = () => {
    try {
      const parsed = JSON.parse(dmImportText) as DMState;
      if (!parsed || !Array.isArray(parsed.options) || parsed.options.length === 0 || !parsed.options.every((o) => typeof o === "string")
        || !Array.isArray(parsed.criteria) || parsed.criteria.length === 0 || !parsed.criteria.every((c) => c && typeof c.name === "string" && typeof c.weight === "number")
        || !parsed.scores || typeof parsed.scores !== "object") throw new Error("bad");
      const scores: Record<string, number> = {};
      Object.entries(parsed.scores).forEach(([k, v]) => { if (typeof v === "number" && Number.isFinite(v)) scores[k] = Math.min(5, Math.max(0, Math.round(v))); });
      setDmBackup(state);
      setState({
        options: parsed.options,
        criteria: parsed.criteria.map((c) => ({ name: c.name, weight: Math.min(5, Math.max(1, Math.round(c.weight) || 1)) })),
        scores,
      });
      setDmImportText("");
      setDmImportMsg(t("取り込みました"));
    } catch {
      setDmImportMsg(t("取り込めませんでした。JSONの形式を確認してください。"));
    }
  };
  const removeOption = (oi: number) => setState((s) => {
    const scores: Record<string, number> = {};
    Object.entries(s.scores).forEach(([k, v]) => {
      const [o, c] = k.split("-").map(Number);
      if (o < oi) scores[k] = v;
      else if (o > oi) scores[`${o - 1}-${c}`] = v;
    });
    return { ...s, options: s.options.filter((_, i) => i !== oi), scores };
  });
  const removeCriterion = (ci: number) => setState((s) => {
    const scores: Record<string, number> = {};
    Object.entries(s.scores).forEach(([k, v]) => {
      const [o, c] = k.split("-").map(Number);
      if (c < ci) scores[k] = v;
      else if (c > ci) scores[`${o}-${c - 1}`] = v;
    });
    return { ...s, criteria: s.criteria.filter((_, i) => i !== ci), scores };
  });
  // 加重合計が最下位の選択肢を削除して候補を枝刈りする（同点の最下位が複数あるときは並びの最後のものを対象にし、確認ダイアログで名前を示す。行ごとの✕削除しかなく、順位を見ながら1件ずつ探して消すしかなかった。スコアの付け替えは removeOption が行う）
  const lowestOption = ranked.length > 0 ? ranked[ranked.length - 1] : null;
  const removeLowestOption = () => {
    if (!lowestOption || state.options.length < 2) return;
    if (!window.confirm(`${lowestOption.name}を削除しますか？`)) return;
    removeOption(lowestOption.oi);
  };
  // 全基準のスコアが未入力（未設定または0）の選択肢＝まだ評価を始めていない行だけをまとめて削除して表を整理する（最下位の選択肢の削除は「評価済みで順位が付いた行」が対象で、こちらは未評価の行の枝刈り。少なくとも1件は評価済みの選択肢が残る場合だけ有効にし、スコアは残す行に合わせて付け替える）
  const unscoredOptionIdx = state.criteria.length > 0
    ? state.options.map((_, oi) => oi).filter((oi) => state.criteria.every((_, ci) => (state.scores[`${oi}-${ci}`] ?? 0) === 0))
    : [];
  const removeUnscoredOptions = () => {
    if (unscoredOptionIdx.length === 0 || unscoredOptionIdx.length >= state.options.length) return;
    if (!window.confirm(t("未入力の選択肢をすべて削除しますか？"))) return;
    setState((s) => {
      const drop = new Set(unscoredOptionIdx);
      const keep = s.options.map((_, oi) => oi).filter((oi) => !drop.has(oi));
      const scores: Record<string, number> = {};
      keep.forEach((oldIx, ni) => {
        s.criteria.forEach((_, ci) => {
          const v = s.scores[`${oldIx}-${ci}`];
          if (v !== undefined) scores[`${ni}-${ci}`] = v;
        });
      });
      return { ...s, options: keep.map((oi) => s.options[oi]), scores };
    });
  };

  return (
    <div className={ROOT}>
      <Head icon="scale" title={t("意思決定マトリクス")} sub={t("選択肢を基準ごとの重み付きスコアで比べる")} acc="amber" />
      <p className="text-xs text-slate-400">{t("迷ったときの比較表です。選択肢と評価基準（重み1〜5）を用意し、各マスに1〜5のスコアを入れると、重み付き合計と順位が自動で計算されます。基準と選択肢は追加・削除でき、結果はコピーできます。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("1位")} v={ranked[0] ? ranked[0].name : "—"} acc="amber" />
        <Kpi k={t("最高スコア")} v={ranked[0] ? `${ranked[0].total} / ${maxPossible}` : "—"} acc="amber" />
        <Kpi k={t("重みの合計")} v={`${weightSum}`} acc="amber" />
      </div>

      {tiedTop.length > 1 && (
        <div className="rounded-2xl bg-amber-500/10 p-3 text-xs text-amber-200 ring-1 ring-amber-400/50">
          {t("1位")}（{ranked[0].total}）{t("同点")}：{tiedTop.map((r) => r.name).join("、")}
        </div>
      )}

      {(dupOptionNames.length > 0 || dupCriterionNames.length > 0) && (
        <div className="rounded-2xl bg-rose-500/10 p-3 text-xs text-rose-200 ring-1 ring-rose-400/50">
          {t("名前が重複しています")}
          {dupOptionNames.length > 0 && <div>{t("選択肢")}：{dupOptionNames.join("、")}</div>}
          {dupCriterionNames.length > 0 && <div>{t("基準")}：{dupCriterionNames.join("、")}</div>}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button className={BTN2} onClick={() => { setDmBackup(state); setState(DM_PRESET); }}>{t("プリセット例を読み込む")}</button>
        <button className={BTN2} onClick={() => { if (window.confirm(t("表を初期化しますか？"))) { setDmBackup(state); setState(DM_EMPTY); } }}>{t("表を初期化")}</button>
        {dmBackup && <button className={BTN2} onClick={restoreDmBackup}>{t("読み込み前に戻す")}</button>}
        <button className={BTN2} onClick={equalizeWeights} disabled={state.criteria.length === 0 || state.criteria.every((c) => c.weight === 3)}>{t("重みをすべて3にする")}</button>
        <button className={BTN2} onClick={invertWeights} disabled={state.criteria.length === 0 || state.criteria.every((c) => c.weight === 3)}>{t("重みを反転")}</button>
        <button className={BTN2} onClick={() => shiftAllWeights(1)} disabled={state.criteria.length === 0 || state.criteria.every((c) => c.weight >= 5)}>{t("重み")}＋1</button>
        <button className={BTN2} onClick={() => shiftAllWeights(-1)} disabled={state.criteria.length === 0 || state.criteria.every((c) => c.weight <= 1)}>{t("重み")}－1</button>
        <button className={BTN2} onClick={sortOptionsByScore} disabled={state.options.length < 2}>{t("選択肢をスコア順に並べ替え")}</button>
        <button className={BTN2} onClick={sortOptionsByScoreAsc} disabled={state.options.length < 2}>{t("選択肢をスコアが低い順に並べ替え")}</button>
        <button className={BTN2} onClick={sortOptionsByAvgScore} disabled={state.options.length < 2 || state.criteria.length === 0}>{t("選択肢を平均スコア順に並べ替え")}</button>
        <button className={BTN2} onClick={sortOptionsByAvgScoreAsc} disabled={state.options.length < 2 || state.criteria.length === 0}>{t("選択肢を平均スコアが低い順に並べ替え")}</button>
        <button className={BTN2} onClick={sortOptionsByName} disabled={state.options.length < 2}>{t("選択肢を名前順に並べ替え")}</button>
        <button className={BTN2} onClick={sortOptionsByNameDesc} disabled={state.options.length < 2}>{t("選択肢を名前の逆順に並べ替え")}</button>
        <button className={BTN2} onClick={reverseOptions} disabled={state.options.length < 2}>{t("選択肢を逆順に並べ替え")}</button>
        <button className={BTN2} onClick={sortCriteriaByWeight} disabled={state.criteria.length < 2 || state.criteria.every((c, i) => i === 0 || state.criteria[i - 1].weight >= c.weight)}>{t("評価基準を重み順に並べ替え")}</button>
        <button className={BTN2} onClick={sortCriteriaByWeightAsc} disabled={state.criteria.length < 2 || state.criteria.every((c, i) => i === 0 || state.criteria[i - 1].weight <= c.weight)}>{t("評価基準を重みが小さい順に並べ替え")}</button>
        <button className={BTN2} onClick={sortCriteriaByName} disabled={state.criteria.length < 2}>{t("評価基準を名前順に並べ替え")}</button>
        <button className={BTN2} onClick={sortCriteriaByNameDesc} disabled={state.criteria.length < 2}>{t("評価基準を名前の逆順に並べ替え")}</button>
        <button className={BTN2} onClick={sortCriteriaByAvgScore} disabled={state.criteria.length < 2 || state.options.length === 0}>{t("評価基準を平均スコア順に並べ替え")}</button>
        <button className={BTN2} onClick={sortCriteriaByAvgScoreAsc} disabled={state.criteria.length < 2 || state.options.length === 0}>{t("評価基準を平均スコアが低い順に並べ替え")}</button>
        <button className={BTN2} onClick={reverseCriteria} disabled={state.criteria.length < 2}>{t("評価基準を逆順に並べ替え")}</button>
        <button className={BTN2} onClick={transposeMatrix} disabled={state.options.length === 0 || state.criteria.length === 0}>{t("選択肢と基準を入れ替え")}</button>
        {lowestOption && <button className={BTN2} onClick={removeLowestOption} disabled={state.options.length < 2}>{t("最下位の選択肢を削除")}：{lowestOption.name}（{lowestOption.total}）</button>}
        <button className={BTN2} onClick={removeUnscoredOptions} disabled={unscoredOptionIdx.length === 0 || unscoredOptionIdx.length >= state.options.length}>{t("未入力の選択肢を削除")}（{unscoredOptionIdx.length}）</button>
        <button className={BTN2} onClick={resetAllScores} disabled={!Object.values(state.scores).some((v) => v !== 0)}>{t("すべてのスコアをリセット")}</button>
        <span className="inline-flex items-center gap-1">
          <select className="rounded bg-slate-900 px-1 py-1 font-mono text-slate-100 ring-1 ring-slate-600" value={fillScore} onChange={(e) => setFillScore(parseInt(e.target.value, 10) || 0)} aria-label={t("すべてのスコアを設定")}>
            {[1, 2, 3, 4, 5].map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
          <button className={BTN2} onClick={fillAllScores} disabled={state.options.length === 0 || state.criteria.length === 0}>{t("すべてのスコアを設定")}</button>
          <button className={BTN2} onClick={fillEmptyScores} disabled={state.options.length === 0 || state.criteria.length === 0 || state.options.every((_, oi) => state.criteria.every((_, ci) => (state.scores[`${oi}-${ci}`] ?? 0) !== 0))}>{t("未入力のマスだけ設定")}</button>
        </span>
        <button className={BTN2} onClick={() => shiftAllScores(1)} disabled={state.options.length === 0 || state.criteria.length === 0 || state.options.every((_, oi) => state.criteria.every((_, ci) => (state.scores[`${oi}-${ci}`] ?? 0) >= 5))}>{t("すべてのスコア")}＋1</button>
        <button className={BTN2} onClick={() => shiftAllScores(-1)} disabled={state.options.length === 0 || state.criteria.length === 0 || state.options.every((_, oi) => state.criteria.every((_, ci) => (state.scores[`${oi}-${ci}`] ?? 0) <= 0))}>{t("すべてのスコア")}－1</button>
        <button className={BTN2} onClick={invertAllScores} disabled={state.options.length === 0 || state.criteria.length === 0}>{t("すべてのスコアを反転")}</button>
        <CopyBtn text={resultText} label={t("結果をコピー")} />
        <CopyBtn text={matrixText} label={t("表をコピー")} />
        <CopyBtn text={JSON.stringify(state, null, 2)} label={t("JSONをコピー")} />
        {/* 表全体のJSONをファイルとして保存する。JSONコピーはあったが、ダウンロードはCSVだけで、JSON取り込み（doDmImport）でそのまま復元できるバックアップをファイルに残す手段はなかった */}
        <DownloadBtn text={JSON.stringify(state, null, 2)} filename="decision-matrix.json" label={t("JSONをダウンロード")} />
        <DownloadBtn text={matrixCsv} filename="decision-matrix.csv" label={t("CSVをダウンロード")} />
        {/* 表全体（タブ区切り）をTSVファイルとして保存する。タブ区切り版はコピーだけがあり、CSV・JSONのダウンロードはあったが、タブ区切りのままファイルに残して表計算へそのまま渡す手段はなかった */}
        <DownloadBtn text={matrixText} filename="decision-matrix.tsv" label={t("TSVをダウンロード")} />
        {/* 順位サマリ（結果テキスト）をファイルとして保存する。結果のコピーはあったが、ダウンロードは表のCSV・JSONだけで、結論だけをそのまま共有・保管できる形はなかった */}
        <DownloadBtn text={resultText} filename="decision-result.txt" label={t("結果をダウンロード")} />
      </div>

      {totalCells > 0 && (
        <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span>{t("入力状況")}：{filledCells}／{totalCells}（{progressPct}%）</span>
            <span className="ml-auto">{t("未入力")}：{totalCells - filledCells}</span>
          </div>
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-800 ring-1 ring-slate-700">
            <div className="h-full bg-amber-500" style={{ width: `${progressPct}%` }} />
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className={BTN2} onClick={jumpToFirstEmptyCell} disabled={filledCells >= totalCells}>{t("未入力のマスへ移動")}（{totalCells - filledCells}）</button>
            <button className={BTN2} onClick={jumpToNextEmptyCell} disabled={filledCells >= totalCells}>{t("次の未入力のマスへ移動")}（{totalCells - filledCells}）</button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <table className="w-full min-w-[520px] border-collapse text-sm">
          <thead>
            <tr>
              <th className="border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-left text-xs text-slate-400">{t("選択肢")} ＼ {t("基準")}</th>
              {state.criteria.map((c, ci) => (
                <th key={ci} className="border border-slate-700 bg-slate-800/80 px-2 py-1.5">
                  <input className={`${IN} h-8 w-full min-w-20 text-center`} value={c.name} onChange={(e) => renameCriterion(ci, e.target.value)} aria-label={t("基準名")} />
                  <div className="mt-1 flex items-center justify-center gap-1 text-xs text-slate-400">
                    {t("重み")}
                    <select className="rounded bg-slate-900 px-1 py-0.5 text-slate-100 ring-1 ring-slate-600" value={c.weight} onChange={(e) => setWeight(ci, parseInt(e.target.value, 10))} aria-label={t("重み")}>
                      {[1, 2, 3, 4, 5].map((w) => <option key={w} value={w}>{w}</option>)}
                    </select>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => moveCriterion(ci, -1)} disabled={ci === 0} aria-label={t("上へ移動")} title={t("上へ移動")}><LucideGlyph name="chevron-left" size={14} /></button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => moveCriterion(ci, 1)} disabled={ci === state.criteria.length - 1} aria-label={t("下へ移動")} title={t("下へ移動")}><LucideGlyph name="chevron-right" size={14} /></button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => moveCriterionToEdge(ci, "first")} disabled={ci === 0} aria-label={t("先頭へ移動")} title={t("先頭へ移動")}>←←</button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => moveCriterionToEdge(ci, "last")} disabled={ci === state.criteria.length - 1} aria-label={t("末尾へ移動")} title={t("末尾へ移動")}>→→</button>
                    <button className="text-slate-400" onClick={() => duplicateCriterion(ci)} aria-label={`${c.name}をコピー`} title={`${c.name}をコピー`}><LucideGlyph name="copy" size={13} /></button>
                    {/* この基準1列だけ（基準名・重み＋全選択肢のスコア）をタブ区切りでコピーする。1行だけのコピーはあったが、1列だけを取り出して表計算やメモへ貼る手段はなかった */}
                    <MiniCopyBtn text={[`${c.name}（${t("重み")} ${c.weight}）`, ...state.options.map((opt, oi) => `${opt}\t${state.scores[`${oi}-${ci}`] ?? 0}`)].join("\n")} label={`${c.name}の列をコピー`} />
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => resetCriterionScores(ci)} disabled={!state.options.some((_, oi) => (state.scores[`${oi}-${ci}`] ?? 0) !== 0)} aria-label={`${c.name}のスコアをリセット`} title={`${c.name}のスコアをリセット`}><LucideGlyph name="rotate-ccw" size={14} /></button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => shiftCriterionScores(ci, 1)} disabled={state.options.length === 0 || state.options.every((_, oi) => (state.scores[`${oi}-${ci}`] ?? 0) >= 5)} aria-label={`${c.name}のスコア＋1`} title={`${c.name}のスコア＋1`}>＋1</button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => shiftCriterionScores(ci, -1)} disabled={state.options.length === 0 || state.options.every((_, oi) => (state.scores[`${oi}-${ci}`] ?? 0) <= 0)} aria-label={`${c.name}のスコア－1`} title={`${c.name}のスコア－1`}>－1</button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => fillCriterionScores(ci)} disabled={state.options.length === 0 || state.options.every((_, oi) => (state.scores[`${oi}-${ci}`] ?? 0) === fillScore)} aria-label={`${c.name}のスコアを${fillScore}に設定`} title={`${c.name}のスコアを${fillScore}に設定`}>＝{fillScore}</button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => fillEmptyCriterionScores(ci)} disabled={state.options.length === 0 || state.options.every((_, oi) => (state.scores[`${oi}-${ci}`] ?? 0) !== 0)} aria-label={`${c.name}の未入力のマスだけ${fillScore}に設定`} title={`${c.name}の未入力のマスだけ${fillScore}に設定`}>{t("未入力")}＝{fillScore}</button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => invertCriterionScores(ci)} disabled={state.options.length === 0} aria-label={`${c.name}のスコアを反転`} title={`${c.name}のスコアを反転`}>{t("反転")}</button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => swapCriterionScoresWithNext(ci)} disabled={ci >= state.criteria.length - 1 || state.options.length === 0} aria-label={`${c.name}のスコアを次の基準と入れ替え`} title={`${c.name}のスコアを次の基準と入れ替え`}><LucideGlyph name="arrow-right-left" size={14} /></button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => swapCriterionNamesWithNext(ci)} disabled={ci >= state.criteria.length - 1} aria-label={`${c.name}の名前を次の基準と入れ替え`} title={`${c.name}の名前を次の基準と入れ替え`}>{t("名前")}⇄</button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => swapCriterionWeightsWithNext(ci)} disabled={ci >= state.criteria.length - 1 || c.weight === state.criteria[ci + 1]?.weight} aria-label={`${c.name}の重みを次の基準と入れ替え`} title={`${c.name}の重みを次の基準と入れ替え`}>{t("重み")}⇄</button>
                    <button className={c.off ? "text-amber-300" : "text-slate-400"} onClick={() => toggleCriterionOff(ci)} aria-label={c.off ? `${c.name}を計算に含める` : `${c.name}を計算から外す`} title={c.off ? `${c.name}を計算に含める` : `${c.name}を計算から外す`}>{c.off ? t("計算に含める") : t("計算から外す")}</button>
                    {state.criteria.length > 1 && <button className="text-rose-400" onClick={() => removeCriterion(ci)} aria-label={`${c.name}を削除`}><LucideGlyph name="x" size={13} /></button>}
                  </div>
                  {c.off && <div className="mt-0.5 text-[10px] font-normal text-amber-300">{t("計算から外しています")}</div>}
                  {/* その基準における全選択肢の平均スコア。平均スコア順の並べ替えはあったが、値そのものはヘッダーで見えなかった */}
                  <div className="mt-0.5 text-[10px] font-normal text-slate-400">
                    {t("平均スコア")}：{state.options.length > 0 ? (state.options.reduce((s, _o, oi) => s + (state.scores[`${oi}-${ci}`] ?? 0), 0) / state.options.length).toFixed(1) : "—"}
                  </div>
                  {/* その基準の重みが重み合計に占める割合（％）。重みの合計はKPIで見えたが、基準ごとの効き具合は数値（1〜5）だけでは比べにくかった */}
                  <div className="mt-0.5 text-[10px] font-normal text-slate-400">
                    {t("重み")}：{weightSum > 0 ? Math.round((c.weight / weightSum) * 100) : 0}%
                  </div>
                  {/* その基準における未入力マス数。選択肢ごとの未入力マス数表示（行版）はあったが、基準ごとに空きが残っているかはヘッダーで見えなかった（列版） */}
                  {(() => {
                    const emptyCount = state.options.filter((_, oi) => (state.scores[`${oi}-${ci}`] ?? 0) === 0).length;
                    return emptyCount > 0 ? <div className="mt-0.5 text-[10px] font-normal text-amber-300">{t("未入力")}：{emptyCount}</div> : null;
                  })()}
                  {/* その基準で最も低いスコアを付けた選択肢（同点は先の選択肢）。列ごとの最高マスのハイライトと平均スコアはあったが、その基準で一番弱い選択肢はヘッダーで見えなかった（選択肢ごとの最低スコア表示の列版） */}
                  {/* その基準で最も高いスコアを付けた選択肢（同点は先の選択肢）。列ごとの最高マスのハイライトと最低スコアの選択肢表示はあったが、その基準で一番強い選択肢の名前はヘッダーで見えなかった（最低スコア表示の対） */}
                  {(() => {
                    let bestOi = -1;
                    let bestVal = 0;
                    state.options.forEach((_, oi) => { const v = state.scores[`${oi}-${ci}`] ?? 0; if (v > bestVal) { bestVal = v; bestOi = oi; } });
                    return bestOi >= 0 && state.options.length > 1 ? <div className="mt-0.5 text-[10px] font-normal text-emerald-300">{t("最高スコア")}：{state.options[bestOi]}（{bestVal}）</div> : null;
                  })()}
                  {(() => {
                    let worstOi = -1;
                    let worstVal = Infinity;
                    state.options.forEach((_, oi) => { const v = state.scores[`${oi}-${ci}`] ?? 0; if (v < worstVal) { worstVal = v; worstOi = oi; } });
                    return worstOi >= 0 && state.options.length > 1 && state.options.some((_, oi) => (state.scores[`${oi}-${ci}`] ?? 0) > 0) ? <div className="mt-0.5 text-[10px] font-normal text-rose-300">{t("最低スコア")}：{state.options[worstOi]}（{worstVal}）</div> : null;
                  })()}
                </th>
              ))}
              <th className="border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-xs text-slate-400">{t("加重合計")}</th>
              <th className="border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-xs text-slate-400">{t("順位")}</th>
            </tr>
          </thead>
          <tbody>
            {state.options.map((opt, oi) => (
              <tr key={oi} className={rankOf(oi) === 1 ? "bg-amber-500/10" : ""}>
                <td className="border border-slate-700 px-2 py-1.5">
                  <div className="flex items-center gap-1">
                    <input className={`${IN} h-8 min-w-24 flex-1`} value={opt} onChange={(e) => renameOption(oi, e.target.value)} aria-label={t("選択肢名")} />
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => moveOption(oi, -1)} disabled={oi === 0} aria-label={t("上へ移動")} title={t("上へ移動")}><LucideGlyph name="chevron-up" size={14} /></button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => moveOption(oi, 1)} disabled={oi === state.options.length - 1} aria-label={t("下へ移動")} title={t("下へ移動")}><LucideGlyph name="chevron-down" size={14} /></button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => moveOptionToEdge(oi, "first")} disabled={oi === 0} aria-label={t("先頭へ移動")} title={t("先頭へ移動")}>↑↑</button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => moveOptionToEdge(oi, "last")} disabled={oi === state.options.length - 1} aria-label={t("末尾へ移動")} title={t("末尾へ移動")}>↓↓</button>
                    <button className="text-slate-400" onClick={() => duplicateOption(oi)} aria-label={`${opt}をコピー`} title={`${opt}をコピー`}><LucideGlyph name="copy" size={13} /></button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => resetOptionScores(oi)} disabled={!state.criteria.some((_, ci) => (state.scores[`${oi}-${ci}`] ?? 0) !== 0)} aria-label={`${opt}のスコアをリセット`} title={`${opt}のスコアをリセット`}><LucideGlyph name="rotate-ccw" size={14} /></button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => shiftOptionScores(oi, 1)} disabled={state.criteria.length === 0 || state.criteria.every((_, ci) => (state.scores[`${oi}-${ci}`] ?? 0) >= 5)} aria-label={`${opt}のスコア＋1`} title={`${opt}のスコア＋1`}>＋1</button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => shiftOptionScores(oi, -1)} disabled={state.criteria.length === 0 || state.criteria.every((_, ci) => (state.scores[`${oi}-${ci}`] ?? 0) <= 0)} aria-label={`${opt}のスコア－1`} title={`${opt}のスコア－1`}>－1</button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => fillOptionScores(oi)} disabled={state.criteria.length === 0 || state.criteria.every((_, ci) => (state.scores[`${oi}-${ci}`] ?? 0) === fillScore)} aria-label={`${opt}のスコアを${fillScore}に設定`} title={`${opt}のスコアを${fillScore}に設定`}>＝{fillScore}</button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => fillEmptyOptionScores(oi)} disabled={state.criteria.length === 0 || state.criteria.every((_, ci) => (state.scores[`${oi}-${ci}`] ?? 0) !== 0)} aria-label={`${opt}の未入力のマスだけ${fillScore}に設定`} title={`${opt}の未入力のマスだけ${fillScore}に設定`}>{t("未入力")}＝{fillScore}</button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => invertOptionScores(oi)} disabled={state.criteria.length === 0} aria-label={`${opt}のスコアを反転`} title={`${opt}のスコアを反転`}>{t("反転")}</button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => swapOptionScoresWithNext(oi)} disabled={oi >= state.options.length - 1 || state.criteria.length === 0} aria-label={`${opt}のスコアを次の選択肢と入れ替え`} title={`${opt}のスコアを次の選択肢と入れ替え`}><LucideGlyph name="arrow-right-left" size={14} /></button>
                    <button className="text-slate-400 disabled:opacity-30" onClick={() => swapOptionNamesWithNext(oi)} disabled={oi >= state.options.length - 1} aria-label={`${opt}の名前を次の選択肢と入れ替え`} title={`${opt}の名前を次の選択肢と入れ替え`}>{t("名前")}⇄</button>
                    {state.options.length > 1 && <button className="text-rose-400" onClick={() => removeOption(oi)} aria-label={`${opt}を削除`}><LucideGlyph name="x" size={13} /></button>}
                  </div>
                </td>
                {state.criteria.map((_, ci) => {
                  // その基準（列）の中で一番高いスコアのマスを目立たせる。行単位の1位ハイライトだけでは、どの基準で勝っているかが見えなかった
                  const cellVal = state.scores[`${oi}-${ci}`] ?? 0;
                  const colMax = Math.max(0, ...state.options.map((_, o2) => state.scores[`${o2}-${ci}`] ?? 0));
                  const isColTop = cellVal > 0 && cellVal === colMax;
                  return (
                  <td key={ci} className={`border border-slate-700 px-1 py-1.5 text-center ${isColTop ? "bg-emerald-500/15" : ""}`}>
                    <select
                      id={`dm-cell-${oi}-${ci}`}
                      className="rounded bg-slate-900 px-1 py-1 font-mono text-slate-100 ring-1 ring-slate-600"
                      value={cellVal}
                      onChange={(e) => setScore(oi, ci, parseInt(e.target.value, 10) || 0)}
                      aria-label={`${opt} / ${state.criteria[ci].name}`}
                    >
                      {[0, 1, 2, 3, 4, 5].map((v) => <option key={v} value={v}>{v === 0 ? "–" : v}</option>)}
                    </select>
                    {isColTop && <div className="mt-0.5 text-[10px] font-semibold text-emerald-300"><LucideGlyph name="star" size={12} color="#f59e0b" /> {t("最高スコア")}</div>}
                  </td>
                  );
                })}
                <td className="border border-slate-700 px-2 py-1.5 text-center font-mono font-bold">{totals[oi]}<div className="text-[10px] font-normal text-slate-400">{maxPossible > 0 ? `${Math.round((totals[oi] / maxPossible) * 100)}%` : ""}</div>{/* 選択肢ごとの重みなし平均スコア。基準ごとの平均はヘッダーに出ていたが、選択肢ごとの平均は並べ替えの基準にしか使われず値が見えなかった */}
                  <div className="text-[10px] font-normal text-slate-400">{t("平均スコア")}：{state.criteria.length > 0 ? (state.criteria.reduce((s, _c, ci) => s + (state.scores[`${oi}-${ci}`] ?? 0), 0) / state.criteria.length).toFixed(1) : "—"}</div>
                  {/* その選択肢の未入力マス数。全体の入力進捗はあったが、どの選択肢に空きが残っているかは行ごとに探すしかなかった */}
                  {(() => {
                    const emptyCount = state.criteria.filter((_, ci) => (state.scores[`${oi}-${ci}`] ?? 0) === 0).length;
                    return emptyCount > 0 ? <div className="text-[10px] font-normal text-amber-300">{t("未入力")}：{emptyCount}</div> : null;
                  })()}
                  {/* その選択肢が最も高いスコアを付けた基準（同点は先の基準）。列ごとの最高マスのハイライトはあったが、行単位で「どの基準が強みか」は合計セルで見えなかった */}
                  {(() => {
                    let bestCi = -1;
                    let bestVal = 0;
                    state.criteria.forEach((_, ci) => { const v = state.scores[`${oi}-${ci}`] ?? 0; if (v > bestVal) { bestVal = v; bestCi = ci; } });
                    return bestCi >= 0 ? <div className="text-[10px] font-normal text-emerald-300">{t("最高スコア")}：{state.criteria[bestCi].name}（{bestVal}）</div> : null;
                  })()}
                  {/* その選択肢が最も低いスコアを付けた基準（同点は先の基準）。最高スコアの基準表示はあったが、弱みである最低の基準は合計セルで見えず、改善・再検討の手がかりがなかった */}
                  {(() => {
                    let worstCi = -1;
                    let worstVal = Infinity;
                    state.criteria.forEach((_, ci) => { const v = state.scores[`${oi}-${ci}`] ?? 0; if (v < worstVal) { worstVal = v; worstCi = ci; } });
                    return worstCi >= 0 && state.criteria.length > 1 && state.criteria.some((_, ci) => (state.scores[`${oi}-${ci}`] ?? 0) > 0) ? <div className="text-[10px] font-normal text-rose-300">{t("最低スコア")}：{state.criteria[worstCi].name}（{worstVal}）</div> : null;
                  })()}
                  {/* この選択肢1行だけ（名前・各基準スコア・加重合計・順位）をタブ区切りでコピーする。表全体のコピーと順位サマリのコピーはあったが、1つの選択肢の内訳だけを表計算やメモへ貼る手段はなかった */}
                  <div className="mt-1"><CopyBtn text={[opt, ...state.criteria.map((_, ci) => state.scores[`${oi}-${ci}`] ?? 0), totals[oi], `${rankOf(oi)}${t("位")}`].join("\t")} label={t("行をコピー")} /></div>
                </td>
                <td className="border border-slate-700 px-2 py-1.5 text-center">{rankOf(oi)}{t("位")}{rankOf(oi) === 1 ? " 🏆" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 flex flex-col gap-2">
          {ranked.map((r) => (
            <div key={r.oi} className="flex items-center gap-2 text-sm">
              <span className="w-6 shrink-0 font-mono text-slate-400">{rankOf(r.oi)}{t("位")}</span>
              <span className="w-32 shrink-0 truncate">{r.name}</span>
              <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-800 ring-1 ring-slate-700">
                <div className="h-full bg-amber-500" style={{ width: `${Math.round((r.total / maxTotal) * 100)}%` }} />
              </div>
              <span className="w-14 shrink-0 text-right font-mono">{r.total}</span>
              {/* 満点（重み合計×5）に対する達成率。バーは最高スコア比で伸びるため、満点に対してどれだけ届いているかは別に示す */}
              <span className="w-12 shrink-0 text-right font-mono text-xs text-slate-400">{maxPossible > 0 ? `${Math.round((r.total / maxPossible) * 100)}%` : ""}</span>
              <span className="w-10 shrink-0 text-right font-mono text-xs text-slate-400">{rankOf(r.oi) === 1 || !ranked[0] ? "" : `-${ranked[0].total - r.total}`}</span>
            </div>
          ))}
        </div>
        {/* 1位の選択肢の加重合計がどの基準から来ているかの内訳（スコア×重みの寄与度順）。合計と順位は出ていたが、勝因＝どの基準で稼いでいるかは基準ごとのスコアと重みを自分で掛け合わせるしかなかった */}
        {ranked.length > 0 && totals[ranked[0].oi] > 0 && (
          <div className="mt-3 border-t border-slate-700 pt-2">
            <div className="text-xs text-slate-400">{t("1位")}：{ranked[0].name}（{t("加重合計")} {totals[ranked[0].oi]}）</div>
            <div className="mt-1 flex flex-col gap-1">
              {state.criteria
                .map((c, ci) => ({ c, ci, contrib: c.off ? 0 : (state.scores[`${ranked[0].oi}-${ci}`] ?? 0) * c.weight }))
                .sort((a, b) => b.contrib - a.contrib)
                .map(({ c, ci, contrib }) => (
                  <div key={ci} className="flex items-center gap-2 text-xs">
                    <span className="w-28 shrink-0 truncate">{c.name}{c.off ? `（${t("計算から外しています")}）` : ""}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800 ring-1 ring-slate-700">
                      <div className="h-full bg-amber-500" style={{ width: `${Math.round((contrib / totals[ranked[0].oi]) * 100)}%` }} />
                    </div>
                    <span className="w-16 shrink-0 text-right font-mono">{contrib}（{Math.round((contrib / totals[ranked[0].oi]) * 100)}%）</span>
                  </div>
                ))}
            </div>
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
          <div className={SECT}>{t("選択肢を追加")}</div>
          <div className="mt-2 flex gap-2">
            <input className={`${IN} min-w-0 flex-1`} value={newOption} onChange={(e) => setNewOption(e.target.value)} placeholder={t("選択肢の名前")} onKeyDown={(e) => e.key === "Enter" && addOption()} />
            <button className={BTN} onClick={addOption}>{t("追加")}</button>
            <button className={BTN2} onClick={addOptionFirst}>{t("先頭に追加")}</button>
          </div>
        </div>
        <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
          <div className={SECT}>{t("評価基準を追加")}</div>
          <div className="mt-2 flex gap-2">
            <input className={`${IN} min-w-0 flex-1`} value={newCriterion} onChange={(e) => setNewCriterion(e.target.value)} placeholder={t("基準の名前（例：価格）")} onKeyDown={(e) => e.key === "Enter" && addCriterion()} />
            <button className={BTN} onClick={addCriterion}>{t("追加")}</button>
            <button className={BTN2} onClick={addCriterionFirst}>{t("先頭に追加")}</button>
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("表の書き出し・取り込み")}</div>
        <textarea className={`${IN} mt-2 h-24 w-full font-mono`} value={dmImportText} onChange={(e) => setDmImportText(e.target.value)} placeholder={t("表のJSONを貼り付け")} aria-label={t("表のJSONを貼り付け")} />
        <div className="mt-2 flex items-center gap-2">
          <button className={BTN} onClick={doDmImport} disabled={!dmImportText.trim()}>{t("取り込む")}</button>
          {dmImportMsg && <span className="text-xs text-emerald-300">{dmImportMsg}</span>}
        </div>
      </div>
    </div>
  );
}

/* ---------------- 家事ローテーション ---------------- */
export interface CRTask { id: number; name: string; freqDays: number; assignee: string; lastDone: string }
export interface CRHistory { id: number; taskName: string; member: string; date: string; taskId?: number; prevLastDone?: string; prevAssignee?: string }
export function CleanrotaApp() {
  const [members, setMembers] = useLocal<string[]>("webos.cleanrota.members.v1", []);
  const [tasks, setTasks] = useLocal<CRTask[]>("webos.cleanrota.tasks.v1", []);
  const [history, setHistory] = useLocal<CRHistory[]>("webos.cleanrota.history.v1", []);
  const [newMember, setNewMember] = useState("");
  const [form, setForm] = useState({ name: "", freqDays: "7", assignee: "", lastDone: todayStr() });
  const [editId, setEditId] = useState<number | null>(null);
  const [crFilter, setCrFilter] = useState<"all" | "due" | "overdue" | "today" | "upcoming">("all");
  const [crMember, setCrMember] = useState<string>("all");
  const [crSort, setCrSort] = useState<"due" | "name" | "freq" | "assignee">("due");
  const [crQuery, setCrQuery] = useState("");
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [histMember, setHistMember] = useState<string>("all");
  const [histQuery, setHistQuery] = useState("");
  const [histDate, setHistDate] = useState("");
  const [histSort, setHistSort] = useState<"desc" | "asc">("desc");
  const [renameFrom, setRenameFrom] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");

  const today = todayStr();
  const enriched = tasks.map((task) => {
    const next = addDays(task.lastDone, Math.max(1, task.freqDays || 1));
    const remain = diffDays(today, next);
    return { task, next, remain };
  }).sort((a, b) => a.remain - b.remain);
  const overdueCount = enriched.filter((e) => e.remain < 0).length;
  const dueTodayCount = enriched.filter((e) => e.remain === 0).length;
  const effectiveMember = crMember === "all" || members.includes(crMember) ? crMember : "all";
  const crQueryNorm = crQuery.trim().toLowerCase();
  const shown = enriched.filter((e) =>
    (crFilter === "all" ? true : crFilter === "due" ? e.remain <= 0 : crFilter === "overdue" ? e.remain < 0 : crFilter === "today" ? e.remain === 0 : e.remain > 0)
    && (effectiveMember === "all" || e.task.assignee === effectiveMember)
    && (!crQueryNorm || e.task.name.toLowerCase().includes(crQueryNorm)))
    .sort((a, b) => crSort === "name"
      ? a.task.name.localeCompare(b.task.name, "ja") || a.remain - b.remain
      : crSort === "freq"
        ? (a.task.freqDays - b.task.freqDays) || a.remain - b.remain
        : crSort === "assignee"
          // 担当順：メンバー管理の並び順（未登録の担当は最後）→同担当内は期限が近い順
          ? ((members.indexOf(a.task.assignee) < 0 ? members.length : members.indexOf(a.task.assignee))
            - (members.indexOf(b.task.assignee) < 0 ? members.length : members.indexOf(b.task.assignee)))
            || a.remain - b.remain || a.task.name.localeCompare(b.task.name, "ja")
          : a.remain - b.remain);

  // 絞り込み（状態・担当・名前検索）と並び順をまとめて初期状態へ戻す（各条件を1つずつ戻す手間を省く）
  const resetCrFilters = () => { setCrFilter("all"); setCrMember("all"); setCrQuery(""); setCrSort("due"); };
  const moveMember = (ix: number, dir: -1 | 1) => setMembers((p) => {
    const j = ix + dir;
    if (j < 0 || j >= p.length) return p;
    const next = [...p];
    [next[ix], next[j]] = [next[j], next[ix]];
    return next;
  });
  // メンバーを先頭／末尾へ一括移動する（完了時の担当交代の巡回順も変わる。1人ずつの入れ替えとは別）
  const moveMemberToEdge = (ix: number, edge: "first" | "last") => setMembers((p) => {
    if (p.length < 2) return p;
    if (edge === "first" && ix === 0) return p;
    if (edge === "last" && ix === p.length - 1) return p;
    const next = [...p];
    const [item] = next.splice(ix, 1);
    if (edge === "first") next.unshift(item); else next.push(item);
    return next;
  });
  // メンバーの並び全体を逆順にする（完了時の担当交代の巡回順そのものが逆になる。1人ずつの入れ替えとは別の一括操作）
  const reverseMembers = () => setMembers((p) => [...p].reverse());
  // メンバーを名前順に並べ替える（完了時の担当交代の巡回順もこの順になる。1人ずつの入れ替え・逆順とは別の一括操作）
  const sortMembersByName = () => setMembers((p) => [...p].sort((a, b) => a.localeCompare(b, "ja")));
  // メンバーを担当している家事の数が多い順に並べ替える（同数は名前順。完了時の担当交代の巡回順もこの順になる。名前順・逆順とは別の一括操作）
  const sortMembersByTaskCount = () => setMembers((p) => [...p].sort((a, b) =>
    tasks.filter((x) => x.assignee === b).length - tasks.filter((x) => x.assignee === a).length
    || a.localeCompare(b, "ja")));
  // メンバーを担当している家事の数が少ない順に並べ替える（同数は名前順。担当家事が多い順とは逆向きで、担当が少ない人を先に回して負担を均す用。完了時の担当交代の巡回順もこの順になる）
  const sortMembersByTaskCountAsc = () => setMembers((p) => [...p].sort((a, b) =>
    tasks.filter((x) => x.assignee === a).length - tasks.filter((x) => x.assignee === b).length
    || a.localeCompare(b, "ja")));
  // メンバーを実施履歴に残っている実施回数が多い順に並べ替える（同数は名前順。担当家事数順は「今の担当数」で、こちらは「実際にやった回数」で並べる点が別。完了時の担当交代の巡回順もこの順になる）
  const sortMembersByHistoryCount = () => setMembers((p) => [...p].sort((a, b) =>
    history.filter((h) => h.member === b).length - history.filter((h) => h.member === a).length
    || a.localeCompare(b, "ja")));
  // メンバーを実施履歴に残っている実施回数が少ない順に並べ替える（同数は名前順。実施回数が多い順とは逆向きで、あまりやっていない人を先に回して負担を均す用。完了時の担当交代の巡回順もこの順になる）
  const sortMembersByHistoryCountAsc = () => setMembers((p) => [...p].sort((a, b) =>
    history.filter((h) => h.member === a).length - history.filter((h) => h.member === b).length
    || a.localeCompare(b, "ja")));
  // メンバーを並べ替える系の操作のあとで使う並び替えではない「改名」。メンバー名を変えると、担当中の家事・実施履歴・絞り込み・編集中フォームの担当も追随して付け替える（従来は追加／削除／並べ替えしかなく、改名は削除して追加し直すしかなかった）
  const renameMember = () => {
    if (!renameFrom) return;
    const v = renameText.trim();
    if (!v || (v !== renameFrom && members.includes(v))) return;
    const from = renameFrom;
    setMembers((p) => p.map((x) => (x === from ? v : x)));
    setTasks((p) => p.map((x) => (x.assignee === from ? { ...x, assignee: v } : x)));
    setHistory((p) => p.map((h) => (h.member === from ? { ...h, member: v } : h)));
    if (crMember === from) setCrMember(v);
    if (histMember === from) setHistMember(v);
    setForm((f) => (f.assignee === from ? { ...f, assignee: v } : f));
    setRenameFrom(null);
    setRenameText("");
  };
  // メンバーを削除するとき、その人が担当中の家事を並び順で次のメンバー（末尾の人は先頭の人）へ引き継ぐ（従来は担当が消えたメンバーのまま残り、担当不在の家事になっていた。実施履歴は記録なので書き換えない）
  const removeMember = (m: string, ix: number) => {
    if (!window.confirm(t("このメンバーを削除しますか？"))) return;
    const rest = members.filter((x) => x !== m);
    const successor = rest.length === 0 ? "" : (members[ix + 1] ?? rest[0]);
    setMembers(rest);
    setTasks((p) => p.map((x) => (x.assignee === m ? { ...x, assignee: successor } : x)));
    if (crMember === m) setCrMember("all");
    if (histMember === m) setHistMember("all");
    setForm((f) => (f.assignee === m ? { ...f, assignee: successor } : f));
    if (renameFrom === m) { setRenameFrom(null); setRenameText(""); }
  };
  const nextAssignee = (current: string) => {
    if (members.length === 0) return current;
    const ix = members.indexOf(current);
    return members[(ix + 1) % members.length];
  };
  // 完了にせず担当だけを次のメンバーへ交代する（担当が都合でできないとき用。実施日・履歴は変えない）
  const rotateAssignee = (task: CRTask) => {
    if (members.length < 2) return;
    setTasks((p) => p.map((x) => (x.id === task.id ? { ...x, assignee: nextAssignee(x.assignee) } : x)));
  };
  // 完了にせず担当だけを前のメンバーへ戻す（「担当を交代」を押しすぎたときの取り戻し用。実施日・履歴は変えない。次のメンバーへの交代とは逆向き）
  const rotateAssigneePrev = (task: CRTask) => {
    if (members.length < 2) return;
    setTasks((p) => p.map((x) => {
      if (x.id !== task.id) return x;
      const ix = members.indexOf(x.assignee);
      const prev = ix < 0 ? members[members.length - 1] : members[(ix - 1 + members.length) % members.length];
      return { ...x, assignee: prev };
    }));
  };
  // 完了にせず次回予定だけを1日後ろへずらす（最終実施日を+1日にすると次回予定も+1日になる。履歴は変えない）
  const postponeTask = (task: CRTask) => {
    setTasks((p) => p.map((x) => (x.id === task.id ? { ...x, lastDone: addDays(x.lastDone, 1) } : x)));
  };
  // 完了にせず次回予定だけを1日早める（最終実施日を-1日にすると次回予定も-1日になる。「1日延ばす」の逆操作。履歴は変えない）
  const bringForwardTask = (task: CRTask) => {
    setTasks((p) => p.map((x) => (x.id === task.id ? { ...x, lastDone: addDays(x.lastDone, -1) } : x)));
  };
  // 完了にせず次回予定を今日に合わせる（最終実施日を「今日−頻度」にすると次回予定が今日になる。±1日ずつずらす操作では届かない先の日程を一発で今日へ寄せる用。担当・履歴は変えない）
  const setNextToToday = (task: CRTask) => {
    setTasks((p) => p.map((x) => (x.id === task.id ? { ...x, lastDone: addDays(today, -Math.max(1, x.freqDays || 1)) } : x)));
  };
  // 完了にせず次回予定だけを1周期分（頻度の日数）後ろへずらす＝今の周期を丸ごとスキップする（最終実施日を+頻度にすると次回予定も1周期後になる。1日だけ延ばす操作とは別で、担当・履歴は変えない）
  const skipCycleTask = (task: CRTask) => {
    setTasks((p) => p.map((x) => (x.id === task.id ? { ...x, lastDone: addDays(x.lastDone, Math.max(1, x.freqDays || 1)) } : x)));
  };
  // 編集フォームを開かずに家事カード上で頻度（何日ごと）を1日単位で調整する（次回予定も新しい頻度で計算し直される。従来は頻度変更のたびに編集フォームを開く必要があった）
  const adjustFreq = (task: CRTask, delta: -1 | 1) => {
    setTasks((p) => p.map((x) => (x.id === task.id ? { ...x, freqDays: Math.max(1, (x.freqDays || 1) + delta) } : x)));
  };
  const completeTask = (task: CRTask) => {
    setTasks((p) => p.map((x) => (x.id === task.id ? { ...x, lastDone: today, assignee: nextAssignee(x.assignee) } : x)));
    setHistory((p) => [{ id: Date.now(), taskName: task.name, member: task.assignee, date: today, taskId: task.id, prevLastDone: task.lastDone, prevAssignee: task.assignee }, ...p].slice(0, 100));
  };
  // 昨日やった家事を後から記録する（完了は今日付けしかできなかった。実施日・履歴の日付は昨日になり、次回予定も昨日起点で計算され、担当は通常の完了と同じく次のメンバーへ交代する。完了取り消し用の完了前の値も履歴に保持する）
  const completeTaskYesterday = (task: CRTask) => {
    const yesterday = addDays(today, -1);
    setTasks((p) => p.map((x) => (x.id === task.id ? { ...x, lastDone: yesterday, assignee: nextAssignee(x.assignee) } : x)));
    setHistory((p) => [{ id: Date.now(), taskName: task.name, member: task.assignee, date: yesterday, taskId: task.id, prevLastDone: task.lastDone, prevAssignee: task.assignee }, ...p].slice(0, 100));
  };
  // 担当を交代せずに完了する（実施日は今日になり履歴にも残るが、次回も同じ担当のまま。担当固定の家事や、交代させたくないとき用。通常の「完了」は担当が次のメンバーへ交代する）
  const completeTaskKeepAssignee = (task: CRTask) => {
    setTasks((p) => p.map((x) => (x.id === task.id ? { ...x, lastDone: today } : x)));
    setHistory((p) => [{ id: Date.now(), taskName: task.name, member: task.assignee, date: today, taskId: task.id, prevLastDone: task.lastDone, prevAssignee: task.assignee }, ...p].slice(0, 100));
  };
  // 直近の完了を1件だけ取り消す（完了前の最終実施日・担当を履歴に保持しておき、それへ戻す。履歴の該当行も消える）
  const undoLastComplete = () => {
    const ix = history.findIndex((h) => h.taskId !== undefined && h.prevLastDone !== undefined);
    if (ix < 0) return;
    const h = history[ix];
    if (!window.confirm(t("直前の完了を取り消しますか？"))) return;
    setTasks((p) => p.map((x) => (x.id === h.taskId ? { ...x, lastDone: h.prevLastDone as string, assignee: h.prevAssignee ?? x.assignee } : x)));
    setHistory((p) => p.filter((_, i) => i !== ix));
  };
  // 実施履歴の任意の1件の完了を取り消す（その行に保持された完了前の最終実施日・担当へ戻し、その行だけを消す。直近1件だけを対象にする undoLastComplete とは別で、古い行からでも取り消せる）
  const undoHistoryEntry = (h: CRHistory) => {
    if (h.taskId === undefined || h.prevLastDone === undefined) return;
    if (!tasks.some((x) => x.id === h.taskId)) return;
    if (!window.confirm(t("この完了を取り消しますか？"))) return;
    setTasks((p) => p.map((x) => (x.id === h.taskId ? { ...x, lastDone: h.prevLastDone as string, assignee: h.prevAssignee ?? x.assignee } : x)));
    setHistory((p) => p.filter((x) => x.id !== h.id));
  };
  const dueEnriched = enriched.filter((e) => e.remain <= 0);
  const completeDueTasks = () => {
    if (dueEnriched.length === 0) return;
    if (!window.confirm(t("期限分をまとめて完了しますか？"))) return;
    const dueIds = new Set(dueEnriched.map((e) => e.task.id));
    setTasks((p) => p.map((x) => (dueIds.has(x.id) ? { ...x, lastDone: today, assignee: nextAssignee(x.assignee) } : x)));
    const base = Date.now();
    setHistory((p) => [...dueEnriched.map((e, i) => ({ id: base + i, taskName: e.task.name, member: e.task.assignee, date: today, taskId: e.task.id, prevLastDone: e.task.lastDone, prevAssignee: e.task.assignee })), ...p].slice(0, 100));
  };
  // 期限分（遅れ・今日が期限）の家事だけを担当を交代せずにまとめて完了する（実施日は今日になり履歴にも残るが、次回も同じ担当のまま。単体の「担当そのままで完了」はあったが、期限分の一括完了は担当が次のメンバーへ交代する版しかなかった。完了取り消し用の完了前の値も履歴に保持する）
  const completeDueTasksKeepAssignee = () => {
    if (dueEnriched.length === 0) return;
    if (!window.confirm(t("期限分を担当そのままでまとめて完了しますか？"))) return;
    const dueIds = new Set(dueEnriched.map((e) => e.task.id));
    setTasks((p) => p.map((x) => (dueIds.has(x.id) ? { ...x, lastDone: today } : x)));
    const base = Date.now();
    setHistory((p) => [...dueEnriched.map((e, i) => ({ id: base + i, taskName: e.task.name, member: e.task.assignee, date: today, taskId: e.task.id, prevLastDone: e.task.lastDone, prevAssignee: e.task.assignee })), ...p].slice(0, 100));
  };
  // 期限分（遅れ・今日が期限）だけ次回予定をまとめて1日後ろへずらす（完了扱いにはせず、担当・履歴は変えない。期限分の一括完了とは別）
  const postponeDueTasks = () => {
    if (dueEnriched.length === 0) return;
    if (!window.confirm(t("期限分をまとめて1日延ばしますか？"))) return;
    const dueIds = new Set(dueEnriched.map((e) => e.task.id));
    setTasks((p) => p.map((x) => (dueIds.has(x.id) ? { ...x, lastDone: addDays(x.lastDone, 1) } : x)));
  };
  // 現在の絞り込み・担当絞り込みで表示されている家事だけをまとめて完了する（期限分一括とは別）
  const completeShownTasks = () => {
    if (shown.length === 0) return;
    if (!window.confirm(t("表示中の家事をまとめて完了しますか？"))) return;
    const shownIds = new Set(shown.map((e) => e.task.id));
    setTasks((p) => p.map((x) => (shownIds.has(x.id) ? { ...x, lastDone: today, assignee: nextAssignee(x.assignee) } : x)));
    const base = Date.now();
    setHistory((p) => [...shown.map((e, i) => ({ id: base + i, taskName: e.task.name, member: e.task.assignee, date: today, taskId: e.task.id, prevLastDone: e.task.lastDone, prevAssignee: e.task.assignee })), ...p].slice(0, 100));
  };
  // 表示中（絞り込み結果）の家事だけを担当を交代せずにまとめて完了する（実施日は今日になり履歴にも残るが、次回も同じ担当のまま。期限分の「担当そのままでまとめて完了」はあったが、表示中を対象にする版はなく、表示中の一括完了は担当が次のメンバーへ交代する版しかなかった。完了取り消し用の完了前の値も履歴に保持する）
  const completeShownTasksKeepAssignee = () => {
    if (shown.length === 0) return;
    if (!window.confirm(t("表示中の家事を担当そのままでまとめて完了しますか？"))) return;
    const shownIds = new Set(shown.map((e) => e.task.id));
    setTasks((p) => p.map((x) => (shownIds.has(x.id) ? { ...x, lastDone: today } : x)));
    const base = Date.now();
    setHistory((p) => [...shown.map((e, i) => ({ id: base + i, taskName: e.task.name, member: e.task.assignee, date: today, taskId: e.task.id, prevLastDone: e.task.lastDone, prevAssignee: e.task.assignee })), ...p].slice(0, 100));
  };
  // 表示中の家事だけ次回予定をまとめて1日後ろへずらす（完了扱いにはせず、担当・履歴は変えない。単体の「1日延ばす」の一括版）
  const postponeShownTasks = () => {
    if (shown.length === 0) return;
    if (!window.confirm(t("表示中の家事をまとめて1日延ばしますか？"))) return;
    const shownIds = new Set(shown.map((e) => e.task.id));
    setTasks((p) => p.map((x) => (shownIds.has(x.id) ? { ...x, lastDone: addDays(x.lastDone, 1) } : x)));
  };
  // 表示中の家事だけ次回予定をまとめて1日早める（完了扱いにはせず、担当・履歴は変えない。単体の「1日前倒し」の一括版で、まとめて延ばす操作の逆）
  const bringForwardShownTasks = () => {
    if (shown.length === 0) return;
    if (!window.confirm(t("表示中の家事をまとめて1日前倒しますか？"))) return;
    const shownIds = new Set(shown.map((e) => e.task.id));
    setTasks((p) => p.map((x) => (shownIds.has(x.id) ? { ...x, lastDone: addDays(x.lastDone, -1) } : x)));
  };
  // 表示中の家事だけ次回予定をまとめて1周期分（各家事の頻度日数）後ろへずらす＝今の周期を丸ごとスキップする（完了扱いにはせず、担当・履歴は変えない。単体の「1周期分延ばす」の表示中一括版で、表示中の±1日ずらしとは別）
  const skipCycleShownTasks = () => {
    if (shown.length === 0) return;
    if (!window.confirm(t("表示中の家事をまとめて1周期分延ばしますか？"))) return;
    const shownIds = new Set(shown.map((e) => e.task.id));
    setTasks((p) => p.map((x) => (shownIds.has(x.id) ? { ...x, lastDone: addDays(x.lastDone, Math.max(1, x.freqDays || 1)) } : x)));
  };
  // 期限分（遅れ・今日が期限）の家事だけ次回予定をまとめて1日早める（完了扱いにはせず、担当・履歴は変えない。期限分の「まとめて1日延ばす」の逆操作で、表示中の一括前倒しとは対象が別）
  const bringForwardDueTasks = () => {
    if (dueEnriched.length === 0) return;
    if (!window.confirm(t("期限分をまとめて1日前倒しますか？"))) return;
    const dueIds = new Set(dueEnriched.map((e) => e.task.id));
    setTasks((p) => p.map((x) => (dueIds.has(x.id) ? { ...x, lastDone: addDays(x.lastDone, -1) } : x)));
  };
  // 期限分（遅れ・今日が期限）の家事だけ次回予定をまとめて1周期分（各家事の頻度日数）後ろへずらす＝今の周期を丸ごとスキップする（完了扱いにはせず、担当・履歴は変えない。表示中の一括版はあったが期限分にはなく、期限分の±1日ずらし・次回を今日にする操作とは別）
  const skipCycleDueTasks = () => {
    if (dueEnriched.length === 0) return;
    if (!window.confirm(t("期限分をまとめて1周期分延ばしますか？"))) return;
    const dueIds = new Set(dueEnriched.map((e) => e.task.id));
    setTasks((p) => p.map((x) => (dueIds.has(x.id) ? { ...x, lastDone: addDays(x.lastDone, Math.max(1, x.freqDays || 1)) } : x)));
  };
  // 期限分（遅れ・今日が期限）の家事だけ次回予定をまとめて今日に合わせる（各家事の最終実施日を「今日−頻度」にし直す。完了扱いにはせず、担当・履歴は変えない。単体の「次回を今日にする」の一括版で、期限分の±1日ずらしとは別）
  const setDueNextToToday = () => {
    const targets = dueEnriched.filter((e) => e.remain !== 0);
    if (targets.length === 0) return;
    if (!window.confirm(t("期限分の次回予定をまとめて今日にしますか？"))) return;
    const dueIds = new Set(targets.map((e) => e.task.id));
    setTasks((p) => p.map((x) => (dueIds.has(x.id) ? { ...x, lastDone: addDays(today, -Math.max(1, x.freqDays || 1)) } : x)));
  };
  // 表示中（絞り込み結果）の家事だけ次回予定をまとめて今日に合わせる（各家事の最終実施日を「今日−頻度」にし直す。完了扱いにはせず、担当・履歴は変えない。期限分の一括版とは対象が別で、単体の「次回を今日にする」の表示中版）
  const setShownNextToToday = () => {
    const targets = shown.filter((e) => e.remain !== 0);
    if (targets.length === 0) return;
    if (!window.confirm(t("表示中の家事の次回予定をまとめて今日にしますか？"))) return;
    const shownIds = new Set(targets.map((e) => e.task.id));
    setTasks((p) => p.map((x) => (shownIds.has(x.id) ? { ...x, lastDone: addDays(today, -Math.max(1, x.freqDays || 1)) } : x)));
  };
  // すべての家事の次回予定をまとめて今日に合わせる（各家事の最終実施日を「今日−頻度」にし直す。完了扱いにはせず、担当・履歴は変えない。期限分・表示中の一括版とは対象が別で、絞り込み中でも全体に効く）
  const setAllNextToToday = () => {
    const targets = enriched.filter((e) => e.remain !== 0);
    if (targets.length === 0) return;
    if (!window.confirm(t("すべての家事の次回予定をまとめて今日にしますか？"))) return;
    const targetIds = new Set(targets.map((e) => e.task.id));
    setTasks((p) => p.map((x) => (targetIds.has(x.id) ? { ...x, lastDone: addDays(today, -Math.max(1, x.freqDays || 1)) } : x)));
  };
  // 期限分（遅れ・今日が期限）の家事だけ担当を次のメンバーへまとめて交代する（完了扱いにはせず、実施日・履歴は変えない。表示中の一括交代とは対象が別）
  const rotateDueAssignees = () => {
    if (dueEnriched.length === 0 || members.length < 2) return;
    if (!window.confirm(t("期限分の担当をまとめて交代しますか？"))) return;
    const dueIds = new Set(dueEnriched.map((e) => e.task.id));
    setTasks((p) => p.map((x) => (dueIds.has(x.id) ? { ...x, assignee: nextAssignee(x.assignee) } : x)));
  };
  // 期限分（遅れ・今日が期限）の家事だけ担当を前のメンバーへまとめて戻す（完了扱いにはせず、実施日・履歴は変えない。期限分の「次のメンバーへまとめて交代」の逆向きで、単体の「担当を前に戻す」の一括版）
  const rotateDueAssigneesPrev = () => {
    if (dueEnriched.length === 0 || members.length < 2) return;
    if (!window.confirm(t("期限分の担当をまとめて前に戻しますか？"))) return;
    const dueIds = new Set(dueEnriched.map((e) => e.task.id));
    setTasks((p) => p.map((x) => {
      if (!dueIds.has(x.id)) return x;
      const ix = members.indexOf(x.assignee);
      const prev = ix < 0 ? members[members.length - 1] : members[(ix - 1 + members.length) % members.length];
      return { ...x, assignee: prev };
    }));
  };
  // すべての家事をまとめて完了する（実施日が今日になり担当が次のメンバーへ交代し、履歴にも残る。期限分・表示中の一括完了とは対象が別で、絞り込み中でも全体に効く）
  const completeAllTasks = () => {
    if (tasks.length === 0) return;
    if (!window.confirm(t("すべての家事をまとめて完了しますか？"))) return;
    setTasks((p) => p.map((x) => ({ ...x, lastDone: today, assignee: nextAssignee(x.assignee) })));
    const base = Date.now();
    setHistory((p) => [...enriched.map((e, i) => ({ id: base + i, taskName: e.task.name, member: e.task.assignee, date: today, taskId: e.task.id, prevLastDone: e.task.lastDone, prevAssignee: e.task.assignee })), ...p].slice(0, 100));
  };
  // すべての家事を担当を交代せずにまとめて完了する（実施日は今日になり履歴にも残るが、次回も同じ担当のまま。単体・期限分・表示中の「担当そのままで完了」はあったが、すべてを対象にする版はなく、すべての家事の一括完了は担当が次のメンバーへ交代する版しかなかった。完了取り消し用の完了前の値も履歴に保持する）
  const completeAllTasksKeepAssignee = () => {
    if (tasks.length === 0) return;
    if (!window.confirm(t("すべての家事を担当そのままでまとめて完了しますか？"))) return;
    setTasks((p) => p.map((x) => ({ ...x, lastDone: today })));
    const base = Date.now();
    setHistory((p) => [...enriched.map((e, i) => ({ id: base + i, taskName: e.task.name, member: e.task.assignee, date: today, taskId: e.task.id, prevLastDone: e.task.lastDone, prevAssignee: e.task.assignee })), ...p].slice(0, 100));
  };
  // すべての家事の次回予定をまとめて1日後ろへずらす（完了扱いにはせず、担当・履歴は変えない。期限分・表示中の一括延期とは対象が別で、絞り込み中でも全体に効く）
  const postponeAllTasks = () => {
    if (tasks.length === 0) return;
    if (!window.confirm(t("すべての家事をまとめて1日延ばしますか？"))) return;
    setTasks((p) => p.map((x) => ({ ...x, lastDone: addDays(x.lastDone, 1) })));
  };
  // すべての家事の次回予定をまとめて1日早める（完了扱いにはせず、担当・履歴は変えない。すべての家事の「まとめて1日延ばす」の逆操作で、期限分・表示中の一括前倒しとは対象が別）
  const bringForwardAllTasks = () => {
    if (tasks.length === 0) return;
    if (!window.confirm(t("すべての家事をまとめて1日前倒しますか？"))) return;
    setTasks((p) => p.map((x) => ({ ...x, lastDone: addDays(x.lastDone, -1) })));
  };
  // すべての家事の次回予定をまとめて1周期分（各家事の頻度日数）後ろへずらす＝今の周期を丸ごとスキップする（完了扱いにはせず、担当・履歴は変えない。期限分・表示中には1周期分の一括延期があったが、全体には±1日ずらししかなく、絞り込み中でも全体に効く）
  const skipCycleAllTasks = () => {
    if (tasks.length === 0) return;
    if (!window.confirm(t("すべての家事をまとめて1周期分延ばしますか？"))) return;
    setTasks((p) => p.map((x) => ({ ...x, lastDone: addDays(x.lastDone, Math.max(1, x.freqDays || 1)) })));
  };
  // すべての家事の担当を次のメンバーへまとめて交代する（完了扱いにはせず、実施日・履歴は変えない。期限分・表示中の一括交代とは対象が別で、絞り込み中でも全体に効く）
  const rotateAllAssignees = () => {
    if (tasks.length === 0 || members.length < 2) return;
    if (!window.confirm(t("すべての家事の担当をまとめて交代しますか？"))) return;
    setTasks((p) => p.map((x) => ({ ...x, assignee: nextAssignee(x.assignee) })));
  };
  // すべての家事の担当を前のメンバーへまとめて戻す（完了扱いにはせず、実施日・履歴は変えない。すべての家事の「次のメンバーへまとめて交代」の逆向きで、期限分・表示中には前に戻す一括操作があったが全体にはなかった。交代を押しすぎたときの取り戻し用）
  const rotateAllAssigneesPrev = () => {
    if (tasks.length === 0 || members.length < 2) return;
    if (!window.confirm(t("すべての家事の担当をまとめて前に戻しますか？"))) return;
    setTasks((p) => p.map((x) => {
      const ix = members.indexOf(x.assignee);
      const prev = ix < 0 ? members[members.length - 1] : members[(ix - 1 + members.length) % members.length];
      return { ...x, assignee: prev };
    }));
  };
  // すべての家事の担当を、メンバーの並び順で順番に割り当て直して担当件数を均等にする（1件ずつ交代させる操作では揃わなかった負担の偏りを一発で均す。完了扱いにはせず、実施日・履歴は変えない）
  const balanceAssignees = () => {
    if (tasks.length === 0 || members.length < 2) return;
    if (!window.confirm(t("担当を均等に振り分けますか？"))) return;
    setTasks((p) => p.map((x, i) => ({ ...x, assignee: members[i % members.length] })));
  };
  // 表示中の家事だけ担当を前のメンバーへまとめて戻す（完了扱いにはせず、実施日・履歴は変えない。期限分には前に戻す一括操作があったが、表示中（絞り込み結果）には次のメンバーへの交代しかなかった）
  const rotateShownAssigneesPrev = () => {
    if (shown.length === 0 || members.length < 2) return;
    if (!window.confirm(t("表示中の家事の担当をまとめて前に戻しますか？"))) return;
    const shownIds = new Set(shown.map((e) => e.task.id));
    setTasks((p) => p.map((x) => {
      if (!shownIds.has(x.id)) return x;
      const ix = members.indexOf(x.assignee);
      const prev = ix < 0 ? members[members.length - 1] : members[(ix - 1 + members.length) % members.length];
      return { ...x, assignee: prev };
    }));
  };
  // 表示中の家事だけ担当を次のメンバーへまとめて交代する（完了扱いにはせず、実施日・履歴は変えない）
  const rotateShownAssignees = () => {
    if (shown.length === 0 || members.length < 2) return;
    if (!window.confirm(t("表示中の家事の担当をまとめて交代しますか？"))) return;
    const shownIds = new Set(shown.map((e) => e.task.id));
    setTasks((p) => p.map((x) => (shownIds.has(x.id) ? { ...x, assignee: nextAssignee(x.assignee) } : x)));
  };
  const duplicateTask = (task: CRTask) => setTasks((p) => {
    let n = 2;
    let name = `${task.name} ${n}`;
    while (p.some((x) => x.name === name)) { n += 1; name = `${task.name} ${n}`; }
    const next = [...p];
    const ix = next.findIndex((x) => x.id === task.id);
    next.splice(ix >= 0 ? ix + 1 : next.length, 0, { ...task, id: Date.now(), name });
    return next;
  });
  const saveTask = () => {
    const name = form.name.trim();
    if (!name) return;
    const freqDays = Math.max(1, parseInt(form.freqDays, 10) || 1);
    const assignee = form.assignee || members[0] || "";
    if (editId !== null) {
      setTasks((p) => p.map((x) => (x.id === editId ? { ...x, name, freqDays, assignee, lastDone: form.lastDone || today } : x)));
      setEditId(null);
    } else {
      setTasks((p) => [...p, { id: Date.now(), name, freqDays, assignee, lastDone: form.lastDone || today }]);
    }
    setForm({ name: "", freqDays: "7", assignee: "", lastDone: todayStr() });
  };
  const addSample = () => {
    const base = Date.now();
    const ms = members.length > 0 ? members : [t("担当A"), t("担当B")];
    if (members.length === 0) setMembers(ms);
    setTasks((p) => [...p,
      { id: base + 1, name: t("トイレ掃除"), freqDays: 7, assignee: ms[0], lastDone: addDays(today, -5) },
      { id: base + 2, name: t("お風呂掃除"), freqDays: 3, assignee: ms[1 % ms.length], lastDone: addDays(today, -4) },
      { id: base + 3, name: t("ゴミ出し"), freqDays: 4, assignee: ms[0], lastDone: today },
    ]);
  };
  const statusLabel = (remain: number) =>
    remain < 0 ? `${-remain}${t("日遅れ")}` : remain === 0 ? t("今日が期限") : `${t("あと")}${remain}${t("日")}`;
  // 日付（YYYY-MM-DD）の曜日を1文字で返す。次回予定が何曜日かは日付だけでは分からなかった
  const weekdayOf = (ymd: string) => {
    const [y, m, d] = ymd.split("-").map((x) => parseInt(x, 10));
    return "日月火水木金土"[new Date(y, (m || 1) - 1, d || 1).getDay()];
  };
  const summaryText = [
    `${t("家事ローテーション")}（${today}）`,
    ...enriched.map(({ task, next, remain }) =>
      `${task.name}：${t("担当")} ${task.assignee || "—"}／${t("次回予定")} ${next}（${weekdayOf(next)}）（${statusLabel(remain)}）`),
  ].join("\n");
  const shownText = [
    `${t("家事ローテーション")}（${today}）`,
    ...shown.map(({ task, next, remain }) =>
      `${task.name}：${t("担当")} ${task.assignee || "—"}／${t("次回予定")} ${next}（${weekdayOf(next)}）（${statusLabel(remain)}）`),
  ].join("\n");
  // 期限分（遅れ・今日が期限）だけをコピーする用。全件コピーの summaryText・絞り込み依存の shownText とは別で、絞り込みを変えなくても「今日やるべき家事」だけを共有できる
  const dueText = [
    `${t("家事ローテーション")}（${today}）`,
    ...dueEnriched.map(({ task, next, remain }) =>
      `${task.name}：${t("担当")} ${task.assignee || "—"}／${t("次回予定")} ${next}（${weekdayOf(next)}）（${statusLabel(remain)}）`),
  ].join("\n");
  // まだ先（期限が未来）の家事だけをコピーする用。全件コピーの summaryText・期限分の dueText・絞り込み依存の shownText とは別で、絞り込みを変えなくても「今週はまだやらなくていい家事」だけを共有・確認できる
  const upcomingEnriched = enriched.filter((e) => e.remain > 0);
  const upcomingText = [
    `${t("家事ローテーション")}（${today}）`,
    ...upcomingEnriched.map(({ task, next, remain }) =>
      `${task.name}：${t("担当")} ${task.assignee || "—"}／${t("次回予定")} ${next}（${weekdayOf(next)}）（${statusLabel(remain)}）`),
  ].join("\n");
  // 今後7日間（今日含む）の予定を日付ごとにまとめた表示用のグループ。今日の行には遅れている家事も含める。家事一覧は期限順の1列で、コピー系も同じ並びだったため、「明後日は何があるか」のような日単位の見通しは日付を1件ずつ拾うしかなかった
  const weekGroups = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const date = addDays(today, i);
    return { date, items: enriched.filter((e) => (i === 0 ? e.remain <= 0 : e.next === date)) };
  });
  // 実施履歴をメンバーで絞り込む（削除済みメンバーが選ばれていたら全件表示へ戻す。家事一覧の担当絞り込みとは対象が別）
  const effectiveHistMember = histMember === "all" || members.includes(histMember) || history.some((h) => h.member === histMember) ? histMember : "all";
  // 実施履歴を家事名でも絞り込む（メンバー絞り込みと併用できる。履歴が増えたときに特定の家事の実施だけを追う用）
  const histQueryNorm = histQuery.trim().toLowerCase();
  const filteredHistory = history.filter((h) =>
    (effectiveHistMember === "all" || h.member === effectiveHistMember)
    && (!histQueryNorm || h.taskName.toLowerCase().includes(histQueryNorm))
    // 実施日でも絞り込む（メンバー・家事名の絞り込みと併用できる。特定の日にやった家事だけを追う用）
    && (!histDate || h.date === histDate));
  // 絞り込み中（メンバー・家事名・実施日）に表示されている実施履歴だけをコピーする用（全件コピーの historyText とは別。絞り込んで特定の人・家事・日だけを共有したいときに全件が混ざらない）
  // 実施履歴の表示順（新しい順／古い順）。履歴は新しい順に保存されていて表示も固定だったため、古い記録から時系列で振り返る手段がなかった。保存順は変えず表示側だけで並べ替える（コピー・削除は従来どおり絞り込み結果が対象）
  const sortedHistory = histSort === "desc" ? filteredHistory : [...filteredHistory].reverse();
  const filteredHistoryText = [
    `${t("実施履歴")}（${today}）`,
    ...filteredHistory.map((h) => `${h.date}：${h.taskName}／${h.member}`),
  ].join("\n");
  // 絞り込み中（メンバー・家事名・実施日）に表示されている実施履歴だけを削除する（履歴は全件消去か1件ずつの削除しかなく、特定の人・家事・日分だけを整理できなかった。絞り込み外の履歴は残る）
  const deleteFilteredHistory = () => {
    if (filteredHistory.length === 0) return;
    if (!window.confirm(t("表示中の履歴をすべて消しますか？"))) return;
    const ids = new Set(filteredHistory.map((h) => h.id));
    setHistory((p) => p.filter((h) => !ids.has(h.id)));
    setShowAllHistory(false);
  };
  // 実施履歴（全件＋メンバーごとの回数）をコピーする用（家事一覧のコピーとは別）
  const historyText = [
    `${t("実施履歴")}（${today}）`,
    ...history.map((h) => `${h.date}：${h.taskName}／${h.member}`),
    "",
    ...members.map((m) => `${m}：${history.filter((h) => h.member === m).length}${t("回")}`),
  ].join("\n");

  return (
    <div className={ROOT}>
      <Head icon="repeat" title={t("家事ローテーション")} sub={t("家事の周期と担当を自動で回す")} acc="emerald" />
      <p className="text-xs text-slate-400">{t("家事ごとに頻度（何日ごと）と担当メンバー、最後にやった日を登録すると、次回予定日と遅れが自動で計算されます。「完了」を押すと実施日が今日になり、担当が次のメンバーへ自動で交代します。実施履歴も残ります。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-4 gap-2">
        <Kpi k={t("家事の数")} v={`${tasks.length}`} acc="emerald" />
        <Kpi k={t("遅れている家事")} v={`${overdueCount}`} acc="emerald" />
        <Kpi k={t("今日が期限")} v={`${dueTodayCount}`} acc="emerald" />
        <Kpi k={t("メンバー数")} v={`${members.length}`} acc="emerald" />
      </div>

      {tasks.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <CopyBtn text={summaryText} label={t("結果をコピー")} />
          <CopyBtn text={shownText} label={t("表示中の家事をコピー")} />
          {dueEnriched.length > 0 && <CopyBtn text={dueText} label={`${t("遅れ・今日")}をコピー（${dueEnriched.length}）`} />}
          {upcomingEnriched.length > 0 && <CopyBtn text={upcomingText} label={`${t("まだ先")}をコピー（${upcomingEnriched.length}）`} />}
          <button className={BTN2} onClick={completeDueTasks} disabled={dueEnriched.length === 0}>{t("期限分をまとめて完了")}（{dueEnriched.length}）</button>
          <button className={BTN2} onClick={completeDueTasksKeepAssignee} disabled={dueEnriched.length === 0}>{t("期限分を担当そのままでまとめて完了")}（{dueEnriched.length}）</button>
          <button className={BTN2} onClick={postponeDueTasks} disabled={dueEnriched.length === 0}>{t("期限分をまとめて1日延ばす")}（{dueEnriched.length}）</button>
          <button className={BTN2} onClick={bringForwardDueTasks} disabled={dueEnriched.length === 0}>{t("期限分をまとめて1日前倒し")}（{dueEnriched.length}）</button>
          <button className={BTN2} onClick={skipCycleDueTasks} disabled={dueEnriched.length === 0}>{t("期限分をまとめて1周期分延ばす")}（{dueEnriched.length}）</button>
          <button className={BTN2} onClick={rotateDueAssignees} disabled={dueEnriched.length === 0 || members.length < 2}>{t("期限分の担当をまとめて交代")}（{dueEnriched.length}）</button>
          <button className={BTN2} onClick={rotateDueAssigneesPrev} disabled={dueEnriched.length === 0 || members.length < 2}>{t("期限分の担当をまとめて前に戻す")}（{dueEnriched.length}）</button>
          <button className={BTN2} onClick={setDueNextToToday} disabled={!dueEnriched.some((e) => e.remain !== 0)}>{t("期限分の次回を今日にする")}（{dueEnriched.filter((e) => e.remain !== 0).length}）</button>
          <button className={BTN2} onClick={setShownNextToToday} disabled={!shown.some((e) => e.remain !== 0)}>{t("表示中の家事の次回を今日にする")}（{shown.filter((e) => e.remain !== 0).length}）</button>
          <button className={BTN2} onClick={setAllNextToToday} disabled={!enriched.some((e) => e.remain !== 0)}>{t("すべての家事の次回を今日にする")}（{enriched.filter((e) => e.remain !== 0).length}）</button>
          <button className={BTN2} onClick={completeShownTasks} disabled={shown.length === 0}>{t("表示中の家事をまとめて完了")}（{shown.length}）</button>
          <button className={BTN2} onClick={completeShownTasksKeepAssignee} disabled={shown.length === 0}>{t("表示中の家事を担当そのままでまとめて完了")}（{shown.length}）</button>
          <button className={BTN2} onClick={completeAllTasks} disabled={tasks.length === 0}>{t("すべての家事をまとめて完了")}（{tasks.length}）</button>
          <button className={BTN2} onClick={completeAllTasksKeepAssignee} disabled={tasks.length === 0}>{t("すべての家事を担当そのままでまとめて完了")}（{tasks.length}）</button>
          <button className={BTN2} onClick={rotateShownAssignees} disabled={shown.length === 0 || members.length < 2}>{t("表示中の家事の担当をまとめて交代")}（{shown.length}）</button>
          <button className={BTN2} onClick={rotateShownAssigneesPrev} disabled={shown.length === 0 || members.length < 2}>{t("表示中の家事の担当をまとめて前に戻す")}（{shown.length}）</button>
          <button className={BTN2} onClick={rotateAllAssignees} disabled={tasks.length === 0 || members.length < 2}>{t("すべての家事の担当をまとめて交代")}（{tasks.length}）</button>
          <button className={BTN2} onClick={rotateAllAssigneesPrev} disabled={tasks.length === 0 || members.length < 2}>{t("すべての家事の担当をまとめて前に戻す")}（{tasks.length}）</button>
          <button className={BTN2} onClick={balanceAssignees} disabled={tasks.length === 0 || members.length < 2}>{t("担当を均等に振り分け")}（{tasks.length}）</button>
          <button className={BTN2} onClick={postponeShownTasks} disabled={shown.length === 0}>{t("表示中の家事をまとめて1日延ばす")}（{shown.length}）</button>
          <button className={BTN2} onClick={bringForwardShownTasks} disabled={shown.length === 0}>{t("表示中の家事をまとめて1日前倒し")}（{shown.length}）</button>
          <button className={BTN2} onClick={skipCycleShownTasks} disabled={shown.length === 0}>{t("表示中の家事をまとめて1周期分延ばす")}（{shown.length}）</button>
          <button className={BTN2} onClick={postponeAllTasks} disabled={tasks.length === 0}>{t("すべての家事をまとめて1日延ばす")}（{tasks.length}）</button>
          <button className={BTN2} onClick={bringForwardAllTasks} disabled={tasks.length === 0}>{t("すべての家事をまとめて1日前倒し")}（{tasks.length}）</button>
          <button className={BTN2} onClick={skipCycleAllTasks} disabled={tasks.length === 0}>{t("すべての家事をまとめて1周期分延ばす")}（{tasks.length}）</button>
          <span className="self-center text-xs text-slate-400">{t("表示")}：{shown.length}／{enriched.length}</span>
        </div>
      )}

      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("メンバー管理")}</div>
        <div className="mt-2 flex flex-wrap gap-1">
          {members.map((m, mi) => (
            <span key={m} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-sm ring-1 ring-slate-600">
              {m}
              <button className="text-slate-400 disabled:opacity-30" onClick={() => moveMember(mi, -1)} disabled={mi === 0} aria-label={t("上へ移動")} title={t("上へ移動")}><LucideGlyph name="chevron-up" size={14} /></button>
              <button className="text-slate-400 disabled:opacity-30" onClick={() => moveMember(mi, 1)} disabled={mi === members.length - 1} aria-label={t("下へ移動")} title={t("下へ移動")}><LucideGlyph name="chevron-down" size={14} /></button>
              <button className="text-slate-400 disabled:opacity-30" onClick={() => moveMemberToEdge(mi, "first")} disabled={mi === 0} aria-label={t("先頭へ移動")} title={t("先頭へ移動")}>↑↑</button>
              <button className="text-slate-400 disabled:opacity-30" onClick={() => moveMemberToEdge(mi, "last")} disabled={mi === members.length - 1} aria-label={t("末尾へ移動")} title={t("末尾へ移動")}>↓↓</button>
              <button className="text-slate-400" aria-label={`${m}を編集`} title={t("編集")} onClick={() => { setRenameFrom(m); setRenameText(m); }}><LucideGlyph name="pencil" size={13} /></button>
              <button className="text-rose-400" aria-label={`${m}を削除`} onClick={() => removeMember(m, mi)}><LucideGlyph name="x" size={13} /></button>
            </span>
          ))}
          {members.length === 0 && <span className="text-sm text-slate-400">{t("メンバーがまだいません。下から追加してください。")}</span>}
        </div>
        {renameFrom !== null && (
          <div className="mt-2 flex gap-2">
            <input className={`${IN} min-w-0 flex-1`} value={renameText} onChange={(e) => setRenameText(e.target.value)} placeholder={t("メンバー名")} aria-label={t("メンバー名")} onKeyDown={(e) => { if (e.key === "Enter") renameMember(); if (e.key === "Escape") { setRenameFrom(null); setRenameText(""); } }} />
            <button className={BTN} onClick={renameMember} disabled={!renameText.trim() || (renameText.trim() !== renameFrom && members.includes(renameText.trim()))}>{t("保存")}</button>
            <button className={BTN2} onClick={() => { setRenameFrom(null); setRenameText(""); }}>{t("キャンセル")}</button>
          </div>
        )}
        {members.length > 1 && (
          <div className="mt-2 flex flex-wrap gap-2">
            <button className={BTN2} onClick={reverseMembers}>{t("メンバーを逆順に並べ替え")}</button>
            <button className={BTN2} onClick={sortMembersByName}>{t("メンバーを名前順に並べ替え")}</button>
            <button className={BTN2} onClick={sortMembersByTaskCount}>{t("メンバーを担当家事の多い順に並べ替え")}</button>
            <button className={BTN2} onClick={sortMembersByTaskCountAsc}>{t("メンバーを担当家事が少ない順に並べ替え")}</button>
            <button className={BTN2} onClick={sortMembersByHistoryCount} disabled={history.length === 0}>{t("メンバーを実施回数の多い順に並べ替え")}</button>
            <button className={BTN2} onClick={sortMembersByHistoryCountAsc} disabled={history.length === 0}>{t("メンバーを実施回数が少ない順に並べ替え")}</button>
          </div>
        )}
        <div className="mt-2 flex gap-2">
          <input className={`${IN} min-w-0 flex-1`} value={newMember} onChange={(e) => setNewMember(e.target.value)} placeholder={t("メンバー名")} onKeyDown={(e) => { if (e.key === "Enter" && newMember.trim() && !members.includes(newMember.trim())) { setMembers((p) => [...p, newMember.trim()]); setNewMember(""); } }} />
          <button className={BTN} onClick={() => { const v = newMember.trim(); if (v && !members.includes(v)) { setMembers((p) => [...p, v]); setNewMember(""); } }}>{t("メンバーを追加")}</button>
        </div>
        <p className="mt-1 text-xs text-slate-500">{t("完了時の担当交代は、この並び順で次のメンバーになります。")}</p>
      </div>

      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-emerald-500/50">
        <div className={SECT}>{editId !== null ? t("家事を編集") : t("家事を登録")}</div>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <label className={LBL}>{t("家事の名前")}
            <input className={`${IN} w-full`} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder={t("例：トイレ掃除")} />
          </label>
          <label className={LBL}>{t("頻度（日ごと）")}
            <input className={`${IN} w-full`} type="number" min={1} value={form.freqDays} onChange={(e) => setForm((f) => ({ ...f, freqDays: e.target.value }))} />
          </label>
          <label className={LBL}>{t("担当メンバー")}
            <select className={`${IN} w-full`} value={form.assignee} onChange={(e) => setForm((f) => ({ ...f, assignee: e.target.value }))}>
              <option value="">{members[0] ?? t("（メンバー未登録）")}</option>
              {members.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("最終実施日")}
            <input className={`${IN} w-full`} type="date" value={form.lastDone} onChange={(e) => setForm((f) => ({ ...f, lastDone: e.target.value }))} />
          </label>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button className={BTN} onClick={saveTask}>{editId !== null ? t("保存") : t("家事を追加")}</button>
          {editId !== null && <button className={BTN2} onClick={() => { setEditId(null); setForm({ name: "", freqDays: "7", assignee: "", lastDone: todayStr() }); }}>{t("キャンセル")}</button>}
          {tasks.length === 0 && <button className={BTN2} onClick={addSample}>{t("サンプルを読み込む")}</button>}
        </div>
      </div>

      {tasks.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <button className={crFilter === "all" ? BTN : BTN2} onClick={() => setCrFilter("all")}>{t("すべて")}（{enriched.length}）</button>
          <button className={crFilter === "due" ? BTN : BTN2} onClick={() => setCrFilter("due")}>{t("遅れ・今日")}（{overdueCount + dueTodayCount}）</button>
          {/* 遅れている家事だけの絞り込み。「遅れ・今日」は今日が期限の分も混ざり、遅れ分だけを切り分けて見る手段がなかった */}
          <button className={crFilter === "overdue" ? BTN : BTN2} onClick={() => setCrFilter("overdue")}>{t("遅れている家事")}（{overdueCount}）</button>
          {/* 今日が期限の家事だけの絞り込み。「遅れ・今日」は遅れ分も混ざり、「遅れている家事だけ」は今日分を含まないため、今日やる分だけを切り分けて見る手段がなかった */}
          <button className={crFilter === "today" ? BTN : BTN2} onClick={() => setCrFilter("today")}>{t("今日が期限")}（{dueTodayCount}）</button>
          <button className={crFilter === "upcoming" ? BTN : BTN2} onClick={() => setCrFilter("upcoming")}>{t("まだ先")}（{enriched.length - overdueCount - dueTodayCount}）</button>
          <input className={`${IN} h-9 w-40`} value={crQuery} onChange={(e) => setCrQuery(e.target.value)} placeholder={t("家事の名前")} aria-label={t("家事の名前")} />
          <label className="ml-auto flex items-center gap-1 text-xs text-slate-400">{t("並び順")}
            <select className={`${IN} h-9 w-auto`} value={crSort} onChange={(e) => setCrSort(e.target.value as "due" | "name" | "freq" | "assignee")} aria-label={t("並び順")}>
              <option value="due">{t("次回予定")}（{t("期限順")}）</option>
              <option value="name">{t("名前順")}</option>
              <option value="freq">{t("頻度（日ごと）")}（{t("短い順")}）</option>
              <option value="assignee">{t("担当メンバー")}</option>
            </select>
          </label>
          {members.length > 0 && (
            <label className="flex items-center gap-1 text-xs text-slate-400">{t("担当メンバー")}
              <select className={`${IN} h-9 w-auto`} value={effectiveMember} onChange={(e) => setCrMember(e.target.value)} aria-label={t("担当メンバー")}>
                <option value="all">{t("すべて")}（{enriched.length}）</option>
                {members.map((m) => <option key={m} value={m}>{m}（{enriched.filter((e) => e.task.assignee === m).length}）</option>)}
              </select>
            </label>
          )}
          {(crFilter !== "all" || effectiveMember !== "all" || crQueryNorm !== "" || crSort !== "due") && (
            <button className={BTN2} onClick={resetCrFilters}>{t("絞り込みをリセット")}</button>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2">
        {shown.map(({ task, next, remain }) => {
          // この家事の実施回数を履歴から数える（taskId が無い古い履歴は家事名で照合する。従来は履歴一覧で数えるしかなかった）
          const doneCount = history.filter((h) => (h.taskId !== undefined ? h.taskId === task.id : h.taskName === task.name)).length;
          // 最終実施日が今日から何日前か（未来日＝延期で先送りした場合は付けない）
          const lastAgoDays = diffDays(task.lastDone, today);
          const lastAgoLabel = lastAgoDays === 0 ? t("今日") : lastAgoDays === 1 ? t("昨日") : lastAgoDays > 1 ? `${lastAgoDays}${t("日前")}` : "";
          return (
          <div key={task.id} className={`rounded-2xl p-3 ring-1 ${remain < 0 ? "bg-rose-500/10 ring-rose-400/50" : remain === 0 ? "bg-amber-500/10 ring-amber-400/50" : "bg-slate-800/60 ring-slate-700"}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-semibold">{task.name}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${remain < 0 ? "bg-rose-500/20 text-rose-200 ring-rose-400/50" : remain === 0 ? "bg-amber-500/20 text-amber-200 ring-amber-400/50" : "bg-white/10 text-slate-300 ring-slate-600"}`}>{statusLabel(remain)}</span>
              <button className={BTN} onClick={() => completeTask(task)}>{t("完了")}</button>
              <button className={BTN2} onClick={() => completeTaskKeepAssignee(task)} title={t("担当メンバー")}>{t("担当そのままで完了")}</button>
              <button className={BTN2} onClick={() => completeTaskYesterday(task)} title={t("最終実施")}>{t("昨日完了にする")}</button>
              {members.length > 1 && <button className={BTN2} onClick={() => rotateAssignee(task)} title={t("次回の担当")}>{t("担当を交代")}</button>}
              {members.length > 1 && <button className={BTN2} onClick={() => rotateAssigneePrev(task)} title={t("担当メンバー")}>{t("担当を前に戻す")}</button>}
              <button className={BTN2} onClick={() => postponeTask(task)} title={t("次回予定")}>{t("1日延ばす")}</button>
              <button className={BTN2} onClick={() => bringForwardTask(task)} title={t("次回予定")}>{t("1日前倒し")}</button>
              <button className={BTN2} onClick={() => setNextToToday(task)} disabled={remain === 0} title={t("次回予定")}>{t("次回を今日にする")}</button>
              <button className={BTN2} onClick={() => skipCycleTask(task)} title={t("次回予定")}>{t("1周期分延ばす")}</button>
              <button className={BTN2} onClick={() => duplicateTask(task)} aria-label={`${task.name}をコピー`} title={`${task.name}をコピー`}><LucideGlyph name="copy" size={13} /></button>
              <button className={BTN2} onClick={() => { setEditId(task.id); setForm({ name: task.name, freqDays: String(task.freqDays), assignee: task.assignee, lastDone: task.lastDone }); }}>{t("編集")}</button>
              <button className="text-rose-400" aria-label={`${task.name}を削除`} onClick={() => { if (window.confirm(t("この家事を削除しますか？"))) setTasks((p) => p.filter((x) => x.id !== task.id)); }}><LucideGlyph name="x" size={13} /></button>
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {t("担当")}：{task.assignee || "—"} ／ {t("頻度")}：{task.freqDays}{t("日ごと")}
              <button className="ml-1 text-slate-400 disabled:opacity-30" onClick={() => adjustFreq(task, -1)} disabled={task.freqDays <= 1} aria-label={`${task.name}の頻度を1日短くする`} title={`${task.name}の頻度を1日短くする`}>－1</button>
              <button className="text-slate-400" onClick={() => adjustFreq(task, 1)} aria-label={`${task.name}の頻度を1日長くする`} title={`${task.name}の頻度を1日長くする`}>＋1</button>
              {/* 最終実施日に「何日前か」を併記する。履歴行には相対日数表示があったが、家事カード側は日付だけだったので、前回からどれだけ経ったかがひと目で分からなかった */}
              ／ {t("最終実施")}：{task.lastDone}{lastAgoLabel && <>（{lastAgoLabel}）</>} ／ {t("次回予定")}：{next}（{weekdayOf(next)}） ／ {t("実施履歴")}：{doneCount}{t("回")}
              {members.length > 1 && <> ／ {t("次回の担当")}：{nextAssignee(task.assignee)}</>}
            </div>
          </div>
          );
        })}
        {tasks.length > 0 && shown.length === 0 && <p className="text-sm text-slate-400">{t("条件に合う家事はありません")}</p>}
        {tasks.length === 0 && <p className="text-sm text-slate-400">{t("家事がまだ登録されていません。上のフォームから登録するか、サンプルを読み込んでください。")}</p>}
      </div>

      {/* 今後7日間の予定：日付ごとに、その日に次回予定が来る家事と担当を並べる（今日の行には遅れている家事も含む）。予定のない日は行ごと省く */}
      {weekGroups.some((g) => g.items.length > 0) && (
        <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
          <div className={SECT}>{t("今後7日間の予定")}</div>
          <div className="mt-2 flex flex-col gap-1">
            {weekGroups.filter((g) => g.items.length > 0).map((g) => (
              <div key={g.date} className="flex gap-2 rounded-lg bg-slate-900/60 px-2 py-1 text-xs ring-1 ring-slate-700">
                <span className="w-32 shrink-0 font-mono text-slate-400">{g.date}（{weekdayOf(g.date)}）{g.date === today ? ` ${t("今日")}` : ""}</span>
                <span className="flex-1">{g.items.map((e) => `${e.task.name}（${e.task.assignee || "—"}${e.remain < 0 ? `・${statusLabel(e.remain)}` : ""}）`).join("、")}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
          <div className="flex items-center gap-2">
            <div className={SECT}>{t("実施履歴")}</div>
            <div className="ml-auto flex items-center gap-2">
              <input className={`${IN} h-9 w-32`} value={histQuery} onChange={(e) => { setHistQuery(e.target.value); setShowAllHistory(false); }} placeholder={t("家事の名前")} aria-label={t("家事の名前")} />
              <input className={`${IN} h-9 w-auto`} type="date" value={histDate} onChange={(e) => { setHistDate(e.target.value); setShowAllHistory(false); }} aria-label={t("最終実施日")} />
              <select className={`${IN} h-9 w-auto`} value={effectiveHistMember} onChange={(e) => { setHistMember(e.target.value); setShowAllHistory(false); }} aria-label={t("担当メンバー")}>
                <option value="all">{t("すべて")}（{history.length}）</option>
                {Array.from(new Set(history.map((h) => h.member))).map((m) => <option key={m} value={m}>{m}（{history.filter((h) => h.member === m).length}）</option>)}
              </select>
              {/* 履歴の絞り込み（家事名・実施日・メンバー）をまとめて初期状態へ戻す。家事一覧側には絞り込みリセットがあったが、履歴側にはなく1つずつ戻すしかなかった */}
              {(effectiveHistMember !== "all" || histQueryNorm !== "" || histDate !== "") && (
                <button className={BTN2} onClick={() => { setHistMember("all"); setHistQuery(""); setHistDate(""); setShowAllHistory(false); }}>{t("絞り込みをリセット")}</button>
              )}
              <CopyBtn text={historyText} label={t("履歴をコピー")} />
              {/* 実施履歴（全件＋メンバーごとの回数）をテキストファイルとして保存する。コピーはあったが、ファイルに残して共有・保管する手段はなかった */}
              <DownloadBtn text={historyText} filename="cleanrota-history.txt" label={t("履歴をダウンロード")} />
              {(effectiveHistMember !== "all" || histQueryNorm !== "" || histDate !== "") && (
                <CopyBtn text={filteredHistoryText} label={`${t("表示中")}の${t("履歴をコピー")}`} />
              )}
              {(effectiveHistMember !== "all" || histQueryNorm !== "" || histDate !== "") && filteredHistory.length > 0 && (
                <button className="text-xs text-rose-400" onClick={deleteFilteredHistory}>{`${t("表示中")}の${t("履歴を消す")}`}（{filteredHistory.length}）</button>
              )}
              <button className={BTN2} onClick={() => setHistSort((v) => (v === "desc" ? "asc" : "desc"))}>{histSort === "desc" ? t("古い順に表示") : t("新しい順に表示")}</button>
              <button className={`${BTN2} disabled:opacity-30`} onClick={undoLastComplete} disabled={!history.some((h) => h.taskId !== undefined && h.prevLastDone !== undefined)}>{t("直前の完了を取り消す")}</button>
              <button className="text-xs text-rose-400" onClick={() => { if (window.confirm(t("履歴をすべて消しますか？"))) setHistory([]); }}>{t("履歴を消す")}</button>
            </div>
          </div>
          <div className="mt-2 flex flex-col gap-1">
            {(showAllHistory ? sortedHistory : sortedHistory.slice(0, 20)).map((h) => (
              <div key={h.id} className="flex gap-2 rounded-lg bg-slate-900/60 px-2 py-1 text-xs ring-1 ring-slate-700">
                {/* 履歴の日付にも曜日と「何日前か」を付ける（次回予定日には曜日表示があったが、履歴行は日付だけだった。文字列比較でなく diffDays で今日との差を出す） */}
                <span className="font-mono text-slate-400">{h.date}（{weekdayOf(h.date)}）</span>
                <span className="text-slate-500">{diffDays(h.date, today) === 0 ? t("今日") : diffDays(h.date, today) === 1 ? t("昨日") : diffDays(h.date, today) > 1 ? `${diffDays(h.date, today)}${t("日前")}` : ""}</span>
                <span className="flex-1">{h.taskName}</span>
                <span className="text-slate-400">{h.member}</span>
                {h.taskId !== undefined && h.prevLastDone !== undefined && tasks.some((x) => x.id === h.taskId) && (
                  <button className="text-slate-400" aria-label={`${h.taskName}の完了を取り消す`} title={`${h.taskName}の完了を取り消す`} onClick={() => undoHistoryEntry(h)}><LucideGlyph name="undo-2" size={14} /></button>
                )}
                <button className="text-rose-400" aria-label={`${h.taskName}の履歴を削除`} title={`${h.taskName}の履歴を削除`} onClick={() => setHistory((p) => p.filter((x) => x.id !== h.id))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
          {filteredHistory.length === 0 && <p className="text-xs text-slate-400">{t("条件に合う家事はありません")}</p>}
          {filteredHistory.length > 20 && (
            <div className="mt-2 flex items-center gap-2">
              <button className={BTN2} onClick={() => setShowAllHistory((v) => !v)}>{showAllHistory ? t("先頭20件だけ表示") : `${t("すべて表示")}（${filteredHistory.length}）`}</button>
              <span className="text-xs text-slate-400">{t("表示")}：{showAllHistory ? filteredHistory.length : 20}／{filteredHistory.length}</span>
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
            {members.map((m) => {
              // そのメンバーの最終実施日（履歴の日付は YYYY-MM-DD 形式なので文字列の最大値が最新日になる）
              const lastDate = history.filter((h) => h.member === m).map((h) => h.date).sort().pop();
              return (
                <button
                  key={m}
                  className={`rounded px-1 ring-1 ${effectiveHistMember === m ? "bg-emerald-500/20 text-emerald-200 ring-emerald-400/50" : "ring-transparent hover:bg-white/5"}`}
                  onClick={() => { setHistMember(effectiveHistMember === m ? "all" : m); setShowAllHistory(false); }}
                  title={t("担当メンバー")}
                >
                  {m}：{history.filter((h) => h.member === m).length}{t("回")}{lastDate ? <> ／ {t("最終実施")}：{lastDate}（{weekdayOf(lastDate)}）</> : null}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
