import { useMemo, useState } from "react";
import { BTN, H, IN, ROOT, beep } from "./shared";

const TA = "min-h-32 w-full rounded bg-slate-900 p-2 font-mono text-sm text-slate-100 outline-none ring-1 ring-slate-700 focus:ring-sky-500";

/* ---------------- テキスト比較 ---------------- */
export function DiffApp() {
  const [a, setA] = useState("吾輩は猫である。\n名前はまだ無い。");
  const [b, setB] = useState("吾輩は猫である。\n名前はまだない。");
  const rows = useMemo(() => {
    const la = a.split("\n"), lb = b.split("\n");
    const max = Math.max(la.length, lb.length);
    return Array.from({ length: max }, (_, i) => ({ l: la[i], r: lb[i], same: la[i] === lb[i] }));
  }, [a, b]);
  return (
    <div className={ROOT}>
      <div className={H}>🔀 テキスト比較（行単位）</div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <textarea className={TA} value={a} onChange={(e) => setA(e.target.value)} placeholder="元のテキスト" />
        <textarea className={TA} value={b} onChange={(e) => setB(e.target.value)} placeholder="新しいテキスト" />
      </div>
      <div className="flex flex-col gap-0.5 font-mono text-xs">
        {rows.map((r, i) => (
          <div key={i} className={`grid grid-cols-1 gap-2 rounded px-2 py-0.5 sm:grid-cols-2 ${r.same ? "bg-slate-800/50 text-slate-400" : "bg-rose-900/40 text-rose-200"}`}>
            <span>{r.l ?? "（なし）"}</span><span>{r.r ?? "（なし）"}</span>
          </div>
        ))}
      </div>
      <div className="text-sm">異なる行：{rows.filter((r) => !r.same).length} / {rows.length}</div>
    </div>
  );
}

/* ---------------- 単語頻度 ---------------- */
export function WordFreqApp() {
  const [text, setText] = useState("the quick brown fox jumps over the lazy dog. The dog was not amused.");
  const freq = useMemo(() => {
    const words = text.toLowerCase().match(/[a-z0-9]+|[ぁ-んァ-ヶ一-龥]+/g) ?? [];
    const m = new Map<string, number>();
    for (const w of words) m.set(w, (m.get(w) ?? 0) + 1);
    return [...m.entries()].sort((x, y) => y[1] - x[1]);
  }, [text]);
  const max = freq[0]?.[1] ?? 1;
  return (
    <div className={ROOT}>
      <div className={H}>📊 単語頻度カウンタ</div>
      <textarea className={TA} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex flex-col gap-1">
        {freq.slice(0, 30).map(([w, c]) => (
          <div key={w} className="flex items-center gap-2 text-sm">
            <span className="w-28 truncate">{w}</span>
            <div className="h-3 flex-1 overflow-hidden rounded bg-slate-800"><div className="h-full rounded bg-violet-500" style={{ width: `${Math.max(4, (c / max) * 100)}%` }} /></div>
            <span>{c}</span>
          </div>
        ))}
      </div>
      {freq.length === 0 && <p className="text-sm text-slate-500">単語がまだありません。テキストを入力してください。</p>}
      <div className="text-xs text-slate-500">ユニーク {freq.length} 語</div>
    </div>
  );
}

/* ---------------- 正規表現テスター ---------------- */
export function RegexApp() {
  const [pattern, setPattern] = useState("\\d+");
  const [flags, setFlags] = useState("g");
  const [text, setText] = useState("注文番号は 12345、金額は 9800 円です。電話 090-1234-5678");
  const res = useMemo(() => {
    try {
      const re = new RegExp(pattern, flags.includes("g") ? flags : flags + "g");
      const matches = [...text.matchAll(re)].map((m) => ({ full: m[0], idx: m.index ?? 0 }));
      return { matches, err: "" };
    } catch (e) {
      return { matches: [], err: e instanceof Error ? e.message : "エラー" };
    }
  }, [pattern, flags, text]);
  return (
    <div className={ROOT}>
      <div className={H}>🧪 正規表現テスター</div>
      <div className="flex gap-2 phone-stack">
        <input className={`${IN} flex-1 font-mono`} value={pattern} onChange={(e) => setPattern(e.target.value)} placeholder="パターン" />
        <input className={`${IN} w-20 font-mono`} value={flags} onChange={(e) => setFlags(e.target.value)} placeholder="flags" />
      </div>
      <textarea className={TA} value={text} onChange={(e) => setText(e.target.value)} />
      {res.err ? <div className="text-rose-300">{res.err}</div> : (
        <div className="flex flex-col gap-1 text-sm">
          <div>{res.matches.length} 件マッチ</div>
          {res.matches.slice(0, 20).map((m, i) => <div key={i} className="rounded bg-slate-800 px-2 py-0.5 font-mono text-xs">@{m.idx}：<mark className="bg-amber-400 text-slate-900">{m.full}</mark></div>)}
        </div>
      )}
    </div>
  );
}

/* ---------------- URLエンコード ---------------- */
export function UrlCodecApp() {
  const [inp, setInp] = useState("https://example.com/検索?q=猫 カフェ");
  const [out, setOut] = useState("");
  const [err, setErr] = useState("");
  const run = (enc: boolean) => {
    if (!inp.trim()) { setErr("入力が空です"); setOut(""); return; }
    try {
      setOut(enc ? encodeURIComponent(inp) : decodeURIComponent(inp));
      setErr("");
    } catch { setErr("デコードできませんでした"); }
  };
  return (
    <div className={ROOT}>
      <div className={H}>🔗 URLエンコード / デコード</div>
      <textarea className={TA} value={inp} onChange={(e) => setInp(e.target.value)} />
      <div className="flex gap-2 phone-wrap">
        <button className={BTN} onClick={() => run(true)}>エンコード →</button>
        <button className={BTN} onClick={() => run(false)}>デコード →</button>
      </div>
      {err && <div className="text-rose-300">{err}</div>}
      <textarea className={TA} value={out} readOnly placeholder="結果" />
    </div>
  );
}

/* ---------------- HTMLエンティティ ---------------- */
const ENT: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export function HtmlEntityApp() {
  const [inp, setInp] = useState('<a href="x">リンク & テキスト</a>');
  const [out, setOut] = useState("");
  const [note, setNote] = useState("");
  return (
    <div className={ROOT}>
      <div className={H}>🏷️ HTMLエンティティ変換</div>
      <textarea className={TA} value={inp} onChange={(e) => setInp(e.target.value)} />
      <div className="flex gap-2 phone-wrap">
        <button className={BTN} onClick={() => { setOut(inp.replace(/[&<>"']/g, (c) => ENT[c])); setNote(inp ? "" : "入力が空です"); }}>エスケープ →</button>
        <button className={BTN} onClick={() => { setOut(inp.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")); setNote(inp ? "" : "入力が空です"); }}>アンエスケープ →</button>
      </div>
      {note && <div className="text-sm text-rose-300">{note}</div>}
      <textarea className={TA} value={out} readOnly placeholder="結果" />
    </div>
  );
}

/* ---------------- CSV ⇔ JSON ---------------- */
export function CsvJsonApp() {
  const [inp, setInp] = useState("名前,年齢,都市\n太郎,12,久留米\n花子,11,福岡");
  const [out, setOut] = useState("");
  const [err, setErr] = useState("");
  const toJson = () => {
    if (!inp.trim()) { setErr("入力が空です"); return; }
    try {
      const lines = inp.trim().split("\n").map((l) => l.split(",").map((c) => c.trim()));
      const head = lines[0];
      const objs = lines.slice(1).map((row) => Object.fromEntries(head.map((h, i) => [h, row[i] ?? ""])));
      setOut(JSON.stringify(objs, null, 2)); setErr("");
    } catch { setErr("変換に失敗しました"); }
  };
  const toCsv = () => {
    if (!inp.trim()) { setErr("入力が空です"); return; }
    try {
      const arr = JSON.parse(inp) as Record<string, unknown>[];
      const head = Object.keys(arr[0]);
      setOut([head.join(","), ...arr.map((o) => head.map((h) => String(o[h] ?? "")).join(","))].join("\n")); setErr("");
    } catch { setErr("JSONとして解釈できません"); }
  };
  return (
    <div className={ROOT}>
      <div className={H}>🔄 CSV ⇔ JSON 変換</div>
      <textarea className={TA} value={inp} onChange={(e) => setInp(e.target.value)} />
      <div className="flex gap-2 phone-wrap">
        <button className={BTN} onClick={toJson}>CSV → JSON</button>
        <button className={BTN} onClick={toCsv}>JSON → CSV</button>
      </div>
      {err && <div className="text-rose-300">{err}</div>}
      <textarea className={TA} value={out} readOnly placeholder="結果" />
    </div>
  );
}

/* ---------------- 全角・半角 ---------------- */
export function ZenkakuApp() {
  const [inp, setInp] = useState("Ｈｅｌｌｏ １２３ カタカナ");
  const [out, setOut] = useState("");
  const [note, setNote] = useState("");
  const toHalf = (s: string) => s.replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/　/g, " ").replace(/[ｧ-ﾝﾞﾟ]/g, (c) => { const map = "ｧｱｨｲｩｳｪｴｫｵｶｷｸｹｺｻｼｽｾｿﾀﾁｯﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓｬﾔｭﾕｮﾖﾗﾘﾙﾚﾛﾜﾝﾞﾟ"; const full = "ァアィイゥウェエォオカキクケコサシスセソタチッツテトナニヌネノハヒフヘホマミムメモャヤュユョヨラリルレロワン゛゜"; const i = map.indexOf(c); return i >= 0 ? full[i] : c; });
  const toFull = (s: string) => s.replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).replace(/ /g, "　");
  return (
    <div className={ROOT}>
      <div className={H}>🔤 全角・半角変換</div>
      <textarea className={TA} value={inp} onChange={(e) => setInp(e.target.value)} />
      <div className="flex gap-2 phone-wrap">
        <button className={BTN} onClick={() => { setOut(toHalf(inp)); setNote(inp ? "" : "入力が空です"); }}>半角にする →</button>
        <button className={BTN} onClick={() => { setOut(toFull(inp)); setNote(inp ? "" : "入力が空です"); }}>全角にする →</button>
      </div>
      {note && <div className="text-sm text-rose-300">{note}</div>}
      <textarea className={TA} value={out} readOnly placeholder="結果" />
    </div>
  );
}

/* ---------------- ひらがな・カタカナ ---------------- */
export function KanaApp() {
  const [inp, setInp] = useState("カタカナとひらがな");
  const [out, setOut] = useState("");
  const [note, setNote] = useState("");
  const toHira = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const toKata = (s: string) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
  return (
    <div className={ROOT}>
      <div className={H}>あ ア ひらがな・カタカナ変換</div>
      <textarea className={TA} value={inp} onChange={(e) => setInp(e.target.value)} />
      <div className="flex gap-2 phone-wrap">
        <button className={BTN} onClick={() => { setOut(toHira(inp)); setNote(inp ? "" : "入力が空です"); }}>ひらがなに →</button>
        <button className={BTN} onClick={() => { setOut(toKata(inp)); setNote(inp ? "" : "入力が空です"); }}>カタカナに →</button>
      </div>
      {note && <div className="text-sm text-rose-300">{note}</div>}
      <textarea className={TA} value={out} readOnly placeholder="結果" />
    </div>
  );
}

/* ---------------- モールス信号 ---------------- */
const MORSE: Record<string, string> = { A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....", I: "..", J: ".---", K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.", Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-", Y: "-.--", Z: "--..", "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-", "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.", " ": "/" };
const MORSE_REV = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
export function MorseApp() {
  const [inp, setInp] = useState("SOS HELLO");
  const code = useMemo(() => inp.toUpperCase().split("").map((c) => MORSE[c] ?? "?").join(" "), [inp]);
  const decoded = useMemo(() => code.split(" ").map((t) => t === "/" ? " " : (MORSE_REV[t] ?? "?")).join(""), [code]);
  const play = () => {
    let t = 0;
    for (const ch of code) {
      if (ch === ".") { beep(700, 0.09, "sine", 0.2, t); t += 0.16; }
      else if (ch === "-") { beep(700, 0.27, "sine", 0.2, t); t += 0.34; }
      else t += 0.16;
    }
  };
  return (
    <div className={ROOT}>
      <div className={H}>📡 モールス信号変換</div>
      <input className={`${IN} font-mono`} value={inp} onChange={(e) => setInp(e.target.value.toUpperCase())} placeholder="英数字で入力" />
      <div className="rounded bg-slate-800 p-3 font-mono text-lg tracking-widest phone-scroll-x">{code}</div>
      <div className="flex items-center gap-2 phone-wrap">
        <button className={BTN} onClick={play}>🔊 音で再生</button>
        <span className="text-sm text-slate-400">復号確認：{decoded}</span>
      </div>
    </div>
  );
}

/* ---------------- ダミーテキスト ---------------- */
const SENTENCES = [
  "吾輩は猫である。名前はまだ無い。", "どこで生れたかとんと見当がつかぬ。",
  "何でも薄暗いじめじめした所でニャーニャー泣いていた事だけは記憶している。",
  "吾輩はここで始めて人間というものを見た。", "しかもあとで聞くとそれは書生という人間中で一番獰悪な種族であったそうだ。",
  "この書生というのは時々我々を捕えて煮て食うという話である。", "しかしその当時は何という考もなかったから別段恐しいとも思わなかった。",
];
export function DummyTextApp() {
  const [count, setCount] = useState("5");
  const [out, setOut] = useState("");
  const [msg, setMsg] = useState("");
  const copy = async () => {
    if (!out) { setMsg("先に「生成」を押してください"); return; }
    try {
      await navigator.clipboard.writeText(out);
      setMsg("コピーしました");
    } catch {
      const ta = document.createElement("textarea");
      ta.value = out;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); setMsg("コピーしました"); }
      catch { setMsg("コピーに失敗しました"); }
      document.body.removeChild(ta);
    }
  };
  const gen = () => {
    const n = Math.max(1, Math.min(50, parseInt(count) || 1));
    const parts: string[] = [];
    for (let i = 0; i < n; i++) parts.push(SENTENCES[Math.floor(Math.random() * SENTENCES.length)]);
    setOut(parts.join(""));
    setMsg("");
  };
  return (
    <div className={ROOT}>
      <div className={H}>📄 ダミーテキスト生成（日本語）</div>
      <div className="flex items-end gap-2 phone-stack">
        <label className="flex flex-col gap-1 text-xs text-slate-400">文の数<input className={IN} type="number" value={count} onChange={(e) => setCount(e.target.value)} /></label>
        <button className={BTN} onClick={gen}>生成</button>
        <button className={BTN} onClick={copy}>コピー</button>
        {msg && <span className="text-sm text-emerald-300">{msg}</span>}
      </div>
      <textarea className={TA} value={out} readOnly placeholder="生成結果（出典：夏目漱石『吾輩は猫である』冒頭）" />
    </div>
  );
}
