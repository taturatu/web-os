import { useMemo, useState } from "react";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";

/* ---------------- 習慣トラッカー ---------------- */
interface Habit { id: number; name: string; days: Record<string, boolean> }
export function HabitApp() {
  const [habits, setHabits] = useLocal<Habit[]>("webos.habits", [{ id: 1, name: "運動", days: {} }]);
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const last7 = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return d.toISOString().slice(0, 10);
  }), []);
  const streak = (h: Habit) => {
    let s = 0;
    const d = new Date();
    if (!h.days[d.toISOString().slice(0, 10)]) d.setDate(d.getDate() - 1);
    while (h.days[d.toISOString().slice(0, 10)]) { s++; d.setDate(d.getDate() - 1); }
    return s;
  };
  return (
    <div className={ROOT}>
      <div className={H}>🌱 習慣トラッカー</div>
      <div className="flex flex-wrap gap-2">
        <input className={IN} value={name} onChange={(e) => setName(e.target.value)} placeholder="新しい習慣（例：読書）" />
        <button className={BTN} onClick={() => { if (name.trim()) { setHabits((p) => [...p, { id: Date.now(), name: name.trim(), days: {} }]); setName(""); setErr(""); } else setErr("習慣の名前を入力してください"); }}>追加</button>
      </div>
      {err && <p className="text-sm text-rose-300">{err}</p>}
      {habits.length === 0 && <p className="text-sm text-slate-400">まだ習慣がありません。上の欄から追加してください。</p>}
      <div className="flex flex-col gap-2">
        {habits.map((h) => (
          <div key={h.id} className="rounded bg-slate-800 p-2">
            <div className="flex items-center gap-2">
              <span className="flex-1 font-medium">{h.name}</span>
              <span className="text-xs text-amber-300">🔥 {streak(h)}日連続</span>
              <button className="text-rose-400 text-xs" onClick={() => setHabits((p) => p.filter((x) => x.id !== h.id))}>削除</button>
            </div>
            <div className="mt-2 flex gap-1">
              {last7.map((d) => (
                <button key={d} onClick={() => setHabits((p) => p.map((x) => x.id === h.id ? { ...x, days: { ...x.days, [d]: !x.days[d] } } : x))}
                  className={`flex-1 rounded py-1.5 text-xs ${h.days[d] ? "bg-emerald-600" : "bg-slate-700 text-slate-400"}`}>
                  {d.slice(5)} {h.days[d] ? "✓" : ""}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- 読書記録 ---------------- */
interface Book { id: number; title: string; author: string; stars: number; memo: string; date: string }
export function BookLogApp() {
  const [books, setBooks] = useLocal<Book[]>("webos.booklog", []);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [stars, setStars] = useState(5);
  const [err, setErr] = useState("");
  const add = () => {
    if (!title.trim()) { setErr("タイトルを入力してください"); return; }
    setErr("");
    setBooks((p) => [{ id: Date.now(), title: title.trim(), author, stars, memo: "", date: new Date().toISOString().slice(0, 10) }, ...p]);
    setTitle(""); setAuthor("");
  };
  return (
    <div className={ROOT}>
      <div className={H}>📚 読書記録</div>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>タイトル<input className={IN} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className={LBL}>著者<input className={IN} value={author} onChange={(e) => setAuthor(e.target.value)} /></label>
        <label className={LBL}>評価<select className={IN} value={stars} onChange={(e) => setStars(parseInt(e.target.value))}>{[5, 4, 3, 2, 1].map((s) => <option key={s} value={s}>{"★".repeat(s)}</option>)}</select></label>
        <button className={BTN} onClick={add}>記録</button>
      </div>
      {err && <p className="text-sm text-rose-300">{err}</p>}
      <div className="text-sm text-slate-400">これまで {books.length} 冊</div>
      {books.length === 0 && <p className="text-sm text-slate-400">まだ記録がありません。読み終わった本を記録してみましょう。</p>}
      <div className="flex flex-col gap-1">
        {books.map((b) => (
          <div key={b.id} className="flex items-center gap-2 rounded bg-slate-800 px-2 py-1.5 text-sm">
            <span className="flex-1"><b>{b.title}</b>{b.author && <span className="text-slate-400"> / {b.author}</span>}</span>
            <span className="text-amber-300">{"★".repeat(b.stars)}</span>
            <span className="text-xs text-slate-500">{b.date}</span>
            <button className="px-2.5 text-rose-400" onClick={() => setBooks((p) => p.filter((x) => x.id !== b.id))}>✕</button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- 出産予定日 ---------------- */
export function DueDateApp() {
  const [lmp, setLmp] = useState(() => new Date().toISOString().slice(0, 10));
  const r = useMemo(() => {
    const d = new Date(`${lmp}T00:00:00`);
    if (isNaN(d.getTime())) return null;
    const due = new Date(d);
    due.setDate(due.getDate() + 280);
    const now = new Date();
    const days = Math.floor((now.getTime() - d.getTime()) / 86400000);
    return { due: due.toISOString().slice(0, 10), weeks: Math.floor(days / 7), rem: days % 7, days, daysLeft: Math.ceil((due.getTime() - now.getTime()) / 86400000) };
  }, [lmp]);
  return (
    <div className={ROOT}>
      <div className={H}>👶 出産予定日・妊娠週数</div>
      <label className={LBL}>最終月経の初日<input className={IN} type="date" value={lmp} onChange={(e) => setLmp(e.target.value)} /></label>
      {!r && <p className="text-sm text-amber-300">日付を入力してください。</p>}
      {r && r.days < 0 && <p className="text-sm text-amber-300">未来の日付が選ばれています。最終月経の初日は過去の日付を入力してください。</p>}
      {r && r.days >= 0 && (
        <div className="flex flex-col gap-1 text-sm">
          <div>出産予定日：<b className="text-lg">{r.due}</b></div>
          <div>現在の妊娠週数：{r.weeks}週 {r.rem}日（目安）</div>
          <div>予定日まで：{r.daysLeft >= 0 ? `あと ${r.daysLeft} 日` : `予定日から ${-r.daysLeft} 日経過`}</div>
        </div>
      )}
      <p className="text-xs text-slate-500">※ネーゲレ法による概算です。正確な予定日は産科で確認してください。</p>
    </div>
  );
}

/* ---------------- ペット年齢換算 ---------------- */
export function PetAgeApp() {
  const [kind, setKind] = useState<"dog" | "cat">("dog");
  const [age, setAge] = useState("3");
  const human = useMemo(() => {
    const a = parseFloat(age) || 0;
    if (a <= 0) return 0;
    if (kind === "dog") return a <= 1 ? 15 * a : a <= 2 ? 15 + 9 * (a - 1) : 24 + 5 * (a - 2);
    return a <= 1 ? 15 * a : a <= 2 ? 15 + 9 * (a - 1) : 24 + 4 * (a - 2);
  }, [kind, age]);
  return (
    <div className={ROOT}>
      <div className={H}>🐾 ペット年齢換算</div>
      <div className="flex gap-2">
        <button className={kind === "dog" ? BTN : BTN2} onClick={() => setKind("dog")}>🐶 犬</button>
        <button className={kind === "cat" ? BTN : BTN2} onClick={() => setKind("cat")}>🐱 猫</button>
      </div>
      <label className={LBL}>{kind === "dog" ? "犬" : "猫"}の年齢（歳）<input className={IN} type="number" step="0.5" min="0" value={age} onChange={(e) => setAge(e.target.value)} /></label>
      {(parseFloat(age) || 0) > 0
        ? <div className="text-xl">人間でいうと約 <b>{Math.round(human)} 歳</b></div>
        : <p className="text-sm text-amber-300">年齢に正の数値を入力してください。</p>}
    </div>
  );
}

/* ---------------- 和暦変換 ---------------- */
const ERAS: { name: string; start: string }[] = [
  { name: "令和", start: "2019-05-01" }, { name: "平成", start: "1989-01-08" },
  { name: "昭和", start: "1926-12-25" }, { name: "大正", start: "1912-07-30" }, { name: "明治", start: "1868-01-25" },
];
const ETO = ["申", "酉", "戌", "亥", "子", "丑", "寅", "卯", "辰", "巳", "午", "未"];
export function WarekiApp() {
  const [date, setDate] = useState("1976-04-19");
  const r = useMemo(() => {
    const d = new Date(`${date}T00:00:00`);
    if (isNaN(d.getTime())) return null;
    const era = ERAS.find((e) => date >= e.start) ?? ERAS[ERAS.length - 1];
    const eraYear = d.getFullYear() - new Date(`${era.start}T00:00:00`).getFullYear() + 1;
    return { era: era.name, eraYear: eraYear === 1 ? "元" : String(eraYear), eto: ETO[d.getFullYear() % 12] };
  }, [date]);
  return (
    <div className={ROOT}>
      <div className={H}>📜 和暦・干支変換</div>
      <label className={LBL}>西暦の日付<input className={IN} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      {!r && <p className="text-sm text-amber-300">日付を入力してください。</p>}
      {r && date < ERAS[ERAS.length - 1].start && <p className="text-sm text-amber-300">明治より前の日付は和暦に変換できません（干支のみ表示しています）。</p>}
      {r && <div className="text-2xl">{date >= ERAS[ERAS.length - 1].start && <>{r.era}<b>{r.eraYear}年</b></>}<span className="ml-3 text-base text-slate-400">干支：{r.eto}年</span></div>}
      <div className="flex flex-col gap-0.5 text-sm text-slate-400">
        {ERAS.map((e) => <div key={e.name}>{e.name}：{e.start} 〜</div>)}
      </div>
    </div>
  );
}

/* ---------------- 料理の換算 ---------------- */
const ING: Record<string, { tbsp: number; cup: number }> = {
  "水・牛乳": { tbsp: 15, cup: 200 }, "小麦粉": { tbsp: 9, cup: 110 }, "砂糖（上白糖）": { tbsp: 9, cup: 130 },
  "塩": { tbsp: 18, cup: 240 }, "醤油": { tbsp: 18, cup: 200 }, "油": { tbsp: 12, cup: 180 }, "片栗粉": { tbsp: 9, cup: 110 }, "パン粉": { tbsp: 3, cup: 40 },
};
export function CookingApp() {
  const [ing, setIng] = useState("小麦粉");
  const [amount, setAmount] = useState("100");
  const [unit, setUnit] = useState<"g" | "tbsp" | "cup">("g");
  const g = useMemo(() => {
    const a = parseFloat(amount) || 0;
    const t = ING[ing];
    return unit === "g" ? a : unit === "tbsp" ? a * t.tbsp : a * t.cup;
  }, [ing, amount, unit]);
  const t = ING[ing];
  return (
    <div className={ROOT}>
      <div className={H}>🍳 料理の換算（g ⇔ 大さじ・カップ）</div>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>材料<select className={IN} value={ing} onChange={(e) => setIng(e.target.value)}>{Object.keys(ING).map((k) => <option key={k}>{k}</option>)}</select></label>
        <label className={LBL}>量<input className={IN} type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className={LBL}>単位<select className={IN} value={unit} onChange={(e) => setUnit(e.target.value as "g" | "tbsp" | "cup")}><option value="g">グラム</option><option value="tbsp">大さじ</option><option value="cup">カップ(200ml)</option></select></label>
      </div>
      {!(parseFloat(amount) > 0) ? <p className="text-sm text-amber-300">量に正の数値を入力してください。</p> : (
      <div className="flex flex-col gap-1 text-lg">
        <div>{g.toFixed(0)} g</div>
        <div>大さじ 約 {(g / t.tbsp).toFixed(1)} 杯</div>
        <div>カップ 約 {(g / t.cup).toFixed(2)} 杯</div>
      </div>)}
    </div>
  );
}

/* ---------------- サイズ換算 ---------------- */
const SHOES: [number, number, number, number][] = [
  [22, 4, 3.5, 36], [23, 5, 4.5, 37], [24, 6, 5.5, 38.5], [25, 7, 6.5, 40], [26, 8, 7.5, 41.5],
  [27, 9, 8.5, 42.5], [28, 10, 9.5, 44], [29, 11, 10.5, 45.5], [30, 12, 11.5, 47],
];
export function ShoeSizeApp() {
  const [jp, setJp] = useState(27);
  const row = SHOES.reduce((best, r) => Math.abs(r[0] - jp) < Math.abs(best[0] - jp) ? r : best, SHOES[0]);
  return (
    <div className={ROOT}>
      <div className={H}>👟 サイズ換算（靴）</div>
      <label className={LBL}>日本サイズ（cm）：{jp}<input type="range" min={20} max={31} step={0.5} value={jp} onChange={(e) => setJp(parseFloat(e.target.value))} className="w-full max-w-md" /></label>
      <div className="grid max-w-md grid-cols-4 gap-2 text-center">
        {[["日本", `${row[0]} cm`], ["US", `${row[1]}`], ["UK", `${row[2]}`], ["EU", `${row[3]}`]].map(([k, v]) => (
          <div key={k} className="rounded bg-slate-800 p-3"><div className="text-xs text-slate-400">{k}</div><div className="text-lg font-bold">{v}</div></div>
        ))}
      </div>
      <p className="text-xs text-slate-500">※メンズの一般的な換算表です。メーカーにより異なります。</p>
    </div>
  );
}

/* ---------------- 燃費 ---------------- */
export function FuelApp() {
  const phone = usePhoneLayout();
  const [km, setKm] = useState("300");
  const [liter, setLiter] = useState("20");
  const [price, setPrice] = useState("170");
  const K = parseFloat(km) || 0, L = parseFloat(liter) || 0, P = parseFloat(price) || 0;
  return (
    <div className={ROOT}>
      <div className={H}>⛽ 燃費・燃料代計算</div>
      <div className={phone ? "grid max-w-md grid-cols-1 gap-2" : "grid max-w-md grid-cols-3 gap-2"}>
        <label className={LBL}>走行距離（km）<input className={IN} type="number" value={km} onChange={(e) => setKm(e.target.value)} /></label>
        <label className={LBL}>給油量（L）<input className={IN} type="number" value={liter} onChange={(e) => setLiter(e.target.value)} /></label>
        <label className={LBL}>単価（円/L）<input className={IN} type="number" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
      </div>
      {(K < 0 || L < 0 || P < 0) ? <p className="text-sm text-amber-300">マイナスの値では計算できません。</p> : (
      <div className="flex flex-col gap-1 text-sm">
        <div>燃費：<b className="text-lg">{L > 0 ? (K / L).toFixed(1) : "—"} km/L</b></div>
        <div>燃料代：¥{(L * P).toLocaleString()}／1kmあたり約 {K > 0 ? ((L * P) / K).toFixed(1) : "—"} 円</div>
      </div>)}
    </div>
  );
}
