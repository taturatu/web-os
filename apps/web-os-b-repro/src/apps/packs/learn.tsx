import { useEffect, useMemo, useRef, useState } from "react";
import { BTN, BTN2, H, IN, ROOT, useLocal } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";

/* ---------------- フラッシュカード ---------------- */
interface Card { id: number; front: string; back: string }
export function FlashcardsApp() {
  const [cards, setCards] = useLocal<Card[]>("webos.flashcards", [
    { id: 1, front: "久留米大学附設中の入試日は？", back: "2027年1月23日" },
    { id: 2, front: "目標点は？", back: "320点（500点満点）" },
  ]);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [err, setErr] = useState("");
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [study, setStudy] = useState(false);
  const cur = cards[idx % Math.max(1, cards.length)];
  return (
    <div className={ROOT}>
      <div className={H}>🗂️ フラッシュカード</div>
      <div className="flex gap-2">
        <button className={!study ? BTN : BTN2} onClick={() => setStudy(false)}>カード管理</button>
        <button className={study ? BTN : BTN2} onClick={() => { setStudy(true); setFlipped(false); }}>学習モード</button>
      </div>
      {!study ? (
        <>
          <div className="flex flex-wrap gap-2">
            <input className={IN} value={front} onChange={(e) => setFront(e.target.value)} placeholder="表（問題）" />
            <input className={IN} value={back} onChange={(e) => setBack(e.target.value)} placeholder="裏（答え）" />
            <button className={BTN} onClick={() => { if (front.trim() && back.trim()) { setCards((p) => [...p, { id: Date.now(), front, back }]); setFront(""); setBack(""); setErr(""); } else setErr("表（問題）と裏（答え）の両方を入力してください"); }}>追加</button>
          </div>
          {err && <p className="text-sm text-rose-300">{err}</p>}
          {cards.length === 0 && <p className="text-sm text-slate-400">カードがまだありません。上の欄から追加してください。</p>}
          <div className="flex flex-col gap-1">
            {cards.map((c) => (
              <div key={c.id} className="flex items-center gap-2 rounded bg-slate-800 px-2 py-1 text-sm">
                <span className="flex-1">{c.front}</span><span className="text-slate-400">→ {c.back}</span>
                <button className="px-2.5 text-rose-400" onClick={() => setCards((p) => p.filter((x) => x.id !== c.id))}>✕</button>
              </div>
            ))}
          </div>
        </>
      ) : cards.length === 0 ? <p className="text-slate-400">カードがありません</p> : (
        <div className="flex flex-col items-center gap-4 py-4">
          <button onClick={() => setFlipped((f) => !f)} className="flex min-h-40 w-full max-w-md items-center justify-center rounded-xl bg-slate-800 p-6 text-center text-xl ring-2 ring-sky-600">
            {flipped ? cur.back : cur.front}
          </button>
          <div className="text-sm text-slate-400">{(idx % cards.length) + 1} / {cards.length}（タップで裏返す）</div>
          <div className="flex gap-2">
            <button className={BTN2} onClick={() => { setIdx((i) => (i - 1 + cards.length) % cards.length); setFlipped(false); }}>← 前</button>
            <button className={BTN2} onClick={() => { setIdx(Math.floor(Math.random() * cards.length)); setFlipped(false); }}>🔀 ランダム</button>
            <button className={BTN2} onClick={() => { setIdx((i) => (i + 1) % cards.length); setFlipped(false); }}>次 →</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- 計算ドリル ---------------- */
export function MathDrillApp() {
  const [op, setOp] = useState<"mix" | "+" | "-" | "*" | "/">("mix");
  const [q, setQ] = useState<{ text: string; ans: number } | null>(null);
  const [inp, setInp] = useState("");
  const [score, setScore] = useState(0);
  const [total, setTotal] = useState(0);
  const [left, setLeft] = useState(0);
  const timer = useRef<number | null>(null);
  const next = () => {
    const ops = op === "mix" ? ["+", "-", "*", "/"] : [op];
    const o = ops[Math.floor(Math.random() * ops.length)];
    let a = 1 + Math.floor(Math.random() * 89), b = 1 + Math.floor(Math.random() * 89);
    if (o === "*") { a = 2 + Math.floor(Math.random() * 11); b = 2 + Math.floor(Math.random() * 11); }
    if (o === "/") { b = 2 + Math.floor(Math.random() * 11); a = b * (1 + Math.floor(Math.random() * 11)); }
    if (o === "-" && b > a) [a, b] = [b, a];
    const ans = o === "+" ? a + b : o === "-" ? a - b : o === "*" ? a * b : a / b;
    setQ({ text: `${a} ${o === "*" ? "×" : o === "/" ? "÷" : o} ${b} = ?`, ans });
    setInp("");
  };
  const start = () => {
    setScore(0); setTotal(0); setLeft(60); next();
    if (timer.current) clearInterval(timer.current);
    timer.current = window.setInterval(() => setLeft((v) => { if (v <= 1) { if (timer.current) clearInterval(timer.current); return 0; } return v - 1; }), 1000);
  };
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);
  const answer = () => {
    if (!q || left <= 0) return;
    if (inp.trim() === "" || !Number.isFinite(parseFloat(inp))) return;
    setTotal((t) => t + 1);
    if (parseFloat(inp) === q.ans) setScore((s) => s + 1);
    next();
  };
  return (
    <div className={ROOT}>
      <div className={H}>✏️ 計算ドリル（60秒）</div>
      <div className="flex flex-wrap items-center gap-2">
        <select className={IN} value={op} onChange={(e) => setOp(e.target.value as typeof op)}>
          <option value="mix">ミックス</option><option value="+">たし算</option><option value="-">ひき算</option><option value="*">かけ算</option><option value="/">わり算</option>
        </select>
        <button className={BTN} onClick={start}>スタート</button>
        <span className="font-mono">残り {left} 秒</span>
        <span>スコア {score} / {total}</span>
      </div>
      {q && left > 0 ? (
        <div className="flex items-center gap-3 py-4 phone-wrap">
          <span className="font-mono text-4xl">{q.text}</span>
          <input className={`${IN} w-28 font-mono text-2xl`} value={inp} autoFocus onChange={(e) => setInp(e.target.value)} onKeyDown={(e) => e.key === "Enter" && answer()} />
          <button className={BTN} onClick={answer}>回答</button>
        </div>
      ) : <p className="text-slate-400">{total > 0 ? `終了！ ${total}問中 ${score}問正解` : "スタートを押してね"}</p>}
    </div>
  );
}

/* ---------------- 漢字読みクイズ ---------------- */
const KANJI: [string, string][] = [
  ["挨拶", "あいさつ"], ["相殺", "そうさい"], ["立腹", "りっぷく"], ["進捗", "しんちょく"], ["遵守", "じゅんしゅ"],
  ["惜敗", "せきはい"], ["完遂", "かんすい"], ["建立", "こんりゅう"], ["添付", "てんぷ"], ["汎用", "はんよう"],
  ["約款", "やっかん"], ["重複", "ちょうふく"], ["相違", "そうい"], ["斡旋", "あっせん"], ["喫緊", "きっきん"],
  ["漸く", "ようやく"], ["暫く", "しばらく"], ["専ら", "もっぱら"], ["甚だ", "はなはだ"], ["強ち", "あながち"],
  ["態と", "わざと"], ["疎か", "おろそか"], ["呆気", "あっけ"], ["貼付", "ちょうふ"],
];
function Quiz({ data, label }: { data: [string, string][]; label: string }) {
  const [idx, setIdx] = useState(() => Math.floor(Math.random() * data.length));
  const [score, setScore] = useState(0);
  const [total, setTotal] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const options = useMemo(() => {
    const correct = data[idx][1];
    const others = data.filter((_, i) => i !== idx).map((d) => d[1]).sort(() => Math.random() - 0.5).slice(0, 3);
    return [...others, correct].sort(() => Math.random() - 0.5);
  }, [idx, data]);
  return (
    <div className={ROOT}>
      <div className={H}>{label}</div>
      <div className="text-sm text-slate-400">スコア {score} / {total}</div>
      <div className="py-3 text-center text-5xl font-bold">{data[idx][0]}</div>
      <div className="mx-auto grid w-full max-w-md grid-cols-2 gap-2">
        {options.map((o) => (
          <button key={o} disabled={picked !== null}
            className={`rounded px-3 py-2.5 ${picked === null ? "bg-slate-700 hover:bg-slate-600" : o === data[idx][1] ? "bg-emerald-600" : o === picked ? "bg-rose-600" : "bg-slate-800 text-slate-500"}`}
            onClick={() => { setPicked(o); setTotal((t) => t + 1); if (o === data[idx][1]) setScore((s) => s + 1); }}>
            {o}
          </button>
        ))}
      </div>
      {picked !== null && <button className={BTN} onClick={() => { setIdx((cur) => { if (data.length <= 1) return cur; let n = cur; while (n === cur) n = Math.floor(Math.random() * data.length); return n; }); setPicked(null); }}>次の問題 →</button>}
    </div>
  );
}
export function KanjiQuizApp() { return <Quiz data={KANJI} label="📖 漢字読みクイズ（難読編）" />; }

/* ---------------- 英単語クイズ ---------------- */
const WORDS: [string, string][] = [
  ["apple", "りんご"], ["bridge", "橋"], ["courage", "勇気"], ["journey", "旅"], ["knowledge", "知識"],
  ["mountain", "山"], ["necessary", "必要な"], ["opposite", "反対の"], ["popular", "人気のある"], ["question", "質問"],
  ["remember", "覚えている"], ["science", "科学"], ["tomorrow", "明日"], ["umbrella", "傘"], ["village", "村"],
  ["window", "窓"], ["yesterday", "昨日"], ["dangerous", "危険な"], ["environment", "環境"], ["favorite", "お気に入りの"],
  ["government", "政府"], ["hospital", "病院"], ["important", "重要な"], ["language", "言語"], ["medicine", "薬"],
  ["neighbor", "隣人"], ["practice", "練習"], ["quiet", "静かな"], ["restaurant", "レストラン"], ["suddenly", "突然"],
];
export function EnglishQuizApp() { return <Quiz data={WORDS} label="🔤 英単語クイズ" />; }

/* ---------------- 都道府県クイズ ---------------- */
const PREFS: [string, string][] = [
  ["北海道", "札幌市"], ["青森県", "青森市"], ["岩手県", "盛岡市"], ["宮城県", "仙台市"], ["秋田県", "秋田市"],
  ["山形県", "山形市"], ["福島県", "福島市"], ["茨城県", "水戸市"], ["栃木県", "宇都宮市"], ["群馬県", "前橋市"],
  ["埼玉県", "さいたま市"], ["千葉県", "千葉市"], ["東京都", "新宿区（東京）"], ["神奈川県", "横浜市"], ["新潟県", "新潟市"],
  ["富山県", "富山市"], ["石川県", "金沢市"], ["福井県", "福井市"], ["山梨県", "甲府市"], ["長野県", "長野市"],
  ["岐阜県", "岐阜市"], ["静岡県", "静岡市"], ["愛知県", "名古屋市"], ["三重県", "津市"], ["滋賀県", "大津市"],
  ["京都府", "京都市"], ["大阪府", "大阪市"], ["兵庫県", "神戸市"], ["奈良県", "奈良市"], ["和歌山県", "和歌山市"],
  ["鳥取県", "鳥取市"], ["島根県", "松江市"], ["岡山県", "岡山市"], ["広島県", "広島市"], ["山口県", "山口市"],
  ["徳島県", "徳島市"], ["香川県", "高松市"], ["愛媛県", "松山市"], ["高知県", "高知市"], ["福岡県", "福岡市"],
  ["佐賀県", "佐賀市"], ["長崎県", "長崎市"], ["熊本県", "熊本市"], ["大分県", "大分市"], ["宮崎県", "宮崎市"],
  ["鹿児島県", "鹿児島市"], ["沖縄県", "那覇市"],
];
export function PrefQuizApp() {
  const data = useMemo(() => PREFS.map(([p, c]) => [`${p}の県庁所在地は？`, c] as [string, string]), []);
  return <Quiz data={data} label="🗾 都道府県クイズ（県庁所在地）" />;
}

/* ---------------- 世界の首都クイズ ---------------- */
const CAPITALS: [string, string][] = [
  ["フランス", "パリ"], ["イギリス", "ロンドン"], ["ドイツ", "ベルリン"], ["イタリア", "ローマ"], ["スペイン", "マドリード"],
  ["中国", "北京"], ["韓国", "ソウル"], ["アメリカ", "ワシントンD.C."], ["カナダ", "オタワ"], ["ブラジル", "ブラジリア"],
  ["オーストラリア", "キャンベラ"], ["インド", "ニューデリー"], ["タイ", "バンコク"], ["ベトナム", "ハノイ"], ["エジプト", "カイロ"],
  ["ロシア", "モスクワ"], ["トルコ", "アンカラ"], ["スイス", "ベルン"], ["オランダ", "アムステルダム"], ["スウェーデン", "ストックホルム"],
  ["ノルウェー", "オスロ"], ["フィンランド", "ヘルシンキ"], ["デンマーク", "コペンハーゲン"], ["ポーランド", "ワルシャワ"], ["ギリシャ", "アテネ"],
  ["ポルトガル", "リスボン"], ["アイルランド", "ダブリン"], ["ニュージーランド", "ウェリントン"], ["南アフリカ", "プレトリア"], ["ケニア", "ナイロビ"],
  ["メキシコ", "メキシコシティ"], ["アルゼンチン", "ブエノスアイレス"], ["ペルー", "リマ"], ["チリ", "サンティアゴ"], ["インドネシア", "ジャカルタ"],
  ["フィリピン", "マニラ"], ["マレーシア", "クアラルンプール"], ["シンガポール", "シンガポール"], ["モンゴル", "ウランバートル"], ["ネパール", "カトマンズ"],
];
export function CapitalQuizApp() {
  const data = useMemo(() => CAPITALS.map(([c, cap]) => [`${c}の首都は？`, cap] as [string, string]), []);
  return <Quiz data={data} label="🌏 世界の首都クイズ" />;
}

/* ---------------- 周期表 ---------------- */
const CATNAME: Record<string, string> = { a: "アルカリ金属", b: "アルカリ土類金属", t: "遷移金属", p: "貧金属", m: "半金属", n: "非金属", h: "ハロゲン", g: "希ガス", l: "ランタノイド", c: "アクチノイド", u: "不明" };
const CATCOLOR: Record<string, string> = { a: "bg-rose-700", b: "bg-orange-700", t: "bg-amber-700", p: "bg-teal-700", m: "bg-cyan-800", n: "bg-emerald-700", h: "bg-violet-700", g: "bg-indigo-700", l: "bg-pink-800", c: "bg-fuchsia-800", u: "bg-slate-700" };
const ELEMENTS = "H:水素:n,He:ヘリウム:g,Li:リチウム:a,Be:ベリリウム:b,B:ホウ素:m,C:炭素:n,N:窒素:n,O:酸素:n,F:フッ素:h,Ne:ネオン:g,Na:ナトリウム:a,Mg:マグネシウム:b,Al:アルミニウム:p,Si:ケイ素:m,P:リン:n,S:硫黄:n,Cl:塩素:h,Ar:アルゴン:g,K:カリウム:a,Ca:カルシウム:b,Sc:スカンジウム:t,Ti:チタン:t,V:バナジウム:t,Cr:クロム:t,Mn:マンガン:t,Fe:鉄:t,Co:コバルト:t,Ni:ニッケル:t,Cu:銅:t,Zn:亜鉛:t,Ga:ガリウム:p,Ge:ゲルマニウム:m,As:ヒ素:m,Se:セレン:n,Br:臭素:h,Kr:クリプトン:g,Rb:ルビジウム:a,Sr:ストロンチウム:b,Y:イットリウム:t,Zr:ジルコニウム:t,Nb:ニオブ:t,Mo:モリブデン:t,Tc:テクネチウム:t,Ru:ルテニウム:t,Rh:ロジウム:t,Pd:パラジウム:t,Ag:銀:t,Cd:カドミウム:t,In:インジウム:p,Sn:スズ:p,Sb:アンチモン:m,Te:テルル:m,I:ヨウ素:h,Xe:キセノン:g,Cs:セシウム:a,Ba:バリウム:b,La:ランタン:l,Ce:セリウム:l,Pr:プラセオジム:l,Nd:ネオジム:l,Pm:プロメチウム:l,Sm:サマリウム:l,Eu:ユウロピウム:l,Gd:ガドリニウム:l,Tb:テルビウム:l,Dy:ジスプロシウム:l,Ho:ホルミウム:l,Er:エルビウム:l,Tm:ツリウム:l,Yb:イッテルビウム:l,Lu:ルテチウム:l,Hf:ハフニウム:t,Ta:タンタル:t,W:タングステン:t,Re:レニウム:t,Os:オスミウム:t,Ir:イリジウム:t,Pt:白金:t,Au:金:t,Hg:水銀:t,Tl:タリウム:p,Pb:鉛:p,Bi:ビスマス:p,Po:ポロニウム:p,At:アスタチン:h,Rn:ラドン:g,Fr:フランシウム:a,Ra:ラジウム:b,Ac:アクチニウム:c,Th:トリウム:c,Pa:プロトアクチニウム:c,U:ウラン:c,Np:ネプツニウム:c,Pu:プルトニウム:c,Am:アメリシウム:c,Cm:キュリウム:c,Bk:バークリウム:c,Cf:カリホルニウム:c,Es:アインスタイニウム:c,Fm:フェルミウム:c,Md:メンデレビウム:c,No:ノーベリウム:c,Lr:ローレンシウム:c,Rf:ラザホージウム:t,Db:ドブニウム:t,Sg:シーボーギウム:t,Bh:ボーリウム:t,Hs:ハッシウム:t,Mt:マイトネリウム:u,Ds:ダームスタチウム:u,Rg:レントゲニウム:u,Cn:コペルニシウム:u,Nh:ニホニウム:u,Fl:フレロビウム:u,Mc:モスコビウム:u,Lv:リバモリウム:u,Ts:テネシン:u,Og:オガネソン:u"
  .split(",").map((s, i) => { const [sym, name, cat] = s.split(":"); return { num: i + 1, sym, name, cat }; });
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
export function PeriodicTableApp() {
  const phone = usePhoneLayout();
  const [sel, setSel] = useState(26);
  const el = ELEMENTS[sel - 1];
  return (
    <div className={ROOT}>
      <div className={H}>⚗️ 元素周期表</div>
      {phone && <p className="text-xs text-slate-500">表は横スクロールできます。セルをタップすると下に詳細が出ます。</p>}
      <div className="overflow-x-auto phone-scroll-x">
      <div className={`grid gap-0.5 tap-dense ${phone ? "min-w-[756px]" : "min-w-[680px]"}`} style={{ gridTemplateColumns: "repeat(18, minmax(0,1fr))" }}>
        {ELEMENTS.map((e) => {
          const [row, col] = posOf(e.num);
          return (
            <button key={e.num} onClick={() => setSel(e.num)} title={`${e.num} ${e.name}`}
              className={`${CATCOLOR[e.cat]} rounded-sm py-1 text-center font-mono text-[10px] leading-tight ${sel === e.num ? "ring-2 ring-white" : ""}`}
              style={{ gridRow: row, gridColumn: col }}>
              <div className="text-[8px] opacity-75">{e.num}</div>{e.sym}
            </button>
          );
        })}
        <div className="rounded-sm bg-pink-900/50 py-1 text-center text-[9px]" style={{ gridRow: 6, gridColumn: 3 }}>57-71</div>
        <div className="rounded-sm bg-fuchsia-900/50 py-1 text-center text-[9px]" style={{ gridRow: 7, gridColumn: 3 }}>89-103</div>
      </div>
      </div>
      <div className="rounded bg-slate-800 p-3 text-sm">
        <span className="font-mono text-2xl font-bold">{el.sym}</span>
        <span className="ml-2 text-lg">{el.name}</span>
        <span className="ml-2 text-slate-400">原子番号 {el.num}／{CATNAME[el.cat]}</span>
      </div>
      <div className="flex flex-wrap gap-1 text-[10px]">
        {Object.entries(CATNAME).map(([k, v]) => <span key={k} className={`${CATCOLOR[k]} rounded px-1.5 py-0.5`}>{v}</span>)}
      </div>
    </div>
  );
}

/* ---------------- タイピングテスト ---------------- */
const SENTENCES = [
  "The quick brown fox jumps over the lazy dog.",
  "Programming is the art of telling a computer what to do.",
  "Practice makes perfect, so keep typing every day.",
  "A journey of a thousand miles begins with a single step.",
  "Technology connects people across the whole world.",
];
export function TypingTestApp() {
  const [target, setTarget] = useState(SENTENCES[0]);
  const [inp, setInp] = useState("");
  const [startAt, setStartAt] = useState<number | null>(null);
  const [done, setDone] = useState<{ wpm: number; acc: number } | null>(null);
  const onType = (v: string) => {
    if (startAt === null && v.length > 0) setStartAt(Date.now());
    setInp(v);
    if (v === target) {
      const started = startAt ?? Date.now();
      const mins = Math.max((Date.now() - started) / 60000, 1 / 60);
      const wpm = Math.round(target.split(" ").length / mins);
      setDone({ wpm: Number.isFinite(wpm) ? wpm : 0, acc: 100 });
    }
  };
  const accNow = inp.length ? Math.round((inp.split("").filter((c, i) => c === target[i]).length / inp.length) * 100) : 100;
  const reset = (s: string) => { setTarget(s); setInp(""); setStartAt(null); setDone(null); };
  return (
    <div className={ROOT}>
      <div className={H}>⌨️ タイピングテスト（英語・WPM）</div>
      <div className="flex flex-wrap gap-1">
        {SENTENCES.map((s, i) => <button key={i} className={target === s ? BTN : BTN2} onClick={() => reset(s)}>文{i + 1}</button>)}
      </div>
      <div className="rounded bg-slate-800 p-3 font-mono text-lg leading-relaxed">
        {target.split("").map((c, i) => (
          <span key={i} className={i < inp.length ? (inp[i] === c ? "text-emerald-300" : "bg-rose-600 text-white") : "text-slate-400"}>{c}</span>
        ))}
      </div>
      <input className={`${IN} font-mono`} value={inp} onChange={(e) => onType(e.target.value)} placeholder="ここにタイプ（正確に入力すると完了）" disabled={!!done} />
      <div className="text-sm">正確さ：{accNow}%{done && <span className="ml-3 text-lg text-emerald-300">完了！ {done.wpm} WPM</span>}</div>
    </div>
  );
}
