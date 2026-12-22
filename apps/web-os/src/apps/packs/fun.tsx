import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { BTN, BTN2, CARD as KIT_CARD, H, IN, ROOT, beep, useLocal, AppHeader, Tabs, Switch, SEL } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";

import { t as tr } from "../../lib/i18n";
import "../i18n/pack-fun";
import { I18nText } from "../../components/I18nText";
const TA = "min-h-28 w-full rounded-xl bg-white dark:bg-slate-900 p-2 text-sm text-slate-800 dark:text-slate-100 outline-none ring-1 ring-slate-300 dark:ring-slate-700 focus:ring-sky-500";
const PANEL = KIT_CARD;
const CHIP = "rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 ring-1 ring-slate-300 dark:ring-slate-700";
const LBL2 = "flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400";

async function copyText(s: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(s); return true; } catch { return false; }
}
function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function todayStr(): string { return new Date().toLocaleDateString("ja-JP"); }

/* ---------------- おみくじ ---------------- */
const FORTUNES: [string, string][] = [
  [tr("大吉"), tr("最高の運勢！新しいことを始めるのにぴったり。")],
  [tr("中吉"), tr("良い流れが来ています。積極的に動こう。")],
  [tr("小吉"), tr("小さな幸せが見つかる日。周りに感謝を。")],
  [tr("吉"), tr("穏やかで安定した運勢。コツコツが吉。")],
  [tr("末吉"), tr("後半に運気が上がります。焦らず待とう。")],
  [tr("凶"), tr("今日は慎重に。無理は禁物、休息も大事。")],
  [tr("大凶"), tr("注意深く過ごそう。でも明日はきっと上向き。")],
];
const LUCKY_ITEMS = [tr("ハンカチ"), tr("青いペン"), tr("鍵"), tr("コイン"), tr("本"), tr("腕時計"), tr("マグカップ"), tr("イヤホン"), tr("ポーチ"), tr("手帳")];
const LUCKY_COLORS = [tr("赤"), tr("青"), tr("緑"), tr("金色"), tr("白"), tr("紫"), tr("オレンジ"), tr("水色")];
const OMI_CATS = [
  { id: "general", label: tr("総合運") },
  { id: "love", label: tr("恋愛運") },
  { id: "work", label: tr("仕事運") },
  { id: "money", label: tr("金運") },
] as const;
const CAT_ADVICE: Record<string, string[]> = {
  general: [tr("全体的に追い風。決断は午前中がおすすめ。"), tr("人との約束を大切にすると運気アップ。"), tr("整理整頓が幸運の鍵。")],
  love: [tr("笑顔での挨拶が距離を縮めます。"), tr("素直な一言が相手の心に届く日。"), tr("焦らず、相手のペースを尊重しよう。")],
  work: [tr("早めの着手が評価につながります。"), tr("確認を怠らなければミスは防げる日。"), tr("同僚への一言の感謝が効きます。")],
  money: [tr("小さな節約が後で効いてきます。"), tr("衝動買いは一晩寝かせてから。"), tr("財布の中を整理すると金運アップ。")],
};
interface OmiResult { fortune: string; msg: string; num: number; item: string; color: string; luckyNum: number; cat: string; advice: string }
function rollFortune(): number {
  const weights = [8, 14, 16, 24, 18, 13, 7];
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  let i = 0;
  while (r > weights[i]) { r -= weights[i]; i++; }
  return i;
}
function makeResult(cat: string): OmiResult {
  const i = rollFortune();
  const advs = CAT_ADVICE[cat] ?? CAT_ADVICE.general;
  return {
    fortune: FORTUNES[i][0], msg: FORTUNES[i][1],
    num: Math.floor(Math.random() * 100) + 1,
    item: LUCKY_ITEMS[Math.floor(Math.random() * LUCKY_ITEMS.length)],
    color: LUCKY_COLORS[Math.floor(Math.random() * LUCKY_COLORS.length)],
    luckyNum: Math.floor(Math.random() * 9) + 1,
    cat, advice: advs[Math.floor(Math.random() * advs.length)],
  };
}
export function OmikujiApp() {
  const [result, setResult] = useLocal<OmiResult | null>("webos.omikuji.last.v1", null);
  const [count, setCount] = useLocal("webos.omikuji.count", 0);
  const [history, setHistory] = useLocal<{ fortune: string; at: string }[]>("webos.omikuji.history.v1", []);
  const [stats, setStats] = useLocal<Record<string, number>>("webos.omikuji.stats.v1", {});
  const [daily, setDaily] = useLocal<{ date: string; r: OmiResult } | null>("webos.omikuji.daily.v1", null);
  const [charm, setCharm] = useLocal<OmiResult | null>("webos.omikuji.charm.v1", null);
  const [settings, setSettings] = useLocal("webos.omikuji.settings.v1", { cat: "general", sound: true });
  const [filter, setFilter] = useState("");
  const [msg, setMsg] = useState("");
  const [shaking, setShaking] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const flash = (s: string) => { setMsg(s); window.setTimeout(() => setMsg(""), 2500); };
  const draw = () => {
    setShaking(true);
    if (settings.sound) beep(660, 0.08, "sine", 0.1);
    timer.current = window.setTimeout(() => {
      const r = makeResult(settings.cat);
      setResult(r);
      setCount((c) => c + 1);
      setHistory((p) => [{ fortune: r.fortune, at: todayStr() }, ...p].slice(0, 30));
      setStats((p) => ({ ...p, [r.fortune]: (p[r.fortune] ?? 0) + 1 }));
      if (settings.sound) beep(r.fortune === FORTUNES[0][0] ? 1320 : 880, 0.15, "sine", 0.12);
      setShaking(false);
    }, 600);
  };
  const drawDaily = () => {
    if (daily && daily.date === todayStr()) { flash(tr("今日の運勢はもう引いています")); return; }
    const r = makeResult("general");
    setDaily({ date: todayStr(), r });
  };
  const resultText = (r: OmiResult) => `${tr("おみくじ")} ${tr("第{num}番", { num: r.num })}：${r.fortune}\n${r.msg}\n${tr("ラッキーアイテム")}：${r.item}／${tr("ラッキーカラー")}：${r.color}／${tr("ラッキーナンバー")}：${r.luckyNum}`;
  const shownHistory = filter ? history.filter((h) => h.fortune === filter) : history;
  return (
    <div className={ROOT}>
      <AppHeader title={tr("おみくじ")} />
      <div className="flex flex-wrap gap-1.5">
        <span className={CHIP}>{tr("通算 {count} 回", { count })}</span>
        <span className={CHIP}>{tr("大吉はこれまで")}{stats[FORTUNES[0][0]] ?? 0} {tr("回")}</span>
        <span className={CHIP}>{tr("今日の運勢")}：{daily && daily.date === todayStr() ? daily.r.fortune : tr("未占い")}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-full ring-1 ring-slate-600">
          {OMI_CATS.map((c) => (
            <button key={c.id} onClick={() => setSettings((p) => ({ ...p, cat: c.id }))}
              className={`px-3 py-1.5 text-xs ${settings.cat === c.id ? "bg-amber-500 font-bold text-slate-900" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}>{c.label}</button>
          ))}
        </div>
        <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          <Switch checked={settings.sound} onChange={(v) => setSettings((p) => ({ ...p, sound: v }))} label={tr("効果音")} />{tr("効果音")}
        </label>
      </div>
      <div className="flex flex-col items-center gap-4 py-2">
        <div className={`text-8xl ${shaking ? "animate-bounce" : ""}`}>🎍</div>
        {result && !shaking && (
          <div className="w-full max-w-sm rounded-2xl bg-slate-100 dark:bg-slate-800 px-6 py-5 text-center ring-2 ring-amber-400">
            <div className="text-xs tracking-widest text-slate-500 dark:text-slate-400">{tr("第{num}番", { num: result.num })}</div>
            <div className="mt-1 text-4xl font-bold text-amber-300">{result.fortune}</div>
            <div className="mt-2 text-sm text-slate-600 dark:text-slate-300">{result.msg}</div>
            <div className="mt-2 rounded-xl bg-slate-100 dark:bg-slate-900/60 px-3 py-2 text-left text-xs leading-6 text-slate-600 dark:text-slate-300">
              <div><LucideGlyph name="target" size={13} /> {(OMI_CATS.find((c) => c.id === result.cat)?.label ?? tr("総合運"))}：{result.advice}</div>
              <div>🍀 {tr("ラッキーアイテム")}：{result.item}</div>
              <div><LucideGlyph name="palette" size={13} /> {tr("ラッキーカラー")}：{result.color}／<LucideGlyph name="hash" size={13} /> {tr("ラッキーナンバー")}：{result.luckyNum}</div>
            </div>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button className={BTN2} onClick={async () => flash(await copyText(resultText(result)) ? tr("結果をコピーしました") : tr("コピーに失敗しました"))}>{tr("結果をコピー")}</button>
              <button className={BTN2} onClick={() => { setCharm(result); flash(tr("お守りとして保存しました")); }}>{tr("お守りにする")}</button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap justify-center gap-2">
          <button className={BTN} onClick={draw} disabled={shaking}>{shaking ? tr("振っています…") : tr("おみくじを引く")}</button>
          <button className={BTN2} onClick={drawDaily}>{tr("今日の運勢を占う")}</button>
        </div>
        {msg && <div className="text-xs text-emerald-300">{msg}</div>}
      </div>
      {daily && daily.date === todayStr() && (
        <div className={PANEL}>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-bold text-sky-300"><LucideGlyph name="calendar-days" size={13} /> {tr("今日の運勢")}</span>
            <button className={BTN2} onClick={async () => flash(await copyText(resultText(daily.r)) ? tr("結果をコピーしました") : tr("コピーに失敗しました"))}>{tr("結果をコピー")}</button>
          </div>
          <div className="text-sm"><b className="text-amber-300">{daily.r.fortune}</b>　{daily.r.msg}</div>
        </div>
      )}
      {charm && (
        <div className={PANEL}>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-bold text-sky-300">🧧 {tr("あなたのお守り")}</span>
            <button className="text-xs text-rose-400" onClick={() => setCharm(null)}>{tr("外す")}</button>
          </div>
          <div className="text-sm"><b className="text-amber-300">{charm.fortune}</b>　{charm.msg}（{tr("ラッキーアイテム")}：{charm.item}）</div>
        </div>
      )}
      <div className={PANEL}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300"><LucideGlyph name="chart-bar" size={13} /> {tr("運勢の統計")}</span>
          <select className={SEL} value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">{tr("履歴：すべて")}</option>
            {FORTUNES.map(([f]) => <option key={f} value={f}>{f}</option>)}
          </select>
          {history.length > 0 && <button className={BTN2} onClick={() => setHistory([])}>{tr("履歴を消す")}</button>}
        </div>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {FORTUNES.map(([f]) => <span key={f} className={CHIP}>{f}：{stats[f] ?? 0}{tr("回")}</span>)}
        </div>
        {shownHistory.length === 0 ? <p className="text-xs text-slate-500">{tr("履歴はまだありません")}</p> : (
          <div className="flex flex-col gap-0.5">
            {shownHistory.map((h, i) => (
              <div key={i} className="flex justify-between rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 text-xs"><span className="font-bold text-amber-300">{h.fortune}</span><span className="text-slate-500 dark:text-slate-400">{h.at}</span></div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- ビンゴ ---------------- */
function bingoCard(): (number | null)[][] {
  const cols: number[][] = [];
  for (let c = 0; c < 5; c++) {
    const nums = Array.from({ length: 15 }, (_, i) => c * 15 + i + 1).sort(() => Math.random() - 0.5).slice(0, 5);
    cols.push(nums);
  }
  const card: (number | null)[][] = Array.from({ length: 5 }, (_, r) => Array.from({ length: 5 }, (_, c) => cols[c][r]));
  card[2][2] = null;
  return card;
}
const BINGO_LETTERS = ["B", "I", "N", "G", "O"];
export function BingoApp() {
  const [saved, setSaved] = useLocal<{ card: (number | null)[][]; called: number[]; marked: boolean[][] } | null>("webos.bingo.v1", null);
  const [card, setCardState] = useState<(number | null)[][]>(() => saved?.card ?? bingoCard());
  const [called, setCalledState] = useState<number[]>(() => saved?.called ?? []);
  const [marked, setMarkedState] = useState<boolean[][]>(() => saved?.marked ?? Array.from({ length: 5 }, () => Array(5).fill(false)));
  const [settings, setSettings] = useLocal("webos.bingo.settings.v1", { autoMark: false, voice: false, sound: true, intervalSec: 3, showRest: false });
  const [best, setBest] = useLocal<number | null>("webos.bingo.best.v1", null);
  const [wins, setWins] = useLocal<{ draws: number; at: string }[]>("webos.bingo.wins.v1", []);
  const [auto, setAuto] = useState(false);
  const [wasBingo, setWasBingo] = useState(false);
  const [copyMsg, setCopyMsg] = useState("");
  const flashCopy = (s: string) => { setCopyMsg(s); window.setTimeout(() => setCopyMsg(""), 2500); };
  const copyCalled = async () => {
    if (called.length === 0) { flashCopy(tr("まだ番号が出ていません")); return; }
    const list = called.map((n) => `${BINGO_LETTERS[Math.floor((n - 1) / 15)]}-${n}`).join(", ");
    const text = `${tr("ビンゴ")}（${called.length}/75）: ${list}`;
    flashCopy(await copyText(text) ? tr("出た番号をコピーしました") : tr("コピーに失敗しました"));
  };
  const setCard = (c: (number | null)[][]) => { setCardState(c); setSaved({ card: c, called, marked }); };
  const setCalled = (u: number[] | ((p: number[]) => number[])) => { const v = typeof u === "function" ? (u as (p: number[]) => number[])(called) : u; setCalledState(v); setSaved({ card, called: v, marked }); };
  const setMarked = (u: boolean[][] | ((p: boolean[][]) => boolean[][])) => { const v = typeof u === "function" ? (u as (p: boolean[][]) => boolean[][])(marked) : u; setMarkedState(v); setSaved({ card, called, marked: v }); };
  const draw = () => {
    const rest = Array.from({ length: 75 }, (_, i) => i + 1).filter((n) => !called.includes(n));
    if (!rest.length) return;
    const n = rest[Math.floor(Math.random() * rest.length)];
    const next = [...called, n];
    setCalled(next);
    if (settings.sound) beep(740, 0.09, "sine", 0.1);
    if (settings.voice) {
      try {
        const u = new SpeechSynthesisUtterance(`${BINGO_LETTERS[Math.floor((n - 1) / 15)]} ${n}`);
        u.lang = "ja-JP";
        speechSynthesis.speak(u);
      } catch { /* noop */ }
    }
    if (settings.autoMark) {
      setMarked((p) => p.map((row, r) => row.map((v, c) => v || card[r][c] === n)));
    }
  };
  useEffect(() => {
    if (!auto) return;
    const id = window.setInterval(() => draw(), Math.max(1, settings.intervalSec) * 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, called, settings.intervalSec, settings.autoMark, settings.voice, settings.sound, card]);
  const undo = () => { setAuto(false); setCalled((p) => p.slice(0, -1)); };
  const autoMarkNow = () => setMarked((p) => p.map((row, r) => row.map((v, c) => v || (card[r][c] !== null && called.includes(card[r][c] as number)))));
  const isMarked = (r: number, c: number) => (r === 2 && c === 2) || marked[r][c];
  const lines: [number, number][][] = [
    ...[0, 1, 2, 3, 4].map((i) => [0, 1, 2, 3, 4].map((j) => [i, j] as [number, number])),
    ...[0, 1, 2, 3, 4].map((j) => [0, 1, 2, 3, 4].map((i) => [i, j] as [number, number])),
    [0, 1, 2, 3, 4].map((i) => [i, i] as [number, number]),
    [0, 1, 2, 3, 4].map((i) => [i, 4 - i] as [number, number]),
  ];
  const doneLines = lines.filter((ln) => ln.every(([r, c]) => isMarked(r, c)));
  const bingo = doneLines.length > 0;
  const reachLines = !bingo ? lines.filter((ln) => ln.filter(([r, c]) => !isMarked(r, c)).length === 1) : [];
  const reachCells = new Set(reachLines.flatMap((ln) => ln.filter(([r, c]) => !isMarked(r, c)).map(([r, c]) => `${r}-${c}`)));
  const reachNums = [...new Set(reachLines.flatMap((ln) => ln.filter(([r, c]) => !isMarked(r, c)).map(([r, c]) => card[r][c]).filter((n): n is number => n !== null)))].sort((a, b) => a - b);
  useEffect(() => {
    if (bingo && !wasBingo) {
      setWasBingo(true);
      if (settings.sound) { beep(880, 0.15); beep(1108, 0.15, "sine", 0.15, 0.16); beep(1318, 0.25, "sine", 0.15, 0.32); }
      setWins((p) => [{ draws: called.length, at: new Date().toLocaleString("ja-JP") }, ...p].slice(0, 10));
      setBest((b) => (b === null || called.length < b ? called.length : b));
    }
    if (!bingo) setWasBingo(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bingo]);
  const restNums = Array.from({ length: 75 }, (_, i) => i + 1).filter((n) => !called.includes(n));
  return (
    <div className={ROOT}>
      <AppHeader title={tr("ビンゴ")} />
      <div className="flex flex-wrap gap-1.5">
        <span className={CHIP}>{tr("出た番号：")}{called.length}/75</span>
        {called.length > 0 && <span className={CHIP}>{tr("最新")}：<b className="text-amber-300">{BINGO_LETTERS[Math.floor((called[called.length - 1] - 1) / 15)]}-{called[called.length - 1]}</b></span>}
        <span className={CHIP}>{tr("完成ライン")}：{doneLines.length}</span>
        {best !== null && <span className={CHIP}>🏅 {tr("最速ビンゴ")}：{best}{tr("回目")}</span>}
      </div>
      {bingo && <div className="rounded-2xl bg-emerald-600/20 px-4 py-2 text-center text-xl font-bold text-emerald-600 dark:text-emerald-300 ring-1 ring-emerald-500"><LucideGlyph name="party-popper" size={20} /> BINGO!</div>}
      {reachLines.length > 0 && <div className="text-sm font-bold text-amber-300">{<I18nText jp={"リーチ"} />}{reachLines.length} {tr("ライン！")}{reachNums.length > 0 && <span className="ml-2 text-xs font-normal text-amber-200">{tr("あとこの番号が出ればビンゴ")}：{reachNums.map((n) => `${BINGO_LETTERS[Math.floor((n - 1) / 15)]}-${n}`).join(", ")}</span>}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN} onClick={draw} disabled={called.length >= 75}>{called.length >= 75 ? tr("全部出ました") : tr("番号を引く")}</button>
        <button className={auto ? "rounded bg-rose-600 px-3 py-1.5 text-sm font-medium text-white" : BTN2} onClick={() => setAuto((a) => !a)} disabled={called.length >= 75}>{auto ? tr("自動抽選を止める") : tr("自動抽選")}</button>
        <button className={BTN2} onClick={undo} disabled={called.length === 0}>{tr("1つ戻す")}</button>
        <button className={BTN2} onClick={autoMarkNow}>{tr("自動マーク")}</button>
        <button className={BTN2} onClick={copyCalled} disabled={called.length === 0}>{tr("出た番号をコピー")}</button>
        {copyMsg && <span className="text-xs text-emerald-300">{copyMsg}</span>}
        <button className={BTN2} onClick={() => { setAuto(false); setWasBingo(false); setCard(bingoCard()); setCalled([]); setMarked(Array.from({ length: 5 }, () => Array(5).fill(false))); }}>{tr("新しいカード")}</button>
      </div>
      <div className={PANEL}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-slate-300">
          <label className="flex items-center gap-1"><Switch checked={settings.autoMark} onChange={(v) => setSettings((p) => ({ ...p, autoMark: v }))} label={tr("引いたら自動でマーク")} />{tr("引いたら自動でマーク")}</label>
          <label className="flex items-center gap-1"><Switch checked={settings.voice} onChange={(v) => setSettings((p) => ({ ...p, voice: v }))} label={tr("番号を読み上げる")} />{tr("番号を読み上げる")}</label>
          <label className="flex items-center gap-1"><Switch checked={settings.sound} onChange={(v) => setSettings((p) => ({ ...p, sound: v }))} label={tr("効果音")} />{tr("効果音")}</label>
          <label className="flex items-center gap-1"><Switch checked={settings.showRest} onChange={(v) => setSettings((p) => ({ ...p, showRest: v }))} label={tr("まだ出ていない番号を表示")} />{tr("まだ出ていない番号を表示")}</label>
          <label className="flex items-center gap-1">{tr("自動抽選の間隔")}
            <select className={SEL} value={settings.intervalSec} onChange={(e) => setSettings((p) => ({ ...p, intervalSec: parseInt(e.target.value) || 3 }))}>
              {[1, 2, 3, 5, 10].map((s) => <option key={s} value={s}>{s}{tr("秒")}</option>)}
            </select>
          </label>
        </div>
      </div>
      <div className="mx-auto grid w-fit grid-cols-5 gap-1">
        {BINGO_LETTERS.map((l) => <div key={l} className="pb-0.5 text-center font-mono text-sm font-bold text-sky-300">{l}</div>)}
        {card.map((row, r) => row.map((n, c) => (
          <button key={`${r}-${c}`} disabled={n === null}
            onClick={() => setMarked((p) => p.map((pr, pr2) => pr2 === r ? pr.map((v, pc) => pc === c ? !v : v) : pr))}
            className={`flex h-12 w-12 items-center justify-center rounded-lg font-mono font-bold ${r === 2 && c === 2 ? "bg-amber-500 text-slate-900" : marked[r][c] ? "bg-sky-600" : reachCells.has(`${r}-${c}`) ? "bg-slate-700 ring-2 ring-rose-400" : called.includes(n ?? -1) ? "bg-slate-600 ring-2 ring-amber-300" : "bg-slate-100 dark:bg-slate-800"}`}>
            {n === null ? "★" : n}
          </button>
        )))}
      </div>
      <p className="text-center text-xs text-slate-500">{tr("出た番号は光ります。タップでマークしてください。")}{tr("ピンクの輪はリーチのマスです。")}</p>
      <div className={PANEL}>
        <div className="mb-1 text-xs font-bold text-slate-600 dark:text-slate-300"><LucideGlyph name="folder-open" size={13} /> {tr("出た番号（列ごと）")}</div>
        <div className="flex flex-col gap-0.5 text-xs text-slate-500 dark:text-slate-400">
          {BINGO_LETTERS.map((l, ci) => (
            <div key={l}><b className="mr-1 text-sky-300">{l}</b>{called.filter((n) => Math.floor((n - 1) / 15) === ci).sort((a, b) => a - b).join(", ") || "—"}</div>
          ))}
        </div>
        {settings.showRest && <div className="mt-2 text-xs text-slate-500">{tr("残り")} {restNums.length}{tr("個")}：{restNums.join(", ")}</div>}
      </div>
      {wins.length > 0 && (
        <div className={PANEL}>
          <div className="mb-1 text-xs font-bold text-slate-600 dark:text-slate-300"><LucideGlyph name="trophy" size={14} /> {tr("ビンゴ履歴")}</div>
          <div className="flex flex-col gap-0.5 text-xs text-slate-500 dark:text-slate-400">
            {wins.map((w, i) => <div key={i} className="flex justify-between"><span>{w.draws}{tr("回目でビンゴ")}</span><span>{w.at}</span></div>)}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- チーム分け ---------------- */
interface TeamResult { names: string[]; teams: string[][]; teamNames: string[]; at: string }
export function TeamSplitApp() {
  const [names, setNames] = useLocal("webos.teamsplit.names", tr("太郎\n花子\n次郎\n三郎\n雪子\n梅子\n竹子\n松子"));
  const [teamCount, setTeamCount] = useLocal("webos.teamsplit.count.v1", "2");
  const [mode, setMode] = useLocal<"count" | "size">("webos.teamsplit.mode.v1", "count");
  const [size, setSize] = useLocal("webos.teamsplit.size.v1", "4");
  const [balanced, setBalanced] = useLocal("webos.teamsplit.balanced.v1", false);
  const [leader, setLeader] = useLocal("webos.teamsplit.leader.v1", false);
  const [teamNames, setTeamNames] = useLocal<string[]>("webos.teamsplit.teamnames.v1", []);
  const [history, setHistory] = useLocal<TeamResult[]>("webos.teamsplit.history.v1", []);
  const [presets, setPresets] = useLocal<{ name: string; text: string }[]>("webos.teamsplit.presets.v1", []);
  const [teams, setTeams] = useState<string[][]>([]);
  const [msg, setMsg] = useState("");
  const [copyMsg, setCopyMsg] = useState("");
  const [presetName, setPresetName] = useState("");
  const [moveSel, setMoveSel] = useState<{ from: number; member: string; to: string }>({ from: 0, member: "", to: "1" });
  const parsed = names.split(/[\n,、]/).map((s) => s.trim()).filter(Boolean);
  const dupCount = parsed.length - new Set(parsed).size;
  const flash = (s: string) => { setCopyMsg(s); window.setTimeout(() => setCopyMsg(""), 2500); };
  const nameOf = (i: number) => teamNames[i]?.trim() || `${tr("チーム")}${i + 1}`;
  const resultText = (ts: string[][]) => ts.map((t, i) => `${nameOf(i)}（${t.length}${tr("人")}）: ${t.join("、")}`).join("\n");
  const copyTeams = async () => flash(await copyText(resultText(teams)) ? tr("結果をコピーしました") : tr("コピーに失敗しました"));
  const split = () => {
    const raw = names.split(/[\n,、]/).map((s) => s.trim()).filter(Boolean);
    if (raw.length === 0) { setMsg(tr("名前を1人以上入力してください")); setTeams([]); return; }
    setMsg("");
    let entries: { name: string; power: number }[];
    if (balanced) {
      entries = raw.map((s) => {
        const m = s.match(/^(.*?)[\s:：]*(-?\d+(?:\.\d+)?)$/);
        return m && m[1] ? { name: m[1].trim(), power: parseFloat(m[2]) } : { name: s, power: 0 };
      }).sort((a, b) => b.power - a.power);
    } else {
      entries = raw.map((s) => ({ name: s, power: 0 })).sort(() => Math.random() - 0.5);
    }
    const n = mode === "size"
      ? Math.max(1, Math.ceil(raw.length / Math.max(1, parseInt(size) || 4)))
      : Math.max(1, Math.min(raw.length, parseInt(teamCount) || 2));
    const out: string[][] = Array.from({ length: n }, () => []);
    if (balanced) {
      // snake draft: strongest players spread evenly
      entries.forEach((e, i) => {
        const round = Math.floor(i / n);
        const idx = round % 2 === 0 ? i % n : n - 1 - (i % n);
        out[idx].push(e.name);
      });
    } else {
      entries.forEach((e, i) => out[i % n].push(e.name));
    }
    setTeams(out);
    setHistory((p) => [{ names: raw, teams: out, teamNames: [...teamNames], at: new Date().toLocaleString("ja-JP") }, ...p].slice(0, 10));
  };
  const moveMember = () => {
    const to = parseInt(moveSel.to) - 1;
    if (!moveSel.member || to < 0 || to >= teams.length || to === moveSel.from) return;
    setTeams((p) => p.map((t, i) => i === moveSel.from ? t.filter((m) => m !== moveSel.member) : i === to ? [...t, moveSel.member] : t));
    setMoveSel((s) => ({ ...s, member: "" }));
  };
  const restore = (h: TeamResult) => { setTeams(h.teams); setTeamNames(h.teamNames); setNames(h.names.join("\n")); };
  return (
    <div className={ROOT}>
      <AppHeader title={tr("チーム分け")} />
      <div className="flex flex-wrap gap-1.5">
        <span className={CHIP}>{tr("参加者")}：{parsed.length}{tr("人")}</span>
        {dupCount > 0 && <span className="rounded-full bg-rose-600/20 px-2.5 py-1 text-xs text-rose-300 ring-1 ring-rose-500"><LucideGlyph name="triangle-alert" size={13} /> {tr("重複が {count} 件あります", { count: dupCount })}</span>}
        {dupCount > 0 && <button className={BTN2} onClick={() => setNames([...new Set(parsed)].join("\n"))}>{tr("重複を削除")}</button>}
        {teams.length > 0 && <span className={CHIP}>{teams.length} {tr("チームに分けました")}</span>}
      </div>
      <textarea className={TA} value={names} onChange={(e) => setNames(e.target.value)} placeholder={tr("1行に1人ずつ名前を入力")} />
      <p className="text-xs text-slate-500">{tr("カンマ区切りでも入力できます。実力均等分けでは「名前:数値」の数値が大きい順に均等に振り分けます。")}</p>
      <div className={PANEL}>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex overflow-hidden rounded-full ring-1 ring-slate-600">
            <button onClick={() => setMode("count")} className={`px-3 py-1.5 text-xs ${mode === "count" ? "bg-sky-600 font-bold text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}>{tr("チーム数で指定")}</button>
            <button onClick={() => setMode("size")} className={`px-3 py-1.5 text-xs ${mode === "size" ? "bg-sky-600 font-bold text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}>{tr("1チームの人数で指定")}</button>
          </div>
          {mode === "count"
            ? <label className={LBL2}>{tr("チーム数")}<input className={IN} type="number" min={1} value={teamCount} onChange={(e) => setTeamCount(e.target.value)} /></label>
            : <label className={LBL2}>{tr("1チームの人数")}<input className={IN} type="number" min={1} value={size} onChange={(e) => setSize(e.target.value)} /></label>}
          <label className="flex items-center gap-1 pb-1 text-xs text-slate-600 dark:text-slate-300"><Switch checked={balanced} onChange={(v) => setBalanced(v)} label={tr("実力均等分け")} />{tr("実力均等分け")}</label>
          <label className="flex items-center gap-1 pb-1 text-xs text-slate-600 dark:text-slate-300"><Switch checked={leader} onChange={(v) => setLeader(v)} label={tr("リーダーを表示")} />{tr("リーダーを表示")}</label>
          <button className={BTN} onClick={split}>{<I18nText jp={"ランダムに分ける"} />}</button>
          {teams.length > 0 && <button className={BTN2} onClick={split}>{tr("もう一度シャッフル")}</button>}
        </div>
      </div>
      <div className={PANEL}>
        <div className="mb-1 text-xs font-bold text-slate-600 dark:text-slate-300"><LucideGlyph name="save" size={13} /> {tr("名前リストの保存")}</div>
        <div className="flex flex-wrap gap-2">
          <input className={IN} value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder={tr("保存名（例：クラス全員）")} />
          <button className={BTN2} onClick={() => { if (presetName.trim()) { setPresets((p) => [...p.filter((x) => x.name !== presetName.trim()), { name: presetName.trim(), text: names }]); setPresetName(""); flash(tr("保存しました")); } }}>{tr("このリストを保存")}</button>
        </div>
        {presets.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <span key={p.name} className="flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-900 px-2 py-1 text-xs ring-1 ring-slate-600">
                <button onClick={() => setNames(p.text)}>{p.name}</button>
                <button className="text-rose-400" aria-label={tr("削除")} onClick={() => setPresets((q) => q.filter((x) => x.name !== p.name))}><LucideGlyph name="x" size={13} /></button>
              </span>
            ))}
          </div>
        )}
      </div>
      {msg && <div className="text-sm text-rose-300">{msg}</div>}
      {teams.length === 0 && !msg && <p className="text-sm text-slate-500 dark:text-slate-400">{tr("まだチーム分けしていません。「ランダムに分ける」を押してください。")}</p>}
      {teams.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button className={BTN2} onClick={copyTeams}>{tr("結果をコピー")}</button>
            <button className={BTN2} onClick={() => downloadText("teams.txt", resultText(teams))}>{tr("テキストで保存")}</button>
            {copyMsg && <span className="text-xs text-emerald-300">{copyMsg}</span>}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {teams.map((t, i) => (
              <div key={i} className="rounded-2xl bg-slate-800/70 p-3 ring-1 ring-slate-300 dark:ring-slate-700">
                <div className="mb-1 flex items-center gap-2">
                  <input className="w-32 rounded bg-slate-100 dark:bg-slate-900 px-2 py-1 text-sm font-bold text-sky-300 outline-none ring-1 ring-slate-300 dark:ring-slate-700" value={teamNames[i] ?? ""} placeholder={`${tr("チーム")}${i + 1}`} onChange={(e) => setTeamNames((p) => { const n = [...p]; n[i] = e.target.value; return n; })} />
                  <span className="text-xs text-slate-500 dark:text-slate-400">{t.length}{tr("人")}</span>
                </div>
                {t.map((n, j) => (
                  <div key={j} className="flex items-center gap-1 text-sm">
                    <span>{n}</span>
                    {leader && j === 0 && <span className="rounded-full bg-amber-500/20 px-1.5 text-[10px] font-bold text-amber-300 ring-1 ring-amber-500"><LucideGlyph name="crown" size={13} /> {tr("リーダー")}</span>}
                    <button className="ml-auto text-[10px] text-sky-300" onClick={() => setMoveSel({ from: i, member: n, to: String(i + 2 > teams.length ? 1 : i + 2) })}>{tr("移動")}…</button>
                  </div>
                ))}
              </div>
            ))}
          </div>
          {moveSel.member && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-800/70 p-3 ring-1 ring-sky-600">
              <span className="text-sm">{moveSel.member} {tr("の移動先")}</span>
              <select className={SEL} value={moveSel.to} onChange={(e) => setMoveSel((s) => ({ ...s, to: e.target.value }))}>
                {teams.map((_, i) => i !== moveSel.from && <option key={i} value={i + 1}>{nameOf(i)}</option>)}
              </select>
              <button className={BTN} onClick={moveMember}>{tr("移動する")}</button>
              <button className={BTN2} onClick={() => setMoveSel((s) => ({ ...s, member: "" }))}>{tr("やめる")}</button>
            </div>
          )}
        </>
      )}
      {history.length > 0 && (
        <div className={PANEL}>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300"><LucideGlyph name="clock" size={13} /> {tr("過去のチーム分け")}</span>
            {copyMsg && <span className="text-xs text-emerald-300">{copyMsg}</span>}
            <button className="text-xs text-rose-400" onClick={() => setHistory([])}>{tr("履歴を消す")}</button>
          </div>
          <div className="flex flex-col gap-1">
            {history.map((h, i) => (
              <div key={i} className="flex items-center justify-between gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 text-xs">
                <span className="text-slate-600 dark:text-slate-300">{h.at}（{h.teams.length}{tr("チーム")}・{h.names.length}{tr("人")}）</span>
                <span className="flex shrink-0 gap-1">
                  <button className={BTN2} onClick={async () => { const text = h.teams.map((t, ti) => `${h.teamNames[ti]?.trim() || `${tr("チーム")}${ti + 1}`}（${t.length}${tr("人")}）: ${t.join("、")}`).join("\n"); flash(await copyText(text) ? tr("結果をコピーしました") : tr("コピーに失敗しました")); }}>{tr("結果をコピー")}</button>
                  <button className={BTN2} onClick={() => restore(h)}>{tr("復元")}</button>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- スコアボード ---------------- */
interface Player { id: number; name: string; score: number; color?: string }
interface ScoreLog { id: number; text: string; at: string }
const PLAYER_COLORS = ["#38bdf8", "#f472b6", "#4ade80", "#facc15", "#a78bfa", "#fb923c", "#f87171", "#2dd4bf"];
export function ScoreboardApp() {
  const phone = usePhoneLayout();
  const [players, setPlayers] = useLocal<Player[]>("webos.scoreboard", [
    { id: 1, name: tr("プレイヤー1"), score: 0 }, { id: 2, name: tr("プレイヤー2"), score: 0 },
  ]);
  const [settings, setSettings] = useLocal("webos.scoreboard.settings.v1", { step: 5, target: 0, clampZero: false, sort: "score" as "score" | "name" | "added" });
  const [log, setLog] = useLocal<ScoreLog[]>("webos.scoreboard.log.v1", []);
  const [undoStack, setUndoStack] = useLocal<Player[][]>("webos.scoreboard.undo.v1", []);
  const [name, setName] = useState("");
  const [playerQ, setPlayerQ] = useState("");
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [msg, setMsg] = useState("");
  const flash = (s: string) => { setMsg(s); window.setTimeout(() => setMsg(""), 2500); };
  const change = (p: Player, delta: number) => {
    setUndoStack((s) => [...s.slice(-19), players]);
    let next = p.score + delta;
    if (settings.clampZero && next < 0) next = 0;
    setPlayers((prev) => prev.map((x) => x.id === p.id ? { ...x, score: next } : x));
    setLog((l) => [{ id: Date.now(), text: `${p.name}：${delta > 0 ? "+" : ""}${delta} → ${next}`, at: new Date().toLocaleTimeString("ja-JP") }, ...l].slice(0, 30));
  };
  const undo = () => {
    const prev = undoStack[undoStack.length - 1];
    if (!prev) return;
    setPlayers(prev);
    setUndoStack((s) => s.slice(0, -1));
    setLog((l) => l.slice(1));
  };
  const sorted = [...players].sort((a, b) => settings.sort === "score" ? b.score - a.score : settings.sort === "name" ? a.name.localeCompare(b.name) : a.id - b.id);
  const shownPlayers = playerQ ? sorted.filter((p) => p.name.includes(playerQ)) : sorted;
  const rankOf = (score: number) => players.filter((x) => x.score > score).length + 1;
  const top = players.length ? Math.max(...players.map((p) => p.score)) : 0;
  const winners = settings.target > 0 ? players.filter((p) => p.score >= settings.target) : [];
  const total = players.reduce((a, p) => a + p.score, 0);
  const resultText = () => [...players].sort((a, b) => b.score - a.score).map((p, i) => `${i + 1}. ${p.name}：${p.score}`).join("\n");
  const csvText = () => `${tr("順位")},${tr("名前")},${tr("スコア")}\n` + [...players].sort((a, b) => b.score - a.score).map((p, i) => `${i + 1},${p.name},${p.score}`).join("\n");
  return (
    <div className={ROOT}>
      <AppHeader title={tr("スコアボード")} />
      {winners.length > 0 && <div className="rounded-2xl bg-amber-500/20 px-4 py-2 text-center font-bold text-amber-300 ring-1 ring-amber-400"><LucideGlyph name="trophy" size={14} /> {winners.map((w) => w.name).join("、")} {tr("が目標スコアに到達！")}</div>}
      <div className="flex flex-wrap gap-1.5">
        <span className={CHIP}>{players.length}{tr("人")}</span>
        <span className={CHIP}>{tr("合計")}：{total}</span>
        <span className={CHIP}>{tr("平均")}：{players.length ? Math.round((total / players.length) * 10) / 10 : 0}</span>
        <span className={CHIP}>{tr("最高")}：{players.length ? top : 0}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <input className={IN} value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("プレイヤー名")} onKeyDown={(e) => { if (e.key === "Enter" && name.trim()) { setPlayers((p) => [...p, { id: Date.now(), name: name.trim(), score: 0, color: PLAYER_COLORS[p.length % PLAYER_COLORS.length] }]); setName(""); } }} />
        <button className={BTN} onClick={() => { if (name.trim()) { setPlayers((p) => [...p, { id: Date.now(), name: name.trim(), score: 0, color: PLAYER_COLORS[p.length % PLAYER_COLORS.length] }]); setName(""); } }}>{tr("追加")}</button>
        <button className={BTN2} onClick={undo} disabled={undoStack.length === 0}>{tr("元に戻す")}</button>
        <button className={BTN2} onClick={() => { setUndoStack((s) => [...s.slice(-19), players]); setPlayers((p) => p.map((x) => ({ ...x, score: 0 }))); }}>{tr("全リセット")}</button>
        <button className={BTN2} onClick={async () => flash(await copyText(resultText()) ? tr("結果をコピーしました") : tr("コピーに失敗しました"))}>{tr("結果をコピー")}</button>
        <button className={BTN2} onClick={() => downloadText("scoreboard.csv", csvText())}>CSV</button>
      </div>
      {msg && <div className="text-xs text-emerald-300">{msg}</div>}
      <div className={PANEL}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-slate-300">
          <label className="flex items-center gap-1">{tr("まとめて加減する値")}
            <input className={`${IN} w-16`} type="number" value={settings.step} onChange={(e) => setSettings((p) => ({ ...p, step: parseInt(e.target.value) || 0 }))} />
          </label>
          <label className="flex items-center gap-1">{tr("目標スコア（0で無効）")}
            <input className={`${IN} w-20`} type="number" value={settings.target} onChange={(e) => setSettings((p) => ({ ...p, target: parseInt(e.target.value) || 0 }))} />
          </label>
          <label className="flex items-center gap-1"><Switch checked={settings.clampZero} onChange={(v) => setSettings((p) => ({ ...p, clampZero: v }))} label={tr("マイナスにしない")} />{tr("マイナスにしない")}</label>
          <label className="flex items-center gap-1">{tr("並び順")}
            <select className={SEL} value={settings.sort} onChange={(e) => setSettings((p) => ({ ...p, sort: e.target.value as "score" | "name" | "added" }))}>
              <option value="score">{tr("スコア順")}</option>
              <option value="name">{tr("名前順")}</option>
              <option value="added">{tr("追加順")}</option>
            </select>
          </label>
        </div>
      </div>
      {players.length > 2 && (
        <div className="flex flex-wrap items-center gap-2">
          <input className={IN} value={playerQ} onChange={(e) => setPlayerQ(e.target.value)} placeholder={tr("プレイヤー名")} aria-label={tr("プレイヤー名")} />
          {playerQ && <span className={CHIP}>{shownPlayers.length}{tr("人")}</span>}
          {playerQ && <button className={BTN2} onClick={() => setPlayerQ("")}>{tr("クリア")}</button>}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        {sorted.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{tr("プレイヤーがいません。上の欄から追加してください。")}</p>}
        {players.length > 0 && shownPlayers.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{tr("見つかりませんでした")}</p>}
        {shownPlayers.map((p) => {
          const rank = rankOf(p.score);
          return (
            <div key={p.id} className={`flex items-center gap-2 rounded-2xl bg-slate-800/70 px-3 py-2 ring-1 ring-slate-300 dark:ring-slate-700 ${phone ? "flex-wrap" : ""}`}>
              <span className="w-7 text-center">{settings.sort === "score" && rank === 1 && players.length > 1 ? "👑" : `${rank}.`}</span>
              <span className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-white/30" style={{ background: p.color ?? PLAYER_COLORS[0] }} />
              {editId === p.id ? (
                <input className={`${IN} w-32`} value={editName} autoFocus onChange={(e) => setEditName(e.target.value)}
                  onBlur={() => { if (editName.trim()) setPlayers((prev) => prev.map((x) => x.id === p.id ? { ...x, name: editName.trim() } : x)); setEditId(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
              ) : (
                <button className={`flex-1 text-left ${phone ? "min-w-24" : ""}`} title={tr("タップで名前を変更")} onClick={() => { setEditId(p.id); setEditName(p.name); }}>{p.name}</button>
              )}
              <select className="rounded bg-slate-100 dark:bg-slate-900 px-1 py-1 text-xs ring-1 ring-slate-300 dark:ring-slate-700" value={p.color ?? PLAYER_COLORS[0]} aria-label={tr("色")}
                onChange={(e) => setPlayers((prev) => prev.map((x) => x.id === p.id ? { ...x, color: e.target.value } : x))}>
                {PLAYER_COLORS.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              {settings.sort === "score" && rank > 1 && <span className="text-[10px] text-slate-500">{tr("トップと {gap} 点差", { gap: top - p.score })}</span>}
              <button className={BTN2} onClick={() => change(p, -settings.step)}>-{settings.step}</button>
              <button className={BTN2} onClick={() => change(p, -1)}>-1</button>
              <span className="w-16 text-center font-mono text-xl font-bold">{p.score}</span>
              <button className={BTN2} onClick={() => change(p, 1)}>+1</button>
              <button className={BTN2} onClick={() => change(p, settings.step)}>+{settings.step}</button>
              <button className={BTN2} onClick={() => { setUndoStack((s) => [...s.slice(-19), players]); setPlayers((prev) => prev.map((x) => x.id === p.id ? { ...x, score: 0 } : x)); }}>{tr("個別リセット")}</button>
              <button className={`text-rose-400 ${phone ? "px-3 text-lg" : ""}`} aria-label={tr("{name}を削除", { name: p.name })} onClick={() => setPlayers((prev) => prev.filter((x) => x.id !== p.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
          );
        })}
      </div>
      {log.length > 0 && (
        <div className={PANEL}>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300"><LucideGlyph name="clock" size={13} /> {tr("スコアの変更履歴")}</span>
            <button className="text-xs text-rose-400" onClick={() => setLog([])}>{tr("履歴を消す")}</button>
          </div>
          <div className="flex flex-col gap-0.5 text-xs text-slate-500 dark:text-slate-400">
            {log.slice(0, 10).map((l) => <div key={l.id} className="flex justify-between"><span>{l.text}</span><span>{l.at}</span></div>)}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- ボイスレコーダ ---------------- */
interface Rec { id: number; url: string; at: string; dur: number; name: string; size: number; mime: string; fav: boolean }
export function VoiceRecApp() {
  const phone = usePhoneLayout();
  const [recs, setRecs] = useState<Rec[]>([]);
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [favOnly, setFavOnly] = useState(false);
  const [rate, setRate] = useState(1);
  const [maxSec, setMaxSec] = useLocal("webos.voicerec.maxsec.v1", 0);
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const mr = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const pausedTotal = useRef(0);
  const pauseStart = useRef(0);
  const rafRef = useRef(0);
  const maxSecRef = useRef(0);
  maxSecRef.current = maxSec;
  useEffect(() => () => {
    try { mr.current?.stop(); } catch { /* noop */ }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    cancelAnimationFrame(rafRef.current);
  }, []);
  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => {
      const pausedNow = paused ? Date.now() - pauseStart.current : 0;
      const sec = Math.floor((Date.now() - startedAt.current - pausedTotal.current - pausedNow) / 1000);
      setElapsed(sec);
      if (maxSecRef.current > 0 && sec >= maxSecRef.current && mr.current?.state === "recording") mr.current.stop();
    }, 250);
    return () => window.clearInterval(id);
  }, [recording, paused]);
  const startMeter = (stream: MediaStream) => {
    try {
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 256;
      src.connect(an);
      const data = new Uint8Array(an.frequencyBinCount);
      const tick = () => {
        an.getByteFrequencyData(data);
        setLevel(Math.round((data.reduce((a, b) => a + b, 0) / data.length / 255) * 100));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
      streamRef.current?.getTracks().forEach((t) => t.addEventListener("ended", () => { cancelAnimationFrame(rafRef.current); void ctx.close(); }));
    } catch { /* meter unavailable */ }
  };
  const toggle = async () => {
    if (recording) { mr.current?.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunks.current = [];
      const rec = new MediaRecorder(stream);
      mr.current = rec;
      rec.ondataavailable = (e) => chunks.current.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        cancelAnimationFrame(rafRef.current);
        setLevel(0);
        const blob = new Blob(chunks.current, { type: rec.mimeType });
        const dur = Math.max(1, Math.round((Date.now() - startedAt.current - pausedTotal.current - (paused ? Date.now() - pauseStart.current : 0)) / 1000));
        setRecs((p) => [{ id: Date.now(), url: URL.createObjectURL(blob), at: new Date().toLocaleString("ja-JP"), dur, name: `${tr("録音")} ${p.length + 1}`, size: blob.size, mime: rec.mimeType, fav: false }, ...p]);
        setRecording(false);
        setPaused(false);
        setElapsed(0);
      };
      startedAt.current = Date.now();
      pausedTotal.current = 0;
      rec.start();
      startMeter(stream);
      setRecording(true);
      setPaused(false);
      setErr("");
    } catch {
      setErr(tr("マイクが使えませんでした（権限を確認してください）"));
    }
  };
  const togglePause = () => {
    if (!mr.current) return;
    if (paused) { mr.current.resume(); pausedTotal.current += Date.now() - pauseStart.current; setPaused(false); }
    else if (mr.current.state === "recording") { mr.current.pause(); pauseStart.current = Date.now(); setPaused(true); }
  };
  const canPause = typeof MediaRecorder !== "undefined" && typeof MediaRecorder.prototype.pause === "function";
  const shown = recs.filter((r) => (!favOnly || r.fav) && (r.name.includes(q) || r.at.includes(q))).sort((a, b) => Number(b.fav) - Number(a.fav) || b.id - a.id);
  const totalDur = recs.reduce((a, r) => a + r.dur, 0);
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return (
    <div className={ROOT}>
      <AppHeader title={tr("ボイスレコーダ")} />
      <div className="flex flex-wrap gap-1.5">
        <span className={CHIP}>{recs.length}{tr("件")}</span>
        <span className={CHIP}>{tr("合計時間")}：{fmt(totalDur)}</span>
        <span className={CHIP}>{tr("合計サイズ")}：{(recs.reduce((a, r) => a + r.size, 0) / 1024).toFixed(0)} KB</span>
      </div>
      <div className={PANEL}>
        <div className="flex flex-wrap items-center gap-3">
          <button className={recording ? "rounded-full bg-rose-600 px-5 py-2.5 font-medium text-white" : "rounded-full bg-sky-600 px-5 py-2.5 font-medium text-white hover:bg-sky-500"} onClick={toggle}>
            {recording ? <I18nText jp={"録音を止める"} /> : <I18nText jp={"録音開始"} />}
          </button>
          {recording && canPause && <button className={BTN2} onClick={togglePause}>{paused ? <I18nText jp={"再開"} /> : <I18nText jp={"一時停止"} />}</button>}
          {recording && (
            <span className="font-mono text-lg font-bold text-rose-300"><LucideGlyph name="circle" size={10} /> {fmt(elapsed)}{paused ? `（${tr("一時停止中")}）` : ""}</span>
          )}
          <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{tr("最大録音時間")}
            <select className={SEL} value={maxSec} onChange={(e) => setMaxSec(parseInt(e.target.value) || 0)}>
              <option value={0}>{tr("無制限")}</option>
              {[30, 60, 180, 300].map((s) => <option key={s} value={s}>{s}{tr("秒")}</option>)}
            </select>
          </label>
        </div>
        {recording && (
          <div className="mt-2">
            <div className="mb-0.5 text-[10px] text-slate-500 dark:text-slate-400">{tr("入力レベル")}</div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-900"><div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${Math.min(100, level)}%` }} /></div>
          </div>
        )}
      </div>
      {err && <div className="text-rose-300">{err}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <input className={IN} value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("録音を検索")} />
        <button className={favOnly ? "rounded-full bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-900" : BTN2} aria-pressed={favOnly} onClick={() => setFavOnly((v) => !v)}><LucideGlyph name="star" size={12} color="#f59e0b" /> {tr("お気に入りだけ")}（{recs.filter((r) => r.fav).length}）</button>
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{tr("再生速度")}
          <select className={SEL} value={rate} onChange={(e) => setRate(parseFloat(e.target.value))}>
            {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => <option key={r} value={r}>{r}{tr("倍")}</option>)}
          </select>
        </label>
        {recs.length > 0 && <button className={BTN2} onClick={() => { recs.forEach((r) => URL.revokeObjectURL(r.url)); setRecs([]); }}>{tr("すべて削除")}</button>}
      </div>
      <div className="flex flex-col gap-2">
        {recs.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{tr("まだ録音がありません")}</p>}
        {recs.length > 0 && shown.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{favOnly ? tr("お気に入りの録音がありません。★を付けるとここに絞り込めます。") : tr("検索に合う録音がありません")}</p>}
        {shown.map((r) => (
          <div key={r.id} className={`flex gap-2 rounded-2xl bg-slate-800/70 p-2.5 ring-1 ring-slate-300 dark:ring-slate-700 ${phone ? "flex-col" : "items-center"}`}>
            <button className={r.fav ? "text-amber-300" : "text-slate-500"} aria-label={tr("お気に入り")} onClick={() => setRecs((p) => p.map((x) => x.id === r.id ? { ...x, fav: !x.fav } : x))}><LucideGlyph name="star" size={14} color="#f59e0b" /></button>
            <div className="flex min-w-36 flex-col">
              {editId === r.id ? (
                <input className={`${IN} w-36`} value={editName} autoFocus onChange={(e) => setEditName(e.target.value)}
                  onBlur={() => { if (editName.trim()) setRecs((p) => p.map((x) => x.id === r.id ? { ...x, name: editName.trim() } : x)); setEditId(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
              ) : (
                <button className="text-left text-sm font-medium" title={tr("タップで名前を変更")} onClick={() => { setEditId(r.id); setEditName(r.name); }}>{r.name}</button>
              )}
              <span className="text-[10px] text-slate-500 dark:text-slate-400">{r.at}（{r.dur}{tr("秒")}） · {(r.size / 1024).toFixed(0)} KB · {r.mime.split(";")[0] || "audio"}</span>
            </div>
            <audio controls src={r.url} className={`h-8 ${phone ? "w-full" : "flex-1"}`} ref={(el) => { if (el) el.playbackRate = rate; }} />
            <a href={r.url} download={`${r.name}.webm`} className="shrink-0 text-xs text-sky-300">{tr("保存")}</a>
            <button className={`text-rose-400 ${phone ? "self-end px-3 text-lg" : ""}`} aria-label={tr("この録音を削除")} onClick={() => { URL.revokeObjectURL(r.url); setRecs((p) => p.filter((x) => x.id !== r.id)); }}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">{tr("録音はこのタブ内だけに保持されます（再読み込みで消えます）。")}</p>
    </div>
  );
}

/* ---------------- 読み上げ ---------------- */
interface TtsForm { text: string; rate: number; pitch: number; voiceURI?: string; lang?: string; loop?: boolean }
export function TtsApp() {
  const [form, setForm] = useLocal<TtsForm>("webos.tts.v1", { text: tr("こんにちは。Web OSの読み上げ機能です。文章を入力すると、音声で読み上げます。"), rate: 1, pitch: 1 });
  const { text, rate, pitch } = form;
  const lang = form.lang ?? "ja-JP";
  const setText = (v: string) => setForm((p) => ({ ...p, text: v }));
  const setRate = (v: number) => setForm((p) => ({ ...p, rate: v }));
  const [msg, setMsg] = useState("");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const [pausedNow, setPausedNow] = useState(false);
  const [progress, setProgress] = useState<{ cur: number; total: number } | null>(null);
  const [history, setHistory] = useLocal<{ text: string; at: string }[]>("webos.tts.history.v1", []);
  const [presets, setPresets] = useLocal<{ name: string; text: string }[]>("webos.tts.presets.v1", []);
  const [presetName, setPresetName] = useState("");
  const [histQ, setHistQ] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);
  const stopFlag = useRef(false);
  useEffect(() => () => { try { speechSynthesis.cancel(); } catch { /* noop */ } }, []);
  useEffect(() => {
    const load = () => setVoices(speechSynthesis.getVoices());
    load();
    speechSynthesis.onvoiceschanged = load;
    return () => { speechSynthesis.onvoiceschanged = null; };
  }, []);
  const sentences = text.split(/(?<=[。．.!?！？\n])/).map((s) => s.trim()).filter(Boolean);
  const estSec = Math.round((text.length / (400 * rate)) * 60);
  const flash = (s: string) => { setMsg(s); window.setTimeout(() => setMsg(""), 2500); };
  const speak = () => {
    if (!text.trim()) { flash(tr("読み上げるテキストを入力してください")); return; }
    stopFlag.current = false;
    speechSynthesis.cancel();
    const parts = sentences.length ? sentences : [text];
    setHistory((p) => [{ text, at: new Date().toLocaleString("ja-JP") }, ...p.filter((h) => h.text !== text)].slice(0, 10));
    let idx = 0;
    const next = () => {
      if (stopFlag.current || idx >= parts.length) {
        if (!stopFlag.current && form.loop && parts.length) { idx = 0; next(); return; }
        setSpeaking(false); setProgress(null); return;
      }
      const u = new SpeechSynthesisUtterance(parts[idx]);
      u.lang = lang;
      u.rate = rate;
      u.pitch = pitch;
      const v = voices.find((x) => x.voiceURI === form.voiceURI) ?? voices.find((x) => x.lang.startsWith(lang.slice(0, 2)));
      if (v) u.voice = v;
      u.onend = () => { idx++; next(); };
      u.onerror = () => { setSpeaking(false); setProgress(null); };
      setProgress({ cur: idx + 1, total: parts.length });
      speechSynthesis.speak(u);
    };
    setSpeaking(true);
    setPausedNow(false);
    next();
  };
  const stop = () => { stopFlag.current = true; speechSynthesis.cancel(); setSpeaking(false); setPausedNow(false); setProgress(null); };
  const togglePause = () => {
    if (pausedNow) { speechSynthesis.resume(); setPausedNow(false); }
    else { speechSynthesis.pause(); setPausedNow(true); }
  };
  const onFile = (f: File | undefined) => {
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => setText(String(rd.result ?? ""));
    rd.readAsText(f);
  };
  const langVoices = voices.filter((v) => v.lang.startsWith(lang.slice(0, 2)));
  return (
    <div className={ROOT}>
      <AppHeader title={tr("テキスト読み上げ")} />
      <textarea className={`${TA} min-h-36`} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex flex-wrap gap-1.5">
        <span className={CHIP}>{text.length} {tr("文字（入力は自動保存されます）")}</span>
        <span className={CHIP}>{tr("文の数")}：{sentences.length}</span>
        <span className={CHIP}>{tr("読み上げ目安")}：{tr("約 {sec} 秒", { sec: estSec })}</span>
        {progress && <span className="rounded-full bg-sky-600/20 px-2.5 py-1 text-xs text-sky-300 ring-1 ring-sky-500">{tr("{cur} / {total} 文目", { cur: progress.cur, total: progress.total })}</span>}
      </div>
      <div className={PANEL}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={LBL2}>{tr("言語")}
            <select className={SEL} value={lang} onChange={(e) => setForm((p) => ({ ...p, lang: e.target.value, voiceURI: undefined }))}>
              <option value="ja-JP">{tr("日本語")}</option>
              <option value="en-US">{tr("英語")}</option>
              <option value="zh-CN">{tr("中国語")}</option>
              <option value="ko-KR">{tr("韓国語")}</option>
            </select>
          </label>
          <label className={LBL2}>{tr("声")}
            <select className={SEL} value={form.voiceURI ?? ""} onChange={(e) => setForm((p) => ({ ...p, voiceURI: e.target.value || undefined }))}>
              <option value="">{tr("自動（おすすめ）")}</option>
              {(langVoices.length ? langVoices : voices).map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name}（{v.lang}）</option>)}
            </select>
          </label>
          <label className={LBL2}>{tr("速度：")}{rate.toFixed(1)}{tr("倍")}<input type="range" min={0.5} max={2} step={0.1} value={rate} onChange={(e) => setRate(parseFloat(e.target.value))} /></label>
          <label className={LBL2}>{tr("声の高さ：")}{pitch.toFixed(1)}<input type="range" min={0.5} max={2} step={0.1} value={pitch} onChange={(e) => setForm((p) => ({ ...p, pitch: parseFloat(e.target.value) }))} /></label>
        </div>
        <label className="mt-2 flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300"><Switch checked={!!form.loop} onChange={(v) => setForm((p) => ({ ...p, loop: v }))} label={tr("繰り返し再生")} />{tr("繰り返し再生")}</label>
      </div>
      {msg && <div className="text-sm text-rose-300">{msg}</div>}
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={speak}>{<I18nText jp={"読み上げ"} />}</button>
        <button className={BTN2} onClick={togglePause} disabled={!speaking}>{pausedNow ? <I18nText jp={"再開"} /> : <I18nText jp={"一時停止"} />}</button>
        <button className={BTN2} onClick={stop}>{<I18nText jp={"停止"} />}</button>
        <button className={BTN2} onClick={async () => { try { setText(await navigator.clipboard.readText()); } catch { flash(tr("コピーに失敗しました")); } }}>{tr("貼り付け")}</button>
        <button className={BTN2} onClick={() => fileRef.current?.click()}>{tr("ファイルを開く")}</button>
        <input ref={fileRef} type="file" accept=".txt,text/plain" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
        <button className={BTN2} onClick={() => downloadText("tts.txt", text)}>{tr("テキストで保存")}</button>
        <button className={BTN2} onClick={() => setText("")}>{tr("クリア")}</button>
      </div>
      <div className={PANEL}>
        <div className="mb-1 text-xs font-bold text-slate-600 dark:text-slate-300"><LucideGlyph name="star" size={13} color="#f59e0b" /> {tr("お気に入りフレーズ")}</div>
        <div className="flex flex-wrap gap-2">
          <input className={IN} value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder={tr("フレーズ名")} />
          <button className={BTN2} onClick={() => { if (presetName.trim() && text.trim()) { setPresets((p) => [...p.filter((x) => x.name !== presetName.trim()), { name: presetName.trim(), text }]); setPresetName(""); } }}>{tr("今の文章を保存")}</button>
        </div>
        {presets.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <span key={p.name} className="flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-900 px-2 py-1 text-xs ring-1 ring-slate-600">
                <button onClick={() => setText(p.text)}>{p.name}</button>
                <button className="text-rose-400" onClick={() => setPresets((q) => q.filter((x) => x.name !== p.name))}><LucideGlyph name="x" size={13} /></button>
              </span>
            ))}
          </div>
        )}
      </div>
      {history.length > 0 && (
        <div className={PANEL}>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300"><LucideGlyph name="clock" size={13} /> {tr("読み上げ履歴")}</span>
            <button className="text-xs text-rose-400" onClick={() => setHistory([])}>{tr("履歴を消す")}</button>
          </div>
          <input className={`${IN} mb-2 w-full`} value={histQ} onChange={(e) => setHistQ(e.target.value)} placeholder={tr("読み上げ履歴")} aria-label={tr("読み上げ履歴")} />
          <div className="flex flex-col gap-1">
            {history.map((h, i) => ({ h, i })).filter(({ h }) => !histQ || h.text.includes(histQ)).map(({ h, i }) => (
              <div key={i} className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900/60 px-2 py-1 text-xs text-slate-600 dark:text-slate-300">
                <button className="flex-1 text-left" onClick={() => setText(h.text)}>
                  <span className="mr-2 text-slate-500">{h.at}</span>{h.text.slice(0, 60)}{h.text.length > 60 ? "…" : ""}
                </button>
                <button className={BTN2} onClick={async () => flash(await copyText(h.text) ? tr("結果をコピーしました") : tr("コピーに失敗しました"))}>{tr("結果をコピー")}</button>
                <button className="text-rose-400" aria-label={tr("削除")} onClick={() => setHistory((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
            {history.some((h) => !histQ || h.text.includes(histQ)) === false && <p className="text-xs text-slate-500">{tr("見つかりませんでした")}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- 絵文字ピッカー ---------------- */
const EMOJIS: [string, string][] = [
  ["😀", tr("笑顔")], ["😂", tr("爆笑")], ["😍", tr("大好き")], ["🤔", tr("考える")], ["😴", tr("眠い")], ["🥳", tr("パーティー")], ["😎", tr("サングラス")], ["🤖", tr("ロボット")],
  ["🐱", tr("猫")], ["🐶", tr("犬")], ["🐧", tr("ペンギン")], ["🦊", tr("狐")], ["🐼", tr("パンダ")], ["🦁", tr("ライオン")], ["🐸", tr("カエル")], ["🐙", tr("タコ")],
  ["🍎", tr("りんご")], ["🍕", tr("ピザ")], ["🍣", tr("寿司")], ["🍜", tr("ラーメン")], ["🍰", tr("ケーキ")], ["☕", tr("コーヒー")], ["🍺", tr("ビール")], ["🍙", tr("おにぎり")],
  ["⚽", tr("サッカー")], ["⚾", tr("野球")], ["🎾", tr("テニス")], ["🏀", tr("バスケ")], ["🎮", tr("ゲーム")], ["🎸", tr("ギター")], ["🎨", tr("アート")], ["📚", tr("本")],
  ["🚗", tr("車")], ["✈️", tr("飛行機")], ["🚀", tr("ロケット")], ["🏠", tr("家")], ["🌸", tr("桜")], ["⭐", tr("星")], ["❤️", tr("ハート")], ["🔥", tr("炎")],
  ["💡", tr("アイデア")], ["🎉", tr("お祝い")], ["👍", tr("いいね")], ["🙏", tr("お願い")], ["✌️", tr("ピース")], ["👋", tr("手")], ["💪", tr("力")], ["🧠", tr("脳")],
  ["☀️", tr("晴れ")], ["🌧️", tr("雨")], ["❄️", tr("雪")], ["🌈", tr("虹")], ["🌙", tr("月")], ["🌊", tr("波")], ["🌍", tr("地球")], ["🍀", tr("クローバー")],
  ["🎂", tr("誕生日ケーキ")], ["🍩", tr("ドーナツ")], ["🧋", tr("タピオカ")], ["🍓", tr("いちご")], ["🍑", tr("桃")], ["🥑", tr("アボカド")], ["🍆", tr("なす")], ["🌽", tr("とうもろこし")],
  ["🦄", tr("ユニコーン")], ["🐳", tr("くじら")], ["🦋", tr("蝶")], ["🐢", tr("亀")], ["🦉", tr("ふくろう")], ["🐝", tr("蜂")], ["🌻", tr("ひまわり")], ["🍁", tr("紅葉")],
];
const EMOJI_ALIASES: Record<string, string> = {
  "🐱": "cat ねこ ネコ", "🐶": "dog いぬ イヌ", "🍕": "pizza", "🍣": "sushi", "🍜": "ramen", "☕": "coffee cafe",
  "⚽": "soccer football", "🎮": "game", "🚗": "car", "✈️": "plane flight", "⭐": "star", "❤️": "heart love",
  "🔥": "fire hot", "🌸": "sakura cherry", "🎉": "party congratulations", "👍": "good ok", "☀️": "sunny sun",
  "🌧️": "rain", "❄️": "snow winter", "🌙": "moon night", "🎂": "birthday cake", "🍓": "strawberry",
};
const EMOJI_CATS: { id: string; label: string; ranges: [number, number][] }[] = [
  { id: "face", label: tr("顔・人"), ranges: [[0, 7], [40, 47]] },
  { id: "animal", label: tr("動物"), ranges: [[8, 15], [64, 69]] },
  { id: "food", label: tr("食べ物"), ranges: [[16, 23], [56, 63]] },
  { id: "act", label: tr("遊び・物"), ranges: [[24, 31]] },
  { id: "nature", label: tr("乗り物・自然"), ranges: [[32, 39], [48, 55], [70, 71]] },
];
export function EmojiApp() {
  const phone = usePhoneLayout();
  const [q, setQ] = useState("");
  const [copied, setCopied] = useState("");
  const [copyErr, setCopyErr] = useState("");
  const [cat, setCat] = useState("all");
  const [favMode, setFavMode] = useState(false);
  const [composeMode, setComposeMode] = useState(false);
  const [sortUsage, setSortUsage] = useState(false);
  const [preview, setPreview] = useState<[string, string] | null>(null);
  const [recent, setRecent] = useLocal<string[]>("webos.emoji.recent", []);
  const [tray, setTray] = useLocal<string[]>("webos.emoji.tray.v1", []);
  const [favs, setFavs] = useLocal<string[]>("webos.emoji.favs.v1", []);
  const [usage, setUsage] = useLocal<Record<string, number>>("webos.emoji.usage.v1", {});
  const [compose, setCompose] = useLocal("webos.emoji.compose.v1", "");
  const [settings, setSettings] = useLocal("webos.emoji.settings.v1", { spaceJoin: false });
  const inCat = (i: number) => cat === "all" ? true : cat === "fav" ? false : (EMOJI_CATS.find((c) => c.id === cat)?.ranges.some(([a, b]) => i >= a && i <= b) ?? true);
  const shown = EMOJIS.map(([e, name], i) => ({ e, name, i }))
    .filter(({ e, name, i }) => (cat === "fav" ? favs.includes(e) : inCat(i)) && (name.includes(q) || e === q || (EMOJI_ALIASES[e] ?? "").includes(q.toLowerCase())))
    .sort((a, b) => sortUsage ? (usage[b.e] ?? 0) - (usage[a.e] ?? 0) || a.i - b.i : 0);
  const topUsed = Object.entries(usage).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const pick = async (e: string, name?: string) => {
    if (favMode) {
      setFavs((p) => p.includes(e) ? p.filter((x) => x !== e) : [...p, e]);
      return;
    }
    if (composeMode) {
      setCompose((p) => p + e);
      setPreview([e, name ?? ""]);
      return;
    }
    if (await copyText(e)) { setCopied(e); setCopyErr(""); }
    else { setCopied(""); setCopyErr(tr("コピーに失敗しました（ブラウザの権限を確認してください）")); }
    setPreview([e, name ?? ""]);
    setRecent((p) => [e, ...p.filter((x) => x !== e)].slice(0, 12));
    setTray((p) => [...p, e].slice(-30));
    setUsage((p) => ({ ...p, [e]: (p[e] ?? 0) + 1 }));
  };
  const randomPick = () => { const [e, name] = EMOJIS[Math.floor(Math.random() * EMOJIS.length)]; void pick(e, name); };
  const trayText = tray.join(settings.spaceJoin ? " " : "");
  return (
    <div className={ROOT}>
      <AppHeader title={tr("絵文字ピッカー")} />
      <div className="flex flex-wrap items-center gap-2">
        <input className={`${IN} flex-1`} value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("検索（例：猫、雨、星）")} />
        <button className={BTN2} onClick={randomPick}>{<I18nText jp={"ランダム"} />}</button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button onClick={() => setCat("all")} className={cat === "all" ? "rounded-full bg-sky-600 px-3 py-1 text-xs font-bold text-white" : CHIP}>{tr("すべて")}（{EMOJIS.length}）</button>
        {EMOJI_CATS.map((c) => {
          const n = EMOJIS.filter((_, i) => c.ranges.some(([a, b]) => i >= a && i <= b)).length;
          return <button key={c.id} onClick={() => setCat(c.id)} className={cat === c.id ? "rounded-full bg-sky-600 px-3 py-1 text-xs font-bold text-white" : CHIP}>{c.label}（{n}）</button>;
        })}
        <button onClick={() => setCat("fav")} className={cat === "fav" ? "rounded-full bg-amber-500 px-3 py-1 text-xs font-bold text-slate-900" : CHIP}><LucideGlyph name="star" size={12} color="#f59e0b" /> {tr("お気に入り")}（{favs.length}）</button>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        <button className={favMode ? "rounded-full bg-amber-500 px-3 py-1 font-bold text-slate-900" : CHIP} onClick={() => setFavMode((m) => !m)}><LucideGlyph name="star" size={12} color="#f59e0b" /> {tr("お気に入り登録モード")}{favMode ? `：${tr("オン")}` : ""}</button>
        <button className={composeMode ? "rounded-full bg-sky-600 px-3 py-1 font-bold text-white" : CHIP} onClick={() => setComposeMode((m) => !m)}><LucideGlyph name="notebook-pen" size={13} /> {tr("文章作成モード")}{composeMode ? `：${tr("オン")}` : ""}</button>
        <button className={sortUsage ? "rounded-full bg-sky-600 px-3 py-1 font-bold text-white" : CHIP} aria-pressed={sortUsage} onClick={() => setSortUsage((v) => !v)}><LucideGlyph name="chart-bar" size={13} /> {tr("よく使う絵文字")}{sortUsage ? `：${tr("オン")}` : ""}</button>
      </div>
      {favMode && <p className="text-xs text-amber-300">{tr("絵文字をタップするとお気に入りに追加／解除します")}</p>}
      {copied && <div className="text-sm text-emerald-300">{copied} {tr("をコピーしました")}</div>}
      {copyErr && <div className="text-sm text-rose-300">{copyErr}</div>}
      {preview && (
        <div className="flex items-center gap-3 rounded-2xl bg-slate-800/70 px-4 py-2 ring-1 ring-slate-300 dark:ring-slate-700">
          <span className="text-5xl">{preview[0]}</span>
          <span className="text-sm text-slate-600 dark:text-slate-300">{preview[1]}</span>
          {favs.includes(preview[0]) && <span className="text-amber-300"><LucideGlyph name="star" size={12} /></span>}
        </div>
      )}
      {recent.length > 0 && (
        <div>
          <div className="mb-1 flex items-center gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">{tr("最近使った")}</span>
            <button className="text-[10px] text-rose-400" onClick={() => setRecent([])}>{tr("クリア")}</button>
          </div>
          <div className="flex flex-wrap gap-1">{recent.map((e) => <button key={e} className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1 text-2xl" onClick={() => pick(e)}>{e}</button>)}</div>
        </div>
      )}
      {topUsed.length > 0 && (
        <div>
          <div className="mb-1 text-xs text-slate-500 dark:text-slate-400"><LucideGlyph name="chart-bar" size={13} /> {tr("よく使う絵文字")}</div>
          <div className="flex flex-wrap gap-1">
            {topUsed.map(([e, n]) => <button key={e} className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1 text-xs" onClick={() => pick(e)}><span className="text-xl">{e}</span> ×{n}</button>)}
          </div>
        </div>
      )}
      <div className="rounded-2xl bg-slate-800/70 p-2.5 ring-1 ring-slate-300 dark:ring-slate-700">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{tr("組み合わせトレイ（タップで追加、まとめてコピーできます）")}</span>
          <button className={BTN2} disabled={tray.length === 0} onClick={async () => { if (await copyText(trayText)) { setCopied(trayText); setCopyErr(""); } else setCopyErr(tr("コピーに失敗しました")); }}>{tr("まとめてコピー")}</button>
          <button className={BTN2} disabled={tray.length === 0} onClick={() => setTray((p) => p.slice(0, -1))}>{tr("1つ戻す")}</button>
          <button className={BTN2} disabled={tray.length === 0} onClick={() => setTray([])}>{tr("クリア")}</button>
          <label className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400"><Switch checked={settings.spaceJoin} onChange={(v) => setSettings((p) => ({ ...p, spaceJoin: v }))} label={tr("スペース区切りでコピー")} />{tr("スペース区切りでコピー")}</label>
        </div>
        <div className="flex min-h-9 flex-wrap items-center gap-1 text-2xl">
          {tray.length === 0 ? <span className="text-sm text-slate-500">{tr("下の絵文字を押すとここにもたまります")}</span> : tray.map((e, i) => (
            <button key={i} title={tr("タップで1つ消す")} onClick={() => setTray((p) => p.filter((_, j) => j !== i))}>{e}</button>
          ))}
        </div>
      </div>
      <div className="rounded-2xl bg-slate-800/70 p-2.5 ring-1 ring-slate-300 dark:ring-slate-700">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400"><LucideGlyph name="notebook-pen" size={13} /> {tr("文章を作る")}</span>
          <button className={BTN2} disabled={!compose} onClick={async () => { if (await copyText(compose)) { setCopied(compose); setCopyErr(""); } else setCopyErr(tr("コピーに失敗しました")); }}>{tr("文章をコピー")}</button>
          <button className={BTN2} disabled={!compose} onClick={() => setCompose("")}>{tr("クリア")}</button>
        </div>
        <textarea className="min-h-16 w-full rounded-xl bg-slate-100 dark:bg-slate-900 p-2 text-sm text-slate-100 outline-none ring-1 ring-slate-300 dark:ring-slate-700 focus:ring-sky-500" value={compose} onChange={(e) => setCompose(e.target.value)} placeholder={tr("文章作成モードで絵文字をタップするとここに追加されます")} />
      </div>
      <div className={`grid gap-1 ${phone ? "grid-cols-5" : "grid-cols-8"}`}>
        {shown.map(({ e, name }) => (
          <button key={e} title={name} className={`relative rounded-lg py-1.5 text-2xl hover:bg-slate-700 ${favMode && favs.includes(e) ? "bg-amber-500/30 ring-1 ring-amber-400" : "bg-slate-100 dark:bg-slate-800"}`} onClick={() => pick(e, name)}>
            {e}{favs.includes(e) && <span className="absolute right-0.5 top-0 text-[10px] text-amber-300"><LucideGlyph name="star" size={10} /></span>}
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="text-slate-500 dark:text-slate-400">{cat === "fav" ? tr("お気に入りはまだありません。登録モードで追加できます。") : tr("見つかりませんでした")}</p>}
    </div>
  );
}
