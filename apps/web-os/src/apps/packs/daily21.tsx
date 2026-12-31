import { useEffect, useMemo, useRef, useState } from "react";
import { NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily21";
import { I18nText } from "../../components/I18nText";

/* ---------- daily21 共通部品（daily20 と同型） ---------- */
const ACC: Record<string, { chip: string; grad: string; bar: string }> = {
  sky: { chip: "bg-sky-500/15 text-sky-300 ring-sky-400/40", grad: "from-sky-500/20", bar: "bg-sky-500" },
  emerald: { chip: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/40", grad: "from-emerald-500/20", bar: "bg-emerald-500" },
  amber: { chip: "bg-amber-500/15 text-amber-300 ring-amber-400/40", grad: "from-amber-500/20", bar: "bg-amber-500" },
  violet: { chip: "bg-violet-500/15 text-violet-300 ring-violet-400/40", grad: "from-violet-500/20", bar: "bg-violet-500" },
};
function Head({ icon, title, sub, acc }: { icon: string; title: string; sub: string; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return (
    <div className="flex items-center gap-3">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ring-1 ${a.chip}`}><NamedIcon name={icon} size={20} /></div>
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
function Bar({ pct, acc }: { pct: number; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return <div className="h-2.5 overflow-hidden rounded-full bg-slate-700/60"><div className={`h-full rounded-full ${a.bar}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></div>;
}
function CopyBtn({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button className={BTN2} onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); } catch { /* clipboard unavailable */ } }}>
      {ok ? <I18nText jp={"コピーしました"} /> : label}
    </button>
  );
}
const pad2 = (n: number) => String(n).padStart(2, "0");
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const fmtN = (n: number, d = 0) => n.toLocaleString("ja-JP", { minimumFractionDigits: 0, maximumFractionDigits: d });
const fmtYen = (n: number) => `¥${fmtN(Math.round(n))}`;
const addDays = (dateStr: string, days: number) => { const d = new Date(`${dateStr}T00:00:00`); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };

/* ---------------- 水分補給トラッカー ---------------- */
// 1.1 (2026-12-26, daily rotation): drink kinds with a per-kind
// breakdown, a time-of-day pace check (expected intake between
// 8:00 and 22:00), 7-day average / achievement rate, goal presets,
// and input clamps. Old logs without `kind` count as water.
interface DrinkLog { date: string; ml: number; kind?: string }
const DRINK_PRESETS = [100, 200, 250, 350, 500];
const DRINK_KINDS = ["水", "お茶", "コーヒー", "スポーツドリンク", "その他"];
export function HydrationApp() {
  const [goal, setGoal] = useLocal<number>("webos.hydration.goal.v1", 2000);
  const [logs, setLogs] = useLocal<DrinkLog[]>("webos.hydration.logs.v1", []);
  const [custom, setCustom] = useState("");
  const [kind, setKind] = useState("水");
  const today = todayStr();
  const todayMl = logs.filter((l) => l.date === today).reduce((s, l) => s + l.ml, 0);
  const pct = goal > 0 ? (todayMl / goal) * 100 : 0;
  const last7 = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6);
    return { date: d, ml: logs.filter((l) => l.date === d).reduce((s, l) => s + l.ml, 0) };
  }), [logs, today]);
  const streak = useMemo(() => {
    let s = 0; let d = today;
    if (logs.filter((l) => l.date === d).reduce((a, l) => a + l.ml, 0) < goal) d = addDays(d, -1);
    while (logs.filter((l) => l.date === d).reduce((a, l) => a + l.ml, 0) >= goal && goal > 0) { s++; d = addDays(d, -1); }
    return s;
  }, [logs, today, goal]);
  const add = (ml: number) => { if (ml > 0 && ml <= 3000) setLogs((p) => [...p, { date: today, ml, kind }]); };
  const byKind = DRINK_KINDS.map((k) => ({ k, ml: logs.filter((l) => l.date === today && (l.kind ?? "水") === k).reduce((s, l) => s + l.ml, 0) })).filter((x) => x.ml > 0);
  const avg7 = last7.reduce((s, x) => s + x.ml, 0) / 7;
  const achieved7 = last7.filter((x) => goal > 0 && x.ml >= goal).length;
  // Pace check: spread the goal evenly over 8:00-22:00.
  const now = new Date();
  const dayFrac = Math.min(1, Math.max(0, (now.getHours() + now.getMinutes() / 60 - 8) / 14));
  const expectedMl = Math.round(goal * dayFrac);
  const paceDiff = todayMl - expectedMl;
  const summary = [t("水分補給トラッカー"), `${t("今日")}：${fmtN(todayMl)} / ${fmtN(goal)} ml（${fmtN(pct)}%）`, ...byKind.map((x) => `・${t(x.k)}：${fmtN(x.ml)} ml`), `${t("目標達成の連続日数")}：${fmtN(streak)}${t("日")}`, `${t("直近7日の平均")}：${fmtN(Math.round(avg7))} ml`, ...last7.map((x) => `${x.date}：${fmtN(x.ml)} ml`)].join("\n");
  return (
    <div className={ROOT}>
      <Head icon="glass-water" title={t("水分補給トラッカー")} sub={t("1日の水分量を記録して目標達成を目指す")} acc="sky" />
      <p className="text-xs text-slate-400">{t("飲んだ量をボタンで記録すると、今日の進捗・直近7日の推移・目標達成の連続日数が分かります。記録はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("今日の水分量")} v={`${fmtN(todayMl)} ml`} acc="sky" />
        <Kpi k={t("目標まであと")} v={todayMl >= goal ? t("達成！") : `${fmtN(goal - todayMl)} ml`} acc="emerald" />
        <Kpi k={t("連続達成")} v={`${fmtN(streak)} ${t("日")}`} acc="amber" />
      </div>
      <Bar pct={pct} acc="sky" />
      <p className="text-xs text-slate-400">{t("今の時刻までの目安")} {fmtN(expectedMl)} ml ・ {paceDiff >= 0 ? `${t("目安より")} +${fmtN(paceDiff)} ml` : `${t("目安より")} ${fmtN(paceDiff)} ml`}{byKind.length > 0 ? ` ・ ${byKind.map((x) => `${t(x.k)} ${fmtN(x.ml)}ml`).join(" / ")}` : ""}</p>
      <div>
        <div className={LBL}>{t("飲んだ量を記録")}</div>
        <div className="mb-2 flex flex-wrap gap-2">
          {DRINK_KINDS.map((k) => <button key={k} className={kind === k ? BTN : BTN2} onClick={() => setKind(k)}>{t(k)}</button>)}
        </div>
        <div className="flex flex-wrap gap-2">
          {DRINK_PRESETS.map((ml) => <button key={ml} className={BTN} onClick={() => add(ml)}>+{ml} ml</button>)}
        </div>
        <div className="mt-2 flex gap-2">
          <input className={IN} type="number" min={1} placeholder="ml" value={custom} onChange={(e) => setCustom(e.target.value)} />
          <button className={BTN2} onClick={() => { add(parseInt(custom) || 0); setCustom(""); }}>{t("追加")}</button>
          <button className={BTN2} onClick={() => setLogs((p) => { const i = p.map((l, ix) => ({ l, ix })).filter((x) => x.l.date === today).pop(); return i ? p.filter((_, ix) => ix !== i.ix) : p; })}>{t("今日の最後の1件を取り消す")}</button>
        </div>
      </div>
      <div>
        <div className={LBL}>{t("1日の目標 (ml)")}</div>
        <div className="flex flex-wrap items-center gap-2">
          {[1500, 2000, 2500, 3000].map((g) => <button key={g} className={goal === g ? BTN : BTN2} onClick={() => setGoal(g)}>{fmtN(g)}</button>)}
          <input className={IN} type="number" min={100} max={10000} step={100} value={goal} onChange={(e) => { const v = parseInt(e.target.value); if (Number.isFinite(v)) setGoal(Math.min(10000, Math.max(100, v))); }} />
        </div>
      </div>
      <div>
        <div className={LBL}>{t("直近7日")}（{t("平均")} {fmtN(Math.round(avg7))} ml ・ {t("達成")} {fmtN(achieved7)}/7{t("日")}）</div>
        <div className="space-y-1">
          {last7.map((x) => (
            <div key={x.date} className="flex items-center gap-2 text-xs">
              <span className="w-20 shrink-0 text-slate-400">{x.date.slice(5)}</span>
              <div className="flex-1"><Bar pct={goal > 0 ? (x.ml / goal) * 100 : 0} acc={x.ml >= goal ? "emerald" : "sky"} /></div>
              <span className="w-20 shrink-0 text-right font-mono">{fmtN(x.ml)} ml</span>
            </div>
          ))}
        </div>
      </div>
      <CopyBtn text={summary} label={t("サマリーをコピー")} />
    </div>
  );
}

/* ---------------- タイピングテスト ---------------- */
// 1.6 (2026-12-26, daily rotation): Japanese sentences scored in
// chars/min alongside the English WPM mode, per-mode best and
// last-5 average, mistake count, paste blocking, and a fix so a
// run that completes on the very first input event still finishes
// (the start timestamp used to be read stale). Old results without
// `mode` count as English.
const TYPE_TEXTS = [
  "the quick brown fox jumps over the lazy dog",
  "practice makes perfect every single day",
  "typing fast and accurately takes steady practice",
  "hello world this is a simple typing test",
  "keep your eyes on the screen not the keyboard",
  "a journey of a thousand miles begins with one step",
  "the early bird catches the worm every morning",
  "good tools make hard work feel much lighter",
];
const TYPE_TEXTS_JA = [
  "きょうはよい天気なので公園を散歩しました",
  "練習を続ければ必ず上達すると信じています",
  "新しい道具を使うと仕事がずっと楽になります",
  "朝ごはんをしっかり食べて一日を始めよう",
  "本を読む時間は心を豊かにしてくれます",
  "友達と話すと新しい発見がたくさんあります",
];
interface TypeResult { date: string; wpm: number; acc: number; secs: number; mode?: string }
export function TypingtestApp() {
  const [idx, setIdx] = useLocal<number>("webos.typingtest.idx.v1", 0);
  const [results, setResults] = useLocal<TypeResult[]>("webos.typingtest.results.v1", []);
  const [mode, setMode] = useLocal<string>("webos.typingtest.mode.v1", "en");
  const texts = mode === "ja" ? TYPE_TEXTS_JA : TYPE_TEXTS;
  const target = texts[idx % texts.length];
  const [typed, setTyped] = useState("");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [finished, setFinished] = useState<TypeResult | null>(null);
  const [, setTick] = useState(0);
  const timerRef = useRef<number | null>(null);
  useEffect(() => () => { if (timerRef.current) window.clearInterval(timerRef.current); }, []);
  const correct = useMemo(() => { let c = 0; for (let i = 0; i < typed.length; i++) if (typed[i] === target[i]) c++; return c; }, [typed, target]);
  const mistakes = typed.length - correct;
  const elapsed = startedAt && !finished ? Math.max(0, (Date.now() - startedAt) / 1000) : finished ? finished.secs : 0;
  const scoreOf = (c: number, secs: number) => secs > 0 ? (mode === "ja" ? c : c / 5) / (secs / 60) : 0;
  const liveWpm = scoreOf(correct, elapsed);
  const onChange = (v: string) => {
    if (finished) return;
    const start = startedAt ?? Date.now();
    if (!startedAt) {
      setStartedAt(start);
      timerRef.current = window.setInterval(() => setTick((x) => x + 1), 250);
    }
    const nv = v.slice(0, target.length);
    setTyped(nv);
    if (nv.length >= target.length) {
      const secs = Math.max(1, (Date.now() - start) / 1000);
      const c = [...nv].filter((ch, i) => ch === target[i]).length;
      const r: TypeResult = { date: todayStr(), wpm: Math.round(scoreOf(c, secs)), acc: Math.round((c / target.length) * 100), secs: Math.round(secs), mode };
      setFinished(r);
      setResults((p) => [r, ...p].slice(0, 60));
      if (timerRef.current) window.clearInterval(timerRef.current);
    }
  };
  const reset = (next: boolean) => {
    if (next) setIdx((p) => (p + 1) % texts.length);
    setTyped(""); setStartedAt(null); setFinished(null);
    if (timerRef.current) window.clearInterval(timerRef.current);
  };
  const switchMode = (m: string) => { setMode(m); setTyped(""); setStartedAt(null); setFinished(null); if (timerRef.current) window.clearInterval(timerRef.current); };
  const modeResults = results.filter((r) => (r.mode ?? "en") === mode);
  const best = modeResults.reduce((m, r) => Math.max(m, r.wpm), 0);
  const avg5 = modeResults.length ? Math.round(modeResults.slice(0, 5).reduce((s, r) => s + r.wpm, 0) / Math.min(5, modeResults.length)) : 0;
  const unit = mode === "ja" ? t("文字/分") : "WPM";
  return (
    <div className={ROOT}>
      <Head icon="keyboard" title={t("タイピングテスト")} sub={t("英文を打って速度と正確さを測る")} acc="violet" />
      <p className="text-xs text-slate-400">{t("表示された文章をそのまま入力してください。打ち終わると速度（英文はWPM・日本語は文字/分）と正確率を記録します。記録はこの端末に保存されます。")}</p>
      <div className="flex flex-wrap gap-2">
        <button className={mode === "en" ? BTN : BTN2} onClick={() => switchMode("en")}>{t("英文")}</button>
        <button className={mode === "ja" ? BTN : BTN2} onClick={() => switchMode("ja")}>{t("日本語")}</button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={unit} v={finished ? fmtN(finished.wpm) : fmtN(Math.round(liveWpm))} acc="violet" />
        <Kpi k={t("正確率")} v={typed.length ? `${fmtN(Math.round((correct / typed.length) * 100))}%` : "—"} acc="sky" />
        <Kpi k={t("自己ベスト")} v={best ? `${fmtN(best)} ${unit}` : "—"} acc="amber" />
      </div>
      <p className="text-xs text-slate-400">{t("進捗")} {fmtN(typed.length)}/{fmtN(target.length)} ・ {t("ミス")} {fmtN(mistakes)} ・ {fmtN(Math.floor(elapsed))}{t("秒")}{avg5 ? ` ・ ${t("直近5回の平均")} ${fmtN(avg5)} ${unit}` : ""}</p>
      <Bar pct={target.length ? (typed.length / target.length) * 100 : 0} acc="violet" />
      <div className="rounded-2xl bg-slate-800/60 p-3 font-mono text-base leading-relaxed ring-1 ring-slate-600">
        {target.split("").map((ch, i) => (
          <span key={i} className={i < typed.length ? (typed[i] === ch ? "text-emerald-300" : "bg-rose-500/30 text-rose-300") : i === typed.length ? "bg-slate-500/40 text-slate-200" : "text-slate-400"}>{ch}</span>
        ))}
      </div>
      <textarea className={IN} rows={2} value={typed} onChange={(e) => onChange(e.target.value)} onPaste={(e) => e.preventDefault()} placeholder={t("ここに入力すると計測開始")} disabled={!!finished} />
      {finished && <p className="text-sm text-emerald-300">{t("完了！")} {fmtN(finished.wpm)} {unit} / {t("正確率")} {fmtN(finished.acc)}% / {fmtN(finished.secs)}{t("秒")}</p>}
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={() => reset(false)}>{t("もう一度")}</button>
        <button className={BTN2} onClick={() => reset(true)}>{t("次の文章")}</button>
      </div>
      {results.length > 0 && (
        <div>
          <div className={LBL}>{t("最近の結果")}</div>
          <div className="space-y-1 text-xs">
            {results.slice(0, 8).map((r, i) => <div key={i} className="flex justify-between rounded-lg bg-slate-800/50 px-2 py-1 ring-1 ring-slate-700"><span className="text-slate-400">{r.date} ・ {(r.mode ?? "en") === "ja" ? t("日本語") : t("英文")}</span><span className="font-mono">{fmtN(r.wpm)} {(r.mode ?? "en") === "ja" ? t("文字/分") : "WPM"} ・ {fmtN(r.acc)}% ・ {fmtN(r.secs)}{t("秒")}</span></div>)}
          </div>
          <button className={`${BTN2} mt-2`} onClick={() => setResults([])}>{t("記録を消去")}</button>
        </div>
      )}
    </div>
  );
}

/* ---------------- 目標貯金トラッカー ---------------- */
// 1.1 (2026-12-26, daily rotation): deadline pace (per day / week /
// month needed, overdue warning), backdated entries, quick-deposit
// buttons, per-entry delete, goal-delete undo, and an ETA based on
// the NET last-30-days pace (withdrawals count, future-dated
// entries do not).
interface SaveGoal { id: number; name: string; target: number; deadline: string }
interface SaveEntry { id: number; goalId: number; date: string; amount: number; memo: string }
const daysBetween = (a: string, b: string) => Math.round((new Date(`${b}T00:00:00`).getTime() - new Date(`${a}T00:00:00`).getTime()) / 86400000);
export function SavingsgoalApp() {
  const [goals, setGoals] = useLocal<SaveGoal[]>("webos.savingsgoal.goals.v1", []);
  const [entries, setEntries] = useLocal<SaveEntry[]>("webos.savingsgoal.entries.v1", []);
  const [gForm, setGForm] = useState({ name: "", target: "", deadline: "" });
  const [eForm, setEForm] = useState({ goalId: "", amount: "", memo: "", date: "" });
  const [undo, setUndo] = useState<{ goal: SaveGoal; entries: SaveEntry[] } | null>(null);
  const savedOf = (gid: number) => entries.filter((e) => e.goalId === gid).reduce((s, e) => s + e.amount, 0);
  const totalSaved = goals.reduce((s, g) => s + savedOf(g.id), 0);
  const addGoal = () => {
    const target = parseInt(gForm.target) || 0;
    if (!gForm.name.trim() || target <= 0) return;
    const g: SaveGoal = { id: Date.now(), name: gForm.name.trim(), target, deadline: gForm.deadline };
    setGoals((p) => [...p, g]);
    setEForm((f) => ({ ...f, goalId: String(g.id) }));
    setGForm({ name: "", target: "", deadline: "" });
  };
  const addEntry = (preset?: number) => {
    const gid = parseInt(eForm.goalId) || goals[0]?.id || 0;
    const amount = preset ?? (parseInt(eForm.amount) || 0);
    if (!gid || amount === 0) return;
    setEntries((p) => [...p, { id: Date.now(), goalId: gid, date: eForm.date || todayStr(), amount, memo: eForm.memo.trim() }]);
    setEForm((f) => ({ ...f, amount: "", memo: "" }));
  };
  const deleteGoal = (g: SaveGoal) => {
    setUndo({ goal: g, entries: entries.filter((e) => e.goalId === g.id) });
    setGoals((p) => p.filter((x) => x.id !== g.id));
    setEntries((p) => p.filter((x) => x.goalId !== g.id));
  };
  const loadSample = () => {
    const gid = Date.now();
    setGoals([{ id: gid, name: t("旅行資金"), target: 150000, deadline: addDays(todayStr(), 120) }]);
    setEntries([
      { id: gid + 1, goalId: gid, date: addDays(todayStr(), -30), amount: 20000, memo: t("給料日") },
      { id: gid + 2, goalId: gid, date: addDays(todayStr(), -3), amount: 15000, memo: t("臨時収入") },
    ]);
    setEForm((f) => ({ ...f, goalId: String(gid) }));
  };
  const summary = [t("目標貯金トラッカー"), `${t("貯金総額")}：${fmtYen(totalSaved)}`, ...goals.map((g) => `・${g.name}：${fmtYen(savedOf(g.id))} / ${fmtYen(g.target)}（${fmtN(g.target ? (savedOf(g.id) / g.target) * 100 : 0)}%）`)].join("\n");
  return (
    <div className={ROOT}>
      <Head icon="piggy-bank" title={t("目標貯金トラッカー")} sub={t("目標ごとに貯金の進捗と達成見込みを管理")} acc="emerald" />
      <p className="text-xs text-slate-400">{t("旅行や買い物などの目標を作って入金を記録すると、進捗率と、直近30日のペースで計算した達成見込み日が分かります。記録はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-2 gap-2">
        <Kpi k={t("目標の数")} v={fmtN(goals.length)} acc="emerald" />
        <Kpi k={t("貯金総額")} v={fmtYen(totalSaved)} acc="amber" />
      </div>
      {goals.length === 0 && <button className={BTN2} onClick={loadSample}>{t("サンプルを読み込む")}</button>}
      {undo && <div className="flex items-center gap-2 text-xs text-slate-300"><span>「{undo.goal.name}」{t("を削除しました")}</span><button className={BTN2} onClick={() => { setGoals((p) => [...p, undo.goal]); setEntries((p) => [...p, ...undo.entries]); setUndo(null); }}>{t("取り消す")}</button></div>}
      <div className="space-y-3">
        {goals.map((g) => {
          const saved = savedOf(g.id);
          const pct = g.target ? (saved / g.target) * 100 : 0;
          const recent30 = entries.filter((e) => e.goalId === g.id && e.date >= addDays(todayStr(), -30) && e.date <= todayStr()).reduce((s, e) => s + e.amount, 0);
          const remain = g.target - saved;
          const eta = remain <= 0 ? t("達成！") : recent30 > 0 ? addDays(todayStr(), Math.ceil((remain / recent30) * 30)) : "—";
          const daysLeft = g.deadline ? daysBetween(todayStr(), g.deadline) : null;
          const perDay = daysLeft !== null && daysLeft > 0 && remain > 0 ? Math.ceil(remain / daysLeft) : null;
          return (
            <div key={g.id} className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-600">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold">{g.name}</div>
                <button className={BTN2} onClick={() => deleteGoal(g)}>{t("削除")}</button>
              </div>
              <div className="mt-1 font-mono text-sm">{fmtYen(saved)} / {fmtYen(g.target)}（{fmtN(pct)}%）</div>
              <div className="mt-2"><Bar pct={pct} acc="emerald" /></div>
              <div className="mt-1 text-xs text-slate-400">{t("残り")} {fmtYen(Math.max(0, remain))} ・ {t("達成見込み")}：{eta}{g.deadline ? ` ・ ${t("期限")}：${g.deadline}` : ""}</div>
              {daysLeft !== null && remain > 0 && (
                <div className={`mt-1 text-xs ${daysLeft < 0 ? "text-rose-300" : "text-slate-400"}`}>
                  {daysLeft < 0 ? `${t("期限を")} ${fmtN(-daysLeft)} ${t("日過ぎています")}` : daysLeft === 0 ? t("期限は今日です") : `${t("期限まであと")} ${fmtN(daysLeft)} ${t("日")} ・ ${t("1日あたり")} ${fmtYen(perDay ?? 0)} / ${t("1週間あたり")} ${fmtYen((perDay ?? 0) * 7)} / ${t("1か月あたり")} ${fmtYen(Math.ceil(remain / Math.max(1, daysLeft / 30)))}`}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div>
        <div className={LBL}>{t("入金・出金を記録")}</div>
        <div className="flex flex-wrap gap-2">
          <select className={IN} value={eForm.goalId} onChange={(e) => setEForm((f) => ({ ...f, goalId: e.target.value }))}>
            <option value="">{t("目標を選ぶ")}</option>
            {goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          <input className={IN} type="number" placeholder={t("金額（マイナスで出金）")} value={eForm.amount} onChange={(e) => setEForm((f) => ({ ...f, amount: e.target.value }))} />
          <input className={IN} placeholder={t("メモ")} value={eForm.memo} onChange={(e) => setEForm((f) => ({ ...f, memo: e.target.value }))} />
          <input className={IN} type="date" value={eForm.date} onChange={(e) => setEForm((f) => ({ ...f, date: e.target.value }))} />
          <button className={BTN} onClick={() => addEntry()}>{t("記録する")}</button>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {[1000, 5000, 10000, 30000].map((a) => <button key={a} className={BTN2} onClick={() => addEntry(a)}>+{fmtYen(a)}</button>)}
        </div>
      </div>
      <div>
        <div className={LBL}>{t("目標を追加")}</div>
        <div className="flex flex-wrap gap-2">
          <input className={IN} placeholder={t("目標名（例：旅行資金）")} value={gForm.name} onChange={(e) => setGForm((f) => ({ ...f, name: e.target.value }))} />
          <input className={IN} type="number" placeholder={t("目標金額")} value={gForm.target} onChange={(e) => setGForm((f) => ({ ...f, target: e.target.value }))} />
          <input className={IN} type="date" value={gForm.deadline} onChange={(e) => setGForm((f) => ({ ...f, deadline: e.target.value }))} />
          <button className={BTN} onClick={addGoal}>{t("追加")}</button>
        </div>
      </div>
      {entries.length > 0 && (
        <div>
          <div className={LBL}>{t("最近の記録")}</div>
          <div className="space-y-1 text-xs">
            {[...entries].sort((a, b) => b.id - a.id).slice(0, 8).map((e) => <div key={e.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-800/50 px-2 py-1 ring-1 ring-slate-700"><span className="text-slate-400">{e.date} ・ {goals.find((g) => g.id === e.goalId)?.name ?? ""}{e.memo ? ` ・ ${e.memo}` : ""}</span><span className="flex items-center gap-2"><span className="font-mono">{e.amount >= 0 ? "+" : ""}{fmtYen(e.amount)}</span><button className={BTN2} onClick={() => setEntries((p) => p.filter((x) => x.id !== e.id))}>{t("削除")}</button></span></div>)}
          </div>
        </div>
      )}
      <CopyBtn text={summary} label={t("サマリーをコピー")} />
    </div>
  );
}
