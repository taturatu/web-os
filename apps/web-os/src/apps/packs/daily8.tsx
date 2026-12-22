import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily8";
import { I18nText } from "../../components/I18nText";

/* ---------- daily8 共通の小さな部品（daily7 と同型） ---------- */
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
function DownloadBtn({ text, filename, label }: { text: string; filename: string; label: string }) {
  return (
    <button
      className={BTN2}
      onClick={() => {
        try {
          const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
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
function FileLoadBtn({ onText }: { onText: (text: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept=".csv,.txt,text/csv,text/plain"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          f.text().then((txt) => onText(txt)).catch(() => { /* unreadable file */ });
        }}
      />
      <button className={BTN2} onClick={() => ref.current?.click()}><LucideGlyph name="file-text" size={13} /> {t("CSVを取り込む")}</button>
    </>
  );
}
function csvCell(v: unknown): string {
  return `"${String(v ?? "").replaceAll('"', '""')}"`;
}
/** 簡易CSVパーサ（引用符・カンマ・改行内のカンマに対応） */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false;
      } else cell += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

/* ---------------- スコアキーパー ---------------- */
export interface SKPlayer { id: number; name: string; scores: number[] }
export function ScorekeeperApp() {
  const [players, setPlayers] = useLocal<SKPlayer[]>("webos.scorekeeper.players.v1", []);
  const [target, setTarget] = useLocal<number>("webos.scorekeeper.target.v1", 100);
  const [newName, setNewName] = useState("");
  // ラウンド入力中の下書きは端末に保存する（アプリを閉じたり再読み込みしても入力途中の点数が消えない。記録・取り消し時は既存処理が {} に戻すので下書きも消える）
  const [inputs, setInputs] = useLocal<Record<number, string>>("webos.scorekeeper.inputs.v1", {});
  const [editRound, setEditRound] = useState<number | null>(null);
  const [editVals, setEditVals] = useState<Record<number, string>>({});
  const [editNameId, setEditNameId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [historyDesc, setHistoryDesc] = useState(false);
  const [bulkScore, setBulkScore] = useState("");
  const [rankOrder, setRankOrder] = useState(true);
  const [skImportText, setSkImportText] = useState("");
  const [skImportMsg, setSkImportMsg] = useState("");
  const [skQuery, setSkQuery] = useState("");
  const [focusRound, setFocusRound] = useState<number | null>(null);
  const [deletedPlayer, setDeletedPlayer] = useState<{ player: SKPlayer; index: number } | null>(null);
  const [resetSnapshot, setResetSnapshot] = useState<SKPlayer[] | null>(null);
  const [deletedRound, setDeletedRound] = useState<{ scores: number[]; index: number } | null>(null);
  const [addPlayerMsg, setAddPlayerMsg] = useState("");
  const [timerSec, setTimerSec] = useState(0);
  const [timerRun, setTimerRun] = useState(false);
  const [timerLaps, setTimerLaps] = useState<number[]>([]);
  // ONのときはラウンドを記録した時点でタイマー（ラップ含む）を自動でリセットし、次のラウンドの計測をすぐ始められるようにする
  const [timerAutoReset, setTimerAutoReset] = useState(false);
  // カウントダウンモード：trueのときはタイマーが残り時間として減っていき、0で自動停止する（制限時間のあるラウンド用。通常のカウントアップとは別モード）
  const [timerDown, setTimerDown] = useState(false);

  // ラウンド用ストップウォッチ：実行中だけ1秒ごとに進める（リセットで停止して0に戻る）。カウントダウン時は減らしていき、0になったら自動で止める
  useEffect(() => {
    if (!timerRun) return;
    if (timerDown && timerSec === 0) { setTimerRun(false); return; }
    const id = setInterval(() => setTimerSec((s) => (timerDown ? Math.max(0, s - 1) : s + 1)), 1000);
    return () => clearInterval(id);
  }, [timerRun, timerDown, timerSec]);
  const startCountdown = (sec: number) => {
    // プリセット時間からカウントダウンを開始する（ラップはカウントアップ専用なので消す）
    setTimerDown(true);
    setTimerSec(sec);
    setTimerLaps([]);
    setTimerRun(true);
  };
  const fmtTimer = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const timerText = fmtTimer(timerSec);
  // ラップの区間時間（前ラップからの差分。1本目は開始からの時間）と、その最速ラップの位置
  const lapSplits = timerLaps.map((lap, ix) => lap - (timerLaps[ix - 1] ?? 0));
  const fastestLapIx = lapSplits.length >= 2 ? lapSplits.indexOf(Math.min(...lapSplits)) : -1;

  const rounds = useMemo(() => Math.max(0, ...players.map((p) => p.scores.length)), [players]);
  const totals = useMemo(() => players.map((p) => ({ ...p, total: p.scores.reduce((s, v) => s + v, 0) })), [players]);
  const ranked = useMemo(() => [...totals].sort((a, b) => b.total - a.total), [totals]);
  const leader = ranked[0] ?? null;
  const displayPlayers = rankOrder ? ranked : totals;
  // プレイヤー名で表示だけを絞り込む（順位・合計の計算は全員のまま。「表示中をコピー」もこの絞り込みに従う）
  const skQ = skQuery.trim().toLowerCase();
  const visiblePlayers = skQ ? displayPlayers.filter((p) => p.name.toLowerCase().includes(skQ)) : displayPlayers;
  const winner = target > 0 ? ranked.find((p) => p.total >= target) ?? null : null;
  // 全員の合計が最も大きいラウンド（履歴内でジャンプ先にする）
  const bestRoundIx = useMemo(() => {
    if (rounds === 0 || players.length === 0) return -1;
    let bi = 0;
    let bs = -Infinity;
    for (let r = 0; r < rounds; r++) {
      const s = players.reduce((sum, p) => sum + (p.scores[r] ?? 0), 0);
      if (s > bs) { bs = s; bi = r; }
    }
    return bi;
  }, [players, rounds]);
  const jumpToBestRound = () => {
    if (bestRoundIx < 0) return;
    setFocusRound(bestRoundIx);
    requestAnimationFrame(() => {
      document.getElementById(`sk-round-${bestRoundIx}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  };
  const sortPlayersByName = () => {
    // 表示だけの順位順／登録順トグルとは別に、登録順そのものを名前順へ並べ替える（登録順表示に切り替えて結果を見せる）
    setPlayers((p) => [...p].sort((a, b) => a.name.localeCompare(b.name, "ja")));
    setRankOrder(false);
  };

  const addPlayer = () => {
    if (!newName.trim() || players.length >= 8) return;
    // CSV取り込みと同じく、同じ名前（大文字小文字は同一視）のプレイヤーは追加しない（順位表示が紛らわしくなるため）
    if (players.some((p) => p.name.trim().toLowerCase() === newName.trim().toLowerCase())) {
      setAddPlayerMsg(t("同じ名前のプレイヤーは取り込みません。"));
      return;
    }
    setAddPlayerMsg("");
    const pad = rounds;
    setPlayers((p) => [...p, { id: Date.now(), name: newName.trim(), scores: Array(pad).fill(0) }]);
    setNewName("");
  };
  const bumpTotal = (id: number, delta: number) => {
    // スコアを直接変えたら、リセット取り消し用の控えは古くなるので破棄する
    setResetSnapshot(null);
    // 最新ラウンドが無ければ1ラウンド目として加算、あれば最新ラウンドに加算
    setPlayers((p) => p.map((pl) => {
      if (pl.id !== id) return pl;
      const scores = pl.scores.length > 0 ? [...pl.scores] : [0];
      scores[scores.length - 1] += delta;
      return { ...pl, scores };
    }));
  };
  const adjustInput = (id: number, delta: number) => {
    // ラウンド入力欄の値をボタンで増減する（入力中の値が空・不正なら0として扱う）
    setInputs((v) => ({ ...v, [id]: String((parseInt(v[id] ?? "0", 10) || 0) + delta) }));
  };
  const commitRound = () => {
    if (players.length === 0) return;
    // 新しいラウンドを記録したら、リセット取り消し用の控えは古くなるので破棄する（取り消しで新しい記録まで消えないように）
    setResetSnapshot(null);
    setPlayers((p) => p.map((pl) => ({ ...pl, scores: [...pl.scores, parseInt(inputs[pl.id] ?? "0", 10) || 0] })));
    setInputs({});
    if (timerAutoReset) { setTimerRun(false); setTimerSec(0); setTimerLaps([]); setTimerDown(false); }
  };
  const resetAllScores = () => {
    // 一括リセットは取り消せるよう、実行前の全員のスコアを控えておく
    if (players.some((p) => p.scores.length > 0)) setResetSnapshot(players.map((p) => ({ ...p, scores: [...p.scores] })));
    setPlayers((p) => p.map((pl) => ({ ...pl, scores: [] })));
    setEditRound(null);
    setDeletedRound(null);
  };
  const undoResetScores = () => {
    if (!resetSnapshot) return;
    setPlayers(resetSnapshot);
    setResetSnapshot(null);
    setEditRound(null);
  };
  const fillFromLastRound = () => {
    if (rounds === 0) return;
    setInputs(Object.fromEntries(players.map((pl) => [pl.id, String(pl.scores[pl.scores.length - 1] ?? 0)])));
  };
  const saveRound = () => {
    if (editRound === null) return;
    setPlayers((p) => p.map((pl) => {
      const scores = [...pl.scores];
      scores[editRound] = parseInt(editVals[pl.id] ?? "0", 10) || 0;
      return { ...pl, scores };
    }));
    setEditRound(null);
  };
  const saveName = () => {
    if (editNameId === null || !editName.trim()) return;
    // 名前変更でも他のプレイヤーと同名にはしない（同名がある場合は編集を開いたまま保存しない）
    if (players.some((pl) => pl.id !== editNameId && pl.name.trim().toLowerCase() === editName.trim().toLowerCase())) return;
    setPlayers((p) => p.map((pl) => (pl.id === editNameId ? { ...pl, name: editName.trim() } : pl)));
    setEditNameId(null);
  };
  const movePlayer = (id: number, dir: -1 | 1) => {
    setPlayers((p) => {
      const ix = p.findIndex((pl) => pl.id === id);
      const jx = ix + dir;
      if (ix < 0 || jx < 0 || jx >= p.length) return p;
      const items = [...p];
      [items[ix], items[jx]] = [items[jx], items[ix]];
      return items;
    });
  };
  const resetPlayerScores = (id: number) => {
    // ラウンドの列がずれないよう、長さは保ったまま全て0にする
    setPlayers((p) => p.map((pl) => (pl.id === id ? { ...pl, scores: pl.scores.map(() => 0) } : pl)));
    if (editRound !== null) setEditRound(null);
  };
  const duplicatePlayer = (src: SKPlayer) => {
    if (players.length >= 8) return;
    let n = 2;
    let name = `${src.name} ${n}`;
    while (players.some((p) => p.name === name)) { n += 1; name = `${src.name} ${n}`; }
    setPlayers((p) => [...p, { id: Date.now(), name, scores: [...src.scores] }]);
  };
  const swapScores = (id: number, otherId: number) => {
    // 2人の全ラウンド分のスコアを丸ごと入れ替える（名前や登録順はそのまま。合計・順位は入れ替え後のスコアで再計算される）
    if (id === otherId) return;
    setResetSnapshot(null);
    setPlayers((p) => {
      const a = p.find((pl) => pl.id === id);
      const b = p.find((pl) => pl.id === otherId);
      if (!a || !b) return p;
      return p.map((pl) => (pl.id === id ? { ...pl, scores: [...b.scores] } : pl.id === otherId ? { ...pl, scores: [...a.scores] } : pl));
    });
    setEditRound(null);
  };
  const deletePlayer = (target: SKPlayer) => {
    // 誤って消しても戻せるよう、削除したプレイヤーと元の位置を覚えておく
    const ix = players.findIndex((x) => x.id === target.id);
    if (ix >= 0) setDeletedPlayer({ player: target, index: ix });
    if (editNameId === target.id) setEditNameId(null);
    setPlayers((prev) => prev.filter((x) => x.id !== target.id));
  };
  const undoDeletePlayer = () => {
    if (!deletedPlayer || players.length >= 8 || players.some((p) => p.id === deletedPlayer.player.id)) return;
    setPlayers((p) => {
      const items = [...p];
      items.splice(Math.min(deletedPlayer.index, items.length), 0, deletedPlayer.player);
      return items;
    });
    setDeletedPlayer(null);
  };
  const deleteRound = (r: number) => {
    // 誤って消しても戻せるよう、削除したラウンドの全員分のスコアと元の位置を覚えておく
    setDeletedRound({ scores: players.map((p) => p.scores[r] ?? 0), index: r });
    setPlayers((p) => p.map((pl) => ({ ...pl, scores: pl.scores.filter((_, ix) => ix !== r) })));
    if (editRound === r) setEditRound(null);
  };
  const undoDeleteRound = () => {
    if (!deletedRound) return;
    const snap = deletedRound;
    setPlayers((p) => p.map((pl, ix) => {
      const scores = [...pl.scores];
      scores.splice(Math.min(snap.index, scores.length), 0, snap.scores[ix] ?? 0);
      return { ...pl, scores };
    }));
    setDeletedRound(null);
  };
  const duplicateRound = (r: number) => {
    setPlayers((p) => p.map((pl) => ({ ...pl, scores: [...pl.scores, pl.scores[r] ?? 0] })));
    setEditRound(null);
    setInputs({});
  };
  const duplicateRoundAfter = (r: number) => {
    setPlayers((p) => p.map((pl) => {
      const scores = [...pl.scores];
      scores.splice(r + 1, 0, pl.scores[r] ?? 0);
      return { ...pl, scores };
    }));
    setEditRound(null);
  };
  const insertRoundAfter = (r: number) => {
    setPlayers((p) => p.map((pl) => {
      const scores = [...pl.scores];
      scores.splice(r + 1, 0, 0);
      return { ...pl, scores };
    }));
    setEditRound(null);
  };
  const insertRoundAtStart = () => {
    // 先頭（R1の前）に全員0点の空ラウンドを挿入する。直後挿入では先頭に入れられないための補完
    setPlayers((p) => p.map((pl) => ({ ...pl, scores: [0, ...pl.scores] })));
    setEditRound(null);
  };
  const undoLastRound = () => {
    if (rounds === 0) return;
    setPlayers((p) => p.map((pl) => ({ ...pl, scores: pl.scores.slice(0, -1) })));
    setEditRound(null);
    setInputs({});
    setDeletedRound(null);
  };
  const deleteRoundsFrom = (r: number) => {
    // このラウンド以降をまとめて切り捨てる（最終ラウンド取り消しを1件ずつ繰り返す代わり）
    setPlayers((p) => p.map((pl) => ({ ...pl, scores: pl.scores.slice(0, r) })));
    setEditRound(null);
    setInputs({});
    setDeletedRound(null);
  };
  const resetRound = (r: number) => {
    setPlayers((p) => p.map((pl) => {
      const scores = [...pl.scores];
      if (r < scores.length) scores[r] = 0;
      return { ...pl, scores };
    }));
    if (editRound === r) setEditRound(null);
  };
  const moveRound = (r: number, dir: -1 | 1) => {
    const j = r + dir;
    if (r < 0 || j < 0 || j >= rounds) return;
    setPlayers((p) => p.map((pl) => {
      const scores = [...pl.scores];
      [scores[r], scores[j]] = [scores[j] ?? 0, scores[r] ?? 0];
      return { ...pl, scores };
    }));
    setEditRound(null);
  };
  const csv = [
    ["player", ...Array.from({ length: rounds }, (_, i) => `round${i + 1}`), "total"].join(","),
    ...totals.map((p) => [p.name, ...p.scores, p.total].map(csvCell).join(",")),
  ].join("\n");
  // 表示中（名前絞り込み＋現在の並び順）のプレイヤーだけのCSV。全員分のCSVとは別に、絞り込んだ結果だけをファイルで持ち出せる
  const visibleCsv = [
    ["player", ...Array.from({ length: rounds }, (_, i) => `round${i + 1}`), "total"].join(","),
    ...visiblePlayers.map((p) => [p.name, ...p.scores, p.total].map(csvCell).join(",")),
  ].join("\n");
  // ラウンド履歴をラウンド単位の行で並べたCSV（プレイヤー単位のCSVとは別に、ラウンドごとの推移を表計算で見られるように）
  const roundsCsv = [
    ["round", ...totals.map((p) => p.name), "total"].map(csvCell).join(","),
    ...Array.from({ length: rounds }, (_, r) => [`R${r + 1}`, ...totals.map((p) => p.scores[r] ?? 0), totals.reduce((s, p) => s + (p.scores[r] ?? 0), 0)].map(csvCell).join(",")),
  ].join("\n");
  const doSkImport = () => {
    // 「CSVでコピー」と同じ形式（player,round1,…,total）を取り込む。ヘッダー無し（名前,点数,…）も可
    const rows = parseCsv(skImportText).filter((r) => r.length >= 1 && r[0].trim());
    if (rows.length === 0) { setSkImportMsg(t("取り込める行がありませんでした")); return; }
    const hasHeader = rows[0][0].trim().toLowerCase() === "player";
    const header = hasHeader ? rows[0].map((c) => c.trim().toLowerCase()) : [];
    const hasTotal = hasHeader && header[header.length - 1] === "total";
    const dataRows = hasHeader ? rows.slice(1) : rows;
    // 既に登録済みの名前（大文字小文字は同一視）と取り込み内の重複、8人の上限を超える分は取り込まない
    const seenNames = new Set(players.map((p) => p.name.trim().toLowerCase()));
    const room = Math.max(0, 8 - players.length);
    const addRows = dataRows.filter((r) => {
      const key = r[0].trim().toLowerCase();
      if (!key || seenNames.has(key)) return false;
      seenNames.add(key);
      return true;
    }).slice(0, room);
    if (addRows.length === 0) { setSkImportMsg(t("取り込める行がありませんでした")); return; }
    const base = Date.now();
    const newPlayers: SKPlayer[] = addRows.map((r, i) => {
      const cells = hasTotal ? r.slice(1, -1) : r.slice(1);
      const scores = cells.map((c) => parseInt(c, 10) || 0);
      // 既存プレイヤーのラウンド数より短い場合は0で埋めて列をそろえる
      while (scores.length < rounds) scores.push(0);
      return { id: base + i + 1, name: r[0].trim(), scores };
    });
    setPlayers((p) => [...p, ...newPlayers]);
    setResetSnapshot(null);
    setSkImportText("");
    setSkImportMsg(`${addRows.length}${t("件取り込みました")}`);
  };

  return (
    <div className={ROOT}>
      <Head icon="trophy" title={t("スコアキーパー")} sub={t("プレイヤーのスコアをラウンドごとに記録して順位を表示")} acc="amber" />
      <p className="text-xs text-slate-400">{t("2〜8人のプレイヤーを登録し、ラウンドごとにスコアを入力します。合計と自動順位、首位、目標点に到達した勝者を表示し、ラウンド履歴は編集・削除できます。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-4 gap-2">
        <Kpi k={t("プレイヤー")} v={`${players.length}${t("人")}`} acc="amber" />
        <Kpi k={t("ラウンド数")} v={`${rounds}`} acc="amber" />
        <Kpi k={t("首位")} v={leader && players.length > 0 ? leader.name : "—"} acc="amber" />
        <Kpi k={t("目標点")} v={target > 0 ? `${target}` : "—"} acc="amber" />
      </div>
      {winner && <div className="rounded-2xl bg-amber-500/10 p-3 ring-1 ring-amber-500/50"><span className="font-semibold text-amber-300"><LucideGlyph name="trophy" size={14} /> {t("勝者")}：{winner.name}（{winner.total}{t("点")}）</span></div>}
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("目標点（0で無効）")}
          <input className={`${IN} w-28 font-mono`} type="number" min="0" value={target} onChange={(e) => setTarget(Math.max(0, parseInt(e.target.value, 10) || 0))} />
        </label>
        <span className="flex items-center gap-1 self-end">
          {[50, 100, 200].map((v) => (
            <button key={v} className={target === v ? BTN : BTN2} onClick={() => setTarget(v)} aria-pressed={target === v} aria-label={`${t("目標点")} ${v}`} title={t("目標点")}>{v}</button>
          ))}
        </span>
        <span className="flex items-center gap-1 self-end">
          <span className="font-mono text-sm text-slate-300" title={t("ラウンド")}>{timerDown ? "⏳" : "⏱"} {timerText}</span>
          <button className={timerRun ? BTN : BTN2} onClick={() => setTimerRun((v) => !v)} aria-pressed={timerRun} aria-label="タイマーを開始／停止" title="タイマーを開始／停止">{timerRun ? "⏸" : "▶"}</button>
          <button className={BTN2} onClick={() => { setTimerRun(false); setTimerSec(0); setTimerLaps([]); setTimerDown(false); }} disabled={timerSec === 0 && !timerRun} aria-label="タイマーをリセット" title="タイマーをリセット"><LucideGlyph name="rotate-ccw" size={14} /></button>
          {[60, 180, 300].map((sec) => (
            <button key={sec} className={BTN2} onClick={() => startCountdown(sec)} aria-label={`カウントダウン ${fmtTimer(sec)}`} title="カウントダウン"><LucideGlyph name="hourglass" size={13} />{fmtTimer(sec)}</button>
          ))}
          <button className={timerAutoReset ? BTN : BTN2} onClick={() => setTimerAutoReset((v) => !v)} aria-pressed={timerAutoReset} aria-label="ラウンドを記録したらタイマーをリセット" title="ラウンドを記録したらタイマーをリセット"><LucideGlyph name="timer" size={13} /><LucideGlyph name="rotate-ccw" size={12} /> {t("ラウンド")}</button>
          <button className={BTN2} onClick={() => setTimerLaps((laps) => (laps[laps.length - 1] === timerSec ? laps : [...laps, timerSec]))} disabled={timerSec === 0 || timerDown} aria-label="ラップを記録" title="ラップを記録"><LucideGlyph name="timer" size={13} /> {t("ラップ")}</button>
          {timerLaps.map((lap, ix) => (
            <span key={`${lap}-${ix}`} className={`flex items-center gap-0.5 font-mono text-xs ${ix === fastestLapIx ? "font-semibold text-amber-300" : "text-slate-400"}`} title={ix === fastestLapIx ? t("最高") : undefined}>
              {ix + 1}: {fmtTimer(lap)} (+{fmtTimer(lapSplits[ix])})
              <button className={BTN2} onClick={() => setTimerLaps((laps) => laps.filter((_, jx) => jx !== ix))} aria-label={`ラップ ${ix + 1} を削除`} title={t("削除")}><LucideGlyph name="x" size={13} /></button>
            </span>
          ))}
          {timerLaps.length >= 2 && <button className={BTN2} onClick={() => setTimerLaps([])} aria-label={t("ラップをすべて削除")} title={t("ラップをすべて削除")}><LucideGlyph name="x" size={13} /> {t("ラップをすべて削除")}</button>}
          {timerLaps.length >= 2 && <span className="font-mono text-xs text-slate-400" title={t("平均")}>{t("平均")} {fmtTimer(Math.round(lapSplits.reduce((s, v) => s + v, 0) / lapSplits.length))}</span>}
        </span>
        {players.length > 0 && <CopyBtn text={csv} label={t("CSVでコピー")} />}
        {players.length > 0 && <DownloadBtn text={csv} filename="scorekeeper.csv" label={t("CSVをダウンロード")} />}
        {players.length > 0 && <CopyBtn text={visiblePlayers.map((p) => `${1 + ranked.filter((q) => q.total > p.total).length}${t("位")} ${p.name}: ${p.total}${t("点")}`).join("\n")} label={t("表示中をコピー")} />}
        {visiblePlayers.length > 0 && <DownloadBtn text={visibleCsv} filename="scorekeeper-shown.csv" label={`${t("CSVをダウンロード")}（${t("表示中をコピー")}）`} />}
        {players.length > 0 && <input className={`${IN} w-36`} value={skQuery} onChange={(e) => setSkQuery(e.target.value)} placeholder={t("プレイヤー名")} aria-label={t("プレイヤー名")} />}
        {skQ && <span className="self-center font-mono text-xs text-slate-400">{visiblePlayers.length} / {players.length}</span>}
        {skQ && <button className={BTN2} onClick={() => setSkQuery("")} aria-label={t("プレイヤー名")} title={t("プレイヤー名")}><LucideGlyph name="x" size={13} /></button>}
        {players.length > 0 && <button className={BTN2} onClick={resetAllScores}>{t("スコアをリセット")}</button>}
        {resetSnapshot && <button className={BTN2} onClick={undoResetScores} aria-label={`${t("スコアをリセット")} ${t("元に戻す")}`} title={t("元に戻す")}><LucideGlyph name="undo-2" size={13} /> {t("スコアをリセット")} {t("元に戻す")}</button>}
        {rounds > 0 && <button className={BTN2} onClick={undoLastRound}>{t("最後のラウンドを取り消す")}</button>}
        {rounds > 0 && <button className={BTN2} onClick={() => { const r = rounds - 1; setEditRound(r); setEditVals(Object.fromEntries(players.map((p) => [p.id, String(p.scores[r] ?? 0)]))); }} aria-label={`${t("ラウンド")} ${rounds} ${t("編集")}`} title={`${t("ラウンド")} ${rounds} ${t("編集")}`}>{t("ラウンド")} {rounds} {t("編集")}</button>}
        {players.length > 1 && <button className={BTN2} onClick={() => setRankOrder((v) => !v)} aria-pressed={rankOrder} title={rankOrder ? t("登録順に表示") : t("順位順に表示")}>{rankOrder ? t("登録順に表示") : t("順位順に表示")}</button>}
        {players.length > 1 && <button className={BTN2} onClick={sortPlayersByName} aria-label={t("名前順に並べ替え")} title={t("名前順に並べ替え")}><LucideGlyph name="arrow-up-down" size={13} /> {t("名前順に並べ替え")}</button>}
        {deletedPlayer && players.length < 8 && <button className={BTN2} onClick={undoDeletePlayer} aria-label={`${deletedPlayer.player.name} ${t("元に戻す")}`} title={t("元に戻す")}>↩ {deletedPlayer.player.name} {t("元に戻す")}</button>}
      </div>
      <div className="flex flex-col gap-1">
        {ranked.length === 0 && <p className="text-sm text-slate-400">{t("まだプレイヤーが登録されていません。")}</p>}
        {ranked.length > 0 && visiblePlayers.length === 0 && <p className="text-sm text-slate-400">{t("該当するプレイヤーがいません")}</p>}
        {visiblePlayers.map((p) => {
          const rank = 1 + ranked.filter((q) => q.total > p.total).length;
          // 前ラウンド終了時点の累計順位との差（順位変動）。2ラウンド以上あるときだけ意味を持つ
          const prevRank = p.scores.length >= 2 ? 1 + players.filter((q) => q.scores.slice(0, -1).reduce((s, v) => s + v, 0) > p.scores.slice(0, -1).reduce((s, v) => s + v, 0)).length : null;
          const rankChange = prevRank !== null ? prevRank - rank : 0;
          const isLeader = leader !== null && p.total === leader.total;
          // 合計を首位の合計に対する割合でバー表示する（順位の差を数値だけでなく視覚でも比べられるように）
          const barPct = leader && leader.total > 0 ? Math.max(0, Math.min(100, Math.round((p.total / leader.total) * 100))) : 0;
          const lastScore = p.scores.length > 0 ? p.scores[p.scores.length - 1] : null;
          const lastDiff = p.scores.length >= 2 ? p.scores[p.scores.length - 1] - p.scores[p.scores.length - 2] : null;
          // 直近最大3ラウンドの平均（通算平均とは別に、最近の調子を見られるように）。2ラウンド以上あるときだけ出す
          const recentAvg = p.scores.length >= 2 ? p.scores.slice(-3).reduce((s, v) => s + v, 0) / Math.min(3, p.scores.length) : null;
          // 中央値（3ラウンド以上あるときだけ。平均と違い1回の極端なスコアに引っ張られない代表値）
          const median = p.scores.length >= 3 ? (() => { const s = [...p.scores].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2; })() : null;
          // 直近ラウンドから遡って、そのラウンドの単独最高点を続けている数（連勝）
          const streak = (() => {
            if (players.length < 2) return 0;
            let s = 0;
            for (let r = p.scores.length - 1; r >= 0; r--) {
              const vals = players.map((q) => q.scores[r] ?? 0);
              const m = Math.max(...vals);
              if ((p.scores[r] ?? 0) === m && vals.filter((v) => v === m).length === 1) s++;
              else break;
            }
            return s;
          })();
          // 全ラウンド通算で単独最高点を取ったラウンドの数（連勝とは別に通算を表示）
          const wins = (() => {
            if (players.length < 2) return 0;
            let w = 0;
            for (let r = 0; r < p.scores.length; r++) {
              const vals = players.map((q) => q.scores[r] ?? 0);
              const m = Math.max(...vals);
              if ((p.scores[r] ?? 0) === m && vals.filter((v) => v === m).length === 1) w++;
            }
            return w;
          })();
          return (
          <div key={p.id} className={`flex flex-wrap items-center gap-2 rounded-2xl px-3 py-2 ring-1 ${isLeader && players.length > 1 ? "bg-amber-500/10 ring-amber-500/50" : "bg-slate-800/60 ring-slate-700"}`}>
            <span className="w-10 font-mono text-sm font-semibold">{rank}{t("位")}</span>
            {rankChange !== 0 && (
              <span className={`font-mono text-xs font-semibold ${rankChange > 0 ? "text-emerald-300" : "text-rose-300"}`} title={t("順位")}>{rankChange > 0 ? `↑${rankChange}` : `↓${-rankChange}`}</span>
            )}
            {editNameId === p.id ? (
              <span className="flex min-w-24 flex-1 flex-wrap items-center gap-1">
                <input className={`${IN} w-32`} value={editName} onChange={(e) => setEditName(e.target.value)} placeholder={t("プレイヤー名")} onKeyDown={(e) => e.key === "Enter" && saveName()} autoFocus />
                <button className={BTN2} onClick={saveName} disabled={!editName.trim()}>{t("保存")}</button>
                <button className={BTN2} onClick={() => setEditNameId(null)}>{t("キャンセル")}</button>
              </span>
            ) : (
              <span className="flex min-w-24 flex-1 flex-wrap items-center gap-1">
                <span>{isLeader && players.length > 1 ? "👑 " : ""}{p.name}</span>
                <button className={BTN2} onClick={() => { setEditNameId(p.id); setEditName(p.name); }}>{t("編集")}</button>
              </span>
            )}
            <span className="flex items-center gap-1">
              <button className={BTN2} aria-label={`${p.name}を減らす`} onClick={() => bumpTotal(p.id, -1)}>−1</button>
              <button className={BTN2} aria-label={`${p.name}を減らす`} onClick={() => bumpTotal(p.id, -5)}>−5</button>
              <span className="min-w-16 text-center font-mono text-lg font-semibold">{p.total}</span>
              {p.scores.length > 0 && (
                <span className="text-xs text-slate-400" title={t("平均")}>{t("平均")} {(p.total / p.scores.length).toFixed(1)}</span>
              )}
              {recentAvg !== null && (
                <span className="text-xs text-slate-400" title={t("平均")}>直近3 {t("平均")} {recentAvg.toFixed(1)}</span>
              )}
              {median !== null && (
                <span className="text-xs text-slate-400" title={t("中央値")}>{t("中央値")} {Number.isInteger(median) ? median : median.toFixed(1)}</span>
              )}
              {p.scores.length >= 2 && (() => {
                // ラウンドごとのスコア推移をブロック文字のスパークラインで表示する（数値の羅列では追いにくい上下の流れを一目で見られるように）
                const blocks = "▁▂▃▄▅▆▇█";
                const mn = Math.min(...p.scores);
                const mx = Math.max(...p.scores);
                const spark = p.scores.map((v) => blocks[mx > mn ? Math.round(((v - mn) / (mx - mn)) * (blocks.length - 1)) : 3]).join("");
                return <span className="font-mono text-xs tracking-tighter text-amber-300/80" title={`${t("ラウンド")} ${p.scores.join(" → ")}`}>{spark}</span>;
              })()}
              {p.scores.length > 0 && (
                <span className="text-xs text-slate-400" title={t("最高")}>{t("最高")} {Math.max(...p.scores)}（R{p.scores.indexOf(Math.max(...p.scores)) + 1}）</span>
              )}
              {p.scores.length > 0 && (
                <span className="text-xs text-slate-400" title={t("最低")}>{t("最低")} {Math.min(...p.scores)}（R{p.scores.indexOf(Math.min(...p.scores)) + 1}）</span>
              )}
              {lastScore !== null && (
                <span className="text-xs text-slate-400" title={t("ラウンド")}>R{p.scores.length}: {lastScore}{lastDiff !== null && lastDiff !== 0 ? <span className={lastDiff > 0 ? "text-emerald-300" : "text-rose-300"}> ({lastDiff > 0 ? "+" : ""}{lastDiff})</span> : null}</span>
              )}
              {streak >= 2 && (
                <span className="text-xs font-semibold text-amber-300" title={t("首位")}><LucideGlyph name="flame" size={12} />{streak}</span>
              )}
              {wins > 0 && (
                <span className="text-xs text-slate-400" title={t("首位")}>🏅{wins}</span>
              )}
              {!isLeader && leader && leader.total > p.total && (
                <span className="min-w-10 text-xs text-slate-400" title={t("首位")}>-{leader.total - p.total}</span>
              )}
              {isLeader && players.length > 1 && ranked[1] && p.total > ranked[1].total && (
                <span className="min-w-10 text-xs text-amber-300" title={t("首位")}>+{p.total - ranked[1].total}</span>
              )}
              {target > 0 && p.total < target && (
                <span className="min-w-10 text-xs text-amber-300/80" title={t("目標点")}><LucideGlyph name="target" size={11} />-{target - p.total}</span>
              )}
              <button className={BTN2} aria-label={`${p.name}を増やす`} onClick={() => bumpTotal(p.id, 5)}>＋5</button>
              <button className={BTN2} aria-label={`${p.name}を増やす`} onClick={() => bumpTotal(p.id, 1)}>＋1</button>
            </span>
            <button className={BTN2} onClick={() => movePlayer(p.id, -1)} disabled={rankOrder || players.findIndex((x) => x.id === p.id) <= 0} aria-label={`${p.name}を上へ移動`} title={`${p.name}を上へ移動`}><LucideGlyph name="chevron-up" size={14} /></button>
            <button className={BTN2} onClick={() => movePlayer(p.id, 1)} disabled={rankOrder || players.findIndex((x) => x.id === p.id) >= players.length - 1} aria-label={`${p.name}を下へ移動`} title={`${p.name}を下へ移動`}><LucideGlyph name="chevron-down" size={14} /></button>
            <button className={BTN2} onClick={() => resetPlayerScores(p.id)} disabled={p.scores.length === 0 || p.scores.every((v) => v === 0)} aria-label={`${p.name} ${t("スコアをリセット")}`} title={t("スコアをリセット")}><LucideGlyph name="rotate-ccw" size={14} /></button>
            <CopyBtn text={`${p.name}: ${t("合計")} ${p.total}${t("点")}${p.scores.length > 0 ? `\n${p.scores.map((s, ix) => `R${ix + 1}: ${s}`).join("\n")}` : ""}`} label={t("コピー")} />
            <button className={BTN2} onClick={() => duplicatePlayer(p)} disabled={players.length >= 8} aria-label={`${p.name}を複製`} title={`${p.name}を複製`}><LucideGlyph name="copy" size={13} /></button>
            {players.length > 1 && (
              <select className={`${IN} w-28`} value="" onChange={(e) => { const v = parseInt(e.target.value, 10); if (v) swapScores(p.id, v); }} aria-label={`${p.name}のスコアを入れ替える相手`} title="スコアを入れ替え">
                <option value="">⇄ 入れ替え</option>
                {players.filter((q) => q.id !== p.id).map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}
              </select>
            )}
            <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${p.name}を削除`} onClick={() => deletePlayer(p)}><LucideGlyph name="x" size={13} /></button>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900/70 ring-1 ring-slate-700" title={`${t("合計")} ${p.total}${t("点")}`}>
              <div className={`h-full transition-all ${isLeader && players.length > 1 ? "bg-amber-400" : "bg-amber-500/50"}`} style={{ width: `${barPct}%` }} />
            </div>
          </div>
          );
        })}
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("プレイヤーを追加")}</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <input className={`${IN} min-w-32 flex-1`} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t("プレイヤー名")} onKeyDown={(e) => e.key === "Enter" && addPlayer()} />
          <button className={BTN} onClick={addPlayer} disabled={players.length >= 8}>{t("追加")}</button>
          <span className="self-center text-xs text-slate-400">{players.length}/8{t("人")}</span>
        </div>
        {addPlayerMsg && <p className="mt-1 text-xs text-rose-300">{addPlayerMsg}</p>}
      </div>
      {players.length >= 2 && (
        <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
          <div className={SECT}>{t("ラウンド")} {rounds + 1} {t("のスコアを入力")}</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {players.map((p) => (
              <label key={p.id} className={LBL}>{p.name}
                <input className={`${IN} w-24 font-mono`} type="number" value={inputs[p.id] ?? ""} onChange={(e) => setInputs((v) => ({ ...v, [p.id]: e.target.value }))} onKeyDown={(e) => e.key === "Enter" && commitRound()} placeholder="0" />
                <span className="flex gap-1">
                  <button className={BTN2} onClick={() => adjustInput(p.id, -1)} aria-label={`${p.name}を減らす`} title={`${p.name}を減らす`}>−1</button>
                  <button className={BTN2} onClick={() => adjustInput(p.id, 1)} aria-label={`${p.name}を増やす`} title={`${p.name}を増やす`}>＋1</button>
                  <button className={BTN2} onClick={() => setInputs((v) => ({ ...v, [p.id]: String(p.scores[p.scores.length - 1] ?? 0) }))} disabled={rounds === 0} aria-label={`${p.name} ${t("前ラウンドと同じ")}`} title={t("前ラウンドと同じ")}><LucideGlyph name="undo-2" size={14} /></button>
                </span>
              </label>
            ))}
            <button className={`${BTN} self-end`} onClick={commitRound}>{t("ラウンドを記録")}</button>
            <label className={LBL}>{t("全員に同じ点")}
              <input className={`${IN} w-20 font-mono`} type="number" value={bulkScore} onChange={(e) => setBulkScore(e.target.value)} placeholder="0" />
            </label>
            <button className={`${BTN2} self-end`} onClick={() => setInputs(Object.fromEntries(players.map((p) => [p.id, bulkScore])))} disabled={bulkScore.trim() === ""}>{t("全員に同じ点")}</button>
            <button className={`${BTN2} self-end`} onClick={() => setInputs({})} disabled={Object.values(inputs).every((v) => !v)}>{t("入力をクリア")}</button>
            <button className={`${BTN2} self-end`} onClick={fillFromLastRound} disabled={rounds === 0} aria-label={t("前ラウンドと同じ")} title={t("前ラウンドと同じ")}>{t("前ラウンドと同じ")}</button>
            <button className={`${BTN2} self-end`} onClick={() => setInputs((v) => Object.fromEntries(Object.entries(v).map(([k, val]) => [k, val.trim() === "" ? val : String(-(parseInt(val, 10) || 0))])))} disabled={Object.values(inputs).every((v) => !v.trim() || (parseInt(v, 10) || 0) === 0)} aria-label={t("符号を反転")} title={t("符号を反転")}>± {t("符号を反転")}</button>
            <button className={`${BTN2} self-end`} onClick={() => setInputs((v) => Object.fromEntries(Object.entries(v).map(([k, val]) => [k, val.trim() === "" ? val : String((parseInt(val, 10) || 0) * 2)])))} disabled={Object.values(inputs).every((v) => !v.trim() || (parseInt(v, 10) || 0) === 0)} aria-label="入力を2倍にする" title="入力を2倍にする">×2</button>
            <button className={`${BTN2} self-end`} onClick={() => setInputs((v) => Object.fromEntries(Object.entries(v).map(([k, val]) => [k, val.trim() === "" ? val : String(Math.trunc((parseInt(val, 10) || 0) / 2))])))} disabled={Object.values(inputs).every((v) => !v.trim() || (parseInt(v, 10) || 0) === 0)} aria-label="入力を半分にする" title="入力を半分にする">÷2</button>
            {Object.values(inputs).some((v) => v.trim() !== "") && (() => {
              const inputSum = players.reduce((s, p) => s + (parseInt(inputs[p.id] ?? "0", 10) || 0), 0);
              // 入力中の値を記録した場合の合計で、記録後の首位をプレビューする
              const projected = players.map((p) => ({ name: p.name, total: p.scores.reduce((s, v) => s + v, 0) + (parseInt(inputs[p.id] ?? "0", 10) || 0) }));
              const projLeader = projected.reduce((a, b) => (b.total > a.total ? b : a), projected[0]);
              return (
                <span className="self-end font-mono text-xs text-slate-400" title={t("ラウンド")}>
                  {t("合計")} {inputSum}{t("点")} ／ {t("平均")} {(inputSum / players.length).toFixed(1)} ／ {t("首位")} {projLeader.name} {projLeader.total}{t("点")}
                </span>
              );
            })()}
          </div>
        </div>
      )}
      {rounds > 0 && (
        <div>
          <div className="flex items-center gap-2">
            <div className={SECT}>{t("ラウンド履歴")}</div>
            <button className={BTN2} onClick={() => setHistoryDesc((v) => !v)} aria-label={t("ラウンド履歴")} title={t("ラウンド履歴")}>{historyDesc ? "↑ R1→" : "↓ R" + rounds + "→"}</button>
            <button className={BTN2} onClick={insertRoundAtStart} aria-label={`${t("ラウンド")} 1 ${t("追加")}`} title={`${t("ラウンド")} 1 ${t("追加")}`}>＋ R1 {t("追加")}</button>
            {bestRoundIx >= 0 && <button className={BTN2} onClick={jumpToBestRound} aria-label={`${t("最高")} ${t("ラウンド")} ${bestRoundIx + 1}`} title={`${t("最高")} ${t("ラウンド")}`}>{t("最高")} R{bestRoundIx + 1} →</button>}
            {deletedRound && <button className={BTN2} onClick={undoDeleteRound} aria-label={`${t("ラウンド")} ${deletedRound.index + 1} ${t("元に戻す")}`} title={t("元に戻す")}>↩ R{deletedRound.index + 1} {t("元に戻す")}</button>}
            <CopyBtn text={Array.from({ length: rounds }, (_, r) => `R${r + 1}\n${players.map((p) => `${p.name}: ${p.scores[r] ?? 0}`).join("\n")}\n${t("合計")} ${players.reduce((s, p) => s + (p.scores[r] ?? 0), 0)}${t("点")}`).join("\n\n")} label={`${t("ラウンド履歴")} ${t("コピー")}`} />
            <DownloadBtn text={roundsCsv} filename="scorekeeper-rounds.csv" label={`${t("ラウンド履歴")} ${t("CSVをダウンロード")}`} />
            <CopyBtn text={roundsCsv} label={`${t("ラウンド履歴")} ${t("CSVでコピー")}`} />
          </div>
          <div className="mt-1 flex flex-col gap-1">
            {Array.from({ length: rounds }, (_, i) => (historyDesc ? rounds - 1 - i : i)).map((r) => (
              <div key={r} id={`sk-round-${r}`} className={`flex flex-wrap items-center gap-2 rounded-xl px-3 py-1.5 ring-1 ${r === focusRound ? "bg-amber-500/10 ring-amber-400" : "bg-slate-800/60 ring-slate-700"}`}>
                <span className="w-16 font-mono text-xs text-slate-400">R{r + 1}</span>
                {editRound === r ? (
                  <>
                    {players.map((p) => (
                      <label key={p.id} className="flex items-center gap-1 text-xs text-slate-400">{p.name}
                        <input className={`${IN} w-20 font-mono`} type="number" value={editVals[p.id] ?? ""} onChange={(e) => setEditVals((v) => ({ ...v, [p.id]: e.target.value }))} />
                      </label>
                    ))}
                    <button className={BTN2} onClick={saveRound}>{t("保存")}</button>
                    <button className={BTN2} onClick={() => setEditRound(null)}>{t("キャンセル")}</button>
                  </>
                ) : (
                  <>
                    <span className="flex flex-1 flex-wrap gap-x-2 text-sm">
                      {(() => {
                        const rMax = Math.max(...players.map((p) => p.scores[r] ?? 0));
                        const allEqual = players.every((p) => (p.scores[r] ?? 0) === rMax);
                        return players.map((p) => (
                          <span key={p.id}>{players.length > 1 && !allEqual && (p.scores[r] ?? 0) === rMax ? "👑 " : ""}{p.name}: {p.scores[r] ?? 0}</span>
                        ));
                      })()}
                    </span>
                    <span className="font-mono text-xs text-slate-400">{t("合計")} {players.reduce((s, p) => s + (p.scores[r] ?? 0), 0)}{t("点")}</span>
                    <span className="font-mono text-xs text-slate-400" title={t("ラウンド")}>{t("累計")} {players.reduce((s, p) => s + p.scores.slice(0, r + 1).reduce((a, b) => a + b, 0), 0)}{t("点")}</span>
                    {players.length > 1 && (() => {
                      // このラウンド終了時点の累計で単独首位のプレイヤー（そのラウンド単体の最高点とは別に、ここまでの首位を表示）
                      const cums = players.map((p) => p.scores.slice(0, r + 1).reduce((a, b) => a + b, 0));
                      const m = Math.max(...cums);
                      if (cums.filter((v) => v === m).length !== 1) return null;
                      return <span className="font-mono text-xs text-amber-300" title={t("首位")}><LucideGlyph name="crown" size={13} /> {players[cums.indexOf(m)].name} {m}{t("点")}</span>;
                    })()}
                    {r > 0 && (() => {
                      const diff = players.reduce((s, p) => s + (p.scores[r] ?? 0), 0) - players.reduce((s, p) => s + (p.scores[r - 1] ?? 0), 0);
                      return diff !== 0 ? <span className={`font-mono text-xs ${diff > 0 ? "text-emerald-300" : "text-rose-300"}`} title={t("ラウンド")}>({diff > 0 ? "+" : ""}{diff})</span> : null;
                    })()}
                    <span className="font-mono text-xs text-slate-400" title={t("平均")}>{t("平均")} {(players.reduce((s, p) => s + (p.scores[r] ?? 0), 0) / players.length).toFixed(1)}</span>
                    <CopyBtn text={`R${r + 1}\n${players.map((p) => `${p.name}: ${p.scores[r] ?? 0}`).join("\n")}\n${t("合計")} ${players.reduce((s, p) => s + (p.scores[r] ?? 0), 0)}${t("点")}`} label={t("コピー")} />
                    <button className={BTN2} onClick={() => setInputs(Object.fromEntries(players.map((p) => [p.id, String(p.scores[r] ?? 0)])))} aria-label={`${t("ラウンド")} ${r + 1} ${t("入力欄にセット")}`} title={t("入力欄にセット")}><LucideGlyph name="undo-2" size={13} /> {t("入力欄にセット")}</button>
                    <button className={BTN2} onClick={() => { setEditRound(r); setEditVals(Object.fromEntries(players.map((p) => [p.id, String(p.scores[r] ?? 0)]))); }}>{t("編集")}</button>
                    <button className={BTN2} onClick={() => insertRoundAfter(r)} aria-label={`${t("ラウンド")} ${r + 2} ${t("追加")}`} title={`${t("ラウンド")} ${r + 2} ${t("追加")}`}><LucideGlyph name="plus" size={13} /> {t("追加")}</button>
                    <button className={BTN2} onClick={() => moveRound(r, -1)} disabled={r === 0} aria-label={`${t("ラウンド")} ${r + 1}を上へ移動`} title={`${t("ラウンド")} ${r + 1}を上へ移動`}><LucideGlyph name="chevron-up" size={14} /></button>
                    <button className={BTN2} onClick={() => moveRound(r, 1)} disabled={r >= rounds - 1} aria-label={`${t("ラウンド")} ${r + 1}を下へ移動`} title={`${t("ラウンド")} ${r + 1}を下へ移動`}><LucideGlyph name="chevron-down" size={14} /></button>
                    <button className={BTN2} onClick={() => duplicateRound(r)} aria-label={`${t("ラウンド")} ${r + 1}を複製`} title={`${t("ラウンド")} ${r + 1}を複製`}><LucideGlyph name="copy" size={13} /></button>
                    <button className={BTN2} onClick={() => duplicateRoundAfter(r)} aria-label={`${t("ラウンド")} ${r + 1}を直後に複製`} title={`${t("ラウンド")} ${r + 1}を直後に複製`}>⧉{t("直後")}</button>
                    <button className={BTN2} onClick={() => resetRound(r)} disabled={players.every((p) => (p.scores[r] ?? 0) === 0)} aria-label={`${t("ラウンド")} ${r + 1} ${t("スコアをリセット")}`} title={t("スコアをリセット")}><LucideGlyph name="rotate-ccw" size={14} /></button>
                    <button className={BTN2} onClick={() => deleteRoundsFrom(r)} aria-label={`${t("ラウンド")} ${r + 1} ${t("以降を削除")}`} title={t("以降を削除")}><LucideGlyph name="scissors" size={13} /> {t("以降を削除")}</button>
                    <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${t("ラウンド")} ${r + 1} を削除`} onClick={() => deleteRound(r)}><LucideGlyph name="x" size={13} /></button>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("CSVを取り込む")}</div>
        <p className="mt-1 text-xs text-slate-400">{t("「プレイヤー名,ラウンド1,ラウンド2,…,合計」の形式で貼り付けてください。")}{t("同じ名前のプレイヤーは取り込みません。")}</p>
        <textarea className={`${IN} mt-2 h-24 w-full font-mono`} value={skImportText} onChange={(e) => setSkImportText(e.target.value)} placeholder={"player,round1,round2,total\nTaro,10,20,30"} />
        <div className="mt-2 flex items-center gap-2">
          <button className={BTN} onClick={doSkImport} disabled={!skImportText.trim() || players.length >= 8}>{t("取り込む")}</button>
          <FileLoadBtn onText={(txt) => { setSkImportText(txt); setSkImportMsg(""); }} />
          {skImportMsg && <span className="text-xs text-emerald-300">{skImportMsg}</span>}
        </div>
      </div>
    </div>
  );
}

/* ---------------- 英単語帳 ---------------- */
export interface VocabWord { id: number; word: string; meaning: string; example: string; tag: string; known: boolean; correct: number; wrong: number }
type VocabMode = "list" | "card" | "quiz";
interface QuizState { wordId: number; choices: string[]; picked: string | null; hint?: boolean; eliminated?: string[] }
export function VocabApp() {
  const [words, setWords] = useLocal<VocabWord[]>("webos.vocab.words.v1", []);
  const [mode, setMode] = useLocal<VocabMode>("webos.vocab.mode.v1", "list");
  const [word, setWord] = useState("");
  const [meaning, setMeaning] = useState("");
  const [example, setExample] = useState("");
  const [tag, setTag] = useState("");
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | "known" | "unknown" | "weak">("");
  const [sortBy, setSortBy] = useState<"added" | "alpha" | "weak" | "accuracy">("added");
  const [importText, setImportText] = useState("");
  const [importMsg, setImportMsg] = useState("");
  const [cardIx, setCardIx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [weakOnly, setWeakOnly] = useState(false);
  const [quiz, setQuiz] = useState<QuizState | null>(null);
  const [quizSession, setQuizSession] = useState<{ correct: number; wrong: number }>({ correct: 0, wrong: 0 });
  const [quizStreak, setQuizStreak] = useState(0);
  const [quizBestStreak, setQuizBestStreak] = useState(0);
  const [quizAutoNext, setQuizAutoNext] = useState(false);
  const [cardReverse, setCardReverse] = useState(false);
  const [quizReverse, setQuizReverse] = useState(false);
  const [quizTag, setQuizTag] = useState("");
  const [cardTag, setCardTag] = useState("");
  const [editWordId, setEditWordId] = useState<number | null>(null);
  const [editWord, setEditWord] = useState("");
  const [editMeaning, setEditMeaning] = useState("");
  const [editExample, setEditExample] = useState("");
  const [editTag, setEditTag] = useState("");
  const [bulkTag, setBulkTag] = useState("");
  const [cardAuto, setCardAuto] = useState(false);
  const [cardAutoMs, setCardAutoMs] = useState(2500);
  const [cardAutoSpeak, setCardAutoSpeak] = useState(false);
  const [quizMissed, setQuizMissed] = useState<number[]>([]);
  const [quizAsked, setQuizAsked] = useState<number[]>([]);
  const [quizSkipped, setQuizSkipped] = useState(0);
  const [quizElapsed, setQuizElapsed] = useState(0);
  const [addWordMsg, setAddWordMsg] = useState("");
  const [deletedWord, setDeletedWord] = useState<{ word: VocabWord; index: number } | null>(null);
  const [maskMeanings, setMaskMeanings] = useState(false);
  // カード裏面の例文マスク：ONのときは裏面でも例文を伏せ、例文から意味を推測できてしまうのを防ぐ（もう一度押せば表示に戻る）
  const [cardMaskExample, setCardMaskExample] = useState(false);
  // カード表面の例文穴埋め：ONのときは表面に例文を出し、対象の単語そのものだけを伏せる（文脈から単語を思い出す練習用。裏面マスクとは別軸）
  const [cardCloze, setCardCloze] = useState(false);
  const [initialFilter, setInitialFilter] = useState("");
  const [exampleOnly, setExampleOnly] = useState(false);
  const [exampleMissingOnly, setExampleMissingOnly] = useState(false);
  const [untaggedOnly, setUntaggedOnly] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Set<number>>(new Set());

  const tags = useMemo(() => [...new Set(words.map((w) => w.tag).filter(Boolean))].sort(), [words]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return words.filter((w) => {
      if (tagFilter && w.tag !== tagFilter) return false;
      if (statusFilter === "known" && !w.known) return false;
      if (statusFilter === "unknown" && w.known) return false;
      if (statusFilter === "weak" && w.known && w.wrong <= w.correct) return false;
      if (initialFilter && w.word.trim().charAt(0).toUpperCase() !== initialFilter) return false;
      if (exampleOnly && !w.example.trim()) return false;
      if (exampleMissingOnly && w.example.trim()) return false;
      if (untaggedOnly && w.tag.trim()) return false;
      return !q || w.word.toLowerCase().includes(q) || w.meaning.toLowerCase().includes(q) || w.example.toLowerCase().includes(q);
    }).sort((a, b) => {
      if (sortBy === "alpha") return a.word.localeCompare(b.word);
      if (sortBy === "weak") return (b.wrong - b.correct) - (a.wrong - a.correct) || b.wrong - a.wrong;
      if (sortBy === "accuracy") {
        // 正答率が低い順（未回答の単語は最後に回す。同率なら間違いが多い順）
        const accA = a.correct + a.wrong > 0 ? a.correct / (a.correct + a.wrong) : Infinity;
        const accB = b.correct + b.wrong > 0 ? b.correct / (b.correct + b.wrong) : Infinity;
        return accA - accB || b.wrong - a.wrong;
      }
      return 0;
    });
  }, [words, query, tagFilter, statusFilter, sortBy, exampleOnly, exampleMissingOnly, untaggedOnly, initialFilter]);
  // 登録済み単語に実際に存在する頭文字だけをフィルタの選択肢にする（A〜Z以外で始まる単語は対象外）
  const initials = useMemo(() => [...new Set(words.map((w) => w.word.trim().charAt(0).toUpperCase()).filter((c) => c >= "A" && c <= "Z"))].sort(), [words]);
  const knownCount = words.filter((w) => w.known).length;
  const totalCorrect = words.reduce((s, w) => s + w.correct, 0);
  const totalWrong = words.reduce((s, w) => s + w.wrong, 0);
  const totalAnswered = totalCorrect + totalWrong;
  const accuracy = totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : null;
  const weakWords = useMemo(() => words.filter((w) => !w.known || w.wrong > w.correct), [words]);
  const cardPool = useMemo(() => {
    const base = weakOnly ? weakWords : words;
    return cardTag ? base.filter((w) => w.tag === cardTag) : base;
  }, [weakOnly, weakWords, words, cardTag]);
  const card = cardPool.length > 0 ? cardPool[Math.min(cardIx, cardPool.length - 1)] : null;
  // 穴埋め用テキスト：表示中カードの例文から、その単語（大文字小文字を区別しない）の出現箇所を全て伏せ字に置き換えたもの
  const cardClozeText = card && card.example ? card.example.replace(new RegExp(card.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "＿＿＿＿") : "";
  const quizWord = quiz ? words.find((w) => w.id === quiz.wordId) ?? null : null;
  // 現在の出題範囲（苦手だけ＋タグ絞り込み）に残っている単語数。0件なら開始ボタンを無効にする
  const quizPoolCount = (weakOnly ? weakWords : words).filter((w) => !quizTag || w.tag === quizTag).length;
  // ノーリピート一巡の進捗：現在の出題プールの中で、この巡で既に出題した単語の数（一巡し終えると startQuiz が記録をリセットする）
  const quizAskedInPool = quizAsked.filter((id) => (weakOnly ? weakWords : words).some((w) => w.id === id && (!quizTag || w.tag === quizTag))).length;
  const hasNextUnknownCard = cardPool.length > 0 && cardPool.some((w, ix) => !w.known && ix !== Math.min(cardIx, cardPool.length - 1));
  const hasPrevUnknownCard = hasNextUnknownCard;

  const speakWord = (text: string) => {
    // 端末の音声合成で英単語を読み上げる（未対応環境では何もしない）
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "en-US";
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch { /* speech synthesis unavailable */ }
  };
  const add = () => {
    if (!word.trim() || !meaning.trim()) return;
    // CSV取り込みと同じく、登録済みの単語（大文字小文字は同一視）は追加しない（クイズの選択肢が重複するため）
    if (words.some((w) => w.word.trim().toLowerCase() === word.trim().toLowerCase())) {
      setAddWordMsg(t("登録済みの単語は取り込みません。"));
      return;
    }
    setAddWordMsg("");
    setWords((p) => [...p, { id: Date.now(), word: word.trim(), meaning: meaning.trim(), example: example.trim(), tag: tag.trim(), known: false, correct: 0, wrong: 0 }]);
    setWord(""); setMeaning(""); setExample("");
  };
  const saveWord = () => {
    if (editWordId === null || !editWord.trim() || !editMeaning.trim()) return;
    // 編集でも他の単語と同名にはしない（同名がある場合は編集を開いたまま保存しない）
    if (words.some((w) => w.id !== editWordId && w.word.trim().toLowerCase() === editWord.trim().toLowerCase())) return;
    setWords((p) => p.map((w) => (w.id === editWordId ? { ...w, word: editWord.trim(), meaning: editMeaning.trim(), example: editExample.trim(), tag: editTag.trim() } : w)));
    setEditWordId(null);
  };
  const allShownKnown = shown.length > 0 && shown.every((w) => w.known);
  const anyShownKnown = shown.some((w) => w.known);
  const setShownKnown = (known: boolean) => {
    const ids = new Set(shown.map((w) => w.id));
    setWords((p) => p.map((w) => (ids.has(w.id) ? { ...w, known } : w)));
  };
  const anyShownAnswered = shown.some((w) => w.correct + w.wrong > 0);
  const deleteShownWords = () => {
    const ids = new Set(shown.map((w) => w.id));
    if (ids.size === 0) return;
    setWords((p) => p.filter((w) => !ids.has(w.id)));
    if (editWordId !== null && ids.has(editWordId)) setEditWordId(null);
    setQuiz(null);
  };
  const resetShownStats = () => {
    const ids = new Set(shown.map((w) => w.id));
    setWords((p) => p.map((w) => (ids.has(w.id) ? { ...w, correct: 0, wrong: 0 } : w)));
  };
  const setShownTag = () => {
    const tg = bulkTag.trim();
    if (!tg || shown.length === 0) return;
    const ids = new Set(shown.map((w) => w.id));
    setWords((p) => p.map((w) => (ids.has(w.id) ? { ...w, tag: tg } : w)));
    setBulkTag("");
  };
  const anyShownTagged = shown.some((w) => w.tag);
  const clearShownTag = () => {
    const ids = new Set(shown.map((w) => w.id));
    setWords((p) => p.map((w) => (ids.has(w.id) ? { ...w, tag: "" } : w)));
  };
  const moveWord = (id: number, dir: -1 | 1) => {
    setWords((p) => {
      const ix = p.findIndex((w) => w.id === id);
      const jx = ix + dir;
      if (ix < 0 || jx < 0 || jx >= p.length) return p;
      const items = [...p];
      [items[ix], items[jx]] = [items[jx], items[ix]];
      return items;
    });
  };
  const reverseWords = () => {
    // 単語リスト全体の登録順をそのまま逆転させる（持ち物リストの「並びを逆にする」と同型。もう一度押すと元に戻る）
    setWords((p) => [...p].reverse());
  };
  const moveWordToEdge = (id: number, edge: "first" | "last") => {
    setWords((p) => {
      const ix = p.findIndex((w) => w.id === id);
      if (ix < 0) return p;
      const items = [...p];
      const [it] = items.splice(ix, 1);
      if (edge === "first") items.unshift(it); else items.push(it);
      return items;
    });
  };
  const duplicateWord = (src: VocabWord) => {
    setWords((p) => {
      const ix = p.findIndex((w) => w.id === src.id);
      if (ix < 0) return p;
      const newId = Math.max(0, ...p.map((w) => w.id)) + 1;
      const items = [...p];
      items.splice(ix + 1, 0, { ...src, id: newId, known: false, correct: 0, wrong: 0 });
      return items;
    });
  };
  const markCard = (known: boolean) => {
    if (!card) return;
    setWords((p) => p.map((w) => (w.id === card.id ? { ...w, known } : w)));
    setFlipped(false);
    setCardIx((ix) => (cardPool.length > 0 ? (ix + 1) % cardPool.length : 0));
  };
  const prevCard = () => {
    if (cardPool.length === 0) return;
    setFlipped(false);
    setCardIx((ix) => (Math.min(ix, cardPool.length - 1) - 1 + cardPool.length) % cardPool.length);
  };
  const nextCard = () => {
    if (cardPool.length === 0) return;
    setFlipped(false);
    setCardIx((ix) => (Math.min(ix, cardPool.length - 1) + 1) % cardPool.length);
  };
  const firstCard = () => {
    if (cardPool.length === 0) return;
    setFlipped(false);
    setCardIx(0);
  };
  const lastCard = () => {
    if (cardPool.length === 0) return;
    setFlipped(false);
    setCardIx(cardPool.length - 1);
  };
  const nextUnknownCard = () => {
    // 現在位置の次から末尾→先頭と探し、まだ覚えていない最初のカードへ移動する
    if (cardPool.length === 0) return;
    const cur = Math.min(cardIx, cardPool.length - 1);
    for (let step = 1; step <= cardPool.length; step++) {
      const ix = (cur + step) % cardPool.length;
      if (!cardPool[ix].known) {
        setFlipped(false);
        setCardIx(ix);
        return;
      }
    }
  };
  const prevUnknownCard = () => {
    // 現在位置から前に遡って（末尾へ回り込んで）まだ覚えていない最初のカードへ移動する（次の「まだ」ジャンプの逆方向版）
    if (cardPool.length === 0) return;
    const cur = Math.min(cardIx, cardPool.length - 1);
    for (let step = 1; step <= cardPool.length; step++) {
      const ix = (cur - step + cardPool.length) % cardPool.length;
      if (!cardPool[ix].known) {
        setFlipped(false);
        setCardIx(ix);
        return;
      }
    }
  };
  const deleteWord = (target: VocabWord) => {
    // 誤って消しても戻せるよう、削除した単語と元の位置を覚えておく（一覧・カードの単品削除共通）
    const ix = words.findIndex((x) => x.id === target.id);
    if (ix >= 0) setDeletedWord({ word: target, index: ix });
    setWords((p) => p.filter((x) => x.id !== target.id));
    if (editWordId === target.id) setEditWordId(null);
    if (quiz && quiz.wordId === target.id) setQuiz(null);
  };
  const undoDeleteWord = () => {
    if (!deletedWord || words.some((w) => w.id === deletedWord.word.id)) return;
    setWords((p) => {
      const items = [...p];
      items.splice(Math.min(deletedWord.index, items.length), 0, deletedWord.word);
      return items;
    });
    setDeletedWord(null);
  };
  const deleteCard = () => {
    // カード画面から表示中の単語をその場で削除する（一覧に戻らなくてよい）。削除後は次のカードが表示されるよう位置を調整する
    if (!card) return;
    const id = card.id;
    const ix = words.findIndex((x) => x.id === id);
    if (ix >= 0) setDeletedWord({ word: card, index: ix });
    setWords((p) => p.filter((w) => w.id !== id));
    if (editWordId === id) setEditWordId(null);
    if (quiz && quiz.wordId === id) setQuiz(null);
    setFlipped(false);
    setCardIx(Math.min(cardIx, Math.max(0, cardPool.length - 2)));
  };
  const shuffleCard = () => {
    if (cardPool.length <= 1) return;
    setFlipped(false);
    setCardIx((ix) => {
      const cur = Math.min(ix, cardPool.length - 1);
      let next = Math.floor(Math.random() * (cardPool.length - 1));
      if (next >= cur) next += 1;
      return next;
    });
  };
  const jumpToCard = (w: VocabWord) => {
    // 苦手だけ表示中に対象が苦手プール外なら、プールを全単語に戻してからそのカードを開く。タグ絞り込みも外す（対象がプール外だと位置がずれるため）
    const inWeak = weakWords.some((x) => x.id === w.id);
    const pool = weakOnly && inWeak ? weakWords : words;
    if (weakOnly && !inWeak) setWeakOnly(false);
    setCardTag("");
    const ix = pool.findIndex((x) => x.id === w.id);
    if (ix < 0) return;
    setFlipped(false);
    setCardIx(ix);
    setMode("card");
  };
  const buildQuiz = (target: VocabWord) => {
    // 誤答の選択肢は、正解と文言が重なる単語（別単語でも同じ意味など）を除外し、選択肢同士も重複させない
    // （重複すると同じ文言のボタンが2つ並び、正解のボタン以外を選んでも文言上は正解になってしまうため）
    const answerOf = (w: VocabWord) => (quizReverse ? w.word : w.meaning);
    const seen = new Set<string>([answerOf(target).trim().toLowerCase()]);
    const others: VocabWord[] = [];
    for (const w of [...words].sort(() => Math.random() - 0.5)) {
      if (w.id === target.id) continue;
      const key = answerOf(w).trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      others.push(w);
      if (others.length === 3) break;
    }
    const choices = [answerOf(target), ...others.map(answerOf)].sort(() => Math.random() - 0.5);
    // 新しい問題を出すたびに1問ごとの経過秒数を数え直す
    setQuizElapsed(0);
    setQuiz({ wordId: target.id, choices, picked: null, hint: false });
    // 出題した単語をセッション中に記録し、通常クイズでは一巡するまで同じ単語を繰り返さない
    setQuizAsked((p) => (p.includes(target.id) ? p : [...p, target.id]));
  };
  const startQuiz = (excludeId?: number) => {
    // excludeId は直前に出題した単語（スキップ時・回答後の次の問題・自動送りで渡す。出題プールが2件以上なら連続して同じ単語を出さない）
    // 出題範囲は「苦手だけ」に加えて、クイズ画面で選んだタグでも絞り込める（選択肢の誤答は従来どおり全単語から作る）
    const basePool = weakOnly ? weakWords : words;
    const allPool = quizTag ? basePool.filter((w) => w.tag === quizTag) : basePool;
    const pool = excludeId !== undefined && allPool.length > 1 ? allPool.filter((w) => w.id !== excludeId) : allPool;
    if (pool.length === 0 || words.length < 4) { setQuiz(null); return; }
    // まだ出題していない単語を優先し、全て出題済みになったら記録をリセットして次の巡を始める
    const fresh = pool.filter((w) => !quizAsked.includes(w.id));
    if (fresh.length === 0) setQuizAsked([]);
    const usePool = fresh.length > 0 ? fresh : pool;
    buildQuiz(usePool[Math.floor(Math.random() * usePool.length)]);
  };
  const startQuizWithWord = (target: VocabWord) => {
    // 一覧で選んだ単語をそのまま出題するクイズを開始する（苦手だけ表示中でも対象は外さない）
    if (words.length < 4) return;
    buildQuiz(target);
    setMode("quiz");
  };
  const startReviewQuiz = () => {
    // このセッションで間違えた単語だけから出題する復習クイズ（誤答の選択肢は従来どおり全単語から作る）
    const pool = words.filter((w) => quizMissed.includes(w.id));
    if (pool.length === 0 || words.length < 4) return;
    buildQuiz(pool[Math.floor(Math.random() * pool.length)]);
  };
  const skipQuiz = () => {
    // 回答前に次の問題へ進んだらスキップとしてセッション集計に数える（回答後の「次の問題」や自動送りは数えない）
    if (!quiz || quiz.picked !== null) return;
    setQuizSkipped((n) => n + 1);
    startQuiz(quiz.wordId);
  };
  const shuffleChoices = () => {
    // 回答前に選択肢の並びだけを並び替え直す（位置で覚えてしまったとき用。消した選択肢の状態はそのまま引き継ぐ）
    if (!quiz || quiz.picked !== null || quiz.choices.length <= 1) return;
    setQuiz({ ...quiz, choices: [...quiz.choices].sort(() => Math.random() - 0.5) });
  };
  const eliminateTwoChoices = () => {
    // 誤答の選択肢を2つ消して2択に絞る（1問につき1回だけ）
    if (!quiz || quiz.picked !== null || quiz.eliminated || !quizWord) return;
    const answer = quizReverse ? quizWord.word : quizWord.meaning;
    const wrong = quiz.choices.filter((c) => c !== answer).sort(() => Math.random() - 0.5).slice(0, 2);
    if (wrong.length === 0) return;
    setQuiz({ ...quiz, eliminated: wrong });
  };
  const answerQuiz = (choice: string) => {
    if (!quiz || quiz.picked !== null || !quizWord) return;
    const ok = choice === (quizReverse ? quizWord.word : quizWord.meaning);
    setWords((p) => p.map((w) => (w.id === quizWord.id ? { ...w, correct: w.correct + (ok ? 1 : 0), wrong: w.wrong + (ok ? 0 : 1), known: ok ? true : w.known } : w)));
    setQuizSession((s) => ({ correct: s.correct + (ok ? 1 : 0), wrong: s.wrong + (ok ? 0 : 1) }));
    if (ok) {
      const ns = quizStreak + 1;
      setQuizStreak(ns);
      setQuizBestStreak((b) => Math.max(b, ns));
    } else {
      setQuizStreak(0);
      // 間違えた単語をセッション中に覚えておき、復習クイズの出題プールにする
      setQuizMissed((m) => (m.includes(quizWord.id) ? m : [...m, quizWord.id]));
    }
    setQuiz({ ...quiz, picked: choice });
  };
  // カード／クイズ画面のキーボード操作：カードは ←→ で移動・スペースで反転、クイズは 1〜4 キーで回答する
  // 入力欄にフォーカスがあるときと、ボタンにフォーカスがあるときのスペースは対象外（通常の操作を邪魔しない）
  useEffect(() => {
    if (mode === "list") return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (mode === "card") {
        if (e.key === "ArrowRight") { e.preventDefault(); nextCard(); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); prevCard(); }
        else if (e.key === " " && target?.tagName !== "BUTTON") { e.preventDefault(); setFlipped((f) => !f); }
      } else if (mode === "quiz" && quiz && quiz.picked === null) {
        const n = parseInt(e.key, 10);
        if (n >= 1 && n <= 4) {
          const c = quiz.choices[n - 1];
          if (c && !(quiz.eliminated ?? []).includes(c)) { e.preventDefault(); answerQuiz(c); }
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  // フラッシュカードの自動再生：表を一定時間（速度切替で変更可）見せて自動で反転し、さらに同じ時間で次のカードへ進む（手動操作があるとその時点から数え直す）
  useEffect(() => {
    if (mode !== "card" || !cardAuto || cardPool.length <= 1) return;
    const id = setTimeout(() => {
      if (!flipped) {
        setFlipped(true);
      } else {
        setFlipped(false);
        setCardIx((ix) => (Math.min(ix, cardPool.length - 1) + 1) % cardPool.length);
      }
    }, cardAutoMs);
    return () => clearTimeout(id);
  }, [mode, cardAuto, cardAutoMs, flipped, cardIx, cardPool.length]);
  // クイズの1問タイマー：未回答の間だけ1秒ごとに経過秒数を進める（回答すると止まり、その問題にかかった秒数がそのまま残る）
  useEffect(() => {
    if (mode !== "quiz" || !quiz || quiz.picked !== null) return;
    const id = setInterval(() => setQuizElapsed((s) => s + 1), 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, quiz?.wordId, quiz?.picked]);
  // クイズの自動送り：ONのときは回答の正誤表示を約1.6秒見せてから自動で次の問題を出す（途中で手動で進めた場合はタイマーが消える）
  useEffect(() => {
    if (mode !== "quiz" || !quizAutoNext || !quiz || quiz.picked === null) return;
    const id = setTimeout(() => startQuiz(quiz.wordId), 1600);
    return () => clearTimeout(id);
  }, [mode, quizAutoNext, quiz]);
  // フラッシュカードの自動読み上げ：ONのとき、カードが表向きで切り替わったら（裏から表へ戻したときも）単語を自動で読み上げる
  useEffect(() => {
    if (mode !== "card" || !cardAutoSpeak || flipped || !card) return;
    speakWord(card.word);
    // 発火条件はカードの切り替わりと表裏だけに絞る（speakWord・card 本体は依存に含めない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, cardAutoSpeak, flipped, card?.id]);
  const doImport = () => {
    const rows = parseCsv(importText).filter((r) => r.length >= 2 && r[0].trim() && r[1].trim());
    const startIx = rows.length > 0 && rows[0][0].trim().toLowerCase() === "word" ? 1 : 0;
    const rawRows = rows.slice(startIx);
    // 既に登録済みの単語（大文字小文字は同一視）と取り込み内の重複は取り込まない
    const seenWords = new Set(words.map((w) => w.word.trim().toLowerCase()));
    const addRows = rawRows.filter((r) => {
      const key = r[0].trim().toLowerCase();
      if (seenWords.has(key)) return false;
      seenWords.add(key);
      return true;
    });
    if (addRows.length === 0) { setImportMsg(t("取り込める行がありませんでした")); return; }
    const base = Date.now();
    setWords((p) => [...p, ...addRows.map((r, i) => ({ id: base + i, word: r[0].trim(), meaning: r[1].trim(), example: (r[2] ?? "").trim(), tag: (r[3] ?? "").trim(), known: false, correct: 0, wrong: 0 }))]);
    setImportText("");
    setImportMsg(`${addRows.length}${t("件取り込みました")}`);
  };
  const csv = [
    "word,meaning,example,tag,known,correct,wrong",
    ...words.map((w) => [w.word, w.meaning, w.example, w.tag, w.known ? 1 : 0, w.correct, w.wrong].map(csvCell).join(",")),
  ].join("\n");
  const shownCsv = [
    "word,meaning,example,tag,known,correct,wrong",
    ...shown.map((w) => [w.word, w.meaning, w.example, w.tag, w.known ? 1 : 0, w.correct, w.wrong].map(csvCell).join(",")),
  ].join("\n");

  return (
    <div className={ROOT}>
      <Head icon="letter-text" title={t("英単語帳")} sub={t("単語を登録してフラッシュカードと4択クイズで覚える")} acc="violet" />
      <p className="text-xs text-slate-400">{t("単語・意味・例文・タグを登録します。フラッシュカードで表裏を確認し、4択クイズで正答率を記録します。間違えた単語は苦手として自動で抽出されます。CSVの出力と貼り付け取り込みに対応します。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-4 gap-2">
        <Kpi k={t("登録単語")} v={`${words.length}`} acc="violet" />
        <Kpi k={t("覚えた")} v={`${knownCount}`} acc="violet" />
        <Kpi k={t("クイズ正答率")} v={accuracy === null ? "—" : `${accuracy}%`} acc="violet" />
        <Kpi k={t("苦手単語")} v={`${weakWords.length}`} acc="violet" />
      </div>
      <div className="flex flex-wrap gap-1">
        {(["list", "card", "quiz"] as VocabMode[]).map((m) => (
          <button key={m} className={mode === m ? BTN : BTN2} onClick={() => setMode(m)}>
            {m === "list" ? t("単語一覧") : m === "card" ? t("フラッシュカード") : t("4択クイズ")}
          </button>
        ))}
        <label className="ml-2 flex items-center gap-1 self-center text-xs text-slate-400">
          <input type="checkbox" checked={weakOnly} onChange={(e) => { setWeakOnly(e.target.checked); setCardIx(0); setQuiz(null); setQuizAsked([]); }} />
          {t("苦手だけ")}
        </label>
        {words.length > 0 && <span className="ml-auto"><CopyBtn text={csv} label={t("CSVでコピー")} /></span>}
        {words.length > 0 && <DownloadBtn text={csv} filename="vocab.csv" label={t("CSVをダウンロード")} />}
        {deletedWord && <button className={BTN2} onClick={undoDeleteWord} aria-label={`${deletedWord.word.word} ${t("元に戻す")}`} title={t("元に戻す")}>↩ {deletedWord.word.word} {t("元に戻す")}</button>}
      </div>

      {mode === "list" && (
        <>
          <div className="flex flex-wrap gap-2">
            <input className={`${IN} min-w-32 flex-1`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("単語・意味・例文で検索")} />
            <label className={LBL}>{t("タグ")}
              <select className={`${IN} w-32`} value={tagFilter} onChange={(e) => setTagFilter(e.target.value)}>
                <option value="">{t("すべて")}</option>
                {tags.map((tg) => <option key={tg} value={tg}>{tg}</option>)}
              </select>
            </label>
            <label className={LBL}>{t("並び替え")}
              <select className={`${IN} w-32`} value={sortBy} onChange={(e) => setSortBy(e.target.value as "added" | "alpha" | "weak" | "accuracy")}>
                <option value="added">{t("登録単語")}</option>
                <option value="alpha">ABC</option>
                <option value="weak">{t("苦手単語")}</option>
                <option value="accuracy">{t("クイズ正答率")}</option>
              </select>
            </label>
          </div>
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              <button className={tagFilter === "" ? BTN : BTN2} onClick={() => setTagFilter("")}>{t("すべて")}</button>
              {tags.map((tg) => (
                <button key={tg} className={tagFilter === tg ? BTN : BTN2} onClick={() => setTagFilter(tg)} aria-pressed={tagFilter === tg}>#{tg}（{words.filter((w) => w.tag === tg).length}）</button>
              ))}
            </div>
          )}
          {initials.length > 1 && (
            <div className="flex flex-wrap gap-1">
              <button className={initialFilter === "" ? BTN : BTN2} onClick={() => setInitialFilter("")} aria-pressed={initialFilter === ""}>{t("すべて")}</button>
              {initials.map((c) => (
                <button key={c} className={initialFilter === c ? BTN : BTN2} onClick={() => setInitialFilter(initialFilter === c ? "" : c)} aria-pressed={initialFilter === c} aria-label={`${c} ${t("単語")}`} title={c}>{c}（{words.filter((w) => w.word.trim().charAt(0).toUpperCase() === c).length}）</button>
              ))}
            </div>
          )}
          {words.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {([["", t("すべて")], ["known", t("覚えた")], ["unknown", t("まだ")], ["weak", t("苦手単語")]] as const).map(([key, label]) => (
                <button key={key || "all"} className={statusFilter === key ? BTN : BTN2} onClick={() => setStatusFilter(key)}>{label}</button>
              ))}
              <button className={maskMeanings ? BTN : BTN2} onClick={() => { setMaskMeanings((v) => !v); setRevealedIds(new Set()); }} aria-pressed={maskMeanings} aria-label={`${t("意味")} 👁`} title={t("意味")}><LucideGlyph name="eye" size={14} /> {t("意味")}</button>
              <button className={exampleOnly ? BTN : BTN2} onClick={() => { setExampleOnly((v) => !v); setExampleMissingOnly(false); }} aria-pressed={exampleOnly} aria-label={t("例文ありのみ")} title={t("例文ありのみ")}><LucideGlyph name="pencil" size={12} /> {t("例文ありのみ")}</button>
              <button className={exampleMissingOnly ? BTN : BTN2} onClick={() => { setExampleMissingOnly((v) => !v); setExampleOnly(false); }} aria-pressed={exampleMissingOnly} aria-label={t("例文なしのみ")} title={t("例文なしのみ")}><LucideGlyph name="pencil" size={12} /><LucideGlyph name="x" size={12} /> {t("例文なしのみ")}</button>
              <button className={untaggedOnly ? BTN : BTN2} onClick={() => setUntaggedOnly((v) => !v)} aria-pressed={untaggedOnly} aria-label={t("タグなしのみ")} title={t("タグなしのみ")}>🏷 {t("タグなしのみ")}</button>
              <button className={BTN2} onClick={() => setShownKnown(true)} disabled={shown.length === 0 || allShownKnown} aria-label={`✓ ${t("すべて")}`} title={`✓ ${t("すべて")}`}><LucideGlyph name="check" size={13} /> {t("すべて")}</button>
              <button className={BTN2} onClick={() => setShownKnown(false)} disabled={!anyShownKnown} aria-label={`☐ ${t("すべて")}`} title={`☐ ${t("すべて")}`}><LucideGlyph name="square" size={13} /> {t("すべて")}</button>
              <button className={BTN2} onClick={resetShownStats} disabled={!anyShownAnswered} aria-label={t("スコアをリセット")} title={t("スコアをリセット")}><LucideGlyph name="check" size={12} /><LucideGlyph name="x" size={12} /> {t("スコアをリセット")}</button>
              <input className={`${IN} w-28`} value={bulkTag} onChange={(e) => setBulkTag(e.target.value)} placeholder={t("タグ")} list="vocab-tags" aria-label={t("表示中をこのタグへ変更")} onKeyDown={(e) => e.key === "Enter" && setShownTag()} />
              <button className={BTN2} onClick={setShownTag} disabled={shown.length === 0 || !bulkTag.trim()} aria-label={t("表示中をこのタグへ変更")} title={t("表示中をこのタグへ変更")}>🏷 {t("表示中をこのタグへ変更")}</button>
              <button className={BTN2} onClick={clearShownTag} disabled={!anyShownTagged} aria-label={t("タグを外す")} title={t("タグを外す")}>🏷✕ {t("タグを外す")}</button>
              {shown.length > 0 && <CopyBtn text={shown.map((w) => `${w.known ? "✓ " : ""}${w.word} — ${w.meaning}`).join("\n")} label={t("表示中をコピー")} />}
              {shown.some((w) => !w.known) && <CopyBtn text={shown.filter((w) => !w.known).map((w) => `${w.word} — ${w.meaning}`).join("\n")} label={`${t("まだ")} ${t("コピー")}`} />}
              {shown.length > 0 && <CopyBtn text={shownCsv} label={`${t("CSVでコピー")}（${t("表示中をコピー")}）`} />}
              {shown.length > 0 && <DownloadBtn text={shownCsv} filename="vocab-shown.csv" label={`${t("CSVをダウンロード")}（${t("表示中をコピー")}）`} />}
              <button className={BTN2} onClick={deleteShownWords} disabled={shown.length === 0} aria-label={t("表示中を削除")} title={t("表示中を削除")}><LucideGlyph name="x" size={13} /> {t("表示中を削除")}</button>
              <button className={BTN2} onClick={reverseWords} disabled={sortBy !== "added" || words.length <= 1} aria-label={t("並びを逆にする")} title={t("並びを逆にする")}><LucideGlyph name="arrow-up-down" size={13} /> {t("並びを逆にする")}</button>
              <span className="ml-auto font-mono text-xs text-slate-400">{shown.length} / {words.length}</span>
            </div>
          )}
          <div className="flex flex-col gap-1">
            {shown.length === 0 && <p className="text-sm text-slate-400">{words.length > 0 && statusFilter === "weak" ? t("苦手な単語はありません。") : words.length > 0 && untaggedOnly ? t("該当する単語がありません") : t("まだ単語が登録されていません。")}</p>}
            {shown.map((w) => (
              <div key={w.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-1.5 ring-1 ring-slate-700">
                {editWordId === w.id ? (
                  <>
                    <input className={`${IN} min-w-24 flex-1`} value={editWord} onChange={(e) => setEditWord(e.target.value)} placeholder={t("単語（例：apple）")} autoFocus />
                    <input className={`${IN} min-w-24 flex-1`} value={editMeaning} onChange={(e) => setEditMeaning(e.target.value)} placeholder={t("意味（例：りんご）")} onKeyDown={(e) => e.key === "Enter" && saveWord()} />
                    <input className={`${IN} min-w-28 flex-1`} value={editExample} onChange={(e) => setEditExample(e.target.value)} placeholder={t("例文")} />
                    <input className={`${IN} w-24`} value={editTag} onChange={(e) => setEditTag(e.target.value)} placeholder={t("タグ")} list="vocab-tags" />
                    <button className={BTN2} onClick={saveWord} disabled={!editWord.trim() || !editMeaning.trim()}>{t("保存")}</button>
                    <button className={BTN2} onClick={() => setEditWordId(null)}>{t("キャンセル")}</button>
                  </>
                ) : (
                  <>
                    <span className="min-w-28 flex-1"><b>{w.word}</b>{maskMeanings && !revealedIds.has(w.id) ? (
                      <button className="block text-left text-xs text-slate-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setRevealedIds((p) => new Set(p).add(w.id))} aria-label={`${w.word}の意味を表示`} title={t("意味")}>••••••{w.tag ? ` ／ #${w.tag}` : ""}</button>
                    ) : (
                      <span className="block text-xs text-slate-400">{w.meaning}{w.example ? ` ／ ${w.example}` : ""}{w.tag ? ` ／ #${w.tag}` : ""}</span>
                    )}</span>
                    <span className="font-mono text-xs text-slate-400"><LucideGlyph name="check" size={11} />{w.correct} <LucideGlyph name="x" size={11} />{w.wrong}</span>
                    {w.correct + w.wrong > 0 && (
                      <span className="font-mono text-xs text-slate-400" title={t("クイズ正答率")}>{Math.round((w.correct / (w.correct + w.wrong)) * 100)}%</span>
                    )}
                    <button className={BTN2} onClick={() => setWords((p) => p.map((x) => (x.id === w.id ? { ...x, correct: 0, wrong: 0 } : x)))} disabled={w.correct + w.wrong === 0} aria-label={`${w.word} ${t("スコアをリセット")}`} title={t("スコアをリセット")}><LucideGlyph name="check" size={12} /><LucideGlyph name="x" size={12} /></button>
                    <button className={BTN2} onClick={() => moveWordToEdge(w.id, "first")} disabled={sortBy !== "added" || words.findIndex((x) => x.id === w.id) <= 0} aria-label={`${w.word}を先頭へ移動`} title={`${w.word}を先頭へ移動`}>⤒</button>
                    <button className={BTN2} onClick={() => moveWord(w.id, -1)} disabled={sortBy !== "added" || words.findIndex((x) => x.id === w.id) <= 0} aria-label={`${w.word}を上へ移動`} title={`${w.word}を上へ移動`}><LucideGlyph name="chevron-up" size={14} /></button>
                    <button className={BTN2} onClick={() => moveWord(w.id, 1)} disabled={sortBy !== "added" || words.findIndex((x) => x.id === w.id) >= words.length - 1} aria-label={`${w.word}を下へ移動`} title={`${w.word}を下へ移動`}><LucideGlyph name="chevron-down" size={14} /></button>
                    <button className={BTN2} onClick={() => moveWordToEdge(w.id, "last")} disabled={sortBy !== "added" || words.findIndex((x) => x.id === w.id) >= words.length - 1} aria-label={`${w.word}を末尾へ移動`} title={`${w.word}を末尾へ移動`}>⤓</button>
                    <button className={BTN2} onClick={() => setWords((p) => p.map((x) => (x.id === w.id ? { ...x, known: !x.known } : x)))}>{w.known ? <I18nText jp={"覚えた"} /> : t("まだ")}</button>
                    <button className={BTN2} onClick={() => speakWord(w.word)} aria-label={`${w.word} ${t("読み上げ")}`} title={t("読み上げ")}><LucideGlyph name="volume-2" size={15} /></button>
                    <button className={BTN2} onClick={() => jumpToCard(w)} aria-label={`${w.word} ${t("フラッシュカード")}`} title={t("フラッシュカード")}>🃏</button>
                    <button className={BTN2} onClick={() => startQuizWithWord(w)} disabled={words.length < 4} aria-label={`${w.word} ${t("4択クイズ")}`} title={t("4択クイズ")}><LucideGlyph name="target" size={14} /></button>
                    <button className={BTN2} onClick={() => { setEditWordId(w.id); setEditWord(w.word); setEditMeaning(w.meaning); setEditExample(w.example); setEditTag(w.tag); }}>{t("編集")}</button>
                    <button className={BTN2} onClick={() => duplicateWord(w)} aria-label={`${w.word}を複製`} title={`${w.word}を複製`}><LucideGlyph name="copy" size={13} /></button>
                    <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${w.word}を削除`} onClick={() => deleteWord(w)}><LucideGlyph name="x" size={13} /></button>
                  </>
                )}
              </div>
            ))}
          </div>
          <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
            <div className={SECT}>{t("単語を追加")}</div>
            <div className="mt-2 flex flex-wrap gap-2">
              <input className={`${IN} min-w-28 flex-1`} value={word} onChange={(e) => setWord(e.target.value)} placeholder={t("単語（例：apple）")} />
              <input className={`${IN} min-w-28 flex-1`} value={meaning} onChange={(e) => setMeaning(e.target.value)} placeholder={t("意味（例：りんご）")} onKeyDown={(e) => e.key === "Enter" && add()} />
              <input className={`${IN} min-w-32 flex-1`} value={example} onChange={(e) => setExample(e.target.value)} placeholder={t("例文")} />
              <input className={`${IN} w-28`} value={tag} onChange={(e) => setTag(e.target.value)} placeholder={t("タグ")} list="vocab-tags" />
              <datalist id="vocab-tags">{tags.map((tg) => <option key={tg} value={tg} />)}</datalist>
              <button className={`${BTN} self-end`} onClick={add}>{t("追加")}</button>
            </div>
            {addWordMsg && <p className="mt-1 text-xs text-rose-300">{addWordMsg}</p>}
          </div>
          <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
            <div className={SECT}>{t("CSVを取り込む")}</div>
            <p className="mt-1 text-xs text-slate-400">{t("1行につき「単語,意味,例文,タグ」の形式で貼り付けてください。")}{t("登録済みの単語は取り込みません。")}</p>
            <textarea className={`${IN} mt-2 h-24 w-full font-mono`} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={"apple,りんご,I eat an apple.,food"} />
            <div className="mt-2 flex items-center gap-2">
              <button className={BTN} onClick={doImport} disabled={!importText.trim()}>{t("取り込む")}</button>
              <FileLoadBtn onText={(txt) => { setImportText(txt); setImportMsg(""); }} />
              {importMsg && <span className="text-xs text-emerald-300">{importMsg}</span>}
            </div>
          </div>
        </>
      )}

      {mode === "card" && (
        <div className="rounded-2xl bg-slate-800/60 p-4 ring-1 ring-slate-700">
          {tags.length > 0 && (
            <div className="mb-3 text-center">
              <label className={`${LBL} inline-flex`}>{t("タグ")}
                <select className={`${IN} w-32`} value={cardTag} onChange={(e) => { setCardTag(e.target.value); setCardIx(0); setFlipped(false); }} aria-label={t("タグ")}>
                  <option value="">{t("すべて")}</option>
                  {tags.map((tg) => <option key={tg} value={tg}>{tg}（{words.filter((w) => w.tag === tg).length}）</option>)}
                </select>
              </label>
            </div>
          )}
          {card ? (
            <>
              <div className="text-center text-xs text-slate-400">{Math.min(cardIx, cardPool.length - 1) + 1} / {cardPool.length}</div>
              <div className="mt-1 flex items-center justify-center gap-2 text-center font-mono text-xs text-slate-400">
                {card.tag && <span>#{card.tag}</span>}
                <span><LucideGlyph name="check" size={11} />{card.correct} <LucideGlyph name="x" size={11} />{card.wrong}</span>
                {card.correct + card.wrong > 0 && <span title={t("クイズ正答率")}>{t("クイズ正答率")} {Math.round((card.correct / (card.correct + card.wrong)) * 100)}%</span>}
                <span>{card.known ? <I18nText jp={"覚えた"} /> : t("まだ")}</span>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-900/70 ring-1 ring-slate-700">
                  <div className="h-full bg-violet-500 transition-all" style={{ width: `${cardPool.length > 0 ? Math.round((cardPool.filter((w) => w.known).length / cardPool.length) * 100) : 0}%` }} />
                </div>
                <span className="font-mono text-[11px] text-slate-500">{t("覚えた")} {cardPool.filter((w) => w.known).length}/{cardPool.length}</span>
              </div>
              <button className="mt-2 block w-full rounded-2xl bg-violet-500/10 px-4 py-10 text-center ring-1 ring-violet-500/40 transition active:scale-[0.98]" onClick={() => setFlipped((f) => !f)}>
                {flipped ? (
                  <>
                    <span className="block text-2xl font-semibold">{cardReverse ? card.word : card.meaning}</span>
                    {card.example && <span className="mt-2 block text-sm text-slate-400">{cardMaskExample ? "••••••" : card.example}</span>}
                  </>
                ) : cardReverse ? (
                  <>
                    <span className="block text-2xl font-semibold">{card.meaning}</span>
                    {cardCloze && card.example && <span className="mt-2 block text-sm text-slate-400">{cardClozeText}</span>}
                  </>
                ) : (
                  <>
                    <span className="block text-3xl font-bold">{card.word}</span>
                    {cardCloze && card.example && <span className="mt-2 block text-sm text-slate-400">{cardClozeText}</span>}
                  </>
                )}
                <span className="mt-3 block text-xs text-slate-400">{t("タップで反転")}</span>
              </button>
              <div className="mt-1 text-center text-[11px] text-slate-500">{t("←→キーで移動、スペースで反転、クイズは1〜4キーで回答")}</div>
              <div className="mt-3 flex justify-center gap-2">
                <button className={BTN2} onClick={firstCard} disabled={cardPool.length <= 1 || Math.min(cardIx, cardPool.length - 1) === 0} aria-label={t("最初のカード")} title={t("最初のカード")}><LucideGlyph name="skip-back" size={14} /></button>
                <button className={BTN2} onClick={prevCard} disabled={cardPool.length <= 1} aria-label={t("フラッシュカード")} title={t("フラッシュカード")}><LucideGlyph name="chevron-left" size={14} /></button>
                <button className={BTN2} onClick={prevUnknownCard} disabled={!hasPrevUnknownCard} aria-label={`${t("まだ")} ${t("フラッシュカード")}`} title={`${t("まだ")} ${t("フラッシュカード")}`}><LucideGlyph name="chevron-left" size={13} /> <LucideGlyph name="square" size={12} /> {t("まだ")}</button>
                <button className={BTN2} onClick={() => markCard(false)}>{t("まだ")}</button>
                <button className={BTN} onClick={() => markCard(true)}>{t("知ってる")}</button>
                <button className={BTN2} onClick={nextUnknownCard} disabled={!hasNextUnknownCard} aria-label={`${t("まだ")} ${t("フラッシュカード")}`} title={`${t("まだ")} ${t("フラッシュカード")}`}><LucideGlyph name="square" size={13} /> {t("まだ")} →</button>
                <button className={BTN2} onClick={nextCard} disabled={cardPool.length <= 1} aria-label={t("フラッシュカード")} title={t("フラッシュカード")}><LucideGlyph name="chevron-right" size={14} /></button>
                <button className={BTN2} onClick={lastCard} disabled={cardPool.length <= 1 || Math.min(cardIx, cardPool.length - 1) === cardPool.length - 1} aria-label={t("最後のカード")} title={t("最後のカード")}><LucideGlyph name="skip-forward" size={14} /></button>
                <button className={BTN2} onClick={shuffleCard} disabled={cardPool.length <= 1} aria-label={t("フラッシュカード")} title={t("フラッシュカード")}><LucideGlyph name="shuffle" size={14} /></button>
                <button className={cardAuto ? BTN : BTN2} onClick={() => setCardAuto((v) => !v)} disabled={cardPool.length <= 1} aria-pressed={cardAuto} aria-label={t("フラッシュカード")} title={t("フラッシュカード")}>{cardAuto ? "⏸" : "▶"}</button>
                <select className={`${IN} w-20`} value={cardAutoMs} onChange={(e) => setCardAutoMs(parseInt(e.target.value, 10) || 2500)} aria-label="自動再生の間隔" title="自動再生の間隔">
                  <option value={1500}>1.5秒</option>
                  <option value={2500}>2.5秒</option>
                  <option value={4000}>4秒</option>
                </select>
                <button className={cardAutoSpeak ? BTN : BTN2} onClick={() => setCardAutoSpeak((v) => !v)} aria-pressed={cardAutoSpeak} aria-label={`${t("読み上げ")} ${t("自動")}`} title={`${t("読み上げ")} ${t("自動")}`}><LucideGlyph name="volume-2" size={14} />{t("自動")}</button>
                <button className={BTN2} onClick={() => speakWord(card.word)} aria-label={`${card.word} ${t("読み上げ")}`} title={t("読み上げ")}><LucideGlyph name="volume-2" size={15} /></button>
                <button className={BTN2} onClick={() => speakWord(card.example)} disabled={!card.example} aria-label={`${t("例文")} ${t("読み上げ")}`} title={`${t("例文")} ${t("読み上げ")}`}><LucideGlyph name="volume-2" size={14} /> {t("例文")}</button>
                <button className={cardMaskExample ? BTN : BTN2} onClick={() => setCardMaskExample((v) => !v)} disabled={!card.example} aria-pressed={cardMaskExample} aria-label={`${t("例文")} 👁`} title={t("例文")}><LucideGlyph name="eye" size={14} /> {t("例文")}</button>
                <button className={cardCloze ? BTN : BTN2} onClick={() => setCardCloze((v) => !v)} disabled={!card.example} aria-pressed={cardCloze} aria-label={`${t("例文")} ＿＿`} title={`${t("例文")} ＿＿`}>＿＿ {t("例文")}</button>
                <button className={BTN2} onClick={() => startQuizWithWord(card)} disabled={words.length < 4} aria-label={`${card.word} ${t("4択クイズ")}`} title={t("4択クイズ")}><LucideGlyph name="target" size={14} /></button>
                <button className={BTN2} onClick={() => { setEditWordId(card.id); setEditWord(card.word); setEditMeaning(card.meaning); setEditExample(card.example); setEditTag(card.tag); setMode("list"); }} aria-label={`${card.word} ${t("編集")}`} title={t("編集")}>{t("編集")}</button>
                <CopyBtn text={`${card.word} — ${card.meaning}${card.example ? ` ／ ${card.example}` : ""}`} label={t("コピー")} />
                <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={deleteCard} aria-label={`${card.word}を削除`} title={`${card.word}を削除`}><LucideGlyph name="x" size={13} /></button>
                <button className={cardReverse ? BTN : BTN2} onClick={() => { setCardReverse((v) => !v); setFlipped(false); }} aria-pressed={cardReverse} aria-label={t("意味から表示")} title={t("意味から表示")}><LucideGlyph name="arrow-right-left" size={13} /> {t("意味")}</button>
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-400">{cardTag ? t("該当する単語がありません") : weakOnly ? t("苦手な単語はありません。") : t("まだ単語が登録されていません。")}</p>
          )}
        </div>
      )}

      {mode === "quiz" && (
        <div className="rounded-2xl bg-slate-800/60 p-4 ring-1 ring-slate-700">
          <div className="mb-3 text-center">
            <button className={quizReverse ? BTN : BTN2} onClick={() => { setQuizReverse((v) => !v); setQuiz(null); }} aria-pressed={quizReverse} aria-label={t("意味から表示")} title={t("意味から表示")}><LucideGlyph name="arrow-right-left" size={13} /> {t("意味")}</button>
            <button className={`${quizAutoNext ? BTN : BTN2} ml-2`} onClick={() => setQuizAutoNext((v) => !v)} aria-pressed={quizAutoNext} aria-label={`${t("次の問題")}（${t("自動")}）`} title={t("次の問題")}><LucideGlyph name="skip-forward" size={13} /> {t("次の問題")}</button>
            {tags.length > 0 && (
              <label className={`${LBL} ml-2 inline-flex`}>{t("タグ")}
                <select className={`${IN} w-32`} value={quizTag} onChange={(e) => { setQuizTag(e.target.value); setQuiz(null); setQuizAsked([]); }} aria-label={t("タグ")}>
                  <option value="">{t("すべて")}</option>
                  {tags.map((tg) => <option key={tg} value={tg}>{tg}（{words.filter((w) => w.tag === tg).length}）</option>)}
                </select>
              </label>
            )}
            {quizPoolCount > 0 && <span className="ml-2 font-mono text-[11px] text-slate-500" title={t("4択クイズ")}><LucideGlyph name="target" size={13} /> {quizAskedInPool} / {quizPoolCount}</span>}
            <div className="mt-1 text-[11px] text-slate-500">{t("←→キーで移動、スペースで反転、クイズは1〜4キーで回答")}</div>
          </div>
          {quizSession.correct + quizSession.wrong > 0 || quizSkipped > 0 ? (
            <div className="mb-3 flex items-center justify-center gap-2 text-center font-mono text-xs text-slate-400">
              <span><LucideGlyph name="check" size={11} />{quizSession.correct} <LucideGlyph name="x" size={11} />{quizSession.wrong}</span>
              {quizSession.correct + quizSession.wrong > 0 && <span>{t("クイズ正答率")} {Math.round((quizSession.correct / (quizSession.correct + quizSession.wrong)) * 100)}%</span>}
              {quizSkipped > 0 && <span title={t("スキップ")}><LucideGlyph name="skip-forward" size={12} />{quizSkipped}</span>}
              {quizStreak >= 2 && <span className="font-semibold text-amber-300" title={t("正解！")}><LucideGlyph name="flame" size={12} />{quizStreak}</span>}
              {quizBestStreak >= 2 && <span title={t("最高")}>{t("最高")} <LucideGlyph name="flame" size={12} />{quizBestStreak}</span>}
              {quizMissed.length > 0 && <button className={BTN2} onClick={startReviewQuiz} aria-label={`${t("苦手単語")} ${t("4択クイズ")}`} title={t("苦手単語")}><LucideGlyph name="rotate-cw" size={13} /> {t("苦手単語")}（{quizMissed.length}）</button>}
              {quizSession.correct + quizSession.wrong > 0 && <CopyBtn text={`○${quizSession.correct} ✕${quizSession.wrong}\n${t("クイズ正答率")} ${Math.round((quizSession.correct / (quizSession.correct + quizSession.wrong)) * 100)}%${quizBestStreak >= 2 ? `\n${t("最高")} 🔥${quizBestStreak}` : ""}${quizSkipped > 0 ? `\n${t("スキップ")} ${quizSkipped}` : ""}${quizMissed.length > 0 ? `\n${t("苦手単語")}: ${words.filter((w) => quizMissed.includes(w.id)).map((w) => w.word).join(", ")}` : ""}`} label={t("コピー")} />}
              <button className={BTN2} onClick={() => { setQuizSession({ correct: 0, wrong: 0 }); setQuizStreak(0); setQuizBestStreak(0); setQuizMissed([]); setQuizSkipped(0); setQuizAsked([]); }}>{t("スコアをリセット")}</button>
            </div>
          ) : null}
          {words.length < 4 ? (
            <p className="text-sm text-slate-400">{t("クイズには4つ以上の単語が必要です。")}</p>
          ) : quiz && quizWord ? (
            <>
              <div className="text-center text-xs text-slate-400">{quizReverse ? t("意味") : t("この単語の意味は？")}<span className="ml-2 font-mono"><LucideGlyph name="timer" size={12} /> {quizElapsed}{t("秒")}</span></div>
              <div className="mt-1 flex items-center justify-center gap-2">
                <span className="text-center text-3xl font-bold">{quizReverse ? quizWord.meaning : quizWord.word}</span>
                {!quizReverse && <button className={BTN2} onClick={() => speakWord(quizWord.word)} aria-label={`${quizWord.word} ${t("読み上げ")}`} title={t("読み上げ")}><LucideGlyph name="volume-2" size={15} /></button>}
              </div>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {quiz.choices.map((c) => {
                  const isAnswer = c === (quizReverse ? quizWord.word : quizWord.meaning);
                  const picked = quiz.picked === c;
                  const eliminated = (quiz.eliminated ?? []).includes(c);
                  return (
                    <button key={c} className={`${BTN2} ${quiz.picked !== null && isAnswer ? "!bg-emerald-600 !text-white" : picked ? "!bg-rose-600 !text-white" : ""} ${eliminated ? "line-through opacity-40" : ""}`} onClick={() => answerQuiz(c)} disabled={quiz.picked !== null || eliminated}>
                      {c}
                    </button>
                  );
                })}
              </div>
              {quiz.picked === null && (
                <div className="mt-3 text-center">
                  <div className="flex items-center justify-center gap-2">
                    <button className={BTN2} onClick={() => setQuiz({ ...quiz, hint: true })} disabled={quiz.hint} aria-label={t("ヒント")} title={t("ヒント")}><LucideGlyph name="lightbulb" size={13} /> {t("ヒント")}</button>
                    <button className={BTN2} onClick={eliminateTwoChoices} disabled={!!quiz.eliminated} aria-label={t("選択肢を2つ消す")} title={t("選択肢を2つ消す")}><LucideGlyph name="scissors" size={13} /> {t("選択肢を2つ消す")}</button>
                    <button className={BTN2} onClick={shuffleChoices} aria-label={t("選択肢を並び替え")} title={t("選択肢を並び替え")}><LucideGlyph name="shuffle" size={13} /> {t("選択肢を並び替え")}</button>
                    <button className={BTN2} onClick={skipQuiz} aria-label={`${t("スキップ")} ${t("次の問題")}`} title={t("スキップ")}>{t("次の問題")}</button>
                  </div>
                  {quiz.hint && (
                    <div className="mt-2 text-sm text-slate-400">
                      {quizWord.example ? (
                        <><span className="text-xs text-slate-500">{t("例文")}：</span>{quizWord.example}</>
                      ) : (
                        <span className="font-mono">{(quizReverse ? quizWord.word : quizWord.meaning).charAt(0)}…</span>
                      )}
                    </div>
                  )}
                </div>
              )}
              {quiz.picked !== null && (
                <>
                  <div className="mt-3 flex items-center justify-center gap-3">
                    <span className={quiz.picked === (quizReverse ? quizWord.word : quizWord.meaning) ? "font-semibold text-emerald-300" : "font-semibold text-rose-300"}>
                      {quiz.picked === (quizReverse ? quizWord.word : quizWord.meaning) ? t("正解！") : `${t("不正解。正解は")}「${quizReverse ? quizWord.word : quizWord.meaning}」`}
                    </span>
                    <button className={BTN} onClick={() => startQuiz(quiz.wordId)}>{t("次の問題")}</button>
                    <button className={BTN2} onClick={() => buildQuiz(quizWord)} aria-label={`${quizWord.word} ${t("同じ単語でもう一度")}`} title={t("同じ単語でもう一度")}><LucideGlyph name="target" size={13} /> {t("もう一度")}</button>
                    <button className={BTN2} onClick={() => jumpToCard(quizWord)} aria-label={`${quizWord.word} ${t("フラッシュカード")}`} title={t("フラッシュカード")}>🃏</button>
                    <button className={BTN2} onClick={() => setWords((p) => p.map((w) => (w.id === quizWord.id ? { ...w, known: !w.known } : w)))} aria-label={`${quizWord.word} ${quizWord.known ? t("まだ") : t("覚えた")}`} title={quizWord.known ? t("まだ") : t("覚えた")}>{quizWord.known ? <I18nText jp={"覚えた"} /> : t("まだ")}</button>
                  </div>
                  {quizWord.example && (
                    <div className="mt-2 text-center text-sm text-slate-400">
                      <span className="text-xs text-slate-500">{t("例文")}：</span>{quizWord.example}
                    </div>
                  )}
                  <div className="mt-1 text-center font-mono text-xs text-slate-400"><LucideGlyph name="check" size={11} />{quizWord.correct} <LucideGlyph name="x" size={11} />{quizWord.wrong}</div>
                </>
              )}
            </>
          ) : (
            <div className="text-center">
              <button className={BTN} onClick={() => startQuiz()} disabled={quizPoolCount === 0}>{t("クイズを開始")}</button>
              {weakOnly && weakWords.length === 0 && <p className="mt-2 text-sm text-slate-400">{t("苦手な単語はありません。")}</p>}
            </div>
          )}
          {weakWords.length > 0 && (
            <div className="mt-4">
              <div className={SECT}>{t("苦手単語")}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {weakWords.slice(0, 30).map((w) => <button key={w.id} className="rounded-full bg-rose-500/15 px-2 py-0.5 text-xs text-rose-300 ring-1 ring-rose-400/40 transition active:scale-[0.98]" onClick={() => jumpToCard(w)} aria-label={`${w.word} ${t("フラッシュカード")}`} title={t("フラッシュカード")}>{w.word}（<LucideGlyph name="x" size={10} />{w.wrong}）</button>)}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- 持ち物リスト ---------------- */
export interface PackItem { id: number; name: string; category: string; checked: boolean; starred?: boolean; qty?: number }
export interface PackList { id: number; name: string; items: PackItem[] }
const PACK_TEMPLATES: Record<string, { name: string; items: [string, string][] }> = {
  domestic: { name: "国内旅行", items: [["着替え", "衣類"], ["下着・靴下", "衣類"], ["パジャマ", "衣類"], ["洗面用具", "日用品"], ["歯ブラシ", "日用品"], ["タオル", "日用品"], ["スマホ充電器", "ガジェット"], ["モバイルバッテリー", "ガジェット"], ["財布", "貴重品"], ["保険証", "貴重品"], ["常備薬", "健康"], ["折りたたみ傘", "その他"]] },
  overseas: { name: "海外旅行", items: [["パスポート", "貴重品"], ["航空券・予約控え", "貴重品"], ["クレジットカード", "貴重品"], ["現地通貨", "貴重品"], ["着替え", "衣類"], ["洗面用具", "日用品"], ["スマホ充電器", "ガジェット"], ["変換プラグ", "ガジェット"], ["モバイルバッテリー", "ガジェット"], ["常備薬", "健康"], ["海外旅行保険の控え", "貴重品"], ["スリッパ", "その他"]] },
  camp: { name: "キャンプ", items: [["テント", "装備"], ["寝袋", "装備"], ["マット", "装備"], ["ランタン", "装備"], ["バーナー・燃料", "調理"], ["クッカー・食器", "調理"], ["食材", "食料"], ["飲み物", "食料"], ["着替え", "衣類"], ["防寒着", "衣類"], ["虫よけ", "日用品"], ["救急セット", "健康"]] },
  disaster: { name: "防災", items: [["飲料水", "食料"], ["非常食", "食料"], ["懐中電灯", "装備"], ["乾電池", "装備"], ["携帯ラジオ", "装備"], ["モバイルバッテリー", "ガジェット"], ["スマホ充電器", "ガジェット"], ["救急セット", "健康"], ["常備薬", "健康"], ["マスク", "日用品"], ["ウェットティッシュ", "日用品"], ["現金", "貴重品"], ["身分証のコピー", "貴重品"]] },
  business: { name: "出張", items: [["ノートPC", "仕事"], ["PC充電器", "仕事"], ["名刺", "仕事"], ["資料・書類", "仕事"], ["着替え", "衣類"], ["スーツ・ネクタイ", "衣類"], ["洗面用具", "日用品"], ["スマホ充電器", "ガジェット"], ["常備薬", "健康"], ["財布", "貴重品"], ["社員証", "貴重品"], ["折りたたみ傘", "その他"]] },
};
export function PacklistApp() {
  const [lists, setLists] = useLocal<PackList[]>("webos.packlist.lists.v1", []);
  const [activeId, setActiveId] = useLocal<number>("webos.packlist.active.v1", 0);
  const [newListName, setNewListName] = useState("");
  const [template, setTemplate] = useState<string>("domestic");
  const [itemName, setItemName] = useState("");
  const [itemCat, setItemCat] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [itemQuery, setItemQuery] = useState("");
  const [hideChecked, setHideChecked] = useState(false);
  const [checkedOnly, setCheckedOnly] = useState(false);
  // ★（重要）フラグを付けたアイテムだけに絞り込む表示（チェック状態とは別の軸で、忘れると困る物だけを先に確認できる）
  const [starredOnly, setStarredOnly] = useState(false);
  const [editingListName, setEditingListName] = useState(false);
  const [editListName, setEditListName] = useState("");
  const [editItemId, setEditItemId] = useState<number | null>(null);
  const [editItemName, setEditItemName] = useState("");
  const [editItemCat, setEditItemCat] = useState("");
  const [editCat, setEditCat] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState("");
  const [bulkCat, setBulkCat] = useState("");
  const [packImportText, setPackImportText] = useState("");
  const [packImportMsg, setPackImportMsg] = useState("");
  const [globalQuery, setGlobalQuery] = useState("");
  const [crossUncheckedOnly, setCrossUncheckedOnly] = useState(false);
  const [crossCheckedOnly, setCrossCheckedOnly] = useState(false);
  const [deletedList, setDeletedList] = useState<{ list: PackList; index: number } | null>(null);
  const [deletedChecked, setDeletedChecked] = useState<{ listId: number; entries: { item: PackItem; index: number }[] } | null>(null);
  const [deletedCategory, setDeletedCategory] = useState<{ listId: number; name: string; entries: { item: PackItem; index: number }[] } | null>(null);
  const [deletedItem, setDeletedItem] = useState<{ listId: number; item: PackItem; index: number } | null>(null);
  const [collapsedCats, setCollapsedCats] = useState<Set<string>>(new Set());
  const [addItemMsg, setAddItemMsg] = useState("");
  const itemNameRef = useRef<HTMLInputElement>(null);

  const active = lists.find((l) => l.id === activeId) ?? lists[0] ?? null;
  const cats = useMemo(() => (active ? [...new Set(active.items.map((i) => i.category).filter(Boolean))].sort() : []), [active]);
  const shownItems = useMemo(() => (active ? active.items.filter((i) => {
    if (hideChecked && i.checked) return false;
    if (checkedOnly && !i.checked) return false;
    if (starredOnly && !i.starred) return false;
    if (catFilter && i.category !== catFilter) return false;
    const q = itemQuery.trim().toLowerCase();
    return !q || i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q);
  }) : []), [active, catFilter, itemQuery, hideChecked, checkedOnly, starredOnly]);
  // 全リスト横断検索：アイテム名・カテゴリが一致するものを全リストから集める（表示は最大30件）
  const crossMatches = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return [] as { listId: number; listName: string; item: PackItem }[];
    return lists.flatMap((l) => l.items
      .filter((i) => i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q))
      .filter((i) => !crossUncheckedOnly || !i.checked)
      .filter((i) => !crossCheckedOnly || i.checked)
      .map((i) => ({ listId: l.id, listName: l.name, item: i }))).slice(0, 30);
  }, [lists, globalQuery, crossUncheckedOnly, crossCheckedOnly]);
  const toggleCrossItem = (listId: number, itemId: number) => {
    // 横断検索の結果から、そのリストへ切り替えずにチェックだけを切り替える
    setLists((p) => p.map((l) => (l.id === listId ? { ...l, items: l.items.map((x) => (x.id === itemId ? { ...x, checked: !x.checked } : x)) } : l)));
  };
  const crossAllChecked = crossMatches.length > 0 && crossMatches.every((m) => m.item.checked);
  const crossAnyChecked = crossMatches.some((m) => m.item.checked);
  const setCrossChecked = (checked: boolean) => {
    // 横断検索に一致したアイテムだけを、リストを切り替えずにまとめてチェック／解除する
    const byList = new Map<number, Set<number>>();
    crossMatches.forEach((m) => {
      if (!byList.has(m.listId)) byList.set(m.listId, new Set());
      byList.get(m.listId)!.add(m.item.id);
    });
    if (byList.size === 0) return;
    setLists((p) => p.map((l) => (byList.has(l.id) ? { ...l, items: l.items.map((x) => (byList.get(l.id)!.has(x.id) ? { ...x, checked } : x)) } : l)));
  };
  const jumpToListItem = (m: { listId: number; item: PackItem }) => {
    // 該当リストへ切り替えて、そのアイテム名でリスト内検索をかけた状態にする
    setActiveId(m.listId);
    setCatFilter("");
    setHideChecked(false);
    setCheckedOnly(false);
    setStarredOnly(false);
    setItemQuery(m.item.name);
    setEditingListName(false);
    setEditItemId(null);
    setEditCat(null);
  };
  const toggleCatCollapsed = (cat: string) => {
    setCollapsedCats((p) => {
      const next = new Set(p);
      if (next.has(cat)) next.delete(cat); else next.add(cat);
      return next;
    });
  };
  const allCatsCollapsed = cats.length > 0 && cats.every((c) => collapsedCats.has(c));
  const toggleAllCatsCollapsed = () => {
    // 全カテゴリが畳まれていれば全部開き、そうでなければ全部畳む
    setCollapsedCats(allCatsCollapsed ? new Set() : new Set(cats));
  };
  const doneCount = active ? active.items.filter((i) => i.checked).length : 0;
  const pct = active && active.items.length > 0 ? Math.round((doneCount / active.items.length) * 100) : 0;
  const uncheckedText = active ? active.items.filter((i) => !i.checked).map((i) => `・${i.name}`).join("\n") : "";
  const checkedText = active ? active.items.filter((i) => i.checked).map((i) => `・${i.name}`).join("\n") : "";
  // 全リスト横断の未チェック一覧（リスト名ごとにまとめる。アクティブリスト単体の未チェックコピーとは別に、全リストの残りを一度に確認できる）
  const allUncheckedText = lists.filter((l) => l.items.some((i) => !i.checked)).map((l) => `${l.name}\n${l.items.filter((i) => !i.checked).map((i) => `・${i.name}`).join("\n")}`).join("\n\n");
  // 全リスト分を1ファイルにまとめたCSV（先頭列にリスト名を付け、単体リストのCSVと同じ列構成で出す）
  const allListsCsv = ["list,name,category,checked", ...lists.flatMap((l) => l.items.map((i) => [l.name, i.name, i.category, i.checked ? 1 : 0].map(csvCell).join(",")))].join("\n");
  // 選択中テンプレートのうち、アクティブリストにまだ無いアイテムの数（後から追加用）
  const tplNewCount = active ? PACK_TEMPLATES[template].items.filter(([name]) => !active.items.some((i) => i.name.trim().toLowerCase() === name.trim().toLowerCase())).length : 0;
  const appendTemplate = () => {
    if (!active || tplNewCount === 0) return;
    const tpl = PACK_TEMPLATES[template];
    const seen = new Set(active.items.map((i) => i.name.trim().toLowerCase()));
    const add = tpl.items.filter(([name]) => !seen.has(name.trim().toLowerCase()));
    const base = Date.now();
    patchActive((l) => ({ ...l, items: [...l.items, ...add.map(([name, category], i) => ({ id: base + i + 1, name, category, checked: false }))] }));
  };

  const createList = (fromTemplate: boolean) => {
    const tpl = PACK_TEMPLATES[template];
    const base = Date.now();
    const list: PackList = {
      id: base,
      name: newListName.trim() || (fromTemplate ? tpl.name : t("新しいリスト")),
      items: fromTemplate ? tpl.items.map(([name, category], i) => ({ id: base + i + 1, name, category, checked: false })) : [],
    };
    setLists((p) => [...p, list]);
    setActiveId(list.id);
    setNewListName("");
    setCatFilter("");
    setItemQuery("");
  };
  const patchActive = (fn: (l: PackList) => PackList) => {
    if (!active) return;
    setLists((p) => p.map((l) => (l.id === active.id ? fn(l) : l)));
  };
  const setItemQty = (id: number, delta: number) => {
    // アイテムの必要個数を1〜99の範囲で増減する（未設定は1として扱う。靴下×3のように同じ物を複数持っていく場合用）
    patchActive((l) => ({ ...l, items: l.items.map((x) => (x.id === id ? { ...x, qty: Math.min(99, Math.max(1, (x.qty ?? 1) + delta)) } : x)) }));
  };
  const duplicateList = (keepChecked = false) => {
    if (!active) return;
    const base = Date.now();
    let n = 2;
    let name = `${active.name} ${n}`;
    while (lists.some((l) => l.name === name)) { n += 1; name = `${active.name} ${n}`; }
    const copy: PackList = {
      id: base,
      name,
      items: active.items.map((i, ix) => ({ id: base + ix + 1, name: i.name, category: i.category, checked: keepChecked ? i.checked : false, qty: i.qty })),
    };
    setLists((p) => [...p, copy]);
    setActiveId(copy.id);
    setCatFilter("");
    setItemQuery("");
    setEditingListName(false);
  };
  const createListFromUnchecked = () => {
    // 未チェックのアイテムだけを未チェック状態で切り出した新規リストを作る（チェック済み版の対。残りの準備用）
    if (!active) return;
    const uncheckedItems = active.items.filter((i) => !i.checked);
    if (uncheckedItems.length === 0) return;
    const base = Date.now();
    let n = 2;
    let name = `${active.name} ${n}`;
    while (lists.some((l) => l.name === name)) { n += 1; name = `${active.name} ${n}`; }
    const list: PackList = {
      id: base,
      name,
      items: uncheckedItems.map((i, ix) => ({ id: base + ix + 1, name: i.name, category: i.category, checked: false, qty: i.qty })),
    };
    setLists((p) => [...p, list]);
    setActiveId(list.id);
    setCatFilter("");
    setItemQuery("");
    setEditingListName(false);
    setEditItemId(null);
    setEditCat(null);
  };
  const createListFromChecked = () => {
    // チェック済みアイテムだけを未チェック状態で切り出した新規リストを作る（元のリストはそのまま残す）
    if (!active) return;
    const checkedItems = active.items.filter((i) => i.checked);
    if (checkedItems.length === 0) return;
    const base = Date.now();
    let n = 2;
    let name = `${active.name} ${n}`;
    while (lists.some((l) => l.name === name)) { n += 1; name = `${active.name} ${n}`; }
    const list: PackList = {
      id: base,
      name,
      items: checkedItems.map((i, ix) => ({ id: base + ix + 1, name: i.name, category: i.category, checked: false, qty: i.qty })),
    };
    setLists((p) => [...p, list]);
    setActiveId(list.id);
    setCatFilter("");
    setItemQuery("");
    setEditingListName(false);
    setEditItemId(null);
    setEditCat(null);
  };
  const createListFromCategory = (cat: string) => {
    // このカテゴリのアイテムだけを未チェック状態で切り出した新規リストを作る（元のリストはそのまま残す）
    if (!active) return;
    const catItems = active.items.filter((i) => i.category === cat);
    if (catItems.length === 0) return;
    const base = Date.now();
    let name = `${active.name} - ${cat}`;
    let n = 2;
    while (lists.some((l) => l.name === name)) { name = `${active.name} - ${cat} ${n}`; n += 1; }
    const list: PackList = {
      id: base,
      name,
      items: catItems.map((i, ix) => ({ id: base + ix + 1, name: i.name, category: i.category, checked: false, qty: i.qty })),
    };
    setLists((p) => [...p, list]);
    setActiveId(list.id);
    setCatFilter("");
    setItemQuery("");
    setEditingListName(false);
    setEditItemId(null);
    setEditCat(null);
  };
  const createListFromShown = () => {
    // 表示中（検索・カテゴリ・チェック状態で絞り込み中）のアイテムだけを未チェック状態で切り出した新規リストを作る（チェック済み／未チェック／カテゴリ単位の切り出しでは、絞り込み結果そのものは切り出せないための補完。元のリストはそのまま残す）
    if (!active || shownItems.length === 0) return;
    const base = Date.now();
    let name = `${active.name} - ${t("表示中")}`;
    let n = 2;
    while (lists.some((l) => l.name === name)) { name = `${active.name} - ${t("表示中")} ${n}`; n += 1; }
    const list: PackList = {
      id: base,
      name,
      items: shownItems.map((i, ix) => ({ id: base + ix + 1, name: i.name, category: i.category, checked: false, qty: i.qty })),
    };
    setLists((p) => [...p, list]);
    setActiveId(list.id);
    setCatFilter("");
    setItemQuery("");
    setHideChecked(false);
    setCheckedOnly(false);
    setStarredOnly(false);
    setEditingListName(false);
    setEditItemId(null);
    setEditCat(null);
  };
  const deleteCheckedItems = () => {
    // 一括削除は取り消せるよう、削除するアイテムと元の位置を控えておく
    if (!active) return;
    const entries = active.items.map((item, index) => ({ item, index })).filter((e) => e.item.checked);
    if (entries.length === 0) return;
    setDeletedChecked({ listId: active.id, entries });
    patchActive((l) => ({ ...l, items: l.items.filter((i) => !i.checked) }));
    setEditItemId(null);
  };
  const deleteItem = (target: PackItem) => {
    // 単品削除も取り消せるよう、削除したアイテムと元の位置を控えておく（チェック済み一括削除の取り消しとは別枠）
    if (!active) return;
    const ix = active.items.findIndex((x) => x.id === target.id);
    if (ix >= 0) setDeletedItem({ listId: active.id, item: target, index: ix });
    patchActive((l) => ({ ...l, items: l.items.filter((x) => x.id !== target.id) }));
    if (editItemId === target.id) setEditItemId(null);
  };
  const undoDeleteItem = () => {
    if (!deletedItem) return;
    const snap = deletedItem;
    setLists((p) => p.map((l) => {
      if (l.id !== snap.listId || l.items.some((x) => x.id === snap.item.id)) return l;
      const items = [...l.items];
      items.splice(Math.min(snap.index, items.length), 0, snap.item);
      return { ...l, items };
    }));
    setDeletedItem(null);
  };
  const undoDeleteCheckedItems = () => {
    if (!deletedChecked) return;
    const snap = deletedChecked;
    setLists((p) => p.map((l) => {
      if (l.id !== snap.listId) return l;
      const items = [...l.items];
      [...snap.entries].sort((a, b) => a.index - b.index).forEach(({ item, index }) => {
        if (items.some((x) => x.id === item.id)) return;
        items.splice(Math.min(index, items.length), 0, item);
      });
      return { ...l, items };
    }));
    setDeletedChecked(null);
  };
  const deleteActiveList = () => {
    // 誤って消しても戻せるよう、削除したリストと元の位置を覚えておく
    if (!active) return;
    const ix = lists.findIndex((l) => l.id === active.id);
    if (ix >= 0) setDeletedList({ list: active, index: ix });
    setLists((p) => p.filter((l) => l.id !== active.id));
    setCatFilter("");
    setItemQuery("");
    setEditingListName(false);
    setEditItemId(null);
    setEditCat(null);
  };
  const undoDeleteList = () => {
    if (!deletedList || lists.some((l) => l.id === deletedList.list.id)) return;
    setLists((p) => {
      const items = [...p];
      items.splice(Math.min(deletedList.index, items.length), 0, deletedList.list);
      return items;
    });
    setActiveId(deletedList.list.id);
    setDeletedList(null);
  };
  const moveList = (dir: -1 | 1) => {
    if (!active) return;
    setLists((p) => {
      const ix = p.findIndex((l) => l.id === active.id);
      const jx = ix + dir;
      if (ix < 0 || jx < 0 || jx >= p.length) return p;
      const items = [...p];
      [items[ix], items[jx]] = [items[jx], items[ix]];
      return items;
    });
  };
  const saveListName = () => {
    if (!editListName.trim()) return;
    patchActive((l) => ({ ...l, name: editListName.trim() }));
    setEditingListName(false);
  };
  const saveItem = () => {
    if (editItemId === null || !editItemName.trim()) return;
    // 編集でも同じリスト内の他のアイテムと同名にはしない（同名がある場合は編集を開いたまま保存しない）
    if (active && active.items.some((x) => x.id !== editItemId && x.name.trim().toLowerCase() === editItemName.trim().toLowerCase())) return;
    const name = editItemName.trim();
    const category = editItemCat.trim() || t("その他");
    patchActive((l) => ({ ...l, items: l.items.map((x) => (x.id === editItemId ? { ...x, name, category } : x)) }));
    setEditItemId(null);
  };
  const allShownChecked = shownItems.length > 0 && shownItems.every((i) => i.checked);
  const anyShownChecked = shownItems.some((i) => i.checked);
  const setShownChecked = (checked: boolean) => {
    const ids = new Set(shownItems.map((i) => i.id));
    patchActive((l) => ({ ...l, items: l.items.map((x) => (ids.has(x.id) ? { ...x, checked } : x)) }));
  };
  const invertShownChecked = () => {
    const ids = new Set(shownItems.map((i) => i.id));
    patchActive((l) => ({ ...l, items: l.items.map((x) => (ids.has(x.id) ? { ...x, checked: !x.checked } : x)) }));
  };
  const deleteShownItems = () => {
    const ids = new Set(shownItems.map((i) => i.id));
    if (ids.size === 0) return;
    patchActive((l) => ({ ...l, items: l.items.filter((x) => !ids.has(x.id)) }));
    setEditItemId(null);
  };
  const moveShownToCategory = () => {
    const cat = bulkCat.trim();
    if (!cat || shownItems.length === 0) return;
    const ids = new Set(shownItems.map((i) => i.id));
    patchActive((l) => ({ ...l, items: l.items.map((x) => (ids.has(x.id) ? { ...x, category: cat } : x)) }));
    setBulkCat("");
  };
  const moveShownToList = (targetId: number) => {
    // 表示中のアイテムをまとめて別のリストへ実移動する（単品移動・カテゴリ一括移動には無い一括版。チェック状態とカテゴリはそのまま引き継ぎ、移動元からは消える）
    if (!active || targetId === active.id || shownItems.length === 0) return;
    const srcId = active.id;
    const ids = new Set(shownItems.map((i) => i.id));
    const moving = active.items.filter((i) => ids.has(i.id));
    setLists((p) => {
      const dst = p.find((l) => l.id === targetId);
      if (!dst) return p;
      let nid = Math.max(0, ...dst.items.map((x) => x.id));
      const moved = moving.map((i) => ({ ...i, id: ++nid }));
      return p.map((l) => (l.id === srcId ? { ...l, items: l.items.filter((x) => !ids.has(x.id)) } : l.id === targetId ? { ...l, items: [...l.items, ...moved] } : l));
    });
    setEditItemId(null);
  };
  const copyShownToList = (targetId: number) => {
    // 表示中のアイテムをまとめて別のリストへコピーする（一括移動と違い移動元にも残る。チェック状態とカテゴリはそのまま引き継ぎ、移動先に同名があるアイテムは重複防止のためコピーしない）
    if (!active || targetId === active.id || shownItems.length === 0) return;
    const ids = new Set(shownItems.map((i) => i.id));
    const copying = active.items.filter((i) => ids.has(i.id));
    setLists((p) => {
      const dst = p.find((l) => l.id === targetId);
      if (!dst) return p;
      const seen = new Set(dst.items.map((x) => x.name.trim().toLowerCase()));
      const add = copying.filter((i) => !seen.has(i.name.trim().toLowerCase()));
      if (add.length === 0) return p;
      let nid = Math.max(0, ...dst.items.map((x) => x.id));
      const copied = add.map((i) => ({ ...i, id: ++nid }));
      return p.map((l) => (l.id === targetId ? { ...l, items: [...l.items, ...copied] } : l));
    });
  };
  const copyCategoryToList = (cat: string, targetId: number) => {
    // このカテゴリのアイテムをまとめて別の既存リストへコピーする（カテゴリから新規リストを作る版とは別に、既存リストへ合流させる。移動元には残り、チェック状態とカテゴリはそのまま引き継ぎ、移動先に同名があるアイテムは重複防止のためコピーしない）
    if (!active || targetId === active.id) return;
    const copying = active.items.filter((i) => i.category === cat);
    if (copying.length === 0) return;
    setLists((p) => {
      const dst = p.find((l) => l.id === targetId);
      if (!dst) return p;
      const seen = new Set(dst.items.map((x) => x.name.trim().toLowerCase()));
      const add = copying.filter((i) => !seen.has(i.name.trim().toLowerCase()));
      if (add.length === 0) return p;
      let nid = Math.max(0, ...dst.items.map((x) => x.id));
      const copied = add.map((i) => ({ ...i, id: ++nid }));
      return p.map((l) => (l.id === targetId ? { ...l, items: [...l.items, ...copied] } : l));
    });
  };
  const setCatChecked = (cat: string, checked: boolean) => {
    patchActive((l) => ({ ...l, items: l.items.map((x) => (x.category === cat ? { ...x, checked } : x)) }));
  };
  const invertCatChecked = (cat: string) => {
    patchActive((l) => ({ ...l, items: l.items.map((x) => (x.category === cat ? { ...x, checked: !x.checked } : x)) }));
  };
  const renameCategory = () => {
    if (editCat === null || !editCatName.trim()) return;
    const name = editCatName.trim();
    const from = editCat;
    patchActive((l) => ({ ...l, items: l.items.map((x) => (x.category === from ? { ...x, category: name } : x)) }));
    if (catFilter === from) setCatFilter(name);
    setEditCat(null);
  };
  const deleteCategory = (cat: string) => {
    // カテゴリ単位の削除も取り消せるよう、削除するアイテムと元の位置を控えておく（単品・チェック済み一括の取り消しとは別枠）
    if (active) {
      const entries = active.items.map((item, index) => ({ item, index })).filter((e) => e.item.category === cat);
      if (entries.length > 0) setDeletedCategory({ listId: active.id, name: cat, entries });
    }
    patchActive((l) => ({ ...l, items: l.items.filter((x) => x.category !== cat) }));
    if (catFilter === cat) setCatFilter("");
    if (editCat === cat) setEditCat(null);
    setEditItemId(null);
  };
  const undoDeleteCategory = () => {
    if (!deletedCategory) return;
    const snap = deletedCategory;
    setLists((p) => p.map((l) => {
      if (l.id !== snap.listId) return l;
      const items = [...l.items];
      [...snap.entries].sort((a, b) => a.index - b.index).forEach(({ item, index }) => {
        if (items.some((x) => x.id === item.id)) return;
        items.splice(Math.min(index, items.length), 0, item);
      });
      return { ...l, items };
    }));
    setDeletedCategory(null);
  };
  const moveItem = (id: number, dir: -1 | 1) => {
    patchActive((l) => {
      const items = [...l.items];
      const ix = items.findIndex((x) => x.id === id);
      if (ix < 0) return l;
      const cat = items[ix].category;
      let jx = ix + dir;
      while (jx >= 0 && jx < items.length && items[jx].category !== cat) jx += dir;
      if (jx < 0 || jx >= items.length) return l;
      [items[ix], items[jx]] = [items[jx], items[ix]];
      return { ...l, items };
    });
  };
  const moveItemToEdge = (id: number, edge: "first" | "last") => {
    patchActive((l) => {
      const items = [...l.items];
      const ix = items.findIndex((x) => x.id === id);
      if (ix < 0) return l;
      const cat = items[ix].category;
      const [it] = items.splice(ix, 1);
      if (edge === "first") {
        const pos = items.findIndex((x) => x.category === cat);
        items.splice(pos < 0 ? items.length : pos, 0, it);
      } else {
        let pos = -1;
        items.forEach((x, i) => { if (x.category === cat) pos = i; });
        items.splice(pos + 1, 0, it);
      }
      return { ...l, items };
    });
  };
  const moveItemToList = (id: number, targetId: number) => {
    // アイテムを別のリストへ実移動する（コピーではなく移動元からは消える。チェック状態はそのまま引き継ぐ）
    if (!active || targetId === active.id) return;
    setLists((p) => {
      const src = p.find((l) => l.id === active.id);
      const dst = p.find((l) => l.id === targetId);
      if (!src || !dst) return p;
      const it = src.items.find((x) => x.id === id);
      if (!it) return p;
      const nid = Math.max(0, ...dst.items.map((x) => x.id)) + 1;
      return p.map((l) => (l.id === src.id ? { ...l, items: l.items.filter((x) => x.id !== id) } : l.id === dst.id ? { ...l, items: [...l.items, { ...it, id: nid }] } : l));
    });
    if (editItemId === id) setEditItemId(null);
  };
  const copyItemToList = (id: number, targetId: number) => {
    // アイテムを別のリストへ単品コピーする（単品は移動のみだったための補完。移動元には残り、チェック状態とカテゴリはそのまま引き継ぐ。移動先に同名がある場合は重複防止のためコピーしない）
    if (!active || targetId === active.id) return;
    setLists((p) => {
      const src = p.find((l) => l.id === active.id);
      const dst = p.find((l) => l.id === targetId);
      if (!src || !dst) return p;
      const it = src.items.find((x) => x.id === id);
      if (!it) return p;
      if (dst.items.some((x) => x.name.trim().toLowerCase() === it.name.trim().toLowerCase())) return p;
      const nid = Math.max(0, ...dst.items.map((x) => x.id)) + 1;
      return p.map((l) => (l.id === dst.id ? { ...l, items: [...l.items, { ...it, id: nid }] } : l));
    });
  };
  const duplicateItem = (id: number) => {
    patchActive((l) => {
      const ix = l.items.findIndex((x) => x.id === id);
      if (ix < 0) return l;
      const newId = Math.max(0, ...l.items.map((x) => x.id)) + 1;
      const items = [...l.items];
      items.splice(ix + 1, 0, { ...l.items[ix], id: newId, checked: false });
      return { ...l, items };
    });
  };
  const sortUncheckedFirst = () => {
    patchActive((l) => ({ ...l, items: [...l.items.filter((i) => !i.checked), ...l.items.filter((i) => i.checked)] }));
  };
  const sortCheckedFirst = () => {
    patchActive((l) => ({ ...l, items: [...l.items.filter((i) => i.checked), ...l.items.filter((i) => !i.checked)] }));
  };
  const sortByName = () => {
    patchActive((l) => ({ ...l, items: [...l.items].sort((a, b) => a.name.localeCompare(b.name, "ja")) }));
  };
  const sortCategoryByName = (cat: string) => {
    // そのカテゴリのアイテムが占める位置はそのままに、カテゴリ内だけを名前順に並べ替える
    patchActive((l) => {
      const items = [...l.items];
      const idxs = items.map((x, i) => (x.category === cat ? i : -1)).filter((i) => i >= 0);
      const sorted = idxs.map((i) => items[i]).sort((a, b) => a.name.localeCompare(b.name, "ja"));
      idxs.forEach((pos, k) => { items[pos] = sorted[k]; });
      return { ...l, items };
    });
  };
  const sortCategoryUncheckedFirst = (cat: string) => {
    // そのカテゴリのアイテムが占める位置はそのままに、カテゴリ内だけ未チェックを上へ並べ替える（リスト全体版のカテゴリ内版。安定ソートで同状態同士の並びは維持）
    patchActive((l) => {
      const items = [...l.items];
      const idxs = items.map((x, i) => (x.category === cat ? i : -1)).filter((i) => i >= 0);
      const sorted = idxs.map((i) => items[i]).sort((a, b) => Number(a.checked) - Number(b.checked));
      idxs.forEach((pos, k) => { items[pos] = sorted[k]; });
      return { ...l, items };
    });
  };
  const sortByCategory = () => {
    // カテゴリ名順にまとめ直す（同じカテゴリ内は現在の並びを維持する安定ソート）
    patchActive((l) => ({ ...l, items: [...l.items].sort((a, b) => a.category.localeCompare(b.category, "ja")) }));
  };
  const reverseItems = () => {
    // リスト全体のアイテム順をそのまま逆転させる（カテゴリ内の表示順も逆になる。もう一度押すと元に戻る）
    patchActive((l) => ({ ...l, items: [...l.items].reverse() }));
  };
  const addItem = () => {
    if (!active || !itemName.trim()) return;
    // CSV取り込み・テンプレート追加と同じく、同じ名前（大文字小文字は同一視）のアイテムは追加しない
    if (active.items.some((i) => i.name.trim().toLowerCase() === itemName.trim().toLowerCase())) {
      setAddItemMsg(t("同じ名前のアイテムは取り込みません。"));
      return;
    }
    setAddItemMsg("");
    const id = Date.now();
    // カテゴリ未入力でカテゴリ絞り込み中なら、絞り込み中のカテゴリで登録する（「その他」に入って表示から消えたように見えるのを防ぐ）
    patchActive((l) => ({ ...l, items: [...l.items, { id, name: itemName.trim(), category: itemCat.trim() || catFilter || t("その他"), checked: false }] }));
    setItemName("");
    // 追加できたら名前入力欄へフォーカスを戻し、続けて次のアイテムを入力できるようにする（Enter追加時は元々フォーカスがあるので実質ボタン追加時用）
    itemNameRef.current?.focus();
  };
  const doPackImport = () => {
    if (!active) return;
    const rows = parseCsv(packImportText).filter((r) => r.length >= 1 && r[0].trim());
    const startIx = rows.length > 0 && rows[0][0].trim().toLowerCase() === "name" ? 1 : 0;
    const rawRows = rows.slice(startIx);
    // 既に同じ名前のアイテムがある場合と取り込み内の重複は取り込まない
    const seenNames = new Set(active.items.map((i) => i.name.trim().toLowerCase()));
    const addRows = rawRows.filter((r) => {
      const key = r[0].trim().toLowerCase();
      if (seenNames.has(key)) return false;
      seenNames.add(key);
      return true;
    });
    if (addRows.length === 0) { setPackImportMsg(t("取り込める行がありませんでした")); return; }
    const base = Date.now();
    const newItems: PackItem[] = addRows.map((r, i) => ({
      id: base + i + 1,
      name: r[0].trim(),
      category: (r[1] ?? "").trim() || t("その他"),
      checked: ["1", "true", "☑", "checked"].includes((r[2] ?? "").trim().toLowerCase()),
    }));
    patchActive((l) => ({ ...l, items: [...l.items, ...newItems] }));
    setPackImportText("");
    setPackImportMsg(`${addRows.length}${t("件取り込みました")}`);
  };

  return (
    <div className={ROOT}>
      <Head icon="backpack" title={t("持ち物リスト")} sub={t("旅行や出張の持ち物をテンプレートから作ってチェック")} acc="emerald" />
      <p className="text-xs text-slate-400">{t("複数のリストを管理できます。国内旅行・海外旅行・キャンプ・出張・防災のテンプレートから生成でき、アイテムの追加・チェック・削除、カテゴリ分け、進捗表示、未チェック項目のコピーに対応します。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-4 gap-2">
        <Kpi k={t("リスト数")} v={`${lists.length}`} acc="emerald" />
        <Kpi k={t("アイテム")} v={active ? `${active.items.length}` : "0"} acc="emerald" />
        <Kpi k={t("チェック済み")} v={`${doneCount}`} acc="emerald" />
        <Kpi k={t("進捗")} v={`${pct}%`} acc="emerald" />
      </div>
      <div className="flex flex-wrap gap-1">
        {lists.map((l) => (
          <button key={l.id} className={active && l.id === active.id ? BTN : BTN2} onClick={() => { setActiveId(l.id); setCatFilter(""); setItemQuery(""); setHideChecked(false); setCheckedOnly(false); setEditingListName(false); setEditItemId(null); setEditCat(null); }}>
            {l.name}（{l.items.filter((i) => i.checked).length}/{l.items.length}）
          </button>
        ))}
        {deletedList && <button className={BTN2} onClick={undoDeleteList} aria-label={`${deletedList.list.name} ${t("元に戻す")}`} title={t("元に戻す")}>↩ {deletedList.list.name} {t("元に戻す")}</button>}
        {lists.length > 1 && <CopyBtn text={lists.map((l) => `${l.name}: ${l.items.filter((i) => i.checked).length}/${l.items.length}（${l.items.length > 0 ? Math.round((l.items.filter((i) => i.checked).length / l.items.length) * 100) : 0}%）`).join("\n")} label={`${t("進捗")} ${t("コピー")}`} />}
        {allUncheckedText && <CopyBtn text={allUncheckedText} label={`🌐 ${t("未チェックだけコピー")}`} />}
        {lists.length > 1 && <DownloadBtn text={allListsCsv} filename="packlist-all.csv" label={`${t("すべて")} ${t("CSVをダウンロード")}`} />}
      </div>
      {lists.length > 0 && (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <input className={`${IN} min-w-32 flex-1`} value={globalQuery} onChange={(e) => setGlobalQuery(e.target.value)} placeholder={t("全リストから検索")} aria-label={t("全リストから検索")} />
            {globalQuery.trim() && <span className="font-mono text-xs text-slate-400">{crossMatches.length}</span>}
            {crossMatches.length > 0 && <CopyBtn text={crossMatches.map((m) => `${m.listName}: ${m.item.checked ? "☑" : "☐"} ${m.item.name}`).join("\n")} label={t("表示中をコピー")} />}
            {crossMatches.length > 0 && <DownloadBtn text={["list,name,category,checked", ...crossMatches.map((m) => [m.listName, m.item.name, m.item.category, m.item.checked ? 1 : 0].map(csvCell).join(","))].join("\n")} filename="packlist-search.csv" label={`${t("CSVをダウンロード")}（${t("表示中をコピー")}）`} />}
            {crossMatches.length > 0 && <button className={BTN2} onClick={() => setCrossChecked(true)} disabled={crossAllChecked} aria-label={`✓ ${t("すべて")}`} title={`✓ ${t("すべて")}`}><LucideGlyph name="check" size={13} /> {t("すべて")}</button>}
            {crossMatches.length > 0 && <button className={BTN2} onClick={() => setCrossChecked(false)} disabled={!crossAnyChecked} aria-label={`☐ ${t("すべて")}`} title={`☐ ${t("すべて")}`}><LucideGlyph name="square" size={13} /> {t("すべて")}</button>}
            {globalQuery.trim() && <button className={crossUncheckedOnly ? BTN : BTN2} onClick={() => { setCrossUncheckedOnly((v) => !v); setCrossCheckedOnly(false); }} aria-pressed={crossUncheckedOnly} aria-label={t("未チェックのみ")} title={t("未チェックのみ")}>{t("未チェックのみ")}</button>}
            {globalQuery.trim() && <button className={crossCheckedOnly ? BTN : BTN2} onClick={() => { setCrossCheckedOnly((v) => !v); setCrossUncheckedOnly(false); }} aria-pressed={crossCheckedOnly} aria-label={`✓ ${t("チェック済み")}`} title={t("チェック済み")}><LucideGlyph name="check" size={13} /> {t("チェック済み")}</button>}
            {globalQuery.trim() && <button className={BTN2} onClick={() => { setGlobalQuery(""); setCrossUncheckedOnly(false); setCrossCheckedOnly(false); }} aria-label={t("全リストから検索")} title={t("全リストから検索")}><LucideGlyph name="x" size={13} /></button>}
          </div>
          {globalQuery.trim() && (
            crossMatches.length > 0 ? (
              <div className="mt-1 flex flex-wrap gap-1">
                {crossMatches.map((m) => (
                  <span key={`${m.listId}-${m.item.id}`} className="inline-flex items-center gap-1">
                    <button className={BTN2} onClick={() => jumpToListItem(m)} aria-label={`${m.listName} ${m.item.name}`} title={`${m.listName} ${m.item.name}`}>{m.listName}：{m.item.checked ? "☑" : "☐"} {m.item.name}</button>
                    <button className={m.item.checked ? BTN : BTN2} onClick={() => toggleCrossItem(m.listId, m.item.id)} aria-pressed={m.item.checked} aria-label={`${m.item.name} ${t("チェックを反転")}`} title={t("チェックを反転")}><LucideGlyph name="check" size={14} /></button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-sm text-slate-400">{t("アイテムがありません。")}</p>
            )
          )}
        </div>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("リストを作成")}</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <input className={`${IN} min-w-32 flex-1`} value={newListName} onChange={(e) => setNewListName(e.target.value)} placeholder={t("リスト名（空欄ならテンプレート名）")} />
          <label className={LBL}>{t("テンプレート")}
            <select className={`${IN} w-36`} value={template} onChange={(e) => setTemplate(e.target.value)}>
              {Object.entries(PACK_TEMPLATES).map(([key, tpl]) => <option key={key} value={key}>{tpl.name}</option>)}
            </select>
          </label>
          <button className={`${BTN} self-end`} onClick={() => createList(true)}>{t("テンプレートから作成")}</button>
          <button className={`${BTN2} self-end`} onClick={() => createList(false)}>{t("空のリストを作成")}</button>
        </div>
      </div>
      {active && (
        <>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {editingListName ? (
                <>
                  <input className={`${IN} min-w-32 flex-1`} value={editListName} onChange={(e) => setEditListName(e.target.value)} placeholder={t("新しいリスト")} onKeyDown={(e) => e.key === "Enter" && saveListName()} autoFocus />
                  <button className={BTN2} onClick={saveListName} disabled={!editListName.trim()}>{t("保存")}</button>
                  <button className={BTN2} onClick={() => setEditingListName(false)}>{t("キャンセル")}</button>
                </>
              ) : (
                <>
                  <span className="font-semibold">{active.name}</span>
                  <button className={BTN2} onClick={() => { setEditListName(active.name); setEditingListName(true); }}>{t("編集")}</button>
                </>
              )}
              {lists.length > 1 && <button className={BTN2} onClick={() => moveList(-1)} disabled={lists.findIndex((l) => l.id === active.id) <= 0} aria-label={`${active.name}を左へ移動`} title={`${active.name}を左へ移動`}><LucideGlyph name="chevron-left" size={14} /></button>}
              {lists.length > 1 && <button className={BTN2} onClick={() => moveList(1)} disabled={lists.findIndex((l) => l.id === active.id) >= lists.length - 1} aria-label={`${active.name}を右へ移動`} title={`${active.name}を右へ移動`}><LucideGlyph name="chevron-right" size={14} /></button>}
              <span className="font-mono text-sm">{pct}%</span>
              {active.items.length > 0 && <CopyBtn text={["name,category,checked", ...active.items.map((i) => [i.name, i.category, i.checked ? 1 : 0].map(csvCell).join(","))].join("\n")} label={t("CSVでコピー")} />}
              {active.items.length > 0 && <DownloadBtn text={["name,category,checked", ...active.items.map((i) => [i.name, i.category, i.checked ? 1 : 0].map(csvCell).join(","))].join("\n")} filename="packlist.csv" label={t("CSVをダウンロード")} />}
              {uncheckedText && <span className="ml-auto"><CopyBtn text={uncheckedText} label={t("未チェックだけコピー")} /></span>}
              {checkedText && <CopyBtn text={checkedText} label={t("チェック済みだけコピー")} />}
              <button className={BTN2} onClick={() => duplicateList(false)} disabled={active.items.length === 0}>{t("リストを複製")}</button>
              <button className={BTN2} onClick={() => duplicateList(true)} disabled={active.items.length === 0 || doneCount === 0} aria-label={`✓ ${t("リストを複製")}`} title={`✓ ${t("リストを複製")}`}><LucideGlyph name="check" size={13} /> {t("リストを複製")}</button>
              <button className={BTN2} onClick={createListFromChecked} disabled={doneCount === 0} aria-label={`${t("チェック済み")} ${t("新しいリスト")}`} title={`${t("チェック済み")} ${t("新しいリスト")}`}><LucideGlyph name="check" size={13} /> {t("新しいリスト")}</button>
              <button className={BTN2} onClick={createListFromUnchecked} disabled={active.items.length === 0 || doneCount === active.items.length} aria-label={`☐ ${t("新しいリスト")}`} title={`☐ ${t("新しいリスト")}`}><LucideGlyph name="square" size={13} /> {t("新しいリスト")}</button>
              <button className={BTN2} onClick={deleteCheckedItems} disabled={doneCount === 0}>{t("チェック済みを削除")}</button>
              {deletedChecked && deletedChecked.listId === active.id && <button className={BTN2} onClick={undoDeleteCheckedItems} aria-label={`${t("チェック済みを削除")} ${t("元に戻す")}`} title={t("元に戻す")}><LucideGlyph name="undo-2" size={13} /> {t("チェック済みを削除")} {t("元に戻す")}</button>}
              {deletedItem && deletedItem.listId === active.id && <button className={BTN2} onClick={undoDeleteItem} aria-label={`${deletedItem.item.name} ${t("元に戻す")}`} title={t("元に戻す")}>↩ {deletedItem.item.name} {t("元に戻す")}</button>}
              {deletedCategory && deletedCategory.listId === active.id && <button className={BTN2} onClick={undoDeleteCategory} aria-label={`${deletedCategory.name} ${t("カテゴリを削除")} ${t("元に戻す")}`} title={t("元に戻す")}>↩ {deletedCategory.name} {t("元に戻す")}</button>}
              <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={deleteActiveList}>{t("リストを削除")}</button>
            </div>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-900/70 ring-1 ring-slate-700">
              <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
            </div>
            {active.items.length > 0 && pct === 100 && <div className="mt-1 text-sm font-semibold text-emerald-300"><LucideGlyph name="party-popper" size={13} /> {t("準備完了です")}</div>}
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className={LBL}>{t("テンプレート")}
                <select className={`${IN} w-36`} value={template} onChange={(e) => setTemplate(e.target.value)}>
                  {Object.entries(PACK_TEMPLATES).map(([key, tpl]) => <option key={key} value={key}>{tpl.name}</option>)}
                </select>
              </label>
              <button className={BTN2} onClick={appendTemplate} disabled={tplNewCount === 0} aria-label={`${t("テンプレート")} ${t("追加")}`} title={`${t("テンプレート")} ${t("追加")}`}><LucideGlyph name="plus" size={13} /> {t("テンプレート")} {t("追加")}{tplNewCount > 0 ? `（${tplNewCount}）` : ""}</button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <input className={`${IN} min-w-32 flex-1 self-end`} value={itemQuery} onChange={(e) => setItemQuery(e.target.value)} placeholder={t("アイテム名")} aria-label={t("アイテム名")} />
            <label className={LBL}>{t("カテゴリで絞り込み")}
              <select className={`${IN} w-36`} value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
                <option value="">{t("すべて")}</option>
                {cats.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <button className={`${BTN2} self-end`} onClick={() => setShownChecked(true)} disabled={shownItems.length === 0 || allShownChecked} aria-label={`✓ ${t("すべて")}`} title={`✓ ${t("すべて")}`}><LucideGlyph name="check" size={13} /> {t("すべて")}</button>
            <button className={`${BTN2} self-end`} onClick={() => setShownChecked(false)} disabled={!anyShownChecked} aria-label={`☐ ${t("すべて")}`} title={`☐ ${t("すべて")}`}><LucideGlyph name="square" size={13} /> {t("すべて")}</button>
            <button className={`${BTN2} self-end`} onClick={invertShownChecked} disabled={shownItems.length === 0} aria-label={t("チェックを反転")} title={t("チェックを反転")}><LucideGlyph name="arrow-right-left" size={13} /> {t("チェックを反転")}</button>
            {shownItems.length > 0 && <span className="self-end"><CopyBtn text={shownItems.map((i) => `${i.checked ? "☑" : "☐"} ${i.name}`).join("\n")} label={t("表示中をコピー")} /></span>}
            {shownItems.length > 0 && <span className="self-end"><CopyBtn text={["name,category,checked", ...shownItems.map((i) => [i.name, i.category, i.checked ? 1 : 0].map(csvCell).join(","))].join("\n")} label={`${t("CSVでコピー")}（${t("表示中をコピー")}）`} /></span>}
            {shownItems.length > 0 && <span className="self-end"><DownloadBtn text={["name,category,checked", ...shownItems.map((i) => [i.name, i.category, i.checked ? 1 : 0].map(csvCell).join(","))].join("\n")} filename="packlist-shown.csv" label={`${t("CSVをダウンロード")}（${t("表示中をコピー")}）`} /></span>}
            <button className={`${BTN2} self-end`} onClick={deleteShownItems} disabled={shownItems.length === 0} aria-label={t("表示中を削除")} title={t("表示中を削除")}><LucideGlyph name="x" size={13} /> {t("表示中を削除")}</button>
            <input className={`${IN} w-32 self-end`} value={bulkCat} onChange={(e) => setBulkCat(e.target.value)} placeholder={t("カテゴリ")} list="packlist-cats" aria-label={t("表示中をこのカテゴリへ移動")} onKeyDown={(e) => e.key === "Enter" && moveShownToCategory()} />
            <button className={`${BTN2} self-end`} onClick={moveShownToCategory} disabled={shownItems.length === 0 || !bulkCat.trim()} aria-label={t("表示中をこのカテゴリへ移動")} title={t("表示中をこのカテゴリへ移動")}>⇥ {t("表示中をこのカテゴリへ移動")}</button>
            {lists.length > 1 && shownItems.length > 0 && (
              <select className={`${IN} w-36 self-end`} value="" onChange={(e) => { const v = parseInt(e.target.value, 10); if (v) moveShownToList(v); }} aria-label={t("別のリストへ移動")} title={t("別のリストへ移動")}>
                <option value="">{t("別のリストへ移動")}</option>
                {lists.filter((l) => !active || l.id !== active.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            )}
            {lists.length > 1 && shownItems.length > 0 && (
              <select className={`${IN} w-36 self-end`} value="" onChange={(e) => { const v = parseInt(e.target.value, 10); if (v) copyShownToList(v); }} aria-label={t("コピー")} title={t("コピー")}>
                <option value="">{t("コピー")}</option>
                {lists.filter((l) => !active || l.id !== active.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            )}
            <button className={`${BTN2} self-end`} onClick={createListFromShown} disabled={shownItems.length === 0} aria-label="表示中のアイテムから新しいリストを作成" title="表示中のアイテムから新しいリストを作成"><LucideGlyph name="clipboard-list" size={13} /> {t("新しいリスト")}</button>
            <button className={`${hideChecked ? BTN : BTN2} self-end`} onClick={() => { setHideChecked((v) => !v); setCheckedOnly(false); }} aria-pressed={hideChecked}>{t("未チェックのみ")}</button>
            <button className={`${checkedOnly ? BTN : BTN2} self-end`} onClick={() => { setCheckedOnly((v) => !v); setHideChecked(false); }} aria-pressed={checkedOnly}><LucideGlyph name="check" size={13} /> {t("チェック済み")}</button>
            <button className={`${starredOnly ? BTN : BTN2} self-end`} onClick={() => setStarredOnly((v) => !v)} aria-pressed={starredOnly} aria-label={t("★のみ")} title={t("★のみ")}><LucideGlyph name="star" size={12} color="#f59e0b" /> {t("★のみ")}</button>
            <button className={`${BTN2} self-end`} onClick={sortUncheckedFirst} disabled={!active || doneCount === 0 || doneCount === active.items.length} aria-label={t("未チェックを上へ")} title={t("未チェックを上へ")}><LucideGlyph name="chevron-up" size={13} /> {t("未チェックを上へ")}</button>
            <button className={`${BTN2} self-end`} onClick={sortCheckedFirst} disabled={!active || doneCount === 0 || doneCount === active.items.length} aria-label={t("チェック済みを上へ")} title={t("チェック済みを上へ")}><LucideGlyph name="chevron-up" size={13} /> {t("チェック済みを上へ")}</button>
            <button className={`${BTN2} self-end`} onClick={sortByName} disabled={shownItems.length <= 1} aria-label={t("名前順に並べ替え")} title={t("名前順に並べ替え")}><LucideGlyph name="arrow-up-down" size={13} /> {t("名前順に並べ替え")}</button>
            <button className={`${BTN2} self-end`} onClick={sortByCategory} disabled={!active || active.items.length <= 1 || cats.length <= 1} aria-label={t("カテゴリ順に並べ替え")} title={t("カテゴリ順に並べ替え")}><LucideGlyph name="arrow-up-down" size={13} /> {t("カテゴリ")}</button>
            <button className={`${BTN2} self-end`} onClick={reverseItems} disabled={!active || active.items.length <= 1} aria-label={t("並びを逆にする")} title={t("並びを逆にする")}><LucideGlyph name="arrow-up-down" size={13} /> {t("並びを逆にする")}</button>
            <button className={`${BTN2} self-end`} onClick={toggleAllCatsCollapsed} disabled={cats.length === 0} aria-pressed={allCatsCollapsed} aria-label="全カテゴリを折りたたむ／展開する" title="全カテゴリを折りたたむ／展開する">{allCatsCollapsed ? "▸" : "▾"} {t("カテゴリ")}</button>
            {active && (itemQuery.trim() || catFilter || hideChecked || checkedOnly || starredOnly) && <span className="self-end font-mono text-xs text-slate-400">{shownItems.length} / {active.items.length}</span>}
            {itemQuery.trim() && <button className={`${BTN2} self-end`} onClick={() => setItemQuery("")} aria-label={t("アイテム名")} title={t("アイテム名")}><LucideGlyph name="x" size={13} /></button>}
          </div>
          <div className="flex flex-col gap-1">
            {shownItems.length === 0 && <p className="text-sm text-slate-400">{t("アイテムがありません。")}</p>}
            {cats.filter((c) => (!catFilter || c === catFilter) && shownItems.some((i) => i.category === c)).map((cat) => {
              const catAll = active.items.filter((i) => i.category === cat);
              const catDone = catAll.filter((i) => i.checked).length;
              const catCollapsed = collapsedCats.has(cat);
              return (
              <div key={cat}>
                <div className={`${SECT} flex items-center gap-2`}><button className={BTN2} onClick={() => toggleCatCollapsed(cat)} aria-expanded={!catCollapsed} aria-label={catCollapsed ? `${cat}を展開する` : `${cat}を折りたたむ`} title={catCollapsed ? `${cat}を展開する` : `${cat}を折りたたむ`}>{catCollapsed ? <LucideGlyph name="chevron-right" size={13} /> : <LucideGlyph name="chevron-down" size={13} />}</button>{cat} <span className="font-mono font-normal text-slate-500">{catDone}/{catAll.length}</span>{catAll.length > 0 && catDone === catAll.length ? <span className="text-emerald-400"> ✓</span> : null}<button className={catFilter === cat ? BTN : BTN2} onClick={() => setCatFilter(catFilter === cat ? "" : cat)} aria-pressed={catFilter === cat} aria-label={`${cat} ${t("カテゴリで絞り込み")}`} title={t("カテゴリで絞り込み")}>🔍</button><button className={BTN2} onClick={() => setCatChecked(cat, true)} disabled={catDone === catAll.length} aria-label={`${cat} ✓ ${t("すべて")}`} title={`${cat} ✓ ${t("すべて")}`}><LucideGlyph name="check" size={14} /></button><button className={BTN2} onClick={() => setCatChecked(cat, false)} disabled={catDone === 0} aria-label={`${cat} ☐ ${t("すべて")}`} title={`${cat} ☐ ${t("すべて")}`}>☐</button><button className={BTN2} onClick={() => invertCatChecked(cat)} disabled={catAll.length === 0} aria-label={`${cat} ${t("チェックを反転")}`} title={t("チェックを反転")}><LucideGlyph name="arrow-right-left" size={14} /></button>{editCat === cat ? (<><input className={`${IN} w-28`} value={editCatName} onChange={(e) => setEditCatName(e.target.value)} placeholder={t("カテゴリ")} onKeyDown={(e) => e.key === "Enter" && renameCategory()} autoFocus /><button className={BTN2} onClick={renameCategory} disabled={!editCatName.trim()}>{t("保存")}</button><button className={BTN2} onClick={() => setEditCat(null)}>{t("キャンセル")}</button></>) : (<button className={BTN2} onClick={() => { setEditCat(cat); setEditCatName(cat); }} aria-label={`${cat} ${t("編集")}`} title={`${cat} ${t("編集")}`}>{t("編集")}</button>)}<button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => deleteCategory(cat)} aria-label={`${cat} ${t("カテゴリを削除")}`} title={t("カテゴリを削除")}><LucideGlyph name="x" size={13} /></button><button className={BTN2} onClick={() => { setItemCat(cat); itemNameRef.current?.focus(); itemNameRef.current?.scrollIntoView({ block: "nearest" }); }} aria-label={`${cat} ${t("アイテムを追加")}`} title={t("アイテムを追加")}><LucideGlyph name="plus" size={13} /> {t("追加")}</button></div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-900/70 ring-1 ring-slate-700">
                    <div className="h-full bg-emerald-500 transition-all" style={{ width: `${catAll.length > 0 ? Math.round((catDone / catAll.length) * 100) : 0}%` }} />
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">{catAll.length > 0 ? Math.round((catDone / catAll.length) * 100) : 0}%</span>
                  <CopyBtn text={catAll.map((i) => `${i.checked ? "☑" : "☐"} ${i.name}`).join("\n")} label={t("コピー")} />
                  {catAll.some((i) => !i.checked) && <CopyBtn text={catAll.filter((i) => !i.checked).map((i) => `・${i.name}`).join("\n")} label={t("未チェックだけコピー")} />}
                  {catAll.some((i) => i.checked) && <CopyBtn text={catAll.filter((i) => i.checked).map((i) => `・${i.name}`).join("\n")} label={t("チェック済みだけコピー")} />}
                  <button className={BTN2} onClick={() => sortCategoryByName(cat)} disabled={catAll.length <= 1} aria-label={`${cat} ${t("名前順に並べ替え")}`} title={t("名前順に並べ替え")}><LucideGlyph name="arrow-up-down" size={13} /> {t("名前順に並べ替え")}</button>
                  <button className={BTN2} onClick={() => sortCategoryUncheckedFirst(cat)} disabled={catDone === 0 || catDone === catAll.length} aria-label={`${cat} ${t("未チェックを上へ")}`} title={t("未チェックを上へ")}><LucideGlyph name="chevron-up" size={13} /> {t("未チェックを上へ")}</button>
                  <button className={BTN2} onClick={() => createListFromCategory(cat)} disabled={catAll.length === 0} aria-label={`${cat} ${t("新しいリスト")}`} title={`${cat} ${t("新しいリスト")}`}><LucideGlyph name="clipboard-list" size={13} /> {t("新しいリスト")}</button>
                  {lists.length > 1 && (
                    <select className={`${IN} w-36`} value="" onChange={(e) => { const v = parseInt(e.target.value, 10); if (v) copyCategoryToList(cat, v); }} aria-label={`${cat}を別のリストへコピー`} title={t("コピー")}>
                      <option value="">{t("コピー")}</option>
                      {lists.filter((l) => !active || l.id !== active.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                    </select>
                  )}
                </div>
                <div className={catCollapsed ? "hidden" : "mt-1 flex flex-col gap-1"}>
                  {shownItems.filter((i) => i.category === cat).map((i, ixInCat, catItems) => (
                    <div key={i.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-1.5 ring-1 ring-slate-700">
                      {editItemId === i.id ? (
                        <>
                          <input className={`${IN} min-w-28 flex-1`} value={editItemName} onChange={(e) => setEditItemName(e.target.value)} placeholder={t("アイテム名")} onKeyDown={(e) => e.key === "Enter" && saveItem()} autoFocus />
                          <input className={`${IN} w-32`} value={editItemCat} onChange={(e) => setEditItemCat(e.target.value)} placeholder={t("カテゴリ")} list="packlist-cats" onKeyDown={(e) => e.key === "Enter" && saveItem()} />
                          <button className={BTN2} onClick={saveItem} disabled={!editItemName.trim()}>{t("保存")}</button>
                          <button className={BTN2} onClick={() => setEditItemId(null)}>{t("キャンセル")}</button>
                        </>
                      ) : (
                        <>
                          <input type="checkbox" checked={i.checked} onChange={() => patchActive((l) => ({ ...l, items: l.items.map((x) => (x.id === i.id ? { ...x, checked: !x.checked } : x)) }))} aria-label={i.name} />
                          <button className={i.starred ? BTN : BTN2} onClick={() => patchActive((l) => ({ ...l, items: l.items.map((x) => (x.id === i.id ? { ...x, starred: !x.starred } : x)) }))} aria-pressed={!!i.starred} aria-label={`${i.name} ★`} title="★"><LucideGlyph name="star" size={14} color="#f59e0b" /></button>
                          <span className={`flex-1 text-sm ${i.checked ? "text-slate-500 line-through" : ""}`}>{i.name}</span>
                          <span className="flex items-center gap-1">
                            <button className={BTN2} onClick={() => setItemQty(i.id, -1)} disabled={(i.qty ?? 1) <= 1} aria-label={`${i.name}を減らす`} title={`${i.name}を減らす`}>−</button>
                            <span className="min-w-8 text-center font-mono text-xs text-slate-300">×{i.qty ?? 1}</span>
                            <button className={BTN2} onClick={() => setItemQty(i.id, 1)} disabled={(i.qty ?? 1) >= 99} aria-label={`${i.name}を増やす`} title={`${i.name}を増やす`}>＋</button>
                          </span>
                          <button className={BTN2} onClick={() => moveItemToEdge(i.id, "first")} disabled={ixInCat === 0} aria-label={`${i.name}をカテゴリの先頭へ移動`} title={`${i.name}をカテゴリの先頭へ移動`}>⤒</button>
                          <button className={BTN2} onClick={() => moveItem(i.id, -1)} disabled={ixInCat === 0} aria-label={`${i.name}を上へ移動`}><LucideGlyph name="chevron-up" size={14} /></button>
                          <button className={BTN2} onClick={() => moveItem(i.id, 1)} disabled={ixInCat === catItems.length - 1} aria-label={`${i.name}を下へ移動`}><LucideGlyph name="chevron-down" size={14} /></button>
                          <button className={BTN2} onClick={() => moveItemToEdge(i.id, "last")} disabled={ixInCat === catItems.length - 1} aria-label={`${i.name}をカテゴリの末尾へ移動`} title={`${i.name}をカテゴリの末尾へ移動`}>⤓</button>
                          <button className={BTN2} onClick={() => duplicateItem(i.id)} aria-label={`${i.name}を複製`} title={`${i.name}を複製`}><LucideGlyph name="copy" size={13} /></button>
                          {lists.length > 1 && (
                            <select className={`${IN} w-32`} value="" onChange={(e) => { const v = parseInt(e.target.value, 10); if (v) moveItemToList(i.id, v); }} aria-label={`${i.name}を別のリストへ移動`} title={t("別のリストへ移動")}>
                              <option value="">{t("別のリストへ移動")}</option>
                              {lists.filter((l) => !active || l.id !== active.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                            </select>
                          )}
                          {lists.length > 1 && (
                            <select className={`${IN} w-32`} value="" onChange={(e) => { const v = parseInt(e.target.value, 10); if (v) copyItemToList(i.id, v); }} aria-label={`${i.name}を別のリストへコピー`} title={t("コピー")}>
                              <option value="">{t("コピー")}</option>
                              {lists.filter((l) => !active || l.id !== active.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                            </select>
                          )}
                          <button className={BTN2} onClick={() => { setEditItemId(i.id); setEditItemName(i.name); setEditItemCat(i.category); }}>{t("編集")}</button>
                          <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${i.name}を削除`} onClick={() => deleteItem(i)}><LucideGlyph name="x" size={13} /></button>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>
              );
            })}
          </div>
          <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
            <div className={SECT}>{t("アイテムを追加")}</div>
            <div className="mt-2 flex flex-wrap gap-2">
              <input ref={itemNameRef} className={`${IN} min-w-32 flex-1`} value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder={t("アイテム名")} onKeyDown={(e) => e.key === "Enter" && addItem()} />
              <input className={`${IN} w-32`} value={itemCat} onChange={(e) => setItemCat(e.target.value)} placeholder={t("カテゴリ")} list="packlist-cats" />
              <datalist id="packlist-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
              <button className={`${BTN} self-end`} onClick={addItem}>{t("追加")}</button>
            </div>
            {addItemMsg && <p className="mt-1 text-xs text-rose-300">{addItemMsg}</p>}
          </div>
          <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
            <div className={SECT}>{t("CSVを取り込む")}</div>
            <p className="mt-1 text-xs text-slate-400">{t("1行につき「名前,カテゴリ,チェック」の形式で貼り付けてください。")}{t("同じ名前のアイテムは取り込みません。")}</p>
            <textarea className={`${IN} mt-2 h-24 w-full font-mono`} value={packImportText} onChange={(e) => setPackImportText(e.target.value)} placeholder={"パスポート,貴重品,0"} />
            <div className="mt-2 flex items-center gap-2">
              <button className={BTN} onClick={doPackImport} disabled={!packImportText.trim()}>{t("取り込む")}</button>
              <FileLoadBtn onText={(txt) => { setPackImportText(txt); setPackImportMsg(""); }} />
              {packImportMsg && <span className="text-xs text-emerald-300">{packImportMsg}</span>}
            </div>
          </div>
        </>
      )}
      {!active && <p className="text-sm text-slate-400">{t("まだリストがありません。テンプレートから作成してください。")}</p>}
    </div>
  );
}
