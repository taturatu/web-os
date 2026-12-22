import { useEffect, useMemo, useRef, useState } from "react";
import { BTN, BTN2, H, IN, LBL, ROOT } from "./shared";

const TA = "min-h-28 w-full rounded bg-slate-900 p-2 font-mono text-sm text-slate-100 outline-none ring-1 ring-slate-700 focus:ring-sky-500";

/** clipboard copy with fallback; returns success */
async function copyText(t: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(t); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch { return false; }
}
function useCopyMsg(): [string, (t: string) => void] {
  const [msg, setMsg] = useState("");
  const copy = (t: string) => {
    if (!t) { setMsg("コピーする内容がありません"); return; }
    void copyText(t).then((ok) => setMsg(ok ? "コピーしました" : "コピーに失敗しました"));
    window.setTimeout(() => setMsg(""), 2000);
  };
  return [msg, copy];
}

/* ---------------- ハッシュ生成 ---------------- */
export function HashApp() {
  const [text, setText] = useState("Hello, Web OS!");
  const [hashes, setHashes] = useState<Record<string, string>>({});
  const [copyMsg, doCopy] = useCopyMsg();
  useEffect(() => {
    let live = true;
    (async () => {
      const enc = new TextEncoder().encode(text);
      const out: Record<string, string> = {};
      for (const algo of ["SHA-1", "SHA-256", "SHA-384", "SHA-512"]) {
        const buf = await crypto.subtle.digest(algo, enc);
        out[algo] = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
      }
      if (live) setHashes(out);
    })();
    return () => { live = false; };
  }, [text]);
  return (
    <div className={ROOT}>
      <div className={H}>🔐 ハッシュ生成（SHA）</div>
      <textarea className={TA} value={text} onChange={(e) => setText(e.target.value)} />
      {copyMsg && <div className="text-xs text-emerald-300">{copyMsg}</div>}
      <div className="flex flex-col gap-2">
        {Object.entries(hashes).map(([k, v]) => (
          <div key={k} className="rounded bg-slate-800 p-2">
            <div className="flex justify-between text-xs text-slate-400"><span>{k}</span><button className="text-sky-300" onClick={() => doCopy(v)}>コピー</button></div>
            <div className="break-all font-mono text-xs">{v}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- UUID生成 ---------------- */
export function UuidApp() {
  const [count, setCount] = useState("5");
  const [upper, setUpper] = useState(false);
  const [list, setList] = useState<string[]>([]);
  const [copyMsg, doCopy] = useCopyMsg();
  const gen = () => {
    const n = Math.max(1, Math.min(100, parseInt(count) || 1));
    setList(Array.from({ length: n }, () => {
      const u = crypto.randomUUID();
      return upper ? u.toUpperCase() : u;
    }));
  };
  return (
    <div className={ROOT}>
      <div className={H}>🆔 UUID生成</div>
      <div className="flex flex-wrap items-end gap-2 phone-stack">
        <label className={LBL}>個数<input className={IN} type="number" value={count} onChange={(e) => setCount(e.target.value)} /></label>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={upper} onChange={(e) => setUpper(e.target.checked)} />大文字</label>
        <button className={BTN} onClick={gen}>生成</button>
        <button className={BTN2} onClick={() => doCopy(list.join("\n"))}>全部コピー</button>
      </div>
      {copyMsg && <div className="text-xs text-emerald-300">{copyMsg}</div>}
      {list.length === 0 && <p className="text-sm text-slate-400">まだ生成していません。「生成」を押してください。</p>}
      <div className="flex flex-col gap-1">
        {list.map((u) => (
          <div key={u} className="flex items-center justify-between gap-2 rounded bg-slate-800 px-2 py-1 font-mono text-sm">
            <span className="break-all">{u}</span><button className="shrink-0 text-sky-300 text-xs" onClick={() => doCopy(u)}>コピー</button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- パスワード強度 ---------------- */
export function PwCheckApp() {
  const [pw, setPw] = useState("");
  const r = useMemo(() => {
    if (!pw) return null;
    let pool = 0;
    if (/[a-z]/.test(pw)) pool += 26;
    if (/[A-Z]/.test(pw)) pool += 26;
    if (/[0-9]/.test(pw)) pool += 10;
    if (/[^a-zA-Z0-9]/.test(pw)) pool += 33;
    const bits = pool ? pw.length * Math.log2(pool) : 0;
    let penalty = 0;
    if (/(.)\1{2,}/.test(pw)) penalty += 10;
    if (/123|abc|qwerty|password/i.test(pw)) penalty += 20;
    const eff = Math.max(0, bits - penalty);
    const label = eff < 28 ? "弱い" : eff < 45 ? "普通" : eff < 65 ? "強い" : eff < 90 ? "とても強い" : "最強クラス";
    const years = Math.pow(2, eff) / 1e10 / 31557600;
    return { bits: Math.round(eff), label, years };
  }, [pw]);
  return (
    <div className={ROOT}>
      <div className={H}>🛡️ パスワード強度チェック</div>
      <input className={`${IN} font-mono`} type="text" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="チェックしたいパスワード（送信されません）" />
      {!r && <p className="text-sm text-slate-400">パスワードを入力すると強度が表示されます。</p>}
      {r && (
        <div className="flex flex-col gap-2">
          <div className="h-3 overflow-hidden rounded bg-slate-800"><div className={`h-full ${r.bits < 28 ? "bg-rose-500" : r.bits < 45 ? "bg-amber-500" : r.bits < 65 ? "bg-lime-500" : "bg-emerald-400"}`} style={{ width: `${Math.min(100, r.bits)}%` }} /></div>
          <div className="text-lg">強度：<b>{r.label}</b>（実効エントロピー 約{r.bits} bit）</div>
          <div className="text-sm text-slate-400">総当たり（毎秒100億回）での解読目安：{r.years < 1 ? "1年未満" : r.years > 1e15 ? "事実上不可能" : `約 ${r.years.toExponential(1)} 年`}</div>
        </div>
      )}
      <p className="text-xs text-slate-500">入力はこの端末内でのみ処理され、どこにも送信されません。</p>
    </div>
  );
}

/* ---------------- HTMLプレビュー ---------------- */
export function HtmlPreviewApp() {
  const [code, setCode] = useState("<h1 style='color:#38bdf8'>Hello!</h1>\n<p>ここにHTMLを書くと右に表示されます。</p>\n<button onclick=\"alert('動いた！')\">押してみる</button>");
  return (
    <div className={ROOT}>
      <div className={H}>🌐 HTMLプレビュー</div>
      <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
        <textarea className={`${TA} h-full min-h-40`} value={code} onChange={(e) => setCode(e.target.value)} />
        <iframe title="preview" className="h-full min-h-64 w-full rounded bg-white" sandbox="allow-scripts" srcDoc={code} />
      </div>
    </div>
  );
}

/* ---------------- グラデーション ---------------- */
export function GradientApp() {
  const [c1, setC1] = useState("#38bdf8");
  const [c2, setC2] = useState("#a78bfa");
  const [c3, setC3] = useState("#fb7185");
  const [angle, setAngle] = useState("135");
  const [use3, setUse3] = useState(false);
  const [copyMsg, doCopy] = useCopyMsg();
  const angleNum = Number.isFinite(parseFloat(angle)) ? parseFloat(angle) : 0;
  const css = `linear-gradient(${angleNum}deg, ${c1}, ${use3 ? `${c3}, ` : ""}${c2})`;
  return (
    <div className={ROOT}>
      <div className={H}>🎨 グラデーションCSS生成</div>
      <div className="h-32 rounded" style={{ background: css }} />
      <div className="flex flex-wrap items-end gap-3">
        <label className={LBL}>色1<input type="color" value={c1} onChange={(e) => setC1(e.target.value)} className="h-9 w-14 rounded bg-slate-800" /></label>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={use3} onChange={(e) => setUse3(e.target.checked)} />中間色</label>
        {use3 && <label className={LBL}>中間色<input type="color" value={c3} onChange={(e) => setC3(e.target.value)} className="h-9 w-14 rounded bg-slate-800" /></label>}
        <label className={LBL}>色2<input type="color" value={c2} onChange={(e) => setC2(e.target.value)} className="h-9 w-14 rounded bg-slate-800" /></label>
        <label className={LBL}>角度（deg）<input className={IN} type="number" value={angle} onChange={(e) => setAngle(e.target.value)} /></label>
      </div>
      <div className="flex items-center gap-2 rounded bg-slate-800 p-2 font-mono text-xs phone-wrap">
        <span className="flex-1 break-all">background: {css};</span>
        <button className={BTN2} onClick={() => doCopy(`background: ${css};`)}>コピー</button>
      </div>
      {angle.trim() !== "" && !Number.isFinite(parseFloat(angle)) && <p className="text-xs text-amber-300">角度が数値でないため 0deg として表示しています。</p>}
      {copyMsg && <div className="text-xs text-emerald-300">{copyMsg}</div>}
    </div>
  );
}

/* ---------------- アスキーアート ---------------- */
const FONT: Record<string, string[]> = {
  A: [" ### ", "#   #", "#####", "#   #", "#   #"], B: ["#### ", "#   #", "#### ", "#   #", "#### "],
  C: [" ####", "#    ", "#    ", "#    ", " ####"], D: ["#### ", "#   #", "#   #", "#   #", "#### "],
  E: ["#####", "#    ", "#### ", "#    ", "#####"], F: ["#####", "#    ", "#### ", "#    ", "#    "],
  G: [" ####", "#    ", "#  ##", "#   #", " ### "], H: ["#   #", "#   #", "#####", "#   #", "#   #"],
  I: ["#####", "  #  ", "  #  ", "  #  ", "#####"], J: ["#####", "    #", "    #", "#   #", " ### "],
  K: ["#   #", "#  # ", "###  ", "#  # ", "#   #"], L: ["#    ", "#    ", "#    ", "#    ", "#####"],
  M: ["#   #", "## ##", "# # #", "#   #", "#   #"], N: ["#   #", "##  #", "# # #", "#  ##", "#   #"],
  O: [" ### ", "#   #", "#   #", "#   #", " ### "], P: ["#### ", "#   #", "#### ", "#    ", "#    "],
  Q: [" ### ", "#   #", "# # #", "#  # ", " ## #"], R: ["#### ", "#   #", "#### ", "#  # ", "#   #"],
  S: [" ####", "#    ", " ### ", "    #", "#### "], T: ["#####", "  #  ", "  #  ", "  #  ", "  #  "],
  U: ["#   #", "#   #", "#   #", "#   #", " ### "], V: ["#   #", "#   #", "#   #", " # # ", "  #  "],
  W: ["#   #", "#   #", "# # #", "## ##", "#   #"], X: ["#   #", " # # ", "  #  ", " # # ", "#   #"],
  Y: ["#   #", " # # ", "  #  ", "  #  ", "  #  "], Z: ["#####", "   # ", "  #  ", " #   ", "#####"],
  "0": [" ### ", "#  ##", "# # #", "##  #", " ### "], "1": ["  #  ", " ##  ", "  #  ", "  #  ", "#####"],
  "2": [" ### ", "#   #", "  ## ", " #   ", "#####"], "3": ["#### ", "    #", " ### ", "    #", "#### "],
  "4": ["   # ", "  ## ", " # # ", "#####", "   # "], "5": ["#####", "#    ", "#### ", "    #", "#### "],
  "6": [" ### ", "#    ", "#### ", "#   #", " ### "], "7": ["#####", "    #", "   # ", "  #  ", "  #  "],
  "8": [" ### ", "#   #", " ### ", "#   #", " ### "], "9": [" ### ", "#   #", " ####", "    #", " ### "],
  " ": ["     ", "     ", "     ", "     ", "     "], "!": ["  #  ", "  #  ", "  #  ", "     ", "  #  "],
  "?": [" ### ", "#   #", "  ## ", "     ", "  #  "], "-": ["     ", "     ", "#####", "     ", "     "],
};
export function AsciiArtApp() {
  const [text, setText] = useState("WEB OS");
  const [copyMsg, doCopy] = useCopyMsg();
  const art = useMemo(() => {
    const chars = text.toUpperCase().slice(0, 14).split("");
    const rows = ["", "", "", "", ""];
    for (const ch of chars) {
      const g = FONT[ch] ?? FONT["?"];
      for (let i = 0; i < 5; i++) rows[i] += g[i] + " ";
    }
    return rows.join("\n");
  }, [text]);
  return (
    <div className={ROOT}>
      <div className={H}>🔠 アスキーアート生成</div>
      <input className={`${IN} font-mono uppercase`} value={text} onChange={(e) => setText(e.target.value)} placeholder="英数字で入力" />
      {text.trim() === "" ? <p className="text-sm text-slate-400">英数字を入力するとアスキーアートが表示されます（対応外の文字は「?」になります）。</p> : <pre className="overflow-auto rounded bg-slate-950 p-3 font-mono text-sm leading-tight text-emerald-300">{art}</pre>}
      <div className="flex items-center gap-2">
        <button className={BTN2} onClick={() => doCopy(art)}>コピー</button>
        {copyMsg && <span className="text-xs text-emerald-300">{copyMsg}</span>}
      </div>
    </div>
  );
}

/* ---------------- バーコード（Code128） ---------------- */
const C128 = "212222|222122|222221|121223|121322|131222|122213|122312|132212|221213|221312|231212|112232|122132|122231|113222|123122|123221|223211|221132|221231|213212|223112|312131|311222|321122|321221|312212|322112|322211|212123|212321|232121|111323|131123|131321|112313|132113|132311|211313|231113|231311|112133|112331|132131|113123|113321|133121|313121|211331|231131|213113|213311|213131|311123|311321|331121|312113|312311|332111|314111|221411|431111|111224|111422|121124|121421|141122|141221|112214|112412|122114|122411|142112|142211|241211|221114|413111|241112|134111|111242|121142|121241|114212|124112|124211|411212|421112|421211|212141|214121|412121|111143|111341|131141|114113|114311|411113|411311|113141|114131|311141|411131|211412|211214|211232|2331112".split("|");
export function BarcodeApp() {
  const [text, setText] = useState("WEBOS-2026");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cleanText = text.replace(/[^\x20-\x7e]/g, "");
  const barcodeErr = text.length > 0 && cleanText.length === 0 ? "半角英数字・記号で入力してください（全角・日本語はバーコードにできません）" : text.length === 0 ? "文字を入力するとバーコードが表示されます" : "";
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const clean = text.replace(/[^\x20-\x7e]/g, "");
    if (!clean) return;
    const values = [104, ...clean.split("").map((c) => c.charCodeAt(0) - 32)];
    let sum = 104;
    values.slice(1).forEach((v, i) => { sum += v * (i + 1); });
    values.push(sum % 103, 106);
    const patterns = values.map((v) => C128[v]);
    const totalUnits = patterns.join("").split("").reduce((s, d) => s + parseInt(d), 0) + 20;
    const unit = Math.max(1, Math.floor(560 / totalUnits));
    cv.width = totalUnits * unit;
    cv.height = 120;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = "#000";
    let x = 10 * unit;
    for (const pat of patterns) {
      let bar = true;
      for (const d of pat) {
        const w = parseInt(d) * unit;
        if (bar) ctx.fillRect(x, 8, w, 84);
        x += w;
        bar = !bar;
      }
    }
    ctx.font = "16px monospace";
    ctx.textAlign = "center";
    ctx.fillText(clean, cv.width / 2, 112);
  }, [text]);
  return (
    <div className={ROOT}>
      <div className={H}>📊 バーコード生成（Code128）</div>
      <input className={`${IN} font-mono`} value={text} onChange={(e) => setText(e.target.value)} placeholder="半角英数字・記号" />
      {barcodeErr && <p className="text-sm text-amber-300">{barcodeErr}</p>}
      {!barcodeErr && <div className="overflow-auto rounded bg-white p-2"><canvas ref={canvasRef} className="max-w-full" /></div>}
      <button className={BTN2} disabled={!!barcodeErr} onClick={() => { if (!canvasRef.current || barcodeErr) return; const a = document.createElement("a"); a.download = "barcode.png"; a.href = canvasRef.current.toDataURL("image/png"); a.click(); }}>PNGで保存</button>
    </div>
  );
}
