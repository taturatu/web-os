import { useEffect, useMemo, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { AppHeader, BTN, BTN2, CARD as KIT_CARD, H, IN, LBL, ROOT, SECT as KIT_SECT, Switch, Tabs, useLocal, beep } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-newlearn";

/* 学習・クイズのアプリ20本（400本化バッチ 2026-11-30）。
   B16 改修（2026-12-01）：デザイン刷新（アプリ別アクセント色ヘッダー／KPIカード／セクション構成）＋
   クイズ共通エンジンに12機能（出題数の選択・制限時間・ヒント・間違えた問題の復習・苦手問題・
   学習の履歴・CSV書き出し・進捗と連続正解・ランク判定・効果音の切替・途中保存と再開・問題一覧）を追加。
   単語帳とそろばんは個別に12機能を追加。既存の保存キー（webos.learn.*）は形式不変で維持し、
   追加分は新規キー webos.newlearn.* のみ。
   クイズ問題データ（問題文・選択肢）は日本語データとして保持し、UI文言のみ t() 化している。 */

/* D16: local CARD/SECT now alias the shared WebUI kit (light/dark). */
const CARD = KIT_CARD;
const SECT = KIT_SECT;

/* アプリ別アクセント色（ヘッダーのアイコンチップ） */
const ACC: Record<string, string> = {
  yojijukugo: "bg-red-500/20 ring-red-400/40",
  kokugo: "bg-orange-500/20 ring-orange-400/40",
  kotowaza: "bg-amber-500/20 ring-amber-400/40",
  historyquiz: "bg-yellow-500/20 ring-yellow-400/40",
  flagquiz: "bg-lime-500/20 ring-lime-400/40",
  sciencequiz: "bg-emerald-500/20 ring-emerald-400/40",
  mathword: "bg-teal-500/20 ring-teal-400/40",
  phrasal: "bg-cyan-500/20 ring-cyan-400/40",
  vocablog: "bg-sky-500/20 ring-sky-400/40",
  soroban: "bg-amber-500/20 ring-amber-400/40",
  clockread: "bg-blue-500/20 ring-blue-400/40",
  moneyquiz: "bg-yellow-500/20 ring-yellow-400/40",
  trafficquiz: "bg-rose-500/20 ring-rose-400/40",
  musictheory: "bg-violet-500/20 ring-violet-400/40",
  chemquiz: "bg-fuchsia-500/20 ring-fuchsia-400/40",
  spacequiz: "bg-indigo-500/20 ring-indigo-400/40",
  artquiz: "bg-pink-500/20 ring-pink-400/40",
  sportsquiz: "bg-green-500/20 ring-green-400/40",
  itquiz: "bg-slate-400/20 ring-slate-300/40",
  safetyquiz: "bg-orange-500/20 ring-orange-400/40",
};

/* D16: header is the kit AppHeader — no emoji icon tile (id/icon kept
   in the signature so existing call sites stay untouched). */
function Head({ title }: { id: string; icon: string; title: string }) {
  return <AppHeader title={title} />;
}
function Kpi({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-[4.5rem] flex-1 rounded-xl bg-white px-2 py-1.5 text-center shadow-sm ring-1 ring-slate-200 dark:bg-slate-800/60 dark:shadow-none dark:ring-slate-700">
      <div className="text-[10px] leading-tight text-slate-500 dark:text-slate-400">{k}</div>
      <div className="font-mono text-sm font-semibold leading-tight tabular-nums">{v}</div>
    </div>
  );
}
const dstr = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dtstr = (): string => {
  const d = new Date();
  return `${dstr(d)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
function saveTextFile(name: string, text: string) {
  try {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch { /* download unavailable */ }
}
const csvCell = (s: string): string => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const toCsv = (rows: string[][]): string => rows.map((r) => r.map(csvCell).join(",")).join("\n");

/* 効果音（パック共通設定） */
function useSound(): [boolean, (v: boolean) => void] {
  return useLocal("webos.newlearn.sound.v1", true);
}
function sfx(on: boolean, ok: boolean) {
  if (!on) return;
  if (ok) { beep(880, 0.12); beep(1320, 0.15, "sine", 0.15, 0.1); }
  else beep(220, 0.25, "sawtooth", 0.08);
}

export type QuizQ = {
  q: string;
  choices: string[];
  a: number;
  ex?: string;
  sign?: string;
  clock?: { h: number; m: number };
  money?: [number, number][];
};
const qq = (q: string, choices: string[], a: number, ex?: string): QuizQ => ({ q, choices, a, ex });
const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
/* 再開後も選択肢の並びを再現するためのシード付きシャッフル */
const shuffleSeeded = <T,>(arr: T[], seed: number): T[] => {
  const a = [...arr];
  let s = seed >>> 0 || 1;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/* ---------------- 交通標識の描画 ---------------- */
const SIGN_ART: Record<string, { shape: string; bg: string; fg: string; label: string }> = {
  stop: { shape: "tri", bg: "#dc2626", fg: "#fff", label: "止まれ" },
  slow: { shape: "tri", bg: "#f8fafc", fg: "#dc2626", label: "徐行" },
  oneway: { shape: "circle", bg: "#2563eb", fg: "#fff", label: "→" },
  crosswalk: { shape: "rect", bg: "#2563eb", fg: "#fff", label: "🚶" },
  nopark: { shape: "circle", bg: "#2563eb", fg: "#fff", label: "P" },
  speed50: { shape: "circle", bg: "#f8fafc", fg: "#111827", label: "50" },
  nocar: { shape: "circle", bg: "#dc2626", fg: "#fff", label: "🚗" },
  noright: { shape: "circle", bg: "#2563eb", fg: "#fff", label: "↱" },
  noentry: { shape: "circle", bg: "#dc2626", fg: "#fff", label: "―" },
  school: { shape: "diamond", bg: "#facc15", fg: "#111827", label: "🏫" },
  curve: { shape: "diamond", bg: "#facc15", fg: "#111827", label: "↷" },
  slippery: { shape: "diamond", bg: "#facc15", fg: "#111827", label: "💧" },
  railroad: { shape: "diamond", bg: "#facc15", fg: "#111827", label: "🚃" },
  merge: { shape: "diamond", bg: "#facc15", fg: "#111827", label: "⤵" },
  steep: { shape: "diamond", bg: "#facc15", fg: "#111827", label: "⛰" },
};
function SignArt({ k }: { k: string }) {
  const s = SIGN_ART[k] ?? SIGN_ART.stop;
  return (
    <svg viewBox="0 0 120 110" className="mx-auto h-28 w-32">
      {s.shape === "tri" && <polygon points="60,6 114,102 6,102" fill={s.bg} stroke="#dc2626" strokeWidth="5" />}
      {s.shape === "circle" && <circle cx="60" cy="55" r="48" fill={s.bg} stroke={k === "speed50" ? "#dc2626" : "#e2e8f0"} strokeWidth="6" />}
      {s.shape === "diamond" && <polygon points="60,4 116,55 60,106 4,55" fill={s.bg} stroke="#a16207" strokeWidth="3" />}
      {s.shape === "rect" && <rect x="12" y="8" width="96" height="94" rx="10" fill={s.bg} stroke="#e2e8f0" strokeWidth="4" />}
      {k === "nopark" && <line x1="25" y1="90" x2="95" y2="20" stroke="#dc2626" strokeWidth="8" />}
      {k === "noright" && <line x1="25" y1="90" x2="95" y2="20" stroke="#dc2626" strokeWidth="8" />}
      <text x="60" y={s.shape === "tri" ? 82 : 68} textAnchor="middle" fontSize={s.label.length > 2 ? 17 : 26} fontWeight="bold" fill={s.fg}>{s.label}</text>
    </svg>
  );
}
/* ---------------- アナログ時計の描画 ---------------- */
function ClockFace({ h, m }: { h: number; m: number }) {
  const ma = (m / 60) * 360;
  const ha = (((h % 12) + m / 60) / 12) * 360;
  const pt = (ang: number, len: number) => {
    const r = ((ang - 90) * Math.PI) / 180;
    return [60 + len * Math.cos(r), 60 + len * Math.sin(r)] as const;
  };
  const [hx, hy] = pt(ha, 30);
  const [mx, my] = pt(ma, 46);
  return (
    <svg viewBox="0 0 120 120" className="mx-auto h-44 w-44">
      <circle cx="60" cy="60" r="56" fill="#f8fafc" stroke="#334155" strokeWidth="4" />
      {Array.from({ length: 12 }, (_, i) => {
        const [x, y] = pt(i * 30, 47);
        return <text key={i} x={x} y={y + 4} textAnchor="middle" fontSize="11" fontWeight="bold" fill="#111827">{i === 0 ? 12 : i}</text>;
      })}
      <line x1="60" y1="60" x2={hx} y2={hy} stroke="#111827" strokeWidth="6" strokeLinecap="round" />
      <line x1="60" y1="60" x2={mx} y2={my} stroke="#2563eb" strokeWidth="4" strokeLinecap="round" />
      <circle cx="60" cy="60" r="4" fill="#111827" />
    </svg>
  );
}
/* ---------------- 共通クイズエンジン（B16で12機能を追加） ----------------
   1. 出題数の選択（5問／10問／全問） 2. 制限時間モード（15秒／30秒、時間切れは不正解）
   3. ヒント（選択肢を2つ消す、1問に1回） 4. 間違えた問題の復習モード
   5. 苦手問題モード（過去に間違えた問題を端末に記録して再出題）
   6. 学習の履歴（挑戦回数・平均スコア・ベスト） 7. 履歴のCSV書き出し
   8. 進捗バーと連続正解の表示 9. 結果のランク判定（S／A／B／C）
   10. 効果音のオン・オフ 11. 途中保存と再開 12. 問題一覧（検索つき） */
type QuizMode = "normal" | "review" | "weak";
type HistItem = { at: string; mode: string; score: number; total: number };
type ResumeState = {
  sig: string; mode: QuizMode; order: number[]; pos: number; score: number;
  misses: number[]; streak: number; bestStreak: number; hints: number;
  timeLimit: number; seed: number; picked: number | null; hidden: number[]; hintOn: boolean;
};

export function Quiz({ id, icon, title, questions }: { id: string; icon: string; title: string; questions: QuizQ[] }) {
  const [best, setBest] = useLocal(`webos.learn.${id}.best.v1`, 0);
  const [settings, setSettings] = useLocal(`webos.newlearn.${id}.settings.v1`, { count: 0, timeLimit: 0 });
  const [history, setHistory] = useLocal<HistItem[]>(`webos.newlearn.${id}.history.v1`, []);
  const [weak, setWeak] = useLocal<string[]>(`webos.newlearn.${id}.weak.v1`, []);
  const [resume, setResume] = useLocal<ResumeState | null>(`webos.newlearn.${id}.resume.v1`, null);
  const [sound, setSound] = useSound();
  const [phase, setPhase] = useState<"start" | "play" | "result" | "list">("start");
  const [mode, setMode] = useState<QuizMode>("normal");
  const [order, setOrder] = useState<number[]>([]);
  const [pos, setPos] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [misses, setMisses] = useState<number[]>([]);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintOn, setHintOn] = useState(false);
  const [hidden, setHidden] = useState<number[]>([]);
  const [tl, setTl] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);
  const [armedPos, setArmedPos] = useState(-1);
  const [seedQ, setSeedQ] = useState(1);
  const [listQuery, setListQuery] = useState("");
  const [listWeakOnly, setListWeakOnly] = useState(false);

  const sig = `${questions.length}|${questions[0]?.q ?? ""}|${questions[questions.length - 1]?.q ?? ""}`;
  const done = phase === "result";
  const cur: QuizQ | null = (phase === "play" || phase === "result") && pos < order.length ? questions[order[pos]] : null;
  const choices = useMemo(
    () => (cur ? shuffleSeeded(cur.choices.map((c, i) => ({ c, ok: i === cur.a })), seedQ * 1000 + order[pos] * 31 + 7) : []),
    [cur, seedQ, order, pos],
  );
  const weakIdxs = useMemo(
    () => questions.map((q, i) => (weak.includes(q.q) ? i : -1)).filter((i) => i >= 0),
    [questions, weak],
  );
  const canResume = !!resume && resume.sig === sig && resume.pos < resume.order.length;
  const avgScore = history.length ? Math.round((history.reduce((s, h) => s + h.score, 0) / history.length) * 10) / 10 : 0;
  const modeLabel = (m: string) => (m === "review" ? t("復習") : m === "weak" ? t("苦手問題") : t("通常"));

  /* 制限時間のカウントダウン */
  useEffect(() => {
    if (phase !== "play" || picked !== null || tl <= 0) return;
    setTimeLeft(tl);
    setArmedPos(pos);
    const iv = setInterval(() => setTimeLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(iv);
  }, [phase, pos, tl, picked]);
  useEffect(() => {
    if (phase === "play" && picked === null && tl > 0 && armedPos === pos && timeLeft === 0) {
      setPicked(-2);
      registerWrong();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft]);

  /* 途中保存（再開用） */
  useEffect(() => {
    if (phase !== "play") return;
    setResume({ sig, mode, order, pos, score, misses, streak, bestStreak, hints: hintsUsed, timeLimit: tl, seed: seedQ, picked, hidden, hintOn });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, pos, score, misses, streak, hintsUsed, picked, hidden, hintOn]);

  const registerWrong = () => {
    if (!cur) return;
    setStreak(0);
    setMisses((m) => (m.includes(order[pos]) ? m : [...m, order[pos]]));
    setWeak((w) => (w.includes(cur.q) ? w : [...w, cur.q]));
  };
  const pick = (i: number) => {
    if (picked !== null || !cur) return;
    setPicked(i);
    if (choices[i].ok) {
      setScore((s) => s + 1);
      const ns = streak + 1;
      setStreak(ns);
      setBestStreak((b) => Math.max(b, ns));
      setWeak((w) => w.filter((x) => x !== cur.q));
      sfx(sound, true);
    } else {
      registerWrong();
      sfx(sound, false);
    }
  };
  const useHint = () => {
    if (picked !== null || hintOn || !cur) return;
    const wrong = choices.map((c, i) => i).filter((i) => !choices[i].ok && !hidden.includes(i));
    setHidden((h) => [...h, ...shuffle(wrong).slice(0, 2)]);
    setHintOn(true);
    setHintsUsed((n) => n + 1);
  };
  const finish = () => {
    if (mode === "normal" && score > best) setBest(score);
    setHistory((h) => [{ at: dtstr(), mode, score, total: order.length }, ...h].slice(0, 50));
    setResume(null);
    setPhase("result");
  };
  const next = () => {
    if (pos + 1 >= order.length) { finish(); return; }
    setPos(pos + 1);
    setPicked(null);
    setHintOn(false);
    setHidden([]);
  };
  const start = (m: QuizMode, fromMisses?: number[]) => {
    let idxs: number[];
    if (m === "review") idxs = shuffle(fromMisses ?? misses);
    else if (m === "weak") idxs = shuffle(weakIdxs);
    else {
      idxs = shuffle(questions.map((_, i) => i));
      if (settings.count > 0) idxs = idxs.slice(0, settings.count);
    }
    if (!idxs.length) return;
    setMode(m);
    setOrder(idxs);
    setPos(0);
    setScore(0);
    setStreak(0);
    setBestStreak(0);
    setMisses([]);
    setHintsUsed(0);
    setPicked(null);
    setHintOn(false);
    setHidden([]);
    setSeedQ(Math.floor(Math.random() * 100000) + 1);
    setTl(m === "normal" ? settings.timeLimit : 0);
    setPhase("play");
  };
  const resumeSession = () => {
    if (!resume || resume.sig !== sig) return;
    setMode(resume.mode);
    setOrder(resume.order);
    setPos(resume.pos);
    setScore(resume.score);
    setMisses(resume.misses);
    setStreak(resume.streak);
    setBestStreak(resume.bestStreak);
    setHintsUsed(resume.hints);
    setTl(resume.timeLimit);
    setSeedQ(resume.seed);
    setPicked(resume.picked);
    setHidden(resume.hidden);
    setHintOn(resume.hintOn);
    setPhase("play");
  };
  const quit = () => { setPhase("start"); };
  const exportCsv = () => {
    const rows = [[t("日付"), t("モード"), t("スコア"), t("問題")],
      ...history.map((h) => [h.at, modeLabel(h.mode), String(h.score), String(h.total)])];
    saveTextFile(`${id}-history.csv`, "\uFEFF" + toCsv(rows));
  };
  const rate = order.length ? score / order.length : 0;
  const rank = rate >= 0.9 ? "S" : rate >= 0.75 ? "A" : rate >= 0.5 ? "B" : "C";
  const listFiltered = questions.filter((q) =>
    (!listWeakOnly || weak.includes(q.q)) &&
    (!listQuery || q.q.includes(listQuery) || q.choices.some((c) => c.includes(listQuery)) || (q.ex ?? "").includes(listQuery)));

  const questionVisual = (q: QuizQ) => (
    <>
      {q.sign && <SignArt k={q.sign} />}
      {q.clock && <ClockFace h={q.clock.h} m={q.clock.m} />}
      {q.money && (
        <div className="mb-2 flex flex-wrap gap-2">
          {q.money.map(([d, c], i) => (
            <span key={i} className="rounded-full bg-amber-500/20 px-3 py-1 font-mono text-sm text-amber-700 ring-1 ring-amber-500/50 dark:text-amber-200">
              {d >= 1000 ? "💴" : "🪙"} {d.toLocaleString()}{t("円")} × {c}
            </span>
          ))}
        </div>
      )}
    </>
  );

  return (
    <div className={ROOT}>
      <Head id={id} icon={icon} title={title} />

      {phase === "start" && (
        <>
          <div className="flex flex-wrap gap-2">
            <Kpi k={t("ベスト")} v={`${best}`} />
            <Kpi k={t("挑戦した回数")} v={`${history.length}`} />
            <Kpi k={t("平均スコア")} v={`${avgScore}`} />
            <Kpi k={t("苦手問題")} v={`${weakIdxs.length}`} />
          </div>
          <div className={CARD + " flex flex-col gap-3"}>
            <div>
              <div className={SECT}>{t("出題数")}</div>
              <div className="mt-1.5">
                <Tabs value={String(settings.count)} onChange={(v) => setSettings({ ...settings, count: Number(v) })} items={[5, 10, 0].map((n) => ({ value: String(n), label: n === 0 ? t("全部") : `${n}${t("問")}` }))} />
              </div>
            </div>
            <div>
              <div className={SECT}>{t("制限時間")}</div>
              <div className="mt-1.5">
                <Tabs value={String(settings.timeLimit)} onChange={(v) => setSettings({ ...settings, timeLimit: Number(v) })} items={[0, 15, 30].map((n) => ({ value: String(n), label: n === 0 ? t("なし") : `${n}${t("秒")}` }))} />
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm"><Switch checked={sound} onChange={setSound} label={t("効果音")} />{t("効果音")}</label>
          </div>
          <div className="flex flex-col gap-2">
            <button className={BTN + " py-2.5 text-base"} onClick={() => start("normal")}><LucideGlyph name="play" size={11} /> {t("クイズをはじめる")}</button>
            {canResume && (
              <button className={BTN2} onClick={resumeSession}><LucideGlyph name="play" size={13} /> {t("前回の続きから")}（{resume!.pos + 1}{t("問目")}）</button>
            )}
            {weakIdxs.length > 0 && (
              <button className={BTN2} onClick={() => start("weak")}><LucideGlyph name="target" size={13} /> {t("苦手問題")}（{weakIdxs.length}{t("問")}）</button>
            )}
            <button className={BTN2} onClick={() => setPhase("list")}><LucideGlyph name="book-open" size={13} /> {t("一覧で学ぶ")}</button>
          </div>
          {history.length > 0 && (
            <div className={CARD}>
              <div className="mb-2 flex items-center justify-between">
                <span className={SECT}>{t("学習の履歴")}</span>
                <span className="flex gap-2">
                  <button className={BTN2} onClick={exportCsv}>{t("CSV書き出し")}</button>
                  <button className={BTN2} onClick={() => setHistory([])}>{t("履歴を消す")}</button>
                </span>
              </div>
              <div className="flex flex-col gap-1">
                {history.slice(0, 8).map((h, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm">
                    <span className="text-xs text-slate-500 dark:text-slate-400">{h.at}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-700/60 text-xs">{modeLabel(h.mode)}</span>
                    <span className="ml-auto font-mono">{h.score} / {h.total}</span>
                    <button className={BTN2} onClick={() => setHistory(history.filter((_, j) => j !== i))}>{t("削除")}</button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {phase === "list" && (
        <>
          <div className="flex items-center gap-2">
            <button className={BTN2} onClick={() => setPhase("start")}>← {t("戻る")}</button>
            <span className={SECT}>{t("問題一覧")}（{listFiltered.length}）</span>
          </div>
          <label className={LBL}>{t("問題を検索")}
            <input className={IN} value={listQuery} onChange={(e) => setListQuery(e.target.value)} />
          </label>
          <label className="flex items-center gap-2 text-sm"><Switch checked={listWeakOnly} onChange={setListWeakOnly} label={t("苦手問題")} />{t("苦手問題")}（{weakIdxs.length}）</label>
          <div className="flex flex-col gap-2">
            {listFiltered.map((q, i) => (
              <div key={i} className={CARD}>
                {questionVisual(q)}
                <div className="text-sm leading-relaxed">{q.q}</div>
                <div className="mt-2 flex flex-col gap-1">
                  {q.choices.map((c, j) => (
                    <div key={j} className={`rounded px-2 py-1 text-sm ${j === q.a ? "bg-emerald-600/25 text-emerald-700 ring-1 ring-emerald-500/40 dark:text-emerald-200" : "bg-slate-500/10 text-slate-600 dark:bg-slate-900/40 dark:text-slate-300"}`}>
                      {j === q.a ? "⭕ " : ""}{c}
                    </div>
                  ))}
                </div>
                {q.ex && <div className="mt-2 text-sm text-slate-600 dark:text-slate-300">{q.ex}</div>}
              </div>
            ))}
            {listFiltered.length === 0 && <div className="text-sm text-slate-500 dark:text-slate-400">{t("見つかりませんでした")}</div>}
          </div>
        </>
      )}

      {phase === "play" && cur && (
        <>
          <div className="flex items-center justify-between text-sm text-slate-500 dark:text-slate-400">
            <span>{mode !== "normal" ? `${modeLabel(mode)}　` : ""}{pos + 1} / {order.length} {t("問目")}</span>
            <span>{t("スコア")}: {score}</span>
          </div>
          <div className="h-2 overflow-hidden rounded bg-slate-200 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
            <div className="h-full bg-sky-500 transition-all" style={{ width: `${((pos + (picked !== null ? 1 : 0)) / order.length) * 100}%` }} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {streak >= 2 && <span className="rounded-full bg-orange-500/20 px-2.5 py-1 text-xs font-semibold text-orange-200 ring-1 ring-orange-400/40"><LucideGlyph name="flame" size={13} /> {streak} {t("連続正解中")}</span>}
            {tl > 0 && picked === null && (
              <span className={`rounded-full px-2.5 py-1 font-mono text-xs ring-1 ${timeLeft <= 5 ? "bg-red-500/20 text-red-700 ring-red-400/40 dark:text-red-200" : "bg-slate-100 text-slate-600 ring-slate-300 dark:bg-slate-700/50 dark:text-slate-200 dark:ring-slate-600"}`}>
                <LucideGlyph name="timer" size={12} /> {t("残り")} {timeLeft} {t("秒")}
              </span>
            )}
            <span className="ml-auto flex gap-2">
              <button className={BTN2} disabled={picked !== null || hintOn} onClick={useHint}><LucideGlyph name="lightbulb" size={13} /> {t("ヒントを使う")}</button>
              <button className={BTN2} onClick={quit}>{t("やめる")}</button>
            </span>
          </div>
          <div className={CARD}>
            {questionVisual(cur)}
            <div className="text-base leading-relaxed">{cur.q}</div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {choices.map((ch, i) => {
              if (hidden.includes(i)) return null;
              let cls = BTN2 + " text-left py-2.5";
              if (picked !== null) {
                if (ch.ok) cls = "rounded-xl bg-emerald-600 px-3 py-2.5 text-left text-sm font-medium text-white";
                else if (i === picked) cls = "rounded-xl bg-red-600 px-3 py-2.5 text-left text-sm font-medium text-white";
                else cls = BTN2 + " text-left py-2.5 opacity-60";
              }
              return <button key={i} className={cls} onClick={() => pick(i)}>{ch.c}</button>;
            })}
          </div>
          {picked !== null && (
            <div className={CARD}>
              {picked === -2 ? (
                <div className="font-semibold text-red-600 dark:text-red-300"><LucideGlyph name="alarm-clock" size={13} /> {t("時間切れ")}</div>
              ) : (
                <div className={choices[picked].ok ? "font-semibold text-emerald-600 dark:text-emerald-300" : "font-semibold text-red-600 dark:text-red-300"}>
                  {choices[picked].ok ? `⭕ ${t("正解！")}` : `❌ ${t("残念、不正解")}`}
                </div>
              )}
              {(picked === -2 || !choices[picked].ok) && <div className="mt-1 text-sm">{t("正解は")}：{cur.choices[cur.a]}</div>}
              {cur.ex && <div className="mt-1 text-sm text-slate-600 dark:text-slate-300">{cur.ex}</div>}
              <button className={BTN + " mt-3"} onClick={next}>{pos + 1 >= order.length ? t("結果を見る") : t("次の問題")}</button>
            </div>
          )}
        </>
      )}

      {done && (
        <>
        <div className={CARD + " flex flex-col items-center gap-3 py-6"}>
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-500/20 font-mono text-3xl font-bold text-amber-200 ring-1 ring-amber-400/50">{rank}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("ランク")}</div>
          <div className="text-lg">{order.length} {t("問中")} {score} {t("問正解")}（{Math.round(rate * 100)}%）</div>
          <div className="flex flex-wrap justify-center gap-2">
            <Kpi k={t("ベスト")} v={`${best}`} />
            <Kpi k={t("連続正解")} v={`${bestStreak}`} />
            <Kpi k={t("ヒント")} v={`${hintsUsed}`} />
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <button className={BTN} onClick={() => start("normal")}>{t("もう一度挑戦")}</button>
            {misses.length > 0 && (
              <button className={BTN} onClick={() => start("review", misses)}><LucideGlyph name="repeat" size={13} /> {t("間違えた問題を復習")}（{misses.length}{t("問")}）</button>
            )}
            <button className={BTN2} onClick={() => setPhase("start")}>{t("戻る")}</button>
          </div>
        </div>
        {misses.length > 0 && (
          <div className={CARD}>
            <div className={SECT + " mb-2"}><LucideGlyph name="repeat" size={13} /> {t("間違えた問題を復習")}（{misses.length}{t("問")}）</div>
            <div className="flex flex-col gap-3">
              {misses.map((mi) => {
                const mq = questions[mi];
                if (!mq) return null;
                return (
                  <div key={mi} className="border-t border-slate-200 pt-2 first:border-t-0 first:pt-0 dark:border-slate-700">
                    {questionVisual(mq)}
                    <div className="text-sm leading-relaxed">{mq.q}</div>
                    <div className="mt-1 text-sm text-emerald-700 dark:text-emerald-300">{t("正解は")}：{mq.choices[mq.a]}</div>
                    {mq.ex && <div className="mt-1 text-sm text-slate-600 dark:text-slate-300">{mq.ex}</div>}
                  </div>
                );
              })}
            </div>
          </div>
        )}
        </>
      )}
    </div>
  );
}

const YOJI: QuizQ[] = [
  qq("一つのことで二つの利益を得ること", ["一石二鳥", "一石二丁", "二兎追う", "一挙両得"], 0),
  qq("一生に一度だけの大切な出会い", ["一期一会", "一期一区", "出会い頭", "一期一遍"], 0),
  qq("古いことを学び直して新しい知識を得ること", ["温故知新", "故新温習", "温新故知", "学故知新"], 0),
  qq("言葉にしなくても心が通じ合うこと", ["以心伝心", "心心伝達", "以心通心", "伝心一致"], 0),
  qq("自分のした悪い行いの報いを自分が受けること", ["自業自得", "自業自受", "自得自業", "因果自得"], 0),
  qq("人それぞれ好みや考え方が違うこと", ["十人十色", "十人十様", "十色十人", "十人各色"], 0),
  qq("めったにない絶好の機会のこと", ["千載一遇", "千載一回", "千回一遇", "一遇千載"], 0),
  qq("あっという間に過ぎ去ることのたとえ、素早く努力すること", ["起死回生", "起生回死", "回生起死", "死起生回"], 0),
  qq("強い者が弱い者を犠牲にして生きること", ["弱肉強食", "弱食強肉", "強肉弱食", "肉弱食強"], 0),
  qq("その場に応じて適切に対応すること", ["臨機応変", "臨変応機", "機臨変応", "応変臨機"], 0),
  qq("失敗を繰り返しながら工夫して進めること", ["試行錯誤", "試行錯綜", "錯誤試行", "試誤行錯"], 0),
  qq("困難な戦いに苦しみながら努力すること", ["悪戦苦闘", "悪闘苦戦", "苦闘悪戦", "悪戦闘苦"], 0),
  qq("飾らず素直で明るい性格のこと", ["天真爛漫", "天真満開", "爛漫天真", "天爛真漫"], 0),
  qq("一度に大きな利益を手に入れること", ["一攫千金", "一獲千金", "一攫万金", "千金一攫"], 0),
  qq("放った矢がすべて的に当たること、予想がことごとく当たること", ["百発百中", "百発全中", "百中百発", "百発必中"], 0),
  qq("周りを敵に囲まれて孤立すること", ["四面楚歌", "四面敵歌", "四囲楚歌", "楚歌四面"], 0),
  qq("一度失敗してもくじけず何度も挑戦すること", ["七転八起", "七転八倒", "八転七起", "七起八転"], 0),
  qq("他人の失敗や言葉を自分の向上の参考にすること", ["他山の石", "他山の玉", "他人の石", "山石の他"], 0),
];
const KANYO: QuizQ[] = [
  qq("「頭が上がらない」の意味は？", ["相手に恩や借りがあり逆らえない", "頭痛がする", "眠くて仕方ない", "背が伸びない"], 0),
  qq("「腹を割る」の意味は？", ["本心を打ち明ける", "お腹が空く", "手術をする", "怒りを爆発させる"], 0),
  qq("「猫の手も借りたい」の意味は？", ["とても忙しい", "猫が好きだ", "人手が余っている", "助けはいらない"], 0),
  qq("「馬が合う」の意味は？", ["気が合って仲良くできる", "競馬で勝つ", "乗馬が上手い", "足が速い"], 0),
  qq("「手を焼く」の意味は？", ["扱いに困る", "料理で火傷する", "手を温める", "拍手をする"], 0),
  qq("「足を洗う」の意味は？", ["悪い行いや仕事をやめる", "入浴する", "泥を落とす", "引退試合をする"], 0),
  qq("「耳が痛い」の意味は？", ["自分への忠告や批判が辛い", "耳の病気だ", "大きな音がした", "話を聞きたくない"], 0),
  qq("「目がない」の意味は？", ["大好きで夢中になる", "視力がない", "見落とす", "眠い"], 0),
  qq("「口が軽い」の意味は？", ["秘密をすぐ話してしまう", "滑舌が良い", "早口だ", "少食だ"], 0),
  qq("「腰が重い」の意味は？", ["なかなか行動を起こさない", "体重が重い", "腰痛持ちだ", "座りっぱなしだ"], 0),
  qq("「気が置けない」の意味は？", ["遠慮なく付き合える", "信用できない", "心配で仕方ない", "気を遣う相手だ"], 0),
  qq("「水に流す」の意味は？", ["過去のことをなかったことにする", "川に捨てる", "洗濯する", "忘れ物を流す"], 0),
  qq("「羽を伸ばす」の意味は？", ["束縛から解放されてのびのびする", "鳥になる", "背伸びをする", "旅行に行く"], 0),
  qq("「ほっぺたが落ちる」の意味は？", ["とてもおいしい", "頬が痩せる", "驚いて倒れる", "寒くて凍える"], 0),
  qq("「二の足を踏む」の意味は？", ["ためらって決断できない", "ダンスを踊る", "二歩下がる", "失敗を繰り返す"], 0),
  qq("「板挟み」の意味は？", ["両方から責められて困る立場", "板で挟む作業", "本にしおりを挟む", "ドアに挟まる"], 0),
];
const KOTOWAZA: (QuizQ & { m: string })[] = [
  { ...qq("「犬も歩けば」の続きは？", ["棒に当たる", "猫に会う", "転んでしまう", "家に帰る"], 0), m: "何かをしているうちに思いがけない幸運や災難に合うこと" },
  { ...qq("「猿も木から」の続きは？", ["落ちる", "降りない", "滑る", "逃げる"], 0), m: "名人でも失敗することがあること" },
  { ...qq("「石の上にも」の続きは？", ["三年", "十年", "一日", "百年"], 0), m: "辛抱強く続ければ成果が出ること" },
  { ...qq("「塵も積もれば」の続きは？", ["山となる", "海となる", "宝となる", "星となる"], 0), m: "小さなことでも積み重なれば大きくなること" },
  { ...qq("「急がば」の続きは？", ["回れ", "走れ", "休め", "近道"], 0), m: "急ぐときほど安全な方法を選ぶべきということ" },
  { ...qq("「虎穴に入らずんば」の続きは？", ["虎子を得ず", "虎に勝てず", "虎穴を出ず", "虎を恐れず"], 0), m: "危険を冒さなければ大きな成果は得られないこと" },
  { ...qq("「七転び」の続きは？", ["八起き", "七起き", "八転び", "十起き"], 0), m: "何度失敗しても立ち上がること" },
  { ...qq("「花より」の続きは？", ["団子", "月", "酒", "桜"], 0), m: "風流より実利を重んじること" },
  { ...qq("「弘法にも筆の」の続きは？", ["誤り", "跡", "力", "癖"], 0), m: "名人でも間違えることがあること" },
  { ...qq("「覆水盆に」の続きは？", ["返らず", "戻らず", "入らず", "こぼれず"], 0), m: "一度したことは取り返しがつかないこと" },
  { ...qq("「雨降って地」の続きは？", ["固まる", "流れる", "乾く", "緩む"], 0), m: "揉め事の後はかえって関係が良くなること" },
  { ...qq("「馬の耳に」の続きは？", ["念仏", "音楽", "風", "鈴"], 0), m: "いくら言っても聞く耳を持たないこと" },
  { ...qq("「井の中の蛙」の続きは？", ["大海を知らず", "空を知らず", "山を知らず", "川を知らず"], 0), m: "狭い知識しかなく世間を知らないこと" },
  { ...qq("「灯台下」の続きは？", ["暗し", "明るし", "近し", "高し"], 0), m: "身近なことは意外と気づかないこと" },
  { ...qq("「笑う門には」の続きは？", ["福来たる", "幸来たる", "宝来たる", "春来たる"], 0), m: "笑顔の家庭には幸せが訪れること" },
  { ...qq("「善は」の続きは？", ["急げ", "待て", "進め", "選べ"], 0), m: "良いことはためらわずすぐ行うべきということ" },
];
const HISTORY: QuizQ[] = [
  qq("大化の改新が始まったのは西暦何年？", ["645年", "710年", "794年", "538年"], 0),
  qq("平城京に都が移されたのは西暦何年？", ["710年", "645年", "794年", "1192年"], 0),
  qq("平安京に都が移されたのは西暦何年？", ["794年", "710年", "894年", "701年"], 0),
  qq("鎌倉幕府を開いた人物は？", ["源頼朝", "源義経", "北条政子", "足利尊氏"], 0),
  qq("応仁の乱が始まったのは西暦何年？", ["1467年", "1333年", "1573年", "1600年"], 0),
  qq("本能寺の変で倒れた人物は？", ["織田信長", "豊臣秀吉", "徳川家康", "武田信玄"], 0),
  qq("関ヶ原の戦いが起きたのは西暦何年？", ["1600年", "1582年", "1615年", "1590年"], 0),
  qq("江戸幕府を開いた人物は？", ["徳川家康", "徳川家光", "徳川慶喜", "徳川綱吉"], 0),
  qq("ペリーが浦賀に来航したのは西暦何年？", ["1853年", "1868年", "1803年", "1889年"], 0),
  qq("明治維新の中心となった年、大政奉還は西暦何年？", ["1867年", "1853年", "1871年", "1885年"], 0),
  qq("大日本帝国憲法が発布されたのは西暦何年？", ["1889年", "1868年", "1904年", "1947年"], 0),
  qq("日本国憲法が施行されたのは西暦何年？", ["1947年", "1945年", "1952年", "1964年"], 0),
  qq("東京オリンピック（第1回）が開催されたのは西暦何年？", ["1964年", "1972年", "1988年", "1956年"], 0),
  qq("古い順に正しく並べたものはどれ？", ["縄文時代→弥生時代→古墳時代", "弥生時代→縄文時代→古墳時代", "古墳時代→縄文時代→弥生時代", "縄文時代→古墳時代→弥生時代"], 0),
  qq("古い順に正しく並べたものはどれ？", ["奈良時代→平安時代→鎌倉時代→室町時代", "平安時代→奈良時代→室町時代→鎌倉時代", "奈良時代→鎌倉時代→平安時代→室町時代", "鎌倉時代→奈良時代→平安時代→室町時代"], 0),
  qq("古い順に正しく並べたものはどれ？", ["関ヶ原の戦い→大坂の陣→島原の乱", "大坂の陣→関ヶ原の戦い→島原の乱", "島原の乱→関ヶ原の戦い→大坂の陣", "関ヶ原の戦い→島原の乱→大坂の陣"], 0),
  qq("聖徳太子が制定した法律は？", ["十七条の憲法", "御成敗式目", "武家諸法度", "大宝律令"], 0),
];
const FLAGS: [string, string][] = [
  ["🇯🇵", "日本"], ["🇺🇸", "アメリカ"], ["🇬🇧", "イギリス"], ["🇫🇷", "フランス"],
  ["🇩🇪", "ドイツ"], ["🇮🇹", "イタリア"], ["🇨🇦", "カナダ"], ["🇦🇺", "オーストラリア"],
  ["🇰🇷", "韓国"], ["🇨🇳", "中国"], ["🇧🇷", "ブラジル"], ["🇮🇳", "インド"],
  ["🇪🇸", "スペイン"], ["🇷🇺", "ロシア"], ["🇲🇽", "メキシコ"], ["🇹🇷", "トルコ"],
  ["🇿🇦", "南アフリカ"], ["🇦🇷", "アルゼンチン"],
];
const FLAG_QS: QuizQ[] = FLAGS.map(([flag, name], i) => {
  const others = shuffle(FLAGS.filter((_, j) => j !== i)).slice(0, 3).map(([, n]) => n);
  const ch = shuffle([name, ...others]);
  return qq(`この国旗はどこの国？ ${flag}`, ch, ch.indexOf(name));
});
const SCIENCE: QuizQ[] = [
  qq("水が沸騰する温度はおよそ何度？", ["100度", "80度", "120度", "60度"], 0),
  qq("植物が光合成で吸収する気体は？", ["二酸化炭素", "酸素", "窒素", "水素"], 0),
  qq("磁石のN極とS極はどうなる？", ["引き合う", "反発する", "何も起きない", "くっついて離れない"], 0),
  qq("月が地球の周りを一周する期間はおよそ？", ["約1か月", "約1週間", "約1年", "約1日"], 0),
  qq("音が伝わる速さ（空気中）はおよそ毎秒何メートル？", ["約340メートル", "約34メートル", "約3400メートル", "約1500メートル"], 0),
  qq("人の体で血液を全身に送り出す器官は？", ["心臓", "肝臓", "肺", "胃"], 0),
  qq("酸性の水溶液を中和する性質は？", ["アルカリ性", "中性", "酸化性", "還元性"], 0),
  qq("リトマス紙が赤から青に変わるのは何性の水溶液？", ["アルカリ性", "酸性", "中性", "塩分"], 0),
  qq("地球の自転によって起きる現象は？", ["昼と夜の繰り返し", "四季の変化", "月の満ち欠け", "潮の満ち引き"], 0),
  qq("てこの原理で、支点に近いほど必要な力は？", ["大きくなる", "小さくなる", "変わらない", "ゼロになる"], 0),
  qq("水に溶けにくい気体はどれ？", ["酸素", "二酸化炭素", "アンモニア", "塩化水素"], 0),
  qq("昆虫の体のつくりで足は全部で何本？", ["6本", "8本", "4本", "10本"], 0),
  qq("電流の単位は？", ["アンペア", "ボルト", "ワット", "オーム"], 0),
  qq("化石燃料でないものはどれ？", ["太陽光", "石油", "石炭", "天然ガス"], 0),
  qq("氷が水に浮く理由は？", ["氷の方が水より軽い（密度が小さい）から", "氷に空気が入っているから", "水が重力で下がるから", "氷が磁石に引かれるから"], 0),
  qq("ヒトの体の骨の数は大人でおよそ何本？", ["約200本", "約100本", "約500本", "約1000本"], 0),
];
/* ---------------- 1. 四字熟語クイズ ---------------- */
export function YojijukugoApp() {
  return <Quiz id="yojijukugo" icon="🀄" title={t("四字熟語クイズ")} questions={YOJI} />;
}

/* ---------------- 2. 慣用句クイズ ---------------- */
export function KokugoApp() {
  return <Quiz id="kokugo" icon="book-open" title={t("慣用句クイズ")} questions={KANYO} />;
}

/* ---------------- 3. ことわざクイズ（一覧・意味から選ぶモードつき） ---------------- */
const kotowazaFull = (k: (typeof KOTOWAZA)[number]): string =>
  k.q.replace("「", "").replace("」の続きは？", "") + k.choices[k.a];
export function KotowazaApp() {
  const [mode, setMode] = useLocal<"quiz" | "dict" | "meaning">("webos.learn.kotowaza.mode.v1", "quiz");
  const [query, setQuery] = useState("");
  const meaningQs = useMemo<QuizQ[]>(
    () => KOTOWAZA.map((k) => {
      const others = shuffle(KOTOWAZA.filter((x) => x !== k)).slice(0, 3).map((x) => kotowazaFull(x));
      const ch = shuffle([kotowazaFull(k), ...others]);
      return qq(`${k.m}ということわざは？`, ch, ch.indexOf(kotowazaFull(k)));
    }),
    [],
  );
  const dictFiltered = KOTOWAZA.filter((k) => !query || kotowazaFull(k).includes(query) || k.m.includes(query));
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap gap-2">
        <Tabs value={mode} onChange={setMode} items={[
          { value: "quiz", label: t("クイズ") },
          { value: "meaning", label: t("意味から選ぶ") },
          { value: "dict", label: t("一覧") },
        ]} />
      </div>
      {mode === "quiz" && <Quiz id="kotowaza" icon="🎋" title={t("ことわざクイズ")} questions={KOTOWAZA} />}
      {mode === "meaning" && <Quiz key="meaning" id="kotowaza" icon="🎋" title={t("ことわざクイズ")} questions={meaningQs} />}
      {mode === "dict" && (
        <>
          <Head id="kotowaza" icon="🎋" title={t("ことわざクイズ")} />
          <label className={LBL}>{t("ことわざを検索")}
            <input className={IN} value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div className="flex flex-col gap-2">
            {dictFiltered.map((k, i) => (
              <div key={i} className={CARD}>
                <div className="font-semibold">{kotowazaFull(k)}</div>
                <div className="mt-1 text-sm text-slate-600 dark:text-slate-300">{k.m}</div>
              </div>
            ))}
            {dictFiltered.length === 0 && <div className="text-sm text-slate-500 dark:text-slate-400">{t("見つかりませんでした")}</div>}
          </div>
        </>
      )}
    </div>
  );
}

/* ---------------- 4. 歴史クイズ ---------------- */
export function HistoryquizApp() {
  return <Quiz id="historyquiz" icon="🏯" title={t("歴史クイズ")} questions={HISTORY} />;
}

/* ---------------- 5. 国旗クイズ（逆クイズつき） ---------------- */
export function FlagquizApp() {
  const [mode, setMode] = useState<"normal" | "reverse">("normal");
  const reverseQs = useMemo<QuizQ[]>(
    () => FLAGS.map(([flag, name]) => {
      const others = shuffle(FLAGS.filter(([f]) => f !== flag)).slice(0, 3).map(([f]) => f);
      const ch = shuffle([flag, ...others]);
      return qq(`「${name}」の国旗はどれ？`, ch, ch.indexOf(flag));
    }),
    [],
  );
  return (
    <div className={ROOT}>
      <div>
        <Tabs value={mode} onChange={setMode} items={[
          { value: "normal", label: t("クイズ") },
          { value: "reverse", label: t("逆クイズ") },
        ]} />
      </div>
      {mode === "normal"
        ? <Quiz id="flagquiz" icon="flag" title={t("国旗クイズ")} questions={FLAG_QS} />
        : <Quiz key="reverse" id="flagquiz" icon="flag" title={t("国旗クイズ")} questions={reverseQs} />}
    </div>
  );
}

/* ---------------- 6. 理科クイズ ---------------- */
export function SciencequizApp() {
  return <Quiz id="sciencequiz" icon="🔬" title={t("理科クイズ")} questions={SCIENCE} />;
}

const PHRASAL: QuizQ[] = [
  qq("look forward to の意味は？", ["楽しみに待つ", "後ろを振り返る", "探し回る", "あきらめる"], 0),
  qq("give up の意味は？", ["あきらめる", "配る", "起き上がる", "応援する"], 0),
  qq("put off の意味は？", ["延期する", "消火する", "服を脱ぐ", "片付ける"], 0),
  qq("take care of の意味は？", ["世話をする", "気をつける", "持ち帰る", "写真を撮る"], 0),
  qq("get along with の意味は？", ["仲良くする", "一緒に歩く", "乗り越える", "追いつく"], 0),
  qq("run out of の意味は？", ["使い果たす", "走って出る", "逃げ出す", "外で走る"], 0),
  qq("look up の意味は？", ["（辞書などで）調べる", "見上げるだけ", "尊敬する", "探して歩く"], 0),
  qq("carry out の意味は？", ["実行する", "持ち出す", "運び終える", "外に置く"], 0),
  qq("come up with の意味は？", ["思いつく", "近づいてくる", "登ってくる", "一緒に来る"], 0),
  qq("depend on の意味は？", ["頼る・次第である", "依存症になる", "ぶら下がる", "決心する"], 0),
  qq("break down の意味は？", ["故障する", "壊して下ろす", "泣き崩れるだけ", "分解して捨てる"], 0),
  qq("set up の意味は？", ["設立する・準備する", "座らせる", "置き忘れる", "日が沈む"], 0),
  qq("turn down の意味は？", ["断る・音量を下げる", "下を向く", "裏返す", "道を曲がる"], 0),
  qq("find out の意味は？", ["発見する・分かる", "外で見つける", "探しに行く", "外出する"], 0),
  qq("point out の意味は？", ["指摘する", "指さすだけ", "尖らせる", "点数を出す"], 0),
  qq("take part in の意味は？", ["参加する", "一部を持つ", "役割を取る", "分け合う"], 0),
];
/* ---------------- 7. 文章題クイズ（ランダム生成・難易度つき） ---------------- */
function mkNumQ(text: string, ans: number, unit: string, ex?: string): QuizQ {
  const ds = new Set<number>();
  const offs = [-20, -10, -5, -2, -1, 1, 2, 5, 10, 20, 100, -100];
  while (ds.size < 3) {
    const d = ans + offs[Math.floor(Math.random() * offs.length)];
    if (d >= 0 && d !== ans) ds.add(d);
  }
  const ch = shuffle([ans, ...ds]);
  return { q: text, choices: ch.map((v) => `${v.toLocaleString()}${unit}`), a: ch.indexOf(ans), ex };
}
function genMathWord(diff: number): QuizQ[] {
  const R = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo + 1));
  /* 難易度で数値レンジを調整（割り切れる関係は元の作り方のまま保つ） */
  const RR = (lo: number, hi: number) => (diff === 1 ? R(lo, Math.max(lo, Math.floor(hi * 0.6))) : diff === 3 ? R(lo, hi * 2) : R(lo, hi));
  const qs: QuizQ[] = [];
  { const p = RR(2, 9) * 50, n = RR(2, 6), p2 = RR(1, 8) * 100;
    qs.push(mkNumQ(`りんご1個${p}円を${n}個と、みかん1袋${p2}円を買いました。合計はいくら？`, p * n + p2, "円",
      `${p}円×${n}個＝${(p * n).toLocaleString()}円、${(p * n).toLocaleString()}円＋${p2}円＝${(p * n + p2).toLocaleString()}円`)); }
  { const p = RR(3, 9) * 100 + R(0, 9) * 10, pay = Math.ceil(p / 1000) * 1000;
    qs.push(mkNumQ(`${p}円の買い物をして${pay}円を出しました。お釣りはいくら？`, pay - p, "円",
      `${pay.toLocaleString()}円−${p.toLocaleString()}円＝${(pay - p).toLocaleString()}円`)); }
  { const v = RR(3, 9) * 10, t = RR(2, 5);
    qs.push(mkNumQ(`時速${v}kmで${t}時間走ると、何km進みますか？`, v * t, "km",
      `速さ×時間＝${v}×${t}＝${v * t}km`)); }
  { const v = RR(4, 8) * 10, d = v * RR(2, 6);
    qs.push(mkNumQ(`${d}kmの道のりを時速${v}kmで進むと、何時間かかりますか？`, d / v, "時間",
      `道のり÷速さ＝${d}÷${v}＝${d / v}時間`)); }
  { const n = RR(4, 9), per = RR(3, 12) * 10;
    qs.push(mkNumQ(`あめ${n * per}個を${n}人で同じ数ずつ分けると、1人何個もらえますか？`, per, "個",
      `${n * per}個÷${n}人＝${per}個`)); }
  { const a = RR(15, 30) * 3, b = RR(15, 30) * 3, c = RR(15, 30) * 3;
    qs.push(mkNumQ(`3回のテストで${a}点、${b}点、${c}点でした。平均は何点ですか？`, (a + b + c) / 3, "点",
      `（${a}＋${b}＋${c}）÷3＝${(a + b + c) / 3}点`)); }
  { const w = RR(3, 12), h = RR(3, 12);
    qs.push(mkNumQ(`縦${h}cm、横${w}cmの長方形の面積は何cm²ですか？`, w * h, "cm²",
      `縦×横＝${h}×${w}＝${w * h}cm²`)); }
  { const w = RR(3, 12), h = RR(3, 12);
    qs.push(mkNumQ(`縦${h}cm、横${w}cmの長方形の周りの長さは何cmですか？`, 2 * (w + h), "cm",
      `（縦＋横）×2＝（${h}＋${w}）×2＝${2 * (w + h)}cm`)); }
  { const p = RR(2, 9) * 1000, off = [10, 20, 30][R(0, 2)];
    qs.push(mkNumQ(`${p}円の商品が${off}%引きで売られています。値引き後の価格はいくら？`, p * (100 - off) / 100, "円",
      `${p.toLocaleString()}円×（100−${off}）÷100＝${(p * (100 - off) / 100).toLocaleString()}円`)); }
  { const total = RR(5, 9) * 100, used = R(1, 4) * 100;
    qs.push(mkNumQ(`クッキーを${total}個作って、${used}個売れました。残りは何個ですか？`, total - used, "個",
      `${total}個−${used}個＝${total - used}個`)); }
  { const n = RR(2, 9), base = RR(2, 9) * 10;
    qs.push(mkNumQ(`1本${base}円のペンを${n}本買うと、${base}円の何倍の金額になりますか？`, n, "倍",
      `${base}円×${n}本＝${(base * n).toLocaleString()}円で、${base}円の${n}倍`)); }
  { const h = RR(1, 3), m = RR(2, 5) * 10;
    qs.push(mkNumQ(`映画は${h}時間${m}分です。全部で何分ですか？`, h * 60 + m, "分",
      `${h}時間＝${h * 60}分、${h * 60}分＋${m}分＝${h * 60 + m}分`)); }
  { const per = RR(2, 9) * 10, n = RR(3, 9);
    qs.push(mkNumQ(`ノート${n}冊で${per * n}円でした。1冊いくらですか？`, per, "円",
      `${per * n}円÷${n}冊＝${per}円`)); }
  { const a = RR(10, 30), b = RR(2, 9);
    qs.push(mkNumQ(`たてに${a}個、横に${b}個タイルを並べます。全部で何個ですか？`, a * b, "個",
      `${a}個×${b}個＝${a * b}個`)); }
  { const kg = RR(2, 9), g = kg * 1000 - R(1, 9) * 100;
    qs.push(mkNumQ(`重さ${kg}kgの荷物から${g}g取り出しました。残りは何gですか？`, kg * 1000 - g, "g",
      `${kg}kg＝${(kg * 1000).toLocaleString()}g、${(kg * 1000).toLocaleString()}g−${g.toLocaleString()}g＝${(kg * 1000 - g).toLocaleString()}g`)); }
  return qs;
}
export function MathwordApp() {
  const [seed, setSeed] = useState(0);
  const [diff, setDiff] = useLocal("webos.newlearn.mathword.diff.v1", 2);
  const qs = useMemo(() => genMathWord(diff), [seed, diff]);
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={SECT}>{t("難易度")}</span>
        <Tabs value={String(diff)} onChange={(v) => { setDiff(Number(v)); setSeed((s) => s + 1); }} items={[1, 2, 3].map((d) => ({ value: String(d), label: d === 1 ? t("やさしい") : d === 2 ? t("ふつう") : t("むずかしい") }))} />
        <button className={BTN2} onClick={() => setSeed((s) => s + 1)}><LucideGlyph name="shuffle" size={13} /> {t("新しい問題を作る")}</button>
      </div>
      <Quiz key={`${seed}-${diff}`} id="mathword" icon="notebook-pen" title={t("文章題クイズ")} questions={qs} />
    </div>
  );
}

/* ---------------- 8. 英熟語クイズ ---------------- */
export function PhrasalApp() {
  return <Quiz id="phrasal" icon="🇬🇧" title={t("英熟語クイズ")} questions={PHRASAL} />;
}

/* ---------------- 9. 単語帳（B16で12機能を追加） ----------------
   編集／検索／並び替え／お気に入りと絞り込み／フラッシュカード／逆テスト／
   テストの履歴／CSV書き出し／貼り付け取り込み／読み上げ／苦手な単語と苦手だけテスト／すべて削除 */
type Word = { w: string; m: string; ex: string; fav?: boolean };
type VocabHist = { at: string; word: string; ok: boolean; reverse?: boolean };
export function VocablogApp() {
  const [words, setWords] = useLocal<Word[]>("webos.learn.vocablog.words.v1", [
    { w: "apple", m: "りんご", ex: "I eat an apple." },
    { w: "library", m: "図書館", ex: "I study at the library." },
    { w: "journey", m: "旅", ex: "The journey was long." },
    { w: "brave", m: "勇敢な", ex: "He is a brave boy." },
  ]);
  const [stats, setStats] = useLocal("webos.learn.vocablog.stats.v1", { a: 0, c: 0 });
  const [hist, setHist] = useLocal<VocabHist[]>("webos.newlearn.vocablog.history.v1", []);
  const [weakW, setWeakW] = useLocal<string[]>("webos.newlearn.vocablog.weak.v1", []);
  const [sound, setSound] = useSound();
  const [mode, setMode] = useState<"list" | "test" | "reverse" | "cards" | "history">("list");
  const [nw, setNw] = useState(""); const [nm, setNm] = useState(""); const [ne, setNe] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"added" | "alpha">("added");
  const [favOnly, setFavOnly] = useState(false);
  const [editIdx, setEditIdx] = useState(-1);
  const [ew, setEw] = useState(""); const [em, setEm] = useState(""); const [ee, setEe] = useState("");
  const [importText, setImportText] = useState("");
  const [importMsg, setImportMsg] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  const [weakOnly, setWeakOnly] = useState(false);
  const [tq, setTq] = useState<{ word: Word; choices: string[]; reverse: boolean } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [cardOrder, setCardOrder] = useState<number[]>([]);
  const [cardPos, setCardPos] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [cardFavOnly, setCardFavOnly] = useState(false);

  const shown = useMemo(() => {
    let list = words.map((x, i) => ({ x, i }));
    if (favOnly) list = list.filter(({ x }) => x.fav);
    if (query) list = list.filter(({ x }) => x.w.includes(query) || x.m.includes(query) || x.ex.includes(query));
    if (sort === "alpha") list = [...list].sort((a, b) => a.x.w.localeCompare(b.x.w));
    return list;
  }, [words, favOnly, query, sort]);
  const pool = weakOnly ? words.filter((x) => weakW.includes(x.w)) : words;

  const speak = (text: string) => {
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "en-US";
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch { /* speech unavailable */ }
  };
  const startTest = (reverse: boolean) => {
    if (pool.length < 4) return;
    const target = pool[Math.floor(Math.random() * pool.length)];
    const others = shuffle(words.filter((x) => x !== target)).slice(0, 3)
      .map((x) => (reverse ? x.w : x.m));
    setTq({ word: target, choices: shuffle([reverse ? target.w : target.m, ...others]), reverse });
    setPicked(null);
  };
  const answer = (c: string) => {
    if (picked !== null || !tq) return;
    setPicked(c);
    const ok = tq.reverse ? c === tq.word.w : c === tq.word.m;
    setStats((s) => ({ a: s.a + 1, c: s.c + (ok ? 1 : 0) }));
    setHist((h) => [{ at: dtstr(), word: tq.word.w, ok, reverse: tq.reverse }, ...h].slice(0, 100));
    setWeakW((w) => (ok ? w.filter((x) => x !== tq.word.w) : w.includes(tq.word.w) ? w : [...w, tq.word.w]));
    sfx(sound, ok);
  };
  const startCards = (favOnlyDeck: boolean = cardFavOnly) => {
    const idxs = words.map((_, i) => i).filter((i) => !favOnlyDeck || words[i].fav);
    setCardOrder(shuffle(idxs));
    setCardPos(0);
    setFlipped(false);
  };
  const doImport = () => {
    const added: Word[] = [];
    for (const line of importText.split("\n")) {
      const parts = line.split(/[,\t]/).map((s) => s.trim());
      if (parts.length >= 2 && parts[0] && parts[1]) added.push({ w: parts[0], m: parts[1], ex: parts[2] ?? "" });
    }
    if (added.length) setWords([...words, ...added]);
    setImportMsg(`${added.length} ${t("件を追加しました")}`);
    setImportText("");
  };
  const exportCsv = () => {
    const rows = [[t("単語"), t("意味"), t("例文")], ...words.map((x) => [x.w, x.m, x.ex])];
    saveTextFile("vocablog.csv", "\uFEFF" + toCsv(rows));
  };
  const cardWord: Word | null = cardOrder.length ? words[cardOrder[cardPos]] : null;

  return (
    <div className={ROOT}>
      <Head id="vocablog" icon="book" title={t("単語帳")} />
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("単語")} v={`${words.length}`} />
        <Kpi k={t("正答率")} v={`${stats.a ? Math.round((stats.c / stats.a) * 100) : 0}%`} />
        <Kpi k={t("苦手な単語")} v={`${weakW.length}`} />
        <Kpi k={t("お気に入り")} v={`${words.filter((x) => x.fav).length}`} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Tabs value={mode} onChange={(v) => {
          setMode(v);
          if (v === "test") startTest(false);
          if (v === "reverse") startTest(true);
          if (v === "cards") startCards();
        }} items={[
          { value: "list", label: t("一覧") },
          { value: "test", label: t("テスト") },
          { value: "reverse", label: t("逆テスト") },
          { value: "cards", label: t("フラッシュカード") },
          { value: "history", label: t("テストの履歴") },
        ]} />
        <span className="ml-auto">
          <label className="flex items-center gap-2 text-sm"><Switch checked={sound} onChange={setSound} label={t("効果音")} />{t("効果音")}</label>
        </span>
      </div>

      {mode === "list" && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <label className={LBL + " flex-1"}>{t("単語を検索")}
              <input className={IN} value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <Tabs value={sort} onChange={setSort} items={[
              { value: "added", label: t("登録順") },
              { value: "alpha", label: t("名前順") },
            ]} />
            <label className="flex items-center gap-2 text-sm"><Switch checked={favOnly} onChange={setFavOnly} label={"★ " + t("お気に入りだけ")} />{"★ " + t("お気に入りだけ")}</label>
            <button className={BTN2} onClick={exportCsv}>{t("CSV書き出し")}</button>
          </div>
          <div className="flex flex-col gap-2">
            {shown.length === 0 && <div className="text-sm text-slate-500 dark:text-slate-400">{t("まだ単語が登録されていません")}</div>}
            {shown.map(({ x, i }) => (
              <div key={i} className={CARD + " flex items-start gap-2"}>
                {editIdx === i ? (
                  <div className="flex flex-1 flex-col gap-2">
                    <input className={IN} value={ew} onChange={(e) => setEw(e.target.value)} />
                    <input className={IN} value={em} onChange={(e) => setEm(e.target.value)} />
                    <input className={IN} value={ee} onChange={(e) => setEe(e.target.value)} />
                    <span className="flex gap-2">
                      <button className={BTN} onClick={() => { setWords(words.map((y, j) => (j === i ? { ...y, w: ew.trim() || y.w, m: em.trim() || y.m, ex: ee.trim() } : y))); setEditIdx(-1); }}>{t("保存")}</button>
                      <button className={BTN2} onClick={() => setEditIdx(-1)}>{t("キャンセル")}</button>
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="flex-1">
                      <span className="font-mono font-semibold">{x.w}</span>
                      <span className="ml-2 text-sm">{x.m}</span>
                      {weakW.includes(x.w) && <span className="ml-2 rounded bg-red-500/20 px-1.5 py-0.5 text-xs text-red-200 ring-1 ring-red-400/40">{t("苦手")}</span>}
                      {x.ex && <div className="text-xs text-slate-500 dark:text-slate-400">{x.ex}</div>}
                    </div>
                    <button className={BTN2} title={t("読み上げ")} onClick={() => speak(x.w)}><LucideGlyph name="volume-2" size={15} /></button>
                    <button className={x.fav ? BTN : BTN2} title={t("お気に入り")}
                      onClick={() => setWords(words.map((y, j) => (j === i ? { ...y, fav: !y.fav } : y)))}><LucideGlyph name="star" size={14} color="#f59e0b" /></button>
                    <button className={BTN2} onClick={() => { setEditIdx(i); setEw(x.w); setEm(x.m); setEe(x.ex); }}>{t("編集")}</button>
                    <button className={BTN2} onClick={() => setWords(words.filter((_, j) => j !== i))}>{t("削除")}</button>
                  </>
                )}
              </div>
            ))}
          </div>
          <div className={CARD + " flex flex-col gap-2"}>
            <div className={SECT}>{t("単語を追加")}</div>
            <label className={LBL}>{t("単語")}<input className={IN} value={nw} onChange={(e) => setNw(e.target.value)} /></label>
            <label className={LBL}>{t("意味")}<input className={IN} value={nm} onChange={(e) => setNm(e.target.value)} /></label>
            <label className={LBL}>{t("例文を入力（任意）")}<input className={IN} value={ne} onChange={(e) => setNe(e.target.value)} /></label>
            <button className={BTN} disabled={!nw.trim() || !nm.trim()}
              onClick={() => { setWords([...words, { w: nw.trim(), m: nm.trim(), ex: ne.trim() }]); setNw(""); setNm(""); setNe(""); }}>
              ＋ {t("追加")}
            </button>
          </div>
          <div className={CARD + " flex flex-col gap-2"}>
            <div className={SECT}>{t("貼り付けて追加")}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{t("1行に1つ「単語,意味,例文」の形で貼り付けてください")}</div>
            <textarea className={IN + " min-h-20 font-mono"} value={importText} onChange={(e) => setImportText(e.target.value)} />
            <span className="flex items-center gap-2">
              <button className={BTN} disabled={!importText.trim()} onClick={doImport}>{t("取り込む")}</button>
              {importMsg && <span className="text-sm text-emerald-600 dark:text-emerald-300">{importMsg}</span>}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button className={BTN2} onClick={() => { if (confirmDel) { setWords([]); setConfirmDel(false); } else setConfirmDel(true); }}>
              {confirmDel ? t("もう一度押すと削除します") : t("すべて削除")}
            </button>
          </div>
        </>
      )}

      {(mode === "test" || mode === "reverse") && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm"><Switch checked={weakOnly} onChange={setWeakOnly} label={"🎯 " + t("苦手だけテスト")} />{"🎯 " + t("苦手だけテスト")}</label>
            <span className="text-sm text-slate-500 dark:text-slate-400">{t("正答率")}: {stats.a ? Math.round((stats.c / stats.a) * 100) : 0}%（{stats.c}/{stats.a}）</span>
          </div>
          {pool.length < 4 ? (
            <div className="text-sm text-amber-600 dark:text-amber-300">{weakOnly ? t("苦手な単語が4つ未満です") : t("テストするには4つ以上の単語が必要です")}</div>
          ) : tq ? (
            <>
              <div className={CARD + " text-center"}>
                {tq.reverse ? (
                  <>
                    <div className="text-2xl font-bold">{tq.word.m}</div>
                    <div className="mt-1 text-xs text-slate-500">{t("この意味の単語を選んでください")}</div>
                  </>
                ) : (
                  <>
                    <div className="font-mono text-2xl font-bold">{tq.word.w}</div>
                    {tq.word.ex && <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">{tq.word.ex}</div>}
                    <div className="mt-1 flex items-center justify-center gap-2">
                      <span className="text-xs text-slate-500">{t("答えを選んでください")}</span>
                      <button className={BTN2} onClick={() => speak(tq.word.w)}><LucideGlyph name="volume-2" size={14} /> {t("読み上げ")}</button>
                    </div>
                  </>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {tq.choices.map((c) => {
                  let cls = BTN2 + " text-left";
                  if (picked !== null) {
                    const correct = tq.reverse ? tq.word.w : tq.word.m;
                    if (c === correct) cls = "rounded-xl bg-emerald-600 px-3 py-2 text-left text-sm font-medium text-white";
                    else if (c === picked) cls = "rounded-xl bg-red-600 px-3 py-2 text-left text-sm font-medium text-white";
                  }
                  return <button key={c} className={cls} onClick={() => answer(c)}>{c}</button>;
                })}
              </div>
              {picked !== null && <button className={BTN} onClick={() => startTest(tq.reverse)}>{t("次の問題")}</button>}
            </>
          ) : null}
        </>
      )}

      {mode === "cards" && (
        <>
          <label className="flex items-center gap-2 text-sm"><Switch checked={cardFavOnly} onChange={(v) => { setCardFavOnly(v); startCards(v); }} label={"★ " + t("お気に入りだけ")} />{"★ " + t("お気に入りだけ")}（{words.filter((x) => x.fav).length}）</label>
          {words.length === 0 || !cardWord ? (
            <div className="text-sm text-slate-500 dark:text-slate-400">{cardFavOnly ? "★ " + t("お気に入りだけ") + ": 0" : t("まだ単語が登録されていません")}</div>
          ) : (
            <>
              <div className="text-sm text-slate-500 dark:text-slate-400">{cardPos + 1} / {cardOrder.length}</div>
              <button className={CARD + " flex min-h-40 w-full flex-col items-center justify-center gap-2 py-8"} onClick={() => setFlipped(!flipped)}>
                {!flipped ? (
                  <>
                    <span className="font-mono text-3xl font-bold">{cardWord.w}</span>
                    <span className="text-xs text-slate-500">{t("タップで答えを見る")}</span>
                  </>
                ) : (
                  <>
                    <span className="text-2xl font-bold">{cardWord.m}</span>
                    {cardWord.ex && <span className="text-sm text-slate-500 dark:text-slate-400">{cardWord.ex}</span>}
                  </>
                )}
              </button>
              <div className="flex flex-wrap gap-2">
                <button className={BTN2} disabled={cardPos <= 0} onClick={() => { setCardPos(cardPos - 1); setFlipped(false); }}>{t("前のカード")}</button>
                <button className={BTN2} disabled={cardPos >= cardOrder.length - 1} onClick={() => { setCardPos(cardPos + 1); setFlipped(false); }}>{t("次のカード")}</button>
                <button className={BTN2} onClick={() => startCards()}><LucideGlyph name="shuffle" size={13} /> {t("シャッフル")}</button>
                <button className={cardWord.fav ? BTN : BTN2} title={t("お気に入り")}
                  onClick={() => setWords(words.map((y, j) => (j === cardOrder[cardPos] ? { ...y, fav: !y.fav } : y)))}><LucideGlyph name="star" size={12} color="#f59e0b" /> {t("お気に入り")}</button>
                <button className={BTN2} onClick={() => speak(cardWord.w)}><LucideGlyph name="volume-2" size={14} /> {t("読み上げ")}</button>
              </div>
            </>
          )}
        </>
      )}

      {mode === "history" && (
        <div className={CARD}>
          <div className="mb-2 flex items-center justify-between">
            <span className={SECT}>{t("テストの履歴")}</span>
            <button className={BTN2} onClick={() => setHist([])}>{t("履歴を消す")}</button>
          </div>
          {hist.length === 0 && <div className="text-sm text-slate-500 dark:text-slate-400">{t("まだ履歴がありません")}</div>}
          <div className="flex flex-col gap-1">
            {hist.slice(0, 30).map((h, i) => (
              <div key={i} className="flex items-center gap-2 text-sm">
                <span className="text-xs text-slate-500 dark:text-slate-400">{h.at}</span>
                <span className="font-mono">{h.word}</span>
                {h.reverse && <span className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-700/60 text-xs">{t("逆テスト")}</span>}
                <span className={`ml-auto ${h.ok ? "text-emerald-600 dark:text-emerald-300" : "text-red-600 dark:text-red-300"}`}>{h.ok ? `⭕ ${t("正解")}` : `❌ ${t("不正解")}`}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

type Col = { five: boolean; ones: number };
const numToCols = (n: number, len = 5): Col[] =>
  String(n).padStart(len, "0").slice(-len).split("").map((d) => {
    const v = Number(d);
    return { five: v >= 5, ones: v % 5 };
  });
const colsToNum = (cols: Col[]): number =>
  cols.reduce((s, c, i) => s + ((c.five ? 5 : 0) + c.ones) * 10 ** (cols.length - 1 - i), 0);
function SorobanBoard({ cols, onCol, interactive }: { cols: Col[]; onCol?: (i: number, c: Col) => void; interactive: boolean }) {
  const bead = "h-6 w-11 cursor-pointer rounded-[50%] ring-2 transition-all";
  return (
    <div className="flex justify-center gap-2 rounded-2xl bg-amber-900/40 p-3 ring-1 ring-amber-700/50">
      {cols.map((c, i) => (
        <div key={i} className="flex w-12 flex-col items-center">
          <div className="flex h-12 flex-col items-center justify-end">
            <div
              className={`${bead} bg-amber-400 ring-amber-200`}
              style={{ marginBottom: c.five ? 0 : 14, opacity: c.five ? 1 : 0.55 }}
              onClick={() => interactive && onCol?.(i, { ...c, five: !c.five })}
            />
          </div>
          <div className="my-1 h-1.5 w-full rounded bg-slate-300" />
          <div className="flex flex-col items-center">
            {[0, 1, 2, 3].map((j) => (
              <div
                key={j}
                className={`${bead} ring-amber-200 ${j < c.ones ? "bg-amber-400" : "bg-amber-600/60"}`}
                style={{ marginTop: j === c.ones ? 14 : 2 }}
                onClick={() => interactive && onCol?.(i, { ...c, ones: c.ones === j + 1 ? j : j + 1 })}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
/* ---------------- 10. そろばん練習（B16で12機能を追加） ----------------
   桁数の選択／数を作る問題／タイムアタック（60秒）／結果の履歴／CSV書き出し／
   連続正解とベスト記録／統計カード／自由モードの桁数変更（5・7・9桁）／
   数を入力して表示／ランダムな数を表示／盤の値を＋1・−1／効果音の切替 */
type SoroHist = { at: string; mode: string; target: number; ok: boolean };
export function SorobanApp() {
  const [mode, setMode] = useState<"read" | "make" | "time" | "free">("read");
  const [digits, setDigits] = useLocal("webos.newlearn.soroban.digits.v1", 3);
  const [score, setScore] = useLocal("webos.learn.soroban.score.v1", { a: 0, c: 0 });
  const [hist, setHist] = useLocal<SoroHist[]>("webos.newlearn.soroban.history.v1", []);
  const [bestStreak, setBestStreak] = useLocal("webos.newlearn.soroban.beststreak.v1", 0);
  const [sound, setSound] = useSound();
  const [target, setTarget] = useState(() => 100 + Math.floor(Math.random() * 900));
  const [ans, setAns] = useState("");
  const [fb, setFb] = useState<null | boolean>(null);
  const [streak, setStreak] = useState(0);
  const [makeTarget, setMakeTarget] = useState(() => 100 + Math.floor(Math.random() * 900));
  const [makeCols, setMakeCols] = useState<Col[]>(() => numToCols(0));
  const [makeFb, setMakeFb] = useState<null | boolean>(null);
  const [taOn, setTaOn] = useState(false);
  const [taLeft, setTaLeft] = useState(60);
  const [taCount, setTaCount] = useState(0);
  const [taTarget, setTaTarget] = useState(0);
  const [taAns, setTaAns] = useState("");
  const [taDone, setTaDone] = useState<null | number>(null);
  const [freeLen, setFreeLen] = useState(5);
  const [free, setFree] = useState<Col[]>(() => numToCols(0));
  const [freeInput, setFreeInput] = useState("");

  const genTarget = (d: number) => {
    const lo = 10 ** (d - 1);
    return lo + Math.floor(Math.random() * (10 ** d - lo));
  };
  useEffect(() => {
    if (!taOn) return;
    if (taLeft <= 0) {
      setTaOn(false);
      setTaDone(taCount);
      setHist((h) => [{ at: dtstr(), mode: "time", target: taCount, ok: taCount > 0 }, ...h].slice(0, 100));
      return;
    }
    const id = setTimeout(() => setTaLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [taOn, taLeft, taCount]);
  const record = (m: string, tg: number, ok: boolean) => {
    setScore((s) => ({ a: s.a + 1, c: s.c + (ok ? 1 : 0) }));
    setHist((h) => [{ at: dtstr(), mode: m, target: tg, ok }, ...h].slice(0, 100));
    if (ok) {
      const ns = streak + 1;
      setStreak(ns);
      if (ns > bestStreak) setBestStreak(ns);
    } else setStreak(0);
    sfx(sound, ok);
  };
  const nextQ = () => { setTarget(genTarget(digits)); setAns(""); setFb(null); };
  const check = () => {
    if (fb !== null) return;
    const ok = Number(ans) === target;
    setFb(ok);
    record("read", target, ok);
  };
  const nextMake = () => { setMakeTarget(genTarget(digits)); setMakeCols(numToCols(0)); setMakeFb(null); };
  const checkMake = () => {
    if (makeFb !== null) return;
    const ok = colsToNum(makeCols) === makeTarget;
    setMakeFb(ok);
    record("make", makeTarget, ok);
  };
  const startTa = () => {
    setTaOn(true);
    setTaLeft(60);
    setTaCount(0);
    setTaDone(null);
    setTaTarget(genTarget(digits));
    setTaAns("");
  };
  const checkTa = () => {
    if (!taOn) return;
    if (Number(taAns) === taTarget) {
      setTaCount((c) => c + 1);
      sfx(sound, true);
    } else sfx(sound, false);
    setTaTarget(genTarget(digits));
    setTaAns("");
  };
  const exportCsv = () => {
    const rows = [[t("日付"), t("モード"), t("結果"), t("数")],
      ...hist.map((h) => [h.at, h.mode === "read" ? t("読み取り問題") : h.mode === "make" ? t("数を作る問題") : t("タイムアタック"), h.ok ? t("正解") : t("不正解"), String(h.target)])];
    saveTextFile("soroban-history.csv", "\uFEFF" + toCsv(rows));
  };
  const modeName = (m: string) => (m === "read" ? t("読み取り問題") : m === "make" ? t("数を作る問題") : t("タイムアタック"));

  return (
    <div className={ROOT}>
      <Head id="soroban" icon="calculator" title={t("そろばん練習")} />
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("正答率")} v={`${score.a ? Math.round((score.c / score.a) * 100) : 0}%`} />
        <Kpi k={t("挑戦した回数")} v={`${score.a}`} />
        <Kpi k={t("連続正解")} v={`${streak}`} />
        <Kpi k={t("最高記録")} v={`${bestStreak}`} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={mode} onChange={setMode} items={[
          { value: "read", label: t("読み取り問題") },
          { value: "make", label: t("数を作る問題") },
          { value: "time", label: t("タイムアタック") },
          { value: "free", label: t("自由モード") },
        ]} />
        <span className="ml-auto">
          <label className="flex items-center gap-2 text-sm"><Switch checked={sound} onChange={setSound} label={t("効果音")} />{t("効果音")}</label>
        </span>
      </div>
      {mode !== "free" && (
        <div className="flex items-center gap-2">
          <span className={SECT}>{t("桁数")}</span>
          <Tabs value={String(digits)} onChange={(v) => { const d = Number(v); setDigits(d); setTarget(genTarget(d)); setFb(null); setAns(""); setMakeTarget(genTarget(d)); setMakeFb(null); }} items={[3, 4, 5].map((d) => ({ value: String(d), label: `${d}${t("桁")}` }))} />
        </div>
      )}

      {mode === "read" && (
        <>
          <SorobanBoard cols={numToCols(target)} interactive={false} />
          <label className={LBL}>{t("答えを入力")}
            <input className={IN + " font-mono"} value={ans} inputMode="numeric" onChange={(e) => setAns(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { if (fb === null) check(); else nextQ(); } }} />
          </label>
          {fb === null ? (
            <button className={BTN} onClick={check}>{t("答える")}</button>
          ) : (
            <div className={CARD}>
              <span className={fb ? "text-emerald-600 dark:text-emerald-300" : "text-red-600 dark:text-red-300"}>{fb ? `⭕ ${t("正解！")}` : `❌ ${t("残念、不正解")}（${t("正解は")} ${target}）`}</span>
              <button className={BTN + " ml-3"} onClick={nextQ}>{t("次の数")}</button>
            </div>
          )}
        </>
      )}

      {mode === "make" && (
        <>
          <div className={CARD + " text-center"}>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("この数を盤で作ってください")}　</span>
            <span className="font-mono text-3xl font-bold">{makeTarget.toLocaleString()}</span>
          </div>
          <SorobanBoard cols={makeCols} interactive onCol={(i, c) => { setMakeCols(makeCols.map((x, j) => (j === i ? c : x))); setMakeFb(null); }} />
          <div className="text-center text-sm text-slate-600 dark:text-slate-300">{t("現在の数")}：<span className="font-mono font-bold">{colsToNum(makeCols).toLocaleString()}</span></div>
          {makeFb === null ? (
            <button className={BTN} onClick={checkMake}>{t("判定する")}</button>
          ) : (
            <div className={CARD}>
              <span className={makeFb ? "text-emerald-600 dark:text-emerald-300" : "text-red-600 dark:text-red-300"}>{makeFb ? `⭕ ${t("正解！")}` : `❌ ${t("残念、不正解")}（${t("正解は")} ${makeTarget}）`}</span>
              <button className={BTN + " ml-3"} onClick={nextMake}>{t("次の数")}</button>
            </div>
          )}
        </>
      )}

      {mode === "time" && (
        <>
          <div className={CARD + " flex items-center justify-between"}>
            <span className="text-sm text-slate-600 dark:text-slate-300">{t("残り時間")}：<span className="font-mono text-xl font-bold">{taLeft}{t("秒")}</span></span>
            <span className="text-sm text-slate-600 dark:text-slate-300">{t("正解数")}：<span className="font-mono text-xl font-bold">{taCount}</span></span>
          </div>
          {!taOn && taDone === null && <button className={BTN + " py-2.5"} onClick={startTa}><LucideGlyph name="play" size={11} /> {t("タイムアタック開始")}</button>}
          {taDone !== null && (
            <div className={CARD + " text-center"}>
              <div className="text-lg">{t("時間切れ")}！ {taDone} {t("問正解")}</div>
              <button className={BTN + " mt-3"} onClick={startTa}>{t("もう一度挑戦")}</button>
            </div>
          )}
          {taOn && (
            <>
              <SorobanBoard cols={numToCols(taTarget)} interactive={false} />
              <label className={LBL}>{t("答えを入力")}
                <input className={IN + " font-mono"} value={taAns} inputMode="numeric" onChange={(e) => setTaAns(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") checkTa(); }} />
              </label>
              <button className={BTN} onClick={checkTa}>{t("答える")}</button>
            </>
          )}
        </>
      )}

      {mode === "free" && (
        <>
          <div className="flex items-center gap-2">
            <span className={SECT}>{t("桁数")}</span>
            <Tabs value={String(freeLen)} onChange={(v) => { const n = Number(v); setFreeLen(n); setFree(numToCols(colsToNum(free), n)); }} items={[5, 7, 9].map((n) => ({ value: String(n), label: `${n}${t("桁")}` }))} />
          </div>
          <SorobanBoard cols={free} interactive onCol={(i, c) => setFree(free.map((x, j) => (j === i ? c : x)))} />
          <div className="text-center text-sm text-slate-600 dark:text-slate-300">{t("珠をクリックして動かせます")}</div>
          <div className={CARD + " text-center"}>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("現在の数")}　</span>
            <span className="font-mono text-2xl font-bold">{colsToNum(free).toLocaleString()}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={() => setFree(numToCols(Math.min(colsToNum(free) + 1, 10 ** freeLen - 1), freeLen))}>＋1</button>
            <button className={BTN2} onClick={() => setFree(numToCols(Math.max(colsToNum(free) - 1, 0), freeLen))}>−1</button>
            <button className={BTN2} onClick={() => setFree(numToCols(Math.floor(Math.random() * 10 ** freeLen), freeLen))}>{t("ランダムな数を表示")}</button>
            <button className={BTN2} onClick={() => setFree(numToCols(0, freeLen))}>{t("リセット")}</button>
          </div>
          <label className={LBL}>{t("数を入力して表示")}
            <span className="flex gap-2">
              <input className={IN + " flex-1 font-mono"} value={freeInput} inputMode="numeric" onChange={(e) => setFreeInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { const v = Math.floor(Number(freeInput)); if (isFinite(v)) setFree(numToCols(Math.max(0, Math.min(v, 10 ** freeLen - 1)), freeLen)); } }} />
              <button className={BTN} onClick={() => { const v = Math.floor(Number(freeInput)); if (isFinite(v)) setFree(numToCols(Math.max(0, Math.min(v, 10 ** freeLen - 1)), freeLen)); }}>{t("表示")}</button>
            </span>
          </label>
        </>
      )}

      {mode !== "free" && hist.length > 0 && (
        <div className={CARD}>
          <div className="mb-2 flex items-center justify-between">
            <span className={SECT}>{t("結果の履歴")}</span>
            <span className="flex gap-2">
              <button className={BTN2} onClick={exportCsv}>{t("CSV書き出し")}</button>
              <button className={BTN2} onClick={() => setHist([])}>{t("履歴を消す")}</button>
            </span>
          </div>
          <div className="flex flex-col gap-1">
            {hist.slice(0, 10).map((h, i) => (
              <div key={i} className="flex items-center gap-2 text-sm">
                <span className="text-xs text-slate-500 dark:text-slate-400">{h.at}</span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-700/60 text-xs">{modeName(h.mode)}</span>
                <span className="font-mono">{h.target.toLocaleString()}</span>
                <span className={`ml-auto ${h.ok ? "text-emerald-600 dark:text-emerald-300" : "text-red-600 dark:text-red-300"}`}>{h.ok ? `⭕ ${t("正解")}` : `❌ ${t("不正解")}`}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const TRAFFIC: QuizQ[] = [
  { sign: "stop", ...qq("この標識の意味は？", ["一時停止", "徐行", "通行止め", "駐車禁止"], 0) },
  { sign: "slow", ...qq("この標識の意味は？", ["徐行", "一時停止", "最高速度", "追越し禁止"], 0) },
  { sign: "oneway", ...qq("この標識の意味は？", ["一方通行", "右折のみ可", "直進のみ可", "転回禁止"], 0) },
  { sign: "crosswalk", ...qq("この標識の意味は？", ["横断歩道あり", "歩行者通行止め", "学校あり", "歩道あり"], 0) },
  { sign: "nopark", ...qq("この標識の意味は？", ["駐車禁止", "駐車可", "停車禁止", "駐車場あり"], 0) },
  { sign: "speed50", ...qq("この標識の意味は？", ["最高速度50km/h", "最低速度50km/h", "あと50km", "50台まで駐車可"], 0) },
  { sign: "nocar", ...qq("この標識の意味は？", ["車両通行止め", "駐車禁止", "一方通行", "車両進入禁止"], 0) },
  { sign: "noright", ...qq("この標識の意味は？", ["右折禁止", "右折のみ可", "一方通行", "転回禁止"], 0) },
  { sign: "noentry", ...qq("この標識の意味は？", ["車両進入禁止", "通行止め解除", "一方通行の出口", "駐車可"], 0) },
  { sign: "school", ...qq("この標識の意味は？", ["学校・幼稚園・保育所等あり", "横断歩道あり", "児童乗り場", "通学バス専用"], 0) },
  { sign: "curve", ...qq("この標識の意味は？", ["右方屈曲あり（カーブ）", "右折専用", "一方通行", "転回場所あり"], 0) },
  { sign: "slippery", ...qq("この標識の意味は？", ["すべりやすい", "水たまりあり", "洗車場あり", "雨天時のみ通行可"], 0) },
  { sign: "railroad", ...qq("この標識の意味は？", ["踏切あり", "駅あり", "電車専用道路", "線路工事中"], 0) },
  { sign: "merge", ...qq("この標識の意味は？", ["合流交通あり", "車線減少", "分岐あり", "料金所あり"], 0) },
  { sign: "steep", ...qq("この標識の意味は？", ["上り急勾配あり", "山岳道路", "展望台あり", "落石注意"], 0) },
];
const MUSIC: QuizQ[] = [
  qq("ドからソまでの音程は？", ["完全5度", "完全4度", "長6度", "短3度"], 0),
  qq("ドからミまでの音程は？", ["長3度", "短3度", "完全4度", "長2度"], 0),
  qq("Cメジャーコードの構成音は？", ["ド・ミ・ソ", "ド・ミ♭・ソ", "ド・ファ・ラ", "レ・ファ・ラ"], 0),
  qq("Gメジャーコードの構成音は？", ["ソ・シ・レ", "ソ・シ♭・レ", "ソ・ド・ミ", "ファ・ラ・ド"], 0),
  qq("ハ長調の調号は？", ["シャープもフラットもなし", "シャープ1つ", "フラット1つ", "シャープ2つ"], 0),
  qq("ト長調の調号は？", ["シャープ1つ（ファ）", "フラット1つ", "シャープ2つ", "なし"], 0),
  qq("ヘ長調の調号は？", ["フラット1つ（シ）", "シャープ1つ", "フラット2つ", "なし"], 0),
  qq("4分の4拍子で1小節に入る四分音符の数は？", ["4つ", "3つ", "2つ", "8つ"], 0),
  qq("全音符1つは四分音符何個分？", ["4個分", "2個分", "8個分", "3個分"], 0),
  qq("イ短調の平行調は？", ["ハ長調", "ト長調", "ニ短調", "ホ長調"], 0),
  qq("「ドレミファソラシド」は何音階？", ["長音階（メジャースケール）", "短音階", "五音音階", "半音階"], 0),
  qq("Aマイナーコードの構成音は？", ["ラ・ド・ミ", "ラ・ド♯・ミ", "ラ・シ・レ", "ド・ミ・ソ"], 0),
  qq("テンポを表す「アレグロ」の意味は？", ["速く", "ゆっくり", "中くらい", "だんだん速く"], 0),
  qq("ピアノの鍵盤で白鍵は全部で何鍵？", ["52鍵", "36鍵", "88鍵", "61鍵"], 0, "白鍵52＋黒鍵36＝88鍵"),
  qq("オーケストラで一番小さい弦楽器は？", ["バイオリン", "ビオラ", "チェロ", "ハープ"], 0),
  qq("ミからミ♭のように同じ音名で半音下がった関係を何という？", ["変化記号による半音", "重音", "和音", "転調"], 0),
];
const CHEM: QuizQ[] = [
  qq("水の化学式は？", ["H₂O", "HO₂", "H₂O₂", "OH"], 0),
  qq("二酸化炭素の化学式は？", ["CO₂", "CO", "C₂O", "O₂C"], 0),
  qq("酸素（気体）の化学式は？", ["O₂", "O", "O₃", "2O"], 0),
  qq("アンモニアの化学式は？", ["NH₃", "NH₄", "N₂H", "H₃N₂"], 0),
  qq("メタンの化学式は？", ["CH₄", "C₂H₆", "CH₂", "C₄H"], 0),
  qq("食塩（塩化ナトリウム）の化学式は？", ["NaCl", "NaCO", "KCl", "NaOH"], 0),
  qq("硫酸の化学式は？", ["H₂SO₄", "HCl", "HNO₃", "H₂CO₃"], 0),
  qq("水酸化ナトリウムの化学式は？", ["NaOH", "KOH", "NaHO", "Ca(OH)₂"], 0),
  qq("炭酸カルシウムの化学式は？", ["CaCO₃", "CaCO", "CaCl₂", "CO₃Ca"], 0),
  qq("ブドウ糖（グルコース）の化学式は？", ["C₆H₁₂O₆", "C₁₂H₂₂O₁₁", "C₆H₆O₆", "CH₂O"], 0),
  qq("化学式 CO が表す物質は？", ["一酸化炭素", "二酸化炭素", "炭酸", "コバルト"], 0),
  qq("化学式 HCl が表す物質は？", ["塩酸（塩化水素）", "硫酸", "硝酸", "酢酸"], 0),
  qq("化学式 CuO が表す物質は？", ["酸化銅", "酸化鉄", "酸化亜鉛", "銅"], 0),
  qq("鉄の元素記号は？", ["Fe", "Ir", "Te", "In"], 0),
  qq("金の元素記号は？", ["Au", "Ag", "Gd", "Go"], 0),
  qq("エタノールの化学式は？", ["C₂H₅OH", "CH₃OH", "C₂H₄", "H₂O₂"], 0),
];
const SPACE: QuizQ[] = [
  qq("太陽系で一番大きな惑星は？", ["木星", "土星", "海王星", "地球"], 0),
  qq("太陽に一番近い惑星は？", ["水星", "金星", "地球", "火星"], 0),
  qq("赤い見た目で知られる惑星は？", ["火星", "金星", "木星", "土星"], 0),
  qq("大きな輪（環）を持つ惑星は？", ["土星", "火星", "水星", "金星"], 0),
  qq("月が地球の周りを回るのはなぜ？", ["重力で引き合っているから", "磁石の力", "風の力", "回転の勢いだけ"], 0),
  qq("太陽の光が地球に届くまでの時間はおよそ？", ["約8分", "約8秒", "約1時間", "約1日"], 0),
  qq("人類初の月面着陸を成功させた宇宙船は？", ["アポロ11号", "ボイジャー1号", "はやぶさ", "スペースシャトル"], 0),
  qq("地球から一番近い恒星は？", ["太陽", "シリウス", "ベガ", "北極星"], 0),
  qq("天の川銀河の中心方向にある星座は？", ["いて座", "おうし座", "さそり座", "ふたご座"], 0),
  qq("国際宇宙ステーションの略称は？", ["ISS", "NASA", "JAXA", "ESA"], 0),
  qq("小惑星イトカワから試料を持ち帰った探査機は？", ["はやぶさ", "はやぶさ2", "あかつき", "ひので"], 0),
  qq("1光年とは何の単位？", ["距離", "時間", "速さ", "明るさ"], 0),
  qq("太陽系で自転が一番速い惑星は？", ["木星", "地球", "土星", "水星"], 0, "木星の1日は約10時間"),
  qq("金星が「明けの明星」と呼ばれる理由は？", ["明け方に明るく見えるから", "一番大きいから", "一番近い恒星だから", "自ら光っているから"], 0),
  qq("皆既日食が起きるのは月の位置がどこにあるとき？", ["太陽と地球の間", "地球の真後ろ", "地球の横", "太陽の後ろ"], 0),
  qq("宇宙飛行士が宇宙で体が浮くのはなぜ？", ["自由落下し続けているから（無重力状態）", "宇宙には重力がないから", "空気がないから", "磁力が働くから"], 0),
];
const ART: QuizQ[] = [
  qq("「モナ・リザ」を描いた画家は？", ["レオナルド・ダ・ヴィンチ", "ミケランジェロ", "ラファエロ", "レンブラント"], 0),
  qq("「ひまわり」を描いた画家は？", ["ゴッホ", "モネ", "ピカソ", "セザンヌ"], 0),
  qq("「睡蓮」の連作で知られる画家は？", ["モネ", "ルノワール", "ドガ", "マネ"], 0),
  qq("「ゲルニカ」を描いた画家は？", ["ピカソ", "ダリ", "ミロ", "ゴヤ"], 0),
  qq("「真珠の耳飾りの少女」を描いた画家は？", ["フェルメール", "レンブラント", "ルーベンス", "ブリューゲル"], 0),
  qq("「叫び」を描いた画家は？", ["ムンク", "クリムト", "シーレ", "カンディンスキー"], 0),
  qq("「神奈川沖浪裏」を描いた浮世絵師は？", ["葛飾北斎", "歌川広重", "喜多川歌麿", "東洲斎写楽"], 0),
  qq("「記憶の固執（溶ける時計）」を描いた画家は？", ["ダリ", "マグリット", "エルンスト", "ピカソ"], 0),
  qq("システィーナ礼拝堂の天井画を描いたのは？", ["ミケランジェロ", "ダ・ヴィンチ", "ラファエロ", "ボッティチェリ"], 0),
  qq("「夜警」を描いた画家は？", ["レンブラント", "フェルメール", "ハルス", "ステーン"], 0),
  qq("「アテネの学堂」を描いた画家は？", ["ラファエロ", "ミケランジェロ", "ティツィアーノ", "ジョット"], 0),
  qq("美人画で有名な浮世絵師は？", ["喜多川歌麿", "葛飾北斎", "東洲斎写楽", "鈴木春信"], 0),
  qq("水墨画「秋冬山水図」で知られる画家は？", ["雪舟", "狩野永徳", "尾形光琳", "俵屋宗達"], 0),
  qq("「燕子花図屏風」を描いたのは？", ["尾形光琳", "俵屋宗達", "酒井抱一", "狩野探幽"], 0),
  qq("「星月夜」を描いた画家は？", ["ゴッホ", "モネ", "ゴーギャン", "ロートレック"], 0),
  qq("「ヴィーナスの誕生」を描いた画家は？", ["ボッティチェリ", "ラファエロ", "カラヴァッジョ", "ベラスケス"], 0),
];
const SPORTS: QuizQ[] = [
  qq("サッカーで1チームのピッチ上の選手数は？", ["11人", "10人", "9人", "12人"], 0),
  qq("マラソンの正式な距離は？", ["42.195km", "40km", "42km", "45km"], 0),
  qq("バスケットボールで3ポイントラインの外からの得点は？", ["3点", "2点", "4点", "1点"], 0),
  qq("野球で1試合（通常）のイニング数は？", ["9回", "7回", "12回", "5回"], 0),
  qq("ラグビーでトライは何点？", ["5点", "3点", "7点", "2点"], 0),
  qq("バレーボール（ラリーポイント制）でセットを取る点数は通常何点？", ["25点", "21点", "15点", "30点"], 0),
  qq("バドミントンでゲームを取る点数は通常何点？", ["21点", "25点", "11点", "15点"], 0),
  qq("卓球でゲームを取る点数は通常何点？", ["11点", "21点", "15点", "25点"], 0),
  qq("テニスで0点のことを何という？", ["ラブ", "ゼロ", "デュース", "エース"], 0),
  qq("オリンピック（夏季）は何年ごとに開催される？", ["4年", "2年", "5年", "3年"], 0),
  qq("柔道で一本になるのはどんなとき？", ["技が完璧に決まったとき", "10秒押さえたとき", "場外に出たとき", "指導が3回出たとき"], 0),
  qq("ゴルフでパーより1打少なくホールアウトすることを？", ["バーディー", "イーグル", "ボギー", "アルバトロス"], 0),
  qq("相撲の土俵の直径はおよそ？", ["約4.55m", "約3m", "約6m", "約10m"], 0),
  qq("水泳の自由形で最も速い泳法は一般に？", ["クロール", "平泳ぎ", "背泳ぎ", "バタフライ"], 0),
  qq("サッカーのワールドカップは何年ごとに開催される？", ["4年", "2年", "毎年", "5年"], 0),
  qq("野球でフォアボールが何個で押し出しになる？", ["満塁で1個", "2個", "3個", "ならない"], 0),
];
const ITQ: QuizQ[] = [
  qq("CPUの役割は？", ["計算や処理を行う中心装置", "データを保存する装置", "画面を表示する装置", "通信を行う装置"], 0),
  qq("RAM（メモリ）の特徴は？", ["電源を切ると内容が消える", "永久に保存できる", "印刷に使う", "音を出す装置"], 0),
  qq("URLとは何のこと？", ["ウェブページの住所（アドレス）", "パスワードの一種", "画像の形式", "ウイルスの名前"], 0),
  qq("HTMLの役割は？", ["ウェブページの構造を作る言語", "画像を圧縮する技術", "メールを送る仕組み", "OSの名前"], 0),
  qq("クラウドとは？", ["インターネット経由で使うサーバーやサービス", "雲の天気予報", "パソコンの画面", "ケーブルの束"], 0),
  qq("IoTとは？", ["モノがインターネットにつながる仕組み", "新しいSNS", "ゲームの種類", "プログラミング言語"], 0),
  qq("VPNの主な目的は？", ["通信を暗号化して安全につなぐ", "通信速度を必ず上げる", "無料でWi-Fiを使う", "ウイルスを消す"], 0),
  qq("フィッシング詐欺とは？", ["偽サイトで個人情報を盗む手口", "釣りゲームの大会", "メールを大量に送ること", "パスワードを忘れること"], 0),
  qq("QRコードの「QR」の意味は？", ["Quick Response（素早い応答）", "Quality Record", "Quiet Reading", "Quantum Register"], 0),
  qq("OSの例として正しいものは？", ["WindowsやAndroid", "Excel", "Chrome", "Wi-Fi"], 0),
  qq("バグとは？", ["プログラムの誤りや不具合", "昆虫型ロボット", "データの単位", "保存ボタンのこと"], 0),
  qq("1GBは何MB？", ["1024MB", "100MB", "1000MBちょうど（規格上は1024）", "512MB"], 0),
  qq("サーバーの役割は？", ["データやサービスを提供するコンピューター", "机の代わり", "電気を供給する装置", "画面を映す機械"], 0),
  qq("ドメインとは？", ["インターネット上の住所の一部（例: example.com）", "パスワードの強さ", "フォルダの名前", "メールの件名"], 0),
  qq("二要素認証とは？", ["2つの方法を組み合わせて本人確認する仕組み", "2回パスワードを打つこと", "2人で使うアカウント", "予備のメールアドレス"], 0),
  qq("AI（人工知能）の説明として適切なのは？", ["データから学習して判断や生成を行う技術", "人間の脳のコピー", "自動で動くロボット全般", "高速な計算機のこと"], 0),
];
const SAFETY: QuizQ[] = [
  qq("大きな地震が起きたとき、まず何をすべき？", ["頭を守り安全な場所で身を守る", "すぐ外へ走る", "エレベーターで避難する", "火を消しに行く"], 0),
  qq("地震のときエレベーターに乗っていたら？", ["全ての階のボタンを押し最初に止まった階で降りる", "そのまま待つ", "非常ボタンを押し続ける", "扉をこじ開ける"], 0),
  qq("津波警報が出たらどうする？", ["すぐ高い場所へ避難する", "海の様子を見に行く", "車で海岸沿いを走る", "家で待つ"], 0),
  qq("火事で煙が充満しているときの避難方法は？", ["姿勢を低くし、濡れタオル等で口を覆う", "走って一気に抜ける", "窓を全部開ける", "エレベーターを使う"], 0),
  qq("消火器を使うときの合言葉「ピノキオ」のピは？", ["ピンを抜く", "ピストルを構える", "ピッと鳴らす", "ピントを合わせる"], 0),
  qq("非常用持ち出し袋に入れる水の目安は1人1日何リットル？", ["約3リットル", "約1リットル", "約10リットル", "約500ml"], 0),
  qq("大雨で川が増水しているとき、正しい行動は？", ["川に近づかない", "様子を見に行く", "橋の下で雨宿りする", "車で川沿いを通る"], 0),
  qq("避難所へ行く前に家で確認することは？", ["ガス・電気・戸締まり", "テレビの録画予約", "洗濯物を取り込む", "冷蔵庫の中身を食べる"], 0),
  qq("災害用伝言ダイヤルの番号は？", ["171", "110", "119", "177"], 0),
  qq("家具の転倒防止として有効なのは？", ["L字金具や突っ張り棒で固定する", "家具の上に重い物を置く", "壁から離して置く", "キャスターを付ける"], 0),
  qq("台風が近づいているとき、外で飛ばされやすいものは？", ["植木鉢や物干し竿は室内へ入れる", "そのままにしておく", "ベランダにまとめて置く", "隣の家に預ける"], 0),
  qq("雷が鳴り始めたらどうする？", ["建物や車の中に避難する", "木の下で雨宿りする", "傘を高く上げる", "高い場所へ行く"], 0),
  qq("AEDはどんなときに使う？", ["心臓が止まった（反応と呼吸がない）人への救命", "骨折したとき", "熱中症のとき", "やけどをしたとき"], 0),
  qq("熱中症の疑いがある人への応急手当ては？", ["涼しい場所で体を冷やし水分・塩分を取る", "毛布をかけて温める", "運動を続けさせる", "日向で休ませる"], 0),
  qq("緊急地震速報が鳴ったら？", ["身を守る行動を取り、周囲の安全を確認する", "すぐに電話をかける", "窓を開けに行く", "外に飛び出す"], 0),
  qq("避難するときの服装で適切なのは？", ["ヘルメットや帽子、運動靴、長袖長ズボン", "サンダルと半袖", "スカートとヒール", "レインコートだけ"], 0),
];
/* ---------------- 11. 時計の読み方（難易度つき） ---------------- */
function genClockQs(diff: number): QuizQ[] {
  const fmtT = (h: number, m: number) => (m === 0 ? `${h}時ちょうど` : `${h}時${m}分`);
  const qs: QuizQ[] = [];
  for (let i = 0; i < 15; i++) {
    const h = 1 + Math.floor(Math.random() * 12);
    const m = diff === 1 ? Math.floor(Math.random() * 12) * 5
      : diff === 2 ? (Math.random() < 0.75 ? Math.floor(Math.random() * 12) * 5 : Math.floor(Math.random() * 60))
      : Math.floor(Math.random() * 60);
    const cand = new Set<string>([fmtT(h, m)]);
    const alts: [number, number][] = [[h, (m + 5) % 60], [h % 12 + 1, m], [h, (m + 55) % 60], [(h + 10) % 12 + 1, (m + 30) % 60], [h, (m + 15) % 60]];
    for (const [ah, am] of alts) { if (cand.size >= 4) break; cand.add(fmtT(ah, am)); }
    const ch = shuffle([...cand]);
    qs.push({ q: "この時計は何時何分？", choices: ch, a: ch.indexOf(fmtT(h, m)), clock: { h, m } });
  }
  return qs;
}
export function ClockreadApp() {
  const [seed, setSeed] = useState(0);
  const [diff, setDiff] = useLocal("webos.newlearn.clockread.diff.v1", 2);
  const qs = useMemo(() => genClockQs(diff), [seed, diff]);
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={SECT}>{t("難易度")}</span>
        <Tabs value={String(diff)} onChange={(v) => { setDiff(Number(v)); setSeed((s) => s + 1); }} items={[1, 2, 3].map((d) => ({ value: String(d), label: d === 1 ? t("5分刻み") : d === 2 ? t("ふつう") : t("1分刻み") }))} />
        <button className={BTN2} onClick={() => setSeed((s) => s + 1)}><LucideGlyph name="shuffle" size={13} /> {t("新しい問題を作る")}</button>
      </div>
      <Quiz key={`${seed}-${diff}`} id="clockread" icon="clock" title={t("時計の読み方")} questions={qs} />
    </div>
  );
}

/* ---------------- 12. お金の数え方（難易度つき） ---------------- */
function genMoneyQs(diff: number): QuizQ[] {
  const denoms = diff === 1 ? [1000, 500, 100, 50, 10, 5, 1] : [10000, 5000, 1000, 500, 100, 50, 10, 5, 1];
  const maxCount = diff === 1 ? 3 : diff === 3 ? 6 : 4;
  const qs: QuizQ[] = [];
  for (let i = 0; i < 9; i++) {
    const kinds = shuffle(denoms).slice(0, 3 + Math.floor(Math.random() * 3));
    const money: [number, number][] = kinds.map((d) => [d, 1 + Math.floor(Math.random() * maxCount)]);
    const total = money.reduce((s, [d, c]) => s + d * c, 0);
    const q = mkNumQ("次のお金は全部でいくら？", total, "円",
      money.map(([d, c]) => `${d.toLocaleString()}円×${c}`).join("＋") + `＝${total.toLocaleString()}円`);
    q.money = money;
    qs.push(q);
  }
  for (let i = 0; i < 6; i++) {
    const price = diff === 3 ? 300 + Math.floor(Math.random() * 90) * 97 : 100 + Math.floor(Math.random() * 40) * 37;
    const pay = denoms.find((d) => d > price) ?? 10000;
    qs.push(mkNumQ(`${price}円の買い物をして${pay.toLocaleString()}円札を出しました。お釣りはいくら？`, pay - price, "円",
      `${pay.toLocaleString()}円−${price.toLocaleString()}円＝${(pay - price).toLocaleString()}円`));
  }
  return shuffle(qs);
}
export function MoneyquizApp() {
  const [seed, setSeed] = useState(0);
  const [diff, setDiff] = useLocal("webos.newlearn.moneyquiz.diff.v1", 2);
  const qs = useMemo(() => genMoneyQs(diff), [seed, diff]);
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={SECT}>{t("難易度")}</span>
        <Tabs value={String(diff)} onChange={(v) => { setDiff(Number(v)); setSeed((s) => s + 1); }} items={[1, 2, 3].map((d) => ({ value: String(d), label: d === 1 ? t("やさしい") : d === 2 ? t("ふつう") : t("むずかしい") }))} />
        <button className={BTN2} onClick={() => setSeed((s) => s + 1)}><LucideGlyph name="shuffle" size={13} /> {t("新しい問題を作る")}</button>
      </div>
      <Quiz key={`${seed}-${diff}`} id="moneyquiz" icon="coins" title={t("お金の数え方")} questions={qs} />
    </div>
  );
}

/* ---------------- 13. 交通標識クイズ（標識一覧つき） ---------------- */
export function TrafficquizApp() {
  const [mode, setMode] = useLocal<"quiz" | "signs">("webos.newlearn.trafficquiz.mode.v1", "quiz");
  const [query, setQuery] = useState("");
  const signsFiltered = TRAFFIC.filter((q) => !query || q.choices[q.a].includes(query));
  return (
    <div className={ROOT}>
      <div>
        <Tabs value={mode} onChange={setMode} items={[
          { value: "quiz", label: t("クイズ") },
          { value: "signs", label: t("標識一覧") },
        ]} />
      </div>
      {mode === "quiz" ? (
        <Quiz id="trafficquiz" icon="🚸" title={t("交通標識クイズ")} questions={TRAFFIC} />
      ) : (
        <>
          <Head id="trafficquiz" icon="🚸" title={t("交通標識クイズ")} />
          <label className={LBL}>{t("標識を検索")}
            <input className={IN} value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            {signsFiltered.map((q, i) => (
              <div key={i} className={CARD + " text-center"}>
                {q.sign && <SignArt k={q.sign} />}
                <div className="mt-1 font-semibold">{q.choices[q.a]}</div>
              </div>
            ))}
            {signsFiltered.length === 0 && <div className="text-sm text-slate-500 dark:text-slate-400">{t("見つかりませんでした")}</div>}
          </div>
        </>
      )}
    </div>
  );
}

/* ---------------- 14. 音楽理論クイズ ---------------- */
export function MusictheoryApp() {
  return <Quiz id="musictheory" icon="music" title={t("音楽理論クイズ")} questions={MUSIC} />;
}

/* ---------------- 15. 化学式クイズ ---------------- */
export function ChemquizApp() {
  return <Quiz id="chemquiz" icon="⚗️" title={t("化学式クイズ")} questions={CHEM} />;
}

/* ---------------- 16. 宇宙クイズ ---------------- */
export function SpacequizApp() {
  return <Quiz id="spacequiz" icon="rocket" title={t("宇宙クイズ")} questions={SPACE} />;
}

/* ---------------- 17. 美術クイズ ---------------- */
export function ArtquizApp() {
  return <Quiz id="artquiz" icon="palette" title={t("美術クイズ")} questions={ART} />;
}

/* ---------------- 18. スポーツクイズ ---------------- */
export function SportsquizApp() {
  return <Quiz id="sportsquiz" icon="⚽" title={t("スポーツクイズ")} questions={SPORTS} />;
}

/* ---------------- 19. IT用語クイズ ---------------- */
export function ItquizApp() {
  return <Quiz id="itquiz" icon="monitor" title={t("IT用語クイズ")} questions={ITQ} />;
}

/* ---------------- 20. 防災クイズ ---------------- */
export function SafetyquizApp() {
  return <Quiz id="safetyquiz" icon="🦺" title={t("防災クイズ")} questions={SAFETY} />;
}
