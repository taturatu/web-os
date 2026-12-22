import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { usePhoneLayout } from "../lib/phoneLayout";

import { t } from "../lib/i18n";
import "./i18n/OonabeApp";
import { I18nText } from "../components/I18nText";
/**
 * 大鍋チャーハン — an HTML5 game by unboring-studio (Flehmen Studio),
 * preinstalled on the user's request (2026-11-27).
 *
 * Embedding: the game is hosted on GitHub Pages and sends no
 * X-Frame-Options / CSP frame-ancestors (re-verified 2026-11-27),
 * so headers do not block framing. The shell, however, is served
 * with COEP: credentialless, and a cross-origin iframe WITHOUT the
 * `credentialless` attribute is blocked by that policy when the
 * framed page sends no CORP header (GitHub Pages sends none) —
 * on the user's device the frame showed Chrome's refusal page.
 * The TikTok URL player hit the same wall and solved it the same
 * way: set the `credentialless` attribute BEFORE assigning src
 * (done via the ref below, never as a JSX src prop). The game
 * loads without credentials in an ephemeral context; it needs no
 * cookies, so play is unaffected.
 *
 * The toolbar above the frame is ours: reload (a fresh frame when a
 * load stalls) and an external link for when the framed copy cannot
 * be reached from the current network. If the frame never reports
 * a load, an honest notice with both actions appears — the window
 * never sits silently blank.
 *
 * 1.3 (B06 renovation): fullscreen, display zoom, a play timer with
 * pause, a break reminder, an auto-retry toggle for stalled loads,
 * load-time readout, a hand-entered score log with best score and a
 * goal, a strategy memo pad, a help panel, and persisted play stats
 * (sessions / total time). The cross-origin game itself is untouched.
 */
const GAME_URL = "https://unboring-studio.com/games/oonabe-chahan/";
const SCORES_KEY = "webos.oonabe.scores.v1";
const GOAL_KEY = "webos.oonabe.goal.v1";
const MEMO_KEY = "webos.oonabe.memo.v1";
const STATS_KEY = "webos.oonabe.stats.v1";
const BREAK_KEY = "webos.oonabe.break-min.v1";

interface ScoreEntry {
  score: number;
  note: string;
  ts: number;
}
interface PlayStats {
  sessions: number;
  totalSec: number;
}

function loadScores(): ScoreEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(SCORES_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => x && typeof x.score === "number") : [];
  } catch { return []; }
}
function loadStats(): PlayStats {
  try {
    const raw = JSON.parse(localStorage.getItem(STATS_KEY) || "{}") as Partial<PlayStats>;
    return { sessions: raw.sessions ?? 0, totalSec: raw.totalSec ?? 0 };
  } catch { return { sessions: 0, totalSec: 0 }; }
}
function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function OonabeApp() {
  const phone = usePhoneLayout();
  const rootRef = useRef<HTMLDivElement>(null);
  const [frameKey, setFrameKey] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [stalled, setStalled] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [panel, setPanel] = useState<"none" | "score" | "memo" | "help">("none");
  const [autoRetry, setAutoRetry] = useState(true);
  const [retryCount, setRetryCount] = useState(0);
  const [loadSec, setLoadSec] = useState<number | null>(null);
  const loadStartRef = useRef<number>(Date.now());

  // Play timer (pausable) and persisted stats.
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const elapsedRef = useRef(0);
  const [stats, setStats] = useState<PlayStats>(loadStats);
  const statsInit = useRef(false);
  const pausedRef = useRef(false);

  const [breakMin, setBreakMin] = useState(() => {
    try { return Number(localStorage.getItem(BREAK_KEY) ?? 0) || 0; } catch { return 0; }
  });
  const [breakShown, setBreakShown] = useState(false);

  const [scores, setScores] = useState<ScoreEntry[]>(loadScores);
  const [scoreInput, setScoreInput] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [goal, setGoal] = useState(() => {
    try { return Number(localStorage.getItem(GOAL_KEY) ?? 0) || 0; } catch { return 0; }
  });
  const [goalInput, setGoalInput] = useState("");
  const [memo, setMemo] = useState(() => {
    try { return localStorage.getItem(MEMO_KEY) || ""; } catch { return ""; }
  });

  // Count one session per mount and keep the running total in storage.
  useEffect(() => {
    if (statsInit.current) return;
    statsInit.current = true;
    setStats((s) => {
      const next = { ...s, sessions: s.sessions + 1 };
      try { localStorage.setItem(STATS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
    const id = window.setInterval(() => {
      if (!pausedRef.current) {
        elapsedRef.current += 1;
        setElapsed(elapsedRef.current);
      }
    }, 1000);
    const saveId = window.setInterval(() => {
      try {
        const raw = loadStats();
        localStorage.setItem(STATS_KEY, JSON.stringify({ sessions: raw.sessions, totalSec: raw.totalSec + 10 }));
      } catch { /* ignore */ }
    }, 10000);
    return () => {
      window.clearInterval(id);
      window.clearInterval(saveId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { pausedRef.current = paused; }, [paused]);

  // Break reminder.
  useEffect(() => {
    if (breakMin > 0 && !breakShown && elapsed >= breakMin * 60) setBreakShown(true);
  }, [elapsed, breakMin, breakShown]);

  const reload = () => {
    loadStartRef.current = Date.now();
    setLoaded(false);
    setStalled(false);
    setLoadSec(null);
    setFrameKey((k) => k + 1);
  };

  // A frame that never fires load within 25s is almost certainly
  // blocked or unreachable from this network — say so, with the
  // two ways out, instead of leaving a silent blank pane. With
  // auto-retry on, reload twice on its own before giving up.
  useEffect(() => {
    if (loaded) {
      setStalled(false);
      return;
    }
    const timer = window.setTimeout(() => {
      if (autoRetry && retryCount < 2) {
        setRetryCount((c) => c + 1);
        reload();
      } else {
        setStalled(true);
      }
    }, 25000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, frameKey, autoRetry, retryCount]);

  const onFrameLoad = () => {
    setLoaded(true);
    setRetryCount(0);
    setLoadSec(Math.max(0, Math.round((Date.now() - loadStartRef.current) / 100) / 10));
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void rootRef.current?.requestFullscreen?.();
    }
  };

  const addScore = () => {
    const score = Math.floor(Number(scoreInput));
    if (!Number.isFinite(score) || score < 0 || scoreInput.trim() === "") return;
    const next = [{ score, note: noteInput.trim(), ts: Date.now() }, ...scores].slice(0, 30);
    setScores(next);
    try { localStorage.setItem(SCORES_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    setScoreInput("");
    setNoteInput("");
  };
  const deleteScore = (ts: number) => {
    const next = scores.filter((s) => s.ts !== ts);
    setScores(next);
    try { localStorage.setItem(SCORES_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };
  const saveGoal = () => {
    const g = Math.floor(Number(goalInput));
    if (!Number.isFinite(g) || g < 0) return;
    setGoal(g);
    try { localStorage.setItem(GOAL_KEY, String(g)); } catch { /* ignore */ }
    setGoalInput("");
  };
  const best = scores.length ? Math.max(...scores.map((s) => s.score)) : null;
  const goalReached = goal > 0 && best !== null && best >= goal;

  const tabBtn = (id: typeof panel, label: string) => (
    <button
      className={`rounded-full px-3 py-1 text-[11px] ${panel === id ? "bg-amber-600 font-semibold text-white" : "bg-white/10 text-amber-50 hover:bg-white/20"}`}
      onClick={() => setPanel(panel === id ? "none" : id)}
    >
      {label}</button>
  );

  return (
    <div ref={rootRef} className="flex h-full flex-col bg-[#17110d]">
      <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-xs text-amber-100/90">
        <span className="text-sm">🥘</span>
        <span className="font-semibold tracking-wide">{t("大鍋チャーハン")}</span>
        <span className="hidden text-[11px] text-amber-100/50 sm:inline">
          {t("unboring-studio の HTML5 ゲーム（タップ／キー操作）")}</span>
        <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[11px]" title={t("プレイ時間")}>
          <span className="inline-flex items-center gap-1"><LucideGlyph name="timer" size={12} /> {fmtTime(elapsed)}</span>
        </span>
        <button className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-amber-50 hover:bg-white/20" onClick={() => setPaused((v) => !v)}>
          {paused ? <I18nText jp={"計測再開"} /> : <I18nText jp={"計測停止"} />}</button>
        {loadSec !== null && (
          <span className="text-[11px] text-amber-100/50">{t("読み込み {sec} 秒", { "sec": loadSec })}</span>
        )}
        <span className="flex-1" />
        <label className="flex items-center gap-1 text-[11px] text-amber-100/70">
          {t("拡大")}
          <select value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="rounded-lg bg-white/10 px-1.5 py-1 text-[11px] text-amber-50 outline-none [&>option]:text-black">
            {[0.75, 1, 1.25, 1.5].map((z) => <option key={z} value={z}>{Math.round(z * 100)}%</option>)}
          </select>
        </label>
        <button
          onClick={toggleFullscreen}
          className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-amber-50 hover:bg-white/20"
          title={t("全画面で表示")}
        >
          {<I18nText jp={"全画面"} />}</button>
        <button
          onClick={reload}
          className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-amber-50 hover:bg-white/20"
          title={t("ゲームを読み込み直す")}
        >
          {t("⟳ 再読み込み")}</button>
        <a
          href={GAME_URL}
          target="_blank"
          rel="noreferrer"
          className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-amber-50 hover:bg-white/20"
          title={t("ゲームの公式ページを新しいタブで開く")}
        >
          {<I18nText jp={"公式ページ"} />}</a>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 px-3 pb-1.5 text-xs">
        {tabBtn("score", t("スコア記録"))}
        {tabBtn("memo", t("攻略メモ"))}
        {tabBtn("help", t("ヘルプ"))}
        <label className="flex items-center gap-1 text-[11px] text-amber-100/70">
          {t("休憩リマインダー")}
          <select
            value={breakMin}
            onChange={(e) => {
              const v = Number(e.target.value);
              setBreakMin(v);
              setBreakShown(false);
              try { localStorage.setItem(BREAK_KEY, String(v)); } catch { /* ignore */ }
            }}
            className="rounded-lg bg-white/10 px-1.5 py-1 text-[11px] text-amber-50 outline-none [&>option]:text-black"
          >
            <option value={0}>{t("オフ")}</option>
            <option value={15}>{t("15分")}</option>
            <option value={30}>{t("30分")}</option>
            <option value={60}>{t("60分")}</option>
          </select>
        </label>
        <button
          className={`rounded-full px-3 py-1 text-[11px] ${autoRetry ? "bg-emerald-700 font-semibold text-white" : "bg-white/10 text-amber-50 hover:bg-white/20"}`}
          onClick={() => setAutoRetry((v) => !v)}
          title={t("読み込みが止まったら自動で読み込み直す")}
        >
          {t("自動リトライ")}: {autoRetry ? "ON" : "OFF"}</button>
        <span className="ml-auto text-[11px] text-amber-100/50">
          {t("プレイ回数 {count} 回", { "count": stats.sessions })} ／ {t("累計 {min} 分", { "min": Math.floor(stats.totalSec / 60) })}
        </span>
      </div>

      {breakShown && (
        <div className="mx-3 mb-2 flex items-center gap-2 rounded-2xl bg-amber-600/90 px-4 py-2 text-xs font-medium text-white">
          <span>{t("プレイが {min} 分を超えました。少し休憩しませんか？", { "min": breakMin })}</span>
          <button className="ml-auto rounded-full bg-white/20 px-3 py-1 hover:bg-white/30" onClick={() => setBreakShown(false)}>
            {t("閉じる")}</button>
        </div>
      )}

      {panel === "score" && (
        <div className="mx-3 mb-2 rounded-2xl bg-white/5 p-3 text-xs text-amber-50 ring-1 ring-white/10">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min={0}
              value={scoreInput}
              onChange={(e) => setScoreInput(e.target.value)}
              placeholder={t("スコアを入力")}
              className="w-32 rounded-lg bg-black/40 px-3 py-1.5 outline-none ring-amber-500 focus:ring-2"
            />
            <input
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder={t("メモ（任意）")}
              className="w-40 rounded-lg bg-black/40 px-3 py-1.5 outline-none ring-amber-500 focus:ring-2"
            />
            <button className="rounded-full bg-amber-600 px-4 py-1.5 font-semibold text-white hover:bg-amber-500" onClick={addScore}>
              {t("記録する")}</button>
            {best !== null && <span className="font-semibold text-amber-300">{t("ベスト: {score}", { "score": best })}</span>}
            <span className="mx-1 h-5 w-px bg-white/15" />
            <input
              type="number"
              min={0}
              value={goalInput}
              onChange={(e) => setGoalInput(e.target.value)}
              placeholder={t("目標スコア")}
              className="w-28 rounded-lg bg-black/40 px-3 py-1.5 outline-none ring-amber-500 focus:ring-2"
            />
            <button className="rounded-full bg-white/10 px-3 py-1.5 hover:bg-white/20" onClick={saveGoal}>
              {t("目標を設定")}</button>
            {goal > 0 && (
              <span className={goalReached ? "font-semibold text-emerald-300" : "text-amber-100/70"}>
                {goalReached ? <I18nText jp={"目標 {goal} 達成！"} params={{ "goal": goal }} /> : t("目標: {goal}", { "goal": goal })}
              </span>
            )}
          </div>
          {scores.length > 0 ? (
            <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto">
              {scores.map((s) => (
                <li key={s.ts} className="flex items-center gap-2 rounded-lg bg-black/30 px-3 py-1.5">
                  <b className="font-mono">{s.score}</b>
                  <span className="truncate text-amber-100/70">{s.note}</span>
                  <span className="ml-auto shrink-0 text-[10px] text-amber-100/50">
                    {new Date(s.ts).toLocaleDateString()} {new Date(s.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                  <button className="shrink-0 rounded-full bg-red-900/70 px-2 py-0.5 text-[10px] hover:bg-red-800" onClick={() => deleteScore(s.ts)}>
                    {t("削除")}</button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-amber-100/60">{t("ゲームで出たスコアをここに記録できます（ゲーム本体とは連動しません）")}</p>
          )}
        </div>
      )}

      {panel === "memo" && (
        <div className="mx-3 mb-2 rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
          <textarea
            value={memo}
            onChange={(e) => {
              setMemo(e.target.value);
              try { localStorage.setItem(MEMO_KEY, e.target.value); } catch { /* ignore */ }
            }}
            rows={4}
            placeholder={t("コツや気づきをメモ（自動で保存されます）")}
            className="w-full resize-none rounded-xl bg-black/40 px-3 py-2 text-xs text-amber-50 outline-none ring-amber-500 focus:ring-2"
          />
        </div>
      )}

      {panel === "help" && (
        <div className="mx-3 mb-2 space-y-1 rounded-2xl bg-white/5 p-3 text-xs leading-relaxed text-amber-100/85 ring-1 ring-white/10">
          <p>{t("・ゲーム画面をタップ／クリック、またはキーボードで操作します（詳しい操作はゲーム内の表示に従ってください）。")}</p>
          <p>{t("・画面が真っ白なまま止まったら「⟳ 再読み込み」を押してください。自動リトライをONにすると、止まったときに自動で読み込み直します。")}</p>
          <p>{<I18nText jp={"・「[[icon:maximize]] 全画面」でゲームだけを大きく表示できます。戻すときはもう一度押すか Esc キーを使います。"} />}</p>
          <p>{t("・スコア記録と攻略メモはこの端末に保存され、次回も残ります。")}</p>
          {phone && <p>{t("・スマホでは横向きにすると遊びやすくなります。")}</p>}
        </div>
      )}

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div
          className="h-full w-full"
          style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
        >
          <iframe
            key={frameKey}
            ref={(el) => {
              if (!el) return;
              // COEP: credentialless (the shell's policy) blocks a
              // cross-origin frame that sends no CORP header unless
              // the iframe opts into credentialless mode. The
              // attribute must be set BEFORE the navigation starts,
              // so src is assigned here — after the attribute —
              // never as a JSX prop (same pattern as the TikTok
              // URL player).
              el.setAttribute("credentialless", "");
              // React's onLoad prop did not fire for this frame in
              // production (the loading label lingered over the
              // running game), so the load signal is wired natively.
              el.onload = onFrameLoad;
              if (el.getAttribute("src") !== GAME_URL) el.src = GAME_URL;
            }}
            title={t("大鍋チャーハン")}
            className="h-full w-full border-0"
            allow="autoplay; fullscreen; gamepad"
            allowFullScreen
          />
        </div>
        {!loaded && !stalled && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-amber-100/70">
            {retryCount > 0 ? <I18nText jp={"再読み込み中…（{count} 回目）"} params={{ "count": retryCount }} /> : <I18nText jp={"チャーハンを読み込み中…"} />}</div>
        )}
        {stalled && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#17110d]/95 px-6 text-center">
            <p className="text-sm leading-relaxed text-amber-100/90">
              {t("ゲームを読み込めませんでした。通信環境によっては、 ゲームの配信元へ直接つながらない場合があります。")}</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={reload}
                className="rounded-full bg-white/10 px-4 py-2 text-xs text-amber-50 hover:bg-white/20"
              >
                {t("⟳ 再読み込み")}</button>
              <a
                href={GAME_URL}
                target="_blank"
                rel="noreferrer"
                className="rounded-full bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-500"
              >
                {<I18nText jp={"公式ページで開く"} />}</a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
