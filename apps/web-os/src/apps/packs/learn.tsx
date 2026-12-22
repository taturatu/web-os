import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal, AppHeader, Tabs, Switch, SEL } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";

import { t } from "../../lib/i18n";
import "../i18n/pack-learn";
import { I18nText } from "../../components/I18nText";

/* ---------- B05 共通部品（B04 の Stat/Section パターンに統一） ---------- */
function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3">
      <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-0.5 text-lg font-bold leading-tight">{value}</div>
      {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
    </div>
  );
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
      <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">{title}</div>
      {children}
    </div>
  );
}
function downloadText(name: string, text: string) {
  try {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch { /* download unavailable */ }
}
async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch { return false; }
}
function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/* ---------------- フラッシュカード ----------------
 * B05: デッキ（複数）管理・編集・検索・一括追加・書き出し・学習モード拡張。
 * 旧データ webos.flashcards（単一デッキ）は初回に v2 の初期デッキへ引き継ぐ。 */
interface Card { id: number; front: string; back: string; known?: boolean; srs?: SrsState }
interface Deck { id: number; name: string; cards: Card[] }

/* ---------- Wave 5: SM-2 spaced repetition ----------
 * Each card optionally carries its own SRS state (ease factor,
 * interval in days, repetition count, next due date as a local
 * YYYY-MM-DD key). Cards saved before this existed have no `srs`:
 * they are treated as new (due today) and gain state on their
 * first graded answer, so existing decks migrate in place without
 * touching the storage keys. Grading reuses the two existing
 * buttons: 「覚えた」 = quality 4, 「まだ不安」 = quality 2. */
interface SrsState { ease: number; interval: number; reps: number; due: string }
function dateKeyOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function addDaysKey(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return dateKeyOf(d);
}
function sm2Next(prev: SrsState | undefined, quality: number): SrsState {
  let ease = (prev?.ease ?? 2.5) + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
  if (ease < 1.3) ease = 1.3;
  let reps: number;
  let interval: number;
  if (quality < 3) {
    reps = 0;
    interval = 1;
  } else {
    reps = (prev?.reps ?? 0) + 1;
    interval = reps === 1 ? 1 : reps === 2 ? 6 : Math.round((prev?.interval ?? 1) * ease);
  }
  return { ease: Math.round(ease * 100) / 100, interval, reps, due: addDaysKey(interval) };
}
function cardDue(c: Card): boolean {
  return !c.srs || c.srs.due <= todayKey();
}
function legacyCards(): Card[] {
  try {
    const raw = localStorage.getItem("webos.flashcards");
    if (raw) {
      const arr = JSON.parse(raw) as Card[];
      if (Array.isArray(arr) && arr.length > 0) return arr;
    }
  } catch { /* ignore */ }
  return [
    { id: 1, front: t("久留米大学附設中の入試日は？"), back: t("2027年1月23日") },
    { id: 2, front: t("目標点は？"), back: t("320点（500点満点）") },
  ];
}
export function FlashcardsApp() {
  const [decks, setDecks] = useLocal<Deck[]>("webos.flashcards.decks.v2", [{ id: 1, name: t("デフォルト"), cards: legacyCards() }]);
  const [activeId, setActiveId] = useLocal("webos.flashcards.activeDeck.v2", 1);
  const [stats, setStats] = useLocal("webos.flashcards.stats.v2", { answered: 0, known: 0, day: "", dayAnswered: 0 });
  const deck = decks.find((d) => d.id === activeId) ?? decks[0] ?? { id: 1, name: t("デフォルト"), cards: [] as Card[] };
  const cards = deck.cards;
  const setCards = (fn: (p: Card[]) => Card[]) => setDecks((ds) => ds.map((d) => (d.id === deck.id ? { ...d, cards: fn(d.cards) } : d)));
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [err, setErr] = useState("");
  const [editId, setEditId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [bulk, setBulk] = useState("");
  const [bulkMsg, setBulkMsg] = useState("");
  const [newDeckName, setNewDeckName] = useState("");
  const [copied, setCopied] = useState("");
  const [study, setStudy] = useState(false);
  const [order, setOrder] = useState<"seq" | "shuffle" | "unknown" | "due">("seq");
  const [reversed, setReversed] = useState(false);
  const [queue, setQueue] = useState<number[]>([]);
  const [pos, setPos] = useState(0);
  const [flipped, setFlipped] = useState(false);
  // 学習セッション（1回の学習モード）の集計。終了時に結果を表示し、
  // その回で「まだ不安」だったカードだけをすぐ再挑戦できるようにする。
  const [sess, setSess] = useState<{ answered: number; known: number; missed: number[] }>({ answered: 0, known: 0, missed: [] });
  const [sessionDone, setSessionDone] = useState(false);

  const knownCount = cards.filter((c) => c.known).length;
  const dueCount = cards.filter(cardDue).length;
  const startStudy = (o: "seq" | "shuffle" | "unknown" | "due") => {
    let idxs = cards.map((_, i) => i);
    if (o === "unknown") idxs = idxs.filter((i) => !cards[i].known);
    if (o === "due") idxs = idxs.filter((i) => cardDue(cards[i]));
    if (o === "shuffle") idxs = idxs.sort(() => Math.random() - 0.5);
    if (idxs.length === 0) return;
    setOrder(o);
    setQueue(idxs);
    setPos(0);
    setFlipped(false);
    setSess({ answered: 0, known: 0, missed: [] });
    setSessionDone(false);
    setCopied("");
    setStudy(true);
  };
  const retryMissed = () => {
    const idxs = cards.map((c, i) => (sess.missed.includes(c.id) ? i : -1)).filter((i) => i >= 0);
    if (idxs.length === 0) return;
    setQueue(idxs);
    setPos(0);
    setFlipped(false);
    setSess({ answered: 0, known: 0, missed: [] });
    setSessionDone(false);
    setStudy(true);
  };
  const restartSession = () => {
    setPos(0);
    setFlipped(false);
    setSess({ answered: 0, known: 0, missed: [] });
    setSessionDone(false);
  };
  const cur = queue.length > 0 ? cards[queue[Math.min(pos, queue.length - 1)]] : undefined;
  const mark = (known: boolean) => {
    if (!cur) return;
    const quality = known ? 4 : 2;
    setCards((p) =>
      p.map((c) => (c.id === cur.id ? { ...c, known, srs: sm2Next(c.srs, quality) } : c)),
    );
    setStats((s) => {
      const day = todayKey();
      const sameDay = s.day === day;
      return {
        answered: s.answered + 1,
        known: s.known + (known ? 1 : 0),
        day,
        dayAnswered: (sameDay ? s.dayAnswered : 0) + 1,
      };
    });
    setSess((s) => ({
      answered: s.answered + 1,
      known: s.known + (known ? 1 : 0),
      missed: known ? s.missed : [...s.missed, cur.id],
    }));
    setFlipped(false);
    if (pos + 1 < queue.length) setPos(pos + 1);
    else setSessionDone(true);
  };
  useEffect(() => {
    if (!study || sessionDone) return;
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") { e.preventDefault(); setFlipped((f) => !f); }
      if (e.key === "ArrowRight") { setFlipped(false); setPos((p) => Math.min(p + 1, queue.length - 1)); }
      if (e.key === "ArrowLeft") { setFlipped(false); setPos((p) => Math.max(p - 1, 0)); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [study, queue.length, sessionDone]);

  const addOrSave = () => {
    if (!front.trim() || !back.trim()) { setErr(t("表（問題）と裏（答え）の両方を入力してください")); return; }
    if (editId !== null) {
      setCards((p) => p.map((c) => (c.id === editId ? { ...c, front, back } : c)));
      setEditId(null);
    } else {
      setCards((p) => [...p, { id: Date.now(), front, back }]);
    }
    setFront(""); setBack(""); setErr("");
  };
  const bulkAdd = () => {
    const lines = bulk.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const added: Card[] = [];
    lines.forEach((line, i) => {
      const parts = line.includes("\t") ? line.split("\t") : line.split(/\s*(?:=>|=)\s*/);
      if (parts.length >= 2 && parts[0].trim() && parts[1].trim()) {
        added.push({ id: Date.now() + i, front: parts[0].trim(), back: parts.slice(1).join(" ").trim() });
      }
    });
    if (added.length > 0) { setCards((p) => [...p, ...added]); setBulk(""); }
    setBulkMsg(t("{n} 件追加しました", { "n": added.length }));
  };
  const exportText = cards.map((c) => `${c.front}\t${c.back}`).join("\n");
  const shown = query.trim() ? cards.filter((c) => c.front.includes(query.trim()) || c.back.includes(query.trim())) : cards;

  return (
    <div className={ROOT}>
      <AppHeader title={t("フラッシュカード")} />
      <div className="flex gap-2">
        <Tabs value={study ? "study" : "manage"} onChange={(v) => { if (v === "study") startStudy(order); else { setStudy(false); setSessionDone(false); } }} items={[{ value: "manage", label: t("カード管理") }, { value: "study", label: t("学習モード") }]} />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={t("カード")} value={t("{n} 枚", { "n": cards.length })} />
        <Stat label={t("覚えた")} value={t("{n} 枚", { "n": knownCount })} sub={cards.length ? `${Math.round((knownCount / cards.length) * 100)}%` : undefined} />
        <Stat label={t("今日の学習")} value={t("{n} 回", { "n": stats.day === todayKey() ? stats.dayAnswered : 0 })} sub={t("累計 {n} 回回答", { "n": stats.answered })} />
        <Stat label={t("今日の復習")} value={t("{n} 枚", { "n": dueCount })} sub={t("忘却曲線（SM-2）で期限到来")} />
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className="h-full bg-emerald-500 transition-all" style={{ width: `${cards.length ? (knownCount / cards.length) * 100 : 0}%` }} />
      </div>
      {!study ? (
        <>
          <Section title={t("デッキ")}>
            <div className="flex flex-wrap items-center gap-2">
              <select className={SEL} value={deck.id} onChange={(e) => setActiveId(parseInt(e.target.value))}>
                {decks.map((d) => <option key={d.id} value={d.id}>{d.name}（{d.cards.length}）</option>)}
              </select>
              <input className={IN} value={newDeckName} onChange={(e) => setNewDeckName(e.target.value)} placeholder={t("新しいデッキ名")} />
              <button className={BTN2} onClick={() => {
                if (!newDeckName.trim()) return;
                const id = Date.now();
                setDecks((ds) => [...ds, { id, name: newDeckName.trim(), cards: [] }]);
                setActiveId(id);
                setNewDeckName("");
              }}>{t("デッキを追加")}</button>
              {decks.length > 1 && (
                <button className="rounded bg-red-800 px-3 py-1.5 text-sm text-white hover:bg-red-700" onClick={() => {
                  setDecks((ds) => ds.filter((d) => d.id !== deck.id));
                  setActiveId((decks.find((d) => d.id !== deck.id) ?? decks[0]).id);
                }}>{t("このデッキを削除")}</button>
              )}
            </div>
          </Section>
          <Section title={editId !== null ? t("カードを編集") : t("カードを追加")}>
            <div className="flex flex-wrap gap-2">
              <input className={IN} value={front} onChange={(e) => setFront(e.target.value)} placeholder={t("表（問題）")} />
              <input className={IN} value={back} onChange={(e) => setBack(e.target.value)} placeholder={t("裏（答え）")} />
              <button className={BTN} onClick={addOrSave}>{editId !== null ? t("保存") : t("追加")}</button>
              {editId !== null && <button className={BTN2} onClick={() => { setEditId(null); setFront(""); setBack(""); }}>{t("キャンセル")}</button>}
            </div>
            {err && <p className="text-sm text-rose-300">{err}</p>}
          </Section>
          <Section title={t("一括追加・書き出し")}>
            <textarea className="min-h-16 w-full rounded bg-slate-100 dark:bg-slate-900 p-2 text-sm text-slate-100 outline-none ring-1 ring-slate-300 dark:ring-slate-700 focus:ring-sky-500" value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={t("1行に1カード。「表[タブ]裏」または「表 = 裏」の形で貼り付けてください")} />
            <div className="flex flex-wrap items-center gap-2">
              <button className={BTN2} onClick={bulkAdd}>{t("一括追加")}</button>
              <button className={BTN2} onClick={() => { void copyText(exportText).then((ok) => setCopied(ok ? t("コピーしました") : t("コピーに失敗しました"))); }}>{<I18nText jp={"全カードをコピー"} />}</button>
              <button className={BTN2} onClick={() => downloadText("flashcards.txt", exportText)}>{t("ファイルに保存")}</button>
              <button className={BTN2} onClick={() => setCards((p) => p.map((c) => ({ ...c, known: false })))}>{t("「覚えた」を全てリセット")}</button>
              <button className={BTN2} onClick={() => setCards((p) => p.map((c) => ({ ...c, srs: undefined })))}>{t("復習スケジュールをリセット")}</button>
              {bulkMsg && <span className="text-sm text-emerald-300">{bulkMsg}</span>}
              {copied && <span className="text-sm text-emerald-300">{copied}</span>}
            </div>
          </Section>
          <div className="flex items-center gap-2">
            <input className={IN} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("カードを検索")} />
            <span className="text-xs text-slate-500">{shown.length} / {cards.length}</span>
          </div>
          {cards.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("カードがまだありません。上の欄から追加してください。")}</p>}
          <div className="flex flex-col gap-1">
            {shown.map((c) => (
              <div key={c.id} className="flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-sm">
                <span className={`h-2 w-2 shrink-0 rounded-full ${c.known ? "bg-emerald-400" : "bg-slate-600"}`} />
                <span className="flex-1">{c.front}</span><span className="text-slate-500 dark:text-slate-400">→ {c.back}</span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${cardDue(c) ? "bg-amber-900/70 text-amber-200" : "bg-slate-700 text-slate-200"}`}>
                  {c.srs ? t("次回 {date}", { "date": c.srs.due }) : t("未学習")}</span>
                <button className="px-1.5 text-sky-300" onClick={() => { setEditId(c.id); setFront(c.front); setBack(c.back); }}>{t("編集")}</button>
                <button className="px-1.5 text-rose-400" onClick={() => setCards((p) => p.filter((x) => x.id !== c.id))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
        </>
      ) : !cur ? (
        <p className="text-slate-500 dark:text-slate-400">{t("カードがありません")}</p>
      ) : sessionDone ? (
        <div className="flex flex-col items-center gap-4 py-4">
          <p className="text-xl font-bold">{t("🎉 この回の学習が終わりました")}</p>
          <div className="grid w-full max-w-md grid-cols-3 gap-2">
            <Stat label={t("回答")} value={t("{n} 問", { "n": sess.answered })} />
            <Stat label={t("覚えた")} value={t("{n} 枚", { "n": sess.known })} sub={sess.answered ? `${Math.round((sess.known / sess.answered) * 100)}%` : undefined} />
            <Stat label={t("まだ不安")} value={t("{n} 枚", { "n": sess.missed.length })} />
          </div>
          <div className="h-2 w-full max-w-md overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="h-full bg-emerald-500 transition-all" style={{ width: `${sess.answered ? (sess.known / sess.answered) * 100 : 0}%` }} />
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {sess.missed.length > 0 && <button className={BTN} onClick={retryMissed}>{t("🔁 不安な {n} 枚だけ再挑戦", { "n": sess.missed.length })}</button>}
            <button className={BTN2} onClick={restartSession}>{t("最初からもう一度")}</button>
            <button className={BTN2} onClick={() => { void copyText(t("この回：{a}問中 {k}問「覚えた」（{p}%）", { "a": sess.answered, "k": sess.known, "p": sess.answered ? Math.round((sess.known / sess.answered) * 100) : 0 })).then((ok) => setCopied(ok ? t("コピーしました") : t("コピーに失敗しました"))); }}>{<I18nText jp={"結果をコピー"} />}</button>
            <button className={BTN2} onClick={() => { setStudy(false); setSessionDone(false); }}>{t("カード管理に戻る")}</button>
          </div>
          {copied && <span className="text-sm text-emerald-300">{copied}</span>}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4 py-4">
          <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
            <span className="text-slate-500 dark:text-slate-400">{t("出題順")}:</span>
            <Tabs value={order} onChange={(v) => startStudy(v as typeof order)} items={(["seq", "shuffle", "unknown", "due"] as const).map((o) => ({ value: o, label: o === "seq" ? t("順番どおり") : o === "shuffle" ? t("シャッフル") : o === "unknown" ? t("まだ不安だけ") : t("今日の復習") }))} />
            <label className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
              <Switch checked={reversed} onChange={(v) => setReversed(v)} />
              {t("裏から出題")}
            </label>
          </div>
          <div className="h-2 w-full max-w-md overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="h-full bg-sky-500 transition-all" style={{ width: `${queue.length ? ((pos + 1) / queue.length) * 100 : 0}%` }} />
          </div>
          <button onClick={() => setFlipped((f) => !f)} className="flex min-h-40 w-full max-w-md items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 p-6 text-center text-xl ring-2 ring-sky-600">
            {flipped ? (reversed ? cur.front : cur.back) : (reversed ? cur.back : cur.front)}
          </button>
          <div className="text-sm text-slate-500 dark:text-slate-400">{pos + 1} / {queue.length}{t("（タップで裏返す）・覚えた")}{knownCount} / {cards.length} {t("枚")}</div>
          {sess.answered > 0 && <div className="text-xs text-slate-500 dark:text-slate-400">{t("この回：{a}問中 {k}問「覚えた」（{p}%）", { "a": sess.answered, "k": sess.known, "p": Math.round((sess.known / sess.answered) * 100) })}</div>}
          <div className="flex gap-2">
            <button className={BTN2} onClick={() => { setPos((p) => Math.max(p - 1, 0)); setFlipped(false); }}>{t("← 前")}</button>
            <button className={BTN2} onClick={() => { setPos((p) => Math.min(p + 1, queue.length - 1)); setFlipped(false); }}>{t("次 →")}</button>
          </div>
          <div className="flex gap-2">
            <button className={BTN} onClick={() => mark(true)}>{<I18nText jp={"覚えた"} iconPos="pre" />}</button>
            <button className={BTN2} onClick={() => mark(false)}>{t("まだ不安")}</button>
          </div>
          {cur.known && <div className="text-xs text-emerald-300">{t("このカードは「覚えた」済みです")}</div>}
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {cur.srs
              ? t("復習状況: {reps} 回連続正解 / 間隔 {interval} 日 / 易しさ {ease} / 次回 {due}", { "reps": cur.srs.reps, "interval": cur.srs.interval, "ease": cur.srs.ease, "due": cur.srs.due })
              : t("復習状況: 未学習（回答すると忘却曲線スケジュールに登録されます）")}</div>
          <p className="text-xs text-slate-500">{t("キーボード：Space＝裏返す、←/→＝移動")}</p>
        </div>
      )}
    </div>
  );
}

/* ---------------- 計算ドリル ----------------
 * B05: 難易度・時間/問数モード・一時停止・ストリーク・間違い一覧・履歴・
 * わり算のあまり・負の数を追加。ベスト記録の保存キーは従来どおり。 */
type DrillOp = "mix" | "+" | "-" | "*" | "/";
interface DrillHist { at: number; label: string; score: number; total: number }
export function MathDrillApp() {
  const [op, setOp] = useState<DrillOp>("mix");
  const [level, setLevel] = useState<1 | 2 | 3>(2);
  const [mode, setMode] = useState<"time" | "count">("time");
  const [timeLimit, setTimeLimit] = useState(60);
  const [countLimit, setCountLimit] = useState(20);
  const [remainder, setRemainder] = useState(false);
  const [negative, setNegative] = useState(false);
  const [bests, setBests] = useLocal<Record<string, number>>("webos.mathdrill.best.v1", {});
  const [history, setHistory] = useLocal<DrillHist[]>("webos.mathdrill.history.v1", []);
  const bestKey = `${op}-L${level}`;
  const best = bests[bestKey] ?? bests[op] ?? 0;
  const [q, setQ] = useState<{ text: string; ans: number; rem?: number } | null>(null);
  const [inp, setInp] = useState("");
  const [inpRem, setInpRem] = useState("");
  const [score, setScore] = useState(0);
  const [total, setTotal] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [misses, setMisses] = useState<{ text: string; your: string; correct: string }[]>([]);
  const [left, setLeft] = useState(0);
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [finished, setFinished] = useState(false);
  const [copied, setCopied] = useState("");
  const endAtRef = useRef(0);
  const remainRef = useRef(0);
  const stateRef = useRef({ score: 0, total: 0, mode: "time" as "time" | "count", countLimit: 20, op: "mix" as DrillOp, level: 2 });
  stateRef.current = { score, total, mode, countLimit, op, level };

  const gen = (): { text: string; ans: number; rem?: number } => {
    const ops = op === "mix" ? ["+", "-", "*", "/"] : [op];
    const o = ops[Math.floor(Math.random() * ops.length)];
    const max = level === 1 ? 20 : level === 2 ? 89 : 499;
    let a = 1 + Math.floor(Math.random() * max), b = 1 + Math.floor(Math.random() * max);
    if (o === "*") { const m = level === 1 ? 9 : level === 2 ? 12 : 19; a = 2 + Math.floor(Math.random() * m); b = 2 + Math.floor(Math.random() * m); }
    if (o === "/") {
      b = 2 + Math.floor(Math.random() * (level === 1 ? 9 : 12));
      if (remainder) { a = b + Math.floor(Math.random() * b * 9) + Math.floor(Math.random() * (b - 1)); }
      else a = b * (1 + Math.floor(Math.random() * 11));
    }
    if (o === "-" && b > a && !negative) [a, b] = [b, a];
    const ans = o === "+" ? a + b : o === "-" ? a - b : o === "*" ? a * b : Math.floor(a / b);
    const rem = o === "/" && remainder ? a % b : undefined;
    return { text: `${a} ${o === "*" ? "×" : o === "/" ? "÷" : o} ${b} = ?`, ans, rem };
  };
  const finish = (fs?: number, ft?: number) => {
    setRunning(false);
    setFinished(true);
    const s = stateRef.current;
    const fScore = fs ?? s.score;
    const fTotal = ft ?? s.total;
    if (fTotal > 0) {
      setHistory((h) => [{ at: Date.now(), label: `${s.op === "mix" ? "mix" : s.op} L${s.level}`, score: fScore, total: fTotal }, ...h].slice(0, 10));
      const key = `${s.op}-L${s.level}`;
      if (fScore > (bests[key] ?? 0)) setBests((p) => ({ ...p, [key]: fScore }));
    }
  };
  useEffect(() => {
    if (!running || paused) return;
    const iv = window.setInterval(() => {
      const ms = endAtRef.current - Date.now();
      setLeft(Math.max(0, Math.ceil(ms / 1000)));
      if (ms <= 0) { window.clearInterval(iv); finish(); }
    }, 200);
    return () => window.clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, paused]);
  const start = () => {
    setScore(0); setTotal(0); setStreak(0); setMaxStreak(0); setMisses([]);
    setFinished(false); setPaused(false);
    setQ(gen()); setInp(""); setInpRem("");
    if (mode === "time") { endAtRef.current = Date.now() + timeLimit * 1000; setLeft(timeLimit); }
    setRunning(true);
  };
  const pauseToggle = () => {
    if (!running) return;
    if (paused) { endAtRef.current = Date.now() + remainRef.current; setPaused(false); }
    else { remainRef.current = Math.max(0, endAtRef.current - Date.now()); setPaused(true); }
  };
  const answer = () => {
    if (!q || !running || paused) return;
    if (inp.trim() === "" || !Number.isFinite(parseFloat(inp))) return;
    if (q.rem !== undefined && (inpRem.trim() === "" || !Number.isFinite(parseFloat(inpRem)))) return;
    const ok = parseFloat(inp) === q.ans && (q.rem === undefined || parseFloat(inpRem) === q.rem);
    const nt = total + 1;
    const nScore = score + (ok ? 1 : 0);
    setTotal(nt);
    if (ok) {
      const ns = streak + 1;
      setScore(nScore); setStreak(ns); setMaxStreak((m) => Math.max(m, ns));
    } else {
      setStreak(0);
      setMisses((m) => [...m, { text: q.text.replace(" = ?", ""), your: q.rem !== undefined ? `${inp} あまり ${inpRem}` : inp, correct: q.rem !== undefined ? `${q.ans} あまり ${q.rem}` : String(q.ans) }]);
    }
    if (mode === "count" && nt >= countLimit) { finish(nScore, nt); return; }
    setQ(gen()); setInp(""); setInpRem("");
  };
  const progress = mode === "time" ? (timeLimit ? left / timeLimit : 0) : (countLimit ? total / countLimit : 0);
  const resultText = t("計算ドリル結果：{total}問中{score}問正解（{acc}%）、最大連続正解 {streak}", { "total": total, "score": score, "acc": total ? Math.round((score / total) * 100) : 0, "streak": maxStreak });
  return (
    <div className={ROOT}>
      <AppHeader title={t("計算ドリル")} />
      <Section title={t("設定")}>
        <div className="flex flex-wrap items-center gap-2">
          <select className={SEL} value={op} onChange={(e) => setOp(e.target.value as DrillOp)}>
            <option value="mix">{t("ミックス")}</option><option value="+">{t("たし算")}</option><option value="-">{t("ひき算")}</option><option value="*">{t("かけ算")}</option><option value="/">{t("わり算")}</option>
          </select>
          <select className={SEL} value={level} onChange={(e) => setLevel(parseInt(e.target.value) as 1 | 2 | 3)}>
            <option value={1}>{t("かんたん")}</option><option value={2}>{t("ふつう")}</option><option value={3}>{t("むずかしい")}</option>
          </select>
          <select className={SEL} value={mode} onChange={(e) => setMode(e.target.value as "time" | "count")}>
            <option value="time">{t("時間制")}</option><option value="count">{t("問数制")}</option>
          </select>
          {mode === "time" ? (
            <select className={SEL} value={timeLimit} onChange={(e) => setTimeLimit(parseInt(e.target.value))}>
              {[30, 60, 120].map((s) => <option key={s} value={s}>{s}{t("秒")}</option>)}
            </select>
          ) : (
            <select className={SEL} value={countLimit} onChange={(e) => setCountLimit(parseInt(e.target.value))}>
              {[10, 20, 30].map((n) => <option key={n} value={n}>{n}{t("問")}</option>)}
            </select>
          )}
          <label className="flex items-center gap-1 text-sm text-slate-600 dark:text-slate-300"><Switch checked={remainder} onChange={(v) => setRemainder(v)} label={t("わり算はあまりあり")} />{t("わり算はあまりあり")}</label>
          <label className="flex items-center gap-1 text-sm text-slate-600 dark:text-slate-300"><Switch checked={negative} onChange={(v) => setNegative(v)} label={t("マイナスの答えあり")} />{t("マイナスの答えあり")}</label>
        </div>
      </Section>
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN} onClick={start}>{running ? t("はじめから") : t("スタート")}</button>
        {running && mode === "time" && <button className={BTN2} onClick={pauseToggle}>{paused ? t("再開") : t("一時停止")}</button>}
        {mode === "time" && <span className="font-mono">{t("残り")}{left} {t("秒")}</span>}
        <span>{t("スコア")}{score} / {total}</span>
        {streak >= 2 && <span className="text-amber-300"><LucideGlyph name="flame" size={13} /> {streak}</span>}
        <span className="text-slate-500 dark:text-slate-400">{t("ベスト")}{best} {t("問")}</span>
      </div>
      {running && (
        <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div className={`h-full transition-all ${mode === "time" ? "bg-sky-500" : "bg-emerald-500"}`} style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }} />
        </div>
      )}
      {running && q ? (
        <div className="flex flex-wrap items-center gap-3 py-4 phone-wrap">
          <span className="font-mono text-4xl">{q.text}</span>
          <input className={`${IN} w-28 font-mono text-2xl`} value={inp} autoFocus onChange={(e) => setInp(e.target.value)} onKeyDown={(e) => e.key === "Enter" && answer()} disabled={paused} />
          {q.rem !== undefined && (
            <>
              <span className="text-lg">{t("あまり")}</span>
              <input className={`${IN} w-20 font-mono text-2xl`} value={inpRem} onChange={(e) => setInpRem(e.target.value)} onKeyDown={(e) => e.key === "Enter" && answer()} disabled={paused} />
            </>
          )}
          <button className={BTN} onClick={answer}>{t("回答")}</button>
          {paused && <span className="text-amber-300">{t("一時停止中")}</span>}
        </div>
      ) : finished ? (
        <Section title={t("結果")}>
          <p className="text-lg">{t("終了！ {total}問中 {score}問正解", { "total": total, "score": score })}{score >= best && score > 0 ? <I18nText jp={"ベスト更新！"} /> : t("（ベスト {best} 問）", { "best": best })}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("最大連続正解")}: {maxStreak}</p>
          {misses.length > 0 && (
            <div className="flex flex-col gap-1 text-sm">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t("間違えた問題")}</div>
              {misses.map((m, i) => <div key={i} className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-1">{m.text} ＝ {m.correct} <span className="text-rose-300">（{t("あなたの答え")}: {m.your}）</span></div>)}
            </div>
          )}
          <div>
            <button className={BTN2} onClick={() => { void copyText(resultText).then((ok) => setCopied(ok ? t("コピーしました") : t("コピーに失敗しました"))); }}>{<I18nText jp={"結果をコピー"} />}</button>
            {copied && <span className="ml-2 text-sm text-emerald-300">{copied}</span>}
          </div>
        </Section>
      ) : (
        <p className="text-slate-500 dark:text-slate-400">{t("スタートを押してね")}</p>
      )}
      {history.length > 0 && (
        <Section title={t("最近の記録")}>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <span>{t("{n} 回", { "n": history.length })}</span>
            <span>{t("平均正答率")}: {Math.round(history.reduce((a, h) => a + (h.total ? (h.score / h.total) * 100 : 0), 0) / history.length)}%</span>
            <span>{t("合計 {n} 問", { "n": history.reduce((a, h) => a + h.total, 0) })}</span>
            <button className={BTN2} onClick={() => setHistory([])}>{t("履歴を全て消す")}</button>
          </div>
          <div className="flex flex-col gap-1 text-sm text-slate-600 dark:text-slate-300">
            {history.map((h, i) => (
              <div key={i} className="flex items-center justify-between gap-2 rounded bg-slate-100 dark:bg-slate-900 px-2 py-1">
                <span>{new Date(h.at).toLocaleDateString()} {h.label}</span>
                <span className="flex items-center gap-2">
                  <span>{h.score} / {h.total}（{h.total ? Math.round((h.score / h.total) * 100) : 0}%）</span>
                  <button className="text-rose-400" onClick={() => setHistory((hs) => hs.filter((_, x) => x !== i))}><LucideGlyph name="x" size={13} /></button>
                </span>
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

/* ---------------- クイズ共通（B05 で拡張） ----------------
 * 10問ラウンド制・結果画面・間違いデッキ・復習モード・ベスト保存は従来どおり。
 * B05 追加：問題数選択（5/10/20）、逆出題、1問タイマー、ストリーク、ヒント、
 * 読み上げ、結果での正解一覧、ラウンド履歴、累計正答率、復習デッキ全消去。 */
function speak(text: string) {
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = /[぀-ヿ一-鿿]/.test(text) ? "ja-JP" : "en-US";
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch { /* speech unavailable */ }
}
interface QuizHist { at: number; score: number; total: number }
function Quiz({ data, label, quizId, formatQ }: { data: [string, string][]; label: string; quizId?: string; formatQ?: (q: string) => string }) {
  const qid = quizId ?? label;
  const [mistakes, setMistakes] = useLocal<number[]>(`webos.quiz.mistakes.${qid}`, []);
  const [best, setBest] = useLocal<number>(`webos.quiz.best.${qid}`, 0);
  const [roundSize, setRoundSize] = useLocal(`webos.quiz.size.${qid}`, 10);
  const [cum, setCum] = useLocal(`webos.quiz.cum.${qid}`, { answered: 0, correct: 0 });
  const [hist, setHist] = useLocal<QuizHist[]>(`webos.quiz.history.${qid}`, []);
  const [mode, setMode] = useState<"normal" | "review">("normal");
  const [reverse, setReverse] = useState(false);
  const [timed, setTimed] = useState(false);
  const [queue, setQueue] = useState<number[]>([]);
  const [pos, setPos] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [phase, setPhase] = useState<"idle" | "play" | "result">("idle");
  const [roundWrong, setRoundWrong] = useState<number[]>([]);
  const [showHint, setShowHint] = useState(false);
  const [copied, setCopied] = useState("");
  const [timeLeft, setTimeLeft] = useState(15);
  const scoreRef = useRef(0);
  scoreRef.current = score;

  const pair = (i: number): [string, string] => (reverse ? [data[i][1], data[i][0]] : [data[i][0], data[i][1]]);
  const startRound = (m: "normal" | "review") => {
    let pool: number[];
    if (m === "review") {
      pool = [...mistakes].sort(() => Math.random() - 0.5).slice(0, roundSize);
    } else {
      pool = data.map((_, i) => i).sort(() => Math.random() - 0.5).slice(0, Math.min(roundSize, data.length));
    }
    if (pool.length === 0) return;
    setMode(m);
    setQueue(pool);
    setPos(0);
    setScore(0);
    setStreak(0);
    setMaxStreak(0);
    setRoundWrong([]);
    setPicked(null);
    setShowHint(false);
    setTimeLeft(15);
    setPhase("play");
  };

  const idx = queue[pos] ?? 0;
  const options = useMemo(() => {
    if (phase !== "play" || queue.length === 0) return [];
    const correct = pair(idx)[1];
    const seen = new Set<string>([correct]);
    const others: string[] = [];
    for (const d of data) {
      const v = reverse ? d[0] : d[1];
      if (!seen.has(v)) { seen.add(v); others.push(v); }
    }
    const shuffled = others.sort(() => Math.random() - 0.5).slice(0, 3);
    return [...shuffled, correct].sort(() => Math.random() - 0.5);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, data, phase, queue.length, reverse]);

  const answer = (o: string | null) => {
    if (picked !== null) return;
    const correctAns = pair(idx)[1];
    const correct = o !== null && o === correctAns;
    setPicked(o ?? "__timeout__");
    setCum((c) => ({ answered: c.answered + 1, correct: c.correct + (correct ? 1 : 0) }));
    if (correct) {
      setScore((v) => v + 1);
      setStreak((v) => { const nv = v + 1; setMaxStreak((m) => Math.max(m, nv)); return nv; });
      if (mode === "review") setMistakes((ms) => ms.filter((x) => x !== idx));
    } else {
      setStreak(0);
      setRoundWrong((w) => [...w, idx]);
      if (mode === "normal") setMistakes((ms) => (ms.includes(idx) ? ms : [...ms, idx]));
    }
  };

  // 1問タイマー（15秒）
  useEffect(() => {
    if (phase !== "play" || !timed || picked !== null) return;
    setTimeLeft(15);
    const iv = window.setInterval(() => {
      setTimeLeft((v) => {
        if (v <= 1) {
          window.clearInterval(iv);
          answer(null);
          return 0;
        }
        return v - 1;
      });
    }, 1000);
    return () => window.clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, pos, timed, picked]);

  const next = () => {
    setPicked(null);
    setShowHint(false);
    if (pos + 1 >= queue.length) {
      const finalScore = scoreRef.current;
      if (mode === "normal" && finalScore > best) setBest(finalScore);
      setHist((h) => [{ at: Date.now(), score: finalScore, total: queue.length }, ...h].slice(0, 5));
      setPhase("result");
    } else {
      setPos((p) => p + 1);
    }
  };

  const questionText = phase === "play" ? (reverse ? pair(idx)[0] : formatQ ? formatQ(data[idx][0]) : data[idx][0]) : "";
  const answerText = pair(idx)[1];
  const hintText = answerText ? `${answerText.slice(0, 1)}…（${answerText.length}${t("文字")}）` : "";

  return (
    <div className={ROOT}>
      <div className={H}>{label}</div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label={t("ベスト")} value={`${best} / ${roundSize}`} />
        <Stat label={t("復習待ち")} value={t("{n} 問", { "n": mistakes.length })} />
        <Stat label={t("累計正答率")} value={cum.answered ? `${Math.round((cum.correct / cum.answered) * 100)}%` : "—"} sub={t("全{n}問から出題", { "n": data.length })} />
      </div>
      {phase === "play" && (
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-sm text-slate-500 dark:text-slate-400">
            <span>{mode === "review" ? <I18nText jp={"復習モード"} /> : t("{num} / {queue.length} 問目・スコア {score}", { "num": pos + 1, "queue.length": queue.length, "score": score })}</span>
            {streak >= 2 && <span className="text-amber-300"><LucideGlyph name="flame" size={13} /> {streak} {t("連続正解")}</span>}
            {timed && picked === null && <span className={timeLeft <= 5 ? "font-bold text-rose-300" : ""}><LucideGlyph name="timer" size={12} /> {timeLeft}</span>}
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="h-full bg-sky-500 transition-all" style={{ width: `${queue.length ? ((pos + 1) / queue.length) * 100 : 0}%` }} />
          </div>
        </div>
      )}
      {phase === "idle" && (
        <div className="flex flex-col items-start gap-3 py-2">
          <Section title={t("設定")}>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-slate-500 dark:text-slate-400">{t("問題数")}:</span>
              <Tabs value={String(roundSize)} onChange={(v) => setRoundSize(Number(v))} items={[5, 10, 20].map((n) => ({ value: String(n), label: `${n}${t("問")}` }))} />
              <label className="flex items-center gap-1 text-slate-600 dark:text-slate-300"><Switch checked={reverse} onChange={(v) => setReverse(v)} label={t("逆出題（答えから問題を当てる）")} />{t("逆出題（答えから問題を当てる）")}</label>
              <label className="flex items-center gap-1 text-slate-600 dark:text-slate-300"><Switch checked={timed} onChange={(v) => setTimed(v)} label={t("制限時間（1問15秒）")} />{t("制限時間（1問15秒）")}</label>
            </div>
          </Section>
          <div className="flex flex-wrap gap-2">
            <button className={BTN} onClick={() => startRound("normal")}>{<I18nText jp={"スタート（"} />}{roundSize}{t("問）")}</button>
            <button className={BTN2} disabled={mistakes.length === 0} onClick={() => startRound("review")}>
              {<I18nText jp={"間違えた問題だけ復習（"} />}{mistakes.length}{t("問）")}</button>
            {mistakes.length > 0 && <button className={BTN2} onClick={() => setMistakes([])}>{t("復習リストを全て消す")}</button>}
          </div>
          {mistakes.length === 0 && <p className="text-xs text-slate-500">{t("復習待ちの問題はありません。間違えるとここに溜まります。")}</p>}
          {hist.length > 0 && (
            <Section title={t("最近のラウンド")}>
              <div className="flex flex-col gap-1 text-sm text-slate-600 dark:text-slate-300">
                {hist.map((h, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 rounded bg-slate-100 dark:bg-slate-900 px-2 py-1">
                    <span>{new Date(h.at).toLocaleDateString()}</span>
                    <span className="flex items-center gap-2">
                      <span>{h.score} / {h.total}（{h.total ? Math.round((h.score / h.total) * 100) : 0}%）</span>
                      <button className="text-rose-400" onClick={() => setHist((hs) => hs.filter((_, x) => x !== i))}><LucideGlyph name="x" size={13} /></button>
                    </span>
                  </div>
                ))}
              </div>
              <div>
                <button className={BTN2} onClick={() => setHist([])}>{t("履歴を全て消す")}</button>
              </div>
            </Section>
          )}
        </div>
      )}
      {phase === "play" && queue.length > 0 && (
        <>
          <div className="py-3 text-center text-5xl font-bold">{questionText}</div>
          <div className="flex justify-center gap-2">
            <button className={BTN2} onClick={() => speak(pair(idx)[0])}>{<I18nText jp={"読み上げ"} />}</button>
            <button className={BTN2} disabled={picked !== null} onClick={() => setShowHint(true)}>{<I18nText jp={"ヒント"} />}</button>
          </div>
          {showHint && <p className="text-center text-sm text-amber-300">{hintText}</p>}
          <div className="mx-auto grid w-full max-w-md grid-cols-2 gap-2">
            {options.map((o) => (
              <button key={o} disabled={picked !== null}
                className={`rounded-lg px-3 py-2.5 ${picked === null ? "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-100 hover:bg-slate-300 dark:hover:bg-slate-600" : o === answerText ? "bg-emerald-600" : o === picked ? "bg-rose-600" : "bg-slate-100 dark:bg-slate-800 text-slate-500"}`}
                onClick={() => answer(o)}>
                {o}
              </button>
            ))}
          </div>
          {picked !== null && (
            <div className="flex flex-col items-center gap-2">
              {picked === "__timeout__" && <p className="text-sm text-rose-300">{t("時間切れ… 正解は「{a}」", { "a": answerText })}</p>}
              <button className={BTN} onClick={next}>{pos + 1 >= queue.length ? t("結果を見る →") : t("次の問題 →")}</button>
            </div>
          )}
        </>
      )}
      {phase === "result" && (
        <div className="flex flex-col items-start gap-3 py-2">
          <p className="text-2xl font-bold">{queue.length}{t("問中")}{score}{t("問正解")}{mode === "normal" && score >= best && score > 0 ? <I18nText jp={"ベスト更新！"} /> : ""}</p>
          {maxStreak >= 2 && <p className="text-sm text-amber-300"><LucideGlyph name="flame" size={13} /> {t("最大連続正解")}: {maxStreak}</p>}
          {roundWrong.length > 0 && (
            <Section title={t("間違えた問題と正解")}>
              <div className="flex flex-col gap-1 text-sm">
                {roundWrong.map((i) => (
                  <div key={i} className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-1">{reverse ? data[i][1] : formatQ ? formatQ(data[i][0]) : data[i][0]} → <span className="text-emerald-300">{pair(i)[1]}</span></div>
                ))}
              </div>
            </Section>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button className={BTN} onClick={() => startRound("normal")}>{t("もう1ラウンド")}</button>
            <button className={BTN2} disabled={mistakes.length === 0} onClick={() => startRound("review")}>{<I18nText jp={"復習する（"} />}{mistakes.length}{t("問）")}</button>
            <button className={BTN2} onClick={() => { void copyText(`${label}：${queue.length}${t("問中")}${score}${t("問正解")}（${queue.length ? Math.round((score / queue.length) * 100) : 0}%）`).then((ok) => setCopied(ok ? t("コピーしました") : t("コピーに失敗しました"))); }}>{<I18nText jp={"結果をコピー"} />}</button>
            <button className={BTN2} onClick={() => setPhase("idle")}>{t("トップへ")}</button>
            {copied && <span className="text-sm text-emerald-300">{copied}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- 漢字読みクイズ ---------------- */
const KANJI: [string, string][] = [
  [t("挨拶"), t("あいさつ")], [t("相殺"), t("そうさい")], [t("立腹"), t("りっぷく")], [t("進捗"), t("しんちょく")], [t("遵守"), t("じゅんしゅ")],
  [t("惜敗"), t("せきはい")], [t("完遂"), t("かんすい")], [t("建立"), t("こんりゅう")], [t("添付"), t("てんぷ")], [t("汎用"), t("はんよう")],
  [t("約款"), t("やっかん")], [t("重複"), t("ちょうふく")], [t("相違"), t("そうい")], [t("斡旋"), t("あっせん")], [t("喫緊"), t("きっきん")],
  [t("漸く"), t("ようやく")], [t("暫く"), t("しばらく")], [t("専ら"), t("もっぱら")], [t("甚だ"), t("はなはだ")], [t("強ち"), t("あながち")],
  [t("態と"), t("わざと")], [t("疎か"), t("おろそか")], [t("呆気"), t("あっけ")], [t("貼付"), t("ちょうふ")],
  [t("流石"), t("さすが")], [t("胡桃"), t("くるみ")], [t("無花果"), t("いちじく")], [t("蒲公英"), t("たんぽぽ")],
  [t("向日葵"), t("ひまわり")], [t("秋桜"), t("こすもす")], [t("紫陽花"), t("あじさい")], [t("土筆"), t("つくし")],
  [t("眼鏡"), t("めがね")], [t("煙草"), t("たばこ")], [t("珈琲"), t("こーひー")], [t("檸檬"), t("れもん")],
  [t("葡萄"), t("ぶどう")], [t("苺"), t("いちご")], [t("林檎"), t("りんご")], [t("蜜柑"), t("みかん")],
  [t("西瓜"), t("すいか")], [t("南瓜"), t("かぼちゃ")], [t("玉葱"), t("たまねぎ")], [t("馬鈴薯"), t("ばれいしょ")],
  [t("人参"), t("にんじん")], [t("牛蒡"), t("ごぼう")], [t("大蒜"), t("にんにく")], [t("生姜"), t("しょうが")],
  [t("山葵"), t("わさび")], [t("海老"), t("えび")], [t("蛸"), t("たこ")], [t("烏賊"), t("いか")],
  [t("河豚"), t("ふぐ")], [t("鱈"), t("たら")], [t("鮭"), t("さけ")], [t("鯖"), t("さば")],
  [t("鰯"), t("いわし")], [t("秋刀魚"), t("さんま")], [t("蒲鉾"), t("かまぼこ")], [t("心太"), t("ところてん")],
];
export function KanjiQuizApp() { return <Quiz data={KANJI} label={t("漢字読みクイズ（難読編）")} quizId="kanji" />; }

/* ---------------- 英単語クイズ ---------------- */
const WORDS: [string, string][] = [
  ["apple", t("りんご")], ["bridge", t("橋")], ["courage", t("勇気")], ["journey", t("旅")], ["knowledge", t("知識")],
  ["mountain", t("山")], ["necessary", t("必要な")], ["opposite", t("反対の")], ["popular", t("人気のある")], ["question", t("質問")],
  ["remember", t("覚えている")], ["science", t("科学")], ["tomorrow", t("明日")], ["umbrella", t("傘")], ["village", t("村")],
  ["window", t("窓")], ["yesterday", t("昨日")], ["dangerous", t("危険な")], ["environment", t("環境")], ["favorite", t("お気に入りの")],
  ["government", t("政府")], ["hospital", t("病院")], ["important", t("重要な")], ["language", t("言語")], ["medicine", t("薬")],
  ["neighbor", t("隣人")], ["practice", t("練習")], ["quiet", t("静かな")], ["restaurant", t("レストラン")], ["suddenly", t("突然")],
  ["animal", t("動物")], ["breakfast", t("朝食")], ["country", t("国")], ["different", t("異なる")], ["early", t("早く")],
  ["family", t("家族")], ["garden", t("庭")], ["happy", t("幸せな")], ["island", t("島")], ["library", t("図書館")],
  ["morning", t("朝")], ["night", t("夜")], ["ocean", t("海")], ["picture", t("絵")], ["river", t("川")],
  ["season", t("季節")], ["teacher", t("先生")], ["usually", t("たいてい")], ["weather", t("天気")], ["young", t("若い")],
  ["begin", t("始める")], ["believe", t("信じる")], ["build", t("建てる")], ["careful", t("注意深い")], ["decide", t("決める")],
  ["enjoy", t("楽しむ")], ["explain", t("説明する")], ["future", t("未来")], ["grow", t("育つ")], ["happen", t("起こる")],
  ["invite", t("招待する")], ["join", t("参加する")], ["listen", t("聞く")], ["move", t("動く")], ["need", t("必要とする")],
  ["open", t("開ける")], ["plan", t("計画")], ["reach", t("到着する")], ["send", t("送る")], ["speak", t("話す")],
  ["spend", t("費やす")], ["study", t("勉強する")], ["travel", t("旅行する")], ["visit", t("訪れる")], ["watch", t("見る")],
  ["work", t("働く")], ["write", t("書く")], ["cloudy", t("曇りの")], ["rainy", t("雨の")], ["snowy", t("雪の")],
];
export function EnglishQuizApp() { return <Quiz data={WORDS} label={t("英単語クイズ")} quizId="english" />; }

/* ---------------- 都道府県クイズ ---------------- */
const PREFS: [string, string][] = [
  [t("北海道"), t("札幌市")], [t("青森県"), t("青森市")], [t("岩手県"), t("盛岡市")], [t("宮城県"), t("仙台市")], [t("秋田県"), t("秋田市")],
  [t("山形県"), t("山形市")], [t("福島県"), t("福島市")], [t("茨城県"), t("水戸市")], [t("栃木県"), t("宇都宮市")], [t("群馬県"), t("前橋市")],
  [t("埼玉県"), t("さいたま市")], [t("千葉県"), t("千葉市")], [t("東京都"), t("新宿区（東京）")], [t("神奈川県"), t("横浜市")], [t("新潟県"), t("新潟市")],
  [t("富山県"), t("富山市")], [t("石川県"), t("金沢市")], [t("福井県"), t("福井市")], [t("山梨県"), t("甲府市")], [t("長野県"), t("長野市")],
  [t("岐阜県"), t("岐阜市")], [t("静岡県"), t("静岡市")], [t("愛知県"), t("名古屋市")], [t("三重県"), t("津市")], [t("滋賀県"), t("大津市")],
  [t("京都府"), t("京都市")], [t("大阪府"), t("大阪市")], [t("兵庫県"), t("神戸市")], [t("奈良県"), t("奈良市")], [t("和歌山県"), t("和歌山市")],
  [t("鳥取県"), t("鳥取市")], [t("島根県"), t("松江市")], [t("岡山県"), t("岡山市")], [t("広島県"), t("広島市")], [t("山口県"), t("山口市")],
  [t("徳島県"), t("徳島市")], [t("香川県"), t("高松市")], [t("愛媛県"), t("松山市")], [t("高知県"), t("高知市")], [t("福岡県"), t("福岡市")],
  [t("佐賀県"), t("佐賀市")], [t("長崎県"), t("長崎市")], [t("熊本県"), t("熊本市")], [t("大分県"), t("大分市")], [t("宮崎県"), t("宮崎市")],
  [t("鹿児島県"), t("鹿児島市")], [t("沖縄県"), t("那覇市")],
];
export function PrefQuizApp() {
  return <Quiz data={PREFS} label={t("都道府県クイズ（県庁所在地）")} formatQ={(p) => t("{p}の県庁所在地は？", { "p": p })} />;
}

/* ---------------- 世界の首都クイズ ---------------- */
const CAPITALS: [string, string][] = [
  [t("フランス"), t("パリ")], [t("イギリス"), t("ロンドン")], [t("ドイツ"), t("ベルリン")], [t("イタリア"), t("ローマ")], [t("スペイン"), t("マドリード")],
  [t("中国"), t("北京")], [t("韓国"), t("ソウル")], [t("アメリカ"), t("ワシントンD.C.")], [t("カナダ"), t("オタワ")], [t("ブラジル"), t("ブラジリア")],
  [t("オーストラリア"), t("キャンベラ")], [t("インド"), t("ニューデリー")], [t("タイ"), t("バンコク")], [t("ベトナム"), t("ハノイ")], [t("エジプト"), t("カイロ")],
  [t("ロシア"), t("モスクワ")], [t("トルコ"), t("アンカラ")], [t("スイス"), t("ベルン")], [t("オランダ"), t("アムステルダム")], [t("スウェーデン"), t("ストックホルム")],
  [t("ノルウェー"), t("オスロ")], [t("フィンランド"), t("ヘルシンキ")], [t("デンマーク"), t("コペンハーゲン")], [t("ポーランド"), t("ワルシャワ")], [t("ギリシャ"), t("アテネ")],
  [t("ポルトガル"), t("リスボン")], [t("アイルランド"), t("ダブリン")], [t("ニュージーランド"), t("ウェリントン")], [t("南アフリカ"), t("プレトリア")], [t("ケニア"), t("ナイロビ")],
  [t("メキシコ"), t("メキシコシティ")], [t("アルゼンチン"), t("ブエノスアイレス")], [t("ペルー"), t("リマ")], [t("チリ"), t("サンティアゴ")], [t("インドネシア"), t("ジャカルタ")],
  [t("フィリピン"), t("マニラ")], [t("マレーシア"), t("クアラルンプール")], [t("シンガポール"), t("シンガポール")], [t("モンゴル"), t("ウランバートル")], [t("ネパール"), t("カトマンズ")],
];
export function CapitalQuizApp() {
  return <Quiz data={CAPITALS} label={t("世界の首都クイズ")} formatQ={(c) => t("{c}の首都は？", { "c": c })} />;
}

/* ---------------- 周期表 ----------------
 * B05: 原子量・族/周期・状態を追加し、分類/状態フィルタ、クイズモード、
 * お気に入り、2元素の比較、セル拡大、前後/ランダム移動を追加。 */
const CATNAME: Record<string, string> = { a: t("アルカリ金属"), b: t("アルカリ土類金属"), t: t("遷移金属"), p: t("貧金属"), m: t("半金属"), n: t("非金属"), h: t("ハロゲン"), g: t("希ガス"), l: t("ランタノイド"), c: t("アクチノイド"), u: t("不明") };
const CATCOLOR: Record<string, string> = { a: "bg-rose-700", b: "bg-orange-700", t: "bg-amber-700", p: "bg-teal-700", m: "bg-cyan-800", n: "bg-emerald-700", h: "bg-violet-700", g: "bg-indigo-700", l: "bg-pink-800", c: "bg-fuchsia-800", u: "bg-slate-700" };
const ELEMENTS = t("H:水素:n,He:ヘリウム:g,Li:リチウム:a,Be:ベリリウム:b,B:ホウ素:m,C:炭素:n,N:窒素:n,O:酸素:n,F:フッ素:h,Ne:ネオン:g,Na:ナトリウム:a,Mg:マグネシウム:b,Al:アルミニウム:p,Si:ケイ素:m,P:リン:n,S:硫黄:n,Cl:塩素:h,Ar:アルゴン:g,K:カリウム:a,Ca:カルシウム:b,Sc:スカンジウム:t,Ti:チタン:t,V:バナジウム:t,Cr:クロム:t,Mn:マンガン:t,Fe:鉄:t,Co:コバルト:t,Ni:ニッケル:t,Cu:銅:t,Zn:亜鉛:t,Ga:ガリウム:p,Ge:ゲルマニウム:m,As:ヒ素:m,Se:セレン:n,Br:臭素:h,Kr:クリプトン:g,Rb:ルビジウム:a,Sr:ストロンチウム:b,Y:イットリウム:t,Zr:ジルコニウム:t,Nb:ニオブ:t,Mo:モリブデン:t,Tc:テクネチウム:t,Ru:ルテニウム:t,Rh:ロジウム:t,Pd:パラジウム:t,Ag:銀:t,Cd:カドミウム:t,In:インジウム:p,Sn:スズ:p,Sb:アンチモン:m,Te:テルル:m,I:ヨウ素:h,Xe:キセノン:g,Cs:セシウム:a,Ba:バリウム:b,La:ランタン:l,Ce:セリウム:l,Pr:プラセオジム:l,Nd:ネオジム:l,Pm:プロメチウム:l,Sm:サマリウム:l,Eu:ユウロピウム:l,Gd:ガドリニウム:l,Tb:テルビウム:l,Dy:ジスプロシウム:l,Ho:ホルミウム:l,Er:エルビウム:l,Tm:ツリウム:l,Yb:イッテルビウム:l,Lu:ルテチウム:l,Hf:ハフニウム:t,Ta:タンタル:t,W:タングステン:t,Re:レニウム:t,Os:オスミウム:t,Ir:イリジウム:t,Pt:白金:t,Au:金:t,Hg:水銀:t,Tl:タリウム:p,Pb:鉛:p,Bi:ビスマス:p,Po:ポロニウム:p,At:アスタチン:h,Rn:ラドン:g,Fr:フランシウム:a,Ra:ラジウム:b,Ac:アクチニウム:c,Th:トリウム:c,Pa:プロトアクチニウム:c,U:ウラン:c,Np:ネプツニウム:c,Pu:プルトニウム:c,Am:アメリシウム:c,Cm:キュリウム:c,Bk:バークリウム:c,Cf:カリホルニウム:c,Es:アインスタイニウム:c,Fm:フェルミウム:c,Md:メンデレビウム:c,No:ノーベリウム:c,Lr:ローレンシウム:c,Rf:ラザホージウム:t,Db:ドブニウム:t,Sg:シーボーギウム:t,Bh:ボーリウム:t,Hs:ハッシウム:t,Mt:マイトネリウム:u,Ds:ダームスタチウム:u,Rg:レントゲニウム:u,Cn:コペルニシウム:u,Nh:ニホニウム:u,Fl:フレロビウム:u,Mc:モスコビウム:u,Lv:リバモリウム:u,Ts:テネシン:u,Og:オガネソン:u")
  .split(",").map((s, i) => { const [sym, name, cat] = s.split(":"); return { num: i + 1, sym, name, cat }; });
const MASS = [1.008, 4.003, 6.94, 9.012, 10.81, 12.011, 14.007, 15.999, 18.998, 20.18, 22.99, 24.305, 26.982, 28.085, 30.974, 32.06, 35.45, 39.948, 39.098, 40.078, 44.956, 47.867, 50.942, 51.996, 54.938, 55.845, 58.933, 58.693, 63.546, 65.38, 69.723, 72.63, 74.922, 78.971, 79.904, 83.798, 85.468, 87.62, 88.906, 91.224, 92.906, 95.95, 98, 101.07, 102.91, 106.42, 107.87, 112.41, 114.82, 118.71, 121.76, 127.6, 126.9, 131.29, 132.91, 137.33, 138.91, 140.12, 140.91, 144.24, 145, 150.36, 151.96, 157.25, 158.93, 162.5, 164.93, 167.26, 168.93, 173.05, 174.97, 178.49, 180.95, 183.84, 186.21, 190.23, 192.22, 195.08, 196.97, 200.59, 204.38, 207.2, 208.98, 209, 210, 222, 223, 226, 227, 232.04, 231.04, 238.03, 237, 244, 243, 247, 247, 251, 252, 257, 258, 259, 266, 267, 268, 269, 270, 277, 278, 281, 282, 285, 286, 289, 290, 293, 294, 294];
const GAS_SET = new Set([1, 2, 7, 8, 9, 10, 17, 18, 36, 54, 86, 118]);
const LIQ_SET = new Set([35, 80]);
function stateOf(num: number): "g" | "l" | "s" { return GAS_SET.has(num) ? "g" : LIQ_SET.has(num) ? "l" : "s"; }
function posOf(num: number): [number, number] {
  if (num === 1) return [1, 1];
  if (num === 2) return [1, 18];
  if (num <= 4) return [2, num - 2];
  if (num <= 10) return [2, num + 8];
  if (num <= 12) return [3, num - 10];
  if (num <= 18) return [3, num];
  if (num <= 36) return [4, num - 18];
  if (num <= 54) return [5, num - 36];
  if (num <= 56) return [6, num - 54];
  if (num <= 71) return [8, num - 54];
  if (num <= 86) return [6, num - 68];
  if (num <= 88) return [7, num - 86];
  if (num <= 103) return [9, num - 86];
  return [7, num - 100];
}
function groupPeriod(num: number): { group: number | null; period: number } {
  const [row, col] = posOf(num);
  if (row >= 8) return { group: null, period: row - 2 };
  return { group: col, period: row };
}
export function PeriodicTableApp() {
  const phone = usePhoneLayout();
  const [sel, setSel] = useLocal("webos.periodictable.sel.v1", 26);
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState<string | null>(null);
  const [stateFilter, setStateFilter] = useState<"g" | "l" | "s" | null>(null);
  const [big, setBig] = useState(false);
  const [showMass, setShowMass] = useState(false);
  const [favs, setFavs] = useLocal<number[]>("webos.periodictable.favs.v1", []);
  const [favOnly, setFavOnly] = useState(false);
  const [compare, setCompare] = useState<number | null>(null);
  const [quiz, setQuiz] = useState<{ target: number; score: number; total: number; msg: string; streak: number; bestStreak: number } | null>(null);
  const [quizBest, setQuizBest] = useLocal<{ score: number; total: number }>("webos.periodictable.quizbest.v1", { score: 0, total: 0 });
  const el = ELEMENTS[sel - 1];
  const q = query.trim().toLowerCase();
  const hits = q ? ELEMENTS.filter((e) => e.name.includes(query.trim()) || e.sym.toLowerCase().includes(q) || String(e.num) === query.trim()).slice(0, 8) : [];
  const dimmed = (e: (typeof ELEMENTS)[number]) =>
    (catFilter !== null && e.cat !== catFilter) || (stateFilter !== null && stateOf(e.num) !== stateFilter) || (favOnly && !favs.includes(e.num));
  const quizClick = (num: number) => {
    if (!quiz) { setSel(num); return; }
    if (num === quiz.target) {
      const nt = quiz.total + 1;
      const streak = quiz.streak + 1;
      setQuiz({ target: ELEMENTS[Math.floor(Math.random() * ELEMENTS.length)].num, score: quiz.score + 1, total: nt, msg: t("正解！"), streak, bestStreak: Math.max(quiz.bestStreak, streak) });
    } else {
      setQuiz({ ...quiz, total: quiz.total + 1, streak: 0, msg: t("それは {name} です", { "name": ELEMENTS[num - 1].name }) });
    }
  };
  const endQuiz = () => {
    if (quiz && quiz.total > 0 && quiz.score > quizBest.score) setQuizBest({ score: quiz.score, total: quiz.total });
    setQuiz(null);
  };
  const detail = (e: (typeof ELEMENTS)[number]) => {
    const gp = groupPeriod(e.num);
    return (
      <div className="flex-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-sm">
        <span className="font-mono text-2xl font-bold">{e.sym}</span>
        <span className="ml-2 text-lg">{e.name}</span>
        <div className="mt-1 text-slate-500 dark:text-slate-400">
          {t("原子番号")}{e.num}／{CATNAME[e.cat]}／{t("原子量")} {MASS[e.num - 1]}／{gp.group ? t("{g}族", { "g": gp.group }) : t("fブロック")}・{t("{p}周期", { "p": gp.period })}／{stateOf(e.num) === "g" ? t("気体") : stateOf(e.num) === "l" ? t("液体") : t("固体")}
        </div>
      </div>
    );
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("元素周期表")} />
      <div className="flex flex-wrap items-center gap-2">
        <input className={IN} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("元素名・記号・番号で検索（例：鉄、Fe、26）")} />
        {hits.map((e) => (
          <button key={e.num} className={BTN2} onClick={() => { setSel(e.num); setQuery(""); }}>{e.num} {e.sym} {e.name}</button>
        ))}
        {query.trim() && hits.length === 0 && <span className="text-xs text-amber-300">{t("見つかりませんでした")}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button className={quiz ? BTN2 : BTN} onClick={() => (quiz ? endQuiz() : setQuiz({ target: ELEMENTS[Math.floor(Math.random() * ELEMENTS.length)].num, score: 0, total: 0, msg: "", streak: 0, bestStreak: 0 }))}>
          {quiz ? t("クイズをやめる") : <I18nText jp={"元素クイズ"} />}
        </button>
        {quiz && <span>{t("「{name}」はどこ？", { "name": ELEMENTS[quiz.target - 1].name })} {t("スコア")}{quiz.score} / {quiz.total} {quiz.msg}{quiz.streak >= 2 ? ` 🔥 ${quiz.streak}${t("連続正解")}` : ""}{quiz.bestStreak >= 2 ? `（${t("最長")} ${quiz.bestStreak}）` : ""}</span>}
        {!quiz && quizBest.total > 0 && <span className="text-slate-500 dark:text-slate-400">{t("クイズベスト")}: {quizBest.score} / {quizBest.total}（{Math.round((quizBest.score / quizBest.total) * 100)}%）</span>}
        <label className="flex items-center gap-1 text-slate-600 dark:text-slate-300"><Switch checked={big} onChange={(v) => setBig(v)} label={t("セルを大きく")} />{t("セルを大きく")}</label>
        <label className="flex items-center gap-1 text-slate-600 dark:text-slate-300"><Switch checked={showMass} onChange={(v) => setShowMass(v)} label={t("原子量を表示")} />{t("原子量を表示")}</label>
        <label className="flex items-center gap-1 text-slate-600 dark:text-slate-300"><Switch checked={favOnly} onChange={(v) => setFavOnly(v)} label={t("お気に入り")} />{t("お気に入り")}（{favs.length}）</label>
        <select className={SEL} value={stateFilter ?? ""} onChange={(e) => setStateFilter((e.target.value || null) as "g" | "l" | "s" | null)}>
          <option value="">{t("状態：すべて")}</option>
          <option value="s">{t("固体")}</option><option value="l">{t("液体")}</option><option value="g">{t("気体")}</option>
        </select>
        {(catFilter || stateFilter || favOnly) && <button className={BTN2} onClick={() => { setCatFilter(null); setStateFilter(null); setFavOnly(false); }}>{t("フィルタ解除")}</button>}
      </div>
      {phone && <p className="text-xs text-slate-500">{t("表は横スクロールできます。セルをタップすると下に詳細が出ます。")}</p>}
      <div className="overflow-x-auto phone-scroll-x">
        <div className={`grid gap-0.5 tap-dense ${phone || big ? "min-w-[900px]" : "min-w-[680px]"}`} style={{ gridTemplateColumns: "repeat(18, minmax(0,1fr))" }}>
          {ELEMENTS.map((e) => {
            const [row, col] = posOf(e.num);
            return (
              <button key={e.num} onClick={() => quizClick(e.num)} title={`${e.num} ${e.name}`}
                className={`${CATCOLOR[e.cat]} rounded-sm ${big ? "py-2" : "py-1"} text-center font-mono ${big ? "text-xs" : "text-[10px]"} leading-tight ${sel === e.num ? "ring-2 ring-white" : ""} ${dimmed(e) ? "opacity-25" : ""} ${quiz && quiz.target === e.num && quiz.msg.startsWith("⭕") ? "" : ""}`}
                style={{ gridRow: row, gridColumn: col }}>
                <div className="text-[8px] opacity-75">{e.num}</div>{e.sym}
                {showMass && <div className="text-[8px] opacity-75">{MASS[e.num - 1]}</div>}
                {favs.includes(e.num) && <div className="text-[8px] text-amber-300"><LucideGlyph name="star" size={8} /></div>}
              </button>
            );
          })}
          <div className="rounded-sm bg-pink-900/50 py-1 text-center text-[9px]" style={{ gridRow: 6, gridColumn: 3 }}>57-71</div>
          <div className="rounded-sm bg-fuchsia-900/50 py-1 text-center text-[9px]" style={{ gridRow: 7, gridColumn: 3 }}>89-103</div>
        </div>
      </div>
      <div className="flex flex-col gap-2 md:flex-row">
        {detail(el)}
        {compare !== null && compare !== sel && detail(ELEMENTS[compare - 1])}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN2} onClick={() => setSel((s) => Math.max(1, s - 1))}>{t("← 前の元素")}</button>
        <button className={BTN2} onClick={() => setSel((s) => Math.min(118, s + 1))}>{t("次の元素 →")}</button>
        <button className={BTN2} onClick={() => setSel(1 + Math.floor(Math.random() * 118))}>{<I18nText jp={"ランダム"} />}</button>
        <button className={BTN2} onClick={() => setFavs((f) => (f.includes(sel) ? f.filter((x) => x !== sel) : [...f, sel]))}>
          {favs.includes(sel) ? <I18nText jp={"お気に入り解除"} /> : <I18nText jp={"お気に入りに追加"} />}
        </button>
        <button className={BTN2} onClick={() => setCompare(sel)}>{t("比較にセット")}</button>
        {compare !== null && <button className={BTN2} onClick={() => setCompare(null)}>{t("比較を消す")}</button>}
      </div>
      {favs.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 text-sm">
          <span className="text-slate-500 dark:text-slate-400">{t("お気に入り")}:</span>
          {favs.map((n) => (
            <button key={n} className={BTN2} onClick={() => setSel(n)}>{ELEMENTS[n - 1].sym} {ELEMENTS[n - 1].name}</button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-1 text-[10px]">
        {Object.entries(CATNAME).map(([k, v]) => (
          <button key={k} className={`${CATCOLOR[k]} rounded px-1.5 py-0.5 ${catFilter === k ? "ring-2 ring-white" : ""}`} onClick={() => setCatFilter((f) => (f === k ? null : k))}>{v}</button>
        ))}
      </div>
    </div>
  );
}

/* ---------------- タイピングテスト ----------------
 * B05: カスタム文、60秒タイムアタック、リアルタイム速度、苦手文字、
 * 履歴、ランダム出題、進捗・残り表示、結果コピーを追加。 */
const SENTENCES = [
  "The quick brown fox jumps over the lazy dog.",
  "Programming is the art of telling a computer what to do.",
  "Practice makes perfect, so keep typing every day.",
  "A journey of a thousand miles begins with a single step.",
  "Technology connects people across the whole world.",
  t("あしたは こうえんで ともだちと あそびます。"),
  t("にほんごの れんしゅうは まいにち つづけることが たいせつです。"),
];
const isJa = (s: string) => /[぀-ヿ]/.test(s);
interface TypingHist { at: number; label: string; speed: number; acc: number }
export function TypingTestApp() {
  const [custom, setCustom] = useLocal<string[]>("webos.typing.custom.v1", []);
  const [newSentence, setNewSentence] = useState("");
  const allSentences = useMemo(() => [...SENTENCES, ...custom], [custom]);
  const [target, setTarget] = useState(SENTENCES[0]);
  const [mode, setMode] = useState<"exact" | "time">("exact");
  const [inp, setInp] = useState("");
  const [startAt, setStartAt] = useState<number | null>(null);
  const [nowTs, setNowTs] = useState(0);
  const [done, setDone] = useState<{ wpm: number; acc: number } | null>(null);
  const [bests, setBests] = useLocal<Record<string, number>>("webos.typing.best.v1", {});
  const [history, setHistory] = useLocal<TypingHist[]>("webos.typing.history.v1", []);
  const [tally, setTally] = useState<Record<string, number>>({});
  const [timeBank, setTimeBank] = useState({ chars: 0, correct: 0, typed: 0 });
  const [timeLeft, setTimeLeft] = useState(60);
  const [copied, setCopied] = useState("");
  const [customCopied, setCustomCopied] = useState("");
  const best = bests[target] ?? 0;
  const elapsedSec = startAt ? Math.max(0, (nowTs - startAt) / 1000) : 0;

  useEffect(() => {
    if (startAt === null || done) return;
    const iv = window.setInterval(() => setNowTs(Date.now()), 250);
    return () => window.clearInterval(iv);
  }, [startAt, done]);
  useEffect(() => {
    if (mode !== "time" || startAt === null || done) return;
    setTimeLeft(Math.max(0, 60 - Math.floor(elapsedSec)));
    if (elapsedSec >= 60) {
      const totalCorrect = timeBank.correct + inp.split("").filter((c, i) => c === target[i]).length;
      const totalTyped = timeBank.typed + inp.length;
      const speed = totalCorrect;
      const acc = totalTyped ? Math.round((totalCorrect / totalTyped) * 100) : 100;
      setDone({ wpm: speed, acc });
      setHistory((h) => [{ at: Date.now(), label: t("60秒タイムアタック"), speed, acc }, ...h].slice(0, 10));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nowTs, mode]);

  const recordExact = (speed: number) => {
    setHistory((h) => [{ at: Date.now(), label: target.slice(0, 14), speed, acc: 100 }, ...h].slice(0, 10));
  };
  const onType = (v: string) => {
    if (done) return;
    if (startAt === null && v.length > 0) { setStartAt(Date.now()); setNowTs(Date.now()); }
    // 苦手文字の集計：新しく打った1文字だけを数える
    if (v.length === inp.length + 1) {
      const i = v.length - 1;
      if (target[i] !== undefined && v[i] !== target[i]) setTally((tp) => ({ ...tp, [target[i]]: (tp[target[i]] ?? 0) + 1 }));
    }
    setInp(v);
    if (v === target) {
      if (mode === "time") {
        setTimeBank((b) => ({ chars: b.chars + target.length, correct: b.correct + target.length, typed: b.typed + target.length }));
        const others = allSentences.filter((s) => s !== target);
        setTarget(others[Math.floor(Math.random() * others.length)] ?? target);
        setInp("");
        return;
      }
      const started = startAt ?? Date.now();
      const mins = Math.max((Date.now() - started) / 60000, 1 / 60);
      const wpm = isJa(target) ? Math.round(target.length / mins) : Math.round(target.split(" ").length / mins);
      const score = Number.isFinite(wpm) ? wpm : 0;
      setDone({ wpm: score, acc: 100 });
      if (score > (bests[target] ?? 0)) setBests((p) => ({ ...p, [target]: score }));
      recordExact(score);
    }
  };
  const accNow = inp.length ? Math.round((inp.split("").filter((c, i) => c === target[i]).length / inp.length) * 100) : 100;
  const liveSpeed = elapsedSec > 2 ? Math.round(((timeBank.correct + inp.split("").filter((c, i) => c === target[i]).length) / elapsedSec) * 60) : 0;
  const reset = (s: string) => { setTarget(s); setInp(""); setStartAt(null); setDone(null); setTally({}); setTimeBank({ chars: 0, correct: 0, typed: 0 }); setTimeLeft(60); };
  const topMiss = Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const resultText = done ? t("タイピング結果：{wpm} {unit}／正確さ {acc}%", { "wpm": done.wpm, "unit": mode === "time" || isJa(target) ? t("文字/分") : "WPM", "acc": done.acc }) : "";
  return (
    <div className={ROOT}>
      <AppHeader title={t("タイピングテスト")} />
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={mode} onChange={(v) => { const m = v as typeof mode; setMode(m); reset(target); }} items={[{ value: "exact", label: t("正確入力モード") }, { value: "time", label: t("60秒タイムアタック") }]} />
        <button className={BTN2} onClick={() => reset(allSentences[Math.floor(Math.random() * allSentences.length)])}>{<I18nText jp={"ランダムな文"} />}</button>
        <button className={BTN2} onClick={() => { setMode("exact"); reset(allSentences[Math.floor(Date.now() / 86400000) % allSentences.length]); }}>{<I18nText jp={"今日のチャレンジ"} />}</button>
        {target === allSentences[Math.floor(Date.now() / 86400000) % allSentences.length] && mode === "exact" && <span className="text-sm text-amber-300">{<I18nText jp={"今日のチャレンジ"} />}</span>}
        {mode === "time" && startAt !== null && !done && <span className="font-mono">{t("残り")}{timeLeft} {t("秒")}</span>}
      </div>
      <div className="flex flex-wrap gap-1">
        {allSentences.map((s, i) => <button key={i} className={target === s ? BTN : BTN2} onClick={() => reset(s)}>{t("文")}{i + 1}</button>)}
      </div>
      <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3 font-mono text-lg leading-relaxed">
        {target.split("").map((c, i) => (
          <span key={i} className={i < inp.length ? (inp[i] === c ? "text-emerald-300" : "bg-rose-600 text-white") : "text-slate-500 dark:text-slate-400"}>{c}</span>
        ))}
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className="h-full bg-sky-500 transition-all" style={{ width: `${target.length ? (inp.length / target.length) * 100 : 0}%` }} />
      </div>
      <input className={`${IN} font-mono`} value={inp} onChange={(e) => onType(e.target.value)} placeholder={t("ここにタイプ（正確に入力すると完了）")} disabled={!!done} />
      <div className="grid grid-cols-3 gap-2">
        <Stat label={t("正確さ")} value={`${accNow}%`} />
        <Stat label={mode === "time" ? t("速度（文字/分）") : t("経過時間")} value={mode === "time" ? String(liveSpeed) : `${Math.floor(elapsedSec)}${t("秒")}`} />
        <Stat label={t("残り")} value={t("{n} 文字", { "n": Math.max(0, target.length - inp.length) })} sub={best > 0 ? `${t("この文のベスト：")}${best} ${isJa(target) ? t("文字/分") : "WPM"}` : undefined} />
      </div>
      {topMiss.length > 0 && <p className="text-sm text-amber-300">{t("苦手な文字")}: {topMiss.map(([c, n]) => `「${c}」×${n}`).join("、")}</p>}
      {topMiss.length > 0 && (
        <div>
          <button className={BTN2} onClick={() => {
            const chars = topMiss.map(([c]) => c);
            const withSentence = allSentences.find((s) => chars.some((c) => s.includes(c)));
            const drill = (chars.map((c) => `${c}${c}${c}${c}`).join(" ") + " " + chars.join("") + (withSentence ? " " + withSentence : "")).trim();
            setMode("exact");
            reset(drill);
          }}>{<I18nText jp={"苦手文字ドリル"} />}</button>
        </div>
      )}
      {done && (
        <Section title={t("結果")}>
          <p className="text-lg text-emerald-300">{t("完了！")}{done.wpm} {mode === "time" || isJa(target) ? t("文字/分") : "WPM"}／{t("正確さ")} {done.acc}%{mode === "exact" && done.wpm >= best && best > 0 ? <I18nText jp={"ベスト更新！"} /> : ""}</p>
          <div>
            <button className={BTN2} onClick={() => { void copyText(resultText).then((ok) => setCopied(ok ? t("コピーしました") : t("コピーに失敗しました"))); }}>{<I18nText jp={"結果をコピー"} />}</button>
            {copied && <span className="ml-2 text-sm text-emerald-300">{copied}</span>}
          </div>
        </Section>
      )}
      <Section title={t("自分の文を追加")}>
        <div className="flex flex-wrap gap-2">
          <input className={IN} value={newSentence} onChange={(e) => setNewSentence(e.target.value)} placeholder={t("練習したい文を入力")} />
          <button className={BTN2} onClick={() => { if (newSentence.trim()) { setCustom((c) => [...c, newSentence.trim()]); setNewSentence(""); } }}>{t("追加")}</button>
        </div>
        {custom.length > 0 && (
          <div className="flex flex-col gap-1 text-sm">
            {custom.map((s, i) => (
              <div key={i} className="flex items-center gap-2 rounded bg-slate-100 dark:bg-slate-900 px-2 py-1">
                <span className="flex-1 truncate">{s}</span>
                <button className="text-sky-300" onClick={() => { void copyText(s).then((ok) => setCustomCopied(ok ? t("コピーしました") : t("コピーに失敗しました"))); }}><LucideGlyph name="copy" size={13} /></button>
                <button className="text-rose-400" onClick={() => setCustom((c) => c.filter((_, x) => x !== i))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
            {customCopied && <span className="text-sm text-emerald-300">{customCopied}</span>}
          </div>
        )}
      </Section>
      {history.length > 0 && (
        <Section title={t("最近の記録")}>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <span>{t("{n} 回", { "n": history.length })}</span>
            <span>{t("ベスト")}: {Math.max(...history.map((h) => h.speed))}</span>
            <span>{t("平均正確さ")}: {Math.round(history.reduce((a, h) => a + h.acc, 0) / history.length)}%</span>
            <button className={BTN2} onClick={() => setHistory([])}>{t("履歴を全て消す")}</button>
          </div>
          <div className="flex flex-col gap-1 text-sm text-slate-600 dark:text-slate-300">
            {history.map((h, i) => (
              <div key={i} className="flex items-center justify-between gap-2 rounded bg-slate-100 dark:bg-slate-900 px-2 py-1">
                <span>{new Date(h.at).toLocaleDateString()} {h.label}</span>
                <span className="flex items-center gap-2">
                  <span>{h.speed}／{h.acc}%</span>
                  <button className="text-rose-400" onClick={() => setHistory((hs) => hs.filter((_, x) => x !== i))}><LucideGlyph name="x" size={13} /></button>
                </span>
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}
