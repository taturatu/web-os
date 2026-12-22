import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily9";
import { I18nText } from "../../components/I18nText";

/* ---------- daily9 共通の小さな部品（daily8 と同型） ---------- */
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

/* ---------------- 速読トレーナー ---------------- */
export interface SpeedSettings { wpm: number; chunk: number; fontSize: number }
export interface SpeedLast { total: number; seconds: number; wpm: number }
const SPEED_SAMPLE = "速読 は 一度 に 表示 される 言葉 の かたまり を 目 で 追う 練習 です 。 速度 を 少しずつ 上げて 、 自分 に 合った ペース を 見つけましょう 。 The quick brown fox jumps over the lazy dog . Reading faster takes practice , but your eyes and brain can learn to take in more words at a glance .";
export function SpeedreadApp() {
  const [text, setText] = useLocal<string>("webos.speedread.text.v1", "");
  const [history, setHistory] = useLocal<string[]>("webos.speedread.history.v1", []);
  const [settings, setSettings] = useLocal<SpeedSettings>("webos.speedread.settings.v1", { wpm: 300, chunk: 1, fontSize: 40 });
  // 最後に読み終えたときの実績（語数・所要時間・実効WPM）を保存し、次回の目安として表示する
  const [last, setLast] = useLocal<SpeedLast | null>("webos.speedread.last.v1", null);
  // 下書きも端末に保存する：読み込む前の文章を閉じても失わず、次回そのまま続きを編集・読み込みできる
  const [draft, setDraft] = useLocal<string>("webos.speedread.draft.v1", "");
  // 読書位置も端末に保存する：アプリを閉じて戻っても、前回の続きから再開できる
  const [pos, setPos] = useLocal<number>("webos.speedread.pos.v1", 0);
  // しおり位置も端末に保存する：割合ジャンプ（25%／50%／75%）や±語ステップとは違い、自分で印を付けた任意の位置へいつでも戻れるようにする
  const [bookmark, setBookmark] = useLocal<number | null>("webos.speedread.bookmark.v1", null);
  // 自動加速モードも端末に保存する：再生中に速度が少しずつ上がっていくトレーニング用（手動の速度変更とは別の自動進行）
  const [autoUp, setAutoUp] = useLocal<boolean>("webos.speedread.autoup.v1", false);
  // ループ再生モードも端末に保存する：末尾まで読んだら読了で止まらず、自動で最初へ戻って再生を続ける繰り返しトレーニング用（読了後の手動の「もう一度読む」とは別の自動継続。経過時間の計測も止めずに続く）
  const [loop, setLoop] = useLocal<boolean>("webos.speedread.loop.v1", false);
  // 練習タイマー（秒。0＝オフ）も端末に保存する：再生中の経過時間がこの秒数に達したら自動で一時停止する時間区切りのトレーニング用（自動加速＝速度が変わる・ループ再生＝末尾で戻るとは違い、時間で区切る実機能。経過時間を0に戻す操作と組み合わせると1セット単位で練習できる）
  const [timerLimit, setTimerLimit] = useLocal<number>("webos.speedread.timerlimit.v1", 0);
  // 目標語数（-1＝オフ）も端末に保存する：再生中に読書位置がこの語数へ達したら自動で一時停止する分量区切りのトレーニング用（練習タイマー＝時間で区切る・自動加速＝速度が変わる・ループ＝末尾で戻るとは違い、読む量で区切る実機能。現在位置から+50／+100語で設定する）
  const [goalPos, setGoalPos] = useLocal<number>("webos.speedread.goalpos.v1", -1);
  // 句読点ポーズも端末に保存する：ONのとき、表示中チャンクに句読点（。・、・！・？等）が含まれるステップだけ再生間隔を2倍に延ばし、文の切れ目で一拍置く実トレーニング機能（自動加速＝速度変更・タイマー＝時間区切り・ループ＝末尾継続とは違い、文章の区切りに連動して間隔が変わる）
  const [punctPause, setPunctPause] = useLocal<boolean>("webos.speedread.punctpause.v1", false);
  // 中心文字ハイライト（ORP）も端末に保存する：ONのとき、表示中チャンクの各語の「目が止まる位置（最適認識点）」の1文字だけを色付けし、視線を中央へ固定したまま読めるRSVP本来の表示技法（句読点ポーズ＝間隔の変更・速度／表示語数の設定とは軸が違い、表示の質そのものを変える実機能）
  const [orp, setOrp] = useLocal<boolean>("webos.speedread.orp.v1", false);
  const [playing, setPlaying] = useState(false);
  const [finished, setFinished] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  // ループ再生で末尾から先頭へ戻った回数（完了した周回数）。ループ再生の進み具合が分かるように数え、リスタート・読み直しで0に戻す
  const [loopCount, setLoopCount] = useState(0);
  // 再生インターバルから最新の読書位置を読むための参照（位置stateの更新関数の中で別のstateを更新しないための実参照）
  const posRef = useRef(0);
  useEffect(() => { posRef.current = pos; }, [pos]);
  // 語数指定ジャンプの入力値（スライダー・割合・ステップとは別の、番号を直接指定する移動用）
  const [jumpInput, setJumpInput] = useState("");
  // 単語検索ジャンプの入力値（番号指定・割合・しおりとは違い、探したい語そのものを指定してその出現位置へ飛ぶ移動用。入力を残したまま繰り返し押すと次の出現位置へ進む）
  const [findInput, setFindInput] = useState("");
  // 速度（WPM）の数値直接入力値（スライダー・プリセット・±10ステップ・倍率とは別の、数値をそのまま指定する設定用）
  const [wpmInput, setWpmInput] = useState("");
  const startRef = useRef<number | null>(null);
  const accumRef = useRef(0);

  const words = useMemo(() => text.split(/[\s　]+/).map((w) => w.trim()).filter(Boolean), [text]);
  const total = words.length;
  const current = words.slice(pos, pos + settings.chunk).join(" ");
  // 表示中チャンクの前後5語ずつの文脈（中央の大きな表示だけでは前後のつながりが見えないため、位置に連動して一緒に表示する実表示。再生・ステップ・ジャンプのすべてに追従する）
  const contextBefore = words.slice(Math.max(0, pos - 5), pos).join(" ");
  const contextAfter = words.slice(pos + settings.chunk, pos + settings.chunk + 5).join(" ");
  const pct = total > 0 ? Math.round((Math.min(pos + settings.chunk, total) / total) * 100) : 0;
  // 読了目安は全体ではなく「残り語数」基準で、再生が進むほど減っていく実残り時間にする
  const estSeconds = settings.wpm > 0 ? Math.round((Math.max(0, total - pos) / settings.wpm) * 60) : 0;
  // 完走時の実効速度（実測の所要時間から逆算した実際のWPM）
  const actualWpm = elapsed > 0 && total > 0 ? Math.round((total / elapsed) * 60) : 0;

  // 保存済み位置が文章の長さを超えていたら末尾に丸め、末尾なら読了表示にする（文章差し替え時の保険）
  useEffect(() => {
    if (total > 0 && pos >= total) {
      if (pos > total) setPos(total);
      setFinished(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total]);

  useEffect(() => {
    if (!playing) return;
    // 句読点ポーズONのときは、現在表示中のチャンクに句読点が含まれればこのステップの間隔だけ2倍にする（posを依存に入れてステップごとに判定し直す）
    const chunkText = words.slice(pos, pos + settings.chunk).join(" ");
    const ms = Math.max(30, (60000 / settings.wpm) * settings.chunk) * (punctPause && /[。、．.!?！？]/.test(chunkText) ? 2 : 1);
    const id = setInterval(() => {
      const next = posRef.current + settings.chunk;
      if (next >= total) {
        // ループ再生ONのときは読了で止めず、先頭へ戻してそのまま再生を続ける（経過時間の計測も継続する）。戻るたびに完了周回数を1つ増やす
        if (loop) {
          posRef.current = 0;
          setPos(0);
          setLoopCount((c) => c + 1);
          return;
        }
        setPlaying(false);
        setFinished(true);
        if (startRef.current !== null) {
          setElapsed(accumRef.current + (Date.now() - startRef.current) / 1000);
          startRef.current = null;
        }
        posRef.current = total;
        setPos(total);
        return;
      }
      posRef.current = next;
      setPos(next);
    }, ms);
    return () => clearInterval(id);
  }, [playing, settings.wpm, settings.chunk, total, loop, pos, punctPause, words]);

  // 再生中は経過時間を0.5秒ごとに実測更新する（読了・停止を待たずに今の所要時間がライブで見えるようにする）
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      if (startRef.current !== null) setElapsed(accumRef.current + (Date.now() - startRef.current) / 1000);
    }, 500);
    return () => clearInterval(id);
  }, [playing]);

  // 練習タイマー：再生中に経過時間が設定秒数へ達したら自動で一時停止する（経過時間は0.5秒ごとの実測更新で監視する。読了ではなく一時停止なので、そのまま再生を押せば続きから読める。タイマーを効かせ直すときは経過時間を0へ戻してから再生する）
  useEffect(() => {
    if (!playing || timerLimit <= 0 || elapsed < timerLimit) return;
    if (startRef.current !== null) {
      accumRef.current += (Date.now() - startRef.current) / 1000;
      startRef.current = null;
    }
    setElapsed(accumRef.current);
    setPlaying(false);
  }, [elapsed, playing, timerLimit]);

  // 目標語数：再生中に読書位置が目標へ達したら自動で一時停止する（時間で区切る練習タイマーとは違い、読む量で区切る。読了ではなく一時停止なので、そのまま再生を押せば続きから読める。目標を外すか位置を戻せば再び効く）
  useEffect(() => {
    if (!playing || goalPos < 0 || pos < goalPos) return;
    if (startRef.current !== null) {
      accumRef.current += (Date.now() - startRef.current) / 1000;
      startRef.current = null;
    }
    setElapsed(accumRef.current);
    setPlaying(false);
  }, [pos, playing, goalPos]);

  // 自動加速モード：再生中だけ10秒ごとに速度を10WPMずつ上げる（上限はスライダーと同じ1000。上げた速度は設定としてそのまま保存され、再生間隔も新しい速度に追従する。一時停止中は上がらない）
  useEffect(() => {
    if (!playing || !autoUp) return;
    const id = setInterval(() => {
      setSettings((s) => (s.wpm >= 1000 ? s : { ...s, wpm: Math.min(1000, s.wpm + 10) }));
    }, 10000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, autoUp]);

  const togglePlay = () => {
    if (total === 0) return;
    if (playing) {
      if (startRef.current !== null) {
        accumRef.current += (Date.now() - startRef.current) / 1000;
        startRef.current = null;
      }
      setElapsed(accumRef.current);
      setPlaying(false);
    } else {
      if (pos >= total) { setPos(0); accumRef.current = 0; setElapsed(0); setLoopCount(0); }
      setFinished(false);
      startRef.current = Date.now();
      setPlaying(true);
    }
  };
  const restart = () => {
    setPlaying(false);
    setPos(0);
    setFinished(false);
    setElapsed(0);
    setLoopCount(0);
    accumRef.current = 0;
    startRef.current = null;
  };
  // 読了画面から「最初から」＋「再生」を1タップで続けて行う実操作（止まったまま位置だけ戻す restart とは違い、そのまま読み直しが始まる）
  const restartAndPlay = () => {
    if (total === 0) return;
    setPos(0);
    setFinished(false);
    setElapsed(0);
    setLoopCount(0);
    accumRef.current = 0;
    startRef.current = Date.now();
    setPlaying(true);
  };
  // 読書位置はそのままに、経過時間の計測だけを0に戻して現在位置から再生し直す実操作（「最初から」は位置も0に戻り、一時停止→再生は経過時間を保持する。その中間の「途中から計測し直す」が無かった。ループ周回数も保持する）
  const restartTimerFromHere = () => {
    if (total === 0 || pos >= total) return;
    accumRef.current = 0;
    setElapsed(0);
    setFinished(false);
    startRef.current = Date.now();
    setPlaying(true);
  };
  // 10語単位で前後に飛ぶ（長い文章で途中へ戻る／先へ進むための実移動。再開位置はそのまま保存される）
  const stepWords = (delta: number) => {
    if (total === 0) return;
    if (startRef.current !== null) {
      accumRef.current += (Date.now() - startRef.current) / 1000;
      startRef.current = null;
    }
    setPlaying(false);
    setPos((p) => {
      const next = Math.min(total, Math.max(0, p + delta));
      if (next < total) setFinished(false);
      return next;
    });
  };
  // 秒数ベースで前後に飛ぶ（現在の速度WPMから語数へ換算する実移動。±語ステップは速度によらず固定語数だが、こちらは「10秒分戻る／進む」感覚で移動量が速度に連動する。再開位置はそのまま保存される）
  // 現在位置から指定語数先を目標として設定する実操作（目標へ達すると再生が自動で一時停止する。スライダー・割合・しおり等の移動操作とは違い、位置は動かさず「どこまで読むか」だけを決める。総語数を超える分は末尾に丸める）
  const setGoalFromHere = (n: number) => {
    if (total === 0) return;
    setGoalPos(Math.min(total, pos + n));
  };
  const stepSeconds = (seconds: number) => {
    if (total === 0) return;
    const delta = Math.round((settings.wpm * seconds) / 60);
    if (delta === 0) return;
    stepWords(delta);
  };
  // 文章の末尾へ一気に飛ぶ（±10語スキップやスライダーとは別に、終わりまで進めて読了表示にする実操作。再生中なら経過時間も確定させる）
  const jumpToEnd = () => {
    if (total === 0) return;
    if (startRef.current !== null) {
      accumRef.current += (Date.now() - startRef.current) / 1000;
      startRef.current = null;
    }
    setPlaying(false);
    if (accumRef.current > 0) setElapsed(accumRef.current);
    setPos(total);
    setFinished(true);
  };
  // 文章全体の割合（25%／50%／75%）の位置へ一気に飛ぶ（スライダーの細かい移動・±語ステップ・最初／最後とは別の目安ジャンプ。再開位置はそのまま保存される）
  const jumpToPercent = (ratio: number) => {
    if (total === 0) return;
    if (startRef.current !== null) {
      accumRef.current += (Date.now() - startRef.current) / 1000;
      startRef.current = null;
    }
    setPlaying(false);
    const next = Math.min(total, Math.max(0, Math.floor(total * ratio)));
    if (next >= total) {
      if (accumRef.current > 0) setElapsed(accumRef.current);
      setFinished(true);
    } else {
      setFinished(false);
    }
    setPos(next);
  };
  // 語数を数値で直接指定してその位置へ飛ぶ実操作（スライダーの細かい操作・割合ジャンプ・±語ステップ・しおりとは別の、番号指定の移動。範囲外は0〜総語数に丸め、末尾なら読了表示にする。再開位置はそのまま保存される）
  const jumpToWordInput = () => {
    if (total === 0) return;
    const parsed = parseInt(jumpInput, 10);
    if (Number.isNaN(parsed)) return;
    if (startRef.current !== null) {
      accumRef.current += (Date.now() - startRef.current) / 1000;
      startRef.current = null;
    }
    setPlaying(false);
    const next = Math.min(total, Math.max(0, parsed));
    if (next >= total) {
      if (accumRef.current > 0) setElapsed(accumRef.current);
      setFinished(true);
    } else {
      setFinished(false);
    }
    setPos(next);
    setJumpInput("");
  };
  // 全文プレビューの語をタップしてその位置へ飛ぶ実操作（番号指定ジャンプ・スライダー・割合ジャンプとは違い、文章全体を見渡しながら目で選んで移動する。再開位置はそのまま保存される）
  const jumpToIndex = (i: number) => {
    if (total === 0) return;
    if (startRef.current !== null) {
      accumRef.current += (Date.now() - startRef.current) / 1000;
      startRef.current = null;
    }
    setPlaying(false);
    const next = Math.min(total, Math.max(0, i));
    if (next >= total) {
      if (accumRef.current > 0) setElapsed(accumRef.current);
      setFinished(true);
    } else {
      setFinished(false);
    }
    setPos(next);
  };
  // 検索語を含む語の出現位置へ飛ぶ実操作（番号指定ジャンプ・割合ジャンプ・しおりとは違い、内容で探す移動。現在位置より後ろを優先して探し、無ければ先頭から探し直すので、入力を残して繰り返し押すと出現箇所を順に巡れる。再開位置はそのまま保存される）
  const findQuery = findInput.trim().toLowerCase();
  const findMatchCount = findQuery ? words.filter((w) => w.toLowerCase().includes(findQuery)).length : 0;
  // 検索語に一致した語すべてを位置（何語目か）つきで抜き出したコピー用テキスト（検索ジャンプは1件ずつ位置へ飛ぶ操作で、一致件数表示は数だけだが、こちらは一致した分全体をそのまま棚卸し・共有へ持ち出す用。再開位置・再生状態には触らない）
  const findMatchesText = findQuery ? words.map((w, i) => ({ w, i })).filter(({ w }) => w.toLowerCase().includes(findQuery)).map(({ w, i }) => `${i + 1}${t("語")}：${w}`).join("\n") : "";
  const jumpToFoundWord = () => {
    if (total === 0 || !findQuery) return;
    const from = Math.min(pos + settings.chunk, total);
    let found = -1;
    for (let i = from; i < total && found < 0; i++) if (words[i].toLowerCase().includes(findQuery)) found = i;
    for (let i = 0; i < from && found < 0; i++) if (words[i].toLowerCase().includes(findQuery)) found = i;
    if (found < 0) return;
    if (startRef.current !== null) {
      accumRef.current += (Date.now() - startRef.current) / 1000;
      startRef.current = null;
    }
    setPlaying(false);
    setFinished(false);
    setPos(found);
  };
  // 検索語を含む語の「前の」出現位置へ飛ぶ実操作（前方ジャンプ jumpToFoundWord とは方向が違い、読み返したい語を後ろ向きに探す移動。現在位置より前を優先して探し、無ければ末尾から探し直すので、入力を残して繰り返し押すと出現箇所を逆向きに順に巡れる。再開位置はそのまま保存される）
  const jumpToPrevFoundWord = () => {
    if (total === 0 || !findQuery) return;
    let found = -1;
    for (let i = pos - 1; i >= 0 && found < 0; i--) if (words[i].toLowerCase().includes(findQuery)) found = i;
    for (let i = total - 1; i >= pos && found < 0; i--) if (words[i].toLowerCase().includes(findQuery)) found = i;
    if (found < 0) return;
    if (startRef.current !== null) {
      accumRef.current += (Date.now() - startRef.current) / 1000;
      startRef.current = null;
    }
    setPlaying(false);
    setFinished(false);
    setPos(found);
  };
  // 検索語の「最初の」出現位置へ飛ぶ実操作（前方ジャンプは現在位置の後ろから探し始めるため、繰り返し押していると先頭の一致へ戻るのに何度も押す必要がある。こちらは現在位置によらず常に先頭の一致へ一気に飛ぶ。再開位置はそのまま保存される）
  const jumpToFirstFoundWord = () => {
    if (total === 0 || !findQuery) return;
    const found = words.findIndex((w) => w.toLowerCase().includes(findQuery));
    if (found < 0) return;
    if (startRef.current !== null) {
      accumRef.current += (Date.now() - startRef.current) / 1000;
      startRef.current = null;
    }
    setPlaying(false);
    setFinished(false);
    setPos(found);
  };
  // 検索語の「最後の」出現位置へ飛ぶ実操作（最初の出現位置へ飛ぶ jumpToFirstFoundWord とは対象が逆で、現在位置によらず常に末尾の一致へ一気に飛ぶ。後方ジャンプを繰り返して末尾の一致へたどり着く手間をなくす。再開位置はそのまま保存される）
  const jumpToLastFoundWord = () => {
    if (total === 0 || !findQuery) return;
    let found = -1;
    for (let i = total - 1; i >= 0; i--) if (words[i].toLowerCase().includes(findQuery)) { found = i; break; }
    if (found < 0) return;
    if (startRef.current !== null) {
      accumRef.current += (Date.now() - startRef.current) / 1000;
      startRef.current = null;
    }
    setPlaying(false);
    setFinished(false);
    setPos(found);
  };
  // 現在位置にしおりを挟む実操作（位置そのものは変わらず、再生状態にも触らない）
  const setBookmarkHere = () => {
    if (total === 0) return;
    setBookmark(pos);
  };
  // しおりの位置へ一気に飛ぶ実操作（割合ジャンプは固定の目安位置だが、こちらは自分で印を付けた位置へ戻る。再開位置はそのまま保存される）
  const jumpToBookmark = () => {
    if (bookmark === null || total === 0) return;
    if (startRef.current !== null) {
      accumRef.current += (Date.now() - startRef.current) / 1000;
      startRef.current = null;
    }
    setPlaying(false);
    const next = Math.min(total, Math.max(0, bookmark));
    if (next >= total) {
      if (accumRef.current > 0) setElapsed(accumRef.current);
      setFinished(true);
    } else {
      setFinished(false);
    }
    setPos(next);
  };
  // 読み込む前の下書き段階で語数と読了目安を確認できるようにする（読み込んだ文章の統計とは別のプレビュー）
  const draftWords = useMemo(() => draft.split(/[\s　]+/).map((w) => w.trim()).filter(Boolean).length, [draft]);
  const draftEstSeconds = settings.wpm > 0 && draftWords > 0 ? Math.round((draftWords / settings.wpm) * 60) : 0;
  const loadText = (value: string) => {
    setText(value);
    // 文章が差し替わると旧文章の位置を指すしおりは意味を失うので外す（末尾連結 appendDraftToText は同じ文章の続きなので対象外）
    setBookmark(null);
    // 目標語数も旧文章の位置を指すので一緒に外す（末尾連結は同じ文章の続きなので対象外）
    setGoalPos(-1);
    if (value.trim()) {
      setHistory((h) => [value, ...h.filter((x) => x !== value)].slice(0, 5));
    }
    restart();
  };
  // 読了後に設定速度を50上げてそのまま最初から読み直す挑戦操作（通常の「もう一度読む」は同じ速度、プリセット・±10ステップ・×2は速度変更のみで読み直しは始まらない。上げた速度は設定としてそのまま保存され、上限はスライダーと同じ1000）
  const retryFaster = () => {
    if (total === 0 || settings.wpm >= 1000) return;
    patch({ wpm: Math.min(1000, settings.wpm + 50) });
    restartAndPlay();
  };
  // 読了後に設定速度を50下げてそのまま最初から読み直す実操作（+50の挑戦版とは逆向きで、速すぎて追えなかったとき用。通常の「もう一度読む」は同じ速度、下限はスライダーと同じ100で、それ以下では無効。下げた速度は設定としてそのまま保存される）
  const retrySlower = () => {
    if (total === 0 || settings.wpm <= 100) return;
    patch({ wpm: Math.max(100, settings.wpm - 50) });
    restartAndPlay();
  };
  // 読了後に表示語数（チャンク）を1つ増やしてそのまま最初から読み直す挑戦操作（速度±50の読み直しは速さだけが変わるが、こちらは一度に表示する語数＝目の取り込み幅が変わる別の軸。増やした表示語数は設定としてそのまま保存され、上限は表示語数セレクトと同じ5で、それ以上では無効）
  const retryBiggerChunk = () => {
    if (total === 0 || settings.chunk >= 5) return;
    patch({ chunk: Math.min(5, settings.chunk + 1) });
    restartAndPlay();
  };
  // 現在位置より後ろ（未読分）だけを新しい文章として読み込み直す実操作（未読分のコピーとは違い、位置・経過時間がリセットされ残りだけの統計で読み直せる。既読分は履歴から戻せる）
  const trimToRemaining = () => {
    if (pos <= 0 || pos >= total) return;
    loadText(words.slice(pos).join(" "));
  };
  // 現在位置より前（既読分）だけを新しい文章として読み込み直す実操作（未読分だけ読み込み直す trimToRemaining とは対象が逆で、読んだ範囲だけを復習用に最初から読み直せる。既読分のコピーは取り出し用で読み直しは始まらない）
  const loadReadPortion = () => {
    if (pos <= 0 || pos >= total) return;
    loadText(words.slice(0, pos).join(" "));
  };
  // 下書きを読み込み済み文章の末尾へ連結する実操作（「読み込む」は文章全体を差し替えて位置もリセットするが、こちらは読書位置・経過時間を保ったまま続きを足せる。長い文章を分割して貼るとき用。連結後は下書きを消して二重追加を防ぎ、読了表示中だった場合は未読が増えるので読了を取り消す。連結した文章は履歴にも残す）
  const appendDraftToText = () => {
    const extra = draft.trim();
    if (!text.trim() || !extra) return;
    const combined = `${text.trim()} ${extra}`;
    setText(combined);
    setHistory((h) => [combined, ...h.filter((x) => x !== combined)].slice(0, 5));
    setDraft("");
    setFinished(false);
  };
  // 速度（WPM）を数値で直接指定して設定する実操作（スライダーの細かい操作・プリセット・±10ステップ・倍率とは別の、数値指定の設定。範囲はスライダーと同じ100〜1000に丸め、設定としてそのまま保存される。空・数値でない入力では何もしない）
  const applyWpmInput = () => {
    const parsed = parseInt(wpmInput, 10);
    if (Number.isNaN(parsed)) return;
    patch({ wpm: Math.min(1000, Math.max(100, parsed)) });
    setWpmInput("");
  };
  const patch = (p: Partial<SpeedSettings>) => setSettings((s) => ({ ...s, ...p }));

  // キーボードでも操作できるようにする（ボタン操作とは別の入力経路。Space＝再生／一時停止、←→＝表示中チャンク分だけ前後へ移動、↑↓＝速度を10ずつ増減。入力欄・セレクト・スライダーにフォーカスがあるときはそちらのキー操作を優先して何もしない。依存配列なしで毎回張り直し、常に最新の状態で判定する）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.tagName === "BUTTON" || target.tagName === "A" || target.isContentEditable)) return;
      if (total === 0) return;
      if (e.key === " ") { e.preventDefault(); togglePlay(); }
      else if (e.key === "Home") { e.preventDefault(); restart(); }
      else if (e.key === "End") { e.preventDefault(); jumpToEnd(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); stepWords(settings.chunk); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); stepWords(-settings.chunk); }
      else if (e.key === "ArrowUp") { e.preventDefault(); patch({ wpm: Math.min(1000, settings.wpm + 10) }); }
      else if (e.key === "ArrowDown") { e.preventDefault(); patch({ wpm: Math.max(100, settings.wpm - 10) }); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // 読了したら実績を保存する（同じ内容の再保存はしない）
  useEffect(() => {
    if (!finished || elapsed <= 0 || total === 0 || actualWpm <= 0) return;
    setLast((prev) => (prev && prev.total === total && Math.abs(prev.seconds - elapsed) < 0.05 && prev.wpm === actualWpm ? prev : { total, seconds: elapsed, wpm: actualWpm }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished, elapsed, total, actualWpm]);

  return (
    <div className={ROOT}>
      <Head icon="eye" title={t("速読トレーナー")} sub={t("言葉を1つずつ高速表示して読む速さを鍛える")} acc="sky" />
      <p className="text-xs text-slate-400">{t("文章を貼り付けると、言葉が1つずつ（または数語ずつ）画面中央に表示されます。速度（WPM）と表示する語数、文字サイズを調整でき、読み終えると所要時間と統計を表示します。設定と文章はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-4 gap-2">
        <Kpi k={t("総語数")} v={`${total}`} acc="sky" />
        <Kpi k={t("速度")} v={`${settings.wpm} WPM`} acc="sky" />
        <Kpi k={t("進み具合")} v={`${pct}%`} acc="sky" />
        <Kpi k={t("読了目安")} v={`${estSeconds}${t("秒")}`} acc="sky" />
      </div>
      {last && (
        <div className="flex items-center gap-2 rounded-2xl bg-slate-800/60 px-3 py-2 ring-1 ring-slate-700">
          <span className={`${SECT} shrink-0`}>{t("前回の記録")}</span>
          <span className="min-w-0 flex-1 truncate text-xs text-slate-300">
            {last.total}{t("語")} ／ {t("所要時間")} {last.seconds.toFixed(1)}{t("秒")} ／ {t("速度")} {last.wpm} WPM
          </span>
          {/* 前回の実効WPMをそのまま次回の設定速度へ適用する（スライダー・プリセット・±10ステップとは別の、前回実績ベースの実操作。範囲はスライダーと同じ100〜1000に丸め、設定としてそのまま保存される） */}
          <button className={BTN2} disabled={settings.wpm === Math.min(1000, Math.max(100, last.wpm))} onClick={() => patch({ wpm: Math.min(1000, Math.max(100, last.wpm)) })} aria-label={`${t("前回の記録")}：${t("速度")} ${last.wpm} WPM`} title={`${t("速度")}→${last.wpm} WPM`}>{t("速度")}→{last.wpm} WPM</button>
          <button className="shrink-0 text-rose-400" aria-label={t("前回の記録")} onClick={() => setLast(null)}><LucideGlyph name="x" size={13} /></button>
        </div>
      )}

      <div className="flex min-h-44 flex-col items-center justify-center rounded-2xl bg-slate-900/80 px-4 py-8 ring-1 ring-slate-700">
        {total === 0 ? (
          <p className="text-center text-sm text-slate-400">{t("下の欄に文章を貼り付けて「読み込む」を押してください。")}</p>
        ) : finished ? (
          <div className="text-center">
            <div className="text-2xl font-bold"><LucideGlyph name="party-popper" size={13} /> {t("読み終わりました")}</div>
            <div className="mt-2 text-sm text-slate-300">
              {total}{t("語")} ／ {t("所要時間")} {elapsed.toFixed(1)}{t("秒")} ／ {t("設定速度")} {settings.wpm} WPM
              {actualWpm > 0 && <> ／ {t("速度")} {actualWpm} WPM</>}
            </div>
            {/* 読了結果（語数・所要時間・実効WPM）をそのまま共有・記録用にコピーできる実操作 */}
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <CopyBtn text={`${total}${t("語")} ／ ${t("所要時間")} ${elapsed.toFixed(1)}${t("秒")} ／ ${t("設定速度")} ${settings.wpm} WPM${actualWpm > 0 ? ` ／ ${t("速度")} ${actualWpm} WPM` : ""}`} label={t("結果をコピー")} />
              <button className={BTN} onClick={restartAndPlay}>{t("もう一度読む")}</button>
              {/* 同じ速度の読み直しとは別に、速度を50上げてそのまま読み直す挑戦操作（上限1000では無効） */}
              <button className={BTN2} onClick={retryFaster} disabled={settings.wpm >= 1000} title={`${t("速度")} ${settings.wpm}→${Math.min(1000, settings.wpm + 50)} WPM`}>{t("速度")}+50：{t("もう一度読む")}</button>
              {/* 速すぎて追えなかったとき用に、速度を50下げてそのまま読み直す操作（+50の挑戦版とは逆向き。下限100では無効） */}
              <button className={BTN2} onClick={retrySlower} disabled={settings.wpm <= 100} title={`${t("速度")} ${settings.wpm}→${Math.max(100, settings.wpm - 50)} WPM`}>{t("速度")}-50：{t("もう一度読む")}</button>
              {/* 速度の読み直しとは別に、表示語数を1つ増やしてそのまま読み直す挑戦操作（上限5語では無効） */}
              <button className={BTN2} onClick={retryBiggerChunk} disabled={settings.chunk >= 5} title={`${t("一度に表示する語数")} ${settings.chunk}→${Math.min(5, settings.chunk + 1)}${t("語")}`}>{t("一度に表示する語数")}+1：{t("もう一度読む")}</button>
            </div>
          </div>
        ) : (
          <>
            <div className="w-full text-center font-bold leading-tight" style={{ fontSize: `${settings.fontSize}px` }}>{orp && current ? current.split(" ").map((w, wi) => {
              // 語の長さから最適認識点（目が止まる位置）を決める：1文字は先頭、2〜5文字は2文字目、6〜9文字は3文字目、10〜13文字は4文字目、それ以上は5文字目
              const pivot = w.length <= 1 ? 0 : w.length <= 5 ? 1 : w.length <= 9 ? 2 : w.length <= 13 ? 3 : 4;
              return (
                <span key={wi}>
                  {wi > 0 ? " " : ""}
                  <span>{w.slice(0, pivot)}</span><span className="text-rose-400">{w[pivot]}</span><span>{w.slice(pivot + 1)}</span>
                </span>
              );
            }) : (current || " ")}</div>
            {/* 前後の文脈を小さく添える（表示位置に連動し、前後が無い側は省略される。大きな中央表示・進捗表示とは別の実表示） */}
            {(contextBefore || contextAfter) && (
              <div className="mt-3 w-full truncate text-center text-xs text-slate-500" title={`${contextBefore} ${current} ${contextAfter}`}>
                {contextBefore && <span>{contextBefore} </span>}
                <span className="font-semibold text-slate-300">{current}</span>
                {contextAfter && <span> {contextAfter}</span>}
              </div>
            )}
            <div className="mt-4 text-xs text-slate-400">{Math.min(pos + settings.chunk, total)} / {total}{t("語")}</div>
            {/* 再生中・一時停止中でも今の経過時間（実測）と残り語数がその場で分かる表示（読了画面の結果表示・KPIの読了目安とは別） */}
            <div className="mt-1 text-xs text-slate-400">
              {t("所要時間")} {elapsed.toFixed(1)}{t("秒")} ／ {t("残り")} {Math.max(0, total - Math.min(pos + settings.chunk, total))}{t("語")}
            </div>
            {/* ループ再生中は何周目を読んでいるかと完了した周回数をその場で表示する（末尾で先頭へ戻るたびに増える実カウント。ループOFFでは出さない） */}
            {loop && (
              <div className="mt-1 text-xs font-semibold text-sky-300"><LucideGlyph name="repeat" size={13} /> {loopCount + 1}{t("周目")}（{loopCount}{t("周完了")}）</div>
            )}
            {/* 読書途中の進捗（読んだ語数・進み具合・経過時間・残り・読了目安）をそのままコピーできる実操作。読了画面の結果コピーとは違い、途中で中断・共有するとき用で、読書位置や再生状態には触らない */}
            <div className="mt-2">
              <CopyBtn text={`${Math.min(pos + settings.chunk, total)} / ${total}${t("語")} ／ ${t("進み具合")} ${pct}% ／ ${t("所要時間")} ${elapsed.toFixed(1)}${t("秒")} ／ ${t("残り")} ${Math.max(0, total - Math.min(pos + settings.chunk, total))}${t("語")} ／ ${t("読了目安")} ${estSeconds}${t("秒")}`} label={`${t("進み具合")}：${t("結果をコピー")}`} />
            </div>
            {/* 今まさに表示されている語（チャンク）だけをコピーする実操作。全文コピー・進捗コピー・既読／未読分コピーとは対象が違い、引っかかった語を辞書やメモへ持ち出す用。再生状態・読書位置には触らない */}
            {current && (
              <div className="mt-2">
                <CopyBtn text={current} label={`${t("位置")} ${Math.min(pos + settings.chunk, total)}${t("語")}：${t("文章をコピー")}`} />
              </div>
            )}
          </>
        )}
        <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-800 ring-1 ring-slate-700">
          <div className="h-full bg-sky-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <input
          className="mt-3 w-full accent-sky-500"
          type="range"
          min={0}
          max={Math.max(0, total - 1)}
          value={Math.min(pos, Math.max(0, total - 1))}
          disabled={total === 0}
          onChange={(e) => { setPlaying(false); setFinished(false); setPos(parseInt(e.target.value, 10) || 0); }}
          aria-label={t("位置")}
        />
        {/* 語数を数値で直接指定して飛ぶ入力（スライダーでは合わせにくい長い文章の途中位置へ、番号で一気に移動する実操作） */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <input
            className={`${IN} h-9 w-28`}
            type="number"
            min={0}
            max={total}
            value={jumpInput}
            onChange={(e) => setJumpInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && jumpToWordInput()}
            placeholder={`0〜${total}`}
            disabled={total === 0}
            aria-label={`${t("位置")}（${t("語")}）`}
          />
          <span className="text-xs text-slate-400">{t("語")}</span>
          <button className={BTN2} onClick={jumpToWordInput} disabled={total === 0 || jumpInput.trim() === ""}>{t("位置")}へ</button>
        </div>
        {/* 探したい語そのものを入力して、その語の出現位置へ飛ぶ検索ジャンプ（番号指定・割合・しおりとは探し方が違う実操作。繰り返し押すと次の出現位置へ進み、一致件数もその場で表示する） */}
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          <input
            className={`${IN} h-9 w-36`}
            type="text"
            value={findInput}
            onChange={(e) => setFindInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && jumpToFoundWord()}
            placeholder={t("検索")}
            disabled={total === 0}
            aria-label={t("検索")}
          />
          {/* 現在位置によらず検索語の最初の出現位置へ一気に飛ぶボタン（前方ジャンプは現在位置の後ろから探し始めるため、先頭の一致へ戻る用途とは探し方が違う実操作） */}
          <button className={BTN2} onClick={jumpToFirstFoundWord} disabled={total === 0 || !findQuery || findMatchCount === 0} title={`⏮🔍${t("検索")}`}><LucideGlyph name="skip-back" size={13} /><LucideGlyph name="search" size={13} />{t("検索")}</button>
          {/* 前方ジャンプとは逆向きに、検索語の前の出現位置へ飛ぶボタン（読み返したい語を後ろ向きに探す実操作） */}
          <button className={BTN2} onClick={jumpToPrevFoundWord} disabled={total === 0 || !findQuery || findMatchCount === 0} title={`←🔍${t("検索")}`}><LucideGlyph name="chevron-left" size={13} /><LucideGlyph name="search" size={13} />{t("検索")}</button>
          <button className={BTN2} onClick={jumpToFoundWord} disabled={total === 0 || !findQuery || findMatchCount === 0}><LucideGlyph name="search" size={13} />{t("検索")}</button>
          {/* 現在位置によらず検索語の最後の出現位置へ一気に飛ぶボタン（最初の出現位置へ飛ぶボタンとは対象が逆で、末尾の一致へ後方ジャンプを繰り返さずにたどり着く実操作） */}
          <button className={BTN2} onClick={jumpToLastFoundWord} disabled={total === 0 || !findQuery || findMatchCount === 0} title={`⏭🔍${t("検索")}`}><LucideGlyph name="skip-forward" size={13} /><LucideGlyph name="search" size={13} />{t("検索")}</button>
          {findQuery && total > 0 && <span className="text-xs text-slate-400">{findMatchCount}{t("語")}</span>}
          {/* 検索に一致した語すべてを位置つきでコピーする実操作（ジャンプは1件ずつ移動、件数表示は数だけだが、こちらは一致分全体の取り出し用。検索中かつ一致があるときだけ出す） */}
          {findQuery && findMatchCount > 0 && <CopyBtn text={findMatchesText} label={t("リストをコピー")} />}
        </div>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {/* ±10語では何度も押す必要がある長い文章向けの大きなステップ（±1／±10語・割合ジャンプとは刻みが違う実移動。再開位置はそのまま保存される） */}
          <button className={BTN2} onClick={() => stepWords(-50)} disabled={total === 0 || pos === 0}>-50{t("語")}</button>
          <button className={BTN2} onClick={() => stepWords(-10)} disabled={total === 0 || pos === 0}>-10{t("語")}</button>
          {/* ±10語では行き過ぎるときに1語ずつ微調整できる実移動（スライダーでの細かい位置合わせの代わり） */}
          <button className={BTN2} onClick={() => stepWords(-1)} disabled={total === 0 || pos === 0}>-1{t("語")}</button>
          <button className={BTN} onClick={togglePlay} disabled={total === 0}>{playing ? t("一時停止") : t("再生")}</button>
          {/* 読書位置はそのままに経過時間だけ0へ戻して現在位置から再生し直す（「最初から」は位置も戻り、一時停止→再生は時間を保持する。その中間の計測し直し用実操作） */}
          <button className={BTN2} onClick={restartTimerFromHere} disabled={total === 0 || pos >= total} title={`${t("所要時間")}→0：${t("再生")}`}><LucideGlyph name="timer" size={13} />{t("所要時間")}→0</button>
          <button className={BTN2} onClick={() => stepWords(1)} disabled={total === 0 || pos >= total}>+1{t("語")}</button>
          <button className={BTN2} onClick={() => stepWords(10)} disabled={total === 0 || pos >= total}>+10{t("語")}</button>
          <button className={BTN2} onClick={() => stepWords(50)} disabled={total === 0 || pos >= total}>+50{t("語")}</button>
          {/* 固定語数ステップとは別に、現在の速度で10秒読み進めた位置へ飛ぶ時間ベースの移動（速度が速いほど移動量が大きくなる） */}
          {/* ±10秒では何度も押す必要がある長い文章向けの大きな時間ステップ（±10秒・±語ステップとは刻みが違う実移動。移動量は現在の速度WPMから換算され、再開位置はそのまま保存される） */}
          <button className={BTN2} onClick={() => stepSeconds(-60)} disabled={total === 0 || pos === 0}>-60{t("秒")}</button>
          <button className={BTN2} onClick={() => stepSeconds(-10)} disabled={total === 0 || pos === 0}>-10{t("秒")}</button>
          <button className={BTN2} onClick={() => stepSeconds(10)} disabled={total === 0 || pos >= total}>+10{t("秒")}</button>
          <button className={BTN2} onClick={() => stepSeconds(60)} disabled={total === 0 || pos >= total}>+60{t("秒")}</button>
          <button className={BTN2} onClick={restart} disabled={total === 0}>{t("最初から")}</button>
          <button className={BTN2} onClick={jumpToEnd} disabled={total === 0 || pos >= total}>{t("最後へ")}</button>
          {/* 全体の割合で途中へ飛ぶ目安ジャンプ（スライダーや±語ステップとは別の実移動） */}
          {[25, 50, 75].map((p) => (
            <button key={p} className={BTN2} onClick={() => jumpToPercent(p / 100)} disabled={total === 0 || pos === Math.floor(total * (p / 100))}>{p}%</button>
          ))}
          {/* 現在位置にしおりを挟み、その位置へいつでも戻れるようにする（割合ジャンプの固定位置とは違い、自分の印へ戻る実操作。しおりは端末に保存される） */}
          <button className={BTN2} onClick={setBookmarkHere} disabled={total === 0 || bookmark === pos} title={`${t("位置")} ${pos}`}>🔖{t("しおりを挟む")}</button>
          {bookmark !== null && (
            <button className={BTN2} onClick={jumpToBookmark} disabled={pos === Math.min(bookmark, total)} title={`🔖 ${Math.min(bookmark, total)}${t("語")}`}>🔖{Math.min(bookmark, total)}{t("語")}</button>
          )}
          {bookmark !== null && (
            <button className={BTN2} onClick={() => setBookmark(null)} aria-label={t("しおりを消す")} title={t("しおりを消す")}>🔖✕</button>
          )}
        </div>
        {/* 目標語数の設定（現在位置から+50／+100語先を目標にし、再生中に達したら自動で一時停止する分量区切りの実操作。時間で区切る練習タイマーとは軸が違い、目標までの残り語数もその場で表示する） */}
        {total > 0 && (
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            <span className="text-xs text-slate-400"><LucideGlyph name="target" size={12} /></span>
            {[50, 100].map((n) => (
              <button key={n} className={BTN2} onClick={() => setGoalFromHere(n)} disabled={pos >= total}>+{n}{t("語")}</button>
            ))}
            {goalPos >= 0 && <span className="text-xs font-semibold text-sky-300"><LucideGlyph name="target" size={13} /> {Math.min(goalPos, total)}{t("語")}（{t("残り")} {Math.max(0, Math.min(goalPos, total) - pos)}{t("語")}）</span>}
            {goalPos >= 0 && <button className={BTN2} onClick={() => setGoalPos(-1)}>{t("消す")}</button>}
          </div>
        )}
        {/* キーボード操作の案内（上の useEffect の実キー操作と対応する。入力欄・ボタン等にフォーカスがある間はそちらの操作が優先される） */}
        {total > 0 && <p className="mt-2 text-center text-[11px] text-slate-500">Space：{t("再生")}／{t("一時停止")} ・ ←→：{t("位置")} ・ ↑↓：{t("速度（WPM）")} ・ Home：{t("最初から")} ・ End：{t("最後へ")}</p>}
        {/* 全文プレビュー（文章全体を見渡しながら、語をタップするとその位置へ飛ぶ実操作。前後5語の文脈表示・番号指定ジャンプ・スライダーとは探し方が違う。既読分は薄く、表示中チャンクは太字で光り、再生・ステップ・ジャンプのすべてに追従する） */}
        {total > 0 && (
          <div className="mt-3 w-full rounded-xl bg-slate-900/60 p-2 ring-1 ring-slate-700">
            <div className={`${SECT} text-left`}>{t("全文")}（{t("タップで移動")}）</div>
            <div className="mt-1 max-h-32 overflow-y-auto text-left text-xs leading-relaxed">
              {words.map((w, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => jumpToIndex(i)}
                  aria-label={`${i + 1}${t("語")}：${w}`}
                  className={`mr-1 rounded px-0.5 hover:bg-white/10 ${i >= pos && i < pos + settings.chunk ? "font-bold text-sky-300" : i < pos ? "text-slate-500" : "text-slate-300"}${findQuery && w.toLowerCase().includes(findQuery) ? " bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/50" : ""}`}
                >{w}</button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className={LBL}>
          <label className={LBL}>{t("速度（WPM）")}：{settings.wpm}
            <input className="w-full accent-sky-500" type="range" min={100} max={1000} step={10} value={settings.wpm} onChange={(e) => patch({ wpm: parseInt(e.target.value, 10) || 300 })} />
          </label>
          {/* よく使う速度へ1タップで切り替えるプリセット（選んだ値は設定としてそのまま保存される） */}
          <span className="flex flex-wrap gap-1">
            {[200, 300, 500, 800].map((preset) => (
              <button key={preset} type="button" className={settings.wpm === preset ? BTN : BTN2} onClick={() => patch({ wpm: preset })} aria-pressed={settings.wpm === preset}>{preset}</button>
            ))}
          </span>
          {/* プリセットの合間の速度を10ずつ刻んで調整するステップ（スライダーの細かい操作の代わり。範囲はスライダーと同じ100〜1000に丸め、設定としてそのまま保存される） */}
          <span className="flex flex-wrap gap-1">
            <button type="button" className={BTN2} disabled={settings.wpm <= 100} onClick={() => patch({ wpm: Math.max(100, settings.wpm - 10) })} aria-label={`${t("速度（WPM）")} -10`}>-10</button>
            <button type="button" className={BTN2} disabled={settings.wpm >= 1000} onClick={() => patch({ wpm: Math.min(1000, settings.wpm + 10) })} aria-label={`${t("速度（WPM）")} +10`}>+10</button>
          </span>
          {/* プリセット・±10ステップとは別に、速度を半分／2倍へ一気に変える倍率操作（ゆっくり読み直す／速読に挑戦する切り替え用。範囲はスライダーと同じ100〜1000に丸め、設定としてそのまま保存される） */}
          <span className="flex flex-wrap gap-1">
            <button type="button" className={BTN2} disabled={settings.wpm <= 100} onClick={() => patch({ wpm: Math.max(100, Math.round(settings.wpm / 2)) })} aria-label={`${t("速度（WPM）")} ÷2`}>÷2</button>
            <button type="button" className={BTN2} disabled={settings.wpm >= 1000} onClick={() => patch({ wpm: Math.min(1000, settings.wpm * 2) })} aria-label={`${t("速度（WPM）")} ×2`}>×2</button>
          </span>
          {/* 自動加速モードのON／OFF（再生中に10秒ごと+10WPMずつ上がるトレーニング用。手動プリセット・ステップ・倍率とは違い、押しただけでは速度は変わらず再生中にだけ効く） */}
          <span className="flex flex-wrap gap-1">
            <button type="button" className={autoUp ? BTN : BTN2} onClick={() => setAutoUp((v) => !v)} aria-pressed={autoUp} title={`10${t("秒")}：+10 WPM`}>+10 / 10{t("秒")}</button>
          </span>
          {/* ループ再生のON／OFF（ONにすると末尾まで読んでも止まらず、先頭へ戻って再生が続く繰り返し練習用。自動加速とは独立に効き、読了画面の手動の読み直しとは別の自動継続） */}
          <span className="flex flex-wrap gap-1">
            <button type="button" className={loop ? BTN : BTN2} onClick={() => setLoop((v) => !v)} aria-pressed={loop} title={`🔁：${t("もう一度読む")}`}><LucideGlyph name="repeat" size={13} />{t("もう一度読む")}</button>
          </span>
          {/* 句読点ポーズのON／OFF（ONにすると句読点を含むチャンクの表示間隔だけ2倍になり、文の切れ目で一拍置ける。自動加速・ループ・タイマーとは独立に効き、選んだ値は端末に保存される） */}
          <span className="flex flex-wrap gap-1">
            <button type="button" className={punctPause ? BTN : BTN2} onClick={() => setPunctPause((v) => !v)} aria-pressed={punctPause} title={`。、：${t("一時停止")} ×2`}>。、{t("一時停止")}×2</button>
          </span>
          {/* 中心文字ハイライト（ORP）のON／OFF（ONにすると表示中チャンクの各語の最適認識点の1文字だけが色付く。速度・表示語数・句読点ポーズとは独立に効き、選んだ値は端末に保存される） */}
          <span className="flex flex-wrap gap-1">
            <button type="button" className={orp ? BTN : BTN2} onClick={() => setOrp((v) => !v)} aria-pressed={orp} title={t("中心の文字を強調")}><LucideGlyph name="target" size={13} />{t("中心の文字を強調")}</button>
          </span>
          {/* 練習タイマーの秒数選択（選んだ秒数まで再生すると自動で一時停止する。0＝オフ。自動加速・ループ再生とは独立に効く時間区切りの実設定で、選んだ値は端末に保存される。短い30秒・中間の120秒も選べるように選択肢を増やした） */}
          <span className="flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-400"><LucideGlyph name="timer" size={13} />{t("所要時間")}</span>
            {[0, 30, 60, 120, 180, 300].map((sec) => (
              <button key={sec} type="button" className={timerLimit === sec ? BTN : BTN2} onClick={() => setTimerLimit(sec)} aria-pressed={timerLimit === sec}>{sec === 0 ? t("消す") : `${sec}${t("秒")}`}</button>
            ))}
            {timerLimit > 0 && playing && <span className="text-xs font-semibold text-sky-300">{t("残り")} {Math.max(0, Math.ceil(timerLimit - elapsed))}{t("秒")}</span>}
          </span>
          {/* 速度を数値で直接入力して設定する（スライダーでは合わせにくい中間の速度へ、数値で一気に設定する実操作。Enterでも適用できる） */}
          <span className="flex flex-wrap items-center gap-1">
            <input
              className={`${IN} h-9 w-24`}
              type="number"
              min={100}
              max={1000}
              value={wpmInput}
              onChange={(e) => setWpmInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && applyWpmInput()}
              placeholder="100〜1000"
              aria-label={t("速度（WPM）")}
            />
            <span className="text-xs text-slate-400">WPM</span>
            <button type="button" className={BTN2} onClick={applyWpmInput} disabled={wpmInput.trim() === ""}>{t("保存")}</button>
          </span>
        </div>
        <label className={LBL}>{t("一度に表示する語数")}
          {/* 表示語数の上限を3語から5語へ広げる（慣れてきたら大きなかたまりで読む上級者向けの実設定。再生間隔・文脈表示・進捗計算はすべて chunk 連動でそのまま追従する） */}
          <select className={`${IN} w-full`} value={settings.chunk} onChange={(e) => patch({ chunk: parseInt(e.target.value, 10) || 1 })}>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}{t("語")}</option>)}
          </select>
          {/* 表示語数を1語ずつ刻んで調整するステップ（セレクトで選ぶ代わりに少しずつ増減できる。範囲はセレクトと同じ1〜5に丸め、設定としてそのまま保存される。WPMの±10ステップ・文字サイズの±4pxステップと同型だが、表示語数だけステップが無かった） */}
          <span className="flex flex-wrap gap-1">
            <button type="button" className={BTN2} disabled={settings.chunk <= 1} onClick={() => patch({ chunk: Math.max(1, settings.chunk - 1) })} aria-label={`${t("一度に表示する語数")} -1`}>-1{t("語")}</button>
            <button type="button" className={BTN2} disabled={settings.chunk >= 5} onClick={() => patch({ chunk: Math.min(5, settings.chunk + 1) })} aria-label={`${t("一度に表示する語数")} +1`}>+1{t("語")}</button>
          </span>
        </label>
        <div className={LBL}>
          <label className={LBL}>{t("文字サイズ")}：{settings.fontSize}px
            <input className="w-full accent-sky-500" type="range" min={20} max={80} step={2} value={settings.fontSize} onChange={(e) => patch({ fontSize: parseInt(e.target.value, 10) || 40 })} />
          </label>
          {/* スライダーの細かい調整とは別に、よく使う文字サイズへ1タップで切り替えるプリセット（選んだ値は設定としてそのまま保存される。WPMプリセットと同型） */}
          <span className="flex flex-wrap gap-1">
            {[28, 40, 56].map((preset) => (
              <button key={preset} type="button" className={settings.fontSize === preset ? BTN : BTN2} onClick={() => patch({ fontSize: preset })} aria-pressed={settings.fontSize === preset}>{preset}px</button>
            ))}
          </span>
          {/* プリセットの合間の文字サイズを4pxずつ刻んで調整するステップ（スライダーの細かい操作の代わり。範囲はスライダーと同じ20〜80に丸め、設定としてそのまま保存される。WPMの±10ステップと同型） */}
          <span className="flex flex-wrap gap-1">
            <button type="button" className={BTN2} disabled={settings.fontSize <= 20} onClick={() => patch({ fontSize: Math.max(20, settings.fontSize - 4) })} aria-label={`${t("文字サイズ")} -4px`}>-4px</button>
            <button type="button" className={BTN2} disabled={settings.fontSize >= 80} onClick={() => patch({ fontSize: Math.min(80, settings.fontSize + 4) })} aria-label={`${t("文字サイズ")} +4px`}>+4px</button>
          </span>
        </div>
      </div>

      {/* 設定（速度・表示語数・文字サイズ）をまとめて初期値へ戻す実操作。個別のスライダーやプリセットを1つずつ戻す手間をなくす。初期値のときは無効。文章・履歴・読書位置には触らない */}
      <div className="flex justify-end">
        <button className={BTN2} disabled={settings.wpm === 300 && settings.chunk === 1 && settings.fontSize === 40} onClick={() => setSettings({ wpm: 300, chunk: 1, fontSize: 40 })}>{t("初期値に戻す")}</button>
      </div>

      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("文章を読み込む")}</div>
        <textarea className={`${IN} mt-2 h-28 w-full`} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t("読みたい文章を貼り付け（空白で区切られた言葉ごとに表示されます）")} />
        {draftWords > 0 && (
          <div className="mt-1 text-xs text-slate-400">
            {draftWords}{t("語")} ／ {t("読了目安")} {draftEstSeconds}{t("秒")}（{settings.wpm} WPM）
          </div>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          <button className={BTN} onClick={() => loadText(draft)} disabled={!draft.trim()}>{t("読み込む")}</button>
          {/* 下書きを差し替えではなく末尾へ連結する（読書位置・経過時間は保たれる。差し替えの「読み込む」とは別の実操作） */}
          {text && draft.trim() && <button className={BTN2} onClick={appendDraftToText} title={`${t("文章を読み込む")}＋`}>＋{t("読み込む")}</button>}
          <button className={BTN2} onClick={() => { setDraft(SPEED_SAMPLE); loadText(SPEED_SAMPLE); }}>{t("サンプル文章を使う")}</button>
          {/* サンプルを即読み込みせず下書きだけに入れる（読み込み済みの文章・履歴・読書位置には触らず、直してから「読み込む」できる実操作。即読み込みの「サンプル文章を使う」とは別） */}
          <button className={BTN2} onClick={() => setDraft(SPEED_SAMPLE)} disabled={draft === SPEED_SAMPLE}>{t("サンプル文章を使う")}（{t("編集")}）</button>
          {/* 下書きだけを消す（読み込み済みの文章・履歴・読書位置には触らない実操作。「文章を消す」とは対象が違う） */}
          {draft && <button className={BTN2} onClick={() => setDraft("")}>{t("消す")}</button>}
          {/* 読み込む前の下書きそのものをコピーできるようにする（読み込み済み文章のコピー・履歴のコピーとは対象が違う、編集中テキストの取り出し用実操作） */}
          {draft && <CopyBtn text={draft} label={t("文章をコピー")} />}
          {/* 読み込み済みの文章そのものをコピーできるようにする（履歴の再読み込みや下書き編集とは別の、文章の取り出し用実操作） */}
          {text && <CopyBtn text={text} label={t("文章をコピー")} />}
          {/* 現在位置より後ろ（未読分）だけをコピーできるようにする（全文コピー・結果コピー・下書きコピーとは対象が違う、続きを別アプリへ持ち出す用実操作。再開位置はそのまま保存される） */}
          {text && pos > 0 && pos < total && <CopyBtn text={words.slice(pos).join(" ")} label={`${t("残り")}：${t("文章をコピー")}`} />}
          {/* 未読分だけを新しい文章として読み込み直す（コピーして別で貼るのではなく、その場で残りだけの文章に差し替えて最初から読み直す実操作） */}
          {text && pos > 0 && pos < total && <button className={BTN2} onClick={trimToRemaining}>{t("残り")}：{t("読み込む")}</button>}
          {/* 未読分を読み込み済み文章は差し替えずに下書きへ移して編集できるようにする（未読分のコピー・未読分だけ読み込み直す操作とは対象が違い、直してから「読み込む」／末尾連結できる実操作。現在の文章・読書位置・経過時間には触らない） */}
          {text && pos > 0 && pos < total && <button className={BTN2} onClick={() => setDraft(words.slice(pos).join(" "))} disabled={draft === words.slice(pos).join(" ")}>{t("残り")}：{t("編集")}</button>}
          {/* 既読分だけを新しい文章として読み込み直す（未読分だけ読み込み直す操作とは対象が逆で、読んだ範囲の復習用実操作） */}
          {text && pos > 0 && pos < total && <button className={BTN2} onClick={loadReadPortion}>{pos}{t("語")}：{t("読み込む")}</button>}
          {/* 現在位置より前（既読分）だけをコピーできるようにする（未読分コピー・全文コピーとは対象が違う、読んだ範囲を振り返り・引用用に持ち出す実操作。再開位置はそのまま保存される） */}
          {text && pos > 0 && pos < total && <CopyBtn text={words.slice(0, pos).join(" ")} label={`${pos}${t("語")}：${t("文章をコピー")}`} />}
          {/* 既読分だけを下書きへ移して編集できるようにする（未読分の下書き編集・既読分のコピー／読み込み直しとは対象が違い、読んだ範囲を直してから「読み込む」／末尾連結できる実操作。現在の文章・読書位置・経過時間には触らない） */}
          {text && pos > 0 && pos < total && <button className={BTN2} onClick={() => setDraft(words.slice(0, pos).join(" "))} disabled={draft === words.slice(0, pos).join(" ")}>{pos}{t("語")}：{t("編集")}</button>}
          {/* 読み込み済みの文章を下書きに戻して直せるようにする（直して「読み込む」を押すと差し替わる実操作） */}
          {text && <button className={BTN2} onClick={() => setDraft(text)} disabled={draft === text}>{t("編集")}</button>}
          {text && <button className={BTN2} onClick={() => { loadText(""); setDraft(""); }}>{t("文章を消す")}</button>}
        </div>
        {history.length > 0 && (
          <div className="mt-2 flex flex-col gap-1">
            {/* 個別削除だけでなく履歴をまとめて消せるようにする（保存済み文章そのものは消えない） */}
            <div className="flex items-center justify-end gap-2">
              {/* 履歴の文章をすべてまとめてコピーする実操作（1件ずつのコピー・履歴全削除とは対象が違い、保存済み文章をまとめて棚卸し・共有へ持ち出す用。2件以上あるときだけ出す） */}
              {history.length > 1 && <CopyBtn text={history.join("\n\n")} label={t("リストをコピー")} />}
              <button className={BTN2} onClick={() => setHistory([])}>{t("履歴をすべて消す")}</button>
            </div>
            {history.map((h) => (
              <div key={h} className="flex items-center gap-1 rounded-xl bg-slate-900/60 px-2 py-1 ring-1 ring-slate-700">
                <button
                  className="min-w-0 flex-1 truncate text-left text-xs text-slate-300"
                  title={h}
                  onClick={() => { setDraft(h); loadText(h); }}
                >
                  {h}
                </button>
                {/* 履歴の文章の語数も行内に表示する（タイトルだけでは長さが分からず、どれを読み直すか選びにくいため。語数はその場で数える実表示で、読み込み・編集・コピー・削除の各操作には触らない） */}
                <span className="shrink-0 font-mono text-[11px] text-slate-500">{h.split(/[\s　]+/).map((w) => w.trim()).filter(Boolean).length}{t("語")}</span>
                {/* 履歴の文章を読み込まずに下書きへ移して編集できる操作（クリックで読み込む・コピーとは別の実操作。現在の読み込み済み文章と読書位置はそのまま） */}
                <button className="shrink-0 text-xs text-slate-400" onClick={() => setDraft(h)} aria-label={`${h.slice(0, 20)}を下書きで編集`} title={t("編集")}>{t("編集")}</button>
                {/* 履歴の文章を読み込まずにそのまま取り出せるコピー（クリックで読み込む操作とは別の実操作） */}
                <span className="shrink-0"><CopyBtn text={h} label={t("文章をコピー")} /></span>
                <button
                  className="shrink-0 text-rose-400"
                  aria-label={`${h.slice(0, 20)}を削除`}
                  onClick={() => setHistory((prev) => prev.filter((x) => x !== h))}
                ><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- カンバンボード ---------------- */
export interface KBCard { id: number; title: string; detail: string; due: string; color: string }
export interface KBColumn { id: number; name: string; cards: KBCard[] }
export interface KBArchived { card: KBCard; colId: number; colName: string }
export interface KBBoard { id: number; name: string; columns: KBColumn[]; archived?: KBArchived[] }
const KB_COLORS: { id: string; label: string; cls: string }[] = [
  { id: "none", label: "なし", cls: "ring-slate-600" },
  { id: "rose", label: "赤", cls: "ring-rose-400/60 bg-rose-500/10" },
  { id: "amber", label: "黄", cls: "ring-amber-400/60 bg-amber-500/10" },
  { id: "emerald", label: "緑", cls: "ring-emerald-400/60 bg-emerald-500/10" },
  { id: "sky", label: "青", cls: "ring-sky-400/60 bg-sky-500/10" },
  { id: "violet", label: "紫", cls: "ring-violet-400/60 bg-violet-500/10" },
];
const kbColorCls = (id: string) => KB_COLORS.find((c) => c.id === id)?.cls ?? "ring-slate-600";
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const tomorrowStr = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const nextWeekStr = () => {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export function KanbanApp() {
  const [boards, setBoards] = useLocal<KBBoard[]>("webos.kanban.boards.v1", []);
  const [activeId, setActiveId] = useLocal<number>("webos.kanban.active.v1", 0);
  const [newBoardName, setNewBoardName] = useState("");
  const [newColName, setNewColName] = useState("");
  const [cardDrafts, setCardDrafts] = useState<Record<number, string>>({});
  const [editCard, setEditCard] = useState<{ colId: number; card: KBCard } | null>(null);
  const [renameCol, setRenameCol] = useState<{ id: number; name: string } | null>(null);
  const [renameBoard, setRenameBoard] = useState<{ id: number; name: string } | null>(null);
  const [importText, setImportText] = useState("");
  const [importMsg, setImportMsg] = useState("");
  const [dragCard, setDragCard] = useState<{ colId: number; cardId: number } | null>(null);
  const [cardQuery, setCardQuery] = useState("");
  // アーカイブ一覧専用の検索入力値（ボード上のカード検索とは対象が違い、アーカイブ済みカードのタイトル・元の列名から探すためのもの）
  const [archiveQuery, setArchiveQuery] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [todayOnly, setTodayOnly] = useState(false);
  const [tomorrowOnly, setTomorrowOnly] = useState(false);
  const [noDueOnly, setNoDueOnly] = useState(false);
  const [weekOnly, setWeekOnly] = useState(false);
  const [colorFilter, setColorFilter] = useState("");
  const [detailOnly, setDetailOnly] = useState(false);
  // 詳細メモが書かれていないカードだけへの絞り込み（詳細あり絞り込み detailOnly とは逆向きで、メモの書き漏れ棚卸し用。両方は同時ONにせず排他で切り替わり、件数表示・絞り込み一括解除とも連動する）
  const [noDetailOnly, setNoDetailOnly] = useState(false);
  // 表示中カードが0件の列そのものを隠す表示トグル（カード単位の絞り込み述語 cardVisible とは対象が違い、列単位で表示／非表示を切り替える。絞り込み中は「絞り込みで0件になった列」、絞り込みが無ければ「カードが1枚も無い列」が隠れ、作業中の列へ集中できる。列・カードのデータには一切触らない）
  const [hideEmptyCols, setHideEmptyCols] = useState(false);
  // ボード変更の「元に戻す」履歴（他の操作とは別の取り消し経路）。変更前のボード全体のスナップショットをメモリ上に最大30件ため、ボード・列・カードのあらゆる変更（削除・並べ替え・列間／ボード間移動・一括延期・色付け替え・取り込み・複製）を1手ずつ戻せる。元に戻す操作自体は履歴に積まない
  const [undoStack, setUndoStack] = useState<KBBoard[][]>([]);
  const prevBoardsRef = useRef<KBBoard[] | null>(null);
  const restoringRef = useRef(false);
  useEffect(() => {
    if (prevBoardsRef.current === null) { prevBoardsRef.current = boards; return; }
    if (restoringRef.current) { restoringRef.current = false; prevBoardsRef.current = boards; return; }
    if (prevBoardsRef.current !== boards) {
      const prev = prevBoardsRef.current;
      prevBoardsRef.current = boards;
      setUndoStack((s) => [...s.slice(-29), prev]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boards]);
  const undoBoards = () => {
    const prev = undoStack[undoStack.length - 1];
    if (!prev) return;
    restoringRef.current = true;
    setUndoStack((s) => s.slice(0, -1));
    setBoards(prev);
    // 戻した先にアクティブなボードが無ければ先頭のボードを開く（ボード削除の取り消しで復活したボードへそのまま戻れるようにする）
    if (!prev.some((b) => b.id === activeId)) setActiveId(prev[0]?.id ?? 0);
  };

  const board = boards.find((b) => b.id === activeId) ?? boards[0] ?? null;
  const cardQ = cardQuery.trim().toLowerCase();
  const cardMatches = (card: KBCard) => !cardQ || card.title.toLowerCase().includes(cardQ) || card.detail.toLowerCase().includes(cardQ);
  // 検索・期限切れに加えて色ラベルでも絞り込める（すべて同じ述語に重ね、件数表示とも連動する）。期限なしも同じ述語に重ねる
  // 詳細メモの有無でも絞り込める（検索はタイトル・詳細の部分一致だが、こちらは「メモが書かれているか」自体で絞る別の述語。他の絞り込みと重ねられ、件数表示とも連動する）
  const cardVisible = (card: KBCard) => cardMatches(card) && (!overdueOnly || Boolean(card.due && card.due < todayStr())) && (!todayOnly || card.due === todayStr()) && (!tomorrowOnly || card.due === tomorrowStr()) && (!noDueOnly || !card.due) && (!weekOnly || Boolean(card.due && card.due >= todayStr() && card.due <= nextWeekStr())) && (!colorFilter || card.color === colorFilter) && (!detailOnly || Boolean(card.detail.trim())) && (!noDetailOnly || !card.detail.trim());
  const matchedCards = board && (cardQ || overdueOnly || todayOnly || tomorrowOnly || noDueOnly || weekOnly || colorFilter || detailOnly || noDetailOnly) ? board.columns.reduce((s, c) => s + c.cards.filter(cardVisible).length, 0) : null;
  const totalCards = board ? board.columns.reduce((s, c) => s + c.cards.length, 0) : 0;
  const overdue = board ? board.columns.reduce((s, c) => s + c.cards.filter((cd) => cd.due && cd.due < todayStr()).length, 0) : 0;
  const dueToday = board ? board.columns.reduce((s, c) => s + c.cards.filter((cd) => cd.due === todayStr()).length, 0) : 0;
  const dueTomorrow = board ? board.columns.reduce((s, c) => s + c.cards.filter((cd) => cd.due === tomorrowStr()).length, 0) : 0;
  const noDue = board ? board.columns.reduce((s, c) => s + c.cards.filter((cd) => !cd.due).length, 0) : 0;
  // 期限までの相対日数（今日=0、明日=1、期限切れは負）。日付文字列同士の差をUTCで計算し、カードの期限表示に「あとN日／N日過ぎ」を添えるために使う
  const dueDiffDays = (due: string) => {
    const [dy, dm, dd] = due.split("-").map((v) => parseInt(v, 10));
    const [ty, tm, td] = todayStr().split("-").map((v) => parseInt(v, 10));
    if ([dy, dm, dd, ty, tm, td].some((v) => Number.isNaN(v))) return null;
    return Math.round((Date.UTC(dy, dm - 1, dd) - Date.UTC(ty, tm - 1, td)) / 86400000);
  };
  // 詳細メモが書かれているカード数（詳細あり絞り込みボタンの件数表示用）
  const withDetail = board ? board.columns.reduce((s, c) => s + c.cards.filter((cd) => cd.detail.trim()).length, 0) : 0;
  // 期限が設定されているカード数（ボード全体の期限一括ずらしボタンの表示・件数用）
  const withDue = board ? board.columns.reduce((s, c) => s + c.cards.filter((cd) => cd.due).length, 0) : 0;
  // 色ラベルごとのカード件数（ボード全体を色別に集計した実数。カードの色付け替え・追加・削除に即連動し、色の偏りがひと目で分かるようにする）
  const colorCounts = board ? KB_COLORS.map((c) => ({ ...c, count: board.columns.reduce((s, col) => s + col.cards.filter((cd) => cd.color === c.id).length, 0) })).filter((c) => c.count > 0) : [];
  // 今日から来週（7日後）までに期限が来るカード数（期限切れ・今日・明日・期限なしの各絞り込みとは範囲が違う、直近1週間の見通し用）
  const dueThisWeek = board ? board.columns.reduce((s, c) => s + c.cards.filter((cd) => cd.due && cd.due >= todayStr() && cd.due <= nextWeekStr()).length, 0) : 0;
  // 期限切れカードだけを列名・期限つきで抜き出したコピー用テキスト（ボード全体のプレーンテキストコピー・列単位コピーとは対象が違う、遅れている分の棚卸し・共有用）
  const overdueText = board ? board.columns.flatMap((c) => c.cards.filter((cd) => cd.due && cd.due < todayStr()).map((cd) => `- ${cd.title}（${c.name}・${cd.due}）`)).join("\n") : "";
  // 今日が期限のカードだけを列名つきで抜き出したコピー用テキスト（期限切れだけコピー・ボード全体のリストコピーとは対象が違う、今日やる分の共有・メモ用）
  const dueTodayText = board ? board.columns.flatMap((c) => c.cards.filter((cd) => cd.due === todayStr()).map((cd) => `- ${cd.title}（${c.name}・${cd.due}）`)).join("\n") : "";
  // 明日が期限のカードだけを列名つきで抜き出したコピー用テキスト（今日だけコピー・期限切れだけコピーとは対象日が違う、明日の準備・共有用）
  const dueTomorrowText = board ? board.columns.flatMap((c) => c.cards.filter((cd) => cd.due === tomorrowStr()).map((cd) => `- ${cd.title}（${c.name}・${cd.due}）`)).join("\n") : "";
  // 今日から来週（7日後）までに期限が来るカードだけを列名・期限つきで抜き出したコピー用テキスト（件数表示・「来週まで」絞り込みはあるがコピーは無かった。今日だけ・明日だけ・期限切れだけコピーとは範囲が違う、直近1週間の見通し共有用）
  const dueWeekText = board ? board.columns.flatMap((c) => c.cards.filter((cd) => cd.due && cd.due >= todayStr() && cd.due <= nextWeekStr()).map((cd) => `- ${cd.title}（${c.name}・${cd.due}）`)).join("\n") : "";
  // 期限が未設定のカードだけを列名つきで抜き出したコピー用テキスト（件数表示・期限なし絞り込みはあるがコピーは無かった。期限切れ・今日・明日・来週分コピーとは対象が違う、期限の付け忘れ棚卸し・共有用）
  const noDueText = board ? board.columns.flatMap((c) => c.cards.filter((cd) => !cd.due).map((cd) => `- ${cd.title}（${c.name}）`)).join("\n") : "";
  // 現在の絞り込み（検索・期限系・色ラベル）で表示されているカードだけを列名・期限つきで抜き出したコピー用テキスト（期限別コピー・列単位コピー・ボード全体コピーとは対象が違い、今見えている分だけをそのまま共有・メモへ持ち出す用）
  const visibleCardsText = board ? board.columns.flatMap((c) => c.cards.filter(cardVisible).map((cd) => `- ${cd.title}（${c.name}${cd.due ? `・${cd.due}` : ""}）`)).join("\n") : "";
  // アーカイブ済みカードだけを元の列名・期限つきで抜き出したコピー用テキスト（列のカードのコピー・期限別コピーとは対象が違い、アーカイブ欄の中身をそのまま棚卸し・共有へ持ち出す用）
  const archivedText = board ? (board.archived ?? []).map((a) => `- ${a.card.title}（${a.colName}${a.card.due ? `・${a.card.due}` : ""}）`).join("\n") : "";
  // アーカイブ一覧の表示用絞り込み（タイトル・元の列名の部分一致。コピーは従来どおりアーカイブ全件が対象で、表示だけを絞る）
  const archiveQ = archiveQuery.trim().toLowerCase();
  const filteredArchived = board ? (board.archived ?? []).filter((a) => !archiveQ || a.card.title.toLowerCase().includes(archiveQ) || a.colName.toLowerCase().includes(archiveQ)) : [];
  // アーカイブ検索で絞り込んだ分だけ（タイトル・元の列名・期限つき）を抜き出したコピー用テキスト（アーカイブ全件コピーの archivedText とは対象が違い、検索で探した分だけをそのまま棚卸し・共有へ持ち出す用。書式は全件コピーと同じ）
  const filteredArchivedText = filteredArchived.map((a) => `- ${a.card.title}（${a.colName}${a.card.due ? `・${a.card.due}` : ""}）`).join("\n");

  const patchBoard = (fn: (b: KBBoard) => KBBoard) => {
    if (!board) return;
    setBoards((p) => p.map((b) => (b.id === board.id ? fn(b) : b)));
  };
  const createBoard = (sample: boolean) => {
    const base = Date.now();
    const nb: KBBoard = {
      id: base,
      name: newBoardName.trim() || (sample ? t("サンプルボード") : t("新しいボード")),
      columns: sample
        ? [
            { id: base + 1, name: t("やること"), cards: [{ id: base + 11, title: t("企画書を作る"), detail: "", due: "", color: "sky" }, { id: base + 12, title: t("買い物リストを確認"), detail: "", due: "", color: "none" }] },
            { id: base + 2, name: t("進行中"), cards: [{ id: base + 13, title: t("レポート作成"), detail: "", due: "", color: "amber" }] },
            { id: base + 3, name: t("完了"), cards: [] },
          ]
        : [
            { id: base + 1, name: t("やること"), cards: [] },
            { id: base + 2, name: t("進行中"), cards: [] },
            { id: base + 3, name: t("完了"), cards: [] },
          ],
    };
    setBoards((p) => [...p, nb]);
    setActiveId(nb.id);
    setNewBoardName("");
  };
  const addColumn = () => {
    if (!board || !newColName.trim()) return;
    const id = Date.now();
    patchBoard((b) => ({ ...b, columns: [...b.columns, { id, name: newColName.trim(), cards: [] }] }));
    setNewColName("");
  };
  const addCard = (colId: number) => {
    const title = (cardDrafts[colId] ?? "").trim();
    if (!title) return;
    const id = Date.now();
    patchBoard((b) => ({ ...b, columns: b.columns.map((c) => (c.id === colId ? { ...c, cards: [...c.cards, { id, title, detail: "", due: "", color: "none" }] } : c)) }));
    setCardDrafts((d) => ({ ...d, [colId]: "" }));
  };
  const moveCard = (colId: number, cardId: number, dir: -1 | 1) => {
    if (!board) return;
    const ix = board.columns.findIndex((c) => c.id === colId);
    const target = board.columns[ix + dir];
    if (!target) return;
    patchBoard((b) => {
      const card = b.columns[ix].cards.find((c) => c.id === cardId);
      if (!card) return b;
      return {
        ...b,
        columns: b.columns.map((c, i) =>
          i === ix ? { ...c, cards: c.cards.filter((x) => x.id !== cardId) }
          : i === ix + dir ? { ...c, cards: [...c.cards, card] }
          : c,
        ),
      };
    });
  };
  // カードを指定した列へ直接移動する（隣の列への←→移動・ドラッグとは別に、離れた列へ1操作で移せる実操作。移動先では既存カードの後ろに付く）
  const moveCardToColumn = (fromColId: number, cardId: number, toColId: number) => {
    if (fromColId === toColId) return;
    patchBoard((b) => {
      const card = b.columns.find((c) => c.id === fromColId)?.cards.find((c) => c.id === cardId);
      if (!card || !b.columns.some((c) => c.id === toColId)) return b;
      return {
        ...b,
        columns: b.columns.map((c) =>
          c.id === fromColId ? { ...c, cards: c.cards.filter((x) => x.id !== cardId) }
          : c.id === toColId ? { ...c, cards: [...c.cards, card] }
          : c,
        ),
      };
    });
  };
  // カードを別のボードの先頭列へ移動する（同一ボード内の列移動・ドラッグとは対象が違い、ボードをまたぐ実操作。移動先ボードに列が無い場合は何もしない。期限・色ラベル・詳細はそのまま引き継ぐ）
  const moveCardToBoard = (fromColId: number, cardId: number, toBoardId: number) => {
    if (!board || toBoardId === board.id) return;
    const card = board.columns.find((c) => c.id === fromColId)?.cards.find((c) => c.id === cardId);
    if (!card) return;
    const target = boards.find((b) => b.id === toBoardId);
    if (!target || target.columns.length === 0) return;
    setBoards((p) => p.map((b) => {
      if (b.id === board.id) return { ...b, columns: b.columns.map((c) => (c.id === fromColId ? { ...c, cards: c.cards.filter((x) => x.id !== cardId) } : c)) };
      if (b.id === toBoardId) return { ...b, columns: b.columns.map((c, i) => (i === 0 ? { ...c, cards: [...c.cards, card] } : c)) };
      return b;
    }));
  };
  // 列のカードをすべて隣の列へまとめて移動する（1枚ずつの列間移動・ドラッグとは別の一括実操作。移動先では既存カードの後ろに元の並び順のまま付き、元の列は空になる）
  const moveAllCards = (colId: number, dir: -1 | 1) => {
    if (!board) return;
    const ix = board.columns.findIndex((c) => c.id === colId);
    if (ix < 0 || !board.columns[ix + dir]) return;
    patchBoard((b) => {
      const src = b.columns[ix];
      if (!src || src.cards.length === 0) return b;
      return {
        ...b,
        columns: b.columns.map((c, i) =>
          i === ix ? { ...c, cards: [] }
          : i === ix + dir ? { ...c, cards: [...c.cards, ...src.cards] }
          : c,
        ),
      };
    });
  };
  // カードを同じ列のすぐ下に複製する（期限・色ラベル・詳細もそのまま引き継ぐ実操作）
  const duplicateCard = (colId: number, card: KBCard) => {
    const copy: KBCard = { ...card, id: Date.now() + Math.floor(Math.random() * 100000) };
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => {
        if (c.id !== colId) return c;
        const ix = c.cards.findIndex((x) => x.id === card.id);
        if (ix < 0) return c;
        const cards = [...c.cards];
        cards.splice(ix + 1, 0, copy);
        return { ...c, cards };
      }),
    }));
  };
  // 列をカードごとすぐ右へ複製する（列・カードに新しいIDを付け、期限・色ラベルも引き継ぐ実操作）
  const duplicateColumn = (col: KBColumn) => {
    const base = Date.now();
    const copy: KBColumn = {
      id: base,
      name: `${col.name}（コピー）`,
      cards: col.cards.map((cd, i) => ({ ...cd, id: base + 1 + i })),
    };
    patchBoard((b) => {
      const ix = b.columns.findIndex((c) => c.id === col.id);
      if (ix < 0) return b;
      const columns = [...b.columns];
      columns.splice(ix + 1, 0, copy);
      return { ...b, columns };
    });
  };
  // 列内のカードすべての色ラベルをまとめて付け替える（カード本体・編集画面での1枚ずつの付け替えとは別の一括実操作。色絞り込みの対象にも即反映される）
  const setColumnColor = (colId: number, color: string) => {
    if (!color) return;
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => (c.id === colId ? { ...c, cards: c.cards.map((cd) => ({ ...cd, color })) } : c)),
    }));
  };
  // カードを削除ではなくアーカイブへ移す実操作（列からは消えるがボード内に元の列名つきで保管され、あとから元の列（無ければ先頭列）へ復元できる。カードの削除・列間移動とは対象が違う、完了したカードをボードから片付ける用）
  const archiveCard = (colId: number, card: KBCard) => {
    patchBoard((b) => {
      const col = b.columns.find((c) => c.id === colId);
      if (!col || !col.cards.some((x) => x.id === card.id)) return b;
      return {
        ...b,
        columns: b.columns.map((c) => (c.id === colId ? { ...c, cards: c.cards.filter((x) => x.id !== card.id) } : c)),
        archived: [...(b.archived ?? []), { card, colId, colName: col.name }],
      };
    });
  };
  // アーカイブしたカードを元の列へ復元する実操作（元の列が削除されていたら先頭列へ戻す。列が1つも無いボードでは何もしない。期限・色ラベル・詳細はアーカイブ前のまま戻る）
  const restoreArchivedCard = (cardId: number) => {
    patchBoard((b) => {
      const entry = (b.archived ?? []).find((a) => a.card.id === cardId);
      if (!entry || b.columns.length === 0) return b;
      const targetId = b.columns.some((c) => c.id === entry.colId) ? entry.colId : b.columns[0].id;
      return {
        ...b,
        archived: (b.archived ?? []).filter((a) => a.card.id !== cardId),
        columns: b.columns.map((c) => (c.id === targetId ? { ...c, cards: [...c.cards, entry.card] } : c)),
      };
    });
  };
  // アーカイブしたカードを完全に取り除く実操作（復元とは違い、ボードからも消える）
  const deleteArchivedCard = (cardId: number) => {
    patchBoard((b) => ({ ...b, archived: (b.archived ?? []).filter((a) => a.card.id !== cardId) }));
  };
  // アーカイブしたカードをすべて元の列へまとめて復元する実操作（1件ずつの復元とは別の一括操作。元の列が削除されていたカードは先頭列へ戻し、アーカイブ欄は空になる。列が1つも無いボードでは何もしない）
  const restoreAllArchived = () => {
    patchBoard((b) => {
      const entries = b.archived ?? [];
      if (entries.length === 0 || b.columns.length === 0) return b;
      let columns = b.columns.map((c) => ({ ...c, cards: [...c.cards] }));
      for (const entry of entries) {
        const targetId = columns.some((c) => c.id === entry.colId) ? entry.colId : columns[0].id;
        columns = columns.map((c) => (c.id === targetId ? { ...c, cards: [...c.cards, entry.card] } : c));
      }
      return { ...b, archived: [], columns };
    });
  };
  // アーカイブ検索で絞り込んだ分だけをまとめて元の列へ復元する実操作（全件復元の restoreAllArchived・絞り込み分のコピーとは対象が違い、検索で探した分だけをボードへ戻す。元の列が削除されていたカードは先頭列へ戻す。列が1つも無いボードでは何もしない）
  const restoreFilteredArchived = () => {
    const ids = new Set(filteredArchived.map((a) => a.card.id));
    if (ids.size === 0) return;
    patchBoard((b) => {
      const entries = (b.archived ?? []).filter((a) => ids.has(a.card.id));
      if (entries.length === 0 || b.columns.length === 0) return b;
      let columns = b.columns.map((c) => ({ ...c, cards: [...c.cards] }));
      for (const entry of entries) {
        const targetId = columns.some((c) => c.id === entry.colId) ? entry.colId : columns[0].id;
        columns = columns.map((c) => (c.id === targetId ? { ...c, cards: [...c.cards, entry.card] } : c));
      }
      return { ...b, archived: (b.archived ?? []).filter((a) => !ids.has(a.card.id)), columns };
    });
  };
  // アーカイブしたカードをすべてまとめて完全に取り除く実操作（1件ずつの完全削除とは別の一括操作。列のカードには触らない）
  const deleteAllArchived = () => {
    patchBoard((b) => ({ ...b, archived: [] }));
  };
  // アーカイブ検索で絞り込んだ分だけをまとめて完全に取り除く実操作（全件削除の deleteAllArchived・絞り込み分の復元／コピーとは対象が違い、検索で探した分だけをボードからも消す。検索に当たらなかったアーカイブはそのまま残る）
  const deleteFilteredArchived = () => {
    const ids = new Set(filteredArchived.map((a) => a.card.id));
    if (ids.size === 0) return;
    patchBoard((b) => ({ ...b, archived: (b.archived ?? []).filter((a) => !ids.has(a.card.id)) }));
  };
  // 期限切れカードをすべてまとめてアーカイブへ移す実操作（カード1枚ずつのアーカイブ・期限切れの一括延期とは対象が違い、遅れている分をボードからまとめて片付ける用。元の列名つきで保管され、アーカイブ欄から元の列へ復元できる）
  const archiveOverdueCards = () => {
    const today = todayStr();
    patchBoard((b) => {
      const archived = [...(b.archived ?? [])];
      const columns = b.columns.map((c) => {
        const over = c.cards.filter((cd) => cd.due && cd.due < today);
        over.forEach((card) => archived.push({ card, colId: c.id, colName: c.name }));
        return { ...c, cards: c.cards.filter((cd) => !(cd.due && cd.due < today)) };
      });
      return { ...b, columns, archived };
    });
  };
  // 列のカードをすべてまとめてアーカイブへ移す実操作（カード1枚ずつのアーカイブ・期限切れカードだけの一括アーカイブとは対象が違い、列ごと片付けたいとき用。列自体は残り、元の列名つきで保管され、アーカイブ欄から元の列へ復元できる）
  const archiveColumnCards = (colId: number) => {
    patchBoard((b) => {
      const col = b.columns.find((c) => c.id === colId);
      if (!col || col.cards.length === 0) return b;
      return {
        ...b,
        columns: b.columns.map((c) => (c.id === colId ? { ...c, cards: [] } : c)),
        archived: [...(b.archived ?? []), ...col.cards.map((card) => ({ card, colId, colName: col.name }))],
      };
    });
  };
  // 列は残したまま、その列のカードだけをすべて削除する（列ごと削除とは対象が違う実操作）
  const clearColumnCards = (colId: number) => {
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => (c.id === colId ? { ...c, cards: [] } : c)),
    }));
  };
  // 列そのものを左右に並べ替える（列内のカード順はそのまま保持される実操作）
  const reorderColumn = (colId: number, dir: -1 | 1) => {
    patchBoard((b) => {
      const ix = b.columns.findIndex((c) => c.id === colId);
      const jx = ix + dir;
      if (ix < 0 || jx < 0 || jx >= b.columns.length) return b;
      const columns = [...b.columns];
      [columns[ix], columns[jx]] = [columns[jx], columns[ix]];
      return { ...b, columns };
    });
  };
  // 列そのものを一番左／一番右へ一気に移動する（←→の1つずつ並べ替えでは何度も押す必要がある列が多いボード向けの実操作。列内のカード順はそのまま保持される）
  const moveColumnToEdge = (colId: number, edge: "first" | "last") => {
    patchBoard((b) => {
      const ix = b.columns.findIndex((c) => c.id === colId);
      if (ix < 0) return b;
      const columns = [...b.columns];
      const [col] = columns.splice(ix, 1);
      if (edge === "first") columns.unshift(col);
      else columns.push(col);
      return { ...b, columns };
    });
  };
  // 列内のカードをタイトル順（あいうえお順）に並べ替える（期限順ソート・手動の上下移動とは別の実操作）
  const sortColumnByTitle = (colId: number) => {
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => (c.id === colId ? { ...c, cards: [...c.cards].sort((x, y) => x.title.localeCompare(y.title, "ja")) } : c)),
    }));
  };
  // 列内のカードの並びをそのまま逆順にする（タイトル順・期限順ソートや手動の上下移動とは違い、現在の順序を反転させる実操作）
  const reverseColumnCards = (colId: number) => {
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => (c.id === colId ? { ...c, cards: [...c.cards].reverse() } : c)),
    }));
  };
  // 列内のカードをランダムな順番に並べ替える（タイトル順・期限順ソートや逆順とは違い、順序を無作為に入れ替える実操作。優先順位を付け直すきっかけや、順番に意味が無い列の並びをリフレッシュする用）
  const shuffleColumnCards = (colId: number) => {
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => {
        if (c.id !== colId || c.cards.length < 2) return c;
        const cards = [...c.cards];
        for (let i = cards.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [cards[i], cards[j]] = [cards[j], cards[i]];
        }
        return { ...c, cards };
      }),
    }));
  };
  // 列内のカードを色ラベルの並び順（なし→赤→黄→緑→青→紫、KB_COLORSの定義順）に並べ替える（タイトル順・期限順ソートや逆順・シャッフルとは軸が違う実操作。同色同士の元の並びは安定ソートで保たれ、色絞り込み・色別件数表示ともそのまま連動する）
  const sortColumnByColor = (colId: number) => {
    const rank = (color: string) => {
      const ix = KB_COLORS.findIndex((c) => c.id === color);
      return ix < 0 ? KB_COLORS.length : ix;
    };
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => (c.id === colId ? { ...c, cards: [...c.cards].sort((x, y) => rank(x.color) - rank(y.color)) } : c)),
    }));
  };
  // 列内のカードを期限の早い順に並べ替える（期限なしは末尾、手動の上下移動とは別の実操作）
  const sortColumnByDue = (colId: number) => {
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => (c.id === colId ? { ...c, cards: [...c.cards].sort((x, y) => (x.due ? (y.due ? x.due.localeCompare(y.due) : -1) : y.due ? 1 : 0)) } : c)),
    }));
  };
  // 列内のカードを期限の遅い順に並べ替える（早い順ソートとは逆向きで、期限なしは末尾のまま。先の予定から確認したいとき用の実操作）
  const sortColumnByDueDesc = (colId: number) => {
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => (c.id === colId ? { ...c, cards: [...c.cards].sort((x, y) => (x.due ? (y.due ? y.due.localeCompare(x.due) : -1) : y.due ? 1 : 0)) } : c)),
    }));
  };
  // ボード全体を複製する（列・カード・期限・色ラベルごと新しいIDで複製し、複製側をアクティブにする実操作）
  const duplicateBoard = () => {
    if (!board) return;
    const base = Date.now();
    const nb: KBBoard = {
      id: base,
      name: `${board.name}（コピー）`,
      columns: board.columns.map((c, ci) => ({
        id: base + ci + 1,
        name: c.name,
        cards: c.cards.map((cd, di) => ({ ...cd, id: base + 1000 + ci * 1000 + di })),
      })),
      // アーカイブ済みカードも複製する（元の列IDは複製側の列IDへ付け替え、復元が複製側のボード内で効くようにする）
      archived: (board.archived ?? []).map((a, ai) => {
        const ci = board.columns.findIndex((c) => c.id === a.colId);
        return { card: { ...a.card, id: base + 9000 + ai }, colId: ci >= 0 ? base + ci + 1 : base + 1, colName: a.colName };
      }),
    };
    setBoards((p) => [...p, nb]);
    setActiveId(nb.id);
  };
  // カード本体から編集画面を開かずに期限を今日へ付け替えるクイック操作（明日クイック・編集画面内のクイック設定・期限切れ一括延期とは対象が違う実操作）
  const setCardDueToday = (colId: number, cardId: number) => {
    const today = todayStr();
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => (c.id === colId ? { ...c, cards: c.cards.map((cd) => (cd.id === cardId ? { ...cd, due: today } : cd)) } : c)),
    }));
  };
  // カード本体から編集画面を開かずに期限そのものを消すクイック操作（今日／明日への付け替え・編集画面内の期限クリアとは対象が違う実操作）
  const clearCardDue = (colId: number, cardId: number) => {
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => (c.id === colId ? { ...c, cards: c.cards.map((cd) => (cd.id === cardId ? { ...cd, due: "" } : cd)) } : c)),
    }));
  };
  // カード本体から編集画面を開かずに期限を明日へ付け替えるクイック操作（編集画面内のクイック設定・期限切れ一括延期とは別の実操作）
  const setCardDueTomorrow = (colId: number, cardId: number) => {
    const tomorrow = tomorrowStr();
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => (c.id === colId ? { ...c, cards: c.cards.map((cd) => (cd.id === cardId ? { ...cd, due: tomorrow } : cd)) } : c)),
    }));
  };
  // カード本体から編集画面を開かずに期限を来週（今日から7日後）へ付け替えるクイック操作（編集画面内の「来週」クイックとは入口が違い、カード本体の今日／明日クイックの延長。保存操作なしで即反映される）
  const setCardDueNextWeek = (colId: number, cardId: number) => {
    const nextWeek = nextWeekStr();
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => (c.id === colId ? { ...c, cards: c.cards.map((cd) => (cd.id === cardId ? { ...cd, due: nextWeek } : cd)) } : c)),
    }));
  };
  // カードの期限をその日付から相対的に前後へずらすクイック操作（今日／明日／来週への絶対付け替えとは違い、元の期限から±日数だけ動くので、数日先の予定をそのまま1日ずらせる。期限が無いカードには効かない）
  const shiftCardDue = (colId: number, cardId: number, days: number) => {
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => (c.id === colId ? {
        ...c,
        cards: c.cards.map((cd) => {
          if (cd.id !== cardId || !cd.due) return cd;
          const [y, mo, da] = cd.due.split("-").map((v) => parseInt(v, 10));
          if ([y, mo, da].some((v) => Number.isNaN(v))) return cd;
          const dt = new Date(y, mo - 1, da);
          dt.setDate(dt.getDate() + days);
          return { ...cd, due: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}` };
        }),
      } : c)),
    }));
  };
  // 列内の期限ありカードの期限をまとめて相対的に前後へずらす一括操作（カード1枚ずつの±1日ずらし shiftCardDue・ボード全体の期限切れ／今日／明日／期限なしの一括付け替えとは対象範囲が違い、列単位で予定をまとめて動かせる。期限が無いカードには触らない）
  const shiftColumnDue = (colId: number, days: number) => {
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => (c.id === colId ? {
        ...c,
        cards: c.cards.map((cd) => {
          if (!cd.due) return cd;
          const [y, mo, da] = cd.due.split("-").map((v) => parseInt(v, 10));
          if ([y, mo, da].some((v) => Number.isNaN(v))) return cd;
          const dt = new Date(y, mo - 1, da);
          dt.setDate(dt.getDate() + days);
          return { ...cd, due: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}` };
        }),
      } : c)),
    }));
  };
  // ボード全体の期限ありカードの期限をまとめて相対的に前後へずらす一括操作（列単位の shiftColumnDue・カード1枚ずつの shiftCardDue とは対象範囲が違い、期限切れ／今日などへの絶対付け替えとも違う。週全体の予定が1日ずれたときに列をまたいでまとめて動かせる。期限が無いカードには触らない）
  const shiftAllDue = (days: number) => {
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => ({
        ...c,
        cards: c.cards.map((cd) => {
          if (!cd.due) return cd;
          const [y, mo, da] = cd.due.split("-").map((v) => parseInt(v, 10));
          if ([y, mo, da].some((v) => Number.isNaN(v))) return cd;
          const dt = new Date(y, mo - 1, da);
          dt.setDate(dt.getDate() + days);
          return { ...cd, due: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}` };
        }),
      })),
    }));
  };
  // 期限切れカードの期限をまとめて今日へ付け替える（各カードを個別に編集し直す手間をなくす実操作）
  const postponeOverdue = () => {
    const today = todayStr();
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => ({ ...c, cards: c.cards.map((cd) => (cd.due && cd.due < today ? { ...cd, due: today } : cd)) })),
    }));
  };
  // 期限切れカードの期限をまとめて来週（今日から7日後）へ付け替える（今日／明日への一括延期とは付け替え先が違う実操作。今週中には手が回らない分を翌週へ回す用）
  const postponeOverdueToNextWeek = () => {
    const today = todayStr();
    const nextWeek = nextWeekStr();
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => ({ ...c, cards: c.cards.map((cd) => (cd.due && cd.due < today ? { ...cd, due: nextWeek } : cd)) })),
    }));
  };
  // 期限切れカードの期限をまとめて明日へ付け替える（今日へ付け替える一括延期とは付け替え先が違う実操作。今日中には手が回らない分を翌日へ回す用）
  const postponeOverdueToTomorrow = () => {
    const today = todayStr();
    const tomorrow = tomorrowStr();
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => ({ ...c, cards: c.cards.map((cd) => (cd.due && cd.due < today ? { ...cd, due: tomorrow } : cd)) })),
    }));
  };
  // 今日が期限のカードをまとめて明日へ付け替える（期限切れの一括延期とは対象が違う実操作。今日の分を翌日へ回す用）
  const postponeDueTodayToTomorrow = () => {
    const today = todayStr();
    const tomorrow = tomorrowStr();
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => ({ ...c, cards: c.cards.map((cd) => (cd.due === today ? { ...cd, due: tomorrow } : cd)) })),
    }));
  };
  // 今日が期限のカードをまとめて来週（今日から7日後）へ付け替える（今日→明日への一括延期とは付け替え先が違う実操作。今週中には手が回らない今日の分を翌週へ回す用）
  const postponeDueTodayToNextWeek = () => {
    const today = todayStr();
    const nextWeek = nextWeekStr();
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => ({ ...c, cards: c.cards.map((cd) => (cd.due === today ? { ...cd, due: nextWeek } : cd)) })),
    }));
  };
  // 明日が期限のカードをまとめて来週（今日から7日後）へ付け替える（今日→来週・期限切れ→来週の一括延期とは対象日が違う実操作。明日の分を翌週へ先送りする用）
  const postponeDueTomorrowToNextWeek = () => {
    const tomorrow = tomorrowStr();
    const nextWeek = nextWeekStr();
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => ({ ...c, cards: c.cards.map((cd) => (cd.due === tomorrow ? { ...cd, due: nextWeek } : cd)) })),
    }));
  };
  // 期限が未設定のカードにまとめて今日を期限として付ける（期限切れ・今日のカードの一括延期とは対象が違い、期限の付け忘れをまとめて今日の予定に変える実操作）
  const setNoDueToToday = () => {
    const today = todayStr();
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => ({ ...c, cards: c.cards.map((cd) => (!cd.due ? { ...cd, due: today } : cd)) })),
    }));
  };
  // 期限が未設定のカードにまとめて明日を期限として付ける（期限なし→今日の一括設定とは付け替え先が違う実操作。今日ではなく明日から手をつける分をまとめて明日の予定に変える用）
  const setNoDueToTomorrow = () => {
    const tomorrow = tomorrowStr();
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => ({ ...c, cards: c.cards.map((cd) => (!cd.due ? { ...cd, due: tomorrow } : cd)) })),
    }));
  };
  // 期限が未設定のカードにまとめて来週（今日から7日後）を期限として付ける（期限なし→今日／明日への一括設定とは付け替え先が違う実操作。今週・明日ではなく来週から手をつける分をまとめて来週の予定に変える用）
  const setNoDueToNextWeek = () => {
    const nextWeek = nextWeekStr();
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => ({ ...c, cards: c.cards.map((cd) => (!cd.due ? { ...cd, due: nextWeek } : cd)) })),
    }));
  };
  // 同じ列の中でカードを上下に並べ替える（列間移動とは別の実操作）
  const reorderCard = (colId: number, cardId: number, dir: -1 | 1) => {
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => {
        if (c.id !== colId) return c;
        const ix = c.cards.findIndex((x) => x.id === cardId);
        const jx = ix + dir;
        if (ix < 0 || jx < 0 || jx >= c.cards.length) return c;
        const cards = [...c.cards];
        [cards[ix], cards[jx]] = [cards[jx], cards[ix]];
        return { ...c, cards };
      }),
    }));
  };
  // カードを同じ列の一番上／一番下へ一気に移動する（↑↓の1つずつ移動では何度も押す必要がある長い列向けの実操作）
  const moveCardToEdge = (colId: number, cardId: number, edge: "top" | "bottom") => {
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => {
        if (c.id !== colId) return c;
        const ix = c.cards.findIndex((x) => x.id === cardId);
        if (ix < 0) return c;
        const cards = [...c.cards];
        const [card] = cards.splice(ix, 1);
        if (edge === "top") cards.unshift(card);
        else cards.push(card);
        return { ...c, cards };
      }),
    }));
  };
  const dropOnColumn = (colId: number) => {
    if (!dragCard || !board || dragCard.colId === colId) { setDragCard(null); return; }
    const fromIx = board.columns.findIndex((c) => c.id === dragCard.colId);
    const toIx = board.columns.findIndex((c) => c.id === colId);
    if (fromIx < 0 || toIx < 0) { setDragCard(null); return; }
    patchBoard((b) => {
      const card = b.columns[fromIx].cards.find((c) => c.id === dragCard.cardId);
      if (!card) return b;
      return {
        ...b,
        columns: b.columns.map((c, i) =>
          i === fromIx ? { ...c, cards: c.cards.filter((x) => x.id !== dragCard.cardId) }
          : i === toIx ? { ...c, cards: [...c.cards, card] }
          : c,
        ),
      };
    });
    setDragCard(null);
  };
  const saveCardEdit = () => {
    if (!editCard) return;
    patchBoard((b) => ({
      ...b,
      columns: b.columns.map((c) => (c.id === editCard.colId ? { ...c, cards: c.cards.map((x) => (x.id === editCard.card.id ? { ...editCard.card, title: editCard.card.title.trim() || x.title } : x)) } : c)),
    }));
    setEditCard(null);
  };
  const doImport = () => {
    try {
      const parsed = JSON.parse(importText) as KBBoard;
      if (!parsed || !Array.isArray(parsed.columns)) throw new Error("bad");
      const base = Date.now();
      const nb: KBBoard = {
        id: base,
        name: String(parsed.name || t("取り込んだボード")),
        columns: parsed.columns.map((c, ci) => ({
          id: base + ci + 1,
          name: String(c.name ?? ""),
          cards: (Array.isArray(c.cards) ? c.cards : []).map((cd, di) => ({
            id: base + 100 + ci * 100 + di,
            title: String(cd.title ?? ""),
            detail: String(cd.detail ?? ""),
            due: String(cd.due ?? ""),
            color: String(cd.color ?? "none"),
          })),
        })),
      };
      setBoards((p) => [...p, nb]);
      setActiveId(nb.id);
      setImportText("");
      setImportMsg(t("取り込みました"));
    } catch {
      setImportMsg(t("取り込めませんでした。JSONの形式を確認してください。"));
    }
  };

  return (
    <div className={ROOT}>
      <Head icon="folder-open" title={t("カンバンボード")} sub={t("列とカードで仕事の流れを見える化する")} acc="violet" />
      <p className="text-xs text-slate-400">{t("複数のボードを持ち、列（やること／進行中／完了など）の中でカードを進めます。カードには期限と色ラベルを付けられ、ボタンやドラッグで列の間を移動できます。ボードはJSONで書き出し・取り込みができます。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-4 gap-2">
        <Kpi k={t("ボード数")} v={`${boards.length}`} acc="violet" />
        <Kpi k={t("列の数")} v={board ? `${board.columns.length}` : "0"} acc="violet" />
        <Kpi k={t("カード合計")} v={`${totalCards}`} acc="violet" />
        <Kpi k={t("期限切れ")} v={`${overdue}`} acc="violet" />
      </div>

      {/* 色ラベル別のカード件数サマリー（色セレクトの絞り込みとは別に、ボード全体でどの色が何枚あるかを集計して見せる実表示。色の付け替え・カードの追加／削除に即連動する） */}
      {board && colorCounts.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className={`${SECT} shrink-0`}>{t("色ラベル")}</span>
          {colorCounts.map((c) => (
            <span key={c.id} className={`rounded-full bg-slate-800/60 px-2 py-0.5 text-xs text-slate-300 ring-1 ${kbColorCls(c.id)}`}>{t(c.label)}：{c.count}</span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-1">
        {boards.map((b) => (
          <button key={b.id} className={board && b.id === board.id ? BTN : BTN2} onClick={() => setActiveId(b.id)}>
            {b.name}（{b.columns.reduce((s, c) => s + c.cards.length, 0)}）
          </button>
        ))}
      </div>
      {/* 直前のボード変更を取り消す実操作（削除したボード・列・カードや一括操作も、変更前の状態へそのまま戻せる。残り手数をボタンに出す） */}
      {undoStack.length > 0 && (
        <div className="flex justify-end">
          <button className={BTN2} onClick={undoBoards}><LucideGlyph name="undo-2" size={13} /> {t("元に戻す")}（{undoStack.length}）</button>
        </div>
      )}
      {board && (
        <div className="flex flex-wrap items-center gap-2">
          {renameBoard && renameBoard.id === board.id ? (
            <>
              <input className={`${IN} h-9 min-w-32 flex-1`} value={renameBoard.name} onChange={(e) => setRenameBoard({ id: board.id, name: e.target.value })} placeholder={t("ボード名")} aria-label={t("ボード名")} />
              <button className={BTN} onClick={() => { const name = renameBoard.name.trim(); if (name) setBoards((p) => p.map((b) => (b.id === board.id ? { ...b, name } : b))); setRenameBoard(null); }}>{t("保存")}</button>
              <button className={BTN2} onClick={() => setRenameBoard(null)}>{t("キャンセル")}</button>
            </>
          ) : (
            <>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{board.name}</span>
              <button className={BTN2} onClick={duplicateBoard} aria-label={`${board.name}を複製`} title={`${board.name}を複製`}><LucideGlyph name="copy" size={13} /></button>
              <button className={BTN2} onClick={() => setRenameBoard({ id: board.id, name: board.name })}>{t("名前変更")}</button>
            </>
          )}
        </div>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("ボードを作成")}</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <input className={`${IN} min-w-32 flex-1`} value={newBoardName} onChange={(e) => setNewBoardName(e.target.value)} placeholder={t("ボード名")} />
          <button className={BTN} onClick={() => createBoard(false)}>{t("空のボードを作成")}</button>
          <button className={BTN2} onClick={() => createBoard(true)}>{t("サンプルボードを作成")}</button>
          {board && <button className="text-rose-400" onClick={() => { if (window.confirm(t("このボードを削除しますか？"))) setBoards((p) => p.filter((b) => b.id !== board.id)); }}>{t("現在のボードを削除")}</button>}
        </div>
      </div>

      {board ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${IN} min-w-40 flex-1`}
              value={cardQuery}
              onChange={(e) => setCardQuery(e.target.value)}
              placeholder={t("カードを検索")}
              aria-label={t("カードを検索")}
            />
            {matchedCards !== null && <span className="text-xs text-slate-400">{matchedCards} / {totalCards}</span>}
            {cardQuery && <button className={BTN2} onClick={() => setCardQuery("")} aria-label={t("カードを検索")}><LucideGlyph name="x" size={13} /></button>}
            <button className={overdueOnly ? BTN : BTN2} onClick={() => setOverdueOnly((v) => !v)} aria-pressed={overdueOnly}>
              {t("期限切れ")}（{overdue}）
            </button>
            {/* 期限切れとは別に「期限が今日」のカードだけへ絞り込む（検索・色ラベルとも重ねられる） */}
            <button className={todayOnly ? BTN : BTN2} onClick={() => setTodayOnly((v) => !v)} aria-pressed={todayOnly}>
              {t("今日")}（{dueToday}）
            </button>
            {/* 期限切れ・今日とは別に「期限が明日」のカードだけへ絞り込む（明日の準備用。検索・色ラベルとも重ねられる） */}
            <button className={tomorrowOnly ? BTN : BTN2} onClick={() => setTomorrowOnly((v) => !v)} aria-pressed={tomorrowOnly}>
              {t("明日")}（{dueTomorrow}）
            </button>
            {/* 期限切れ・今日・明日とは別に「今日から来週（7日後）まで」に期限が来るカードだけへ絞り込む（直近1週間の見通し用。検索・色ラベルとも重ねられる） */}
            <button className={weekOnly ? BTN : BTN2} onClick={() => setWeekOnly((v) => !v)} aria-pressed={weekOnly}>
              {t("来週")}（{dueThisWeek}）
            </button>
            {/* 期限切れ・今日とは別に「期限が未設定」のカードだけへ絞り込む（期限を付け忘れたカードの棚卸し用。検索・色ラベルとも重ねられる） */}
            <button className={noDueOnly ? BTN : BTN2} onClick={() => setNoDueOnly((v) => !v)} aria-pressed={noDueOnly}>
              {t("期限")}{t("なし")}（{noDue}）
            </button>
            {overdue > 0 && (
              <button className={BTN2} onClick={postponeOverdue} title={`${t("期限切れ")}→${t("今日")}`}>{t("期限切れ")}→{t("今日")}</button>
            )}
            {/* 期限切れを今日ではなく明日へまとめて回す一括延期（今日への一括延期とは付け替え先が違う実操作） */}
            {overdue > 0 && (
              <button className={BTN2} onClick={postponeOverdueToTomorrow} title={`${t("期限切れ")}→${t("明日")}`}>{t("期限切れ")}→{t("明日")}</button>
            )}
            {/* 期限切れを今日・明日ではなく来週（7日後）へまとめて回す一括延期（付け替え先が違う実操作） */}
            {overdue > 0 && (
              <button className={BTN2} onClick={postponeOverdueToNextWeek} title={`${t("期限切れ")}→${t("来週")}`}>{t("期限切れ")}→{t("来週")}</button>
            )}
            {/* 期限切れを延期ではなくまとめてアーカイブへ片付ける一括操作（1枚ずつのアーカイブとは別。アーカイブ欄から元の列へ復元できる） */}
            {overdue > 0 && (
              <button className={BTN2} onClick={archiveOverdueCards} title={`${t("期限切れ")}→${t("アーカイブ")}`}>📥{t("期限切れ")}→{t("アーカイブ")}</button>
            )}
            {/* 今日が期限のカードをまとめて明日へ回す一括延期（期限切れの一括延期とは対象が違う実操作） */}
            {dueToday > 0 && (
              <button className={BTN2} onClick={postponeDueTodayToTomorrow} title={`${t("今日")}→${t("明日")}`}>{t("今日")}→{t("明日")}</button>
            )}
            {/* 今日が期限のカードをまとめて来週（7日後）へ回す一括延期（今日→明日とは付け替え先が違う実操作） */}
            {dueToday > 0 && (
              <button className={BTN2} onClick={postponeDueTodayToNextWeek} title={`${t("今日")}→${t("来週")}`}>{t("今日")}→{t("来週")}</button>
            )}
            {/* 明日が期限のカードをまとめて来週（7日後）へ回す一括延期（今日→来週・期限切れ→来週とは対象日が違う実操作） */}
            {dueTomorrow > 0 && (
              <button className={BTN2} onClick={postponeDueTomorrowToNextWeek} title={`${t("明日")}→${t("来週")}`}>{t("明日")}→{t("来週")}</button>
            )}
            {/* 期限が未設定のカードにまとめて今日を期限として付ける（期限切れ・今日の一括延期とは対象が違う実操作） */}
            {noDue > 0 && (
              <button className={BTN2} onClick={setNoDueToToday} title={`${t("期限")}${t("なし")}→${t("今日")}`}>{t("期限")}{t("なし")}→{t("今日")}</button>
            )}
            {/* 期限が未設定のカードにまとめて明日を期限として付ける（期限なし→今日の一括設定とは付け替え先が違う実操作） */}
            {noDue > 0 && (
              <button className={BTN2} onClick={setNoDueToTomorrow} title={`${t("期限")}${t("なし")}→${t("明日")}`}>{t("期限")}{t("なし")}→{t("明日")}</button>
            )}
            {/* 期限が未設定のカードにまとめて来週（7日後）を期限として付ける（期限なし→今日／明日への一括設定とは付け替え先が違う実操作） */}
            {noDue > 0 && (
              <button className={BTN2} onClick={setNoDueToNextWeek} title={`${t("期限")}${t("なし")}→${t("来週")}`}>{t("期限")}{t("なし")}→{t("来週")}</button>
            )}
            {/* ボード全体の期限ありカードの期限をまとめて1日だけ前後へずらす一括操作（列単位の±1日ずらしとは対象範囲が違い、週全体の予定がずれたときに列をまたいで動かせる。期限が無いカードには触らない） */}
            {withDue > 0 && (
              <button className={BTN2} onClick={() => shiftAllDue(-1)} title={`${t("期限")} -1${t("日")}：${withDue}`}><LucideGlyph name="calendar-days" size={12} />-1{t("日")}（{withDue}）</button>
            )}
            {withDue > 0 && (
              <button className={BTN2} onClick={() => shiftAllDue(1)} title={`${t("期限")} +1${t("日")}：${withDue}`}><LucideGlyph name="calendar-days" size={12} />+1{t("日")}（{withDue}）</button>
            )}
            <select className={`${IN} w-32`} value={colorFilter} onChange={(e) => setColorFilter(e.target.value)} aria-label={t("色ラベル")}>
              <option value="">{t("色ラベル")}</option>
              {KB_COLORS.map((c) => <option key={c.id} value={c.id}>{t(c.label)}</option>)}
            </select>
            {/* 期限・色ラベルとは別に「詳細メモが書かれている」カードだけへ絞り込む（メモ付きカードの棚卸し用。検索・期限・色ラベルとも重ねられる） */}
            <button className={detailOnly ? BTN : BTN2} onClick={() => { setDetailOnly((v) => !v); setNoDetailOnly(false); }} aria-pressed={detailOnly}>
              {t("詳細メモ")}（{withDetail}）
            </button>
            {/* 詳細あり絞り込みとは逆に「詳細メモが書かれていない」カードだけへ絞り込む（メモの書き漏れ棚卸し用。詳細ありとは排他で、ONにすると詳細あり側は外れる。検索・期限・色ラベルとも重ねられる） */}
            <button className={noDetailOnly ? BTN : BTN2} onClick={() => { setNoDetailOnly((v) => !v); setDetailOnly(false); }} aria-pressed={noDetailOnly}>
              {t("詳細メモ")}{t("なし")}（{totalCards - withDetail}）
            </button>
            {/* 検索・期限切れ・色ラベルの絞り込みをまとめて解除する（個別に戻す手間をなくす実操作） */}
            {(cardQuery || overdueOnly || todayOnly || tomorrowOnly || noDueOnly || weekOnly || colorFilter || detailOnly || noDetailOnly) && (
              <button className={BTN2} onClick={() => { setCardQuery(""); setOverdueOnly(false); setTodayOnly(false); setTomorrowOnly(false); setNoDueOnly(false); setWeekOnly(false); setColorFilter(""); setDetailOnly(false); setNoDetailOnly(false); }}><LucideGlyph name="x" size={13} /></button>
            )}
            {/* 表示中カードが0件の列そのものを隠す表示トグル（カード単位の絞り込みとは対象が違い、列単位の表示切替。絞り込み一括解除とは独立に効き、列・カードのデータには触らない） */}
            <button className={hideEmptyCols ? BTN : BTN2} onClick={() => setHideEmptyCols((v) => !v)} aria-pressed={hideEmptyCols} title={`0：${t("列")}`}>
              0{t("列")}：{t("隠す")}
            </button>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {board.columns.map((col, colIx) => {
              // 表示中0件の列を隠すトグルがONのときは、その列は描画しない（列の並び替え・端への移動で使う colIx は元の列順のまま保持する）
              if (hideEmptyCols && col.cards.filter(cardVisible).length === 0) return null;
              return (
              <div
                key={col.id}
                className="flex w-64 shrink-0 flex-col gap-2 rounded-2xl bg-slate-800/60 p-2 ring-1 ring-slate-700"
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => dropOnColumn(col.id)}
              >
                <div className="flex items-center gap-1 px-1">
                  {renameCol && renameCol.id === col.id ? (
                    <>
                      <input className={`${IN} h-8 min-w-0 flex-1`} value={renameCol.name} onChange={(e) => setRenameCol({ id: col.id, name: e.target.value })} />
                      <button className={BTN2} onClick={() => { patchBoard((b) => ({ ...b, columns: b.columns.map((c) => (c.id === col.id ? { ...c, name: renameCol.name.trim() || c.name } : c)) })); setRenameCol(null); }}>{t("保存")}</button>
                    </>
                  ) : (
                    <>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{col.name}</span>
                      {/* 絞り込み中は列ごとの件数を「表示中／全体」で出す（ボード全体の一致件数だけでは、どの列に何枚残っているか分からないため。絞り込みが無ければ従来どおり全体件数のみ） */}
                      <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-xs">{matchedCards !== null ? `${col.cards.filter(cardVisible).length}/${col.cards.length}` : col.cards.length}</span>
                      <button className="text-xs text-slate-400 disabled:opacity-30" disabled={colIx === 0} onClick={() => reorderColumn(col.id, -1)} aria-label={`${col.name}←`} title={`${col.name}←`}><LucideGlyph name="chevron-left" size={14} /></button>
                      <button className="text-xs text-slate-400 disabled:opacity-30" disabled={colIx === board.columns.length - 1} onClick={() => reorderColumn(col.id, 1)} aria-label={`${col.name}→`} title={`${col.name}→`}><LucideGlyph name="chevron-right" size={14} /></button>
                      {/* 列を1つずつではなく一番左／一番右まで一気に移動する（列が多いボードでの並べ替え用実操作。列内のカード順はそのまま） */}
                      <button className="text-xs text-slate-400 disabled:opacity-30" disabled={colIx === 0} onClick={() => moveColumnToEdge(col.id, "first")} aria-label={`${col.name}を一番左へ移動`} title={`${col.name}：⤒`}>⤒</button>
                      <button className="text-xs text-slate-400 disabled:opacity-30" disabled={colIx === board.columns.length - 1} onClick={() => moveColumnToEdge(col.id, "last")} aria-label={`${col.name}を一番右へ移動`} title={`${col.name}：⤓`}>⤓</button>
                      {/* 列のカードをすべて隣の列へまとめて移動する（列自体の並べ替え・1枚ずつの移動とは対象が違う一括実操作） */}
                      <button className="text-xs text-slate-400 disabled:opacity-30" disabled={colIx === 0 || col.cards.length === 0} onClick={() => moveAllCards(col.id, -1)} aria-label={`${col.name}のカードをすべて左の列へ移動`} title={`${col.name}：⇇`}><LucideGlyph name="chevron-left" size={13} /></button>
                      <button className="text-xs text-slate-400 disabled:opacity-30" disabled={colIx === board.columns.length - 1 || col.cards.length === 0} onClick={() => moveAllCards(col.id, 1)} aria-label={`${col.name}のカードをすべて右の列へ移動`} title={`${col.name}：⇉`}><LucideGlyph name="chevron-right" size={13} /></button>
                      <button className="text-xs text-slate-400" disabled={col.cards.length < 2} onClick={() => sortColumnByDue(col.id)} aria-label={`${col.name}を期限順に並べ替え`} title={`${col.name}：${t("期限")}↓`}><LucideGlyph name="calendar-days" size={12} /><LucideGlyph name="chevron-down" size={11} /></button>
                      <button className="text-xs text-slate-400" disabled={col.cards.length < 2} onClick={() => sortColumnByDueDesc(col.id)} aria-label={`${col.name}を期限の遅い順に並べ替え`} title={`${col.name}：${t("期限")}↑`}><LucideGlyph name="calendar-days" size={12} /><LucideGlyph name="chevron-up" size={11} /></button>
                      <button className="text-xs text-slate-400" disabled={col.cards.length < 2} onClick={() => sortColumnByTitle(col.id)} aria-label={`${col.name}をタイトル順に並べ替え`} title={`${col.name}：${t("名前順")}↓`}><LucideGlyph name="letter-text" size={12} /><LucideGlyph name="chevron-down" size={11} /></button>
                      {/* 列内のカードを色ラベルの定義順に並べ替える（タイトル順・期限順・逆順・シャッフルとは軸が違う並べ替えの実操作） */}
                      <button className="text-xs text-slate-400" disabled={col.cards.length < 2} onClick={() => sortColumnByColor(col.id)} aria-label={`${col.name}を色ラベル順に並べ替え`} title={`${col.name}：${t("色ラベル")}↓`}><LucideGlyph name="palette" size={12} /><LucideGlyph name="chevron-down" size={11} /></button>
                      <button className="text-xs text-slate-400" disabled={col.cards.length < 2} onClick={() => reverseColumnCards(col.id)} aria-label={`${col.name}のカードを逆順にする`} title={`${col.name}：⇅`}><LucideGlyph name="arrow-up-down" size={13} /></button>
                      {/* 列内のカードをランダムな順番に並べ替える（タイトル順・期限順・逆順とは違う無作為な並べ替えの実操作） */}
                      <button className="text-xs text-slate-400" disabled={col.cards.length < 2} onClick={() => shuffleColumnCards(col.id)} aria-label={`${col.name}のカードをシャッフル`} title={`${col.name}：🎲`}><LucideGlyph name="dices" size={15} /></button>
                      <button className="text-xs text-slate-400" onClick={() => duplicateColumn(col)} aria-label={`${col.name}を複製`} title={`${col.name}を複製`}><LucideGlyph name="copy" size={13} /></button>
                      {/* 列のカードをすべてアーカイブへまとめて移す（列のカード全削除とは違い、アーカイブ欄から元の列へ復元できる一括実操作） */}
                      <button className="text-xs text-slate-400 disabled:opacity-30" disabled={col.cards.length === 0} onClick={() => archiveColumnCards(col.id)} aria-label={`${col.name}のカードをすべてアーカイブ`} title={`${col.name}：📥`}>📥</button>
                      <button
                        className="text-xs text-rose-400 disabled:opacity-30"
                        disabled={col.cards.length === 0}
                        onClick={() => { if (window.confirm(t("この列のカードをすべて削除しますか？"))) clearColumnCards(col.id); }}
                        aria-label={`${col.name}のカードをすべて削除`}
                        title={`${col.name}：${t("消す")}`}
                      ><LucideGlyph name="trash-2" size={14} /></button>
                      <button className="text-xs text-slate-400" onClick={() => setRenameCol({ id: col.id, name: col.name })}>{t("名前変更")}</button>
                      <button
                        className="text-rose-400"
                        aria-label={`${col.name}を削除`}
                        onClick={() => { if (window.confirm(t("この列とカードを削除しますか？"))) patchBoard((b) => ({ ...b, columns: b.columns.filter((c) => c.id !== col.id) })); }}
                      ><LucideGlyph name="x" size={13} /></button>
                    </>
                  )}
                </div>
                {col.cards.filter(cardVisible).map((card) => (
                  <div
                    key={card.id}
                    draggable
                    onDragStart={() => setDragCard({ colId: col.id, cardId: card.id })}
                    onDragEnd={() => setDragCard(null)}
                    className={`rounded-xl bg-slate-900/70 p-2 ring-1 ${kbColorCls(card.color)}`}
                  >
                    <div className="flex items-start gap-1">
                      <span className="min-w-0 flex-1 text-sm font-medium">{card.title}</span>
                      <button className="text-xs text-slate-400" onClick={() => setEditCard({ colId: col.id, card: { ...card } })}>{t("編集")}</button>
                      <button className="text-rose-400" aria-label={`${card.title}を削除`} onClick={() => patchBoard((b) => ({ ...b, columns: b.columns.map((c) => (c.id === col.id ? { ...c, cards: c.cards.filter((x) => x.id !== card.id) } : c)) }))}><LucideGlyph name="x" size={13} /></button>
                    </div>
                    {card.detail && <p className="mt-1 whitespace-pre-wrap text-xs text-slate-400">{card.detail}</p>}
                    {card.due && <div className={`mt-1 text-xs ${card.due < todayStr() ? "font-semibold text-rose-300" : "text-slate-400"}`}><LucideGlyph name="calendar-days" size={13} /> {card.due}{card.due < todayStr() ? `（${t("期限切れ")}）` : ""}{(() => { const diff = dueDiffDays(card.due); if (diff === null || diff === 0) return ""; return diff > 0 ? `（あと${diff}${t("日")}）` : `（${-diff}${t("日過ぎ")}）`; })()}</div>}
                    {/* 編集画面を開かずにカード本体から色ラベルをその場で付け替える（色絞り込みの対象にも即反映される実操作。編集画面内の色選択とは入口が違う） */}
                    <select
                      className={`${IN} mt-1.5 h-7 w-28 py-0 text-xs`}
                      value={card.color}
                      onChange={(e) => patchBoard((b) => ({ ...b, columns: b.columns.map((c) => (c.id === col.id ? { ...c, cards: c.cards.map((cd) => (cd.id === card.id ? { ...cd, color: e.target.value } : cd)) } : c)) }))}
                      aria-label={`${card.title}の${t("色ラベル")}`}
                    >
                      {KB_COLORS.map((c) => <option key={c.id} value={c.id}>{t(c.label)}</option>)}
                    </select>
                    {/* 編集画面を開かずにカードを任意の列へ直接移動する（隣列への←→移動・ドラッグとは別に、離れた列へ1操作で移せる実操作。選ぶたびに即反映され、セレクト自体はプレースホルダー表示に戻る） */}
                    {board.columns.length > 1 && (
                      <select
                        className={`${IN} mt-1.5 ml-1 h-7 w-28 py-0 text-xs`}
                        value=""
                        onChange={(e) => { const v = parseInt(e.target.value, 10); if (v) moveCardToColumn(col.id, card.id, v); }}
                        aria-label={`${card.title}：${t("列")}`}
                      >
                        <option value="">{t("列")}</option>
                        {board.columns.filter((c) => c.id !== col.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    )}
                    {/* 編集画面を開かずにカードを別のボードの先頭列へ直接移動する（同一ボード内の列移動とは対象が違う、ボードをまたぐ実操作。選ぶたびに即反映され、セレクト自体はプレースホルダー表示に戻る） */}
                    {boards.length > 1 && (
                      <select
                        className={`${IN} mt-1.5 ml-1 h-7 w-28 py-0 text-xs`}
                        value=""
                        onChange={(e) => { const v = parseInt(e.target.value, 10); if (v) moveCardToBoard(col.id, card.id, v); }}
                        aria-label={`${card.title}：${t("ボード")}`}
                      >
                        <option value="">{t("ボード")}</option>
                        {boards.filter((b) => board && b.id !== board.id).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                      </select>
                    )}
                    <div className="mt-1.5 flex gap-1">
                      <button className={BTN2} disabled={colIx === 0} onClick={() => moveCard(col.id, card.id, -1)}><LucideGlyph name="chevron-left" size={14} /></button>
                      <button className={BTN2} disabled={colIx === board.columns.length - 1} onClick={() => moveCard(col.id, card.id, 1)}><LucideGlyph name="chevron-right" size={14} /></button>
                      <button className={BTN2} disabled={col.cards.findIndex((x) => x.id === card.id) <= 0} onClick={() => reorderCard(col.id, card.id, -1)} aria-label={`${card.title}↑`}><LucideGlyph name="chevron-up" size={14} /></button>
                      <button className={BTN2} disabled={col.cards.findIndex((x) => x.id === card.id) >= col.cards.length - 1} onClick={() => reorderCard(col.id, card.id, 1)} aria-label={`${card.title}↓`}><LucideGlyph name="chevron-down" size={14} /></button>
                      {/* 1つずつではなく列の一番上／一番下まで一気に移動する（長い列での並べ替え用実操作） */}
                      <button className={BTN2} disabled={col.cards.findIndex((x) => x.id === card.id) <= 0} onClick={() => moveCardToEdge(col.id, card.id, "top")} aria-label={`${card.title}を一番上へ`} title={`${card.title}：⤒`}>⤒</button>
                      <button className={BTN2} disabled={col.cards.findIndex((x) => x.id === card.id) >= col.cards.length - 1} onClick={() => moveCardToEdge(col.id, card.id, "bottom")} aria-label={`${card.title}を一番下へ`} title={`${card.title}：⤓`}>⤓</button>
                      <button className={BTN2} onClick={() => duplicateCard(col.id, card)} aria-label={`${card.title}を複製`} title={`${card.title}を複製`}><LucideGlyph name="copy" size={13} /></button>
                      {/* 編集画面を開かずに期限を今日へ付け替える（既に今日なら無効。期限なし・期限切れのカードにもその場で効く） */}
                      <button className="rounded-lg bg-slate-800 px-1.5 py-1 text-[11px] text-slate-300 ring-1 ring-slate-600 disabled:opacity-30" disabled={card.due === todayStr()} onClick={() => setCardDueToday(col.id, card.id)} aria-label={`${card.title}の期限を今日にする`} title={`${t("期限")}→${t("今日")}`}><LucideGlyph name="calendar-days" size={13} />{t("今日")}</button>
                      {/* 編集画面を開かずに期限を明日へ付け替える（既に明日なら無効。期限なし・期限切れのカードにもその場で効く） */}
                      <button className="rounded-lg bg-slate-800 px-1.5 py-1 text-[11px] text-slate-300 ring-1 ring-slate-600 disabled:opacity-30" disabled={card.due === tomorrowStr()} onClick={() => setCardDueTomorrow(col.id, card.id)} aria-label={`${card.title}の期限を明日にする`} title={`${t("期限")}→${t("明日")}`}><LucideGlyph name="calendar-days" size={13} />{t("明日")}</button>
                      {/* 編集画面を開かずに期限を来週（7日後）へ付け替える（既に来週の日付なら無効。今日／明日クイックとは日付が違う実操作） */}
                      <button className="rounded-lg bg-slate-800 px-1.5 py-1 text-[11px] text-slate-300 ring-1 ring-slate-600 disabled:opacity-30" disabled={card.due === nextWeekStr()} onClick={() => setCardDueNextWeek(col.id, card.id)} aria-label={`${card.title}の期限を来週にする`} title={`${t("期限")}→${t("来週")}`}><LucideGlyph name="calendar-days" size={13} />{t("来週")}</button>
                      {/* 編集画面を開かずに期限を元の日付から1日だけ前後へずらす（今日／明日／来週への絶対付け替えとは違い、予定の間隔を保ったまま動かせる実操作。期限があるカードだけに出す） */}
                      {card.due && <button className="rounded-lg bg-slate-800 px-1.5 py-1 text-[11px] text-slate-300 ring-1 ring-slate-600" onClick={() => shiftCardDue(col.id, card.id, -1)} aria-label={`${card.title}の期限を1日前にずらす`} title={`${t("期限")} -1${t("日")}`}><LucideGlyph name="calendar-days" size={12} />-1{t("日")}</button>}
                      {card.due && <button className="rounded-lg bg-slate-800 px-1.5 py-1 text-[11px] text-slate-300 ring-1 ring-slate-600" onClick={() => shiftCardDue(col.id, card.id, 1)} aria-label={`${card.title}の期限を1日後ろにずらす`} title={`${t("期限")} +1${t("日")}`}><LucideGlyph name="calendar-days" size={12} />+1{t("日")}</button>}
                      {/* 編集画面を開かずに期限そのものを消す（今日／明日への付け替えとは別の実操作。期限があるカードだけに出す） */}
                      {card.due && <button className="rounded-lg bg-slate-800 px-1.5 py-1 text-[11px] text-rose-300 ring-1 ring-slate-600" onClick={() => clearCardDue(col.id, card.id)} aria-label={`${card.title}の期限を消す`} title={`${t("期限")}：${t("消す")}`}><LucideGlyph name="calendar-days" size={12} /><LucideGlyph name="x" size={11} /></button>}
                    </div>
                    {/* カード1枚だけ（タイトル・期限・詳細）をそのままコピーする実操作。列単位のリストコピー・ボード全体コピーとは対象が違う、1枚だけを共有・メモへ持ち出す用 */}
                    <div className="mt-1.5 flex justify-end gap-1">
                      {/* カードを削除せずアーカイブへ移す（列からは消えるが下のアーカイブ欄から元の列へ復元できる実操作。✕の完全削除とは違う） */}
                      <button className={BTN2} onClick={() => archiveCard(col.id, card)} aria-label={`${card.title}をアーカイブ`} title={`${card.title}：📥`}>📥</button>
                      <CopyBtn text={`${card.title}${card.due ? `（${card.due}）` : ""}${card.detail ? `\n${card.detail}` : ""}`} label={t("リストをコピー")} />
                    </div>
                  </div>
                ))}
                {/* 列のカード一覧（タイトル＋期限）をそのまま共有・メモ用にコピーできる実操作。ボード全体のJSON書き出しとは対象が違う */}
                {col.cards.length > 0 && (
                  <div className="flex items-center justify-end gap-1">
                    {/* 列内の全カードへ色ラベルをまとめて付け替える一括設定（1枚ずつの付け替えとは別の実操作。選ぶたびに即反映され、セレクト自体はプレースホルダー表示に戻る） */}
                    <select
                      className={`${IN} h-7 w-28 py-0 text-xs`}
                      value=""
                      onChange={(e) => setColumnColor(col.id, e.target.value)}
                      aria-label={`${col.name}のカードすべての${t("色ラベル")}`}
                    >
                      <option value="">{t("色ラベル")}</option>
                      {KB_COLORS.map((c) => <option key={c.id} value={c.id}>{t(c.label)}</option>)}
                    </select>
                    {/* 列内の期限ありカードの期限をまとめて1日だけ前後へずらす一括操作（カード1枚ずつの±1日ずらしとは対象範囲が違い、列の予定をまとめて動かす用。期限が無いカードだけの列では無効） */}
                    <button className={BTN2} disabled={!col.cards.some((cd) => cd.due)} onClick={() => shiftColumnDue(col.id, -1)} aria-label={`${col.name}の期限をすべて1日前にずらす`} title={`${col.name}：${t("期限")} -1${t("日")}`}>📅-1{t("日")}</button>
                    <button className={BTN2} disabled={!col.cards.some((cd) => cd.due)} onClick={() => shiftColumnDue(col.id, 1)} aria-label={`${col.name}の期限をすべて1日後ろにずらす`} title={`${col.name}：${t("期限")} +1${t("日")}`}>📅+1{t("日")}</button>
                    <CopyBtn text={`${col.name}\n${col.cards.map((cd) => `- ${cd.title}${cd.due ? `（${cd.due}）` : ""}`).join("\n")}`} label={t("リストをコピー")} />
                  </div>
                )}
                <div className="flex gap-1">
                  <input
                    className={`${IN} h-9 min-w-0 flex-1`}
                    value={cardDrafts[col.id] ?? ""}
                    onChange={(e) => setCardDrafts((d) => ({ ...d, [col.id]: e.target.value }))}
                    placeholder={t("カードを追加")}
                    onKeyDown={(e) => e.key === "Enter" && addCard(col.id)}
                  />
                  <button className={BTN} onClick={() => addCard(col.id)}>{t("追加")}</button>
                </div>
              </div>
              );
            })}
            <div className="flex w-56 shrink-0 flex-col gap-2 rounded-2xl bg-slate-800/40 p-2 ring-1 ring-dashed ring-slate-600">
              <div className={SECT}>{t("列を追加")}</div>
              <input className={`${IN} h-9`} value={newColName} onChange={(e) => setNewColName(e.target.value)} placeholder={t("列の名前")} onKeyDown={(e) => e.key === "Enter" && addColumn()} />
              <button className={BTN2} onClick={addColumn}>{t("列を追加")}</button>
            </div>
          </div>

          {editCard && (
            <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-violet-500/50">
              <div className={SECT}>{t("カードを編集")}</div>
              <div className="mt-2 flex flex-col gap-2">
                <input className={IN} value={editCard.card.title} onChange={(e) => setEditCard({ ...editCard, card: { ...editCard.card, title: e.target.value } })} placeholder={t("カードのタイトル")} />
                <textarea className={`${IN} h-20 w-full`} value={editCard.card.detail} onChange={(e) => setEditCard({ ...editCard, card: { ...editCard.card, detail: e.target.value } })} placeholder={t("詳細メモ")} />
                <div className="flex flex-wrap gap-2">
                  <label className={LBL}>{t("期限")}
                    <input className={`${IN} w-44`} type="date" value={editCard.card.due} onChange={(e) => setEditCard({ ...editCard, card: { ...editCard.card, due: e.target.value } })} />
                    {/* 日付ピッカーを開かずに期限を今日／明日へ設定したり消したりできるクイック操作（保存ボタンで確定する） */}
                    <span className="flex gap-1">
                      <button type="button" className={BTN2} onClick={() => setEditCard({ ...editCard, card: { ...editCard.card, due: todayStr() } })}>{t("今日")}</button>
                      <button type="button" className={BTN2} onClick={() => { const d = new Date(); d.setDate(d.getDate() + 1); setEditCard({ ...editCard, card: { ...editCard.card, due: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` } }); }}>{t("明日")}</button>
                      {/* 今日／明日だけでは足りない先の期限を、ピッカーを開かず今日から7日後に設定できるクイック操作（保存ボタンで確定する） */}
                      <button type="button" className={BTN2} onClick={() => { const d = new Date(); d.setDate(d.getDate() + 7); setEditCard({ ...editCard, card: { ...editCard.card, due: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` } }); }}>{t("来週")}</button>
                      {editCard.card.due && <button type="button" className={BTN2} onClick={() => setEditCard({ ...editCard, card: { ...editCard.card, due: "" } })}>{t("消す")}</button>}
                    </span>
                  </label>
                  <label className={LBL}>{t("色ラベル")}
                    <select className={`${IN} w-32`} value={editCard.card.color} onChange={(e) => setEditCard({ ...editCard, card: { ...editCard.card, color: e.target.value } })}>
                      {KB_COLORS.map((c) => <option key={c.id} value={c.id}>{t(c.label)}</option>)}
                    </select>
                  </label>
                </div>
                <div className="flex gap-2">
                  <button className={BTN} onClick={saveCardEdit}>{t("保存")}</button>
                  <button className={BTN2} onClick={() => setEditCard(null)}>{t("キャンセル")}</button>
                </div>
              </div>
            </div>
          )}

          {/* アーカイブ済みカードの一覧（カードの📥で列から外したカードが元の列名つきで並び、元の列へ復元／完全削除できる実操作。削除したカードは戻らないが、アーカイブしたカードはここから戻せる） */}
          {board.archived && board.archived.length > 0 && (
            <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
              <div className="flex flex-wrap items-center gap-2">
                <div className={`${SECT} flex-1`}>📥 {t("アーカイブ")}（{board.archived.length}）</div>
                {/* アーカイブ済みカードの一覧（タイトル・元の列名・期限）をそのままコピーする実操作。列内カードのコピー・ボード全体コピーとは対象が違い、アーカイブの中身の棚卸し・共有用 */}
                <CopyBtn text={archivedText} label={t("リストをコピー")} />
                {/* アーカイブ検索で絞り込んだ分だけをコピーする実操作。全件コピーとは対象が違い、検索中だけ出す */}
                {archiveQ && filteredArchived.length > 0 && <CopyBtn text={filteredArchivedText} label={`${t("表示中")}（${filteredArchived.length}）：${t("リストをコピー")}`} />}
                {/* アーカイブ検索で絞り込んだ分だけをまとめて元の列へ復元する実操作。全件復元とは対象が違い、検索中だけ出す */}
                {archiveQ && filteredArchived.length > 0 && <button className={BTN2} onClick={restoreFilteredArchived} disabled={board.columns.length === 0} title={`↩：${filteredArchived.length}`}><LucideGlyph name="undo-2" size={13} /> {t("表示中")}（{filteredArchived.length}）：{t("元に戻す")}</button>}
                {/* アーカイブ検索で絞り込んだ分だけをまとめて完全に削除する実操作。全件削除・絞り込み分の復元／コピーとは対象が違い、検索中だけ出す。確認のうえボードからも消す */}
                {archiveQ && filteredArchived.length > 0 && <button className={BTN2} onClick={() => { if (window.confirm(t("アーカイブしたカードをすべて削除しますか？"))) deleteFilteredArchived(); }} title={`${t("消す")}：${filteredArchived.length}`}>{t("表示中")}（{filteredArchived.length}）：{t("消す")}</button>}
                {/* アーカイブをまとめて片付ける一括操作（1件ずつの復元／削除とは別。復元は各カードの元の列へ戻し、削除は確認のうえボードからも消す。2件以上あるときだけ出す） */}
                {board.archived.length > 1 && (
                  <>
                    <button className={BTN2} onClick={restoreAllArchived} disabled={board.columns.length === 0} title={`↩：${board.archived.length}`}><LucideGlyph name="undo-2" size={13} /> {t("元に戻す")}（{board.archived.length}）</button>
                    <button className={BTN2} onClick={() => { if (window.confirm(t("アーカイブしたカードをすべて削除しますか？"))) deleteAllArchived(); }} title={`${t("消す")}：${board.archived.length}`}>{t("消す")}（{board.archived.length}）</button>
                  </>
                )}
              </div>
              {/* アーカイブ内だけをタイトル・元の列名で検索する絞り込み（ボード上のカード検索とは対象が違う。復元・削除は表示中の行に対してそのまま効く） */}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  className={`${IN} h-9 min-w-32 flex-1`}
                  value={archiveQuery}
                  onChange={(e) => setArchiveQuery(e.target.value)}
                  placeholder={t("カードを検索")}
                  aria-label={`📥 ${t("アーカイブ")}：${t("カードを検索")}`}
                />
                {archiveQ && <span className="text-xs text-slate-400">{filteredArchived.length} / {board.archived.length}</span>}
                {archiveQuery && <button className={BTN2} onClick={() => setArchiveQuery("")} aria-label={t("カードを検索")}><LucideGlyph name="x" size={13} /></button>}
              </div>
              <div className="mt-2 flex flex-col gap-1">
                {filteredArchived.map((a) => (
                  <div key={a.card.id} className="flex items-center gap-2 rounded-xl bg-slate-900/60 px-2 py-1 ring-1 ring-slate-700">
                    <span className="min-w-0 flex-1 truncate text-xs text-slate-300" title={a.card.title}>{a.card.title}</span>
                    <span className="shrink-0 text-[11px] text-slate-500">{a.colName}{a.card.due ? `・${a.card.due}` : ""}</span>
                    {/* アーカイブ済みカード1件だけ（タイトル・元の列名・期限・詳細）をそのままコピーする実操作。アーカイブ全件コピー・絞り込み分コピーとは対象が違い、1件だけを共有・メモへ持ち出す用 */}
                    <span className="shrink-0"><CopyBtn text={`${a.card.title}（${a.colName}${a.card.due ? `・${a.card.due}` : ""}）${a.card.detail ? `\n${a.card.detail}` : ""}`} label={t("リストをコピー")} /></span>
                    <button className={BTN2} onClick={() => restoreArchivedCard(a.card.id)} disabled={board.columns.length === 0} aria-label={`${a.card.title}：${t("元に戻す")}`} title={t("元に戻す")}><LucideGlyph name="undo-2" size={13} /> {t("元に戻す")}</button>
                    <button className="shrink-0 text-rose-400" onClick={() => deleteArchivedCard(a.card.id)} aria-label={`${a.card.title}を削除`} title={t("消す")}><LucideGlyph name="x" size={13} /></button>
                  </div>
                ))}
                {archiveQ && filteredArchived.length === 0 && <p className="text-xs text-slate-400">0 / {board.archived.length}</p>}
              </div>
            </div>
          )}

          <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
            <div className={SECT}>{t("ボードの書き出し・取り込み")}</div>
            <div className="mt-2 flex flex-wrap gap-2">
              <CopyBtn text={JSON.stringify(board, null, 2)} label={t("JSONをコピー")} />
              {/* ボード全体を列ごとのプレーンテキスト（列名＋カードのタイトル・期限）でコピーする実操作。列単位のリストコピー・JSON書き出しとは対象と形式が違う、共有・メモ用 */}
              <CopyBtn text={board.columns.map((c) => `${c.name}\n${c.cards.map((cd) => `- ${cd.title}${cd.due ? `（${cd.due}）` : ""}`).join("\n")}`).join("\n\n")} label={t("リストをコピー")} />
              {/* 期限切れカードだけ（列名・期限つき）を抜き出してコピーする実操作。ボード全体のリストコピー・JSON書き出しとは対象が違う */}
              {overdue > 0 && <CopyBtn text={overdueText} label={`${t("期限切れ")}：${t("リストをコピー")}`} />}
              {/* 今日が期限のカードだけ（列名・期限つき）を抜き出してコピーする実操作。期限切れだけコピー・ボード全体のリストコピーとは対象が違う */}
              {dueToday > 0 && <CopyBtn text={dueTodayText} label={`${t("今日")}：${t("リストをコピー")}`} />}
              {/* 明日が期限のカードだけ（列名・期限つき）を抜き出してコピーする実操作。今日だけコピー・期限切れだけコピーとは対象日が違う */}
              {dueTomorrow > 0 && <CopyBtn text={dueTomorrowText} label={`${t("明日")}：${t("リストをコピー")}`} />}
              {/* 今日から来週までに期限が来るカードだけ（列名・期限つき）を抜き出してコピーする実操作。今日だけ・明日だけコピーとは範囲が違う */}
              {dueThisWeek > 0 && <CopyBtn text={dueWeekText} label={`${t("来週")}：${t("リストをコピー")}`} />}
              {/* 期限が未設定のカードだけ（列名つき）を抜き出してコピーする実操作。期限切れ・今日・明日・来週分コピーとは対象が違う */}
              {noDue > 0 && <CopyBtn text={noDueText} label={`${t("期限")}${t("なし")}：${t("リストをコピー")}`} />}
              {/* 絞り込みで今表示されているカードだけ（列名・期限つき）を抜き出してコピーする実操作。期限別コピー・ボード全体コピーとは対象が違い、絞り込み中だけ出す */}
              {matchedCards !== null && matchedCards > 0 && <CopyBtn text={visibleCardsText} label={`${t("表示中")}（${matchedCards}）：${t("リストをコピー")}`} />}
            </div>
            <textarea className={`${IN} mt-2 h-24 w-full font-mono`} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={t("ボードのJSONを貼り付け")} />
            <div className="mt-2 flex items-center gap-2">
              <button className={BTN} onClick={doImport} disabled={!importText.trim()}>{t("取り込む")}</button>
              {importMsg && <span className="text-xs text-emerald-300">{importMsg}</span>}
            </div>
          </div>
        </>
      ) : (
        <p className="text-sm text-slate-400">{t("まだボードがありません。ボードを作成してください。")}</p>
      )}
    </div>
  );
}

/* ---------------- 週間献立プランナー ---------------- */
export interface MealSlot { dish: string; ingredients: string }
export type MealPlan = Record<string, MealSlot>;
const MEAL_DAYS = ["月", "火", "水", "木", "金", "土", "日"];
const MEAL_TIMES = ["朝", "昼", "夜"];
const slotKey = (d: number, m: number) => `${d}-${m}`;
const MEAL_TEMPLATES: Record<string, { label: string; slots: Record<string, MealSlot> }> = {
  washoku: {
    label: "和食中心",
    slots: {
      "0-0": { dish: "ごはん・味噌汁・焼き魚", ingredients: "米、味噌、豆腐、鮭" },
      "0-1": { dish: "親子丼", ingredients: "米、鶏肉、卵、玉ねぎ" },
      "0-2": { dish: "肉じゃが", ingredients: "じゃがいも、牛肉、玉ねぎ、にんじん" },
      "1-0": { dish: "おにぎり・味噌汁", ingredients: "米、海苔、味噌、わかめ" },
      "1-1": { dish: "焼きそば", ingredients: "焼きそば麺、豚肉、キャベツ、にんじん" },
      "1-2": { dish: "鶏の照り焼き", ingredients: "鶏肉、しょうゆ、みりん、ほうれん草" },
      "2-0": { dish: "トースト風・和風卵焼き", ingredients: "卵、だし、米" },
      "2-1": { dish: "そば", ingredients: "そば、天かす、ねぎ" },
      "2-2": { dish: "カレーライス", ingredients: "米、豚肉、じゃがいも、玉ねぎ、にんじん、カレールー" },
      "3-0": { dish: "ごはん・納豆・味噌汁", ingredients: "米、納豆、味噌、豆腐" },
      "3-1": { dish: "チャーハン", ingredients: "米、卵、ねぎ、ハム" },
      "3-2": { dish: "豚の生姜焼き", ingredients: "豚肉、生姜、キャベツ" },
      "4-0": { dish: "お茶漬け", ingredients: "米、お茶漬けの素、鮭" },
      "4-1": { dish: "うどん", ingredients: "うどん、油揚げ、ねぎ" },
      "4-2": { dish: "焼き魚・煮物", ingredients: "さば、大根、にんじん、ごぼう" },
      "5-0": { dish: "雑炊", ingredients: "米、卵、ねぎ" },
      "5-1": { dish: "ラーメン", ingredients: "ラーメン麺、卵、もやし、チャーシュー" },
      "5-2": { dish: "すき焼き風煮", ingredients: "牛肉、豆腐、ねぎ、白菜" },
      "6-0": { dish: "パンケーキ風・目玉焼き", ingredients: "卵、牛乳、小麦粉" },
      "6-1": { dish: "パスタ（和風）", ingredients: "パスタ、しめじ、ベーコン、大葉" },
      "6-2": { dish: "鍋", ingredients: "豚肉、白菜、豆腐、しいたけ、ねぎ" },
    },
  },
  yoshoku: {
    label: "洋食中心",
    slots: {
      "0-0": { dish: "トースト・スクランブルエッグ", ingredients: "食パン、卵、牛乳、ベーコン" },
      "0-1": { dish: "サンドイッチ", ingredients: "食パン、ハム、チーズ、レタス" },
      "0-2": { dish: "ハンバーグ", ingredients: "合いびき肉、玉ねぎ、パン粉、卵" },
      "1-0": { dish: "シリアル・ヨーグルト", ingredients: "シリアル、ヨーグルト、牛乳、バナナ" },
      "1-1": { dish: "ナポリタン", ingredients: "パスタ、ウインナー、玉ねぎ、ピーマン、ケチャップ" },
      "1-2": { dish: "チキンソテー", ingredients: "鶏肉、ブロッコリー、にんにく" },
      "2-0": { dish: "フレンチトースト", ingredients: "食パン、卵、牛乳、砂糖" },
      "2-1": { dish: "オムライス", ingredients: "米、卵、鶏肉、玉ねぎ、ケチャップ" },
      "2-2": { dish: "クリームシチュー", ingredients: "鶏肉、じゃがいも、玉ねぎ、にんじん、牛乳、シチュールー" },
      "3-0": { dish: "トースト・目玉焼き", ingredients: "食パン、卵、ウインナー" },
      "3-1": { dish: "カルボナーラ", ingredients: "パスタ、ベーコン、卵、粉チーズ" },
      "3-2": { dish: "ポークソテー", ingredients: "豚ロース、キャベツ、りんご" },
      "4-0": { dish: "ホットケーキ", ingredients: "ホットケーキミックス、卵、牛乳、はちみつ" },
      "4-1": { dish: "ドリア", ingredients: "米、鶏肉、玉ねぎ、チーズ、牛乳" },
      "4-2": { dish: "魚のムニエル", ingredients: "白身魚、小麦粉、バター、レモン" },
      "5-0": { dish: "クロワッサン・サラダ", ingredients: "クロワッサン、レタス、トマト、卵" },
      "5-1": { dish: "ピザトースト", ingredients: "食パン、チーズ、ピーマン、ウインナー、ケチャップ" },
      "5-2": { dish: "ビーフカレー", ingredients: "米、牛肉、じゃがいも、玉ねぎ、にんじん、カレールー" },
      "6-0": { dish: "パン・スープ", ingredients: "ロールパン、コーンスープの素、牛乳" },
      "6-1": { dish: "ペペロンチーノ", ingredients: "パスタ、にんにく、唐辛子、ベーコン" },
      "6-2": { dish: "グラタン", ingredients: "マカロニ、鶏肉、玉ねぎ、牛乳、チーズ" },
    },
  },
};
export function MealplanApp() {
  const [plan, setPlan] = useLocal<MealPlan>("webos.mealplan.plan.v1", {});
  const [memo, setMemo] = useLocal<string>("webos.mealplan.memo.v1", "");
  const [checked, setChecked] = useLocal<string[]>("webos.mealplan.checked.v1", []);
  const [selected, setSelected] = useState<{ d: number; m: number } | null>(null);
  const [dishDraft, setDishDraft] = useState("");
  const [ingDraft, setIngDraft] = useState("");
  const [template, setTemplate] = useState("washoku");
  const [confirmClear, setConfirmClear] = useState(false);
  const [onlyUnchecked, setOnlyUnchecked] = useState(false);
  const [onlyChecked, setOnlyChecked] = useState(false);
  const [shopQuery, setShopQuery] = useState("");
  // 献立表側の料理名検索の入力値（買い物リストの材料名検索とは対象が違い、1週間分の献立から料理名で枠を探すためのもの。ヒットした枠はチップで並び、押すとその枠の編集を直接開ける）
  const [dishQuery, setDishQuery] = useState("");
  const [sortByName, setSortByName] = useState(false);
  const [uncheckedFirst, setUncheckedFirst] = useState(false);
  // 買い物リストの「チェック済みを上」並び替え（「未チェックを上」とは逆向きで、買えた分を先頭へ寄せて買い漏れ確認と逆の棚卸しができる。両方は同時ONにせず排他で切り替わり、コピーテキストも表示順に連動する）
  const [checkedFirst, setCheckedFirst] = useState(false);
  // 買い物リストの「よく使う材料だけ」絞り込み（使用回数2回以上の材料だけを表示する。未チェック／チェック済み・曜日・時間帯・材料名検索とは軸が違い、全部重ねられ、表示連動のコピー・表示分の一括チェックにも効く）
  const [onlyFrequent, setOnlyFrequent] = useState(false);
  // 買い物リストの「手動項目だけ」絞り込み（献立に紐づかない手動追加項目だけを表示する。未チェック／チェック済み・×2以上・曜日・時間帯・材料名検索とは軸が違い、全部重ねられ、表示連動のコピー・表示分の一括チェックにも効く）
  const [onlyManual, setOnlyManual] = useState(false);
  // 買い物リストの曜日絞り込み（-1＝全曜日。その曜日の献立で使う材料だけを表示し、表示連動のコピー・表示分の一括チェックにも効く）
  const [shopDay, setShopDay] = useState(-1);
  // 買い物リストの時間帯絞り込み（-1＝全時間帯。その時間帯（朝・昼・夜）の献立で使う材料だけを表示する。曜日絞り込みとは軸が違い、両方重ねられ、表示連動のコピー・表示分の一括チェックにも効く）
  const [shopTime, setShopTime] = useState(-1);
  // 献立に紐づかない手動の買い物項目（洗剤など献立外の買い物）。買い物リストの集計へそのまま混ぜて表示・チェック・コピー対象にし、端末に保存する
  const [extraItems, setExtraItems] = useLocal<string[]>("webos.mealplan.extra.v1", []);
  const [extraDraft, setExtraDraft] = useState("");
  // よく作る料理（料理名＋材料）のお気に入り。テンプレート（決まった1週間分）とは違い、自分の料理を1品単位で端末に保存し、編集中の枠へいつでも呼び出せる
  const [favorites, setFavorites] = useLocal<{ dish: string; ingredients: string }[]>("webos.mealplan.favorites.v1", []);
  // 調理済みにした枠（曜日-時間帯キー）の記録も端末に保存する：献立を入れただけか・実際に作ったかを区別できる完了状態（買い物チェック＝材料側の完了とは対象が違い、こちらは料理側の完了。枠を空にする・テンプレートで作り直すと対象枠の記録は外れる）
  const [cooked, setCooked] = useLocal<string[]>("webos.mealplan.cooked.v1", []);
  const cookedSet = useMemo(() => new Set(cooked), [cooked]);
  const toggleCooked = (key: string) => {
    setCooked((c) => (c.includes(key) ? c.filter((x) => x !== key) : [...c, key]));
  };

  const filled = MEAL_DAYS.reduce((s, _, d) => s + MEAL_TIMES.filter((_, m) => (plan[slotKey(d, m)]?.dish ?? "").trim()).length, 0);
  const shopping = useMemo(() => {
    const counts = new Map<string, number>();
    // 材料ごとに「どの料理で使うか」も集める（買い物中・調理中に用途がすぐ分かるように）
    const dishes = new Map<string, string[]>();
    // 材料ごとに「どの曜日で使うか」も集める（曜日別の買い物絞り込みに使う）
    const days = new Map<string, number[]>();
    // 材料ごとに「どの時間帯（朝・昼・夜）で使うか」も集める（時間帯別の買い物絞り込みに使う）
    const times = new Map<string, number[]>();
    for (const [key, slot] of Object.entries(plan)) {
      const dayIx = parseInt(key.split("-")[0], 10);
      const timeIx = parseInt(key.split("-")[1], 10);
      for (const raw of slot.ingredients.split(/[、,，\n]/)) {
        const name = raw.trim();
        if (!name) continue;
        counts.set(name, (counts.get(name) ?? 0) + 1);
        if (!Number.isNaN(dayIx)) {
          const dlist = days.get(name) ?? [];
          if (!dlist.includes(dayIx)) dlist.push(dayIx);
          days.set(name, dlist);
        }
        if (!Number.isNaN(timeIx)) {
          const tlist = times.get(name) ?? [];
          if (!tlist.includes(timeIx)) tlist.push(timeIx);
          times.set(name, tlist);
        }
        const dish = slot.dish.trim();
        if (dish) {
          const list = dishes.get(name) ?? [];
          if (!list.includes(dish)) list.push(dish);
          dishes.set(name, list);
        }
      }
    }
    const list = [...counts.entries()].map(([name, count]) => ({ name, count, dishes: dishes.get(name) ?? [], days: days.get(name) ?? [], times: times.get(name) ?? [], manual: false }));
    // 献立に無い手動項目も同じ買い物リストへ混ぜる（材料名が献立側と重なる場合は集計済みの方を優先し、二重には出さない。曜日・時間帯は持たないので曜日／時間帯の絞り込み中は表示から外れる。手動項目だけの絞り込みで判別できるよう manual フラグを付ける）
    for (const name of extraItems) {
      if (!counts.has(name)) list.push({ name, count: 1, dishes: [] as string[], days: [] as number[], times: [] as number[], manual: true });
    }
    return list.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ja"));
  }, [plan, extraItems]);
  // 材料ごとに「その材料を使う最初の献立枠（曜日・時間帯）」を引けるようにする。買い物リストの行から、その材料を使う料理の枠の編集を表を探さず直接開けるようにするために使う（曜日・時間帯データは絞り込み用に集計済みだが、枠そのものへ飛ぶ経路は無かった）
  const ingredientSlot = useMemo(() => {
    const map = new Map<string, { d: number; m: number }>();
    MEAL_DAYS.forEach((_, d) => MEAL_TIMES.forEach((_, m) => {
      const slot = plan[slotKey(d, m)];
      if (!slot) return;
      for (const raw of slot.ingredients.split(/[、,，\n]/)) {
        const name = raw.trim();
        if (name && !map.has(name)) map.set(name, { d, m });
      }
    }));
    return map;
  }, [plan]);
  const checkedSet = useMemo(() => new Set(checked), [checked]);
  const shopQ = shopQuery.trim().toLowerCase();
  // 未チェック／チェック済み絞り込みと材料名検索を重ねる（表示・コピー・表示分の一括チェックはすべてこの visibleShopping に連動する）
  const filteredShopping = shopping.filter((i) => (!onlyUnchecked || !checkedSet.has(i.name)) && (!onlyChecked || checkedSet.has(i.name)) && (!onlyFrequent || i.count >= 2) && (!onlyManual || i.manual) && (shopDay < 0 || i.days.includes(shopDay)) && (shopTime < 0 || i.times.includes(shopTime)) && (!shopQ || i.name.toLowerCase().includes(shopQ)));
  // 並び順を「使用回数順（既定）」と「名前順」で切り替えられる（コピーテキストも表示順に連動する）
  const sortedShopping = sortByName ? [...filteredShopping].sort((a, b) => a.name.localeCompare(b.name, "ja")) : filteredShopping;
  // さらに「未チェックを上」にもできる（名前順・回数順とは別の並び替えで、買うものが先に来る。安定ソートで同グループ内の既存の並びは保たれ、コピーテキストも表示順に連動する）
  const visibleShopping = uncheckedFirst ? [...sortedShopping].sort((a, b) => Number(checkedSet.has(a.name)) - Number(checkedSet.has(b.name))) : checkedFirst ? [...sortedShopping].sort((a, b) => Number(checkedSet.has(b.name)) - Number(checkedSet.has(a.name))) : sortedShopping;
  // コピーも表示中の絞り込みに合わせる（未チェック絞り込み中は未チェック分だけをコピーする）
  const shopText = visibleShopping.map((i) => `${checkedSet.has(i.name) ? "☑" : "☐"} ${i.name}${i.count > 1 ? ` ×${i.count}` : ""}`).join("\n");
  // 表示中の買い物項目を「どの料理で使うか」つきでコピーするテキスト（画面の用途表示はあるが通常コピーの shopText には入っていない。絞り込み・並び順は shopText と同じく表示に連動する、調理中の確認用実操作）
  const shopTextWithDishes = visibleShopping.map((i) => `${checkedSet.has(i.name) ? "☑" : "☐"} ${i.name}${i.count > 1 ? ` ×${i.count}` : ""}${i.dishes.length > 0 ? `（${i.dishes.join("、")}）` : ""}`).join("\n");
  // 絞り込みの状態によらず「まだ買っていない分だけ」を抜き出すコピー用テキスト（全件コピーの shopText とは対象が違い、買い物メモとしてそのまま持ち出せる）
  const uncheckedShopping = shopping.filter((i) => !checkedSet.has(i.name));
  const uncheckedShopText = uncheckedShopping.map((i) => `☐ ${i.name}${i.count > 1 ? ` ×${i.count}` : ""}`).join("\n");
  // 未チェック分だけを料理名（用途）つきで抜き出すコピー用テキスト（未チェック分だけコピーは用途なし、用途つきコピーは表示中の絞り込み連動で対象が違う。買うものだけを用途と一緒に持ち出す実操作）
  const uncheckedShopTextWithDishes = uncheckedShopping.map((i) => `☐ ${i.name}${i.count > 1 ? ` ×${i.count}` : ""}${i.dishes.length > 0 ? `（${i.dishes.join("、")}）` : ""}`).join("\n");
  // 絞り込みの状態によらず「買えた分だけ」を抜き出すコピー用テキスト（未チェック分だけコピー・全件コピーとは対象が違い、買えた分の記録・共有用）
  const checkedShopping = shopping.filter((i) => checkedSet.has(i.name));
  const checkedShopText = checkedShopping.map((i) => `☑ ${i.name}${i.count > 1 ? ` ×${i.count}` : ""}`).join("\n");
  // チェック済み分だけを料理名（用途）つきで抜き出すコピー用テキスト（チェック済み分だけコピーは用途なし、用途つきコピーは表示連動分と未チェック分だけで対象が違う。買えた分を用途と一緒に記録・共有する実操作）
  const checkedShopTextWithDishes = checkedShopping.map((i) => `☑ ${i.name}${i.count > 1 ? ` ×${i.count}` : ""}${i.dishes.length > 0 ? `（${i.dishes.join("、")}）` : ""}`).join("\n");
  // 買い物チェックの進み具合（チェック済み件数／全件とその割合）。KPIの件数表示とは別に、買い物リストの先頭でバーとして見せるために使う実集計で、チェック操作に即連動する
  const shopCheckedCount = checkedShopping.length;
  const shopProgressPct = shopping.length > 0 ? Math.round((shopCheckedCount / shopping.length) * 100) : 0;
  // 今日の曜日（月曜=0 … 日曜=6）。表で今日の行を目立たせる
  const todayIdx = (new Date().getDay() + 6) % 7;
  // 任意の曜日の3食（料理名＋材料）をそのまま共有・メモ用にコピーできるテキストにする
  const dayText = (d: number) => MEAL_TIMES.map((tm, m) => {
    const slot = plan[slotKey(d, m)];
    return `${tm}：${slot?.dish ? slot.dish : "＋"}${slot?.ingredients ? `（${slot.ingredients}）` : ""}`;
  }).join("\n");
  // 今日の3食のコピーは上の曜日別テキストを今日で使う
  const todayText = dayText(todayIdx);
  // 任意の曜日の3食で使う材料だけを集計したコピー用テキストにする（曜日を渡す汎用版。今日分はこれを今日で使う）
  const dayShoppingText = (d: number) => {
    const counts = new Map<string, number>();
    MEAL_TIMES.forEach((_, m) => {
      const slot = plan[slotKey(d, m)];
      if (!slot) return;
      for (const raw of slot.ingredients.split(/[、,，\n]/)) {
        const name = raw.trim();
        if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    });
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja")).map(([name, count]) => `☐ ${name}${count > 1 ? ` ×${count}` : ""}`).join("\n");
  };
  // 今日の3食で使う材料だけを集計したコピー用テキスト（1週間分の買い物リスト・今日の料理名コピーとは対象が違う、今日の買い物だけを抜き出す実操作）
  const todayShoppingText = dayShoppingText(todayIdx);
  // 今日の3食で使う材料名の一覧（重複なし）。買い物リスト側で「今日の分だけまとめてチェック／解除」するために使う（表示分の一括チェック・全解除とは対象が違う）
  const todayIngredientNames = useMemo(() => {
    const names = new Set<string>();
    MEAL_TIMES.forEach((_, m) => {
      const slot = plan[slotKey(todayIdx, m)];
      if (!slot) return;
      for (const raw of slot.ingredients.split(/[、,，\n]/)) {
        const name = raw.trim();
        if (name) names.add(name);
      }
    });
    return [...names];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan]);
  const todayIngredientsAllChecked = todayIngredientNames.length > 0 && todayIngredientNames.every((n) => checkedSet.has(n));
  const toggleCheckTodayIngredients = () => {
    if (todayIngredientNames.length === 0) return;
    setChecked((c) => (todayIngredientsAllChecked ? c.filter((x) => !todayIngredientNames.includes(x)) : [...new Set([...c, ...todayIngredientNames])]));
  };
  // 今日の枠のうち料理が入っているもののキー一覧と、その調理済みの進み具合。編集パネルで1枠ずつ付ける調理済みチェックとは別に、今日分をまとめて切り替えるために使う（買い物チェック＝材料側の一括操作とは対象が違い、こちらは料理側の完了）
  const todayCookedKeys = MEAL_TIMES.map((_, m) => slotKey(todayIdx, m)).filter((key) => (plan[key]?.dish ?? "").trim());
  const todayCookedCount = todayCookedKeys.filter((key) => cookedSet.has(key)).length;
  const todayAllCooked = todayCookedKeys.length > 0 && todayCookedCount === todayCookedKeys.length;
  const toggleCookedToday = () => {
    if (todayCookedKeys.length === 0) return;
    setCooked((c) => (todayAllCooked ? c.filter((x) => !todayCookedKeys.includes(x)) : [...new Set([...c, ...todayCookedKeys])]));
  };
  // 明日の枠のうち料理が入っているもののキー一覧と、その調理済みの進み具合。今日分の一括切替（toggleCookedToday）とは対象日が違い、明日分もまとめて切り替えられるようにする（明日カードではこれまで調理済みの表示自体も無かった）
  const tomorrowCookedDayIdx = (todayIdx + 1) % MEAL_DAYS.length;
  const tomorrowCookedKeys = MEAL_TIMES.map((_, m) => slotKey(tomorrowCookedDayIdx, m)).filter((key) => (plan[key]?.dish ?? "").trim());
  const tomorrowCookedCount = tomorrowCookedKeys.filter((key) => cookedSet.has(key)).length;
  const tomorrowAllCooked = tomorrowCookedKeys.length > 0 && tomorrowCookedCount === tomorrowCookedKeys.length;
  const toggleCookedTomorrow = () => {
    if (tomorrowCookedKeys.length === 0) return;
    setCooked((c) => (tomorrowAllCooked ? c.filter((x) => !tomorrowCookedKeys.includes(x)) : [...new Set([...c, ...tomorrowCookedKeys])]));
  };
  // 明日の3食で使う材料だけを集計したコピー用テキスト（今日の材料コピーとは対象日が違う、明日の買い物だけを抜き出す実操作）
  const tomorrowShoppingText = dayShoppingText((todayIdx + 1) % MEAL_DAYS.length);
  // 1週間分すべての献立（曜日×朝昼夜、材料つき）をまとめてコピーできるテキストにする（今日分・買い物リストのコピーとは別の共有用）
  const weekText = MEAL_DAYS.map((day, d) =>
    `${day}：${MEAL_TIMES.map((tm, m) => {
      const slot = plan[slotKey(d, m)];
      return `${tm} ${slot?.dish ? slot.dish : "＋"}${slot?.ingredients ? `（${slot.ingredients}）` : ""}`;
    }).join(" ／ ")}`,
  ).join("\n");
  // まだ料理が入っていない枠（曜日・時間帯）だけを抜き出したコピー用テキスト（週間全体コピー・買い物リストコピーとは対象が違い、未入力分の棚卸し・相談用。材料だけ入っていて料理名が空の枠も未入力として数える）
  const emptySlotsText = MEAL_DAYS.flatMap((day, d) =>
    MEAL_TIMES.filter((_, m) => !(plan[slotKey(d, m)]?.dish ?? "").trim()).map((tm) => `${day}・${tm}`),
  ).join("\n");
  const emptySlotTotal = MEAL_DAYS.reduce((s, _, d) => s + MEAL_TIMES.filter((_, m) => !(plan[slotKey(d, m)]?.dish ?? "").trim()).length, 0);
  // 料理名検索のヒット枠一覧（曜日・時間帯・料理名）。買い物リストの材料名検索は材料側の絞り込みだが、こちらは献立表側で「あの料理はいつ入れたか」を探すための実検索で、チップを押すとその枠の編集を直接開ける
  // 調理済みにした枠だけ（曜日・時間帯・料理名）を抜き出したコピー用テキストと件数（週間全体コピー・未入力枠コピーとは対象が違い、作り終えた分の記録・共有用。全体の調理済みをまとめて解除する操作の対象件数表示にも使う）
  const cookedSlotsText = MEAL_DAYS.flatMap((day, d) =>
    MEAL_TIMES.map((tm, m) => ({ day, tm, key: slotKey(d, m), dish: plan[slotKey(d, m)]?.dish ?? "" })).filter((x) => x.dish.trim() && cookedSet.has(x.key)).map((x) => `${x.day}・${x.tm}：${x.dish}`),
  ).join("\n");
  const cookedTotal = cooked.filter((key) => (plan[key]?.dish ?? "").trim()).length;
  // 料理は入っているがまだ調理済みにしていない枠だけ（曜日・時間帯・料理名）を抜き出したコピー用テキストと件数（調理済み分だけコピー・未入力枠コピーとは対象が違い、これから作る分の確認・共有用）
  const uncookedSlotsText = MEAL_DAYS.flatMap((day, d) =>
    MEAL_TIMES.map((tm, m) => ({ day, tm, key: slotKey(d, m), dish: plan[slotKey(d, m)]?.dish ?? "" })).filter((x) => x.dish.trim() && !cookedSet.has(x.key)).map((x) => `${x.day}・${x.tm}：${x.dish}`),
  ).join("\n");
  const uncookedTotal = MEAL_DAYS.reduce((s, _, d) => s + MEAL_TIMES.filter((_, m) => (plan[slotKey(d, m)]?.dish ?? "").trim() && !cookedSet.has(slotKey(d, m))).length, 0);
  // 料理が入っている全枠のキー一覧。今日分・明日分・編集中の曜日の一括切替とは対象範囲が違い、1週間分まとめて調理済みにする一括操作のために使う（解除側は既存の週全体の調理済み解除が担うので、こちらは付ける方向だけの実操作）
  const allFilledCookedKeys = MEAL_DAYS.flatMap((_, d) => MEAL_TIMES.map((_, m) => slotKey(d, m))).filter((key) => (plan[key]?.dish ?? "").trim());
  const markAllCooked = () => {
    if (allFilledCookedKeys.length === 0) return;
    setCooked((c) => [...new Set([...c, ...allFilledCookedKeys])]);
  };
  // 時間帯（朝・昼・夜）ごとの全曜日のうち料理が入っている枠のキー一覧。今日分・明日分・編集中の曜日分・週全体の一括切替とは軸が違い、「夜だけ全部作った」のように時間帯でまとめて切り替えるために使う（こちらも付け／解除の両方向に切り替わる）
  const timeCookedKeys = (m: number) => MEAL_DAYS.map((_, d) => slotKey(d, m)).filter((key) => (plan[key]?.dish ?? "").trim());
  const toggleCookedTime = (m: number) => {
    const keys = timeCookedKeys(m);
    if (keys.length === 0) return;
    const all = keys.every((key) => cookedSet.has(key));
    setCooked((c) => (all ? c.filter((x) => !keys.includes(x)) : [...new Set([...c, ...keys])]));
  };
  const dishQ = dishQuery.trim().toLowerCase();
  const dishMatches = dishQ ? MEAL_DAYS.flatMap((_, d) => MEAL_TIMES.map((tm, m) => ({ d, m, tm, dish: plan[slotKey(d, m)]?.dish ?? "" })).filter((x) => x.dish.trim() && x.dish.toLowerCase().includes(dishQ))) : [];
  // 週の中で同じ料理が2回以上入っている「重複料理」の集計（料理名検索＝名前で探す・お気に入り＝自分の料理の保存とは対象が違い、献立の偏り・作り置きの使い回しをそのまま見える化する実集計。件数の多い順に並び、各料理の最初の枠の位置も一緒に持つので、チップからその枠の編集を直接開ける）
  const dupDishes = (() => {
    const counts = new Map<string, { count: number; d: number; m: number }>();
    MEAL_DAYS.forEach((_, d) => MEAL_TIMES.forEach((_, m) => {
      const dish = (plan[slotKey(d, m)]?.dish ?? "").trim();
      if (!dish) return;
      const entry = counts.get(dish);
      if (entry) entry.count += 1;
      else counts.set(dish, { count: 1, d, m });
    }));
    return [...counts.entries()].filter(([, v]) => v.count >= 2).sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0], "ja")).map(([dish, v]) => ({ dish, count: v.count, d: v.d, m: v.m }));
  })();

  const openSlot = (d: number, m: number) => {
    const slot = plan[slotKey(d, m)];
    setSelected({ d, m });
    setDishDraft(slot?.dish ?? "");
    setIngDraft(slot?.ingredients ?? "");
  };
  const saveSlot = () => {
    if (!selected) return;
    const key = slotKey(selected.d, selected.m);
    setPlan((p) => ({ ...p, [key]: { dish: dishDraft.trim(), ingredients: ingDraft.trim() } }));
    setSelected(null);
  };
  // 編集中の内容を現在の枠と翌日の同じ時間帯の両方へ保存する（作り置き・残り物を翌日にも回すための実操作。日曜の翌日は月曜に回る）
  const saveSlotAndCopyToNextDay = () => {
    if (!selected) return;
    if (!dishDraft.trim() && !ingDraft.trim()) return;
    const slot: MealSlot = { dish: dishDraft.trim(), ingredients: ingDraft.trim() };
    const nextDay = (selected.d + 1) % MEAL_DAYS.length;
    setPlan((p) => ({ ...p, [slotKey(selected.d, selected.m)]: slot, [slotKey(nextDay, selected.m)]: slot }));
    setSelected(null);
  };
  // 編集中の内容を現在の枠と前日の同じ時間帯の両方へ保存する（翌日コピーとは逆方向。前日の作り置きを今日にも使う想定で、月曜の前日は日曜に回る）
  const saveSlotAndCopyToPrevDay = () => {
    if (!selected) return;
    if (!dishDraft.trim() && !ingDraft.trim()) return;
    const slot: MealSlot = { dish: dishDraft.trim(), ingredients: ingDraft.trim() };
    const prevDay = (selected.d + MEAL_DAYS.length - 1) % MEAL_DAYS.length;
    setPlan((p) => ({ ...p, [slotKey(selected.d, selected.m)]: slot, [slotKey(prevDay, selected.m)]: slot }));
    setSelected(null);
  };
  // 編集中の内容を同じ時間帯の全曜日へ保存する（翌日／前日への単日コピーとは対象が違い、朝食だけ・夜だけを1週間分そろえる実操作。他の時間帯と買い物チェックには触らない）
  const saveSlotToAllDays = () => {
    if (!selected) return;
    if (!dishDraft.trim() && !ingDraft.trim()) return;
    const slot: MealSlot = { dish: dishDraft.trim(), ingredients: ingDraft.trim() };
    setPlan((p) => {
      const next = { ...p };
      MEAL_DAYS.forEach((_, d) => { next[slotKey(d, selected.m)] = { ...slot }; });
      return next;
    });
    setSelected(null);
  };
  // 編集中の枠（下書きの内容）と翌日の同じ時間帯の枠をまるごと入れ替える（翌日／前日への一方向コピーは上書き、曜日単位の入れ替えは3食まとめてで、どちらとも対象が違う実操作。日曜の翌日は月曜。片方が空なら空のまま入れ替わり、編集は閉じる）
  const swapSlotWithNextDay = () => {
    if (!selected) return;
    const nextDay = (selected.d + 1) % MEAL_DAYS.length;
    const curKey = slotKey(selected.d, selected.m);
    const nextKey = slotKey(nextDay, selected.m);
    const curSlot: MealSlot = { dish: dishDraft.trim(), ingredients: ingDraft.trim() };
    setPlan((p) => {
      const next = { ...p };
      const other = p[nextKey];
      if (other && (other.dish.trim() || other.ingredients.trim())) next[curKey] = { ...other };
      else delete next[curKey];
      if (curSlot.dish || curSlot.ingredients) next[nextKey] = curSlot;
      else delete next[nextKey];
      return next;
    });
    setSelected(null);
  };
  // 編集中の枠（下書きの内容）と前日の同じ時間帯の枠をまるごと入れ替える（翌日との入れ替え swapSlotWithNextDay とは方向が違う実操作。月曜の前日は日曜。片方が空なら空のまま入れ替わり、編集は閉じる）
  const swapSlotWithPrevDay = () => {
    if (!selected) return;
    const prevDay = (selected.d + MEAL_DAYS.length - 1) % MEAL_DAYS.length;
    const curKey = slotKey(selected.d, selected.m);
    const prevKey = slotKey(prevDay, selected.m);
    const curSlot: MealSlot = { dish: dishDraft.trim(), ingredients: ingDraft.trim() };
    setPlan((p) => {
      const next = { ...p };
      const other = p[prevKey];
      if (other && (other.dish.trim() || other.ingredients.trim())) next[curKey] = { ...other };
      else delete next[curKey];
      if (curSlot.dish || curSlot.ingredients) next[prevKey] = curSlot;
      else delete next[prevKey];
      return next;
    });
    setSelected(null);
  };
  const clearSlot = () => {
    if (!selected) return;
    const key = slotKey(selected.d, selected.m);
    setPlan((p) => {
      const next = { ...p };
      delete next[key];
      return next;
    });
    // 空にした枠の調理済み記録も一緒に外す（空の枠が調理済みのまま残らないようにする）
    setCooked((c) => c.filter((x) => x !== key));
    setSelected(null);
  };
  const applyTemplate = () => {
    const tpl = MEAL_TEMPLATES[template];
    if (!tpl) return;
    setPlan({ ...tpl.slots });
    setChecked([]);
    // 献立がまるごと作り直されるので、旧献立に対する調理済み記録も外す
    setCooked([]);
    setSelected(null);
  };
  // テンプレートを空き枠だけに適用する（入力済みの枠は上書きせず、買い物チェックも保持する実操作。全上書きの「テンプレートを適用」とは別）
  const emptySlotCount = MEAL_DAYS.reduce((s, _, d) => s + MEAL_TIMES.filter((_, m) => { const slot = plan[slotKey(d, m)]; return !(slot?.dish ?? "").trim() && !(slot?.ingredients ?? "").trim(); }).length, 0);
  const fillEmptyFromTemplate = () => {
    const tpl = MEAL_TEMPLATES[template];
    if (!tpl) return;
    setPlan((p) => {
      const next = { ...p };
      for (const [key, slot] of Object.entries(tpl.slots)) {
        const cur = next[key];
        if (!cur || (!cur.dish.trim() && !cur.ingredients.trim())) next[key] = { ...slot };
      }
      return next;
    });
    setSelected(null);
  };
  // 選択中テンプレートの「今日の曜日分」の3食だけを今日へ適用する（1週間まるごとの適用・空き枠だけ適用とは対象が違う実操作。他の曜日と買い物チェックには触らない）
  const applyTemplateToToday = () => {
    const tpl = MEAL_TEMPLATES[template];
    if (!tpl) return;
    setPlan((p) => {
      const next = { ...p };
      MEAL_TIMES.forEach((_, m) => {
        const slot = tpl.slots[slotKey(todayIdx, m)];
        if (slot) next[slotKey(todayIdx, m)] = { ...slot };
      });
      return next;
    });
    if (selected && selected.d === todayIdx) setSelected(null);
  };
  // 選択中テンプレートの「明日の曜日分」の3食だけを明日へ適用する（今日だけ適用とは対象日が違う、明日の準備用の実操作。他の曜日と買い物チェックには触らない。日曜の翌日は月曜分を使う）
  const tomorrowIdx = (todayIdx + 1) % MEAL_DAYS.length;
  const applyTemplateToTomorrow = () => {
    const tpl = MEAL_TEMPLATES[template];
    if (!tpl) return;
    setPlan((p) => {
      const next = { ...p };
      MEAL_TIMES.forEach((_, m) => {
        const slot = tpl.slots[slotKey(tomorrowIdx, m)];
        if (slot) next[slotKey(tomorrowIdx, m)] = { ...slot };
      });
      return next;
    });
    if (selected && selected.d === tomorrowIdx) setSelected(null);
  };
  // 選択中テンプレートの「編集中の曜日分」の3食だけをその曜日へ適用する（今日だけ・明日だけ適用とは対象日が違い、任意の曜日に対応する実操作。他の曜日と買い物チェックには触らない。編集中の下書きは破棄され編集は閉じる）
  const applyTemplateToSelectedDay = () => {
    if (!selected) return;
    const tpl = MEAL_TEMPLATES[template];
    if (!tpl) return;
    const d = selected.d;
    setPlan((p) => {
      const next = { ...p };
      MEAL_TIMES.forEach((_, m) => {
        const slot = tpl.slots[slotKey(d, m)];
        if (slot) next[slotKey(d, m)] = { ...slot };
      });
      return next;
    });
    setSelected(null);
  };
  // 明日の3食で使う材料名の一覧（重複なし）。買い物リスト側で「明日の分だけまとめてチェック／解除」するために使う（今日の材料の一括チェック・表示分の一括チェック・全解除とは対象日が違う）
  const tomorrowIngredientNames: string[] = (() => {
    const names = new Set<string>();
    MEAL_TIMES.forEach((_, m) => {
      const slot = plan[slotKey(tomorrowIdx, m)];
      if (!slot) return;
      for (const raw of slot.ingredients.split(/[、,，\n]/)) {
        const name = raw.trim();
        if (name) names.add(name);
      }
    });
    return [...names];
  })();
  const tomorrowIngredientsAllChecked = tomorrowIngredientNames.length > 0 && tomorrowIngredientNames.every((n) => checkedSet.has(n));
  const toggleCheckTomorrowIngredients = () => {
    if (tomorrowIngredientNames.length === 0) return;
    setChecked((c) => (tomorrowIngredientsAllChecked ? c.filter((x) => !tomorrowIngredientNames.includes(x)) : [...new Set([...c, ...tomorrowIngredientNames])]));
  };
  // 編集中の曜日（選択中の枠がある日）の3食で使う材料名の一覧（重複なし）。編集パネル側で「その曜日の材料だけまとめてチェック／解除」するために使う（今日・明日の材料の一括チェックとは対象日が違い、任意の曜日に対応する）
  const selectedDayIngredientNames: string[] = (() => {
    if (!selected) return [];
    const names = new Set<string>();
    MEAL_TIMES.forEach((_, m) => {
      const slot = plan[slotKey(selected.d, m)];
      if (!slot) return;
      for (const raw of slot.ingredients.split(/[、,，\n]/)) {
        const name = raw.trim();
        if (name) names.add(name);
      }
    });
    return [...names];
  })();
  const selectedDayIngredientsAllChecked = selectedDayIngredientNames.length > 0 && selectedDayIngredientNames.every((n) => checkedSet.has(n));
  const toggleCheckSelectedDayIngredients = () => {
    if (selectedDayIngredientNames.length === 0) return;
    setChecked((c) => (selectedDayIngredientsAllChecked ? c.filter((x) => !selectedDayIngredientNames.includes(x)) : [...new Set([...c, ...selectedDayIngredientNames])]));
  };
  // 編集中の曜日（選択中の枠がある日）のうち料理が入っている枠のキー一覧と、その調理済みの進み具合。編集パネル側で「その曜日の3食だけまとめて調理済みに／解除」するために使う（今日・明日カードの一括切替とは対象日が違い、任意の曜日に対応する。買い物チェック＝材料側の一括操作とは対象が違い、こちらは料理側の完了）
  const selectedCookedKeys: string[] = selected ? MEAL_TIMES.map((_, m) => slotKey(selected.d, m)).filter((key) => (plan[key]?.dish ?? "").trim()) : [];
  const selectedCookedCount = selectedCookedKeys.filter((key) => cookedSet.has(key)).length;
  const selectedAllCooked = selectedCookedKeys.length > 0 && selectedCookedCount === selectedCookedKeys.length;
  const toggleCookedSelectedDay = () => {
    if (selectedCookedKeys.length === 0) return;
    setCooked((c) => (selectedAllCooked ? c.filter((x) => !selectedCookedKeys.includes(x)) : [...new Set([...c, ...selectedCookedKeys])]));
  };
  const toggleChecked = (name: string) => {
    setChecked((c) => (c.includes(name) ? c.filter((x) => x !== name) : [...c, name]));
  };
  // 献立に無い買い物項目を手動で買い物リストへ足す（既にある材料名は二重に追加しない。チェック状態は材料名単位で管理されているので、足した項目もそのままチェック・コピー・メモ追記の対象になる）
  const addExtraItem = () => {
    const name = extraDraft.trim();
    if (!name) return;
    setExtraItems((p) => (p.includes(name) ? p : [...p, name]));
    setExtraDraft("");
  };
  // 編集中の料理（下書きの料理名＋材料）をお気に入りへ保存する実操作（同じ内容は二重に登録しない。献立・買い物チェックには触らない）
  const addFavoriteFromDraft = () => {
    const dish = dishDraft.trim();
    const ingredients = ingDraft.trim();
    if (!dish && !ingredients) return;
    setFavorites((p) => (p.some((f) => f.dish === dish && f.ingredients === ingredients) ? p : [...p, { dish, ingredients }]));
  };
  // お気に入りを1件取り除く実操作（献立・買い物チェックには触らない）
  const removeFavorite = (fav: { dish: string; ingredients: string }) => {
    setFavorites((p) => p.filter((f) => !(f.dish === fav.dish && f.ingredients === fav.ingredients)));
  };
  // 手動項目を取り除く（献立由来の材料は対象外。その項目の買い物チェックも一緒に外す）
  const removeExtraItem = (name: string) => {
    setExtraItems((p) => p.filter((x) => x !== name));
    setChecked((c) => c.filter((x) => x !== name));
  };
  // 手動項目をすべてまとめて取り除く実操作（1件ずつの取り除きとは別の一括操作。献立由来の材料と名前が重なる項目については、その材料の買い物チェックを巻き込んで外さない）
  const clearAllExtraItems = () => {
    if (extraItems.length === 0) return;
    const planNames = new Set<string>();
    for (const slot of Object.values(plan)) {
      for (const raw of slot.ingredients.split(/[、,，\n]/)) {
        const name = raw.trim();
        if (name) planNames.add(name);
      }
    }
    setChecked((c) => c.filter((x) => !extraItems.includes(x) || planNames.has(x)));
    setExtraItems([]);
  };
  // 今日の3食をそろって明日へコピーする（枠単位のコピーとは別に、1日分をまとめて回す実操作。日曜の翌日は月曜）
  const copyTodayToTomorrow = () => {
    const tomorrow = (todayIdx + 1) % MEAL_DAYS.length;
    setPlan((p) => {
      const next = { ...p };
      MEAL_TIMES.forEach((_, m) => {
        const src = p[slotKey(todayIdx, m)];
        if (src && (src.dish.trim() || src.ingredients.trim())) next[slotKey(tomorrow, m)] = { ...src };
        else delete next[slotKey(tomorrow, m)];
      });
      return next;
    });
  };
  // 任意の曜日の3食をその翌日へまとめてコピーする（今日→明日に限る一括コピーとは対象が違う実操作。日曜の翌日は月曜。空の枠は翌日側も空にする）
  const copyDayToNext = (d: number) => {
    const nextDay = (d + 1) % MEAL_DAYS.length;
    setPlan((p) => {
      const next = { ...p };
      MEAL_TIMES.forEach((_, m) => {
        const src = p[slotKey(d, m)];
        if (src && (src.dish.trim() || src.ingredients.trim())) next[slotKey(nextDay, m)] = { ...src };
        else delete next[slotKey(nextDay, m)];
      });
      return next;
    });
  };
  // 任意の曜日の3食をその前日へまとめてコピーする（翌日方向の一括コピーとは方向が違う実操作。月曜の前日は日曜。空の枠は前日側も空にする）
  const copyDayToPrev = (d: number) => {
    const prevDay = (d + MEAL_DAYS.length - 1) % MEAL_DAYS.length;
    setPlan((p) => {
      const next = { ...p };
      MEAL_TIMES.forEach((_, m) => {
        const src = p[slotKey(d, m)];
        if (src && (src.dish.trim() || src.ingredients.trim())) next[slotKey(prevDay, m)] = { ...src };
        else delete next[slotKey(prevDay, m)];
      });
      return next;
    });
  };
  // 任意の曜日の3食を翌日とまるごと入れ替える（翌日／前日への一方向コピーとは違い、両日の内容が交換される実操作。日曜の翌日は月曜。片方が空なら空のまま入れ替わる）
  const swapDayWithNext = (d: number) => {
    const nextDay = (d + 1) % MEAL_DAYS.length;
    setPlan((p) => {
      const next = { ...p };
      MEAL_TIMES.forEach((_, m) => {
        const a = p[slotKey(d, m)];
        const b = p[slotKey(nextDay, m)];
        if (b && (b.dish.trim() || b.ingredients.trim())) next[slotKey(d, m)] = { ...b };
        else delete next[slotKey(d, m)];
        if (a && (a.dish.trim() || a.ingredients.trim())) next[slotKey(nextDay, m)] = { ...a };
        else delete next[slotKey(nextDay, m)];
      });
      return next;
    });
    if (selected && (selected.d === d || selected.d === nextDay)) setSelected(null);
  };
  // 1週間全体を1日分だけ回転させる実操作（曜日単位のコピー・入れ替えは対象の曜日同士で上書き／交換するが、こちらは全枠の内容を保ったまま週全体を翌日方向／前日方向へずらす。週の開始曜日がずれたときに献立を組み直さずに済む。編集中の枠は下書きが古くなるので編集を閉じる）
  const rotatePlan = (dir: 1 | -1) => {
    setPlan((p) => {
      const next: MealPlan = {};
      MEAL_DAYS.forEach((_, d) => MEAL_TIMES.forEach((_, m) => {
        const src = p[slotKey(((d - dir) % MEAL_DAYS.length + MEAL_DAYS.length) % MEAL_DAYS.length, m)];
        if (src && (src.dish.trim() || src.ingredients.trim())) next[slotKey(d, m)] = { ...src };
      }));
      return next;
    });
    // 調理済み記録も献立と一緒に同じ方向へずらす（作った料理とその完了状態がずれないようにする）
    setCooked((c) => c.map((key) => {
      const [d, m] = key.split("-").map((v) => parseInt(v, 10));
      if (Number.isNaN(d) || Number.isNaN(m)) return key;
      return slotKey(((d + dir) % MEAL_DAYS.length + MEAL_DAYS.length) % MEAL_DAYS.length, m);
    }));
    setSelected(null);
  };
  const dayHasAny = (d: number) => MEAL_TIMES.some((_, m) => (plan[slotKey(d, m)]?.dish ?? "").trim() || (plan[slotKey(d, m)]?.ingredients ?? "").trim());
  // 任意の曜日の3食だけをまとめて空にする（今日だけのクリア・1週間クリア・枠単位のクリアとは対象が違う実操作。その曜日を編集中なら編集も閉じる）
  const clearDaySlots = (d: number) => {
    setPlan((p) => {
      const next = { ...p };
      MEAL_TIMES.forEach((_, m) => { delete next[slotKey(d, m)]; });
      return next;
    });
    if (selected && selected.d === d) setSelected(null);
  };
  const todayHasAny = MEAL_TIMES.some((_, m) => (plan[slotKey(todayIdx, m)]?.dish ?? "").trim() || (plan[slotKey(todayIdx, m)]?.ingredients ?? "").trim());
  // 今日の3食だけをまとめて空にする（1週間クリアや枠単位のクリアとは対象が違う実操作。編集中なら編集も閉じる）
  const clearTodaySlots = () => {
    setPlan((p) => {
      const next = { ...p };
      MEAL_TIMES.forEach((_, m) => { delete next[slotKey(todayIdx, m)]; });
      return next;
    });
    if (selected && selected.d === todayIdx) setSelected(null);
  };
  // 表示中の買い物項目をまとめてチェック／解除する（未チェック絞り込み中は表示分だけが対象）
  const visibleAllChecked = visibleShopping.length > 0 && visibleShopping.every((i) => checkedSet.has(i.name));
  const toggleCheckAllVisible = () => {
    const names = visibleShopping.map((i) => i.name);
    if (names.length === 0) return;
    setChecked((c) => (visibleAllChecked ? c.filter((x) => !names.includes(x)) : [...new Set([...c, ...names])]));
  };
  // 表示中の買い物項目のチェックを反転する実操作（表示分の一括チェック／解除は全て同じ状態にそろえるが、こちらはチェック済み→未チェック・未チェック→チェック済みと入れ替える。絞り込み・並び順で見えていない項目には触らない）
  const invertVisibleChecks = () => {
    const names = visibleShopping.map((i) => i.name);
    if (names.length === 0) return;
    setChecked((c) => {
      const next = new Set(c);
      for (const name of names) {
        if (next.has(name)) next.delete(name);
        else next.add(name);
      }
      return [...next];
    });
  };
  // 空き枠からランダムに1枠選び、ランダムなテンプレートのその曜日・時間帯の料理で埋めるおまかせ実操作（テンプレート適用は選んだテンプレートで決まった枠を決まった料理で埋めるが、こちらは枠も料理もランダム。埋めた枠はそのまま編集パネルで開き、直して保存できる）
  const fillRandomEmptySlot = () => {
    const empties: { d: number; m: number }[] = [];
    MEAL_DAYS.forEach((_, d) => MEAL_TIMES.forEach((_, m) => {
      const slot = plan[slotKey(d, m)];
      if (!(slot?.dish ?? "").trim() && !(slot?.ingredients ?? "").trim()) empties.push({ d, m });
    }));
    if (empties.length === 0) return;
    const target = empties[Math.floor(Math.random() * empties.length)];
    const tpls = Object.values(MEAL_TEMPLATES);
    const tpl = tpls[Math.floor(Math.random() * tpls.length)];
    const slot = tpl?.slots[slotKey(target.d, target.m)];
    if (!slot) return;
    setPlan((p) => ({ ...p, [slotKey(target.d, target.m)]: { ...slot } }));
    setSelected(target);
    setDishDraft(slot.dish);
    setIngDraft(slot.ingredients);
  };
  // 未チェック分（買うもの）のリストを週のメモの末尾へ追記する実操作（コピーはクリップボードへ出すだけだが、こちらはアプリ内に残るメモへ書き込む。既存メモは保持し末尾に改行でつなぎ、献立・買い物チェックには触らない）
  const appendUncheckedToMemo = () => {
    if (!uncheckedShopText) return;
    setMemo((m) => (m.trim() ? `${m.replace(/\s+$/, "")}\n${uncheckedShopText}` : uncheckedShopText));
  };
  // チェック済み分（買えたもの）のリストを週のメモの末尾へ追記する実操作（未チェック分のメモ追記とは対象が違い、買えた分の記録としてアプリ内に残せる。既存メモは保持し末尾に改行でつなぎ、献立・買い物チェックには触らない）
  const appendCheckedToMemo = () => {
    if (!checkedShopText) return;
    setMemo((m) => (m.trim() ? `${m.replace(/\s+$/, "")}\n${checkedShopText}` : checkedShopText));
  };

  return (
    <div className={ROOT}>
      <Head icon="🍱" title={t("週間献立プランナー")} sub={t("1週間の献立を決めて買い物リストを自動作成")} acc="emerald" />
      <p className="text-xs text-slate-400">{t("月曜から日曜までの朝・昼・夜の枠に料理名と材料を入れます。和食中心・洋食中心のテンプレートから一括入力もできます。1週間分の材料は自動で集計され、買い物リストとしてチェックできます。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-4 gap-2">
        <Kpi k={t("入力済みの枠")} v={`${filled} / 21`} acc="emerald" />
        <Kpi k={t("材料の種類")} v={`${shopping.length}`} acc="emerald" />
        <Kpi k={t("買い物チェック済み")} v={`${checked.filter((n) => shopping.some((i) => i.name === n)).length}`} acc="emerald" />
        <Kpi k={t("未チェック")} v={`${shopping.filter((i) => !checkedSet.has(i.name)).length}`} acc="emerald" />
      </div>

      {/* 今日の3食を先頭で確認でき、クリックすると表を探さずその枠の編集を直接開ける */}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className="flex items-center gap-2">
          <div className={`${SECT} flex-1`}>{t(MEAL_DAYS[todayIdx])}{t("曜")}</div>
          {/* 今日の料理が入っている枠をまとめて調理済みに／解除する一括操作（編集パネルで1枠ずつ付ける調理済みチェックとは別。全部調理済みなら解除に切り替わり、件数もその場で表示する） */}
          <button className={todayAllCooked ? BTN : BTN2} onClick={toggleCookedToday} disabled={todayCookedKeys.length === 0} aria-pressed={todayAllCooked} title={`🍳：${t("調理済み")} ${todayCookedCount}/${todayCookedKeys.length}`}>🍳{t("調理済み")}（{todayCookedCount}/{todayCookedKeys.length}）</button>
          <button className={BTN2} onClick={() => { if (window.confirm(t("今日の3食をすべて消しますか？"))) clearTodaySlots(); }} disabled={!todayHasAny}>{t("消す")}</button>
          <button className={BTN2} onClick={copyTodayToTomorrow} disabled={!todayHasAny}>{t("翌日にもコピー")}</button>
          <CopyBtn text={todayText} label={t("リストをコピー")} />
          {/* 今日の材料だけの買い物リストコピー（今日の料理名コピー・週間買い物リストとは対象が違う実操作） */}
          {todayShoppingText && <CopyBtn text={todayShoppingText} label={`${t("材料の種類")}：${t("リストをコピー")}`} />}
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {MEAL_TIMES.map((tm, m) => {
            const slot = plan[slotKey(todayIdx, m)];
            return (
              <button key={tm} className="rounded-xl bg-slate-900/60 px-3 py-2 text-left ring-1 ring-slate-700 hover:bg-slate-900" onClick={() => openSlot(todayIdx, m)}>
                <span className="text-[11px] text-slate-400">{t(tm)}</span>
                <span className={`block truncate text-sm font-medium ${slot?.dish && cookedSet.has(slotKey(todayIdx, m)) ? "text-slate-400 line-through" : ""}`}>{slot?.dish ? `${cookedSet.has(slotKey(todayIdx, m)) ? "🍳 " : ""}${slot.dish}` : "＋"}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 明日の3食も先頭で確認できるカード（今日カードとは対象日が違う、明日の準備用。クリックでその枠の編集を直接開け、消去・翌日コピー・リストコピーは明日の曜日に対して効く実操作） */}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className="flex items-center gap-2">
          <div className={`${SECT} flex-1`}>{t(MEAL_DAYS[tomorrowIdx])}{t("曜")}（{t("明日")}）</div>
          {/* 明日の料理が入っている枠をまとめて調理済みに／解除する一括操作（今日分の一括切替とは対象日が違う実操作。全部調理済みなら解除に切り替わり、件数もその場で表示する） */}
          <button className={tomorrowAllCooked ? BTN : BTN2} onClick={toggleCookedTomorrow} disabled={tomorrowCookedKeys.length === 0} aria-pressed={tomorrowAllCooked} title={`🍳：${t("調理済み")} ${tomorrowCookedCount}/${tomorrowCookedKeys.length}`}>🍳{t("調理済み")}（{tomorrowCookedCount}/{tomorrowCookedKeys.length}）</button>
          <button className={BTN2} onClick={() => { if (window.confirm(`${MEAL_DAYS[tomorrowIdx]}の3食をすべて消しますか？`)) clearDaySlots(tomorrowIdx); }} disabled={!dayHasAny(tomorrowIdx)}>{t("消す")}</button>
          <button className={BTN2} onClick={() => copyDayToNext(tomorrowIdx)} disabled={!dayHasAny(tomorrowIdx)}>{t("翌日にもコピー")}</button>
          <CopyBtn text={dayText(tomorrowIdx)} label={t("リストをコピー")} />
          {/* 明日の材料だけの買い物リストコピー（明日の料理名コピー・今日の材料コピー・週間買い物リストとは対象が違う実操作） */}
          {tomorrowShoppingText && <CopyBtn text={tomorrowShoppingText} label={`${t("材料の種類")}：${t("リストをコピー")}`} />}
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {MEAL_TIMES.map((tm, m) => {
            const slot = plan[slotKey(tomorrowIdx, m)];
            return (
              <button key={tm} className="rounded-xl bg-slate-900/60 px-3 py-2 text-left ring-1 ring-slate-700 hover:bg-slate-900" onClick={() => openSlot(tomorrowIdx, m)}>
                <span className="text-[11px] text-slate-400">{t(tm)}</span>
                {/* 今日カード・表と同じく、調理済みの枠は🍳＋取り消し線で見せる（明日カードだけ表示が無く、作ったかどうかが先頭で分からなかった） */}
                <span className={`block truncate text-sm font-medium ${slot?.dish && cookedSet.has(slotKey(tomorrowIdx, m)) ? "text-slate-400 line-through" : ""}`}>{slot?.dish ? `${cookedSet.has(slotKey(tomorrowIdx, m)) ? "🍳 " : ""}${slot.dish}` : "＋"}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("テンプレート")}
          <select className={`${IN} w-40`} value={template} onChange={(e) => setTemplate(e.target.value)}>
            {Object.entries(MEAL_TEMPLATES).map(([key, tpl]) => <option key={key} value={key}>{t(tpl.label)}</option>)}
          </select>
        </label>
        <button className={BTN} onClick={applyTemplate}>{t("テンプレートを適用")}</button>
        <button className={BTN2} onClick={fillEmptyFromTemplate} disabled={emptySlotCount === 0} title={`${t("テンプレート")}：${emptySlotCount}`}>{t("空き枠だけ埋める")}（{emptySlotCount}）</button>
        {/* 空き枠と料理の両方をランダムに選んで1枠だけ埋めるおまかせ操作（決まったテンプレート適用・空き枠だけ埋めるとは違い、迷ったときの1枠分の提案として効き、埋めた枠は編集パネルで開く） */}
        <button className={BTN2} onClick={fillRandomEmptySlot} disabled={emptySlotCount === 0} title={`🎲：${emptySlotCount}`}><LucideGlyph name="dices" size={14} /> {t("おまかせで1枠埋める")}（{emptySlotCount}）</button>
        <button className={BTN2} onClick={applyTemplateToToday} title={`${t("テンプレート")}→${t(MEAL_DAYS[todayIdx])}${t("曜")}`}>{t("今日だけテンプレート適用")}</button>
        <button className={BTN2} onClick={applyTemplateToTomorrow} title={`${t("テンプレート")}→${t(MEAL_DAYS[tomorrowIdx])}${t("曜")}`}>{t("明日だけテンプレート適用")}</button>
        {/* 1週間全体を1日分だけ回転させる（曜日同士のコピー／入れ替えとは違い、全枠の内容を保ったまま週全体をずらす実操作。入力が無い週では無効） */}
        <button className={BTN2} onClick={() => rotatePlan(-1)} disabled={!MEAL_DAYS.some((_, d) => dayHasAny(d))} title={`↺：1${t("日")}`}><LucideGlyph name="rotate-ccw" size={13} /> {t("前日")}へずらす</button>
        <button className={BTN2} onClick={() => rotatePlan(1)} disabled={!MEAL_DAYS.some((_, d) => dayHasAny(d))} title={`↻：1${t("日")}`}><LucideGlyph name="rotate-cw" size={13} /> {t("翌日")}へずらす</button>
        {confirmClear ? (
          <>
            <span className="self-center text-sm text-rose-300">{t("1週間分をすべて消しますか？")}</span>
            <button className={BTN} onClick={() => { setPlan({}); setChecked([]); setCooked([]); setConfirmClear(false); setSelected(null); }}>{t("消す")}</button>
            <button className={BTN2} onClick={() => setConfirmClear(false)}>{t("キャンセル")}</button>
          </>
        ) : (
          <button className={BTN2} onClick={() => setConfirmClear(true)}>{t("週間をクリア")}</button>
        )}
      </div>

      {/* 料理名で1週間分の献立を検索する（買い物リストの材料名検索とは対象が違い、献立表側の検索。ヒットした枠はチップで並び、押すと表を探さずその枠の編集を直接開ける） */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={`${IN} h-9 min-w-40 flex-1`}
          value={dishQuery}
          onChange={(e) => setDishQuery(e.target.value)}
          placeholder={t("料理名（例：肉じゃが）")}
          aria-label={t("料理名（例：肉じゃが）")}
        />
        {dishQ && <span className="text-xs text-slate-400">{dishMatches.length} / {filled}</span>}
        {dishQuery && <button className={BTN2} onClick={() => setDishQuery("")} aria-label={t("料理名（例：肉じゃが）")}><LucideGlyph name="x" size={13} /></button>}
      </div>
      {dishQ && dishMatches.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {/* 料理名検索でヒットした枠すべて（曜日・時間帯・料理名）をまとめてコピーする実操作。チップは1件ずつ編集を開く操作で、買い物リスト側の材料コピーとは対象が違い、探した分全体をそのまま棚卸し・共有へ持ち出す用 */}
          <CopyBtn text={dishMatches.map((x) => `${MEAL_DAYS[x.d]}・${x.tm}：${x.dish}`).join("\n")} label={t("リストをコピー")} />
          {dishMatches.map((x) => (
            <button key={slotKey(x.d, x.m)} className={BTN2} onClick={() => openSlot(x.d, x.m)} title={`${t(MEAL_DAYS[x.d])}・${t(x.tm)}：${x.dish}`}>{t(MEAL_DAYS[x.d])}・{t(x.tm)}：{x.dish}</button>
          ))}
        </div>
      )}

      {/* 週の中で2回以上入っている料理（重複料理）を件数つきチップで並べる実表示（料理名検索のヒット一覧とは違い、検索しなくても献立の偏りがそのまま分かる。チップを押すとその料理の最初の枠の編集を直接開ける。重複が無ければ出さない） */}
      {dupDishes.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className={`${SECT} shrink-0`}><LucideGlyph name="repeat" size={13} />{t("重複")}</span>
          {dupDishes.map((x) => (
            <button key={x.dish} className={BTN2} onClick={() => openSlot(x.d, x.m)} title={`${t(MEAL_DAYS[x.d])}・${t(MEAL_TIMES[x.m])}：${x.dish}`}>{x.dish} ×{x.count}</button>
          ))}
        </div>
      )}

      {/* 1週間分の表の直上に置く週全体コピー（今日分カードのコピー・買い物リストのコピーとは対象が違う） */}
      {filled > 0 && (
        <div className="flex items-center justify-end gap-2">
          <span className="text-xs text-slate-400">{filled} / 21</span>
          <CopyBtn text={weekText} label={t("リストをコピー")} />
          {/* まだ料理が入っていない枠だけを抜き出してコピーする実操作。週間全体コピーとは対象が違い、未入力分の棚卸し・相談用 */}
          {emptySlotTotal > 0 && <CopyBtn text={emptySlotsText} label={`${t("空き枠")}（${emptySlotTotal}）：${t("リストをコピー")}`} />}
          {/* 調理済みの枠だけを抜き出してコピーする実操作。週間全体コピー・未入力枠コピーとは対象が違い、作り終えた分の記録・共有用 */}
          {cookedTotal > 0 && <CopyBtn text={cookedSlotsText} label={`🍳${t("調理済み")}（${cookedTotal}）：${t("リストをコピー")}`} />}
          {/* 料理は入っているがまだ作っていない枠だけを抜き出してコピーする実操作。調理済み分コピー・未入力枠コピーとは対象が違い、これから作る分の確認・共有用。調理済みが1件も無い週では出さない（週間全体コピーと対象が重なるため） */}
          {cookedTotal > 0 && uncookedTotal > 0 && <CopyBtn text={uncookedSlotsText} label={`🍳${t("未チェック")}（${uncookedTotal}）：${t("リストをコピー")}`} />}
          {/* 料理が入っている全枠を週全体でまとめて調理済みにする実操作。今日分・明日分・編集中の曜日分の一括切替とは対象範囲が違い、未調理の枠が残っているときだけ出す。献立そのものには触らない */}
          {uncookedTotal > 0 && <button className={BTN2} onClick={markAllCooked} title={`🍳${t("調理済み")}：${uncookedTotal}`}>🍳{t("すべて")}：{t("調理済み")}（{uncookedTotal}）</button>}
          {/* 時間帯（朝・昼・夜）ごとに全曜日の枠をまとめて調理済みに／解除する一括切替（今日・明日・曜日単位・週全体とは軸が違い、「夜だけ全部作った」のように時間帯で区切る実操作。その時間帯の枠が全部調理済みなら解除に切り替わり、件数もその場で表示する） */}
          {MEAL_TIMES.map((tm, m) => {
            const keys = timeCookedKeys(m);
            if (keys.length === 0) return null;
            const cnt = keys.filter((key) => cookedSet.has(key)).length;
            const all = cnt === keys.length;
            return <button key={tm} className={all ? BTN : BTN2} onClick={() => toggleCookedTime(m)} aria-pressed={all} title={`🍳${t(tm)}：${t("調理済み")} ${cnt}/${keys.length}`}>🍳{t(tm)}：{t("調理済み")}（{cnt}/{keys.length}）</button>;
          })}
          {/* 調理済み記録を週全体でまとめて解除する実操作。今日分・明日分の一括切替や枠単位のチェックとは対象範囲が違い、献立そのものには触らない */}
          {cookedTotal > 0 && <button className={BTN2} onClick={() => setCooked([])} title={`🍳${t("調理済み")} ✕：${cookedTotal}`}>🍳{t("調理済み")} <LucideGlyph name="x" size={11} />（{cookedTotal}）</button>}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-sm">
          <thead>
            <tr>
              <th className="border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-left text-xs text-slate-400"></th>
              {MEAL_TIMES.map((tm) => <th key={tm} className="border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-left text-xs text-slate-400">{t(tm)}</th>)}
            </tr>
          </thead>
          <tbody>
            {MEAL_DAYS.map((day, d) => (
              <tr key={day}>
                <th className={`border border-slate-700 px-2 py-1.5 text-left ${d === todayIdx ? "bg-emerald-500/25 text-emerald-200" : "bg-slate-800/60"}`}>
                  <span className="flex items-center gap-1">
                    <span className="flex-1">{t(day)}</span>
                    <button
                      type="button"
                      className="text-xs text-slate-300 disabled:opacity-30"
                      disabled={!dayHasAny(d)}
                      onClick={() => copyDayToPrev(d)}
                      aria-label={`${day}の3食を${MEAL_DAYS[(d + MEAL_DAYS.length - 1) % MEAL_DAYS.length]}へコピー`}
                      title={`${day}→${MEAL_DAYS[(d + MEAL_DAYS.length - 1) % MEAL_DAYS.length]}：${t("前日にもコピー")}`}
                    ><LucideGlyph name="chevron-left" size={12} /><LucideGlyph name="copy" size={12} /></button>
                    <button
                      type="button"
                      className="text-xs text-slate-300 disabled:opacity-30"
                      disabled={!dayHasAny(d)}
                      onClick={() => copyDayToNext(d)}
                      aria-label={`${day}の3食を${MEAL_DAYS[(d + 1) % MEAL_DAYS.length]}へコピー`}
                      title={`${day}→${MEAL_DAYS[(d + 1) % MEAL_DAYS.length]}：${t("翌日にもコピー")}`}
                    ><LucideGlyph name="copy" size={13} /></button>
                    <button
                      type="button"
                      className="text-xs text-slate-300 disabled:opacity-30"
                      disabled={!dayHasAny(d) && !dayHasAny((d + 1) % MEAL_DAYS.length)}
                      onClick={() => swapDayWithNext(d)}
                      aria-label={`${day}の3食を${MEAL_DAYS[(d + 1) % MEAL_DAYS.length]}と入れ替える`}
                      title={`${day}⇄${MEAL_DAYS[(d + 1) % MEAL_DAYS.length]}`}
                    ><LucideGlyph name="arrow-right-left" size={14} /></button>
                    <button
                      type="button"
                      className="text-xs text-rose-400 disabled:opacity-30"
                      disabled={!dayHasAny(d)}
                      onClick={() => { if (window.confirm(`${day}の3食をすべて消しますか？`)) clearDaySlots(d); }}
                      aria-label={`${day}の3食をすべて消す`}
                      title={`${day}：${t("消す")}`}
                    ><LucideGlyph name="trash-2" size={14} /></button>
                  </span>
                </th>
                {MEAL_TIMES.map((_, m) => {
                  const slot = plan[slotKey(d, m)];
                  const isSel = selected && selected.d === d && selected.m === m;
                  return (
                    <td key={m} className="border border-slate-700 p-0">
                      <button className={`block min-h-12 w-full px-2 py-1.5 text-left align-top ${isSel ? "bg-emerald-500/20" : d === todayIdx ? "bg-emerald-500/10 hover:bg-emerald-500/15" : "hover:bg-white/5"}`} onClick={() => openSlot(d, m)}>
                        {slot?.dish ? <span className={`font-medium ${cookedSet.has(slotKey(d, m)) ? "text-slate-400 line-through" : ""}`}>{cookedSet.has(slotKey(d, m)) ? "🍳 " : ""}{slot.dish}</span> : <span className="text-slate-500">＋</span>}
                        {slot?.ingredients ? <span className="block truncate text-[11px] text-slate-400">{slot.ingredients}</span> : null}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-emerald-500/50">
          <div className={SECT}>{t(MEAL_DAYS[selected.d])}{t("曜")}・{t(MEAL_TIMES[selected.m])}{t("ごはん")}</div>
          <div className="mt-2 flex flex-col gap-2">
            <input className={IN} value={dishDraft} onChange={(e) => setDishDraft(e.target.value)} placeholder={t("料理名（例：肉じゃが）")} />
            <textarea className={`${IN} h-20 w-full`} value={ingDraft} onChange={(e) => setIngDraft(e.target.value)} placeholder={t("材料（「、」区切り。買い物リストに集計されます）")} />
            <div className="flex flex-wrap gap-2">
              <button className={BTN} onClick={saveSlot}>{t("保存")}</button>
              {/* この枠の料理を作ったかどうかを記録する調理済みチェック（買い物チェック＝材料側の完了とは別で、料理側の完了状態。表と今日カードでは🍳＋取り消し線で表示され、端末に保存される。保存済みの料理がある枠だけに効く） */}
              {((plan[slotKey(selected.d, selected.m)]?.dish ?? "").trim()) && (
                <button className={cookedSet.has(slotKey(selected.d, selected.m)) ? BTN : BTN2} onClick={() => toggleCooked(slotKey(selected.d, selected.m))} aria-pressed={cookedSet.has(slotKey(selected.d, selected.m))} title={`🍳：${t(MEAL_DAYS[selected.d])}・${t(MEAL_TIMES[selected.m])}`}>🍳{t("調理済み")}</button>
              )}
              {/* 編集中の枠1つだけ（曜日・時間帯・料理名・材料）をコピーする実操作。曜日全体のコピー・週間全体コピーとは対象が違う、その枠だけを共有・メモ用に持ち出す用。編集中の下書き内容がそのまま入る */}
              {(dishDraft.trim() || ingDraft.trim()) && <CopyBtn text={`${MEAL_DAYS[selected.d]}・${MEAL_TIMES[selected.m]}：${dishDraft.trim()}${ingDraft.trim() ? `（${ingDraft.trim()}）` : ""}`} label={`${t(MEAL_TIMES[selected.m])}：${t("リストをコピー")}`} />}
              {/* 編集中の曜日の保存済み3食をまとめてコピーする（今日分カードのコピー・週間全体コピーとは対象が違う実操作） */}
              <CopyBtn text={dayText(selected.d)} label={t("リストをコピー")} />
              {/* 編集中の曜日の3食で使う材料だけを集計してコピーする（今日・明日カードの材料コピーとは対象日が違い、その曜日の買い物だけを抜き出す実操作。曜日別の料理名コピーとは内容が違う） */}
              {dayShoppingText(selected.d) && <CopyBtn text={dayShoppingText(selected.d)} label={`${t("材料の種類")}：${t("リストをコピー")}`} />}
              {/* 編集中の曜日の材料だけをまとめてチェック／解除する（買い物リスト側の今日・明日の一括チェックとは対象日が違い、編集中の曜日そのものに対して効く実操作。その曜日の材料が全部チェック済みなら解除に切り替わる） */}
              {selectedDayIngredientNames.length > 0 && (
                <button className={BTN2} onClick={toggleCheckSelectedDayIngredients} aria-pressed={selectedDayIngredientsAllChecked} aria-label={`${t(MEAL_DAYS[selected.d])}：${t("材料の種類")}`}>
                  {selectedDayIngredientsAllChecked ? "☑" : "☐"} {t(MEAL_DAYS[selected.d])}：{t("材料の種類")}（{selectedDayIngredientNames.length}）
                </button>
              )}
              {/* 編集中の曜日の料理が入っている枠をまとめて調理済みに／解除する（今日・明日カードの一括切替とは対象日が違い、任意の曜日に対応する実操作。その曜日の枠が全部調理済みなら解除に切り替わり、件数もその場で表示する） */}
              {selectedCookedKeys.length > 0 && (
                <button className={selectedAllCooked ? BTN : BTN2} onClick={toggleCookedSelectedDay} aria-pressed={selectedAllCooked} title={`🍳：${t("調理済み")} ${selectedCookedCount}/${selectedCookedKeys.length}`}>🍳{t(MEAL_DAYS[selected.d])}：{t("調理済み")}（{selectedCookedCount}/{selectedCookedKeys.length}）</button>
              )}
              {/* 編集中の曜日の3食を選択中テンプレートのその曜日分で置き換える（今日だけ・明日だけテンプレート適用とは対象日が違い、任意の曜日に対応する実操作。押すと編集は閉じる） */}
              <button className={BTN2} onClick={applyTemplateToSelectedDay} title={`${t("テンプレート")}→${t(MEAL_DAYS[selected.d])}${t("曜")}`}>{t(MEAL_DAYS[selected.d])}{t("曜")}：{t("テンプレートを適用")}</button>
              <button className={BTN2} onClick={saveSlotAndCopyToPrevDay} disabled={!dishDraft.trim() && !ingDraft.trim()}>{t("前日にもコピー")}</button>
              <button className={BTN2} onClick={saveSlotAndCopyToNextDay} disabled={!dishDraft.trim() && !ingDraft.trim()}>{t("翌日にもコピー")}</button>
              {/* 編集中の内容を同じ時間帯の全曜日へ保存する（前日／翌日への単日コピーとは対象が違い、1週間分の同じ時間帯をそろえる実操作） */}
              <button className={BTN2} onClick={saveSlotToAllDays} disabled={!dishDraft.trim() && !ingDraft.trim()} title={`${t(MEAL_TIMES[selected.m])}：${t("全曜日にコピー")}`}>{t("全曜日にコピー")}</button>
              {/* 編集中の枠と翌日の同じ時間帯の枠を入れ替える（コピーの上書きとは違い、両方の内容が交換される実操作。編集中の下書きがそのまま自分の側の内容になる。両方とも空なら無効） */}
              <button className={BTN2} onClick={swapSlotWithNextDay} disabled={!dishDraft.trim() && !ingDraft.trim() && !((plan[slotKey((selected.d + 1) % MEAL_DAYS.length, selected.m)]?.dish ?? "").trim() || (plan[slotKey((selected.d + 1) % MEAL_DAYS.length, selected.m)]?.ingredients ?? "").trim())} title={`${MEAL_DAYS[selected.d]}⇄${MEAL_DAYS[(selected.d + 1) % MEAL_DAYS.length]}`}>⇄{t("翌日と入れ替える")}</button>
              {/* 編集中の枠と前日の同じ時間帯の枠を入れ替える（翌日との入れ替えとは方向が違う実操作。編集中の下書きがそのまま自分の側の内容になる。両方とも空なら無効） */}
              <button className={BTN2} onClick={swapSlotWithPrevDay} disabled={!dishDraft.trim() && !ingDraft.trim() && !((plan[slotKey((selected.d + MEAL_DAYS.length - 1) % MEAL_DAYS.length, selected.m)]?.dish ?? "").trim() || (plan[slotKey((selected.d + MEAL_DAYS.length - 1) % MEAL_DAYS.length, selected.m)]?.ingredients ?? "").trim())} title={`${MEAL_DAYS[selected.d]}⇄${MEAL_DAYS[(selected.d + MEAL_DAYS.length - 1) % MEAL_DAYS.length]}`}>⇄{t("前日と入れ替える")}</button>
              <button className={BTN2} onClick={clearSlot}>{t("この枠を空にする")}</button>
              <button className={BTN2} onClick={() => setSelected(null)}>{t("キャンセル")}</button>
            </div>
            {/* よく作る料理をお気に入りとして保存し、編集中の枠へ呼び出せる実操作。★ボタンで下書き中の料理を登録し、チップを押すとその料理名＋材料が下書きへ入る（保存ボタンで枠へ確定）。チップの✕で登録を取り除く */}
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                className={BTN2}
                onClick={addFavoriteFromDraft}
                disabled={(!dishDraft.trim() && !ingDraft.trim()) || favorites.some((f) => f.dish === dishDraft.trim() && f.ingredients === ingDraft.trim())}
                title={`★：${t("保存")}`}
              ><LucideGlyph name="star" size={12} color="#f59e0b" />{t("お気に入り")}</button>
              {favorites.map((f) => (
                <span key={`${f.dish}::${f.ingredients}`} className="flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-xs text-slate-300">
                  <button type="button" onClick={() => { setDishDraft(f.dish); setIngDraft(f.ingredients); }} title={f.ingredients || f.dish}>{f.dish || f.ingredients}</button>
                  <button type="button" className="text-rose-400" onClick={() => removeFavorite(f)} aria-label={`${f.dish || f.ingredients}：${t("消す")}`} title={t("消す")}><LucideGlyph name="x" size={13} /></button>
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className="flex flex-wrap items-center gap-2">
          <div className={SECT}>{t("買い物リスト（自動集計）")}</div>
          {shopping.length > 0 && (
            <>
              <input
                className={`${IN} h-9 min-w-32 flex-1`}
                value={shopQuery}
                onChange={(e) => setShopQuery(e.target.value)}
                placeholder={t("材料の種類")}
                aria-label={t("材料の種類")}
              />
              {(shopQ || onlyUnchecked || onlyChecked || onlyFrequent || onlyManual || shopDay >= 0 || shopTime >= 0) && <span className="text-xs text-slate-400">{visibleShopping.length} / {shopping.length}</span>}
              {shopQuery && <button className={BTN2} onClick={() => setShopQuery("")} aria-label={t("材料の種類")}><LucideGlyph name="x" size={13} /></button>}
              {/* 曜日で買い物リストを絞り込む（その曜日の献立で使う材料だけを表示する。未チェック／チェック済み絞り込み・材料名検索と重ねられ、表示連動のコピー・表示分の一括チェックにも効く実操作。今日・明日の材料の一括チェックとは対象の決め方が違う） */}
              <select className={`${IN} h-9 w-28`} value={shopDay} onChange={(e) => setShopDay(parseInt(e.target.value, 10))} aria-label={t("買い物リスト（自動集計）")}>
                <option value={-1}>{t("全曜日")}</option>
                {MEAL_DAYS.map((day, d) => <option key={day} value={d}>{t(day)}{t("曜")}</option>)}
              </select>
              {/* 時間帯で買い物リストを絞り込む（その時間帯の献立で使う材料だけを表示する。曜日絞り込みとは軸が違い、未チェック／チェック済み絞り込み・材料名検索とも重ねられ、表示連動のコピー・表示分の一括チェックにも効く実操作） */}
              <select className={`${IN} h-9 w-28`} value={shopTime} onChange={(e) => setShopTime(parseInt(e.target.value, 10))} aria-label={t("買い物リスト（自動集計）")}>
                <option value={-1}>{t("すべて")}</option>
                {MEAL_TIMES.map((tm, m) => <option key={tm} value={m}>{t(tm)}</option>)}
              </select>
            </>
          )}
          {shopping.length > 0 && (
            <button className={onlyUnchecked ? BTN : BTN2} onClick={() => { setOnlyUnchecked((v) => !v); setOnlyChecked(false); }} aria-pressed={onlyUnchecked}>
              {t("未チェック")}（{shopping.filter((i) => !checkedSet.has(i.name)).length}）
            </button>
          )}
          {/* 未チェック絞り込みとは逆に、買えた分だけを確認できる絞り込み（両方同時ONにはせず、ONにすると未チェック側は外れる） */}
          {shopping.length > 0 && (
            <button className={onlyChecked ? BTN : BTN2} onClick={() => { setOnlyChecked((v) => !v); setOnlyUnchecked(false); }} aria-pressed={onlyChecked}>
              {t("買い物チェック済み")}（{shopping.filter((i) => checkedSet.has(i.name)).length}）
            </button>
          )}
          {shopping.length > 0 && (
            <button className={sortByName ? BTN : BTN2} onClick={() => setSortByName((v) => !v)} aria-pressed={sortByName}>
              {t("名前順")}
            </button>
          )}
          {/* 使用回数2回以上の材料だけへ絞り込む（よく使う材料の買い忘れ確認用。未チェック／チェック済み・曜日・時間帯・検索とも重ねられ、表示連動のコピー・一括チェックにも効く実操作） */}
          {shopping.some((i) => i.count >= 2) && (
            <button className={onlyFrequent ? BTN : BTN2} onClick={() => setOnlyFrequent((v) => !v)} aria-pressed={onlyFrequent} title={`×2：${t("材料の種類")}`}>
              ×2（{shopping.filter((i) => i.count >= 2).length}）
            </button>
          )}
          {/* 献立に紐づかない手動追加項目だけへ絞り込む（日用品など献立外の買い物の確認用。×2以上・未チェック／チェック済み・曜日・時間帯・検索とも重ねられ、表示連動のコピー・一括チェックにも効く実操作） */}
          {shopping.some((i) => i.manual) && (
            <button className={onlyManual ? BTN : BTN2} onClick={() => setOnlyManual((v) => !v)} aria-pressed={onlyManual} title={`✋：${t("材料の種類")}`}>
              ✋{t("手動")}（{shopping.filter((i) => i.manual).length}）
            </button>
          )}
          {/* 買い物中に買うもの（未チェック）を先頭へ寄せる並び替え（名前順・回数順とは別の実操作。絞り込みとは違いチェック済みも下に残る） */}
          {shopping.length > 0 && (
            <button className={uncheckedFirst ? BTN : BTN2} onClick={() => { setUncheckedFirst((v) => !v); setCheckedFirst(false); }} aria-pressed={uncheckedFirst}>
              {t("未チェック")}<LucideGlyph name="chevron-up" size={12} />
            </button>
          )}
          {/* 買えた分（チェック済み）を先頭へ寄せる並び替え（未チェック↑とは逆向きで、買えた分の棚卸し・記録用。「未チェックを上」とは排他で、ONにすると未チェック側は外れる。安定ソートで同グループ内の既存の並びは保たれ、コピーテキストも表示順に連動する） */}
          {shopping.length > 0 && (
            <button className={checkedFirst ? BTN : BTN2} onClick={() => { setCheckedFirst((v) => !v); setUncheckedFirst(false); }} aria-pressed={checkedFirst}>
              {t("買い物チェック済み")}<LucideGlyph name="chevron-up" size={12} />
            </button>
          )}
          {visibleShopping.length > 0 && (
            <button className={BTN2} onClick={toggleCheckAllVisible} aria-pressed={visibleAllChecked} aria-label="表示中の買い物項目をすべてチェック／解除">
              {visibleAllChecked ? <span className="relative inline-flex"><LucideGlyph name="square" size={14} /><LucideGlyph name="check" size={10} className="absolute inset-0 m-auto" /></span> : <LucideGlyph name="square" size={14} />} {t("買い物チェック済み")} {checked.filter((n) => shopping.some((i) => i.name === n)).length} / {shopping.length}
            </button>
          )}
          {/* 表示中の買い物項目のチェックを反転する（全てチェック／全て解除とは違い、買えた分は未チェックへ・まだの分はチェック済みへ入れ替わる。買い間違いの付け直し用） */}
          {visibleShopping.length > 0 && (
            <button className={BTN2} onClick={invertVisibleChecks} aria-label="表示中の買い物項目のチェックを反転">
              <LucideGlyph name="arrow-right-left" size={13} /> {t("チェックを反転")}
            </button>
          )}
          {/* 今日の3食で使う材料だけをまとめてチェック／解除する（表示分の一括チェックは絞り込み・並びに連動し、全解除は週全体が対象で、どちらとも対象が違う実操作。今日の材料が全部チェック済みなら解除に切り替わる） */}
          {todayIngredientNames.length > 0 && (
            <button className={BTN2} onClick={toggleCheckTodayIngredients} aria-pressed={todayIngredientsAllChecked} aria-label={`${t("今日")}：${t("材料の種類")}`}>
              {todayIngredientsAllChecked ? "☑" : "☐"} {t("今日")}：{t("材料の種類")}（{todayIngredientNames.length}）
            </button>
          )}
          {/* 明日の3食で使う材料だけをまとめてチェック／解除する（今日の材料の一括チェックとは対象日が違う、明日の買い物を先に済ませる用実操作。明日の材料が全部チェック済みなら解除に切り替わる） */}
          {tomorrowIngredientNames.length > 0 && (
            <button className={BTN2} onClick={toggleCheckTomorrowIngredients} aria-pressed={tomorrowIngredientsAllChecked} aria-label={`${t("明日")}：${t("材料の種類")}`}>
              {tomorrowIngredientsAllChecked ? "☑" : "☐"} {t("明日")}：{t("材料の種類")}（{tomorrowIngredientNames.length}）
            </button>
          )}
          {/* 絞り込みで見えていない分も含め、買い物チェックをすべて解除する（表示分だけを対象にする上のボタンとは別の実操作） */}
          {checked.length > 0 && (
            <button className={BTN2} onClick={() => setChecked([])} title={`${t("買い物チェック済み")} <LucideGlyph name="x" size={12} />`}>
              {t("買い物チェック済み")} <LucideGlyph name="x" size={12} />
            </button>
          )}
          {shopping.length > 0 && <span className="ml-auto"><CopyBtn text={shopText} label={t("リストをコピー")} /></span>}
          {/* 表示中の買い物項目を料理名（用途）つきでコピーする実操作。通常のリストコピーには用途が入らないため、調理・買い物中の確認用に分けた */}
          {visibleShopping.length > 0 && <CopyBtn text={shopTextWithDishes} label={`${t("リストをコピー")}・料理名つき`} />}
          {/* チェック済みが混ざっているときだけ、未チェック分（買うもの）だけを抜き出してコピーするボタンを出す（全件コピー・未チェック絞り込みとは別の実操作。絞り込み状態に左右されない） */}
          {uncheckedShopping.length > 0 && uncheckedShopping.length < shopping.length && (
            <CopyBtn text={uncheckedShopText} label={`☐ ${t("未チェック")}（${uncheckedShopping.length}）`} />
          )}
          {/* 未チェック分だけを料理名（用途）つきでコピーする実操作。用途なしの未チェックコピー・表示連動の用途つきコピーとは対象と内容が違う */}
          {uncheckedShopping.length > 0 && uncheckedShopping.length < shopping.length && (
            <CopyBtn text={uncheckedShopTextWithDishes} label={`☐ ${t("未チェック")}（${uncheckedShopping.length}）・料理名つき`} />
          )}
          {/* 未チェック分をコピーではなく週のメモへ書き込む実操作（買い忘れメモとしてアプリ内に残せる。絞り込み状態に左右されず未チェック全件が対象） */}
          {uncheckedShopping.length > 0 && (
            <button className={BTN2} onClick={appendUncheckedToMemo} title={`☐ ${t("未チェック")}→${t("週のメモ")}`}><LucideGlyph name="square" size={13} /> {t("未チェック")}→{t("週のメモ")}</button>
          )}
          {/* チェック済み分をコピーではなく週のメモへ書き込む実操作（買えた分の記録としてアプリ内に残せる。未チェック分のメモ追記とは対象が違い、絞り込み状態に左右されずチェック済み全件が対象） */}
          {checkedShopping.length > 0 && (
            <button className={BTN2} onClick={appendCheckedToMemo} title={`☑ ${t("買い物チェック済み")}→${t("週のメモ")}`}><span className="relative inline-flex"><LucideGlyph name="square" size={13} /><LucideGlyph name="check" size={9} className="absolute inset-0 m-auto" /></span> {t("買い物チェック済み")}→{t("週のメモ")}</button>
          )}
          {/* チェック済みが一部だけのとき、買えた分だけを抜き出してコピーするボタンを出す（未チェック分だけコピー・全件コピーとは対象が違う実操作。絞り込み状態に左右されない） */}
          {checkedShopping.length > 0 && checkedShopping.length < shopping.length && (
            <CopyBtn text={checkedShopText} label={`☑ ${t("買い物チェック済み")}（${checkedShopping.length}）`} />
          )}
          {/* チェック済み分だけを料理名（用途）つきでコピーする実操作。用途なしのチェック済みコピー・未チェック分の用途つきコピーとは対象と内容が違う */}
          {checkedShopping.length > 0 && checkedShopping.length < shopping.length && (
            <CopyBtn text={checkedShopTextWithDishes} label={`☑ ${t("買い物チェック済み")}（${checkedShopping.length}）・料理名つき`} />
          )}
        </div>
        {/* 買い物チェックの進捗バー（チェック済み／全体の件数と割合をバーで見せる実表示。チェックを付け外しするたびにその場で伸び縮みし、全部買えたら100%になる） */}
        {shopping.length > 0 && (
          <div className="mt-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>{t("買い物チェック済み")} {shopCheckedCount} / {shopping.length}</span>
              <span className="font-mono">{shopProgressPct}%</span>
            </div>
            <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-800 ring-1 ring-slate-700">
              <div className="h-full bg-emerald-500 transition-all" style={{ width: `${shopProgressPct}%` }} />
            </div>
          </div>
        )}
        {shopping.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">{t("材料がまだ集計されていません。献立に材料を入力してください。")}</p>
        ) : visibleShopping.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">{shopQ || onlyChecked || onlyFrequent || onlyManual || shopDay >= 0 || shopTime >= 0 ? `${visibleShopping.length} / ${shopping.length}` : <>{t("未チェック")} 0</>}</p>
        ) : (
          <div className="mt-2 flex flex-col gap-1">
            {visibleShopping.map((i) => (
              <label key={i.name} className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-900/60 px-3 py-1.5 ring-1 ring-slate-700">
                <input type="checkbox" checked={checkedSet.has(i.name)} onChange={() => toggleChecked(i.name)} />
                <span className="flex-1">
                  <span className={`text-sm ${checkedSet.has(i.name) ? "text-slate-500 line-through" : ""}`}>{i.name}</span>
                  {i.dishes.length > 0 && <span className="block truncate text-[11px] text-slate-400">{i.dishes.join("、")}</span>}
                  {/* 材料を使う曜日も行内に表示する（曜日データは曜日絞り込み用に集計済みだが画面では見えなかった。何曜日のために買うのかが買い物中にそのまま分かる実表示） */}
                  {i.days.length > 0 && <span className="block truncate text-[11px] text-slate-500">{i.days.map((d) => `${t(MEAL_DAYS[d])}${t("曜")}`).join("・")}</span>}
                  {/* 材料を使う時間帯（朝・昼・夜）も行内に表示する（時間帯データは時間帯絞り込み用に集計済みだが画面では見えなかった。曜日表示とは軸が違い、朝食用か夕食用かが買い物中にそのまま分かる実表示） */}
                  {i.times.length > 0 && <span className="block truncate text-[11px] text-slate-500">{i.times.map((m) => t(MEAL_TIMES[m])).join("・")}</span>}
                </span>
                {i.count > 1 && <span className="font-mono text-xs text-slate-400">×{i.count}</span>}
                {/* その材料を使う最初の献立枠の編集を直接開く実操作（買い物中に「この材料は何の料理用だっけ」と思ったとき、表を探さずに枠へ飛べる。献立に紐づかない手動項目には出さない。行は label なので、クリックでチェックが切り替わらないよう既定動作を止めてから開く） */}
                {(() => {
                  const s = ingredientSlot.get(i.name);
                  if (!s) return null;
                  return (
                    <button
                      type="button"
                      className="shrink-0 rounded-lg bg-slate-800 px-1.5 py-1 text-[11px] text-slate-300 ring-1 ring-slate-600"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); openSlot(s.d, s.m); }}
                      aria-label={`${i.name}：${MEAL_DAYS[s.d]}・${MEAL_TIMES[s.m]}`}
                      title={`🍱 ${MEAL_DAYS[s.d]}・${MEAL_TIMES[s.m]}：${t("編集")}`}
                    >🍱{t("編集")}</button>
                  );
                })()}
              </label>
            ))}
          </div>
        )}
        {/* 献立に無い買い物（日用品など）を手動で買い物リストへ足す入力。足した項目は上のリストに混ざって表示され、チェック・コピーも献立由来の材料と同じに扱える。足した項目はチップの✕で取り除ける */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            className={`${IN} h-9 min-w-32 flex-1`}
            value={extraDraft}
            onChange={(e) => setExtraDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addExtraItem()}
            placeholder={t("材料の種類")}
            aria-label={t("材料の種類")}
          />
          <button className={BTN2} onClick={addExtraItem} disabled={!extraDraft.trim()}>{t("追加")}</button>
          {extraItems.map((name) => (
            <span key={name} className="flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-xs text-slate-300">
              {name}
              <button type="button" className="text-rose-400" onClick={() => removeExtraItem(name)} aria-label={`${name}：${t("消す")}`} title={t("消す")}><LucideGlyph name="x" size={13} /></button>
            </span>
          ))}
          {/* 手動項目をまとめてすべて取り除く一括操作（1件ずつの✕とは別。2件以上あるときだけ出す） */}
          {extraItems.length > 1 && (
            <button type="button" className={BTN2} onClick={clearAllExtraItems} title={`${t("消す")}：${extraItems.length}`}>{t("消す")}（{extraItems.length}）</button>
          )}
        </div>
      </div>

      <label className={LBL}>{t("週のメモ")}
        <textarea className={`${IN} h-20 w-full`} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t("作り置きや買い物の注意など")} />
      </label>
      {/* 週のメモだけを消す（献立・買い物チェックには触らない実操作。週間クリアとは対象が違う） */}
      {memo && (
        <div className="flex justify-end gap-2">
          {/* 週のメモそのものを共有・記録用にコピーできる実操作（メモ消去・献立や買い物リストのコピーとは対象が違う） */}
          <CopyBtn text={memo} label={t("文章をコピー")} />
          <button className={BTN2} onClick={() => setMemo("")}>{t("消す")}</button>
        </div>
      )}
    </div>
  );
}
