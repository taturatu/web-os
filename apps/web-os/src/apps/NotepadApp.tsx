import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { Switch } from "./packs/shared";
import { useLocalStorage } from "../lib/settings";
import { usePhoneLayout } from "../lib/phoneLayout";
import { useChromebookMode } from "../lib/chromebookMode";
import { useVfsDrop } from "../lib/vfsDrop";
import { useOpenWith } from "../lib/openWith";
import { SHARE_NOTE_EVENT, takeSharedNote, type ShareContent } from "../lib/share";
import { OPEN_NOTE_EVENT, takePendingNote } from "../lib/contentIntent";
import ShareSheet from "../components/ShareSheet";

import { t } from "../lib/i18n";
import "./i18n/NotepadApp";
import {
  subscribeVault,
  vaultEnabled,
  vaultKvGet,
  vaultKvSet,
  vaultUnlocked,
} from "../lib/dataVault";
import { VaultUnlockBanner } from "../components/VaultUnlock";
import { I18nText } from "../components/I18nText";
interface Note {
  id: string;
  title: string;
  body: string;
  updated: number;
  created?: number;
  pinned?: boolean;
  tags?: string[];
}

type SortMode = "updated" | "created" | "title";

// Built at first render (not module scope) so the welcome note's body
// follows the language active when the app actually opens.
const seedNotes = (): Note[] => [
  { id: "welcome", title: "Welcome", body: t("メモはこのブラウザ内に自動保存されます。"), updated: Date.now(), created: Date.now() },
];

/**
 * Notes storage that moves into the data vault when encryption is
 * on (2026-12-13): with the vault enabled, the payload lives in the
 * vault KV store and localStorage keeps nothing; while the vault is
 * locked the list reads as empty and the unlock banner explains.
 * With the vault off this is exactly useLocalStorage.
 */
function useVaultNotes(key: string, slot: string, seed: Note[]) {
  const [lsValue, setLsValue] = useLocalStorage<Note[]>(key, seed);
  const seedRef = useRef(seed);
  const [vaultOn, setVaultOn] = useState(() => vaultEnabled());
  const [unlocked, setUnlocked] = useState(() => vaultUnlocked());
  const [vValue, setVValue] = useState<Note[] | null>(null);

  useEffect(
    () =>
      subscribeVault(() => {
        setVaultOn(vaultEnabled());
        setUnlocked(vaultUnlocked());
      }),
    [],
  );

  useEffect(() => {
    if (!vaultOn || !unlocked) {
      setVValue(null);
      return;
    }
    let alive = true;
    void vaultKvGet(slot)
      .then((raw) => {
        if (!alive) return;
        try {
          setVValue(raw ? (JSON.parse(raw) as Note[]) : seedRef.current);
        } catch {
          setVValue(seedRef.current);
        }
      })
      .catch(() => {
        if (alive) setVValue(seedRef.current);
      });
    return () => {
      alive = false;
    };
  }, [vaultOn, unlocked, slot]);

  if (!vaultOn) return [lsValue, setLsValue, false] as const;
  const setVault = (next: Note[] | ((prev: Note[]) => Note[])) => {
    setVValue((prev) => {
      const base = prev ?? seedRef.current;
      const resolved = typeof next === "function" ? (next as (p: Note[]) => Note[])(base) : next;
      void vaultKvSet(slot, JSON.stringify(resolved)).catch(() => {
        /* vault locked mid-edit: keep the in-memory copy */
      });
      return resolved;
    });
  };
  return [vValue ?? [], setVault, !unlocked] as const;
}

export default function NotepadApp() {
  const phone = usePhoneLayout();
  const cb = useChromebookMode();
  const [phoneView, setPhoneView] = useState<"list" | "edit">("list");
  const [notes, setNotes] = useVaultNotes("webos.notes.v1", "notes.v1", seedNotes());
  const [trash, setTrash] = useVaultNotes("webos.notes.trash.v1", "notes.trash.v1", []);
  const [activeId, setActiveId] = useLocalStorage<string>("webos.notes.active", "welcome");
  const [fontSize, setFontSize] = useLocalStorage<number>("webos.notes.fontsize.v1", 14);
  const [wrap, setWrap] = useLocalStorage<boolean>("webos.notes.wrap.v1", true);
  const [query, setQuery] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("updated");
  const [view, setView] = useState<"notes" | "trash">("notes");
  const [tagFilter, setTagFilter] = useState("");
  const [showLineNumbers, setShowLineNumbers] = useState(true);
  const [showFind, setShowFind] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [templateKind, setTemplateKind] = useState<"meeting" | "daily" | "todo">("meeting");
  const [cleanupKind, setCleanupKind] = useState<"trimTrailing" | "removeBlank" | "dedupeLines" | "sortLines">("trimTrailing");
  const [tagInput, setTagInput] = useState("");
  const [flash, setFlash] = useState("");
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<number>(Date.now());
  const [cursor, setCursor] = useState({ line: 1, col: 1, sel: 0 });
  const [, setHistTick] = useState(0);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const histRef = useRef<Record<string, { past: string[]; future: string[] }>>({});
  const lastPushRef = useRef(0);

  const active = notes.find((n) => n.id === activeId) ?? notes[0];

  // Wave 10 A1: Spotlight content search deep-link — open the
  // requested note (also covers the app already being open).
  useEffect(() => {
    const apply = (id: string | null) => {
      if (!id) return;
      setView("notes");
      setQuery("");
      setTagFilter("");
      setActiveId(id);
      setPhoneView("edit");
    };
    apply(takePendingNote());
    const onEvt = (e: Event) => apply((e as CustomEvent<string>).detail);
    window.addEventListener(OPEN_NOTE_EVENT, onEvt);
    return () => window.removeEventListener(OPEN_NOTE_EVENT, onEvt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const allTags = Array.from(new Set(notes.flatMap((n) => n.tags ?? []))).sort();

  const visibleNotes = [...notes]
    .filter((n) => !query.trim() || n.title.toLowerCase().includes(query.trim().toLowerCase()) || n.body.toLowerCase().includes(query.trim().toLowerCase()))
    .filter((n) => !tagFilter || (n.tags ?? []).includes(tagFilter))
    .sort((a, b) => {
      const pin = Number(b.pinned ?? false) - Number(a.pinned ?? false);
      if (pin !== 0) return pin;
      if (sortMode === "title") return (a.title || "").localeCompare(b.title || "");
      if (sortMode === "created") return (b.created ?? b.updated) - (a.created ?? a.updated);
      return b.updated - a.updated;
    });

  useEffect(() => {
    setTagInput((active?.tags ?? []).join(", "));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  useEffect(() => {
    if (!dirty) return;
    const id = setTimeout(() => {
      setDirty(false);
      setSavedAt(Date.now());
    }, 700);
    return () => clearTimeout(id);
  }, [notes, dirty]);

  useEffect(() => {
    if (!flash) return;
    // Longer notices (e.g. the trash guidance after a delete)
    // stay up long enough to actually read.
    const id = setTimeout(() => setFlash(""), flash.length > 24 ? 6000 : 2500);
    return () => clearTimeout(id);
  }, [flash]);

  const update = (patch: Partial<Note>) => {
    if (!active) return;
    setDirty(true);
    setNotes((ns) => ns.map((n) => (n.id === active.id ? { ...n, ...patch, updated: Date.now() } : n)));
  };

  const pushHistory = (id: string, prevBody: string) => {
    const h = histRef.current[id] ?? { past: [], future: [] };
    h.past.push(prevBody);
    if (h.past.length > 100) h.past.shift();
    h.future = [];
    histRef.current[id] = h;
    setHistTick((v) => v + 1);
  };

  const onBodyChange = (v: string) => {
    if (!active) return;
    const now = Date.now();
    if (now - lastPushRef.current > 700) {
      pushHistory(active.id, active.body);
      lastPushRef.current = now;
    }
    update({ body: v });
  };

  const undo = () => {
    if (!active) return;
    const h = histRef.current[active.id];
    if (!h || h.past.length === 0) return;
    const prev = h.past.pop() as string;
    h.future.push(active.body);
    setHistTick((v) => v + 1);
    update({ body: prev });
  };

  const redo = () => {
    if (!active) return;
    const h = histRef.current[active.id];
    if (!h || h.future.length === 0) return;
    const next = h.future.pop() as string;
    h.past.push(active.body);
    setHistTick((v) => v + 1);
    update({ body: next });
  };

  const add = () => {
    const now = Date.now();
    const note: Note = { id: `n-${now}`, title: t("無題"), body: "", updated: now, created: now };
    setNotes((ns) => [note, ...ns]);
    setActiveId(note.id);
    setView("notes");
    setPhoneView("edit");
  };

  const duplicate = () => {
    if (!active) return;
    const now = Date.now();
    const copy: Note = { ...active, id: `n-${now}`, title: `${active.title}${t("（コピー）")}`, updated: now, created: now };
    setNotes((ns) => [copy, ...ns]);
    setActiveId(copy.id);
    setPhoneView("edit");
  };

  const downloadFile = (ext: "txt" | "md") => {
    if (!active) return;
    const content = ext === "md" ? `# ${active.title || t("無題")}\n\n${active.body}` : active.body;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(active.title || "note").replace(/[\\/:*?"<>|]/g, "_")}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const onImportFile = (f: File | undefined) => {
    if (!f) return;
    f.text().then((text) => {
      const now = Date.now();
      const title = f.name.replace(/\.(txt|md)$/i, "") || t("無題");
      const note: Note = { id: `n-${now}`, title, body: text, updated: now, created: now };
      setNotes((ns) => [note, ...ns]);
      setActiveId(note.id);
      setView("notes");
      setPhoneView("edit");
      setFlash(t("ファイルを読み込みました"));
    });
  };

  const openAsNote = (name: string, content: string) => {
    const now = Date.now();
    const title = name.replace(/\.[^.]+$/, "") || t("無題");
    const note: Note = { id: `n-${now}`, title, body: content, updated: now, created: now };
    setNotes((ns) => [note, ...ns]);
    setActiveId(note.id);
    setView("notes");
    setPhoneView("edit");
    setFlash(t("ファイルを読み込みました"));
  };

  // VFS drag & drop (Wave 5): a text / Markdown file dragged from
  // the 仮想ファイル app onto this window opens as a new note —
  // the same landing as the file import above.
  const vfsDrop = useVfsDrop(["text", "markdown"], (file) => {
    openAsNote(file.name, file.content);
  });

  // File association (Wave 8, lib/openWith): a text file opened
  // from the 仮想ファイル app lands as a new note, exactly like
  // the drag & drop above.
  useOpenWith("notepad", ["text", "markdown"], (file) => {
    openAsNote(file.name, file.content);
  });

  // Share sheet inbox (Wave 8, lib/share): content shared "to
  // Notepad" arrives as a new note through this app's own
  // vault-aware store.
  const [shareContent, setShareContent] = useState<ShareContent | null>(null);
  useEffect(() => {
    const consume = () => {
      const shared = takeSharedNote();
      if (!shared) return;
      const now = Date.now();
      const note: Note = {
        id: `n-${now}`,
        title: shared.title || t("無題"),
        body: shared.body,
        updated: now,
        created: now,
      };
      setNotes((ns) => [note, ...ns]);
      setActiveId(note.id);
      setView("notes");
      setPhoneView("edit");
      setFlash(t("ファイルを読み込みました"));
    };
    consume();
    window.addEventListener(SHARE_NOTE_EVENT, consume);
    return () => window.removeEventListener(SHARE_NOTE_EVENT, consume);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const togglePin = (id: string) => {
    setNotes((ns) => ns.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)));
  };

  const moveToTrash = (id: string) => {
    const target = notes.find((n) => n.id === id);
    if (!target) return;
    setTrash((ts) => [target, ...ts]);
    setNotes((ns) => {
      const next = ns.filter((n) => n.id !== id);
      if (activeId === id && next[0]) setActiveId(next[0].id);
      return next;
    });
    // Deleting used to be silent (2026-12-16, review batch 2
    // #6): the note vanished with no hint that it landed in the
    // trash or that it can be restored from there.
    setFlash(t("ゴミ箱へ移動しました。ゴミ箱から元に戻せます"));
  };

  const restore = (id: string) => {
    const target = trash.find((n) => n.id === id);
    if (!target) return;
    setTrash((ts) => ts.filter((n) => n.id !== id));
    setNotes((ns) => [{ ...target, updated: Date.now() }, ...ns]);
    setActiveId(id);
  };

  const deleteForever = (id: string) => {
    setTrash((ts) => ts.filter((n) => n.id !== id));
  };

  const insertStamp = () => {
    if (!active) return;
    const stamp = new Date().toLocaleString();
    const ta = taRef.current;
    const pos = ta ? ta.selectionStart : active.body.length;
    const next = active.body.slice(0, pos) + stamp + active.body.slice(pos);
    pushHistory(active.id, active.body);
    update({ body: next });
    requestAnimationFrame(() => {
      if (ta) {
        ta.focus();
        const p = pos + stamp.length;
        ta.setSelectionRange(p, p);
      }
    });
  };

  const autoTitle = () => {
    if (!active) return;
    const line = active.body.split("\n").map((s) => s.trim()).find((s) => s.length > 0);
    if (!line) {
      setFlash(t("タイトルにできる行がありません"));
      return;
    }
    update({ title: line.replace(/^#+\s*/, "").slice(0, 40) });
  };

  const copyAll = () => {
    if (!active) return;
    navigator.clipboard?.writeText(active.body).then(
      () => setFlash(t("コピーしました")),
      () => setFlash(t("コピーに失敗しました"))
    );
  };

  const replaceAll = () => {
    if (!active || !findText) return;
    const parts = active.body.split(findText);
    const count = parts.length - 1;
    if (count === 0) {
      setFlash(t("{count} 件置換しました", { count: 0 }));
      return;
    }
    pushHistory(active.id, active.body);
    update({ body: parts.join(replaceText) });
    setFlash(t("{count} 件置換しました", { count }));
  };

  const insertAtCursor = (text: string) => {
    if (!active) return;
    const ta = taRef.current;
    const pos = ta ? ta.selectionStart : active.body.length;
    const next = active.body.slice(0, pos) + text + active.body.slice(pos);
    pushHistory(active.id, active.body);
    update({ body: next });
    requestAnimationFrame(() => {
      if (ta) {
        ta.focus();
        const p = pos + text.length;
        ta.setSelectionRange(p, p);
      }
    });
  };

  const insertTemplate = () => {
    const date = new Date().toLocaleDateString();
    const text =
      templateKind === "meeting"
        ? `■ ${t("会議メモ")}（${date}）\n${t("参加者")}：\n${t("議題")}：\n${t("決まったこと")}：\n${t("宿題・担当")}：\n`
        : templateKind === "daily"
          ? `■ ${t("日報")}（${date}）\n${t("やったこと")}：\n・\n${t("明日の予定")}：\n・\n${t("気づき")}：\n`
          : `■ ToDo（${date}）\n□ \n□ \n□ \n`;
    insertAtCursor(text);
  };

  const jumpFind = (dir: 1 | -1) => {
    if (!active || !findText) return;
    const text = active.body;
    const positions: number[] = [];
    let ix = text.indexOf(findText);
    while (ix !== -1) {
      positions.push(ix);
      ix = text.indexOf(findText, ix + Math.max(1, findText.length));
    }
    if (positions.length === 0) {
      setFlash(t("見つかりませんでした"));
      return;
    }
    const ta = taRef.current;
    const cur = ta ? ta.selectionStart : -1;
    const target = dir === 1
      ? positions.find((p) => p >= cur) ?? positions[0]
      : [...positions].reverse().find((p) => p < cur - findText.length + 1) ?? positions[positions.length - 1];
    requestAnimationFrame(() => {
      if (ta) {
        ta.focus();
        ta.setSelectionRange(target, target + findText.length);
      }
    });
    setFlash(t("{current} / {total} 件目", { current: positions.indexOf(target) + 1, total: positions.length }));
  };

  const exportAll = () => {
    if (notes.length === 0) return;
    const content = [...notes]
      .sort((a, b) => b.updated - a.updated)
      .map((n) => `# ${n.title || t("無題")}\n${n.body}`)
      .join("\n\n---\n\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "all-notes.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    setFlash(t("全メモを書き出しました"));
  };

  const applyTags = (raw: string) => {
    setTagInput(raw);
    const tags = Array.from(new Set(raw.split(",").map((s) => s.trim()).filter((s) => s.length > 0)));
    if (!active) return;
    setNotes((ns) => ns.map((n) => (n.id === active.id ? { ...n, tags } : n)));
  };

  // Text cleanup tools (cycle 3): whole-body transforms that go
  // through the same history push as other edits, so they are
  // undoable with the existing 元に戻す button.
  const applyCleanup = () => {
    if (!active) return;
    const lines = active.body.split("\n");
    const next =
      cleanupKind === "trimTrailing"
        ? lines.map((s) => s.replace(/[ \t]+$/u, "")).join("\n")
        : cleanupKind === "removeBlank"
          ? lines.filter((s) => s.trim().length > 0).join("\n")
          : cleanupKind === "dedupeLines"
            ? Array.from(new Set(lines)).join("\n")
            : [...lines].sort((a, b) => a.localeCompare(b)).join("\n");
    if (next === active.body) {
      setFlash(t("変更はありませんでした"));
      return;
    }
    pushHistory(active.id, active.body);
    update({ body: next });
    setFlash(t("テキストを整形しました"));
  };

  const updateCursor = () => {
    const ta = taRef.current;
    if (!ta) return;
    const pos = ta.selectionStart;
    const before = ta.value.slice(0, pos);
    const lines = before.split("\n");
    setCursor({ line: lines.length, col: lines[lines.length - 1].length + 1, sel: Math.max(0, ta.selectionEnd - ta.selectionStart) });
  };

  const body = active?.body ?? "";
  const findCount = findText ? body.split(findText).length - 1 : 0;
  const lineCount = body ? body.split("\n").length : 1;
  const wordCount = body.trim() ? body.trim().split(/\s+/).length : 0;
  const noSpaceCount = body.replace(/\s/g, "").length;
  // Reading-time estimate at ~500 non-space chars per minute.
  const readingMinutes = noSpaceCount === 0 ? 0 : Math.max(1, Math.ceil(noSpaceCount / 500));
  const hist = active ? histRef.current[active.id] : undefined;
  const canUndo = !!hist && hist.past.length > 0;
  const canRedo = !!hist && hist.future.length > 0;

  const btn = cb
    ? "shrink-0 rounded-full bg-[#f0f4f9] px-2.5 py-1 text-xs text-[#202124] ring-1 ring-[#dadce0] hover:bg-[#d3e3fd] disabled:opacity-40"
    : "shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-xs hover:bg-white/20 disabled:opacity-40";

  return (
    <div
      {...vfsDrop.handlers}
      className={`${cb ? "flex h-full bg-[#f8f9fa] text-[#202124]" : "flex h-full bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100"}${vfsDrop.dragOver ? " ring-2 ring-inset ring-sky-400" : ""}`}
    >
      <aside
        className={cb ? "flex w-60 shrink-0 flex-col gap-2 border-r border-[#dadce0] bg-white p-3" : "flex w-60 shrink-0 flex-col gap-2 border-r border-white/10 bg-white/[0.03] p-2"}
        style={phone ? { width: "100%", display: phoneView === "edit" || view === "trash" ? "none" : undefined } : undefined}
      >
        <VaultUnlockBanner />
        <div className="flex items-center justify-between px-1">
          <span className="text-sm font-bold">{t("メモ一覧")}</span>
          <span className={cb ? "rounded-full bg-[#f0f4f9] px-2 py-0.5 text-[11px] text-[#5f6368] ring-1 ring-[#dadce0]" : "rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-slate-600 dark:text-slate-300"}>{t("{count} 件のメモ", { count: notes.length })}</span>
        </div>
        <button className={cb ? "rounded-full bg-[#1a73e8] px-3 py-2 text-sm font-medium text-white shadow-sm hover:bg-[#1765cc]" : "rounded-full bg-sky-600 px-3 py-2 text-sm font-medium shadow hover:bg-sky-500"} onClick={add}>
          {t("＋ 新しいメモ")}</button>
        <input
          className={cb ? "rounded-full bg-[#f0f4f9] px-3 py-1.5 text-sm text-[#202124] outline-none ring-1 ring-[#dadce0] placeholder:text-[#5f6368] focus:bg-white focus:ring-[#1a73e8]" : "rounded-full bg-white/5 px-3 py-1.5 text-sm outline-none focus:bg-white/10"}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("メモを検索")}
          aria-label={t("メモを検索")}
        />
        <div className="flex items-center gap-1 px-1">
          <label className={cb ? "text-[11px] text-[#5f6368]" : "text-[11px] text-slate-500 dark:text-slate-400"} htmlFor="notepad-sort">{t("並び替え")}</label>
          <select
            id="notepad-sort"
            className={cb ? "min-w-0 flex-1 rounded-full bg-[#f0f4f9] px-2 py-1 text-xs text-[#202124] outline-none ring-1 ring-[#dadce0]" : "min-w-0 flex-1 rounded-full bg-white/10 px-2 py-1 text-xs outline-none"}
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
          >
            <option value="updated">{t("更新順")}</option>
            <option value="created">{t("作成順")}</option>
            <option value="title">{t("タイトル順")}</option>
          </select>
        </div>
        {allTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 px-1">
            <span className={cb ? "text-[11px] text-[#5f6368]" : "text-[11px] text-slate-500 dark:text-slate-400"}>{t("タグで絞り込み")}</span>
            <button
              className={cb ? `rounded-full px-2 py-0.5 text-[11px] ring-1 ${tagFilter === "" ? "bg-[#d3e3fd] text-[#0b57d0] ring-[#1a73e8]" : "bg-[#f0f4f9] text-[#202124] ring-[#dadce0] hover:bg-[#e8f0fe]"}` : `rounded-full px-2 py-0.5 text-[11px] ${tagFilter === "" ? "bg-sky-600" : "bg-white/10 hover:bg-white/20"}`}
              onClick={() => setTagFilter("")}
            >
              {t("すべて")}</button>
            {allTags.map((tag) => (
              <button
                key={tag}
                className={cb ? `rounded-full px-2 py-0.5 text-[11px] ring-1 ${tagFilter === tag ? "bg-[#d3e3fd] text-[#0b57d0] ring-[#1a73e8]" : "bg-[#f0f4f9] text-[#202124] ring-[#dadce0] hover:bg-[#e8f0fe]"}` : `rounded-full px-2 py-0.5 text-[11px] ${tagFilter === tag ? "bg-sky-600" : "bg-white/10 hover:bg-white/20"}`}
                onClick={() => setTagFilter(tag === tagFilter ? "" : tag)}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
        <ul className="flex-1 space-y-1.5 overflow-y-auto pb-1">
          {visibleNotes.map((n) => (
            <li key={n.id}>
              <button
                className={cb ? `w-full rounded-2xl border px-3 py-2 text-left shadow-sm ${active?.id === n.id ? "border-[#1a73e8] bg-[#e8f0fe] shadow-[inset_3px_0_0_#1a73e8]" : "border-[#dadce0] bg-white hover:bg-[#f8f9fa]"}` : `w-full rounded-2xl border px-3 py-2 text-left shadow-sm ${active?.id === n.id ? "border-sky-400/50 bg-white/15" : "border-white/5 bg-white/[0.04] hover:bg-white/10"}`}
                onClick={() => {
                  setActiveId(n.id);
                  setPhoneView("edit");
                }}
              >
                <span className="block truncate text-sm font-semibold">{n.pinned ? <LucideGlyph name="map-pin" size={12} /> : null} {n.title || t("無題")}</span>
                <span className={cb ? "mt-0.5 line-clamp-2 block text-[11px] leading-snug text-[#5f6368]" : "mt-0.5 line-clamp-2 block text-[11px] leading-snug text-slate-500 dark:text-slate-400"}>
                  {n.body.trim() ? n.body.trim().slice(0, 80) : " "}
                </span>
                {(n.tags ?? []).length > 0 && (
                  <span className="mt-1 flex flex-wrap gap-1">
                    {(n.tags ?? []).map((tag) => (
                      <span key={tag} className={cb ? "rounded-full bg-[#d3e3fd] px-1.5 py-0.5 text-[10px] text-[#0b57d0]" : "rounded-full bg-sky-500/20 px-1.5 py-0.5 text-[10px] text-sky-200"}>{tag}</span>
                    ))}
                  </span>
                )}
                <span className={cb ? "mt-1 block text-[10px] text-[#80868b]" : "mt-1 block text-[10px] text-slate-500"}>
                  {new Date(n.updated).toLocaleString()}
                </span>
              </button>
            </li>
          ))}
          {notes.length === 0 && <li className={cb ? "px-2 text-xs text-[#80868b]" : "px-2 text-xs text-slate-500"}>{t("メモがありません")}</li>}
          {notes.length > 0 && visibleNotes.length === 0 && <li className={cb ? "px-2 text-xs text-[#80868b]" : "px-2 text-xs text-slate-500"}>{t("検索に一致するメモがありません")}</li>}
        </ul>
        <div className={cb ? "flex gap-1 border-t border-[#dadce0] pt-2" : "flex gap-1 border-t border-white/10 pt-2"}>
          <button className={cb ? "flex-1 rounded-full bg-[#f0f4f9] px-2 py-1.5 text-xs text-[#202124] ring-1 ring-[#dadce0] hover:bg-[#d3e3fd]" : "flex-1 rounded-full bg-white/10 px-2 py-1.5 text-xs hover:bg-white/20"} onClick={() => fileRef.current?.click()}>
            {t("インポート")}</button>
          <button
            className={cb ? "flex-1 rounded-full bg-[#f0f4f9] px-2 py-1.5 text-xs text-[#202124] ring-1 ring-[#dadce0] hover:bg-[#d3e3fd]" : "flex-1 rounded-full bg-white/10 px-2 py-1.5 text-xs hover:bg-white/20"}
            onClick={() => setView("trash")}
          >
            {t("ゴミ箱")}（{trash.length}）</button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".txt,.md,text/plain"
          className="hidden"
          onChange={(e) => {
            onImportFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </aside>

      {view === "trash" ? (
        <main className="flex min-w-0 flex-1 flex-col" style={phone && phoneView === "edit" ? { display: "none" } : undefined}>
          <div className={cb ? "flex items-center gap-2 border-b border-[#dadce0] bg-white p-2" : "flex items-center gap-2 border-b border-white/10 p-2"}>
            <button className={cb ? "shrink-0 rounded-full bg-[#f0f4f9] px-3 py-1 text-sm text-[#202124] ring-1 ring-[#dadce0] hover:bg-[#d3e3fd]" : "shrink-0 rounded-full bg-white/10 px-3 py-1 text-sm hover:bg-white/20"} onClick={() => setView("notes")}>
              {t("‹ 一覧")}</button>
            <span className="flex-1 text-sm font-bold">{t("ゴミ箱")}</span>
            <button
              className="shrink-0 rounded-full bg-red-600/80 px-3 py-1 text-xs hover:bg-red-500 disabled:opacity-40"
              disabled={trash.length === 0}
              onClick={() => setTrash([])}
            >
              {t("ゴミ箱を空にする")}</button>
          </div>
          <ul className="flex-1 space-y-2 overflow-y-auto p-3">
            {trash.map((n) => (
              <li key={n.id} className={cb ? "flex items-center gap-2 rounded-2xl border border-[#dadce0] bg-white px-3 py-2 shadow-sm" : "flex items-center gap-2 rounded-2xl border border-white/5 bg-white/[0.04] px-3 py-2"}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{n.title || t("無題")}</span>
                  <span className={cb ? "block text-[11px] text-[#5f6368]" : "block text-[11px] text-slate-500 dark:text-slate-400"}>{new Date(n.updated).toLocaleString()}</span>
                </span>
                <button className={btn} onClick={() => restore(n.id)}>{t("復元")}</button>
                <button className="shrink-0 rounded-full bg-red-600/80 px-2.5 py-1 text-xs hover:bg-red-500" onClick={() => deleteForever(n.id)}>
                  {t("完全に削除")}</button>
              </li>
            ))}
            {trash.length === 0 && <li className={cb ? "text-sm text-[#80868b]" : "text-sm text-slate-500"}>{t("ゴミ箱は空です")}</li>}
          </ul>
        </main>
      ) : active ? (
        <main
          className="flex min-w-0 flex-1 flex-col"
          style={phone && phoneView === "list" ? { display: "none" } : undefined}
        >
          <div className={cb ? "flex flex-wrap items-center gap-1.5 border-b-2 border-[#1a73e8] bg-white p-2" : "flex flex-wrap items-center gap-1.5 border-b border-white/10 p-2"}>
            {phone && (
              <button
                className={cb ? "shrink-0 rounded-full bg-[#f0f4f9] px-3 py-1 text-sm text-[#202124] ring-1 ring-[#dadce0] hover:bg-[#d3e3fd]" : "shrink-0 rounded-full bg-white/10 px-3 py-1 text-sm hover:bg-white/20"}
                onClick={() => setPhoneView("list")}
              >
                {t("‹ 一覧")}</button>
            )}
            <input
              className={cb ? "min-w-24 flex-1 rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-[#202124] outline-none ring-1 ring-transparent focus:ring-[#1a73e8]" : "min-w-24 flex-1 rounded-full bg-white/5 px-3 py-1.5 text-sm font-semibold outline-none focus:bg-white/10"}
              value={active.title}
              onChange={(e) => update({ title: e.target.value })}
              placeholder={t("タイトル")}
            />
            <button className={btn} onClick={autoTitle}>{t("タイトルを自動生成")}</button>
          </div>
          <div className={cb ? "flex flex-wrap items-center gap-1.5 border-b border-[#dadce0] bg-[#f8f9fa] px-2 py-1.5" : "flex flex-wrap items-center gap-1.5 border-b border-white/10 px-2 py-1.5"}>
            <button className={btn} disabled={!canUndo} onClick={undo}>{t("元に戻す")}</button>
            <button className={btn} disabled={!canRedo} onClick={redo}>{t("やり直し")}</button>
            <button className={btn} onClick={insertStamp}>{t("日時を挿入")}</button>
            <select
              className={cb ? "shrink-0 rounded-full bg-[#f0f4f9] px-2 py-1 text-xs text-[#202124] ring-1 ring-[#dadce0]" : "shrink-0 rounded-full bg-white/10 px-2 py-1 text-xs outline-none"}
              value={templateKind}
              onChange={(e) => setTemplateKind(e.target.value as typeof templateKind)}
              aria-label={t("テンプレート")}
            >
              <option value="meeting">{t("会議メモ")}</option>
              <option value="daily">{t("日報")}</option>
              <option value="todo">ToDo</option>
            </select>
            <button className={btn} onClick={insertTemplate}>{t("テンプレートを挿入")}</button>
            <select
              className={cb ? "shrink-0 rounded-full bg-[#f0f4f9] px-2 py-1 text-xs text-[#202124] ring-1 ring-[#dadce0]" : "shrink-0 rounded-full bg-white/10 px-2 py-1 text-xs outline-none"}
              value={cleanupKind}
              onChange={(e) => setCleanupKind(e.target.value as typeof cleanupKind)}
              aria-label={t("整形")}
            >
              <option value="trimTrailing">{t("行末の空白を削除")}</option>
              <option value="removeBlank">{t("空行を削除")}</option>
              <option value="dedupeLines">{t("重複行を削除")}</option>
              <option value="sortLines">{t("行を昇順に並べ替え")}</option>
            </select>
            <button className={btn} onClick={applyCleanup}>{t("整形する")}</button>
            <button className={btn} onClick={exportAll}>{t("全メモ書き出し")}</button>
            <button className={btn} onClick={copyAll}>{t("全文コピー")}</button>
            <button className={btn} onClick={() => setShowFind((v) => !v)}>{t("検索と置換")}</button>
            <button
              className={btn}
              onClick={() => togglePin(active.id)}
            >
              {active.pinned ? <I18nText jp={"解除"} /> : <I18nText jp={"ピン留め"} />}</button>
            <button className={btn} onClick={duplicate}>{t("複製")}</button>
            <button className={btn} disabled={!active} onClick={() => active && setShareContent({ title: active.title || t("無題"), text: active.body, fileName: `${(active.title || "note").replace(/[\\/:*?"<>|]/g, "_")}.txt` })}>{t("共有")}</button>
            <button className={btn} onClick={() => downloadFile("txt")}>{t("⬇ .txt")}</button>
            <button className={btn} onClick={() => downloadFile("md")}>{t(".md で保存")}</button>
            <button
              className="shrink-0 rounded-full bg-red-600/80 px-2.5 py-1 text-xs hover:bg-red-500"
              onClick={() => moveToTrash(active.id)}
            >
              {t("削除")}</button>
          </div>
          {showFind && (
            <div className={cb ? "flex flex-wrap items-center gap-1.5 border-b border-[#dadce0] bg-[#f0f4f9] px-2 py-1.5" : "flex flex-wrap items-center gap-1.5 border-b border-white/10 bg-white/[0.03] px-2 py-1.5"}>
              <input
                className={cb ? "min-w-20 flex-1 rounded-full bg-white px-3 py-1 text-xs text-[#202124] outline-none ring-1 ring-[#dadce0] focus:ring-[#1a73e8]" : "min-w-20 flex-1 rounded-full bg-white/5 px-3 py-1 text-xs outline-none focus:bg-white/10"}
                value={findText}
                onChange={(e) => setFindText(e.target.value)}
                placeholder={t("置換前")}
                aria-label={t("置換前")}
              />
              <input
                className={cb ? "min-w-20 flex-1 rounded-full bg-white px-3 py-1 text-xs text-[#202124] outline-none ring-1 ring-[#dadce0] focus:ring-[#1a73e8]" : "min-w-20 flex-1 rounded-full bg-white/5 px-3 py-1 text-xs outline-none focus:bg-white/10"}
                value={replaceText}
                onChange={(e) => setReplaceText(e.target.value)}
                placeholder={t("置換後")}
                aria-label={t("置換後")}
              />
              <button className={btn} onClick={replaceAll}>{t("すべて置換")}</button>
              <button className={btn} onClick={() => jumpFind(-1)}>{t("前へ")}</button>
              <button className={btn} onClick={() => jumpFind(1)}>{t("次へ")}</button>
              {findText && <span className={cb ? "text-xs text-[#5f6368]" : "text-xs text-slate-500 dark:text-slate-400"}>{t("{count} 件ヒット", { count: findCount })}</span>}
            </div>
          )}
          <div className={cb ? "flex flex-wrap items-center gap-2 border-b border-[#dadce0] bg-white px-3 py-1.5 text-xs text-[#5f6368]" : "flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300"}>
            <span>{t("文字サイズ")}</span>
            {([12, 14, 16, 20] as const).map((s, i) => (
              <button
                key={s}
                className={cb ? `rounded-full px-2 py-0.5 ${fontSize === s ? "bg-[#1a73e8] text-white" : "bg-[#f0f4f9] text-[#202124] ring-1 ring-[#dadce0] hover:bg-[#d3e3fd]"}` : `rounded-full px-2 py-0.5 ${fontSize === s ? "bg-sky-600 text-white" : "bg-white/10 hover:bg-white/20"}`}
                onClick={() => setFontSize(s)}
              >
                {[t("小"), t("中"), t("大"), t("特大")][i]}
              </button>
            ))}
            <label className="flex cursor-pointer items-center gap-1">
              <Switch checked={showLineNumbers} onChange={(v) => setShowLineNumbers(v)} />
              {t("行番号")}
            </label>
            <label className="flex cursor-pointer items-center gap-1">
              <Switch checked={wrap} onChange={(v) => setWrap(v)} />
              {t("折り返し")}
            </label>
            <input
              className={cb ? "min-w-28 flex-1 rounded-full bg-[#f0f4f9] px-3 py-1 text-xs text-[#202124] outline-none ring-1 ring-[#dadce0] focus:bg-white focus:ring-[#1a73e8]" : "min-w-28 flex-1 rounded-full bg-white/5 px-3 py-1 text-xs outline-none focus:bg-white/10"}
              value={tagInput}
              onChange={(e) => applyTags(e.target.value)}
              placeholder={t("タグ（カンマ区切り）")}
              aria-label={t("タグ（カンマ区切り）")}
            />
          </div>
          <div className="flex min-h-0 flex-1">
            {showLineNumbers && (
              <div
                ref={gutterRef}
                className={cb ? "w-10 shrink-0 select-none overflow-hidden border-r border-[#dadce0] bg-[#f8f9fa] py-3 text-right text-[#80868b]" : "w-10 shrink-0 select-none overflow-hidden border-r border-white/5 bg-white/[0.02] py-3 text-right text-slate-500"}
                style={{ fontSize, lineHeight: 1.6 }}
                aria-hidden
              >
                {Array.from({ length: lineCount }, (_, i) => (
                  <div key={i} className="pr-2">{i + 1}</div>
                ))}
              </div>
            )}
            <textarea
              ref={taRef}
              className={cb ? `min-w-0 flex-1 resize-none bg-white p-3 leading-relaxed text-[#202124] outline-none ${wrap ? "" : "whitespace-pre"}` : `min-w-0 flex-1 resize-none bg-transparent p-3 leading-relaxed outline-none ${wrap ? "" : "whitespace-pre"}`}
              style={{ fontSize, lineHeight: 1.6 }}
              value={active.body}
              wrap={wrap ? "soft" : "off"}
              onChange={(e) => onBodyChange(e.target.value)}
              onSelect={updateCursor}
              onClick={updateCursor}
              onKeyUp={updateCursor}
              onScroll={(e) => {
                if (gutterRef.current) gutterRef.current.scrollTop = (e.target as HTMLTextAreaElement).scrollTop;
              }}
              placeholder={t("ここに書く…（自動保存）")}
            />
          </div>
          <div className={cb ? "flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-[#dadce0] bg-[#f8f9fa] px-3 py-1.5 text-[11px] text-[#5f6368]" : "flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-white/10 px-3 py-1.5 text-[11px] text-slate-500 dark:text-slate-400"}>
            <span>{dirty ? t("編集中…") : t("保存済み {time}", { time: new Date(savedAt).toLocaleTimeString() })}</span>
            <span>{t("{count} 文字", { count: body.length })}</span>
            <span>{t("空白なし {chars} 文字", { chars: noSpaceCount })}</span>
            <span>{t("{lines} 行", { lines: lineCount })}</span>
            <span>{t("{words} 語", { words: wordCount })}</span>
            <span>{t("{line} 行目 {col} 列目", { line: cursor.line, col: cursor.col })}</span>
            {cursor.sel > 0 && <span>{t("{count} 文字を選択中", { count: cursor.sel })}</span>}
            {readingMinutes > 0 && <span>{t("読了目安 約{minutes}分", { minutes: readingMinutes })}</span>}
            {flash && <span className={cb ? "font-medium text-[#188038]" : "font-medium text-emerald-300"}>{flash}</span>}
          </div>
        </main>
      ) : (
        <main className={cb ? "flex flex-1 flex-col items-center justify-center gap-2 bg-white text-sm text-[#80868b]" : "flex flex-1 flex-col items-center justify-center gap-2 text-sm text-slate-500"}>
          {/* The status-bar flash lives in the editor pane,
              which is unmounted when no note is active — after
              deleting the last note the trash guidance would
              never be seen. Show it here too (2026-12-16). */}
          {flash && <span className={cb ? "font-medium text-[#188038]" : "font-medium text-emerald-300"}>{flash}</span>}
          {t("「新しいメモ」から始めてください")}</main>
      )}
      {shareContent && (
        <ShareSheet content={shareContent} onClose={() => setShareContent(null)} />
      )}
    </div>
  );
}
