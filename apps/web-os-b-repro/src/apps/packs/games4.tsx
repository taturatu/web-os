import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { BTN, BTN2, H, ROOT, beep, useLocal } from "./shared";

/* ================= 1. グリッド記憶 ================= */
export function GridMemoryApp() {
  const [level, setLevel] = useState(1);
  const [seq, setSeq] = useState<number[]>([]);
  const [flash, setFlash] = useState(-1);
  const [picked, setPicked] = useState<number[]>([]);
  const [phase, setPhase] = useState<"idle" | "showing" | "input" | "over">("idle");
  const [msg, setMsg] = useState("スタートを押すとマスが順に光ります。同じマスを順番どおりにタップしてください。");
  const [best, setBest] = useLocal("webos.games4.gridmemory.best", 0);
  const timers = useRef<number[]>([]);
  useEffect(() => () => { timers.current.forEach((t) => window.clearTimeout(t)); }, []);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };

  const showSeq = (s: number[]) => {
    setPhase("showing");
    setPicked([]);
    s.forEach((cell, i) => {
      later(() => { setFlash(cell); beep(300 + cell * 30, 0.18, "sine", 0.15); }, 550 * (i + 1));
      later(() => setFlash(-1), 550 * (i + 1) + 320);
    });
    later(() => { setPhase("input"); setMsg("あなたの番！光った順にタップしてね"); }, 550 * s.length + 450);
  };
  const startLevel = (lv: number) => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    const count = Math.min(15, lv + 2);
    const cells = Array.from({ length: 16 }, (_, i) => i).sort(() => Math.random() - 0.5).slice(0, count);
    setLevel(lv);
    setSeq(cells);
    setMsg(`レベル ${lv}：${count} マスが光ります。よく見て！`);
    showSeq(cells);
  };
  const tap = (cell: number) => {
    if (phase !== "input") return;
    const idx = picked.length;
    if (cell !== seq[idx]) {
      beep(140, 0.35, "sawtooth", 0.18);
      setBest((b: number) => Math.max(b, level - 1));
      setPhase("over");
      setMsg(`ゲームオーバー… レベル ${level} でミス。正解は ${idx + 1} 番目が ${seq[idx] + 1} 番のマスでした。`);
      return;
    }
    beep(500 + cell * 20, 0.12, "sine", 0.15);
    const next = [...picked, cell];
    setPicked(next);
    setFlash(cell);
    later(() => setFlash(-1), 180);
    if (next.length === seq.length) {
      setBest((b: number) => Math.max(b, level));
      setMsg(`正解！レベル ${level + 1} へ進みます`);
      later(() => startLevel(level + 1), 800);
    }
  };
  return (
    <div className={ROOT}>
      <div className={H}>🧠 グリッド記憶</div>
      <p className="text-sm text-slate-300">{msg}</p>
      <div className="text-sm text-slate-400">レベル：{level}／ベストレベル：{best}／入力：{phase === "input" ? `${picked.length}/${seq.length}` : "-"}</div>
      <div className="mx-auto grid w-full max-w-[340px] grid-cols-4 gap-2">
        {Array.from({ length: 16 }, (_, i) => (
          <button key={i} disabled={phase !== "input"} onClick={() => tap(i)}
            className={`h-16 rounded-lg transition ${flash === i ? "bg-amber-300 scale-105" : picked.includes(i) ? "bg-sky-600" : "bg-slate-700"} disabled:opacity-80`}>
            <span className="text-xs text-slate-300">{i + 1}</span>
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <button className={BTN} onClick={() => startLevel(1)}>{phase === "over" || phase === "idle" ? "スタート" : "最初から"}</button>
      </div>
      {phase === "over" && <div className="text-lg text-rose-300">ゲームオーバー（到達レベル {level}）</div>}
    </div>
  );
}

/* ================= 2. 三目並べ ================= */
const TTT_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
function tttWinner(b: (string | null)[]): string | null {
  for (const [a, c, d] of TTT_LINES) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
  return null;
}
function tttCpuMove(b: (string | null)[]): number {
  const empty = b.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  if (!empty.length) return -1;
  // win
  for (const i of empty) { const t = [...b]; t[i] = "×"; if (tttWinner(t) === "×") return i; }
  // block
  for (const i of empty) { const t = [...b]; t[i] = "○"; if (tttWinner(t) === "○") return i; }
  if (b[4] === null) return 4;
  const corners = empty.filter((i) => [0, 2, 6, 8].includes(i));
  const pool = corners.length ? corners : empty;
  return pool[Math.floor(Math.random() * pool.length)];
}
export function TicTacToeApp() {
  const [board, setBoard] = useState<(string | null)[]>(Array(9).fill(null));
  const [playerFirst, setPlayerFirst] = useState(true);
  const [turn, setTurn] = useState<"○" | "×">("○");
  const [stats, setStats] = useLocal("webos.games4.ttt.stats", { w: 0, l: 0, d: 0 });
  const winner = tttWinner(board);
  const full = board.every(Boolean);
  const over = !!winner || full;
  const counted = useRef(false);

  useEffect(() => {
    if (over && !counted.current) {
      counted.current = true;
      if (winner === "○") setStats((s) => ({ ...s, w: s.w + 1 }));
      else if (winner === "×") setStats((s) => ({ ...s, l: s.l + 1 }));
      else setStats((s) => ({ ...s, d: s.d + 1 }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over, winner]);

  useEffect(() => {
    if (over || turn !== "×") return;
    const t = window.setTimeout(() => {
      const i = tttCpuMove(board);
      if (i >= 0) {
        setBoard((b) => b.map((v, j) => (j === i ? "×" : v)));
        setTurn("○");
        beep(300, 0.1, "square", 0.08);
      }
    }, 450);
    return () => window.clearTimeout(t);
  }, [turn, board, over]);

  const reset = (first = playerFirst) => {
    counted.current = false;
    setBoard(Array(9).fill(null));
    setTurn(first ? "○" : "×");
  };
  const tap = (i: number) => {
    if (over || turn !== "○" || board[i]) return;
    beep(600, 0.1, "sine", 0.12);
    setBoard((b) => b.map((v, j) => (j === i ? "○" : v)));
    setTurn("×");
  };
  return (
    <div className={ROOT}>
      <div className={H}>⭕ 三目並べ</div>
      <p className="text-sm text-slate-400">あなたは ○、CPU は ×。3つ並べれば勝ちです。</p>
      <div className="text-center text-lg">
        {winner === "○" ? "🎉 あなたの勝ち！" : winner === "×" ? "CPU の勝ち…" : full ? "引き分け" : turn === "○" ? "あなたの番です" : "CPU が考え中…"}
      </div>
      <div className="mx-auto grid w-full max-w-[300px] grid-cols-3 gap-2">
        {board.map((v, i) => (
          <button key={i} disabled={over || !!v || turn !== "○"} onClick={() => tap(i)}
            className={`flex h-20 items-center justify-center rounded-lg text-4xl font-bold ${v === "○" ? "bg-sky-700" : v === "×" ? "bg-rose-800" : "bg-slate-700"} disabled:opacity-90`}>
            {v ?? ""}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN} onClick={() => reset()}>リセット</button>
        <button className={BTN2} onClick={() => { const f = !playerFirst; setPlayerFirst(f); reset(f); }}>先手：{playerFirst ? "あなた" : "CPU"}（切替）</button>
        <span className="text-sm text-slate-300">勝 {stats.w}／負 {stats.l}／分 {stats.d}</span>
      </div>
    </div>
  );
}

/* ================= 3. ドット＆ボックス ================= */
// h: 4 rows x 3 (idx r*3+c), v: 3 rows x 4 (idx r*4+c), box: 3x3 (idx r*3+c)
function boxComplete(h: boolean[], v: boolean[], r: number, c: number): boolean {
  return h[r * 3 + c] && h[(r + 1) * 3 + c] && v[r * 4 + c] && v[r * 4 + c + 1];
}
function edgesOfBox(r: number, c: number): { type: "h" | "v"; idx: number }[] {
  return [
    { type: "h", idx: r * 3 + c }, { type: "h", idx: (r + 1) * 3 + c },
    { type: "v", idx: r * 4 + c }, { type: "v", idx: r * 4 + c + 1 },
  ];
}
export function DotsBoxesApp() {
  const [h, setH] = useState<boolean[]>(Array(12).fill(false));
  const [v, setV] = useState<boolean[]>(Array(12).fill(false));
  const [owners, setOwners] = useState<(string | null)[]>(Array(9).fill(null));
  const [turn, setTurn] = useState<"P" | "C">("P");
  const [started, setStarted] = useState(false);
  const total = h.filter(Boolean).length + v.filter(Boolean).length;
  const over = total >= 24;
  const pScore = owners.filter((o) => o === "P").length;
  const cScore = owners.filter((o) => o === "C").length;

  const applyMove = (type: "h" | "v", idx: number, who: "P" | "C", curH: boolean[], curV: boolean[], curOwners: (string | null)[]) => {
    const nh = [...curH]; const nv = [...curV];
    if (type === "h") { if (nh[idx]) return; nh[idx] = true; } else { if (nv[idx]) return; nv[idx] = true; }
    const no = [...curOwners];
    let gained = false;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const bi = r * 3 + c;
      if (!no[bi] && boxComplete(nh, nv, r, c)) { no[bi] = who; gained = true; }
    }
    setH(nh); setV(nv); setOwners(no);
    beep(gained ? 800 : 440, 0.12, "sine", 0.12);
    if (!gained) setTurn(who === "P" ? "C" : "P");
  };

  useEffect(() => {
    if (!started || over || turn !== "C") return;
    const t = window.setTimeout(() => {
      // find completing edge
      const all: { type: "h" | "v"; idx: number }[] = [];
      h.forEach((used, i) => { if (!used) all.push({ type: "h", idx: i }); });
      v.forEach((used, i) => { if (!used) all.push({ type: "v", idx: i }); });
      if (!all.length) return;
      let choice: { type: "h" | "v"; idx: number } | null = null;
      for (const e of all) {
        const nh = [...h]; const nv = [...v];
        if (e.type === "h") nh[e.idx] = true; else nv[e.idx] = true;
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          if (!owners[r * 3 + c] && boxComplete(nh, nv, r, c)) choice = e;
        }
        if (choice) break;
      }
      if (!choice) {
        const safe = all.filter((e) => {
          const nh = [...h]; const nv = [...v];
          if (e.type === "h") nh[e.idx] = true; else nv[e.idx] = true;
          for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
            if (owners[r * 3 + c]) continue;
            const cnt = edgesOfBox(r, c).filter((be) => (be.type === "h" ? nh[be.idx] : nv[be.idx])).length;
            if (cnt === 3) return false;
          }
          return true;
        });
        const pool = safe.length ? safe : all;
        choice = pool[Math.floor(Math.random() * pool.length)];
      }
      if (choice) applyMove(choice.type, choice.idx, "C", h, v, owners);
    }, 550);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, h, v, owners, started, over]);

  const reset = () => {
    setH(Array(12).fill(false)); setV(Array(12).fill(false)); setOwners(Array(9).fill(null)); setTurn("P"); setStarted(true);
  };
  const edgeBtn = (type: "h" | "v", idx: number) => {
    const used = type === "h" ? h[idx] : v[idx];
    // 線の見た目は16pxのまま、当たり判定だけ36pxに広げる（透明な拡張レイヤー経由でボタンがクリックを受ける）。
    // 盤面ジオメトリを基盤の最小高さ40pxで崩さないため、盤面側に tap-dense を付けている。
    return (
      <button key={`${type}${idx}`} disabled={!started || over || used || turn !== "P"}
        onClick={() => applyMove(type, idx, "P", h, v, owners)}
        className={`group relative ${type === "h" ? "h-4 w-16" : "h-16 w-4"} disabled:opacity-90`}>
        {type === "h" ? (
          <span className="absolute left-0 right-0 top-1/2 flex h-9 -translate-y-1/2 items-center">
            <span className={`h-4 w-full rounded ${used ? "bg-amber-300" : "bg-slate-600 group-hover:bg-sky-500"}`} />
          </span>
        ) : (
          <span className="absolute bottom-0 left-1/2 top-0 flex w-9 -translate-x-1/2 justify-center">
            <span className={`h-full w-4 rounded ${used ? "bg-amber-300" : "bg-slate-600 group-hover:bg-sky-500"}`} />
          </span>
        )}
      </button>
    );
  };
  return (
    <div className={ROOT}>
      <div className={H}>🔲 ドット＆ボックス</div>
      <p className="text-sm text-slate-400">辺をタップして線を引き、箱を完成させた人がその箱を獲得＋もう一度引けます。3×3 の箱を取り合います。</p>
      {!started && <p className="text-amber-300 text-sm">まず「ゲーム開始」を押してください。</p>}
      <div className="text-sm">あなた：{pScore} 箱／CPU：{cScore} 箱　{over ? (pScore > cScore ? "🎉 あなたの勝ち！" : pScore < cScore ? "CPU の勝ち…" : "引き分け") : started ? (turn === "P" ? "あなたの番" : "CPU の番…") : ""}</div>
      <div className="tap-dense mx-auto flex flex-col items-center gap-0">
        {Array.from({ length: 4 }, (_, r) => (
          <div key={r} className="flex flex-col items-center">
            <div className="flex items-center gap-0">
              {Array.from({ length: 3 }, (_, c) => (
                <div key={c} className="flex items-center">
                  <span className="h-4 w-4 rounded-full bg-slate-200" />
                  {edgeBtn("h", r * 3 + c)}
                </div>
              ))}
              <span className="h-4 w-4 rounded-full bg-slate-200" />
            </div>
            {r < 3 && (
              <div className="flex items-center">
                {Array.from({ length: 3 }, (_, c) => (
                  <div key={c} className="flex items-center">
                    {edgeBtn("v", r * 4 + c)}
                    <span className={`flex h-16 w-16 items-center justify-center text-lg font-bold ${owners[r * 3 + c] === "P" ? "bg-sky-700" : owners[r * 3 + c] === "C" ? "bg-rose-800" : "bg-slate-800"}`}>
                      {owners[r * 3 + c] === "P" ? "○" : owners[r * 3 + c] === "C" ? "×" : ""}
                    </span>
                  </div>
                ))}
                {edgeBtn("v", r * 4 + 3)}
              </div>
            )}
          </div>
        ))}
      </div>
      <div><button className={BTN} onClick={reset}>{started ? "リセット" : "ゲーム開始"}</button></div>
    </div>
  );
}

/* ================= 4. ウォー ================= */
type WarCard = { rank: number; suit: string };
function warDeck(): WarCard[] {
  const suits = ["♠", "♥", "♦", "♣"];
  const d: WarCard[] = [];
  for (const s of suits) for (let r = 2; r <= 14; r++) d.push({ rank: r, suit: s });
  return d.sort(() => Math.random() - 0.5);
}
function rankLabel(r: number): string { return r === 14 ? "A" : r === 13 ? "K" : r === 12 ? "Q" : r === 11 ? "J" : String(r); }
export function WarApp() {
  const [init] = useState(() => warDeck());
  const [player, setPlayer] = useState<WarCard[]>(init.slice(0, 26));
  const [cpu, setCpu] = useState<WarCard[]>(init.slice(26));
  const [field, setField] = useState<{ p: WarCard | null; c: WarCard | null }>({ p: null, c: null });
  const [msg, setMsg] = useState("「カードを出す」で対決！数字が大きい方が場のカードを全部取ります。同数は戦争（追加でめくります）。");
  const [auto, setAuto] = useState(false);
  const [stats, setStats] = useLocal("webos.games4.war.stats", { w: 0, l: 0 });
  const counted = useRef(false);
  const over = player.length === 0 || cpu.length === 0;
  const winnerText = player.length === 0 && cpu.length === 0 ? "引き分け" : cpu.length === 0 ? "🎉 あなたの勝ち！" : player.length === 0 ? "CPU の勝ち…" : "";

  const battleRef = useRef<() => void>(() => {});
  const battle = () => {
    if (over) return;
    const p = [...player]; const c = [...cpu]; const pot: WarCard[] = [];
    let pm: WarCard | undefined; let cm: WarCard | undefined;
    let result = "";
    for (let round = 0; round < 30; round++) {
      pm = p.shift(); cm = c.shift();
      if (!pm || !cm) break;
      pot.push(pm, cm);
      if (pm.rank > cm.rank) { p.push(...pot.sort(() => Math.random() - 0.5)); result = `あなたの ${rankLabel(pm.rank)} が勝利！${pot.length} 枚ゲット`; beep(700, 0.15, "sine", 0.14); break; }
      if (cm.rank > pm.rank) { c.push(...pot.sort(() => Math.random() - 0.5)); result = `CPU の ${rankLabel(cm.rank)} が勝利…${pot.length} 枚取られた`; beep(220, 0.2, "sine", 0.12); break; }
      result = "同数！戦争です…";
      // war: each puts 1 face-down if available
      const pd = p.shift(); const cd = c.shift();
      if (pd) pot.push(pd);
      if (cd) pot.push(cd);
      if (!p.length || !c.length) break;
    }
    setField({ p: pm ?? null, c: cm ?? null });
    setPlayer(p); setCpu(c);
    setMsg(result || "対決！");
  };
  battleRef.current = battle;

  useEffect(() => {
    if (over && !counted.current && (player.length + cpu.length) > 0) {
      counted.current = true;
      if (cpu.length === 0 && player.length > 0) setStats((s) => ({ ...s, w: s.w + 1 }));
      else if (player.length === 0 && cpu.length > 0) setStats((s) => ({ ...s, l: s.l + 1 }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  useEffect(() => {
    if (!auto || over) return;
    const id = window.setInterval(() => battleRef.current(), 700);
    return () => window.clearInterval(id);
  }, [auto, over]);

  const reset = () => {
    const d = warDeck();
    counted.current = false;
    setPlayer(d.slice(0, 26)); setCpu(d.slice(26)); setField({ p: null, c: null }); setAuto(false);
    setMsg("シャッフルしました。「カードを出す」で対決！");
  };
  const cardView = (card: WarCard | null, label: string) => (
    <div className="flex flex-col items-center gap-1">
      <span className="text-xs text-slate-400">{label}</span>
      <div className={`flex h-24 w-16 items-center justify-center rounded-lg text-2xl font-bold ${card ? "bg-slate-100 text-slate-900" : "bg-slate-700 text-slate-500"}`}>
        {card ? `${rankLabel(card.rank)}${card.suit}` : "?"}
      </div>
    </div>
  );
  return (
    <div className={ROOT}>
      <div className={H}>⚔️ ウォー（カード戦争）</div>
      <p className="text-sm text-slate-300">{msg}</p>
      <div className="flex items-center justify-center gap-6">
        {cardView(field.p, `あなた（山札 ${player.length} 枚）`)}
        <span className="text-xl font-bold">VS</span>
        {cardView(field.c, `CPU（山札 ${cpu.length} 枚）`)}
      </div>
      {over && <div className="text-center text-xl text-amber-300">{winnerText}（通算 {stats.w} 勝 {stats.l} 敗）</div>}
      <div className="flex flex-wrap gap-2">
        <button className={BTN} disabled={over} onClick={battle}>カードを出す</button>
        <button className={auto ? BTN : BTN2} disabled={over} onClick={() => setAuto((a) => !a)}>自動：{auto ? "ON" : "OFF"}</button>
        <button className={BTN2} onClick={reset}>最初から</button>
      </div>
    </div>
  );
}

/* ================= 5. バカラ ================= */
function bacCard(): { label: string; val: number } {
  const r = Math.floor(Math.random() * 13) + 1;
  const label = r === 1 ? "A" : r === 11 ? "J" : r === 12 ? "Q" : r === 13 ? "K" : String(r);
  return { label, val: r >= 10 ? 0 : r };
}
function bacVal(hand: { val: number }[]): number { return hand.reduce((s, c) => s + c.val, 0) % 10; }
export function BaccaratApp() {
  const [credit, setCredit] = useLocal("webos.games4.baccarat.credit", 1000);
  const [betType, setBetType] = useState<"player" | "banker" | "tie">("player");
  const [bet, setBet] = useState(50);
  const [ph, setPh] = useState<{ label: string; val: number }[]>([]);
  const [bh, setBh] = useState<{ label: string; val: number }[]>([]);
  const [msg, setMsg] = useState("賭け先と金額を選んで「配る」を押してください。9に近い方が勝ちです。");
  const deal = () => {
    if (credit < bet) { setMsg("クレジットが足りません。賭け金を下げてください。"); return; }
    const p = [bacCard(), bacCard()]; const b = [bacCard(), bacCard()];
    let pv = bacVal(p); let bv = bacVal(b);
    const natural = pv >= 8 || bv >= 8;
    let pThirdVal = -1;
    if (!natural) {
      if (pv <= 5) { const c = bacCard(); p.push(c); pThirdVal = c.val; pv = bacVal(p); }
      if (pThirdVal === -1) { if (bv <= 5) { b.push(bacCard()); bv = bacVal(b); } }
      else if (bv <= 4 || (bv === 5 && pThirdVal >= 4) || (bv === 6 && (pThirdVal === 6 || pThirdVal === 7))) { b.push(bacCard()); bv = bacVal(b); }
    }
    setPh(p); setBh(b);
    const result = pv > bv ? "player" : bv > pv ? "banker" : "tie";
    let delta = -bet;
    if (result === betType) delta = betType === "tie" ? bet * 8 : betType === "banker" ? Math.floor(bet * 0.95) : bet;
    else if (result === "tie") delta = 0;
    setCredit((cr: number) => cr + delta);
    beep(delta > 0 ? 880 : delta < 0 ? 200 : 440, 0.2, "sine", 0.15);
    setMsg(`プレイヤー ${pv} vs バンカー ${bv} → ${result === "tie" ? "引き分け" : result === "player" ? "プレイヤー勝ち" : "バンカー勝ち"}。${delta > 0 ? `+${delta} クレジット！` : delta < 0 ? `${delta} クレジット…` : "賭け金は戻ります"}`);
  };
  const handView = (hand: { label: string; val: number }[], title: string) => (
    <div className="flex-1 rounded-lg bg-slate-800 p-3">
      <div className="mb-2 text-sm text-slate-400">{title}（合計 {hand.length ? bacVal(hand) : "-"}）</div>
      <div className="flex gap-2">{hand.length ? hand.map((c, i) => <span key={i} className="flex h-16 w-11 items-center justify-center rounded bg-slate-100 text-lg font-bold text-slate-900">{c.label}</span>) : <span className="text-slate-500">未配布</span>}</div>
    </div>
  );
  return (
    <div className={ROOT}>
      <div className={H}>🃏 バカラ</div>
      <p className="text-sm text-slate-300">{msg}</p>
      <div className="text-lg">クレジット：<b>{credit}</b></div>
      <div className="phone-stack flex gap-2">{handView(ph, "プレイヤー")}{handView(bh, "バンカー")}</div>
      <div className="flex flex-wrap gap-2">
        {(["player", "banker", "tie"] as const).map((t) => (
          <button key={t} className={betType === t ? BTN : BTN2} onClick={() => setBetType(t)}>{t === "player" ? "プレイヤー勝ち (1倍)" : t === "banker" ? "バンカー勝ち (0.95倍)" : "引き分け (8倍)"}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {[10, 50, 100, 500].map((a) => <button key={a} className={bet === a ? BTN : BTN2} onClick={() => setBet(a)}>{a}</button>)}
        <button className={BTN} disabled={credit <= 0} onClick={deal}>配る</button>
        {credit <= 0 && <button className={BTN} onClick={() => { setCredit(1000); setMsg("クレジットを 1000 にリセットしました。"); }}>クレジット再配布（1000）</button>}
      </div>
    </div>
  );
}

/* ================= 6. ルーレット ================= */
const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export function RouletteApp() {
  const [credit, setCredit] = useLocal("webos.games4.roulette.credit", 1000);
  const [betKind, setBetKind] = useState<"red" | "black" | "even" | "odd" | "single">("red");
  const [single, setSingle] = useState(7);
  const [bet, setBet] = useState(50);
  const [last, setLast] = useState<number | null>(null);
  const [history, setHistory] = useState<number[]>([]);
  const [msg, setMsg] = useState("賭け方を選んで「回す」を押してください（欧州式 0〜36）。");
  const spin = () => {
    if (credit < bet) { setMsg("クレジットが足りません。"); return; }
    const n = Math.floor(Math.random() * 37);
    setLast(n);
    setHistory((hst) => [n, ...hst].slice(0, 5));
    let win = false; let mult = 1;
    if (betKind === "red") win = REDS.has(n);
    else if (betKind === "black") win = n !== 0 && !REDS.has(n);
    else if (betKind === "even") win = n !== 0 && n % 2 === 0;
    else if (betKind === "odd") win = n % 2 === 1;
    else { win = n === single; mult = 35; }
    const delta = win ? bet * mult : -bet;
    setCredit((c: number) => c + delta);
    beep(win ? 900 : 220, 0.2, "sine", 0.15);
    setMsg(`出目は ${n}（${n === 0 ? "緑" : REDS.has(n) ? "赤" : "黒"}）→ ${win ? `当選！ +${delta}` : `はずれ ${delta}`}`);
  };
  return (
    <div className={ROOT}>
      <div className={H}>🎡 ルーレット</div>
      <p className="text-sm text-slate-300">{msg}</p>
      <div className="flex items-center gap-3">
        <div className={`flex h-20 w-20 items-center justify-center rounded-full text-3xl font-bold ${last === null ? "bg-slate-700" : last === 0 ? "bg-emerald-600" : REDS.has(last) ? "bg-rose-600" : "bg-slate-900 ring-1 ring-slate-500"}`}>{last ?? "?"}</div>
        <div>
          <div className="text-lg">クレジット：<b>{credit}</b></div>
          <div className="text-sm text-slate-400">履歴（直近5件）：{history.length ? history.join(" / ") : "なし"}</div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {([["red", "赤 (1倍)"], ["black", "黒 (1倍)"], ["even", "偶数 (1倍)"], ["odd", "奇数 (1倍)"], ["single", "数字単体 (35倍)"]] as const).map(([k, label]) => (
          <button key={k} className={betKind === k ? BTN : BTN2} onClick={() => setBetKind(k)}>{label}</button>
        ))}
        {betKind === "single" && (
          <select value={single} onChange={(e) => setSingle(parseInt(e.target.value))} className="rounded bg-slate-900 px-2 py-1.5 text-sm ring-1 ring-slate-700">
            {Array.from({ length: 37 }, (_, i) => <option key={i} value={i}>{i}</option>)}
          </select>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {[10, 50, 100, 500].map((a) => <button key={a} className={bet === a ? BTN : BTN2} onClick={() => setBet(a)}>{a}</button>)}
        <button className={BTN} disabled={credit <= 0} onClick={spin}>回す</button>
        {credit <= 0 && <button className={BTN} onClick={() => { setCredit(1000); setMsg("クレジットを 1000 にリセットしました。"); }}>リセット（1000）</button>}
      </div>
    </div>
  );
}

/* ================= 7. ヨットダイス ================= */
type YachtCat = { id: string; name: string; score: (d: number[]) => number };
function yachtCats(): YachtCat[] {
  const counts = (d: number[]) => { const c = Array(7).fill(0) as number[]; d.forEach((x) => c[x]++); return c; };
  const sum = (d: number[]) => d.reduce((a, b) => a + b, 0);
  const ofKind = (d: number[], n: number) => { const c = counts(d); for (let f = 6; f >= 1; f--) if (c[f] >= n) return f * n; return 0; };
  return [
    { id: "pair", name: "ワンペア", score: (d) => ofKind(d, 2) },
    { id: "twopair", name: "ツーペア", score: (d) => { const c = counts(d); const pairs = [6, 5, 4, 3, 2, 1].filter((f) => c[f] >= 2); return pairs.length >= 2 ? pairs[0] * 2 + pairs[1] * 2 : 0; } },
    { id: "three", name: "スリーカード", score: (d) => ofKind(d, 3) },
    { id: "four", name: "フォーカード", score: (d) => ofKind(d, 4) },
    { id: "full", name: "フルハウス (25)", score: (d) => { const c = counts(d); return c.includes(3) && c.includes(2) ? 25 : 0; } },
    { id: "small", name: "小ストレート (30)", score: (d) => { const s = new Set(d); return [[1, 2, 3, 4], [2, 3, 4, 5], [3, 4, 5, 6]].some((sq) => sq.every((x) => s.has(x))) ? 30 : 0; } },
    { id: "large", name: "大ストレート (40)", score: (d) => { const s = [...d].sort().join(""); return s === "12345" || s === "23456" ? 40 : 0; } },
    { id: "yacht", name: "ヨット (50)", score: (d) => (d.every((x) => x === d[0]) ? 50 : 0) },
    { id: "chance", name: "チャンス（合計）", score: sum },
  ];
}
const YACHT_CATS = yachtCats();
const DICE_FACE = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
export function YachtApp() {
  const [dice, setDice] = useState<number[]>([1, 1, 1, 1, 1]);
  const [keep, setKeep] = useState<boolean[]>(Array(5).fill(false));
  const [rollsLeft, setRollsLeft] = useState(3);
  const [round, setRound] = useState(1);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [best, setBest] = useLocal("webos.games4.yacht.best", 0);
  const [msg, setMsg] = useState("「振る」でダイスを振り（最大3回、タップでキープ）、役を選んで得点を確定してください。全5ラウンドです。");
  const total = Object.values(scores).reduce((a, b) => a + b, 0);
  const gameOver = round > 5;
  const rolled = rollsLeft < 3;

  useEffect(() => { if (gameOver) setBest((b: number) => Math.max(b, total)); }, [gameOver, total, setBest]);

  const roll = () => {
    if (gameOver || rollsLeft <= 0) return;
    setDice((d) => d.map((x, i) => (keep[i] ? x : Math.floor(Math.random() * 6) + 1)));
    setRollsLeft((r) => r - 1);
    beep(500, 0.1, "square", 0.1);
  };
  const pick = (cat: YachtCat) => {
    if (!rolled || scores[cat.id] !== undefined || gameOver) return;
    const pts = cat.score(dice);
    setScores((s) => ({ ...s, [cat.id]: pts }));
    beep(pts > 0 ? 800 : 240, 0.18, "sine", 0.14);
    setMsg(`${cat.name} で ${pts} 点！`);
    setRound((r) => r + 1);
    setRollsLeft(3);
    setKeep(Array(5).fill(false));
    setDice([1, 1, 1, 1, 1]);
  };
  const reset = () => { setScores({}); setRound(1); setRollsLeft(3); setKeep(Array(5).fill(false)); setDice([1, 1, 1, 1, 1]); setMsg("新しいゲーム！「振る」から始めてください。"); };
  return (
    <div className={ROOT}>
      <div className={H}>🎲 ヨットダイス</div>
      <p className="text-sm text-slate-300">{msg}</p>
      <div className="text-sm">ラウンド：{Math.min(round, 5)}/5／合計：<b>{total}</b> 点／ベスト：{best}</div>
      {gameOver ? (
        <div className="text-xl text-amber-300">🏁 終了！合計 {total} 点でした</div>
      ) : (
        <>
          <div className="flex gap-2">
            {dice.map((d, i) => (
              <button key={i} disabled={!rolled} onClick={() => setKeep((k) => k.map((x, j) => (j === i ? !x : x)))}
                className={`flex h-16 w-14 flex-col items-center justify-center rounded-lg text-3xl ${keep[i] ? "bg-amber-500 text-slate-900" : "bg-slate-700"} disabled:opacity-70`}>
                {DICE_FACE[d]}<span className="text-[10px]">{keep[i] ? "キープ" : ""}</span>
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button className={BTN} disabled={rollsLeft <= 0} onClick={roll}>振る（残り {rollsLeft} 回）</button>
            <span className="text-xs text-slate-400">ダイスをタップでキープ／解除</span>
          </div>
        </>
      )}
      <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
        {YACHT_CATS.map((cat) => {
          const used = scores[cat.id] !== undefined;
          return (
            <button key={cat.id} disabled={used || !rolled || gameOver} onClick={() => pick(cat)}
              className={`rounded px-2 py-1.5 text-left text-sm ${used ? "bg-slate-800 text-slate-500" : "bg-slate-700 hover:bg-slate-600"}`}>
              {cat.name}：{used ? `${scores[cat.id]} 点` : rolled ? `見込み ${cat.score(dice)} 点` : "-"}
            </button>
          );
        })}
      </div>
      <div><button className={BTN2} onClick={reset}>最初から</button></div>
    </div>
  );
}

/* ================= 8. シューティング ================= */
type Rock = { x: number; y: number; r: number; vy: number };
type Bullet = { x: number; y: number };
export function ShooterApp() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ px: 180, bullets: [] as Bullet[], rocks: [] as Rock[], frame: 0, score: 0, lives: 3, running: false, over: false });
  const rafRef = useRef(0);
  const [hud, setHud] = useState({ score: 0, lives: 3 });
  const [running, setRunning] = useState(false);
  const [over, setOver] = useState(false);
  const [started, setStarted] = useState(false);
  const [best, setBest] = useLocal("webos.games4.shooter.best", 0);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const loop = () => {
      const s = stateRef.current;
      if (s.running && !s.over) {
        s.frame++;
        if (s.frame % 14 === 0) s.bullets.push({ x: s.px, y: 440 });
        if (s.frame % 45 === 0) s.rocks.push({ x: 20 + Math.random() * 320, y: -20, r: 12 + Math.random() * 10, vy: 1.2 + Math.random() * 1.6 + s.score / 500 });
        s.bullets = s.bullets.map((b) => ({ ...b, y: b.y - 7 })).filter((b) => b.y > -10);
        s.rocks = s.rocks.map((r) => ({ ...r, y: r.y + r.vy }));
        // collisions bullet-rock
        const deadRocks = new Set<number>(); const deadBullets = new Set<number>();
        s.rocks.forEach((r, ri) => s.bullets.forEach((b, bi) => {
          if (Math.abs(b.x - r.x) < r.r + 4 && Math.abs(b.y - r.y) < r.r + 6) { deadRocks.add(ri); deadBullets.add(bi); }
        }));
        if (deadRocks.size) { s.score += deadRocks.size * 10; beep(900, 0.06, "square", 0.06); }
        s.rocks = s.rocks.filter((_, i) => !deadRocks.has(i));
        s.bullets = s.bullets.filter((_, i) => !deadBullets.has(i));
        // rock hits player or bottom
        const hitIdx = s.rocks.findIndex((r) => (Math.abs(r.x - s.px) < r.r + 14 && r.y > 420) || r.y - r.r > 480);
        if (hitIdx >= 0) {
          s.rocks.splice(hitIdx, 1);
          s.lives--;
          beep(160, 0.3, "sawtooth", 0.18);
          if (s.lives <= 0) { s.over = true; s.running = false; setOver(true); setRunning(false); setBest((b: number) => Math.max(b, s.score)); }
        }
        setHud({ score: s.score, lives: Math.max(0, s.lives) });
      }
      // draw
      ctx.fillStyle = "#0f172a"; ctx.fillRect(0, 0, 360, 480);
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath(); ctx.moveTo(s.px, 430); ctx.lineTo(s.px - 14, 462); ctx.lineTo(s.px + 14, 462); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#facc15";
      s.bullets.forEach((b) => ctx.fillRect(b.x - 2, b.y - 6, 4, 10));
      ctx.fillStyle = "#f97316";
      s.rocks.forEach((r) => { ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.fill(); });
      if (s.over) { ctx.fillStyle = "#f8fafc"; ctx.font = "bold 26px sans-serif"; ctx.textAlign = "center"; ctx.fillText("GAME OVER", 180, 240); }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [setBest]);

  const start = () => {
    stateRef.current = { px: 180, bullets: [], rocks: [], frame: 0, score: 0, lives: 3, running: true, over: false };
    setHud({ score: 0, lives: 3 }); setOver(false); setRunning(true); setStarted(true);
  };
  const togglePause = () => {
    const s = stateRef.current;
    if (s.over) return;
    s.running = !s.running;
    setRunning(s.running);
  };
  const move = (dx: number) => { const s = stateRef.current; s.px = Math.max(16, Math.min(344, s.px + dx)); };
  const onPointer = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    stateRef.current.px = Math.max(16, Math.min(344, ((e.clientX - rect.left) / rect.width) * 360));
  };
  return (
    <div className={ROOT}>
      <div className={H}>🚀 シューティング</div>
      <p className="text-sm text-slate-400">自機は自動連射。←→ボタンかキャンバスをドラッグ／タッチして移動し、隕石を撃ち落とそう。当たるか下端に届くと残機減。</p>
      <div className="text-sm">スコア：<b>{hud.score}</b>／残機：{"❤️".repeat(hud.lives) || "0"}／ベスト：{best}</div>
      <canvas ref={canvasRef} width={360} height={480} className="mx-auto w-full max-w-[360px] touch-none rounded-lg bg-slate-900"
        onPointerDown={onPointer} onPointerMove={(e) => { if (e.buttons) onPointer(e); }} />
      {!started && <p className="text-center text-amber-300 text-sm">「スタート」を押して開始してください</p>}
      {over && <div className="text-center text-xl text-rose-300">ゲームオーバー！スコア {hud.score}</div>}
      <div className="flex items-center justify-center gap-2">
        <button className={BTN2} onPointerDown={() => move(-28)}>◀ 左</button>
        <button className={BTN} onClick={start}>{started && !over ? "リスタート" : "スタート"}</button>
        <button className={BTN2} disabled={!started || over} onClick={togglePause}>{running ? "一時停止" : "再開"}</button>
        <button className={BTN2} onPointerDown={() => move(28)}>右 ▶</button>
      </div>
    </div>
  );
}

/* ================= 9. ストループテスト ================= */
const STROOP_COLORS = [
  { name: "あか", css: "#ef4444", bg: "bg-red-500" },
  { name: "あお", css: "#3b82f6", bg: "bg-blue-500" },
  { name: "みどり", css: "#22c55e", bg: "bg-green-500" },
  { name: "きいろ", css: "#eab308", bg: "bg-yellow-500" },
];
function stroopQuestion(): { word: number; ink: number } {
  const word = Math.floor(Math.random() * 4);
  let ink = Math.floor(Math.random() * 4);
  if (Math.random() < 0.75) { while (ink === word) ink = Math.floor(Math.random() * 4); }
  return { word, ink };
}
export function StroopApp() {
  const [phase, setPhase] = useState<"idle" | "playing" | "done">("idle");
  const [q, setQ] = useState(() => stroopQuestion());
  const [score, setScore] = useState(0);
  const [tries, setTries] = useState(0);
  const [timeLeft, setTimeLeft] = useState(30);
  const [feedback, setFeedback] = useState("単語の意味ではなく「文字の色」を答えてください。30秒で何問正解できるか挑戦！");
  const [best, setBest] = useLocal("webos.games4.stroop.best", 0);

  useEffect(() => {
    if (phase !== "playing") return;
    const id = window.setInterval(() => setTimeLeft((t) => Math.max(0, t - 1)), 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => { if (phase === "playing" && timeLeft === 0) setPhase("done"); }, [phase, timeLeft]);

  useEffect(() => { if (phase === "done") setBest((b: number) => Math.max(b, score)); }, [phase, score, setBest]);

  const start = () => { setScore(0); setTries(0); setTimeLeft(30); setQ(stroopQuestion()); setPhase("playing"); setFeedback("文字の色はどれ？"); };
  const answer = (i: number) => {
    if (phase !== "playing") return;
    setTries((t) => t + 1);
    if (i === q.ink) { setScore((s) => s + 1); setFeedback("⭕ 正解！"); beep(800, 0.12, "sine", 0.14); }
    else { setFeedback(`❌ 残念…正解は「${STROOP_COLORS[q.ink].name}」でした`); beep(200, 0.2, "sawtooth", 0.12); }
    setQ(stroopQuestion());
  };
  return (
    <div className={ROOT}>
      <div className={H}>🎨 ストループテスト</div>
      <p className="text-sm text-slate-300">{feedback}</p>
      <div className="text-sm">残り時間：{timeLeft} 秒／正解：{score}／回答：{tries}／ベスト：{best}</div>
      {phase === "idle" && <p className="text-amber-300 text-sm">準備ができたら「スタート」を押してください。</p>}
      {phase === "done" && <div className="text-xl text-amber-300">🏁 終了！{tries} 問中 {score} 問正解でした</div>}
      <div className="flex h-32 items-center justify-center rounded-lg bg-slate-800">
        <span className="text-6xl font-bold" style={{ color: STROOP_COLORS[q.ink].css }}>{STROOP_COLORS[q.word].name}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STROOP_COLORS.map((c, i) => (
          <button key={c.name} disabled={phase !== "playing"} onClick={() => answer(i)} className={`${c.bg} rounded-lg py-3 font-bold text-white disabled:opacity-50`}>
            {c.name}
          </button>
        ))}
      </div>
      <div><button className={BTN} onClick={start}>{phase === "playing" ? "最初から" : "スタート"}</button></div>
    </div>
  );
}
