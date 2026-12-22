import { useEffect, useRef, useState } from "react";
import { BTN, BTN2, H, IN, ROOT, useLocal } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";

const TA = "min-h-28 w-full rounded bg-slate-900 p-2 text-sm text-slate-100 outline-none ring-1 ring-slate-700 focus:ring-sky-500";

/* ---------------- おみくじ ---------------- */
const FORTUNES: [string, string][] = [
  ["大吉", "最高の運勢！新しいことを始めるのにぴったり。"],
  ["中吉", "良い流れが来ています。積極的に動こう。"],
  ["小吉", "小さな幸せが見つかる日。周りに感謝を。"],
  ["吉", "穏やかで安定した運勢。コツコツが吉。"],
  ["末吉", "後半に運気が上がります。焦らず待とう。"],
  ["凶", "今日は慎重に。無理は禁物、休息も大事。"],
  ["大凶", "注意深く過ごそう。でも明日はきっと上向き。"],
];
export function OmikujiApp() {
  const [result, setResult] = useState<[string, string] | null>(null);
  const [count, setCount] = useLocal("webos.omikuji.count", 0);
  const [shaking, setShaking] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const draw = () => {
    setShaking(true);
    setResult(null);
    timer.current = window.setTimeout(() => {
      const weights = [8, 14, 16, 24, 18, 13, 7];
      const total = weights.reduce((a, b) => a + b, 0);
      let r = Math.random() * total;
      let i = 0;
      while (r > weights[i]) { r -= weights[i]; i++; }
      setResult(FORTUNES[i]);
      setCount((c) => c + 1);
      setShaking(false);
    }, 600);
  };
  return (
    <div className={ROOT}>
      <div className={H}>⛩️ おみくじ</div>
      <div className="flex flex-1 flex-col items-center justify-center gap-4">
        <div className={`text-8xl ${shaking ? "animate-bounce" : ""}`}>🎍</div>
        {result && (
          <div className="rounded-xl bg-slate-800 px-8 py-5 text-center ring-2 ring-amber-400">
            <div className="text-4xl font-bold text-amber-300">{result[0]}</div>
            <div className="mt-2 text-sm text-slate-300">{result[1]}</div>
          </div>
        )}
        <button className={BTN} onClick={draw} disabled={shaking}>{shaking ? "振っています…" : "おみくじを引く"}</button>
        <div className="text-xs text-slate-500">これまで {count} 回引きました</div>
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
export function BingoApp() {
  const [card, setCard] = useState(bingoCard);
  const [called, setCalled] = useState<number[]>([]);
  const [marked, setMarked] = useState<boolean[][]>(() => Array.from({ length: 5 }, () => Array(5).fill(false)));
  const draw = () => {
    const rest = Array.from({ length: 75 }, (_, i) => i + 1).filter((n) => !called.includes(n));
    if (!rest.length) return;
    setCalled((p) => [...p, rest[Math.floor(Math.random() * rest.length)]]);
  };
  const isMarked = (r: number, c: number) => (r === 2 && c === 2) || marked[r][c];
  const bingo = (() => {
    for (let i = 0; i < 5; i++) {
      if ([0, 1, 2, 3, 4].every((j) => isMarked(i, j))) return true;
      if ([0, 1, 2, 3, 4].every((j) => isMarked(j, i))) return true;
    }
    return [0, 1, 2, 3, 4].every((i) => isMarked(i, i)) || [0, 1, 2, 3, 4].every((i) => isMarked(i, 4 - i));
  })();
  return (
    <div className={ROOT}>
      <div className={H}>🎱 ビンゴ</div>
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN} onClick={draw} disabled={called.length >= 75}>{called.length >= 75 ? "全部出ました" : "番号を引く"}</button>
        <button className={BTN2} onClick={() => { setCard(bingoCard()); setCalled([]); setMarked(Array.from({ length: 5 }, () => Array(5).fill(false))); }}>新しいカード</button>
        <span className="text-sm">出た番号：{called.length}/75{called.length > 0 && <>（最新：<b className="text-amber-300">{called[called.length - 1]}</b>）</>}</span>
        {bingo && <span className="text-xl font-bold text-emerald-300">🎉 BINGO!</span>}
      </div>
      <div className="mx-auto grid w-fit grid-cols-5 gap-1">
        {card.map((row, r) => row.map((n, c) => (
          <button key={`${r}-${c}`} disabled={n === null}
            onClick={() => setMarked((p) => p.map((pr, pr2) => pr2 === r ? pr.map((v, pc) => pc === c ? !v : v) : pr))}
            className={`flex h-12 w-12 items-center justify-center rounded font-mono font-bold ${r === 2 && c === 2 ? "bg-amber-500 text-slate-900" : marked[r][c] ? "bg-sky-600" : called.includes(n ?? -1) ? "bg-slate-600 ring-2 ring-amber-300" : "bg-slate-800"}`}>
            {n === null ? "★" : n}
          </button>
        )))}
      </div>
      <p className="text-center text-xs text-slate-500">出た番号は光ります。タップでマークしてください。</p>
      <div className="text-xs text-slate-400">{called.length > 0 ? called.join(", ") : "まだ番号は出ていません"}</div>
    </div>
  );
}

/* ---------------- チーム分け ---------------- */
export function TeamSplitApp() {
  const [names, setNames] = useLocal("webos.teamsplit.names", "太郎\n花子\n次郎\n三郎\n雪子\n梅子\n竹子\n松子");
  const [teamCount, setTeamCount] = useState("2");
  const [teams, setTeams] = useState<string[][]>([]);
  const [msg, setMsg] = useState("");
  const split = () => {
    const list = names.split("\n").map((s) => s.trim()).filter(Boolean).sort(() => Math.random() - 0.5);
    if (list.length === 0) { setMsg("名前を1人以上入力してください"); setTeams([]); return; }
    setMsg("");
    const n = Math.max(1, Math.min(list.length || 1, parseInt(teamCount) || 2));
    const out: string[][] = Array.from({ length: n }, () => []);
    list.forEach((name, i) => out[i % n].push(name));
    setTeams(out);
  };
  return (
    <div className={ROOT}>
      <div className={H}>👥 チーム分け</div>
      <textarea className={TA} value={names} onChange={(e) => setNames(e.target.value)} placeholder="1行に1人ずつ名前を入力" />
      <div className="flex items-end gap-2">
        <label className="flex flex-col gap-1 text-xs text-slate-400">チーム数<input className={IN} type="number" value={teamCount} onChange={(e) => setTeamCount(e.target.value)} /></label>
        <button className={BTN} onClick={split}>🎲 ランダムに分ける</button>
      </div>
      {msg && <div className="text-sm text-rose-300">{msg}</div>}
      {teams.length === 0 && !msg && <p className="text-sm text-slate-400">まだチーム分けしていません。「ランダムに分ける」を押してください。</p>}
      <div className="grid grid-cols-2 gap-2">
        {teams.map((t, i) => (
          <div key={i} className="rounded bg-slate-800 p-3">
            <div className="mb-1 font-bold text-sky-300">チーム {i + 1}（{t.length}人）</div>
            {t.map((n, j) => <div key={j} className="text-sm">{n}</div>)}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- スコアボード ---------------- */
interface Player { id: number; name: string; score: number }
export function ScoreboardApp() {
  const phone = usePhoneLayout();
  const [players, setPlayers] = useLocal<Player[]>("webos.scoreboard", [
    { id: 1, name: "プレイヤー1", score: 0 }, { id: 2, name: "プレイヤー2", score: 0 },
  ]);
  const [name, setName] = useState("");
  const sorted = [...players].sort((a, b) => b.score - a.score);
  return (
    <div className={ROOT}>
      <div className={H}>🏆 スコアボード</div>
      <div className="flex gap-2">
        <input className={IN} value={name} onChange={(e) => setName(e.target.value)} placeholder="プレイヤー名" />
        <button className={BTN} onClick={() => { if (name.trim()) { setPlayers((p) => [...p, { id: Date.now(), name: name.trim(), score: 0 }]); setName(""); } }}>追加</button>
        <button className={BTN2} onClick={() => setPlayers((p) => p.map((x) => ({ ...x, score: 0 })))}>全リセット</button>
      </div>
      <div className="flex flex-col gap-1">
        {sorted.length === 0 && <p className="text-sm text-slate-400">プレイヤーがいません。上の欄から追加してください。</p>}
        {sorted.map((p, i) => (
          <div key={p.id} className={`flex items-center gap-2 rounded bg-slate-800 px-3 py-2 ${phone ? "flex-wrap" : ""}`}>
            <span className="w-6 text-center">{i === 0 ? "👑" : `${i + 1}.`}</span>
            <span className={`flex-1 ${phone ? "min-w-24" : ""}`}>{p.name}</span>
            <button className={BTN2} onClick={() => setPlayers((prev) => prev.map((x) => x.id === p.id ? { ...x, score: x.score - 10 } : x))}>-10</button>
            <button className={BTN2} onClick={() => setPlayers((prev) => prev.map((x) => x.id === p.id ? { ...x, score: x.score - 1 } : x))}>-1</button>
            <span className="w-16 text-center font-mono text-xl font-bold">{p.score}</span>
            <button className={BTN2} onClick={() => setPlayers((prev) => prev.map((x) => x.id === p.id ? { ...x, score: x.score + 1 } : x))}>+1</button>
            <button className={BTN2} onClick={() => setPlayers((prev) => prev.map((x) => x.id === p.id ? { ...x, score: x.score + 10 } : x))}>+10</button>
            <button className={`text-rose-400 ${phone ? "px-3 text-lg" : ""}`} aria-label={`${p.name}を削除`} onClick={() => setPlayers((prev) => prev.filter((x) => x.id !== p.id))}>✕</button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- ボイスレコーダ ---------------- */
interface Rec { id: number; url: string; at: string; dur: number }
export function VoiceRecApp() {
  const phone = usePhoneLayout();
  const [recs, setRecs] = useState<Rec[]>([]);
  const [recording, setRecording] = useState(false);
  const [err, setErr] = useState("");
  const mr = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  useEffect(() => () => { try { mr.current?.stop(); } catch { /* noop */ } streamRef.current?.getTracks().forEach((t) => t.stop()); }, []);
  const startedAt = useRef(0);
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
        const blob = new Blob(chunks.current, { type: rec.mimeType });
        setRecs((p) => [{ id: Date.now(), url: URL.createObjectURL(blob), at: new Date().toLocaleString("ja-JP"), dur: Math.round((Date.now() - startedAt.current) / 1000) }, ...p]);
        setRecording(false);
      };
      startedAt.current = Date.now();
      rec.start();
      setRecording(true);
      setErr("");
    } catch {
      setErr("マイクが使えませんでした（権限を確認してください）");
    }
  };
  return (
    <div className={ROOT}>
      <div className={H}>🎙️ ボイスレコーダ</div>
      <button className={recording ? "rounded bg-rose-600 px-4 py-2 font-medium text-white" : BTN} onClick={toggle}>
        {recording ? "⏹ 録音を止める" : "⏺ 録音開始"}
      </button>
      {err && <div className="text-rose-300">{err}</div>}
      <div className="flex flex-col gap-2">
        {recs.length === 0 && <p className="text-sm text-slate-400">まだ録音がありません</p>}
        {recs.map((r) => (
          <div key={r.id} className={`flex gap-2 rounded bg-slate-800 p-2 ${phone ? "flex-col" : "items-center"}`}>
            <span className="text-xs text-slate-400">{r.at}（{r.dur}秒）</span>
            <audio controls src={r.url} className={`h-8 ${phone ? "w-full" : "flex-1"}`} />
            <button className={`text-rose-400 ${phone ? "self-end px-3 text-lg" : ""}`} aria-label="この録音を削除" onClick={() => { URL.revokeObjectURL(r.url); setRecs((p) => p.filter((x) => x.id !== r.id)); }}>✕</button>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">録音はこのタブ内だけに保持されます（再読み込みで消えます）。</p>
    </div>
  );
}

/* ---------------- 読み上げ ---------------- */
export function TtsApp() {
  const [text, setText] = useState("こんにちは。Web OSの読み上げ機能です。文章を入力すると、音声で読み上げます。");
  const [rate, setRate] = useState(1);
  const [msg, setMsg] = useState("");
  useEffect(() => () => { try { speechSynthesis.cancel(); } catch { /* noop */ } }, []);
  const speak = () => {
    if (!text.trim()) { setMsg("読み上げるテキストを入力してください"); return; }
    setMsg("");
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ja-JP";
    u.rate = rate;
    const v = speechSynthesis.getVoices().find((x) => x.lang.startsWith("ja"));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  };
  return (
    <div className={ROOT}>
      <div className={H}>🔊 テキスト読み上げ</div>
      <textarea className={TA} value={text} onChange={(e) => setText(e.target.value)} />
      <label className="flex flex-col gap-1 text-xs text-slate-400">速度：{rate.toFixed(1)}倍<input type="range" min={0.5} max={2} step={0.1} value={rate} onChange={(e) => setRate(parseFloat(e.target.value))} /></label>
      {msg && <div className="text-sm text-rose-300">{msg}</div>}
      <div className="flex gap-2">
        <button className={BTN} onClick={speak}>▶ 読み上げ</button>
        <button className={BTN2} onClick={() => speechSynthesis.cancel()}>⏹ 停止</button>
      </div>
    </div>
  );
}

/* ---------------- 絵文字ピッカー ---------------- */
const EMOJIS: [string, string][] = [
  ["😀", "笑顔"], ["😂", "爆笑"], ["😍", "大好き"], ["🤔", "考える"], ["😴", "眠い"], ["🥳", "パーティー"], ["😎", "サングラス"], ["🤖", "ロボット"],
  ["🐱", "猫"], ["🐶", "犬"], ["🐧", "ペンギン"], ["🦊", "狐"], ["🐼", "パンダ"], ["🦁", "ライオン"], ["🐸", "カエル"], ["🐙", "タコ"],
  ["🍎", "りんご"], ["🍕", "ピザ"], ["🍣", "寿司"], ["🍜", "ラーメン"], ["🍰", "ケーキ"], ["☕", "コーヒー"], ["🍺", "ビール"], ["🍙", "おにぎり"],
  ["⚽", "サッカー"], ["⚾", "野球"], ["🎾", "テニス"], ["🏀", "バスケ"], ["🎮", "ゲーム"], ["🎸", "ギター"], ["🎨", "アート"], ["📚", "本"],
  ["🚗", "車"], ["✈️", "飛行機"], ["🚀", "ロケット"], ["🏠", "家"], ["🌸", "桜"], ["⭐", "星"], ["❤️", "ハート"], ["🔥", "炎"],
  ["💡", "アイデア"], ["🎉", "お祝い"], ["👍", "いいね"], ["🙏", "お願い"], ["✌️", "ピース"], ["👋", "手"], ["💪", "力"], ["🧠", "脳"],
  ["☀️", "晴れ"], ["🌧️", "雨"], ["❄️", "雪"], ["🌈", "虹"], ["🌙", "月"], ["🌊", "波"], ["🌍", "地球"], ["🍀", "クローバー"],
];
export function EmojiApp() {
  const phone = usePhoneLayout();
  const [q, setQ] = useState("");
  const [copied, setCopied] = useState("");
  const [copyErr, setCopyErr] = useState("");
  const [recent, setRecent] = useLocal<string[]>("webos.emoji.recent", []);
  const shown = EMOJIS.filter(([, name]) => name.includes(q));
  const pick = async (e: string) => {
    try {
      await navigator.clipboard.writeText(e);
      setCopied(e);
      setCopyErr("");
    } catch {
      setCopied("");
      setCopyErr("コピーに失敗しました（ブラウザの権限を確認してください）");
    }
    setRecent((p) => [e, ...p.filter((x) => x !== e)].slice(0, 12));
  };
  return (
    <div className={ROOT}>
      <div className={H}>😀 絵文字ピッカー</div>
      <input className={IN} value={q} onChange={(e) => setQ(e.target.value)} placeholder="検索（例：猫、雨、星）" />
      {copied && <div className="text-sm text-emerald-300">{copied} をコピーしました</div>}
      {copyErr && <div className="text-sm text-rose-300">{copyErr}</div>}
      {recent.length > 0 && (
        <div>
          <div className="mb-1 text-xs text-slate-400">最近使った</div>
          <div className="flex flex-wrap gap-1">{recent.map((e) => <button key={e} className="rounded bg-slate-800 px-2 py-1 text-2xl" onClick={() => pick(e)}>{e}</button>)}</div>
        </div>
      )}
      <div className={`grid gap-1 ${phone ? "grid-cols-5" : "grid-cols-8"}`}>
        {shown.map(([e, name]) => (
          <button key={e} title={name} className="rounded bg-slate-800 py-1.5 text-2xl hover:bg-slate-700" onClick={() => pick(e)}>{e}</button>
        ))}
      </div>
      {shown.length === 0 && <p className="text-slate-400">見つかりませんでした</p>}
    </div>
  );
}
