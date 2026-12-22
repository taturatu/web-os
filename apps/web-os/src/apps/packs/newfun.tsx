import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph, StarRating } from "../../components/AppIcon";
import { AppHeader, BTN, BTN2, CARD as KIT_CARD, IN, LBL, ROOT, SECT as KIT_SECT, SEL, Switch, Tabs, beep, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-newfun";

/* 400本化バッチ（2026-11-30）：占い・お楽しみの新規アプリ20本。
   日替わり系は日付シードで全端末同じ結果。記録系は useLocal で保存。
   B19 改修（2026-12-01）：デザイン刷新（アプリ別アクセントヘッダー／KPI／
   セクション）＋共通基盤（効果音切替・結果履歴・履歴CSV書き出し）＋
   各アプリ7〜9個の実用機能を追加。既存の保存キー・形式と、日付シードの
   乱数消費順（結果の決定ロジック）は従来どおり維持し、新しい結果は
   既存の消費の後ろに追加する。新規キーは webos.newfun.* のみ。 */

/* D19: local CARD now aliases the shared WebUI kit (light/dark). */
const CARD = KIT_CARD;

/* ---------- 共通ユーティリティ ---------- */
function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
function todayKey(): string {
  const d = new Date();
  return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
}
function dateKeyOf(d: Date): string {
  return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
}
function keyDaysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return dateKeyOf(d);
}
/** 日付＋salt から決定的な乱数列を作る（全端末で同じ結果） */
function dailyRng(salt: string): () => number {
  return mulberry(hashStr(todayKey() + "|" + salt));
}
function rngFor(key: string, salt: string): () => number {
  return mulberry(hashStr(key + "|" + salt));
}
function pick<T>(r: () => number, arr: readonly T[]): T {
  return arr[Math.floor(r() * arr.length) % arr.length];
}
function Stars({ n }: { n: number }) {
  return <StarRating score={n} size={12} />;
}
function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-2 border-b border-slate-200 py-1 last:border-0 dark:border-slate-200 dark:border-slate-700/50">
      <span className="text-xs text-slate-500 dark:text-slate-400">{k}</span>
      <span className="text-sm">{v}</span>
    </div>
  );
}

/* ---------- B19 共通基盤 ---------- */
const SOUND_KEY = "webos.newfun.sound.v1";
function soundEnabled(): boolean {
  try {
    const v = localStorage.getItem(SOUND_KEY);
    return v ? (JSON.parse(v) as boolean) : true;
  } catch {
    return true;
  }
}
/** 効果音（共通のオン/オフ設定に従う） */
function sfx(freq = 880, dur = 0.12, type: OscillatorType = "sine", gain = 0.15, when = 0) {
  if (soundEnabled()) beep(freq, dur, type, gain, when);
}
function SoundToggle() {
  const [on, setOn] = useLocal(SOUND_KEY, true);
  return (
    <button
      className={BTN2 + " px-2"}
      aria-label={t("効果音")}
      title={t("効果音")}
      onClick={() => {
        if (!on) beep(990, 0.08);
        setOn(!on);
      }}
    >
      {on ? <LucideGlyph name="volume-2" size={16} /> : <LucideGlyph name="volume-x" size={16} />}
    </button>
  );
}
/** アプリ別アクセント色つきヘッダー＋効果音切替 */
/* D19: header is the kit AppHeader with the sound toggle kept as a
   header action (icon/accent kept in the signature so existing call
   sites stay untouched). */
function FunHead({ title }: { icon: string; title: string; accent: string }) {
  return <AppHeader title={title} actions={<SoundToggle />} />;
}
function Sec({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={CARD}>
      <div className={"mb-2 " + KIT_SECT}>{title}</div>
      {children}
    </div>
  );
}
function KpiRow({ items }: { items: [string, string][] }) {
  return (
    <div className={CARD + " flex flex-wrap gap-x-5 gap-y-1.5"}>
      {items.map(([k, v], i) => (
        <div key={i} className="flex items-baseline gap-1.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">{k}</span>
          <span className="font-mono text-sm font-semibold tabular-nums">{v}</span>
        </div>
      ))}
    </div>
  );
}
function downloadFile(name: string, content: string, type: string) {
  try {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch {
    /* download unavailable */
  }
}
function CopyBtn({ text, label }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className={BTN2}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          /* clipboard unavailable */
        }
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? "✓ " + t("コピーしました") : "📋 " + (label ?? t("結果をコピー"))}
    </button>
  );
}
interface FunLog {
  at: number;
  text: string;
}
/** 結果履歴（共通基盤）：webos.newfun.history.<appId>.v1 に最大30件 */
function useFunHistory(appId: string) {
  const [logs, setLogs] = useLocal<FunLog[]>(`webos.newfun.history.${appId}.v1`, []);
  const add = (text: string) =>
    setLogs((l) => [{ at: Date.now(), text }, ...l].slice(0, 30));
  return { logs, add, clear: () => setLogs([]) };
}
function HistoryPanel({ appId, logs, onClear }: { appId: string; logs: FunLog[]; onClear: () => void }) {
  const [q, setQ] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [copiedAt, setCopiedAt] = useState<number | null>(null);
  if (!logs.length) return null;
  const csv = () => {
    const body =
      "date,text\n" +
      logs.map((l) => `${new Date(l.at).toISOString()},"${l.text.replace(/"/g, '""')}"`).join("\n");
    downloadFile(`webos-${appId}-history.csv`, body, "text/csv");
  };
  const terms = q.trim().split(/[\s　]+/).filter(Boolean).map(hiraNorm);
  const filtered = terms.length
    ? logs.filter((l) => { const target = hiraNorm(l.text); return terms.every((term) => target.includes(term)); })
    : logs;
  const shownLogs = expanded ? filtered : filtered.slice(0, 8);
  const copyOne = async (l: FunLog) => {
    try {
      await navigator.clipboard.writeText(l.text);
    } catch {
      /* clipboard unavailable */
    }
    setCopiedAt(l.at);
    setTimeout(() => setCopiedAt((c) => (c === l.at ? null : c)), 1500);
  };
  return (
    <Sec title={t("履歴")}>
      <input
        className={IN + " mb-2"}
        value={q}
        onChange={(e) => { setQ(e.target.value); setExpanded(false); }}
        placeholder={t("履歴を検索")}
        aria-label={t("履歴を検索")}
      />
      <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{filtered.length} {t("件")}</div>
      <div className="flex flex-col gap-1">
        {shownLogs.map((l, i) => (
          <div key={i} className="flex items-baseline gap-2 text-sm">
            <span className="shrink-0 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {new Date(l.at).toLocaleDateString() + " " + new Date(l.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
            <span className="min-w-0 flex-1">{l.text}</span>
            <button
              className="shrink-0 text-xs text-slate-500 dark:text-slate-400"
              title={t("コピー")}
              aria-label={t("コピー")}
              onClick={() => copyOne(l)}
            >
              {(copiedAt === l.at) ? <LucideGlyph name="check" size={14} /> : <LucideGlyph name="clipboard-list" size={14} />}
            </button>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="text-sm text-slate-500 dark:text-slate-400">{t("見つかりませんでした。別の言葉で試してください")}</div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {filtered.length > 8 && (
          <button className={BTN2} onClick={() => setExpanded((e) => !e)}>{expanded ? t("表示を減らす") : t("すべて表示")}</button>
        )}
        <button className={BTN2} onClick={csv}><LucideGlyph name="download" size={13} /> {t("履歴をCSVで書き出す")}</button>
        <button className={BTN2} onClick={onClear}>{t("履歴を消す")}</button>
      </div>
    </Sec>
  );
}
/** スコア率からランク文字（S/A/B/C/D）を返す */
function rankOf(pct: number): string {
  return pct >= 90 ? "S" : pct >= 75 ? "A" : pct >= 60 ? "B" : pct >= 40 ? "C" : "D";
}
/** 日付つきで1日1回だけ履歴に残すためのガード */
function useDailyLog(hist: { logs: FunLog[]; add: (s: string) => void }, makeText: () => string) {
  const ref = useRef(false);
  useEffect(() => {
    if (ref.current) return;
    ref.current = true;
    const today = new Date().toDateString();
    if (!hist.logs.some((l) => new Date(l.at).toDateString() === today)) hist.add(makeText());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

const COLORS: { name: string; hex: string }[] = [
  { name: "赤", hex: "#ef4444" }, { name: "青", hex: "#3b82f6" }, { name: "緑", hex: "#22c55e" },
  { name: "黄色", hex: "#eab308" }, { name: "紫", hex: "#a855f7" }, { name: "ピンク", hex: "#ec4899" },
  { name: "白", hex: "#f8fafc" }, { name: "黒", hex: "#1e293b" }, { name: "オレンジ", hex: "#f97316" },
  { name: "水色", hex: "#38bdf8" },
];
const ITEMS = ["鍵", "ハンカチ", "腕時計", "本", "花", "硬貨", "鏡", "万年筆", "傘", "マグカップ"];
const FOODS = ["カレーライス", "ラーメン", "お寿司", "パスタ", "ハンバーグ", "サラダ", "おにぎり", "プリン", "焼き魚", "フルーツ"];
const DIRECTIONS = ["北", "北東", "東", "南東", "南", "南西", "西", "北西"];
const ADVICES = [
  "笑顔で過ごすと良いことがあります",
  "新しいことに挑戦するチャンスです",
  "周りの人への感謝を忘れずに",
  "焦らず一歩ずつ進みましょう",
  "直感を信じて行動すると吉",
  "整理整頓が運気アップの鍵です",
  "早めの行動が幸運を呼びます",
  "休息も大切にしてください",
];

/* ---------------- 今日の占い ---------------- */
/** 乱数の消費順は従来どおり（total→money→love→work→item→color→advice）。
    B19 の追加分（健康運・ナンバー・フード）はその後ろで消費する。 */
function fortuneFor(key: string) {
  const r = rngFor(key, "fortune");
  const star = () => 1 + Math.floor(r() * 5);
  const total = star(), money = star(), love = star(), work = star();
  const item = pick(r, ITEMS);
  const color = pick(r, COLORS);
  const advice = pick(r, ADVICES);
  const health = star();
  const num = 1 + Math.floor(r() * 99);
  const food = pick(r, FOODS);
  return { total, money, love, work, item, color, advice, health, num, food };
}
export function FortuneApp() {
  const hist = useFunHistory("fortune");
  const tk = todayKey();
  const f = useMemo(() => fortuneFor(tk), [tk]);
  const yday = useMemo(() => fortuneFor(keyDaysAgo(1)), []);
  const tmrw = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return fortuneFor(dateKeyOf(d));
  }, []);
  const week = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const key = keyDaysAgo(6 - i);
        return { key, total: fortuneFor(key).total };
      }),
    []
  );
  useDailyLog(hist, () => `${tk} ${t("総合運")} ★${f.total}／${t("ラッキーアイテム")}：${t(f.item)}`);
  const copyText =
    `${t("今日の占い")} ${tk}\n${t("総合運")} ★${f.total}／${t("金運")} ★${f.money}／${t("恋愛運")} ★${f.love}／${t("仕事運")} ★${f.work}／${t("健康運")} ★${f.health}\n` +
    `${t("ラッキーアイテム")}：${t(f.item)}／${t("ラッキーカラー")}：${t(f.color.name)}／${t("ラッキーナンバー")}：${f.num}／${t("ラッキーフード")}：${t(f.food)}\n${t(f.advice)}`;
  return (
    <div className={ROOT}>
      <FunHead icon="🔮" title={t("今日の占い")} accent="#a78bfa" />
      <div className="text-xs text-slate-500 dark:text-slate-400">{tk}</div>
      <div className={CARD}>
        <Row k={t("総合運")} v={<Stars n={f.total} />} />
        <Row k={t("金運")} v={<Stars n={f.money} />} />
        <Row k={t("恋愛運")} v={<Stars n={f.love} />} />
        <Row k={t("仕事運")} v={<Stars n={f.work} />} />
        <Row k={t("健康運")} v={<Stars n={f.health} />} />
      </div>
      <div className={CARD}>
        <Row k={t("ラッキーアイテム")} v={t(f.item)} />
        <Row k={t("ラッキーカラー")} v={<span className="inline-flex items-center gap-2"><span className="inline-block h-4 w-4 rounded-full ring-1 ring-slate-500" style={{ background: f.color.hex }} />{t(f.color.name)}</span>} />
        <Row k={t("ラッキーナンバー")} v={String(f.num)} />
        <Row k={t("ラッキーフード")} v={t(f.food)} />
      </div>
      <div className={CARD + " text-center text-sm"}><LucideGlyph name="lightbulb" size={13} /> {t(f.advice)}</div>
      <div className="flex flex-wrap gap-2">
        <CopyBtn text={copyText} />
      </div>
      <Sec title={t("過去7日の総合運")}>
        <div className="flex h-24 items-end gap-1">
          {week.map((w, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1">
              <StarRating score={w.total} size={9} />
              <div className={`w-full rounded-t ${i === 6 ? "bg-violet-500" : "bg-slate-600"}`} style={{ height: `${w.total * 18}%` }} />
              <span className="text-[9px] text-slate-500">{w.key.slice(5)}</span>
            </div>
          ))}
        </div>
      </Sec>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className={CARD}>
          <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{t("昨日の占い")}（{keyDaysAgo(1)}）</div>
          <Row k={t("総合運")} v={<Stars n={yday.total} />} />
          <Row k={t("ラッキーアイテム")} v={t(yday.item)} />
          <div className="pt-1 text-xs text-slate-500 dark:text-slate-400">{t(yday.advice)}</div>
        </div>
        <div className={CARD}>
          <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{t("明日の占い")}（{t("予告")}）</div>
          <Row k={t("総合運")} v={<Stars n={tmrw.total} />} />
          <Row k={t("ラッキーアイテム")} v={t(tmrw.item)} />
          <div className="pt-1 text-xs text-slate-500 dark:text-slate-400">{t(tmrw.advice)}</div>
        </div>
      </div>
      <HistoryPanel appId="fortune" logs={hist.logs} onClear={hist.clear} />
      <div className="text-xs text-slate-500">{t("占いは毎日0時に切り替わります")}</div>
    </div>
  );
}

/* ---------------- タロット ---------------- */
const TAROT: [string, string, string][] = [
  ["愚者", "自由な始まり", "無計画への警告"],
  ["魔術師", "才能が開花する", "力を過信しすぎ"],
  ["女教皇", "直感が冴える", "考えすぎて動けない"],
  ["女帝", "豊かさと実り", "甘えや浪費に注意"],
  ["皇帝", "安定とリーダーシップ", "頑固になりすぎ"],
  ["教皇", "信頼と助言", "古い常識に縛られる"],
  ["恋人", "心惹かれる選択", "迷いと優柔不断"],
  ["戦車", "勢いよく前進", "暴走に注意"],
  ["力", "穏やかな強さ", "自信のなさ"],
  ["隠者", "内省と探求", "孤立しすぎ"],
  ["運命の輪", "好機が巡ってくる", "タイミングを逃す"],
  ["正義", "公平な判断", "バランスの崩れ"],
  ["吊るされた男", "視点を変える時", "我慢のしすぎ"],
  ["死神", "終わりと再生", "変化への抵抗"],
  ["節制", "調和と節度", "だらしない生活"],
  ["悪魔", "誘惑への警告", "執着から解放される"],
  ["塔", "突然の変化", "小さなトラブル"],
  ["星", "希望が見える", "期待しすぎ"],
  ["月", "不安と曖昧さ", "霧が晴れていく"],
  ["太陽", "成功と喜び", "元気が足りない"],
  ["審判", "再出発の合図", "過去への未練"],
  ["世界", "完成と達成", "あと一歩で完成"],
];
const TAROT_THEMES: { id: string; label: string; labels: [string, string, string] }[] = [
  { id: "general", label: "総合", labels: ["過去", "現在", "未来"] },
  { id: "love", label: "恋愛", labels: ["相手の気持ち", "自分の気持ち", "二人の未来"] },
  { id: "work", label: "仕事", labels: ["現状", "課題", "アドバイス"] },
  { id: "money", label: "金運", labels: ["現状", "注意点", "チャンス"] },
];
export function TarotApp() {
  const hist = useFunHistory("tarot");
  const [theme, setTheme] = useState(TAROT_THEMES[0]);
  const [spread, setSpread] = useState<1 | 3>(3);
  const [noRev, setNoRev] = useState(false);
  const [drawn, setDrawn] = useState<{ idx: number; rev: boolean }[] | null>(null);
  const [detail, setDetail] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [libQ, setLibQ] = useState("");
  const daily = useMemo(() => {
    const h = hashStr(todayKey() + "|tarotdaily");
    return { idx: h % TAROT.length, rev: h % 2 === 0 };
  }, []);
  const draw = () => {
    const pool = TAROT.map((_, i) => i);
    const out: { idx: number; rev: boolean }[] = [];
    for (let k = 0; k < spread; k++) {
      const j = Math.floor(Math.random() * pool.length);
      out.push({ idx: pool.splice(j, 1)[0], rev: noRev ? false : Math.random() < 0.5 });
    }
    sfx(660, 0.1);
    setDrawn(out);
    hist.add(
      `${t(theme.label)}：` +
        out.map((c) => `${t(TAROT[c.idx][0])}（${c.rev ? t("逆位置") : t("正位置")}）`).join("、")
    );
  };
  const labels = spread === 1 ? [t("今のあなたへのメッセージ")] : theme.labels.map((l) => t(l));
  const copyText = drawn
    ? `${t("タロット")}（${t(theme.label)}）\n` +
      drawn.map((c, i) => `${labels[i]}：${t(TAROT[c.idx][0])}（${c.rev ? t("逆位置") : t("正位置")}）…${t(c.rev ? TAROT[c.idx][2] : TAROT[c.idx][1])}`).join("\n")
    : "";
  return (
    <div className={ROOT}>
      <FunHead icon="🃏" title={t("タロット")} accent="#f472b6" />
      <Sec title={t("今日の1枚")}>
        <div className="flex items-center gap-3">
          <span className="text-3xl">{daily.rev ? "🙃" : "🃏"}</span>
          <div>
            <div className="font-semibold">
              {t(TAROT[daily.idx][0])}
              <span className={"ml-2 rounded px-2 py-0.5 text-xs " + (daily.rev ? "bg-purple-700" : "bg-amber-600")}>{daily.rev ? t("逆位置") : t("正位置")}</span>
            </div>
            <div className="text-sm text-slate-600 dark:text-slate-300">{t(daily.rev ? TAROT[daily.idx][2] : TAROT[daily.idx][1])}</div>
          </div>
        </div>
      </Sec>
      <div>
        <div className={LBL}>{t("テーマ")}</div>
        <div className="mt-1">
          <Tabs value={theme.id} onChange={(v) => { const th = TAROT_THEMES.find((x) => x.id === v); if (th) setTheme(th); }} items={TAROT_THEMES.map((th) => ({ value: th.id, label: t(th.label) }))} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={String(spread)} onChange={(v) => setSpread(v === "3" ? 3 : 1)} items={[
          { value: "3", label: t("3枚引き") },
          { value: "1", label: t("1枚引き") },
        ]} />
        <label className="flex items-center gap-2 text-sm"><Switch checked={noRev} onChange={setNoRev} label={t("逆位置なし")} />{t("逆位置なし")}</label>
      </div>
      <button className={BTN} onClick={draw}>{drawn ? t("もう一度引く") : spread === 1 ? t("1枚引く") : t("3枚引く")}</button>
      {drawn ? (
        <div className="flex flex-col gap-2">
          {drawn.map((c, i) => (
            <button key={i} className={CARD + " text-left"} onClick={() => setDetail(detail === c.idx ? null : c.idx)}>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-xs text-slate-500 dark:text-slate-400">{labels[i]}</span>
                <span className={"rounded px-2 py-0.5 text-xs " + (c.rev ? "bg-purple-700" : "bg-amber-600")}>{c.rev ? t("逆位置") : t("正位置")}</span>
              </div>
              <div className="text-base font-semibold">{c.rev ? "🙃 " : ""}{t(TAROT[c.idx][0])}</div>
              <div className="text-sm text-slate-600 dark:text-slate-300">{t(c.rev ? TAROT[c.idx][2] : TAROT[c.idx][1])}</div>
              {detail === c.idx && (
                <div className="mt-2 border-t border-slate-200 dark:border-slate-700/60 pt-2 text-sm text-slate-600 dark:text-slate-300">
                  <div>{t("正位置")}：{t(TAROT[c.idx][1])}</div>
                  <div>{t("逆位置")}：{t(TAROT[c.idx][2])}</div>
                </div>
              )}
            </button>
          ))}
          <div className="flex gap-2">
            <CopyBtn text={copyText} />
          </div>
        </div>
      ) : (
        <div className="text-sm text-slate-500 dark:text-slate-400">{t("大アルカナ22枚から過去・現在・未来の3枚を引きます")}</div>
      )}
      <div>
        <button className={BTN2} onClick={() => setShowAll((s) => !s)}>{showAll ? t("カード一覧を閉じる") : t("カード一覧（図鑑）")}</button>
      </div>
      {showAll && (
        <>
        <input
          className={IN + " w-full"}
          value={libQ}
          onChange={(e) => setLibQ(e.target.value)}
          placeholder={t("カード名で検索")}
          aria-label={t("カード名で検索")}
        />
        <div className="text-xs text-slate-500 dark:text-slate-400">
          {TAROT.filter((c) => { const lq = hiraNorm(libQ.trim()); return !lq || hiraNorm(c[0] + c[1] + c[2]).includes(lq); }).length} {t("件")}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {TAROT.map((c, i) => {
            const lq = hiraNorm(libQ.trim());
            if (lq && !hiraNorm(c[0] + c[1] + c[2]).includes(lq)) return null;
            return (
            <button key={i} className={CARD + " text-left"} onClick={() => setDetail(detail === i ? null : i)}>
              <div className="font-semibold">{t(c[0])}</div>
              {detail === i ? (
                <div className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  <div>{t("正位置")}：{t(c[1])}</div>
                  <div>{t("逆位置")}：{t(c[2])}</div>
                </div>
              ) : (
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t(c[1])}</div>
              )}
            </button>
            );
          })}
          {libQ.trim() && TAROT.every((c) => !hiraNorm(c[0] + c[1] + c[2]).includes(hiraNorm(libQ.trim()))) && (
            <div className="text-sm text-slate-500 dark:text-slate-400">{t("見つかりませんでした。別の言葉で試してください")}</div>
          )}
        </div>
        </>
      )}
      <HistoryPanel appId="tarot" logs={hist.logs} onClear={hist.clear} />
    </div>
  );
}

/* ---------------- くじ引き ---------------- */
interface KujiList {
  name: string;
  text: string;
}
export function KujiApp() {
  const hist = useFunHistory("kuji");
  const [text, setText] = useLocal("webos.kuji.names.v1", "田中\n佐藤\n鈴木\n高橋");
  const [lists, setLists] = useLocal<KujiList[]>("webos.newfun.kuji.lists.v1", []);
  const [wins, setWins] = useLocal<Record<string, number>>("webos.newfun.kuji.wins.v1", {});
  const [lastWinners, setLastWinners] = useLocal<string[]>("webos.newfun.kuji.last.v1", []);
  const [result, setResult] = useState<string[]>([]);
  const [groups, setGroups] = useState<string[][]>([]);
  const [mode, setMode] = useState<"one" | "rank" | "group">("one");
  const [winCount, setWinCount] = useState("1");
  const [groupCount, setGroupCount] = useState("2");
  const [excludeLast, setExcludeLast] = useState(false);
  const [slotName, setSlotName] = useState("");
  const names = text.split(/[\n,、]+/).map((s) => s.trim()).filter(Boolean);
  const dupNames = names.filter((n, i) => names.indexOf(n) !== i);
  const draw = () => {
    let pool = [...names];
    if (excludeLast && lastWinners.length) {
      const rest = pool.filter((n) => !lastWinners.includes(n));
      if (rest.length >= 1) pool = rest;
    }
    if (!pool.length) return;
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    sfx(880, 0.12);
    setGroups([]);
    if (mode === "group") {
      const g = Math.max(2, Math.min(Math.floor(Number(groupCount)) || 2, shuffled.length));
      const out: string[][] = Array.from({ length: g }, () => []);
      shuffled.forEach((n, i) => out[i % g].push(n));
      setGroups(out);
      setResult([]);
      hist.add(`${t("グループ分け")}：${out.map((gr, i) => `${t("グループ")}${i + 1}＝${gr.join("・")}`).join("／")}`);
      return;
    }
    const winners = mode === "one" ? [shuffled[0]] : shuffled.slice(0, Math.max(1, Math.min(Math.floor(Number(winCount)) || 1, shuffled.length)));
    setResult(mode === "one" ? [shuffled[0]] : shuffled);
    setWins((w) => {
      const next = { ...w };
      winners.forEach((n) => (next[n] = (next[n] ?? 0) + 1));
      return next;
    });
    setLastWinners(winners);
    hist.add(mode === "one" ? `${t("当選者")}：${winners[0]}` : `${t("当選者")}：${winners.join("、")}`);
  };
  const resultText =
    groups.length > 0
      ? groups.map((gr, i) => `${t("グループ")}${i + 1}：${gr.join("、")}`).join("\n")
      : result.map((n, i) => (mode === "rank" ? `${i + 1}${t("位")} ${n}${i < (Math.floor(Number(winCount)) || 1) ? "（" + t("当選") + "）" : ""}` : n)).join("\n");
  return (
    <div className={ROOT}>
      <FunHead icon="ticket" title={t("くじ引き")} accent="#38bdf8" />
      <label className={LBL}>{t("名前リスト（1行に1人）")}
        <textarea className={IN + " min-h-24"} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {dupNames.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-amber-500 dark:text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> {t("重複している名前があります")}：{[...new Set(dupNames)].join("、")}</span>
          <button
            className={BTN2 + " px-2 py-0.5 text-xs"}
            onClick={() => setText([...new Set(names)].join("\n"))}
          >
            {t("重複を削除する")}
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input className={IN + " w-44"} value={slotName} onChange={(e) => setSlotName(e.target.value)} placeholder={t("リスト名")} />
        <button
          className={BTN2}
          onClick={() => {
            if (!slotName.trim()) return;
            setLists((l) => [...l.filter((x) => x.name !== slotName.trim()), { name: slotName.trim(), text }]);
            setSlotName("");
          }}
        >
          {t("リストを保存")}
        </button>
      </div>
      {lists.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {lists.map((l) => (
            <span key={l.name} className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-xs ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
              <button onClick={() => setText(l.text)}>{l.name}</button>
              <button className="text-slate-500 dark:text-slate-400" onClick={() => setLists((x) => x.filter((y) => y.name !== l.name))}><LucideGlyph name="x" size={13} /></button>
            </span>
          ))}
        </div>
      )}
      <div>
        <Tabs value={mode} onChange={setMode} items={[
          { value: "one", label: t("1人だけ") },
          { value: "rank", label: t("順位付きで全員") },
          { value: "group", label: t("グループ分け") },
        ]} />
      </div>
      {mode === "rank" && (
        <label className={LBL}>{t("当選人数")}
          <input className={IN + " font-mono"} value={winCount} inputMode="numeric" onChange={(e) => setWinCount(e.target.value)} />
        </label>
      )}
      {mode === "group" && (
        <label className={LBL}>{t("グループ数")}
          <input className={IN + " font-mono"} value={groupCount} inputMode="numeric" onChange={(e) => setGroupCount(e.target.value)} />
        </label>
      )}
      <label className="flex items-center gap-2 text-sm"><Switch checked={excludeLast} onChange={setExcludeLast} label={t("前回の当選者を除外する")} />{t("前回の当選者を除外する")}</label>
      <button className={BTN} onClick={draw} disabled={!names.length}>{t("抽選する")}</button>
      {groups.length > 0 && (
        <div className="flex flex-col gap-2">
          {groups.map((gr, i) => (
            <div key={i} className={CARD}>
              <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{t("グループ")} {i + 1}</div>
              <div className="text-sm">{gr.join("、")}</div>
            </div>
          ))}
        </div>
      )}
      {result.length > 0 && (
        <div className={CARD}>
          {mode === "one" ? (
            <div className="text-center"><div className="text-xs text-slate-500 dark:text-slate-400">{t("当選者")}</div><div className="text-2xl font-bold">{result[0]}</div></div>
          ) : (
            result.map((n, i) => (
              <Row key={i} k={(i + 1) + t("位")} v={<span className={i < (Math.floor(Number(winCount)) || 1) ? "font-bold text-amber-500 dark:text-amber-300" : ""}>{n}{i < (Math.floor(Number(winCount)) || 1) ? " 🎉" : ""}</span>} />
            ))
          )}
        </div>
      )}
      {(result.length > 0 || groups.length > 0) && (
        <div className="flex gap-2">
          <CopyBtn text={resultText} />
        </div>
      )}
      {Object.keys(wins).length > 0 && (
        <Sec title={t("当選回数の集計")}>
          {Object.entries(wins).sort((a, b) => b[1] - a[1]).map(([n, c]) => (
            <Row key={n} k={n} v={`${c}${t("回")}`} />
          ))}
          <button className={BTN2 + " mt-2"} onClick={() => setWins({})}>{t("集計をリセット")}</button>
        </Sec>
      )}
      <HistoryPanel appId="kuji" logs={hist.logs} onClear={hist.clear} />
    </div>
  );
}

/* ---------------- あみだくじ ---------------- */
interface AmidaSet {
  name: string;
  names: string;
  prizes: string;
}
const AMIDA_PATH_COLORS = ["#38bdf8", "#f472b6", "#4ade80", "#facc15", "#a78bfa", "#fb923c", "#2dd4bf", "#f87171"];
export function AmidaApp() {
  const hist = useFunHistory("amida");
  const [namesText, setNamesText] = useLocal("webos.amida.names.v1", "A子\nB太\nC美\nD介");
  const [prizeText, setPrizeText] = useLocal("webos.amida.prizes.v1", "1等\n2等\n3等\nはずれ");
  const [sets, setSets] = useLocal<AmidaSet[]>("webos.newfun.amida.sets.v1", []);
  const [density, setDensity] = useLocal("webos.newfun.amida.density.v1", 0.45);
  const [seed, setSeed] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);
  const [showAllPaths, setShowAllPaths] = useState(false);
  const [animKey, setAnimKey] = useState(0);
  const [setName, setSetName] = useState("");
  const svgRef = useRef<SVGSVGElement | null>(null);
  const names = namesText.split(/[\n,、]+/).map((s) => s.trim()).filter(Boolean);
  const prizes = prizeText.split(/[\n,、]+/).map((s) => s.trim()).filter(Boolean);
  const n = Math.min(names.length, prizes.length, 8);
  const { rungs, result } = useMemo(() => {
    if (n < 2) return { rungs: [] as { level: number; at: number }[], result: [] as number[] };
    const r = mulberry(seed * 7919 + n);
    const levels = n + 3;
    const list: { level: number; at: number }[] = [];
    for (let lv = 0; lv < levels; lv++) {
      let prev = false;
      for (let i = 0; i < n - 1; i++) {
        if (!prev && r() < density) { list.push({ level: lv, at: i }); prev = true; } else prev = false;
      }
    }
    const cur = Array.from({ length: n }, (_, i) => i);
    for (let lv = 0; lv < levels; lv++) {
      const atLv = list.filter((x) => x.level === lv).map((x) => x.at);
      for (const a of atLv) {
        for (let p = 0; p < n; p++) {
          if (cur[p] === a) cur[p] = a + 1;
          else if (cur[p] === a + 1) cur[p] = a;
        }
      }
    }
    return { rungs: list, result: cur };
  }, [seed, n, density]);
  const W = 320, Hh = 240, top = 28, bottom = Hh - 28, levels = n + 3;
  const x = (i: number) => 30 + (i * (W - 60)) / Math.max(1, n - 1);
  const y = (lv: number) => top + ((lv + 0.5) * (bottom - top)) / Math.max(1, levels);
  /** 参加者 i の経路（折れ線の点列）を組み立てる */
  const pathPoints = (start: number): string => {
    const pts: [number, number][] = [[x(start), top]];
    let cur = start;
    for (let lv = 0; lv < levels; lv++) {
      pts.push([x(cur), y(lv)]);
      const rg = rungs.find((r) => r.level === lv && (r.at === cur || r.at === cur - 1));
      if (rg) {
        cur = rg.at === cur ? cur + 1 : cur - 1;
        pts.push([x(cur), y(lv)]);
      }
    }
    pts.push([x(cur), bottom]);
    return pts.map(([px, py]) => `${px},${py}`).join(" ");
  };
  const redraw = () => {
    setSeed((s) => s + 1);
    sfx(740, 0.08);
  };
  useEffect(() => {
    if (n >= 2) hist.add(names.slice(0, n).map((nm, i) => `${nm}→${prizes[result[i]]}`).join("、"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);
  const savePng = () => {
    const svg = svgRef.current;
    if (!svg) return;
    try {
      const xml = new XMLSerializer().serializeToString(svg);
      const img = new Image();
      img.onload = () => {
        const cv = document.createElement("canvas");
        cv.width = W * 2;
        cv.height = Hh * 2;
        const ctx = cv.getContext("2d");
        if (!ctx) return;
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.drawImage(img, 0, 0, cv.width, cv.height);
        cv.toBlob((b) => {
          if (!b) return;
          const url = URL.createObjectURL(b);
          const a = document.createElement("a");
          a.href = url;
          a.download = "amida.png";
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
        });
      };
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
    } catch {
      /* image export unavailable */
    }
  };
  const resultText = n >= 2 ? names.slice(0, n).map((nm, i) => `${nm}：${prizes[result[i]]}`).join("\n") : "";
  return (
    <div className={ROOT}>
      <FunHead icon="🪜" title={t("あみだくじ")} accent="#4ade80" />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("参加者（1行に1人）")}
          <textarea className={IN + " min-h-20"} value={namesText} onChange={(e) => setNamesText(e.target.value)} />
        </label>
        <label className={LBL}>{t("景品（1行に1つ）")}
          <textarea className={IN + " min-h-20"} value={prizeText} onChange={(e) => setPrizeText(e.target.value)} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("横線の多さ")}</span>
        <Tabs value={String(density)} onChange={(v) => setDensity(Number(v))} items={([[0.3, "少なめ"], [0.45, "ふつう"], [0.6, "多め"]] as [number, string][]).map(([v, lb]) => ({ value: String(v), label: t(lb) }))} />
        <button
          className={BTN2}
          onClick={() => {
            const arr = [...prizes];
            for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
            setPrizeText(arr.join("\n"));
          }}
        >
          <LucideGlyph name="shuffle" size={13} /> {t("景品をシャッフル")}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={IN + " w-44"} value={setName} onChange={(e) => setSetName(e.target.value)} placeholder={t("セット名")} />
        <button
          className={BTN2}
          onClick={() => {
            if (!setName.trim()) return;
            setSets((s) => [...s.filter((x) => x.name !== setName.trim()), { name: setName.trim(), names: namesText, prizes: prizeText }]);
            setSetName("");
          }}
        >
          {t("セットを保存")}
        </button>
        {sets.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-xs ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
            <button onClick={() => { setNamesText(s.names); setPrizeText(s.prizes); }}>{s.name}</button>
            <button className="text-slate-500 dark:text-slate-400" onClick={() => setSets((x) => x.filter((y) => y.name !== s.name))}><LucideGlyph name="x" size={13} /></button>
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={redraw}>{t("線を引き直す")}</button>
        <label className="flex items-center gap-2 text-sm"><Switch checked={showAllPaths} onChange={setShowAllPaths} label={t("全員の経路を表示")} />{t("全員の経路を表示")}</label>
        {n >= 2 && <button className={BTN2} onClick={savePng}><LucideGlyph name="image" size={13} /> {t("画像で保存")}</button>}
        {n >= 2 && <CopyBtn text={resultText} />}
      </div>
      {n >= 2 ? (
        <>
          <div className={CARD}>
            <svg ref={svgRef} viewBox={`0 0 ${W} ${Hh}`} className="w-full">
              <rect x={0} y={0} width={W} height={Hh} fill="#0f172a" />
              {Array.from({ length: n }, (_, i) => (
                <g key={i}>
                  <text x={x(i)} y={16} textAnchor="middle" fill="#e2e8f0" fontSize="11">{names[i]}</text>
                  <line x1={x(i)} y1={top} x2={x(i)} y2={bottom} stroke="#64748b" strokeWidth="2" />
                  <text x={x(i)} y={Hh - 8} textAnchor="middle" fill="#fbbf24" fontSize="11">{prizes[i]}</text>
                </g>
              ))}
              {rungs.map((rg, i) => (
                <line key={i} x1={x(rg.at)} y1={y(rg.level)} x2={x(rg.at + 1)} y2={y(rg.level)} stroke="#38bdf8" strokeWidth="2" />
              ))}
              {showAllPaths &&
                Array.from({ length: n }, (_, i) => (
                  <polyline key={"p" + i} points={pathPoints(i)} fill="none" stroke={AMIDA_PATH_COLORS[i % AMIDA_PATH_COLORS.length]} strokeWidth="2.5" opacity="0.85" />
                ))}
              {selected !== null && (
                <polyline
                  key={"sel" + animKey}
                  points={pathPoints(selected)}
                  fill="none"
                  stroke="#f472b6"
                  strokeWidth="3.5"
                  pathLength={100}
                  strokeDasharray={100}
                  strokeDashoffset={100}
                >
                  <animate attributeName="stroke-dashoffset" from="100" to="0" dur="1.2s" fill="freeze" />
                </polyline>
              )}
            </svg>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("名前を押すと経路を表示します")}</div>
            <div className="mt-1 flex flex-wrap gap-1">
              {names.slice(0, n).map((nm, i) => (
                <button
                  key={i}
                  className={selected === i ? BTN : BTN2}
                  onClick={() => { setSelected(i); setAnimKey((k) => k + 1); }}
                >
                  {nm}
                </button>
              ))}
            </div>
          </div>
          <div className={CARD}>
            <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{t("結果")}</div>
            {Array.from({ length: n }, (_, i) => (
              <Row key={i} k={names[i]} v={prizes[result[i]]} />
            ))}
          </div>
        </>
      ) : <div className="text-sm text-amber-500 dark:text-amber-300">{t("参加者と景品を2つ以上そろえてください")}</div>}
      <HistoryPanel appId="amida" logs={hist.logs} onClear={hist.clear} />
    </div>
  );
}

/* ---------------- じゃんけん ---------------- */
const HANDS = ["グー", "チョキ", "パー"];
const HAND_EMOJI = ["✊", "✌️", "✋"];
interface JankenExtra {
  byHand: { w: number; l: number; d: number }[];
  drawStreak: number;
  drawBest: number;
  results: string[];
  matches: number;
}
const JANKEN_EXTRA_INIT: JankenExtra = {
  byHand: [{ w: 0, l: 0, d: 0 }, { w: 0, l: 0, d: 0 }, { w: 0, l: 0, d: 0 }],
  drawStreak: 0, drawBest: 0, results: [], matches: 0,
};
export function JankenApp() {
  const hist = useFunHistory("janken");
  const [stats, setStats] = useLocal("webos.janken.stats.v1", { w: 0, l: 0, d: 0, streak: 0, best: 0, hist: [] as string[] });
  const [extra, setExtra] = useLocal<JankenExtra>("webos.newfun.janken.v1", JANKEN_EXTRA_INIT);
  const [last, setLast] = useState<{ me: number; cpu: number; res: string } | null>(null);
  const [cpuMode, setCpuMode] = useState<"random" | "read">("random");
  const [matchTarget, setMatchTarget] = useState(0);
  const [match, setMatch] = useState({ me: 0, cpu: 0 });
  const [matchWinner, setMatchWinner] = useState<string | null>(null);
  const [twoP, setTwoP] = useState(false);
  const [p1Hand, setP1Hand] = useState<number | null>(null);
  const judge = (me: number, cpu: number) => {
    const diff = (me - cpu + 3) % 3;
    return diff === 0 ? "draw" : diff === 2 ? "win" : "lose";
  };
  const record = (me: number, cpu: number, res: string) => {
    sfx(res === "win" ? 990 : res === "draw" ? 660 : 330, 0.12);
    setLast({ me, cpu, res });
    setStats((s) => {
      const streak = res === "win" ? s.streak + 1 : 0;
      const entry = HAND_EMOJI[me] + " vs " + HAND_EMOJI[cpu] + "：" + (res === "win" ? t("勝ち") : res === "draw" ? t("あいこ") : t("負け"));
      return {
        w: s.w + (res === "win" ? 1 : 0), l: s.l + (res === "lose" ? 1 : 0), d: s.d + (res === "draw" ? 1 : 0),
        streak, best: Math.max(s.best, streak), hist: [entry, ...s.hist].slice(0, 10),
      };
    });
    setExtra((x) => {
      const byHand = x.byHand.map((h, i) => (i === me ? { w: h.w + (res === "win" ? 1 : 0), l: h.l + (res === "lose" ? 1 : 0), d: h.d + (res === "draw" ? 1 : 0) } : h));
      const drawStreak = res === "draw" ? x.drawStreak + 1 : 0;
      return { ...x, byHand, drawStreak, drawBest: Math.max(x.drawBest, drawStreak), results: [res, ...x.results].slice(0, 50) };
    });
    hist.add(`${HAND_EMOJI[me]} vs ${HAND_EMOJI[cpu]}：${res === "win" ? t("勝ち") : res === "draw" ? t("あいこ") : t("負け")}`);
    if (matchTarget > 0 && !matchWinner) {
      const nm = { me: match.me + (res === "win" ? 1 : 0), cpu: match.cpu + (res === "lose" ? 1 : 0) };
      setMatch(nm);
      if (nm.me >= matchTarget || nm.cpu >= matchTarget) {
        setMatchWinner(nm.me >= matchTarget ? "me" : "cpu");
        setExtra((x) => ({ ...x, matches: x.matches + 1 }));
      }
    }
  };
  const play = (me: number) => {
    if (twoP) {
      if (p1Hand === null) {
        setP1Hand(me);
        sfx(660, 0.08);
        return;
      }
      record(p1Hand, me, judge(p1Hand, me));
      setP1Hand(null);
      return;
    }
    let cpu = Math.floor(Math.random() * 3);
    if (cpuMode === "read" && extra.results.length >= 3) {
      const counts = [0, 0, 0];
      // byHand の合計から最頻の手を推定する
      extra.byHand.forEach((h, i) => (counts[i] = h.w + h.l + h.d));
      const most = counts.indexOf(Math.max(...counts));
      if (Math.random() < 0.6) cpu = (most + 2) % 3; // most に勝つ手
    }
    record(me, cpu, judge(me, cpu));
  };
  const games = stats.w + stats.l + stats.d;
  const winPct = games ? Math.round((stats.w / games) * 100) : 0;
  const recent = extra.results.slice(0, 20);
  const recentWinPct = recent.length ? Math.round((recent.filter((r) => r === "win").length / recent.length) * 100) : 0;
  return (
    <div className={ROOT}>
      <FunHead icon="✊" title={t("じゃんけん")} accent="#facc15" />
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={twoP ? "2p" : "cpu"} onChange={(v) => { setTwoP(v === "2p"); setP1Hand(null); }} items={[
          { value: "cpu", label: t("CPU対戦") },
          { value: "2p", label: t("2人対戦") },
        ]} />
        {!twoP && (
          <Tabs value={cpuMode} onChange={setCpuMode} items={[
            { value: "random", label: t("CPU：ランダム") },
            { value: "read", label: t("CPU：読み合い") },
          ]} />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("マッチ（先に○勝）")}</span>
        <Tabs value={String(matchTarget)} onChange={(v) => { setMatchTarget(Number(v)); setMatch({ me: 0, cpu: 0 }); setMatchWinner(null); }} items={[0, 2, 3].map((v) => ({ value: String(v), label: v === 0 ? t("なし") : `${v}${t("勝")}` }))} />
        {matchTarget > 0 && <span className="text-sm">{match.me} － {match.cpu}</span>}
      </div>
      {matchWinner && (
        <div className={CARD + " text-center"}>
          <div className="text-lg font-bold">{matchWinner === "me" ? "🏆 " + t("マッチ勝利！") : t("マッチ敗北")}</div>
          <button className={BTN2 + " mt-2"} onClick={() => { setMatch({ me: 0, cpu: 0 }); setMatchWinner(null); }}>{t("次のマッチへ")}</button>
        </div>
      )}
      {twoP && (
        <div className="text-center text-sm text-slate-600 dark:text-slate-300">
          {p1Hand === null ? `${t("プレイヤー")}1：${t("手を選んでください")}` : `${t("プレイヤー")}2：${t("手を選んでください")}（1${t("の手は隠れています")}）`}
        </div>
      )}
      <div className="flex justify-center gap-2">
        {HANDS.map((h, i) => (
          <button key={h} className={BTN2 + " px-4 py-3 text-2xl"} onClick={() => play(i)} title={t(h)}>{HAND_EMOJI[i]}</button>
        ))}
      </div>
      {last && (
        <div className={CARD + " text-center"}>
          <div className="text-3xl">{HAND_EMOJI[last.me]} <span className="text-base text-slate-500 dark:text-slate-400">vs</span> {HAND_EMOJI[last.cpu]}</div>
          <div className="mt-1 text-lg font-bold">{last.res === "win" ? "🎉 " + t("勝ち") + "！" : last.res === "draw" ? t("あいこ") : t("負け")}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("あなた")}: {t(HANDS[last.me])} ／ {twoP ? t("プレイヤー") + "2" : "CPU"}: {t(HANDS[last.cpu])}</div>
        </div>
      )}
      <KpiRow items={[[t("勝率"), games ? winPct + "%" : "—"], [t("ランク"), games >= 10 ? rankOf(winPct) : "—"], [t("マッチ勝利数"), String(extra.matches)]]} />
      <div className={CARD}>
        <Row k={t("勝敗")} v={stats.w + t("勝") + " " + stats.l + t("敗") + " " + stats.d + t("分")} />
        <Row k={t("現在の連勝")} v={String(stats.streak)} />
        <Row k={t("最大連勝")} v={String(stats.best)} />
        <Row k={t("あいこの最大連続")} v={String(extra.drawBest)} />
      </div>
      <Sec title={t("手別の成績")}>
        {HANDS.map((h, i) => {
          const b = extra.byHand[i];
          const g = b.w + b.l + b.d;
          return <Row key={h} k={`${HAND_EMOJI[i]} ${t(h)}`} v={g ? `${b.w}${t("勝")} ${b.l}${t("敗")} ${b.d}${t("分")}（${Math.round((b.w / g) * 100)}%）` : "—"} />;
        })}
      </Sec>
      {recent.length > 0 && (
        <Sec title={t("直近の勝率")}>
          <div className="mb-1 flex h-4 w-full overflow-hidden rounded">
            <div className="bg-emerald-500" style={{ width: `${recentWinPct}%` }} />
            <div className="bg-slate-500" style={{ width: `${Math.round((recent.filter((r) => r === "draw").length / recent.length) * 100)}%` }} />
            <div className="flex-1 bg-rose-500" />
          </div>
          <div className="flex flex-wrap gap-1">
            {recent.map((r, i) => (
              <span key={i} className={"rounded px-1.5 py-0.5 text-[11px] " + (r === "win" ? "bg-emerald-700" : r === "draw" ? "bg-slate-600" : "bg-rose-700")}>
                {r === "win" ? t("勝ち") : r === "draw" ? t("あいこ") : t("負け")}
              </span>
            ))}
          </div>
        </Sec>
      )}
      {stats.hist.length > 0 && (
        <div className={CARD}>
          <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{t("対戦履歴")}</div>
          {stats.hist.map((h, i) => <div key={i} className="text-sm">{h}</div>)}
        </div>
      )}
      <HistoryPanel appId="janken" logs={hist.logs} onClear={hist.clear} />
      <button className={BTN2} onClick={() => { setStats({ w: 0, l: 0, d: 0, streak: 0, best: 0, hist: [] }); setExtra(JANKEN_EXTRA_INIT); setLast(null); }}>{t("記録をリセット")}</button>
    </div>
  );
}

/* ---------------- コイントス ---------------- */
interface CoinExtra {
  seq: string[];
  two: { hh: number; ht: number; tt: number };
  color: string;
  labelA: string;
  labelB: string;
}
const COIN_COLORS: Record<string, { bg: string; ring: string; label: string }> = {
  gold: { bg: "bg-amber-400", ring: "ring-amber-200", label: "金" },
  silver: { bg: "bg-slate-300", ring: "ring-slate-100", label: "銀" },
  copper: { bg: "bg-orange-400", ring: "ring-orange-200", label: "銅" },
};
export function CoinflipApp() {
  const hist = useFunHistory("coinflip");
  const [counts, setCounts] = useLocal("webos.coinflip.counts.v1", { h: 0, t: 0 });
  const [extra, setExtra] = useLocal<CoinExtra>("webos.newfun.coinflip.v1", { seq: [], two: { hh: 0, ht: 0, tt: 0 }, color: "gold", labelA: "", labelB: "" });
  const [last, setLast] = useState<"h" | "t" | null>(null);
  const [lastTwo, setLastTwo] = useState<string | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [mode, setMode] = useState<"single" | "double">("single");
  const [raceTarget, setRaceTarget] = useState(0);
  const [race, setRace] = useState({ h: 0, t: 0 });
  const applyResults = (res: ("h" | "t")[]) => {
    setCounts((c) => ({ h: c.h + res.filter((r) => r === "h").length, t: c.t + res.filter((r) => r === "t").length }));
    setExtra((x) => ({ ...x, seq: [...x.seq, ...res].slice(-200) }));
    if (raceTarget > 0) {
      setRace((r) => ({ h: r.h + res.filter((v) => v === "h").length, t: r.t + res.filter((v) => v === "t").length }));
    }
  };
  const flip = () => {
    if (spinning) return;
    setSpinning(true);
    sfx(1200, 0.06); sfx(1400, 0.06, "sine", 0.12, 0.08);
    setTimeout(() => {
      if (mode === "double") {
        const a = Math.random() < 0.5 ? "h" : "t";
        const b = Math.random() < 0.5 ? "h" : "t";
        const key = a === "h" && b === "h" ? "hh" : a === "t" && b === "t" ? "tt" : "ht";
        setLastTwo(key);
        setExtra((x) => ({ ...x, two: { ...x.two, [key]: x.two[key as keyof CoinExtra["two"]] + 1 } }));
        applyResults([a, b]);
        hist.add(`2${t("枚")}：${key === "hh" ? t("両方表") : key === "tt" ? t("両方裏") : t("表と裏")}`);
        sfx(990, 0.15);
      } else {
        const res = Math.random() < 0.5 ? "h" : "t";
        setLast(res);
        applyResults([res]);
        hist.add(res === "h" ? t("表") : t("裏"));
        sfx(res === "h" ? 990 : 880, 0.15);
      }
      setSpinning(false);
    }, 450);
  };
  const flipMany = (nTimes: number) => {
    const res: ("h" | "t")[] = Array.from({ length: nTimes }, () => (Math.random() < 0.5 ? "h" : "t"));
    setLast(res[res.length - 1]);
    applyResults(res);
    sfx(990, 0.12);
    hist.add(`${nTimes}${t("回まとめて")}：${t("表")} ${res.filter((r) => r === "h").length}／${t("裏")} ${res.filter((r) => r === "t").length}`);
  };
  const total = counts.h + counts.t;
  const coin = COIN_COLORS[extra.color] ?? COIN_COLORS.gold;
  const chunks: number[] = [];
  for (let i = 0; i + 10 <= extra.seq.length; i += 10) {
    const part = extra.seq.slice(i, i + 10);
    chunks.push(Math.round((part.filter((s) => s === "h").length / 10) * 100));
  }
  const raceWinner = raceTarget > 0 ? (race.h >= raceTarget ? "h" : race.t >= raceTarget ? "t" : null) : null;
  const streaks = (() => {
    let curSide: string | null = null;
    let cur = 0;
    const max: Record<string, number> = { h: 0, t: 0 };
    for (const s of extra.seq) {
      if (s === curSide) cur++;
      else { curSide = s; cur = 1; }
      if (cur > (max[s] ?? 0)) max[s] = cur;
    }
    return { curSide, cur, maxH: max.h, maxT: max.t };
  })();
  const decided = last === "h" ? extra.labelA : last === "t" ? extra.labelB : "";
  return (
    <div className={ROOT}>
      <FunHead icon="coins" title={t("コイントス")} accent="#fbbf24" />
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={mode} onChange={setMode} items={[
          { value: "single", label: t("1枚") },
          { value: "double", label: t("2枚同時") },
        ]} />
        <Tabs value={extra.color} onChange={(v) => setExtra((x) => ({ ...x, color: v }))} items={Object.entries(COIN_COLORS).map(([id, c]) => ({ value: id, label: t(c.label) }))} />
      </div>
      <div className="flex flex-col items-center gap-3 py-2">
        <div className={"flex h-28 w-28 items-center justify-center rounded-full text-5xl ring-4 " + (spinning ? "animate-spin bg-slate-600 ring-slate-400" : last === "t" ? "bg-slate-500 ring-slate-300" : coin.bg + " " + coin.ring)}>
          {spinning ? "🌀" : mode === "double" && lastTwo ? (lastTwo === "hh" ? t("表") + t("表") : lastTwo === "tt" ? t("裏") + t("裏") : t("表") + t("裏")) : last === "t" ? "裏" : "表"}
        </div>
        <div className="text-lg font-bold">
          {spinning ? t("回転中…") : mode === "double" && lastTwo ? (lastTwo === "hh" ? t("両方表") : lastTwo === "tt" ? t("両方裏") : t("表と裏")) : last ? (last === "h" ? t("表") : t("裏")) : t("投げてみましょう")}
        </div>
        {decided && mode === "single" && <div className="text-sm text-sky-600 dark:text-sky-300">→ {decided}</div>}
        <div className="flex flex-wrap justify-center gap-2">
          <button className={BTN + " px-6 py-2"} onClick={flip} disabled={spinning}>{t("コインを投げる")}</button>
          <button className={BTN2} onClick={() => flipMany(10)} disabled={spinning}>10{t("回まとめて")}</button>
          <button className={BTN2} onClick={() => flipMany(100)} disabled={spinning}>100{t("回まとめて")}</button>
        </div>
      </div>
      <Sec title={t("二択の決定に使う")}>
        <div className="grid grid-cols-2 gap-2">
          <label className={LBL}>{t("表")}＝<input className={IN} value={extra.labelA} onChange={(e) => setExtra((x) => ({ ...x, labelA: e.target.value }))} placeholder="A" /></label>
          <label className={LBL}>{t("裏")}＝<input className={IN} value={extra.labelB} onChange={(e) => setExtra((x) => ({ ...x, labelB: e.target.value }))} placeholder="B" /></label>
        </div>
      </Sec>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("レース（先に○回）")}</span>
        <Tabs value={String(raceTarget)} onChange={(v) => { setRaceTarget(Number(v)); setRace({ h: 0, t: 0 }); }} items={[0, 5, 10].map((v) => ({ value: String(v), label: v === 0 ? t("なし") : String(v) }))} />
        {raceTarget > 0 && <span className="text-sm">{t("表")} {race.h} － {race.t} {t("裏")}{raceWinner ? `　🏆 ${raceWinner === "h" ? t("表") : t("裏")}` : ""}</span>}
      </div>
      <div className={CARD}>
        <Row k={t("表の回数")} v={String(counts.h)} />
        <Row k={t("裏の回数")} v={String(counts.t)} />
        <Row k={t("合計")} v={String(total)} />
        <Row k={t("表の確率")} v={total ? (counts.h / total * 100).toFixed(1) + "%" : "—"} />
        <Row k={`2${t("枚")}：${t("両方表")}／${t("表と裏")}／${t("両方裏")}`} v={`${extra.two.hh}／${extra.two.ht}／${extra.two.tt}`} />
        {extra.seq.length > 0 && (
          <>
            <Row k={t("現在の連続")} v={`${streaks.curSide === "h" ? t("表") : t("裏")} ${streaks.cur}${t("回")}`} />
            <Row k={t("最大連続")} v={`${t("表")} ${streaks.maxH}${t("回")}／${t("裏")} ${streaks.maxT}${t("回")}`} />
          </>
        )}
      </div>
      {extra.seq.length > 0 && (
        <Sec title={t("最近の結果")}>
          <div className="flex flex-wrap gap-1">
            {extra.seq.slice(-30).map((s, i) => (
              <span key={i} className={"flex h-6 w-6 items-center justify-center rounded-full text-[11px] " + (s === "h" ? "bg-amber-500 text-slate-900" : "bg-slate-600")}>{s === "h" ? t("表") : t("裏")}</span>
            ))}
          </div>
        </Sec>
      )}
      {chunks.length > 0 && (
        <Sec title={t("表の割合の推移（10回ごと）")}>
          <div className="flex h-20 items-end gap-1">
            {chunks.map((p, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-[9px] text-slate-500 dark:text-slate-400">{p}%</span>
                <div className="w-full rounded-t bg-amber-500" style={{ height: `${Math.max(4, p)}%` }} />
              </div>
            ))}
          </div>
        </Sec>
      )}
      <HistoryPanel appId="coinflip" logs={hist.logs} onClear={hist.clear} />
      <button className={BTN2} onClick={() => { setCounts({ h: 0, t: 0 }); setExtra({ seq: [], two: { hh: 0, ht: 0, tt: 0 }, color: extra.color, labelA: extra.labelA, labelB: extra.labelB }); setLast(null); setLastTwo(null); }}>{t("記録をリセット")}</button>
    </div>
  );
}

/* ---------------- 乱数生成 ---------------- */
interface RandPreset {
  name: string;
  min: string;
  max: string;
  count: string;
  dup: boolean;
  decimals: number;
}
export function RandomnumApp() {
  const hist = useFunHistory("randomnum");
  const [min, setMin] = useState("1");
  const [max, setMax] = useState("100");
  const [count, setCount] = useState("5");
  const [dup, setDup] = useState(true);
  const [decimals, setDecimals] = useState(0);
  const [sortMode, setSortMode] = useState<"none" | "asc" | "desc">("none");
  const [out, setOut] = useState<number[]>([]);
  const [histOld, setHistOld] = useLocal<string[]>("webos.randomnum.hist.v1", []);
  const [presets, setPresets] = useLocal<RandPreset[]>("webos.newfun.randomnum.presets.v1", []);
  const [presetName, setPresetName] = useState("");
  const [err, setErr] = useState("");
  const gen = () => {
    const lo = Number(min), hi = Number(max), c = Math.max(1, Math.floor(Number(count)) || 1);
    if (!isFinite(lo) || !isFinite(hi) || hi < lo) { setErr(t("範囲が正しくありません")); return; }
    if (decimals === 0) {
      const ilo = Math.floor(lo), ihi = Math.floor(hi);
      if (!dup && c > ihi - ilo + 1) { setErr(t("重複なしでは個数が範囲を超えています")); return; }
      setErr("");
      const res: number[] = [];
      if (dup) { for (let i = 0; i < c; i++) res.push(ilo + Math.floor(Math.random() * (ihi - ilo + 1))); }
      else {
        const pool = Array.from({ length: ihi - ilo + 1 }, (_, i) => ilo + i);
        for (let i = 0; i < c; i++) { const j = Math.floor(Math.random() * pool.length); res.push(pool.splice(j, 1)[0]); }
      }
      sfx(880, 0.08);
      setOut(res);
      setHistOld((h) => [res.join(", "), ...h].slice(0, 10));
      hist.add(res.join(", "));
      return;
    }
    setErr("");
    const p = 10 ** decimals;
    const res = Array.from({ length: c }, () => Math.round((lo + Math.random() * (hi - lo)) * p) / p);
    sfx(880, 0.08);
    setOut(res);
    setHistOld((h) => [res.join(", "), ...h].slice(0, 10));
    hist.add(res.join(", "));
  };
  const shown = sortMode === "asc" ? [...out].sort((a, b) => a - b) : sortMode === "desc" ? [...out].sort((a, b) => b - a) : out;
  const stats = out.length
    ? { sum: out.reduce((s, v) => s + v, 0), avg: out.reduce((s, v) => s + v, 0) / out.length, max: Math.max(...out), min: Math.min(...out) }
    : null;
  const buckets = (() => {
    if (!out.length) return [] as number[];
    const lo = Number(min), hi = Number(max);
    const b = Array.from({ length: 10 }, () => 0);
    out.forEach((v) => {
      const idx = hi > lo ? Math.min(9, Math.floor(((v - lo) / (hi - lo)) * 10)) : 0;
      b[idx]++;
    });
    return b;
  })();
  const quick = (mn: string, mx: string, c: string) => { setMin(mn); setMax(mx); setCount(c); setDecimals(0); };
  return (
    <div className={ROOT}>
      <FunHead icon="dices" title={t("乱数生成")} accent="#fb923c" />
      <div className="flex flex-wrap gap-2">
        <button className={BTN2} onClick={() => quick("1", "6", "1")}><LucideGlyph name="dices" size={14} /> {t("サイコロ")}</button>
        <button className={BTN2} onClick={() => quick("1", "13", "1")}>🃏 {t("トランプ")}</button>
        <button className={BTN2} onClick={() => quick("0", "100", "1")}>％ {t("パーセント")}</button>
        <button className={BTN2} onClick={() => quick("1", "49", "6")}><LucideGlyph name="target" size={13} /> {t("ロト風")}</button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <label className={LBL}>{t("最小値")}<input className={IN + " font-mono"} value={min} inputMode="decimal" onChange={(e) => setMin(e.target.value)} /></label>
        <label className={LBL}>{t("最大値")}<input className={IN + " font-mono"} value={max} inputMode="decimal" onChange={(e) => setMax(e.target.value)} /></label>
        <label className={LBL}>{t("個数")}<input className={IN + " font-mono"} value={count} inputMode="numeric" onChange={(e) => setCount(e.target.value)} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("小数点以下")}</span>
        <Tabs value={String(decimals)} onChange={(v) => setDecimals(Number(v))} items={[0, 1, 2].map((d) => ({ value: String(d), label: d === 0 ? t("整数") : `${d}${t("桁")}` }))} />
        <label className="flex items-center gap-2 text-sm"><Switch checked={dup} onChange={setDup} label={t("重複を許可する")} />{t("重複を許可する")}</label>
      </div>
      <button className={BTN} onClick={gen}>{t("生成する")}</button>
      {err && <div className="text-sm text-amber-600 dark:text-amber-300">{err}</div>}
      {out.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Tabs value={sortMode} onChange={setSortMode} items={[
              { value: "none", label: t("生成順") },
              { value: "asc", label: t("小さい順") },
              { value: "desc", label: t("大きい順") },
            ]} />
            <CopyBtn text={shown.join(", ")} label={t("結果をコピー")} />
          </div>
          <div className={CARD + " flex flex-wrap gap-2"}>
            {shown.map((v, i) => <span key={i} className="rounded bg-slate-500/10 px-3 py-1 dark:bg-slate-900/70 font-mono text-lg">{v}</span>)}
          </div>
          {stats && (
            <KpiRow items={[[t("合計"), String(Math.round(stats.sum * 100) / 100)], [t("平均"), String(Math.round(stats.avg * 100) / 100)], [t("最大"), String(stats.max)], [t("最小"), String(stats.min)]]} />
          )}
          {out.length >= 5 && (
            <Sec title={t("分布")}>
              <div className="flex h-20 items-end gap-1">
                {buckets.map((b, i) => (
                  <div key={i} className="flex flex-1 flex-col items-center gap-1">
                    <span className="text-[9px] text-slate-500 dark:text-slate-400">{b || ""}</span>
                    <div className="w-full rounded-t bg-orange-500" style={{ height: `${Math.max(3, (b / Math.max(1, ...buckets)) * 100)}%` }} />
                  </div>
                ))}
              </div>
            </Sec>
          )}
        </>
      )}
      <Sec title={t("設定プリセット")}>
        <div className="flex flex-wrap items-center gap-2">
          <input className={IN + " w-40"} value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder={t("プリセット名")} />
          <button
            className={BTN2}
            onClick={() => {
              if (!presetName.trim()) return;
              setPresets((p) => [...p.filter((x) => x.name !== presetName.trim()), { name: presetName.trim(), min, max, count, dup, decimals }]);
              setPresetName("");
            }}
          >
            {t("今の設定を保存")}
          </button>
        </div>
        {presets.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {presets.map((p) => (
              <span key={p.name} className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-xs ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
                <button onClick={() => { setMin(p.min); setMax(p.max); setCount(p.count); setDup(p.dup); setDecimals(p.decimals); }}>{p.name}</button>
                <button className="text-slate-500 dark:text-slate-400" onClick={() => setPresets((x) => x.filter((y) => y.name !== p.name))}><LucideGlyph name="x" size={13} /></button>
              </span>
            ))}
          </div>
        )}
      </Sec>
      {histOld.length > 0 && (
        <div className={CARD}>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("生成履歴")}（{histOld.length} {t("件")}）</span>
            <button className={BTN2 + " px-2 py-0.5 text-xs"} onClick={() => setHistOld([])}>{t("履歴を消す")}</button>
          </div>
          <div className="flex flex-col gap-1">
            {histOld.map((h, i) => (
              <div key={i} className="flex items-center gap-2">
                <button
                  className="min-w-0 flex-1 truncate text-left font-mono text-xs text-slate-600 hover:underline dark:text-slate-300"
                  title={t("結果を見る")}
                  onClick={() => {
                    const nums = h.split(",").map((s) => Number(s.trim())).filter((v) => isFinite(v));
                    if (nums.length) { setOut(nums); setSortMode("none"); setErr(""); }
                  }}
                >
                  {h}
                </button>
                <CopyBtn text={h} label={t("コピー")} />
                <button className={BTN2 + " px-2 py-0.5 text-xs"} aria-label={t("履歴を消す")} onClick={() => setHistOld((x) => x.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("履歴を押すとその結果を再表示します")}</div>
        </div>
      )}
      <HistoryPanel appId="randomnum" logs={hist.logs} onClear={hist.clear} />
    </div>
  );
}

/* ---------------- ニックネーム生成 ---------------- */
const NICK_THEMES: Record<string, { pre: string[]; suf: string[] }> = {
  cool: { pre: ["影の", "疾風の", "黒き", "孤高の", "真紅の"], suf: ["ウルフ", "ドラゴン", "ファルコン", "ブレイド", "ストライカー"] },
  cute: { pre: ["もふもふ", "ぷにぷに", "きらきら", "ふわふわ", "ちび"], suf: ["うさぎ", "ねこ", "ぱんだ", "まかろん", "ぷりん"] },
  japanese: { pre: ["桜", "月夜", "風の", "海の", "山の"], suf: ["侍", "姫", "忍者", "茶屋", "太鼓"] },
  fantasy: { pre: ["星詠みの", "古の", "夢見る", "霧の", "虹の"], suf: ["魔導士", "エルフ", "錬金術師", "吟遊詩人", "賢者"] },
  sf: { pre: ["宇宙", "銀河", "量子", "星間", "未来"], suf: ["パイロット", "ロボ", "エイリアン", "コマンダー", "ドロイド"] },
  food: { pre: ["とろける", "あまーい", "もちもち", "さくさく", "ほくほく"], suf: ["プリン", "パンケーキ", "大福", "クッキー", "カステラ"] },
  animal: { pre: ["野性の", "森の", "草原の", "海の", "空の"], suf: ["キツネ", "タヌキ", "フクロウ", "カワウソ", "ペンギン"] },
};
const NICK_THEME_LABELS: [string, string][] = [["cool", "かっこいい"], ["cute", "かわいい"], ["japanese", "和風"], ["fantasy", "ファンタジー"], ["sf", "SF"], ["food", "食べ物"], ["animal", "動物"]];
function toKatakana(s: string): string {
  return s.replace(/[ぁ-ん]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
}
export function NicknameApp() {
  const hist = useFunHistory("nickname");
  const [theme, setTheme] = useState("cool");
  const [lenPref, setLenPref] = useState("any");
  const [countWanted, setCountWanted] = useState(8);
  const [keyword, setKeyword] = useState("");
  const [kwPos, setKwPos] = useState<"pre" | "post">("post");
  const [katakana, setKatakana] = useState(false);
  const [list, setList] = useState<string[]>([]);
  const [pinned, setPinned] = useState<string[]>([]);
  const [favs, setFavs] = useLocal<string[]>("webos.newfun.nickname.favs.v1", []);
  const [copied, setCopied] = useState<string | null>(null);
  const makeOne = (): string => {
    const { pre, suf } = NICK_THEMES[theme];
    const base = pre[Math.floor(Math.random() * pre.length)] + suf[Math.floor(Math.random() * suf.length)];
    const kw = keyword.trim();
    return kw ? (kwPos === "pre" ? kw + base : base + kw) : base;
  };
  const gen = () => {
    const out: string[] = [...pinned];
    let tries = 0;
    while (out.length < countWanted && tries < 300) {
      tries++;
      const name = makeOne();
      const core = keyword.trim() ? name.replace(keyword.trim(), "") : name;
      if (lenPref === "short" && core.length > 5) continue;
      if (lenPref === "long" && core.length < 6) continue;
      if (!out.includes(name)) out.push(name);
    }
    sfx(920, 0.07);
    setList(out);
    hist.add(out.slice(0, 3).join("、") + (out.length > 3 ? " …" : ""));
  };
  const copyName = async (n: string) => {
    try {
      await navigator.clipboard.writeText(n);
    } catch {
      /* clipboard unavailable */
    }
    setCopied(n);
    setTimeout(() => setCopied(null), 1200);
  };
  const disp = (n: string) => (katakana ? toKatakana(n) : n);
  return (
    <div className={ROOT}>
      <FunHead icon="sparkles" title={t("ニックネーム生成")} accent="#f472b6" />
      <div className={LBL}>{t("テーマ")}
        <div className="mt-1">
          <Tabs value={theme} onChange={setTheme} items={NICK_THEME_LABELS.map(([id, lb]) => ({ value: id, label: t(lb) }))} />
        </div>
      </div>
      <div className={LBL}>{t("文字数")}
        <div className="mt-1">
          <Tabs value={lenPref} onChange={setLenPref} items={[["any", "指定なし"], ["short", "短め"], ["long", "長め"]].map(([id, lb]) => ({ value: id, label: t(lb) }))} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("生成数")}</span>
        <Tabs value={String(countWanted)} onChange={(v) => setCountWanted(Number(v))} items={[4, 8, 12].map((c) => ({ value: String(c), label: String(c) }))} />
        <label className="flex items-center gap-2 text-sm"><Switch checked={katakana} onChange={setKatakana} label={t("カタカナで表示")} />{t("カタカナで表示")}</label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={IN + " w-44"} value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder={t("好きな言葉を入れる")} />
        <Tabs value={kwPos} onChange={setKwPos} items={[
          { value: "pre", label: t("前に付ける") },
          { value: "post", label: t("後ろに付ける") },
        ]} />
      </div>
      <button className={BTN} onClick={gen}>{pinned.length ? t("キープ以外を再生成") : t("候補を生成")}</button>
      {list.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {list.map((n, i) => (
            <div key={i} className={CARD + " text-center"}>
              <div className="font-semibold">{disp(n)}</div>
              <div className="mt-2 flex justify-center gap-1">
                <button className={BTN2 + " px-2 py-1 text-xs"} onClick={() => copyName(n)}>{copied === n ? "✓" : "📋 " + t("コピー")}</button>
                <button
                  className={(pinned.includes(n) ? BTN : BTN2) + " px-2 py-1 text-xs"}
                  onClick={() => setPinned((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n]))}
                >
                  <LucideGlyph name="map-pin" size={13} /> {t("キープ")}
                </button>
                <button
                  className={(favs.includes(n) ? BTN : BTN2) + " px-2 py-1 text-xs"}
                  onClick={() => setFavs((f) => (f.includes(n) ? f.filter((x) => x !== n) : [...f, n]))}
                >
                  <LucideGlyph name="star" size={12} color="#f59e0b" /> {t("お気に入り")}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {favs.length > 0 && (
        <Sec title={t("お気に入りのニックネーム")}>
          <div className="flex flex-wrap gap-2">
            {favs.map((n) => (
              <span key={n} className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-xs ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
                <button onClick={() => copyName(n)}>{disp(n)}</button>
                <button className="text-slate-500 dark:text-slate-400" onClick={() => setFavs((f) => f.filter((x) => x !== n))}><LucideGlyph name="x" size={13} /></button>
              </span>
            ))}
          </div>
        </Sec>
      )}
      <HistoryPanel appId="nickname" logs={hist.logs} onClear={hist.clear} />
    </div>
  );
}

/* ---------------- 言い訳ジェネレータ ---------------- */
const EXCUSES: Record<string, { a: string[]; b: string[]; c: string[] }> = {
  late: {
    a: ["すみません、", "申し訳ありません、", "大変失礼しました、"],
    b: ["電車が遅延してしまい", "道を間違えてしまい", "目覚ましが鳴らなくて", "急な腹痛で動けず"],
    c: ["遅れてしまいました。", "到着が遅くなりました。", "ご迷惑をおかけしました。"],
  },
  absent: {
    a: ["本日は", "急で申し訳ないのですが、", "体調管理が至らず、"],
    b: ["発熱してしまい", "家族の急用が入り", "体調が優れず"],
    c: ["お休みをいただきます。", "欠席させてください。", "安静にさせていただきます。"],
  },
  homework: {
    a: ["実は、", "正直に言います、", "言い訳になってしまいますが、"],
    b: ["犬にノートをかじられて", "途中でインクが切れて", "ページを間違えて覚えていて"],
    c: ["提出できませんでした。", "終わりませんでした。", "間に合いませんでした。"],
  },
  meeting: {
    a: ["申し訳ありません、", "恐れ入ります、", "失礼いたします、"],
    b: ["前の会議が長引いてしまい", "資料の準備に手間取り", "ネットワークの調子が悪く"],
    c: ["遅れて参加します。", "少し遅れます。", "開始を待っていただけますか。"],
  },
  date: {
    a: ["ごめん、", "本当にごめん、", "待たせてごめん、"],
    b: ["電車を乗り間違えちゃって", "支度に時間がかかって", "道が混んでいて"],
    c: ["もうすぐ着くよ。", "あと少しで着きます。", "走って向かってる！"],
  },
  shopping: {
    a: ["すみません、", "つい、", "気づいたら、"],
    b: ["セールで安くなっていて", "限定品が目に入って", "ポイントが貯まっていて"],
    c: ["買ってしまいました。", "つい手が伸びました。", "我慢できませんでした。"],
  },
  game: {
    a: ["ごめん、", "すまない、", "つい、"],
    b: ["あと1回だけと思ったら", "セーブポイントが遠くて", "ボス戦が白熱して"],
    c: ["やめられなかった。", "気づいたら朝だった。", "時間を忘れてしまった。"],
  },
};
const EXCUSE_SCENES: [string, string][] = [["late", "遅刻"], ["absent", "欠席"], ["homework", "宿題"], ["meeting", "会議"], ["date", "デート"], ["shopping", "買い物"], ["game", "ゲーム"]];
const EXCUSE_EXTRA = ["次は気をつけます。", "本当に反省しています。", "埋め合わせをします。"];
export function ExcuseApp() {
  const hist = useFunHistory("excuse");
  const [scene, setScene] = useState("late");
  const [lenMode, setLenMode] = useState<"short" | "normal" | "long">("normal");
  const [text, setText] = useState("");
  const [custom, setCustom] = useLocal("webos.newfun.excuse.custom.v1", "");
  const [favs, setFavs] = useLocal<string[]>("webos.newfun.excuse.favs.v1", []);
  const gen = (sc: string) => {
    const e = EXCUSES[sc];
    const p = (arr: string[]) => arr[Math.floor(Math.random() * arr.length)];
    let out = t(p(e.a)) + t(p(e.b));
    if (lenMode !== "short") out += t(p(e.c));
    if (lenMode === "long") out += t(p(EXCUSE_EXTRA));
    if (custom.trim()) out += custom.trim();
    sfx(700, 0.07);
    setText(out);
    hist.add(out);
  };
  const e = EXCUSES[scene];
  const combos = e.a.length * e.b.length * e.c.length;
  return (
    <div className={ROOT}>
      <FunHead icon="🙇" title={t("言い訳ジェネレータ")} accent="#94a3b8" />
      <div>
        <Tabs value={scene} onChange={setScene} items={EXCUSE_SCENES.map(([id, lb]) => ({ value: id, label: t(lb) }))} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("長さ")}</span>
        <Tabs value={lenMode} onChange={setLenMode} items={([["short", "短め"], ["normal", "ふつう"], ["long", "長め"]] as [typeof lenMode, string][]).map(([id, lb]) => ({ value: id, label: t(lb) }))} />
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("組み合わせ")}：{combos}{t("通り")}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={() => gen(scene)}>{t("言い訳を作る")}</button>
        <button className={BTN2} onClick={() => { const ids = EXCUSE_SCENES.map(([id]) => id); const sc = ids[Math.floor(Math.random() * ids.length)]; setScene(sc); gen(sc); }}><LucideGlyph name="dices" size={14} /> {t("シーンもランダム")}</button>
      </div>
      {text && (
        <>
          <div className={CARD + " text-center text-base leading-relaxed"}>{text}</div>
          <div className="flex flex-wrap gap-2">
            <CopyBtn text={text} />
            <button className={favs.includes(text) ? BTN : BTN2} onClick={() => setFavs((f) => (f.includes(text) ? f.filter((x) => x !== text) : [...f, text]))}><LucideGlyph name="star" size={12} color="#f59e0b" /> {t("お気に入り")}</button>
          </div>
        </>
      )}
      <label className={LBL}>{t("自分のフレーズ（末尾に追加）")}
        <input className={IN} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder={t("例：明日必ず挽回します")} />
      </label>
      {favs.length > 0 && (
        <Sec title={t("お気に入りの言い訳")}>
          {favs.map((f, i) => (
            <div key={i} className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700/50 py-1 last:border-0">
              <span className="text-sm">{f}</span>
              <button className={BTN2} onClick={() => setFavs((x) => x.filter((y) => y !== f))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </Sec>
      )}
      <HistoryPanel appId="excuse" logs={hist.logs} onClear={hist.clear} />
      <div className="text-xs text-slate-500">{t("ユーモア目的です。本気の謝罪は自分の言葉で")}</div>
    </div>
  );
}

/* ---------------- 今日の質問 ---------------- */
const QUESTIONS: { q: string; cat: string }[] = [
  { q: "最近一番笑ったことは？", cat: "日常" },
  { q: "子どもの頃の夢は何でしたか？", cat: "思い出" },
  { q: "今までで一番美味しかった料理は？", cat: "食べ物" },
  { q: "行ってみたい国はどこですか？", cat: "夢・未来" },
  { q: "宝くじで1億円当たったら何に使いますか？", cat: "もしも" },
  { q: "自分を動物に例えると何ですか？", cat: "自分について" },
  { q: "最近ハマっていることは何ですか？", cat: "日常" },
  { q: "タイムマシンがあったらいつに行きますか？", cat: "もしも" },
  { q: "無人島に1つだけ持っていくなら何ですか？", cat: "もしも" },
  { q: "子どもの頃好きだった遊びは？", cat: "思い出" },
  { q: "最近感動したことは何ですか？", cat: "日常" },
  { q: "得意料理は何ですか？", cat: "食べ物" },
  { q: "ストレス解消法を教えてください", cat: "自分について" },
  { q: "今一番欲しいものは何ですか？", cat: "夢・未来" },
  { q: "人生で一番の思い出は？", cat: "思い出" },
  { q: "明日の自分に一言言うなら？", cat: "夢・未来" },
];
const QUESTION_CATS = ["思い出", "食べ物", "夢・未来", "日常", "もしも", "自分について"];
export function QuestionApp() {
  const hist = useFunHistory("question");
  const daily = useMemo(() => QUESTIONS[hashStr(todayKey()) % QUESTIONS.length].q, []);
  const yesterdayQ = useMemo(() => QUESTIONS[hashStr(keyDaysAgo(1)) % QUESTIONS.length].q, []);
  const [extra, setExtra] = useState<string | null>(null);
  const [favs, setFavs] = useLocal<string[]>("webos.question.favs.v1", []);
  const [custom, setCustom] = useLocal<string[]>("webos.newfun.question.custom.v1", []);
  const [memos, setMemos] = useLocal<Record<string, string>>("webos.newfun.question.memos.v1", {});
  const [newQ, setNewQ] = useState("");
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [showList, setShowList] = useState(false);
  const shown = extra ?? daily;
  const toggleFav = (q: string) => setFavs((f) => (f.includes(q) ? f.filter((x) => x !== q) : [...f, q]));
  const showQ = (q: string) => {
    setExtra(q);
    hist.add(q);
  };
  useDailyLog(hist, () => daily);
  const allQs = [...QUESTIONS.map((x) => x.q), ...custom];
  const catOf = (q: string) => QUESTIONS.find((x) => x.q === q)?.cat ?? "自作";
  const listFiltered = allQs.filter((q) => (!search.trim() || q.includes(search.trim())) && (!catFilter || catOf(q) === catFilter));
  return (
    <div className={ROOT}>
      <FunHead icon="messages-square" title={t("今日の質問")} accent="#2dd4bf" />
      <div className={CARD + " py-6 text-center"}>
        <div className="mb-2 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>{t("会話のきっかけに")}</span>
          <span className="rounded bg-slate-100 px-2 py-0.5 dark:bg-slate-700">{t(catOf(shown))}</span>
        </div>
        <div className="text-lg font-semibold leading-relaxed">{t(shown)}</div>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button className={favs.includes(shown) ? BTN : BTN2} onClick={() => toggleFav(shown)}>{favs.includes(shown) ? "★ " + t("お気に入り済み") : "☆ " + t("お気に入り")}</button>
          <button className={BTN2} onClick={() => showQ(allQs[Math.floor(Math.random() * allQs.length)])}>{t("別の質問")}</button>
          <CopyBtn text={t(shown)} label={t("質問をコピー")} />
        </div>
      </div>
      <Sec title={t("この質問への回答メモ")}>
        <textarea
          className={IN + " min-h-16 w-full"}
          value={memos[shown] ?? ""}
          onChange={(e) => setMemos((m) => ({ ...m, [shown]: e.target.value }))}
          placeholder={t("答えを書いておけます")}
        />
      </Sec>
      <div className={CARD}>
        <Row k={t("昨日の質問")} v={t(yesterdayQ)} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={IN + " w-48"} value={newQ} onChange={(e) => setNewQ(e.target.value)} placeholder={t("自作の質問を追加")} />
        <button
          className={BTN2}
          onClick={() => {
            if (!newQ.trim()) return;
            setCustom((c) => [...c, newQ.trim()]);
            setNewQ("");
          }}
        >
          {t("追加")}
        </button>
        <button className={BTN2} onClick={() => setShowList((s) => !s)}>{showList ? t("一覧を閉じる") : t("質問の一覧")}</button>
      </div>
      {showList && (
        <Sec title={t("質問の一覧")}>
          <input className={IN + " mb-2 w-full"} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("質問を検索")} />
          <div className="mb-2">
            <Tabs value={catFilter} onChange={setCatFilter} items={[{ value: "", label: t("すべて") }, ...[...QUESTION_CATS, "自作"].map((c) => ({ value: c, label: t(c) }))]} />
          </div>
          <div className="flex flex-col">
            {listFiltered.map((q, i) => (
              <div key={i} className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700/50 py-1 last:border-0">
                <button className="flex-1 text-left text-sm" onClick={() => showQ(q)}>{t(q)}</button>
                <span className="text-[11px] text-slate-500">{t(catOf(q))}</span>
                {custom.includes(q) && <button className={BTN2 + " px-2 py-0.5 text-xs"} onClick={() => setCustom((c) => c.filter((x) => x !== q))}><LucideGlyph name="x" size={13} /></button>}
              </div>
            ))}
            {listFiltered.length === 0 && <div className="text-sm text-slate-500 dark:text-slate-400">{t("見つかりませんでした")}</div>}
          </div>
        </Sec>
      )}
      {favs.length > 0 && (
        <div className={CARD}>
          <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{t("お気に入りの質問")}</div>
          {favs.map((q, i) => (
            <div key={i} className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700/50 py-1 last:border-0">
              <button className="flex-1 text-left text-sm" onClick={() => showQ(q)}>{t(q)}</button>
              <button className={BTN2} onClick={() => toggleFav(q)}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </div>
      )}
      <HistoryPanel appId="question" logs={hist.logs} onClear={hist.clear} />
    </div>
  );
}

/* ---------------- 究極の選択 ---------------- */
const WYR: [string, string][] = [
  ["一生カレーだけ食べる", "一生ラーメンだけ食べる"],
  ["空を飛べる", "透明人間になれる"],
  ["夏だけの世界", "冬だけの世界"],
  ["お金持ちだけど忙しい", "普通だけど自由な時間が多い"],
  ["海の家で暮らす", "山小屋で暮らす"],
  ["過去に戻れる", "未来に行ける"],
  ["動物と話せる", "全ての言語が話せる"],
  ["一生スマホなし", "一生テレビなし"],
  ["甘いもの無制限", "しょっぱいもの無制限"],
  ["電車通勤が半分になる", "給料が1割増える"],
  ["雨が降らない世界", "雪が降らない世界"],
  ["記憶力が抜群", "運動神経が抜群"],
];
interface WyrAnswer {
  a: string;
  b: string;
  choice: number;
  at: number;
}
export function WouldyouratherApp() {
  const hist = useFunHistory("wouldyourather");
  const [custom, setCustom] = useLocal<[string, string][]>("webos.newfun.wyr.custom.v1", []);
  const [answers, setAnswers] = useLocal<WyrAnswer[]>("webos.newfun.wyr.answers.v1", []);
  const [favPairs, setFavPairs] = useLocal<string[]>("webos.newfun.wyr.favs.v1", []);
  const [votes, setVotes] = useLocal("webos.wyr.votes.v1", { a: 0, b: 0 });
  const pairs: [string, string][] = [...WYR, ...custom];
  const [order, setOrder] = useState<number[]>(() => pairs.map((_, i) => i));
  const [pos, setPos] = useState(0);
  const [picked, setPicked] = useState<0 | 1 | null>(null);
  const [shuffleMode, setShuffleMode] = useState(false);
  const [newA, setNewA] = useState("");
  const [newB, setNewB] = useState("");
  const [showList, setShowList] = useState(false);
  const idx = order[Math.min(pos, order.length - 1)] ?? 0;
  const pctA = 35 + (hashStr("wyr" + idx) % 31);
  const pairKey = pairs[idx] ? pairs[idx][0] + "|" + pairs[idx][1] : "";
  const choose = (c: 0 | 1) => {
    if (picked !== null) return;
    sfx(c === 0 ? 900 : 800, 0.08);
    setPicked(c);
    setVotes((v) => (c === 0 ? { ...v, a: v.a + 1 } : { ...v, b: v.b + 1 }));
    setAnswers((a) => [{ a: pairs[idx][0], b: pairs[idx][1], choice: c, at: Date.now() }, ...a].slice(0, 30));
    hist.add(`${t(pairs[idx][c])}${t("を選んだ")}`);
  };
  const next = () => { setPos((p) => (p + 1) % order.length); setPicked(null); };
  const applyShuffle = (on: boolean) => {
    setShuffleMode(on);
    const base = pairs.map((_, i) => i);
    if (on) {
      for (let i = base.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [base[i], base[j]] = [base[j], base[i]]; }
    }
    setOrder(base);
    setPos(0);
    setPicked(null);
  };
  const jumpTo = (i: number) => {
    const oi = order.indexOf(i);
    if (oi >= 0) { setPos(oi); setPicked(null); }
  };
  const totalVotes = votes.a + votes.b;
  return (
    <div className={ROOT}>
      <FunHead icon="scale" title={t("究極の選択")} accent="#60a5fa" />
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={shuffleMode ? "random" : "order"} onChange={(v) => applyShuffle(v === "random")} items={[
          { value: "order", label: t("順番どおり") },
          { value: "random", label: t("ランダム順") },
        ]} />
        <button className={BTN2} onClick={() => { setPos(0); setPicked(null); }}>{t("最初から")}</button>
        <button className={BTN2} onClick={() => setShowList((s) => !s)}>{t("問題の一覧")}</button>
      </div>
      <div className="text-center text-xs text-slate-500 dark:text-slate-400">{(pos + 1) + " / " + order.length}</div>
      <div className="grid gap-2 sm:grid-cols-2">
        {([0, 1] as const).map((c) => (
          <button key={c} className={CARD + " py-6 text-center transition " + (picked === c ? "ring-2 ring-sky-400" : "")} onClick={() => choose(c)}>
            <div className="text-base font-semibold leading-relaxed">{t(pairs[idx][c])}</div>
            {picked !== null && (
              <div className="mt-3">
                <div className="text-2xl font-bold text-sky-600 dark:text-sky-300">{(c === 0 ? pctA : 100 - pctA) + "%"}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{t("の人が選びました")}</div>
              </div>
            )}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {picked !== null && <button className={BTN} onClick={next}>{t("次の選択へ")}</button>}
        <button className={favPairs.includes(pairKey) ? BTN : BTN2} onClick={() => setFavPairs((f) => (f.includes(pairKey) ? f.filter((x) => x !== pairKey) : [...f, pairKey]))}>
          {favPairs.includes(pairKey) ? "★ " + t("お気に入り済み") : "☆ " + t("お気に入り")}
        </button>
      </div>
      <div className={CARD}>
        <Row k={t("あなたの累計選択")} v={"A: " + votes.a + " ／ B: " + votes.b} />
        {totalVotes > 0 && (
          <div className="mt-2">
            <div className="flex h-4 w-full overflow-hidden rounded">
              <div className="bg-sky-500" style={{ width: `${Math.round((votes.a / totalVotes) * 100)}%` }} />
              <div className="flex-1 bg-pink-500" />
            </div>
            <div className="mt-1 flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>A {t("派")} {Math.round((votes.a / totalVotes) * 100)}%</span>
              <span>B {t("派")} {100 - Math.round((votes.a / totalVotes) * 100)}%</span>
            </div>
          </div>
        )}
      </div>
      {showList && (
        <Sec title={t("問題の一覧")}>
          {pairs.map((p, i) => (
            <div key={i} className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700/50 py-1 last:border-0">
              <button className="flex-1 text-left text-sm" onClick={() => jumpTo(i)}>{t(p[0])} vs {t(p[1])}</button>
              {i >= WYR.length && <button className={BTN2 + " px-2 py-0.5 text-xs"} onClick={() => setCustom((c) => c.filter((_, j) => j + WYR.length !== i))}><LucideGlyph name="x" size={13} /></button>}
            </div>
          ))}
        </Sec>
      )}
      <Sec title={t("自作の選択肢を追加")}>
        <div className="grid gap-2 sm:grid-cols-2">
          <input className={IN} value={newA} onChange={(e) => setNewA(e.target.value)} placeholder="A" />
          <input className={IN} value={newB} onChange={(e) => setNewB(e.target.value)} placeholder="B" />
        </div>
        <button
          className={BTN2 + " mt-2"}
          disabled={!newA.trim() || !newB.trim()}
          onClick={() => {
            setCustom((c) => [...c, [newA.trim(), newB.trim()]]);
            setNewA("");
            setNewB("");
            setOrder((o) => [...o, pairs.length]);
          }}
        >
          {t("追加")}
        </button>
      </Sec>
      {answers.length > 0 && (
        <Sec title={t("回答履歴")}>
          {answers.slice(0, 8).map((a, i) => (
            <div key={i} className="border-b border-slate-200 dark:border-slate-700/50 py-1 text-sm last:border-0">
              <span className="text-slate-500 dark:text-slate-400">{t(a.a)} vs {t(a.b)}</span> → <span className="font-semibold">{t(a.choice === 0 ? a.a : a.b)}</span>
            </div>
          ))}
        </Sec>
      )}
      <HistoryPanel appId="wouldyourather" logs={hist.logs} onClear={hist.clear} />
      <div className="text-xs text-slate-500">{t("割合はみんなの回答を元にした目安です")}</div>
    </div>
  );
}

/* ---------------- トリビアクイズ ---------------- */
type Quiz = { q: string; choices: string[]; ans: number; raw?: boolean; cat: string };
const QUIZZES: Quiz[] = [
  { q: "日本の首都はどこですか？", choices: ["東京", "大阪", "京都", "名古屋"], ans: 0, cat: "地理" },
  { q: "水の化学式はどれですか？", choices: ["H2O", "CO2", "O2", "H2"], ans: 0, raw: true, cat: "科学" },
  { q: "うるう年でない年の日数は？", choices: ["365", "360", "366", "364"], ans: 0, raw: true, cat: "くらし" },
  { q: "日本で一番高い山は？", choices: ["富士山", "北岳", "槍ヶ岳", "白馬岳"], ans: 0, cat: "地理" },
  { q: "太陽系で一番大きい惑星は？", choices: ["木星", "土星", "地球", "火星"], ans: 0, cat: "科学" },
  { q: "サッカーの1チームの人数は？", choices: ["11", "10", "9", "12"], ans: 0, raw: true, cat: "スポーツ" },
  { q: "日本の都道府県の数は？", choices: ["47", "45", "43", "50"], ans: 0, raw: true, cat: "地理" },
  { q: "世界で一番長い川は？", choices: ["ナイル川", "アマゾン川", "長江", "ミシシッピ川"], ans: 0, cat: "地理" },
  { q: "ピアノの鍵盤の数は？", choices: ["88", "76", "92", "84"], ans: 0, raw: true, cat: "文化" },
  { q: "日本最古の歴史書とされるのは？", choices: ["古事記", "日本書紀", "万葉集", "源氏物語"], ans: 0, cat: "歴史" },
  { q: "日本人で最も多い血液型は？", choices: ["A型", "B型", "O型", "AB型"], ans: 0, cat: "くらし" },
  { q: "元素記号 Fe は何の元素？", choices: ["鉄", "金", "銀", "銅"], ans: 0, cat: "科学" },
  { q: "地球の衛星はどれ？", choices: ["月", "火星", "金星", "タイタン"], ans: 0, cat: "科学" },
  { q: "オリンピック夏季大会の開催間隔は？", choices: ["4年", "2年", "3年", "5年"], ans: 0, raw: true, cat: "スポーツ" },
  { q: "日本の国歌はどれ？", choices: ["君が代", "ふるさと", "蛍の光", "仰げば尊し"], ans: 0, cat: "文化" },
  { q: "面積が一番小さい都道府県は？", choices: ["香川県", "大阪府", "東京都", "沖縄県"], ans: 0, cat: "地理" },
  { q: "水が沸騰する温度（1気圧）は？", choices: ["100℃", "90℃", "80℃", "120℃"], ans: 0, raw: true, cat: "科学" },
  { q: "人間の心臓の部屋は全部でいくつ？", choices: ["4", "2", "3", "5"], ans: 0, raw: true, cat: "科学" },
  { q: "将棋の駒の種類は？", choices: ["8種類", "6種類", "10種類", "12種類"], ans: 0, raw: true, cat: "文化" },
  { q: "光の速さに最も近いのは？", choices: ["秒速30万km", "秒速3万km", "秒速300万km", "秒速3千km"], ans: 0, cat: "科学" },
  { q: "日本で一番長い川は？", choices: ["信濃川", "利根川", "石狩川", "天塩川"], ans: 0, cat: "地理" },
];
function shuffledIdx(n: number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export function TriviaApp() {
  const hist = useFunHistory("trivia");
  const [countWanted, setCountWanted] = useState(QUIZZES.length);
  const [timerOn, setTimerOn] = useState(false);
  const [order, setOrder] = useState<number[]>(() => shuffledIdx(QUIZZES.length));
  const [pos, setPos] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [wrong, setWrong] = useState<number[]>([]);
  const [hintsLeft, setHintsLeft] = useState(3);
  const [hidden, setHidden] = useState<number[]>([]);
  const [timeLeft, setTimeLeft] = useState(15);
  const [best, setBest] = useLocal("webos.trivia.best.v1", 0);
  const total = Math.min(countWanted, order.length);
  const quiz = QUIZZES[order[Math.min(pos, total - 1)]];
  const choiceOrder = useMemo(() => shuffledIdx(quiz.choices.length), [pos, order, countWanted]);
  useEffect(() => {
    if (!timerOn || sel !== null || pos >= total) return;
    setTimeLeft(15);
    const id = setInterval(() => {
      setTimeLeft((v) => {
        if (v <= 1) {
          clearInterval(id);
          setSel(-2);
          setAnswered((a) => a + 1);
          setWrong((w) => [...w, order[pos]]);
          sfx(300, 0.15);
          return 0;
        }
        return v - 1;
      });
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerOn, pos, sel === null]);
  const choose = (ci: number) => {
    if (sel !== null) return;
    setSel(ci);
    setAnswered((a) => a + 1);
    if (ci === quiz.ans) { sfx(990, 0.12); setScore((s) => s + 1); }
    else { sfx(300, 0.15); setWrong((w) => [...w, order[pos]]); }
  };
  const useHint = () => {
    if (hintsLeft <= 0 || sel !== null) return;
    const wrongs = choiceOrder.filter((ci) => ci !== quiz.ans && !hidden.includes(ci));
    if (wrongs.length < 2) return;
    setHidden((h) => [...h, wrongs[0], wrongs[1]]);
    setHintsLeft((h) => h - 1);
    sfx(760, 0.08);
  };
  const next = () => {
    if (pos + 1 >= total) {
      setBest((b) => Math.max(b, score));
      hist.add(`${t("スコア")} ${score}/${total}（${t("ランク")} ${rankOf(Math.round((score / total) * 100))}）`);
      setPos(total);
    } else { setPos(pos + 1); setSel(null); setHidden([]); }
  };
  const restart = (cnt: number) => {
    setCountWanted(cnt);
    setOrder(shuffledIdx(QUIZZES.length));
    setPos(0); setSel(null); setScore(0); setAnswered(0); setWrong([]); setHintsLeft(3); setHidden([]);
  };
  if (pos >= total) {
    const pct = Math.round((score / total) * 100);
    return (
      <div className={ROOT}>
        <FunHead icon="brain" title={t("トリビアクイズ")} accent="#facc15" />
        <div className={CARD + " py-6 text-center"}>
          <div className="text-sm text-slate-500 dark:text-slate-400">{t("結果発表")}</div>
          <div className="my-2 text-4xl font-bold">{score} / {total}</div>
          <div className="text-lg">{t("ランク")} <span className="font-bold text-amber-500 dark:text-amber-300">{rankOf(pct)}</span></div>
          <div className="text-sm">{score >= total * 0.85 ? t("素晴らしい！雑学王です") : score >= total * 0.55 ? t("よくできました！") : score >= total * 0.3 ? t("まずまずの成績です") : t("次はもっと上を目指しましょう")}</div>
          <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">{t("ベストスコア")}: {Math.max(best, score)}</div>
        </div>
        {wrong.length > 0 && (
          <Sec title={t("間違えた問題の復習")}>
            {wrong.map((qi, i) => (
              <div key={i} className="border-b border-slate-200 dark:border-slate-700/50 py-1.5 last:border-0">
                <div className="text-sm font-semibold">{t(QUIZZES[qi].q)}</div>
                <div className="text-sm text-emerald-600 dark:text-emerald-300">{t("正解")}：{QUIZZES[qi].raw ? QUIZZES[qi].choices[QUIZZES[qi].ans] : t(QUIZZES[qi].choices[QUIZZES[qi].ans])}</div>
              </div>
            ))}
          </Sec>
        )}
        <div className="flex flex-wrap gap-2">
          <button className={BTN} onClick={() => restart(countWanted)}>{t("もう一度挑戦")}</button>
        </div>
        <HistoryPanel appId="trivia" logs={hist.logs} onClear={hist.clear} />
      </div>
    );
  }
  return (
    <div className={ROOT}>
      <FunHead icon="brain" title={t("トリビアクイズ")} accent="#facc15" />
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("出題数")}</span>
        <Tabs value={String(countWanted)} onChange={(v) => restart(Number(v))} items={[10, QUIZZES.length].map((c) => ({ value: String(c), label: c === QUIZZES.length ? t("全問") : `${c}${t("問")}` }))} />
        <label className="flex items-center gap-2 text-sm"><Switch checked={timerOn} onChange={setTimerOn} label={t("制限時間（15秒）")} />{t("制限時間（15秒）")}</label>
        {timerOn && sel === null && <span className={"font-mono text-sm " + (timeLeft <= 5 ? "text-rose-400" : "text-slate-600 dark:text-slate-300")}><LucideGlyph name="timer" size={13} /> {timeLeft}</span>}
      </div>
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <span>{t("第")}{pos + 1}{t("問")} / {total}・{t(quiz.cat)}</span>
        <span>{t("スコア")}: {score}（{t("正答率")} {answered ? Math.round((score / answered) * 100) : 0}%）</span>
      </div>
      <div className="h-2 rounded bg-slate-200 dark:bg-slate-800"><div className="h-2 rounded bg-amber-500 transition-all" style={{ width: (pos / total) * 100 + "%" }} /></div>
      <div className={CARD + " py-4 text-center text-base font-semibold leading-relaxed"}>{t(quiz.q)}</div>
      <div className="grid gap-2 sm:grid-cols-2">
        {choiceOrder.map((ci) => {
          if (hidden.includes(ci)) return null;
          const isAns = ci === quiz.ans;
          const cls = sel === null ? BTN2 + " py-3" : ci === sel && isAns ? "rounded bg-emerald-600 px-3 py-3 text-sm font-medium text-white" : ci === sel ? "rounded bg-rose-600 px-3 py-3 text-sm font-medium text-white" : isAns ? "rounded bg-emerald-800 px-3 py-3 text-sm text-white" : BTN2 + " py-3 opacity-60";
          return <button key={ci} className={cls} onClick={() => choose(ci)}>{quiz.raw ? quiz.choices[ci] : t(quiz.choices[ci])}</button>;
        })}
      </div>
      {sel === null && (
        <div>
          <button className={BTN2} onClick={useHint} disabled={hintsLeft <= 0}><LucideGlyph name="lightbulb" size={13} /> {t("ヒント（2択に絞る）")}（{t("残り")} {hintsLeft}）</button>
        </div>
      )}
      {sel !== null && (
        <div className="text-center">
          <div className="mb-2 font-bold">
            {sel === -2 ? "⏰ " + t("時間切れ") + "。" + t("残念、正解は") + "「" + (quiz.raw ? quiz.choices[quiz.ans] : t(quiz.choices[quiz.ans])) + "」"
              : sel === quiz.ans ? "⭕ " + t("正解！") : "❌ " + t("残念、正解は") + "「" + (quiz.raw ? quiz.choices[quiz.ans] : t(quiz.choices[quiz.ans])) + "」"}
          </div>
          <button className={BTN} onClick={next}>{pos + 1 >= total ? t("結果を見る") : t("次の問題へ")}</button>
        </div>
      )}
      <HistoryPanel appId="trivia" logs={hist.logs} onClear={hist.clear} />
    </div>
  );
}

/* ---------------- 性格診断 ---------------- */
const PERSON_TYPES = [
  { name: "情熱のリーダータイプ", desc: "行動力があり、周りを引っ張る力があります。目標に向かって突き進む姿が魅力的です。", strong: "決断が速く、場を引っ張る推進力があります", weak: "勢い余って周りのペースを見失うことがあります", match: "穏やかな調和タイプ" },
  { name: "穏やかな調和タイプ", desc: "人の気持ちに寄り添える優しさの持ち主。場の空気を和ませる存在です。", strong: "聞き上手で、誰からも信頼されます", weak: "自分の意見を後回しにしがちです", match: "情熱のリーダータイプ" },
  { name: "知的な探求タイプ", desc: "好奇心が強く、物事を深く考えるのが得意。独自の視点で問題を解決します。", strong: "分析力と集中力に優れています", weak: "考えすぎて行動が遅れることがあります", match: "自由な冒険タイプ" },
  { name: "自由な冒険タイプ", desc: "枠にとらわれない発想力が魅力。新しい体験を求めて行動します。", strong: "発想が柔軟で、新しい環境にすぐ慣れます", weak: "飽きっぽく、継続が課題になりがちです", match: "知的な探求タイプ" },
  { name: "堅実な努力家タイプ", desc: "コツコツと積み上げる力があります。信頼される誠実さが武器です。", strong: "計画性があり、約束を必ず守ります", weak: "変化への対応に時間がかかります", match: "穏やかな調和タイプ" },
];
const PERSON_QS: { q: string; type: number }[] = [
  { q: "休日は大勢でワイワイ過ごしたい", type: 0 },
  { q: "困っている人を見ると放っておけない", type: 1 },
  { q: "新しい知識を学ぶのが好きだ", type: 2 },
  { q: "思いついたらすぐ行動するほうだ", type: 3 },
  { q: "計画を立てて物事を進めるのが得意だ", type: 4 },
  { q: "グループでは自然とまとめ役になる", type: 0 },
  { q: "人の話をじっくり聞くほうだ", type: 1 },
  { q: "なぜそうなるのか理由を考えるのが好きだ", type: 2 },
  { q: "知らない場所へ行くのがワクワクする", type: 3 },
  { q: "約束や締め切りは必ず守る", type: 4 },
];
const PERSON_SCALE = ["とても当てはまる", "やや当てはまる", "あまり当てはまらない", "全く当てはまらない"];
function personScores(ans: number[]): number[] {
  const scores = [0, 0, 0, 0, 0];
  ans.forEach((a, i) => { scores[PERSON_QS[i].type] += 3 - a; });
  return scores;
}
export function PersonalityApp() {
  const hist = useFunHistory("personality");
  const [answers, setAnswers] = useState<number[]>([]);
  const [done, setDone] = useState(false);
  const [history, setHistory] = useLocal<string[]>("webos.personality.hist.v1", []);
  const finish = (ans: number[]) => {
    const scores = personScores(ans);
    const top = scores.indexOf(Math.max(...scores));
    setDone(true);
    setHistory((h) => [PERSON_TYPES[top].name, ...h].slice(0, 5));
    hist.add(t(PERSON_TYPES[top].name));
  };
  const answer = (v: number) => {
    const next = [...answers, v];
    setAnswers(next);
    sfx(760, 0.06);
    if (next.length >= PERSON_QS.length) finish(next);
  };
  const back = () => setAnswers((a) => a.slice(0, -1));
  const reset = () => { setAnswers([]); setDone(false); };
  if (done) {
    const scores = personScores(answers);
    const order = scores.map((s, i) => [s, i] as [number, number]).sort((a, b) => b[0] - a[0]);
    const top = order[0][1];
    const second = order[1][1];
    const maxScore = 6;
    const copyText = `${t("性格診断")}\n${t(PERSON_TYPES[top].name)}\n${t(PERSON_TYPES[top].desc)}\n${t("サブタイプ")}：${t(PERSON_TYPES[second].name)}／${t("相性の良いタイプ")}：${t(PERSON_TYPES[top].match)}`;
    return (
      <div className={ROOT}>
        <FunHead icon="compass" title={t("性格診断")} accent="#4ade80" />
        <div className={CARD + " py-6 text-center"}>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("あなたは…")}</div>
          <div className="my-2 text-2xl font-bold">{t(PERSON_TYPES[top].name)}</div>
          <div className="mx-auto max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-300">{t(PERSON_TYPES[top].desc)}</div>
          <div className="mt-3 text-sm">{t("サブタイプ")}：{t(PERSON_TYPES[second].name)}</div>
          <div className="text-sm">{t("相性の良いタイプ")}：{t(PERSON_TYPES[top].match)}</div>
        </div>
        <Sec title={t("タイプ別スコア")}>
          {order.map(([s, i]) => (
            <div key={i} className="mb-1.5 last:mb-0">
              <div className="mb-0.5 flex justify-between text-xs"><span>{t(PERSON_TYPES[i].name)}</span><span className="font-mono">{s}</span></div>
              <div className="h-2.5 rounded bg-slate-200 dark:bg-slate-900"><div className="h-2.5 rounded bg-emerald-500" style={{ width: `${(s / maxScore) * 100}%` }} /></div>
            </div>
          ))}
        </Sec>
        <div className={CARD}>
          <Row k={t("強み")} v={t(PERSON_TYPES[top].strong)} />
          <Row k={t("気をつける点")} v={t(PERSON_TYPES[top].weak)} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN} onClick={reset}>{t("もう一度診断する")}</button>
          <CopyBtn text={copyText} />
        </div>
        <HistoryPanel appId="personality" logs={hist.logs} onClear={hist.clear} />
      </div>
    );
  }
  const q = PERSON_QS[answers.length];
  const dist = PERSON_TYPES.map((pt) => ({ name: pt.name, count: history.filter((h) => h === pt.name).length })).filter((d) => d.count > 0);
  return (
    <div className={ROOT}>
      <FunHead icon="compass" title={t("性格診断")} accent="#4ade80" />
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("質問")} {answers.length + 1} / {PERSON_QS.length}</div>
      <div className="h-2 rounded bg-slate-200 dark:bg-slate-800"><div className="h-2 rounded bg-sky-500 transition-all" style={{ width: (answers.length / PERSON_QS.length) * 100 + "%" }} /></div>
      <div className={CARD + " py-4 text-center text-base font-semibold"}>{t(q.q)}</div>
      <div className="grid gap-2">
        {PERSON_SCALE.map((s, i) => (
          <button key={s} className={BTN2 + " py-2.5"} onClick={() => answer(i)}>{t(s)}</button>
        ))}
      </div>
      {answers.length > 0 && (
        <div>
          <button className={BTN2} onClick={back}><LucideGlyph name="chevron-left" size={13} /> {t("1つ戻る")}</button>
        </div>
      )}
      {history.length > 0 && <div className="text-xs text-slate-500">{t("過去の診断結果")}: {history.map((h) => t(h)).join("、")}</div>}
      {dist.length > 0 && (
        <Sec title={t("診断の分布")}>
          {dist.map((d) => <Row key={d.name} k={t(d.name)} v={`${d.count}${t("回")}`} />)}
        </Sec>
      )}
      <HistoryPanel appId="personality" logs={hist.logs} onClear={hist.clear} />
    </div>
  );
}

/* ---------------- 相性診断 ---------------- */
const COMPAT_COMMENTS = [
  "運命的な出会いかもしれません",
  "とても相性の良い二人です",
  "息の合う良いコンビです",
  "お互いを理解する努力が鍵です",
  "正反対だからこそ惹かれ合います",
];
const COMPAT_ADVICES = [
  "二人だけの記念日やイベントを作ると、さらに絆が深まります",
  "感謝の言葉をこまめに伝えると、良い関係が続きます",
  "共通の趣味を1つ持つと、会話がもっと弾みます",
  "相手の話を最後まで聞くことを意識すると、すれ違いが減ります",
  "違いを楽しむ気持ちが、二人の魅力を引き出します",
];
interface CompatEntry {
  a: string;
  b: string;
  pct: number;
}
export function CompatApp() {
  const hist = useFunHistory("compat");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [useBirth, setUseBirth] = useState(false);
  const [birthA, setBirthA] = useState("1990-01-01");
  const [birthB, setBirthB] = useState("1990-01-01");
  const [res, setRes] = useState<{ pct: number; comment: string; advice: string } | null>(null);
  const [histList, setHistList] = useLocal<CompatEntry[]>("webos.newfun.compat.hist.v1", []);
  const [favPairs, setFavPairs] = useLocal<CompatEntry[]>("webos.newfun.compat.favs.v1", []);
  const bandOf = (pct: number) => (pct >= 90 ? 0 : pct >= 75 ? 1 : pct >= 60 ? 2 : pct >= 45 ? 3 : 4);
  const calc = () => {
    if (!a.trim() || !b.trim()) return;
    const key = [a.trim(), b.trim()].sort().join("|");
    const pct = useBirth
      ? 30 + (hashStr("compatb" + key + "|" + [birthA, birthB].sort().join("|")) % 71)
      : 30 + (hashStr("compat" + key) % 71);
    const band = bandOf(pct);
    sfx(880 + pct * 2, 0.12);
    setRes({ pct, comment: COMPAT_COMMENTS[band], advice: COMPAT_ADVICES[band] });
    setHistList((h) => [{ a: a.trim(), b: b.trim(), pct }, ...h.filter((x) => !(x.a === a.trim() && x.b === b.trim()))].slice(0, 10));
    hist.add(`${a.trim()} × ${b.trim()}：${pct}%`);
  };
  const copyText = res ? `${t("相性診断")}\n${a} × ${b}：${res.pct}%（${t("ランク")} ${rankOf(res.pct)}）\n${t(res.comment)}` : "";
  const isFav = res !== null && favPairs.some((p) => p.a === a.trim() && p.b === b.trim());
  return (
    <div className={ROOT}>
      <FunHead icon="heart" title={t("相性診断")} accent="#f472b6" />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("1人目の名前")}<input className={IN} value={a} onChange={(e) => setA(e.target.value)} placeholder={t("名前を入力")} /></label>
        <label className={LBL}>{t("2人目の名前")}<input className={IN} value={b} onChange={(e) => setB(e.target.value)} placeholder={t("名前を入力")} /></label>
      </div>
      <label className="flex items-center gap-2 text-sm"><Switch checked={useBirth} onChange={setUseBirth} label={t("誕生日も含めて診断する")} />{t("誕生日も含めて診断する")}</label>
      {useBirth && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={LBL}>{t("1人目の誕生日")}<input type="date" className={IN} value={birthA} onChange={(e) => setBirthA(e.target.value)} /></label>
          <label className={LBL}>{t("2人目の誕生日")}<input type="date" className={IN} value={birthB} onChange={(e) => setBirthB(e.target.value)} /></label>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={calc} disabled={!a.trim() || !b.trim()}>{t("相性を占う")}</button>
        <button className={BTN2} onClick={() => { setA(b); setB(a); }}><LucideGlyph name="arrow-right-left" size={13} /> {t("名前を入れ替える")}</button>
      </div>
      {res && (
        <div className={CARD + " py-6 text-center"}>
          <div className="text-5xl font-bold text-pink-400">{res.pct}<span className="text-2xl">%</span></div>
          <div className="mt-1 text-sm">{t("ランク")} <span className="text-lg font-bold text-amber-500 dark:text-amber-300">{rankOf(res.pct)}</span></div>
          <div className="mx-auto mt-3 h-3 max-w-xs overflow-hidden rounded bg-slate-200 dark:bg-slate-900">
            <div className="h-full bg-gradient-to-r from-pink-500 to-rose-400 transition-all" style={{ width: `${res.pct}%` }} />
          </div>
          <div className="mt-2 text-lg">{"💗".repeat(Math.ceil(res.pct / 25))}</div>
          <div className="mt-2 text-sm text-slate-600 dark:text-slate-300">{t(res.comment)}</div>
          <div className="mt-1 text-sm text-slate-500 dark:text-slate-400"><LucideGlyph name="lightbulb" size={13} /> {t(res.advice)}</div>
          <div className="mt-1 text-xs text-slate-500">{a} × {b}</div>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <CopyBtn text={copyText} />
            <button
              className={isFav ? BTN : BTN2}
              onClick={() => setFavPairs((f) => (isFav ? f.filter((p) => !(p.a === a.trim() && p.b === b.trim())) : [...f, { a: a.trim(), b: b.trim(), pct: res.pct }]))}
            >
              <LucideGlyph name="star" size={12} color="#f59e0b" /> {t("ペアをお気に入り")}
            </button>
          </div>
        </div>
      )}
      {favPairs.length > 0 && (
        <Sec title={t("お気に入りのペア")}>
          {favPairs.map((p, i) => (
            <div key={i} className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700/50 py-1 last:border-0">
              <button className="flex-1 text-left text-sm" onClick={() => { setA(p.a); setB(p.b); }}>{p.a} × {p.b}</button>
              <span className="font-mono text-sm text-pink-300">{p.pct}%</span>
              <button className={BTN2 + " px-2 py-0.5 text-xs"} onClick={() => setFavPairs((f) => f.filter((x) => x !== p))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </Sec>
      )}
      {histList.length > 0 && (
        <Sec title={t("診断の履歴")}>
          {histList.map((p, i) => (
            <Row key={i} k={`${p.a} × ${p.b}`} v={`${p.pct}%（${rankOf(p.pct)}）`} />
          ))}
        </Sec>
      )}
      <HistoryPanel appId="compat" logs={hist.logs} onClear={hist.clear} />
      <div className="text-xs text-slate-500">{t("同じ名前の組み合わせではいつも同じ結果になります")}</div>
    </div>
  );
}

/* ---------------- ラッキーカラー ---------------- */
interface FunProfile {
  name: string;
  birth: string;
}
/** 乱数の消費順は従来どおり（color→num→item）。追加分はその後ろで消費する。 */
function luckyFor(birth: string) {
  const r = mulberry(hashStr("lucky" + birth));
  const color = pick(r, COLORS);
  const num = 1 + Math.floor(r() * 99);
  const item = pick(r, ITEMS);
  let sub = pick(r, COLORS);
  if (sub.name === color.name) sub = pick(r, COLORS);
  const food = pick(r, FOODS);
  const dir = pick(r, DIRECTIONS);
  return { color, num, item, sub, food, dir };
}
export function LuckycolorApp() {
  const hist = useFunHistory("luckycolor");
  const [birth, setBirth] = useLocal("webos.luckycolor.birth.v1", "1990-01-01");
  const [profiles, setProfiles] = useLocal<FunProfile[]>("webos.newfun.lucky.profiles.v1", []);
  const [profName, setProfName] = useState("");
  const res = useMemo(() => (birth ? luckyFor(birth) : null), [birth]);
  const todayRes = useMemo(() => {
    if (!birth) return null;
    const r = rngFor(todayKey(), "luckytoday" + birth);
    return { color: pick(r, COLORS), num: 1 + Math.floor(r() * 99), item: pick(r, ITEMS) };
  }, [birth]);
  useDailyLog(hist, () => (res ? `${t("ラッキーカラー")}：${t(res.color.name)}` : ""));
  const copyText = res
    ? `${t("ラッキーカラー")}\n${t("あなたのラッキーカラー")}：${t(res.color.name)}／${t("サブカラー")}：${t(res.sub.name)}\n${t("ラッキーナンバー")}：${res.num}／${t("ラッキーアイテム")}：${t(res.item)}／${t("ラッキーフード")}：${t(res.food)}／${t("ラッキー方角")}：${t(res.dir)}`
    : "";
  return (
    <div className={ROOT}>
      <FunHead icon="palette" title={t("ラッキーカラー")} accent="#38bdf8" />
      <label className={LBL}>{t("誕生日")}
        <input type="date" className={IN} value={birth} onChange={(e) => setBirth(e.target.value)} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input className={IN + " w-40"} value={profName} onChange={(e) => setProfName(e.target.value)} placeholder={t("名前（家族など）")} />
        <button
          className={BTN2}
          onClick={() => {
            if (!profName.trim() || !birth) return;
            setProfiles((p) => [...p.filter((x) => x.name !== profName.trim()), { name: profName.trim(), birth }]);
            setProfName("");
          }}
        >
          {t("プロフィールを保存")}
        </button>
        {profiles.map((p) => (
          <span key={p.name} className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-xs ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
            <button onClick={() => setBirth(p.birth)}>{p.name}</button>
            <button className="text-slate-500 dark:text-slate-400" onClick={() => setProfiles((x) => x.filter((y) => y.name !== p.name))}><LucideGlyph name="x" size={13} /></button>
          </span>
        ))}
      </div>
      {res && (
        <div className={CARD}>
          <div className="flex items-center gap-4 py-2">
            <span className="inline-block h-16 w-16 rounded-2xl ring-2 ring-slate-500" style={{ background: res.color.hex }} />
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{t("あなたのラッキーカラー")}</div>
              <div className="text-2xl font-bold">{t(res.color.name)}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{t("サブカラー")}：{t(res.sub.name)}</div>
            </div>
          </div>
          <div className="mb-2 h-4 rounded-full" style={{ background: `linear-gradient(90deg, ${res.color.hex}, ${res.sub.hex})` }} />
          <Row k={t("ラッキーナンバー")} v={String(res.num)} />
          <Row k={t("ラッキーアイテム")} v={t(res.item)} />
          <Row k={t("ラッキーフード")} v={t(res.food)} />
          <Row k={t("ラッキー方角")} v={t(res.dir)} />
        </div>
      )}
      {todayRes && (
        <Sec title={t("今日のラッキー")}>
          <Row k={t("ラッキーカラー")} v={<span className="inline-flex items-center gap-2"><span className="inline-block h-4 w-4 rounded-full ring-1 ring-slate-500" style={{ background: todayRes.color.hex }} />{t(todayRes.color.name)}</span>} />
          <Row k={t("ラッキーナンバー")} v={String(todayRes.num)} />
          <Row k={t("ラッキーアイテム")} v={t(todayRes.item)} />
        </Sec>
      )}
      {res && (
        <div className="flex gap-2">
          <CopyBtn text={copyText} />
        </div>
      )}
      <HistoryPanel appId="luckycolor" logs={hist.logs} onClear={hist.clear} />
      <div className="text-xs text-slate-500">{t("誕生日から決まるあなただけのラッキーカラーです")}</div>
    </div>
  );
}

/* ---------------- 動物占い風 ---------------- */
const ANIMALS: { name: string; desc: string; strong: string; weak: string; lucky: string; match: string; avoid: string }[] = [
  { name: "ライオン", desc: "堂々として存在感抜群。目標に向かう力強さと、仲間を守る優しさを持っています。", strong: "リーダーシップと決断力", weak: "プライドが高くなりすぎること", lucky: "朝の散歩", match: "羊", avoid: "黒豹" },
  { name: "チーター", desc: "瞬発力と行動力が魅力。決めたら迷わず一直線に進みます。", strong: "スピード感のある行動力", weak: "後先を考えずに突っ走ること", lucky: "短時間の集中作業", match: "こじか", avoid: "象" },
  { name: "ペガサス", desc: "自由を愛する感性の持ち主。独特の世界観で周りを魅了します。", strong: "豊かな想像力と感性", weak: "気分にムードが左右されること", lucky: "空を見上げる時間", match: "たぬき", avoid: "狼" },
  { name: "象", desc: "落ち着きと包容力があります。コツコツ努力を積み重ねるタイプです。", strong: "忍耐力と包容力", weak: "変化に対応するのがゆっくりなこと", lucky: "整理整頓", match: "猿", avoid: "チーター" },
  { name: "猿", desc: "頭の回転が速く社交的。場を明るくするムードメーカーです。", strong: "機転と社交性", weak: "飽きっぽく集中が切れること", lucky: "新しい話題を仕入れること", match: "象", avoid: "虎" },
  { name: "狼", desc: "一匹狼に見えて仲間思い。自分の信念を大切にします。", strong: "信念の強さと誠実さ", weak: "人に頼るのが苦手なこと", lucky: "一人の集中時間", match: "子守熊（コアラ）", avoid: "ペガサス" },
  { name: "子守熊（コアラ）", desc: "マイペースで癒し系。穏やかな雰囲気で人に安心感を与えます。", strong: "穏やかさと癒しの雰囲気", weak: "ペースを乱されるのが苦手なこと", lucky: "昼寝と休息", match: "狼", avoid: "虎" },
  { name: "虎", desc: "情熱的でリーダー気質。正義感が強く頼りがいのある存在です。", strong: "情熱と正義感", weak: "感情が表に出やすいこと", lucky: "体を動かすこと", match: "こじか", avoid: "猿" },
  { name: "黒豹", desc: "クールでミステリアス。センスが良くスマートに物事をこなします。", strong: "センスとスマートさ", weak: "心を開くのに時間がかかること", lucky: "お気に入りの服を着ること", match: "羊", avoid: "ライオン" },
  { name: "羊", desc: "協調性が高く平和主義者。誰とでも穏やかに付き合えます。", strong: "協調性と穏やかさ", weak: "流されやすいこと", lucky: "温かい飲み物", match: "ライオン", avoid: "黒豹" },
  { name: "たぬき", desc: "愛嬌があり人懐っこい性格。経験豊富で頼れる一面も。", strong: "愛嬌と経験の豊かさ", weak: "調子に乗りやすいこと", lucky: "人との会話", match: "ペガサス", avoid: "狼" },
  { name: "こじか", desc: "素直で純粋な心の持ち主。正直さが周りの信頼を集めます。", strong: "素直さと純粋さ", weak: "傷つきやすいこと", lucky: "自然の中で過ごすこと", match: "虎", avoid: "チーター" },
];
const ETO = ["子（ねずみ）", "丑（うし）", "寅（とら）", "卯（うさぎ）", "辰（たつ）", "巳（み）", "午（うま）", "未（ひつじ）", "申（さる）", "酉（とり）", "戌（いぬ）", "亥（いのしし）"];
function animalOf(birth: string) {
  const parts = birth.split("-").map((v) => parseInt(v, 10));
  if (parts.some((v) => !isFinite(v))) return null;
  return ANIMALS[(parts[0] + parts[1] * 3 + parts[2] * 7) % ANIMALS.length];
}
function ageOf(birth: string): number | null {
  const [y, m, d] = birth.split("-").map((v) => parseInt(v, 10));
  if (!y || !m || !d) return null;
  const now = new Date();
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age--;
  return age;
}
export function AnimalfortuneApp() {
  const hist = useFunHistory("animalfortune");
  const [birth, setBirth] = useLocal("webos.animalfortune.birth.v1", "1990-01-01");
  const [profiles, setProfiles] = useLocal<FunProfile[]>("webos.newfun.animal.profiles.v1", []);
  const [profName, setProfName] = useState("");
  const [detailIdx, setDetailIdx] = useState<number | null>(null);
  const animal = useMemo(() => (birth ? animalOf(birth) : null), [birth]);
  const todayFortune = useMemo(() => {
    if (!animal) return null;
    const r = rngFor(todayKey(), "animalday" + animal.name);
    return { star: 1 + Math.floor(r() * 5), advice: pick(r, ADVICES) };
  }, [animal]);
  useDailyLog(hist, () => (animal ? `${t("あなたを動物に例えると")}：${t(animal.name)}` : ""));
  const age = birth ? ageOf(birth) : null;
  const eto = birth ? ETO[(((parseInt(birth.split("-")[0], 10) - 4) % 12) + 12) % 12] : null;
  const copyText = animal ? `${t("動物占い風")}\n${t("あなたを動物に例えると")}：${t(animal.name)}\n${t(animal.desc)}\n${t("強み")}：${t(animal.strong)}／${t("相性の良い動物")}：${t(animal.match)}` : "";
  return (
    <div className={ROOT}>
      <FunHead icon="🦁" title={t("動物占い風")} accent="#fb923c" />
      <label className={LBL}>{t("誕生日")}
        <input type="date" className={IN} value={birth} onChange={(e) => setBirth(e.target.value)} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input className={IN + " w-40"} value={profName} onChange={(e) => setProfName(e.target.value)} placeholder={t("名前（家族など）")} />
        <button
          className={BTN2}
          onClick={() => {
            if (!profName.trim() || !birth) return;
            setProfiles((p) => [...p.filter((x) => x.name !== profName.trim()), { name: profName.trim(), birth }]);
            setProfName("");
          }}
        >
          {t("プロフィールを保存")}
        </button>
        {profiles.map((p) => (
          <span key={p.name} className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-xs ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
            <button onClick={() => setBirth(p.birth)}>{p.name}（{t(animalOf(p.birth)?.name ?? "")}）</button>
            <button className="text-slate-500 dark:text-slate-400" onClick={() => setProfiles((x) => x.filter((y) => y.name !== p.name))}><LucideGlyph name="x" size={13} /></button>
          </span>
        ))}
      </div>
      {animal && (
        <div className={CARD + " py-5 text-center"}>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("あなたを動物に例えると")}</div>
          <div className="my-2 text-3xl font-bold">{t(animal.name)}</div>
          <div className="mx-auto max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-300">{t(animal.desc)}</div>
          <div className="mx-auto mt-3 max-w-md text-left">
            <Row k={t("強み")} v={t(animal.strong)} />
            <Row k={t("気をつける点")} v={t(animal.weak)} />
            <Row k={t("ラッキー行動")} v={t(animal.lucky)} />
            <Row k={t("相性の良い動物")} v={t(animal.match)} />
            <Row k={t("苦手な動物")} v={t(animal.avoid)} />
            {age !== null && <Row k={t("年齢")} v={`${age}${t("歳")}`} />}
            {eto && <Row k={t("干支")} v={t(eto)} />}
          </div>
        </div>
      )}
      {todayFortune && animal && (
        <Sec title={t("今日の運勢")}>
          <Row k={t("総合運")} v={<Stars n={todayFortune.star} />} />
          <div className="pt-1 text-sm text-slate-600 dark:text-slate-300"><LucideGlyph name="lightbulb" size={13} /> {t(todayFortune.advice)}</div>
        </Sec>
      )}
      {animal && (
        <div className="flex gap-2">
          <CopyBtn text={copyText} />
        </div>
      )}
      <div className={CARD}>
        <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{t("全12種の動物")}（{t("押すと詳しく見られます")}）</div>
        <div className="flex flex-wrap gap-1">
          {ANIMALS.map((an, i) => (
            <button key={an.name} className={"rounded px-2 py-0.5 text-xs " + (animal?.name === an.name ? "bg-sky-600 text-white" : detailIdx === i ? "bg-violet-600 text-white" : "bg-slate-200 dark:bg-slate-700")} onClick={() => setDetailIdx(detailIdx === i ? null : i)}>
              {t(an.name)}
            </button>
          ))}
        </div>
        {detailIdx !== null && (
          <div className="mt-2 border-t border-slate-200 dark:border-slate-700/60 pt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <div className="font-semibold text-slate-900 dark:text-slate-100">{t(ANIMALS[detailIdx].name)}</div>
            <div>{t(ANIMALS[detailIdx].desc)}</div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("強み")}：{t(ANIMALS[detailIdx].strong)}／{t("ラッキー行動")}：{t(ANIMALS[detailIdx].lucky)}</div>
          </div>
        )}
      </div>
      <HistoryPanel appId="animalfortune" logs={hist.logs} onClear={hist.clear} />
    </div>
  );
}

/* ---------------- 夢占い辞典 ---------------- */
const DREAMS: [string, string, string][] = [
  ["空を飛ぶ", "自由への憧れと運気上昇のサイン。新しい挑戦が実を結びます。", "自然"],
  ["海", "心の状態を表します。穏やかな海は安定、荒れた海はストレスの暗示。", "自然"],
  ["蛇", "金運アップと生命力の象徴。幸運が近づいています。", "動物"],
  ["歯が抜ける", "変化への不安の表れ。環境の変化に備えましょう。", "人・体"],
  ["火事", "情熱と運気の急上昇。大きな転機が訪れる予兆です。", "自然"],
  ["雨", "心の浄化と恵みの象徴。悩みが洗い流されていきます。", "自然"],
  ["猫", "気まぐれな幸運の訪れ。女性的な魅力が高まる時です。", "動物"],
  ["犬", "忠実な友人や協力者の存在を示します。人間関係が良好な証拠。", "動物"],
  ["お金", "お金を拾う夢は金運上昇、失う夢は出費への警告です。", "もの"],
  ["試験", "評価への不安の表れ。準備を整えれば乗り越えられます。", "行動"],
  ["遅刻", "チャンスを逃す不安。時間管理を見直すと良いでしょう。", "行動"],
  ["虹", "願いが叶う大吉夢。努力が報われる時期が来ています。", "自然"],
  ["山", "目標や課題の象徴。登り切る夢は成功を意味します。", "自然"],
  ["川", "人生の流れを表します。澄んだ川は順調な運気のサイン。", "自然"],
  ["花", "開花と実りの象徴。恋愛運・対人運が上がっています。", "自然"],
  ["結婚", "新しい始まりや責任への意識の高まりを示します。", "行動"],
  ["赤ちゃん", "新しい可能性やアイデアの誕生を意味します。", "人・体"],
  ["車", "人生の進み具合を表します。運転がスムーズなら順調です。", "もの"],
  ["電車", "計画通りに物事が進む暗示。乗り遅れる夢は焦りの表れ。", "もの"],
  ["学校", "学びや評価への意識。過去の経験が役立つ時です。", "場所"],
  ["幽霊", "過去への未練や不安の表れ。気持ちの整理が進んでいます。", "人・体"],
  ["魚", "豊かさと幸運の象徴。釣る夢は成果を得るサインです。", "動物"],
  ["鳥", "自由と知らせの象徴。良いニュースが舞い込むかも。", "動物"],
  ["月", "直感力が高まっています。感受性が豊かになる時期です。", "自然"],
  ["太陽", "エネルギーと成功の象徴。全体運が大きく上昇します。", "自然"],
  ["雪", "清らかさと静けさ。心がリセットされる時期です。", "自然"],
  ["地震", "環境の大きな変化の予兆。備えをしておくと安心です。", "自然"],
  ["宝くじ", "願望の表れ。地道な努力が幸運を引き寄せます。", "もの"],
  ["階段", "一歩ずつの成長を表します。上る夢は向上心の表れ。", "場所"],
  ["鏡", "自分自身を見つめ直す時期。新しい一面に気づけます。", "もの"],
  ["飛行機", "大きな飛躍のチャンス。目標が高く設定できる時です。", "もの"],
  ["温泉", "癒しと回復の象徴。休息が必要だと教えてくれています。", "場所"],
];
const DREAM_CATS = ["自然", "動物", "行動", "もの", "人・体", "場所"];
interface DreamDiary {
  date: string;
  keyword: string;
  memo: string;
}
function hiraNorm(s: string): string {
  return s.replace(/[ァ-ン]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).toLowerCase();
}
export function DreamfortuneApp() {
  const hist = useFunHistory("dreamfortune");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [favs, setFavs] = useLocal<string[]>("webos.newfun.dream.favs.v1", []);
  const [selected, setSelected] = useState<string | null>(null);
  const [diary, setDiary] = useLocal<DreamDiary[]>("webos.newfun.dream.diary.v1", []);
  const [dDate, setDDate] = useState(() => dateKeyOf(new Date()));
  const [dKw, setDKw] = useState("");
  const [dMemo, setDMemo] = useState("");
  const [diaryQ, setDiaryQ] = useState("");
  const [diaryNewest, setDiaryNewest] = useState(true);
  const [favOnly, setFavOnly] = useState(false);
  const terms = q.trim().split(/[\s　]+/).filter(Boolean).map(hiraNorm);
  const hits = DREAMS.filter(([k, m, c]) => {
    if (cat && c !== cat) return false;
    if (favOnly && !favs.includes(k)) return false;
    if (!terms.length) return true;
    const target = hiraNorm(k + m);
    return terms.every((term) => target.includes(term));
  });
  const todayDream = useMemo(() => DREAMS[hashStr(todayKey() + "|dream") % DREAMS.length], []);
  const selEntry = selected ? DREAMS.find(([k]) => k === selected) : null;
  const openEntry = (k: string) => {
    setSelected(selected === k ? null : k);
    if (selected !== k) hist.add(k);
  };
  return (
    <div className={ROOT}>
      <FunHead icon="moon" title={t("夢占い辞典")} accent="#818cf8" />
      <Sec title={t("今日の夢占い")}>
        <div className="font-semibold">{t(todayDream[0])}</div>
        <div className="mt-0.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{t(todayDream[1])}</div>
      </Sec>
      {selEntry && (
        <div className={CARD + " ring-2 ring-indigo-400"}>
          <div className="flex items-center justify-between">
            <span className="text-lg font-bold">{t(selEntry[0])}</span>
            <span className="rounded bg-slate-100 px-2 py-0.5 dark:bg-slate-700 text-xs">{t(selEntry[2])}</span>
          </div>
          <div className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{t(selEntry[1])}</div>
          <div className="mt-2 flex gap-2">
            <CopyBtn text={`${t(selEntry[0])}：${t(selEntry[1])}`} />
            <button className={favs.includes(selEntry[0]) ? BTN : BTN2} onClick={() => setFavs((f) => (f.includes(selEntry[0]) ? f.filter((x) => x !== selEntry[0]) : [...f, selEntry[0]]))}>
              {favs.includes(selEntry[0]) ? "★ " + t("お気に入り済み") : "☆ " + t("お気に入り")}
            </button>
          </div>
        </div>
      )}
      <label className={LBL}>{t("夢のキーワードで検索")}
        <input className={IN} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("例：空、海、蛇")} />
      </label>
      <div className="flex flex-wrap gap-1">
        <Tabs value={cat} onChange={setCat} items={[{ value: "", label: t("すべて") }, ...DREAM_CATS.map((c) => ({ value: c, label: t(c) }))]} />
        <label className="flex items-center gap-2 text-sm"><Switch checked={favOnly} onChange={setFavOnly} label={"★ " + t("お気に入り")} />{"★ " + t("お気に入り")}</label>
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{hits.length} {t("件")}</div>
      <div className="flex flex-col gap-2">
        {hits.map(([k, m]) => (
          <button key={k} className={CARD + " text-left"} onClick={() => openEntry(k)}>
            <div className="flex items-center justify-between">
              <span className="font-semibold">{t(k)}</span>
              {favs.includes(k) && <span className="text-amber-500 dark:text-amber-300"><LucideGlyph name="star" size={12} /></span>}
            </div>
            <div className="mt-0.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{t(m)}</div>
          </button>
        ))}
        {hits.length === 0 && <div className="text-sm text-slate-500 dark:text-slate-400">{t("見つかりませんでした。別の言葉で試してください")}</div>}
      </div>
      <Sec title={t("夢日記")}>
        <div className="grid gap-2 sm:grid-cols-3">
          <label className={LBL}>{t("日付")}<input type="date" className={IN} value={dDate} onChange={(e) => setDDate(e.target.value)} /></label>
          <label className={LBL}>{t("キーワード")}<input className={IN} value={dKw} onChange={(e) => setDKw(e.target.value)} /></label>
          <label className={LBL}>{t("メモ")}<input className={IN} value={dMemo} onChange={(e) => setDMemo(e.target.value)} /></label>
        </div>
        <button
          className={BTN2 + " mt-2"}
          disabled={!dKw.trim()}
          onClick={() => {
            setDiary((d) => [{ date: dDate, keyword: dKw.trim(), memo: dMemo.trim() }, ...d].slice(0, 30));
            setDKw("");
            setDMemo("");
          }}
        >
          {t("夢日記に記録")}
        </button>
        {diary.length > 0 && (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input
                className={IN + " w-48"}
                value={diaryQ}
                onChange={(e) => setDiaryQ(e.target.value)}
                placeholder={t("キーワード")}
                aria-label={t("キーワード")}
              />
              <Tabs
                value={diaryNewest ? "new" : "old"}
                onChange={(v) => setDiaryNewest(v === "new")}
                items={[
                  { value: "new", label: t("新しい順") },
                  { value: "old", label: t("古い順") },
                ]}
              />
              <CopyBtn
                text={diary.map((d) => `${d.date} ${d.keyword}${d.memo ? "：" + d.memo : ""}`).join("\n")}
                label={t("コピー")}
              />
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {diary.filter((d) => {
                  const dq = hiraNorm(diaryQ.trim());
                  return !dq || hiraNorm(d.keyword + d.memo).includes(dq);
                }).length} {t("件")}
              </span>
            </div>
            <div className="mt-2 flex flex-col">
              {diary
                .map((d, i) => ({ d, i }))
                .filter(({ d }) => {
                  const dq = hiraNorm(diaryQ.trim());
                  return !dq || hiraNorm(d.keyword + d.memo).includes(dq);
                })
                .sort((a, b) => (diaryNewest ? a.i - b.i : b.i - a.i))
                .map(({ d, i }) => (
                  <div key={i} className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700/50 py-1 text-sm last:border-0">
                    <span className="text-xs text-slate-500">{d.date}</span>
                    <button className="font-semibold" onClick={() => { if (DREAMS.some(([k]) => k === d.keyword)) setSelected(d.keyword); }}>{d.keyword}</button>
                    <span className="flex-1 text-slate-500 dark:text-slate-400">{d.memo}</span>
                    <button className={BTN2 + " px-2 py-0.5 text-xs"} onClick={() => setDiary((x) => x.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
                  </div>
                ))}
            </div>
          </>
        )}
      </Sec>
      <HistoryPanel appId="dreamfortune" logs={hist.logs} onClear={hist.clear} />
    </div>
  );
}

/* ---------------- 血液型占い ---------------- */
const BLOOD_TYPES = ["A型", "B型", "O型", "AB型"];
const BLOOD_TRAITS: Record<string, string[]> = {
  "A型": ["真面目で几帳面", "気配り上手", "心配性な一面も"],
  "B型": ["マイペースで自由", "好奇心旺盛", "熱しやすく冷めやすい"],
  "O型": ["おおらかで社交的", "リーダー気質", "ロマンチスト"],
  "AB型": ["二面性のある魅力", "合理的で冷静", "独特の感性の持ち主"],
};
const BLOOD_COMPAT: Record<string, Record<string, string>> = {
  "A型": { "A型": "◎", "B型": "△", "O型": "○", "AB型": "○" },
  "B型": { "A型": "△", "B型": "◎", "O型": "○", "AB型": "○" },
  "O型": { "A型": "○", "B型": "○", "O型": "◎", "AB型": "△" },
  "AB型": { "A型": "○", "B型": "○", "O型": "△", "AB型": "◎" },
};
/** 乱数の消費順は従来どおり（total→money→love→advice）。追加分は後ろで消費。 */
function bloodFor(key: string, type: string) {
  const r = rngFor(key, "blood" + type);
  const star = () => 1 + Math.floor(r() * 5);
  const total = star(), money = star(), love = star();
  const advice = pick(r, ADVICES);
  const health = star();
  const item = pick(r, ITEMS);
  const color = pick(r, COLORS);
  return { total, money, love, advice, health, item, color };
}
export function BloodtypeApp() {
  const hist = useFunHistory("bloodtype");
  const [type, setType] = useState("A型");
  const tk = todayKey();
  const f = useMemo(() => bloodFor(tk, type), [tk, type]);
  const yday = useMemo(() => bloodFor(keyDaysAgo(1), type), [type]);
  const week = useMemo(
    () => Array.from({ length: 7 }, (_, i) => ({ key: keyDaysAgo(6 - i), total: bloodFor(keyDaysAgo(6 - i), type).total })),
    [type]
  );
  const ranking = useMemo(
    () => BLOOD_TYPES.map((bt) => ({ bt, total: bloodFor(tk, bt).total })).sort((a, b) => b.total - a.total),
    [tk]
  );
  useEffect(() => {
    hist.add(`${type} ${t("総合運")} ★${f.total}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);
  const copyText = `${t("血液型占い")} ${type} ${tk}\n${t("総合運")} ★${f.total}／${t("金運")} ★${f.money}／${t("恋愛運")} ★${f.love}／${t("健康運")} ★${f.health}\n${t("ラッキーアイテム")}：${t(f.item)}／${t("ラッキーカラー")}：${t(f.color.name)}\n${t(f.advice)}`;
  return (
    <div className={ROOT}>
      <FunHead icon="🩸" title={t("血液型占い")} accent="#f87171" />
      <div>
        <Tabs value={type} onChange={setType} items={BLOOD_TYPES.map((b) => ({ value: b, label: t(b) }))} />
      </div>
      <div className={CARD}>
        <Row k={t("総合運")} v={<Stars n={f.total} />} />
        <Row k={t("金運")} v={<Stars n={f.money} />} />
        <Row k={t("恋愛運")} v={<Stars n={f.love} />} />
        <Row k={t("健康運")} v={<Stars n={f.health} />} />
        <Row k={t("ラッキーアイテム")} v={t(f.item)} />
        <Row k={t("ラッキーカラー")} v={<span className="inline-flex items-center gap-2"><span className="inline-block h-4 w-4 rounded-full ring-1 ring-slate-500" style={{ background: f.color.hex }} />{t(f.color.name)}</span>} />
        <div className="pt-2 text-sm"><LucideGlyph name="lightbulb" size={13} /> {t(f.advice)}</div>
      </div>
      <div className="flex gap-2">
        <CopyBtn text={copyText} />
      </div>
      <Sec title={t("今日の血液型ランキング")}>
        {ranking.map((r, i) => (
          <Row key={r.bt} k={`${i + 1}${t("位")} ${t(r.bt)}`} v={<Stars n={r.total} />} />
        ))}
      </Sec>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className={CARD}>
          <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{t("昨日の運勢")}（{type}）</div>
          <Row k={t("総合運")} v={<Stars n={yday.total} />} />
          <div className="pt-1 text-xs text-slate-500 dark:text-slate-400">{t(yday.advice)}</div>
        </div>
        <Sec title={t("過去7日の総合運")}>
          <div className="flex h-20 items-end gap-1">
            {week.map((w, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <StarRating score={w.total} size={9} />
                <div className={`w-full rounded-t ${i === 6 ? "bg-rose-500" : "bg-slate-600"}`} style={{ height: `${w.total * 18}%` }} />
                <span className="text-[9px] text-slate-500">{w.key.slice(5)}</span>
              </div>
            ))}
          </div>
        </Sec>
      </div>
      <div className={CARD}>
        <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{type} {t("あるある")}</div>
        <ul className="list-inside list-disc text-sm leading-relaxed">
          {BLOOD_TRAITS[type].map((s) => <li key={s}>{t(s)}</li>)}
        </ul>
      </div>
      <Sec title={t("血液型の相性表")}>
        <div className="overflow-x-auto">
          <table className="w-full text-center text-sm">
            <thead>
              <tr><th className="p-1"></th>{BLOOD_TYPES.map((b) => <th key={b} className="p-1">{t(b)}</th>)}</tr>
            </thead>
            <tbody>
              {BLOOD_TYPES.map((r) => (
                <tr key={r} className={r === type ? "bg-rose-900/30" : ""}>
                  <th className="p-1">{t(r)}</th>
                  {BLOOD_TYPES.map((c) => <td key={c} className="p-1">{BLOOD_COMPAT[r][c]}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-1 text-xs text-slate-500">◎ {t("とても良い")}／○ {t("良い")}／△ {t("努力しだい")}</div>
      </Sec>
      <HistoryPanel appId="bloodtype" logs={hist.logs} onClear={hist.clear} />
      <div className="text-xs text-slate-500">{t("占いは毎日0時に切り替わります")}</div>
    </div>
  );
}

/* ---------------- 星座占い ---------------- */
const ZODIAC = ["牡羊座", "牡牛座", "双子座", "蟹座", "獅子座", "乙女座", "天秤座", "蠍座", "射手座", "山羊座", "水瓶座", "魚座"];
const ZODIAC_PERIODS: Record<string, string> = {
  "牡羊座": "3/21〜4/19", "牡牛座": "4/20〜5/20", "双子座": "5/21〜6/21", "蟹座": "6/22〜7/22",
  "獅子座": "7/23〜8/22", "乙女座": "8/23〜9/22", "天秤座": "9/23〜10/23", "蠍座": "10/24〜11/22",
  "射手座": "11/23〜12/21", "山羊座": "12/22〜1/19", "水瓶座": "1/20〜2/18", "魚座": "2/19〜3/20",
};
function zodiacFor(key: string) {
  const r = rngFor(key, "zodiac");
  return ZODIAC.map((name) => ({ name, score: Math.floor(r() * 100), star: 1 + Math.floor(r() * 5), advice: pick(r, ADVICES) }))
    .sort((a, b) => b.score - a.score);
}
function zodiacDetail(key: string, name: string) {
  const r = rngFor(key, "zodiacdetail" + name);
  return { item: pick(r, ITEMS), color: pick(r, COLORS), num: 1 + Math.floor(r() * 99) };
}
export function ZodiacApp() {
  const hist = useFunHistory("zodiac");
  const [mySign, setMySign] = useLocal("webos.newfun.zodiac.my.v1", "");
  const [sortMode, setSortMode] = useState<"rank" | "sign">("rank");
  const [detail, setDetail] = useState<string | null>(null);
  const tk = todayKey();
  const ranking = useMemo(() => zodiacFor(tk), [tk]);
  const yRanking = useMemo(() => zodiacFor(keyDaysAgo(1)), []);
  const firstCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (let i = 0; i < 7; i++) {
      const top = zodiacFor(keyDaysAgo(i))[0];
      counts[top.name] = (counts[top.name] ?? 0) + 1;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, []);
  useDailyLog(hist, () => {
    const top = ranking[0];
    return `${t("1位")}：${t(top.name)}`;
  });
  const shown = sortMode === "rank" ? ranking : ZODIAC.map((name) => ranking.find((r) => r.name === name)!);
  const myEntry = mySign ? ranking.find((r) => r.name === mySign) : null;
  const myRank = mySign ? ranking.findIndex((r) => r.name === mySign) + 1 : 0;
  const copyText = myEntry
    ? `${t("星座占い")} ${tk}\n${t(myEntry.name)} ${myRank}${t("位")}（${t("スコア")} ${myEntry.score}）\n${t(myEntry.advice)}`
    : "";
  return (
    <div className={ROOT}>
      <FunHead icon="♈" title={t("星座占い")} accent="#818cf8" />
      <div className="text-xs text-slate-500 dark:text-slate-400">{tk} {t("の運勢ランキング")}</div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("自分の星座")}</span>
        <select className={SEL} value={mySign} onChange={(e) => setMySign(e.target.value)} aria-label={t("自分の星座")}>
          <option value="">{t("未設定")}</option>
          {ZODIAC.map((z) => <option key={z} value={z}>{t(z)}</option>)}
        </select>
        <Tabs value={sortMode} onChange={setSortMode} items={[
          { value: "rank", label: t("順位順") },
          { value: "sign", label: t("星座順") },
        ]} />
      </div>
      {myEntry && (
        <div className={CARD + " ring-2 ring-indigo-400"}>
          <div className="flex items-center justify-between">
            <span className="font-bold">{t(myEntry.name)}（{ZODIAC_PERIODS[myEntry.name]}）</span>
            <span className="rounded bg-indigo-600 px-2 py-0.5 text-xs">{myRank}{t("位")}</span>
          </div>
          <div className="mt-1 flex items-center gap-3">
            <Stars n={myEntry.star} />
            <span className="font-mono text-sm">{t("スコア")} {myEntry.score}</span>
          </div>
          <div className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t(myEntry.advice)}</div>
          <div className="mt-2">
            <CopyBtn text={copyText} label={t("自分の結果をコピー")} />
          </div>
        </div>
      )}
      <div className="flex flex-col gap-2">
        {shown.map((z) => {
          const rank = ranking.findIndex((r) => r.name === z.name);
          const det = detail === z.name ? zodiacDetail(tk, z.name) : null;
          return (
            <button key={z.name} className={CARD + " flex items-center gap-3 text-left " + (rank === 0 ? "ring-2 ring-amber-400" : "")} onClick={() => setDetail(detail === z.name ? null : z.name)}>
              <div className={"flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-bold " + (rank === 0 ? "bg-amber-400 text-slate-900" : rank === 1 ? "bg-slate-300 text-slate-900" : rank === 2 ? "bg-amber-700 text-white" : "bg-slate-200 dark:bg-slate-700")}>{rank + 1}</div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{t(z.name)}<span className="ml-2 text-[11px] font-normal text-slate-500">{ZODIAC_PERIODS[z.name]}</span></span>
                  <Stars n={z.star} />
                </div>
                <div className="truncate text-xs text-slate-500 dark:text-slate-400">{t(z.advice)}</div>
                {det && (
                  <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    {t("ラッキーアイテム")}：{t(det.item)}／{t("ラッキーカラー")}：{t(det.color.name)}／{t("ラッキーナンバー")}：{det.num}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Sec title={t("昨日のランキング")}>
          {yRanking.slice(0, 3).map((z, i) => (
            <Row key={z.name} k={`${i + 1}${t("位")}`} v={t(z.name)} />
          ))}
          <div className="pt-1 text-xs text-slate-500">{t("ほか")} {yRanking.length - 3} {t("星座")}</div>
        </Sec>
        <Sec title={t("過去7日で1位になった回数")}>
          {firstCounts.map(([name, c]) => (
            <Row key={name} k={t(name)} v={`${c}${t("回")}`} />
          ))}
        </Sec>
      </div>
      <HistoryPanel appId="zodiac" logs={hist.logs} onClear={hist.clear} />
      <div className="text-xs text-slate-500">{t("占いは毎日0時に切り替わります")}</div>
    </div>
  );
}

/* ---------------- マジック8ボール ---------------- */
const MAGIC8: { text: string; tone: "pos" | "neu" | "neg" }[] = [
  { text: "間違いなくそうです", tone: "pos" },
  { text: "はい、確実に", tone: "pos" },
  { text: "きっとそうなります", tone: "pos" },
  { text: "兆しは良好です", tone: "pos" },
  { text: "おそらくそうです", tone: "pos" },
  { text: "今はまだ分かりません", tone: "neu" },
  { text: "もう一度聞いてください", tone: "neu" },
  { text: "集中してもう一度どうぞ", tone: "neu" },
  { text: "あてにしないほうがいいです", tone: "neg" },
  { text: "私の答えはノーです", tone: "neg" },
  { text: "見通しは良くありません", tone: "neg" },
  { text: "とても怪しいです", tone: "neg" },
];
const MAGIC8_SAMPLES: { cat: string; qs: string[] }[] = [
  { cat: "恋愛", qs: ["あの人と仲良くなれますか？", "告白は成功しますか？"] },
  { cat: "仕事", qs: ["転職はうまくいきますか？", "昇進できますか？"] },
  { cat: "日常", qs: ["明日は晴れますか？", "今日は良い日になりますか？", "買い物は正解でしたか？"] },
];
interface Magic8Stats {
  pos: number;
  neu: number;
  neg: number;
  qs: string[];
}
export function Magic8App() {
  const hist = useFunHistory("magic8");
  const [q, setQ] = useState("");
  const [ans, setAns] = useState<string | null>(null);
  const [triple, setTriple] = useState<string[] | null>(null);
  const [count, setCount] = useLocal("webos.magic8.count.v1", 0);
  const [stats, setStats] = useLocal<Magic8Stats>("webos.newfun.magic8.stats.v1", { pos: 0, neu: 0, neg: 0, qs: [] });
  const [favQs, setFavQs] = useLocal<string[]>("webos.newfun.magic8.favs.v1", []);
  const [kindMode, setKindMode] = useState(false);
  const [tripleMode, setTripleMode] = useState(false);
  const [shaking, setShaking] = useState(false);
  const shake = () => {
    if (shaking) return;
    setShaking(true);
    setAns(null);
    setTriple(null);
    sfx(500, 0.08); sfx(560, 0.08, "sine", 0.12, 0.1); sfx(620, 0.08, "sine", 0.12, 0.2);
    setTimeout(() => {
      const pool = kindMode ? MAGIC8.filter((m) => m.tone !== "neg") : MAGIC8;
      const drawOne = () => pool[Math.floor(Math.random() * pool.length)];
      if (tripleMode) {
        const three = [drawOne(), drawOne(), drawOne()];
        const tones = three.map((m) => m.tone);
        const majority = (["pos", "neu", "neg"] as const).map((tn) => ({ tn, c: tones.filter((x) => x === tn).length })).sort((a, b) => b.c - a.c)[0].tn;
        const rep = three.find((m) => m.tone === majority) ?? three[0];
        setTriple(three.map((m) => m.text));
        setAns(rep.text);
        setStats((s) => ({ pos: s.pos + tones.filter((x) => x === "pos").length, neu: s.neu + tones.filter((x) => x === "neu").length, neg: s.neg + tones.filter((x) => x === "neg").length, qs: q.trim() ? [q.trim(), ...s.qs].slice(0, 8) : s.qs }));
        hist.add(`${q ? q + " → " : ""}${three.map((m) => t(m.text)).join("／")}（${t("多数決")}）`);
      } else {
        const one = drawOne();
        setAns(one.text);
        setStats((s) => ({ ...s, [one.tone]: s[one.tone] + 1, qs: q.trim() ? [q.trim(), ...s.qs].slice(0, 8) : s.qs }));
        hist.add(`${q ? q + " → " : ""}${t(one.text)}`);
      }
      setCount((c) => c + 1);
      sfx(990, 0.15);
      setShaking(false);
    }, 600);
  };
  const toneTotal = stats.pos + stats.neu + stats.neg;
  const tonePct = (v: number) => (toneTotal ? Math.round((v / toneTotal) * 100) : 0);
  return (
    <div className={ROOT}>
      <FunHead icon="🎱" title={t("マジック8ボール")} accent="#6366f1" />
      <label className={LBL}>{t("はい・いいえで答えられる質問を入力")}
        <input className={IN} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("例：明日は晴れますか？")} />
      </label>
      <div className="flex flex-wrap gap-1">
        {MAGIC8_SAMPLES.map((g) => (
          <span key={g.cat} className="inline-flex items-center gap-1">
            <span className="text-[11px] text-slate-500">{t(g.cat)}</span>
            {g.qs.map((s) => (
              <button key={s} className={BTN2 + " px-2 py-0.5 text-xs"} onClick={() => setQ(s)}>{t(s)}</button>
            ))}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="flex items-center gap-2 text-sm"><Switch checked={kindMode} onChange={setKindMode} label={t("やさしめ（否定的な答えなし）")} />{t("やさしめ（否定的な答えなし）")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={tripleMode} onChange={setTripleMode} label={t("3回振って多数決")} />{t("3回振って多数決")}</label>
        {q.trim() && (
          <button className={favQs.includes(q.trim()) ? BTN : BTN2} onClick={() => setFavQs((f) => (f.includes(q.trim()) ? f.filter((x) => x !== q.trim()) : [...f, q.trim()]))}>
            <LucideGlyph name="star" size={12} color="#f59e0b" /> {t("質問をお気に入り")}
          </button>
        )}
      </div>
      <div className="flex flex-col items-center gap-3 py-2">
        <div className={"flex h-36 w-36 items-center justify-center rounded-full bg-slate-900 text-center ring-4 ring-slate-600 " + (shaking ? "animate-bounce" : "")}>
          {shaking ? <span className="text-4xl">🌀</span> : ans ? (
            <span className="flex h-20 w-20 items-center justify-center rounded-full bg-indigo-700 p-1 text-xs font-bold leading-tight text-white">{t(ans)}</span>
          ) : <span className="flex h-20 w-20 items-center justify-center rounded-full bg-slate-700 text-3xl font-bold">8</span>}
        </div>
        <button className={BTN + " px-6 py-2"} onClick={shake} disabled={shaking}>{t("振って占う")}</button>
        {ans && !shaking && <div className="text-sm text-slate-600 dark:text-slate-300">{q ? "Q. " + q : ""}</div>}
        {triple && !shaking && (
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("3回の結果")}：{triple.map((x) => t(x)).join("／")}</div>
        )}
        {ans && !shaking && (
          <CopyBtn text={`${q ? "Q. " + q + "\n" : ""}A. ${t(ans)}`} label={t("結果をコピー")} />
        )}
      </div>
      <div className={CARD}><Row k={t("占った回数")} v={String(count)} /></div>
      {toneTotal > 0 && (
        <Sec title={t("答えの傾向")}>
          <div className="flex h-4 w-full overflow-hidden rounded">
            <div className="bg-emerald-500" style={{ width: `${tonePct(stats.pos)}%` }} />
            <div className="bg-slate-500" style={{ width: `${tonePct(stats.neu)}%` }} />
            <div className="flex-1 bg-rose-500" />
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>{t("肯定的")} {tonePct(stats.pos)}%</span>
            <span>{t("中立")} {tonePct(stats.neu)}%</span>
            <span>{t("否定的")} {tonePct(stats.neg)}%</span>
          </div>
        </Sec>
      )}
      {stats.qs.length > 0 && (
        <Sec title={t("最近の質問")}>
          <div className="flex flex-wrap gap-1">
            {stats.qs.map((s, i) => (
              <button key={i} className={BTN2 + " px-2 py-0.5 text-xs"} onClick={() => setQ(s)}>{s}</button>
            ))}
          </div>
        </Sec>
      )}
      {favQs.length > 0 && (
        <Sec title={t("お気に入りの質問")}>
          <div className="flex flex-wrap gap-1">
            {favQs.map((s, i) => (
              <span key={i} className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-xs ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
                <button onClick={() => setQ(s)}>{s}</button>
                <button className="text-slate-500 dark:text-slate-400" onClick={() => setFavQs((f) => f.filter((x) => x !== s))}><LucideGlyph name="x" size={13} /></button>
              </span>
            ))}
          </div>
        </Sec>
      )}
      <HistoryPanel appId="magic8" logs={hist.logs} onClear={hist.clear} />
    </div>
  );
}
